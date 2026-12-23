import { appendFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { getGlobalDataRoot } from '../services/app-data-locator'

const requests = new WeakMap<Response, ReturnType<typeof counter>>()
function counter(bytes: number) {
  const start = performance.now()
  return { bytes, start, headersMs: 0, firstMs: null as number | null, visibleMs: null as number | null, logged: false }
}

export async function measuredPost(url: string, init: RequestInit & { body: string }) {
  const record = counter(Buffer.byteLength(init.body))
  const response = await fetch(url, init)
  record.headersMs = Math.round(performance.now() - record.start)
  requests.set(response, record)
  return response
}

export function markDelta(response: Response, visible: boolean) {
  const record = requests.get(response)
  if (!record) return
  const elapsed = Math.round(performance.now() - record.start)
  record.firstMs ??= elapsed
  if (visible) record.visibleMs ??= elapsed
}

function count(n: unknown) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null
}

export function recordUsage(response: Response, usage: unknown) {
  const record = requests.get(response)
  if (!record || record.logged || !usage || typeof usage !== 'object') return
  record.logged = true
  const u = usage as Record<string, unknown>
  const cached = (u.prompt_tokens_details as Record<string, unknown> | undefined)?.cached_tokens
  const reasoning = (u.completion_tokens_details as Record<string, unknown> | undefined)?.reasoning_tokens
  const line = JSON.stringify({ at: Date.now(), bytes: record.bytes, headersMs: record.headersMs, firstMs: record.firstMs,
    visibleMs: record.visibleMs, usageMs: Math.round(performance.now() - record.start),
    input: count(u.prompt_tokens), output: count(u.completion_tokens),
    cached: count(cached ?? u.prompt_cache_hit_tokens), reasoning: count(reasoning) })
  void (async () => {
    const file = path.join(getGlobalDataRoot(), 'logs', 'context-metrics.jsonl')
    const size = await stat(file).then(s => s.size, () => 0)
    if (size < 4000000) await appendFile(file, line + '\n', { mode: 0o600 })
  })().catch(() => undefined)
}
