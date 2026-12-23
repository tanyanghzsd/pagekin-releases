import {batchPrimitives} from './batch-policy.mjs'
import {pagekinEditor} from './finalization-main.mjs'

// Persist the choice inside the immutable batch intent. No global preferences,
// tables or schema migrations. Older intents are identified by a missing plan.
function pkFrozenPlan(choice,writer,mode) {
  if(choice===undefined)return {}
  if(!choice||choice.version!==1||typeof choice.enabled!=='boolean'||
    (choice.enabled && mode!=='auto_finalize'))throw Error('BATCH_PLAN_INVALID')
  if(!choice.enabled)return {pagekinPlan:{version:1,enabled:false}}
  const saved=lp(Oi(fi,Ai).stageModelIds),available=sh()
  const resolve=key=>pp(available,saved[key])||writer
  const review=resolve('review'), refinement=resolve('refinement')
  if(choice.review!==review||choice.refinement!==refinement)
    throw Error('分工模型已改变，请重新打开批量创作核对模型。 / Stage models changed. Reopen the batch dialog.')
  return {pagekinPlan:{version:1,enabled:true,review,refinement}}
}

// Use the existing generation index and the normal proof reader. Names identify
// a stage, never authorize a result. Reject a receipt for any other manuscript.
function pkBatchInspect(opts,runs,service,progress,query) {
  const {chapter,draftId}=query
  const saved=progress.completedChapters.find(row=>row.chapterNumber===chapter)
  if(progress.mode!=='auto_finalize'||!saved||saved.draftId!==draftId||
    chapter!==progress.nextChapterNumber||saved.finalizationId||saved.pendingFinalizationId)
    throw Error('GENERATION_BATCH_PROGRESS_CONFLICT')
  const prefix='pk-batch-v1:'+progress.batchId+':'+chapter+':'
  const index=kr(opts.database).lookup(x=>x.projectId===opts.projectId&&x.uiActionNonce?.startsWith(prefix))
  if(index.unidentified.some(hit=>runs.get(hit.runId).binding.sourceManifest.reviewRevisionContext?.source?.id===draftId))throw Error('GENERATION_LEDGER_UNREADABLE')
  const stages={}
  for(const hit of index.hits) {
    if(hit.sealed)throw Error('GENERATION_LEDGER_UNREADABLE')
    const run=runs.get(hit.runId), manifest=run.binding.sourceManifest
    const stage=hit.click.uiActionNonce.slice(prefix.length).split(':')[0]
    if(!/^(review|edit|whole|cycle|verify2?(?:_\d+)?|repair)$/.test(stage)||
      hit.click.uiActionNonce!==prefix+stage+':'+manifest.operation||stages[stage])
      throw Error('BATCH_STAGE_AMBIGUOUS')
    const ctx=service.context(run)
    if(ctx.source.id!==draftId||ctx.source.chapterNumber!==chapter||run.binding.projectId!==opts.projectId)
      throw Error('GENERATION_BATCH_LINEAGE_INVALID')
    service.assertNotRestoredHistory(run)
    const receipt=service.saved(run)?.receipt
    const meta={handle:X2(run),model:manifest.modelReceipt.modelId,op:ctx.operation,
      input:ctx.sourceHash,source:ctx.source,method:ctx.authorInputs.find(x=>x.id==='batch-edit-v1')?.text}
    meta.focus=ctx.authorInputs.find(x=>x.id==='review-focus')?.text
    if(receipt)meta.saved=receipt
    if(ctx.confirmation)meta.confirmationId=ctx.confirmation.reviewSourceId
    if(ctx.recheck)meta.recheckId=ctx.recheck.cycleId
    if(!receipt&&meta.method) {
      const composition=runs.readVisibleComposition(run.runId)
      if(composition) {
        try {U2(ctx.source.content,pkRevisionBody(ctx,composition.text),rt(ctx),ctx.uiLocale)}
        catch {meta.invalidPatch=true}
      }
    }
    stages[stage]=meta
  }
  if(stages.review?.saved){
    const cycle=opts.database.prepare('SELECT confirmation_review_id FROM review_cycles WHERE review_id=?').get(stages.review.saved.id)
    if(!cycle) throw Error('REVIEW_CYCLE_INPUT_INVALID')
    if(cycle.confirmation_review_id) stages.confirmation=w1.getFull(cycle.confirmation_review_id,opts.database)
  }
  return {stages}
}

