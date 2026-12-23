import {pagekinEditor} from './finalization-main.mjs'

// Search and replace use the same non-overlapping cursor as CodeMirror.
// Never keep regex match objects (their input can be the whole manuscript).
function pkMatchStep(cursor,rows,until,query,doc){
  let n=0
  do{
    if(cursor.next().done)return true
    const hit=cursor.value
    if(query){
      if(hit.precise){
        const insert=query.getReplacement(hit)
        if(hit.to-hit.from!==insert.length||doc.sliceString(hit.from,hit.to)!==insert)
          rows.push({from:hit.from,to:hit.to,insert})
      }
    }else rows.push({from:hit.from,to:hit.to,precise:!!hit.precise})
  }while(++n<800&&(n%32||performance.now()<until))
  return false
}

function pkMatchIndex(rows,selection){
  let lo=0,hi=rows.length
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(rows[mid].from<selection.from)lo=mid+1
    else hi=mid
  }
  const hit=rows[lo]
  return hit&&hit.from===selection.from&&hit.to===selection.to?lo:-1
}

function pkMatchReuse(scan,doc,spec){
  return scan?.done&&scan.doc===doc&&['search','caseSensitive','wholeWord','regexp','literal','test']
    .every(key=>scan.spec[key]===spec[key])
}

// One choice per occurrence, even if the same sentence occurs twice.
// Only differences from the bulk choice need storage. The frozen row order
// supplies CodeMirror's change order regardless of the order of clicks.
function pkMatchChoices(rows){
  const changed=new Set()
  const empty=rows.reduce((sum,row)=>sum+Number(row.insert===''),0)
  let initial=true,removals=empty
  const checked=i=>initial!==changed.has(i)
  const count=()=>initial?rows.length-changed.size:changed.size
  return {
    checked,count,
    removals:()=>removals,
    set(i,value){
      if(!Number.isInteger(i)||i<0||i>=rows.length||checked(i)===value)return
      if(value===initial)changed.delete(i)
      else changed.add(i)
      if(rows[i].insert==='')removals+=value?1:-1
    },
    all(value){
      changed.clear()
      initial=value
      removals=value?empty:0
    },
    nextSkipped(at){
      if(count()===rows.length)return -1
      for(let step=1;step<=rows.length;step++){
        const i=(at+step)%rows.length
        if(!checked(i))return i
      }
      return -1
    },
    changes:()=>count()===rows.length?rows:rows.filter((row,i)=>checked(i))
  }
}

function pkMatchLabel(text,n=32){
  const short=text.length>n
  let at=short?n:text.length
  if(short&&/[\ud800-\udbff]/.test(text.charAt(at-1)))at--
  return text.slice(0,at).replace(/\r\n?|\n/g,'↵').replace(/\t/g,'⇥')+(short?'…':'')
}

function pkMatchCurrent(view,id,session,draft,file){
  if(!session||!z(session,Q8())||view.destroyed||!view.dom.isConnected||view.composing||
    X8.getState().palette||X8.getState().pkFind||Y3.getState().settingsOpen||vA())return false
  const state=Y.getState(),tab=state.tabs.find(t=>t.id===id)
  return state.activeTabId===id&&tab?.type==='chapter'&&tab.projectSessionLease===session.leaseId&&
    N(tab.projectKey,session.projectPath)&&!!draft&&tab.draftId===draft&&tab.filePath===file&&
    X8.getState().writeRequest?.chapterNumber!==tab.chapterNumber
}

// Use a short-lived compartment only while the author is copying results.
// A new query, a single selection, a closed panel or a document change
// restores the original editor configuration in that same transaction.
function pkMatchExit(tr){
  if(!tr.docChanged&&(!tr.selection||tr.newSelection.ranges.length>1)&&
    !tr.effects.some(e=>e.is(fO)||e.is(pO)))return tr
  return [tr,{sequential:true,selection:tr.newSelection.asSingle(),effects:pkMatchSlot.reconfigure([])}]
}

