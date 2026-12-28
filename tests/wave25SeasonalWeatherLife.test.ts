import {
  chooseUtilityJob,
  getAutumnHarvestUrgencyBonus,
  isSevereWeatherShelterRecommended,
} from '../src/game/ai/utility';
import { isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  getAmbientTemperature,
  getColonyFoodAnalytics,
  getColonyFoodPreservationFactor,
  getColonyPower,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, exportSaveJson, saveCopy } from '../src/game/storage';
import type { GameState, StructureType, Tile } from '../src/game/types';

function makeFixture(seed = 25401): GameState {
  const s = runWithClock({ rng: seed, sequence: 1e7, remainder: 0 }, () =>
    createInitialGameState(
      `Wave25Seasonal-${seed}`,
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = 4;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = 420;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.resources.meal = 18;
  s.resources.raw_food = 12;
  s.resources.wood = 120;
  s.resources.stone = 120;
  s.resources.steel = 120;
  s.resources.medicine = 6;

  // Clear stray map-gen zones, designations, blueprints & structures across the map for clean fixture isolation
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.zone = 'none';
      t.designation = 'none';
      t.blueprint = null;
      t.structure = null;
      t.fire = false;
      t.filth = 0;
      t.cropGrowth = 0;
      delete t.crop;
      if (x >= 10 && x <= 30 && y >= 10 && y <= 26) {
        t.terrain = 'grass';
        t.natural = 'none';
      }
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 12.5 + i,
      y: 18.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 92,
      rest: 92,
      joy: 86,
      social: 85,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      illness: null,
      memories: [],
      thoughts: [],
      lastDecisionTrace: [],
      lastWorkReason: '',
    });
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.growing = 5;
    p.skills.cooking = 5;
    p.skills.medical = 5;
  }
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: StructureType): Tile {
  const t = s.tiles[y][x];
  t.natural = 'none';
  t.blueprint = null;
  t.designation = 'none';
  t.fire = false;
  const maxHp = STRUCTURES[type].maxHp;
  t.structure = { type, hp: maxHp, maxHp };
  markGridDirty(s);
  return t;
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'wood_wall',
  floorType: 'wood_floor' | 'stone_floor' = 'wood_floor'
): { doorX: number; doorY: number; interiorX: number; interiorY: number } {
  const x1 = x0 + w - 1;
  const y1 = y0 + h - 1;
  const doorX = x0;
  const doorY = y0 + Math.floor(h / 2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = s.tiles[y][x];
      t.natural = 'none';
      t.blueprint = null;
      t.designation = 'none';
      t.fire = false;
      t.filth = 0;
      const onEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (onEdge) {
        const st: StructureType = x === doorX && y === doorY ? 'door' : wallType;
        t.terrain = floorType;
        t.structure = { type: st, hp: STRUCTURES[st].maxHp, maxHp: STRUCTURES[st].maxHp };
      } else {
        t.terrain = floorType;
        t.structure = null;
      }
    }
  }
  markGridDirty(s);
  return {
    doorX,
    doorY,
    interiorX: x0 + Math.floor(w / 2),
    interiorY: y0 + Math.floor(h / 2),
  };
}

function setWeather(s: GameState, weatherType: string): void {
  (s.weather as { type: string; endsAt: number }).type = weatherType;
  s.weather.endsAt = s.gameTime + 600;
}

