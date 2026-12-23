import {pagekinEditor} from './finalization-main.mjs'
import {addProgressHost,addProgressRenderer} from './merge-progress.mjs'

// A revision contains the database body, not a Markdown file. Retain the
// original line terminators as well as blank lines and literal --- markers.
function pkMergeLines(body){
  const rows=[]
  let start=0,n=0
  const push=(end,breakAfter)=>{
    const text=body.slice(start,end)
    rows.push({text,breakAfter,n:text.trim()?++n:0})
    start=end+breakAfter.length
  }
  for(const match of body.matchAll(/\r\n?|\n/gu))push(match.index,match[0])
  if(body)push(body.length,'')
  return rows
}

function pkRevisionPlan(original,revised){
  const left=pkMergeLines(original),right=pkMergeLines(revised)
  const normalize=text=>text.replace(/\r\n?/gu,'\n')
  const changes=pkDraftChanges(normalize(original),normalize(revised))
  const segments=[],hunks=[]
  const rowsText=rows=>rows.map(row=>row.text)
  const same=(i,x,j)=>{
    if(i===x)return
    const rows=left.slice(i,x)
    segments.push({type:'same',lines:rowsText(rows),left:rows,right:right.slice(j,j+x-i)})
  }
  const change=(a,b,formatOnly=false)=>{
    const hunk={index:hunks.length,segment:segments.length,originalLines:rowsText(a),modifiedLines:rowsText(b),formatOnly}
    hunks.push(hunk)
    segments.push({type:'hunk',hunk,left:a,right:b})
  }
  let i=0,j=0
  for(const delta of changes){
    same(i,delta.i,j)
    const a=left.slice(delta.i,delta.x),b=right.slice(delta.j,delta.y)
    // Authors often use single newlines. Permit individual choices for
    // adjacent substitutions without separating added/deleted blank lines.
    if(a.length===b.length&&a.length>1&&a.length<=100&&a.every((row,k)=>row.n&&b[k].n)){
      for(let k=0;k<a.length;k++)change([a[k]],[b[k]])
    }else change(a,b)
    i=delta.x;j=delta.y
  }
  if(!changes.length&&original!==revised)change(left,right,true)
  else same(i,left.length,j)
  return {original,revised,segments,hunks,eol:left[0]?.breakAfter||right[0]?.breakAfter||'\n'}
}

function pkRevisionRows(seg,choices){
  const mode=seg.hunk?choices.picks[seg.hunk.index]??'original':'original'
  if(mode==='edit'){
    const edit=choices.segTexts[seg.hunk.segment]
    if(typeof edit!=='string')throw Error('MISSING_REVISION_EDIT')
    return {mode,rows:pkMergeLines(edit)}
  }
  return {mode,rows:mode==='revised'?seg.right:seg.left}
}

// Paragraph numbers change when earlier hunks are inserted, edited or
// omitted. Follow the exact same rows as the displayed version.
function pkRevisionTarget(work,output,start,end){
  let n=0
  for(const seg of work.segments){
    const rows=output?pkRevisionRows(seg,work).rows:seg.right
    for(const row of rows){
      if(!row.n)continue
      if(++n>end)return null
      if(n>=start&&seg.hunk)return seg.hunk.index
    }
  }
  return null
}

function pkRevisionText(plan,choices){
  const pick=h=>choices.picks[h.index]??'original'
  if(plan.hunks.every(h=>pick(h)==='original'))return plan.original
  if(plan.hunks.every(h=>pick(h)==='revised'))return plan.revised
  const parts=[]
  let sep=''
  for(const seg of plan.segments){
    const {mode,rows}=pkRevisionRows(seg,choices)
    for(const row of rows){
      if(parts.length)parts.push(sep||plan.eol)
      parts.push(row.text)
      sep=mode==='original'?row.breakAfter:plan.eol
    }
  }
  return parts.join('')
}

function pkRevisionPick(choices,hunk,mode){
  const {picks,segTexts}=choices
  const {index,segment}=hunk
  if((picks[index]??'original')===mode)return choices
  const next={picks:{...picks,[index]:mode},segTexts}
  if(mode==='edit'&&!Object.hasOwn(segTexts,segment)){
    const fromRevised=picks[index]==='revised'||!hunk.originalLines.length
    const lines=fromRevised?hunk.modifiedLines:hunk.originalLines
    next.segTexts={...segTexts,[segment]:lines.join('\n')}
  }
  return next
}

