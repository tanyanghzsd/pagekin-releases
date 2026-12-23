import {draftReconcileHelpers} from './draft-reconcile.mjs'

// Line alignment for the local "saved vs editor" view. Unique common lines
// anchor long chapters. A bounded LCS resolves repetitions between anchors.
function pkDraftChanges(saved,current) {
  const split=s=>s===''?[]:s.split('\n')
  const a=split(saved),b=split(current)
  const unique=lines=>{
    const at=new Map()
    lines.forEach((s,i)=>{if(s.trim())at.set(s,at.has(s)?-1:i)})
    return at
  }
  const left=unique(a),right=unique(b),tails=[]
  for(const [line,x] of left){
    const y=right.get(line)
    if(x<0||y==null||y<0)continue
    let low=0,high=tails.length
    while(low<high){
      const mid=(low+high)>>>1
      if(tails[mid].y<y)low=mid+1
      else high=mid
    }
    tails[low]={x,y,prev:tails[low-1]}
  }
  const anchors=[]
  for(let p=tails.at(-1);p;p=p.prev)anchors.push([p.x,p.y])
  anchors.reverse().push([a.length,b.length])
  const offsets=[]
  let pos=0
  for(const line of b){offsets.push(pos);pos+=line.length+1}
  const result=[]
  const emit=(i,x,j,y)=>{
    if(i===x&&j===y)return
    const before=a.slice(i,x).join('\n'),after=b.slice(j,y).join('\n')
    const from=offsets[j]??current.length,to=from+after.length
    result.push({i,j,x,y,before,after,from,to,cursor:from===to,kind:i===x?'add':j===y?'remove':'change'})
  }
  let i=0,j=0,budget=400000
  for(const [l,r] of anchors){
    let x=l,y=r
    while(i<x&&j<y&&a[i]===b[j]){i++;j++}
    while(i<x&&j<y&&a[x-1]===b[y-1]){x--;y--}
    const width=y-j+1,cells=(x-i+1)*width
    if(i<x&&j<y&&cells<=budget){
      budget-=cells
      const len=new Uint32Array(cells)
      const offset=(s,t)=>(s-i)*width+t-j
      for(let s=x-1;s>=i;s--)for(let t=y-1;t>=j;t--){
        const k=offset(s,t)
        len[k]=a[s]===b[t]?1+len[k+width+1]:Math.max(len[k+1],len[k+width])
      }
      let u=i,v=j,s=i,t=j
      while(s<x&&t<y){
        if(a[s]===b[t]){
          emit(u,s,v,t)
          u=++s;v=++t
        }else{
          const k=offset(s,t)
          if(len[k+1]>len[k+width])t++
          else s++
        }
      }
      emit(u,x,v,y)
    }else emit(i,x,j,y)
    i=l+1;j=r+1
  }
  return result
}

function pkTextParts(a,b) {
  let start=0,x=a.length,y=b.length
  while(start<x&&start<y&&a[start]===b[start])start++
  if(start>0&&/[\uD800-\uDBFF]/u.test(a[start-1]))start--
  while(x>start&&y>start&&a[x-1]===b[y-1]){x--;y--}
  if(/[\uDC00-\uDFFF]/u.test(a[x]||'')){x++;y++}
  return {prefix:a.slice(0,start),before:a.slice(start,x),after:b.slice(start,y),suffix:a.slice(x)}
}

// Restore one contiguous change. Include a neighbouring line break only
// when joining or splitting whole lines. Positions are UTF-16 like CodeMirror.
function pkRestoreSpec(source,x) {
  let {from,to,before:insert}=x,anchor=from
  if(source.slice(from,to)!==x.after)throw Error('SOURCE_DRAFT_CHANGED')
  if(x.kind==='remove'&&source!==''){
    // A real empty last line has offset == source.length, just like EOF.
    // Only the line count distinguishes those two cases.
    if(x.j<source.split('\n').length)insert+='\n'
    else {insert='\n'+insert;anchor++}
  }else if(x.kind==='add'){
    if(to<source.length)to++
    else if(from>0){from--;anchor--}
  }
  return {changes:{from,to,insert},selection:{anchor,head:anchor+x.before.length}}
}

function pkCanRestore(view,record,tab,id,baseline,saved) {
  return pkEditableComparison(view,record,tab,id,baseline)&&baseline.replace(/\r\n?/gu,'\n')===saved
}

