import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    {
      // Inline the pre-paint theme script. As an external classic script it is
      // the last render-blocking subresource before the boot shell can paint;
      // inlined, first paint needs only the document itself. The production
      // CSP stays strict: the server hashes inline scripts found in
      // index.html and allows them via sha256 sources (script-src stays
      // 'self' + hashes, no 'unsafe-inline').
      name: 'trek:inline-theme-boot',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const src = readFileSync(new URL('./public/theme-boot.js', import.meta.url), 'utf8');
          return html.replace('<script src="/theme-boot.js"></script>', `<script>${src}</script>`);
        },
      },
    },
    {
      // Inline the boot shell's logos as data URIs so the largest contentful
      // paint needs no network fetch at all — the image ships inside the
      // document and paints the moment layout runs.
      name: 'trek:inline-boot-logos',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          for (const name of ['logo-dark', 'logo-light']) {
            const svg = readFileSync(new URL(`./public/${name}.svg`, import.meta.url));
            const uri = `data:image/svg+xml;base64,${svg.toString('base64')}`;
            html = html.replace(`src="/${name}.svg"`, `src="${uri}"`);
          }
          return html;
        },
      },
    },
    {
      // Move stylesheet links out of <head> to the end of <body>. The boot
      // shell (#boot-shell, inline-styled markup above these links) can then
      // paint as soon as the document arrives instead of waiting for the app
      // stylesheet and the font CSS to download. Content above a body-level
      // stylesheet link is allowed to render; React mounts into #root, which
      // sits above the links, and the CSS is long since loaded by the time the
      // entry module executes (it is a fraction of the entry script's size).
      name: 'trek:deferred-stylesheets',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const links = [];
          html = html.replace(/[ \t]*<link[^>]*rel="stylesheet"[^>]*>\n?/g, (m) => {
            links.push(m.trim());
            return '';
          });
          if (!links.length) return html;
          return html.replace('</body>', `  ${links.join('\n  ')}\n  </body>`);
        },
      },
    },
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,ttf}'],
        // The ~1500 per-icon chunks (dynamic icon-by-name lookups) are fetched
        // on demand; precaching them would balloon SW installs.
        globIgnores: ['**/licons/**'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
          /^\/api/,
          /^\/uploads/,
          /^\/mcp/,
          /^\/oauth\//,
          /^\/.well-known\//,
          /^\/plugin-frame\//,
        ],
        runtimeCaching: [
          {
            // Carto map tiles (default provider)
            // maxEntries MUST stay >= MAX_TILES in src/sync/tilePrefetcher.ts
            // (both are 12288) so prefetched tiles aren't evicted on arrival.
            urlPattern: /^https:\/\/[a-d]\.basemaps\.cartocdn\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 12288, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // OpenStreetMap tiles (fallback / alternative)
            // Shares the 'map-tiles' cache; keep maxEntries equal to the Carto
            // rule above and MAX_TILES in src/sync/tilePrefetcher.ts (12288).
            urlPattern: /^https:\/\/[a-c]\.tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 12288, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Mapbox GL style, glyphs, sprites and vector tiles. Best-effort
            // offline only: opportunistically caches what the user has already
            // viewed online. Full pre-download offline maps require the Leaflet
            // renderer (raster prefetch in tilePrefetcher.ts) — the GL vector
            // pipeline is not prefetched. StaleWhileRevalidate keeps the basemap
            // fresh online while still serving from cache when offline. Mapbox
            // sends CORS, so responses are non-opaque (real 200s, no quota pad).
            urlPattern: /^https:\/\/(api\.mapbox\.com|[a-d]\.tiles\.mapbox\.com)\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'mapbox-tiles',
              expiration: { maxEntries: 3000, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // OpenFreeMap MapLibre style, glyphs, sprites and vector tiles.
            // Same best-effort offline model as Mapbox GL: viewed resources are
            // reused from cache, but the vector tile pipeline is not prefetched.
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'openfreemap-tiles',
              expiration: { maxEntries: 3000, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // API calls — network only. We deliberately do NOT cache API
            // responses in the Service Worker: Workbox keys entries by URL and
            // cannot vary on the httpOnly session cookie, so a shared device
            // could serve one user's cached data to the next (cross-user leak).
            // Offline reads are served from the per-user IndexedDB cache via the
            // repo layer instead. The urlPattern is kept so these requests still
            // bypass the SPA navigation fallback.
            urlPattern: /\/api\/(?!auth|admin|backup|settings|health).*/i,
            handler: 'NetworkOnly',
          },
          {
            // Uploaded files (photos, covers — public assets only)
            urlPattern: /\/uploads\/(?:covers|avatars)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'user-uploads',
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      manifest: {
        name: 'TREK \u2014 Travel Planner',
        short_name: 'TREK',
        description: 'Travel Resource & Exploration Kit',
        theme_color: '#111827',
        background_color: '#0f172a',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        categories: ['travel', 'navigation'],
        icons: [
          { src: 'icons/apple-touch-icon-180x180.png', sizes: '180x180', type: 'image/png' },
          { src: 'icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  build: {
    sourcemap: false,
    // No modulepreload hints: the entry script's own dependency graph fetches
    // the same chunks moments later, while the hints held ~200KB of JS at High
    // priority ahead of the LCP image's Medium-priority fetch.
    modulePreload: false,
    rollupOptions: {
      output: {
        // Per-icon dynamic chunks get their own directory so the service
        // worker precache can exclude them (see globIgnores above).
        chunkFileNames(chunkInfo) {
          if (chunkInfo.facadeModuleId?.includes('lucide-react/dist/esm/icons/')) {
            return 'assets/licons/[name]-[hash].js';
          }
          return 'assets/[name]-[hash].js';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/plugin-frame': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'http://localhost:3001',
        ws: true,
      },
      '/mcp': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      // OAuth 2.1 endpoints handled by backend (SDK authorize handler + token/revoke)
      // /oauth/authorize goes to backend so the SDK can redirect to /oauth/consent
      // /oauth/consent is served by Vite as a SPA route (no proxy entry needed)
      '/oauth/authorize': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/oauth/token': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/oauth/register': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/oauth/revoke': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/.well-known': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
