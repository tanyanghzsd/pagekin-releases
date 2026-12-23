import { describe, expect, it } from 'vitest'
import { findAutoBlockedTerms, parseSavedReviewItems } from '../batch-auto-review-refine'
import type { ProjectRule } from '../../../shared/project-rules'

describe('batch-auto-review-refine helpers', () => {
  it('parses saved review reports containing goalReview and extracts error/warning items', () => {
    const savedReport = JSON.stringify({
      summary: '存在禁用词与连贯性问题',
      items: [
        { category: '作品创作规则', severity: 'error', description: '命中禁用词“仿佛”', quote: '仿佛一头猛虎' },
        { category: '禁用词', severity: 'warning', description: '命中警告词“突然”', quote: '他突然抬头' },
        { category: '本章目标', severity: 'pass', description: '目标已达成', goalId: 'ch79:keyEvents:1' },
      ],
      goalReview: { goals: [], overallPassed: true },
    })

    const { summary, items } = parseSavedReviewItems(savedReport)
    expect(summary).toBe('存在禁用词与连贯性问题')
    expect(items).toEqual([
      { category: '作品创作规则', severity: 'error', description: '命中禁用词“仿佛”', quote: '仿佛一头猛虎', decision: 'apply', origin: 'ai' },
      { category: '禁用词', severity: 'warning', description: '命中警告词“突然”', quote: '他突然抬头', decision: 'apply', origin: 'ai' },
    ])
  })

  it('checks block-level forbidden words configured for review or refinement even if finalization is unchecked', () => {
    const rules: ProjectRule[] = [
      {
        id: 'r1',
        name: '一级禁用词',
        kind: 'forbidden_words',
        enabled: true,
        content: '仿佛，一丝',
        severity: 'block',
        stages: ['review', 'refinement'],
        sortOrder: 0,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'r2',
        name: '二级警告词',
        kind: 'forbidden_words',
        enabled: true,
        content: '突然',
        severity: 'warn',
        stages: ['review', 'refinement'],
        sortOrder: 1,
        createdAt: '',
        updatedAt: '',
      },
    ]
    const matches = findAutoBlockedTerms('他突然停下，仿佛看见一丝微光。', rules)
    expect(matches.map(m => m.term)).toEqual(['仿佛', '一丝'])
  })
})
