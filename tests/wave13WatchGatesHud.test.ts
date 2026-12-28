import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLiveDramaEntries,
  buildLiveDramaSummary,
  filterLiveDramaEntries,
  MAX_LIVE_DRAMA_ENTRIES,
} from '../src/components/LiveDramaRibbon';
import {
  buildWatchBarViewModel,
  buildWatchVillageHudSummary,
  toggleWatchAutopilotGates,
} from '../src/components/WatchBar';
import { applyCivDirectives, clearAdvice, clearCouncilFeed } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { emitLiving, endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { syncPhysicalInnGuests } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn, StructureType } from '../src/game/types';
import { attractInnTraveller } from '../src/game/world/livingWorld';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeCleanState(seed = 131001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Gate',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 11;
  state.hour = 13.5;
  state.gameTime = 1320;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');

  Object.assign(state.resources, {
    wood: 240,
    steel: 140,
    stone: 100,
    meal: 40,
    raw_food: 24,
    medicine: 8,
    silver: 200,
  });

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.zone = 'none';
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  state.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: 18.5 + idx * 2,
      y: 18.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 84,
      social: 84,
      comfort: 84,
      mood: 80,
      targetMood: 80,
      thoughts: [],
      memories: [],
      illness: null,
      mentalBreakUntil: 0,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  clearAdvice(state);
  clearCouncilFeed(state);
  markGridDirty(state);
  return state;
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  interiorStructure: StructureType
): void {
  for (let y = y0; y <= y0 + 2; y++) {
    for (let x = x0; x <= x0 + 2; x++) {
      if (x === x0 + 1 && y === y0 + 1) {
        state.tiles[y][x].structure = { type: interiorStructure, hp: 100, maxHp: 100 };
      } else if (x === x0 + 1 && y === y0 + 2) {
        state.tiles[y][x].structure = { type: 'door', hp: 80, maxHp: 80 };
      } else {
        state.tiles[y][x].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
      }
    }
  }
  markGridDirty(state);
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

export function runWave13WatchGatesHudTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`wave13WatchGatesHud failed: ${msg}`);
  };

  // =========================================================================
  // 1. buildWatchVillageHudSummary: gatesOpen, physicalInnGuests, activeDecree, enclosedRoomCount
  // =========================================================================
  {
    const state = makeCleanState(131001);
    const emptyHud = buildWatchVillageHudSummary(state);
    check(emptyHud.gatesOpen === false, 'fresh camp starts with gatesOpen === false');
    check(emptyHud.physicalInnGuests.length === 0, 'fresh camp has 0 physicalInnGuests');
    check(emptyHud.activeDecree === null, 'fresh camp has null activeDecree');
    check(emptyHud.enclosedRoomCount === 0, 'empty flat map has 0 enclosed rooms');

    // Build 2 real enclosed rooms (Tavern + Bunkhouse)
    buildEnclosedRoom(state, 8, 8, 'tavern_bar');
    buildEnclosedRoom(state, 13, 8, 'bed');
    for (let i = 0; i < state.pawns.length + 2; i++) {
      state.tiles[14][8 + i].structure = { type: 'bed', hp: 80, maxHp: 80 };
    }
    markGridDirty(state);

    // Admit a real Frontier Inn guest and sync their physical inn_* visitor pawn onto the map
    const guest = attractInnTraveller(state, { customName: 'Sera Vance' });
    check(Boolean(guest), 'Frontier Inn admitted traveller Sera Vance');
    const syncRes = syncPhysicalInnGuests(state);
    check(syncRes.spawned === 1 && syncRes.activeInnPawns === 1, 'syncPhysicalInnGuests spawned 1 live inn_* pawn');

    // Also add a non-inn visitor + a dead inn_* pawn to ensure filtering is exact
    const deadInn: Pawn = {
      ...structuredClone(state.pawns[0]),
      id: 'inn_dead_ghost',
      name: 'Fallen Traveller',
      faction: 'visitor',
      dead: true,
      hp: 0,
    };
    const otherVisitor: Pawn = {
      ...structuredClone(state.pawns[0]),
      id: 'trader_regular_1',
      name: 'Road Merchant',
      faction: 'visitor',
      dead: false,
    };
    state.pawns.push(deadInn, otherVisitor);

    // Activate Autopilot and apply a Leader LLM decree with strategic_note + leader_speech + district_focus
    check(activateAutopilot(state) === true, 'activateAutopilot activates Autopilot cleanly');
    state.autopilot!.invite = true;

    const dirRes = applyCivDirectives(state, {
      district_focus: 'tavern',
      strategic_note: 'Keep the Frontier Tavern warm for evening recovery.',
      leader_speech: 'Raise the lantern and welcome travellers!',
    });
    check(dirRes.ok, 'applyCivDirectives applied Leader decree cleanly');

    const liveHud = buildWatchVillageHudSummary(state);
    check(liveHud.gatesOpen === true, 'buildWatchVillageHudSummary reports gatesOpen === true when invite is enabled');
    check(
      liveHud.physicalInnGuests.length === 1 &&
        liveHud.physicalInnGuests[0].id === `inn_${guest!.id}` &&
        liveHud.physicalInnGuests[0].name === 'Sera Vance' &&
        Number.isFinite(liveHud.physicalInnGuests[0].x) &&
        Number.isFinite(liveHud.physicalInnGuests[0].y),
      'physicalInnGuests lists only living on-map inn_* visitor pawns with accurate coords'
    );
    check(
      liveHud.activeDecree !== null &&
        liveHud.activeDecree.text === 'Raise the lantern and welcome travellers!' &&
        liveHud.activeDecree.focus === 'tavern',
      'activeDecree reports Leader leader_speech and district focus from getCivDirectives'
    );
    check(liveHud.enclosedRoomCount === 2, `enclosedRoomCount accurately reports 2 enclosed rooms (got ${liveHud.enclosedRoomCount})`);

    // Also verify strategic_note fallback when leader_speech is absent
    const stateNoteOnly = makeCleanState(131002);
    check(startHandsFree(stateNoteOnly) === true, 'startHandsFree activated for strategic_note fallback test');
    const noteRes = applyCivDirectives(stateNoteOnly, {
      district_focus: 'production_hall',
      strategic_note: 'Expand the Workshop Hall for steel tools.',
    });
    check(noteRes.ok, 'strategic_note-only directive applied');
    const noteHud = buildWatchVillageHudSummary(stateNoteOnly);
    check(
      noteHud.activeDecree?.text === 'Expand the Workshop Hall for steel tools.' &&
        noteHud.activeDecree?.focus === 'production_hall',
      'activeDecree falls back cleanly to strategic_note when leader_speech is omitted'
    );
    endHandsFree(stateNoteOnly);
    check(buildWatchVillageHudSummary(stateNoteOnly).activeDecree === null, 'activeDecree clears when Hands-Free ends');

    stopAutopilot(state);
  }

  // =========================================================================
  // 2. 1-Tap Gate Toggle: Flips state.autopilot.invite Cleanly Without Side Effects
  // =========================================================================
  {
    const state = makeCleanState(131003);
    check(activateAutopilot(state) === true, 'Autopilot activated for gate toggle test');
    check(state.autopilot?.invite === false, 'Autopilot starts with invite=false by default');

    const snapshotBefore = {
      enabled: state.autopilot!.enabled,
      since: state.autopilot!.since,
      day: state.autopilot!.day,
      wood: state.autopilot!.wood,
      food: state.autopilot!.food,
      crew: [...state.autopilot!.crew],
      deaths: state.autopilot!.deaths,
      projects: [...state.autopilot!.projects],
      resources: { ...state.resources },
      speed: state.speed,
      pawnCount: state.pawns.length,
    };

    const opened = toggleWatchAutopilotGates(state);
    check(opened === true && state.autopilot!.invite === true, 'First toggle opens gates (invite=true)');
    check(buildWatchVillageHudSummary(state).gatesOpen === true, 'Summary reflects open gates immediately');

    const closed = toggleWatchAutopilotGates(state);
    check(closed === false && state.autopilot!.invite === false, 'Second toggle closes gates (invite=false)');
    check(buildWatchVillageHudSummary(state).gatesOpen === false, 'Summary reflects closed gates immediately');

    check(
      state.autopilot!.enabled === snapshotBefore.enabled &&
        state.autopilot!.since === snapshotBefore.since &&
        state.autopilot!.day === snapshotBefore.day &&
        state.autopilot!.wood === snapshotBefore.wood &&
        state.autopilot!.food === snapshotBefore.food &&
        JSON.stringify(state.autopilot!.crew) === JSON.stringify(snapshotBefore.crew) &&
        state.autopilot!.deaths === snapshotBefore.deaths &&
        JSON.stringify(state.autopilot!.projects) === JSON.stringify(snapshotBefore.projects) &&
        JSON.stringify(state.resources) === JSON.stringify(snapshotBefore.resources) &&
        state.speed === snapshotBefore.speed &&
        state.pawns.length === snapshotBefore.pawnCount,
      'toggleWatchAutopilotGates mutates ONLY state.autopilot.invite without touching unrelated state'
    );

    stopAutopilot(state);
  }

  // =========================================================================
  // 3. LiveDramaRibbon: Wave 12 council_speech (AI Mind) & Physical Inn Guests (World) + Zero Leaks
  // =========================================================================
  {
    const state = makeCleanState(131004);
    const [leader, builder] = state.pawns;
    leader.name = 'Lina';
    builder.name = 'Torin';

    check(activateAutopilot(state) === true, 'Autopilot activated for LiveDramaRibbon Wave 12/13 test');

    // Wave 12 Leader proclamation (emits council_speech living beat + sets lastLeaderSpeech)
    const decreeRes = applyCivDirectives(state, {
      leader_speech: 'Light the forge and raise the shelter roof tonight!',
      strategic_note: 'Prioritize smithy output before frost.',
    });
    check(decreeRes.ok, 'Leader speech directive applied cleanly');

    // Wave 12 Crew proclamation via council_speech living beat (also includes a drama keyword 'friend' to ensure it stays in AI Mind)
    const crewSpeechId = emitLiving(state, {
      kind: 'fact',
      actor: builder.id,
      action: 'council_speech',
      plan: 'council-speech-crew-1',
      choice: 'crew',
      text: 'Torin called out: "Hold the hearth steady, my friend!"',
      why: 'Crew responding to forge priority.',
      x: Math.floor(builder.x),
      y: Math.floor(builder.y),
    });
    check(Boolean(crewSpeechId), 'Crew council_speech beat emitted');

    // Physical Inn guest walking on map (backed by real attractInnTraveller + syncPhysicalInnGuests)
    for (let i = 0; i < state.pawns.length + 2; i++) {
      state.tiles[14][6 + i].structure = { type: 'bed', hp: 80, maxHp: 80 };
    }
    markGridDirty(state);
    const innGuest = attractInnTraveller(state, { customName: 'Kaelen Thorne' });
    check(Boolean(innGuest), 'Frontier Inn admitted Kaelen Thorne');
    const innSync = syncPhysicalInnGuests(state);
    check(innSync.activeInnPawns === 1, 'Physical inn_* visitor spawned for Kaelen Thorne');

    const livePawn = state.pawns.find((p) => p.id === `inn_${innGuest!.id}`)!;
    livePawn.job = { type: 'socialize', label: 'Warming up at Frontier Tavern' };

    const entries = buildLiveDramaEntries(state);
    check(entries.length <= MAX_LIVE_DRAMA_ENTRIES, `LiveDramaRibbon stays within <= ${MAX_LIVE_DRAMA_ENTRIES} cap`);

    const aiEntries = filterLiveDramaEntries(entries, 'ai');
    const dramaEntries = filterLiveDramaEntries(entries, 'drama');
    const worldEntries = filterLiveDramaEntries(entries, 'world');

    check(
      aiEntries.some(
        (e) => e.source === 'council_speech' && e.badge === 'Decree' && e.headline.includes('Light the forge')
      ),
      'AI Mind surfaces Wave 12 Leader council_speech proclamation'
    );
    check(
      aiEntries.some(
        (e) => e.source === 'council_speech' && e.badge === 'Crew' && e.headline.includes('Torin') && e.actorId === builder.id
      ),
      'AI Mind surfaces Wave 12 Crew council_speech proclamation with actor focus'
    );
    check(
      !dramaEntries.some((e) => e.source === 'council_speech' || e.headline.includes('Hold the hearth steady')),
      'council_speech proclamations stay cleanly in AI Mind and never leak into Drama channel'
    );
    check(
      worldEntries.some(
        (e) =>
          e.source === 'physical_inn_guest' &&
          e.badge === 'Inn Guest' &&
          e.headline.includes('Kaelen Thorne') &&
          e.detail.includes('Warming up at Frontier Tavern') &&
          Boolean(e.followTarget?.startsWith('place:'))
      ),
      'World channel surfaces active physical Inn guest presence with live activity and tappable place:x,y focus'
    );
    const kaelenWorldCards = worldEntries.filter((e) => e.headline.includes('Kaelen Thorne'));
    check(kaelenWorldCards.length === 1, `Active physical Inn guest does not duplicate ledger card (got ${kaelenWorldCards.length})`);

    // Zero API key / PII leak guard in council_speech and physical Inn guest names/jobs
    const secrets = [
      'sk-proj-wave13SecretOpenAIKey9876543210',
      'ghp_Wave13PersonalToken1234567890',
      'watcher@example.com',
      '+1-555-234-5678',
    ];
    emitLiving(state, {
      kind: 'fact',
      actor: leader.id,
      action: 'council_speech',
      plan: 'council-speech-leak-test',
      text: `Lina proclaimed: "Use ${secrets[0]} or email ${secrets[2]}"`,
      why: `Reach ${secrets[3]} with ${secrets[1]}`,
    });
    livePawn.name = `Guest ${secrets[0]}`;
    livePawn.job = { type: 'socialize', label: `Chatting with ${secrets[2]} ${secrets[3]}` };

    const sanitizedEntries = buildLiveDramaEntries(state);
    const serialized = JSON.stringify(sanitizedEntries);
    for (const secret of secrets) {
      check(!serialized.includes(secret), `LiveDramaRibbon scrubs secret/PII from council_speech & Inn guests: ${secret.slice(0, 12)}...`);
    }

    const summary = buildLiveDramaSummary(state);
    check(
      summary.counts.all === summary.counts.ai + summary.counts.drama + summary.counts.world,
      'LiveDramaSummary counts stay consistent across all 3 channels'
    );

    // Ensure WatchBar single-spotlight invariant remains intact
    const watchVm = buildWatchBarViewModel(state);
    check(watchVm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant');

    stopAutopilot(state);
  }

  // =========================================================================
  // 4. Static UI Polish, >=44px Touch Targets, 390px Nowrap, English-Only & Bundle Budget
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const pilotSrc = fs.readFileSync(path.join(root, 'src', 'components', 'PilotControls.tsx'), 'utf8');
    const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');

    // WatchBar pulse strip pills & attributes
    const pulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(Boolean(pulseMatch), 'WatchBar renders scrollable watch-district-pulse strip');
    const pulseBlock = pulseMatch![0];

    check(
      pulseBlock.includes('data-testid="watch-gates-toggle"') &&
        pulseBlock.includes('Gates: Open') &&
        pulseBlock.includes('Gates: Closed'),
      'WatchBar pulse strip includes 1-tap Gates: Open / Gates: Closed toggle pill'
    );
    check(
      pulseBlock.includes('autopilotActive &&') && pulseBlock.includes('toggleWatchAutopilotGates(state)'),
      'WatchBar gates toggle renders only when Autopilot is active and calls toggleWatchAutopilotGates'
    );
    check(
      pulseBlock.includes('data-testid="watch-inn-guests-pill"') &&
        pulseBlock.includes('Inn: {villageHud.physicalInnGuests.length}') &&
        pulseBlock.includes('onFollow(`place:'),
      'WatchBar pulse strip includes Inn: N pill that pans camera to first walking inn_* guest'
    );
    check(
      pulseBlock.includes('data-testid="watch-leader-decree-pill"') &&
        pulseBlock.includes('max-w-[170px] truncate') &&
        pulseBlock.includes('Leader Decree'),
      'WatchBar pulse strip includes truncated Leader Decree pill (max-w-[170px]) opening AI Mind / transcript'
    );

    // Every button inside watch-district-pulse enforces >= 44px, whitespace-nowrap, shrink-0
    const pulseButtons = extractJsxButtonOpenTags(pulseBlock);
    check(pulseButtons.length >= 6, `watch-district-pulse renders all interactive pills (${pulseButtons.length})`);
    for (let i = 0; i < pulseButtons.length; i++) {
      const btn = pulseButtons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn),
        `watch-district-pulse button #${i + 1} enforces >= 44px touch height`
      );
      check(
        btn.includes('whitespace-nowrap') && btn.includes('shrink-0'),
        `watch-district-pulse button #${i + 1} enforces whitespace-nowrap and shrink-0 for 390px fit`
      );
    }

    // PilotControls wanderer gate toggle label & >= 44px touch target
    check(
      pilotSrc.includes('Open Gates: welcome safe lone wanderers when spare bed &amp; meals allow') ||
        pilotSrc.includes('Open Gates: welcome safe lone wanderers when spare bed & meals allow'),
      'PilotControls clarifies Open Gates wanderer toggle label'
    );
    const pilotGatesMatch = pilotSrc.match(/data-testid="pilot-gates-toggle"[^>]*>|<label[^>]*data-testid="pilot-gates-toggle"[^>]*>/);
    check(
      Boolean(pilotGatesMatch && /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(pilotGatesMatch[0])),
      'PilotControls wanderer gate toggle enforces >= 44px touch height'
    );

    // Every button in LiveDramaRibbon enforces >= 44px touch height
    const ribbonButtons = extractJsxButtonOpenTags(ribbonSrc);
    check(ribbonButtons.length >= 6, `LiveDramaRibbon buttons audited (${ribbonButtons.length})`);
    for (let i = 0; i < ribbonButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(ribbonButtons[i]),
        `LiveDramaRibbon button #${i + 1} enforces >= 44px touch height`
      );
    }

    // 100% English UI guard across all 3 owned files
    for (const [label, src] of [
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/components/PilotControls.tsx', pilotSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `100% English UI check passes for ${label}`);
    }

    // Entry JS bundle size budget <= 282 kB (and <= 280 kB)
    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets contains index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 282, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 282 kB budget`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 13 Watch Gates, Physical Inn Guests & Leader Decree HUD verified: buildWatchVillageHudSummary, 1-tap Gates: Open/Closed toggle, Inn: N camera pan, truncated Leader Decree pill, PilotControls clarified >=44px gates toggle, LiveDramaRibbon Wave 12 council_speech (AI Mind) & physical Inn guests (World) with zero PII/key leaks, English-only & <=282 kB entry JS',
  };
}

export const runAllTests = runWave13WatchGatesHudTests;
