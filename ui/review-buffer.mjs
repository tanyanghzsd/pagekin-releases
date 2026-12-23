import {pagekinEditor} from './finalization-main.mjs'
import {reviewHistorySource} from './review-history.mjs'

// A report stays disposable when its tab closes. Navigation between open
// chapters must not discard a half-typed author note or turn it into a
// confirmed snapshot. Keep only form values and view state, never a view.
function pkNoteKey(tab,review,raw,cycle){
  const session=Q8()
  if(!session||!tab||!Number.isSafeInteger(tab.draftId)||!Number.isSafeInteger(review)||!raw||
     !N(session.projectPath,tab.projectKey)||tab.projectSessionLease!=null&&session.leaseId!==tab.projectSessionLease||
     cycle?.restoredHistory||Oie(raw))return null
  return {id:tab.id,chapter:tab.chapterNumber,file:tab.filePath,draft:tab.draftId,project:tab.projectKey,
    session,review,raw,cycle:JSON.stringify(cycle??null)}
}

function pkNoteSame(key,row){
  return !!key&&!!row&&key.id===row.id&&key.chapter===row.chapterNumber&&key.file===row.filePath&&
    key.draft===row.draftId&&key.project===row.projectKey&&
    (row.projectSessionLease==null||key.session.leaseId===row.projectSessionLease)
}

function pkNoteRecall(key){
  if(!key)return null
  const entry=pkNoteTabs.get(key.id)
  if(!entry)return null
  const old=entry.key
  return old.draft===key.draft&&old.chapter===key.chapter&&old.file===key.file&&old.project===key.project&&
    z(old.session,key.session)&&old.review===key.review&&old.raw===key.raw&&old.cycle===key.cycle?entry:null
}

function pkNotePrune(tabs){
  if(!pkNoteTabs.size)return
  const open=new Map(tabs.map(row=>[row.id,row]))
  for(const [id,{key}] of pkNoteTabs)if(!pkNoteSame(key,open.get(id)))pkNoteTabs.delete(id)
}

// Don't let visiting a long series of reviewed chapters retain every raw
// report. Only navigation-only slots are evicted. Keep edited forms for
// the lifetime of the matching open tab and project lease.
function pkKeepNoteForm(key,place,patch){
  pkNoteTabs.delete(key.id)
  pkNoteTabs.set(key.id,{key,place,patch})
  let recent=0,length=0
  for(const [id,row] of [...pkNoteTabs].reverse()){
    if(row.patch)continue
    recent++
    length+=row.key.raw.length+row.key.cycle.length
    if(recent>12||length>2000000)pkNoteTabs.delete(id)
  }
}

function usePkNoteDraft(tab,review,raw,cycle){
  const key=W.useMemo(()=>pkNoteKey(tab,review,raw,cycle),
    [tab.id,tab.projectKey,tab.filePath,tab.draftId,tab.chapterNumber,tab.projectSessionLease,review,raw,cycle])
  const [first]=W.useState(()=>pkNoteRecall(key))
  const place=W.useRef(first?.place.current??null)
  const revision=W.useRef(first?.patch?.revision??0)
  const link=W.useRef(first?.patch?.link?.current??null)
  const [track]=W.useState(()=>first?.patch?.track??pkNewReviewHistory())
  const touch=()=>{revision.current++}
  return {key,place,revision,link,touch,track,initial:first?.patch}
}

function usePkKeepNotes(tabId,buffer,items,guidance,editing,confirmed){
  const {key,place,revision,link,track}=buffer
  W.useLayoutEffect(()=>{
    if(!key){pkNoteTabs.delete(tabId);return}
    const state=Y.getState()
    if(!z(key.session,Q8())||state.activeTabId!==key.id||
        !pkNoteSame(key,state.tabs.find(t=>t.id===key.id)))return
    const patch=track.token||track.future.length?{items,guidance,revision:revision.current,link,confirmed,editing,track}:null
    pkKeepNoteForm(key,place,patch)
  },[tabId,key,place,revision,link,track,items,guidance,editing,confirmed])
}

