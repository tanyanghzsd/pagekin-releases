import {pagekinEditor} from './finalization-main.mjs'

// Project a tab onto the fields used by the switcher. Do not duplicate
// manuscript text or keep editor instances in the list.
function pkTabChoices(tabs,active,t){
  return tabs.map(row=>({
    id:row.id,type:row.type,chapter:row.chapterNumber,draft:row.draftId,file:row.filePath,
    project:row.projectKey,lease:row.projectSessionLease,pinned:!!row.pinned,dirty:!!row.dirty,
    label:DA(row,t)||t('未命名','Untitled'),current:row.id===active
  }))
}

function pkTabFilter(rows,text,dirty){
  const term=cA(text),number=term?pkChapterNumber(term):null
  const exact=[],matches=[]
  for(const row of rows){
    if(dirty&&!row.dirty)continue
    if(number!=null&&row.chapter===number)exact.push(row)
    else if(!term||cA(row.label).includes(term))matches.push(row)
  }
  return exact.concat(matches)
}

function pkTabSame(item,row,session){
  return !!item&&!!row&&!!session&&item.id===row.id&&item.type===row.type&&
    item.draft===row.draftId&&item.chapter===row.chapterNumber&&item.file===row.filePath&&
    item.project===row.projectKey&&item.lease===row.projectSessionLease&&item.pinned===!!row.pinned&&
    (!row.projectKey||N(row.projectKey,session.projectPath))&&
    (row.projectSessionLease==null||row.projectSessionLease===session.leaseId)
}

function pkTabGroups(rows,active){
  const at=rows.findIndex(row=>row.id===active),available=rows.filter(row=>!row.pinned)
  return {
    current:available.filter(row=>row.id===active),
    others:at<0?[]:available.filter(row=>row.id!==active),
    right:at<0?[]:rows.slice(at+1).filter(row=>!row.pinned),
    all:available
  }
}

function pkTabCycle(tabs,id,backwards){
  const at=tabs.findIndex(tab=>tab.id===id)
  if(at<0||tabs.length<2)return null
  return tabs[(at+(backwards?-1:1)+tabs.length)%tabs.length]
}

// Directory reads use the same ticket. A later explicit tab choice must
// supersede an earlier chapter request, including a click on the active tab.
function pkSelectTabId(id){
  const state=Y.getState()
  if(!state.tabs.some(tab=>tab.id===id))return
  const ticket=++ex
  state.setActiveTab(id)
  return ticket
}

function pkOpenTab(session,entry){
  if(!entry||!session||!z(session,Q8()))return
  pkFlushBodies()
  const state=Y.getState(),row=state.tabs.find(x=>x.id===entry.id)
  if(!z(session,Q8())||!pkTabSame(entry,row,session))return
  const origin=document.activeElement,ticket=pkSelectTabId(row.id)
  // Reuse the editor's own place and undo restoration. Only return focus
  // if the user has not already moved to another page or control.
  pkAfterDialog(last=>{
    if(ticket!==tx()||!z(session,Q8())||vA()||X8.getState().palette||Y3.getState().settingsOpen)return
    const now=Y.getState(),current=now.tabs.find(x=>x.id===entry.id)
    if(now.activeTabId!==entry.id||!pkTabSame(entry,current,session))return
    const focus=document.activeElement
    if(focus!==origin&&focus!==document.body)return
    if(row.type==='chapter'&&row.draftId){
      const hosts=[...document.querySelectorAll('.stage-ch-page .stage-ch-prose .cm-editor')].filter(x=>x.getClientRects().length)
      const view=hosts.length===1?Ud.findFromDOM(hosts[0]):null
      if(view&&!view.destroyed&&!view.composing){view.focus();return}
      if(!last)return false
    }
    document.querySelector('.stage-tab-label[aria-selected=true]')?.focus({preventScroll:true})
  },0,8)
}

