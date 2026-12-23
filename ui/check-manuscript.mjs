import vm from 'node:vm'
import assert from 'node:assert/strict'
export async function checkManuscript(read){
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const start=app.indexOf('function pkReadLines(source)')
  const end=app.indexOf('function Mie({sheetSlot:e,tab:t',start)
  assert(start>0&&end>start)
  const locator=app.indexOf('const pkLocatorViews=new WeakSet();')
  assert(locator>0&&locator<start)
  const isLocator=vm.runInNewContext(app.slice(locator,start)+';pkIsLocator')
  const automatic={},manual={}
  const tx=name=>({selection:{},isUserEvent:event=>event===name})
  const marked=(view,transactions,empty=false)=>isLocator({view,transactions,
    selectionSet:transactions.some(t=>t.selection!=null),state:{selection:{main:{empty}}}})
  for(const name of ['select.search','select.restore','input.restore','input.replace']){
    assert(marked(automatic,[tx(name)]))
    assert(marked(automatic,[{}]),'An edit that only moves the old range is not a new selection')
    assert(marked(automatic,[]))
    assert(!marked(manual,[{}]))
    assert(!marked(automatic,[tx(name),tx('select.pointer')]))
    assert(!marked(automatic,[{}]))
    assert(marked(automatic,[tx('select'),tx(name),{}]))
    assert(!marked(automatic,[],true))
    assert(!marked(automatic,[]))
  }
  const pendingFrames=new Map(),watchers=new Map()
  let frameId=0
  const listen=(name,fn,{signal})=>{
    assert(!watchers.has(name))
    watchers.set(name,fn)
    signal.addEventListener('abort',()=>watchers.delete(name),{once:true})
  }
  const defer=vm.runInNewContext(app.slice(app.indexOf('function pkAfterDialog('),app.indexOf('function pkProseSelect('))+
    ';pkAfterDialog',{AbortController,window:{addEventListener:listen},document:{addEventListener:listen},
      requestAnimationFrame:fn=>{pendingFrames.set(++frameId,fn);return frameId},
      cancelAnimationFrame:key=>pendingFrames.delete(key)})
  const tick=()=>{
    assert.equal(pendingFrames.size,1)
    const [id,fn]=pendingFrames.entries().next().value
    pendingFrames.delete(id)
    fn()
  }
  const released=()=>{assert.equal(watchers.size,0);assert.equal(pendingFrames.size,0)}
  for(const name of ['keydown','pointerdown','wheel','touchstart','beforeinput','paste','cut','drop','compositionstart','blur','visibilitychange']){
    defer(()=>assert.fail('Late automatic selection after '+name),1,45)
    tick()
    watchers.get(name)()
    released()
  }
  let calls=0
  defer(last=>{calls++;assert.equal(last,calls===45);return false},1,45)
  for(let i=0;i<46;i++)tick()
  assert.equal(calls,45)
  released()
  defer(()=>{calls++;return false},0,45)
  tick()
  watchers.get('pointerdown')()
  released()
  defer(()=>{calls++})
  tick()
  assert.equal(calls,47)
  released()
  defer(()=>{throw Error('simulated view failure')})
  assert.throws(tick,/simulated view failure/)
  released()
  console.log('Deferred selection OK: movement, typing, IME, visibility, timeout and cleanup')
  assert(app.includes('G.jsx(PkProseCheck,{tab:t,refNode:M,chapter:r,'))
  assert(app.includes('onSelect:()=>setProofOpen(true)'))
  assert(app.includes('const e=pkCopySource(M,t)'))
  assert(app.includes('static findFromDOM(e){let t=e.querySelector(`.cm-content`)'))
  assert(app.includes('Ud=class e{get state()'))
  const session={projectPath:'fixture',leaseId:'book'}
  const tab={id:'tab',projectKey:'fixture',filePath:'draft/ch2',content:'旧内容'}
  const prior='昨日黄昏，他们从后山的旧木屋里，找到一只上了锁的铁箱。'
  const repeated='他看了一眼街边那家小铺，转身挤进了卖糖葫芦的那群人里。'
  const source=['🐦“有客到。”',prior,repeated,'🧰【待补小段】','这\u200b里',repeated,'他问：“去吗？','未关（','】'].join('\n')
  let current=session,body=source,changed=false,called=0,view
  const jumps=[]
  const editor={contentDOM:{isContentEditable:true},state:{get doc(){return {toString:()=>body}},sliceDoc:()=>body},dispatch:spec=>jumps.push(spec),focus(){},composing:false}
  const ref={current:{closest:n=>n==='.stage-ch-page'?{querySelector:q=>q==='.stage-ch-prose .cm-editor'?{}:null}:null}}
  const env={pkReportSave:()=>{},pkWritingBodies:new Map(),N:(a,b)=>a===b,Ste:{of:x=>x},Y:{getState:()=>({activeTabId:tab.id,tabs:changed?[]:[tab]})},Ud:{findFromDOM:()=>view,scrollIntoView:from=>({from})},Q8:()=>current,z:(x,y)=>x===y,
    H:{invokeWithProjectSession:async(s,ch,...args)=>{
      called++;assert.equal(s,session);assert.equal(args[1],session.projectPath)
      if(ch==='db:draft-get-full'&&args[0]===23)return {id:23,chapterNumber:2,version:1,status:'draft',content:prior+'\r\n尾声。'}
      if(ch==='db:draft-get-finalized'){assert.equal(args[0],1);return {id:5}}
      assert.equal(ch,'db:draft-get-full');assert.equal(args[0],5)
      return {id:5,chapterNumber:1,status:'finalized',content:prior}
    }}}
  const api=vm.runInNewContext(app.slice(start,end)+';({pkProofPageRows,PkProofFollow,pkProofOwner,pkProofMark,pkProofRows,pkProofStep,pkProofResume,pkProofGroups,pkProofExcerpt,pkProofClip,pkHiddenSnippet,pkHiddenChanges,pkHiddenEdit,pkCanPickHidden,pkWordHits,pkProjectTerms,pkDraftPlan,pkDraftResolution,pkApplyDraftPlan,pkEarlierText,pkPriorRanges,pkDraftChanges,pkDraftGroups,pkTextParts,pkRestoreSpec,pkRestoreChange,pkCompareDraft,pkBeforeFinal,pkInspectProse,pkReadProse,pkCopySource,pkProseSelect,pkPreviousProse})',env)
  const pageRules=app.slice(app.indexOf('function uP(e){return e==='),app.indexOf('function hP(e,'))
  const main=read('dist-electron/main.js').toString('utf8')
  const mainRules=main.slice(main.indexOf('function Ng(e) {'),main.indexOf('function Rg(e,'))
  const matchInMain=vm.runInNewContext(mainRules+';Lg')
  env.mP=vm.runInNewContext(pageRules+';mP')
  const rule=(content,extra={})=>({enabled:true,kind:'forbidden_words',severity:'block',stages:[],name:'用词',content,...extra})
  const rules=[rule('雨；门，ABC;abc'),rule('雨',{severity:'warn'}),rule('门前',{severity:'warn'}),rule('猫',{enabled:false}),
    rule('等待',{stages:['review']}),rule('明天',{kind:'prompt'}),rule('ABC',{stages:['finalization']})]
  const text='İ🐦Abc\n\n猫在门前。等待明天。雨。雨。'
  const hits=api.pkWordHits(text,rules)
  assert.deepEqual(Array.from(hits.issues,x=>[x.n,text.slice(x.from,x.to),x.kind]),[[1,'Abc','blocked'],[2,'门前','advisory'],[2,'门','blocked'],[2,'雨','blocked'],[2,'雨','blocked']])
  assert.equal(hits.count,4)
  assert.equal(hits.warnings,1)
  assert.deepEqual([...hits.blocked].sort(),[...new Set(Array.from(matchInMain(text,rules,'finalization')).filter(x=>x.severity==='block').map(x=>x.term))].sort())
  assert.deepEqual(JSON.stringify(env.mP(text,rules,'finalization')),JSON.stringify(matchInMain(text,rules,'finalization')))
  const expanded=api.pkWordHits('甲İ🐦雪',[rule('i,雪')])
  assert.deepEqual(Array.from(expanded.issues,x=>[x.from,x.to]),[[1,2],[4,5]])
  const excerpt=api.pkProofExcerpt
  for(let i=0;i<68;i++){
    const s='𠮷'+'日'.repeat(i)+'雨'+'月'.repeat(i)+'🐦'
    const x=api.pkWordHits(s,[rule('雨')]).issues[0]
    const {left,match,right}=excerpt(s,x)
    assert.equal(match,'雨')
    assert.equal(left,(i>=24?'…':'𠮷')+'日'.repeat(Math.min(i,24)))
    assert.equal(right,'月'.repeat(Math.min(i,32))+(i>=32?'…':'🐦'))
    const clip=api.pkProofClip('𠮷'.repeat(68),i+1)
    assert.equal(clip,'𠮷'.repeat(i+1)+(i===67?'':'…'))
  }
  const originalIPC=env.H
  env.H={invokeWithProjectSession:async(s,op,p)=>{
    assert.equal(op,'db:project-rule-list');assert.equal(p,session.projectPath)
    return rules
  }}
  const delayed=api.pkProjectTerms(session,text)
  current={};await assert.rejects(delayed,/SESSION/);current=session
  assert.equal((await api.pkProjectTerms(session,text)).count,4)
  env.H=originalIPC
  const scan=api.pkInspectProse
  assert.equal(await api.pkPreviousProse(session,1),'');assert.equal(called,0)
  assert.equal(await api.pkPreviousProse(session,2),prior)
  current={}
  await assert.rejects(api.pkPreviousProse(session,2),/SESSION/);assert.equal(called,2)
  current=session
  assert.equal(api.pkReadProse(ref,tab),null)
  assert.equal(api.pkCopySource(ref,tab),'旧内容')
  view=editor
  assert.equal(api.pkCopySource(ref,tab),source)
  tab.content=source.replaceAll('\n','\r\n')
  assert.equal(api.pkCopySource(ref,tab),tab.content)
  assert.equal(api.pkReadProse(ref,tab).source,source)
  const rows=scan(source,prior)
  const {pkProofResume:resume,pkProofGroups:groups}=api
  const repeat=rows.issues.find(x=>x.kind==='repeat')
  const place={session,id:23,choice:true,kind:'repeat',filter:'repeat',from:repeat.from,to:repeat.to}
  const restore=(overrides={},list=rows.issues)=>resume({...place,...overrides},session,23,true,list)
  assert.equal(restore().item,repeat)
  assert.equal(restore().filter,'repeat')
  assert.equal(restore({filter:'all'}).filter,'all')
  for(const change of [{id:22},{session:{}},{choice:false},{kind:'earlier'},{from:0},{to:0}])assert.equal(restore(change),null)
  assert.equal(restore({},[]),null)
  const earlier=rows.issues.find(x=>x.kind==='previous')
  const grouped=groups(rows.issues,{issues:[{...earlier,kind:'earlier'}]})
  assert.equal(grouped.has('previous'),false)
  assert.equal(grouped.get('all').length,rows.issues.length)
  assert.equal(grouped.get('earlier').length,1)
  assert.equal(groups(rows.issues,null).get('all'),rows.issues)
  {
    const options={filter:'all',session,id:23,choice:true,chapter:2,editor:new WeakRef(editor)}
    const oldY=env.Y,active={...tab,draftId:23}
    const context={activeTabId:active.id,tabs:[active]}
    env.Y={getState:()=>context}
    const owner=()=>api.pkProofOwner(options,ref,active)
    assert.equal(owner(),editor)
    const notices=[]
    env.W={createElement:(type,props,...children)=>({type,props,children}),useRef:current=>({current}),
      useState:value=>[value,notice=>notices.push(notice)],useLayoutEffect:()=>{}}
    env.P=pick=>pick({text:zh=>zh})
    env.vA=()=>false
    editor.state.selection={ranges:[{from:2,to:5},{from:8,to:10}]}
    const bar=api.PkProofFollow({guide:options,tab:active,refNode:ref})
    await bar.children.find(el=>el.props['aria-keyshortcuts']==='F7').props.onClick()
    assert.equal(notices[0].multiple,true)
    assert.equal(jumps.length,0)
    delete env.W;delete env.P;delete env.vA;delete editor.state.selection
    for(const patch of [{id:24},{session:{}},{editor:{deref:()=>null}}])
      assert.equal(api.pkProofOwner({...options,...patch},ref,active),null)
    context.activeTabId=null;assert.equal(owner(),null);context.activeTabId=tab.id
    editor.destroyed=true;assert.equal(owner(),null);editor.destroyed=false
    current=null;assert.equal(owner(),null);current=session
    env.Y=oldY
    const overlap=[{from:0,to:2,kind:'repeat'},{from:0,to:2,kind:'blocked'},{from:0,to:4,kind:'advisory'},
      {from:2,to:4,kind:'hidden'},{from:4,to:5,kind:'previous'}]
    const seek=(x,d)=>api.pkProofStep(overlap,x,d,x)
    assert.equal(api.pkProofStep([],{},1),null)
    for(const [i,item] of overlap.entries()){
      assert.equal(seek(item,0).item,item)
      for(const dir of [1,-1]){
        const result=seek(item,dir)
        assert.equal(result.index,(i+dir+overlap.length)%overlap.length)
        assert.equal(result.wrapped,i+dir<0||i+dir===overlap.length)
      }
    }
    assert.equal(seek({from:2,to:2},1).index,3)
    assert.equal(seek({from:2,to:2},-1).index,1)
    assert.equal(seek({from:7,to:7},1).index,0)
    assert.equal(seek({from:0,to:0},-1).index,4)
    const countBefore=called
    const lookup=(filter,live=()=>true,choice=true)=>api.pkProofRows(source,{...options,filter,choice},live)
    assert.equal((await lookup('repeat'))[0].from,repeat.from)
    assert.equal((await lookup('hidden')).length,1)
    assert.equal(await lookup('hidden',()=>false),null)
    assert.equal(called,countBefore)
    let found=0
    env.H={invokeWithProjectSession:async(s,op,...args)=>{
      if(op!=='db:project-rule-list')return originalIPC.invokeWithProjectSession(s,op,...args)
      found++
      return [rule('客到'),rule('窗口',{severity:'warn'})]
    }}
    assert.equal((await lookup('blocked')).length,1)
    assert.equal(called,countBefore)
    assert.equal((await lookup('previous'))[0].from,earlier.from)
    assert.equal(found,1)
    const globalRows=await lookup('all')
    assert.equal(globalRows.length,rows.issues.length+1)
    assert.equal(globalRows[0].kind,'blocked')
    assert.equal((await lookup('all',()=>true,false)).length,rows.issues.length)
    assert.equal(called,countBefore+4)
    assert.equal(found,3)
    let reads=0
    const doc={toString(){reads++;return source}},cache={current:null}
    const locate=(filter,body=doc,live=()=>true)=>api.pkProofPageRows(body,{...options,filter},live,cache)
    const first=await locate('placeholder')
    assert.equal(first.length,1)
    assert.equal(await locate('placeholder'),first)
    assert.equal(await locate('placeholder',doc,()=>false),null)
    assert.equal(reads,1)
    assert.deepEqual(Object.keys(first[0]).sort(),['from','info','kind','n','to'])
    assert.equal((await locate('placeholder',{toString:()=>''})).length,0)
    assert.notEqual(await locate('placeholder'),first)
    assert.equal((await locate('hidden'))[0].kind,'hidden')
    assert.equal(reads,3)
    for(const kind of ['previous','blocked','advisory','all']){
      await locate(kind)
      await locate(kind)
    }
    assert.equal(reads,11)
    assert.equal(found,9)
    env.H=originalIPC
    console.log('In-text review OK: tied positions, neighbors, fresh lists, scope and editor identity')
  }
  assert(app.includes('O==="finalize"&&G.jsx(PkFinalHint'))
  assert.equal(api.pkBeforeFinal('昨夜无风。',s=>s),'')
  assert.equal(api.pkBeforeFinal(source,s=>s),'占位或生成痕迹 1 · 异常字符 1 · 本章重复 1 · 符号失配 3')
  assert.equal(rows.paragraphs,9)
  const edges=scan('\uFEFF第一行。\n第\u202E二行。\uFEFF\n👩‍💻')
  assert.deepEqual(Array.from(edges.issues,x=>x.info),['U+FEFF','U+202E','U+FEFF'])
  const talk='“等我回来了就去接你。”\n“好，快点回来，我等你。”'
  assert.equal(scan(talk,talk).issues[0]?.kind,'previous')
  const nearby='🐦\r\n\r\n'+talk.replace('\n','\r\n')
  const match=scan(talk,nearby,{id:19,chapterNumber:8,version:2,status:'finalized'}).issues[0].earlier
  assert.deepEqual([match.id,match.version,match.number,match.n,match.hit.from,match.hit.to],[19,2,8,2,4,4+talk.length])
  const short='雨停的时候门口那串旧风铃又轻轻响了一次。'
  assert.equal(api.pkPriorRanges(short).length,0)
  assert.equal(api.pkPriorRanges(short,true).length,1)
  assert.equal(scan(short,short).issues[0]?.kind,'previous')
  assert.equal(scan('We will meet nowhere in December.\nWe will meet now here in December.').issues.length,0)
  const priorKey=s=>api.pkPriorRanges(s)[0]?.key
  const pair='“等我回来了就去接你啊。”\n“天一黑我们就会去接你。”'
  assert(!priorKey(pair.split('\n')[0]))
  assert(!priorKey('“谁？”\n“等我回来了就去接你啊。”'))
  assert(!priorKey('甲'.repeat(21)))
  assert(priorKey('甲'.repeat(22)))
  assert.equal(priorKey(pair),priorKey('    '+pair.replace('等我','等  我').replace('\n','\r\n　\n　')))
  assert.notEqual(priorKey(pair),priorKey(pair.replace('。','！')))
  assert.notEqual(priorKey('We will meet nowhere in December.'),priorKey('We will meet now here in December.'))
  const occurrences=[prior,pair,prior,repeated].join('\n')
  let cursor=0,live=true
  const report=[]
  env.poCall=async(s,q)=>{
    assert.equal(s,session);assert.equal(q.action,'earlierText')
    const page=cursor++
    assert.equal(q.before,[100,76,52][page])
    const history=[[pair,prior],[pair,repeated]][page]
    return {count:24,next:q.before-24,hits:history.flatMap((raw,i)=>{
      const index=q.keys.indexOf(priorKey(raw))
      return index<0?[]:[{index,number:q.before-i-1,status:'finalized'}]
    })}
  }
  const run=async text=>api.pkEarlierText(session,100,text,()=>live,n=>report.push(n))
  assert.equal((await run('好。\n好。')).eligible,0)
  assert.equal(cursor,0)
  const checked=await run(occurrences)
  assert.deepEqual(Array.from(checked.issues,x=>x.earlier.number),[98,99,98,74])
  assert.deepEqual(Array.from(checked.issues,x=>occurrences.slice(x.from,x.to)),[prior,pair,prior,repeated])
  assert.deepEqual(Array.from(checked.issues,x=>excerpt(occurrences,x).text),[prior,pair,prior,repeated])
  assert.deepEqual(Array.from(checked.issues,x=>x.last),[1,3,4,5])
  assert.deepEqual(report,[24,48])
  assert.equal(cursor,2)
  env.poCall=async()=>({count:1,next:null,hits:[{index:0,number:101,status:'finalized'}]})
  await assert.rejects(run(prior),/STALE/)
  env.poCall=async()=>({count:0,next:100,hits:[]})
  await assert.rejects(run(prior),/STALE/)
  env.poCall=async()=>({count:0,next:null,hits:[]})
  const stopped=run(prior);live=false
  await assert.rejects(stopped,/STALE/);live=true
  const switched=run(prior);current={}
  await assert.rejects(switched,/STALE/);current=session
  assert.equal((await run(prior)).issues.length,0)
  const here=scan(talk+'\n'+talk).issues[0]
  assert.equal(here.origin.from,0)
  assert.equal(here.origin.to,talk.length)
  assert.equal(here.last,4)
  const spaced=talk.replace('\n','   \n\n　　'),both=talk+'\n\n'+spaced
  for(const [s,row] of [[both,scan(both).issues[0]],[spaced,scan(spaced,talk).issues[0]]]){
    assert.equal(excerpt(s,row).text,talk)
    assert.equal(s.slice(row.from,row.to),spaced)
    assert.equal(row.last,row.n+1)
  }
  const lengthTest='日'.repeat(119)+'𠮷'+'风'.repeat(20)
  assert.equal(excerpt(lengthTest,scan(lengthTest,lengthTest).issues[0]).text,'日'.repeat(119)+'𠮷…')
  const missing=scan('“你说（她今天来。”').issues
  assert.deepEqual(Array.from(missing,x=>[x.kind,x.info,x.from]),[['unclosed','）',3]])
  assert.equal(api.pkBeforeFinal('“你说（她今天来。”',s=>s),'符号失配 1')
  assert.deepEqual(Array.from(scan('“她说‘明天走。”').issues,x=>x.info),['’'])
  assert.deepEqual(Array.from(scan('甲’和乙〕。').issues,x=>x.info),['’','〕'])
  assert.equal(scan('“他问‘谁在那儿？’。”〔手记〕\n‘第一段\n‘第二段’\nIt’s true. ‘He can’t.’ I’m at my parents’ house in ’98.').issues.length,0)
  assert.equal(scan('（'.repeat(16000)+'】'.repeat(16000)+'）'.repeat(16000)).issues.length,16000)
  const duplicate=rows.issues.find(x=>x.kind==='repeat')
  assert.equal(source.slice(duplicate.origin.from,duplicate.origin.to),repeated)
  const matches=(q,n)=>rows.issues.some(x=>x.kind===q&&x.n===n)
  assert(matches('stray',9)&&matches('repeat',6)&&matches('hidden',5)&&matches('previous',2)&&matches('unclosed',8)&&matches('placeholder',4))
  assert.equal(scan('“这件事\\n“明日再说。”\\n好\\n好\\n（甲《乙》）'.replaceAll('\\n','\n')).issues.length,0)
  assert.equal(scan('“等我回来了就去接你。”\n“好，快点回来，我等你。”\n“等我回来了就去接你。”\n“好，快点回来，我等你。”').issues[0].n,3)
  assert.equal(scan('a sentence here with enough letters for matching\r\n\r\na sentence here with enough letters for matching').issues[0].n,2)
  for(const x of rows.issues){
    const quote=body.slice(x.from,x.to)
    assert.equal(excerpt(body,x).text??excerpt(body,x).match,x.kind==='hidden'?'◊':quote)
    assert(api.pkProseSelect(ref,tab,body,x))
    const spec=jumps.at(-1)
    assert.equal(spec.changes,undefined)
    assert.equal(body.slice(spec.selection.anchor,spec.selection.head),quote)
  }
  {
    const raw='🐦开\u200b\u200b场\ufeff。\r\n灯\u200d光\u00ad好\ufffd像\u202e变\u2069暗。'
    const items=scan(raw).issues.filter(api.pkCanPickHidden)
    assert.deepEqual(Array.from(items,x=>[x.info,x.from,x.to]),[['U+200B',3,5],['U+FEFF',6,7]])
    const long='🐦'+'灯'.repeat(22)+'\u200b'.repeat(150)+'潮'.repeat(31)+'🐦'
    const snippet=api.pkHiddenSnippet(long,scan(long).issues[0])
    assert(snippet.left.startsWith('🐦')&&snippet.right.endsWith('🐦'))
    const closely='窗\u200b外\ufeff的灯。'
    const neighbors=scan(closely).issues.filter(api.pkCanPickHidden)
    const every=new Set(neighbors.map(x=>x.from))
    assert.equal(api.pkHiddenSnippet(closely,neighbors[0],neighbors,new Set([1])).after,'窗外◊的灯。')
    for(const item of neighbors)assert.equal(api.pkHiddenSnippet(closely,item,neighbors,every).after,'窗外的灯。')
    const wide='🐦\u200b'+'\ufeff'.repeat(3000)+'风\u200b雨\u200b'.repeat(9)+'\n\ufeff'
    const runs=scan(wide).issues.filter(api.pkCanPickHidden)
    for(const row of runs){
      const output=api.pkHiddenSnippet(wide,row,runs,new Set(runs.map(x=>x.from)))
      assert(!/[\u200b\ufeff\n]/u.test(output.left+output.right+output.after))
      assert(!output.after.includes('◊'))
      assert(output.after.isWellFormed())
    }
    const selected=new Set([3,6])
    const plan=api.pkHiddenChanges(raw,items,selected)
    assert.equal(Array.from(plan).reverse().reduce((s,x)=>s.slice(0,x.from)+s.slice(x.to),raw),raw.replace('\u200b\u200b','').replace('\ufeff',''))
    assert.equal(api.pkHiddenChanges(raw,items,new Set()),null)
    assert.equal(api.pkHiddenChanges(raw,items,new Set([2,6])),null)
    assert.equal(api.pkHiddenChanges(raw,[...items].reverse(),selected),null)
    assert.equal(api.pkHiddenChanges(raw.replace('\u200b','书'),items,selected),null)
    assert.equal(api.pkHiddenChanges('\u00ad',[{kind:'hidden',info:'U+200B',from:0,to:1}],new Set([0])),null)
    const sample={...tab,draftId:23,draftStatus:'draft',savedContent:'原稿'}
    const original=env.Y
    env.Y={getState:()=>({activeTabId:sample.id,tabs:[sample]})}
    const snapshot={id:23,source:raw,view:editor,baseline:sample.savedContent}
    const commit=()=>api.pkHiddenEdit(session,ref,sample,23,snapshot,items,selected)
    body=raw+'新';assert(!commit())
    body=raw
    editor.composing=true;assert(!commit());editor.composing=false
    editor.state.readOnly=true;assert(!commit());editor.state.readOnly=false
    sample.draftStatus='finalized';assert(!commit());sample.draftStatus='draft'
    env.pkWritingBodies.set(tab.id,1);assert(!commit());env.pkWritingBodies.clear()
    current=null;assert(!commit());current=session
    sample.savedContent='稿件已变';assert(!commit());sample.savedContent='原稿'
    let flushed=0
    env.pkFlushBodies=id=>{assert.equal(id,tab.id);flushed++}
    assert(commit())
    assert.equal(flushed,1)
    const event=jumps.pop()
    assert.equal(event.userEvent,'input.removeHidden')
    assert.equal(event.annotations,'full')
    assert.deepEqual(event.changes,plan)
    body=source
    env.Y=original
    delete env.pkFlushBodies
  }
  const n=jumps.length
  changed=true;assert.equal(api.pkProseSelect(ref,tab,source,rows.issues[0]),false);changed=false
  body+='有修改';assert.equal(api.pkProseSelect(ref,tab,source,rows.issues[0]),false)
  editor.composing=true;assert.equal(api.pkReadProse(ref,tab),null)
  assert.equal(api.pkCopySource(ref,tab),null)
  assert.equal(jumps.length,n)
  editor.composing=false;tab.draftId=23
  tab.savedContent=prior+'\n尾声。'
  body=prior+'\n新一版尾声。'
  const comparison=await api.pkCompareDraft(session,ref,tab,2,23)
  assert.equal(comparison.changed,false)
  assert.equal(comparison.changes[0].after,'新一版尾声。')
  assert.equal(comparison.changes[0].before,'尾声。')
  assert(comparison.canRestore)
  const apply=valid=>api.pkRestoreChange(session,ref,tab,2,23,comparison,comparison.changes[0],valid)
  let valid=true
  const dropped=apply(()=>valid)
  valid=false
  await assert.rejects(dropped,/CHANGED/)
  const pending=apply(()=>true)
  body+='x'
  await assert.rejects(pending,/CHANGED/)
  body=body.slice(0,-1)
  editor.state.readOnly=true
  await assert.rejects(apply(()=>true),/CHANGED/)
  editor.state.readOnly=false
  editor.composing=true
  await assert.rejects(apply(()=>true),/CHANGED/)
  editor.composing=false
  assert.equal(jumps.length,n)
  await apply(()=>true)
  assert.equal(jumps.at(-1).changes.insert,'尾声。')
  assert.equal(jumps.at(-1).annotations,'full')
  assert.equal(jumps.at(-1).userEvent,'input.restore')
  tab.savedContent='先前保存的内容'
  await assert.rejects(apply(()=>true),/CHANGED/)
  assert((await api.pkCompareDraft(session,ref,tab,2,23)).changed)
  await assert.rejects(api.pkCompareDraft(session,ref,tab,1,23),/CHANGED/)
  await assert.rejects(api.pkCompareDraft(session,ref,tab,2,22),/CHANGED/)
  const late=api.pkCompareDraft(session,ref,tab,2,23)
  body+='修改'
  await assert.rejects(late,/CHANGED/)
  const moved=api.pkCompareDraft(session,ref,tab,2,23)
  current={};await assert.rejects(moved,/CHANGED/);current=session
  const combine=(base,a,b,choices=[])=>api.pkDraftResolution(api.pkDraftPlan(base,a,b),choices)
  assert.equal(combine('一\n二\n三','壹\n二\n三','一\n二\n叁'),'壹\n二\n叁')
  assert.equal(combine('一\n二','壹\n二','一\n贰'),'壹\n贰')
  assert.equal(combine('一\n二','一\n新\n二','一\n另\n二'),null)
  assert.equal(combine('一\n二','一\n新\n二','一\n另\n二',['local']),'一\n新\n二')
  assert.equal(combine('一\n二','一\n二\n新','一'),null)
  assert.equal(combine('一\n二','一\n二\n新','一',['remote']),'一')
  assert.equal(combine('一\n二\n三','壹\n二\n叁','①\n二\n③',['local','remote']),'壹\n二\n③')
  assert.equal(combine('一\n二\n三','壹\n二\n叁','①\n二\n③',['local']),null)
  assert.equal(combine('一\n二','一\n二',''), '')
  env.pkFlushBodies=()=>{}
  tab.savedContent='起始内容。\n尾声。'
  body='起始内容。\n本地结尾。'
  const conflict=await api.pkCompareDraft(session,ref,tab,2,23)
  const applyPlan=()=>api.pkApplyDraftPlan(session,ref,tab,2,23,conflict,[],()=>true)
  assert.equal(conflict.plan.conflicts.length,0)
  const reopen=applyPlan();current={}
  await assert.rejects(reopen,/CHANGED/);current=session
  env.pkWritingBodies.set(tab.id,1)
  await assert.rejects(applyPlan(),/CHANGED/)
  env.pkWritingBodies.delete(tab.id)
  tab.savedContent+='。'
  await assert.rejects(applyPlan(),/CHANGED/)
  tab.savedContent=conflict.baseline
  const earlierRead=env.H.invokeWithProjectSession
  env.H.invokeWithProjectSession=async(...args)=>({...await earlierRead(...args),content:'再更新一次。'})
  await assert.rejects(applyPlan(),/CHANGED/)
  env.H.invokeWithProjectSession=earlierRead
  const split=s=>s===''?[]:s.split('\n')
  const roundTrip=(from,to)=>{
    const changes=api.pkDraftChanges(from,to)
    const groups=api.pkDraftGroups(changes)
    assert.equal(groups.get('all'),changes)
    let grouped=0
    for(const kind of ['add','remove','change']){
      const list=changes.filter(row=>row.kind===kind)
      assert.equal(groups.has(kind),list.length>0)
      if(!list.length)continue
      const filtered=groups.get(kind)
      assert.equal(filtered.length,list.length)
      for(const [index,item] of list.entries())assert.equal(filtered[index],item)
      grouped+=filtered.length
    }
    assert.equal(grouped,changes.length)
    let a=split(from),b=split(to),i=0,j=0
    for(const change of changes){
      assert.deepEqual(a.slice(i,change.i),b.slice(j,change.j))
      assert.equal(a.slice(change.i,change.x).join('\n'),change.before)
      assert.equal(b.slice(change.j,change.y).join('\n'),change.after)
      assert.equal(to.slice(change.from,change.to),change.after)
      assert(change.from>=0&&change.to<=to.length)
      const {changes:spec,selection}=api.pkRestoreSpec(to,change)
      const expected=b.slice(0,change.j).concat(a.slice(change.i,change.x),b.slice(change.y)).join('\n')
      assert.equal(to.slice(0,spec.from)+spec.insert+to.slice(spec.to),expected)
      assert.equal(expected.slice(selection.anchor,selection.head),change.before)
      assert(spec.from>=0&&spec.to>=spec.from&&spec.to<=to.length&&selection.anchor>=0&&selection.head<=expected.length)
      const parts=api.pkTextParts(change.before,change.after)
      assert.equal(parts.prefix+parts.before+parts.suffix,change.before)
      assert.equal(parts.prefix+parts.after+parts.suffix,change.after)
      assert(!/[\uD800-\uDBFF]$/u.test(parts.prefix)&&!/^[\uDC00-\uDFFF]/u.test(parts.suffix))
      i=change.x;j=change.y
    }
    assert.deepEqual(a.slice(i),b.slice(j))
  }
  let seed=4
  const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
  const line=()=>[' ','',prior,'雨。','雨。','风。','🐦🐟','🐦🐠','鸟🐣','🐢🐣'][next(10)]
  const sample=()=>Array.from({length:next(40)},line).join('\n')
  for(let i=0;i<600;i++){
    const a=sample(),b=sample()
    roundTrip(a,b)
    assert.equal(combine(a,a,b),b)
    assert.equal(combine(a,b,a),b)
    assert.equal(combine(a,b,b),b)
    if(i<160){
      const c=sample()
      const local=api.pkDraftPlan(a,b,c),remote=api.pkDraftPlan(a,c,b)
      assert.equal(local.conflicts.length,remote.conflicts.length)
      assert.equal(api.pkDraftResolution(local,local.conflicts.map(()=>'local')),api.pkDraftResolution(remote,remote.conflicts.map(()=>'remote')))
    }
  }
  for(const a of ['','甲','甲\n','\n乙','甲\n\n','甲\n乙','\n'])for(const b of ['','甲','\n','乙','\n乙','甲\n','甲\n乙'])roundTrip(a,b)
  roundTrip('雨\n'.repeat(2500),'雪\n'.repeat(2500))
  roundTrip('甲🐦\n乙\n丙','甲🐤\n丙\n')
  assert.equal(api.pkDraftChanges('甲\n乙','甲\n乙').length,0)
  const clean=scan('夜里他望着窗外。'.repeat(12000))
  assert.equal(clean.issues.length,0)
  console.log('Manuscript checks OK: live text, paired dialogue, repeats, hidden characters, provider-free previous chapter, stale editor, IME, exact UTF-16 selection')
}

