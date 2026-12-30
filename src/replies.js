// One index per live turn. The DSH message id is authoritative; short numbers
// are only references for the model, assigned AFTER urgent sorting.
export class Replies {
  #rows = new Map()
  #next = 1
  #handoff
  #recent = []

  get pending() {
    return [...this.#rows.values()].filter(r => r.number && !r.answered)
  }

  has(id) { return this.#rows.has(id) }

  discard(id) {
    this.#rows.delete(id)
    this.#recent = this.#recent.filter(entry => !entry.ids.includes(id))
  }

  // Commit only after the corresponding visible record was appended.
  mark(ids, normalized) {
    for (const id of ids) {
      const row = this.#rows.get(id) ?? {id}
      row.answered = true
      this.#rows.set(id,row)
    }
    if (normalized && ids.length) {
      this.#recent.push({ids,normalized})
      if (this.#recent.length > 12) this.#recent.shift()
    }
  }

  admit(messages,step) {
    const rows = messages.map(({id}) => {
      const row = this.#rows.get(id) ?? {id}
      row.number ??= this.#next++
      this.#rows.set(id,row)
      return {number:row.number,answered:!!row.answered}
    })
    this.#handoff = step
    return {rows, pending:this.pending.map(r=>r.number)}
  }

  reminder() {
    const rows = this.pending.filter(r=>!r.reminded)
    for (const row of rows) row.reminded = true
    return rows.map(r=>r.number)
  }

  resolve(replyTo) {
    const pending = this.pending
    // Legacy tool users do not pass replyTo. Their one reply covers the
    // unanswered portion only, never an item with an existing answer.
    if (replyTo == null || replyTo === '') return pending
    if (typeof replyTo !== 'string' || !/^\s*#?\d+(?:\s*[,，、]\s*#?\d+)*\s*$/u.test(replyTo)) return
    const requested = new Set(replyTo.match(/\d+/gu).map(Number))
    const selected = pending.filter(r => requested.has(r.number))
    if (selected.length === requested.size) return selected
  }

  // No second unscoped confirmation during the handoff step. Do not apply
  // approximate matching to a result: even a one-digit change can matter.
  echo(step, normalized, mood) {
    if (this.#recent.some(entry=>entry.normalized===normalized)) return true
    return this.#handoff===step && !this.pending.length && mood==='casual'
  }
}
