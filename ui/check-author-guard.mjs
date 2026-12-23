import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'

// Simulate a user acting before the 120 ms body update runs. Use the actual
// callbacks, snapshot constructor and close/transition handlers from the build.
export async function checkAuthorGuard(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const part=(from,to)=>{
    const i=app.indexOf(from),j=app.indexOf(to,i+from.length)
    assert(i>=0&&j>i,from)
    return app.slice(i,j)
  }
  let id=0,closed=[],asked=[],updates=0
  const timers=new Map()
  const tab={id:'open',projectKey:'book',filePath:'draft',draftId:5,chapterNumber:1,content:'原稿',savedContent:'原稿',contentRevision:2,dirty:false}
  const state={tabs:[tab],draftLedgers:{},updateTabContent:(id,text)=>{
    assert.equal(id,tab.id)
    tab.content=text;tab.dirty=true;tab.contentRevision++;updates++
  },closeTab:id=>closed.push(id)}
  const book={projectPath:'book',leaseId:'abc'}
  const env={Y:{getState:()=>state},X8:{setState:x=>asked.push(x.closingTabId)},N:(x,y)=>x===y,Q8:()=>book,z:(x,y)=>x===y,
    W:{useCallback:f=>f,useRef:current=>({current})},D:{},E:()=>{},e:tab.id,bX:()=>{},
    setTimeout:(fn,ms)=>{assert.equal(ms,120);timers.set(++id,fn);return id},clearTimeout:key=>timers.delete(key)}
  const api=runInNewContext([
    part('const pkPendingBodies=new Map();','function pkRoutes('),
    part('function gH(e,t,n){','function _H('),
    part('function VV(e){','function UV('),
    part('function xX(e){','function SX()'),part('function pkGroupRows(','function PkCloseGroup('),
    'let '+part('se=(0,W.useRef)(null),ce=(0,W.useRef)(null),le=',';(0,W.useEffect)')+';',
    '({input:ue,flush:le,capture:HV,pending:pkPendingBodies,close:xX,closeAll:pkRequestGroup,check:pkCommitSnapshot,guard:pkProtectBatch})'
  ].join('\n'),env)
  const issues=runInNewContext(part('const pkPendingBodies=new Map();','function pkRoutes(')
    +'\n;({set:pkReportSave,watch:pkWatchSaves,issues:pkSaveIssues})',{...env})
  let count=0
  const off=issues.watch(()=>count++)
  issues.set(tab,{expected:'旧稿'},{kind:'conflict'})
  issues.set({...tab,draftId:6},{expected:'原稿'},{kind:'conflict'})
  issues.set({...tab,projectKey:'other'},{expected:'原稿'},{kind:'conflict'})
  assert.equal(count,0)
  issues.set(tab,{expected:'原稿'},{kind:'conflict'})
  assert.equal(issues.issues.get(tab.id).expected,'原稿')
  assert.equal(count,1)
  off()
  issues.set(tab,null,null)
  assert.equal(count,1)
  assert.equal(issues.issues.size,0)
  api.input('第');api.input('第一');api.input('第一句。')
  assert.equal(timers.size,1);assert.equal(updates,0)
  assert.throws(()=>api.guard('book',5,'draft','zh-CN'),/手改/)
  assert.throws(()=>api.guard('book',undefined,'draft','en-US'),/Unsaved/)
  api.guard('elsewhere',5,'draft','zh-CN');api.guard('book',6,'other','zh-CN')
  assert(app.includes('le();let o=Y.getState().tabs.find(t=>t.id===e&&t.projectKey===r);if(!o)throw Error(d(`当前草稿或项目会话已失效'))
  api.flush()
  assert.equal(timers.size,0);assert.equal(api.pending.size,0)
  assert.equal(updates,1)
  const snap=api.capture({tab,projectSession:{projectPath:'book'},chapterTitle:'标题'})
  assert.equal(snap.pagekinExpectedText,'原稿');assert.equal(snap.content,'第一句。')
  assert.equal(api.check({},snap,'zh-CN'),snap)
  tab.dirty=false
  const batch=api.check({eventSource:'batch'},snap,'zh-CN')
  assert(batch.pagekinBatch)
  assert.equal(batch.pagekinExpectedText,snap.content)
  assert(!snap.pagekinBatch)
  api.input('第二句')
  assert.throws(()=>api.check({eventSource:'batch'},snap,'zh-CN'),/手改/)
  assert.throws(()=>api.check({},snap,'zh-CN'),/正文已变/)
  assert.equal(tab.content,'第二句')
  tab.dirty=false;api.input('关页前')
  api.close(tab.id)
  assert.deepEqual(asked,[tab.id]);assert.equal(tab.content,'关页前')
  tab.dirty=false;api.input('')
  assert.deepEqual(Array.from(api.closeAll([tab.id]).targets,row=>row.id),[tab.id]);assert.equal(tab.content,'')
  assert.deepEqual(closed,[]);assert.equal(timers.size,0);assert.equal(api.pending.size,0)
  const saved=[],warnings=[],bases=[]
  let saving
  const running={projectPath:'book'}
  state.markTabSaved=id=>{assert.equal(id,tab.id);tab.dirty=false}
  state.settleTabSave=(id,s)=>{
    tab.savedContent=s.content
    tab.dirty=!!s.pkQueued||tab.content!==s.content||tab.contentRevision!==s.contentRevision
  }
  const hooks=runInNewContext([
    part('const pkPendingBodies=new Map();','function pkRoutes('),
    'let '+part('se=(0,W.useRef)(null),ce=(0,W.useRef)(null),le=',';(0,W.useEffect)')+';',
    part('let L=(0,W.useRef)(null),de=(n,i=!1)=>',',R=()=>Y.getState().tabs.find')+';',
    part('let me=async t=>{if(!i)return null;',',he=(e,t,n=!1)=>')+';',
    '({input:ue,flush:le,prepare:me,current:B,save:de,annotations:L})'
  ].join('\n'),{...env,Q:()=>running,u:{},f:true,ZS:()=>true,$:s=>s===running,t:'draft',r:'book',p:[],w:()=>{},d:x=>x,I:(_,e)=>e.message,U:()=>'',
    XJ:{draft:{readOnly:false}},A:'draft',p6:()=>true,l6:()=>({kind:'draft',id:5}),u8:s=>s.length,
    i:{id:5,chapterNumber:1,version:1,status:'draft'},Z:{warning:s=>warnings.push(s),error:s=>{throw Error(s)}},
    H:{invokeWithProjectSession:async(s,ch,id,content,words,path,expected)=>{
      assert.equal(s,running);assert.equal(ch,'db:draft-update-content')
      saved.push(content);bases.push(expected)
      if(saving)await saving
      return {success:true}
    }}})
  Object.assign(tab,{content:'尚未审稿',savedContent:'尚未审稿',dirty:false})
  hooks.input('输入后又撤销');hooks.flush()
  assert.equal(tab.dirty,true)
  hooks.input('尚未审稿');hooks.flush()
  assert.equal(tab.dirty,false)
  hooks.input('修改后立即审稿')
  const first=await hooks.prepare(running)
  assert.equal(first.body,'修改后立即审稿')
  assert.deepEqual(saved,['修改后立即审稿'])
  assert(hooks.current(first.body,first.sourceDraft),'saving unchanged body must not invalidate its own revision')
  hooks.input('第二稿')
  hooks.flush()
  const version=tab.contentRevision
  const ready=await hooks.prepare(running)
  assert.equal(tab.contentRevision,version,'do not create a revision just for saving')
  assert(hooks.current(ready.body,ready.sourceDraft))
  hooks.input('读入流程期间又有手改')
  assert(!hooks.current(ready.body,ready.sourceDraft))
  assert.equal(tab.content,'读入流程期间又有手改')
  let release
  saving=new Promise(r=>{release=r})
  const task=hooks.prepare(running)
  await new Promise(r=>setImmediate(r))
  hooks.input('保存途中继续写')
  release()
  const late=await task
  assert(!hooks.current(late.body,late.sourceDraft))
  assert.equal(tab.content,'保存途中继续写')
  assert(tab.dirty)
  assert.equal(warnings.length,2)
  saving=new Promise(r=>{release=r})
  const firstSave=hooks.save('先保存第一版',true)
  await new Promise(r=>setImmediate(r))
  hooks.input(tab.savedContent);hooks.flush()
  assert.equal(tab.dirty,true,'a write in flight must keep the edited buffer protected')
  const secondSave=hooks.save('再保存第二版',true)
  await new Promise(r=>setImmediate(r))
  assert.equal(saved.at(-1),'先保存第一版')
  release()
  await Promise.all([firstSave,secondSave])
  assert.equal(saved.at(-1),'再保存第二版')
  assert.equal(bases.at(-1),'先保存第一版')
  assert.equal(tab.savedContent,'再保存第二版');assert(!tab.dirty)
  const history=saved.length
  await hooks.save(tab.content)
  assert.equal(saved.length,history)
  saving=new Promise(r=>{release=r})
  const draftA=hooks.save('第一个请求')
  await new Promise(r=>setImmediate(r))
  const draftB=hooks.save('只保存到这里')
  const duplicate=hooks.save('只保存到这里',true)
  hooks.input('还不想保存的文字')
  release()
  await Promise.all([draftA,draftB,duplicate])
  assert.deepEqual(saved.slice(history),['第一个请求','只保存到这里'])
  assert.equal(tab.savedContent,'只保存到这里')
  assert.equal(tab.content,'还不想保存的文字')
  assert(tab.dirty)
  const undoDuringSave=hooks.save(tab.content,true)
  hooks.input('改过内容');hooks.flush()
  hooks.input('还不想保存的文字');hooks.flush()
  await undoDuringSave
  assert.equal(tab.savedContent,tab.content)
  assert.equal(tab.dirty,false)
  const session={leaseId:'abc',projectPath:'book'}
  Object.assign(tab,{projectSessionLease:'abc',type:'chapter',draftStatus:'draft',dirty:true})
  let active=session,closing=tab.id,live=true,mutate
  const writing=new Map(),pending=new Map(),actions=[]
  const close=runInNewContext(part('function pkCloseTarget(','function PkCloseDraft(')+
    ';({pkCloseTarget,pkSaveAndClose})',{...env,Q8:()=>active,z:(a,b)=>a===b,X8:{getState:()=>({closingTabId:closing})},
      pkFlushBodies:key=>assert.equal(key,tab.id),pkWritingBodies:writing,pkPendingBodies:pending,
      pkSaveOpenDrafts:async()=>{tab.dirty=false;mutate();return true},CX:()=>actions.push('clear'),xX:key=>actions.push(key)})
  const target=close.pkCloseTarget(tab)
  assert(!close.pkCloseTarget({...tab,type:'config'}))
  assert(!close.pkCloseTarget({...tab,draftStatus:'archived'}))
  assert(!close.pkCloseTarget({...tab,pinned:true}))
  assert(!close.pkCloseTarget({...tab,projectSessionLease:'old'}))
  const attempt=async(fn,status)=>{
    const before={...tab}
    mutate=fn
    assert.equal(await close.pkSaveAndClose(target,()=>live),status)
    Object.assign(tab,before)
    active=session;live=true;closing=tab.id;writing.clear();pending.clear()
  }
  await attempt(()=>{active={...session}},'stale')
  await attempt(()=>{closing='other'},'stale')
  await attempt(()=>{tab.draftId++},'stale')
  await attempt(()=>{tab.filePath='other'},'stale')
  await attempt(()=>{tab.draftStatus='finalized'},'stale')
  await attempt(()=>{tab.dirty=true},'changed')
  await attempt(()=>{tab.content+='尾声'},'changed')
  await attempt(()=>{writing.set(tab.id,{})},'changed')
  await attempt(()=>{pending.set(tab.id,{})},'changed')
  await attempt(()=>{live=false},'failed')
  assert.deepEqual(actions,[])
  await attempt(()=>{},'ok')
  assert.deepEqual(actions,['clear',tab.id])
  // Exercise the real group-close helpers with settings, pinned pages, an
  // unrelated tab, another project lease and changes during confirmation.
  const groupEnv={...env,Q8:()=>active,z:(a,b)=>a===b,$:s=>s===session,
    pkClosedEntry:()=>null,
    pkFlushBodies:()=>{},pkWritingBodies:writing,pkPendingBodies:pending,
    document:{querySelectorAll:()=>[]},hS:key=>actions.push('discard-'+key)}
  const groups=runInNewContext(part('function pkUserClose(','function pkCanReopen(')+part('function pkGroupRows(','function PkCloseGroup(')+
    ';({request:pkRequestGroup,snapshot:pkGroupSnapshot,finish:pkFinishGroup})',groupEnv)
  const clean={...tab,id:'clean',draftId:4,dirty:false,content:tab.savedContent}
  const pinned={...tab,id:'pinned',pinned:true,dirty:true}
  const config={id:'setup',type:'config',projectKey:'book',dirty:true}
  const other={...tab,id:'unrelated',dirty:true}
  const seed=[clean,tab,pinned,config,other]
  state.tabs=seed
  actions.length=0
  const group=groups.request([clean.id,tab.id,pinned.id,config.id,tab.id])
  assert.deepEqual(Array.from(group.targets,x=>x.id),[clean.id,tab.id,config.id])
  assert(!group.targets.some(row=>'content' in row))
  assert(!groups.finish(group))
  const confirm=groups.snapshot(group)
  const refuse=()=>{
    assert(!groups.finish(group,confirm))
    assert.deepEqual(closed,[])
    assert.deepEqual(actions,[])
  }
  active={...session};refuse();active=session
  pending.set(clean.id,()=>{});refuse();pending.clear()
  writing.set(tab.id,{});refuse();writing.clear()
  const originalLedger=state.draftLedgers
  state.draftLedgers={new:'other'};refuse();state.draftLedgers=originalLedger
  for(const patch of [{content:'补写'},{pinned:true},{projectKey:'old'},{projectSessionLease:'old'},
    {draftId:9},{draftStatus:'finalized'},{filePath:'new'},{type:'config'},{chapterNumber:99}]){
    state.tabs=[clean,{...tab,...patch},config]
    refuse()
  }
  state.tabs=[clean,config];refuse()
  state.tabs=seed
  assert(groups.finish(group,confirm))
  assert.deepEqual(closed,[clean.id])
  assert.deepEqual(actions,['discard-'+tab.id,'discard-setup'])
  closed.length=actions.length=0
  const only=groups.request([tab.id,clean.id,pinned.id])
  state.tabs=[clean,{...tab,dirty:false,content:'新输入'},pinned,other]
  assert(!groups.finish(only))
  state.tabs=[clean,{...tab,dirty:false,content:tab.savedContent},pinned,other]
  assert(groups.finish(only))
  assert.deepEqual(closed,[clean.id,tab.id])
  assert.deepEqual(actions,[])
  closed.length=0
  assert.equal(groups.request([clean.id,pinned.id]),null)
  assert.deepEqual(closed,[clean.id])
  console.log('Group close OK: deferred clean tabs, selected scope, group identity, discard confirmation, ledger, writes, pinned pages and clean path')
  console.log('Author guards OK: debounced body, final input, empty body, single and multiple close, pending writes, tab identity, snapshot, conflicting edits, batch bypass')
}

