// Renderer source. Only presentation preferences are kept here. Reading a
// preview is opt-in and still flows through the original capability checks.
function pkUseSetting(key,allowed,initial){
  const storage='pagekin:layout:'+key
  const [value,set]=W.useState(()=>{
    try{const stored=localStorage.getItem(storage);if(allowed.includes(stored))return stored}catch{}
    return initial
  })
  return [value,next=>{
    if(!allowed.includes(next))return
    set(next)
    try{localStorage.setItem(storage,next)}catch{}
  }]
}
function PkGlyph({name,size=18}){
  const h=W.createElement
  const paths={
    books:'M4 3h4v18H4zM11 3h3v18h-3zM16 5l3-1 3 15-3 1z',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    list:'M4 5h1M4 12h1M4 19h1M9 5h12M9 12h12M9 19h12',
    find:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5',
    prev:'M14.5 5l-7 7 7 7',next:'M9 5l7 7-7 7',arrow:'M4 12h16m-6-6 6 6-6 6',close:'M6 6l12 12M6 18 18 6',
    map:'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15',
    setup:'M4 6h9m5 0h2M4 12h2m5 0h9M4 18h9m5 0h2M15.5 3.5a2.5 2.5 0 1 0 .01 5 2.5 2.5 0 0 0-.01-5M8.5 9.5a2.5 2.5 0 1 0 .01 5 2.5 2.5 0 0 0-.01-5M15.5 15.5a2.5 2.5 0 1 0 .01 5 2.5 2.5 0 0 0-.01-5',
    architecture:'M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
    blueprint:'M4 4h16v16H4zM4 10h16m-9 0v10M7 7h1',
    manuscript:'M14 6l4 4-2 7-13 4 4-13zM3 21l7-7M17 3l4 4M12 12a1.4 1.4 0 1 0 .01 0',
    panel:'M3 4h18v16H3zM13 4v16M16 8h2M16 11h2',
    book:'M12 6C8 3 5 4 2 4.5v15C6 18 9 18 12 20c3-2 6-2 10-.5v-15C19 4 16 3 12 6v14',
    cast:'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 21a8 7 0 0 1 16 0M18 5a4 4 0 0 1 0 6M20 15q2 2 2 5',
    mark:'M6 20V4h12v16l-6-5z',
    check:'M4 12l5 5L20 6',sort:'M6 3v18m-3-3 3 3 3-3M12 6h9m-9 6h7m-7 6h4',
    bars:'M3 19V9m4 10V5m5 14v-6m5 6V4m4 15V9',
    compass:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0m-6-4-2.6 5.4L8 16l2.6-5.4z'
  }
  return h('svg',{viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]}))
}
function pkIconButton(icon,label,onClick,options={}){
  const h=W.createElement
  return h('button',{type:'button',className:'pk-icon',title:label,'aria-label':label,onClick,...options},h(PkGlyph,{name:icon}))
}
function pkUseShelf(books){
  const [view,setView]=pkUseSetting('shelf',['grid','list'],'grid')
  const [order,setOrder]=pkUseSetting('order',['recent','name'],'recent')
  const [query,setQuery]=W.useState('')
  const search=W.useRef(null)
  const term=cA(query)
  const visible=books.filter(x=>!term||cA(x.name).includes(term))
  if(order==='name')visible.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}))
  // Sorting and searching must not recolor the covers.
  const prints=new Map(books.map((x,i)=>[x.id,i%8]))
  return {view,setView,order,setOrder,query,setQuery,visible,prints,search}
}
function PkShelfTools({shelf:s}){
  const h=W.createElement,t=P(e=>e.text),list=s.view==='list'
  return h('div',{className:'pk-shelf-tools'},
    h('label',{className:'pk-library-find'},h(PkGlyph,{name:'find',size:16}),
      h('input',{type:'text',ref:s.search,'aria-label':t('筛选书架','Filter shelf'),value:s.query,placeholder:t('查找作品','Filter books'),
        onChange:e=>s.setQuery(e.target.value),
        onKeyDown:e=>{
          if(e.nativeEvent.isComposing||e.keyCode===229)return
          if(e.key==='Escape'&&s.query){e.stopPropagation();e.preventDefault();s.setQuery('')}
          if(['Enter','ArrowDown'].includes(e.key)&&s.visible.length){
            e.preventDefault()
            const el=e.currentTarget.closest('.stage-shelf').querySelector('.stage-book-cover')
            el?.focus()
            if(e.key==='Enter'&&!e.repeat)el?.click()
          }
        }}),
      s.query&&pkIconButton('close',t('清空书名','Clear search'),()=>{s.setQuery('');s.search.current?.focus()})),
    h('label',{className:'pk-order'},h(PkGlyph,{name:'sort',size:16}),
      h('select',{'aria-label':t('书架排序','Sort shelf'),value:s.order,onChange:e=>s.setOrder(e.target.value)},
        h('option',{value:'recent'},t('最近打开','Recent')),h('option',{value:'name'},t('按书名','Title')))),
    h('div',{className:'pk-switch'},
      pkIconButton('grid',t('封面视图','Covers'),()=>s.setView('grid'),{'aria-pressed':!list}),
      pkIconButton('list',t('列表视图','List'),()=>s.setView('list'),{'aria-pressed':list})))
}
function PkNoBooks({shelf}){
  const t=P(x=>x.text),h=W.createElement
  return h('div',{className:'pk-no-books',role:'status'},t('没有找到这部作品','No matching books'),
    h('button',{type:'button',onClick:()=>{shelf.setQuery('');shelf.search.current?.focus()}},t('查看全部','Show all')))
}
function pkShelfArrows(e){
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.nativeEvent.isComposing)return
  const covers=Array.from(e.currentTarget.closest('.stage-shelf-grid').querySelectorAll('.stage-book-cover'))
  const i=covers.indexOf(e.currentTarget)
  const cols=covers.findIndex(c=>c.offsetTop+c.parentElement.offsetTop>covers[0].offsetTop+covers[0].parentElement.offsetTop+5)
  const line=cols<1?covers.length:cols
  const next={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i+line,ArrowUp:i-line,Home:0,End:covers.length-1}[e.key]
  if(next===undefined)return
  e.preventDefault()
  covers[next]?.focus()
  covers[next]?.click()
}
function PkOpenBook({book,open}){
  const t=P(e=>e.text)
  return pkIconButton('arrow',t('打开《'+book.name+'》','Open “'+book.name+'”'),open,{className:'pk-icon pk-book-open'})
}
function PkLastBook({book,date}){
  const h=W.createElement,t=P(e=>e.text)
  return h('section',{className:'stage-ov pk-last'},h('p',{className:'stage-eyebrow'},t('最近打开','Last opened')),
    h('h2',{className:'stage-ov-title',title:book.name},book.name),
    h('p',{className:'stage-ov-meta'},date),
    h('div',{className:'pk-last-actions'},
      h(V,{variant:'primary',size:'lg',className:'stage-ov-primary',onClick:book.onOpen},t('打开作品','Open book'),h(PkGlyph,{name:'arrow'})),
      h('button',{className:'pk-more',type:'button',onClick:book.onPreview},t('查看进度','View progress'))))
}
function PkTurnBook({books,which,select}){
  const h=W.createElement,t=P(e=>e.text),i=books.indexOf(which)
  return h('div',{className:'pk-turn'},
    pkIconButton('prev',t('上一本','Previous book'),()=>select(books[(i+books.length-1)%books.length])),
    h('span',null,String(i+1).padStart(2,'0'),' / ',String(books.length).padStart(2,'0')),
    pkIconButton('next',t('下一本','Next book'),()=>select(books[(i+1)%books.length])))
}
function PkShelfHead(){
  const t=P(e=>e.text)
  return W.createElement('h1',{className:'pk-library-heading'},t('我的书房','Library'))
}
// Keep a route back to the selected book even on the last row of a long shelf.
function PkShelfPreview({book}){
  const h=W.createElement,t=P(e=>e.text),marker=W.useRef(null)
  const [away,setAway]=W.useState(false)
  W.useEffect(()=>{
    const root=marker.current?.closest('.stage-lib')
    const hero=root?.querySelector('.pk-panorama')
    if(!hero)return
    const observe=new IntersectionObserver(([entry])=>setAway(!entry.isIntersecting),{root})
    observe.observe(hero)
    return ()=>observe.disconnect()
  },[])
  return h('span',{className:'pk-return-hero',ref:marker,hidden:!book||!away},
    book&&away&&h('button',{type:'button',className:'pk-more',
      title:t('查看《'+book.name+'》的进度','Preview “'+book.name+'”'),onClick:()=>{
        const root=marker.current.closest('.stage-lib')
        root.scrollTop=0
        root.querySelector('.stage-ov-primary')?.focus({preventScroll:true})
      }},'↑ ',t('概览','Preview'),h('span',null,book.name)))
}
