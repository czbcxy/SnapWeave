import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    electron([
      { entry: 'electron/main.ts' },
      {
        entry: 'electron/preload.ts',
        onstart(options) {
          options.reload();
        },
      },
    ]),
  ],
  build: {
    rollupOptions: {
      input: {
        capsule: resolve(__dirname, 'capsule.html'),
        studio: resolve(__dirname, 'studio.html'),
        export: resolve(__dirname, 'export.html'),
        snip: resolve(__dirname, 'snip.html'),
      },
    },
  },
});
