import Database from 'better-sqlite3'
import assert from 'node:assert/strict'
import { warmReceiptIndex, receiptFilter } from '../electron/repositories/receipt-index.ts'
const db = new Database(process.argv[2], { readonly: true, fileMustExist: true })
const started = performance.now()
await warmReceiptIndex(db)
console.log('warmMs', performance.now()-started)
for (const field of ['draft','batch','review']) {
  const value = db.prepare(`SELECT ${field} FROM receipt_keys WHERE ${field} IS NOT NULL ORDER BY k DESC LIMIT 1`).pluck().get() ?? 'missing'
  const filter = receiptFilter(db,field)
  assert(filter)
  const query = field === 'review' ? '1' : `json_extract(usage_receipt_json,'$.draftCommit.${field==='draft'?'id':'batchId'}')=?`
  function run(prefix) {
    const start = performance.now()
    const rows = db.prepare(`SELECT attempt_id,usage_receipt_json FROM generation_attempts WHERE ${prefix}${query} ORDER BY rowid`)
      .all(...(prefix?[value]:[]),...(field==='review'?[]:[value]))
    const ids = rows.filter(r=>field!=='review'||JSON.parse(r.usage_receipt_json)?.reviewRevisionEffect?.id===value).map(r=>r.attempt_id)
    return {ids,ms:performance.now()-start}
  }
  const before = run('')
  const after = run(filter)
  assert.deepEqual(after.ids,before.ids)
  console.log(field,before.ids.length,before.ms,after.ms,before.ms/after.ms)
}
db.close()
