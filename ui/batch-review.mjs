import {pagekinEditor} from './finalization-main.mjs'
import {batchPrimitives,pkEditPrompt} from './batch-policy.mjs'
import {patchBatchHost} from './batch-host.mjs'
import {engineFunctions} from './batch-engine.mjs'

// This cache lives only within one chapter. Compare complete frozen inputs,
// including provenance, projections and epoch. Recompute prompt-dependent
// ranking, material admission, budgets and source bindings on every call.
function pkMaterials(ctx,session,cache) {
  const key=cache&&JSON.stringify([session,ctx.writingLanguage,ctx.source.chapterNumber,ctx.history,ctx.predecessor])
  let h=cache?.get('history')
  if(!h||h.key!==key){
    h={key,rows:Az(ctx,session),terms:new Map()}
    cache?.set('history',h)
  }
  const blueprint=ctx.blueprints?.find(x=>x.chapterNumber===ctx.source.chapterNumber)
  const text=[ctx.source.content,blueprint?.title,blueprint?.keyEvents,blueprint?.userGuidance,ctx.config?.globalGuidance,...(ctx.authorInputs||[]).map(x=>x.text),ctx.confirmation?.content].join('\n')
  const chapters=pkCitations(text,h.rows.length)
  for(const finding of ctx.confirmation?.snapshot?.items||[])if(finding.decision==='apply'&&finding.sourceChapter)chapters?.add(finding.sourceChapter)
  const quotes=Array.from(text.matchAll(/[“「『《"]([^”」』》"\n]{8,100})[”」』》"]/gu),x=>x[1])
  const rows=h.rows.map((row,index)=>{
    const src=ctx.history[index]??ctx.predecessor
    const cited=chapters?.has(src.chapterNumber)||cache&&quotes.some(q=>src.content.includes(q))
    return row.required||!cited?row:{...row,required:true}
  })
  return {author:xL(ctx,cache),history:chapters?Oz(ctx,rows,cache?h:false):rows}
}

function pkFixed(cache,id,value,build) {
  if(!cache)return build()
  const key=JSON.stringify(value)
  const entry=cache.get(id)
  if(entry&&entry.key===key)return entry.result
  const result=build()
  cache.set(id,{key,result})
  return result
}

function pkDraftInTemplate(builder,ctx) {
  const body=ctx.source.content
  let token='[[Pagekin.Revision.Source]]'
  const original=JSON.stringify([builder.template,builder.variables])
  while(original.includes(token))token+='_'
  let rendered
  try {rendered=builder.withDraftContent(token).build()}
  finally {builder.withDraftContent(body)}
  const chunks=rendered.split(token)
  const head=chunks.shift()
  if(!chunks.length)return head+'\n\n'+body
  return head+body+chunks.join(ctx.writingLanguage==='en-US'?'[See full source above]':'【见上方完整原稿】')
}

function pkCitations(text,total) {
  const set=new Set()
  const number=value=>{
    let group=0,ls=0,num=0
    for(const char of value){
      const digit=/[0-9]/.test(char)?Number(char):'零一二三四五六七八九'.indexOf(char==='两'?'二':char==='〇'?'零':char)
      if(digit>=0){num=num*10+digit;continue}
      if(char==='万'){ls=(group+num||1)*10000;group=0}
      else group+=(num||1)*({十:10,百:100,千:1000})[char]
      num=0
    }
    return ls+group+num
  }
  // Hold a Chinese list until its unit appears. A comma followed by a
  // quantity in the story ("第七章，三个月后") must not cite chapter three.
  const source=text.normalize('NFKC'),prefix=/第|\bchapters?\b/giu
  const cnValue=/\s*(?:第\s*)?([0-9零〇一二两三四五六七八九十百千万]{1,24})\s*(章)?/uy
  const cnDivider=/\s*(?:(至|到|[-–—~])|、|,|和|及|与)/uy
  const enValue=/\s*(?:chapters?\s+)?(\d{1,20})\b/iuy
  const enDivider=/\s*(?:(through\b|to\b|[-–—~])|,\s*(?:and\b)?|and\b|&)/iuy
  let start,work=0
  while((start=prefix.exec(source))){
    const cn=start[0]==='第',atom=cn?cnValue:enValue,divider=cn?cnDivider:enDivider
    let cursor=prefix.lastIndex,prev,range=false
    const pending=[]
    while(cursor<source.length){
      atom.lastIndex=cursor
      const next=atom.exec(source)
      if(!next)break
      const value=number(next[1])
      pending.push([range?prev:value,value])
      if(!cn||next[2]){
        for(const [lo,hi] of pending){
          if(!Number.isSafeInteger(hi)||lo<1||hi<lo||hi-lo>total)return null
          work+=hi-lo+1
          if(work>source.length+4*total)return null
          for(let n=lo;n<=hi;n++)set.add(n)
        }
        pending.length=0
      }
      prefix.lastIndex=atom.lastIndex
      divider.lastIndex=atom.lastIndex
      const sep=divider.exec(source)
      if(!sep)break
      if(!cn&&!sep[1]&&!/s$/iu.test(start[0])&&!/^\s*chapters?\b/iu.test(source.slice(divider.lastIndex,divider.lastIndex+40)))break
      prev=value;range=!!sep[1];cursor=divider.lastIndex
    }
  }
  return set
}

function pkBatchPlan(batch,expected) {
  const plan=batch.pagekinPlan
  if(!plan){
    if(!expected?.legacy)throw Error('GENERATION_BATCH_INTENT_MISMATCH')
    return expected
  }
  if(plan.version!==1||typeof plan.enabled!=='boolean'||plan.enabled&&
    (batch.mode!=='auto_finalize'||!plan.review?.trim()||!plan.refinement?.trim())||
    expected&&['version','enabled','review','refinement'].some(key=>expected[key]!==plan[key]))
    throw Error('GENERATION_BATCH_INTENT_MISMATCH')
  return plan
}

export function patchBatchApp(input) {
  const {edit,result}=pagekinEditor(input)
  const section=(from,to)=>{
    const i=input.indexOf(from),j=input.indexOf(to,i+from.length)
    if(i<0||j<=i)throw Error(from)
    return input.slice(i,j)
  }
  const runtime=[batchPrimitives,pkEditPrompt,pkFixed,pkDraftInTemplate,pkCitations,pkMaterials,pkBatchPlan,...engineFunctions].join('\n')
  edit(section('async function uH(e){','async function dH('),'')
  edit(section('async function fH(e){let{projectPath:', 'function pH(e){let t=Math.trunc'),
    runtime+'\nasync function fH(e){return pkBatchRun(e)}\n')
  edit('l={batchId:e.resumeBatchId,params:e}', 'l={batchId:e.resumeBatchId,params:e,plan:e.pagekinPlan??pkRoutes(a,o==="auto_finalize"&&!!e.autoReviewAndRefine,zx.getState())}')
  edit('uiActionNonce:`${s.runId}:batch`,modelId:l.params.generationModelId,mode:i',
    'uiActionNonce:`${s.runId}:batch`,modelId:l.params.generationModelId,mode:i,pagekinPlan:l.plan')
  edit('if(m.mode!==i||m.targetUnits!==r','const plan=pkBatchPlan(m,l.plan);if(m.modelId!==l.params.generationModelId||m.mode!==i||m.targetUnits!==r')
  edit('let T=i===`auto_finalize`&&!!l.params.autoReviewAndRefine,E=C,D=w;if(T&&!h){',
    'let T=plan.enabled,E=C,D=w;if(T&&!h?.pendingFinalizationId&&!h?.finalizationId){')
  edit('let i=await fH({projectPath:e,projectSession:p,chapterNumber:n,',
    'let i=await fH({plan,batchId:m.batchId,resume:!!h,status:S?.status,projectPath:e,projectSession:p,chapterNumber:n,')
  edit('let a=xH({projectPath:n.projectPath,projectSession:n,resumeBatchId:i.batchId,',
    'const legacy=!i.pagekinPlan,ask=legacy&&i.mode==="auto_finalize",plan=legacy?{version:1,legacy:true,enabled:ask,review:i.modelId,refinement:i.modelId}:pkBatchPlan(i);let a=xH({projectPath:n.projectPath,projectSession:n,resumeBatchId:i.batchId,pagekinPlan:plan,autoReviewAndRefine:plan.enabled,')
  edit('return{...a,steps:a.steps.slice(i.nextChapterNumber-i.range.startChapter)}',
    'const steps=a.steps.slice(i.nextChapterNumber-i.range.startChapter);if(ask){const label=gH(r,"旧批次未记录审修选项。确认后用原写稿模型审修未定稿章节，遇到无法核实的旧报告将暂停。","This older batch has no review setting. Confirm to review unfinished chapters with the original writing model. Unverified earlier reviews pause the batch.");steps.unshift({name:label,description:label,requiresConfirmation:true,executor:async()=>label})}return{...a,steps}')
  edit('uiActionNonce:`${n.runId}:${h.operation}${h.operation===',
    'uiActionNonce:`${n.pagekinNonce??n.runId}:${h.operation}${h.operation===')
  edit('this.assertSession(n);let{context:i,callbacks:a}=n,o=(e,n)=>F7(',
    'this.assertSession(n);if(n.context.pagekinBatch){this.assertNotCancelled(n.context);n.context.data.pkReceipt=e;return e.content}let{context:i,callbacks:a}=n,o=(e,n)=>F7(')
  edit('super(`refine-from-review`,e,[],{reviewSourceId:',
    'super(`refine-from-review`,e,e.pagekinMode?[{id:"batch-edit-v1",text:e.pagekinMode}]:[],{reviewSourceId:')
  edit('return{systemRole:r.getSystemRole(),prompt:aH([kz(n,e)',
    'return pkEditPrompt(n,{systemRole:r.getSystemRole(),prompt:(n.authorInputs.some(x=>x.id==="batch-edit-v1")?x=>x:aH)([kz(n,e)')
  edit('n.source.content,n.writingLanguage)}},l=c([]),u;', 'n.source.content,n.writingLanguage)})},l=c([]),u;')
  edit('purpose:this.operation,reasoningStage:`review`,writingSkillStage:`refinement`',
    'purpose:this.operation,reasoningStage:pkLightRevision(i)?"extraction":"review",writingSkillStage:"refinement"')
  edit('maxContinuations:a?.text?e:e-1}),a=await this.readMainVisibleComposition()',
    'maxContinuations:i.authorInputs.some(x=>x.id==="batch-edit-v1")?0:a?.text?e:e-1}),a=await this.readMainVisibleComposition()')
  edit('kL(i.source.content,a.text,i.config.wordsPerChapter,i.uiLocale)',
    '(()=>{let body=pkRevisionBody(i,a.text);try{kL(i.source.content,body,i.config.wordsPerChapter,i.uiLocale)}catch(error){if(i.authorInputs.some(x=>x.id==="batch-edit-v1"))throw Error("BATCH_EDIT_INVALID");throw error}})()')
  edit('H.invokeWithProjectSession(a,`db:project-rule-list`,a.projectPath).catch(()=>[])',
    'H.invokeWithProjectSession(a,`db:project-rule-list`,a.projectPath).catch(error=>{if(t.context.pagekinBatch)throw error;return []})')
  edit('pkCloseRead(r,n.source.chapterNumber),tL(n.frozenGoals,r),c,l,u,d]', 'pkCloseRead(r,n.source.chapterNumber),tL(n.frozenGoals,r),c,l,u,d,batch&&(this.sourceParams?.pkTargetCount?l5(r,"本次是编号复验。即使全部解决，也要为每个 R 编号分别输出一项，description 以对应的 [R数字] 开头。每项都须提供当前合并正文中可以唯一定位的逐字 quote，pass 也必须提供。","For this numbered verification, include each [R<number>] exactly once at the start of its description. Include a unique verbatim quote from the merged text for every item, including passes."):l5(r,"说明每个问题在原文中的影响范围、依据和最小修复目标。区分段内、场景、跨场景。主观偏好只作可选建议，证据不足的关键矛盾明确写出待核实，不得虚构事实。","State the evidence, scope (paragraph, scene or multiple scenes) and minimal correction for each finding. Label preferences as optional. Identify uncertain key facts explicitly. Do not invent evidence."))]')
  edit('if(Mz(this.recovery))return this.commitReview(e,t);', 'if(Mz(this.recovery)&&!this.sourceParams?.pkTargetCount)return this.commitReview(e,t);')
  edit('const checkReport=value=>pkReadReport(value,n.source.content);',
    'const checkReport=value=>{const report=pkReadReport(value,n.source.content);if(this.sourceParams?.pkTargetCount)pkVerifyItems(report.items,n.source.content,this.sourceParams.pkTargetCount);return report};')

  edit('async function jz(e,t,n,r,i=1){let a=xL(e),o=bL(e),s=[',
    'async function jz(e,t,n,r,i=1,cache){let {author:a,history}=pkMaterials(e,t,cache),o=bL(e),s=[')
  edit('...Oz(e,Az(e,t)).map(e=>({...e,renderedCopies:i}))','...history.map(e=>({...e,renderedCopies:i}))')
  for(const [key,count] of [['p.reviewPrompt,p.builder.getSystemRole())','1'],['l.prompt,l.systemRole)','1'],['f.prompt,f.systemRole),rH','rH']]){
    const part='this.nonMaterialUnits(t,'+key+')'
    edit(part+'}catch(e)',part.slice(0,-1)+(count==='1'?',1':'')+',t.context.pagekinMaterials)}catch(e)')
  }
  edit('t,r.build()].filter(Boolean).join(`\n\n`),n.source.content,n.writingLanguage)',
    't,isBatch?pkDraftInTemplate(r,n):r.build()].filter(Boolean).join(`\n\n`),n.source.content,n.writingLanguage)')
  edit('prompt:[c.build(),...e.filter(e=>e.category!==`finalized-history`)', 'prompt:[t.context.pagekinBatch?pkDraftInTemplate(c,n):c.build(),...e.filter(e=>e.category!==`finalized-history`)')
  edit('function xL(e){let t=(t,n)=>Gx','function xL(e,cache){let t=(t,n)=>Gx')
  for(const [key,from,to,deps] of [
    ['config','JSON.stringify({...e.config,writingStyle:void 0',',...e.operation===`refine-draft`','[e.writingLanguage,e.config,e.worldbuilding]'],
    ['current','JSON.stringify(e.blueprints.filter(t=>t.chapterNumber===e.source.chapterNumber)',',t(`【后续蓝图','[e.blueprints,e.source.chapterNumber]'],
    ['future','JSON.stringify(e.blueprints.filter(t=>t.chapterNumber!==e.source.chapterNumber)',',t(`【本章冻结目标','[e.blueprints,e.source.chapterNumber]']
  ]){
    const part=section(from,to)
    edit(part,'(cache?pkFixed(cache,"'+key+'",'+deps+',()=>'+part+'):'+part+')')
  }
  edit('function Oz(e,t){if(t.length<32','function Oz(e,t,batch=false){if(t.length<(batch?18:32)')
  edit('l=new Set;for(let e of a.matchAll(/第','l=pkCitations(a,t.length);if(!l)return t;for(let e of a.matchAll(/第')
  edit('let r=[...Dz(t.content)].filter(e=>o.has(e));for(let e of r)', 'let terms=batch&&batch.terms.get(e.identity.sourceId);if(!terms){terms=Dz(t.content);if(batch)batch.terms.set(e.identity.sourceId,terms)}let r=[...terms].filter(e=>o.has(e));for(let e of r)')
  edit('let _=new Set(g.slice(0,16));for(let e of c)', 'let _=new Set(g.slice(0,batch?12:16));for(let e of c)')
  edit('||l.has(t.chapterNumber)||u.some(e=>t.content.includes(e))','||l.has(t.chapterNumber)||batch&&t.projection?.facts?.some(f=>f.evidence&&a.includes(f.evidence)||[...Dz(f.statement||"")].some(term=>term.length>=3&&s.has(term)))||u.some(e=>t.content.includes(e))')
  edit('function kz(e,t){let n=t.filter','function kz(e,t,batch=false){let n=t.filter')
  edit('c=n.map(t=>{let n=r.get(t.identity.sourceId),i=n?.projection?.facts;', 'cited=batch?pkCitations(a,e.history.length):null,c=n.map(t=>{let n=r.get(t.identity.sourceId),i=n?.projection?.facts;')
  edit('if(!n||t.required||e.recheck||e.source.chapterNumber-n.chapterNumber<=5',
    'if(!n||t.required||e.recheck||batch&&(cited?.has(n.chapterNumber)!==false||i?.some(f=>f.evidence&&a.includes(f.evidence)))||e.source.chapterNumber-n.chapterNumber<=5')
  edit('n.recheck?``:kz(n,e),','n.recheck?``:kz(n,e,!!batch),')
  edit('f=e=>{let t=new Sz(o,r).withChapterContent(n.source.content).withCharacterStates(n.characterStates)',
    'batch=t.context.pagekinBatch&&!n.recheck,f=e=>{let t=new Sz(o,r).withChapterContent(n.source.content).withCharacterStates(batch?l5(r,"见作者角色状态","See author character states"):n.characterStates)')
  edit('.withWorldBuilding(n.worldbuilding).withReviewFocus(n.authorInputs.find',
    '.withWorldBuilding(batch?l5(r,"见作者设定中的世界观","See author worldbuilding"):n.worldbuilding).withReviewFocus(n.authorInputs.find')
  edit('s=`review:confirmed:${n.confirmation.reviewSourceId}`,c=e=>','s=`review:confirmed:${n.confirmation.reviewSourceId}`,isBatch=t.context.pagekinBatch,c=e=>')
  edit('[kz(n,e),l5(n.writingLanguage,`【修稿依据', '[kz(n,e,isBatch),l5(n.writingLanguage,`【修稿依据')
  edit('生成正文 → 自动审稿 → 全部采纳修稿（阻断禁用词自动重修1次）→ 自动定稿。','生成正文 → 通读审稿 → 按依据修稿 → 复验关键修改 → 安全定稿。')
  edit('Generate → auto review → apply all fixes (1 retry on blocked terms) → finalize.', 'Draft → review → revise supported findings → verify important changes → finalize.')
  edit('全自动（审稿 → 全部采纳修稿 → 定稿）','全自动（审稿 → 按需修稿 → 复验 → 定稿）')
  edit('Full-auto (review → apply all fixes → finalize)','Full-auto (review → revise as needed → verify → finalize)')
  edit('每章写完后自动审稿、全部采纳修稿；若仍命中阻断禁用词自动重修 1 次，仍不通过则暂停。','逐章精读，保留主观建议，核验关键修改。阻断词或确认的问题最多补救一次，仍有风险则暂停定稿。')
  edit('Reviews, applies all fixes, retries once on blocked terms, then finalizes.','Reads the full chapter and checks important edits. One correction for blocked terms or verified issues. Unresolved risks pause finalization.')
  edit(']})]},e))})]}),(0,G.jsx)(`p`,{className:`stage-bp-dialog-hint`,children:i(`将写第',
    ']})]},e))})]}),f&&u&&G.jsx(PkModels,{writer:t.selectedGenerationModelId}),(0,G.jsx)(`p`,{className:`stage-bp-dialog-hint`,children:i(`将写第')
  return result()
}

function patchSettings(input) {
  const {edit,result}=pagekinEditor(input)
  edit('AI 审稿。合并后的复验沿用首次审稿的模型。','单章和批量审稿。复验沿用首次审稿模型，批量未指定时用本次写稿模型。')
  edit('AI reviews. The check after merging keeps the model of the first review.','Single and batch reviews. Verification keeps the review model. Batches default to the writing model.')
  edit('按审稿意见修稿、直接修稿。','单章和批量修稿，包括补救修稿。批量未指定时用本次写稿模型。')
  edit('Revisions from review notes and direct revisions.','Single and batch revisions, including corrections. Batches default to the writing model.')
  return result()
}

// Replay every raw artifact before validating the independently reconstructed
// chapter against the immutable cycle receipt. Existing revisions keep their
// original raw == body digest check.
function patchCycle(input){
  const {edit,result}=pagekinEditor(input)
  edit('function Tn(e) {',batchPrimitives+'\nfunction Tn(e) {')
  edit('if (r.kind === "revision") {\n\t\tlet t = h.visibleComposition,','const proofContext=c; if (r.kind === "revision") {\n\t\tlet t = h.visibleComposition,')
  edit('i.compositionHash !== r.contentHash || t?.algorithm', '(!proofContext.authorInputs.some(x=>x.id==="batch-edit-v1") && i.compositionHash !== r.contentHash) || t?.algorithm')
  edit('if (Z(c) !== i.compositionHash || JSON.stringify(u) !== JSON.stringify(a)) return !1;',
    'if (Z(c) !== i.compositionHash || JSON.stringify(u) !== JSON.stringify(a)) return !1; try{if(Z(pkRevisionBody(proofContext,c))!==r.contentHash)return !1}catch{return !1}')
  return result()
}

export function addBatchReview(items,read) {
  for(const [path,transform] of [
    ['dist-electron/main.js',patchBatchHost],
    ['dist-electron/m03-review-cycle-CY9EqHNc.js',patchCycle],
    ['dist/assets/App-DTF5x-a2.js',patchBatchApp],
    ['dist/assets/StageSettings-D8DO-ZYN.js',patchSettings]
  ])items.set(path,Buffer.from(transform((items.get(path)??read(path)).toString('utf8'))))
}
