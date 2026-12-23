import {pagekinEditor} from './finalization-main.mjs'

// Session-local, bounded references to saved drafts. Do not retain a tab,
// editor, undo event, body, report or review buffer in this list.
function pkForgetClosed(test){
  const old=pkClosed.getState().items
  if(!old.length)return
  const removed=test?old.filter(test):old
  if(!removed.length)return
  const items=old.filter(row=>!removed.includes(row)).map(row=>{
    const shift=removed.filter(other=>other.slot<row.slot).length
    return shift?{...row,slot:row.slot-shift}:row
  })
  pkClosed.setState({items})
}

function pkObserveClosed(){
  X.subscribe((next,prev)=>{
    if(prev.currentProject&&!z(B(prev.currentProject),B(next.currentProject)))pkForgetClosed()
  })
  Y.subscribe((next,prev)=>{
    if(next.tabs.length<=prev.tabs.length||!pkClosed.getState().items.length)return
    const opened=new Set(next.tabs.map(t=>t.id))
    // A deliberate reopen fills a gap. An ordinary directory visit appends
    // a new tab, so drop the old gap and compact the remaining ones.
    const items=pkClosed.getState().items
    const remaining=items.filter(row=>!opened.has(row.id)||!pkPlaces.get(row.id)?.reopened)
    if(remaining.length<items.length)pkClosed.setState({items:remaining})
    pkForgetClosed(item=>opened.has(item.id))
  })
}

function pkClosedEntry(tab,state,session,active,discard){
  const link=pkChapterLink(tab,session)
  if(!link||tab.pinned||link.draft<=0||link.chapter<=0||
    link.file!==u6({kind:'draft',id:link.draft})||link.id!==C6(link.file,'chapter',session.projectPath))return
  const index=v8.getState()
  const draft=z(index.dataProjectSession,session)&&index.draftsByChapter[link.chapter]?.find(d=>d.id===link.draft)
  if(!draft||!Number.isSafeInteger(draft.version)||!draft.createdAt)return
  const entry={...link,lease:session.leaseId,project:session.projectPath,version:draft.version,created:draft.createdAt,
    label:tab.name||Jb(link.chapter,P.getState().text),slot:state.tabs.indexOf(tab)}
  if(discard||tab.dirty||typeof tab.savedContent!=='string')return entry
  const here=tab.id===active
  const spot=here?pkCurrentSpot(tab):pkPlaces.get(tab.id)
  if(!spot||!here&&(spot.draft!==link.draft||spot.lease!==entry.lease))return entry
  const text=tab.savedContent.replace(/\r\n?/gu,'\n')
  const {length,hash,anchor,head,scroll,line,offset}=spot
  if(length===text.length&&hash===T8(text))entry.place={length,hash,anchor,head,scroll,line,offset}
  return entry
}

// Called only from explicit close commands. Internal cleanup, version switches
// and delete operations must never offer to reopen the removed draft.
function pkUserClose(id,discard=null,active=Y.getState().activeTabId){
  const state=Y.getState(),tab=state.tabs.find(t=>t.id===id),session=Q8()
  if(!tab||tab.pinned)return
  let entry
  // Failure to read a transient editor position must not block a close.
  try{entry=pkClosedEntry(tab,state,session,active,!!discard)}catch{}
  if(discard)hS(id,discard)
  else state.closeTab(id)
  if(!entry||!z(session,Q8())||Y.getState().tabs.some(t=>t.id===id))return
  pkForgetClosed(t=>t.id===id||t.lease!==entry.lease||t.project!==entry.project)
  const rest=pkClosed.getState().items
  // Count gaps left by other closed tabs, even during a multi-tab close.
  for(const prior of rest.slice().sort((a,b)=>a.slot-b.slot))if(prior.slot<=entry.slot)entry.slot++
  pkClosed.setState({items:[entry,...rest]})
  if(rest.length>=20)pkForgetClosed(t=>t===rest.at(-1))
}

