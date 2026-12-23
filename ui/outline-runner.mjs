// Use native session-scoped generation. Keep chapter-drafting handles out of
// planning so recovery never resumes the wrong operation.
function poCall(session,args) {
  if(!z(session,Q8()))throw Error('PROJECT_SESSION_CHANGED')
  return H.invokeWithProjectSession(session,'generation:begin',{pagekinOutline:args}).then(x=>{if(x?.poError)throw Error(x.poError);return x})
}
function poRouteModels(fallback) {
  const state=zx.getState()
  const model=Ix(state.models,state.stageModelIds?.planning)||fallback||Lx('planning',state).modelId
  const reviewer=Ix(state.models,state.stageModelIds?.review)||model
  return {model,reviewer}
}
function poGuard(ctx) {
  if(ctx.cancelled||ctx.cancelRequested||!z(ctx.projectSession,Q8()))throw Error('GENERATION_WORKFLOW_CANCELLED')
  if([...poDirty.values()].some(x=>z(x,ctx.projectSession)))throw Error('请先保存手改的蓝图。 / Save edited blueprints first.')
}
async function poRun(ctx,log,params) {
  const session=ctx.projectSession
  const request={action:'step',...poRouteModels(ctx.generationModelId),...params}
  const t=(a,b)=>R(ctx.uiLocale,a,b)
  const labels={road:t('校准分卷、前情与中期走向','Update volume and plot'),detail:t('展开分场和人物选择','Plan scenes and choices'),
    audit:t('逐章核对十二项内容','Check twelve story constraints'),repair:t('只修正受影响的章纲','Repair affected chapters'),recheck:t('复验修改及相邻章节','Verify revised outlines')}
  const sync=async ids=>{
    if(!ids?.length)return
    for(const id of ids){
      poGuard(ctx)
      await cC(id,session.projectPath,session,ctx.interfaceLocale)
    }
    await poCall(session,{action:'synced',ids})
  }
  const old=ctx.requestMainGenerationCancellation
  let active
  try{
    for(let i=0;i<42;i++){
      poGuard(ctx)
      const next=await poCall(session,request)
      poGuard(ctx)
      if(next.type==='sync'){await sync(next.sync);if(request.stamp)request.stamp=(await poCall(session,{action:'view'})).stamp;continue}
      if(next.type==='request'){
        const {handle,task,stage,rebuild,invocationNonce,modelId}=next
        request.token=next.token
        const m=zx.getState().models.find(m=>m.id===modelId)
        log.log(labels[stage]+' · '+(m?.name||m?.modelName||modelId)+(rebuild?t(' · 格式重试',' · Rebuilding'):''))
        active=handle
        ctx.requestMainGenerationCancellation=async()=>{if(active)await H.invokeWithProjectSession(session,'generation:cancel',active)}
        const out=await H.invokeWithProjectSession(session,'generation:execute',{handle,task,invocationNonce})
        active=null
        poGuard(ctx)
        if(!['completed','incomplete'].includes(out?.outcome?.status))throw Error(out?.outcome?.message||t('模型请求未完成，已保留进度。','Request incomplete. Progress retained.'))
        continue
      }
      if(next.type==='blocked'){
        const first=next.blocked[0]
        throw Error(t('第 '+first.chapterNumber+' 章未通过章纲审核。','Chapter '+first.chapterNumber+' failed review. ')+first.reason+t(' 请在动态章纲查看依据。',' See Dynamic outlines.'))
      }
      if(next.type!=='done')throw Error('OUTLINE_PROGRESS_INVALID')
      if(next.changed.length){
        Vx.emit('REFRESH_RESOURCE',{resources:['blueprints'],projectSession:session,projectPath:session.projectPath})
        log.log(t('已更新第 '+next.changed.join('、')+' 章。','Updated chapters '+next.changed.join(', ')+'.'))
        await sync(next.sync)
      }else if(next.audited)log.log(t('章纲审核通过，原章纲已保留。','Review passed. Kept current outlines.'))
      return next
    }
    throw Error('OUTLINE_STAGE_LIMIT')
  }finally{
    ctx.requestMainGenerationCancellation=old
    if(z(session,Q8()))Vx.emit('PAGEKIN_OUTLINE_REFRESH',{projectSession:session})
  }
}
async function poAuto(ctx,log,chapter,after=false,force=false) {
  const settings=await poCall(ctx.projectSession,{action:'settings'})
  if(!settings.enabled)return
  if(after&&!settings.refresh&&!settings.keep)return
  const mode=after?'refresh':'ensure'
  const start=after?chapter+1:chapter
  const count=settings.enabled&&settings.keep?5:1
  return poRun(ctx,log,{mode,start,count,force,...after?{after:chapter}:{}})
}
function poManual(session,params,t) {
  const title=t('动态章纲','Dynamic outlines')+' · '+t('第 '+params.start+' 章起','From chapter '+params.start)
  const config={type:'directory',title,projectPath:session.projectPath,projectSession:session,
    resourceKeys:[X7('blueprints'),X7('character-roster')],readResourceKeys:[X7('novel-config'),X7('architecture')],
    uiLocale:P.getState().locale,withoutWritingSkills:true,onComplete:{mode:'silent'},
    steps:[{name:title,description:t('核对定稿，推演后续情节并检查因果','Check finalized facts and plan the next chapters'),executor:async(_,ctx,log)=>{
      const result=await poRun(ctx,log,params)
      log.setProgress(100)
      return t('已完成本轮章纲工作。','Outline task completed.')+' '+result.changed.length
    }}]}
  const busy=d9.getState().getResourceConflict(config)
  if(busy)throw Error(Z7(config.uiLocale,busy.title))
  return new Promise((resolve,reject)=>{
    config.onStarted=()=>resolve(true)
    d9.getState().startWorkflow(config).then(id=>{
      const result=d9.getState().history.find(x=>x.id===id)
      if(result?.status==='failed')reject(Error(result.error))
      else resolve(true)
    },reject)
  })
}
export const outlineRunner=[poCall,poRouteModels,'const poDirty=new Map()',poGuard,poRun,poAuto,poManual]

