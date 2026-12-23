import assert from 'node:assert/strict'
import vm from 'node:vm'

export async function checkBookSearch(read){
  const app=read('dist/assets/App-DTF5x-a2.js').toString('utf8')
  const part=(a,b)=>{
    const i=app.indexOf(a),j=app.indexOf(b,i+1)
    assert(i>0&&j>i,a)
    return app.slice(i,j)
  }
  const session={projectPath:'fixture',leaseId:'abc'}
  let active=session,scans=0,fullReads=0,cancel=false,tab=null,source='草稿里的甲。'
  const rows=Array.from({length:1000},(_,i)=>({id:i+1,chapterNumber:i+1,version:1,status:'finalized',updatedAt:'2026-12-01'}))
  const reopened={id:1001,chapterNumber:1,version:2,status:'draft',createdAt:'2026-12-03'}
  const list=[...rows,reopened,{...reopened,id:1002,status:'archived',version:3},{...reopened,id:1003,status:'superseded',version:4}]
  let finalText='旧正文章节。'
  const dbRead=id=>({...list[id-1],content:id===1001?source:finalText})
  let visible=1,composing=false
  const selection={main:{from:0,to:2},ranges:[{}]}
  const result=vm.runInNewContext(part('var z8=e=>e.status===','function H8(')+
    part('function pkReadLines(source)','async function pkEarlierText(')+
    part('function pkChapterNumber(','function poDifferences(')+
    part('function pkBookHit(','async function pkOpenHit(')+';({pkBookHit,pkFindContext,pkReadHit,pkFindBooks,pkFindBounds,pkNextHit})',
    {structuredClone,document:{querySelectorAll:()=>Array.from({length:visible},()=>({getClientRects:()=>[{}]}))},
     Ud:{findFromDOM:()=>({composing,state:{selection,doc:{toString:()=>source,sliceString:(a,b)=>source.slice(a,b)}}})},
     X8:{getState:()=>({})},Y:{getState:()=>({tabs:tab?[tab]:[],activeTabId:7})},N:(a,b)=>a===b,M8:()=>'',Q8:()=>active,z:(a,b)=>a===b,pkFlushBodies:()=>{},
     poCall:async(s,q)=>{
       assert.equal(q.action,'bookSearch')
       assert(s===session&&q.ids.length<=48)
       scans++
       return q.ids.map(id=>{const d=dbRead(id);return {id,status:d.status,version:d.version,chapter:d.chapterNumber,hit:result.pkBookHit(d.content,q.term)}})
     },
     H:{invokeWithProjectSession:async(s,c,id)=>{
       assert.equal(s,session)
       if(c==='db:draft-get-full'){fullReads++;return dbRead(id)}
       assert.equal(c,'db:draft-list-all')
       return list
     }}})
  const run=(term,finals=false,progress=()=>{})=>result.pkFindBooks(session,term,finals,()=>!cancel,progress)
  tab={id:7,type:'chapter',chapterNumber:18,content:source,projectKey:session.projectPath,projectSessionLease:session.leaseId}
  const readContext=()=>result.pkFindContext(session)
  assert.equal(readContext().chapter,18)
  assert.equal(readContext().selection,'草稿')
  composing=true;assert(!readContext().selection);composing=false
  visible=2;assert(!readContext().selection);visible=1
  selection.ranges.push({});assert(!readContext().selection);selection.ranges.pop()
  selection.main.to=101;assert(!readContext().selection)
  selection.main.to=3
  source='草\n稿';assert(!readContext().selection)
  tab.content=source;assert(!readContext().selection)
  tab.projectSessionLease='other';assert(!readContext().chapter)
  source='草稿里的甲。';tab=null
  const second=result.pkBookHit('林溪\r\n🐦林溪','林溪',1)
  assert.equal(second.from,5)
  assert.equal(second.count,2)
  assert.equal(result.pkBookHit('a.a.a','.' ,1).from,3)
  assert.equal(result.pkBookHit('abC','ABC'),null)
  let trail=null
  const nav=vm.runInNewContext(part('function pkChapterLink(','function PkBookReturn(')+';({pkRecordJump,pkReturnTab,pkTrimTrail,pkMoveTrail})',
    {z:(x,y)=>x===y,N:(x,y)=>x===y,X8:{setState:data=>{trail=data.pkTrail}}})
  const links=Array.from({length:18},(_,i)=>({id:'tab'+i,chapterNumber:i+1,draftId:i+31,filePath:'file'+i,
    type:'chapter',projectKey:'fixture',projectSessionLease:'abc',content:'不保存原文'}))
  nav.pkRecordJump(null,links[1],links[1],session)
  assert(!trail)
  const local={anchor:15,head:2,revision:0}
  nav.pkRecordJump(null,links[1],links[1],session,local)
  assert.equal(trail.origins[0].spot,local)
  assert.equal(nav.pkTrimTrail(trail,{tabs:links}),trail)
  assert(!nav.pkTrimTrail(trail,{tabs:[]}))
  nav.pkRecordJump(trail,links[1],links[2],session)
  nav.pkRecordJump(trail,links[2],links[2],session,local)
  const changed=links.map(row=>row.id===links[1].id?{...row,contentRevision:1}:row)
  const trimmed=nav.pkTrimTrail(trail,{tabs:changed})
  assert.equal(trimmed.origins.length,2)
  assert(!trimmed.origins[0].spot)
  assert.equal(trimmed.origins[1].spot,local)
  assert(!JSON.stringify(trimmed).includes('不保存原文'))
  trail=null
  for(let i=1;i<links.length;i++)nav.pkRecordJump(trail,links[i-1],links[i],session)
  assert.equal(trail.origins.length,12)
  assert(!JSON.stringify(trail).includes('不保存原文'))
  const state={tabs:links,activeTabId:links.at(-1).id}
  const resolve=()=>nav.pkReturnTab(trail,state,session)
  assert.equal(resolve(),links.at(-2))
  links.at(-2).draftId++
  assert(!resolve())
  links.at(-2).draftId--
  assert(!nav.pkReturnTab(trail,state,{...session,leaseId:'new'}))
  assert(!nav.pkReturnTab(trail,{...state,activeTabId:'tab8'},session))
  assert(!nav.pkReturnTab(trail,{...state,tabs:links.slice(-1)},session))
  links.at(-1).filePath='other'
  assert(!resolve())
  {
    // Compare actual movement with a flat timeline, including repeat visits
    // to the same chapter, changes of direction and new searches from the middle.
    trail=null
    let seed=99110,at=0,back=0,onward=0
    const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
    const point=()=>({anchor:rand(200),head:rand(200),revision:0,scroll:rand(10000)})
    const visit=()=>({tab:links[rand(5)],spot:point()})
    const timeline=[visit()]
    for(let i=0;i<6000;i++){
      const here=timeline[at],state={tabs:links,activeTabId:here.tab.id}
      const next=rand(5)
      const forward=next>=3
      if(next===0||!forward&&!at||forward&&at===timeline.length-1){
        const dest=visit()
        nav.pkRecordJump(trail,here.tab,dest.tab,session,here.spot)
        timeline.splice(++at,Infinity,dest)
        if(timeline.length>13){timeline.shift();at--}
        assert.equal(trail.future.length,0)
      }else{
        if(i%4===0)here.spot=point()
        const old=JSON.stringify(trail)
        const change=nav.pkMoveTrail(trail,state,session,forward,here.spot)
        assert.equal(JSON.stringify(trail),old)
        at+=forward?1:-1
        if(forward)onward++;else back++
        assert.equal(change.tab,timeline[at].tab)
        assert.equal(change.dest.spot,timeline[at].spot)
        trail=change.next
      }
      const now={tabs:links,activeTabId:timeline[at].tab.id}
      assert.equal(trail.origins.length,at)
      assert.equal(trail.future.length,timeline.length-at-1)
      assert.equal(nav.pkReturnTab(trail,now,session),timeline[at-1]?.tab??null)
      assert.equal(nav.pkReturnTab(trail,now,session,true),timeline[at+1]?.tab??null)
      assert(!JSON.stringify(trail).includes('不保存原文'))
      assert(trail.origins.length+trail.future.length<=12)
      const other={...session,leaseId:'new'}
      assert(!nav.pkMoveTrail(trail,now,other,true,point()))
      assert(!nav.pkMoveTrail(trail,now,other,false,point()))
      const trimmed=nav.pkTrimTrail(trail,{tabs:changed})
      if(trimmed)assert(![...trimmed.origins,...trimmed.future].some(ref=>ref.id===links[1].id))
    }
    assert(back>500&&onward>400)
    console.log('Reading trail: 6000 actions,',back,'back and',onward,'forward, 12-step limit, branches, old positions and session changes')
  }
  const {results,chapters}=await run('草稿')
  assert.equal(chapters,1000)
  assert.equal(scans,21)
  assert.equal(results.length,1)
  assert.equal(results[0].id,reopened.id)
  // A new tab array can appear while the database is serving the next
  // batch. Preserve the first same-session tab just as pkFindTab does.
  let readsOfTabs=0,phase=0,allFinal=false
  const fake=Array.from({length:120},(_,i)=>({...rows[i],status:'draft'}))
  const write=(id,content)=>({type:'chapter',draftId:id,projectKey:session.projectPath,projectSessionLease:'abc',dirty:true,content})
  let mixed=[{...write(1,'误收'),projectSessionLease:'old'},{...write(1,'误收'),projectKey:'wrong'},
    write(1,'测试首章'),write(1,'误收'),write(51,'尚未输入'),write(99,'测试尾章')]
  const tabsDuringScan=vm.runInNewContext(part('var z8=e=>e.status===','function H8(')+part('function pkBookHit(','async function pkOpenHit(')+';pkFindBooks',
    {structuredClone,N:(a,b)=>a===b,Q8:()=>session,z:(a,b)=>a===b,M8:()=>'',pkFlushBodies:()=>{},
      X8:{getState:()=>({})},Y:{getState:()=>{readsOfTabs++;return {tabs:mixed}}},
      H:{invokeWithProjectSession:async()=>fake},poCall:async(s,q)=>{
        if(++phase===2)mixed=[...mixed.slice(0,-2),write(51,'测试中段'),write(99,'没有了')]
        return q.ids.map(id=>({id,chapter:id,version:1,status:allFinal?'finalized':'draft',hit:null}))
      }})
  const scanDrafts=finals=>tabsDuringScan(session,'测试',finals,()=>true,()=>{})
  const changedTabs=await scanDrafts(false)
  assert.deepEqual(Array.from(changedTabs.results,x=>x.id),[1,51])
  assert.equal(readsOfTabs,3)
  allFinal=true
  for(const row of fake)row.status='finalized'
  assert.equal((await scanDrafts(true)).total,0)
  assert.equal((await scanDrafts(false)).total,0)
  assert.equal(readsOfTabs,3)
  console.log('Search tabs OK: no tab lookups for finals, one per editable batch, tab changes and mixed return trail')
  assert.equal((await run('旧正文',true)).total,1000)
  assert.equal((await run('旧正文')).total,999)
  const preceding=before=>result.pkFindBooks(session,'旧正文',true,()=>true,()=>{},before)
  scans=0
  const first=await preceding(51)
  assert.equal(first.chapters,50)
  assert.equal(first.results.at(-1).number,50)
  assert.equal(scans,2)
  assert.equal((await preceding(1)).total,0)
  await assert.rejects(preceding(0),/STALE/)
  assert.equal(scans,2)
  const bounds=result.pkFindBounds
  const scoped=range=>result.pkFindBooks(session,'旧正文',true,()=>true,()=>{},null,range)
  for(const [low,high] of [['',''],['百','2'],['0',''],['十','九'],['1.5','15'],['1a',''],['','-3']])
    assert.equal(bounds(low,high),null)
  await assert.rejects(scoped({low:0,high:20}),/STALE/)
  await assert.rejects(scoped({low:2,high:1}),/STALE/)
  await assert.rejects(scoped({low:3.2,high:9}),/STALE/)
  const inclusive=await scoped(bounds('第九百章','第９４８章'))
  assert.equal(inclusive.chapters,49)
  assert.equal(scans,4)
  assert.equal(inclusive.results.at(-1).number,948)
  assert.equal((await scoped(bounds('','Ch. 48'))).chapters,48)
  assert.equal((await scoped(bounds('９９９',''))).chapters,2)
  assert.equal((await scoped(bounds('一千','1000'))).chapters,1)
  assert.equal((await scoped(bounds('1001',''))).total,0)
  assert.equal(scans,7)
  const display=vm.runInNewContext(part('function pkFindResume(','function PkBookMatchNumber(')+';({pkFindResume,pkResultPage})',{z:(a,b)=>a===b})
  const saved={session,term:'旧正文',info:inclusive}
  assert.equal(display.pkFindResume(saved,session,{}),saved)
  assert.equal(display.pkFindResume(saved,session,{selection:'另一句'}),null)
  assert.equal(display.pkFindResume(saved,session,{selection:'另一句',resume:true}),saved)
  assert.equal(display.pkFindResume(saved,{...session},{resume:true}),null)
  for(const length of [0,1,24,25,26,49,50,51,999,1000,10001])for(const descending of [true,false]){
    const records=Array.from({length},(_,i)=>i+1)
    const pages=Array.from({length:Math.ceil(length/25)},(_,i)=>display.pkResultPage({results:records},i,descending))
    assert(pages.every(p=>p.items.length<=25))
    assert.deepEqual(pages.flatMap(p=>p.items),descending?[...records].reverse():records)
    assert.equal(display.pkResultPage({results:records},-1,descending).index,0)
    assert.equal(display.pkResultPage({results:records},9999,descending).index,Math.max(pages.length-1,0))
  }
  tab={projectKey:session.projectPath,projectSessionLease:'abc',draftId:1001,type:'chapter',dirty:true,content:'手写的丙。'}
  assert.equal((await run('草稿')).total,0)
  assert.equal((await run('手写')).results[0].edited,true)
  await assert.rejects(result.pkReadHit(session,results[0],()=>true),/STALE/)
  tab=null;source='草稿已经改了。'
  await assert.rejects(result.pkReadHit(session,results[0],()=>true),/STALE/)
  // A stale clean tab may match the old excerpt perfectly. The book's
  // current text must also match that tab before selecting anything.
  tab={type:'chapter',projectKey:'fixture',projectSessionLease:'abc',draftId:1001,draftStatus:'draft',content:'草稿里的甲。',dirty:false}
  await assert.rejects(result.pkReadHit(session,results[0],()=>true),err=>err.message==='STALE_TAB'&&err.chapter===1)
  tab.dirty=true
  await assert.rejects(result.pkReadHit(session,results[0],()=>true),/STALE/)
  const hand=(await run('草稿')).results[0]
  assert(hand.edited)
  assert.equal((await result.pkReadHit(session,hand,()=>true)).source,tab.content)
  tab=null
  const term='aa',page={current:null}
  source=Array.from({length:99},(_,i)=>i+'𠮷·aaa\r\n').join('')
  const item=(await run(term)).results[0]
  fullReads=0
  for(let which=0;which<99;which++){
    const hit=await result.pkNextHit(session,item,which,()=>true,page)
    assert.deepEqual(structuredClone(hit),structuredClone(result.pkBookHit(source,term,which)))
    assert.equal(hit.from,source.replaceAll('\r\n','\n').indexOf('·aaa',hit.from-1)+1)
    assert(page.current.items.length<=32)
    assert(!('source' in page.current))
  }
  assert.equal(fullReads,4)
  const ctx=vm.runInNewContext(part('function pkBookPassages(','function PkPassage(')+
    ';({passages:pkBookPassages,check:pkCheckPassage,read:pkReadPassage})',
    {Q8:()=>active,z:(a,b)=>a===b,pkReadHit:result.pkReadHit,structuredClone})
  const held={current:null}
  fullReads=0
  for(let i=0;i<99;i++){
    const {hit,passage}=await ctx.read(session,item,i,()=>true,held)
    assert.equal(passage.n,i+1)
    assert(passage.rows.length<=7)
    assert.equal(passage.rows.filter(x=>x.a!=null).length,1)
    const focus=passage.rows.find(x=>x.a!=null)
    assert.equal(focus.n,passage.n)
    assert.equal(focus.text.slice(focus.a,focus.b),term)
    ctx.check(source.replace(/\r\n?/gu,'\n'),hit,passage)
    assert(held.current.views.length<=32&&!('source' in held.current))
  }
  assert.equal(fullReads,4)
  await assert.rejects(ctx.read(session,item,98,()=>false,held),/STALE/)
  await assert.rejects(ctx.read(session,item,-1,()=>true,held),/STALE/)
  let current=true
  const pending=ctx.read(session,item,1,()=>current,held)
  current=false
  await assert.rejects(pending,/STALE/)
  assert.equal(held.current.first,67)
  const other=ctx.read(session,item,1,()=>true,held)
  active={...session}
  await assert.rejects(other,/STALE/)
  await assert.rejects(ctx.read(session,item,98,()=>true,held),/STALE/)
  assert.equal(held.current.first,67)
  active=session
  const long=['第一段','   ','\u3000','甲'.repeat(800)+'𠮷'+'前'.repeat(399),
    '甲'.repeat(900)+'𠮷'+'乙'.repeat(349)+'⚓船'+'丙'.repeat(449)+'🛶'+'丁'.repeat(500),
    '后'.repeat(399)+'🛶'+'尾'.repeat(500)].join('\n')
  const focus=result.pkBookHit(long,'⚓船')
  const [context]=ctx.passages(long,[focus])
  assert.equal(context.n,3)
  assert.equal(context.rows.length,4)
  assert(context.rows[1].left&&!context.rows[1].right&&context.rows[1].text.startsWith('𠮷'))
  assert(!context.rows[3].left&&context.rows[3].right&&context.rows[3].text.endsWith('🛶'))
  assert(context.rows[2].left&&context.rows[2].right)
  assert(context.rows[2].text.startsWith('𠮷')&&context.rows[2].text.endsWith('🛶'))
  assert(context.rows.every(row=>row.text.isWellFormed()))
  ctx.check(long,focus,context)
  assert.throws(()=>ctx.check(long.replace('第一段','第一行'),focus,context),/STALE_PASSAGE/)
  assert.throws(()=>ctx.passages(long,[]),/STALE/)
  assert.throws(()=>ctx.passages(long,Array(33).fill(focus)),/STALE/)
  assert.throws(()=>ctx.passages(long,[{from:0,to:12}]),/STALE/)
  // Compare the windowed scan against complete line lists for short lines.
  let seed=2803,checked=0
  const rand=m=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%m}
  for(let n=0;n<300;n++){
    const lines=Array.from({length:1+rand(60)},(_,k)=>['','\t ','\u3000','𠮷风','🛶','甲乙',' '][rand(7)]+
      (k%5===0?'潮汐潮汐':rand(2)?'潮汐':''))
    const text=lines.join('\n')
    const points=Array.from(text.matchAll(/潮汐/gu),m=>({from:m.index,to:m.index+2}))
    const visible=lines.filter(x=>x.trim())
    for(let i=0;i<points.length;i+=32){
      const hits=points.slice(i,i+32)
      const views=ctx.passages(text,hits)
      for(let j=0;j<hits.length;j++){
        const before=text.slice(0,hits[j].from)
        const idx=before.split('\n').slice(0,-1).filter(v=>v.trim()).length
        const window=views[j]
        assert.equal(window.n,idx+1)
        assert.deepEqual(window.rows.map(row=>row.text),visible.slice(Math.max(0,idx-3),idx+4))
        const here=window.rows.find(row=>row.a!==null)
        assert.equal(here.a,before.length-before.lastIndexOf('\n')-1)
        assert.equal(here.text.slice(here.a,here.b),'潮汐')
        checked++
      }
    }
  }
  console.log('Context windows OK:',checked,'matches, 99 previews in 4 reads, clipping, stale text, cancellation and book changes')
  await assert.rejects(result.pkNextHit(session,item,98,()=>false,page),/STALE/)
  await assert.rejects(result.pkNextHit(session,item,99,()=>true,page),/STALE/)
  const previous=source
  source='新稿，旧位置已失效。'
  await assert.rejects(result.pkReadHit(session,{...item,hit:page.current.items.at(-1)},()=>true),/STALE/)
  source=previous
  const inFlight=result.pkNextHit(session,item,0,()=>true,page)
  active={}
  await assert.rejects(inFlight,/STALE/)
  assert.equal(page.current.first,67)
  active=session
  console.log('Search ranges and resume OK: inclusive boundaries, page ordering through 10001 chapters, 99 positions in 4 reads, stale clean tab and changed session')
  scans=0
  await assert.rejects(run('旧正文',false,()=>{cancel=true}),/STALE/)
  assert.equal(scans,1)
  cancel=false
  finalText='🐦'+'\r\n'+'初'.repeat(22)
  const staleFinal={projectKey:session.projectPath,projectSessionLease:'abc',draftId:1,type:'chapter',content:finalText}
  const earlier={id:1,number:1,version:1,n:2,status:'finalized',priorKey:'p'+'初'.repeat(22),hit:{from:3,to:25}}
  assert.equal((await result.pkReadHit(session,earlier,()=>true)).source.length,25)
  await assert.rejects(result.pkReadHit(session,{...earlier,n:1},()=>true),/STALE/)
  await assert.rejects(result.pkReadHit(session,{...earlier,hit:{from:4,to:26}},()=>true),/STALE/)
  finalText=finalText.replace('初','旧')
  await assert.rejects(result.pkReadHit(session,earlier,()=>true),/STALE/)
  tab=staleFinal
  await assert.rejects(result.pkReadHit(session,earlier,()=>true),/STALE/)
  tab=null
  finalText='小路上。\r\n\r\n'+'风'.repeat(19)
  const adjacent={...earlier,n:2,adjacent:true,priorKey:'p'+'风'.repeat(19),hit:{from:6,to:25}}
  assert.equal((await result.pkReadHit(session,adjacent,()=>true)).source.slice(6),'风'.repeat(19))
  await assert.rejects(result.pkReadHit(session,{...adjacent,adjacent:false},()=>true),/STALE/)
  await assert.rejects(result.pkReadHit(session,{...adjacent,version:2},()=>true),/STALE/)
  const late=run('草稿')
  active={}
  await assert.rejects(late,/STALE/)
  console.log('Book search OK: literal matches, 1000 chapters, version selection, unsaved edits, late requests and cancellation')
}
