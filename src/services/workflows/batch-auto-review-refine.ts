import type { Locale } from '../../i18n/types'
import { countDraftUnits } from '../../shared/draft-units'
import type { DraftStatus } from '../../shared/draft-status'
import {
  createHumanConfirmedReviewSnapshot,
  hasIncludedReviewItems,
  serializeHumanConfirmedReviewSnapshot,
  type HumanConfirmedReviewItem,
} from '../../shared/human-confirmed-review'
import type { ExpectedDraftSource, ProjectSessionContext } from '../../shared/ipc-channels'
import { findForbiddenWordMatches, type ProjectRule } from '../../shared/project-rules'
import { formatResourceUri } from '../../shared/project-paths'
import { sameProjectPathKey } from '../../shared/project-session-context'
import { parseReviewGenerationResult } from '../../shared/review-generation-report'
import type { StepCallbacks, WorkflowContext, WorkflowStep } from '../../stores/workflow-store'
import { ipc } from '../ipc-client'
import type { ChapterInfo, FrozenDraftSourceIdentity } from './chapter-workflow'
import { RefineDraftCommand } from './commands/refine-draft.command'
import { RefineFromReviewCommand } from './commands/refine-from-review.command'
import { ReviewChapterCommand } from './commands/review-chapter.command'

interface AutoReviewRefineParams {
  projectPath: string
  projectSession: ProjectSessionContext
  chapterNumber: number
  chapterInfo: ChapterInfo
  draftId: number
  draftVersion: number
  draftPath: string
  draftContent: string
  uiLocale: Locale
  step: WorkflowStep
  context: WorkflowContext
  callbacks: StepCallbacks
}

interface AutoReviewRefineResult {
  draftId: number
  draftPath: string
  draftContent: string
}

interface SavedReviewPayload {
  summary?: string
  items?: Array<{
    category?: unknown
    severity?: unknown
    description?: unknown
    quote?: unknown
    findingId?: unknown
    goalId?: unknown
    stableFactKey?: unknown
    sourceChapter?: unknown
  }>
}

function text(locale: Locale, zh: string, en: string): string {
  return locale === 'en-US' ? en : zh
}

/** 解析已落库的审稿报告（兼容 buildReviewGenerationReport 落盘格式与原始 JSON）。 */
export function parseSavedReviewItems(content: string): { summary: string; items: HumanConfirmedReviewItem[] } {
  let raw: SavedReviewPayload | null = null
  try {
    raw = JSON.parse(content) as SavedReviewPayload
  } catch {
    const parsed = parseReviewGenerationResult(content)
    raw = parsed as unknown as SavedReviewPayload
  }
  if (!raw || !Array.isArray(raw.items)) {
    throw new Error('BATCH_AUTO_REVIEW_REPORT_INVALID')
  }
  const items: HumanConfirmedReviewItem[] = []
  for (const item of raw.items) {
    const sev = typeof item?.severity === 'string' ? item.severity.trim() : ''
    if (sev !== 'error' && sev !== 'warning') continue
    const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : '审稿建议'
    const description = typeof item.description === 'string' && item.description.trim() ? item.description.trim() : ''
    if (!description) continue
    items.push({
      category,
      severity: sev,
      description,
      ...(typeof item.quote === 'string' ? { quote: item.quote } : {}),
      ...(typeof item.findingId === 'string' && item.findingId.trim() ? { findingId: item.findingId.trim() } : {}),
      ...(typeof item.goalId === 'string' && item.goalId.trim() ? { goalId: item.goalId.trim() } : {}),
      ...(typeof item.stableFactKey === 'string' && item.stableFactKey.trim() ? { stableFactKey: item.stableFactKey.trim() } : {}),
      ...(typeof item.sourceChapter === 'number' && Number.isSafeInteger(item.sourceChapter) && item.sourceChapter > 0
        ? { sourceChapter: item.sourceChapter }
        : {}),
      decision: 'apply',
      origin: 'ai',
    })
  }
  return {
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    items,
  }
}

/** 全自动模式下，任何在审稿、修订或定稿阶段启用的 block 级禁用词都必须在定稿前清零。 */
export function findAutoBlockedTerms(content: string, rules: readonly ProjectRule[]) {
  const activeForAuto = rules.filter(r =>
    r.enabled
    && r.kind === 'forbidden_words'
    && r.severity === 'block'
    && (r.stages.length === 0 || r.stages.some(s => s === 'review' || s === 'refinement' || s === 'finalization')),
  )
  return findForbiddenWordMatches(content, activeForAuto)
}

