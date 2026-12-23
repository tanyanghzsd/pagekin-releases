// Runtime helpers are serialized into 1.5.3's main module by the release patch.
// No provider keys, preferences or project files are modified by the patcher.
function pagekinBatchModel(writingModel, saved, available) {
  const preferred = lp(saved.stageModelIds).finalization
  return preferred && pp(available, preferred) || writingModel
}

function pagekinPolicy(input) {
  const choice=om(input)
  if (choice.providerDirective || choice.source==='model-override') return choice
  const mapping=pf(input.model)
  if (!mapping || !mapping.supportedEfforts.includes('low')) return choice
  const low=rm(mapping,'low')
  return low ? {...choice,effective:'low',status:'forced',providerDirective:low} : choice
}

function pagekinExtraction(model, task, options) {
  // Explicit mappings and overrides remain authoritative. Only try this
  // compatibility hint for GPT-5.1+ endpoints without native capability data.
  if (task.reasoningStage !== 'extraction' ||
      !/^finalized-(?:chapter-notes|character-state)(?::|$)/.test(task.purpose) ||
      model.protocol !== 'openai' || !['openai','custom'].includes(model.provider) ||
      !/^gpt-5\.[1-9]\d*(?:-[\w.-]+)?$/i.test(model.modelName.trim()) ||
      model.reasoningMapping !== undefined || options.reasoning || pf(model) ||
      model.reasoningOverride && model.reasoningOverride !== 'auto') return options
  return {...options, pagekinOptionalEffort:true,
    reasoning:{adapter:'openai-reasoning-effort',reasoningEffort:'none'}}
}

function pagekinEffortRejected(status, body) {
  if (status !== 400 && status !== 422) return false
  try {
    const data = JSON.parse(body)
    const error = data.error ?? data
    const msg = [error.code,error.message,JSON.stringify(error.detail)].join(' ')
    return (error.param === 'reasoning_effort' || /\breasoning_effort\b/i.test(msg)) &&
      /unsupported|not supported|does not support|unknown parameter|unrecognized|not permitted|invalid_value|invalid_request_error.+(?:expected|must be one of)|extra_forbidden|不支持|不允许/i.test(msg)
  } catch { return false }
}

async function pagekinSend(send, parameter, options, key, declined) {
  if (!options.pagekinOptionalEffort) return send(parameter, options)
  const plain = {...options,reasoning:undefined}
  if (declined.has(key)) return send(parameter,plain)
  const result = await send(parameter,options)
  if (![400,422].includes(result.status)) return result
  // A definite HTTP rejection, before any SSE body. Never replay a partial,
  // timed-out, cancelled, rate-limited or otherwise ambiguous request.
  const body = await result.text()
  if (!pagekinEffortRejected(result.status,body)) return new Response(body,{status:result.status,headers:result.headers})
  options.signal?.throwIfAborted()
  declined.add(key)
  return send(parameter,plain)
}

function pagekinJointTask(ctx, origin) {
  const en = ctx.writingLanguage === 'en-US'
  const pointer = en ? '(Use the same chapter as below.)' : '（共用下方的本章原文）'
  const notes = ny({...ctx,identity:{...ctx.identity,content:pointer}},origin)
  const state = ny({...ctx,slot:{...ctx.slot,stepKey:'character_cards'},template:ctx.characterTemplate},origin)
  const contract = en
    ? 'Read the frozen manuscript once. Return two sections in order. First write the Markdown chapter notes. On a separate line write exactly <<<CHARACTER_STATE>>>. Then write the character JSON object, with no code fence. JSON-only instructions apply to the second section alone. Use only the manuscript for verbatim evidence. Keep both sections concise, include each fact once per section.'
    : '共用一份冻结正文。严格依次输出两部分。先按栏目写 Markdown 章节要点，独占一行写 <<<CHARACTER_STATE>>>，随后输出角色状态 JSON 对象。不要代码围栏。“只输出 JSON”仅适用于第二部分。证据只从正文逐字摘取。两个部分都要简洁，各自不重复列举同一事实。'
  // Custom templates can omit the manuscript variable. Always include the
  // source for evidence, even in that case.
  const source = state.messages[1].content.includes(ctx.identity.content) ? '' : ctx.identity.content
  return {...notes,messages:[
    {role:'system',content:[notes.messages[0].content,ctx.characterTemplate.systemRole,contract].filter(Boolean).join('\n\n')},
    {role:'user',content:[notes.messages[1].content,state.messages[1].content,source,contract].filter(Boolean).join('\n\n')}
  ]}
}

