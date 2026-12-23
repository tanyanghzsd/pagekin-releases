import { it, expect } from 'vitest'
import { readGuide, saveGuide, styleForChapter } from '../style-guide'
import { ChapterPromptBuilder } from '../../services/prompts/prompt-builder'
import { getBuiltinPromptTemplate } from '../../services/builtin-prompt-templates'

const guide = {voice:'市井',avoid:'不堆叠形容词',samples:[
  {tags:'商战',prose:'砍价样本'}, {tags:'战斗',prose:'打斗样本'}, {tags:'',prose:'通用片段'},
]}
it('round trips old and extended project settings including appended voice',()=>{
  expect(saveGuide(readGuide('old\ntext'))).toBe('old\ntext')
  expect(readGuide(saveGuide(guide))).toEqual(guide)
  expect(readGuide(saveGuide(guide)+'\nmore').voice).toBe('市井\nmore')
  expect(readGuide('[[Pagekin.Style/1]] broken').voice).toContain('broken')
})
it('selects only relevant and general samples, with a Unicode budget',()=>{
  const selection=styleForChapter(saveGuide(guide),{title:'黑市'},'zh-CN','draft')
  expect(selection).toContain('砍价样本')
  expect(selection).toContain('通用片段')
  expect(selection).not.toContain('打斗样本')
  const lots=saveGuide({...guide,samples:['a','b','c','d'].map(k=>({tags:'',prose:k+'📕'.repeat(3000)}))})
  const result=styleForChapter(lots,{},'zh-CN','review')
  expect(result.match(/📕/gu)).toHaveLength(2397)
  expect(result).not.toContain('d📕')
})
it.each(['first_chapter_draft','next_chapter_draft','refine_chapter'] as const)('keeps style through custom %s', key=>{
  const template=getBuiltinPromptTemplate(key,'zh-CN')!
  const style=styleForChapter(saveGuide(guide),{keyEvents:'伏击'},'zh-CN',key==='refine_chapter'?'refine':'draft')
  const prompt=new ChapterPromptBuilder({...template,content:'custom'},'zh-CN').withWritingStyle(style).build()
  for(const value of ['打斗样本',guide.voice,guide.avoid])expect(prompt).toContain(value)
  expect(prompt).not.toContain('砍价样本')
})
