import { defineConfig } from 'vite';
// VITE_IOS=1 makes the copy that is packed into the iPhone app (see mobile/), VITE_SHOT=1 adds the scenes for the App Store pictures (src/shots.js)
// FILM=1 (npm run film) serves the trailer tools: the page is not reloaded in the middle of filming when a file changes
export default defineConfig({ base: './', define: { __IOS__: process.env.VITE_IOS === '1', __SHOT__: process.env.VITE_SHOT === '1' }, build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 }, server: process.env.FILM ? { hmr: false } : {} });