async function mergeLatestPendingRevision(params: {
  projectPath: string
  projectSession: ProjectSessionContext
  draftId: number
  expectedDraftContent: string
  mergedContent: string
}): Promise<{ targetDraftId: number; version: number; draftPath: string }> {
  const pending = await ipc.invokeWithProjectSession(
    params.projectSession,
    'db:revision-get-pending',
    params.draftId,
    params.projectPath,
  )
  const latest = pending.at(-1)
  if (!latest) throw new Error('BATCH_AUTO_REVISION_NOT_FOUND')

  const mergeRes = await ipc.invokeWithProjectSession(
    params.projectSession,
    'db:revision-merge',
    {
      revisionId: latest.id,
      targetDraftId: params.draftId,
      expectedDraftContent: params.expectedDraftContent,
      mergedContent: params.mergedContent,
      wordCount: countDraftUnits(params.mergedContent),
    },
    params.projectPath,
  )
  if (!mergeRes.success || !mergeRes.receipt) {
    throw new Error(mergeRes.error || 'BATCH_AUTO_REVISION_MERGE_FAILED')
  }
  return {
    targetDraftId: mergeRes.receipt.targetDraftId,
    version: mergeRes.receipt.version,
    draftPath: formatResourceUri({ kind: 'draft', id: mergeRes.receipt.targetDraftId }),
  }
}

/**
 * 批量全自动流程中的「审稿 → 全部采纳修稿 → 禁用词硬校验（命中阻断词时自动重修 1 次）」。
 */
async function syncOpenDraftTabAfterMerge(
  projectPath: string,
  draftPath: string,
  draftId: number,
  content: string,
): Promise<void> {
  try {
    const { useEditorStore } = await import('../../stores/editor-store')
    useEditorStore.setState(state => ({
      tabs: state.tabs.map(tab => (
        tab.type === 'chapter'
        && sameProjectPathKey(tab.projectKey, projectPath)
        && (tab.filePath === draftPath || tab.draftId === draftId)
        && !tab.dirty
          ? {
            ...tab,
            filePath: draftPath,
            draftId,
            draftStatus: 'revised',
            content,
            savedContent: content,
          }
          : tab
      )),
    }))
  } catch {
    // Editor tab is an optional UI projection; SQLite remains the source of truth.
  }
}