function pkMatchMany(view,rows,at){
  const main=at<0?0:at
  const selection=K.create(rows.map(r=>K.range(r.from,r.to)),main)
  if(selection.ranges.length!==rows.length)return false
  if(rows.length>1){
    view.dispatch({effects:pkMatchSlot.reconfigure([
      So.allowMultipleSelections.of(true),So.readOnly.of(true),Ud.editable.of(false),
      Ud.editorAttributes.of({class:'pl-multiple'}),So.transactionFilter.of(pkMatchExit)
    ])})
  }
  view.dispatch({selection,userEvent:'select.search.matches',effects:Ud.scrollIntoView(selection.main,{y:'center'})})
  view.focus()
  return true
}

function pkMatchRelease(view){
  if(view.state.selection.ranges.length<2)return
  view.dispatch({selection:view.state.selection.asSingle(),userEvent:'select.search'})
}

function pkMatchGo(view,row){
  const selection=K.single(row.from,row.to)
  view.dispatch({selection,userEvent:'select.search',
    effects:[LO(view,row),Ud.scrollIntoView(selection.main,{y:'center'})]})
}

function pkFindElement(tag,css,text){
  const el=document.createElement(tag)
  if(css)el.className=css
  if(text!=null)el.textContent=text
  return el
}

function pkFindButton(css,text,title,action){
  const node=pkFindElement('button',css,text)
  node.type='button'
  node.setAttribute('aria-label',title||text)
  node.title=title||text
  node.onclick=action
  return node
}

// React handles Ctrl+F before the CodeMirror panel sees the keystroke.
// A held shortcut must not dismiss a pending preview or restart a scan.
function pkFindShortcut(event,view){
  event.stopPropagation()
  const panel=view&&!view.destroyed?kp(view,EO):null
  if(view?.composing||panel?.pkComposing||gA(event.nativeEvent))return
  event.preventDefault()
  if(event.repeat||!view||view.destroyed)return
  if(!panel)AO(view)
  else if(panel.pkClose)panel.pkClose()
  else{jO(view);view.focus()}
}

