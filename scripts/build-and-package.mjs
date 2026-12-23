import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const esbuildPath = path.join(rootDir, 'node_modules', 'esbuild', 'lib', 'main.js')
const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist')

if (!fs.existsSync(esbuildPath)) {
  throw new Error(`Missing esbuild at ${esbuildPath}`)
}

const esbuild = await import(pathToFileURL(esbuildPath).href)

const distDir = path.join(rootDir, 'dist')
const distElectronDir = path.join(rootDir, 'dist-electron')
const releaseAppDir = path.join(rootDir, 'release', 'Pagekin-Next-win32-x64')

fs.rmSync(distDir, { recursive: true, force: true })
fs.rmSync(distElectronDir, { recursive: true, force: true })
fs.mkdirSync(distDir, { recursive: true })
fs.mkdirSync(distElectronDir, { recursive: true })

// 1. Bundle Electron Main (ESM, zero npm runtime dependencies)
await esbuild.build({
  entryPoints: [path.join(rootDir, 'packages', 'electron-app', 'src', 'main.ts')],
  outfile: path.join(distElectronDir, 'main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  minify: true,
  external: ['electron', 'node:*'],
})

// 2. Bundle Electron Sandbox Preload (CJS required by sandboxed preload)
await esbuild.build({
  entryPoints: [path.join(rootDir, 'packages', 'electron-app', 'src', 'preload.ts')],
  outfile: path.join(distElectronDir, 'preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  minify: true,
  external: ['electron'],
})

// 3. Bundle Renderer UI
await esbuild.build({
  entryPoints: [path.join(rootDir, 'packages', 'ui', 'renderer', 'app.ts')],
  outfile: path.join(distDir, 'renderer.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome130',
  minify: true,
})

fs.copyFileSync(
  path.join(rootDir, 'packages', 'ui', 'renderer', 'index.html'),
  path.join(distDir, 'index.html'),
)

// 4. Package standalone Windows portable directory if Electron dist is present
if (fs.existsSync(electronDistDir)) {
  fs.rmSync(releaseAppDir, { recursive: true, force: true })
  fs.cpSync(electronDistDir, releaseAppDir, { recursive: true })

  // Rename electron.exe -> Pagekin-Next.exe
  const defaultExe = path.join(releaseAppDir, 'electron.exe')
  const brandedExe = path.join(releaseAppDir, 'Pagekin-Next.exe')
  if (fs.existsSync(defaultExe)) {
    fs.renameSync(defaultExe, brandedExe)
  }

  const resourcesApp = path.join(releaseAppDir, 'resources', 'app')
  fs.mkdirSync(resourcesApp, { recursive: true })
  fs.cpSync(distDir, path.join(resourcesApp, 'dist'), { recursive: true })
  fs.cpSync(distElectronDir, path.join(resourcesApp, 'dist-electron'), { recursive: true })

  const appPkg = {
    name: 'pagekin-next',
    version: '2.0.0-alpha.1',
    type: 'module',
    main: 'dist-electron/main.mjs',
  }
  fs.writeFileSync(path.join(resourcesApp, 'package.json'), JSON.stringify(appPkg, null, 2))
}

console.log('Build & package succeeded:')
console.log(' - dist-electron/main.mjs:', fs.statSync(path.join(distElectronDir, 'main.mjs')).size, 'bytes')
console.log(' - dist-electron/preload.cjs:', fs.statSync(path.join(distElectronDir, 'preload.cjs')).size, 'bytes')
console.log(' - dist/renderer.js:', fs.statSync(path.join(distDir, 'renderer.js')).size, 'bytes')
if (fs.existsSync(releaseAppDir)) {
  console.log(' - release/Pagekin-Next-win32-x64/Pagekin-Next.exe ready!')
}
