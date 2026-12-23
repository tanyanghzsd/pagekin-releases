// Exercise trusted, hash-checked 1.5.3 bundle functions against in-memory
// fakes. No Electron, web browser, database, model or project is started.
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { spawnSync } from 'node:child_process'

function section(text, start, end) {
  const i = text.indexOf(start)
  const j = text.indexOf(end, i + start.length)
  assert(i >= 0 && j > i, start)
  return text.slice(i, j)
}

// Lazy menus and SVG accessibility labels may use escaped translations.
// The v2 receipt identifier is legitimate when reading historical reports.
function containsRetiredAction(source){
  const character=(digits,base,original)=>{
    const cp=Number.parseInt(digits,base)
    return cp<=0x10ffff?String.fromCodePoint(cp):original
  }
  const normalized=source
    .replace(/\\(?:u(?:\{([0-9a-f]{1,6})\}|([0-9a-f]{4}))|x([0-9a-f]{2}))/ig,
      (original,point,unit,byte)=>character(point||unit||byte,16,original))
    .replace(/&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));/ig,
      (original,hex,decimal)=>character(hex||decimal,hex?16:10,original))
    .normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]+/gu,'')
  return /(?:[仅僅](?:做|看|检查|执行)?文[风風](?:[审審][稿核]|校[对對])|[单單][独獨]文[风風][审審][核稿]|style[-_]?onlyreview|reviewstyleonly|stylereviewonly|reviewstyle\(|reviewproseonlyagainst)/iu.test(normalized)
}

