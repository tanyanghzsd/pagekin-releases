// Use the live blueprint form, including drafts. The original editor remains
// mounted so selecting a card uses the same update and save handlers.
function pkCastRows(blueprints){
  const byName=new Map()
  blueprints.forEach((bp,index)=>{
    if(!Array.isArray(bp.characters))return
    for(const raw of bp.characters){
      const name=typeof raw==='string'?raw.trim():''
      if(!name)continue
      if(!byName.has(name))byName.set(name,new Set())
      byName.get(name).add(index)
    }
  })
  return [...byName].sort((a,b)=>b[1].size-a[1].size)
}
function pkUseBoardMode(project,current){
  const [mode,set]=W.useState('detail')
  const [query,search]=W.useState('')
  const [start,seek]=W.useState(null)
  const [actorPage,turn]=W.useState(0)
  W.useEffect(()=>{set('detail');search('');seek(null);turn(0)},[project])
  W.useEffect(()=>{set('detail');seek(null)},[current])
  return {mode,set,query,search,start,seek,actorPage,turn}
}
function PkBoardModes({state}){
  const h=W.createElement,t=P(e=>e.text)
  return h('div',{className:'pk-board-modes pk-switch'},
    [['detail','list',t('逐章','Edit')],['wall','grid',t('故事板','Cards')],['cast','cast',t('人物线','Cast')]].map(([id,icon,name])=>
      h('button',{key:id,type:'button','aria-pressed':state.mode===id,'data-mode':id,
        onClick:()=>{if(state.mode!==id){state.set(id);state.search('');state.seek(null);state.turn(0)}}},
        h(PkGlyph,{name:icon,size:16}),name)))
}
function PkStoryBoard({board,rows,state}){
  const h=W.createElement,t=P(e=>e.text)
  const {mode,query,search,start,seek,actorPage,turn}=state
  const books=board.blueprints,index=board.selectedIdx,cast=mode==='cast'
  const names=W.useMemo(()=>cast?pkCastRows(books):[],[cast,books])
  const limit=cast?16:12
  const term=cA(query),number=pkChapterNumber(query)
  const scenes=W.useMemo(()=>books.map((bp,i)=>({bp,i})).filter(({bp})=>cast||!term||bp.chapterNumber===number||
    [bp.title,bp.purpose,bp.keyEvents,bp.suspenseHook,...(Array.isArray(bp.characters)?bp.characters:[])].some(v=>typeof v==='string'&&cA(v).includes(term))),[books,term,number,cast])
  const people=names.filter(([name])=>cA(name).includes(term))
  const actorLimit=20,actorAt=Math.min(Math.max(0,Math.ceil(people.length/actorLimit)-1),actorPage)
  const max=Math.max(0,Math.ceil(scenes.length/limit)-1)
  const at=cast?index:scenes.findIndex(x=>x.i===index)
  const page=Math.max(0,Math.min(max,start??Math.floor(at/limit)))
  const group=scenes.slice(page*limit,(page+1)*limit)
  const area=W.useRef(null)
  W.useLayoutEffect(()=>{area.current?.scrollTo(0,0)},[page,mode,actorAt,query])
  const select=i=>{
    if(!Number.isInteger(i)||!books[i])return
    board.setSelectedIdx(i)
    state.set('detail')
    requestAnimationFrame(()=>{
      const target=document.querySelector('.stage-bp-plan-item[aria-current]')
      if(target){target.scrollIntoView({block:'nearest'});target.focus({preventScroll:true})}
    })
  }
  function change(s){
    search(s)
    if(!cast)seek(s?0:null)
    turn(0)
  }
  function card({bp,i}){
    const row=rows.get(bp.chapterNumber)
    const phase=row?.running?'running':row?.phase||'todo'
    const tag=t(...(phase==='running'?wA:CA[phase]))
    const parts=[[t('目标','Purpose'),bp.purpose],[t('冲突','Events'),bp.keyEvents],[t('悬念','Hook'),bp.suspenseHook]]
    const cast=Array.isArray(bp.characters)?bp.characters.filter(x=>typeof x==='string').join('  ·  '):''
    return h('button',{key:bp.chapterNumber,type:'button',className:'pk-scene','data-no':bp.chapterNumber,
      'data-phase':phase,'aria-current':i===index?'page':undefined,onClick:()=>select(i)},
      h('span',{className:'pk-scene-label'},h('span',null,Jb(bp.chapterNumber,t)),h('small',null,tag)),
      h('strong',null,bp.title||t('未命名','Untitled')),
      parts.map(([k,v])=>h('span',{className:'pk-beat',key:k},h('b',null,k),
        h('span',{title:typeof v==='string'?v:undefined},typeof v==='string'&&v.trim()?v:'—'))),
      h('span',{className:'pk-scene-foot'},h(PkGlyph,{name:'cast',size:15}),
        h('span',{title:cast},cast||t('未列出人物','No cast yet')),h(PkGlyph,{name:'arrow',size:16})))
  }
  function matrix(){
    return h('div',{className:'pk-cast-grid'},
      h('table',null,
        h('thead',null,h('tr',null,h('th',{scope:'col'},t('出场人物','Characters')),
          group.map(({bp,i})=>h('th',{key:i,scope:'col'},h('button',{type:'button',
            'aria-current':index===i?'page':undefined,title:Jb(bp.chapterNumber,t)+' · '+bp.title,
            onClick:()=>select(i)},bp.chapterNumber))))),
        h('tbody',null,people.slice(actorAt*actorLimit,(actorAt+1)*actorLimit).map(([name,chapters])=>
          h('tr',{key:name},
            h('th',{scope:'row'},h('span',{title:name},name),h('small',null,chapters.size)),
            group.map(({bp,i})=>{
              const present=chapters.has(i)
              const label=name+' · '+Jb(bp.chapterNumber,t)+' '+bp.title+' · '+(present?t('已列入','Listed'):t('未列入','Not listed'))
              return h('td',{key:i},h('button',{type:'button',title:label,'aria-label':label,
                'data-listed':present||undefined,'data-left':present&&i>group[0].i&&chapters.has(i-1)||undefined,
                'data-right':present&&i<group.at(-1).i&&chapters.has(i+1)||undefined,onClick:()=>select(i)},
                h('i',{'aria-hidden':true})))
            }))))),
      h('div',{className:'pk-cast-key'},t('按蓝图中的人物名统计，同名合并。数字为出场章数，点任一格打开该章。','Blueprints only. Counts group identical names. Select a cell to open that chapter.')))
  }
  const hint=cast?t('查人物名','Filter by character'):t('找章号、人物、冲突或钩子','Chapter, cast, conflict or hook')
  return h('section',{className:'pk-board','data-view':mode},
    h('div',{className:'pk-board-tools'},
      h('label',null,h(PkGlyph,{name:'find',size:16}),h('input',{'aria-label':hint,placeholder:hint,value:query,
        onChange:e=>change(e.target.value),onKeyDown:e=>{
          if(e.nativeEvent.isComposing||e.keyCode===229)return
          if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();change('')}
          if(e.key==='Enter'&&!cast&&!e.repeat&&group.length){e.preventDefault();select(group[0].i)}
        }}),query&&pkIconButton('close',t('清除','Clear'),()=>change(''))),
      cast&&people.length>actorLimit&&h('div',null,
        pkIconButton('prev',t('上一组人物','Previous cast'),()=>turn(actorAt-1),{disabled:!actorAt}),
        t('人物 ','Cast '),actorAt+1,' / ',Math.ceil(people.length/actorLimit),
        pkIconButton('next',t('下一组人物','Next cast'),()=>turn(actorAt+1),{disabled:actorAt>=Math.ceil(people.length/actorLimit)-1})),
      h('div',null,
        pkIconButton('prev',t('上一组章节','Previous chapters'),()=>seek(page-1),{disabled:page===0}),
        group.length?(page*limit+1)+' – '+(page*limit+group.length)+' / '+scenes.length:'0',
        pkIconButton('next',t('下一组章节','Next chapters'),()=>seek(page+1),{disabled:page>=max}))),
    h('div',{className:'pk-board-scroll',ref:area},
      !group.length||cast&&!people.length?h('div',{className:'pk-map-empty'},cast&&!names.length?t('蓝图还没有填写出场人物。','No cast listed yet.'):t('没有匹配的条目','No matches'),
        query&&h('button',{className:'pk-more',type:'button',onClick:()=>change('')},t('清除筛选','Clear filter'))):
      cast?matrix():h('div',{className:'pk-scenes'},group.map(card))))
}
