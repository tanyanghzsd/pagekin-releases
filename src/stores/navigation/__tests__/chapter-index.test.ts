import { afterEach, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { chapterFactIndex } from '../../../../electron/repositories/chapter-fact-index'
import { setActiveProjectSessionContext } from '../../../shared/project-session-context'
import { useStageStore } from '../stage-store'
import { refreshChapterFacts } from '../chapter-facts'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('../../../services/ipc-client', () => ({ ipc: { invokeWithProjectSession: invoke } }))
const session = { projectId: 'book', projectPath: 'D:/book', leaseId: 'test' }
afterEach(() => {
  setActiveProjectSessionContext(null)
  useStageStore.setState({ chapterFacts: null })
  invoke.mockReset()
})

it('reads 1500 drafts in six batches, preserves revision order and ignores deleted drafts', async () => {
  const db = new Database(':memory:')
  try {
    db.exec(`
      CREATE TABLE drafts(id INTEGER PRIMARY KEY);
      CREATE TABLE revisions(id INTEGER, base_draft_id INTEGER, status TEXT, updated_at TEXT, revision_index INTEGER);
      CREATE TABLE reviews(id INTEGER, base_draft_id INTEGER, review_index INTEGER, created_at TEXT);
      INSERT INTO drafts VALUES (1), (1500);
      INSERT INTO revisions VALUES (3,1,'pending','c',3),(2,1,'merged','b',2),(1,1,'pending','a',1),(4,42,'pending','a',1);
      INSERT INTO reviews VALUES (10,1500,1,'yesterday'), (11,1500,2,'today');
    `)
    expect(() => chapterFactIndex(db, Array(257).fill(1))).toThrow()
    expect(() => chapterFactIndex(db, [1.1])).toThrow()
    setActiveProjectSessionContext(session)
    const source = { id: 1, chapterNumber: 1, version: 1, status: 'draft', content: 'body' }
    invoke.mockImplementation(async (_, channel, arg) => {
      switch (channel) {
        case 'db:chapter-fact-index': return chapterFactIndex(db, arg)
        case 'db:draft-get-full': return source
        case 'db:revision-get-full': return { sourceDraft: source }
        case 'db:review-get-full': return { content: '{}' }
        case 'db:review-cycle-get': return { revisionStatus: 'generated' }
        default: throw Error(channel)
      }
    })
    await refreshChapterFacts(Array.from({ length: 1500 }, (_, i) => ({ id: i + 1 })), session)
    const facts = useStageStore.getState().chapterFacts!.byDraft
    expect(Object.keys(facts)).toHaveLength(1500)
    expect(invoke.mock.calls.filter(call => call[1] === 'db:chapter-fact-index')).toHaveLength(6)
    expect(facts[1]).toMatchObject({ mergeable: [1, 3], lastMergedAt: 'b' })
    expect(facts[42].mergeable).toEqual([])
    expect(facts[1500].latestReview).toEqual({ createdAt: 'today', cycleStatus: 'generated' })
  } finally { db.close() }
})

