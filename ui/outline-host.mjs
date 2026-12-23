import {pkPriorRanges,pkPriorSlice} from './earlier-text.mjs'
import {pkReadLines} from './manuscript-check.mjs'
import {pkBookHit,pkBookSlice} from './book-search.mjs'
import {outlinePolicy} from './outline-policy.mjs'
import {outlineModel} from './outline-model.mjs'
import {pagekinEditor} from './finalization-main.mjs'

// The application rejects unknown schema fingerprints. Store outline reports in
// its text pool. SQLite allocates positive AUTOINCREMENT IDs for native records.
// Use a distinct negative range, verify the key and refuse every collision.
function poKey(key){
  return -(2**49+parseInt(F('pagekin:outline:v1:'+key).slice(0,12),16))
}
function poRead(db,key='board') {
  const row=db.prepare('SELECT body FROM contents WHERE id=?').get(poKey(key))
  if(!row)return null
  const head='pagekin:outline:v1:'+key+'\n'
  const digest=row.body.slice(head.length,head.length+64)
  const body=row.body.slice(head.length+65)
  poNeed(row.body.startsWith(head)&&row.body[head.length+64]==='\n'&&F(head+body)===digest,'章纲记录完整性检查失败。 / Damaged outline record.')
  const item=JSON.parse(body)
  poNeed(item.version===1)
  return item
}
function poWrite(db,value,key='board') {
  poNeed(db.inTransaction)
  const prev=poRead(db,key)
  const head='pagekin:outline:v1:'+key+'\n'
  const body=JSON.stringify({...value,version:1})
  const text=head+F(head+body)+'\n'+body
  if(prev)db.prepare('UPDATE contents SET body=? WHERE id=?').run(text,poKey(key))
  else db.prepare('INSERT INTO contents(body,id) VALUES(?,?)').run(text,poKey(key))
}
// Cache only read-only panel queries on the same live connection. A commit on
// another connection bumps data_version. Writes (including rolled-back writes)
// on this connection bump total_changes. Transactions and commits never use it.
function poSnapshot(db,settingsOnly=false) {
  if(db.inTransaction)return settingsOnly?{board:poRead(db)}:{book:poBook(db)}
  const local=db.prepare('SELECT total_changes()').pluck().get()
  const external=db.pragma('data_version',{simple:true})
  let snap=poSnapshots.get(db)
  if(!snap||snap.local!==local||snap.external!==external){
    snap={local,external,board:poRead(db)}
    poSnapshots.set(db,snap)
  }
  if(!settingsOnly&&!snap.book)snap.book=poBook(db,snap.board)
  return snap
}
function poBook(db,loaded=undefined) {
  const board=(loaded===undefined?poRead(db):loaded)||{version:1,settings:poSettings(),meta:{},facts:{},promises:[],road:null}
  const core=P.get(db)
  poNeed(core,'项目还没有基本设置。 / Missing book settings.')
  const total=core.totalChapters
  const all=G.getAll(db)
  const bps=new Map(all.map(b=>[b.chapterNumber,b]))
  const drafts=db.prepare("SELECT id,chapter_number n,version,status,content_id FROM drafts ORDER BY chapter_number,id").all()
  const written=new Set(drafts.map(d=>d.n))
  const finals=drafts.filter(d=>d.status==='finalized')
  const latest=finals.at(-1)?.n||0
  const reason=n=>poProtected(bps.get(n),board.meta[n],written.has(n))
  const detail=n=>board.meta[n]?.owned&&bps.has(n)&&board.meta[n].owned===poDigest(bps.get(n))?board.meta[n].detail:null
  const history=db.prepare("SELECT d.chapter_number chapterNumber,d.id,c.body,o.content_hash expected,o.publication_status publication FROM drafts d JOIN contents c ON c.id=d.content_id LEFT JOIN finalization_outbox o ON o.draft_id=d.id WHERE d.status='finalized' ORDER BY d.chapter_number DESC,d.version DESC LIMIT 3").all()
    .map(x=>({...x,hash:F(x.body)}))
  const stamp=poDigest([board,core,all,drafts,history.map(x=>[x.id,x.hash,x.publication])])
  return {db,board,core,total,all,bps,drafts,written,finals,latest,reason,detail,history,stamp}
}
// Evidence is scoped to a review run, which can cover several chapters.
// Old boards had a single facts list for all open issues. Only link that
// list to a chapter when the matching blocked report is still available.
function poPending(board,cleared=[],next=null) {
  const previous=board.pending
  const removed=new Set(cleared)
  const issues=(previous?.issues||[]).filter(x=>!removed.has(x.chapterNumber))
  const remaining=new Set(issues.map(x=>x.chapterNumber))
  const groups=[]
  const keep=group=>{
    const chapters=group.chapters.filter(n=>remaining.delete(n))
    if(chapters.length)groups.push({...group,chapters})
  }
  if(previous?.groups)previous.groups.forEach(keep)
  else if(previous&&board.report?.at===previous.at){
    const chapters=board.report.checks.filter(c=>c.issues.some(i=>i.level==='block')).map(c=>c.chapterNumber)
    keep({chapters,at:previous.at,facts:previous.facts||[]})
  }
  if(remaining.size)groups.push({chapters:[...remaining],facts:[],legacy:true})
  if(next){
    issues.push(...next.issues)
    groups.push({chapters:[...new Set(next.issues.map(x=>x.chapterNumber))],facts:next.facts,anchor:next.anchor,at:next.at})
  }
  return issues.length?{issues,groups}:null
}

