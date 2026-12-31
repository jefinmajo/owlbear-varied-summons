import { resolve } from 'path';
import { defineConfig } from 'vite';

// `npm run dev:ui` swaps the Owlbear SDK for a stub so preview.html can be
// opened in a normal browser. A real build always uses the real SDK.
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: mode === 'preview'
      ? { '@owlbear-rodeo/sdk': resolve(__dirname, 'preview/sdk-stub.js') }
      : {},
  },
  server: {
    watch: {
      // The headless-browser profile lives under .cache and churns constantly;
      // watching it spams reloads and slows the dev server to a crawl.
      ignored: ['**/.cache/**', '**/dist/**'],
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        selector: resolve(__dirname, 'choose-monster.html'),
      },
    },
  },
}));
