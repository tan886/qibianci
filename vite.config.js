import { defineConfig } from 'vite';

// base: './' 让 dist 可以直接被 Capacitor 以 file:// 方式加载
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