function poHistorical(book,report) {
  if(!report)return false
  if(report.anchor!=null&&report.anchor!==book.latest)return true
  return (report.facts||[]).some(fact=>{
    const h=book.history.find(x=>x.chapterNumber===fact.chapterNumber)
    return !h||h.hash!==fact.sourceHash||!!h.expected&&(h.expected!==h.hash||h.publication!=='published')
  })
}
function poView(book) {
  const {board,total,latest,all,reason,detail,stamp,db}=book
  const map=new Map((board.pending?.issues||[]).map(x=>[x.chapterNumber,true]))
  const chapters=all.map(b=>{
    const n=b.chapterNumber
    if(n<latest-2)return {n,title:b.title,reason:book.written.has(n)?'manuscript':'author'}
    return {n,title:b.title,reason:reason(n),locked:!!board.meta[n]?.locked,detailed:!!detail(n),issues:map.has(n)?1:0}
  })
  const threads=Yo.list(db)
  const live=new Map(book.finals.map(d=>[d.n,d.id]))
  const current=(n,x)=>!!x&&live.get(Number(n))===x.draftId&&!book.history.some(h=>h.chapterNumber===Number(n)&&h.hash!==x.hash)
  const promises=board.promises.filter(x=>!x.proof||current(x.proof.chapterNumber,board.facts[x.proof.chapterNumber])&&board.facts[x.proof.chapterNumber]?.hash===x.proof.sourceHash)
  const unavailable=[...book.written].filter(n=>n>latest&&!book.bps.has(n))
  const pending=poPending(board)
  if(pending)pending.groups=pending.groups.map(group=>({...group,historical:poHistorical(book,group)}))
  const report=board.report?{...board.report,historical:poHistorical(book,board.report)}:null
  return {stamp,total,latest,settings:board.settings,chapters,unavailable,road:board.road,report,
    promises,threads:threads.filter(x=>!['resolved','closed','abandoned'].includes(x.status)).map(x=>({id:x.id,title:x.title,due:x.targetEndChapter,status:x.status})),
    pending,pendingSync:board.sync||[],lastFacts:current(latest,board.facts[latest])?board.facts[latest]:null,last:board.last}
}
// Capture the entire window consulted by the reviewer, including gaps.
function poFrame(book,horizon){
  return poDigest(horizon.map(n=>[n,book.bps.get(n),book.reason(n),book.detail(n)]))
}
function poContext(book,req) {
  const {db,core,total,latest,history,board,reason,detail,bps,finals}=book
  const operation=req.mode,auto=['ensure','refresh'].includes(operation)
  const settings=board.settings
  poNeed(['ensure','refresh','create','next','audit','adjust','expand'].includes(operation))
  const start=req.start??(latest+1),span=req.count??5
  poNeed(Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(start)&&start>=1&&Number.isSafeInteger(span)&&span>0&&span<=5)
  if(auto&&!settings.enabled||start>total)return null
  if(operation==='refresh'&&(!settings.refresh&&!settings.keep||latest!==req.after))return null
  if(operation==='ensure'&&book.written.has(start))return null
  if(auto&&start<=latest)return null
  const nums=poNums(start,Math.min(total,start+span-1)),horizon=poNums(start,Math.min(total,start+14))
  const existing=nums.filter(n=>bps.has(n)).map(n=>({chapterNumber:n,protected:reason(n),bp:bps.get(n),detail:detail(n)}))
  const gaps=nums.filter(n=>!bps.has(n)&&!reason(n))
  const expand=operation==='expand'?existing.filter(x=>x.protected==='author'&&!x.detail&&x.bp.characters?.length).map(x=>x.chapterNumber):[]
  if(operation==='expand')poNeed(expand.length,'请选取有出场人物、未锁定且尚无分场的作者蓝图。 / Select an unlocked author blueprint with cast.')
  const fill=['audit','expand'].includes(operation)?[]:auto?gaps.filter(n=>settings.keep||operation==='ensure'&&(settings.fill||req.force)&&n===start):gaps
  if(operation==='audit'&&!existing.length)poNeed(false,'所选范围没有可审的蓝图。 / No blueprints to audit.')
  if(operation!=='audit'&&start<=latest)poNeed(false,'请从定稿之后开始规划。 / Start after the finalized chapters.')
  if(!auto&&['create','next'].includes(operation)&&!fill.length)poNeed(false,'这一段已有蓝图，可选智能续写或调整后续剧情。 / Range already planned.')
  if(operation==='adjust'&&!nums.some(n=>!reason(n)))poNeed(false,'所选章节均受保护。 / All selected chapters are protected.')
  const prior=book.all.filter(x=>x.chapterNumber<start)
  const previous=prior.slice(-12)
  const threads=Yo.list(db)
  const cast=pn.getAll(db).filter(x=>!x.retired).map(x=>({name:x.name,role:x.role,currentState:x.currentState,relationships:x.relationships,goals:x.motivation,abilities:x.abilities,arc:x.arc,notes:x.notes}))
  const rules=db.prepare('SELECT name,kind,content,severity,stages FROM project_rules WHERE enabled=1 ORDER BY id').all()
  const facts=oc.listFinalizedContinuityBefore(start,db).filter(x=>x.sourceStatus==='current')
  // Only cite facts from still-current finalizations. Reopening invalidates
  // the old evidence, even when a chapter number is reused.
  const finalIds=new Map(finals.map(x=>[x.n,x.id]))
  const archive=Object.entries(board.facts).filter(([n,x])=>finalIds.get(Number(n))===x.draftId&&
    !history.some(h=>h.chapterNumber===Number(n)&&h.hash!==x.hash))
  const liveFacts=new Map(archive.map(([n,x])=>[Number(n),x.hash]))
  const promises=board.promises.filter(p=>!p.proof||liveFacts.get(p.proof.chapterNumber)===p.proof.sourceHash)
  // Use the latest working version of each distinct chapter. Archived and
  // superseded endings can contradict the current manuscript.
  const working=new Map()
  for(const d of book.drafts){
    if(d.n<=latest||d.n>=start||!['draft','reviewed','revised'].includes(d.status))continue
    const prior=working.get(d.n)
    if(!prior||d.version>prior.version||d.version===prior.version&&d.id>prior.id)working.set(d.n,d)
  }
  const provisional=[...working.values()].slice(-2).reverse().map(d=>{
    const ending=db.prepare('SELECT substr(body,-1100) FROM contents WHERE id=?').pluck().get(d.content_id)
    poNeed(typeof ending==='string','前章工作稿内容缺失。 / Prior draft text unavailable.')
    return {chapterNumber:d.n,version:d.version,ending}
  })
  const factsFromText=history.map((x,i)=>({chapterNumber:x.chapterNumber,text:i===0?x.body:x.body.slice(-1300),notes:bps.get(x.chapterNumber)?.notes}))
  poNeed(!history.some(x=>x.expected&&(x.expected!==x.hash||x.publication!=='published')),'前章正文尚未发布或与定稿不符。 / Publication is pending or inconsistent.')
  const architecture=Object.fromEntries(['genre','writingLanguage','wordsPerChapter','globalGuidance','premise','coreOutline','worldSetting','worldbuilding','charactersArch','synopsis','protagonistProfile','goldenFinger','narrativePov','plotStructure','characterStates'].map(k=>[k,core[k]]))
  poNeed(architecture.premise||architecture.synopsis||architecture.coreOutline||settings.brief||history.length,'请先填写故事架构或本卷规划。 / Supply a premise or volume brief first.')
  const brief=typeof req.brief==='string'?req.brief.trim():''
  poNeed(brief.length<=4000)
  const state={latest,total,architecture,volumeBrief:settings.brief,request:brief,actualText:factsFromText,unfinalizedDrafts:provisional,cast,threads,rules,
    priorPlans:previous,upcoming:horizon.filter(n=>bps.has(n)).map(n=>({bp:bps.get(n),protected:reason(n)})),
    earlierFacts:archive.slice(-15).map(([,x])=>x.items),promises,continuity:facts.slice(-8).map(x=>x.facts),priorRoad:board.road}
  const input=poDigest([state,existing,nums,settings])
  const unresolved=board.pending?.issues?.some(x=>nums.includes(x.chapterNumber))
  const world=poDigest([total,architecture,cast,threads,rules,settings,history.map(x=>[x.id,x.hash]),state.continuity,provisional,req.model,req.reviewer])
  if(auto&&!fill.length&&!unresolved){
    if(!settings.audit&&!settings.refresh)return null
    const last=board.last
    if(last?.anchor===latest&&last.world===world&&(!settings.audit||last.audited)&&
      last.prior===poDigest(previous)&&nums.every(n=>!bps.has(n)||last.range.includes(n))&&
      last.frame===poFrame(book,horizon))return null
  }
  const audit=operation==='audit'||operation==='expand'||settings.audit||board.pending?.issues?.some(x=>nums.includes(x.chapterNumber))===true
  const activeNums=nums.filter(n=>bps.has(n)||fill.includes(n))
  if(!auto)poNeed(activeNums.length,'没有符合条件的未写章。 / No eligible chapters.')
  if(!activeNums.length)return null
  return {latest,total,nums:activeNums,horizon,history,previous,existing,fill,expand,operation,audit,settings,auto,world,input,state:poMaterial(state,nums,horizon),allPromises:promises,brief,
    model:req.model,reviewer:req.reviewer,language:core.writingLanguage||'zh-CN',token:poDigest([book.stamp,input,operation,req.model,req.reviewer,req.retry||''])}
}


