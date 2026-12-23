// Target the two 1.5.3 modules in the shipped ASAR. All edits use unique source
// anchors. Fail closed if the release, module graph or byte layout changes.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const app = 'dist/assets/App-DTF5x-a2.js'
const main = 'dist-electron/main.js'

function edit(bytes, expected, patch) {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected)
  let source = bytes.toString('utf8')
  function once(text) {
    const pos = source.indexOf(text)
    assert(pos >= 0 && source.lastIndexOf(text) === pos, 'Expected a unique anchor: ' + text)
    return pos
  }
  function replace(from, to) {
    const pos = once(from)
    source = source.slice(0, pos) + to + source.slice(pos + from.length)
  }
  function until(from, end, to = '') {
    const pos = once(from)
    const stop = once(end)
    assert(stop > pos, end)
    source = source.slice(0, pos) + to + source.slice(stop)
  }
  patch(replace, until)
  // Keep the exact file sizes and offsets of the installed UI release.
  const out = Buffer.alloc(bytes.length, 0x20)
  assert(Buffer.byteLength(source) <= out.length)
  out.write(source)
  return out
}

// The regular review menu can still open old reports. Render old replacements
// as text only, without editor commands, model calls or auto-opening the sheet.
// P, G and JH are the app's locale hook, JSX runtime and standard sheet.
function kie({report, close}) {
  const text = P(state => state.text)
  return G.jsxs(JH, {
    open: true, onClose: close, title: text('审稿报告', 'Review report'),
    subtitle: text('历史记录 · 只读', 'History · Read only'),
    closeLabel: text('关闭', 'Close'),
    children: [
      G.jsx('p', {className: 'stage-ch-sheet-summary', children: report.summary}),
      G.jsx('div', {className: 'stage-ch-issues', children: report.items.map((item, index) =>
        G.jsxs('section', {
          className: 'stage-ch-issue',
          style: {display: 'grid', gap: 9, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'},
          children: [
            G.jsx('strong', {children: item.rule || item.category}),
            item.quote && G.jsx('blockquote', {children: item.quote}),
            G.jsx('div', {children: item.description}),
            typeof item.replacement === 'string' && G.jsx('div', {
              children: text('建议修改　', 'Suggestion  ') + (item.replacement || text('删除所引原文', 'Delete the quoted text'))
            })
          ]
        }, index)
      )})
    ]
  })
}

function renderer(replace, until) {
  // ChapterActions: ordinary drafts and reopened drafts share the same
  // dimension picker. Merged and finalized drafts keep their existing actions.
  until('let ke=(0,G.jsx)(V,{variant:H?`primary`:`secondary`,disabled:L,title:f(',
        'Ae=()=>void a.review(H?jM:', 'let ')
  replace('Ae=()=>void a.review(H?jM:C.filter', 'Ae=()=>void a.review(C.filter')
  replace('Ge=H?ke:(0,G.jsx)(V,{variant:`secondary`,disabled:L,onClick:Ae',
          'Ge=(0,G.jsx)(V,{variant:`secondary`,disabled:L,onClick:Ae')
  replace('children:[H?ke:(0,G.jsxs)(iQ,{layer:ne,label:f(`AI 审稿`',
          'children:[(0,G.jsxs)(iQ,{layer:ne,label:f(`AI 审稿`')
  until('className:`stage-ch-actions stage-ch-actions-sticky`,children:[N&&',
        'Xe]}),(0,G.jsxs)(`div`,{className:`stage-ch-notices`',
        'className:`stage-ch-actions stage-ch-actions-sticky`,children:[')
  replace('var jM=`pagekin:style-only:v2`;', '')

  // An ordinary review can contain only prose notes. Only legacy reports
  // carry the special rule or replacement fields. Plain notes use the normal UI.
  replace('let t=JSON.parse(e);return Array.isArray(t.items)&&t.items.length&&t.items.every(e=>[`文风`,`Style`]',
          'let t=JSON.parse(e);return Array.isArray(t.items)&&t.items.some(i=>typeof i.replacement==="string"||typeof i.rule==="string")&&t.items.every(e=>[`文风`,`Style`]')
  // No automatic opening or merging exception for the retired report type.
  replace('N=Oie(s?.report),ie=(0,W.useRef)(void 0),ae=X8(', 'N=Oie(s?.report),ae=X8(')
  until('N&&s&&ie.current!==s.reviewId', '!se.current&&s&&n===`reviewed`', '!N&&')
  replace('},[s,n,y,a.isChapterBusy,a.mergeData,c,N]);let ce=', '},[s,n,y,N]);let ce=')
  replace('N||n!==`merge`||!me||u||Te||A||', 'n!==`merge`||!me||u||Te||A||')
  replace('[N,n,me,u,Te,A,De]', '[n,me,u,Te,A,De]')
  until('function kie({report:e,close:t,anchor:n,locked:r})', 'function Aie({item:e,checklist:t})', kie.toString())
  until('(kie,{report:N,anchor:()=>M.current', ',s.reviewId):(0,G.jsx)(jie,{checklist:S',
        '(kie,{report:N,close:()=>oe(!1)}')

  // Disallow execution and resumption. Preserve decoding of saved receipts
  // and the ability to copy a previously produced candidate.
  replace('MP=(e,t)=>t.canResume&&t.sourceStatus===`current`',
          'MP=(e,t)=>t.canResume&&!MM(t.context)&&t.sourceStatus===`current`')
  replace('function MM(e){return e.operation===`review-chapter`&&!e.recheck&&e.authorInputs.some(',
          'function MM(e){return e.operation===`review-chapter`&&!e.recheck&&Array.isArray(e.authorInputs)&&e.authorInputs.some(')
  replace('u=e.status!==`cancelled`,d=[t.sourceStatus===`conflict`&&!t.saved',
          'u=e.status!==`cancelled`,d=MM(t.context)&&!t.saved?[r(`此审稿方式已停用，可复制已有内容。`,`This review mode has been retired. You can copy existing text.`)]:[t.sourceStatus===`conflict`&&!t.saved')
  replace('this.styleOnly=MM(r.context),e.context.writingLanguage=r.context.writingLanguage',
          'e.context.writingLanguage=r.context.writingLanguage')
  replace('if(r.context.operation!==this.operation)throw Error(`GENERATION_REVIEW_REVISION_OPERATION_MISMATCH`);this.assertSession(e)',
          'if(MM(r.context))throw Error(`GENERATION_REVIEW_RECOVERY_COPY_ONLY`);if(r.context.operation!==this.operation)throw Error(`GENERATION_REVIEW_REVISION_OPERATION_MISMATCH`);this.assertSession(e)')
  replace('skillStages:MM(r.context)?[]:[this.operation', 'skillStages:[this.operation')
  replace('promptWithSkill(e,t){return this.styleOnly?t:WI(', 'promptWithSkill(e,t){return WI(')
  replace('styleOnly=!1;async materialAdmission(e)', 'async materialAdmission(e)')
  replace('if(this.styleOnly)return this.reviewStyle(e,t);', '')
  until('async reviewStyle(e,t){', 'async commitReview(e,t){this.assertNotCancelled(t.context)')
  replace('jR(this.stripThinkingTags(r.text),2,this.styleOnly)', 'jR(this.stripThinkingTags(r.text),2)')
  replace('if(MM(e))return NM(e.config.writingStyle);', '')
  until('function NM(e){let{avoid:t,samples:n}=DM(e);', 'var PM=e=>e.kind===`author`')
}

function desktop(replace, until) {
  // Reject the obsolete focus before reading any project data. Untrusted or
  // stale input must never fall through to a paid regular review.
  replace('let o = t.reviewCycleId !== void 0 || t.expectedMergedHash !== void 0;',
          'if (Ve(t)) Y1();\n\tlet o = t.reviewCycleId !== void 0 || t.expectedMergedHash !== void 0;')
  until('if (!o && Ve(t)) return {', 'let h;\n\t\tif (t.operation === "refine-from-review")')
  replace('!I(e.skillStages, Ve(n) ? [] : [n.operation', '!I(e.skillStages, [n.operation')
  replace('JSON.parse(e.usage_receipt_json).purpose ?? "unknown"), m = o;',
          'JSON.parse(e.usage_receipt_json).purpose ?? "unknown"), m = o && !Ve(i);')
  // Already-saved effects must still replay the exact original receipt.
  // Never let an old, unsaved artifact become a new review record.
  const write='this.assertPrepared(e.contextId, n), t(e.handle);\n\t\t\tlet a = this.proveArtifact(n, e.artifact), o = this.reviewBody(n, e.artifact)'
  replace(write,'if (Ve(r)) throw Error("GENERATION_REVIEW_RECOVERY_COPY_ONLY");\n\t\t\t'+write)
}

export function removeStyleReview(read) {
  return new Map([
    [app, edit(read(app), 'f82e334d9ebc21e0cad1dd217050ab0e1d1f53e88dabb0adf04684b7db389460', renderer)],
    [main, edit(read(main), '6699005c3a22fabe6e97df34329eedfa21fef6d7e977050226d319ab06b63f6c', desktop)]
  ])
}
