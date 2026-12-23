import {hiddenReviewHelpers} from './hidden-review.mjs'
import {usePkDraftActions,PkModelHelp} from './model-help.mjs'
import {proofResultHelpers} from './proof-results.mjs'
import {proofFollowHelpers} from './proof-follow.mjs'
import {proofTermHelpers} from './proof-terms.mjs'
import {pkPriorRanges,pkEarlierText} from './earlier-text.mjs'
import {savedDraftHelpers} from './saved-draft.mjs'
import {pagekinEditor} from './finalization-main.mjs'

// Offsets belong to CodeMirror's live LF snapshot. All checks are local.
// Only an explicitly confirmed restore may modify the document.
export function pkReadLines(source) {
  const lines=[]
  let n=0
  for(const x of source.matchAll(/[^\n]+/gu)){
    const raw=x[0]
    let start=0,end=raw.length
    while(start<end&&/[^\S\uFEFF]/u.test(raw[start]))start++
    while(end>start&&/[^\S\uFEFF]/u.test(raw[end-1]))end--
    if(start===end)continue
    const text=raw.slice(start,end),from=x.index+start
    const key=text.normalize('NFC').replace(/\s+/gu,' ').replace(/(?<![\p{Script=Latin}\d]) | (?![\p{Script=Latin}\d])/gu,'')
    lines.push({n:++n,from,to:from+text.length,key,text})
  }
  return lines
}

// Only prepare excerpts for the visible page. Keep selections in the original
// UTF-16 coordinates, including blank lines and indents between dialogue lines.
function pkProofClip(text,limit){
  if(text.length<=limit)return text
  const head=Array.from(text.slice(0,limit*2)).slice(0,limit).join('')
  return head.length<text.length?head+'…':head
}
function pkProofExcerpt(source,x){
  const raw=source.slice(x.from,x.to)
  if(x.last>x.n){
    const a=raw.indexOf('\n'),b=raw.lastIndexOf('\n')
    return {text:pkProofClip(raw.slice(0,a).trimEnd(),60)+'\n'+pkProofClip(raw.slice(b+1).trimStart(),60)}
  }
  if(x.kind==='repeat'||x.kind==='previous'||x.kind==='earlier')return {text:pkProofClip(raw,120)}
  const left=Array.from(source.slice(Math.max(x.lineFrom,x.from-48),x.from)).slice(-24).join('')
  const right=Array.from(source.slice(x.to,Math.min(x.lineTo,x.to+64))).slice(0,32).join('')
  return {left:(x.from-x.lineFrom>left.length?'…':'')+left,
    match:x.kind==='hidden'?'◊':pkProofClip(raw,120),
    right:right+(x.lineTo-x.to>right.length?'…':'')}
}

