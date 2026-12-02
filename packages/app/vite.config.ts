import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the Vite server proxies API, socket and image requests to the
// Trayful server started by `pnpm dev` (default port 4317). The proxy keeps the
// address the page asked for (no `changeOrigin`): Trayful takes a page on this
// computer for its own only when its origin is that address.
const server = `http://127.0.0.1:${process.env.TRAYFUL_PORT ?? 4317}`;

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: server, changeOrigin: false },
      '/project-files': { target: server, changeOrigin: false },
      '/ws': { target: server.replace('http', 'ws'), ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
