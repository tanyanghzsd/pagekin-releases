import { expect, test } from 'vitest'
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bookRevision } from '../book-read-cache'
import { receiptFilter, warmReceiptIndex } from '../receipt-index'

test('receipt lookups follow writes, rollback, malformed rows and external commits', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'receipt-index-'))
  const file = join(dir, 'test.db')
  const db = new Database(file)
  const other = new Database(file)
  try {
    db.exec('CREATE TABLE generation_attempts(usage_receipt_json TEXT)')
    const insert = db.prepare('INSERT INTO generation_attempts VALUES (?)')
    const body = (id: number) => JSON.stringify({draftCommit:{id,batchId:'batch'}, reviewRevisionEffect:{id}})
    for (let i=0;i<40;i++) insert.run(body(i))
    const before = bookRevision(db)
    const warming = warmReceiptIndex(db)
    expect(bookRevision(db)).toBe(before)
    expect(receiptFilter(db,'draft')).toBe('')
    insert.run(body(1))
    const changed = bookRevision(db)
    expect(changed).not.toBe(before)
    await warming
    expect(bookRevision(db)).toBe(changed)
    const count = (id: number) => db.prepare(`SELECT count(*) FROM generation_attempts WHERE ${receiptFilter(db,'review')}1`).pluck().get(id)
    expect(count(1)).toBe(2)
    const directory = () => db.prepare(`SELECT count(*) FROM generation_attempts WHERE ${receiptFilter(db,'directory')}1`).pluck().get('bp')
    db.exec('BEGIN')
    insert.run(JSON.stringify({directoryProgress:{operationId:'bp'}}))
    expect(directory()).toBe(1)
    db.prepare('UPDATE generation_attempts SET usage_receipt_json=? WHERE rowid=2').run(body(10))
    expect(count(1)).toBe(1)
    expect(count(10)).toBe(2)
    db.exec('ROLLBACK')
    expect(directory()).toBe(0)
    expect(count(1)).toBe(2)
    insert.run('{')
    expect(receiptFilter(db,'batch')).toBe('')
    db.exec('DELETE FROM generation_attempts WHERE rowid=42')
    expect(count(1)).toBe(2)
    other.exec('DELETE FROM generation_attempts')
    expect(receiptFilter(db,'review')).toBe('')
  } finally {
    other.close()
    db.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
