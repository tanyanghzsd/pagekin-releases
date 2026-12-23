import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { loadStyleModules } from './check-cards.mjs'

// Use the packed templates, renderer, command and JSON parser. Stub transport,
// project storage and model replies. These tests never send a manuscript.
export async function checkCloseReading(read) {
  const {client,app} = loadStyleModules(read)
  const section = (from,to) => {
    const i=app.indexOf(from), j=app.indexOf(to,i+from.length)
    assert(i>=0 && j>i,from)
    return app.slice(i,j)
  }
  assert.match(read('dist/assets/review-chapter.command-yaLDZ1H4.js').toString(), /tt as ReviewChapterCommand/)
  assert(app.includes('Nz as tt') && app.includes('import(`./review-chapter.command-yaLDZ1H4.js`)'))
  assert(app.includes("const audit=await invoke('review',Nz)")&&app.includes('return pkBatchRun(e)'))
  assert(app.includes('始终逐段精读全章'))
  const zh=runInNewContext('('+section('{key:`consistency_check`',',{key:`analyze_writing_style`')+')')
  const en={...zh,...runInNewContext('({'+section('consistency_check:{',',refine_from_review:{')+'}).consistency_check')}
  const fixture=[
    '黎明时，掌柜将最后一枚铜钱扔进深井，独自关上账房。',
    '门上刻着 $& 与 {{world_building}}。\n\n\n账页写着 [[Pagekin.Review.Body]]。',
    '他从未把暗号告诉任何人。门外陌生人却说：“我亲耳听你告诉过我。”',
    '他始终没有离开账房，也没有别的钱。',
    '掌柜随即用刚才扔进井底的那枚铜钱买了茶。'
  ].join('\r\n')
  const quote='掌柜随即用刚才扔进井底的那枚铜钱买了茶。'
  const response=q=>JSON.stringify({summary:'钱币去向矛盾，对话可能是说谎，待核。',items:[
    {category:'物品连续性',quote:q,description:'铜钱已落井，无人取回却再次花掉。改为向茶摊赊账。',severity:'error'}
  ],goalReviews:[]})
  const accepted=response(quote)
  const bad=response('掌柜买了一匹马。')
  const repeated=response('账房')
  const pass=JSON.stringify({summary:'核对完成',items:[{category:'前章承接',description:'主角沿用上一章的身份，未发生冲突。',severity:'pass'}],goalReviews:[]})
  let state
  const fake = {
    NL:class {
      constructor(op,params){this.sourceParams=params}
      assertNotCancelled() {}
      materialAdmission(){return {}}
      nonMaterialUnits(params,prompt,role) {state.budgeted=prompt;return Buffer.byteLength(prompt+role)}
      bindMaterialDecision(params,decision,prompt){state.bound=prompt}
      stripThinkingTags(value){return value}
      readRecovery(){return {latestArtifact:{text:state.last},latestArtifactFinishReason:'stop'}}
      callLLMWithBoundedCompletion(prompt,role,callbacks,limits,options){
        state.requests.push({prompt,role,options})
        return state.last=state.responses.shift()
      }
    },
    H:{invokeWithProjectSession:async (_,channel)=>{
      if(channel==='db:project-rule-list') return []
      assert.equal(channel,'review-revision:commit-review')
      state.commits++
    }},
    F7:(ctx,zh,en)=>ctx.language==='en-US'?en:zh, M7:()=>({projectId:'test',leaseId:'1'}),
    mz:async key=>{assert.equal(key,'consistency_check');return state.template},
    iz:(_,lang)=>lang==='en-US'?en:zh,
    hP:()=>'',_P:()=>'',mP:()=>[],SP:()=>'',xP:()=>[],DP:()=>'',EP:()=>[],VN:class extends Error{decision={decision:"capacity-conflict",blockingSourceId:"test",blockingReason:"limit"}},
    jz:async (frozen,identity,admission,units)=>{
      assert(units>0)
      if (state.overBudget) throw new fake.VN()
      return {admitted:[{category:'author',text:client.material(frozen)},...Command.history(frozen,identity)],decision:{}}
    },
    $I:()=>false,MM:()=>false
  }
  const Command=runInNewContext([
    section('function Gx(e,t,n)','function Kx('),section('function l5(e,t,n)','var u5='),
    section('function QR(e,t)','var nz='),section('function az(e,t,n,r)','function oz('),
    'var '+section('bz=class{writingLanguage;',',xz=class')+';',
    'var '+section('Sz=class extends bz',',Cz=class')+';',
    section('function zI(e)','var VI='),section('function tL(e,t)','function nL(e)'),
    section('function kz(e,t,batch=false)','async function jz('),section('function pkImpact(item)','function pH(e){let t=Math.trunc'),
    section('function K5(e)','function q5('),section('function l7(e)','function u7('),
    section('var wR=120,TR=200,ER=160','var MR='),
    section('function pkCloseRead(language, chapter)','},Pz=8,Fz=')+'};',
    '({Review:Nz,history:Az,canCommit:Mz})'
  ].join('\n'),fake)
  async function run({lang='zh-CN',custom,focus,recheck,batch=false,count,results=[accepted],recovery,overBudget=false}={}) {
    const source={content:fixture,chapterNumber:8}
    const previous='前章结尾，掌柜只剩一枚铜钱。'
    const materials={source,operation:'review-chapter',writingLanguage:lang,
      history:[{chapterNumber:7,content:previous,identity:{sourceId:'finalized:7'}}],
      characterStates:'掌柜独处',worldbuilding:'通行铜钱',config:{writingStyle:'短句'},
      authorInputs:focus?[{id:'review-focus',text:focus}]:[],blueprints:[],frozenGoals:{items:[]},recheck}
    const command=new Command.Review({chapterNumber:8,reviewFocus:focus,pkTargetCount:count})
    command.recovery=recovery
    state={requests:[],commits:0,logs:[],template:custom??(lang==='en-US'?en:zh),responses:results,overBudget}
    await command.generateAndCommit({materials,context:materials},{
      context:{pagekinBatch:batch,language:lang,mainGenerationRunHandle:{}}, callbacks:{log:value=>state.logs.push(value)}
    })
    assert.equal(state.commits,1)
    const prompt=state.requests[0].prompt
    assert.equal(state.bound,prompt)
    assert.equal(prompt.split(fixture).length,2)
    assert(prompt.includes(previous))
    assert(state.budgeted.includes(fixture))
    assert.equal(state.requests[0].options.purpose,'review-chapter')
    return prompt
  }
  const manual=await run({focus:'角色状态'})
  for(const required of ['第8章 · 专业编辑逐章精读','不得随机抽样','逐句核对对白','说话人','站位','消耗','伏笔','最小改法','角色状态','文风禁用规则','goalReviews'])
    assert(manual.includes(required),required)
  assert(state.budgeted.includes('专业编辑逐章精读'))
  assert.equal(state.requests.length,1)
  const focused=await run({focus:'连读与推进、表达尺度'})
  assert(focused.includes('重点连读')&&focused.includes('重点核对尺度'))
  assert(!manual.includes('重点核对尺度'))
  const auto=await run({batch:true})
  assert(auto.includes('逐段精读'))
  for(const text of [auto,manual])for(const key of ['连读评估','选择或情绪回报','章号','有无代价','伤势','动机'])assert(text.includes(key),key)
  assert.equal(state.requests.length,1)
  const verified=JSON.stringify({summary:'检查完毕',items:[{severity:'pass',description:'[R1] 逐项核实',category:'动作',quote}],goalReviews:[]})
  const verifyPrompt=await run({batch:true,count:1,focus:'[R1] 逐项核实',results:[pass,verified]})
  assert.equal(state.requests.length,2)
  assert(verifyPrompt.includes('[R1] 逐项核实'))
  assert(!verifyPrompt.includes('连读评估'))
  await assert.rejects(run({batch:true,count:1,results:[pass,pass]}),/未保存报告/)
  assert.equal(state.commits,0)
  const custom=await run({custom:{...zh,content:'以我的模板审读。',taskGuidance:'另查时间线。'}})
  assert(custom.includes('以我的模板审读。') && custom.includes('另查时间线。') && custom.includes('专业编辑逐章精读'))
  const english=await run({lang:'en-US',results:[pass]})
  assert(english.includes('Chapter 8 · Editorial close reading') && english.includes('Never sample'))
  const targeted=await run({recheck:{findings:[{findingId:'F42',targetId:'T1'}]},results:['{"summary":"复核","items":[]}']})
  assert(!targeted.includes('连读评估'))
  assert(targeted.includes('合并稿精读复核') && targeted.includes('F42') && !targeted.includes('专业编辑逐章精读'))
  const artifact=text=>({latestArtifact:{text},latestArtifactFinishReason:'stop',context:{source:{content:fixture}}})
  assert(Command.canCommit(artifact(accepted)))
  for(const invalid of [bad,repeated]) {
    assert(!Command.canCommit(artifact(invalid)))
    const first=await run({results:[invalid,accepted]})
    assert.equal(state.requests.length,2)
    assert.equal(state.requests[1].options.purpose,'review-chapter-rebuild')
    assert(state.requests[1].prompt.includes(first))
  }
  await assert.rejects(run({results:[bad,repeated]}),/未保存报告/)
  assert.equal(state.commits,0)
  assert.equal(state.requests.length,2)
  await assert.rejects(run({overBudget:true}),/超出上下文容量/)
  assert.equal(state.requests.length,0)
  assert.equal(state.commits,0)
  console.log('Close reading passed: complete verbatim draft, previous chapter, focus, batch, custom templates, English, recheck, evidence validation, bounded retry and capacity stop.')
}
