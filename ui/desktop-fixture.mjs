// No real application store or network. Compiled together with ASAR functions.
const theme=new URLSearchParams(location.search).get('theme')
document.documentElement.className=theme
document.body.dataset.theme=theme
const session={projectPath:'fixture',leaseId:'local-test'}
const tab={id:3,filePath:'c.txt',projectKey:'fixture',draftId:41}
const sentence='秦穗沿着封榜台边走了两步，把抄在纸上的运票号念给账房听。'
const earlier='木匣被水浸得透了，匣底积了一层细细的泥沙。'
const source=['账房耳朵不好，秦穗只得往前站。',sentence,earlier,'“谁领的牌？','【待补动作】',sentence].join('\n')
tab.savedContent=['账房耳朵不好，秦穗只得退后两步。',sentence,'他把运票交给了账房。',earlier,'“谁领的牌？'].join('\r\n')
const editor=new Ud({parent:document.getElementById('editor'),doc:source,extensions:[Ud.lineWrapping]})
const refNode={current:document.getElementById('bar')}
const pkWritingBodies=new Map(),Y={getState:()=>({tabs:[tab],activeTabId:tab.id})},B=x=>x,z=(a,b)=>a===b,Q8=()=>session
const X=f=>f({currentProject:session}),P=f=>f({text:s=>s}),BT=()=>document.body,Le=()=>{}
const N=(a,b)=>a===b,listeners=new Map()
const Vx={on:(key,fn)=>{listeners.set(key,fn);return ()=>listeners.delete(key)},emit:(key,event)=>listeners.get(key)?.(event)},Z={warning:e=>{throw Error(e)}}
const models=[{id:'local',name:'本地测试模型'}]
const zx=Object.assign(x=>x({models}),{getState:()=>({models,stageModelIds:{planning:'local',review:'local'}})})
const X7=s=>s,Ix=(_,x)=>x,d9=x=>x({activeRuns:[]})
let view={settings:{enabled:true,keep:true,audit:true,repair:true,refresh:true,fill:true,brief:'核对武考时的秤码。'},stamp:'local',
  latest:43,total:1000,chapters:[{n:44,title:'给我开张收据',detailed:true},{n:45,title:'请照实收钱',reason:'locked'}],
  road:{beats:Array.from({length:15},(_,i)=>({chapterNumber:i+44,move:'核查票号',payoff:'取得证据'})),volume:{goal:'揭开舞弊的线索'}},
  pendingSync:[],pending:{issues:[]},threads:[],promises:[]}
