import { commandSource } from './steer.js'
import { prepareReply, userText } from './quick.js'

const phases = {
  read:'读取文件', read_image:'查看图片', write:'写入文件', edit:'编辑文件', apply_patch:'修改文件',
  grep:'检索内容', glob:'查找文件', list:'查看目录', skill:'读取技能说明', pwsh:'执行 PowerShell 命令',
  bash:'执行终端命令', web_search:'搜索资料', web_fetch:'读取网页', job_output:'等待后台任务结果',
  job_list:'查看后台任务', companion_watch:'监听后台任务', compress:'整理对话上下文',
  subagent:'等待子任务', ask_user:'等待你的答复', present:'展示结果',
}
const phaseOf = name => Object.hasOwn(phases, name) ? phases[name] :
  /^mcp__blender__/i.test(name) ? '操作 Blender' : /^mcp__/i.test(name) ? '等待外部工具返回' : '等待工具返回'
const time = ms => ms >= 60000 ? Math.floor(ms / 60000) + ' 分钟' : Math.max(1,Math.floor(ms / 1000)) + ' 秒'
const delay = (fn,ms) => { const t=setTimeout(fn,ms); t.unref?.(); return t }
const native = m => m.role === 'user' && m.source?.kind === 'user'
const direct = m => native(m) || (m.role === 'user' && m.source?.kind === commandSource)
const isStop = text => /^(?:请|帮我|现在|马上|立即|先)*(?:停止|结束|关闭|取消|中止|终止|停掉|停下|别再|不要再)(?:当前|这个|本次|正在进行的)?(?:监听|监控|监测)(?:了|吧)?[。!！]?$/u.test(text.replace(/\s+/gu,'')) ||
  /^stop (?:watching|monitoring|listening)[.!]?$/i.test(text)

function summary(s) {
  const running = [...s.calls.values()]
  const now = running.length ? '正在' + phaseOf(running.at(-1)) : s.total ? '正在处理工具返回的结果' : '正在等待本轮模型回复'
  return now + '。' + (s.total ? '本轮已有 ' + s.total + ' 次工具调用返回' + (s.errors ? '，其中 ' + s.errors + ' 次报错' : '') + '。' : '')
}

// Runtime state belongs to a single live turn. DSH alone owns the inbox.
export class Live {
  states = new Map()
  constructor({current,turns,record,reply,watches,warn}) {
    Object.assign(this,{current,turns,record,reply,watches,warn})
  }

  begin(session,turn) {
    this.close(session)
    const s = {
      session, turn, step:0, calls:new Map(), pending:new Map(),
      total:0, errors:0, started:Date.now(), last:Date.now(), lastSignature:'', lastCount:0,
      task:'', previous:'', received:0, nextBeat:0,
    }
    this.states.set(session,s)
    return s
  }

  bind(agent,turn,signal) {
    let s = this.states.get(agent.session)
    if (s?.turn !== turn) s = this.begin(agent.session,turn)
    s.agent = agent
    if (s.signal !== signal) {
      s.signal?.removeEventListener('abort',s.abort)
      s.signal = signal
      s.abort = () => this.close(agent.session)
      if (signal.aborted) return s.abort()
      signal.addEventListener('abort',s.abort,{once:true})
    }
  }

  active(s) { return this.states.get(s.session) === s && !s.signal?.aborted }

  close(session) {
    const s = this.states.get(session)
    if (!s) return
    this.states.delete(session)
    s.signal?.removeEventListener('abort',s.abort)
    clearTimeout(s.beat)
    this.cancelReply(s)
    this.watches.release(session,'closed')
  }

  dispose() { for (const session of this.states.keys()) this.close(session) }

  show(s,kind,message,mood='casual',messageIds=[]) {
    if (!this.active(s) || !s.step) return false
    try {
      this.record(s.session,'plugin:dsh-gpt-companion/shown',{
        message, mood, kind, turn:s.turn, step:s.step, acknowledgement:messageIds.length>0,
        ...(messageIds.length ? {messageIds} : {}),
      })
      if (messageIds.length) this.turns.answered(s.session,messageIds,message)
      s.last = Date.now()
      return true
    } catch {
      this.warn('本次提示未能展示，原任务和消息保持不变。')
      return false
    }
  }

