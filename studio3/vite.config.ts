import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const logDiagnostics = process.env.REACT_COMPILER_LOG === '1';
const serverPaths = ['/api', '/assets', '/frames', '/renders'];

const sourceFolder = join(import.meta.dirname, 'src');
const tracerFolder = join(sourceFolder, 'ray-tracer');

function sceneCode(): string {
  const tracerFiles = readdirSync(tracerFolder, { recursive: true, encoding: 'utf8' })
    .filter(file => extname(file))
    .sort()
    .map(file => join(tracerFolder, file));
  const hash = createHash('sha256');
  for (const file of [join(sourceFolder, 'ray-scene-tracer.ts'), ...tracerFiles]) hash.update(readFileSync(file));
  return hash.digest('hex');
}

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
  define: { SCENE_CODE: JSON.stringify(sceneCode()) },
  build: { outDir: 'dist', assetsDir: 'app', emptyOutDir: true, target: 'es2022' },
  server: { port: 5173, proxy: Object.fromEntries(serverPaths.map(path => [path, 'http://127.0.0.1:8771'])) },
});
