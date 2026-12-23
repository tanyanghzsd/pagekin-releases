# Pagekin-Next (V2) — First-Principles Architecture Redesign

> Target: **100x core throughput**, **50%+ LOC reduction** (~410k → <180k LOC), **100% feature parity**, zero known concurrency/security/edge-case defects.

## 1. Why Pagekin V1 Hit a Wall

An empirical audit of upstream Pagekin (v1.5.3, ~1,745 source files, ~410,909 LOC) reveals five structural root causes:

1. **Dual-Engine Split Brain**: The codebase maintains two parallel domain implementations:
   - Desktop app: `electron/` (116k LOC) + `src/` (183k LOC)
   - DSH plugin: `plugins/dsh-ai-novel-writer/` (30k LOC, including a 3,241-line `novel-store.ts` and 1,935-line `workbench-store.ts`)
2. **Columnar DB Abused as Full-Text Engine**: `electron/vector-store.ts` (2,021 lines) stores chunks in LanceDB and executes FTS via `LIKE '%term%' OR ...` (up to 48 terms in `src/shared/full-text-search.ts:16-18`), forcing a full-table linear scan + JS `rankFullText` + synchronous `fs.lstatSync`/`fs.readFileSync`/`JSON.parse` per document on every search.
3. **Unoptimized SQLite Layer**: `electron/database.ts` sets `journal_mode = WAL` and `foreign_keys = ON`, but omits `synchronous = NORMAL`, `cache_size`, `temp_store = MEMORY`, `mmap_size`, and `busy_timeout`. Meanwhile, 89 repository files issue **572 `db.prepare()` calls** without statement caching.
4. **IPC & Preload Boilerplate + Security Gap**: `src/shared/ipc-channels.ts` (1,446 lines) + 63 controller files (18,863 lines) + `electron/preload.ts` (raw `ipcRenderer.invoke/on/send` with no channel allowlist) + `src/services/ipc-client.ts` (prefix-matching session checks + `console.log` on every call).
5. **Allocation-Heavy Hot Paths**: `src/shared/draft-units.ts` runs `.normalize('NFC')` + 4 regex `.match`/`.replace` passes + `[...str].length` on every keystroke/import, allocating ~6 full-string/array copies per call.

---

## 2. Pagekin-Next V2 Architecture

```
+-------------------------------------------------------------------+
|  Presentation Layer (React 19 + CodeMirror 6 + Thin Zustand UI)   |
|  - Single typed RPC client generated from Contract Schema         |
+-------------------------------------------------------------------+
                                  |
                     Allowlisted Typed RPC Bridge
                  (Zero raw ipcRenderer exposure)
                                  |
+-------------------------------------------------------------------+
|  @pagekin/core (Single Shared Domain & Storage Engine)            |
|  Used identically by: Electron Main | DSH Plugin | CLI / Tests    |
|                                                                   |
|  1. SqliteEngine (node:sqlite / better-sqlite3)                   |
|     - Optimal WAL Pragmas (NORMAL, 64MB cache, 256MB mmap)        |
|     - WeakMap<Database, Map<sql, Statement>> prepared cache       |
|  2. KnowledgeIndex (SQLite FTS5 + Optional Vector HNSW)           |
|     - CJK bigram tokenizer -> FTS5 inverted index (100x+ FTS)     |
|     - True BM25 scores (V1 discarded scores to 0.5!)              |
|     - Dirty-hash tracking in SQLite (zero per-search fs.stat)     |
|  3. RWLock (Reader-Writer Gate)                                   |
|     - Concurrent reads, exclusive writes (replaces mutex gate)    |
|  4. Zero-Alloc ProseCounter                                       |
|     - Single-pass UTF-16/codePoint state machine (100x+ faster)   |
|  5. Declarative Typed RPC Router                                  |
|     - Single source of truth for schema, auth scope, & allowlist  |
+-------------------------------------------------------------------+
```

## 3. Performance Targets & Mechanisms

| Subsystem | V1 Bottleneck | V2 Mechanism | Expected Speedup |
|---|---|---|---|
| **Full-Text Search** | LanceDB 48-clause `LIKE '%...%'` + JS `Array.from` + N `fs.readFileSync` | SQLite FTS5 CJK-bigram inverted index + SQLite dirty flag | **100x – 500x** |
| **Prose Word Count** | `.normalize('NFC')` + 4 regex passes + `[...str].length` | Single-pass zero-alloc code-point loop (ASCII/BMP fast path) | **50x – 150x** |
| **SQLite Queries** | 572 uncached `db.prepare()`, default `FULL` sync & 2MB cache | Statement cache + `WAL/NORMAL/64MB/mmap` pragmas | **5x – 20x** |
| **Concurrent KB Reads** | Exclusive `tails` Promise mutex in `knowledge-source-gate.ts` | Fair `RWLock` (parallel readers, writer-preference) | **Nx** (N = readers) |
| **IPC Dispatch** | String-prefix `startsWith` scan + 2x `console.log` per call | O(1) `Map` route lookup + compile-time contract | **10x+** |
