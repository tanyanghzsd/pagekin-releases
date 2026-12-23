import fs from 'node:fs'
import {pagekinEditor} from './finalization-main.mjs'

// Apply last, against the fully assembled editor. All sources use the host
// React instance and its existing navigation, project and modal lifecycles.
export function addStudio(items){
  const file='dist/assets/App-DTF5x-a2.js'
  const {edit,result}=pagekinEditor(items.get(file).toString('utf8'))
  const source=['gallery','atlas','desk','wall'].map(name=>fs.readFileSync(new URL('./'+name+'.js',import.meta.url),'utf8')).join('\n')
  const inject='function YJ(){'
  edit(inject,source+'\n'+inject)
  // Preserve the library's existing project, preview and confirmation handlers.
  edit('if(f&&u)return(0,G.jsx)(JJ,','const shelf=pkUseShelf(d);if(f&&u)return(0,G.jsx)(JJ,')
  const header=result().match(/\(0,G.jsxs\)\(`header`,\{children:\[.{0,290}?children:GJ\(a,e\)\}\)\]\}\),/)
  if(!header)throw Error('Library header')
  edit(header[0],'')
  edit('className:`stage-starts`,children:[','className:`stage-starts`,children:[G.jsx(PkShelfHead,{}),')
  edit('className:`stage-lib`,children:[','className:`stage-lib`,"data-view":shelf.view,children:[')
  edit('children:d.map(t=>(0,G.jsx)(LJ,{book:t,','children:shelf.visible.map(t=>(0,G.jsx)(LJ,{book:t,print:shelf.prints.get(t.id),')
  edit('function LJ({book:e,selected:t,','function LJ({book:e,print,selected:t,')
  edit('className:`stage-book`,"data-tone":','className:`stage-book`,"data-print":print,"data-tone":')
  edit('"aria-pressed":t,onClick:o,onDoubleClick:s,children:[','"aria-pressed":t,title:e.name,onClick:o,onDoubleClick:s,onKeyDown:k=>pkShelfArrows(k,o),children:[')
  edit('className:`stage-book-name`,children:e.name','className:`stage-book-name`,title:e.name,children:e.name')
  edit('children:[(0,G.jsxs)(`div`,{className:`stage-book-caption`','children:[G.jsx(PkOpenBook,{book:e,open:s}), (0,G.jsxs)(`div`,{className:`stage-book-caption`')
  edit('children:e(`书架`,`Shelf`)}),','children:[e(`书架`,`Shelf`),G.jsx("small",{children:d.length})]}),G.jsx(PkShelfTools,{shelf}),')
  edit('点封面查看概览，不会打开作品','单击预览，双击打开')
  edit('G.jsx(PkShelfTools,{shelf}),','G.jsx(PkShelfTools,{shelf}),G.jsx(PkShelfPreview,{book:p||d.find(b=>b.current)}),')
  edit('Select a cover to preview; nothing is opened','Click to preview, double-click to open')
  edit('(0,G.jsx)(`ul`,{className:`stage-shelf-grid`','!shelf.visible.length&&G.jsx(PkNoBooks,{shelf}),(0,G.jsx)(`ul`,{className:`stage-shelf-grid`')
  const start='return(0,G.jsxs)(`section`,{className:`stage-ov stage-ov--hint`'
  const a=result().indexOf(start),b=result().indexOf('})();return(0,G.jsxs)(`div`,{className:`stage-lib`',a)
  if(a<0||b<=a||b-a>550)throw Error('Unexpected overview')
  edit(result().slice(a,b),'return d[0]?G.jsx(PkLastBook,{book:d[0],date:PJ(d[0].updatedAt,a,e)}):null')
  edit('children:[y,i&&(0,G.jsx)(nJ,{}),','children:[G.jsxs("div",{className:"pk-panorama",children:[y,d.length>1&&G.jsx(PkTurnBook,{books:d,which:p||d.find(b=>b.current)||d[0],select:g})]}),i&&(0,G.jsx)(nJ,{}),')
  edit('className:`stage-ov-title`,children:t','className:`stage-ov-title`,title:t,children:t')
  edit('className:`stage-ov-primary`,onClick:a.onClick','className:`stage-ov-primary`,title:a.label,onClick:a.onClick')
  edit('children:[a.label,(0,G.jsx)(Xe,{size:15','children:[G.jsx("span",{children:a.label}),(0,G.jsx)(Xe,{size:15')
  edit('let u=r?null:n,d=P(e=>e.text),f=u?.kind===`stage`','const [indexMode,indexSet]=pkUseSetting("directory",["shown","hidden"],"shown");let u=r?null:n,d=P(e=>e.text),f=u?.kind===`stage`')
  edit('className:`stage-spine`,"aria-label":','className:`stage-spine`,"data-folded":h&&indexMode==="hidden"||undefined,"aria-label":')
  edit('children:[(0,G.jsx)(`div`,{className:`stage-spine-label`','children:[G.jsx(PkAtlasButton,{}),h&&G.jsx(PkFoldIndex,{mode:indexMode,change:indexSet}),(0,G.jsx)(`div`,{className:`stage-spine-label`')
  edit('(0,G.jsx)(AA,{progress:e.progress}),(0,G.jsx)(`span`,{className:`stage-row-name`','G.jsx(PkGlyph,{name:e.stage,size:21}),(0,G.jsx)(`span`,{className:`stage-row-name`')
  edit('{"data-state":e.progress.state,"data-stage":e.stage}','{"data-state":e.progress.state,"data-stage":e.stage,title:d(...SA[e.stage])+" · "+kA(e,d)}')
  edit('children:d(...TA[e])})]}),{"data-resource":e}','children:d(...({plot:["剧情","Plot"],knowledge:["知识","Library"],rules:["规则","Rules"],history:["历史","History"]})[e])})]}),{"data-resource":e,title:d(...TA[e]),"aria-label":d(...TA[e])}')
  edit('!a&&G.jsx(PkBookFind,{}),','!a&&G.jsx(PkBookFind,{}),!a&&G.jsx(PkAtlasSlot,{chapters:g.chapters,current:E}),')
  edit('aA("action",{id:"book-search",','aA("action",{id:"atlas",label:t("全书地图","Chapter map"),keywords:"章序 进度 全书地图 atlas map",run:()=>Gb(pkShowAtlas)}),aA("action",{id:"book-search",')
  // Keep the original, keyed editor child in the same location.
  edit('function Hie({tab:e,filePath:t,projectKey:n}){let r=', 'function Hie({tab:e,filePath:t,projectKey:n}){const desk=pkUseDesk();let r=')
  edit('{blueprint:u}=H$(l,n),d=zie','{blueprint:u,failed:bpFail,reload:bpRetry}=H$(l,n),d=zie')
  const afterCommit='[c]);return(0,G.jsxs)(`div`,{className:`stage-ch`,"data-focus":o||void 0,children:[(0,G.jsx)(`div`,{ref:Bie'
  edit(afterCommit,'[c]);const canDesk=!o&&!O&&b&&l!==undefined&&c.loaded&&!!c.meta;return(0,G.jsxs)(`div`,{ref:desk.root,"data-stack":canDesk&&desk.open&&desk.stack||undefined,className:`stage-ch`,"data-focus":o||void 0,children:[(0,G.jsx)(`div`,{ref:Bie')
  edit('chapterNumber:l,role:u?.role,title:j,step:','chapterNumber:l,role:u?.role,title:j,desk:canDesk?desk:null,step:')
  edit('function z$({chapterNumber:e,role:t,title:n,version:r,step:i,focus:a})','function z$({chapterNumber:e,role:t,title:n,version:r,step:i,focus:a,desk})')
  edit('children:c?`${Jb(e,o)} · ${c}`:Jb(e,o)})]','children:c?`${Jb(e,o)} · ${c}`:Jb(e,o)}),desk&&G.jsx(PkDeskButton,{desk})]')
  edit('{ref:y,className:`stage-ch-sheet-slot`}),o&&','{ref:y,className:`stage-ch-sheet-slot`}),canDesk&&desk.open&&G.jsx(PkDesk,{desk,tab:e,chapter:l,bp:u,failed:bpFail,reload:bpRetry,words:p,target:_}),o&&')
  edit('L=Ud.updateListener.of(e=>{e.docChanged&&typeof r','L=Ud.updateListener.of(e=>{if(e.docChanged||e.selectionSet)e.view.dom.pkReadDesk?.(e);e.docChanged&&typeof r')
  edit('function Lre({projectKey:e,initialChapterNumber:t,selectRequest:n}){','function Lre({projectKey:e,initialChapterNumber:t,selectRequest:n}){const mode=pkUseBoardMode(e,n);')
  edit('className:`stage-bp-h1`,children:r(`逐章规划`,`Chapter by chapter`)})','className:`stage-bp-h1`,children:r(`逐章规划`,`Chapter by chapter`)}),S>0&&G.jsx(PkBoardModes,{state:mode})')
  edit('S===0?(0,G.jsxs)(`div`,{className:`stage-bp-body`','S>0&&mode.mode!=="detail"&&!_&&G.jsx(PkStoryBoard,{board:a,rows:l,state:mode}),S===0?(0,G.jsxs)(`div`,{className:`stage-bp-body`')
  items.set(file,Buffer.from(result()))
}