  watchEvent(session,text,mood,messageId) {
    const s=this.states.get(session)
    if (!s) return
    if (mood === 'warning' || mood === 'stop') {
      this.show(s,'watch',text,mood === 'stop' ? 'casual' : 'warning',messageId ? [messageId] : [])
    } else if ((mood!=='casual'||this.current().frequency!=='quiet') && this.turns.allowTimer(session,this.current(),true) && this.show(s,'watch',text,mood)) {
      this.turns.onTimer(session)
      s.startedNotice = true
    }
  }

  observe(session,{type,data}) {
    if (type === 'turn/start') { this.begin(session,data.turn); return }
    const s = this.states.get(session)
    if (!s || (data?.turn != null && data.turn !== s.turn)) return
    if (type === 'turn/end') return this.close(session)
    if (type === 'step/start') {s.step = data.step;return}
    if (type === 'user/message' && direct(data)) {
      const text = userText(data)
      if (!s.received++) s.task = text.length <= 600 ? text : ''
      else { s.previous = text.length <= 600 ? text : ''; s.previousId=data.id }
    }
    if (type === 'plugin:dsh-gpt-companion/shown' && !data.kind) {
      s.last = Date.now()
      s.startedNotice = true
      s.lastCount = s.total
    }
    if (type === 'assistant/message' && data.message?.content?.some(b=>b.type==='text'&&b.text?.trim())) {
      s.last=Date.now()
      s.startedNotice=true
      s.lastCount=s.total
    }
    if (type === 'tool/call' && data.name !== 'interject') {
      s.calls.set(data.callId,data.name)
      s.firstTool ??= Date.now()
      if (!s.beat) this.scheduleBeat(s)
    }
    if (type === 'tool/result' && s.calls.delete(data.message?.toolCallId)) {
      s.total++
      if (data.message.isError) s.errors++
    }
    if (type === 'step/end') s.calls.clear()
  }

  scheduleBeat(s) {
    s.beat = delay(()=>{
      s.beat = undefined
      if (!this.active(s)) return
      try { this.tick(s) } catch { this.warn('跳过本次进度提示。') }
      if (this.active(s)) this.scheduleBeat(s)
    },3000)
  }

  tick(s) {
    const cfg=this.current()
    if (cfg.frequency==='quiet'|| !cfg.cap || s.pending.size || !s.agent || !s.firstTool) return
    if (s.calls.size && [...s.calls.values()].includes('ask_user')) return
    const now=Date.now(), elapsed=now-s.last
    const period=cfg.frequency==='lively'?30000:60000
    const first=!s.startedNotice
    if (elapsed < (first ? 9000 : period) || (first && now-s.firstTool < 8000)) return
    const snapshot=summary(s)
    const unchanged=snapshot===s.lastSignature
    const longWait=unchanged && s.calls.size>0 && elapsed >= Math.max(180000,period*5)
    if (unchanged&&!longWait) return
    if (!s.calls.size && s.lastCount===s.total) return
    if (!this.turns.allowTimer(s.session,cfg,first||longWait||s.calls.size>0 && elapsed>=period)) return
    const msg=longWait ? '本轮已用 ' + time(now-s.started) + '，' + snapshot.split('。')[0] + '，还没有新的返回结果。' : snapshot
    if (!this.show(s,'progress',msg)) return
    this.turns.onTimer(s.session)
    s.startedNotice=true
    s.lastSignature=snapshot
    s.lastCount=s.total
  }

