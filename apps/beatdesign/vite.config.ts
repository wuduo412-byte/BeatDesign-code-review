import { createHash } from 'node:crypto';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import mdx from '@mdx-js/rollup';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';

import { paraglideCompilerOptions } from './src/config/paraglide.ts';
import { shouldNormalizeProjectAssetMediaRequest } from './src/lib/project-asset-media-request.ts';

export default defineConfig({
  // A test workspace can run beside the main studio with different plugins.
  // Keep its optimized dependencies out of the main dev server's cache.
  cacheDir: process.env.BEATDESIGN_DATA_DIR
    ? 'node_modules/.vite-' + createHash('sha256').update(process.env.BEATDESIGN_DATA_DIR).digest('hex').slice(0, 12)
    : undefined,
  server: {
    host: '127.0.0.1',
    port: 3020,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    {
      name: 'beatdesign-project-asset-media-routes',
      enforce: 'pre',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const destination = request.headers['sec-fetch-dest'];
          if (
            shouldNormalizeProjectAssetMediaRequest({
              method: request.method,
              url: request.url,
              destination:
                typeof destination === 'string' ? destination : undefined,
            })
          ) {
            delete request.headers['sec-fetch-dest'];
          }
          next();
        });
      },
    },
    // MDX must run before the react plugin so JSX in compiled MDX gets transformed.
    { enforce: 'pre', ...mdx({ providerImportSource: '@mdx-js/react' }) },
    tailwindcss(),
    ...(process.env.BEATDESIGN_USE_COMPILED_LOCALES === "1" ? [] : [paraglideVitePlugin(paraglideCompilerOptions)]),
    tanstackStart({
      srcDirectory: 'src',
    }),
    viteReact(),
    nitro(),
  ],
});

