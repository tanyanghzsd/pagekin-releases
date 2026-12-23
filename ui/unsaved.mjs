import {pagekinEditor} from './finalization-main.mjs'
import {addCloseDraft} from './close-draft.mjs'
import {addCloseGroup} from './close-group.mjs'

// Match o6's per-book counting, including the original editor ledgers.
// Only names and tab IDs are needed. Never retain manuscript text here.
function pkDirtyPlaces(tabs,ledgers,path) {
  const items=new Map()
  if(!path)return []
  for(const tab of tabs){
    if(!tab.dirty||tab.projectKey!==path)continue
    const key=i6.has(tab.type)?'editor:'+tab.type:'tab:'+tab.id
    items.set(key,{key,id:tab.id,type:tab.type,name:tab.name,number:tab.chapterNumber,lease:tab.projectSessionLease,
      draft:tab.draftId,canSave:tab.type==='chapter'&&Number.isSafeInteger(tab.draftId)&&Number.isSafeInteger(tab.chapterNumber)&&
        typeof tab.savedContent==='string'&&typeof tab.content==='string'&&['draft','reviewed','revised'].includes(tab.draftStatus)})
  }
  for(const [key,value] of Object.entries(ledgers)){
    const type=r6[key],id='editor:'+type
    if(!type||items.has(id)||!value)continue
    try{
      const data=JSON.parse(value)
      if(Array.isArray(data.projects)&&data.projects.some(x=>x.projectKey===path))items.set(id,{key:id,type})
    }catch{}
  }
  return [...items.values()]
}

function pkVisitDirty(session,item,t) {
  Gb(()=>{
    if(!session||!z(session,Q8())||item.lease&&item.lease!==session.leaseId)return
    pkFlushBodies()
    const state=Y.getState()
    const row=pkDirtyPlaces(state.tabs,state.draftLedgers,session.projectPath).find(x=>x.key===item.key)
    if(!row||row.id!==item.id||row.lease!==item.lease||row.draft!==item.draft)return
    ++ex
    Z8()
    X8.setState({sheet:null})
    if(row.id!=null)state.setActiveTab(row.id)
    else if(row.type==='character')x8('character-editor',t('角色名单','Cast'),'character')
    else if(row.type==='config')C8('setup')
    else if(row.type==='chapter-card')C8('blueprint')
  })
}

// Restrict this explicit menu command to open, editable chapter drafts.
// Other editors can have their own validation or confirmation requirements.
function pkDraftFlags(){
  if(!pkSaveIssues.size)return '[]'
  const flags=[]
  for(const tab of Y.getState().tabs){
    if(tab.type!=='chapter'||!tab.dirty)continue
    const issue=pkSaveIssues.get(tab.id)
    if(issue&&issue.draftId===tab.draftId&&issue.expected===tab.savedContent)flags.push([tab.id,issue.kind])
  }
  return JSON.stringify(flags)
}

async function pkSaveOpenDrafts(session,listed){
  if(!session||!z(session,Q8())||!listed.length)return false
  for(const host of document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')){
    if(host.getClientRects().length&&Ud.findFromDOM(host)?.composing)return false
  }
  pkFlushBodies()
  const state=Y.getState(),issues=new Map(JSON.parse(pkDraftFlags()))
  const current=new Map(pkDirtyPlaces(state.tabs,state.draftLedgers,session.projectPath).map(i=>[i.id,i]))
  const tasks=[]
  for(const item of listed){
    const row=current.get(item.id),save=v6.get('tab:'+item.id)
    if(!row?.canSave||row.type!=='chapter'||row.lease!==session.leaseId||row.draft!==item.draft||
      row.number!==item.number||issues.get(row.id)==='conflict'||save?.projectKey!==session.projectPath||
      save?.type!=='chapter'||save?.tabId!==item.id||typeof save.saveOpenDraft!=='function')return false
    tasks.push(save.saveOpenDraft)
  }
  if(!z(session,Q8()))return false
  // Each save uses the same snapshot and stale-write checks as Ctrl+S.
  // Settle all promises so a conflict in one draft cannot hide another.
  const done=await Promise.allSettled(tasks.map(async start=>start()))
  return z(session,Q8())&&done.every(x=>x.status==='fulfilled')
}

