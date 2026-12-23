import {pagekinEditor} from './finalization-main.mjs'

// Manual, unconfirmed checklist storage. One record per draft (not one
// per chapter), outside the native IDs, merge progress and outline ranges.
function pkStashKey(id){
  if(!Number.isSafeInteger(id)||id<1||id>=2**48)throw Error('INVALID_DRAFT')
  return -(2**50+id)
}

export function pkStashValid(value){
  if(!value||Array.isArray(value)||typeof value.guidance!=='string'||!Array.isArray(value.items))return false
  if(Object.keys(value).some(k=>k!=='guidance'&&k!=='items'))return false
  const ids=new Set()
  for(const item of value.items){
    if(!item||typeof item!=='object'||typeof item.id!=='string'||ids.has(item.id)||
       !/^(?:ai-[1-9]\d*|author-[1-9]\d*(?:-[1-9]\d*)?)$/u.test(item.id)||
       !['warning','error','unknown'].includes(item.severity)||
       !['apply','ignore','waive'].includes(item.decision)||
       item.id.startsWith('author-')&&item.decision==='waive'||
       !['category','description','quote'].every(k=>typeof item[k]==='string')||
       Object.keys(item).length!==6||Array.isArray(item))return false
    ids.add(item.id)
  }
  return true
}

function pkStashRead(db,id){
  const row=db.prepare('SELECT body FROM contents WHERE id=?').get(pkStashKey(id))
  if(!row)return null
  const head='pagekin:checklist:v1:'+id+'\n'
  if(typeof row.body!=='string'||!row.body.startsWith(head)||row.body[head.length+64]!=='\n')throw Error('CHECKLIST_COLLISION')
  const tag=row.body.slice(head.length,head.length+64),json=row.body.slice(head.length+65)
  if(F(head+json)!==tag)throw Error('CHECKLIST_DAMAGED')
  const data=JSON.parse(json)
  if(!pkStashValid(data.value)||typeof data.source!=='string'||typeof data.project!=='string'||
     !Number.isSafeInteger(data.review)||!Number.isSafeInteger(data.time))throw Error('CHECKLIST_INVALID')
  return {...data,tag}
}

function pkStashSource(db,project,q){
  const row=w1.getFull(q.review,db)
  if(!row||row.baseDraftId!==q.id)return null
  const draft=db.prepare('SELECT d.chapter_number AS chapter,d.version,d.status,c.body FROM drafts d JOIN contents c ON d.content_id=c.id WHERE d.id=?').get(q.id)
  if(!draft||q.chapter!==draft.chapter)return null
  let report
  try{report=JSON.parse(row.content)}catch{}
  if(Array.isArray(report?.items)&&report.items.some(i=>typeof i?.replacement==='string'||typeof i?.rule==='string')&&
     report.items.every(i=>['文风','Style'].includes(i?.category)))return null
  const origin=report?.kind==='human-confirmed-review'?report.sourceReviewId:row.id
  if(!Number.isSafeInteger(origin)||origin<1)return null
  const original=origin===row.id?row:w1.getFull(origin,db)
  if(!original||original.baseDraftId!==q.id)return null
  const cycle=q1.getByReviewId(origin,db,project)
  if(cycle?.restoredHistory)return null
  const latest=db.prepare('SELECT id FROM reviews WHERE base_draft_id=? ORDER BY review_index DESC LIMIT 1').get(q.id)
  const source=poDigest([1,project,q.id,row.id,row.reviewIndex,row.contentId,row.content,row.sourceDraft,
    draft.chapter,draft.version,draft.status,draft.body,cycle,latest?.id,origin===row.id?null:original])
  const current=[row,original].every(({sourceDraft:s})=>s&&s.id===q.id&&s.chapterNumber===draft.chapter&&
    s.version===draft.version&&s.status===draft.status&&s.content===draft.body)
  return {source,raw:row.content,cycle:JSON.stringify(cycle??null),latest:latest?.id,current}
}

