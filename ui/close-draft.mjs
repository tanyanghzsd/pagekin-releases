// Offer a save action in the existing single-tab close flow only for a
// registered manuscript draft. Other editors keep their own discard flow.
function pkCloseTarget(tab){
  const session=Q8()
  if(!session||tab?.type!=='chapter'||tab.pinned||tab.projectKey!==session.projectPath||
    tab.projectSessionLease!==session.leaseId||!Number.isSafeInteger(tab.draftId)||
    !Number.isSafeInteger(tab.chapterNumber)||typeof tab.savedContent!=='string'||
    typeof tab.content!=='string'||!['draft','reviewed','revised'].includes(tab.draftStatus))return null
  return {session,id:tab.id,file:tab.filePath,draft:tab.draftId,number:tab.chapterNumber}
}

function pkClosingDraft(target){
  if(!target||X8.getState().closingTabId!==target.id||!z(target.session,Q8()))return null
  pkFlushBodies(target.id)
  const tab=Y.getState().tabs.find(t=>t.id===target.id)
  const current=pkCloseTarget(tab)
  return current&&target.draft===current.draft&&target.file===current.file&&target.number===current.number?tab:null
}

async function pkSaveAndClose(target,live){
  const tab=pkClosingDraft(target)
  if(!tab||!live())return 'stale'
  if(tab.dirty){
    const ok=await pkSaveOpenDrafts(target.session,[target])
    if(!ok||!live())return 'failed'
  }
  const current=pkClosingDraft(target)
  if(!current||!live())return 'stale'
  if(current.dirty||current.savedContent!==current.content||pkPendingBodies.has(target.id)||
    pkWritingBodies.has(target.id))return 'changed'
  // Use the normal clean-tab close. Never route a completed save through discard.
  CX()
  xX(target.id)
  return 'ok'
}

function PkCloseDraft({tab}){
  const h=W.createElement,t=P(s=>s.text)
  const target=W.useRef(pkCloseTarget(tab)).current
  const live=W.useRef(true),lock=W.useRef(false)
  W.useLayoutEffect(()=>{live.current=true;return ()=>{live.current=false}},[])
  const [busy,working]=W.useState(false),[error,warn]=W.useState('')
  const issue=W.useSyncExternalStore(pkWatchSaves,()=>pkSaveIssues.get(tab.id))
  const problem=tab.dirty&&issue?.draftId===tab.draftId&&issue.expected===tab.savedContent?issue:null
  const conflict=problem?.kind==='conflict'
  const stale=t('页面已变化，请返回编辑器核对。','The tab changed. Check it in the editor.')
  const changed=t('仍有未保存的修改，已保留页签。','The tab remains open because it has new edits.')
  const resume=()=>{
    if(lock.current)return
    const current=pkClosingDraft(target)
    CX()
    if(current?.dirty)pkVisitDirty(target.session,{...target,key:'tab:'+tab.id,lease:target.session.leaseId},t)
  }
  const discard=()=>{
    if(lock.current)return
    const current=pkClosingDraft(target)
    if(!current||current.contentRevision!==tab.contentRevision||current.content!==tab.content)return warn(stale)
    if(pkWritingBodies.has(tab.id))return warn(t('正在保存，请稍候。','A save is still in progress.'))
    SX()
  }
  const save=async()=>{
    if(lock.current)return
    lock.current=true;working(true);warn('')
    try{
      const result=await pkSaveAndClose(target,()=>live.current)
      if(live.current&&result!=='ok')warn(result==='changed'?changed:stale)
    }catch{if(live.current)warn(changed)}
    finally{lock.current=false;if(live.current)working(false)}
  }
  const message=conflict?t('已存稿有更新。请先返回正文，对照两个版本。','The saved draft changed. Return to compare both versions.'):
    problem?.message||error
  const action=!tab.dirty?t('关闭页签','Close tab'):conflict?t('返回核对','Compare drafts'):
    problem?t('重试并关闭','Retry and close'):t('保存并关闭','Save and close')
  const name=DA(tab,t)
  return h(HT,{open:true,keepOnOutsideClick:true,onOpenChange:v=>{if(!v&&!lock.current)CX()},
    title:tab.dirty?t('关闭前保存正文？','Save before closing?'):t('正文已保存','Draft saved'),
    description:tab.dirty?t('「'+name+'」有未保存的修改。放弃后无法恢复。','“'+name+'” has unsaved changes. Discarding them cannot be undone.'):name,
    footer:h(W.Fragment,null,
      h(V,{variant:'secondary',disabled:busy,onClick:()=>{if(!lock.current)CX()}},t('取消','Cancel')),
      tab.dirty&&h(V,{variant:'danger',disabled:busy,onClick:discard},t('放弃并关闭','Discard and close')),
      h(V,{variant:'primary',disabled:busy,'aria-busy':busy||undefined,onClick:conflict?resume:save},
        busy?t('保存中…','Saving…'):action))},
    message&&h('p',{role:'alert',className:'stage-dialog-error pk-close-error'},message))
}

export function addCloseDraft(edit){
  const header='function xX(e){pkFlushBodies(e);'
  edit(header,[pkCloseTarget,pkClosingDraft,pkSaveAndClose,PkCloseDraft].join('\n')+'\n'+header)
  const original='(0,G.jsx)(BB,{open:u!==null,onOpenChange:e=>{e||CX()}'
  edit(original,'pkCloseTarget(u)?G.jsx(PkCloseDraft,{tab:u},u.id):'+original)
}
