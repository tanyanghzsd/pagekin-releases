import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './offscreen.mjs'

// Test the code in the packaged renderer with a fake live view. No IPC.
const app=read('dist/assets/App-DTF5x-a2.js')
const start=app.indexOf('function pkNoteHit('),end=app.indexOf('function PkNoteJump(',start)
assert(start>0&&end>start)
const session={projectPath:'book',leaseId:'L'}
const tab={id:'test',filePath:'draft',chapterNumber:5,draftId:55,projectSessionLease:'L',projectKey:'book'}
let state,view,busy=false
const {hit,filter,editor}=vm.runInNewContext(app.slice(start,end)+';({hit:pkNoteHit,filter:pkNoteFilter,editor:pkNoteEditor})',{
  Q8:()=>session,z:(a,b)=>a===b,N:(a,b)=>a===b,vA:()=>busy,Y:{getState:()=>state},pkLiveEditor:()=>view
})
let seed=3492
const pick=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n}
const alphabet=[' ','𠮷','\n','甲','乙','。','灯','🧭','，','舟','甲']
let checked=0
for(let i=0;i<1500;i++){
  const parts=Array.from({length:pick(56)+2},()=>alphabet[pick(alphabet.length)])
  const s=pick(parts.length),q=parts.slice(s,s+pick(9)+1).join('')
  const source=parts.join('').repeat(1+pick(3))
  const quote=q.replace(/\n/g,['\n','\r\n','\r'][pick(3)])
  const indices=[]
  if(q.trim())for(let offset=0;offset<source.length;offset++)if(source.startsWith(q,offset))indices.push(offset)
  for(const step of [-1,0,1,indices.length-1,indices.length]){
    const x=hit(source,quote,step)
    if(!indices.length){assert.equal(x,null);continue}
    const n=(step+indices.length)%indices.length
    assert.equal(x.index,n)
    assert.equal(x.from,indices[n])
    assert.equal(x.to,x.from+q.length)
    assert.equal(x.count,indices.length)
    assert.equal(source.slice(x.from,x.to),q)
    checked++
  }
}
for(const q of [null,'','\r\n','甲 ','甲,乙','\uD842','\uDFB7','Ａ'])assert.equal(hit('甲，乙𠮷A',q),null)
assert.equal(hit('哈哈哈哈','哈哈',-1).from,2)
assert.equal(hit('灯'.repeat(60000),'灯',59999).to,60000)
const records=Object.freeze(Array.from({length:1001},(_,n)=>Object.freeze({id:String(n),category:n%7?'时序':'线索',
  quote:'AB  码头'+n,origin:n%11?'ai':'author',description:n%9?'天气':'涨潮',
  decision:['apply','ignore','waive'][n%3],severity:['unknown','pass','warning','error'][n%4]})))
for(const scope of ['all','unknown','error','warning','chosen','off','author']){
  for(const term of ['','Ａｂ　码头','涨潮','线索','无此句']){
    const result=filter(records,term,scope)
    const expected=records.filter((row,i)=>i%4!==1&&
      ({all:true,unknown:i%4===0,error:i%4===3,warning:i%4===2,chosen:i%3===0,off:i%3!==0,author:i%11===0})[scope]&&
      (!term||term.startsWith('Ａ')||term==='涨潮'&&i%9===0||term==='线索'&&i%7===0))
    assert.equal(result.held,null)
    assert.deepEqual(Array.from(result.rows),expected)
    assert(result.rows.every((x,i)=>x===expected[i]))
  }
}
assert.equal(filter(records,'无此句','error','0').held,'0')
assert.equal(filter(records,'无此句','error','1').rows.length,0)
const owner={tab,session,draftId:55}
state={tabs:[tab],activeTabId:tab.id}
view={contentDOM:{isConnected:true}}
assert.equal(editor(owner),view)
for(const bad of [{blocked:true},{session:null},{session:{...session}},{draftId:9}])assert.equal(editor({...owner,...bad}),null)
for(const key of Object.keys(tab)){
  state.tabs=[{...tab,[key]:'changed'}]
  assert.equal(editor(owner),null)
}
state.tabs=[tab]
state.activeTabId='other'
assert.equal(editor(owner),null)
state.activeTabId=tab.id
busy=true
assert.equal(editor(owner),null)
busy=false
for(const invalid of [{composing:true},{destroyed:true},{contentDOM:{isConnected:false}},null]){
  view=invalid&&{contentDOM:{isConnected:true},...invalid}
  assert.equal(editor(owner),null)
}
console.log('Review notes OK:',checked,'exact selections, 35 scope/query combinations, only the live editor in the same draft and session')

