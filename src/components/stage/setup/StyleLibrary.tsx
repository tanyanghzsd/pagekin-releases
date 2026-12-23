import { useState } from 'react'
import { ipc } from '../../../services/ipc-client'
import { useProjectStore } from '../../../stores/project-store'
import { captureProjectSession, isProjectSessionCurrent } from '../../project-session-gate'
import type { StyleGuide } from '../../../shared/style-guide'
import { useLocaleStore } from '../../../stores/locale-store'
import { Button } from '../../ui/Button'

export function StyleLibrary({guide, change}: {guide: StyleGuide; change: (value: StyleGuide) => void}) {
  const t = useLocaleStore(s => s.text)
  const [chapter, setChapter] = useState('')
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    const session = captureProjectSession(useProjectStore.getState().currentProject)
    if (!session || busy) return
    setBusy(true)
    setError('')
    setPreview('')
    try {
      const meta = await ipc.invokeWithProjectSession(session, 'db:draft-get-finalized', Number(chapter), session.projectPath)
      const draft = meta && await ipc.invokeWithProjectSession(session, 'db:draft-get-full', meta.id, session.projectPath)
      if (!isProjectSessionCurrent(session)) return
      if (!draft?.content?.trim() || draft.status !== 'finalized') setError(t('该章没有定稿。','No finalized draft for this chapter.'))
      else setPreview(draft.content.trim())
    } catch {
      if (isProjectSessionCurrent(session)) setError(t('读取失败，请重新选择。','Could not read this chapter. Try again.'))
    } finally { setBusy(false) }
  }
  const samples = guide.samples
  const update = (index: number, patch: Partial<StyleGuide['samples'][number]>) =>
    change({...guide, samples: samples.map((s,i) => i === index ? {...s, ...patch} : s)})
  return <details className="setup-style-library">
    <summary>{t('文风样章与禁用规则', 'Style samples and exclusions')} · {samples.length}</summary>
    <label>{t('禁用规则', 'Exclusions')}
      <textarea rows={3} value={guide.avoid} placeholder={t('每行一条，例如：避免用旁白重复解释人物的动作。','One per line, e.g. Avoid narrating what actions already show.')}
        onChange={e => change({...guide, avoid: e.target.value})} />
    </label>
    <p>{t('按本章蓝图匹配场景，标签用逗号分隔，留空表示通用。写稿、审稿和精修最多参考 3 段，共 2400 字。', 'Match scene tags to the chapter plan. Separate tags with commas or leave blank for general use. Drafting, review and revision use up to 3 excerpts totaling 2400 characters.')}</p>
    <label>{t('从本书定稿选取 · 章号','Use a finalized chapter · number')}
      <input type="number" min={1} step={1} disabled={busy} value={chapter} onChange={e => {
        setPreview(''); setError(''); setChapter(e.target.value)
      }}/>
    </label>
    <Button type="button" variant="secondary" disabled={busy || !Number.isSafeInteger(Number(chapter)) || Number(chapter)<1}
      onClick={() => void load()}>{t('读取定稿','Load chapter')}</Button>
    {error && <p role="alert">{error}</p>}
    {preview && <>
      <label>{t('保留想参考的片段，编辑不会改变原文','Keep an excerpt here. Edits do not affect your chapter.')}
        <textarea rows={6} value={preview} onChange={e => setPreview(e.target.value)}/>
      </label>
      <Button type="button" variant="secondary" disabled={!preview.trim() || Array.from(preview).length > 2400}
        onClick={() => { change({...guide, samples:[...samples,{tags:'',prose:preview.trim()}]}); setPreview('') }}>
        {t('收录片段','Save excerpt')} · {Array.from(preview).length}/2400
      </Button>
    </>}
    {samples.map((sample,i) => <fieldset key={i}>
      <legend>{t('样章','Sample')} {i+1}</legend>
      <label>{t('场景标签','Scene tags')}
        <input value={sample.tags} placeholder={t('商战、交易、黑市','Market, trade')} onChange={e => update(i,{tags:e.target.value})} />
      </label>
      <label>{t('样章片段','Excerpt')}
        <textarea rows={5} value={sample.prose} placeholder={t('粘贴自己满意的正文片段，只参考语言和节奏。','Paste a passage to guide voice and rhythm.')} onChange={e => update(i,{prose:e.target.value})}/>
      </label>
      <Button type="button" variant="text" onClick={() => change({...guide,samples:samples.filter((_,n) => n !== i)})}>{t('移除样章','Remove sample')}</Button>
    </fieldset>)}
    <Button type="button" variant="secondary" onClick={() => change({...guide,samples:[...samples,{tags:'',prose:''}]})}>{t('添加样章','Add sample')}</Button>
  </details>
}
