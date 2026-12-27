> **Arsip pengembangan.** Sejak 27 Desember 2026, Gemini Neon memegang serah terima berikutnya. Mulai dari [GEMINI.md](GEMINI.md). Acuan game preview 1.3.0-beta.3 adalah ad0cc03. Pertahankan arsip di bawah sebagai riwayat.

# RimFront Mobile — Engineering Handoff for Codex
## 27 Desember 2026 · Satu alamat beta untuk semua rilis uji

Gunakan **https://rimfront-beta.vercel.app/** untuk setiap pembaruan beta. Alias ini memiliki pengecualian autentikasi khusus alamat beta agar pemain dapat langsung bermain tanpa akun Vercel. Bagikan alamat pendek di atas tanpa parameter. URL acak tiap deployment hanya untuk pemeriksaan internal. Pertahankan proteksi proyek, URL lain dan versi produksi.

Bangun dan uji Preview terlebih dahulu. Catat ID deployment tujuan alias sebelumnya untuk pemulihan. Setelah memastikan deployment baru READY, milik proyek `rimfront-playtest` yang sama dan khusus Preview, gunakan Vercel `assign_alias` pada ID baru dengan alias yang sama, tanpa menghapus alias. Konfirmasi tujuan alias dan pastikan permintaan tanpa cookie ke alamat pendek mengembalikan HTTP 200 berisi RimFront tanpa pengalihan. Periksa Play now di profil bersih dan Continue dengan save lama. Jika ada regresi, arahkan alias kembali ke ID sebelumnya. Rilis beta tidak memerlukan promosi produksi.

Save lokal dari alamat lama perlu dipindahkan sekali melalui **All colonies → Export save**, lalu **All colonies → Import save** pada beta. Chrome dan WebKit telah diuji dengan build e164b6e.

## 27 Desember 2026 · Pasokan, tenaga surya dan penjaga

Cabang lokal `codex/rimfront-survival-watch` berbasis `4d0317b`. Hanya preview privat. Google Play HDRV Studios sudah memiliki draf **RimFront: Survival Colony Sim** dengan paket `studio.hdrv.rimfront`. AAB uji lokal belum ditandatangani. Jangan unggah atau terbitkan sebagai bagian dari preview web.

- `ai/projects.ts`, `ai/powerPlan.ts` dan `ai/readiness.ts` menghubungkan pesanan kecil, pencarian baja, listrik siang dan cadangan setelah listrik malam padam. Satu panel memberi 420 W pada siang hari. Baterai kedua membutuhkan bukti padam dan cadangan baja. Riset sendiri tidak menghasilkan daya. Periksa dashboard Watch dan Plans → Policies bila pekerja tertahan izin, pembatalan, target nol atau batas area.
- `ai/forage.ts`, `ai/provisions.ts` dan `ai/utility.ts` mengatur pangan. `ai/lateLife.ts` mengelola kunjungan ke meja riset, permainan yang berasal dari pengalaman kerja dan pendampingan pasien stabil. `ai/apprentice.ts` memakai hasilnya untuk pilihan latihan selanjutnya. `watchDirector.ts` memberi prioritas kepada orang dan pekerjaan yang relevan. Mode Watch saja tidak mengaktifkan mandat.
- `ai/rescue.ts`, `ai/defense.ts` dan `engine.ts` menangani kompresi, balut mandiri dan langkah menghindari proyektil yang terlihat. Batas dua obat per serangan dan satu cadangan dipertahankan. Mandat baru menjelaskan maksimum sembilan urat baja, anggaran perlengkapan 242 baja dan 24 kayu, serta batas area. Cadangan 30 baja berlaku untuk perlengkapan. Simpanan lama tetap manual bila belum punya pengaturan. Izin sesi hilang saat memuat ulang.
- `index.html`, `public/manifest.json`, `public/sw.js` dan aset PNG menangani ikon Apple, Android, maskable serta cache luring. Jangan kirim bundel QA. Gunakan `npm test`, `npm run build` dan `scripts/test-watch-offline.cjs` di kedua browser sebelum rilis selanjutnya.
- Pengujian acuan memakai `scripts/test-living-campaigns.mjs` dengan snapshot penuh. Jalankan `node scripts/test-work-scarcity.mjs DIR_BUNDLE DIR_SNAPSHOT` untuk eksperimen stok kosong secara terpisah. Jangan memasukkan eksperimen itu ke tingkat bertahan. Kelompok 97601–97664 dan 97801–97928 kini sudah dipakai. Gunakan kelompok baru untuk validasi berikutnya.

## 27 Desember 2026 · Triase dan kehidupan koloni · Playtest terbatas

Gunakan branch lokal `codex/rimfront-hands-free-care` berbasis `052512f`. Produksi tetap di build sebelumnya. Gunakan bundle biasa untuk pratinjau privat. Flag `VITE_WATCH_QA=1` khusus pengukuran lokal.