const bp={title:'给我开张收据',purpose:'取得底联',characters:['程砺','秦穗'],keyEvents:sentence,suspenseHook:'先签下欠条。'}
const detail={choice:'先认下赔款',cost:'免役牌被剪断',scenes:[{place:'封榜台',cast:['秦穗'],action:'递交票号',result:'取到底联'}]}
let entry={bp,detail,stamp:'local',previous:{bp:{...bp,title:'去库房',keyEvents:'钱六交出运票正联。'},detail:{...detail,cost:'失去保证金'}}}
const H={invokeWithProjectSession:async(_,op,q)=>{
 if(op==='db:project-rule-list')return []
 if(op==='db:draft-get-finalized')return {id:2}
 if(op==='db:draft-get-full'&&q===41)return {chapterNumber:44,status:'draft',id:41,version:3,content:tab.savedContent}
 if(op==='db:draft-get-full')return {chapterNumber:43,status:'finalized',id:2,content:earlier}
 if(q?.pagekinOutline?.action==='settings')return view.settings
 if(q?.pagekinOutline?.action==='batchRange'){
   const {start,count}=q.pagekinOutline
   await wait(count===3?470:10)
   return {start,count,missing:Math.max(0,count-2),total:1000,blocked:[],enabled:true,canFill:true,firstMissing:46}
 }
 if(q?.pagekinOutline?.action==='view')return view
 if(q?.pagekinOutline?.action==='chapter')return entry
 throw Error('Unknown fixture IPC '+op)
}}
const board={projectDataReady:true,selected:{chapterNumber:44}}
const V=({variant,...props})=>W.createElement('button',{className:'pi-btn pi-btn--'+variant,...props})
const II={warn:'i'}
let updateCount
function Ene(){
 const [count,setCount]=W.useState(5),[mode,setMode]=W.useState('auto_finalize'),[review,setReview]=W.useState(true)
 updateCount=setCount
 return {text:x=>x,start:44,end:43+count,normalizedCount:count,starting:false,completionMode:mode,chapterCount:count,chapterWordsTarget:2500,
   selectedGenerationModelId:'local',generationModels:models,autoReviewAndRefine:review,autoFillBlueprints:false,gaps:[],setChapterCount:setCount,
   setCompletionMode:setMode,setAutoReviewAndRefine:setReview,setConfirmingAutoFinalize(){},setError(){},handleStart:()=>{throw Error('No launch')}}
}
function Demo(){
 const [batch,setBatch]=W.useState(false)
 const [open,set]=W.useState(false),[O,k]=W.useState(null)
 const r=44,t={...tab,content:source},f=s=>s,Ze=source.length,H=false,be={pending:false}
 const a={canFinalize:true,finalize:()=>{throw Error('No commit allowed in fixture')}}
 const pkTerms=usePkFinalTerms(O==="finalize",t)
 const setProofOpen=set
 return W.createElement('div',null,W.createElement('button',{id:'show-batch',onClick:()=>setBatch(true)},'批量'),
   batch&&W.createElement(kne,{isOpen:batch,onClose:()=>setBatch(false)}),
   W.createElement('button',{id:'start-check',onClick:()=>set(true)},'检查'),
   W.createElement('button',{onClick:()=>k('finalize')},'定稿'),/*FINAL_DIALOG*/null,
   open&&W.createElement(PkProseCheck,{refNode,tab,chapter:44,places:new WeakMap(),onClose:()=>set(false)}),W.createElement(PoPanel,{board}))
}
createRoot(document.getElementById('case')).render(W.createElement(Demo))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
window.openTool=async()=>{document.querySelector('#start-check').click();await wait(180)}
window.locate=async(first=false)=>{
 const b=first?document.querySelector('.pm-first'):[...document.querySelectorAll('.pm-issue')].find(x=>x.innerText.includes('本章重复'))
 if(!b)throw Error('No duplicate listed')
 b.click();await wait(170)
 const selection=editor.state.selection.main
 if(selection.from!==(first?source.indexOf(sentence):source.lastIndexOf(sentence))||selection.to-selection.from!==sentence.length||editor.state.doc.toString()!==source)throw Error('Selection or text changed')
}
window.clickText=async name=>{
 const el=[...document.querySelectorAll('button')].find(x=>x.textContent===name)
 if(!el)throw Error('Missing action '+name)
 el.click();await wait(100)
}
window.openVersions=async()=>{document.querySelector('.po-diff summary').click();await wait(100)}
window.layout=()=>{
 const dialog=document.querySelector('.stage-dialog'),body=dialog?.querySelector('.pi-dialog-body')
 if(!dialog||!body||!dialog.querySelector('.po-panel,.pm-before,.pk-batch-preview'))throw Error('Dialog not rendered')
 const {width,height,bottom,top}=dialog.getBoundingClientRect()
 return {width,height:innerHeight,top,bottom,over:body.scrollWidth-body.clientWidth,offset:dialog.scrollWidth-dialog.clientWidth,risky:dialog.scrollHeight-dialog.clientHeight,rows:dialog.querySelectorAll('button').length}
}
window.testOutlineChanges=async()=>{
 if(!poHoldEdits('fixture')||poHoldEdits('different'))throw Error('Outline edit not guarded')
 await wait(50)
 if(!document.body.textContent.includes('动态章纲有未保存修改'))throw Error('Missing inline warning')
 const refresh=async(extra,stamp)=>{
   entry={...entry,detail:{...entry.detail,...extra},stamp}
   view={...view,stamp}
   Vx.emit('PAGEKIN_OUTLINE_REFRESH',{projectSession:session})
   await wait(70)
   await window.clickText('核对更新')
 }
 await refresh({cost:'另一处修改'},'new')
 if(!document.body.textContent.includes('已核对更新')||document.querySelectorAll('.po-scene').length!==2)throw Error('Unrelated change lost')
 await window.clickText('人物状态')
 if(![...document.querySelectorAll('textarea')].some(x=>x.value==='另一处修改'))throw Error('Remote field lost')
 await window.clickText('分场')
 await refresh({scenes:[{...detail.scenes[0],result:'别处的新稿'}]},'later')
 if(!document.body.textContent.includes('同一处有更新')||document.querySelectorAll('.po-scene').length!==2)throw Error('Conflicting scene was overwritten')
 if(!document.body.textContent.includes('复制当前详纲'))throw Error('Missing recovery action')
}
window.checkDiscarded=()=>{if(poHoldEdits()||poDirty.size)throw Error('Unsaved outline flag not cleared')}
window.openBatch=async()=>{
 document.getElementById('show-batch').click()
 await wait(340)
}
window.testBatch=async()=>{
 const preview=()=>document.querySelector('.pk-batch-preview')?.innerText
 const warning=()=>document.querySelector('.pi-notice-title')?.innerText
 if(!preview()?.includes('2 / 5')||!warning()?.includes('审修通过'))throw Error('Batch preview missing')
 updateCount(3)
 await wait(235)
 updateCount(8)
 await wait(550)
 if(!preview()?.includes('2 / 8'))throw Error('Old preview overwritten')
 document.querySelector('input[value="auto_finalize"]').click()
 await wait(60)
 if(!warning()?.includes('跳过审稿'))throw Error('Direct mode warning')
 await window.clickText('取消')
}
window.testDraftDiff=async()=>{
 if(document.querySelectorAll('.ps-change').length!==3)throw Error('Expected a change, removal and addition')
 await window.clickText('定位到此处')
 await wait(130)
 const {from,to}=editor.state.selection.main
 if(from!==to||from!==source.indexOf(earlier)||editor.state.doc.toString()!==source)throw Error('Wrong deletion cursor position')
 const attempt=async (name,apply,expected)=>{
   await window.openTool()
   await window.clickText('对照已存稿')
   await window.clickText(name)
   if(editor.state.doc.toString()!==source)throw Error('Restored without confirmation')
   await window.clickText(apply)
   await wait(70)
   if(editor.state.doc.toString()!==expected)throw Error('Restoration touched another part of the document')
   editor.dispatch({changes:{from:0,to:expected.length,insert:source}})
 }
 await attempt('找回删段','确认恢复',source.replace(earlier,'他把运票交给了账房。\n'+earlier))
 await attempt('撤回新增','确认撤回',source.split('\n').slice(0,4).join('\n'))
}
