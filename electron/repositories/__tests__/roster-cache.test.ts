import Database from 'better-sqlite3'
import { expect, test } from 'vitest'
import { installRosterCache, rootCandidates, rosterRows } from '../roster-cache'

test('budget roster projection follows writes and rollback', () => {
  const db = new Database(':memory:')
  try {
    db.exec('CREATE TABLE generation_runs(run_id TEXT PRIMARY KEY,root_action_id TEXT,binding_json TEXT)')
    installRosterCache(db)
    const rows = () => rosterRows(db,'r').map(r => r.roster)
    expect(rows()).toEqual([])
    db.exec(`INSERT INTO generation_runs VALUES ('a','r','{}'),('b','r','{"$characterRoster":{"count":2}}')`)
    expect(rows()).toEqual([null,'{"count":2}'])
    db.exec(`BEGIN; UPDATE generation_runs SET binding_json='{"$characterRoster":{"count":1}}' WHERE run_id='a';
      DELETE FROM generation_runs WHERE run_id='b'`)
    expect(rows()).toEqual(['{"count":1}'])
    db.exec('ROLLBACK')
    expect(rows()).toEqual([null,'{"count":2}'])
    db.exec(`UPDATE generation_runs SET binding_json='{"sourceManifest":{"operation":"chapter-draft","batchId":"b","chapterNumber":3}}' WHERE run_id='a';
      UPDATE generation_runs SET binding_json='{"sourceManifest":{"operation":"review-chapter"}}' WHERE run_id='b'`)
    expect(rootCandidates(db,'r')).toEqual([{run_id:'a'}])
    expect(rootCandidates(db,'r',{batch:'b',chapter:3})).toEqual([{run_id:'a'}])
    expect(rootCandidates(db,'r',{batch:'b',chapter:4})).toEqual([])
  } finally { db.close() }
})

test.skipIf(!process.env.PAGEKIN_TIMING_DB)('compare budget projections on a read-only project', () => {
  const db = new Database(process.env.PAGEKIN_TIMING_DB!,{readonly:true,fileMustExist:true})
  try {
    const root = db.prepare('SELECT root_action_id FROM generation_runs GROUP BY root_action_id ORDER BY count(*) DESC LIMIT 1').pluck().get() as string
    const measure = () => {
      const start = performance.now()
      const rows = Array.from({length:10},()=>rosterRows(db,root))
      return {rows,ms:performance.now()-start}
    }
    const before = measure()
    installRosterCache(db)
    const after = measure()
    expect(after.rows).toEqual(before.rows)
    process.stdout.write(JSON.stringify({runs:before.rows[0].length,before:before.ms,after:after.ms})+'\n')
  } finally { db.close() }
})
