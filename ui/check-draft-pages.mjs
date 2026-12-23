// Generate independent edits around unique lines, retaining their expected
// positions before running the real packaged comparison and restore logic.
import vm from 'node:vm'
import {read} from './offscreen.mjs'
import assert from 'node:assert/strict'
const app=read('dist/assets/App-DTF5x-a2.js')
const start=app.indexOf('function pkReadLines(source)')
const end=app.indexOf('function Mie({sheetSlot:e,tab:t',start)
assert(start>0&&end>start)
const api=vm.runInNewContext(app.slice(start,end)+';({pkDraftGroups,pkDraftChanges,pkTextParts,pkRestoreSpec})',{})
const {pkDraftGroups:group,pkDraftChanges:diff,pkTextParts:parts,pkRestoreSpec:restore}=api
let seed=294710
const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
const phrase=()=>['\u200b','🌊🌙','𠮷','灯塔🗼','\u3000','“船呢？”','回声','👩🏻‍💻','☔️','e\u0301','✍🏽','⚓','—','。','\t'][random(15)]
let n=0,pages=0,recovered=0
const counts={add:0,remove:0,change:0}
const sample=(length,large=false)=>{
  const saved=[],editor=[],truth=[]
  for(let j=0;j<length;j++){
    const left='原文'+j+phrase(),right='修改'+j+phrase()
    const i=saved.length,k=editor.length
    const kind=['add','remove','change'][random(3)]
    if(kind!=='add')saved.push(left)
    if(kind!=='remove')editor.push(right)
    truth.push({kind,i,j:k,x:saved.length,y:editor.length,before:kind==='add'?'':left,after:kind==='remove'?'':right})
    if(j+1<length||random(2)===0){
      const same='第'+j+'封信'+phrase()+phrase()
      saved.push(same);editor.push(same)
    }
  }
  const start=performance.now(),a=saved.join('\n'),b=editor.join('\n')
  const changes=diff(a,b),groups=group(changes)
  const elapsed=performance.now()-start
  assert.equal(changes.length,truth.length)
  for(const [idx,row] of changes.entries()){
    const want=truth[idx]
    for(const k in want)assert.equal(row[k],want[k],k)
    assert.equal(b.slice(row.from,row.to),row.after)
    if(!large) counts[row.kind]++
  }
  assert.equal(groups.get('all'),changes)
  for(const kind of ['add','remove','change'])
    assert.equal(groups.has(kind),truth.some(x=>x.kind===kind))
  for(const [k,rows] of groups){
    const expected=k==='all'?truth:truth.filter(x=>x.kind===k)
    assert.equal(rows.length,expected.length)
    for(let i=0;i<rows.length;i+=24){
      if(!large)pages++
      for(const [offset,x] of rows.slice(i,i+24).entries()){
        const want=expected[i+offset]
        assert.equal(x.i,want.i)
        assert.equal(x.j,want.j)
        const pair=parts(x.before,x.after)
        assert.equal(pair.prefix+pair.before+pair.suffix,x.before)
        assert.equal(pair.prefix+pair.after+pair.suffix,x.after)
        if(k==='all'||(large&&offset>0))continue
        const {changes:spec,selection}=restore(b,x)
        const draft=b.slice(0,spec.from)+spec.insert+b.slice(spec.to)
        const compare=editor.slice()
        compare.splice(want.j,want.y-want.j,...saved.slice(want.i,want.x))
        assert.equal(draft,compare.join('\n'))
        assert.equal(draft.slice(selection.anchor,selection.head),want.before)
        if(!large)recovered++
      }
    }
  }
  if(!large)n++
  else console.log('Large local diff and grouping: '+truth.length+' differences, '+Math.ceil(truth.length/24)+' unfiltered pages, '+elapsed.toFixed(1)+' ms, JS only')
}
for(let i=0;i<800;i++)sample(4+random(100))
assert.equal(recovered,counts.add+counts.remove+counts.change)
console.log('Synthetic drafts',n,'categories',JSON.stringify(counts),'pages',pages,'restored independently',recovered)
sample(12000,true)
