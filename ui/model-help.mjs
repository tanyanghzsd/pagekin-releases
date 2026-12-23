// Check the same stage and default model choices as Settings before a
// manual chapter command can auto-save a draft or register a workflow.
export function usePkDraftActions(id){
  const [issue,set]=W.useState(null)
  const readyReview=zx(s=>s.loaded?!!Lx('review',s).modelId:null)
  const readyRevision=zx(s=>s.loaded?!!Lx('refinement',s).modelId:null)
  const ready=stage=>stage==='review'?readyReview:readyRevision
  const clear=()=>set(null)
  const start=stage=>{
    if(ready(stage)===true){clear();return true}
    set({id,stage})
    return false
  }
  const show=issue&&issue.id===id&&ready(issue.stage)!==true
  W.useEffect(()=>{if(issue&&!show)clear()},[issue,show])
  return {start,clear,stage:show?issue.stage:null,pending:show&&ready(issue.stage)===null}
}

export function PkModelHelp({action,inspect}){
  const h=W.createElement,t=P(x=>x.text)
  const title=action.pending?t('正在读取模型设置，请稍后再试。','Loading model settings. Try again shortly.'):
    action.stage==='review'?t('请先选择审稿模型或默认生成模型。','Choose a review or default generation model first.'):
      t('请先选择修稿模型或默认生成模型。','Choose a revision or default generation model first.')
  const open=()=>{
    action.clear()
    lx({kind:'settings',section:'llm'})
  }
  return h('div',{className:'pk-model-help'},
    h('span',{role:'status'},title),
    h('div',{className:'ps-tools'},
      h('button',{type:'button',className:'po-btn',onClick:open},t('模型设置','Models')),
      h('button',{type:'button',className:'po-btn',onClick:()=>{action.clear();inspect()}},t('本机查错','Local check')),
      h('button',{type:'button',className:'po-btn',onClick:action.clear},t('收起','Dismiss'))))
}
