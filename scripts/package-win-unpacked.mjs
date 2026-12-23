import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const winUnpacked = path.join(rootDir, 'release', '1.5.3', 'win-unpacked')
const resourcesDir = path.join(winUnpacked, 'resources')
const appDir = path.join(resourcesDir, 'app')
const appNodeModules = path.join(appDir, 'node_modules')

if (!fs.existsSync(winUnpacked)) {
  throw new Error(`Missing electron runtime at ${winUnpacked}`)
}

// 1. Copy app bundles
fs.rmSync(appDir, { recursive: true, force: true })
fs.mkdirSync(appDir, { recursive: true })
for (const dir of ['dist', 'dist-electron', 'build']) {
  const src = path.join(rootDir, dir)
  if (fs.existsSync(src)) {
    fs.cpSync(src, path.join(appDir, dir), { recursive: true })
  }
}

const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify({ name: rootPkg.name, version: rootPkg.version, type: rootPkg.type, main: rootPkg.main }, null, 2),
)

// 2. Copy security helper into resources/security/
const secSrc = path.join(rootDir, 'electron', 'security', 'windows-safe-file-system.exe')
if (fs.existsSync(secSrc)) {
  const secDstDir = path.join(resourcesDir, 'security')
  fs.mkdirSync(secDstDir, { recursive: true })
  fs.copyFileSync(secSrc, path.join(secDstDir, 'windows-safe-file-system.exe'))
}

// 3. Collect & dereference runtime dependencies used by Electron Main (externalized by Vite)
//    Frontend deps (react, codemirror, zustand, etc.) are already bundled into dist/assets/*.js.
const MAIN_RUNTIME_ROOTS = [
  'better-sqlite3',
  '@lancedb/lancedb',
  '@lancedb/lancedb-win32-x64-msvc',
  'apache-arrow',
  'diff-match-patch',
  'electron-updater',
  'flatbuffers',
  'yauzl',
]

const copied = new Set()

function resolvePkgDir(pkgName, fromDir) {
  let cur = fromDir
  while (true) {
    const candidate = path.join(cur, 'node_modules', ...pkgName.split('/'))
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return fs.realpathSync(candidate)
    }
    const parent = path.dirname(cur)
    if (parent === cur) return null
    cur = parent
  }
}

function copyDepTree(pkgName, fromDir) {
  const realDir = resolvePkgDir(pkgName, fromDir)
  if (!realDir) return
  if (copied.has(realDir)) return
  copied.add(realDir)

  const targetDir = path.join(appNodeModules, ...pkgName.split('/'))
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(path.dirname(targetDir), { recursive: true })
    fs.cpSync(realDir, targetDir, { recursive: true, dereference: true })
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(realDir, 'package.json'), 'utf8'))
  const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.optionalDependencies ?? {}) }
  for (const depName of Object.keys(allDeps)) {
    copyDepTree(depName, path.dirname(realDir))
  }
}

for (const rootDep of MAIN_RUNTIME_ROOTS) {
  copyDepTree(rootDep, rootDir)
}

// 4. Rename electron.exe -> 书童-Next.exe
const defaultExe = path.join(winUnpacked, 'electron.exe')
const targetExe = path.join(winUnpacked, '书童-Next.exe')
if (fs.existsSync(defaultExe)) {
  if (fs.existsSync(targetExe)) fs.rmSync(targetExe, { force: true })
  fs.renameSync(defaultExe, targetExe)
}

console.log(`Packaged ${copied.size} main-process runtime packages into ${winUnpacked}`)
console.log(`Executable ready: ${targetExe}`)
