function pkDirectoryRows(chapters,phase,query){
  const term=cA(query),number=term?pkChapterNumber(term):null
  const matches=[]
  for(const chapter of chapters){
    if(phase==='saved'?!(chapter.savedMerges||chapter.savedNotes):phase==='notes'?!chapter.savedNotes:
       phase==='running'?!chapter.running:phase!=='all'&&chapter.phase!==phase)continue
    if(chapter.number===number)matches.unshift(chapter)
    else if(!term||cA(chapter.title).includes(term))matches.push(chapter)
  }
  return matches
}

function pkIndexMove(key,at,length,height,rowHeight=30){
  if(!length||at<0||at>=length)return null
  const page=Math.max(1,Math.floor(height/rowHeight)-1)
  switch(key){
    case 'ArrowUp':return Math.max(0,at-1)
    case 'ArrowDown':return Math.min(length-1,at+1)
    case 'PageUp':return Math.max(0,at-page)
    case 'PageDown':return Math.min(length-1,at+page)
    case 'Home':return 0
    case 'End':return length-1
    default:return null
  }
}

// Restore the top visible chapter even if the status filter has changed
// while browsing the complete directory.
function pkIndexScroll(rows,place){
  const i=place.top==null?-1:rows.findIndex(row=>row.number===place.top)
  return i<0?place.scroll:i*30+place.scroll%30
}

function pkIndexReveal(box,button,center=false){
  const rect=box.getBoundingClientRect(),row=button.getBoundingClientRect()
  const y=row.top-rect.top
  if(center)box.scrollTop+=y-(rect.height-row.height)/2
  else if(y<0)box.scrollTop+=y
  else if(row.bottom>rect.bottom)box.scrollTop+=row.bottom-rect.bottom
}

function pkIndexEdge(active,list){
  const y=active*30-list.scrollTop
  return y+30<=0?-1:y>=list.clientHeight?1:0
}

function pkIndexEntry(box,at,count){
  const first=Math.ceil(box.scrollTop/30),last=Math.floor((box.scrollTop+box.clientHeight)/30)-1
  return at>=first&&at<=last?at:Math.max(0,Math.min(first,count-1))
}

