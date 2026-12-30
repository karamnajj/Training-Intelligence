import 'dotenv/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {firebaseTargetTag, resolveFirebaseTarget} from './firebaseTarget';

/** Writes the chosen Firebase project into the page, where src/lib/firebase.ts reads it. */
function firebaseTargetPlugin(): Plugin {
  const tag = firebaseTargetTag(resolveFirebaseTarget(process.env));
  return {
    name: 'firebase-target',
    transformIndexHtml: {
      order: 'post',
      handler: html => html.replace('</head>', () => `  ${tag}\n  </head>`),
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), firebaseTargetPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify: file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
