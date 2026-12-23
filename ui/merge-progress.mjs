import {pagekinEditor} from './finalization-main.mjs'
import {recoveryRenderer} from './merge-recovery.mjs'

// Native content rows have positive IDs. This separate range ends before
// the outline pool starts. Never replace a row with a different marker.
function pkProgressKey(id){
  if(!Number.isSafeInteger(id)||id<=0||id>=2**48)throw Error('INVALID_REVISION')
  return -(2**48+id)
}

function pkProgressValid(value,plan){
  const dict=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
  const index=k=>/^(0|[1-9]\d{0,7})$/u.test(k)
  if(!dict(value)||!dict(value.segTexts))return false
  const picks=items=>dict(items)&&Object.entries(items).every(([k,choice])=>{
    if(!index(k)||!['original','revised','edit'].includes(choice))return false
    if(!plan)return true
    const hunk=plan.hunks[k]
    return !!hunk&&(choice!=='edit'||Object.hasOwn(value.segTexts,hunk.segment))
  })
  return picks(value.picks)&&(value.beforeAll==null||picks(value.beforeAll))&&
    Object.entries(value.segTexts).every(([k,text])=>index(k)&&typeof text==='string'&&(!plan||!!plan.segments[k]?.hunk))
}

function pkProgressEmpty(value){
  return value.beforeAll==null&&!Object.keys(value.picks).length&&!Object.keys(value.segTexts).length
}

function pkProgressSource(rev,project){
  const s=rev.sourceDraft
  return poDigest([1,project,rev.id,rev.baseDraftId,rev.revisionIndex,rev.contentId,s?.id,
    s?.chapterNumber,s?.version,s?.status,s?.content,rev.content])
}

function pkProgressRead(db,id){
  const row=db.prepare('SELECT body FROM contents WHERE id=?').get(pkProgressKey(id))
  if(!row)return null
  const head='pagekin:merge:v1:'+id+'\n',body=row.body
  if(!body.startsWith(head)||body[head.length+64]!=='\n')throw Error('MERGE_PROGRESS_COLLISION')
  const tag=body.slice(head.length,head.length+64),json=body.slice(head.length+65)
  if(F(head+json)!==tag)throw Error('MERGE_PROGRESS_DAMAGED')
  const {source,value}=JSON.parse(json)
  if(typeof source!=='string'||!pkProgressValid(value))throw Error('MERGE_PROGRESS_INVALID')
  return {source,tag,value}
}

function pkProgressDelete(db,id){
  if(!db.inTransaction)throw Error('MERGE_TRANSACTION_REQUIRED')
  const key=pkProgressKey(id),head='pagekin:merge:v1:'+id+'\n'
  db.prepare('DELETE FROM contents WHERE id=? AND substr(body,1,?)=?').run(key,head.length,head)
}

