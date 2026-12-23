import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

export function checkRevisionMerge(read){
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const part=(a,b)=>{
    const from=app.indexOf(a),to=app.indexOf(b,from+1)
    assert(from>=0&&to>from,a)
    return app.slice(from,to)
  }
  checkMergeViews(part)
  checkRecoveryText(part)
  const state={mergeChoices:{}},session={leaseId:'one'}
  let current=session
  const X8=Object.assign(fn=>fn(state),{setState:fn=>Object.assign(state,fn(state))})
  const test=runInNewContext([
    part('function pkDraftChanges(','function pkRestoreSpec('),
    part('function pkMergeLines(','function Zre('),
    part('function pkNewRepetition(','function pkBeforeAutoMerge('),
    ';({Xre,pkMergeLines,pkRevisionPlan,pkRevisionText,pkRevisionTarget,pkNewRepetition,pkUnusedEdits,pkTextParts})'
  ].join('\n'),{X8,W:{useMemo:fn=>fn()},Q8:()=>current,z:(a,b)=>a===b})
  const check=(first,second)=>{
    const plan=test.pkRevisionPlan(first,second)
    const collect=side=>plan.segments.flatMap(seg=>seg[side]).map(row=>row.text+row.breakAfter).join('')
    assert.equal(collect('left'),first)
    assert.equal(collect('right'),second)
    assert.equal(test.pkRevisionText(plan,{picks:{}}),first)
    assert.equal(test.pkRevisionText(plan,{picks:plan.hunks.map(()=>'revised')}),second)
    const modes=plan.hunks.map((_,i)=>i%2?'original':'revised')
    const expected=plan.segments.flatMap(seg=>seg.hunk&&modes[seg.hunk.index]==='revised'?seg.right:seg.left)
      .map(row=>row.text).join('\n')
    assert.equal(test.pkRevisionText(plan,{picks:modes}).replace(/\r\n?|\n/gu,'\n'),expected)
    return plan
  }
  for(const [first,second] of [
    ['门外。\n\n灯下。','门外。\n\n插入的一句。\n\n灯下。'],['甲。\r\n\r\n乙。\r\n','甲。\n\n丙。'],
    ['---\n风起云涌\n---\n结尾','---\n风起云涌\n---\n结尾改了'],
    ['开头。\n\n第三句。\n尾声。','第一个新段落。\n开头。\n第三句。\n'],
    ['\n\n',''],['',''],['甲\n乙','甲\r\n乙'],['  \n\n甲\n\n\n乙\n','甲\n乙'],
  ]){check(first,second);check(second,first)}
  let seed=102
  const draw=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*n)}
  const parts=['甲。','乙。','丙。','🐦','', '　','\t','---','　保留缩进','风雨','“旧灯”']
  const random=()=>Array.from({length:draw(38)},()=>parts[draw(parts.length)]).join(draw(2)?'\n':'\r\n')
  for(let i=0;i<400;i++)check(random(),random())
  const a='序。\r\n\r\n起风。\r\n有人来了。\r\n\r\n尾声。\r\n'
  const b=a.replace('风','雾').replace('人','船')
  const open=()=>test.Xre(a,b,'project:41')
  assert.equal(open().hunks.length,2)
  open().choose(0,'revised')
  assert.equal(open().mergedText(),a.replace('风','雾'))
  open().choose(1,'edit')
  assert.equal(test.pkUnusedEdits(open()).length,0)
  const segment=open().hunks[1].segment
  open().choose(1,'revised')
  assert.equal(test.pkUnusedEdits(open()).length,0)
  open().choose(1,'edit')
  open().editSegment(segment,'有人点灯。\n船到了。')
  const combined=b.replace('有船来了。','有人点灯。\r\n船到了。')
  assert.equal(open().mergedText(),combined)
  assert.equal(test.pkRevisionTarget(open(),true,1,1),null)
  assert.equal(test.pkRevisionTarget(open(),true,1,2),0)
  assert.equal(test.pkRevisionTarget(open(),true,4,4),1)
  assert.equal(test.pkRevisionTarget(open(),false,4,4),null)
  open().chooseAll('original')
  assert.equal(test.pkUnusedEdits(open())[0].index,1)
  open().chooseAll('revised')
  open().chooseAll('revised')
  assert.equal(open().mergedText(),b)
  open().undoBulk()
  assert.equal(open().mergedText(),combined)
  assert.equal(open().undoBulk,null)
  assert.equal(test.pkUnusedEdits(open()).length,0)
  open().chooseAll('revised')
  open().choose(1,'edit')
  assert.equal(open().undoBulk,null)
  assert.equal(open().mergedText(),combined)
  const shift=test.Xre('甲\n乙\n丙','开场\n甲\n乙\n改过','shift')
  const locate=(output,start,end=start)=>test.pkRevisionTarget(test.Xre('甲\n乙\n丙','开场\n甲\n乙\n改过','shift'),output,start,end)
  assert.equal(locate(false,4),1)
  assert.equal(locate(true,3),1)
  shift.choose(0,'edit')
  shift.editSegment(shift.hunks[0].segment,'开场\n\n序曲。\r\n第一幕。')
  assert.equal(locate(true,3),0)
  assert.equal(locate(true,4,5),null)
  assert.equal(locate(true,6),1)
  assert.equal(locate(false,4),1)
  for(const pick of ['original','revised']){
    open().chooseAll(pick)
    assert.equal(open().mergedText(),pick==='original'?a:b)
    open().choose(0,'revised');open().choose(1,'edit')
    assert.equal(open().mergedText(),combined)
  }
  assert.equal(test.Xre(a,b+'新稿','project:41').mergedText(),a)
  for(const modified of [a,a+'旧版']){
    const stale=test.Xre(modified,b,'project:41',true)
    stale.chooseAll('revised')
    stale.choose(0,'edit')
    stale.editSegment(segment,'不可写')
    assert.equal(open().mergedText(),combined)
  }
  const old=open()
  current={leaseId:'two'}
  assert.equal(open().mergedText(),a)
  old.chooseAll('original')
  current=session
  assert.equal(open().mergedText(),combined)
  const scene=Array.from({length:10},(_,i)=>'第'+i+'扇窗都亮了起来，窗边挤满了送行的人。').join('\r\n')
  const copy=scene+'\n\n没有人说话。\n\n'+scene
  assert.deepEqual(structuredClone(test.pkNewRepetition(scene,copy,true)),{first:1,again:12,firstEnd:10,againEnd:21})
  assert.equal(test.pkNewRepetition(copy,copy,true),null)
  const long=Array.from({length:2000},(_,i)=>'第'+(i+1)+'盏灯忽然熄灭，走廊上只剩下零星几点月光。').join('\n\n')
  assert.equal(check(long,long.replace('第789盏灯','第七百八十九盏灯')).hunks.length,1)
  console.log('Revision merge OK: exact sources, manual choices, lease, 400 pairs, 2000 paragraphs and full repetition ranges')
  checkRevisionStress(test)
  checkProgressChoices(part)
}

