import assert from 'node:assert/strict'
import vm from 'node:vm'
import {createHash} from 'node:crypto'

export async function checkBatchPrompt(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const part=(x,y)=>{const i=app.indexOf(x),j=app.indexOf(y,i+1);assert(i>=0&&j>i,x);return app.slice(i,j)}
  const template=vm.runInNewContext('('+part('{key:' + String.fromCharCode(96)+'refine_from_review',',{key:'+String.fromCharCode(96)+'generate_chapter_notes')+')')
  const M=text=>createHash('sha256').update(text).digest('hex')
  const session={projectId:'session',leaseId:'lease'}
  const body=Array.from({length:17},(_,i)=>i===3?'阿林抓住了手中的铜钱。':'北塔下的第'+i+'块石阶上有记号 $& {{global_guidance}}。').join('\r\n')
  const source={id:22,chapterNumber:3,version:1,status:'draft',content:body}
  const changed=body.replace('阿林抓住了手中的铜钱。','阿林弯腰拾起了地上的铜钱。')
  const previous='上一章他将铜钱掉在地上。'
  const noop=()=>{}
  let response,request,inputs,admitted
  const make=vm.runInNewContext([
    part('function Gx(e,t,n)','function Kx('),part('function l5(e,t,n)','var u5='),
    part('function QR(e,t)','var nz='),part('function az(e,t,n,r)','function oz('),
    part('var bz=class{writingLanguage;',',Sz=class')+';',
    'var '+part('EM='+String.fromCharCode(96)+'[[Pagekin.Style/1]]','function MM(e)'),
    part('var oL=','async function SL('),
    part('function Dz(e){let t=new Set','function pkCloseRead('),
    part('var NL=class extends XI','function PL(').replaceAll('import.meta.url','"fixture"'),
    part('function aH(e,t,n){let r=u8','function sH(e,t,n)'),
    part('function pkImpact(item)','function pkBatchPlan('),
    '({Revision:oH,confirm:hL,encode:gL})'
  ].join('\n'),{
    TextEncoder,M,BI:()=>'',MM:()=>false,F7:(_,a)=>a,P7:()=>'zh-CN',X:{getState:()=>({})},z:()=>true,B:()=>session,M7:()=>session,WI:task=>({task}),u8:s=>s.length,t8:()=>({minimum:1,maximum:2000}),$I:()=>false,
    mz:()=>template,iz:()=>template,VN:class extends Error{},kL:(raw,full)=>{assert.equal(raw,body);assert.equal(full,changed)},
    XN:({nonMaterialUnits,materials})=>{assert(nonMaterialUnits>body.length);admitted=materials;return {admitted,decision:{}}},
    XI:class{
      assertNotCancelled(){}
      executeWithGenerationRuntime(_,params,run,selection){inputs=selection;return run()}
      callLLMWithAppendContinuation(req){request=req}
      readMainVisibleComposition(){return {text:response,textHash:M(response)}}
    },
    H:{invokeWithProjectSession(_,name,data){
      switch(name){
        case 'review-revision:prepare':{
          const materials={operation:data.operation,source,writingLanguage:'zh-CN',uiLocale:'zh-CN',
            history:[{chapterNumber:2,content:previous,identity:{sourceId:'finalized:2'}}],worldbuilding:'北塔在山顶。',characterStates:'阿林在山脚。',config:{wordsPerChapter:250,writingStyle:'短句'},blueprints:[],frozenGoals:{items:[]},
            authorInputs:data.authorInputs,confirmation:{reviewSourceId:8,snapshot:JSON.parse(data.confirmedReviewContent)}}
          return {materials,context:materials,contextId:'fixture',modelId:'reader'}
        }
        case 'generation:read-context':return {materialAdmission:{}}
        case 'generation:bind-material-decision':return {}
        case 'review-revision:commit-revision':
          assert.equal(data.expectedCompositionHash,M(response))
          return {success:true,kind:'revision',id:3,content:changed,contentHash:M(changed),source,revisionStatus:'pending'}
        default:throw Error(name)
      }
    }}
  })
  for(const mode of ['local','scene',undefined]){
    const item={decision:'apply',origin:'ai',category:mode==='scene'?'动作':'物品',description:'核对铜钱的位置。',quote:'阿林抓住了手中的铜钱。',severity:'error'}
    if(mode==='local')Object.assign(item,{category:'文字',description:'修复错字。',severity:'warning'})
    const snapshot=make.confirm({sourceReviewId:1,cycleId:'cycle',sourceDraft:source,summary:'铜钱落地。',items:[item],authorGuidance:''})
    const cmd=new make.Revision({pagekinMode:mode,reviewSourceId:8,confirmedReviewContent:make.encode(snapshot),sourceDraft:source,draftContent:body,chapterNumber:3})
    response=mode?JSON.stringify({edits:[{id:4,text:'阿林弯腰拾起了地上的铜钱。'}]}):changed
    const context={data:{},generationModelId:'editor',pagekinBatch:true,pagekinMaterials:new Map(),mainGenerationRunHandle:{}}
    assert.equal(await cmd.execute({context,callbacks:{log:noop}}),changed)
    assert.equal(context.data.pkReceipt.content,changed)
    assert.equal(context.generationModelId,'editor')
    assert.equal(inputs.operation,'refine-from-review')
    assert.equal(request.taskPrompt.split(body).length,2)
    assert(request.taskPrompt.includes(item.description)&&request.taskPrompt.includes(previous))
    assert(admitted.some(x=>x.required&&x.text.includes(previous)))
    assert.equal(request.taskPrompt.includes('"edits"'),!!mode)
    assert.equal(request.llmOptions.reasoningStage,mode==='local'?'extraction':'review')
    assert.equal(request.maxContinuations,mode?0:3)
  }
  console.log('Revision command OK: frozen materials, full verbatim source, paragraph, scene and complete chapter, model, reasoning and raw composition hash.')
}
