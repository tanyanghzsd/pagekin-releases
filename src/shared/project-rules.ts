import type { WritingLanguage } from './writing-language'

/** 作品创作规则类型：AI 提示词规则 / 禁用词硬校验 */
export type ProjectRuleKind = 'prompt' | 'forbidden_words'

/** 禁用词命中时的处理级别 */
export type ProjectRuleSeverity = 'warn' | 'block'

/** 规则可生效的创作阶段 */
export const PROJECT_RULE_STAGES = [
  'architecture',
  'blueprint',
  'drafting',
  'review',
  'refinement',
  'finalization',
] as const

export type ProjectRuleStage = typeof PROJECT_RULE_STAGES[number]

export const PROMPT_RULE_STAGES: readonly ProjectRuleStage[] = [
  'architecture',
  'blueprint',
  'drafting',
  'review',
  'refinement',
]

export const FORBIDDEN_WORD_RULE_STAGES: readonly ProjectRuleStage[] = [
  'drafting',
  'review',
  'refinement',
  'finalization',
]

export function defaultStagesForRuleKind(kind: ProjectRuleKind): ProjectRuleStage[] {
  return kind === 'forbidden_words'
    ? ['review', 'finalization']
    : ['drafting', 'review', 'refinement']
}

export interface ProjectRule {
  id: string
  name: string
  kind: ProjectRuleKind
  enabled: boolean
  /** kind='prompt' 时为规则正文；kind='forbidden_words' 时为分隔的禁用词列表 */
  content: string
  severity: ProjectRuleSeverity
  stages: ProjectRuleStage[]
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type ProjectRuleDraft = Omit<ProjectRule, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string
}

export interface ForbiddenWordMatch {
  ruleId: string
  ruleName: string
  term: string
  severity: ProjectRuleSeverity
  count: number
  positions: number[]
}

const TERM_SEPARATOR = /[\r\n,，;；]+/u

/** 将禁用词文本拆分为去重后的词条列表。 */
export function parseForbiddenTerms(content: string): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const raw of content.split(TERM_SEPARATOR)) {
    const term = raw.trim()
    if (!term) continue
    const dedupeKey = term.toLowerCase()
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    terms.push(term)
  }
  return terms
}

function ruleAppliesToStage(rule: ProjectRule, stage?: ProjectRuleStage): boolean {
  if (!stage) return true
  const stages = rule.stages.length > 0 ? rule.stages : defaultStagesForRuleKind(rule.kind)
  return stages.includes(stage)
}

/** 对正文执行禁用词硬校验，返回每条命中词的次数与位置。 */
export function findForbiddenWordMatches(
  text: string,
  rules: readonly ProjectRule[],
  stage?: ProjectRuleStage,
): ForbiddenWordMatch[] {
  if (!text) return []
  const loweredText = text.toLowerCase()
  const matches: ForbiddenWordMatch[] = []

  for (const rule of rules) {
    if (!rule.enabled || rule.kind !== 'forbidden_words') continue
    if (!ruleAppliesToStage(rule, stage)) continue
    for (const term of parseForbiddenTerms(rule.content)) {
      const needle = term.toLowerCase()
      const positions: number[] = []
      let fromIndex = 0
      while (fromIndex <= loweredText.length - needle.length) {
        const hit = loweredText.indexOf(needle, fromIndex)
        if (hit === -1) break
        positions.push(hit)
        fromIndex = hit + Math.max(1, needle.length)
      }
      if (positions.length > 0) {
        matches.push({
          ruleId: rule.id,
          ruleName: rule.name,
          term,
          severity: rule.severity,
          count: positions.length,
          positions,
        })
      }
    }
  }
  return matches
}

/** 将启用的 AI 提示词规则格式化为可注入 Prompt 的段落；无有效规则时返回空串。 */
export function formatPromptRulesSection(
  rules: readonly ProjectRule[],
  language: WritingLanguage = 'zh-CN',
  stage?: ProjectRuleStage,
): string {
  const active = rules
    .filter(rule => rule.enabled && rule.kind === 'prompt' && rule.content.trim().length > 0 && ruleAppliesToStage(rule, stage))
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (active.length === 0) return ''

  const isEn = language === 'en-US'
  const header = isEn ? '[Project Writing Rules]' : '【作品创作规则】'
  const lines = active.map(rule => {
    const title = rule.name.trim()
    const body = rule.content.trim()
    return title ? `- ${title}：${body}` : `- ${body}`
  })
  return `${header}\n${lines.join('\n')}`
}

/** 将当前阶段生效的禁用词规则转为 AI 避坑提示（用于写稿 / 修订阶段）。 */
export function formatForbiddenWordsRuleGuidance(
  rules: readonly ProjectRule[],
  language: WritingLanguage = 'zh-CN',
  stage?: ProjectRuleStage,
): string {
  const active = rules
    .filter(rule => rule.enabled && rule.kind === 'forbidden_words' && ruleAppliesToStage(rule, stage))
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const terms: string[] = []
  const seen = new Set<string>()
  for (const rule of active) {
    for (const term of parseForbiddenTerms(rule.content)) {
      const key = term.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        terms.push(term)
      }
    }
  }
  if (terms.length === 0) return ''
  return language === 'en-US'
    ? `[Forbidden Terms — Do Not Use]\nAvoid or replace these terms in prose: ${terms.join(', ')}`
    : `【禁用词硬约束｜禁止使用】\n正文中严禁出现以下词语或符号，请改用具体动作、对话或白描替代：${terms.join('、')}`
}

