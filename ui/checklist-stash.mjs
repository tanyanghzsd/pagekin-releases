import {pagekinEditor} from './finalization-main.mjs'
import {pkStashValid} from './checklist-storage.mjs'

function pkChecklistValues(items,guidance){
  const rows=[]
  for(const {id,category,severity,description,quote,decision} of items){
    if(severity!=='pass')rows.push({id,category,severity,description,quote:quote??'',decision})
  }
  return {guidance,items:rows}
}

// Rebuild from the live review. Stored edits never supply provenance,
// acceptance metadata, passing checks or finding identifiers.
function pkChecklistRebuild(base,value){
  if(!pkStashValid(value))return null
  const byId=new Map(value.items.map(row=>[row.id,row]))
  const result=[]
  for(const row of base){
    const edit=byId.get(row.id)
    if(row.severity==='pass'){
      if(edit)return null
      result.push(row)
      continue
    }
    if(!edit){
      if(row.origin==='author')continue
      return null
    }
    if(edit.decision==='waive'&&row.decision!=='waive'&&(!row.findingId||row.findingStatus==='resolved'))return null
    result.push({...row,...edit})
    byId.delete(row.id)
  }
  let index=base.length
  for(const edit of byId.values()){
    if(!/^author-\d+-\d+$/u.test(edit.id))return null
    result.push({...edit,origin:'author',reviewItemIndex:index++})
  }
  return result
}

// Different edit paths can arrive at the same saved form. Compare only
// author-editable values without serializing a second full report.
function pkChecklistEqual(items,guidance,value){
  if(guidance!==value.guidance)return false
  let i=0
  for(const item of items){
    if(item.severity==='pass')continue
    const row=value.items[i++]
    if(!row||row.id!==item.id||row.category!==item.category||row.severity!==item.severity||
      row.description!==item.description||row.quote!==(item.quote??'')||row.decision!==item.decision)return false
  }
  return i===value.items.length
}

function pkChecklistText(value,t){
  const labels={apply:t('已勾选','Checked'),ignore:t('未勾选','Unchecked'),waive:t('不修改','Waived'),
    warning:t('建议','Suggestion'),error:t('严重','Critical'),unknown:t('待核实','To verify')}
  const lines=[]
  if(value.guidance)lines.push(t('总体修稿指导','Overall guidance')+'\n'+value.guidance)
  for(const [i,row] of value.items.entries()){
    const title=[labels[row.decision],labels[row.severity],row.category]
    if(row.id.startsWith('author-'))title.push(t('作者补充','Author'))
    lines.push((i+1)+'. '+title.filter(Boolean).join(' · ')+'\n'+
      (row.description||t('（未填写）','(empty)'))+(row.quote?'\n'+t('原文　','Quote  ')+row.quote:''))
  }
  return lines.join('\n\n')||t('没有意见或指导','No notes or guidance')
}

function pkChecklistActive(key){
  if(!key||!z(key.session,Q8()))return false
  const state=Y.getState()
  return state.activeTabId===key.id&&pkNoteSame(key,state.tabs.find(row=>row.id===key.id))
}

