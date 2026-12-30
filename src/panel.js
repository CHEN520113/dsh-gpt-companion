import { forModel, isolation } from './voice.js'
import { createHash } from 'node:crypto'
import { categories, fingerprint, MemoryError, requireValid, validId } from './policy.js'
import { render } from './prompt.js'

const revision = item => createHash('sha256').update(JSON.stringify(item)).digest('hex')
const result = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const fields = {
  'memory:list': ['query', 'category', 'includePending'],
  'memory:save': ['id', 'content', 'category', 'pinned', 'revision', 'suggestion', 'visibility'],
  'memory:delete': ['id', 'forget', 'topic', 'revision'],
  'memory:togglePin': ['id', 'pinned', 'revision'],
  'memory:ignore': ['suggestion'],
}

export function panelRoute(store, distiller, collecting, budget, mode=()=> 'original') {
  async function run(action, args, signal) {
    requireValid(Object.hasOwn(fields, action) && args && typeof args === 'object' && !Array.isArray(args) &&
      Object.keys(args).every(key => fields[action].includes(key)), '操作或参数不受支持。')
    for (const field of ['forget', 'pinned', 'includePending']) {
      requireValid(args[field] === undefined || typeof args[field] === 'boolean', '开关参数无效。')
    }
    requireValid(args.visibility === undefined || ['local','share','auto'].includes(args.visibility), '无效的记忆可见性。')
    const snapshot = store.read()
    const { id, category, query = '', pinned } = args
    if (action === 'memory:list') {
      requireValid(typeof query === 'string' && (!category || categories.includes(category)), '搜索参数无效。')
      const needle = query.trim().toLowerCase()
      const items = snapshot.items.filter(x => (!category || x.category === category) &&
        (x.id.toLowerCase().includes(needle) || x.content.toLowerCase().includes(needle)))
      const limit = budget()
      const output = {
        ok: true, total: items.length, count: snapshot.items.length,
        items: items.map(item => ({ ...item, isolated: isolation(item), revision: revision(item) })),
        isolated: snapshot.items.filter(isolation).length, budget: { focused: mode()==='focused', used: render(forModel(snapshot.items), limit).length, limit },
      }
      if (collecting() && args.includePending) {
        output.pending = distiller.preview(snapshot).map(entry => ({ ...entry, suggestion: fingerprint(entry.content) }))
      }
      return output
    }
    if (action === 'memory:ignore' || args.suggestion !== undefined) {
      requireValid(collecting() && distiller.preview(snapshot).some(x => fingerprint(x.content) === args.suggestion),
        '建议已经失效，请刷新。')
      if (action === 'memory:ignore') {
        distiller.ignore(args.suggestion)
        return { ok: true }
      }
    }
    let before
    if (action !== 'memory:save' || id !== undefined) {
      requireValid(validId(id), '记忆编号无效。')
      before = snapshot.items.find(item => item.id === id)
      requireValid(before && (args.revision === revision(before)),
        '记录已变化或已删除，请刷新后再操作。')
    }
    if (action === 'memory:delete') return store.delete(args, signal, before)
    if (action === 'memory:togglePin') {
      requireValid(typeof pinned === 'boolean', '请指定置顶状态。')
      return store.save({ ...before, pinned }, signal, before)
    }
    const saved = await store.save(args, signal, before)
    if (args.suggestion) distiller.ignore(args.suggestion)
    return saved
  }

  // Exact Connection routes are gated by the host's authenticated owner check.
  // The UI uses this channel only. Model tools stay on their userQuestions path.
  return {
    path: '/api/dsh-gpt-companion/memory', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      if (request.method !== 'POST' || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '') ||
          request.headers.get('sec-fetch-site') === 'cross-site') return result({ ok: false, note: '不支持的请求。' }, 403)
      try {
        const raw = await request.text()
        requireValid(raw.length <= 12000, '输入过长。')
        const input = JSON.parse(raw)
        requireValid(typeof input?.action === 'string', '缺少操作。')
        request.signal.throwIfAborted()
        return result(await run(input.action, input.args ?? {}, request.signal))
      } catch (error) {
        if (error instanceof MemoryError) return result({ ok: false, note: error.message }, 400)
        if (error instanceof SyntaxError) return result({ ok: false, note: '请求格式无效。' }, 400)
        return result({ ok: false, note: '记忆操作未完成，请刷新并检查本地文件。' }, 500)
      }
    },
  }
}