  inserted({agent,message}) {
    const s=this.states.get(agent.session), cfg=this.current()
    if (!s || !s.step || s.agent!==agent || !this.active(s) || !direct(message) || !cfg.enableSteering ||
        (native(message)&&!cfg.treatBusySteerAsCorrection) || !agent.inbox.nextStep.some(m=>m.id===message.id)) return
    if (s.pending.has(message.id)||this.turns.handled(agent.session,message.id)) return
    const entry = {message}
    s.pending.set(message.id,entry)
    // Inbox dispatch has finished by the time this runs. Recheck after edits/cancel.
    queueMicrotask(()=>{
      if (!this.pending(s,entry)) return
      const stop = message.content.length===1 && isStop(userText(message))
      if (stop && this.watches.stop(agent.session,message.id)) {
        s.pending.delete(message.id)
        return
      }
      const redirect = /^(?:请|帮我|现在|马上|立即|先)*(?:停止|结束|取消|暂停|改为|改成|切换|停下|中断)(?:当前|这个|本次)?(?:监听|监控|监测|任务|等待)/u.test(userText(message))
      if (message.source.urgent || redirect || stop || cfg.liveReply!=='auto') this.watches.release(agent.session,'input')
      if (cfg.liveReply!=='step') this.scheduleReply(s)
    })
  }

  pending(s,e) {
    return this.active(s) && s.pending.get(e.message.id) === e && s.agent.inbox.nextStep.some(m=>m.id===e.message.id)
  }

  remove({agent,message},discarded=false) {
    const s=this.states.get(agent.session)
    if (!s || s.agent!==agent) return
    if (discarded) {
      this.turns.discard(agent.session,message.id)
      if (s.previousId===message.id) s.previous=''
    }
    if (!s.pending.delete(message.id)) return
    this.cancelReply(s)
    if (s.pending.size) this.scheduleReply(s)
  }

  admitted(agent,messages,step) {
    for (const message of messages) this.remove({agent,message})
    return this.turns.admit(agent.session,messages,step)
  }

  cancelReply(s) {
    clearTimeout(s.debounce)
    clearTimeout(s.receipt)
    clearTimeout(s.deadline)
    s.request?.abort()
    s.request=undefined
  }

  scheduleReply(s) {
    this.cancelReply(s)
    // Native interruptible tools normally release the main agent immediately.
    s.debounce=delay(()=>{ void this.respond(s).catch(()=>this.warn('快速回应暂不可用，补充仍由主任务接收。')) },550)
  }

  async respond(s) {
    const entries=[...s.pending.values()].filter(e=>this.pending(s,e))
    const cfg=this.current()
    if (!entries.length || !cfg.enableSteering || cfg.liveReply==='step') return
    const ctrl=s.request=new AbortController()
    const valid=()=> s.request===ctrl && this.active(s) && entries.every(e=>this.pending(s,e)) && this.current().enableSteering
    const receipt=()=>{
      if (!valid() || entries.every(e=>e.receipt)) return
      const msg = this.watches.has(s.session) ? '补充已排队，后台监听仍在继续。' : '补充已排队，主任务将在下一步接收。'
      if (this.show(s,'receipt',msg)) for (const e of entries) e.receipt=true
    }
    const fail=()=>{
      if (!valid()) return
      receipt()
      for (const e of entries) s.pending.delete(e.message.id)
      this.watches.release(s.session,'input')
    }
    const prepared=cfg.liveReply==='auto' ? prepareReply({task:s.task,previous:s.previous,status:summary(s)},entries,cfg) : undefined
    if (!prepared) { fail(); this.cancelReply(s); return }
    s.receipt=delay(receipt,2200)
    s.deadline=delay(()=>{ fail(); this.cancelReply(s) },12000)
    try {
      const answer=await this.reply({agent:s.agent,...prepared,signal:ctrl.signal})
      if (!valid()) return
      if (!answer || this.current().liveReply!=='auto') return fail()
      const covered=typeof answer==='string' ? entries : entries.filter((_,i)=>answer.covered.includes(i+1))
      const text=typeof answer==='string' ? answer : answer.text
      if (!covered.length || !this.show(s,'quick',text,'casual',covered.map(e=>e.message.id))) return fail()
      for (const e of entries) s.pending.delete(e.message.id)
      s.previous=userText(covered.at(-1).message)
      s.previousId=covered.at(-1).message.id
      if (covered.length!==entries.length) this.watches.release(s.session,'input')
    } catch { fail() }
    finally { if (s.request===ctrl) this.cancelReply(s) }
  }
}