// A run of all-original / all-revised switches has one undo target. The
// first individual change starts a new run and cannot be undone by mistake.
function pkRevisionBulk(plan,choices,mode){
  const same=picks=>plan.hunks.every(h=>(picks[h.index]??'original')===mode)
  if(same(choices.picks))return choices
  const before=choices.beforeAll??choices.picks
  return {picks:Object.fromEntries(plan.hunks.map(h=>[h.index,mode])),segTexts:choices.segTexts,
    beforeAll:same(before)?null:before}
}

function pkUnusedEdits(work){
  return work.hunks.filter(h=>{
    const text=work.segTexts[h.segment]
    if(work.picks[h.index]==='edit'||text==null)return false
    // Entering the manual editor without typing is not a discarded edit.
    const normal=text.replace(/\r\n?/gu,'\n')
    return normal!==h.originalLines.join('\n')&&normal!==h.modifiedLines.join('\n')
  })
}

// The user's manual text is kept separately from the selected version.
// Switching to either source and back must not destroy it.
function Xre(original,revised,key,readOnly=false,slot){
  const plan=W.useMemo(()=>pkRevisionPlan(original,revised),[original,revised])
  const session=Q8()
  const fresh={picks:{},segTexts:{},...slot?.value,session,original,revised,slot}
  const compatible=saved=>saved&&session&&z(saved.session,session)&&saved.original===original&&saved.revised===revised&&saved.slot===slot
  const stored=X8(s=>s.mergeChoices[key])
  const choices=compatible(stored)?stored:fresh
  const update=fn=>{
    if(readOnly||!session||!z(session,Q8()))return
    let changed
    X8.setState(s=>{
      const current=s.mergeChoices[key]
      const prev=compatible(current)?current:fresh
      const next=fn(prev)
      if(next===prev)return s
      changed={picks:next.picks,segTexts:next.segTexts,beforeAll:next.beforeAll??null,session,original,revised,slot}
      return {mergeChoices:{...s.mergeChoices,[key]:changed}}
    })
    if(changed)slot?.queue(changed)
  }
  return {...plan,readOnly,picks:choices.picks,segTexts:choices.segTexts,
    choose:(index,mode)=>update(prev=>pkRevisionPick(prev,plan.hunks[index],mode)),
    chooseAll:mode=>update(prev=>pkRevisionBulk(plan,prev,mode)),
    undoBulk:choices.beforeAll?()=>update(prev=>prev.beforeAll?{picks:prev.beforeAll,segTexts:prev.segTexts}:prev):null,
    editSegment:(index,text)=>update(prev=>({...prev,segTexts:{...prev.segTexts,[index]:text}})),
    mergedText:()=>pkRevisionText(plan,choices)}
}

function pkMergeRange(rows,t){
  const start=rows.find(row=>row.n)?.n
  if(!start)return rows.length?t('空行','Blank line'):''
  const last=rows.findLast(row=>row.n).n
  const range=start===last?String(start):start+'–'+last
  return t('第 '+range+' 段',(start===last?'Paragraph ':'Paragraphs ')+range)
}

