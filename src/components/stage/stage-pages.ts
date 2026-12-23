import { basicSetup, EditorView } from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { lazyPage } from './lazy-page'

const setup = lazyPage(() => import('./setup/StageSetup'), 'StageSetup')
const settings = lazyPage(() => import('./settings/StageSettings'), 'StageSettings')

export const SetupPage = setup.Page
export const SettingsPage = settings.Page

/** 外壳空下来后预先载入设定页与设置页的代码。 */
export function preloadStagePages(): void {
  void setup.preload()
  void settings.preload()
  // Decoding the bundled CJK font can occupy a frame or more. Start it
  // during library idle time, respecting the user's writing font choice.
  if (typeof document !== 'undefined' && document.fonts) {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-writing').trim()
    if (family) {
      const font = `16px ${family}`
      void document.fonts.load(font, '正文').then(() => {
        const canvas = document.createElement('canvas').getContext('2d')
        if (!canvas) return
        canvas.font = font
        canvas.measureText('正文 123 abc')
      }).catch(() => undefined)
    }
    // Initialise CodeMirror's parser, styles and plugins off-screen once.
    // No editor store, project content or focus is attached to this view.
    if (!document.querySelector('.cm-editor')) {
      const view = new EditorView({
        doc: '正文',
        extensions: [basicSetup({ autocompletion: false, completionKeymap: false }), markdown(), EditorView.lineWrapping],
      })
      view.destroy()
    }
  }
}
