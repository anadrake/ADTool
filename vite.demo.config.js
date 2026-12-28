import react from '@vitejs/plugin-react';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const demo = (file) => fileURLToPath(new URL(`web/demo/${file}`, import.meta.url));
const OUT = fileURLToPath(new URL('dist-demo/', import.meta.url));

/**
 * The demo for GitHub Pages: the same screens, with saved answers in place of the server. Build it with
 * npm run demo
 */
export default defineConfig({
  root: 'web',
  base: '/ADTool/',
  publicDir: 'demo/public',
  plugins: [
    react(),
    // Pages answers an unknown address, such as a reloaded project, with 404.html. It holds the same app.
    { name: 'pages', closeBundle: () => copyFileSync(`${OUT}index.html`, `${OUT}404.html`) },
  ],
  resolve: { alias: [{ find: /^\.\/api\.js$/, replacement: demo('api.js') }, { find: /^\.\/demo\.jsx$/, replacement: demo('demo.jsx') }] },
  build: { outDir: OUT, emptyOutDir: true, chunkSizeWarningLimit: 1000 },
});