function pkProgressHost(db,project,q){
  if(!project||q.project!==project)throw Error('PROJECT_SESSION_CHANGED')
  const id=q.id,key=pkProgressKey(id)
  const use=()=>{
    const revision=Y2.getFull(id,db)
    if(!revision||revision.status!=='pending')return {problem:'closed'}
    const source=pkProgressSource(revision,project)
    const saved=pkProgressRead(db,id)
    if(saved&&saved.source!==source)return {problem:'changed',revision}
    const tag=saved?.tag??null
    if(q.op==='open')return {revision,source,tag,value:saved&&!pkProgressEmpty(saved.value)?saved.value:undefined}
    if(q.op!=='save'||!pkProgressValid(q.value))throw Error('INVALID_MERGE_PROGRESS')
    if(q.source!==source)return {problem:'changed'}
    const s=revision.sourceDraft
    const draft=db.prepare('SELECT d.chapter_number,d.version,d.status,c.body FROM drafts d JOIN contents c ON d.content_id=c.id WHERE d.id=?').get(revision.baseDraftId)
    if(!s||!draft||draft.chapter_number!==s.chapterNumber||draft.version!==s.version||
       draft.status!==s.status||draft.body!==s.content)return {problem:'changed'}
    if(pkProgressEmpty(q.value)){
      if(q.tag!==tag)return {problem:'conflict',remote:{tag,value:saved?.value}}
      if(saved)pkProgressDelete(db,id)
      return {tag:null}
    }
    const head='pagekin:merge:v1:'+id+'\n'
    const json=JSON.stringify({source,value:{picks:q.value.picks,segTexts:q.value.segTexts,beforeAll:q.value.beforeAll??null}})
    if(Buffer.byteLength(json)>4194304)return {problem:'size'}
    const next=F(head+json)
    if(next===tag)return {tag}
    if(q.tag!==tag)return {problem:'conflict',remote:{tag,value:saved?.value}}
    const content=head+next+'\n'+json
    if(saved)db.prepare('UPDATE contents SET body=? WHERE id=?').run(content,key)
    else db.prepare('INSERT INTO contents(body,id) VALUES(?,?)').run(content,key)
    return {tag:next}
  }
  const transaction=db.transaction(use)
  return q.op==='open'?transaction():transaction.immediate()
}

function pkCheckProgress(db,id,project,guard){
  const saved=pkProgressRead(db,id)
  if(!guard){
    // Releases before the directory filter also persisted the initial blank state.
    if(saved&&!pkProgressEmpty(saved.value))throw Error('这份修订有作者暂存的合并进度，请先核对。 / A merge in progress needs review.')
    return
  }
  if(guard.tag!==(saved?.tag??null)||guard.source!==pkProgressSource(Y2.getFull(id,db),project)||
    saved&&saved.source!==guard.source)
    throw Error('合并进度已变化，请重新打开核对。 / Merge progress changed. Reopen the revision.')
}

export function addProgressHost(items){
  const path='dist-electron/main.js'
  const {edit,result}=pagekinEditor(items.get(path).toString())
  const insert=(anchor,before)=>edit(anchor,before+'\n'+anchor)
  insert('var Y2 = class {',[pkProgressKey,pkProgressValid,pkProgressEmpty,pkProgressSource,pkProgressRead,
    pkProgressDelete,pkProgressHost,pkCheckProgress].join('\n'))
  insert("if(q.action==='earlierText')return pkPriorSlice(db,q)",
    "if(q.action==='mergeProgress')return pkProgressHost(db,opts.projectId,q)")
  insert('if (e.pagekinBatch === true) pkBeforeAutoMerge(r.body,e.mergedContent);',
    'pkCheckProgress(t,e.revisionId,n,e.pagekinBatch===true?null:e.pkProgress);')
  insert('let a = K2(e, t, n);\n\t\t\treturn {','pkProgressDelete(t,e.revisionId);')
  insert('G2(t) && q1.reconcileDiscardedRevisions([e], t);','pkProgressDelete(t,e);')
  insert('if (G2(n) && n.prepare("SELECT 1 FROM review_cycles WHERE revision_id=?").get(e)) throw Error("REVISION_MERGE_REQUIRED");',
    'pkCheckProgress(n,e);')
  const replace='static replacePending(e, t = f()) {'
  const code=result(),at=code.indexOf(replace),end=code.indexOf('x1(t, e.baseDraftId, e.expectedSource);',at)
  if(at<0||end<=at||end-at>600)throw Error('Unexpected revision replacement')
  const begin=code.slice(at,end)
  edit(begin,begin+'for(const row of t.prepare("SELECT id FROM revisions WHERE base_draft_id=? AND status=\'pending\'").all(e.baseDraftId))pkCheckProgress(t,row.id);\n')
  items.set(path,Buffer.from(result()))
}