function poCommit(book,ctx,result) {
  const {db,board}=book
  const {road,rows,written,report,blocked,proofs}=result
  const ids=[],changed=[]
  board.audits??={}
  const now=Date.now()
  board.pending=poPending(board)
  board.report={...report,at:now,anchor:book.latest,proofs,auto:ctx.auto,mode:ctx.operation}
  if(blocked.length){
    board.pending=poPending(board,blocked.map(x=>x.chapterNumber),{issues:blocked,at:now,anchor:book.latest,facts:report.facts})
    for(const issue of blocked)delete board.audits[issue.chapterNumber]
    poWrite(db,board)
    return {type:'blocked',blocked}
  }
  if(ctx.operation!=='audit'){
    // Never discard a known open thread because a model omitted it. Promises
    // are separate from author-confirmed thread records and never edit them.
    const promises=new Map(ctx.allPromises.map(x=>[x.name,x]))
    for(const p of road.promises){
      const prev=promises.get(p.name)
      if(prev?.proof&&(!p.proof||p.proof.chapterNumber<prev.proof.chapterNumber))continue
      promises.set(p.name,p)
    }
    board.promises=[...promises.values()]
    board.road={volume:road.volume,beats:road.beats,changes:road.changes,at:now}
    const facts=[...road.facts,...report.facts]
    for(const h of book.history){
      const items=facts.filter(x=>x.chapterNumber===h.chapterNumber)
      if(!items.length)continue
      const prev=board.facts[h.chapterNumber]
      const all=new Map([...(prev?.hash===h.hash?prev.items:[]),...items].map(x=>[x.quote,x]))
      board.facts[h.chapterNumber]={draftId:h.id,hash:h.hash,items:[...all.values()]}
    }
    for(const row of rows){
      const n=row.chapterNumber
      if(ctx.expand.includes(n)){
        const before=book.bps.get(n)
        poNeed(book.reason(n)==='author'&&!book.detail(n))
        board.meta[n]={owned:poDigest(before),detail:row.detail,locked:false,manual:true,proofs,at:now,reason:'按原蓝图补分场'}
        changed.push(n)
        continue
      }
      if(!written.has(n))continue
      poNeed(!book.reason(n)&&!book.written.has(n),'无法覆盖已写、手动修改或锁定的章节。 / Chapter protected.')
      const before=book.bps.get(n)
      const saved=G.commitRange({operationId:'po1-'+ctx.token+'-'+n,mode:'replace-range',startChapter:n,endChapter:n,
        blueprints:[{...row.bp,relationshipHints:row.relationshipHints,newCharacterCandidates:[]}]},undefined,db)
      const after=saved.snapshot[0]
      poNeed(after?.keyEvents===row.bp.keyEvents&&after?.title===row.bp.title)
      const bp=G.getRange(n,n,db)[0]
      ids.push(saved.characterSyncOperation.operationId)
      changed.push(n)
      board.meta[n]={owned:poDigest(bp),detail:row.detail,locked:false,at:now,proofs,
        reason:road.changes.find(x=>x.chapterNumber===n)?.reason||ctx.brief||'',previous:before?{bp:before,detail:book.detail(n)}:null}
      book.bps.set(n,bp)
    }
  }
  // An audit of another range cannot clear a previously blocked chapter.
  board.pending=poPending(board,ctx.audit?ctx.nums:[])
  board.sync=[...new Set([...(board.sync||[]),...ids])]
  for(const check of report.checks){
    const n=check.chapterNumber
    if(ctx.audit)board.audits[n]={check,hash:poDigest([book.bps.get(n),book.detail(n)]),anchor:book.latest,at:now,facts:report.facts}
    else if(changed.includes(n))delete board.audits[n]
  }
  board.last={anchor:book.latest,range:ctx.nums,frame:poFrame(book,ctx.horizon),world:ctx.world,prior:poDigest(ctx.previous),changed,at:now,audited:ctx.audit}
  poWrite(db,board)
  return {type:'done',changed,sync:board.sync,range:ctx.nums,audited:ctx.audit}
}

