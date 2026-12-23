// Match the ordinary directory command. Explicit intervals can only append.
// "Next" clips at the end of the book. An overwrite starts at chapter one.
export function pkPlanRange(t,limit,total,next,mode,overwrite,amount,start,end){
  const fail=error=>({error,count:0})
  const valid=n=>Number.isSafeInteger(n)&&n>0
  if(!valid(total)||!valid(next))return fail(t('请先检查作品的总章数。','Check the book length first.'))
  const replace=mode!=='range'&&overwrite==='full'
  if(!replace&&next>total)return fail(t('已到全书末章，没有可追加的章节。可在设定中增加总章数。','No chapters remain to append. You can increase the chapter count in Setup.'))
  const from=mode==='range'?Number(start):replace?1:next
  if(mode==='front'&&(!valid(Number(amount))||Number(amount)>limit))
    return fail(t('本次章数请填 1 到 '+limit+' 之间的整数。','Enter a whole number of chapters from 1 to '+limit+'.'))
  const to=mode==='range'?Number(end):mode==='full'?total:Math.min(total,from+Number(amount)-1)
  if(!valid(from)||!valid(to))return fail(t('请输入有效的起始章和结束章。','Enter whole chapter numbers for both ends.'))
  if(from>total||to>total)return fail(t('全书共 '+total+' 章，请缩小范围。','The book ends at chapter '+total+'. Choose a shorter range.'))
  if(!replace&&from<next)return fail(t('保留已有内容时，最早从第 '+next+' 章开始。','To keep existing chapters, start at chapter '+next+' or later.'))
  if(to<from)return fail(t('结束章不能早于起始章。','The last chapter cannot precede the first.'))
  const count=to-from+1
  if(count>limit)return fail(t('一次最多生成 '+limit+' 章，请缩小范围。','Generate up to '+limit+' chapters at once. Shorten the range.'))
  const label=count===1?t('第 '+from+' 章','Chapter '+from):t('第 '+from+'–'+to+' 章','Chapters '+from+'–'+to)
  return {from,to,count,label,replace,clipped:mode==='front'&&count<Number(amount)}
}

export function pkPlanSummary(props){
  const {t:state}=props
  const {text:t,plan,previewCost:cost}=state
  const h=W.createElement
  if(state.authorityLoading||state.authorityError)return null
  const message=plan.error||state.unitError
  if(message)return h('p',{className:'pk-plan-status pk-plan-warn',role:'status'},message)
  return h('div',{className:'pk-plan-status',role:'status'},
    h('strong',null,plan.label,t('，共 '+plan.count+' 章',' · '+plan.count+' '+(plan.count===1?'chapter':'chapters'))),
    plan.clipped&&h('span',null,t('只剩 '+plan.count+' 章。','Only '+plan.count+' left.')),
    h('span',null,t('每批最多 5 章，预计至少调用模型 '+cost.expectedCalls+' 次。','Up to 5 chapters per batch. Estimated minimum of '+cost.expectedCalls+' model '+(cost.expectedCalls===1?'call.':'calls.'))),
    h('span',null,cost.exceedsHardLimit?t('范围较大，预算用尽时只保存已验证的连续章节。','This is a large range. If the budget runs out, only the validated prefix is saved.'):t('含重试最多 '+cost.recoveryCallBound+' 次。','Up to '+cost.recoveryCallBound+' calls including splits and retries.')))
}

export function pkPlanConfirm(t,request){
  const end=request.startChapter+request.count-1
  const span=end===1?t('第 1 章','chapter 1'):t('第 1–'+end+' 章','chapters 1–'+end)
  return t('将重新生成'+span+'，替换这个范围内的已有蓝图。后续蓝图、草稿和正文不受影响。',
    'Regenerate '+span+' and replace existing blueprints in this range. Later blueprints, drafts and manuscript text are unchanged.')
}

