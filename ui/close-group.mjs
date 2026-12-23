// Resolve only the tabs the author requested. If any page needs confirmation,
// leave the entire group open until the choice and all writes have settled.
function pkGroupRows(request,state){
  if(!request||!z(request.session,Q8()))return null
  const lookup=new Map(state.tabs.map(row=>[row.id,row]))
  const rows=[]
  for(const first of request.targets){
    const row=lookup.get(first.id)
    if(!row||row.pinned||row.type!==first.type||row.filePath!==first.filePath||
      row.projectKey!==first.projectKey||row.projectSessionLease!==first.projectSessionLease||
      row.draftId!==first.draftId||row.chapterNumber!==first.chapterNumber||row.draftStatus!==first.draftStatus||
      row.projectKey&&!N(row.projectKey,request.session.projectPath)||
      row.projectSessionLease!=null&&row.projectSessionLease!==request.session.leaseId)return null
    rows.push(row)
  }
  return rows
}

function pkGroupSnapshot(request){
  pkFlushBodies()
  const state=Y.getState(),rows=pkGroupRows(request,state)
  if(!rows||rows.some(row=>pkPendingBodies.has(row.id)||pkWritingBodies.has(row.id)))return null
  if(rows.some(row=>row.id===state.activeTabId&&row.type==='chapter')){
    for(const host of document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')){
      if(host.getClientRects().length&&Ud.findFromDOM(host)?.composing)return null
    }
  }
  return {rows,ledgers:state.draftLedgers}
}

function pkFinishGroup(request,discard=null){
  const latest=pkGroupSnapshot(request)
  if(!latest)return false
  const {rows,ledgers}=latest
  if(discard){
    if(!$(request.session)||discard.ledgers!==ledgers||rows.some((row,i)=>row!==discard.rows[i]))return false
  }else if(rows.some((row,i)=>row.dirty||request.targets[i].dirty&&row.type==='chapter'&&
    typeof row.savedContent==='string'&&row.content!==row.savedContent))return false
  // No awaits between the final checks and closing. A store listener may
  // synchronously update a subsequent tab, so never discard a replaced row.
  const active=Y.getState().activeTabId
  for(const row of rows){
    const state=Y.getState()
    if(!z(request.session,Q8())||!state.tabs.includes(row)||pkPendingBodies.has(row.id)||pkWritingBodies.has(row.id))return false
    pkUserClose(row.id,row.dirty?request.session:null,active)
  }
  bX()
  return true
}

function pkRequestGroup(ids){
  const session=Q8()
  if(!session)return null
  pkFlushBodies()
  const selected=new Set(ids)
  const targets=Y.getState().tabs.filter(row=>selected.has(row.id)&&!row.pinned)
  if(!targets.length)return null
  const request={session,targets:targets.map(({id,type,filePath,projectKey,projectSessionLease,draftId,chapterNumber,draftStatus,dirty})=>
    ({id,type,filePath,projectKey,projectSessionLease,draftId,chapterNumber,draftStatus,dirty}))}
  if(!targets.some(row=>row.dirty)&&pkFinishGroup(request))return null
  return request
}

