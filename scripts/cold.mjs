import {_electron} from 'playwright'
import path from 'node:path'
import fs from 'node:fs'
import Database from 'better-sqlite3'
const base=path.resolve('.runtime/long-book'+(process.argv[3]?'-'+Number(process.argv[3]):''))
const version=process.argv[2]||'.'
const executablePath=path.resolve(version,'release/1.5.3/win-unpacked/书童.exe')
fs.mkdirSync(base,{recursive:true})
const book=path.join(base,'长篇测试')
if(fs.existsSync(book)){
const db=new Database(path.join(book,'.ai-novel/project.db'),{fileMustExist:true})
const count=Number(process.argv[3]||1500)
const size=db.prepare('select count(*) as n from blueprints').get().n
if(!size)db.transaction(()=>{
db.prepare('UPDATE project_core SET total_chapters=?').run(count)
const blueprint=db.prepare('insert into blueprints(chapter_number,title,key_events) values(?,?,?)')
const content=db.prepare('insert into contents(body) values(?)')
const draft=db.prepare("insert into drafts_all(chapter_number,version,status,source,content_id,word_count) values(?,1,'draft','write',?,3000)")
for(let i=1;i<=count;i++){
blueprint.run(i,'山川与河流 '+i,'远行。'.repeat(100))
draft.run(i,content.run('第'+i+'章\n'+'山河无恙，故人归来。\n'.repeat(300)).lastInsertRowid)
}
})()
db.close()
}
const app=await _electron.launch({executablePath,args:['--user-data-dir='+base+'/profile','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling'],env:{...process.env,AI_NOVEL_APP_DATA_HOME:base+'/data'},timeout:12000})
try {
await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},fs.existsSync(book)?book:base)
const page=await app.firstWindow({timeout:8000})
page.setDefaultTimeout(4500)
page.on('pageerror',e=>console.log(e.message))
const dump=async()=>{await page.waitForTimeout(800);console.log((await page.locator('body').innerText()).slice(0,450),await page.locator('input').evaluateAll(els=>els.map(e=>e.placeholder)))}
await page.waitForTimeout(700)
const click=label=>page.getByText(label,{exact:true}).first().click()
if(!fs.existsSync(book)){
await click('新建作品')
await page.locator('input').first().fill('长篇测试')
await click('选择')
await click('创建作品')
await dump()
} else {
const start=Date.now()
await click('打开作品')
await page.locator('[data-stage=manuscript]').waitFor({timeout:30000})
const open=Date.now()-start;console.log('open',open)
await page.evaluate(()=>{
  window.timings=[];window.frames=[]
  window.long=[]
  new PerformanceObserver(l=>window.long.push(...l.getEntries().map(x=>[x.startTime,x.duration]))).observe({type:'longtask'})
  document.addEventListener('click',e=>{
    const t=e.timeStamp
    const el=e.target.closest('button,[role=option]')
    const name=el?.dataset.stage||el?.dataset.resource||el?.className
    const ch=new MessageChannel()
    ch.port1.onmessage=()=>{window.frames.push([name,+(performance.now()-t).toFixed(2),document.visibilityState]);ch.port1.close();ch.port2.close()}
    requestAnimationFrame(()=>ch.port2.postMessage(0))
    requestAnimationFrame(()=>requestAnimationFrame(()=>window.timings.push([name,Math.round(performance.now()-t)])))
  },true)
})
const press=async selector=>{
 await page.locator(selector).first().click()
 await page.waitForTimeout(210)
}
const cdp=await page.context().newCDPSession(page)
const data=[]
cdp.on('Tracing.dataCollected',e=>data.push(...e.value))
await cdp.send('Tracing.start',{categories:'*,devtools.timeline,v8,blink.user_timing,disabled-by-default-devtools.timeline,renderer.scheduler'})
await press('[data-stage=manuscript]')
await page.locator('.stage-chapters button').first().waitFor()


await page.waitForTimeout(600)
console.log(await page.locator('.stage-content').evaluate(e=>[e.innerText.slice(0,100),e.querySelectorAll('.cm-editor').length]))

const done = new Promise(r=>cdp.once('Tracing.tracingComplete',r))
await cdp.send('Tracing.end');await done
const id=data.find(e=>e.name==='EventDispatch'&&e.args.data?.type==='click')
for(const e of data.filter(e=>e.tid===id.tid&&e.ts>=id.ts-1000&&e.dur>8000).sort((a,b)=>a.ts-b.ts).slice(0,55))console.log(Math.round((e.ts-id.ts)/1000),e.name,(e.dur/1000).toFixed(1),JSON.stringify(e.args).slice(0,80))
}
} finally {await app.close()}
