import type { StagePalette as PaletteMode } from '../../stores/navigation/stage-store'

export type PaletteGroup = 'stage' | 'chapter' | 'reference' | 'action'

export interface PaletteItem {
  id: string
  group: PaletteGroup
  label: string
  /** 右侧的说明，例如章节状态或阶段进度。 */
  meta?: string
  /** 章节号，用旧式数字显示，也用于按章号查找。 */
  chapter?: number
  keywords?: string
  run: () => void
}

/** 调用处不必为分组字面量写 as const。 */
export function paletteItem(group: PaletteGroup, item: Omit<PaletteItem, 'group'>): PaletteItem {
  return { ...item, group }
}

export const GROUP_ORDER: readonly PaletteGroup[] = ['stage', 'chapter', 'reference', 'action']
export const GROUP_LABELS: Record<PaletteGroup, [string, string]> = {
  stage: ['阶段', 'Stages'],
  chapter: ['章节', 'Chapters'],
  reference: ['作品资料', 'Reference'],
  action: ['操作', 'Actions'],
}

const squash = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, '')

/** 「3」「第3章」「第 3 章」「chapter 3」都指第 3 章。 */
export function chapterQuery(query: string): number | null {
  const match = /^(?:第|chapter|ch\.?)?(\d+)(?:章)?$/.exec(squash(query))
  return match ? Number(match[1]) : null
}

/**
 * 按输入过滤并排序。结果按分组顺序排列，与面板的分组显示一致，上下键才按看到的顺序移动；
 * 组内章号完全相同的章排最前，其次是标签以输入开头的项。
 */
export function filterPalette(items: readonly PaletteItem[], query: string, mode: PaletteMode): PaletteItem[] {
  const needle = squash(query)
  const number = chapterQuery(query)
  // Stable exact / prefix / substring buckets avoid repeatedly normalising
  // chapter titles in a sort comparator on each keystroke.
  const groups = new Map<PaletteGroup, PaletteItem[][]>()
  for (const group of GROUP_ORDER) groups.set(group, [[], [], []])
  for (const item of items) {
    if (mode === 'chapters' && item.group !== 'chapter') continue
    const buckets = groups.get(item.group)!
    if (!needle || (number !== null && item.chapter === number)) {
      buckets[0].push(item)
    } else if (squash(item.label).startsWith(needle)) {
      buckets[1].push(item)
    } else if (squash(`${item.label}${item.keywords ?? ''}`).includes(needle)) {
      buckets[2].push(item)
    }
  }
  return Array.from(groups.values()).flat(2)
}