// Coalesce typing, serialize IPC writes and keep the newest unsaved value
// if a preceding write finishes late. The slot outlives a chapter tab.
function pkMergeSlot(session,id,record){
  const key=p$(session.projectId,id),watchers=new Set()
  const draftId=record.revision.baseDraftId
  let timer=null,running=null,cancelled=false,pending=null,lastNotice=''
  let status=record.value?'restored':''
  const signal=next=>{
    status=next
    pkProgressEpoch++
    for(const listener of watchers)listener()
    for(const listener of pkProgressWatchers)listener()
  }
  const write=async(value,tag)=>poCall(session,{action:'mergeProgress',op:'save',id,project:session.projectId,
    source:slot.source,tag,value})
  const refreshFacts=()=>{
    if(draftId&&z(session,Q8()))void pK([{id:draftId}],session).catch(()=>{})
  }
  const accept=(saved,value)=>{
    if(cancelled)return false
    if(!z(session,Q8())||saved?.problem||!(saved?.tag||(saved?.tag===null&&pkProgressEmpty(value)))){
      if(['closed','changed','conflict'].includes(saved?.problem)){
        const notice=saved.problem+'|'+(saved.remote?.tag??'')
        if(notice!==lastNotice)refreshFacts()
        lastNotice=notice
      }
      slot.problem=saved?.remote
      signal(saved?.problem||'failed')
      return false
    }
    const refresh=!!lastNotice||!!saved.tag!==!!slot.committed
    lastNotice=''
    slot.committed=saved.tag?value:undefined
    slot.tag=saved.tag
    slot.problem=null
    if(refresh)refreshFacts()
    return true
  }
  const drain=async()=>{
    while(pending&&!cancelled){
      const value=pending
      signal('saving')
      try{
        if(!accept(await write(value,slot.tag),value))return false
        if(pending===value)pending=null
      }catch{
        if(!cancelled)signal('failed')
        return false
      }
    }
    if(cancelled)return false
    if(pkMergeJobs.get(key)===slot)pkMergeJobs.delete(key)
    signal(slot.tag?'saved':'')
    return true
  }
  const flush=()=>{
    clearTimeout(timer)
    if(cancelled)return Promise.resolve(false)
    if(running)return running
    if(!pending)return Promise.resolve(true)
    running=drain().finally(()=>{running=null})
    return running
  }
  const slot={
    session,revisionId:id,draftId,source:record.source,tag:record.tag,value:record.value,committed:record.value,
    revisionIndex:record.revision.revisionIndex,original:record.revision.sourceDraft?.content,revised:record.revision.content,
    chapter:record.revision.sourceDraft?.chapterNumber,
    current:value=>!cancelled&&z(session,Q8())&&pkMergeJobs.get(key)===slot&&pending===value,
    abandon:value=>{
      if(!slot.current(value)||running||status==='saving')return false
      slot.dismiss?.()
      m$(key)
      return true
    },
    watch:fn=>{watchers.add(fn);return ()=>watchers.delete(fn)},
    status:()=>status,
    queue:choices=>{
      if(cancelled||!z(session,Q8()))return
      slot.value=pending={picks:choices.picks,segTexts:choices.segTexts,beforeAll:choices.beforeAll??null}
      pkMergeJobs.set(key,slot)
      clearTimeout(timer)
      signal('saving')
      timer=setTimeout(flush,380)
    },
    flush,
    reconcile:(remote,mine,value)=>{
      if(cancelled||running||!z(session,Q8())||pending!==mine||slot.problem!==remote)return Promise.resolve(false)
      clearTimeout(timer)
      signal('saving')
      running=write(value,remote.tag).then(saved=>{
        if(!accept(saved,value))return false
        pending=null
        slot.value=value
        if(pkMergeJobs.get(key)===slot)pkMergeJobs.delete(key)
        m$(key)
        signal(slot.tag?'saved':'')
        return true
      }).catch(()=>{if(!cancelled)signal('failed');return false}).finally(()=>{running=null})
      return running
    },
    discard:()=>{
      cancelled=true
      clearTimeout(timer)
      if(pkMergeJobs.get(key)===slot)pkMergeJobs.delete(key)
      pkProgressEpoch++
      for(const listener of pkProgressWatchers)listener()
    }
  }
  return slot
}

