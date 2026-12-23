import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocaleStore } from '../../../stores/locale-store'
import { useProjectStore } from '../../../stores/project-store'
import { projectSessionContextFromProject, sameProjectPathKey } from '../../../shared/project-session-context'
import {
  defaultStagesForRuleKind,
  findForbiddenWordMatches,
  FORBIDDEN_WORD_RULE_STAGES,
  parseForbiddenTerms,
  PROMPT_RULE_STAGES,
  type ProjectRule,
  type ProjectRuleDraft,
  type ProjectRuleKind,
  type ProjectRuleSeverity,
  type ProjectRuleStage,
} from '../../../shared/project-rules'
import { ipc } from '../../../services/ipc-client'
import { toast } from '../../ui/Toast'
import './rules.css'

interface StageRulesProps {
  projectKey: string
}

const STAGE_LABELS: Record<ProjectRuleStage, [string, string]> = {
  architecture: ['架构', 'Architecture'],
  blueprint: ['蓝图', 'Blueprint'],
  drafting: ['写稿', 'Drafting'],
  review: ['审稿', 'Review'],
  refinement: ['修订', 'Revision'],
  finalization: ['定稿', 'Finalization'],
}

function makeEmptyDraft(kind: ProjectRuleKind = 'prompt'): ProjectRuleDraft {
  return {
    name: '',
    kind,
    enabled: true,
    content: '',
    severity: 'warn',
    stages: defaultStagesForRuleKind(kind),
    sortOrder: 0,
  }
}

