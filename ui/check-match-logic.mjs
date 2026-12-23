import {read} from './offscreen.mjs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

// Exercise the shipped implementations. A deterministic clock forces both
// a short time slice and a full chunk without relying on machine speed.
const app=read('dist/assets/App-DTF5x-a2.js')
const start=app.indexOf('function pkMatchStep('),end=app.indexOf('function pkMatchExit(',start)
assert(start>0&&end>start)
const doc={sliceString:(a,b)=>'潮'.repeat(b-a)}
const session={leaseId:73,projectPath:'project'}
const tab={type:'chapter',id:47,draftId:18,filePath:'draft.md',projectKey:'project',projectSessionLease:73,chapterNumber:6}
const ui={},state={activeTabId:47,tabs:[tab]},settings={},view={dom:{isConnected:true}}
let active=session
const {pkMatchStep:step,pkMatchIndex:index,pkMatchReuse:reuse,pkMatchChoices:choices,pkMatchLabel:label,pkMatchCurrent:live}=vm.runInNewContext(
  app.slice(start,end)+';({pkMatchStep,pkMatchIndex,pkMatchReuse,pkMatchChoices,pkMatchLabel,pkMatchCurrent})',
  {performance:{now:()=>1},Q8:()=>active,z:(a,b)=>a===b,N:(a,b)=>a===b,vA:()=>false,
    Y:{getState:()=>state},X8:{getState:()=>ui},Y3:{getState:()=>settings}})
const current=()=>live(view,47,session,18,'draft.md')
assert(current())
for(const [obj,patch] of [[tab,{draftId:21}],[tab,{filePath:'other.md'}],[tab,{projectKey:'other'}],
    [tab,{projectSessionLease:99}],[state,{activeTabId:48}],[ui,{palette:true}],[ui,{pkFind:true}],
    [settings,{settingsOpen:true}],[ui,{writeRequest:{chapterNumber:6}}],[view,{composing:true}],
    [view,{destroyed:true}],[view.dom,{isConnected:false}]]){
  const saved={...obj}
  Object.assign(obj,patch)
  assert(!current(),JSON.stringify(patch))
  for(const k of Object.keys(patch))delete obj[k]
  Object.assign(obj,saved)
  assert(current())
}
active=null
assert(!current())
const spec={search:'潮',caseSensitive:false,wholeWord:false,regexp:false,literal:false,replace:'潮汐'}
const scan={doc,spec,done:true}
assert(reuse(scan,doc,{...spec,replace:'水'}))
assert(!reuse({...scan,done:false},doc,spec))
assert(!reuse(scan,{...doc},spec))
for(const key of ['caseSensitive','wholeWord','regexp','literal','test','search'])
  assert(!reuse(scan,doc,{...spec,[key]:true}))
assert.equal(label('🌕月亮',1),'…')
assert.equal(label('山🌕月',3),'山🌕…')
assert.equal(label('山\r\n雨\t风\n'),'山↵雨⇥风↵')
assert.equal(label(''),'')

let seed=0x673382
const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n)
let tested=0,steps=0
const query={getReplacement:hit=>hit.match[0]}
for(const size of [0,1,31,32,33,799,800,801,1000,1001,2503,20001,...Array.from({length:90},()=>random(400))]){
  let from=0
  const hits=Array.from({length:size},()=>{
    const to=from+random(4)
    const hit={from,to,precise:random(7)!==0,match:[random(3)?'涨潮':doc.sliceString(from,to)]}
    from=to+1+random(5)
    return hit
  })
  for(const replace of [false,true]){
    const rows=[]
    let offset=0
    const cursor={next(){this.done=offset>=hits.length;this.value=this.done?undefined:hits[offset++];return this}}
    for(;;){
      const start=offset,short=steps++%2
      const done=step(cursor,rows,short?0:2,replace?query:null,doc)
      assert(offset-start<=(short?32:800))
      if(done)break
      assert(offset>start)
    }
    assert.equal(offset,size)
    const expected=replace?hits.filter(h=>h.precise&&query.getReplacement(h)!==doc.sliceString(h.from,h.to))
      .map(({from,to,match})=>({from,to,insert:match[0]})):hits.map(({from,to,precise})=>({from,to,precise}))
    assert.deepEqual(JSON.parse(JSON.stringify(rows)),expected)
    for(const [i,row] of expected.entries()){
      assert.equal(index(rows,row),i)
      assert.equal(index(rows,{from:row.from,to:row.to+1}),-1)
      tested++
    }
    assert.equal(index(rows,{from,to:from}),-1)
  }
}
console.log('Chapter match logic OK:',tested,'positions,',steps,'slices, cache keys, Unicode, precision, identical replacements and stale sessions')

// Compare the packaged replacement formatter with native string replacement
// for the numeric capture, literal dollar and whole-match forms it supports.
const regexClass=app.indexOf('dO=class extends tO{')
const formatter=app.indexOf('getReplacement(e){',regexClass)
const boundary=app.indexOf('matchAll(e,t)',formatter)
assert(regexClass>0&&formatter>regexClass&&boundary>formatter)
const format=vm.runInNewContext('({'+app.slice(formatter,boundary)+'}).getReplacement')
let formats=0
for(const [pattern,lines] of [[/^沈(小)?渡$/,['沈渡','沈小渡']],[/^(春)|(秋)$/,['春','秋']],
    [/^(甲)?(乙)?(丙)?$/,['甲','甲丙','乙','丙','甲乙丙']],[/^(🌕)?(旧港)$/,['旧港','🌕旧港']]]){
  for(const text of lines)for(const replace of ['林$1舟','$1','$2','$3','$$1','$&','$1/$2/$3','$2$1','$12','$1$$$2','undefined$1']){
    const match=text.match(pattern)
    assert(match&&match[0]===text)
    const actual=format.call({spec:{replace,unquote:s=>s}},{match})
    assert.equal(actual,text.replace(pattern,replace),text+' '+replace)
    formats++
  }
}
let operations=0
for(const length of [1,2,3,15,47,101,2503]){
  const rows=Array.from({length},(_,i)=>({from:i*3,to:i*3+2,insert:i%3?'沈砚':''}))
  const pick=choices(rows),expected=rows.map(()=>true)
  pick.set(-1,false);pick.set(rows.length,false)
  assert.deepEqual(pick.changes(),rows)
  for(let round=0;round<1400;round++){
    const i=random(length)
    if(round%23===0){
      const value=round%46!==0
      pick.all(value)
      expected.fill(value)
    }else{
      const value=!expected[i]
      pick.set(i,value);pick.set(i,value)
      expected[i]=value
    }
    assert.equal(pick.checked(i),expected[i])
    const edits=rows.filter((row,n)=>expected[n])
    assert.equal(pick.count(),edits.length)
    assert.equal(pick.removals(),edits.filter(row=>!row.insert).length)
    let next=expected.indexOf(false,i+1)
    if(next<0)next=expected.indexOf(false)
    assert.equal(pick.nextSkipped(i),next)
    if(length<100||round%25===0)assert.deepEqual(pick.changes(),edits)
    operations++
  }
}
console.log('Chosen replacements OK:',operations,'choices, order, deletion totals and skipped cycles,',formats,'regex replacements')
