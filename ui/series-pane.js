// Read-only companion. Keep scans local to this instance and invalidate late IPC results.
function PkSeriesPane({desk,tab,chapter,chapters,bp}) {
  const t=P(s=>s.text),h=W.createElement,en=P(s=>s.locale)==='en-US'
  const [span,setSpan]=W.useState(10),[mode,setMode]=W.useState('echo')
  const [attempt,reload]=W.useReducer(x=>x+1,0),[data,setData]=W.useState(null)
  const [term,setTerm]=W.useState(''),[count,setCount]=W.useState(12)
  const [changed,mark]=W.useState(false)
  const session=Q8()
  const view=()=>{
    const root=desk.root.current?.querySelector('.stage-ch-prose .cm-editor')
    if(!root||tab.id!==Y.getState().activeTabId||!session||!z(session,Q8())||!pkFindOwnsTab(session,tab))return
    const v=Ud.findFromDOM(root)
    if(v&&!v.destroyed)return v
  }
  const overview=span===0||span===-1
  const start=overview?1:Math.max(1,chapter-span+1)
  const prior=chapters.filter(r=>r.number>=start&&r.number<chapter&&r.draft).sort((a,b)=>a.number-b.number)
  const stamp=JSON.stringify([session?.leaseId,tab.id,chapter,span,attempt,...prior.map(r=>[r.number,r.draft.id,r.draft.version,r.draft.contentRevision,r.draft.status])])
  W.useEffect(()=>{
    let alive=true,timer
    const live=()=>alive&&session&&z(session,Q8())&&pkFindOwnsTab(session,tab)
    async function run(){
      const editor=view()
      if(!editor){if(live())timer=setTimeout(run,180);return}
      const doc=editor.state.doc
      mark(false)
      setCount(12)
      const rows=[]
      const list=async channel=>{
        try {const result=await H.invokeWithProjectSession(session,channel,session.projectPath)
          return Array.isArray(result)?result:null
        }catch{return null}
      }
      const aux=Promise.all([list('db:blueprint-get-all'),list('db:narrative-thread-list'),poCall(session,{action:'view'}).catch(()=>null)])
      let units=0
      for(let n=0;n<prior.length;n+=4) {
        if(!live())return
        await Promise.all(prior.slice(n,n+4).map(async r=>{
          const d=r.draft
          try{
            const x=await H.invokeWithProjectSession(session,'db:draft-get-full',d.id,session.projectPath)
            if(x?.id!==d.id||x.version!==d.version||x.chapterNumber!==r.number||x.status!==d.status||
               (d.contentRevision!=null&&x.contentRevision!=null&&d.contentRevision!==x.contentRevision)||!x.content?.trim())throw Error()
            units+=x.content.replace(/\s/g,'').length
            rows.push({n:r.number,body:x.content,status:d.status})
          } catch { /* Gap is reported from the final range. */ }
        }))
        if(span===-1&&units>=300000)break
      }
      const [plans,threads,outline]=await aux
      if(!live())return
      rows.push({n:chapter,body:doc.toString()})
      rows.sort((a,b)=>a.n-b.n)
      if(span===-1){
        let total=0
        const cutoff=rows.findIndex(r=>(total+=r.body.replace(/\s/g,'').length)>=300000)
        if(cutoff>=0)rows.length=cutoff+1
      }
      const scan=pkSeriesScan(rows,{en})
      let part=scan.next(),tick=performance.now()
      while(!part.done){
        if(performance.now()-tick>20){
          await new Promise(resolve=>setTimeout(resolve,0))
          if(!live())return
          tick=performance.now()
        }
        part=scan.next()
      }
      const report=part.value
      if(!live())return
      setData({stamp,rows,report,doc,plans,threads,outline})
      const watch=()=>{if(!live())return;mark(view()?.state.doc!==doc);timer=setTimeout(watch,450)}
      watch()
    }
    run().catch(()=>{if(live())setData({stamp,error:true})})
    return ()=>{alive=false;clearTimeout(timer)}
  },[stamp,en])
  const button=(label,onClick,props={})=>h('button',{type:'button',onClick,...props},label)
  const label=n=>Jb(n,t)
  const bar=h('div',{className:'pk-series-range'},h('strong',null,t('连读','Read across')),
    ...[3,10,30].map(n=>button(n+t(' 章',' ch'),()=>setSpan(n),{key:n,'aria-pressed':n===span})),
    button(t('刷新','Refresh'),reload),
    h('div',{className:'pk-series-extra'},
      button(t('前 30 万字','First 300k chars'),()=>setSpan(-1),{'aria-pressed':span===-1}),
      button(t('从首章读到本章','From start'),()=>setSpan(0),{'aria-pressed':span===0})))
  const wrap=(...nodes)=>h('section',{className:'pk-series'},bar,...nodes)
  if(data?.stamp!==stamp||data.error)return wrap(h('p',{role:'status'},data?.error?t('读取失败，请刷新。','Refresh to retry.'):t('正在对照前文…','Comparing chapters…')))
  const {report,rows,plans,threads,outline}=data
  const last=rows.at(-1)?.n||chapter
  const total=report.arc.reduce((s,a)=>s+a.length,0)
  const gaps=last-start+1-rows.length
  const go=ref=>{
    const v=view()
    if(!v||v.composing)return
    if(ref.n!==chapter){desk.root.current?.pkCompareChapter?.(ref.n);return}
    if(v.state.doc!==data.doc){mark(true);return}
    v.dispatch({selection:{anchor:ref.at,head:ref.at+ref.len},effects:Ud.scrollIntoView(ref.at,{y:'center'}),userEvent:'select.pointer'})
    v.focus()
  }
  const cite=(ref,key=ref.n+'-'+ref.at)=>button(h(W.Fragment,null,h('b',null,ref.n===chapter?t('本章','Here'):label(ref.n)),ref.quote),()=>go(ref),
    {key,className:'pk-series-cite',disabled:changed&&ref.n===chapter,title:ref.n===chapter?t('选中原文','Select text'):t('打开对照','Compare')})
  const modes=[['echo',t('重复','Echoes')],['arc',t('推进','Beats')],['pay',t('期待','Payoff')],['ledger',t('设定与账目','Rules')]]
  const select=k=>{setMode(k);setCount(12);setTerm('')}
  let nodes=[],note=''
  const card=(key,title,children,open=false)=>h('details',{key,open:open||undefined},h('summary',null,title),children)
  if(mode==='echo'){
    note=t('核对前文已说过的内容。保留有意呼应、必要术语和人物口头禅。','Check for unnecessary repetition. Keep motifs, terminology and character voice.')
    note+=t(' 近似句按滚动 10 章比对。',' Similar sentences use a rolling 10-chapter window.')
    const all=[...report.groups.filter(x=>x.kind==='motive'),...report.near.slice(0,4),...report.recurring,...report.groups.filter(x=>x.kind!=='motive'),...report.near.slice(4)]
    nodes=all.map((p,i)=>{
      const lead=p.kind==='open'?t('开头 · ','Opening · '):p.kind==='end'?t('结尾 · ','Ending · '):''
      const name=lead+p.label+'  ·  '+(p.count?p.count+t(' 次',' hits'):p.refs.map(r=>r.n).join(' ↔ '))
      return ()=>card('r'+i,name,h(W.Fragment,null,p.refs.slice(-12).reverse().map(r=>cite(r)),p.refs.length>12&&h('p',null,t('列出最近 12 章，查词可追溯更早原文。','Showing 12 recent chapters. Search for earlier text.'))),i===0)
    })
  } else if(mode==='arc'){
    note=t('逐章对照章纲与实际收尾。删去这一章，后文会少掉哪次选择、情感或后果？引号占比按非空段首统计。','Compare each plan with the ending. What choice, emotion or consequence would be lost? Quote share counts paragraphs starting with quotes.')
    nodes=report.arc.slice().reverse().map((a,i)=>{
      return ()=>{
        const plan=a.n===chapter&&bp?bp:plans?.find(x=>x.chapterNumber===a.n)
        const actions=a.actions.filter(x=>x.at<a.ref.at)
        return card('a'+a.n,label(a.n)+' · '+a.length+t(' 字符',' chars')+' · '+a.dialogue+t('% 引号','% quoted'),
        h(W.Fragment,null,h('p',null,t('章纲 · ','Plan · '),plan?.keyEvents||plan?.purpose||t('没有记录关键事件','No planned event')),
          actions.length>0&&h('p',null,t('可能的选择或变化','Possible choice or change')),actions.map(r=>cite(r)),
          h('p',null,t('实际收尾','Ending')),cite(a.ref)),i===0)
      }
    })
  } else if(mode==='pay'){
    note=t('章纲里的期待仍属计划。检查后文有没有行动、代价或情绪回报。线索状态来自「剧情与伏笔」。','Hooks are plans. Look for action, cost or emotional payoff. Thread status comes from the plot tracker.')
    const open=(threads||[]).filter(x=>x.targetStartChapter<=last&&x.status!=='abandoned'&&x.status!=='resolved').sort((a,b)=>a.targetEndChapter-b.targetEndChapter)
    nodes=open.map(x=>card('t'+x.id,x.title+' · '+label(x.targetEndChapter)+(x.targetEndChapter<last?t(' 已过计划章',' overdue'):''),
      h('p',null,x.authorIntent||x.type)))
    for(const p of (outline?.promises||[]).filter(p=>p.opened<=last&&(!p.proof||p.proof.chapterNumber<=last)).sort((a,b)=>b.due-a.due)){
      const status={planned:t('计划','Planned'),open:t('已埋','Open'),advanced:t('推进','Advanced'),paid:t('兑现','Paid')}[p.status]
      const src=rows.find(r=>r.n===p.proof?.chapterNumber),at=src&&p.proof?.quote?src.body.indexOf(p.proof.quote):-1
      nodes.unshift(card('promise'+p.opened+p.name,p.name+' · '+status,
        h(W.Fragment,null,h('p',null,label(p.opened)+' → '+label(p.due)+(p.status!=='paid'&&p.due<last?t(' 已过计划章',' overdue'):'')),
          h('p',null,p.condition),at>=0&&cite({n:src.n,at,len:p.proof.quote.length,quote:p.proof.quote})),p.status!=='paid'&&p.due<=last))
    }
    if(!outline)note+=t(' 动态章纲读取失败。',' Outline unavailable.')
    for(const p of (plans||[]).filter(p=>p.chapterNumber>=start&&p.chapterNumber<=last&&p.suspenseHook?.trim()).sort((a,b)=>a.chapterNumber-b.chapterNumber)){
      const evidence=report.arc.find(a=>a.n===p.chapterNumber)
      nodes.push(card('p'+p.chapterNumber,label(p.chapterNumber)+' · '+t('计划悬念','Planned hook'),
        h(W.Fragment,null,h('p',null,p.suspenseHook),evidence&&cite(evidence.ref)),!nodes.length))
    }
    if(!threads)note+=t(' 线索读取失败。',' Thread data unavailable.')
  } else {
    note=t('按原句查数量、归属和规则。估值、借款、传闻和猜想需单独核实。输入词语可跨章追溯。','Trace quantities, ownership and rules. Verify estimates, loans and guesses. Search a term to trace its use.')
    const refs=[...report.alerts,...report.amounts].sort((a,b)=>b.n-a.n||a.at-b.at)
    const calcs=report.calculations.slice().sort((a,b)=>Number(b.stated!==b.expected)-Number(a.stated!==a.expected)||b.n-a.n)
    nodes=calcs.map((r,i)=>()=>card('math'+i,(r.stated===r.expected?t('相符','Matches'):t('待核','Check'))+' · '+r.formula,
      h(W.Fragment,null,h('p',null,t('原文结果 ','In text ')+r.stated),cite(r)),i===0))
    nodes.push(...refs.map((r,i)=>()=>cite(r,'l'+i)))
    note+=t(' 仅试算同句同单位的明确整数收支与单价乘数量。',' Arithmetic covers explicit same-unit integers in one sentence.')
    if(report.amounts.length===2000||report.alerts.length===600)note+=t(' 摘录已达显示上限，请缩小范围或查词。',' Excerpt cap reached. Narrow the range or search.')
  }
  if(!plans&&['arc','pay'].includes(mode))note+=t(' 章纲读取失败。',' Plan unavailable.')
  if(term.trim()){
    nodes=[]
    for(const r of rows.slice().reverse()){
      if(nodes.length>=500)break
      const k=term.trim()
      for(let at=r.body.indexOf(k);at!==-1&&nodes.length<500;at=r.body.indexOf(k,at+k.length)){
        const q=r.body.slice(Math.max(0,at-18),at+k.length+28)
        nodes.push(()=>cite({n:r.n,at,len:k.length,quote:q}))
      }
    }
    note=t('逐字匹配，最多显示最近 500 处。','Up to 500 recent exact matches.')
  }

  return wrap(
    h('p',{className:'pk-series-meta'},t('第 '+start+'–'+last+' 章','Ch. '+start+'–'+last)+' · '+total.toLocaleString()+t(' 字符',' chars')+' · '+t('本地','Local')),
    h('p',null,t('前章取已存稿，本章取编辑稿。','Saved history and live chapter.')+(span===-1?t(' 按非空白字符取整章。',' Whole chapters, excluding spaces.'):'')),
    last===chapter&&!rows.at(-1)?.body.trim()&&h('p',{role:'status'},t('本章暂无正文。','Current draft is empty.')),
    changed&&last===chapter&&h('p',{role:'status'},t('正文有改动，刷新后可重新定位。','Draft changed. Refresh to jump.')),
    gaps>0&&h('p',{role:'status'},t('缺稿或读取失败，已跳过 ','Missing or unreadable · ')+gaps+t(' 章',' chapters')),
    h('div',{className:'pk-series-tabs'},modes.map(([k,v])=>button(v,()=>select(k),{key:k,'aria-pressed':k===mode}))),
    h('input',{type:'search',maxLength:80,placeholder:t('追溯人名、物品、规则或用词','Trace names, items or rules'),'aria-label':t('连读查词','Search chapters'),value:term,onChange:e=>{setTerm(e.target.value);setCount(12)}}),
    h('p',null,note),
    h('div',{key:mode+attempt+term,className:'pk-series-list'},nodes.length?nodes.slice(0,count).map(x=>typeof x==='function'?x():x):h('p',null,t('当前范围暂无匹配记录。','No matches in this range.'))),
    nodes.length>count&&button(t('再看 12 条','Show 12 more'),()=>setCount(count+12),{className:'pk-more'}))
}
