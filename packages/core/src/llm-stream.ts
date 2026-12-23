/**
 * Unified, protocol-agnostic LLM SSE streaming harness.
 *
 * Replaces Pagekin V1's 19-file `electron/llm/` (4,114 LOC) with a single
 * table-driven SSE parser, AbortSignal cancellation, stall timeout, and
 * exponential backoff retry for OpenAI, Anthropic, and Gemini protocols.
 */

export type LlmProtocol = 'openai' | 'anthropic' | 'gemini'

export interface LlmStreamRequest {
  protocol: LlmProtocol
  endpoint: string
  apiKey?: string
  model: string
  messages: ReadonlyArray<{ role: 'system' | 'user' | 'assistant'; content: string }>
  temperature?: number
  maxTokens?: number
  stallTimeoutMs?: number
  maxRetries?: number
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onDelta?: (delta: string) => void
}

export interface LlmStreamResult {
  text: string
  finishReason: string | null
  attempts: number
}

export class LlmStreamError extends Error {
  readonly code: string
  readonly retryable: boolean
  readonly status?: number

  constructor(code: string, message: string, retryable: boolean, status?: number) {
    super(message)
    this.code = code
    this.retryable = retryable
    if (status !== undefined) this.status = status
    this.name = 'LlmStreamError'
  }
}

const PROTOCOL_EXTRACTORS: Record<LlmProtocol, (payload: any) => { delta: string; finishReason?: string | null; done?: boolean }> = {
  openai: (p) => ({
    delta: p?.choices?.[0]?.delta?.content ?? '',
    finishReason: p?.choices?.[0]?.finish_reason ?? null,
  }),
  anthropic: (p) => {
    if (p?.type === 'content_block_delta') {
      return { delta: p?.delta?.text ?? '' }
    }
    if (p?.type === 'message_stop') {
      return { delta: '', finishReason: 'stop', done: true }
    }
    return { delta: '' }
  },
  gemini: (p) => ({
    delta: p?.candidates?.[0]?.content?.parts?.[0]?.text ?? '',
    finishReason: p?.candidates?.[0]?.finishReason ?? null,
  }),
}

function buildRequestInit(req: LlmStreamRequest, signal: AbortSignal): RequestInit {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (req.apiKey) {
    if (req.protocol === 'anthropic') {
      headers['x-api-key'] = req.apiKey
      headers['anthropic-version'] = '2023-06-01'
    } else if (req.protocol === 'gemini') {
      headers['x-goog-api-key'] = req.apiKey
    } else {
      headers['authorization'] = `Bearer ${req.apiKey}`
    }
  }

  let body: unknown
  if (req.protocol === 'gemini') {
    const systemText = req.messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
    const contents = req.messages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }))
    body = {
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
      contents,
      generationConfig: {
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { maxOutputTokens: req.maxTokens } : {}),
      },
    }
  } else if (req.protocol === 'anthropic') {
    const systemText = req.messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
    body = {
      model: req.model,
      stream: true,
      max_tokens: req.maxTokens ?? 4096,
      ...(systemText ? { system: systemText } : {}),
      messages: req.messages.filter(m => m.role !== 'system'),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    }
  } else {
    body = {
      model: req.model,
      stream: true,
      messages: req.messages,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
    }
  }

  return { method: 'POST', headers, body: JSON.stringify(body), signal }
}

/**
 * Parses an SSE stream incrementally without copying the accumulated buffer on every chunk.
 */
export async function* parseSseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let remainder = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      remainder += decoder.decode(value, { stream: true })

      let nlIndex = remainder.indexOf('\n')
      let start = 0
      while (nlIndex !== -1) {
        const line = remainder.slice(start, nlIndex).trimEnd()
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim()
          if (data.length > 0) yield data
        }
        start = nlIndex + 1
        nlIndex = remainder.indexOf('\n', start)
      }
      if (start > 0) remainder = remainder.slice(start)
    }

    remainder += decoder.decode()
    for (const rawLine of remainder.split('\n')) {
      const line = rawLine.trimEnd()
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim()
        if (data.length > 0) yield data
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export async function streamLlmCompletion(req: LlmStreamRequest): Promise<LlmStreamResult> {
  const fetchFn = req.fetchImpl ?? fetch
  const maxRetries = req.maxRetries ?? 2
  const stallTimeoutMs = req.stallTimeoutMs ?? 30_000
  const extract = PROTOCOL_EXTRACTORS[req.protocol]

  let lastError: unknown
  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    if (req.signal?.aborted) {
      throw new LlmStreamError('LLM_ABORTED', 'Request aborted by caller', false)
    }

    const attemptController = new AbortController()
    const onExternalAbort = () => attemptController.abort(req.signal?.reason)
    req.signal?.addEventListener('abort', onExternalAbort, { once: true })

    let stallTimer: ReturnType<typeof setTimeout> | undefined
    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer)
      stallTimer = setTimeout(() => {
        attemptController.abort(new LlmStreamError('LLM_STALL_TIMEOUT', `No stream data for ${stallTimeoutMs}ms`, true))
      }, stallTimeoutMs)
    }

    try {
      resetStallTimer()
      const response = await fetchFn(req.endpoint, buildRequestInit(req, attemptController.signal))
      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500
        throw new LlmStreamError(`LLM_HTTP_${response.status}`, `Provider returned HTTP ${response.status}`, retryable, response.status)
      }
      if (!response.body) {
        throw new LlmStreamError('LLM_EMPTY_BODY', 'Response body is empty', true)
      }

      const chunks: string[] = []
      let finishReason: string | null = null

      for await (const data of parseSseEvents(response.body)) {
        resetStallTimer()
        if (data === '[DONE]') break
        let parsed: unknown
        try {
          parsed = JSON.parse(data)
        } catch {
          continue
        }
        const extracted = extract(parsed)
        if (extracted.delta) {
          chunks.push(extracted.delta)
          req.onDelta?.(extracted.delta)
        }
        if (extracted.finishReason) finishReason = extracted.finishReason
        if (extracted.done) break
      }

      return { text: chunks.join(''), finishReason, attempts: attempt }
    } catch (err) {
      lastError = err
      const isRetryable = err instanceof LlmStreamError ? err.retryable : !(req.signal?.aborted)
      if (!isRetryable || attempt > maxRetries) {
        if (err instanceof LlmStreamError) throw err
        throw new LlmStreamError('LLM_STREAM_FAILED', err instanceof Error ? err.message : String(err), false)
      }
      const backoffMs = Math.min(200 * 2 ** (attempt - 1), 4000)
      await new Promise<void>((resolve, reject) => {
        if (req.signal?.aborted) {
          reject(new LlmStreamError('LLM_ABORTED', 'Request aborted during retry backoff', false))
          return
        }
        const onAbort = () => {
          clearTimeout(timer)
          reject(new LlmStreamError('LLM_ABORTED', 'Request aborted during retry backoff', false))
        }
        const timer = setTimeout(() => {
          req.signal?.removeEventListener('abort', onAbort)
          resolve()
        }, backoffMs)
        req.signal?.addEventListener('abort', onAbort, { once: true })
      })
    } finally {
      if (stallTimer) clearTimeout(stallTimer)
      req.signal?.removeEventListener('abort', onExternalAbort)
    }
  }

  throw lastError
}