function checkProgressChoices(part){
  const {pkProgressDiff:diff,pkProgressResolve:resolve,pkProgressValid:valid}=runInNewContext([
    part('function pkProgressValid(','function pkMergeSlot('),
    part('function pkProgressDiff(','function PkProgressCompare('),
    ';({pkProgressDiff,pkProgressResolve,pkProgressValid})'
  ].join('\n'))
  const plan={hunks:[{index:0,segment:1}],segments:[{}, {hunk:true}]}
  const choices=[{picks:{},segTexts:{}},{picks:{0:'revised'},segTexts:{}}]
  for(const text of ['','另一版。','\n𠀋\n'])for(const pick of ['original','edit','revised']){
    choices.push({picks:{0:pick},segTexts:{1:text}})
  }
  assert(!valid({picks:{0:'edit'},segTexts:{}},plan))
  assert(!valid({picks:{},segTexts:{0:'落在未改动的位置'}},plan))
  assert(!valid({picks:{2:'revised'},segTexts:{}},plan))
  assert(!valid({picks:{},segTexts:{},beforeAll:{0:'edit'}},plan))
  const pair=x=>[x.picks[0]??'original',x.segTexts[1]]
  for(const base of choices)for(const local of choices)for(const other of choices){
    const rows=diff(plan,base,local,other)
    const auto=resolve(rows,{})
    if(local===other||base===other||base===local){
      assert.deepEqual(pair(auto),pair(base===local?other:local))
      assert(valid(auto,plan))
    }else{
      assert.equal(auto,null)
      assert.deepEqual(pair(resolve(rows,{0:'left'})),pair(local))
      assert.deepEqual(pair(resolve(rows,{0:'right'})),pair(other))
    }
  }
  console.log('Merge progress OK:',choices.length**3,'three-way decisions including hidden and empty manual text')
}

// Deterministic combinations of left, right and multi-line manual choices.
// Verify final text and the paragraph-to-change mapping independently.
function checkRevisionStress(m){
  let seed=7309,variants=0
  function rng(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)}
  const line=['\t甲','乙  ','\u200b灯影','国🌏','　','𠀋','𠀊','\ufeff--','---','“他叫我，\u{1f469}\u200d\u{1f4bb}”','n\u0303','n\u0304','🚀','','αβγ','\u00ad','“”','😄','😋']
  const txt=()=>Array.from({length:rng(14)},()=>line[rng(line.length)]).join(['\r\n','\n'][rng(2)])
  for(const a of line)for(const b of line){
    const p=m.pkTextParts(a,b)
    assert.equal(p.prefix+p.before+p.suffix,a)
    assert.equal(p.prefix+p.after+p.suffix,b)
    for(const x of Object.values(p))assert(x.isWellFormed())
  }
  for(let i=0;i<2600;i++){
    const a=txt(),b=txt()
    const plan=m.pkRevisionPlan(a,b)
    const segTexts=Object.fromEntries(plan.hunks.map(h=>[h.segment,txt()]))
    const pick=['original','revised','edit']
    const cap=Math.min(3**plan.hunks.length,64)
    for(let j=0;j<cap;j++){
      const picks=plan.hunks.map((_,i)=>pick[Math.floor(j/3**i)%3])
      const out=m.pkRevisionText(plan,{picks,segTexts})
      if(picks.every(p=>p==='original'))assert.equal(out,a)
      if(picks.every(p=>p==='revised'))assert.equal(out,b)
      let active=[]
      for(const seg of plan.segments){
        const idx=seg.hunk?.index
        const rows=picks[idx]==='edit'?m.pkMergeLines(segTexts[seg.hunk.segment]):picks[idx]==='revised'?seg.right:seg.left
        for(const row of rows)active.push({text:row.text,h:idx??null})
      }
      assert.equal(out.replace(/\r\n?/gu,'\n'),active.map(x=>x.text).join('\n'))
      const shown=active.filter(x=>x.text.trim())
      if(shown.length){
        const k=rng(shown.length)
        assert.equal(m.pkRevisionTarget({...plan,picks,segTexts},true,k+1,k+1),shown[k].h)
      }
      variants++
    }
  }
  const a=Array.from({length:6000},(_,i)=>'　走廊上第'+i+'扇窗还亮着，风穿过半开的百叶窗。').join('\r\n\r\n')
  const b=a.replace('第4900扇','第四千九百扇').replace('第165扇','第一百六十五扇')
  const start=performance.now(),plan=m.pkRevisionPlan(a,b)
  assert.equal(plan.hunks.length,2)
  assert.equal(m.pkRevisionText(plan,{picks:['revised','original']}),a.replace('第165扇','第一百六十五扇'))
  console.log('Verified',line.length**2,'Unicode pairs,',variants,'mixed output choices, 6000 paragraphs, 2 changes in',Math.round(performance.now()-start),'ms')
}

