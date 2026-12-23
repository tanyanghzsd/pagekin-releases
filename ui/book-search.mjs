import {pagekinEditor} from './finalization-main.mjs'
import {bookPanel} from './book-results.mjs'
import {bookContext} from './book-context.mjs'

// One literal match per result, with an exact count. The UI can ask for
// another occurrence in that chapter without keeping all its text.
export function pkBookHit(body,term,which=0,nearby=null){
  const text=body.replace(/\r\n?/gu,'\n')
  if(!term||!text.includes(term))return null
  let count=0,from=-1
  const points=nearby?[]:null
  for(let p=text.indexOf(term);p!==-1;p=text.indexOf(term,p+term.length)){
    if(count===which)from=p
    if(nearby&&count>=nearby.first&&count<nearby.first+32)points.push(p)
    count++
  }
  if(from<0)return null
  const excerpt=(from,which)=>{
    const to=from+term.length
    let start=Math.max(0,from-42),end=Math.min(text.length,to+58)
    if(start&&/[\uDC00-\uDFFF]/u.test(text[start]))start--
    if(end<text.length&&/[\uDC00-\uDFFF]/u.test(text[end]))end++
    return {from,to,start,end,which,count,length:text.length,left:text.slice(start,from),right:text.slice(to,end)}
  }
  // Clone short excerpts so V8 substring views don't retain the full draft.
  if(nearby)nearby.items=structuredClone(points.map((p,i)=>excerpt(p,nearby.first+i)))
  return excerpt(from,which)
}

// Entrypoint under the existing project lease. Restrict each read to a
// small number of live manuscript rows and send only snippets to the UI.
export function pkBookSlice(db,q){
  poNeed(typeof q.term==='string'&&q.term.trim()&&q.term.length<=100&&!/[\r\n\u0000]/u.test(q.term))
  poNeed(Array.isArray(q.ids)&&q.ids.length<=48&&q.ids.every(n=>Number.isSafeInteger(n)&&n>0)&&new Set(q.ids).size===q.ids.length)
  const read=db.prepare("SELECT d.chapter_number AS chapter,d.version,d.status,c.body FROM drafts d JOIN contents c ON c.id=d.content_id WHERE d.id=? AND d.status IN ('draft','reviewed','revised','finalized')")
  return q.ids.map(id=>{
    const d=read.get(id)
    poNeed(d,'搜索期间有稿件变动，请重新查找。 / A draft changed. Search again.')
    return {id,chapter:d.chapter,version:d.version,status:d.status,hit:pkBookHit(d.body,q.term)}
  })
}

