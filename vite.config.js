import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2500,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallbackDenylist: [/[?&]code=/],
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
              cacheName: 'archive-files',
              expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/rest/v1/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'archive-api',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
        ],
      },
      manifest: {
        name: 'Research Archive',
        short_name: 'Archive',
        theme_color: '#23241F',
        background_color: '#F2EEE4',
        display: 'standalone',
      },
    }),
  ],
})