- `ai/rescue.ts` membandingkan waktu perjalanan, penanganan dan dua urutan pertolongan. Klaim, jalur aman, tugas manual, serta biaya penanganan tetap diperiksa sebelum tindakan. `social/social.ts` memeriksa tawaran ranjang pada saat ditampilkan dan disetujui.
- `ai/care.ts` menangani kabar tentang keluarga, rute nyata dan giliran jaga. Pengetahuan bersifat lokal. `ai/readiness.ts`, `ai/research.ts`, `ai/projectSites.ts` dan `ai/defense.ts` menghubungkan kesaksian, baju pelindung, senjata dan tindakan saat serangan. Jadwal serangan dan jam simulasi dipertahankan.
- Watch sendiri tidak memberi izin. Pemain bisa memilih Start hands-free dan menghentikan mandat lewat Take over → Whole colony. Persetujuan khusus upeti berlaku sekali untuk tuntutan baru dari minimal empat raider aktif. Jumlah maksimal 175 silver dengan saldo minimal 75. Default mati. Izin tidak tersimpan saat muat ulang.
- Batas persiapan per sesi adalah enam petak bijih baja terjangkau di dalam radius kebijakan hingga 16 petak, 187 baja dan 24 kayu untuk peralatan. Peralatan menyisakan minimal 30 baja serta cadangan kayu pemain. Peminjaman senjata terbatas selama serangan. Pembuatan menggunakan transaksi armory dan inventaris yang ada. Persiapan ini tidak mencakup pembuatan turret otomatis.
- Save v3 tetap memakai kunci dan penyimpanan lokal yang sama. Alamat preview baru memakai penyimpanan browser terpisah. Untuk uji lintas alamat gunakan ekspor, lalu impor salinan. Tidak ada sinkronisasi akun baru. Biarkan batas riwayat, kunci penulis, validasi cadangan dan pembersihan mandat saat migrasi tetap aktif.

### Pengulangan QA

Jalankan `npm ci`, `npm test` dan `npm run build`. Untuk migrasi, buat salinan git dari commit acuan di folder terpisah dengan dependensi terinstal. Jalankan `node scripts/test-save-migration.mjs ../baseline ../qc/migration`. Contoh berikut memakai POSIX shell. Jalankan setiap grup berurutan agar seluruh snapshot tersedia sebelum menjalankan kandidat.

```sh
node scripts/test-living-campaigns.mjs ../qc/base ../baseline build
for group in reference new quiet freeze
do
  node scripts/test-living-campaigns.mjs ../qc/base ../baseline "$group"
done
export SNAP="$PWD/../qc/base"
node scripts/test-living-campaigns.mjs ../qc/current . build
for group in reference new quiet tribute matrix rates long3
do
  node scripts/test-living-campaigns.mjs ../qc/current . "$group"
done
seq 91701 91732 | awk '{print "1,"$1",1,30,1800"}' | xargs -n 32 node scripts/test-living-campaigns.mjs ../qc/current . reuse > ../qc/current/reuse.jsonl
```

`reference` memakai 96 awal First Roof dan `new` memakai 96201–96232. Satu hasil utama per seed, 1×, 30 Hz, batas 1.800 detik dunia, tanpa upeti. Jangan menghitung grup mandataris, pengulangan kecepatan, kontrol damai atau percobaan suntikan sebagai sampel tambahan. Matriks memakai delapan keluarga hingga akhir H7. `rates` menyamakan durasi dunia dengan 1× sedangkan `long3` memakai 5.760 detik dunia untuk 30 menit ideal pada 3×. Jadwal frame dan durasi nyata dicatat terpisah di `scripts/watch-frames.cjs`. Pengujian browser memerlukan Playwright Core, Chrome, WebKit dan FFmpeg yang sesuai. `scripts/record-watch.cjs` berjalan terhadap build QA. Opsi SCREEN hanya untuk contoh rekaman terpilih dan wajib diungkapkan.

Pada kelompok acuan, H7 naik dari 81 menjadi 92 dan durasi penuh naik dari 33 menjadi 51. Kelompok baru mencapai 32 dan 14 dari 32. Sasaran durasi penuh 70% belum tercapai. Prioritas berikutnya adalah penanganan saat kalah jumlah, jarak dokter ke pasien, pilihan setelah peristiwa pribadi di akhir sesi, serta pengujian HP fisik dan penonton. Belum ada persetujuan produksi.

## 2026-12-27 · Hands-free Watch and living settlers · protected playtest

Use the local branch `codex/rimfront-living-watch`. It descends from the released `4702a25` via the mobile safety work in `a8fc511`. The old public playtest remains unchanged. The new simulation is `2ac39a2`. The crowd label pass in `2462c79` and offline asset manifest in `7ed00a6` keep that simulation. The visual pass in `5e3fac0` separates co-located actors and their tap targets. A follow-up ends outbound project timber trips immediately on explicit cancellation, takeover and grant release, including at load. Existing player marks and paid progress stay intact. The full recordings predate these corrections. Replay against the appropriate simulation revision for each session. Use the protected preview supplied separately. Do not put a share token in the repo.

### Playing and taking over

Play now → Watch → Hands-free → Start hands-free. Starting from a manual pause requires Play. Camera-only Watch never grants a mandate. Pan to keep a fixed shot, choose Follow or Resume camera, tap the portrait or Why?, and review Transcript. Take over → This task releases the selected project while leaving the grant active. Whole colony stops it and leaves the clock paused. Leaving just the camera keeps delegation active. Re-enter Watch to take over. A pending invitation, risky expedition or personal promise can be reviewed in Plans. Returning from the background needs Play. Screen wake is optional, visible only when supported, and only requested during running Hands-free Watch.

Player slots remain local to their origin and browser. Use the colony library to export from the previous site and import a copy on a separate preview. Schema v3 accepts old slots. Optional memories, orders, favors, simulation clocks and project receipts survive. Temporary authority lives only in a WeakMap keyed by the actual game, never in a saved slot. Migration releases marks, guard orders and borrowed equipment without refunding completed work or duplicating costs. Leave CAS checks and the Web Locks / IndexedDB fallbacks intact. No external model, API key, new server or background progression.

### Ownership

