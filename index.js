/**
 * dsh-cot-zh — 思考过程英文→简体中文实时翻译（Host 半）。
 *
 * 只做一件事：暴露一个同源 HTTP 路由，把浏览器发来的英文片段转发给
 * Microsoft Edge 免费翻译端点（Bing，无需 API key），返回中文。
 * 无依赖、无磁盘写入、内存 LRU 100 条。
 */
import { createHash } from 'node:crypto'

export const name = 'dsh-cot-zh'
export const inject = ['webServer']

const ENDPOINT = 'https://edge.microsoft.com/translate/translatetext'
const MAX_BODY = 64 * 1024
const MAX_TEXT = 12_000
const CHUNK = 3_500
const TIMEOUT_MS = 15_000

/** @type {Map<string, string>} */
const cache = new Map()

function cacheGet(key) {
  const value = cache.get(key)
  if (value === undefined) return undefined
  cache.delete(key)
  cache.set(key, value)
  return value
}

function cacheSet(key, value) {
  cache.set(key, value)
  while (cache.size > 100) cache.delete(cache.keys().next().value)
}

/** 按段落/句子边界切块，保证每块 ≤ CHUNK，尽量不切断单词。 */
function splitChunks(text) {
  const chunks = []
  let rest = text
  while (rest.length > CHUNK) {
    let cut = -1
    for (const sep of ['\n\n', '\n', '. ', '! ', '? ', '; ', ' ']) {
      const at = rest.lastIndexOf(sep, CHUNK)
      if (at > CHUNK * 0.4) {
        cut = at + sep.length
        break
      }
    }
    if (cut <= 0) cut = CHUNK
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest.length > 0) chunks.push(rest)
  return chunks
}

function joinTranslations(parts) {
  return parts.map((part) => part.trim()).filter(Boolean).join('\n')
}

/** 调用 Edge 匿名翻译端点；数组批量，一次请求翻完所有块。 */
async function translateText(text, signal) {
  const chunks = splitChunks(text)
  const key = createHash('sha256').update(text).digest('hex')
  const hit = cacheGet(key)
  if (hit !== undefined) return hit
  const url = new URL(ENDPOINT)
  url.searchParams.set('to', 'zh-Hans')
  url.searchParams.set('isEnterpriseClient', 'false')
  const response = await fetch(url, {
    method: 'POST',
    body: JSON.stringify(chunks),
    headers: { 'content-type': 'application/json' },
    signal,
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const payload = await response.json()
  if (!Array.isArray(payload) || payload.length !== chunks.length) throw new Error('invalid response')
  const translated = payload.map((item) => {
    const value = Array.isArray(item?.translations) ? item.translations[0]?.text : undefined
    if (typeof value !== 'string') throw new Error('invalid response')
    return value
  })
  const result = joinTranslations(translated)
  cacheSet(key, result)
  return result
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function send(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

/** 仅接受本机同源调用：Host 回环 + 自定义请求头（跨站读取被 CORS 挡住）。 */
function allowed(req) {
  const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '')
  return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host) && req.headers['x-cot-zh'] === '1'
}

async function handle(req, res) {
  if (!allowed(req)) return send(res, 403, { err: 'forbidden' })
  if (req.method !== 'POST') return send(res, 405, { err: 'method' })
  let text
  try {
    const body = JSON.parse(await readBody(req))
    text = typeof body?.t === 'string' ? body.t : ''
  } catch {
    return send(res, 400, { err: 'bad request' })
  }
  if (text.trim() === '') return send(res, 200, { z: '' })
  if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT)
  try {
    const z = await translateText(text, AbortSignal.timeout(TIMEOUT_MS))
    return send(res, 200, { z })
  } catch (error) {
    const message = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : String(error?.message ?? error)
    return send(res, 502, { err: message })
  }
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/cot-zh/translate', handler: handle }), 'cot-zh: translate route')
}
