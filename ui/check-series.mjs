import assert from 'node:assert/strict'
import vm from 'node:vm'
export function checkSeries(read) {
  const app=read('dist/assets/App-DTF5x-a2.js').toString()
  const start=app.indexOf('function* pkSeriesScan('),end=app.indexOf('function pkCloseRecheck(',start)
  assert(start>0&&end>start)
  const {pkReadSeries:scan,pkSeriesVersion:version,pkSeriesCue:cue,pkSeriesBrief:brief}=vm.runInNewContext(app.slice(start,end)+'\n;({pkReadSeries,pkSeriesVersion,pkSeriesCue,pkSeriesBrief})',{TextEncoder})
  const rows=[
    {n:1,body:'山脚下的医馆开门了。\n隔壁院墙薄得像纸，半夜的动静总会被人听到。\n他决定把钥匙交给掌柜。'},
    {n:2,body:'山脚下的医馆开门了。\n“邻居就在隔壁。练功的声响藏不住。”\n他终于拒绝了邀请。\n雨停了。'},
    {n:3,body:'山脚下的医馆开门了。\n原有二十两，花了三两，还剩十五两。每瓶十二两，买了三瓶，共计三十六两。原有120元，收入5元，现有125元。'}
  ]
  const report=scan(rows)
  assert(report.groups.some(p=>p.kind==='motive'&&p.refs.length===2))
  assert(report.recurring.some(p=>p.kind==='open'&&p.refs.length===3))
  assert(report.arc[1].actions.some(r=>r.quote.includes('拒绝')))
  assert.equal(report.calculations.length,3)
  assert.equal(report.amounts.length,0)
  assert.equal(report.calculations[0].expected,17)
  assert.equal(report.calculations[0].stated,15)
  assert.equal(report.calculations[1].expected,36)
  assert.equal(report.calculations[2].expected,125)
  for(const body of ['原有二十两，花了3元，剩五两。','原有二十两，借了三两，剩十五两。','大约原有二十两，花了三两，剩十五两。','原有一百二两，花了三两，剩十五两。','原有三百两，花了约四十两，剩二百六十两。']){
    assert.equal(scan([{n:1,body}]).calculations.length,0)
  }
  const plain=scan([{n:1,body:'陈掌柜在门口收下两箱新送来的药材。'},{n:2,body:'大年初一，陈掌柜把供桌搬进了正厅。'}])
  assert(!plain.near.length&&!plain.recurring.length&&!plain.groups.length)
  const same='🏔️\n他把大门的钥匙丢进河里，独自沿着堤岸向西走去。'
  const pair=scan([{n:1,body:same},{n:2,body:same}])
  assert(pair.near.length)
  for(const ref of pair.near[0].refs)assert.equal(same.slice(ref.at,ref.at+ref.len),ref.quote)
  const sources=rows.map(r=>({chapterNumber:r.n,draftId:r.n,content:r.body}))
  const material=rows.map(r=>r.body).join('\n')
  assert(!brief('zh-CN',sources,'',4))
  assert(!brief('zh-CN',sources,material,2))
  assert(Buffer.byteLength(brief('zh-CN',sources,material,4))<=561)
  const admitted={text:material,consumedFinalizedSources:[sources[0]],selection:{included:sources.slice(0,2).map(s=>({ref:{sourceId:(s.draftId===1?'finalized:':'candidate:')+s.draftId},text:'header\n'+s.content}))}}
  const full=cue('zh-CN',admitted,sources.slice(1),4,4000)
  assert(full.includes('写前连读')&&full.includes('#1/2')&&!full.includes('#1/2/3'))
  assert.equal(cue('zh-CN',admitted,sources.slice(1),4,10),'')
  const context=v=>({authorInputs:[{id:'draft:chapter-info',text:JSON.stringify({chapterNumber:4,pkSeriesVersion:v})}]})
  assert.equal(version(false),1)
  assert.equal(version(true,context(undefined)),0)
  assert.equal(version(true,context(1)),1)
  assert(app.includes('pkSeriesVersion(this.resumeHandle,g)?{...y,pkSeriesVersion:1}:y'))
  assert(app.includes('if(pkSeriesVersion(this.resumeHandle,g)){const cap='))
  assert(app.includes('promptHash:await M(V(Ce))'))
  assert(app.includes('【局部精修】')&&app.includes('仅处理已确认的意见'))
  console.log('Series checks passed for citations, recurrence, gestures, arithmetic, ambiguous amounts, material admission, budget and legacy prompt branch.')
}
