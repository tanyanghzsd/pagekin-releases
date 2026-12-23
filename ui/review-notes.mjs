import {pagekinEditor} from './finalization-main.mjs'

// Offsets use CodeMirror's LF document and UTF-16 units. A note may have
// been typed by hand or may predate edits to the chapter. Never guess a
// location by trimming the excerpt, folding punctuation or fuzzy matching.
function pkNoteHit(source,quote,step=0){
  if(typeof quote!=='string'||!quote.trim()||/[\uD800-\uDFFF]/u.test(quote))return null
  const needle=quote.replace(/\r\n?/gu,'\n')
  let count=0,from=-1,first=-1,last=-1
  for(let at=source.indexOf(needle);at>=0;at=source.indexOf(needle,at+1)){
    if(count===0)first=at
    if(count===step)from=at
    last=at
    count++
  }
  if(!count)return null
  const index=step<0?count-1:step>=count?0:step
  if(from<0)from=step<0?last:first
  return {from,to:from+needle.length,index,count}
}

function pkNoteFilter(items,term,scope,pin){
  const fold=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
  const word=fold(term)
  let held=null
  const rows=items.filter(item=>{
    if(item.severity==='pass')return false
    const match=scope==='all'||(scope==='chosen'?item.decision==='apply':
      scope==='off'?item.decision!=='apply':scope==='author'?item.origin==='author':scope===item.severity)
    if(match&&(!word||[item.quote,item.description,item.category].some(field=>fold(field).includes(word))))return true
    if(pin===item.id){held=item.id;return true}
    return false
  })
  return {rows,held}
}

function pkNoteEditor({tab,draftId,refNode,blocked,session}){
  if(blocked||!session||!z(session,Q8())||!N(tab.projectKey,session.projectPath)||vA())return null
  const state=Y.getState(),row=state.tabs.find(x=>x.id===tab.id)
  if(state.activeTabId!==tab.id||!row||row.draftId!==draftId||row.projectKey!==tab.projectKey||
     row.filePath!==tab.filePath||row.chapterNumber!==tab.chapterNumber||
     row.projectSessionLease!=null&&row.projectSessionLease!==session.leaseId)return null
  const view=pkLiveEditor(refNode)
  return view&&!view.destroyed&&!view.composing&&view.contentDOM.isConnected?view:null
}

function PkNoteJump({item,notes}){
  const h=W.createElement,t=P(x=>x.text),mark=notes.mark?.id===item.id&&notes.mark.quote===item.quote?notes.mark:null
  const jump=direction=>{
    const view=pkNoteEditor(notes.owner)
    const show=info=>notes.show({id:item.id,quote:item.quote,...info})
    if(!view)return show({message:t('正文暂时无法定位，请稍后重试。','Text unavailable. Try again shortly.')})
    const {doc,selection}=view.state
    if(selection.ranges.length!==1)return show({message:t('请先保留一个选区。','Keep one selection first.')})
    const current=mark?.hit
    const here=current&&mark.doc===doc&&current.from===selection.main.from&&current.to===selection.main.to
    const hit=pkNoteHit(doc.toString(),item.quote,here?current.index+direction:0)
    if(!hit)return show({message:t('本章当前正文中未找到这段原文。','This quote is absent from the current chapter.')})
    if(pkSelectRange(view,doc.length,hit))show({hit,doc})
  }
  const hit=mark?.hit,many=hit?.count>1
  const button=(dir,label,caption)=>h('button',{type:'button',className:'pn-locate',onClick:()=>jump(dir),
    disabled:notes.owner.blocked,'aria-label':label,title:label},caption||label)
  return h(W.Fragment,null,
    h('span',{className:'pn-jump','data-hit':!!hit||undefined},
      many&&button(-1,t('上一处原文','Previous occurrence'),'‹'),
      many&&h('span',{role:'status'},(hit.index+1)+' / '+hit.count),
      many?button(1,t('下一处原文','Next occurrence'),'›'):button(0,t('定位原文','Locate quote'))),
    mark?.message&&h('span',{className:'pn-message',role:'status'},mark.message))
}

