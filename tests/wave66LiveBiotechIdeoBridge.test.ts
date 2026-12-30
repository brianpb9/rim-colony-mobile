import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_BIOTECH_XENO_MAX_SAVE_BYTES,
  LIVE_BIOTECH_XENO_START_DAY,
  LIVE_IDEOLOGY_PRECEPTS_MAX_SAVE_BYTES,
  LIVE_IDEOLOGY_PRECEPTS_START_DAY,
  advanceLiveRelicInvestigation,
  assembleLiveXenogerm,
  assignLiveMechanitor,
  assignLiveMoralGuide,
  atomizeLiveWastepacks,
  compactLivingExpansionMetadata,
  configureLiveColonyCreed,
  craftLiveMechSubcore,
  enshrineLiveSacredRelic,
  extractLiveColonistGene,
  gestateLiveCombatMech,
  getLiveAiMindStream,
  getLiveBiotechXenoSnapshot,
  getLiveIdeologyPreceptsSnapshot,
  implantLiveXenogerm,
  inheritLiveDynastyChildGenes,
  installLiveBandNode,
  performLiveIdeologyRitual,
  performLiveMoralConversion,
  purchaseLiveGenepack,
  recordLiveIdeologyEvent,
  recoverLiveSacredRelic,
  reformLiveColonyCreed,
  registerLiveBiotechColonist,
  registerLiveIdeologyColonist,
  stepLiveBiotechXenoDaily,
  stepLiveIdeologyPreceptsDaily,
  stepLiveRuntimeBridge,
  type LivingExpansionStorage,
} from '../src/game/liveRuntimeBridge';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  generateStartingCrew,
} from '../src/game/mapGen';
import {
  deleteSaveSlot,
  deserializeGameState,
  loadSaveSlot,
  saveGame,
  serializeGameState,
} from '../src/game/storage';
import {
  ATOMIZER_POWER_W,
  BANDWIDTH_PER_BAND_NODE,
  COMBAT_MECH_CATALOG,
  GENE_EXTRACTOR_POWER_W,
  GENES_REGROWING_DAYS,
  MECHANITOR_BASE_BANDWIDTH,
  XENOGERM_COMA_DAYS,
  computeMetabolicHungerRate,
  createBiotechXenogeneticsState,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  FLESH_PURITY_BIONIC_MOOD_PENALTY,
  FLESH_PURITY_NATURAL_MOOD_BONUS,
  IDEOLOGY_MEME_IDS,
  MORAL_CONVERSION_COOLDOWN_DAYS,
  PRECEPT_IDS,
  RAIDER_PEACEFUL_MOOD_PENALTY,
  REFORM_DEVELOPMENT_POINT_COST,
  RELIC_PILGRIMAGE_GOODWILL_BONUS,
  RELIC_RITUAL_QUALITY_BONUS_PCT,
  RITUAL_CATALOG,
  RITUAL_COOLDOWN_DAYS,
  SACRED_RELIC_IDS,
  TREE_CONNECTION_MASS_CUT_PENALTY,
  createIdeologyPreceptsState,
  serializeIdeologyPreceptsForSave,
} from '../src/game/systems/rimworldIdeologyPrecepts';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave66LiveBiotechIdeoBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:very_fast_runner|super_immune|great_shooting|psychic_hypersensitive|fire_spew|cold_super_tolerance|heat_super_tolerance|slow_study|genepack_common|genepack_rare|basic_subcore|standard_subcore|high_subcore|flesh_purity|tree_connection|high_life|void_worship|bionics_stance|raiding_stance|research_speed|mining_yield|tree_cutting|darkness_comfort|charity_stance|slavery_stance|feast_expectation|combat_fervor|anomaly_study|execution_stance|justified_only|slightly_impressive|very_impressive|unbelievably_impressive|lantern_festival|duel_gladiator|conversion_ceremony|funeral_remembrance|relic_veneration|solar_chalice|archon_codex|hearthstone_crown|location_revealed|completed_quest|ancient_vault|raid_intel|monolith_archive|creed_dissent|creed_frontier_charter)\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
  };
}

function getLe(s: GameState): LivingExpansionStorage | undefined {
  return (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
        t.filth = 0;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  quality?: 'normal' | 'masterwork'
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp, ...(quality ? { quality } : {}) };
}

