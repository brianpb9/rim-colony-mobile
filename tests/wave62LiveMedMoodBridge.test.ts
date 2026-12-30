import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_CRAFT_CATEGORY_COSTS,
  LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS,
  LIVE_MED_MOOD_START_DAY,
  LIVE_MED_QUAL_MAX_SAVE_BYTES,
  LIVE_MOOD_MENTAL_MAX_SAVE_BYTES,
  LIVE_TEND_MEDICINE_COST,
  compactLivingExpansionMetadata,
  craftLiveQualityItem,
  getLiveAiMindStream,
  getLiveMedMoodUiSnapshot,
  performLiveBionicSurgery,
  stepLiveMedMoodDaily,
  stepLiveRuntimeBridge,
  tendLiveColonistDisease,
  triggerLiveDiseaseOutbreak,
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
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  DISEASE_IDS,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  computeJoyToleranceMultiplier,
  deserializeMoodMentalFromSave,
  serializeMoodMentalForSave,
} from '../src/game/systems/rimworldMoodMental';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave62LiveMedMoodBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:gut_worms|muscle_parasites|bionic_heart|bionic_spine|bionic_eyes|bionic_arm|bionic_leg|archotech_neural_core|sad_wander|food_binge|hide_in_room|insulting_spree|berserk_rage|inspired_creativity|inspired_surgery|inspired_taming|go_frenzy|shoot_frenzy|inspired_trade|social_hearth|solitary_walk|dexterity_games|cerebral_chess|tavern_brew|art_gallery|cosmic_dream_dome|slightly_impressive|very_impressive|unbelievably_impressive|dining_room|rec_room|throne_room|minor_failure|catastrophic_failure|ridiculous_failure)\b/;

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

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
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

