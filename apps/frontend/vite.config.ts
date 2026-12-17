import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
  build: {
    rollupOptions: {
      input: {
        chat: fileURLToPath(new URL('index.html', import.meta.url)),
        privacy: fileURLToPath(
          new URL('politica-de-privacidad.html', import.meta.url),
        ),
        terms: fileURLToPath(new URL('terminos-de-uso.html', import.meta.url)),
      },
    },
  },
});
