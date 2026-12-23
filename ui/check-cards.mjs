import { runInNewContext } from 'node:vm'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { cards, exclusions } from './style-catalog.mjs'

function part(src, from, to) {
  const i = src.indexOf(from)
  const j = src.indexOf(to,i+from.length)
  assert(i >= 0 && j > i,from)
  return src.slice(i,j)
}

// Execute the functions shipped in this archive, including both prompt
// builders, not substitutes imported from the patch source.
export function loadStyleModules(read, components = {}) {
  const app = read('dist/assets/App-DTF5x-a2.js').toString()
  const setup = read('dist/assets/StageSetup-BOoWa-ZB.js').toString()
  const main = read('dist-electron/m03-review-cycle-CY9EqHNc.js').toString()
  const client = runInNewContext([
    part(app,'function Gx(e,t,n)','function Kx('),
    'var '+part(app,'EM=`[[Pagekin.Style/1]]','function MM(e)'),
    part(app,'function xL(e,cache)','async function SL('),
    '({read:DM,save:OM,prompt:AM,material:xL})'
  ].join('\n'))
  const desktop = runInNewContext([
    part(main,'var b = "[[Pagekin.Style/1]]','function te(e)'),
    part(main,'function w(e, t, n) {','// src/shared/chapter-goal-review.ts'),
    part(main,'function an(e) {','// src/shared/review-proof.ts'),
    '({prompt:ee,material:an})'
  ].join('\n'), {te:()=>false})
  const ui = runInNewContext([
    part(setup,'const pkExclusions=','function oe('),
    part(setup,'function J(e,t,n)','function le('),
    part(setup,'function ue({id:e,reason:t})','function Z('),
    part(setup,'function pe({mark:e})','function he({id:e'),
    '({row:me,palette:pkStyleRow,active:pkActive,select:pkSwitch,cards:pkCards})'
  ].join('\n'), {ie:client.read,R:client.save,B:value=>typeof value==='string'?value:'',f:()=>null,...components})
  return {client,desktop,ui,app,setup,main}
}

export function checkCards(read) {
  const {client,desktop,ui,app,setup,main} = loadStyleModules(read)
  assert.match(app,/import\(`\.\/StageSetup-BOoWa-ZB.js`\)/)
  assert.match(app,/OM as nn/)
  assert.match(app,/DM as tn/)
  assert.match(app,/AM\(c.writingStyle,y,l,`draft`\)/)
  assert.match(app,/withWritingStyle\(AM\(n.config.writingStyle,o,r,`refine`\)\)/)
  assert.match(app,/AM\(e.novelConfig.writingStyle,c\?\?\{\},n,`inline`\)/)
  assert.match(setup,/nn as R,.*tn as ie/)
  assert.match(setup,/if\(u\)return \(0,U.jsx\)\(pkStyleRow,/)
  assert(!setup.includes('文风样章与禁用规则'))
  assert(read('dist-electron/main.js').includes('m03-review-cycle-CY9EqHNc.js'))
  for(const js of [setup,main]) {
    const parsed=spawnSync(process.execPath,['--input-type=module','--check'],{input:js,encoding:'utf8',windowsHide:true})
    assert.equal(parsed.status,0,parsed.stderr?.slice(-400))
  }
  assert.equal(new Set(cards.map(c=>c.id)).size,8)
  assert.equal(JSON.stringify(ui.cards),JSON.stringify(cards))
  const css=read('dist/assets/studio/style-cards.css').toString()
  assert(css.includes(':has(:checked)') && css.includes('@container voice'))
  const personal='只在我的自定义卡里出现。'
  const extra='禁用某个熟语。'
  const sample={tags:'悬疑',prose:'样章节选。'}
  const old=personal+'\n[[Pagekin.Style/1]] '+JSON.stringify({avoid:extra,samples:[sample]})
  assert.equal(client.save(client.read(old)),old)
  for(const raw of ['',personal,'[[Pagekin.Style/1]] invalid']) {
    assert.equal(client.save(client.read(raw)),raw)
    assert.equal(ui.active(client.read(raw)).id,'custom')
    for(const [idx,lang] of ['zh-CN','en-US'].entries()) {
      const output = client.prompt(raw,{},lang,'draft')
      for(const pair of exclusions) assert(output.includes(pair[idx]))
    }
  }
  const scene={chapterNumber:1,title:'调查线索'}
  for(const [idx,lang] of ['zh-CN','en-US'].entries()) {
    let raw=old
    for(const card of cards) {
      const next=ui.select(client.read(raw),card.id,idx)
      raw=client.save({...next,voice:next.voice+'\n'+'note-'+card.id})
      const current = ui.active(client.read(raw))
      assert.equal(current.id,card.id)
      assert.equal(current.note,'note-'+card.id)
      for(const stage of ['draft','review','refine','inline']) {
        const output=client.prompt(raw,scene,lang,stage)
        assert.equal(output,desktop.prompt(raw,scene,lang,stage))
        for(const term of [card.voice[idx],extra,sample.prose,current.note,...exclusions.map(p=>p[idx])])
          assert.equal(output.split(term).length,2,term)
        assert(!output.includes('[[Pagekin.') && !output.includes(personal) && !output.includes(card.sample[idx]))
        assert(!client.prompt(raw,{title:'日常闲谈'},lang,stage).includes(sample.prose))
        assert.equal(output.match(/note-/g)?.length,1)
      }
      const other=idx?'zh-CN':'en-US'
      const translated=client.prompt(raw,scene,other,'draft')
      assert(translated.includes(card.voice[1-idx]))
      assert.equal(translated,desktop.prompt(raw,scene,other,'draft'))
      for(const operation of ['review-chapter','refine-from-review','refine-draft']) {
        const context={config:{writingStyle:raw},writingLanguage:lang,operation,source:{chapterNumber:1},
          authorInputs:[],blueprints:[scene],frozenGoals:{items:[]}}
        const material=client.material(context)
        assert.equal(material,desktop.material(context))
        assert.equal(material.includes(card.voice[idx]),operation!=='refine-draft')
        assert(!material.includes(personal))
      }
    }
    for(const card of cards) {
      raw=client.save(ui.select(client.read(raw),card.id,idx))
      assert.equal(ui.active(client.read(raw)).note,'note-'+card.id)
    }
    const previous=client.read(client.save(ui.select(client.read(raw),'custom',idx)))
    assert.equal(previous.voice,personal)
    assert.equal(previous.avoid,extra)
    assert.equal(previous.samples[0].prose,sample.prose)
    assert(!client.prompt(client.save(previous),scene,lang,'draft').includes('note-'))
    assert.equal(client.save(ui.select(ui.select(client.read(''),cards[0].id,idx),'custom',idx)),'')
  }
  console.log('8 presets and custom voice passed. Checked both languages, legacy data, rules, persistence, scene samples and renderer/main material parity.')
}
