import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Normal builds (the public site) never include book content: '@cvc-book' points at an empty stub.
// `vite build --mode cvc` builds a single, self-contained HTML file with Book 1 for private preview.
export default defineConfig(({ mode }) => {
  const cvc = mode === 'cvc';
  return {
    base: './',
    define: { __CVC_PREVIEW__: JSON.stringify(cvc) },
    resolve: {
      alias: {
        '@cvc-book': fileURLToPath(new URL(cvc ? './content-private/cvc/book1-app.json' : './src/cvc-none.json', import.meta.url)),
      },
    },
    plugins: cvc ? [viteSingleFile()] : [],
    build: cvc ? { outDir: 'dist-cvc', emptyOutDir: true } : {},
  };
});