function checkRecoveryText(part){
  const {pkRecoveryTexts,pkRevisionPlan}=runInNewContext([part('function pkDraftChanges(','function pkRestoreSpec('),part('const pkMergeJobs=new Map()','function Xre('),';({pkRecoveryTexts,pkRevisionPlan})'].join('\n'))
  const values=['',' ', '零\u200b宽', '章尾\n', '\n\n', '灯影\r\n\r\n王家桥。','她说：“不要回头。”\n　船开了。','🦢𠮷', 'A'.repeat(4096),'“人间有味”']
  let count=0
  for(const eol of ['\r\n','\n','\r'])for(const first of values)for(const second of values){
   const original=['港口','汽笛','回声','信','结尾'].join(eol),revised=['港口','旧桥','回声','船票','结尾'].join(eol)
   const slot={original,revised},plan=pkRevisionPlan(original,revised)
   assert.equal(plan.hunks.length,2)
   for(const pick of ['original','edit','revised']){
     const value={picks:{0:pick,1:'edit'},segTexts:{[plan.hunks[0].segment]:first,[plan.hunks[1].segment]:second}}
     const out=pkRecoveryTexts(slot,value)
     assert.equal(out.edits[0].text,first)
     assert.equal(out.edits[1].text,second)
     assert.equal(out.edits[0].used,pick==='edit')
     assert.equal(out.edits[1].used,true)
     const a=pick==='original'?'汽笛':pick==='revised'?'旧桥':first
     assert.equal(out.body,['港口',a,'回声',second,'结尾'].filter(x=>x!=='').map(s=>s.replace(/\r\n?|\n/g,eol)).join(eol))
     count++
   }
  }
  const bad=pkRecoveryTexts({original:null,revised:'甲'},{picks:{2:'edit'},segTexts:{7:'离线手稿'}})
  assert.equal(bad.body,null)
  assert.equal(bad.edits[0].text,'离线手稿')
  console.log('Recovery accuracy:',count,'cases for CRLF/LF/CR, empty, Unicode and unused text. Missing comparison still exposed manual text.')
}

// Exercise the view's unmount callback independently from the live slot.
function checkMergeViews(part){
  const state={mergeChoices:{}},session={leaseId:1},cleanup=[]
  const X8=Object.assign(fn=>fn(state),{setState:fn=>Object.assign(state,fn(state))})
  const W={createElement:(name,props,...children)=>({name,props,children}),Fragment:'fragment',
    useMemo:fn=>fn(),useRef:current=>({current}),useState:x=>[x,()=>{}],
    useEffect:fn=>cleanup.push(fn()),useLayoutEffect:()=>{}}
  const env={W,X8,P:fn=>fn({text:zh=>zh}),Q8:()=>session,z:(a,b)=>a===b,V:'button',LI:'aside',PkProgressStatus:'progress',u8:s=>s.length}
  const {sie,Xre}=runInNewContext([
    part('function pkDraftChanges(','function pkRestoreSpec('),
    part('function pkMergeLines(','function Zre('),
    part('function pkNewRepetition(','function pkBeforeAutoMerge('),
    part('function pkMergeRange(','function cie(e){return e.ok?'),
    ';({sie,Xre})'
  ].join('\n'),env)
  const draft='潮水退去。\r\n\r\n旧港来信。',proposal=draft.replace('来信','回信')
  for(let i=1;i<=300;i++){
    const key='synthetic:'+i,slot={queue(v){this.value={picks:v.picks,segTexts:v.segTexts,beforeAll:v.beforeAll}}}
    const open=()=>Xre(draft,proposal,key,false,slot)
    const mount=()=>sie({data:{choicesKey:key,originalContent:draft,modifiedContent:proposal,progress:slot},versionLabel:'v1'})
    const line='未存的手稿 '+i
    mount()
    open().choose(0,'edit')
    open().editSegment(open().hunks[0].segment,line)
    assert(state.mergeChoices[key])
    const first=cleanup.pop()
    if(i%2===0){
      const replacement={slot:{value:'newer'}}
      state.mergeChoices[key]=replacement
      first()
      assert.equal(state.mergeChoices[key],replacement)
      delete state.mergeChoices[key]
    }else first()
    assert.equal(Object.keys(state.mergeChoices).length,0)
    mount()
    assert.equal(open().mergedText(),draft.replace('旧港来信。',line))
    cleanup.pop()()
  }
  console.log('300 synthetic comparisons passed. Unmount released inactive keys, preserved replacement views and restored pending manual edits.')
}

