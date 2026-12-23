import test from 'node:test'
import assert from 'node:assert/strict'
import { PagekinCoreEngine, createPagekinRpcRouter } from '../src/pagekin-engine.ts'
import { createAllowlistedPreloadAPI } from '../src/preload-bridge.ts'
import { RpcSecurityError } from '../src/ipc-router.ts'
import { IncrementalProseCounter, countDraftUnits } from '../src/prose-counter.ts'
import { KeyedRWLock } from '../src/rw-lock.ts'
import { ImportPipeline } from '../src/import-pipeline.ts'
import { assembleChapterPrompt } from '../src/prompt-assembler.ts'
import { DshNovelPluginAdapter } from '../../plugin-adapter/src/index.ts'

test('PagekinCoreEngine end-to-end lifecycle via RpcRouter and DshNovelPluginAdapter', async () => {
  const adapter = new DshNovelPluginAdapter(':memory:', 'D:\\Books\\TestNovel')
  try {
    const rpc = adapter.rpc
    const session = adapter.createSession('proj-1', 'lease-1')

    const project = await rpc.dispatch('project:create', {
      id: 'proj-1',
      title: '苍穹问道',
      genre: '玄幻',
      plannedChapters: 200,
    })
    assert.equal(project.title, '苍穹问道')

    // Project-scoped route rejects missing session
    await assert.rejects(
      () => rpc.dispatch('chapter:list', undefined, null),
      (err: unknown) => err instanceof RpcSecurityError && err.code === 'GENERATION_PROJECT_SESSION_REQUIRED',
    )

    // Create two chapters + one trashed chapter
    await rpc.dispatch('chapter:upsert', {
      id: 'ch-1',
      chapterNumber: 1,
      title: '陨落的天才',
      content: '萧炎盯着测验魔石碑，拳头缓缓握紧。',
      status: 'drafting',
    }, session)

    await rpc.dispatch('chapter:upsert', {
      id: 'ch-2',
      chapterNumber: 2,
      title: '废稿',
      content: '待删除内容',
      status: 'trashed',
    }, session)

    const activeChapters = await rpc.dispatch('chapter:list', { includeTrashed: false }, session)
    assert.equal(activeChapters.length, 1)
    assert.equal(activeChapters[0]!.id, 'ch-1')

    // Save draft updates word count automatically
    const saved = await rpc.dispatch('chapter:save-draft', {
      chapterId: 'ch-1',
      content: '萧炎盯着测验魔石碑，心中默念：三十年河东，三十年河西！',
    }, session)
    assert.ok(saved.wordCount > 10)

    // Finalize chapter -> atomically marks finalized and indexes into FTS5 KnowledgeIndex
    const fin = await rpc.dispatch('chapter:finalize', { chapterId: 'ch-1' }, session)
    assert.equal(fin.indexed, true)
    assert.equal(fin.wordCount, saved.wordCount)

    // Search immediately finds the finalized chapter with real BM25 score
    const hits = await rpc.dispatch('kb:search', { query: '魔石碑 三十年河东', topK: 3 }, session)
    assert.equal(hits.length, 1)
    assert.equal(hits[0]!.docId, 'chapter:ch-1')
    assert.ok(hits[0]!.score > 0 && hits[0]!.score <= 1)

    // Character CRUD
    await rpc.dispatch('character:upsert', {
      id: 'char-1',
      name: '萧炎',
      role: '主角',
      currentState: '斗之气三段',
    }, session)
    const chars = await rpc.dispatch('character:list', undefined, session)
    assert.equal(chars.length, 1)
    assert.equal(chars[0]!.name, '萧炎')
  } finally {
    adapter.dispose()
  }
})

test('createAllowlistedPreloadAPI blocks unapproved IPC channels', async () => {
  const engine = new PagekinCoreEngine()
  const router = createPagekinRpcRouter(engine)

  const invoked: string[] = []
  const api = createAllowlistedPreloadAPI(
    {
      invoke: async (ch, ...args) => {
        invoked.push(ch)
        return args
      },
      on: () => () => {},
      send: () => {},
    },
    router.allowlist,
    new Set(['generation:progress']),
  )

  try {
    await api.invoke('prose:count', { text: 'hello' })
    assert.deepEqual(invoked, ['prose:count'])

    await assert.rejects(
      () => api.invoke('shell:exec-arbitrary', 'rm -rf'),
      (err: unknown) => err instanceof RpcSecurityError && err.code === 'IPC_CHANNEL_NOT_ALLOWED',
    )

    assert.throws(
      () => api.on('internal:secret-event', () => {}),
      (err: unknown) => err instanceof RpcSecurityError && err.code === 'IPC_EVENT_NOT_ALLOWED',
    )

    assert.doesNotThrow(() => api.on('generation:progress', () => {}))
  } finally {
    engine.close()
  }
})