// Keep the original validation and order for settings, cast, blueprints
// and other editors. Independent chapters between them can settle together.
async function pkSaveOnLeave(savers){
  const list=Array.from(savers)
  const isDraft=entry=>entry?.type==='chapter'&&typeof entry.saveOpenDraft==='function'
  for(let i=0;i<list.length;){
    if(!isDraft(list[i])){await list[i++].save();continue}
    const group=[]
    while(isDraft(list[i]))group.push(list[i++])
    const session=Q8(),t=P.getState().text
    const state=Y.getState()
    const tabs=new Map(state.tabs.map(tab=>[tab.id,tab]))
    const conflicts=new Map(JSON.parse(pkDraftFlags()))
    for(const entry of group){
      const tab=tabs.get(entry.tabId)
      if(!session||entry.projectKey!==session.projectPath||entry!==v6.get('tab:'+entry.tabId)||
        tab?.type!=='chapter'||tab.projectKey!==entry.projectKey||
        tab.projectSessionLease!==undefined&&tab.projectSessionLease!==session.leaseId)
        throw Error(t('作品或页面已变化，请核对后再保存。','The book or tab changed. Check before saving.'))
      if(conflicts.get(entry.tabId)==='conflict')
        throw Error(t('已存稿有更新，请返回正文核对。','The saved draft changed. Compare it in the editor.'))
    }
    const done=await Promise.allSettled(group.map(async entry=>entry.saveOpenDraft()))
    const failed=done.find(result=>result.status==='rejected')
    if(failed)throw failed.reason
    if(!z(session,Q8()))throw Error(t('作品已切换，请重新核对。','The active book changed. Check again.'))
  }
}

// Only subscribe while the existing exit confirmation is visible. Keep
// names and statuses in the dialog, with no copy of any draft's contents.
function PkExitPages({guard,action=false}){
  const h=W.createElement,t=P(s=>s.text),session=Q(X(s=>s.currentProject))
  const path=session?.projectPath
  const raw=Y(s=>JSON.stringify([a6(s.tabs,s.draftLedgers),pkDirtyPlaces(s.tabs,s.draftLedgers,path)]))
  const [total,items]=W.useMemo(()=>JSON.parse(raw),[raw])
  const flags=W.useSyncExternalStore(pkWatchSaves,pkDraftFlags)
  const issues=new Map(JSON.parse(flags))
  const other=Math.max(0,total-items.length)
  const visit=async item=>{
    if(guard.exitBusy||!session||!z(session,Q8()))return
    if(await guard.cancelExit())pkVisitDirty(session,item,t)
  }
  const conflict=items.find(item=>issues.get(item.id)==='conflict'&&item.lease===session?.leaseId)
  if(action){
    const label=guard.exitBusy?t('正在处理…','Working…'):conflict?t('返回核对','Review changes'):
      guard.exitError&&total?t('重试并退出','Retry and exit'):t('保存并退出','Save and exit')
    return h(V,{variant:'primary',disabled:guard.exitBusy,'aria-busy':guard.exitBusy||undefined,
      onClick:()=>conflict?visit(conflict):guard.saveAndExit()},label)
  }
  if(!total)return null
  return h('section',{className:'pk-exit-pages','aria-label':t('未保存的页面','Unsaved pages')},
    h('div',{className:'pk-exit-count',role:'status'},t('还有 '+total+' 项未保存',total+' unsaved')),
    h('ul',null,items.map(item=>{
      const issue=issues.get(item.id)
      const label=DA(item,t)||t('未命名','Untitled')
      const status=issue==='conflict'?t('待核对','Compare'):issue?t('保存失败','Save failed'):t('返回编辑','Edit')
      return h('li',{key:item.key},h('button',{type:'button',disabled:guard.exitBusy,
        title:t('取消退出，返回','Cancel exit and return to ')+label,onClick:()=>visit(item),'data-issue':issue},
        h('span',null,label),h('span',null,status,h('span',{'aria-hidden':true},' ↗'))))
    })),
    conflict&&!guard.exitError&&h('p',null,t('已存稿有更新，请先核对标记的章节。','The saved draft changed. Review the marked chapters first.')),
    other>0&&h('p',null,t('另有 '+other+' 项需返回原作品或编辑器核对。',other+' more need review in their original book or editor.')))
}