function pkChapterFind(view,id){
  const panel=new NO(view),{dom,searchField,replaceField}=panel
  const t=P.getState().text,session=Q8(),create=pkFindElement,button=pkFindButton
  const {draftId,filePath}=Y.getState().tabs.find(tab=>tab.id===id)||{}
  const old=name=>dom.querySelector('button[name="'+name+'"]')
  const prev=old('prev'),next=old('next'),select=old('select'),close=old('close')
  const replace=old('replace'),all=old('replaceAll')
  const opts=[...dom.querySelectorAll('label')]
  const box=create('div','pl-box'),top=create('div','pl-line pl-main'),extra=create('div','pl-line pl-side')
  const lower=create('div','pl-line pl-replace'),options=create('div','pl-options')
  const message=create('div','pl-message'),summary=create('span','pl-summary')
  const jump=create('div','pl-jump'),number=create('input','pl-number')
  const preview=create('div','pl-preview'),context=create('div','pl-context'),foot=create('div','pl-foot')
  const caption=create('span','pl-caption')
  const nav=create('div','pl-change-nav'),choices=create('div','pl-choices'),actions=create('div','pl-confirm')
  const choice=create('label','pl-choice'),check=create('input','pl-check'),verb=create('span','pl-verb')
  check.type='checkbox'
  choice.append(check,verb,create('span','pl-short',t('此处','Here')))
  let scan=null,plan=null,job=0,dead=false,notice='',position=-1,building=null
  const composing=()=>!!panel.pkComposing||view.composing
  const live=()=>!dead&&pkMatchCurrent(view,id,session,draftId,filePath)&&!composing()&&dom.isConnected
  const current=s=>!!s&&view.state.doc===s.doc&&view.state.field(mO,false)?.query.spec===s.spec&&
    searchField.value===s.spec.search&&replaceField.value===s.spec.replace&&
    panel.caseField.checked===s.spec.caseSensitive&&panel.wordField.checked===s.spec.wholeWord&&
    panel.reField.checked===s.spec.regexp
  const usable=()=>live()&&scan?.done&&current(scan)
  const many=()=>view.state.selection.ranges.length>1
  const focus=el=>el.focus({preventScroll:true})
  const say=text=>{notice=text;message.textContent=text;message.hidden=!text}
  const show=(el,trigger,value)=>{
    el.hidden=!value
    trigger.setAttribute('aria-expanded',String(value))
  }
  const index=()=>pkMatchIndex(scan?.rows||[],view.state.selection.main)
  const count=button('pl-count','',t('跳到第几处','Jump to match'),()=>{
    if(!usable()||!scan.rows.length)return
    show(jump,count,jump.hidden)
    if(!jump.hidden){
      number.value=String(Math.max(1,index()+1))
      number.removeAttribute('aria-invalid')
      focus(number);number.select()
    }else focus(searchField)
  })
  const toggle=button('pl-tune',t('选项','Options'),null,()=>{
    show(options,toggle,options.hidden)
  })
  const expand=button('pl-expand',t('替换','Replace'),null,()=>{
    if(!replace)return
    const open=!box.hasAttribute('data-replace')
    box.toggleAttribute('data-replace',open)
    expand.setAttribute('aria-expanded',String(open))
    if(open){pkMatchRelease(view);focus(replaceField)}
    else{cancel(false);focus(searchField)}
  })
  const go=()=>{
    if(!usable())return
    const raw=number.value.normalize('NFKC').trim(),n=/^\d+$/u.test(raw)?Number(raw):pkChapterNumber(raw)
    if(!Number.isSafeInteger(n)||n<1||n>scan.rows.length){
      number.setAttribute('aria-invalid','true')
      focus(number);number.select();return
    }
    show(jump,count,false)
    pkMatchGo(view,scan.rows[n-1])
    focus(searchField)
  }
  const stopBuild=()=>{
    if(!building)return
    building.abort()
    building=null
    clearTimeout(job)
    all.removeAttribute('aria-busy')
    say('')
  }
  const startBuild=()=>{
    building=new AbortController()
    const options={capture:true,passive:true,signal:building.signal}
    for(const event of ['pointerdown','wheel','touchstart','focusin','beforeinput','compositionstart','paste','drop','cut'])
      window.addEventListener(event,stopBuild,options)
    window.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||!view.dom.contains(event.target))stopBuild()
    },options)
    window.addEventListener('blur',stopBuild,{signal:building.signal})
    document.addEventListener('visibilitychange',stopBuild,options)
    all.setAttribute('aria-busy','true')
    say(t('正在核对改动，按 Esc 取消。','Checking changes. Press Esc to cancel.'))
  }
  const cancel=back=>{
    const active=!!plan
    plan=null
    stopBuild()
    preview.hidden=true
    context.replaceChildren()
    if(active)render()
    if(back&&all)focus(all)
  }
  const back=button('pl-back',t('取消','Cancel'),null,()=>cancel(true))
  const apply=button('pl-apply',t('确认替换','Confirm replacement'),null,event=>{
    const approved=plan
    if(event.detail>1||!approved||!live()||!current(approved)||view.state.readOnly||
       !replace||!['draft','reviewed','revised'].includes(Y.getState().tabs.find(tab=>tab.id===id)?.draftStatus))return
    const changes=approved.choices.changes(),length=changes.length
    if(!length)return
    const kept=approved.rows.length-length,deleting=length===approved.choices.removals()
    const result=deleting?t('已删除 '+length+' 处','Deleted '+length+' matches'):
      t('已替换 '+length+' 处','Replaced '+length+' matches')
    const note=result+(kept?t('，跳过 '+kept+' 处',', skipped '+kept):'')
    cancel(false)
    view.dispatch({changes,userEvent:'input.replace.all',annotations:Ste.of('full')})
    focus(searchField)
    say(note+t('，回正文按 Ctrl+Z 可撤销。','. Undo in the editor with Ctrl+Z.'))
  })
  const canPick=()=>plan&&live()&&current(plan)&&!view.state.readOnly
  const bulk=button('pl-bulk','',null,event=>{
    if(event.detail>1||!canPick())return
    plan.choices.all(plan.choices.count()===0)
    paintChoices()
  })
  const skipped=button('pl-skipped','',null,()=>{
    if(!canPick())return
    const next=plan.choices.nextSkipped(position)
    if(next>=0)previewAt(next)
  })
  const mix=create('span','pl-mixed')
  const paintChoices=()=>{
    if(!plan)return
    const pick=plan.choices,n=pick.count(),removed=pick.removals(),kept=plan.rows.length-n
    const selected=pick.checked(position),deletes=plan.rows[position].insert===''
    preview.toggleAttribute('data-skip',!selected)
    check.checked=selected
    verb.textContent=deletes?t('删除此处','Delete this'):t('替换此处','Replace this')
    check.setAttribute('aria-label',verb.textContent+t('，第 '+(position+1)+' 处',', change '+(position+1)))
    choice.title=selected?t('取消勾选以保留原文','Uncheck to keep the original'):t('勾选以采用此处改动','Check to include this change')
    setAction(bulk,n?t('全不选','None'):t('全选','All'),n?t('取消勾选全部改动','Uncheck all changes'):t('勾选全部改动','Check all changes'))
    skipped.hidden=!kept
    setAction(skipped,t('已跳过 '+kept+' 处 ›',kept+' skipped ›'),t('查看下一处跳过的改动，共 '+kept+' 处','Next skipped change, '+kept+' skipped'))
    mix.hidden=!removed||removed===n
    mix.textContent=t('含删除 '+removed+' 处',removed+' deletions')
    const label=n===0?t('未选改动','None selected'):n===removed?t('确认删除 '+n+' 处','Delete '+n+' matches'):
      t('确认替换 '+n+' 处','Replace '+n+' matches')
    setAction(apply,label,label+(mix.hidden?'':t('，',', ')+mix.textContent))
    apply.disabled=!n
  }
  check.onchange=()=>{
    if(canPick())plan.choices.set(position,check.checked)
    paintChoices()
  }
  const previewAt=(i,move=true)=>{
    if(!plan||!current(plan))return
    position=(i+plan.rows.length)%plan.rows.length
    const row=plan.rows[position],doc=plan.doc
    const before=doc.sliceString(Math.max(0,row.from-12),row.from).replace(/^[\udc00-\udfff]/u,'')
    const after=doc.sliceString(row.to,Math.min(doc.length,row.to+12)).replace(/[\ud800-\udbff]$/u,'')
    const old=doc.sliceString(row.from,Math.min(row.to,row.from+36))
    context.replaceChildren(create('span','pl-kept',t('保留','Keep')),create('span','',pkMatchLabel(before)),create('del','',pkMatchLabel(old)||'∅'),
      create('span','pl-arrow','→'),create('ins','',pkMatchLabel(row.insert)||t('删除','Delete')),
      create('span','',pkMatchLabel(after)))
    caption.textContent=(position+1)+' / '+plan.rows.length
    context.scrollTop=0
    paintChoices()
    if(move)pkMatchGo(view,row)
  }
  const left=button('pl-prev','‹',t('上一个改动','Previous change'),()=>previewAt(position-1))
  const right=button('pl-next','›',t('下一个改动','Next change'),()=>previewAt(position+1))
  const render=()=>{
    if(dead||!scan)return
    const rows=scan.rows,selected=many(),done=scan.done
    const at=done?index():-1
    const n=rows.length
    const value=!done?'…':selected?t('已选 '+view.state.selection.ranges.length,view.state.selection.ranges.length+' selected'):
      !scan.spec.search?'':!scan.spec.valid?t('正则有误','Invalid regex'):at<0?t(n+' 处',n+' found'):(at+1)+' / '+n
    if(count.textContent!==value)count.textContent=value
    count.disabled=!done||!n
    count.setAttribute('aria-label',value+' '+t('跳到第几处','Jump to match'))
    number.max=String(n)
    summary.textContent='/ '+n
    box.toggleAttribute('data-many',selected)
    box.toggleAttribute('data-filter',panel.caseField.checked||panel.wordField.checked||panel.reField.checked)
    select.textContent=selected?t('取消多选','Deselect'):t('全部选中','Select all')
    select.disabled=!done||!n
    if(all)all.disabled=!!plan||!done||!n
    if(replace)replace.disabled=!!plan||!done||!n
    if(plan){
      const preview=pkMatchIndex(plan.rows,view.state.selection.main)
      if(preview>=0&&position!==preview)previewAt(preview,false)
    }
    if(selected)say(t('仅供复制 · Esc 退出查找','Copy only · Esc closes search'))
    else if(notice===t('仅供复制 · Esc 退出查找','Copy only · Esc closes search'))say('')
  }
  const begin=withChanges=>{
    clearTimeout(job)
    cancel(false)
    say('')
    const state=view.state,query=state.field(mO).query,spec=query.spec
    const target={doc:state.doc,spec,rows:[],done:!spec.valid}
    if(!withChanges&&pkMatchReuse(scan,state.doc,spec)){
      scan.spec=spec;render();return
    }
    if(!withChanges){scan=target;show(jump,count,false)}
    else startBuild()
    render()
    if(!spec.valid)return
    const cursor=spec.getCursor(state)
    const step=()=>{
      if(dead||view.state.doc!==target.doc||view.state.field(mO,false)?.query.spec!==spec)return
      try{
        if(!pkMatchStep(cursor,target.rows,performance.now()+5,withChanges?query:null,target.doc)){
          job=setTimeout(step,0);return
        }
        target.done=true
        if(withChanges){
          stopBuild()
          render()
          if(!live()||view.state.readOnly||!current(target))return
          if(!target.rows.length)return say(scan.rows.some(row=>row.precise)?
            t('替换前后相同，正文没有改动。','Replacement is identical. Nothing changed.'):
            t('没有可替换的精确匹配。','No exact matches to replace.'))
          target.choices=pkMatchChoices(target.rows)
          plan=target
          const n=plan.rows.length
          const which=pkMatchIndex(target.rows,state.selection.main)
          preview.hidden=false
          choices.hidden=n===1
          left.disabled=right.disabled=n===1
          show(jump,count,false)
          show(options,toggle,false)
          previewAt(Math.max(0,which))
          focus(back)
        }else render()
      }catch{
        cancel(false)
        say(t('无法核对这些匹配，请缩小查找范围。','Unable to check these matches. Narrow the search.'))
      }
    }
    job=setTimeout(step,withChanges?0:85)
  }
  const doSelect=()=>{
    if(many()){pkMatchRelease(view);focus(searchField);return}
    if(!usable()||!scan.rows.length)return
    cancel(false)
    if(scan.rows.length>1000)return say(t('超过 1000 处，请缩小范围后再多选。','Narrow to 1,000 matches before selecting all.'))
    if(!pkMatchMany(view,scan.rows,index()))say(t('有重叠匹配，请逐处核对。','Overlapping matches. Review individually.'))
  }
  const setAction=(el,glyph,title)=>{
    el.textContent=glyph;el.title=title;el.setAttribute('aria-label',title)
  }
  setAction(prev,'↑',t('上一处','Previous')+' · Shift+Enter')
  setAction(next,'↓',t('下一处','Next')+' · Enter')
  select.onclick=doSelect
  close.title=t('关闭查找','Close search')+' · Esc'
  const closeSearch=()=>{
    if(many())view.dispatch({selection:K.cursor(view.state.selection.main.head),userEvent:'select.search'})
    jO(view)
    view.focus()
  }
  close.onclick=closeSearch
  panel.pkClose=closeSearch
  dom.classList.add('pl-find')
  count.setAttribute('aria-live','polite')
  number.type='text';number.inputMode='numeric';number.autocomplete='off'
  number.setAttribute('aria-label',t('匹配序号','Match number'))
  number.oninput=()=>number.removeAttribute('aria-invalid')
  number.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229){e.stopPropagation();return}
    if(e.key!=='Enter'&&e.key!=='Escape')return
    e.preventDefault();e.stopPropagation()
    if(e.key==='Enter')go()
    else{show(jump,count,false);focus(searchField)}
  }
  jump.append(create('span','',t('跳到','Go to')),number,summary,button('pl-go',t('定位','Go'),null,go))
  show(jump,count,false)
  options.append(...opts)
  show(options,toggle,false)
  top.append(searchField,count,prev,next,close)
  extra.append(select,toggle)
  if(all){
    extra.append(expand)
    expand.setAttribute('aria-expanded','false')
    replaceField.placeholder=t('替换为','Replace with')
    replaceField.addEventListener('focus',()=>pkMatchRelease(view))
    all.textContent=t('全部替换…','Replace all…')
    all.title=t('先预览改动，再确认替换','Preview changes before replacing')
    all.onclick=event=>{
      if(event.detail>1||plan||!usable()||!scan.rows.length||building)return
      pkMatchRelease(view)
      if(!view.state.readOnly)begin(true)
    }
    replace.onclick=event=>{
      if(event.detail>1||plan||!live())return
      cancel(false);pkMatchRelease(view);panel.commit();wO(view)
      // Rescanning disables the button that was just clicked. Keep Escape
      // and the next deliberate Enter within the search panel.
      if(live())focus(replaceField)
    }
    lower.append(replaceField,replace,all)
  }
  message.setAttribute('role','status')
  message.hidden=true
  nav.append(left,caption,right)
  choices.append(choice,skipped,bulk)
  actions.append(back,apply)
  foot.append(nav,choices,mix,actions)
  caption.setAttribute('aria-live','polite')
  apply.setAttribute('aria-live','polite')
  foot.addEventListener('keydown',event=>{
    if(!canPick()||pkSearchTyping(panel,event)||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const destination={ArrowLeft:position-1,ArrowRight:position+1,Home:0,End:plan.rows.length-1}[event.key]
    if(!Number.isInteger(destination))return
    event.preventDefault();event.stopPropagation()
    previewAt(destination)
  })
  preview.append(context,foot);preview.hidden=true
  box.append(top,extra,options,jump)
  if(replace)box.append(lower)
  box.append(message,preview)
  dom.replaceChildren(box)
  const escape=event=>{
    if(event.key!=='Escape'||pkSearchTyping(panel,event)||view.composing)return
    if(plan||building||many()){
      event.preventDefault();event.stopImmediatePropagation()
      if(event.repeat)return
      if(plan||building){cancel(true);return}
      closeSearch()
    }
  }
  dom.addEventListener('keydown',event=>{
    if(pkSearchTyping(panel,event))return
    const action=event.key==='Enter'||event.key===' '
    if(action&&event.repeat&&(event.target===check||event.target.closest('button'))){
      event.preventDefault();event.stopImmediatePropagation()
    }else if(plan&&event.key==='Enter'&&event.target===replaceField){
      event.preventDefault();event.stopImmediatePropagation();cancel(true)
    }
  },true)
  // Reflow can push the chosen line under the sticky panel or below the
  // viewport. Follow only an explicit search selection until the user moves on.
  let following=false,frame=0
  const lifetime=new AbortController()
  const stopFollowing=()=>{following=false;cancelAnimationFrame(frame)}
  const reflow=new ResizeObserver(()=>{
    if(!following)return
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      if(!following||!usable()||index()<0||building)return
      const range=view.state.selection.main
      // A short match may wrap. Check the inside of both ends, including
      // the padding below the sticky panel and the actual scroll viewport.
      const first=view.coordsAtPos(range.from,1)
      const last=range.empty?first:view.coordsAtPos(range.to,-1)
      const bounds=(dom.closest('.cm-panels-top')||dom).getBoundingClientRect()
      const bottom=view.dom.closest('.stage-ch-scroll')?.getBoundingClientRect().bottom??innerHeight
      if(!first||!last||first.top<bounds.bottom||last.bottom>Math.min(innerHeight,bottom))
        view.dispatch({effects:Ud.scrollIntoView(range,{y:'center'})})
    })
  })
  const mount=panel.mount.bind(panel),update=panel.update.bind(panel),destroy=panel.destroy.bind(panel)
  panel.mount=()=>{
    mount()
    view.dom.addEventListener('keydown',escape,true)
    const options={signal:lifetime.signal,capture:true,passive:true}
    for(const event of ['wheel','pointerdown','touchstart','keydown','focusin'])
      window.addEventListener(event,e=>{if(!(e.target instanceof Node)||!dom.contains(e.target))stopFollowing()},options)
    window.addEventListener('blur',stopFollowing,{signal:lifetime.signal})
    reflow.observe(dom)
    const scroller=view.dom.closest('.stage-ch-scroll')
    if(scroller)reflow.observe(scroller)
    begin(false)
  }
  panel.update=event=>{
    update(event)
    if(dead||!scan)return
    const query=event.state.field(mO,false)?.query
    if(!query)return
    if(event.selectionSet)following=event.transactions.some(tr=>tr.isUserEvent('select.search')||tr.isUserEvent('input.replace'))
    if(event.docChanged||scan.spec.search!==query.spec.search)stopFollowing()
    if(scan.spec!==query.spec||scan.doc!==event.state.doc)begin(false)
    else if(event.selectionSet)render()
  }
  panel.destroy=()=>{
    dead=true;stopBuild();clearTimeout(job);plan=scan=null
    lifetime.abort();stopFollowing();reflow.disconnect()
    view.dom.removeEventListener('keydown',escape,true)
    destroy()
  }
  return panel
}