async function pkReadProgress(session,id,path){
  const key=p$(session.projectId,id)
  const job=pkMergeJobs.get(key)
  if(job&&z(job.session,session))await job.flush()
  if(!z(session,Q8()))return null
  let result
  try{result=await poCall(session,{action:'mergeProgress',op:'open',id,project:session.projectId})}catch{}
  if(!z(session,Q8())||result?.problem==='closed')return null
  const rev=result?.revision??await H.invokeWithProjectSession(session,'db:revision-get-full',id,path)
  if(!rev||!z(session,Q8()))return null
  if(!result?.source||result.problem||rev.id!==id||rev.status!=='pending'||
    result.value&&!pkProgressValid(result.value,pkRevisionPlan(rev.sourceDraft?.content??'',rev.content))){
    return {...rev,progressError:true}
  }
  const latest=pkMergeJobs.get(key)
  if(latest&&z(latest.session,session)){
    if(latest.source!==result.source)return {...rev,progressError:true}
    return {...rev,progress:latest}
  }
  return {...rev,progress:pkMergeSlot(session,id,result)}
}

async function pkFlushMerges(){
  const session=Q8(),jobs=[...pkMergeJobs.values()].filter(slot=>z(session,slot.session))
  const results=await Promise.all(jobs.map(slot=>slot.flush()))
  return z(session,Q8())&&results.every(Boolean)&&![...pkMergeJobs.values()].some(slot=>z(session,slot.session))
}

function pkProgressMessage(){
  return P.getState().text('修稿合并进度未能暂存。请返回核对，或在顶栏点「取回手稿」。','Could not save merge progress. Check the revision or choose Recover edits in the top bar.')
}

function pkWatchProgress(fn){
  pkProgressWatchers.add(fn)
  return ()=>pkProgressWatchers.delete(fn)
}

// A pending write can exist before the directory knows about any saved
// version. Look it up by lease, base draft and revision, not chapter alone.
function pkPreferredRevision(items,ids,saved){
  if(!items.length||!ids?.length)return
  const session=Q8(),byId=new Map(items.map(row=>[row.id,row]))
  let saving
  if(session)for(const slot of pkMergeJobs.values()){
    const row=byId.get(slot.revisionId)
    if(!row||slot.draftId!==row.baseDraftId||!ids.includes(row.id)||!z(session,slot.session))continue
    if(slot.status()!=='saving')return row
    saving??=row
  }
  const preferred=ids.findLast(id=>byId.has(id)&&saved?.includes(id))
  return saving??byId.get(preferred??ids.findLast(id=>byId.has(id)))
}

function pkPendingProgress(){
  const session=Q8()
  let saving=false
  if(session)for(const slot of pkMergeJobs.values()){
    if(!z(session,slot.session))continue
    if(slot.status()!=='saving')return slot
    saving=true
  }
  return saving?'saving':null
}

