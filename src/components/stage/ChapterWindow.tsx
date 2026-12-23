import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Props<T> {
  items: readonly T[]
  rowHeight: number
  current: number
  itemKey: (item: T) => string | number
  children: (item: T, index: number) => ReactNode
  className?: string
  presentation?: boolean
  options?: boolean
}

// The parent scrolls. Measure the list origin inside it because group headers
// and the history introduction can wrap, and the palette has preceding groups.
export default function ChapterWindow<T>({ items, current, rowHeight, itemKey, children, className, options, presentation }: Props<T>) {
  const root = useRef<HTMLElement | null>(null)
  const [range, setRange] = useState(() => {
    const start = presentation ? Math.max(0, current - 24) : 0
    return { start, end: start + 32 }
  })
  const [focused, setFocused] = useState(-1)
  const count = items.length
  const large = count > 80
  useLayoutEffect(() => {
    const list = root.current
    const scroller = options ? list?.closest<HTMLElement>('[role=listbox]') : list?.parentElement
    if (!large || !list || !scroller) return
    const measure = () => {
      const top = scroller.getBoundingClientRect().top - list.getBoundingClientRect().top
      const start = Math.max(0, Math.floor(top / rowHeight) - 6)
      const end = Math.min(count, Math.ceil((top + scroller.clientHeight) / rowHeight) + 6)
      setRange(prev => prev.start === start && prev.end === end ? prev : { start, end })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    observer.observe(list)
    scroller.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', measure)
    }
  }, [count, large, options, rowHeight])

  // Keep the active descendant, keyboard focus and its Tab neighbours mounted
  // even when a scrollbar drag takes them outside the current viewport.
  const indices = new Set<number>()
  const add = (i: number) => { if (i >= 0 && i < count) indices.add(i) }
  for (let i = large ? range.start : 0; i < (large ? range.end : count); i++) add(i)
  if (large) {
    add(current)
    if (!options) {
      add(0)
      add(count - 1)
      if (focused >= 0) for (let i = focused - 1; i <= focused + 1; i++) add(i)
    }
  }
  const List = options ? 'div' : 'ol'
  return (
    <List ref={(node: HTMLElement | null) => { root.current = node }} role={presentation ? "presentation" : undefined} className={className}
      style={large ? { position: 'relative', height: count * rowHeight, flexShrink: 0, overflowAnchor: 'none' } : undefined}>
      {[...indices].sort((a, b) => a - b).map(index => {
        const item = items[index]
        const content = children(item, index)
        const style = large ? { position: 'absolute' as const, top: index * rowHeight, width: '100%', height: rowHeight } : undefined
        return options
          ? <div role="presentation" key={itemKey(item)} style={style}>{content}</div>
          : <li role={presentation ? 'listitem' : undefined} key={itemKey(item)} style={style} aria-posinset={index + 1} aria-setsize={count}
              onFocus={large ? () => setFocused(index) : undefined}>{content}</li>
      })}
    </List>
  )
}

