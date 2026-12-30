import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_AGRI_CARAVAN_MAX_OPEN_QUESTS,
  LIVE_AGRI_CARAVAN_MAX_SAVE_BYTES,
  LIVE_AGRI_CARAVAN_ORGANIC_HAZARD_START_DAY,
  LIVE_AGRI_CARAVAN_QUEST_START_DAY,
  LIVE_AGRI_CARAVAN_START_DAY,
  compactLivingExpansionMetadata,
  dispatchLiveWorldCaravan,
  getLiveAgriCaravanUiSnapshot,
  getLiveAiMindStream,
  quarantineLiveCropBlight,
  recordLiveAnimalLoss,
  resolveLiveWorldQuest,
  spawnLiveWorldQuest,
  stepLiveAgriCaravanDaily,
  stepLiveRuntimeBridge,
  tameLiveFrontierAnimal,
  trainLiveColonyAnimal,
  triggerLiveClimateHazard,
  triggerLiveCropBlight,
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
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_TRAINING_CATALOG,
  BONDED_ANIMAL_MOOD_BONUS,
  BONDED_PET_GRIEF_MOOD_PENALTY,
  CROP_BLIGHT_DAILY_SPREAD_PCT,
  CROP_BLIGHT_INITIAL_PCT,
  TRADE_GOOD_IDS,
  computeAgriTradeQuote,
  computeZeroArbitrageTradeRequestPayout,
  createAgriTamingCaravanState,
  serializeAgriTamingForSave,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave63LiveAgriCaravanBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:stony_soil|normal_soil|rich_soil|hydroponics_basin|sun_lamp|toxic_fallout|volcanic_winter|cold_snap|heat_wave|release_attack|item_stash|prisoner_rescue|peace_talks|bandit_camp|ancient_vault|trade_request|herbal_medicine|devilstrand_cloth|muffalo_wool|at_site|in_progress|raw_food)\b/;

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
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function paintGrowField(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  terrain: 'sand' | 'grass' | 'rich_soil',
  cropPlan: 'rice' | 'potato' | 'maize' | 'yarrow' | 'cotton',
  initialGrowth = 0.25
): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = s.tiles[y0 + dy][x0 + dx];
      t.terrain = terrain;
      t.natural = 'crop_rice';
      t.zone = 'grow';
      t.crop = cropPlan;
      t.cropPlan = cropPlan;
      t.cropGrowth = initialGrowth;
      t.structure = null;
    }
  }
}

