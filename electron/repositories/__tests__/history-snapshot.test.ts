import { expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readHistory } from '../history-snapshot'

const tables=['drafts_all','contents','summary_snapshots_all','finalization_outbox_all','continuity_projection_meta','character_identity_proposals']
function setup(db:Database.Database){
  for(const t of tables) db.exec(`CREATE TABLE `+t+' (id INTEGER PRIMARY KEY,v TEXT)')
}

it('isolates callers, chapter, project, and consumer while retaining hits across unrelated writes',()=>{
  const db=new Database(':memory:')
  setup(db)
  db.exec('CREATE TABLE ledger(id)')
  let reads=0
  const read=(chapter=5,project='a')=>readHistory(db,'review',chapter,project,()=>({nested:{value:++reads}}))
  try{
    const changes=db.prepare('SELECT total_changes()').pluck()
    const before=changes.get()
    read().nested.value=300
    expect(changes.get()).toBe(before)
    db.exec('INSERT INTO ledger VALUES(1)')
    expect(read().nested.value).toBe(1)
    expect(read(6).nested.value).toBe(2)
    expect(read(6,'b').nested.value).toBe(3)
    expect(readHistory(db,'projections',6,'b',()=>++reads)).toBe(4)
    for(const table of tables){
      for(const command of ['INSERT INTO '+table+' VALUES(1,1)','UPDATE '+table+' SET v=2','DELETE FROM '+table]){
        const old=reads
        db.exec(command)
        expect(read(6,'b').nested.value).toBe(old+1)
      }
    }
  }finally{db.close()}
})
it('does not reuse a rolled-back revision, even after another write',()=>{
  const db=new Database(':memory:')
  setup(db)
  const read=()=>readHistory(db,'review',2,'book',()=>db.prepare('SELECT v FROM contents').pluck().get())
  try{
    db.exec("INSERT INTO contents VALUES(1,'a')")
    expect(read()).toBe('a')
    db.exec("SAVEPOINT edit; UPDATE contents SET v='b'")
    expect(read()).toBe('b')
    db.exec("ROLLBACK TO edit; RELEASE edit; UPDATE contents SET v='c'")
    expect(read()).toBe('c')
  }finally{db.close()}
})
it('invalidates another connection and falls back on old databases',()=>{
  const dir=mkdtempSync(join(tmpdir(),'history-test-'))
  const file=join(dir,'test.db')
  const a=new Database(file), b=new Database(file)
  try{
    let i=0
    const read=()=>readHistory(a,'review',2,'book',()=>++i)
    expect(read()).toBe(1)
    expect(read()).toBe(2)
    setup(a)
    expect(read()).toBe(3)
    expect(read()).toBe(3)
    b.exec("INSERT INTO contents VALUES(1,'other')")
    expect(read()).toBe(4)
  }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true})}
})

it('discards a cache populated inside a rolled back transaction and survives a missing trigger',()=>{
  const db=new Database(':memory:')
  setup(db)
  const read=()=>readHistory(db,'review',10,'a',()=>db.prepare('SELECT v FROM contents').pluck().get())
  try{
    db.exec("INSERT INTO contents VALUES(1,'published'); BEGIN; UPDATE contents SET v='uncommitted'")
    expect(read()).toBe('uncommitted')
    db.exec('ROLLBACK')
    expect(read()).toBe('published')
    expect(read()).toBe('published')
    db.exec("DROP TRIGGER temp.history_contents_UPDATE; UPDATE contents SET v='changed'")
    expect(read()).toBe('changed')
    db.exec("UPDATE contents SET v='changed again'")
    expect(read()).toBe('changed again')
  }finally{db.close()}
})

it('propagates a source validation failure without storing the failed result',()=>{
  const db=new Database(':memory:')
  setup(db)
  try {
    expect(()=>readHistory(db,'review',9,'a',()=>{throw Error('invalid source')})).toThrow('invalid source')
    expect(readHistory(db,'review',9,'a',()=>42)).toBe(42)
    db.exec("UPDATE contents SET v='no row'")
    expect(readHistory(db,'review',9,'a',()=>43)).toBe(42)
  }finally{db.close()}
})
