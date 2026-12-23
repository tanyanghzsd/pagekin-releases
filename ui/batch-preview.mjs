// The preview is advisory. Starting a run always reads the current range again.
function pkBatchSummary(range,fill,words,t) {
  const {count,total,missing,blocked,firstMissing,firstOutside,enabled,canFill}=range
  const label=t('蓝图 ','Plans ')+(count-missing)+' / '+count+' · '+t('目标约 ','Target ')+(words*count).toLocaleString()+t(' 字',' words')
  const notices=[]
  if(range.occupied?.length){
    const ids=range.occupied.slice(0,4).join(t('、',', '))+(range.occupied.length>4?'…':'')
    notices.push(range.occupied[0]===range.start?
      t('第 '+ids+' 章已有稿件，请先在正文页核对。','Existing drafts in chapters '+ids+'. Check them in the manuscript editor first.'):
      t('第 '+ids+' 章已有稿件，新批次不能覆盖。','Existing drafts in chapters '+ids+' cannot be overwritten.'))
  }
  if(missing){
    const first=t('首个空缺在第 '+firstMissing+' 章','First gap at chapter '+firstMissing)
    const how=canFill||enabled&&fill?t('，动态章纲按需补齐。','. Dynamic planning fills gaps as needed.'):fill?t('，写前补齐。','. Fill before writing.'):t('，请补齐或开启自动补齐。','. Fill gaps or enable auto-fill.')
    notices.push(first+(enabled&&firstOutside?'。':how))
  }
  if(blocked.length)notices.push(t('第 '+blocked.slice(0,4).join('、')+(blocked.length>4?' 等':'')+' 章有未通过的章纲，请先核对。','Check unresolved outline issues in chapters '+blocked.slice(0,4).join(', ')+(blocked.length>4?'…':'')+'.'))
  if(total>0&&range.start+count-1>total)notices.push(enabled&&firstOutside?
    t('自动规划只到第 '+total+' 章，请缩小范围或调整总章数。','Automation ends at chapter '+total+'. Adjust the batch or book length.'):
    t('所选范围超过本书计划的 '+total+' 章。','This range exceeds the planned '+total+' chapters.'))
  return {label,notices,warning:!!(range.occupied?.length||blocked.length||missing&&!canFill&&!fill||firstOutside&&enabled)}
}

function PkBatchPreview({start,count,fill,words,shorten,busy}){
  const h=W.createElement,t=P(s=>s.text)
  const project=X(s=>s.currentProject)
  const session=W.useMemo(()=>B(project),[project])
  const [item,set]=W.useState(null)
  W.useEffect(()=>{
    if(!session)return
    let live=true,id=0,timer
    const load=()=>{
      const request=++id
      clearTimeout(timer)
      timer=setTimeout(async()=>{
        try{
          const range=await poCall(session,{action:'batchRange',start,count,compact:true})
          if(live&&id===request&&z(session,Q8()))set({session,start,count,range})
        }catch{
          if(live&&id===request&&z(session,Q8()))set({session,start,count})
        }
      },160)
    }
    load()
    const off=Vx.on('PAGEKIN_OUTLINE_REFRESH',e=>{if(z(session,e.projectSession))load()})
    return ()=>{live=false;clearTimeout(timer);off()}
  },[session,start,count])
  if(item?.session!==session||item?.start!==start||item?.count!==count)return null
  if(!item.range)return h('p',{className:'stage-bp-dialog-hint'},t('暂时无法预览蓝图，启动前会再检查。','Preview unavailable. The range will be checked again before starting.'))
  const info=pkBatchSummary(item.range,fill,words,t)
  const prefix=item.range.occupied?.[0]-start
  return h('div',{className:'pk-batch-preview'+(info.warning?' pk-batch-warn':''),role:'status'},
    h('strong',null,info.label),...info.notices.map((text,i)=>h('div',{key:i},text)),
    prefix>0&&prefix<count&&h('button',{type:'button',className:'po-btn',disabled:busy,onClick:()=>shorten(prefix)},
      t('范围缩至第 '+(start+prefix-1)+' 章','End at chapter '+(start+prefix-1))))
}