async function pkRestoreChange(session,ref,tab,chapter,id,info,x,valid) {
  if(!info.canRestore||!info.changes.includes(x)||!valid())throw Error('SOURCE_DRAFT_CHANGED')
  // Read again only on confirmation. Never write to the database here.
  const fresh=await pkCompareDraft(session,ref,tab,chapter,id)
  const current=pkReadProse(ref,tab)
  if(!valid()||!z(session,Q8())||!current||current.view!==info.view||current.source!==info.source||
    fresh.source!==info.source||fresh.version!==info.version||fresh.saved!==info.saved||
    !fresh.canRestore||!pkCanRestore(current.view,fresh,tab,id,fresh.baseline,info.saved))throw Error('SOURCE_DRAFT_CHANGED')
  const spec=pkRestoreSpec(info.source,x)
  current.view.dispatch({...spec,annotations:Ste.of('full'),userEvent:'input.restore',
    effects:Ud.scrollIntoView(spec.selection.anchor,{y:'center'})})
}

async function pkCompareDraft(session,ref,tab,chapter,id){
  const current=pkReadProse(ref,tab)
  const lookup=()=>Y.getState().tabs.find(x=>x.id===tab.id&&x.filePath===tab.filePath&&x.projectKey===tab.projectKey)
  const live=()=>session&&z(session,Q8())&&N(session.projectPath,tab.projectKey)&&
    (lookup()?.draftId??id)===id&&pkReadProse(ref,tab)?.source===current?.source
  if(!current||!Number.isSafeInteger(id)||!live())throw Error('SOURCE_DRAFT_CHANGED')
  const draft=await H.invokeWithProjectSession(session,'db:draft-get-full',id,session.projectPath)
  if(!live()||draft?.id!==id||draft.chapterNumber!==chapter||typeof draft.content!=='string')throw Error('SOURCE_DRAFT_CHANGED')
  const saved=draft.content.replace(/\r\n?/gu,'\n'),source=current.source
  const baseline=lookup()?.savedContent
  const differs=typeof baseline==='string'&&baseline!==draft.content
  const changed=differs&&baseline.replace(/\r\n?/gu,'\n')!==saved
  const plan=differs&&pkEditableComparison(current.view,draft,tab,id,baseline)?pkDraftPlan(baseline.replace(/\r\n?/gu,'\n'),source,saved):null
  const canRestore=!changed&&pkCanRestore(current.view,draft,tab,id,baseline,saved)
  return {source,saved,changed,raw:draft.content,plan,version:draft.version,status:draft.status,baseline,canRestore,view:current.view,changes:pkDraftChanges(saved,source)}
}

// Keep the first change visible when the two columns wrap differently.
// Only scroll within each text box. A manual gesture takes precedence.
function PkDraftDifference({parts,old,empty,t}){
  const h=W.createElement,box=W.useRef(null)
  W.useLayoutEffect(()=>{
    const root=box.current
    if(!root||!parts.prefix)return
    const mark=root.querySelector('mark')
    if(mark)return pkTrackMatch(root,mark)
  },[parts.prefix,parts.before,parts.after,empty])
  const delta=old?parts.before:parts.after
  return h('div',{ref:box},empty||h(W.Fragment,null,parts.prefix,
    delta?h('mark',null,delta):h('mark',{className:'ps-caret',title:old?t('此处有新增内容','Text inserted here'):t('此处有删减','Text removed here')}),
    parts.suffix))
}

function pkDraftGroups(changes){
  const groups=new Map([['all',changes]])
  for(const kind of ['change','add','remove']){
    const list=changes.filter(x=>x.kind===kind)
    if(list.length)groups.set(kind,list)
  }
  return groups
}

