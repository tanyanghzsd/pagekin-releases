import fs from 'node:fs'
import path from 'node:path'
import {checkOffscreen} from './offscreen.mjs'
checkOffscreen(root=>{
  fs.copyFileSync('书童长卷版导览.html',path.join(root,'index.html'))
  fs.cpSync('预览/长卷',path.join(root,'预览/长卷'),{recursive:true})
},String.raw`
  const run=code=>win.webContents.executeJavaScript(code)
  win.setContentSize(1390,886)
  await win.loadFile('index.html')
  const read=async()=>{
    const valid=await run('document.querySelector("img").decode().then(()=>document.querySelector("img").naturalWidth>400 && document.body.scrollWidth<=innerWidth && document.querySelectorAll("nav [aria-current=page]").length===1)')
    if(!valid)throw Error('Guide image or layout')
    return await run('document.querySelector("img").getAttribute("src")')
  }
  const seen=new Set()
  for(let mode of ['day','night']){
    await run('document.getElementById("'+mode+'").click()')
    for(let p=0;p<17;p++){
      const src=await read()
      if(!src.includes(mode==='night'?'dark-':'light-'))throw Error('palette')
      seen.add(src)
      await run('document.getElementById("next").click()')
    }
  }
  if(seen.size!==34)throw Error('image count')
  await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft"}))')
  if(!(await read()).endsWith('dark-appearance.png'))throw Error('back')
  await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"d"}))')
  if(!(await read()).endsWith('light-appearance.png'))throw Error('palette shortcut')
  await run('document.querySelectorAll("nav button")[2].click()')
  if(!(await read()).endsWith('light-desk.png'))throw Error('page')
  await sleep(160)
  fs.writeFileSync('light-tour.png',(await win.webContents.capturePage()).toPNG())
  win.setContentSize(490,680)
  await sleep(200)
  await read()
  fs.writeFileSync('light-toursmall.png',(await win.webContents.capturePage()).toPNG())
  log('OK Offscreen tour: 17 pages, 34 images, keyboard, two screen sizes and navigation')
`)