function PkDirtyMenu({path}) {
  const h=W.createElement,t=P(x=>x.text),session=Q8()
  const list=Y(s=>JSON.stringify(pkDirtyPlaces(s.tabs,s.draftLedgers,path)))
  const items=W.useMemo(()=>JSON.parse(list),[list])
  const flags=W.useSyncExternalStore(pkWatchSaves,pkDraftFlags)
  const issues=W.useMemo(()=>new Map(JSON.parse(flags)),[flags])
  const drafts=items.filter(item=>item.canSave&&item.lease===session?.leaseId&&issues.get(item.id)!=='conflict')
  const [saving,setSaving]=W.useState(false),[missed,setMissed]=W.useState(false),running=W.useRef(false)
  const save=async()=>{
    if(running.current)return
    running.current=true;setSaving(true);setMissed(false)
    try{
      const ok=await pkSaveOpenDrafts(session,drafts)
      if(!ok&&z(session,Q8()))setMissed(true)
    }catch{if(z(session,Q8()))setMissed(true)}
    finally{running.current=false;setSaving(false)}
  }
  if(!items.length)return null
  const first=items[0]
  const summary=items.length===1&&first.type==='chapter'&&Number.isSafeInteger(first.number)?
    t('第 '+first.number+' 章未保存','Ch. '+first.number+' unsaved'):t(items.length+' 项未保存',items.length+' unsaved')
  const problem=items.find(item=>issues.has(item.id))
  const label=saving?t('保存正文中…','Saving drafts…'):problem&&items.length>1?summary+t(' · 待核对',' · Check'):problem?
    (issues.get(problem.id)==='conflict'?t('第 '+problem.number+' 章待核对','Ch. '+problem.number+' changed'):t('第 '+problem.number+' 章保存失败','Ch. '+problem.number+' save failed')):summary
  const title=t('查看未保存的修改','View unsaved changes')
  const groups=[{id:'pending',label:t('未保存的页面','Unsaved pages'),items:items.map(item=>{
    const name=DA(item,t)||t('未命名','Untitled')
    const issue=issues.get(item.id)
    const text=issue?name+' · '+(issue==='conflict'?t('待核对','Changed'):t('保存失败','Save failed')):name
    return {id:item.key,label:h('span',{className:'pk-dirty-title',title:text},text),onSelect:()=>pkVisitDirty(session,item,t)}
  })}]
  if(drafts.length&&items.length>1)groups.push({id:'save-drafts',items:[{id:'save-visible',disabled:saving,
    label:h('span',{className:'pk-save-open'},drafts.length===1?t('保存第 '+drafts[0].number+' 章正文','Save chapter '+drafts[0].number):t('保存 '+drafts.length+' 份正文','Save '+drafts.length+' drafts')),onSelect:save}]})
  if(missed&&!problem)groups[0].label=t('页面有变化，请核对后再保存','Pages changed. Check before saving.')
  return h('div',{className:'pk-dirty-menu'},h(BA,{align:'end',label:label+' · '+title,groups,
    trigger:{size:'sm',className:'pk-dirty-trigger',content:h(W.Fragment,null,
      h(vt,{size:13,'aria-hidden':true}),h('span',{role:'status'},label),h(ut,{size:13,'aria-hidden':true}))}}))
}