- `game/ai/living.ts` owns the grant, opt-out flag, and last 100 facts, choices and effects. Use `setLivingEnabled(state,false)` to withdraw the grant and disable future starts on that colony while preserving history. Per-goal exceptions, radius and reserve still apply. Do not turn an observer or a React effect into an input driver.
- `handsFree.ts` owns deadlines through normal resolution. Arrivals move on after 18 simulation seconds and extortion lapses after 8 without payment. The pre-existing critical pause preference comes back after a session. A manual pause, app backgrounding and end states never get automatic resumes. `defense.ts` and `rescue.ts` share emergency supply at the moment of treatment. Two doses per incident at most with one left in reserve. Do not extend that limit to explicit player actions.
- `projects.ts`, `projectSites.ts`, `projectWork.ts` and `deliberation.ts` connect the existing construction and work loop to local evidence, changing offers, reserves, blocked routes, witnessed succession and receipts. A damaged wall can be repaired with labor under the existing rules. No fictitious timber charge. A structure in use is a different fact from a completed blueprint.
- `provisions.ts` keeps a short estimate of returning crew, cooking capacity and possible ripening under changing weather. Potential harvest is never credited as stock. `research.ts` uses the next vacant study slot. A player's existing study has priority. `company.ts` handles pet breaks and social preferences. `apprentice.ts` requires six actual seconds of practice together, with the existing learning limit. A debt can reverse the chosen pupil. The debt is settled on completion. `world/leadership.ts` resolves equal votes deterministically using persistent identities.
- `watchDirector.ts`, `WatchBar`, `WatchPanels` and `GameCanvas` use a presentation clock and a separate camera. The renderer shares placement across names, speech and floating numbers. Some crowded captions are skipped, and not every event is shown. The explanation panel is for evidence and alternatives. It is not a second simulation.
- The worker caches the Vite bundle and CSS on first load. Keep the placeholder in `public/sw.js` aligned with the build plugin. No QA reader should appear in the standard Vite bundle.

### Reproducing tests

Use Node 22.24 with `npm ci`, `npx tsc --noEmit`, `npm test`, `npm run build` and `PORT=8197 npm start`. The local QA environment supplies playwright-core 1.66.1, Chrome and Playwright WebKit separately. Browser tests always use isolated profiles. The following examples assume the appropriate local server is running.

```sh
node scripts/test-watch-interface.cjs chrome http://127.0.0.1:8197/
node scripts/test-watch-wake.cjs webkit http://127.0.0.1:8197/
node scripts/test-watch-offline.cjs webkit http://127.0.0.1:8197/
node scripts/test-mobile-navigation.cjs chrome http://127.0.0.1:8197/
node scripts/test-mobile-hud.cjs webkit http://127.0.0.1:8197/
node scripts/test-mobile-lifecycle.cjs webkit http://127.0.0.1:8197/
OUT=../checkpoints CHECKPOINT=1 node scripts/replay-watch.mjs 91701 16 5 > ../first.jsonl
GROUP=1 RATE=1 HZ=30 DAYS=30 REUSE=1 node scripts/replay-watch.mjs 93201 32 1 > ../endurance.jsonl
```

Keep the local recording build isolated. For example build with `VITE_WATCH_QA=1 npx vite build --outDir ../watch-observer` and serve it with `python3 -m http.server 8209 --bind 127.0.0.1 --directory ../watch-observer`. Never deploy that observer. Record without preselection by default. Setting `SCREEN=1` projects copies before starting and records exclusions in candidates.jsonl. Always label those sessions as selected. `RESUME=1` saves and continues before starting. Browser seed numbers are not the same map generator inputs as the headless matrix. Reproduce a specific observed run with its saved snapshots and matching revision.

```sh
node scripts/test-watch-crowd.cjs chrome http://127.0.0.1:8209/
node scripts/record-watch.cjs http://127.0.0.1:8209/ ../session 97601 1800 1
node scripts/verify-watch-state.mjs ../session
node scripts/watch-evidence.mjs ../session
node ../qa/cek-watch.mjs ../session/watch.jsonl
```

For external QA recordings add `BUILD=$(git rev-parse --short HEAD)` to the recorder environment. Set `MOVIE` and `OFFSET` in the evidence pass when sharing a transcoded file. Measure the offset to the first active Hands-free frame in the uncut capture. Browser inputs and clock are collected at runtime. Counterfactual forks are computed afterwards on copies. Compare the raw trace and video. A passing verifier cannot establish enjoyment. A terminal loss ends Watch and is a failed timing run.

### Release gates

The evidence archive lists each scenario, build, video, parity check, cohort and remaining gap. The 91717 holdout was observed in the first round. Use the independent 97101 cohort for the later revision and reserve fresh seeds for future tuning. Long campaigns and the harder starts still have substantial losses. Some routine periods have sparse new conversations. Verify physical Android and iPhone, heat and battery, actual incoming app switches and voluntary playtests before any release decision. No 10/10 rating has been established.

## 2026-12-27 · Living AI, stage A (Preview)

Local branch `codex/rimfront-living-ai` builds on `02eadf9`. Keep the new entry flow, First Roof, Plans and Watch. The public production deployment was left in place. This iteration uses browser-local simulation and save slots. Opening a new preview origin requires importing a copy of any save you want to test.

