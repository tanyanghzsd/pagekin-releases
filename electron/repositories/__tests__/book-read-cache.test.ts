import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it, expect } from 'vitest'
import { bookReadCache } from '../book-read-cache'

it('does not serve stale projections across projects, writes, external commits or rollback', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'book-cache-'))
  const file = path.join(dir, 'book.db')
  const db = new Database(file)
  const other = new Database(file)
  const unrelated = new Database(':memory:')
  try {
    let reads = 0
    const count = bookReadCache(handle => {
      reads++
      return handle.prepare('SELECT count(*) FROM drafts').pluck().get()
    })
    db.exec('CREATE TABLE drafts(id INTEGER PRIMARY KEY)')
    unrelated.exec('CREATE TABLE drafts(id INTEGER PRIMARY KEY)')
    expect(count(db)).toBe(0)
    expect(count(db)).toBe(0)
    expect(reads).toBe(1)
    db.exec('INSERT INTO drafts VALUES (1)')
    expect(count(db)).toBe(1)
    other.exec('INSERT INTO drafts VALUES (2)')
    expect(count(db)).toBe(2)
    db.exec('BEGIN; INSERT INTO drafts VALUES (3)')
    expect(count(db)).toBe(3)
    db.exec('ROLLBACK')
    expect(count(db)).toBe(2)
    expect(count(unrelated)).toBe(0)
  } finally {
    unrelated.close()
    other.close()
    db.close()
    rmSync(dir, { recursive: true })
  }
})