// Use the renderer plan and word counter with the shipped revision
// repository. Close and reopen the disposable book before checking receipts.
export async function checkRevisionSQLite({api,database,Database,dir,app}){
  const part=(from,to)=>{
    const start=app.indexOf(from),end=app.indexOf(to,start+1)
    assert(start>=0&&end>start,from)
    return app.slice(start,end)
  }
  const {pkRevisionPlan,pkRevisionText,u8}=runInNewContext([
    part('var n8=/','var f8=0;function p8('),
    part('function pkDraftChanges(','function pkTextParts('),
    part('function pkMergeLines(','var p$=(e,t)=>'),
    ';({pkRevisionPlan,pkRevisionText,u8})'
  ].join('\n'))
  if(api.pkProgressHost)await checkSwitchWithProgress(part)
  checkPreferredRevision(part)
  if(api.chapterIndex)await checkDirectoryFacts(part)
  const root=fs.mkdtempSync(path.join(dir,'manual-revision-'))
  const folder=path.join(root,'.ai-novel'),projectId=crypto.randomUUID()
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'project.json'),JSON.stringify({schemaVersion:1,kind:'ai-novel-project',
    projectId,createdAt:new Date().toISOString(),storageFormat:'ai-novel',storageVersion:1}))
  database.r(root)
  const file=path.join(folder,'project.db')
  let db=new Database(file)
  database.fixtureDB(db,root)
  const reopen=()=>{
    database.n()
    assert.equal(database.o(root).sealedRootCount,0)
    db=database.a()
    assert(db?.open)
    assert.equal(db.pragma('foreign_keys',{simple:true}),1)
  }
  try{
    db.exec("INSERT INTO project_core(id,project_name) VALUES('main','合并核对')")
    const requests=[]
    for(const [i,kind] of ['original','revised','mixed'].entries()){
      const id=i+1
      const old='---\r\n旧港来信\r\n---\r\n　汽笛三声。\r\n他站在桥上。\r\n\r\n终。\r\n'
      const suggestion=old.replace('三声','两声').replace('桥上','船上').replaceAll('\r\n','\n')
      db.prepare('INSERT INTO contents(body) VALUES(?)').run(old)
      db.prepare("INSERT INTO drafts_all(id,chapter_number,version,status,content_id,word_count) VALUES(?,?,1,'draft',last_insert_rowid(),?)").run(id,id,u8(old))
      const proposal=api.Y2.create({baseDraftId:id,expectedSource:api.Rr.getFull(id),
        revisionType:'manual',content:suggestion,wordCount:u8(suggestion)})
      const received=api.Y2.getFull(proposal.id)
      const plan=pkRevisionPlan(received.sourceDraft.content,received.content)
      assert.equal(plan.hunks.length,2)
      const picks=kind==='mixed'?['revised','edit']:[kind,kind]
      const segTexts={[plan.hunks[1].segment]:'他已过桥。\n\n　🐦 飞过屋檐。'}
      const mergedContent=pkRevisionText(plan,{picks,segTexts})
      const expected=kind==='mixed'?old.replace('三声','两声').replace('他站在桥上。','他已过桥。\r\n\r\n　🐦 飞过屋檐。'):
        kind==='original'?old:suggestion
      assert.equal(mergedContent,expected)
      const request={revisionId:proposal.id,targetDraftId:id,expectedDraftContent:old,mergedContent,wordCount:u8(mergedContent)}
      if(api.pkProgressHost){
        const send=(op,extra={},conn=db)=>api.pkProgressHost(conn,projectId,{id:proposal.id,op,project:projectId,...extra})
        const {source,tag}=send('open')
        assert(source&&tag===null)
        const indexed=()=>api.chapterIndex(db,[id]).revisions[0]
        assert.equal(indexed().pkState,'mergeable')
        assert.equal(indexed().pkSaved,0)
        assert.throws(()=>db.transaction(()=>{
          for(const field of ['source_draft_chapter_number','source_draft_version','source_draft_status','source_content']){
            db.exec('SAVEPOINT legacy')
            db.prepare('UPDATE revisions SET '+field+'=NULL WHERE id=?').run(proposal.id)
            assert.equal(indexed().pkState,'unsourced')
            db.exec('ROLLBACK TO legacy; RELEASE legacy')
          }
          db.prepare('UPDATE revisions SET source_content=? WHERE id=?').run(old.replaceAll('\r\n','\n'),proposal.id)
          assert.equal(indexed().pkState,'edited')
          throw Error('ROLLBACK_INDEX')
        })(),/ROLLBACK_INDEX/)
        assert.throws(()=>send('open',{project:'other'}),/PROJECT_SESSION_CHANGED/)
        assert.throws(()=>send('save',{source,tag,value:{picks:{0:'unknown'},segTexts:{}}}),/INVALID_MERGE_PROGRESS/)
        const value={picks:{...picks},segTexts,beforeAll:{0:'revised'}}
        const blank={picks:{},segTexts:{},beforeAll:null}
        assert.throws(()=>db.transaction(()=>{
          const head='pagekin:merge:v1:'+proposal.id+'\n',json=JSON.stringify({source,value:blank})
          const hash=createHash('sha256').update(head+json).digest('hex')
          db.prepare('INSERT INTO contents(id,body) VALUES(?,?)').run(api.pkProgressKey(proposal.id),head+hash+'\n'+json)
          assert.equal(indexed().pkSaved,0)
          assert.equal(send('open').value,undefined)
          assert.equal(api.Y2.mergeIntoDraft({...request,pagekinBatch:true},db,projectId).targetDraftId,id)
          throw Error('ROLLBACK_LEGACY')
        })(),/ROLLBACK_LEGACY/)
        for(const state of [{...blank,picks:{0:'original'}},{...blank,segTexts:{1:''}},{...blank,beforeAll:{}}]){
          const started=send('save',{source,tag,value:state})
          assert(started.tag)
          assert.equal(indexed().pkSaved,1)
          assert.equal(send('save',{source,tag,value:blank}).problem,'conflict')
          assert.deepEqual(send('open').value,state)
          assert.deepEqual(send('save',{source,tag:started.tag,value:blank}),{tag:null})
          assert.equal(api.pkProgressRead(db,proposal.id),null)
          assert.equal(indexed().pkSaved,0)
          assert.equal(send('save',{source,tag:started.tag,value:state}).problem,'conflict')
        }
        assert.throws(()=>db.transaction(()=>{
          assert.equal(api.Y2.mergeIntoDraft({...request,pagekinBatch:true},db,projectId).targetDraftId,id)
          throw Error('ROLLBACK_AUTO')
        })(),/ROLLBACK_AUTO/)
        const next=send('save',{source,tag,value})
        assert(next.tag)
        assert.equal(send('save',{source,tag,value}).tag,next.tag)
        assert.equal(api.Rr.getFull(id).content,old)
        assert.equal(api.Y2.getFull(proposal.id).status,'pending')
        reopen()
        const restored=send('open')
        assert.deepEqual(restored.value,value)
        assert.equal(pkRevisionText(plan,restored.value),expected)
        if(kind==='mixed'){
          const size=send('save',{source,tag:next.tag,value:{...value,segTexts:{1:'字'.repeat(1400000)}}})
          assert.equal(size.problem,'size')
          assert.equal(send('open').tag,next.tag)
          // Exercise the renderer queue against the real SQLite repository
          // with two distinct leases. Only IPC itself is substituted.
          const newWindow=()=>{
            const session={projectPath:root,projectId,leaseId:crypto.randomUUID()}
            const env={setTimeout,clearTimeout,Q8:()=>session,z:(a,b)=>a===b,pK:async()=>{},
              X8:{setState:()=>{}},poCall:async(s,q)=>{
                assert.equal(s,session)
                assert.equal(q.action,'mergeProgress')
                return structuredClone(api.pkProgressHost(db,projectId,structuredClone(q)))
              }}
            const open=runInNewContext([
              part('function pkDraftChanges(','function pkTextParts('),
              part('const pkMergeJobs=new Map()','function Xre('),'pkReadProgress'
            ].join('\n'),env)
            return open(session,proposal.id,root).then(r=>r.progress)
          }
          const first=await newWindow(),other=await newWindow()
          assert.equal(first.status(),'restored')
          assert.equal(pkRevisionText(plan,first.value),expected)
          const latest={...value,segTexts:{[plan.hunks[1].segment]:'他折回桥上。'}}
          first.queue(latest)
          assert(await first.flush())
          other.queue({...value,picks:{0:'original',1:'edit'}})
          assert.equal(await other.flush(),false)
          assert.equal(other.status(),'conflict')
          assert.deepEqual(other.problem.value.segTexts,latest.segTexts)
          assert.equal(send('open').tag,first.tag)
          assert(await other.reconcile(other.problem,other.value,value))
          assert.equal(other.tag,next.tag)
          const rescue=runInNewContext([
            part('function pkDraftChanges(','function pkTextParts('),
            part('const pkMergeJobs=new Map()','function Xre('),'pkRecoveryTexts'
          ].join('\n'))
          for(const action of ['discard','merge']){
            const local=await newWindow()
            db.exec('SAVEPOINT remote_close')
            try{
              local.queue(latest)
              const pending=local.value
              assert.equal(local.abandon(pending),false,'cannot abandon a queued write')
              if(action==='discard')api.Y2.markDiscarded(proposal.id,db)
              else api.Y2.mergeIntoDraft({...request,pkProgress:{source,tag:next.tag}},db,projectId)
              assert.equal(send('open').problem,'closed')
              assert.equal(await local.flush(),false)
              assert.equal(local.status(),'closed')
              const result=rescue(local,local.value)
              assert.equal(result.body,pkRevisionText(plan,latest))
              assert.equal(result.edits[0].text,'他折回桥上。')
              assert.equal(result.edits[0].used,true)
              local.queue({...latest,picks:{0:'revised',1:'original'}})
              assert.equal(await local.flush(),false)
              const hidden=rescue(local,local.value)
              assert.equal(hidden.edits[0].used,false)
              assert.equal(hidden.edits[0].text,'他折回桥上。')
              assert(!hidden.body.includes('他折回桥上。'))
              assert.equal(local.abandon(pending),false,'stale confirmation')
              assert.equal(local.abandon(local.value),true)
              assert.equal(local.abandon(local.value),false,'no double discard')
              assert.equal(api.pkProgressRead(db,proposal.id),null)
              assert.equal(api.Rr.getFull(id).content,action==='merge'?expected:old)
              assert.equal(api.Y2.getFull(proposal.id).status,action==='merge'?'merged':'discarded')
            }finally{db.exec('ROLLBACK TO remote_close; RELEASE remote_close')}
            assert.equal(send('open').tag,next.tag)
          }
          console.log('SQLite orphaned edits OK: late discard and merge, exact preview, hidden manual text, stale confirmation and no write-back')
          reopen()
          assert.equal(pkRevisionText(plan,(await newWindow()).value),expected)
          assert.equal(api.Rr.getFull(id).content,old)
          console.log('SQLite renderer roundtrip OK: two leases, size limit, conflict, explicit choice and project reopen')
        }
        const second=new Database(file)
        try{
          assert.equal(send('save',{source,tag,value:{...value,segTexts:{}}},second).problem,'conflict')
          assert.equal(send('open',{},second).tag,next.tag)
        }finally{second.close()}
        assert.throws(()=>api.Y2.mergeIntoDraft({...request,pagekinBatch:true},db,projectId),/暂存/)
        assert.throws(()=>api.Y2.mergeIntoDraft({...request,pkProgress:{source,tag}},db,projectId),/进度已变化/)
        assert.throws(()=>api.Y2.replacePending({baseDraftId:id,expectedSource:api.Rr.getFull(id),revisionType:'manual',
          content:'替换版本',wordCount:4},db),/暂存/)
        assert.equal(api.Y2.getPending(id,projectId).length,1)
        assert.equal(send('open').tag,next.tag)
        request.pkProgress={source,tag:next.tag}
        const key=api.pkProgressKey(proposal.id)
        assert.throws(()=>db.transaction(()=>{
          api.Y2.markDiscarded(proposal.id,db)
          assert.equal(indexed().pkSaved,0)
          assert.equal(indexed().pkState,null)
          assert.equal(api.pkProgressRead(db,proposal.id),null)
          throw Error('ROLLBACK_DISCARD')
        })(),/ROLLBACK_DISCARD/)
        assert.equal(send('open').tag,next.tag)
        assert.throws(()=>db.transaction(()=>{
          db.prepare('UPDATE contents SET body=? WHERE id=?').run('unrelated record',key)
          assert.equal(indexed().pkSaved,0)
          assert.throws(()=>send('open'),/COLLISION/)
          assert.throws(()=>send('save',{source,tag:next.tag,value}),/COLLISION/)
          assert.equal(db.prepare('SELECT body FROM contents WHERE id=?').pluck().get(key),'unrelated record')
          throw Error('ROLLBACK_COLLISION')
        })(),/ROLLBACK_COLLISION/)
        assert.equal(send('open').tag,next.tag)
      }
      if(kind==='mixed'){
        const other=new Database(file)
        try{
          const write=other.prepare('UPDATE contents SET body=? WHERE id=(SELECT content_id FROM drafts WHERE id=?)')
          write.run(old+'晚到的手稿',id)
          assert.equal(api.chapterIndex(db,[id]).revisions[0].pkState,'edited')
          if(api.pkProgressHost)assert.equal(api.pkProgressHost(db,projectId,{op:'save',project:projectId,
            id:proposal.id,...request.pkProgress,value:{picks:{},segTexts:{}}}).problem,'changed')
          assert.throws(()=>api.Y2.mergeIntoDraft(request,db,projectId),/REVISION_TARGET_CHANGED/)
          assert.throws(()=>api.Y2.mergeIntoDraft({...request,expectedDraftContent:old+'晚到的手稿'},db,projectId),/REVISION_SOURCE_MISMATCH/)
          assert.equal(api.Rr.getFull(id).content,old+'晚到的手稿')
          assert.equal(api.Y2.getPending(id,projectId).length,1)
          write.run(old,id)
        }finally{other.close()}
      }
      assert.equal(api.Y2.mergeIntoDraft(request,db,projectId).targetDraftId,id)
      assert.equal(api.chapterIndex(db,[id]).revisions[0].pkState,null)
      if(api.pkProgressHost)assert.equal(api.pkProgressRead(db,proposal.id),null)
      requests.push(request)
    }
    reopen()
    for(const request of requests){
      const id=request.targetDraftId
      assert.equal(api.Y2.getPending(id,projectId).length,0)
      assert.equal(api.Y2.getFull(request.revisionId).status,'merged')
      assert.equal(api.Rr.getFull(id).content,request.mergedContent)
      assert.equal(api.Rr.getFull(id).wordCount,request.wordCount)
      assert.equal(api.Y2.mergeIntoDraft(request,db,projectId).idempotent,true)
      assert.throws(()=>api.Y2.mergeIntoDraft({...request,mergedContent:'重复提交了另一版'},db,projectId),/REVISION_ALREADY_MERGED/)
      assert.equal(api.Rr.getFull(id).content,request.mergedContent)
    }
    console.log('SQLite manual revision OK: original, revision, manual CRLF, two connections, reopen and idempotent retry')
    checkLargeIndex(api,db)
    if(api.pkProgressHost)console.log('SQLite merge progress OK: reopen, CAS, automatic merge and replacement blocked, discard, collision and cleanup')
  }finally{if(db.open)database.n()}
}

