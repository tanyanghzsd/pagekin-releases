// Rebuild only on explicit inspection, from the two texts this window
// compared. Never substitute a newer book version into the author's choices.
function pkRecoveryTexts(slot,value){
  let plan,body=null
  try{
    plan=pkRevisionPlan(slot.original,slot.revised)
    if(pkProgressValid(value,plan))body=pkRevisionText(plan,value)
  }catch{}
  const edits=Object.entries(value.segTexts).map(([key,text])=>{
    const hunk=plan?.segments[key]?.hunk
    return {key,text,number:hunk?hunk.index+1:null,used:hunk?value.picks[hunk.index]==='edit':null}
  })
  return {body,edits}
}

// A separate, inline sheet lets the writer copy a suspended edit even if
// another window closed the revision and the comparison can no longer open.
function PkRecovery({slot,rows,select,close,t}){
  const h=W.createElement,value=slot.value,state=slot.status()
  const [part,choose]=W.useState('body'),[confirm,ask]=W.useState(null),[receipt,report]=W.useState(null)
  const area=W.useRef(null),head=W.useRef(null),token=W.useRef(0)
  const {body,edits}=W.useMemo(()=>pkRecoveryTexts(slot,value),[slot,value])
  const label=s=>t('第 '+s.chapter+' 章','Ch. '+s.chapter)+' · '+t('修稿 ','Revision ')+s.revisionIndex
  const manual=(edit,i)=>t('改动 ','Change ')+(edit.number??i+1)+' · '+(
    edit.used===null?t('手写','Manual'):edit.used?t('已采用','Used'):t('未采用','Unused'))+
    (edit.text===''?t(' · 留空',' · Empty'):'')
  const all=part==='manual'&&edits.length>1
  const tab=edits.find(item=>item.key===part)
  const text=all?edits.map((edit,i)=>'【'+label(slot)+' · '+manual(edit,i)+'】\n'+edit.text).join('\n\n'):tab?tab.text:body
  const copied=receipt?.value===value&&receipt.part===part?receipt.message:''
  const title=t('取回手稿','Recover edits')
  const busy=state==='saving'
  const checking=confirm===value&&!busy
  const explain=state==='closed'?t('这份修稿已结束，无法继续暂存。','This revision has closed and cannot receive edits.'):
    state==='changed'?t('原稿或修稿已变化，当前选择无法写入。','The draft or revision changed. These choices cannot be saved.'):
    state==='size'?t('这份进度超过 4 MiB，无法暂存。','These edits exceed the 4 MiB limit.'):
    state==='conflict'?t('书库已有其他进度。可返回合并页核对。','Another window saved different choices. Compare them on the merge page.'):
    busy?t('正在重试暂存…','Retrying…'):t('合并进度未能暂存。','These changes could not be saved.')
  W.useLayoutEffect(()=>{head.current?.focus({preventScroll:true})},[])
  W.useLayoutEffect(()=>{
    token.current++
    if(area.current)area.current.scrollTop=0
  },[value,part])
  const copy=async()=>{
    if(!text||!slot.current(value))return
    const order=++token.current
    const ok=()=>order===token.current&&area.current?.isConnected&&slot.current(value)
    try{
      await navigator.clipboard.writeText(text)
      if(ok())report({value,part,message:all?t('已复制全部手写内容','All edits copied'):tab?t('已复制这处手写内容','Edit copied'):t('已复制合并全文','Text copied')})
    }catch{
      if(!ok())return
      area.current.focus({preventScroll:true})
      area.current.select()
      report({value,part,message:t('已选中文字，按 Ctrl+C 复制。','Text selected. Press Ctrl+C to copy.')})
    }
  }
  const change=key=>{choose(key);ask(null);report(null)}
  const button=(label,fn,variant='secondary',disabled=false,cls='')=>h(V,{variant,size:'sm',className:cls,disabled,onClick:fn},label)
  const closeLabel=t('收起手稿','Close recovery')
  const retry=()=>{ask(null);report(null);if(slot.current(value))void slot.flush()}
  const remove=()=>{
    if(checking&&slot.abandon(value))close()
    else ask(null)
  }
  const keyboard=event=>{
    if(event.key==='Escape'&&!event.nativeEvent.isComposing){
      event.preventDefault();event.stopPropagation()
      if(checking)ask(null)
      else close()
    }
  }
  return NA.createPortal(h('aside',{className:'pr-recovery','aria-label':title,onKeyDown:keyboard},
    h('div',{className:'pr-rec-head'},
      h('h2',{tabIndex:-1,ref:head},title),
      h('button',{type:'button',className:'pr-rec-back','aria-label':closeLabel,title:closeLabel,onClick:close},'×')),
    rows.length===1?h('strong',{className:'pr-rec-name'},label(slot)):
      h('select',{className:'pr-rec-jobs','aria-label':t('选择未存修稿','Unsaved revision'),value:slot.revisionId,
        onChange:e=>select(rows.find(row=>row.revisionId===Number(e.target.value)))},
        rows.map(row=>h('option',{key:row.revisionId,value:row.revisionId},label(row)))),
    h('p',{className:'pr-rec-reason'},explain,' ',t('以下内容只在当前窗口中，请先复制到安全的位置。','Copy this text somewhere safe before leaving this window.')),
    h('div',{className:'pr-rec-controls'},
      h('select',{className:'pr-rec-version','aria-label':t('查看合并全文或手写内容','Preview or manual edit'),value:all||tab?part:'body',onChange:e=>change(e.target.value)},
        h('option',{value:'body'},t('合并全文','Merged text')),
        edits.length>1&&h('option',{value:'manual'},t('全部手写内容','All manual edits'),' · ',edits.length),
        edits.map((edit,i)=>h('option',{key:edit.key,value:edit.key},manual(edit,i)))),
      button(all?t('全部复制','Copy all'):tab?t('复制手写内容','Copy edit'):t('复制全文','Copy text'),copy,'primary',!text,'pr-rec-copy')),
    h('p',{className:'pr-rec-hint'},all?t('含未采用的文字。每处标有章号、修稿版本和改动编号。','Includes unused text, with chapter, revision and change numbers.'):
      tab?t('只读 · 手写内容','Read-only manual text'):
      edits.length?t('另有 '+edits.length+' 处手写内容可逐处查看。未采用的文字不在合并全文中。',edits.length+' manual edits available. Unused edits are excluded from the preview.'):
        t('按当前选择还原，正文未改变。','Rebuilt from your choices. The chapter is unchanged.')),
    h('textarea',{className:'pr-rec-text',ref:area,readOnly:true,spellCheck:false,
      'aria-label':all||tab?t('手写内容','Manual text'):t('合并全文','Merged text'),value:text??'',
      placeholder:text===null?t('无法还原全文，请逐处查看手写内容。','Preview unavailable. Check individual edits.'):
        t('这处内容留空。','This text was left blank.')}),
    h('div',{className:'pr-rec-info',role:'status'},copied),
    h('footer',null,
      checking&&h('p',{className:'pr-rec-confirm',role:'alert'},
        t('放弃这份未存的选择和手写内容？操作无法撤销。正文和书库中已有的记录不受影响。',
          'Discard the unsaved choices and manual edits? This cannot be undone. Existing book data stays unchanged.')),
      checking?button(t('取消','Cancel'),()=>ask(null)):button(t('放弃未存内容','Discard unsaved edits'),()=>ask(value),'text',busy,'pr-rec-discard'),
      checking?button(t('确认放弃','Confirm discard'),remove,'danger',false,'pr-rec-remove'):
        state==='closed'||state==='size'||state==='changed'||state==='conflict'?button(t('收起并保留','Keep and close'),close):
        button(t('重试暂存','Retry'),retry,'secondary',busy,'pr-rec-retry'))),
    document.querySelector('.stage-shell')||document.body)
}

export const recoveryRenderer=[pkRecoveryTexts,PkRecovery]
