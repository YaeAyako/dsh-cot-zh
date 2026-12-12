/**
 * dsh-cot-zh — 思考过程英文→简体中文实时翻译（Client 半）。
 *
 * 手写单文件 bundle：替换 conversation.chat.reasoning.body 单槽，
 * 把英文增量发给宿主 /cot-zh/translate（免费 Bing 端点），流式拼成中文。
 * 原文始终可一键切回；不新增设置页、不引入依赖。
 */
window.__ModuleLoader__.load({ id: 'dsh-cot-zh', factory: (() => {
  return (require) => {
    const React = require('react')
    const h = React.createElement

    const STORAGE_KEY = 'dsh-cot-zh:mode'
    const cache = new Map()

    function cacheSet(key, value) {
      if (!value) return
      cache.set(key, value)
      while (cache.size > 24) cache.delete(cache.keys().next().value)
    }

    function mostlyEnglish(text) {
      const letters = text.match(/[A-Za-z]/g)
      return letters !== null && letters.length >= 8 && letters.length > text.length * 0.3
    }

    async function requestTranslation(text, signal) {
      // 相对路径：浏览器下是 Web GUI 同源；Desktop 下是 dsh-app://app，由桌面壳转发到 Host。
      const response = await fetch('/cot-zh/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cot-zh': '1' },
        body: JSON.stringify({ t: text }),
        credentials: 'same-origin',
        signal,
      })
      if (!response.ok) {
        let detail = 'http ' + response.status
        try { detail = (await response.json()).err || detail } catch {}
        throw new Error(detail)
      }
      const payload = await response.json()
      if (typeof payload !== 'object' || payload === null || typeof payload.z !== 'string') throw new Error('bad-response')
      return payload.z
    }

    let mode = 'zh'
    try { if (localStorage.getItem(STORAGE_KEY) === 'en') mode = 'en' } catch {}
    const modeListeners = new Set()
    function setMode(next) {
      mode = next
      try { localStorage.setItem(STORAGE_KEY, next) } catch {}
      for (const listener of modeListeners) listener()
    }
    function useMode() {
      return React.useSyncExternalStore(
        (listener) => { modeListeners.add(listener); return () => modeListeners.delete(listener) },
        () => mode,
      )
    }

    const styles = {
      wrap: { display: 'flex', flexDirection: 'column', gap: '4px' },
      text: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 'inherit', lineHeight: 1.6, color: 'inherit' },
      bar: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', marginTop: '2px' },
      button: {
        font: 'inherit', fontSize: '11px', lineHeight: '16px', padding: '0 6px', borderRadius: '4px',
        border: '1px solid currentColor', background: 'transparent', color: 'inherit',
        cursor: 'pointer', opacity: 0.7,
      },
      note: { opacity: 0.55 },
    }

    function Body(props) {
      const raw = typeof props.text === 'string' ? props.text : (typeof props.rawText === 'string' ? props.rawText : '')
      const running = props.running === true
      const currentMode = useMode()
      const translatable = mostlyEnglish(raw)
      const cached = translatable ? cache.get(raw) || '' : ''
      const [zh, setZh] = React.useState(cached)
      const [pending, setPending] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const state = React.useRef({
        text: raw, running, alive: true,
        doneSrc: cached ? raw : '', doneZh: cached,
        timer: 0, ctrl: null, busy: false, dirty: false, lastAt: 0,
        retryText: '', retries: 0, lastError: '',
      })
      const s = state.current
      s.text = raw
      s.running = running

      // 文本被重写（不是追加）时丢弃旧译文，从头开始。
      if (translatable && !raw.startsWith(s.doneSrc)) {
        s.doneSrc = ''
        s.doneZh = ''
        s.ctrl?.abort()
        s.ctrl = null
        s.busy = false
        s.dirty = false
        s.retryText = ''
        s.retries = 0
        if (s.timer) { clearTimeout(s.timer); s.timer = 0 }
        setZh('')
      }

      React.useEffect(() => {
        return () => {
          s.alive = false
          if (s.timer) { clearTimeout(s.timer); s.timer = 0 }
          s.ctrl?.abort()
        }
      }, [])

      function schedule(wait) {
        if (!s.alive) return
        if (s.timer) { clearTimeout(s.timer); s.timer = 0 }
        s.timer = setTimeout(() => { s.timer = 0; void flush() }, wait)
      }

      async function flush() {
        if (!s.alive || s.busy) { if (s.busy) s.dirty = true; return }
        const full = s.text
        if (!full || !mostlyEnglish(full)) return
        if (full === s.doneSrc) return
        let offset = s.doneSrc.length
        if (!full.startsWith(s.doneSrc)) offset = 0
        // 不要从单词中间开始翻。
        if (offset > 0 && /[A-Za-z0-9]$/.test(full.slice(0, offset)) && /[A-Za-z0-9]/.test(full.charAt(offset))) {
          const space = full.indexOf(' ', offset)
          if (space !== -1 && space - offset < 60) offset = space + 1
        }
        const delta = full.slice(offset)
        if (delta.trim() === '') return
        if (delta.length < (s.running ? 40 : 6)) {
          if (s.running) schedule(700)
          return
        }
        const head = full.slice(0, offset)
        if (s.retryText !== full) { s.retryText = full; s.retries = 0 }
        s.busy = true
        s.dirty = false
        s.lastAt = Date.now()
        s.ctrl = new AbortController()
        setPending(true)
        try {
          const translated = await requestTranslation(delta, s.ctrl.signal)
          if (!s.alive || !s.text.startsWith(head)) return
          s.doneSrc = head + delta
          s.doneZh += translated
          s.lastError = ''
          cacheSet(s.doneSrc, s.doneZh)
          setZh(s.doneZh)
          setFailed(false)
        } catch (error) {
          if (s.alive && error?.name !== 'AbortError') {
            s.lastError = String(error?.message || error || 'error')
            if (s.retries < 2) { s.retries += 1; schedule(1500) }
            else setFailed(true)
          }
        } finally {
          s.busy = false
          setPending(false)
          if (s.alive && s.dirty) { s.dirty = false; schedule(250) }
        }
      }

      React.useEffect(() => {
        if (!translatable || !s.alive) return
        if (s.busy) { s.dirty = true; return }
        if (s.doneSrc === raw) return
        if (s.timer) return
        // 流式期间合并请求：停顿 500ms 再翻；连续输出时每 1.6s 强制推进一次。
        const overdue = Date.now() - s.lastAt > 1600
        schedule(overdue ? 0 : running ? 500 : 250)
      }, [raw, running, translatable])

      const showTranslation = currentMode === 'zh' && translatable
      const body = showTranslation ? zh || raw : raw
      let note = null
      if (translatable) {
        if (failed) note = h('span', { style: { color: '#e5484d' }, title: s.lastError || undefined }, s.lastError ? '翻译失败：' + String(s.lastError).slice(0, 60) : '翻译失败，显示原文')
        else if (pending && !zh) note = h('span', { style: styles.note }, '翻译中…')
        else if (pending) note = h('span', { style: styles.note }, '更新中…')
      }
      return h('div', { style: styles.wrap },
        h('div', { style: styles.text }, body),
        translatable
          ? h('div', { style: styles.bar },
            h('button', {
              type: 'button',
              style: styles.button,
              onClick: () => setMode(currentMode === 'zh' ? 'en' : 'zh'),
            }, currentMode === 'zh' ? '原文' : '中文'),
            note,
          )
          : null,
      )
    }

    const inject = ['slots']

    function apply(ctx) {
      const slots = ctx.get('slots')
      if (!slots) return
      slots.inject('conversation.chat.reasoning.body', () => slots.register(
        { name: 'conversation.chat.reasoning.body', priority: 10 },
        Body,
      ))
    }

    return { inject, apply }
  }
})() })
