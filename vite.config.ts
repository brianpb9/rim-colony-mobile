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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) {
              return 'react-vendor';
            }
            if (id.includes('/lucide-react/')) {
              return 'lucide-icons';
            }
            if (
              id.includes('/jsqr/') ||
              id.includes('/qrcode/') ||
              id.includes('/dijkstrajs/') ||
              id.includes('/encode-utf8/') ||
              id.includes('/pngjs/')
            ) {
              return 'qr-vendor';
            }
          }
          if (id.includes('/src/components/CharacterPortraitSVG.tsx')) {
            return 'ui-portraits';
          }
          if (id.includes('/src/components/BuildIcon.tsx')) {
            return 'ui-icons';
          }
          if (id.includes('/src/game/story/starts/')) {
            return 'story-starts';
          }
          if (
            id.includes('/src/game/') &&
            !id.includes('/src/game/renderer.ts') &&
            !id.includes('/src/game/world/')
          ) {
            return 'game-sim';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
