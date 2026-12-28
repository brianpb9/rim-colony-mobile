import { getColonyIndex, getRoomAt } from '../colonyIndex';
import { addAlert, getAmbientTemperature } from '../engine';
import { isAtCamp } from '../character/journey';
import { clothStock, saveStraw } from '../character/wardrobe';
import type { GameState, Pawn } from '../types';
import { announce } from '../world/campNews';
import { registerLivingWorldDailyHook } from '../world/livingWorld';

// ============================================================================
// Livestock, Pet Husbandry & Wildlife Pressure on Food Security (RF-239)
// ============================================================================

export type AnimalSpecies = 'goat' | 'sheep' | 'chicken' | 'muffalo' | 'pet_dog';
export type PurchasableLivestockSpecies = 'goat' | 'sheep' | 'chicken' | 'muffalo';
export type AnimalKind = 'livestock' | 'pet';
export type AnimalSex = 'female' | 'male';

export const MAX_LIVESTOCK_HERD = 14;

export const LIVESTOCK_PURCHASE_PRICES: Record<'goat' | 'sheep' | 'chicken' | 'muffalo', number> = {
  chicken: 30,
  goat: 65,
  sheep: 75,
  muffalo: 120,
};

const LIVESTOCK_DEFAULT_NAMES: Record<PurchasableLivestockSpecies, readonly string[]> = {
  chicken: ['Pip', 'Speckle', 'Clover', 'Amber', 'Biscuit', 'Henny', 'Pebble', 'Buttercup'],
  goat: ['Bramble', 'Thistle', 'Nutmeg', 'Hazel', 'Juniper', 'Barley', 'Oat', 'Sorrel'],
  sheep: ['Fleece', 'Woolly', 'Cloud', 'Mallow', 'Willow', 'Cotton', 'Meadow', 'Linen'],
  muffalo: ['Drift', 'Tundra', 'Glacier', 'Frost', 'Boreal', 'Summit', 'Atlas', 'Kodiak'],
};

export interface SpeciesProfile {
  species: AnimalSpecies;
  label: string;
  kind: AnimalKind;
  dailyFeedUnits: number;
  canGraze: boolean;
  minComfortableTempC: number;
  maxComfortableTempC: number;
  adultAgeDays: number;
  gestationDays: number;
  breedingCooldownDays: number;
  yieldKind: 'milk' | 'wool' | 'eggs' | 'milk_and_wool' | 'companionship';
  yieldCycleDays: number;
  milkOrEggAmount: number;
  woolAmount: number;
  moodAuraBonus: number;
}

export const LIVESTOCK_SPECIES: Record<AnimalSpecies, SpeciesProfile> = {
  goat: {
    species: 'goat',
    label: 'Frontier Goat',
    kind: 'livestock',
    dailyFeedUnits: 1.4,
    canGraze: true,
    minComfortableTempC: -8,
    maxComfortableTempC: 38,
    adultAgeDays: 4,
    gestationDays: 3,
    breedingCooldownDays: 4,
    yieldKind: 'milk',
    yieldCycleDays: 1.5,
    milkOrEggAmount: 3,
    woolAmount: 0,
    moodAuraBonus: 0,
  },
  sheep: {
    species: 'sheep',
    label: 'Highland Sheep',
    kind: 'livestock',
    dailyFeedUnits: 1.5,
    canGraze: true,
    minComfortableTempC: -14,
    maxComfortableTempC: 32,
    adultAgeDays: 4,
    gestationDays: 3,
    breedingCooldownDays: 4,
    yieldKind: 'wool',
    yieldCycleDays: 2.0,
    milkOrEggAmount: 0,
    woolAmount: 3,
    moodAuraBonus: 0,
  },
  chicken: {
    species: 'chicken',
    label: 'Coop Hen',
    kind: 'livestock',
    dailyFeedUnits: 0.65,
    canGraze: true,
    minComfortableTempC: 2,
    maxComfortableTempC: 35,
    adultAgeDays: 2,
    gestationDays: 1.5,
    breedingCooldownDays: 2.5,
    yieldKind: 'eggs',
    yieldCycleDays: 1.0,
    milkOrEggAmount: 2,
    woolAmount: 0,
    moodAuraBonus: 0,
  },
  muffalo: {
    species: 'muffalo',
    label: 'Drift Muffalo',
    kind: 'livestock',
    dailyFeedUnits: 2.4,
    canGraze: true,
    minComfortableTempC: -22,
    maxComfortableTempC: 30,
    adultAgeDays: 6,
    gestationDays: 4,
    breedingCooldownDays: 5,
    yieldKind: 'milk_and_wool',
    yieldCycleDays: 2.2,
    milkOrEggAmount: 4,
    woolAmount: 3,
    moodAuraBonus: 1,
  },
  pet_dog: {
    species: 'pet_dog',
    label: 'Camp Dog',
    kind: 'pet',
    dailyFeedUnits: 1.0,
    canGraze: false,
    minComfortableTempC: -5,
    maxComfortableTempC: 36,
    adultAgeDays: 3,
    gestationDays: 3,
    breedingCooldownDays: 6,
    yieldKind: 'companionship',
    yieldCycleDays: 1.0,
    milkOrEggAmount: 0,
    woolAmount: 0,
    moodAuraBonus: 5,
  },
};

export interface AnimalPen {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  roofed: boolean;
  fenced: boolean;
  capacity: number;
}

export interface AnimalRecord {
  id: string;
  name: string;
  species: AnimalSpecies;
  kind: AnimalKind;
  sex: AnimalSex;
  ageDays: number;
  isAdult: boolean;
  /** 0 (starving) .. 100 (full) */
  hunger: number;
  /** 0 (dead) .. 100 (healthy) */
  health: number;
  /** 0 (neglected) .. 100 (well-tended) */
  care: number;
  sheltered: boolean;
  penId?: string;
  x: number;
  y: number;
  bondedPawnId?: string;
  parentIds?: [string, string];
  pregnantUntilDay: number | null;
  mateId?: string | null;
  breedingCooldownUntilDay: number;
  /** 0..100 toward next milk/wool/egg harvest */
  yieldProgress: number;
  starvingDays: number;
  dead: boolean;
  causeOfDeath?: string;
}

export interface AnimalHusbandryTotals {
  milkProduced: number;
  eggsProduced: number;
  woolProduced: number;
  birthsCount: number;
  deathsCount: number;
  feedConsumed: number;
  grazedUnits: number;
  cropTilesDamagedByWildlife: number;
}

export interface AnimalHusbandryState {
  version: 1;
  serial: number;
  fodderStock: number;
  woolReserve: number;
  animals: AnimalRecord[];
  pens: AnimalPen[];
  totals: AnimalHusbandryTotals;
  lastStepDay: number;
}

