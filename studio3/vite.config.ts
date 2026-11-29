import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built into ./dist and served by tools/studio_server.py at http://127.0.0.1:8771/studio3/dist/
// (the same server provides /assets, /js/targets.js, /frames, /encode and /api).
//
// React Compiler: the native (Rust) port via oxc-transform-react — no Babel.
// Run with REACT_COMPILER_LOG=1 to print recoverable diagnostics (components the compiler skipped and why).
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
