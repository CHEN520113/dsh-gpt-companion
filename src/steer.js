// DSH owns delivery, editing, cancellation and recovery in its durable next-step
// inbox. This short-lived batch only orders messages that survived pre-step policy.
export const defaultPrefix = '用户中途插话。先结合语境和当前性格调用一次 interject，具体回应这次变化，不用固定套话。再按新要求调整后续步骤，停止冲突操作，保留其余目标。'
export const commandSource = 'interject-command'
const plain = message => message.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim()

export function parseSteer(input) {
  const line = input.trim()
  const urgent = /^--urgent(?:\s|$)/u.test(line)
  const text = urgent ? line.slice(8).trim() : line
  if (!text || text.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(text)) return
  return { text, urgent }
}

export function steerCommand(config, createMessage) {
  return {
    name: 'steer',
    description: '在当前任务下一步调整方向。加 --urgent 可排在同批普通补充前。',
    input: { hint: '[--urgent] 新要求' },
    recordInput: true,
    handler({ agent, rawInput, signal }) {
      signal.throwIfAborted()
      if (!config.enableSteering.get()) return { kind: 'error', text: '插件的中途纠偏已关闭。' }
      if (agent.status !== 'running') return { kind: 'error', text: '当前没有运行中的任务，请直接发送普通消息。' }
      const parsed = parseSteer(rawInput)
      if (!parsed) return { kind: 'error', text: '用法 /steer [--urgent] 新要求，正文限 1 至 2000 字符。' }
      agent.steer(createMessage({
        source: { kind: commandSource, form: 'notice', summary: '用户提交的纠偏要求', urgent: parsed.urgent },
        content: [{ type: 'text', text: parsed.text }],
      }))
      return { kind: 'success', text: '已提交给下一步。正在执行的操作不会被强制中断。' }
    },
  }
}

export class SteerQueue {
  #queues = new WeakMap()

  push(session, text, { urgent = false, message } = {}) {
    if (!session || typeof text !== 'string' || !text.trim() || text.trim().length > 2000) return false
    const queue = this.#queues.get(session) ?? []
    queue.push({ text: text.trim(), urgent, message })
    this.#queues.set(session, queue)
    return true
  }

  drain(session) {
    const items = this.#queues.get(session) ?? []
    this.clear(session)
    return items.sort((a, b) => Number(b.urgent) - Number(a.urgent))
  }

  clear(session) { this.#queues.delete(session) }

  // Never classify material added by another middleware by matching its text.
  // Preserve ids, RPC receipts, attachment blocks and non-steering message slots.
  collect(session, step, claimed, accepted, native = true) {
    const ids = new Set(claimed.filter(m => m.role === 'user' &&
      (m.source.kind === commandSource || (native && step > 1 && m.source.kind === 'user'))).map(m => m.id))
    const positions = []
    for (const [i, message] of accepted.entries()) {
      if (!ids.has(message.id) || message.role !== 'user') continue
      const command = message.source.kind === commandSource
      if (!command && message.source.kind !== 'user') continue
      const body = plain(message)
      // The host may admit long or attachment-only inputs. Keep the original
      // message in full, without making a second large copy in the plugin log.
      const summary = body.length > 2000 ? '长消息，详见原始用户输入' : body || '附件，详见原始用户输入'
      if (this.push(session, summary, { urgent: command && message.source.urgent === true, message })) {
        positions.push(i)
        ids.delete(message.id)
      }
    }
    return { positions, items: this.drain(session) }
  }
}

export function buildSteerMessage(items, prefix, createMessage, {rows,pending}) {
  const count = items.filter(x => x.urgent).length
  const priority = count ? `本批前 ${count} 条为优先补充。` : ''
  const order = rows.map(r=>'#'+r.number+(r.answered?'已答':'待答')).join('、')
  const task = pending.length
    ? (prefix?.trim() || defaultPrefix).slice(0,500) + '只合并回应待答编号，在 interject 的 replyTo 填 "' + pending.join(',') + '"。'
    : '全部已回应，直接执行，不再确认。'
  return createMessage({
    source: { kind: 'user-steer', form: 'notice', summary: '用户中途插话' },
    content: [{ type: 'text', text: '本批用户插话按出现顺序为 '+order+'。'+priority+task+
      '已答仅表示说过，仍须落实原文。结尾只补充实际结果、核验、问题或更正，不复述承诺。' }],
  })
}