function PkReviewNotes({items,checklist,owner,remember,update,history}){
  const h=W.createElement,t=P(x=>x.text)
  const [session]=W.useState(Q8)
  const [term,search]=W.useState(remember.current?.term??'')
  const [scope,filter]=W.useState(remember.current?.scope??'all')
  const [page,move]=W.useState(remember.current?.page??0)
  const [single,setSingle]=W.useState(!!remember.current?.single)
  const [edits,edit]=W.useState(()=>new Set(remember.current?.edits))
  const [pin,hold]=W.useState(remember.current?.held??null),[mark,show]=W.useState(null)
  const list=W.useRef(null),field=W.useRef(null),pending=W.useRef(null)
  const position=W.useRef(null)
  const {rows,held}=pkNoteFilter(items,term,scope,pin)
  const size=single?1:10,last=Math.max(0,Math.ceil(rows.length/size)-1),at=Math.min(page,last),start=at*size
  const visible=rows.slice(start,start+size),filtered=!!term||scope!=='all'
  const toolbar=single||items.length>5||filtered
  const removed=checklist.history?.previous?.kind==='remove'&&scope==='author'&&!term.trim()&&!rows.length
  const nav={...owner,session}
  // Clearing the locator on a document or selection update avoids stale
  // occurrence indices, including edits made before the tab store flushes.
  W.useLayoutEffect(()=>{
    const editor=pkLiveEditor(owner.refNode)
    if(!editor)return
    const clear=()=>show(null)
    pkNoteViews.set(editor,clear)
    return ()=>{if(pkNoteViews.get(editor)===clear)pkNoteViews.delete(editor)}
  },[owner.refNode,owner.draftId])
  W.useLayoutEffect(()=>{
    const scroller=list.current.closest('.pi-sheet-body')
    if(!scroller)return
    if(remember.current?.scroll)scroller.scrollTop=remember.current.scroll
    const reveal=remember.current?.reveal
    if(reveal){
      const guidance=reveal==='guidance'
      const row=guidance?scroller.querySelector('.stage-ch-guidance'):
        list.current.querySelectorAll('.stage-ch-issue')[visible.findIndex(item=>item.id===reveal)]
      if(row){
        if(guidance)row.open=true
        const offset=row.getBoundingClientRect().top-scroller.getBoundingClientRect().top
        scroller.scrollTop+=offset-(list.current.querySelector('.pn-tools')?.offsetHeight||0)-10
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)row.animate?.([
          {outline:'2px solid var(--accent)'},{outline:'2px solid transparent'}],{duration:1400})
      }
    }
    // A close can precede the next scroll event. Flush to this instance's
    // place only. Undo may already have put another one in remember.current.
    const saveScroll=()=>{if(position.current)position.current.scroll=scroller.scrollTop}
    scroller.addEventListener('scroll',saveScroll,{passive:true})
    return ()=>{scroller.removeEventListener('scroll',saveScroll);saveScroll()}
  },[])
  W.useLayoutEffect(()=>{
    if(page!==at)move(at)
    position.current=remember.current={term,scope,page:at,single,edits,held:pin,scroll:remember.current?.scroll??0}
    const job=pending.current
    pending.current=null
    if(!job)return
    const root=list.current,scroller=root.closest('.pi-sheet-body')
    if(!scroller)return
    const controls=root.querySelector('.pn-tools')
    const top=scroller.getBoundingClientRect().top
    if(job.first){
      const delta=root.getBoundingClientRect().top-top
      if(delta<0)scroller.scrollTop+=delta
      if(job.turn?.disabled)controls?.querySelector('button[aria-label]:enabled')?.focus({preventScroll:true})
    }
    if(job.add||job.after){
      const cards=root.querySelectorAll('.stage-ch-issue')
      const row=job.add?cards[cards.length-1]:cards[Math.min(job.index,cards.length-1)]
      if(!job.add&&job.after?.isConnected)return
      const target=job.add?row?.querySelector('textarea'):row?.querySelector('input[type=checkbox]')
      const next=target||root.querySelector('.pn-removed button')||field.current||root.querySelector('.stage-ch-add')
      next?.focus({preventScroll:true})
      if(next){
        const rect=next.getBoundingClientRect(),inset=top+(controls?.offsetHeight||0)+8
        if(job.add&&row&&rect.bottom-row.getBoundingClientRect().top<top+scroller.clientHeight-inset-10)
          scroller.scrollTop+=row.getBoundingClientRect().top-inset
        else if(rect.top<inset)scroller.scrollTop+=rect.top-inset
        else if(rect.bottom>top+scroller.clientHeight-10)scroller.scrollTop+=rect.bottom-top-scroller.clientHeight+10
      }
    }
  })
  const change=(value,mode,pageNo=0,turn=null)=>{
    pending.current={first:true,turn}
    hold(null);show(null);search(value);filter(mode);move(pageNo)
  }
  const reset=()=>{change('','all');field.current?.focus({preventScroll:true})}
  const add=()=>{
    change('','all',Math.floor(items.length/size))
    pending.current={add:true}
    checklist.addAuthorItem()
    checklist.setEditingChecklist(true)
  }
  const options=[['all',t('全部意见','All notes')],['error',t('严重','Critical')],['warning',t('建议','Suggestions')],
    ['unknown',t('待核实','To verify')],['chosen',t('已勾选','Checked')],['off',t('未勾选','Unchecked')],['author',t('作者补充','Author')]]
  const turn=(index,label,symbol)=>h('button',{type:'button','aria-label':label,title:label,disabled:index<0||index>last,
    onClick:e=>change(term,scope,index,e.currentTarget)},symbol)
  const onKey=e=>{
    if(gA(e.nativeEvent)){e.stopPropagation();return}
    if(e.key==='Escape'&&filtered){e.preventDefault();e.stopPropagation();reset();return}
    if(e.target!==field.current||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    const dir=e.key==='PageUp'?-1:e.key==='PageDown'?1:0
    if(!dir)return
    e.preventDefault();e.stopPropagation()
    if(at+dir>=0&&at+dir<=last)change(term,scope,at+dir)
  }
  const word=t('搜索意见、分类或原文','Search notes, categories or quotes')
  const total=rows.length-(held?1:0)
  const totals=W.useMemo(()=>{
    const group={error:0,warning:0,unknown:0}
    for(const item of items)if(Object.hasOwn(group,item.severity))group[item.severity]++
    return group
  },[items])
  const stats=!history&&items.length>0&&h('div',{className:'pk-severity',role:'group','aria-label':t('审稿统计','Review summary')},
    options.slice(1,4).map(([id,name])=>h('button',{type:'button',key:id,'data-tone':id,
      disabled:!totals[id]&&scope!==id,'aria-pressed':scope===id,
      title:t('筛选'+name,'Filter by '+name),onClick:()=>change(term,scope===id?'all':id)},
      h('strong',null,totals[id]),h('span',null,name),
      h('i',{'aria-hidden':true,style:{width:100*totals[id]/items.length+'%'}}))))
  const viewMode=!history&&(items.length>1||single)&&h('div',{className:'pk-reading-mode'},
    h('span',null,t('共 '+items.length+' 条意见',items.length+' notes')),
    h('div',{className:'pk-switch'},[false,true].map(flag=>
      h('button',{type:'button',key:String(flag),'aria-pressed':single===flag,onClick:()=>{
        if(flag===single)return
        setSingle(flag)
        move(flag?start:Math.floor(start/10))
        show(null)
      }},flag?t('逐条','One by one'):t('列表','List')))))
  const tools=toolbar&&h('div',{className:'pn-tools',onKeyDown:onKey,role:'search','aria-label':t('筛选审稿意见','Filter review notes')},
    h('div',{className:'pn-search'},
      h('input',{className:'pi-input',type:'search',value:term,ref:field,'aria-label':word,title:word,
        placeholder:t('搜索意见或原文','Search notes'),onChange:e=>change(e.target.value,scope)}),
      h('select',{className:'pi-input',value:scope,'aria-label':t('意见范围','Note filter'),onChange:e=>change(term,e.target.value)},
        options.map(([id,label])=>h('option',{value:id,key:id},label)))),
    (filtered||last>0)&&h('div',{className:'pn-page'},
      h('span',{role:'status'},last>0?(single?String(start+1):(start+1)+'–'+(start+visible.length))+' / '+rows.length:
        t(total+' 条匹配',total+' matches')),
      filtered&&h('button',{type:'button',onClick:reset},t('清除筛选','Reset')),
      last>0&&turn(at-1,single?t('上一条','Previous note'):t('上一页','Previous page'),single?t('上一条','Prev'):'‹'),
      last>0&&turn(at+1,single?t('下一条','Next note'):t('下一页','Next page'),single?t('下一条','Next'):'›')))
  const card=(item,index)=>{
    const keep=()=>{pending.current={after:document.activeElement,index}}
    const toggle=()=>{
      const next=new Set(edits)
      if(next.has(item.id)){
        next.delete(item.id)
        if(pin===item.id){keep();hold(null)}
      }else next.add(item.id)
      edit(next)
    }
    const onEdit=patch=>{
      if(filtered){
        if('category' in patch||'severity' in patch||'description' in patch||'quote' in patch)hold(item.id)
        else keep()
      }
      update(item,patch)
    }
    const notes={owner:nav,mark,show,held:held===item.id,editing:edits.has(item.id),toggle,remove:()=>{
      keep()
      if(pin===item.id)hold(null)
      checklist.removeItem(item.id)
    }}
    return h(R$,{key:item.id,item,checklist,notes,onEdit})
  }
  return h('div',{className:'pn-notes',ref:list,'data-single':single||undefined,onKeyDown:e=>{if(gA(e.nativeEvent))e.stopPropagation()}},
    stats,viewMode,tools,
    removed?h('div',{className:'pn-removed'},
      h('span',{role:'status'},t('已移除作者意见','Author note removed')),
      h('button',{type:'button',disabled:checklist.history.blocked,onClick:e=>{
        const sheet=e.currentTarget.closest('.pi-sheet')
        if(checklist.history.move(false))sheet?.querySelector('[data-redo-note]')?.focus({preventScroll:true})
      }},t('撤销移除','Undo removal'))):
      !visible.length&&filtered&&h('p',{className:'stage-ch-sheet-note'},t('没有匹配的意见。试试其他关键词或清除筛选。','No matching notes. Try a different search or reset the filter.')),
    visible.length>0&&h('div',{className:'stage-ch-issues'},visible.map(card)),
    !history&&h(V,{variant:'text',size:'sm',className:'stage-ch-add',onClick:add},
      h(tr,{size:14,'aria-hidden':true}),t('添加我的意见','Add my note')))
}