/** 在审稿阶段把命中的禁用词交给审稿模型，确保输出为可被修订阶段自动修复的审稿项。 */
export function formatForbiddenWordsReviewInstruction(
  matches: readonly ForbiddenWordMatch[],
  language: WritingLanguage = 'zh-CN',
): string {
  if (matches.length === 0) return ''
  const summary = matches
    .map(m => `${m.term} (×${m.count}, ${m.severity})`)
    .join('、')
  if (language === 'en-US') {
    return `[Forbidden-Word Check Hits]\nThe deterministic check found these forbidden terms in the draft: ${summary}. Report each occurrence as an error or warning item with a verbatim quote from the draft and a concrete replacement suggestion so the revision step can fix them.`
  }
  return `【禁用词硬校验命中项｜必须列入审稿问题】\n程序已在待审正文中检测到以下禁用词命中：${summary}。请逐一在审稿报告中列为 error（阻断级）或 warning（警告级），提供原文逐字 quote 锚点与去 AI 味替代表达，以便后续修订阶段自动修改。`
}

export interface GenericAliasMatch {
  term: string
  count: number
}

const GENERIC_ALIAS_ROLE_PATTERN = /[\u4e00-\u9fa5]{1,4}(?:队友|同窗|新生|阔少|女将|女弟子|男弟子|弟子|青年|少年|少女|老者|老头|老汉|老妇|管事|掌柜|伙计|教习|执事|长老|护卫|侍卫|汉子|大汉|男子|女子|书生|小二|妇人|黑衣人|蒙面人)/gu
const GENERIC_ALIAS_EXCLUDES = new Set([
  '的弟子', '的队友', '的同窗', '的青年', '的少年', '的少女', '的老者', '的掌柜', '的教习', '的执事', '的宗师', '的武者',
  '众弟子', '众同窗', '众教习', '老弟子', '新弟子', '内门弟子', '外门弟子', '亲传弟子', '真传弟子', '女弟子', '男弟子',
  '大宗师', '老宗师', '副掌柜', '大掌柜', '小伙计', '店小二',
])
const GENERIC_ALIAS_PREFIXES = ['这', '那', '那名', '这名', '一名', '几个', '数名', '几名', '众', '所有', '其余', '其他', '两个', '两名', '三个', '三名', '四个', '五个', '那个', '这个', '身旁', '旁边', '面前', '眼前', '身后', '头前', '对面的', '为首']

/** 扫描正文中（对话引号外）高频出现的功能性/外貌泛称，用于审稿阶段预警未实名配角。 */
export function findGenericRoleAliasMatches(text: string, minCount = 3): GenericAliasMatch[] {
  if (!text) return []
  const narration = text.replace(/“[^”]*”|"[^"]*"/gu, '')
  const counts = new Map<string, number>()
  for (const match of narration.matchAll(GENERIC_ALIAS_ROLE_PATTERN)) {
    const term = match[0]
    if (GENERIC_ALIAS_EXCLUDES.has(term) || GENERIC_ALIAS_PREFIXES.some(prefix => term.startsWith(prefix))) continue
    counts.set(term, (counts.get(term) ?? 0) + 1)
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([term, count]) => ({ term, count }))
}

/** 将疑似未实名泛称注入审稿指令，提示审稿模型核查并要求补全姓名或统一称谓。 */
export function formatGenericAliasReviewInstruction(
  matches: readonly GenericAliasMatch[],
  language: WritingLanguage = 'zh-CN',
): string {
  if (matches.length === 0) return ''
  const summary = matches.map(m => `${m.term} (×${m.count})`).join('、')
  if (language === 'en-US') {
    return `[Unnamed Role Alias Warning]\nThe deterministic check found repeated generic role labels in narration: ${summary}. Verify whether these refer to recurring or already-named characters; if so, report them as warning items and require replacing them with formal character names.`
  }
  return `【未实名泛称预警｜请核查称谓一致性】\n程序在待审正文旁白中检测到以下高频功能性/外貌泛称：${summary}。请核查它们是否属于已有姓名（如已入卡角色）或戏份较多应起正式姓名的配角；若属实，请在审稿报告中列为 warning，给出逐字 quote 锚点并要求替换为正式姓名。`
}

export interface HardConsistencyViolation {
  category: string
  quote: string
  reason: string
}

