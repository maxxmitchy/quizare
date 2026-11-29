import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, loadEnv} from 'vite';
import {getValidatedFirebaseClientConfig} from './src/config/firebaseEnv.ts';

const rootDir = import.meta.dirname;

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, rootDir, '');

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'validate-firebase-env-on-build',
        apply: 'build',
        buildStart(): void {
          getValidatedFirebaseClientConfig({ ...env, MODE: mode });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generated image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Local-only staging rehearsal: keep browser API calls same-origin and proxy
      // them to the local API. This is never enabled for production builds/hosts.
      ...(mode === 'staging' && env.VITE_QUIZARE_LOCAL_API_PROXY === 'true' ? {
        proxy: {
          '/v1': {
            target: 'http://127.0.0.1:8080',
            changeOrigin: true,
            configure: (proxy) => {
              proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
            },
          },
          '/health': {
            target: 'http://127.0.0.1:8080',
            changeOrigin: true,
          },
        },
      } : {}),
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react-vendor', test: /node_modules\/(react|react-dom|scheduler)\// },
              { name: 'firebase-firestore', test: /node_modules\/(?:@firebase\/firestore|firebase\/firestore)\// },
              { name: 'firebase-auth', test: /node_modules\/(?:@firebase\/auth|firebase\/auth)\// },
              { name: 'firebase-core', test: /node_modules\/(?:@firebase\/(?:app|component|logger|util)|firebase\/app)\// },
              { name: 'firebase-vendor', test: /node_modules\/(?:firebase|@firebase)\// },
              { name: 'motion-vendor', test: /node_modules\/motion\// },
            ],
          },
        },
      },
    },
  };
});