function pkInspectProse(source,preceding='',record=null) {
  const lines=pkReadLines(source)
  const seen=new Map(),earlier=new Map(),issues=[]
  const pair=new Map()
  const enough=(s,min=18)=>{
    let n=0
    for(const c of s)if(/[\p{L}\p{N}]/u.test(c)&&++n===min)return true
    return false
  }
  const linked=(p,q)=>q&&!enough(p.key)&&!enough(q.key)&&enough(p.key,4)&&enough(q.key,4)&&enough(p.key+q.key,14)
  if(preceding)for(const p of pkPriorRanges(preceding.replace(/\r\n?/gu,'\n'),true)){
    if(!earlier.has(p.key))earlier.set(p.key,p)
  }
  const marks={'“':'”','‘':'’','「':'」','『':'』','《':'》','〈':'〉','【':'】','〔':'〕','（':'）','(':')','[':']'}
  const ends=new Set(Object.values(marks))
  const stack=[],outstanding=new Map()
  const add=(kind,line,from=line.from,to=line.to,info='',earlier=null)=>{
    const span=to>line.to?1:0
    const origin=kind==='repeat'?{from:lines[info-1].from,to:lines[info-1+span].to}:null
    issues.push({kind,n:line.n,last:line.n+span,from,to,info,origin,earlier,lineFrom:line.from,lineTo:line.to})
  }
  const pop=missing=>{
    const x=stack.pop()
    outstanding.set(x.close,outstanding.get(x.close)-1)
    if(missing)add('unclosed',x.line,x.at,x.at+1,x.close)
  }
  const previous=(line,to,key)=>{
    const p=earlier.get(key)
    if(!p)return false
    const source=record?.status==='finalized'&&Number.isSafeInteger(record.id)&&Number.isSafeInteger(record.version)?
      {id:record.id,version:record.version,status:record.status,number:record.chapterNumber,
        adjacent:true,n:p.n,priorKey:p.key,hit:{from:p.from,to:p.to}}:null
    add('previous',line,line.from,to,p.n,source)
    return true
  }
  let tail=0
  for(let i=0;i<lines.length;i++){
    const p=lines[i],q=lines[i+1]
    if(enough(p.key)){
      if(seen.has(p.key))add('repeat',p,p.from,p.to,seen.get(p.key))
      else if(earlier.size)previous(p,p.to,'p'+p.key)
      if(!seen.has(p.key))seen.set(p.key,p.n)
    }
    // Two linked short lines can be a duplicated dialogue, while an isolated
    // "yes" or character name is never enough to make a finding.
    if(linked(p,q)){
      const k=JSON.stringify([p.key,q.key]),at=pair.get(k)
      if(at&&p.n-at>=2&&tail<p.n){
        add('repeat',p,p.from,q.to,at);tail=q.n
      }else if(!at&&tail<p.n&&earlier.size&&previous(p,q.to,'d'+k))tail=q.n
      if(!at)pair.set(k,p.n)
    }
    const pattern=/\{\{[^{}\n]{1,100}\}\}|(?:【|\[|<|（)(?:待补|待写|待填|占位|此处省略|待续写|请补充|TODO|FIXME|TBD)[^】\]）>\n]{0,80}[】\]）>]|<\/?think>|^(?:```|以下是(?:为您|为你)?(?:生成|续写|改写|修订)的(?:章节|正文)|作为(?:一个|一名)?(?:AI|人工智能)(?:语言)?模型)/giu
    for(const m of p.text.matchAll(pattern))add('placeholder',p,p.from+m.index,p.from+m.index+m[0].length)
    for(const m of p.text.matchAll(/([\u200B\uFEFF\uFFFD\u00AD\u0000\u202A-\u202E\u2066-\u2069])\1*/gu))add('hidden',p,p.from+m.index,p.from+m.index+m[0].length,'U+'+m[0].charCodeAt(0).toString(16).padStart(4,'0').toUpperCase())
    for(let j=0;j<p.text.length;j++){
      const ch=p.text[j],at=p.from+j
      if(marks[ch]){
        // In Chinese a multi-paragraph quotation may reopen at the start
        // of each paragraph while closing only on its final line.
        if(j===0&&stack.at(-1)?.open===ch&&'“‘「『'.includes(ch))continue
        stack.push({open:ch,close:marks[ch],line:p,at})
        outstanding.set(marks[ch],(outstanding.get(marks[ch])||0)+1)
      }else if(ends.has(ch)){
        // Curly apostrophes in contractions, possessives and abbreviated years.
        if(ch==='’'){
          const word=/[\p{Script=Latin}\d]/u
          const left=word.test(p.text[j-1]||''),right=word.test(p.text[j+1]||'')
          if(left&&right||!outstanding.get(ch)&&(left||right))continue
        }
        if(!outstanding.get(ch)){add('stray',p,at,at+1,ch);continue}
        // Recover at the nearest matching opener. One missing inner mark
        // should not make a correctly closed outer quote fail twice.
        while(stack.at(-1).close!==ch)pop(true)
        pop(false)
      }
    }
  }
  while(stack.length)pop(true)
  issues.sort((a,b)=>a.from-b.from||a.to-b.to)
  return {issues,paragraphs:lines.length}
}

function pkLiveEditor(ref) {
  const editor=ref.current?.closest('.stage-ch-page')?.querySelector('.stage-ch-prose .cm-editor')
  return editor?Ud.findFromDOM(editor):null
}
function pkReadProse(ref,tab) {
  const saved=Y.getState().tabs.find(x=>x.id===tab.id&&x.filePath===tab.filePath&&x.projectKey===tab.projectKey)
  if(!saved)return null
  const live=pkLiveEditor(ref)
  if(live?.composing)return null
  if(!live)return null
  return {source:live.state.doc.toString(),view:live}
}
function pkCopySource(ref,tab){
  const live=pkReadProse(ref,tab)
  if(live){
    const exact=Y.getState().tabs.find(t=>t.id===tab.id)?.content
    return typeof exact==='string'&&exact.replace(/\r\n?/gu,'\n')===live.source?exact:live.view.state.sliceDoc()
  }
  if(pkLiveEditor(ref))return null
  const saved=Y.getState().tabs.find(t=>t.id===tab.id&&t.filePath===tab.filePath&&t.projectKey===tab.projectKey)
  return saved&&!saved.dirty&&typeof saved.content==='string'?saved.content:null
}
// A chapter can take a few frames to mount after a dialog closes. Never
// replace the author's next cursor movement, scroll, or input with a late
// selection. Return false only when the target view is not mounted yet.
function pkAfterDialog(run,skip=0,attempts=1){
  const events=new AbortController()
  let frame
  const stop=()=>{events.abort();cancelAnimationFrame(frame)}
  const watch={capture:true,passive:true,signal:events.signal}
  for(const type of ['pointerdown','wheel','touchstart','keydown','beforeinput','compositionstart','paste','cut','drop'])
    window.addEventListener(type,stop,watch)
  window.addEventListener('blur',stop,{signal:events.signal})
  document.addEventListener('visibilitychange',stop,watch)
  const next=()=>{
    if(events.signal.aborted)return
    if(skip>0){skip--;frame=requestAnimationFrame(next);return}
    let again=false
    try{again=run(attempts===1)===false&&--attempts>0}
    finally{
      if(again&&!events.signal.aborted)frame=requestAnimationFrame(next)
      else stop()
    }
  }
  frame=requestAnimationFrame(next)
  return stop
}
// CodeMirror maps an existing range through edits even if a transaction
// contains no new selection. Keep a locator quiet until a new selection.
function pkIsLocator(update){
  const view=update.view
  if(update.state.selection.main.empty){
    pkLocatorViews.delete(view)
    return false
  }
  if(update.selectionSet){
    const last=update.transactions.findLast(tx=>tx.selection!=null)
    if(last&&(last.isUserEvent('select.search')||last.isUserEvent('select.restore')||
      last.isUserEvent('input.restore')||last.isUserEvent('input.replace')))
      pkLocatorViews.add(view)
    else pkLocatorViews.delete(view)
  }
  return pkLocatorViews.has(view)
}
function pkProseSelect(ref,tab,source,x){
  const current=pkReadProse(ref,tab)
  return !!current&&current.source===source&&pkSelectRange(current.view,source.length,x)
}
function pkSelectRange(editor,length,x){
  if(editor.destroyed||editor.composing||!Number.isSafeInteger(x.from)||!Number.isSafeInteger(x.to)||x.from<0||x.from>x.to||x.from===x.to&&!x.cursor||x.to>length)return false
  editor.dispatch({selection:{anchor:x.from,head:x.to},effects:Ud.scrollIntoView(x.from,{y:'center'}),userEvent:'select.search'})
  editor.focus()
  return true
}
async function pkPreviousProse(session,n,full=false){
  if(n<=1)return ''
  const call=(op,...args)=>{
    if(!session||!z(session,Q8()))throw Error('PROJECT_SESSION_CHANGED')
    return H.invokeWithProjectSession(session,op,...args,session.projectPath)
  }
  const before=await call('db:draft-get-finalized',n-1)
  if(!before?.id)return ''
  const draft=await call('db:draft-get-full',before.id)
  if(!z(session,Q8())||draft?.id!==before.id||draft.chapterNumber!==n-1||draft.status!=='finalized'||typeof draft.content!=='string')throw Error('SOURCE_DRAFT_CHANGED')
  return full?draft:draft.content
}

function PkProseCheck({tab,refNode,chapter,places,follow=null,located,onClose,draftId=tab.draftId,compareFirst=false,focusTerms=false}){
  const [compare,showCompare]=W.useState(compareFirst)
  const [clean,showClean]=W.useState(false)
  const [cross,deep]=W.useState(null),scan=W.useRef(0)
  const [sourceError,setSourceError]=W.useState('')
  const h=W.createElement,t=P(x=>x.text)
  const [filter,choose]=W.useState('all')
  const [choice,toggle]=W.useState(follow?.choice??true),[revision,again]=W.useState(0)
  const [state,set]=W.useState(null),seq=W.useRef(0)
  const session=W.useMemo(()=>Q8(),[tab.id,chapter])
  const stale=t('正文已变化或正在输入，请在输入完成后重新检查。','The text changed or input is in progress. Check again.')
  W.useEffect(()=>{
    let valid=true
    const request=++seq.current
    scan.current++;deep(null);setSourceError('')
    if(compare)return
    const check=async()=>{
      set(null);choose('all')
      if(!session||!z(session,Q8()))return
      const current=pkReadProse(refNode,tab)
      if(!current){set({error:stale});return}
      let prior=null,warn=''
      const doc=current.view.state.doc
      const terms=pkProjectTerms(session,current.source).catch(()=>null)
      if(choice&&chapter>1)try{
        prior=await pkPreviousProse(session,chapter,true)
        if(!prior)warn=t('上一章暂无可用定稿。','No previous final.')
      }catch{warn=t('上一章定稿读取失败。','Could not read previous final.')}
      const words=await terms
      if(!valid||request!==seq.current||!z(session,Q8()))return
      if(pkReadProse(refNode,tab)?.source!==current.source){set({error:stale});return}
      const report=pkInspectProse(current.source,prior?.content||'',prior)
      if(words){
        report.issues=report.issues.concat(words.issues).sort((a,b)=>a.from-b.from)
        if(focusTerms&&!revision&&words.issues.length)choose(words.count?'blocked':'advisory')
      }else warn=[warn,t('作品禁用词表暂时无法读取。','Could not read the book’s forbidden-word lists.')].filter(Boolean).join(' ')
      let resume=focusTerms||compareFirst||revision||doc!==current.view.state.doc?null:
        pkProofResume(places.get(doc),session,draftId,choice,report.issues)
      if(follow&&!revision&&choice===follow.choice&&pkProofOwner(follow,refNode,tab)===current.view){
        const group=follow.filter==='all'?report.issues:report.issues.filter(x=>x.kind===follow.filter)
        const next=pkProofStep(group.length?group:report.issues,current.view.state.selection.main,0,places.get(doc))
        if(next)resume={filter:group.length?follow.filter:'all',item:next.item}
      }
      if(resume)choose(resume.filter)
      const canClean=Number.isSafeInteger(draftId)&&report.issues.some(pkCanPickHidden)&&
        pkEditableComparison(current.view,{status:tab.draftStatus},tab,draftId,tab.savedContent)
      set({source:current.source,doc,resume,view:current.view,id:draftId,baseline:tab.savedContent,canClean,...report,warn,hasPrior:!!prior})
    }
    check().catch(()=>{if(valid)set({error:t('暂时无法检查，原文未修改。','Could not check. Text unchanged.')})})
    return ()=>{valid=false;scan.current++}
  },[session,chapter,choice,revision,tab.id,compare])
  const groups=W.useMemo(()=>pkProofGroups(state?.issues||[],cross),[state?.issues,cross?.issues])
  const issues=groups.get('all')
  const forget=()=>{
    if(state?.doc)places.delete(state.doc)
    if(state?.resume)set({...state,resume:null})
  }
  const remember=x=>{
    if(x.kind==='earlier'||cross?.pending||!state.doc||!z(session,Q8()))return
    places.set(state.doc,pkProofMark(session,draftId,choice,filter,x))
  }
  if(clean&&state?.canClean)return h(PkHiddenReview,{snapshot:state,session,tab,id:draftId,refNode,back:()=>showClean(false),close:onClose})
  if(compare)return h(PkSavedDraft,{tab,refNode,chapter,session,id:draftId,back:()=>showCompare(false),onClose})
  const jump=x=>{
    if(!state||!z(session,Q8())||pkReadProse(refNode,tab)?.source!==state.source){set({error:stale});return}
    onClose()
    pkAfterDialog(()=>{
      if(!z(session,Q8())||Y.getState().activeTabId!==tab.id||pkLiveEditor(refNode)!==state.view)return
      if(!pkProseSelect(refNode,tab,state.source,x)){Z.warning(stale);return}
      if(!located)return
      if(!x.kind||x.kind==='earlier'||cross?.issues||cross?.pending){located(null);return}
      const items=groups.get(filter),index=items?.indexOf(x)??-1
      if(index>=0)located({session,id:draftId,places,chapter,choice,filter,editor:new WeakRef(state.view),spot:pkProofSpot(x,index,items.length)})
    })
  }
  const older=async()=>{
    forget();choose('all');setSourceError('')
    if(cross?.pending){scan.current++;deep(null);return}
    const token=++scan.current
    const live=()=>token===scan.current&&z(session,Q8())
    const same=()=>pkReadProse(refNode,tab)?.source===state.source
    try{
      if(!same())throw Error('STALE')
      deep({pending:true,count:0})
      const result=await pkEarlierText(session,chapter,state.source,live,count=>{if(live())deep({pending:true,count})})
      if(!live())return
      if(!same())throw Error('STALE')
      deep(result);choose(result.issues.length?'earlier':'all')
    }catch{if(live())deep({error:t('前文或当前稿件读取失败，请重新检查。','Could not read the current or earlier text. Check again.')})}
  }
  const origin=async item=>{
    if(cross?.pending)return
    const token=++scan.current
    const live=()=>token===scan.current&&z(session,Q8())&&pkReadProse(refNode,tab)?.source===state.source
    const work=X8.getState().work
    const title=work&&z(work.session,session)&&work.blueprints.find(b=>b.chapterNumber===item.number)?.title
    try{await pkOpenHit(session,{...item,title:title||''},live,onClose,t)}
    catch{if(token===scan.current)setSourceError(t('原文有变化或暂时无法读取，请重新检查。','The source changed or is unavailable. Check again.'))}
  }
  const label=x=>({blocked:t('定稿禁用词','Blocked term'),advisory:t('用词提醒','Term warning'),earlier:t('前文重复','Earlier final'),repeat:t('本章重复','Duplicate'),previous:t('前章重复','Previous final'),hidden:t('隐藏或异常字符','Hidden character'),placeholder:t('占位或生成痕迹','Placeholder'),stray:t('缺少左侧符号','Unmatched closing mark'),unclosed:t('缺少右侧符号','Unclosed mark')})[x]
  const button=(s,fn,active=false)=>h('button',{type:'button',className:'po-btn'+(active?' po-active':''),onClick:fn},s)
  const row=(...items)=>h('div',{className:'po-row'},...items)
  const actions=row(Number.isSafeInteger(draftId)&&button(t('对照已存稿','Compare saved'),()=>showCompare(true)),button(t('重新检查','Check again'),()=>{forget();again(n=>n+1)}),button(t('关闭','Close'),onClose))
  return h(HT,{open:true,title:t('本章查错','Manuscript check')+' · '+t('第 '+chapter+' 章','Chapter '+chapter),onOpenChange:open=>{if(!open)onClose()},footer:actions},
    h('div',{className:'po-panel pm-panel'},
      h('p',{className:'po-note'},t('在本机检查当前编辑内容。点击提示跳到原文，文中有意的重复可以保留。','Checks the current editor locally. Select a result to locate it. Intentional repeats are fine.')),
      chapter>1&&h('label',{className:'po-check'},h('input',{type:'checkbox',checked:choice,onChange:e=>{forget();toggle(e.target.checked)}}),t('对照上一章定稿中的重复段落','Check repeated paragraphs from the previous final')),
      chapter>2&&state?.source&&row(button(cross?.pending?t('停止查重','Stop'):t('与全部前文查重','Check earlier finals'),older),
        h('small',{className:'po-note',role:'status'},cross?.error||(cross?.pending?t('已查 '+cross.count+' 章…',cross.count+' checked…'):cross?.issues?
          (!cross.eligible?t('没有足够长的段落或连续对白。','No eligible paragraphs or pairs.'):
            t('已查 '+cross.count+' 章，命中 '+cross.issues.length+' 处。显示最近出处。',cross.count+' scanned, '+cross.issues.length+' matches. Nearest source shown.')):
          t('核对前文定稿。单段至少 22 字，连续两段各至少 4 字、共至少 18 字。','Finals only. At least 22 letters or digits, or 18 across two paragraphs with at least 4 each.')))),
      sourceError&&h('p',{className:'po-warn',role:'alert'},sourceError),
      state?.error&&h('p',{className:'po-warn',role:'alert'},state.error),
      state?.warn&&h('p',{className:'po-note'},state.warn),
      !state&&h('p',{role:'status'},t('读取正文…','Reading text…')),
      state&&!state.error&&h(W.Fragment,null,
        row(h('strong',{role:'status'},t(state.paragraphs+' 段 · '+issues.length+' 处提示',state.paragraphs+' paragraphs · '+issues.length+' findings')),
          state.canClean&&!cross?.pending&&button(t('核对零宽字符','Review zero-width characters'),()=>showClean(true))),
        !issues.length&&h('p',{className:'po-state'},t('未发现明显重复、符号失配、异常字符或残留占位。','No obvious repeats, unpaired marks, hidden characters or placeholders.')),
        !!issues.length&&h(PkProofFilters,{groups,filter,label,t,select:k=>{if(filter!==k){forget();choose(k)}}}),
        !!issues.length&&h(PkProofResults,{key:filter+'-'+(cross?.pending?'pending':cross?.issues?'done':'local'),
          state,groups,filter,label,t,jump,origin,busy:!!cross?.pending,remember}))))
}

// The local prose summary is computed only for an open confirmation.
function pkBeforeFinal(source,t){
  if(!source)return ''
  const counts={placeholder:0,hidden:0,repeat:0,marks:0}
  for(const {kind} of pkInspectProse(source).issues){
    if(kind==='unclosed'||kind==='stray')counts.marks++
    else counts[kind]++
  }
  return [[t('占位或生成痕迹','Placeholders'),counts.placeholder],[t('异常字符','Hidden characters'),counts.hidden],
    [t('本章重复','Repeats'),counts.repeat],[t('符号失配','Unpaired marks'),counts.marks]]
    .filter(([,n])=>n).map(([name,n])=>name+' '+n).join(' · ')
}

function PkFinalHint({source,open,words}){
  const h=W.createElement,t=P(x=>x.text)
  const hint=W.useMemo(()=>pkBeforeFinal(source,t),[source,t])
  const blocked=words?.blocked||[]
  const names=blocked.slice(0,4).map(s=>pkProofClip(s,22)).join(t('、',', '))+(blocked.length>4?'…':'')
  const problem=blocked.length>0
  const detail=words?.pending?t('正在核对作品词表…','Checking word lists…'):words?.error?
    t('词表暂时无法读取，提交时将再次校验。','Could not load word lists. Terms are checked again at submission.'):
    problem?t('需先修改禁用词 · '+names,'Edit blocked terms first · '+names):''
  const soft=words?.warnings?t('用词提醒 '+words.warnings,words.warnings+' term warnings'):''
  const notes=[soft,hint].filter(Boolean).join(' · ')
  if(!detail&&!notes)return null
  return h('div',{className:'pm-before'+(problem?' pm-blocked':''),role:'status'},h('div',null,
    h('b',null,detail||t('定稿前可核对','Check before finalizing')),notes&&h('div',null,notes)),
    (notes||problem)&&h('button',{type:'button',className:'po-btn',onClick:()=>open(!!(problem||soft))},t('查看原文','View in text')))
}

// Keep recovery commands next to the chapter actions even near the last line.
// Retry through the normal draft queue so the current IME/editor buffer and
// database comparison are handled by the same Ctrl+S path.
export function PkSaveStrip({conflict,message,busy,compare,retry}){
  const h=W.createElement,t=P(s=>s.text)
  return h('div',{className:'pk-save-strip'},
    h('span',{role:'status',title:message},conflict?t('已存稿有更新，当前修改仍在编辑器中','Saved draft changed. Your edits are in the editor.'):t('未保存','Not saved')+' · '+(message||t('写入失败','Write failed'))),
    h('button',{type:'button',className:'po-btn',disabled:busy,onClick:conflict?compare:retry},
      conflict?t('对照已存稿','Compare saved'):t('重新保存','Retry save')))
}

export const proseHelpers=[PkSaveStrip,pkReadLines,pkPriorRanges,pkEarlierText,pkProofClip,pkProofExcerpt,pkInspectProse,pkLiveEditor,pkReadProse,pkCopySource,pkAfterDialog,pkProseSelect,pkSelectRange,pkPreviousProse,...proofTermHelpers,usePkDraftActions,PkModelHelp,...savedDraftHelpers,...hiddenReviewHelpers,...proofResultHelpers,...proofFollowHelpers,PkProseCheck,pkBeforeFinal,PkFinalHint]
export function addProseCheck(items){
  const path='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(path).toString('utf8'))
  const start='function Mie({sheetSlot:e,tab:t,stage:n,chapterNumber:r,title:i,draft:a,facts:o,review:s,focus:c,annotation:l,switching:u,whileSwitching:d}){'
  edit(start,'const pkLocatorViews=new WeakSet();\n'+pkIsLocator+'\n'+proseHelpers.join('\n')+'\n'+start+'const [proofOpen,setProofOpen]=W.useState(false),[pkGuide,setPkGuide]=W.useState(null),pkProofPlaces=W.useMemo(()=>new WeakMap(),[t.id,r,t.projectKey,t.filePath,t.draftId]),pkAction=usePkDraftActions(t.id);')
  const update='let st=(0,W.useCallback)(e=>{if(e.docChanged&&(M(t=>t.length===0?t:t.flatMap'
  edit(update,update.replace('if(e.docChanged','if(e.docChanged||e.selectionSet)pkProofViews.get(e.view)?.(e.docChanged);if(e.docChanged'))
  // A navigation selection is a locator. Keep the writing tools for a
  // deliberate selection, including a new selection of the same passage.
  const selected='let t=e.state.selection.main;t.empty||t.to-t.from<1?R.current===null'
  edit(selected,'let t=e.state.selection.main,pkQuiet=pkTabKey!==undefined&&pkIsLocator(e)&&R.current===null;pkQuiet||t.empty||t.to-t.from<1?R.current===null')
  // A queued resize or scroll can outlive the selection, even when the
  // next React effect will clean up the animation frame.
  const measure='r=()=>{let n=window.getSelection();if(!n||n.rangeCount===0||n.isCollapsed){let n=e.coordsAtPos(Be.from);'
  edit(measure,measure.replace('let n=window','if(D.current?.view!==e||e.destroyed||Be.from<0||Be.to>e.state.doc.length||R.current===null&&(Be.from!==e.state.selection.main.from||Be.to!==e.state.selection.main.to))return;let n=window'))
  const hint='className:`stage-ch-hint`,children:fe??f(`可以直接改正文，'
  edit(hint,'className:`stage-ch-hint`,"data-writing-tip":!fe||void 0,children:fe??f(`可以直接改正文，')
  edit('let Ae=()=>void a.review(C.filter','let Ae=()=>pkAction.start("review")&&void a.review(C.filter')
  edit('disabled:R,onSelect:()=>{te(``),k(`refine`)}','disabled:R,onSelect:()=>{if(pkAction.start("refinement")){te(``);k(`refine`)}}')
  edit('onClick:()=>{k(null),a.refine(ee)}','onClick:()=>{if(pkAction.start("refinement")){k(null);a.refine(ee)}}')
  const copy='{id:`copy`,label:f(`复制本章正文`,`Copy chapter text`),onSelect:Re}'
  edit(copy,'{id:"check-prose",label:f("本章查错…","Manuscript check…"),disabled:!!u||!!a.mergeData,onSelect:()=>setProofOpen(true)},'+copy)
  const bar='className:`stage-ch-actions stage-ch-actions-sticky`,children:[Xe]})'
  const status='t.dirty&&a.saveOutcome?.draftId===t.draftId&&a.saveOutcome?.expected===t.savedContent&&["failed","conflict"].includes(a.saveOutcome?.kind)&&G.jsx(PkSaveStrip,{conflict:a.saveOutcome.kind==="conflict",message:a.saveOutcome.message,busy:!!u||a.saving||a.isChapterBusy,compare:()=>setProofOpen("compare"),retry:()=>a.save()})'
  const model='pkAction.stage&&G.jsx(PkModelHelp,{action:pkAction,inspect:()=>setProofOpen(true)})'
  const nav='pkGuide?.places===pkProofPlaces&&pkGuide.id===t.draftId&&G.jsx(PkProofFollow,{tab:t,refNode:M,guide:pkGuide,disabled:!!proofOpen||!!u||de||a.isChapterBusy,open:()=>setProofOpen("continue"),close:()=>setPkGuide(null)})'
  edit(bar,bar.replace('[Xe]','[Xe,'+nav+','+status+','+model+']')+',proofOpen&&!a.mergeData&&G.jsx(PkProseCheck,{tab:t,refNode:M,chapter:r,places:pkProofPlaces,follow:proofOpen==="continue"?pkGuide:null,located:setPkGuide,focusTerms:proofOpen==="terms",compareFirst:proofOpen==="compare",draftId:a.meta?.id??t.draftId,onClose:()=>setProofOpen(false)},t.id)')
  edit('let e=Y.getState().tabs.find(e=>e.id===t.id)?.content??``;navigator.clipboard.writeText(e)',
    'const e=pkCopySource(M,t);if(e===null){Z.warning(f("正文尚未就绪或正在输入，请稍后重试。","Text is not ready. Finish typing and try again."));return}navigator.clipboard.writeText(e)')
  edit('requestFinalize:e=>{i&&he({projectPath:r,...OF(i.chapterNumber)}','requestFinalize:e=>{le();i&&he({projectPath:r,...OF(i.chapterNumber)}')
  const finalHook='be=wie(x.id,t.content??``,O===`finalize`&&H),'
  edit(finalHook,finalHook+'pkTerms=usePkFinalTerms(O==="finalize",t),')
  edit('disabled:!a.canFinalize||be.pending,onClick:()=>{k(null),a.finalize()}',
    'disabled:!a.canFinalize||be.pending||!!pkTerms?.pending||!!pkTerms?.blocked?.length,onClick:()=>{k(null),a.finalize()}')
  const commit='a.finalize()},children:f(`确认定稿`,`Finalize`)})]}),children:['
  edit(commit,commit+'O==="finalize"&&G.jsx(PkFinalHint,{source:t.content,words:pkTerms,open:terms=>{k(null);setProofOpen(terms?"terms":true)}}),')
  items.set(path,Buffer.from(result()))
}