- Play now still starts The First Roof. Use Customize colony → Meet the crew → The Last Meal → Done → Next → Next → Start colony to play the optional three-person opening. The editor also accepts your own chef with a mentor. The opening uses two raw food, a wounded mentor, a lookout and a damaged wall. It is mutually exclusive with First Light and the story experiments. An ordinary custom crew can encounter a last serving naturally with a hungry injured mentor and an active night worker.
- `CrewEditor`, `crew.ts` and `mapGen.ts` carry signed-off character data to the map. Preserve pawn IDs and resolve the hero key or appearance seed independently of the name. Retraining uses a 16-point cap. Legacy heroes retain their stats. Keep schema v3 and optional extensions. Old saves have no invented meal decision or river search. Existing rescues without phase data finish using the original path.
- `story/campLife.ts` links real cooking, delivery, opinion, witnessed promises, work and expedition IDs. Cost is paid on successful handoff or blueprint placement. Unfinished moves repath after reload. Scope is one meal story per colony. `story/firstLight.ts` keeps signaler, host, seeker and medic separate. Physical greeting is required at camp. The upriver choice keeps its own report.
- `ai/rescue.ts` checks available responders, danger, travel and treatment. Pause at 3× is opt-in in tactical controls. `social/bonds.ts`, `social/learning.ts` and `world/leadership.ts` track courtship, grief, learning, and real officeholders. `ai/projects.ts` supports a single extra bed or a small cabin. `ai/council.ts` separates support for a cooler or heater from spending, with power, site and staffing checks. Solar panels and batteries are still placed manually.
- Run `npx tsc --noEmit`, `npm test`, `npm run build` and `PORT=8196 npm start`. Use isolated Chrome and WebKit contexts for the entry and navigation scripts below. `node scripts/test-mobile-camp.cjs http://127.0.0.1:8196` covers all three choices, tab closure, Continue and physical outcomes. Set `WEBKIT=1` for WebKit, `DIR` for screenshots and optionally `CASES='give,320,568 split,844,390 wall,390,844'`. Supply playwright-core via the external QA environment. Suite 49 uses 54 new maps with three branches each. The relationship trials are controlled encounters. Neither experiment establishes long-run balance.
- Next checkpoints are a human playtest on a physical phone, then family life, knowledge, taverns and long-term civic behavior. Inter-island cargo, multi-generation testing and orbital balance have not been assessed here.

## 2026-12-27 · Welcome and first decisions (Preview)

Branch `codex/rimfront-welcome` starts at `1b5af27`, the source verified against the live mobile navigation build. This iteration is preview only. Production stays at the original Vercel address below. Each preview origin has its own local storage. Move saves with All colonies → Import save and choose Import as copy when needed.

- `TitleDashboard` keeps the quick-start cast separate from the session draft in `ColonyWizard`. `EntryUI` provides modal focus, viewport fitting and browser Back. `ColonyLibrary` holds save actions and Legacy. Use `listColonyLibrary` and `peekSaveSlot` for reads, `saveNewColony` for new starts and `importColonyFile` for the player-facing import flow. Preserve storage format v3, including backups, pinned saves and the original slot when importing a duplicate.
- The preview and map share `getStartingResources`. Ground pickups and random events remain distinct. An escape pod can add a sixth injured survivor to a five-person landing. The HUD, guide and save cards use `activeMilestone` and `getActiveObjective`. Temporary menu pauses do not replace a running speed in a new save. Manual, background and event pauses are preserved.
- `planFacts` separates current residents, beds and actual users and reconciles timber deliveries with paid blueprints. A blocked proposal is unsigned. An existing valid order can resume without a new payment. Result links use project and actor IDs, with a read-only fallback for archived projects. New project fields are optional on older saves.
- Run `npx tsc --noEmit`, `npm test`, `npm run build`, then `npm start`. Run `node scripts/test-mobile-entry.cjs chrome http://127.0.0.1:8080/` and the navigation script below against a local build. Use `webkit` instead of `chrome` for Playwright WebKit. The scripts resolve playwright-core from the QA environment. Optional `SHOTS` names a directory for entry screenshots. The browser tests use isolated contexts. Assembly checks covered both engines, four journeys and both Sector Map exits. Physical iOS app switching remains unverified.

## 2026-12-27 · Mobile navigation fix

The current game is served at https://rimfront-playtest.vercel.app/ on Vercel. Keep this origin stable because saves are local. The preview and previous Cloud Run origins have separate storage. No Cloud Run, domain, IAM or main changes were made. The earlier preview notes below describe the pre-release deployment.

Sector Map has a pinned Back to Colony footer and a safe-area-aware close control. Use one same-document history entry per dismissible menu session. The game clock is paused while reading a menu and the previous speed is restored on exit. Never resolve an event, recall a squad or start the clock from a manual pause when leaving a menu. World actions now save immediately. Preserve the scrolling body separately from the frame and its fixed controls. The orbital chart uses compact markers with the full names in a separate selector.

Run the optional browser regression with playwright-core available to Node and Chrome or Playwright WebKit installed. Example command `node scripts/test-mobile-navigation.cjs webkit http://127.0.0.1:8080/`. This exercises two scouts traveling to Signal 404, both exits, browser Back, the other three tabs, orientation, manual pause and save reload. Simulated insets on WebKit and Chrome are not a physical iPhone check.

## 2026-12-27 · The First Roof (Phase A playtest)

Branch `codex/rimfront-first-roof` starts at `origin/main` `3ce549dca1cf4b2dc2d9a2f1167dc0504d8686d7`. The rest of this document records the inherited baseline. Its test counts, cache version, release instructions and priority order are historical. Do not deploy, merge, change Cloud Run or publish source without a separate release decision. The existing Cloud Run revision was not independently checked in this session.

