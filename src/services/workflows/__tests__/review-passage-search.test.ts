import { expect, it } from 'vitest'
import { retrieveHistory } from '../commands/review-passage-search'
import { reviewHistoryMaterials } from '../commands/review-revision-materials'
import { synopsisForDraftChapter } from '../commands/generate-draft.command'
import type { ReviewRevisionMaterials } from '../../../shared/review-revision-generation'

function fixture() {
  const history = Array.from({length:80},(_,i)=>({
    chapterNumber:i+1, content:'无关旧事。'.repeat(50)+'\n同行人在渡口看见了云帆。\n故地。',
    source:{chapterNumber:i+1},identity:{sourceId:'finalized:'+i,provenance:'finalized'}
  }))
  history[1]!.content='前文。\n云帆把失去的玉简还给了青衣客。\n后文。\n'+'山色。'.repeat(80)
  history[3]!.content='那封信说此间山河皆故人。'
  return {operation:'review-chapter',writingLanguage:'zh-CN',history,
    authorInputs:[],source:{chapterNumber:81,content:'同行人在渡口看见了云帆，青衣客想起玉简交还的故事，信里写着“此间山河皆故人”。另见第12章。暮色里的帆船缓缓驶过湖心。'},
    blueprints:[{chapterNumber:81,title:'渡口',keyEvents:'云帆归还玉简给青衣客',characters:['青衣客']}]} as unknown as ReviewRevisionMaterials
}
it('retains predecessor, recent history, direct citations and rare matches with source context',()=>{
  const f=fixture()
  const all=reviewHistoryMaterials(f,{projectId:'p',epoch:'e'})
  const hits=retrieveHistory(f,all)
  expect(hits.length).toBeLessThan(all.length)
  for (const i of [3,11,75,76,77,78,79]) expect(hits).toContain(all[i])
  const rare=hits.find(x=>x.identity.sourceId==='finalized:1')!
  expect(rare.text).toContain('前文。\n云帆把失去的玉简还给了青衣客。\n后文。')
  expect(rare.text).not.toContain('山色')
  expect(rare.identity).toBe(all[1]!.identity)
  expect(retrieveHistory(f,all)).toEqual(hits)
})
it('falls back for ambiguous, unsupported or targeted reviews',()=>{
  const f=fixture()
  const all=reviewHistoryMaterials(f,{projectId:'p',epoch:'e'})
  expect(retrieveHistory({...f,writingLanguage:'en-US'},all)).toBe(all)
  expect(retrieveHistory({...f,recheck:{} as NonNullable<typeof f.recheck>},all)).toBe(all)
  f.source.content='第一章'
  f.blueprints=[]
  expect(retrieveHistory(f,all)).toBe(all)
})
it('keeps the whole current section and shared instructions in ordered imported outlines',()=>{
  const items=Array.from({length:6},(_,i)=>'## 第'+(i+1)+'章（章节名）\n原文'+(i+1)+'\n第二行')
  const fence=String.fromCharCode(96).repeat(3)
  items.splice(3,0,fence+'end\n\n'+fence+'markdown:part.md\n# 全局说明\n必须保留')
  const source=items.join('\n')
  const out = synopsisForDraftChapter(source,2)
  expect(out).toContain('# 全局说明\n必须保留')
  expect(out.match(/## 第\d+章/g)).toEqual(['## 第2章','## 第3章','## 第4章'])
  expect(out).toContain('原文4\n第二行')
  for(const broken of [source.replace('第2','第3'),source.replace('part.md','part.txt'),fence+'\n'+source+'\n'+fence]){
    expect(synopsisForDraftChapter(broken,2)).toBe(broken)
  }
  expect(synopsisForDraftChapter(source,7)).toBe(source)
})

it('slides the outline window across a 100-chapter import and stops at the last chapter', () => {
  const chapters = Array.from({ length: 100 }, (_, i) => '## 第' + (701+i) + '章（标题）\n事件' + (701+i))
  for (let n = 701; n <= 800; n++) {
    const result = synopsisForDraftChapter(chapters.join('\n'), n)
    const expected = chapters.slice(n - 701, n - 698)
    expect(result.match(/## 第\d+章（标题）\n事件\d+/g)).toEqual(expected)
    expect(result.includes('仅供衔接与铺垫')).toBe(n < 800)
  }
})

it('does not fill a missing future chapter with an unrelated later entry', () => {
  const outline = '## Chapter 718: A\nHere\n## Chapter 720: B\nSoon\n## Chapter 721: C\nLater'
  const out = synopsisForDraftChapter(outline, 718)
  expect(out).toContain('Here')
  expect(out).toContain('foreshadowing only')
  expect(out).toContain('Soon')
  expect(out).not.toContain('Later')
})