function PkDraftRows({info,items,t,name,chosen,choose,locate,restore,saving}){
  const h=W.createElement
  const pager=usePkProofPage(items.length,-1,'.ps-locate')
  const {first,picked,pick,key,mount,root,size}=pager
  const filters=()=>{
    const panel=root.current?.closest('.ps-panel')
    panel?.querySelector('.pm-filters .po-active')?.focus({preventScroll:true})
    panel?.closest('.pi-dialog-body')?.scrollTo({top:0})
  }
  const btn=(label,fn,style='')=>h('button',{type:'button',className:'po-btn '+style,disabled:saving,onClick:fn},label)
  const line=(s,e)=>s===e?'':t('第 '+(s+1)+(e>s+1?'–'+e:'')+' 行','Line '+(s+1)+(e>s+1?'–'+e:''))
  const block=(x,i)=>{
    const index=first+i,parts=pkTextParts(x.before,x.after)
    const side=(old,value,where)=>h('div',{className:old?'ps-old':'ps-new'},
      h('b',null,(old?t('已保存','Saved'):t('当前编辑','Current'))+(where?' · '+where:'')),
      h(PkDraftDifference,{parts,old,t,empty:!where?'—':!value?t('空行','Blank line'):null}))
    const keep=()=>{
      pick(index)
      if(chosen&&chosen!==x&&!saving)choose(null)
    }
    return h('article',{className:'ps-change',key:index,'data-index':index,
      'data-picked':index===picked?'':undefined,onFocus:keep},
      h('div',{className:'po-row'},h('strong',null,(index+1)+' · '+name(x.kind)),h('span',{className:'ps-tools'},
        h('button',{type:'button',className:'po-btn ps-locate',disabled:saving,onClick:()=>locate(x),
          'aria-keyshortcuts':'ArrowUp ArrowDown PageUp PageDown Home End',onKeyDown:e=>key(e,index)},
          x.cursor?t('定位到此处','Locate position'):t('定位当前段','Locate passage')),
        info.canRestore&&chosen!==x&&btn(x.kind==='add'?t('撤回新增','Remove addition'):x.kind==='remove'?t('找回删段','Recover lines'):t('恢复此处','Restore passage'),()=>choose(x)))),
      chosen===x&&h('div',{className:'ps-confirm'},
        h('span',{role:'status'},x.kind==='add'?t('仅删除这处新增内容。','Remove only these added lines.'):t('仅将这一处恢复为已存稿。','Restore only this passage from the saved draft.'),
          t(' 仅改编辑器，Ctrl+Z 可撤销。',' Edits the buffer. Ctrl+Z undoes it.')),
        h('span',{className:'ps-tools'},btn(t('取消','Cancel'),()=>choose(null)),
          btn(saving?t('核对中…','Checking…'):x.kind==='add'?t('确认撤回','Remove lines'):t('确认恢复','Restore'),()=>restore(x),'ps-apply'))),
      h('div',{className:'ps-pair'},side(true,x.before,line(x.i,x.x)),side(false,x.after,line(x.j,x.y))))
  }
  return h(W.Fragment,null,
    h(PkProofPages,{pager,total:items.length,t,filters,disabled:saving}),
    h('div',{className:'pm-cards ps-cards',ref:mount},...items.slice(first,first+size).map(block)))
}

function PkDraftChanges({info,t,saving,choose,...props}){
  const h=W.createElement,[filter,select]=W.useState('all')
  const groups=W.useMemo(()=>pkDraftGroups(info.changes),[info.changes])
  const name=k=>k==='add'?t('新增','Added'):k==='remove'?t('删除','Removed'):t('修改','Changed')
  return h(W.Fragment,null,
    (groups.size>2||info.changes.length>24)&&h(PkProofFilters,{groups,filter,t,label:name,disabled:saving,
      target:'.ps-locate',select:k=>{choose(null);select(k)}}),
    h(PkDraftRows,{...props,key:filter,info,items:groups.get(filter),t,name,saving,choose}))
}