export function addBatchPreview(edit){
  const origin='ee(s),ne(u),A(null);let d=x,p=d===`auto_finalize`&&C'
  edit(origin,'ee(s),ne(u),A(null);if(s!==se){O(!1);h(r("写作起点已从第 "+se+" 章变成第 "+s+" 章，请核对新范围后再开始。","The start moved from chapter "+se+" to "+s+". Check the new range before starting."));return}let d=x,p=d===`auto_finalize`&&C')
  const prepare='function xH(e){let t=e.locale===`en-US`?`en-US`:`zh-CN`;'
  edit(prepare,prepare+'pkBatchCapacity(e.startChapterNumber,pH(e.chapterCount),t);')
  const spot='function kne(e){let t=Ene(e)'
  edit(spot,[pkBatchSummary,PkBatchPreview].join('\n')+'\n'+spot)
  const panel='(0,G.jsx)(PoPanel,{batch:true,writer:t.selectedGenerationModelId})'
  edit(panel,panel+',!t.authorityLoading&&!t.authorityError&&G.jsx(PkBatchPreview,{start:a,count:s,fill:d,busy:c,shorten:prefix=>{t.setChapterCount(prefix);g();t.setError(null)},words:SF(t.chapterWordsTarget,t.currentProject?.novelConfig.wordsPerChapter)})')
  const legend='className:`stage-bp-dialog-field`,children:[(0,G.jsx)(`legend`,{children:i(`写前蓝图准备`,`Before writing`)'
  edit(legend,legend.replace('stage-bp-dialog-field','stage-bp-dialog-field pk-batch-controls'))
  edit('description:i(`按蓝图连续写几章。`,`Write consecutive chapters from their blueprints.`)',
    'description:i("第 "+a+" 至 "+o+" 章 · 共 "+s+" 章","Chapters "+a+"–"+o+" · "+s+" total")')
  edit('缺蓝图时自动先生成缺失章节蓝图','写前补齐缺失蓝图')
  edit('Auto-generate missing chapter blueprints before writing','Fill missing blueprints before writing')
  edit('留作草稿，等我审稿','留作草稿')
  edit('Keep as drafts for my review','Keep drafts')
  edit('每章停在草稿，你逐章审稿、修稿、定稿。','由你逐章审稿、修改和定稿。')
  edit('全自动（审稿 → 按需修稿 → 复验 → 定稿）','审修后定稿')
  edit('Full-auto (review → revise as needed → verify → finalize)','Review and finalize')
  edit('逐章精读，保留主观建议，核验关键修改。阻断词或确认的问题最多补救一次，仍有风险则暂停定稿。','逐章精读、按需修稿和复验。补救一次仍有风险则暂停。')
  edit('直接自动定稿','直接定稿')
  edit('跳过审稿与修稿，直接定稿并跑完后处理，开始前会再问一次。','跳过审稿和修稿，直接提交正文。')
  edit('将写第 ${a}～${o} 章，共 ${s} 章。暂停会在当前章写完后生效','暂停会在当前章写完后生效')
  // Full-auto includes review and possible revisions. The old text described direct finalization in both cases.
  edit(':i(`自动定稿跳过逐章审稿`,`Auto-finalize skips chapter-by-chapter review`)',':u?i("审修通过后自动定稿","Finalize after review and any required revisions"):i("直接定稿将跳过审稿和修稿","Direct finalization skips review and revision")')
  edit('E=Array.from({length:y},(e,t)=>s+t),D=await Promise.all(E.map(e=>H.invokeWithProjectSession(t,`db:blueprint-get`,e,o)));if(!$(t))return;let O=D.findIndex(e=>!e);const poPrefs=O>=0&&!m?await poCall(t,{action:"settings"}):null,poFilling=!!(m||poPrefs?.enabled&&(poPrefs.fill||poPrefs.keep));if(!$(t))return;if(O>=0&&!poFilling){let e=E[O];',
    'E=await poCall(t,{action:"batchRange",start:s,count:y}),D=E.rows;if(!$(t))return;const poFilling=!!(m||E.canFill);if(E.occupied?.length){const first=E.occupied[0];O(!1);h(r("第 "+first+" 章已有稿件，新批次未启动。请先处理已有稿件或缩小范围。","Chapter "+first+" already has a draft. Resolve it or shorten the range before starting."));return}if(E.enabled&&E.firstOutside){h(r("第 "+E.firstOutside+" 章缺少蓝图，已超出动态规划范围。请调整总章数或批量范围。","Missing blueprint beyond the planned book length. Adjust the range or book length."));return}if(E.missing&&!poFilling){let e=E.firstMissing;')
  edit('let o=M7(i),l=await H.invokeWithProjectSession(o,`db:blueprint-get-all`,n),u=new Set(l.map(e=>e.chapterNumber)),d=[];',
    'let o=M7(i),l=await poCall(o,{action:"batchRange",start:r,count:c-r+1,compact:true}),u=new Set(l.numbers),d=[];if(l.occupied?.length){const first=l.occupied[0];throw Error(gH(t,"第 "+first+" 章已有稿件，已暂停补齐蓝图。","Draft found in chapter "+first+". Blueprint fill paused."))}')
}

