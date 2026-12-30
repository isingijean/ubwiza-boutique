import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const frontendPort = Number(env.FRONTEND_PORT || 5173);
  const backendPort = Number(env.BACKEND_PORT || 8002);
  const backendUrl = env.VITE_BACKEND_URL
    || env.VITE_API_URL
    || `http://127.0.0.1:${backendPort}`;

  return {
    plugins: [
      react(),
      tailwind(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['logo.png'],
        manifest: {
          name: 'Ubwiza Boutique',
          short_name: 'Ubwiza',
          description: 'Offline-first boutique inventory and point-of-sale app.',
          theme_color: '#4338ca',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
        },
        devOptions: { enabled: true },
      }),
    ],
    server: {
      host: env.FRONTEND_HOST || '0.0.0.0',
      port: frontendPort,
      proxy: {
        '/api': backendUrl,
        '/uploads': backendUrl,
        '/logo.png': backendUrl,
      },
    },
  };
});
