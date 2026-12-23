import vm from 'node:vm'
import assert from 'node:assert/strict'
import {read} from './offscreen.mjs'

// Replayable, synthetic tab groups. Only load the helper functions from the
// selected ASAR. No renderer, app session, or real project is needed.
const src=read('dist/assets/App-DTF5x-a2.js')
let seed=225199
const rand=top=>{seed=(seed*1664525+1013904223)>>>0;return Math.floor(seed/4294967296*top)}
const book={projectPath:'test',leaseId:'epoch'},events=[]
let session=book,state
const env={Q8:()=>session,z:(a,b)=>a===b,N:(a,b)=>a===b,$:s=>s===session,pkFlushBodies:()=>{},Y:{getState:()=>state},pkWritingBodies:new Map(),pkPendingBodies:new Map(),document:{querySelectorAll:()=>[]},hS:id=>state.closeTab(id,true),bX:()=>{}}
env.pkUserClose=(id,discard,active)=>{
  assert.equal(active,state.activeTabId)
  if(discard){assert.equal(discard,book);env.hS(id,discard)}
  else state.closeTab(id)
}
const start=src.indexOf('function pkGroupRows('),end=src.indexOf('function PkCloseGroup(')
assert(start>0&&end>start)
const logic=src.slice(start,end)
const api=vm.runInNewContext(logic+';({start:pkRequestGroup,snap:pkGroupSnapshot,finish:pkFinishGroup})',env)
const counts=[0,0,0,0,0,0,0]
for(let n=0;n<3500;n++){
  const all=Array.from({length:2+rand(75)},(_,id)=>({
    id,projectKey:'test',projectSessionLease:'epoch',filePath:'f'+id,type:'chapter',draftId:id,
    chapterNumber:id+1,draftStatus:'draft',pinned:rand(8)===0,dirty:rand(3)===0,
    content:'测试'+id,savedContent:'测试'+id
  }))
  for(const row of all)if(row.dirty)row.content+='修改'
  const pick=all.filter(x=>rand(3)),target=pick.filter(x=>!x.pinned),names=target.map(x=>x.id)
  const dirty=target.filter(row=>row.dirty)
  events.length=0;session=book
  state={tabs:all,draftLedgers:{},activeTabId:rand(all.length),closeTab:(id,discard=false)=>{
    events.push([id,discard])
    state.tabs=state.tabs.filter(t=>t.id!==id)
  }}
  const req=api.start(pick.concat(pick).map(x=>x.id))
  if(!dirty.length){
    assert.equal(req,null);assert.deepEqual(events,names.map(id=>[id,false]))
    counts[0]++
  }else{
    assert(req);assert.equal(events.length,0)
    const snap=api.snap(req),mode=1+rand(6)
    const victim=dirty[rand(dirty.length)]
    const edit=(row,patch)=>{state.tabs=state.tabs.map(t=>t===row?{...t,...patch}:t)}
    if(mode===1)edit(victim,{content:'补写'})
    if(mode===2)session={...book}
    if(mode===3)edit(victim,{pinned:true})
    if(mode===4)edit(victim,{draftId:779})
    if(mode===5)state.tabs=state.tabs.map(row=>names.includes(row.id)?{...row,dirty:false,savedContent:row.content}:row)
    assert.equal(api.finish(req,mode===5?null:snap),mode>=5)
    if(mode<5)assert.equal(events.length,0)
    else assert.deepEqual(events,target.map(row=>[row.id,mode===6&&row.dirty]))
    counts[mode]++
  }
  const handled=new Set(events.map(x=>x[0]))
  assert.deepEqual(state.tabs.map(x=>x.id),all.filter(t=>!handled.has(t.id)).map(t=>t.id))
  for(const row of all)if(!names.includes(row.id))assert(state.tabs.includes(row))
}
console.log('Verified 3500 group operations, clean/edit/session/pinned/changed ID/saved/discard counts',counts)

