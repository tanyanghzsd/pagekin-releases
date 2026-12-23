# Pagekin V1 — Audit of Bugs, Security Holes & Edge Cases

Every finding below is verified directly against upstream Pagekin v1.5.3 source files.

---

## 1. Critical Bugs & Logic Flaws

### B1. FTS Search Discards BM25 Scores and Hardcodes `score: 0.5`
- **File**: `electron/vector-store.ts:1471`
- **Code**: `.map(({ row }) => ({ text: row.text, score: 0.5, fileName: row.fileName }))`
- **Impact**: `rankFullText()` computes BM25 scores and sorts rows, then `searchInternal` throws away the actual score and returns `0.5` for every result. Downstream rerankers, UI confidence displays, and threshold filters cannot distinguish an exact match from a weak single-bigram match.
- **V2 Fix**: Preserve normalized BM25 score (`bm25` from SQLite FTS5) in `[0, 1]` or raw positive relevance.

### B2. Division by Zero (`NaN`) in `rankFullText` When `matched.length === 0`
- **File**: `src/shared/full-text-search.ts:37`
- **Code**: `const averageLength = matched.reduce((sum, item) => sum + item.length, 0) / matched.length`
- **Impact**: If `rows` is non-empty (or `terms` is empty / no row matches), `matched.length === 0` produces `averageLength = NaN`. Subsequent `length / averageLength` evaluates to `NaN`, corrupting BM25 scores.
- **V2 Fix**: Guard `if (matched.length === 0) return []` before computing `averageLength` and `idf`.

### B3. Per-Search Synchronous Filesystem Storm + Stale Handle Leak
- **File**: `electron/vector-store.ts:1418-1422`, `1880`, `1886`, `1907`, `1919`
- **Impact**:
  1. Every search queries the entire `documents` table and synchronously runs `fs.existsSync` + `fs.lstatSync` + `fs.readFileSync` + `JSON.parse` for every document.
  2. `getStatsInternal` and `missingCanonicalRows` call `(await db.openTable(...)).countRows()` / `.toArray()` without `.close()`, leaking native LanceDB table handles.
  3. `vectorisedIdsForSpace` materializes **all vectors** (`select(['id', 'vector']).toArray()`) into V8 heap just to check which IDs exist.
- **V2 Fix**: Track `index_dirty` boolean directly in SQLite `documents` table; query only `id` where `vector_present = 0` or `index_dirty = 1`.

### B4. Path Normalization Mismatch Across Platforms
- **Files**: `electron/services/project-access.ts:85-86` vs `electron/services/knowledge-source-gate.ts:6`
- **Impact**: `project-access.ts` unconditionally lowercases paths (`toLocaleLowerCase('en-US')`) on all OSes, whereas `knowledge-source-gate.ts` only lowercases on `win32`. On case-sensitive Linux/macOS filesystems, `/books/A` and `/books/a` collide in `project-access` but not in `knowledge-source-gate`.
- **V2 Fix**: Single `normalizeFsKey(p)` utility: case-fold only on `win32` (and `darwin` when case-insensitive, or use `fs.realpathSync.native` + inode/dev check).

### B5. Exclusive Mutex Used for Read-Only Knowledge Base Queries
- **File**: `electron/services/knowledge-source-gate.ts:14-30`
- **Impact**: `withKnowledgeSourceGate` chains all operations onto a single Promise tail per project. Concurrent `search()`, `listDocuments()`, and `getStats()` serialize behind each other instead of running in parallel.
- **V2 Fix**: Fair `RWLock` (multiple concurrent readers, exclusive writer with writer-starvation prevention).

### B6. Single-Entry Global Cache Thrashing & Memory Leak in `countDraftUnits`
- **File**: `src/shared/draft-units.ts:37-54`
- **Impact**: `let lastCounted` caches only 1 string globally. Switching between 2 chapters or 2 editor panes causes 100% cache miss, AND retains the last large chapter string in memory indefinitely.
- **V2 Fix**: Make `countDraftUnits` 100x faster via zero-allocation single-pass counting so no global string-retaining cache is needed at all.

---

## 2. Security & Reliability Vulnerabilities

### S1. Raw `ipcRenderer` Exposed in Preload Without Channel Allowlist
- **File**: `electron/preload.ts:9-36`
- **Impact**: `contextBridge.exposeInMainWorld('aiNovelAPI', ...)` forwards arbitrary `channel` strings directly to `ipcRenderer.invoke`, `ipcRenderer.on`, and `ipcRenderer.send`. Any renderer XSS or compromised third-party script can invoke internal/privileged Electron IPC channels.
- **V2 Fix**: Generate an explicit `Set<string>` allowlist from the declarative RPC contract; reject unknown channels synchronously in `preload` before touching `ipcRenderer`.

### S2. Fragile Prefix-Based Session Scoping
- **File**: `src/services/ipc-client.ts:33-62`
- **Impact**: Session requirement is inferred via `channel.startsWith('fs:')` minus `channel.startsWith('fs:grant-')`. Adding a new channel with an unexpected prefix silently bypasses `ProjectSessionContext` injection.
- **V2 Fix**: Each RPC endpoint declares `scope: 'global' | 'project'` in its route definition; both client and server enforce it from the single contract.

### S3. Missing SQLite Durability & Concurrency Pragmas
- **File**: `electron/database.ts:52-53`
- **Impact**: Only `journal_mode = WAL` and `foreign_keys = ON` are set. Missing `busy_timeout = 5000` (risks immediate `SQLITE_BUSY` on concurrent worker/backup access), `synchronous = NORMAL` (extra fsync overhead in WAL), `cache_size = -65536`, and `temp_store = MEMORY`.

### S4. Synchronous Main-Thread Ledger Admission on Project Open
- **File**: `electron/database.ts:56`
- **Impact**: `admitGenerationLedger(database)` runs synchronously on the Electron main thread during `initProjectDatabase`, freezing UI/IPC if the ledger is large.
