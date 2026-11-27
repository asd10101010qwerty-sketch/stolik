import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const apiPort = process.env.PORT ?? '3001';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  resolve: { alias: { '@shared': path.resolve('shared') } },
  server: {
    port: 5173,
    host: true,
    // xfwd передаёт исходный адрес (localhost:5173), чтобы QR-код вёл на сайт, а не на API
    proxy: { '/api': { target: `http://localhost:${apiPort}`, xfwd: true } },
  },
  build: { outDir: path.resolve('dist'), emptyOutDir: true },
});