// Compare the visible tab menu with the actual non-pinned close scope.
// A result row must not contain manuscript text, editor objects or draft history.
const helpers=(a,b)=>{
  const first=src.indexOf(a),last=src.indexOf(b,first)
  assert(first>=0&&last>first,a)
  return src.slice(first,last)
}
const menu=vm.runInNewContext(
  helpers('function pkChapterNumber(','function poDifferences(')+
  'var '+helpers('cA=e=>e.normalize("NFKC")','function pkSearchIndex(')+
  helpers('function pkTabChoices(','function pkOpenTab(')+
  ';({pkTabChoices,pkTabFilter,pkTabCycle,pkTabSame,pkTabGroups,pkSelectTabId})',
  {...env,ex:0,DA:row=>row.name})
let chosen=0,results=0
for(let n=0;n<950;n++){
  const count=n<4?[0,1,80,81][n]:rand(260)
  const tabs=Array.from({length:count},(_,i)=>({
    id:'ch'+i,chapterNumber:i+1,draftId:10000+i,filePath:'draft'+i,type:'chapter',projectKey:'test',projectSessionLease:'epoch',
    dirty:rand(4)===0,pinned:rand(6)===0,name:'第 '+(i+1)+' 章 · '+(i%3?'旧城 来信':'航道ＡＢＣ'),content:'private',savedContent:'secret'
  }))
  const focusAt=rand(count),active=tabs[focusAt]?.id
  const rows=menu.pkTabChoices(tabs,active,zh=>zh)
  assert(!/private|secret|savedContent/.test(JSON.stringify(rows)))
  const labels=list=>Array.from(list,item=>item.id)
  const assertRows=(a,b)=>{assert.deepEqual(labels(a),labels(b));results+=b.length}
  assertRows(menu.pkTabFilter(rows,'',false),tabs)
  assertRows(menu.pkTabFilter(rows,'',true),tabs.filter(row=>row.dirty))
  assertRows(menu.pkTabFilter(rows,'旧 城 来信',true),tabs.filter((row,i)=>row.dirty&&i%3))
  assertRows(menu.pkTabFilter(rows,'航 道 a b C',false),tabs.filter((row,i)=>i%3===0))
  assertRows(menu.pkTabFilter(rows,'第三十三章',false),tabs.slice(32,33))
  const numeric=menu.pkTabFilter(rows,'２３',false)
  if(count>=23)assert.equal(numeric[0].chapter,23)
  const groups=menu.pkTabGroups(rows,active)
  assertRows(groups.current,tabs.filter((row,i)=>!row.pinned&&i===focusAt))
  assertRows(groups.all,tabs.filter(row=>!row.pinned))
  assertRows(groups.right,tabs.filter((row,i)=>!row.pinned&&i>focusAt))
  assertRows(groups.others,tabs.filter((row,i)=>!row.pinned&&i!==focusAt))
  for(const backward of [true,false]){
    const next=menu.pkTabCycle(tabs,active,backward)
    assert.equal(next,count>1?tabs[(focusAt+(backward?-1:1)+count)%count]:null)
    if(next)assert.equal(menu.pkTabCycle(tabs,next.id,!backward),tabs[focusAt])
  }
  assert.equal(menu.pkTabCycle(tabs,'gone',false),null)
  if(!count)continue
  const item=rows[focusAt],row=tabs[focusAt]
  assert(menu.pkTabSame(item,row,book))
  for(const key of ['id','type','draftId','filePath','chapterNumber','projectKey','projectSessionLease','pinned'])
    assert(!menu.pkTabSame(item,{...row,[key]:key==='pinned'?!row.pinned:'changed'},book),key)
  assert(!menu.pkTabSame(item,row,{...book,leaseId:'new'}))
  assert(!menu.pkTabSame(item,row,{...book,projectPath:'other'}))
  state={tabs,activeTabId:active,setActiveTab:id=>{chosen++;state.activeTabId=id}}
  assert.equal(menu.pkSelectTabId('gone'),undefined)
  assert.equal(menu.pkSelectTabId(active),chosen)
}
console.log('Open tabs OK: 950 lists, matched and scoped rows',results,'selection tickets',chosen)
