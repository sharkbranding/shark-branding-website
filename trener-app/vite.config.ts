import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const brand = process.env.VITE_BRAND_NAME || 'Mario';
// Adresa a verejný (anon) kľúč Supabase – stačí jedna z podporovaných premenných
// (vlastné VITE_*, bežné SUPABASE_*, alebo premenné z rozšírenia Supabase na Netlify).
const env = process.env;
const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL || env.SUPABASE_DATABASE_URL || '';
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '';

export default defineConfig({
  define: {
    __SUPABASE_URL__: JSON.stringify(supabaseUrl),
    __SUPABASE_ANON_KEY__: JSON.stringify(supabaseAnonKey),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: `${brand} · osobný tréner`,
        short_name: brand,
        description: 'Tréningy, jedálniček, check-iny a pokrok v jednej aplikácii.',
        lang: 'sk',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#111111',
        theme_color: '#111111',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/\.netlify\//],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // dáta zo Supabase sa necachujú – vždy aktuálne a súkromné
        runtimeCaching: [
          { urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//, handler: 'CacheFirst', options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 31536000 } } },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
} as never);