function PkMergeCompare({work,busy,t,highlight}){
  const h=W.createElement
  const column=(seg,kind,active)=>{
    const original=kind==='original'
    const rows=original?seg.left:seg.right
    const title=original?t('原稿','Original'):t('修稿','Revision')
    const text=rows.map(row=>row.text).join('\n')
    const blank=rows.length?t('空白行 × '+rows.length,'Blank lines × '+rows.length):
      original?t('修稿新增','Added in the revision'):t('修稿删除','Removed in the revision')
    let content=text.trim()?text:h('i',null,blank)
    if(text.trim()&&seg.left.length===1&&seg.right.length===1){
      const diff=pkTextParts(seg.left[0].text,seg.right[0].text)
      const changed=original?diff.before:diff.after
      if(changed&&(diff.prefix||diff.suffix)){
        content=h(W.Fragment,null,diff.prefix,h('mark',null,changed),diff.suffix)
      }
    }
    return h('div',{className:'stage-ch-hunk-col','data-kind':kind,'data-chosen':active===kind},
      h('small',null,title,' · ',pkMergeRange(rows,t)||blank),
      content)
  }
  return h('div',{className:'stage-ch-hunks'},work.segments.map((seg,idx)=>{
    if(!seg.hunk){
      if(!seg.left.some(row=>row.n))return null
      return h('div',{className:'stage-ch-same',key:idx},
        t('原稿','Original'),' ',pkMergeRange(seg.left,t),t(' 未改动',' unchanged'))
    }
    const x=seg.hunk,pick=work.picks[x.index]??'original'
    const hidden=work.readOnly&&pick!=='edit'&&Object.hasOwn(work.segTexts,idx)
    const name=x.formatOnly?t('仅换行符不同','Line endings only'):t('改动 '+(x.index+1),'Change '+(x.index+1))
    const options=[{value:'original',label:t('用原稿','Original')},{value:'revised',label:t('用修稿','Revision')},
      {value:'edit',label:t('手动编辑','Edit')}]
    return h('section',{className:'stage-ch-hunk',key:idx,'data-pick':pick,'aria-label':name,
      'data-change':x.index,'data-located':x.index===highlight||undefined,tabIndex:-1},
      h('div',{className:'stage-ch-hunk-head'},h('b',null,name),
        !work.readOnly&&h(Eq,{label:name+t('用哪一版',' version'),options,value:pick,onChange:mode=>{if(!busy)work.choose(x.index,mode)}})),
      h('div',{className:'stage-ch-hunk-cols'},column(seg,'original',pick),column(seg,'revised',pick)),
      (pick==='edit'||hidden)&&h(W.Fragment,null,
        hidden&&h('div',{className:'pr-edit-note'},work.segTexts[idx]?
          t('未采用的手写内容','Unused manual text'):t('手写时留空，未采用','Unused manual edit left blank')),
        h('textarea',{className:'pi-input stage-ch-textarea stage-ch-hunk-edit',rows:4,disabled:busy,readOnly:work.readOnly,
          'aria-label':name+t('的合并文字',' merged text'),value:work.segTexts[idx]??'',
          onChange:event=>work.editSegment(idx,event.target.value)}),
        h('div',{className:'pr-edit-note'},work.readOnly?t('此处仅供查看。可复制手写内容，返回正文核对。','Read only. Copy these edits to compare in your draft.'):
          t('手写内容会随合并进度暂存在本书中。完成合并后才会写入正文。',
          'Edits are saved with this book. Finish merging to update the chapter.'))))
  }))
}

function PkMergeReading({body,notice,t}){
  const rows=W.useMemo(()=>pkMergeLines(body),[body])
  const h=W.createElement
  return h('div',{className:'pr-reading','aria-label':t('全文预览','Full preview')},
    rows.map((row,i)=>{
      const hit=notice&&(row.n>=notice.first&&row.n<=notice.firstEnd||row.n>=notice.again&&row.n<=notice.againEnd)
      return h('div',{key:i,className:'pr-line','data-paragraph':row.n||undefined,'data-repeat':hit||undefined},
        h('span',{'aria-hidden':true},row.n||''),h('div',null,row.text))
    }))
}