declare module '../types' {
  interface GameState {
    animalHusbandry?: AnimalHusbandryState;
  }
}

export interface WildlifePressureReport {
  grazerCount: number;
  predatorCount: number;
  exposedCropTiles: number;
  shelteredCropTiles: number;
  unshelteredLivestockCount: number;
  pressureScore: number; // 0..100
  pressureLevel: 'low' | 'moderate' | 'high' | 'critical';
  estimatedCropLossPerDay: number; // fractional crop growth lost across exposed plots per day
  livestockPredationRisk: number; // 0..1 daily risk
  foodSecurityImpact: 'stable' | 'strained' | 'threatened';
  dailyFeedDemand: number;
  daysOfFeedRemaining: number;
  projectedDailyFoodYield: number;
  projectedNetFoodPerDay: number;
  mitigations: string[];
  summary: string;
}

export interface HusbandryStepResult {
  dtDays: number;
  feedUsedFromFodder: number;
  feedUsedFromRawFood: number;
  grazedUnits: number;
  hungryAnimalIds: string[];
  unshelteredAnimalIds: string[];
  harvestedMilk: number;
  harvestedEggs: number;
  harvestedWool: number;
  convertedCloth?: number;
  newbornIds: string[];
  deceasedIds: string[];
  cropDamageEvents: number;
  petMoodBonus: number;
  wildlifePressure: WildlifePressureReport;
}

export interface BuyLivestockResult {
  ok: boolean;
  animal?: AnimalRecord;
  pen?: AnimalPen;
  costSilver: number;
  reason: string;
}

export interface LivestockRanchAnimalSummary {
  id: string;
  name: string;
  species: AnimalSpecies;
  speciesLabel: string;
  kind: AnimalKind;
  sex: AnimalSex;
  isAdult: boolean;
  hunger: number;
  health: number;
  care: number;
  sheltered: boolean;
  penId?: string;
  x: number;
  y: number;
  yieldKind: SpeciesProfile['yieldKind'];
}

export interface LivestockRanchSummary {
  animals: LivestockRanchAnimalSummary[];
  livestockCount: number;
  maxLivestockCap: number;
  pensCount: number;
  shelteredCount: number;
  fodderStock: number;
  dailyMilkEggs: number;
  dailyWool: number;
  petMoodBonus: number;
  prices: Record<PurchasableLivestockSpecies, number>;
}

export function createAnimalHusbandryState(): AnimalHusbandryState {
  return {
    version: 1,
    serial: 0,
    fodderStock: 0,
    woolReserve: 0,
    animals: [],
    pens: [],
    totals: {
      milkProduced: 0,
      eggsProduced: 0,
      woolProduced: 0,
      birthsCount: 0,
      deathsCount: 0,
      feedConsumed: 0,
      grazedUnits: 0,
      cropTilesDamagedByWildlife: 0,
    },
    lastStepDay: 1,
  };
}

export function getAnimalHusbandryState(state: GameState): AnimalHusbandryState {
  if (!state.animalHusbandry || state.animalHusbandry.version !== 1) {
    state.animalHusbandry = createAnimalHusbandryState();
    state.animalHusbandry.lastStepDay = state.day;
  }
  return state.animalHusbandry;
}

export function addFodderStock(state: GameState, amount: number): number {
  const h = getAnimalHusbandryState(state);
  if (Number.isFinite(amount) && amount > 0) {
    h.fodderStock = Number((h.fodderStock + amount).toFixed(2));
  }
  return h.fodderStock;
}

export function registerAnimalPen(state: GameState, pen: AnimalPen): AnimalPen {
  const h = getAnimalHusbandryState(state);
  const existingIdx = h.pens.findIndex((p) => p.id === pen.id);
  const clean: AnimalPen = {
    id: pen.id,
    label: pen.label,
    x: Math.floor(pen.x),
    y: Math.floor(pen.y),
    width: Math.max(1, Math.floor(pen.width)),
    height: Math.max(1, Math.floor(pen.height)),
    roofed: Boolean(pen.roofed),
    fenced: Boolean(pen.fenced),
    capacity: Math.max(1, Math.floor(pen.capacity)),
  };
  if (existingIdx >= 0) {
    h.pens[existingIdx] = clean;
  } else {
    h.pens.push(clean);
  }
  return clean;
}

export function addAnimalToColony(
  state: GameState,
  input: {
    id?: string;
    name: string;
    species: AnimalSpecies;
    sex?: AnimalSex;
    ageDays?: number;
    x?: number;
    y?: number;
    penId?: string;
    bondedPawnId?: string;
    hunger?: number;
    health?: number;
    care?: number;
  }
): AnimalRecord {
  const h = getAnimalHusbandryState(state);
  const profile = LIVESTOCK_SPECIES[input.species];
  const id = input.id ?? `animal-${++h.serial}`;
  const existing = h.animals.find((a) => a.id === id);
  if (existing) return existing;

  const anchorX = input.x ?? state.landing?.x ?? Math.floor(state.width / 2);
  const anchorY = input.y ?? state.landing?.y ?? Math.floor(state.height / 2);
  const ageDays = Math.max(0, input.ageDays ?? profile.adultAgeDays);
  const sex: AnimalSex = input.sex ?? (h.serial % 2 === 0 ? 'female' : 'male');

  const record: AnimalRecord = {
    id,
    name: input.name,
    species: input.species,
    kind: profile.kind,
    sex,
    ageDays,
    isAdult: ageDays >= profile.adultAgeDays,
    hunger: Math.max(0, Math.min(100, input.hunger ?? 85)),
    health: Math.max(1, Math.min(100, input.health ?? 100)),
    care: Math.max(0, Math.min(100, input.care ?? 75)),
    sheltered: isAnimalSheltered(state, anchorX, anchorY, input.penId),
    penId: input.penId,
    x: anchorX,
    y: anchorY,
    bondedPawnId: input.bondedPawnId,
    pregnantUntilDay: null,
    mateId: null,
    breedingCooldownUntilDay: 0,
    yieldProgress: 0,
    starvingDays: 0,
    dead: false,
  };
  h.animals.push(record);
  return record;
}

/**
 * Syncs existing colony pet pawns (like Rex) from `state.pawns` into husbandry tracking.
 */
