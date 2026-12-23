import assert from 'node:assert/strict'
import vm from 'node:vm'

export function checkReadingPlace(read){
  const text=read('dist/assets/App-DTF5x-a2.js').toString('utf8')
  const start=text.indexOf('const pkPlaces=new Map(),pkUndo=new Map()')
  const end=text.indexOf('function pkPlaceFrame(',start)
  assert(start>0&&end>start)
  const session={leaseId:'one',projectPath:'book'}
  const tab={id:'draft',filePath:'draft-path',draftId:57,projectKey:'book',draftStatus:'draft'}
  let live=session
  const test=vm.runInNewContext(text.slice(start,end)+';({pkUndo,pkKeepUndo,pkUndoField})',{
    Q8:()=>live,Y:{getState:()=>({tabs:[tab]})},N:(a,b)=>a===b,QT:{createF:()=>null}
  })
  const body='旧港的雾里，塔钟响了一声。'
  const doc={length:body.length,eq:d=>d.value===body}
  const original={isolated:true}
  let weight=56,effects=[]
  const field=()=>({done:[{effects,changes:{iterChanges:f=>f(0,0,0,weight)}}],undone:[],isolate:()=>original})
  const view={state:{field,doc}}
  const remember=()=>test.pkKeepUndo(tab.id,session,tab,view)
  const restore=(text=body)=>test.pkUndoField(tab.id,tab.filePath,{doc:{value:text}})
  remember();assert.equal(restore(),original)
  assert.equal(restore(body.replace('一','二')),null)
  assert.equal(restore(),null)
  remember();live={...session,leaseId:'other'};assert.equal(restore(),null);live=session
  remember();tab.draftId++;assert.equal(restore(),null);tab.draftId--
  remember();tab.draftStatus='finalized';assert.equal(restore(),null);tab.draftStatus='draft'
  view.composing=true;remember();assert.equal(restore(),null);view.composing=false
  view.state.readOnly=true;remember();assert.equal(restore(),null)
  view.dom={classList:{contains:name=>name==='pl-multiple'}}
  remember();assert.equal(restore(),original)
  tab.draftStatus='finalized';remember();assert.equal(restore(),null)
  tab.draftStatus='draft';view.state.readOnly=false
  effects=[{}];remember();assert.equal(restore(),null);effects=[]
  weight=1000001;remember();assert.equal(restore(),null)
  weight=15
  for(let i=1;i<=18;i++)test.pkKeepUndo('tab'+i,session,tab,view)
  assert.equal(test.pkUndo.size,12)
  assert(!test.pkUndo.has('tab1')&&test.pkUndo.has('tab18'))
  weight=900000
  for(let i=1;i<=12;i++)test.pkKeepUndo('heavy'+i,session,tab,view)
  assert.equal(test.pkUndo.size,4)
  assert(text.includes('function x6(e){pkPlaces.delete(e.id);pkUndo.delete(e.id);pkSaveIssues.delete(e.id);v6.delete('))
  assert(text.includes('if(t.currentProject&&!z(B(t.currentProject),n)){pkPlaces.clear();pkUndo.clear();pkSaveIssues.clear();for(const job of pkMergeJobs.values())job.discard();X8.setState({mergeChoices:{}})}'))
  console.log('Reading place OK: exact content, tab close, project lease, changed draft, IME and bounded native undo')
}
