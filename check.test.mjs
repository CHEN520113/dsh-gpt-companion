import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as defer } from 'node:timers/promises'
import { Watches } from './src/watch.js'
import { Live } from './src/live.js'
import { Turns } from './src/turns.js'
import { forModel } from './src/voice.js'
import { prepareReply, parseAnswer } from './src/quick.js'
import { relevant } from './src/relevant.js'
import { render } from './src/prompt.js'
import { SteerQueue, buildSteerMessage } from './src/steer.js'
const msg=(id,text,kind='user')=>({id,source:{kind},content:[{type:'text',text}],role:'user'})
function runtime(t,options={}) {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:50000})
  const cfg={tone:'平和',frequency:'balanced',minStepsBetween:2,cap:9,interval:4,enableSteering:true,treatBusySteerAsCorrection:true,liveReply:'auto',...options.cfg}
  const session={},agent={id:'owner',session,inbox:{nextStep:[],nextTurn:[]}},turns=new Turns()
  let calls=0,killed=0
  const records=[],signal=new AbortController()
  const watches=new Watches(()=>null,()=>{})
  const live=new Live({turns,current:()=>cfg,record:(s,k,v)=>{if(options.failQuick && v.kind==='quick')throw Error('write');records.push(v)},watches,warn:()=>{},reply:async payload=>{calls++;return options.reply?options.reply(payload):parseAnswer(payload.count>1?JSON.stringify({text:'合并回答',covered:[1,2]}):'独立回答',payload.count)}})
  function event(type,data){turns.observe(session,{type,data},()=>cfg);live.observe(session,{type,data})}
  event('turn/start',{turn:1})
  turns.bind(agent,1,cfg)
  live.bind(agent,1,signal.signal)
  event('step/start',{turn:1,step:1})
  event('user/message',msg('task','监听变化'))
  const tick=async ms=>{await defer();t.mock.timers.tick(ms);await defer()}
  const send=(m,turn=false)=>{agent.inbox[turn?'nextTurn':'nextStep'].push(m);live.inserted({agent,message:m})}
  const remove=(m,discarded=true)=>{agent.inbox.nextStep=agent.inbox.nextStep.filter(x=>x.id!==m.id);live.remove({agent,message:m},discarded)}
  const call=(name='pwsh',id='a')=>event('tool/call',{turn:1,step:1,name,callId:id})
  const end=()=>event('turn/end',{turn:1})
  t.after(()=>live.dispose())
  return {agent,live,turns,cfg,tick,records,event,send,remove,call,end,calls:()=>calls,watches,signal}
}
test('queue-next, tool notices and discarded inputs never start a request', async t=>{
 const r=runtime(t), m=msg('m','先这样')
 r.send(m,true);r.send(msg('n','不能触发','tool'));r.send(m);r.remove(m)
 await r.tick(1500)
 assert.equal(r.calls(),0);assert.equal(r.records.length,0)
})
test('agent claiming during grace period uses original path',async t=>{
 const r=runtime(t),m=msg('1','改变方向')
 r.send(m);r.remove(m,false);await r.tick(3000)
 assert.equal(r.calls(),0);assert.deepEqual(r.live.admitted(r.agent,[m],2).pending,[1])
})
test('two pending inputs coalesce and get acknowledged only once',async t=>{
 const r=runtime(t),a=msg('1','请先核验'),b=msg('2','再改格式','interject-command')
 r.send(a);r.send(b);await r.tick(600)
 assert.equal(r.calls(),1);assert.equal(r.records[0].kind,'quick')
 assert.deepEqual(r.agent.inbox.nextStep,[a,b])
 assert.deepEqual(r.records[0].messageIds,['1','2'])
 const plan=r.live.admitted(r.agent,[a,b],2)
 assert.deepEqual(plan.pending,[])
 assert.deepEqual(r.live.admitted(r.agent,[a,b],2),plan)
 assert.equal(plan.rows.every(x=>x.answered),true)
})
test('local only + disabled + sensitive text',async t=>{
 const r=runtime(t,{cfg:{liveReply:'local'}})
 r.send(msg('1','现在怎么样'));await r.tick(1000)
 assert.equal(r.calls(),0);assert.equal(r.records[0].kind,'receipt')
 assert.equal(prepareReply({},[{message:msg('n','密码是 dummy')}],{}),undefined)
 assert.equal(prepareReply({},[{message:{content:[{type:'image'}]}}],{}),undefined)
})
test('response cancellation and message replacement suppress late results',async t=>{
 let release
 const r=runtime(t,{reply:()=>new Promise(resolve=>release=resolve)})
 const m=msg('a','修改前')
 r.send(m);await r.tick(600);r.remove(m)
 release('旧回答');await defer()
 assert.equal(r.records.length,0)
 r.send(msg('a','修改后'));await r.tick(600);r.signal.abort();release('取消后')
 await r.tick(90000);assert.equal(r.records.length,0);assert.equal(r.live.states.size,0)
})
test('timeout shows one truthful receipt and no duplicate model reply',async t=>{
 const r=runtime(t,{reply:()=>new Promise(()=>{})})
 r.send(msg('q','还有多久'));await r.tick(600);await r.tick(15000)
 assert.equal(r.records.length,1);assert.equal(r.records[0].kind,'receipt')
 assert.equal(r.calls(),1)
})
test('progress is local, cadence honors changes, quiet idle, turn end',async t=>{
 const r=runtime(t)
 r.call();await r.tick(9000);assert.equal(r.records.length,1)
 await r.tick(60000);assert.equal(r.records.length,1)
 r.call('read','b');await r.tick(3000);assert.equal(r.records.length,2)
 await r.tick(300000);assert.equal(r.records.length,3)
 r.end();await r.tick(480000);assert.equal(r.records.length,3)
 assert.equal(r.calls(),0)
})
test('quiet mode and no proactive reports',async t=>{
 const r=runtime(t,{cfg:{frequency:'quiet'}});r.call();await r.tick(80000);assert.equal(r.records.length,0)
})
test('turn budget also covers timer progress',async t=>{
 const r=runtime(t,{cfg:{cap:1}});r.call();await r.tick(9000);r.call('read','b');await r.tick(80000)
 assert.equal(r.records.length,1)
})
test('steering retains original messages, urgent first without touching others',()=>{
 const a=msg('1','a'),b=msg('2','b','interject-command'),extra=msg('n','note','system')
 b.source.urgent=true
 const r=new SteerQueue().collect({},2,[a,b],[a,extra,b])
 assert.deepEqual(r.positions,[0,2]);assert.deepEqual(r.items.map(i=>i.message),[b,a])
})
function job(opts={}) {
 const session={},agent={id:'a',session,inbox:{nextStep:[]}},ctrl=new AbortController()
 const info={owner:'a',id:'j',output:{total:0},status:'running',...opts.info}
 const notes=[]
 let kills=0,checks=0
 const jobs={get:()=>info,kill:()=>{kills++;return 'requested'},wait:async()=>opts.wait(++checks,info),readAt:()=>({chunks:[{text:'[[DSH_HEARTBEAT]]'}],next:1})}
 const watches=new Watches(()=>jobs,(_,text)=>notes.push(text))
 const run=(heartbeat_seconds=0)=>watches.run({job_id:'j',heartbeat_seconds},{agent,signal:ctrl.signal})
 return {session,run,agent,watches,notes,kills:()=>kills,checks:()=>checks,ctrl}
}
test('silent listener stays alive without heartbeat contract',async t=>{
 t.mock.timers.enable({apis:['Date'],now:50000})
 const j=job({wait:(i,s)=>{t.mock.timers.tick(16000);if(i===4)s.status='completed';return s}})
 assert.equal((await j.run()).status,'completed');assert.equal(j.kills(),0)
})
test('positive heartbeat and three misses stop same owned monitor',async t=>{
 t.mock.timers.enable({apis:['Date'],now:50000})
 const j=job({wait:(i,s)=>{t.mock.timers.tick(5000);if(i===1)s.output.total=1;return s}})
 assert.equal((await j.run(5)).status,'heartbeat-timeout')
 assert.equal(j.checks(),4);assert.equal(j.kills(),1)
})
test('unconfirmed heartbeat exits wait only',async t=>{
 t.mock.timers.enable({apis:['Date'],now:50000})
 const j=job({wait:(i,s)=>{t.mock.timers.tick(5000);return s}})
 assert.equal((await j.run(5)).status,'heartbeat-timeout');assert.equal(j.kills(),0)
})
test('failed status call retries three times without replaying job',async()=>{
 const j=job({wait:()=>{throw Error('check failed')}})
 assert.equal((await j.run()).status,'probe-failed');assert.equal(j.checks(),4);assert.equal(j.kills(),0)
})
test('temporary error recovers, failure and foreign owners are distinct',async()=>{
 const j=job({wait:(i,s)=>{if(i===1) throw Error('temporary');return {...s,status:'failed',exitCode:1}}})
 assert.equal((await j.run()).status,'failed');assert.equal(j.kills(),0)
 for(const info of [{owner:'other'},{attached:true},{owner:undefined}]){
  const k=job({info});assert.equal((await k.run()).status,'denied');assert.equal(k.checks(),0)
 }
})
test('explicit stop checks session, releases wait once',async()=>{
 const j=job({wait:()=>new Promise(()=>{})}), pending=j.run()
 assert.equal(j.watches.stop({}),false);assert.equal(j.watches.stop(j.session),true)
 assert.equal(j.watches.stop(j.session),false)
 assert.equal((await pending).status,'stopping');assert.equal(j.kills(),1)
})
test('natural stop trigger requires exact wording and one active session',async t=>{
 const r=runtime(t);let stops=0
 r.watches.stop=()=>{stops++;return true}
 r.send(msg('1','不要停止监听'));await r.tick(800)
 assert.equal(stops,0);r.send(msg('2','请停止监听！'));await r.tick(800)
 assert.equal(stops,1)
})
test('memory local and identity stay isolated, optional matching deduplicates',()=>{
 const rows=['经常使用中文','喜欢玫瑰花','你是某个助手','正在制作建筑模型','正在制作建筑模型','建筑模型测试'].map((content,i)=>({category:'preference',content,id:'m'+i,pinned:!i,createdAt:'2025-01-01',updatedAt:'2025-01-02',...(i===5?{visibility:'local'}:{})}))
 const result=relevant(forModel(rows),'如何优化建筑模型')
 assert.deepEqual(result.map(x=>x.id),['m0','m3']);assert.ok(render(result,256).length<=256)
})

