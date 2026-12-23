// Only these two code points are offered for manual removal. Bidi controls,
// soft hyphens, invalid text, joiners and variation selectors are untouched.
export function pkCanPickHidden(issue){
  return issue.kind==='hidden'&&(issue.info==='U+200B'||issue.info==='U+FEFF')
}

export function pkHiddenChanges(source,items,selected){
  const changes=[]
  let last=0
  for(const x of items){
    if(!selected.has(x.from))continue
    if(!pkCanPickHidden(x)||!Number.isSafeInteger(x.from)||!Number.isSafeInteger(x.to)||
      x.from<last||x.to<=x.from||x.to>source.length)return null
    const char=x.info==='U+200B'?'\u200B':'\uFEFF'
    for(let i=x.from;i<x.to;i++)if(source[i]!==char)return null
    changes.push({from:x.from,to:x.to,insert:''})
    last=x.to
  }
  return changes.length&&changes.length===selected.size?changes:null
}

export function pkHiddenEdit(session,ref,tab,id,snapshot,items,selected){
  if(!session||!z(session,Q8())||!N(session.projectPath,tab.projectKey)||!Number.isSafeInteger(id))return false
  const live=pkReadProse(ref,tab)
  if(!live||live.source!==snapshot.source||live.view!==snapshot.view||id!==snapshot.id||
    !pkEditableComparison(live.view,{status:tab.draftStatus},tab,id,snapshot.baseline))return false
  const changes=pkHiddenChanges(live.source,items,selected)
  if(!changes)return false
  live.view.dispatch({changes,annotations:Ste.of('full'),userEvent:'input.removeHidden'})
  pkFlushBodies(tab.id)
  return true
}

function pkHiddenSnippet(source,x,items=[],chosen=new Set()){
  // Bound work even when a pasting error left a long run of invisible spaces.
  let start=Math.max(0,x.from-23),end=Math.min(source.length,x.to+32)
  if(start>0&&/[\uDC00-\uDFFF]/u.test(source[start]))start--
  if(end<source.length&&/[\uD800-\uDBFF]/u.test(source[end-1]))end++
  const left=source.slice(start,x.from).split('\n').at(-1)
  const right=source.slice(x.to,end).split('\n')[0]
  // Every row previews the combined change. Mark a retained neighboring
  // run once, even if it starts outside the bounded excerpt.
  let lo=0,hi=items.length
  const first=x.from-left.length,last=x.to+right.length
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(items[mid].to<=first)lo=mid+1
    else hi=mid
  }
  const side=(a,b)=>{
    let before='',after=''
    for(let i=lo;i<items.length&&items[i].from<b;i++){
      const item=items[i]
      if(item.to<=a)continue
      const part=source.slice(a,Math.max(a,item.from))
      before+=part+'◊'
      after+=part+(chosen.has(item.from)?'':'◊')
      a=Math.min(b,item.to)
    }
    const tail=source.slice(a,b)
    return {before:before+tail,after:after+tail}
  }
  const a=side(first,x.from),b=side(x.to,last)
  const prefix=first&&source[first-1]!=='\n'?'…':'',suffix=last<source.length&&source[last]!=='\n'?'…':''
  return {left:prefix+a.before,right:b.before+suffix,after:prefix+a.after+b.after+suffix}
}