async function poAfter(ctx,log,chapter) {
  // Finalized files are durable. Planning can be retried independently.
  try{return await poAuto(ctx,log,chapter,true)}catch(error){
    if(ctx.cancelled||ctx.cancelRequested||!z(ctx.projectSession,Q8()))return
    const msg=R(ctx.uiLocale,'定稿已保存，后续章纲待处理。','Manuscript saved. Review upcoming outlines. ')+String(error.message).slice(0,260)
    log.log(msg)
    Z.warning(msg)
  }
}
async function poBatchFill(ctx,log,nums,path,target,locale) {
  const session=ctx.projectSession
  if((await poCall(session,{action:'settings'})).enabled)return R(locale,'按章动态补齐','Fill each chapter before drafting')
  // The standard command has a load step and a generation step. Group only
  // consecutive gaps. Isolate directory handles from the batch draft.
  const spans=[]
  for(const n of nums){
    const prev=spans.at(-1)
    if(prev&&prev.startChapter+prev.count===n)prev.count++
    else spans.push({mode:'append',startChapter:n,count:1,targetUnits:target})
  }
  for(const span of spans){
    const child=Object.create(ctx)
    child.data={}
    const old=ctx.requestMainGenerationCancellation
    ctx.requestMainGenerationCancellation=async()=>{if(Object.hasOwn(child,'requestMainGenerationCancellation'))await child.requestMainGenerationCancellation?.()}
    try{
      for(const step of hI(span,path,session,locale).steps){
        poGuard(ctx)
        await step.executor(step,child,log)
      }
    }finally{ctx.requestMainGenerationCancellation=old}
  }
  return R(locale,'已补齐缺失的蓝图','Missing blueprints filled')
}
async function poForDraft(session,info,resume,context) {
  let scenePlan
  if(resume){
    const frozen=context?.authorInputs.find(x=>x.id==='draft:chapter-info')?.text
    scenePlan=frozen?JSON.parse(frozen).scenePlan:undefined
  }else scenePlan=await poCall(session,{action:'writing',chapter:info.chapterNumber,events:info.keyEvents})
  return scenePlan?{...info,scenePlan}:info
}
function poSceneItem(plan) {
  return {zhCN:'本章分场与验收参考。以定稿和作者要求为准，计划不代表已发生的事实',enUS:'Scene plan and completion criteria. Defer to the manuscript and author. Plans are prospective',value:plan?JSON.stringify(plan):''}
}
outlineRunner.push(poAfter,poBatchFill,poForDraft,poSceneItem)
