import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const frontendPort = Number(env.FRONTEND_PORT || 5173);
  const backendPort = Number(env.BACKEND_PORT || 8002);
  const backendUrl = env.VITE_BACKEND_URL
    || env.VITE_API_URL
    || `http://127.0.0.1:${backendPort}`;

  return {
    plugins: [react(), tailwind()],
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
