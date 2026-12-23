import {checkSeries} from './check-series.mjs'
import {addSeriesReading} from './series-upgrade.mjs'
// Rebuild from the exact shipped archive. No npm install or native rebuild.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { removeStyleReview } from './remove-style-review.mjs'
import { checkReview } from './check-review.mjs'
import { addStyleCards } from './style-cards.mjs'
import { checkCards } from './check-cards.mjs'
import { checkFinalization } from './check-finalization.mjs'
import {checkBatchPrompt} from './check-batch-prompt.mjs'
import {checkBatch} from './check-batch.mjs'
import {checkBatchPreview} from './check-batch-preview.mjs'
import {checkOutline} from './check-outline.mjs'
import {checkManuscript} from './check-manuscript.mjs'
import {checkAuthorGuard} from './check-author-guard.mjs'
import {checkQuickSearch} from './check-quick-search.mjs'
import {checkBookSearch} from './check-book-search.mjs'
import {checkReadingPlace} from './check-reading-place.mjs'
import {addReadingPlace} from './reading-place.mjs'
import {addRevisionMerge} from './revision-merge.mjs'
import {addChapterIndex} from './chapter-index.mjs'
import {addOpenTabs} from './open-tabs.mjs'
import {addReopenChapter} from './reopen-chapter.mjs'
import {addLocalFind} from './local-find.mjs'
import {addChapterFind} from './chapter-find.mjs'
import {addReviewNotes} from './review-notes.mjs'
import {addReviewBuffer} from './review-buffer.mjs'
import {addReportFocus} from './review-focus.mjs'
import {addChecklistStorage} from './checklist-storage.mjs'
import {addChecklistStash} from './checklist-stash.mjs'
import {checkRevisionMerge} from './check-revision-merge.mjs'
import {addUnsaved} from './unsaved.mjs'
import {addBookSearch} from './book-search.mjs'
import {addQuickSearch} from './quick-search.mjs'
import {addAuthorGuard} from './author-guard.mjs'
import {addProseCheck} from './manuscript-check.mjs'
import {addOutline} from './outline.mjs'
import {addBatchReview} from './batch-review.mjs'
import { addFinalizationSpeed } from './finalization-speed.mjs'
import { addCloseReading } from './close-reading.mjs'
import {addStudio} from './studio.mjs'
import { checkCloseReading } from './check-close-reading.mjs'

const ui = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(ui)
const release = path.join(root, 'win-unpacked', 'resources', 'app.asar')
const backup = path.join(root, 'backup', 'app-1.5.3.asar')
const state = path.join(root, 'backup', 'installed.sha256')
const original = '0b4aed71391129bbbd9c5a9e980358367f542046b864b23b3716f014fa645ab0'
const action = process.argv[2]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const entry = 'dist/index.html'
const prefix = 'dist/assets/studio/'
const link = '    <link rel="stylesheet" href="./assets/studio/design.css">\n'

function entries(node, base = '', result = new Map()) {
  for (const [name, item] of Object.entries(node.files)) {
    if (item.files) entries(item, base + name + '/', result)
    else result.set(base + name, item)
  }
  return result
}

function open(buffer) {
  assert.equal(buffer.readUInt32LE(0), 4)
  const start = buffer.readUInt32LE(4) + 8
  assert.equal(buffer.readUInt32LE(8) + 12, start)
  const header = JSON.parse(buffer.toString('utf8', 16, 16 + buffer.readUInt32LE(12)))
  const files = entries(header)
  const read = name => {
    const item = files.get(name)
    const i = start + Number(item.offset)
    assert(i >= start && i + item.size <= buffer.length, name)
    return buffer.subarray(i, i + item.size)
  }
  return { header, files, read }
}

function encode(header) {
  const json = Buffer.from(JSON.stringify(header))
  const bytes = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4)
  for (const [i, value] of [4, bytes.length - 8, bytes.length - 12, json.length].entries())
    bytes.writeUInt32LE(value, i * 4)
  json.copy(bytes, 16)
  return bytes
}

