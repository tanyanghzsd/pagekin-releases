import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './offscreen.mjs'

// Exercise the packaged close handlers and store observers without a database.
const code=read('dist/assets/App-DTF5x-a2.js')
const part=(a,b)=>{
  const i=code.indexOf(a),j=code.indexOf(b,i+a.length)
  assert(i>=0&&j>i,a)
  return code.slice(i,j)
}
const store=initial=>{
  const listeners=new Set()
  let state=initial
  return {getState:()=>state,setState:update=>{
    const before=state
    state={...state,...update}
    for(const subscriber of listeners)subscriber(state,before)
  },subscribe:fn=>listeners.add(fn)}
}
const book={projectPath:'test',leaseId:'L1'}
const X=store({currentProject:book}),X8=store({}),Y3=store({})
const Q8=()=>X.getState().currentProject
const sample=n=>'私有正文'+n+'\r\n岸上的灯火。'
const record=n=>({id:n,chapterNumber:n,status:'draft',chapterTitle:'雾港',version:2,createdAt:'stamp'+n,content:sample(n)})
const file=n=>'draft/'+n
const tab=n=>({id:file(n),filePath:file(n),type:'chapter',chapterNumber:n,name:'第 '+n+' 章 · 雾港',draftId:n,
  content:sample(n),savedContent:sample(n),projectKey:book.projectPath,projectSessionLease:book.leaseId,
  draftStatus:'draft',notes:'私有批注',history:{secret:true}})
const chapters=Object.fromEntries(Array.from({length:80},(_,i)=>[i+1,[record(i+1)]]))
const v8=store({dataProjectSession:book,draftsByChapter:chapters})
const pkPlaces=new Map(),window=new EventTarget(),document=new EventTarget()
let ids,requests=[],response,errors=0,warnings=0,decline=false
const Y=store({tabs:[],activeTabId:null,closeTab:id=>{
  if(decline)return
  pkPlaces.delete(id)
  const tabs=Y.getState().tabs.filter(t=>t.id!==id)
  Y.setState({tabs,activeTabId:tabs.at(-1)?.id??null})
},openFile:entry=>{
  assert(!Y.getState().tabs.some(row=>row.id===entry.id))
  Y.setState({tabs:Y.getState().tabs.concat(entry),activeTabId:entry.id})
}})
const env={_:()=>make=>store(make()),Y,X,X8,Y3,v8,pkPlaces,Q8,window,document,AbortController,
  B:x=>x,Q:x=>x,$:s=>s===Q8(),N:(a,b)=>a===b,z:(a,b)=>a===b,P:store({text:zh=>zh}),
  u6:x=>file(x.id),C6:id=>id,Yb:(n,title)=>n+' '+title,XJ:{draft:1,reviewed:1,revised:1,finalized:1,archived:1,superseded:1},
  pkFlushBodies:()=>{},hS:id=>Y.getState().closeTab(id),bX:()=>{},vA:()=>false,
  Z:{warning:()=>warnings++,error:()=>errors++},H:{invokeWithProjectSession:async(session,action,draft,path)=>{
    assert.equal(session,book)
    assert.equal(action,'db:draft-get-full')
    assert.equal(path,book.projectPath)
    requests.push(draft)
    return response?response(draft):record(draft)
  }}
}
const api=vm.runInNewContext(
  part('function T8(e){','var E8=')+
  part('function pkChapterLink(','function pkReturnTab(')+
  'let ex=0;function tx(){return ex}'+
  part('const pkClosed=_()','function CX()')+
  ';({xX,SX,pkClosed,pkForgetClosed,pkReopenChapter,pkCanReopen,T8,next:()=>++ex})',env)
const list=()=>api.pkClosed.getState().items
const close=n=>api.xX(file(n)),reopen=(row=list()[0])=>api.pkReopenChapter(row)
const reset=rows=>{
  api.pkForgetClosed()
  pkPlaces.clear()
  Y.setState({tabs:rows,activeTabId:rows.at(-1)?.id??null})
  X8.setState({closingTabId:null})
}
const order=()=>Y.getState().tabs.map(t=>t.draftId)
const refs=()=>Array.from(list(),item=>item.draft)
const spot=entry=>{
  const text=entry.content.replaceAll('\r\n','\n')
  return {draft:entry.draftId,lease:'L1',anchor:5,head:2,line:1,offset:5,scroll:375,length:text.length,hash:api.T8(text),
    revision:88,content:entry.content,undo:'私有历史'}
}
env.pkCurrentSpot=spot
reset([tab(1),tab(2),tab(3)])
pkPlaces.set(file(1),spot(tab(1)))
close(1);close(3)
assert.deepEqual(refs(),[3,1])
assert(!/私有|岸上的灯火|history|notes|revision|content|undo|secret/iu.test(JSON.stringify(list())))
for(const entry of list()){
  assert.equal(entry.place.anchor,5)
  assert.equal(entry.place.scroll,375)
}
await reopen()
assert.equal(pkPlaces.get(file(3)).revision,0)
assert.equal(pkPlaces.get(file(3)).head,2)
assert.equal(Y.getState().tabs.at(-1).content,sample(3))
await reopen()
assert.deepEqual(order(),[1,2,3])
assert.equal(list().length,0)
reset([{...tab(1),pinned:true},{...tab(2),type:'config'},{...tab(3),draftId:4},
  {...tab(4),projectSessionLease:'L2'},{...tab(5),chapterNumber:7},{...tab(6),projectKey:'other'},tab(7),tab(8)])