// Range requests stay proportional to the blueprints present in the project,
// including a typed range that extends far beyond the end of the book.
function poBatchRange(db,{start,count,compact}) {
  const end=start+count-1
  poNeed(Number.isSafeInteger(start)&&start>=1&&Number.isSafeInteger(count)&&count>=1&&
    count<=0xffffffff&&Number.isSafeInteger(end),'批量章节范围无效。 / Invalid batch range.')
  const board=poSnapshot(db,true).board
  const settings=board?.settings??poSettings()
  const total=db.prepare('SELECT total_chapters FROM project_core LIMIT 1').pluck().get()
  const rows=compact?undefined:G.getRange(start,end,db)
  const numbers=rows?rows.map(x=>x.chapterNumber):
    db.prepare('SELECT chapter_number FROM blueprints WHERE chapter_number BETWEEN ? AND ? ORDER BY chapter_number').pluck().all(start,end)
  let first=start,extra=total>0?Math.max(start,total+1):end+1
  for(const n of numbers){
    if(n===first)first++
    if(n===extra)extra++
  }
  const blocked=[...new Set((board?.pending?.issues||[]).map(x=>x.chapterNumber).filter(n=>n>=start&&n<=end))].sort((a,b)=>a-b)
  // Use the same visible draft view as getLatestByChapter. This is a
  // new-batch preview. Resuming uses its own saved draft receipts.
  const occupied=db.prepare('SELECT DISTINCT chapter_number FROM drafts WHERE chapter_number BETWEEN ? AND ? ORDER BY chapter_number LIMIT 5').pluck().all(start,end)
  return {start,count,total,occupied,blocked,missing:count-numbers.length,firstMissing:first<=end?first:null,
    firstOutside:extra<=end?extra:null,enabled:settings.enabled,canFill:settings.enabled&&(settings.fill||settings.keep),
    ...compact?{numbers}:{rows}}
}

