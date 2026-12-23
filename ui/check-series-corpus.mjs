import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pkReadSeries,pkSeriesBrief} from './series-reading.mjs'
const root=process.argv[2], files=fs.readdirSync(root)
const rows=Array.from({length:106},(_,i)=>({n:i+1,body:fs.readFileSync(path.join(root,files.find(f=>f.startsWith('第'+(i+1)+'章')&&f.endsWith('.txt'))),'utf8').split(/\r?\n/).slice(1).join('\n').trim()}))
const read=n=>pkReadSeries(rows.slice(n-10,n))
const motives=read(31).groups.find(p=>p.label==='反复解释隐蔽需求')
assert(motives&&[29,30,31].every(n=>motives.refs.some(r=>r.n===n)))
const intro=read(70).recurring.find(p=>p.kind==='open'&&p.label.includes('临江城南的青石巷道'))
assert(intro&&[64,65,68,70].every(n=>intro.refs.some(r=>r.n===n)))
const near=(result,a,b)=>result.near.some(p=>p.refs[0].n===a&&p.refs[1].n===b)
assert(near(read(106),104,105))
const all=pkReadSeries(rows)
assert.equal(all.arc.length,106)
const extended=Array.from({length:719},(_,i)=>({n:i+1,body:rows[i%rows.length].body}))
const start=performance.now(),r=pkReadSeries(extended)
assert.equal(r.arc.length,719)
console.log('Corpus: chapters 29/30/31, 64/65/68/70 and 104/105 verified. 106 chapters read, synthetic 719-chapter scan:',Math.round(performance.now()-start),'ms,',Math.round(process.memoryUsage().heapUsed/1048576),'MiB heap in use.')