function pagekinSplit(text) {
  const marker = '<<<CHARACTER_STATE>>>'
  const cut = text.indexOf(marker)
  const notes = (cut < 0 ? text : text.slice(0,cut)).trim()
  const raw = cut < 0 ? '' : text.slice(cut + marker.length).trim()
  // Legacy prose is accepted for notes only. Never write a JSON envelope,
  // leaked update array, duplicate separator or code block to the blueprint.
  const invalid = !notes || /^(?:\{|\[\s*[\]{"\d]|~~~|```)|["'](?:updates|characterState|chapterNotes)["']\s*:|<{2}\s*CHARACTER_STATE/i.test(notes)
  return {notes:invalid ? '' : notes, state:raw.includes(marker) ? '' : raw}
}

function pagekinNotes(context,text) {
  if (!context.characterTemplate) return text.trim()
  const {notes} = pagekinSplit(text)
  if (!notes) throw Error('GENERATION_FINALIZATION_NOTES_INVALID')
  return notes
}

function pagekinNotesRepair(ctx, nonce) {
  const task = ny(ctx)
  return {...task,purpose:task.purpose+':repair:'+nonce}
}

function pagekinCheckOrigin(service, run, receipt, ref) {
  const used=JSON.parse(service.db.prepare('SELECT usage_receipt_json FROM generation_attempts WHERE attempt_id=?').pluck().get(receipt.attemptId))
  if (used.purpose!=='finalized-character-state:local' && !ref) return
  if (!ref || used.purpose!=='finalized-character-state:local') throw Error('GENERATION_FINALIZATION_EFFECT_INVALID')
  const source=service.runs.get(ref.runId), parent=ey(source), child=ey(run)
  if (source.rootActionId!==run.rootActionId || parent.slot.stepKey!=='chapter_notes' ||
      child.slot.stepKey!=='character_cards' || !I(parent.identity,child.identity) ||
      !I(parent.characterTemplate,child.template) || !I(parent.slot.source,child.slot.source))
    throw Error('GENERATION_FINALIZATION_SOURCE_CHANGED')
  const original=service.artifact(source,ref.artifact)
  if(pagekinSplit(original.artifact.text).state!==receipt.artifact.text) throw Error('GENERATION_FINALIZATION_ARTIFACT_INVALID')
}

function pagekinProjection(service, run, task) {
  // Executed only inside the main owner. Match the actual character request
  // against the templates, model, evidence, baselines and exact sealed source.
  if (task.purpose !== 'finalized-character-state' || !run.binding.sourceManifest.finalizationGenerationContext) return
  const ctx = ey(run)
  if (ctx.slot.stepKey !== 'character_cards' || !I(service.task(run),task)) return
  const sibling = service.find({...ctx.slot,stepKey:'chapter_notes'})
  if (!sibling || sibling.rootActionId !== run.rootActionId || !service.effectInForce(sibling)) return
  const previous = ey(sibling)
  if (!previous.characterTemplate || !I(previous.characterTemplate,ctx.template) ||
      previous.writingLanguage !== ctx.writingLanguage || previous.chapterTitle !== ctx.chapterTitle ||
      !I(previous.identity,ctx.identity) || !I(previous.chapterEntities,ctx.chapterEntities) ||
      !I(sibling.binding.sourceManifest.modelReceipt,run.binding.sourceManifest.modelReceipt)) return
  service.task(sibling)
  // The first answer can still carry valid character data when only notes
  // needed repair. Never read discarded, partial or unverified artifacts.
  const rows = service.db.prepare('SELECT attempt_id,usage_receipt_json FROM generation_attempts WHERE run_id=? ORDER BY rowid').all(sibling.runId)
  for (const row of rows) {
    const meta = JSON.parse(row.usage_receipt_json)
    if (meta.purpose !== 'finalized-chapter-notes') continue
    const receipt = service.runs.receipt(row.attempt_id)
    if (!receipt.artifact || receipt.failureCode || receipt.result?.finishReason !== 'stop') continue
    const {artifactId,revision,textHash} = receipt.artifact
    const ref = {artifactId,revision,textHash}
    const proof = service.artifact(sibling,ref)
    const {state} = pagekinSplit(proof.artifact.text)
    if (!state) continue
    try { hs(state,ctx.identity) } catch { continue }
    return {text:state,source:{runId:sibling.runId,artifact:ref}}
  }
}

// Each anchor is unique to the supported release. Refuse any drift at build time.
export function pagekinEditor(input) {
  let code = input
  return {
    edit(anchor, replacement) {
      const index = code.indexOf(anchor)
      if (index < 0 || code.indexOf(anchor,index+1) >= 0) throw Error('Expected one patch anchor '+anchor.slice(0,105))
      code = code.slice(0,index)+replacement+code.slice(index+anchor.length)
    },
    result:()=>code
  }
}

export function patchMain(input) {
  const {edit,result} = pagekinEditor(input)
  const runtime = [pagekinBatchModel,pagekinPolicy,pagekinExtraction,pagekinEffortRejected,pagekinSend,pagekinJointTask,
    pagekinSplit,pagekinNotes,pagekinNotesRepair,pagekinProjection,pagekinCheckOrigin,pagekinRegisterSteps,pagekinReadyForDraft,pagekinCreateDraft].map(f=>f.toString()).join('\n')
  edit('var Bp = /* @__PURE__ */ new Map();',runtime+'\nconst pagekinNoEffort = new Set();\nvar Bp = new Map();')
  // Choose the cheapest *mapped* extraction level before calculating liability.
  edit('let a = am({\n\t\tmodel: e,','let a = (t.pagekinFinal ? pagekinPolicy : am)({\n\t\tmodel: e,')
  edit('function N0(e, t, n) {','function N0(e, t, n, pagekinFinal=false) {')
  edit('h = hm(e, {\n\t\tcreativeStrategy: t,','h = hm(e, {pagekinFinal,\n\t\tcreativeStrategy: t,')
  edit('function I0(e, t, n, r, i = "auto") {','function I0(e, t, n, r, i = "auto", pagekinFinal=false) {')
  edit('n.output === "visible-text" ? "drafting" : "planning")), m = t.capabilityEvidence','n.output === "visible-text" ? "drafting" : "planning"), pagekinFinal), m = t.capabilityEvidence')
  edit('o = (o) => Ep(i, {','pagekinPost = (o,opts) => Ep(i, {')
  edit('this.buildRequestBody(e, t, n, r, o)','this.buildRequestBody(e, t, opts, r, o)')
  edit('c = Bp.get(s) ?? n.outputTokenParameter', 'o = (p) => pagekinSend(pagekinPost,p,n,s,pagekinNoEffort), c = Bp.get(s) ?? n.outputTokenParameter')
  edit('p = a.rootActionId, m = d(o.run.binding).modelId;',
    'p = a.rootActionId, m = c && !t.retryRunId ? d(c.binding).modelId : pagekinBatchModel(d(o.run.binding).modelId,Oi(fi,Ai),sh());')
  // Persist both prompt selections. A legacy binding with one key continues to
  // rebuild the exact original task, including after an interrupted finalization.
  edit('promptKeys: [v ? "update_character_cards" : "generate_chapter_notes"],',
    'promptKeys: v ? ["update_character_cards"] : a || c && He.effectInForce(c) ? ["generate_chapter_notes"] : ["generate_chapter_notes","update_character_cards"],')
  edit('oe && y("finalization-generation-context",',
    'if(oe?.slot.stepKey==="chapter_notes" && re.update_character_cards) oe.characterTemplate = structuredClone(re.update_character_cards);\n\toe && y("finalization-generation-context",')
  edit('let e = ny(oe, g?.originProjectId);','let e = (oe.characterTemplate ? pagekinJointTask : ny)(oe, g?.originProjectId);')
  edit('let e = o.artifact.text.trim(), { source: t } = a.slot', 'let e = pagekinNotes(a,o.artifact.text), { source: t } = a.slot')
  // Follow the existing bounded repair sequence and immutable invocation
  // nonces. Repair missing notes alone and retain valid character evidence.
  edit('c = (e) => st(e, i.identity), l = (e, t, n) => {',
    'c = (e) => i.characterTemplate ? (pagekinSplit(e).notes ? undefined : Error("GENERATION_FINALIZATION_NOTES_INVALID")) : st(e, i.identity), l = (e, t, n) => { if (i.characterTemplate) return pagekinNotesRepair(i,t);')
  edit('i.slot.stepKey !== "character_cards" || p.outcome.status !== "completed"',
    'i.slot.stepKey !== "character_cards" && !i.characterTemplate || p.outcome.status !== "completed"')
  edit('return i.slot.stepKey === "character_cards" && !!st(r.text, i.identity);',
    'return i.characterTemplate ? !pagekinSplit(r.text).notes : i.slot.stepKey === "character_cards" && !!st(r.text, i.identity);')

  // Local projections travel through the normal durable run, snapshot, budget,
  // cancellation and evidence-validation pipeline. No separate provider log.
  edit('f = I0(c, d(v.binding), y, n.budget(v.rootActionId), l);',
    `f = I0(c, d(v.binding), y, n.budget(v.rootActionId), l, !!v.binding.sourceManifest.finalizationGenerationContext);
      const pagekinLocal = v.binding.sourceManifest.finalizationGenerationContext && t.invocationNonce==="finalization:0" ? pagekinProjection(He,v,y) : undefined;
      if (!pagekinLocal && v.binding.sourceManifest.finalizationGenerationContext) f.options = pagekinExtraction(c,y,f.options);`)
  edit('plan: f,\n\t\t\t\t\tconversationId: v.rootActionId','plan: f, pagekinLocal,\n\t\t\t\t\tconversationId: v.rootActionId')
  edit('purpose: y.purpose,\n\t\t\t\treasoning: f.options.reasoning ?? null,',
    'purpose: pagekinLocal ? "finalized-character-state:local" : y.purpose,\n\t\t\t\treasoning: pagekinLocal ? null : f.options.reasoning ?? null,')
  edit('let { model: r, task: i } = t, a = Date.now(),',
    `if(t.pagekinLocal) {
        n.signal.throwIfAborted()
        n.onVisible({kind:"cumulative",text:t.pagekinLocal.text})
        return {finishReason:"stop",usage:{promptTokens:0,completionTokens:0,totalTokens:0,reasoningTokens:0,
          accounting:t.plan.usagePolicy.reasoning,totalIncludesReasoning:true,trusted:true}}
      }
      let { model: r, task: i } = t, a = Date.now(),`)
  edit('if (r.receipt.stepKey === "character_cards") {','if (r.receipt.stepKey === "character_cards") { pagekinCheckOrigin(this,e,this.artifact(e,r.artifact),r.derivedFrom);')
  edit('contextHash: F(JSON.stringify(a)),\n\t\t\t\treceipt: l,',
    `contextHash: F(JSON.stringify(a)),
        ...(s.purpose === "finalized-character-state:local" ? {derivedFrom:pagekinProjection(this,i,this.task(i)).source} : {}),
        receipt: l,`)
  edit('}, n), {\n\t\t\t\tfinalizationId: t.finalizationId,\n\t\t\t\tdraftId: t.draftId,',
    '}, n), pagekinRegisterSteps(n,t), {\n\t\t\t\tfinalizationId: t.finalizationId,\n\t\t\t\tdraftId: t.draftId,')
  edit('id: Rr.create(t)','id: pagekinCreateDraft(t)')
  edit('if (["finalized-chapter-notes", "finalized-character-state"].includes(t.operation) && !l)',
    'if (t.operation==="chapter-draft") pagekinReadyForDraft(e.database,t.chapterNumber); if (["finalized-chapter-notes", "finalized-character-state"].includes(t.operation) && !l)')
  edit('j0(t.task);\n\t\tlet y = structuredClone(t.task);',
    'if(v.binding.sourceManifest.operation==="chapter-draft") pagekinReadyForDraft(e.database,v.binding.sourceManifest.chapterNumber); j0(t.task);\n\t\tlet y = structuredClone(t.task);')
  return result()
}

// The run is durable before publication returns. On interruption, the stock
// startup recovery marks untouched rows as retryable. Older books keep their
// existing run rows and their original critical flags.
function pagekinRegisterSteps(db, snapshot) {
  const {draftId,chapterNumber,finalizationId,contentHash}=snapshot
  const en=db.prepare("SELECT writing_language FROM project_core WHERE id='main'").pluck().get()==='en-US'
  const steps=[
    ['kb_import','导入知识库','Import into knowledge base',true],
    ['chapter_notes','章节剧情要点','Chapter plot notes',true],
    ['character_cards','角色状态更新','Update character state',true]
  ]
  if (db.prepare("SELECT 1 FROM drafts WHERE chapter_number=? AND status='superseded' LIMIT 1").get(chapterNumber)) {
    steps.push(['remove_replaced_knowledge','删除旧版本的知识库文档','Remove the replaced version from the knowledge base',false],
      ['remove_replaced_manuscripts','删除旧版本的正文文件',"Delete the replaced version's manuscript file",false])
  }
  Xo.createRun({triggerSourceType:'chapter_finalize',triggerSourceId:String(chapterNumber),
    sourceLabel:en?'Chapter '+chapterNumber+' finalization':'第'+chapterNumber+'章定稿',
    steps:steps.map(([key,zh,english,critical])=>({key,label:en?english:zh,critical})),
    finalizedSource:{draftId,chapterNumber,finalizationId,contentHash}})
}

function pagekinReadyForDraft(db,chapter) {
  if (!Number.isSafeInteger(chapter) || chapter<=1) return
  // Join through the current published version. A replaced chapter must
  // never inherit a pass from a previous version. Leave imported/legacy
  // manuscripts with no applicable run to the existing lineage checks.
  const row=db.prepare("SELECT o.publication_status, r.all_critical_passed AS passed, r.id FROM drafts d JOIN finalization_outbox o ON d.id=o.draft_id JOIN post_process_runs r ON r.trigger_source_type='chapter_finalize' AND r.trigger_source_id='finalization:'||o.finalization_id WHERE d.chapter_number=? AND d.status='finalized' ORDER BY d.version DESC,d.id DESC,r.created_at DESC,r.rowid DESC LIMIT 1").get(chapter-1)
  if (row && (row.publication_status!=='published' || !row.passed ||
      db.prepare('SELECT 1 FROM post_process_steps WHERE run_id=? AND critical=1 AND ok=0 LIMIT 1').get(row.id)))
    throw Error('GENERATION_FINALIZATION_PREDECESSOR_REQUIRED')
}

function pagekinCreateDraft(params) {
  // Never supersede a draft if another window won the race to start writing.
  if (params?.source!=='write' || params.content!=='' || params.wordCount!==0) return Rr.create(params)
  const db=lc()
  return db.transaction(()=>{
    if(db.prepare('SELECT 1 FROM drafts WHERE chapter_number=? LIMIT 1').get(params.chapterNumber))
      throw Error('CHAPTER_ALREADY_STARTED')
    return Rr.create(params,db)
  }).immediate()
}