const CORE_CHARACTER_NAMES = [
  '沈平', '沈念', '陆苍', '顾红绫', '戚武安', '宋怀', '胡峥', '秦横', '钱多福', '林子轩',
  '苏清浅', '江阔', '周衍', '裴苍山', '韩铁', '严铮', '赵严', '葛明', '钟岳', '陈敬',
  '孙长顺', '许烈', '姜澜', '曹顺', '卫恪', '白薇', '唐婉', '霍青', '谢明远', '杜若兰',
  '晏玄龄', '纪铮', '魏镇岳', '萧靖川', '刘秉文', '公孙烈', '林重霄', '司徒衡', '桑九通',
  '烬渊', '枯荣', '韩震', '闻人烈', '狄承业', '岑伯安', '岳沧溟', '燕惊鸿', '嵇伯渊',
  '嵇清韵', '辛晚棠', '涂百川', '拓跋鸢', '段青锋', '周砚秋', '焦三舌', '荀长风',
]

const FORBIDDEN_GEOGRAPHY_TERMS = [
  '神京府学', '神京贫民巷', '神京城南贫民巷', '神京柳树胡同',
  '中都皇城', '中都密库', '南直隶镇海武院', '中州省衙', '中州总督',
]

const REVERTED_NAMED_ALIASES = [
  '寒门刀客', '朝廷老牌武圣', '护城妖植', '逃跑江湖画师', '江湖画师',
  '留守副山长', '妖城主', '行省首席幕僚', '武院掌权者', '传奇师兄', '异院武圣长辈',
]

/** 本地毫秒级一致性硬检：拦截叠词人名、地理穿帮、核心人设矛盾及已实名泛称回退。 */
export function findHardConsistencyViolations(text: string): HardConsistencyViolation[] {
  if (!text) return []
  const results: HardConsistencyViolation[] = []
  const paragraphs = text.split(/\r?\n/u).filter(Boolean)

  for (const name of CORE_CHARACTER_NAMES) {
    const doubled = `${name}${name}`
    const hit = paragraphs.find(p => p.includes(doubled))
    if (hit) {
      results.push({
        category: '叠词人名拼接',
        quote: hit.slice(0, 120),
        reason: `出现重复拼接人名「${doubled}」，必须改为「${name}」。`,
      })
    }
  }

  for (const term of FORBIDDEN_GEOGRAPHY_TERMS) {
    const hit = paragraphs.find(p => p.includes(term))
    if (hit) {
      results.push({
        category: '地理设定穿帮',
        quote: hit.slice(0, 120),
        reason: `出现已废止的旧地理称谓「${term}」（主角出身江南临江府，首都为神京），必须修正。`,
      })
    }
  }

  for (const p of paragraphs) {
    if (p.includes('陆苍')) {
      const m = p.match(/负手|背着手|双掌|伸出双手|抱拳|陆教习|陆院长|陆山长/u)
      if (m) {
        results.push({
          category: '陆苍人设冲突',
          quote: p.slice(0, 120),
          reason: `陆苍为断左臂的镇海武院副院长，同段出现违规词「${m[0]}」，必须改为独臂动作或「陆副院长」。`,
        })
      }
    }
    if (p.includes('胡峥')) {
      const m = p.match(/肥脸|肥肉|肥胖|胖子|肥硕/u)
      if (m) {
        results.push({
          category: '胡峥外貌冲突',
          quote: p.slice(0, 120),
          reason: `胡峥体型精干带痞气（非胖子），同段出现「${m[0]}」，必须删除或改写。`,
        })
      }
    }
    if (p.includes('戚武安')) {
      const m = p.match(/战死|马革裹尸|现身兵部/u)
      if (m) {
        results.push({
          category: '戚武安去向冲突',
          quote: p.slice(0, 120),
          reason: `戚武安硬设定为「孤身入东海归墟眼下落不明」，同段出现「${m[0]}」属硬伤。`,
        })
      }
    }
    if (p.includes('宋怀') && p.includes('师徒')) {
      results.push({
        category: '宋怀关系冲突',
        quote: p.slice(0, 120),
        reason: '宋怀非沈平师父，严禁与沈平合称「师徒」，应改为「一老一少」或「前辈」。',
      })
    }
  }

  for (const alias of REVERTED_NAMED_ALIASES) {
    const hit = paragraphs.find(p => p.includes(alias))
    if (hit) {
      results.push({
        category: '已实名泛称回退',
        quote: hit.slice(0, 120),
        reason: `该角色已有正式实名，旁白严禁回退使用泛称「${alias}」。`,
      })
    }
  }

  return results.slice(0, 8)
}

export function formatHardConsistencyInstruction(
  violations: readonly HardConsistencyViolation[],
  language: WritingLanguage = 'zh-CN',
): string {
  if (violations.length === 0) return ''
  const lines = violations.map((v, i) => `${i + 1}. [${v.category}] ${v.reason}（片段：${v.quote}）`).join('\n')
  if (language === 'en-US') {
    return `[Hard Consistency Violations Detected]\nThe deterministic checker found the following hard continuity/naming violations that MUST be reported as error items in your review output:\n${lines}`
  }
  return `【硬性一致性违规警报｜必须列为 error 打回精修】\n程序在待审正文中检测到以下确定性硬伤，请在审稿报告中全部列为 error（附精确单句 quote）并要求精修：\n${lines}`
}
