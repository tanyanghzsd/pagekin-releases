// Edits retain the previous immutable item references. A plain text run
// only keeps its starting value. No editor, event or DOM node is retained.
function pkNewReviewHistory(){
  return {past:[],future:[],token:0,group:false}
}

function pkReviewWeight(frame){
  const {items,guidance}=frame.data
  let weight=items.length*5+guidance.length+32
  for(const row of items)if(frame.kind==='restore'||row.id===frame.id){
    weight+=(row.description?.length||0)+(row.category?.length||0)+(row.quote?.length||0)
    if(frame.kind!=='restore')break
  }
  return weight
}

function pkReviewPush(list,frame){
  frame.weight=pkReviewWeight(frame)
  list.push(frame)
  let sum=0
  // Keep the most recent change even for a single very large report.
  for(let i=list.length-1;i>=0;i--){
    sum+=list[i].weight
    if(i<list.length-1&&(sum>2000000||list.length-i>40)){
      list.splice(0,i+1)
      break
    }
  }
}

function pkReviewRecord(track,kind,id,data,version,time){
  const text=['category','description','quote','guidance'].includes(kind)
  const last=track.past.at(-1)
  const group=text&&track.group&&last?.kind===kind&&last.id===id&&time>=last.time&&time-last.time<=1200
  if(group)last.time=time
  else pkReviewPush(track.past,{data,kind,id,time,token:track.token})
  track.token=version
  track.group=text
  track.future.length=0
}

function pkReviewReplay(track,redo,current){
  const source=redo?track.future:track.past
  const entry=source.pop()
  if(!entry)return null
  const {kind,id}=entry
  pkReviewPush(redo?track.past:track.future,{data:current,kind,id,token:track.token})
  track.token=entry.token
  track.group=false
  return entry
}

function pkReviewPlace(entry){
  const place={...entry.data.place},id=entry.id
  if(entry.kind==='guidance')return {...place,reveal:'guidance'}
  if(!id)return place
  const items=entry.data.items
  if(!items.some(row=>row.id===id))return place
  const result=pkNoteFilter(items,place.term??'',place.scope??'all',id)
  const index=result.rows.findIndex(row=>row.id===id)
  if(index<0)return place
  if(['description','category','quote'].includes(entry.kind)){
    place.edits=new Set(place.edits)
    place.edits.add(id)
  }
  return {...place,page:place.single?index:Math.floor(index/10),reveal:id,held:result.held}
}

function pkReviewActionLabel(kind,t){
  switch(kind){
    case 'remove':return t('移除意见','removing a note')
    case 'add':return t('添加意见','adding a note')
    case 'decision':return t('更改选择','changing a decision')
    case 'severity':return t('更改严重程度','changing severity')
    case 'category':return t('编辑分类','editing a category')
    case 'quote':return t('编辑原文引用','editing a quote')
    case 'description':return t('编辑意见','editing a note')
    case 'guidance':return t('编辑总体指导','editing guidance')
    case 'restore':return t('使用暂存','using saved notes')
    default:return t('清单操作','checklist changes')
  }
}

function pkReviewHistoryKey(e,controls){
  if(!controls||e.defaultPrevented||e.altKey||!(e.ctrlKey||e.metaKey)||gA(e.nativeEvent)||
    e.target.closest('input,textarea,select,[contenteditable=true],[role=textbox]'))return
  const key=e.key.toLowerCase()
  if(key!=='z'&&(key!=='y'||e.shiftKey))return
  e.preventDefault()
  e.stopPropagation()
  if(e.repeat)return
  const redo=key==='y'||e.shiftKey
  if(controls.move(redo))e.currentTarget.querySelector(redo?'[data-redo-note]':'[data-undo-note]')?.focus({preventScroll:true})
}

function PkReviewHistory({controls}){
  const t=P(x=>x.text),h=W.createElement
  const button=redo=>{
    const step=redo?controls.next:controls.previous
    const disabled=!step||controls.blocked
    const name=(redo?t('重做','Redo '):t('撤销','Undo '))+pkReviewActionLabel(step?.kind,t)
    return h('button',{type:'button','aria-label':name,title:name,'aria-disabled':disabled,
      tabIndex:disabled?-1:0,'data-redo-note':redo||undefined,'data-undo-note':!redo||undefined,
      onClick:()=>!disabled&&controls.move(redo)},
      h('svg',{width:17,height:17,viewBox:'0 0 20 20',fill:'none',stroke:'currentColor',
        strokeWidth:1.65,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},
        h('path',{transform:redo?'translate(20 0) scale(-1 1)':undefined,d:'M7.5 3 3 7.5 7.5 12 M3.5 7.5 H12a5 5 0 0 1 5 5 V16'})))
  }
  return h('div',{className:'pn-history',role:'group','aria-label':t('审稿清单编辑','Review checklist edits')},button(false),button(true))
}

function pkReviewControls(buffer,items,guidance,editing,blocked,apply,t){
  const {key,track,place,revision}=buffer
  const current=()=>({items,guidance,editing,place:place.current})
  const change=(kind,id,rows,text=guidance)=>{
    if(key)pkReviewRecord(track,kind,id,current(),revision.current+1,performance.now())
    buffer.touch()
    apply(rows,text,true,kind==='restore'?null:undefined)
  }
  const history=key?{
    previous:track.past.at(-1),next:track.future.at(-1),blocked,
    boundary:()=>{track.group=false},
    move:redo=>{
      if(blocked||!pkChecklistActive(key))return false
      const entry=pkReviewReplay(track,redo,current())
      if(!entry)return false
      buffer.touch()
      apply(entry.data.items,entry.data.guidance,entry.data.editing,pkReviewPlace(entry))
      return true
    }
  }:null
  return {
    history,
    restore:(rows,text)=>change('restore',null,rows,text),
    setAuthorGuidance:value=>{if(value!==guidance)change('guidance',null,items,value)},
    updateItem:(id,patch)=>{
      const row=items.find(x=>x.id===id)
      if(!row||row.severity==='pass'||Object.keys(patch).every(field=>patch[field]===row[field]))return
      change('severity' in patch?'severity':Object.keys(patch)[0],id,items.map(x=>x===row?{...row,...patch}:x))
    },
    removeItem:id=>{
      if(items.some(x=>x.id===id&&x.origin==='author'))change('remove',id,items.filter(x=>x.id!==id))
    },
    addAuthorItem:()=>{
      let n=items.filter(x=>x.origin==='author').length
      const start='author-'+Date.now()+'-'
      while(items.some(x=>x.id===start+(n+1)))n++
      const id=start+(n+1)
      change('add',id,[...items,{id,reviewItemIndex:items.length,category:t('作者补充','Author note'),
        severity:'warning',description:'',decision:'apply',origin:'author'}])
    }
  }
}

export const reviewHistorySource=[pkNewReviewHistory,pkReviewWeight,pkReviewPush,pkReviewRecord,pkReviewReplay,
  pkReviewPlace,pkReviewActionLabel,pkReviewHistoryKey,PkReviewHistory,pkReviewControls].join('\n')
