import react from '@vitejs/plugin-react';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const online = (file) => fileURLToPath(new URL(`web/demo/${file}`, import.meta.url));
const OUT = fileURLToPath(new URL('dist-demo/', import.meta.url));

// Visitors keep their keys in this page, so it only ever runs its own code. The upscaler is WebAssembly, which needs its own word.
const RULES = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src * data: blob:; media-src * data: blob:; connect-src * data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

/**
 * The online version for GitHub Pages: the same app without a server, see web/demo/ask.js. Build it with
 * npm run demo
 */
export default defineConfig({
  root: 'web',
  base: '/ADTool/',
  publicDir: 'demo/public',
  plugins: [
    react(),
    {
      name: 'pages',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RULES }, injectTo: 'head-prepend' }],
      // Pages answers an unknown address, such as a reloaded project, with 404.html. It holds the same app.
      closeBundle: () => copyFileSync(`${OUT}index.html`, `${OUT}404.html`),
    },
  ],
  resolve: { alias: [{ find: /^\.\/ask\.js$/, replacement: online('ask.js') }, { find: /^node:.+$/, replacement: online('node.js') }] },
  assetsInclude: ['**/*.onnx'],
  worker: { format: 'es' },
  build: { outDir: OUT, emptyOutDir: true, chunkSizeWarningLimit: 1000 },
});
