import {pagekinEditor,patchMain} from './finalization-main.mjs'

function pagekinRunning(runs, session, chapter) {
  return session && runs.find(run=>run.pagekinPost?.chapter===chapter &&
    z(session,run.projectSession) && !['cancelled','failed','completed'].includes(run.status))
}

function pagekinAdvance(ctx, chapter, step, done=0,total=3) {
  if (!ctx || !z(ctx.projectSession,Q8())) return
  const current = d9.getState().activeRuns.find(run=>run.id===ctx.runId)
  if (!current || ctx.cancelled || !z(current.projectSession,ctx.projectSession)) return
  const label=R(ctx.uiLocale,'第 '+chapter+' 章 · 后台整理','Chapter '+chapter+' · Background processing')
  f9(d9.setState,ctx.runId,{title:label,pagekinPost:{chapter,step,done,total}})
  Vx.emit('PAGEKIN_FINALIZE_PROGRESS',{projectSession:ctx.projectSession,chapterNumber:chapter})
}

// Retain the original workflow owner, session and cancellation token across
// the two steps. No detached promises and no second background workflow.
function pagekinPublished(ctx,snapshot,receipt) {
  if (!receipt.success || receipt.publicationStatus!=='published' || ctx.cancelled ||
      !z(ctx.projectSession,Q8()) || !z(snapshot.projectSession,ctx.projectSession)) return
  pagekinAdvance(ctx,snapshot.chapterNumber,'kb_import')
  const stage=X8.getState()
  if (stage.sheet?.kind==='run' && stage.sheet.runId===ctx.runId) X8.setState({sheet:null})
}

function PagekinProgress({chapter}) {
  const text=P(s=>s.text)
  const session=Q(X(s=>s.currentProject))
  const runs=d9(s=>s.activeRuns)
  const active=pagekinRunning(runs,session,chapter) || pagekinRunning(runs,session,chapter-1)
  if (!active) return null
  const {step,done,total,chapter:number}=active.pagekinPost
  const detail={
    kb_import:text('导入知识库','Indexing the chapter'),
    chapter_notes:text('提取剧情要点和角色状态','Extracting plot notes and character state'),
    character_cards:text('核对角色身份和原文证据','Checking identities and evidence'),
    remove_replaced_knowledge:text('整理旧版知识库','Updating the knowledge base'),
    remove_replaced_manuscripts:text('整理旧版正文','Updating manuscript files')
  }[step] ?? text('核对处理结果','Checking results')
  return G.jsxs('div',{className:'pagekin-post',role:'status','aria-live':'polite',children:[
    G.jsx('strong',{children:text('第 '+number+' 章已定稿','Chapter '+number+' finalized')}),
    G.jsx('span',{children:detail+' · '+done+'/'+total}),
    G.jsx('span',{children:chapter===number ? text('可继续写下一章','You can start the next chapter') :
      text('可以手写，整理完成后可用 AI 写作','Write by hand now. AI drafting will be available when ready.')}),
    G.jsx('button',{type:'button',onClick:()=>lx({kind:'run',facet:'output',runId:active.id}),children:text('查看进度','Progress')})
  ]})
}

async function pagekinStartBlank(session, chapter, tabId) {
  const {projectPath}=session
  const current=()=>z(session,Q8()) && Y.getState().activeTabId===tabId
  const text=P.getState().text
  if (!current()) return
  const call=(name,arg)=>H.invokeWithProjectSession(session,name,arg,projectPath)
  if(chapter>1 && !await call('db:draft-get-finalized',chapter-1))
    throw Error(text('请先定稿上一章。','Finalize the previous chapter first.'))
  const latest=await call('db:draft-get-latest',chapter)
  if (!current()) return
  if(!latest) {
    const conflict=d9.getState().activeRuns.some(run=>z(session,run.projectSession) &&
      run.resourceKeys?.includes(X7('chapter',chapter)))
    if(conflict) throw Error(text('本章正在处理中，请稍后再试。','This chapter is busy. Try again shortly.'))
    const result=await call('db:draft-create',{chapterNumber:chapter,source:'write',content:'',wordCount:0})
    if(!result.success && !String(result.error).includes('CHAPTER_ALREADY_STARTED')) throw Error(result.error)
  }
  if (!z(session,Q8())) return
  await v8.getState().loadChapterDrafts(chapter,projectPath,session)
  if(current()) await ix(chapter,()=>z(session,Q8()))
}

