import {pagekinEditor} from './finalization-main.mjs'
import {addDirectory} from './chapter-directory.mjs'

// Keep draft bodies and revision sources in SQLite. The status is advisory.
// Opening a revision, saving choices and committing still verify the originals.
function pkRevisionIndex(db,ids){
  const marks=ids.map(()=>'?').join(',')
  const head="('pagekin:merge:v1:' || r.id || char(10))"
  // Old builds could persist an empty state on undo. Only that exact JSON
  // suffix is ignored. Never parse or copy a multi-MiB manual edit here.
  const blank=',"value":{"picks":{},"segTexts":{},"beforeAll":null}}'
  const suffixAt=1+64+1+'{"source":""'.length+64
  return db.prepare(`SELECT r.base_draft_id AS baseDraftId, r.id, r.status, r.updated_at AS updatedAt,
    CASE WHEN r.status <> 'pending' THEN NULL
      WHEN typeof(r.source_draft_chapter_number) NOT IN ('integer','real')
        OR typeof(r.source_draft_version) NOT IN ('integer','real')
        OR typeof(r.source_draft_status)<>'text' OR typeof(r.source_content)<>'text' THEN 'unsourced'
      WHEN r.source_draft_chapter_number=d.chapter_number AND r.source_draft_version=d.version
        AND r.source_draft_status=d.status COLLATE BINARY AND r.source_content=c.body COLLATE BINARY THEN 'mergeable'
      ELSE 'edited' END AS pkState,
    CASE WHEN r.status='pending' AND p.id IS NOT NULL
      AND substr(p.body,1,length(${head}))=${head}
      AND substr(p.body,length(${head})+${suffixAt},${blank.length+1})<>? THEN 1 ELSE 0 END AS pkSaved
    FROM revisions r JOIN drafts d ON r.base_draft_id=d.id
    LEFT JOIN contents c ON r.status='pending' AND c.id=d.content_id
    LEFT JOIN contents p ON r.status='pending' AND p.id=-(281474976710656+r.id)
    WHERE r.base_draft_id IN (${marks})
    ORDER BY r.base_draft_id, r.revision_index`).all(blank,...ids)
}

async function pkIndexedFacts(rows,reviews,session){
  const mergeable=[],stale=[],savedMerges=[]
  let lastMergedAt=null
  for(const row of rows){
    if(row.status==='pending'){
      if(row.pkState==='mergeable')mergeable.push(row.id)
      else stale.push({id:row.id,reason:row.pkState})
      if(row.pkSaved)savedMerges.push(row.id)
    }else if(row.status==='merged'&&(!lastMergedAt||row.updatedAt>lastMergedAt))lastMergedAt=row.updatedAt
  }
  // The phase uses a review cycle only for a revised draft with a report
  // newer than its last merge. Keep the original cycle lookup in that case.
  const latest=reviews.reduce((a,b)=>a&&a.reviewIndex>b.reviewIndex?a:b,null)
  const needCycle=latest&&(!latest.pkDraftStatus||latest.pkDraftStatus==='revised'&&
    (lastMergedAt===null||latest.createdAt>lastMergedAt))
  const latestReview=needCycle?await lK([latest],session):latest?{createdAt:latest.createdAt,cycleStatus:null}:null
  return {mergeable,stale,savedMerges,savedNotes:!!latest?.pkSavedNotes,lastMergedAt,latestReview}
}

export function addChapterIndex(items){
  const host='dist-electron/main.js',file='dist/assets/App-DTF5x-a2.js'
  const main=pagekinEditor(items.get(host).toString())
  main.edit('function g8(e, t) {',pkRevisionIndex+'\nfunction g8(e, t) {')
  main.edit('revisions: e.prepare(`SELECT base_draft_id AS baseDraftId, id, status, updated_at AS updatedAt\n      FROM revisions WHERE ${n} ORDER BY base_draft_id, revision_index`).all(...t)',
    'revisions: pkRevisionIndex(e,t)')
  main.edit('reviews: e.prepare(`SELECT base_draft_id AS baseDraftId, id, review_index AS reviewIndex, created_at AS createdAt',
    'reviews: e.prepare(`SELECT base_draft_id AS baseDraftId, id, review_index AS reviewIndex, created_at AS createdAt, (SELECT status FROM drafts WHERE id=reviews.base_draft_id) AS pkDraftStatus')
  items.set(host,Buffer.from(main.result()))
  const {edit,result}=pagekinEditor(items.get(file).toString())
  edit('async function uK(e,t,n){',pkIndexedFacts+'\nasync function uK(e,t,n){'+
    'if(n&&n.revisions.every(x=>x.status!=="pending"||["mergeable","edited","unsourced"].includes(x.pkState)))return pkIndexedFacts(n.revisions,n.reviews,t);')
  edit('if(n.length>12)for(let e=0;e<n.length;e+=256)','for(let e=0;e<n.length;e+=256)')
  edit('draft:o??i,hasFinal:i!==null','draft:o??i,hasFinal:i!==null,savedMerges:o?(e.chapterFacts?.[o.id]?.savedMerges?.length??0):0,savedNotes:!!(o&&e.chapterFacts?.[o.id]?.savedNotes)')
  edit('chapter:e.number,pkTitle:e.title,label:', 'chapter:e.number,pkTitle:e.title,keywords:(e.savedMerges?"已暂存 合并暂存 saved merge ":"")+(e.savedNotes?"已暂存 暂存清单 审稿暂存 saved notes":""),label:')
  addDirectory(edit,result)
  items.set(file,Buffer.from(result()))
}
