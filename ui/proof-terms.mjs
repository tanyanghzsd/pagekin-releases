// The shipping rule matcher handles stage selection, empty-stage defaults,
// disabled lists, case, and per-list term deduplication. Map its lowercase
// offsets back to the original UTF-16 text when Unicode case folding expands.
function pkWordHits(text,rules){
  const matches=mP(text,rules,'finalization')
  const byRange=new Map(),blocked=new Map()
  if(!matches.length)return {issues:[],blocked:[],count:0,warnings:0}
  const lines=pkReadLines(text)
  let offsets=null
  if(text.length!==text.toLowerCase().length){
    offsets=[]
    let at=0
    for(const c of text){
      for(let i=0;i<c.toLowerCase().length;i++)offsets.push(at)
      at+=c.length
    }
    offsets.push(text.length)
  }
  const paragraph=position=>{
    let lo=0,hi=lines.length
    while(lo<hi){
      const mid=(lo+hi)>>>1
      if(lines[mid].to<=position)lo=mid+1
      else hi=mid
    }
    return lines[lo]
  }
  for(const match of matches){
    const hard=match.severity==='block',width=match.term.toLowerCase().length
    if(hard)blocked.set(match.term.toLowerCase(),match.term)
    for(const index of match.positions){
      const from=offsets?offsets[index]:index
      let end=index+width
      if(offsets)while(end<offsets.length-1&&offsets[end]===offsets[end-1])end++
      const to=offsets?offsets[end]:end,key=from+'-'+to
      const old=byRange.get(key)
      if(old?.kind==='blocked'||old&&!hard)continue
      const line=paragraph(from)
      if(!line||from<line.from||to>line.to)continue
      byRange.set(key,{n:line.n,kind:hard?'blocked':'advisory',from,to,
        lineFrom:line.from,lineTo:line.to,info:match.ruleName||''})
    }
  }
  const issues=[...byRange.values()].sort((a,b)=>a.from-b.from||b.to-a.to)
  const count=issues.filter(x=>x.kind==='blocked').length
  return {issues,blocked:[...blocked.values()],count,warnings:issues.length-count}
}

async function pkProjectTerms(session,source){
  if(!session||!z(session,Q8()))throw Error('PROJECT_SESSION_CHANGED')
  const rules=await H.invokeWithProjectSession(session,'db:project-rule-list',session.projectPath)
  if(!Array.isArray(rules)||!z(session,Q8()))throw Error('PROJECT_SESSION_CHANGED')
  return pkWordHits(source.replace(/\r\n?/gu,'\n'),rules)
}

// Only fetch rules when the author opens the existing confirmation.
// The main process independently reloads and validates them at commit.
function usePkFinalTerms(active,tab){
  const [data,set]=W.useState(null)
  const session=active?Q8():null
  const source=active?tab.content??'':''
  W.useEffect(()=>{
    if(!active){set(null);return}
    let live=true
    const finish=info=>{if(live&&z(session,Q8()))set({id:tab.id,session,source,...info})}
    pkProjectTerms(session,source).then(finish).catch(()=>finish({error:true}))
    return ()=>{live=false}
  },[active,tab.id,source,session?.leaseId,session?.projectPath])
  if(!active)return null
  if(!session)return {error:true}
  return data?.id===tab.id&&data.source===source&&z(session,data.session)?data:{pending:true}
}

export const proofTermHelpers=[pkWordHits,pkProjectTerms,usePkFinalTerms]
