import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {outlineParts} from './check-outline.mjs'

export async function checkOutlineSQLite({api,database,Database,dir,admission,app}){
  const root=fs.mkdtempSync(path.join(dir,'outline-'))
  fs.mkdirSync(path.join(root,'.ai-novel'))
  fs.writeFileSync(path.join(root,'.ai-novel/project.json'),JSON.stringify({schemaVersion:1,kind:'ai-novel-project',projectId:crypto.randomUUID(),createdAt:new Date().toISOString(),storageFormat:'ai-novel',storageVersion:1}))
  database.r(root)
  const file=path.join(root,'.ai-novel/project.db')
  let db,owner,epoch=0,answer
  const calls=[]
  const loadModel=id=>({id,name:id,provider:'custom',protocol:'openai',modelName:'gpt-5.6-luna',apiKey:'offline',baseUrl:'https://fixture.invalid/v1',temperature:0.7,maxTokens:4096,purposes:['generation'],capabilities:{contextWindowTokens:32768,maxOutputTokens:4096,reasoning:null,structuredOutput:true,usage:true}})
  const projectId='project'
  function open(){
    owner?.suspendForProjectClose();db?.close()
    db=new Database(file);database.fixtureDB(db,root)
    assert.equal(admission.r(db).sealedRootCount,0)
    const lease='epoch-'+(++epoch)
    const deps={db,projectStorageRoot:root,globalDataRoot:root,readBuiltinSkill:api.Mh,readBuiltinPrompt:(key,lang)=>JSON.stringify(api.Ah(key,lang))}
    owner=api.fb({database:db,projectId,epoch:lease,assertCurrent(){},leases:new api.Dm({loadModel}),loadModel,
      dispatch:async(req,opts)=>{
        calls.push(req.task.purpose)
        opts.onVisible({kind:'delta',text:JSON.stringify(answer)})
        return {finishReason:condition==='split'&&req.task.purpose==='pagekin-outline-detail'&&answer.chapters.length>2?'length':'stop',usage:null}
      },
      buildBinding:(selection,modelReceipt,policy)=>api.O2(deps,{...selection,projectId,epoch:lease,modelReceipt,policy,outputContract:api.Ef(selection)}).binding,
      rebuildBinding:(previous,modelReceipt)=>api.k2(deps,previous,lease,modelReceipt,api.k0(previous.sourceManifest.policy)).binding})
  }
  open()
  const invoke=q=>owner.outline(q)
  const view=()=>invoke({action:'view'})
  const chapter=chapter=>invoke({action:'chapter',chapter})
  const base={action:'step',mode:'create',start:1,count:5,model:'planner',reviewer:'reader'}
  const draftText='程砺的手仍在滴血。运票正联被水泡烂，钱六拒绝出庭。'
  let condition='',sourceSeen=false
  function generate({task,stage,modelId}){
    const data=JSON.parse(task.messages[1].content.split('\n').at(-1))
    const {sources}=data
    const facts=condition==='otherBlock'?[{chapterNumber:1,quote:'钱六拒绝出庭',change:'证人缺席'}]:sources.latest?[{chapterNumber:1,quote:'运票正联被水泡烂',change:'正联灭失'}]:[]
    if(sources.latest){
      assert.equal(sources.actualText[0].text,draftText)
      sourceSeen=true
    }
    assert.equal(modelId,['audit','recheck'].includes(stage)?'reader':'planner')
    if(condition==='invalid')return {}
    if(stage==='road')return {volume:{goal:'找回证据',opposition:'考官做假账',growth:'学会隐忍',climax:'当庭翻案',boundary:'不能揭开身世'},
      beats:data.horizon.map(chapterNumber=>({chapterNumber,move:'找证据'+chapterNumber,payoff:'取得线索'})),changes:sources.latest&&data.near.includes(2)&&condition!=='stable'?[{chapterNumber:2,reason:'正联已毁'}]:[],
      promises:[{name:'底联',opened:2,due:10,status:'planned',condition:'揭露幕后人'}],facts}
    if(stage==='detail'||stage==='repair')return {chapters:data.targets.map(n=>({
      chapterNumber:n,title:'案卷'+n,role:'推进',purpose:'找到证据',characters:['程砺'],relationships:[],
      keyEvents:'第'+n+'次查问，程砺在库房里发现了'+(stage==='repair'?'修正后的票号':sources.latest?'新证据底联':'旧票正联'),
      suspenseHook:'谁是第'+n+'个运货人？',carry:'承上',expectation:'过关',obstacle:'封榜',choice:'认赔',cost:'失去免役',change:'受伤',threads:'埋线',taboo:'禁提前揭露',finish:'开赔单',
      scenes:[{place:'考台',cast:['程砺'],action:'核账',result:'取得底联'}]
    }))}
    if(condition==='needsPrior'||condition==='missingPrior'){
      assert.equal(data.previousIssues.length,1,'must send only the chapter’s unresolved issue')
      assert.equal(data.previousIssues[0].chapterNumber,7)
      assert.equal(data.previousIssues[0].reason,'证人缺席')
    }
    const resolutions=(data.previousIssues||[]).map(old=>{
      const chapter=data.chapters.find(c=>c.chapterNumber===old.chapterNumber)
      assert(chapter)
      const blocked=condition==='unresolved'
      return {id:old.id,status:blocked?'open':'resolved',basis:blocked?'仍需查证':'已转向库房核对',quote:chapter.bp.keyEvents.slice(0,20)}
    })
    return {facts,...condition==='missingPrior'?{}:{resolutions},checks:data.chapters.map(({chapterNumber:n})=>{
      const block=(condition==='fix'&&stage==='audit'||condition==='unresolved')&&n===2||condition==='otherBlock'&&n===7
      return {chapterNumber:n,cause:'取证',consequence:'翻案',passed:data.dimensions.filter(k=>!block||k!=='facts'),
        issues:block?[{kind:'facts',level:'block',reason:condition==='otherBlock'?'证人缺席':'正联损坏',basis:'运票',fix:'改查底联'}]:[]}
    })}
  }
  async function step(request){
    const result=await invoke(request)
    if(result.type!=='request')return result
    const {handle,task,invocationNonce}=result
    answer=generate(result)
    owner.readContext(handle)
    const res=await owner.execute({handle,task,invocationNonce})
    assert.equal(res.outcome.status,'completed')
    return result
  }
  async function execute(input,interrupt=false){
    const req={...input}
    for(let i=0;i<12;i++){
      const result=await step(req)
      if(result.type==='sync'){await invoke({action:'synced',ids:result.sync});continue}
      if(result.type!=='request')return result
      req.token=result.token
      if(interrupt)open()
    }
    throw Error('loop')
  }
  try{
    db.exec("INSERT INTO project_core(id,project_name,words_per_chapter,total_chapters,premise) VALUES('main','试验',2500,35,'武考翻案')")
    const initial=await view()
    assert.equal(initial.settings.enabled,false)
    await invoke({action:'configure',stamp:initial.stamp,settings:{enabled:true,brief:'今年武考'}})
    await assert.rejects(invoke({action:'configure',stamp:initial.stamp,settings:{}}),/已变化/)
    condition='fix'
    const result=await execute(base,true)
    assert.equal(result.type,'done')
    assert.equal(result.changed.length,5)
    assert.equal(calls.length,5)
    assert.equal((await view()).road.beats.length,15)
    const detail=await chapter(2)
    assert.match(detail.bp.keyEvents,/修正后的票号/)
    assert.equal(detail.detail.scenes[0].place,'考台')
    await invoke({action:'synced',ids:result.sync})
    await invoke({action:'lock',stamp:(await view()).stamp,chapter:3,locked:true})
    db.exec("UPDATE blueprints SET title='作者手改' WHERE chapter_number=4")
    assert.equal((await chapter(4)).reason,'author')
    assert.equal((await chapter(4)).detail,null)
    const draft=api.Rr.create({chapterNumber:1,source:'write',content:draftText,wordCount:draftText.length})
    const id=typeof draft==='number'?draft:draft.id
    const proposed='定稿时才写入的改动'
    const change={finalizationId:'stale',draftId:id,chapterNumber:1,chapterTitle:'试验',content:proposed,contentHash:api.F(proposed),contentRevision:1,targetFileName:'一.txt'}
    const currentBody=()=>db.prepare('SELECT body FROM contents WHERE id=(SELECT content_id FROM drafts WHERE id=?)').get(id).body
    assert.throws(()=>api.pkSaveBody(db,id,proposed,proposed.length,'旧版本'),/未覆盖/)
    assert.equal(currentBody(),draftText)
    assert.throws(()=>db.transaction(()=>{
      assert(api.pkSaveBody(db,id,proposed,proposed.length,draftText).success)
      assert.equal(currentBody(),proposed)
      const writes=()=>db.prepare('SELECT total_changes() AS n').get().n
      const before=writes()
      assert(api.pkSaveBody(db,id,proposed,proposed.length,draftText).unchanged)
      assert.equal(writes(),before,'an identical save must not touch the content, word count, or modification time')
      assert.equal(api.Rr.getFull(id).wordCount,proposed.length)
      throw Error('ROLLBACK_SAVE')
    })(),/ROLLBACK_SAVE/)
    assert.throws(()=>api.mc.commit({...change,pagekinExpectedText:'更早的稿子'}),/正文已变/)
    assert.equal(currentBody(),draftText)
    assert.equal(db.prepare('SELECT count(*) AS n FROM finalization_outbox_all').get().n,0)
    assert.throws(()=>db.transaction(()=>{
      api.mc.commit({...change,pagekinExpectedText:draftText})
      assert.equal(currentBody(),proposed)
      throw Error('ROLLBACK_TEST')
    })(),/ROLLBACK_TEST/)
    assert.equal(currentBody(),draftText)
    assert.throws(()=>db.transaction(()=>{
      api.Y2.create({baseDraftId:id,expectedSource:api.Rr.getFull(id),revisionType:'manual',content:'另一份调整',wordCount:5})
      assert.throws(()=>api.mc.commit({...change,pagekinBatch:true,pagekinExpectedText:draftText}),/待合并修订/)
      assert.equal(currentBody(),draftText)
      assert.equal(db.prepare('SELECT count(*) AS n FROM finalization_outbox_all').get().n,0)
      throw Error('ROLLBACK_RACE')
    })(),/ROLLBACK_RACE/)
    api.mc.commit({pagekinExpectedText:'保存前的旧稿',finalizationId:'source1',draftId:typeof draft==='number'?draft:draft.id,chapterNumber:1,chapterTitle:'试验',content:draftText,contentHash:api.F(draftText),contentRevision:1,targetFileName:'一.txt'})
    api.mc.markPublished('source1')
    assert.throws(()=>api.pkSaveBody(db,id,proposed,proposed.length,draftText),/已定稿/)
    assert.equal(currentBody(),draftText)
    condition=''
    const update=await execute({...base,mode:'refresh',after:1,start:2},true)
    assert.deepEqual(update.changed,[2,6])
    assert.equal((await chapter(4)).bp.title,'作者手改')
    assert.equal((await chapter(3)).locked,true)
    assert.match((await chapter(2)).bp.keyEvents,/新证据底联/)
    assert(sourceSeen)
    await invoke({action:'synced',ids:update.sync})
    const old=calls.length
    await execute({...base,start:2,mode:'ensure'})
    assert.equal(calls.length,old)

    condition='stable'
    const ensure={...base,start:2,mode:'ensure'}
    api.bpStore.upsert({...detail.bp,chapterNumber:12,title:'远期作者蓝图'},db)
    await execute(ensure)
    assert.equal(calls.length,old+2,'changed downstream blueprint must invalidate the five-chapter review')
    await execute(ensure)
    assert.equal(calls.length,old+2,'unchanged inputs must reuse approval')
    db.exec("UPDATE project_core SET total_chapters=36")
    await execute(ensure)
    assert.equal(calls.length,old+4,'book boundary changed')
    db.exec("DELETE FROM blueprints WHERE chapter_number=12")
    const interrupted=await step(ensure)
    assert.equal(interrupted.type,'request')
    const pref=(await view()).settings
    await invoke({action:'configure',stamp:(await view()).stamp,settings:{...pref,enabled:false}})
    await assert.rejects(invoke({...ensure,token:interrupted.token}),/已变化/)
    await invoke({action:'configure',stamp:(await view()).stamp,settings:pref})
    console.log('SQLite outline freshness OK: changed horizon, total length, concurrent disable, re-use of unchanged input')
    condition='unresolved'
    const stopped=await execute({...base,start:2,mode:'adjust',brief:'改失败'})
    assert.equal(stopped.type,'blocked')
    assert.match((await chapter(2)).bp.keyEvents,/新证据底联/)
    assert.equal((await view()).pending.issues[0].chapterNumber,2)
    condition='invalid'
    await assert.rejects(execute({...base,start:7,mode:'next'}),/两次/)
    assert.equal((await chapter(7)).bp,undefined)
    condition=''
    const request={...base,start:7,mode:'next',brief:'重排'}
    const pending=await step(request)
    db.exec("UPDATE blueprints SET title='运行中手改' WHERE chapter_number=5")
    await assert.rejects(invoke({...request,token:pending.token}),/已变化/)
    assert.equal((await chapter(5)).bp.title,'运行中手改')
    await assert.rejects(invoke({action:'writing',chapter:2,events:detail.bp.keyEvents}),/未通过/)
    const session={projectPath:root,leaseId:'book'}
    const saved=[]
    const runner=vm.runInNewContext(outlineParts(app)+';({poRun,poForDraft})',{
      Q8:()=>session,z:(x,y)=>x===y,R:(_,s)=>s,Vx:{emit(){}},zx:{getState:()=>({models:[],stageModelIds:{planning:'planner',review:'reader'}})},Ix:(_,x)=>x,
      cC:async id=>{const op=api.bpStore.getCharacterSyncOperation(id,db);assert(op);saved.push(id)},
      H:{invokeWithProjectSession:async(s,channel,args)=>{
        if(channel==='generation:begin'){
          const response=await invoke(args.pagekinOutline)
          if(response?.type==='request')answer=generate(response)
          return response
        }
        assert.equal(channel,'generation:execute')
        return owner.execute(args)
      }}
    })
    const run=params=>runner.poRun({projectSession:session},{log(){}},params)
    condition='stable'
    const upcoming=await run({mode:'create',start:7,count:1,stamp:(await view()).stamp})
    assert.deepEqual(upcoming.changed,[7])
    assert.equal(saved.length,1)
    assert.equal((await view()).pending.issues[0].chapterNumber,2)
    condition='otherBlock'
    const blockedAgain=await execute({...base,mode:'audit',start:7,count:1,brief:'证人缺席'})
    assert.equal(blockedAgain.type,'blocked')
    open()
    assert.equal((await chapter(2)).auditFacts[0].quote,'运票正联被水泡烂')
    assert.equal((await chapter(7)).auditFacts[0].quote,'钱六拒绝出庭')
    assert.equal((await view()).pending.groups.length,2)
    db.exec('BEGIN IMMEDIATE')
    try{
      db.prepare("UPDATE contents SET body = ? WHERE id=(SELECT content_id FROM drafts WHERE id=?)").run('原文发生变化，但章号没有变动。',id)
      const modified=await view()
      assert.equal(modified.latest,1)
      assert.equal(modified.report.historical,true)
      assert(modified.pending.groups.every(x=>x.historical))
      assert.equal((await chapter(2)).auditHistorical,true)
      assert.equal(modified.lastFacts,null)
    }finally{db.exec('ROLLBACK')}
    assert.equal((await chapter(2)).auditHistorical,false)
    assert.equal((await view()).report.historical,false)
    const frontier=await invoke({action:'batchRange',start:5,count:6,compact:true})
    assert.equal(frontier.firstMissing,8)
    assert.equal(frontier.missing,3)
    assert.deepEqual(frontier.blocked,[7])
    assert.deepEqual(frontier.numbers,[5,6,7])
    assert(!frontier.rows)
    const batch=await invoke({action:'batchRange',start:1,count:4})
    assert.equal(batch.firstMissing,null)
    assert.equal(batch.rows.length,4)
    assert.deepEqual(batch.rows[1],(await chapter(2)).bp)
    assert.deepEqual(batch.blocked,[2])
    assert.equal(batch.total,36)
    await assert.rejects(invoke({action:'batchRange',start:3,count:1e20}),/范围/)
    await assert.rejects(invoke({action:'batchRange',start:0,count:1}),/范围/)
    condition='missingPrior'
    await assert.rejects(run({mode:'audit',start:7,count:1,brief:'漏掉复核'}),/原问题/)
    assert.equal((await view()).pending.issues.length,2)
    condition='needsPrior'
    await run({mode:'audit',start:7,count:1,brief:'证人已传到'})
    const verified=(await chapter(7)).audit.resolutions
    assert.equal(verified[0].reason,'证人缺席')
    assert.equal(verified[0].basis,'已转向库房核对')
    condition='stable'
    assert.deepEqual((await view()).pending.groups.map(g=>g.chapters),[[2]])
    assert.equal((await chapter(2)).auditFacts[0].quote,'运票正联被水泡烂')
    await run({mode:'audit',start:2,count:1})
    assert.equal((await view()).pending,null)
    const two=await chapter(2)
    assert.equal(two.audit.passed.length,12)
    assert.equal(two.auditHistorical,false)
    db.exec('BEGIN IMMEDIATE')
    try{
      db.prepare("UPDATE contents SET body = ? WHERE id=(SELECT content_id FROM drafts WHERE id=?)").run('已重新定稿。',id)
      assert.equal((await chapter(2)).auditHistorical,true)
    }finally{db.exec('ROLLBACK')}
    const attached=await runner.poForDraft(session,two.bp)
    assert.equal(attached.scenePlan.scenes[0].place,'考台')
    const locked=(await chapter(3)).bp
    assert.throws(()=>api.poGuardWrite(db,'delete',3),/受保护/)
    assert.throws(()=>api.poGuardWrite(db,'clear'),/受保护/)
    assert.throws(()=>api.poGuardWrite(db,'range',{mode:'full',startChapter:6,endChapter:7,blueprints:[]}),/受保护/)
    api.poGuardWrite(db,'save',[locked])
    assert.throws(()=>api.poGuardWrite(db,'save',[{...locked,title:'改标题'}]),/受保护/)
    assert.throws(()=>api.poEvidence([{chapterNumber:1,quote:'伪造引文',change:'正联尚在'}],{latest:1,history:[{chapterNumber:1,body:draftText}]}),/原文/)
    db.exec("UPDATE blueprints SET key_events='翻案' WHERE chapter_number=4")
    const oldFour=(await chapter(4)).bp
    await run({mode:'expand',start:4,count:1})
    const four=await chapter(4)
    assert.deepEqual(four.bp,oldFour)
    assert.equal(four.reason,'author')
    assert.equal(four.detail.scenes[0].place,'考台')
    assert.equal(four.bp.keyEvents,'翻案')
    for(const cast of [[],['不存在'],['程砺','程砺']]){
      await assert.rejects(invoke({action:'edit',stamp:four.stamp,chapter:4,detail:{...four.detail,scenes:[{...four.detail.scenes[0],cast}]}}),/本章人物/)
    }
    assert.equal((await chapter(4)).stamp,four.stamp)
    await invoke({action:'edit',stamp:four.stamp,chapter:4,detail:{...four.detail,cost:'作者指定的代价'}})
    assert((await chapter(4)).locked)
    assert.deepEqual((await chapter(4)).bp,oldFour)
    await invoke({action:'lock',stamp:(await view()).stamp,chapter:4,locked:false})
    assert.equal((await chapter(4)).reason,'author')
    await assert.rejects(run({mode:'adjust',start:4,count:1}),/受保护/)
    assert.equal((await chapter(4)).previous.detail.cost,four.detail.cost)
    await invoke({action:'restore',stamp:(await view()).stamp,chapter:4})
    assert.equal((await chapter(4)).detail.cost,four.detail.cost)
    assert.equal((await chapter(4)).previous.detail.cost,'作者指定的代价')
    await invoke({action:'lock',stamp:(await view()).stamp,chapter:4,locked:false})
    await invoke({action:'restore',stamp:(await view()).stamp,chapter:4})
    assert.equal((await chapter(4)).detail.cost,'作者指定的代价')
    const oldVersion=(await chapter(2)).previous.bp
    await invoke({action:'restore',stamp:(await view()).stamp,chapter:2})
    assert.deepEqual((await chapter(2)).bp,oldVersion)
    assert((await chapter(2)).locked)
    owner.suspendForProjectClose()
    db.close()
    owner=null;db=null
    database.fixtureDB(null,null)
    assert.equal(database.o(root).sealedRootCount,0)
    await new Promise(resolve=>setTimeout(resolve,55))
    database.n()
    open()
    assert.equal((await chapter(4)).detail.cost,'作者指定的代价')
    assert.equal((await chapter(7)).audit.passed.length,12)
    condition='split'
    const split=await run({mode:'next',start:8,count:5})
    assert.deepEqual(split.changed,[8,9,10,11,12])
    assert.equal((await chapter(12)).detail.scenes.length,1)
    assert.equal(db.prepare('SELECT count(*) n FROM contents WHERE id>0').get().n,1)
    assert.equal(db.prepare("SELECT body FROM contents WHERE id>0").get().body,draftText)
    const older=await invoke({action:'earlierText',before:14,keys:['p'+draftText,'p没有这句话']})
    assert.equal(older.hits.length,1)
    assert.equal(older.hits[0].number,1)
    assert.equal(older.hits[0].id,id)
    assert.equal(older.hits[0].n,1)
    assert.equal(older.hits[0].hit.to,draftText.length)
    await assert.rejects(invoke({action:'earlierText',before:14,keys:[]}))
    await benchmarkOutline({api,db,chapter,invoke,Database})
    await benchmarkBookSearch(api,db,invoke)
    const put=(n,body)=>api.Rr.create({chapterNumber:n,source:'write',content:body,wordCount:body.length})
    put(13,'城门已关，程砺在外等候。')
    put(14,'旧版结尾，信使进城了。')
    const latest=put(14,'改稿结尾，信使没有进城。')
    const archived=put(14,'已经归档的错误结尾。')
    db.prepare("UPDATE drafts_all SET status='archived' WHERE id=?").run(archived)
    assert.throws(()=>api.pkSaveBody(db,archived,'改归档',3,'已经归档的错误结尾。'),/归档/)
    const lookup=(term,ids=[latest])=>invoke({action:'bookSearch',term,ids})
    const [textMatch]=await lookup('进城')
    assert.equal(textMatch.hit.left,'改稿结尾，信使没有')
    assert.equal(textMatch.hit.count,1)
    assert.equal(textMatch.version,2)
    assert.equal((await lookup('%'))[0].hit,null)
    assert.equal((await lookup('旧版'))[0].hit,null)
    await assert.rejects(lookup('错误',[archived]))
    await assert.rejects(lookup('信使',[latest,latest]))
    await assert.rejects(lookup('  '))
    await assert.rejects(lookup('信使',Array.from({length:49},(_,i)=>i+1)))
    const plan=await invoke({...base,start:15,count:1})
    const sources=JSON.parse(plan.task.messages[1].content.split('\n').at(-1)).sources
    assert.deepEqual(sources.unfinalizedDrafts.map(x=>[x.chapterNumber,x.ending]),[[14,'改稿结尾，信使没有进城。'],[13,'城门已关，程砺在外等候。']])
    assert.equal(sources.unfinalizedDrafts[0].version,2)
    {
      const initial=api.Rr.getFull(latest).content
      const other=initial+'\r\n信使停在城外。',merged='雨落下来。'+other
      const peer=new Database(file)
      try{
        // Use the same repository on a second connection, then return to
        // the first connection with its original, now out-of-date baseline.
        database.fixtureDB(peer,root)
        assert(api.pkSaveBody(peer,latest,other,other.length,initial).success)
        database.fixtureDB(db,root)
        assert.throws(()=>api.pkSaveBody(db,latest,'仅此处的新内容',7,initial),e=>e.code==='DRAFT_UPDATE_CONFLICT')
        assert.equal(api.Rr.getFull(latest).content,other)
        assert(api.pkSaveBody(db,latest,merged,merged.length,other).success)
        assert.equal(peer.prepare('SELECT body FROM contents c JOIN drafts d ON d.content_id=c.id WHERE d.id=?').get(latest).body,merged)
        console.log('SQLite guarded save OK: competing connection, stale rejection, CRLF and explicit reconciliation')
      }finally{database.fixtureDB(db,root);peer.close()}
    }
    await assert.rejects(invoke({...base,start:15,count:1,token:plan.token}),/已变化/)
    db.exec("UPDATE contents SET body=body||'broken' WHERE id<0 AND body GLOB 'pagekin:outline:v1:board*'")
    await assert.rejects(view(),/完整性/)
    console.log('SQLite outline OK: response length split and source corruption gates')
    console.log('SQLite outline integration OK: runner and owner, pending gates, lock guards, expand an existing plan, editing, undo, audit history, project reopen')
    console.log('SQLite outline OK: restart at each stage, 15/5 range, independent review, repair, latest facts, locks, stale results, bounded retries')
  }finally{owner?.suspendForProjectClose();db?.close()}
}

