// Pure rules used by the release renderer and the main-process revision proof.
// Persist the version of the paragraph protocol in the frozen author inputs.
export function pkImpact(item) {
  const text=(item.category||'')+' '+(item.description||'')
  // Only discount complete negations and clearly aesthetic phrases. A
  // surviving fact cue, a linked goal or an error still takes precedence.
  const preference=item.severity==='warning'&&/可考虑|建议|不妨|略显|稍显|可以更|可酌情|主观|更有张力|偏好|optional|consider |slightly|could be more|might improve/iu.test(text)
  const facts=preference?text
    .replace(/(?:未发现|未见|并不存在|不存在|没有)(?:明显的?|新的?)?(?:时间线?|逻辑|因果|连续性|身份|人物关系|设定|知情|动机)?(?:上的?|方面的?)?(?:矛盾|冲突|错误|问题)|\bno (?:obvious |new )?(?:(?:timeline|continuity|logical|causal) )?(?:conflicts?|contradictions?|inconsistencies|errors?)\b/giu,'')
    .replace(/(?:描写|刻画|渲染|表现|展现|描绘)(?:人物|角色)?(?:关系|动机|心理活动)|(?:人物|角色)(?:关系|动机)的?(?:描写|刻画|表现|渲染|展现)/gu,''):text
  const critical=!!(item.goalId||item.stableFactKey||item.sourceChapter) ||
    /矛盾|冲突|时间|日期|因果|逻辑|死亡|复活|重伤|受伤|认知|知情|身份|动机|关系|设定|境界|物品|道具|承诺|伏笔|位置|连续性|前后文|行为|人物状态|事件缺失|必写|未交代来源|timeline|chronolog|contradict|causal|identity|knowledge|continuity|promise|inventory|location|dead|injur|motivation|inconsisten|missing event/iu.test(facts)
  const uncertain=item.severity==='unknown'||/证据不足|待核实|无法确认|无法判定|未能证实|无法核实|没有依据|缺乏依据|仅为推测|insufficient evidence|cannot verify|unsubstantiated|unconfirmed/iu.test(text)
  if (item.severity==='pass') return 'pass'
  if (uncertain) return critical||item.severity==='error'?'hold':'unknown'
  if (critical || item.severity==='error') return 'critical'
  if (item.severity!=='warning') return 'unknown'
  if (/错别字|错字|误写|漏字|误用|病句|标点错误|称谓错误|重复粘贴|重复段落|禁用|禁止|硬性|违反|typo|misspell|duplicated|forbidden|prohibited|grammar error/iu.test(text)) return 'fix'
  if (preference)return 'suggestion'
  if (/重复叙述|重复表达|同句重复|视角跳跃|指代不明|用词错误|句式错误|语病|错用|冗余复述|重复使用|redundan|ambiguous reference/iu.test(text))return 'fix'
  return /文风|风格|措辞|语感|节奏|语气|描写|修辞|表达|style|voice|pacing|wording/iu.test(text)?'suggestion':'fix'
}

export function pkLightRevision(ctx) {
  return ctx?.operation==='refine-from-review' &&
    ctx.authorInputs?.some(x=>x.id==='batch-edit-v1'&&x.text==='local') &&
    ctx.confirmation?.snapshot?.items?.filter(x=>x.decision==='apply').every(x=>pkImpact(x)==='fix')
}