export function addChapterFind(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  // CodeMirror's bundled formatter concatenated an unmatched optional
  // capture with a suffix, inserting "undefined" into single and bulk edits.
  edit('return e.match[r]+n.slice(t)','return (e.match[r]??"")+n.slice(t)')
  const anchor='function pkSearchTyping(panel,event){'
  edit(anchor,'const pkMatchSlot=new Wa();\n'+[pkMatchStep,pkMatchIndex,pkMatchReuse,pkMatchChoices,pkMatchLabel,pkMatchCurrent,pkMatchExit,
    pkMatchMany,pkMatchRelease,pkMatchGo,pkFindElement,pkFindButton,pkFindShortcut,pkChapterFind].join('\n')+'\n'+anchor)
  edit('e.preventDefault(),e.stopPropagation();let t=D.current?.view;t&&(t.dom.querySelector(`.cm-search`)?(jO(t),t.focus()):AO(t))',
    'pkFindShortcut(e,D.current?.view)')
  edit('let e=[$D({top:!0}),Ud.lineWrapping,...m===\x60prose\x60?[vM]:[]',
    'let e=[$D({top:!0,...pkTabKey===undefined?{}:{createPanel:view=>pkChapterFind(view,pkTabKey)}}),Ud.lineWrapping,...m===\x60prose\x60?[vM]:[]')
  edit('pkTabKey!==undefined&&e.push(QT.init(st=>pkUndoField(pkTabKey,t,st)),',
    'pkTabKey!==undefined&&e.push(pkMatchSlot.of([]),QT.init(st=>pkUndoField(pkTabKey,t,st)),')
  items.set(file,Buffer.from(result()))
}