function sie({data,versionLabel,recheck,onComplete,onLater,versions,facts,openVersion}){
  const h=W.createElement,t=P(s=>s.text)
  const stale=!!data.staleReason
  const slot=data.progress
  // The live slot owns unsaved choices across tab switches. Once unmounted
  // we don't need a second copy retaining the two manuscripts in the UI store.
  W.useEffect(()=>{
    if(!slot)return
    slot.dismiss=onLater
    return ()=>{
      if(slot.dismiss===onLater)delete slot.dismiss
      X8.setState(state=>{
        if(state.mergeChoices[data.choicesKey]?.slot!==slot)return state
        const mergeChoices={...state.mergeChoices}
        delete mergeChoices[data.choicesKey]
        return {mergeChoices}
      })
    }
  },[data.choicesKey,slot])
  const work=Xre(data.originalContent,data.modifiedContent,data.choicesKey,stale,slot)
  const [page,setPage]=W.useState({mode:'compare'}),[busy,lock]=W.useState(false)
  const root=W.useRef(null),held=W.useRef(false),position=W.useRef(0)
  const [failure,showFailure]=W.useState('')
  const compare=page.mode==='compare',preview=page.mode==='output'
  const merged=W.useMemo(()=>work.mergedText(),[work.picks,work.segTexts,work.segments])
  const skipped=W.useMemo(()=>pkUnusedEdits(work),[work.hunks,work.segTexts,work.picks])
  const unchanged=merged===data.originalContent
  const checkFirst=unchanged||skipped.length>0
  const body=preview?merged:data.modifiedContent
  const repeat=W.useMemo(()=>pkNewRepetition(data.originalContent,body,true),[data.originalContent,body])
  const targetIndex=!compare&&repeat&&page.n?pkRevisionTarget(work,preview,page.n,
    page.n===repeat.first?repeat.firstEnd:repeat.againEnd):null
  const count=kind=>work.hunks.filter(x=>work.picks[x.index]===kind).length
  const go=(mode,n)=>{
    if(compare)position.current=root.current?.closest('.stage-ch-scroll')?.scrollTop||0
    setPage({mode,n})
  }
  W.useLayoutEffect(()=>{
    if(!root.current)return
    const scroller=root.current.closest('.stage-ch-scroll')
    if(!scroller)return
    if(page.mode==='reconcile'){scroller.scrollTop=0;return}
    if(compare&&page.n==null){scroller.scrollTop=position.current;return}
    const target=compare?root.current.querySelector('[data-change="'+page.n+'"]'):
      page.n?root.current.querySelector('[data-paragraph="'+page.n+'"]'):root.current.querySelector('.pr-reading')
    if(target){
      const inset=root.current.querySelector('.stage-ch-actions-sticky').offsetHeight+14
      scroller.scrollTop+=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-inset
      if(compare)target.focus({preventScroll:true})
    }
  },[page])
  const finish=async()=>{
    if(held.current||data.staleReason||!merged.trim()||(!preview&&(!compare||checkFirst)))return
    held.current=true;lock(true);showFailure('')
    try{
      if(slot&&!await slot.flush())return
      if(!root.current?.isConnected)return
      await onComplete(merged,message=>{
      if(!root.current?.isConnected)return false
      showFailure(message)
      return true
    },slot&&{source:slot.source,tag:slot.tag})}
    finally{held.current=false;lock(false)}
  }
  const later=async()=>{
    if(held.current)return
    if(stale||!slot)return onLater()
    held.current=true;lock(true)
    try{if(await slot.flush()&&root.current?.isConnected)onLater()}
    finally{held.current=false;lock(false)}
  }
  const switchTo=async event=>{
    const target=versions.find(v=>v.id===Number(event.target.value))
    if(held.current||!target||target.id===data.revisionId)return
    held.current=true;lock(true);showFailure('')
    const fail=()=>showFailure(t('无法打开这份修稿，已保留当前对照。','Could not open the revision. The current comparison is still here.'))
    try{
      if(slot&&!await slot.flush()||!root.current?.isConnected)return
      if(!await openVersion(target))fail()
    }catch{fail()}
    finally{held.current=false;lock(false)}
  }
  const versionPicker=versions?.length>1&&h('select',{className:'pr-versions',disabled:busy,
    value:data.revisionId,onChange:switchTo,'aria-label':t('切换修稿版本','Switch revision')},
    versions.map(item=>{
      const saved=facts?.savedMerges?.includes(item.id)
      const locked=facts?.stale?.some(row=>row.id===item.id)
      return h('option',{value:item.id,key:item.id},t('修稿 ','Revision '),item.revisionIndex,
        saved?t(' · 已暂存',' · Saved'):'',locked?t(' · 只读',' · Read-only'):'')
    }))
  const button=(label,fn,variant='secondary',disabled=false)=>h(V,{variant,disabled:busy||disabled,onClick:fn},label)
  const heading=t('修稿合并','Revision merge')
  const label=preview?(stale?t('只读预览','Read-only preview'):t('合并结果','Merge preview')):t('修稿全文','Full revision')
  const previewLabel=stale?t('只读预览','Read-only preview'):t('预览合并','Preview merge')
  const canPreview=!stale||!!merged.trim()
  const finishLabel=unchanged?t('确认保留原稿','Confirm original'):skipped.length?t('按预览合并','Merge as shown'):t('完成合并','Finish merge')
  const restore=()=>{
    if(busy||!skipped.length)return
    const index=skipped[0].index
    work.choose(index,'edit')
    go('compare',index)
  }
  const inspect=remote=>{
    if(remote.value&&!pkProgressValid(remote.value,work)){
      showFailure(t('无法核对这份暂存记录。请保留手写内容。','Cannot read the saved choices. Keep a copy of your edits.'))
      return
    }
    go('reconcile',remote)
  }
  if(page.mode==='reconcile')return h('section',{className:'stage-ch-merge pr-merge',ref:root},
    h(PkProgressCompare,{work,slot,t,remote:page.n,back:()=>go('compare')}))
  return h('section',{className:'stage-ch-merge pr-merge',ref:root,'aria-label':heading},
    h('div',{className:'stage-ch-actions stage-ch-actions-sticky'},
      compare?canPreview&&button(previewLabel,()=>go('output'),checkFirst&&!stale?'primary':'secondary'):
        button(t('返回对照','Back to comparison'),()=>go('compare')),
      compare&&!stale&&button(t('全部用原稿','Use all original'),()=>work.chooseAll('original')),
      compare&&!stale&&button(t('全部用修稿','Use all revision'),()=>work.chooseAll('revised')),
      compare&&button(stale?t('返回正文','Back to draft'):t('稍后再合并','Merge later'),later,'text'),
      compare&&!stale&&work.undoBulk&&button(t('撤销批量选择','Undo bulk choice'),work.undoBulk,'text'),
      !compare&&canPreview&&button(preview?t('查看修稿','Full revision'):previewLabel,()=>go(preview?'revision':'output'),'text'),
      !compare&&h('span',{className:'stage-ch-hint',role:'status'},label,' · ',t(u8(body)+' 字',u8(body)+' words')),
      !stale&&(preview||compare&&!checkFirst)&&button(busy?t('合并中…','Merging…'):finishLabel,finish,'primary',!merged.trim()),
      slot&&h(PkProgressStatus,{slot,t,busy,inspect:stale?null:inspect}),
      failure&&h('div',{className:'pr-failure'},
        h('span',{role:'alert'},failure),button(t('收起','Dismiss'),()=>showFailure(''),'text')),
      preview&&unchanged&&!data.staleReason&&h('div',{className:'pr-confirm',role:'status'},
        t('正文与原稿一致。确认后，这份修订将不再待合并。','The text is unchanged. Confirming will close this revision.')),
      !stale&&(compare||preview)&&!!skipped.length&&h('div',{className:'pr-skipped'},
        h('span',{role:'status'},t('当前选择未采用 '+skipped.length+' 处手写内容。',skipped.length+' manual edits are excluded.')),
        button(t('恢复改动 '+(skipped[0].index+1)+' 的手写内容','Restore edit '+(skipped[0].index+1)),restore,'text')),
      repeat&&h('div',{className:'pr-warning'},
        h('strong',null,preview?t('合并结果有新增重复','New repetition in merge'):t('修稿有新增重复','New repetition in revision')),
        ...[repeat.first,repeat.again].map(n=>h('button',{type:'button',key:n,disabled:busy,'aria-pressed':page.n===n,
          onClick:()=>go(preview?'output':'revision',n)},t('第 '+n+' 段','Paragraph '+n))),
        targetIndex!=null&&h('button',{type:'button',disabled:busy,className:'pr-locate',
          onClick:()=>go('compare',targetIndex)},t('定位改动 '+(targetIndex+1),'Go to change '+(targetIndex+1))))),
    data.staleReason&&h(LI,{tone:'warn',title:t('这份修稿不能合并','This revision cannot be merged')},data.staleReason),
    compare?h(W.Fragment,null,
      h('div',{className:'pr-summary'},h('span',null,t('原稿','Original'),' · ',versionLabel),versionPicker,
        h('span',{role:'status'},t(work.hunks.length+' 处改动，已选修稿 '+count('revised')+' 处，手动编辑 '+count('edit')+' 处',
          work.hunks.length+' changes, '+count('revised')+' revised, '+count('edit')+' edited')),
        button(t('修稿全文','Full revision'),()=>go('revision'),'text')),
      h(PkMergeCompare,{work,busy,t,highlight:page.n})):
      h(PkMergeReading,{body,notice:repeat,t}),
    !stale&&!merged.trim()&&h('p',{className:'po-warn'},t('合并结果为空，请先核对。','The merge result is empty. Check your choices.')),
    !stale&&recheck&&h('p',{className:'stage-ch-merge-note'},t('合并后自动复验。复验未完成时，可在审稿报告中重试。','A recheck runs after merging. Retry unfinished checks from the review report.')))
}