export function addReviewBuffer(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const start='function Hre({reportText:e,draftPath:t,chapterNumber:n,chapterDir:r,projectKey:i,reviewId:a,initialSnapshot:o,cycle:s}){'
  const code=[pkNoteKey,pkNoteSame,pkNoteRecall,pkNotePrune,pkKeepNoteForm,usePkNoteDraft,usePkKeepNotes].join('\n')
  const cleanup='Y.subscribe((next,prev)=>{if(next.tabs!==prev.tabs)pkNotePrune(next.tabs)});\n'+
    'X.subscribe((next,prev)=>{if(prev.currentProject&&!z(B(prev.currentProject),B(next.currentProject)))pkNoteTabs.clear()});\n'
  edit(start,'const pkNoteTabs=new Map();\n'+code+'\n'+reviewHistorySource+'\n'+cleanup+start.replace('cycle:s','cycle:s,pkTab')+
    'const pkBuffer=usePkNoteDraft(pkTab,a,e,s);const [pkReset,pkRemount]=W.useState(0);')
  edit('switching:k,whileSwitching:te},f.sessionKey)','switching:k,whileSwitching:te},f.sessionKey+JSON.stringify([e.id,e.draftId,e.projectSessionLease,d?.cycle??null]))')
  edit('S=Hre({reportText:s?.report','S=Hre({pkTab:t,reportText:s?.report')
  edit('pkNotePlace=W.useRef(null),N=Oie(s?.report)','pkNotePlace=S.pkNotePlace,N=Oie(s?.report)')
  edit('useState)(()=>r$(l.issues,o,s))','useState)(()=>pkBuffer.initial?.items??r$(l.issues,o,s))')
  edit('useState)(()=>o?.authorGuidance??``)','useState)(()=>pkBuffer.initial?.guidance??o?.authorGuidance??``)')
  edit('useState)(()=>!o||!n$(a))','useState)(()=>pkBuffer.initial?.editing??(!o||!n$(a)))')
  edit('useState)(()=>o&&n$(a)?{reviewSourceId:a,content:e,snapshot:o}:null)',
    'useState)(()=>pkBuffer.initial?.confirmed??(o&&n$(a)?{reviewSourceId:a,content:e,snapshot:o}:null))')
  const keep='A=!!(t&&r);return(0,W.useEffect)(()=>{if(o||!t||!r||!n$(a))'
  edit(keep,keep.replace(';return',';usePkKeepNotes(pkTab.id,pkBuffer,u,f,g,m);'+
    'const pkEdits=pkReviewControls(pkBuffer,u,f,g,b||S||w,(items,text,editing,place)=>{'+
    'if(place!==undefined){pkBuffer.place.current=place;pkRemount(n=>n+1)}'+
    'd(items);p(text);_(editing);y(null)},c);return'))
  // A delayed read of a confirmed checklist must not replace newer input.
  edit('c&&c.sourceReviewId===a&&(d(r$([],c,s))','c&&c.sourceReviewId===a&&!pkBuffer.revision.current&&(d(r$([],c,s))')
  edit('items:u,authorGuidance:f,setAuthorGuidance:p,confirmed:m,editingChecklist:g,setEditingChecklist:_,',
    'items:u,authorGuidance:f,...pkEdits,confirmed:m,editingChecklist:g,pkNotePlace:pkBuffer.place,pkNoteDirty:!!(g&&(pkBuffer.key?pkBuffer.track.token:pkBuffer.revision.current)),setEditingChecklist:_,')
  const source=result(),from=source.indexOf('updateItem:(e,t)=>{d(n=>n.map('),to=source.indexOf('confirmChecklist:async()=>{',from)
  if(from<0||to<=from||to-from>600||!source.slice(from,to).includes('addAuthorItem:'))throw Error('Unexpected review form')
  edit(source.slice(from,to),'')
  const confirm='confirmChecklist:async()=>{if(!t||!r)return y(c('
  edit(confirm,confirm.replace('if(!t','pkBuffer.track.group=false;const pkAt=pkBuffer.revision.current;if(!t'))
  const saved='let b={reviewSourceId:v.id,content:m,snapshot:d};return h(b),_(!1),y(null),b'
  edit(saved,'if(pkBuffer.revision.current!==pkAt)return y(c("确认时意见有改动，请核对后重新确认。","The notes changed during confirmation. Check them and confirm again.")),null;'+
    'Object.assign(pkBuffer.track,pkNewReviewHistory());pkBuffer.link.current=null;'+saved)
  const sheet='function JH({open:e,title:t,subtitle:n,closeLabel:r,onClose:i,tabs:a,footer:o,wide:s,children:c})'
  edit(sheet,sheet.replace('children:c','children:c,pkHistory'))
  edit('onKeyDown:e=>{e.key===`Escape`&&(e.stopPropagation(),i())},children:[(0,G.jsxs)(`header`,{className:`pi-sheet-head`',
    'onBlurCapture:pkHistory?.boundary,onKeyDown:e=>{if(pkHistory)pkReviewHistoryKey(e,pkHistory);e.key===`Escape`&&(e.stopPropagation(),i())},children:[(0,G.jsxs)(`header`,{className:`pi-sheet-head`')
  const subtitle='className:`pi-sheet-sub`,children:n})]}),'
  edit(subtitle,subtitle+'pkHistory&&G.jsx(PkReviewHistory,{controls:pkHistory}),')
  edit('footer:s?void 0:(0,G.jsxs)(`div`,{className:`stage-ch-sheet-foot`,','pkHistory:s?null:e.history,footer:s?void 0:(0,G.jsxs)(`div`,{className:`stage-ch-sheet-foot`,')
  const caption='c.length>5?i("整份报告已勾选","Checked across report")'
  edit(caption,'e.pkNoteDirty?i("未确认 · 关闭标签后清除","Unconfirmed · cleared on tab close"):'+caption)
  items.set(file,Buffer.from(result()))
}