export function patchBatchHost(input) {
  const {edit,result}=pagekinEditor(input)
  const runtime=[batchPrimitives,pkFrozenPlan,pkBatchInspect].join('\n')
  edit('function fb(e) {',runtime+'\nfunction fb(e) {')
  edit('beginBatch: (e) => {\n\t\t\tBr(e);',`inspectBatchReview: (t)=>pkBatchInspect(e,n,p,Re(t.batchId),t.pagekinReview),
    beginBatch: (e) => {
      const {pagekinPlan:choice,...request}=e
      e=request
      Br(e);`)
  edit('batchIntent: {\n\t\t\t\t\tmode: t,','batchIntent: { ...pkFrozenPlan(choice,e.modelId,t),\n\t\t\t\t\tmode: t,')
  edit('let n = f(), r = r8.get(e);','if(t.pagekinReview) return e.inspectBatchReview(t); let n = f(), r = r8.get(e);')
  // The protocol version and mode are part of the frozen, hash-bound context.
  // Decode only these runs. Keep the raw JSON as the actual composition, and
  // verify the expanded content against the existing revision receipt on reads.
  edit('t.operation === "review-chapter" ? ["review-focus"] : [];',
    't.operation === "review-chapter" ? ["review-focus"] : ["batch-edit-v1"]; if(t.operation==="refine-from-review"&&t.authorInputs.some(x=>!["scene","local"].includes(x?.text))) Y1();')
  edit('let s = a.text.trim();\n\t\t\tif (!s) throw Error("GENERATION_REVIEW_REVISION_EMPTY")',
    'let s = pkRevisionBody(r,a.text);\n\t\t\tif (!s) throw Error("GENERATION_REVIEW_REVISION_EMPTY")')
  edit('this.reviewBody(e, n.artifact, n.reportVersion ?? 1) : c?.text.trim()',
    'this.reviewBody(e, n.artifact, n.reportVersion ?? 1) : c && pkRevisionBody(r,c.text)')
  edit('U2(i.source.content, s.text, rt(i), i.uiLocale), be(i.source.content, s.text.trim())',
    'U2(i.source.content, pkRevisionBody(i,s.text), rt(i), i.uiLocale), be(i.source.content, pkRevisionBody(i,s.text))')
  edit('let c = Y2.replacePending({\n\t\t\t\tbaseDraftId: r.source.id,',
    'if(this.db.prepare("SELECT 1 FROM revisions WHERE base_draft_id=? AND status=\'pending\' LIMIT 1").get(r.source.id)&&kr(this.db).lookup(click=>click.uiActionNonce?.startsWith("pk-batch-v1:")).hits.some(hit=>hit.runId===n.runId)) throw Error("另有待合并修订，已暂停。 / Another revision is pending."); let c = Y2.replacePending({\n\t\t\t\tbaseDraftId: r.source.id,')
  // Use the lower extraction policy only for genuinely local changes.
  // Keep normal review effort for reasoning-heavy edits, rechecks and full revisions.
  edit('!!v.binding.sourceManifest.finalizationGenerationContext);',
    '!!v.binding.sourceManifest.finalizationGenerationContext || (y.reasoningStage==="extraction" && pkLightRevision(v.binding.sourceManifest.reviewRevisionContext)));')
  edit('if (!pagekinLocal && v.binding.sourceManifest.finalizationGenerationContext) f.options = pagekinExtraction(c,y,f.options);',
    'if (!pagekinLocal && v.binding.sourceManifest.finalizationGenerationContext) f.options = pagekinExtraction(c,y,f.options); else if(y.reasoningStage==="extraction" && pkLightRevision(v.binding.sourceManifest.reviewRevisionContext)) f.options=pagekinExtraction(c,y,f.options);')
  edit('!/^finalized-(?:chapter-notes|character-state)(?::|$)/.test(task.purpose)',
    '!/^(?:finalized-(?:chapter-notes|character-state)|refine-from-review)(?::|$)/.test(task.purpose)')
  return result()
}
