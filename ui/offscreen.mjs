import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {compileFunction} from 'node:vm'

// A parse error in the generated main script would precede all of our
// Electron error and visibility handlers. Compile both CommonJS entry
// points here first. This only checks syntax and executes neither file.
export function checkHiddenScript(source,name){
  compileFunction(source,['exports','require','module','__filename','__dirname'],{filename:name})
}

export const source=process.env.PAGEKIN_NODE_ROOT||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
export const require=createRequire(path.resolve(source,'package.json'))
const archive=fs.readFileSync(process.argv[2]||'.work/finalization.asar')
const tree=JSON.parse(archive.toString('utf8',16,16+archive.readUInt32LE(12)))
function binary(name){
  let e=tree
  for(const k of name.split('/'))e=e.files[k]
  const offset=8+archive.readUInt32LE(4)+Number(e.offset)
  assert(!e.link&&!e.unpacked&&Number.isSafeInteger(offset)&&e.size>=0&&offset+e.size<=archive.length)
  return archive.subarray(offset,offset+e.size)
}

export const read=name=>binary(name).toString('utf8')
export function extractRenderer(root){
  let count=0
  function walk(folder,entry){
    assert(entry.files&&!entry.link)
    fs.mkdirSync(path.join(root,folder))
    for(const [name,child] of Object.entries(entry.files)){
      assert(/^[a-zA-Z0-9_,.-]+$/.test(name)&&!name.endsWith('.')&&!/^(?:con|prn|aux|nul|(?:com|lpt)[0-9])(?:\.|$)/i.test(name),name)
      const file=folder+'/'+name
      if(child.files)walk(file,child)
      else{
        fs.writeFileSync(path.join(root,file),binary(file),{flag:'wx'})
        count++
      }
    }
  }
  walk('dist',tree.files.dist)
  assert(count>100)
}
export function checkOffscreen(prepare,steps,{preload=false}={}){
const parent=fs.realpathSync('.work')
const root=fs.mkdtempSync(path.join(parent,'window-check-'))
const images=path.join(parent,'iterative-shots')
fs.mkdirSync(images,{recursive:true})
const script=path.join(root,'test.cjs')
const shell=String.raw`const {app,BrowserWindow,session,dialog}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const log=(...values)=>fs.appendFileSync('result.log',values.join(' ')+'\n')
function fail(e){log('FAIL',e.stack||e);app.exit(1)}
process.on('uncaughtException',fail)
process.on('unhandledRejection',fail)
dialog.showErrorBox=(title,body)=>fail(new Error(title+' '+body))
// Catch even a brief show/hide during an otherwise successful run.
let windowsCreated=0
app.on('browser-window-created',(_,window)=>{
  const unexpected=()=>{
    if(!window.isDestroyed())window.hide()
    fail(new Error('Unexpected visible or additional test window'))
  }
  window.on('show',unexpected)
  if(++windowsCreated!==1||window.isVisible())unexpected()
})
app.setPath('userData',path.resolve('state'))
app.setPath('sessionData',path.resolve('state'))
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
app.whenReady().then(async()=>{
  const base=require('node:url').pathToFileURL(process.cwd()+path.sep).href
  session.defaultSession.webRequest.onBeforeRequest((info,done)=>done({cancel:!info.url.startsWith(base)&&!info.url.startsWith('data:')&&info.url!=='about:blank'}))
  session.defaultSession.setPermissionRequestHandler((wc,p,done)=>done(false))
  const win=new BrowserWindow({show:false,skipTaskbar:true,frame:false,webPreferences:{offscreen:true,backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,sandbox:true,disableDialogs:true,preload:${preload?"path.resolve('mock.cjs')":"undefined"}}})
  win.webContents.setWindowOpenHandler(()=>{log('Error unexpected external window');return {action:'deny'}})
  win.webContents.on('will-navigate',(event)=>{event.preventDefault();log('Error unexpected navigation')})
  win.webContents.on('did-fail-load',(event,code,desc)=>log('Error load',code,desc))
  win.webContents.on('console-message',d=>{if(d.level==='error')log('Error',d.message.slice(0,320))})
  win.webContents.on('render-process-gone',(e,d)=>fail(new Error(d.reason)))
  const theme=${JSON.stringify(process.argv.includes('--dark')?'dark':'light')}
  require('electron').nativeTheme.themeSource=theme
  ${steps}
  if(windowsCreated!==1||win.isVisible()||BrowserWindow.getAllWindows().length!==1)throw Error('Unexpected window')
  win.destroy()
  log('Verified hidden renderer closed')
  app.quit()
}).catch(fail)
`
try{
  checkHiddenScript(shell,'test.cjs')
  fs.mkdirSync(path.join(root,'state'))
  fs.writeFileSync(script,shell)
  prepare(root)
  if(preload)checkHiddenScript(fs.readFileSync(path.join(root,'mock.cjs'),'utf8'),'mock.cjs')
  const run=spawnSync(require('electron'),['--noerrdialogs','--user-data-dir='+path.join(root,'state'),script],{cwd:root,windowsHide:true,env:{...process.env,ELECTRON_DISABLE_SECURITY_WARNINGS:'true'},encoding:'utf8',timeout:45000})
  const log=path.join(root,'result.log')
  const result=fs.existsSync(log)?fs.readFileSync(log,'utf8'):''
  console.log(result)
  for(const name of fs.readdirSync(root))if(/^(light|dark)-[a-z]+\.png$/.test(name))fs.copyFileSync(path.join(root,name),path.join(images,name))
  if(run.error)throw run.error
  assert.equal(run.status,0,'Electron exit '+run.status+' '+(run.signal||'')+' '+(run.stderr?.slice(-480)||''))
  assert.match(result,/OK Offscreen/)
  assert.match(result,/Verified hidden renderer closed/)
  assert.doesNotMatch(result,/^Error /m)
}finally{
  const checked=fs.realpathSync(root)
  if(path.dirname(checked)===parent&&/^window-check-[\w-]+$/.test(path.basename(checked)))fs.rmSync(checked,{recursive:true,force:true,maxRetries:7,retryDelay:200})
}
}
