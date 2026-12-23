import {pagekinEditor} from './finalization-main.mjs'

// The chapter component unmounts during tab switches. Retain a failed save
// for this open draft and exact saved baseline only, with no persistence.
function pkWatchSaves(notify){
  pkSaveListeners.add(notify)
  return ()=>pkSaveListeners.delete(notify)
}

function pkReportSave(tab,base,issue){
  const state=Y.getState(),current=state.tabs.find(row=>row.id===tab.id)
  if(!current||current.projectKey!==tab.projectKey||current.draftId!==tab.draftId)return
  if(issue){
    if(current.savedContent!==base.expected)return
    pkSaveIssues.set(tab.id,{...issue,draftId:tab.draftId,expected:base.expected})
    if(issue.kind==='failed'&&(!current.dirty||current.type!=='chapter'))Z.error(issue.message)
  }else if(!pkSaveIssues.delete(tab.id))return
  for(const notify of pkSaveListeners)notify()
}

// Take the snapshot at the save command, before awaiting an older write.
// Only this same queue may advance the saved baseline of a pending request.
function pkQueueSave(id,path,strict,write){
  const row=Y.getState().tabs.find(t=>t.id===id&&t.projectKey===path)
  if(!row||typeof row.content!=='string')return Promise.resolve()
  const prior=pkWritingBodies.get(id)
  const same=prior&&prior.path===path&&prior.draft===row.draftId&&prior.lease===row.projectSessionLease&&prior.file===row.filePath
  const revision=row.contentRevision??0
  const deliver=job=>strict?job:job.catch(()=>{})
  if(same&&prior.content===row.content&&prior.revision===revision)return deliver(prior.job)
  if(!strict&&!prior&&!row.dirty&&row.content===row.savedContent)return Promise.resolve()
  const lane=same?prior.lane:{baseline:row.savedContent}
  const entry={path,draft:row.draftId,file:row.filePath,lease:row.projectSessionLease,content:row.content,revision,lane}
  const ready=same?prior.job.catch(()=>{}):Promise.resolve()
  entry.job=ready.then(()=>write(entry,true)).finally(()=>{
    if(pkWritingBodies.get(id)===entry)pkWritingBodies.delete(id)
  })
  pkWritingBodies.set(id,entry)
  return deliver(entry.job)
}

function pkSettleBody(id,saved,entry){
  pkFlushBodies(id)
  const state=Y.getState(),tab=state.tabs.find(t=>t.id===id)
  if(!tab||tab.projectKey!==entry.path||tab.draftId!==entry.draft||tab.projectSessionLease!==entry.lease||
    tab.filePath!==entry.file||tab.savedContent!==saved.expected)return
  entry.lane.baseline=saved.content
  pkReportSave(tab,saved,null)
  // Editing and then undoing while the write is in flight advances the
  // revision even when the live document is exactly the acknowledged one.
  state.settleTabSave(id,{...saved,contentRevision:tab.content===saved.content?tab.contentRevision??0:saved.contentRevision,
    pkQueued:pkWritingBodies.get(id)!==entry})
}

// Map entries point at the existing debounced editor callbacks. No second copy of the draft.
function pkFlushBodies(id) {
  if(id!==undefined)pkPendingBodies.get(id)?.()
  else for(const flush of [...pkPendingBodies.values()])flush()
}

// Only a draft editor calls this function. If the user has undone every
// edit, a stale "unsaved" flag would trigger an unnecessary close prompt.
// Keep that flag during pending writes, whose new baseline is not known yet.
function pkUpdateBody(id,body) {
  const state=Y.getState()
  const old=state.tabs.find(x=>x.id===id)
  if(!old||old.content===body)return
  if(typeof old.content==='string'&&typeof body==='string'&&old.content.replace(/\r\n?/gu,'\n')===body)return
  if(['finalized','superseded','archived'].includes(old.draftStatus))return
  // The editor normalizes line endings to LF. Keep the original body on a
  // complete undo so existing CRLF drafts retain their exact baseline.
  if(typeof old.savedContent==='string'&&old.savedContent.replace(/\r\n?/gu,'\n')===body)body=old.savedContent
  state.updateTabContent(id,body)
  if(!Number.isSafeInteger(old.draftId)||old.savedContent!==body||pkWritingBodies.has(id))return
  const now=Y.getState().tabs.find(x=>x.id===id)
  if(now?.draftId===old.draftId&&now.projectKey===old.projectKey&&now.content===body&&now.savedContent===body)
    Y.getState().markTabSaved(id)
}

function pkProtectBatch(project,id,path,locale) {
  if(Y.getState().tabs.some(x=>N(x.projectKey,project)&&
      (x.dirty||pkPendingBodies.has(x.id))&&
      ((Number.isSafeInteger(id)&&x.draftId===id)||(path&&x.filePath===path))))
    throw Error(gH(locale,'本章有未保存的手改内容，批量任务已暂停。','Unsaved edits in this chapter. Batch stopped.'))
}