export function pkEditScope(source,items) {
  const edits=items.filter(x=>x.decision==='apply')
  const full={kind:'full',allowed:[],targets:[]}
  if(!edits.length||edits.length>6||source.trim()!==source)return full
  const lines=[]
  for(const match of source.matchAll(/[^\r\n]+/gu)) {
    if(!match[0].trim())continue
    const text=match[0]
    lines.push({id:lines.length+1,start:match.index,end:match.index+text.length,text,
      boundary:/^\s*(?:[*＊#—\-·=]{3,}|第.{1,8}[章节幕]|场景[一二三四五六七八九\d]+|scene\s+\d+)/iu.test(text)})
  }
  if(lines.length<4)return full
  const targets=[]
  let scene=edits.length>3
  for (const issue of edits) {
    const q=issue.quote
    const why=issue.category+' '+issue.description
    if(issue.goalId||!q||!q.trim()||source.indexOf(q)<0||source.indexOf(q)!==source.lastIndexOf(q)||
      /跨场|多场|全章|整章|贯穿|多处|重排|重构|缺失.{0,5}事件|事件缺失|补写|时间线|因果链|核心动机|across scenes|throughout|timeline|whole chapter|missing event|restructur/iu.test(why))return full
    const start=source.indexOf(q),end=start+q.length
    const hits=lines.filter(x=>x.end>start&&x.start<end)
    if(!hits.length||hits.some(x=>x.boundary))return full
    if(hits.length>1||/场景|上下文|过渡|衔接|动作|连续对话|transition|exchange|scene/iu.test(why))scene=true
    targets.push(hits.map(x=>x.id))
  }
  const ids=targets.flat()
  const lo=Math.min(...ids),hi=Math.max(...ids)
  if(hi-lo>9 || lines.slice(lo-1,hi).some(x=>x.boundary))return full
  if(hi-lo>3)scene=true
  let allowed
  if(scene) {
    let first=lo,last=hi
    for(let i=0;i<2;i++){
      if(first>1&&!lines[first-2].boundary)first--
      if(last<lines.length&&!lines[last].boundary)last++
    }
    allowed=lines.slice(first-1,last)
  } else {
    // Neighboring paragraphs can contain the other half of an action.
    allowed=lines.filter(x=>!x.boundary&&ids.some(id=>Math.abs(id-x.id)<=1))
  }
  const maxShare=scene ? .50 : .25
  if(lines.filter(x=>ids.includes(x.id)).reduce((n,x)=>n+x.text.length,0)>source.length*maxShare)return full
  return {kind:scene?'scene':'local',targets,allowed,limit:scene?12:3,maxShare}
}

export function pkRevisionBody(ctx,raw) {
  const rule=ctx.authorInputs?.find(x=>x.id==='batch-edit-v1')
  if(!rule)return raw.trim()
  const reject=()=>{throw Error('BATCH_EDIT_INVALID')}
  if(ctx.operation!=='refine-from-review')reject()
  const source=ctx.source.content, plan=pkEditScope(source,ctx.confirmation.snapshot.items)
  if(plan.kind==='full'||rule.text!==plan.kind)reject()
  let data
  try{data=JSON.parse(raw.trim())}catch{reject()}
  if(!data||Object.keys(data).length!==1||!Array.isArray(data.edits)||!data.edits.length||data.edits.length>plan.limit)reject()
  const used=new Set(),replacements=[]
  let size=0
  for(const edit of data.edits){
    if(!edit||Object.keys(edit).sort().join(',')!=='id,text'||!Number.isSafeInteger(edit.id)||used.has(edit.id))reject()
    const line=plan.allowed.find(x=>x.id===edit.id)
    if(!line||typeof edit.text!=='string'||!edit.text.trim()||edit.text===line.text||
      /[\r\n\u0000\u2028\u2029]|(?:此处省略|其余不变|原文不变|略去|unchanged text|omitted for brevity)/iu.test(edit.text))reject()
    if(edit.text.length>line.text.length*2+48 || (line.text.length>40 && edit.text.length<line.text.length*.55))reject()
    used.add(edit.id)
    size+=line.text.length
    replacements.push({...line,value:edit.text})
  }
  if(size>source.length*plan.maxShare||plan.targets.some(group=>!group.some(id=>used.has(id))))reject()
  let result=source
  for(const edit of replacements.sort((a,b)=>b.start-a.start)){
    if(result.slice(edit.start,edit.end)!==edit.text)reject()
    result=result.slice(0,edit.start)+edit.value+result.slice(edit.end)
  }
  if(result===source||result.trim()!==result)reject()
  return result
}

export function pkEditPrompt(ctx,base) {
  const rule=ctx.authorInputs?.find(x=>x.id==='batch-edit-v1')
  if(!rule)return base
  const plan=pkEditScope(ctx.source.content,ctx.confirmation.snapshot.items)
  if(plan.kind!==rule.text||plan.kind==='full')throw Error('BATCH_EDIT_INVALID')
  const en=ctx.writingLanguage==='en-US'
  const contract=en?
    'Batch revision. This output format overrides any whole-chapter output instructions. The full source and the confirmed checklist are context. Return only {"edits":[{"id":1,"text":"full replacement for this paragraph"}]}. Use only IDs from the editable list. No newlines, omissions, commentary, unchanged paragraphs or duplicates. Retain the original voice, meaning, facts and pacing outside the specific corrections. If a safe edit is impossible return {"edits":[]}. Maximum changed paragraphs ':
    '批量精准修稿。本次输出格式优先于模板中的整章输出要求。通读完整原稿和已选清单，只返回 {"edits":[{"id":1,"text":"该段修改后的完整正文"}]}。只能选择可编辑段落表中的编号。不要换行、删段、用省略号替代正文、重复编号、附加说明或返回未改段。仅修复有原文和设定支持的问题，保留其他事实、对白、视角和语气。无法安全修复时返回 {"edits":[]}。最多修改段落数为 '
  const spec=contract+plan.limit+'\n'+JSON.stringify(plan.allowed.map(({id,text})=>({id,text})))
  return {...base,systemRole:base.systemRole+'\n'+contract+plan.limit,prompt:base.prompt+'\n\n'+spec}
}

// Compare whole, non-overlapping passages in this revision to the original.
// Matching short refrains alone is too noisy. Intern paragraph IDs to avoid
// copying a long passage for each possible starting paragraph.
export function pkNewRepetition(before,after,detail=false){
  const minimum=180
  if(after.length<2*minimum)return null
  const lines=new Map()
  let revisedRows,numbersInRevision
  const scan=(body,only)=>{
    const rows=[],numbers=[],freq=new Map(),found=new Map()
    let paragraph=0
    for(const raw of body.split(/\r\n?|\n/u)){
      const line=raw.trim()
      if(!line)continue
      paragraph++
      let row=lines.get(line)
      if(!row){
        let size=0
        for(const c of line)if(/[\p{L}\p{N}]/u.test(c)&&++size>=minimum)break
        row={id:lines.size,size}
        lines.set(line,row)
      }
      if(!row.size)continue
      rows.push(row)
      numbers.push(paragraph)
      freq.set(row,(freq.get(row)||0)+1)
    }
    if(detail&&!only){revisedRows=rows;numbersInRevision=numbers}
    let end=0,size=0
    for(let start=0;start<rows.length;start++){
      while(size<minimum&&end<rows.length)size+=rows[end++].size
      if(size<minimum)break
      size-=rows[start].size
      if(!only&&freq.get(rows[start])<2)continue
      const key=rows.slice(start,end).map(r=>r.id).join(',')
      if(only&&!only.has(key))continue
      const last=found.get(key)
      if(!last||last.end<=start)found.set(key,{end,count:(last?.count||0)+1,
        first:last?.first??numbers[start],again:numbers[start],
        firstEnd:last?.firstEnd??numbers[end-1],againEnd:numbers[end-1]})
    }
    return found
  }
  const repeated=scan(after)
  for(const [key,row] of repeated)if(row.count<2)repeated.delete(key)
  if(!repeated.size)return null
  const previous=scan(before,repeated)
  for(const [key,row] of repeated)if(row.count>(previous.get(key)?.count||0)){
    const hit={first:row.first,again:row.again}
    if(!detail)return hit
    // The threshold finds the start. Mark the remainder of the same
    // repeated scene too, without letting the two ranges overlap.
    let left=numbersInRevision.indexOf(row.firstEnd),right=numbersInRevision.indexOf(row.againEnd)
    while(right+1<revisedRows.length&&numbersInRevision[left+1]<row.again&&revisedRows[left+1]===revisedRows[right+1]){
      left++;right++
    }
    return {...hit,firstEnd:numbersInRevision[left],againEnd:numbersInRevision[right]}
  }
  return null
}

// Only batch merges use this check. Keep the proposed revision available
// for inspection and preserve any literal tokens already in the source.
export function pkBeforeAutoMerge(before,after) {
  if(typeof before!=='string'||typeof after!=='string'||!after.trim())throw Error('BATCH_AUTO_REVISION_NOT_FOUND')
  const tokens=/<\s*\/?\s*(?:think|analysis|reasoning|final|assistant)\s*>|<\|(?:im_start|im_end|endoftext|assistant|system|eot_id)\|>|\{\{\s*(?:draft_content|chapter_content|source_text|chapter_text|正文|原文)\s*\}\}|(?:【|\[|（)(?:待补(?:充|写)?|待填|待写|请补充|占位符?|此处省略|后文省略|余下同原文|TODO|FIXME|TBD)(?=[：:\s】\]）])|^[\t ]*(?:```(?:json|markdown|text)?\s*$|(?:以下是|下面是)(?:为您|为你)?(?:修改|修订|改写|修稿|润色)(?:后)?的(?:完整)?(?:章节|正文)[：:]|(?:作为(?:一个|一名)?(?:AI|人工智能)(?:语言)?模型|as an AI language model)[,，])|[\u0000\u202a-\u202e\u2066-\u2069]/gimu
  const counts=new Map()
  const mark=m=>m[0].toLowerCase().replace(/\s+/gu,'')
  for(const m of before.matchAll(tokens)){
    const key=mark(m)
    counts.set(key,(counts.get(key)||0)+1)
  }
  for(const m of after.matchAll(tokens)){
    const key=mark(m)
    if(!counts.get(key))throw Error('修订稿新增占位内容、生成痕迹或异常控制符，已暂停自动合并，请核对修订。 / Check new placeholders, model markup or control characters before merging.')
    counts.set(key,counts.get(key)-1)
  }
  // Compare with the actual chapter even if its configured target is tiny.
  const size=text=>text.replace(/[\s\p{P}\p{S}]/gu,'').length
  const length=size(before),remaining=size(after)
  if(length-remaining>=300&&remaining<length*.65)
    throw Error('修订稿大幅缩短，已暂停自动合并，请核对删减内容。 / The proposed revision is much shorter. Check for missing passages before merging.')
  const repeat=pkNewRepetition(before,after)
  if(repeat)
    throw Error('修订稿出现新的大段重复，已暂停自动合并。请核对第 '+repeat.first+' 段和第 '+repeat.again+' 段起的内容（按非空行计）。 / Check repeated passages starting at paragraphs '+repeat.first+' and '+repeat.again+' (non-empty lines) before merging.')
}

export const batchPrimitives=[pkImpact,pkLightRevision,pkEditScope,pkRevisionBody,pkNewRepetition,pkBeforeAutoMerge].map(f=>f.toString()).join('\n')