// Only an open tab with the same exact review, draft, cycle and project
// lease may reuse the in-memory form. Plain navigation has a size bound.
const a=app.indexOf('const pkNoteTabs=new Map();'),b=app.indexOf('function usePkNoteDraft(',a)
assert(a>0&&b>a)
let book=session
const notes=vm.runInNewContext(app.slice(a,b)+';({key:pkNoteKey,recall:pkNoteRecall,save:pkKeepNoteForm,prune:pkNotePrune,rows:pkNoteTabs})',
  {Q8:()=>book,z:(a,b)=>a===b,N:(a,b)=>a===b,Oie:raw=>raw==='retired'})
const cycle={cycleId:'same',findings:[{status:'unknown'}]}
const key=notes.key(tab,7,'review',cycle)
const patch={items:records,guidance:'未确认'}
notes.save(key,{current:{term:'测试'}},patch)
assert.equal(notes.recall(notes.key(tab,7,'review',cycle)).patch,patch)
for(const other of [
  notes.key(tab,7,'retired',null),notes.key(tab,7,'review',{restoredHistory:true}),
  notes.key(tab,7,'review',null),notes.key(tab,8,'review',cycle),notes.key(tab,7,'changed',cycle),
  notes.key(tab,7,'review',{...cycle,findings:[{status:'resolved'}]}),
  ...Object.keys(tab).map(k=>notes.key({...tab,[k]:'new'},7,'review',cycle))
])assert.equal(notes.recall(other),null)
book={...session,leaseId:'new'}
assert.equal(notes.recall(notes.key({...tab,projectSessionLease:'new'},7,'review',cycle)),null)
book=session
for(let i=0;i<400;i++)notes.save(notes.key({...tab,id:i},7,'report',null),{current:null},null)
assert.equal(notes.rows.size,13)
assert.equal(notes.recall(key).patch,patch)
notes.prune([tab])
assert.equal(notes.rows.size,1)
notes.prune([{...tab,draftId:56}])
assert.equal(notes.rows.size,0)
notes.save(key,{current:null},patch)
notes.prune([])
assert.equal(notes.recall(key),null)
console.log('Review memory OK: report identity, stale cycle, history, tab close, session change and 400 navigation-only tabs')

// Saved data must not be able to modify the identity or status of a finding.
const begin=app.indexOf('function pkStashValid('),finish=app.indexOf('function pkChecklistActive(',begin)
assert(begin>0&&finish>begin)
const {encode,rebuild,preview}=vm.runInNewContext(app.slice(begin,finish)+
  ';({encode:pkChecklistValues,rebuild:pkChecklistRebuild,preview:pkChecklistText})')
const first={id:'ai-1',severity:'warning',description:'证据',decision:'apply',category:'线索',origin:'ai',
  findingId:'F1',reviewItemIndex:0,stableFactKey:'K1',sourceChapter:3,goalId:'G1',findingStatus:'open'}
const base=[first,{...first,id:'ai-2',severity:'pass',decision:'ignore',reviewItemIndex:1},
  {...first,id:'author-3',origin:'author',reviewItemIndex:2}]
