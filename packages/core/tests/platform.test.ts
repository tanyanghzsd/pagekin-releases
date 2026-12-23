import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { LlmStreamError, streamLlmCompletion } from '../src/llm-stream.ts'
import { PagekinCoreEngine } from '../src/pagekin-engine.ts'
import { PortableArchiveError, exportPortableArchive, importPortableArchive } from '../src/portable-archive.ts'
import { createAllowlistedPreloadAPI } from '../src/preload-bridge.ts'
import { createMainShell } from '../../electron-app/src/main-shell.ts'
import { CodeMirrorProseTracker, createTypedRpcClient } from '../../ui/src/editor-bindings.ts'

function sseResponse(events: string[], status: number = 200): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const ev of events) {
        controller.enqueue(encoder.encode(`data: ${ev}\n\n`))
      }
      controller.close()
    },
  })
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } })
}

test('streamLlmCompletion handles OpenAI, Anthropic, Gemini SSE and retries 429', async () => {
  // 1. OpenAI with 429 retry
  let calls = 0
  const deltas: string[] = []
  const openaiRes = await streamLlmCompletion({
    protocol: 'openai',
    endpoint: 'https://mock.local/v1/chat/completions',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: 'hi' }],
    onDelta: d => deltas.push(d),
    fetchImpl: async () => {
      calls++
      if (calls === 1) return new Response('rate limited', { status: 429 })
      return sseResponse([
        JSON.stringify({ choices: [{ delta: { content: '萧炎' } }] }),
        JSON.stringify({ choices: [{ delta: { content: '微笑' }, finish_reason: 'stop' }] }),
        '[DONE]',
      ])
    },
  })
  assert.equal(openaiRes.text, '萧炎微笑')
  assert.equal(openaiRes.attempts, 2)
  assert.equal(openaiRes.finishReason, 'stop')
  assert.deepEqual(deltas, ['萧炎', '微笑'])

  // 2. Anthropic SSE
  const anthRes = await streamLlmCompletion({
    protocol: 'anthropic',
    endpoint: 'https://mock.local/v1/messages',
    model: 'claude',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async () => sseResponse([
      JSON.stringify({ type: 'content_block_delta', delta: { text: '你好' } }),
      JSON.stringify({ type: 'message_stop' }),
    ]),
  })
  assert.equal(anthRes.text, '你好')
  assert.equal(anthRes.finishReason, 'stop')

  // 3. Gemini SSE
  const gemRes = await streamLlmCompletion({
    protocol: 'gemini',
    endpoint: 'https://mock.local/v1beta/models/gemini:streamGenerateContent',
    model: 'gemini',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async () => sseResponse([
      JSON.stringify({ candidates: [{ content: { parts: [{ text: '世界' }] }, finishReason: 'STOP' }] }),
    ]),
  })
  assert.equal(gemRes.text, '世界')
  assert.equal(gemRes.finishReason, 'STOP')

  // 4. Non-retryable 401
  await assert.rejects(
    () => streamLlmCompletion({
      protocol: 'openai',
      endpoint: 'https://mock.local/v1/chat/completions',
      model: 'gpt',
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl: async () => new Response('unauthorized', { status: 401 }),
    }),
    (err: unknown) => err instanceof LlmStreamError && err.code === 'LLM_HTTP_401' && !err.retryable,
  )
})

