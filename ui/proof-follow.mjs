// Use the editor's selection at the instant of the command. No old text or
// offsets are used to select a result after the writer edits the manuscript.
function pkProofStep(items,range,direction,place=null){
  if(!items.length)return null
  const {from,to}=range
  const exact=x=>x.from===from&&x.to===to
  let at=place&&place.from===from&&place.to===to?items.findIndex(x=>exact(x)&&x.kind===place.kind):-1
  if(at<0&&from!==to)at=items.findIndex(exact)
  if(!direction&&at>=0)return {item:items[at],index:at,wrapped:false}
  const back=direction<0
  let index=at>=0?at+(back?-1:1):back?items.findLastIndex(x=>x.to<=from):items.findIndex(x=>x.from>=to)
  const wrapped=index<0||index>=items.length
  if(wrapped)index=back?items.length-1:0
  return {item:items[index],index,wrapped}
}

function pkProofMark(session,id,choice,filter,x){
  return {session,id,choice,filter,from:x.from,to:x.to,kind:x.kind}
}

function pkProofSpot(x,index,total,wrap=0){
  return {index,total,wrap,kind:x.kind,n:x.n,sign:x.kind==='unclosed'||x.kind==='stray'?x.info:''}
}

// A list request and an explicit step have different needs. A step within
// the local-only groups never has to load the previous chapter or word list.
async function pkProofRows(source,{session,chapter,choice,filter},live){
  const all=filter==='all',terms=filter==='blocked'||filter==='advisory'
  const [prior,words]=await Promise.all([
    choice&&chapter>1&&(all||filter==='previous')?pkPreviousProse(session,chapter,true):null,
    all||terms?pkProjectTerms(session,source):null
  ])
  if(!live())return null
  const local=terms?[]:pkInspectProse(source,prior?.content||'',prior).issues
  if(all)return local.concat(words.issues).sort((a,b)=>a.from-b.from)
  return (terms?words.issues:local).filter(x=>x.kind===filter)
}

// Immutable editor documents make a small position index safe for local
// checks. Never reuse results that depend on rules or other chapters.
async function pkProofPageRows(doc,guide,live,cache){
  const local=['repeat','placeholder','hidden','stray','unclosed'].includes(guide.filter)
  if(!live())return null
  if(local&&cache.current?.filter===guide.filter&&cache.current.doc.deref()===doc)return cache.current.rows
  const rows=await pkProofRows(doc.toString(),guide,live)
  if(!rows||!live())return null
  if(!local||rows.length>30000)return rows
  const list=rows.map(({kind,n,from,to,info})=>({kind,n,from,to,info}))
  cache.current={doc:new WeakRef(doc),filter:guide.filter,rows:list}
  return list
}

function pkProofOwner(guide,refNode,tab){
  const state=Y.getState(),session=Q8()
  const live=state.tabs.find(x=>x.id===tab.id)
  if(!session||!z(guide.session,session)||state.activeTabId!==tab.id||!live||
     live.draftId!==guide.id||live.filePath!==tab.filePath||live.projectKey!==tab.projectKey||
     !N(tab.projectKey,session.projectPath))return null
  const view=pkLiveEditor(refNode)
  return view&&!view.destroyed&&view===guide.editor.deref()?view:null
}

function pkProofShort(filter,t){
  switch(filter){
    case 'blocked':return t('禁用词','Blocked')
    case 'advisory':return t('用词','Terms')
    case 'placeholder':return t('占位','Placeholders')
    case 'hidden':return t('异常字符','Characters')
    case 'repeat':return t('本章重复','Repeats')
    case 'previous':return t('前章重复','Previous')
    case 'stray':return t('缺左符号','Closing marks')
    case 'unclosed':return t('缺右符号','Open marks')
    default:return t('全部','All')
  }
}

