// Hie keeps the existing CodeMirror editor mounted, including when the
// companion resizes or gets out of the way of a review or revision.
function pkUseDesk(){
  const root=W.useRef(null)
  const [width,measure]=W.useState(0)
  const [mode,choose]=pkUseSetting('desk',['auto','open','shut'],'auto')
  const [part,show]=W.useState('plan')
  const [request,requestReference]=W.useState(null)
  const open=mode==='open'||mode==='auto'&&width>=957
  W.useLayoutEffect(()=>{
    const container=root.current
    if(!container)return
    container.pkCompareChapter=number=>{
      if(!container.querySelector('.pk-desk-switch')||!container.getClientRects().length)return false
      requestReference(prev=>({number,sequence:(prev?.sequence||0)+1}))
      if(!open)choose('open')
      show('source')
      return true
    }
    return ()=>{delete container.pkCompareChapter}
  },[open])
  W.useLayoutEffect(()=>{
    const node=root.current
    if(!node)return
    const read=()=>measure(node.clientWidth)
    const watch=new ResizeObserver(read)
    read()
    watch.observe(node)
    return ()=>watch.disconnect()
  },[])
  return {root,open,width,part,show,request,stack:width<704,toggle:()=>choose(open?'shut':'open')}
}
function PkDeskButton({desk}){
  const t=P(e=>e.text),h=W.createElement
  const label=desk.open?t('收起案头','Hide companion'):t('展开案头','Show companion')
  return h('button',{className:'pk-desk-switch',type:'button','aria-label':label,title:label,'aria-expanded':desk.open,onClick:desk.toggle},
    h(PkGlyph,{name:'panel',size:16}),h('span',null,t('案头','Desk')))
}
function PkDivider({width,max,adjust}){
  const h=W.createElement,t=P(e=>e.text)
  const drag=W.useRef(null)
  const apply=size=>adjust(Math.max(266,Math.min(Math.round(size),max)))
  return h('div',{role:'separator','aria-orientation':'vertical',className:'pk-divider',tabIndex:0,
    'aria-valuemin':266,'aria-valuemax':max,'aria-valuenow':width,
    'aria-label':t('案头宽度','Companion width'),title:t('拖动调宽，双击复位','Drag to resize · double-click to reset'),
    onPointerDown:e=>{
      if(e.button!==0)return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current={id:e.pointerId,start:e.clientX,width}
    },
    onPointerMove:e=>{const d=drag.current;if(d&&d.id===e.pointerId)apply(d.width+d.start-e.clientX)},
    onLostPointerCapture:()=>{drag.current=null},
    onDoubleClick:()=>apply(326),
    onKeyDown:e=>{
      const next={ArrowLeft:width+24,ArrowRight:width-24,Home:266,End:max}[e.key]
      if(next!==undefined){e.preventDefault();e.stopPropagation();apply(next)}
    }})
}
function PkDesk({desk,chapter,bp,failed,reload,words,target,tab}){
  const t=P(s=>s.text),h=W.createElement
  const [size,adjust]=W.useState(326)
  const max=Math.max(266,Math.min(540,desk.width-426)),width=Math.min(size,max)
  const {chapters}=TK()
  const {part,show,stack}=desk
  const panes=[['plan','blueprint',t('章纲','Plan')],['source','book',t('对照','Compare')],['text','bars',t('段落','Text')]]
  const labels=panes.find(p=>p[0]===part)
  const current=chapters.find(c=>c.number===chapter)
  return h('aside',{className:'pk-companion','aria-label':t('写作案头','Writing companion'),
    'data-part':part,'data-stack':stack||undefined,style:{'--desk-size':width+'px'}},
    !stack&&h(PkDivider,{width,max,adjust}),
    h('div',{className:'pk-desk-head'},
      h('div',{className:'pk-switch'},panes.map(([key,icon,name])=>
        h('button',{key,type:'button','aria-pressed':part===key,onClick:()=>show(key)},h(PkGlyph,{name:icon,size:15}),name))),
      pkIconButton('close',t('关闭案头','Close companion'),desk.toggle)),
    h('div',{className:'pk-desk-pane','aria-label':labels[2],key:part},
      part==='source'?h(PkReference,{chapters,chapter,tab,key:desk.request?.sequence,initial:desk.request?.number}):
      part==='text'?h(PkParagraphs,{desk,tab}):
      h(W.Fragment,null,
        h('div',{className:'pk-desk-target'},
          h('div',null,h('span',null,t('本章字数','Chapter words')),
            h('strong',null,words.toLocaleString(),target>0&&h('small',null,' / '+target.toLocaleString()))),
          target>0&&h('progress',{max:target,value:Math.min(words,target),'aria-label':t('本章目标','Word target')})),
        h('div',{className:'pk-desk-plan'},h('h3',null,Jb(chapter,t),h('span',null,bp?.title||current?.title)),
          h(PkPlanText,{bp,failed,retry:reload})))),
    part==='plan'&&h('div',{className:'pk-desk-foot'},h('button',{type:'button',onClick:pkShowAtlas},
      h(PkGlyph,{name:'map',size:16}),t('全书地图','Chapter map')),
      h('button',{type:'button',onClick:()=>pkFindOpen()},h(PkGlyph,{name:'find',size:16}),t('全书查找','Find in book'))))
}
function PkReference({chapters,chapter,tab,initial}){
  const h=W.createElement,t=P(e=>e.text)
  const [key,pick]=W.useState(initial),[query,search]=W.useState('')
  const [reload,retry]=W.useReducer(v=>v+1,0)
  const [version,setVersion]=W.useState(null)
  const session=Q8()
  const rows=W.useMemo(()=>chapters.filter(c=>c.number!==chapter&&c.draft),[chapter,chapters])
  const row=key==null?rows.findLast(c=>c.number<chapter)??rows[0]:rows.find(c=>c.number===key)
  const result=W.useMemo(()=>pkDirectoryRows(rows,'all',query),[rows,query])
  const index=rows.indexOf(row)
  const draft=row?.draft
  const identity=draft?JSON.stringify([session?.leaseId,draft.id,draft.version,draft.status,draft.contentRevision,reload]):null
  const value=version?.key===identity?version:null
  const dirty=Y(s=>s.tabs.some(r=>r.draftId===draft?.id&&r.dirty&&r.type==='chapter'&&N(r.projectKey,tab.projectKey)))
  W.useEffect(()=>{
    if(!row||!session||!pkFindOwnsTab(session,tab))return
    let active=true
    H.invokeWithProjectSession(session,'db:draft-get-full',draft.id,session.projectPath).then(data=>{
      if(!active||!z(session,Q8()))return
      if(data?.chapterNumber!==row.number||data?.id!==draft.id||data?.version!==draft.version||
         data?.status!==draft.status||typeof data?.content!=='string')throw Error('Stale reference')
      setVersion({key:identity,body:data.content})
    }).catch(()=>{if(active&&z(session,Q8()))setVersion({key:identity,error:true})})
    return ()=>{active=false}
  },[identity,tab.id])
  if(!row)return h('div',{className:'pk-map-empty'},rows.length?
    h('button',{className:'pk-more',type:'button',onClick:()=>pick(null)},t('此稿已变更，重新选章','Draft changed. Reselect chapter')):
    t('其他章节有已存稿后，就能在这里对照。','Save another chapter to compare it here.'))
  const visit=n=>{pick(n);search('')}
  const label=o=>Jb(o.number,t)+(o.title?' · '+o.title:'')
  return h(W.Fragment,null,
    h('div',{className:'pk-ref-pick'},
      h('label',null,h(PkGlyph,{name:'find',size:16}),h('input',{value:query,placeholder:t('找章号或标题','Find chapter'),
        'aria-label':t('查找对照章','Find reference chapter'),onChange:e=>search(e.target.value),onKeyDown:e=>{
          if(e.nativeEvent.isComposing||e.keyCode===229)return
          if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();search('')}
          if(e.key==='Enter'&&result.length&&query){e.preventDefault();visit(result[0].number)}
        }}),query&&pkIconButton('close',t('清除','Clear'),()=>search(''))),
      !query&&pkIconButton('prev',t('上一篇已存稿','Previous saved chapter'),()=>visit(rows[index-1].number),{disabled:index===0}),
      !query&&pkIconButton('next',t('下一篇已存稿','Next saved chapter'),()=>visit(rows[index+1].number),{disabled:index===rows.length-1})),
    query?h('div',{className:'pk-ref-choices'},result.length?
      result.slice(0,80).map(c=>h('button',{type:'button',key:c.number,onClick:()=>visit(c.number)},label(c))):
        h('p',null,t('没有匹配的已存稿','No saved chapters found')),
      result.length>80&&h('small',null,t('显示前 80 章，可继续输入章号缩小范围','Showing first 80. Refine your search.'))):
    h(W.Fragment,null,h('div',{className:'pk-ref-title'},h('h3',null,label(row)),
      h('div',null,h('span',null,draft.status==='finalized'?t('定稿','Final'):t('已存稿','Saved'),' v'+draft.version+' · '+t('只读','Read only')),
        h('button',{type:'button',onClick:retry},t('刷新','Refresh'))),
      dirty&&h('small',null,t('该章另有未保存的修改。','Other edits have not been saved.'))),
      !value?h('p',{className:'pk-map-empty'},t('读取中…','Loading…')):
        value.error?h('p',{className:'pk-map-empty'},t('版本已变或读取失败，请刷新。','The draft changed or failed to load. Refresh to retry.')):
        h('div',{key:identity,className:'pk-ref-body',tabIndex:0},value.body||t('这篇稿件没有正文。','This draft is empty.'))))
}
// Render at most 40 lines at a time even for unusually long chapters.
// Track the immutable CodeMirror document, not asynchronous autosave text.
function pkProseRows(doc){
  const rows=[]
  if(!doc)return rows
  const iter=doc.iterLines()
  let pos=0
  while(!iter.next().done){
    const content=iter.value,trim=content.trim()
    if(trim)rows.push({id:rows.length+1,from:pos+content.indexOf(trim),length:trim.length,
      dialogue:/^[“「『"‘]/u.test(trim),title:trim.slice(0,104)})
    pos+=content.length+1
  }
  return rows
}
function PkParagraphs({desk,tab}){
  const t=P(e=>e.text),h=W.createElement
  const [model,sync]=W.useState(null),[filter,choose]=W.useState('all'),[page,turn]=W.useState(0)
  const current=()=>{
    const root=desk.root.current?.querySelector('.stage-ch-prose .cm-editor')
    if(!root||!root.isConnected||tab.id!==Y.getState().activeTabId)return null
    return Ud.findFromDOM(root)
  }
  W.useLayoutEffect(()=>{
    let frame,timer,node
    const read=()=>{
      const view=current()
      if(!view||view.destroyed)return
      if(view.composing){timer=setTimeout(read,125);return}
      const doc=view.state.doc,head=view.state.selection.main.head
      sync(state=>state?.doc===doc&&state.head===head?state:{doc,head})
    }
    const update=e=>{
      clearTimeout(timer)
      timer=setTimeout(read,e.docChanged?140:35)
    }
    function attach(){
      const view=current()
      if(!view){frame=requestAnimationFrame(attach);return}
      node=view.dom
      node.pkReadDesk=update
      read()
    }
    attach()
    return ()=>{cancelAnimationFrame(frame);clearTimeout(timer);if(node)delete node.pkReadDesk}
  },[tab.id,desk.root])
  const rows=W.useMemo(()=>pkProseRows(model?.doc),[model?.doc])
  const spoken=W.useMemo(()=>rows.filter(x=>x.dialogue),[rows])
  const visible=filter==='talk'?spoken:rows
  const at=W.useMemo(()=>rows.findLastIndex(x=>x.from<=model?.head),[rows,model?.head])
  const cursor=rows[at]
  const size=40,pages=Math.ceil(visible.length/size),n=Math.max(0,Math.min(page,pages-1))
  const max=W.useMemo(()=>Math.max(16,rows.reduce((a,r)=>Math.max(a,r.length),0)),[rows])
  const bins=W.useMemo(()=>{
    const chunk=Math.max(1,Math.ceil(rows.length/44)),list=[]
    for(let i=0;i<rows.length;i+=chunk){
      const group=rows.slice(i,i+chunk)
      list.push({first:rows[i],last:group.at(-1),peak:Math.max(...group.map(x=>x.length))})
    }
    return list
  },[rows])
  const jump=(item,all=false)=>{
    const view=current()
    if(!view||view.destroyed||view.composing||model?.doc!==view.state.doc)return
    if(all){choose('all');turn(Math.floor((item.id-1)/size))}
    view.dispatch({selection:{anchor:item.from},effects:Ud.scrollIntoView(item.from,{y:'center'}),userEvent:'select.pointer'})
    view.focus()
  }
  const range=(a,b)=>a===b?String(a):a+'–'+b
  return h(W.Fragment,null,
    h('div',{className:'pk-rhythm'},
      h('div',null,t('本章段落','Paragraphs'),h('strong',null,rows.length)),
      rows.length>0&&h('div',{className:'pk-rhythm-plot'},bins.map(({first,last,peak})=>{
        const label=t('第 '+range(first.id,last.id)+' 段','Paragraph '+range(first.id,last.id))
        return h('button',{type:'button',key:first.id,'aria-label':label,title:label,onClick:()=>jump(first,true),
          style:{'--level':Math.max(12,Math.round(100*peak/max))+'%'},'data-talk':first.dialogue||undefined,
          'aria-current':cursor&&cursor.id>=first.id&&cursor.id<=last.id?'location':undefined})
      }))),
    h('div',{className:'pk-rhythm-filter'},
      h('button',{type:'button','aria-pressed':filter==='all',onClick:()=>{choose('all');turn(0)}},t('全部','All')),
      h('button',{type:'button','aria-pressed':filter==='talk',onClick:()=>{choose('talk');turn(0)}},t('引号开头','Quoted'),' ',spoken.length),
      pages>1&&h('span',null,
        pkIconButton('prev',t('上页','Previous page'),()=>turn(n-1),{disabled:n===0}),
        n+1,'/',pages,pkIconButton('next',t('下页','Next page'),()=>turn(n+1),{disabled:n+1>=pages}))),
    h('div',{className:'pk-paragraph-list',key:n+filter},
      !visible.length&&h('p',{className:'pk-map-empty'},t('没有符合条件的段落','No matching paragraphs')),
      visible.slice(n*size,(n+1)*size).map(item=>h('button',{type:'button',key:item.id,
        'aria-current':item===cursor?'location':undefined,onClick:()=>jump(item),title:item.title},
        h('small',null,String(item.id).padStart(2,'0')),h('span',null,item.title)))))
}