async function poHost(opts,runs,owner,q) {
  opts.assertCurrent()
  const db=opts.database
  poNeed(q&&typeof q==='object')
  if(q.action==='earlierText')return pkPriorSlice(db,q)
  if(q.action==='bookSearch')return pkBookSlice(db,q)
  if(q.action==='batchRange')return poBatchRange(db,q)
  if(q.action==='settings')return poSnapshot(db,true).board?.settings??poSettings()
  if(q.action==='writing'){
    const board=poRead(db),m=board?.meta[q.chapter]
    const issue=board?.pending?.issues?.find(x=>x.chapterNumber===q.chapter)
    poNeed(!issue,'本章尚未通过章纲审核，请在动态章纲中处理并复审。 / Review blocked. '+(issue?.reason||''))
    if(!m?.detail)return null
    const b=G.getRange(q.chapter,q.chapter,db)[0]
    if(!b||m.owned!==poDigest(b)||b.keyEvents!==q.events)return null
    return m.detail
  }
  if(q.action==='synced'){
    return db.transaction(()=>{
      const board=poRead(db)
      if(board){board.sync=(board.sync||[]).filter(id=>!q.ids.includes(id));poWrite(db,board)}
      return true
    }).immediate()
  }
  const snapshot=['view','chapter'].includes(q.action)?poSnapshot(db):null
  const book=snapshot?.book??poBook(db)
  const n=q.chapter
  if(q.action==='view')return snapshot.view??=poView(book)
  if(q.action==='chapter'){
    const meta=book.board.meta[n]||{}
    const review=book.board.audits?.[n]
    const current=review?.hash===poDigest([book.bps.get(n),book.detail(n)])
    const open=poPending(book.board)
    const pending=open?.issues.filter(x=>x.chapterNumber===n)
    const group=open?.groups.find(x=>x.chapters.includes(n))
    return {stamp:book.stamp,bp:book.bps.get(n),detail:book.detail(n),reason:book.reason(n),locked:!!meta.locked,
      change:meta.reason,previous:meta.owned===poDigest(book.bps.get(n)??null)?meta.previous:null,audit:pending?.length?{issues:pending,passed:[]}:current?review.check:null,auditFacts:group?group.facts:current?review.facts:[],auditAnchor:group?group.anchor:review?.anchor,auditLegacy:!!group?.legacy,auditHistorical:poHistorical(book,group||review),facts:book.board.facts[n]}
  }
  const stale='剧情、蓝图或作者设置已变化。请刷新后重试，旧结果未写入。 / Source changed. Refresh the plan.'
  if(['lock','configure','edit','restore'].includes(q.action))return db.transaction(()=>{
    const current=poBook(db)
    poNeed(q.stamp===current.stamp,stale)
    const {board}=current
    if(q.action==='configure')board.settings=poSettings(q.settings)
    else{
      const bp=current.bps.get(n)
      poNeed(bp&&Number.isSafeInteger(n)&&!current.written.has(n),'已有正文，无法改动章纲。')
      const meta=board.meta[n]??={}
      if(q.action==='lock')meta.locked=!!q.locked
      else{
        poNeed(!meta.locked,'请先解除锁定。')
        const snapshot={bp,detail:current.detail(n)}
        if(q.action==='restore'){
          poNeed(meta.previous?.bp?.chapterNumber===n&&meta.owned===poDigest(bp),'原蓝图不可恢复，或当前章已手改。')
          const old=meta.previous
          G.upsert(old.bp,db)
          meta.detail=old.detail
          meta.owned=poDigest(G.getRange(n,n,db)[0])
          meta.previous=snapshot
        }else{
          poNeed(snapshot.detail,'蓝图已经变化，请重新打开详纲。 / Blueprint changed. Reopen details.')
          const detail=poDetail(q.detail,bp)
          if(poDigest(snapshot.detail)!==poDigest(detail))meta.previous=snapshot
          meta.detail=detail
          meta.owned=poDigest(bp)
        }
        meta.locked=true
        meta.manual=true
        meta.reason=q.action==='restore'?'恢复前一版':'作者编辑'
      }
    }
    poWrite(db,board)
    return poView(poBook(db))
  }).immediate()
  poNeed(q.action==='step')
  if(q.stamp)poNeed(q.stamp===book.stamp,stale)
  if(book.board.sync?.length){
    poNeed(!q.token,stale)
    return {type:'sync',sync:book.board.sync}
  }
  const ctx=poContext(book,q)
  poNeed(!q.token||q.token===ctx?.token,stale)
  if(!ctx)return {type:'done',changed:[],sync:[]}
  try{
    const result=await poGenerate(owner,opts,runs,book,ctx)
    opts.assertCurrent()
    return db.transaction(()=>{
      const fresh=poBook(db)
      poNeed(fresh.stamp===book.stamp&&poContext(fresh,q)?.token===ctx.token,stale)
      return poCommit(fresh,ctx,result)
    }).immediate()
  }catch(error){
    if(error?.poRequest)return {type:'request',token:ctx.token,...error.poRequest}
    throw error
  }
}

