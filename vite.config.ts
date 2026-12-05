import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import pricing from './supabase/functions/_shared/pricing.json';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    base: env.VITE_BASE_PATH || './',
    plugins: [
      react(),
      {
        // Publish the single price list so the Cloud Run worker can check its copy against it.
        name: 'publish-pricing',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'pricing.json', source: JSON.stringify(pricing, null, 2) });
        },
      },
    ],
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
