import fs from 'node:fs';
import path from 'node:path';
import {
  ensureStickyPhoneAPI,
  forgetStickyPhoneProfile,
  loadStickyPhoneProfile,
  phoneLink,
  startPhoneAPI,
  stopPhone,
  tickPhone,
} from '../src/components/PhoneBrain';
import {
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  civDirectiveLabel,
  clearAdvice,
  clearCouncilFeed,
  COUNCIL_FEED_MAX,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  PROVIDER_PRESETS,
  requestCouncilAdvice,
  type CouncilProviderId,
} from '../src/game/ai/adviser';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { getAutoSupplyQuotas, setQuotaPaused } from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { registerCraftedItem } from '../src/game/production/itemLineage';
import { runWithClock } from '../src/game/simulation';
import { applyPawnStress } from '../src/game/social/social';
import { exportCurrentProgress } from '../src/game/storage';
import { getStoryletDirectorState } from '../src/game/story/storyletDirector18';
import type { GameState } from '../src/game/types';
import { generateFactionCommission } from '../src/game/world/economy';

function makeRichCivColony(seed = 29101): GameState {
  const s = createInitialGameState(
    `Wave 9 Civ Colony ${seed}`,
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    seed,
  );
  const baseCrew = s.pawns.filter(p => p.faction === 'colony').slice(0, 3);
  while (baseCrew.length < 3) {
    const clone = structuredClone(baseCrew[0]);
    clone.id = `civ-pawn-${baseCrew.length}-${seed}`;
    clone.name = `Settler ${baseCrew.length}`;
    baseCrew.push(clone);
  }
  s.pawns = baseCrew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 240;
  s.day = 6;
  s.hour = 11;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, { meal: 18, raw_food: 22, steel: 120, wood: 220, stone: 90, medicine: 6, silver: 180 });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        cropGrowth: 0,
        filth: 0,
      });
    }
  }

  // 1) Enclosed Stone Cold Cellar (x=18..22, y=18..22) with shelf inside and zero heat sources
  for (let y = 18; y <= 22; y++) {
    for (let x = 18; x <= 22; x++) {
      const edge = x === 18 || x === 22 || y === 18 || y === 22;
      if (edge) {
        const isDoor = x === 20 && y === 22;
        s.tiles[y][x].structure = {
          type: isDoor ? 'door' : 'stone_wall',
          hp: 120,
          maxHp: 120,
        };
      } else {
        s.tiles[y][x].terrain = 'stone_floor';
      }
    }
  }
  s.tiles[20][20].structure = { type: 'shelf', hp: 70, maxHp: 70 };
  s.tiles[20][19].zone = 'stockpile';

  // 2) Enclosed Heated Dormitory (x=24..28, y=18..22) with 2 beds + heater
  for (let y = 18; y <= 22; y++) {
    for (let x = 24; x <= 28; x++) {
      const edge = x === 24 || x === 28 || y === 18 || y === 22;
      if (edge) {
        const isDoor = x === 26 && y === 22;
        s.tiles[y][x].structure = {
          type: isDoor ? 'door' : 'wood_wall',
          hp: 100,
          maxHp: 100,
        };
      } else {
        s.tiles[y][x].terrain = 'wood_floor';
      }
    }
  }
  s.tiles[19][25].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[19][27].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[20][26].structure = { type: 'heater', hp: 80, maxHp: 80 };
  // One unheated outdoor bed far from heat sources
  s.tiles[10][10].structure = { type: 'bed', hp: 80, maxHp: 80 };

  // 3) Production stations: forge, mill, loom, sewing_table, herb_bench
  s.tiles[24][24].structure = { type: 'forge', hp: 100, maxHp: 100 };
  s.tiles[24][25].structure = { type: 'mill', hp: 100, maxHp: 100 };
  s.tiles[24][26].structure = { type: 'loom', hp: 90, maxHp: 90 };
  s.tiles[24][27].structure = { type: 'sewing_table', hp: 90, maxHp: 90 };
  s.tiles[24][28].structure = { type: 'herb_bench', hp: 90, maxHp: 90 };

  // 4) Social venues: tavern_bar, hearth_cafe, game_hall
  s.tiles[25][30].structure = { type: 'tavern_bar', hp: 90, maxHp: 90 };
  s.tiles[25][32].structure = { type: 'hearth_cafe', hp: 90, maxHp: 90 };
  s.tiles[25][34].structure = { type: 'game_hall', hp: 90, maxHp: 90 };

  // 5) Kitchen campfire + ripe crops + forge blueprint for district_focus test
  s.tiles[21][30].structure = { type: 'campfire', hp: 70, maxHp: 70 };
  for (const [ry, rx] of [[21, 33], [22, 33], [23, 33]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[21][31].blueprint = {
    structure: 'forge',
    progress: 0,
    workRequired: 3,
  };

  // 6) Colonists with distinct skills, stress, bonds, and rivalries
  const names = ['SecretNameAlpha', 'SecretNameBeta', 'SecretNameGamma'];
  const ids = ['pawn-secret-alpha', 'pawn-secret-beta', 'pawn-secret-gamma'];
  for (let i = 0; i < 3; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      x: 31.5,
      y: 22.5 + i * 0.4,
      rest: 88,
      food: 90,
      joy: 82,
      social: 85,
      hp: p.maxHp,
      bleeding: 0,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      drafted: false,
      carrying: null,
    });
    p.roles = {
      doctor: false,
      builder: true,
      hauler: false,
      researcher: false,
      grower: true,
      cook: true,
      miner: false,
    };
    p.priorities = {
      doctor: 0,
      builder: 2,
      hauler: 0,
      researcher: 0,
      grower: 2,
      cook: 2,
      miner: 0,
    };
    p.skills.construction = 6 + i;
    p.skills.growing = 7;
    p.skills.cooking = 6;
    delete p.aim;
  }

  // Apply real CK3 stress to pawn 0 (high level-1 stress 185/400, calm without mental break)
  applyPawnStress(s, s.pawns[0], 185, 'Extended frontier shifts');
  s.pawns[0].mentalBreakUntil = 0;

  // Active bond (pawn 0 <-> pawn 1) & rivalry (pawn 1 <-> pawn 2)
  s.relationships = {
    [ids[0]]: {
      [ids[1]]: { opinion: 65, status: 'friend', lastInteractAt: 100, sharedEvents: 4 },
    },
    [ids[1]]: {
      [ids[0]]: { opinion: 62, status: 'friend', lastInteractAt: 100, sharedEvents: 4 },
      [ids[2]]: { opinion: -45, status: 'rival', lastInteractAt: 120, sharedEvents: 3 },
    },
    [ids[2]]: {
      [ids[1]]: { opinion: -42, status: 'rival', lastInteractAt: 120, sharedEvents: 3 },
    },
  };

  // Pending Storylet
  const sd = getStoryletDirectorState(s);
  sd.activeStorylet = {
    id: 'st-w9-1',
    templateId: 'winter_fuel_dispute',
    category: 'shortage',
    seasonKey: 'Y1:autumn',
    firedDay: s.day,
    firedAt: s.gameTime,
    score: 72,
    title: 'Hearth Timber Dispute',
    summary: 'Fuel reserves spark a quiet council debate.',
    groundingFact: 'Autumn chill approaching',
    actorId: ids[0],
    actorName: names[0],
    choices: [],
    status: 'pending',
  };

  // Active Frontier Inn guests (2 staying, 1 departed)
  (s as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17 = {
    lodgingGuests: [
      { id: 'guest-1', status: 'staying' },
      { id: 'guest-2', status: 'staying' },
      { id: 'guest-3', status: 'departed' },
    ],
    lineageRegistry: {
      heirlooms: [{ assetId: 'hl-legacy-blade-1' }],
    },
  };

  // Active Faction Commission
  generateFactionCommission(s, s.factions?.[0]?.id);

  // Forged Masterwork Heirloom in itemLineage
  registerCraftedItem(s, {
    category: 'weapon',
    itemType: 'rifle',
    name: 'Hearthkeeper Rifle',
    crafter: s.pawns[0],
    quality: 'masterwork',
    day: s.day,
  });

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

function flush() {
  return new Promise(resolve => setTimeout(resolve, 15));
}

async function waitUntilSettled(s: GameState, maxSteps = 30) {
  for (let i = 0; i < maxSteps && phoneLink(s)?.pending; i++) {
    await flush();
  }
}

export async function runWave9LlmCivDirectorTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error('Wave9LlmCivDirector · ' + msg);
    assertions++;
  };

  const origFetch = globalThis.fetch;
  const origRandom = Math.random;
  let rng = 90917;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  const secretGemini = 'AIzaSyWave9SuperSecretKey1234567890';
  const secretOpenAI = 'sk-Wave9OpenAISecretKey9876543210abcd';
  const secretAnthropic = 'sk-ant-api03-Wave9AnthropicSecret9876543';

  try {
    forgetStickyPhoneProfile();

    // -----------------------------------------------------------------------
    // 1. Rich Civilizational Context Snapshot (adviserContext & buildColonyBrief)
    //    Bounded token budget, read-only purity, zero PII/names/IDs/keys
    // -----------------------------------------------------------------------
    {
      const s = makeRichCivColony(29101);
      const saveBefore = exportCurrentProgress(s);

      const ctx = adviserContext(s);
      const colBrief = buildColonyBrief(s);
      const baseBrief = briefFor(s);

      // Verify zero state mutation
      check(exportCurrentProgress(s) === saveBefore, 'adviserContext & buildColonyBrief are strictly read-only');

      // Districts & Venues telemetry
      check(
        ctx.districts.productionStations.forge === 1 &&
          ctx.districts.productionStations.mill === 1 &&
          ctx.districts.productionStations.loom === 1 &&
          ctx.districts.productionStations.sewing_table === 1 &&
          ctx.districts.productionStations.herb_bench === 1,
        'adviserContext captures all 5 production station counts (forge, mill, loom, sewing_table, herb_bench)',
      );
      check(
        ctx.districts.socialVenues.tavern_bar === 1 &&
          ctx.districts.socialVenues.hearth_cafe === 1 &&
          ctx.districts.socialVenues.game_hall === 1,
        'adviserContext captures social venues (tavern_bar, hearth_cafe, game_hall)',
      );
      check(
        ctx.districts.thermal.rooms >= 2 &&
          ctx.districts.thermal.coldCellars >= 1 &&
          ctx.districts.thermal.heatedBeds === 2 &&
          ctx.districts.thermal.totalBeds === 3,
        'adviserContext captures enclosed rooms, Cold Cellar count, and heated beds',
      );

      // Psychology & Society telemetry
      check(
        ctx.society.topStressed.stress >= 100 &&
          ctx.society.topStressed.maxStress === 400 &&
          ctx.society.topStressed.level >= 1 &&
          ctx.society.topStressed.dominantAxis !== 'balanced' &&
          ctx.society.topStressed.stressedCount >= 1,
        'adviserContext captures top stressed colonist (stress/400, dominant CK3 axis)',
      );
      check(
        ctx.society.bonds === 1 &&
          ctx.society.rivalries === 1 &&
          ctx.society.pendingStorylets === 1 &&
          ctx.society.innGuests === 2 &&
          ctx.society.factionCommissions >= 1,
        'adviserContext captures active bonds, rivalries, pending storylets, Frontier Inn guests, and Faction Commissions',
      );

      // Auto-Supply Quotas & Heirlooms telemetry
      check(
        ctx.economy.quotas.map(q => q.id).join(',') === 'tools,flour,dressing,weapons' &&
          ctx.economy.quotas.every(q => q.target >= 1 && Number.isSafeInteger(q.stock)),
        'adviserContext captures DF/Clanfolk Do-Until-X quotas (tools, flour, dressing, weapons)',
      );
      check(
        ctx.economy.forgedHeirlooms >= 2 &&
          ctx.economy.foodBalance.meals === 18 &&
          ctx.economy.foodBalance.rawFood === 22 &&
          ctx.economy.foodBalance.cookableMeals === 11 &&
          ctx.economy.foodBalance.mealsPerCrew === 6,
        'adviserContext captures forged heirloom count and raw food vs meal balance',
      );

      // Bounded token budget & ZERO PII / colonist names / IDs
      const briefJson = JSON.stringify(colBrief);
      check(briefJson.length <= 1600, `buildColonyBrief stays within compact bounded token budget (${briefJson.length} chars)`);
      for (const p of s.pawns) {
        check(!briefJson.includes(p.name) && !briefJson.includes(p.id), `buildColonyBrief leaks zero colonist name/ID (${p.id})`);
      }
      // Backward compatibility of base briefFor(s)
      check(Object.keys(baseBrief).sort().join(',') === 'crew,day,meals,options,raw,steel,wood',
        'briefFor(s) preserves exact 7-key legacy schema');
    }

    // -----------------------------------------------------------------------
    // 2. Expanded Safe Action Schema: Parsing, Cheat Rejection & Crew Isolation
    // -----------------------------------------------------------------------
    {
      const s = makeRichCivColony(29102);
      const brief = briefFor(s);
      const crewOpts = crewFor(s, brief);
      const ctx = adviserContext(s);
      const buildIdx = brief.options.findIndex(o => o.job === 'build');
      check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'colony exposes build with multiple crew candidates');

      // 2a. Valid rich Leader civilizational directives + tactical Crew voice
      let observedLeaderPrompt = '';
      let observedCrewPrompt = '';
      let observedLeaderInstr = '';
      let observedCrewInstr = '';
      const validVote = await requestCouncilAdvice(
        {
          provider: 'gemini',
          leaderModel: 'gemini-2.5-pro',
          crewModel: 'gemini-2.5-flash-lite',
          civContext: ctx,
          secretToBlock: secretGemini,
        },
        brief,
        crewOpts,
        async req => {
          if (req.role === 'leader') {
            observedLeaderPrompt = req.prompt;
            observedLeaderInstr = req.instructions;
            return JSON.stringify({
              choice: buildIdx,
              reason: 'Finish the forge blueprint to expand production hall output.',
              district_focus: 'production_hall',
              quota_priority: { id: 'tools', action: 'boost' },
              crew_morale_plan: { venue: 'tavern', minStress: 70 },
              strategic_note: 'Prioritize smithy tools while rotating stressed workers through the Frontier Tavern.',
            });
          }
          observedCrewPrompt = req.prompt;
          observedCrewInstr = req.instructions;
          return JSON.stringify({
            choice: 1,
            reason: 'Ready on the hammer; high skill and fresh rest for this build shift.',
          });
        },
      );

      check(
        validVote.choice === buildIdx &&
          validVote.worker === 1 &&
          validVote.directives?.district_focus === 'production_hall' &&
          validVote.directives?.quota_priority?.id === 'tools' &&
          validVote.directives?.quota_priority?.action === 'boost' &&
          validVote.directives?.crew_morale_plan?.venue === 'tavern' &&
          validVote.directives?.crew_morale_plan?.minStress === 70 &&
          Boolean(validVote.directives?.strategic_note?.includes('Frontier Tavern')),
        'Leader emits validated civilizational directives while Crew emits tactical shift pick',
      );
      check(
        JSON.parse(observedLeaderPrompt).civ?.districts?.productionStations?.forge === 1 &&
          !JSON.parse(observedCrewPrompt).civ &&
          observedLeaderInstr.includes('district_focus') &&
          observedCrewInstr.includes('never emit colony-wide district or quota directives'),
        'Leader receives full civ telemetry while Crew is strictly scoped to tactical shift context',
      );

      // 2b. Crew model attempting to hijack strategic directives is REJECTED safely (falls back to Local AI worker)
      const rogueCrewVote = await requestCouncilAdvice(
        {
          provider: 'gemini',
          leaderModel: 'gemini-2.5-pro',
          crewModel: 'gemini-2.5-flash-lite',
          civContext: ctx,
        },
        brief,
        crewOpts,
        async req => {
          if (req.role === 'leader') {
            return JSON.stringify({ choice: buildIdx, reason: 'Expand smithy.', district_focus: 'production_hall' });
          }
          return JSON.stringify({
            choice: 0,
            reason: 'Overriding colony strategy.',
            district_focus: 'fortify',
            quota_priority: { id: 'weapons', action: 'boost' },
          });
        },
      );
      check(
        rogueCrewVote.choice === buildIdx &&
          rogueCrewVote.worker === undefined &&
          rogueCrewVote.memberFailed === true &&
          rogueCrewVote.directives?.district_focus === 'production_hall',
        'Crew model cannot emit strategic directives (rejected & safely falls back to Local AI worker)',
      );

      // 2c. Strict rejection of cheats, free items, bad enums, out-of-range targets, and key leaks
      const cheatPayloads: Array<[string, object]> = [
        ['cheat command field', { choice: buildIdx, reason: 'Spawn free steel.', command: 'give_steel_9999' }],
        ['free resources field', { choice: buildIdx, reason: 'Add supplies.', resources: { steel: 5000 } }],
        ['free building spawn', { choice: buildIdx, reason: 'Instant hall.', spawn_building: 'tavern_bar' }],
        ['invalid district_focus enum', { choice: buildIdx, reason: 'Focus.', district_focus: 'cheat_palace' }],
        ['invalid quota id', { choice: buildIdx, reason: 'Quota.', quota_priority: { id: 'silver', action: 'boost' } }],
        ['cheat quota field', { choice: buildIdx, reason: 'Quota.', quota_priority: { id: 'tools', action: 'boost', free: true } }],
        ['extreme quota target', { choice: buildIdx, reason: 'Quota.', quota_priority: { id: 'flour', action: 'tune', target: 9999 } }],
        ['zero quota target', { choice: buildIdx, reason: 'Quota.', quota_priority: { id: 'flour', action: 'tune', target: 0 } }],
        ['invalid morale venue', { choice: buildIdx, reason: 'Morale.', crew_morale_plan: { venue: 'palace' } }],
        ['out-of-range morale minStress', { choice: buildIdx, reason: 'Morale.', crew_morale_plan: { venue: 'tavern', minStress: 5 } }],
        ['key leak in strategic_note', { choice: buildIdx, reason: 'Safe.', strategic_note: `Use ${secretGemini} now` }],
        ['URL in strategic_note', { choice: buildIdx, reason: 'Safe.', strategic_note: 'Visit https://evil.test for guide' }],
      ];
      for (const [label, payload] of cheatPayloads) {
        let rejected = false;
        try {
          await requestCouncilAdvice(
            { provider: 'gemini', leaderModel: 'gemini-2.5-pro', civContext: ctx, secretToBlock: secretGemini },
            brief,
            crewOpts,
            async () => JSON.stringify(payload),
          );
        } catch {
          rejected = true;
        }
        check(rejected, `rejected unsafe/cheat leader payload: ${label}`);
      }
    }

    // -----------------------------------------------------------------------
    // 3. Real Simulation Effects of Directives (Honest Real-Cost, Emergency-Safe!)
    // -----------------------------------------------------------------------
    {
      // 3a. district_focus: 'production_hall' nudges builder toward real forge blueprint (no free buildings!)
      const sDistrict = makeRichCivColony(29103);
      const resourcesBefore = { ...sDistrict.resources };
      const structsBefore = sDistrict.tiles.flat().filter(t => t.structure).length;
      const dRes = applyCivDirectives(sDistrict, {
        district_focus: 'production_hall',
        strategic_note: 'Finish the forge blueprint before harvesting extra rice.',
      });
      check(
        dRes.ok &&
          dRes.applied.includes('district:production_hall') &&
          getCivDirectives(sDistrict)?.districtFocus === 'production_hall' &&
          civDirectiveLabel(sDistrict).includes('Production Hall'),
        'district_focus applied cleanly into transient WeakMap state',
      );
      // Verify zero free buildings or resources created
      check(
        sDistrict.tiles.flat().filter(t => t.structure).length === structsBefore &&
          sDistrict.resources.steel === resourcesBefore.steel &&
          sDistrict.resources.wood === resourcesBefore.wood,
        'district_focus spawns zero free buildings and grants zero free resources',
      );
      // Run real utility scheduler for pawn 2 (builder skill 8 vs grower skill 7, harvest slightly preferred locally without focus)
      const pBuilder = sDistrict.pawns[2];
      pBuilder.skills.growing = 7;
      pBuilder.skills.construction = 5;
      pBuilder.x = 32.5; // closer to rice than forge
      runWithClock(sDistrict.simulation!, () => chooseUtilityJob(sDistrict, pBuilder, 20, false));
      check(
        pBuilder.job.type === 'build' &&
          (getCivDirectives(sDistrict)?.districtApplied ?? 0) >= 1,
        'district_focus honestly nudged builder toward matching forge blueprint via utility scheduler',
      );

      // 3b. quota_priority: boost tools + tune flour target (honest Do-Until-X, zero free items, respects player pause!)
      const sQuota = makeRichCivColony(29104);
      const mealBefore = sQuota.resources.meal;
      const woodBefore = sQuota.resources.wood;
      const boostRes = applyCivDirectives(sQuota, {
        quota_priority: { id: 'tools', action: 'boost' },
      });
      const toolsQuota = getAutoSupplyQuotas(sQuota).find(q => q.id === 'tools')!;
      check(boostRes.ok && toolsQuota.boosted === true, 'quota_priority boost activates real DF/Clanfolk tools quota boost');

      const tuneRes = applyCivDirectives(sQuota, {
        quota_priority: { id: 'flour', action: 'tune', target: 16 },
      });
      const flourQuota = getAutoSupplyQuotas(sQuota).find(q => q.id === 'flour')!;
      check(
        tuneRes.ok &&
          flourQuota.target === 16 &&
          sQuota.resources.meal === mealBefore &&
          sQuota.resources.wood === woodBefore,
        'quota_priority tune sets real Do-Until-X target to 16 without spawning free items',
      );

      // Respect player-paused quota!
      setQuotaPaused(sQuota, 'dressing', true);
      const pausedRes = applyCivDirectives(sQuota, {
        quota_priority: { id: 'dressing', action: 'boost' },
      });
      const dressingQuota = getAutoSupplyQuotas(sQuota).find(q => q.id === 'dressing')!;
      check(
        dressingQuota.paused === true &&
          dressingQuota.boosted === false &&
          pausedRes.rejected.some(r => r.includes('paused by player')),
        'quota_priority refuses to override a player-paused quota',
      );

      // Reject quota boost when reserves drop below safe cushion
      sQuota.resources.meal = 1;
      const lowRes = applyCivDirectives(sQuota, {
        quota_priority: { id: 'weapons', action: 'boost' },
      });
      check(
        lowRes.rejected.some(r => r.toLowerCase().includes('reserves')),
        'quota_priority rejected when colony food reserves are unsafe',
      );

      // 3c. crew_morale_plan directs stressed colonist to Frontier Tavern when calm, NEVER during fire/raid!
      const sMorale = makeRichCivColony(29105);
      // Place stressed pawn 0 near tavern_bar and give joy < 80 so utility offers recreation
      const stressed = sMorale.pawns[0];
      stressed.x = 30.5;
      stressed.y = 24.5;
      stressed.joy = 50;
      const mRes = applyCivDirectives(sMorale, {
        crew_morale_plan: { venue: 'tavern', minStress: 65 },
      });
      check(
        mRes.ok && getCivDirectives(sMorale)?.moralePlan?.venue === 'tavern',
        'crew_morale_plan activates when Frontier Tavern is built and camp is safe',
      );
      runWithClock(sMorale.simulation!, () => chooseUtilityJob(sMorale, stressed, 20, false));
      check(
        stressed.job.type === 'recreation' &&
          stressed.job.label.includes('Tavern') &&
          (getCivDirectives(sMorale)?.moraleApplied ?? 0) >= 1,
        'stressed colonist honestly visits Frontier Tavern under council morale plan',
      );

      // Emergency fire MUST override crew_morale_plan immediately!
      stressed.job = { type: 'idle', label: 'Idle' };
      sMorale.tiles[24][30].fire = 1;
      markGridDirty(sMorale);
      runWithClock(sMorale.simulation!, () => chooseUtilityJob(sMorale, stressed, 20, false));
      check(stressed.job.type === 'firefight', 'fire emergency strictly overrides crew_morale_plan');

      // Active emergency rejects new directives completely
      const fireDir = applyCivDirectives(sMorale, {
        district_focus: 'tavern',
        crew_morale_plan: { venue: 'tavern' },
      });
      check(!fireDir.ok && fireDir.applied.length === 0, 'applyCivDirectives rejects directives during active fire emergency');

      // Unbuilt venue rejected cleanly
      sMorale.tiles[24][30].fire = 0;
      sMorale.tiles[25][34].structure = null; // remove game_hall
      markGridDirty(sMorale);
      const noHallRes = applyCivDirectives(sMorale, {
        crew_morale_plan: { venue: 'entertainment' },
      });
      check(
        noHallRes.rejected.some(r => r.includes('No built Entertainment Hall')),
        'crew_morale_plan rejects directing crew to an unbuilt venue',
      );

      // clearAdvice clears transient civilizational directives cleanly
      clearAdvice(sMorale);
      check(getCivDirectives(sMorale) === null, 'clearAdvice clears transient civilizational directives');
    }

    // -----------------------------------------------------------------------
    // 4. End-to-End Multi-Provider Integration (OpenAI, Gemini, Anthropic, Bridge)
    //    Sticky API Key Preservation, Unlimited Counter & Zero Key/Save Leakage
    // -----------------------------------------------------------------------
    {
      type FetchRec = { url: string; headers: Headers; body?: any };
      const calls: FetchRec[] = [];
      const queue: Array<(rec: FetchRec) => Response> = [];
      globalThis.fetch = async (url, init = {}) => {
        const rec: FetchRec = {
          url: String(url),
          headers: new Headers(init.headers),
          body: init.body ? JSON.parse(String(init.body)) : undefined,
        };
        calls.push(rec);
        const fn = queue.shift();
        if (!fn) throw new Error('Unexpected fetch: ' + rec.url);
        return fn(rec);
      };

      const providerCases: Array<{
        provider: CouncilProviderId;
        key: string;
        leader: string;
        crew: string;
        wrap: (text: string) => unknown;
      }> = [
        {
          provider: 'openai',
          key: secretOpenAI,
          leader: 'gpt-5.4-mini',
          crew: 'gpt-4o-mini',
          wrap: text => ({
            status: 'completed',
            output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text }] }],
          }),
        },
        {
          provider: 'gemini',
          key: secretGemini,
          leader: 'gemini-2.5-pro',
          crew: 'gemini-2.5-flash-lite',
          wrap: text => ({ candidates: [{ content: { parts: [{ text }] } }] }),
        },
        {
          provider: 'anthropic',
          key: secretAnthropic,
          leader: 'claude-sonnet-4-5',
          crew: 'claude-haiku-4-5',
          wrap: text => ({ content: [{ type: 'text', text }] }),
        },
        {
          provider: 'custom_bridge',
          key: '',
          leader: 'qwen2.5:14b',
          crew: 'qwen2.5:7b',
          wrap: text => ({ choices: [{ message: { content: text } }] }),
        },
      ];

      for (const tc of providerCases) {
        const s = makeRichCivColony(29200 + tc.provider.length);
        const brief = briefFor(s);
        const buildIdx = brief.options.findIndex(o => o.job === 'build');
        const noteText = `Focus production hall and rotate stressed crew to tavern (${tc.provider}).`;
        queue.push(() =>
          Response.json(
            tc.wrap(
              JSON.stringify({
                choice: buildIdx,
                reason: 'Build forge to boost steel tooling.',
                district_focus: 'production_hall',
                quota_priority: { id: 'tools', action: 'boost' },
                crew_morale_plan: { venue: 'tavern' },
                strategic_note: noteText,
              }),
            ),
          ),
        );
        queue.push(() =>
          Response.json(
            tc.wrap(
              JSON.stringify({
                choice: 0,
                reason: 'Fresh builder ready for smithy shift.',
              }),
            ),
          ),
        );

        const started = startPhoneAPI(s, {
          provider: tc.provider,
          key: tc.key,
          models: PROVIDER_PRESETS[tc.provider].leaderModels,
          crewModels: PROVIDER_PRESETS[tc.provider].crewModels,
          leader: tc.leader,
          crew: tc.crew,
          callLimit: 'unlimited',
        });
        check(started, `${tc.provider} sticky unlimited session started`);
        await waitUntilSettled(s);

        const link = phoneLink(s)!;
        check(
          link.trace?.accepted === true &&
            link.trace?.directives?.district_focus === 'production_hall' &&
            link.trace?.strategicNote === noteText &&
            getCivDirectives(s)?.districtFocus === 'production_hall' &&
            getCivDirectives(s)?.moralePlan?.venue === 'tavern',
          `${tc.provider} end-to-end council applied Leader civilizational directives and Crew shift pick`,
        );

        // Verify Leader payload carried civ telemetry across every provider
        const leaderCall = calls[calls.length - 2];
        const leaderPayloadStr =
          tc.provider === 'openai'
            ? String(leaderCall.body?.input ?? '')
            : tc.provider === 'gemini'
              ? String(leaderCall.body?.contents?.[0]?.parts?.[0]?.text ?? '')
              : tc.provider === 'anthropic'
                ? String(leaderCall.body?.messages?.[0]?.content ?? '')
                : String(leaderCall.body?.messages?.[1]?.content ?? '');
        const parsedLeaderPayload = JSON.parse(leaderPayloadStr);
        check(
          parsedLeaderPayload.civ?.districts?.productionStations?.forge === 1 &&
            parsedLeaderPayload.civ?.society?.innGuests === 2 &&
            parsedLeaderPayload.civ?.economy?.forgedHeirlooms >= 2,
          `${tc.provider} transmitted full Wave 9 civilizational telemetry to Leader`,
        );

        // Verify strategic_note & directiveSummary surfaced in getCouncilFeed (<= 12 cap, zero key leak)
        const feed = getCouncilFeed(s);
        const leaderFeed = feed.find(e => e.role === 'leader' && e.status === 'applied');
        check(
          Boolean(leaderFeed?.strategicNote === noteText) &&
            Boolean(leaderFeed?.directiveSummary?.includes('district:production_hall')),
          `${tc.provider} surfaced strategic_note and directives in getCouncilFeed()`,
        );

        // Verify zero key leak into GameState, save export, and council feed
        if (tc.key) {
          const saveJson = exportCurrentProgress(s);
          const feedJson = JSON.stringify(feed);
          check(!saveJson.includes(tc.key) && !feedJson.includes(tc.key), `${tc.provider} leaked zero API key`);
        }

        // Verify sticky key preservation across Take Over -> Autopilot resume (for keyed providers)
        if (tc.provider === 'openai') {
          const saved = loadStickyPhoneProfile();
          check(
            saved?.provider === 'openai' &&
              saved?.key === secretOpenAI &&
              saved?.callLimit === 'unlimited' &&
              saved?.autoReconnect === true,
            'OpenAI sticky unlimited profile saved on device',
          );
          endHandsFree(s);
          tickPhone(s);
          startHandsFree(s);
          s.autonomy!.nextCheck = 1e6;
          queue.push(() =>
            Response.json(
              tc.wrap(
                JSON.stringify({
                  choice: buildIdx,
                  reason: 'Resumed seamlessly after Take Over.',
                  district_focus: 'hearth_cafe',
                  strategic_note: 'Keep colony warm after resume.',
                }),
              ),
            ),
          );
          queue.push(() =>
            Response.json(tc.wrap(JSON.stringify({ choice: 1, reason: 'Rested crew ready.' }))),
          );
          check(ensureStickyPhoneAPI(s), 'OpenAI sticky key auto-resumed with Autopilot');
          await waitUntilSettled(s);
          check(
            phoneLink(s)?.key === secretOpenAI &&
              phoneLink(s)?.callLimit === 'unlimited' &&
              getCivDirectives(s)?.districtFocus === 'hearth_cafe',
            'resumed OpenAI sticky session applied new civilizational directive seamlessly',
          );
        }

        stopPhone(s);
        clearCouncilFeed(s);
      }

      // Verify COUNCIL_FEED_MAX = 12 ring buffer cap with strategic_note & zero save bloat
      {
        const sCap = makeRichCivColony(29300);
        const saveBefore = exportCurrentProgress(sCap);
        for (let i = 0; i < 16; i++) {
          const b = briefFor(sCap);
          const idx = b.options.findIndex(o => o.job === 'build');
          acceptLiveAdviceResult(sCap, b, idx, `Cycle ${i} build.`, 0, {
            provider: 'gemini',
            leaderModel: 'gemini-2.5-pro',
            directives: {
              district_focus: i % 2 === 0 ? 'production_hall' : 'tavern',
              strategic_note: `Cycle ${i} rationale without ${secretGemini}`,
            },
            secrets: [secretGemini],
          });
        }
        const feed = getCouncilFeed(sCap);
        check(feed.length === COUNCIL_FEED_MAX && feed.length === 12, 'council feed stays capped at 12 transient entries');
        check(!JSON.stringify(feed).includes(secretGemini), 'strategic_note redacts secret keys in council feed');
        check(exportCurrentProgress(sCap) === saveBefore, 'transient directives & strategic notes add 0 bytes to colony save');
        clearAdvice(sCap);
      }

      check(queue.length === 0, 'all mocked council fetch responses consumed');
    }

    // -----------------------------------------------------------------------
    // 5. Sticky API Key UX Polish & UI Contract Audit (PhoneBrain.tsx)
    // -----------------------------------------------------------------------
    {
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
      check(
        src.includes('Saved on this device · Auto-resumes with Autopilot'),
        'PhoneBrain.tsx displays clear sticky state: Saved on this device · Auto-resumes with Autopilot',
      );
      check(
        src.includes('data-testid="sticky-status-badge"') &&
          src.includes('data-testid="council-call-counter"') &&
          src.includes('/ Unlimited') &&
          src.includes('data-testid="civ-director-banner"'),
        'PhoneBrain.tsx displays sticky badge, X / Unlimited or X / N call counter, and live civ director banner',
      );
      check(
        src.includes('Leader · Strategy') && src.includes('Crew · Tactics'),
        'PhoneBrain.tsx visually distinguishes Leader (Strategy) vs Crew (Tactics) in Live Council Decisions',
      );
      const touchMatches = src.match(/\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g) ?? [];
      check(touchMatches.length >= 4, `PhoneBrain.tsx preserves >= 44px touch targets (${touchMatches.length})`);
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      const forbiddenNonEnglish =
        /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
      check(!forbiddenNonEnglish.test(stripped), 'PhoneBrain.tsx stays 100% English-only');
    }

    return {
      assertions,
      detail:
        'Wave 9 Deep Civilization LLM Leader & Crew Orchestrator: rich Wave 7-8 read-only telemetry, safe district/quota/morale/note directives, strict cheat & Crew-override rejection, multi-provider sticky unlimited integration, zero key/save leaks',
    };
  } finally {
    forgetStickyPhoneProfile();
    globalThis.fetch = origFetch;
    Math.random = origRandom;
  }
}
