import assert from 'node:assert/strict'
import vm from 'node:vm'
import {createHash} from 'node:crypto'
const hash=s=>createHash('sha256').update(s).digest('hex')
const noop=()=>{}

// Independent, deliberately simple count for short generated chapters.
// Verify both the warning and the line numbers shown to the author.
function checkPassages(compare){
  const corpus=['　','***','',...Array.from({length:10},(_,i)=>'通'+'𠀀'.repeat(i*13)+i+'号。')]
  function positions(text){
    const rows=text.split(/\r\n?|\n/).map(x=>x.trim()).filter(Boolean)
      .map((line,i)=>({line,n:i+1,size:line.match(/[\p{L}\p{N}]/gu)?.length||0})).filter(r=>r.size)
    const found=new Map()
    const slice=(i,j)=>rows.slice(i,j).map(r=>r.line).join('\n')
    for(let i=0;i<rows.length;i++){
      let size=0,end=i
      while(end<rows.length&&size<180)size+=rows[end++].size
      if(size<180)break
      const sample=slice(i,end),width=end-i,starts=[]
      if(found.has(sample))continue
      for(let j=0;j+width<=rows.length;){
        if(slice(j,j+width)===sample){starts.push(rows[j].n);j+=width}
        else j++
      }
      found.set(sample,starts)
    }
    return found
  }
  let seed=541
  const draw=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*n)}
  for(let round=0;round<200;round++){
    const lines=Array.from({length:6+draw(32)},()=>corpus[draw(corpus.length)])
    const before=lines.join('\r\n'),a=draw(lines.length),b=draw(lines.length)
    if(round%2)lines.splice(b,0,...lines.slice(a,a+1+draw(10)))
    else lines.splice(b,draw(3),corpus[draw(corpus.length)])
    const after=lines.join('\n'),prev=positions(before)
    const match=[...positions(after)].find(([key,row])=>row.length>1&&row.length>(prev.get(key)?.length||0))
    const expected=match?{first:match[1][0],again:match[1].at(-1)}:null
    assert.deepEqual(structuredClone(compare(before,after)),expected,'Repeated passage sample '+round)
  }
}