function checkLargeIndex(api,db){
  const ids=Array.from({length:1000},(_,i)=>i+20)
  assert.throws(()=>api.chapterIndex(db,ids.slice(0,257)),/INVALID_DRAFT_IDS/)
  assert.throws(()=>api.chapterIndex(db,[]),/INVALID_DRAFT_IDS/)
  assert.throws(()=>api.chapterIndex(db,['1']),/INVALID_DRAFT_IDS/)
  const body='返航的钟声在雨中停了。\r\n'.repeat(200)
  db.transaction(()=>{
    const text=db.prepare('INSERT INTO contents(body) VALUES(?)')
    const draft=db.prepare("INSERT INTO drafts_all(id,chapter_number,version,status,content_id,word_count) VALUES(?,?,1,'draft',?,2200)")
    const revision=db.prepare("INSERT INTO revisions(base_draft_id,revision_index,revision_type,source_draft_chapter_number,source_draft_version,source_draft_status,source_content,content_id,word_count) VALUES(?,1,'manual',?,1,'draft',?,?,2200)")
    const review=db.prepare("INSERT INTO reviews(base_draft_id,review_index,content_id) VALUES(?,1,?)")
    for(const id of ids){
      draft.run(id,id,text.run(body).lastInsertRowid)
      revision.run(id,id,id%2?body:body+'改',text.run('修改稿').lastInsertRowid)
      review.run(id,text.run('核对报告').lastInsertRowid)
    }
  })()
  const rows=[],reports=[],start=performance.now()
  for(let i=0;i<ids.length;i+=256){
    const {reviews,revisions}=api.chapterIndex(db,ids.slice(i,i+256))
    reports.push(...reviews)
    rows.push(...revisions)
  }
  const ms=Math.round(performance.now()-start)
  assert.equal(rows.length,1000)
  assert.equal(reports.length,1000)
  assert(reports.every(x=>x.pkDraftStatus==='draft'&&x.reviewIndex===1&&!('content' in x)))
  assert.deepEqual(rows.map(x=>x.baseDraftId),ids)
  assert(rows.every(x=>x.pkState===(x.baseDraftId%2?'mergeable':'edited')&&x.pkSaved===0))
  const size=Buffer.byteLength(JSON.stringify({rows,reports}))
  assert(size<260000)
  console.log('SQLite chapter index OK: 1000 revisions and 1000 reviews, 4 calls, '+size+' metadata bytes in '+ms+' ms, no manuscript bodies')
}