function pkCommitSnapshot(params,snapshot,locale) {
  const {tabId,draftId,projectPath,content}=snapshot
  if(params.eventSource==='batch'){
    pkProtectBatch(projectPath,draftId,params.draftPath,locale)
    return {...snapshot,pagekinBatch:true,pagekinExpectedText:content}
  }
  pkFlushBodies(tabId)
  const tab=Y.getState().tabs.find(x=>x.id===tabId&&N(x.projectKey,projectPath))
  if(tab&&((tab.content??'')!==content||tab.draftId!==undefined&&tab.draftId!==draftId))
    throw Error(gH(locale,'确认定稿后正文已变，请核对当前草稿后重新定稿。','Text changed after confirmation. Check this draft and finalize again.'))
  return snapshot
}

// Ordinary saves, like annotations, must compare against the last persisted
// body inside the same transaction that updates the text and its word count.
function pkSaveBody(db,id,body,words,expected) {
  if(!db)throw Error('PROJECT_NOT_OPEN')
  return db.transaction(()=>{
    const current=Rr.getFull(id)
    if(!current)throw Error('DRAFT_NOT_FOUND')
    if(!['draft','reviewed','revised'].includes(current.status))
      throw Error('草稿已定稿或归档，不能直接保存。 / The draft was finalized or archived.')
    if(typeof expected==='string'&&current.content!==expected&&current.content!==body)
      throw Object.assign(Error('已保存的正文有更新，未覆盖新稿。请在本章查错中对照已存稿。 / The saved draft changed. Compare both versions in Manuscript check.'),{code:'DRAFT_UPDATE_CONFLICT'})
    if(current.content===body&&current.wordCount===words)return {success:true,unchanged:true}
    Rr.updateContent(id,body,words)
    return {success:true}
  }).immediate()
}