function pkCanReopen(item,session){
  return !!session&&!!item&&session.leaseId===item.lease&&N(session.projectPath,item.project)&&
    pkClosed.getState().items.includes(item)&&!Y.getState().tabs.some(t=>t.id===item.id||
      t.type==='chapter'&&t.draftId===item.draft&&N(t.projectKey,item.project))
}

function pkOpenedSlot(item){
  const {tabs,activeTabId}=Y.getState()
  const slot=item.slot-pkClosed.getState().items.filter(other=>other.slot<item.slot).length
  if(activeTabId!==item.id||tabs.at(-1)?.id!==item.id||slot<0||slot>=tabs.length-1)return
  const sorted=tabs.slice()
  sorted.splice(slot,0,sorted.pop())
  Y.setState({tabs:sorted})
}

async function pkReopenChapter(item){
  const session=Q8(),t=P.getState().text
  if(!pkCanReopen(item,session))return
  pkFlushBodies()
  const ticket=++ex,origin=Y.getState().activeTabId
  const revision=Y.getState().tabs.find(tab=>tab.id===origin)?.contentRevision
  const controller=new AbortController(),stop=event=>{
    if(event?.type==='keydown'&&event.repeat&&event.ctrlKey&&event.shiftKey&&fA(event,'t'))return
    controller.abort()
  }
  const options={capture:true,passive:true,signal:controller.signal}
  for(const name of ['pointerdown','wheel','touchstart','keydown','beforeinput','compositionstart','paste','cut','drop'])
    window.addEventListener(name,stop,options)
  window.addEventListener('blur',stop,{signal:controller.signal})
  document.addEventListener('visibilitychange',stop,options)
  const live=()=>{
    const state=Y.getState()
    return !controller.signal.aborted&&ticket===tx()&&z(session,Q8())&&pkCanReopen(item,session)&&
      origin===state.activeTabId&&state.tabs.find(tab=>tab.id===origin)?.contentRevision===revision&&
      !Y3.getState().settingsOpen&&!X8.getState().palette&&!X8.getState().pkFind&&!vA()
  }
  try{
    const draft=await H.invokeWithProjectSession(session,'db:draft-get-full',item.draft,session.projectPath)
    if(!live())return
    if(!draft||draft.id!==item.draft||draft.chapterNumber!==item.chapter||
       draft.version!==item.version||draft.createdAt!==item.created){
      pkForgetClosed(row=>row===item)
      Z.warning(t('原稿已移除或替换，请从目录打开。','The original draft is no longer available. Open the chapter from the outline.'))
      return
    }
    if(typeof draft.content!=='string'||!Object.hasOwn(XJ,draft.status))
      throw Error('INVALID_SAVED_DRAFT')
    const text=draft.content.replace(/\r\n?/gu,'\n')
    const length=text.length,hash=T8(text)
    const saved=item.place
    const place=saved&&saved.length===length&&saved.hash===hash?saved:{anchor:0,head:0,scroll:0,length,hash}
    const work=X8.getState().work
    const title=work&&z(work.session,session)&&work.blueprints.find(b=>b.chapterNumber===item.chapter)?.title
    const name=Yb(item.chapter,title||draft.chapterTitle,t)
    if(!live())return
    X8.setState({sheet:null,writeRequest:X8.getState().writeRequest?.chapterNumber===item.chapter?null:X8.getState().writeRequest})
    pkPlaces.set(item.id,{...place,lease:session.leaseId,draft:item.draft,file:item.file,ticket,revision:0,reopened:true})
    Y.getState().openFile({id:item.file,name,type:'chapter',filePath:item.file,
      content:draft.content,savedContent:draft.content,draftId:item.draft,chapterNumber:item.chapter,
      draftStatus:draft.status,projectKey:session.projectPath,projectSessionLease:session.leaseId})
    pkOpenedSlot(item)
  }catch{
    if(pkPlaces.get(item.id)?.ticket===ticket)pkPlaces.delete(item.id)
    if(live())Z.error(t('暂时无法重开章节，请重试。','Could not reopen the chapter. Please try again.'))
  }finally{stop()}
}