export function checkReview(read, files) {
  // Menus and translations can move into a lazy bundle. Don't mistake
  // the legacy receipt decoder for an active action or model prompt.
  for(const action of ['\\u4ec5文\\u{98ce}审&#26680;', '單獨文風審稿', '仅 文\u200b风 审 核',
    'Style&#x2d;only review','Review style \\x6fnly','reviewStyle (','Ｓｔｙｌｅ review only'])
    assert(containsRetiredAction(action),action)
  for(const valid of ['pagekin:style-only:v2','保持文风精修','内置文风卡片','常规审稿'])
    assert(!containsRetiredAction(valid),valid)
  let checked=0
  for(const [path,info] of files){
    if(info.offset===undefined||!/^dist(?:-electron)?\/.*\.(?:[cm]?js|html|css|json|svg|map|txt)$/i.test(path))continue
    const text=read(path).toString('utf8')
    assert(!/仅文风/u.test(text)&&!containsRetiredAction(text),
      'Retired review action found in '+path)
    checked++
  }
  assert(checked>100,'Missing application files')
  const app = read('dist/assets/App-DTF5x-a2.js').toString()
  const main = read('dist-electron/main.js').toString()
  for (const js of [app, main]) {
    const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: js, encoding: 'utf8', windowsHide: true
    })
    assert.equal(result.status, 0, result.stderr?.slice(-480))
    assert.doesNotMatch(js, /仅文风|文风意见|文风校对|Style review only|reviewStyle\(|input\.style|Review prose only against/)
  }
  assert.doesNotMatch(app, /\bjM\b|\bNM\b|this\.styleOnly/)
  assert.match(app, /保持文风精修/)
  assert.match(app, /Preparing the continuity review/)
  const marker = 'pagekin:style-only:v2'
  const focus = '剧情连贯性、剧情合理性、角色状态、前后章节串联、连读与推进、表达尺度'
  const jsx = (type, props) => ({type, ...props})
  const noop = () => {}
  const scope = {
    pkPlaces: new Map(),
    G: {jsx, jsxs: jsx, Fragment: 'fragment'}, NA: {createPortal: node => node},
    W: {useRef: current => ({current}), useEffect: fn => fn(), useCallback: fn => fn, useMemo: fn => fn(),
      useState: value => [typeof value === 'function' ? value() : value, noop]},
    P: pick => pick({text: zh => zh, t: key => key, locale: 'zh-CN'}),
    zx: pick => pick({loaded:true,models:[{id:'mock',purposes:['generation']}],stageModelIds:{},defaultModelId:'mock'}), TK: () => ({chapters: []}),
    usePkFinalTerms: () => null,
    Hre: () => ({items: []}), RA: noop, IY: noop, RY: noop, wie: () => ({}),
    v8: pick => pick({draftsByChapter: {}}), Jb: () => '第一章', u8: () => 12,
    mA: () => 'Ctrl S', ZJ: ['draft', 'reviewed', 'revised']
  }
  for (const key of 'V BA Lt iQ hr fT LI JH HT BB Eie nt Tr qn uie jie'.split(' ')) scope[key] = key
  const chapter = runInNewContext([
    section(app, 'function Fx(e){return e.purposes', 'var Rx=null,'),
    section(app, 'function usePkDraftActions(', 'function PkModelHelp('),
    section(app, 'function Oie(', 'function Aie('),
    section(app, 'function o$(', 'function Ure('),
    section(app, 'function Zre(', 'var Qre='),
    section(app, 'function rie(', 'function g$('),
    section(app, 'function Mie(', 'function Nie('), 'Mie'
  ].join('\n'), scope)
  const report = {summary:'旧记录', items:[{
    category:'文风', severity:'warning', description:'示例', quote:'甲', replacement:'乙', rule:'规则'
  }]}
  const calls = []
  function render(stage, reopen, review = null, focus = false, busy = false) {
    const store = {sheet: null}
    scope.X8 = Object.assign(pick => pick(store), {
      setState: patch => Object.assign(store, patch), getState: () => store
    })
    const meta = {id: 1, chapterNumber: 1, version: 2, status: stage, dependenciesStale: false,
      sourceDependencies: reopen ? [{chapterNumber: 1}] : []}
    const draft = {meta, pendingRevisions: [], canFinalize: true, isChapterBusy: busy, review: value => calls.push(value)}
    const args = {draft, tab:{id:'tab',filePath:'draft',content:'示例'}, chapterNumber: 1, annotation: null,
      stage, focus, review: review && {report: JSON.stringify(review), reviewId: 3}, sheetSlot:{}}
    const tree = chapter(args)
    const buttons = tree.children[0].children[0].children
    return {buttons, store, rerender: () => chapter(args)}
  }
  scope.pkPlaces.set('tab',{reopened:true})
  assert.equal(render('reviewed',false,report).store.sheet,null)
  scope.pkPlaces.clear()
  for (const reopened of [false, true]) {
    for (const immersed of [false, true]) {
      const {buttons} = render('draft', reopened, null, immersed)
      assert.equal(buttons[0].label,'AI 审稿')
      assert.equal(buttons[0].optionsLabel,'检查维度')
      assert.equal(buttons[0].children[1].length,6)
      buttons[0].onRun()
      assert.equal(calls.pop(),focus)
      assert.equal(buttons[1].label,'更多操作')
    }
    assert(render('draft', reopened, null, false, true).buttons[0].disabled)
    for (const stage of ['reviewed','revised']) {
      const {buttons} = render(stage, reopened)
      buttons.find(button => button.children === '重新审稿').onClick()
      assert.equal(calls.pop(), focus)
    }
  }
  for (const [stage, label] of [['final','重新打开修改'],['merge','打开修稿合并'],['archived','回到当前稿']]) {
    assert(render(stage, false).buttons.some(button => [button?.children].flat().includes(label)))
  }
  const available=scope.zx
  const model={id:'reader',purposes:['generation']}
  const action=runInNewContext([
    section(app,'function Fx(e){return e.purposes','var Rx=null,'),
    section(app,'function usePkDraftActions(','function PkModelHelp('),
    'usePkDraftActions'
  ].join('\n'),scope)
  for(const [defaultId,review,refinement,allowed] of [
    [null,null,null,[false,false]],
    [null,'reader','missing',[true,false]],
    [null,'missing','reader',[false,true]],
    ['reader',null,'reader',[true,true]],
    ['embedding',null,null,[false,false]],
    ['reader','missing','missing',[true,true]]
  ]){
    scope.zx=pick=>pick({loaded:true,models:[model,{id:'embedding',purposes:['embedding']}],defaultModelId:defaultId,stageModelIds:{review,refinement}})
    const guard=action('chapter')
    assert.deepEqual([guard.start('review'),guard.start('refinement')],allowed)
    render('draft',false).buttons[0].onRun()
    assert.equal(calls.length,Number(allowed[0]))
    if(allowed[0])assert.equal(calls.pop(),focus)
  }
  scope.zx=available
  const past = render('reviewed', false, report)
  assert.equal(past.store.sheet, null)
  past.buttons.find(b => b.label === '更多操作').groups[0].items.find(i => i.id === 'report').onSelect()
  const sheet = past.rerender().children.find(c => c?.report?.summary === '旧记录')
  const panel = sheet.type(sheet)
  assert.match(JSON.stringify(panel), /建议修改　乙/)
  assert.doesNotMatch(JSON.stringify(panel), /textarea|采纳|onClick/)
  const normal = render('reviewed', false, {summary:'普通报告',
    items:[{category:'文风', severity:'warning', description:'示例', quote:'甲'}]})
  assert.equal(normal.store.sheet?.kind, 'review')
  assert(normal.rerender().children.some(c => c?.type === 'jie'))
  assert.equal(calls.length, 0)

  const active = read('dist-electron/m03-review-cycle-CY9EqHNc.js').toString()
  const Ve = runInNewContext(section(active, 'function te(e) {\n\treturn e.operation === "review-chapter"', 'function ne(e)') + 'te')
  const prepare = runInNewContext(section(main, 'function Q1(', '// src/services/generation/task-budget-planner.ts') + 'Q1', {
    Ve, J1: ['review-chapter','refine-draft'], Buffer, Y1: () => {throw Error('invalid input')}
  })
  function request(value) {
    const input = {operation:'review-chapter', draftId:1, expectedDraft:{}, uiLocale:'zh-CN',
      authorInputs:[{id:'review-focus', text:value}]}
    return prepare({transaction: () => {throw Error('reached DB')}}, input, 'test')
  }
  assert.throws(() => request(marker), /invalid input/)
  assert.throws(() => request(focus), /reached DB/)
  // Exercise the main-process recovery and commit methods as well as the
  // renderer. Even a stale client with an old context may only read a receipt.
  const host=runInNewContext('({'+section(main,'commitReview(e, t) {','commitRevision(e, t) {')+','+
    section(main,'readRecovery(e, t, n) {\n\t\tlet r = this.requireRun(e), i = this.context(r);','resumable(e) {')+
    '})',{Ve,structuredClone,X2:r=>r,I:(a,b)=>a===b})
  const artifact={id:7},receipt={reviewId:12}
  let value=marker,saved=null,prepared=0,resumed=0
  Object.assign(host,{
    db:{transaction:f=>({immediate:f})},requireRun:()=>({runId:'old',binding:{sourceManifest:{modelReceipt:{modelId:'test'}}}}),
    context:()=>({operation:'review-chapter',authorInputs:[{id:'review-focus',text:value}],source:{id:1}}),
    sourceDeleted:()=>false,saved:()=>saved,runs:{readVisibleComposition:()=>null},attempts:()=>[],
    resumable:()=>{resumed++;return {contextId:'ok'}},assertPrepared:()=>{prepared++;throw Error('ordinary preparation')}
  })
  const readOld=()=>host.readRecovery({},()=>true,()=>null)
  assert.equal(readOld().canResume,false)
  assert.equal(resumed,0)
  assert.throws(()=>host.commitReview({artifact}),/GENERATION_REVIEW_RECOVERY_COPY_ONLY/)
  assert.equal(prepared,0)
  saved={receipt,effect:{artifact}}
  assert.equal(host.commitReview({artifact}),receipt)
  assert.equal(readOld().saved,receipt)
  assert.throws(()=>host.commitReview({artifact:{id:8}}),/COMMIT_CONFLICT/)
  saved=null;value=focus
  assert.equal(readOld().canResume,true)
  assert.equal(resumed,1)
  assert.throws(()=>host.commitReview({artifact}),/ordinary preparation/)
  assert.equal(prepared,1)
  const resume = runInNewContext([
    section(app, 'function MM(e)', 'var PM='),
    'const ' + section(app, 'MP=(e,t)=>t.canResume', ',NP=') + ';',
    section(app, 'function Yz(e)', 'function eB('),
    section(app, 'function Mz(e)', 'var Nz='),
    section(app, 'function vB(', 'function yB('), 'vB'
  ].join('\n'), {hB:text => text})
  const candidate = (value,saved) => resume({
    view: {status:'failed',handle:{runId:1},artifacts:[{text:'旧内容',artifactId:1}]},
    recovery: {saved, sourceStatus:'current', canResume:true, context: {operation:'review-chapter',
      source:{chapterNumber:1},authorInputs:[{id:'review-focus',text:value}]}}
  }, 'zh-CN')
  assert.equal(candidate(marker,false).canAct,false)
  assert.equal(candidate(marker,false).artifacts[0].text,'旧内容')
  assert.equal(candidate(marker,true).actionLabel,'打开已保存结果')
  assert.equal(candidate(focus,false).canAct,true)
  console.log('Review checks passed ('+checked+' assets, chapter actions, history, recovery, request and commit validation, JS syntax).')
}