export function addAuthorGuard(items) {
  const ui='dist/assets/App-DTF5x-a2.js',main='dist-electron/main.js'
  const {edit,result}=pagekinEditor(items.get(ui).toString('utf8'))
  const before=(a,b)=>edit(a,b+a)
  const after=(a,b)=>edit(a,a+b)
  before('function pkRoutes(writer,enabled,state)', 'const pkPendingBodies=new Map();const pkWritingBodies=new Map();\n'+
    'const pkSaveIssues=new Map(),pkSaveListeners=new Set();\n'+
    [pkWatchSaves,pkReportSave,pkQueueSave,pkSettleBody,pkFlushBodies,pkUpdateBody,pkProtectBatch,pkCommitSnapshot].map(fn=>fn.toString()).join('\n')+'\n')
  after('function nie({tabId:e,filePath:t,content:n,projectKey:r}){','const pkIssue=W.useSyncExternalStore(pkWatchSaves,()=>pkSaveIssues.get(e));')
  edit('saving:C,saveOutcome:T,currentBodyRef:D','saving:C,saveOutcome:pkIssue??T,currentBodyRef:D')
  edit('Y.getState().settleTabSave(o.id,s);','pkSettleBody(o.id,s,pkEntry);')
  edit('let r=(e.contentRevision??0)===n.contentRevision&&e.content===n.content;return{...e,savedContent:n.content,dirty:!r}',
    'let r=!n.pkQueued&&(e.contentRevision??0)===n.contentRevision&&e.content===n.content;return{...e,savedContent:n.content,dirty:!r}')
  // The CodeMirror wrapper buffers the document before the tab's own
  // debounce. Register that first pending callback as soon as the editor
  // changes, including before a blur event or the first timer tick.
  edit('function uF({content:e,filePath:t,','function uF({pkTabKey,content:e,filePath:t,')
  edit('onChange:c.onBodyChange,onSave:ae,onCommitPendingContent:c.flushBodyChange',
    'pkTabKey:e.id,onChange:c.onBodyChange,onSave:ae,onCommitPendingContent:c.flushBodyChange')
  after('let fe=(0,W.useCallback)(()=>{le.current&&clearTimeout(le.current),le.current=null;let e=L.current;',
    'const last=pkBuffer.current;pkBuffer.current=null;if(last&&pkPendingBodies.get(last.id)===last.pull)pkPendingBodies.delete(last.id);')
  edit('pe=(0,W.useCallback)(e=>{L.current=e,le.current&&clearTimeout(le.current),le.current=setTimeout(fe,120)},[fe]);(0,W.useEffect)(()=>()=>{le.current&&clearTimeout(le.current)},[]);',
    `pkBuffer=W.useRef(null),pe=(0,W.useCallback)(e=>{
      L.current=e
      if(s&&d&&pkTabKey!==undefined){
        const pull=()=>{fe();d()}
        pull.capture=fe
        pkBuffer.current={id:pkTabKey,pull}
        pkPendingBodies.set(pkTabKey,pull)
      }
      le.current&&clearTimeout(le.current)
      le.current=setTimeout(fe,120)
    },[fe,pkTabKey,d,s]);W.useEffect(()=>()=>{le.current&&clearTimeout(le.current);pkBuffer.current?.pull()},[]);`)
  before('let n=se.current??t;se.current=null,ce.current&&clearTimeout(ce.current),ce.current=null,',
    'pkPendingBodies.get(e)?.capture?.();')
  after('let n=se.current??t;se.current=null,ce.current&&clearTimeout(ce.current),ce.current=null,',
    'pkPendingBodies.get(e)===le&&pkPendingBodies.delete(e),')
  edit('ue=(0,W.useCallback)(e=>{D.current=e,E(`idle`),se.current=e,ce.current&&clearTimeout(ce.current),ce.current=setTimeout(le,120)},[le])',
    'ue=(0,W.useCallback)(body=>{D.current=body,E(prev=>prev?.kind==="conflict"?prev:"idle"),se.current=body,pkPendingBodies.set(e,le),ce.current&&clearTimeout(ce.current),ce.current=setTimeout(le,120)},[e,le])')
  // Flushing the same body during a save must not manufacture another edit.
  edit('n!==void 0&&Y.getState().updateTabContent(e,n)},[e]),ue=',
    'n!==void 0&&pkUpdateBody(e,n)},[e]),ue=')
  edit('de=async(n,i=!1)=>{await L.current?.catch(()=>void 0),le(n);',
    'de=(n,i=!1)=>{le(n);return pkQueueSave(e,r,i,pkWrite)},pkWrite=async(pkEntry,i)=>{await L.current?.catch(()=>void 0),le();')
  edit('let s={content:o.content??n,contentRevision:o.contentRevision??0};w(!0),E(`idle`);',
    'if(!$(a)||o.draftId!==pkEntry.draft||o.projectSessionLease!==pkEntry.lease||o.filePath!==pkEntry.file||o.savedContent!==pkEntry.lane.baseline)return;let s={content:pkEntry.content,contentRevision:pkEntry.revision,expected:pkEntry.lane.baseline};w(!0),E(`idle`);')
  edit('n.id,s.content,u8(s.content),a.projectPath);if(!i.success)', 'n.id,s.content,u8(s.content),a.projectPath,s.expected);if(!i.success)')
  after('n.id,s.content,u8(s.content),a.projectPath,s.expected);',
    'if(!i.success&&i.code==="DRAFT_UPDATE_CONFLICT")throw Object.assign(Error(d("已存稿有更新，当前修改仍在编辑器中。请在本章查错中对照已存稿。","The saved draft changed. Compare it with your edits in Manuscript check.")),{code:i.code});')
  edit('E(`failed`),Z.error(I(U(),e,d(`草稿保存失败`,`Could not save the draft`)))',
    'pkReportSave(o,s,e?.code==="DRAFT_UPDATE_CONFLICT"?{kind:"conflict"}:{kind:"failed",message:I(U(),e,d(`草稿保存失败`,`Could not save the draft`))})')
  after('let me=async t=>{if(!i)return null;','le();')
  before('let i=Y.getState().tabs.find(t=>t.id===e&&t.projectKey===r);return!i||i.content!==t','le();')
  after('fe=(t,n,a)=>{let o=(async()=>{','le();')
  before('let l=R();if(!l||l.content!==t)return;ue(n),le(n);','le();')
  after('openPendingRevision:async a=>{','le();')
  after('if(!$(s)||!k.current.isLatest(o)||!m)return;','le();')
  after('completeMerge:async n=>{let o=Q(u);if(!i||!x||!o||!ZS(o,r))return!1;','le();')
  before('let o=Y.getState().tabs.find(t=>t.id===e&&t.projectKey===r);if(!o)throw Error(d(`当前草稿或项目会话已失效','le();')
  before('contentRevision:VV(t.contentRevision)})}function UV(',
    '...typeof t.savedContent==="string"?{pagekinExpectedText:t.savedContent}:{},')
  edit('this.assertNotCancelled(e);let s=await zV(a);',
    'this.assertNotCancelled(e);let s=await zV(pkCommitSnapshot(this.params,a,e.interfaceLocale));')
  before('if(this.params.returnAfterPublication) pagekinPublished(e,a,s);','pkFlushBodies(a.tabId);')
  edit('if(!c)return;let l=c.contentRevision??0;return o.setState','if(!c||c.dirty||pkPendingBodies.has(c.id))return;let l=c.contentRevision??0;return o.setState')
  after('(i.filePath===t||i.draftId===n)&&!i.dirty','&&!pkPendingBodies.has(i.id)')
  const capture='let k=O?void 0:await yH(D,E,n,x.title,e,p);vH(s,a);'
  const guard='if(!O)pkProtectBatch(e,Number(s.data.draftId),D,a);'
  const pending='if(!O&&!T){const items=await H.invokeWithProjectSession(p,"db:revision-get-pending",Number(s.data.draftId),e);vH(s,a);if(!Array.isArray(items)||items.length)throw Error(gH(a,"无法确认本章的修订均已处理，请先检查待合并修订。","Check pending revisions before automatic finalization."))}'
  edit(capture,guard+pending+capture+guard)
  // Dirty checks run only at explicit transitions, never during a React render.
  after('async function T6(e,t=`all`){','pkFlushBodies();')
  before('if(n(Y.getState())!==0)throw Error(i(`保存期间仍有未保存修改','pkFlushBodies();')
  after('async function bb(e){','if(poHoldEdits(e.path))return null;pkFlushBodies();')
  after('function yb(e,t){','if(poHoldEdits(e.path))return false;pkFlushBodies();')
  before('let t=X.getState().currentProject?.path;if(t&&d9.getState().activeRuns.some(e=>N(e.projectPath,t)))',
    'if(poHoldEdits()){H.invoke("window:resolve-close",e,"cancel").catch(()=>{});return}')
  before('let r=Y.getState();a6(r.tabs,r.draftLedgers)===0?H.invoke','pkFlushBodies();')
  after('function xX(e){','pkFlushBodies(e);')
  after('function wX(e){','pkFlushBodies();')
  items.set(ui,Buffer.from(result()))

  const backend=pagekinEditor(items.get(main).toString('utf8'))
  backend.edit('function tx() {',pkSaveBody.toString()+'\nfunction tx() {')
  backend.edit('e.handle("db:draft-update-content", async (e, t, n, r, i) => {',
    'e.handle("db:draft-update-content", async (e, t, n, r, i, expected) => {')
  backend.edit('if (z(v(), i), !Rr.getMeta(t)) throw Error("DRAFT_NOT_FOUND");\n\t\t\treturn Rr.updateContent(t, n, r), { success: !0 };',
    'z(v(), i);return pkSaveBody(f(), t, n, r, expected);')
  const saveCatch='return pkSaveBody(f(), t, n, r, expected);\n\t\t} catch (e) {'
  backend.edit(saveCatch,saveCatch+'\n\t\t\tif(e?.code==="DRAFT_UPDATE_CONFLICT")return {success:false,code:e.code,error:e.message};')
  for(const [source,from] of [['return await _5.finalize({','t'],['r = mc.commit({\n\t\t\t\tfinalizationId: t,','e']])
    backend.edit(source,source+'\n\t\t\t\tpagekinBatch: '+from+'.pagekinBatch === true, pagekinExpectedText: '+from+'.pagekinExpectedText,')
  const merge='if (i.status !== "pending") throw Error("REVISION_NOT_PENDING");'
  backend.edit(merge,merge+`
      if (e.pagekinBatch === true && t.prepare("SELECT 1 FROM revisions WHERE base_draft_id=? AND status='pending' AND id<>? LIMIT 1").get(e.targetDraftId,e.revisionId))
        throw Error("另有待合并修订，已暂停自动合并。 / Another revision is pending. Automatic merge paused.")`)
  const sourceGuard='if (r.body !== e.expectedDraftContent) throw Error("REVISION_TARGET_CHANGED");'
  backend.edit(sourceGuard,sourceGuard+'\n      if (e.pagekinBatch === true) pkBeforeAutoMerge(r.body,e.mergedContent);')
  // Keep retries of committed transactions idempotent. Compare and update in the same transaction.
  const anchor='if (i.status === "superseded") throw Error("FINALIZATION_COMMIT_SUPERSEDED");'
  backend.edit(anchor,anchor+`
      if (t.pagekinBatch === true && n.prepare("SELECT 1 FROM revisions WHERE base_draft_id=? AND status='pending' LIMIT 1").get(t.draftId))
        throw Error("仍有待合并修订，批量定稿已暂停。 / Resolve pending revisions before automatic finalization.")
      if (t.pagekinExpectedText !== undefined) {
        const row = n.prepare("SELECT body FROM contents WHERE id=?").get(i.content_id)
        if (!row || (row.body !== t.pagekinExpectedText && row.body !== t.content))
          throw Error("保存的正文已变，定稿已暂停。请核对最新草稿。 / The saved text changed. Check the latest draft before finalizing.")
      }`)
  items.set(main,Buffer.from(backend.result()))
}

