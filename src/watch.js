import { setTimeout as sleep } from 'node:timers/promises'

const marker = '[[DSH_HEARTBEAT]]'
const result = (status,note) => ({status,note})
const owns = (j,w) => j?.id===w.id && j.owner===w.owner && !j.attached
const done = j => ['completed','killed','failed'].includes(j.status)

// A hung status probe must not hold the turn forever. Cancelling a probe
// releases one DSH waiter and does not kill the underlying producer.
async function check(jobs,w,ms,signal) {
  const ctrl=new AbortController()
  const combined=AbortSignal.any([signal,ctrl.signal])
  let cancel, timer
  const timeout=new Promise((_,reject)=>{
    cancel=()=>reject(combined.reason)
    combined.addEventListener('abort',cancel,{once:true})
    timer=setTimeout(()=>ctrl.abort(new Error('probe timeout')),ms+4000)
    timer.unref?.()
  })
  try {
    combined.throwIfAborted()
    return await Promise.race([jobs.wait(w.id,ms,w.owner,combined),timeout])
  } finally {
    clearTimeout(timer)
    combined.removeEventListener('abort',cancel)
  }
}

function pulse(jobs,w,job) {
  if (!w.period) return false
  if (job.output?.total > w.cursor) {
    const batch=jobs.readAt(w.id,w.cursor,w.owner)
    w.cursor=batch.next
    let hit=false
    if (batch.lossy) { w.tail=''; w.last=Date.now() }
    for (const chunk of batch.chunks) {
      if (chunk.channel==='stderr') continue
      const line=(chunk.gapBefore?'':w.tail)+chunk.text
      if (line.includes(marker)) hit=true
      w.tail=line.slice(1-marker.length)
    }
    if (hit) { w.confirmed=true; w.last=Date.now() }
  }
  return Date.now()-w.last>=w.period*3
}

export class Watches {
  active=new Map()
  constructor(jobs,notify) { this.jobs=jobs; this.notify=notify }
  has(session) { return this.active.has(session) }
  release(session,reason) {
    const w=this.active.get(session)
    if (w && !w.breaker.signal.aborted) w.breaker.abort(reason)
  }

  cancel(session,w,reason) {
    // Revalidate scope at the time of cancellation, not just when watch began.
    const jobs=this.jobs(), job=jobs.get(w.id,w.owner)
    if (!owns(job,w) || job.status!=='running' || this.active.get(session)!==w) return false
    return jobs.kill(w.id,w.owner,reason)==='requested'
  }

  stop(session,messageId) {
    const w=this.active.get(session)
    if (!w || w.breaker.signal.aborted) return false
    try {
      if (!this.cancel(session,w,'user requested watch stop')) return false
      this.release(session,'stop')
      this.notify(session,'已向当前监听任务发送停止请求。','stop',messageId)
      return true
    } catch { this.release(session,'input'); return false }
  }