export async function runBatchAutoReviewAndRefine(params: AutoReviewRefineParams): Promise<AutoReviewRefineResult> {
  const { projectPath, projectSession, chapterNumber, uiLocale, step, context, callbacks } = params
  let currentDraftId = params.draftId
  let currentVersion = params.draftVersion
  let currentStatus: DraftStatus = 'draft'
  let currentDraftPath = params.draftPath
  let currentContent = params.draftContent

  callbacks.log(text(uiLocale, `第${chapterNumber}章：开始自动审稿…`, `Chapter ${chapterNumber}: starting auto review…`))
  callbacks.setProgress(60)

  const reviewSource: ExpectedDraftSource = {
    id: currentDraftId,
    chapterNumber,
    version: currentVersion,
    status: currentStatus,
    content: currentContent,
  }
  const frozenSource: FrozenDraftSourceIdentity = {
    id: currentDraftId,
    chapterNumber,
    version: currentVersion,
    status: currentStatus,
    contentRevision: currentVersion,
  }

  const reviewContext: WorkflowContext = {
    ...context,
    mainGenerationRootHandle: undefined,
    mainGenerationRunHandle: undefined,
  }

  await new ReviewChapterCommand({
    draftPath: currentDraftPath,
    draftContent: currentContent,
    sourceDraft: frozenSource,
    chapterNumber,
  }).execute({ step, context: reviewContext, callbacks })

  const latestReview = await ipc.invokeWithProjectSession(
    projectSession,
    'db:review-get-latest',
    currentDraftId,
    projectPath,
  )
  if (!latestReview) {
    throw new Error('BATCH_AUTO_REVIEW_REPORT_MISSING')
  }

  const { summary, items } = parseSavedReviewItems(latestReview.content)
  if (items.length > 0) {
    const cycle = await ipc.invokeWithProjectSession(
      projectSession,
      'db:review-cycle-get',
      latestReview.id,
      projectPath,
    ).catch(() => null)
    const normalizedItems = cycle?.cycleId
      ? items
      : items.map(({ findingId: _ignored, ...rest }) => rest)

    const snapshot = createHumanConfirmedReviewSnapshot({
      sourceReviewId: latestReview.id,
      sourceDraft: reviewSource,
      ...(cycle?.cycleId ? { cycleId: cycle.cycleId } : {}),
      summary,
      authorGuidance: '',
      items: normalizedItems,
    })

    if (!snapshot || !hasIncludedReviewItems(snapshot)) {
      throw new Error('BATCH_AUTO_REVIEW_SNAPSHOT_INVALID')
    }

    callbacks.log(text(
      uiLocale,
      `第${chapterNumber}章：审稿发现 ${items.length} 条问题，全部采纳并自动修稿…`,
      `Chapter ${chapterNumber}: applying all ${items.length} review item(s) for auto revision…`,
    ))
    callbacks.setProgress(72)

    const reviewIndex = await ipc.invokeWithProjectSession(
      projectSession,
      'db:review-next-index',
      currentDraftId,
      projectPath,
    )
    const created = await ipc.invokeWithProjectSession(
      projectSession,
      'db:review-create',
      {
        baseDraftId: currentDraftId,
        reviewIndex,
        content: serializeHumanConfirmedReviewSnapshot(snapshot),
        expectedSource: reviewSource,
      },
      projectPath,
    )
    if (!created.success || !created.id) {
      throw new Error(created.error || 'BATCH_AUTO_REVIEW_CONFIRM_FAILED')
    }

    const revisedText = await new RefineFromReviewCommand({
      draftPath: currentDraftPath,
      draftContent: currentContent,
      sourceDraft: frozenSource,
      chapterNumber,
      reviewSourceId: created.id,
      confirmedReviewContent: serializeHumanConfirmedReviewSnapshot(snapshot),
    }).execute({ step, context: reviewContext, callbacks })

    const merged = await mergeLatestPendingRevision({
      projectPath,
      projectSession,
      draftId: currentDraftId,
      expectedDraftContent: currentContent,
      mergedContent: revisedText,
    })
    currentDraftId = merged.targetDraftId
    currentVersion = merged.version
    currentStatus = 'revised'
    currentDraftPath = merged.draftPath
    currentContent = revisedText
    await syncOpenDraftTabAfterMerge(projectPath, currentDraftPath, currentDraftId, currentContent)
  } else {
    callbacks.log(text(
      uiLocale,
      `第${chapterNumber}章：审稿未发现需修改项，跳过修稿。`,
      `Chapter ${chapterNumber}: no review issues to fix; skipping revision.`,
    ))
  }

  // 定稿前禁用词硬校验：命中阻断级禁用词时自动重修 1 次，仍不通过则暂停报错
  const rules = await ipc.invokeWithProjectSession(projectSession, 'db:project-rule-list', projectPath).catch(() => [])
  let blocked = findAutoBlockedTerms(currentContent, rules)
  if (blocked.length > 0) {
    const terms = blocked.map(m => m.term).join('、')
    callbacks.log(text(
      uiLocale,
      `第${chapterNumber}章仍命中阻断级禁用词（${terms}），正在自动重修 1 次…`,
      `Chapter ${chapterNumber} still hits blocked terms (${terms}); retrying auto revision once…`,
    ))
    callbacks.setProgress(84)

    const retryPrompt = text(
      uiLocale,
      `正文仍命中以下阻断级禁用词或禁用符号：${terms}。请在不改变任何剧情事实、人物关系与对话的前提下，将它们全部替换为具体的动作、神态或白描。`,
      `The draft still contains blocked terms: ${terms}. Replace all of them with concrete actions or plain prose without changing any plot facts or dialogue.`,
    )
    const retryContext: WorkflowContext = {
      ...context,
      mainGenerationRootHandle: undefined,
      mainGenerationRunHandle: undefined,
    }
    const retriedText = await new RefineDraftCommand({
      draftPath: currentDraftPath,
      draftContent: currentContent,
      sourceDraft: {
        id: currentDraftId,
        chapterNumber,
        version: currentVersion,
        status: currentStatus,
        contentRevision: currentVersion,
      },
      chapterNumber,
      chapterInfo: params.chapterInfo,
      userRefinePrompt: retryPrompt,
    }).execute({ step, context: retryContext, callbacks })

    const mergedRetry = await mergeLatestPendingRevision({
      projectPath,
      projectSession,
      draftId: currentDraftId,
      expectedDraftContent: currentContent,
      mergedContent: retriedText,
    })
    currentDraftId = mergedRetry.targetDraftId
    currentVersion = mergedRetry.version
    currentStatus = 'revised'
    currentDraftPath = mergedRetry.draftPath
    currentContent = retriedText
    await syncOpenDraftTabAfterMerge(projectPath, currentDraftPath, currentDraftId, currentContent)

    blocked = findAutoBlockedTerms(currentContent, rules)
    if (blocked.length > 0) {
      const stillTerms = blocked.map(m => m.term).join('、')
      throw new Error(text(
        uiLocale,
        `第${chapterNumber}章经自动重修 1 次后仍命中阻断级禁用词（${stillTerms}），已暂停，请手动处理。`,
        `Chapter ${chapterNumber} still contains blocked terms (${stillTerms}) after 1 automatic retry. Paused for manual review.`,
      ))
    }
  }

  return {
    draftId: currentDraftId,
    draftPath: currentDraftPath,
    draftContent: currentContent,
  }
}
