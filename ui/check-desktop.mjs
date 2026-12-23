// A standalone offscreen Electron shell, using the renderer functions and
// styles from the given ASAR. All data and IPC are synthetic and local.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {read,source,require,checkOffscreen,extractRenderer} from './offscreen.mjs'
const app=read('dist/assets/App-DTF5x-a2.js')
const part=(a,b)=>{
  const start=app.indexOf(a),end=app.indexOf(b,start+1)
  assert(start>0&&end>start,a)
  return app.slice(start,end)
}
checkOffscreen(root=>{
  extractRenderer(root)
  fs.writeFileSync(path.join(root,'test.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; font-src \'self\'; img-src \'self\' data:"><link rel="stylesheet" href="dist/assets/index-B_2NNkXc.css"><link rel="stylesheet" href="dist/assets/App-DR5zvHwQ.css"><link rel="stylesheet" href="dist/assets/studio/design.css"><body class="paper-ink"><div id="case"></div><article class="stage-ch-page"><div id="bar"></div><div id="editor" class="stage-ch-prose"></div></article><script src="test.js"></script></body></html>')
  const bundle=[
    "import * as W from 'react'; import * as G from 'react/jsx-runtime';import {createRoot} from 'react-dom/client';import {isolateHistory as Ste} from '@codemirror/commands';import {EditorView as Ud} from '@codemirror/view'; import {Root as Ue,Portal as Pe,Overlay as Ne,Content as Re,Title as Ve,Description as We} from '@radix-ui/react-dialog'",
    part('function HT({open:e,onOpenChange:t','function pte()'),
    part('var yF=2e4,bF=3e3;function xF','function CF(e)'),
    part('function pkRoutes(writer,enabled,state)','function pkCheckPrompt(list,en)'),
    part('function LI({tone:e=','function RI({label:'),
    part('function pkBatchSummary(','var vQ=['),
    part('function poCall(session,args)','function pagekinRunning(runs, session, chapter)'),
    part('function uP(e){return e===','function hP(e,'),
    part('function pkTrackMatch(root,mark)','function PkPassage({'),
    part('function pkReadLines(source)','function Mie({sheetSlot:e,tab:t'),
    fs.readFileSync(new URL('./desktop-fixture.mjs',import.meta.url),'utf8').replace('/*FINAL_DIALOG*/null',()=>part('(0,G.jsxs)(HT,{open:O===`finalize`',',(0,G.jsx)(BB,{open:O===`discard`'))
  ].join('\n')
  require('esbuild').buildSync({stdin:{contents:bundle,resolveDir:source},outfile:path.join(root,'test.js'),bundle:true,platform:'browser',logLevel:'error',define:{'process.env.NODE_ENV':'"production"'}})
},String.raw`
  for(const [w,h,theme] of [[960,740,'light'],[482,660,'dark']]){
    win.setContentSize(w,h)
    await win.loadFile('test.html',{query:{theme}})
    const run=s=>win.webContents.executeJavaScript(s)
    const shot=async name=>{
      await sleep(150)
      const info=await run('layout()')
      log(theme,name,JSON.stringify(info))
      const img=await win.webContents.capturePage()
      fs.writeFileSync(theme+'-'+name+'.png',img.toPNG())
      if(info.over>2||info.bottom>info.height+1||info.top< -1||info.offset>2||info.width>w+2||info.risky>2)throw Error('Overflow '+name)
    }
    await sleep(120)
    await run("openTool()")
    await shot('proof')
    await run("clickText('对照已存稿')")
    await shot('saved')
    await run("testDraftDiff()")
    await run("openTool()")
    await run("locate()")
    await run("clickText('定稿')")
    await shot('finalize')
    await run("clickText('查看原文')")
    await run("locate(true)")
    await run("clickText('动态章纲')")
    await shot('plan')
    await run("clickText('逐章')")
    await run("openVersions()")
    await shot('compare')
    await run("clickText('分场')")
    await run("clickText('编辑详纲')")
    await shot('scenes')
    await run("clickText('新增场景')")
    await run("clickText('移除')")
    await run("clickText('撤销移除')")
    await run("testOutlineChanges()")
    await run("clickText('放弃修改')")
    await run("checkDiscarded()")
    await run("clickText('设置')")
    await shot('settings')
    await run("clickText('关闭')")
    await run("openBatch()")
    await shot('batch')
    await run("testBatch()")
    if(win.isVisible())throw Error('Unexpected visible window')
  }
  log('OK','Offscreen React, CodeMirror selection, dialogs, both themes')
`)
