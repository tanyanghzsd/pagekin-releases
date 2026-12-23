import { createHash } from 'node:crypto'
import { SqliteEngine } from './sqlite-engine.ts'
import { KeyedRWLock } from './rw-lock.ts'
import { KnowledgeIndex, type KnowledgeCorpusKind, type SearchOptions } from './knowledge-index.ts'
import {
  ChapterRepository,
  CharacterRepository,
  ProjectRepository,
  initNovelSchema,
  type ChapterRow,
  type ChapterStatus,
  type CharacterRow,
  type ProjectRow,
} from './novel-repositories.ts'
import { RpcRouter, defineRoute } from './ipc-router.ts'
import { countDraftUnits } from './prose-counter.ts'

export interface PagekinCoreOptions {
  dbPath?: string
  projectRoot?: string
}

/**
 * Unified Pagekin V2 Core Engine.
 *
 * Shared identically by Electron Main, DSH Plugin, and CLI/Test runners —
 * eliminating the V1 split-brain between `electron/` and `plugins/dsh-ai-novel-writer`.
 */
export class PagekinCoreEngine {
  readonly sqlite: SqliteEngine
  readonly projects: ProjectRepository
  readonly chapters: ChapterRepository
  readonly characters: CharacterRepository
  readonly knowledge: KnowledgeIndex
  readonly rwLock: KeyedRWLock
  readonly projectRoot: string

  constructor(options: PagekinCoreOptions = {}) {
    this.projectRoot = options.projectRoot ?? ':memory:'
    this.sqlite = new SqliteEngine(options.dbPath ?? ':memory:')
    initNovelSchema(this.sqlite)
    this.projects = new ProjectRepository(this.sqlite)
    this.chapters = new ChapterRepository(this.sqlite)
    this.characters = new CharacterRepository(this.sqlite)
    this.knowledge = new KnowledgeIndex(this.sqlite)
    this.rwLock = new KeyedRWLock()
  }

  /**
   * Finalizes a chapter and atomically indexes its content into KnowledgeIndex
   * under the writer lock.
   */
  async finalizeChapter(chapterId: string): Promise<{ wordCount: number; indexed: boolean }> {
    return this.rwLock.withWrite(this.projectRoot, () => {
      const chapter = this.chapters.findById(chapterId)
      if (!chapter) throw new Error(`CHAPTER_NOT_FOUND:${chapterId}`)
      if (chapter.status === 'trashed') throw new Error(`CHAPTER_TRASHED:${chapterId}`)
      if (chapter.content.trim().length === 0) throw new Error(`CHAPTER_EMPTY:${chapterId}`)

      const wordCount = countDraftUnits(chapter.content)
      const now = new Date().toISOString()

      this.sqlite.transaction(() => {
        this.chapters.saveDraftContent(chapterId, chapter.content, 'finalized')
        const hash = createHash('sha256').update(chapter.content, 'utf8').digest('hex')
        const docId = `chapter:${chapter.id}`
        this.knowledge.upsertDocument(
          docId,
          `第${chapter.chapter_number}章 ${chapter.title}`,
          'project-knowledge',
          hash,
          [
            {
              id: `${docId}:0`,
              chunkIndex: 0,
              chapterNumber: chapter.chapter_number,
              chapterTitle: chapter.title,
              text: chapter.content,
            },
          ],
          now,
        )
      })

      return { wordCount, indexed: true }
    })
  }

  /**
   * Concurrent read-locked full-text search. Multiple callers execute in parallel.
   */
  async searchKnowledge(query: string, options: SearchOptions = {}) {
    return this.rwLock.withRead(this.projectRoot, () => this.knowledge.search(query, options))
  }

  close(): void {
    this.sqlite.close()
  }
}

/**
 * Single declarative RPC router for all Pagekin core operations.
 * Replaces 1,446-line `ipc-channels.ts` + 63 controller files.
 */
export function createPagekinRpcRouter(engine: PagekinCoreEngine) {
  return new RpcRouter({
    'project:create': defineRoute('global', (input: {
      id: string
      title: string
      genre?: string
      language?: string
      plannedChapters?: number
      targetWordsPerChapter?: number
    }): ProjectRow => {
      const now = new Date().toISOString()
      const row: ProjectRow = {
        id: input.id,
        title: input.title,
        genre: input.genre ?? '',
        language: input.language ?? 'zh-CN',
        planned_chapters: input.plannedChapters ?? 100,
        target_words_per_chapter: input.targetWordsPerChapter ?? 3000,
        created_at: now,
        updated_at: now,
      }
      engine.projects.upsert(row)
      return row
    }),

    'project:get': defineRoute('project', (_input: void, session) => {
      return engine.projects.findById(session!.projectId) ?? null
    }),

    'chapter:upsert': defineRoute('project', (input: {
      id: string
      chapterNumber: number
      title: string
      content?: string
      status?: ChapterStatus
    }, session): ChapterRow => {
      const content = input.content ?? ''
      const row: ChapterRow = {
        id: input.id,
        project_id: session!.projectId,
        chapter_number: input.chapterNumber,
        title: input.title,
        status: input.status ?? 'planned',
        content,
        word_count: countDraftUnits(content),
        updated_at: new Date().toISOString(),
      }
      engine.chapters.upsert(row)
      return row
    }),

    'chapter:list': defineRoute('project', (input: { includeTrashed?: boolean } | undefined, session) => {
      return engine.chapters.listByProject(session!.projectId, input?.includeTrashed ?? false)
    }),

    'chapter:save-draft': defineRoute('project', (input: {
      chapterId: string
      content: string
      status?: ChapterStatus
    }) => {
      return engine.chapters.saveDraftContent(input.chapterId, input.content, input.status)
    }),

    'chapter:finalize': defineRoute('project', (input: { chapterId: string }) => {
      return engine.finalizeChapter(input.chapterId)
    }),

    'character:upsert': defineRoute('project', (input: {
      id: string
      name: string
      role?: string
      summary?: string
      currentState?: string
    }, session): CharacterRow => {
      const row: CharacterRow = {
        id: input.id,
        project_id: session!.projectId,
        name: input.name,
        role: input.role ?? '',
        summary: input.summary ?? '',
        current_state: input.currentState ?? '',
        updated_at: new Date().toISOString(),
      }
      engine.characters.upsert(row)
      return row
    }),

    'character:list': defineRoute('project', (_input: void, session) => {
      return engine.characters.listByProject(session!.projectId)
    }),

    'kb:upsert-doc': defineRoute('project', (input: {
      docId: string
      fileName: string
      corpusKind?: KnowledgeCorpusKind
      indexedHash: string
      chunks: Array<{ id: string; chunkIndex: number; text: string }>
    }) => {
      return engine.rwLock.withWrite(engine.projectRoot, () => {
        engine.knowledge.upsertDocument(
          input.docId,
          input.fileName,
          input.corpusKind ?? 'reference',
          input.indexedHash,
          input.chunks,
        )
        return { success: true }
      })
    }),

    'kb:search': defineRoute('project', (input: {
      query: string
      topK?: number
      excludedCorpusKinds?: KnowledgeCorpusKind[]
    }) => {
      return engine.searchKnowledge(input.query, {
        ...(input.topK !== undefined ? { topK: input.topK } : {}),
        ...(input.excludedCorpusKinds !== undefined ? { excludedCorpusKinds: input.excludedCorpusKinds } : {}),
      })
    }),

    'prose:count': defineRoute('global', (input: { text: string }) => {
      return { units: countDraftUnits(input.text) }
    }),
  })
}
