import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const base = path.resolve(process.env.PAGEKIN_BENCH_HOME || '.runtime/long-book-5000')
const book = path.join(base, '长篇测试')
const version = process.argv[2] || '.'
const executablePath = path.resolve(version, 'release/1.5.3/win-unpacked/书童.exe')
assert(fs.existsSync(path.join(book, '.ai-novel/project.db')))

const app = await _electron.launch({
  executablePath,
  args: ['--user-data-dir=' + path.join(base, 'profile-writing'), '--disable-backgrounding-occluded-windows'],
  env: { ...process.env, AI_NOVEL_APP_DATA_HOME: path.join(base, 'data-writing') },
})

try {
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, book)
  const page = await app.firstWindow()
  page.setDefaultTimeout(30_000)
  await page.getByText('打开作品', { exact: true }).first().click()
  await page.locator('[data-stage=manuscript]').waitFor()
  await page.locator('[data-stage=manuscript]').click()
  const editor = page.locator('.cm-content[contenteditable=true]').first()
  await editor.waitFor()
  const text = '山河万里，故人归来。'.repeat(40)
  await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.id = 'writing-input-probe'
    probe.contentEditable = 'true'
    probe.style.cssText = 'position:fixed;left:-10000px;top:0'
    document.body.appendChild(probe)
    probe.focus()
  })
  const probeStarted = performance.now()
  await page.keyboard.type(text)
  const injectionBaselineMs = performance.now() - probeStarted
  await page.evaluate(() => document.querySelector('#writing-input-probe')?.remove())
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.evaluate(() => {
    window.writingLongTasks = []
    new PerformanceObserver(list => window.writingLongTasks.push(...list.getEntries().map(entry => entry.duration)))
      .observe({ type: 'longtask' })
  })
  const started = performance.now()
  await page.keyboard.type(text)
  const inputMs = performance.now() - started
  await page.waitForTimeout(500)
  const longTasks = await page.evaluate(() => window.writingLongTasks)
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(400)
  console.log(JSON.stringify({
    characters: text.length,
    inputMs,
    injectionBaselineMs,
    applicationOverheadMs: Math.max(0, inputMs - injectionBaselineMs),
    longTasks,
  }, null, 2))
} finally {
  await app.close()
}