function PkProgressIndicator({path,dirty}){
  const h=W.createElement,t=P(s=>s.text)
  const [view,open]=W.useState(null),anchor=W.useRef(null)
  W.useSyncExternalStore(pkWatchProgress,view?()=>pkProgressEpoch:pkPendingProgress)
  const pending=pkPendingProgress(),slot=pending&&pending!=='saving'?pending:null
  const rows=view?[...pkMergeJobs.values()].filter(row=>z(row.session,Q8())):[]
  const current=rows.includes(view)?view:null
  W.useEffect(()=>{if(view&&!current)open(null)},[view,current])
  const close=()=>{open(null);anchor.current?.focus({preventScroll:true})}
  const normal=dirty?h(PkDirtyMenu,{path}):null
  if(!pending)return normal||h('span',{className:'stage-saved',role:'status'},
    h(ue,{size:13,'aria-hidden':true}),t('已保存','Saved'))
  if(!slot&&!current)return normal||h('span',{className:'stage-saved pr-saving',role:'status'},t('合并暂存中','Saving choices'))
  const active=slot??current,chapter=active.chapter
  const recover=t('取回手稿','Recover edits')
  const unavailable=()=>['closed','changed','size'].includes(active.status())||!chapter
  const title=unavailable()?recover:t('返回待合并章节，核对未暂存的修改','Return to the chapter and review unsaved choices')
  const label=chapter>0?t('第 '+chapter+' 章未暂存','Ch. '+chapter+' unsaved'):t('合并未暂存','Unsaved merge')
  const visit=()=>{
    if(active!==pkPendingProgress())return
    if(unavailable()){open(active);return}
    open(null)
    pkFlushBodies()
    void ix(chapter,()=>pkPendingProgress()===active)
  }
  return h(W.Fragment,null,normal,
    h('div',{className:'pr-unsaved'},
      h('button',{type:'button',className:'pr-pending',title,onClick:visit,disabled:!slot},h('span',{role:'status'},label)),
      h('button',{type:'button',className:'pr-recover',ref:anchor,'aria-label':recover,'aria-expanded':!!current,
        onClick:()=>current?close():open(active)},recover)),
    current&&h(PkRecovery,{key:current.revisionId,slot:current,rows,select:open,close,t}))
}

function PkProgressStatus({slot,t,busy,inspect}){
  const h=W.createElement,status=W.useSyncExternalStore(slot.watch,slot.status)
  const [target,ask]=W.useState(null)
  const confirm=target&&target===slot.value
  if(!status)return null
  if(['saving','saved','restored'].includes(status)){
    const label=status==='saving'?t('正在暂存合并进度…','Saving choices…'):status==='restored'?
      t('已恢复合并进度','Choices restored'):t('合并进度已暂存','Choices saved')
    return h('span',{className:'pr-progress','data-state':status,role:'status'},label)
  }
  const text=status==='conflict'?t('另一个窗口已更新合并进度。未覆盖对方的选择。','Another window changed this merge. Your edits were kept here.'):
    status==='size'?t('合并进度超过 4 MiB，无法暂存。','Choices exceed 4 MiB and could not be saved.'):
    status==='changed'||status==='closed'?t('原稿或修订已变化，无法暂存。','The source or revision changed. Choices were not saved.'):
    t('合并进度未能暂存。','Could not save merge progress.')
  const button=(label,fn)=>h(V,{variant:'text',disabled:busy,onClick:fn},label)
  return h('div',{className:'pr-failure pr-save-error'},
    h('span',{role:'alert'},confirm?t('放弃这份未存的选择和手写内容？正文和书库记录不受影响。','Discard local choices and edits? The chapter and saved data stay unchanged.'):text),
    confirm?button(t('取消','Cancel'),()=>ask(false)):status==='conflict'&&slot.problem&&inspect?
      button(t('核对进度','Compare choices'),()=>inspect(slot.problem)):button(t('重试暂存','Retry'),()=>{ask(false);void slot.flush()}),
    confirm?button(t('确认放弃并返回','Discard and return'),()=>{if(!slot.abandon(target))ask(null)}):
      button(t('放弃未存进度','Discard unsaved edits'),()=>ask(slot.value)))
}

// Keep each hunk's choice and its cached manual text together. A change
// made on just one side is safe to carry over. Concurrent edits to the
// same hunk always need an explicit decision, including unselected edits.
function pkProgressDiff(plan,base,mine,theirs){
  const row=(state,h)=>({pick:state?.picks[h.index]??'original',text:state?.segTexts[h.segment]})
  const same=(a,b)=>a.pick===b.pick&&a.text===b.text
  return plan.hunks.map(h=>{
    const prior=row(base,h),left=row(mine,h),right=row(theirs,h)
    const both=same(left,right)
    const choose=both||same(right,prior)?'left':same(left,prior)?'right':null
    return {h,left,right,both,choose}
  })
}

