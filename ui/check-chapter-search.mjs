// Reproduce the long-directory tests against the functions in a local ASAR.
// No Electron process, user project or filesystem writes. Timings are diagnostic.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './offscreen.mjs'

const app=read('dist/assets/App-DTF5x-a2.js')
function part(start,end){
  const i=app.indexOf(start),j=app.indexOf(end,i+1)
  assert(i>=0&&j>i,start)
  return app.slice(i,j)
}

// Original matcher, kept independent of the compiled fields under test.
function before(items,text,mode) {
  const query=cA(text)
  if(!query)return items.filter(row=>mode!=='chapters'||row.group==='chapter')
  const chapter=pkChapterNumber(query)
  const groups=new Map(oA.map(name=>[name,[[],[],[],[]]]))
  for(const row of items){
    if(mode==='chapters'&&row.group!=='chapter')continue
    const buckets=groups.get(row.group)
    const title=cA(row.pkTitle||row.label)
    const label=row.pkTitle?cA(row.label):title
    const meta=cA(row.meta||'')
    if(chapter!==null&&row.chapter===chapter)buckets[0].push(row)
    else if(title===query||label===query||meta===query)buckets[1].push(row)
    else if(title.startsWith(query)||label.startsWith(query))buckets[2].push(row)
    else if(label.includes(query)||title.includes(query)||meta.includes(query)||cA(row.keywords||'').includes(query))buckets[3].push(row)
  }
  // Keep group DOM order and keyboard order identical. Exact matches outrank
  // fragments, so the cast entry 林溪 comes before the chapter 林溪的信.
  const score=group=>group.findIndex(bucket=>bucket.length)
  return [...groups.values()].filter(g=>score(g)>=0).sort((a,b)=>score(a)-score(b)).flat(2)
}

const api=vm.runInNewContext(part('function pkChapterNumber(','function poDifferences(')+
  part('function aA(e,t){return{...t,group:e}}','function pkUseResults(')+
  part('function pkDirectoryRows(','function PkChapterIndex(')+before.toString()+
  ';({pkSearchIndex,pkLookup,before,pkDirectoryRows,pkIndexMove,pkIndexReveal,pkIndexScroll,pkIndexEdge,pkIndexEntry})')

function checkMatches(){
  let seed=20261222,queries=0,matched=0
  const pick=n=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)>>>6)%n
  const titles=['迟到的信','归航','林溪','林溪的信','林 溪','雨夜','第十二章','第 ７ 章 · ＡＢＣ','海风和月亮','𠮷野家的橘子','🌊','旧城来信','The Last Traveller','潮 水 退 去 后','']
  const states=['待写','待审稿','定稿','待合并','待修稿','待定稿','生成中']
  const terms=['林','林溪','第七章','CH. 23','旧','已 暂 存','SAVED','陆桥','章 ·','🌊','𠮷','第十','一百二','７','１２',' ','é','THE last','海风','待','潮水 退','全书','角色','打开','新作','生成','章','第','not a term','']
  for(const length of [0,1,50,81,1000,10001]){
    const rows=Array.from({length},(_,i)=>{
      const group=['chapter','chapter','chapter','action','stage','reference'][pick(6)]
      const title=titles[pick(titles.length)]
      const label=(group==='chapter'?'第 '+(i+1)+' 章 · ':group==='action'?'打开《':'')+title
      return Object.freeze({group,id:i,chapter:group==='chapter'?i+1:undefined,label,pkTitle:group==='stage'?undefined:title,meta:states[pick(states.length)],keywords:pick(5)?'':'已暂存 saved'})
    })
    Object.freeze(rows)
    const index=api.pkSearchIndex(rows)
    for(const mode of ['all','chapters'])for(const query of [...terms,...titles,...states]){
      const a=api.before(rows,query,mode)
      const b=api.pkLookup(rows,query,mode,index)
      assert.equal(a.length,b.length)
      for(let i=0;i<a.length;i++)assert.equal(a[i],b[i])
      queries++
      matched+=a.length
    }
  }
  console.log('Lookup parity',{queries,matched})
}

