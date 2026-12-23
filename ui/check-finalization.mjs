// Exercise the installed renderer commands without a window or model service.
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {spawnSync} from 'node:child_process'
function slice(source,start,end) {
  const left=source.indexOf(start)
  const right=source.indexOf(end,left+start.length)
  assert(left>=0&&right>left,start)
  return source.slice(left,right)
}

export async function checkFinalization(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const main=read('dist-electron/main.js').toString()
  const settings=read('dist/assets/StageSettings-D8DO-ZYN.js').toString()
  const checked=spawnSync(process.execPath,['--input-type=module','--check'],{input:settings,windowsHide:true})
  assert.equal(checked.status,0)
  assert(settings.includes('单章和批量定稿共用此设置'))
  assert(app.includes('n.backgroundNotice?.stage!=="finalize"&&lx({kind:`run`,facet:`output`})'))
  const {send,route,extract,split}=runInNewContext(
    slice(main,'function pagekinBatchModel','const pagekinNoEffort')+
    ';({send:pagekinSend,route:pagekinBatchModel,extract:pagekinExtraction,split:pagekinSplit})',
    {Response,lp:s=>s||{},pp:(models,id)=>models.includes(id)?id:null,pf:()=>null})
  assert.equal(route('writer',{stageModelIds:{finalization:'fast'}},['fast']),'fast')
  assert.equal(route('writer',{stageModelIds:{finalization:'missing'}},['fast']),'writer')
  assert.equal(route('writer',{},[]),'writer')
  const task={purpose:'finalized-chapter-notes',reasoningStage:'extraction'}
  const model={provider:'custom',protocol:'openai',modelName:'gpt-5.6-luna'}
  const options=extract(model,task,{})
  assert.equal(options.reasoning.reasoningEffort,'none')
  for(const changes of [{reasoningOverride:'high'},{reasoningMapping:{}},{protocol:'anthropic'},{modelName:'other'}])
    assert.equal(extract({...model,...changes},task,{}).reasoning,undefined)
  assert.equal(extract(model,{...task,purpose:'review-chapter'},{}).reasoning,undefined)
  const blocked=new Set(), attempts=[]
  const post=async(_,o)=>{
    attempts.push(o.reasoning?.reasoningEffort)
    return o.reasoning?Response.json({error:{code:'unsupported_parameter',param:'reasoning_effort'}},{status:400}):new Response('ok')
  }
  assert((await send(post,'max_tokens',options,'endpoint',blocked)).ok)
  assert((await send(post,'max_tokens',options,'endpoint',blocked)).ok)
  assert.deepEqual(attempts,['none',undefined,undefined])
  for(const status of [400,401,422,429,500]) {
    let requests=0
    const result=await send(async()=>{requests++;return Response.json({error:{message:'other'}},{status})},'',options,'another',blocked)
    assert.equal(requests,1)
    assert.equal(result.status,status)
  }
  let requests=0
  await assert.rejects(send(async()=>{requests++;throw Error('network')},'',options,'another',blocked))
  assert.equal(requests,1)
  assert.equal(split('{"updates":[]}').notes,'')
  assert.equal(split('### 内容\n<<<CHARACTER_STATE>>>\n{"updates":[]}').notes,'### 内容')

  const session={projectId:'offline',leaseId:'A',projectPath:'fixture'}
  const project={path:'fixture'},run={id:'r',projectSession:session,status:'running'}
  let live=session,release,posts=0,published=true,existing=false,created=0,opened=0
  const events=[], ctx={runId:'r',projectSession:session,data:{},interfaceLocale:'zh-CN'}
  const snapshot={projectSession:session,projectPath:'fixture',chapterNumber:1,tabId:'tab',content:'冻结样稿'}
  const bus={emit:(key,payload)=>events.push([key,payload])}
  const noop=()=>{}, locale=(_,zh)=>zh, callbacks={log:noop}
  const d9={getState:()=>({activeRuns:[run]})}
  const scope={poAfter:async()=>{},
    X:{getState:()=>({currentProject:project})},Y:{getState:()=>({activeTabId:'tab',tabs:[]})},
    B:()=>live,Q8:()=>live,z:(a,b)=>!!a&&a.leaseId===b?.leaseId,M7:c=>c.projectSession,
    X8:{getState:()=>({sheet:null})},P:{getState:()=>({text:z=>z,locale:'zh-CN'})},
    H:{invokeWithProjectSession:async(_,k)=>{
      if(k==='db:draft-get-latest')return existing?{id:5}:null
      if(k==='db:draft-create') {created++;existing=true;return {success:true}}
      if(k==='db:draft-get-finalized')return {id:1}
      if(k==='db:blueprint-get')return {characters:[]}
      if(k.endsWith('-get-all'))return [{}]
      throw Error(k)
    }},
    v8:{getState:()=>({loadChapterDrafts:noop})},ix:async()=>{opened++},
    Vx:bus,F:async()=>({globalEventBus:bus,FinalizeChapterCommand:api.Command}),
    XI:class{assertNotCancelled(c){if(c.cancelled)throw Error('cancelled')}},
    tH:class{constructor(params){assert.equal(params.onlyFailed,true);assert.equal(params.draftContent,snapshot.content)}
      execute(){posts++;return new Promise(resolve=>{release=resolve})}},
    f9:(_,id,patch)=>Object.assign(run,patch),d9,OF:()=>({}),W7:'post',
    R:locale,F7:locale,AF:()=>session,jF:()=> 'zh-CN',I7:()=>Error('not published'),
    zV:async()=>({committed:true,success:published,publicationStatus:published?'published':'pending',contentHash:'hash',draftId:1,finalizationId:'id'}),
    Z:{warning:noop},Nj:()=>({projectSession:session,projectPath:'fixture'}),$5:async()=>null,t7:()=>'',X7:()=>''}
  const api=runInNewContext((slice(app,'const pkPendingBodies=new Map();','function pkRoutes(writer,enabled,state)')+slice(app,'function pagekinRunning','function RF(')+
    ';var '+slice(app,'nH=class extends XI',',rH=2,')+';'+slice(app,'async function Ij(','async function Lj(')+
    ';({Command:nH,workflow:LF,manual:pagekinStartBlank,guard:Ij,active:pagekinRunning})').replaceAll('import.meta.url','undefined'),scope)
  const definition=api.workflow({snapshot,chapterNumber:1,projectPath:'fixture'},session)
  assert.equal(definition.steps.length,2)
  const [publish,postprocess]=definition.steps
  await publish.executor({},ctx,callbacks)
  assert.equal(posts,0)
  assert.equal(events.find(([k])=>k==='FINALIZE_COMPLETE')[1].publicationStatus,'published')
  assert.equal(api.active([run],session,1),run)
  assert.equal(api.active([run],{...session,leaseId:'other'},1),undefined)
  assert.equal((await api.guard(2,'fixture',session)).pending,true)
  const processing=postprocess.executor({},ctx,callbacks)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(posts,1)
  assert.equal(ctx.data.post,undefined)
  await api.manual(session,2,'tab')
  await api.manual(session,2,'tab')
  assert.equal(created,1)
  assert.equal(opened,2)
  release({steps:{character_cards:{ok:true}}})
  await processing
  assert.equal(ctx.data.post.finalizationId,'id')
  run.status='completed'
  assert.equal((await api.guard(2,'fixture',session)).ok,true)
  const request={snapshot,chapterInfo:{characters:['林岚']},eventSource:'batch',stopOnPostProcessFailure:true}
  let completed=false
  const batch=new api.Command(request).execute({context:ctx,callbacks}).then(()=>{completed=true})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(posts,2)
  assert.equal(completed,false)
  release({steps:{character_cards:{ok:true}}})
  await batch
  assert.equal(completed,true)
  published=false
  await assert.rejects(publish.executor({},ctx,callbacks),/not published/)
  assert.equal(posts,2)
  published=true
  await publish.executor({},ctx,callbacks)
  live={...session,leaseId:'other'}
  await assert.rejects(postprocess.executor({},ctx,callbacks),/GENERATION_EPOCH_STALE/)
  await api.manual(session,2,'tab')
  assert.equal(opened,2)
  assert.equal(posts,2)
  console.log('Finalization checks passed for routing, reasoning fallback, foreground release, manual drafts, guards, batch waiting and session changes.')
}
