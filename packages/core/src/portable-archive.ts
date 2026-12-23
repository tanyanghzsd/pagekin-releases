import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { PagekinCoreEngine } from './pagekin-engine.ts'
import type { ChapterRow, CharacterRow, ProjectRow } from './novel-repositories.ts'

export const ARCHIVE_FORMAT_VERSION = 2 as const
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 64 * 1024 * 1024 // 64 MB zip-bomb guard

export interface PortableArchivePayload {
  version: typeof ARCHIVE_FORMAT_VERSION
  exportedAt: string
  project: ProjectRow
  chapters: ChapterRow[]
  characters: CharacterRow[]
}

export interface PortableArchiveEnvelope {
  magic: 'PAGEKIN_AINOVEL_V2'
  sha256: string
  payload: PortableArchivePayload
}

export class PortableArchiveError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'PortableArchiveError'
  }
}

function assertSafeRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PortableArchiveError('ARCHIVE_INVALID_STRUCTURE', `Expected object for ${label}`)
  }
  const obj = value as Record<string, unknown>
  if (Object.prototype.hasOwnProperty.call(obj, '__proto__') || Object.prototype.hasOwnProperty.call(obj, 'constructor')) {
    throw new PortableArchiveError('ARCHIVE_UNSAFE_KEYS', `Disallowed prototype key in ${label}`)
  }
  return obj
}

/**
 * Exports a complete project (metadata, all non-trashed chapters, characters)
 * into a deterministic, SHA-256-verified, gzip-compressed `.ainovel` buffer.
 */
export function exportPortableArchive(engine: PagekinCoreEngine, projectId: string): Buffer {
  const project = engine.projects.findById(projectId)
  if (!project) {
    throw new PortableArchiveError('ARCHIVE_PROJECT_NOT_FOUND', `Project not found: ${projectId}`)
  }

  const chapters = engine.chapters.listByProject(projectId, false)
  const characters = engine.characters.listByProject(projectId)

  const payload: PortableArchivePayload = {
    version: ARCHIVE_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    project,
    chapters,
    characters,
  }

  const canonicalJson = JSON.stringify(payload)
  const sha256 = createHash('sha256').update(canonicalJson, 'utf8').digest('hex')

  const envelope: PortableArchiveEnvelope = {
    magic: 'PAGEKIN_AINOVEL_V2',
    sha256,
    payload,
  }

  return gzipSync(Buffer.from(JSON.stringify(envelope), 'utf8'), { level: 6 })
}

/**
 * Verifies integrity & schema of a `.ainovel` v2 archive buffer and restores it
 * atomically into `engine` under a single SQLite transaction.
 */
export function importPortableArchive(
  engine: PagekinCoreEngine,
  compressedBuffer: Buffer,
  targetProjectId?: string,
): { projectId: string; chapterCount: number; characterCount: number } {
  let parsed: unknown
  try {
    const raw = gunzipSync(compressedBuffer, { maxOutputLength: MAX_ARCHIVE_UNCOMPRESSED_BYTES }).toString('utf8')
    parsed = JSON.parse(raw)
  } catch {
    throw new PortableArchiveError('ARCHIVE_CORRUPT_BUFFER', 'Archive is not valid gzipped JSON or exceeds 64MB limit')
  }

  const envelope = assertSafeRecord(parsed, 'envelope')
  if (envelope['magic'] !== 'PAGEKIN_AINOVEL_V2' || typeof envelope['sha256'] !== 'string') {
    throw new PortableArchiveError('ARCHIVE_UNSUPPORTED_FORMAT', 'Invalid archive magic or missing digest')
  }

  const payloadObj = assertSafeRecord(envelope['payload'], 'payload')
  if (payloadObj['version'] !== ARCHIVE_FORMAT_VERSION) {
    throw new PortableArchiveError('ARCHIVE_VERSION_MISMATCH', `Unsupported version: ${String(payloadObj['version'])}`)
  }

  const actualHash = createHash('sha256').update(JSON.stringify(payloadObj), 'utf8').digest('hex')
  if (actualHash !== envelope['sha256']) {
    throw new PortableArchiveError('ARCHIVE_CHECKSUM_MISMATCH', 'Archive payload failed SHA-256 verification')
  }

  assertSafeRecord(payloadObj['project'], 'payload.project')
  if (!Array.isArray(payloadObj['chapters']) || !Array.isArray(payloadObj['characters'])) {
    throw new PortableArchiveError('ARCHIVE_INVALID_STRUCTURE', 'Expected arrays for payload.chapters and payload.characters')
  }
  for (let i = 0; i < payloadObj['chapters'].length; i++) {
    assertSafeRecord(payloadObj['chapters'][i], `payload.chapters[${i}]`)
  }
  for (let i = 0; i < payloadObj['characters'].length; i++) {
    assertSafeRecord(payloadObj['characters'][i], `payload.characters[${i}]`)
  }

  const payload = payloadObj as unknown as PortableArchivePayload
  const projectId = targetProjectId ?? payload.project.id
  const now = new Date().toISOString()

  engine.sqlite.transaction(() => {
    engine.projects.upsert({
      ...payload.project,
      id: projectId,
      updated_at: now,
    })

    const remappedChapters: ChapterRow[] = payload.chapters.map(ch => ({
      ...ch,
      project_id: projectId,
      id: targetProjectId ? `${projectId}:ch:${ch.chapter_number}` : ch.id,
    }))
    engine.chapters.upsertMany(remappedChapters)

    const remappedCharacters: CharacterRow[] = payload.characters.map((c, idx) => ({
      ...c,
      project_id: projectId,
      id: targetProjectId ? `${projectId}:char:${idx}:${c.name}` : c.id,
    }))
    engine.characters.upsertMany(remappedCharacters)
  })

  return {
    projectId,
    chapterCount: payload.chapters.length,
    characterCount: payload.characters.length,
  }
}
