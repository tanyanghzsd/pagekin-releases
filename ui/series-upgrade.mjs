import {readFileSync} from 'node:fs'
import {pagekinEditor} from './finalization-main.mjs'
import {pkSeriesScan,pkReadSeries,pkSeriesBrief} from './series-reading.mjs'

export function pkWritingCheck(language) {
  return language==='en-US'?
    '[Before writing] In the short plan identify the reader promise at stake, what changes, and the character-specific choice or cost. Quiet emotional payoffs count. In prose show consequences instead of explaining an established motive again. Distinguish what readers know from what each speaker knows. Reuse facts, not incidental phrasing, reveals or crowd reactions. Use established rules and resources. Leave uncertain information uncertain. Never print this checklist. Author constraints and assigned boundaries prevail.':
    '【写前连读】短纲的行动与结果中点明本章回应的期待、人物独有的选择和读者新感受。日常的关系变化也算推进。正文接着写后果，省去旧动机的重复论证。角色首次得知、读者已知的事简述即可。区分传闻与规则，复算物品、收支和实际代价。结合已给前文变化开场、解法和收尾，避免用一轮轮震惊代替后果。作者要求与章纲边界优先，不输出检查过程。'
}

// Keep old draft inputs byte-for-byte identical. A version marker is saved
// inside the existing frozen chapter-info input only for new drafts.
export function pkSeriesVersion(resume,context) {
  if(!resume)return 1
  const saved=context?.authorInputs?.find(x=>x.id==='draft:chapter-info')?.text
  return saved&&JSON.parse(saved).pkSeriesVersion===1?1:0
}
export function pkSeriesCue(language,admitted,sources,chapter,room) {
  const check=pkWritingCheck(language)
  const size=text=>new TextEncoder().encode(text).length
  if(!(room>=size(check)+8))return ''
  const entries=new Map(admitted.selection.included.map(e=>[e.ref.sourceId,e.text]))
  const rows=[]
  for(const [kind,items] of [['finalized',admitted.consumedFinalizedSources],['candidate',sources]]){
    for(const item of items){
      const raw=entries.get(kind+':'+item.draftId)
      if(!raw||!raw.includes('\n'))continue
      const content=raw.slice(raw.indexOf('\n')+1)
      rows.push({chapterNumber:item.chapterNumber,content,partial:content!==item.content})
    }
  }
  const hints=pkSeriesBrief(language,rows,admitted.text,chapter)
  return hints&&size(check+'\n'+hints)+8<=room?check+'\n'+hints:check
}

