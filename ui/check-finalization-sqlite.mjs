// Node-only integration test. Use the compiled owner and repositories, stop
// before Electron bootstrap, and provide an offline synthetic provider.
import fs from 'node:fs'
import path from 'node:path'
import {registerHooks, createRequire} from 'node:module'
import {pathToFileURL,fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {patchMain} from './finalization-main.mjs'
const archive = fs.readFileSync(process.argv[2] ?? 'backup/app-before-finalization-speed.asar')
const offset = 8+archive.readUInt32LE(4)
const files = JSON.parse(archive.toString('utf8',16,16+archive.readUInt32LE(12))).files['dist-electron'].files
const read = file => {
  const {size,offset:relative}=files[file]
  return archive.toString('utf8',offset+Number(relative),offset+Number(relative)+size)
}
const scratch = path.resolve('.work')
fs.mkdirSync(scratch,{recursive:true})
const dir = fs.mkdtempSync(path.join(scratch,'finalize-check-'))
const prefix = pathToFileURL(dir+'/').href
const sqlite = createRequire(path.resolve(process.env.PAGEKIN_NODE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),'package.json')).resolve('better-sqlite3')
const dbFile = 'database-Cfl-FlPF.js'
const testBatch=read('main.js').includes('function pkBatchInspect(')
const hooks = registerHooks({
  resolve(id,ctx,next) {
    if (id==='@lancedb/lancedb') id='yauzl'
    if (id==='better-sqlite3') return next(sqlite,ctx)
    if (id==='electron'||id==='yauzl') return {url:prefix+id,shortCircuit:true}
    if (id.startsWith(prefix) || ctx.parentURL?.startsWith(prefix) && id.startsWith('./'))
      return {url:new URL(id,ctx.parentURL).href,shortCircuit:true}
    return next(id,ctx)
  },
  load(url,ctx,next) {
    if (!url.startsWith(prefix)) return next(url,ctx)
    const file = path.basename(fileURLToPath(url))
    let source = file==='electron' ? 'export const app={getVersion:()=>"1.5.3",getPath:()=>'+JSON.stringify(dir)+'}, BrowserWindow={}, Notification={}, dialog={}, ipcMain={}, safeStorage={}, shell={},nativeImage={}' : file==='yauzl' ? 'export class RandomAccessReader{} export function connect(){throw Error("offline")}' : read(file)
    if(file==='main.js') {
      if (!process.argv[2]) source=patchMain(source)
      const stop = source.indexOf('process.platform === "win32" && i.commandLine')
      assert(stop>1000000)
      source=source.slice(0,stop)+'\nexport {fb,Dm,O2,Ef,k2,k0,mc,F,Ah,Mh,Hp,pagekinBatchModel,pagekinExtraction,pagekinSend,pagekinSplit,pagekinPolicy,pagekinReadyForDraft,pagekinCreateDraft,Xo};'
    }
    if(file==='main.js'&&testBatch){
      source=source.replace("const saved=lp(Oi(fi,Ai).stageModelIds),available=sh()", "const saved=lp({review:'reviewer',refinement:'editor'}),available=['reviewer','editor'].map(id=>({id,purposes:['generation']}))")
      source+='\nexport {w1,q1,Y2,Rr,pkRevisionBody,pkFrozenPlan,kr};'
    }
    if(file==='main.js'&&source.includes('function pkSaveBody('))source+='\nexport {pkSaveBody};'
    if(file==='main.js'&&source.includes('function pkProgressHost('))source+='\nexport {pkProgressHost,pkProgressKey,pkProgressRead};'
    if(file==='main.js'&&source.includes('function pkStashHost('))source+='\nexport {pkStashHost,pkStashKey,pkStashRead,e3 as purgeDraft,tx as bindDb,o as ipc,R as sessions};'
    if(file==='main.js'&&source.includes('function pkRevisionIndex('))source+='\nexport {g8 as chapterIndex};'
    if(file==='main.js'&&source.includes('function poHost('))source+='\nexport {poGuardWrite,poRead,poEvidence,poWrite,poBook,G as bpStore};'
    if(file===dbFile) source+='\nexport function fixtureDB(db,root){W=db;G=root}'
    return {format:'module',source,shortCircuit:true}
  }
})
globalThis.fetch=()=>{throw Error('Network disabled in fixture')}
try {
  const api=await import(prefix+'main.js')
  const database=await import(prefix+dbFile)
  const admission=await import(prefix+'generation-ledger-admission-CVBtYPU0.js')
  const mapping={adapter:'openai-reasoning-effort',supportedEfforts:['low','high'],providerValues:{low:'low',high:'high'}}
  const policy={model:{protocol:'openai',modelName:'test',reasoningMapping:mapping},creativeStrategy:'consistency-first',stage:'extraction'}
  assert.equal(api.pagekinPolicy(policy).providerDirective.reasoningEffort,'low')
  assert.equal(api.pagekinPolicy({...policy,model:{...policy.model,reasoningOverride:'high'}}).providerDirective.reasoningEffort,'high')
  const opts=api.pagekinExtraction({provider:'custom',protocol:'openai',modelName:'gpt-5.6-luna'}, {purpose:'finalized-chapter-notes',reasoningStage:'extraction'},{})
  assert.equal(new api.Hp().buildRequestBody({provider:'custom'},[],opts,true).reasoning_effort,'none')
  assert.equal(api.pagekinBatchModel('writer',{stageModelIds:{finalization:'fast'}},[{id:'fast',purposes:['generation']}]),'fast')
  assert.equal(api.pagekinBatchModel('writer',{stageModelIds:{finalization:'fast'}},[{id:'fast',purposes:['embedding']}]),'writer')
  const Database = createRequire(import.meta.url)(sqlite)
  const content = '林岚走进了北塔。'
  const notes = '## 剧情节点\n- 林岚进塔。'
  const valid=JSON.stringify({updates:[{characterId:'character-lan',currentState:{location:'北塔'},evidence:{text:content}}]})
  const both=notes+'\n<<<CHARACTER_STATE>>>\n'+valid
  async function scenario(answer,expected,mode) {
    const root=fs.mkdtempSync(path.join(dir,'owner-'))
    fs.mkdirSync(path.join(root,'.ai-novel'))
    fs.writeFileSync(path.join(root,'.ai-novel/project.json'),JSON.stringify({schemaVersion:1,kind:'ai-novel-project',projectId:crypto.randomUUID(),createdAt:new Date().toISOString(),storageFormat:'ai-novel',storageVersion:1}))
    database.r(root)
    const db=new Database(path.join(root,'.ai-novel/project.db'))
    database.fixtureDB(db,root)
    const calls=[]
    let owner
    try {
      db.exec("INSERT INTO characters(name,character_id,cs_provenance) VALUES('林岚','character-lan','{}');INSERT INTO project_core(id,project_name) VALUES('main','合成定稿'); INSERT INTO blueprints(chapter_number,title) VALUES(1,'北塔'); INSERT INTO contents(id,body) VALUES(1,'旧稿'); INSERT INTO drafts_all(id,chapter_number,version,status,content_id,word_count) VALUES(1,1,1,'draft',1,2)")
      api.mc.commit({finalizationId:'finalized-1',draftId:1,chapterNumber:1,chapterTitle:'北塔',content,contentHash:api.F(content),contentRevision:1,targetFileName:'第一章.txt'})
      const job=api.Xo.getLatestRun('chapter_finalize','1')
      assert.deepEqual(api.Xo.getSteps(job.id).map(s=>[s.stepKey,s.critical,s.ok]),[
        ['kb_import',true,false],['chapter_notes',true,false],['character_cards',true,false]])
      assert.throws(()=>api.pagekinReadyForDraft(db,2),/PREDECESSOR/)
      api.mc.markPublished('finalized-1')
      assert.throws(()=>api.pagekinReadyForDraft(db,2),/PREDECESSOR/)
      api.Xo.markStepOk(job.id,'kb_import')
      const blank={chapterNumber:2,source:'write',content:'',wordCount:0}
      assert(api.pagekinCreateDraft(blank)>1)
      assert.throws(()=>api.pagekinCreateDraft(blank),/CHAPTER_ALREADY_STARTED/)
      assert.equal(db.prepare('SELECT count(*) FROM drafts WHERE chapter_number=2').pluck().get(),1)
      const loadModel=id=>({id,name:'Offline',provider:'custom',protocol:'openai',modelName:'gpt-5.6-luna',apiKey:'offline',baseUrl:'https://fixture.invalid/v1',temperature:0.7,maxTokens:4096,purposes:['generation'],capabilities:{contextWindowTokens:32768,maxOutputTokens:4096,reasoning:null,structuredOutput:true,usage:true}})
      const deps={db,projectStorageRoot:root,globalDataRoot:root,readBuiltinSkill:api.Mh,readBuiltinPrompt:(key,lang)=>JSON.stringify(api.Ah(key,lang))}
      const epoch='epoch',projectId='project'
      owner=api.fb({database:db,projectId,epoch,assertCurrent(){},leases:new api.Dm({loadModel}),loadModel,
        dispatch:async(req,opts)=>{
          calls.push(req.task.purpose)
          assert.equal(req.plan.options.reasoning?.reasoningEffort,'none')
          if(calls.length===1) {
            const body=req.task.messages.map(m=>m.content).join('\n')
            assert.equal(body.split(content).length,2)
            assert(body.includes('<<<CHARACTER_STATE>>>') && body.includes('character-lan'))
          }
          opts.onVisible({kind:'delta',text:calls.length===1?answer:req.task.purpose.startsWith('finalized-character')?valid:notes})
          return {finishReason:'stop',usage:null}
        },
        buildBinding:(selection,modelReceipt,policy)=>api.O2(deps,{...selection,projectId,epoch,modelReceipt,policy,outputContract:api.Ef(selection)}).binding,
        rebuildBinding:(previous,modelReceipt)=>api.k2(deps,previous,epoch,modelReceipt,api.k0(previous.sourceManifest.policy)).binding})
      const source=owner.readFinalizedCharacterContext(1).context.source
      for (const stepKey of ['chapter_notes','character_cards']) {
        const slot={source,stepKey}
        const {view:{handle}}=owner.beginFinalizationGeneration({slot,modelId:'fixture'})
        const receipt=await owner.executeFinalizationGeneration({handle})
        assert.equal(receipt.outcome.status,'completed',JSON.stringify(receipt.outcome).slice(0,320))
        const {artifactId,revision,textHash}=receipt.run.artifacts.at(-1)
        if(mode==='manual-notes' && stepKey==='chapter_notes') {
          db.prepare('UPDATE blueprints SET notes=? WHERE chapter_number=1').run('作者刚改过的要点')
          assert.throws(()=>owner.commitFinalizationGeneration({handle,artifact:{artifactId,revision,textHash}}),/SOURCE_CHANGED|NOTES_CHANGED/)
          assert.equal(db.prepare('SELECT notes FROM blueprints').pluck().get(),'作者刚改过的要点')
          console.log('SQLite OK author edits protected')
          return
        }
        const effect=owner.commitFinalizationGeneration({handle,artifact:{artifactId,revision,textHash}})
        assert(effect.success && effect.stepKey===stepKey)
        if(stepKey==='chapter_notes') assert.equal(effect.chapterNotes,notes)
        assert.deepEqual(owner.readFinalizationGeneration({slot}).effect,effect)
        assert.deepEqual(owner.commitFinalizationGeneration({handle,artifact:{artifactId,revision,textHash}}),effect)
        if (stepKey==='character_cards') {
          api.Xo.markStepFailed(job.id,stepKey,'fixture failure')
          assert.throws(()=>api.pagekinReadyForDraft(db,2),/PREDECESSOR/)
        }
        api.Xo.markStepOk(job.id,stepKey)
        if(stepKey==='chapter_notes')assert.throws(()=>api.pagekinReadyForDraft(db,2),/PREDECESSOR/)
      }
      assert.equal(db.prepare('SELECT notes FROM blueprints').pluck().get(),notes)
      assert.deepEqual(calls,expected)
      const meta=db.prepare('SELECT usage_receipt_json FROM generation_attempts ORDER BY rowid DESC').pluck().get()
      if (!calls.some(x=>x.startsWith('finalized-character'))) assert(JSON.parse(meta).finalizationEffect.derivedFrom.artifact.textHash)
      if(mode==='tamper') {
        const last=db.prepare('SELECT attempt_id FROM generation_attempts ORDER BY rowid DESC LIMIT 1').pluck().get()
        const damaged=JSON.parse(meta)
        damaged.finalizationEffect.derivedFrom.artifact.textHash='a'.repeat(64)
        db.prepare('UPDATE generation_attempts SET usage_receipt_json=? WHERE attempt_id=?').run(JSON.stringify(damaged),last)
        assert.throws(()=>owner.readFinalizationGeneration({slot:{source,stepKey:'character_cards'}}),/ARTIFACT_INVALID/)
        console.log('SQLite OK damaged reference rejected')
        return
      }
      api.pagekinReadyForDraft(db,2)
      assert.equal(api.Xo.getLatestRun('chapter_finalize','1').allCriticalPassed,true)
      assert.equal(admission.r(db).sealedRootCount,0)
      const reopened=api.mc.reopen({chapterNumber:1})
      assert(reopened.success && reopened.created)
      const revised='林岚返回北塔。'
      api.mc.commit({finalizationId:'replacement',draftId:reopened.draftId,chapterNumber:1,chapterTitle:'重返北塔',
        content:revised,contentHash:api.F(revised),contentRevision:1,targetFileName:'修订.txt'})
      const next=api.Xo.getLatestRun('chapter_finalize','1')
      assert.notEqual(job.id,next.id)
      assert.deepEqual(api.Xo.getSteps(next.id).map(row=>row.stepKey),['kb_import','chapter_notes','character_cards','remove_replaced_knowledge','remove_replaced_manuscripts'])
      assert.throws(()=>api.pagekinReadyForDraft(db,2),/PREDECESSOR/)
      const changed=owner.readFinalizedCharacterContext(reopened.draftId).context.source
      assert.equal(owner.readFinalizationGeneration({slot:{source:changed,stepKey:'character_cards'}}),null)
      console.log('SQLite OK',calls.join(' / '))
    } finally { owner?.suspendForProjectClose();db.close() }
  }
  if(testBatch){
    const item=JSON.parse(archive.toString('utf8',16,16+archive.readUInt32LE(12))).files.dist.files.assets.files['App-DTF5x-a2.js']
    const app=archive.toString('utf8',offset+Number(item.offset),offset+Number(item.offset)+item.size)
    const {checkBatchSQLite}=await import('./check-batch-sqlite.mjs')
    await checkBatchSQLite({api,database,Database,dir,admission,app})
    if(app.includes('function pkRevisionPlan(')){
      const {checkRevisionSQLite}=await import('./check-revision-merge.mjs')
      await checkRevisionSQLite({api,database,Database,dir,app})
      if(api.pkStashHost){
        const {checkChecklistStorage}=await import('./check-checklist-storage.mjs')
        const bridge=JSON.parse(archive.toString('utf8',16,16+archive.readUInt32LE(12))).files.dist.files.assets.files['index-0RcnbfN0.js']
        const index=archive.toString('utf8',offset+Number(bridge.offset),offset+Number(bridge.offset)+bridge.size)
        await checkChecklistStorage({api,database,Database,dir,app,index,preload:read('preload.mjs')})
      }
    }
    if(read('main.js').includes('function poHost(')){
      const {checkOutlineSQLite}=await import('./check-outline-sqlite.mjs')
      await checkOutlineSQLite({api,database,Database,dir,admission,app})
    }
  }
  const joint='finalized-chapter-notes',state='finalized-character-state'
  await scenario(both,[joint])
  await scenario(both,[joint],'manual-notes')
  await scenario(both,[joint],'tamper')
  await scenario(both.replace(content,'原文中没有这句'),[joint,state])
  await scenario(notes,[joint,state])
  await scenario(both.slice(notes.length),[joint,joint+':repair:1'])
} finally {
  hooks.deregister()
  if(path.dirname(fs.realpathSync(dir))===fs.realpathSync(scratch) && path.basename(dir).startsWith('finalize-check-'))
    fs.rmSync(dir,{recursive:true,force:true})
}