function PkChapterIndex({chapters,number,visit}){
  const h=W.createElement,t=P(s=>s.text)
  const [open,expand]=W.useState(false),[query,search]=W.useState(''),[phase,filter]=W.useState('all')
  const box=W.useRef(null),input=W.useRef(null),trigger=W.useRef(null),selected=W.useRef(null)
  const [cursor,point]=W.useState(null),[edge,mark]=W.useState(0),[peek,save]=W.useState(null)
  const pending=W.useRef(null),fit=W.useRef(null),previous=W.useRef(null),inspecting=!!peek
  const counts=W.useMemo(()=>{
    const result={all:chapters.length,saved:0,notes:0,running:0}
    for(const row of chapters){
      result[row.phase]=(result[row.phase]||0)+1
      if(row.running)result.running++
      if(row.savedMerges||row.savedNotes)result.saved++
      if(row.savedNotes)result.notes++
    }
    return result
  },[chapters])
  const rows=W.useMemo(()=>inspecting?chapters:pkDirectoryRows(chapters,phase,query),[chapters,phase,query,inspecting])
  const active=rows.findIndex(row=>row.number===number)
  const current=active<0?chapters.find(row=>row.number===number):rows[active]
  const pointer=cursor==null?-1:rows.findIndex(row=>row.number===cursor)
  const tabStop=pointer>=0?pointer:active<0||query.trim()&&!inspecting?0:active
  const clear=()=>{pending.current=null;point(null);save(null)}
  const reset=()=>{clear();search('');filter('all')}
  const close=()=>{reset();expand(false);trigger.current?.focus({preventScroll:true})}
  const saved=()=>{
    clear()
    search('')
    if(!inspecting&&phase==='saved'){close();return}
    filter('saved')
    expand(true)
    input.current?.focus()
  }
  const node=i=>box.current?.querySelector('[aria-posinset="'+(i+1)+'"] > .stage-chapter')
  const focusRow=(button,center=false)=>{
    button.focus({preventScroll:true})
    pkIndexReveal(box.current,button,center)
    if(!edge&&!inspecting&&active>=0){
      const side=pkIndexEdge(active,box.current)
      if(side){fit.current=button;mark(side)}
    }
  }
  const go=(i,center=false)=>{
    if(!rows[i])return
    const target=node(i)
    if(target){focusRow(target,center);return}
    // Pin an offscreen row in the next render before moving focus. No
    // timer or stale keyboard command can outlive the current list.
    pending.current={number:rows[i].number,center}
    point(rows[i].number)
  }
  const locate=()=>{
    if(!current||!box.current)return
    if(active>=0){go(active,true);return}
    const scroll=box.current.scrollTop
    save({top:rows[Math.floor(scroll/30)]?.number,scroll,cursor,total:rows.length})
    pending.current={number,center:true}
    point(number)
  }
  const resume=()=>{
    if(!peek)return
    pending.current={restore:peek}
    point(peek.cursor)
    save(null)
  }
  W.useLayoutEffect(()=>{if(open)input.current?.focus({preventScroll:true})},[open])
  W.useLayoutEffect(()=>{
    // A newly visible locator takes one row away from the viewport. Fit
    // the keyboard target again, without following later manual scrolling.
    if(!edge||!fit.current)return
    const item=fit.current
    fit.current=null
    if(item===document.activeElement&&box.current?.contains(item))pkIndexReveal(box.current,item)
  },[edge])
  W.useLayoutEffect(()=>{
    const list=box.current,was=previous.current
    previous.current={number,open,query,phase,inspecting}
    if(!list||pending.current)return
    const changed=!was||was.query!==query||was.phase!==phase||was.open!==open||was.inspecting!==inspecting
    if(changed){
      if(!selected.current||query.trim()&&!inspecting)list.scrollTop=0
      else pkIndexReveal(list,selected.current,true)
      return
    }
    // A matching chapter can be hundreds of rows into the same search.
    // Keep the result in place, including when opening it from another tab.
    if(was.number!==number&&selected.current){
      if(!list.contains(document.activeElement))point(number)
      pkIndexReveal(list,selected.current)
    }
  },[number,active,open,query,phase,inspecting])
  W.useLayoutEffect(()=>{
    const request=pending.current
    if(!request||!box.current)return
    pending.current=null
    if(request.restore){
      box.current.scrollTop=pkIndexScroll(rows,request.restore)
      input.current?.focus({preventScroll:true})
    }else if(pointer>=0&&cursor===request.number){
      const target=node(pointer)
      if(target)focusRow(target,request.center)
    }
  })
  W.useLayoutEffect(()=>{
    const list=box.current
    if(!list)return
    if(active<0||inspecting){mark(0);return}
    const refresh=()=>mark(pkIndexEdge(active,list))
    const observer=new ResizeObserver(refresh)
    observer.observe(list)
    list.addEventListener('scroll',refresh,{passive:true})
    refresh()
    return ()=>{observer.disconnect();list.removeEventListener('scroll',refresh)}
  },[active,inspecting,rows.length])
  const keys=e=>{
    if(gA(e.nativeEvent)){
      if(e.target.matches('.stage-chapter')&&['Enter',' '].includes(e.key))e.preventDefault()
      return
    }
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return
    if(e.key==='Escape'&&open){
      e.preventDefault();e.stopPropagation();inspecting?resume():close()
    }else if(e.target===input.current&&rows.length&&['Enter','ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();e.stopPropagation()
      if(e.key==='Enter'){if(!e.repeat)visit(rows[0].number)}
      else go(e.key==='ArrowUp'?rows.length-1:pkIndexEntry(box.current,tabStop,rows.length))
    }else if(e.target.matches('.stage-chapter')){
      const at=Number(e.target.parentElement.getAttribute('aria-posinset'))-1
      const next=pkIndexMove(e.key,at,rows.length,box.current.clientHeight)
      if(next==null)return
      e.preventDefault();e.stopPropagation()
      if(!at&&e.key==='ArrowUp'&&input.current)input.current.focus({preventScroll:true})
      else go(next)
    }
  }
  const label=t('章节目录','Chapters'),toggle=inspecting?t('返回上次筛选','Restore filters'):open?t('清除并收起筛选','Clear and close filters'):t('搜索或筛选章节','Search or filter chapters')
  const names={all:t('全部','All'),saved:t('已暂存','Saved'),notes:t('审稿暂存','Saved notes'),running:t(...wA)}
  const phases=['all','saved',...(counts.notes||phase==='notes'?['notes']:[]),'running','merge','draft','reviewed','revised','todo','final']
  const chapter=(row,index)=>{
    const current=row.number===number
    const name=row.title||Jb(row.number,t)
    const savedLabel=row.savedMerges?t('已暂存 '+row.savedMerges+' 份修稿',row.savedMerges+' saved'):null
    const noteLabel=row.savedNotes?t('有暂存清单','Saved review notes'):null
    const canCompare=!current&&!!row.draft
    const compareLabel=t('对照已存稿 · Shift + 单击','Compare saved text · Shift + click')
    const compare=e=>e.currentTarget.closest('.stage-frame')?.querySelector('.stage-ch:has(.pk-desk-switch)')?.pkCompareChapter?.(row.number)
    const title=[Jb(row.number,t),row.title,t(...CA[row.phase]),row.running?t(...wA):null,savedLabel,noteLabel].filter(Boolean).join(' · ')
    return h('button',{type:'button',ref:current?selected:null,className:'stage-chapter','data-phase':row.phase,
      tabIndex:index===tabStop?0:-1,onFocus:()=>point(row.number),'aria-keyshortcuts':'ArrowUp ArrowDown PageUp PageDown Home End',
      'data-saved':row.savedMerges||undefined,'data-notes':row.savedNotes||undefined,title,'aria-label':title,'aria-current':current?'page':undefined,
      onKeyDown:e=>{
        if(canCompare&&e.shiftKey&&e.key==='Enter'&&!gA(e.nativeEvent)&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
          e.preventDefault()
          if(!e.repeat)compare(e)
        }
      },
      onClick:e=>{
        if(canCompare&&(e.shiftKey||e.target.closest('.pk-side-read'))){compare(e);return}
        visit(row.number)
      }},
      h('span',{className:'stage-chapter-no'},row.number),
      h('span',{className:'stage-chapter-title'},name),
      (savedLabel||noteLabel)&&!row.running?h('span',{className:'stage-chapter-status pk-index-mark'},
        savedLabel?t('已暂存','Saved'):t('有清单','Notes')):h(jA,{row,text:t}),
      canCompare&&h('span',{className:'pk-side-read',title:compareLabel,'aria-hidden':true,'data-label':t('对照','Read')}))
  }
  return h(W.Fragment,null,
    h('div',{className:'pk-index-head',onKeyDown:keys},
      h('span',null,label),
      !!counts.saved&&h('button',{type:'button',className:'pk-index-saved',onClick:saved,'aria-pressed':!inspecting&&phase==='saved',
        title:t('筛选有暂存清单或合并进度的章节','Show saved review notes or merge choices')},t('暂存 ','Saved '),counts.saved),
      h('button',{type:'button',className:'pk-index-toggle',ref:trigger,title:toggle,'aria-label':toggle,'aria-expanded':open&&!inspecting,
        onClick:inspecting?resume:open?close:()=>expand(true)},h('svg',{viewBox:'0 0 20 20',width:17,height:17,fill:'none',stroke:'currentColor',strokeWidth:1.65,strokeLinecap:'round','aria-hidden':true},
          open&&!inspecting?h('path',{d:'M5 5l10 10M15 5L5 15'}):h(W.Fragment,null,h('circle',{cx:8.5,cy:8.5,r:5.7}),h('path',{d:'M13 13l4.5 4.5'}))))),
    h('div',{className:'stage-chapters',onKeyDown:keys},
      open&&!inspecting&&h('div',{className:'pk-index-controls'},
        h('input',{ref:input,type:'search',value:query,'aria-label':t('搜索章号或标题','Chapter number or title'),
          placeholder:t('章号或标题','Number or title'),onChange:e=>{point(null);search(e.target.value)}}),
        h('div',null,h('select',{value:phase,'aria-label':t('筛选写作进度','Chapter status'),onChange:e=>{point(null);filter(e.target.value)}},
          phases.map(key=>h('option',{key,value:key,disabled:!counts[key]&&phase!==key},
            names[key]??t(...CA[key]),' · ',counts[key]||0))),
          h('span',{role:'status'},t(rows.length+' 章',rows.length+' ch.')))),
      h('div',{className:'pk-index-scroll',ref:box,role:rows.length?'list':undefined,'aria-label':label},
        rows.length?h(iA,{items:rows,current:active,pkPin:pointer,rowHeight:30,itemKey:row=>row.number,presentation:true,className:'stage-chapter-list',children:chapter}):
        h('div',{className:'pk-index-empty'},h('span',null,t('没有匹配的章节','No chapters found')),
          h('button',{type:'button',onClick:()=>{reset();input.current?.focus()}},t('清除筛选','Clear filters')))),
      inspecting?h('button',{type:'button',className:'pk-index-return',onClick:resume,
        title:t('返回上次筛选 · Esc','Restore filters · Esc')},h('span',{'aria-hidden':true},'←'),t('返回筛选','Back to filters'),
        h('small',null,t(peek.total+' 章',peek.total+' ch.'))):
      current&&(active<0||!!edge)&&h('button',{type:'button',className:'pk-index-return',onClick:locate,
        title:(active<0?t('暂时查看全部章节','Show all temporarily'):label)+' · '+Jb(number,t)+' '+current.title},
        h('span',{'aria-hidden':true},active<0?'◎':edge<0?'↑':'↓'),t('定位第 '+number+' 章','Find Ch. '+number),
        h('small',null,current.title))))
}

export function addDirectory(edit,result){
  const start='h&&(0,G.jsx)(`div`,{className:`stage-chapters`'
  const code=result(),a=code.indexOf(start),b=code.indexOf(',c>0&&l&&',a)
  if(a<0||b<=a||b-a>1400)throw Error('Unexpected chapter directory')
  edit(code.slice(a,b),'h&&G.jsx(PkChapterIndex,{chapters:t,number:p,visit:a},Q8()?.projectId)')
  const anchor='var MA=(0,W.memo)(function({stages:e,chapters:t'
  edit(anchor,[pkDirectoryRows,pkIndexMove,pkIndexScroll,pkIndexReveal,pkIndexEdge,pkIndexEntry,PkChapterIndex].join('\n')+'\n'+anchor)
  edit('function iA({items:e,current:t,rowHeight:n,','function iA({items:e,current:t,pkPin=-1,rowHeight:n,')
  edit('if(m&&(g(t),!o&&(g(0),g(p-1),d>=0)))','if(m&&(g(t),g(pkPin),!o&&(g(0),g(p-1),d>=0)))')
  // Keep malformed character lists out of both the preview and the writing
  // form. The chapter view already has a retry state for failed reads.
  edit('V$(e,t).then(e=>{n||r({blueprint:e,failed:!1})})',
    'V$(e,t).then(e=>{if(n)return;if(e!==null&&(!Array.isArray(e?.characters)||!e.characters.every(name=>typeof name==="string")))throw Error("Invalid blueprint characters");r({blueprint:e,failed:!1})})')
  edit('m=(0,W.useRef)(null),h=f===`manuscript`&&t.length>0,g=p===void 0?-1:t.findIndex(e=>e.number===p);(0,W.useEffect)(()=>{m.current?.scrollIntoView({block:`nearest`})},[p,h,g]);',
    'h=f===`manuscript`&&t.length>0;')
}
