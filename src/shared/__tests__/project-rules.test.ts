import { describe, expect, it } from 'vitest'
import {
  findForbiddenWordMatches,
  formatForbiddenWordsReviewInstruction,
  formatPromptRulesSection,
  parseForbiddenTerms,
  type ProjectRule,
} from '../project-rules'

const makeRule = (overrides: Partial<ProjectRule>): ProjectRule => ({
  id: 'r1',
  name: '测试规则',
  kind: 'prompt',
  enabled: true,
  content: '',
  severity: 'warn',
  stages: ['drafting', 'review', 'refinement'],
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('project-rules', () => {
  it('splits and deduplicates forbidden terms across separators', () => {
    expect(parseForbiddenTerms('在下，阁下\n本座;客栈, 在下')).toEqual(['在下', '阁下', '本座', '客栈'])
  })

  it('finds all forbidden word matches only from enabled forbidden_words rules matching stage', () => {
    const rules: ProjectRule[] = [
      makeRule({ id: '1', kind: 'forbidden_words', name: '古代词', content: '在下，客栈', severity: 'block', stages: ['review'] }),
      makeRule({ id: '2', kind: 'forbidden_words', name: '仅定稿', content: '都市', severity: 'block', stages: ['finalization'] }),
      makeRule({ id: '3', kind: 'forbidden_words', name: '停用词表', enabled: false, content: '老板', stages: ['review'] }),
      makeRule({ id: '4', kind: 'prompt', content: '在下', stages: ['review'] }),
    ]
    const matches = findForbiddenWordMatches('在下走进都市的一家客栈，又见到客栈老板。', rules, 'review')
    expect(matches).toEqual([
      { ruleId: '1', ruleName: '古代词', term: '在下', severity: 'block', count: 1, positions: [0] },
      { ruleId: '1', ruleName: '古代词', term: '客栈', severity: 'block', count: 2, positions: [9, 15] },
    ])
    expect(formatForbiddenWordsReviewInstruction(matches, 'zh-CN')).toContain('在下 (×1, block)')
  })

  it('formats active prompt rules filtered by stage and sort order', () => {
    const rules: ProjectRule[] = [
      makeRule({ id: '2', name: '叙事节奏', content: '每章至少推进一个主线冲突', sortOrder: 2, stages: ['drafting'] }),
      makeRule({ id: '1', name: '题材限制', content: '这是都市高武题材，正文中不要用古代元素', sortOrder: 1, stages: ['drafting', 'review'] }),
      makeRule({ id: '3', name: '停用规则', enabled: false, content: '不应出现', sortOrder: 0, stages: ['drafting'] }),
    ]
    expect(formatPromptRulesSection(rules, 'zh-CN', 'drafting')).toBe(
      '【作品创作规则】\n- 题材限制：这是都市高武题材，正文中不要用古代元素\n- 叙事节奏：每章至少推进一个主线冲突',
    )
    expect(formatPromptRulesSection(rules, 'zh-CN', 'review')).toBe(
      '【作品创作规则】\n- 题材限制：这是都市高武题材，正文中不要用古代元素',
    )
  })
})
