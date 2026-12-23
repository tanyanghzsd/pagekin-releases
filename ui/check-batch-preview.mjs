import assert from 'node:assert/strict'
import vm from 'node:vm'

// Run the real start handler. Verify the preflight fetches the live range,
// even if the earlier advisory preview saw different chapter coverage.
export async function checkBatchPreview(read){
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const section=(a,b)=>{
    const start=app.indexOf(a),end=app.indexOf(b,start+1)
    assert(start>=0&&end>start,a)
    return app.slice(start,end)
  }
  const session={projectPath:'test',leaseId:'lease'}
  const noop=()=>{},state=[],rangeCalls=[],created=[],checked=[]
  let index=0,response={},live=true,next=6
  const models=[{id:'writer'}],modelStore={models}
  const env={
    W:{useState:initial=>{
      const key=index++
      if(!(key in state))state[key]=typeof initial==='function'?initial():initial
      return [state[key],v=>state[key]=v]
    },useEffect:noop},
    X:f=>f({currentProject:{novelConfig:{wordsPerChapter:2200}}}),P:f=>f({text:x=>x,locale:'zh-CN'}),
    zx:Object.assign(f=>f(modelStore),{getState:()=>modelStore}),Lx:()=>({modelId:'writer'}),lx:noop,
    RY:(_,id)=>id,HY:()=>null,IY:()=>true,LY:(_,id)=>id,MY:async()=>({next,gaps:[]}),
    d9:{getState:()=>({startWorkflow:w=>created.push(w),getResourceConflict:()=>null,addLog:noop})},
    Q:()=>session,$:s=>live&&s===session,poCall:async(s,q)=>{
      assert.equal(s,session)
      rangeCalls.push([q.action,q.start,q.count]);return response
    },
    FY:async(_,rows)=>{checked.push(Array.from(rows,r=>r.chapterNumber));return {findings:[],exemptions:[]}},
    Ij:async()=>({ok:true}),xH:x=>x,I:(_,e)=>String(e),U:()=>'',v:()=>'',bF:3000,yF:20000
  }
  const dialog=vm.runInNewContext([
    section('function xF(e){if(e===``||e==null)','function CF(e)'),
    section('function pH(e){let t=Math.trunc','function mH('),
    section('function Ene({isOpen:e,startChapterNumber:t,onClose:n})','function Dne('),'Ene'
  ].join('\n'),env)
  const render=()=>{index=0;return dialog({isOpen:true,startChapterNumber:6,onClose:noop})}
  render().setChapterCount(1000)
  response={missing:998,firstMissing:7,rows:[{chapterNumber:6},{chapterNumber:11}]}
  await render().handleStart()
  assert.deepEqual(rangeCalls,[['batchRange',6,1000]])
  assert.match(render().error,/第7章/)
  assert.equal(created.length,0)
  response={...response,canFill:true,enabled:true,firstOutside:81}
  await render().handleStart()
  assert.match(render().error,/第 81 章/)
  assert.equal(created.length,0)
  response.firstOutside=null
  response.occupied=[10,11]
  await render().handleStart()
  assert.match(render().error,/第 10 章已有稿件/)
  assert.equal(created.length,0)
  assert.equal(checked.length,0)
  response.occupied=[]
  await render().handleStart()
  assert.deepEqual(checked,[[6,11]])
  assert.equal(created.length,1)
  assert.equal(created[0].chapterCount,1000)
  assert.equal(created[0].startChapterNumber,6)
  // The book advances while its finalization confirmation is on screen.
  render().setCompletionMode('auto_finalize')
  await render().handleStart()
  assert.equal(render().confirmingAutoFinalize,true)
  next=8
  await render().handleStart()
  assert.equal(created.length,1)
  assert.equal(render().start,8)
  assert.equal(render().confirmingAutoFinalize,false)
  assert.match(render().error,/第 6 章.*第 8 章/)
  await render().handleStart()
  await render().handleStart()
  assert.equal(created.length,2)
  assert.equal(created[1].startChapterNumber,8)
  render().setCompletionMode('draft_review')
  live=false
  await render().handleStart()
  assert.equal(created.length,2)
  console.log('Batch preflight OK: single range IPC, first missing, book end, sparse coverage, stale project')
}

