import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

// navegador pré-instalado no ambiente de CI/nuvem, se existir
const chromium = process.env.PW_CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4319/',
    trace: 'off',
    launchOptions: chromium ? { executablePath: chromium } : {},
  },
  webServer: {
    // build com URL de Supabase simulada (somente testes)
    command: 'npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4319 --strictPort',
    url: 'http://localhost:4319/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'iPhone 15', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    { name: 'iPhone SE', use: { ...devices['iPhone SE'], browserName: 'chromium' } },
    { name: 'Galaxy S24', use: { ...devices['Galaxy S9+'], viewport: { width: 412, height: 915 }, browserName: 'chromium' } },
    { name: 'iPad', use: { ...devices['iPad (gen 7)'], browserName: 'chromium' } },
    { name: 'Desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
})