async function checkDirectoryFacts(part){
  const session={projectId:'fixture',projectPath:'test'},store={},calls=[]
  let answer,cycleStatus
  const env={z:(a,b)=>a===b,ye:()=>session,X8:{setState:f=>Object.assign(store,f(store))},
    pL:()=>null,mL:(_,id)=>id,H:{invokeWithProjectSession:async(s,channel,id)=>{
      assert.equal(s,session)
      calls.push(channel)
      if(channel==='db:chapter-fact-index')return answer(id)
      if(channel==='db:review-get-full')return {content:'{}'}
      if(channel==='db:review-cycle-get')return {revisionStatus:cycleStatus}
      if(channel==='db:draft-get-full')return {id:1,content:'旧稿'}
      if(channel==='db:revision-get-full')return {sourceDraft:{id:1,content:'旧稿'}}
      throw Error('Unexpected '+channel)
    }}}
  const {M8,pK,pkIndexedFacts}=runInNewContext([
    part('function M8(','var N8='),part('function cK(','function mK('),
    ';({M8,pK,pkIndexedFacts})'
  ].join('\n'),env)
  let cases=0
  for(const status of ['draft','reviewed','revised','finalized']){
    for(const lastMergedAt of [null,'1','2','3'])for(const state of [null,'mergeable','edited','unsourced']){
      for(cycleStatus of [null,'pending','merge-committed']){
        const rows=lastMergedAt?[{status:'merged',updatedAt:lastMergedAt}]:[]
        if(state)rows.push({id:4,status:'pending',pkState:state,pkSaved:1})
        const reviews=[{id:3,reviewIndex:2,createdAt:'2',pkDraftStatus:status},{id:2,reviewIndex:1,createdAt:'1',pkDraftStatus:status}]
        const expected=M8(status,{latestReview:{createdAt:'2',cycleStatus},lastMergedAt,mergeable:state==='mergeable'?[4]:[]})
        const summary=await pkIndexedFacts(rows,reviews,session)
        assert.equal(M8(status,summary),expected)
        assert.equal(summary.savedMerges.length,state?1:0)
        cases++
      }
    }
  }
  const drafts=Array.from({length:1000},(_,i)=>({id:i+1}))
  calls.length=0
  answer=ids=>({revisions:ids.map(id=>({baseDraftId:id,id,status:'pending',pkState:'mergeable'})),
    reviews:ids.map(id=>({baseDraftId:id,id,pkDraftStatus:'draft',reviewIndex:1,createdAt:'1'}))})
  await pK(drafts,session)
  assert.deepEqual(calls,Array(4).fill('db:chapter-fact-index'))
  assert.equal(Object.keys(store.chapterFacts.byDraft).length,1000)
  let release
  answer=()=>new Promise(r=>{release=r})
  const slow=pK([{id:1}],session)
  answer=()=>({reviews:[],revisions:[{id:7,baseDraftId:1,status:'pending',pkState:'edited',pkSaved:1}]})
  await pK([{id:1}],session)
  release({reviews:[],revisions:[]})
  await slow
  assert.equal(store.chapterFacts.byDraft[1].savedMerges[0],7)
  answer=()=>({reviews:[],revisions:[{id:8,baseDraftId:1,status:'pending'}]})
  await pK([{id:1}],session)
  assert.equal(store.chapterFacts.byDraft[1].mergeable[0],8)
  assert.deepEqual(calls.slice(-2),['db:draft-get-full','db:revision-get-full'])
  console.log('Directory phase parity OK: '+cases+' combinations, 1000 drafts in 4 calls, late responses and legacy fallback')
}

