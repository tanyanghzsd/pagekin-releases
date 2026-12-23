import type { Database } from 'better-sqlite3'
import type { DatabaseChannels } from '../../src/shared/ipc-channels'
import { LIVE_PARENT } from './draft-source-guard'

type Index = DatabaseChannels['db:chapter-fact-index']['return']

export function chapterFactIndex(db: Database, ids: number[]): Index {
  if (!Array.isArray(ids) || !ids.length || ids.length > 256 || !ids.every(Number.isSafeInteger)) {
    throw new Error('INVALID_DRAFT_IDS')
  }
  const where = `base_draft_id IN (${ids.map(() => '?').join(',')}) AND ${LIVE_PARENT}`
  return {
    revisions: db.prepare(`SELECT base_draft_id AS baseDraftId, id, status, updated_at AS updatedAt
      FROM revisions WHERE ${where} ORDER BY base_draft_id, revision_index`).all(...ids) as Index['revisions'],
    reviews: db.prepare(`SELECT base_draft_id AS baseDraftId, id, review_index AS reviewIndex, created_at AS createdAt
      FROM reviews WHERE ${where} ORDER BY base_draft_id, review_index`).all(...ids) as Index['reviews'],
  }
}