function pkTabShortcut(e){
  if(e.defaultPrevented||!e.ctrlKey||e.altKey||e.metaKey||gA(e))return false
  const picker=e.shiftKey&&fA(e,'a'),reopen=e.shiftKey&&fA(e,'t')
  if(!picker&&!reopen&&e.key!=='Tab')return false
  if(vA()||Y3.getState().settingsOpen||X8.getState().palette||X8.getState().pkFind||
    document.querySelector('.pi-menu,.pi-popover'))return false
  const button=document.querySelector('.stage-tab-menu button')
  const session=Q8(),state=Y.getState()
  const latest=reopen&&pkClosed.getState().items[0]
  if(reopen?!pkCanReopen(latest,session):!session||!button?.getClientRects().length||state.tabs.length<2)return false
  if(e.target?.closest?.('.cm-editor')&&Ud.findFromDOM(e.target)?.composing)return false
  e.preventDefault()
  e.stopPropagation()
  if(e.repeat)return true
  if(reopen){void pkReopenChapter(latest);return true}
  if(picker){button.click();return true}
  const target=pkTabCycle(state.tabs,state.activeTabId,e.shiftKey)
  if(target)pkOpenTab(session,pkTabChoices([target],state.activeTabId,P.getState().text)[0])
  return true
}

function pkTabDelete(event,tab,strip,domId,close){
  event.preventDefault()
  if(event.repeat||tab.pinned||gA(event.nativeEvent))return
  close(tab.id)
  const state=Y.getState()
  if(!strip||!state.activeTabId||state.tabs.length<2||state.tabs.some(row=>row.id===tab.id))return
  const id=domId(state.activeTabId)
  // Focus the surviving button before React removes the old one.
  strip.querySelector('#'+CSS.escape(id))?.focus({preventScroll:true})
}