export function addReviewNotes(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const panel='function R$({item:e,checklist:t,onEdit:n}){'
  const helpers=[pkNoteHit,pkNoteFilter,pkNoteEditor,PkNoteJump,PkReviewNotes]
  edit(panel,'const pkNoteViews=new WeakMap();\n'+helpers.join('\n')+'\n'+panel.replace('onEdit:n','onEdit:n,notes'))
  edit('if(e.docChanged||e.selectionSet)pkProofViews.get(e.view)?.(e.docChanged);',
    'if(e.docChanged||e.selectionSet){pkProofViews.get(e.view)?.(e.docChanged);pkNoteViews.get(e.view)?.()}')
  edit('[i,a]=(0,W.useState)(e.origin===`author`),o=a$(e.severity,r)',
    'i=e.origin==="author"||!!notes?.editing,o=a$(e.severity,r)')
  edit('onClick:()=>a(e=>!e),children:i?r(`收起`,`Done`):r(`编辑`,`Edit`)','onClick:notes?.toggle,children:i?r(`收起`,`Done`):r(`编辑`,`Edit`)')
  edit('onClick:()=>t.removeItem(e.id),children:r(`移除`,`Remove`)','onClick:notes?.remove,children:r(`移除`,`Remove`)')
  const actions='className:`stage-ch-issue-actions`,children:[(0,G.jsx)(`span`,{className:`stage-ch-issue-hint`,children:o.actionLabel}),'
  edit(actions,actions+'notes&&typeof e.quote==="string"&&!!e.quote.trim()&&G.jsx(PkNoteJump,{item:e,notes}),')
  const fields='l&&(0,G.jsxs)(`div`,{className:`stage-ch-issue-fields`'
  // Selectable quotations should never toggle the surrounding checkbox.
  const quote='!l&&e.quote&&(0,G.jsx)(`q`,{className:`stage-ch-issue-quote`,children:e.quote})'
  edit(quote,'c&&'+quote)
  edit(fields,'!c&&'+quote+',notes?.held&&G.jsx("span",{className:"pn-message",children:r("已不符合筛选，编辑时暂时保留。","Outside the filter. Kept here while editing.")}),'+fields)
  const report='function jie({checklist:e,subtitle:t,reportText:n,onClose:r})'
  const stats='(0,G.jsx)(FG,{label:i(`审稿统计`,`Review summary`)'
  edit(stats,'(s||c.length===0)&&'+stats)
  edit(report,report.replace('onClose:r','onClose:r,owner,remember'))
  const caption='i(`勾选的意见会用于修稿`,`Checked notes are used for the revision`)'
  edit(caption,'c.length>5?i("整份报告已勾选","Checked across report"):'+caption)
  const list='(0,G.jsx)(`div`,{className:`stage-ch-issues`,children:c.map(t=>(0,G.jsx)(R$,{item:t,checklist:e,onEdit:e=>d(t,e)},t.id))}),!s&&(0,G.jsxs)(V,{variant:`text`,size:`sm`,className:`stage-ch-add`,onClick:()=>{e.addAuthorItem(),e.setEditingChecklist(!0)},children:[(0,G.jsx)(tr,{size:14,"aria-hidden":!0}),i(`添加我的意见`,`Add my note`)]})'
  edit(list,'G.jsx(PkReviewNotes,{items:c,checklist:e,update:d,history:s,owner,remember})')
  edit('M=(0,W.useRef)(null),N=Oie(s?.report)','M=(0,W.useRef)(null),pkNotePlace=W.useRef(null),N=Oie(s?.report)')
  edit('jie,{checklist:S,reportText:s.report','jie,{checklist:S,remember:pkNotePlace,owner:{tab:t,refNode:M,draftId:x.id,blocked:!!(R||a.mergeData||proofOpen)},reportText:s.report')
  items.set(file,Buffer.from(result()))
}