export function patchOutlineHost(input) {
  const {edit,result}=pagekinEditor(input)
  const helpers=[...outlinePolicy,...outlineModel,'const poSnapshots=new WeakMap()',poKey,poRead,poWrite,poSnapshot,poBook,poPending,poHistorical,poView,poFrame,poContext,poCommit,poBatchRange,pkReadLines,pkPriorRanges,pkPriorSlice,pkBookHit,pkBookSlice,poHost,poGuardWrite,poRemovePlan,poMaterial]
  edit('function fb(e) {',helpers.join('\n')+'\nfunction fb(e) {')
  edit('begin: (e) => me(e),\n\t\tbindMaterialDecision:',
    'outline(q){return poHost(e,n,this,q)},begin: (e) => me(e),\n\t\tbindMaterialDecision:')
  edit('i("generation:begin", 1, (e, t) => {','i("generation:begin", 1, (e, t) => { if(t.pagekinOutline)return e.outline(t.pagekinOutline).catch(x=>{if(x?.poSafe)return {poError:x.message};throw x});')
  edit('let y = structuredClone(t.task);','let y = structuredClone(t.task);if(v.binding.sourceManifest.operation.startsWith("pagekin-outline-")&&(v.binding.sourceManifest.operation!==y.purpose||v.binding.sourceManifest.authorInputs?.[0]?.text!==poDigest(y)))throw Error("OUTLINE_PROMPT_CHANGED");')
  edit('return z(v(), n), G.upsert(t), {','return z(v(), n), poGuardWrite(f(),"save",[t]), G.upsert(t), {')
  edit('return z(v(), n), G.upsertMany(t), {','return z(v(), n), poGuardWrite(f(),"save",t), G.upsertMany(t), {')
  edit('if (z(v(), n), t.authorRecovery) {','if (z(v(), n), f()&&poRead(f())&&!G.getCommittedRangeOperation(t.operationId)&&poGuardWrite(f(),"range",t), t.authorRecovery) {')
  edit('return z(v(), n), G.delete(t), {','return z(v(), n), f().transaction(()=>{poGuardWrite(f(),"delete",t);G.delete(t);poRemovePlan(f(),t)}).immediate(), {')
  edit('return z(v(), t), G.clearAll(), {','return z(v(), t), f().transaction(()=>{poGuardWrite(f(),"clear");G.clearAll();poRemovePlan(f())}).immediate(), {')
  edit('n.prepare("DELETE FROM contents").run(), n.prepare("DELETE FROM summary_snapshots_all")',
    'n.prepare("DELETE FROM contents WHERE id>=0 OR body NOT GLOB \'pagekin:outline:v1:*\'").run(), n.prepare("DELETE FROM summary_snapshots_all")')
  edit('e.blueprints && (X_(n), a.push("blueprints"))','e.blueprints && (poGuardWrite(n,"clear"),X_(n),poRemovePlan(n),a.push("blueprints"))')
  return result()
}