// Look only at the single visible chapter editor. Never read the system
// clipboard or lift a selection from settings, a review or another book.
function pkFindContext(session){
  const {tabs,activeTabId}=Y.getState()
  const tab=tabs.find(x=>x.id===activeTabId)
  if(!tab||tab.type!=='chapter'||!Number.isSafeInteger(tab.chapterNumber)||tab.chapterNumber<1||
    !N(tab.projectKey,session.projectPath)||tab.projectSessionLease&&tab.projectSessionLease!==session.leaseId)return {}
  const context={chapter:tab.chapterNumber}
  const panes=[...document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')].filter(x=>x.getClientRects().length)
  if(panes.length!==1)return context
  const view=Ud.findFromDOM(panes[0])
  if(!view||view.composing||view.state.selection.ranges.length!==1)return context
  const {from,to}=view.state.selection.main
  if(to<=from||to-from>100||typeof tab.content!=='string'||view.state.doc.toString()!==tab.content.replace(/\r\n?/gu,'\n'))return context
  const value=view.state.doc.sliceString(from,to)
  if(!/[\r\n\u0000]/u.test(value)&&value.trim())context.selection=value.trim()
  return context
}

function pkFindOpen(resume=false){
  const session=Q8()
  if(!session||X8.getState().pkFind)return
  const id=Y.getState().activeTabId
  if(id!=null)pkFlushBodies(id)
  if(z(session,Q8()))X8.setState({pkFind:{session,context:{...pkFindContext(session),resume:resume===true}}})
}

function pkFindOwnsTab(session,t){
  return t.type==='chapter'&&N(t.projectKey,session.projectPath)&&
    (!t.projectSessionLease||t.projectSessionLease===session.leaseId)
}

function pkFindTab(session,id){
  return Y.getState().tabs.find(t=>t.draftId===id&&pkFindOwnsTab(session,t))
}

function pkFindBounds(start,end){
  const low=start.trim()?pkChapterNumber(start):1
  const high=end.trim()?pkChapterNumber(end):Number.MAX_SAFE_INTEGER
  return !low||!high||low>high||!start.trim()&&!end.trim()?null:{low,high}
}

async function pkFindBooks(session,term,finals,current,progress,before=null,bounds=null){
  const live=()=>current()&&z(session,Q8())
  if(!live()||!term.trim()||term.length>100||/[\r\n\u0000]/u.test(term)||
    before!==null&&(!Number.isSafeInteger(before)||before<1)||
    bounds&&(!Number.isSafeInteger(bounds.low)||!Number.isSafeInteger(bounds.high)||bounds.low<=0||bounds.low>bounds.high))throw Error('STALE')
  pkFlushBodies()
  const list=await H.invokeWithProjectSession(session,'db:draft-list-all',session.projectPath)
  if(!live())throw Error('STALE')
  const byChapter={}
  for(const row of list){
    if(before!==null&&row.chapterNumber>=before)continue
    if(bounds&&(row.chapterNumber<bounds.low||row.chapterNumber>bounds.high))continue
    if(finals&&row.status!=='finalized')continue
    ;(byChapter[row.chapterNumber]??=[]).push(row)
  }
  const work=X8.getState().work
  const blueprints=work&&z(work.session,session)?work.blueprints:[]
  const rows=V8({blueprints:blueprints.filter(row=>byChapter[row.chapterNumber]),drafts:byChapter,runningChapters:new Set()}).filter(x=>x.draft)
  const results=[]
  let total=0,lastTabs
  const opened=new Map()
  for(let i=0;i<rows.length;i+=48){
    if(!live())throw Error('STALE')
    const group=rows.slice(i,i+48)
    const data=await poCall(session,{action:'bookSearch',term,ids:group.map(x=>x.draft.id)})
    if(!live()||data.length!==group.length)throw Error('STALE')
    // Only an editable version can override a stored match. The tab store
    // replaces its array on edits. Refresh after each IPC if it changed.
    if(!finals&&group.some(row=>row.draft.status!=='finalized')){
      const tabs=Y.getState().tabs
      if(lastTabs!==tabs){
        lastTabs=tabs
        opened.clear()
        for(const tab of tabs)if(!opened.has(tab.draftId)&&pkFindOwnsTab(session,tab))opened.set(tab.draftId,tab)
      }
    }
    for(let k=0;k<group.length;k++){
      const {draft:d,title,number}=group[k],item=data[k]
      if(d.id!==item.id||number!==item.chapter||item.version!==d.version||d.status!==item.status)throw Error('STALE')
      const tab=d.status==='finalized'?null:opened.get(d.id)
      const edited=tab?.dirty&&typeof tab.content==='string'
      const hit=edited?pkBookHit(tab.content,term):item.hit
      if(!hit)continue
      results.push({id:d.id,number,title,edited:!!edited,version:d.version,status:d.status,hit:edited?structuredClone(hit):hit,term})
      total+=hit.count
    }
    progress(Math.min(i+48,rows.length),rows.length)
  }
  return {results,total,chapters:rows.length}
}

async function pkReadHit(session,item,current,nearby=null){
  if(!current()||!z(session,Q8()))throw Error('STALE')
  const draft=await H.invokeWithProjectSession(session,'db:draft-get-full',item.id,session.projectPath)
  if(!current()||!z(session,Q8())||draft?.id!==item.id||draft.chapterNumber!==item.number||
    draft.status!==item.status||draft.version!==item.version)throw Error('STALE')
  pkFlushBodies()
  const tab=pkFindTab(session,item.id)
  const source=(tab?.content??draft.content).replace(/\r\n?/gu,'\n')
  if(tab&&(tab.draftStatus&&tab.draftStatus!==draft.status||
    tab.chapterNumber!=null&&tab.chapterNumber!==item.number))throw Error('STALE')
  if(tab&&source!==draft.content.replace(/\r\n?/gu,'\n')){
    if(!tab.dirty)throw Object.assign(Error('STALE_TAB'),{chapter:item.number})
    if(!item.edited||draft.status==='finalized')throw Error('STALE')
  }
  if(item.priorKey){
    const range=pkPriorRanges(source,!!item.adjacent).find(r=>r.n===item.n&&r.key===item.priorKey)
    if(item.status!=='finalized'||!range||range.from!==item.hit.from||range.to!==item.hit.to)throw Error('STALE')
    return {tab,draft,source}
  }
  const hit=pkBookHit(source,item.term,item.hit.which,nearby)
  if(!hit||hit.from!==item.hit.from||hit.left!==item.hit.left||hit.right!==item.hit.right||
    hit.length!==item.hit.length||hit.count!==item.hit.count)throw Error('STALE')
  return {tab,draft,source}
}

// Limit repeated reads of a chapter to a small window of nearby excerpts.
// Opening a match always reads the live chapter again through pkReadHit.
async function pkNextHit(session,item,which,current,cache){
  if(!current()||!z(session,Q8())||!Number.isSafeInteger(which)||which<0||which>=item.hit.count)throw Error('STALE')
  const fits=page=>page&&page.id===item.id&&page.term===item.term&&page.version===item.version&&
    z(page.session,session)&&page.items?.[which-page.first]
  let next=fits(cache.current)
  if(next)return next
  const first=Math.max(0,Math.min(which-8,item.hit.count-32))
  const page={session,id:item.id,term:item.term,version:item.version,first}
  await pkReadHit(session,item,current,page)
  next=fits(page)
  if(!current()||!z(session,Q8())||!next)throw Error('STALE')
  cache.current=page
  return next
}

// Revisiting a chapter overwrites its tab's last reading position. Keep a
// separate coordinate snapshot for each visit, without storing manuscript text.
function pkChapterLink(tab,session){
  if(!session||tab?.type!=='chapter'||tab.projectSessionLease!==session.leaseId||
    !N(tab.projectKey,session.projectPath)||!Number.isSafeInteger(tab.draftId)||
    !Number.isSafeInteger(tab.chapterNumber)||!tab.filePath)return null
  return {id:tab.id,draft:tab.draftId,file:tab.filePath,chapter:tab.chapterNumber}
}

function pkReturnTab(trail,state,session,forward=false){
  if(!session||!trail||!z(trail.session,session)||trail.target.id!==state.activeTabId)return null
  const resolve=ref=>{
    if(!ref)return null
    const tab=state.tabs.find(t=>t.id===ref.id)
    const entry=pkChapterLink(tab,session)
    return entry&&entry.draft===ref.draft&&entry.file===ref.file&&entry.chapter===ref.chapter&&
      (!ref.spot||ref.spot.revision===(tab.contentRevision??0))?tab:null
  }
  return resolve(trail.target)&&resolve((forward?trail.future:trail.origins)?.at(-1))
}

function pkRecordJump(previous,origin,target,session,spot=null){
  const from=pkChapterLink(origin,session),to=pkChapterLink(target,session)
  if(!from||!to||from.id===to.id&&!spot)return
  if(spot)from.spot=spot
  const origins=previous?.origins.slice(-11)||[]
  origins.push(from)
  X8.setState({pkTrail:{session,target:to,origins,future:[]}})
}

function PkSingleTabReturn(){
  const single=Y(s=>s.tabs.length===1)
  const settings=Y3(s=>s.settingsOpen)
  return single&&!settings?W.createElement(PkBookReturn):null
}

function pkJumpSpot(view,tab,source,hit){
  if(view.state.selection.ranges.length!==1)return null
  const {anchor,head}=view.state.selection.main
  if(hit&&anchor===hit.from&&head===hit.to)return null
  const frame=pkPlaceFrame(view)
  if(!frame)return null
  const {scroller,top}=frame,y=top-view.documentTop
  const block=y>=0?view.lineBlockAtHeight(y):null
  return {anchor,head,length:source.length,hash:T8(source),revision:tab.contentRevision??0,
    scroll:scroller.scrollTop,line:block?.from,offset:block?y-block.top:0}
}

function pkCurrentSpot(tab){
  if(tab?.type!=='chapter'||typeof tab.content!=='string')return null
  const panes=[...document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')].filter(x=>x.getClientRects().length)
  const view=panes.length===1?Ud.findFromDOM(panes[0]):null
  if(!view||view.destroyed||view.composing||view.dom.closest('.stage-ch-page')?.getAttribute('aria-busy')==='true')return null
  const source=view.state.doc.toString()
  if(source!==tab.content.replace(/\r\n?/gu,'\n'))return null
  return pkJumpSpot(view,tab,source,null)
}

function pkRestoreSpot(tab,spot,session,ticket){
  const active=()=>z(session,Q8())&&tx()===ticket&&Y.getState().activeTabId===tab.id&&!X8.getState().pkFind
  if(!active()||(tab.contentRevision??0)!==spot.revision)return false
  const panes=[...document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')].filter(x=>x.getClientRects().length)
  const view=panes.length===1?Ud.findFromDOM(panes[0]):null
  if(!view||view.destroyed||view.composing||view.state.doc.length!==spot.length||T8(view.state.doc.toString())!==spot.hash)return false
  const doc=view.state.doc
  view.dispatch({selection:{anchor:spot.anchor,head:spot.head},userEvent:'select.restore'})
  view.focus()
  let stable=0
  pkAfterDialog(()=>{
    if(!active()||view.destroyed||view.composing||view.state.doc!==doc||
       view.state.selection.main.anchor!==spot.anchor||view.state.selection.main.head!==spot.head)return
    const frame=pkPlaceFrame(view)
    if(!frame)return
    const {scroller,top}=frame
    const next=spot.line==null||spot.scroll<2?spot.scroll:
      scroller.scrollTop+view.documentTop+view.lineBlockAt(spot.line).top+spot.offset-top
    if(Math.abs(scroller.scrollTop-next)>1){scroller.scrollTop=next;stable=0}
    else if(++stable>=3)return
    return false
  },0,24)
  return true
}

function pkTrimTrail(trail,state){
  const keep=ref=>state.tabs.some(tab=>tab.id===ref.id&&tab.draftId===ref.draft&&tab.filePath===ref.file&&
    tab.chapterNumber===ref.chapter&&(!ref.spot||(tab.contentRevision??0)===ref.spot.revision))
  const origins=trail.origins.filter(keep),future=(trail.future||[]).filter(keep)
  if(!origins.length&&!future.length)return null
  return origins.length===trail.origins.length&&future.length===(trail.future?.length||0)?trail:{...trail,origins,future}
}

function pkMoveTrail(trail,state,session,forward,spot){
  const tab=pkReturnTab(trail,state,session,forward)
  if(!tab)return null
  const from={...trail.target},target=pkChapterLink(tab,session)
  const origins=trail.origins.slice(),future=(trail.future||[]).slice()
  const dest=(forward?future:origins).pop()
  if(spot)from.spot=spot
  if(spot||from.id!==dest.id)(forward?origins:future).push(from)
  return {tab,dest,next:origins.length||future.length?{session,target,origins,future}:null}
}

function pkTravel(trail,forward){
  if(!trail||vA()||X8.getState().pkFind||X8.getState().pkTrail!==trail)return
  pkFlushBodies()
  const session=Q8(),state=Y.getState()
  // Flushing the draft may prune older visits to this chapter. Continue
  // only when both the active page and the requested visit still match.
  const latest=X8.getState().pkTrail,key=forward?'future':'origins'
  if(!latest||latest.target!==trail.target||latest[key]?.at(-1)!==trail[key]?.at(-1))return
  const source=state.tabs.find(t=>t.id===state.activeTabId)
  const current=pkCurrentSpot(source)
  if(!current)return
  const move=pkMoveTrail(latest,state,session,forward,current)
  if(!move)return
  const {tab,dest,next}=move,ticket=++ex
  if(source.id===tab.id){
    if(!dest.spot||!pkRestoreSpot(tab,dest.spot,session,ticket))return
    X8.setState({sheet:null,pkTrail:next})
    return
  }
  const marker=X8.getState().pkFindJump
  X8.setState({sheet:null,pkTrail:null})
  // The target editor is mounted by the tab switch. Pass the requested
  // visit to its existing reading-place hook before the first layout.
  if(dest.spot)pkPlaces.set(tab.id,{...dest.spot,lease:session.leaseId,draft:dest.draft,file:dest.file,ticket})
  state.setActiveTab(tab.id)
  if(next&&(pkReturnTab(next,Y.getState(),Q8())||pkReturnTab(next,Y.getState(),Q8(),true))){
    const resume=marker&&z(marker.session,session)&&state.tabs.some(t=>t.id===marker.tab&&t.draftId===marker.draft)
    X8.setState({pkTrail:next,pkFindJump:resume?marker:null})
  }
}

// A single tab change is not the only thing that resizes the strip. The
// window, sidebar and search controls can all change its available width.
function pkShowActiveTab(strip){
  const tab=strip?.querySelector('.stage-tab[data-active]')
  if(!tab)return
  const reveal=()=>{
    if(!tab.isConnected||!strip.clientWidth)return
    const a=strip.getBoundingClientRect(),b=tab.getBoundingClientRect()
    if(b.left<a.left-1||b.width>a.width)strip.scrollLeft+=b.left-a.left
    else if(b.right>a.right+1)strip.scrollLeft+=b.right-a.right
  }
  const watch=new ResizeObserver(reveal)
  watch.observe(strip)
  watch.observe(tab)
  reveal()
  return ()=>watch.disconnect()
}

function PkBookReturn(){
  const trail=X8(s=>s.pkTrail),session=Q(X(s=>s.currentProject)),t=P(s=>s.text)
  const tab=Y(s=>pkReturnTab(trail,s,session))
  const next=Y(s=>pkReturnTab(trail,s,session,true))
  const marker=X8(s=>s.pkFindJump),active=Y(s=>s.activeTabId)
  const canResume=marker&&z(marker.session,session)&&active===marker.tab
  if(!tab&&!next&&!canResume)return null
  const resume=()=>Gb(()=>{
    if(!vA()&&marker===X8.getState().pkFindJump&&z(marker.session,Q8())&&Y.getState().activeTabId===marker.tab)pkFindOpen(true)
  })
  const local=tab?.id===active
  const caption=tab&&(local?t('回到原处','Back to cursor'):t('回到第 '+tab.chapterNumber+' 章','Back to Ch. '+tab.chapterNumber))
  const ahead=next&&(next.id===active?t('前进到本章下一处','Forward in this chapter'):t('前进到第 '+next.chapterNumber+' 章','Forward to Ch. '+next.chapterNumber))
  const h=W.createElement
  return h('div',{className:'pb-wayback'},
    tab&&h('button',{type:'button',className:'pb-return',onClick:()=>Gb(()=>pkTravel(trail,false)),
      'aria-keyshortcuts':'Alt+,','aria-label':caption,title:(local?t('恢复本章查找前的选区和阅读位置','Restore position before search'):t('返回查找前的页面 · ','Return to previous page · ')+tab.name)+' · Alt+,'},
      h('span',{'aria-hidden':true},'←'),h('span',{className:'pb-back-label'},caption)),
    next&&h('button',{type:'button',className:'pb-forward',onClick:()=>Gb(()=>pkTravel(trail,true)),
      'aria-keyshortcuts':'Alt+.','aria-label':ahead,title:ahead+' · Alt+.'},
      h('span',{className:'pb-forward-label'},t('前进','Forward')),h('span',{'aria-hidden':true},'→')),
    canResume&&h('button',{type:'button',className:'pb-return pb-resume',onClick:resume,'aria-label':t('查找结果','Results'),
      title:t('回到上次查找的位置 · Ctrl+Shift+F','Return to the last search · Ctrl+Shift+F')},
      h(hr,{size:13,'aria-hidden':true}),h('span',{className:'pb-result-label'},t('查找结果','Results'))))
}

async function pkOpenHit(session,item,current,close,t,passage=null){
  const startingTab=Y.getState().activeTabId
  const {tab,draft,source}=await pkReadHit(session,item,current)
  if(passage)pkCheckPassage(source,item.hit,passage)
  if(!current()||!z(session,Q8())||Y.getState().activeTabId!==startingTab)throw Error('STALE')
  pkFlushBodies()
  const now=pkFindTab(session,item.id)
  if(now!==tab||now&&(now.content??draft.content).replace(/\r\n?/gu,'\n')!==source)throw Error('STALE')
  const filePath=u6({kind:'draft',id:item.id})
  if(tab&&tab.filePath!==filePath)throw Error('STALE')
  const state=Y.getState()
  const origin=state.tabs.find(t=>t.id===startingTab)
  const trail=X8.getState().pkTrail
  const previous=pkReturnTab(trail,state,session)?trail:null
  const from=tab?.id!==startingTab?pkCurrentSpot(origin):null
  if(!tab&&state.tabs.some(x=>N(x.projectKey,session.projectPath)&&x.filePath===filePath))throw Error('STALE')
  const ticket=++ex
  if(tab)pkPlaces.delete(tab.id)
  // A lookup started in focus mode keeps the layout and line widths.
  // Its return action lives in the compact header while the tabs are hidden.
  if(!X8.getState().focus)Z8()
  X8.setState({sheet:null})
  if(tab)state.setActiveTab(tab.id)
  else state.openFile({id:filePath,name:Yb(item.number,item.title,t),type:'chapter',filePath,content:draft.content,
    savedContent:draft.content,draftId:draft.id,chapterNumber:item.number,draftStatus:draft.status,
    projectKey:session.projectPath,projectSessionLease:session.leaseId})
  const target=pkFindTab(session,item.id)
  if(!target)throw Error('STALE')
  pkRecordJump(previous,origin,target,session,from)
  close()
  const valid=()=>z(session,Q8())&&tx()===ticket&&Y.getState().activeTabId===target.id&&!X8.getState().pkFind
  pkAfterDialog(last=>{
    if(!valid())return
    const pages=[...document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')].filter(e=>e.getClientRects().length)
    const view=pages.length===1?Ud.findFromDOM(pages[0]):null
    if(!view||view.destroyed||view.state.doc.toString()!==source){
      if(!last)return false
      Z.warning(t('已打开章节，当前视图无法定位。','Chapter opened. This view cannot select the match.'))
      return
    }
    if(view.composing||document.querySelector('[role="dialog"]'))return
    if(origin?.id===target.id){
      const spot=pkJumpSpot(view,target,source,item.hit)
      if(spot)pkRecordJump(previous,origin,target,session,spot)
    }
    view.dispatch({selection:{anchor:item.hit.from,head:item.hit.to},effects:Ud.scrollIntoView(item.hit.from,{y:'center'}),userEvent:'select.search'})
    view.focus()
  },1,45)
}


function PkBookFind(){
  const query=X8(s=>s.pkFind),session=query?.session
  const active=X(e=>e.currentProject)
  const last=W.useRef(null)
  const visible=session&&z(session,B(active))
  W.useLayoutEffect(()=>{
    const stop=Y.subscribe((state,old)=>{
      const marker=X8.getState().pkFindJump
      if(marker&&(state.activeTabId!==old.activeTabId&&state.activeTabId!==marker.tab||
         !state.tabs.some(row=>row.id===marker.tab&&row.draftId===marker.draft)))
        X8.setState({pkFindJump:null})
      const lastTrail=X8.getState().pkTrail
      if(!lastTrail)return
      const trail=state.tabs===old.tabs?lastTrail:pkTrimTrail(lastTrail,state)
      if(trail!==lastTrail)X8.setState({pkTrail:trail})
      if(!trail)return
      if(state.activeTabId!==old.activeTabId||!pkReturnTab(trail,state,Q8())&&!pkReturnTab(trail,state,Q8(),true))
        X8.setState({pkTrail:null})
    })
    return ()=>{stop();if(X8.getState().pkTrail||X8.getState().pkFindJump)X8.setState({pkTrail:null,pkFindJump:null})}
  },[])
  W.useEffect(()=>{
    const key=e=>{
      if(!e.defaultPrevented&&e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&
         (e.code==='Comma'||e.code==='Period'||e.key===','||e.key==='.')&&!gA(e)&&!vA()&&!Y3.getState().settingsOpen&&
         e.target?.closest?.('.stage-ch-prose .cm-content,.pb-wayback button')){
        const state=X8.getState(),forward=e.code==='Period'||e.key==='.'
        if(!state.pkFind&&pkReturnTab(state.pkTrail,Y.getState(),Q8(),forward)){
          e.preventDefault();e.stopPropagation()
          if(!e.repeat)Gb(()=>pkTravel(state.pkTrail,forward))
          return
        }
      }
      if(!e.defaultPrevented&&!gA(e)&&e.ctrlKey&&e.shiftKey&&!e.altKey&&!e.metaKey&&fA(e,'f')&&!vA()&&Q8()){
        e.preventDefault();e.stopPropagation()
        if(!e.repeat)Gb(pkFindOpen)
      }
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  },[])
  W.useLayoutEffect(()=>{
    if(last.current&&!z(last.current.session,B(active)))last.current=null
    const marker=X8.getState().pkFindJump
    if(marker&&!z(marker.session,B(active)))X8.setState({pkFindJump:null})
    const trail=X8.getState().pkTrail
    if(trail&&!z(trail.session,B(active)))X8.setState({pkTrail:null})
    if(session&&!visible)X8.setState({pkFind:null})
  },[session,visible,active])
  return visible?W.createElement(PkFindPanel,{session,last,context:query.context,key:session.leaseId}):null
}


export function addBookSearch(items){
  const ui='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(ui).toString('utf8'))
  const anchor='function nae({theme:e}){'
  edit(anchor,[pkBookHit,pkFindContext,pkFindOpen,pkFindOwnsTab,pkFindTab,pkFindBounds,pkFindBooks,pkReadHit,pkNextHit,
    pkChapterLink,pkReturnTab,pkRecordJump,PkSingleTabReturn,pkJumpSpot,pkCurrentSpot,pkRestoreSpot,pkTrimTrail,pkMoveTrail,pkTravel,
    pkShowActiveTab,PkBookReturn,pkOpenHit,PkBookFind,...bookContext,...bookPanel].join('\n')+'\n'+anchor)
  edit('(0,W.useEffect)(()=>{s.current?.querySelector(`[aria-selected="true"]`)?.parentElement?.scrollIntoView({block:`nearest`,inline:`nearest`})},[t])',
    '(0,W.useLayoutEffect)(()=>pkShowActiveTab(s.current),[t,e.length])')
  const topbar='(0,G.jsx)(ej,{}),t&&(0,G.jsx)(V,'
  edit(topbar,'!t&&G.jsx(PkSingleTabReturn,{}),'+topbar)
  const tabMenu='(0,G.jsx)(DX,{tabs:a,activeTabId:v?.id??null,onSelect:_,onCloseMany:g})'
  edit(tabMenu,'G.jsx(PkBookReturn,{}),'+tabMenu)
  const focusExit='(0,G.jsxs)(V,{variant:`secondary`,size:`sm`,"aria-label":o(`退出沉浸写作`,`Exit focus mode`)'
  edit(focusExit,'G.jsx(PkBookReturn,{}),'+focusExit)
  const menu='{id:"check-prose",label:f("本章查错…","Manuscript check…")'
  edit(menu,'{id:"book-search",label:f("全书查找…","Find in book…"),disabled:!!u||!!a.mergeData,onSelect:()=>pkFindOpen()},'+menu)
  const actions='aA(`action`,{id:`focus`,label:t(`沉浸写作`,`Focus mode`)'
  edit(actions,'aA("action",{id:"book-search",label:t("全书查找","Find in book"),meta:"Ctrl Shift F",keywords:"搜索全书 全文搜索 搜索正文 查找正文 search manuscript",run:()=>Gb(pkFindOpen)}),'+actions)
  const palette='(0,G.jsx)(bA,{mode:s,items:C,container:l,onClose:ne})'
  edit(palette,palette+',!a&&G.jsx(PkBookFind,{})')
  items.set(ui,Buffer.from(result()))
}
