// Both edits are expressed in lines of the last common saved draft. Treat
// insertions at either edge of a replacement conservatively. The author
// chooses between two complete fragments for each overlapping region.
function pkDraftPlan(base,local,remote){
  const lines=s=>s===''?[]:s.split('\n')
  const original=lines(base),sides=[lines(local),lines(remote)]
  const edits=[local,remote].flatMap((text,side)=>pkDraftChanges(base,text).map(x=>({...x,side})))
  edits.sort((a,b)=>a.i-b.i||a.x-b.x||a.side-b.side)
  const parts=[],conflicts=[]
  let pos=0
  for(let i=0;i<edits.length;){
    const start=edits[i].i
    let end=edits[i].x
    const batch=[edits[i++]]
    while(i<edits.length){
      const next=edits[i]
      if(next.i>end||next.i===end&&next.i!==next.x&&start!==end)break
      end=Math.max(end,next.x);batch.push(next);i++
    }
    parts.push(original.slice(pos,start))
    const apply=side=>{
      const out=[]
      let cursor=start,touched=false
      for(const x of batch){
        if(x.side!==side)continue
        touched=true
        for(let j=cursor;j<x.i;j++)out.push(original[j])
        for(let j=x.j;j<x.y;j++)out.push(sides[side][j])
        cursor=x.x
      }
      if(!touched)return null
      for(let j=cursor;j<end;j++)out.push(original[j])
      return out
    }
    const a=apply(0),b=apply(1)
    if(!a||!b||a.length===b.length&&a.every((line,n)=>line===b[n]))parts.push(a||b)
    else{
      parts.push(conflicts.length)
      conflicts.push({start,end,local:a,remote:b})
    }
    pos=end
  }
  parts.push(original.slice(pos))
  return {parts,conflicts}
}

function pkDraftResolution(plan,choices){
  const out=[]
  for(const p of plan.parts){
    const lines=Array.isArray(p)?p:choices[p]==='local'?plan.conflicts[p].local:
      choices[p]==='remote'?plan.conflicts[p].remote:null
    if(!lines)return null
    for(const line of lines)out.push(line)
  }
  return out.join('\n')
}

function pkEditableComparison(view,row,tab,id,baseline){
  const state=Y.getState()
  const item=state.tabs.find(x=>x.id===tab.id&&x.projectKey===tab.projectKey&&x.filePath===tab.filePath)
  const open=status=>['draft','reviewed','revised'].includes(status)
  return !pkWritingBodies.has(tab.id)&&state.activeTabId===tab.id&&item?.draftId===id&&item.savedContent===baseline&&
    typeof baseline==='string'&&open(row.status)&&(!item.draftStatus||open(item.draftStatus))&&
    !view.state.readOnly&&view.contentDOM?.isContentEditable===true
}

async function pkApplyDraftPlan(session,ref,tab,chapter,id,info,choices,valid){
  const stale=()=>{throw Error('SOURCE_DRAFT_CHANGED')}
  if(!valid()||!info.plan)stale()
  const text=pkDraftResolution(info.plan,choices)
  if(text===null)stale()
  pkFlushBodies(tab.id)
  const fresh=await pkCompareDraft(session,ref,tab,chapter,id)
  const live=pkReadProse(ref,tab)
  if(!valid()||!fresh.plan||!live||!z(session,Q8())||live.view!==info.view||live.source!==info.source||
    fresh.source!==info.source||fresh.raw!==info.raw||fresh.baseline!==info.baseline||fresh.status!==info.status||
    fresh.version!==info.version||!pkEditableComparison(live.view,fresh,tab,id,info.baseline)||
    pkDraftResolution(fresh.plan,choices)!==text)stale()
  if(text!==info.source){
    const delta=pkTextParts(info.source,text)
    const from=delta.prefix.length
    live.view.dispatch({changes:{from,to:from+delta.before.length,insert:delta.after},
      annotations:Ste.of('full'),userEvent:'input.reconcile'})
    pkFlushBodies(tab.id)
  }
  // Adopt the exact saved version (including CRLF) for the next guarded
  // save. The reviewed text remains in the editor. This makes no write IPC.
  const now=pkReadProse(ref,tab)
  if(!valid()||!z(session,Q8())||now?.view!==live.view||now.source!==text||
    !pkEditableComparison(live.view,fresh,tab,id,info.baseline))stale()
  const row=Y.getState().tabs.find(x=>x.id===tab.id)
  if(row.content?.replace(/\r\n?/gu,'\n')!==text)stale()
  const dirty=text!==fresh.saved
  Y.setState(state=>({tabs:state.tabs.map(t=>t===row?{...t,content:dirty?text:fresh.raw,savedContent:fresh.raw,dirty}:t)}))
  pkReportSave(row,null,null)
  return dirty
}