function PagekinManual({chapter,tabId,busy}) {
  const text=P(s=>s.text)
  const [saving,setSaving]=W.useState(false)
  const busyRef=W.useRef(false)
  return G.jsx(V,{variant:'secondary',disabled:busy||saving,onClick:async()=>{
    const session=Q8()
    if(!session || busyRef.current) return
    busyRef.current=true
    setSaving(true)
    try { await pagekinStartBlank(session,chapter,tabId) }
    catch(error){ if(z(session,Q8())) Z.error(I(U(),error)) }
    finally { busyRef.current=false;setSaving(false) }
  },children:text('自己写','Write by hand')})
}

function pagekinSteps(ctx,source,steps,step,known) {
  if (!source || !ctx || !d9.getState().activeRuns.find(run=>run.id===ctx.runId)?.pagekinPost) return
  const done=steps.filter(item=>known.get(item.key)?.ok).length
  pagekinAdvance(ctx,source.chapterNumber,step,done,steps.length)
}

export function patchFinalizationApp(input) {
  const {edit,result}=pagekinEditor(input)
  const runtime=[pagekinRunning,pagekinAdvance,pagekinPublished,PagekinProgress,pagekinStartBlank,PagekinManual,pagekinSteps]
    .map(f=>f.toString()).join('\n')
  // The workflow store otherwise opens an untargeted global run sheet.
  // Leave the author's current page and unrelated sheets untouched.
  edit('lx({kind:`run`,facet:`output`});let C=async()=>{_.pauseRequested',
    'n.backgroundNotice?.stage!=="finalize"&&lx({kind:`run`,facet:`output`});let C=async()=>{_.pauseRequested')
  edit('function LF(e,t){let n=jF(),r=',runtime+'\nfunction LF(e,t){let pagekinResume,n=jF(),r=')
  edit('写入 manuscript/，开启后处理 Command 更新三路大纲','保存定稿并写入正文文件')
  edit('Write to manuscript/ and run post-processing to update the three outlines','Save the final draft and publish its manuscript file')
  edit('chapterInfo:r,snapshot:e.snapshot});n.data[W7]=await o.execute({step:t,context:n,callbacks:i})}}],',
    `chapterInfo:r,snapshot:e.snapshot,returnAfterPublication:true});
     pagekinResume=await o.execute({step:t,context:n,callbacks:i})}},
     {name:R(n,"后台整理","Background processing"),description:R(n,"导入知识库，整理剧情要点并核对角色状态","Index the chapter, extract notes and verify character state"),
      executor:async(t,n,i)=>{const work=pagekinResume;pagekinResume=undefined;
        n.data[W7]=await work(n,i)
        const failed=Object.values(n.data[W7].steps).filter(row=>!row.ok)
        if(failed.length) f9(d9.setState,n.runId,{pagekinIncomplete:true})
        if(failed.length && z(n.projectSession,Q8())) Z.warning(R(n.uiLocale,"正文已保存，请在第 "+e.chapterNumber+" 章重试未完成的步骤","Manuscript saved. Retry unfinished steps in Chapter "+e.chapterNumber))
      }}],`)
  edit('if(c.emit(`FINALIZE_COMPLETE`,{tabId:a.tabId',
    'if(this.params.returnAfterPublication) pagekinPublished(e,a,s);if(c.emit(`FINALIZE_COMPLETE`,{tabId:a.tabId')
  edit('let l=n(`第${a.chapterNumber}章定稿`,',
    `const background=(ctx,callbacks)=>{
        if(ctx!==e || !z(r,Q8())) throw Error("GENERATION_EPOCH_STALE")
        this.assertNotCancelled(e)
        return this.pagekinFinish(e,callbacks,a,i,r,o,s,n)
      }
      return this.params.returnAfterPublication ? background : background(e,t)
    }
    async pagekinFinish(e,t,a,i,r,o,s,n){
      let l=n(\`第\${a.chapterNumber}章定稿\`,`)
  edit('sourceLabel:l,stopOnFailure:this.params.stopOnPostProcessFailure,chapterEntities:u',
    'sourceLabel:l,onlyFailed:true,stopOnFailure:this.params.stopOnPostProcessFailure,chapterEntities:u')
  edit('key:`character_cards`,label:p(`角色状态更新`,`Update character state`),critical:!1',
    'key:`character_cards`,label:p(`角色状态更新`,`Update character state`),critical:!0')
  edit('let u=await Z5(()=>t.executor(i,l),','pagekinSteps(l,a?.finalizedSource,r,t.key,n);let u=await Z5(()=>t.executor(i,l),')
  edit('if(u.ok){m();let n=await X5(p,`db:post-process-mark-step-ok`',
    'if(u.ok)n.set(t.key,{ok:true});if(u.ok){m();let n=await X5(p,`db:post-process-mark-step-ok`')
  edit('}}}m()}catch(t){throw await n7(p,y,e),t}', '}}}m();pagekinSteps(l,a?.finalizedSource,r,"verify",n)}catch(t){throw await n7(p,y,e),t}')
  edit('n=Vx.on(`WORKFLOW_COMPLETE`,({projectSession:t})=>{e(t)&&s()});return()=>{t(),n()}',
    'n=Vx.on(`WORKFLOW_COMPLETE`,({projectSession:t})=>{e(t)&&s()}),progress=Vx.on("PAGEKIN_FINALIZE_PROGRESS",({projectSession:t})=>{e(t)&&s()});return()=>{t(),n(),progress()}')
  edit('h=u.some(e=>e.presentation===`failed`&&d.card.includes(e.key))','h=u.some(e=>(e.presentation===`failed`||!n&&e.presentation===`pending`)&&d.card.includes(e.key))')
  edit('e.presentation===`failed`&&e.retryable&&(0,G.jsx)(V,{variant:`text`,size:`sm`,disabled:n,onClick:e.retry',
    '(e.presentation===`failed`||!n&&e.presentation===`pending`)&&e.retryable&&(0,G.jsx)(V,{variant:`text`,size:`sm`,disabled:n,onClick:e.retry')
  edit('a&&RH.workflowComplete(n(`「${a.title}」已完成`','a&&!a.pagekinIncomplete&&RH.workflowComplete(n(`「${a.title}」已完成`')
  edit('return t.log(n(`\\n第${a.chapterNumber}章定稿完成，关键后处理已通过`',
    'return t.log(!d.allCriticalPassed?n("正文已保存，后处理有待重试的步骤。","Manuscript saved. Retry unfinished steps."):n(`\\n第${a.chapterNumber}章定稿完成，关键后处理已通过`')
  edit('detail:lie(i,t.error,o,s),retry:()=>r(e)', 'detail:i==="pending"&&!n?o("等待重试","Awaiting retry"):lie(i,t.error,o,s),retry:()=>r(e)')
  edit('source:this.params.eventSource??`manual`}),!s.success)', 'source:this.params.eventSource??`manual`}),!s.success||s.publicationStatus!=="published")')
  edit('正在启动后台大模型推演系统更新全书状态...', '正在后台整理章节要点和角色状态。')
  // The author can navigate or write immediately. Keep the existing chapter
  // lock and the server-side predecessor gate while post-processing runs.
  edit('current:i})]})}function Pie(e)', 'current:i}),!a&&G.jsx(PagekinProgress,{chapter:e})]})}function Pie(e)')
  edit('label:r(`写作此章`,`Write this chapter`),align:`start`}),',
    'label:r(`AI 写作`,`AI draft`),align:`start`}),G.jsx(PagekinManual,{chapter:t,tabId:e.id,busy:!!d?.running}),')
  edit('点「写作此章」，AI 会按上面的蓝图写出草稿。','可以自己写，也可以让 AI 按上面的蓝图生成草稿。')
  edit('Choose “Write this chapter” and AI drafts it from the blueprint above.', 'Write by hand or let AI draft from the blueprint above.')
  edit('l=X8(e=>e.writeRequest),u=RA(r),','l=X8(e=>e.writeRequest),previous=d9(s=>pagekinRunning(s.activeRuns,Q8(),e-1)),u=RA(r),')
  edit('disabled:T,busy:D,onRun:()=>void M(!1),optionsLabel:i(`本次写作选项`',
    'disabled:T||!!previous,busy:D,onRun:()=>void M(!1),optionsLabel:i(`本次写作选项`')
  edit('let n=await $5(o,t7(t),s);if(n&&!n.allCriticalPassed)',
    `let n=await $5(o,t7(t),s,true);
      if(pagekinRunning(d9.getState().activeRuns,s,t))return {ok:false,pending:true,message:R(i(),"第 "+t+" 章正在后台整理。可以先手写，完成后再用 AI 写作。","Chapter "+t+" is being processed. Write by hand for now.")}
      if(n&&!n.allCriticalPassed)`)
  edit('async function $5(e,t,n){try{let{sourceType:', 'async function $5(e,t,n,strict=false){try{let{sourceType:')
  edit('return s}catch{return null}}function e7(e)', 'return s}catch(error){if(strict)throw error;return null}}function e7(e)')
  edit('r=Vx.on(`FINALIZE_COMPLETE`,({chapterNumber:e,projectSession:t,source:n})=>{(async()=>{try{if(n===`batch`)return;let r=()=>z(t,B(X.getState().currentProject));',
    'r=Vx.on(`FINALIZE_COMPLETE`,({chapterNumber:e,projectSession:t,source:n,publicationStatus:pub,tabId:origin})=>{(async()=>{try{if(n===`batch`||pub!=="published")return;let nav=tx(),r=()=>z(t,B(X.getState().currentProject))&&origin===Y.getState().activeTabId&&nav===tx();')
  edit('c&&lx({kind:`chapter`,chapterNumber:a,write:c})',
    'c&&lx({kind:`chapter`,chapterNumber:a,...pagekinRunning(d9.getState().activeRuns,t,e)?{}:{write:c}})')
  return result()
}