function PkHiddenReview({snapshot,session,tab,id,refNode,back,close}){
  const h=W.createElement,t=P(s=>s.text)
  const [chosen,choose]=W.useState(()=>new Set())
  const [only,review]=W.useState(false),[error,fail]=W.useState(false)
  const items=W.useMemo(()=>snapshot.issues.filter(pkCanPickHidden),[snapshot])
  const shown=W.useMemo(()=>only?items.filter(x=>chosen.has(x.from)):items,[items,chosen,only])
  const pager=usePkProofPage(shown.length,-1,'input')
  const {first,size,picked,pick,mount,root,key}=pager
  const visible=shown.slice(first,first+size),paged=items.length>size
  const previous=W.useRef(0),reveal=W.useRef(null)
  W.useLayoutEffect(()=>{
    const request=reveal.current
    reveal.current=null
    if(!request||!root.current)return
    const row=request.node.isConnected?request.node.closest('.pm-hidden-row'):
      root.current.querySelector('[data-index="'+Math.min(shown.length-1,request.index)+'"]')
    if(!row)return
    if(!request.node.isConnected)row.querySelector('input')?.focus({preventScroll:true})
    row.scrollIntoView({block:'nearest',inline:'nearest'})
  },[chosen])
  const top=()=>{
    const panel=root.current?.closest('.pm-hidden')
    panel?.querySelector('.pm-options button:enabled')?.focus({preventScroll:true})
    panel?.closest('.pi-dialog-body')?.scrollTo({top:0})
  }
  const switchView=()=>{
    if(!only)previous.current=picked
    pick(only?previous.current:0)
    review(!only)
    top()
  }
  const apply=()=>{
    if(!pkHiddenEdit(session,refNode,tab,id,snapshot,items,chosen)){fail(true);return}
    close()
    pkAfterDialog(()=>{
      if(z(session,Q8())&&Y.getState().activeTabId===tab.id&&pkLiveEditor(refNode)===snapshot.view)snapshot.view.focus()
    })
  }
  const button=(label,onClick,disabled=false,primary=false)=>h('button',{type:'button',className:'po-btn'+(primary?' po-active':''),disabled,onClick},label)
  const all=visible.length>0&&visible.every(x=>chosen.has(x.from))
  const select=(list,on)=>{
    const next=new Set(chosen)
    for(const x of list)if(on)next.add(x.from);else next.delete(x.from)
    choose(next)
    if(only&&!next.size)switchView()
    else if(only&&first>=next.size){pick(next.size-1);top()}
  }
  const row=(x,i)=>{
    const checked=chosen.has(x.from)
    const number=x.to-x.from
    const name=x.info==='U+200B'?t('零宽空格','Zero-width space'):t('零宽不换行空格','Zero-width no-break space')
    const {left,right,after}=pkHiddenSnippet(snapshot.source,x,items,chosen)
    return h('label',{className:'pm-hidden-row',key:x.from,'data-index':first+i},
      h('input',{type:'checkbox',checked,onFocus:()=>pick(first+i),onKeyDown:e=>key(e,first+i),onChange:e=>{
        if(e.target.checked||only&&chosen.size>1)reveal.current={node:e.target,index:first+i}
        select([x],e.target.checked)
      }}),
      h('span',{className:'pm-hidden-body'},
        h('span',{className:'pm-label'},t('第 '+x.n+' 段','Paragraph '+x.n),' · ',name,' · ',x.info,number>1?' × '+number:''),
        h('span',{className:'pm-excerpt'},left,h('mark',null,'◊'),right),
        checked&&h('span',{className:'pm-hidden-after'},t('移除后','After'),h('span',{className:'pm-excerpt'},after||t('本段为空','Empty paragraph')))))
  }
  return h(HT,{open:true,onOpenChange:v=>{if(!v)back()},title:t('核对零宽字符','Review zero-width characters'),
    footer:h('div',{className:'po-row'},button(t('返回查错','Back'),back),
      button(t('移除选中的 '+chosen.size+' 处','Remove selected ('+chosen.size+')'),apply,!chosen.size||error,true))},
    h('div',{className:'po-panel pm-panel pm-hidden'},
      h('p',{className:'po-note'},t('高亮的 ◊ 是本处。移除后预览会合并所有勾选，仍有 ◊ 表示附近还有保留的零宽字符。它们可能影响断词或换行。移除后可按 Ctrl+Z 撤销，需手动保存。','The highlighted ◊ marks this run. The preview applies all selections. Remaining ◊ marks may affect word breaks or wrapping. Undo with Ctrl+Z and save manually.')),
      h('div',{className:'po-row pm-options'},h('strong',{role:'status'},t('已选 '+chosen.size+' / '+items.length+' 处',chosen.size+' of '+items.length+' selected')),
        !only&&button(paged?(all?t('取消本页选择','Clear page'):t('选中本页','Select page')):(all?t('取消全选','Clear selection'):t('选中已显示项','Select visible results')),()=>select(visible,!all)),
        paged&&button(only?t('查看全部','Show all'):t('只看已选','Selected only'),switchView,!chosen.size,only),
        paged&&button(t('清空选择','Clear all'),()=>{choose(new Set());if(only)switchView()},!chosen.size)),
      error&&h('p',{className:'po-warn',role:'alert'},t('当前编辑内容已变化或暂不可修改。请返回查错，重新检查。','The draft changed or cannot be edited. Go back and check again.')),
      h(PkProofPages,{pager,total:shown.length,t,filters:top,hidden:true}),
      h('div',{className:'pm-cards',ref:mount},...visible.map(row))))
}
export const hiddenReviewHelpers=[pkCanPickHidden,pkHiddenChanges,pkHiddenEdit,pkHiddenSnippet,PkHiddenReview]

