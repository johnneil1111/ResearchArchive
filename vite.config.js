import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative paths, so the site works from a sub-folder address such as
  // https://yourname.github.io/research-archive/ as well as locally.
  base: './',
  build: {
    chunkSizeWarningLimit: 2500,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // src/lib/updates.js installs updates once nothing is waiting to be saved
      injectRegister: false,
      // Caches the app itself so it opens quickly and works offline. Your
      // archive's records are kept on the device separately (IndexedDB);
      // photos need a connection, as they're fetched from OneDrive.
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallbackDenylist: [/[?&]code=/],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'Research Archive',
        short_name: 'Archive',
        theme_color: '#23241F',
        background_color: '#F2EEE4',
        display: 'standalone',
        start_url: './',
        scope: './',
      },
    }),
  ],
})
