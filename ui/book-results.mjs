// Keep the last result list in this renderer only. A remembered search is a
// snapshot: never use its text to open a chapter without a fresh read.
function pkFindResume(previous,session,context){
  if(!previous?.info||!z(previous.session,session))return null
  if(!context.resume&&context.selection&&context.selection!==previous.term)return null
  return previous
}

function pkResultPage(info,page,descending){
  const total=info?.results.length||0
  const pages=Math.ceil(total/25),index=Math.min(Math.max(0,pages-1),Math.max(0,page))
  const first=index*25
  const items=total?(descending?info.results.slice(Math.max(0,total-first-25),total-first).reverse():info.results.slice(first,first+25)):[]
  return {items,pages,index}
}

function PkBookMatchNumber({which,count,go,t,busy}){
  const h=W.createElement
  const [digits,type]=W.useState(String(which+1))
  const normalized=digits.normalize('NFKC').trim()
  const valid=/^\d{1,10}$/.test(normalized)&&Number(normalized)>0&&Number(normalized)<=count
  const reset=()=>type(String(which+1))
  const key=e=>{
    if(gA(e.nativeEvent))return
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();reset();e.target.select()}
    if(e.key!=='Enter')return
    e.preventDefault();e.stopPropagation()
    if(valid)go(Number(normalized)-1)
    else e.target.select()
  }
  const title=t('输入第几处，按回车跳转','Type a match number and press Enter')
  return h('label',{className:'pb-nth',title},
    h('input',{type:'text',inputMode:'numeric',maxLength:10,value:digits,readOnly:busy,
      'aria-label':title,'aria-invalid':!valid,onChange:e=>type(e.target.value),onKeyDown:key,
      onFocus:e=>e.target.select(),onBlur:reset,style:{width:Math.max(3,String(count).length+2)+'ch'}}),' / ',count)
}

