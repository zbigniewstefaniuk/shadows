import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const logDiagnostics = process.env.REACT_COMPILER_LOG === '1';
const serverPaths = ['/api', '/assets', '/frames', '/renders', '/clear', '/encode', '/master'];

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      addExtensions: true,
      quoteStyle: 'single',
      semicolons: true,
    }),
    react({ compiler: logDiagnostics ? { logDiagnostics: true } : true }),
  ],
  build: { outDir: 'dist', assetsDir: 'app', emptyOutDir: true, target: 'es2022' },
  server: { port: 5173, proxy: Object.fromEntries(serverPaths.map(path => [path, 'http://127.0.0.1:8771'])) },
});
