import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { M12_PROJECT_RULES_SQL } from '../../migrations/m12-project-rules'
import { M13_PROJECT_RULE_STAGES_SQL } from '../../migrations/m13-project-rule-stages'
import { ProjectRulesRepository } from '../project-rules-repository'

function createRulesDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(M12_PROJECT_RULES_SQL)
  db.exec(M13_PROJECT_RULE_STAGES_SQL)
  return db
}

describe('ProjectRulesRepository.applyToDatabase', () => {
  it('merges matching rules by kind and name while preserving target-only rules', () => {
    const sourceDb = createRulesDb()
    const targetDb = createRulesDb()

    const shared = ProjectRulesRepository.save(
      {
        name: '时代限制',
        kind: 'prompt',
        enabled: true,
        content: '新规则内容：都市高武背景',
        severity: 'warn',
        stages: ['blueprint', 'drafting'],
        sortOrder: 0,
      },
      sourceDb,
    )
    const extra = ProjectRulesRepository.save(
      {
        name: '古代禁用词',
        kind: 'forbidden_words',
        enabled: true,
        content: '在下,阁下',
        severity: 'block',
        stages: ['review', 'finalization'],
        sortOrder: 1,
      },
      sourceDb,
    )

    const targetExisting = ProjectRulesRepository.save(
      {
        name: '时代限制',
        kind: 'prompt',
        enabled: false,
        content: '旧内容',
        severity: 'warn',
        stages: ['drafting'],
        sortOrder: 0,
      },
      targetDb,
    )
    const targetOnly = ProjectRulesRepository.save(
      {
        name: '本书专属规则',
        kind: 'prompt',
        enabled: true,
        content: '保留此规则',
        severity: 'warn',
        stages: ['drafting'],
        sortOrder: 1,
      },
      targetDb,
    )

    const count = ProjectRulesRepository.applyToDatabase([shared, extra], targetDb, 'merge')
    expect(count).toBe(2)

    const result = ProjectRulesRepository.list(targetDb)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({
      id: targetExisting.id,
      name: '时代限制',
      enabled: true,
      content: '新规则内容：都市高武背景',
      stages: ['blueprint', 'drafting'],
    })
    expect(result[1].id).toBe(targetOnly.id)
    expect(result[2]).toMatchObject({
      name: '古代禁用词',
      kind: 'forbidden_words',
      severity: 'block',
    })
  })

  it('replaces all target rules when mode is replace', () => {
    const sourceDb = createRulesDb()
    const targetDb = createRulesDb()

    const rule = ProjectRulesRepository.save(
      {
        name: '统一文风',
        kind: 'prompt',
        enabled: true,
        content: '短句快节奏',
        severity: 'warn',
        stages: ['drafting'],
        sortOrder: 0,
      },
      sourceDb,
    )
    ProjectRulesRepository.save(
      {
        name: '将被覆盖的旧规则',
        kind: 'prompt',
        enabled: true,
        content: '旧内容',
        severity: 'warn',
        stages: ['drafting'],
        sortOrder: 0,
      },
      targetDb,
    )

    const count = ProjectRulesRepository.applyToDatabase([rule], targetDb, 'replace')
    expect(count).toBe(1)

    const result = ProjectRulesRepository.list(targetDb)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('统一文风')
    expect(result[0].id).not.toBe(rule.id)
  })
})
