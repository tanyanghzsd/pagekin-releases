import type Database from 'better-sqlite3'

// Cache only immutable history, never the live draft, author inputs, review decisions or permissions.
// Each handle retains at most one chapter per consumer. The random token rolls back with a
// savepoint, so a later edit after rollback cannot accidentally reuse an abandoned revision.
const tables = ['drafts_all','contents','summary_snapshots_all','finalization_outbox_all',
  'continuity_projection_meta','character_identity_proposals']
type Slot = 'projections' | 'review'
type Entry = { key:string; value:unknown }
const states = new WeakMap<Database.Database, Partial<Record<Slot, Entry>>>()

function marker(db:Database.Database) {
  const names = db.prepare("SELECT name FROM main.sqlite_master WHERE type='table'").pluck().all()
  if (!tables.every(t=>names.includes(t))) return false
  db.transaction(()=>{
    db.exec('CREATE TEMP TABLE chapter_history_epoch(token TEXT)')
    for(const table of tables) for(const action of ['INSERT','DELETE','UPDATE']) {
      db.exec(`CREATE TEMP TRIGGER history_`+table+'_'+action+' AFTER '+action+' ON main.'+table+
        ' BEGIN DELETE FROM chapter_history_epoch; INSERT INTO chapter_history_epoch VALUES(hex(randomblob(16))); END')
    }
  })()
  return true
}
function key(db:Database.Database, chapter:number, project:string){
  const token=db.prepare('SELECT token FROM temp.chapter_history_epoch').pluck().get()
  if(db.prepare("SELECT count(*) FROM sqlite_temp_master WHERE type='trigger' AND name GLOB 'history_*' AND sql LIKE '%chapter_history_epoch%'").pluck().get()!==tables.length*3) throw Error('missing history triggers')
  return JSON.stringify([chapter,project,token,db.pragma('main.schema_version',{simple:true}),
    db.pragma('main.data_version',{simple:true}),db.pragma('temp.schema_version',{simple:true})])
}
export function readHistory<T>(db:Database.Database,slot:Slot,chapter:number,project:string,load:()=>T):T {
  let state=states.get(db)
  let before:string|undefined
  try{
    if(!state && marker(db)){
      state={}
      states.set(db,state)
    }
    if(state){
      before=key(db,chapter,project)
      const entry=state[slot]
      if(entry?.key===before)return structuredClone(entry.value) as T
    }
  }catch{
    states.delete(db)
    state=undefined
  }
  const value=load()
  if(state && before){
    try{
      if(key(db,chapter,project)===before)state[slot]={key:before,value:structuredClone(value)}
    }catch{states.delete(db)}
  }
  return value
}
