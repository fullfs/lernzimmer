import { build } from 'vite'
const result = await build({
  logLevel: 'error',
  build: {
    ssr: 'content.ts',
    write: false,
    copyPublicDir: false,
    rollupOptions: { output: { paths: { vue: import.meta.resolve('vue') } } },
  },
})
const code = result.output.find((chunk) => chunk.isEntry).code
export const { books, G, glossIdx, token } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
)