function pkStashHost(db,project,q,write){
  if(!project||q?.project!==project)throw Error('PROJECT_SESSION_CHANGED')
  if(!Number.isSafeInteger(q?.review)||q.review<1||!Number.isSafeInteger(q.chapter)||q.chapter<1)throw Error('INVALID_REVIEW')
  const id=q.id,key=pkStashKey(id)
  const operation=db.transaction(()=>{
    const saved=pkStashRead(db,id)
    if(saved&&saved.project!==project)return {problem:'project'}
    const tag=saved?.tag??null
    if(write&&q.tag!==tag)return {problem:'conflict'}
    if(!write&&!saved)return {tag:null}
    const info=pkStashSource(db,project,q)
    if(!info)return {problem:'unavailable'}
    const fits=info.current&&info.raw===q.raw&&info.cycle===q.cycle&&info.latest===q.review
    const matches=fits&&saved?.source===info.source&&saved.review===q.review
    if(!write)return {tag,time:saved.time,matched:matches,value:saved.value}
    if(q.op==='remove'){
      if(!saved||q.raw!==info.raw||q.cycle!==info.cycle)return {problem:'changed'}
      db.prepare('DELETE FROM contents WHERE id=?').run(key)
      return {tag:null}
    }
    if(q.op!=='save'||!pkStashValid(q.value))throw Error('INVALID_CHECKLIST')
    if(!fits||saved&&!matches)return {problem:'changed'}
    const time=Date.now()
    const json=JSON.stringify({project,review:q.review,source:info.source,time,value:q.value})
    if(Buffer.byteLength(json)>4194304)return {problem:'size'}
    const head='pagekin:checklist:v1:'+id+'\n',next=F(head+json)
    const body=head+next+'\n'+json
    if(saved)db.prepare('UPDATE contents SET body=? WHERE id=?').run(body,key)
    else db.prepare('INSERT INTO contents(body,id) VALUES(?,?)').run(body,key)
    return {tag:next,time,matched:true}
  })
  return write?operation.immediate():operation()
}

// The directory needs a hint, never a copy of the edited notes. Check a
// bounded header once per draft. Reading, restoring or deleting still
// verifies the entire record and the source in its own transaction.
function pkStashIndex(db,ids,reviews,project){
  if(!project||!reviews.length)return reviews
  const keys=ids.filter(id=>id>0&&id<2**48).map(pkStashKey)
  if(!keys.length)return reviews
  const rows=db.prepare('SELECT id,substr(body,1,208) AS prefix FROM contents WHERE id IN ('+keys.map(()=>'?').join(',')+')').all(...keys)
  const marked=new Set()
  for(const {id,prefix} of rows){
    const draft=-id-2**50,head='pagekin:checklist:v1:'+draft+'\n'
    if(typeof prefix==='string'&&prefix.startsWith(head)&&
      prefix.slice(head.length+64).startsWith('\n{"project":'+JSON.stringify(project)+',"review":'))marked.add(draft)
  }
  for(const row of reviews)if(marked.has(row.baseDraftId))row.pkSavedNotes=1
  return reviews
}

export function addChecklistStorage(items){
  const file='dist-electron/main.js'
  const {edit,result}=pagekinEditor(items.get(file).toString())
  const header='function pkProgressKey(id){'
  edit(header,[pkStashKey,pkStashValid,pkStashRead,pkStashSource,pkStashHost,pkStashIndex].join('\n')+'\n'+header)
  const index='reviews: e.prepare(`SELECT base_draft_id AS baseDraftId, id, review_index AS reviewIndex, created_at AS createdAt, (SELECT status FROM drafts WHERE id=reviews.base_draft_id) AS pkDraftStatus'
  edit(index,index.replace('reviews: e.prepare','reviews: pkStashIndex(e,t,e.prepare'))
  const order='FROM reviews WHERE ${n} ORDER BY base_draft_id, review_index`).all(...t)'
  edit(order,order+',R.captureCurrentSession()?.projectId)')
  const purge='e.prepare("DELETE FROM drafts_all WHERE id = ?").run(t);'
  edit(purge,purge+'\n\ttry {if(pkStashRead(e,t))i.add(pkStashKey(t))} catch {}')
  const registration='e.handle("db:review-list", async (e, t, n) => (z(v(), n), w1.listByDraft(t)))'
  const route=(name,write)=>'e.handle("db:checklist-'+name+'",async(e,t,n)=>{z(v(),n);return pkStashHost(f(),R.captureCurrentSession()?.projectId,t,'+write+')})'
  edit(registration,[route('read',false),route('write',true),registration].join(', '))
  edit('db:review-create.db:consistency-exemption-save','db:review-create.db:checklist-write.db:consistency-exemption-save')
  items.set(file,Buffer.from(result()))
}