export function syncColonyPets(state: GameState): AnimalRecord[] {
  const h = getAnimalHusbandryState(state);
  const synced: AnimalRecord[] = [];
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'pet' || pawn.dead) continue;
    const id = `pet-${pawn.id}`;
    let rec = h.animals.find((a) => a.id === id);
    const bondedOwner = state.pawns.find((c) => c.faction === 'colony' && !c.dead && c.bondedPetId === pawn.id);
    if (!rec) {
      rec = addAnimalToColony(state, {
        id,
        name: pawn.name,
        species: 'pet_dog',
        sex: 'male',
        ageDays: 4,
        x: Math.floor(pawn.x),
        y: Math.floor(pawn.y),
        bondedPawnId: bondedOwner?.id,
        hunger: pawn.food,
        health: Math.round((pawn.hp / Math.max(1, pawn.maxHp)) * 100),
        care: 80,
      });
    } else {
      rec.x = Math.floor(pawn.x);
      rec.y = Math.floor(pawn.y);
      rec.bondedPawnId = bondedOwner?.id ?? rec.bondedPawnId;
      rec.sheltered = isAnimalSheltered(state, rec.x, rec.y, rec.penId);
    }
    synced.push(rec);
  }
  return synced;
}

export function isAnimalSheltered(
  state: GameState,
  x: number,
  y: number,
  penId?: string
): boolean {
  if (getRoomAt(state, x, y) !== null) return true;
  const pens = state.animalHusbandry?.pens ?? [];
  for (const pen of pens) {
    if (penId && pen.id === penId && pen.roofed) return true;
    if (
      pen.roofed &&
      x >= pen.x &&
      x < pen.x + pen.width &&
      y >= pen.y &&
      y < pen.y + pen.height
    ) {
      return true;
    }
  }
  return false;
}

function isAnimalFenced(state: GameState, animal: AnimalRecord): boolean {
  if (animal.sheltered) return true;
  const pens = state.animalHusbandry?.pens ?? [];
  for (const pen of pens) {
    if (!pen.fenced) continue;
    if (animal.penId && pen.id === animal.penId) return true;
    if (
      animal.x >= pen.x &&
      animal.x < pen.x + pen.width &&
      animal.y >= pen.y &&
      animal.y < pen.y + pen.height
    ) {
      return true;
    }
  }
  return false;
}

function countAvailablePastureTiles(state: GameState): number {
  if (state.season === 'winter' || state.weather.type === 'cold_snap') return 0;
  let grassTiles = 0;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.width; x++) {
      const t = row[x];
      if ((t.terrain === 'grass' || t.terrain === 'rich_soil') && !t.structure && t.zone === 'none') {
        grassTiles++;
      }
    }
  }
  return grassTiles;
}

export function tendAnimal(
  state: GameState,
  animalId: string,
  handlerPawnId: string
): { ok: boolean; animal?: AnimalRecord; careGain: number; healthGain: number; reason: string } {
  const h = getAnimalHusbandryState(state);
  const animal = h.animals.find((a) => a.id === animalId && !a.dead);
  if (!animal) return { ok: false, careGain: 0, healthGain: 0, reason: 'Animal not found or deceased.' };

  const handler: Pawn | undefined = state.pawns.find(
    (p) => p.id === handlerPawnId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  if (!handler) {
    return { ok: false, animal, careGain: 0, healthGain: 0, reason: 'Handler must be an active colony pawn at camp.' };
  }

  const skillBonus = Math.min(18, (handler.skills.growing + handler.skills.medical) * 1.1);
  const careGain = Number(Math.min(100 - animal.care, 22 + skillBonus).toFixed(1));
  const healthGain = Number(Math.min(100 - animal.health, 10 + handler.skills.medical * 1.5).toFixed(1));
  animal.care = Number(Math.min(100, animal.care + careGain).toFixed(1));
  animal.health = Number(Math.min(100, animal.health + healthGain).toFixed(1));

  // If fodder is available and animal is hungry, tending also feeds it directly
  if (animal.hunger < 80 && h.fodderStock >= 1) {
    const fed = Math.min(h.fodderStock, 1.5);
    h.fodderStock = Number((h.fodderStock - fed).toFixed(2));
    animal.hunger = Math.min(100, animal.hunger + fed * 28);
    h.totals.feedConsumed = Number((h.totals.feedConsumed + fed).toFixed(2));
  }

  return {
    ok: true,
    animal,
    careGain,
    healthGain,
    reason: `${handler.name} tended ${animal.name} (+${careGain} care, +${healthGain} health).`,
  };
}

export function evaluateWildlifePressure(state: GameState): WildlifePressureReport {
  const h = getAnimalHusbandryState(state);
  const idx = getColonyIndex(state);

  const grazers = state.pawns.filter((p) => p.faction === 'wildlife' && !p.dead && !p.downed);
  const predators = state.pawns.filter((p) => p.faction === 'animal' && !p.dead && !p.downed);
  const grazerCount = grazers.length;
  const predatorCount = predators.length;

  let exposedCropTiles = 0;
  let shelteredCropTiles = 0;
  for (const t of idx.growTiles) {
    if (getRoomAt(state, t.x, t.y) !== null) shelteredCropTiles++;
    else exposedCropTiles++;
  }
  // Also count active rice tiles outside grow zones if any
  for (const t of idx.riceTiles) {
    if (t.zone === 'grow') continue;
    if (getRoomAt(state, t.x, t.y) !== null) shelteredCropTiles++;
    else exposedCropTiles++;
  }

  const aliveAnimals = h.animals.filter((a) => !a.dead);
  const unshelteredLivestock = aliveAnimals.filter(
    (a) => a.kind === 'livestock' && !isAnimalFenced(state, a)
  );
  const unshelteredLivestockCount = unshelteredLivestock.length;

  // Compute daily feed demand and projected daily animal food yield
  let dailyFeedDemand = 0;
  let projectedDailyFoodYield = 0;
  for (const a of aliveAnimals) {
    const prof = LIVESTOCK_SPECIES[a.species];
    dailyFeedDemand += prof.dailyFeedUnits;
    if (a.isAdult && a.health >= 50 && a.hunger >= 35 && prof.milkOrEggAmount > 0) {
      projectedDailyFoodYield += prof.milkOrEggAmount / prof.yieldCycleDays;
    }
  }

  const grazerCropPressure =
    exposedCropTiles > 0 ? Math.min(60, grazerCount * 8 * (0.6 + Math.min(1, exposedCropTiles / 20) * 0.4)) : 0;
  const predatorLivestockPressure =
    predatorCount > 0 ? Math.min(50, predatorCount * (unshelteredLivestockCount > 0 ? 18 : 8)) : 0;
  const seasonScarcity = state.season === 'winter' || state.biome === 'tundra' ? 12 : 0;

  const pressureScore = Math.round(
    Math.max(0, Math.min(100, grazerCropPressure + predatorLivestockPressure + (grazerCount + predatorCount > 0 ? seasonScarcity : 0)))
  );
  const pressureLevel: WildlifePressureReport['pressureLevel'] =
    pressureScore >= 75
      ? 'critical'
      : pressureScore >= 48
        ? 'high'
        : pressureScore >= 22
          ? 'moderate'
          : 'low';

  // Grazers damage exposed crops proportionally when population > 2
  const excessGrazers = Math.max(0, grazerCount - 1);
  const estimatedCropLossPerDay = Number(
    (exposedCropTiles > 0 ? Math.min(exposedCropTiles * 0.35, excessGrazers * 0.42) : 0).toFixed(2)
  );

  const livestockPredationRisk = Number(
    Math.min(
      0.9,
      unshelteredLivestockCount > 0 && predatorCount > 0
        ? predatorCount * 0.16 * (1 + Math.min(1, unshelteredLivestockCount / 6) * 0.4)
        : 0
    ).toFixed(2)
  );

  const totalFeedAvailable = h.fodderStock + state.resources.raw_food * 0.75;
  const daysOfFeedRemaining =
    dailyFeedDemand <= 0.01 ? 99 : Number((totalFeedAvailable / dailyFeedDemand).toFixed(1));

  // Colonist daily consumption ~2 meals/raw_food per head
  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p)).length;
  const estCropDailyFood = Math.max(0, (exposedCropTiles + shelteredCropTiles) * 0.45 - estimatedCropLossPerDay * 2);
  const projectedNetFoodPerDay = Number(
    (estCropDailyFood + projectedDailyFoodYield - colonists * 1.6 - dailyFeedDemand * 0.35).toFixed(2)
  );

  const foodSecurityImpact: WildlifePressureReport['foodSecurityImpact'] =
    pressureLevel === 'critical' || (pressureLevel === 'high' && (daysOfFeedRemaining < 3 || projectedNetFoodPerDay < 0))
      ? 'threatened'
      : pressureLevel === 'high' || daysOfFeedRemaining < 4 || projectedNetFoodPerDay < 0
        ? 'strained'
        : 'stable';

  const mitigations: string[] = [];
  if (exposedCropTiles > 0 && grazerCount >= 3) {
    mitigations.push(`Fence or enclose ${exposedCropTiles} exposed crop tile(s) or thin ${grazerCount} wild grazers.`);
  }
  if (unshelteredLivestockCount > 0 && predatorCount > 0) {
    mitigations.push(`Move ${unshelteredLivestockCount} unsheltered livestock into a fenced barn away from ${predatorCount} predator(s).`);
  }
  if (dailyFeedDemand > 0 && daysOfFeedRemaining < 4) {
    mitigations.push(`Stockpile fodder/hay (${daysOfFeedRemaining} days remaining for ${aliveAnimals.length} animal(s)).`);
  }
  if (mitigations.length === 0) {
    mitigations.push('Wildlife pressure is balanced; maintain fencing and fodder reserves.');
  }

  const summary = `Wildlife pressure ${pressureLevel} (${pressureScore}/100): ${grazerCount} grazer(s), ${predatorCount} predator(s), ${exposedCropTiles} exposed crop tile(s), feed reserve ${daysOfFeedRemaining}d.`;

  return {
    grazerCount,
    predatorCount,
    exposedCropTiles,
    shelteredCropTiles,
    unshelteredLivestockCount,
    pressureScore,
    pressureLevel,
    estimatedCropLossPerDay,
    livestockPredationRisk,
    foodSecurityImpact,
    dailyFeedDemand: Number(dailyFeedDemand.toFixed(2)),
    daysOfFeedRemaining,
    projectedDailyFoodYield: Number(projectedDailyFoodYield.toFixed(2)),
    projectedNetFoodPerDay,
    mitigations,
    summary,
  };
}

