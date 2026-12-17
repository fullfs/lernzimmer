import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  root: 'src',
  base: './',
  plugins: [vue()],
  publicDir: 'public',
  define: { __VERSION__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        entryFileNames: 'app.js',
        assetFileNames: '[name][extname]',
      },
    },
  },
})