export function addSeriesReading(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString())
  const source=readFileSync(new URL('./series-pane.js',import.meta.url),'utf8')
  edit('function PkDesk({desk,chapter,bp,failed,reload,words,target,tab}){',source+'\nfunction PkDesk({desk,chapter,bp,failed,reload,words,target,tab}){')
  edit("['text','bars',t('段落','Text')]","['series','bars',t('连读','Flow')],['text','bars',t('段落','Text')]")
  edit("part==='text'?h(PkParagraphs,{desk,tab}):","part==='series'?h(PkSeriesPane,{desk,tab,chapter,chapters,bp,key:tab.id}):part==='text'?h(PkParagraphs,{desk,tab}):")
  // Add guidance before token accounting, using only admitted sources. The old
  // recovery hashes remain authoritative. No additional model calls.
  const anchor='function pkCloseRecheck(language) {'
  edit(anchor,[pkSeriesScan,pkReadSeries,pkSeriesBrief,pkWritingCheck,pkSeriesVersion,pkSeriesCue].join('\n')+'\n'+anchor)
  edit('ye=(e,t)=>[e,ue.build(),t,_e.authorItems,le]', 'pkCue="",ye=(e,t)=>[e,ue.build(),t,pkCue,_e.authorItems,le]')
  edit('id:`draft:chapter-info`,text:JSON.stringify(y)', 'id:`draft:chapter-info`,text:JSON.stringify(pkSeriesVersion(this.resumeHandle,g)?{...y,pkSeriesVersion:1}:y)')
  edit('let Ce=ye(be.text,``),we=KB(l,Ce)',[
    'if(pkSeriesVersion(this.resumeHandle,g)){',
    'const cap=(C?.materialBudget??g?.materialAdmission?.budget??ON.budget).inputTokens*3;',
    'const reserve=U(V(ye(be.text,``)))+U(ve)+U(JB(l,`字`.repeat(500)));',
    'pkCue=pkSeriesCue(l,be,fe,this.chapterInfo.chapterNumber,cap-reserve);}',
    'let Ce=ye(be.text,``),we=KB(l,Ce)'].join(''))
  edit('pkCloseRead(r,n.source.chapterNumber),tL(n.frozenGoals,r)',
    'pkCloseRead(r,n.source.chapterNumber),!this.sourceParams?.pkTargetCount&&l5(r,'+
    JSON.stringify('【连读评估】仅据已提供的前文和本章，查删掉本章会失去什么变化、选择或情绪回报。区分角色首次知情和读者已知，找出换词重讲的动机、雷同开头与收尾、反复围观和同一解法。看期待是否推进、有无代价、规则是否由猜测跳成定论。留意反复渲染伤势的冗余细节。结合上下文，先排除必要回忆、刻意呼应、人物口头禅与有效日常。summary 简记最重要的新变化或待核问题。只对可证实且可定位的缺陷给出最小删改，引用本章唯一原句，说明对照的前文章号。不得单凭频次、审美或未到期的期待报错。')+','+
    JSON.stringify('[Read across supplied chapters] Identify the change or emotional payoff lost if this chapter vanished. Check what readers already know versus each speaker, restated motives, repeated setups, reactions and solutions, payoff, rules versus speculation and excessive injury detail. Preserve purposeful echoes and quiet moments. Summarize the material change or uncertainty briefly. Only report proven defects anchored to unique draft text, citing prior chapters and the smallest fix. Frequency, taste or a pending payoff alone never warrant a finding.')+'),tL(n.frozenGoals,r)')
  edit('),tL(n.frozenGoals,r),c,l,u,d,batch&&', [
    '),!this.sourceParams?.pkTargetCount&&n.authorInputs.some(x=>x.id==="review-focus"&&x.text.includes("连读与推进"))&&l5(r,',
    JSON.stringify('【重点连读】在 summary 中用一句话说明本章开头和结尾相比有什么不同。若有复述，先核实这次是否改变了人物选择或读者判断，再建议删减。')+',',
    JSON.stringify('[Payoff focus] In the summary state what changed from opening to ending. Check if repetition alters a decision or reader judgment before recommending a cut.')+'),',
    '!this.sourceParams?.pkTargetCount&&n.authorInputs.some(x=>x.id==="review-focus"&&x.text.includes("表达尺度"))&&l5(r,',
    JSON.stringify('【重点核对尺度】区分必要的冲突后果与反复渲染的伤害细节，区分角色立场与叙述者态度。对可精简的具体段落说明保留哪项剧情后果。不得推断平台审核或签约结果。')+',',
    JSON.stringify('[Sensitivity focus] Separate consequences from repeated graphic details and character speech from narration. Preserve story outcomes. Never predict platform decisions.')+'),tL(n.frozenGoals,r),c,l,u,d,batch&&'
  ].join(''))
  edit('promptLabel:`前后章节串联`}]','promptLabel:`前后章节串联`},{key:"series",label:e("连读与推进","Reader payoff"),desc:e("跨章复述、选择与回报","Repetition, choices, payoff"),promptLabel:"连读与推进"},{key:"safety",label:e("表达尺度","Sensitive details"),desc:e("伤势渲染、价值导向","Violence and framing"),promptLabel:"表达尺度"}]')
  const from=result().indexOf('【精修要求】'),to=result().indexOf('【全局写作要求】',from)
  if(from<0||to<from||to-from>600)throw Error('Unexpected refinement block')
  edit(result().slice(from,to),'【精修要求】\n1. 保留准确、生动、有个性的原文和自然口语。无需为体现修改而改写全章。\n2. 优先删去同义复述、动作后的情绪解说、无用铺陈和反复围观。必要的回忆、人物分歧、伏笔和有情感作用的停顿须保留。\n3. 只在空间、因果或情绪不清时补必要细节。以人物独特的选择和代价推动场景，不强加感官、打脸、反转和悬念。允许自然收尾。\n4. 保护已确认的事实、数量、持有关系、时序和知情边界。逐处修正，检查修改对后文的影响。目标 {{word_number}} 字仅供参考，允许精简，不凑字。\n\n')
  edit('请对章节草稿进行【精修与细节填充】。','请对章节草稿进行【局部精修】。')
  edit('return pkEditPrompt(n,{systemRole:r.getSystemRole(),prompt:', 'return pkEditPrompt(n,{systemRole:r.getSystemRole()+l5(n.writingLanguage,"\\n仅处理已确认的意见。在允许范围内优先删去重复解释，保留有效细节、人物口吻和原有收束。守住原有数字、时序、设定和知情边界，除非该处正是已确认的错误。不凑字，不强加反转或环境。","\\nOnly apply confirmed edits. Trim redundant explanations within scope, preserving voice, facts, figures, chronology, knowledge boundaries and effective details unless specifically corrected. Avoid padding or forced twists."),prompt:')
  items.set(file,Buffer.from(result()))
}
