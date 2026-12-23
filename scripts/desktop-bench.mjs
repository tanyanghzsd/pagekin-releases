import { _electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import Database from 'better-sqlite3'
const stress = process.argv.includes('--stress')
const n = Number(process.argv[3] || 1500)
assert(Number.isInteger(n) && n > 1004 && n <= 20000)
const base = path.resolve('.runtime/long-book' + (process.argv[3] ? '-' + Number(process.argv[3]) : ''))
const version = process.argv[2] || '.'
const executablePath = path.resolve(version, 'release/1.5.3/win-unpacked/书童.exe')
fs.mkdirSync(base, { recursive: true })
const book = path.join(base, '长篇测试')
if (fs.existsSync(book)) {
  const db = new Database(path.join(book, '.ai-novel/project.db'), { fileMustExist: true })
  const count = Number(process.argv[3] || 1500)
  const size = db.prepare('select count(*) as n from blueprints').get().n
  assert(!size || size === count)
  if (!size)
    db.transaction(() => {
      db.prepare('UPDATE project_core SET total_chapters=?').run(count)
      const blueprint = db.prepare('insert into blueprints(chapter_number,title,key_events) values(?,?,?)')
      const content = db.prepare('insert into contents(body) values(?)')
      const draft = db.prepare(
        "insert into drafts_all(chapter_number,version,status,source,content_id,word_count) values(?,1,'draft','write',?,3000)",
      )
      for (let i = 1; i <= count; i++) {
        blueprint.run(i, '山川与河流 ' + i, '远行。'.repeat(100))
        draft.run(i, content.run('第' + i + '章\n' + '山河无恙，故人归来。\n'.repeat(300)).lastInsertRowid)
      }
    })()
  db.close()
}
const first = !fs.existsSync(book)
const app = await _electron.launch({
  executablePath,
  args: [
    '--user-data-dir=' + base + '/profile',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
  ],
  env: { ...process.env, AI_NOVEL_APP_DATA_HOME: base + '/data' },
  timeout: 12000,
})
try {
  await app.evaluate(
    ({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    },
    fs.existsSync(book) ? book : base,
  )
  const page = await app.firstWindow({ timeout: 8000 })
  page.setDefaultTimeout(4500)
  page.on('pageerror', (e) => console.log(e.message))

  await page.waitForTimeout(700)
  const click = (label) => page.getByText(label, { exact: true }).first().click()
  if (!fs.existsSync(book)) {
    await click('新建作品')
    await page.locator('input').first().fill('长篇测试')
    await click('选择')
    await click('创建作品')
    await page.locator('[data-stage=setup]').waitFor()
  } else {
    const start = Date.now()
    await click('打开作品')
    await page.locator('[data-stage=manuscript]').waitFor({ timeout: 30000 })
    const open = Date.now() - start
    console.log('open', open)
    await page.evaluate(() => {
      window.timings = []
      window.frames = []
      window.long = []
      new PerformanceObserver((l) => window.long.push(...l.getEntries().map((x) => [x.startTime, x.duration]))).observe(
        { type: 'longtask' },
      )
      document.addEventListener(
        'click',
        (e) => {
          const t = e.timeStamp
          const el = e.target.closest('button,[role=option]')
          const name = el?.dataset.stage || el?.dataset.resource || el?.className
          const ch = new MessageChannel()
          ch.port1.onmessage = () => {
            window.frames.push([name, +(performance.now() - t).toFixed(2), document.visibilityState])
            ch.port1.close()
            ch.port2.close()
          }
          requestAnimationFrame(() => ch.port2.postMessage(0))
          requestAnimationFrame(() =>
            requestAnimationFrame(() => window.timings.push([name, Math.round(performance.now() - t)])),
          )
        },
        true,
      )
    })
    const press = async (selector) => {
      await page.locator(selector).first().click()
      await page.waitForTimeout(210)
    }
    await press('[data-stage=manuscript]')
    await page.locator('.stage-chapters button').first().waitFor()

    await page.waitForTimeout(600)
    await page.locator('.stage-content .cm-editor').first().waitFor()
    if (stress) {
      await press('.stage-work-title')
      await page.keyboard.press('Escape')
      for (const key of ['进入沉浸写作', '退出沉浸写作']) await press('[aria-label="' + key + '"]')
      for (const item of ['plot', 'knowledge', 'rules', 'history']) await press('[data-resource=' + item + ']')
      for (const item of ['architecture', 'setup', 'blueprint', 'manuscript']) await press('[data-stage=' + item + ']')
      const list = page.locator('.stage-chapters')
      await list.evaluate((el) => {
        el.scrollTop = 30000
      })
      await page.waitForTimeout(180)
      for (const number of [1001, 1002, 1003, 1004]) {
        await press('.stage-chapters [aria-posinset="' + number + '"] button')
        await page
          .locator('.stage-chapters [aria-current] .stage-chapter-no')
          .filter({ hasText: String(number) })
          .waitFor()
      }
      await page.locator('.cm-content[contenteditable=true]').first().click()
      await page.keyboard.press('Control+Home')
      await page.keyboard.insertText('压测保存校验')
      await page.keyboard.press('Control+s')
      await page.waitForTimeout(500)
      await press('.stage-chapters [aria-posinset="1003"] button')
      await press('.stage-chapters [aria-posinset="1004"] button')
      // Hidden CodeMirror instances can retain stale lines while tabs switch;
      // assert against the active editable document instead.
      await page.locator('.cm-content[contenteditable=true]')
        .filter({ hasText: '压测保存校验' }).first().waitFor({ timeout: 15000 })
      const result = await page.evaluate(() => ({
        frames: window.frames,
        long: window.long,
        rows: document.querySelectorAll('.stage-chapters button').length,
      }))
      console.log(result)
      fs.writeFileSync('stress-' + n + '.json', JSON.stringify(result, null, 2))
    } else {
      for (let i = 0; i < 3; i++) {
        await press('.stage-search')
        await page.locator('.stage-palette-input input').fill(String(1001 + i))
        await press('.stage-palette-option')
        await page
          .locator('.stage-chapters [aria-current] .stage-chapter-no')
          .filter({ hasText: String(1001 + i) })
          .waitFor()
        await press('[data-resource=history]')
        await page.locator('.stage-hist-chapter').first().waitFor()
        await press('.stage-hist-chapter')
        await press('[data-stage=blueprint]')
        await page.locator('.stage-bp-plan-item').first().waitFor()
        await press('.stage-bp-plan-item')
        await press('[data-stage=manuscript]')
        await press('.stage-spine-foot button')
        await press('[data-stage=manuscript]')
      }
      await page.waitForTimeout(1200)
      const evidence = await page.evaluate(() => ({
        frames: window.frames,
        timings: window.timings,
        long: window.long,
        rows: document.querySelectorAll('.stage-chapters button').length,
      }))
      assert.equal(evidence.frames.length, 28)
      assert(evidence.frames.every((row) => row[2] === 'visible'))
      evidence.open = open
      console.log(evidence.frames, evidence.long.length)
      fs.writeFileSync(
        'desktop-' + (version === '.' ? 'after' : 'before') + '-' + (process.argv[3] || 1500) + '.json',
        JSON.stringify(evidence, null, 2),
      )
    }
  }
} finally {
  await app.close()
}
if (first) execFileSync(process.execPath, process.argv.slice(1), { stdio: 'inherit' })
else if (stress) {
  const dbCheck = new Database(path.join(book, '.ai-novel/project.db'), { readonly: true })
  assert(
    dbCheck
      .prepare('SELECT body FROM drafts JOIN contents ON content_id=contents.id WHERE chapter_number=1004')
      .get()
      .body.includes('压测保存校验'),
  )
  assert.equal(dbCheck.pragma('integrity_check', { simple: true }), 'ok')
  console.log('Save and integrity verified')
  dbCheck.close()
}