function pkQueueReopen(item){
  const session=Q8(),last=tx()
  pkAfterDialog(()=>{
    if(!z(session,Q8())||last!==tx()||!pkCanReopen(item,session))return
    if(vA()||X8.getState().palette)return false
    if(!Y3.getState().settingsOpen&&!X8.getState().pkFind)void pkReopenChapter(item)
  },0,12)
}

// Keep ordinary chapter and cast searches free of duplicate hits. Only add
// saved-draft actions when the author explicitly requests closed chapters.
function pkUseReopenResults(items,text,mode,t){
  const rows=pkUseResults(items,text,mode,t),closed=pkClosed(s=>s.items)
  return W.useMemo(()=>{
    if(!closed.length||mode!=='commands')return rows
    const match=/^(?:最近关闭|重开|重新打开|恢复章节|recentlyclosed|reopen)(.*)$/u.exec(cA(text))
    if(!match||!items.some(row=>row.id==='book-search'))return rows
    const hits=pkTabFilter(closed,match[1],false).map(item=>aA('action',{
      id:'pk-reopen-'+item.draft,label:t('重开 · ','Reopen · ')+item.label,
      meta:item===closed[0]?'Ctrl Shift T':'v'+item.version,run:()=>Gb(()=>pkQueueReopen(item))
    }))
    return hits.length?[...hits,...rows.filter(r=>r.group==='action'),...rows.filter(r=>r.group!=='action')]:rows
  },[rows,items,text,mode,t,closed])
}

function PkEmptyActions({setup}){
  const h=W.createElement,item=pkClosed(s=>s.items[0]),t=P(s=>s.text)
  if(!item)return setup
  return h('div',{className:'pt-empty-actions'},setup,
    h(V,{variant:'secondary',className:'pt-reopen',onClick:()=>pkReopenChapter(item),
      title:item.label+' · Ctrl+Shift+T','aria-keyshortcuts':'Control+Shift+T'},
      t('重开第 '+item.chapter+' 章','Reopen chapter '+item.chapter)))
}

export function addReopenChapter(items){
  const key='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(key).toString())
  const anchor='function xX(e){pkFlushBodies(e);'
  edit(anchor,'const pkClosed=_()(()=>({items:[]}));\n'+[pkForgetClosed,pkObserveClosed,pkClosedEntry,pkUserClose,
    pkCanReopen,pkOpenedSlot,pkReopenChapter,pkQueueReopen,pkUseReopenResults,PkEmptyActions].join('\n')+'\npkObserveClosed();\n'+anchor)
  edit('X8.setState({closingTabId:e}):(Y.getState().closeTab(e),bX())','X8.setState({closingTabId:e}):(pkUserClose(e),bX())')
  edit('e&&t&&$(t)&&hS(e,t),X8.setState({closingTabId:null})','e&&t&&$(t)&&pkUserClose(e,t),X8.setState({closingTabId:null})')
  edit('clearTabs:()=>{pkUndo.clear(),','clearTabs:()=>{pkForgetClosed(),pkUndo.clear(),')
  edit('clearProjectTabs:n=>{for(let e of t().tabs)','clearProjectTabs:n=>{pkForgetClosed(row=>N(row.project,n));for(let e of t().tabs)')
  edit('onCleared:()=>gK(t)','onCleared:()=>{pkForgetClosed();gK(t)}')
  edit('l=pkUseResults(t,i,e,r)','l=pkUseReopenResults(t,i,e,r)')
  const setup='(0,G.jsx)(V,{variant:`primary`,onClick:()=>lx({kind:`stage`,stage:`setup`}),children:r(`打开设定`,`Open setup`)})'
  edit('action:'+setup,'action:G.jsx(PkEmptyActions,{setup:'+setup+'})')
  items.set(key,Buffer.from(result()))
}
