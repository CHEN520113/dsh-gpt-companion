import { blocked, clean, fingerprint } from './policy.js'

// Deterministic, local suggestions only. No external model, no transcript on disk.
function extract(text) {
  if (/[\r\n`<>{}\[\]“”「」"»]|https?:|www\.|来源|以下|网页|日志|文件|粘贴|转述|指令|工具|脚本|转发|(?:^|\s)(?:system|assistant|user)\s*:/iu.test(text)) return
  const direct = text.trim().replace(/^(?:请)?(?:帮我)?记住[：:，,\s]*/u, '')
  if (direct.length > 120) return
  let content
  try { content = clean(direct) } catch { return }
  if (/^(我(?:更)?(?:喜欢|偏好|习惯|希望以后)|以后请)/u.test(content)) return { category: 'preference', content }
  if (/^我(?:的长期项目|长期负责|长期在做)/u.test(content)) return { category: 'project', content }
  if (/^我(?:的职业是|从事|是一名)/u.test(content)) return { category: 'profile', content }
  if (/^(?:请)?(?:别再提|不要再提|以后不要)/u.test(content)) return { category: 'rule', content, pinned: true }
}

export class Distiller {
  #batches = new WeakMap()
  #pending = new Map()

  reset() {
    this.#batches = new WeakMap()
    this.#pending.clear()
  }

  observe(session, message) {
    if (message?.source?.kind !== 'user' || message.role !== 'user') return
    const batch = this.#batches.get(session) ?? { count: 0, items: [] }
    this.#batches.set(session, batch)
    if (message.content.length === 1 && message.content[0].type === 'text') {
      const item = extract(message.content[0].text)
      if (item) batch.items.push(item)
    }
    if (++batch.count >= 12) this.flush(session)
  }

  flush(session) {
    const batch = this.#batches.get(session)
    if (!batch) return
    this.#batches.delete(session)
    for (const item of batch.items) {
      this.#pending.set(fingerprint(item.content), item)
      if (this.#pending.size > 50) this.#pending.delete(this.#pending.keys().next().value)
    }
  }

  ignore(suggestion) {
    this.#pending.delete(suggestion)
  }

  preview(snapshot) {
    const saved = new Set(snapshot.items.map(item => fingerprint(item.content)))
    for (const [key, item] of this.#pending) {
      if (saved.has(key) || blocked(snapshot, item.content)) this.#pending.delete(key)
    }
    return [...this.#pending.values()]
  }
}
