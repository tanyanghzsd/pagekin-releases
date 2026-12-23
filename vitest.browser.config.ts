import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify('1.5.3') },
  test: {
    include: ['src/**/*.browser.tsx', 'src/**/*.browser.ts'],
    setupFiles: ['test/setup-locale.ts', 'test/setup-paper-ink.ts', 'test/setup-stage-styles.ts'],
    testTimeout: 30000,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { executablePath: process.env.CHROME_PATH } }),
      instances: [{ browser: 'chromium' }],
    },
  },
})
