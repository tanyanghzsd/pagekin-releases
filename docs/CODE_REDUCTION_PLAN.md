# Pagekin-Next — 50%+ Code Reduction Plan (410k → <180k LOC)

Current upstream Pagekin v1.5.3 footprint:
- `src/`: 931 files, **182,829 LOC**
- `electron/`: 459 files, **116,459 LOC**
- `plugins/dsh-ai-novel-writer/`: 78 files, **30,073 LOC**
- `scripts/`: 250 files, **79,644 LOC**
- `test/`: 27 files, **1,904 LOC**
- **Total**: **410,909 LOC**

## Reduction Strategy (Preserving 100% of Features)

| Layer | V1 LOC | V2 Target LOC | Savings | How We Cut Without Losing Features |
|---|---:|---:|---:|---|
| **1. `plugins/dsh-ai-novel-writer`** | 30,073 | ~2,500 | **-27,573** | Eliminate the duplicate `novel-store.ts` (3,241 LOC) & `workbench-store.ts` (1,935 LOC). Plugin becomes a thin adapter over `@pagekin/core`. |
| **2. `electron/repositories` (89 files)** | 25,952 | ~7,500 | **-18,452** | Replace 89 hand-written CRUD files with a generic typed `BaseRepository<T>` + prepared-statement cache + domain-specific queries only. Collapse `import-run-repository.ts` (2,765 LOC) into a declarative state machine. |
| **3. `electron/controllers` + `ipc-channels`** | 20,309 | ~3,500 | **-16,809** | Replace 63 controller files + 1,446-line `ipc-channels.ts` with a declarative `RpcRouter` where route definitions auto-derive types, preload allowlist, session guards, and slow-call metrics. |
| **4. `electron/vector-store.ts` + `knowledge-base.ts`** | 2,819 | ~650 | **-2,169** | Replace LanceDB `LIKE` FTS + manual `knowledge-copies` JSON files with SQLite FTS5 + `KnowledgeIndex` (keeps optional vector HNSW sidecar). |
| **5. `electron/services` (190 files)** | 50,944 | ~22,000 | **-28,944** | Merge fragmented micro-services (e.g., 15+ single-use `*-generation-source.ts` / `*-guard.ts` files) into cohesive domain modules (`GenerationEngine`, `ImportPipeline`, `ProjectLifecycle`). |
| **6. `src/services` + `src/stores` (312 files)** | 83,610 | ~38,000 | **-45,610** | Unify `architecture.command.ts` (2,285 LOC) and `generate-draft.command.ts` (1,884 LOC) into a single parameterized `WorkflowRunner` + prompt template registry. |
| **7. `src/components` (415 files)** | 75,163 | ~42,000 | **-33,163** | Consolidate duplicated review/diff/dialog components and split 987-line `CodeMirrorEditor.tsx` into composable hooks. |
| **8. `scripts/` (250 files)** | 79,644 | ~15,000 | **-64,644** | Replace 250 ad-hoc verification/redesign/smoke scripts with unified Playwright/Vitest suites and a single release CLI. |
| **Total** | **~410,909** | **~131,150** | **-68%** | **Exceeds 50% reduction target while keeping every feature.** |