const inputs=[{...first,description:'谁把信藏起来了？',decision:'waive'},base[1],
  {...first,id:'author-400-1',origin:'author',category:'',description:'',quote:'\r\n𠮷'}]
const notesData=encode(inputs,'保留空行\n\n')
assert.equal(notesData.items.length,2)
assert.deepEqual(Object.keys(notesData.items[0]).sort(),['category','decision','description','id','quote','severity'])
const built=rebuild(base,notesData)
assert.equal(built.length,3)
assert.equal(built[1],base[1])
assert.equal(built[2].origin,'author')
assert.equal(built[2].findingId,undefined)
assert.equal(built[0].description,inputs[0].description)
assert.deepEqual(encode(built,notesData.guidance),notesData)
for(const k of ['findingId','origin','sourceChapter','reviewItemIndex','goalId','stableFactKey','findingStatus']){
  assert.equal(built[0][k],first[k])
  const bad=structuredClone(notesData)
  bad.items[0][k]='forged'
  assert.equal(rebuild(base,bad),null)
}
for(const change of [{findingStatus:'resolved'},{findingId:null}])
  assert.equal(rebuild([{...first,...change}],notesData),null)
for(const change of [{id:'ai-2'},{id:'ai-44'},{id:'author-9'},{id:'ai-1'},{severity:'pass'},{decision:'waive'}]){
  const bad=structuredClone(notesData)
  Object.assign(bad.items[1],change)
  assert.equal(rebuild(base,bad),null)
}
assert.equal(rebuild(base,{guidance:'',items:[]}),null)
assert.match(preview(notesData,(zh,en)=>en),/Waived.*线索[\s\S]+\(empty\)[\s\S]+𠮷/)
const large=Array.from({length:10005},(_,n)=>({...first,id:'ai-'+(n+1),reviewItemIndex:n}))
assert.equal(rebuild(large,encode(large,'')).length,large.length)
console.log('Checklist restore OK: 10005 rows, immutable metadata, passing checks, removed author, waiver rules, empty and Unicode input')