function pkProgressResolve(rows,choices){
  const result={picks:{},segTexts:{},beforeAll:null}
  for(const row of rows){
    const side=row.choose??choices[row.h.index]
    if(side!=='left'&&side!=='right')return null
    const part=row[side]
    result.picks[row.h.index]=part.pick
    if(part.text!==undefined)result.segTexts[row.h.segment]=part.text
  }
  return result
}

function PkProgressCompare({work,slot,remote,t,back}){
  const h=W.createElement
  const [choices,set]=W.useState({}),[busy,lock]=W.useState(false)
  const mine=W.useRef(slot.value).current,held=W.useRef(false)
  const rows=W.useMemo(()=>pkProgressDiff(work,slot.committed,mine,remote.value),[work.hunks,mine,remote])
  const count=rows.filter(row=>!row.choose&&!choices[row.h.index]).length
  const apply=async()=>{
    const value=pkProgressResolve(rows,choices)
    if(!value||held.current)return
    held.current=true;lock(true)
    try{await slot.reconcile(remote,mine,value);back()}
    finally{held.current=false;lock(false)}
  }
  const option=(row,side)=>{
    const {pick,text}=row[side],i=row.h.index
    const label=side==='left'?t('当前窗口','This window'):t('书库暂存','Saved choices')
    const kind=pick==='original'?t('原稿','Original'):pick==='revised'?t('修稿','Revision'):t('手动编辑','Manual edit')
    const body=pick==='edit'?text:(pick==='original'?row.h.originalLines:row.h.modifiedLines).join('\n')
    const select=()=>set(old=>({...old,[i]:side}))
    const selected=(row.choose??choices[i])===side
    return h('div',{className:'stage-ch-hunk-col','data-chosen':selected,key:side},
      h('small',null,label,' · ',kind),
      h('div',null,body||t('此处留空','Empty')),
      pick!=='edit'&&text!==undefined&&h('div',{className:'pr-edit-note'},t('未采用的手写内容','Unused manual text'),' · ',text||t('留空','Empty')),
      !row.choose&&h('button',{type:'button',className:'pr-side','aria-pressed':selected,disabled:busy,onClick:select},
        selected?t('已选用','Selected'):t('选用这版','Use this version')))
  }
  return h('section',{className:'pr-reconcile','aria-label':t('核对合并进度','Compare merge progress')},
    h('div',{className:'stage-ch-actions stage-ch-actions-sticky'},
      h(V,{variant:'secondary',disabled:busy,onClick:back},t('返回对照','Back to comparison')),
      h(V,{variant:'primary',disabled:busy||!!count,onClick:apply},busy?t('暂存中…','Saving…'):t('合并并暂存选择','Save combined choices')),
      h('span',{className:'stage-ch-hint',role:'status'},count?t('还有 '+count+' 处待选择',count+' unresolved'):t('已核对全部改动','All changes reviewed'))),
    h('p',{className:'pr-edit-note'},t('只改一边的部分会一并保留。同一处有分歧时请选择一版。暂存后正文不变。','Changes on one side are kept. Choose between competing edits. The chapter stays unchanged.')),
    h('div',{className:'stage-ch-hunks'},rows.filter(row=>!row.both).map(row=>
      h('section',{key:row.h.index,className:'stage-ch-hunk','data-resolution':row.choose||'manual'},
        h('div',{className:'stage-ch-hunk-head'},h('b',null,t('改动 '+(row.h.index+1),'Change '+(row.h.index+1))),
          h('span',{className:'pr-edit-note'},row.choose?t('仅一边修改，保留此版','Changed on one side'):t('两边都改过','Both changed'))),
        row.choose?option(row,row.choose):h('div',{className:'stage-ch-hunk-cols'},option(row,'left'),option(row,'right'))))),
    rows.every(row=>row.both)&&h('p',null,t('两边的选择和手写内容一致。','Both versions match.')))
}

