import type { ReviewRevisionMaterials } from '../../../shared/review-revision-generation'
import type { ReviewRevisionMaterial } from '../chapter-materials'

// Extractive search only. Score names and rare phrases against the actual frozen prose,
// not against old summaries or chapter numbers. Never splice sentences into a new quotation.
function tokens(text: string) {
  const out = new Set<string>()
  for (const [run] of text.matchAll(/[\p{Script=Han}]{3,}|\d{2,}|[a-zA-Z]{4,}/gu)) {
    if (/^[a-zA-Z0-9]/.test(run)) out.add(run)
    else for (let i = 0; i <= run.length - 3; i++) out.add(run.slice(i, i + 3))
  }
  return out
}

export function retrieveHistory(frozen: ReviewRevisionMaterials, input: ReviewRevisionMaterial[]) {
  if (input.length < 32 || frozen.writingLanguage !== 'zh-CN' || frozen.recheck ||
    !['review-chapter', 'refine-from-review'].includes(frozen.operation)) return input
  const chapter = frozen.source.chapterNumber
  const plan = frozen.blueprints.find(b => b.chapterNumber === chapter)
  const focus = [plan?.title, plan?.keyEvents, ...(plan?.characters ?? []), ...frozen.authorInputs.map(a => a.text),
    frozen.confirmation?.content].filter(Boolean).join('\n')
  const query = frozen.source.content + '\n' + focus
  const terms = tokens(query)
  if (terms.size < 20 || /全书逐章|逐章(?:审|核|检查)|全部历史原文/.test(focus)) return input
  const boosted = tokens(focus)
  const names = (plan?.characters ?? []).filter(n => n.length >= 2)
  const cited = new Set<number>()
  for (const m of query.matchAll(/第\s*(\d+)(?:\s*[-至—～]\s*(\d+))?\s*章/g)) {
    const start = Number(m[1]), end = Number(m[2] ?? m[1])
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end - start > input.length || end < start) return input
    for (let i = start; i <= end; i++) cited.add(i)
  }
  const quotations = Array.from(query.matchAll(/[“「『《]([^”」』》\n]{6,100})[”」』》]/gu), m => m[1]!)
  const byId = new Map(frozen.history.map(h => [h.identity?.sourceId, h]))
  const keep = new Set<ReviewRevisionMaterial>()
  const counts = new Map<string, number>()
  const pool = input.flatMap(material => {
    const h = byId.get(material.identity.sourceId)
    if (!h || !h.source || !h.content.trim() || material.required || chapter - h.chapterNumber <= 5 ||
      cited.has(h.chapterNumber) || quotations.some(q => h.content.includes(q)) || material.identity.provenance !== 'finalized') {
      keep.add(material)
      return []
    }
    const hits = [...tokens(h.content)].filter(t => terms.has(t))
    for (const t of hits) counts.set(t, (counts.get(t) ?? 0) + 1)
    return [{ h, material, hits }]
  })
  const weight = (t:string) => Math.log((pool.length + 1) / (counts.get(t)! + 0.5)) * (boosted.has(t) ? 2 : 1)
  const ranked = pool.map(entry => {
    const score = entry.hits.reduce((s,t) => s + weight(t), 0) +
      names.filter(n => entry.h.content.includes(n)).length * 6
    return { ...entry, score }
  }).filter(e => e.score > 0).sort((a,b) => b.score - a.score || b.h.chapterNumber - a.h.chapterNumber)
  if (ranked.length < 8 || ranked[0]!.score < 12) return input

  // Include the strongest overall evidence plus the best independent match for each
  // named participant and rare, explicit author/blueprint anchors.
  const selected = new Set(ranked.slice(0, 16))
  for (const name of names) {
    const best = ranked.find(e => e.h.content.includes(name))
    if (best) selected.add(best)
  }
  for (const e of ranked) {
    if (e.hits.some(t => boosted.has(t) && counts.get(t) === 1 && !/^\d+$/.test(t))) selected.add(e)
  }
  const excerpts = new Map<ReviewRevisionMaterial, string>()
  for (const {h,material,hits} of selected) {
    keep.add(material)
    if (!hits.length) continue
    const lines = h.content.split(/\r?\n/).filter(s => s.trim())
    const matches = lines.map((line,i) => {
      const score = hits.reduce((s,t) => s + (line.includes(t) ? weight(t) : 0), 0)
      const name = names.some(n => line.includes(n))
      const critical = /约定|承诺|禁忌|代价|限制|身份|境界|突破|失去|死亡|归还/.test(line)
      return { i, score: score + (name ? 3 : 0) + (critical && (score || name) ? 6 : 0) }
    }).filter(m => m.score > 0).sort((a,b) => b.score - a.score || a.i - b.i)
    if (!matches.length) continue
    const indices = new Set<number>()
    for (const {i} of matches.slice(0, 4)) for (let j=i-1;j<=i+1;j++) indices.add(j)
    const parts:string[] = []
    let last = -2
    lines.forEach((line,i) => {
      if (!indices.has(i)) return
      if (last + 1 !== i) parts.push('【原文节选】')
      parts.push(line)
      last = i
    })
    const excerpt = parts.join('\n')
    if (excerpt.length < h.content.length) excerpts.set(material,material.text.replace(h.content,()=>excerpt))
  }
  return input.filter(m => keep.has(m)).map(m => excerpts.has(m) ? {...m,text:excerpts.get(m)!} : m)
}
