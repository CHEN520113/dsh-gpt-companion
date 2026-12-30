import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { acquireLock } from './lock.js'
import { blocked, categories, clean, fingerprint, GENERAL_RULE, MemoryError, requireValid, validId } from './policy.js'

const iso = () => new Date().toISOString()
const newId = () => 'mem_' + randomUUID()
const isTime = x => typeof x === 'string' && Number.isFinite(Date.parse(x))
const queues = new Map()

function parseStore(raw) {
  const data = JSON.parse(raw)
  if (data?.version !== 1 && Number.isInteger(data?.version)) throw new VersionError()
  const check = value => requireValid(value, '记忆文件结构损坏。')
  check(data?.version === 1 && isTime(data.updatedAt) && Array.isArray(data.items))
  check(data.tombstones === undefined || Array.isArray(data.tombstones))
  const tombstones = (data.tombstones ?? []).map(value => {
    check(typeof value === 'string' && value.length)
    return /^sha256:[a-f0-9]{64}$/.test(value) ? value : fingerprint(value)
  })
  const ids = new Set()
  const items = data.items.map(item => {
    check(validId(item?.id) && !ids.has(item.id) && categories.includes(item.category))
    ids.add(item.id)
    check(isTime(item.createdAt) && isTime(item.updatedAt))
    check(item.pinned === undefined || typeof item.pinned === 'boolean')
    return {
      id: item.id, category: item.category, content: clean(item.content), pinned: item.pinned ?? false,
      ...(['local','share'].includes(item.visibility) ? { visibility: item.visibility } : {}),
      createdAt: item.createdAt, updatedAt: item.updatedAt,
    }
  })
  return { version: 1, updatedAt: data.updatedAt, tombstones, items }
}

class VersionError extends MemoryError {
  constructor() { super('记忆文件版本不受支持，已停止写入。') }
}

function candidate(path) {
  try {
    return parseStore(readFileSync(path, 'utf8').replace(/^\uFEFF/u, ''))
  } catch (error) {
    if (error instanceof VersionError) throw error
    if (error.code === 'ENOENT') return undefined
    if (error instanceof SyntaxError || error instanceof MemoryError) return null
    throw new MemoryError('无法读取记忆文件，请检查权限。')
  }
}

function replace(path, json) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  const fd = openSync(tmp, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, json, 'utf8')
      fsyncSync(fd)
    } finally { closeSync(fd) }
    renameSync(tmp, path)
  } catch (error) {
    try { unlinkSync(tmp) } catch { /* Best effort for an interrupted write. */ }
    throw error
  }
}

export class Store {
  constructor(directory, warn = console.warn) {
    this.directory = directory
    this.path = join(directory, 'memories.json')
    this.backup = this.path + '.bak'
    this.warn = warn
  }

  read() {
    const main = candidate(this.path)
    if (main) return main
    const backup = candidate(this.backup)
    if (backup) {
      this.warn('主记忆文件缺失或损坏，暂用有效备份。下次成功写入时修复主文件。')
      return backup
    }
    if (main === undefined && backup === undefined) return { version: 1, items: [], tombstones: [], updatedAt: iso() }
    throw new MemoryError('记忆文件损坏且无有效备份，已停止读写，请先人工恢复。')
  }

  #mutate(change, signal) {
    const previous = queues.get(this.path) ?? Promise.resolve()
    const job = previous.then(() => {
      signal?.throwIfAborted()
      mkdirSync(this.directory, { recursive: true, mode: 0o700 })
      const lock = this.path + '.lock'
      const fd = acquireLock(lock, this.warn)
      try {
        const data = this.read()
        const old = JSON.stringify(data, null, 2)
        const { result, redact } = change(data)
        data.updatedAt = iso()
        const next = JSON.stringify(data, null, 2)
        // Never copy an unvalidated primary over a usable backup. For updates and
        // removals the backup must no longer contain the superseded text.
        replace(this.backup, redact ? next : old)
        replace(this.path, next)
        return result
      } finally {
        closeSync(fd)
        unlinkSync(lock)
      }
    })
    const tail = job.then(() => {}, () => {})
    queues.set(this.path, tail)
    tail.then(() => { if (queues.get(this.path) === tail) queues.delete(this.path) })
    return job
  }

  save({ id, category, content, pinned, visibility }, signal, before) {
    return this.#mutate(data => {
      requireValid(categories.includes(category), '无效记忆分类。')
      requireValid(pinned === undefined || typeof pinned === 'boolean', '置顶标志必须为布尔值。')
      const text = clean(content)
      requireValid(!blocked(data, text), '此内容已有删除记录，已阻止重复写入。')
      const existing = data.items.find(x => x.id === id)
      requireValid(!before || isDeepStrictEqual(existing, before), '审批期间记忆已发生变化，请重新核对。')
      requireValid(id === undefined || existing, '没有对应记忆，更新时请检查 ID。')
      const duplicate = data.items.find(x => x.id !== id && fingerprint(x.content) === fingerprint(text))
      requireValid(!duplicate, '相同内容已存在，修改时请指定原 ID。')
      const now = iso()
      // An explicit release only covers the reviewed wording. Preserve a local-only lock on edits.
      const scope = visibility ?? (existing?.content === text || existing?.visibility === 'local' ? existing?.visibility : undefined)
      const item = {
        ...(['share','local'].includes(scope) ? { visibility: scope } : {}),
        id: existing?.id ?? newId(), category, content: text, pinned: pinned ?? existing?.pinned ?? false,
        createdAt: existing?.createdAt ?? now, updatedAt: now,
      }
      if (existing) Object.assign(existing, item)
      else data.items.push(item)
      return { result: { ok: true, id: item.id, count: data.items.length }, redact: !!existing || data.items.length === 1 }
    }, signal)
  }

  delete({ id, forget = true, topic }, signal, before) {
    return this.#mutate(data => {
      const item = data.items.find(x => x.id === id)
      requireValid(!before || isDeepStrictEqual(item, before), '审批期间记忆已发生变化，请重新核对。')
      requireValid(item, '没有对应记忆，未作更改。')
      const key = fingerprint(item.content)
      data.items = data.items.filter(x => x.id !== id)
      if (!data.tombstones.includes(key)) data.tombstones.push(key)
      const result = { ok: true, id }
      if (forget && item.category !== 'rule') {
        let rule = GENERAL_RULE
        if (topic !== undefined) {
          const label = clean(topic)
          requireValid(label.length <= 32 && fingerprint(label) !== key, '可选主题需为用户允许保留的简短标签，也可以省略。')
          rule = `用户不希望主动提及「${label}」。`
        }
        if (!blocked(data, rule)) {
          let constraint = data.items.find(x => x.category === 'rule' && x.content === rule)
          if (!constraint) {
            const now = iso()
            constraint = { id: newId(), category: 'rule', pinned: true, content: rule, createdAt: now, updatedAt: now }
            data.items.push(constraint)
          }
          constraint.pinned = true
          result.ruleId = constraint.id
        }
      }
      result.count = data.items.length
      return { result, redact: true }
    }, signal)
  }

  list({ query = '', category, limit } = {}, filter = rows => rows) {
    const q = query.trim().toLowerCase()
    const items = filter(this.read().items).filter(x =>
      (!category || x.category === category) && (!q || x.content.toLowerCase().includes(q) || x.id.toLowerCase().includes(q)))
    return { ok: true, total: items.length, items: limit === undefined ? items : items.slice(0, Math.min(50, Math.max(1, limit))) }
  }
}