function PkChecklistFooter({checklist:c,caption,count}){
  const h=W.createElement,t=P(x=>x.text)
  const {key,link,revision,track}=c.pkBuffer
  const token=track.token
  const review=c.confirmed?.reviewSourceId??key?.review
  const raw=c.confirmed?.content??key?.raw
  const [record,setRecord]=W.useState(null),[busy,setBusy]=W.useState('')
  const [notice,tell]=W.useState(''),[open,expand]=W.useState(false),[prompt,ask]=W.useState(null)
  const lock=W.useRef(null),preview=W.useRef(null),latest=W.useRef(c)
  const blocked=c.confirming||c.processing||c.rechecking
  const edited=c.pkNoteDirty
  const saved=!!record?.tag
  const same=saved&&record.matched&&link.current?.tag===record.tag
  const known=same&&link.current.token===token
  const synced=W.useMemo(()=>edited&&saved&&record.matched&&
    (known||pkChecklistEqual(c.items,c.authorGuidance,record.value)),[edited,saved,known,c.items,c.authorGuidance,record])
  const dirty=edited&&!synced
  const stale=saved&&!record.matched
  const version=revision.current
  const choice=prompt?.version===version&&prompt.tag===record?.tag?prompt.op:null
  const message={
    read:t('暂存读取失败。原清单保留在此处。','Could not load saved notes. The form is unchanged.'),
    write:t('未能写入作品。当前输入已保留。','Could not save to this book. Your edits are still here.'),
    size:t('清单超过 4 MB，未暂存。请缩短内容。','Notes exceed 4 MB. Shorten them to save.'),
    changed:t('底稿或报告已变化。请重新打开本章核对。','The source changed. Reopen this chapter to check.'),
    conflict:t('暂存已在别处变更。请先重新读取。','Saved notes changed elsewhere. Reload them first.'),
    edited:t('核对期间有新改动，已保留当前输入。','You edited the form. Your changes were kept.'),
    invalid:t('暂存与报告不符，只能查看和复制。','The notes do not match. You can view and copy them.'),
    copied:t('已复制暂存内容','Saved notes copied'),
    select:t('请手动复制选中的内容。','Copy the selected text manually.')
  }
  const reload=['read','conflict','changed'].includes(notice)
  const run=async op=>{
    if(lock.current||!pkChecklistActive(key)||op!=='read'&&blocked)return
    const ticket={}
    lock.current=ticket
    const current=()=>lock.current===ticket&&pkChecklistActive(key)
    const query={project:key.session.projectId,id:key.draft,chapter:key.chapter,review,raw,cycle:key.cycle}
    const writing=op==='save'||op==='remove'
    ask(null);setBusy(op);tell('')
    try{
      if(writing)Object.assign(query,{op,tag:record.tag})
      if(op==='save'){
        track.group=false
        query.value=pkChecklistValues(c.items,c.authorGuidance)
        if(!pkStashValid(query.value)){tell('write');return}
      }
      const result=await H.invokeWithProjectSession(key.session,writing?'db:checklist-write':'db:checklist-read',query,key.session.projectPath)
      if(z(key.session,Q8())&&(result?.problem==='conflict'||writing&&result&&'tag' in result&&
        !!record?.tag!==!!result.tag))void pK([{id:key.draft}],key.session).catch(()=>{})
      if(!current())return
      if(result?.problem){
        tell(['conflict','size','changed'].includes(result.problem)?result.problem:
          result.problem==='unavailable'?'changed':writing?'write':'read')
        return
      }
      if(!result||result.success===false||!(result.tag===null||typeof result.tag==='string'&&result.tag&&
         Number.isSafeInteger(result.time)&&typeof result.matched==='boolean'&&
         (op==='save'?result.matched:pkStashValid(result.value)))||
         op==='save'&&!result.tag||op==='remove'&&result.tag)throw Error('INVALID_RESPONSE')
      const next=op==='save'?{...result,value:query.value}:result
      if(op==='restore'&&record.tag!==next.tag){tell('conflict');return}
      setRecord(next)
      expand(false)
      if(op==='remove')link.current=null
      if(op==='save')link.current={tag:next.tag,token}
      if(op==='restore'&&next.matched){
        const live=latest.current
        if(version!==revision.current||live.confirming||live.processing||live.rechecking){tell('edited');return}
        if(!live.pkRestore(next.value)){
          setRecord({...next,matched:false})
          tell('invalid')
          return
        }
        link.current={tag:next.tag,token:track.token}
      }
    }catch{
      if(current())tell(writing?'write':'read')
    }finally{
      if(lock.current===ticket){lock.current=null;setBusy('')}
    }
  }
  W.useLayoutEffect(()=>{latest.current=c})
  W.useLayoutEffect(()=>{
    if(['edited','size','write','copied','select'].includes(notice))tell('')
  },[version])
  W.useLayoutEffect(()=>{
    setRecord(null);tell('');ask(null);expand(false);setBusy('')
    if(key)void run('read')
    return ()=>{lock.current=null}
  },[key?.id,key?.draft,key?.session.leaseId,review,raw,key?.cycle])
  const view=W.useMemo(()=>open&&saved?pkChecklistText(record.value,t):'',[open,record,t])
  const copy=async()=>{
    const area=preview.current
    try{await navigator.clipboard.writeText(view);if(area&&area===preview.current)tell('copied')}
    catch{if(area&&area===preview.current){area.focus();area.select();tell('select')}}
  }
  const btn=(id,label,act,disable=false)=>h('button',{type:'button','data-note':id,
    disabled:!!busy||disable,onClick:act},label)
  const intent=op=>ask({op,version,tag:record.tag})
  const status=busy==='save'?t('正在暂存…','Saving…'):synced?t('已暂存 · 未确认','Saved · Unconfirmed'):
    dirty&&saved?t('新改动未暂存 · 未确认','Unsaved edits · Unconfirmed'):
    stale?t('旧版暂存 · 仅供参考','Older notes · Read only'):
    saved?t('有未确认的暂存','Saved · Unconfirmed'):caption
  const saveLabel=saved?t('更新暂存','Update'):t('暂存清单','Save notes')
  const question=choice==='remove'?t('删除本地暂存？当前清单和已确认记录都会保留。','Delete saved notes? The form and confirmed records will stay.'):
    choice==='save'?t('用当前清单覆盖这份暂存？','Replace saved notes with this form?'):
    t('用暂存替换当前未保存的改动？','Replace unsaved edits with saved notes?')
  const controls=choice?h('div',{className:'pn-stash-confirm'},
    h('div',{role:'status'},question),h('div',{className:'pn-stash-actions'},
      btn('cancel',t('取消','Cancel'),()=>ask(null)),
      btn('accept',choice==='remove'?t('确认删除','Delete'):choice==='save'?t('覆盖暂存','Replace saved'):t('使用暂存','Use saved'),()=>run(choice),blocked))):
    h('div',{className:'pn-stash-actions'},
      saved&&btn('view',open?t('收起','Close'):t('查看暂存','View saved'),()=>{expand(!open);if(!reload)tell('')}),
      open&&saved&&btn('copy',t('复制','Copy'),copy),
      open&&saved&&!reload&&btn('remove',t('删除暂存','Delete'),()=>intent('remove'),blocked),
      reload&&btn('refresh',t('重新读取','Reload'),()=>run('read')),
      saved&&!stale&&!synced&&!reload&&btn('restore',dirty?t('使用暂存','Use saved'):t('继续核对','Resume'),
        ()=>dirty?intent('restore'):run('restore'),blocked),
      dirty&&record&&!stale&&!reload&&btn('save',saveLabel,()=>saved&&!same?intent('save'):run('save'),blocked))
  const title=saved?new Date(record.time).toLocaleString():null
  return h('div',{className:'pn-stash','data-synced':synced||undefined},
    h('div',{className:'stage-ch-sheet-foot'},
      h('span',{role:'status',title},status),h('span',{className:'stage-ch-sheet-count'},count)),
    open&&saved&&h('div',{className:'pn-stash-preview'},
      h('span',null,t('暂存于 ','Saved ')+title),
      h('textarea',{value:view,ref:preview,readOnly:true,rows:4,'aria-label':t('暂存清单内容','Saved notes'),
        onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();expand(false);ask(null)}}})),
    notice&&h('div',{className:'pn-stash-notice',role:'status'},message[notice]),
    stale&&dirty&&h('div',{className:'pn-stash-notice'},t('旧版暂存仅供查看。请先复制需要的内容，删除旧版后可暂存新清单。','Copy anything you need from the older notes, then delete them to save this form.')),
    key&&controls)
}

