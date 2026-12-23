import { expect, it } from 'vitest'
import { indexedCharacterCards } from '../finalization-generation-source'
import type { FinalizedCharacterContext } from '../../../src/shared/finalized-continuity'

it('keeps aliases, linked people and author facts, eliding only distant derived events', () => {
  const context = { content: 'the visitor', identityStatus: 'bound', source: { chapterNumber: 40 },
    authorRelations: [{ sourceId: 'b', targetId: 'a' }],
    characters: ['a', 'b', 'c'].map(id => ({ characterId: id, displayNameSnapshot: 'person ' + id,
      aliases: id === 'a' ? ['visitor'] : [], fields: [
        { field: 'recentEvents', value: 'past', provenance: { kind: 'derived', source: { chapterNumber: 2 } } },
        { field: 'status', value: 'alive', provenance: { kind: 'author' } },
      ] })) } as unknown as FinalizedCharacterContext
  expect(indexedCharacterCards(context).map(c => c.fields.length)).toEqual([2, 2, 1])
  context.content = 'unknown'
  expect(indexedCharacterCards(context).map(c => c.fields.length)).toEqual([2, 2, 2])
})
