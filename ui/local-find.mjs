import {pagekinEditor} from './finalization-main.mjs'

// CodeMirror's bundled search panel commits text on keyup/change and checks
// keyCode 13 before the IME has necessarily finished. Keep composition and
// the editor command separate, including a held confirmation key.
function pkSearchTyping(panel,event){
  return !!panel.pkComposing||!!event&&(event.isComposing||event.keyCode===229)
}

function pkFindKey(panel,event){
  const enter=event.key==='Enter'||event.keyCode===13
  if(pkSearchTyping(panel,event)){
    if(enter||event.key==='Escape'||event.keyCode===229)event.stopPropagation()
    return true
  }
  if(enter&&event.repeat&&(event.target===panel.replaceField||event.target?.matches?.('button[name=replace],button[name=replaceAll]'))){
    event.preventDefault()
    event.stopPropagation()
    return true
  }
  if(enter&&(event.target===panel.searchField||event.target===panel.replaceField))panel.commit()
  return false
}

function pkFindComposition(panel){
  const isField=node=>node===panel.searchField||node===panel.replaceField
  const commit=event=>{
    if(isField(event.target)&&!panel.view.destroyed&&panel.dom.isConnected&&!pkSearchTyping(panel,event))panel.commit()
  }
  const finish=event=>{
    if(event.target!==panel.pkComposing)return
    panel.pkComposing=null
    commit(event)
  }
  const events=new AbortController(),options={signal:events.signal}
  panel.dom.addEventListener('compositionstart',event=>{
    if(isField(event.target))panel.pkComposing=event.target
  },options)
  panel.dom.addEventListener('compositionend',finish,options)
  panel.dom.addEventListener('focusout',finish,options)
  panel.dom.addEventListener('input',commit,options)
  return ()=>{events.abort();panel.pkComposing=null}
}

export function addLocalFind(items){
  const key='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(key).toString())
  const anchor='function EO(e){return e.state.facet(QD).createPanel(e)}'
  edit(anchor,[pkSearchTyping,pkFindKey,pkFindComposition].join('\n')+'\n'+anchor)
  edit('commit(){let e=new eO({search:this.searchField.value,',
    'commit(event){if(pkSearchTyping(this,event))return;let e=new eO({search:this.searchField.value,')
  edit('keydown(e){tf(this.view,e,`search-panel`)?',
    'keydown(e){if(pkFindKey(this,e))return;tf(this.view,e,`search-panel`)?')
  edit('mount(){this.searchField.select()}get pos(){return 80}',
    'mount(){this.pkDetach=pkFindComposition(this);this.searchField.select()}destroy(){this.pkDetach?.()}get pos(){return 80}')
  items.set(key,Buffer.from(result()))
}
