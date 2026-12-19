import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      // dev: forward websocket + api to the game server
      '/health': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
});
