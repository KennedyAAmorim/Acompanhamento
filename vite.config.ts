import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  // caminho relativo: funciona no GitHub Pages (subpasta), Vercel/Netlify, Capacitor e Tauri
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: './',
        name: 'Mesa KA · Performance',
        short_name: 'Mesa KA',
        description: 'Acompanhamento de performance de vendas da equipe',
        lang: 'pt-BR',
        start_url: './',
        scope: './',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        background_color: '#f3f5f2',
        theme_color: '#1f6b4e',
        categories: ['business', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // exportação (PDF/Excel) é baixada só quando usada
        globIgnores: ['**/exportacao-*.js', '**/purify.es-*.js', '**/index.es-*.js', '**/html2canvas*.js'],
        navigateFallback: 'index.html',
        // dados (Supabase) nunca são servidos do cache
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('chart.js') || id.includes('react-chartjs')) return 'graficos'
          if (id.includes('@supabase')) return 'supabase'
          if (id.includes('jspdf') || id.includes('write-excel-file') || id.includes('html2canvas') || id.includes('fflate')) return 'exportacao'
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/db/**/*.test.ts'],
    environment: 'node',
  },
})
