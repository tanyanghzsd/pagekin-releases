import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import Database from 'better-sqlite3'
import assert from 'node:assert/strict'

const root=process.argv[2]
const digest=s=>createHash('sha256').update(s).digest('hex')
const db=new Database(join(root,'.ai-novel/project.db'),{readonly:true,fileMustExist:true})
const projectId=JSON.parse(readFileSync(join(root,'.ai-novel/project.json'),'utf8')).projectId
const uncached=process.argv.includes('--uncached')
const built=await build({plugins:uncached?[{
  name:'disable-local-history-cache',
  setup(b) {
    b.onLoad({filter:/history-snapshot\.ts$/},()=>({contents:'export const readHistory=(_db,_slot,_chapter,_project,read)=>read()'}))
  }
}]:[],stdin:{contents:"export {warmReceiptIndex} from './electron/repositories/receipt-index';export {captureReviewRevisionContext as capture} from './electron/services/review-revision-context';export {SummaryRepository as summaries} from './electron/repositories/summary-repository'",resolveDir:process.cwd()},
  platform:'node',packages:'external',bundle:true,write:false,format:'cjs',logLevel:'silent',define:{'import.meta.url':JSON.stringify(import.meta.url)}})
const req=createRequire(import.meta.url)
const exports={}
new Function('require','module',built.outputFiles[0].text)(key=>key==='electron'?{}:req(key),exports)
const {capture,summaries,warmReceiptIndex}=exports.exports
await warmReceiptIndex(db)
const {id,body,...draft}=db.prepare("select d.id,c.body,d.chapter_number chapterNumber,d.version,d.status from drafts d join contents c on c.id=d.content_id where d.status='finalized' order by d.chapter_number desc limit 1").get()
const request={operation:'review-chapter',draftId:id,expectedDraft:{...draft,contentHash:digest(body)},authorInputs:[],uiLocale:'zh-CN'}
for(const [name,read] of [['review',()=>capture(db,request,projectId)],['projection',()=>summaries.listFinalizedContinuityBefore(draft.chapterNumber,db)]]){
  let fingerprint
  const ms=[]
  for(let i=0;i<6;i++){
    const t=performance.now()
    const result=read()
    ms.push(Math.round(performance.now()-t))
    const key=digest(JSON.stringify(result))
    fingerprint??=key
    assert.equal(key,fingerprint)
  }
  const warmMedian=ms.slice(1).sort((a,b)=>a-b)[2]
  console.log({name,uncached,ms,warmMedian,fingerprint})
}
db.close()
