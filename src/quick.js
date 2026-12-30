import { clean } from './policy.js'
import { styleText } from './voice.js'

export function userText(message) {
  return (message?.content ?? []).filter(b => b.type === 'text').map(b => b.text).join(' ').replace(/\s+/gu, ' ').trim()
}

// Never replay the transcript, agent prompts, tool arguments or attachments here.
function excerpt(raw, max) {
  try {
    const text = clean(raw)
    if (/(?:https?:\/\/|[A-Z]:[\\/]|\\\\|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b)/iu.test(text)) return ''
    return text.length <= max ? text : [...text].slice(0,max - 1).join('') + '…'
  } catch { return '' }
}

export function prepareReply(state, entries, config) {
  const additions = []
  for (const {message} of entries) {
    if (!message.content?.every(b => b.type === 'text')) return
    const text = userText(message)
    if (text.length > 420 || !excerpt(text, 420)) return
    additions.push(text)
  }
  if (!additions.length || additions.join(' ').length > 520) return
  const system = [
    '你是正在处理本轮任务的助手。只回答本次插话，之前的补充仅供参考。说明新要求如何影响后续工作或回答问题，最多两句，用用户的语言，不复述原话。',
    '主任务尚未接收本批插话。你不能执行工具、改变、暂停或完成任何操作。只凭给定状态作答，不猜测进度、结论、剩余时间或身份。区分当前事实与接下来要做的事。若需要核实，说清待核实项。不要输出推理、命令或敏感信息。',
    styleText(config).slice(0,355),
    ...(additions.length>1?['请合并回应本次插话。仅返回 JSON {"text":"简短答复","covered":[1,2]}，covered 只列这次确实已回答的条目序号，从 1 起。']:[]),
  ].join('\n')
  return { system, count:additions.length, input: JSON.stringify({
    本轮任务摘要: excerpt(state.task,175), 当前状态: state.status,
    此前补充: excerpt(state.previous,100), 本次插话: additions,
  }) }
}

// An ambiguous batch falls back to the main task without displaying raw JSON
// or silently treating unrelated items as answered.
export function parseAnswer(raw,count) {
  let text=raw, covered
  if (count>1) {
    let parsed
    try { parsed=JSON.parse(raw) } catch { return }
    if (!Array.isArray(parsed?.covered) || !parsed.covered.length ||
        !parsed.covered.every(n=>Number.isInteger(n)&&n>=1&&n<=count)) return
    text=parsed.text
    covered=[...new Set(parsed.covered)]
  }
  if (typeof text!=='string') return
  text=text.replace(/\s+/gu,' ').trim()
  if (!text || text.length > 280 || /<[/!]?[\w-]+|\x60{3}/u.test(text) || !excerpt(text,280)) return
  return covered ? {text,covered} : text
}

export function quickResponder(llm, createUserMessage, BlockAssembler) {
  return async ({ agent, system, input, signal, count=1 }) => {
    const {provider,model} = agent.model.current() ?? {}
    const service = llm()
    if (!provider || !model || !service?.prepareCall) return
    const call = await service.prepareCall({provider,model,maxTokens:180},signal,(controls,info) => {
      const efforts = info.reasoning?.efforts
      const lowest = efforts?.find(e => e.id === 'off') ?? efforts?.[0]
      return lowest ? {...controls,reasoningEffort:lowest.id} : controls
    })
    signal.throwIfAborted()
    const message = createUserMessage({source:{kind:'dsh-gpt-companion-quick'},content:[{type:'text',text:input}]})
    const blocks = new BlockAssembler()
    for await (const chunk of call.stream({
      ...call.config,system, messages:[message],sessionId:agent.session.id, purpose:'companion-reply', signal,
    })) {
      signal.throwIfAborted()
      blocks.push(chunk)
    }
    signal.throwIfAborted()
    if (blocks.finish?.kind !== 'stop') return
    const answer = blocks.blocks().filter(b => b.type === 'text').map(b => b.text).join('').replace(/\s+/gu,' ').trim()
    return parseAnswer(answer,count)
  }
}
