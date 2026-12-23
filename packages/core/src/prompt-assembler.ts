import type { PagekinCoreEngine } from './pagekin-engine.ts'

export interface PromptAssemblyRequest {
  projectId: string
  chapterNumber: number
  blueprintSummary: string
  maxKnowledgeChars?: number
  topK?: number
}

export interface AssembledPrompt {
  chapterNumber: number
  previousChapterEnding: string
  characters: Array<{ name: string; role: string; state: string }>
  knowledgeSnippets: Array<{ fileName: string; text: string; score: number }>
  omittedReasons: string[]
}

/**
 * Fast, budget-aware chapter prompt assembler.
 *
 * Guarantees Chapter-N timeline isolation: never retrieves finalized chapters
 * with `chapter_number >= N` so the model cannot leak future plot events when
 * rewriting or filling in earlier chapters.
 */
export async function assembleChapterPrompt(
  engine: PagekinCoreEngine,
  req: PromptAssemblyRequest,
): Promise<AssembledPrompt> {
  const maxKnowledgeChars = req.maxKnowledgeChars ?? 2400
  const topK = req.topK ?? 5

  // 1. Fetch all project chapters strictly before chapterNumber (no future leaks)
  const allChapters = engine.chapters.listByProject(req.projectId, false)
  const futureDocIds: string[] = []
  let prevEnding = ''

  for (const ch of allChapters) {
    if (ch.chapter_number >= req.chapterNumber) {
      futureDocIds.push(`chapter:${ch.id}`)
    } else if (ch.chapter_number === req.chapterNumber - 1 && ch.content.length > 0) {
      prevEnding = ch.content.slice(-800)
    }
  }

  // 2. Fetch character roster
  const characters = engine.characters.listByProject(req.projectId).map(c => ({
    name: c.name,
    role: c.role,
    state: c.current_state,
  }))

  // 3. Concurrent-read KB retrieval excluding current & future chapters
  const rawHits = req.blueprintSummary.trim()
    ? await engine.searchKnowledge(req.blueprintSummary, {
        topK,
        excludedDocumentIds: futureDocIds,
      })
    : []

  const knowledgeSnippets: Array<{ fileName: string; text: string; score: number }> = []
  const omittedReasons: string[] = []
  let usedChars = 0

  for (const hit of rawHits) {
    if (usedChars + hit.text.length > maxKnowledgeChars) {
      omittedReasons.push(`budget:${hit.fileName}`)
      continue
    }
    usedChars += hit.text.length
    knowledgeSnippets.push({ fileName: hit.fileName, text: hit.text, score: hit.score })
  }

  return {
    chapterNumber: req.chapterNumber,
    previousChapterEnding: prevEnding,
    characters,
    knowledgeSnippets,
    omittedReasons,
  }
}
