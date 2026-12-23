// Serialized into the desktop owner. Every update is tied to the exact book,
// edition of the manuscript, chapter list and author's planning choices.
function poDigest(value) {return F(JSON.stringify(value))}
function poNeed(condition,message='章纲返回内容不完整，请检查生成记录。 / Invalid outline response.') {
  if(!condition)throw Object.assign(Error(message),{poSafe:true})
}
function poText(x,max=220) {
  poNeed(typeof x==='string'&&x.trim()&&x.length<=max&&!/^(?:略|待定|待补充|同上|\.{3}|…+|TBD|null)$/iu.test(x.trim()))
  return x.trim()
}
function poList(x,max=12) {poNeed(Array.isArray(x)&&x.length<=max);return x}
function poNums(start,end) {return Array.from({length:Math.max(0,end-start+1)},(_,i)=>start+i)}
function poExact(list,nums) {
  poNeed(Array.isArray(list)&&list.length===nums.length&&nums.every(n=>list.filter(x=>x?.chapterNumber===n).length===1),
    '章号有缺失、越界或重复。 / Chapter coverage is not exact.')
  return nums.map(n=>list.find(x=>x.chapterNumber===n))
}
function poFields(obj,keys,max=220) {return Object.fromEntries(keys.split(' ').map(k=>[k,poText(obj?.[k],max)]))}
function poClean(row) {
  return {chapterNumber:row.chapterNumber,...poFields(row,'title role purpose keyEvents suspenseHook',1400),
    characters:poList(row.characters,60).map(x=>poText(x,120)),
    userGuidance:row.userGuidance||'',notes:row.notes||'',notesUpdatedAt:row.notesUpdatedAt||''}
}
function poProtected(bp,meta,hasDraft) {
  if(hasDraft)return 'manuscript'
  if(meta?.locked)return 'locked'
  if(meta?.manual)return 'author'
  if(!bp)return ''
  if(!meta?.owned||meta.owned!==poDigest(bp)||bp.userGuidance?.trim()||bp.notes?.trim())return 'author'
  return ''
}
function poSettings(obj={}) {
  const out={enabled:false,fill:true,audit:true,repair:true,refresh:true,keep:true}
  for(const key of Object.keys(out))if(typeof obj[key]==='boolean')out[key]=obj[key]
  out.brief=typeof obj.brief==='string'?obj.brief.trim():''
  poNeed(out.brief.length<=4000,'卷规划与约束请控制在 4000 字以内。')
  return out
}
function poEvidence(value,ctx) {
  const items=poList(value,16).map(x=>{
    const entry=ctx.history.find(a=>a.chapterNumber===x.chapterNumber)
    const quote=poText(x.quote,200)
    poNeed(entry&&entry.body.includes(quote)&&entry.body.indexOf(quote)===entry.body.lastIndexOf(quote),
      '剧情变化缺少唯一的定稿原文证据。 / Evidence must be unique in the finalized text.')
    return {chapterNumber:x.chapterNumber,quote,change:poText(x.change,300),sourceHash:entry.hash}
  })
  if(ctx.latest)poNeed(items.some(x=>x.chapterNumber===ctx.latest),'未核对最新定稿。 / Missing latest chapter evidence.')
  return items
}
function poRoute(value,ctx) {
  const volume=poFields(value.volume,'goal opposition growth climax boundary',500)
  const beats=poExact(value.beats,ctx.horizon).map(x=>({chapterNumber:x.chapterNumber,...poFields(x,'move payoff',180)}))
  const changes=poList(value.changes,15).map(x=>{
    poNeed(ctx.existing.some(row=>row.chapterNumber===x.chapterNumber))
    return {chapterNumber:x.chapterNumber,reason:poText(x.reason,260)}
  })
  const facts=poEvidence(value.facts,ctx)
  const promises=poList(value.promises,24).map(x=>{
    poNeed(Number.isInteger(x.opened)&&Number.isInteger(x.due)&&x.opened>=1&&x.due>=x.opened&&x.due<=ctx.total)
    poNeed(['planned','open','advanced','paid'].includes(x.status))
    const line={...poFields(x,'name condition'),opened:x.opened,due:x.due,status:x.status}
    if(x.status!=='planned'){
      poNeed(x.opened<=ctx.latest&&Number.isInteger(x.evidence)&&facts[x.evidence],
        '伏笔实际进度必须关联定稿证据。 / Unproven promise status.')
      line.proof=facts[x.evidence]
    }
    return line
  })
  return {volume,beats,facts,changes,promises}
}
function poDetail(row,bp) {
  const scenes=poList(row.scenes,5).map(scene=>{
    const cast=poList(scene.cast,12)
    poNeed(cast.length&&new Set(cast).size===cast.length&&cast.every(name=>bp.characters.includes(name)),
      '分场请从本章人物中选择 1 至 12 人，不可重复。 / Choose 1–12 different characters from this chapter.')
    return {...poFields(scene,'place action result',220),cast}
  })
  poNeed(scenes.length,'至少保留一个场景。 / Keep at least one scene.')
  return {...poFields(row,'carry expectation obstacle choice cost change threads taboo finish',300),scenes}
}
function poOutline(value,targets,existing) {
  return poExact(value.chapters,targets).map(row=>{
    // When expanding a legacy author plan, only the new scenes are accepted.
    const owned=existing?.get(row.chapterNumber)
    if(owned)return {chapterNumber:owned.chapterNumber,bp:owned,detail:poDetail(row,owned),protected:'author'}
    const bp=poClean({...row,userGuidance:'',notes:'',notesUpdatedAt:''})
    poNeed(bp.characters.length&&new Set(bp.characters).size===bp.characters.length)
    poNeed(bp.title.length<=90&&bp.keyEvents.length>=12&&bp.keyEvents.length<=700&&bp.purpose.length<=300)
    const relationshipHints=poList(row.relationships,32).map(x=>{
      poNeed(bp.characters.includes(x.from)&&bp.characters.includes(x.to)&&x.from!==x.to)
      return {from:x.from,to:x.to,relation:poText(x.relation,120)}
    })
    return {chapterNumber:bp.chapterNumber,bp,detail:poDetail(row,bp),relationshipHints}
  })
}
function poAudit(raw,ctx) {
  const dimensions=poDimensions()
  const checks=poExact(raw.checks,ctx.nums).map(x=>{
    const issues=poList(x.issues,12).map(y=>{
      poNeed(dimensions.includes(y.kind)&&['block','advice'].includes(y.level))
      return {kind:y.kind,level:y.level,...poFields(y,'reason basis fix',300)}
    })
    const pass=poList(x.passed,12)
    poNeed(new Set(pass).size===pass.length&&pass.every(k=>dimensions.includes(k))&&
      dimensions.every(k=>pass.includes(k)!==issues.some(i=>i.kind===k)),
      '章纲审核有漏项或结论冲突，已暂停。 / Incomplete outline audit.')
    return {chapterNumber:x.chapterNumber,issues,passed:pass,...poFields(x,'cause consequence',240)}
  })
  if(ctx.previousIssues?.length)poVerifyPrior(ctx.previousIssues,ctx.chapters,checks,raw.resolutions)
  return {checks,facts:poEvidence(raw.facts,ctx)}
}
function poVerifyPrior(prior,chapters,checks,resolutions) {
  const missing='原问题复核缺项、编号错误或结论不一致。 / Missing or inconsistent issue verification.'
  poNeed(Array.isArray(resolutions)&&resolutions.length===prior.length,missing)
  const ids=new Set()
  for(const result of resolutions){
    const old=prior.find(x=>x.id===result?.id)
    poNeed(old&&!ids.has(result.id)&&['open','resolved'].includes(result.status),missing)
    ids.add(result.id)
    const chapter=chapters.find(x=>x.chapterNumber===old.chapterNumber)
    const check=checks.find(x=>x.chapterNumber===old.chapterNumber)
    poNeed(chapter&&check,missing)
    const blocked=check.issues.some(x=>x.kind===old.kind&&x.level==='block')
    poNeed(result.status!=='open'||blocked,missing)
    const {bp,detail}=chapter
    const fields=[bp.keyEvents,bp.purpose,bp.suspenseHook,bp.userGuidance,
      ...Object.values(detail||{}),...(detail?.scenes||[]).flatMap(x=>[x.action,x.place,x.result])]
    const quote=poText(result.quote,200)
    poNeed(Array.from(quote).length>=2&&fields.some(x=>typeof x==='string'&&x.includes(quote)),
      '原问题复核引文与本章当前蓝图或详纲不符。 / Recheck quote does not match this chapter.')
    const basis=poText(result.basis,300)
    const contradiction=/仍(?:然)?存在|尚未解决|未能解决|无法确认|证据不足|\b(?:unresolved|not resolved|insufficient evidence|still persists)\b/iu
    poNeed(result.status!=='resolved'||!contradiction.test(basis),missing)
    ;(check.resolutions??=[]).push({id:old.id,kind:old.kind,reason:old.reason,status:result.status,quote,basis})
  }
}
function poDimensions(){return ['facts','motive','knowledge','power','time','resources','repeat','progress','expectation','threads','length','handoff']}
function poLocal(rows,ctx) {
  const issues=[]
  const existing=ctx.previous.slice(-10)
  const norm=s=>(s||'').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'')
  for(const {bp:b,detail} of rows){
    const conflict=(kind,reason,basis,fix)=>issues.push({chapterNumber:b.chapterNumber,level:'block',kind,reason,basis,fix})
    for(const prev of existing)if(prev.chapterNumber!==b.chapterNumber){
      if(norm(prev.keyEvents)===norm(b.keyEvents)||norm(prev.suspenseHook)===norm(b.suspenseHook)&&norm(b.suspenseHook).length>=10)
        conflict('repeat','关键事件或章末压力逐字重复','第 '+prev.chapterNumber+' 章','改变选择和实际后果')
    }
    const events=detail?.scenes?.map(x=>norm(x.action))
    if(events&&new Set(events).size!==events.length)conflict('repeat','分场动作重复',b.title,'合并重复动作')
    if(/容量冲突|capacity conflict/i.test(b.keyEvents))conflict('length','已有篇幅冲突',b.keyEvents,'请作者调整事件或篇幅')
    existing.push(b)
  }
  return issues
}
export const outlinePolicy=[poDigest,poNeed,poText,poList,poNums,poExact,poFields,poClean,poProtected,poSettings,poEvidence,poRoute,poDetail,poOutline,poAudit,poVerifyPrior,poDimensions,poLocal]

