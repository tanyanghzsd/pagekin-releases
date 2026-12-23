import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cards, exclusions } from './style-catalog.mjs'

// Keep the active voice as plain text for existing readers. Only inactive
// notes live in extra fields of the already versioned, portable guide record.
// These functions are embedded in the 1.5.3 modules by the packager below.
function pkGuideFields(data) {
  const card = pkIds.includes(data.card) ? data.card : 'custom'
  const variants = Object.fromEntries(pkIds.filter(key => key !== card &&
    typeof data.variants?.[key] === 'string' && data.variants[key] !== ''
  ).map(key => [key, data.variants[key]]))
  return {card, variants}
}

function OM(guide) {
  const {voice, avoid, samples} = guide
  const {card, variants} = pkGuideFields(guide)
  const data = {avoid, samples}
  if (card !== 'custom') data.card = card
  if (Object.keys(variants).length) data.variants = variants
  if (!avoid && !samples.length && !data.card && !data.variants) return voice
  return [voice, EM + JSON.stringify(data)].filter(Boolean).join('\n')
}

// This exact code also runs in the main process when checking the frozen
// review material. Keep built-in rules out of the project's editable text.
function pkForWriting(guide, language) {
  const lang = language === 'en-US' ? 1 : 0
  const rules = pkExclusions.map(pair => pair[lang])
  const extra = guide.avoid.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const avoid = [...new Set([...rules, ...extra])].join('\n')
  const pair = Object.hasOwn(pkDirections, guide.card) ? pkDirections[guide.card] : null
  const other = pair?.[1 - lang]
  const voice = other && (guide.voice === other || guide.voice.startsWith(other + '\n'))
    ? pair[lang] + guide.voice.slice(other.length) : guide.voice
  return {...guide, voice, avoid}
}

function pkActive(guide) {
  const preset = pkCards.find(item => item.id === guide.card)
  const base = preset?.voice.find(text => guide.voice === text || guide.voice.startsWith(text + '\n'))
  if (!base) return {id: 'custom', note: guide.voice}
  return {id: preset.id, note: guide.voice.slice(base.length).replace(/^\n/, ''), preset}
}

function pkSwitch(guide, id, language) {
  const current = pkActive(guide)
  if (current.id === id) return guide
  const variants = {...guide.variants}
  if (current.note) variants[current.id] = current.note
  else delete variants[current.id]
  const note = variants[id] ?? ''
  delete variants[id]
  const base = pkCards.find(row => row.id === id)?.voice[language]
  return {...guide, card: id, variants, voice: [base, note].filter(Boolean).join('\n')}
}

// StageSetup's U is its React JSX runtime. Reuse the original sheet's field
// update, AI actions, chapter picker and project session guard.
function pkStyleRow({guide, form, config, control, title, mark, disabledReason, text}) {
  const {jsx: h, jsxs: group} = U
  const lang = config.writingLanguage === 'en-US' ? 1 : 0
  const active = pkActive(guide)
  const custom = {
    id: 'custom', color: '#6f8188',
    path: 'M4 6h7M17 6h3M4 12h2M12 12h8M4 18h9M19 18h1 M16 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M11.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
    name: ['自定义', 'Custom'],
    sample: ['沿用自己的文风，或在下方写下要求。', 'Keep your own voice or write directions below.']
  }
  const change = next => form.update('writingStyle', R(next))
  const icon = (path, size = 18) => h('svg', {
    viewBox:'0 0 24 24', width:size, height:size, fill:'none', stroke:'currentColor',
    strokeWidth:1.75, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true,
    children:h('path',{d:path})
  })
  const choice = item => {
    const checked = item.id === active.id
    const name = text(...item.name)
    return group('label', {
      className:'pk-voice-card', style:{'--tone':item.color}, 'data-choice':item.id,
      children:[
        h('input',{type:'radio', name:control, value:item.id, checked, 'aria-label':name,
          'aria-describedby':control+'-'+item.id, onChange:() => change(pkSwitch(guide,item.id,lang))}),
        group('span',{className:'pk-voice-label',children:[
          h('span',{className:'pk-voice-symbol',children:icon(item.path)}),
          h('span',{children:name}),
          h('span',{className:'pk-voice-check','aria-hidden':true,children:checked ? icon('M5 12.5 10 17 19 7',15) : null})
        ]}),
        h('span',{className:'pk-voice-example',id:control+'-'+item.id,children:text(...item.sample)})
      ]
    },item.id)
  }
  const base = active.preset?.voice[lang]
  const noteLabel = base ? text('本书微调','Fine-tune for this book') : text('自定义文风','Custom voice')
  const applyNote = event => change({...guide, card:active.id, voice:[base,event.target.value].filter(Boolean).join('\n')})
  return group('div', {className:'stage-setup-row pk-style', children:[
    group('div', {className:'pk-voice-head',children:[
      h('span',{id:control+'-title',className:'stage-setup-row-name',children:title}),
      h('span',{className:'pk-voice-current',role:'status',children:
        text('当前使用','In use')+' · '+text(...(active.preset ?? custom).name)}),
      mark && mark !== 'empty' && h(pe,{mark}),
      h('span',{className:'pk-voice-scope',children:text('仅应用于本书','This book only')})
    ]}),
    h('div',{className:'pk-voice-grid',role:'radiogroup','aria-labelledby':control+'-title',
      children:[...pkCards,custom].map(choice)}),
    group('div',{className:'pk-voice-editor',children:[
      base && h('p',{className:'pk-voice-guidance',children:base}),
      group('div',{className:'pk-voice-note',children:[
        h('label',{htmlFor:control,children:noteLabel}),
        h(de,{field:'writingStyle',label:title,form,disabledReason})
      ]}),
      h('textarea',{id:control,rows:base ? 1 : 2,value:active.note,onChange:applyNote,
        placeholder:base ? text('选填。切换回来时会保留这张卡的补充要求。','Optional. Notes are remembered for each style.')
          : text('写下句式、用词、节奏或叙述距离。留空时沿用原稿风格。','Describe rhythm, diction or narrative distance. Leave blank to follow the manuscript.')}),
      h(fe,{field:'writingStyle',label:title,form})
    ]}),
    group('details',{className:'pk-voice-rules',children:[
      group('summary',{children:[
        h('span',{children:text('内置禁用规则','Built-in exclusions')}),
        h('span',{className:'pk-rule-count',children:pkExclusions.length}),
        h('span',{className:'pk-rule-auto',children:text('所有文风自动应用','Active for every style')})
      ]}),
      h('ol',{children:pkExclusions.map((pair,index) => h('li',{children:text(...pair)},index))}),
      h('label',{htmlFor:control+'-extra',children:text('本书补充规则','Additional exclusions for this book')}),
      h('textarea',{id:control+'-extra',rows:2, value:guide.avoid, onChange:event=>change({...guide,avoid:event.target.value}),
        placeholder:text('可选，每行写一条。','Optional, one per line.')})
    ]}),
    h(W,{guide,change})
  ]})
}

