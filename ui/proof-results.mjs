// Page the results, not the manuscript. The current editor owns a WeakMap
// keyed by immutable CodeMirror documents. Never persist text or findings.
function pkProofResume(place,session,id,choice,issues){
  if(!place||place.id!==id||place.choice!==choice||!z(session,place.session))return null
  const item=issues.find(x=>x.from===place.from&&x.to===place.to&&x.kind===place.kind)
  if(!item)return null
  return {item,filter:place.filter===item.kind?item.kind:'all'}
}

function pkProofGroups(rows,cross){
  const starts=cross?.issues&&new Set(cross.issues.map(x=>x.from))
  const issues=starts?[...rows.filter(x=>x.kind!=='previous'||!starts.has(x.from)),...cross.issues].sort((a,b)=>a.from-b.from):rows
  const groups=new Map([['all',issues]])
  for(const x of issues){
    if(!groups.has(x.kind))groups.set(x.kind,[])
    groups.get(x.kind).push(x)
  }
  return groups
}

function PkProofFilters({groups,filter,select,label,t,target='.pm-issue',disabled=false}){
  const h=W.createElement
  const down=e=>{
    if(e.key!=='ArrowDown'||gA(e.nativeEvent)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    e.preventDefault();e.stopPropagation()
    const panel=e.currentTarget.closest('.pm-panel')
    const item=panel.querySelector('[data-picked] '+target)||panel.querySelector(target)
    item?.focus({preventScroll:true})
    item?.scrollIntoView({block:'nearest'})
  }
  return h('div',{className:'po-row pm-filters'},...[...groups].map(([k,rows])=>
    h('button',{type:'button',key:k,className:'po-btn'+(k===filter?' po-active':''),'aria-pressed':k===filter,
      disabled,onClick:()=>select(k),onKeyDown:down},(k==='all'?t('全部','All'):label(k))+' '+rows.length)))
}
function usePkProofPage(total,start,target){
  const [pointer,pick]=W.useState(Math.max(0,start)),size=24
  const picked=Math.max(0,Math.min(total-1,pointer))
  const page=Math.floor(picked/size),first=page*size
  const root=W.useRef(null),pending=W.useRef(start)
  const focus=(index,block='nearest')=>{
    const el=root.current?.querySelector('[data-index="'+index+'"] '+target)
    if(!el)return
    el.focus({preventScroll:true})
    const row=el.closest('.pm-hidden-row')||el
    row.scrollIntoView({block,inline:'nearest'})
  }
  // The dialog mounts through a portal. Focus only after its rows exist.
  const mount=W.useCallback(node=>{
    root.current=node
    if(node&&pending.current>=0){
      const index=pending.current
      pending.current=-1
      focus(index,'center')
    }
  },[page])
  const go=index=>{
    if(index<0||index>=total)return
    const next=Math.floor(index/size)
    if(page===next)focus(index)
    else{pending.current=index;pick(index)}
  }
  const key=(e,index)=>{
    if(gA(e.nativeEvent)){if(e.key==='Enter'||e.key===' ')e.preventDefault();return}
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    const dest={ArrowUp:index-1,ArrowDown:index+1,Home:0,End:total-1,
      PageUp:Math.max(index-size,0),PageDown:Math.min(index+size,total-1)}[e.key]
    if(!Number.isInteger(dest))return
    e.preventDefault();e.stopPropagation()
    go(dest)
  }
  return {size,first,picked,pick,go,key,mount,root}
}

function PkProofPages({pager,total,t,filters,hidden=false,disabled=false}){
  const h=W.createElement,{size,first,picked,go}=pager
  const btn=(txt,fn,off)=>h('button',{type:'button',className:'po-btn',onClick:fn,disabled:off||disabled},txt)
  return total>size&&h('div',{className:'pm-stick'},h('div',{className:'pm-pages'},
      h('button',{className:'po-btn pm-top',type:'button',disabled,onClick:filters,title:hidden?t('返回选择区','Back to selection options'):t('返回筛选，按 ↓ 继续核对','Back to filters. Press ↓ to resume.')},hidden?t('选择 ↑','Select ↑'):t('筛选 ↑','Filters ↑')),
      h('span',{role:'status'},t('第 '+(first+1)+'–'+Math.min(total,first+size)+' 处','Results '+(first+1)+'–'+Math.min(total,first+size))),
      h('small',null,hidden?t('↑ ↓ 逐条核对 · 空格勾选','↑ ↓ to review · Space to select'):t('↑ ↓ 逐条核对 · 回车定位','↑ ↓ to review · Enter to locate')),
      h('div',{className:'pm-switch'},
        btn(t('上一页','Prev'),()=>go(first-size),first===0),
        h(PkBookMatchNumber,{which:picked,count:total,t,go:disabled?()=>{}:go,key:picked,busy:disabled}),
        btn(t('下一页','Next'),()=>go(first+size),first+size>=total))))
}

function PkProofResults({state,groups,filter,label,t,jump,origin,busy,remember}){
  const h=W.createElement
  const items=groups.get(filter)||groups.get('all')
  const [start]=W.useState(()=>state.resume?.filter===filter?items.indexOf(state.resume.item):-1)
  const pager=usePkProofPage(items.length,start,'.pm-issue')
  const {first,picked,pick,key,mount,root,size}=pager,total=items.length
  const line=(n,pair)=>pair?t('第 '+n+'–'+(n+1)+' 段','Paragraphs '+n+'–'+(n+1)):t('第 '+n+' 段','Paragraph '+n)
  const card=(x,i)=>{
    const index=first+i,pair=x.last>x.n
    const detail=x.earlier?t('第 '+x.earlier.number+' 章','Chapter '+x.earlier.number+', ')+line(x.earlier.n,pair):x.kind==='repeat'||x.kind==='previous'?(x.kind==='previous'?t('前章','Previous '):'')+line(x.info,pair):x.info
    const part=pkProofExcerpt(state.source,x)
    const excerpt=part.text??h(W.Fragment,null,part.left,h('mark',null,part.match),part.right)
    const keep=()=>{pick(index);remember(x)}
    const hit=h('button',{type:'button',className:'pm-issue','aria-keyshortcuts':'ArrowUp ArrowDown PageUp PageDown Home End',
      onClick:()=>{keep();jump(x)},onKeyDown:e=>key(e,index)},
      h('span',{className:'pm-label'},[line(x.n,pair),label(x.kind),detail].filter(Boolean).join(' · ')),
      h('span',{className:'pm-excerpt'},excerpt),h('span',{className:'pm-go'},t('定位 ↗','Locate ↗')))
    return h('div',{className:'pm-result',key:x.kind+'-'+x.from+'-'+x.to,'data-index':index,
      'data-picked':index===picked&&(start>=0||total>size)?'':undefined,onFocus:keep},
      hit,x.earlier&&h('button',{type:'button',className:'po-btn pm-first',disabled:busy,onClick:()=>{keep();origin(x.earlier)}},t('原章 ↗','Source ↗')),x.origin&&
      h('button',{type:'button',className:'po-btn pm-first',onClick:()=>{keep();jump(x.origin)}},t('首处 ↗','First ↗')))
  }
  const filters=()=>{
    const panel=root.current?.closest('.pm-panel')
    panel?.querySelector('.pm-filters .po-active')?.focus({preventScroll:true})
    panel?.closest('.pi-dialog-body')?.scrollTo({top:0})
  }
  return h(W.Fragment,null,
    h(PkProofPages,{pager,total,t,filters}),
    h('div',{className:'pm-cards',ref:mount},...items.slice(first,first+size).map(card)))
}
export const proofResultHelpers=[pkProofResume,pkProofGroups,PkProofFilters,usePkProofPage,PkProofPages,PkProofResults]