function assets(base) {
  const html = base.read(entry).toString('utf8')
  assert.equal(html.split('  </head>').length, 2)
  const items = new Map([[entry, Buffer.from(html.replace('  </head>',link + '  </head>'))]])
  for (const [name, bytes] of removeStyleReview(base.read)) items.set(name, bytes)
  addStyleCards(items, base.read)
  addCloseReading(items)
  addFinalizationSpeed(items,base.read)
  addBatchReview(items,base.read)
  addOutline(items,base.read)
  addProseCheck(items)
  addReviewNotes(items)
  addAuthorGuard(items)
  addQuickSearch(items)
  addBookSearch(items)
  addUnsaved(items)
  addReadingPlace(items)
  addRevisionMerge(items)
  addChapterIndex(items)
  addOpenTabs(items)
  addReopenChapter(items)
  addLocalFind(items)
  addChapterFind(items)
  addReportFocus(items)
  addReviewBuffer(items)
  addChecklistStorage(items)
  addChecklistStash(items)
  addStudio(items)
  addSeriesReading(items)
  for (const name of fs.readdirSync(ui).sort()) {
    if (/^[A-Za-z0-9_-]+\.(css|svg|webp)$/.test(name))
      items.set(prefix + name, fs.readFileSync(path.join(ui, name)))
  }
  for (const [name, bytes] of items) {
    if (!name.endsWith('.css')) continue
    for (const ref of bytes.toString().matchAll(/(?:url\(|@import )"([^"]+)"/g))
      assert(items.has(prefix + ref[1].replace(/^\.\//,'')), name + ' references ' + ref[1])
  }
  return items
}

function build(base, changes) {
  const header = structuredClone(base.header)
  const originalFiles = entries(header)
  const folder = header.files.dist.files.assets.files
  assert(!folder.studio)
  folder.studio = {files:{}}
  let cursor = 0
  const data = []
  // Keep the original order, native-module unpacking flags and file metadata.
  for (const [name, item] of originalFiles) {
    if (item.offset === undefined || name === entry) continue
    item.offset = String(cursor)
    const bytes = changes.get(name) ?? base.read(name)
    if (changes.has(name)) {
      assert(bytes.length > 0 && bytes.length <= item.integrity.blockSize)
      assert.equal(item.integrity.blocks.length, 1)
      item.size = bytes.length
      item.integrity.hash = hash(bytes)
      item.integrity.blocks = [item.integrity.hash]
    }
    data.push(bytes)
    cursor += item.size
  }
  for (const [name, bytes] of changes) {
    if (name !== entry && originalFiles.has(name)) continue
    assert(name === entry || name.startsWith(prefix))
    const digest = hash(bytes)
    assert(bytes.length > 0 && bytes.length <= 4194304)
    const metadata = {
      size: bytes.length, offset:String(cursor),
      integrity:{algorithm:'SHA256',hash:digest,blockSize:4194304,blocks:[digest]},
    }
    if (name === entry) header.files.dist.files['index.html'] = metadata
    else folder.studio.files[path.basename(name)] = metadata
    data.push(bytes)
    cursor += bytes.length
  }
  return Buffer.concat([encode(header),...data])
}

async function verify(base, candidate, changes) {
  const a = open(candidate)
  const added = [...changes.keys()].filter(name => !base.files.has(name)).length
  assert.equal(a.files.size,base.files.size + added)
  let scriptCount = 0
  for (const [name, item] of base.files) {
    if (changes.has(name)) continue
    const actual = a.files.get(name)
    assert.deepEqual(item.offset === undefined ? actual : {...actual,offset:item.offset},item,name)
    if (item.offset !== undefined) assert(a.read(name).equals(base.read(name)),name)
    if (/\.[cm]?js$/.test(name)) scriptCount++
  }
  for (const [name, bytes] of changes) {
    assert(a.read(name).equals(bytes),name)
    const digest = hash(bytes)
    assert.deepEqual(a.files.get(name).integrity,
      {algorithm:'SHA256',hash:digest,blockSize:4194304,blocks:[digest]},name)
  }
  assert.equal(a.read(entry).toString().replace(link,''),base.read(entry).toString())
  checkReview(a.read,a.files)
  checkCards(a.read)
  checkSeries(a.read)
  await checkCloseReading(a.read)
  await checkFinalization(a.read)
  await checkBatch(a.read)
  await checkBatchPreview(a.read)
  await checkBatchPrompt(a.read)
  await checkOutline(a.read)
  await checkManuscript(a.read)
  await checkAuthorGuard(a.read)
  await checkQuickSearch(a.read)
  await checkBookSearch(a.read)
  checkReadingPlace(a.read)
  checkRevisionMerge(a.read)
  console.log(JSON.stringify({preserved:a.files.size-changes.size,scriptCount,
    changedScripts:[...changes.keys()].filter(name => name.endsWith('.js')),
    assets:added,sha256:hash(candidate)}))
}

function replaceWith(buffer) {
  const temp = release + '.studio.tmp'
  fs.writeFileSync(temp,buffer,{flag:'wx'})
  try {
    assert.equal(hash(fs.readFileSync(temp)),hash(buffer))
    assert.equal(hash(fs.readFileSync(release)),currentHash,'Application changed during packaging')
    fs.renameSync(temp,release)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

assert(['install','verify','restore','stage'].includes(action),'node ui/package.mjs install | verify | restore | stage')
const current = fs.readFileSync(release)
const currentHash = hash(current)
if (action === 'install' && !fs.existsSync(backup)) {
  assert.equal(currentHash,original,'Unexpected build, archive left untouched')
  fs.mkdirSync(path.dirname(backup),{recursive:true})
  fs.writeFileSync(backup,current,{flag:'wx'})
}
const bytes = fs.readFileSync(backup)
assert.equal(hash(bytes),original,'Unexpected backup')
const base = open(bytes)
const known = fs.existsSync(state) ? fs.readFileSync(state,'utf8').trim() : ''
if (action === 'verify') await verify(base,current,assets(base))
else {
  assert([original,known].includes(currentHash),'Archive has unrelated changes, refusing to overwrite it')
  if (action === 'restore') {
    if (currentHash !== original) replaceWith(bytes)
    assert.equal(hash(fs.readFileSync(release)),original)
    console.log('Restored '+original)
  } else {
    const changes = assets(base)
    const candidate = build(base,changes)
    await verify(base,candidate,changes)
    if (action==='stage') {
      fs.mkdirSync(path.join(root,'.work'),{recursive:true})
      fs.writeFileSync(path.join(root,'.work','finalization.asar'),candidate)
      process.exit(0)
    }
    if (currentHash !== hash(candidate)) replaceWith(candidate)
    assert.equal(hash(fs.readFileSync(release)),hash(candidate))
    fs.writeFileSync(state,hash(candidate)+'\n')
  }
}