function PkFindPanel({session,last,context}){
  const h=W.createElement,t=P(x=>x.text),state=W.useState
  const prior=last.current&&z(session,last.current.session)?last.current:null
  const [saved]=state(()=>pkFindResume(prior,session,context))
  const [term,query]=state(saved?.term||context.selection||prior?.term||'')
  const [finals,mode]=state(prior?.finals||false),[before,restrict]=state(saved?.before??null)
  const [range,rangeMode]=state(saved?.range||false),[low,from]=state(saved?.low||''),[high,to]=state(saved?.high||'')
  const [recent,reverse]=state(saved?.recent||false),[page,jump]=state(saved?.page||0)
  const [info,set]=state(saved?.info||null),[restored,mark]=state(!!saved),[selected,highlight]=state(saved?.selected)
  const [progress,show]=state(null),[error,warn]=state(''),[busy,lock]=state(false)
  const [reader,preview]=state(null),passages=W.useRef(null)
  const serial=W.useRef(0),input=W.useRef(null),list=W.useRef(null),cache=W.useRef(null)
  const restore=W.useRef(saved),move=W.useRef(null),hits=pkResultPage(info,page,recent)
  W.useLayoutEffect(()=>()=>{serial.current++;cache.current=null;passages.current=null},[])
  // HT mounts its portal after this panel's first layout effect. Restore
  // selection and scroll only when the actual elements have been attached.
  const mountInput=W.useCallback(node=>{
    input.current=node
    if(node){node.focus();node.select()}
  },[])
  const mountList=W.useCallback(root=>{
    list.current=root
    if(!root)return
    const snapshot=restore.current
    restore.current=null
    root.scrollTop=snapshot?.scroll||0
    if(snapshot?.selected){
      const card=root.querySelector('[data-picked]')
      if(card&&(card.offsetHeight>root.clientHeight||card.getBoundingClientRect().top<root.getBoundingClientRect().top||
        card.getBoundingClientRect().bottom>root.getBoundingClientRect().bottom))card.scrollIntoView({block:'nearest'})
      if(snapshot.focus)card?.querySelector('.pb-quote')?.focus({preventScroll:true})
    }
    if(move.current!==null){
      const items=root.querySelectorAll('.pb-quote')
      const target=move.current===-1?items[items.length-1]:items[0]
      move.current=null
      target?.focus()
    }
  },[page,recent])
  const cancel=()=>{serial.current++;show(null);lock(false);cache.current=null;passages.current=null}
  const close=item=>{
    serial.current++
    if(!z(session,Q8()))return
    const patch={pkFind:null}
    if(info){
      last.current={session,term:term.trim(),finals,info,before,range,low,high,recent,page,
        selected:item?.id??selected,scroll:list.current?.scrollTop??reader?.scroll??0}
      if(item)patch.pkFindJump={session,tab:Y.getState().activeTabId,draft:item.id}
    }
    X8.setState(patch)
  }
  const reset=()=>{cancel();set(null);warn('');jump(0);highlight(null);mark(false);restore.current=null;move.current=null}
  const attempt=async run=>{
    if(busy)return
    const token=++serial.current,live=()=>serial.current===token&&z(Q8(),session)
    warn('');lock(true)
    try{await run(live)}catch(problem){
      if(live()){
        cache.current=null
        passages.current=null
        if(reader)preview({...reader,changed:problem?.message==='STALE_PASSAGE'})
        warn(problem?.message==='STALE_TAB'&&Number.isSafeInteger(problem.chapter)?
          t('第 '+problem.chapter+' 章的已存稿有变化。请先核对并关闭这一章的旧页签，再重新查找。',
            'The saved text of chapter '+problem.chapter+' changed. Review and close its old tab, then search again.'):
          problem?.message==='STALE_PASSAGE'?
          t('预览的段落已有变化，请重新核对。','The previewed paragraphs changed. Check the new text first.'):
          t('章节有变化或读取失败，请重新查找后再打开。','Text changed or could not be read. Search again before opening.'))
      }
    }finally{if(live()){show(null);lock(false)}}
  }
  const submit=e=>{
    e?.preventDefault()
    const text=term.trim()
    if(!text||busy)return
    const bounds=range?pkFindBounds(low,high):null
    if(range&&!bounds){
      warn(t('请至少填写一个有效章号，起章不能晚于止章。','Enter a chapter number. The start must not exceed the end.'))
      return
    }
    reset()
    last.current={session,term:text,finals}
    X8.setState({pkFindJump:null})
    attempt(async live=>{
      show(t('正在查找…','Searching…'))
      const found=await pkFindBooks(session,text,finals,live,(n,all)=>{if(live())show(n+' / '+all)},before,bounds)
      if(live())set(found)
    })
  }
  const step=(item,which)=>{
    if(busy||which<0||which>=item.hit.count||which===item.hit.which)return
    attempt(async live=>{
      const hit=await pkNextHit(session,item,which,live,cache)
      if(live()){
        highlight(item.id)
        set({...info,results:info.results.map(x=>x===item?{...x,hit}:x)})
      }
    })
  }
  const btn=(label,onClick,disabled=false,style='')=>h('button',{type:'button',className:'po-btn '+style,onClick,disabled},label)
  const at=position=>info.results[recent?info.results.length-1-position:position]
  const peek=(position,which)=>{
    if(busy||!info||position<0||position>=info.results.length)return
    const item=at(position),target=which??item.hit.which
    if(target<0||target>=item.hit.count)return
    attempt(async live=>{
      const {hit,passage}=await pkReadPassage(session,item,target,live,passages)
      if(!live())return
      const nextPage=Math.floor(position/25)
      const scroll=page===nextPage?list.current?.scrollTop??reader?.scroll??0:0
      if(hit.which!==item.hit.which)set({...info,results:info.results.map(x=>x===item?{...x,hit}:x)})
      highlight(item.id);jump(nextPage);preview({position,passage,scroll})
    })
  }
  const back=()=>{
    cancel()
    restore.current={selected,scroll:reader.scroll,focus:true}
    preview(null)
  }
  const switcher=(item,change,commit=change)=>{
    const x=item.hit
    if(x.count<=1)return null
    return h('div',{className:'pb-switch'},
      btn(t('上一处','Prev'),()=>change(x.which-1),busy||!x.which),
      x.count>5?h(PkBookMatchNumber,{key:item.id+'-'+x.which,which:x.which,count:x.count,go:commit,t,busy}):
        h('span',null,(x.which+1)+' / '+x.count),
      btn(t('下一处','Next'),()=>change(x.which+1),busy||x.which+1===x.count))
  }
  const go=(index,focus=null)=>{
    if(busy||index<0||index>=hits.pages||index===page)return
    move.current=focus
    jump(index)
  }
  const arrow=(e,index,item)=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||gA(e.nativeEvent)||!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight',' '].includes(e.key))return
    e.preventDefault();e.stopPropagation()
    if(busy)return
    if(e.key===' '){if(!e.repeat)peek(page*25+index);return}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')return step(item,item.hit.which+(e.key==='ArrowRight'?1:-1))
    const dir=e.key==='ArrowUp'?-1:1
    const button=list.current.querySelectorAll('.pb-quote')[index+dir]
    if(button)button.focus()
    else if(!index&&!page&&dir===-1)input.current.focus()
    else go(page+dir,dir)
  }
  const status=item=>item.edited?t('未保存','Unsaved'):item.status==='finalized'?t('定稿','Final'):t('草稿','Draft')
  const card=(item,index)=>{
    const x=item.hit,open=()=>attempt(live=>pkOpenHit(session,item,live,()=>close(item),t))
    return h('article',{key:item.id,className:'pb-result','data-picked':selected===item.id||undefined},
      h('div',{className:'pb-head'},
        h('strong',null,Yb(item.number,item.title,t)),h('span',null,status(item)+' v'+item.version),
        btn(t('上下文','Context'),()=>peek(page*25+index),busy,'pb-peek'),
        switcher(item,n=>step(item,n),n=>{
          step(item,n)
          list.current?.querySelectorAll('.pb-quote')[index]?.focus({preventScroll:true})
        })),
      h('button',{type:'button',className:'pb-quote','aria-disabled':busy,'aria-keyshortcuts':'Space ArrowDown ArrowUp ArrowLeft ArrowRight',
        onClick:open,onKeyDown:e=>arrow(e,index,item),title:t('空格预览上下文，回车打开，↑↓ 换章，←→ 换到同章其他位置','Space for context, Enter to open, ↑↓ chapters, ←→ matches'),
        onFocus:()=>highlight(item.id)},
        h('span',null,x.start>0?'…':'',x.left,h('mark',null,item.term),x.right,x.end<x.length?'…':''),
        h('span',{'aria-hidden':true},'↗')))
  }
  const hotkey=e=>{
    if(gA(e.nativeEvent)){if(e.key==='Enter')e.preventDefault();return}
    if(e.key==='ArrowDown'&&!busy&&hits.items.length&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
      e.preventDefault();e.stopPropagation()
      const picked=list.current?.querySelector('[data-picked] .pb-quote')
      const target=picked||list.current?.querySelector('.pb-quote')
      target?.focus()
    }
  }
  const field=(name,text,setter)=>h('input',{type:'text',className:'pb-bound',maxLength:26,value:text,placeholder:name,
    'aria-label':name,onChange:e=>{reset();setter(e.target.value)},onKeyDown:hotkey})
  const pageChoices=W.useMemo(()=>Array.from({length:hits.pages},(_,i)=>{
    const start=recent?info.results.length-1-i*25:i*25
    const end=recent?Math.max(0,start-24):Math.min(start+24,info.results.length-1)
    const bounds=info.results[start].number+(start!==end?'–'+info.results[end].number:'')
    return h('option',{key:i,value:i},(i+1)+' / '+hits.pages+t(' 页 · 第 '+bounds+' 章',' · Ch. '+bounds))
  }),[info,recent,t])
  if(reader){
    const {position,passage}=reader,item=at(position),x=item.hit
    const change=n=>{if(n!==x.which)peek(position,n)}
    const open=()=>{if(!reader.changed)attempt(live=>pkOpenHit(session,item,live,()=>close(item),t,passage))}
    const total=info.results.length
    const foot=h('div',{className:'po-row pb-read-foot'},
      btn(t('← 返回结果','← Results'),back,false,'pb-back'),switcher(item,change),
      reader.changed?btn(t('刷新预览','Refresh preview'),()=>peek(position),busy,'po-primary pb-refresh'):
        btn(t('打开原文 ↗','Open chapter ↗'),open,busy,'po-primary pb-open'))
    return h(HT,{open:true,onOpenChange:v=>{if(!v)back()},title:t('查看上下文','Match context'),footer:foot},
      h('section',{className:'po-panel pb-find pb-reader','aria-busy':busy},
        h('div',{className:'po-row pb-read-head'},
          h('div',{className:'pb-read-name'},h('h3',null,Yb(item.number,item.title,t)),
            h('small',{role:'status'},status(item)+' v'+item.version+' · '+t('第 '+passage.n+' 段','Paragraph '+passage.n))),
          total>1&&h('div',{className:'po-row pb-read-chapters'},
            btn(t('上一章','Prev chapter'),()=>peek(position-1),busy||!position,'pb-prev-ch'),
            h('small',null,t('命中章 ','Match ')+(position+1)+' / '+total),
            btn(t('下一章','Next chapter'),()=>peek(position+1),busy||position+1===total,'pb-next-ch'))),
        error&&h('p',{role:'alert',className:'po-warn'},error),
        h(PkPassage,{passage,t,open,step:change,which:x.which,count:x.count,busy}),
        h('small',{className:'pb-read-help'},reader.changed?t('此处仍显示上次预览','Showing the previous preview'):
          t('只读预览 · 回车打开原文，Esc 返回结果','Read-only · Enter opens the chapter, Esc returns to results'))))
  }
  const pager=hits.pages>1&&h('div',{className:'po-row pb-pages'},
    btn(t('上一页','Prev page'),()=>go(page-1),busy||!page),
    h('select',{className:'pb-page',value:page,disabled:busy,'aria-label':t('选择结果页','Result page'),onChange:e=>go(Number(e.target.value))},pageChoices),
    btn(t('下一页','Next page'),()=>go(page+1),busy||page===hits.pages-1))
  const anchor=before??context.chapter
  const filters=h('div',{className:'po-row pb-filters'},
    ...[false,true].map(v=>h('button',{type:'button',key:String(v),className:'po-btn','aria-pressed':v===finals,
      onClick:()=>{if(v!==finals){reset();mode(v)}}},v?t('仅定稿','Final only'):t('当前稿','Current versions'))),
    anchor>1&&h('label',{className:'po-check pb-earlier'},h('input',{type:'checkbox',checked:!!before,onChange:e=>{
      reset();restrict(e.target.checked?context.chapter:null);rangeMode(false);reverse(e.target.checked)
    }}),t('仅查第 '+anchor+' 章之前','Before chapter '+anchor)),
    h('button',{type:'button',className:'po-btn pb-range-toggle','aria-pressed':range,onClick:()=>{
      reset();rangeMode(!range);restrict(null);reverse(false)
    }},t('指定章号','Chapter range')),
    h('small',null,t('本机逐字查找，区分大小写','Local, case-sensitive, exact text')))
  return h(HT,{open:true,onOpenChange:v=>{if(!v)close()},title:t('全书查找','Find in book'),
    footer:h('div',{className:'po-row pb-foot'},pager,progress&&btn(t('停止查找','Stop'),cancel),btn(t('关闭','Close'),()=>close()))},
    h('div',{className:'po-panel pb-find'},
      h('form',{onSubmit:submit,className:'pb-form'},
        h('div',{className:'pb-search'},
          h('input',{type:'search',ref:mountInput,autoFocus:true,maxLength:100,className:'po-find',value:term,
            placeholder:t('人名、物件或一句原文','A name, object or phrase'),'aria-label':t('查找正文','Search manuscript'),
            onChange:e=>{reset();query(e.target.value)},onKeyDown:hotkey}),
          h('button',{type:'submit',className:'po-btn pb-submit',disabled:busy||!term.trim()},t('查找','Find'))),
        filters,
        range&&h('div',{className:'po-row pb-range'},
          field(t('起章','Start'),low,from),h('span',null,t('至','to')),field(t('止章','End'),high,to),
          h('small',null,t('含起止章，可留空一端','Inclusive. Either end can be blank.')))),
      error&&h('p',{role:'alert',className:'po-warn'},error),
      progress&&h('p',{role:'status'},progress),
      !info&&!progress&&!error&&h('p',{className:'po-note'},finals?t('只查已定稿的章节，不含正在重写的草稿。','Only finalized chapters, excluding rewrites.'):
        t('每章查目录中当前这一版，包括打开的草稿尚未保存的修改。','Search each chapter’s current version including unsaved draft edits.')),
      info&&h(W.Fragment,null,
        h('div',{className:'po-row pb-summary'},
          h('p',{role:'status',className:'po-note'},restored&&h('strong',{className:'pb-last'},t('上次结果','Previous results')),
            t('已查 '+info.chapters+' 章，'+info.results.length+' 章共 '+info.total+' 处。',info.chapters+' scanned, '+info.total+' matches in '+info.results.length+' chapters.'),
            restored?t(' 点查找可刷新。',' Search to refresh.'):info.total?t(' 点选摘录回到原文。',' Open an excerpt.'):t(' 试试更短的词。',' Try a shorter phrase.')),
          info.results.length>1&&h('button',{type:'button',className:'po-btn pb-order',disabled:busy,
            onClick:()=>{reverse(x=>!x);jump(0)},'aria-pressed':recent},recent?t('章号从大到小 ↓','Descending ↓'):t('章号从小到大 ↑','Ascending ↑'))),
        h('div',{className:'pb-results',ref:mountList},...hits.items.map(card)))))
}

export const bookPanel=[pkFindResume,pkResultPage,PkBookMatchNumber,PkFindPanel]