export function addChecklistStash(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const begin='function Hre({reportText:e,'
  const helpers=[pkStashValid,pkChecklistValues,pkChecklistRebuild,pkChecklistEqual,pkChecklistText,pkChecklistActive,PkChecklistFooter]
  edit(begin,helpers.join('\n')+'\n'+begin)
  const fields='pkNotePlace:pkBuffer.place,pkNoteDirty:'
  edit(fields,'pkBuffer,pkReset,pkRestore:value=>{'+
    'const next=pkChecklistRebuild(r$(l.issues,m?.snapshot??o,s),value);if(!next)return false;'+
    'pkEdits.restore(next,value.guidance);return true},'+fields)
  const list='G.jsx(PkReviewNotes,{items:c,checklist:e,update:d,history:s,owner,remember}'
  edit(list+')',list+',e.pkReset)')
  edit('if(remember.current?.scroll)scroller.scrollTop=remember.current.scroll',
    'if(remember.current?.scroll)scroller.scrollTop=remember.current.scroll;else if(checklist.pkReset)scroller.scrollTop=0')
  const footer='footer:s?void 0:(0,G.jsxs)(`div`,{className:`stage-ch-sheet-foot`,children:[(0,G.jsx)(`span`,{children:'
  edit(footer,'footer:s?void 0:G.jsx(PkChecklistFooter,{checklist:e,caption:')
  const count='}),(0,G.jsxs)(`span`,{className:`stage-ch-sheet-count`,children:[o$(a),` / `,c.length]})]})'
  edit(count,',count:o$(a)+" / "+c.length})')
  items.set(file,Buffer.from(result()))
}