// A real large SQLite fixture, no timing threshold tied to one machine.
// Restore the scratch book before the remaining corruption test.
async function benchmarkOutline({api,db,chapter,invoke,Database}) {
  const saved=structuredClone(api.poRead(db)),board=structuredClone(saved)
  const originalTotal=db.prepare('SELECT total_chapters n FROM project_core').get().n
  const original=(await chapter(8)).bp
  const size=1000
  const stamp=(await chapter(8)).stamp
  db.exec('BEGIN IMMEDIATE')
  try{
    db.exec('UPDATE project_core SET total_chapters=1200')
    for(let n=13;n<=size;n++){
      const bp={...original,chapterNumber:n,title:'账房'+n,keyEvents:'第'+n+'章寻找账册。'.repeat(24)}
      api.bpStore.upsert(bp,db)
      const meta=board.meta[8]
      board.meta[n]={...meta,owned:api.F(JSON.stringify(api.bpStore.getRange(n,n,db)[0])),detail:{...meta.detail,change:'程砺重查账房'.repeat(25),choice:'必须舍弃旧契'.repeat(28)}}
      board.audits[n]=board.audits[8]
    }
    api.poWrite(db,board)
    db.exec('COMMIT')
    const kb=Math.round(Buffer.byteLength(JSON.stringify(board))/1024)
    const median=async f=>{
      const times=[]
      for(let n=0;n<9;n++){
        const t=performance.now()
        await f(n)
        times.push(performance.now()-t)
      }
      return times.sort((a,b)=>a-b)[4].toFixed(2)
    }
    const settings=await median(async()=>assert((await invoke({action:'settings'})).enabled))
    const browse=await median(async i=>assert.equal((await chapter(950+i)).bp.title,'账房'+(950+i)))
    console.log('Outline benchmark '+size+' chapters '+kb+' KiB, warm median settings '+settings+' ms, browse '+browse+' ms')
    const boundary=await invoke({action:'batchRange',start:1,count:70,compact:true})
    assert.deepEqual([...boundary.occupied],[1])
    const preview=await invoke({action:'batchRange',start:950,count:70,compact:true})
    assert.equal(preview.occupied.length,0)
    assert.equal(preview.firstMissing,1001)
    assert.equal(preview.missing,19)
    const window=await invoke({action:'batchRange',start:1,count:1000})
    assert.equal(window.rows.length,1000)
    assert.equal(window.rows[949].title,'账房950')
    const long=await invoke({action:'batchRange',start:1201,count:100000000,compact:true})
    assert.equal(long.numbers.length,0);assert.equal(long.firstMissing,1201)
    const before=(await chapter(950)).stamp
    db.exec("UPDATE blueprints SET title='诊断新标题' WHERE chapter_number=950")
    assert.equal((await chapter(950)).bp.title,'诊断新标题')
    assert.notEqual((await chapter(950)).stamp,before)
    const external=new Database(db.name)
    try{external.exec("UPDATE blueprints SET title='外部修改' WHERE chapter_number=950")}
    finally{external.close()}
    assert.equal((await chapter(950)).bp.title,'外部修改')
    db.exec("BEGIN;UPDATE blueprints SET title='未提交' WHERE chapter_number=950")
    assert.equal((await chapter(950)).bp.title,'未提交')
    db.exec('ROLLBACK')
    assert.equal((await chapter(950)).bp.title,'外部修改')
  }finally{
    if(db.inTransaction)db.exec('ROLLBACK')
    db.transaction(()=>{
      db.prepare('UPDATE project_core SET total_chapters=?').run(originalTotal)
      db.exec('DELETE FROM blueprints WHERE chapter_number>12')
      api.poWrite(db,saved)
    }).immediate()
  }
  assert.equal((await chapter(8)).stamp,stamp)
  assert.equal((await chapter(950)).bp,undefined)
}