  async run({job_id:id,heartbeat_seconds:seconds=0},exec) {
    const {agent, signal:outer}=exec
    outer.throwIfAborted()
    const jobs=this.jobs(),session=agent?.session
    if (!agent?.id || !session || !jobs?.wait) return result('unavailable','本次无法托管，请使用原生 job_output。')
    if (!Number.isInteger(seconds) || (seconds!==0 && (seconds<5 || seconds>3600)))
      return result('invalid','心跳周期仅允许 0 或 5 至 3600 秒。无明确心跳时使用 0。')
    if (this.has(session)) return result('busy','当前会话已有一项托管监听，请勿并发等待。')
    const w={id,owner:agent.id,period:seconds*1000,last:Date.now(),cursor:0,tail:'',breaker:new AbortController()}
    let initial
    try { initial=jobs.get(id,w.owner) } catch { return result('unknown','找不到当前会话的后台任务。请用 job_list 确认状态，不要重复启动。') }
    if (!owns(initial,w)) return result('denied','仅允许等待本会话自己的独立后台任务。')
    const finish=job=>{
      const message=job.status==='completed'?'监听任务已结束，接下来读取结果。':
        job.status==='failed'?'监听任务执行失败，已结束等待。'+(Number.isInteger(job.exitCode)?'退出码为 '+job.exitCode+'。':''):'监听任务已停止。'
      this.notify(session,message,job.status==='failed'?'warning':'done')
      return result(job.status,message+'用 job_output 读取结果或失败原因并处理用户补充。不要自动重跑原命令。')
    }
    if (done(initial)) return finish(initial)
    if (initial.status!=='running') return result('stopping','任务正在停止，请用 job_output 核实结果。')
    if (agent.inbox.nextStep.some(m=>['user','interject-command'].includes(m.source?.kind)))
      return result('input','先处理已有插话，原任务未被终止。按需继续等待同一个任务。')
    w.cursor=initial.output?.total??0
    this.active.set(session,w)
    const signal=AbortSignal.any([outer,w.breaker.signal])
    try {
      this.notify(session,w.period?'已接手后台监听，正在等待心跳信号。':'后台监听已开始等待，期间可以随时插话。','casual')
      let errors=0
      const until=Date.now()+600000
      while (Date.now()<until) {
        signal.throwIfAborted()
        try {
          const ms=Math.min(10000,w.period||10000,Math.max(1,until-Date.now()))
          const job=await check(jobs,w,ms,signal)
          signal.throwIfAborted()
          if (!owns(job,w)) throw new Error('scope')
          if (done(job)) return finish(job)
          if (job.status==='stopping') return result('stopping','任务正在停止，请用 job_output 核实结果。')
          if (pulse(jobs,w,job)) {
            let canceled=false
            if (w.confirmed) {
              try { canceled=this.cancel(session,w,'watch producer missed three heartbeats') } catch {}
            }
            const note=(w.confirmed?'连续 3 个周期未收到心跳。':'连续 3 个周期未检测到约定的心跳标记。')+
              (canceled?'已请求停止当前监听。':'已退出等待，后台任务状态需核实。')
            this.notify(session,note,'warning')
            return result('heartbeat-timeout',note+'用 job_list 和 job_output 核实，向用户报告，勿自行重启。')
          }
          errors=0
        } catch {
          signal.throwIfAborted()
          if (++errors>3) {
            const note='后台状态读取失败，重试 3 次仍未恢复，已退出等待。原任务可能还在运行。'
            this.notify(session,note,'warning')
            return result('probe-failed',note+'请先用 job_list 核实，勿重启原命令。')
          }
          await sleep(500*2**(errors-1),undefined,{signal})
        }
      }
      return result('running','已等待 10 分钟，任务仍在运行。检查新要求，必要时继续等待同一任务，不要重启。')
    } catch (err) {
      outer.throwIfAborted()
      if (!w.breaker.signal.aborted) throw err
      if (w.breaker.signal.reason==='stop') return result('stopping','用户要求停止，已发送停止请求。核实结果，不要重新开启监听。')
      return result('released','已释放等待，请先处理用户最新要求。后台任务未被本次等待终止，按需继续等待同一任务。')
    } finally { if (this.active.get(session)===w) this.active.delete(session) }
  }
}

export function watchTool(watches) {
  return {
    name:'companion_watch', host:'independent',
    description:'托管当前会话已启动的后台监听任务，等待结束时仍可回应插话。一次最多 10 分钟。仅用于可独立停止的监听，勿用于构建、写入或其他生产任务。结束后用 job_output 读取结果。',
    parameters:{
      job_id:{type:'string',required:true,description:'本会话后台监听的 job id。'},
      heartbeat_seconds:{type:'integer',description:'默认 0，安静不会超时。仅当监听程序明确按固定间隔向标准输出刷新 [[DSH_HEARTBEAT]] 时传周期秒数（5 到 3600）。确认后连续缺失 3 个周期会请求停止该任务。'},
    },
    output:{
      schema:{type:'object',additionalProperties:false,properties:{
        status:{type:'string',required:true}, note:{type:'string',required:true},
      }},
      render:(_,v)=>[{type:'text',text:'['+v.status+'] '+v.note}],
    },
    presentCall:()=>({card:'generic',title:'等待后台监听结果',kind:'other'}),
    presentResult:(_,r)=>({card:'generic',title:r.isError?'监听等待中断':'监听状态已返回'}),
    execute:(args,exec)=>watches.run(args,exec),
  }
}
