import { BaseRepository } from './base-repository.ts'
import type { SqliteEngine } from './sqlite-engine.ts'
import { countDraftUnits } from './prose-counter.ts'

export type ChapterStatus = 'planned' | 'drafting' | 'reviewing' | 'revising' | 'finalized' | 'trashed'

export interface ProjectRow {
  [key: string]: string | number | null
  id: string
  title: string
  genre: string
  language: string
  planned_chapters: number
  target_words_per_chapter: number
  created_at: string
  updated_at: string
}

export interface ChapterRow {
  [key: string]: string | number | null
  id: string
  project_id: string
  chapter_number: number
  title: string
  status: ChapterStatus
  content: string
  word_count: number
  updated_at: string
}

export interface CharacterRow {
  [key: string]: string | number | null
  id: string
  project_id: string
  name: string
  role: string
  summary: string
  current_state: string
  updated_at: string
}

export function initNovelSchema(engine: SqliteEngine): void {
  engine.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      genre TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT 'zh-CN',
      planned_chapters INTEGER NOT NULL DEFAULT 100,
      target_words_per_chapter INTEGER NOT NULL DEFAULT 3000,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chapters (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      chapter_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'planned',
      content TEXT NOT NULL DEFAULT '',
      word_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, chapter_number)
    );

    CREATE INDEX IF NOT EXISTS idx_chapters_project_order ON chapters(project_id, chapter_number);
    CREATE INDEX IF NOT EXISTS idx_chapters_status ON chapters(project_id, status);

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      current_state TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id);
  `)
}

export class ProjectRepository extends BaseRepository<ProjectRow> {
  constructor(engine: SqliteEngine) {
    super(engine, {
      table: 'projects',
      primaryKey: 'id',
      columns: ['id', 'title', 'genre', 'language', 'planned_chapters', 'target_words_per_chapter', 'created_at', 'updated_at'],
    })
  }
}

export class ChapterRepository extends BaseRepository<ChapterRow> {
  constructor(engine: SqliteEngine) {
    super(engine, {
      table: 'chapters',
      primaryKey: 'id',
      columns: ['id', 'project_id', 'chapter_number', 'title', 'status', 'content', 'word_count', 'updated_at'],
    })
  }

  listByProject(projectId: string, includeTrashed: boolean = false): ChapterRow[] {
    const sql = includeTrashed
      ? 'SELECT id, project_id, chapter_number, title, status, content, word_count, updated_at FROM chapters WHERE project_id = ? ORDER BY chapter_number ASC'
      : "SELECT id, project_id, chapter_number, title, status, content, word_count, updated_at FROM chapters WHERE project_id = ? AND status <> 'trashed' ORDER BY chapter_number ASC"
    return this.engine.stmt(sql).all(projectId) as ChapterRow[]
  }

  saveDraftContent(id: string, content: string, status?: ChapterStatus): { wordCount: number } {
    const wordCount = countDraftUnits(content)
    const now = new Date().toISOString()
    const res = status
      ? this.engine.stmt('UPDATE chapters SET content = ?, word_count = ?, status = ?, updated_at = ? WHERE id = ?')
          .run(content, wordCount, status, now, id)
      : this.engine.stmt('UPDATE chapters SET content = ?, word_count = ?, updated_at = ? WHERE id = ?')
          .run(content, wordCount, now, id)
    if (Number(res.changes) === 0) {
      throw new Error(`CHAPTER_NOT_FOUND:${id}`)
    }
    return { wordCount }
  }
}

export class CharacterRepository extends BaseRepository<CharacterRow> {
  constructor(engine: SqliteEngine) {
    super(engine, {
      table: 'characters',
      primaryKey: 'id',
      columns: ['id', 'project_id', 'name', 'role', 'summary', 'current_state', 'updated_at'],
    })
  }

  listByProject(projectId: string): CharacterRow[] {
    return this.engine.stmt(
      'SELECT id, project_id, name, role, summary, current_state, updated_at FROM characters WHERE project_id = ? ORDER BY name ASC',
    ).all(projectId) as CharacterRow[]
  }
}