// Runs disappear from the live progress list when they finish. Keep an
// unobtrusive route to the exact failed run until it is acknowledged.
function PkFailedRun({run}){
  const h=W.createElement,t=P(s=>s.text)
  const session=Q(X(s=>s.currentProject))
  const [hidden,hide]=W.useState(false)
  const sheet=X8(s=>s.sheet)
  const seen=sheet?.kind==='run'&&sheet.runId===run.id&&['history','active'].includes(sheet.tab)
  W.useEffect(()=>{
    if(seen){pkSeenRuns.add(run);hide(true)}
  },[seen,run])
  if(!session||!z(session,run.projectSession)||pkSeenRuns.has(run)||hidden)return null
  const dismiss=()=>{pkSeenRuns.add(run);hide(true)}
  const open=()=>{
    if(!z(session,Q8())||!d9.getState().history.some(item=>item===run))return
    X8.setState({sheet:{kind:'run',tab:'history',runId:run.id}})
    dismiss()
  }
  return h('div',{className:'pk-failed'},
    h('button',{type:'button',className:'pk-failed-open',onClick:open,
      'aria-label':t('查看未完成的任务','View failed run')+' · '+run.title,title:run.title},
      h('span',{role:'status'},t('任务未完成','Run failed')),h('span',{'aria-hidden':true},' ↗')),
    h('button',{type:'button','aria-label':t('收起任务提示','Dismiss run notice'),onClick:dismiss},'×'))
}

export function addUnsaved(items){
  const ui='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(ui).toString('utf8'))
  const progress='function ej(){let e=P(e=>e.text),t=X(e=>e.currentProject?.path)'
  edit(progress,'const pkSeenRuns=new WeakSet();\n'+PkFailedRun.toString()+'\n'+progress)
  edit('if(a.length===0)return o?(0,G.jsx)(nj,{until:o,','if(a.length===0)return r?.status==="failed"?G.jsx(PkFailedRun,{run:r},r.id):o?(0,G.jsx)(nj,{until:o,')
  const start='function ij({crumbs:e,library:t,focus:n,focusTitle:r,workMenu:i,onToggleFocus:a})'
  edit('type:`chapter`,projectKey:r,save:()=>pe.current(D.current,!0)','type:`chapter`,projectKey:r,save:()=>pe.current(D.current,!0),saveOpenDraft:()=>pe.current(void 0,true)')
  edit(start,[pkDirtyPlaces,pkVisitDirty,pkDraftFlags,pkSaveOpenDrafts,pkSaveOnLeave,PkExitPages,PkDirtyMenu].join('\n')+'\n'+start)
  edit('for(let e of a)await e.save();pkFlushBodies();','await pkSaveOnLeave(a);pkFlushBodies();')
  addCloseDraft(edit)
  addCloseGroup(edit,result())
  edit('n(null),o(null)}catch(e){o(I(U(),e))}finally{i(!1)}}},discardAndExit:',
    'n(null),o(null);return true}catch(e){o(I(U(),e))}finally{i(!1)}}},discardAndExit:')
  const description='保存会用各编辑器当前的项目会话写入；有内容无法安全保存，或保存期间又有输入时，应用不会退出。'
  edit(description,'保存失败或有新输入时不会退出。点页面名称可返回编辑。')
  edit('Each editor saves through its current project session. The app stays open if something cannot be saved safely or new input arrives while saving.`)}),i&&',
    'The app stays open if a save fails or new edits arrive. Select a page to return to it.`)}),n&&!c&&G.jsx(PkExitPages,{guard:e}),i&&')
  edit('(0,G.jsx)(V,{variant:`primary`,disabled:r,"aria-busy":r||void 0,onClick:()=>void s(),children:r?t(`正在处理…`,`Working…`):t(`保存并退出`,`Save and exit`)})',
    'n&&G.jsx(PkExitPages,{guard:e,action:true})')
  const before='!t&&(0,G.jsxs)(`span`,{className:`stage-saved`,"data-dirty":l||void 0,role:`status`,children:[l?(0,G.jsx)(vt,{size:13,"aria-hidden":`true`}):(0,G.jsx)(ue,{size:13,"aria-hidden":`true`}),l?o(`未保存`,`Unsaved`):o(`已保存`,`Saved`)]})'
  edit(before,'!t&&(l?G.jsx(PkDirtyMenu,{path:c}):G.jsxs("span",{className:"stage-saved",role:"status",children:[G.jsx(ue,{size:13,"aria-hidden":true}),o("已保存","Saved")]}))')
  items.set(ui,Buffer.from(result()))
}