function PkCloseGroup({request,done}){
  const h=W.createElement,t=P(s=>s.text),session=Q(X(s=>s.currentProject))
  const tabs=Y(s=>s.tabs),flags=W.useSyncExternalStore(pkWatchSaves,pkDraftFlags)
  const [busy,setBusy]=W.useState(false),lock=W.useRef(false),alive=W.useRef(true)
  const [message,warn]=W.useState(''),[confirm,ask]=W.useState(null)
  W.useLayoutEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  W.useLayoutEffect(()=>{if(!z(request.session,session))done()},[session,request])
  if(!z(request.session,session))return null
  const rows=pkGroupRows(request,{tabs}),dirty=rows?.filter(row=>row.dirty)||[]
  const issues=new Map(JSON.parse(flags))
  const blocked=dirty.find(row=>issues.get(row.id)==='conflict'||!pkCloseTarget(row))
  const retry=dirty.some(row=>issues.has(row.id))
  const n=request.targets.length
  const stale=t('页面有变化或仍在保存，请核对后重试。','A tab changed or is still saving. Check and try again.')
  const cancel=()=>{if(!lock.current)done()}
  const visit=row=>{
    if(lock.current)return
    const now=pkGroupSnapshot(request)
    if(!now?.rows.includes(row))return warn(stale)
    done()
    ++ex
    Z8()
    X8.setState({sheet:null})
    Y.getState().setActiveTab(row.id)
  }
  const discard=event=>{
    if(lock.current||confirm&&event?.detail>1)return
    const snap=pkGroupSnapshot(request)
    if(!snap||!rows||snap.rows.some((row,i)=>row!==rows[i])){ask(null);warn(stale);return}
    if(!confirm){warn('');ask(snap);return}
    if(pkFinishGroup(request,confirm))done()
    else{ask(null);warn(stale)}
  }
  const save=async()=>{
    if(lock.current||!rows||confirm)return
    const snap=pkGroupSnapshot(request)
    if(!snap||snap.rows.some((row,i)=>row!==rows[i]))return warn(stale)
    if(blocked)return visit(blocked)
    lock.current=true;setBusy(true);warn('')
    try{
      const targets=dirty.map(pkCloseTarget)
      const ok=!dirty.length||targets.every(Boolean)&&await pkSaveOpenDrafts(request.session,targets)
      if(!alive.current)return
      if(!ok){
        const flags=new Map(JSON.parse(pkDraftFlags()))
        const problem=dirty.find(row=>flags.has(row.id))
        if(problem&&flags.get(problem.id)==='conflict')return warn(t('已存稿有更新，请先对照两个版本。','The saved draft changed. Compare versions first.'))
        const reason=problem&&pkSaveIssues.get(problem.id)?.message
        return warn(reason||t('有正文未能保存，已保留标签。','Some drafts could not be saved. Tabs remain open.'))
      }
      if(!pkFinishGroup(request))return warn(t('保存期间有变化，请核对后再关闭。','Something changed during saving. Check before closing.'))
      done()
    }catch{if(alive.current)warn(stale)}
    finally{lock.current=false;if(alive.current)setBusy(false)}
  }

  const action=busy?t('保存中…','Saving…'):blocked?t('返回核对','Review changes'):
    !dirty.length?t('关闭标签','Close tabs'):retry?t('重试并关闭','Retry and close'):t('保存并关闭','Save and close')
  const body=confirm?t('将放弃下列页面中未保存的修改，此操作无法撤销。','Unsaved changes on the following pages will be lost. This cannot be undone.'):
    blocked?t('有页面需要单独核对。点名称可返回编辑。','Some changes need review. Select a page to edit it.'):
    dirty.length?t('保存成功后才会关闭这组标签。点名称可返回编辑。','The tabs will close after saving succeeds. Select a page to edit it.'):
    t('当前没有未保存的修改。','No unsaved changes remain.')
  // Never turn the focused "Discard…" trigger into its own confirmation.
  const button=(label,variant,onClick,disabled=false)=>h(V,{key:(confirm?'confirm-':'choose-')+variant,
    variant,onClick,autoFocus:!!confirm&&variant==='secondary',disabled:busy||disabled},label)
  return h(HT,{open:true,keepOnOutsideClick:true,onOpenChange:v=>{if(!v)cancel()},
    title:confirm?t('确认放弃修改？','Discard changes?'):t('关闭 '+n+' 个标签？','Close '+n+' '+(n===1?'tab':'tabs')+'?'),
    description:rows?body:stale,
    footer:confirm?h(W.Fragment,null,button(t('返回','Back'),'secondary',()=>ask(null)),
      button(t('确认放弃并关闭','Confirm discard and close'),'danger',discard,!rows)):
      h(W.Fragment,null,button(t('取消','Cancel'),'secondary',cancel),
        dirty.length>0&&button(t('放弃修改…','Discard changes…'),'danger',discard),
        rows&&button(action,'primary',save))},
    dirty.length>0&&h('section',{className:'pk-exit-pages pk-close-group'},
      h('div',{role:'status',className:'pk-exit-count'},t('还有 '+dirty.length+' 项未保存',dirty.length+' unsaved')),
      h('ul',null,dirty.map(row=>{
        const issue=issues.get(row.id),name=DA(row,t)||t('未命名','Untitled')
        const status=issue==='conflict'?t('待核对','Compare'):issue?t('保存失败','Save failed'):
          !pkCloseTarget(row)?t('单独编辑','Edit separately'):t('返回编辑','Edit')
        return h('li',{key:row.id},h('button',{type:'button',disabled:busy,title:name,onClick:()=>visit(row),'data-issue':issue},
          h('span',null,name),h('span',null,status,' ↗')))
      }))),
    message&&h('p',{role:'alert',className:'stage-dialog-error pk-close-error'},message))
}

export function addCloseGroup(edit,code){
  const first=code.indexOf('function wX(e){pkFlushBodies();')
  const end=code.indexOf('function DX({tabs:e,activeTabId:t,onSelect:n,onCloseMany:r})',first)
  const old=code.slice(first,end)
  if(first<0||end<=first||end-first>1700||!old.includes('function TX(e)')||!old.includes('function EX({pending:e,onSettled:t})'))throw Error('Unexpected tab group actions')
  edit(old,[pkGroupRows,pkGroupSnapshot,pkFinishGroup,pkRequestGroup,PkCloseGroup].join('\n')+'\n')
  edit('g=e=>{let t=wX(e);t.length>0&&p(t)}','g=e=>{const group=pkRequestGroup(e);if(group)p(group)}')
  edit('(0,G.jsx)(EX,{pending:f,onSettled:()=>p(null)})','f&&G.jsx(PkCloseGroup,{request:f,done:()=>p(null)})')
}
