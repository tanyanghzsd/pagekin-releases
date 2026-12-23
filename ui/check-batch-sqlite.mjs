import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import vm from 'node:vm'

export async function checkBatchSQLite(input){
  for(const mode of ['standard','repair','local'])await scenario(input,mode)
}

async function scenario({api,database,Database,dir,admission,app},mode) {
  const local=mode==='local',repair=mode==='repair'
  const root=fs.mkdtempSync(path.join(dir,'batch-'))
  fs.mkdirSync(path.join(root,'.ai-novel'))
  fs.writeFileSync(path.join(root,'.ai-novel/project.json'),JSON.stringify({schemaVersion:1,kind:'ai-novel-project',projectId:crypto.randomUUID(),createdAt:new Date().toISOString(),storageFormat:'ai-novel',storageVersion:1}))
  database.r(root)
  const file=path.join(root,'.ai-novel/project.db')
  let db=new Database(file)
  database.fixtureDB(db,root)
  let owner,answer,epoch=0
  const calls=[],stageLogs=[]
  const loadModel=id=>({id,name:id,provider:'custom',protocol:'openai',modelName:'gpt-5.6-luna',apiKey:'offline',baseUrl:'https://fixture.invalid/v1',temperature:0.7,maxTokens:4096,purposes:['generation'],capabilities:{contextWindowTokens:32768,maxOutputTokens:4096,reasoning:null,structuredOutput:true,usage:true}})
  const projectId='project'
  const open=()=>{
    const lease='epoch-'+(++epoch)
    const deps={db,projectStorageRoot:root,globalDataRoot:root,readBuiltinSkill:api.Mh,readBuiltinPrompt:(key,lang)=>JSON.stringify(api.Ah(key,lang))}
    return api.fb({database:db,projectId,epoch:lease,assertCurrent(){},leases:new api.Dm({loadModel}),loadModel,
      dispatch:async(req,opts)=>{
        if(req.task.purpose==='refine-from-review'&&local)assert.equal(req.plan.options.reasoning?.reasoningEffort,'none')
        if(req.task.purpose==='refine-from-review'&&!local)assert.notEqual(req.plan.options.reasoning?.reasoningEffort,'none')
        calls.push(req.task.purpose)
        opts.onVisible({kind:'delta',text:answer})
        return {finishReason:'stop',usage:null}
      },
      buildBinding:(selection,modelReceipt,policy)=>api.O2(deps,{...selection,projectId,epoch:lease,modelReceipt,policy,outputContract:api.Ef(selection)}).binding,
      rebuildBinding:(previous,modelReceipt)=>api.k2(deps,previous,lease,modelReceipt,api.k0(previous.sourceManifest.policy)).binding})
  }
  const reopen=()=>{
    owner.suspendForProjectClose()
    db.close()
    db=new Database(file)
    database.fixtureDB(db,root)
    assert.equal(admission.r(db).sealedRootCount,0)
    owner=open()
  }
  try {
    db.exec("INSERT INTO project_core(id,project_name,words_per_chapter) VALUES('main','审稿测试',100); INSERT INTO blueprints(chapter_number,title) VALUES(1,'北塔')")
    owner=open()
    const authorInputs=[{id:'draft:target-units',text:'100'}],promptKeys=['first_chapter_draft'],skillStages=[]
    const pagekinPlan={version:1,enabled:true,review:'reviewer',refinement:'editor'}
    assert.throws(()=>api.pkFrozenPlan({...pagekinPlan,review:'other'},'writer','auto_finalize'),/分工模型/)
    const progress=owner.beginBatch({mode:'auto_finalize',range:{startChapter:1,endChapter:1},targetUnits:100,modelId:'writer',uiActionNonce:'test',pagekinPlan,authorInputs,promptKeys,skillStages})
    const {batchId}=progress
    assert.deepEqual(progress.pagekinPlan,pagekinPlan)
    const selection={operation:'chapter-draft',uiActionNonce:'draft-click',modelId:'writer',chapterNumber:1,selectedDraftIds:[],selectedFinalizedDraftIds:[],output:'visible-text',authorInputs,promptKeys,skillStages,batchId,parentRootActionId:progress.rootHandle.rootActionId}
    const prose=['夜色降临，林岚走过北塔前最后一级石阶。','他将唯一的铜钱掷入深井，头也没回。','水声沉下去，井口只剩一点冷光。','街边的茶摊还亮着灯火，掌柜正低头算账。','他用那枚铜钱付了茶钱。','掌柜点点头，顺手添了一勺水。','壶里的水烧开了，林岚在檐下坐定。','城门终于在傍晚的暮色中沉沉合上。'].join('\n\n')
    const replacement='他开口向掌柜赊了一碗热茶。'
    const revised=prose.replace('他用那枚铜钱付了茶钱。',replacement)
    const finalBody=repair?revised.replace('掌柜点点头','掌柜记下这笔赊账，点了点头'):revised
    const prompt='独立核对本章'
    const materialDecision={version:1,verdict:'admitted',promptHash:api.F(prompt),capacity:{maxInputUnits:18000,methodVersion:'utf8-bytes-v1',admittedUnits:0},coverage:{required:0,included:0,complete:true},included:[],omitted:[]}
    const run=async (request,text)=>{
      answer=text
      const {handle}=owner.begin(request)
      if(request.reviewRevisionContextId)owner.bindMaterialDecision(handle,materialDecision)
      const task={purpose:request.operation,reasoningStage:request.operation==='chapter-draft'?'drafting':local&&request.operation==='refine-from-review'?'extraction':'review',output:request.output,messages:[{role:'user',content:prompt}]}
      const result=await owner.execute({handle,invocationNonce:'request',task})
      assert.equal(result.outcome.status,'completed',JSON.stringify(result.outcome))
      const {artifactId,revision,textHash}=result.run.artifacts.at(-1)
      if(request.output==='visible-text')owner.composeVisible(handle,[artifactId],api.F(text),request.operation==='chapter-draft'?'draft-visible-v2':'visible-append-v1')
      return {handle,artifact:{artifactId,revision,textHash}}
    }
    const draft=await run(selection,prose)
    const saved=owner.commitDraft({handle:draft.handle,chapterNumber:1,source:'write',expectedCompositionHash:api.F(prose),batchId})
    const draftId=saved.id,session={projectPath:root,projectId}
    const inspect=()=>owner.inspectBatchReview({batchId,pagekinReview:{chapter:1,draftId}})
    assert.deepEqual(inspect().stages,{})
    const ipc=async(_,channel,...params)=>{
      const [p]=structuredClone(params)
      switch(channel){
        case 'generation:read-batch':return inspect()
        case 'db:project-rule-list':return []
        case 'db:draft-get-full':return api.Rr.getFull(p)
        case 'db:review-cycle-get':return api.q1.getByReviewId(p,db,projectId)
        case 'db:review-next-index':return api.w1.getNextIndex(p)
        case 'db:review-create':return db.transaction(()=>{
          const n=api.w1.create(p,db)
          api.q1.commitAuthorConfirmation({cycleId:p.reviewCycleId,confirmationReviewId:n.id},db)
          return {success:true,id:n.id}
        })()
        case 'db:revision-get-pending':return api.Y2.getPending(p,projectId)
        case 'db:revision-merge':{
          const old=api.Rr.getFull(draftId).content
          if(api.pkProgressHost){
            const send=extras=>owner.outline({action:'mergeProgress',id:p.revisionId,project:projectId,...extras})
            const opened=await send({op:'open'})
            assert.equal(opened.revision.sourceDraft.content,old)
            assert.equal(opened.revision.content,p.mergedContent)
            assert.equal(opened.tag,null)
            assert(!opened.value)
            const before=calls.length
            db.exec('SAVEPOINT simulated_author')
            try{
              const value={picks:{0:'edit'},segTexts:{0:'作者还在核对这处修改。'},beforeAll:null}
              const receipt=await send({op:'save',value,source:opened.source,tag:null})
              assert(receipt.tag)
              const restored=await send({op:'open'})
              assert.deepEqual(restored.value,value)
              assert.throws(()=>api.Y2.mergeIntoDraft(p,db,projectId),/作者暂存/)
              assert.equal(api.Rr.getFull(draftId).content,old)
              assert.equal(api.Y2.getPending(draftId,projectId).length,1)
              assert.equal(calls.length,before)
            }finally{db.exec('ROLLBACK TO simulated_author; RELEASE simulated_author')}
            assert.equal((await send({op:'open'})).tag,null)
          }
          const unsafe={...p,mergedContent:p.mergedContent+'【待补：人物下落】'}
          assert.throws(()=>api.Y2.mergeIntoDraft(unsafe,db,projectId),/生成痕迹/)
          assert.equal(api.Rr.getFull(draftId).content,old)
          assert.equal(api.Y2.getPending(draftId,projectId).length,1)
          const excerpt=Array.from({length:18},(_,i)=>'第'+i+'盏灯沿着石阶一盏盏亮起来。').join('\n')
          const text=p.mergedContent+'\n'+excerpt+'\n\n'+excerpt
          const repeated={...p,mergedContent:text,wordCount:text.length}
          const pending=api.Y2.getPending(draftId,projectId)
          assert.throws(()=>api.Y2.mergeIntoDraft(repeated,db,projectId),/大段重复/)
          assert.equal(api.Rr.getFull(draftId).content,old)
          assert.deepEqual(api.Y2.getPending(draftId,projectId),pending)
          // An explicit author merge still accepts an intentional refrain.
          assert.throws(()=>db.transaction(()=>{
            api.Y2.mergeIntoDraft({...repeated,pagekinBatch:false},db,projectId)
            assert.equal(api.Rr.getFull(draftId).content,text)
            throw Error('ROLLBACK_REFRAIN')
          })(),/ROLLBACK_REFRAIN/)
          assert.equal(api.Rr.getFull(draftId).content,old)
          assert.deepEqual(api.Y2.getPending(draftId,projectId),pending)
          // A second editor saved a different proposal after the renderer preflight.
          const source=api.Rr.getFull(draftId)
          assert.throws(()=>db.transaction(()=>{
            api.Y2.create({baseDraftId:draftId,expectedSource:source,revisionType:'manual',content:'另一份修改',wordCount:5})
            assert.throws(()=>api.Y2.mergeIntoDraft(p,db,projectId),/另有待合并修订/)
            assert.equal(api.Rr.getFull(draftId).content,source.content)
            assert.equal(api.Y2.getPending(draftId,projectId).length,2)
            throw Error('ROLLBACK_RACE')
          })(),/ROLLBACK_RACE/)
          return {success:true,receipt:api.Y2.mergeIntoDraft(p,db,projectId)}
        }
        default:throw Error(channel)
      }
    }
    let stop='review'
    const command=operation=>class {
      constructor(params){this.params=structuredClone(params)}
      async execute({context:ctx}){
        const p=this.params,stage=ctx.pagekinNonce.split(':').at(-1)
        const review=operation==='review-chapter'
        const options=operation==='refine-draft'?{authorInputs:[{id:'user-prompt',text:p.userRefinePrompt},{id:'merged-guidance',text:''}]}:review?p.reviewFocus?{authorInputs:[{id:'review-focus',text:p.reviewFocus}]}:{authorInputs:[]}:
          {reviewSourceId:p.reviewSourceId,confirmedReviewContent:p.confirmedReviewContent,authorInputs:p.pagekinMode?[{id:'batch-edit-v1',text:p.pagekinMode}]:[]}
        const prepared=owner.prepareReviewRevision({operation,draftId,expectedDraft:{chapterNumber:1,version:1,status:p.sourceDraft.status,contentHash:api.F(p.draftContent)},...options,uiLocale:'zh-CN'})
        assert.equal(ctx.generationModelId,review?'reviewer':'editor')
        const begin={operation,uiActionNonce:ctx.pagekinNonce+':'+operation,modelId:ctx.generationModelId,chapterNumber:1,selectedDraftIds:[draftId],selectedFinalizedDraftIds:[],selectedBlueprintChapterNumbers:[1],promptKeys:[review?'consistency_check':operation==='refine-draft'?'refine_chapter':'refine_from_review'],skillStages:[review?'review':'refinement'],output:review?'structured-data':'visible-text',reviewRevisionContextId:prepared.contextId,authorInputs:[{id:'review-revision-context',text:JSON.stringify(prepared.context)}],...(prepared.parentRootActionId?{parentRootActionId:prepared.parentRootActionId}:{})}
        const output=stage==='review'?{summary:'发现一项矛盾',items:[{severity:'error',category:'物品',description:'铜钱落井后再次花掉。',quote:'他用那枚铜钱付了茶钱。'},{severity:'warning',category:'文风',description:'可考虑写得更抒情。',quote:'水声沉下去'}]}:
          stage==='edit'?{edits:[{id:5,text:replacement}]}:{summary:'已解决',items:[{category:'物品',severity:'pass',description:'[R1] 铜钱已遗失，赊茶合理。',quote:replacement}]}
        if(local&&stage==='review')Object.assign(output.items[0],{category:'文字',description:'错字，误写。',severity:'warning'})
        if(repair&&stage==='verify')Object.assign(output.items[0],{severity:'error',description:'[R1] 赊账后需要交代掌柜是否入账。'})
        if(stage==='edit')assert.equal(api.pkRevisionBody(prepared.context,JSON.stringify(output)),revised)
        stageLogs.push(stage)
        const request=await run(begin,stage==='repair'?finalBody:JSON.stringify(output))
        const data={contextId:prepared.contextId,...request}
        ctx.data.pkReceipt=review?owner.commitReview(data):owner.commitRevision({handle:data.handle,contextId:data.contextId,expectedCompositionHash:request.artifact.textHash})
        if(stage===stop)throw Error('power-loss')
      }
    }

    const section=(x,y)=>{const i=app.indexOf(x),j=app.indexOf(y,i+1);assert(i>=0&&j>i,x);return app.slice(i,j)}
    const exec=vm.runInNewContext([
      section('var oL=','function vL('),section('function cH(e){let t=null','async function dH('),
      section('function pkImpact(item)','function pH(e){let t=Math.trunc'),'pkBatchRun'
    ].join('\n'),{gH:(_,a)=>a,z:()=>true,Q8:()=>session,Y:{getState:()=>({tabs:[]})},H:{invokeWithProjectSession:ipc},performance,
      zx:{getState:()=>({models:[]})},Nz:command('review-chapter'),oH:command('refine-from-review'),iH:command('refine-draft'),M:api.F,u8:x=>x.length,mP:()=>[],dH:async()=>{if(stop==='merge'||stop==='merge2'&&api.Rr.getFull(draftId).content===finalBody)throw Error('power-loss')}})
    const runBatch=async()=>{
      const progress=owner.readBatch(batchId)
      const latest=api.Rr.getFull(draftId)
      assert.deepEqual(progress.pagekinPlan,pagekinPlan)
      assert.equal(progress.completedChapters[0].contentHash,api.F(latest.content))
      return exec({projectPath:root,projectSession:session,chapterNumber:1,uiLocale:'zh-CN',context:{writingLanguage:'zh-CN'},callbacks:{log:()=>{},setProgress:()=>{}},draftId,plan:pagekinPlan,batchId,draftVersion:latest.version,draftContent:latest.content,status:latest.status,resume:true,draftPath:'book'})
    }
    let retained=null
    function verifyChecklistCycle(stage){
      const saved=inspect().stages.review.saved
      const cycle=api.q1.getByReviewId(saved.id,db,projectId)
      assert(cycle?.cycleId)
      const request={project:projectId,id:draftId,chapter:1,review:saved.id,raw:api.w1.getFull(saved.id,db).content,
        cycle:JSON.stringify(cycle)}
      const read=(overrides={})=>api.pkStashHost(db,projectId,{...request,...overrides},false)
      const write=(overrides={})=>api.pkStashHost(db,projectId,{...request,...overrides},true)
      if(stage==='review'){
        const value={items:[],guidance:'暂存的笔记不能进入自动修稿指令。'}
        const reply=write({op:'save',tag:null,value})
        assert.equal(reply.matched,true)
        assert.deepEqual(read(),{...reply,value})
        assert.equal(read({cycle:JSON.stringify({...cycle,recheckCount:99})}).matched,false)
        assert.equal(api.pkStashHost(db,'different',{...request,project:'different'},false).problem,'project')
        retained={...reply,value}
        return
      }
      const next=read()
      assert.equal(next.matched,false)
      assert.equal(next.tag,retained.tag)
      assert.deepEqual(next.value,retained.value)
      assert.equal(write({op:'save',value:retained.value,tag:next.tag}).problem,'changed')
      const confirmed=inspect().stages.confirmation
      assert(confirmed?.id&&confirmed.id!==request.review)
      const newer={review:confirmed.id,raw:confirmed.content}
      assert(!confirmed.content.includes(retained.value.guidance))
      assert.equal(read(newer).matched,false)
      if(stage==='edit'){
        db.exec('SAVEPOINT confirmed_checklist')
        try{
          assert.equal(write({...newer,op:'remove',tag:next.tag}).tag,null)
          const receipt=write({...newer,op:'save',tag:null,value:next.value})
          assert.equal(receipt.matched,true)
          assert.deepEqual(read(newer),{...receipt,value:next.value})
        }finally{db.exec('ROLLBACK TO confirmed_checklist; RELEASE confirmed_checklist')}
      }
    }
    for(stop of ['review','edit','merge',...local?[]:['verify'],...repair?['repair','merge2','verify2']:[]]){
      await assert.rejects(runBatch(),/power-loss/)
      reopen()
      assert(inspect().stages.review.saved)
      if(api.pkStashHost)verifyChecklistCycle(stop)
    }
    stop=''
    const finished=await runBatch()
    assert.equal(finished.draftContent,finalBody)
    assert.deepEqual(stageLogs,['review','edit',...local?[]:['verify'],...repair?['repair','verify2']:[]])
    assert.deepEqual(calls,['chapter-draft','review-chapter','refine-from-review',...local?[]:['review-chapter'],...repair?['refine-draft','review-chapter']:[]])
    const stages=inspect().stages
    assert.equal(stages.edit.saved.revisionStatus,'merged')
    assert.equal(owner.readReviewRevisionRecovery(stages.edit.handle).saved.content,revised)
    assert.equal(api.Rr.getFull(draftId).content,finalBody)
    assert.equal(db.prepare('SELECT count(*) FROM revisions').pluck().get(),repair?2:1)
    api.Rr.updateContent(draftId,'作者修改稿',5)
    assert.throws(()=>owner.readBatch(batchId),/RECEIPT_INVALID|SOURCE_CHANGED|SOURCE_CONFLICT/)
    assert.equal(api.Rr.getFull(draftId).content,'作者修改稿')
    console.log('SQLite batch OK',mode,'restarts',repair?7:local?3:4,'stages',stageLogs.join('/'),'and author edits protected')
  } finally {owner?.suspendForProjectClose();db.close()}
}