export function runWave25SeasonalWeatherLifeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave25SeasonalWeatherLife: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. isSevereWeatherShelterRecommended — Pure Read-Only Matrix
  // =========================================================================
  {
    const s = makeFixture(25401);
    const room = buildEnclosedRoom(s, 18, 16, 5, 5, 'wood_wall', 'wood_floor');
    const pawn = s.pawns[0];
    pawn.x = 14.5;
    pawn.y = 18.5; // outdoors

    // Clear weather -> false
    setWeather(s, 'clear');
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Clear weather must NOT recommend severe-weather shelter'
    );

    // Ordinary rain -> false (rain uses lighter fallback, not severe weather)
    setWeather(s, 'rain');
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Plain rain must NOT trigger severe-weather shelter recommendation'
    );

    // Severe weather outdoors undrafted healthy -> true for storm, cold_snap, heatwave, heat_wave
    for (const w of ['storm', 'cold_snap', 'heatwave', 'heat_wave']) {
      setWeather(s, w);
      check(
        isSevereWeatherShelterRecommended(s, pawn),
        `Outdoor undrafted colonist must be recommended shelter during ${w}`
      );
    }

    // Already indoors -> false
    setWeather(s, 'storm');
    pawn.x = room.interiorX + 0.5;
    pawn.y = room.interiorY + 0.5;
    check(isTileEnclosed(s, pawn.x, pawn.y), 'Fixture interior tile must be enclosed');
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Already-indoor colonist must NOT be recommended shelter again'
    );

    // Move back outdoors & check drafted / emergency overrides
    pawn.x = 14.5;
    pawn.y = 18.5;

    // Drafted combat -> false
    pawn.drafted = true;
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Drafted colonist must NOT be recommended shelter'
    );
    pawn.drafted = false;

    // Starvation emergency -> false
    pawn.food = 12;
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Starving colonist (food <= 18) must prioritize eating over shelter'
    );
    pawn.food = 92;

    // Self-bleeding emergency -> false
    pawn.bleeding = 0.6;
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Actively bleeding colonist must prioritize self-tend/care over shelter'
    );
    pawn.bleeding = 0;

    // Medical triage emergency (downed ally & doctor) -> false
    const ally = s.pawns[1];
    ally.downed = true;
    ally.bleeding = 0.8;
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Doctor with a downed/bleeding ally must NOT shelter instead of triage/rescue'
    );
    ally.downed = false;
    ally.bleeding = 0;

    // Active fire emergency -> false
    s.tiles[18][16].fire = true;
    markGridDirty(s);
    check(
      !isSevereWeatherShelterRecommended(s, pawn),
      'Active fire must override severe-weather shelter recommendation'
    );
    s.tiles[18][16].fire = false;
    markGridDirty(s);

    // Pure read-only check: calling isSevereWeatherShelterRecommended must not mutate state or pawn
    setWeather(s, 'storm');
    const roBefore = JSON.stringify({ weather: s.weather, res: s.resources, pawn });
    const roResult = isSevereWeatherShelterRecommended(s, pawn);
    const roAfter = JSON.stringify({ weather: s.weather, res: s.resources, pawn });
    check(
      roResult === true && roBefore === roAfter,
      'isSevereWeatherShelterRecommended must be strictly read-only'
    );
  }

  // =========================================================================
  // 2. Outdoor Undrafted Colonist Chooses Indoor Shelter During Storm / Cold Snap / Heat Wave
  //    While Critical Fire / Medical / Starvation Jobs Still Win
  // =========================================================================
  {
    const s = makeFixture(25402);
    const room = buildEnclosedRoom(s, 18, 16, 5, 5, 'stone_wall', 'stone_floor');
    placeStructure(s, room.interiorX + 1, room.interiorY, 'heater');
    placeStructure(s, 25, 16, 'solar_panel');
    // Outdoor campfire & horseshoe pin so there are tempting outdoor leisure spots
    placeStructure(s, 13, 16, 'campfire');
    placeStructure(s, 13, 20, 'horseshoe_pin');

    const pawn = s.pawns[0];
    pawn.x = 14.5;
    pawn.y = 18.5;
    pawn.joy = 62; // tempted by leisure, but severe weather should steer indoors

    // 2a. Storm -> chooses indoor shelter near warm heater over outdoor campfire/horseshoes/idle
    setWeather(s, 'storm');
    const stormTemp = getAmbientTemperature(s);
    const stormPicked = chooseUtilityJob(s, pawn, stormTemp, getColonyPower(s).powered);
    check(stormPicked, 'Outdoor colonist must pick a job during storm');
    check(
      pawn.job.type === 'shelter',
      `Storm outdoor colonist must choose indoor shelter (got ${pawn.job.type}: ${pawn.job.label})`
    );
    check(
      pawn.job.targetX !== undefined &&
        pawn.job.targetY !== undefined &&
        isTileEnclosed(s, pawn.job.targetX, pawn.job.targetY),
      'Storm shelter destination must be inside the enclosed room'
    );
    check(
      (pawn.lastWorkReason ?? '').toLowerCase().includes('storm') &&
        (pawn.lastWorkReason ?? '').toLowerCase().includes('heater'),
      `Inspector AI Why must explain storm shelter near heater (got: ${pawn.lastWorkReason})`
    );

    // 2b. Cold snap (spring noon ~8°C so warm_up doesn't fire; shelter itself wins & targets warm room)
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    setWeather(s, 'cold_snap');
    const coldTemp = getAmbientTemperature(s);
    const coldPicked = chooseUtilityJob(s, pawn, coldTemp, getColonyPower(s).powered);
    check(coldPicked, 'Outdoor colonist must pick a job during cold_snap');
    check(
      pawn.job.type === 'shelter' || pawn.job.type === 'warm_up',
      `Cold snap outdoor colonist must shelter/warm indoors (got ${pawn.job.type}: ${pawn.job.label})`
    );
    check(
      pawn.job.targetX !== undefined &&
        pawn.job.targetY !== undefined &&
        isTileEnclosed(s, pawn.job.targetX, pawn.job.targetY),
      'Cold snap shelter destination must be inside the enclosed room'
    );

    // 2c. Heat wave -> prefers indoor room with powered cooler
    const coolRoom = buildEnclosedRoom(s, 18, 22, 5, 5, 'stone_wall', 'stone_floor');
    placeStructure(s, coolRoom.interiorX, coolRoom.interiorY, 'cooler');
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    setWeather(s, 'heat_wave');
    const heatTemp = getAmbientTemperature(s);
    const heatPicked = chooseUtilityJob(s, pawn, heatTemp, getColonyPower(s).powered);
    check(heatPicked && pawn.job.type === 'shelter', `Heat wave colonist must seek indoor shelter (got ${pawn.job.type})`);
    check(
      (pawn.lastWorkReason ?? '').toLowerCase().includes('cooler'),
      `Heat wave shelter AI Why must prefer powered indoor cooler (got: ${pawn.lastWorkReason})`
    );

    // 2d. Critical Firefighting MUST beat severe-weather shelter
    setWeather(s, 'storm');
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    s.tiles[18][16].fire = true;
    markGridDirty(s);
    chooseUtilityJob(s, pawn, getAmbientTemperature(s), getColonyPower(s).powered);
    check(
      pawn.job.type === 'firefight',
      `Active fire must beat storm shelter (got ${pawn.job.type})`
    );
    s.tiles[18][16].fire = false;
    markGridDirty(s);

    // 2e. Critical Medical Rescue MUST beat severe-weather shelter
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    const patient = s.pawns[1];
    patient.x = 15.5;
    patient.y = 18.5;
    patient.downed = true;
    patient.bleeding = 1.2;
    patient.hp = 25;
    chooseUtilityJob(s, pawn, getAmbientTemperature(s), getColonyPower(s).powered);
    check(
      pawn.job.type === 'rescue' || pawn.job.type === 'tend',
      `Medical triage/rescue must beat storm shelter (got ${pawn.job.type})`
    );
    patient.downed = false;
    patient.bleeding = 0;
    patient.hp = patient.maxHp;

    // 2f. Critical Starvation Eating MUST beat severe-weather shelter
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    pawn.food = 10;
    chooseUtilityJob(s, pawn, getAmbientTemperature(s), getColonyPower(s).powered);
    check(
      pawn.job.type === 'eat',
      `Starvation eating must beat storm shelter (got ${pawn.job.type})`
    );
    pawn.food = 92;
  }

  // =========================================================================
  // 3. Autumn Harvest Urgency Lift vs Spring Baseline (Mature Crops)
  // =========================================================================
  {
    const sSpring = makeFixture(25403);
    sSpring.season = 'spring';
    // Plant 6 mature rice crops at (15..17, 15..16)
    for (let y = 15; y <= 16; y++) {
      for (let x = 15; x <= 17; x++) {
        const t = sSpring.tiles[y][x];
        t.zone = 'grow';
        t.natural = 'crop_rice';
        t.crop = 'rice';
        t.cropGrowth = 1.0;
      }
    }
    markGridDirty(sSpring);

    const sAutumn = structuredClone(sSpring);
    sAutumn.season = 'autumn';
    markGridDirty(sAutumn);

    const springBonus = getAutumnHarvestUrgencyBonus(sSpring);
    const autumnBonus = getAutumnHarvestUrgencyBonus(sAutumn);
    check(springBonus === 0, `Spring harvest urgency bonus must be 0 (got ${springBonus})`);
    check(
      autumnBonus >= 6 && autumnBonus <= 10,
      `Autumn harvest urgency bonus with 6 mature crops must be +6..+10 (got ${autumnBonus})`
    );

    // Without mature crops, autumn bonus is 0
    const sAutumnImmature = structuredClone(sAutumn);
    for (let y = 15; y <= 16; y++) {
      for (let x = 15; x <= 17; x++) {
        sAutumnImmature.tiles[y][x].cropGrowth = 0.4;
      }
    }
    markGridDirty(sAutumnImmature);
    check(
      getAutumnHarvestUrgencyBonus(sAutumnImmature) === 0,
      'Autumn bonus must be 0 when no mature crops stand in field'
    );

    // Compare actual utility decision trace score between spring and autumn on identical fixtures
    const pSpring = sSpring.pawns[0];
    const pAutumn = sAutumn.pawns[0];
    pSpring.x = 14.5;
    pSpring.y = 16.5;
    pAutumn.x = 14.5;
    pAutumn.y = 16.5;

    chooseUtilityJob(sSpring, pSpring, 18, false);
    chooseUtilityJob(sAutumn, pAutumn, 15, false);
    const springTrace = pSpring.lastDecisionTrace?.find((e) => e.jobType === 'harvest');
    const autumnTrace = pAutumn.lastDecisionTrace?.find((e) => e.jobType === 'harvest');
    check(
      pSpring.job.type === 'harvest' && pAutumn.job.type === 'harvest',
      `Both spring and autumn growers should harvest mature crops (spring=${pSpring.job.type}, autumn=${pAutumn.job.type})`
    );
    check(
      springTrace !== undefined && autumnTrace !== undefined && autumnTrace.score >= springTrace.score + 6,
      `Autumn harvest score (${autumnTrace?.score}) must lift clearly above spring baseline (${springTrace?.score})`
    );
    check(
      (autumnTrace?.reason ?? '').toLowerCase().includes('autumn harvest urgency'),
      `Autumn harvest trace must surface winter-prep reason (got: ${autumnTrace?.reason})`
    );

    // Deterministic parity check: identical rerun yields identical trace score
    const sAutumnRepeat = structuredClone(sSpring);
    sAutumnRepeat.season = 'autumn';
    markGridDirty(sAutumnRepeat);
    const pRepeat = sAutumnRepeat.pawns[0];
    pRepeat.x = 14.5;
    pRepeat.y = 16.5;
    chooseUtilityJob(sAutumnRepeat, pRepeat, 15, false);
    check(
      pRepeat.lastDecisionTrace?.[0]?.score === autumnTrace?.score &&
        pRepeat.job.targetX === pAutumn.job.targetX &&
        pRepeat.job.targetY === pAutumn.job.targetY,
      'Autumn harvest utility decision must be 100% deterministic'
    );
  }

  // =========================================================================
  // 4. getColonyFoodPreservationFactor — Baseline vs Powered Cooler / Enclosed Cellar / Indoor Shelf
  //    + Zero Free Food Invariant & Save Size < 120 KB
  // =========================================================================
  {
    const s = makeFixture(25404);
    const mealStart = s.resources.meal;
    const rawStart = s.resources.raw_food;

    // 4a. Baseline (no cooler, no indoor shelf, no cold cellar) -> 1.0
    check(
      getColonyFoodPreservationFactor(s) === 1.0,
      `Baseline colony without cooler/cellar must have preservation factor 1.0 (got ${getColonyFoodPreservationFactor(s)})`
    );
    const baseAnalytics = getColonyFoodAnalytics(s);
    check(
      baseAnalytics.preservationFactor === 1.0 && baseAnalytics.shelfLifeMultiplier === 1,
      `Baseline food analytics must report factor=1.0, mult=1 (got ${baseAnalytics.preservationFactor}, ${baseAnalytics.shelfLifeMultiplier})`
    );

    // 4b. Outdoor shelf (not enclosed) -> still 1.0
    placeStructure(s, 14, 14, 'shelf');
    check(
      getColonyFoodPreservationFactor(s) === 1.0,
      'Outdoor unenclosed shelf must stay at baseline 1.0'
    );
    s.tiles[14][14].structure = null;
    markGridDirty(s);

    // 4c. Unpowered cooler -> still 1.0
    placeStructure(s, 14, 15, 'cooler');
    check(
      !getColonyPower(s).powered && getColonyFoodPreservationFactor(s) === 1.0,
      'Unpowered cooler must NOT grant preservation bonus'
    );

    // 4d. Operational powered cooler -> 0.55 (~1.82x shelf life)
    placeStructure(s, 15, 15, 'solar_panel');
    s.hour = 12;
    check(
      getColonyPower(s).powered && getColonyFoodPreservationFactor(s) === 0.55,
      `Operational powered cooler must yield 0.55 preservation factor (got ${getColonyFoodPreservationFactor(s)})`
    );
    const cooledAnalytics = getColonyFoodAnalytics(s);
    check(
      cooledAnalytics.preservationFactor === 0.55 && cooledAnalytics.shelfLifeMultiplier === 1.82,
      `Cooled analytics must report 0.55 / 1.82x (got ${cooledAnalytics.preservationFactor} / ${cooledAnalytics.shelfLifeMultiplier})`
    );

    // 4e. Solar flare cuts cooler power -> returns to 1.0 when no cellar/indoor shelf exists
    setWeather(s, 'solar_flare');
    check(
      getColonyFoodPreservationFactor(s) === 1.0,
      'Solar flare cutting cooler power must revert preservation factor to 1.0 without passive cellar'
    );
    setWeather(s, 'clear');
    s.tiles[14][15].structure = null;
    s.tiles[15][15].structure = null;
    markGridDirty(s);

    // 4f. Enclosed bare wood bedroom (non-storage, no shelf/cooler) -> still 1.0
    const bedRoom = buildEnclosedRoom(s, 18, 12, 4, 4, 'wood_wall', 'wood_floor');
    placeStructure(s, bedRoom.interiorX, bedRoom.interiorY, 'bed');
    check(
      getColonyFoodPreservationFactor(s) === 1.0,
      'Enclosed wood bedroom without shelf/cooler/cellar must stay at 1.0'
    );

    // 4g. Enclosed stone cellar room with stockpile (passive, zero power!) -> 0.55
    const cellar = buildEnclosedRoom(s, 18, 18, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[cellar.interiorY][cellar.interiorX].zone = 'stockpile';
    markGridDirty(s);
    check(
      getColonyFoodPreservationFactor(s) === 0.55,
      `Enclosed stone cellar stockroom must yield 0.55 preservation factor without power (got ${getColonyFoodPreservationFactor(s)})`
    );

    // 4h. Enclosed wood stockroom with indoor shelf (passive, zero power!) -> 0.55
    const sShelf = makeFixture(25405);
    const pantry = buildEnclosedRoom(sShelf, 18, 18, 4, 4, 'wood_wall', 'wood_floor');
    placeStructure(sShelf, pantry.interiorX, pantry.interiorY, 'shelf');
    check(
      getColonyFoodPreservationFactor(sShelf) === 0.55,
      `Enclosed indoor shelf stockroom must yield 0.55 preservation factor (got ${getColonyFoodPreservationFactor(sShelf)})`
    );

    // 4i. Zero free food invariant (read-only queries & live simulation ticks with cold cellar)
    check(
      s.resources.meal === mealStart && s.resources.raw_food === rawStart,
      'Preservation checks must NEVER create or mutate food resources'
    );
    const mealBeforeSim = s.resources.meal;
    const rawBeforeSim = s.resources.raw_food;
    runWithClock({ rng: 25499, sequence: 2e7, remainder: 0 }, () => {
      for (let i = 0; i < 40; i++) {
        stepSimulation(s, 0.25);
      }
    });
    check(
      s.resources.meal <= mealBeforeSim && s.resources.raw_food <= rawBeforeSim,
      `Cold-chain preservation must NEVER fabricate free food during simulation (meal ${mealBeforeSim}->${s.resources.meal}, raw ${rawBeforeSim}->${s.resources.raw_food})`
    );

    // 4j. Compact save size invariant (< 120 KB)
    const saved = saveCopy(s);
    check(saved.result.ok && Boolean(saved.copy.colonyId), 'Save copy succeeded');
    const json = exportSaveJson(saved.copy.colonyId!) ?? '';
    deleteSaveSlot(saved.copy.colonyId!);
    const saveBytes = Buffer.byteLength(json, 'utf8');
    check(
      saveBytes > 0 && saveBytes < 120 * 1024,
      `Save JSON must stay strictly under 120 KB (got ${(saveBytes / 1024).toFixed(1)} KB)`
    );
  }

  return {
    assertions,
    detail:
      'Wave 25 Seasonal Weather Life: isSevereWeatherShelterRecommended matrix, storm/cold_snap/heat_wave indoor shelter seeking with warm/cool fixture priority & emergency overrides, autumn mature-crop harvest urgency lift, cold-chain getColonyFoodPreservationFactor (1.0 baseline vs 0.55 powered cooler / stone cellar / indoor shelf), zero free food, deterministic parity & <120 KB save',
  };
}