// Run against the same temporary project, then undo the synthetic book.
async function benchmarkBookSearch(api,db,invoke){
  const ids=[],elapsed=[]
  db.exec('BEGIN IMMEDIATE')
  try{
    const filler='旧港的木门开着，岸上只剩几个巡夜的人。\r\n'.repeat(145)
    for(let n=1;n<=1000;n++){
      const text=filler+(n%9===0?'🔑林溪过桥。林溪没有回头。':'天色将明。')
      ids.push(api.Rr.create({chapterNumber:n+1,source:'write',content:text,wordCount:text.length}))
    }
    for(const compact of [true,false]){
      const occupied=await invoke({action:'batchRange',start:9,count:400,compact})
      assert.deepEqual([...occupied.occupied],[9,10,11,12,13])
    }
    const start=performance.now()
    let count=0,returned=0
    for(let at=0;at<ids.length;at+=48){
      const time=performance.now()
      const hits=await invoke({action:'bookSearch',term:'林溪',ids:ids.slice(at,at+48)})
      elapsed.push(performance.now()-time)
      for(const item of hits){
        returned++
        if(item.hit){
          assert.equal(item.hit.count,2)
          assert.equal(item.hit.from,filler.replace(/\r\n/g,'\n').length+2)
          assert(item.hit.left.endsWith('🔑'))
          assert(!('body' in item))
          count+=item.hit.count
        }
      }
    }
    assert.equal(returned,1000)
    assert.equal(count,222)
    console.log('SQLite book search benchmark 1000 chapters, 222 hits in '+elapsed.length+' reads, '+(performance.now()-start).toFixed(1)+' ms total, '+Math.max(...elapsed).toFixed(1)+' ms slowest slice')
    db.prepare("UPDATE drafts_all SET status='finalized' WHERE chapter_number BETWEEN 2 AND 1001").run()
    const priorKey='d'+JSON.stringify([filler.split('\r')[0],filler.split('\r')[0]])
    const nearest=await invoke({action:'earlierText',before:998,keys:[priorKey]})
    assert.equal(nearest.count,1)
    assert.equal(nearest.hits.length,1)
    assert.equal(nearest.hits[0].number,997)
    assert.equal(nearest.hits[0].id,ids[995])
    const priorStart=performance.now()
    let checked=0,before=1002,pages=0
    while(before){
      const page=await invoke({action:'earlierText',before,keys:['p不存在的段落']})
      assert(page.count>0&&page.count<=24)
      assert.equal(page.hits.length,0)
      assert(page.next===null||page.next===before-page.count)
      checked+=page.count;pages++;before=page.next
    }
    assert.equal(checked,1001)
    console.log('Earlier text benchmark '+checked+' chapters in '+pages+' reads, '+(performance.now()-priorStart).toFixed(1)+' ms')
    db.exec("UPDATE drafts_all SET status='archived' WHERE status='finalized'")
    const empty=await invoke({action:'earlierText',before:1002,keys:[priorKey]})
    assert.equal(empty.count,0);assert.equal(empty.next,null);assert.equal(empty.hits.length,0)
  }finally{db.exec('ROLLBACK')}
}