function makeAgriColony(
  seed: number,
  day = 1,
  opts?: {
    withFields?: boolean;
    withHydroponics?: boolean;
    powered?: boolean;
    crewCount?: number;
    highSkills?: boolean;
  }
): {
  state: GameState;
  cx: number;
  cy: number;
  hydroRoomOrigin: { x: number; y: number };
  generatorCoord: { x: number; y: number };
} {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave63Test-${seed}`,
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
  s.hour = 10;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  const targetCount = opts?.crewCount ?? 6;
  while (s.pawns.length < targetCount) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w63_pawn_${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: {
        ...base.skills,
        growing: opts?.highSkills ? 14 : 6,
        shooting: opts?.highSkills ? 14 : 7,
        melee: opts?.highSkills ? 12 : 6,
        intellectual: opts?.highSkills ? 13 : 7,
        construction: opts?.highSkills ? 12 : 8,
        mining: opts?.highSkills ? 12 : 6,
      },
    });
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.mood = 76;
    p.targetMood = 76;
    p.food = 85;
    p.rest = 85;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 29;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
    if (opts?.highSkills) {
      p.skills.growing = 15;
      p.skills.shooting = 15;
      p.skills.melee = 12;
      p.skills.intellectual = 14;
      p.skills.construction = 13;
      p.weapon = 'rifle';
    }
  }

  // Shelter bedroom + dining room
  buildBoxRoom(s, cx - 12, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 10, cy + 6, 'bed');
  placeBuilt(s, cx - 9, cy + 6, 'lamp');

  const hydroRoomOrigin = { x: cx - 12, y: cy - 10 };
  const generatorCoord = { x: cx - 4, y: cy - 10 };

  if (opts?.withHydroponics) {
    buildBoxRoom(s, hydroRoomOrigin.x, hydroRoomOrigin.y, 7, 6, 'stone_wall', 'stone_floor');
    placeBuilt(s, hydroRoomOrigin.x + 2, hydroRoomOrigin.y + 2, 'hydroponics_basin');
    placeBuilt(s, hydroRoomOrigin.x + 3, hydroRoomOrigin.y + 2, 'sun_lamp');
    placeBuilt(s, hydroRoomOrigin.x + 4, hydroRoomOrigin.y + 2, 'hydroponics_basin');
    placeBuilt(s, hydroRoomOrigin.x + 2, hydroRoomOrigin.y + 3, 'hydroponics_basin');
    placeBuilt(s, hydroRoomOrigin.x + 4, hydroRoomOrigin.y + 3, 'hydroponics_basin');
    if (opts?.powered !== false) {
      placeBuilt(s, generatorCoord.x, generatorCoord.y, 'geothermal_generator');
      placeBuilt(s, generatorCoord.x + 1, generatorCoord.y, 'battery');
      s.batteryCharge = 600;
    }
  }

  if (opts?.withFields) {
    paintGrowField(s, cx + 2, cy - 8, 3, 2, 'rich_soil', 'rice', 0.35);
    paintGrowField(s, cx + 6, cy - 8, 3, 2, 'sand', 'potato', 0.25);
    paintGrowField(s, cx + 2, cy - 4, 3, 2, 'grass', 'yarrow', 0.45);
    paintGrowField(s, cx + 6, cy - 4, 3, 2, 'rich_soil', 'cotton', 0.85);
  }

  s.resources.wood = 220;
  s.resources.steel = 220;
  s.resources.stone = 120;
  s.resources.raw_food = 180;
  s.resources.meal = 90;
  s.resources.medicine = 14;
  s.resources.silver = 1400;
  s.resources.component = 12;

  markGridDirty(s);
  return { state: s, cx, cy, hydroRoomOrigin, generatorCoord };
}

export async function runWave63LiveAgriCaravanBridgeTests(): Promise<Wave63LiveAgriCaravanBridgeReport> {
  const failures: string[] = [];
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const memStorage = createMemoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memStorage;

  let maxAgriBytes = 0;
  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-7 Zero-Touch Isolation, Day 8-11 Organic Hazard Silence & Suite 61 Care Guard
    // =========================================================================
    {
      check(LIVE_AGRI_CARAVAN_START_DAY === 8, 'LIVE_AGRI_CARAVAN_START_DAY must equal 8');
      check(
        LIVE_AGRI_CARAVAN_ORGANIC_HAZARD_START_DAY === 12,
        'First organic blight/climate hazard must unlock strictly on Day 12 (START_DAY + 4)'
      );
      check(LIVE_AGRI_CARAVAN_QUEST_START_DAY === 10, 'Quest spawning must start on Day 10');
      check(LIVE_AGRI_CARAVAN_MAX_OPEN_QUESTS === 4, 'Max open world quests must equal 4');
      check(LIVE_AGRI_CARAVAN_MAX_SAVE_BYTES === 900, 'rimworldAgri save budget must equal 900 B');

      const { state: early } = makeAgriColony(63001, 1, { withFields: true, withHydroponics: true });
      const rawBefore = early.resources.raw_food;
      const mealBefore = early.resources.meal;
      const medBefore = early.resources.medicine;
      const silverBefore = early.resources.silver;

      for (let d = 1; d <= 7; d++) {
        early.day = d;
        early.gameTime = d * SECONDS_PER_DAY;
        const direct = stepLiveAgriCaravanDaily(early);
        check(direct === null, `Day ${d} stepLiveAgriCaravanDaily must return null (strict Day 1-7 isolation)`);
        stepLiveRuntimeBridge(early, 0.1);
        check(
          getLe(early)?.rimworldAgri === undefined,
          `Day ${d} must NOT create livingExpansion.rimworldAgri`
        );
      }

      check(
        early.resources.raw_food === rawBefore &&
          early.resources.meal === mealBefore &&
          early.resources.medicine === medBefore &&
          early.resources.silver === silverBefore,
        'Days 1-7 must never mutate colony food, meals, medicine, or silver'
      );

      // Zero-mutation Day 5 read-only snapshot & locked explicit actions
      early.day = 5;
      const beforeEarlyJson = JSON.stringify(early);
      const earlySnap = getLiveAgriCaravanUiSnapshot(early);
      check(JSON.stringify(early) === beforeEarlyJson, 'Day 5 getLiveAgriCaravanUiSnapshot must perform ZERO mutations');
      check(!earlySnap.initialized && !earlySnap.unlocked && earlySnap.unlockDay === 8, 'Day 5 snapshot must report unlocked=false');

      check(!triggerLiveCropBlight(early).ok, 'Day 5 triggerLiveCropBlight must reject cleanly');
      check(!quarantineLiveCropBlight(early).ok, 'Day 5 quarantineLiveCropBlight must reject cleanly');
      check(!triggerLiveClimateHazard(early, 'cold_snap').ok, 'Day 5 triggerLiveClimateHazard must reject cleanly');
      check(!tameLiveFrontierAnimal(early, 'husky').ok, 'Day 5 tameLiveFrontierAnimal must reject cleanly');
      check(!trainLiveColonyAnimal(early, 'an_1', 'obedience').ok, 'Day 5 trainLiveColonyAnimal must reject cleanly');
      check(!dispatchLiveWorldCaravan(early, { questId: 'q1', mealsPacked: 8 }).ok, 'Day 5 dispatchLiveWorldCaravan must reject cleanly');
      check(!resolveLiveWorldQuest(early, 'q1').ok, 'Day 5 resolveLiveWorldQuest must reject cleanly');
      check(getLe(early)?.rimworldAgri === undefined, 'Locked Day 5 action calls must NOT write livingExpansion.rimworldAgri');

      // Suite 61 s.care.active silence guard on Day 10
      const { state: careCol } = makeAgriColony(63002, 10, { withFields: true });
      careCol.care = {
        active: {
          kind: 'trader',
          startedAt: careCol.gameTime,
          lastBeatAt: careCol.gameTime,
        } as NonNullable<GameState['care']>['active'],
      } as GameState['care'];
      check(stepLiveAgriCaravanDaily(careCol) === null, 'Suite 61 s.care.active must silence stepLiveAgriCaravanDaily');
      check(getLe(careCol)?.rimworldAgri === undefined, 'Suite 61 silenced step must write 0 bytes');

      // Days 8-11: zero spontaneous blight or climate hazard fires before Day 12!
      const { state: d8to11 } = makeAgriColony(63003, 8, { withFields: true });
      for (let d = 8; d <= 11; d++) {
        d8to11.day = d;
        d8to11.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(d8to11);
        check(
          Boolean(r) && r!.organicHazardTriggered === null && r!.organicBlightTriggeredPlotId === null,
          `Day ${d} (< Day 12) must NEVER fire organic blight or climate hazard`
        );
      }
      const d11Snap = getLiveAgriCaravanUiSnapshot(d8to11);
      check(d11Snap.counts.activeHazards === 0 && d11Snap.counts.blightedPlots === 0, 'Days 8-11 must have 0 organic hazards/blight');
      check(d11Snap.counts.openQuests >= 1, 'Day 10+ must deterministically spawn a frontier World Quest');
    }

    // =========================================================================
    // 2. Live Soil Fertility, Powered Hydroponics + Sun Lamp & Real Harvest Deposits
    // =========================================================================
    {
      // Bare colony with 0 grow tiles and 0 hydroponics -> 0 fake plots!
      const { state: bare } = makeAgriColony(63004, 8, { withFields: false, withHydroponics: false });
      const bareStep = stepLiveAgriCaravanDaily(bare);
      check(Boolean(bareStep) && bareStep!.plotsSynced === 0, 'Colony with 0 grow tiles and 0 hydroponics must sync 0 fake plots');

      // Full farm + powered Hydroponics Basin + Sun Lamp
      const { state: farm, generatorCoord } = makeAgriColony(63005, 8, {
        withFields: true,
        withHydroponics: true,
        powered: true,
      });
      const rawStart = farm.resources.raw_food;
      const medStart = farm.resources.medicine;
      const clothStart = farm.wardrobe?.cloth ?? 0;

      const s8 = stepLiveAgriCaravanDaily(farm);
      check(Boolean(s8) && s8!.plotsSynced === 5 && s8!.hydroponicsPlots === 1, `Live sync must discover all 5 real plots including 1 hydroponics plot (got ${s8?.plotsSynced}, hydro=${s8?.hydroponicsPlots})`);

      const snap8 = getLiveAgriCaravanUiSnapshot(farm);
      const hydroPlot = snap8.plots.find((p) => p.soilType === 'hydroponics_basin');
      const stonyPotato = snap8.plots.find((p) => p.soilType === 'stony_soil' && p.cropId === 'potato');
      const richRice = snap8.plots.find((p) => p.soilType === 'rich_soil' && p.cropId === 'rice');
      const healPlot = snap8.plots.find((p) => p.cropId === 'healroot');
      const devPlot = snap8.plots.find((p) => p.cropId === 'devilstrand');

      check(
        Boolean(hydroPlot && hydroPlot.powered && hydroPlot.sunLampActive && hydroPlot.indoorWeatherImmune && hydroPlot.fertilityPct === 280),
        'Roofed powered Hydroponics Basin + Sun Lamp must be 280% fertility and weather-immune'
      );
      check(
        Boolean(stonyPotato && stonyPotato.fertilityPct === 70 && stonyPotato.effectiveFertilityPct === 88),
        `Potato on Stony Soil must show 70% soil / 88% effective fertility (got ${stonyPotato?.effectiveFertilityPct}%)`
      );
      check(
        Boolean(richRice && richRice.fertilityPct === 140 && richRice.effectiveFertilityPct === 140),
        'Rice on Rich Soil must show 140% effective fertility'
      );
      check(Boolean(healPlot && devPlot), 'Live sync must track Healroot and Devilstrand plots');

      // Step Days 9..16 to harvest Rice, Hydroponics Rice, Healroot & Devilstrand!
      let totalRawDep = s8?.rawFoodDeposited ?? 0;
      let totalMedDep = s8?.medicineDeposited ?? 0;
      let totalClothDep = s8?.clothDeposited ?? 0;
      for (let d = 9; d <= 16; d++) {
        farm.day = d;
        farm.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(farm);
        if (r) {
          totalRawDep += r.rawFoodDeposited;
          totalMedDep += r.medicineDeposited;
          totalClothDep += r.clothDeposited;
        }
      }
      check(totalRawDep > 0 && farm.resources.raw_food > rawStart, `Real food harvests must deposit into s.resources.raw_food (dep=${totalRawDep})`);
      check(totalMedDep > 0 && farm.resources.medicine > medStart, `Real Healroot harvests must deposit into s.resources.medicine (dep=${totalMedDep})`);
      check(
        totalClothDep > 0 && (farm.wardrobe?.cloth ?? 0) > clothStart,
        `Real Devilstrand harvests must deposit into s.wardrobe.cloth (dep=${totalClothDep}, cloth=${farm.wardrobe?.cloth})`
      );

      // Cut power to Hydroponics Basin -> unpowered wilt check
      farm.tiles[generatorCoord.y][generatorCoord.x].structure = null;
      farm.tiles[generatorCoord.y][generatorCoord.x + 1].structure = null;
      farm.batteryCharge = 0;
      markGridDirty(farm);
      farm.day = 17;
      farm.gameTime = 17 * SECONDS_PER_DAY;
      stepLiveAgriCaravanDaily(farm);
      const unpoweredSnap = getLiveAgriCaravanUiSnapshot(farm);
      const unpoweredHydro = unpoweredSnap.plots.find((p) => p.soilType === 'hydroponics_basin');
      check(
        Boolean(unpoweredHydro && !unpoweredHydro.powered && !unpoweredHydro.sunLampActive),
        'Removing colony power must immediately turn off Hydroponics Basin power and Sun Lamp'
      );
    }

    // =========================================================================
    // 3. Crop Blight (+18%/day Spread, Zero-Freebie Quarantine) & All 4 Prolonged Climate Hazards
    // =========================================================================
    {
      const { state: blightCol } = makeAgriColony(63006, 8, { withFields: true });
      stepLiveAgriCaravanDaily(blightCol);
      const initPlots = getLiveAgriCaravanUiSnapshot(blightCol).plots;
      const blightTargetPlot = initPlots.find((p) => p.cropId === 'potato')!;

      const trig = triggerLiveCropBlight(blightCol, { plotId: blightTargetPlot.id });
      check(trig.ok && trig.blightedPct === CROP_BLIGHT_INITIAL_PCT, `triggerLiveCropBlight must infect plot at ${CROP_BLIGHT_INITIAL_PCT}%`);
      check(trig.saveBytes > 0 && trig.saveBytes <= LIVE_AGRI_CARAVAN_MAX_SAVE_BYTES, 'Blight save payload must stay <= 900 B');

      // Advance 1 day -> verify exact +18%/day deterministic spread
      blightCol.day = 9;
      blightCol.gameTime = 9 * SECONDS_PER_DAY;
      const spreadStep = stepLiveAgriCaravanDaily(blightCol);
      const afterSpreadPlot = getLiveAgriCaravanUiSnapshot(blightCol).plots.find((p) => p.id === blightTargetPlot.id)!;
      check(
        Boolean(spreadStep && spreadStep.blightSpreadEvents >= 1) &&
          afterSpreadPlot.blightedPct === CROP_BLIGHT_INITIAL_PCT + CROP_BLIGHT_DAILY_SPREAD_PCT,
        `Unchecked Crop Blight must spread exactly +18%/day (expected ${CROP_BLIGHT_INITIAL_PCT + CROP_BLIGHT_DAILY_SPREAD_PCT}%, got ${afterSpreadPlot.blightedPct}%)`
      );

      // Quarantine destroys infected tiles with ZERO free harvest!
      const rawBeforeQ = blightCol.resources.raw_food;
      const medBeforeQ = blightCol.resources.medicine;
      const clothBeforeQ = blightCol.wardrobe?.cloth ?? 0;
      const qRes = quarantineLiveCropBlight(blightCol, blightTargetPlot.id);
      check(qRes.ok && qRes.tilesDestroyed > 0 && qRes.remainingIntactRatio < 1, 'Quarantine must destroy infected tiles and reduce intactRatio');
      check(
        blightCol.resources.raw_food === rawBeforeQ &&
          blightCol.resources.medicine === medBeforeQ &&
          (blightCol.wardrobe?.cloth ?? 0) === clothBeforeQ,
        'Quarantining Crop Blight must yield ZERO free harvest'
      );
      const postQPlot = getLiveAgriCaravanUiSnapshot(blightCol).plots.find((p) => p.id === blightTargetPlot.id)!;
      check(postQPlot.blightedPct === 0, 'Quarantined plot must have 0% remaining blight');

      // Toxic Fallout: kills outdoor crops & builds toxic exposure outdoors while roofed powered Hydroponics thrives!
      const { state: hazCol, cx, cy, hydroRoomOrigin } = makeAgriColony(63007, 8, {
        withFields: true,
        withHydroponics: true,
        powered: true,
      });
      // Put pawn 0 indoors inside Hydroponics room and pawn 1 outdoors
      hazCol.pawns[0].x = hydroRoomOrigin.x + 1;
      hazCol.pawns[0].y = hydroRoomOrigin.y + 1;
      hazCol.pawns[1].x = cx + 10;
      hazCol.pawns[1].y = cy + 10;
      stepLiveAgriCaravanDaily(hazCol);
      const rawBeforeFallout = hazCol.resources.raw_food;
      const toxTrig = triggerLiveClimateHazard(hazCol, 'toxic_fallout', 5);
      check(toxTrig.ok && toxTrig.hazardLabel === 'Toxic Fallout' && toxTrig.durationDays === 5, 'triggerLiveClimateHazard must activate Toxic Fallout');

      let hydroHarvestsUnderFallout = 0;
      for (let d = 9; d <= 12; d++) {
        hazCol.day = d;
        hazCol.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(hazCol);
        if (r && r.harvestsCompleted > 0) hydroHarvestsUnderFallout += r.harvestsCompleted;
      }
      const falloutSnap = getLiveAgriCaravanUiSnapshot(hazCol);
      const outdoorRiceAfter = falloutSnap.plots.find((p) => p.soilType === 'rich_soil' && p.cropId === 'rice');
      check(
        Boolean(outdoorRiceAfter && outdoorRiceAfter.growthPct === 0),
        `Toxic Fallout must kill exposed outdoor rice crops (growth=${outdoorRiceAfter?.growthPct}%)`
      );
      check(
        hydroHarvestsUnderFallout >= 1 && hazCol.resources.raw_food > rawBeforeFallout,
        'Roofed powered Hydroponics Basin + Sun Lamp must continue harvesting under Toxic Fallout'
      );
      check(
        hazCol.pawns[1].thoughts.some((t) => t.id === 'rw_toxic_exposure'),
        'Exposed outdoor colonist must gain Toxic Fallout Exposure thought'
      );
      check(
        !hazCol.pawns[0].thoughts.some((t) => t.id === 'rw_toxic_exposure'),
        'Indoor sheltered colonist must stay safe from Toxic Fallout exposure'
      );

      // Volcanic Winter (-12 C & -45% light), Cold Snap (-18 C), Heat Wave (+16 C)
      const { state: wxCol } = makeAgriColony(63008, 8, { withFields: true });
      stepLiveAgriCaravanDaily(wxCol);
      const baseTemp = getLiveAgriCaravanUiSnapshot(wxCol).environment.baseOutdoorTempC;
      const vw = triggerLiveClimateHazard(wxCol, 'volcanic_winter', 6);
      check(
        vw.ok && Math.abs(vw.effectiveOutdoorTempC - (baseTemp - 12)) < 0.1 && vw.effectiveOutdoorLightPct === 55,
        `Volcanic Winter must apply -12 C and -45% outdoor light (temp=${vw.effectiveOutdoorTempC}, light=${vw.effectiveOutdoorLightPct}%)`
      );
      const { state: csCol } = makeAgriColony(63009, 8, { withFields: true });
      stepLiveAgriCaravanDaily(csCol);
      const csBase = getLiveAgriCaravanUiSnapshot(csCol).environment.baseOutdoorTempC;
      const cs = triggerLiveClimateHazard(csCol, 'cold_snap', 4);
      check(cs.ok && Math.abs(cs.effectiveOutdoorTempC - (csBase - 18)) < 0.1, 'Cold Snap must drop outdoor temp by -18 C');

      const { state: hwCol } = makeAgriColony(63010, 8, { withFields: true });
      stepLiveAgriCaravanDaily(hwCol);
      const hwBase = getLiveAgriCaravanUiSnapshot(hwCol).environment.baseOutdoorTempC;
      const hw = triggerLiveClimateHazard(hwCol, 'heat_wave', 4);
      check(hw.ok && Math.abs(hw.effectiveOutdoorTempC - (hwBase + 16)) < 0.1, 'Heat Wave must raise outdoor temp by +16 C');

      // Verify organic Day 12+ hazard/blight actually fires deterministically over Days 12..35
      const { state: orgCol } = makeAgriColony(63011, 8, { withFields: true });
      let sawOrganicEvent = false;
      for (let d = 8; d <= 35; d++) {
        orgCol.day = d;
        orgCol.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(orgCol);
        if (r && (r.organicHazardTriggered || r.organicBlightTriggeredPlotId)) {
          sawOrganicEvent = true;
          check(d >= LIVE_AGRI_CARAVAN_ORGANIC_HAZARD_START_DAY, 'Organic blight/hazard must never fire before Day 12');
          break;
        }
      }
      check(sawOrganicEvent, 'Organic Day 12+ Crop Blight or Climate Hazard must fire deterministically on frontier runs');
    }

    // =========================================================================
    // 4. Animal Taming (5 Species), 4-Tier Training, Wildness Decay, Bond (+5) & Grief (-8)
    // =========================================================================
    {
      const { state: herdCol } = makeAgriColony(63012, 8, { highSkills: true });
      stepLiveAgriCaravanDaily(herdCol);

      // 4A. Shortfall rollback on taming
      herdCol.resources.raw_food = 2;
      const shortTame = tameLiveFrontierAnimal(herdCol, 'muffalo', herdCol.pawns[0].id);
      check(!shortTame.ok && shortTame.foodConsumed === 0 && herdCol.resources.raw_food === 2, 'Taming with insufficient raw_food must fail cleanly with 0 food deducted');

      // 4B. Skill gate rollback (low-skill pawn trying to tame Thrumbo)
      herdCol.resources.raw_food = 300;
      herdCol.pawns[2].skills.growing = 2;
      const lowSkillTame = tameLiveFrontierAnimal(herdCol, 'thrumbo', herdCol.pawns[2].id);
      check(!lowSkillTame.ok && lowSkillTame.foodConsumed === 0 && herdCol.resources.raw_food === 300, 'Taming Thrumbo below minHandlingSkill 10 must reject with 0 food spent');

      // 4C. Paid taming across all 5 frontier species (Husky, Muffalo, Horse, Warg, Thrumbo)
      const speciesOrder = ['husky', 'muffalo', 'horse', 'warg', 'thrumbo'] as const;
      const tamedIds: Partial<Record<(typeof speciesOrder)[number], string>> = {};
      for (const spId of speciesOrder) {
        const beforeFood = herdCol.resources.raw_food;
        const tRes = tameLiveFrontierAnimal(herdCol, spId, herdCol.pawns[0].id, {
          name: `${ANIMAL_SPECIES_CATALOG[spId].label} Prime`,
          inspiredTaming: true,
        });
        check(
          tRes.ok &&
            tRes.tamed &&
            Boolean(tRes.animalId) &&
            tRes.foodConsumed === ANIMAL_SPECIES_CATALOG[spId].tameFoodCost &&
            herdCol.resources.raw_food === beforeFood - ANIMAL_SPECIES_CATALOG[spId].tameFoodCost,
          `Paid taming of ${spId} must succeed and deduct exact raw_food (${ANIMAL_SPECIES_CATALOG[spId].tameFoodCost})`
        );
        if (tRes.animalId) tamedIds[spId] = tRes.animalId;
      }

      const huskyId = tamedIds.husky!;
      const wargId = tamedIds.warg!;

      // 4D. Obedience prerequisite enforcement (trying Haul before mastering Obedience -> rollback)
      const foodBeforePrereq = herdCol.resources.raw_food;
      const prereqFail = trainLiveColonyAnimal(herdCol, huskyId, 'haul', herdCol.pawns[0].id);
      check(!prereqFail.ok && prereqFail.foodConsumed === 0 && herdCol.resources.raw_food === foodBeforePrereq, 'Training Haul before mastering Obedience must fail with 0 food spent');

      // 4E. Paid training shortfall rollback
      const savedFood = herdCol.resources.raw_food;
      herdCol.resources.raw_food = 0;
      const trainShort = trainLiveColonyAnimal(herdCol, huskyId, 'obedience', herdCol.pawns[0].id);
      check(!trainShort.ok && trainShort.foodConsumed === 0 && herdCol.resources.raw_food === 0, 'Training with 0 raw_food must fail cleanly');
      herdCol.resources.raw_food = savedFood + 200;

      // 4F. Train Husky through Obedience -> Haul & trigger Companion Bond (+5 mood thought!)
      let bondedSeen = getLiveAgriCaravanUiSnapshot(herdCol).animals.some((a) => a.id === huskyId && a.bondedColonistId !== null);
      for (let attempt = 0; attempt < 25; attempt++) {
        const cur = getLiveAgriCaravanUiSnapshot(herdCol).animals.find((a) => a.id === huskyId)!;
        const obMastered = cur.training.obedience >= ANIMAL_TRAINING_CATALOG.obedience.stepsRequired;
        const skill = obMastered ? 'haul' : 'obedience';
        const beforeF = herdCol.resources.raw_food;
        const tr = trainLiveColonyAnimal(herdCol, huskyId, skill, herdCol.pawns[0].id);
        check(
          tr.ok && tr.foodConsumed === ANIMAL_SPECIES_CATALOG.husky.trainFoodCost && herdCol.resources.raw_food === beforeF - ANIMAL_SPECIES_CATALOG.husky.trainFoodCost,
          'Every animal training attempt must deduct real raw_food'
        );
        if (tr.bondedNow) bondedSeen = true;
        const after = getLiveAgriCaravanUiSnapshot(herdCol).animals.find((a) => a.id === huskyId)!;
        if (after.training.haul >= ANIMAL_TRAINING_CATALOG.haul.stepsRequired && bondedSeen) break;
      }
      const trainedHusky = getLiveAgriCaravanUiSnapshot(herdCol).animals.find((a) => a.id === huskyId)!;
      check(
        trainedHusky.masteredLabels.includes('Obedience') && trainedHusky.masteredLabels.includes('Haul'),
        `Husky must master Obedience and Haul (got ${trainedHusky.masteredLabels.join(', ')})`
      );
      check(bondedSeen && trainedHusky.moodBonus === BONDED_ANIMAL_MOOD_BONUS, `Bonded Husky must provide +${BONDED_ANIMAL_MOOD_BONUS} mood bonus`);
      check(
        herdCol.pawns[0].thoughts.some((t) => t.id === 'rw_bonded_animal' && t.moodDelta === BONDED_ANIMAL_MOOD_BONUS),
        'Bonded handler pawn must receive live +5 rw_bonded_animal thought'
      );

      // 4G. High-wildness Warg training decay over unmanaged days
      for (let i = 0; i < 6; i++) {
        trainLiveColonyAnimal(herdCol, wargId, 'obedience', herdCol.pawns[0].id);
      }
      const wargBeforeDecay = getLiveAgriCaravanUiSnapshot(herdCol).animals.find((a) => a.id === wargId)!.training.obedience;
      check(wargBeforeDecay >= 1, 'Warg must gain Obedience training steps before decay test');
      let decaySteps = 0;
      for (let d = 9; d <= 16; d++) {
        herdCol.day = d;
        herdCol.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(herdCol);
        if (r) decaySteps += r.trainingDecayStepsLost;
      }
      const wargAfterDecay = getLiveAgriCaravanUiSnapshot(herdCol).animals.find((a) => a.id === wargId)!.training.obedience;
      check(
        decaySteps >= 1 && wargAfterDecay < wargBeforeDecay,
        `High-wildness Warg must lose training steps when unmanaged (before=${wargBeforeDecay}, after=${wargAfterDecay}, decaySteps=${decaySteps})`
      );

      // 4H. Bonded animal loss -> authentic -8 Bonded Pet Grief thought!
      const lossRes = recordLiveAnimalLoss(herdCol, huskyId, 'raider ambush');
      check(
        lossRes.ok && lossRes.wasBonded && lossRes.moodPenaltyApplied === BONDED_PET_GRIEF_MOOD_PENALTY,
        `Losing bonded Husky must trigger ${BONDED_PET_GRIEF_MOOD_PENALTY} mood grief`
      );
      check(
        herdCol.pawns[0].thoughts.some((t) => t.id === 'rw_bonded_pet_grief' && t.moodDelta === BONDED_PET_GRIEF_MOOD_PENALTY),
        'Losing bonded companion must attach live -8 rw_bonded_pet_grief thought onto bonded pawn'
      );
    }

    // =========================================================================
    // 5. Pack-Animal Caravans (Carry Cap kg, Real Meal + Silver Deductions) & All 6 Quests
    // =========================================================================
    {
      // Mathematical Zero-Arbitrage proof across all 6 Trade Goods
      for (const gid of TRADE_GOOD_IDS) {
        const quote = computeAgriTradeQuote(gid, 40, 20);
        const payout = computeZeroArbitrageTradeRequestPayout(gid, 40);
        check(
          quote.zeroArbitrageSafe && quote.buyUnitPrice > quote.sellUnitPrice && payout < quote.buyTotal,
          `Zero arbitrage must hold for ${gid} (buy=${quote.buyTotal}, sell=${quote.sellTotal}, questPayout=${payout})`
        );
      }

      const { state: carCol } = makeAgriColony(63013, 10, { highSkills: true, crewCount: 7 });
      stepLiveAgriCaravanDaily(carCol);

      // Tame a Muffalo (+75 kg), Horse (+84 kg, +30% speed), and Warg (combat)
      const mufTame = tameLiveFrontierAnimal(carCol, 'muffalo', carCol.pawns[0].id, {
        name: 'Pack Muffalo',
        inspiredTaming: true,
      });
      const horseTame = tameLiveFrontierAnimal(carCol, 'horse', carCol.pawns[0].id, {
        name: 'Swift Steed',
        inspiredTaming: true,
      });
      const wargTame = tameLiveFrontierAnimal(carCol, 'warg', carCol.pawns[0].id, {
        name: 'Fang',
        inspiredTaming: true,
      });
      check(Boolean(mufTame.animalId && horseTame.animalId && wargTame.animalId), 'Pack and war animals tamed for caravan expedition');

      // Train Warg in Obedience + Release Attack
      for (let i = 0; i < 14; i++) {
        const w = getLiveAgriCaravanUiSnapshot(carCol).animals.find((a) => a.id === wargTame.animalId)!;
        const sk = w.training.obedience < ANIMAL_TRAINING_CATALOG.obedience.stepsRequired ? 'obedience' : 'release_attack';
        trainLiveColonyAnimal(carCol, wargTame.animalId!, sk, carCol.pawns[0].id);
      }

      // 5A. Trade Request quest: overweight kg rejection -> atomic rollback -> pack animals succeed -> zero-arbitrage silver credit on return!
      const tradeQ = spawnLiveWorldQuest(carCol, {
        id: 'q_trade_1',
        questType: 'trade_request',
        title: 'Frontier Grain Contract',
        distanceTiles: 4,
        requiredGoodId: 'food',
        requiredGoodQty: 160, // 40 kg of produce + 10 meals (5 kg) = 45 kg > 1 settler (35 kg)!
      });
      check(tradeQ.ok && Boolean(tradeQ.quest), 'Trade Request quest must spawn cleanly');
      carCol.resources.raw_food = 300;
      carCol.resources.meal = 80;
      carCol.resources.silver = 500;

      // Overweight single-settler caravan (45 kg > 35 kg cap) MUST reject with 100% atomic rollback!
      const overRes = dispatchLiveWorldCaravan(carCol, {
        questId: 'q_trade_1',
        colonistCount: 1,
        mealsPacked: 10,
        silverCarried: 50,
        cargoGoodId: 'food',
        cargoGoodQty: 160,
      });
      check(
        !overRes.ok &&
          overRes.totalCargoKg > overRes.maxCarryCapacityKg &&
          carCol.resources.meal === 80 &&
          carCol.resources.silver === 500 &&
          carCol.resources.raw_food === 300,
        `Overweight caravan must reject and rollback 100% of resources (cargo=${overRes.totalCargoKg}/${overRes.maxCarryCapacityKg}kg)`
      );

      // Meal shortfall atomic rollback
      const mealShortRes = dispatchLiveWorldCaravan(carCol, {
        questId: 'q_trade_1',
        colonistCount: 1,
        animalIds: [mufTame.animalId!],
        mealsPacked: 999,
        silverCarried: 25,
        cargoGoodId: 'food',
        cargoGoodQty: 160,
      });
      check(
        !mealShortRes.ok && carCol.resources.meal === 80 && carCol.resources.silver === 500 && carCol.resources.raw_food === 300,
        'Caravan meal shortfall must fail with 100% atomic rollback'
      );

      // Silver shortfall atomic rollback
      const silverShortRes = dispatchLiveWorldCaravan(carCol, {
        questId: 'q_trade_1',
        colonistCount: 1,
        animalIds: [mufTame.animalId!],
        mealsPacked: 12,
        silverCarried: 9999,
        cargoGoodId: 'food',
        cargoGoodQty: 160,
      });
      check(
        !silverShortRes.ok && carCol.resources.meal === 80 && carCol.resources.silver === 500 && carCol.resources.raw_food === 300,
        'Caravan silver shortfall must fail with 100% atomic rollback'
      );

      // Valid Pack-Animal dispatch (1 settler 35kg + Muffalo 75kg + Horse 84kg = 194kg capacity!)
      const dispTrade = dispatchLiveWorldCaravan(carCol, {
        questId: 'q_trade_1',
        colonistCount: 1,
        animalIds: [mufTame.animalId!, horseTame.animalId!],
        mealsPacked: 14,
        silverCarried: 25,
        cargoGoodId: 'food',
        cargoGoodQty: 160,
      });
      check(
        dispTrade.ok &&
          dispTrade.maxCarryCapacityKg === 194 &&
          carCol.resources.meal === 66 &&
          carCol.resources.silver === 475 &&
          carCol.resources.raw_food === 140,
        `Pack-animal caravan must succeed and deduct real meal/silver/cargo (cap=${dispTrade.maxCarryCapacityKg}kg, meal=${carCol.resources.meal}, silver=${carCol.resources.silver}, raw=${carCol.resources.raw_food})`
      );
      check(dispTrade.tilesPerDay > 2.0, `Horse mount must boost caravan overland speed above 2.0 tiles/day (got ${dispTrade.tilesPerDay})`);

      // March to destination -> resolve Trade Request -> march home & deposit silver!
      let arrived = false;
      for (let d = 11; d <= 16; d++) {
        carCol.day = d;
        carCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveAgriCaravanDaily(carCol);
        const cv = getLiveAgriCaravanUiSnapshot(carCol).caravans.find((c) => c.id === dispTrade.caravanId);
        if (cv?.status === 'at_site') {
          arrived = true;
          break;
        }
      }
      check(arrived, 'Dispatched caravan must reach Trade Request destination');

      const resTrade = resolveLiveWorldQuest(carCol, 'q_trade_1', dispTrade.caravanId);
      check(resTrade.ok && resTrade.success && resTrade.goodsDelivered === 160 && resTrade.rewardSilverLoaded > 0, 'Trade Request must settle with zero-arbitrage silver loaded onto pack animals');

      const silverBeforeReturn = carCol.resources.silver;
      let returnedHome = false;
      for (let step = 1; step <= 8; step++) {
        carCol.day += 1;
        carCol.gameTime = carCol.day * SECONDS_PER_DAY;
        const r = stepLiveAgriCaravanDaily(carCol);
        if (r && r.caravansReturned >= 1) {
          returnedHome = true;
          break;
        }
      }
      check(returnedHome && carCol.resources.silver > silverBeforeReturn, `Returning caravan must credit earned silver to s.resources.silver (before=${silverBeforeReturn}, after=${carCol.resources.silver})`);

      // 5B. Remaining 5 Quest Types: item_stash, prisoner_rescue, peace_talks, bandit_camp, ancient_vault (including authentic unnerfed defeat!)
      const combatTypes = ['item_stash', 'prisoner_rescue', 'peace_talks', 'bandit_camp', 'ancient_vault'] as const;
      for (let idx = 0; idx < combatTypes.length; idx++) {
        const qt = combatTypes[idx];
        const { state: qCol } = makeAgriColony(63020 + idx, 10, {
          highSkills: qt !== 'ancient_vault',
          crewCount: 6,
        });
        stepLiveAgriCaravanDaily(qCol);
        const qId = `q_all_${idx}`;
        const spawned = spawnLiveWorldQuest(qCol, {
          id: qId,
          questType: qt,
          distanceTiles: 3,
          // For ancient_vault, intentionally test authentic unnerfed defender victory vs weak solo caravan!
          ...(qt === 'ancient_vault' ? { threatPower: 260 } : {}),
        });
        check(spawned.ok, `Quest type ${qt} must spawn cleanly`);
        const dRes = dispatchLiveWorldCaravan(qCol, {
          questId: qId,
          colonistCount: qt === 'ancient_vault' ? 1 : 3,
          mealsPacked: 16,
        });
        check(dRes.ok, `Caravan for ${qt} must dispatch cleanly`);
        for (let d = 11; d <= 15; d++) {
          qCol.day = d;
          qCol.gameTime = d * SECONDS_PER_DAY;
          stepLiveAgriCaravanDaily(qCol);
          const cv = getLiveAgriCaravanUiSnapshot(qCol).caravans.find((c) => c.id === dRes.caravanId);
          if (cv?.status === 'at_site') break;
        }
        const resolved = resolveLiveWorldQuest(qCol, qId, dRes.caravanId);
        check(resolved.ok && resolved.questType === qt, `Quest type ${qt} must resolve cleanly at site`);
        if (qt === 'ancient_vault') {
          check(
            !resolved.success && resolved.enemyThreatPower === 260,
            `Unnerfed Ancient Vault (260 threat) must repel weak solo caravan (${resolved.caravanCombatPower} power)`
          );
        } else if (qt === 'prisoner_rescue') {
          check(resolved.success && resolved.prisonerRescued, 'Strong strike team must liberate captive in Prisoner Rescue');
        } else if (qt === 'peace_talks') {
          check(resolved.goodwillDelta !== 0, 'Peace Talks must apply real faction goodwill outcome');
        } else {
          check(
            resolved.success && (resolved.rewardSilverLoaded > 0 || resolved.rewardComponentsLoaded > 0),
            `Strong strike team must conquer ${qt} and load real loot`
          );
        }
      }

      // 5C. Verify Suite 238 2-way AI Mind invariant (dialogues.length >= thoughts.length * 2)
      const mind = getLiveAiMindStream(carCol);
      check(
        mind.thoughts.length >= 3 && mind.dialogues.length >= mind.thoughts.length * 2,
        `Every Wave 63 AI Mind thought must emit 2-way report+approval dialogues (thoughts=${mind.thoughts.length}, dialogues=${mind.dialogues.length})`
      );
    }

    // =========================================================================
    // 6. Exact 30Hz === 60Hz Bit-Exact Parity & Defensive Multi-Format Wire Decoding
    // =========================================================================
    {
      const base = makeAgriColony(63030, 8, { withFields: true, withHydroponics: true, powered: true }).state;
      const c30 = structuredClone(base);
      const c60 = structuredClone(base);

      const runHz = (st: GameState, hz: 30 | 60) => {
        const dt = 1 / hz;
        for (let d = 8; d <= 18; d++) {
          st.day = d;
          for (let tick = 0; tick < 3 * hz; tick++) {
            st.gameTime = (d - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24) + tick * dt;
            stepLiveRuntimeBridge(st, dt);
          }
        }
        return {
          agri: JSON.stringify(getLe(st)?.rimworldAgri),
          snap: JSON.stringify(getLiveAgriCaravanUiSnapshot(st)),
          rawFood: st.resources.raw_food,
          med: st.resources.medicine,
          cloth: st.wardrobe?.cloth ?? 0,
        };
      };

      const r30 = runHz(c30, 30);
      const r60 = runHz(c60, 60);
      check(Boolean(r30.agri) && r30.agri === r60.agri, '30Hz === 60Hz parity must match bit-for-bit on rimworldAgri');
      check(r30.snap === r60.snap, '30Hz === 60Hz parity must match bit-for-bit on getLiveAgriCaravanUiSnapshot');
      check(
        r30.rawFood === r60.rawFood && r30.med === r60.med && r30.cloth === r60.cloth,
        '30Hz === 60Hz parity must produce identical harvest deposits'
      );

      // Defensive decoding: JSON string & { v: 1, d, p } wrapper
      const pureState = createAgriTamingCaravanState({
        seed: 6399,
        day: 14,
        plots: [{ id: 'custom_rice', cropId: 'rice', soilType: 'rich_soil', totalTiles: 12 }],
        animals: [{ id: 'dog_1', name: 'Rex', speciesId: 'husky' }],
      });
      const serializedPure = serializeAgriTamingForSave(pureState);
      const strCol = makeAgriColony(63031, 14).state;
      (strCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 14,
        rimworldAgri: serializedPure,
      };
      const strSnap = getLiveAgriCaravanUiSnapshot(strCol);
      check(strSnap.initialized && strSnap.plots.length === 1 && strSnap.animals.length === 1, 'Bridge must defensively decode JSON string wire format');

      const wrapCol = makeAgriColony(63032, 14).state;
      (wrapCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 14,
        rimworldAgri: { v: 1, d: 14, p: JSON.parse(serializedPure) },
      };
      const wrapSnap = getLiveAgriCaravanUiSnapshot(wrapCol);
      check(wrapSnap.initialized && wrapSnap.plots.length === 1 && wrapSnap.animals.length === 1, 'Bridge must defensively decode { p } wrapper wire format');
    }

    // =========================================================================
    // 7. Save Budget (<= 900 B rimworldAgri, World #1 & Exoplanet Day-63 < 9.6 KB,
    //    Day-300 < 9.6 KB, Day-300 Save < 115 KB), Top-Level Dedup & Lossless Reload
    // =========================================================================
    {
      // 7A. Heavy stressed Wave 63 colony round-trip & top-level mirror dedup
      const { state: heavy } = makeAgriColony(63040, 12, {
        withFields: true,
        withHydroponics: true,
        powered: true,
        highSkills: true,
        crewCount: 8,
      });
      stepLiveAgriCaravanDaily(heavy);
      triggerLiveCropBlight(heavy);
      triggerLiveClimateHazard(heavy, 'volcanic_winter', 8);
      for (const sp of ['husky', 'muffalo', 'horse', 'warg', 'thrumbo'] as const) {
        tameLiveFrontierAnimal(heavy, sp, heavy.pawns[0].id, { inspiredTaming: true });
      }
      spawnLiveWorldQuest(heavy, { id: 'q_s1', questType: 'item_stash' });
      spawnLiveWorldQuest(heavy, { id: 'q_s2', questType: 'bandit_camp' });
      spawnLiveWorldQuest(heavy, { id: 'q_s3', questType: 'peace_talks' });
      dispatchLiveWorldCaravan(heavy, { questId: 'q_s1', colonistCount: 2, mealsPacked: 14 });

      const agBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.rimworldAgri));
      maxAgriBytes = Math.max(maxAgriBytes, agBytes);
      check(agBytes <= LIVE_AGRI_CARAVAN_MAX_SAVE_BYTES, `Heavy rimworldAgri payload must stay <= 900 B (got ${agBytes}B)`);

      // Inject stray top-level mirrors to confirm storage.ts deduplicates them
      (heavy as unknown as Record<string, unknown>).wave62RimworldAgri = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave63RimworldAgri = { stray: true };
      (heavy as unknown as Record<string, unknown>).rimworldAgri = { stray: true };

      const beforeReloadSnap = getLiveAgriCaravanUiSnapshot(heavy);
      const serialized = serializeGameState(heavy);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave62RimworldAgri === undefined &&
          parsedRaw.wave63RimworldAgri === undefined &&
          parsedRaw.rimworldAgri === undefined,
        'storage.ts must deduplicate top-level Wave 62/63 rimworldAgri mirrors'
      );
      check(
        Boolean((parsedRaw.livingExpansion as Record<string, unknown>)?.rimworldAgri),
        'storage.ts must persist rimworldAgri strictly inside livingExpansion'
      );

      const reloaded = deserializeGameState(serialized);
      check(Boolean(reloaded), 'deserializeGameState must cleanly restore Wave 63 colony');
      const afterReloadSnap = getLiveAgriCaravanUiSnapshot(reloaded!);
      check(afterReloadSnap.initialized, 'Reloaded colony snapshot must report initialized=true');
      check(
        afterReloadSnap.hazards.length === beforeReloadSnap.hazards.length &&
          afterReloadSnap.caravans.length === beforeReloadSnap.caravans.length,
        'Save/reload must losslessly preserve active hazards and active world caravans'
      );

      // Zero-mutation check on loaded & sparse legacy saves
      const reloadJsonBefore = JSON.stringify(reloaded);
      getLiveAgriCaravanUiSnapshot(reloaded!);
      check(JSON.stringify(reloaded) === reloadJsonBefore, 'getLiveAgriCaravanUiSnapshot must perform ZERO mutations on reloaded state');

      const sparseLegacy = makeAgriColony(63099, 15).state;
      delete (sparseLegacy as unknown as { livingExpansion?: unknown }).livingExpansion;
      const sparseBefore = JSON.stringify(sparseLegacy);
      const sparseSnap = getLiveAgriCaravanUiSnapshot(sparseLegacy);
      check(
        JSON.stringify(sparseLegacy) === sparseBefore && !sparseSnap.initialized && sparseSnap.unlocked,
        'getLiveAgriCaravanUiSnapshot must handle sparse legacy saves safely with zero mutation'
      );

      const slotRes = saveGame(heavy);
      const loadedSlot = slotRes.ok ? loadSaveSlot(heavy.colonyId) : null;
      check(slotRes.ok && Boolean(loadedSlot) && getLiveAgriCaravanUiSnapshot(loadedSlot!).initialized, 'saveGame + loadSaveSlot must restore Wave 63 state cleanly');
      if (heavy.colonyId) deleteSaveSlot(heavy.colonyId);

      // 7B. World #1 Day-61, Day-63 & Day-300 Budgets (< 9.6 KB livingExpansion, < 115 KB save)
      const { state: longCol } = makeAgriColony(63041, 1, {
        withFields: true,
        withHydroponics: true,
        powered: true,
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
      check(world1Day63LeBytes < 9600, `World #1 Day-63 livingExpansion must stay strictly < 9.6 KB (got ${world1Day63LeBytes} B)`);
      check(Boolean(getLe(longCol)?.rimworldAgri), 'World #1 Day-63 must persist livingExpansion.rimworldAgri');

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');
      check(Boolean(compN.rimworldAgri) && Boolean(compA.rimworldAgri), 'compactLivingExpansionMetadata must retain rimworldAgri');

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
          seed: 63042,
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
      check(Boolean(getLe(exo)?.rimworldAgri), 'Exoplanet colony must run Wave 63 agriculture/caravans on Day 8+');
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
      const { state: proseCol } = makeAgriColony(63050, 12, {
        withFields: true,
        withHydroponics: true,
        powered: true,
        highSkills: true,
      });
      stepLiveAgriCaravanDaily(proseCol);
      triggerLiveCropBlight(proseCol);
      quarantineLiveCropBlight(proseCol);
      triggerLiveClimateHazard(proseCol, 'toxic_fallout', 5);
      const t = tameLiveFrontierAnimal(proseCol, 'muffalo', proseCol.pawns[0].id, { inspiredTaming: true });
      if (t.animalId) trainLiveColonyAnimal(proseCol, t.animalId, 'obedience', proseCol.pawns[0].id);
      spawnLiveWorldQuest(proseCol, { id: 'q_prose', questType: 'item_stash' });
      dispatchLiveWorldCaravan(proseCol, { questId: 'q_prose', colonistCount: 2, mealsPacked: 12 });

      const snap = getLiveAgriCaravanUiSnapshot(proseCol);
      const aiStream = getLiveAiMindStream(proseCol);
      const proseStrings: string[] = [
        snap.headline,
        snap.digest.headline,
        snap.digest.climateSummary,
        snap.digest.agricultureSummary,
        snap.digest.livestockSummary,
        snap.digest.caravanQuestSummary,
        ...snap.digest.alerts,
        ...snap.digest.plotLines,
        ...snap.digest.animalLines,
        ...snap.digest.caravanLines,
        ...snap.digest.questLines,
        ...snap.digest.recentChronicle,
        ...snap.hazards.flatMap((h) => [h.label, h.description]),
        ...snap.plots.flatMap((p) => [p.name, p.cropLabel, p.soilLabel]),
        ...snap.animals.flatMap((a) => [a.name, a.speciesLabel, ...a.masteredLabels]),
        ...snap.caravans.flatMap((c) => [c.name, c.statusLabel]),
        ...snap.quests.flatMap((q) => [q.title, q.typeLabel, q.statusLabel]),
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
      check(proseStrings.length >= 25, `Prose audit must inspect >= 25 live UI/Chronicle/AI Mind strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 63 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w63Start = bridgeSrc.indexOf('Wave 63 Track 1 — Live RimWorld Agriculture');
      const w63End = bridgeSrc.indexOf('// Public Entry Points', w63Start);
      const w63Slice = bridgeSrc.slice(w63Start, w63End);
      const forbiddenRng = 'Math.' + 'random';
      check(w63Start > 0 && w63End > w63Start, 'liveRuntimeBridge.ts must contain Wave 63 Track 1 section');
      check(!w63Slice.includes(forbiddenRng), 'Wave 63 section in liveRuntimeBridge.ts must contain 0 non-seeded RNG mentions');

      const bridgeCodeOnly = bridgeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!bridgeCodeOnly.includes(`${forbiddenRng}(`), 'src/game/liveRuntimeBridge.ts must contain 0 non-seeded RNG calls');

      check(assertions >= 110, `Suite must verify >= 110 assertions (got ${assertions})`);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 63 Live Agriculture, Hazards, Animal Training & Pack-Animal Caravans/6 Quests Bridge verified (${assertions} assertions: Day 1-7 zero-touch isolated, Day 8-11 organic hazard silence, Suite 61 care guard, real Soil Fertility + powered Hydroponics+Sun Lamp harvests into raw_food/medicine/wardrobe.cloth, Crop Blight +18%/day spread & 0-freebie quarantine, Toxic Fallout/Volcanic Winter/Cold Snap/Heat Wave, paid 5-species taming & 4-tier training + wildness decay + +5 bond / -8 grief thoughts, pack-animal kg carry cap + atomic meal/silver deductions + all 6 quests zero-arbitrage & unnerfed combat, 2-way AI Mind dialogues, 30Hz===60Hz bit-exact parity, rimworldAgri=${maxAgriBytes}B <=900B, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 le=${day300LeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 non-seeded RNG, 0 raw snake_case)`
      : `Wave 63 Live Agri/Caravan Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave63LiveAgriCaravanBridge.test')) {
  runWave63LiveAgriCaravanBridgeTests().then((r) => {
    if (r.passed) {
      console.log(`PASS wave63LiveAgriCaravanBridge (${r.assertions} assertions) — ${r.summary}`);
    } else {
      console.error(`FAIL wave63LiveAgriCaravanBridge (${r.assertions} assertions) — ${r.summary}`);
      process.exit(1);
    }
  });
}
