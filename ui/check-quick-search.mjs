import assert from 'node:assert/strict'
import vm from 'node:vm'

export async function checkQuickSearch(read){
  const text=read('dist/assets/App-DTF5x-a2.js').toString('utf8')
  const part=(a,b)=>{
    const i=text.indexOf(a),j=text.indexOf(b,i)
    assert(i>=0&&j>i,a)
    return text.slice(i,j)
  }
  const session={},card={name:'林溪',characterId:'person-1',role:'主角',background:'修复师'}
  const state={dataProjectSession:session,characters:[card,{...card,characterId:'person-2',background:'摆渡人'}],setSelectedId(id){this.selectedId=id}}
  let opened=0,active=session,after
  const api=vm.runInNewContext(part('function pkChapterNumber(','function poDifferences(')+
    part('function aA(e,t){return{...t,group:e}}','function pkUseResults(')+';({pkChapterNumber,pkSearchIndex,pkLookup,pkCastItems})',
    {I9:role=>({zhCN:role}),Z9:c=>c.characterId,Gb:job=>{after=job},$:s=>s===active,z:(x,y)=>x===y,x8:()=>opened++,
      fS:{getState:()=>state,setState:obj=>Object.assign(state,obj)}})
  const fixtures={'第十二章':12,'第三百零二章':302,'第〇〇六章':6,'第２３章':23,'CH. 43':43,'Chapter 18':18,'两千零一十':2010,'一千九百九十九':1999,'一百二':null,'第零章':null,'十一月':null,'十十':null,'一百零十':null,'八零后':null}
  for(const [value,n] of Object.entries(fixtures))assert.equal(api.pkChapterNumber(value),n,value)
  const {pkIndexMove,pkIndexScroll,pkIndexEdge,pkIndexEntry}=vm.runInNewContext(
    part('function pkIndexMove(','function PkChapterIndex(')+';({pkIndexMove,pkIndexScroll,pkIndexEdge,pkIndexEntry})')
  const here={scrollTop:14661,clientHeight:429}
  assert.equal(pkIndexEdge(487,here),-1)
  assert.equal(pkIndexEdge(488,here),0)
  assert.equal(pkIndexEdge(503,here),1)
  assert.equal(pkIndexEntry(here,488,983),489)
  assert.equal(pkIndexEntry(here,496,983),496)
  assert.equal(pkIndexEntry(here,982,983),489)
  const place={top:508,scroll:14661}
  const refreshed=Array.from({length:980},(_,i)=>({number:i+20}))
  assert.equal(pkIndexScroll(refreshed.slice(3),place),14661-90)
  assert.equal(pkIndexScroll(refreshed.slice(500),place),14661)
  for(const length of [0,1,79,80,81,983,10001]){
    for(const height of [29,59,60,425,800]){
      const move=(key,i)=>pkIndexMove(key,i,length,height)
      assert.equal(move('ArrowDown',length),null)
      assert.equal(move('Enter',0),null)
      if(!length)continue
      assert.equal(move('ArrowDown',length-1),length-1)
      assert.equal(move('ArrowUp',0),0)
      assert.equal(move('End',0),length-1)
      assert.equal(move('Home',length-1),0)
      for(const i of [0,Math.floor(length/2),length-1]){
        const next=move('PageDown',i),prior=move('PageUp',i)
        assert(i===length-1?next===i:next>i&&next<length)
        assert(i===0?prior===i:prior<i&&prior>=0)
      }
    }
  }
  console.log('Directory keys OK: clipped rows, updated filters, 0 to 10001 chapters and 29 to 800 px')
  const cast=api.pkCastItems(state.characters,session,zh=>zh)
  const items=[{group:'stage',label:'正文'},...Array.from({length:1000},(_,i)=>({group:'chapter',chapter:i+1,label:'第 '+(i+1)+' 章 · '+(i?'风雪':'林溪的信'),meta:i===49?'待审稿':'待写'})),...cast,{group:'action',label:'打开《２号书》',keywords:'新作'}]
  const find=(q,mode='all')=>api.pkLookup(items,q,mode)
  assert.equal(find('第八百零一章')[0].chapter,801)
  assert.equal(find('待审稿')[0].chapter,50)
  assert.equal(find('第  ５００ 章')[0].chapter,500)
  assert.equal(find('2号书')[0].group,'action')
  assert.equal(find('新作').length,1)
  assert.equal(find('林溪','chapters').length,1)
  assert.equal(find('林溪')[0],cast[0])
  assert.equal(find('林溪')[1],cast[1])
  // Simulate a mounted palette, then change the roster and switch books.
  // Count normalization calls to check the memoization without timing assertions.
  const hooks=[],translate=zh=>zh
  let slot=0,normalizations=0
  const W={useMemo(create,deps){
    const i=slot++,prior=hooks[i]
    if(prior&&deps.length===prior.deps.length&&deps.every((x,n)=>Object.is(x,prior.deps[n])))return prior.result
    const result=create()
    hooks[i]={result,deps}
    return result
  }}
  const mockCast={...state,loaded:true}
  const lookup=vm.runInNewContext(part('function pkSearchIndex(','function pkUseCastJump(')+';pkUseResults',{
    W,fS:select=>select(mockCast),$:s=>s===active,I9:role=>({zhCN:role}),Z9:c=>c.characterId,
    pkChapterNumber:api.pkChapterNumber,aA:(group,item)=>({...item,group}),oA:['stage','chapter','reference','action'],
    cA:text=>{normalizations++;return text.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')}
  })
  const options=[...items.filter(x=>x.group!=='reference'),{group:'reference',id:'characters',label:'角色名单'}]
  const search=(text,pool=options,mode='all')=>{slot=0;return lookup(pool,text,mode,translate)}
  assert.equal(search('').length,options.length)
  assert.equal(normalizations,1)
  assert.equal(search('林溪')[0].id,cast[0].id)
  const afterFirst=normalizations
  for(const term of ['林','林溪','风雪','待审稿','第９９９章','Chapter 17','新作','２号书']){
    const results=search(term)
    assert.deepEqual(Array.from(results,r=>r.id||r.label),Array.from(find(term),r=>r.id||r.label))
  }
  assert.equal(normalizations,afterFirst+8)
  mockCast.characters=[{...card,name:'陆桥'}]
  assert.equal(search('林溪').length,1)
  assert.equal(search('陆桥')[0].label,'陆桥')
  mockCast.loadingProjectSession=session
  assert.equal(search('陆桥').length,0)
  const other=[{group:'chapter',label:'第 1 章 · 港湾',pkTitle:'港湾',chapter:1,meta:'待写',keywords:'已暂存 saved'}]
  const stale=api.pkSearchIndex(options)
  assert.equal(api.pkLookup(other,'风雪','chapters',stale).length,0)
  assert.equal(search('港湾',other,'chapters')[0],other[0])
  assert.equal(search('已暂存',other,'chapters')[0],other[0])
  const changed=[{...other[0],pkTitle:'春分',label:'第 1 章 · 春分',meta:'定稿',keywords:''}]
  for(const term of ['港湾','已暂存','待写'])assert.equal(search(term,changed,'chapters').length,0)
  assert.equal(search('定稿',changed,'chapters')[0],changed[0])
  search('',changed,'chapters')
  assert(!hooks.some(h=>h.result?.entries&&h.result?.items))
  console.log('Palette index OK: reused across 8 queries, rebuilt on rename, status, cast and book changes, clear on empty query')
  assert.ok(cast[1].label.includes('摆渡人'))
  cast[1].run();active={};after();assert.equal(opened,0)
  active=session;cast[1].run();state.loadingProjectSession=session;after();assert.equal(opened,0)
  state.loadingProjectSession=null;cast[1].run();after();assert.equal(opened,1)
  assert.equal(state.selectedId,'person-2')
  assert.equal(state.pkJump.id,state.selectedId)
  const {pkDirtyPlaces,o6}=vm.runInNewContext(part('var r6={"character-editor-drafts"','var s6=')+
    part('function pkDirtyPlaces(','function pkVisitDirty(')+';({pkDirtyPlaces,o6})')
  const ledgers={config:JSON.stringify({projects:[{projectKey:'book'}]}),'character-editor-drafts':JSON.stringify({projects:[{projectKey:'other'},{projectKey:'book'}]}),'chapter-card-editor':JSON.stringify({projects:[{projectKey:'book'}]})}
  const tabs=[{id:'settings',type:'config',projectKey:'book',dirty:true},{id:'chapter',type:'chapter',projectKey:'book',name:'第6章',chapterNumber:6,content:'private',dirty:true},{id:'other',type:'chapter',projectKey:'other',dirty:true}]
  for(const path of ['book','other','closed']){
    const dirty=pkDirtyPlaces(tabs,ledgers,path)
    assert.equal(dirty.length,o6(tabs,ledgers,path))
    assert(!JSON.stringify(dirty).includes('private'))
  }
  assert.equal(pkDirtyPlaces(tabs,ledgers,'book').length,4)
  const book={leaseId:'lease',projectPath:'book'}
  const one={...tabs[1],draftId:81,savedContent:'original',draftStatus:'draft',projectSessionLease:'lease'}
  const two={...one,id:'other-draft',draftId:82,chapterNumber:5,draftStatus:'reviewed'}
  const docs=[tabs[0],one,two,tabs[2],{...one,id:'final',draftId:83,draftStatus:'finalized'}]
  const pending=pkDirtyPlaces(docs,ledgers,'book').filter(row=>row.canSave)
  assert.deepEqual(Array.from(pending,row=>row.draft),[81,82])
  const saves=[],issues=new Map(),registry=new Map()
  let current=book,composing=false
  const methods=vm.runInNewContext(part('var r6={"character-editor-drafts"','var s6=')+
    part('function pkDirtyPlaces(','function pkVisitDirty(')+part('function pkDraftFlags(','function PkDirtyMenu(')
    +';({pkSaveOpenDrafts,pkDraftFlags,pkSaveOnLeave})',{document:{querySelectorAll:()=>[{getClientRects:()=>[{}]}]},
      P:{getState:()=>({text:zh=>zh})},
      Ud:{findFromDOM:()=>({composing})},v6:registry,pkSaveIssues:issues,Q8:()=>current,z:(a,b)=>a===b,
      Y:{getState:()=>({tabs:docs,draftLedgers:ledgers})},pkFlushBodies:()=>{}})
  for(const row of [one,two])registry.set('tab:'+row.id,{projectKey:'book',type:'chapter',tabId:row.id,
    saveOpenDraft:async()=>{saves.push(row.id);if(row===two)throw Error('changed')}})
  const save=()=>methods.pkSaveOpenDrafts(book,pending)
  current={...book};assert(!await save());current=book
  composing=true;assert(!await save());composing=false
  two.projectSessionLease='renewed';assert(!await save());two.projectSessionLease='lease'
  two.draftId++;assert(!await save());two.draftId--
  issues.set(two.id,{draftId:82,expected:'original',kind:'conflict'})
  assert(!await save())
  assert.equal(saves.length,0)
  assert(await methods.pkSaveOpenDrafts(book,[pending[0]]))
  issues.clear()
  assert(!await save())
  assert.deepEqual(saves,[one.id,one.id,two.id])
  const editors=[...registry.values()]
  const config={type:'config',save:async()=>saves.push('config')}
  const castEditor={type:'character',save:async()=>saves.push('cast')}
  const leave=()=>methods.pkSaveOnLeave(new Set([config,...editors,castEditor]))
  saves.length=0
  await assert.rejects(leave,/changed/)
  assert.deepEqual(saves,['config',one.id,two.id])
  saves.length=0
  two.projectSessionLease='other'
  await assert.rejects(leave,/页面已变化/)
  two.projectSessionLease='lease'
  issues.set(one.id,{draftId:81,expected:'original',kind:'conflict'})
  await assert.rejects(leave,/已存稿有更新/)
  issues.clear()
  assert.deepEqual(saves,['config','config'])
  editors[1].saveOpenDraft=async()=>{saves.push(two.id)}
  saves.length=0
  await leave()
  assert.deepEqual(saves,['config',one.id,two.id,'cast'])
  assert(!text.includes('testSaves')&&!text.includes('Z:/fixture/'))
  console.log('Quick search OK: 1000 chapters, Chinese numbers, titles, stages, names, duplicate identity and stale sessions')
}
