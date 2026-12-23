import {read} from './offscreen.mjs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const app=read('dist/assets/App-DTF5x-a2.js')
const start=app.indexOf('function pkSearchTyping('),end=app.indexOf('function EO(e)',start)
assert(start>0&&end>start)
const {pkFindKey,pkFindComposition}=vm.runInNewContext(app.slice(start,end)+';({pkFindKey,pkFindComposition})',{AbortController})
const handlers=new Map(),dom={isConnected:true,addEventListener(type,fn,{signal}){
  handlers.set(type,fn)
  signal.addEventListener('abort',()=>handlers.delete(type))
}}
let commits=0,blocked=0,prevented=0
const page={searchField:{},replaceField:{},view:{},dom,commit:()=>commits++}
const detach=pkFindComposition(page)
const send=(what,target,extra={})=>handlers.get(what)({target,...extra})
const key=(target,extra={})=>pkFindKey(page,{key:'Enter',keyCode:13,target,
  stopPropagation:()=>blocked++,preventDefault:()=>prevented++,...extra})
for(const item of [page.searchField,page.replaceField]){
  const before=commits
  send('compositionstart',item)
  send('input',item)
  send('compositionend',{})
  assert(key(item))
  assert(key(item,{key:'Escape',keyCode:27}))
  assert.equal(commits,before)
  send('compositionend',item)
  assert.equal(commits,before+1)
  send('input',item,{isComposing:true})
  assert(key(item,{isComposing:true}))
  assert(key(item,{keyCode:229}))
  assert.equal(commits,before+1)
  send('compositionstart',item)
  send('focusout',item)
  assert(!key(item))
  assert.equal(commits,before+3)
  send('input',item)
  assert.equal(commits,before+4)
}
assert.equal(blocked,8)
assert.equal(prevented,0)
for(const target of [page.replaceField,{matches:()=>true}])assert(key(target,{repeat:true}))
assert.equal(prevented,2)
assert(!key(page.searchField,{repeat:true,shiftKey:true}))
assert(!key(page.replaceField,{key:'ArrowRight',keyCode:39}))
assert.equal(commits,9)
send('compositionstart',page.replaceField)
page.view.destroyed=true
send('compositionend',page.replaceField)
send('input',page.searchField)
page.view.destroyed=false
dom.isConnected=false
send('input',page.searchField)
assert.equal(commits,9)
detach()
assert.equal(handlers.size,0)
assert.equal(page.pkComposing,null)
console.log('Local find key guards OK: composition, paste, blur, held replace, search navigation and detached panel')