// Legacy blueprint operations still go through their original repositories.
// Protect locks on explicit edits. A model may never regenerate a protected
// blueprint just because a legacy full-range command also covers it.
function poGuardWrite(db,mode,input){
  if(!db)return
  const board=poRead(db)
  if(!board)return
  const rows=mode==='save'?input:mode==='range'?input.blueprints:[]
  const updates=new Map((rows||[]).map(x=>[x.chapterNumber,x]))
  const changed=(b,x)=>!x||['title','role','purpose','keyEvents','characters','suspenseHook','userGuidance'].some(k=>JSON.stringify(b[k]??'')!==JSON.stringify(x[k]??''))
  const written=mode==='range'?new Set(db.prepare('SELECT DISTINCT chapter_number n FROM drafts').all().map(x=>x.n)):new Set()
  for(const b of G.getAll(db)){
    const n=b.chapterNumber
    if(mode==='delete'&&n!==input||mode==='save'&&!updates.has(n))continue
    if(mode==='range'&&input.mode!=='full'&&(n<input.startChapter||n>input.endChapter))continue
    const meta=board.meta[n]
    if(mode==='save'&&!changed(b,updates.get(n)))continue
    if(meta?.locked||mode==='range'&&(board.settings.enabled||meta?.owned||board.road)&&poProtected(b,meta,written.has(n)))
      throw Error('第 '+n+' 章受保护，请先在动态章纲核对锁定或改为只补空缺。 / Protected chapter '+n)
  }
}
function poRemovePlan(db,n){
  const board=poRead(db)
  if(!board)return
  if(n==null){
    board.meta={}
    board.sync=[]
    board.road=null
    board.promises=board.promises.filter(x=>x.proof)
    board.pending=null
    board.audits={}
  }else{
    delete board.meta[n]
    if(board.audits)delete board.audits[n]
    board.pending=poPending(board,[n])
  }
  board.report=null
  board.last=null
  poWrite(db,board)
}

