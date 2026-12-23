// The map uses the same chapter rows as the directory. Only the inspected
// chapter requests its blueprint, never the full body of the manuscript.
function pkShowAtlas(){
  const session=Q8()
  if(!session)return
  X8.setState({pkAtlas:session,palette:null})
}
function PkPlanText({bp,failed,retry}){
  const h=W.createElement,t=P(e=>e.text)
  if(failed)return h('div',{className:'pk-map-empty'},t('章纲读取失败','Could not read the plan'),
    h('button',{type:'button',className:'pk-more',onClick:retry},t('重试','Retry')))
  if(bp===undefined)return h('p',{className:'pk-map-empty'},t('正在读章纲…','Loading plan…'))
  const fields=[
    [t('出场人物','Cast'),Array.isArray(bp?.characters)&&bp.characters.filter(x=>typeof x==='string').join(' · ')],
    [t('本章目标','Purpose'),bp?.purpose],[t('冲突与转折','Key events'),bp?.keyEvents],
    [t('悬念钩子','Hook'),bp?.suspenseHook],[t('情绪曲线','Emotion'),bp?.emotionalCurve],
    [t('伏笔','Threads'),bp?.foreshadowing],[t('作者指导','Guidance'),bp?.userGuidance],
    [t('章节备注','Notes'),bp?.notes]
  ].filter(([,value])=>typeof value==='string'&&value.trim())
  return fields.length?h('dl',{className:'pk-plan-text'},fields.map(([key,value])=>
    h('div',{key},h('dt',null,key),h('dd',null,value)))):
    h('div',{className:'pk-map-empty'},t('本章还没有填写详细蓝图。','This chapter has no plan details yet.'))
}
function PkMapDetail({row,session}){
  const h=W.createElement,t=P(e=>e.text)
  const {blueprint,failed,reload}=H$(row.number,session.projectPath)
  const tags=[row.running?t(...wA):t(...CA[row.phase]),row.draft&&Number.isFinite(row.draft.wordCount)?
    row.draft.wordCount.toLocaleString()+t(' 字',' words'):'',row.savedMerges?t('暂存合并','Saved merge'):'',row.savedNotes?t('暂存清单','Saved checklist'):''].filter(Boolean)
  return h('aside',{className:'pk-map-detail','data-phase':row.phase},
    h('div',{className:'pk-map-caption'},h('span',null,Jb(row.number,t)),h('span',null,tags.join(' · '))),
    h('h3',null,row.title||t('未命名','Untitled')),
    h(PkPlanText,{bp:blueprint,failed,retry:reload}))
}
function PkAtlas({chapters,current,session,project}){
  const h=W.createElement,t=P(e=>e.text)
  const [query,setQuery]=W.useState(''),[phase,filter]=W.useState('all')
  const [pointer,point]=W.useState(current??H8(chapters)?.number)
  const rows=W.useMemo(()=>pkDirectoryRows(chapters,phase,query),[chapters,phase,query])
  const at=Math.max(0,rows.findIndex(x=>x.number===pointer)),row=rows[at]
  const count=60,page=Math.floor(at/count),start=page*count,end=Math.min(rows.length,start+count)
  const cells=W.useRef(null)
  const stats=W.useMemo(()=>{
    const result={all:chapters.length,saved:0,running:0,words:0}
    for(const item of chapters){
      result[item.phase]=(result[item.phase]||0)+1
      if(item.savedMerges||item.savedNotes)result.saved++
      if(item.running)result.running++
      if(Number.isFinite(item.draft?.wordCount))result.words+=item.draft.wordCount
    }
    return result
  },[chapters])
  const target=project.novelConfig?.totalChapters||0
  const close=()=>{if(X8.getState().pkAtlas===session)X8.setState({pkAtlas:null})}
  const go=number=>{
    if(!number||!z(session,Q8())||X8.getState().pkAtlas!==session)return
    close()
    lx({kind:'chapter',chapterNumber:number})
  }
  const filters=['all','todo','draft','reviewed','merge','revised','final','saved','running']
  const names={all:t('全部','All'),saved:t('暂存','Saved'),running:t(...wA)}
  function move(event){
    if(event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent.isComposing||event.keyCode===229||!row)return
    const inside=cells.current?.contains(event.target)
    const cols=inside?getComputedStyle(cells.current).gridTemplateColumns.split(' ').length:1
    const index={ArrowRight:at+1,ArrowLeft:at-1,ArrowUp:at-cols,ArrowDown:at+cols,
      PageUp:at-count,PageDown:at+count,Home:0,End:rows.length-1}[event.key]
    if(!inside&&['Home','End','ArrowLeft','ArrowRight'].includes(event.key))return
    if(event.key==='Enter'){
      event.preventDefault()
      if(!event.repeat)go(row.number)
    }else if(index!==undefined){
      event.preventDefault()
      point(rows[Math.max(0,Math.min(rows.length-1,index))].number)
      if(inside)requestAnimationFrame(()=>cells.current?.querySelector('[aria-pressed=true]')?.focus())
    }
  }
  const stage=project.name||t('当前作品','Current book')
  return h(HT,{open:true,onOpenChange:v=>{if(!v)close()},title:t('全书地图','Chapter map'),
    footer:h('div',{className:'pk-map-foot'},
      h('span',null,t('方向键选章，回车打开','Arrows to select · Enter to open')),
      h(V,{variant:'secondary',onClick:close},t('返回','Back')),
      h(V,{variant:'primary',className:'pk-map-open',disabled:!row,onClick:()=>go(row?.number)},row?t('打开第 '+row.number+' 章','Open Ch. '+row.number):t('打开章节','Open chapter'),h(PkGlyph,{name:'arrow',size:16})))},
    h('div',{className:'pk-map'},
      h('header',{className:'pk-map-banner'},
        h('h2',{title:stage},stage),h('div',null,
          h('span',null,t('已定稿 ','Final '),h('strong',null,stats.final||0),target>0?' / '+target:t(' 章',' ch.')),
          h('span',null,t('已存正文 ','Saved '),h('strong',null,stats.words.toLocaleString()),t(' 字',' words'))),
        target>0&&h('progress',{max:target,value:Math.min(target,stats.final||0),'aria-label':t('定稿进度','Final progress')})),
      h('section',{className:'pk-map-browser'},
        h('div',{className:'pk-map-tools'},
          h('label',null,h(PkGlyph,{name:'find',size:16}),
            h('input',{value:query,'aria-label':t('地图查找','Search map'),placeholder:t('找章号或标题','Chapter or title'),
              onChange:e=>{setQuery(e.target.value);point(null)},onKeyDown:move}),
            query&&pkIconButton('close',t('清除','Clear'),()=>setQuery(''))),
          h('div',null,
            pkIconButton('prev',t('上一页','Previous page'),()=>point(rows[start-count].number),{disabled:!page}),
            h('span',null,rows.length?(start+1)+' – '+end+' / '+rows.length:'0'),
            pkIconButton('next',t('下一页','Next page'),()=>point(rows[end].number),{disabled:end>=rows.length}))),
        h('div',{className:'pk-map-filter'},filters.filter(x=>x==='all'||stats[x]||x===phase).map(x=>
          h('button',{type:'button',key:x,'data-phase':x,'aria-pressed':phase===x,onClick:()=>{filter(x);point(null)}},
            names[x]||t(...CA[x]),h('span',null,stats[x]||0)))),
        rows.length?h('div',{ref:cells,className:'pk-map-grid',onKeyDown:move},
          rows.slice(start,end).map(item=>h('button',{type:'button',key:item.number,tabIndex:item===row?0:-1,
            'aria-pressed':item===row,'aria-current':item.number===current?'page':undefined,
            'data-phase':item.running?'running':item.phase,'data-chapter':item.number,
            title:Jb(item.number,t)+' · '+item.title+' · '+t(...(item.running?wA:CA[item.phase])),
            'aria-label':Jb(item.number,t)+' '+item.title+' '+t(...(item.running?wA:CA[item.phase])),
            onClick:()=>point(item.number),onDoubleClick:()=>go(item.number)},
            item.number,(item.savedNotes||!!item.savedMerges)&&h('i',null)))):
          h('div',{className:'pk-map-empty'},chapters.length?t('没有匹配的章节','No matches'):t('作品还没有章节，可从蓝图开始规划。','Start with a blueprint to plan your first chapter.'),
            chapters.length>0&&h('button',{type:'button',className:'pk-more',onClick:()=>{setQuery('');filter('all');point(current)}},t('清除筛选','Clear filters')))),
      row?h(PkMapDetail,{row,session,key:row.number}):null))
}
function PkAtlasSlot({chapters,current}){
  const session=X8(e=>e.pkAtlas),project=X(e=>e.currentProject)
  return session&&project&&z(session,Q8())?W.createElement(PkAtlas,{session,project,chapters,current,key:session.leaseId}):null
}
function PkAtlasButton(){
  const t=P(s=>s.text),h=W.createElement,label=t('全书地图','Chapter map')
  return h('button',{className:'pk-atlas-trigger',type:'button',title:label,'aria-label':label,'aria-haspopup':'dialog',onClick:pkShowAtlas},
    h(PkGlyph,{name:'map',size:22}),h('span',null,t('全书','Map')))
}
function PkFoldIndex({mode,change}){
  const h=W.createElement,t=P(e=>e.text),open=mode==='shown'
  const label=open?t('收起章节目录','Collapse chapters'):t('展开章节目录','Show chapters')
  return h('button',{type:'button',className:'pk-fold',title:label,'aria-label':label,'aria-expanded':open,
    onClick:()=>change(open?'hidden':'shown')},h(PkGlyph,{name:open?'prev':'next',size:16}),t('目录','Ch.'))
}