function PkProofFollow({guide,tab,refNode,open,close,disabled}){
  const h=W.createElement,t=P(s=>s.text)
  const [spot,show]=W.useState(guide.spot),[busy,wait]=W.useState(false)
  const pending=W.useRef(null),command=W.useRef(null),cache=W.useRef(null)
  W.useLayoutEffect(()=>{show(guide.spot);wait(false);cache.current=null},[guide])
  const cancel=()=>{
    const events=pending.current
    if(!events)return
    pending.current=null
    events.abort()
    wait(false)
  }
  const step=async direction=>{
    const editor=pkProofOwner(guide,refNode,tab)
    if(!editor||disabled||vA()||editor.composing||pending.current)return
    const {selection,doc}=editor.state
    if(selection.ranges.length!==1){show({multiple:true});return}
    const events=new AbortController()
    pending.current=events
    wait(true)
    const watch={signal:events.signal,passive:true,capture:true}
    for(const name of ['pointerdown','wheel','touchstart','keydown','beforeinput','compositionstart','paste','cut','drop'])
      window.addEventListener(name,cancel,watch)
    window.addEventListener('blur',cancel,{signal:events.signal})
    document.addEventListener('visibilitychange',cancel,watch)
    const live=()=>pending.current===events&&!vA()&&pkProofOwner(guide,refNode,tab)===editor&&
      !editor.composing&&editor.state.doc===doc&&editor.state.selection.eq(selection)
    try{
      const rows=await pkProofPageRows(doc,guide,live,cache)
      if(!rows||!live())return
      const next=pkProofStep(rows,selection.main,direction,guide.places.get(doc))
      if(!next){
        guide.places.delete(doc)
        show({empty:true})
        editor.focus()
        return
      }
      const {item,index,wrapped}=next
      cancel()
      if(!pkSelectRange(editor,doc.length,item)){show({error:true});return}
      guide.places.set(doc,pkProofMark(guide.session,guide.id,guide.choice,guide.filter,item))
      show(pkProofSpot(item,index,rows.length,wrapped?(direction<0?-1:1):0))
    }catch{if(pending.current===events)show({error:true})}
    finally{if(pending.current===events)cancel()}
  }
  W.useLayoutEffect(()=>{
    command.current=disabled?null:step
    if(disabled)cancel()
  })
  W.useLayoutEffect(()=>{
    const editor=guide.editor.deref()
    if(!editor)return
    const changed=edited=>{
      if(edited)cache.current=null
      cancel()
      show(null)
    }
    pkProofViews.set(editor,changed)
    const hotkey=e=>{
      if(e.key!=='F7'||!command.current||e.altKey||e.ctrlKey||e.metaKey||gA(e)||editor.composing||
        !editor.contentDOM.contains(e.target)||vA()||!pkProofOwner(guide,refNode,tab))return
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)command.current(e.shiftKey?-1:1)
    }
    editor.contentDOM.addEventListener('keydown',hotkey,true)
    return ()=>{
      if(pkProofViews.get(editor)===changed)pkProofViews.delete(editor)
      editor.contentDOM.removeEventListener('keydown',hotkey,true)
      pending.current?.abort()
      pending.current=null
    }
  },[guide])
  const name=pkProofShort(guide.filter,t)
  const detail=spot?.kind?pkProofShort(spot.kind,t)+(spot.sign?' '+spot.sign:''):name
  const text=busy?t('核对中…','Checking…'):spot?.error?t('读取失败，可重试','Could not read. Retry.'):
    spot?.multiple?t('请保留一个选区','Use one selection'):
    spot?.empty?(guide.filter==='all'?t('本章暂无提示','No findings'):t('本类暂无提示','No matches here')):
    (spot?.wrap===1?t('回到开头','First'):spot?.wrap===-1?t('回到末尾','Last'):detail)+
      (spot?.total?' '+(spot.index+1)+' / '+spot.total:'')
  const move=(dir,title,shortcut,icon)=>h('button',{type:'button',className:'pm-step',disabled:disabled||busy,
    'aria-label':title,'aria-keyshortcuts':shortcut,title:title+' · '+shortcut,onClick:()=>step(dir)},
    h('span',{'aria-hidden':true},icon),h('span',{className:'pm-step-text'},title))
  return h('div',{className:'pm-follow',role:'group','aria-label':t('连续查错','Review findings')},
    h('button',{type:'button',className:'pm-list',title:t('打开本章查错列表','Open manuscript check'),disabled,
      onClick:()=>{cancel();open()}},t('查错列表','Findings')),
    h('span',{className:'pm-progress',role:'status',title:spot?.n?t('第 '+spot.n+' 段','Paragraph '+spot.n)+' · '+detail+' · '+name:text},text),
    move(-1,t('上一处','Previous'),'Shift+F7','↑'),move(1,t('下一处','Next'),'F7','↓'),
    h('button',{type:'button',className:'pm-end',title:t('结束连续查错','End navigation'),
      'aria-label':t('结束连续查错','End navigation'),onClick:()=>{cancel();close()}},'×'))
}

export const proofFollowHelpers=['const pkProofViews=new WeakMap();',pkProofStep,pkProofMark,pkProofSpot,pkProofRows,pkProofPageRows,pkProofOwner,pkProofShort,PkProofFollow]
