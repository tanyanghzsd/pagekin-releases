import { describe, expect, it } from 'vitest'
import type { ReviewRevisionMaterials } from '../../../shared/review-revision-generation'
import { reviewHistoryMaterials, sharedReviewHistory } from '../commands/review-revision-materials'
import { draftShortOutlinePrompt } from '../../../shared/draft-short-outline'

function render(content = '', chapter = 2, evidence = '原句', status = 'current') {
  const frozen = { writingLanguage: 'zh-CN', source: { chapterNumber: 30, content },
    authorInputs: [], blueprints: [], history: [{ chapterNumber: chapter, identity: { sourceId: 'id' },
      content: '原句。旧时城门外有石狮子。未引证段落。',
      projection: { sourceStatus: status, facts: [{ sourceChapter: chapter, statement: '旧事', category: 'event', evidence }] },
    }] } as unknown as ReviewRevisionMaterials
  const selected = reviewHistoryMaterials(frozen, { projectId: 'p', epoch: 'e' })
  return sharedReviewHistory(frozen, selected)
}
describe('shared history', () => {
  it('keeps facts, chapter and exact evidence when prose is elided', () => {
    const history = render()
    expect(history).toContain('旧事')
    expect(history).toContain('来源第2章')
    expect(history).toContain('证据：原句')
    expect(history).not.toContain('未引证段落')
  })
  it('retains recent, cited, matched, stale or unverified prose', () => {
    for (const history of [render('', 25), render('核对第2章'), render('旧时城门外有石狮子'),
      render('', 2, '不匹配'), render('', 2, '原句', 'legacy')]) expect(history).toContain('未引证段落')
  })
  it('uses the unmodified draft brief as the outline prefix', () => {
    for (const language of ['zh-CN', 'en-US'] as const) expect(draftShortOutlinePrompt(language, 'brief')).toMatch(/^brief\n\n/)
  })
})