export function stepAnimalHusbandry(state: GameState, dtDays: number): HusbandryStepResult {
  const h = getAnimalHusbandryState(state);
  const stepDays = Math.max(0, Number.isFinite(dtDays) ? dtDays : 0);
  syncColonyPets(state);

  const ambientTemp = getAmbientTemperature(state);
  const harshWeather =
    state.weather.type === 'cold_snap' ||
    state.weather.type === 'heatwave' ||
    state.weather.type === 'rain';
  const pastureTiles = countAvailablePastureTiles(state);
  let remainingGrazePool = pastureTiles * 0.25 * stepDays;

  let feedUsedFromFodder = 0;
  let feedUsedFromRawFood = 0;
  let grazedUnits = 0;
  let harvestedMilk = 0;
  let harvestedEggs = 0;
  let harvestedWool = 0;
  const hungryAnimalIds: string[] = [];
  const unshelteredAnimalIds: string[] = [];
  const newbornIds: string[] = [];
  const deceasedIds: string[] = [];

  const aliveSnapshot = h.animals.filter((a) => !a.dead);

  // 1. Update age, shelter, feed consumption, health, care, and yields
  for (const animal of aliveSnapshot) {
    const prof = LIVESTOCK_SPECIES[animal.species];
    animal.ageDays = Number((animal.ageDays + stepDays).toFixed(2));
    animal.isAdult = animal.ageDays >= prof.adultAgeDays;
    animal.sheltered = isAnimalSheltered(state, animal.x, animal.y, animal.penId);
    if (!animal.sheltered) unshelteredAnimalIds.push(animal.id);

    // Feed consumption: prefer grazing for grazers in mild weather if unfrozen, then fodderStock, then raw_food
    const feedNeeded = prof.dailyFeedUnits * stepDays;
    let feedObtained = 0;

    if (prof.canGraze && !animal.sheltered && remainingGrazePool > 0 && ambientTemp > 0) {
      const grazeTake = Math.min(feedNeeded, remainingGrazePool);
      remainingGrazePool -= grazeTake;
      feedObtained += grazeTake;
      grazedUnits += grazeTake;
    }

    const stillNeededAfterGraze = Math.max(0, feedNeeded - feedObtained);
    if (stillNeededAfterGraze > 0 && h.fodderStock > 0) {
      const fodderTake = Math.min(stillNeededAfterGraze, h.fodderStock);
      h.fodderStock = Number(Math.max(0, h.fodderStock - fodderTake).toFixed(2));
      feedObtained += fodderTake;
      feedUsedFromFodder += fodderTake;
    }

    const stillNeededAfterFodder = Math.max(0, feedNeeded - feedObtained);
    if (stillNeededAfterFodder > 0 && animal.sheltered && prof.canGraze && remainingGrazePool > 0 && ambientTemp > 0) {
      const pastureTake = Math.min(stillNeededAfterFodder, remainingGrazePool);
      remainingGrazePool -= pastureTake;
      feedObtained += pastureTake;
      grazedUnits += pastureTake;
    }

    const stillNeededAfterPasture = Math.max(0, feedNeeded - feedObtained);
    if (stillNeededAfterPasture > 0 && state.resources.raw_food > 0) {
      // Pets and winter-sheltered livestock eat colony raw_food if fodder & pasture are exhausted
      const rawTake = Math.min(stillNeededAfterPasture, state.resources.raw_food);
      state.resources.raw_food = Number(Math.max(0, state.resources.raw_food - rawTake).toFixed(2));
      feedObtained += rawTake;
      feedUsedFromRawFood += rawTake;
    }

    const satisfaction = feedNeeded > 0 ? Math.min(1, feedObtained / feedNeeded) : 1;
    if (satisfaction >= 0.85) {
      animal.hunger = Number(Math.min(100, animal.hunger + 18 * stepDays).toFixed(1));
      animal.starvingDays = Math.max(0, Number((animal.starvingDays - stepDays).toFixed(2)));
    } else {
      const deficitRatio = 1 - satisfaction;
      animal.hunger = Number(Math.max(0, animal.hunger - 48 * deficitRatio * stepDays).toFixed(1));
      if (animal.hunger < 25) {
        animal.starvingDays = Number((animal.starvingDays + stepDays).toFixed(2));
      }
    }

    if (animal.hunger < 35) hungryAnimalIds.push(animal.id);

    // Care decay (slower when sheltered or bonded pet)
    const careDecay = (animal.sheltered ? 6 : 12) * stepDays;
    animal.care = Number(Math.max(0, animal.care - careDecay).toFixed(1));

    // Temperature & weather stress when unsheltered
    let thermalStress = 0;
    if (!animal.sheltered) {
      if (ambientTemp < prof.minComfortableTempC) {
        thermalStress += (prof.minComfortableTempC - ambientTemp) * 1.4;
      } else if (ambientTemp > prof.maxComfortableTempC) {
        thermalStress += (ambientTemp - prof.maxComfortableTempC) * 1.2;
      }
      if (harshWeather) thermalStress += 6;
    }

    // Health update
    if (animal.hunger <= 5) {
      animal.health = Number(Math.max(0, animal.health - 24 * stepDays).toFixed(1));
    } else if (thermalStress > 0) {
      animal.health = Number(Math.max(0, animal.health - thermalStress * 0.7 * stepDays).toFixed(1));
    } else if (animal.hunger >= 50 && animal.health < 100) {
      const recovery = (animal.sheltered ? 14 : 7) * stepDays;
      animal.health = Number(Math.min(100, animal.health + recovery).toFixed(1));
    }

    if (animal.health <= 0) {
      animal.dead = true;
      animal.causeOfDeath = animal.hunger <= 5 ? 'starvation' : 'exposure';
      deceasedIds.push(animal.id);
      h.totals.deathsCount++;
      continue;
    }

    // Milk / wool / egg yield progression for healthy fed adults
    if (animal.isAdult && animal.kind === 'livestock' && animal.hunger >= 40 && animal.health >= 55) {
      const careFactor = 0.7 + (animal.care / 100) * 0.5;
      const shelterFactor = animal.sheltered || !harshWeather ? 1.0 : 0.65;
      const deltaProgress = (stepDays / prof.yieldCycleDays) * 100 * careFactor * shelterFactor;
      animal.yieldProgress = Number((animal.yieldProgress + deltaProgress).toFixed(1));

      while (animal.yieldProgress >= 100) {
        animal.yieldProgress = Number((animal.yieldProgress - 100).toFixed(1));
        if (prof.milkOrEggAmount > 0) {
          state.resources.raw_food = Number((state.resources.raw_food + prof.milkOrEggAmount).toFixed(2));
          if (prof.yieldKind === 'eggs') {
            harvestedEggs += prof.milkOrEggAmount;
            h.totals.eggsProduced += prof.milkOrEggAmount;
          } else {
            harvestedMilk += prof.milkOrEggAmount;
            h.totals.milkProduced += prof.milkOrEggAmount;
          }
        }
        if (prof.woolAmount > 0) {
          h.woolReserve += prof.woolAmount;
          saveStraw(state, prof.woolAmount);
          harvestedWool += prof.woolAmount;
          h.totals.woolProduced += prof.woolAmount;
        }
      }
    }
  }

  // 2. Breeding & births (uses virtual day progression = state.day + fractional stepDays)
  const effectiveDay = state.day + stepDays;
  const activePenCounts = new Map<string, number>();
  for (const a of h.animals) {
    if (!a.dead && a.penId) {
      activePenCounts.set(a.penId, (activePenCounts.get(a.penId) ?? 0) + 1);
    }
  }

  // Resolve due pregnancies first (bounded by pen capacity and MAX_LIVESTOCK_HERD)
  let livingLivestockTotal = h.animals.filter((a) => !a.dead && a.kind === 'livestock').length;
  for (const mother of aliveSnapshot) {
    if (mother.dead || mother.pregnantUntilDay == null) continue;
    if (effectiveDay >= mother.pregnantUntilDay) {
      const prof = LIVESTOCK_SPECIES[mother.species];
      const pen = mother.penId ? h.pens.find((p) => p.id === mother.penId) : undefined;
      const penFull = pen ? (activePenCounts.get(pen.id) ?? 0) >= pen.capacity : false;
      const herdFull = prof.kind === 'livestock' && livingLivestockTotal >= MAX_LIVESTOCK_HERD;
      if (!penFull && !herdFull) {
        const babySex: AnimalSex = (h.serial + 1) % 2 === 0 ? 'female' : 'male';
        const baby = addAnimalToColony(state, {
          name: `${prof.label.split(' ').pop() ?? mother.species} #${h.serial + 1}`,
          species: mother.species,
          sex: babySex,
          ageDays: 0,
          x: mother.x,
          y: mother.y,
          penId: mother.penId,
          hunger: 90,
          health: 100,
          care: Math.max(60, mother.care),
        });
        if (mother.mateId) {
          baby.parentIds = [mother.id, mother.mateId];
        }
        if (pen) activePenCounts.set(pen.id, (activePenCounts.get(pen.id) ?? 0) + 1);
        if (prof.kind === 'livestock') livingLivestockTotal += 1;
        newbornIds.push(baby.id);
        h.totals.birthsCount++;
      }
      mother.pregnantUntilDay = null;
      mother.mateId = null;
      mother.breedingCooldownUntilDay = Number((effectiveDay + prof.breedingCooldownDays).toFixed(2));
    }
  }

  // Start new pregnancies for eligible pairs
  for (const female of aliveSnapshot) {
    if (
      female.dead ||
      female.sex !== 'female' ||
      !female.isAdult ||
      female.pregnantUntilDay != null ||
      effectiveDay < female.breedingCooldownUntilDay ||
      female.hunger < 60 ||
      female.health < 70 ||
      female.care < 45
    ) {
      continue;
    }
    const pen = female.penId ? h.pens.find((p) => p.id === female.penId) : undefined;
    if (pen && (activePenCounts.get(pen.id) ?? 0) >= pen.capacity) continue;

    const mate = aliveSnapshot.find(
      (m) =>
        !m.dead &&
        m.id !== female.id &&
        m.species === female.species &&
        m.sex === 'male' &&
        m.isAdult &&
        m.hunger >= 55 &&
        m.health >= 65 &&
        (!female.penId || !m.penId || female.penId === m.penId)
    );
    if (mate) {
      const prof = LIVESTOCK_SPECIES[female.species];
      female.pregnantUntilDay = Number((effectiveDay + prof.gestationDays).toFixed(2));
      female.mateId = mate.id;
    }
  }

  // 3. Apply wildlife crop browsing damage when grazer pressure is high on exposed crops
  const wildlifePressure = evaluateWildlifePressure(state);
  let cropDamageEvents = 0;
  if (stepDays > 0 && wildlifePressure.estimatedCropLossPerDay > 0 && wildlifePressure.grazerCount >= 2) {
    const idx = getColonyIndex(state);
    const exposedMature = idx.riceTiles.filter(
      (t) => t.cropGrowth > 0.15 && getRoomAt(state, t.x, t.y) === null
    );
    const damageBudget = wildlifePressure.estimatedCropLossPerDay * stepDays;
    const maxTilesToNibble = Math.min(exposedMature.length, Math.max(1, Math.ceil(damageBudget)));
    for (let i = 0; i < maxTilesToNibble; i++) {
      const tile = exposedMature[i];
      const reduction = Math.min(tile.cropGrowth, 0.22 * stepDays);
      if (reduction > 0) {
        tile.cropGrowth = Number(Math.max(0, tile.cropGrowth - reduction).toFixed(2));
        cropDamageEvents++;
        h.totals.cropTilesDamagedByWildlife++;
      }
    }
  }

  // 4. Calculate active pet morale aura bonus
  const healthyPets = h.animals.filter((a) => !a.dead && a.kind === 'pet' && a.health >= 50 && a.hunger >= 30);
  const petMoodBonus = Math.min(10, healthyPets.reduce((sum, a) => sum + LIVESTOCK_SPECIES[a.species].moodAuraBonus, 0));

  h.totals.feedConsumed = Number((h.totals.feedConsumed + feedUsedFromFodder + feedUsedFromRawFood).toFixed(2));
  h.totals.grazedUnits = Number((h.totals.grazedUnits + grazedUnits).toFixed(2));
  h.lastStepDay = state.day;

  return {
    dtDays: stepDays,
    feedUsedFromFodder: Number(feedUsedFromFodder.toFixed(2)),
    feedUsedFromRawFood: Number(feedUsedFromRawFood.toFixed(2)),
    grazedUnits: Number(grazedUnits.toFixed(2)),
    hungryAnimalIds,
    unshelteredAnimalIds,
    harvestedMilk,
    harvestedEggs,
    harvestedWool,
    newbornIds,
    deceasedIds,
    cropDamageEvents,
    petMoodBonus,
    wildlifePressure,
  };
}