export function addProgressRenderer(edit){
  const funcs=[pkProgressValid,pkProgressEmpty,pkMergeSlot,pkReadProgress,pkFlushMerges,pkProgressMessage,PkProgressStatus,
    pkProgressDiff,pkProgressResolve,PkProgressCompare,pkWatchProgress,pkPreferredRevision,pkPendingProgress,PkProgressIndicator,...recoveryRenderer]
  const header='function pkMergeLines(body){'
  edit(header,'const pkMergeJobs=new Map(),pkProgressWatchers=new Set();let pkProgressEpoch=0;\n'+funcs.join('\n')+'\n'+header)
  edit('l?G.jsx(PkDirtyMenu,{path:c}):G.jsxs("span",{className:"stage-saved",role:"status",children:[G.jsx(ue,{size:13,"aria-hidden":true}),o("已保存","Saved")]})',
    'G.jsx(PkProgressIndicator,{path:c,dirty:l})')
  edit('pkPlaces.clear();pkUndo.clear();pkSaveIssues.clear()',
    'pkPlaces.clear();pkUndo.clear();pkSaveIssues.clear();for(const job of pkMergeJobs.values())job.discard();X8.setState({mergeChoices:{}})')
  edit('function m$(e){X8.setState(', 'function m$(e){pkMergeJobs.get(e)?.discard();X8.setState(')
  edit('H.invokeWithProjectSession(s,`db:revision-get-full`,a.id,r)','pkReadProgress(s,a.id,r)')
  edit('choicesKey:p$(s.projectId,a.id),targetSnapshot:l,staleReason:_',
    'choicesKey:p$(s.projectId,a.id),progress:m.progress,targetSnapshot:l,staleReason:_||(m.progressError?d("暂存进度无法核对，请重新打开。","Cannot verify merge progress. Reopen the comparison."):null)')
  edit('completeMerge:async(n,pkReport)=>','completeMerge:async(n,pkReport,pkProgress)=>')
  edit('applyMergedRevision(s,i.chapterNumber,t,x.revisionPath,n,x.originalContent,r,o)',
    'applyMergedRevision(s,i.chapterNumber,t,x.revisionPath,n,x.originalContent,r,o,pkProgress)')
  edit('applyMergedRevision:async(e,n,r,i,a,o,s,c)=>','applyMergedRevision:async(e,n,r,i,a,o,s,c,pkProgress)=>')
  edit('expectedDraftContent:o,mergedContent:a,wordCount:u8(a)','expectedDraftContent:o,mergedContent:a,wordCount:u8(a),pkProgress')
  edit('async function bb(e){if(poHoldEdits(e.path))return null;',
    'async function bb(e){if(poHoldEdits(e.path))return null;if(pkMergeJobs.size&&!await pkFlushMerges()){Z.warning(pkProgressMessage());return null}')
  edit('function yb(e,t){if(poHoldEdits(e.path))return false;',
    'function yb(e,t){if(poHoldEdits(e.path)||pkMergeJobs.size)return false;')
  edit('H.on(`window:close-requested`,({requestId:e})=>{if(poHoldEdits())',
    'H.on(`window:close-requested`,async({requestId:e})=>{if(poHoldEdits())')
  edit('n({requestId:e,workflowBlocked:!0});return}pkFlushBodies();',
    'n({requestId:e,workflowBlocked:!0});return}if(pkMergeJobs.size&&!await pkFlushMerges()){o(pkProgressMessage());n({requestId:e});return}pkFlushBodies();')
  edit('if(await T6(X.getState().currentProject?.path),!(await H.invoke(`window:resolve-close`',
    'if(pkMergeJobs.size&&!await pkFlushMerges())throw Error(pkProgressMessage());if(await T6(X.getState().currentProject?.path),!(await H.invoke(`window:resolve-close`')
}
