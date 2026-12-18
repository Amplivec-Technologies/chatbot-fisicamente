import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

const sourceRepositoryUrl =
  'https://github.com/Amplivec-Technologies/chatbot-fisicamente';

const sourceRevision = process.env.SOURCE_REVISION;

export default defineConfig({
  plugins: [
    cloudflare(),
    {
      name: 'versioned-source-links',
      transformIndexHtml(html) {
        if (!sourceRevision || !/^[0-9a-f]{40}$/.test(sourceRevision)) {
          return html;
        }

        return html
          .replace(
            `${sourceRepositoryUrl}/tree/main`,
            `${sourceRepositoryUrl}/tree/${sourceRevision}`,
          )
          .replace(
            `${sourceRepositoryUrl}/blob/main/LICENSE`,
            `${sourceRepositoryUrl}/blob/${sourceRevision}/LICENSE`,
          );
      },
    },
  ],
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
