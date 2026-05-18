import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    '__BUILD_DATE__': JSON.stringify(new Date().toLocaleDateString('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('.')) // YYYY.MM.DD
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      workbox: {
        // Serve the cached SPA shell for any navigation request that
        // can't reach the network — so the app boots offline once it's
        // been visited at least once, and unknown URLs hit our in-app
        // 404 instead of the browser's offline error page.
        navigateFallback: 'index.html',
        // Don't try to serve the fallback for asset URLs (JS/CSS/img).
        navigateFallbackDenylist: [/^\/api\//, /\.[a-z0-9]+$/i],
      },
      manifest: {
        name: 'UnifyStudy',
        short_name: 'UnifyStudy',
        description: 'The Ultimate Student Productivity Hub',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'standalone',
        icons: [
          {
            src: 'android-chrome-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  base: command === 'serve' ? '/' : './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/database', 'firebase/storage', 'firebase/analytics'],
          ui: ['framer-motion', 'lucide-react', 'react-router-dom']
        }
      }
    }
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler' // or "modern"
      }
    }
  }
}))
