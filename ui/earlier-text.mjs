// Reuse the editor's punctuation-preserving paragraph key. A short phrase
// alone never qualifies. Consecutive short lines must match as a pair.
export function pkPriorRanges(source,adjacent=false) {
  const single=adjacent?18:22,pair=adjacent?14:18
  const lines=pkReadLines(source)
  const length=key=>{
    let n=0
    for(const c of key)if(/[\p{L}\p{N}]/u.test(c)&&++n===single)break
    return n
  }
  const sizes=lines.map(p=>length(p.key))
  const out=[]
  for(let i=0;i<lines.length;i++){
    const p=lines[i],q=lines[i+1]
    if(sizes[i]>=single){
      out.push({key:'p'+p.key,n:p.n,from:p.from,to:p.to})
    }else if(q&&sizes[i]>=4&&sizes[i+1]>=4&&sizes[i+1]<single&&sizes[i]+sizes[i+1]>=pair){
      out.push({key:'d'+JSON.stringify([p.key,q.key]),n:p.n,from:p.from,to:q.to})
    }
  }
  return out
}

export function pkPriorSlice(db,q) {
  poNeed(Number.isSafeInteger(q.before)&&q.before>=2)
  poNeed(Array.isArray(q.keys)&&q.keys.length>0&&q.keys.every(x=>typeof x==='string'&&x.length>1))
  const wanted=new Map(q.keys.map((key,i)=>[key,i]))
  const seen=new Set(),hits=[]
  const rows=db.prepare("SELECT d.id,d.chapter_number AS chapter,d.version,c.body FROM drafts d JOIN contents c ON d.content_id=c.id WHERE d.status='finalized' AND d.chapter_number<? ORDER BY d.chapter_number DESC LIMIT 24").iterate(q.before)
  const start=performance.now()
  let count=0,next=null
  for(const row of rows){
    count++;next=row.chapter
    const source=row.body.replace(/\r\n?/gu,'\n')
    for(const p of pkPriorRanges(source)){
      const index=wanted.get(p.key)
      if(index===undefined||seen.has(index))continue
      seen.add(index)
      hits.push({index,id:row.id,number:row.chapter,version:row.version,status:'finalized',n:p.n,hit:{from:p.from,to:p.to}})
    }
    if(seen.size===wanted.size||count>=1&&performance.now()-start>=12)break
  }
  return {count,next:next>1?next:null,hits}
}

export async function pkEarlierText(session,chapter,source,live,progress){
  const ranges=pkPriorRanges(source)
  const unmatched=new Set(ranges.map(p=>p.key))
  const results=new Map()
  let before=chapter,count=0
  while(unmatched.size&&before>1){
    if(!live()||!z(session,Q8()))throw Error('STALE')
    const keys=[...unmatched]
    const data=await poCall(session,{action:'earlierText',before,keys})
    if(!live()||!z(session,Q8()))throw Error('STALE')
    if(!Number.isSafeInteger(data.count)||data.count<0||data.next!=null&&(!Number.isSafeInteger(data.next)||data.next<2||data.next>=before))throw Error('STALE')
    count+=data.count
    for(const item of data.hits){
      const key=keys[item.index]
      if(!key||!unmatched.has(key)||!Number.isSafeInteger(item.number)||item.number<1||item.number>=before||item.status!=='finalized')throw Error('STALE')
      results.set(key,{...item,priorKey:key})
      unmatched.delete(key)
    }
    progress(count)
    before=data.next
  }
  const issues=[]
  let end=-1
  for(const r of ranges){
    const earlier=results.get(r.key)
    if(!earlier||r.from<end)continue
    end=r.to
    issues.push({kind:'earlier',n:r.n,last:r.n+(r.key[0]==='d'?1:0),from:r.from,to:r.to,earlier})
  }
  return {count,issues,eligible:ranges.length}
}
