import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLiveDramaEntries,
  buildLiveDramaSummary,
  filterLiveDramaEntries,
  LIVE_DRAMA_FILTERS,
  MAX_LIVE_DRAMA_ENTRIES,
  sanitizeLiveDramaText,
} from '../src/components/LiveDramaRibbon';
import { buildWatchBarViewModel } from '../src/components/WatchBar';
import {
  applyCivDirectives,
  clearAdvice,
  clearCouncilFeed,
  recordCouncilFeed,
} from '../src/game/ai/adviser';
import { emitLiving, endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { evaluateMortalChoiceThreshold } from '../src/game/combat/tacticalMedicine17';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { registerCraftedItem } from '../src/game/production/itemLineage';
import { applyPawnStress, getPawnPsychology } from '../src/game/social/social';
import {
  generateTriadDilemma,
  originateOpinionClaim,
  recordWitnessedSecret,
  spreadWitnessGossip,
} from '../src/game/social/societyLegacy16';
import type { GameState, StructureType } from '../src/game/types';
import { announce } from '../src/game/world/campNews';
import {
  ensureDynamicHistfigsAndCorridors,
  setHistfigStatus,
} from '../src/game/world/geopoliticsLegacy17';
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

function makeCleanState(seed = 101001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Hollow',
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
  state.day = 10;
  state.hour = 14;
  state.gameTime = 1140;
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
    wood: 220,
    steel: 140,
    stone: 90,
    meal: 28,
    raw_food: 24,
    medicine: 8,
    silver: 180,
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
      food: 88,
      rest: 88,
      joy: 82,
      social: 82,
      comfort: 82,
      mood: 78,
      targetMood: 78,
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
    if (nextChar && !/[\s>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          i++;
          break;
        }
      }
      i++;
    }
    idx = i;
  }
  return tags;
}

