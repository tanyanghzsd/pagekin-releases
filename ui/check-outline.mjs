import assert from 'node:assert/strict'
import vm from 'node:vm'

export function outlineParts(app){
  const start=app.indexOf('function poCall(session,args)')
  const end=app.indexOf('function pagekinRunning(runs, session, chapter)',start)
  assert(start>0&&end>start)
  return app.slice(start,end)
}

export async function checkOutline(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const main=read('dist-electron/main.js').toString()
  assert(app.includes('if(!h)await poAuto(s,c,n,false,!!l.params.autoFillBlueprints)'))
  assert(app.includes('await poAuto(s,c,n,true);await H.invokeWithProjectSession(p,`generation:confirm-batch-finalization`'))
  assert(app.includes('if(!failed.length)await poAfter(n,i,e.chapterNumber)'))
  assert(app.includes('if(u)y=await poForDraft(o,y,this.resumeHandle,g);'))
  assert(app.includes('TV(e,t){let n=[poSceneItem(t.scenePlan),'))
  assert(app.includes('if(!poFilling&&(await H.invokeWithProjectSession(s,`db:blueprint-get-all`'))
  assert(app.includes('return poBatchFill(i,a,d,n,s,t)'))
  assert(app.includes('jsx)(PoPanel,{board:a})')&&app.includes('jsx)(PoPanel,{batch:true'))
  assert(main.includes('poGuardWrite(f(),"range",t)')&&main.includes('if(t.pagekinOutline)return e.outline(t.pagekinOutline)'))
  assert(read('dist/assets/studio/outline.css').toString().includes('.po-panel'))
  const plan=vm.runInNewContext(app.slice(app.indexOf('function Fx(e){return e.purposes'),app.indexOf('var Rx=null,'))
    +'\n'+app.slice(app.indexOf('function pkPlanState('),app.indexOf('function Pre({isOpen:e,'))+'\npkPlanState')
  assert.equal(plan({loaded:false}),null)
  const models=[{id:'g',purposes:['generation']},{id:'e',purposes:['embedding']}]
  for(const [planning,defaultModelId,allowed] of [
    ['g',null,true],[null,'g',true],['disabled','g',true],['e','e',false],[null,null,false],['disabled',null,false]
  ])assert.equal(plan({loaded:true,models,stageModelIds:{planning,review:'g'},defaultModelId}),allowed)
  const {pkPlanRange:range,pkPlanConfirm:confirm}=vm.runInNewContext(
    app.slice(app.indexOf('function pkPlanRange('),app.indexOf('async function $Q(e,t)'))+';({pkPlanRange,pkPlanConfirm})')
  const english=(_,en)=>en
  assert.equal(range(english,10000,20,17,'front','append',5).count,4)
  assert.equal(range(english,10000,20,17,'full','append',1).label,'Chapters 17–20')
  assert.equal(range(english,10000,20,21,'full','full',1).count,20)
  assert.equal(range(english,10000,20,21,'front','full',1).label,'Chapter 1')
  assert.equal(range(english,10000,20,17,'range','full',0,19,20).count,2)
  assert.match(confirm(english,{startChapter:1,count:4}),/chapters 1–4/)
  for(const args of [
    [20,21,'front','append',5],[20,1,'front','append',0],[20,1,'front','append',1.2],
    [20,17,'range','append',1,16,19],[20,17,'range','full',1,0,20],[20,17,'range','full',1,18,17],
    [20,17,'range','append',1,17,21],[20000,1,'full','append',1],[20,1,'front','append',10001]
  ])assert(range(english,10000,...args).error)
  const preview=app.slice(app.indexOf('function pkBatchSummary('),app.indexOf('function PkBatchPreview('))
  const summary=vm.runInNewContext(preview+';pkBatchSummary')
  const sample={start:8,count:4,total:50,missing:2,firstMissing:9,blocked:[],enabled:false,canFill:false}
  assert.equal(summary(sample,true,2500,x=>x).warning,false)
  const local=summary(sample,false,2500,x=>x)
  assert(local.warning&&local.label.includes('2 / 4')&&local.notices[0].includes('第 9 章'))
  assert(summary({...sample,blocked:[10],canFill:true},true,2000,x=>x).warning)
  assert(summary({...sample,total:9,enabled:true,firstOutside:10},true,2000,(_,en)=>en).notices.join('').includes('ends at chapter 9'))
  assert(app.includes('E=await poCall(t,{action:"batchRange",start:s,count:y}),D=E.rows'))
  assert(!app.includes('E=Array.from({length:y},(e,t)=>s+t),D=await Promise.all(E.map'))
  const session={leaseId:'active',projectPath:'book'}
  const config={models:[{id:'one',name:'planning-one'},{id:'two',name:'review-two'}],stageModelIds:{planning:'one',review:'two'}}
  let current=session
  const calls=[],events=[],writes=[],steps=[],sync=[]
  const settings={enabled:true,fill:true,audit:true,refresh:true,keep:true,repair:true,brief:''}
  const view={stamp:'s',settings,total:20,latest:5,chapters:[{n:6,title:'已有',detailed:true}],pending:{issues:[]},pendingSync:[],threads:[],promises:[],road:null}
  const scene={place:'渡口',cast:['程砺'],action:'出手',result:'解围'}
  const book={stamp:'s',bp:{keyEvents:'旧事',characters:['程砺'],title:'过考'},detail:{carry:'上章',scenes:[scene],finish:'登船'}}
  const data={settings,view,chapter:book,writing:book.detail}
  let next,tx
  const h=(tag,props,...children)=>({tag,props:props||{},children})
  const states=[],effects=[],refs=[]
  let hook=0
  const runtime={requestAnimationFrame:f=>f(),
    W:{useLayoutEffect:f=>{effects.push(f);hook++},createElement:h,Fragment:'fragment',useMemo:f=>f(),useRef:x=>refs[hook++]??={current:x},useEffect:f=>{effects.push(f);hook++},
      useState:x=>{const id=hook++;if(!(id in states))states[id]=x;return [states[id],v=>states[id]=v]}},
    X:f=>f({currentProject:session}),B:x=>x,HT:'dialog',P:Object.assign(f=>f({text:s=>s}),{getState:()=>({locale:'zh-CN'})}),
    d9:Object.assign(f=>f({activeRuns:[]}),{getState:()=>({getResourceConflict:()=>null,history:[],startWorkflow:async c=>{tx=c;c.onStarted();return 'ok'}})}),
    Q8:()=>current,z:(x,y)=>!!x&&!!y&&x.leaseId===y.leaseId,
    X7:x=>x,R:(_,s)=>s,Ix:(_,x)=>x,zx:Object.assign(f=>f(config),{getState:()=>config}),
    Vx:{emit:(k,v)=>events.push(k),on:()=>()=>{}},lx:x=>events.push(x.kind),Bx:()=> 'nonce',
    hI:span=>({steps:[1,2].map(i=>({executor:async()=>{steps.push([span.startChapter,span.count,i])}}))}),
    cC:async id=>sync.push(id),
    H:{invokeWithProjectSession:async(s,channel,args)=>{
      assert.equal(s.leaseId,'active')
      const q=args.pagekinOutline
      calls.push(q?.action||channel)
      if(channel==='generation:execute')return {outcome:{status:'completed'}}
      if(q.action==='configure'){writes.push(q.settings);return {...view,settings:q.settings}}
      if(q.action==='step')return next(q)
      return data[q.action]
    }}
  }
  const api=vm.runInNewContext(outlineParts(app)+';({poForms,poHoldEdits,poMergeForm,poGuard,poRouteModels,poRun,poAuto,poManual,poForDraft,poSceneItem,poBatchFill,poDirty,PoSheet,PoPanel})',runtime)
  let closeRequest,decisions=[],hint=0
  const guardSource=app.slice(app.indexOf('function _S(){let e=P(e=>e.text)'),app.indexOf('var vS={reference:'))
  const closeGuard=vm.runInNewContext(guardSource+';_S',{
    W:{useState:()=>[null,()=>{}],useEffect:f=>f()},P:runtime.P,poHoldEdits:api.poHoldEdits,pkMergeJobs:new Map(),
    H:{on:(_,listener)=>{closeRequest=listener},invoke:async(_,id,decision)=>{decisions.push([id,decision]);return {success:true}}},
    X:{getState:()=>({})},pkFlushBodies(){},Y:{getState:()=>({tabs:[],draftLedgers:{}})},a6:()=>0})
  closeGuard()
  api.poForms.set('dialog',{session,warn(){hint++}})
  closeRequest({requestId:1})
  assert.equal(hint,1)
  api.poForms.clear()
  closeRequest({requestId:2})
  assert.deepEqual(decisions,[[1,'cancel'],[2,'proceed']])
  const baseForm={cost:'代价',finish:'结尾',scenes:[scene]}
  assert.deepEqual({...api.poMergeForm(baseForm,{...baseForm,cost:'我的代价'},{...baseForm,finish:'新的结尾'})},{...baseForm,cost:'我的代价',finish:'新的结尾'})
  assert.equal(api.poMergeForm(baseForm,{...baseForm,cost:'本地'},{...baseForm,cost:'异地'}),null)
  assert.equal(api.poMergeForm(baseForm,{...baseForm,scenes:[]},{...baseForm,scenes:[scene,scene]}),null)
  assert.equal(api.poMergeForm(baseForm,baseForm,null),null)
  const ctx={projectSession:session,uiLocale:'zh-CN'}
  assert.throws(()=>api.poGuard({...ctx,cancelRequested:true}),/CANCELLED/)
  current={leaseId:'changed'}
  assert.throws(()=>api.poGuard(ctx),/CANCELLED/)
  current=session
  api.poDirty.set(1,session)
  assert.throws(()=>api.poGuard(ctx),/保存手改/)
  api.poDirty.clear()
  assert.equal(api.poRouteModels().reviewer,'two')
  let tick=0
  const logs={log(){},setProgress(){}}
  next=q=>{
    assert.equal(q.model,'one');assert.equal(q.reviewer,'two')
    assert.equal(q.start,6);assert.equal(q.count,5);assert.equal(q.mode,'refresh')
    if(tick++===0)return {type:'request',token:'a',stage:'road',modelId:'one',handle:{runId:'a'}}
    assert.equal(q.token,'a')
    return {type:'done',changed:[6],sync:['sync']}
  }
  await api.poAuto(ctx,logs,5,true)
  assert.deepEqual(sync,['sync'])
  assert(events.includes('REFRESH_RESOURCE'))
  next=()=>({type:'blocked',blocked:[{chapterNumber:6,reason:'事实冲突'}]})
  await assert.rejects(api.poAuto(ctx,logs,6),/事实冲突/)
  settings.enabled=false
  const before=tick
  await api.poAuto(ctx,logs,6);assert.equal(before,tick)
  await api.poBatchFill(ctx,logs,[6,8,9],'book',2000,'zh-CN')
  assert.deepEqual(steps,[[6,1,1],[6,1,2],[8,2,1],[8,2,2]])
  const draft=await api.poForDraft(session,{chapterNumber:6,keyEvents:'旧事'})
  assert.match(api.poSceneItem(draft.scenePlan).value,/渡口/)
  const resumed=await api.poForDraft(session,{chapterNumber:6},true,{authorInputs:[{id:'draft:chapter-info',text:'{"scenePlan":{"cost":"old"}}'}]})
  assert.equal(resumed.scenePlan.cost,'old')
  const render=()=>{hook=0;const node=api.PoPanel({board:{projectDataReady:true,selected:{chapterNumber:6}}});return node.tag(node.props)}
  const all=(n)=>n?.children?[n,...n.children.flatMap(all),...all(n.props.footer)]:[]
  const get=name=>{const item=all(render()).find(x=>x.tag==='button'&&x.children[0]===name);assert(item&&!item.props.disabled,name);return item}
  const click=async name=>{await get(name).props.onClick();await new Promise(r=>setImmediate(r))}
  await click('动态章纲')
  assert(JSON.stringify(render()).includes('planning-one'))
  await click('逐章')
  book.previous={bp:{...book.bp,title:'旧稿标题'},detail:{...book.detail,scenes:[{...scene,result:'前一版场景结局'}]}}
  assert(JSON.stringify(render()).includes('前一版场景结局'))
  assert(JSON.stringify(render()).includes('旧稿标题'))
  const search=v=>all(render()).find(n=>n.props.type==='search').props.onChange({target:{value:v}})
  search('已有')
  await click('第 6 章 已有')
  search('第１９章')
  await click('第 19 章 暂无蓝图')
  assert(JSON.stringify(render()).includes('第 19 章 过考'))
  search('6')
  await click('第 6 章 已有')
  await click('分场')
  assert(JSON.stringify(render()).includes('渡口'))
  await click('编辑详纲')
  assert(get('保存并锁定'))
  const disabled=label=>all(render()).some(x=>x.tag==='button'&&x.children[0]===label&&x.props.disabled)
  await click('新增场景')
  assert(disabled('保存并锁定'))
  assert(JSON.stringify(render()).includes('请补全场景 2'))
  await click('下移')
  assert(JSON.stringify(render()).includes('请补全场景 1'))
  await click('移除')
  assert(get('保存并锁定'))
  await click('撤销移除')
  assert(disabled('保存并锁定'))
  for(let i=0;i<3;i++)await click('新增场景')
  assert(disabled('新增场景'))
  await click('放弃修改')
  view.pending={issues:[{chapterNumber:8,kind:'time',reason:'时空冲突',level:'block'}]}
  await click('待处理 1')
  await click('定位 · 第 8 章')
  assert(JSON.stringify(render()).includes('第 8 章 过考'))
  await click('在规划中选中本章')
  assert(JSON.stringify(render()).includes('选中 第 8 章 ·'))
  await click('设置')
  const enabled=all(render()).find(x=>x.tag==='input'&&x.props.type==='checkbox')
  enabled.props.onChange({target:{checked:true}})
  await click('保存本书设置')
  assert.equal(writes[0].enabled,true)
  await click('规划')
  await click('智能续写 · 7')
  assert(tx?.resourceKeys.includes('blueprints'))
  assert(events.includes('run'))
  const src=main.slice(main.indexOf('function poDigest(value)'),main.indexOf('function fb(e) {'))
  const {poMaterial,poLocal,poPending,poVerifyPrior}=vm.runInNewContext(src+';({poMaterial,poLocal,poPending,poVerifyPrior})')
  const old={chapterNumber:5,kind:'resources',reason:'铜钱已花掉',id:'B1'}
  const rows=[{chapterNumber:5,bp:{keyEvents:'向掌柜赊茶。'}},{chapterNumber:6,bp:{keyEvents:'在城墙下还钱。'}}]
  const result={id:'B1',status:'resolved',basis:'改成赊账',quote:'向掌柜赊茶'}
  const verify=(patch,list=[old])=>poVerifyPrior(list,rows,[{chapterNumber:5,issues:[]}],patch)
  for(const change of [{status:'open'},{basis:'矛盾仍存在'},{quote:'在城墙下还钱'},{id:'B3'}])
    assert.throws(()=>verify([{...result,...change}]),/原问题/)
  assert.throws(()=>verify([result,result],[old,{...old,id:'B2'}]),/原问题/)
  const oldBoard={pending:{issues:[{chapterNumber:2},{chapterNumber:7}],facts:[{quote:'只属于七'}],at:7},
    report:{at:7,checks:[{chapterNumber:7,issues:[{level:'block'}]}]}}
  const legacy=poPending(oldBoard)
  assert.equal(legacy.groups.find(x=>x.chapters.includes(2)).facts.length,0)
  assert.equal(legacy.groups.find(x=>x.chapters.includes(7)).facts[0].quote,'只属于七')
  assert.equal(poPending(oldBoard,[2,7]),null)
  oldBoard.report=null
  assert(poPending(oldBoard).groups.every(x=>x.legacy&&!x.facts.length))
  const cast=Array.from({length:180},(_,i)=>({name:'角色'+i+'甲',abilities:'x',relationships:'多'.repeat(500)}))
  const raw={cast,volumeBrief:'作者要求',request:'',actualText:[{text:'角色179甲走了'}],threads:[{title:'线索',targetStartChapter:3,overdue:true}],promises:[],architecture:{premise:'长'.repeat(45000),globalGuidance:'作者原话'},priorPlans:[],upcoming:[],earlierFacts:[],continuity:[]}
  const m=poMaterial(raw,[6],[6,7])
  assert(m.cast.some(x=>x.name==='角色179甲'))
  assert.equal(m.architecture.globalGuidance,'作者原话')
  assert.equal(m.threads[0].title,'线索')
  assert(JSON.stringify(m).length<16000)
  const dup=poLocal([{bp:{chapterNumber:43,keyEvents:'首次举锁！'}}],{previous:[{chapterNumber:42,keyEvents:'首次举锁'}]})
  assert.equal(dup[0].kind,'repeat')
  console.log('Outline renderer OK: toolbar, settings, scene editing, continue, workflow, cancellation, model routing, frozen draft, long cast, duplicate events and sparse gaps')
}
