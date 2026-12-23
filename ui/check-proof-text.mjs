// Standalone deterministic stress check against the packaged renderer.
// Exercise mixed-width excerpt boundaries without booting Electron.
import vm from "node:vm"
import assert from "node:assert/strict"
import {read} from './offscreen.mjs'
const app=read('dist/assets/App-DTF5x-a2.js')
const part=(begin,end)=>{
  const a=app.indexOf(begin),b=app.indexOf(end,a+1)
  assert(a>0&&b>a,begin)
  return app.slice(a,b)
}
const {scan,hits,excerpt,summary,groups,show,change,eligible,locate,step}=vm.runInNewContext(
  part('function uP(e){return e===','function hP(e,')+
  part('function pkReadLines(source)','function Mie({sheetSlot:e,tab:t')+
  ';({scan:pkInspectProse,hits:pkWordHits,excerpt:pkProofExcerpt,summary:pkBeforeFinal,groups:pkProofGroups,'+
  'show:pkHiddenSnippet,change:pkHiddenChanges,eligible:pkCanPickHidden,locate:pkProofPageRows,step:pkProofStep})')
let seed=1123
const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n)
const alpha=Array.from('江海🦜云İξ月这𠮷雪𠮷🐧aБ赤风家🍂')
const random=n=>Array.from({length:n},()=>alpha[rand(alpha.length)]).join('')
const rules=[{enabled:true,kind:'forbidden_words',content:'雨🎋海',severity:'block',stages:[]}]
const left=s=>(Array.from(s).length>24?'…':'')+Array.from(s).slice(-24).join('')
const right=s=>Array.from(s).slice(0,32).join('')+(Array.from(s).length>32?'…':'')
let total=0
for(let i=0;i<1500;i++){
 const l=random(rand(154)),r=random(rand(154))
 for(const kind of ['blocked','placeholder','hidden','unclosed','stray']){
   const term=({blocked:'雨🎋海',placeholder:'【待补林𠮷的行程】',hidden:'\u200b'.repeat(rand(20)+1),unclosed:'（',stray:'”'})[kind]
   const prefix='㐂🪶\n\n　　'+l,text=prefix+term+r+' \n'
   const issue=(kind==='blocked'?hits(text,rules):scan(text)).issues[0]
   assert.equal(issue.n,2)
   assert.equal(issue.from,prefix.length)
   assert.equal(issue.kind,kind)
   assert.equal(text.slice(issue.from,issue.to),term)
   const part=excerpt(text,issue)
   assert.equal(part.left,left(l))
   assert.equal(part.right,right(r))
   assert.equal(part.match,kind==='hidden'?'◊':term)
   total++
 }
}
console.log('Unicode snippets and exact selections verified',total)
const valid=Array.from('“‘「『《〈【〔（(['),close=Array.from('”’」』》〉】〕）)]')
for(let i=0;i<1000;i++){
 const idx=Array.from({length:rand(14)+2},()=>rand(valid.length))
 const s=idx.map(j=>valid[j]).join('')+'起风了。'+idx.reverse().map(j=>close[j]).join('')
 assert.equal(scan(s).issues.length,0)
}
console.log('Valid nested punctuation passed',1000)
const body=Array.from({length:12000},(_,i)=>'第'+(i+1)+'页的潮汐表写满了铅笔字，墨迹已经晕开。【待补 '+(i+1)+'】').join('\n\n')
const start=performance.now()
const info=scan(body),all=groups(info.issues,null)
assert.equal(all.get('placeholder').length,12000)
for(const row of all.get('placeholder').slice(-24))assert.equal(excerpt(body,row).match,body.slice(row.from,row.to))
console.log(body.length,'UTF16 units,',info.issues.length,'issues, scan, group, and last page in',Math.round(performance.now()-start),'ms in isolated JS')
assert.equal(summary(body,s=>s),'占位或生成痕迹 12000')
{
  let reads=0
  const doc={toString(){reads++;return body}},cache={current:null},filter={filter:'placeholder'}
  const clock=performance.now()
  let range={from:0,to:0}
  for(let i=0;i<25;i++){
    const list=await locate(doc,filter,()=>true,cache)
    const next=step(list,range,1,range)
    assert.equal(next.index,i)
    range=next.item
    assert.equal(body.slice(range.from,range.to),'【待补 '+(i+1)+'】')
  }
  assert.equal(reads,1)
  console.log('Continuous proof OK: 25 positions, one document read,',Math.round(performance.now()-clock),'ms')
  const changed=body.replace('【待补 1】','【写好 1】')
  assert.equal(changed.length,body.length)
  const list=await locate({toString:()=>changed},filter,()=>true,cache)
  assert.equal(list.length,11999)
  assert.equal(changed.slice(list[0].from,list[0].to),'【待补 2】')
}

// Each retained run has one marker at its original location, even when
// removing the intervening run joins two runs of the same kind.
seed=35163895
const next=rand
const pieces=['灯','🐦','𠮷','海','\ufeff','\u200b','\u200b\ufeff','㐂','\u200b','\u200b\u200b','山','索','🚢']
let tests=0,edits=0
for(let i=0;i<3000;i++){
  const row=()=>Array.from({length:4+next(8)},()=>pieces[next(pieces.length)]).join('')
  const text=[row(),row(),row()].join('\n\n')
  const all=scan(text).issues.filter(eligible)
  const selected=new Set(all.filter(x=>next(7)<4).map(x=>x.from))
  if(!selected.size)continue
  const expected=text.replace(/\u200b+|\ufeff+/gu,(s,offset)=>selected.has(offset)?'':s)
  const result=Array.from(change(text,all,selected)).reverse().reduce((s,edit)=>s.slice(0,edit.from)+s.slice(edit.to),text)
  assert.equal(result,expected)
  edits++
  for(const item of all)if(selected.has(item.from)){
    const shown=show(text,item,all,selected)
    const retained=text.replace(/\u200b+|\ufeff+/gu,(s,offset)=>selected.has(offset)?'':'◊').split('\n\n')[item.n-1]
    assert.equal(shown.after,retained)
    assert.equal(shown.left+'◊'+shown.right,text.split('\n\n')[item.n-1].replace(/\u200b+|\ufeff+/gu,'◊'))
    tests++
  }
}
console.log('Exact edit plans',edits,'combined previews',tests)
assert.equal(edits,2992)
assert.equal(tests,15743)
