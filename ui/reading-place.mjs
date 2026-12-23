import {pagekinEditor} from './finalization-main.mjs'

// Keep positions only for open tabs in this renderer. No document contents
// or scroll history are written to disk.
// Restore the native immutable CodeMirror history only in the same open
// draft and only if the new editor's exact document still matches.
// Keep neither views nor extension effects, and bound inactive histories.
function pkKeepUndo(id,session,tab,view){
  pkUndo.delete(id)
  if(!tab||!session||view.composing||!['draft','reviewed','revised'].includes(tab.draftStatus))return
  // Selecting all search results temporarily makes an editable draft copy-only.
  if(view.state.readOnly&&!view.dom?.classList.contains('pl-multiple'))return
  const history=view.state.field(QT,false)
  if(!history||!history.done.length&&!history.undone.length)return
  const doc=view.state.doc
  let cost=doc.length,hasEdits=false
  for(const side of [history.done,history.undone])for(const event of side){
    if(event.effects?.length)return
    cost+=80+(event.selectionsAfter?.length||0)*16
    if(event.changes){
      hasEdits=true
      event.changes.iterChanges((a,b,c,d)=>{cost+=d-c+8})
    }
    if(cost>1000000)return
  }
  if(!hasEdits)return
  pkUndo.set(id,{lease:session.leaseId,path:session.projectPath,draft:tab.draftId,file:tab.filePath,doc,cost,history:history.isolate()})
  let size=0
  for(const [key,entry] of [...pkUndo].reverse()){
    size+=entry.cost
    if(size>4000000||entry.lease!==session.leaseId)pkUndo.delete(key)
  }
  while(pkUndo.size>12)pkUndo.delete(pkUndo.keys().next().value)
}

function pkUndoField(id,file,state){
  const saved=pkUndo.get(id)
  if(saved){
    const session=Q8(),tab=Y.getState().tabs.find(t=>t.id===id)
    if(session&&tab&&saved.lease===session.leaseId&&N(saved.path,session.projectPath)&&N(tab.projectKey,saved.path)&&
      saved.draft===tab.draftId&&saved.file===file&&tab.filePath===file&&['draft','reviewed','revised'].includes(tab.draftStatus)&&
      saved.doc.eq(state.doc))return saved.history
    pkUndo.delete(id)
  }
  return QT.createF(state)
}

function pkPlaceFrame(view) {
  const scroller=view.dom.closest('.stage-ch-scroll')
  if(!scroller||!scroller.clientHeight)return null
  const inset=scroller.querySelector('.stage-ch-actions-sticky')?.offsetHeight||0
  return {scroller,top:scroller.getBoundingClientRect().top+inset}
}

function pkRememberPlace(id,session,ref) {
  const tab=Y.getState().tabs.find(x=>x.id===id)
  const view=ref.current?.view
  if(!view||view.destroyed||!tab||!z(session,Q8())||!N(tab.projectKey,session.projectPath)||!tab.draftId)return
  pkKeepUndo(id,session,tab,view)
  const frame=pkPlaceFrame(view)
  if(!frame)return
  const {scroller,top}=frame
  const {head}=view.state.selection.main
  const anchor=view.state.selection.ranges.length>1?head:view.state.selection.main.anchor
  const y=top-view.documentTop
  const block=y>=0?view.lineBlockAtHeight(y):null
  const text=view.state.doc.toString()
  if(!text)return
  pkPlaces.delete(id)
  pkPlaces.set(id,{lease:session.leaseId,draft:tab.draftId,hash:T8(text),length:text.length,
    anchor,head,scroll:scroller.scrollTop,line:block?.from,offset:block?y-block.top:0})
  if(pkPlaces.size>100)pkPlaces.delete(pkPlaces.keys().next().value)
}

