import {pagekinEditor} from './finalization-main.mjs'

// A chapter jump must have a complete, unambiguous number. Never treat
// titles with embedded numbers, or incomplete input, as a numeric command.
export function pkChapterNumber(text) {
  const m=/^(?:第|chapter|ch\.?)?(\d{1,16}|[零〇一二两三四五六七八九十百千]{1,16})章?$/.exec(text.normalize('NFKC').toLowerCase().replace(/\s+/gu,''))
  if(!m)return null
  const raw=m[1].replaceAll('〇','零').replaceAll('两','二')
  const cn='零一二三四五六七八九'
  if(!/[十百千]/.test(raw)){
    const n=Number(raw.replace(/[零一二三四五六七八九]/gu,c=>String(cn.indexOf(c))))
    return Number.isSafeInteger(n)&&n>0?n:null
  }
  let n=0,unit=10000,digit=0,gap=false
  for(const c of raw){
    const next=({千:1000,百:100,十:10})[c]
    if(next){
      if(next>=unit||(!digit&&!(next===10&&!n))||gap&&next*10===unit)return null
      n+=(digit||1)*next
      unit=next;digit=0;gap=false
    }else if(c==='零'){
      if(!n||digit||gap||unit<=10)return null
      gap=true
    }else{
      if(digit)return null
      digit=cn.indexOf(c)
    }
  }
  if(gap&&!digit||digit&&!gap&&unit>10)return null
  return n+digit
}

// One index per open palette and item list. Labels, status and cast cards
// are immutable for that list. No titles or action callbacks in global state.
function pkSearchIndex(items) {
  const common=new Map()
  const normalize=text=>{
    if(!text)return ''
    let value=common.get(text)
    if(value===undefined){value=cA(text);common.set(text,value)}
    return value
  }
  return {items,entries:items.map(row=>{
    const label=cA(row.label)
    return {row,label,title:row.pkTitle?cA(row.pkTitle):label,meta:normalize(row.meta),keywords:normalize(row.keywords)}
  })}
}

function pkLookup(items,text,mode,index) {
  const query=cA(text)
  if(!query)return items.filter(row=>mode!=='chapters'||row.group==='chapter')
  const chapter=pkChapterNumber(query)
  const groups=new Map(oA.map(name=>[name,[[],[],[],[]]]))
  const entries=index?.items===items?index.entries:pkSearchIndex(items).entries
  for(const {row,title,label,meta,keywords} of entries){
    if(mode==='chapters'&&row.group!=='chapter')continue
    const buckets=groups.get(row.group)
    if(chapter!==null&&row.chapter===chapter)buckets[0].push(row)
    else if(title===query||label===query||meta===query)buckets[1].push(row)
    else if(title.startsWith(query)||label.startsWith(query))buckets[2].push(row)
    else if(label.includes(query)||title.includes(query)||meta.includes(query)||keywords.includes(query))buckets[3].push(row)
  }
  // Keep group DOM order and keyboard order identical. Exact matches outrank
  // fragments, so the cast entry 林溪 comes before the chapter 林溪的信.
  const score=group=>group.findIndex(bucket=>bucket.length)
  return [...groups.values()].filter(g=>score(g)>=0).sort((a,b)=>score(a)-score(b)).flat(2)
}

function pkCastItems(cards,session,translate) {
  const counts=new Map(),descriptions=new Map()
  const summary=c=>Array.from(c.background?.trim().split(/\r?\n/)[0]||'').slice(0,24).join('')
  for(const c of cards){
    counts.set(c.name,(counts.get(c.name)||0)+1)
    const key=c.name+'\0'+summary(c)
    descriptions.set(key,(descriptions.get(key)||0)+1)
  }
  return cards.flatMap((card,index)=>{
    if(!card.name?.trim())return []
    const id=Z9(card,index)
    const {zhCN,enUS}=I9(card.role),role=translate(zhCN,enUS)
    const hint=summary(card)
    const extra=counts.get(card.name)>1?(hint?' · '+hint:'')+(descriptions.get(card.name+'\0'+hint)>1?' #'+(index+1):''):''
    return [aA('reference',{id:'pk-cast-'+id,label:card.name+extra,pkTitle:card.name,meta:role,run:()=>Gb(()=>{
      const state=fS.getState()
      if(!$(session)||!z(state.dataProjectSession,session)||state.loadingProjectSession||state.lastError||state.identityBusy)return
      const current=state.characters.find((v,i)=>Z9(v,i)===id)
      if(!current||current.name!==card.name||!card.characterId&&current!==card)return
      state.setSelectedId(id)
      fS.setState({pkJump:{session,id}})
      x8('character-editor',translate('角色名单','Cast'),'character')
    })})]
  })
}