test('exportPortableArchive and importPortableArchive verify SHA-256 and reject tampered/unsafe archives', () => {
  const srcEngine = new PagekinCoreEngine()
  const dstEngine = new PagekinCoreEngine()
  try {
    srcEngine.projects.upsert({
      id: 'p-src', title: '星辰变', genre: '仙侠', language: 'zh-CN',
      planned_chapters: 50, target_words_per_chapter: 3000,
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    })
    srcEngine.chapters.upsertMany([
      { id: 'c1', project_id: 'p-src', chapter_number: 1, title: '第一章', status: 'finalized', content: '秦羽修炼外功。', word_count: 7, updated_at: '2026-01-01T00:00:00Z' },
      { id: 'c2', project_id: 'p-src', chapter_number: 2, title: '废稿', status: 'trashed', content: '不应导出', word_count: 4, updated_at: '2026-01-01T00:00:00Z' },
    ])
    srcEngine.characters.upsert({
      id: 'ch1', project_id: 'p-src', name: '秦羽', role: '主角', summary: '三皇子', current_state: '先天', updated_at: '2026-01-01T00:00:00Z',
    })

    const archive = exportPortableArchive(srcEngine, 'p-src')
    const imported = importPortableArchive(dstEngine, archive, 'p-copy')
    assert.deepEqual(imported, { projectId: 'p-copy', chapterCount: 1, characterCount: 1 })
    assert.equal(dstEngine.projects.findById('p-copy')?.title, '星辰变')

    // Corrupt checksum
    assert.throws(
      () => importPortableArchive(dstEngine, gzipSync(Buffer.from(JSON.stringify({
        magic: 'PAGEKIN_AINOVEL_V2',
        sha256: 'deadbeef',
        payload: { version: 2 },
      })))),
      (err: unknown) => err instanceof PortableArchiveError && err.code === 'ARCHIVE_CHECKSUM_MISMATCH',
    )

    // Prototype pollution key
    assert.throws(
      () => importPortableArchive(dstEngine, gzipSync(Buffer.from('{"magic":"PAGEKIN_AINOVEL_V2","sha256":"x","__proto__":{}}'))),
      (err: unknown) => err instanceof PortableArchiveError && err.code === 'ARCHIVE_UNSAFE_KEYS',
    )
  } finally {
    srcEngine.close()
    dstEngine.close()
  }
})

test('createMainShell + PreloadAllowlist + TypedRpcClient + CodeMirrorProseTracker integrate cleanly', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  let activeSession = { projectId: 'p-ui', leaseId: 'lease-ui' }

  const shell = createMainShell(
    { handle: (ch, fn) => { handlers.set(ch, fn) } },
    { getActiveSession: () => activeSession },
  )

  const preload = createAllowlistedPreloadAPI(
    {
      invoke: async (ch, ...args) => {
        const fn = handlers.get(ch)
        if (!fn) throw new Error(`Missing handler: ${ch}`)
        return fn({}, ...args)
      },
      on: () => () => {},
      send: () => {},
    },
    shell.router.allowlist,
  )

  const client = createTypedRpcClient(preload, () => activeSession)

  try {
    await client.call('project:create', { id: 'p-ui', title: 'UI集成测试' })
    const ch = await client.call<{ id: string; chapterNumber: number; title: string; content: string }, { word_count: number }>(
      'chapter:upsert',
      { id: 'c-ui-1', chapterNumber: 1, title: '开篇', content: '第一行\n第二行' },
    )
    assert.equal(ch.word_count, 6)

    const tracker = new CodeMirrorProseTracker('第一行\n第二行')
    assert.equal(tracker.wordCount, 6)
    assert.equal(tracker.applyLineDelta({ startLine: 1, deleteCount: 1, newLines: ['修改后的第二行'] }), 10)
  } finally {
    shell.dispose()
  }
})

test('Regression: LLM abort cancels retry backoff immediately and archive rejects malformed nested arrays', async () => {
  // 1. Abort during retry backoff
  const controller = new AbortController()
  const started = performance.now()
  setTimeout(() => controller.abort(), 30)

  await assert.rejects(
    () => streamLlmCompletion({
      protocol: 'openai',
      endpoint: 'https://mock.local/v1/chat/completions',
      model: 'gpt',
      messages: [{ role: 'user', content: 'hi' }],
      maxRetries: 3,
      signal: controller.signal,
      fetchImpl: async () => new Response('rate limit', { status: 429 }),
    }),
    (err: unknown) => err instanceof LlmStreamError && err.code === 'LLM_ABORTED',
  )
  assert.ok(performance.now() - started < 150, 'Abort must cancel retry backoff immediately')

  // 2. Malformed non-array chapters with valid SHA-256
  const engine = new PagekinCoreEngine()
  try {
    const badPayload = { version: 2, project: { id: 'p' }, chapters: 'not-an-array', characters: [] }
    const sha256 = createHash('sha256').update(JSON.stringify(badPayload), 'utf8').digest('hex')
    const buf = gzipSync(Buffer.from(JSON.stringify({ magic: 'PAGEKIN_AINOVEL_V2', sha256, payload: badPayload })))
    assert.throws(
      () => importPortableArchive(engine, buf),
      (err: unknown) => err instanceof PortableArchiveError && err.code === 'ARCHIVE_INVALID_STRUCTURE',
    )
  } finally {
    engine.close()
  }
})