// Compare packaged review history to a plain linear list with a movable
// cursor. A save never advances the cursor and an undo never writes.
{
  const i=app.indexOf('function pkNewReviewHistory('),j=app.indexOf('Y.subscribe((next,prev)=>{if(next.tabs',i)
  assert(i>0&&j>i)
  let active=true,clock=0
  const actions=vm.runInNewContext(app.slice(i,j)+';({make:pkNewReviewHistory,controls:pkReviewControls,keys:pkReviewHistoryKey,step:pkReviewRecord,replay:pkReviewReplay})',
    {performance:{now:()=>clock},pkNoteFilter:filter,pkChecklistActive:()=>active,gA:event=>event.isComposing})
  const eq=vm.runInNewContext(app.slice(begin,finish)+';pkChecklistEqual')
  assert(eq(built,notesData.guidance,notesData))
  assert(!eq(built,notesData.guidance+' ',notesData))
  assert(!eq(built.slice(0,2),notesData.guidance,notesData))
  assert(!eq(built.concat(built[0]),notesData.guidance,notesData))
  for(const field of Object.keys(notesData.items[0])){
    const edit=structuredClone(notesData)
    edit.items[0][field]+=' '
    assert(!eq(built,notesData.guidance,edit))
  }
  const track=actions.make()
  const buffer={key,place:{current:null},track,revision:{current:0},touch(){this.revision.current++}}
  const blank={items:base,guidance:'',editing:false,place:null}
  let form=blank
  function controls(blocked=false){
    return actions.controls(buffer,form.items,form.guidance,form.editing,blocked,
      (items,guidance,editing,place)=>{form={items,guidance,editing,place}},zh=>zh)
  }
  controls().removeItem(first.id)
  controls().updateItem('ai-2',{description:'不得修改通过项'})
  assert.equal(track.past.length,0)
  for(const value of ['甲','甲乙','甲乙丙']){
    clock+=40
    controls().updateItem(first.id,{description:value})
  }
  assert.equal(track.past.length,1)
  assert.equal(form.items[0].description,'甲乙丙')
  controls().history.boundary()
  controls().updateItem(first.id,{description:'甲乙丙丁'})
  controls().updateItem(first.id,{category:'手写'})
  clock+=1201
  controls().updateItem(first.id,{category:'场景'})
  assert.equal(track.past.length,4)
  assert.equal(controls(true).history.move(false),false)
  active=false
  assert.equal(controls().history.move(false),false)
  active=true
  for(let n=0;n<4;n++)assert.equal(controls().history.move(false),true)
  assert.equal(form.items,base)
  assert.equal(form.editing,false)
  assert.equal(track.token,0)
  const prev=buffer.revision.current
  controls().removeItem('author-3')
  assert.equal(form.items.length,2)
  assert.equal(controls().history.move(true),false)
  assert.equal(controls().history.move(false),true)
  assert.equal(form.items[2],base[2])
  assert(buffer.revision.current>prev)
  controls().updateItem(first.id,{severity:'unknown',decision:'ignore'})
  controls().history.move(false)
  assert.equal(form.items[0],first)
  const rows=large.map(x=>({...x}))
  buffer.place.current={term:'查无此词',scope:'author',page:0,edits:new Set()}
  controls().restore(rows,'新指导')
  controls().updateItem('ai-10005',{description:'最后一处'})
  controls().history.move(false)
  assert.equal(form.items[10004].description,'证据')
  assert.equal(form.place.held,'ai-10005')
  assert.equal(form.place.page,0)
  buffer.place.current={scope:'all',term:'',edits:new Set()}
  controls().updateItem('ai-10005',{description:'末项'})
  controls().history.move(false)
  assert.equal(form.place.page,1000)
  assert(form.place.edits.has('ai-10005'))
  const tape=actions.make(),states=[blank]
  let at=0,token=0,steps=0
  for(let turn=0;turn<12000;turn++){
    const n=pick(10)
    if(n<4){
      const redo=n===0
      const result=actions.replay(tape,redo,states[at])
      const can=redo?at+1<states.length:at>0
      assert.equal(!!result,can)
      if(can){
        at+=redo?1:-1
        assert.equal(states[at],result.data)
        assert.equal(tape.token,states[at].id??0)
        steps++
      }
    }else{
      actions.step(tape,'decision','ai-1',states[at],++token,turn)
      states.length=at+1
      states.push({...blank,id:token})
      if(states.length>41)states.shift()
      at=states.length-1
    }
    assert.equal(tape.past.length,at)
    assert.equal(tape.future.length,states.length-at-1)
  }
  const heavy=actions.make()
  const big={...blank,guidance:'字'.repeat(750000)}
  for(let n=1;n<=100;n++)actions.step(heavy,'decision','ai-1',big,n,n)
  assert.equal(heavy.past.length,2)
  actions.step(heavy,'restore',null,{...blank,guidance:'字'.repeat(2100000)},101,102)
  assert.equal(heavy.past.length,1)
  let moves=0
  const hotkeys={move:()=>{moves++;return false}}
  for(const [key,shiftKey,text,isComposing,repeat,expected] of [
    ['z',false,false,false,false,1],['y',false,false,false,false,1],['Z',true,false,false,false,1],
    ['z',false,false,false,true,0],['z',false,true,false,false,0],['y',false,false,true,false,0],
    ['z',false,true,true,false,0],['p',false,false,false,false,0]
  ]){
    const n=moves
    actions.keys({key,shiftKey,ctrlKey:true,repeat,target:{closest:()=>text},nativeEvent:{isComposing},preventDefault(){},stopPropagation(){}},hotkeys)
    assert.equal(moves-n,expected)
  }
  console.log('Review history OK: 12000 turns,',steps,'undo/redo moves, branch, typing groups, saved values, disabled and stale actions, metadata, 10005 rows and bounded lifetime')
}
