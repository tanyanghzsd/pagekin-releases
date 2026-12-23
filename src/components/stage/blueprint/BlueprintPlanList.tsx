import { memo, useEffect, useRef, useState } from 'react'
import { NotebookPen, Sparkle } from 'lucide-react'
import type { ChapterBlueprint } from '../../../services/workflows/directory-workflow'
import type { ChapterRow } from '../../../stores/navigation/stage-progress'
import { useLocaleStore } from '../../../stores/locale-store'
import { CHAPTER_PHASE_TEXT, CHAPTER_RUNNING_TEXT } from '../stage-text'
import { pluralEn } from '../../../shared/plural-en'

const PLAN_ROW_HEIGHT = 44
const PLAN_OVERSCAN = 8
const PLAN_VIRTUALIZE_THRESHOLD = 40

interface BlueprintPlanListProps {
  blueprints: readonly ChapterBlueprint[]
  rows: ReadonlyMap<number, ChapterRow>
  selectedIdx: number
  writableChapters: ReadonlySet<number>
  onSelect: (index: number) => void
}

interface PlanItemProps {
  blueprint: ChapterBlueprint
  row: ChapterRow | undefined
  index: number
  selected: boolean
  next: boolean
  text: (zhCNText: string, enUSText: string) => string
  onSelect: (index: number) => void
}

/** 单独记忆每一行：换章或改一章时，几百章的列表只重画变了的那几行。 */
const PlanItem = memo(function PlanItem({ blueprint, row, index, selected, next, text, onSelect }: PlanItemProps) {
  const status = row?.running ? 'running' : row?.phase ?? 'todo'
  return (
    <li>
      <button type="button" className="stage-bp-plan-item" aria-current={selected ? 'true' : undefined} onClick={() => onSelect(index)}>
        <span className="stage-bp-plan-no">{blueprint.chapterNumber}</span>
        <span className="stage-bp-plan-name">{blueprint.title || text('未命名', 'Untitled')}</span>
        <span className="stage-bp-plan-marks">
          {blueprint.userGuidance && <NotebookPen size={13} role="img" aria-label={text('有作者指导', 'Has author guidance')} />}
          {blueprint.notes && <Sparkle size={13} role="img" aria-label={text('有章节要点', 'Has chapter notes')} />}
        </span>
        <span className="stage-bp-plan-status" data-status={status} data-next={next || undefined}>
          {text(...(row?.running ? CHAPTER_RUNNING_TEXT : CHAPTER_PHASE_TEXT[row?.phase ?? 'todo']))}
        </span>
      </button>
    </li>
  )
})

/** 章节规划列表：章号、标题、有作者指导与要点的标记、正文进度。章数多时只挂载可视区行，避免几百章卡顿。 */
export default function BlueprintPlanList({ blueprints, rows, selectedIdx, writableChapters, onSelect }: BlueprintPlanListProps) {
  const text = useLocaleStore(s => s.text)
  const scrollerRef = useRef<HTMLElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(720)

  const virtualize = blueprints.length > PLAN_VIRTUALIZE_THRESHOLD

  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !virtualize) return
    const updateHeight = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight)
    }
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateHeight)
    observer.observe(el)
    return () => observer.disconnect()
  }, [virtualize])

  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !virtualize || selectedIdx < 0) return
    const itemTop = selectedIdx * PLAN_ROW_HEIGHT
    const itemBottom = itemTop + PLAN_ROW_HEIGHT
    const viewTop = el.scrollTop
    const viewBottom = viewTop + (el.clientHeight || viewportHeight)
    if (itemTop < viewTop) {
      el.scrollTop = Math.max(0, itemTop - PLAN_ROW_HEIGHT)
    } else if (itemBottom > viewBottom) {
      el.scrollTop = Math.max(0, itemBottom - (el.clientHeight || viewportHeight) + PLAN_ROW_HEIGHT)
    }
  }, [selectedIdx, virtualize, viewportHeight])

  const startIdx = virtualize
    ? Math.max(0, Math.floor(scrollTop / PLAN_ROW_HEIGHT) - PLAN_OVERSCAN)
    : 0
  const endIdx = virtualize
    ? Math.min(blueprints.length, Math.ceil((scrollTop + viewportHeight) / PLAN_ROW_HEIGHT) + PLAN_OVERSCAN)
    : blueprints.length

  const paddingTop = virtualize ? startIdx * PLAN_ROW_HEIGHT : 0
  const paddingBottom = virtualize ? Math.max(0, (blueprints.length - endIdx) * PLAN_ROW_HEIGHT) : 0
  const visibleBlueprints = virtualize ? blueprints.slice(startIdx, endIdx) : blueprints

  return (
    <aside
      ref={scrollerRef}
      className="stage-bp-plan"
      aria-label={text('章节规划', 'Chapter plan')}
      onScroll={virtualize ? e => setScrollTop(e.currentTarget.scrollTop) : undefined}
    >
      <div className="stage-bp-plan-top">{text(`${blueprints.length} 章`, `${blueprints.length} ${pluralEn(blueprints.length, 'chapter')}`)}</div>
      <ol
        className="stage-bp-plan-list"
        style={virtualize ? { paddingTop, paddingBottom } : undefined}
      >
        {visibleBlueprints.map((blueprint, offset) => {
          const index = startIdx + offset
          return (
            <PlanItem
              key={blueprint.chapterNumber}
              blueprint={blueprint}
              row={rows.get(blueprint.chapterNumber)}
              index={index}
              selected={index === selectedIdx}
              next={writableChapters.has(blueprint.chapterNumber)}
              text={text}
              onSelect={onSelect}
            />
          )
        })}
      </ol>
    </aside>
  )
}