function checkMovements(){
  let seed=1222
  const next=max=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)>>>4)%max
  const phases=['todo','draft','reviewed','revised','merge','final']
  const chapters=Array.from({length:10001},(_,i)=>Object.freeze({
    number:i+1,title:i%13===0?'雾城 ＡＢＣ ６':i%17===0?'新港':i%29===0?'第十七章的水印':'旧城来信',
    phase:phases[next(phases.length)],savedMerges:next(9)===0?2:0,running:next(19)===0,savedNotes:i%23===0
  }))
  Object.freeze(chapters)
  let scans=0,moves=0,restored=0
  for(const phase of ['all','running','saved','notes',...phases]){
    const allows=r=>phase==='all'||phase===r.phase||phase==='running'&&r.running||
      phase==='saved'&&(r.savedMerges>0||r.savedNotes)||phase==='notes'&&r.savedNotes
    const eligible=chapters.filter(allows)
    const cases=[
      ['  ',eligible],['雾 城 a ｂｃ６',eligible.filter(r=>r.title.startsWith('雾'))],
      ['旧城来信',eligible.filter(r=>r.title.startsWith('旧'))],
      ['第十七章',eligible.filter(r=>r.number===17).concat(eligible.filter(r=>r.number!==17&&r.title.startsWith('第十七章')))],
      ['第１０００１章',eligible.filter(r=>r.number===10001)],
      ['６',eligible.filter(r=>r.number===6).concat(eligible.filter(r=>r.number!==6&&r.title.endsWith('６')))],
      ['无此标题',[]]
    ]
    for(const [term,expect] of cases){
      const got=api.pkDirectoryRows(chapters,phase,term)
      assert.deepEqual(Array.from(got),expect)
      scans++
      if(!got.length)continue
      for(let i=0;i<10;i++){
        const height=90+next(710)
        const maxScroll=Math.max(0,got.length*30-height)
        let scroll=next(maxScroll+1)
        const top=Math.floor(scroll/30),topN=got[top].number
        const place={scroll,top:topN},trim=next(top+1)
        const updated=got.slice(trim)
        assert.equal(api.pkIndexScroll(updated,place),scroll-30*trim)
        restored++
        const list={get scrollTop(){return scroll},set scrollTop(n){scroll=Math.max(0,Math.min(maxScroll,Math.round(n)))},
          clientHeight:height,getBoundingClientRect:()=>({top:113,height,bottom:113+height})}
        let target=api.pkIndexEntry(list,next(got.length),got.length)
        const node={getBoundingClientRect:()=>({top:113+30*target-scroll,height:30,bottom:143+30*target-scroll})}
        for(let j=0;j<120;j++){
          const key=['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'][next(6)]
          const at=api.pkIndexMove(key,target,got.length,height)
          assert(at>=0&&at<got.length)
          target=at
          api.pkIndexReveal(list,node,j%13===0)
          assert(target*30>=scroll&&target*30+30<=scroll+height)
          assert.equal(api.pkIndexEdge(target,list),0)
          moves++
        }
      }
    }
  }
  console.log({chapters:chapters.length,scans,restored,moves})
}

// Alternate the two versions to reduce bias from concurrent system work.
// Include construction of the index on the first keystroke of every run.
function benchmark(length){
  const titles=['长夜到来之前的最后一封来信','远山的车辙','归航','雾港档案室，第１７号','潮水退去后','西北风声，回到新港以南','航 道 ＡＢＣ']
  const statuses=['待写','待审稿','待修稿','待定稿','定稿','待合并']
  const rows=Array.from({length},(_,i)=>{
    const title=titles[i%titles.length]+(i%20===0?' · 旧城来信':'')+'之'+(i+1)
    return {group:'chapter',chapter:i+1,pkTitle:title,label:'第 '+(i+1)+' 章 · '+title,
      meta:statuses[i%statuses.length],keywords:i%11===0?'已暂存 saved':''}
  })
  const terms=['旧','旧城','旧城来','旧城来信','港','第','第十','第十一','第十一章','待','待审','待审稿']
  const samples=()=>({first:[],next:[],total:[]})
  const old=samples(),current=samples()
  function run(round,series){
    const start=performance.now(),index=series===current?api.pkSearchIndex(rows):null
    let count=0
    for(let j=0;j<6;j++){
      const text=terms[(round+j)%terms.length]
      const t=performance.now()
      count+=(index?api.pkLookup(rows,text,'chapters',index):api.before(rows,text,'chapters')).length
      if(round>0){
        if(!j)series.first.push(performance.now()-start)
        else series.next.push(performance.now()-t)
      }
    }
    if(round>0)series.total.push(performance.now()-start)
    return count
  }
  for(let i=0;i<=17;i++){
    const [a,b]=i%2?[current,old]:[old,current]
    assert.equal(run(i,a),run(i,b))
  }
  const median=arr=>Number(arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)].toFixed(2))
  const summary=({first,next,total})=>({first:median(first),next:median(next),six:median(total)})
  console.log(length,'rows, median milliseconds',JSON.stringify({before:summary(old),indexed:summary(current)}))
}

checkMatches()
checkMovements()
for(const length of [1000,10001])benchmark(length)
