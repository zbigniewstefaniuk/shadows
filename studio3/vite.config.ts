import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const logDiagnostics = process.env.REACT_COMPILER_LOG === '1';

export default defineConfig({
  plugins: [react({ compiler: logDiagnostics ? { logDiagnostics: true } : true })],
  base: '/studio3/dist/',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  server: {
    port: 5173,
    proxy: {
      '/assets': 'http://127.0.0.1:8771',
      '/js': 'http://127.0.0.1:8771',
      '/frames': 'http://127.0.0.1:8771',
      '/clear': 'http://127.0.0.1:8771',
      '/encode': 'http://127.0.0.1:8771',
      '/api': 'http://127.0.0.1:8771',
    },
  },
});
