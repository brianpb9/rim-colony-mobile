import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'server.mjs'))) {
      return dir;
    }
  }
  return process.cwd();
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function startDistServer(root: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [path.join(root, 'server.mjs')], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`server.mjs did not start within 5000ms on port ${port}`));
    }, 5000);

    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      if (String(chunk).includes(`listening on port ${port}`)) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`server.mjs exited early with code ${code}: ${stderr}`));
    });
  });

  return child;
}

export async function runPerfPlatform18Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`perfPlatform18 failed: ${label}`);
    assertions++;
  };

  const root = resolveProjectRoot();

  // ---------------------------------------------------------------------------
  // 1. RF-048: Verify all 11 audio assets in public/audio/ (valid RIFF/WAV & MP3)
  // ---------------------------------------------------------------------------
  const expectedWavClips = [
    'latch.wav',
    'hammer.wav',
    'wood.wav',
    'stone.wav',
    'wrench.wav',
    'wrap.wav',
    'rex.wav',
    'bark.wav',
    'answer.wav',
    'embers.wav',
  ] as const;
  const expectedMp3Clips = ['home.mp3'] as const;

  const audioDir = path.join(root, 'public', 'audio');
  check(fs.existsSync(audioDir), 'public/audio directory exists');
  const presentAudio = fs.readdirSync(audioDir).sort();
  check(
    presentAudio.length >= expectedWavClips.length + expectedMp3Clips.length,
    `public/audio contains at least 11 audio assets (found ${presentAudio.length})`
  );

  for (const file of expectedWavClips) {
    const fullPath = path.join(audioDir, file);
    check(fs.existsSync(fullPath), `audio asset exists: public/audio/${file}`);
    const buf = fs.readFileSync(fullPath);
    check(buf.length > 44, `${file} is larger than 44-byte WAV header (${buf.length} bytes)`);
    check(buf.subarray(0, 4).toString('ascii') === 'RIFF', `${file} starts with RIFF magic header`);
    check(buf.subarray(8, 12).toString('ascii') === 'WAVE', `${file} has WAVE format header`);
    const riffSize = buf.readUInt32LE(4);
    check(
      riffSize === buf.length - 8,
      `${file} RIFF chunk size (${riffSize}) matches file length - 8 (${buf.length - 8})`
    );
    const asciiPrefix = buf.subarray(0, 64).toString('latin1').toLowerCase();
    check(!asciiPrefix.includes('<!doctype') && !asciiPrefix.includes('<html'), `${file} is binary audio, not HTML`);
  }

  for (const file of expectedMp3Clips) {
    const fullPath = path.join(audioDir, file);
    check(fs.existsSync(fullPath), `audio asset exists: public/audio/${file}`);
    const buf = fs.readFileSync(fullPath);
    check(buf.length > 1024, `${file} has valid audio payload (${buf.length} bytes)`);
    const hasId3 = buf.subarray(0, 3).toString('ascii') === 'ID3';
    const hasMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    check(hasId3 || hasMpegSync, `${file} starts with valid ID3 tag or MPEG frame sync`);
  }

  // ---------------------------------------------------------------------------
  // 2. RF-048: Verify public/sw.js does NOT cache HTML under audio/asset routes
  // ---------------------------------------------------------------------------
  const swSource = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
  check(swSource.includes('/* rimfront-assets */ []'), 'public/sw.js preserves Vite precache injection marker');
  check(
    swSource.includes("!ct.includes('text/html')") &&
      swSource.includes("!fresh.headers.get('content-type')?.includes('text/html')"),
    'public/sw.js guards against caching text/html responses under asset/audio routes'
  );
  check(
    swSource.includes("url.pathname.startsWith('/audio/') && request.headers.has('range')"),
    'public/sw.js intercepts /audio/ byte-range requests cleanly'
  );
  check(
    swSource.includes("cached.headers.get('content-type')?.startsWith('audio/')"),
    'public/sw.js audioRange only serves 206 partial content when cached content-type is audio/*'
  );
  check(swSource.includes("if (url.pathname === '/sw.js') return;"), 'public/sw.js bypasses caching for /sw.js');

  // ---------------------------------------------------------------------------
  // 3. RF-048: Verify server.mjs MIME types + 404 non-SPA-fallback contract
  // ---------------------------------------------------------------------------
  const serverSource = fs.readFileSync(path.join(root, 'server.mjs'), 'utf8');
  check(serverSource.includes("'.wav': 'audio/wav'"), 'server.mjs maps .wav to audio/wav');
  check(serverSource.includes("'.mp3': 'audio/mpeg'"), 'server.mjs maps .mp3 to audio/mpeg');
  check(
    serverSource.includes("urlPath.startsWith('/audio/')") && serverSource.includes("urlPath.startsWith('/assets/')"),
    'server.mjs classifies /audio/ and /assets/ as static asset paths'
  );
  check(
    serverSource.includes('if (isStaticAssetPath)') &&
      serverSource.includes('res.writeHead(404') &&
      serverSource.includes("'Cache-Control': 'no-store'"),
    'server.mjs returns 404 (no-store) instead of SPA index.html for missing static/audio assets'
  );
  check(
    serverSource.includes("'Accept-Ranges': 'bytes'") && serverSource.includes('res.writeHead(206'),
    'server.mjs supports byte-range (206) audio streaming'
  );

  // Live HTTP verification against dist/ when built
  let liveServerChecked = false;
  const distIndex = path.join(root, 'dist', 'index.html');
  if (fs.existsSync(distIndex)) {
    const port = await getFreePort();
    const proc = await startDistServer(root, port);
    try {
      const base = `http://127.0.0.1:${port}`;

      const wavRes = await fetch(`${base}/audio/latch.wav`);
      check(wavRes.status === 200, 'HTTP GET /audio/latch.wav returns 200');
      check(wavRes.headers.get('content-type') === 'audio/wav', 'HTTP GET /audio/latch.wav serves audio/wav');
      check(wavRes.headers.get('accept-ranges') === 'bytes', 'HTTP GET /audio/latch.wav advertises Accept-Ranges: bytes');
      const wavBuf = Buffer.from(await wavRes.arrayBuffer());
      check(wavBuf.subarray(0, 4).toString('ascii') === 'RIFF', 'HTTP GET /audio/latch.wav returns valid RIFF payload');

      const mp3Res = await fetch(`${base}/audio/home.mp3`);
      check(mp3Res.status === 200, 'HTTP GET /audio/home.mp3 returns 200');
      check(mp3Res.headers.get('content-type') === 'audio/mpeg', 'HTTP GET /audio/home.mp3 serves audio/mpeg');
      const mp3Buf = Buffer.from(await mp3Res.arrayBuffer());
      check(mp3Buf.subarray(0, 3).toString('ascii') === 'ID3', 'HTTP GET /audio/home.mp3 returns valid ID3 MP3 payload');

      const rangeRes = await fetch(`${base}/audio/embers.wav`, { headers: { Range: 'bytes=0-15' } });
      check(rangeRes.status === 206, 'HTTP Range GET /audio/embers.wav returns 206 Partial Content');
      check(
        (rangeRes.headers.get('content-range') || '').startsWith('bytes 0-15/'),
        'HTTP Range GET /audio/embers.wav includes valid Content-Range'
      );
      const rangeBuf = Buffer.from(await rangeRes.arrayBuffer());
      check(rangeBuf.length === 16 && rangeBuf.subarray(0, 4).toString('ascii') === 'RIFF', 'Range slice has 16 bytes starting with RIFF');

      const missingAudioRes = await fetch(`${base}/audio/nonexistent-rf048.wav`);
      check(missingAudioRes.status === 404, 'HTTP GET missing /audio/* returns 404 instead of SPA fallback');
      check(
        !(missingAudioRes.headers.get('content-type') || '').includes('text/html'),
        'HTTP GET missing /audio/* does NOT return text/html'
      );
      check(
        missingAudioRes.headers.get('cache-control') === 'no-store',
        'HTTP GET missing /audio/* sets Cache-Control: no-store'
      );

      const missingAssetRes = await fetch(`${base}/assets/nonexistent-rf048.js`);
      check(missingAssetRes.status === 404, 'HTTP GET missing /assets/* returns 404 instead of SPA fallback');

      const spaRes = await fetch(`${base}/colony/deep-link`);
      check(spaRes.status === 200, 'HTTP GET SPA navigation route returns 200');
      check(
        (spaRes.headers.get('content-type') || '').includes('text/html'),
        'HTTP GET SPA navigation route serves index.html'
      );
      liveServerChecked = true;
    } finally {
      proc.kill('SIGTERM');
    }
  }

  // ---------------------------------------------------------------------------
  // 4. RF-051: Verify React.lazy modal code-splitting & Vite manualChunks
  // ---------------------------------------------------------------------------
  const appSource = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const viteSource = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

  const lazyModalSpecs: Array<{ name: string; modulePath: string }> = [
    { name: 'WorldModal', modulePath: './components/WorldModal' },
    { name: 'CharacterProfileModal', modulePath: './components/CharacterProfileModal' },
    { name: 'StoryCardModal', modulePath: './components/StoryCardModal' },
    { name: 'ResearchTradeModal', modulePath: './components/ResearchTradeModal' },
    { name: 'EarlyGameGuide', modulePath: './components/EarlyGameGuide' },
    { name: 'Production', modulePath: './components/Production' },
    { name: 'PlanSheet', modulePath: './components/ColonyPlans' },
    { name: 'PlanCard', modulePath: './components/ColonyPlans' },
    { name: 'SocietyModal', modulePath: './components/SocietyModal' },
    { name: 'ColonyBrain', modulePath: './components/ColonyBrain' },
    { name: 'ColonistInspector', modulePath: './components/ColonistInspector' },
    { name: 'EventDecisionModal', modulePath: './components/EventDecisionModal' },
    { name: 'ZoneSheet', modulePath: './components/ZoneSheet' },
    { name: 'GameCanvas', modulePath: './components/GameCanvas' },
  ];

  check(appSource.includes('Suspense') && appSource.includes('lazy'), 'src/App.tsx imports React Suspense and lazy');
  check(appSource.includes('<Suspense '), 'src/App.tsx wraps lazy modals in <Suspense>');

  for (const spec of lazyModalSpecs) {
    const escapedPath = spec.modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dynamicPattern = new RegExp(`const\\s+${spec.name}\\s*=\\s*lazy\\([\\s\\S]*?import\\('${escapedPath}'\\)`);
    check(dynamicPattern.test(appSource), `src/App.tsx lazy-loads ${spec.name} from ${spec.modulePath}`);

    const staticValueImportPattern = new RegExp(`^import\\s+(?!type\\b)[^;\\n]*from\\s+['"]${escapedPath}['"]`, 'm');
    check(
      !staticValueImportPattern.test(appSource),
      `src/App.tsx has no static value import of ${spec.modulePath}`
    );
  }

  // Verify Back/Escape modal dismissal handlers remain intact in App.tsx
  check(appSource.includes("window.addEventListener('popstate', backToColony)"), 'src/App.tsx preserves browser Back modal dismissal');
  check(appSource.includes("e.key === 'Escape'"), 'src/App.tsx preserves Escape key modal dismissal');

  // Verify vite.config.ts manualChunks & SW precache
  check(viteSource.includes('manualChunks'), 'vite.config.ts configures Rollup manualChunks');
  check(viteSource.includes("'react-vendor'"), 'vite.config.ts splits react-vendor chunk');
  check(viteSource.includes("'lucide-icons'"), 'vite.config.ts splits lucide-icons chunk');
  check(viteSource.includes('rimfront-offline-shell'), 'vite.config.ts preserves offline SW asset precache plugin');

  // Verify dist/ build output chunking if dist/assets exists
  let distChunkCount = 0;
  let mainEntryKb = 0;
  const distAssetsDir = path.join(root, 'dist', 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const jsChunks = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
    distChunkCount = jsChunks.length;
    check(jsChunks.length >= 10, `dist/assets emits >= 10 code-split JS chunks (found ${jsChunks.length})`);
    check(jsChunks.some((f) => f.startsWith('react-vendor-')), 'dist/assets emits react-vendor chunk');
    check(jsChunks.some((f) => f.startsWith('lucide-icons-')), 'dist/assets emits lucide-icons chunk');
    check(jsChunks.some((f) => f.includes('WorldModal-')), 'dist/assets emits lazy WorldModal chunk');
    check(jsChunks.some((f) => f.includes('CharacterProfileModal-')), 'dist/assets emits lazy CharacterProfileModal chunk');

    const indexChunk = jsChunks.find((f) => /^index-[^.]+\.js$/.test(f));
    check(Boolean(indexChunk), 'dist/assets emits main index-*.js entry chunk');
    if (indexChunk) {
      mainEntryKb = fs.statSync(path.join(distAssetsDir, indexChunk)).size / 1024;
      check(
        mainEntryKb < 1800,
        `main index chunk (${mainEntryKb.toFixed(1)} kB) is significantly smaller than 2,558 kB baseline`
      );
    }

    const builtSw = fs.readFileSync(path.join(root, 'dist', 'sw.js'), 'utf8');
    check(!builtSw.includes('/* rimfront-assets */ []'), 'dist/sw.js has compiled chunk list injected');
    check(builtSw.includes('/assets/'), 'dist/sw.js precaches split /assets/ chunks for offline PWA support');
  }

  // ---------------------------------------------------------------------------
  // 5. RF-003 / RF-013 / RF-047: Platform PWA, English-Only UI & Touch Targets
  // ---------------------------------------------------------------------------
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check(indexHtml.includes('<html lang="en">'), 'index.html declares lang="en"');
  check(indexHtml.includes('viewport-fit=cover'), 'index.html enables safe-area viewport-fit=cover');
  check(indexHtml.includes("navigator.serviceWorker.register('/sw.js')"), 'index.html registers /sw.js');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.json'), 'utf8')) as {
    icons?: Array<{ src: string }>;
    display?: string;
  };
  check(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'public/manifest.json defines PWA icons');
  for (const icon of manifest.icons ?? []) {
    const iconFile = path.join(root, 'public', icon.src.replace(/^\//, ''));
    check(fs.existsSync(iconFile), `manifest icon exists on disk: ${icon.src}`);
  }

  // English-only UI guard across App.tsx and key component exports
  const englishAuditFiles = [
    'src/App.tsx',
    'src/components/WorldModal.tsx',
    'src/components/CharacterProfileModal.tsx',
    'src/components/ResearchTradeModal.tsx',
    'src/components/StoryCardModal.tsx',
    'src/components/EarlyGameGuide.tsx',
    'src/components/Production.tsx',
    'src/components/ColonyPlans.tsx',
    'src/components/SocietyModal.tsx',
    'src/components/PhoneBrain.tsx',
    'src/components/WorkshopReport.tsx',
    'src/components/TitleDashboard.tsx',
  ];
  const forbiddenNonEnglishUi =
    /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

  for (const rel of englishAuditFiles) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    // Strip single-line and multi-line comments so we audit user-facing UI strings & identifiers cleanly
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!forbiddenNonEnglishUi.test(stripped), `English-only UI guard passes on ${rel}`);
  }

  // Verify core English labels remain intact in App.tsx
  for (const label of ['Save Colony', 'Main Menu', 'SETTINGS & ACCESSIBILITY', 'PRODUCTION', 'COLONY AI']) {
    check(appSource.includes(label), `src/App.tsx preserves English UI label: ${label}`);
  }

  // Touch-target audit (>= 44px: min-h-[44px], min-h-[46px], min-h-[48px], or Tailwind min-h-11)
  const touchTargetFiles = [
    'src/App.tsx',
    'src/components/WorldModal.tsx',
    'src/components/CharacterProfileModal.tsx',
    'src/components/ResearchTradeModal.tsx',
    'src/components/StoryCardModal.tsx',
    'src/components/EarlyGameGuide.tsx',
    'src/components/Production.tsx',
    'src/components/SocietyModal.tsx',
    'src/components/PhoneBrain.tsx',
  ];
  const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;
  let totalTouchTargets = 0;
  for (const rel of touchTargetFiles) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    const matches = src.match(touchTargetRegex) ?? [];
    totalTouchTargets += matches.length;
    check(matches.length > 0, `${rel} enforces >=44px mobile touch targets (found ${matches.length})`);
  }
  check(totalTouchTargets >= 150, `audited UI files enforce widespread >=44px touch targets (${totalTouchTargets})`);

  return {
    assertions,
    detail: `11 audio headers verified, sw.js/server.mjs contract${liveServerChecked ? ' + live HTTP' : ''}, ${lazyModalSpecs.length} lazy modal chunks (${distChunkCount} dist JS chunks, entry ${mainEntryKb ? `${mainEntryKb.toFixed(1)} kB` : 'n/a'}), English-only & ${totalTouchTargets} >=44px touch targets`,
  };
}

export const runAllTests = runPerfPlatform18Tests;