function once(input, old, value) {
  const pos = input.indexOf(old)
  assert(pos !== -1 && input.lastIndexOf(old) === pos, 'Unexpected 1.5.3 source: '+old)
  return input.slice(0,pos) + value + input.slice(pos+old.length)
}

function range(input, from, to, value) {
  const start = input.indexOf(from)
  const end = input.indexOf(to,start)
  assert(start >= 0 && end > start && input.lastIndexOf(from) === start,from)
  return once(input,input.slice(start,end),value)
}

export function addStyleCards(items,read) {
  const app='dist/assets/App-DTF5x-a2.js'
  const setup='dist/assets/StageSetup-BOoWa-ZB.js'
  const main='dist-electron/m03-review-cycle-CY9EqHNc.js'
  const checked=(key,expected)=>{
    const bytes=read(key)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected)
    return bytes.toString()
  }
  let a=items.get(app).toString().trimEnd()
  let s=checked(setup,'da6e5d5414d29b4d37b231e5de45cc3a0509ee151b4e46926469b9802c9af56c')
  let m=checked(main,'f92946ccd9f3c71eb044d1572c6e9f183fa7beaa6d161b4508efcea6269b124a')
  const rules='const pkExclusions='+JSON.stringify(exclusions)+';\n'
  const directions=Object.fromEntries(cards.map(card=>[card.id,card.voice]))
  const writing=rules+'const pkDirections='+JSON.stringify(directions)+';\n'+pkForWriting+'\n'
  const state='const pkIds='+JSON.stringify([...cards.map(card=>card.id),'custom'])+';\n'+pkGuideFields+'\n'
  a=once(a,';function DM(e=``){',';\n'+writing+state+'function DM(e=``){')
  a=once(a,'avoid:e.avoid,samples:e.samples}}catch{}return{voice:e,avoid:',
    'avoid:e.avoid,samples:e.samples,...pkGuideFields(e)}}catch{}return{voice:e,avoid:')
  a=range(a,'function OM({voice:e,avoid:t,samples:n})','var kM=',OM+'\n')
  a=once(a,'let i=DM(e??``),a=n===`zh-CN`','let i=pkForWriting(DM(e??``),n),a=n===`zh-CN`')
  a=once(a,'narrativePOV:t.narrativePOV,writingStyle:e.writingStyle},null,2)',
           'narrativePOV:t.narrativePOV,writingStyle:DM(e.writingStyle).voice},null,2)')
  m=once(m,'avoid: e.avoid,\n\t\t\tsamples: e.samples','avoid: e.avoid, card: e.card,\n\t\t\tsamples: e.samples')
  m=once(m,'function ee(e, t = {}, n, r) {',writing+'function ee(e, t = {}, n, r) {')
  m=once(m,'let i = x(e ?? ""), a = n === "zh-CN"','let i = pkForWriting(x(e ?? ""), n), a = n === "zh-CN"')

  const palette=rules+'const pkCards='+JSON.stringify(cards)+';\n'+[pkActive,pkSwitch,pkStyleRow].join('\n')+'\n'
  s=once(s,'function W({guide:e,change:t})',palette+'function W({guide:e,change:t})')
  s=range(s,'n(`文风样章与禁用规则`','(0,U.jsx)(`p`,{children:n(`按本章蓝图匹配场景',
    'n(`文风样章`,`Style samples`),` · `,_.length]}),')
  s=once(s,'d=J(t,n,e.id);return(0,U.jsxs)', 'd=J(t,n,e.id);if(u)return (0,U.jsx)(pkStyleRow,{guide:u,form:r,config:t,control:s,title:l,mark:d,disabledReason:a,text:o});return(0,U.jsxs)')
  s=once(s,'value:u?.voice??B(t[e.id])','value:B(t[e.id])')
  s=once(s,'r.update(e.id,u?R({...u,voice:t.target.value}):t.target.value)','r.update(e.id,t.target.value)')
  s=once(s,'u&&(0,U.jsx)(W,{guide:u,change:e=>r.update(`writingStyle`,R(e))}),','')
  items.set(app,Buffer.from(a))
  items.set(setup,Buffer.from(s))
  items.set(main,Buffer.from(m))
}
