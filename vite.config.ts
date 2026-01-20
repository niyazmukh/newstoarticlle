import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    const base = (env.VITE_BASE || '/').trim() || '/';
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      base,
      plugins: [react()],
      // Do not inject sensitive server-side API keys into the client bundle.
      // Use server-side environment variables for secrets and use VITE_ prefixed
      // variables for non-sensitive values that must be available client-side.
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
