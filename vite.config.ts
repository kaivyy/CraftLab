import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3333,
    strictPort: true,
    watch: {
      ignored: ['**/test-results/**', '**/playwright-report/**', '**/e2e/**', '**/dist/**'],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3333,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
          charts: ['recharts'],
          math: ['mathjs'],
        },
      },
    },
  },
});