function pkUseResults(items,text,mode,translate) {
  const available=mode!=='chapters'&&!!text.trim()&&items.some(x=>x.id==='characters')
  const session=fS(s=>available&&s.loaded&&!s.loadingProjectSession&&!s.lastError&&!s.identityBusy?s.dataProjectSession:null)
  const cards=fS(s=>session?s.characters:null)
  const cast=W.useMemo(()=>session&&cards&&$(session)?pkCastItems(cards,session,translate):[],[session,cards,translate])
  const pool=W.useMemo(()=>cast.length?items.concat(cast):items,[items,cast])
  const searching=!!text.trim()
  const index=W.useMemo(()=>searching?pkSearchIndex(pool):null,[pool,searching])
  return W.useMemo(()=>pkLookup(pool,text,mode,index),[pool,text,mode,index])
}

// A selected card may be on a later page, or hidden behind a roster filter.
// Only a deliberate palette jump is allowed to replace that filter.
function pkUseCastJump(cards,setQuery,setPage,ready) {
  const jump=fS(s=>s.pkJump)
  W.useLayoutEffect(()=>{
    if(!jump||!ready)return
    const state=fS.getState()
    if(jump!==state.pkJump)return
    fS.setState({pkJump:null})
    if(!$(jump.session)||!z(state.dataProjectSession,jump.session)||state.selectedId!==jump.id)return
    const index=cards.findIndex((c,i)=>Z9(c,i)===jump.id)
    if(index<0)return
    setQuery('')
    setPage(Math.floor(index/Iq))
    requestAnimationFrame(()=>{
      if($(jump.session)&&fS.getState().selectedId===jump.id)
        document.querySelector('.cast-row[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
    })
  },[jump,ready,cards,setQuery,setPage])
}

export function addQuickSearch(items){
  const ui='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(ui).toString('utf8'))
  const anchor=result().indexOf('cA=e=>e.toLocaleLowerCase().replace(')
  const end=result().indexOf('var dA=navigator.userAgent.includes(',anchor)
  if(anchor<0||end<anchor||end-anchor>1200)throw Error('Unexpected search matcher')
  edit(result().slice(anchor,end),'cA=e=>e.normalize("NFKC").toLowerCase().replace(/\\s+/gu,"");\n'+
    [pkSearchIndex,pkLookup,pkCastItems,pkUseResults,pkUseCastJump].join('\n')+'\n')
  edit('l=(0,W.useMemo)(()=>uA(t,i,e),[t,i,e])','l=pkUseResults(t,i,e,r)')
  edit('v=e===`chapters`?[`chapter`]:oA;return','v=[..._.keys()];return')
  // The palette keeps focus in its input. Home and End still edit the
  // query, Ctrl+Home/End still select the first and last results.
  edit('e.key===`End`&&e.ctrlKey?t:null;n!==null&&l.length>0?',
    'e.key===`End`&&e.ctrlKey?t:!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&["PageUp","PageDown"].includes(e.key)?pkIndexMove(e.key,f,l.length,p.current?.clientHeight||0,36):null;n!==null&&l.length>0?')
  edit('className:`stage-palette-foot`,"aria-hidden":`true`,children:[',
    'className:`stage-palette-foot`,"aria-hidden":`true`,children:['+
    'l.length>1&&G.jsx("span",{className:"pk-palette-count",children:(f+1)+" / "+l.length}),'+
    'l.length>12&&G.jsxs("span",{className:"pk-palette-page",children:[G.jsx("kbd",{children:"PgUp"}),G.jsx("kbd",{children:"PgDn"}),r("翻页","Page")]}),')
  edit('chapter:e.number,label:e.title?', 'chapter:e.number,pkTitle:e.title,label:e.title?')
  edit('return{currentProject:i,characters:a,dataReady:l,loadingProjectKey:s,lastError:c,searchQuery:e,',
    'pkUseCastJump(a,t,r,l);return{currentProject:i,characters:a,dataReady:l,loadingProjectKey:s,lastError:c,searchQuery:e,')
  edit('输入章号或标题，例如 3`,`Type a chapter number or title, e.g. 3','按章号、标题或状态查找，如第十二章、待审稿`,`Search by number, title or status')
  edit('className:`stage-palette-option`,onPointerMove:', 'className:`stage-palette-option`,"data-kind":e.chapter!==void 0?"chapter":e.id.startsWith("pk-cast-")?"cast":void 0,onPointerMove:')
  edit('className:`stage-palette-no`,"aria-hidden":e.chapter===void 0,children:e.chapter??``','className:`stage-palette-no`,"aria-hidden":!0,children:``')
  items.set(ui,Buffer.from(result()))
}