function pkUsePlace(id,file,ref,recovery) {
  W.useLayoutEffect(()=>{
    if(id===undefined)return
    const session=Q8(),place=pkPlaces.get(id)
    if(!session)return
    const visit=place?.ticket!=null
    let handle,tries=0,stable=0,applied=false,stop=false
    const events=['pointerdown','wheel','touchstart','keydown','beforeinput','compositionstart','paste','drop','cut']
    const halt=()=>{
      stop=true
      cancelAnimationFrame(handle)
      for(const name of events)window.removeEventListener(name,halt,true)
      window.removeEventListener('blur',halt)
      document.removeEventListener('visibilitychange',halt)
      if(visit&&pkPlaces.get(id)===place)pkPlaces.delete(id)
    }
    const restore=()=>{
      const state=Y.getState()
      const tab=state.tabs.find(x=>x.id===id)
      if(stop||!tab||state.activeTabId!==id||!z(session,Q8())||tab.draftId!==place.draft||
         pkPlaces.get(id)!==place||++tries>24||X8.getState().selectionRequest?.filePath===file)return halt()
      if(visit&&(tx()!==place.ticket||place.file!==file||tab.filePath!==file||
         (tab.contentRevision??0)!==place.revision||X8.getState().pkFind||vA()))return halt()
      const view=ref.current?.view
      const frame=view&&!view.destroyed&&pkPlaceFrame(view)
      if(!frame||view.dom.closest('.stage-ch-page')?.getAttribute('aria-busy')==='true'){
        handle=requestAnimationFrame(restore)
        return
      }
      if(view.composing||view.state.doc.length!==place.length||T8(view.state.doc.toString())!==place.hash)return halt()
      const {scroller,top}=frame
      if(!applied){
        const cur=view.state.selection.main
        if(cur.head||cur.anchor)return halt()
        applied=true
        if(place.head||place.anchor)
          view.dispatch({selection:{anchor:place.anchor,head:place.head},userEvent:'select.restore'})
        if(visit)view.focus()
      }
      if(view.state.selection.main.head!==place.head||view.state.selection.main.anchor!==place.anchor)return halt()
      const next=place.line==null||place.scroll<2?place.scroll:
        scroller.scrollTop+view.documentTop+view.lineBlockAt(place.line).top+place.offset-top
      if(Math.abs(scroller.scrollTop-next)>1){
        scroller.scrollTop=next
        stable=0
      }else if(++stable>=3)return halt()
      handle=requestAnimationFrame(restore)
    }
    if(place&&place.lease===session.leaseId&&!recovery){
      for(const name of events)window.addEventListener(name,halt,{capture:true,passive:true})
      window.addEventListener('blur',halt)
      document.addEventListener('visibilitychange',halt)
      handle=requestAnimationFrame(restore)
    }
    return ()=>{halt();pkRememberPlace(id,session,ref)}
  },[id,file,ref])
}

export function addReadingPlace(items){
  const ui='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(ui).toString('utf8'))
  const header='function uF({pkTabKey,content:e,filePath:t,'
  edit(header,'const pkPlaces=new Map(),pkUndo=new Map();\n'+[pkKeepUndo,pkUndoField,pkPlaceFrame,pkRememberPlace,pkUsePlace].join('\n')+'\n'+header)
  const listen='X.subscribe(({currentProject:e},t)=>{let n=B(e),{writeRequest:r,chapterRequest:i,selectionRequest:a,sheet:o}=X8.getState();'
  edit(listen,listen+'if(t.currentProject&&!z(B(t.currentProject),n)){pkPlaces.clear();pkUndo.clear();pkSaveIssues.clear()}')
  const hook='let fe=(0,W.useCallback)(()=>{le.current&&clearTimeout(le.current),le.current=null;let e=L.current;const last=pkBuffer.current;'
  edit(hook,'pkUsePlace(pkTabKey,t,D,r);'+hook)
  // A non-editable contentDOM has no implicit focus target. Permit focus
  // after a search jump without adding an extra tab stop or enabling edits.
  edit('e.push(NP.of(dt)),e},[m,dt,E,v,_]),mt=async', 'e.push(NP.of(dt)),pkTabKey!==undefined&&e.push(QT.init(st=>pkUndoField(pkTabKey,t,st)),Ud.contentAttributes.of(view=>view.state.readOnly?{tabindex:"-1"}:{})),e},[m,dt,E,v,_,pkTabKey,t]),mt=async')
  edit('function x6(e){v6.delete(', 'function x6(e){pkPlaces.delete(e.id);pkUndo.delete(e.id);pkSaveIssues.delete(e.id);v6.delete(')
  edit('clearTabs:()=>{v6.clear(),','clearTabs:()=>{pkUndo.clear(),pkPlaces.clear(),pkSaveIssues.clear(),v6.clear(),')
  items.set(ui,Buffer.from(result()))
}
