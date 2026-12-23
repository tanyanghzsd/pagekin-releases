// The editor, book search and this viewer all use offsets into the same LF
// text. Count nonblank manuscript lines like the on-device prose checker.
// Build the neighboring views in one pass and retain only clipped excerpts.
function pkBookPassages(source,hits){
  if(!hits.length||hits.length>32)throw Error('STALE')
  const views=[],prev=[]
  let n=0,next=0
  const piece=(line,hit,tail=false)=>{
    let start=line.from,end=line.to
    if(hit){
      start=Math.max(start,hit.from-350)
      end=Math.min(end,hit.to+450)
    }else if(tail)start=Math.max(start,end-400)
    else end=Math.min(end,start+400)
    if(start>line.from&&/[\uDC00-\uDFFF]/u.test(source[start]))start--
    if(end<line.to&&/[\uDC00-\uDFFF]/u.test(source[end]))end++
    return {n:line.n,text:source.slice(start,end),left:start>line.from,right:end<line.to,
      a:hit?hit.from-start:null,b:hit?hit.to-start:null}
  }
  for(const m of source.matchAll(/[^\n]+/gu)){
    if(!/\S|\uFEFF/u.test(m[0]))continue
    const line={n:++n,from:m.index,to:m.index+m[0].length}
    const plain=piece(line,null)
    for(let i=views.length-1;i>=0&&views[i].n>=n-3;i--)views[i].rows.push(plain)
    while(next<hits.length&&hits[next].from<line.to){
      const hit=hits[next++]
      if(!Number.isSafeInteger(hit.from)||!Number.isSafeInteger(hit.to)||hit.from<line.from||
        hit.to>line.to||hit.to<=hit.from)throw Error('STALE')
      views.push({n,rows:[...prev,piece(line,hit)]})
    }
    if(next===hits.length&&n>=views.at(-1).n+3)break
    prev.push(line.to-line.from>400?piece(line,null,true):plain)
    if(prev.length>3)prev.shift()
  }
  if(next!==hits.length)throw Error('STALE')
  return structuredClone(views)
}

// A preview is valid for browsing in this one open panel only. Opening a
// manuscript goes through a fresh pkReadHit and checks every displayed row.
function pkCheckPassage(source,hit,preview){
  if(!preview)return
  const [fresh]=pkBookPassages(source,[hit])
  if(JSON.stringify(fresh)!==JSON.stringify(preview))throw Error('STALE_PASSAGE')
}

async function pkReadPassage(session,item,which,live,cache){
  const current=()=>live()&&z(session,Q8())
  if(!current()||!Number.isSafeInteger(which)||which<0||which>=item.hit.count)throw Error('STALE')
  let group=cache.current
  if(!group||!z(session,group.session)||group.id!==item.id||group.term!==item.term||
    group.version!==item.version||group.status!==item.status||!group.items[which-group.first]){
    const first=Math.max(0,Math.min(which-8,item.hit.count-32))
    group={session,id:item.id,version:item.version,status:item.status,term:item.term,first}
    const {source}=await pkReadHit(session,item,current,group)
    if(!current())throw Error('STALE')
    group.views=pkBookPassages(source,group.items)
    cache.current=group
  }
  const i=which-group.first
  if(!group.items[i]||!group.views[i])throw Error('STALE')
  return {hit:group.items[i],passage:group.views[i]}
}

// Only scroll the text container, never the outer dialog. Follow wrapping
// changes until a reader interacts with this particular pane.
function pkTrackMatch(root,mark){
  const center=()=>{
    const rect=mark.getBoundingClientRect()
    root.scrollTop+=rect.top-root.getBoundingClientRect().top+(Math.min(rect.height,40)-root.clientHeight)/2
  }
  const watch=new ResizeObserver(center)
  const events=new AbortController()
  const stop=()=>{watch.disconnect();events.abort()}
  for(const type of ['pointerdown','wheel','touchstart','keydown'])
    root.addEventListener(type,stop,{capture:true,passive:true,signal:events.signal})
  center()
  watch.observe(root)
  for(const row of root.children)watch.observe(row)
  return stop
}

function PkPassage({passage,t,open,step,which,count,busy}){
  const h=W.createElement
  const box=W.useRef(null)
  W.useLayoutEffect(()=>{
    const root=box.current
    if(!root)return
    root.focus({preventScroll:true})
    const mark=root.querySelector('mark')
    if(!mark)return
    return pkTrackMatch(root,mark)
  },[passage])
  const key=e=>{
    if(e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||gA(e.nativeEvent))return
    if(!['Enter','ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault();e.stopPropagation()
    if(busy)return
    if(e.key==='Enter'){if(!e.repeat)open();return}
    const target=which+(e.key==='ArrowLeft'?-1:1)
    if(target>=0&&target<count)step(target)
  }
  return h('div',{className:'pb-passage',ref:box,tabIndex:0,role:'region',onKeyDown:key,
    'aria-keyshortcuts':'ArrowLeft ArrowRight Enter','aria-label':t('上下文，第 '+passage.n+' 段','Context, paragraph '+passage.n)},
    passage.rows.map(row=>{
      const active=row.n===passage.n
      return h('p',{key:row.n,'data-active':active||undefined},
        h('span',{className:'pb-line-no','aria-hidden':true},row.n),
        h('span',{className:'pb-line-text'},row.left?'…':'',
          active?h(W.Fragment,null,row.text.slice(0,row.a),h('mark',null,row.text.slice(row.a,row.b)),row.text.slice(row.b)):row.text,
          row.right?'…':''))
    }))
}

export const bookContext=[pkBookPassages,pkCheckPassage,pkReadPassage,pkTrackMatch,PkPassage]
