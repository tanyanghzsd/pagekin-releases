import {addPlanRange} from './plan-range.mjs'
import {patchOutlineHost} from './outline-host.mjs'
import {pagekinEditor} from './finalization-main.mjs'
import {outlineRunner} from './outline-runner.mjs'
import {outlineUI} from './outline-ui.mjs'
import {addBatchPreview} from './batch-preview.mjs'

function pkPlanState(state){
  return state.loaded?!!Lx('planning',state).modelId:null
}

function patchOutlineRenderer(input){
  const {edit,result}=pagekinEditor(input)
  const before=(s,x)=>edit(s,x+s)
  const after=(s,x)=>edit(s,s+x)
  before('function pagekinRunning(runs, session, chapter)',[...outlineRunner,...outlineUI].join('\n')+'\n')
  before('(0,G.jsx)(BA,{label:r(`更多蓝图操作`,`More blueprint actions`)','(0,G.jsx)(PoPanel,{board:a}),')
  after('Auto-generate missing chapter blueprints before writing`)})]})',',(0,G.jsx)(PoPanel,{batch:true,writer:t.selectedGenerationModelId})')
  edit('function Ij(e,t,n,r){','function Ij(e,t,n,r,poFilling=false){')
  edit('if((await H.invokeWithProjectSession(s,`db:blueprint-get-all`,o)).length===0)','if(!poFilling&&(await H.invokeWithProjectSession(s,`db:blueprint-get-all`,o)).length===0)')
  edit('let O=D.findIndex(e=>!e);if(O>=0&&!m){',
    'let O=D.findIndex(e=>!e);const poPrefs=O>=0&&!m?await poCall(t,{action:"settings"}):null,poFilling=!!(m||poPrefs?.enabled&&(poPrefs.fill||poPrefs.keep));if(!$(t))return;if(O>=0&&!poFilling){')
  edit('let k=await Ij(m&&!D[0]?void 0:s,o,t)','let k=await Ij(s,o,t,void 0,poFilling)')
  edit('let f=d[0],p=hI({mode:`append`,startChapter:f,count:c-f+1,targetUnits:s},n,o,t).steps[0];if(!p)throw Error(`DIRECTORY_STEP_MISSING`);return p.executor(e,i,a)',
    'return poBatchFill(i,a,d,n,s,t)')
  edit('resourceKeys:o===`auto_finalize`?[...d?[X7(`blueprints`)]:[],...u,...b7.map(e=>X7(e))]:[...d?[X7(`blueprints`)]:[],...u]',
    'resourceKeys:o===`auto_finalize`?[X7("blueprints"),...u,...b7.map(e=>X7(e))]:[X7("blueprints"),X7("character-roster"),...u]')
  before('let v=await Ij(i===`draft_review`&&n>t?void 0:n,e,p,a)','if(!h&&await H.invokeWithProjectSession(p,`db:draft-get-latest`,n,e))throw Error(gH(a,"第 "+n+" 章已有稿件，批量创作已暂停。","Chapter "+n+" already has a draft. Batch paused."));if(!h)await poAuto(s,c,n,false,!!l.params.autoFillBlueprints);')
  before('await H.invokeWithProjectSession(p,`generation:confirm-batch-finalization`,{batchId:m.batchId,chapterNumber:n,finalizationId:ee})','await poAuto(s,c,n,true);')
  after('const failed=Object.values(n.data[W7].steps).filter(row=>!row.ok)','\n        if(!failed.length)await poAfter(n,i,e.chapterNumber)')
  after('Post-processing repair failed: ${te.join(`, `)}. The finalized manuscript and successful steps were preserved.`))',';if(Object.values(D.steps).every(x=>x.ok))await poAfter(i,o,e)')
  after('y=fV(this.chapterInfo,v.tasks);','if(u)y=await poForDraft(o,y,this.resumeHandle,g);')
  after('function TV(e,t){let n=[','poSceneItem(t.scenePlan),')
  // A resumed directory run may already contain its own model. Only new
  // generations need a model from the current planning/default assignment.
  before('function Pre({isOpen:e,onClose:t,existingCount:n',pkPlanState.toString()+'\n')
  after('function Fre(e){let t=Pre(e),','pkPlan=zx(pkPlanState),')
  before('l&&(0,G.jsx)(`span`,{className:`stage-bp-dialog-note`,children:r(`已有蓝图会被覆盖',
    '!pkPlan&&(0,G.jsx)("span",{className:"pk-bp-plan-note",role:"status",children:pkPlan===null?r("正在读取模型设置…","Loading model settings…"):r("请在设置中选择规划模型或默认生成模型。","Choose a planning or default generation model in Settings.")}),pkPlan&&')
  edit('disabled:s||t.preferenceLoading||t.authorityLoading||!!t.authorityError','disabled:s||!pkPlan||t.preferenceLoading||t.authorityLoading||!!t.authorityError')
  edit('disabled:s,onClick:()=>void t.continueOperation(e.operationId)','disabled:s||!pkPlan&&!e.continuationHandle,onClick:()=>void t.continueOperation(e.operationId)')
  before('r(`上次生成中断，可以沿用原预算接着生成剩下的章节。`',
    '!pkPlan&&e.continuationHandle?r("这次中断已保留原模型配置，可尝试继续。","This interrupted run can try to resume with its saved model."):!pkPlan?r("请先配置规划模型，再继续剩余章节。","Choose a planning model to continue these chapters."):')
  after('Se=async()=>{let e=Q(s);if(!e){Z.warning(a(`项目会话已切换，已取消生成蓝图。`,`The project session changed, so blueprint generation was cancelled.`));return}',
    'if(!pkPlanState(zx.getState()))return;')

  // Keep the per-run picker available and report a missing model once.
  after('let M=async(n,r)=>{let i=X.getState().currentProject,o=Q(i);if(!(!o||T||r&&!$(r))){','if(ne){w(null),f();return}')
  edit('),C&&(C.pending?(0,G.jsx)(`p`,{className:`stage-write-thread-note`','),C&&C.text!==ne&&(C.pending?(0,G.jsx)(`p`,{className:`stage-write-thread-note`')
  edit('),(0,G.jsx)(`p`,{className:`stage-write-foot`,children:i(`这些选项','),!ne&&(0,G.jsx)(`p`,{className:`stage-write-foot`,children:i(`这些选项')
  addPlanRange(edit,result)
  addBatchPreview(edit)
  return result()
}

export function addOutline(items,read){
  for(const [path,patch] of [
    ['dist-electron/main.js',patchOutlineHost],
    ['dist/assets/App-DTF5x-a2.js',patchOutlineRenderer]
  ])items.set(path,Buffer.from(patch((items.get(path)??read(path)).toString('utf8'))))
}