export async function checkBatch(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString('utf8')
  const part=(x,y)=>{const i=app.indexOf(x),j=app.indexOf(y,i+1);assert(i>=0&&j>i,x);return app.slice(i,j)}
  const session={projectPath:'fixture',projectId:'test',leaseId:'X'}
  const opts={projectPath:'fixture',projectSession:session,chapterCount:1,startChapterNumber:1,chapterWordsTarget:3000,generationModelId:'writer',completionMode:'auto_finalize',autoReviewAndRefine:true}
  const plan={version:1,enabled:true,review:'reader',refinement:'editor'}
  let events,body,prepared,dirty,rules,items,merged,prior,legacy,snapshot,repair,fail,hasConflict,choices
  const callbacks={setProgress:noop,log:noop}
  const status=()=>merged?'revised':'draft'
  const row=()=>({version:1,chapterNumber:1,content:body,status:status(),id:2})
  const original=Array.from({length:14},(_,i)=>i===4?'他又花掉了那枚铜钱。':'街市里第'+(i+1)+'家店铺关上了门。').join('\r\n\r\n')
  const target='他又花掉了那枚铜钱。'
  const fix='他指了指空空的荷包。'
  const issue={category:'物品',description:'铜钱已经落井，不能再用。',severity:'warning',quote:target}
  const reset=()=>{
    choices={models:['reader','editor','writer'].map(id=>({id,purposes:['generation']})),stageModelIds:{review:'reader',refinement:'editor'}}
    snapshot={pagekinPlan:plan,batchId:'test',modelId:'writer',mode:opts.completionMode,targetUnits:3000,range:{startChapter:1,endChapter:1},nextChapterNumber:1,rootHandle:{},completedChapters:[]}
    events=[];body=original;items=[issue];dirty=false;prepared=false;rules=[];merged=0;prior={};legacy=false;repair=false;fail='';hasConflict=false
  }
  const stub=class{
    constructor(p){this.p=p}
    async execute({context:ctx}){
      const stage=ctx.pagekinNonce.split(':').at(-1)
      events.push(stage)
      const reviewing=['review','verify','cycle','verify2'].includes(stage)
      assert.equal(ctx.generationModelId,reviewing?'reader':'editor')
      if(fail==='patch'&&stage==='edit')throw Error('BATCH_EDIT_INVALID')
      if(fail==='tab')dirty=true
      if(fail==='author')body='手改'
      if(fail==='cancel')ctx.cancelled=true
      const source={...row(),content:this.p.draftContent}
      if(reviewing){
        const check={severity:fail==='unresolved'||stage==='verify'&&repair?'error':'pass',category:'物品',description:'[R1] 核对铜钱',quote:fail==='evidence'?'不存在':fail==='missed-word'?target:body.includes(fix)?fix:'街市里第1家店铺关上了门。'}
        const report=stage==='review'?items:[check]
        const forceIncomplete=fail==='goals-incomplete'&&stage==='review'||fail==='goals-on-recheck'&&stage==='verify'
        ctx.data.pkReceipt={success:true,kind:'review',id:12,source,content:JSON.stringify({summary:'核查完毕',items:report,...forceIncomplete?{goalReview:{coverage:'unknown',items:[]}}:{}})}
      }else{
        const text=fail==='duplicate'?[body,body,body,body].join('\n'):fail==='placeholder'?body.replace(target,fix+'【待补：交代铜钱来历】'):fail==='missed-word'?body.replace('第4家','第四家'):stage==='repair'?body.replace('街市','小巷').replace('禁词','正常'):body.replace(target,fix)
        ctx.data.pkReceipt={kind:'revision',revisionStatus:'pending',id:20,source,content:text}
        prepared=true
      }
    }
  }
  const env={poCall:async(s,q)=>{assert.equal(q.action,'batchRange');return {numbers:[],occupied:[1]}},poAuto:async()=>{if(fail==="collision")events.push("unexpected planning")},poAfter:async()=>{},N:(x,y)=>x===y,X7:String,SF:Number,b7:[],P:{getState:()=>({locale:'zh-CN'})},M7:()=>session,M:hash,_H:x=>x,vH:noop,yH:noop,Ij:async()=>({ok:true}),performance,zx:{getState:()=>choices},
    X:{getState:()=>({currentProject:{novelConfig:{}}})},Y:{getState:()=>({tabs:dirty?[{id:'open',projectKey:'fixture',draftId:2,dirty:dirty===true}]:[]})},Q8:()=>session,z:()=>true,Nz:stub,oH:stub,iH:stub,dH:noop,u8:x=>x.length,mP:(s,r)=>r.filter(x=>s.includes(x.term)),
    H:{invokeWithProjectSession:async(_,ch,p)=>{
      switch(ch){
        case 'generation:begin-batch':assert.equal(JSON.stringify(p.pagekinPlan),JSON.stringify(snapshot.pagekinPlan));return snapshot
        case 'generation:read-batch':return p.pagekinReview?{stages:prior}:snapshot
        case 'db:blueprint-get':return {chapterNumber:1}
        case 'db:draft-get-latest':return fail==='collision'||snapshot.completedChapters.length?row():null
        case 'db:draft-get-full':return row()
        case 'db:review-list':return legacy?[{id:55}]:[]
        case 'db:project-rule-list':if(fail==='rules'||merged&&fail==='after')throw Error('offline');return rules
        case 'db:review-cycle-get':return {cycleId:'cycle',findings:[],mergedHash:hash(body),revisionStatus:merged?'merge-committed':'not-generated',recheckDisposition:'not-required'}
        case 'db:review-next-index':return 2
        case 'db:review-create':return {success:true,id:13}
        case 'db:revision-get-pending':return prepared?[{id:20},...fail==='race'?[{id:99}]:[]]:hasConflict?[{id:99}]:[]
        case 'db:revision-merge':
          assert.equal(p.revisionId,20);assert.equal(p.expectedDraftContent,body)
          body=p.mergedContent;merged++;prepared=false;events.push('merge')
          return {success:true,receipt:{targetDraftId:2}}
        case 'generation:confirm-batch-finalization':return {}
        default:throw Error(ch)
      }
    }},
    jV:class{async execute({context}){events.push('write');Object.assign(context.data,{draftId:2,draftVersion:1,draftPath:'draft'});return body}},
    nH:class{constructor(p){assert.equal(p.draftContent,body)}async execute(){events.push('finalize');return {finalizationId:'final'}}}}
  const api=vm.runInNewContext([
    part('function Fx(e){return e.purposes','function Lx('),
    part('var oL=','function vL('),part('function cH(e){let t=null','async function dH('),
    part('function pkImpact(item)','function _H('),part('async function bH(e,t,n,r,i,a,o,s,c,l)','async function SH('),
    part('async function CH(e,t){let n=Object.freeze','async function wH('),
    part('function Dz(e){let t=new Set','async function jz('),
    '({xH,CH,pkPendingBodies,pkRoutes,pkImpact,pkLightRevision,pkRevisionBody,pkEditScope,pkMaterials,pkDraftInTemplate,pkEditPrompt,pkCitations,pkVerifyItems,pkBeforeAutoMerge})'
  ].join('\n'),{...env,l5:(_,a)=>a,xL:e=>e.worldbuilding})
  const run=async(resume=false)=>{
    const workflow=resume?await api.CH(session,'test'):api.xH(opts)
    await workflow.steps.at(-1).executor({},{data:{},writingLanguage:'zh-CN'},callbacks)
  }
  const saved=()=>snapshot.completedChapters=[{chapterNumber:1,draftId:2,version:1,contentHash:hash(body)}]
  reset()
  fail='collision'
  await assert.rejects(api.xH({...opts,autoFillBlueprints:true}).steps[0].executor({},{data:{}},callbacks),/暂停补齐蓝图/)
  await assert.rejects(run(),/已有稿件/)
  assert.deepEqual(events,[])
  reset()
  assert.throws(()=>api.xH({...opts,chapterCount:100000000}),/批量范围过大/)
  assert.throws(()=>api.xH({...opts,startChapterNumber:Number.MAX_SAFE_INTEGER,chapterCount:10}),/批量范围过大/)
  await run()
  assert.deepEqual(events,['write','review','edit','merge','verify','finalize'])
  for(const exists of [true,false]){
    reset();if(exists)saved()
    choices.stageModelIds={}
    await run(true)
    assert.deepEqual(events,[...exists?[]:['write'],'review','edit','merge','verify','finalize'])
  }
  reset();saved();snapshot.pagekinPlan={version:1,enabled:false};await run(true)
  assert.deepEqual(events,['finalize'])
  reset();saved();snapshot.pagekinPlan={version:1,enabled:false};dirty=true
  await assert.rejects(run(true),/手改/);assert(!events.includes('finalize'))
  for(const enabled of [true,false]){
    reset();saved();snapshot.pagekinPlan={...plan,enabled};dirty='typing'
    api.pkPendingBodies.set('open',noop)
    await assert.rejects(run(true),/手改/);assert.deepEqual(events,[])
    api.pkPendingBodies.clear()
  }
  reset();saved();snapshot.completedChapters[0].finalizationId='committed';snapshot.completedChapters[0].postProcessComplete=true;await run(true)
  assert.deepEqual(events,[])
  reset();saved();delete snapshot.pagekinPlan;legacy=true
  assert.equal((await api.CH(session,'test')).steps[0].requiresConfirmation,true)
  await assert.rejects(run(true),/旧审修/);assert.deepEqual(events,[])
  reset();saved();body='新内容';await assert.rejects(run(true),/CHANGED/);assert.deepEqual(events,[])
  reset();hasConflict=true;await assert.rejects(run(),/待合并/);assert.deepEqual(events,['write'])
  reset();fail='race';await assert.rejects(run(),/待合并/);assert.deepEqual(events,['write','review','edit'])
  reset();saved();snapshot.pagekinPlan={version:1,enabled:false};hasConflict=true
  await assert.rejects(run(true),/待合并/);assert.deepEqual(events,[])
  reset();fail='patch';await run();assert.deepEqual(events,['write','review','edit','whole','merge','verify','finalize'])
  reset();repair=true;await run();assert.deepEqual(events.slice(-4),['repair','merge','verify2','finalize'])
  for(const [state,why] of [['rules',/规则/],['after',/规则/],['tab',/手改/],['cancel',/CANCELLED/],['author',/CHANGED/],['evidence',/证据/],['unresolved',/矛盾/]]){
    reset();fail=state;await assert.rejects(run(),why)
    assert(!events.includes('finalize'))
    assert.equal(events.filter(x=>x==='repair').length,state==='unresolved'?1:0)
  }
  reset();items=[{...issue,severity:'error',category:'用词',description:'证据不足，暂无法确认译名是否正确。'}]
  await assert.rejects(run(),/证据不足/);assert.deepEqual(events,['write','review'])
  for(const description of ['[R1] 原问题仍然存在。','[R1] 此处证据不足。','[R1] The issue is still unresolved.']){
    assert.throws(()=>api.pkVerifyItems([{severity:'pass',description,quote:target}],original,1),/冲突/)
  }
  const ok={severity:'pass',description:'[R1] 该处矛盾已解决。',quote:target}
  assert.throws(()=>api.pkVerifyItems([ok,{...ok,description:'[R2] 意外的编号'}],original,1),/编号/)
  for(const tag of ['[R01]','[r1]','[R 1]','［Ｒ１］','[R０１]','[R1] [R2]']){
    assert.throws(()=>api.pkVerifyItems([ok,{...ok,description:tag+' 重复'}],original,1),/编号/)
  }
  for(const text of ['仍有矛盾','仍然存在冲突','问题尚未修复','仍未交代来源','The contradiction remains.']){
    assert.throws(()=>api.pkVerifyItems([{...ok,description:'[R1] '+text}],original,1),/冲突/)
  }
  for(const text of ['未发现时间线矛盾，建议把开头写得更有张力。','建议加强人物关系的描写。','可以更细致地描写人物动机。','No timeline conflict. Consider a faster opening.']){
    const item={category:'文风',severity:'warning',description:text,quote:target}
    assert.equal(api.pkImpact(item),'suggestion',text)
    assert.equal(api.pkImpact({...item,sourceChapter:2}),'critical')
    assert.equal(api.pkImpact({...item,severity:'error'}),'critical')
  }
  for(const text of ['原文仍然存在时间线冲突，建议修正。','建议加强人物关系的描写，但身份有矛盾。','未发现时间线矛盾，但人物动机与前文冲突，建议调整。'])
    assert.equal(api.pkImpact({...issue,category:'文风',description:text}),'critical',text)
  reset();fail='placeholder';await assert.rejects(run(),/生成痕迹/);assert.equal(body,original)
  assert.deepEqual(events,['write','review','edit'])
  reset();fail='duplicate';await assert.rejects(run(),/大段重复/);assert.equal(body,original)
  assert.deepEqual(events,['write','review','edit'])
  assert(prepared&&!merged,'keep a pending revision without merging or finalizing')
  reset();items=[{...issue,category:'文字',description:'错字'}];fail='missed-word'
  await run();assert.deepEqual(events,['write','review','edit','merge','verify','finalize'])
  reset();fail='goals-incomplete';await assert.rejects(run(),/核对/);assert(!events.includes('finalize'))
  reset();fail='goals-on-recheck';await assert.rejects(run(),/核对/);assert(!events.includes('finalize'))
  reset();items=[{...issue,severity:'unknown'}];await assert.rejects(run(),/证据不足/)
  reset();items=[{...issue,category:'文风',description:'略显平淡，可以更有张力。'}];await run();assert.deepEqual(events,['write','review','finalize'])
  reset();items=[{...issue,category:'文字',description:'错别字'}];await run();assert.deepEqual(events,['write','review','edit','merge','finalize'])
  reset();items=[{...issue,category:'时间线'}];await run();assert.deepEqual(events,['write','review','whole','merge','verify','finalize'])
  reset();rules=[{enabled:true,kind:'forbidden_words',severity:'block',stages:[],term:'街市'}];await assert.rejects(run(),/阻断词/);assert.equal(merged,2)

  reset()
  assert.equal(api.pkRoutes('writer',true,{models:[],stageModelIds:{review:'unavailable'}}).review,'writer')
  const ctx={source:{content:original,chapterNumber:41},authorInputs:[{id:'batch-edit-v1',text:'local'}],operation:'refine-from-review',confirmation:{snapshot:{items:[{...issue,decision:'apply'}]}},writingLanguage:'zh-CN'}
  assert.equal(api.pkLightRevision(ctx),false)
  const patch=edits=>api.pkRevisionBody(ctx,JSON.stringify({edits}))
  const valid={id:5,text:fix}
  assert.equal(patch([valid]),original.replace(target,fix))
  for(const bad of [[],[valid,valid],[{...valid,id:2}],[{...valid,id:4}],[{id:5,text:'\n'}],[{id:5,text:target}],[{id:5,text:'其余不变'}],[{id:5,text:'过长'.repeat(100)}]])
    assert.throws(()=>patch(bad),/BATCH_EDIT_INVALID/)
  for(const token of ['【待补：角色去向】','[TODO]','<think>','</analysis>','<|im_end|>','{{draft_content}}','\u202e','```json\n','以下是修改后的完整正文：']){
    const source=token+original
    assert.throws(()=>api.pkBeforeAutoMerge(original,source),/生成痕迹/,token)
    assert.doesNotThrow(()=>api.pkBeforeAutoMerge(source,source.replace(target,fix)))
    assert.throws(()=>api.pkBeforeAutoMerge(source,source+'\n'+token),/生成痕迹/,token)
  }
  const long=original.repeat(12)
  assert.throws(()=>api.pkBeforeAutoMerge(long,long.slice(0,Math.floor(long.length/2))),/大幅缩短/)
  api.pkBeforeAutoMerge(long,long.slice(0,Math.floor(long.length*.9)))
  api.pkBeforeAutoMerge(original,original.replace(target,'她念出三个字：“待补充。”'))
  const fragment='门'.repeat(90)+'。\r\n\r\n'+'钟'.repeat(89)+'１。'
  const passage='他走进院子。\n'+fragment+'\n他又转过身去。'
  const duplicate=passage+'\n　'+fragment.replaceAll('\r','')+'　'
  assert.throws(()=>api.pkBeforeAutoMerge(passage,duplicate),/大段重复.*第 2 段和第 5 段/)
  assert.throws(()=>api.pkBeforeAutoMerge('',fragment+'\n\n***\n'+fragment),/第 1 段和第 4 段/)
  api.pkBeforeAutoMerge(duplicate,duplicate.replace('院子','院落'))
  assert.throws(()=>api.pkBeforeAutoMerge(duplicate,duplicate+'\n'+fragment),/大段重复/)
  api.pkBeforeAutoMerge(passage,duplicate.replaceAll('１','！'))
  api.pkBeforeAutoMerge(passage,duplicate.replace('门','窗'))
  api.pkBeforeAutoMerge(passage,passage+'\n“别动。”\n“别动。”')
  const overlap=Array(3).fill('水'.repeat(90)).join('\n')
  api.pkBeforeAutoMerge('',overlap)
  assert.throws(()=>api.pkBeforeAutoMerge('',overlap+'\n'+'水'.repeat(90)),/大段重复/)
  const astral='𠀀'.repeat(179)+'A'
  assert.throws(()=>api.pkBeforeAutoMerge('',astral+'\n'+astral),/大段重复/)
  api.pkBeforeAutoMerge('',astral.slice(0,-1)+'\n'+astral.slice(0,-1))
  const desktop=read('dist-electron/main.js').toString('utf8')
  const host=desktop.indexOf('function pkNewRepetition(')
  const end=desktop.indexOf('function pkFrozenPlan(',host)
  assert(host>0&&end>host)
  const {pkBeforeAutoMerge:beforeMerge,pkNewRepetition}=vm.runInNewContext(desktop.slice(host,end)+';({pkBeforeAutoMerge,pkNewRepetition})')
  checkPassages(pkNewRepetition)
  assert.throws(()=>beforeMerge(passage,duplicate),/大段重复/)
  beforeMerge(duplicate,duplicate.replace('院子','院落'))
  const scope=(quote,description='过渡')=>api.pkEditScope(original,[{...issue,decision:'apply',quote,description}])
  assert.equal(scope(target).kind,'scene')
  assert.equal(scope('街市里').kind,'full')
  assert.equal(scope(target,'时间线错位').kind,'full')
  const prompt=api.pkEditPrompt(ctx,{prompt:original,systemRole:''})
  assert(prompt.prompt.includes(original)&&prompt.prompt.includes('"id":5')&&prompt.systemRole.includes('edits'))
  const special='作者说 $& {{draft_content}} [[Pagekin.Revision.Source]]'
  const builder={variables:{draft_content:special},withDraftContent(x){this.variables.draft_content=x;return this},build(){return this.variables.draft_content.repeat(2)}}
  assert.equal(api.pkDraftInTemplate(builder,{source:{content:special}}).split(special).length,2)
  const cache=new Map(),history=Array.from({length:40},(_,i)=>({chapterNumber:i+1,content:i===0?'石头上的约定，永远不能忘记。':'街市里的店铺全都关上了门。城外的夜色笼罩着古老的城墙，还有看不见的远山和迟迟没能回到故乡的人们。第'+(i+1)+'段。',identity:{sourceId:'finalized:'+(i+1),revision:1,provenance:'finalized'},source:{}}))
  const frozen={...ctx,history,blueprints:[{chapterNumber:41,title:'第1章至第3章的约定',keyEvents:'街市里的店铺全都关上了门。城外的夜色笼罩着古老的城墙，还有看不见的远山和迟迟没能回到故乡的人们。'}]}
  history[10].content+='藏在后山密室的圣物落在陌生人手里。'
  frozen.blueprints[0].keyEvents+='藏在后山密室的圣物落在陌生人手里。'
  const h=api.pkMaterials(frozen,session,cache).history,one=cache.get('history')
  assert(h.some(x=>x.required&&x.text.includes(history[39].content)))
  for(const i of [1,2,3])assert(h.some(x=>x.identity.sourceId==='finalized:'+i&&x.text.includes(history[i-1].content)))
  assert(h.length<40)
  assert.equal(h.filter(x=>x.required).length,4)
  assert.deepEqual([...api.pkCitations('第三章到第五章，Chapter 81，还有第三家店',90)],[3,4,5,81])
  for(const [raw,numbers] of [
    ['第十一至十五章、第十八、十九章',[11,12,13,14,15,18,19]],
    ['第 ３、７～９ 章；第一百零二章',[3,7,8,9,102]],
    ['第二十章，三个月后，他走过第一家店',[20]],
    ['第22、23章与第２７章',[22,23,27]],
    ['Chapters 2, 6 and 10–12, chapter 23',[2,6,10,11,12,23]],
    ['Chapter 7, 3 months later. Chapter 19 through 21.',[7,19,20,21]],
    ['第一场戏。第一百七十个人。共五章。Chapterhouse。',[]]
  ])assert.deepEqual([...api.pkCitations(raw,140)],numbers,raw)
  assert.equal(api.pkCitations('第9至3章',23),null)
  assert.equal(api.pkCitations('第1至999999999章',100),null)
  const cited={...frozen,authorInputs:[{id:'review-focus',text:'请结合第十一至十三章、十七章。'}]}
  for(const store of [undefined,new Map()]){
    const ranks=api.pkMaterials(cited,session,store).history
    for(const n of [11,12,13,17])assert(ranks.some(x=>x.required&&x.identity.sourceId==='finalized:'+n))
  }
  api.pkMaterials({...frozen,operation:'review-chapter'},session,cache)
  assert.equal(cache.get('history'),one)
  history[0].identity.revision++
  history[0].content='被新材料替换'
  assert(api.pkMaterials(frozen,session,cache).history.some(x=>x.text.includes('被新材料替换')))
  assert.notEqual(cache.get('history'),one)
  console.log('Batch checks passed for launch, restart, model choices, stage identity, rule failures, bounded repair, patch scope, citations and cache invalidation.')
}