function PkDraftPlan({info,apply,cancel,saving}){
  const h=W.createElement,t=P(x=>x.text)
  const [choices,pick]=W.useState([]),[index,go]=W.useState(0)
  const conflicts=info.plan.conflicts,c=conflicts[index]
  const merged=pkDraftResolution(info.plan,choices)
  const change=(v)=>{
    const next=choices.slice()
    next[index]=v;pick(next)
    const pending=conflicts.findIndex((_,i)=>!next[i])
    if(pending>=0)go(pending)
  }
  const delta=c&&pkTextParts(c.remote.join('\n'),c.local.join('\n'))
  const excerpt=side=>{
    const raw=c[side].join('\n')
    if(!c[side].length)return h('div',null,h('i',null,t('删除这段','Delete passage')))
    if(!raw.trim())return h('div',null,h('i',null,t('空白行','Blank lines')+' × '+c[side].length))
    return h(PkDraftDifference,{parts:delta,old:side==='remote',t})
  }
  const choice=(side,caption)=>h('div',{className:side==='remote'?'ps-old':'ps-new'},
    h('button',{type:'button',disabled:saving,'aria-pressed':choices[index]===side,
      className:'po-btn'+(choices[index]===side?' po-active':''),onClick:()=>change(side)},(choices[index]===side?'✓ ':'')+caption),
    excerpt(side))
  const btn=(label,onClick,disabled=false,highlight=false)=>h('button',{type:'button',onClick,
    className:'po-btn'+(highlight?' ps-apply':''),disabled:disabled||saving},label)
  return h(W.Fragment,null,
    h('p',{className:'po-note'},t('不同位置的修改会一起保留，请核对合并后的全文。','Changes at separate locations are combined. Review the full result.')),
    c&&h('article',{className:'ps-change',key:index},
      h('div',{className:'po-row'},h('strong',null,t('同一处有不同改动','Overlapping edits')+' · '+(index+1)+' / '+conflicts.length),
        conflicts.length>1&&h('span',{className:'ps-tools'},
          btn(t('上一处','Previous'),()=>go(index-1),index===0),btn(t('下一处','Next'),()=>go(index+1),index+1===conflicts.length))),
      h('div',{className:'ps-pair'},choice('remote',t('采用已存稿','Use saved')),choice('local',t('保留当前编辑','Use editor')))),
    merged!==null&&h('div',{className:'ps-change'},h('strong',null,t('合并预览','Merged preview')),
      h('div',{tabIndex:0,className:'ps-merged'},merged||h('i',null,t('正文为空','Empty manuscript')))),
    h('div',{className:'ps-confirm'},
      h('span',{role:'status'},merged===null?t('请先逐处选择要保留的内容。','Choose a version for every overlap.'):
        merged===info.saved?t('与已存稿一致，应用后可按 Ctrl+Z 撤销正文改动。','Matches the saved draft. Ctrl+Z undoes text changes.'):
        t('只更新编辑器，Ctrl+Z 可撤销正文改动。核对后按 Ctrl+S 保存。','Edits the buffer. Ctrl+Z undoes text changes. Review and save with Ctrl+S.')),
      h('span',{className:'ps-tools'},btn(t('取消','Cancel'),cancel),
        btn(saving?t('核对中…','Checking…'):t('应用到编辑器','Apply to editor'),()=>apply(choices),merged===null,true))))
}

export const draftReconcileHelpers=[pkDraftPlan,pkDraftResolution,pkEditableComparison,pkApplyDraftPlan,PkDraftPlan]
