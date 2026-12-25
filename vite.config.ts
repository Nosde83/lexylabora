import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const buildId = String(Date.now());
  const builtAt = new Date().toISOString();

  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'admin-apple-touch-icon.png',
          'admin-pwa-192x192.png',
          'admin-pwa-512x512.png',
          'admin-pwa-maskable-512x512.png',
          'worker-apple-touch-icon.png',
          'worker-pwa-192x192.png',
          'worker-pwa-512x512.png',
          'worker-pwa-maskable-512x512.png',
          'sw-notifications.js',
          'app-icon.png',
          'assets/aistudio/_cone_3D_de_Tribunal_com_Clipboard_e_Martelo_1455b98f.png',
        ],
        manifest: false,
        workbox: {
          importScripts: ['/sw-notifications.js'],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,ico,png,svg,jpg,woff2}'],
          globIgnores: ['**/app-version.json', '**/*.webmanifest'],
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: ({url}) => url.pathname.endsWith('.webmanifest'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'lexlabora-manifests-v3',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 6,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'lexlabora-route-html-v3',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
          navigateFallbackAllowlist: [/^\/__pwa_offline__$/],
          suppressWarnings: true,
        },
      }),
      // Emit a fresh build version descriptor on every production build so clients detect republished updates even outside SW cycles
      {
        name: 'write-app-version-json',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            let releaseNotes: Record<string, unknown> = {};
            try {
              const releaseNotesPath = path.resolve(__dirname, 'src/config/release-notes.json');
              if (fs.existsSync(releaseNotesPath)) {
                releaseNotes = JSON.parse(fs.readFileSync(releaseNotesPath, 'utf8')) as Record<string, unknown>;
              }
            } catch {
              releaseNotes = {};
            }
            fs.writeFileSync(
              path.join(distDir, 'app-version.json'),
              JSON.stringify(
                {
                  buildId,
                  builtAt,
                  ...releaseNotes,
                },
                null,
                2
              ),
              'utf8'
            );
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
