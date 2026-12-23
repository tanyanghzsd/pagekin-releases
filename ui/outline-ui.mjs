import {pkChapterNumber} from './quick-search.mjs'
// Mounted on the blueprint toolbar and the batch settings sheet. Only
// user actions open the dialog. State belongs to the current book lease.
function poDifferences(old,next,t) {
  const rows=[]
  const compare=(name,a,b)=>{
    const text=v=>Array.isArray(v)?v.join(' · '):String(v??'')
    if(text(a)!==text(b))rows.push([name,text(a),text(b)])
  }
  const props=[
    ['title','标题','Title'],['role','作用','Role'],['purpose','目标','Purpose'],['characters','出场人物','Cast'],
    ['keyEvents','关键事件','Events'],['suspenseHook','章末钩子','Hook'],['userGuidance','作者要求','Guidance'],['notes','章节要点','Notes']
  ]
  for(const [key,cn,en] of props)compare(t(cn,en),old.bp[key],next.bp[key])
  const details=[
    ['carry','承接','Carry'],['expectation','期待','Expectation'],['obstacle','阻力','Obstacle'],['choice','选择','Decision'],
    ['cost','代价','Cost'],['change','人物状态','State'],['threads','伏笔进度','Threads'],['taboo','禁写','Hold back'],['finish','完成标准','Completion']
  ]
  for(const [key,cn,en] of details)compare(t(cn,en),old.detail?.[key],next.detail?.[key])
  const a=old.detail?.scenes||[],b=next.detail?.scenes||[]
  const show=s=>s?[s.place,s.cast.join(' · '),s.action,s.result].join('\n'):''
  for(let i=0;i<Math.max(a.length,b.length);i++)compare(t('分场 ','Scene ')+(i+1),show(a[i]),show(b[i]))
  return rows
}
// Merge only disjoint edits. Keep scene order and all fields in each scene
// together, so an index never gets matched to a different scene.
function poMergeForm(base,local,remote) {
  if(!base||!local||!remote)return null
  const out={...remote}
  for(const key of new Set([...Object.keys(base),...Object.keys(local)])){
    const old=JSON.stringify(base[key]),mine=JSON.stringify(local[key]),live=JSON.stringify(remote[key])
    if(old===mine)continue
    if(old!==live&&mine!==live)return null
    out[key]=local[key]
  }
  return out
}
function poHoldEdits(path) {
  for(const item of poForms.values()){
    if(path&&!N(item.session.projectPath,path))continue
    item.warn()
    return true
  }
  return false
}
function PoPanel(props) {
  const project=X(s=>s.currentProject)
  const session=W.useMemo(()=>B(project),[project])
  return session?W.createElement(PoSheet,{...props,key:session.leaseId,session}):null
}
function PoSheet({board,batch,session,writer}) {
  const h=W.createElement,t=P(x=>x.text),state=W.useState
  const [open,show]=state(false),[data,view]=state(null),[prefs,configure]=state(null),[settings,setSettings]=state(null)
  const [query,search]=state(''),[removed,undo]=state(null)
  const [section,select]=state(batch?'settings':'plan'),[tab,choose]=state(0)
  const [num,chapter]=state(1),[entry,load]=state(null),[detail,change]=state(null)
  const [start,from]=state('1'),[count,span]=state('5'),[note,brief]=state(''),[retry,reset]=state(false)
  const [busy,working]=state(false),[message,warn]=state(''),[stale,flag]=state(false),[notice,inform]=state('')
  const seq=W.useRef(0),chSeq=W.useRef(0),dirtyKey=W.useRef(null),panel=W.useRef(null)
  W.useEffect(()=>{
    const body=panel.current?.closest('.pi-dialog-body')
    if(body)body.scrollTop=0
  },[open,section,num,message,stale,!!detail])
  const active=d9(x=>x.activeRuns),models=zx(x=>x.models)
  const dirty=!!(board?.dirty||board?.saving)
  const draft=!!detail||!!data&&!!prefs&&JSON.stringify(data.settings)!==JSON.stringify(prefs)
  const unsaved=open&&(detail?JSON.stringify(detail)!==JSON.stringify(entry?.detail):draft)
  W.useLayoutEffect(()=>{
    const id=dirtyKey.current||={}
    if(unsaved)poForms.set(id,{session,warn:()=>warn(t('动态章纲有未保存修改，请先保存或放弃修改再退出。','Save or discard your outline changes before leaving.'))})
    return ()=>{poForms.delete(id)}
  },[session,unsaved,t])
  const error=e=>{if(z(session,Q8()))warn(String(e?.message||e).slice(0,500))}
  const status=active.find(x=>z(session,x.projectSession)&&x.resourceKeys?.includes(X7('blueprints')))
  const busyNow=busy||!!status||dirty||!!board?.authorityError
  const locked=busyNow||stale
  const col=t('第 ','Ch. '),end=t(' 章',''),cn=n=>col+n+end
  const text=(s,cls='po-note')=>h('p',{className:cls},s)
  const btn=(label,onClick,disabled=false,style='')=>h('button',{type:'button',disabled,className:'po-btn '+style,onClick},label)
  const heading=s=>h('h3',null,s)
  const stack=(...kids)=>h('div',{className:'po-stack'},...kids)
  const row=(...kids)=>h('div',{className:'po-row'},...kids)
  const box=(...kids)=>h('div',{className:'po-box'},...kids)
  const field=(label,control)=>h('label',{className:'po-field'},label,control)
  const area=(value,set,maxLength=300,rows=2)=>h('textarea',{disabled:busy,value:value||'',rows,maxLength,onChange:e=>set(e.target.value)})
  const number=(label,value,set,max)=>field(label,h('input',{type:'number',min:1,max,value,onChange:e=>set(e.target.value)}))
  const check=(label,checked,set,disabled=false)=>h('label',{className:'po-check'},h('input',{type:'checkbox',checked,disabled,onChange:e=>set(e.target.checked)}),label)
  const pair=(title,value)=>value?h('div',{className:'po-line'},h('strong',null,title),h('span',null,value)):null
  const reason=r=>({locked:t('锁定','Locked'),author:t('作者蓝图','Author'),manuscript:t('已有正文','Started')})[r]||''
  const label=key=>({facts:t('事实','Facts'),motive:t('动机','Motive'),knowledge:t('知情','Knowledge'),power:t('战力','Power'),time:t('时空','Time'),resources:t('物品','Resources'),repeat:t('重复','Repetition'),progress:t('必要性','Necessity'),expectation:t('期待','Expectation'),threads:t('伏笔','Threads'),length:t('容量','Length'),handoff:t('衔接','Handoff')})[key]||key
  const issue=x=>box(h('b',{className:x.level==='block'?'po-warn':''},cn(x.chapterNumber)+' · '+label(x.kind)+' · '+x.reason),
    pair(t('依据','Basis'),x.basis),pair(t('建议','Fix'),x.fix),row(btn(t('定位','Locate')+' · '+cn(x.chapterNumber),()=>jump(x.chapterNumber,4),draft||busy),
      btn(t('仅选择本章','Set range to chapter'),()=>openRange(x.chapterNumber),draft||busy)))
  const outdated=()=>text(t('定稿依据已变。以下是当时的审核记录，建议复审。','Finalized text has changed. These findings are historical. Review again.'),'po-warn')
  const proof=x=>pair(cn(x.chapterNumber)+' · '+x.change,'「'+x.quote+'」')
  const readChapter=async(n,stamp)=>{
    const id=++chSeq.current
    chapter(n);load(null)
    try{
      const c=await poCall(session,{action:'chapter',chapter:n})
      if(id!==chSeq.current||!z(session,Q8()))return
      if(stamp!==c.stamp){flag(true);return}
      load(c)
    }catch(e){error(e)}
  }
  const read=async(initial=false,result=null,n=null)=>{
    const id=++seq.current
    working(true);warn('');inform('')
    try{
      const v=result||await poCall(session,{action:'view'})
      if(id!==seq.current||!z(session,Q8()))return
      view(v);configure(v.settings);setSettings(v.settings);flag(false)
      const first=Math.min(v.total,v.latest+1)
      const selected=n??(initial?board?.selected?.chapterNumber||first:num)
      if(initial){from(String(first));span('5');choose(0);search('')}
      await readChapter(selected,v.stamp)
    }catch(e){error(e)}
    finally{if(id===seq.current)working(false)}
  }
  W.useEffect(()=>{
    const id=dirtyKey.current||={}
    if(dirty||unsaved)poDirty.set(id,session)
    return ()=>{poDirty.delete(id)}
  },[dirty,session,unsaved])
  W.useEffect(()=>{
    let live=true
    const sync=()=>poCall(session,{action:'settings'}).then(s=>{if(live)setSettings(s)}).catch(error)
    if(batch)sync()
    const off=Vx.on('PAGEKIN_OUTLINE_REFRESH',e=>{
      if(!z(session,e.projectSession)||e.sender&&e.sender===dirtyKey.current)return
      if(open){if(draft){flag(true);inform('')}else void read()}else if(batch)sync()
    })
    return ()=>{live=false;off()}
  },[session,open,draft,num])
  const enter=()=>{show(true);select(batch?'settings':'plan');void read(true)}
  const close=()=>{if(!draft&&!busy){seq.current++;chSeq.current++;show(false);view(null);warn('')}else if(draft)warn(t('有未保存的编辑，请保存或放弃修改。','Save or discard the edits first.'))}
  const mutate=async(args)=>{
    if(locked)return
    working(true);warn('');inform('')
    try{
      const v=await poCall(session,{chapter:num,stamp:data.stamp,...args})
      if(!z(session,Q8()))return
      change(null)
      await read(false,v)
      Vx.emit('PAGEKIN_OUTLINE_REFRESH',{projectSession:session,origin:args.action,sender:dirtyKey.current})
      if(args.action==='restore')Vx.emit('REFRESH_RESOURCE',{resources:['blueprints'],projectSession:session,projectPath:session.projectPath})
    }catch(e){if(draft&&/已变化|Source changed/iu.test(String(e?.message)))flag(true);working(false);error(e)}
  }
  const reconcile=async()=>{
    if(busy||!draft)return
    working(true);warn('');inform('')
    try{
      const fresh=await poCall(session,{action:'view'})
      const live=await poCall(session,{action:'chapter',chapter:num})
      if(!z(session,Q8()))return
      if(fresh.stamp!==live.stamp)throw Error(t('资料仍在变化，请稍后再核对。','The book is changing. Check again shortly.'))
      const merged=detail?live.locked||live.reason==='manuscript'||JSON.stringify(live.bp)!==JSON.stringify(entry.bp)?null:
        poMergeForm(entry.detail,detail,live.detail):poMergeForm(data.settings,prefs,fresh.settings)
      if(!merged)throw Error(t('同一处有更新，或该章已受保护。已保留当前输入，可以复制后再处理。','There are conflicting changes or the chapter is protected. Copy your edits before refreshing.'))
      view(fresh);load(live);setSettings(fresh.settings);configure(detail?fresh.settings:merged)
      if(detail)change(merged)
      flag(false)
      inform(t('已核对更新，当前输入已保留。请确认后保存。','Updates checked. Your edits are retained. Review before saving.'))
    }catch(err){error(err)}finally{working(false)}
  }
  const copyEdits=async()=>{
    try{
      const content=detail?[cn(num)+' '+entry.bp.title,...poDifferences({bp:{}},{bp:entry.bp,detail},t).map(([label,,value])=>label+'\n'+value)].join('\n\n'):prefs.brief
      if(!content)return
      await navigator.clipboard.writeText(content)
      inform(t('已复制到剪贴板。','Copied to clipboard.'))
    }catch{warn(t('无法复制，请选中文字后手动复制。','Select and copy the text manually.'))}
  }
  const trigger=btn(t('动态章纲','Dynamic outlines')+(batch&&settings?' · '+(settings.enabled?t('自动','Auto'):t('手动','Manual')):''),enter,!session||!!board&&!board.projectDataReady,'po-trigger')
  const wrap=(...kids)=>h(W.Fragment,null,...kids)
  if(!open)return trigger
  const missing=detail?.scenes.findIndex(x=>!x.place?.trim()||!x.action?.trim()||!x.result?.trim()||!x.cast.length)??-1
  const actions=row(draft&&btn(t('放弃修改','Discard edits'),()=>{change(null);void read()},busy),
    !draft&&btn(t('刷新','Refresh'),()=>void read(),busy),
    detail?btn(t('保存并锁定','Save and lock'),()=>mutate({action:'edit',detail}),locked||missing>=0,'po-primary'):btn(t('关闭','Close'),close,busy))
  const dialog=content=>wrap(trigger,h(HT,{open:true,onOpenChange:v=>{if(!v)close()},title:t('动态章纲','Dynamic outlines'),keepOnOutsideClick:true,footer:actions},
    h('div',{className:'po-panel',ref:panel},
      notice&&text(notice,'po-state'),message&&text(message,'po-warn'),dirty&&text(t('请先保存蓝图页的编辑。','Save blueprint edits first.'),'po-warn'),
      stale&&text(draft?t('资料已更新。核对后可保留没有冲突的编辑。','Book changed. Check for conflicts to keep your edits.'):t('资料已更新，请刷新。','Book changed. Refresh to continue.'),'po-warn'),
      draft&&stale&&row(btn(t('核对更新','Check for updates'),reconcile,busyNow),
        (detail||prefs.brief)&&btn(detail?t('复制当前详纲','Copy current outline'):t('复制卷计划','Copy volume brief'),copyEdits,busy)),
      status&&text(status.title+' · '+(status.steps?.[status.currentStepIndex]?.name||''),'po-state'),content)))
  if(!data||!prefs)return dialog(text(busy?t('读取本书规划…','Loading…'):t('请刷新重试','Refresh to retry')))
  const {latest,total,chapters,road,report,lastFacts,promises,threads,pending}=data
  const byNumber=new Map(chapters.map(c=>[c.n,c]))
  const upcoming=chapters.filter(x=>x.n>latest),known=new Set([...upcoming.map(x=>x.n),...data.unavailable||[]])
  let gap=latest+1
  while(gap<=total&&known.has(gap))gap++
  const stop=Math.min(total,latest+5),ready=upcoming.filter(x=>x.n<=stop&&x.detailed).length
  const p=poRouteModels(writer),model=id=>models.find(x=>x.id===id)?.name||models.find(x=>x.id===id)?.modelName||id||t('未设置','Unset')
  const notify=text(t('规划用 ','Planner ')+model(p.model)+' · '+t('审核用 ','Reviewer ')+model(p.reviewer))
  const startTask=async mode=>{
    const n=mode==='next'?gap:Number(start)
    const params={start:n,count:Number(count),mode,brief:note,stamp:data.stamp,...retry?{retry:Bx()}:{}}
    working(true);warn('');inform('')
    try{
      if(!p.model)throw Error(t('先在设置中选择模型。','Select a model first.'))
      await poManual(session,params,t)
      if(!z(session,Q8()))return
      reset(false);show(false);view(null);lx({kind:'run',facet:'tasks'})
    }catch(e){error(e)}finally{working(false)}
  }
  const noCount=!Number.isInteger(+count)||+count<1||+count>5,invalid=!(+start>=1&&+start<=total&&Number.isInteger(+start))
  const cannot=locked||draft||noCount||!p.model
  const range=noCount||invalid?[]:Array.from({length:Math.min(+count,total-Number(start)+1)},(_,i)=>+start+i)
  const protectedChapters=range.filter(n=>byNumber.get(n)?.reason||data.unavailable?.includes(n))
  const emptyRange=range.filter(n=>!known.has(n)&&n>latest)
  const rewritable=range.filter(n=>n>latest&&byNumber.has(n)&&!protectedChapters.includes(n))
  const controls=h('div',{className:'po-box po-plan'},
    !p.model&&text(t('仍可逐章查看和编辑。生成或审核前，请在设置中选择规划模型或默认模型。','Choose a planning or default model in Settings to generate or review. You can still browse and edit chapters.'),'po-model-note'),
    row(number(t('起始章','From'),start,from,total),number(t('章数，最多 5','Count, up to 5'),count,span,5),
      btn(t('从选中章开始','Use selected chapter'),()=>from(String(num)))),
    !!range.length&&text(t('选中 ','Range ')+cn(range[0])+(range.length>1?' – '+cn(range.at(-1)):'')+
      t(' · 缺蓝图 ',' · Missing ')+emptyRange.length+t(' · 可重排 ',' · Editable ')+rewritable.length+
      t(' · 保护 ',' · Protected ')+protectedChapters.length,'po-state'),
    field(t('本轮要求，可选','Optional instructions for this run'),area(note,brief,4000)),
    row(btn(t('生成新章纲','Fill gaps'),()=>startTask('create'),cannot||invalid||+start<=latest||!emptyRange.length,'po-primary'),
      btn(t('智能续写','Continue')+(gap<=total?' · '+gap:''),()=>startTask('next'),cannot||gap>total),
      btn(t('原蓝图补分场','Expand existing'),()=>startTask('expand'),cannot||invalid||+start<=latest),
      btn(t('审核章纲','Review'),()=>startTask('audit'),cannot||invalid||!range.some(n=>byNumber.has(n))),
      btn(t('调整后续剧情','Replan'),()=>startTask('adjust'),cannot||invalid||+start<=latest||!rewritable.length&&!emptyRange.length)),
    h('details',{className:'po-plan-help'},h('summary',null,t('操作说明与重试选项','Actions and retry options')),
    text(t('生成只填空缺，续写从定稿后首个空缺开始。补分场保留原蓝图。调整会改写范围内可编辑的动态章纲。审核只出报告。','Fill gaps preserves existing plans. Continue starts at the first gap. Expand preserves existing blueprints. Replan replaces eligible outlines. Review only reports.')),
    check(t('重新请求模型，放弃复用中断进度','Request new results and skip saved progress'),retry,reset)),p.model&&notify,
    p.model&&text(t('调用模型可能产生费用。按原条件重试可复用进度。','Model charges may apply. Retry with the same inputs to reuse progress.')))

  const v=road?.volume
  const plan=()=>stack(controls,
    v&&box(heading(t('本卷走向','Volume arc')),pair(t('目标','Goal'),v.goal),pair(t('势力与阻力','Opposition'),v.opposition),pair(t('成长','Growth'),v.growth),pair(t('高潮','Climax'),v.climax),pair(t('暂不揭露','Hold back'),v.boundary)),
    road?.beats?.length&&box(heading(t('中期路线','Roadmap')),...road.beats.map(x=>pair(cn(x.chapterNumber),x.move+' · '+x.payoff))),
    data.last&&text(t('最近更新 ','Last updated ')+new Date(data.last.at).toLocaleString()+' · '+(data.last.changed.length?data.last.changed.map(cn).join(' / '):t('保留原章纲','No outlines changed'))))
  const settingsBody=()=>stack(box(heading(t('本卷计划与作者约束','Volume direction and author constraints')),
    area(prefs.brief,x=>configure({...prefs,brief:x}),4000,4),
    text(t('写下卷目标、对手意图、实力边界、阶段转折、必须兑现与绝不能提前发生的事。','Set goals, obstacles, power limits, turns, promises and forbidden revelations.'))),
    box(heading(t('本书自动规划','Automation for this book')),
      ...[['enabled','批量写作和定稿时使用动态章纲','Enable during batch writing and finalization'],
        ['fill','批量写作前补齐本章','Fill missing chapters before batch drafting'],
        ['keep','滚动备齐后续五章，全书结尾按剩余章数','Keep the next five planned, up to the book limit'],
        ['audit','独立审核十二项逻辑','Run independent logic review'],
        ['repair','尝试修正一次并复验','Allow one repair and recheck'],
        ['refresh','定稿后按实际变化调整受影响的章纲','Adjust affected plans against finalized chapters']
      ].map(([k,zh,en])=>check(t(zh,en),prefs[k],x=>configure({...prefs,[k]:x}),busy||k==='repair'&&!prefs.audit)),
      text(t('始终保护作者蓝图、手改章、锁定章与已有正文。审核和修正选项同时用于手动生成。开启自动规划后，定稿和批量写作可能增加模型费用。','Author edits, locks and manuscripts stay protected. Review and repair also apply to manual generation. Automation can add model costs.')),notify,
      row(btn(t('保存本书设置','Save settings'),()=>mutate({action:'configure',settings:prefs}),!draft||locked,'po-primary'))))
  const arcs=()=>stack(
    box(heading(t('最近定稿依据','Latest finalized evidence')),...(lastFacts?.items?.map(proof)||[text(t('尚无引文','No evidence saved yet'))])),
    box(heading(t('期待与伏笔','Promises and foreshadowing')),
      ...promises.slice().sort((a,b)=>a.due-b.due).map(x=>stack(pair(x.name,cn(x.opened)+' → '+cn(x.due)+' · '+({planned:t('计划','Planned'),open:t('已埋','Open'),advanced:t('推进','Advanced'),paid:t('兑现','Paid')})[x.status]),text(x.condition),x.proof&&proof(x.proof))),
      !promises.length&&text(t('暂无规划记录','No planned promises'))),
    box(heading(t('剧情与伏笔中的待办','Open narrative threads')),...threads.map(x=>pair(x.title||String(x.id),x.due?cn(x.due):t('未定回收章','No due chapter'))),
      !threads.length&&text(t('暂无待办','No open threads'))))
  const edits=()=>{if(!entry)return text(t('正在读取…','Loading…'))
    const b=entry.bp,d=detail||entry.detail,canEdit=b&&!entry.locked&&entry.reason!=='manuscript'
    const update=(k,title)=>detail?field(title,area(detail[k],x=>change({...detail,[k]:x}))):pair(title,d?.[k])
    const setScenes=(scenes,focus)=>{
      change({...detail,scenes})
      if(focus!==undefined)requestAnimationFrame(()=>panel.current?.querySelectorAll('.po-scene')[focus]?.querySelector('textarea')?.focus())
    }
    const scene=(item,index)=>{
      const edit=(key,value)=>setScenes(detail.scenes.map((s,i)=>i===index?{...s,[key]:value}:s))
      const input=(key,title)=>detail?field(title,area(item[key],x=>edit(key,x),220)):pair(title,item[key])
      const move=to=>{
        const scenes=detail.scenes.slice()
        scenes.splice(to,0,...scenes.splice(index,1))
        setScenes(scenes,to)
      }
      const drop=()=>{
        undo({item,index})
        setScenes(detail.scenes.filter((_,i)=>i!==index))
      }
      const cast=()=>h('fieldset',{className:'po-cast'},h('legend',null,t('出场人物','Cast')+' · '+item.cast.length),
        row(...[...new Set(b.characters)].map(name=>{
          const on=item.cast.includes(name)
          return check(name,on,yes=>edit('cast',yes?[...item.cast,name]:item.cast.filter(x=>x!==name)),
            busy||(!on&&item.cast.length>=12))
        })))
      return h('div',{className:'po-box po-scene',key:index},row(heading(t('场景 ','Scene ')+(index+1)),
        detail&&row(btn(t('上移','Move up'),()=>move(index-1),busy||!index),btn(t('下移','Move down'),()=>move(index+1),busy||index===detail.scenes.length-1),
          btn(t('移除','Remove'),drop,busy||detail.scenes.length===1))),
        input('place',t('时地','Setting')),detail?cast():pair(t('人物','Cast'),item.cast.join(' · ')),
        input('action',t('动作','Action')),input('result',t('结果','Result')))
    }
    const sceneActions=()=>row(
      btn(t('新增场景','Add scene'),()=>setScenes([...detail.scenes,{place:'',cast:b.characters.length===1?[b.characters[0]]:[],action:'',result:''}],detail.scenes.length),busy||detail.scenes.length>=5),
      text(detail.scenes.length+' / 5'),
      removed&&btn(t('撤销移除','Undo removal'),()=>{
        const scenes=detail.scenes.slice()
        scenes.splice(removed.index,0,removed.item)
        setScenes(scenes,Math.min(removed.index,scenes.length-1));undo(null)
      },busy||detail.scenes.length>=5))
    const audit=entry.audit
    const panes=[
      ()=>stack(pair(t('作用','Role'),b.role),pair(t('目标','Purpose'),b.purpose),pair(t('关键事件','Events'),b.keyEvents),pair(t('章末钩子','Hook'),b.suspenseHook),
        pair(t('作者要求','Guidance'),b.userGuidance),pair(t('调整原因','Rationale'),entry.change),update('carry',t('承接','Carry')),update('finish',t('完成标准','Completion'))),
      ()=>stack(detail&&sceneActions(),...(d?.scenes.map(scene)||[])),
      ()=>stack(pair(t('出场人物','Cast'),b.characters.join(' · ')),update('obstacle',t('阻力','Obstacle')),update('choice',t('选择','Decision')),update('cost',t('代价','Cost')),update('change',t('状态与知情','Changes and knowledge'))),
      ()=>stack(update('expectation',t('期待','Expectation')),update('threads',t('伏笔进度','Threads')),update('taboo',t('禁写','Hold back'))),
      ()=>audit?stack(entry.auditLegacy&&text(t('旧引文归属不明，建议复审。','Legacy citations are unverified. Review again.')),entry.auditHistorical&&outdated(),pair(t('前因','Cause'),audit.cause),pair(t('删章损失','What would be lost'),audit.consequence),pair(entry.auditHistorical?t('当时通过','Passed at the time'):t('通过','Passed'),audit.passed.map(label).join(' · ')),...audit.issues.map(x=>issue({...x,chapterNumber:num})),
        ...(audit.resolutions||[]).map(x=>box(heading(t('原问题复核','Earlier issue')+' · '+label(x.kind)),
          pair(t('原问题','Original'),x.reason),pair(t('本章依据','Current passage'),'「'+x.quote+'」'),
          pair(x.status==='resolved'?t('已解决','Resolved'):t('未解决','Open'),x.basis))),
        ...entry.auditFacts.map(proof)):text(t('本章暂无审核记录。','No review for this chapter.'))
    ]
    return stack(
      !detail&&finder(),
      detail?heading(cn(num)+' '+(b?.title||'')+' · '+t('编辑详纲','Editing details')):row(btn(t('上一章','Previous'),()=>readChapter(num-1,data.stamp),num<=1||draft),h('strong',null,cn(num)+' '+(b?.title||'')),btn(t('下一章','Next'),()=>readChapter(num+1,data.stamp),num>=total||draft)),
      !b&&text(t('本章暂无蓝图。','No blueprint yet.')),
      b&&!detail&&row(text(reason(entry.reason)||t('可调整','Editable')),
        entry.reason!=='manuscript'&&btn(entry.locked?t('解除锁定','Unlock'):t('锁定本章','Lock'),()=>mutate({action:'lock',locked:!entry.locked}),locked||draft),
        canEdit&&d&&btn(t('编辑详纲','Edit details'),()=>{undo(null);change(d)},locked)),
      missing>=0&&row(text(t('请补全场景 ','Complete scene ')+(missing+1)+t(' 的时地、人物、动作和结果。',' with setting, cast, action and result.'),'po-warn'),
        btn(t('去补全','Go to scene'),()=>{choose(1);setScenes(detail.scenes,missing)})),
      b&&!detail&&compare(entry.previous,entry,canEdit),
      b&&row(...[t('基本','Basics'),t('分场','Scenes'),t('人物状态','Characters'),t('期待与伏笔','Promises'),t('逻辑审核','Review')].map((x,i)=>btn(x,()=>choose(i),false,i===tab?'po-active':''))),
      b&&!d&&tab!==4&&text(t('沿用蓝图页内容。手动蓝图和已写章节不会自动重排。','Uses the existing blueprint. Author plans and manuscripts are protected.')),
      (b||tab===4&&audit)&&panes[tab]())
  }
  const jump=(n,pane=0)=>{search('');select('detail');choose(pane);void readChapter(n,data.stamp)}
  const openRange=n=>{
    search('');chapter(n);from(String(n));span('1');select('plan')
    void readChapter(n,data.stamp)
  }
  const finder=()=>{
    const term=query.trim().normalize('NFKC').toLowerCase(),n=pkChapterNumber(term)
    const results=!term?[]:n!==null?(n>0&&n<=total?[byNumber.get(n)||{n}]:[]):chapters.filter(c=>c.title?.normalize('NFKC').toLowerCase().includes(term)).slice(0,8)
    const label=t('输入章号或标题定位','Find by number or title')
    return stack(row(h('input',{type:'search','aria-label':label,placeholder:label,value:query,disabled:draft||busy,className:'po-find',
      onChange:e=>search(e.target.value),onKeyDown:e=>{
        if(e.nativeEvent?.isComposing||e.keyCode===229)return
        if(e.key==='Enter'&&results.length){e.preventDefault();jump(results[0].n)}
      }}),btn(t('在规划中选中本章','Plan this chapter'),()=>openRange(num),draft||busy)),
      term&&(results.length?row(...results.map(c=>btn(cn(c.n)+' '+(c.title||t('暂无蓝图','No plan')),()=>jump(c.n),draft||busy))):text(t('未找到匹配章节。','No matching chapters.'))))
  }
  const compare=(previous,now,allow)=>{
    if(!previous?.bp)return null
    const diff=poDifferences(previous,now,t)
    if(!diff.length)return null
    return h('details',{key:'versions-'+num,className:'po-diff'},h('summary',null,t('对照上一版','Compare versions')+' · '+diff.length),
      h('div',{className:'po-side'},h('strong',null,t('上一版','Previous')),h('strong',null,t('当前版','Current'))),
      ...diff.map(([name,before,after])=>h('div',{className:'po-comp'},h('b',null,name),
        h('div',{className:'po-side'},h('span',null,before||'—'),h('span',null,after||'—')))),
      allow?row(btn(t('恢复上一版并锁定','Restore previous and lock'),()=>mutate({action:'restore'}),locked||draft),text(t('恢复后可解锁并切回当前版。','Unlock to switch back after restoring.'))):text(t('已锁定或已有正文，仅可对照。','Read only for locked or started chapters.')))
  }
  const queue=()=>stack(
    pending?.issues?.length?stack(heading(t('未通过，已暂停','Blocked')),...(pending.groups||[{chapters:[...new Set(pending.issues.map(x=>x.chapterNumber))],facts:[],legacy:true}]).map(g=>stack(
      heading(g.chapters.map(cn).join(' · ')+(g.at?'  '+new Date(g.at).toLocaleString():'')),
      g.historical&&outdated(),
      ...pending.issues.filter(x=>g.chapters.includes(x.chapterNumber)).map(issue),
      g.legacy&&text(t('旧报告无法核对引文归属，请复审本章。','Earlier citations cannot be linked reliably. Review this chapter again.')),
      ...g.facts.map(proof)))):text(t('目前没有阻断问题。','No blocking issues.')),
    report&&box(heading(t('最近一次检查','Most recent check')),report.historical&&outdated(),
      text(new Date(report.at).toLocaleString()+' · '+report.checks.map(x=>cn(x.chapterNumber)).join(' / ')),...report.checks.flatMap(x=>x.issues.filter(k=>k.level==='advice').map(k=>issue({...k,chapterNumber:x.chapterNumber}))),
      ...(report.facts||[]).map(proof)),
    data.pendingSync.length>0&&text(t('角色同步尚未完成，下次执行将重试。','Pending character sync will retry next run.')))
  const screens=[['plan',t('规划','Plan'),plan],['detail',t('逐章','Chapters'),edits],['promises',t('线索','Threads'),arcs],['report',t('待处理','Issues')+' '+(pending?.issues?.length||0),queue],['settings',t('设置','Settings'),settingsBody]]
  const nearby=Array.from({length:Math.max(0,Math.min(total-latest,5))},(_,i)=>latest+i+1)
  return dialog(stack(
    !detail&&h('div',{className:'po-metrics'},
      h('span',null,t('定稿 ','Finalized '),h('b',null,latest+' / '+total)),
      h('span',null,t('近期详纲 ','Detailed '),h('b',null,ready+' / '+nearby.length)),
      h('span',null,t('走向至 ','Through '),h('b',null,road?.beats?.at(-1)?.chapterNumber||'—')),
      h('span',{className:'po-mode'},data.settings.enabled?t('自动规划','Automation on'):t('手动规划','Manual'))),
    !detail&&h('nav',{className:'po-nav','aria-label':t('章纲栏目','Outline sections')},...screens.map(([id,name])=>
      h('button',{type:'button','aria-current':section===id?'page':undefined,disabled:draft&&section!==id,onClick:()=>select(id),
      className:id==='report'&&pending?.issues?.length?'po-alert':''},name))),
    !detail&&!batch&&['plan','detail'].includes(section)&&nearby.length>0&&h('div',{className:'po-near'},...nearby.map(n=>{
      const book=byNumber.get(n),gap=!known.has(n)
      const kind=book?.issues?'conflict':gap?'gap':book?.reason?'locked':'ready'
      const hint=book?.issues?t('待处理','Issue'):reason(book?.reason)||(book?.detailed?t('详纲','Ready'):book?t('蓝图','Plan'):gap?t('空缺','Missing'):t('已有正文','Started'))
      return h('button',{type:'button',disabled:draft||busy,onClick:()=>jump(n),className:'po-near-'+kind,title:book?.title||cn(n),
        'aria-current':section==='detail'&&num===n?'true':undefined},h('b',null,cn(n)),h('span',null,hint))
    })),
    h('div',{className:'po-content',key:section},screens.find(x=>x[0]===section)[2]())))
}
export const outlineUI=[pkChapterNumber,poDifferences,'const poForms=new Map()',poMergeForm,poHoldEdits,PoPanel,PoSheet]