export default function StageRules({ projectKey }: StageRulesProps) {
  const text = useLocaleStore(s => s.text)
  const currentProject = useProjectStore(s => s.currentProject)
  const recentProjects = useProjectStore(s => s.recentProjects)
  const loadRecentProjects = useProjectStore(s => s.loadRecentProjects)
  const session = useMemo(() => projectSessionContextFromProject(currentProject), [currentProject])

  const [rules, setRules] = useState<ProjectRule[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState<ProjectRuleDraft>(() => makeEmptyDraft())
  const [sampleText, setSampleText] = useState('')
  const [applyOpen, setApplyOpen] = useState(false)
  const [applyRuleIds, setApplyRuleIds] = useState<string[]>([])
  const [applyTargetPaths, setApplyTargetPaths] = useState<string[]>([])
  const [applyMode, setApplyMode] = useState<'merge' | 'replace'>('merge')
  const [applying, setApplying] = useState(false)

  const otherProjects = useMemo(
    () => recentProjects.filter(project => !sameProjectPathKey(project.path, projectKey)),
    [projectKey, recentProjects],
  )

  const availableStages = draft.kind === 'forbidden_words' ? FORBIDDEN_WORD_RULE_STAGES : PROMPT_RULE_STAGES

  const loadRules = useCallback(async () => {
    if (!session || session.projectPath !== projectKey) return
    setLoading(true)
    try {
      const list = await ipc.invokeWithProjectSession(session, 'db:project-rule-list', session.projectPath)
      setRules(list)
    } catch (error) {
      toast.error(text(`读取创作规则失败：${String(error)}`, `Failed to load rules: ${String(error)}`))
    } finally {
      setLoading(false)
    }
  }, [projectKey, session, text])

  useEffect(() => {
    void loadRules()
  }, [loadRules])

  const handleKindChange = (kind: ProjectRuleKind) => {
    setDraft(prev => {
      const allowed = kind === 'forbidden_words' ? FORBIDDEN_WORD_RULE_STAGES : PROMPT_RULE_STAGES
      const kept = prev.stages.filter(s => allowed.includes(s))
      return {
        ...prev,
        kind,
        stages: prev.id && kept.length > 0 ? kept : defaultStagesForRuleKind(kind),
      }
    })
  }

  const toggleStage = (stage: ProjectRuleStage) => {
    setDraft(prev => {
      const exists = prev.stages.includes(stage)
      if (exists && prev.stages.length === 1) {
        toast.error(text('至少选择一个生效阶段', 'Select at least one active stage'))
        return prev
      }
      return {
        ...prev,
        stages: exists ? prev.stages.filter(s => s !== stage) : [...prev.stages, stage],
      }
    })
  }

  const handleSave = async () => {
    if (!session) return
    if (!draft.name.trim() && !draft.content.trim()) {
      toast.error(text('请填写规则名称或规则内容', 'Please enter a rule name or content'))
      return
    }
    setSaving(true)
    try {
      const res = await ipc.invokeWithProjectSession(
        session,
        'db:project-rule-save',
        { ...draft, sortOrder: draft.id ? draft.sortOrder : rules.length },
        session.projectPath,
      )
      if (!res.success) {
        toast.error(res.error ?? text('保存失败', 'Save failed'))
        return
      }
      setDraft(makeEmptyDraft())
      await loadRules()
      toast.success(text('规则已保存', 'Rule saved'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (rule: ProjectRule) => {
    if (!session) return
    const res = await ipc.invokeWithProjectSession(
      session,
      'db:project-rule-save',
      { ...rule, enabled: !rule.enabled },
      session.projectPath,
    )
    if (res.success) await loadRules()
  }

  const handleDelete = async (ruleId: string) => {
    if (!session) return
    const res = await ipc.invokeWithProjectSession(session, 'db:project-rule-delete', ruleId, session.projectPath)
    if (res.success) {
      if (draft.id === ruleId) setDraft(makeEmptyDraft())
      await loadRules()
    }
  }

  const openApplyPanel = (initialRuleIds?: string[]) => {
    void loadRecentProjects().catch(() => {})
    setApplyRuleIds(initialRuleIds ?? rules.map(r => r.id))
    setApplyTargetPaths([])
    setApplyMode('merge')
    setApplyOpen(true)
  }

  const handleApplyToProjects = async () => {
    if (!session || applyRuleIds.length === 0 || applyTargetPaths.length === 0) return
    setApplying(true)
    try {
      const res = await ipc.invokeWithProjectSession(
        session,
        'db:project-rule-apply-to-projects',
        applyRuleIds,
        applyTargetPaths,
        applyMode,
        session.projectPath,
      )
      if (!res.success || !res.results) {
        toast.error(res.error ?? text('应用规则失败', 'Failed to apply rules'))
        return
      }
      const succeeded = res.results.filter(item => !item.error)
      const failed = res.results.filter(item => item.error)
      if (succeeded.length > 0) {
        toast.success(
          text(
            `已将 ${applyRuleIds.length} 条规则应用到 ${succeeded.length} 本书`,
            `Applied ${applyRuleIds.length} rule(s) to ${succeeded.length} book(s)`,
          ),
        )
      }
      if (failed.length > 0) {
        const names = failed
          .map(item => otherProjects.find(p => p.path === item.projectPath)?.name ?? item.projectPath)
          .join('、')
        toast.error(text(`以下书本应用失败：${names}`, `Failed for: ${names}`))
      } else {
        setApplyOpen(false)
      }
    } catch (error) {
      toast.error(text(`应用规则失败：${String(error)}`, `Failed to apply rules: ${String(error)}`))
    } finally {
      setApplying(false)
    }
  }

  const sampleMatches = useMemo(
    () => findForbiddenWordMatches(sampleText, rules),
    [sampleText, rules],
  )

  return (
    <div className="stage-rules-frame">
      <div className="stage-rules">
        <header className="stage-rules-head">
          <div>
            <div className="stage-rules-eyebrow">{text('作品资料', 'Reference')}</div>
            <h1 className="stage-rules-title">{text('创作规则', 'Writing rules')}</h1>
            <p className="stage-rules-subtitle">
              {text(
                '为当前作品设置 AI 通用创作约束与禁用词硬校验规则，并可按规则单独指定生效阶段。',
                'Configure AI prompt rules and forbidden-word checks per stage for this book.',
              )}
            </p>
          </div>
          <button
            type="button"
            className="stage-rules-btn"
            disabled={loading || rules.length === 0}
            onClick={() => openApplyPanel()}
          >
            {text('应用到其他书本', 'Apply to other books')}
          </button>
        </header>

        {applyOpen && (
          <section className="stage-rules-card stage-rules-apply-panel" aria-label={text('应用到其他书本', 'Apply to other books')}>
            <div className="stage-rules-item-head">
              <div className="stage-rules-item-title">
                {text('将创作规则应用到其他书本', 'Apply writing rules to other books')}
              </div>
              <button type="button" className="stage-rules-btn" onClick={() => setApplyOpen(false)}>
                {text('关闭', 'Close')}
              </button>
            </div>

            <div className="stage-rules-apply-group">
              <div className="stage-rules-apply-label">
                <span>{text('1. 选择要应用的规则', '1. Select rules to apply')}</span>
                <button
                  type="button"
                  className="stage-rules-link-btn"
                  onClick={() =>
                    setApplyRuleIds(prev => (prev.length === rules.length ? [] : rules.map(r => r.id)))
                  }
                >
                  {applyRuleIds.length === rules.length ? text('全不选', 'Clear all') : text('全选', 'Select all')}
                </button>
              </div>
              <div className="stage-rules-apply-checklist">
                {rules.map(rule => {
                  const checked = applyRuleIds.includes(rule.id)
                  return (
                    <label key={rule.id} className="stage-rules-check-item">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setApplyRuleIds(prev =>
                            checked ? prev.filter(id => id !== rule.id) : [...prev, rule.id],
                          )
                        }
                      />
                      <span>{rule.name || text('未命名规则', 'Untitled rule')}</span>
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="stage-rules-apply-group">
              <div className="stage-rules-apply-label">
                <span>{text('2. 选择目标书本', '2. Select target books')}</span>
                {otherProjects.length > 0 && (
                  <button
                    type="button"
                    className="stage-rules-link-btn"
                    onClick={() =>
                      setApplyTargetPaths(prev =>
                        prev.length === otherProjects.length ? [] : otherProjects.map(p => p.path),
                      )
                    }
                  >
                    {applyTargetPaths.length === otherProjects.length
                      ? text('全不选', 'Clear all')
                      : text('全选', 'Select all')}
                  </button>
                )}
              </div>
              {otherProjects.length === 0 ? (
                <div className="stage-rules-apply-empty">
                  {text('书架上暂无其他书本。请先打开或创建其他作品后再应用。', 'No other books found on your shelf yet.')}
                </div>
              ) : (
                <div className="stage-rules-apply-checklist">
                  {otherProjects.map(project => {
                    const checked = applyTargetPaths.includes(project.path)
                    return (
                      <label key={project.path} className="stage-rules-check-item" title={project.path}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setApplyTargetPaths(prev =>
                              checked ? prev.filter(p => p !== project.path) : [...prev, project.path],
                            )
                          }
                        />
                        <span>{project.name}</span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="stage-rules-apply-group">
              <div className="stage-rules-apply-label">{text('3. 应用方式', '3. Apply mode')}</div>
              <div className="stage-rules-stages">
                <button
                  type="button"
                  aria-pressed={applyMode === 'merge'}
                  className={`stage-rules-stage-pill${applyMode === 'merge' ? ' stage-rules-stage-pill--active' : ''}`}
                  onClick={() => setApplyMode('merge')}
                >
                  {text('合并更新（保留对方原有规则，同名同类型覆盖）', 'Merge (keep existing, update matching)')}
                </button>
                <button
                  type="button"
                  aria-pressed={applyMode === 'replace'}
                  className={`stage-rules-stage-pill${applyMode === 'replace' ? ' stage-rules-stage-pill--active' : ''}`}
                  onClick={() => setApplyMode('replace')}
                >
                  {text('完全替换（清空对方现有规则后写入）', 'Replace all existing rules')}
                </button>
              </div>
            </div>

            <div className="stage-rules-actions">
              <button type="button" className="stage-rules-btn" onClick={() => setApplyOpen(false)}>
                {text('取消', 'Cancel')}
              </button>
              <button
                type="button"
                className="stage-rules-btn stage-rules-btn--primary"
                disabled={applying || applyRuleIds.length === 0 || applyTargetPaths.length === 0}
                onClick={() => void handleApplyToProjects()}
              >
                {applying ? text('应用中…', 'Applying…') : text('确认应用', 'Apply rules')}
              </button>
            </div>
          </section>
        )}

        <section className="stage-rules-card" aria-label={text('编辑规则', 'Edit rule')}>
          <div className="stage-rules-form-row">
            <select
              className="stage-rules-select"
              value={draft.kind}
              onChange={e => handleKindChange(e.target.value as ProjectRuleKind)}
              aria-label={text('规则类型', 'Rule type')}
            >
              <option value="prompt">{text('通用性规则（注入 AI 提示词）', 'General AI rule (prompt)')}</option>
              <option value="forbidden_words">{text('禁用词硬校验', 'Forbidden words check')}</option>
            </select>

            <input
              className="stage-rules-input"
              type="text"
              value={draft.name}
              onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
              placeholder={
                draft.kind === 'prompt'
                  ? text('规则名称（如：题材与时代约束）', 'Rule name (e.g. Genre constraint)')
                  : text('词表名称（如：古代元素禁用词）', 'List name (e.g. Archaic terms)')
              }
            />

            {draft.kind === 'forbidden_words' && (
              <select
                className="stage-rules-select"
                value={draft.severity}
                onChange={e => setDraft(prev => ({ ...prev, severity: e.target.value as ProjectRuleSeverity }))}
                aria-label={text('命中级别', 'Severity')}
              >
                <option value="warn">{text('命中提示警告', 'Warn on match')}</option>
                <option value="block">{text('命中阻断定稿', 'Block finalization')}</option>
              </select>
            )}
          </div>

          <div className="stage-rules-stages" role="group" aria-label={text('生效阶段', 'Active stages')}>
            <span className="stage-rules-stages-label">{text('生效阶段：', 'Stages:')}</span>
            {availableStages.map(stage => {
              const active = draft.stages.includes(stage)
              return (
                <button
                  key={stage}
                  type="button"
                  aria-pressed={active}
                  className={`stage-rules-stage-pill${active ? ' stage-rules-stage-pill--active' : ''}`}
                  onClick={() => toggleStage(stage)}
                >
                  {text(...STAGE_LABELS[stage])}
                </button>
              )
            })}
          </div>

          <textarea
            className="stage-rules-textarea"
            value={draft.content}
            onChange={e => setDraft(prev => ({ ...prev, content: e.target.value }))}
            placeholder={
              draft.kind === 'prompt'
                ? text('输入规则内容，例如：这是都市高武题材，正文中不要用古代元素', 'Enter prompt rule, e.g. Modern urban martial arts only; avoid archaic elements.')
                : text('输入禁用词，用换行、逗号或分号分隔，例如：在下，阁下，本座，客栈', 'Enter forbidden terms separated by newline, comma, or semicolon')
            }
          />

          <div className="stage-rules-actions">
            {draft.id && (
              <button
                type="button"
                className="stage-rules-btn"
                onClick={() => setDraft(makeEmptyDraft())}
              >
                {text('取消编辑', 'Cancel')}
              </button>
            )}
            <button
              type="button"
              className="stage-rules-btn stage-rules-btn--primary"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {draft.id ? text('更新规则', 'Update rule') : text('添加规则', 'Add rule')}
            </button>
          </div>
        </section>

        <section className="stage-rules-list" aria-label={text('规则列表', 'Rule list')}>
          {loading ? (
            <div className="stage-rules-empty">{text('正在读取规则…', 'Loading rules…')}</div>
          ) : rules.length === 0 ? (
            <div className="stage-rules-empty">
              {text('当前作品还没有设置任何创作规则。', 'No writing rules configured for this book yet.')}
            </div>
          ) : (
            rules.map(rule => (
              <article
                key={rule.id}
                className={`stage-rules-item${rule.enabled ? '' : ' stage-rules-item--disabled'}`}
              >
                <div className="stage-rules-item-head">
                  <div className="stage-rules-item-title">
                    <span>{rule.name || text('未命名规则', 'Untitled rule')}</span>
                    <span className="stage-rules-badge">
                      {rule.kind === 'prompt' ? text('AI 提示词规则', 'AI prompt') : text('禁用词硬校验', 'Forbidden words')}
                    </span>
                    {rule.kind === 'forbidden_words' && (
                      <span className={`stage-rules-badge${rule.severity === 'block' ? ' stage-rules-badge--block' : ''}`}>
                        {rule.severity === 'block' ? text('阻断', 'Block') : text('警告', 'Warn')}
                      </span>
                    )}
                    {rule.stages.map(stage => (
                      <span key={stage} className="stage-rules-badge">
                        {text(...STAGE_LABELS[stage])}
                      </span>
                    ))}
                  </div>
                  <div className="stage-rules-actions">
                    <button type="button" className="stage-rules-btn" onClick={() => openApplyPanel([rule.id])}>
                      {text('应用到其他书', 'Apply to books')}
                    </button>
                    <button type="button" className="stage-rules-btn" onClick={() => void handleToggle(rule)}>
                      {rule.enabled ? text('已启用', 'Enabled') : text('已停用', 'Disabled')}
                    </button>
                    <button type="button" className="stage-rules-btn" onClick={() => setDraft({ ...rule })}>
                      {text('编辑', 'Edit')}
                    </button>
                    <button
                      type="button"
                      className="stage-rules-btn stage-rules-btn--danger"
                      onClick={() => void handleDelete(rule.id)}
                    >
                      {text('删除', 'Delete')}
                    </button>
                  </div>
                </div>
                <div className="stage-rules-item-body">
                  {rule.kind === 'forbidden_words'
                    ? parseForbiddenTerms(rule.content).join('、')
                    : rule.content}
                </div>
              </article>
            ))
          )}
        </section>

        <section className="stage-rules-card" aria-label={text('禁用词试测', 'Test forbidden words')}>
          <div className="stage-rules-item-title">{text('禁用词快速试测', 'Quick forbidden-word check')}</div>
          <textarea
            className="stage-rules-textarea"
            value={sampleText}
            onChange={e => setSampleText(e.target.value)}
            placeholder={text('粘贴一段正文，实时检测是否命中已启用的禁用词规则…', 'Paste text here to test active forbidden-word rules…')}
          />
          {sampleText.trim().length > 0 && (
            <div className="stage-rules-hits">
              {sampleMatches.length === 0
                ? text('未命中任何已启用的禁用词。', 'No active forbidden words matched.')
                : sampleMatches
                    .map(m => text(`命中「${m.term}」×${m.count}（${m.severity === 'block' ? '阻断' : '警告'}）`, `Matched "${m.term}" ×${m.count} (${m.severity})`))
                    .join('；')}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
