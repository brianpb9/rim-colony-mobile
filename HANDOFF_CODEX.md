# RimFront Mobile — Engineering Handoff for Codex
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
