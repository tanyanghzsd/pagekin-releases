import { randomUUID } from 'node:crypto'
import type BetterSqlite3 from 'better-sqlite3'
import { getProjectDb } from '../database'
import {
  defaultStagesForRuleKind,
  PROJECT_RULE_STAGES,
  type ProjectRule,
  type ProjectRuleDraft,
  type ProjectRuleKind,
  type ProjectRuleSeverity,
  type ProjectRuleStage,
} from '../../src/shared/project-rules'

interface ProjectRuleRow {
  id: string
  name: string
  kind: string
  enabled: number
  content: string
  severity: string
  stages: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

const VALID_STAGES = new Set<string>(PROJECT_RULE_STAGES)

function normalizeKind(kind: string): ProjectRuleKind {
  return kind === 'forbidden_words' ? 'forbidden_words' : 'prompt'
}

function normalizeSeverity(severity: string): ProjectRuleSeverity {
  return severity === 'block' ? 'block' : 'warn'
}

function normalizeStages(raw: unknown, kind: ProjectRuleKind): ProjectRuleStage[] {
  let list: unknown[] = []
  if (Array.isArray(raw)) {
    list = raw
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) list = parsed
    } catch {
      list = []
    }
  }
  const filtered = list.filter((s): s is ProjectRuleStage => typeof s === 'string' && VALID_STAGES.has(s))
  return filtered.length > 0 ? Array.from(new Set(filtered)) : defaultStagesForRuleKind(kind)
}

function rowToRule(row: ProjectRuleRow): ProjectRule {
  const kind = normalizeKind(row.kind)
  return {
    id: row.id,
    name: row.name,
    kind,
    enabled: row.enabled === 1,
    content: row.content,
    severity: normalizeSeverity(row.severity),
    stages: normalizeStages(row.stages, kind),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export class ProjectRulesRepository {
  static list(db = getProjectDb()): ProjectRule[] {
    if (!db) return []
    const rows = db.prepare(`
      SELECT id, name, kind, enabled, content, severity, stages, sort_order, created_at, updated_at
      FROM project_rules
      ORDER BY sort_order ASC, created_at ASC
    `).all() as ProjectRuleRow[]
    return rows.map(rowToRule)
  }

  static save(draft: ProjectRuleDraft, db = getProjectDb()): ProjectRule {
    if (!db) throw new Error('PROJECT_NOT_OPEN')
    const now = new Date().toISOString()
    const id = draft.id?.trim() || randomUUID()
    const name = draft.name.trim()
    const content = draft.content.trim()
    if (!name && !content) throw new Error('PROJECT_RULE_EMPTY')

    const kind = normalizeKind(draft.kind)
    const severity = normalizeSeverity(draft.severity)
    const enabled = draft.enabled ? 1 : 0
    const stages = normalizeStages(draft.stages, kind)
    const stagesJson = JSON.stringify(stages)
    const sortOrder = Number.isFinite(draft.sortOrder) ? Math.trunc(draft.sortOrder) : 0

    const existing = db.prepare('SELECT created_at FROM project_rules WHERE id = ?').get(id) as { created_at: string } | undefined
    const createdAt = existing?.created_at ?? now

    db.prepare(`
      INSERT INTO project_rules (id, name, kind, enabled, content, severity, stages, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        enabled = excluded.enabled,
        content = excluded.content,
        severity = excluded.severity,
        stages = excluded.stages,
        sort_order = excluded.sort_order,
        updated_at = excluded.updated_at
    `).run(id, name, kind, enabled, content, severity, stagesJson, sortOrder, createdAt, now)

    return {
      id,
      name,
      kind,
      enabled: enabled === 1,
      content,
      severity,
      stages,
      sortOrder,
      createdAt,
      updatedAt: now,
    }
  }

  static delete(ruleId: string, db = getProjectDb()): void {
    if (!db) throw new Error('PROJECT_NOT_OPEN')
    const id = ruleId.trim()
    if (!id) throw new Error('PROJECT_RULE_ID_INVALID')
    db.prepare('DELETE FROM project_rules WHERE id = ?').run(id)
  }

  /** 将一组创作规则应用到目标书本数据库（支持合并更新或全量替换）。 */
  static applyToDatabase(
    rules: readonly ProjectRule[],
    targetDb: BetterSqlite3.Database,
    mode: 'merge' | 'replace' = 'merge',
  ): number {
    if (rules.length === 0) return 0
    return targetDb.transaction(() => {
      if (mode === 'replace') {
        targetDb.prepare('DELETE FROM project_rules').run()
        rules.forEach((rule, index) => {
          ProjectRulesRepository.save(
            {
              name: rule.name,
              kind: rule.kind,
              enabled: rule.enabled,
              content: rule.content,
              severity: rule.severity,
              stages: rule.stages,
              sortOrder: index,
            },
            targetDb,
          )
        })
        return rules.length
      }

      const existing = ProjectRulesRepository.list(targetDb)
      const keyOf = (rule: Pick<ProjectRule, 'kind' | 'name' | 'content'>) =>
        `${rule.kind}\0${(rule.name.trim() || rule.content.trim()).toLowerCase()}`
      const existingByKey = new Map(existing.map(item => [keyOf(item), item]))
      let nextSortOrder = existing.reduce((max, item) => Math.max(max, item.sortOrder + 1), 0)

      for (const rule of rules) {
        const matched = existingByKey.get(keyOf(rule))
        const saved = ProjectRulesRepository.save(
          {
            id: matched?.id,
            name: rule.name,
            kind: rule.kind,
            enabled: rule.enabled,
            content: rule.content,
            severity: rule.severity,
            stages: rule.stages,
            sortOrder: matched ? matched.sortOrder : nextSortOrder++,
          },
          targetDb,
        )
        existingByKey.set(keyOf(saved), saved)
      }
      return rules.length
    })()
  }
}
