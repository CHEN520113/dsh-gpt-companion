window.__ModuleLoader__.load({
  id: 'dsh-gpt-companion',
  factory(require) {
    const { createElement: h, useState, useRef, useEffect } = require('react')
    const labels = { profile: '个人资料', preference: '偏好', project: '项目', rule: '规则' }
    const icons = {
      plus: 'M12 5v14M5 12h14', refresh: 'M20 10a8.2 8.2 0 1 0-1.8 7M20 4v6h-6',
      search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
      edit: 'M14 5l5 5M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1z',
      pin: 'M8 3h8M9 3v7l-4 4v1h14v-1l-4-4V3M12 15v6',
      trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
    }
    const icon = name => h('svg', {
      width: 16, height: 16, viewBox: '0 0 24 24', stroke: 'currentColor', strokeWidth: 1.75,
      strokeLinejoin: 'round', strokeLinecap: 'round', fill: 'none', 'aria-hidden': true,
    }, h('path', { d: icons[name] }))
    const css = `
    .gm32{--line:var(--dsw-alias-border-l2,#8884);--muted:var(--dsw-alias-label-secondary,#747980);--blue:var(--dsw-alias-brand-primary,#3369df);--tint:color-mix(in srgb,var(--blue) 9%,transparent);--red:light-dark(#bf3434,#ff9393);color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:1.55;min-width:0;container-type:inline-size;text-align:start;margin:12px 0 22px}
    .gm32 *{box-sizing:border-box}
    .gm32 .gm-box{border:1px solid var(--line);border-radius:16px;padding:18px}
    .gm32 .gm-row,.gm32 button,.gm32 .gm-field{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .gm32 .gm-between{justify-content:space-between}
    .gm32 h3,.gm32 h4,.gm32 p{margin:0;font:inherit}
    .gm32 h3{font-size:17px;font-weight:620}
    .gm32 h4{font-weight:600}
    .gm32 small,.gm32 .gm-sub{color:var(--muted);font-size:12px}
    .gm32 button,.gm32 select,.gm32 input:not([type=checkbox],[type=radio]){font:inherit;font-size:13px;color:inherit;background:transparent;border:1px solid var(--line);border-radius:9px;line-height:1.4;padding:8px 10px;min-width:0}
    .gm32 button,.gm32 select,.gm32 label{cursor:pointer}
    .gm32 button{justify-content:center;gap:5px;flex-wrap:nowrap;white-space:nowrap}
    .gm32 select option{color:CanvasText;background:Canvas}
    .gm32 button:hover{background:var(--tint);color:var(--blue)}
    .gm32 :where(input,select,button):focus-visible{outline:2px solid var(--blue);outline-offset:2px}
    .gm32 button:disabled{cursor:default;opacity:.55}
    .gm32 .gm-action{border-color:transparent;background:var(--blue);color:var(--dsw-alias-label-primary-foreground,white)}
    .gm32 .gm-action:hover{color:var(--dsw-alias-label-primary-foreground,white);background:var(--blue);filter:brightness(.92)}
    .gm32 .gm-flat{padding:5px 7px;border-color:transparent;color:var(--muted)}
    .gm32 .gm-yes,.gm32 .gm-chip{color:var(--blue);background:var(--tint)}
    .gm32 .gm-chip{font-size:12px;padding:2px 8px;border-radius:6px;font-weight:520}
    .gm32 .gm-del:hover,.gm32 .gm-error{color:var(--red);background:color-mix(in srgb,var(--red) 9%,transparent)}
    .gm32 .gm-error{padding:10px;margin:10px 0;border-radius:8px;overflow-wrap:anywhere}
    .gm32 .gm-danger,.gm32 .gm-danger:hover{color:white;background:#bc3838}
    .gm32 progress{display:block;width:100%;height:5px;appearance:none;border:none;border-radius:4px;background:var(--line);margin:12px 0 16px;overflow:hidden}
    .gm32 progress::-webkit-progress-bar{background:transparent}
    .gm32 progress::-webkit-progress-value{background:var(--blue);border-radius:4px}
    .gm32 .gm-search{position:relative;flex:1;min-width:145px}
    .gm32 .gm-search svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--muted)}
    .gm32 .gm-search input[type=search]:not([type=checkbox]){width:100%;padding-left:34px}
    .gm32 .gm-list{max-height:60vh;overflow:auto;overscroll-behavior:contain;margin:12px 0 0}
    .gm32 article{border-top:1px solid var(--line);padding:13px 2px}
    .gm32 article:last-child{padding-bottom:2px}
    .gm32 .gm-body{overflow-wrap:anywhere;white-space:pre-wrap;user-select:text;margin:6px 0}
    .gm32 .gm-empty{padding:25px 4px;text-align:center;color:var(--muted)}
    .gm32 .gm-pending{margin-top:16px;background:var(--tint);padding:12px;border-radius:10px}
    .gm32 .gm-pending article{margin-top:8px}
    .gm32 dialog{position:fixed;inset:0;margin:auto;padding:22px;width:min(450px,92vw);max-height:90vh;overflow:auto;color:inherit;background:var(--dsw-alias-bg-layer-1,Canvas);border:1px solid var(--line);border-radius:18px;box-shadow:0 18px 80px #0003}
    .gm32 dialog::backdrop{background:#17233855}
    .gm32 dialog form{display:grid;gap:16px}
    .gm32 dialog label{display:flex;align-items:center;gap:6px}
    .gm32 dialog :where(select,input[type=text]){display:block;width:100%;margin-top:6px}
    .gm32 input:is([type=checkbox],[type=radio]){margin:0;accent-color:var(--blue);width:15px;height:15px}
    .gm32 .gm-foot{display:flex;gap:8px;justify-content:flex-end}
    @container (max-width:440px){.gm32 .gm-box{padding:12px}.gm32 .gm-row{gap:6px}.gm32 .gm-flat{padding:5px}.gm32 .gm-filter select{flex:1 1 auto}}
    `
    const options = () => Object.entries(labels).map(([key, label]) => h('option', { key, value: key }, label))
    const notice = message => message && h('p', { role: 'alert', className: 'gm-error' }, message)
    function button(text, onClick, className = '', symbol, extra) {
      return h('button', { type: 'button', onClick, className, ...extra }, symbol && icon(symbol), text)
    }
    async function request(action, args, signal) {
      const send = globalThis.__DSH_TRANSPORT__?.fetch ?? ((url, init) => fetch(url, init))
      const url = new URL('api/dsh-gpt-companion/memory', document.baseURI)
      const res = await send(url.href, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, args }), signal,
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.note || '记忆服务不可用，请检查插件状态后刷新。')
      return data
    }

    function Editor({ entry, deleting, busy, error, close, submit }) {
      const ref = useRef(null)
      const [category, setCategory] = useState(entry.category || 'preference')
      const [content, setContent] = useState(entry.content || '')
      const [pinned, setPinned] = useState(!!entry.pinned)
      const [visibility, setVisibility] = useState(entry.visibility || 'auto')
      const [forget, setForget] = useState(entry.category !== 'rule')
      const title = deleting ? '删除这条记忆？' : entry.id ? '编辑记忆' : entry.suggestion ? '确认建议' : '新增记忆'
      useEffect(() => {
        const el = ref.current
        el.showModal()
        el.querySelector(deleting ? 'button' : 'input[type=text]')?.focus()
        return () => el.close()
      }, [])
      function save(e) {
        e.preventDefault()
        const { id, revision, suggestion } = entry
        if (busy) return
        if (deleting) submit('memory:delete', { id, revision, forget })
        else submit('memory:save', { id, revision, suggestion, category, content, pinned, visibility })
      }
      return h('dialog', { ref, 'aria-label': title, onCancel(e) { e.preventDefault(); if (!busy) close() } },
        h('form', { onSubmit: save },
          h('h3', null, title),
          ...(deleting ? [
            h('p', { className: 'gm-body', dir: 'auto' }, entry.content),
            ...(entry.category === 'rule' ? [h('p', null, '删除规则本身不会生成新的遗忘规则。')] :
              [true, false].map(option => h('label', { key: String(option) },
                h('input', { type: 'radio', name: 'forget', checked: option === forget, onChange: () => setForget(option) }),
                option ? '删除并建立遗忘规则' : '仅纠错删除'))),
            h('small', null, '两种方式都会清除本地记忆和备份中的这条内容，阻止相同内容再次写入。历史对话仍会保留。'),
          ] : [
            h('div', null, '分类', h('select', { 'aria-label': '记忆分类', value: category, onChange: e => setCategory(e.target.value) }, options())),
            h('div', null, h('div', { className: 'gm-row gm-between' }, '内容', h('small', null, content.length + ' / 600')),
              h('input', { type: 'text', 'aria-label': '记忆内容', placeholder: '例如，回答时先给结论，再解释原因', required: true,
                value: content, onChange: e => setContent(e.target.value) })),
            h('label', null, h('input', { type: 'checkbox', checked: pinned, onChange: e => setPinned(e.target.checked) }), '置顶，优先用于新对话'),
            h('div',null,'使用范围',h('select',{'aria-label':'记忆使用范围',value:visibility,onChange:e=>setVisibility(e.target.value)},
              h('option',{value:'auto'},'自动 · 识别并隔离助手人设'),
              h('option',{value:'local'},'仅本机面板 · 不提供给模型'),
              h('option',{value:'share'},'允许用于对话 · 解除隔离'))),
            h('small', null, '记忆以明文保存在本机，可能发送给模型。请勿保存敏感信息。'),
          ]),
          notice(error),
          h('div', { className: 'gm-foot' },
            button('取消', close, '', null, { disabled: busy }),
            h('button', { type: 'submit', className: deleting ? 'gm-danger' : 'gm-action',
              disabled: busy || (!deleting && (!content.trim() || content.length > 600)) },
              busy ? '处理中…' : deleting ? '确认删除' : '保存'))))
    }

    function MemoryPanel() {
      const [data, setData] = useState(null)
      const [filter, setFilter] = useState('')
      const [query, setQuery] = useState('')
      const [editor, setEditor] = useState(null)
      const [busy, setBusy] = useState(true)
      const [error, setError] = useState('')
      const [status, setStatus] = useState('')
      const active = useRef()
      async function refresh(action, args) {
        if (active.current) return
        const op = active.current = new AbortController()
        let saved = false
        setBusy(true)
        setError('')
        setStatus('')
        try {
          if (action) {
            await request(action, args, op.signal)
            if (op.signal.aborted) return
            saved = true
            setEditor(null)
            setStatus(({ 'memory:save': '已保存', 'memory:delete': '已删除', 'memory:ignore': '已忽略' })[action] || '置顶状态已更新')
            if (action === 'memory:save') { setQuery(''); setFilter('') }
          }
          const result = await request('memory:list', { includePending: true }, op.signal)
          if (!op.signal.aborted) setData(result)
        } catch (e) {
          if (!op.signal.aborted) setError(saved ? '变更已保存，请刷新列表。' : e.message)
        } finally {
          if (active.current === op) { active.current = null; setBusy(false) }
        }
      }
      useEffect(() => {
        refresh()
        return () => { active.current?.abort(); active.current = null }
      }, [])
      function open(entry, deleting = false) { setError(''); setStatus(''); setEditor({ entry, deleting }) }
      const needle = query.trim().toLowerCase()
      const list = (data?.items || []).filter(item => (!filter || item.category === filter) &&
        [item.content, item.id].some(s => s.toLowerCase().includes(needle)))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
      const usage = data?.budget
      const chip = item => h('span', { className: 'gm-chip', title: item.category }, labels[item.category])
      const disabled = { disabled: busy }
      return h('section', { className: 'gm32', 'aria-label': '记忆管理' },
        h('style', null, css),
        h('div', { className: 'gm-box' },
          h('div', { className: 'gm-row gm-between' },
            h('div', null, h('h3', null, '记忆管理'),
              h('div', { className: 'gm-sub', title: '根据当前记忆库计算，包含标记和未展开提示' },
                usage ? `${usage.focused ? '按话题筛选 · 上限 '+usage.limit : '预计注入 '+usage.used+' / '+usage.limit} 字符 · 共 ${data.count} 条 · 隔离 ${data.isolated} 条` : busy ? '正在读取记忆…' : '读取失败')),
            h('div', { className: 'gm-row' },
              button(null, () => refresh(), '', 'refresh', { ...disabled, 'aria-label': '刷新记忆', title: '刷新记忆' }),
              button('新增记忆', () => open({ category: filter || 'preference' }), 'gm-action', 'plus', { disabled: busy || !data }))),
          h('progress', { 'aria-label': '注入字符预算', value: usage?.used || 0, max: usage?.limit || 1200 }),
          h('div', { className: 'gm-row gm-filter' },
            h('div', { className: 'gm-search' }, icon('search'),
              h('input', { 'aria-label': '搜索记忆', type: 'search', placeholder: '搜索内容或 ID', value: query, onChange: e => setQuery(e.target.value) })),
            h('select', { 'aria-label': '筛选分类', value: filter, onChange: e => setFilter(e.target.value) },
              h('option', { value: '' }, '全部分类'), options())),
          !editor && notice(error),
          h('div', { role: 'status', className: 'gm-sub', style: { marginTop: status ? 8 : 0 } }, status),
          data && h('div', { className: 'gm-list', 'aria-busy': busy },
            !list.length && h('p', { className: 'gm-empty' }, data.count ? '没有匹配的记忆，试试其他关键词或分类。' : '暂无记忆。添加一条偏好，在其他对话中沿用。'),
            list.map(item => h('article', { key: item.id },
              h('div', { className: 'gm-row gm-between' },
                h('div', { className: 'gm-row' }, chip(item),
                  item.isolated && h('small',{className:'gm-chip',title:'不会注入提示，也不会通过记忆工具返回'},item.visibility==='local'?'仅本机':'人设已隔离'),
                  item.visibility==='share' && h('small',null,'已允许用于对话'),
                  h('small', { title: item.updatedAt }, new Date(item.updatedAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' }))),
                h('div', { className: 'gm-row' },
                  button(item.pinned ? '已置顶' : '置顶', () => refresh('memory:togglePin', { id: item.id, revision: item.revision, pinned: !item.pinned }),
                    item.pinned ? 'gm-flat gm-yes' : 'gm-flat', 'pin', { ...disabled, 'aria-pressed': item.pinned }),
                  button('编辑', () => open(item), 'gm-flat', 'edit', disabled),
                  button('删除', () => open(item, true), 'gm-flat gm-del', 'trash', disabled))),
              h('p', { className: 'gm-body', dir: 'auto' }, item.content),
              h('small', { style: { userSelect: 'all', overflowWrap: 'anywhere' } }, item.id)))),
          data?.pending?.length > 0 && h('div', { className: 'gm-pending' },
            h('h4', null, '待确认建议 · ' + data.pending.length),
            data.pending.map(item => h('article', { key: item.suggestion }, chip(item),
              h('p', { className: 'gm-body', dir: 'auto' }, item.content),
              h('div', { className: 'gm-foot' },
                button('忽略', () => refresh('memory:ignore', { suggestion: item.suggestion }), 'gm-flat', null, disabled),
                button('确认保存', () => open(item), '', null, disabled)))))),
        editor && h(Editor, { ...editor, busy, error, close() { setEditor(null); setError('') }, submit: refresh }))
    }
    
    const definition = (kind, eventType, groupTree) => ({
      kind, target: 'chat',
      match: event => ['plugin:dsh-plugin-interject/', 'plugin:dsh-gpt-companion/'].some(prefix => event.type === prefix + eventType) && typeof event.data?.message === 'string'
        ? { id: String(event.seq), role: 'start' } : null,
      start: (_, { event }) => ({ ...event.data, seq: event.seq, time: event.time }),
      update: context => context.state,
      buildViewNode(context) {
        if (!context.state) return null
        return {
          key: context.key, kind, id: context.id, target: 'chat', anchorSeq: context.state.seq,
          location: context.start?.location ?? context.matches[0]?.location ?? { kind: 'unresolved' },
          visibility: 'visible', groupTree, data: context.state,
        }
      },
    })
    // The host may collapse a completed tool. Only display accepted records,
    // never arguments of pending, repeated or rejected tool calls.
    function Progress({ node }) {
      const { acknowledgement, mood, message, kind } = node.data
      const labels = {quick:'快速回应', receipt:'插话回执', progress:'任务状态', watch:'监听状态'}
      const label = Object.hasOwn(labels,kind) ? labels[kind] : ''
      const icons = { casual: '💬', aha: '💡', warning: '⚠️', done: '✓' }
      const glyph = acknowledgement ? '↳' : Object.hasOwn(icons, mood) ? icons[mood] : icons.casual
      return h('aside', {
        'aria-label': label || (acknowledgement ? '回应插话' : '任务进展'),
        style: { display: 'flex', alignItems: 'baseline', gap: 9, fontSize: 14, lineHeight: 1.65, marginBlock: 6 },
      }, h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-secondary,inherit)', fontWeight: 600 } }, glyph),
      h('span', { dir: 'auto', style: { overflowWrap: 'anywhere' } },
        label && h('span',{style:{fontSize:12,marginInlineEnd:8,fontWeight:600,color:'var(--dsw-alias-label-secondary,inherit)'}},label),message))
    }
    function Correction({ node }) {
      const { urgent, message } = node.data
      const accent = urgent ? 'light-dark(#ab4a0a,#ffc887)' : 'var(--dsw-alias-brand-primary,#3864e8)'
      return h('aside', {
        'aria-label': '中途插话',
        style: {
          borderInlineStart: `3px solid ${accent}`, borderRadius: '3px 10px 10px 3px',
          background: `color-mix(in srgb, ${accent} 7%, transparent)`, padding: '10px 14px',
          marginBlock: '8px', fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere',
        },
      }, h('div', { style: { color: accent, fontSize: 13, fontWeight: 600, marginBottom: 2 } },
        '↪ 中途插话', urgent && h('span', { style: { marginLeft: 8, fontSize: 11, border: '1px solid', borderRadius: 5, padding: '1px 5px' } }, '紧急')),
      h('div', { dir: 'auto', style: { whiteSpace: 'pre-wrap' } }, message))
    }
    const voices = [["gpt-partner", "工作搭档", "像可靠的工作搭档一样自然交谈。会分享意外发现、进展或判断，也可以带一点克制的幽默。"], ["sharp-geek", "犀利极客", "像资深工程师，直说问题和解决办法。可用一句冷幽默调侃设计，不攻击用户。"], ["warm-companion", "温暖陪伴", "语气温和。说清已经解决的困难和接下来的小目标，真诚鼓励，避免夸张吹捧。"], ["calm-chief", "冷静参谋", "像冷静的参谋。只用一句话说明关键风险、取舍或里程碑，省去寒暄。"], ["curious-nerd", "好奇研究员", "像好奇的研究员。分享与主线相关的规律或意外联系，说明证据，区分事实与推测。"]]
    function Logo() {
      return h('svg',{width:21,height:21,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.75,strokeLinecap:'round',strokeLinejoin:'round'},
        h('path',{d:'M3 9a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6H9l-5 3 1-5a6 6 0 0 1-2-4zM8 10v2m4-5v8m4-6v4'}))
    }
    const theme=`
    .gpc{height:100%;min-height:0;width:100%;overflow:auto;container-type:inline-size;color:var(--dsw-alias-label-primary,inherit);--accent:light-dark(#116b60,#77d7bc);--stroke:var(--dsw-alias-border-l2,#89949750);--sub:var(--dsw-alias-label-secondary,light-dark(#616c76,#b1bbc6));--tint:color-mix(in srgb,var(--accent) 8%,transparent);font:14px/1.6 inherit;line-height:1.55}
    .gpc,.gpc *{box-sizing:border-box}.gpc .gp-main{max-width:850px;margin:auto;padding:clamp(16px,5cqw,46px) clamp(14px,5cqw,42px) 40px}
    .gpc .gp-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.gpc .gp-split{justify-content:space-between}
    .gpc .gp-title{font-size:23px;letter-spacing:-.6px;font-weight:650}.gpc .gp-mark{display:flex;color:white;background:#17675d;border-radius:12px;padding:10px}
    .gpc .gp-hint{color:var(--sub);font-size:13px;line-height:1.65}.gpc .gp-tabs{display:flex;gap:22px;border-bottom:1px solid var(--stroke);margin:16px 0 19px}
    .gpc button,.gpc input,.gpc select,.gpc textarea{font:inherit;color:inherit;max-width:100%}.gpc button{cursor:pointer;background:none;border:0}.gpc button:disabled{cursor:default;opacity:.6}
    .gpc .gp-tabs button{font-size:14px;padding:10px 0;border-bottom:2px solid transparent;color:var(--sub)}.gpc .gp-tabs button[aria-pressed=true]{border-color:var(--accent);color:var(--accent);font-weight:650}
    .gpc .gp-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0 18px}
    .gpc .gp-choice{background:transparent;padding:15px 16px;text-align:start;border:1px solid var(--stroke);border-radius:14px;min-width:0;overflow-wrap:anywhere;display:flex;flex-direction:column;gap:5px}
    .gpc .gp-choice:hover{background:var(--tint)}.gpc .gp-choice[aria-pressed=true]{background:var(--tint);border-color:var(--accent)}
    .gpc .gp-choice strong{width:100%;font-size:15px;font-weight:620}.gpc .gp-choice i{margin-left:auto;flex:none;display:grid;place-items:center;border-radius:50%;width:17px;height:17px;border:1px solid var(--stroke);font:13px system-ui}
    .gpc .gp-choice[aria-pressed=true] i{color:white;background:#17675d;border-color:transparent}
    .gpc .gp-field{display:grid;gap:6px;font-size:13px;margin-bottom:14px;min-width:0;flex:1}
    .gpc .gp-field :is(input,textarea,select){background:transparent;border:1px solid var(--stroke);border-radius:9px;padding:9px 12px;width:100%;font-size:14px;line-height:1.65;resize:vertical}
    .gpc .gp-save{background:#17675d;color:white;border-radius:10px;padding:9px 18px;font-size:14px;font-weight:550}
    .gpc .gp-note{border-radius:12px;background:var(--tint);padding:12px 15px;margin:14px 0 18px;font-size:13px}
    .gpc .gp-alert{color:light-dark(#af3838,#f99);font-size:13px}
    .gpc [hidden]{display:none!important}
    @container(max-width:530px){.gpc .gp-grid{grid-template-columns:1fr}.gpc .gp-field{flex-basis:100%}.gpc .gp-choice{padding:12px}.gpc .gp-choice strong{font-size:14px}}
    `
    function Tone(){
      const [draft,setDraft]=useState(null),[saved,setSaved]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[info,setInfo]=useState('')
      const op=useRef(null)
      async function load(save=false){
        if(op.current) return
        const ac=op.current=new AbortController()
        setBusy(true);setError('');setInfo('')
        try{
          const send=globalThis.__DSH_TRANSPORT__?.fetch??((u,i)=>fetch(u,i))
          const res=await send(new URL('api/dsh-gpt-companion/voice',document.baseURI).href,{
            method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:save?'save':'load',args:save?draft:undefined}),signal:ac.signal})
          const data=await res.json()
          if(!data.ok) throw Error(data.note||'设置暂不可用。')
          if(ac.signal.aborted)return
          const {ok,...value}=data
          setSaved(value);setDraft(value)
          if(save)setInfo('已保存，下次组装提示时生效。')
        }catch(e){if(!ac.signal.aborted)setError(e.message)}
        finally{if(op.current===ac){op.current=null;setBusy(false)}}
      }
      useEffect(()=>{load();return ()=>{op.current?.abort();op.current=null}},[])
      const update=patch=>{setDraft({...draft,...patch});setError('');setInfo('')}
      const reload=h('button',{type:'button',className:'gp-hint',disabled:busy,onClick:()=>load()},'重新读取')
      if(!draft)return h('div',{className:'gp-row'},error||'正在读取设置…',reload)
      const choose=(key,label,options)=>h('label',{className:'gp-field'},label,h('select',{value:draft[key],disabled:busy,onChange:e=>update({[key]:e.target.value})},
        Object.entries(options).map(([id,text])=>h('option',{key:id,value:id},text))))
      const active=saved.styleScope==='host'?'跟随当前模式':saved.preset==='custom'?saved.customName:voices.find(x=>x[0]===saved.preset)?.[1]
      const dirty=JSON.stringify(draft)!==JSON.stringify(saved)
      return h('div',null,
        h('div',{className:'gp-row gp-split'},h('span',{className:'gp-hint'},'当前生效 · '+active+(dirty?'  /  有未保存的修改':'')),reload),
        h('div',{className:'gp-grid'},[...voices,['custom',draft.customName||'自定义性格','自定义性格 · 写下称呼习惯、语气、节奏和回答偏好。']].map(([id,label,desc])=>
          h('button',{type:'button',className:'gp-choice',key:id,'aria-pressed':id===draft.preset,disabled:busy,onClick:()=>update({preset:id,...(draft.styleScope==='host'?{styleScope:'all'}:{})})},
            h('strong',{className:'gp-row'},label,h('i',{'aria-hidden':true},draft.preset===id?'✓':'')),h('span',{className:'gp-hint'},desc)))),
        draft.preset==='custom'&&h('div',null,
          h('label',{className:'gp-field'},'性格名称',h('input',{value:draft.customName,maxLength:24,disabled:busy,onChange:e=>update({customName:e.target.value})})),
          h('label',{className:'gp-field'},'风格说明 · '+draft.customPersona.length+' / 1000',h('textarea',{rows:4,maxLength:1000,value:draft.customPersona,disabled:busy,placeholder:'例如，像耐心的同事，先给结论，再用一个例子解释。出错时直接说明原因。',onChange:e=>update({customPersona:e.target.value})}))),
        h('div',{className:'gp-row'},choose('styleScope','应用范围',{all:'插话和最终答复',progress:'仅任务插话',host:'跟随当前模式'}),choose('frequency','主动进展频率',{auto:'跟随性格',quiet:'安静 · 仅关键节点',balanced:'均衡 · 约 60 秒',lively:'活跃 · 约 30 秒'})),
        h('div',{className:'gp-row'},choose('liveReply','忙碌时插话',{auto:'自动 · 主任务忙时独立短答',local:'省用量 · 仅本地回执',step:'等待主任务回应'}),choose('memoryMode','长期记忆注入',{original:'沿用原策略',focused:'按需 · 置顶、规则及相关内容'})),
        h('div',{className:'gp-note'},
          h('div',null,draft.liveReply==='auto'?'主任务未能及时接话时，用当前模型额外请求一次短答。只带简短的本轮用户文字、任务状态和语气偏好。':'不会额外请求短答。主任务仍会在下一步收到补充。'),
          h('div',null,'任务状态在本地生成，没有新进展会减少提示。托管监听时，单独发送「停止监听」可请求停止当前监听。'),
          h('div',null,'性格只调整语气，助手身份沿用当前模式。请勿填写敏感信息。')),
        h('div',{className:'gp-row'},
          h('button',{type:'button',className:'gp-save',disabled:busy||!dirty,onClick:()=>load(true)},busy?'处理中…':'保存并应用'),
          h('span',{role:'status',className:error?'gp-alert':'gp-hint'},error||info||'繁忙时可用 /steer 补充要求。')))
    }
    function Dashboard({embedded=false}){
      const [tab,select]=useState(0)
      return h('div',{className:'gpc',style:embedded?{height:'auto'}:undefined},h('style',null,theme),
        h('div',{className:'gp-main',style:embedded?{padding:'12px 0'}:undefined},
          h('div',{className:'gp-row'},h('span',{className:'gp-mark'},h(Logo)),h('div',{className:'gp-title'},'GPT 搭档'),h('span',{className:'gp-hint'},'v1.1.1')),
          h('div',{className:'gp-tabs'},['对话性格','长期记忆'].map((name,i)=>h('button',{key:i,type:'button','aria-pressed':i===tab,onClick:()=>select(i)},name))),
          h('div',{hidden:tab!==0},h(Tone)),
          tab===1&&h('div',null,h('p',{className:'gp-note'},'助手人设默认保留在本机，不随记忆发送。若识别有误，可在“编辑”里修改使用范围。'),h(MemoryPanel))))
    }

    return {
      inject: ['slots','uiConversation'],
      apply(ctx) {
        for (const [kind, eventType, group, component] of [
          ['dsh-steer', 'steer', 'input', Correction],
          ['dsh-progress', 'shown', 'turn', Progress],
        ]) {
          ctx.uiConversation.events.register(definition(kind, eventType, group))
          ctx.slots.inject('conversation.chat.node', () =>
            ctx.slots.register({ name: 'conversation.chat.node', key: kind }, component))
        }

        const key='dsh-gpt-companion'
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name:'sidebar.panellist', id:key, order:40, label:()=> 'GPT 搭档',
        }, Logo))
        ctx.slots.inject('main', () => ctx.slots.register({name:'main',key}, Dashboard))
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name:'plugins.bundle.config',key,
        }, () => h(Dashboard,{embedded:true})))
      },
    }
  },
})