test('Regression: KeyedRWLock serializes writers without barge-in, IncrementalProseCounter matches full count, and guards reject invalid state', async () => {
  // 1. Writer serialization under concurrent contention
  const lock = new KeyedRWLock()
  let activeWriters = 0
  let maxWriters = 0
  await Promise.all(
    Array.from({ length: 6 }, () =>
      lock.withWrite('C:\\Books\\LockTest', async () => {
        activeWriters++
        maxWriters = Math.max(maxWriters, activeWriters)
        await new Promise(r => setTimeout(r, 5))
        activeWriters--
      }),
    ),
  )
  assert.equal(maxWriters, 1, 'At most 1 writer may execute at a time')

  // 2. IncrementalProseCounter parity
  const lines = Array.from({ length: 20 }, (_, i) => `第${i + 1}段：萧炎测试文本 Hello ${i}`)
  const inc = new IncrementalProseCounter(lines.join('\n'))
  assert.equal(inc.total, countDraftUnits(lines.join('\n')))
  lines.splice(5, 2, '新插入的第一行内容！', 'New English line.')
  const updatedTotal = inc.replaceLines(5, 2, ['新插入的第一行内容！', 'New English line.'])
  assert.equal(updatedTotal, countDraftUnits(lines.join('\n')))

  // 3. saveDraftContent / finalizeChapter / search bounds guards
  const engine = new PagekinCoreEngine()
  try {
    assert.throws(() => engine.chapters.saveDraftContent('missing-id', 'abc'), /CHAPTER_NOT_FOUND/)
    engine.projects.upsert({
      id: 'p1', title: 'T', genre: '', language: 'zh-CN',
      planned_chapters: 10, target_words_per_chapter: 1000,
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    })
    engine.chapters.upsert({
      id: 'c-trashed', project_id: 'p1', chapter_number: 1, title: 'Trashed',
      status: 'trashed', content: 'some text', word_count: 2, updated_at: '2026-01-01T00:00:00Z',
    })
    await assert.rejects(() => engine.finalizeChapter('c-trashed'), /CHAPTER_TRASHED/)
    assert.deepEqual(engine.knowledge.search('test', { topK: Number.NaN }), [])
    assert.deepEqual(engine.knowledge.search('test', { topK: -5 }), [])
  } finally {
    engine.close()
  }
})

test('Single-char Han search fallback, ImportPipeline fencing/idempotency, and PromptAssembler timeline isolation', async () => {
  const engine = new PagekinCoreEngine()
  try {
    // 1. Single-character Han search fallback
    engine.knowledge.upsertDocument('d-han', 'han.md', 'reference', 'h-han', [
      { id: 'c-han', chunkIndex: 0, text: '萧炎站在乌坦城广场。' },
    ])
    const singleHits = engine.knowledge.search('炎')
    assert.equal(singleHits.length, 1)
    assert.equal(singleHits[0]!.docId, 'd-han')

    // 2. ImportPipeline: idempotent checkpoints + epoch fencing
    const pipeline = new ImportPipeline(engine.sqlite)
    const run1 = pipeline.startOrResume('imp-1', 'manuscript', 10, 'worker-a')
    assert.equal(run1.execution_epoch, 1)

    const b1 = pipeline.commitBatch({ runId: 'imp-1', epoch: 1, owner: 'worker-a', checkpointId: 'batch-1', chaptersProcessed: 5 })
    assert.deepEqual(b1, { applied: true, completedChapters: 5 })

    // Duplicate checkpoint is idempotent (does not double-count)
    const b1Dup = pipeline.commitBatch({ runId: 'imp-1', epoch: 1, owner: 'worker-a', checkpointId: 'batch-1', chaptersProcessed: 5 })
    assert.deepEqual(b1Dup, { applied: false, completedChapters: 5 })

    // Fence active runs (simulates app restart) -> old worker is rejected
    assert.equal(pipeline.fenceAllActiveRuns(), 1)
    assert.throws(
      () => pipeline.commitBatch({ runId: 'imp-1', epoch: 1, owner: 'worker-a', checkpointId: 'batch-2', chaptersProcessed: 5 }),
      /IMPORT_LEASE_STALE/,
    )

    // 3. PromptAssembler: Chapter-N timeline isolation (Chapter 3 must not leak into Chapter 2)
    engine.projects.upsert({
      id: 'p-time', title: 'TimeBook', genre: '玄幻', language: 'zh-CN',
      planned_chapters: 10, target_words_per_chapter: 3000,
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    })
    engine.chapters.upsertMany([
      { id: 'ch1', project_id: 'p-time', chapter_number: 1, title: '一', status: 'drafting', content: '第一章结尾：萧炎离开乌坦城。', word_count: 14, updated_at: '2026-01-01T00:00:00Z' },
      { id: 'ch2', project_id: 'p-time', chapter_number: 2, title: '二', status: 'drafting', content: '第二章草稿。', word_count: 6, updated_at: '2026-01-01T00:00:00Z' },
      { id: 'ch3', project_id: 'p-time', chapter_number: 3, title: '三', status: 'drafting', content: '第三章秘密剧透：魂殿长老现身。', word_count: 15, updated_at: '2026-01-01T00:00:00Z' },
    ])
    await engine.finalizeChapter('ch1')
    await engine.finalizeChapter('ch3')

    const prompt = await assembleChapterPrompt(engine, {
      projectId: 'p-time',
      chapterNumber: 2,
      blueprintSummary: '魂殿长老 乌坦城',
    })
    assert.ok(prompt.previousChapterEnding.includes('第一章结尾'))
    assert.ok(
      prompt.knowledgeSnippets.every(s => !s.text.includes('魂殿长老现身')),
      'Future Chapter 3 must not leak when assembling prompt for Chapter 2',
    )
  } finally {
    engine.close()
  }
})
