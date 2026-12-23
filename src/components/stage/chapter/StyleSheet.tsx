import { useState } from 'react'
import { EditorView } from '@codemirror/view'
import { Button } from '../../ui/Button'
import { Sheet } from '../../ui/Sheet'

type Note = {category:string, severity:string, quote?:string, description:string, rule?:string, replacement?:string}
type Report = { summary:string, items:Note[] }

export function styleReport(raw?:string): Report | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    return Array.isArray(data.items) && data.items.length && data.items.every((i:Note) =>
      ['文风','Style'].includes(i.category) && typeof i.description === 'string'
      && (i.severity === 'pass' || typeof i.quote === 'string')) ? data : null
  } catch { return null }
}

export function StyleSheet({report, close, anchor, locked}: {
  report:Report, close:()=>void, anchor:()=>HTMLElement|null, locked:string
}) {
  const [values, edit] = useState<Record<number,string>>({})
  const [done, mark] = useState<Record<number,string>>({})
  const [error, warn] = useState('')
  const notes = report.items.filter(i => i.severity !== 'pass')
  function editor() {
    const node = anchor()?.closest('.stage-ch-page')?.querySelector<HTMLElement>('.stage-ch-prose .cm-content')
    return node && EditorView.findFromDOM(node)
  }
  function applyChanges(only?:number) {
    const view = editor()
    if (!view || locked || !view.state.facet(EditorView.editable) || view.state.readOnly)
      return warn(locked || '请先打开可编辑的正文。')
    const body = view.state.doc.toString()
    const candidates = notes.flatMap((note, index) => {
      if (done[index] || (only !== undefined && only !== index)) return []
      const quote = note.quote?.replace(/\r\n/g,'\n')
      const insert = values[index] ?? note.replacement
      if (!quote || typeof insert !== 'string' || insert === quote) return []
      const from = body.indexOf(quote)
      if (from < 0 || from !== body.lastIndexOf(quote)) return []
      return [{index, from, to:from + quote.length, insert}]
    })
    // Resolve every position against the same document. Leave both sides of conflicts for manual review.
    const edits = candidates.filter(a => !candidates.some(b => a !== b && a.from < b.to && b.from < a.to))
      .sort((a,b)=>a.from-b.from)
    if (!edits.length) return warn('没有可安全替换的原句。请检查引文是否重复、重叠或已变动。')
    const next = {...done}
    for (const edit of edits) next[edit.index] = '已采纳'
    view.dispatch({changes:edits.map(({from,to,insert})=>({from,to,insert})),userEvent:'input.style'})
    mark(next)
    const remaining = notes.length - Object.keys(next).length
    warn('已采纳 '+edits.length+' 项。'+(only === undefined && remaining ? '另有 '+remaining+' 项需逐条核对。' : '')+'按 Ctrl+S 保存。')
  }
  function locate(index:number) {
    const view = editor()
    const quote = notes[index].quote?.replace(/\r\n/g,'\n')
    if (!view || !quote) return warn('请先回到正文。')
    const body = view.state.doc.toString()
    const from = body.indexOf(quote)
    if (from < 0 || from !== body.lastIndexOf(quote)) return warn('原句已变动或重复，无法唯一定位，请重新审稿。')
    warn('')
    const to = from + quote.length
    {
      view.dispatch({selection:{anchor:from,head:to},effects:EditorView.scrollIntoView(from,{y:'center'})})
      view.focus()
      return
    }

  }
  return <Sheet open title="文风校对" subtitle={String(notes.length-Object.keys(done).length)+' 项待处理'} closeLabel="关闭文风校对" onClose={close}
    footer={<div style={{display:'grid',gap:6}}>
      <Button variant="primary" disabled={!!locked || !notes.some((n,i)=>!done[i] && (values[i] ?? n.replacement) !== undefined)}
        onClick={()=>applyChanges()}>全部采纳修改</Button>
      <span role="status">{error || locked || '全部采纳包含删除和手动编辑，跳过已忽略或冲突的意见。'}</span></div>}>
    <p className="stage-ch-sheet-summary">{report.summary}</p>
    {locked && <p>{locked}</p>}
    <div className="stage-ch-issues">{notes.map((note,i)=>{
      const value = values[i] ?? note.replacement
      return <section key={i} className="stage-ch-issue" style={{display:'grid',gap:9,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
        <strong>{i+1} · {note.rule || '文风'} {done[i]}</strong>
        <div>原文　{note.quote}</div>
        <div>{note.description}</div>
        {value === undefined && <small>旧报告没有替换句，可手动填写或重新审稿。</small>}
        <label>建议改为{value === '' && '（删除所引原文）'}
          <textarea className="pi-input" style={{width:'100%',height:86,resize:'vertical'}} value={value ?? ''} disabled={!!done[i]}
            onChange={e=>edit({...values,[i]:e.target.value})}/></label>
        {!done[i] && <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          <Button size="sm" variant="primary" disabled={!!locked || value === undefined || value === note.quote}
            onClick={()=>applyChanges(i)}>{value === '' ? '采纳删除' : values[i] !== undefined ? '采纳编辑稿' : '采纳修改'}</Button>
          <Button size="sm" variant="secondary" onClick={()=>locate(i)}>定位原文</Button>
          <Button size="sm" variant="text" onClick={()=>mark({...done,[i]:'已忽略'})}>忽略</Button>
        </div>}
        {done[i] === '已忽略' && <Button variant="text" onClick={()=>{const next={...done};delete next[i];mark(next)}}>恢复</Button>}
      </section>
    })}</div>
  </Sheet>
}
