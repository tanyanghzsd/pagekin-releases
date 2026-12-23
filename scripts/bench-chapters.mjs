import { build } from 'esbuild'
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const report = []
try {
  for (const count of [1200, 5000])
    for (const version of ['../Pagekin-Next', '.']) {
      const root = path.resolve(version)
      const bundle = await build({
        stdin: {
          resolveDir: root,
          loader: 'tsx',
          contents: `
      import {createRoot} from 'react-dom/client'
      import {flushSync} from 'react-dom'
      import {useState} from 'react'
      import Spine from './src/components/stage/StageSpine'
      import Palette from './src/components/stage/StagePalette'
      const chapters = Array.from({length:${count}}, (_,i)=>({number:i+1,phase:'final',title:'风起山川 '+(i+1)}))
      const items = chapters.map(c=>({id:String(c.number),chapter:c.number,label:c.title,group:'chapter',run:()=>window.picked=c.number}))
      const stages = [{stage:'manuscript',progress:{state:'done'},total:chapters.length,finalized:chapters.length}]
      function Screen(){
        const [chapter, pick] = useState(0)
        const [mode, show] = useState(null)
        return <><Spine chapters={chapters} stages={stages} location={chapter?{kind:'stage',stage:'manuscript',chapter}:null}
          onChapter={pick} onStage={()=>pick(1)} onSettings={()=>pick(0)} onResource={()=>pick(0)} />
          <button id="jump" onClick={()=>pick(chapters.length)}>end</button>
          <button id="open" onClick={()=>show('chapters')}>search</button>
          <Palette mode={mode} items={items} container={document.body} onClose={()=>show(null)} /></>
      }
      const root = createRoot(document.querySelector('main'))
      flushSync(()=>root.render(<Screen/>))
      window.press = el=>{const start=performance.now();flushSync(()=>el.click()); document.body.getBoundingClientRect();return performance.now()-start}
    `,
        },
        bundle: true,
        write: false,
        minify: true,
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"', __APP_VERSION__: '"1.5.3"' },
      })
      const page = await browser.newPage()
      page.on('pageerror', (err) => console.error(err.message))
      await page.setContent(
        '<main class="paper-ink stage-shell" style="height:680px;display:flex;flex-direction:row"></main>',
      )
      const css = fs.readdirSync(root + '/dist/assets').find((name) => /^index-.*css$/.test(name))
      await page.addStyleTag({ path: root + '/dist/assets/' + css })
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const stats = await page.evaluate(async (count) => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const samples = {}
        async function click(key, el) {
          const t = window.press(el)
          ;(samples[key] ??= []).push(t)
          await frame()
        }
        let rows, options
        for (let i = 0; i < 8; i++) {
          await click('enter', document.querySelector('[data-stage]'))
          rows = document.querySelectorAll('.stage-chapters button').length
          await click('switch', document.querySelectorAll('.stage-chapters button')[1])
          await click('jump', document.getElementById('jump'))
          const list = document.querySelector('.stage-chapters')
          const end = list.querySelector('[aria-current]')
          if (
            end.firstChild.textContent !== String(count) ||
            end.getBoundingClientRect().bottom > list.getBoundingClientRect().bottom + 1
          )
            throw Error('end not visible')
          await click('leave', document.querySelector('.stage-spine-foot button'))
          await click('palette', document.getElementById('open'))
          options = document.querySelectorAll('[role=option]').length
          await click('choose', document.querySelector('[role=option]'))
        }
        return { rows, options, samples }
      }, count)
      const median = Object.fromEntries(
        Object.entries(stats.samples).map(([key, a]) => [
          key,
          +a
            .slice(1)
            .sort((a, b) => a - b)[3]
            .toFixed(2),
        ]),
      )
      console.log(version, count, stats.rows, stats.options, median)
      report.push({ version, count, ...stats, median })
      if (version === '.') {
        assert(stats.rows < 80 && stats.options < 80)
        await page.click('#open')
        const input = page.locator('[role=combobox]')
        await input.press('ArrowUp')
        await page.locator('[role=option][aria-selected=true]').waitFor()
        assert.equal(
          await page.locator('[role=option][aria-selected=true] .stage-palette-no').textContent(),
          String(count),
        )
        await input.press('Enter')
        assert.equal(await page.evaluate(() => window.picked), count)
        await page.click('#open')
        await input.fill('1001')
        await input.press('Enter')
        assert.equal(await page.evaluate(() => window.picked), 1001)
      }
      await page.close()
    }
  fs.writeFileSync('bench-results.json', JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