function checkPreferredRevision(part){
  const active={leaseId:1},old={leaseId:2},pkMergeJobs=new Map()
  const select=runInNewContext(part('function pkPreferredRevision(','function pkPendingProgress(')+';pkPreferredRevision',
    {pkMergeJobs,Q8:()=>active,z:(a,b)=>a===b})
  const items=[1,2,3].map(id=>({id,baseDraftId:8}))
  const pick=(ids=[1,2,3],saved=[1])=>select(items,ids,saved)?.id
  const queued=(revisionId,state,session=active,draftId=8)=>({revisionId,session,draftId,status:()=>state})
  assert.equal(pick(),1)
  assert.equal(pick([1,2,3,4],[]),3)
  assert.equal(pick([1,2,3],[1,3]),3)
  assert.equal(pick([],[]),undefined)
  pkMergeJobs.set(2,queued(2,'failed',old))
  assert.equal(pick(),1)
  pkMergeJobs.set(2,queued(2,'failed',active,10))
  assert.equal(pick(),1)
  pkMergeJobs.set(2,queued(2,'saving'))
  assert.equal(pick(),2)
  pkMergeJobs.set(3,queued(3,'conflict'))
  assert.equal(pick(),3)
  assert.equal(pick([1,2]),2)
  assert.equal(pick([1]),1)
  pkMergeJobs.set(2,queued(2,'failed'))
  assert.equal(pick(),2)
  console.log('Merge return priority OK: failed write, conflict, saving, saved, missing revisions and other book sessions')
}

