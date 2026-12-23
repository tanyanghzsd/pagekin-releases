// Offline correlation only. Never export prompt, credentials, project name or server URL.
import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const [, , book, metrics, count = '6'] = process.argv
if (!book || !metrics || !/^[1-9]\d{0,3}$/.test(count)) {
  throw new Error('Usage: node scripts/context-report.mjs BOOK_DIRECTORY METRICS_JSONL [CALL_COUNT]')
}
const db = new Database(join(book, '.ai-novel', 'project.db'), { readonly: true, fileMustExist: true })
const calls = db.prepare(`SELECT id,purpose,prompt_tokens,completion_tokens,duration_ms,
  unixepoch(created_at)*1000 finished FROM llm_calls WHERE success=1
  ORDER BY id DESC LIMIT ?`).all(Number(count)).reverse()
db.close()
const records = readFileSync(metrics, 'utf8').split(/\r?\n/).flatMap(line => {
  try { return [JSON.parse(line)] } catch { return [] }
})
const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null
const rows = calls.map(c => {
  // Timestamps have second precision. Reject ambiguous matches across concurrent projects.
  const matches = records.filter(r => r && r.input === c.prompt_tokens && r.output === c.completion_tokens
    && Math.abs(r.at - c.finished) <= 3000)
  const m = matches.length === 1 ? matches[0] : {}
  return { id: c.id, stage: c.purpose, bytes: number(m.bytes), firstMs: number(m.firstMs),
    contentDeltaMs: number(m.visibleMs), totalMs: c.duration_ms, input: c.prompt_tokens,
    cached: number(m.cached), output: c.completion_tokens, reasoning: number(m.reasoning) }
})
console.table(rows)
console.log('Matched', rows.filter(row => row.bytes !== null).length, '/', rows.length,
  'Sum of call durations (ms)', rows.reduce((total, row) => total + row.totalMs, 0))