for(let i=1;i<=6;i++)close(i)
Y.getState().closeTab(file(7))
decline=true;close(8);decline=false
assert.equal(list().length,0)
reset([{...tab(5),dirty:true,content:'私有未保存'}])
close(5)
assert.equal(list().length,0)
assert.equal(X8.getState().closingTabId,file(5))
api.SX()
assert.equal(list()[0].place,undefined)
await reopen()
assert.equal(Y.getState().tabs[0].content,sample(5))
assert.equal(pkPlaces.get(file(5)).head,0)
close(5)
response=n=>({...record(n),status:'finalized',content:sample(n).replace('岸','路')})
await reopen()
assert.equal(pkPlaces.get(file(5)).head,0)
assert.equal(Y.getState().tabs[0].draftStatus,'finalized')
assert.match(Y.getState().tabs[0].content,/路上/)
response=undefined
reset([tab(1),tab(2)])
close(2)
const first=list()[0]
response=()=>Promise.reject(new Error('transient'))
await reopen()
assert.equal(list()[0],first)
assert.equal(errors,1)
response=n=>({...record(n),status:'unknown'})
await reopen()
assert.equal(list()[0],first)
assert.equal(errors,2)
for(const invalid of [null,{id:3},{version:3},{createdAt:'reused'},{chapterNumber:8}]){
  reset([tab(1),tab(2),tab(3)])
  close(3);close(2)
  response=n=>invalid&&{...record(n),...invalid}
  await reopen()
  assert.deepEqual(order(),[1])
  assert.deepEqual(refs(),[3])
}
assert.equal(warnings,5)
for(const interrupt of ['input','switch','manual','clear','edit','book','lease','ticket','blur']){
  reset([tab(1),tab(2),tab(3)])
  close(3)
  const pending=list()[0]
  let resolve
  response=()=>new Promise(r=>{resolve=r})
  const request=reopen()
  if(interrupt==='input')window.dispatchEvent(new Event('beforeinput'))
  if(interrupt==='blur')window.dispatchEvent(new Event('blur'))
  if(interrupt==='switch')Y.setState({activeTabId:file(1)})
  if(interrupt==='manual')Y.getState().openFile({...tab(3),content:'新输入',dirty:true})
  if(interrupt==='clear')api.pkForgetClosed()
  if(interrupt==='edit')Y.setState({tabs:[tab(1),{...tab(2),contentRevision:1}]})
  if(interrupt==='ticket')api.next()
  if(interrupt==='book'||interrupt==='lease'){
    X.setState({currentProject:interrupt==='book'?{...book,projectPath:'other'}:{...book,leaseId:'L2'}})
    assert.equal(list().length,0)
    X.setState({currentProject:book})
    const count=requests.length
    await reopen(pending)
    assert.equal(requests.length,count)
  }
  resolve(record(3))
  await request
  if(interrupt==='manual'){
    assert.equal(list().length,0)
    assert.equal(Y.getState().tabs.at(-1).content,'新输入')
  }else assert.deepEqual(order(),[1,2],interrupt)
  assert(!pkPlaces.has(file(3)))
}
assert.equal(errors,2)
assert.equal(warnings,5)
response=undefined
let seed=2381
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
for(let i=0;i<180;i++){
  ids=Array.from({length:1+rand(72)},(_,i)=>i+1)
  reset(ids.map(tab))
  const remaining=ids.slice()
  const closed=[]
  for(let k=0,n=rand(ids.length)+1;k<n;k++){
    const [id]=remaining.splice(rand(remaining.length),1)
    close(id);closed.unshift(id)
    assert.deepEqual(refs(),closed.slice(0,20))
  }
  while(list().length)await reopen(list()[rand(list().length)])
  assert.deepEqual(order(),ids.filter(id=>!closed.slice(20).includes(id)))
}
assert.equal(errors,2)
assert.equal(warnings,5)
assert(code.includes('onCleared:()=>{pkForgetClosed();gK(t)}'))
assert(code.includes('clearTabs:()=>{pkForgetClosed(),'))
assert(code.includes('clearProjectTabs:n=>{pkForgetClosed(row=>N(row.project,n))'))
console.log('Reopen OK: 180 close/reopen sequences, 20-entry capacity, no text retained, read-only IPC, replaced versions, retry and 9 interruptions')