function settings(input) {
  const {edit,result}=pagekinEditor(input)
  edit('一章定稿与后处理都完成后，自动打开下一章的写作页。不会自动生成正文，也不会覆盖已有草稿。','正文文件写入后，自动打开下一章蓝图。可以先手写，后台整理完成后可用 AI 写作。已有草稿会保留。')
  edit('When a chapter is finalized and processed, open the next planned chapter. It never starts writing or overwrites a draft.', 'After publishing, open the next planned chapter if it has no draft. Write by hand while AI context is prepared.')
  edit('单章「定稿…」后的首次后处理；点「重试」或「重试失败步骤」重新生成的步骤，按这里当时的选择。批量写作的自动定稿和导入沿用原来的模型。','单章和批量定稿共用此设置，通常一次提取剧情要点和角色状态。未指定时，单章沿用默认选择，批量沿用写作模型。导入模型保持原设置。')
  edit('The first post-processing after you finalize a single chapter; steps you regenerate with Retry or Retry failed steps use the model selected here at that time. Batch auto-finalizing and imports keep their original model.', 'Used for single and batch finalization. One request normally extracts both notes and character state. Without an assignment, single chapters use the default selection and batches use the writing model. Imports are unchanged.')
  return result()
}

export function addFinalizationSpeed(items,read) {
  for (const [path,transform] of [
    ['dist-electron/main.js',patchMain],
    ['dist/assets/App-DTF5x-a2.js',patchFinalizationApp],
    ['dist/assets/StageSettings-D8DO-ZYN.js',settings]
  ]) items.set(path,Buffer.from(transform((items.get(path)??read(path)).toString('utf8'))))
}