function PkTabList({layer,tabs,activeTabId:active,onCloseMany}){
  const h=W.createElement,t=P(s=>s.text)
  const project=X(s=>s.currentProject),session=W.useRef(Q8()).current
  const [query,search]=W.useState(''),[only,toggle]=W.useState(false),[cursor,point]=W.useState(null)
  const closed=pkClosed(s=>s.items),[recent,setRecent]=W.useState(false)
  const history=recent&&closed.length>0
  const input=W.useRef(null),box=W.useRef(null),id=W.useId()
  const issues=W.useSyncExternalStore(pkWatchSaves,pkDraftFlags)
  const flags=W.useMemo(()=>new Map(JSON.parse(issues)),[issues])
  const all=W.useMemo(()=>pkTabChoices(tabs,active,t),[tabs,active,t])
  const groups=W.useMemo(()=>pkTabGroups(all,active),[all,active])
  const dirty=all.filter(row=>row.dirty).length
  const rows=W.useMemo(()=>pkTabFilter(history?closed:all,query,!history&&only),[all,closed,history,query,only])
  const filtered=!!query.trim()||only||history
  const index=rows.findIndex(row=>row.id===(cursor??(filtered?null:active)))
  const at=index<0?0:index,selected=rows[at],activeId=i=>id+'-row-'+i
  const focus=()=>input.current?.focus({preventScroll:true})
  const clear=()=>{point(null);search('');toggle(false);focus()}
  W.useLayoutEffect(()=>{focus()},[])
  W.useLayoutEffect(()=>{
    if(!z(session,Q8())){layer.close(false);return}
    const list=box.current
    if(!list)return
    const option=list.querySelector('[aria-selected=true]')
    if(!option)list.scrollTop=0
    else pkIndexReveal(list,option,!filtered&&cursor==null)
  },[at,selected?.id,filtered,cursor,active,session,project,layer.close,rows.length])
  const visit=row=>{
    if(!row||!z(session,Q8()))return
    layer.close(true)
    if(history)pkQueueReopen(row)
    else pkOpenTab(session,row)
  }
  const close=(name,items)=>{
    if(!items.length||!z(session,Q8()))return
    const state=Y.getState()
    if(state.activeTabId!==active||state.tabs.length!==all.length||
      !all.every((item,i)=>pkTabSame(item,state.tabs[i],session)&&item.dirty===!!state.tabs[i].dirty))return
    layer.close(true)
    if(name==='current'||name==='one')xX(items[0].id)
    else onCloseMany(items.map(item=>item.id))
  }
  const capture=e=>{
    if(gA(e.nativeEvent)){
      if(e.key==='Escape'||e.key==='Enter')e.stopPropagation()
      return
    }
    if(e.key==='Escape'&&(only||query)){e.stopPropagation();e.preventDefault();clear();return}
    if(e.ctrlKey&&e.key==='Tab'){e.preventDefault();e.stopPropagation()}
  }
  const move=e=>{
    if(gA(e.nativeEvent)||e.altKey||e.metaKey||e.shiftKey)return
    if(e.key==='Enter'&&!e.ctrlKey){
      e.preventDefault()
      if(!e.repeat)visit(selected)
      return
    }
    const edge=e.key==='Home'||e.key==='End'
    if(edge!==e.ctrlKey)return
    const next=pkIndexMove(e.key,at,rows.length,box.current.clientHeight,38)
    if(next==null)return
    e.preventDefault()
    if(next===at){
      const el=box.current.querySelector('[aria-selected=true]')
      if(el)pkIndexReveal(box.current,el)
    }else point(rows[next].id)
  }
  const item=(row,i)=>{
    const problem=flags.get(row.id)
    const badge=history?'v'+row.version:problem==='conflict'?t('待核对','Compare'):problem?t('保存失败','Save failed'):
      row.dirty?t('未保存','Unsaved'):row.pinned?t('已固定','Pinned'):null
    return h('div',{className:'pt-item',role:'option',id:activeId(i),'aria-selected':i===at,
      'aria-current':row.current?'page':undefined,'aria-posinset':i+1,'aria-setsize':rows.length,
      onMouseDown:e=>e.preventDefault(),onClick:()=>visit(row),title:row.label},
      h('span',{'aria-hidden':true},history?'↶':row.current?'✓':''),
      h('span',{className:'pt-name'},row.label),
      badge&&h('small',{'data-issue':problem},badge))
  }
  const labels={current:t('关闭当前标签','Close current tab'),others:t('关闭其他标签','Close other tabs'),
    right:t('关闭右侧标签','Close tabs to right'),all:t('关闭全部标签','Close all tabs')}
  const actions=e=>{
    const nodes=[...e.currentTarget.querySelectorAll('button:enabled')]
    const at=nodes.indexOf(e.target)
    if(gA(e.nativeEvent)||at<0)return
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.key]
    if(delta===undefined)return
    e.preventDefault()
    if(delta===-2&&at<2)focus()
    else nodes[(at+delta+nodes.length)%nodes.length]?.focus()
  }
  return h('div',{id:layer.layerId,ref:layer.layerRef,className:'pi-menu pt-panel',role:'dialog',
    'aria-label':t('标签操作','Tab actions'),onKeyDownCapture:capture},
    h('div',{className:'pt-head'},
      h('strong',null,history?t('最近关闭','Recently closed'):t('已打开','Open'),
        h('span',null,' · '+(history?closed.length:tabs.length))),
      closed.length>0&&h('button',{type:'button',className:'pt-history','aria-pressed':history,
        title:history?t('返回已打开的标签','Back to open tabs'):t('上次关闭的章节','Reopen last chapter')+' · Ctrl+Shift+T',
        onClick:()=>{setRecent(!history);clear()}},
        history?t('返回已打开','Back to open'):t('最近关闭 ','Closed ')+closed.length),
      !history&&h('button',{type:'button',className:'pt-unsaved',disabled:!dirty&&!only,'aria-pressed':only,
        title:t('只看未保存的标签','Show unsaved tabs only'),onClick:()=>{point(null);toggle(!only);focus()}},
        t('未保存 ','Unsaved '),dirty)),
    h('div',{className:'pt-search'},
      h(hr,{size:15,'aria-hidden':true}),
      h('input',{ref:input,type:'search',role:'combobox','aria-autocomplete':'list','aria-expanded':true,
        'aria-controls':id,'aria-activedescendant':selected?activeId(at):undefined,autoComplete:'off',spellCheck:false,
        'aria-label':history?t('查找最近关闭的章节','Search recently closed chapters'):t('查找已打开的标签','Search open tabs'),
        placeholder:history?t('章号或标题','Number or title'):t('章号、标题或页面名','Number, title or page'),
        value:query,onKeyDown:move,onChange:e=>{point(null);search(e.target.value)}}),
      h('span',{role:'status'},rows.length?(at+1)+' / '+rows.length:'0')),
    h('div',{className:'pt-list',ref:box,id,role:'listbox','aria-label':history?t('最近关闭的章节','Recently closed chapters'):t('已打开的页面','Open pages'),
      style:{'--pt-height':Math.max(1,Math.min(8,rows.length))*38+'px'}},
      rows.length?h(iA,{options:true,items:rows,current:at,rowHeight:38,itemKey:row=>row.id,children:item}):
        h('div',{className:'pt-empty'},t('没有匹配的标签','No matching tabs'))),
    history?h('div',{className:'pt-closed-foot'},
      h('span',null,t('重开最近一章','Reopen last'),h('kbd',null,'Ctrl+Shift+T')),
      query?h('button',{type:'button',onClick:clear},t('清除筛选','Clear filter')):
      h('button',{type:'button',title:t('清除本次打开作品后关闭的章节记录，保留所有稿件','Forget this session’s list. All saved drafts are kept.'),
        onClick:()=>{pkForgetClosed();setRecent(false);clear()}},t('清空记录','Clear list'))):
    filtered?h('div',{className:'pt-filtered'},
      h('button',{type:'button',onClick:clear},t('清除筛选','Clear filters')),
      selected&&!selected.pinned&&h('button',{type:'button',key:selected.id,onClick:()=>close('one',[selected]),title:selected.label},
        t('关闭「'+selected.label+'」','Close “'+selected.label+'”'))):
    h('div',{className:'pt-actions',role:'menu',onKeyDown:actions,'aria-label':t('关闭标签','Close tabs')},
      Object.entries(groups).map(([name,items])=>h('button',{type:'button',role:'menuitem',key:name,disabled:!items.length,
        onClick:()=>close(name,items)},labels[name],name!=='current'&&h('small',null,items.length)))))
}