function makeColony(
  seed: number,
  day = 1,
  opts?: {
    withHospital?: boolean;
    withVenues?: boolean;
    barren?: boolean;
    crewCount?: number;
  }
): { state: GameState; cx: number; cy: number; hospitalOrigin: { x: number; y: number } } {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave62Test-${seed}`,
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
  clearArea(s, cx - 16, cy - 16, cx + 16, cy + 16);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.defense = undefined;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = 10;
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  const targetCount = opts?.crewCount ?? 5;
  while (s.pawns.length < targetCount) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w62_pawn_${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: {
        ...base.skills,
        medical: idx === 2 ? 14 : 6,
        construction: idx === 1 ? 15 : 8,
        intellectual: 10,
      },
      roles: {
        ...base.roles,
        doctor: idx === 2,
        builder: true,
      },
    });
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.mood = 72;
    p.targetMood = 72;
    p.food = 85;
    p.rest = 85;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 30;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
  }
  s.pawns[1].skills.medical = 15;
  s.pawns[1].roles.doctor = true;
  s.pawns[0].skills.construction = 16;
  s.pawns[0].skills.intellectual = 14;

  const hospitalOrigin = { x: cx - 10, y: cy - 8 };

  if (!opts?.barren) {
    // Private Bedroom
    buildBoxRoom(s, cx - 10, cy + 2, 6, 5, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx - 8, cy + 4, 'bed', 'masterwork');
    placeBuilt(s, cx - 6, cy + 4, 'lamp');

    // Dining Hall
    buildBoxRoom(s, cx - 2, cy + 2, 6, 5, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx, cy + 4, 'table', 'masterwork');
    placeBuilt(s, cx + 2, cy + 4, 'lamp');
  }

  if (opts?.withHospital !== false && !opts?.barren) {
    // Sterile Colony Hospital with Med Bed + Vitals Monitor (multi_analyzer) + Lamp
    buildBoxRoom(s, hospitalOrigin.x, hospitalOrigin.y, 7, 6, 'stone_wall', 'stone_floor');
    placeBuilt(s, hospitalOrigin.x + 2, hospitalOrigin.y + 2, 'med_bed');
    placeBuilt(s, hospitalOrigin.x + 3, hospitalOrigin.y + 2, 'multi_analyzer');
    placeBuilt(s, hospitalOrigin.x + 4, hospitalOrigin.y + 2, 'med_bed');
    placeBuilt(s, hospitalOrigin.x + 5, hospitalOrigin.y + 2, 'lamp');
  }

  if (opts?.withVenues && !opts?.barren) {
    // Recreation Hall (Frontier Tavern + Hearth Cafe + Game Hall)
    buildBoxRoom(s, cx + 2, cy - 8, 7, 6, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx + 4, cy - 6, 'tavern_bar');
    placeBuilt(s, cx + 5, cy - 6, 'hearth_cafe');
    placeBuilt(s, cx + 6, cy - 6, 'game_hall');
    placeBuilt(s, cx + 4, cy - 4, 'lamp');

    // Throne / Dream Dome Hall
    buildBoxRoom(s, cx + 6, cy + 2, 6, 5, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx + 8, cy + 4, 'dream_dome');
    placeBuilt(s, cx + 9, cy + 4, 'lamp');

    s.sculptures = [
      {
        id: 'sc_init_1',
        title: 'Starlight Vigil',
        artist: s.pawns[0].name,
        quality: 'masterwork',
        beauty: 18,
        silverValue: 620,
        createdDay: 7,
      },
    ];
  }

  s.resources.wood = 800;
  s.resources.stone = 600;
  s.resources.steel = 900;
  s.resources.component = 40;
  s.resources.medicine = 25;
  s.resources.silver = 2500;
  s.resources.meal = 120;
  s.research.unlocked.medicine_craft = true;
  markGridDirty(s);

  return { state: s, cx, cy, hospitalOrigin };
}

function getLe(s: GameState): LivingExpansionStorage | undefined {
  return (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
}

export async function runWave62LiveMedMoodBridgeTests(): Promise<Wave62LiveMedMoodBridgeReport> {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;
  let maxMedQualBytes = 0;
  let maxMoodMentalBytes = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-7 Zero-Touch Isolation & Suite 61 s.care.active Silence
    // =========================================================================
    {
      const { state: early } = makeColony(62001, 1, { withHospital: true, withVenues: true });

      for (let d = 1; d <= 7; d++) {
        early.day = d;
        early.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(early, 1 / 30);
        const direct = stepLiveMedMoodDaily(early);
        check(direct === null, `Day ${d} stepLiveMedMoodDaily must return null`);
        check(
          getLe(early)?.rimworldMedQual === undefined &&
            getLe(early)?.rimworldMoodMental === undefined,
          `Day ${d} must keep rimworldMedQual & rimworldMoodMental strictly undefined`
        );
      }

      // Pure read-only snapshot on Day 7 must never mutate state
      const beforeEarlyJson = JSON.stringify(early);
      const earlySnap = getLiveMedMoodUiSnapshot(early);
      check(
        JSON.stringify(early) === beforeEarlyJson,
        'Day 7 getLiveMedMoodUiSnapshot must perform ZERO state mutations'
      );
      check(
        !earlySnap.initialized && !earlySnap.unlocked && earlySnap.unlockDay === LIVE_MED_MOOD_START_DAY,
        'Day 7 snapshot must report initialized=false, unlocked=false, unlockDay=8'
      );
      check(earlySnap.saveBytes.total === 0, 'Day 7 Wave 62 save footprint must be strictly 0 bytes');

      // Paid wrappers must reject cleanly on Day 7 with 0 resource deductions
      const medBefore = early.resources.medicine;
      const steelBefore = early.resources.steel;
      const woodBefore = early.resources.wood;
      const compBefore = early.resources.component ?? 0;
      const silverBefore = early.resources.silver;

      const rOutbreak = triggerLiveDiseaseOutbreak(early, { colonistId: early.pawns[0].id, diseaseId: 'flu' });
      const rTend = tendLiveColonistDisease(early, early.pawns[0].id);
      const rSurg = performLiveBionicSurgery(early, early.pawns[0].id, 'bionic_heart');
      const rCraft = craftLiveQualityItem(early, { itemName: 'Frontier Rifle', itemCategory: 'weapon' });
      check(!rOutbreak.ok, 'Day 7 triggerLiveDiseaseOutbreak must reject cleanly');
      check(!rTend.ok && rTend.medicineCostPaid === 0, 'Day 7 tendLiveColonistDisease must reject cleanly');
      check(!rSurg.ok && !rSurg.installed, 'Day 7 performLiveBionicSurgery must reject cleanly');
      check(!rCraft.ok && rCraft.quality === null, 'Day 7 craftLiveQualityItem must reject cleanly');
      check(
        early.resources.medicine === medBefore &&
          early.resources.steel === steelBefore &&
          early.resources.wood === woodBefore &&
          (early.resources.component ?? 0) === compBefore &&
          early.resources.silver === silverBefore,
        'Day 7 rejected action wrappers must leave all colony resources 100% untouched'
      );
      check(
        getLe(early)?.rimworldMedQual === undefined && getLe(early)?.rimworldMoodMental === undefined,
        'Day 7 rejected action wrappers must leave livingExpansion Wave 62 keys strictly undefined'
      );

      // Suite 61 s.care.active silence guard on Day 8
      early.day = 8;
      early.gameTime = 8 * SECONDS_PER_DAY;
      (early as unknown as { care?: { active?: { kind: string } } }).care = { active: { kind: 'trader' } };
      const careRes = stepLiveMedMoodDaily(early);
      check(careRes === null, 'Suite 61 active care silence must skip stepLiveMedMoodDaily on Day 8+');
      check(
        getLe(early)?.rimworldMedQual === undefined,
        'Suite 61 silence must not initialize rimworldMedQual while care is active'
      );
    }

    // =========================================================================
    // 2. Day 8+ Disease Outbreak + Paid Hospital Tending -> Immunity Win
    //    vs Untreated Lethal Plague Casualty (ZERO Disease Nerfs!) + Chronic Cure
    // =========================================================================
    {
      // 2A. Hospitalized & Tended Plague -> Immunity Race Win!
      const { state: hosp } = makeColony(62002, 8, { withHospital: true, withVenues: true });
      const initStep = stepLiveMedMoodDaily(hosp);
      check(Boolean(initStep?.initializedNow), 'Day 8 must lazy-initialize Wave 62 medical/mood state');
      check(
        Boolean(getLe(hosp)?.rimworldMedQual) && Boolean(getLe(hosp)?.rimworldMoodMental),
        'Day 8 must persist both rimworldMedQual and rimworldMoodMental inside livingExpansion'
      );
      check(
        (initStep?.medQualSaveBytes ?? 9999) <= LIVE_MED_QUAL_MAX_SAVE_BYTES,
        `Day 8 rimworldMedQual must stay <= 900 B (got ${initStep?.medQualSaveBytes}B)`
      );
      check(
        (initStep?.moodMentalSaveBytes ?? 9999) <= LIVE_MOOD_MENTAL_MAX_SAVE_BYTES,
        `Day 8 rimworldMoodMental must stay <= 900 B (got ${initStep?.moodMentalSaveBytes}B)`
      );

      // Same-day repeat call must be O(1) idempotent no-op
      check(stepLiveMedMoodDaily(hosp) === null, 'Repeat stepLiveMedMoodDaily on same Day 8 must be idempotent no-op');

      const patient = hosp.pawns[0];
      const outRes = triggerLiveDiseaseOutbreak(hosp, { colonistId: patient.id, diseaseId: 'plague' });
      check(outRes.ok && outRes.diseaseId === 'plague' && outRes.lethal, 'Plague outbreak must trigger cleanly');
      check(outRes.diseaseLabel === 'Plague', 'Disease label must be plain-English Plague');
      check(patient.illness?.name === 'Plague', 'Plague outbreak must sync onto live pawn.illness');

      // Explicit paid tending deducts REAL medicine and boosts tend quality
      const medBeforeManualTend = hosp.resources.medicine;
      const tendRes = tendLiveColonistDisease(hosp, patient.id, { medicineTier: 'industrial' });
      check(tendRes.ok, `Paid hospital tending must succeed (${tendRes.summary})`);
      check(
        tendRes.medicineCostPaid === LIVE_TEND_MEDICINE_COST.industrial &&
          hosp.resources.medicine === medBeforeManualTend - LIVE_TEND_MEDICINE_COST.industrial,
        'Paid industrial tending must deduct exact real colony medicine'
      );
      check(
        tendRes.inHospitalBed && tendRes.hasVitalsMonitor && tendRes.cleanRoom,
        'Hospital tending must detect live Hospital Bed, Vitals Monitor, and Clean Room'
      );
      check(tendRes.tendQuality >= 0.75, `Skilled hospital tend quality must be >= 0.75 (got ${tendRes.tendQuality})`);

      // Advance days 9..13 with real medicine & Hospital Bed -> automatic tending wins immunity race!
      let cured = false;
      const medBeforeAuto = hosp.resources.medicine;
      for (let d = 9; d <= 13; d++) {
        hosp.day = d;
        hosp.gameTime = d * SECONDS_PER_DAY;
        const step = stepLiveMedMoodDaily(hosp);
        if (step && step.curedCases > 0) cured = true;
      }
      const snapAfterCure = getLiveMedMoodUiSnapshot(hosp);
      check(cured, 'Hospitalized Plague patient with real medicine must win immunity race');
      check(!patient.dead && patient.illness === null, 'Cured patient must remain alive with pawn.illness cleared');
      check(snapAfterCure.medical.stats.totalCured >= 1, 'totalCured stat must increment on immunity win');
      check(hosp.resources.medicine < medBeforeAuto, 'Automatic hospital tending must consume real colony medicine');

      // 2B. Non-lethal chronic parasite (gut_worms) cured through paid tending
      const parasitePawn = hosp.pawns[2];
      const gutOut = triggerLiveDiseaseOutbreak(hosp, { colonistId: parasitePawn.id, diseaseId: 'gut_worms' });
      check(gutOut.ok && !gutOut.lethal && gutOut.diseaseLabel === 'Gut Worms', 'Gut Worms must trigger as non-lethal chronic disease');
      let gutCured = false;
      for (let d = 14; d <= 20; d++) {
        hosp.day = d;
        hosp.gameTime = d * SECONDS_PER_DAY;
        const st = stepLiveMedMoodDaily(hosp);
        if (st && st.curedCases > 0) gutCured = true;
      }
      check(gutCured && !parasitePawn.dead, 'Tended Gut Worms must clear non-lethally through repeated tending');

      // 2C. Shortfall rejection on tending (ZERO freebies!)
      const { state: poor } = makeColony(62003, 8, { withHospital: false, barren: true });
      poor.resources.medicine = 0;
      stepLiveMedMoodDaily(poor);
      const untVictim = poor.pawns[0];
      const untOut = triggerLiveDiseaseOutbreak(poor, { colonistId: untVictim.id, diseaseId: 'plague' });
      check(untOut.ok, 'Untreated Plague test case must contract Plague');
      const poorTend = tendLiveColonistDisease(poor, untVictim.id, { medicineTier: 'herbal' });
      check(!poorTend.ok && poorTend.medicineCostPaid === 0, 'tendLiveColonistDisease with 0 medicine must fail atomically');
      check(poor.resources.medicine === 0, 'Failed tending must never fabricate or corrupt medicine count');

      // 2D. Untreated Lethal Plague -> Authentic Fatality & Grief Consequences (ZERO Disease Nerfs!)
      let fatalSeen = false;
      for (let d = 9; d <= 13; d++) {
        poor.day = d;
        poor.gameTime = d * SECONDS_PER_DAY;
        const step = stepLiveMedMoodDaily(poor);
        if (step && step.fatalCases > 0) fatalSeen = true;
      }
      const snapPoor = getLiveMedMoodUiSnapshot(poor);
      const peerHasGrief = poor.pawns
        .filter((p) => p.id !== untVictim.id && !p.dead)
        .some((p) => p.thoughts.some((t) => t.id === `rw_disease_grief_${untVictim.id}`));
      const fatalityNews = (poor.campNews?.entries ?? []).filter((e) =>
        e.plan?.startsWith('w62-med-fatality-')
      );
      check(fatalSeen, 'Untreated lethal Plague must hit severity >= 1.0 before immunity');
      check(untVictim.dead && untVictim.hp === 0, 'Lethal disease fatality must kill the untended colonist');
      check(snapPoor.medical.stats.totalFatalities >= 1, 'totalFatalities stat must increment on lethal disease death');
      check((poor.memorials ?? []).some((m) => m.id === untVictim.id), 'Lethal disease death must record a ColonyMemorial');
      check(peerHasGrief, 'Lethal disease death must inflict authentic grief thoughts on fellow colonists');
      check(fatalityNews.length >= 1, 'Lethal disease death must publish a plain-English Chronicle entry');

      // 2E. Periodic Deterministic Day 8+ Outbreaks & 7-Day Cooldown Enforcement
      const { state: periodic } = makeColony(62004, 8, { withHospital: true, withVenues: true });
      const outbreakDays: number[] = [];
      for (let d = 8; d <= 40; d++) {
        periodic.day = d;
        periodic.gameTime = d * SECONDS_PER_DAY;
        const step = stepLiveMedMoodDaily(periodic);
        if (step?.outbreakTriggered?.ok) {
          outbreakDays.push(d);
        }
      }
      let minGap = Infinity;
      for (let i = 1; i < outbreakDays.length; i++) {
        minGap = Math.min(minGap, outbreakDays[i] - outbreakDays[i - 1]);
      }
      check(outbreakDays.length >= 1, `Periodic Day 8-40 outbreaks must fire deterministically (days=${JSON.stringify(outbreakDays)})`);
      check(
        outbreakDays.length < 2 || minGap >= LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS,
        `Periodic outbreaks must respect ${LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS}-day cooldown (minGap=${minGap})`
      );
      check(DISEASE_IDS.length === 5 && BIONIC_IMPLANT_IDS.length === 6, 'Catalog must cover all 5 diseases and 6 bionic implants');
    }

    // =========================================================================
    // 3. Paid Bionic Surgery (Atomic Cost Deduction, Shortfall Rollback,
    //    Duplicate Guard, Failure Trauma & Inspired Surgery Consumption)
    // =========================================================================
    {
      const { state: surg } = makeColony(62005, 10, { withHospital: true, withVenues: true });
      stepLiveMedMoodDaily(surg);
      const target = surg.pawns[0];
      const heartCost = BIONIC_IMPLANT_CATALOG.bionic_heart.cost;

      // 3A. Atomic shortfall rollback when short on 1 resource (silver)
      surg.resources.steel = heartCost.steel + 50;
      surg.resources.component = heartCost.component + 5;
      surg.resources.medicine = heartCost.medicine + 5;
      surg.resources.silver = heartCost.silver - 1;
      const snapShortBefore = {
        steel: surg.resources.steel,
        component: surg.resources.component,
        medicine: surg.resources.medicine,
        silver: surg.resources.silver,
      };
      const shortRes = performLiveBionicSurgery(surg, target.id, 'bionic_heart');
      check(!shortRes.ok && shortRes.outcome === 'rejected_insufficient_resources', 'Shortfall surgery must reject with insufficient resources');
      check(!shortRes.installed && shortRes.costPaid.steel === 0, 'Shortfall surgery must not install implant or report paid cost');
      check(
        surg.resources.steel === snapShortBefore.steel &&
          surg.resources.component === snapShortBefore.component &&
          surg.resources.medicine === snapShortBefore.medicine &&
          surg.resources.silver === snapShortBefore.silver,
        'Shortfall surgery must atomically roll back with ZERO partial deductions across Steel/Component/Medicine/Silver'
      );

      // 3B. Grant Inspired Surgery to surgeon (pawns[1]) and verify +30% boost + consumption + exact deduction!
      const moodBefore = deserializeMoodMentalFromSave(getLe(surg)!.rimworldMoodMental);
      const docMood = moodBefore.colonists.find((c) => c.id === surg.pawns[1].id);
      if (docMood) {
        docMood.inspiration = {
          id: 'inspired_surgery',
          label: 'Inspired Surgery',
          remainingDays: 4,
          grantedDay: 10,
        };
      }
      getLe(surg)!.rimworldMoodMental = JSON.parse(serializeMoodMentalForSave(moodBefore));

      surg.resources.silver = heartCost.silver + 300;
      const preBefore = {
        steel: surg.resources.steel,
        component: surg.resources.component ?? 0,
        medicine: surg.resources.medicine,
        silver: surg.resources.silver,
        maxHp: target.maxHp,
      };
      const okRes = performLiveBionicSurgery(surg, target.id, 'bionic_heart', {
        doctorPawnId: surg.pawns[1].id,
        medicineTier: 'glitterworld',
      });
      const snapAfterSurg = getLiveMedMoodUiSnapshot(surg);
      const docAfter = snapAfterSurg.mood.colonists.find((c) => c.colonistId === surg.pawns[1].id);
      check(okRes.ok && okRes.installed, `Bionic Heart surgery must succeed in clean lit hospital (${okRes.summary})`);
      check(okRes.inspiredSurgeryUsed && okRes.successChance <= 0.98, 'Inspired Surgery must boost chance while respecting 98% cap');
      check(
        surg.resources.steel === preBefore.steel - heartCost.steel &&
          (surg.resources.component ?? 0) === preBefore.component - heartCost.component &&
          surg.resources.medicine === preBefore.medicine - heartCost.medicine &&
          surg.resources.silver === preBefore.silver - heartCost.silver,
        'Bionic Heart surgery must deduct exact Steel, Component, Medicine, and Silver costs'
      );
      check(target.hasBionic === true && target.maxHp > preBefore.maxHp, 'Successful Bionic Heart must set hasBionic and boost maxHp');
      check(docAfter?.inspiration === null, 'Single-use Inspired Surgery must be consumed after operating');
      check(
        snapAfterSurg.medical.bionics.some(
          (b) => b.colonistId === target.id && b.implants.includes('bionic_heart') && b.bonuses.immunity > 0
        ),
        'Snapshot must expose installed Bionic Heart and immunity bonus'
      );

      // 3C. Duplicate implant rejected atomically with 0 cost
      const dupSteel = surg.resources.steel;
      const dupRes = performLiveBionicSurgery(surg, target.id, 'bionic_heart');
      check(!dupRes.ok && dupRes.outcome === 'rejected_already_installed', 'Duplicate implant must reject cleanly');
      check(surg.resources.steel === dupSteel, 'Duplicate implant rejection must deduct 0 resources');

      // 3D. Unskilled surgeon in filthy unlit room incurs real failure trauma & consumes real supplies (zero freebies!)
      const { state: badOp } = makeColony(62006, 10, { withHospital: false, barren: true });
      stepLiveMedMoodDaily(badOp);
      for (const p of badOp.pawns) p.skills.medical = 0;
      badOp.resources.steel = 1000;
      badOp.resources.component = 40;
      badOp.resources.medicine = 40;
      badOp.resources.silver = 5000;
      let sawFailure = false;
      for (const impId of [
        'archotech_neural_core',
        'bionic_spine',
        'bionic_eyes',
        'bionic_arm',
        'bionic_leg',
        'bionic_heart',
      ] as const) {
        const hpBefore = badOp.pawns[0].hp;
        const steelB = badOp.resources.steel;
        const r = performLiveBionicSurgery(badOp, badOp.pawns[0].id, impId, {
          medicineTier: 'herbal',
        });
        if (!r.installed && r.injuryDamage > 0) {
          sawFailure = true;
          check(
            badOp.resources.steel === steelB - BIONIC_IMPLANT_CATALOG[impId].cost.steel,
            'Botched surgery must still consume real surgical supplies (zero freebies on failure)'
          );
          check(badOp.pawns[0].hp < hpBefore, 'Botched surgery must inflict real HP trauma onto patient');
          break;
        }
      }
      check(sawFailure, 'Unskilled surgeon outside hospital must demonstrate real surgical failure risk');
    }

    // =========================================================================
    // 4. Paid Quality Craftsmanship & Inspired Creativity (+2 Tiers, Single-Use)
    // =========================================================================
    {
      const { state: craft } = makeColony(62007, 10, { withHospital: true, withVenues: true });
      stepLiveMedMoodDaily(craft);
      const crafter = craft.pawns[0];
      crafter.skills.construction = 18;
      const weaponCost = LIVE_CRAFT_CATEGORY_COSTS.weapon;

      // 4A. Shortfall rollback on weapon craft
      craft.resources.steel = weaponCost.steel - 1;
      const wBeforeWood = craft.resources.wood;
      const wBeforeComp = craft.resources.component ?? 0;
      const shortCraft = craftLiveQualityItem(craft, {
        itemName: 'Pulse Rifle',
        itemCategory: 'weapon',
        crafterPawnId: crafter.id,
      });
      check(!shortCraft.ok, 'craftLiveQualityItem must reject on steel shortfall');
      check(
        craft.resources.wood === wBeforeWood && (craft.resources.component ?? 0) === wBeforeComp,
        'craftLiveQualityItem shortfall must atomically preserve all resources (zero freebies)'
      );

      // 4B. Grant Inspired Creativity to crafter -> boosts quality +2 tiers & consumes inspiration!
      const moodSt = deserializeMoodMentalFromSave(getLe(craft)!.rimworldMoodMental);
      const cMood = moodSt.colonists.find((c) => c.id === crafter.id);
      if (cMood) {
        cMood.inspiration = {
          id: 'inspired_creativity',
          label: 'Inspired Creativity',
          remainingDays: 4,
          grantedDay: 10,
        };
      }
      getLe(craft)!.rimworldMoodMental = JSON.parse(serializeMoodMentalForSave(moodSt));

      craft.resources.steel = 300;
      craft.resources.wood = 300;
      craft.resources.component = 10;
      craft.resources.silver = 500;
      const cRes = craftLiveQualityItem(craft, {
        itemName: 'Starborn Sculpture',
        itemCategory: 'sculpture',
        crafterPawnId: crafter.id,
        milestone: 'the founding harvest',
        commemoratedColonist: crafter.name,
      });
      const scCost = LIVE_CRAFT_CATEGORY_COSTS.sculpture;
      const snapAfterCraft = getLiveMedMoodUiSnapshot(craft);
      const crafterMoodAfter = snapAfterCraft.mood.colonists.find((c) => c.colonistId === crafter.id);
      check(cRes.ok && cRes.inspiredCreativityUsed, 'Inspired Creativity must activate during craftLiveQualityItem');
      check(
        cRes.quality === 'masterwork' || cRes.quality === 'legendary',
        `Skilled crafter with Inspired Creativity must produce Masterwork or Legendary (got ${cRes.quality})`
      );
      check(Boolean(cRes.engraving?.title && cRes.engraving?.description), 'Masterwork/Legendary work must carry plain-English engraving');
      check(cRes.buyPrice > cRes.sellPrice, 'Crafted quality valuation must strictly enforce zero-arbitrage (buy > sell)');
      check(
        craft.resources.wood === 300 - scCost.wood && craft.resources.silver === 500 - scCost.silver,
        'Sculpture craft must deduct exact real Wood and Silver costs'
      );
      check(crafterMoodAfter?.inspiration === null, 'Single-use Inspired Creativity must be consumed after crafting');
      check(snapAfterCraft.medical.masterworks.length >= 1, 'Snapshot must expose crafted masterwork engraving');

      // Second craft must NOT reuse already-consumed Inspired Creativity
      const cRes2 = craftLiveQualityItem(craft, {
        itemName: 'Frontier Rifle',
        itemCategory: 'weapon',
        crafterPawnId: crafter.id,
      });
      check(cRes2.ok && !cRes2.inspiredCreativityUsed, 'Second craft must not reuse consumed Inspired Creativity');
      check(cRes2.buyPrice > cRes2.sellPrice, 'Weapon craft valuation must strictly enforce zero-arbitrage');
    }

    // =========================================================================
    // 5. Live Room Impressiveness (Clean vs Filth Bottleneck), Joy Variety vs
    //    Boredom Tolerance + Decay, Mental Break + Real Impact + Catharsis & Inspirations
    // =========================================================================
    {
      // 5A. Clean Rich Colony -> High Room Impressiveness & High Joy Variety
      const { state: rich, hospitalOrigin } = makeColony(62008, 8, {
        withHospital: true,
        withVenues: true,
      });
      for (let d = 8; d <= 14; d++) {
        rich.day = d;
        rich.gameTime = d * SECONDS_PER_DAY;
        for (const p of rich.pawns) {
          p.mood = 92; // Sustain high mood for inspiration rolls
        }
        stepLiveMedMoodDaily(rich);
      }
      const richSnap = getLiveMedMoodUiSnapshot(rich);
      const hospRoomClean = richSnap.mood.rooms.find((r) => r.role === 'hospital');
      const recRoom = richSnap.mood.rooms.find((r) => r.role === 'rec_room');
      const diningRoom = richSnap.mood.rooms.find((r) => r.role === 'dining_room');
      const throneRoom = richSnap.mood.rooms.find((r) => r.role === 'throne_room');
      check(richSnap.mood.rooms.length >= 4, `Rich colony must evaluate >= 4 live enclosed rooms (got ${richSnap.mood.rooms.length})`);
      check(
        Boolean(hospRoomClean && hospRoomClean.score >= 50 && !hospRoomClean.filthBottleneckActive),
        `Clean hospital must rate Decent+ without filth bottleneck (got ${hospRoomClean?.tierLabel} ${hospRoomClean?.score})`
      );
      check(Boolean(recRoom && recRoom.score >= 50), `Rec room must rate Decent+ (got ${recRoom?.tierLabel} ${recRoom?.score})`);
      check(Boolean(diningRoom && diningRoom.score >= 45), `Dining hall must be evaluated (got ${diningRoom?.tierLabel} ${diningRoom?.score})`);
      check(Boolean(throneRoom && throneRoom.score >= 50), `Dream Dome throne hall must rate Decent+ (got ${throneRoom?.tierLabel} ${throneRoom?.score})`);

      const avgVarietyRich =
        richSnap.mood.colonists.reduce((acc, c) => acc + c.distinctJoyKinds, 0) /
        Math.max(1, richSnap.mood.colonists.length);
      check(
        avgVarietyRich >= 3,
        `Multi-venue colony must achieve >= 3 distinct joy kinds per colonist (got ${avgVarietyRich.toFixed(2)})`
      );
      const richMoodRaw = deserializeMoodMentalFromSave(getLe(rich)!.rimworldMoodMental);
      check(
        richSnap.mood.activeInspirationsCount >= 1 || richMoodRaw.totalInspirationsTriggered >= 1,
        'Sustained high mood (>= 80) across Day 8-14 must trigger at least one High-Mood Inspiration'
      );

      // Filth bottleneck test: dirty the hospital floor -> score plunges & filthBottleneckActive = true!
      for (let dy = 1; dy <= 4; dy++) {
        for (let dx = 1; dx <= 5; dx++) {
          rich.tiles[hospitalOrigin.y + dy][hospitalOrigin.x + dx].filth = 1.0;
        }
      }
      markGridDirty(rich);
      rich.day = 15;
      rich.gameTime = 15 * SECONDS_PER_DAY;
      stepLiveMedMoodDaily(rich);
      const dirtySnap = getLiveMedMoodUiSnapshot(rich);
      const hospRoomDirty = dirtySnap.mood.rooms.find((r) => r.role === 'hospital');
      check(
        Boolean(hospRoomDirty?.filthBottleneckActive),
        'Filthy hospital must trigger RimWorld filthBottleneckActive'
      );
      check(
        Boolean(hospRoomDirty && hospRoomClean && hospRoomDirty.score < hospRoomClean.score - 20) &&
          (hospRoomDirty?.tier === 'awful' || hospRoomDirty?.tier === 'dull'),
        `Filthy hospital score must plunge to Awful/Dull (clean=${hospRoomClean?.score}, dirty=${hospRoomDirty?.score} ${hospRoomDirty?.tierLabel})`
      );

      // 5B. Barren Single-Venue Colony -> Boredom Tolerance climbs (1.0x -> toward 0.15x) & decays when switched
      const { state: barren, cx: bCx, cy: bCy } = makeColony(62009, 8, { barren: true });
      for (let d = 8; d <= 14; d++) {
        barren.day = d;
        barren.gameTime = d * SECONDS_PER_DAY;
        stepLiveMedMoodDaily(barren);
      }
      const barrenSnap = getLiveMedMoodUiSnapshot(barren);
      const firstBarrenCol = barrenSnap.mood.colonists[0];
      const boredTolBefore = firstBarrenCol?.joyTolerance.solitary_walk ?? 0;
      const boredMult = computeJoyToleranceMultiplier(boredTolBefore);
      check(
        Boolean(firstBarrenCol) && firstBarrenCol.distinctJoyKinds === 1 && firstBarrenCol.topToleranceKind === 'solitary_walk',
        'Barren colony must only log solitary walk recreation'
      );
      check(
        boredTolBefore >= 60 && boredMult < 0.5,
        `Repeated single pastime must build boredom tolerance >= 60% and cut multiplier < 0.5x (tol=${boredTolBefore}%, mult=${boredMult})`
      );

      // Add Tavern + Game Hall + Hearth Cafe so colonists switch off solitary_walk and solitary_walk tolerance decays -8%/day!
      placeBuilt(barren, bCx + 2, bCy, 'tavern_bar');
      placeBuilt(barren, bCx + 3, bCy, 'hearth_cafe');
      placeBuilt(barren, bCx + 4, bCy, 'game_hall');
      markGridDirty(barren);
      barren.day = 15;
      barren.gameTime = 15 * SECONDS_PER_DAY;
      stepLiveMedMoodDaily(barren);
      const decaySnap = getLiveMedMoodUiSnapshot(barren);
      const afterDecayCol = decaySnap.mood.colonists.find((c) => c.colonistId === firstBarrenCol.colonistId);
      const boredTolAfter = afterDecayCol?.joyTolerance.solitary_walk ?? boredTolBefore;
      check(
        boredTolAfter <= boredTolBefore - 7,
        `Resting bored joy kind must decay tolerance by -8%/day (before=${boredTolBefore}%, after=${boredTolAfter}%)`
      );

      // 5C. Extreme Low-Mood Mental Break -> Real Structure/Meal Consequences -> Clean Catharsis (+25 Mood)!
      const { state: bleak, cx: blCx, cy: blCy } = makeColony(62010, 8, { barren: true });
      // Place real smashable furniture outdoors (no room mood buff) so Tantrum/Berserk deals real tile HP damage!
      placeBuilt(bleak, blCx - 3, blCy + 2, 'table');
      placeBuilt(bleak, blCx - 2, blCy + 2, 'shelf');
      placeBuilt(bleak, blCx - 1, blCy + 2, 'bed');
      markGridDirty(bleak);
      const tableBeforeHp = bleak.tiles[blCy + 2][blCx - 3].structure!.hp;
      const shelfBeforeHp = bleak.tiles[blCy + 2][blCx - 2].structure!.hp;
      const bedBeforeHp = bleak.tiles[blCy + 2][blCx - 1].structure!.hp;
      const initialMeals = bleak.resources.meal;
      let sawBreak = false;
      let sawCatharsis = false;
      let sawRealImpact = false;
      for (let d = 8; d <= 16; d++) {
        bleak.day = d;
        bleak.gameTime = d * SECONDS_PER_DAY;
        for (const p of bleak.pawns) {
          p.mood = d <= 11 ? 2 : 65; // Extreme stress (<10) Days 8-11, then recover cleanly into Catharsis!
        }
        const step = stepLiveMedMoodDaily(bleak);
        if (step && step.breaksTriggered > 0) sawBreak = true;
        if (step && (step.mealsBinged > 0 || step.structureDamageHp > 0)) sawRealImpact = true;
        if (step && step.catharsisGranted > 0) sawCatharsis = true;
      }
      const bleakSnap = getLiveMedMoodUiSnapshot(bleak);
      const pawnWithCatharsis = bleak.pawns.some((p) =>
        p.thoughts.some((t) => t.id === 'rw_catharsis' && t.moodDelta === 25)
      );
      const totalTileHpBefore = tableBeforeHp + shelfBeforeHp + bedBeforeHp;
      const totalTileHpAfter =
        (bleak.tiles[blCy + 2][blCx - 3].structure?.hp ?? 0) +
        (bleak.tiles[blCy + 2][blCx - 2].structure?.hp ?? 0) +
        (bleak.tiles[blCy + 2][blCx - 1].structure?.hp ?? 0);
      check(sawBreak, 'Extreme low mood (<10) must trigger authentic RimWorld mental break');
      check(
        sawRealImpact && (totalTileHpAfter < totalTileHpBefore || bleak.resources.meal < initialMeals),
        `Extreme mental breaks must apply real tile structure HP damage or meal binge loss (hp=${totalTileHpAfter}/${totalTileHpBefore}, meals=${bleak.resources.meal}/${initialMeals})`
      );
      check(sawCatharsis, 'Clean mental break recovery must grant Catharsis (+25 mood)');
      check(
        pawnWithCatharsis && bleakSnap.mood.activeCatharsisCount >= 0,
        'Catharsis recovery must attach real +25 mood thought onto Pawn'
      );
    }

    // =========================================================================
    // 6. Exact 30Hz === 60Hz Bit-Exact Parity (Zero RNG Drift)
    // =========================================================================
    {
      const base = makeColony(62011, 8, { withHospital: true, withVenues: true }).state;
      const c30 = structuredClone(base);
      const c60 = structuredClone(base);

      const runHz = (st: GameState, hz: 30 | 60) => {
        const dt = 1 / hz;
        for (let d = 8; d <= 16; d++) {
          st.day = d;
          for (let tick = 0; tick < 3 * hz; tick++) {
            st.gameTime = (d - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24) + tick * dt;
            stepLiveRuntimeBridge(st, dt);
          }
        }
        return {
          med: JSON.stringify(getLe(st)?.rimworldMedQual),
          mood: JSON.stringify(getLe(st)?.rimworldMoodMental),
          snap: JSON.stringify(getLiveMedMoodUiSnapshot(st)),
        };
      };

      const r30 = runHz(c30, 30);
      const r60 = runHz(c60, 60);
      check(Boolean(r30.med) && r30.med === r60.med, '30Hz === 60Hz parity must match bit-for-bit on rimworldMedQual');
      check(Boolean(r30.mood) && r30.mood === r60.mood, '30Hz === 60Hz parity must match bit-for-bit on rimworldMoodMental');
      check(r30.snap === r60.snap, '30Hz === 60Hz parity must match bit-for-bit on getLiveMedMoodUiSnapshot');
    }

    // =========================================================================
    // 7. Save Budget (<= 900 B each, World #1 & Exoplanet Day-63 < 9.6 KB,
    //    Day-300 < 9.6 KB, Day-300 Save < 115 KB), Top-Level Dedup & Lossless Reload
    // =========================================================================
    {
      // 7A. Heavy Wave 62 colony round-trip & top-level mirror dedup
      const { state: full } = makeColony(62012, 12, { withHospital: true, withVenues: true, crewCount: 10 });
      stepLiveMedMoodDaily(full);
      triggerLiveDiseaseOutbreak(full, { colonistId: full.pawns[0].id, diseaseId: 'malaria' });
      triggerLiveDiseaseOutbreak(full, { colonistId: full.pawns[2].id, diseaseId: 'gut_worms' });
      tendLiveColonistDisease(full, full.pawns[0].id, { medicineTier: 'industrial' });
      performLiveBionicSurgery(full, full.pawns[1].id, 'bionic_heart');
      performLiveBionicSurgery(full, full.pawns[3].id, 'bionic_eyes');
      craftLiveQualityItem(full, { itemName: 'Sunblade', itemCategory: 'weapon', crafterPawnId: full.pawns[0].id });
      craftLiveQualityItem(full, { itemName: 'Frontier Statue', itemCategory: 'sculpture', crafterPawnId: full.pawns[0].id });

      const mqBytes = utf8Bytes(JSON.stringify(getLe(full)!.rimworldMedQual));
      const mmBytes = utf8Bytes(JSON.stringify(getLe(full)!.rimworldMoodMental));
      maxMedQualBytes = Math.max(maxMedQualBytes, mqBytes);
      maxMoodMentalBytes = Math.max(maxMoodMentalBytes, mmBytes);
      check(mqBytes <= LIVE_MED_QUAL_MAX_SAVE_BYTES, `Heavy rimworldMedQual must stay <= 900 B (got ${mqBytes}B)`);
      check(mmBytes <= LIVE_MOOD_MENTAL_MAX_SAVE_BYTES, `Heavy rimworldMoodMental must stay <= 900 B (got ${mmBytes}B)`);

      // Inject stray top-level mirrors to confirm storage.ts deduplicates them
      (full as unknown as Record<string, unknown>).wave61MedicalQuality = { stray: true };
      (full as unknown as Record<string, unknown>).wave61MoodMental = { stray: true };

      const beforeReloadSnap = getLiveMedMoodUiSnapshot(full);
      const serialized = serializeGameState(full);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave61MedicalQuality === undefined && parsedRaw.wave61MoodMental === undefined,
        'storage.ts must deduplicate top-level Wave 61/62 mirrors'
      );
      check(
        Boolean((parsedRaw.livingExpansion as Record<string, unknown>)?.rimworldMedQual) &&
          Boolean((parsedRaw.livingExpansion as Record<string, unknown>)?.rimworldMoodMental),
        'storage.ts must persist rimworldMedQual & rimworldMoodMental strictly inside livingExpansion'
      );

      const reloaded = deserializeGameState(serialized);
      check(Boolean(reloaded), 'deserializeGameState must cleanly restore Wave 62 colony');
      const afterReloadSnap = getLiveMedMoodUiSnapshot(reloaded!);
      check(afterReloadSnap.initialized, 'Reloaded colony snapshot must report initialized=true');
      check(
        afterReloadSnap.medical.activeCases.length === beforeReloadSnap.medical.activeCases.length,
        'Save/reload must losslessly preserve active disease cases'
      );
      check(
        afterReloadSnap.medical.bionics.length === beforeReloadSnap.medical.bionics.length,
        'Save/reload must losslessly preserve installed bionic loadouts'
      );
      check(
        afterReloadSnap.mood.rooms.length === beforeReloadSnap.mood.rooms.length,
        'Save/reload must losslessly preserve evaluated room impressiveness'
      );

      // Pure zero-mutation snapshot check on reloaded state & sparse legacy state
      const reloadJsonBefore = JSON.stringify(reloaded);
      getLiveMedMoodUiSnapshot(reloaded!);
      check(JSON.stringify(reloaded) === reloadJsonBefore, 'getLiveMedMoodUiSnapshot must perform ZERO mutations on loaded Day 12 state');

      const sparseLegacy = makeColony(62099, 15, { barren: true }).state;
      delete (sparseLegacy as unknown as { livingExpansion?: unknown }).livingExpansion;
      const sparseBefore = JSON.stringify(sparseLegacy);
      const sparseSnap = getLiveMedMoodUiSnapshot(sparseLegacy);
      check(
        JSON.stringify(sparseLegacy) === sparseBefore && !sparseSnap.initialized && sparseSnap.unlocked,
        'getLiveMedMoodUiSnapshot must handle sparse legacy saves safely with zero mutation'
      );

      const slotRes = saveGame(full);
      const loadedSlot = slotRes.ok ? loadSaveSlot(full.colonyId) : null;
      check(slotRes.ok && Boolean(loadedSlot), 'saveGame + loadSaveSlot must succeed cleanly');
      check(Boolean(loadedSlot && getLiveMedMoodUiSnapshot(loadedSlot).initialized), 'loadSaveSlot must restore Wave 62 state');
      if (full.colonyId) deleteSaveSlot(full.colonyId);

      // 7B. World #1 Day-61, Day-63 & Day-300 Budgets (< 9.6 KB livingExpansion, < 115 KB save)
      const { state: longCol } = makeColony(62013, 1, { withHospital: true, withVenues: true });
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
      check(world1Day63LeBytes < 9600, `World #1 Day-63 livingExpansion must stay strictly < 9.6 KB (got ${world1Day63LeBytes} B)`);

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');
      check(Boolean(compN.rimworldMedQual) && Boolean(compN.rimworldMoodMental), 'compactLivingExpansionMetadata must retain Wave 62 keys');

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
      check(day300SaveKb < 115, `World #1 Day-300 save must stay < 115 KB (got ${day300SaveKb.toFixed(1)}KB)`);
      check(Boolean(deserializeGameState(ser300)), 'Day-300 save must deserialize losslessly');
      stopAutopilot(longCol);

      // 7C. World #2 Exoplanet Day-63 & Day-300 Budgets (< 9.6 KB livingExpansion)
      const exo = createExoplanetNewWorldState(
        {
          exoplanetId: 'archon_relic_world',
          seed: 62014,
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
      check(exoDay63LeBytes < 9600, `World #2 Exoplanet Day-63 livingExpansion must stay strictly < 9.6 KB (got ${exoDay63LeBytes} B)`);
      check(
        Boolean(getLe(exo)?.rimworldMedQual) && Boolean(getLe(exo)?.rimworldMoodMental),
        'Exoplanet colony must run Wave 62 medical and mood systems on Day 8+'
      );
      exo.day = 300;
      exo.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(exo, 0.1);
      const exo300LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exo300LeBytes < 9600, `World #2 Exoplanet Day-300 livingExpansion must stay strictly < 9.6 KB (got ${exo300LeBytes} B)`);
      stopAutopilot(exo);
    }

    // =========================================================================
    // 8. Static & Plain-English Audits (Zero Non-Seeded RNG, 0 Raw snake_case)
    // =========================================================================
    {
      const { state: proseCol } = makeColony(62015, 10, { withHospital: true, withVenues: true });
      stepLiveMedMoodDaily(proseCol);
      triggerLiveDiseaseOutbreak(proseCol, { colonistId: proseCol.pawns[0].id, diseaseId: 'gut_worms' });
      tendLiveColonistDisease(proseCol, proseCol.pawns[0].id, { medicineTier: 'industrial' });
      performLiveBionicSurgery(proseCol, proseCol.pawns[1].id, 'archotech_neural_core');
      craftLiveQualityItem(proseCol, { itemName: 'Dawn Sculpture', itemCategory: 'sculpture', crafterPawnId: proseCol.pawns[0].id });

      const snap = getLiveMedMoodUiSnapshot(proseCol);
      const aiStream = getLiveAiMindStream(proseCol);
      const proseStrings: string[] = [
        snap.headline,
        snap.medical.digest.headline,
        snap.medical.digest.medicalSummary,
        snap.medical.digest.surgerySummary,
        snap.medical.digest.craftSummary,
        ...snap.medical.digest.recentHighlights,
        ...snap.medical.activeCases.flatMap((c) => [c.diseaseLabel, c.statusLabel]),
        ...snap.medical.bionics.flatMap((b) => b.implantLabels),
        ...snap.medical.masterworks.flatMap((m) => [m.categoryLabel, m.qualityLabel, m.title, m.description]),
        snap.mood.digest.headline,
        snap.mood.digest.joyVarietySummary,
        snap.mood.digest.roomQualitySummary,
        snap.mood.digest.mentalHealthSummary,
        snap.mood.digest.inspirationsSummary,
        ...snap.mood.rooms.flatMap((r) => [r.name, r.roleLabel, r.tierLabel, r.summary]),
        ...(proseCol.campNews?.entries ?? []).flatMap((e) => [e.title, e.text]),
        ...(proseCol.alerts ?? []).flatMap((a) => [a.title, a.detail]),
        ...aiStream.thoughts.flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
        ...aiStream.dialogues.map((d) => d.message),
      ];
      let snakeLeaks = 0;
      for (const txt of proseStrings) {
        if (RAW_SNAKE_PROSE_RE.test(txt)) {
          snakeLeaks += 1;
          failures.push(`Raw snake_case leaked in prose: ${txt}`);
        }
      }
      check(proseStrings.length >= 20, `Prose audit must inspect >= 20 live UI/Chronicle/AI Mind strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 62 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const bridgeCodeOnly = bridgeSrc
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      const forbiddenRng = 'Math.ran' + 'dom(';
      check(
        !bridgeCodeOnly.includes(forbiddenRng),
        'src/game/liveRuntimeBridge.ts must contain zero non-seeded RNG calls'
      );

      const testSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/wave62LiveMedMoodBridge.test.ts'),
        'utf8'
      );
      const testCodeOnly = testSrc
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      check(
        !testCodeOnly.includes(forbiddenRng),
        'tests/wave62LiveMedMoodBridge.test.ts must contain zero non-seeded RNG calls'
      );
      check(
        assertions >= 75,
        `Suite must verify >= 75 assertions (got ${assertions})`
      );
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 62 Live Medical/Quality & Mood/Rooms Bridge verified (${assertions} assertions: Day 1-7 zero-touch isolated, Day 8+ outbreaks + real paid Hospital tending immunity win vs untreated lethal Plague casualty + chronic parasite cure, atomic paid Bionic Surgery + Inspired Surgery, paid 7-Tier Quality Crafting + Inspired Creativity, live Room Impressiveness + filth bottleneck, Joy Variety vs boredom tolerance + daily -8% decay, Mental Break + Catharsis +25 + High-Mood Inspirations, 30Hz===60Hz bit-exact parity, medQual=${maxMedQualBytes}B & moodMental=${maxMoodMentalBytes}B <=900B, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 le=${day300LeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 non-seeded RNG, 0 raw snake_case)`
      : `Wave 62 Live Med/Mood Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave62LiveMedMoodBridge.test')) {
  runWave62LiveMedMoodBridgeTests().then((r) => {
    if (r.passed) {
      console.log(`PASS wave62LiveMedMoodBridge (${r.assertions} assertions) — ${r.summary}`);
    } else {
      console.error(`FAIL wave62LiveMedMoodBridge (${r.assertions} assertions) — ${r.summary}`);
      process.exit(1);
    }
  });
}
