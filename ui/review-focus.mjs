import {pagekinEditor} from './finalization-main.mjs'

// The initial report fetch can finish after the author has started typing.
// Never redirect active input to a side panel on an asynchronous completion.
function pkNoteMayOpen(ref,place){
  if(place?.current?.folded)return false
  const node=ref.current
  const doc=node?.ownerDocument??globalThis.document
  if(!doc)return true
  const view=node&&pkLiveEditor(ref)
  if(view?.hasFocus||view?.composing)return false
  const active=doc.activeElement
  return !active?.matches('input,textarea,select,[contenteditable=true]')&&!vA()
}

export function addReportFocus(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const begin='function Mie({sheetSlot:e,tab:t,stage:n,chapterNumber:r,title:i,draft:a,facts:o,review:s,focus:c,annotation:l,switching:u,whileSwitching:d}){'
  edit(begin,begin+'\n'+pkNoteMayOpen+'\n')
  const auto='!N&&!se.current&&s&&n===`reviewed`&&(se.current=!0,X8.getState().sheet?.kind!==`run`&&X8.setState({sheet:{kind:`review`,filePath:y}}))'
  // A review sheet can still point at this chapter after a trip to another
  // tab. Gate the first portal render as well as the automatic open effect.
  // A reopened chapter returns to its saved reading position. Leave the
  // report folded even if its data arrives before the editor takes focus.
  edit('F=!!s&&!c&&ae,oe=e=>','se=W.useRef(!!pkPlaces.get(t.id)?.reopened),pkDefer=!se.current&&ae&&!!s&&!pkNoteMayOpen(M,pkNotePlace),F=!!s&&!c&&ae&&!pkDefer,oe=e=>')
  edit('oe=e=>{e?X8.setState({sheet:{kind:`review`,filePath:y}}):','oe=e=>{e?(se.current=true,X8.setState({sheet:{kind:`review`,filePath:y}})):')
  edit('},se=(0,W.useRef)(!1);(0,W.useEffect)(()=>{'+auto,
    '};(0,W.useEffect)(()=>{if(pkDefer){se.current=true;const sheet=X8.getState().sheet;if(sheet?.kind==="review"&&sheet.filePath===y)oe(false);return}'+
      auto.replace('&&X8.setState','&&pkNoteMayOpen(M,pkNotePlace)&&X8.setState'))
  const close='closeLabel:i(`关闭审稿报告`,`Close review report`),onClose:r,footer:s?'
  edit(close,close.replace('onClose:r','onClose:()=>{if(remember.current)remember.current.folded=true;r()}'))
  const action='})]}),Ge,We,(0,G.jsx)(`span`,{className:`stage-ch-hint`,children:fe??(Ne?'
  const open='!F&&!c&&s&&G.jsx(V,{variant:"text",size:"sm",className:"pn-open",onClick:()=>oe(!0),children:S.pkNoteDirty?f("审稿报告 · 未确认","Review · Unconfirmed"):f("审稿报告","Review report")})'
  edit(action,action.replace('Ge,We','Ge,'+open+',We'))
  items.set(file,Buffer.from(result()))
}