export function serializeAnimalHusbandry(state: GameState): string {
  const h = getAnimalHusbandryState(state);
  return JSON.stringify(h);
}

export function deserializeAnimalHusbandry(raw: unknown): AnimalHusbandryState {
  if (typeof raw === 'string') {
    try {
      return deserializeAnimalHusbandry(JSON.parse(raw));
    } catch {
      return createAnimalHusbandryState();
    }
  }
  if (!raw || typeof raw !== 'object') return createAnimalHusbandryState();
  const obj = raw as Partial<AnimalHusbandryState>;
  const out = createAnimalHusbandryState();
  out.serial = typeof obj.serial === 'number' && Number.isInteger(obj.serial) ? Math.max(0, obj.serial) : 0;
  out.fodderStock =
    typeof obj.fodderStock === 'number' && Number.isFinite(obj.fodderStock)
      ? Math.max(0, obj.fodderStock)
      : 0;
  out.woolReserve =
    typeof obj.woolReserve === 'number' && Number.isFinite(obj.woolReserve)
      ? Math.max(0, obj.woolReserve)
      : 0;
  out.lastStepDay =
    typeof obj.lastStepDay === 'number' && Number.isFinite(obj.lastStepDay) ? Math.max(1, obj.lastStepDay) : 1;

  if (Array.isArray(obj.pens)) {
    out.pens = obj.pens
      .filter(
        (p): p is AnimalPen =>
          !!p &&
          typeof p === 'object' &&
          typeof p.id === 'string' &&
          typeof p.label === 'string' &&
          Number.isFinite(p.x) &&
          Number.isFinite(p.y)
      )
      .map((p) => ({
        id: p.id,
        label: p.label,
        x: Math.floor(p.x),
        y: Math.floor(p.y),
        width: Math.max(1, Math.floor(p.width ?? 4)),
        height: Math.max(1, Math.floor(p.height ?? 4)),
        roofed: Boolean(p.roofed),
        fenced: Boolean(p.fenced),
        capacity: Math.max(1, Math.floor(p.capacity ?? 6)),
      }));
  }

  if (Array.isArray(obj.animals)) {
    out.animals = obj.animals
      .filter(
        (a): a is AnimalRecord =>
          !!a &&
          typeof a === 'object' &&
          typeof a.id === 'string' &&
          typeof a.name === 'string' &&
          Object.hasOwn(LIVESTOCK_SPECIES, a.species)
      )
      .map((a) => {
        const prof = LIVESTOCK_SPECIES[a.species];
        const ageDays = typeof a.ageDays === 'number' && Number.isFinite(a.ageDays) ? Math.max(0, a.ageDays) : 0;
        return {
          id: a.id,
          name: a.name,
          species: a.species,
          kind: prof.kind,
          sex: a.sex === 'male' ? 'male' : 'female',
          ageDays,
          isAdult: ageDays >= prof.adultAgeDays,
          hunger: typeof a.hunger === 'number' && Number.isFinite(a.hunger) ? Math.max(0, Math.min(100, a.hunger)) : 80,
          health: typeof a.health === 'number' && Number.isFinite(a.health) ? Math.max(0, Math.min(100, a.health)) : 100,
          care: typeof a.care === 'number' && Number.isFinite(a.care) ? Math.max(0, Math.min(100, a.care)) : 70,
          sheltered: Boolean(a.sheltered),
          penId: typeof a.penId === 'string' ? a.penId : undefined,
          x: Number.isFinite(a.x) ? Math.floor(a.x) : 0,
          y: Number.isFinite(a.y) ? Math.floor(a.y) : 0,
          bondedPawnId: typeof a.bondedPawnId === 'string' ? a.bondedPawnId : undefined,
          parentIds:
            Array.isArray(a.parentIds) && a.parentIds.length === 2
              ? [String(a.parentIds[0]), String(a.parentIds[1])]
              : undefined,
          pregnantUntilDay:
            typeof a.pregnantUntilDay === 'number' && Number.isFinite(a.pregnantUntilDay)
              ? a.pregnantUntilDay
              : null,
          mateId: typeof a.mateId === 'string' ? a.mateId : null,
          breedingCooldownUntilDay:
            typeof a.breedingCooldownUntilDay === 'number' && Number.isFinite(a.breedingCooldownUntilDay)
              ? a.breedingCooldownUntilDay
              : 0,
          yieldProgress:
            typeof a.yieldProgress === 'number' && Number.isFinite(a.yieldProgress)
              ? Math.max(0, a.yieldProgress)
              : 0,
          starvingDays:
            typeof a.starvingDays === 'number' && Number.isFinite(a.starvingDays)
              ? Math.max(0, a.starvingDays)
              : 0,
          dead: Boolean(a.dead),
          causeOfDeath: typeof a.causeOfDeath === 'string' ? a.causeOfDeath : undefined,
        };
      });
  }

  if (obj.totals && typeof obj.totals === 'object') {
    const t = obj.totals;
    out.totals = {
      milkProduced: typeof t.milkProduced === 'number' ? Math.max(0, t.milkProduced) : 0,
      eggsProduced: typeof t.eggsProduced === 'number' ? Math.max(0, t.eggsProduced) : 0,
      woolProduced: typeof t.woolProduced === 'number' ? Math.max(0, t.woolProduced) : 0,
      birthsCount: typeof t.birthsCount === 'number' ? Math.max(0, t.birthsCount) : 0,
      deathsCount: typeof t.deathsCount === 'number' ? Math.max(0, t.deathsCount) : 0,
      feedConsumed: typeof t.feedConsumed === 'number' ? Math.max(0, t.feedConsumed) : 0,
      grazedUnits: typeof t.grazedUnits === 'number' ? Math.max(0, t.grazedUnits) : 0,
      cropTilesDamagedByWildlife:
        typeof t.cropTilesDamagedByWildlife === 'number' ? Math.max(0, t.cropTilesDamagedByWildlife) : 0,
    };
  }
  return out;
}