// Trim repetitive background first. Retain the finalized text, the book's
// explicit rules and guidance, and the states of all nearby participants.
function poMaterial(state,near,horizon){
  const compact=(str,max)=>typeof str==='string'&&str.length>max?str.slice(0,Math.floor(max*.55))+' […] '+str.slice(-Math.floor(max*.45)):str
  const material={...state}
  const names=new Set([...state.priorPlans.slice(-3),...state.upcoming.map(x=>x.bp)].flatMap(x=>x.characters||[]))
  const signal=[state.volumeBrief,state.request,...state.actualText.map(x=>x.text),...state.threads.filter(x=>x.overdue||x.targetStartChapter<=horizon.at(-1)).map(x=>x.authorIntent)].join('\n')
  const main=x=>names.has(x.name)||signal.includes(x.name)||['protagonist','main','主角'].includes(x.role)
  const cast=state.cast.map(x=>({...x,currentState:x.currentState?Object.fromEntries(Object.entries(x.currentState).filter(([k])=>k!=='provenance')):undefined}))
  const compactBp=bp=>({chapterNumber:bp.chapterNumber,title:bp.title,characters:bp.characters,keyEvents:compact(bp.keyEvents,370),suspenseHook:compact(bp.suspenseHook,150),userGuidance:bp.userGuidance})
  material.cast=[...cast.filter(main),...cast.filter(x=>!main(x)).slice(0,10)]
  material.otherNames=cast.filter(x=>!main(x)).slice(10,130).map(x=>x.name)
  material.architecture=Object.fromEntries(Object.entries(state.architecture).map(([k,v])=>[k,k==='globalGuidance'?v:compact(v,['charactersArch','characterStates'].includes(k)?1000:1800)]))
  material.priorPlans=state.priorPlans.map((x,i)=>i<state.priorPlans.length-2?compactBp(x):x)
  material.upcoming=state.upcoming.map(x=>({...x,bp:near.includes(x.bp.chapterNumber)?x.bp:compactBp(x.bp)}))
  material.threads=state.threads.filter(x=>!['resolved','abandoned'].includes(x.status)||x.events?.at(-1)?.chapterNumber>=state.latest-2).map(x=>({
    title:x.title,status:x.status,start:x.targetStartChapter,due:x.targetEndChapter,intent:x.authorIntent,overdue:x.overdue,
    tasks:x.assignments?.filter(y=>horizon.includes(y.chapterNumber)),events:x.events?.slice(-2).map(y=>({chapter:y.chapterNumber,type:y.type,evidence:y.evidence}))
  }))
  material.promises=state.promises.filter(x=>x.status!=='paid'||x.proof?.chapterNumber>=state.latest-2)
  material.earlierFacts=state.earlierFacts.flat().slice(-40).map(x=>({chapterNumber:x.chapterNumber,change:x.change,quote:x.quote}))
  if(JSON.stringify(material).length>29000){
    material.cast=material.cast.map(x=>({...x,notes:compact(x.notes,120),arc:compact(x.arc,140),relationships:compact(x.relationships,230)}))
    material.priorPlans=material.priorPlans.slice(-6)
    material.continuity=material.continuity.slice(-4)
    material.earlierFacts=material.earlierFacts.slice(-22)
    material.architecture=Object.fromEntries(Object.entries(material.architecture).map(([k,v])=>[k,k==='globalGuidance'?v:compact(v,950)]))
  }
  return material
}