function makeBiotechIdeoColony(
  seed: number,
  day = 1,
  opts?: {
    crewCount?: number;
    powerKind?: 'none' | 'solar' | 'wood_gen' | 'geothermal';
    coolerCount?: number;
    withAltarHall?: boolean;
    withXenoLab?: boolean;
    withBrewery?: boolean;
    armedSquad?: boolean;
  }
): { state: GameState; cx: number; cy: number; longIds: string[] } {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave66Test-${seed}`,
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
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.defense = undefined;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 12 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  const targetCount = opts?.crewCount ?? 6;
  while (s.pawns.length < targetCount) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `col_17000000000${idx}_w66unit0${idx}`,
      name: `Pioneer ${idx}`,
      thoughts: [],
      memories: [],
    });
  }

  // Assign authentic 28-char uid('col') style IDs to verify zero ID truncation!
  const longIds: string[] = [];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    const fullId = `col_1700000000${String(10 + i)}_w66col${String(i + 1).padStart(2, '0')}`;
    p.id = fullId;
    longIds.push(fullId);
    p.dead = false;
    p.downed = false;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.mood = 74;
    p.targetMood = 74;
    p.food = 86;
    p.rest = 86;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 29;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
    p.thoughts = [];
    p.hasBionic = false;
    p.origin = {
      version: 1,
      profession: 'Frontier Steward',
      ambition: 'Unite the colony',
      limitation: 'None',
      reason: 'Colony charter',
      socialSkill: 12,
    };
    p.skills.intellectual = 12;
    p.skills.construction = 12;
    if (opts?.armedSquad) {
      p.skills.shooting = 14;
      p.skills.melee = 12;
      p.weapon = 'rifle';
      p.hasArmor = true;
      p.helmet = { id: `hlm_w66_${i}`, kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
    } else {
      p.skills.shooting = 6;
      p.skills.melee = 5;
      p.weapon = 'bow';
      p.hasArmor = false;
    }
  }

  s.resources.wood = 450;
  s.resources.steel = 1400;
  s.resources.stone = 250;
  s.resources.raw_food = 120;
  s.resources.meal = 120;
  s.resources.medicine = 24;
  s.resources.silver = 3000;
  s.resources.component = 40;
  s.resources.chemfuel = 60;

  // Power infrastructure (explicitly controlled for real wattage checks!)
  if (opts?.powerKind === 'solar') {
    placeBuilt(s, cx - 10, cy - 10, 'solar_panel');
  } else if (opts?.powerKind === 'wood_gen') {
    placeBuilt(s, cx - 10, cy - 10, 'wood_generator');
    s.tiles[cy - 10][cx - 10].structure!.fuel = 25;
  } else if (opts?.powerKind === 'geothermal') {
    placeBuilt(s, cx - 10, cy - 10, 'geothermal_generator');
  }

  const coolers = opts?.coolerCount ?? 0;
  for (let i = 0; i < coolers; i++) {
    placeBuilt(s, cx - 8 + i, cy - 10, 'cooler');
  }

  if (opts?.withAltarHall) {
    buildBoxRoom(s, cx - 5, cy - 5, 8, 8, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx - 1, cy - 2, 'dream_dome', 'masterwork');
    placeBuilt(s, cx - 3, cy - 2, 'table', 'masterwork');
    placeBuilt(s, cx + 1, cy - 2, 'lamp');
    s.sculptures = [
      {
        id: 'sc_w66_1',
        title: 'Sanctuary Spire',
        artist: s.pawns[0].name,
        quality: 'masterwork',
        beauty: 85,
        silverValue: 450,
        createdDay: Math.max(1, day - 1),
      },
    ];
    for (let i = 0; i < s.pawns.length; i++) {
      s.pawns[i].x = cx - 3 + (i % 4);
      s.pawns[i].y = cy - 1 + Math.floor(i / 4);
    }
  }

  if (opts?.withXenoLab) {
    placeBuilt(s, cx + 6, cy - 6, 'xeno_lab');
    placeBuilt(s, cx + 7, cy - 6, 'multi_analyzer');
  }

  if (opts?.withBrewery) {
    placeBuilt(s, cx + 6, cy - 4, 'brewery');
  }

  markGridDirty(s);
  return { state: s, cx, cy, longIds };
}

export async function runWave66LiveBiotechIdeoBridgeTests(): Promise<Wave66LiveBiotechIdeoBridgeReport> {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  let maxBiotechBytes = 0;
  let maxIdeoBytes = 0;
  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 Zero-Touch Isolation & Suite 61 Care Silence
    // =========================================================================
    {
      const { state: s, longIds } = makeBiotechIdeoColony(66001, 1, {
        powerKind: 'geothermal',
        withAltarHall: true,
        armedSquad: true,
      });

      for (let d = 1; d <= 9; d++) {
        s.day = d;
        s.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }

      check(getLe(s)?.biotechXeno === undefined, 'Day 1-9 MUST NOT lazily initialize livingExpansion.biotechXeno');
      check(getLe(s)?.ideologyPrecepts === undefined, 'Day 1-9 MUST NOT lazily initialize livingExpansion.ideologyPrecepts');

      const snapBeforeD9 = JSON.stringify(s);
      const bSnapD9 = getLiveBiotechXenoSnapshot(s);
      const iSnapD9 = getLiveIdeologyPreceptsSnapshot(s);
      check(!bSnapD9.initialized && !bSnapD9.unlocked && bSnapD9.unlockDay === LIVE_BIOTECH_XENO_START_DAY && bSnapD9.saveBytes === 0, 'Day 9 biotech snapshot must report locked/uninitialized with 0 bytes');
      check(!iSnapD9.initialized && !iSnapD9.unlocked && iSnapD9.unlockDay === LIVE_IDEOLOGY_PRECEPTS_START_DAY && iSnapD9.saveBytes === 0, 'Day 9 ideology snapshot must report locked/uninitialized with 0 bytes');
      check(JSON.stringify(s) === snapBeforeD9, 'Day 9 read-only snapshots must perform ZERO state mutation');

      // Every live Biotech & Ideology mutation API must reject on Day 9 with 0 mutations
      const r1 = registerLiveBiotechColonist(s, { colonistId: longIds[0], endogenes: ['robust'] });
      const r2 = extractLiveColonistGene(s, { colonistId: longIds[0] });
      const r3 = assembleLiveXenogerm(s, { name: 'EarlyXeno', genepackIds: ['gp-1'] });
      const r4 = implantLiveXenogerm(s, { colonistId: longIds[0], xenogermId: 'xg-1' });
      const r5 = assignLiveMechanitor(s, { colonistId: longIds[0] });
      const r6 = gestateLiveCombatMech(s, { mechanitorId: longIds[0], mechType: 'militor' });
      const r7 = atomizeLiveWastepacks(s, { count: 1 });
      const r8 = configureLiveColonyCreed(s, { creedName: 'Early Creed', memes: ['flesh_purity'] });
      const r9 = reformLiveColonyCreed(s, { creedName: 'Reform Early', memes: ['tunneler'] });
      const r10 = assignLiveMoralGuide(s, longIds[0]);
      const r11 = performLiveMoralConversion(s, { targetColonistId: longIds[1] });
      const r12 = performLiveIdeologyRitual(s, { ritualId: 'lantern_festival' });
      const r13 = advanceLiveRelicInvestigation(s, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'q1' });
      const r14 = recoverLiveSacredRelic(s, { relicId: 'solar_chalice' });
      const r15 = enshrineLiveSacredRelic(s, 'solar_chalice');

      check(
        [r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, r11, r12, r13, r14, r15].every(
          (r) => !r.ok && r.reason === 'locked_early_days'
        ),
        'All 15 Day 10+ live Biotech & Ideology APIs must reject with locked_early_days on Day 9'
      );
      check(getLe(s)?.biotechXeno === undefined && getLe(s)?.ideologyPrecepts === undefined, 'Rejected Day 9 API calls must leave livingExpansion untouched');
      check(stepLiveBiotechXenoDaily(s) === null && stepLiveIdeologyPreceptsDaily(s) === null, 'Daily steppers must return null on Day 9');

      // Suite 61 active care silence on Day 10
      s.day = 10;
      s.gameTime = 10 * SECONDS_PER_DAY;
      (s as unknown as { care?: { active?: unknown } }).care = { active: { kind: 'doctor' } };
      check(stepLiveBiotechXenoDaily(s) === null, 'stepLiveBiotechXenoDaily must stay silent while Suite 61 s.care.active is set');
      check(stepLiveIdeologyPreceptsDaily(s) === null, 'stepLiveIdeologyPreceptsDaily must stay silent while Suite 61 s.care.active is set');
      (s as unknown as { care?: { active?: unknown } }).care = undefined;
    }

    // =========================================================================
    // 2. Day 10+ Live Biotech Xenogenetics: 400W Extractor, 4d Regrowth &
    //    Genuine LETHAL Double-Extraction, Xenogerm (-5 Floor + Real Costs),
    //    2d Coma, Exact -5..+5 Hunger Scaling (2.25x..0.50x) & Mendelian Inheritance
    // =========================================================================
    {
      // Exact RimWorld -5..+5 piecewise hunger curve audit
      const expectedCurve: ReadonlyArray<[number, number]> = [
        [-5, 2.25], [-4, 2.0], [-3, 1.75], [-2, 1.5], [-1, 1.25],
        [0, 1.0], [1, 0.9], [2, 0.8], [3, 0.7], [4, 0.6], [5, 0.5],
      ];
      check(
        expectedCurve.every(([m, h]) => computeMetabolicHungerRate(m) === h),
        'computeMetabolicHungerRate must match exact RimWorld -5..+5 curve (2.25x..0.50x)'
      );

      // Unpowered 0W colony: 400W Gene Extractor MUST reject!
      const { state: unpow, longIds: unpowIds } = makeBiotechIdeoColony(66002, 10, { powerKind: 'none' });
      const regU = registerLiveBiotechColonist(unpow, {
        colonistId: unpowIds[0],
        xenotypeName: 'Hussar',
        endogenes: ['robust', 'great_shooting'],
      });
      check(regU.ok && regU.colonistId === unpowIds[0], 'registerLiveBiotechColonist must preserve full 28-32 char colonist ID');
      const unpowExt = extractLiveColonistGene(unpow, { colonistId: unpowIds[0], targetGeneId: 'robust' });
      check(!unpowExt.ok && unpowExt.availablePowerW < GENE_EXTRACTOR_POWER_W, '400W Gene Extractor must reject when colony grid is unpowered (0W)');
      check(!unpow.pawns[0].dead && getLiveBiotechXenoSnapshot(unpow).genepacks.length === 0, 'Rejected unpowered extraction must not harm colonist or fabricate genepack');

      // Powered colony: first extraction (4d regrowing) + genuine LETHAL double-extraction!
      const { state: bio, longIds: bioIds } = makeBiotechIdeoColony(66003, 10, {
        powerKind: 'geothermal',
        coolerCount: 2,
        withXenoLab: true,
      });
      registerLiveBiotechColonist(bio, {
        colonistId: bioIds[0],
        xenotypeName: 'Frontier Hussar',
        endogenes: ['robust', 'very_fast_runner', 'great_shooting'],
      });
      registerLiveBiotechColonist(bio, {
        colonistId: bioIds[1],
        xenotypeName: 'Metabolic Saver',
        endogenes: ['slow_study', 'sleepy', 'delicate'],
      });
      // Link a Mechanitor to bioIds[0] + gestate a Militor so we verify lethal extraction unlinks mechs too!
      const mechOnDonor = assignLiveMechanitor(bio, { colonistId: bioIds[0] });
      const milOnDonor = gestateLiveCombatMech(bio, { mechanitorId: bioIds[0], mechType: 'militor' });
      check(mechOnDonor.ok && milOnDonor.ok, 'Mechanitor & Militor setup on donor colonist must succeed');

      const ext1 = extractLiveColonistGene(bio, { colonistId: bioIds[0], targetGeneId: 'robust' });
      check(
        ext1.ok && !ext1.lethal && !ext1.colonistDied && ext1.genesRegrowingDays === GENES_REGROWING_DAYS,
        `First powered extraction must succeed with ${GENES_REGROWING_DAYS}d Genes Regrowing and non-lethal`
      );
      check(ext1.extractedGeneIds.includes('robust') && !bio.pawns[0].dead, 'First extraction must yield robust genepack and keep donor alive');
      check(
        bio.pawns[0].thoughts.some((t) => t.id === 'rw_biotech_regrowing'),
        'First extraction must attach live rw_biotech_regrowing thought onto colonist'
      );

      // Extract a second genepack from bioIds[1] (non-lethal, different colonist)
      const extSlow = extractLiveColonistGene(bio, { colonistId: bioIds[1], targetGeneId: 'slow_study' });
      check(extSlow.ok && !extSlow.lethal, 'First extraction from second colonist must succeed cleanly');

      // Buy extra genepacks with real silver (zero freebies) to test -5 floor & +5 assembly
      const silverBeforeGp = bio.resources.silver;
      const buyFast = purchaseLiveGenepack(bio, { geneIds: ['very_fast_runner'] });
      const buyShoot = purchaseLiveGenepack(bio, { geneIds: ['great_shooting'] });
      const buySleepDel = purchaseLiveGenepack(bio, { geneIds: ['sleepy', 'delicate'] });
      check(buyFast.ok && buyShoot.ok && buySleepDel.ok && bio.resources.silver < silverBeforeGp, 'Paid genepack purchases must deduct real silver');

      // GENUINE LETHAL DOUBLE-EXTRACTION on bioIds[0] while genesRegrowingDays === 4 > 0!
      const extLethal = extractLiveColonistGene(bio, { colonistId: bioIds[0], targetGeneId: 'great_shooting' });
      check(
        extLethal.ok && extLethal.lethal && extLethal.colonistDied,
        'Second extraction while Genes Regrowing > 0 MUST be genuinely LETHAL'
      );
      check(
        bio.pawns[0].dead === true && bio.pawns[0].hp === 0,
        'Lethal double-extraction must genuinely kill the live colonist pawn (dead=true, hp=0)'
      );
      check(
        extLethal.unlinkedMechIds.length === 1 &&
          getLiveBiotechXenoSnapshot(bio).mechs[0]?.status === 'unlinked',
        'Lethal extraction of a Mechanitor must unlink their active combat mechanoids'
      );
      check(
        getLiveBiotechXenoSnapshot(bio).counts.totalExtractionFatalities === 1,
        'Biotech telemetry must record totalExtractionFatalities === 1'
      );

      // Xenogerm Assembly: reject -7 metabolism (< -5 floor) with ZERO steel/component loss!
      const steelPreBadXg = bio.resources.steel;
      const compPreBadXg = bio.resources.component ?? 0;
      const badXg = assembleLiveXenogerm(bio, {
        name: 'Impossible Apex',
        genepackIds: [ext1.genepack!.id, buyFast.genepack!.id, buyShoot.genepack!.id],
      });
      check(!badXg.ok && badXg.rawMetabolism === -7, 'Xenogerm below -5 metabolic floor (-7) must be strictly rejected');
      check(
        bio.resources.steel === steelPreBadXg && (bio.resources.component ?? 0) === compPreBadXg,
        'Rejected xenogerm assembly must perform atomic rollback (0 Steel/Components lost)'
      );

      // Valid -5 Xenogerm (robust -2 + very_fast_runner -3 = -5 => 2.25x hunger!)
      const xgMinus5 = assembleLiveXenogerm(bio, {
        name: 'Vanguard Striker',
        genepackIds: [ext1.genepack!.id, buyFast.genepack!.id],
      });
      check(
        xgMinus5.ok &&
          xgMinus5.effectiveMetabolism === -5 &&
          xgMinus5.hungerRateMultiplier === 2.25 &&
          xgMinus5.steelDeducted > 0 &&
          xgMinus5.componentsDeducted > 0,
        'Valid -5 xenogerm must assemble with exact 2.25x hunger rate and real Steel/Component costs'
      );
      check(
        bio.resources.steel === steelPreBadXg - xgMinus5.steelDeducted &&
          (bio.resources.component ?? 0) === compPreBadXg - xgMinus5.componentsDeducted,
        'Xenogerm assembly must deduct exact real Steel & Components from s.resources'
      );

      // Valid +5 Xenogerm (slow_study +2 + sleepy +2 + delicate +1 = +5 => 0.50x hunger!)
      const xgPlus5 = assembleLiveXenogerm(bio, {
        name: 'Ascetic Monastic',
        genepackIds: [extSlow.genepack!.id, buySleepDel.genepack!.id],
      });
      check(
        xgPlus5.ok && xgPlus5.effectiveMetabolism === 5 && xgPlus5.hungerRateMultiplier === 0.5,
        'Valid +5 xenogerm must assemble with exact 0.50x hunger rate'
      );

      // Implantation: real Medicine deduction + 2-day Xenogerm Implantation Coma!
      const medBefore = bio.resources.medicine;
      const impMinus5 = implantLiveXenogerm(bio, {
        colonistId: bioIds[2],
        xenogermId: xgMinus5.xenogerm!.id,
      });
      const impPlus5 = implantLiveXenogerm(bio, {
        colonistId: bioIds[3],
        xenogermId: xgPlus5.xenogerm!.id,
      });
      check(
        impMinus5.ok && impMinus5.implantationComaDays === XENOGERM_COMA_DAYS && impMinus5.medicineDeducted === 1,
        'Implanting -5 xenogerm must deduct 1 medicine and start 2-day Implantation Coma'
      );
      check(impPlus5.ok && bio.resources.medicine === medBefore - 2, 'Implanting 2 xenogerms must deduct 2 real medicine');
      check(
        bio.pawns[2].downed === true && bio.pawns[2].thoughts.some((t) => t.id === 'rw_biotech_coma'),
        'Implantation Coma must down the live pawn and attach rw_biotech_coma thought'
      );

      // Daily step 1 (Day 11): verify exact metabolic hunger scaling (-5 drains more, +5 conserves more!)
      bio.pawns[2].food = 80; // -5 metabolism (2.25x)
      bio.pawns[3].food = 80; // +5 metabolism (0.50x)
      bio.pawns[4].food = 80; // 0 baseliner (1.00x)
      bio.day = 11;
      bio.gameTime = 11 * SECONDS_PER_DAY;
      const stepD11 = stepLiveBiotechXenoDaily(bio)!;
      check(Boolean(stepD11) && stepD11.metabolicAdjustments.length >= 2, 'Daily biotech step must report exact metabolic hunger adjustments');
      check(
        bio.pawns[2].food < bio.pawns[4].food && bio.pawns[3].food > bio.pawns[4].food,
        `Metabolic scaling must make -5 pawn hungrier (${bio.pawns[2].food}) and +5 pawn fuller (${bio.pawns[3].food}) than baseliner (${bio.pawns[4].food})`
      );
      check(bio.pawns[2].downed === true, 'After 1 day of 2-day coma, pawn must still have 1 coma day remaining');

      // Daily step 2 (Day 12): Coma expires -> pawn awakens & downed clears!
      bio.day = 12;
      bio.gameTime = 12 * SECONDS_PER_DAY;
      const stepD12 = stepLiveBiotechXenoDaily(bio)!;
      check(
        stepD12.wokenFromComaIds.includes(bioIds[2]) &&
          stepD12.wokenFromComaIds.includes(bioIds[3]) &&
          !bio.pawns[2].downed &&
          !bio.pawns[2].thoughts.some((t) => t.id === 'rw_biotech_coma'),
        'After 2 days, Xenogerm Implantation Coma must end and clear pawn.downed & coma thought'
      );

      // Mendelian Child Gene Inheritance (inheritChildGenes) when dynasty children are registered!
      registerLiveBiotechColonist(bio, {
        colonistId: bioIds[4],
        xenotypeName: 'Alpine Parent A',
        endogenes: ['robust', 'super_immune'],
      });
      registerLiveBiotechColonist(bio, {
        colonistId: bioIds[5],
        xenotypeName: 'Alpine Parent B',
        endogenes: ['robust', 'darkvision'],
      });
      // Inject a real dynasty marriage & child in livingExpansion.dynastyInnov and step Day 13!
      (bio as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion.dynastyInnov = {
        v: 1,
        d: 13,
        lb: 100,
        tw: 1,
        tg: 0,
        tb: 0,
        m: [{ id: 'w1', a: bioIds[4], an: bio.pawns[4].name, b: bioIds[5], bn: bio.pawns[5].name, d: 12, h: 'House Alpine', v: 'Hall' }],
        c: [{ id: 'c1', n: 'Lina', pa: bio.pawns[4].name, pb: bio.pawns[5].name, bd: 13, st: 0, sc: 0, tr: 'Resilient' }],
        i: [],
      };
      bio.day = 13;
      bio.gameTime = 13 * SECONDS_PER_DAY;
      const stepD13 = stepLiveBiotechXenoDaily(bio)!;
      check(
        stepD13.inheritedChildIds.includes('dynasty_child_c1'),
        'Daily biotech step must automatically run Mendelian inheritChildGenes when a dynasty child is registered'
      );
      const childProfile = getLiveBiotechXenoSnapshot(bio).colonists.find((c) => c.id === 'dynasty_child_c1');
      check(
        Boolean(childProfile) && childProfile!.endogenes.includes('robust') && childProfile!.rawMetabolism >= -5,
        'Dynasty child must deterministically inherit guaranteed shared parent endogene (robust) within [-5, +5] metabolism'
      );
      const directInherit = inheritLiveDynastyChildGenes(bio, {
        childId: 'col_170000000099_w66heir01',
        childName: 'Kael',
        parentAId: bioIds[4],
        parentBId: bioIds[5],
      });
      check(
        directInherit.ok && Boolean(directInherit.inheritance?.sharedGuaranteedGenes.includes('robust')),
        'Direct inheritLiveDynastyChildGenes must return deterministic Mendelian inheritance preserving 32-char child ID'
      );
    }

    // =========================================================================
    // 3. Day 10+ Combat Mechanitor Bandwidth (6 + 3*N Band Nodes), All 4 Combat
    //    Mechs (militor/scorcher/tunneler/diabolus) & Toxic Wastepacks Freezer vs
    //    Unrefrigerated Pollution / Toxic Fallout (-3..-15 Mood) + 800W Atomizer
    // =========================================================================
    {
      const { state: mCol, cx, cy, longIds: mIds } = makeBiotechIdeoColony(66004, 10, {
        powerKind: 'geothermal',
        coolerCount: 2, // 40 frozen wastepack capacity at -8 C
      });

      const mechLink1 = assignLiveMechanitor(mCol, { colonistId: mIds[0] });
      check(
        mechLink1.ok &&
          mechLink1.mechlinkConsumed &&
          mechLink1.totalBandwidth === MECHANITOR_BASE_BANDWIDTH,
        `Assigning first Mechanitor must consume Mechlink and grant ${MECHANITOR_BASE_BANDWIDTH} base BW`
      );
      // Zero freebies: second Mechanitor without another Mechlink must reject!
      const mechLink2 = assignLiveMechanitor(mCol, { colonistId: mIds[1] });
      check(!mechLink2.ok, 'Assigning second Mechanitor with 0 Mechlinks in stockpile must fail (zero freebies)');

      // Install 2 Band Nodes => 6 + 3*2 = 12 Bandwidth, deducting real 100 Steel & 4 Components
      const stPreNode = mCol.resources.steel;
      const cpPreNode = mCol.resources.component ?? 0;
      const nodeRes = installLiveBandNode(mCol, { mechanitorId: mIds[0], count: 2 });
      check(
        nodeRes.ok &&
          nodeRes.nodesInstalled === 2 &&
          nodeRes.totalBandwidth === MECHANITOR_BASE_BANDWIDTH + 2 * BANDWIDTH_PER_BAND_NODE &&
          mCol.resources.steel === stPreNode - 100 &&
          (mCol.resources.component ?? 0) === cpPreNode - 4,
        'Installing 2 Band Nodes must expand Bandwidth to 6 + 3*2 = 12 BW and deduct real 100 Steel & 4 Components'
      );

      // Zero freebies: attempting Scorcher without Standard Subcore must reject!
      const noSubScorcher = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'scorcher' });
      check(!noSubScorcher.ok, 'Gestating Scorcher without a Standard Subcore must fail (zero freebies)');

      // Craft real Standard (x2) and High (x1) Subcores using real Steel, Components & Power
      const sc1 = craftLiveMechSubcore(mCol, { tier: 'standard' });
      const sc2 = craftLiveMechSubcore(mCol, { tier: 'standard' });
      const sc3 = craftLiveMechSubcore(mCol, { tier: 'high' });
      check(sc1.ok && sc2.ok && sc3.ok && sc1.steelDeducted > 0 && sc3.componentsDeducted > 0, 'Crafting Standard & High Subcores must deduct real Steel & Components');

      // Gestate ALL 4 Combat Mechs: militor (1 BW) + scorcher (2 BW) + tunneler (3 BW) + diabolus (4 BW) = 10/12 BW!
      const gMil = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'militor', mechName: 'Scout One' });
      const gSco = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'scorcher', mechName: 'Pyre Two' });
      const gTun = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'tunneler', mechName: 'Drill Three' });
      const gDia = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'diabolus', mechName: 'Siege Four' });
      check(
        gMil.ok && gSco.ok && gTun.ok && gDia.ok,
        'All 4 Combat Mechs (militor, scorcher, tunneler, diabolus) must gestate cleanly with real costs'
      );
      check(
        gDia.usedBandwidth === 10 &&
          gDia.totalBandwidth === 12 &&
          gDia.wastepacksStoredTotal ===
            COMBAT_MECH_CATALOG.militor.gestationWastepacks +
              COMBAT_MECH_CATALOG.scorcher.gestationWastepacks +
              COMBAT_MECH_CATALOG.tunneler.gestationWastepacks +
              COMBAT_MECH_CATALOG.diabolus.gestationWastepacks,
        'Gestating all 4 Combat Mechs must consume 10/12 BW and generate 22 Toxic Wastepacks'
      );

      // Bandwidth cap enforcement: 2 BW free -> Tunneler (3 BW) must be rejected with 0 material loss!
      const scExtra = craftLiveMechSubcore(mCol, { tier: 'standard' });
      check(scExtra.ok, 'Extra standard subcore crafted for bandwidth overflow check');
      const stPreOver = mCol.resources.steel;
      const gOver = gestateLiveCombatMech(mCol, { mechanitorId: mIds[0], mechType: 'tunneler' });
      check(!gOver.ok && mCol.resources.steel === stPreOver, 'Bandwidth overflow (10+3 > 12 BW) must reject with 0 resource deduction');

      // Freezer preservation test: 2 powered coolers (40 capacity at -8 C) preserve all 22 wastepacks with 0 rupture!
      mCol.day = 11;
      mCol.gameTime = 11 * SECONDS_PER_DAY;
      const frozenStep = stepLiveBiotechXenoDaily(mCol)!;
      check(
        frozenStep.wastepacksRuptured === 0 &&
          frozenStep.tilePollutionPct === 0 &&
          frozenStep.frozenWastepacks >= 22 &&
          frozenStep.pollutionMoodPenalty === 0,
        'Powered coolers must freeze Toxic Wastepacks with 0 ruptures and 0% tile pollution'
      );

      // Cut power (remove geothermal generator) => Atomizer 800W rejects & wastepacks rupture into Pollution + Toxic Fallout!
      mCol.tiles[cy - 10][cx - 10].structure = null;
      markGridDirty(mCol);
      const atomUnpow = atomizeLiveWastepacks(mCol, { count: 2 });
      check(!atomUnpow.ok && atomUnpow.availablePowerW < ATOMIZER_POWER_W, '800W Wastepack Atomizer must reject when colony has no power');

      let sawRupture = false;
      let sawFallout = false;
      for (let d = 12; d <= 18; d++) {
        mCol.day = d;
        mCol.gameTime = d * SECONDS_PER_DAY;
        const stp = stepLiveBiotechXenoDaily(mCol)!;
        if (stp.wastepacksRuptured > 0) sawRupture = true;
        if (stp.toxicFalloutActive) sawFallout = true;
      }
      const pollSnap = getLiveBiotechXenoSnapshot(mCol);
      check(sawRupture && pollSnap.pollution.tilePollutionPct > 0, 'Unrefrigerated wastepacks must rupture into real Tile Pollution');
      check(sawFallout && pollSnap.pollution.toxicFalloutActive, 'Heavy unrefrigerated wastepack rupture must trigger Toxic Fallout (>= 50% pollution)');
      const pollThought = mCol.pawns[0].thoughts.find((t) => t.id === 'rw_biotech_pollution');
      check(
        Boolean(pollThought) && pollThought!.moodDelta <= -10 && pollThought!.moodDelta >= -15,
        `Heavy pollution/fallout must apply live -10..-15 mood thought (got ${pollThought?.moodDelta})`
      );

      // Restore 3600W geothermal power => 800W Atomizer cleanly destroys remaining wastepacks with zero extra pollution!
      placeBuilt(mCol, cx - 10, cy - 10, 'geothermal_generator');
      markGridDirty(mCol);
      const packsBeforeAtom = getLiveBiotechXenoSnapshot(mCol).pollution.wastepacksStored;
      const pollBeforeAtom = getLiveBiotechXenoSnapshot(mCol).pollution.tilePollutionPct;
      const atomOk = atomizeLiveWastepacks(mCol, { count: packsBeforeAtom });
      check(
        atomOk.ok &&
          atomOk.atomizedCount === packsBeforeAtom &&
          atomOk.wastepacksRemaining === 0 &&
          atomOk.tilePollutionPct === pollBeforeAtom,
        'Powered 800W Atomizer must cleanly destroy stored wastepacks without raising tile pollution'
      );
      maxBiotechBytes = Math.max(maxBiotechBytes, atomOk.saveBytes);
      check(atomOk.saveBytes <= LIVE_BIOTECH_XENO_MAX_SAVE_BYTES, `Stressed biotechXeno payload must stay <= 850 B (got ${atomOk.saveBytes}B)`);
    }

    // =========================================================================
    // 4. Day 10+ Deep Ideology Precepts (8 Memes, Mutual Exclusion, 12 Precepts
    //    Live Mood Thoughts), Moral Guide 3d Cooldown & Resistance, All 5 Altar
    //    Rituals (Awful..Unforgettable + Real Costs + Atomic Rollback),
    //    All 3 Sacred Relic Hunts + Paid Guardians + Altar Enshrining (+10% / +8)
    // =========================================================================
    {
      const { state: ideo, longIds: ideoIds } = makeBiotechIdeoColony(66005, 14, {
        powerKind: 'geothermal',
        withAltarHall: true,
        withXenoLab: true,
        withBrewery: true,
        armedSquad: true,
      });
      check(IDEOLOGY_MEME_IDS.length === 8 && PRECEPT_IDS.length === 12, 'Ideology core must expose all 8 Memes and 12 Precepts');

      // Mutual exclusion (transhumanist vs flesh_purity) & max-3 meme guard
      const badConflict = configureLiveColonyCreed(ideo, {
        creedName: 'Contradiction',
        memes: ['transhumanist', 'flesh_purity'],
      });
      const badFour = configureLiveColonyCreed(ideo, {
        creedName: 'Too Many',
        memes: ['tunneler', 'raider', 'collectivist', 'high_life'],
      });
      check(!badConflict.ok, 'transhumanist + flesh_purity mutual exclusion must be rejected');
      check(!badFour.ok, 'Selecting > 3 memes must be rejected');

      // Configure Flesh Purity + Raider + Tree Connection and test live colonist mood thoughts!
      ideo.pawns[0].hasBionic = false;
      ideo.pawns[1].hasBionic = true;
      const cfg1 = configureLiveColonyCreed(ideo, {
        creedName: 'Sacred Timber Pact',
        memes: ['flesh_purity', 'raider', 'tree_connection'],
      });
      check(cfg1.ok && cfg1.memes.length === 3, 'Valid 3-meme creed (flesh_purity + raider + tree_connection) must configure cleanly');

      // Flesh Purity: natural (+5) vs bionic (-8)
      const natThought = ideo.pawns[0].thoughts.find((t) => t.id === 'rw_ideo_bionics_stance');
      const bioThought = ideo.pawns[1].thoughts.find((t) => t.id === 'rw_ideo_bionics_stance');
      check(
        natThought?.moodDelta === FLESH_PURITY_NATURAL_MOOD_BONUS,
        `Flesh Purity natural colonist must receive +5 live mood thought (got ${natThought?.moodDelta})`
      );
      check(
        bioThought?.moodDelta === FLESH_PURITY_BIONIC_MOOD_PENALTY,
        `Flesh Purity bionic colonist must receive -8 live mood thought (got ${bioThought?.moodDelta})`
      );

      // Raider peaceful > 12d => -6 restless thought; offensive raid flips it to +6!
      const raidRestless = ideo.pawns[0].thoughts.find((t) => t.id === 'rw_ideo_raiding_stance');
      check(
        raidRestless?.moodDelta === RAIDER_PEACEFUL_MOOD_PENALTY,
        `Raider colonist peaceful > 12d must receive -6 live mood thought (got ${raidRestless?.moodDelta})`
      );
      recordLiveIdeologyEvent(ideo, { type: 'offensive_raid_completed' });
      const raidEuphoria = ideo.pawns[0].thoughts.find((t) => t.id === 'rw_ideo_raiding_stance');
      check(raidEuphoria?.moodDelta === 6, 'Recording an offensive raid must flip Raider mood thought to +6');

      // Tree Connection mass tree cutting => -6 grief mood thought!
      recordLiveIdeologyEvent(ideo, { type: 'trees_cut', count: 6 });
      const treeGrief = ideo.pawns[0].thoughts.find((t) => t.id === 'rw_ideo_tree_cutting');
      check(
        treeGrief?.moodDelta === TREE_CONNECTION_MASS_CUT_PENALTY,
        `Tree Connection mass tree cutting must apply -6 live mood thought (got ${treeGrief?.moodDelta})`
      );

      // Test Tunneler + High Life + Void Worship live thoughts!
      ideo.hour = 23; // Night darkness test for Tunneler
      const cfg2 = configureLiveColonyCreed(ideo, {
        creedName: 'Deep Void Brew',
        memes: ['tunneler', 'high_life', 'void_worship'],
      });
      check(cfg2.ok, 'Configuring tunneler + high_life + void_worship must succeed');
      check(
        ideo.pawns[0].thoughts.some((t) => t.id === 'rw_ideo_mining_yield' && t.moodDelta === 4),
        'Tunneler inside enclosed stone hall must receive +4 Subterranean Sanctuary mood thought'
      );
      check(
        ideo.pawns[0].thoughts.some((t) => t.id === 'rw_ideo_feast_expectation' && t.moodDelta === 5),
        'High Life colonist with colony brewery must receive +5 tea/brew mood thought'
      );
      check(
        ideo.pawns[0].thoughts.some((t) => t.id === 'rw_ideo_anomaly_study' && t.moodDelta === 5),
        'Void Worship colonist with xeno_lab study posture must receive +5 anomaly study mood thought'
      );
      recordLiveIdeologyEvent(ideo, { type: 'anomaly_posture_changed', posture: 'suppressed' });
      check(
        ideo.pawns[0].thoughts.some((t) => t.id === 'rw_ideo_anomaly_study' && t.moodDelta === -6),
        'Suppressing void study under Void Worship must apply -6 live mood thought'
      );
      ideo.hour = 12;

      // Test Transhumanist + Collectivist (completing all 8 Memes!)
      const cfg3 = configureLiveColonyCreed(ideo, {
        creedName: 'Chrome Commune',
        memes: ['transhumanist', 'collectivist'],
      });
      check(
        cfg3.ok &&
          ideo.pawns[1].thoughts.some((t) => t.id === 'rw_ideo_bionics_stance' && t.moodDelta >= 6),
        'Transhumanist bionic colonist must receive positive bionic mood thought'
      );

      // Moral Guide + Dissenter Certainty Conversion (3-day cooldown & real resistance!)
      const regDiss = registerLiveIdeologyColonist(ideo, {
        colonistId: ideoIds[5],
        creedId: 'creed_iron_nomads',
        creedName: 'Iron Nomads',
        certaintyPct: 78,
      });
      check(regDiss.ok && !regDiss.followsColonyCreed, 'Registering outsider dissenter must track foreign creed with full 32-char ID');
      check(!assignLiveMoralGuide(ideo, ideoIds[5]).ok, 'Dissenter must not be allowed as colony Moral Guide');

      const guideRes = assignLiveMoralGuide(ideo, ideoIds[0]);
      check(guideRes.ok && guideRes.guideId === ideoIds[0], 'Appointing adherent as Moral Guide must preserve full 32-char ID');

      // High-stubbornness / low-social resistance verification on separate test colony
      const { state: resCol, longIds: resIds } = makeBiotechIdeoColony(66006, 15, { withAltarHall: true });
      configureLiveColonyCreed(resCol, { creedName: 'Steadfast Way', memes: ['collectivist'] });
      registerLiveIdeologyColonist(resCol, { colonistId: resIds[4], creedId: 'creed_raiders', creedName: 'Ash Raiders', certaintyPct: 95 });
      assignLiveMoralGuide(resCol, resIds[0]);
      let sawResistance = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        resCol.day = 15 + attempt * 4;
        const cTry = performLiveMoralConversion(resCol, {
          targetColonistId: resIds[4],
          guideSocialSkill: 1,
          targetStubbornnessPct: 95,
        });
        if (cTry.ok && cTry.resisted) {
          sawResistance = true;
          break;
        }
      }
      check(sawResistance, 'Moral Guide conversion must exhibit authentic resistance risk on stubborn high-certainty dissenters');

      // Cooldown enforcement (3 days) + eventual conversion on primary colony
      const conv1 = performLiveMoralConversion(ideo, { targetColonistId: ideoIds[5], guideSocialSkill: 18 });
      check(conv1.ok && conv1.attempted && conv1.cooldownDaysApplied === MORAL_CONVERSION_COOLDOWN_DAYS, 'First Moral Guide conversion must enforce 3-day cooldown');
      const convCd = performLiveMoralConversion(ideo, { targetColonistId: ideoIds[5], guideSocialSkill: 18 });
      check(!convCd.ok, 'Immediate repeat Moral Guide conversion must fail during 3-day cooldown');

      let converted = conv1.converted;
      for (let jump = 1; jump <= 6 && !converted; jump++) {
        ideo.day += 4;
        ideo.gameTime = ideo.day * SECONDS_PER_DAY;
        stepLiveIdeologyPreceptsDaily(ideo);
        const cNext = performLiveMoralConversion(ideo, { targetColonistId: ideoIds[5], guideSocialSkill: 19 });
        if (cNext.ok && cNext.converted) converted = true;
      }
      check(converted, 'Repeated Moral Guide sermons after 3-day cooldowns must convert the dissenter to the colony creed');

      // 3 Sacred Relic 3-Clue Hunts (solar_chalice, archon_codex, hearthstone_crown) + Paid Guardians + Enshrining!
      // Reject unverified freebie clue & premature recovery
      const badClue = advanceLiveRelicInvestigation(ideo, {
        relicId: 'solar_chalice',
        source: 'completed_quest',
        sourceRefId: 'fake_q',
        evidenceVerified: false,
      });
      check(!badClue.ok, 'Unverified relic clue must be rejected (zero freebies)');
      const earlyRec = recoverLiveSacredRelic(ideo, { relicId: 'solar_chalice' });
      check(!earlyRec.ok && !earlyRec.recovered, 'Relic recovery before 3/3 clues must be rejected');

      // Gather 3 clues for solar_chalice & verify duplicate replay rejection
      const c1 = advanceLiveRelicInvestigation(ideo, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'quest_alpha_1' });
      const cDup = advanceLiveRelicInvestigation(ideo, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'quest_alpha_1' });
      const c2 = advanceLiveRelicInvestigation(ideo, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'vault_beta_2' });
      const c3 = advanceLiveRelicInvestigation(ideo, { relicId: 'solar_chalice', source: 'raid_intel', sourceRefId: 'raid_gamma_3' });
      check(c1.ok && !cDup.ok && c2.ok && c3.ok && c3.locationRevealed, '3 verified distinct clues must reveal solar_chalice vault while blocking duplicate replay');

      // Atomic rollback on silver shortfall before marching
      const savedSilver = ideo.resources.silver;
      ideo.resources.silver = 10;
      const poorRec = recoverLiveSacredRelic(ideo, { relicId: 'solar_chalice' });
      check(!poorRec.ok && ideo.resources.silver === 10, 'Relic expedition shortfall must perform strict atomic rollback');
      ideo.resources.silver = savedSilver;

      // Unnerfed guardians repel under-strength expedition (power 20 < 50), spending expedition supplies & bruising scout!
      const silverPreRepel = ideo.resources.silver;
      const hpPreRepel = ideo.pawns[0].hp;
      const repelRec = recoverLiveSacredRelic(ideo, {
        relicId: 'solar_chalice',
        colonistIds: [ideoIds[0]],
        expeditionPower: 20,
      });
      check(
        !repelRec.ok &&
          repelRec.repelledByGuardians &&
          !repelRec.recovered &&
          ideo.resources.silver === silverPreRepel - 60 &&
          ideo.pawns[0].hp < hpPreRepel,
        'Unnerfed vault guardians must repel under-strength expedition, spending supplies and bruising scout'
      );

      // Full armed squad recovers solar_chalice cleanly & Altar enshrining grants +10% Ritual Quality & +8 Goodwill!
      const silverPreWin = ideo.resources.silver;
      const mealsPreWin = ideo.resources.meal;
      const winRec = recoverLiveSacredRelic(ideo, {
        relicId: 'solar_chalice',
        colonistIds: ideoIds.slice(0, 4),
      });
      check(
        winRec.ok &&
          winRec.recovered &&
          winRec.silverDeducted === 60 &&
          winRec.mealsDeducted === 6 &&
          ideo.resources.silver === silverPreWin - 60 &&
          ideo.resources.meal === mealsPreWin - 6,
        'Full armed expedition must recover solar_chalice and deduct 60 silver & 6 meals'
      );

      const facBefore = ideo.factions?.find((f) => f.kind === 'outlander' || f.kind === 'guild')?.goodwill ?? 0;
      const ensh1 = enshrineLiveSacredRelic(ideo, 'solar_chalice');
      const facAfter = ideo.factions?.find((f) => f.kind === 'outlander' || f.kind === 'guild')?.goodwill ?? 0;
      check(
        ensh1.ok &&
          ensh1.enshrinedCount === 1 &&
          ensh1.ritualQualityBonusPct === RELIC_RITUAL_QUALITY_BONUS_PCT &&
          ensh1.pilgrimageGoodwillDelta === RELIC_PILGRIMAGE_GOODWILL_BONUS,
        'Enshrining solar_chalice must grant +10% Ritual Quality and +8 Pilgrimage Goodwill'
      );
      if (ideo.factions?.some((f) => f.kind === 'outlander' || f.kind === 'guild')) {
        check(facAfter >= facBefore + Math.min(8, 100 - facBefore), 'Enshrining Sacred Relic must boost live friendly faction goodwill');
      }

      // Complete hunts & enshrining for the remaining 2 Sacred Relics (archon_codex & hearthstone_crown)
      for (const rid of ['archon_codex', 'hearthstone_crown'] as const) {
        advanceLiveRelicInvestigation(ideo, { relicId: rid, source: 'completed_quest', sourceRefId: `${rid}_q1` });
        advanceLiveRelicInvestigation(ideo, { relicId: rid, source: 'ancient_vault', sourceRefId: `${rid}_v2` });
        advanceLiveRelicInvestigation(ideo, { relicId: rid, source: 'monolith_archive', sourceRefId: `${rid}_m3` });
        const rec = recoverLiveSacredRelic(ideo, { relicId: rid, colonistIds: ideoIds.slice(0, 4), autoEnshrine: true });
        check(rec.ok && rec.recovered && rec.enshrined, `Sacred Relic ${rid} must complete 3-clue hunt, recovery, and Altar enshrinement`);
      }
      const allRelicsSnap = getLiveIdeologyPreceptsSnapshot(ideo);
      check(
        allRelicsSnap.enshrinedBonuses.enshrinedCount === SACRED_RELIC_IDS.length &&
          allRelicsSnap.enshrinedBonuses.ritualQualityBonusPct === 30,
        'All 3 Sacred Relics enshrined must yield +30% Ritual Quality bonus'
      );

      // All 5 Altar Rituals: shortfall atomic rollback, Awful..Unforgettable scoring, 6d cooldown & real costs!
      const mealBeforeShort = ideo.resources.meal;
      const woodBeforeShort = ideo.resources.wood;
      const silverBeforeShort = ideo.resources.silver;
      ideo.resources.wood = 5; // Insufficient wood for lantern_festival (needs 40)
      const shortRit = performLiveIdeologyRitual(ideo, { ritualId: 'lantern_festival' });
      check(
        !shortRit.ok &&
          ideo.resources.meal === mealBeforeShort &&
          ideo.resources.wood === 5 &&
          ideo.resources.silver === silverBeforeShort &&
          getLiveIdeologyPreceptsSnapshot(ideo).ritualCooldownsRemaining.lantern_festival === 0,
        'Ritual resource shortfall must perform strict atomic rollback with 0 deductions and 0 cooldown'
      );
      ideo.resources.wood = woodBeforeShort;

      // 1) Sky Lantern Festival (Grand Sanctuary => Unforgettable / Fun!)
      const ritLantern = performLiveIdeologyRitual(ideo, {
        ritualId: 'lantern_festival',
        roomTierOverride: 'unbelievably_impressive',
      });
      check(
        ritLantern.ok &&
          (ritLantern.outcomeTier === 'unforgettable' || ritLantern.outcomeTier === 'fun') &&
          ritLantern.mealsDeducted === RITUAL_CATALOG.lantern_festival.resourceCost.meals &&
          ritLantern.woodDeducted === RITUAL_CATALOG.lantern_festival.resourceCost.wood &&
          ritLantern.silverDeducted === RITUAL_CATALOG.lantern_festival.resourceCost.silver &&
          ritLantern.cooldownDaysApplied === RITUAL_COOLDOWN_DAYS,
        `Grand Sky Lantern Festival must succeed with real deductions and 6d cooldown (tier=${ritLantern.outcomeTier})`
      );
      check(
        ideo.pawns[0].thoughts.some((t) => t.id === 'rw_ideo_ritual' && t.moodDelta > 0),
        'Successful ritual must apply positive live rw_ideo_ritual mood thought onto colonists'
      );

      // Immediate repeat during 6-day cooldown must reject with atomic rollback!
      const mealPreCd = ideo.resources.meal;
      const ritLanternCd = performLiveIdeologyRitual(ideo, { ritualId: 'lantern_festival' });
      check(!ritLanternCd.ok && ideo.resources.meal === mealPreCd, 'Repeat ritual during 6-day cooldown must reject with atomic rollback');

      // 2) Gladiator Duel (poor setting => Awful / Boring!)
      const ritDuel = performLiveIdeologyRitual(ideo, {
        ritualId: 'duel_gladiator',
        participantCount: 1,
        moralGuidePresent: false,
        hasAltarOverride: false,
        hasIdeogramOverride: false,
        roomTierOverride: 'awful',
      });
      check(
        ritDuel.ok && (ritDuel.outcomeTier === 'awful' || ritDuel.outcomeTier === 'boring'),
        `Bare-room unguided Gladiator Duel must score Awful or Boring (got ${ritDuel.outcomeTier})`
      );

      // 3) Conversion Ceremony (add a fresh dissenter target)
      registerLiveIdeologyColonist(ideo, {
        colonistId: ideoIds[4],
        creedId: 'creed_void_drifters',
        creedName: 'Void Drifters',
        certaintyPct: 60,
      });
      const ritConv = performLiveIdeologyRitual(ideo, {
        ritualId: 'conversion_ceremony',
        targetDissenterId: ideoIds[4],
        roomTierOverride: 'unbelievably_impressive',
      });
      check(ritConv.ok && ritConv.conversionCertaintyDelta < 0, 'Conversion Ceremony must succeed and shift dissenter certainty');

      // 4) Funeral Remembrance
      const ritFun = performLiveIdeologyRitual(ideo, { ritualId: 'funeral_remembrance' });
      check(ritFun.ok && ritFun.silverDeducted === RITUAL_CATALOG.funeral_remembrance.resourceCost.silver, 'Funeral Remembrance must succeed with real deductions');

      // 5) Relic Veneration (requires enshrined relic — now we have 3!)
      const ritRelic = performLiveIdeologyRitual(ideo, {
        ritualId: 'relic_veneration',
        roomTierOverride: 'unbelievably_impressive',
      });
      check(
        ritRelic.ok && ritRelic.outcomeTier === 'unforgettable' && ritRelic.pilgrimageGoodwillDelta > 0,
        'Relic Veneration with 3 enshrined relics in grand sanctuary must achieve Unforgettable & boost goodwill'
      );

      // Fluid Creed Reform spending earned Development Points (>= 6 earned from 3 relics + rituals!)
      const devBeforeReform = getLiveIdeologyPreceptsSnapshot(ideo).creed.developmentPoints;
      check(devBeforeReform >= REFORM_DEVELOPMENT_POINT_COST, `Colony must have earned >= ${REFORM_DEVELOPMENT_POINT_COST} Development Points (got ${devBeforeReform})`);
      const refRes = reformLiveColonyCreed(ideo, {
        creedName: 'Ascendant Hearth',
        memes: ['transhumanist', 'tunneler', 'high_life'],
      });
      check(
        refRes.ok &&
          refRes.reformsCompleted === 1 &&
          refRes.developmentPoints === devBeforeReform - REFORM_DEVELOPMENT_POINT_COST,
        'Fluid creed reform must deduct 6 earned Development Points and update colony creed'
      );

      // Reform zero-freebies check on a fresh colony with 0 Dev Points
      const { state: zeroDev } = makeBiotechIdeoColony(66007, 12);
      configureLiveColonyCreed(zeroDev, { creedName: 'Initial Way', memes: ['collectivist'] });
      check(!reformLiveColonyCreed(zeroDev, { creedName: 'Free Reform', memes: ['raider'] }).ok, 'Creed reform with 0 Development Points must reject (zero freebies)');

      maxIdeoBytes = Math.max(maxIdeoBytes, refRes.saveBytes);
      check(refRes.saveBytes <= LIVE_IDEOLOGY_PRECEPTS_MAX_SAVE_BYTES, `Stressed ideologyPrecepts payload must stay <= 850 B (got ${refRes.saveBytes}B)`);

      // Suite 238 2-Way AI Mind Invariant (dialogues >= thoughts * 2, report + approval only!)
      // Check on an uncapped colony (below the 50-dialogue ring buffer cap) running BOTH Biotech & Ideology actions!
      const { state: bareW66, longIds: bareIds } = makeBiotechIdeoColony(66017, 14, {
        powerKind: 'geothermal',
        withAltarHall: true,
      });
      registerLiveBiotechColonist(bareW66, { colonistId: bareIds[0], xenotypeName: 'Hussar', endogenes: ['robust'] });
      extractLiveColonistGene(bareW66, { colonistId: bareIds[0], targetGeneId: 'robust' });
      assignLiveMechanitor(bareW66, { colonistId: bareIds[1] });
      gestateLiveCombatMech(bareW66, { mechanitorId: bareIds[1], mechType: 'militor' });
      configureLiveColonyCreed(bareW66, { creedName: 'Unity Pact', memes: ['collectivist'] });
      assignLiveMoralGuide(bareW66, bareIds[2]);
      performLiveIdeologyRitual(bareW66, { ritualId: 'lantern_festival' });

      const bareMind = getLiveAiMindStream(bareW66);
      check(
        bareMind.thoughts.length >= 6 && bareMind.dialogues.length >= bareMind.thoughts.length * 2,
        `Uncapped Wave 66 AI Mind stream must satisfy dialogues >= thoughts * 2 (thoughts=${bareMind.thoughts.length}, dialogues=${bareMind.dialogues.length})`
      );
      check(
        bareMind.dialogues.every((d) => d.intent === 'report' || d.intent === 'approval'),
        'Wave 66 AI Mind dialogues must use valid report & approval intents only'
      );
    }

    // =========================================================================
    // 5. Exact 30Hz === 60Hz Bit-Exact Parity, All 5 Wire Formats,
    //    Top-Level Mirror Dedup & Full 32-Char ID Lossless Save/Reload
    // =========================================================================
    {
      const { state: base, longIds: baseIds } = makeBiotechIdeoColony(66008, 10, {
        powerKind: 'geothermal',
        coolerCount: 1,
        withAltarHall: true,
        armedSquad: true,
      });
      registerLiveBiotechColonist(base, { colonistId: baseIds[0], xenotypeName: 'Hussar', endogenes: ['robust', 'super_immune'] });
      assignLiveMechanitor(base, { colonistId: baseIds[1] });
      gestateLiveCombatMech(base, { mechanitorId: baseIds[1], mechType: 'militor' });
      configureLiveColonyCreed(base, { creedName: 'Parity Charter', memes: ['tunneler', 'collectivist'] });
      assignLiveMoralGuide(base, baseIds[2]);

      const c30 = structuredClone(base);
      const c60 = structuredClone(base);

      const runHz = (st: GameState, hz: 30 | 60) => {
        const dt = 1 / hz;
        for (let d = 10; d <= 22; d++) {
          st.day = d;
          for (let tick = 0; tick < 3 * hz; tick++) {
            st.gameTime = (d - 1) * SECONDS_PER_DAY + 12 * (SECONDS_PER_DAY / 24) + tick * dt;
            stepLiveRuntimeBridge(st, dt);
          }
        }
        return {
          bio: JSON.stringify(getLe(st)?.biotechXeno),
          ideo: JSON.stringify(getLe(st)?.ideologyPrecepts),
          bSnap: JSON.stringify(getLiveBiotechXenoSnapshot(st)),
          iSnap: JSON.stringify(getLiveIdeologyPreceptsSnapshot(st)),
        };
      };

      const r30 = runHz(c30, 30);
      const r60 = runHz(c60, 60);
      check(Boolean(r30.bio) && r30.bio === r60.bio, '30Hz === 60Hz parity must match bit-for-bit on biotechXeno');
      check(Boolean(r30.ideo) && r30.ideo === r60.ideo, '30Hz === 60Hz parity must match bit-for-bit on ideologyPrecepts');
      check(r30.bSnap === r60.bSnap && r30.iSnap === r60.iSnap, '30Hz === 60Hz parity must match bit-for-bit on both Wave 66 snapshots');

      // Defensive decoding of all 5 wire formats (JSON string, { p } wrapper, full state, compact obj, malformed)
      let pureBio = createBiotechXenogeneticsState({ seed: 6691, day: 15 });
      pureBio = registerBiotechColonist(pureBio, {
        id: 'col_170000000088_w66wire01',
        name: 'Nova',
        xenotypeName: 'Imp',
        endogenes: ['fire_spew'],
        isMechanitor: true,
      }).state;
      const pureBioStr = serializeBiotechXenogeneticsForSave(pureBio);
      const pureIdeo = createIdeologyPreceptsState({
        seed: 6692,
        day: 15,
        creedName: 'Starlight Oath',
        memes: ['high_life'],
        colonists: [{ id: 'col_170000000089_w66wire02', name: 'Sera', certaintyPct: 84 }],
        moralGuideId: 'col_170000000089_w66wire02',
      });
      const pureIdeoStr = serializeIdeologyPreceptsForSave(pureIdeo);

      const strCol = makeBiotechIdeoColony(66009, 15).state;
      (strCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        biotechXeno: pureBioStr,
        ideologyPrecepts: pureIdeoStr,
      };
      check(getLiveBiotechXenoSnapshot(strCol).colonists[0]?.id === 'col_170000000088_w66wire01', 'biotechXeno must decode JSON string wire format preserving 32-char ID');
      check(getLiveIdeologyPreceptsSnapshot(strCol).moralGuideId === 'col_170000000089_w66wire02', 'ideologyPrecepts must decode JSON string wire format preserving 32-char ID');

      const wrapCol = makeBiotechIdeoColony(66010, 15).state;
      (wrapCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        biotechXeno: { v: 1, d: 15, p: JSON.parse(pureBioStr) },
        ideologyPrecepts: { v: 1, d: 15, p: JSON.parse(pureIdeoStr) },
      };
      check(getLiveBiotechXenoSnapshot(wrapCol).colonists[0]?.isMechanitor === true, 'biotechXeno must decode { p } wrapper format');
      check(getLiveIdeologyPreceptsSnapshot(wrapCol).creed.name === 'Starlight Oath', 'ideologyPrecepts must decode { p } wrapper format');

      const fullObjCol = makeBiotechIdeoColony(66011, 15).state;
      (fullObjCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        biotechXeno: pureBio,
        ideologyPrecepts: pureIdeo,
      };
      check(getLiveBiotechXenoSnapshot(fullObjCol).colonists.length === 1, 'biotechXeno must decode full state object format');
      check(getLiveIdeologyPreceptsSnapshot(fullObjCol).colonists.length === 1, 'ideologyPrecepts must decode full state object format');

      const badCol = makeBiotechIdeoColony(66012, 15).state;
      (badCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        biotechXeno: '{broken_json',
        ideologyPrecepts: 42,
      };
      check(!getLiveBiotechXenoSnapshot(badCol).initialized && !getLiveIdeologyPreceptsSnapshot(badCol).initialized, 'Malformed wire payloads must fail closed safely without throwing');

      // Heavy stressed save/reload round-trip + top-level mirror dedup + full 32-char ID preservation!
      const { state: heavy, longIds: heavyIds } = makeBiotechIdeoColony(66013, 16, {
        powerKind: 'geothermal',
        coolerCount: 2,
        withAltarHall: true,
        armedSquad: true,
      });
      registerLiveBiotechColonist(heavy, { colonistId: heavyIds[0], xenotypeName: 'Hussar', endogenes: ['robust', 'great_shooting'] });
      registerLiveBiotechColonist(heavy, { colonistId: heavyIds[1], xenotypeName: 'Impid', endogenes: ['very_fast_runner', 'fire_spew'] });
      extractLiveColonistGene(heavy, { colonistId: heavyIds[0], targetGeneId: 'robust' });
      assignLiveMechanitor(heavy, { colonistId: heavyIds[2] });
      installLiveBandNode(heavy, { mechanitorId: heavyIds[2], count: 2 });
      craftLiveMechSubcore(heavy, { tier: 'standard' });
      gestateLiveCombatMech(heavy, { mechanitorId: heavyIds[2], mechType: 'militor' });
      gestateLiveCombatMech(heavy, { mechanitorId: heavyIds[2], mechType: 'scorcher' });

      configureLiveColonyCreed(heavy, { creedName: 'Obsidian Covenant', memes: ['tunneler', 'high_life', 'void_worship'] });
      registerLiveIdeologyColonist(heavy, { colonistId: heavyIds[5], creedId: 'creed_outsiders', creedName: 'Dust Nomads', certaintyPct: 68 });
      assignLiveMoralGuide(heavy, heavyIds[3]);
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'hv_1' });
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'hv_2' });
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'raid_intel', sourceRefId: 'hv_3' });
      recoverLiveSacredRelic(heavy, { relicId: 'solar_chalice', colonistIds: heavyIds.slice(0, 4), autoEnshrine: true });
      performLiveIdeologyRitual(heavy, { ritualId: 'lantern_festival' });

      const bxBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.biotechXeno));
      const ipBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.ideologyPrecepts));
      maxBiotechBytes = Math.max(maxBiotechBytes, bxBytes);
      maxIdeoBytes = Math.max(maxIdeoBytes, ipBytes);
      check(bxBytes <= LIVE_BIOTECH_XENO_MAX_SAVE_BYTES, `Heavy biotechXeno payload must stay <= 850 B (got ${bxBytes}B)`);
      check(ipBytes <= LIVE_IDEOLOGY_PRECEPTS_MAX_SAVE_BYTES, `Heavy ideologyPrecepts payload must stay <= 850 B (got ${ipBytes}B)`);

      // Inject stray top-level mirrors to verify storage.ts deduplicates them cleanly
      (heavy as unknown as Record<string, unknown>).wave64BiotechXeno = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave66BiotechXeno = { stray: true };
      (heavy as unknown as Record<string, unknown>).biotechXeno = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave64IdeologyPrecepts = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave66IdeologyPrecepts = { stray: true };
      (heavy as unknown as Record<string, unknown>).ideologyPrecepts = { stray: true };

      const beforeB = getLiveBiotechXenoSnapshot(heavy);
      const beforeI = getLiveIdeologyPreceptsSnapshot(heavy);
      const serialized = serializeGameState(heavy);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave64BiotechXeno === undefined &&
          parsedRaw.wave66BiotechXeno === undefined &&
          parsedRaw.biotechXeno === undefined &&
          parsedRaw.wave64IdeologyPrecepts === undefined &&
          parsedRaw.wave66IdeologyPrecepts === undefined &&
          parsedRaw.ideologyPrecepts === undefined,
        'storage.ts must deduplicate all top-level Wave 64/66 biotechXeno & ideologyPrecepts mirrors'
      );

      const reloaded = deserializeGameState(serialized)!;
      check(Boolean(reloaded), 'deserializeGameState must restore heavy Wave 66 colony cleanly');
      const afterB = getLiveBiotechXenoSnapshot(reloaded);
      const afterI = getLiveIdeologyPreceptsSnapshot(reloaded);
      check(
        afterB.colonists.length === beforeB.colonists.length &&
          afterB.mechs.length === beforeB.mechs.length &&
          afterB.colonists.every((c) => c.id.length >= 24 && heavyIds.includes(c.id)) &&
          afterB.mechs.every((m) => m.mechanitorId === heavyIds[2]),
        'Lossless save/reload must preserve biotech colonists, combat mechs, and FULL 24-32 char IDs'
      );
      check(
        afterI.creed.name === 'Obsidian Covenant' &&
          afterI.moralGuideId === heavyIds[3] &&
          afterI.enshrinedBonuses.enshrinedCount === 1 &&
          afterI.colonists.some((c) => c.id === heavyIds[5] && !c.followsColonyCreed),
        'Lossless save/reload must preserve ideology creed, enshrined relics, dissenter, and FULL 24-32 char Moral Guide ID'
      );

      const slotRes = saveGame(heavy);
      const loadedSlot = slotRes.ok ? loadSaveSlot(heavy.colonyId) : null;
      check(
        slotRes.ok &&
          Boolean(loadedSlot) &&
          getLiveBiotechXenoSnapshot(loadedSlot!).mechs.length === 2 &&
          getLiveIdeologyPreceptsSnapshot(loadedSlot!).moralGuideId === heavyIds[3],
        'saveGame + loadSaveSlot must restore Wave 66 biotech & ideology state losslessly'
      );
      if (heavy.colonyId) deleteSaveSlot(heavy.colonyId);

      const snapBeforeJson = JSON.stringify(reloaded);
      getLiveBiotechXenoSnapshot(reloaded);
      getLiveIdeologyPreceptsSnapshot(reloaded);
      check(JSON.stringify(reloaded) === snapBeforeJson, 'Read-only snapshots must perform ZERO mutations on reloaded saves');
    }

    // =========================================================================
    // 6. World #1 Day-63, Exoplanet Day-63 & Day-300 Strict Budgets
    //    (le < 9.6 KB, Day-300 Save < 115 KB) & Plain-English / Zero-RNG Audits
    // =========================================================================
    {
      const { state: longCol } = makeBiotechIdeoColony(66014, 1, {
        powerKind: 'geothermal',
        withAltarHall: true,
      });
      activateAutopilot(longCol);
      for (let d = 1; d <= 63; d++) {
        longCol.day = d;
        longCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(longCol, 0.1);
        if (d === 61) {
          const le61 = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
          const ser61 = utf8Bytes(serializeGameState(longCol));
          check(le61 < 9600, `World #1 Day-61 livingExpansion must stay < 9.6 KB (got ${le61}B)`);
          check(ser61 < 115 * 1024, `World #1 Day-61 save must stay < 115 KB (got ${(ser61 / 1024).toFixed(1)}KB)`);
        }
      }
      world1Day63LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      check(world1Day63LeBytes < 9600, `World #1 Day-63 livingExpansion must stay < 9.6 KB (got ${world1Day63LeBytes}B)`);
      check(
        Boolean(getLe(longCol)?.biotechXeno) && Boolean(getLe(longCol)?.ideologyPrecepts),
        'World #1 Day-63 must persist both livingExpansion.biotechXeno and livingExpansion.ideologyPrecepts'
      );

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');
      check(Boolean(compN.biotechXeno) && Boolean(compN.ideologyPrecepts), 'compactLivingExpansionMetadata must retain biotechXeno & ideologyPrecepts');

      longCol.day = 300;
      longCol.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(longCol, 0.1);
      day300LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      const ser300 = serializeGameState(longCol);
      day300SaveKb = utf8Bytes(ser300) / 1024;
      const parsed300 = JSON.parse(ser300) as { livingExpansion?: Record<string, unknown> };
      const savedLe300Bytes = utf8Bytes(JSON.stringify(parsed300.livingExpansion ?? {}));
      check(day300LeBytes < 9600, `World #1 Day-300 live livingExpansion must stay < 9.6 KB (got ${day300LeBytes}B)`);
      check(savedLe300Bytes < 9600, `World #1 Day-300 saved livingExpansion must stay < 9.6 KB (got ${savedLe300Bytes}B)`);
      check(day300SaveKb < 115, `World #1 Day-300 full save must stay < 115 KB (got ${day300SaveKb.toFixed(1)}KB)`);
      check(Boolean(deserializeGameState(ser300)), 'Day-300 full save must deserialize losslessly');
      stopAutopilot(longCol);

      // World #2 Exoplanet Day-63 & Day-300 (< 9.6 KB)
      const exo = createExoplanetNewWorldState(
        {
          exoplanetId: 'archon_relic_world',
          seed: 66015,
          worldNumber: 2,
          originWorldNumber: 1,
          originColonyName: 'Origin Hearth',
          dynastyName: 'Starborn Vanguard',
          vesselMode: 'dual_fleet',
          heirloomFounders: [
            { id: 'f1', name: 'Elena Vance', dynastyRole: 'Founder', generation: 2, specialty: 'builder' },
            { id: 'f2', name: 'Marcus Cole', dynastyRole: 'Heir', generation: 2, specialty: 'researcher' },
            { id: 'f3', name: 'Sora Takahashi', dynastyRole: 'Pioneer', generation: 2, specialty: 'doctor' },
          ],
          carriedAndroids: [],
          carriedBooks: ['Frontier Metallurgy'],
          decodedAlienBlueprints: ['phase_lance_rifle', 'zero_point_generator'],
          legacyPrestige: 220,
        },
        { difficulty: 'classic' }
      );
      activateAutopilot(exo);
      for (let d = 1; d <= 63; d++) {
        exo.day = d;
        exo.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(exo, 0.1);
      }
      exoDay63LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exoDay63LeBytes < 9600, `World #2 Exoplanet Day-63 livingExpansion must stay < 9.6 KB (got ${exoDay63LeBytes}B)`);
      check(Boolean(getLe(exo)?.biotechXeno) && Boolean(getLe(exo)?.ideologyPrecepts), 'Exoplanet Day-63 must run Wave 66 systems cleanly');
      exo.day = 300;
      exo.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(exo, 0.1);
      const exo300LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exo300LeBytes < 9600, `World #2 Exoplanet Day-300 livingExpansion must stay < 9.6 KB (got ${exo300LeBytes}B)`);
      stopAutopilot(exo);

      // Plain-English zero raw snake_case prose audit
      const { state: proseCol, longIds: pIds } = makeBiotechIdeoColony(66016, 15, {
        powerKind: 'geothermal',
        withAltarHall: true,
        armedSquad: true,
      });
      registerLiveBiotechColonist(proseCol, { colonistId: pIds[0], xenotypeName: 'Hussar', endogenes: ['robust', 'very_fast_runner', 'fire_spew'] });
      const extP = extractLiveColonistGene(proseCol, { colonistId: pIds[0], targetGeneId: 'very_fast_runner' });
      const xgP = assembleLiveXenogerm(proseCol, { name: 'Sprint Vanguard', genepackIds: [extP.genepack!.id] });
      implantLiveXenogerm(proseCol, { colonistId: pIds[1], xenogermId: xgP.xenogerm!.id });
      assignLiveMechanitor(proseCol, { colonistId: pIds[2] });
      gestateLiveCombatMech(proseCol, { mechanitorId: pIds[2], mechType: 'militor' });
      atomizeLiveWastepacks(proseCol, { count: 1 });
      configureLiveColonyCreed(proseCol, { creedName: 'Frontier Covenant', memes: ['flesh_purity', 'tree_connection', 'high_life'] });
      assignLiveMoralGuide(proseCol, pIds[3]);
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'p_q1' });
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'p_v2' });
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'monolith_archive', sourceRefId: 'p_m3' });
      recoverLiveSacredRelic(proseCol, { relicId: 'solar_chalice', colonistIds: pIds.slice(0, 4), autoEnshrine: true });
      performLiveIdeologyRitual(proseCol, { ritualId: 'lantern_festival' });

      const bSnap = getLiveBiotechXenoSnapshot(proseCol);
      const iSnap = getLiveIdeologyPreceptsSnapshot(proseCol);
      const aiStream = getLiveAiMindStream(proseCol);
      const proseStrings: string[] = [
        bSnap.headline,
        bSnap.digest.headline,
        bSnap.digest.xenogeneticsSummary,
        bSnap.digest.mechanitorSummary,
        bSnap.digest.pollutionSummary,
        ...bSnap.digest.alerts,
        ...bSnap.digest.colonistLines,
        ...bSnap.digest.genepackLines,
        ...bSnap.digest.mechLines,
        ...bSnap.digest.recentChronicle,
        ...bSnap.colonists.flatMap((c) => [c.name, c.xenotypeName, ...c.geneLabels]),
        ...bSnap.mechs.flatMap((m) => [m.name, m.mechLabel, m.roleLabel, m.statusLabel]),
        iSnap.headline,
        iSnap.digest.headline,
        iSnap.digest.creedSummary,
        iSnap.digest.conversionSummary,
        iSnap.digest.altarRitualSummary,
        iSnap.digest.relicHuntSummary,
        ...iSnap.digest.memeLabels,
        ...iSnap.digest.preceptLines,
        ...iSnap.digest.colonistLines,
        ...iSnap.digest.relicLines,
        ...iSnap.digest.alerts,
        ...iSnap.digest.recentChronicle,
        ...iSnap.relics.flatMap((r) => [r.label, r.title, r.statusLabel]),
        ...(proseCol.campNews?.entries ?? []).flatMap((e) => [e.title, e.text]),
        ...(proseCol.alerts ?? []).flatMap((a) => [a.title, a.detail]),
        ...aiStream.thoughts.flatMap((th) => [th.situation, th.decision, th.actionTaken, th.outcome]),
        ...aiStream.dialogues.map((dl) => dl.message),
      ];
      let snakeLeaks = 0;
      for (const txt of proseStrings) {
        if (RAW_SNAKE_PROSE_RE.test(txt)) {
          snakeLeaks += 1;
          failures.push(`Raw snake_case leaked in prose: ${txt}`);
        }
      }
      check(proseStrings.length >= 45, `Prose audit must inspect >= 45 live strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 66 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      // Static Zero Non-Seeded RNG Audit
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w66Start = bridgeSrc.indexOf('Wave 66 Track 1 — Live RimWorld Biotech Xenogenetics');
      const w66End = bridgeSrc.indexOf('// Public Entry Points', w66Start);
      const w66Slice = bridgeSrc.slice(w66Start, w66End);
      const forbiddenRng = 'Math.' + 'random';
      check(w66Start > 0 && w66End > w66Start, 'liveRuntimeBridge.ts must contain Wave 66 Track 1 section');
      check(!w66Slice.includes(forbiddenRng), 'Wave 66 section in liveRuntimeBridge.ts must contain 0 non-seeded RNG mentions (even in comments)');
      const bridgeCodeOnly = bridgeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!bridgeCodeOnly.includes(`${forbiddenRng}(`), 'src/game/liveRuntimeBridge.ts must contain 0 non-seeded RNG calls');

      check(assertions >= 130, `Suite must verify >= 130 assertions (got ${assertions})`);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 66 Live Biotech Xenogenetics & Deep Ideology Precepts Bridge verified (${assertions} assertions: Day 1-9 zero-touch isolated, Suite 61 care guard, exact -5..+5 metabolic 2.25x..0.50x hunger scaling, 400W Gene Extractor + 4d Genes Regrowing + genuine LETHAL double-extraction, Xenogerm -5 floor + real Steel/Component costs + 2d Implantation Coma, Mendelian dynasty child inheritance, Mechanitor 6+3*N Band Nodes + all 4 Combat Mechs militor/scorcher/tunneler/diabolus, Wastepack freezer vs unrefrigerated rupture Tile Pollution/Toxic Fallout/-3..-15 mood + 800W Atomizer, all 8 Memes + mutual exclusion + 12 Precepts live mood thoughts, Moral Guide 3d cooldown + resistance, all 5 Altar Rituals Awful..Unforgettable + 6d cooldown + real meal/wood/silver atomic rollback, all 3 Sacred Relic 3-clue hunts + unnerfed guardians + Altar enshrining +10% quality/+8 goodwill, 2-way AI Mind dialogues, 30Hz===60Hz parity, biotechXeno=${maxBiotechBytes}B <=850B, ideologyPrecepts=${maxIdeoBytes}B <=850B, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 le=${day300LeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 non-seeded RNG, 0 raw snake_case)`
      : `Wave 66 Live Biotech/Ideology Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave66LiveBiotechIdeoBridge.test')) {
  runWave66LiveBiotechIdeoBridgeTests().then((r) => {
    if (r.passed) {
      console.log(`PASS wave66LiveBiotechIdeoBridge (${r.assertions} assertions) — ${r.summary}`);
    } else {
      console.error(`FAIL wave66LiveBiotechIdeoBridge (${r.assertions} assertions) — ${r.summary}`);
      process.exit(1);
    }
  });
}