export function restoreAnimalHusbandry(state: GameState, raw: unknown): AnimalHusbandryState {
  const restored = deserializeAnimalHusbandry(raw);
  state.animalHusbandry = restored;
  return restored;
}

function pickDefaultLivestockName(
  species: PurchasableLivestockSpecies,
  existingNames: Set<string>,
  serialHint: number
): string {
  const pool = LIVESTOCK_DEFAULT_NAMES[species];
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(serialHint + i) % pool.length];
    if (!existingNames.has(candidate.toLowerCase())) return candidate;
  }
  const base = pool[serialHint % pool.length];
  let n = 2;
  while (existingNames.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

function isAnimalShelteredReadOnly(
  animal: AnimalRecord,
  pens: readonly AnimalPen[]
): boolean {
  if (animal.sheltered) return true;
  for (const pen of pens) {
    if (!pen.roofed) continue;
    if (animal.penId && pen.id === animal.penId) return true;
    if (
      animal.x >= pen.x &&
      animal.x < pen.x + pen.width &&
      animal.y >= pen.y &&
      animal.y < pen.y + pen.height
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Wave 26 Track 2: Strictly paid livestock purchase (ZERO free animals).
 * Deducts exact Silver from `state.resources.silver`, enforces max herd cap (<= 14),
 * ensures a default Camp Pasture & Barn pen exists, adds the animal via `addAnimalToColony`,
 * and logs a clean English alert & chronicle entry.
 */
export function buyLivestock(
  state: GameState,
  species: PurchasableLivestockSpecies,
  customName?: string
): BuyLivestockResult {
  if (!Object.hasOwn(LIVESTOCK_PURCHASE_PRICES, species)) {
    return {
      ok: false,
      costSilver: 0,
      reason: 'Selected species is not available for livestock purchase.',
    };
  }

  const price = LIVESTOCK_PURCHASE_PRICES[species];
  const currentSilver = Number.isFinite(state.resources.silver) ? state.resources.silver : 0;
  if (currentSilver < price) {
    return {
      ok: false,
      costSilver: 0,
      reason: `Insufficient Silver (need ${price} Silver, have ${Math.floor(currentSilver)} Silver).`,
    };
  }

  const existingLivingLivestock = (state.animalHusbandry?.animals ?? []).filter(
    (a) => !a.dead && a.kind === 'livestock'
  );
  if (existingLivingLivestock.length >= MAX_LIVESTOCK_HERD) {
    return {
      ok: false,
      costSilver: 0,
      reason: `Barn pasture is at full capacity (${MAX_LIVESTOCK_HERD}/${MAX_LIVESTOCK_HERD} livestock).`,
    };
  }

  // Strictly debit exact Silver first
  state.resources.silver = Number(Math.max(0, currentSilver - price).toFixed(2));

  const h = getAnimalHusbandryState(state);
  let pen = h.pens[0];
  if (!pen) {
    const anchorX = state.landing?.x ?? Math.floor(state.width / 2);
    const anchorY = state.landing?.y ?? Math.floor(state.height / 2);
    const penX = Math.max(2, Math.min(state.width - 7, Math.floor(anchorX) + 3));
    const penY = Math.max(2, Math.min(state.height - 6, Math.floor(anchorY) + 2));
    pen = registerAnimalPen(state, {
      id: 'camp-pasture',
      label: 'Camp Pasture & Barn',
      x: penX,
      y: penY,
      width: 5,
      height: 4,
      roofed: true,
      fenced: true,
      capacity: MAX_LIVESTOCK_HERD,
    });
  }

  const existingNames = new Set(
    h.animals.filter((a) => !a.dead).map((a) => a.name.trim().toLowerCase())
  );
  const cleanedCustom = typeof customName === 'string' ? customName.trim().slice(0, 24) : '';
  const animalName =
    cleanedCustom.length > 0
      ? cleanedCustom
      : pickDefaultLivestockName(species, existingNames, h.serial);

  const slot = existingLivingLivestock.length;
  const spawnX = pen.x + (slot % Math.max(1, pen.width));
  const spawnY = pen.y + (Math.floor(slot / Math.max(1, pen.width)) % Math.max(1, pen.height));
  const profile = LIVESTOCK_SPECIES[species];

  const animal = addAnimalToColony(state, {
    name: animalName,
    species,
    ageDays: profile.adultAgeDays,
    x: spawnX,
    y: spawnY,
    penId: pen.id,
    hunger: 88,
    health: 100,
    care: 82,
  });

  const message = `${animal.name} (${profile.label}) joined ${pen.label} for ${price} Silver.`;
  addAlert(state, 'Livestock Acquired', message, 'good', animal.x, animal.y);

  const announcer = state.pawns.find(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  if (announcer) {
    announce(state, {
      actor: announcer,
      category: 'market',
      title: 'Livestock Acquired',
      text: message,
      plan: `buy_livestock_${animal.id}`,
    });
  }

  return {
    ok: true,
    animal,
    pen,
    costSilver: price,
    reason: message,
  };
}

/**
 * Wave 26 Track 2: Pure read-only livestock ranch summary for UI & 2.5D renderer.
 * Guaranteed zero mutation (safe on legacy saves with no animalHusbandry store).
 */
export function getLivestockRanchSummary(state: GameState): LivestockRanchSummary {
  const h = state.animalHusbandry;
  const prices: Record<PurchasableLivestockSpecies, number> = {
    chicken: LIVESTOCK_PURCHASE_PRICES.chicken,
    goat: LIVESTOCK_PURCHASE_PRICES.goat,
    sheep: LIVESTOCK_PURCHASE_PRICES.sheep,
    muffalo: LIVESTOCK_PURCHASE_PRICES.muffalo,
  };

  if (!h || h.version !== 1) {
    return {
      animals: [],
      livestockCount: 0,
      maxLivestockCap: MAX_LIVESTOCK_HERD,
      pensCount: 0,
      shelteredCount: 0,
      fodderStock: 0,
      dailyMilkEggs: 0,
      dailyWool: 0,
      petMoodBonus: 0,
      prices,
    };
  }

  const pens = Array.isArray(h.pens) ? h.pens : [];
  const allAnimals = Array.isArray(h.animals) ? h.animals : [];
  const livingLivestock = allAnimals.filter((a) => !a.dead && a.kind === 'livestock');
  const healthyPets = allAnimals.filter(
    (a) => !a.dead && a.kind === 'pet' && a.health >= 50 && a.hunger >= 30
  );

  let shelteredCount = 0;
  let dailyMilkEggs = 0;
  let dailyWool = 0;

  const animals: LivestockRanchAnimalSummary[] = livingLivestock.map((a) => {
    const prof = LIVESTOCK_SPECIES[a.species];
    const sheltered = isAnimalShelteredReadOnly(a, pens);
    if (sheltered) shelteredCount += 1;
    if (a.isAdult && a.health >= 55 && a.hunger >= 40) {
      const careFactor = 0.7 + (a.care / 100) * 0.5;
      if (prof.milkOrEggAmount > 0) {
        dailyMilkEggs += (prof.milkOrEggAmount / prof.yieldCycleDays) * careFactor;
      }
      if (prof.woolAmount > 0) {
        dailyWool += (prof.woolAmount / prof.yieldCycleDays) * careFactor;
      }
    }
    return {
      id: a.id,
      name: a.name,
      species: a.species,
      speciesLabel: prof.label,
      kind: a.kind,
      sex: a.sex,
      isAdult: a.isAdult,
      hunger: a.hunger,
      health: a.health,
      care: a.care,
      sheltered,
      penId: a.penId,
      x: a.x,
      y: a.y,
      yieldKind: prof.yieldKind,
    };
  });

  const petMoodBonus = Math.min(
    10,
    healthyPets.reduce((sum, a) => sum + LIVESTOCK_SPECIES[a.species].moodAuraBonus, 0)
  );

  return {
    animals,
    livestockCount: animals.length,
    maxLivestockCap: MAX_LIVESTOCK_HERD,
    pensCount: pens.length,
    shelteredCount,
    fodderStock: Number((Number.isFinite(h.fodderStock) ? h.fodderStock : 0).toFixed(1)),
    dailyMilkEggs: Number(dailyMilkEggs.toFixed(1)),
    dailyWool: Number(dailyWool.toFixed(1)),
    petMoodBonus,
    prices,
  };
}

const MAX_DAILY_BRIDGE_RAW_FOOD_GAIN = 24;
const MAX_DAILY_BRIDGE_CLOTH_BOLTS = 10;

/**
 * Wave 8 (W8-E) + Wave 26 Track 2: Idempotent daily bridge called from stepLivingWorldDay
 * and liveRuntimeBridge.
 * - Strictly 100% no-op when the living livestock herd is empty (preserving legacy tests).
 * - Converts real daily milk/eggs into bounded `state.resources.raw_food` and sheared wool
 *   into woven `state.wardrobe.cloth` (2 wool -> 1 cloth bolt) when living livestock exist.
 */
export function stepAnimalHusbandryDailyBridge(state: GameState): HusbandryStepResult | null {
  const h = state.animalHusbandry;
  if (!h || h.version !== 1) return null;
  if (!h.animals.some((a) => !a.dead && a.kind === 'livestock')) return null;
  if (h.lastStepDay >= state.day) return null;

  const dtDays = Math.min(3, Math.max(1, state.day - h.lastStepDay));
  const rawFoodBefore = state.resources.raw_food;
  const res = stepAnimalHusbandry(state, dtDays);

  // Enforce realistic daily raw_food gain bound while preserving exact legitimate yields
  const netRawGain = state.resources.raw_food - rawFoodBefore;
  if (netRawGain > MAX_DAILY_BRIDGE_RAW_FOOD_GAIN) {
    state.resources.raw_food = Number((rawFoodBefore + MAX_DAILY_BRIDGE_RAW_FOOD_GAIN).toFixed(2));
  }

  // Convert accumulated real sheared wool into colony cloth stock (2 wool -> 1 cloth bolt)
  let convertedCloth = 0;
  if (h.woolReserve >= 2) {
    const bolts = Math.min(MAX_DAILY_BRIDGE_CLOTH_BOLTS, Math.floor(h.woolReserve / 2));
    if (bolts > 0) {
      h.woolReserve = Number(Math.max(0, h.woolReserve - bolts * 2).toFixed(2));
      const wardrobe = (state.wardrobe ??= clothStock(state));
      wardrobe.cloth = (Number.isFinite(wardrobe.cloth) ? wardrobe.cloth : 0) + bolts;
      convertedCloth = bolts;
    }
  }

  return {
    ...res,
    convertedCloth,
  };
}

registerLivingWorldDailyHook('animalHusbandry', (state) => {
  stepAnimalHusbandryDailyBridge(state);
});



