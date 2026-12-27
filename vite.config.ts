import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'rimfront-offline-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(file=>/\.(js|css)$/.test(file)).sort();
      if (!files.some(file=>file.endsWith('.js'))) this.error('Missing RimFront application bundle');
      const template = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
      const marker = '/* rimfront-assets */ []';
      if (!template.includes(marker)) this.error('Missing service worker entry point');
      const source = template.replace(marker, JSON.stringify(files.map(file=>'/'+file)));
      this.emitFile({type:'asset', fileName:'sw.js', source});
    },
  }],
  server: {
    port: 5173,
    host: true,
  },
});