function handoff(r,messages,step=2) {
  const {agent,live,turns,cfg}=r
  for (const m of messages) r.remove(m,false)
  const {items}=new SteerQueue().collect(agent.session,step,messages,messages)
  const plan=live.admitted(agent,items.map(x=>x.message),step)
  const notice=buildSteerMessage(items,'',x=>x,plan).content[0].text
  r.event('step/start',{turn:1,step})
  const speak=(args,commit=(_,type,data)=>r.records.push(data))=>turns.speak(agent,args,cfg,commit)
  return {items,plan,notice,speak}
}

test('quick A, pending B, two original messages, one new acknowledgement',async t=>{
  const r=runtime(t),a=msg('a','改成蓝色'),b=msg('b','保留原稿')
  r.send(a);await r.tick(600);r.send(b)
  const {plan,items,notice,speak}=handoff(r,[a,b])
  assert.deepEqual(plan.pending,[2]);assert.deepEqual(items.map(i=>i.message),[a,b])
  assert.match(notice,/#1已答、#2待答/);assert.match(notice,/填 "2"/)
  assert.equal(speak({message:'我会把颜色改成蓝色。',replyTo:'1'}).ok,false)
  assert.equal(speak({message:'重复回应全部',replyTo:'1,2'}).ok,false)
  assert.equal(speak({message:'独立回答。'}).ok,false)
  assert.equal(speak({message:'我会同时保留原稿。',replyTo:'2'}).ok,true)
  await r.tick(1000)
  assert.deepEqual(r.records.map(v=>v.messageIds),[['a'],['b']])
  assert.deepEqual(r.turns.reminder(r.agent.session),[])
  assert.equal(r.calls(),1)
})
test('urgent ordering keeps status tied to id even if text is identical',async t=>{
  const r=runtime(t),a=msg('a','同一文字'),b=msg('b','同一文字','interject-command')
  b.source.urgent=true
  r.send(a);await r.tick(610);r.send(b)
  const {items,plan,notice}=handoff(r,[a,b])
  assert.deepEqual(items.map(x=>x.message.id),['b','a'])
  assert.deepEqual(plan.pending,[1]);assert.match(notice,/#1待答、#2已答/)
  assert.deepEqual(r.turns.reminder(r.agent.session),[1])
  assert.deepEqual(r.turns.reminder(r.agent.session),[])
})
test('partial merged quick reply leaves only uncovered id pending',async t=>{
  const r=runtime(t,{reply:({count})=>parseAnswer('{"text":"蓝色。","covered":[2,2]}',count)})
  const a=msg('a','原稿是否保存了？'),b=msg('b','什么颜色？')
  r.send(a);r.send(b);await r.tick(610)
  assert.deepEqual(r.records[0].messageIds,['b'])
  const {plan,speak}=handoff(r,[a,b])
  assert.deepEqual(plan.pending,[1])
  assert.ok(speak({message:'正在检查原稿的保存情况。'}).ok)
  assert.deepEqual(r.records[1].messageIds,['a'])
})
test('malformed batch does not claim ids or display untrusted JSON',()=>{
  for(const v of ['not json','null','{"text":"内容","covered":[0,1]}','{"text":"内容","covered":[1,3]}','{"text":"内容","covered":[]}','{"text":"内容","covered":["2"]}']){
    assert.equal(parseAnswer(v,2),undefined)
  }
})
test('uncommitted quick reply and receipt do not suppress main reply',async t=>{
  const r=runtime(t,{failQuick:true}),a=msg('a','需要核实')
  r.send(a);await r.tick(600)
  assert.equal(r.records[0].kind,'receipt')
  assert.equal(r.records[0].acknowledgement,false)
  const {plan,speak}=handoff(r,[a])
  assert.deepEqual(plan.pending,[1])
  assert.throws(()=>speak({message:'先检查。',replyTo:'1'},()=>{throw Error('write failed')}))
  assert.equal(speak({message:'先检查。',replyTo:'#1'}).ok,true)
})
test('discard and edit after a successful quick answer invalidate only that id',async t=>{
  const r=runtime(t),a=msg('1','蓝色'),b=msg('2','原稿'),edit=msg('1','红色')
  r.send(a);r.send(b);await r.tick(600)
  r.remove(a);r.send(edit)
  assert.deepEqual(handoff(r,[edit,b]).plan.pending,[1])
})
test('all answered suppresses a second confirmation but allows new verified result',async t=>{
  const r=runtime(t),a=msg('a','改蓝色')
  r.send(a);await r.tick(600)
  const {speak,notice}=handoff(r,[a])
  assert.match(notice,/全部已回应/)
  assert.equal(speak({message:'稍后我会改蓝色。'}).ok,false)
  assert.equal(speak({message:'改成蓝色了，测试通过。',mood:'done'}).ok,true)
  r.event('step/start',{turn:1,step:3})
  assert.equal(speak({message:'颜色我会改的。',replyTo:'1'}).ok,false)
})
test('late quick model cannot outlive a host claim',async t=>{
  let resolve
  const r=runtime(t,{reply:()=>new Promise(f=>resolve=f)}),a=msg('a','现在到哪了？')
  r.send(a);await r.tick(600)
  const {speak}=handoff(r,[a])
  assert.ok(speak({message:'正在处理校验。'}).ok)
  resolve('过期回答');await r.tick(5000)
  assert.equal(r.records.length,1)
  assert.deepEqual(r.records[0].messageIds,['a'])
})
test('main reply specifies a subset, outstanding reminder includes only the rest',t=>{
  const r=runtime(t),a=msg('a','交付1'),b=msg('b','交付2'),c=msg('c','交付3')
  const {speak}=handoff(r,[a,b,c])
  assert.ok(speak({message:'先检查第一和第三项。',replyTo:'1,3'}).ok)
  assert.deepEqual(r.records[0].messageIds,['a','c'])
  assert.deepEqual(r.turns.reminder(r.agent.session),[2])
  const {plan}=handoff(r,[msg('d','补充')],3)
  assert.deepEqual(plan.pending,[2,4])
})
test('visible direct answer clears its reminder, interrupted text does not',t=>{
  const r=runtime(t),a=msg('a','改一下')
  handoff(r,[a])
  const data={turn:1,step:2,message:{content:[{type:'text',text:'已改好。'}]}}
  r.event('assistant/message',{...data,interrupted:true})
  assert.deepEqual(r.turns.reminder(r.agent.session),[1])
  r.event('assistant/message',data)
  assert.deepEqual(r.live.admitted(r.agent,[a],3).pending,[])
})
test('answer identity never crosses live session or turn',async t=>{
  const r=runtime(t),m=msg('a','检查')
  r.send(m);await r.tick(600)
  assert.equal(r.turns.handled({},'a'),undefined)
  r.end();r.event('turn/start',{turn:2})
  assert.deepEqual(r.turns.admit(r.agent.session,[m],1).pending,[1])
})
