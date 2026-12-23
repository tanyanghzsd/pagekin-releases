import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { markDelta, measuredPost, recordUsage } from '../context-metrics'

let root = ''
vi.mock('../../services/app-data-locator', () => ({ getGlobalDataRoot: () => root }))
afterEach(async () => {
  vi.unstubAllGlobals()
  if (root) await rm(root, { recursive: true, force: true })
})
it('logs only numeric telemetry and distinguishes cache misses from unknown usage', async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'context-metrics-'))
  await mkdir(path.join(root, 'logs'))
  vi.stubGlobal('fetch', async () => new Response())
  const request = await measuredPost('https://example.invalid', { body: '秘密' })
  markDelta(request, false)
  markDelta(request, true)
  recordUsage(request, { prompt_tokens: 50, completion_tokens: 9, prompt_tokens_details: { cached_tokens: 0 } })
  recordUsage(request, { prompt_tokens: 1 })
  await vi.waitFor(async () => {
    const line = await readFile(path.join(root, 'logs/context-metrics.jsonl'), 'utf8')
    expect(line).not.toContain('秘密')
    expect(JSON.parse(line)).toMatchObject({ bytes: 6, input: 50, output: 9, cached: 0, reasoning: null,
      firstMs: expect.any(Number), visibleMs: expect.any(Number) })
  })
})
