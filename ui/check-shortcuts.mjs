// Dispatch the packaged capture, editor and bubble handlers in browser order.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {read} from './offscreen.mjs'

const app=read('dist/assets/App-DTF5x-a2.js')
const slice=(a,b)=>{
  const i=app.indexOf(a),j=app.indexOf(b,i+a.length)
  assert(i>0&&j>i,a)
  return app.slice(i,j)
}
const events=slice('function fA(e,t){','var _A=')
const shortcuts=slice('function eae({library:e,','var J$=')
const body=slice('onKeyDown:e=>{(e.metaKey||e.ctrlKey)&&e.key===`s`',',children:[')
const simulate=({mac=false,library=false,settings=false,dialog=false}={})=>{
  let capture,bubble
  const state={palette:null},effects=[]
  const scope={
    W:{useEffect:fn=>fn()},window:{addEventListener:(name,fn,top)=>{
      assert.equal(name,'keydown')
      if(top)capture=fn
      else bubble=fn
    }},
    X8:{getState:()=>state,setState:patch=>{Object.assign(state,patch);effects.push(patch.palette??'dismiss')}},
    Y3:{getState:()=>({settingsOpen:settings,closeSettings:()=>{settings=false;effects.push('settings')}})},
    Y:{getState:()=>({activeTabId:17-effects.length})},vA:()=>dialog,pkTabShortcut:()=>false,
    Wb:fn=>fn(),xX:id=>effects.push(id),$ie:()=>effects.push('save'),u:value=>effects.push(value),fe:()=>'draft',
    library,mac
  }
  const editor=vm.runInNewContext(events+shortcuts+';eae({library,mac,focus:false});({'+body+'}).onKeyDown',scope)
  function press(key,{inBody=false,...extra}={}){
    const e={key,code:'Key'+key.toUpperCase(),ctrlKey:!mac,metaKey:mac,preventDefault(){this.defaultPrevented=true},...extra}
    e.nativeEvent=e
    capture(e)
    if(inBody)editor(e)
    bubble(e)
    return !!e.defaultPrevented
  }
  const hold=(key,extra={})=>{
    const first=press(key,extra)
    for(let i=0;i<13;i++)press(key,{...extra,repeat:true})
    return first
  }
  return {press,hold,effects}
}
for(const mac of [true,false]){
  const run=simulate({mac})
  const {hold,press,effects}=run
  assert(hold('w'))
  assert.deepEqual(effects,[17])
  assert(hold('w'))
  assert.deepEqual(effects,[17,16])
  assert(hold('k'))
  assert.deepEqual(effects,[17,16,'commands'])
  hold('w')
  assert(hold('k'))
  assert(hold('p'))
  assert.deepEqual(effects,[17,16,'commands','dismiss','chapters'])
  for(const inBody of [true,false]){
    const save=simulate({mac})
    for(const mode of [{repeat:true},{isComposing:true},{keyCode:229}])save.press('s',{...mode,inBody})
    assert.deepEqual(save.effects,[])
    assert(save.hold('s',{inBody}))
    assert.deepEqual(save.effects,[inBody?'draft':'save'])
  }
  const fresh=simulate({mac})
  for(const key of ['w','p','k']){
    for(const mode of [{altKey:true},{shiftKey:true},{ctrlKey:true,metaKey:true},{isComposing:true},{keyCode:229},{repeat:true}]){
      fresh.press(key,mode)
    }
  }
  assert.deepEqual(fresh.effects,[])
  const setup=simulate({settings:true,mac})
  setup.hold('w')
  assert.deepEqual(setup.effects,['settings'])
  const blocked=simulate({dialog:true,mac})
  for(const key of ['w','p','k','s'])blocked.hold(key)
  assert.deepEqual(blocked.effects,[])
  const shelf=simulate({library:true,mac})
  for(const key of ['w','p','s'])shelf.hold(key)
  assert.deepEqual(shelf.effects,[])
  assert(press('w',{isComposing:true}))
}
console.log('Shortcut holds OK: 14 keydowns, single close, second press, settings, palettes, draft and page save, IME, dialog and library')