export function addPlanRange(edit,result){
  const replace=(start,end,value)=>{
    const s=result(),i=s.indexOf(start),j=s.indexOf(end,i+start.length)
    if(i<0||j<=i||j-i>1800)throw Error('Directory range anchor changed '+start)
    edit(s.slice(i,j),value)
  }
  replace('function Nre(e,t,n){if(e.mode===`full`)','async function $Q(e,t)',[pkPlanRange,pkPlanSummary,pkPlanConfirm].join('\n')+'\n')
  replace('ve=u===`append`&&(n>0||_e),ye=', 'xe=async()=>{let e=Q(s);if(e&&$(e)){M(!0);', 
    'pkRange=pkPlanRange(a,b,he,ge,c,u,f,m,g),be=ZQ(pkRange.count),')
  edit('hasPriorAuthority:_e,previewCost:be,',
    'hasPriorAuthority:_e,previewCost:be,plan:pkRange,unitError:x||Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=Oe?null:a("每章蓝图目标须为 1 到 "+Oe+" 之间的整数。","Enter a whole number from 1 to "+Oe+" for the blueprint target."),')
  edit('disabled:s||!pkPlan||t.preferenceLoading','disabled:s||!pkPlan||!!t.plan.error||!!t.unitError||t.preferenceLoading')
  replace('(0,G.jsxs)(`p`,{className:`stage-bp-dialog-hint`,children:[r(QQ(',',(0,G.jsxs)(`div`,{className:`stage-bp-dialog-row`','(0,G.jsx)(pkPlanSummary,{t:t})]})')
  edit('value:t.rangeStart,onChange:e=>t.setRangeStart','value:a>i?"":t.rangeStart,disabled:a>i,onChange:e=>t.setRangeStart')
  edit('value:t.rangeEnd,onChange:e=>t.setRangeEnd','value:a>i?"":t.rangeEnd,disabled:a>i,onChange:e=>t.setRangeEnd')
  edit('name:n.range,checked:t.rangeMode===`range`','name:n.range,disabled:a>i,checked:t.rangeMode===`range`')
  edit('d=e.existingCount>0?r(`按情节大纲为章节生成蓝图。已有','d=l?r("从第 1 章起重新生成。确认前请核对下方范围。","Regenerate from chapter 1. Check the range below before confirming."):a>i?r("按情节大纲生成章节蓝图。默认保留已有内容。","Generate blueprints from the plot outline. Existing chapters are kept by default."):e.existingCount>0?r(`按情节大纲为章节生成蓝图。已有')
  edit('r(`接着生成`,`Next`)','l?r("从头生成","First"):r("接着生成","Next")')
  edit('r(`全部 ${i} 章`,`All ${i} ${Z3(i,`chapter`)}`)','t.overwriteMode==="append"&&a>1&&a<=i?r("追加到第 "+i+" 章","Append through chapter "+i):r(`全部 ${i} 章`,`All ${i} ${Z3(i,`chapter`)}`)')
  edit('r(`保留，只补空缺`,`Keep, fill gaps`)','r("保留，向后追加","Keep and append")')
  edit('只想补空缺时，选「保留，只补空缺」。','只想追加时，选「保留，向后追加」。')
  edit('To fill gaps only, keep existing blueprints instead.','Choose Keep and append to add new chapters.')
  edit('S>0&&!await k(`overwrite`)','S>0&&!await k("overwrite",e)')
  replace('consequence:r(`将从第 1 章起重新生成，','recoverability:r(`被替换的蓝图无法恢复。','consequence:y?.kind==="overwrite"?pkPlanConfirm(r,y.message):"",')
  // Show launch failures above the range controls, including on short windows.
  const problem='t.launchError&&(0,G.jsx)(`p`,{className:`stage-dialog-error stage-bp-prewrap`,role:`alert`,children:t.launchError}),'
  edit(problem+'t.authorityError&&','t.authorityError&&')
  edit('children:[t.progressError&&(0,G.jsx)(`p`','children:['+problem+'t.progressError&&(0,G.jsx)(`p`')
  edit('B=(0,W.useRef)(null);if((0,W.useEffect)(()=>{if(!e)return;let t=!1;return H.invoke(`config:get`)','B=(0,W.useRef)(null);W.useEffect(()=>{ee(null)},[c,u,f,m,g,v,C]);if((0,W.useEffect)(()=>{if(!e)return;let t=!1;return H.invoke(`config:get`)')
  // Keep the form while a separate warning or overwrite decision is open.
  // A second click must not start another preflight while DB reads are pending.
  edit('(0,W.useEffect)(()=>{e&&r!==void 0&&w(r)},[e,r])',
    'const pkDecision=W.useRef(false),pkLaunching=W.useRef(false);W.useEffect(()=>{e&&!pkDecision.current&&r!==void 0&&w(r)},[e,r])')
  edit('if(!e)return;let t=!1;return H.invoke(`config:get`).then(e=>{t||y(String(T(e.blueprintTargetUnits)))}',
    'if(!e)return;if(pkDecision.current){pkDecision.current=false;S(false);return}let t=false;return H.invoke("config:get").then(e=>{t||y(String(T(e.blueprintTargetUnits)))}')
  edit('handleConfirm:Se,continueOperation:Ce','handleConfirm:()=>pkOnce(Se),continueOperation:e=>pkOnce(()=>Ce(e))')
  edit('Se=async()=>{let e=Q(s);if(!e){Z.warning(a(`项目会话已切换，已取消生成蓝图。`',
    'pkOnce=async fn=>{if(pkLaunching.current)return;pkLaunching.current=true;O(true);try{await fn()}finally{O(false);pkLaunching.current=false}},Se=async()=>{let e=Q(s);if(!e){Z.warning(a(`项目会话已切换，已取消生成蓝图。`')
  edit('className:`stage-bp-dialog-body`,children:[t.launchError','className:`stage-bp-dialog-body`,inert:t.isConfirming||void 0,children:[t.launchError')
  // Persist a preference only after both author decisions and a session check.
  replace('O(!0);try{try{let e=await H.invoke(`config:set`,{blueprintTargetUnits:y})','if(ee(null),!n)return;t(),Z.info(a(`已提交：正在生成章节蓝图...', `
    try{
      const pkBeforeStart=async()=>{
        if(!$(e)||!pkPlanState(zx.getState()))return false
        const [latestNext,latestLast]=await Promise.all([MY(e,o).then(x=>x.next),$Q(s.path,e)])
        if(!$(e)||!pkPlanState(zx.getState()))return false
        if(latestNext!==r||latestLast!==l)throw Error(a('确认期间章节有变化，请核对新范围后再开始。','Chapters changed during confirmation. Check the updated range before starting.'))
        try{
          const saved=await H.invoke('config:set',{blueprintTargetUnits:y})
          if(!saved?.success)throw Error('settings')
        }catch{
          throw Error(a('目标字数偏好保存失败。请重试，输入已保留。','Could not save the target preference. Your input is retained. Please retry.'))
        }
        return $(e)&&pkPlanState(zx.getState())
      }
      pkDecision.current=true
      let n=await i({...x,pacingGuidance:C||void 0},pkBeforeStart)
      if(n)pkDecision.current=false
    `)
  edit('te=async e=>{f(!1);try{let t=e.mode===`full`','te=async(e,pkBeforeStart)=>{f(!1);try{let t=e.mode===`full`')
  edit('await a.generateBlueprints(e,e=>k(`warning`,e))','await a.generateBlueprints(e,e=>k("warning",e),pkBeforeStart)')
  edit('Fe=async(t,n)=>{let r=jX(e);if(!F||!r)throw Error(a(`项目会话已切换，未启动章节蓝图生成`',
    'Fe=async(t,n,pkBeforeStart)=>{let r=jX(e);if(!F||!r)throw Error(a(`项目会话已切换，未启动章节蓝图生成`')
  edit('return await bI({workflow:`generate_blueprint`,params:t},r)',
    'if(pkBeforeStart&&(!await pkBeforeStart()||!MX(r)))return false;return await bI({workflow:`generate_blueprint`,params:t},r)')
  // A re-read must not silently move the author's selected chapter range.
  edit('let d=Math.max(l+1,r),p=u===`append`',
    'let d=Math.max(l+1,r);if(u==="append"&&c!=="range"&&d!==ge){ee(d>he?null:a("起始章已变化，请核对新范围后再开始。","The next chapter changed. Review the updated range before starting."));return}let p=u===`append`')
}