function PkSavedDraft({tab,refNode,session,chapter,id,back,onClose}){
  const h=W.createElement,t=P(x=>x.text)
  const [info,set]=W.useState(null),[revision,refresh]=W.useState(0)
  const [preview,show]=W.useState(false)
  const [chosen,choose]=W.useState(null),[saving,busy]=W.useState(false)
  const epoch=W.useRef(0),running=W.useRef(false)
  W.useLayoutEffect(()=>{
    choose(null);busy(false);show(false)
    return ()=>{epoch.current++;running.current=false}
  },[session,tab.id,tab.filePath,chapter,id,revision])
  const resolve=async choices=>{
    if(running.current)return
    running.current=true;busy(true)
    const token=epoch.current,valid=()=>token===epoch.current
    try{
      await pkApplyDraftPlan(session,refNode,tab,chapter,id,info,choices,valid)
      onClose()
      pkAfterDialog(()=>{
        if(z(session,Q8())&&Y.getState().activeTabId===tab.id&&pkLiveEditor(refNode)===info.view)info.view.focus()
      })
    }catch{
      if(valid()){show(false);set({error:t('正文、已存稿或项目发生变化，请重新对照。','The editor, saved draft or book changed. Compare again.')})}
    }finally{if(valid()){running.current=false;busy(false)}}
  }
  const restore=async x=>{
    if(running.current||chosen!==x)return
    running.current=true;busy(true)
    const token=epoch.current,valid=()=>token===epoch.current
    try{
      await pkRestoreChange(session,refNode,tab,chapter,id,info,x,valid)
      onClose()
      pkAfterDialog(()=>{
        if(z(session,Q8())&&Y.getState().activeTabId===tab.id&&pkLiveEditor(refNode)===info.view)info.view.focus()
      })
    }catch{
      if(valid())set({error:t('正文、已存稿或项目状态有变化，无法恢复。请重新对照。','The text, saved draft or project changed. Compare again before restoring.')})
    }finally{if(valid()){running.current=false;busy(false)}}
  }
  const stale=t('正文或项目已变化，请重新对照。','The text or book has changed. Compare again.')
  W.useEffect(()=>{
    let live=true
    set(null)
    pkCompareDraft(session,refNode,tab,chapter,id).then(v=>{
      if(live)set(v)
    }).catch(()=>{if(live)set({error:t('无法读取同一稿件，或正文仍在输入。原文未改动。','Could not read the same draft or input is in progress. Text unchanged.')})})
    return ()=>{live=false}
  },[session,tab.id,tab.filePath,chapter,id,revision])
  const locate=x=>{
    const owner=()=>z(session,Q8())&&Y.getState().activeTabId===tab.id&&pkLiveEditor(refNode)===info.view&&
      Y.getState().tabs.some(row=>row.id===tab.id&&row.draftId===id&&row.filePath===tab.filePath&&row.projectKey===tab.projectKey)
    if(!owner()||pkReadProse(refNode,tab)?.source!==info.source){set({error:stale});return}
    onClose()
    pkAfterDialog(()=>{
      if(owner()&&!pkProseSelect(refNode,tab,info.source,x))Z.warning(stale)
    })
  }
  const btn=(name,fn,style='')=>h('button',{type:'button',className:'po-btn '+style,disabled:saving,onClick:fn},name)
  const row=(...items)=>h('div',{className:'po-row'},...items)
  const actions=row(btn(t('返回查错','Back'),back),btn(t('重新对照','Compare again'),()=>refresh(x=>x+1)),btn(t('关闭','Close'),onClose))
  return h(HT,{open:true,onOpenChange:v=>{if(!v)onClose()},title:t('对照已存稿 · 第 '+chapter+' 章','Saved draft · Chapter '+chapter),footer:actions},
    h('div',{className:'po-panel pm-panel ps-panel'},
      !info&&h('p',{role:'status'},t('正在对照…','Comparing…')),
      info?.error&&h('p',{className:'po-warn',role:'alert'},info.error),
      !preview&&(info?.changed||info?.plan)&&row(h('span',{className:'po-warn'},!info.changed?t('已存稿的换行格式已变化。','Line endings changed in the saved draft.'):t('已存稿有其他更新，请核对两版正文。','The saved draft changed. Check both versions.')),
        info.plan&&btn(t('预览合并','Preview merge'),()=>{choose(null);show(true)},'po-active')),
      preview&&info?.plan&&h(PkDraftPlan,{info,saving,apply:resolve,cancel:()=>show(false)}),
      !preview&&info?.changes&&h(W.Fragment,null,
        h('p',{role:'status',className:'po-note'},Number.isSafeInteger(info.version)?'v'+info.version+' · ':'',info.changes.length?
          t('共 '+info.changes.length+' 处差异。对照不会自动保存正文。',info.changes.length+' differences. Comparing does not save the manuscript.'): 
          t('当前正文与已存稿一致。','The editor matches the saved draft.')),
        !!info.changes.length&&h(PkDraftChanges,{info,t,chosen,choose,saving,restore,locate}))))
}
export const savedDraftHelpers=[...draftReconcileHelpers,pkDraftChanges,pkTextParts,pkRestoreSpec,pkCanRestore,pkRestoreChange,pkCompareDraft,pkDraftGroups,PkDraftDifference,PkDraftRows,PkDraftChanges,PkSavedDraft]
