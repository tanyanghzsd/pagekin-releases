import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'

function checklistBridge(index,preload,handles,readDraft=false){
  const window={}
  runInNewContext(preload,{require:name=>{
    assert.equal(name,'electron')
    return {contextBridge:{exposeInMainWorld:(key,api)=>{window[key]=api}},
      ipcRenderer:{async invoke(channel,...args){
        assert.match(channel,readDraft?/^db:draft-(list-all|get-full)$/:/^db:checklist-(read|write)$/)
        assert.equal(args.length,channel==='db:draft-list-all'?2:3)
        return structuredClone(await handles.get(channel)({},...structuredClone(args)))
      }}}
  }})
  const start=index.indexOf('function ge(){let e=typeof window'),end=index.indexOf(',be=1e4,xe=1e3',start)
  assert(start>0&&end>start)
  return runInNewContext(index.slice(start,end)+';C',{window})
}

export async function checkChecklistStorage({api,database,Database,dir,index,preload}){
  const root=fs.mkdtempSync(path.join(dir,'review-stash-'))
  const folder=path.join(root,'.ai-novel'),project=crypto.randomUUID()
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'project.json'),JSON.stringify({schemaVersion:1,kind:'ai-novel-project',
    projectId:project,createdAt:new Date().toISOString(),storageFormat:'ai-novel',storageVersion:1}))
  database.r(root)
  const file=path.join(folder,'project.db')
  let db=new Database(file),second
  database.fixtureDB(db,root)
  const handles=new Map(),prior=api.ipc.handle,session=api.sessions.captureCurrentSession()
  const open=()=>({...api.sessions.beginSession({rootPath:root,projectId:project}),projectPath:root})
  let lease=open()
  try{
    api.ipc.handle=(name,fn)=>handles.set(name,fn)
    api.bindDb()
    const bridge=checklistBridge(index,preload,handles)
    assert.equal(bridge.isElectron,true)
    const invoke=(mode,query,s=lease,p=root)=>s===null?handles.get('db:checklist-'+mode)({},query,p):
      bridge.invokeWithProjectSession(s,'db:checklist-'+mode,query,p)
    db.exec("INSERT INTO project_core(id,project_name) VALUES('main','审稿意见')")
    const chapter='酒馆里只剩最后一位客人。\r\n\r\n她听到杯子碎了。\n',id=11
    db.prepare('INSERT INTO contents(body) VALUES(?)').run(chapter)
    db.prepare("INSERT INTO drafts_all(id,chapter_number,version,status,content_id,word_count) VALUES(?,9,1,'draft',last_insert_rowid(),22)").run(id)
    const original=api.Rr.getFull(id)
    // Reopening uses the renderer's list metadata to identify one exact
    // saved version. Verify both read channels across the packaged bridge.
    const drafts=checklistBridge(index,preload,handles,true)
    const checkDraft=async expected=>{
      const changes=()=>db.prepare('SELECT total_changes()').pluck().get()
      const start=changes()
      const list=await drafts.invokeWithProjectSession(lease,'db:draft-list-all',root)
      const row=list.find(d=>d.id===id)
      const full=await drafts.invokeWithProjectSession(lease,'db:draft-get-full',id,root)
      if(expected){
        assert(row?.createdAt&&Number.isSafeInteger(row.version))
        for(const field of ['id','chapterNumber','version','createdAt','status'])assert.equal(full[field],row[field],field)
        assert.equal(full.content,chapter)
        assert(!Object.hasOwn(row,'content'))
      }else{
        assert.equal(row,undefined)
        assert.equal(full==null,true)
      }
      assert.equal(changes(),start)
    }
    await checkDraft(true)
    const review=content=>api.w1.create({baseDraftId:id,expectedSource:original,content},db).id
    const value={items:[
      {id:'ai-1',category:'声音',description:'请核对。\n𠮷',severity:'warning',decision:'ignore',quote:'她听到杯子碎了。'},
      {id:'author-800-1',category:'',description:'',quote:'',severity:'unknown',decision:'apply'}
    ],guidance:'这里要留白。\r\n下一段再写。'}
    const raw=JSON.stringify({summary:'检查',items:[{category:'声音',description:'谁打碎的？',severity:'warning'}]})
    const q={id,chapter:9,project,raw,review:review(raw),cycle:'null'}
    const input={...q,op:'save',tag:null,value}
    const key=api.pkStashKey(id)
    const at=()=>db.prepare('SELECT body FROM contents WHERE id=?').pluck().get(key)
    const read=(extra={})=>invoke('read',{...q,...extra})
    const write=(extra={})=>invoke('write',{...input,...extra})
    assert.deepEqual(await read(),{tag:null})
    for(const patch of [{project:'wrong'},{id:-1},{id:2**48},{review:0},{chapter:0},{op:'other'},
      ...[{...value,origin:'ai'},{...value,items:[...value.items,value.items[0]]},
        ...[{id:'other'},{origin:'author'},{decision:'yes'},{severity:'pass'},{description:null},
          {id:'author-2',decision:'waive'}].map(p=>({...value,items:[{...value.items[0],...p}]}))].map(value=>({value}))]){
      assert.equal((await write(patch)).success,false)
    }
    for(const stale of [null,{...lease,leaseId:'previous'},{...lease,projectPath:dir}]){
      assert.equal((await invoke('write',input,stale)).success,false)
      await assert.rejects(invoke('read',q,stale))
    }
    assert.equal((await invoke('write',input,lease,dir)).success,false)
    for(const change of [{raw:'changed'},{cycle:'{}'}])assert.equal((await write(change)).problem,'changed')
    for(const change of [{chapter:8},{review:9000}])assert.equal((await write(change)).problem,'unavailable')
    assert.equal((await write({value:{...value,guidance:'甲'.repeat(1400000)}})).problem,'size')
    assert.equal(at(),undefined)
    const first=await write()
    assert.match(first.tag,/^[a-f0-9]{64}$/)
    assert.equal(first.matched,true)
    const marked=()=>api.chapterIndex(db,[id]).reviews
    assert.equal(marked()[0].pkSavedNotes,1)
    assert(!JSON.stringify(marked()).includes('留白'))
    api.sessions.beginSession({rootPath:root,projectId:crypto.randomUUID()})
    assert.equal(marked()[0].pkSavedNotes,undefined)
    lease=open()
    assert.equal((await write()).problem,'conflict')
    database.n()
    assert.equal(database.o(root).sealedRootCount,0)
    db=database.a()
    const prev=lease
    lease=open()
    await assert.rejects(drafts.invokeWithProjectSession(prev,'db:draft-get-full',id,root))
    await checkDraft(true)
    await assert.rejects(invoke('read',q,prev))
    assert.deepEqual(await read(),{...first,value})
    second=new Database(file)
    const next={...value,guidance:'另一扇窗口的意见'}
    const other=api.pkStashHost(second,project,{...input,tag:first.tag,value:next},true)
    assert.notEqual(first.tag,other.tag)
    for(const op of ['save','remove'])assert.equal((await write({tag:first.tag,op})).problem,'conflict')
    assert.deepEqual((await read()).value,next)
    const tag=other.tag,body=at()
    for(const change of [{raw:'changed'},{cycle:'{}'}]){
      assert.equal((await read(change)).matched,false)
      assert.equal((await write({...change,op:'remove',tag})).problem,'changed')
    }
    const update=(contentId,text)=>db.prepare('UPDATE contents SET body=? WHERE id=?').run(text,contentId)
    for(const [content,text] of [[original.contentId,chapter],[api.w1.getFull(q.review).contentId,raw]]){
      update(content,text+' ')
      const state=await read()
      assert.equal(state.matched,false)
      assert.deepEqual(state.value,next)
      assert.equal((await write({tag})).problem,'changed')
      assert.equal(at(),body)
      update(content,text)
      assert.equal((await read()).matched,true)
    }
    function purge(){
      db.transaction(()=>api.purgeDraft(db,id,original.contentId,[])).immediate()
    }
    for(const malformed of ['reserved',body+'x',body.replace('v1:','v2:')]){
      update(key,malformed)
      await assert.rejects(read())
      assert.equal((await write({tag})).success,false)
      assert.equal(at(),malformed)
      db.exec('SAVEPOINT purge')
      purge()
      assert.equal(at(),malformed)
      db.exec('ROLLBACK TO purge;RELEASE purge')
    }
    update(key,body)
    assert.deepEqual(api.Rr.getFull(id),original)
    assert.equal(api.w1.getFull(q.review).content,raw)
    assert.equal(api.w1.listByDraft(id).length,1)
    const confirmed=JSON.stringify({kind:'human-confirmed-review',sourceReviewId:q.review,items:[]})
    const after={raw:confirmed,review:review(confirmed)}
    assert.equal((await read()).matched,false)
    assert.equal((await read(after)).matched,false)
    assert.equal((await write({...after,tag})).problem,'changed')
    assert.deepEqual(await write({...after,tag,op:'remove'}),{tag:null})
    assert.equal(at(),undefined)
    assert(marked().every(r=>!r.pkSavedNotes))
    const saved=await write(after)
    assert.equal(saved.matched,true)
    assert.deepEqual(await read(after),{...saved,value})
    const oldRaw=JSON.stringify({items:[{category:'文风',rule:'test',description:'test',quote:'她'}]})
    const old={raw:oldRaw,review:review(oldRaw)}
    assert.equal((await read(old)).problem,'unavailable')
    assert.equal((await write({...old,tag:saved.tag})).problem,'unavailable')
    const untouched=api.pkStashKey(33)
    db.prepare('INSERT INTO contents(id,body) VALUES(?,?)').run(untouched,'另一本记录')
    purge()
    await checkDraft(false)
    console.log('Reopen SQLite OK: exact metadata and source, no writes, expired lease, reloaded book and removed draft')
    assert.equal(at(),undefined)
    assert.equal(db.prepare('SELECT body FROM contents WHERE id=?').pluck().get(untouched),'另一本记录')
    console.log('Checklist SQLite OK: packaged renderer, preload, IPC handlers, leases, reopen, 2 writers, changed sources, confirmed review, corruption, size and permanent deletion')
  }finally{
    if(prior)api.ipc.handle=prior
    else delete api.ipc.handle
    api.sessions.activeSession=session
    second?.close()
    database.n()
  }
}