export function addRevisionMerge(items){
  addProgressHost(items)
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const replaceSpan=(from,to,functions)=>{
    const source=result(),start=source.indexOf(from),end=source.indexOf(to,start+1)
    if(start<0||end<start||source.indexOf(from,start+1)!==-1)throw Error('Unexpected merge module '+from)
    edit(source.slice(start,end),functions.join('\n')+'\n')
  }
  replaceSpan('function c$(e){let t=e.match','var p$=(e,t)=>',[pkMergeLines,pkRevisionPlan,pkRevisionRows,pkRevisionTarget,pkRevisionText,pkRevisionPick,pkRevisionBulk,pkUnusedEdits])
  replaceSpan('function Xre(e,t,n){','function Zre(e){',[Xre])
  replaceSpan('function oie(e){return!!e?.some','function cie(e){return e.ok?',[pkMergeRange,PkMergeCompare,PkMergeReading,sie])
  // Keep failed submissions visible in the current comparison. If the
  // reader left the page mid-request, preserve the normal notification.
  edit('completeMerge:async n=>{let o=Q(u);',
    'completeMerge:async(n,pkReport)=>{const pkFailed=msg=>{if(!pkReport?.(msg))Z.error(msg)};let o=Q(u);')
  for(const [method,begin] of [['warning','打开对比后正文已变化'],['error','合并失败：${u}'],['error','合并出错：${t}']]){
    const prefix='(d(`'+begin
    edit('Z.'+method+prefix,'pkFailed'+prefix)
  }
  edit('(sie,{data:a.mergeData,versionLabel:ve,recheck:ge?.recheckOnMerge===!0,onComplete:a.completeMerge,onLater:()=>{j(!0),a.closeMerge()}})',
    '(sie,{data:a.mergeData,versionLabel:ve,recheck:a.mergeData.recheck,versions:a.pendingRevisions,facts:o,openVersion:Ee,onComplete:a.completeMerge,onLater:()=>{j(!0),a.closeMerge()}},a.mergeData.choicesKey)')
  edit('me=a.pendingRevisions.find(e=>e.id===o?.mergeable.at(-1))',
    'me=o&&pkPreferredRevision(a.pendingRevisions,o.mergeable,o.savedMerges)')
  edit('De(B.at(-1))','De(pkPreferredRevision(B,B.map(row=>row.id),o?.savedMerges))')
  edit('这些修稿不再出现在这一章里；正文不变。`,`These revisions no longer appear on this chapter. The text is unchanged.',
    '这会删除这些修稿及其暂存的手写内容。请先复制需要保留的文字。正文不变。`,`These revisions and any saved manual edits will be deleted. Copy any text you need first. The chapter stays unchanged.')
  edit('[ge,_e]=(0,W.useState)(null),ve=f(`草稿 v','ve=f(`草稿 v')
  edit('De=(0,W.useCallback)(e=>{_e(e),Ee(e)},[Ee])','De=Ee')
  edit('S({originalContent:g?.content??``,modifiedContent:m.content','S({revisionId:a.id,recheck:a.recheckOnMerge===true,originalContent:g?.content??``,modifiedContent:m.content')
  edit('targetSnapshot:l,staleReason:_})},completeMerge:', 'targetSnapshot:l,staleReason:_});return true},completeMerge:')
  addProgressRenderer(edit)
  items.set(file,Buffer.from(result()))
}