**Try it.** Run `npm ci`, `npm run build`, then `PORT=8080 npm start` with Node 22. Choose **Play The First Roof**, then **Approve & Build** and **Watch**. The optional quick start uses a temperate Chill opening with fruit and defers the first random event to simulation second 210. Classic and First Light retain their own pacing. This is an English UI. Owners can also use the [protected Vercel preview](https://rimfront-playtest-iiukehhox-brianpb7.vercel.app/). It contains the static build only. The playtest build guard refuses non-preview environments. Do not unpause the two abandoned, isolated staging projects `rimfront-first-roof` and `rimfront-mobile-preview` whose initial deployments Vercel classified as Production.

**Reproduce the loop.** Expect 130 + 22 − 139 = 13 wood, 18 parts, one door, three enclosed beds, then three residents at rest. At a reserve of 30, two trees leave 35 wood. Use Adjust Plan to inspect a tree or move the site before payment. Let Watch run at 1× for three minutes. Exit, review the desk proposal, approve separately and check actual Solar & Batteries points. An unpowered desk still works more slowly under the existing rules. To test the legacy council path, open a pending desk suggestion via Edicts & Echoes. Reviewing it must never charge resources.

**Ownership and saves**

- `src/game/ai/planTypes.ts` and `storage.ts` keep optional schema 1 on the existing v3 slot. Old saves stay Manual. New colonies use Ask Me. Policies are per colony with task overrides for the three-bed dorm, desk and wood. The work radius and existing private zones, roads and hazards constrain proposals. Freehand exclusion regions and broader civic mandates are outside this slice.
- `projectSites.ts` checks routes and post-build access. `projects.ts` issues versioned quotes and serializes unpaid claims. It revalidates before calling the same `applyToolBatch` as manual orders. Actual tree cutting credits stock once. `projectWork.ts` blocks suspended blueprints. Paid parts carry the project ID until completion or takeover. Ready and used differ. Actual rest and research credit determine use. Use `window.rimfrontQA()` only in Vite development, on a disposable profile.
- `ColonyPlans`, `WatchBar`, `GameCanvas`, `ColonistInspector`, `WorldModal` and `App` keep camera state separate from policy. Pan or pinch releases Follow. Reviewing a locked structure disarms placement. Backgrounding stops simulation. Return via Resume when appropriate.
- The opt-in Jacket on Empty Bed story uses real guest travel, reserved beds and named memories. Keep both story prototypes opt-in. The separate synthetic Ember fixture has Theo at camp and Dax away. Compare Yield Bed against Keep Bed Reserved in independent empty profiles. Never import a duplicate ID over a real colony.
- Preserve `rimfront_colony_v3_`, its backups, `rimfront_slots_index_v3`, `rimfront_echo_colonies_v1` and `rimfront_player_legacy_v1`. Export a copy before testing. To stop automation, choose Manual, clear category overrides and take over active plans. Take Over retains paid blueprints. Cancel Plan only refunds unfinished parts. For code rollback use the baseline in an isolated checkout and a pre-preview export, never overwrite the only copy with an older client.

**Verification.** Node 22.24.0, npm 10.9.9. Typecheck, 40 suites (2,585 checks on the final run), Vite build and browser smoke tests passed. Added site, project and guest tests in suites 38–40. JS 1,293.05 kB, gzip 369.41 kB. Vite still warns about a large chunk. Service worker v4 handles single byte ranges for cached audio. Check a warm and offline request for bytes 3–8 of wood.wav, expecting 206 and six bytes. Keep tracked compiler metadata out of commits. Real iOS/Android audio and suspension, notch coverage, the personal Iron Mesa save, long campaigns and retention remain unverified.

**Next priorities.** B · People Remember should connect grief, promises and accountability to sustained behavior, including Kira. C · Beyond the River needs actual on-site observation for scouts even after interruption and reachable discovery chains. D · A Signal from Home needs crewed launch checks and migration preserving injured passengers. E · Run physical device tests and a 12-person study at minutes 10 and 30 with voluntary day-two follow-up. Historical QC claims for B–E have not been independently revalidated here.

---

## Original handoff snapshot

**Handover Date:** 2026-12-27  
**Project:** RimFront Mobile (Original stylized 2.5D frontier colony survival game designed for one-handed mobile portrait & landscape play)  
**Repository:** `https://github.com/brianpb9/rim-colony-mobile`  
**Active Production Branch:** `main` @ `bf7b2d84a1e8fc93ddde1316f9acc38e79240db9` (plus this handoff doc commit)  
**Live Production URLs (Cloud Run `rimfront-mobile`, region `asia-southeast1`, GCP project `upbeat-renderer-t4flp`, revision `rimfront-mobile-00020-rnq`):**
- Custom Domain: `https://rimfront-colony.cloud.run`
- Default Cloud Run URL: `https://rimfront-mobile-816019241839.asia-southeast1.run.app`

> **Important Note on Player Saves Across Domains:** Browser `localStorage` is scoped per origin. The user's existing `Iron Mesa` colony save lives on `rimfront-mobile-816019241839.asia-southeast1.run.app` (both URLs serve the exact same Cloud Run service/revision). JSON Export/Import in the `Colonies` menu transfers saves across domains or devices.

---

## 1. Tech Stack & Local Setup

- **Frontend:** React 19, TypeScript 5.7, Vite 6.4, Tailwind CSS v4, Lucide icons, HTML5 2D Canvas renderer (`src/game/renderer.ts`).
- **Production Server:** Zero-dependency Node.js HTTP server (`server.mjs`, Node 22 LTS) serving `dist/` with:
  - Full MIME types including `.wav` (`audio/wav`), `.mp3` (`audio/mpeg`), `.ogg`, `.m4a`
  - `HEAD` + HTTP `206 Partial Content` byte-range streaming (`Accept-Ranges: bytes`, required for iOS Safari/Chrome audio)
  - Strict `404 Not Found` for missing `/audio/*` and `/assets/*` (NEVER falls back to SPA `index.html`)
  - Gzip compression for text assets (`.html`, `.js`, `.css`, `.json`, `.svg`, `.webmanifest`)
- **Offline / PWA:** `public/sw.js` (`CACHE_NAME = 'rimfront-cache-v3'`, refuses to cache `text/html` under non-navigation asset/audio routes) + `public/manifest.json`.
- **Commands:**
  ```bash
  npm install                  # Installs devDependencies (tsc, vite, esbuild, tailwind)
  npx tsc --noEmit             # Typecheck (currently 0 errors)
  npm test                     # Runs all 37 automated test suites via esbuild + Node (~4.5s)
  npm run build                # Runs tsc -b && vite build -> dist/ (copies public/audio/*)
  PORT=8080 npm start          # Serves production dist/ via server.mjs
  npm run dev                  # Local Vite dev server
  ```
- **Node 22 Caveat:** Never assign `globalThis.navigator = ...` directly in tests (read-only getter in Node 22); use `Object.defineProperty(globalThis, 'navigator', { configurable: true, ... })` and restore in `finally`.

---

## 2. Hard Product & Design Constraints (Must Preserve)

1. **100% Full English in-game UI** (all HUD, buttons, tooltips, chronicles, tutorials, story cards). Communicate with the user in **concise, brutally honest Indonesian** (unless they ask otherwise).
2. **Original RimFront Identity ("Stylized Frontier Survival"):** Zero third-party IP, names, assets, or copy.
3. **Preserve Save Compatibility & Existing Modes:** Never break existing `localStorage` saves (`rimfront_save_*`, 15-slot save manager + Legacy archive + orphan recovery), Classic Opening, or First Light mode.
4. **Mobile-First Ergonomics:**
   - Primary touch targets `>= 44 × 44 CSS px`.
   - Must work cleanly on **both** mobile Portrait (`390×844`) and mobile Landscape (`844×390`) as well as Desktop (`1366×768`).
   - Auto-pause cleanly when opening full modals/guides or backgrounding; preserve manual pause & never jump simulation time on resume.
5. **No Fake Data or Inflated Claims:** Never fabricate test results, defense scores, or device-speaker claims. Separate what is installed, auto-tested, browser-tested, and physical-phone-verified.

---

## 3. Codebase Architecture Map

### Core Simulation (`src/game/`)
- `types.ts` — Full `GameState`, `Pawn`, `Tile`, `Structure`, `FirstLightState`, `StoryPrototypesState`, `EchoColonyRecord`, `WorldNode`, `Expedition`, `ReciprocityOffer`, `PostRaidProposal`, `ColonyMemorial`.
- `constants.ts` — `STRUCTURES` (with `helpTip` & `gridNote` for auto-linked power grid + building tooltips), `TECH_TREE`, `WEAPONS`, `SCENARIOS`, `TRAIT_POOL`, `ROOM_PREFABS`.
- `engine.ts` — Master simulation tick (`stepSimulation`), combat & swept raycast, `updateDraftedColonist` (LOS-prioritized targeting), raid director & Day 1–6 starter balance + Automaton Day 8+ gating + Parley count sync, `getColonyPower` (colony-wide auto-linked power grid: Solar `+420W` daytime `06:00–19:00`, Battery `600 Wh` / `320W` night discharge), `getShelterStatus`, `getCurrentMilestone`, `startEchoWorldMigration`, `isPawnAway` off-map guard.
- `colonyIndex.ts` — Cached spatial index & flood-fill room detector (`isWallOrDoor` includes `wood_wall`, `stone_wall`, `door`, plus natural `rock` & `steel_ore`; room size `1..400` tiles; computes `shelteredBeds`, `totalBeds`, `blueprintBeds`, `exposedBedCoords`).
- `mapGen.ts` — Procedural map generation (`createInitialGameState` with `firstLightPrototype` & `earlyStoryPrototypes` toggles).
- `pathfinding.ts` — A* grid pathfinding + stuck recovery.
- `harvest.ts` — Crop/berry maturity gating (berry 90%, rice 100%, prevents infinite immature harvest exploit).
- `storage.ts` — 15-slot save manager, pin immunity, auto-legacy archiving, orphan recovery, JSON export/import.
- `renderer.ts` — 2.5D top-down Canvas renderer (dynamic day/night lighting, campfire/lamp glow, weather, deer/wolf species sprites, upright walking vs sleeping pose, folded jacket markers, off-beat river signal pulse with `reducedMotion` parity).

### Audio (`src/game/` + `public/audio/`)
- `sound.ts` — `SoundManager`: Web Audio synthesizer + `FrontierAudio` sample bank, 4-mode crossfaded music (`title`, `peace`, `tension`, `combat`), mobile lifecycle (`visibilitychange`, `pagehide`, `pageshow`, `focus`, `interrupted`, `suspended`, `closed`, frozen-clock probe, `needsTap` banner, `repairAudio(testCue)`). Includes iOS 17+ `navigator.audioSession.type = 'playback'`, iOS 15–16 `<audio playsinline>` silent unlock, `'click'` gesture listener, `playDirectTestChime()`, and `getDiagnosticStatus()`.
- `frontierAudio.ts` — Async `BASE_URL`-aware loader & voice-limited player for 11 real audio clips in `public/audio/` (`answer.wav`, `bark.wav`, `embers.wav`, `hammer.wav`, `home.mp3`, `latch.wav`, `rex.wav`, `stone.wav`, `wood.wav`, `wrap.wav`, `wrench.wav`) with HTML-response guard and synth fallback offline.

### Character, AI, Social, Story & World (`src/game/*/`)
- `ai/utility.ts` — Explainable Utility AI with `WHY?` decision trace candidates.
- `character/appearance.ts`, `expressions.ts`, `journey.ts`, `rest.ts` (upright walk-to-bed; blanket/Z/sleep/recovery only on arrival), `wildlife.ts` (distinct deer vs wolf sprites, portraits, & inspector labels — never human titles or dog portraits for wildlife).
- `social/social.ts` — Relationships, mentorship, weddings, promises, reciprocity offers (`build_bed` aligned to `18W` & `st === 'bed'`).
- `story/firstLight.ts` — 30-minute First Light guided opening (Rex wrench, camp lantern & pennant, river signal blink, Sora/Talin branch).
- `story/earlyPrototypes.ts` — Section 4 opt-in prototypes behind `Early Story Prototypes` toggle + Story Director safety priority (`hasUrgentColonyCrisis` defers casual prompts during raid/fire/critical bleeding):
  1. **Jacket on Empty Bed** (`bedJacket`): visual-only cloth marker, never locks last bed, `yield_to_victim` (moves jacket to chair/post) vs `keep_reserved`, honest return reaction with persistent `eventId`.
  2. **Off-Beat River Reply** (`offBeatSignal`): requires `lampPlaced`, deterministic persisted `source` (`lost_traveler` / `metal_wreckage`) immutable across reload, Talin cadence recognition, 3 choices (`send_scout`, `watch_dawn`, `shutter_lantern`).
- `story/deerShelter.ts`, `story/chronicle.ts`, `story/profileTimeline.ts` — Rain deer shelter event, chronological Story Card builder, and character timeline builder.
- `world/livingWorld.ts` — Sector map nodes, autonomous factions, expeditions (non-farmable depletion + physical cargo return), Echo Colony daily simulation & refusal logic.

### UI Components (`src/components/` & `src/App.tsx`)
- `App.tsx` — Main HUD, contextual bottom dock, floating top-left `Undo (N)` + `Pan / Select` pills, dismissible `Build Structure Info Card` (with live auto-linked power grid stats), Tile/Object History Inspector (with live power & bed `Sheltered`/`Outdoors` status), landscape `844×390` non-overlapping Raid/Inspector layout, Story Director decision card.
- `TitleDashboard.tsx` — Multi-slot Colonies (`N/15`), New Colony setup (Classic vs First Light + `Early Story Prototypes` opt-in toggle), Fallen Colony CTA (`Start New Colony` + `Inspect Ruins`), Colony Legacy archive.
- `ColonistInspector.tsx`, `CharacterProfileModal.tsx`, `CharacterPortraitSVG.tsx`, `HealthBodyMapSVG.tsx` — Level 1 Quick Inspector & Level 2 Full 7-tab Character Profile.
- `MixSettings.tsx` — 3-channel volume mix (`Effects`, `Music`, `Ambience`), live audio status pill, `Restore & Test Audio`.
- `EarlyGameGuide.tsx`, `ResearchTradeModal.tsx`, `WorldModal.tsx`, `StoryCardModal.tsx`, `EventDecisionModal.tsx`, `GameCanvas.tsx`.

---

## 4. Automated Test Coverage (`npm test`)

**Current Baseline:** **37/37 suites PASS | 2,483/2,483 assertions PASS | ~4.4s | 0 TS errors.**
- `tests/rimfront.test.ts` (Suites 1–17, 25–27, 34–37): Save slots & recovery, trade anti-arbitrage, owned armory, combat/raycast, shelter milestones, research pacing, per-limb health, power consistency, Utility AI `WHY?`, 50-pawn perf benchmark, expedition anti-farming, Echo Colony real roster & ghost outpost, sapper raids & tribute, 300-day headless balance, First Light A/B & branches, reciprocity & object history, 30-seed Vault tactics, Echo Migration unfrozen crew, Drafted LOS, Section 4 prototypes, Day 1–6 raid balance & off-map attribution, iPhone audioSession/repairAudio & 400-tile/rock room shelter detection.
- Modular Deep-QC test files (Suites 18–24, 28–33): `river.test.ts`, `away.test.ts`, `battle-memory.test.ts`, `journey.test.ts`, `rest.test.ts`, `wildlife.test.ts`, `chronicle.test.ts`, `audio.test.ts`, `deerShelter.test.ts`, `audioBank.test.ts`.

---

## 5. Deployment Procedure (Google Cloud Run)

- **Project:** `upbeat-renderer-t4flp` (Starter Tier, canonical region `asia-southeast1`)
- **Service:** `rimfront-mobile` (mapped to `rimfront-colony.cloud.run` + default `.run.app`)
- **Pre-deploy steps:**
  ```bash
  npx tsc --noEmit && npm test && npm run build
  npm prune --omit=dev
  CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy rimfront-mobile \
    --project="upbeat-renderer-t4flp" \
    --source . --no-build --base-image=nodejs22 --run-upload \
    --region=asia-southeast1 --allow-unauthenticated \
    --max=1 --no-cpu-boost --labels=managed-by=antigravity --quiet
  ```
  *(Note: Re-run `npm install` afterward if continuing local development/testing.)*

---

## 6. Pending Verification & Next Roadmap Items for Codex

### A. Real Physical Device Verification (Not Possible in Headless Sandbox)
1. **Physical iPhone (Safari & Chrome iOS) + Android Chrome speaker test:**
   - Verify `v2.3.1` (`rimfront-mobile-00020-rnq`) actually outputs sound through the iPhone speaker with the physical Silent switch ON and after tapping **`Restore & Test Audio`**.
   - Test switching to WhatsApp / backgrounding for 10–60s and returning without reload (no stacked audio loops, respects mute & 3 volume sliders, does not unpause manually paused simulation).
   - If iPhone Chrome (`WKWebView`) still silences Web Audio when the physical Silent switch is ON, consider a lightweight HTML5 `<audio>` fallback pool for core SFX/BGM or documenting the iOS hardware ringer switch behavior clearly in `MixSettings`.
2. **Verify `Iron Mesa` (user's live save on `.run.app`):** Confirm all 8 beds now register accurately (or that `Locate Exposed Bed` pinpoints any remaining wall/door gap), verify floating `Undo` + `Pan / Select`, and verify `Solar` / `Battery` Build Info popup.

### B. Documented Section 4 Story Candidates (Backlog — Do Not Implement Blindly Without Player Testing)
Two prototypes (*Jacket on Empty Bed* & *Off-Beat River Reply*) are already live behind the opt-in `Early Story Prototypes` toggle. Four remaining candidates are documented for future evaluation:
1. **Stopped Watch (`Jam tangan berhenti`)** — Crash-site watch timestamp matched against weather history across 2 search sites (preserving uncertainty when data is incomplete).
2. **Soup from the Same Bush (`Sup dari semak yang sama`)** — Track berry provenance from deer trail -> shared recipe named when cooked & eaten together, recalled on reunion.
3. **House That Turned Us Away (`Rumah yang pernah menolak kita`)** — Previously rejected travelers reappear in later settlements; prices/relations reflect prior aid (never resurrect dead characters).
4. **Rex Waits for the Wrong Person (`Rex menunggu orang yang salah`)** — Dual-bond dynamics when owner is away long-term without erasing the original bond.

### C. Small Known UX Polish Backlog
- **Locked Build Items Info:** Currently tapping a locked item (e.g., `Solar · Locked` before Electricity is researched) does not open the Structure Info Card because the button is `disabled`. Allowing a tap on locked items to preview their `helpTip` + required Tech (while keeping placement blocked) would help new players understand Solar/Battery even before unlocking them.
- **Bundle Code Splitting:** Vite warns `index-*.js` is ~1.22 MB raw (~346 kB gzip). Lazy-loading heavy modals (`WorldModal`, `CharacterProfileModal`, `StoryCardModal`, `ResearchTradeModal`) would speed up mobile first load.
- **Human Playtest Metrics:** Run 10-minute & 30-minute blind new-player sessions comparing Classic vs First Light + Early Story Prototypes (recall 1 colonist name without opening profile, 1 consequence of a choice, next desired goal, boredom timestamp).

## Living World playtest · 27 December 2026

Keep production unchanged. The browser bundle includes optional copy/paste advice. The Mac companion is a separate, opt-in personal app. Keep all of scripts/brain-*.mjs and scripts/RimFront.command out of public assets. Build using npm run build, launch scripts/RimFront.command on a trusted Mac with Node 22+ and Codex CLI signed in through ChatGPT. No API key. Autopilot → speed menu → Colony brain. This can consume subscription allowance. The game sends counts and eligible work only after a player opts in. Local AI continues during deliberation. Closing the game or taking over cancels the in-game grant. Do not forward credentials, share the helper, or expose its loopback port. This feature cannot be enabled through the public game alone.

New colonies start on surveyed 72 × 50 maps. Do not regenerate saves from a seed. Existing 54 × 36 tiles, ids, terrain and clock survive. Use Customize colony → Landing site → Reroll map. Speed 5× advances fixed ticks and remains subject to the existing frame budget. A visible, sufficiently fast device is needed for wall time comparisons.

Run npm test and npm run build. For reproducible UI diagnostics use VITE_WATCH_QA=1 only in isolated development builds. Never publish those builds. For a repeatable sample use scripts/test-living-campaigns.mjs with mode build then sample 98101 192, AUTOPILOT=1 and SNAP pointing at the directory that contains the frozen snapshots directory. One process per run. Omit SNAP only when generating a new cohort. The tests for work priorities, equipment, burial, succession, food orders, terrain and advice include paired fixtures. Keep synthetic interventions separate from standard play.

## Personal council and production follow-up

On Mac, More → Settings & Perf shows the leader and crew selectors. Model labels persist in browser preferences. Both model use and long-range funeral retrieval are separate opt-in, session-scoped grants. Configuring a model never authenticates a web page. The companion starts from the signed-in Codex CLI, never reads a credential file and defaults to GPT-6.2 Sol for work type and GPT-6 Luna for a tie between eligible workers. Only a job enum and anonymous candidates are passed to the second model. Maximum six model calls per launcher with five minutes between rounds. One two-model round uses two calls. Local AI handles travel, emergencies, restrictions and stale replies. The public build can only exchange a player-copied brief. Use scripts/RimFront.command --test for ephemeral loopback serving without opening a browser. Do not run real CLI trials in CI.

Residents can carry the fallen across shallow water and finish digging after a passerby. Sites remain on dry ground inside the work area. Distant pickup for hand-dug graves requires a separate grant. Fitted weapons and Ember porridge are opt-in production choices. Check Work capacity in the profile to see injury effects. Ranged allies can use a recent sighting on the same target. Friends share a stronger correction and rivals decline it. In Steady with Vera, after day six, a normal raid party is capped by residents, turrets and trap groups. The final ship sequence, separate automaton rule, other directors and incident timing remain unchanged.

## Knowledge transfer

More → Drift-7 World Map → Politics & Edicts → Teach a backup is an optional nomination for a single lesson. At camp, a sole level-six specialist can be asked to teach a willing resident at least two levels below. The current steward acts when the mayor is unavailable. The preference survives reload but does not authorize a lesson without Hands-free. The regular workshop still checks time, contact, safety and learning limits. Until completion the pair can change their minds. The preference expires after the displayed day. No model is needed.