async function checkSwitchWithProgress(part){
  const book={path:'synthetic'},session={projectId:'one',leaseId:'live'},state={tabs:[],draftLedgers:{}}
  const notes=[],writes=[]
  let refuse=true
  const env={setTimeout,clearTimeout,Q8:()=>session,z:(a,b)=>a===b,Y:{getState:()=>state},
    X:{getState:()=>({currentProject:book})},Z:{warning:message=>notes.push(message)},P:{getState:()=>({text:zh=>zh})},
    poHoldEdits:()=>false,pkFlushBodies(){},K6:()=>'',q6:()=>true,Fb:(a,b)=>a===b,o6:()=>0,G6:()=>false,
    poCall:async(s,q)=>{
      assert.equal(s,session)
      if(refuse)throw Error('controlled write failure')
      writes.push(q.value.segTexts[0])
      return {tag:'v'+writes.length}
    }}
  const gate=runInNewContext([
    part('function vb(e,t){let n=Y.getState();','function xb('),
    part('const pkMergeJobs=new Map()','function pkMergeLines('),
    part('var p$=(e,t)=>','function Xre('),';({bb,yb,pkMergeSlot})'
  ].join('\n'),env)
  const slot=gate.pkMergeSlot(session,3,{source:'one',tag:null,revision:{sourceDraft:{chapterNumber:1}}})
  const put=text=>slot.queue({picks:{0:'edit'},segTexts:{0:text}})
  put('留在当前作品。')
  assert.equal(await gate.bb(book),null)
  assert.match(notes[0],/未能暂存/)
  assert.equal(slot.status(),'failed')
  refuse=false
  const ready=await gate.bb(book)
  assert.equal(ready.decision,'clean')
  assert(gate.yb(book,ready))
  put('离开前再次修改。')
  assert(!gate.yb(book,ready))
  assert(gate.yb(book,await gate.bb(book)))
  assert.deepEqual(writes,['留在当前作品。','离开前再次修改。'])
  console.log('Merge progress on project switch OK: failed save, retry and a late edit')
}
