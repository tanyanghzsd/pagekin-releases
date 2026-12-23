import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import Database from 'better-sqlite3'

const root=process.argv[2]
let queries=0
const db=new Database(join(root,'.ai-novel/project.db'),{readonly:true,fileMustExist:true,verbose:()=>queries++})
const built=await build({stdin:{contents:"export {DraftRepository as drafts} from './electron/repositories/draft-repository'",resolveDir:process.cwd()},
  plugins:[{name:'open-readonly-copy',setup(b){
    b.onLoad({filter:/[\\/]electron[\\/]database\.ts$/},()=>({contents:'export const getProjectDb = () => connection'}))
  }}],platform:'node',packages:'external',bundle:true,write:false,format:'cjs',logLevel:'silent',define:{'import.meta.url':JSON.stringify(import.meta.url)}})
const req=createRequire(import.meta.url)
const mod={}
new Function('require','module','connection',built.outputFiles[0].text)(key=>key==='electron'?{}:req(key),mod,db)
const {drafts}=mod.exports
const {id,n}=db.prepare("SELECT id,chapter_number n FROM drafts WHERE status='finalized' ORDER BY chapter_number DESC LIMIT 1").get()
for (const [name,read] of [['meta',()=>drafts.getMeta(id)],['list',()=>drafts.listByChapter(n)],['all',()=>drafts.listAll()]]){
  queries=0
  const times=[],digest=createHash('sha256')
  for(let i=0;i<5;i++){
    const start=performance.now()
    const result=read()
    times.push(Number((performance.now()-start).toFixed(2)))
    digest.update(JSON.stringify(result))
  }
  console.log({name,n,median:times.sort((a,b)=>a-b)[2],queries:queries/5,hash:digest.digest('hex')})
}
db.close()