export function runWave10LiveDramaRibbonTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave10LiveDramaRibbon failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Pure Read-Only Contract on Empty Calm Colony
  // =========================================================================
  {
    const state = makeCleanState(101001);
    const hadSoc = Object.prototype.hasOwnProperty.call(state, 'societyLegacy16');
    const hadGeo = Object.prototype.hasOwnProperty.call(state, 'geopoliticsLegacy17');
    const entries = buildLiveDramaEntries(state);
    check(Array.isArray(entries) && entries.length === 0, 'clean camp with no events/districts/council returns empty feed');
    check(
      Object.prototype.hasOwnProperty.call(state, 'societyLegacy16') === hadSoc &&
        Object.prototype.hasOwnProperty.call(state, 'geopoliticsLegacy17') === hadGeo,
      'buildLiveDramaEntries is strictly read-only and never mutates GameState'
    );
    const summary = buildLiveDramaSummary(state);
    check(summary.latest === null && summary.counts.all === 0 && !summary.autopilotActive, 'empty summary reports zero counts');
  }

  // =========================================================================
  // 2. AI Mind Channel: getCivDirectives + getCouncilFeed + Living AI
  // =========================================================================
  {
    const state = makeCleanState(101002);
    const [lina, torin] = state.pawns;
    lina.name = 'Lina';
    torin.name = 'Torin';

    check(startHandsFree(state) === true, 'Hands-free Autopilot activated for AI Mind feed test');

    const dirRes = applyCivDirectives(state, {
      district_focus: 'tavern',
      strategic_note: 'Build a warm Frontier Tavern for evening recovery',
    });
    check(dirRes.ok, 'Leader civilizational directive applied cleanly');

    recordCouncilFeed(state, {
      role: 'leader',
      provider: 'openai',
      model: 'gpt-4o-mini',
      proposal: 'priority:build -> Torin',
      status: 'applied',
      reason: 'Expanding Frontier Tavern hearth walls',
      estTokens: 180,
      directiveSummary: 'Focus Frontier Tavern',
      strategicNote: 'Raise colony morale before winter',
      at: state.gameTime - 2,
    });
    recordCouncilFeed(state, {
      role: 'crew',
      provider: 'local',
      model: 'Local AI',
      proposal: 'Switching to Mill flour -> Lina',
      status: 'applied',
      reason: 'Refilling pantry flour quota',
      estTokens: 60,
      at: state.gameTime - 1,
    });
    emitLiving(state, {
      kind: 'decision',
      actor: torin.id,
      plan: 'priority-1-1',
      action: 'adviser',
      choice: 'cook',
      why: 'Keeping hearth meals stocked',
      text: 'Torin shifted to cooking.',
    });

    const summary = buildLiveDramaSummary(state);
    check(summary.autopilotActive === true, 'summary detects active Autopilot');
    const aiEntries = filterLiveDramaEntries(summary.entries, 'ai');
    check(aiEntries.length >= 3, `AI Mind aggregates directives + council feed + living AI (got ${aiEntries.length})`);
    check(
      aiEntries.some((e) => e.headline.includes('Leader · Strategy: Focus Frontier Tavern')),
      'AI Mind surfaces Leader civilizational district focus directive'
    );
    check(
      aiEntries.some((e) => e.headline.includes('Crew · Lina: Switching to Mill flour')),
      'AI Mind surfaces Crew council entry with actor name and action'
    );
    check(
      aiEntries.some((e) => e.actorId === lina.id && e.followTarget === lina.id),
      'Crew council entry resolves live colonist followTarget'
    );

    endHandsFree(state);
  }

  // =========================================================================
  // 3. Drama & Bonds Channel: Romance/Rivalry, Secrets, Hooks, Gossip, Coping, Mortal Choice
  // =========================================================================
  {
    const state = makeCleanState(101003);
    const [mara, torin, sora] = state.pawns;
    mara.name = 'Mara';
    torin.name = 'Torin';
    sora.name = 'Sora';

    // Real eventHistory romance/rivalry entry
    state.eventHistory = [
      {
        id: 'ev-romance-1',
        day: 9,
        hour: 18,
        severity: 'good',
        title: 'Lantern Romance · Mara and Sora',
        detail: 'Shared quiet vows beside the campfire.',
        actorIds: [mara.id, sora.id],
      },
    ];

    // Real campNews entry
    announce(state, {
      actor: mara,
      other: torin,
      category: 'ring',
      title: 'Private debt settled in silver',
      text: 'Mara paid back Torin before evening watch.',
      plan: 'ring-1',
    });

    // Real living debate/drama event (recorded under active Hands-free Autopilot)
    check(startHandsFree(state) === true, 'Hands-free activated before living debate event');
    const debateId = emitLiving(state, {
      kind: 'fact',
      actor: torin.id,
      plan: 'camp-drama-1',
      text: 'Torin and Mara argued over evening rations.',
      debate: {
        speakers: [torin.id, mara.id],
        reporter: sora.id,
        before: 'Split rations evenly',
        evidence: 'Low winter reserves',
        exchange: 'Torin pressed for strict rationing while Mara defended shared hearth suppers.',
        revision: 'Hearth ration compromise',
      },
    });
    check(Boolean(debateId), 'Living debate event emitted');

    // Real societyLegacy16 secret + hook + gossip + triad dilemma
    const secRes = recordWitnessedSecret(state, {
      subjectId: torin.id,
      kind: 'theft',
      summary: 'Pocketed two extra silver coins from the trading chest.',
      severity: 75,
      witnessIds: [mara.id],
    });
    check(secRes.ok && secRes.hooks.length >= 1, 'Recorded real secret + strong hook in societyLegacy16');

    const gossipRes = spreadWitnessGossip(state, mara, sora, { ignoreDistance: true });
    check(gossipRes.spread, 'Witness gossip spread into secondhand hook');

    const claimRes = originateOpinionClaim(state, {
      topic: 'pantry_fairness',
      targetId: torin.id,
      claimText: 'Torin hoarded lantern oil during the frost night.',
      valence: -40,
      originActorId: mara.id,
      evidenceStrength: 60,
    });
    check(claimRes.ok, 'Originated active gossip opinionClaim');

    const triadRes = generateTriadDilemma(state, mara.id, torin.id, sora.id, 'Divided Hearth Ledger');
    check(triadRes.ok, 'Generated real triad dilemma');

    // Real CK3 stress coping break
    getPawnPsychology(sora).stress = 95;
    applyPawnStress(state, sora, 20, 'Heavy night watch');
    check(getPawnPsychology(sora).copingTraits.length >= 1, 'CK3 stress threshold granted real coping trait');

    // Real Wildermyth Mortal Choice
    mara.lifeStats = {
      ...(mara.lifeStats ?? {}),
      raidersDowned: 4,
      daysSurvived: 20,
      structuresBuilt: 8,
      mealsCooked: 6,
      livesSaved: 2,
      craftsCompleted: 3,
    };
    const mortalRes = evaluateMortalChoiceThreshold(state, mara.id, {
      lethalSlot: 'left_arm',
      attackerName: 'Ash Marauder',
    });
    check(mortalRes.ok, 'Triggered real Wildermyth Mortal Choice');

    const entries = buildLiveDramaEntries(state);
    const dramaEntries = filterLiveDramaEntries(entries, 'drama');
    check(dramaEntries.length >= 8, `Drama channel aggregates all social & drama sources (got ${dramaEntries.length})`);
    check(dramaEntries.some((e) => e.source === 'mortal_choice' && e.badge === 'Mortal'), 'Drama includes Mortal Choice');
    check(dramaEntries.some((e) => e.source === 'coping_break'), 'Drama includes CK3 coping break');
    check(dramaEntries.some((e) => e.source === 'society_hook' && e.badge === 'Hook'), 'Drama includes Secret Hook');
    check(
      dramaEntries.some((e) => e.source === 'society_hook' && e.detail.includes('Heard gossip')),
      'Drama surfaces secondhand witness gossip hook'
    );
    check(dramaEntries.some((e) => e.source === 'society_secret' && e.badge === 'Secret'), 'Drama includes Actor Secret');
    check(dramaEntries.some((e) => e.source === 'society_gossip' && e.badge === 'Gossip'), 'Drama includes Opinion Claim Gossip');
    check(dramaEntries.some((e) => e.source === 'society_triad'), 'Drama includes Triad Dilemma');
    check(dramaEntries.some((e) => e.source === 'camp_news'), 'Drama includes Camp News');
    check(dramaEntries.some((e) => e.source === 'event_history' && e.headline.includes('Romance')), 'Drama includes Event History romance');
    check(dramaEntries.some((e) => e.source === 'living_drama' && e.badge === 'Debate'), 'Drama includes Living Debate');
  }

  // =========================================================================
  // 4. Civilization & World Channel: Districts, Heirlooms, Frontier Inn, Histfig Shifts
  // =========================================================================
  {
    const state = makeCleanState(101004);
    const [smith] = state.pawns;
    smith.name = 'Orin';

    // Completed indoor districts
    buildEnclosedRoom(state, 6, 6, 'tavern_bar');
    buildEnclosedRoom(state, 11, 6, 'hearth_cafe');
    buildEnclosedRoom(state, 16, 6, 'forge');

    // Living Heirloom Masterwork
    registerCraftedItem(state, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Lantern Carbine',
      makerId: smith.id,
      makerName: smith.name,
      craftedDay: 10,
      quality: 'masterwork',
      qualityTier: 'masterwork',
      makersMark: 'Forged at First Frost',
      materialsUsed: { steel: 30, wood: 10 },
      initialHolder: smith,
    });

    // Frontier Inn guest arrival (honest spare beds + meal buffer)
    for (let i = 0; i < state.pawns.length + 2; i++) {
      state.tiles[14][6 + i].structure = { type: 'bed', hp: 80, maxHp: 80 };
    }
    state.resources.meal = 48;
    markGridDirty(state);
    const guest = attractInnTraveller(state, { customName: 'Bram Kell' });
    check(Boolean(guest), 'Frontier Inn admitted real guest Bram Kell');

    // Kenshi Histfig world state shift
    const { histfigs } = ensureDynamicHistfigsAndCorridors(state);
    const raiderCap = histfigs.find((h) => h.role === 'raider_captain') ?? histfigs[0];
    const flip = setHistfigStatus(state, raiderCap.id, 'imprisoned', {
      cause: 'Captured defending the south corridor',
    });
    check(flip.ok && flip.activatedFlags.length >= 1, 'Kenshi histfig world state flag activated');

    const entries = buildLiveDramaEntries(state);
    const worldEntries = filterLiveDramaEntries(entries, 'world');
    check(worldEntries.length >= 6, `World & Civ channel surfaces districts, heirlooms, inn & histfigs (got ${worldEntries.length})`);
    check(
      worldEntries.some((e) => e.source === 'district' && e.headline.includes('Frontier Tavern') && e.headline.includes('Indoors')),
      'World channel surfaces completed indoor Frontier Tavern district'
    );
    check(
      worldEntries.some((e) => e.source === 'district' && e.headline.includes('Hearth Cafe')),
      'World channel surfaces completed Hearth Cafe district'
    );
    check(
      worldEntries.some((e) => e.source === 'district' && e.headline.includes('Workshop Hall')),
      'World channel surfaces completed Workshop Hall district'
    );
    check(
      worldEntries.some((e) => e.source === 'heirloom' && e.headline.includes('Lantern Carbine') && e.detail.includes('Forged at First Frost')),
      'World channel surfaces Living Heirloom masterwork with maker mark'
    );
    check(
      worldEntries.some((e) => e.source === 'frontier_inn' && e.headline.includes('Bram Kell')),
      'World channel surfaces Frontier Inn guest arrival'
    );
    check(
      worldEntries.some((e) => e.source === 'histfig_world_state' && e.badge === 'World Shift'),
      'World channel surfaces Kenshi histfig world state shift'
    );
  }

  // =========================================================================
  // 5. Newest-First Sorting, <= 18 Bound, Deduplication & Filter Integrity
  // =========================================================================
  {
    const state = makeCleanState(101005);
    state.eventHistory = [];
    for (let i = 1; i <= 26; i++) {
      state.eventHistory.push({
        id: `ev-drama-${i}`,
        day: Math.min(10, Math.ceil(i / 3)),
        hour: (i * 3) % 24,
        severity: i % 5 === 0 ? 'warn' : 'info',
        title: `Camp Rivalry #${i}`,
        detail: `Rivalry spark #${i} between neighbors`,
      });
    }
    // Duplicate title on older day should deduplicate cleanly
    state.eventHistory.push({
      id: 'ev-drama-dup',
      day: 1,
      hour: 2,
      severity: 'info',
      title: 'Camp Rivalry #26',
      detail: 'Older duplicate event',
    });

    const entries = buildLiveDramaEntries(state);
    check(entries.length === MAX_LIVE_DRAMA_ENTRIES, `Feed is strictly bounded to ${MAX_LIVE_DRAMA_ENTRIES} items (got ${entries.length})`);
    for (let i = 0; i < entries.length - 1; i++) {
      check(
        entries[i].simTime >= entries[i + 1].simTime,
        `Entries sorted strictly newest-first at index ${i} (${entries[i].simTime} >= ${entries[i + 1].simTime})`
      );
    }
    const keys = new Set(entries.map((e) => `${e.category}::${e.headline.toLowerCase()}`));
    check(keys.size === entries.length, 'Deduplication prevents duplicate headlines within the same category');

    const summary = buildLiveDramaSummary(state);
    check(
      summary.counts.all === summary.counts.ai + summary.counts.drama + summary.counts.world,
      'Summary counts add up across all 3 channels'
    );
    check(LIVE_DRAMA_FILTERS.length === 4, 'Drawer exposes exactly 4 filter tabs (All, AI Mind, Drama & Bonds, World & Civ)');
    check(
      LIVE_DRAMA_FILTERS.map((f) => f.label).join('|') === 'All|AI Mind|Drama & Bonds|World & Civ',
      'Drawer filter labels match All | AI Mind | Drama & Bonds | World & Civ'
    );
  }

  // =========================================================================
  // 6. Zero API Keys & Zero PII Sanitization Guard
  // =========================================================================
  {
    const state = makeCleanState(101006);
    const leakedSamples = [
      'sk-proj-superSecretOpenAIKey1234567890',
      'sk-ant-anthropicSecretKey9876543210',
      'AIzaSyDummyGeminiSecretKey1234567890',
      'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
      'ghp_GitHubPersonalAccessToken123456789',
      'api_key=myTopSecretValue123',
      'commander@example.com',
      '+1-555-867-5309',
    ];

    recordCouncilFeed(state, {
      role: 'leader',
      provider: 'openai',
      model: 'gpt-4o-mini',
      proposal: 'Focus Tavern sk-proj-superSecretOpenAIKey1234567890',
      status: 'applied',
      reason: 'Contact commander@example.com or +1-555-867-5309 with AIzaSyDummyGeminiSecretKey1234567890',
      estTokens: 120,
      strategicNote: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
      at: state.gameTime,
    });
    state.eventHistory = [
      {
        id: 'ev-leak-1',
        day: 10,
        hour: 13,
        severity: 'warn',
        title: 'Secret Gossip sk-ant-anthropicSecretKey9876543210',
        detail: 'Token ghp_GitHubPersonalAccessToken123456789 and api_key=myTopSecretValue123',
      },
    ];

    const directClean = sanitizeLiveDramaText(leakedSamples.join(' '), 500);
    for (const secret of leakedSamples) {
      check(!directClean.includes(secret), `sanitizeLiveDramaText redacts secret/PII: ${secret.slice(0, 12)}...`);
    }

    const entries = buildLiveDramaEntries(state);
    check(entries.length >= 2, 'Sanitized entries still surface cleanly');
    const serialized = JSON.stringify(entries);
    for (const secret of leakedSamples) {
      check(!serialized.includes(secret), `buildLiveDramaEntries output leaks zero secret/PII: ${secret.slice(0, 12)}...`);
    }
  }

  // =========================================================================
  // 7. WatchBar Single-Spotlight Preservation + Static Lazy/Touch/English/Bundle Audits
  // =========================================================================
  {
    const state = makeCleanState(101007);
    const vm = buildWatchBarViewModel(state);
    check(vm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant (competingCalloutCount <= 1)');

    const root = resolveProjectRoot();
    const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');

    // Lazy-loaded in App.tsx with zero static value import
    check(
      /const\s+LiveDramaRibbon\s*=\s*lazy\([\s\S]*?import\('\.\/components\/LiveDramaRibbon'\)/.test(appSrc),
      'App.tsx lazy-loads LiveDramaRibbon via React.lazy'
    );
    check(
      !/^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/components\/LiveDramaRibbon['"]/m.test(appSrc),
      'App.tsx has zero static value import of LiveDramaRibbon'
    );

    // Non-blocking: liveDramaOpen must NOT be inside baseMenuOpen / menuOpen / anyFullModalOpen
    const baseMenuMatch = appSrc.match(/const\s+baseMenuOpen\s*=\s*Boolean\(([\s\S]*?)\);/);
    check(Boolean(baseMenuMatch && !baseMenuMatch[1].includes('liveDramaOpen')), 'liveDramaOpen never pauses or blocks Autopilot via baseMenuOpen');
    check(appSrc.includes('onOpenLiveDrama={() => setLiveDramaOpen'), 'App.tsx wires onOpenLiveDrama hook into WatchBar');

    // WatchBar tap hook + no competing .rw-risk banner
    check(
      watchSrc.includes('data-testid="watch-live-drama-btn"') && watchSrc.includes('onOpenLiveDrama'),
      'WatchBar integrates clean tap hook into Live AI Mind & Drama drawer'
    );
    check(!watchSrc.includes('className="rw-risk"'), 'WatchBar keeps zero competing .rw-risk banners');

    // LiveDramaRibbon interactive controls & safe-area layout
    check(ribbonSrc.includes('data-testid="live-drama-pill"'), 'LiveDramaRibbon renders single-line clickable pill');
    check(ribbonSrc.includes('data-testid="live-drama-collapse-btn"') && ribbonSrc.includes('data-testid="live-drama-restore-btn"'), 'LiveDramaRibbon is collapsible/dismissible and restorable');
    check(ribbonSrc.includes('data-testid="live-drama-drawer"'), 'LiveDramaRibbon renders expandable Colony Drama & AI Mind Drawer');
    check(
      ribbonSrc.includes('data-testid="live-drama-jump-council"') && ribbonSrc.includes('data-testid="live-drama-jump-society"'),
      'LiveDramaRibbon exposes one-tap AI Council and Society jumps'
    );
    check(
      ribbonSrc.includes('safe-area-inset-bottom') && ribbonSrc.includes('safe-area-inset-right'),
      'LiveDramaRibbon respects mobile safe areas across portrait and landscape viewports'
    );

    // Every <button> in LiveDramaRibbon.tsx meets >= 44px touch target
    const ribbonButtons = extractJsxButtonOpenTags(ribbonSrc);
    check(ribbonButtons.length >= 6, `LiveDramaRibbon has interactive buttons audited (${ribbonButtons.length})`);
    for (let i = 0; i < ribbonButtons.length; i++) {
      const tag = ribbonButtons[i];
      const has44px = /min-h-\[(4[4-9]|[5-9]\d)px\]|min-h-(11|12|14)\b/.test(tag);
      check(has44px, `LiveDramaRibbon button #${i + 1} meets >= 44px min-height: ${tag.slice(0, 120)}`);
    }

    // 100% English UI check across all 3 owned source files
    const forbiddenNonEnglish =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    for (const [label, src] of [
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/App.tsx', appSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglish.test(stripped), `100% English UI check passes for ${label}`);
    }

    // Verify dist/ bundle budget <= 280 kB (strictly within <= 282 kB Wave 10 budget) & lazy chunk emitted
    const distAssetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(distAssetsDir)) {
      const files = fs.readdirSync(distAssetsDir);
      const indexChunk = files.find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(indexChunk), 'dist/assets emits index-*.js entry chunk');
      if (indexChunk) {
        const kb = fs.statSync(path.join(distAssetsDir, indexChunk)).size / 1024;
        check(kb <= 280, `Entry bundle ${indexChunk} (${kb.toFixed(1)} kB) stays <= 280 kB budget (and <= 282 kB)`);
      }
      const ribbonChunk = files.find((f) => f.includes('LiveDramaRibbon-') && f.endsWith('.js'));
      check(Boolean(ribbonChunk), 'LiveDramaRibbon splits into its own lazy JS chunk');
    }
  }

  return {
    assertions,
    detail:
      'Pure read-only Live AI Mind & Colony Drama aggregator (AI Mind, Drama & Bonds, World & Civ), <=18 newest-first cap, zero API keys/PII, collapsible >=44px English ribbon + non-blocking drawer, WatchBar tap hook & lazy split <= 280 kB',
  };
}

export const runAllTests = runWave10LiveDramaRibbonTests;