function DX(props){
  const h=W.createElement,t=P(s=>s.text),layer=RA('end')
  const label=t('标签操作','Tab actions')
  return h('div',{className:'stage-tab-menu'},h('div',{className:'pi-anchor',ref:layer.anchorRef},
    h(V,{variant:'icon',ref:layer.triggerRef,'aria-label':label,'aria-haspopup':'dialog',
      'aria-expanded':layer.open,'aria-controls':layer.open?layer.layerId:undefined,
      'aria-keyshortcuts':'Control+Shift+A',title:label+' · Ctrl+Shift+A\n'+t('切换标签','Switch tabs')+' · Ctrl+Tab / Ctrl+Shift+Tab',
      onClick:layer.toggle,onKeyDown:e=>{if(e.key==='ArrowDown'&&!gA(e.nativeEvent)){e.preventDefault();layer.show()}}},
      h(ut,{size:14,'aria-hidden':true})),
    layer.open&&layer.renderLayer(h(PkTabList,{...props,layer}))))
}

export function addOpenTabs(items){
  const key='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(key).toString())
  const code=result(),start=code.indexOf('function DX({tabs:e,activeTabId:t,onSelect:n,onCloseMany:r})')
  const end=code.indexOf('function OX({tabs:',start)
  if(start<0||end<start||end-start>1400||!code.slice(start,end).includes('close-right'))throw Error('Unexpected tab menu')
  edit(code.slice(start,end),[pkTabChoices,pkTabFilter,pkTabSame,pkTabGroups,pkTabCycle,
    pkSelectTabId,pkOpenTab,pkTabShortcut,pkTabDelete,PkTabList,DX].join('\n')+'\n')
  edit('_=(0,W.useCallback)(e=>Y.getState().setActiveTab(e),[]),v=a.find(e=>e.id===o)',
    '_=pkSelectTabId,v=a.find(e=>e.id===o)')
  edit('if(r&&t.preventDefault(),gA(t))return;let i=pA(t,`k`,n)',
    'if(r&&t.preventDefault(),gA(t)||!e&&pkTabShortcut(t))return;let i=pA(t,`k`,n)')
  // One physical press can dispatch many keydowns. In particular the
  // active tab changes after the first Ctrl+W, exposing the next tab.
  edit('if(r||i||a){if(X8.getState().palette)',
    'if(r||i||a){if(t.repeat){t.preventDefault();return}if(X8.getState().palette)')
  edit('r.preventDefault(),Y3.getState().settingsOpen||$ie()',
    'r.preventDefault(),r.repeat||Y3.getState().settingsOpen||$ie()')
  edit('e.key===`s`&&(e.preventDefault(),Promise.resolve(u?.(fe()))',
    'e.key===`s`&&(e.preventDefault(),e.repeat||gA(e.nativeEvent)||Promise.resolve(u?.(fe()))')
  edit('let c=(t,a)=>{let o=t.key===`ArrowRight`?e[(a+1)%e.length]',
    'let c=(t,a)=>{if(gA(t.nativeEvent))return;let o=t.key===`ArrowRight`?e[(a+1)%e.length]')
  edit('t.key===`Delete`&&(t.preventDefault(),r(e[a].id))','t.key===`Delete`&&pkTabDelete(t,e[a],s.current,i,r)')
  edit('className:`stage-tab-label`,"aria-selected":l','className:`stage-tab-label`,title:u,"aria-selected":l')
  items.set(key,Buffer.from(result()))
}
