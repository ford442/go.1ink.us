import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { noscriptCatalog } from './vite-plugins/noscriptCatalog'
import { projectPages } from './vite-plugins/projectPages'
import { projectSchema } from './vite-plugins/projectSchema'

// Build pipeline: Vite 7 + Rollup (see AGENTS.md). The JS app has no
// compile_commands.json or CMake. The one native toolchain in the repo builds
// the optional C++ packages (`npm run build:wasm`): the visual core
// (packages/visual-core) and the SGP4 orbit core (packages/orbit-core), whose
// prebuilt .wasm files are committed under src/. Vite only sees them as assets
// (`new URL('./<name>.wasm', import.meta.url)` inside the visuals worker and the
// lazy Orbital Ops code), so this build never needs Emscripten.

const LAZY_VENDOR_CHUNKS = /vendor-force-graph|vendor-three|vendor-webgpu|MatrixRain|SystemMap|SystemConstellation|HoloTerminal|OmniPalette|Screensaver|ShortcutCheatsheet|LoadoutsBootstrap|LoadoutPanel|loadoutCodec|loadoutIds/

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    react(),
    // Catalog pipeline (src/data/project.schema.json): validate projects.json
    // and keep the generated types fresh, then emit /p/<slug>/ share pages and
    // sitemap.xml from it. None of it ships JS.
    projectSchema(),
    projectPages(),
    noscriptCatalog(),
    VitePWA({
      registerType: 'autoUpdate',
      // Listed per folder, not `images/**/*`: includeAssets become manifest entries that
      // bypass `globIgnores`, and images/og/ (link-preview JPEGs for crawlers) must stay out.
      includeAssets: ['vite.svg', 'pwa/**/*', 'images/projects/**/*', 'images/brand/**/*'],
      manifest: {
        name: '1ink Command Center',
        short_name: '1ink CC',
        description: 'Browse the go.1ink.us project catalog offline. External apps open when online.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        orientation: 'any',
        categories: ['productivity', 'utilities'],
        icons: [
          {
            src: '/pwa/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/pwa/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // `.wasm` is deliberately not precached: only Full-mode sessions ever
        // fetch the visual core, and only Orbital Ops (with a TLE orbit in the
        // catalog) fetches the orbit core, so precaching would download both for
        // everyone. The runtime rule below caches each on first use.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,avif,woff2,json}'],
        // The /p/<slug>/ share pages are standalone documents for crawlers and link
        // previews, not part of the app shell: keep them out of the precache so
        // installing the PWA doesn't download them.
        // The WebGPU chunks (the constellation globe, and the ambient engines the
        // visuals worker loads only when opted in) are for capable GPUs only.
        globIgnores: ['**/SystemConstellationGpu-*.js', '**/vendor-webgpu-*.js', '**/loadGpuCore-*.js', 'p/**', 'images/og/**'],
        navigateFallback: '/index.html',
        // ...and make sure a navigation to one is answered by the network, not by
        // the SPA shell the fallback would otherwise hand back for any URL.
        navigateFallbackDenylist: [/^\/api\//, /^\/p\//],
        runtimeCaching: [
          {
            // The WASM cores: the visual core (visuals worker, Full mode) and
            // the SGP4 orbit core (Orbital Ops). Hashed filenames, so
            // cache-first is safe; keeps both on the WASM path offline instead
            // of falling back to the JS engines / Keplerian model. The cache
            // name predates the orbit core; renaming it would orphan the old one.
            urlPattern: /\/assets\/.+\.wasm$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'visual-core-wasm',
              expiration: {
                maxEntries: 6,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\/images\/.+\.(?:webp|avif|png|jpe?g|svg)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'catalog-images',
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-shell',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
    {
      name: 'add-css-charset',
      transformIndexHtml(html) {
        return html.replace(
          /<link rel="stylesheet"/g,
          '<link rel="stylesheet" charset="utf-8"'
        );
      }
    }
  ],
  // `src/lib/visuals/worker/visualWorker.ts` is loaded via `new Worker(new URL(...), { type: 'module' })`
  // (OffscreenWorkerBackend / VisualWorkerClient) — bundle it as ES so dev and build match.
  worker: {
    format: 'es',
  },
  server: {
    strictPort: true,
    host: true,
  },
  preview: {
    strictPort: true,
    host: true,
  },
  build: {
    sourcemap: false,
    reportCompressedSize: true,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies(_filename, deps) {
        // Keep heavy on-demand views off the critical path
        return deps.filter((dep) => !LAZY_VENDOR_CHUNKS.test(dep));
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;

          if (id.includes('/three/build/three.webgpu.js')) {
            return 'vendor-webgpu';
          }
          if (id.includes('three') || id.includes('@react-three')) {
            return 'vendor-three';
          }
          // force-graph stays in the lazy SystemMap chunk (no manual split)
          if (id.includes('framer-motion')) {
            return 'vendor-motion';
          }
          if (id.includes('react-dom') || id.includes('/react/')) {
            return 'vendor-react';
          }
        },
      },
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'framer-motion'],
  },
})
