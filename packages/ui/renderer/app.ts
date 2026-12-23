import { CodeMirrorProseTracker, createTypedRpcClient } from '../src/editor-bindings.ts'

declare global {
  interface Window {
    aiNovelAPI: {
      invoke(channel: string, ...args: unknown[]): Promise<unknown>
    }
  }
}

const session = { projectId: 'default-book', leaseId: 'local-session' }
const rpc = createTypedRpcClient(window.aiNovelAPI, () => session)
const tracker = new CodeMirrorProseTracker('')

async function bootstrap() {
  await window.aiNovelAPI.invoke('session:activate', session)
  await rpc.call('project:create', { id: session.projectId, title: '默认作品' })
  await rpc.call('chapter:upsert', {
    id: 'ch-1',
    chapterNumber: 1,
    title: '第一章 初入乌坦城',
    content: '',
    status: 'drafting',
  })

  const editor = document.getElementById('editor') as HTMLTextAreaElement
  const wordCountEl = document.getElementById('wordCount')!
  const titleEl = document.getElementById('chapterTitle') as HTMLInputElement
  const searchQueryEl = document.getElementById('searchQuery') as HTMLInputElement
  const searchResultsEl = document.getElementById('searchResults')!

  editor.addEventListener('input', () => {
    const count = tracker.reset(editor.value)
    wordCountEl.textContent = `字数: ${count}`
  })

  document.getElementById('saveBtn')!.addEventListener('click', async () => {
    await rpc.call('chapter:upsert', {
      id: 'ch-1',
      chapterNumber: 1,
      title: titleEl.value,
      content: editor.value,
      status: 'drafting',
    })
  })

  document.getElementById('finalizeBtn')!.addEventListener('click', async () => {
    await rpc.call('chapter:save-draft', { chapterId: 'ch-1', content: editor.value })
    const res = await rpc.call<{ chapterId: string }, { wordCount: number }>('chapter:finalize', { chapterId: 'ch-1' })
    wordCountEl.textContent = `已定稿 · 字数: ${res.wordCount}`
  })

  document.getElementById('searchBtn')!.addEventListener('click', async () => {
    const hits = await rpc.call<{ query: string; topK: number }, Array<{ fileName: string; score: number; text: string }>>(
      'kb:search',
      { query: searchQueryEl.value, topK: 5 },
    )
    searchResultsEl.textContent = hits.length
      ? hits.map(h => `[${h.fileName}] (score=${h.score.toFixed(3)}) ${h.text}`).join('\n')
      : '无匹配结果'
  })
}

void bootstrap()
