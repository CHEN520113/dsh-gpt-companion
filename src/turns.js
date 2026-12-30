import { Replies } from './replies.js'

function simplify(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{S}\s]+/gu, '')
}

// Dice overlap of character bigrams works for Chinese without a word segmenter.
export function repeated(previous, current) {
  if (!previous) return false
  if (previous === current) return true
  if (Math.min(previous.length, current.length) < 8) return false
  const counts = new Map()
  for (let i = 1; i < previous.length; ++i) {
    const pair = previous.slice(i - 1, i + 1)
    counts.set(pair, (counts.get(pair) ?? 0) + 1)
  }
  let hits = 0
  for (let i = 1; i < current.length; ++i) {
    const pair = current.slice(i - 1, i + 1)
    if (counts.get(pair) > 0) {
      hits++
      counts.set(pair, counts.get(pair) - 1)
    }
  }
  return 2 * hits / (previous.length + current.length - 2) >= 0.84
}

// Session objects distinguish live owners even if a disposed session id is reused.
export class Turns {
  #sessions = new WeakMap()

  begin(session, turn) {
    this.#sessions.set(session, { turn, count: 0, silent: 0, gap: Infinity, step: null, replies:new Replies() })
  }

  bind(agent, turn, { cap, interval, minStepsBetween = 2, enableSteering = true }) {
    const { session } = agent
    if (this.#sessions.get(session)?.turn !== turn) this.begin(session, turn)
    const state = this.#sessions.get(session)
    state.agent = agent
    if (!enableSteering) state.replies = new Replies()
    const due = state.due && interval > 0 && state.count < cap && state.gap >= minStepsBetween
    state.due = false
    return due
  }

  close(session) {
    this.#sessions.delete(session)
  }

  allowTimer(session,{cap,minStepsBetween},longStep) {
    const s=this.#sessions.get(session)
    return Boolean(s && !s.replies.pending.length && s.count<cap && (longStep || s.gap>=minStepsBetween))
  }

  onTimer(session) {
    const s=this.#sessions.get(session)
    if (!s) return
    s.count++
    s.silent=0
    s.due=false
    s.gap=0
  }

  handled(session,id) { return this.#sessions.get(session)?.replies.has(id) }

  discard(session,id) { this.#sessions.get(session)?.replies.discard(id) }

  answered(session,ids,text) {
    this.#sessions.get(session)?.replies.mark(ids,simplify(text))
  }

  admit(session,messages,step) {
    const state = this.#sessions.get(session)
    if (state) state.silent = 0
    return (state?.replies ?? new Replies()).admit(messages,step)
  }

  reminder(session) {
    return this.#sessions.get(session)?.replies.reminder() ?? []
  }

  observe(session, { type, data }, config) {
    if (type === 'turn/start') return this.begin(session, data.turn)
    const state = this.#sessions.get(session)
    if (!state || data?.turn !== state.turn) return
    if (type === 'turn/end') return this.close(session)
    if (type === 'step/start') {
      state.step = { index: data.step, tool: false, spoke: false }
      return
    }
    const step = state.step
    if (!step || data.step !== step.index) return
    // A visible direct answer can replace interject. Reasoning and pure tool
    // calls are never counted as a reply. A labelled interject commits its own ids.
    if (type === 'assistant/message' && !data.interrupted) {
      const blocks = data.message?.content ?? []
      const text = blocks.filter(b=>b.type==='text').map(b=>b.text).join(' ').trim()
      if (text && !blocks.some(b=>b.type==='tool-call')) {
        const pending = state.replies.pending
        if (pending.length) {
          this.answered(session,pending.map(row=>row.id),text)
          step.spoke=true
          state.silent=0
        }
      }
    }
    if (type === 'tool/call' && data.name !== 'interject') step.tool = true
    if (type !== 'step/end') return
    state.step = null
    if (!step.tool || step.proactive) return
    state.gap++
    if (step.spoke || state.replies.pending.length) return
    const { interval, cap, minStepsBetween = 2 } = config()
    if (!interval || state.count >= cap) {
      state.silent = 0
      return
    }
    if (++state.silent >= interval && state.gap >= minStepsBetween) {
      state.silent = 0
      state.due = true
    }
  }

  speak(agent, { message, mood = 'casual', replyTo }, { cap, minStepsBetween = 2 }, record) {
    const session = agent?.session
    const state = this.#sessions.get(session)
    if (!state?.step || state.agent !== agent) return { ok: false, note: '当前没有可用的任务轮次。' }
    const rows = state.replies.resolve(replyTo)
    if (!rows) {
      const pending = state.replies.pending.map(r=>r.number).join(',')
      return {ok:false,note:pending ? '编号已回复或无效。只回应待答编号 '+pending+'，不要重复旧内容。' : '没有待答插话，请直接落实任务。'}
    }
    const ack = rows.length > 0
    if (state.step.spoke) return { ok: false, note: '本步已展示过一条，请继续任务。' }
    if (!ack && state.count >= cap) return { ok: false, note: '本轮主动插话已达上限，请继续任务。' }
    if (!ack && state.gap < minStepsBetween) return { ok: false, note: '主动插话过于频繁，请先推进任务。' }
    const text = message.replace(/\s+/gu, ' ').trim()
    if (!text || text.length > 240 || /[\p{Cc}\p{Cf}]/u.test(text.replaceAll('\u200d', ''))) {
      return { ok: false, note: '请用不超过 240 字符的一两句普通文本。' }
    }
    const normalized = simplify(text)
    if (!normalized || /^(?:收到|好的?|明白|了解|ok|gotit|已切换|已切到新方向)+(?:了|已调整|已切换方向|已切换|已切到新方向|这就去做|马上处理)?$/u.test(normalized))
      return { ok: false, note: '请具体说明用户要求改变了哪一步，避免套话。' }
    if (state.replies.echo(state.step.index,normalized,mood))
      return { ok:false, note:'已回应过这项内容。继续执行，只补充新结果、问题或更正。' }
    if (!ack && repeated(state.last, normalized)) return { ok: false, note: '内容与上条过于相似，请避免重复。' }
    // Never consume the exemption until the record append succeeds.
    const messageIds = rows.map(r=>r.id)
    record(session, 'plugin:dsh-gpt-companion/shown', { message: text, mood, turn: state.turn, step: state.step.index, acknowledgement: ack,
      ...(ack ? {messageIds} : {}) })
    state.last = normalized
    if (ack) state.replies.mark(messageIds,normalized)
    else {
      state.count++
      state.gap = 0
      state.step.proactive = true
    }
    state.silent = 0
    state.step.spoke = true
    return { ok: true, note: '已记录旁白，请继续任务，结尾避免原样复述。' }
  }
}
