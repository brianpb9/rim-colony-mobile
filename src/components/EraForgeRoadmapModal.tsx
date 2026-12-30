import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Circle,
  Cog,
  Compass,
  Cpu,
  Flame,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  Orbit,
  Rocket,
  Shield,
  Snowflake,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { evaluateCivilizationPhase, type CivilizationPhaseStatus } from '../game/ai/neighborhood';
import { getBestColonyStorageModifier, type StorageShelfLifeReport } from '../game/ai/roomDynamics';
import { workshop } from '../game/ai/workshop';
import { isAtCamp } from '../game/character/journey';
import { clothStock } from '../game/character/wardrobe';
import { getColonyIndex } from '../game/colonyIndex';
import {
  FORGEABLE_PROSTHETICS,
  PROSTHETIC_CATALOG,
  forgeProstheticPart,
  getAvailableProstheticStock,
  type ForgeableProstheticKind,
} from '../game/combat/tacticalMedicine17';
import { getAlienPhysicalGridSummary, type AlienPhysicalMachineCounts } from '../game/engine';
import { listTrackedItems } from '../game/production/itemLineage';
import {
  getColonyToolQuality,
  type CddaToolQuality,
  type ColonyToolQualityEval,
  type ToolQualityTier,
} from '../game/production/materialChains15';
import {
  EXPERT_MANUAL_MIN_SKILL,
  EXPERT_MANUAL_WOOD_COST,
  getColonyManualCraftBonus,
  listExpertManuals,
  writeExpertManual,
  type ExpertManual,
} from '../game/production/supplyLogistics15';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MAX_COPIES_PER_CIVILIZATION_WING,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_MATERIAL_TIERS,
  MULTI_ERA_MATERIAL_TIER_ORDER,
  createMultiEraArchitectureState,
  deserializeMultiEraArchitectureFromSave,
  evaluateArchitecturalUpgradeCost,
  evaluateMultiEraCityEvolutionPlan,
  formatArchitecturalPlainEnglishLabel,
  type CivilizationWingId,
  type CivilizationWingProgress,
  type CivilizationWingStatus,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraBossChipInventory,
  type MultiEraCityEvolutionPlan,
  type MultiEraMaterialTierId,
  type MultiEraResourceStockpile,
} from '../game/systems/architecturalEvolution';
import { getCityMasterplanReport } from '../game/systems/cityMasterplan';
import {
  CIVILIZATION_STAGES,
  evaluateCivilizationMission,
  type CivilizationStageNumber,
  type CivilizationStageProgress,
} from '../game/systems/civilizationMissionDirector';
import {
  DEFAULT_HOME_PLANET_NAME,
  EXOPLANET_CATALOG,
  deserializeOffworldMigration,
  type ExoplanetId,
  type ExoplanetWorldModifiers,
  type LaunchVesselMode,
  type OffworldMigrationState,
} from '../game/systems/offworldMigration';
import type { GameState, Pawn, SkillKey } from '../game/types';

export type CivilizationEraId =
  | 'camp'
  | 'homestead'
  | 'frontier_town'
  | 'industrial_outpost'
  | 'sovereign_city';

export type DistrictMilestoneId =
  | 'enclosed_shelter'
  | 'production_hall'
  | 'frontier_tavern'
  | 'hearth_cafe'
  | 'cold_cellar'
  | 'armory'
  | 'clinic_prosthetics'
  | 'stone_perimeter';

export interface CivilizationEraStage {
  id: CivilizationEraId;
  rank: 1 | 2 | 3 | 4 | 5;
  label: string;
  tagline: string;
  reached: boolean;
  current: boolean;
}

export interface DistrictMilestoneItem {
  id: DistrictMilestoneId;
  label: string;
  completed: boolean;
  detail: string;
  eraHint: string;
}

export interface ToolQualityDisplay {
  quality: CddaToolQuality;
  label: string;
  tier: ToolQualityTier;
  source: string;
  speedBonusPct: number;
  qualityBonus: number;
}

export interface StorageBonusDisplay {
  roomId: number;
  kind: StorageShelfLifeReport['kind'];
  kindLabel: string;
  roomTempC: number;
  ambientTempC: number;
  shelfLifeMultiplier: number;
  shelfLifeLabel: string;
  coldCellarActive: boolean;
  hasActiveCooler: boolean;
  shelfCount: number;
  recommendation: string;
}

export interface ProductionChainStage {
  id: string;
  title: string;
  chain: string;
  ready: boolean;
  detail: string;
}

export interface ProstheticForgeRow {
  kind: ForgeableProstheticKind;
  shortName: string;
  label: string;
  slotsLabel: string;
  restoredEfficiencyPct: number;
  steelCost: number;
  woodCost: number;
  minCraftingSkill: number;
  stockCount: number;
  hasForge: boolean;
  crafterId: string | null;
  crafterName: string | null;
  crafterSkill: number;
  canForge: boolean;
  blockedReason: string | null;
}

export interface ExpertManualDisplay {
  id: string;
  title: string;
  skill: SkillKey;
  skillLabel: string;
  authorName: string;
  authorSkillLevel: number;
  authorStatus: ExpertManual['authorStatus'];
  preservedAfterAuthorLoss: boolean;
  quality: ExpertManual['quality'];
  durability: number;
  maxDurability: number;
  studyCount: number;
  learningBonusPct: number;
  qualityFloorBonus: number;
  bonusSummary: string;
}

export interface LostMasteryAlert {
  skill: SkillKey;
  skillLabel: string;
  penaltyPct: number;
}

export interface ManualAuthorCandidate {
  pawnId: string;
  pawnName: string;
  skill: SkillKey;
  skillLabel: string;
  skillLevel: number;
  woodCost: number;
  canWrite: boolean;
  blockedReason: string | null;
}

export interface CivilizationEraViewModel {
  eraId: CivilizationEraId;
  eraRank: 1 | 2 | 3 | 4 | 5;
  eraLabel: string;
  eraTagline: string;
  nextEraLabel: string | null;
  eraProgressPct: number;
  phases: CivilizationEraStage[];
  basePhase: CivilizationPhaseStatus;
  milestones: DistrictMilestoneItem[];
  completedMilestones: number;
  totalMilestones: number;
  toolQualities: ToolQualityDisplay[];
  storageBonus: StorageBonusDisplay;
  productionChains: ProductionChainStage[];
  prosthetics: ProstheticForgeRow[];
  totalProstheticStock: number;
  manuals: ExpertManualDisplay[];
  lostMasteries: LostMasteryAlert[];
  authorCandidate: ManualAuthorCandidate | null;
}

const ERA_CATALOG: ReadonlyArray<{
  id: CivilizationEraId;
  rank: 1 | 2 | 3 | 4 | 5;
  label: string;
  tagline: string;
}> = [
  { id: 'camp', rank: 1, label: 'Camp', tagline: 'Sheltered beds, hearth fire, farm & stockpile' },
  { id: 'homestead', rank: 2, label: 'Homestead', tagline: 'Dining hall, research desk & first workshops' },
  { id: 'frontier_town', rank: 3, label: 'Frontier Town', tagline: 'Power grid, perimeter cover, clinic & tavern' },
  { id: 'industrial_outpost', rank: 4, label: 'Industrial Outpost', tagline: 'Full forge chains, cold cellar & redundant power' },
  { id: 'sovereign_city', rank: 5, label: 'Sovereign City', tagline: 'Masterwork districts, fortified stone perimeter & starship readiness' },
];

const CDDA_QUALITIES: readonly CddaToolQuality[] = ['HAMMER', 'CUT', 'SEW', 'FORGE', 'MEDICAL'];

const TOOL_QUALITY_LABELS: Record<CddaToolQuality, string> = {
  HAMMER: 'HAMMER',
  CUT: 'CUT',
  SEW: 'SEW',
  FORGE: 'FORGE',
  MEDICAL: 'MEDICAL',
};

const SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
};

const PROSTHETIC_SHORT_NAMES: Record<ForgeableProstheticKind, string> = {
  steel_hook: 'Steel Hook',
  clockwork_hand: 'Clockwork Hand',
  spring_leg: 'Spring Leg',
  field_eye: 'Field Eye',
};

const PROSTHETIC_SLOT_LABELS: Record<ForgeableProstheticKind, string> = {
  steel_hook: 'Left / Right Arm',
  clockwork_hand: 'Left / Right Arm',
  spring_leg: 'Left / Right Leg',
  field_eye: 'Head / Optic',
};

const STORAGE_KIND_LABELS: Record<StorageShelfLifeReport['kind'], string> = {
  active_freezer: 'Active Freezer',
  stone_cellar: 'Cold Stone Cellar',
  sheltered_pantry: 'Sheltered Pantry',
  warm_room: 'Warm Room',
  outdoor_stockpile: 'Outdoor Stockpile',
};

const ALL_SKILLS: readonly SkillKey[] = [
  'construction',
  'cooking',
  'medical',
  'mining',
  'growing',
  'shooting',
  'melee',
  'intellectual',
];

function isAbleAdultAtCamp(p: Pawn): boolean {
  return (
    p.faction === 'colony' &&
    !p.dead &&
    !p.downed &&
    isAtCamp(p) &&
    !p.isYouth &&
    (p.age ?? 25) >= 18
  );
}

function hasOperationalForge(state: GameState): boolean {
  return state.tiles.some((row) =>
    row.some((t) => t.structure?.type === 'forge' && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct')
  );
}

function bestProstheticCrafter(state: GameState): { pawn: Pawn | null; skill: number } {
  let best: Pawn | null = null;
  let bestSkill = -1;
  for (const p of state.pawns) {
    if (!isAbleAdultAtCamp(p)) continue;
    const skill = Math.max(p.skills.construction ?? 0, p.skills.intellectual ?? 0);
    if (skill > bestSkill) {
      bestSkill = skill;
      best = p;
    }
  }
  return { pawn: best, skill: Math.max(0, bestSkill) };
}

export function evaluateProstheticForgeRow(
  state: GameState,
  kind: ForgeableProstheticKind
): ProstheticForgeRow {
  const spec = PROSTHETIC_CATALOG[kind];
  const stock = (state as unknown as { tacticalMedicine17?: unknown }).tacticalMedicine17
    ? getAvailableProstheticStock(state)
    : {};
  const stockCount = stock[kind] ?? 0;
  const steelCost = spec.forgeSteelCost ?? spec.steelCost;
  const woodCost = spec.forgeWoodCost ?? 0;
  const minCraftingSkill = spec.minCraftingSkill ?? 3;
  const hasForge = hasOperationalForge(state);
  const { pawn: crafter, skill: crafterSkill } = bestProstheticCrafter(state);

  let blockedReason: string | null = null;
  if (!hasForge) {
    blockedReason = 'Build an operational Forge first.';
  } else if (!crafter) {
    blockedReason = 'Needs an able adult crafter at camp.';
  } else if (crafterSkill < minCraftingSkill) {
    blockedReason = `Needs Construction or Intellectual ${minCraftingSkill}+ (best: ${crafterSkill}).`;
  } else if ((state.resources.steel ?? 0) < steelCost || (state.resources.wood ?? 0) < woodCost) {
    const needParts: string[] = [];
    if ((state.resources.steel ?? 0) < steelCost) {
      needParts.push(`${steelCost - Math.floor(state.resources.steel ?? 0)} more steel`);
    }
    if ((state.resources.wood ?? 0) < woodCost) {
      needParts.push(`${woodCost - Math.floor(state.resources.wood ?? 0)} more wood`);
    }
    blockedReason = `Needs ${needParts.join(' & ')}.`;
  }

  return {
    kind,
    shortName: PROSTHETIC_SHORT_NAMES[kind],
    label: spec.label,
    slotsLabel: PROSTHETIC_SLOT_LABELS[kind],
    restoredEfficiencyPct: Math.round(spec.restoredEfficiency * 100),
    steelCost,
    woodCost,
    minCraftingSkill,
    stockCount,
    hasForge,
    crafterId: crafter?.id ?? null,
    crafterName: crafter?.name ?? null,
    crafterSkill,
    canForge: blockedReason === null,
    blockedReason,
  };
}

export function triggerForgeProsthetic(
  state: GameState,
  kind: ForgeableProstheticKind,
  crafterId?: string
): {
  ok: boolean;
  reason?: string;
  prosthetic?: ForgeableProstheticKind;
  stockCount?: number;
  costPaid?: { steel: number; wood: number };
  crafterName?: string;
} {
  const row = evaluateProstheticForgeRow(state, kind);
  const chosenCrafterId = crafterId ?? row.crafterId;
  if (!chosenCrafterId) {
    return { ok: false, reason: row.blockedReason ?? 'Needs an able adult crafter at camp.' };
  }
  const result = forgeProstheticPart(state, {
    crafterId: chosenCrafterId,
    prosthetic: kind,
    requireForge: true,
  });
  const crafter = state.pawns.find((p) => p.id === chosenCrafterId);
  return {
    ...result,
    ...(crafter ? { crafterName: crafter.name } : {}),
  };
}

export function triggerAuthorExpertManual(
  state: GameState,
  pawnId: string,
  skill: SkillKey
): { ok: boolean; reason: string; manual?: ExpertManual } {
  const author = state.pawns.find((p) => p.id === pawnId);
  if (!author) {
    return { ok: false, reason: 'Specialist not found in colony.' };
  }
  const result = writeExpertManual(state, author, skill);
  return {
    ok: result.ok,
    reason: result.reason,
    manual: result.manual,
  };
}

function evaluatePeakToolQuality(
  state: GameState,
  quality: CddaToolQuality,
  crewAtCamp: Pawn[]
): ColonyToolQualityEval {
  let best = getColonyToolQuality(state, quality);
  for (const pawn of crewAtCamp) {
    const candidate = getColonyToolQuality(state, quality, pawn);
    if (candidate.tier > best.tier) {
      best = candidate;
    }
  }
  return best;
}

function formatStorageBonus(storage: StorageShelfLifeReport): StorageBonusDisplay {
  const isFrozen =
    !Number.isFinite(storage.shelfLifeMultiplier) || storage.spoilageRateMultiplier === 0;
  const isChilled = storage.roomId > 0 && storage.roomTemp < 5;
  const coldCellarActive = storage.roomId > 0 && (storage.roomTemp < 5 || storage.kind === 'active_freezer');
  const shelfLifeLabel = isFrozen
    ? 'Frozen · Zero Spoilage'
    : `${storage.shelfLifeMultiplier.toFixed(1)}× ${isChilled ? 'Chilled' : STORAGE_KIND_LABELS[storage.kind]}`;
  return {
    roomId: storage.roomId,
    kind: storage.kind,
    kindLabel: STORAGE_KIND_LABELS[storage.kind],
    roomTempC: Number(storage.roomTemp.toFixed(1)),
    ambientTempC: Number(storage.ambientTemp.toFixed(1)),
    shelfLifeMultiplier: storage.shelfLifeMultiplier,
    shelfLifeLabel,
    coldCellarActive,
    hasActiveCooler: storage.hasActiveCooler,
    shelfCount: storage.shelfCount,
    recommendation: storage.recommendation,
  };
}

function findManualAuthorCandidate(
  state: GameState,
  manuals: ExpertManual[]
): ManualAuthorCandidate | null {
  const documentedSkills = new Set(manuals.filter((m) => m.durability > 0).map((m) => m.skill));
  let best: { pawn: Pawn; skill: SkillKey; level: number } | null = null;
  for (const p of state.pawns) {
    if (!isAbleAdultAtCamp(p)) continue;
    for (const skill of ALL_SKILLS) {
      if (documentedSkills.has(skill)) continue;
      const lvl = Math.floor(p.skills[skill] ?? 0);
      if (lvl >= EXPERT_MANUAL_MIN_SKILL && (!best || lvl > best.level)) {
        best = { pawn: p, skill, level: lvl };
      }
    }
  }
  if (!best) return null;
  const hasWood = (state.resources.wood ?? 0) >= EXPERT_MANUAL_WOOD_COST;
  return {
    pawnId: best.pawn.id,
    pawnName: best.pawn.name,
    skill: best.skill,
    skillLabel: SKILL_LABELS[best.skill],
    skillLevel: best.level,
    woodCost: EXPERT_MANUAL_WOOD_COST,
    canWrite: hasWood,
    blockedReason: hasWood ? null : `Needs ${EXPERT_MANUAL_WOOD_COST} wood to bind manual.`,
  };
}

/**
 * Pure Civilization Era & Forge Roadmap view model computed directly from live GameState.
 */
export function buildCivilizationEraViewModel(state: GameState): CivilizationEraViewModel {
  const basePhase = evaluateCivilizationPhase(state);
  const idx = getColonyIndex(state);
  const c = idx.structureCounts;
  const crewAtCamp = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  const storageReport = getBestColonyStorageModifier(state);
  const storageBonus = formatStorageBonus(storageReport);

  const toolQualities: ToolQualityDisplay[] = CDDA_QUALITIES.map((quality) => {
    const evalRes = evaluatePeakToolQuality(state, quality, crewAtCamp);
    return {
      quality,
      label: TOOL_QUALITY_LABELS[quality],
      tier: evalRes.tier,
      source: evalRes.source,
      speedBonusPct: Math.round((evalRes.speedMult - 1) * 100),
      qualityBonus: evalRes.qualityBonus,
    };
  });

  const prosthetics = FORGEABLE_PROSTHETICS.map((kind) => evaluateProstheticForgeRow(state, kind));
  const totalProstheticStock = prosthetics.reduce((sum, row) => sum + row.stockCount, 0);

  const trackedWeapons = listTrackedItems(state, { category: 'weapon' }).filter(
    (item) => item.custody.location === 'colony_storage' || item.custody.location === 'equipped'
  );
  const storedWeaponTotal = Object.entries(state.weaponStash ?? {}).reduce(
    (sum, [k, n]) => (k === 'fists' ? sum : sum + Math.max(0, Math.floor(n ?? 0))),
    0
  );

  const enclosedShelterMet =
    idx.shelteredBeds >= Math.max(1, basePhase.metrics.colonists) && idx.shelteredBeds >= 1;
  const productionHallMet =
    basePhase.metrics.hasProductionHall || idx.productionStationCount >= 2;
  const frontierTavernMet = (c.tavern_bar ?? 0) > 0;
  const hearthCafeMet = (c.hearth_cafe ?? 0) > 0;
  const coldCellarMet = storageBonus.coldCellarActive;
  const armoryMet =
    (c.forge ?? 0) > 0 &&
    (Boolean(state.research?.unlocked?.armory) ||
      trackedWeapons.length > 0 ||
      storedWeaponTotal >= 2);
  const clinicProstheticsMet =
    (c.med_bed ?? 0) > 0 &&
    ((c.herb_bench ?? 0) > 0 ||
      totalProstheticStock > 0 ||
      Boolean(state.research?.unlocked?.medicine_craft));
  const stonePerimeterMet =
    (c.stone_wall ?? 0) >= 8 ||
    ((c.stone_wall ?? 0) >= 4 && ((c.turret ?? 0) >= 1 || (c.sandbag ?? 0) >= 2));

  const milestones: DistrictMilestoneItem[] = [
    {
      id: 'enclosed_shelter',
      label: 'Enclosed Shelter',
      completed: enclosedShelterMet,
      detail: `${idx.shelteredBeds}/${Math.max(1, basePhase.metrics.colonists)} sheltered beds`,
      eraHint: 'Camp',
    },
    {
      id: 'production_hall',
      label: 'Production Hall',
      completed: productionHallMet,
      detail: `${idx.productionStationCount} benches · ${basePhase.metrics.hasProductionHall ? 'Enclosed Hall' : 'Add 2+ benches'}`,
      eraHint: 'Homestead',
    },
    {
      id: 'frontier_tavern',
      label: 'Frontier Tavern',
      completed: frontierTavernMet,
      detail: frontierTavernMet ? `${c.tavern_bar ?? 0} Tavern Bar active` : 'Build a Tavern Bar',
      eraHint: 'Frontier Town',
    },
    {
      id: 'hearth_cafe',
      label: 'Hearth Cafe',
      completed: hearthCafeMet,
      detail: hearthCafeMet ? `${c.hearth_cafe ?? 0} Hearth Cafe active` : 'Build a Hearth Cafe',
      eraHint: 'Frontier Town',
    },
    {
      id: 'cold_cellar',
      label: 'Cold Cellar (<5°C)',
      completed: coldCellarMet,
      detail: `${storageBonus.roomTempC}°C · ${storageBonus.shelfLifeLabel}`,
      eraHint: 'Industrial Outpost',
    },
    {
      id: 'armory',
      label: 'Armory',
      completed: armoryMet,
      detail: armoryMet
        ? `${trackedWeapons.length} tracked · ${storedWeaponTotal} stashed`
        : 'Operational Forge + weapon stock or Armory tech',
      eraHint: 'Industrial Outpost',
    },
    {
      id: 'clinic_prosthetics',
      label: 'Clinic & Prosthetics',
      completed: clinicProstheticsMet,
      detail: `${c.med_bed ?? 0} med beds · ${totalProstheticStock} forged parts`,
      eraHint: 'Industrial Outpost',
    },
    {
      id: 'stone_perimeter',
      label: 'Stone Perimeter',
      completed: stonePerimeterMet,
      detail: `${c.stone_wall ?? 0} stone walls · ${c.turret ?? 0} turrets · ${c.sandbag ?? 0} sandbags`,
      eraHint: 'Sovereign City',
    },
  ];

  const completedMilestones = milestones.filter((m) => m.completed).length;

  const hasRedundantPower =
    (c.solar_panel ?? 0) >= 2 || (c.battery ?? 0) >= 2 || basePhase.metrics.hasShipReactor;
  const industrialMet =
    basePhase.phaseNumber >= 4 ||
    (basePhase.phaseNumber >= 3 &&
      (c.forge ?? 0) > 0 &&
      idx.productionStationCount >= 3 &&
      (hasRedundantPower || coldCellarMet || armoryMet));
  const sovereignMet =
    basePhase.phaseNumber >= 4 &&
    completedMilestones >= 6 &&
    (basePhase.metrics.hasShipReactor ||
      Boolean(state.research?.unlocked?.starship) ||
      (completedMilestones >= 7 && stonePerimeterMet));

  const eraId: CivilizationEraId = sovereignMet
    ? 'sovereign_city'
    : industrialMet
      ? 'industrial_outpost'
      : basePhase.phaseNumber >= 3
        ? 'frontier_town'
        : basePhase.phaseNumber >= 2
          ? 'homestead'
          : 'camp';

  const currentStage = ERA_CATALOG.find((e) => e.id === eraId) ?? ERA_CATALOG[0];
  const nextStage = ERA_CATALOG.find((e) => e.rank === currentStage.rank + 1) ?? null;
  const phases: CivilizationEraStage[] = ERA_CATALOG.map((e) => ({
    ...e,
    reached: e.rank <= currentStage.rank,
    current: e.id === eraId,
  }));

  const milestoneFrac = milestones.length > 0 ? completedMilestones / milestones.length : 0;
  const eraProgressPct =
    currentStage.rank === 5
      ? 100
      : Math.min(99, Math.round(((currentStage.rank - 1) / 4) * 75 + milestoneFrac * 25));

  const q = workshop(state);
  const cloth = clothStock(state);
  const productionChains: ProductionChainStage[] = [
    {
      id: 'grain_bakery',
      title: 'Grain & Hearth Bakery',
      chain: 'Raw Crops → Mill Flour → Hearth Bread',
      ready: (c.mill ?? 0) > 0 && ((c.stove ?? 0) > 0 || (c.campfire ?? 0) > 0),
      detail: `${Math.floor(state.resources.raw_food)} raw · ${Math.floor(q.flour)} flour · ${Math.floor(state.resources.meal)} meals`,
    },
    {
      id: 'textile_care',
      title: 'Fiber & Apothecary',
      chain: 'Field Fiber → Tailor Cloth & Dressings',
      ready: (c.sewing_table ?? 0) > 0 || (c.herb_bench ?? 0) > 0,
      detail: `${cloth.fiber} fiber · ${Math.floor(state.resources.medicine)} medicine`,
    },
    {
      id: 'smithy_heirlooms',
      title: 'Metallurgy & Heirloom Forge',
      chain: 'Steel & Wood → T2/T3 Tools → Heirlooms & Prosthetics',
      ready: (c.forge ?? 0) > 0,
      detail: `${Math.floor(state.resources.steel)} steel · ${Math.ceil(q.tools)}s tools · ${trackedWeapons.length} heirlooms`,
    },
    {
      id: 'cold_preservation',
      title: 'Cold Cellar Preservation',
      chain: 'Stone Walls + Shelves / Cooler → Extended Shelf Life',
      ready: storageBonus.roomId > 0 && storageBonus.shelfLifeMultiplier > 1.2,
      detail: `${storageBonus.roomTempC}°C · ${storageBonus.shelfLifeLabel}`,
    },
  ];

  const rawManuals = listExpertManuals(state);
  const manuals: ExpertManualDisplay[] = rawManuals.map((m) => {
    const usable = m.durability > 0;
    const learningBonusPct = usable ? 35 : 0;
    const qualityFloorBonus = usable && (m.quality === 'masterwork' || m.authorSkillLevel >= 10) ? 1 : 0;
    const bonusSummary = !usable
      ? 'Worn out — needs repair'
      : qualityFloorBonus > 0
        ? '+35% learning · +1 quality floor'
        : '+35% learning bonus';
    return {
      id: m.id,
      title: m.title,
      skill: m.skill,
      skillLabel: SKILL_LABELS[m.skill] ?? m.skill,
      authorName: m.authorName,
      authorSkillLevel: m.authorSkillLevel,
      authorStatus: m.authorStatus,
      preservedAfterAuthorLoss: m.preservedAfterAuthorLoss,
      quality: m.quality,
      durability: Math.round(m.durability),
      maxDurability: Math.round(m.maxDurability),
      studyCount: m.studyCount,
      learningBonusPct,
      qualityFloorBonus,
      bonusSummary,
    };
  });

  const lostMasteries: LostMasteryAlert[] = [];
  for (const skill of ALL_SKILLS) {
    const bonus = getColonyManualCraftBonus(state, skill);
    if (bonus.lostMasteryPenalty > 0) {
      lostMasteries.push({
        skill,
        skillLabel: SKILL_LABELS[skill],
        penaltyPct: Math.round(bonus.lostMasteryPenalty * 100),
      });
    }
  }

  const authorCandidate = findManualAuthorCandidate(state, rawManuals);

  return {
    eraId,
    eraRank: currentStage.rank,
    eraLabel: currentStage.label,
    eraTagline: currentStage.tagline,
    nextEraLabel: nextStage?.label ?? null,
    eraProgressPct,
    phases,
    basePhase,
    milestones,
    completedMilestones,
    totalMilestones: milestones.length,
    toolQualities,
    storageBonus,
    productionChains,
    prosthetics,
    totalProstheticStock,
    manuals,
    lostMasteries,
    authorCandidate,
  };
}

export type Wave49SpecializedRoomId =
  | 'residential'
  | 'workshop'
  | 'storage'
  | 'schoolhouse'
  | 'civic'
  | 'xeno';

export interface Wave49SpecializedRoomDisplay {
  id: Wave49SpecializedRoomId;
  label: 'Residential' | 'Workshop' | 'Storage' | 'Schoolhouse' | 'Civic' | 'Alien Forge';
  count: number;
  active: boolean;
}

export type Wave49AlienFacilityId =
  | 'xenoLab'
  | 'xenoForge'
  | 'androidCradle'
  | 'synthKitchen'
  | 'zeroPointGen'
  | 'bioAlloyWall';

export interface Wave49AlienFacilityDisplay {
  id: Wave49AlienFacilityId;
  label:
    | 'Xeno-Decoding Lab'
    | 'Xeno-Forge Foundry'
    | 'Android Ascension Cradle'
    | 'Molecular Synth-Kitchen'
    | 'Zero-Point Reactor'
    | 'Bio-Alloy Citadel Walls';
  built: number;
  operational: number;
  broken: number;
  statusLabel: string;
}

export interface Wave49CivMasterplanViewModel {
  stage: CivilizationStageNumber;
  totalStages: 7;
  stageBadge: string;
  stageTitle: string;
  eraLabel: string;
  stageProgressPct: number;
  overallProgressPct: number;
  nextObjective: string;
  activeBottleneck: string | null;
  stages: CivilizationStageProgress[];
  layoutScore: number;
  avenueCompletionPct: number;
  pavedAvenueTiles: number;
  primaryAvenueTiles: number;
  stoneAvenueTiles: number;
  avenueEncroachments: number;
  specializedRooms: Wave49SpecializedRoomDisplay[];
  activeDistrictCategories: number;
  totalSpecializedRooms: number;
  nextPlannedRoomName: string | null;
  nextPlannedRoomReason: string | null;
  schoolhouseRoomCount: number;
  schoolDeskBuilt: number;
  schoolDeskOperational: number;
  schoolhouseActive: boolean;
  schoolhouseStatusLabel: string;
  alienFacilities: Wave49AlienFacilityDisplay[];
  totalAlienMachinesBuilt: number;
  totalAlienMachinesOperational: number;
  zeroPointReactorsBuilt: number;
  zeroPointReactorsOperational: number;
  zeroPointPowerW: number;
  zeroPointPowerLabel: string;
  alienElectricDemandW: number;
  bioAlloyWallCount: number;
  gridPowered: boolean;
  solarFlare: boolean;
  summaryLine: string;
}

function formatCommaInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function hasValidWave49TileGrid(state: GameState | null | undefined): boolean {
  return Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      Number.isFinite(state.width) &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      Number.isFinite(state.height) &&
      state.height > 0 &&
      Array.isArray(state.tiles[0]) &&
      state.tiles[0].length > 0
  );
}

function formatAlienMachineStatus(counts: AlienPhysicalMachineCounts): string {
  if (counts.built <= 0) return 'Not Built';
  if (counts.broken > 0) {
    return `${counts.operational}/${counts.built} Online · ${counts.broken} Broken`;
  }
  return `${counts.operational}/${counts.built} Online`;
}

function formatZeroPointStatus(
  counts: AlienPhysicalMachineCounts,
  zeroPointPowerW: number,
  solarFlare: boolean
): string {
  if (counts.built <= 0) return '0 Built · +5,000W/Unit';
  if (solarFlare) return `0/${counts.built} · Solar Flare`;
  if (counts.operational > 0) {
    return `${counts.operational}/${counts.built} · +${formatCommaInt(zeroPointPowerW)}W`;
  }
  return `0/${counts.built} Online`;
}

function formatBioAlloyWallStatus(counts: AlienPhysicalMachineCounts): string {
  if (counts.built <= 0) return '0 Built';
  return `${counts.operational}/${counts.built} Intact`;
}

const ZERO_MACHINE_COUNTS: AlienPhysicalMachineCounts = Object.freeze({
  built: 0,
  operational: 0,
  broken: 0,
});

/**
 * Pure zero-mutation Wave 49 Civilization Mission, Master City Grid,
 * Indoor Children's Schoolhouse, and Physical Alien Facility view model.
 * Reads ONLY pure helpers (`evaluateCivilizationMission`, `getCityMasterplanReport`,
 * `getAlienPhysicalGridSummary`) with zero `liveRuntimeBridge` imports and zero writes.
 */
export function buildWave49CivMasterplanViewModel(state: GameState): Wave49CivMasterplanViewModel {
  const validGrid = hasValidWave49TileGrid(state);
  const validMission = Boolean(
    validGrid &&
      Array.isArray(state?.pawns) &&
      state?.resources &&
      state?.research?.unlocked
  );

  const mission = validMission
    ? evaluateCivilizationMission(state)
    : {
        stage: 1 as CivilizationStageNumber,
        stageTitle: CIVILIZATION_STAGES[0].title,
        eraLabel: CIVILIZATION_STAGES[0].eraLabel,
        progressPct: 0,
        stageProgressPct: 0,
        overallProgressPct: 0,
        nextObjective: 'Build enclosed shelter walls and beds for every colonist.',
        activeBottleneck: 'Colonists still need sheltered beds under a roof.',
        recommendedPriorityJob: 'build' as const,
        recommendedTechId: null,
        stages: CIVILIZATION_STAGES.map((s) => ({
          stage: s.stage,
          title: s.title,
          completed: false,
          progressPct: 0,
          metCriteria: 0,
          totalCriteria: s.stage === 7 ? 6 : s.stage === 6 ? 3 : 4,
        })),
      };

  const masterplan = validGrid
    ? getCityMasterplanReport(state)
    : {
        layoutScore: 0,
        avenueCompletionPct: 0,
        primaryAvenueTiles: 0,
        pavedAvenueTiles: 0,
        stoneAvenueTiles: 0,
        avenueEncroachments: 0,
        specializedRooms: {
          residential: 0,
          workshop: 0,
          storage: 0,
          schoolhouse: 0,
          civic: 0,
          xeno: 0,
          total: 0,
        },
        xenoFacilitiesBuilt: 0,
        nextPlannedRoom: {
          id: 'residential_dorm',
          name: 'Residential Dormitory',
          district: 'residential_row' as const,
          reason: 'Establish enclosed housing in Residential Row facing the Grand Boulevard.',
        },
        summary: 'Masterplan Score 0/100 · Avenues 0% paved · 0 specialized rooms (0/6 districts active)',
      };

  const alienGrid = validGrid
    ? getAlienPhysicalGridSummary(state)
    : {
        xenoLab: ZERO_MACHINE_COUNTS,
        xenoForge: ZERO_MACHINE_COUNTS,
        androidCradle: ZERO_MACHINE_COUNTS,
        synthKitchen: ZERO_MACHINE_COUNTS,
        zeroPointGen: ZERO_MACHINE_COUNTS,
        bioAlloyWall: ZERO_MACHINE_COUNTS,
        dreamDome: ZERO_MACHINE_COUNTS,
        gravPad: ZERO_MACHINE_COUNTS,
        phaseGate: ZERO_MACHINE_COUNTS,
        schoolDesk: ZERO_MACHINE_COUNTS,
        totalAlienMachinesBuilt: 0,
        totalAlienMachinesOperational: 0,
        zeroPointPowerW: 0,
        alienElectricDemandW: 0,
        bioAlloyWallCount: 0,
        schoolDeskCount: 0,
        gridPowered: false,
        solarFlare: false,
      };

  const spec = masterplan.specializedRooms;
  const specializedRooms: Wave49SpecializedRoomDisplay[] = [
    { id: 'residential', label: 'Residential', count: spec.residential, active: spec.residential > 0 },
    { id: 'workshop', label: 'Workshop', count: spec.workshop, active: spec.workshop > 0 },
    { id: 'storage', label: 'Storage', count: spec.storage, active: spec.storage > 0 },
    { id: 'schoolhouse', label: 'Schoolhouse', count: spec.schoolhouse, active: spec.schoolhouse > 0 },
    { id: 'civic', label: 'Civic', count: spec.civic, active: spec.civic > 0 },
    { id: 'xeno', label: 'Alien Forge', count: spec.xeno, active: spec.xeno > 0 },
  ];
  const activeDistrictCategories = specializedRooms.filter((r) => r.active).length;

  const schoolhouseRoomCount = spec.schoolhouse;
  const schoolDeskBuilt = alienGrid.schoolDesk.built;
  const schoolDeskOperational = alienGrid.schoolDesk.operational;
  const schoolhouseActive = schoolhouseRoomCount > 0 && schoolDeskOperational > 0;
  const schoolhouseStatusLabel = schoolhouseActive
    ? `Active (${schoolDeskOperational} ${schoolDeskOperational === 1 ? 'Desk' : 'Desks'})`
    : schoolDeskBuilt > 0 && schoolhouseRoomCount === 0
      ? 'Desk Outdoors · Enclose Classroom'
      : schoolDeskBuilt > 0
        ? 'Desk Needs Repair'
        : 'Not Built';

  const zeroPointPowerLabel = alienGrid.solarFlare && alienGrid.zeroPointGen.built > 0
    ? '0W · Solar Flare'
    : alienGrid.zeroPointPowerW > 0
      ? `+${formatCommaInt(alienGrid.zeroPointPowerW)}W Clean Power`
      : '0W · +5,000W per Reactor';

  const alienFacilities: Wave49AlienFacilityDisplay[] = [
    {
      id: 'xenoLab',
      label: 'Xeno-Decoding Lab',
      built: alienGrid.xenoLab.built,
      operational: alienGrid.xenoLab.operational,
      broken: alienGrid.xenoLab.broken,
      statusLabel: formatAlienMachineStatus(alienGrid.xenoLab),
    },
    {
      id: 'xenoForge',
      label: 'Xeno-Forge Foundry',
      built: alienGrid.xenoForge.built,
      operational: alienGrid.xenoForge.operational,
      broken: alienGrid.xenoForge.broken,
      statusLabel: formatAlienMachineStatus(alienGrid.xenoForge),
    },
    {
      id: 'androidCradle',
      label: 'Android Ascension Cradle',
      built: alienGrid.androidCradle.built,
      operational: alienGrid.androidCradle.operational,
      broken: alienGrid.androidCradle.broken,
      statusLabel: formatAlienMachineStatus(alienGrid.androidCradle),
    },
    {
      id: 'synthKitchen',
      label: 'Molecular Synth-Kitchen',
      built: alienGrid.synthKitchen.built,
      operational: alienGrid.synthKitchen.operational,
      broken: alienGrid.synthKitchen.broken,
      statusLabel: formatAlienMachineStatus(alienGrid.synthKitchen),
    },
    {
      id: 'zeroPointGen',
      label: 'Zero-Point Reactor',
      built: alienGrid.zeroPointGen.built,
      operational: alienGrid.zeroPointGen.operational,
      broken: alienGrid.zeroPointGen.broken,
      statusLabel: formatZeroPointStatus(
        alienGrid.zeroPointGen,
        alienGrid.zeroPointPowerW,
        alienGrid.solarFlare
      ),
    },
    {
      id: 'bioAlloyWall',
      label: 'Bio-Alloy Citadel Walls',
      built: alienGrid.bioAlloyWall.built,
      operational: alienGrid.bioAlloyWall.operational,
      broken: alienGrid.bioAlloyWall.broken,
      statusLabel: formatBioAlloyWallStatus(alienGrid.bioAlloyWall),
    },
  ];

  const stageBadge = `Stage ${mission.stage}/7`;
  const summaryLine =
    `${stageBadge} · ${mission.stageTitle} (${mission.overallProgressPct}%) · ` +
    `Grid ${masterplan.layoutScore}/100 · Avenues ${masterplan.avenueCompletionPct}% · ` +
    `Schoolhouse: ${schoolhouseActive ? 'Active' : 'Pending'} · ` +
    `Zero-Point: ${alienGrid.zeroPointPowerW > 0 ? `+${formatCommaInt(alienGrid.zeroPointPowerW)}W` : '0W'}`;

  return {
    stage: mission.stage,
    totalStages: 7,
    stageBadge,
    stageTitle: mission.stageTitle,
    eraLabel: mission.eraLabel,
    stageProgressPct: mission.stageProgressPct,
    overallProgressPct: mission.overallProgressPct,
    nextObjective: mission.nextObjective,
    activeBottleneck: mission.activeBottleneck,
    stages: mission.stages,
    layoutScore: masterplan.layoutScore,
    avenueCompletionPct: masterplan.avenueCompletionPct,
    pavedAvenueTiles: masterplan.pavedAvenueTiles,
    primaryAvenueTiles: masterplan.primaryAvenueTiles,
    stoneAvenueTiles: masterplan.stoneAvenueTiles,
    avenueEncroachments: masterplan.avenueEncroachments,
    specializedRooms,
    activeDistrictCategories,
    totalSpecializedRooms: spec.total,
    nextPlannedRoomName: masterplan.nextPlannedRoom?.name ?? null,
    nextPlannedRoomReason: masterplan.nextPlannedRoom?.reason ?? null,
    schoolhouseRoomCount,
    schoolDeskBuilt,
    schoolDeskOperational,
    schoolhouseActive,
    schoolhouseStatusLabel,
    alienFacilities,
    totalAlienMachinesBuilt: alienGrid.totalAlienMachinesBuilt,
    totalAlienMachinesOperational: alienGrid.totalAlienMachinesOperational,
    zeroPointReactorsBuilt: alienGrid.zeroPointGen.built,
    zeroPointReactorsOperational: alienGrid.zeroPointGen.operational,
    zeroPointPowerW: alienGrid.zeroPointPowerW,
    zeroPointPowerLabel,
    alienElectricDemandW: alienGrid.alienElectricDemandW,
    bioAlloyWallCount: alienGrid.bioAlloyWallCount,
    gridPowered: alienGrid.gridPowered,
    solarFlare: alienGrid.solarFlare,
    summaryLine,
  };
}

export type Wave51PlanetaryModifierId =
  | 'crop_fertility'
  | 'ore_geothermal'
  | 'xeno_decoding'
  | 'frontier_threat';

export interface Wave51PlanetaryModifierBadge {
  id: Wave51PlanetaryModifierId;
  label: 'Crop Fertility' | 'Ore & Geothermal' | 'Xeno-Decoding' | 'Frontier Threat';
  valueLabel: string;
  tone: 'emerald' | 'amber' | 'violet' | 'rose' | 'neutral';
  detail: string;
}

export interface Wave51ExoplanetHudViewModel {
  worldNumber: number;
  worldBadge: string;
  exoplanetId: ExoplanetId | null;
  planetName: string;
  tagline: string;
  isExoplanet: boolean;
  dynastyName: string;
  vesselLabel: string;
  originColonyName: string | null;
  modifierBadges: Wave51PlanetaryModifierBadge[];
  foundersCarried: number;
  androidsCarried: number;
  booksCarried: number;
  blueprintsCarried: number;
  totalWorldsAscended: number;
  summaryLine: string;
}

interface RawWave51ActiveExoplanet {
  id?: unknown;
  exoplanetId?: unknown;
  name?: unknown;
  planetName?: unknown;
  worldNumber?: unknown;
  dynastyName?: unknown;
  vesselMode?: unknown;
  originColonyName?: unknown;
  modifiers?: Partial<ExoplanetWorldModifiers> | null;
  foundersCarried?: unknown;
  androidsCarried?: unknown;
  booksCarried?: unknown;
  blueprintsCarried?: unknown;
  worldsAscended?: unknown;
  totalWorldsAscended?: unknown;
}

interface StateWithWave51LivingExpansion {
  livingExpansion?: {
    activeExoplanet?: unknown;
    offworld?: unknown;
  };
  wave50Offworld?: unknown;
}

const WAVE51_EXOPLANET_ALIASES: Readonly<Record<string, ExoplanetId>> = Object.freeze({
  verdant_gaia: 'verdant_gaia',
  verdant_gaia_iv: 'verdant_gaia',
  crystalline_forge: 'crystalline_forge',
  crystalline_forge_ix: 'crystalline_forge',
  archon_relic_world: 'archon_relic_world',
  archon_prime: 'archon_relic_world',
  crimson_frontier: 'crimson_frontier',
});

const WAVE51_EXOPLANET_NAME_MAP: Readonly<Record<string, ExoplanetId>> = Object.freeze({
  'verdant gaia-iv': 'verdant_gaia',
  'verdant gaia iv': 'verdant_gaia',
  'crystalline forge-ix': 'crystalline_forge',
  'crystalline forge ix': 'crystalline_forge',
  'archon prime': 'archon_relic_world',
  'crimson frontier': 'crimson_frontier',
});

const WAVE51_HUD_VESSEL_LABELS: Readonly<Record<LaunchVesselMode, string>> = Object.freeze({
  none: 'Frontier Homeworld',
  modular_starship: 'Modular Starship',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  dual_fleet: 'Dual Starship & Gravship Fleet',
});

function wave51HudSafeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function wave51HudSafeNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wave51HudSanitizeText(value: unknown, fallback: string, maxLen = 48): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/gi, (_m, a: string, b: string) =>
      `${a}_${b}`
        .split('_')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ')
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function wave51HudNormalizeExoplanetId(rawId: unknown, rawName?: unknown): ExoplanetId | null {
  if (typeof rawId === 'string') {
    const key = rawId.trim().toLowerCase();
    if (key in WAVE51_EXOPLANET_ALIASES) return WAVE51_EXOPLANET_ALIASES[key];
    if (key in WAVE51_EXOPLANET_NAME_MAP) return WAVE51_EXOPLANET_NAME_MAP[key];
  }
  if (typeof rawName === 'string') {
    const nameKey = rawName.trim().toLowerCase();
    if (nameKey in WAVE51_EXOPLANET_NAME_MAP) return WAVE51_EXOPLANET_NAME_MAP[nameKey];
  }
  return null;
}

function wave51HudDecodeOffworld(raw: unknown): OffworldMigrationState | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeOffworldMigration(trimmed);
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeOffworldMigration(rawStr);
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      try {
        return deserializeOffworldMigration(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.daughterColonies) && Array.isArray(obj.legacyArchive)) {
      return obj as unknown as OffworldMigrationState;
    }
  }
  return null;
}

function wave51HudVesselLabel(raw: unknown, isExoplanet: boolean): string {
  if (!isExoplanet) return 'Frontier Homeworld';
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase() as LaunchVesselMode;
    if (key in WAVE51_HUD_VESSEL_LABELS && key !== 'none') {
      return WAVE51_HUD_VESSEL_LABELS[key];
    }
  }
  return 'Interstellar Ark';
}

function buildWave51ModifierBadges(
  exoplanetId: ExoplanetId | null,
  rawModifiers?: Partial<ExoplanetWorldModifiers> | null
): Wave51PlanetaryModifierBadge[] {
  if (!exoplanetId) {
    return [
      {
        id: 'crop_fertility',
        label: 'Crop Fertility',
        valueLabel: '1.00× Baseline',
        tone: 'neutral',
        detail: 'Standard homeworld growing cadence and temperate soil yield.',
      },
      {
        id: 'ore_geothermal',
        label: 'Ore & Geothermal',
        valueLabel: '1.00× Baseline',
        tone: 'neutral',
        detail: 'Standard steel seams, stone outcrops, and geothermal fissures.',
      },
      {
        id: 'xeno_decoding',
        label: 'Xeno-Decoding',
        valueLabel: 'Standard Signal',
        tone: 'neutral',
        detail: 'Baseline alien signal recovery from homeworld salvage.',
      },
      {
        id: 'frontier_threat',
        label: 'Frontier Threat',
        valueLabel: '1.00× Standard',
        tone: 'neutral',
        detail: 'Standard frontier raid scaling and seasonal pressure.',
      },
    ];
  }

  const base = EXOPLANET_CATALOG[exoplanetId].worldModifiers;
  const richSoil = wave51HudSafeNum(rawModifiers?.richSoilMultiplier, base.richSoilMultiplier);
  const mineral = wave51HudSafeNum(rawModifiers?.mineralMultiplier, base.mineralMultiplier);
  const geoBonus = wave51HudSafeInt(rawModifiers?.geothermalBonus, base.geothermalBonus);
  const ruinDensity = wave51HudSafeNum(rawModifiers?.alienRuinDensity, base.alienRuinDensity);
  const threatScale = wave51HudSafeNum(rawModifiers?.threatScale, base.threatScale);

  const soilPct = Math.round((richSoil - 1) * 100);
  const cropBadge: Wave51PlanetaryModifierBadge =
    soilPct > 0
      ? {
          id: 'crop_fertility',
          label: 'Crop Fertility',
          valueLabel: `+${soilPct}% Rich Soil`,
          tone: 'emerald',
          detail: 'Enriched exoplanet loam accelerates active planted crop growth.',
        }
      : soilPct < 0
        ? {
            id: 'crop_fertility',
            label: 'Crop Fertility',
            valueLabel: `${soilPct}% Harsh Soil`,
            tone: 'amber',
            detail: 'Arid or frozen crust demands insulated farms and greenhouse planning.',
          }
        : {
            id: 'crop_fertility',
            label: 'Crop Fertility',
            valueLabel: '1.00× Standard',
            tone: 'neutral',
            detail: 'Balanced frontier soil suitable for standard crop rotations.',
          };

  const minPct = Math.round((mineral - 1) * 100);
  const oreValue =
    minPct > 0 && geoBonus > 0
      ? `+${minPct}% Ore · +${geoBonus} Geo`
      : minPct > 0
        ? `+${minPct}% Ore Veins`
        : geoBonus > 0
          ? `+${geoBonus} Geo Vents`
          : '1.00× Baseline';
  const oreBadge: Wave51PlanetaryModifierBadge = {
    id: 'ore_geothermal',
    label: 'Ore & Geothermal',
    valueLabel: oreValue,
    tone: minPct > 0 || geoBonus > 0 ? 'amber' : 'neutral',
    detail:
      minPct > 0 || geoBonus > 0
        ? 'Dense surface mineral seams and extra geothermal vents fuel heavy industry.'
        : 'Baseline mineral veins and geothermal activity across landing ridges.',
  };

  const xenoBadge: Wave51PlanetaryModifierBadge =
    exoplanetId === 'archon_relic_world' || ruinDensity >= 1.5
      ? {
          id: 'xeno_decoding',
          label: 'Xeno-Decoding',
          valueLabel: '+25% Vault Boost',
          tone: 'violet',
          detail: 'Dormant Archon monoliths accelerate active Xeno-Decoding projects.',
        }
      : ruinDensity >= 0.5
        ? {
            id: 'xeno_decoding',
            label: 'Xeno-Decoding',
            valueLabel: `Elevated Ruins (${ruinDensity.toFixed(1)}×)`,
            tone: 'violet',
            detail: 'Scattered border relics emit steady high-band xeno telemetry.',
          }
        : {
            id: 'xeno_decoding',
            label: 'Xeno-Decoding',
            valueLabel: `Trace Signals (${ruinDensity.toFixed(2)}×)`,
            tone: 'neutral',
            detail: 'Sparse frontier relics yield occasional xeno-decoding leads.',
          };

  const threatPct = Math.round((threatScale - 1) * 100);
  const threatBadge: Wave51PlanetaryModifierBadge =
    threatScale >= 1.5
      ? {
          id: 'frontier_threat',
          label: 'Frontier Threat',
          valueLabel: `${threatScale.toFixed(2)}× Extreme`,
          tone: 'rose',
          detail: 'Veteran border warlords and orbital storms test fortified citadels.',
        }
      : threatScale >= 1.25
        ? {
            id: 'frontier_threat',
            label: 'Frontier Threat',
            valueLabel: `${threatScale.toFixed(2)}× High`,
            tone: 'rose',
            detail: 'Heightened hostile incursions guard ancient exoplanet vaults.',
          }
        : threatPct > 0
          ? {
              id: 'frontier_threat',
              label: 'Frontier Threat',
              valueLabel: `+${threatPct}% Elevated`,
              tone: 'amber',
              detail: 'Territorial apex wildlife and frontier raiders keep garrisons sharp.',
            }
          : {
              id: 'frontier_threat',
              label: 'Frontier Threat',
              valueLabel: '1.00× Standard',
              tone: 'neutral',
              detail: 'Standard frontier threat cadence.',
            };

  return [cropBadge, oreBadge, xenoBadge, threatBadge];
}

/**
 * Pure zero-mutation Wave 51 Active Exoplanet Civilization HUD view model.
 * Reads `state.livingExpansion?.activeExoplanet` and `state.livingExpansion?.offworld`
 * across all 4 Exoplanets from `EXOPLANET_CATALOG` plus clean World #1 Homeworld state.
 */
export function buildWave51ExoplanetHudViewModel(state: GameState): Wave51ExoplanetHudViewModel {
  const host = (state ?? {}) as GameState & StateWithWave51LivingExpansion;
  const activeRaw = host.livingExpansion?.activeExoplanet as
    | RawWave51ActiveExoplanet
    | null
    | undefined;
  const activeObj =
    activeRaw && typeof activeRaw === 'object' && !Array.isArray(activeRaw)
      ? activeRaw
      : null;

  const offworld = wave51HudDecodeOffworld(
    host.livingExpansion?.offworld ?? host.wave50Offworld
  );
  const latestArchive =
    offworld && Array.isArray(offworld.legacyArchive) && offworld.legacyArchive.length > 0
      ? offworld.legacyArchive[offworld.legacyArchive.length - 1]
      : null;

  const activeExoId = activeObj
    ? wave51HudNormalizeExoplanetId(
        activeObj.id ?? activeObj.exoplanetId,
        activeObj.name ?? activeObj.planetName
      )
    : null;
  const offworldExoId = offworld
    ? wave51HudNormalizeExoplanetId(
        offworld.currentExoplanetId ?? latestArchive?.destinationExoplanetId,
        offworld.currentPlanetName ?? latestArchive?.destinationPlanetName
      )
    : null;

  const activeWorldNum = activeObj
    ? wave51HudSafeInt(activeObj.worldNumber, activeExoId ? 2 : 1)
    : 1;
  const offworldWorldNum = offworld
    ? Math.max(
        wave51HudSafeInt(offworld.worldNumber, 1),
        latestArchive ? wave51HudSafeInt(latestArchive.worldNumber, 1) + 1 : 1
      )
    : 1;
  const offworldMigrations = offworld
    ? Math.max(
        wave51HudSafeInt(offworld.totalMigrationsCompleted, 0),
        Array.isArray(offworld.legacyArchive) ? offworld.legacyArchive.length : 0
      )
    : 0;

  const rawWorldNumber = Math.max(1, activeWorldNum, offworldWorldNum);
  const isExoplanet =
    activeExoId !== null || rawWorldNumber >= 2 || offworldMigrations >= 1;

  const exoplanetId: ExoplanetId | null = isExoplanet
    ? activeExoId ?? offworldExoId ?? 'verdant_gaia'
    : null;
  const worldNumber = isExoplanet ? Math.max(2, rawWorldNumber) : 1;
  const spec = exoplanetId ? EXOPLANET_CATALOG[exoplanetId] : null;

  const planetName = spec ? spec.name : DEFAULT_HOME_PLANET_NAME;
  const tagline = spec ? spec.tagline : 'Frontier Homeworld · Founding Generation';

  const cleanColonyName = wave51HudSanitizeText(host.colonyName, 'Frontier Pioneers', 36);
  const dynastyName = wave51HudSanitizeText(
    isExoplanet
      ? activeObj?.dynastyName ?? latestArchive?.foundingDynastyName ?? cleanColonyName
      : cleanColonyName,
    isExoplanet ? 'Frontier Dynasty' : 'Frontier Pioneers',
    36
  );

  const vesselLabel = wave51HudVesselLabel(
    activeObj?.vesselMode ?? latestArchive?.vesselMode,
    isExoplanet
  );

  const originColonyRaw = activeObj?.originColonyName ?? latestArchive?.colonyName;
  const originColonyName =
    isExoplanet && typeof originColonyRaw === 'string' && originColonyRaw.trim()
      ? wave51HudSanitizeText(originColonyRaw, '', 36) || null
      : null;

  const foundersCarried = isExoplanet
    ? activeObj && activeObj.foundersCarried !== undefined
      ? wave51HudSafeInt(activeObj.foundersCarried, 0)
      : latestArchive && Array.isArray(latestArchive.departedFounderNames)
        ? latestArchive.departedFounderNames.length
        : 0
    : 0;

  const androidsCarried = isExoplanet
    ? activeObj && activeObj.androidsCarried !== undefined
      ? wave51HudSafeInt(activeObj.androidsCarried, 0)
      : latestArchive
        ? wave51HudSafeInt(latestArchive.androidCount, 0)
        : 0
    : 0;

  const booksCarried = isExoplanet
    ? activeObj && activeObj.booksCarried !== undefined
      ? wave51HudSafeInt(activeObj.booksCarried, 0)
      : latestArchive
        ? wave51HudSafeInt(latestArchive.knowledgeBookCount, 0)
        : 0
    : 0;

  const blueprintsCarried = isExoplanet
    ? activeObj && activeObj.blueprintsCarried !== undefined
      ? wave51HudSafeInt(activeObj.blueprintsCarried, 0)
      : latestArchive && Array.isArray(latestArchive.alienBlueprintsCarried)
        ? latestArchive.alienBlueprintsCarried.length
        : 0
    : 0;

  const totalWorldsAscended = isExoplanet
    ? Math.max(
        worldNumber - 1,
        offworldMigrations,
        activeObj ? wave51HudSafeInt(activeObj.worldsAscended ?? activeObj.totalWorldsAscended, 0) : 0
      )
    : 0;

  const modifierBadges = buildWave51ModifierBadges(
    exoplanetId,
    activeObj?.modifiers ?? null
  );

  const worldBadge = `World #${worldNumber}`;
  const summaryLine = isExoplanet
    ? `${worldBadge} · ${planetName} · ${dynastyName} (${vesselLabel}) · ${totalWorldsAscended} ${totalWorldsAscended === 1 ? 'World' : 'Worlds'} Ascended`
    : `${worldBadge} · ${planetName} · Frontier Homeworld`;

  return {
    worldNumber,
    worldBadge,
    exoplanetId,
    planetName,
    tagline,
    isExoplanet,
    dynastyName,
    vesselLabel,
    originColonyName,
    modifierBadges,
    foundersCarried,
    androidsCarried,
    booksCarried,
    blueprintsCarried,
    totalWorldsAscended,
    summaryLine,
  };
}

function wave51ModifierToneClass(tone: Wave51PlanetaryModifierBadge['tone']): string {
  switch (tone) {
    case 'emerald':
      return 'bg-[#163128]/90 border-[#71BD88]/50 text-[#D9F9E6]';
    case 'amber':
      return 'bg-[#2B2214]/90 border-[#E8AD55]/45 text-[#FCE3B4]';
    case 'violet':
      return 'bg-[#211E3A]/90 border-[#A882F5]/50 text-[#EDE6FF]';
    case 'rose':
      return 'bg-[#331D19]/90 border-[#D97757]/55 text-[#FFD8C9]';
    default:
      return 'bg-[#152026]/85 border-white/10 text-[#C3D3D5]';
  }
}

export type Wave69MultiEraPersistedFormat =
  | 'absent'
  | 'idle'
  | 'compact'
  | 'rich'
  | 'hydrated';

export interface MultiEraMaterialTierView {
  id: MultiEraMaterialTierId;
  rank: 1 | 2 | 3 | 4 | 5;
  label: string;
  eraLabel: string;
  wallHp: number;
  wallHpLabel: string;
  coverPct: number;
  beautyBonus: number;
  fireproof: boolean;
  breachResistant: boolean;
  selfRepairHpPerSec: number;
  selfRepairLabel: string;
  thermalInsulationBonusPct: number;
  thermalBonusLabel: string | null;
  roomImpressivenessBonusPct: number;
  prerequisiteBadges: string[];
  missingPrerequisites: string[];
  reached: boolean;
  isCurrent: boolean;
  isNextSequential: boolean;
}

export interface MultiEraTierUpgradeActionView {
  targetTier: MultiEraMaterialTierId;
  targetTierLabel: string;
  tileCount: number;
  wallHpFrom: number;
  wallHpTo: number;
  cost: MultiEraResourceStockpile;
  costLabel: string;
  shortfall: MultiEraResourceStockpile;
  shortfallLabel: string | null;
  missingPrerequisites: string[];
  canUpgrade: boolean;
  disabledReason: string | null;
  buttonLabel: string;
}

export interface MultiEraWingView {
  wingId: CivilizationWingId;
  label: string;
  shortLabel: string;
  categoryLabel: string;
  dimensionsLabel: string;
  status: CivilizationWingStatus;
  statusLabel: string;
  stepsCompleted: number;
  stepsRequired: number;
  progressPct: number;
  completedCount: number;
  maxCopies: number;
  powerDrawW: number;
  powerLabel: string;
  bonusSummary: string;
  activeBonusSummary: string;
  minMaterialTier: MultiEraMaterialTierId;
  minMaterialTierLabel: string;
  prerequisiteBadges: string[];
  missingPrerequisites: string[];
  cost: MultiEraResourceStockpile;
  costLabel: string;
  shortfall: MultiEraResourceStockpile;
  canCommission: boolean;
  disabledReason: string | null;
  buttonLabel: string;
}

export interface MultiEraBiomeThermalView {
  biome: MultiEraBiome;
  biomeLabel: string;
  requiresThermalInsulation: boolean;
  insulatedRoomCount: number;
  totalRoomCount: number;
  uninsulatedRoomCount: number;
  coverageLabel: string;
  thermalRiskActive: boolean;
  thermalBadge: 'Insulated' | 'Needs Insulation';
  thermalAlert: string | null;
  insulationCost: MultiEraResourceStockpile;
  insulationCostLabel: string;
  insulationShortfall: MultiEraResourceStockpile;
  canInsulate: boolean;
  insulateDisabledReason: string | null;
  insulateButtonLabel: string;
}

export interface MultiEraArchitectureViewModel {
  persistedFormat: Wave69MultiEraPersistedFormat;
  hasExplicitMultiEraArch: boolean;
  day: number;
  currentTier: MultiEraMaterialTierId;
  currentTierRank: 1 | 2 | 3 | 4 | 5;
  currentTierLabel: string;
  currentEraLabel: string;
  wallHp: number;
  wallHpLabel: string;
  coverPct: number;
  selfRepairHpPerSec: number;
  selfRepairLabel: string;
  thermalInsulationBonusPct: number;
  roomImpressivenessBonusPct: number;
  beautyBonus: number;
  upgradedTileCount: number;
  tiers: MultiEraMaterialTierView[];
  nextTierUpgrade: MultiEraTierUpgradeActionView | null;
  wings: MultiEraWingView[];
  operationalWingTypesCount: number;
  totalOperationalWings: number;
  underConstructionWingsCount: number;
  biomeThermal: MultiEraBiomeThermalView;
  recommendedActionLabel: string;
  recommendedMilestone: string;
  recommendedRationale: string;
  stallDetected: boolean;
  stallReason: string | null;
  plan: MultiEraCityEvolutionPlan;
  summaryLine: string;
}

interface StateWithWave69MultiEraArch {
  livingExpansion?: {
    multiEraArch?: unknown;
    crossDlcSynergy?: unknown;
    [key: string]: unknown;
  };
}

function wave69SafeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function wave69SanitizeText(raw: unknown, fallback = ''): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/gi, (token) =>
      formatArchitecturalPlainEnglishLabel(token)
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function wave69ZeroResources(): MultiEraResourceStockpile {
  return { wood: 0, stone: 0, steel: 0, component: 0, silver: 0 };
}

function wave69ScaleResources(
  cost: Readonly<MultiEraResourceStockpile>,
  count: number
): MultiEraResourceStockpile {
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return {
    wood: cost.wood * n,
    stone: cost.stone * n,
    steel: cost.steel * n,
    component: cost.component * n,
    silver: cost.silver * n,
  };
}

function wave69CanAfford(
  pool: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>
): boolean {
  return (
    pool.wood >= cost.wood &&
    pool.stone >= cost.stone &&
    pool.steel >= cost.steel &&
    pool.component >= cost.component &&
    pool.silver >= cost.silver
  );
}

function wave69ComputeShortfall(
  pool: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  return {
    wood: Math.max(0, cost.wood - pool.wood),
    stone: Math.max(0, cost.stone - pool.stone),
    steel: Math.max(0, cost.steel - pool.steel),
    component: Math.max(0, cost.component - pool.component),
    silver: Math.max(0, cost.silver - pool.silver),
  };
}

function wave69FormatCost(cost: Readonly<MultiEraResourceStockpile>): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${formatCommaInt(cost.wood)} Wood`);
  if (cost.stone > 0) parts.push(`${formatCommaInt(cost.stone)} Stone`);
  if (cost.steel > 0) parts.push(`${formatCommaInt(cost.steel)} Steel`);
  if (cost.component > 0) {
    parts.push(
      `${formatCommaInt(cost.component)} ${cost.component === 1 ? 'Component' : 'Components'}`
    );
  }
  if (cost.silver > 0) parts.push(`${formatCommaInt(cost.silver)} Silver`);
  return parts.length > 0 ? parts.join(', ') : 'No material cost';
}

function wave69ResolveStateBiome(state: GameState | null | undefined): MultiEraBiome {
  const b = state?.biome;
  return b === 'tundra' || b === 'desert' ? b : 'temperate';
}

function wave69ResolveLiveResources(
  state: GameState | null | undefined,
  fallback: Readonly<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  const res = state?.resources;
  if (res && typeof res === 'object') {
    return {
      wood: wave69SafeInt(res.wood, 0),
      stone: wave69SafeInt(res.stone, 0),
      steel: wave69SafeInt(res.steel, 0),
      component: wave69SafeInt(res.component, 0),
      silver: wave69SafeInt(res.silver, 0),
    };
  }
  return {
    wood: wave69SafeInt(fallback.wood, 0),
    stone: wave69SafeInt(fallback.stone, 0),
    steel: wave69SafeInt(fallback.steel, 0),
    component: wave69SafeInt(fallback.component, 0),
    silver: wave69SafeInt(fallback.silver, 0),
  };
}

function wave69CollectUnlockedTech(
  state: GameState | null | undefined,
  archTechs: readonly string[]
): string[] {
  const seen = new Set<string>();
  for (const t of archTechs) {
    const clean = String(t ?? '').trim().toLowerCase();
    if (clean) seen.add(clean);
  }
  const unlocked = state?.research?.unlocked;
  if (unlocked && typeof unlocked === 'object') {
    for (const [k, v] of Object.entries(unlocked)) {
      if (v) {
        const clean = k.trim().toLowerCase();
        if (clean) seen.add(clean);
      }
    }
  }
  return Array.from(seen).sort();
}

function wave69ResolveBossChips(
  state: GameState | null | undefined,
  archChips: Readonly<MultiEraBossChipInventory>
): MultiEraBossChipInventory {
  let signalChip = wave69SafeInt(archChips.signal_chip, 0);
  let nanoChip = wave69SafeInt(archChips.nano_structuring_chip, 0);
  const syn = (state as unknown as StateWithWave69MultiEraArch)?.livingExpansion?.crossDlcSynergy;
  if (syn && typeof syn === 'object' && !Array.isArray(syn)) {
    const obj = syn as Record<string, unknown>;
    const chipsObj =
      obj.chips && typeof obj.chips === 'object' && !Array.isArray(obj.chips)
        ? (obj.chips as Record<string, unknown>)
        : obj.cp && typeof obj.cp === 'object' && !Array.isArray(obj.cp)
          ? (obj.cp as Record<string, unknown>)
          : null;
    if (chipsObj) {
      signalChip = Math.max(signalChip, wave69SafeInt(chipsObj.signal_chip, 0));
      nanoChip = Math.max(nanoChip, wave69SafeInt(chipsObj.nano_structuring_chip, 0));
    }
  }
  return {
    signal_chip: signalChip,
    nano_structuring_chip: nanoChip,
  };
}

function wave69NormalizeHydratedArchState(
  rawObj: Record<string, unknown>,
  fallbackDay: number,
  fallbackBiome: MultiEraBiome
): MultiEraArchitectureState {
  const tierCandidate = String(rawObj.currentMaterialTier ?? 'wood') as MultiEraMaterialTierId;
  const currentMaterialTier: MultiEraMaterialTierId = MULTI_ERA_MATERIAL_TIER_ORDER.includes(
    tierCandidate
  )
    ? tierCandidate
    : 'wood';
  const biomeCandidate = String(rawObj.biome ?? fallbackBiome);
  const biome: MultiEraBiome =
    biomeCandidate === 'tundra' || biomeCandidate === 'desert' ? biomeCandidate : 'temperate';
  const totalRoomCount = Math.max(1, wave69SafeInt(rawObj.totalRoomCount, 4));
  const insulatedRoomCount = Math.min(totalRoomCount, wave69SafeInt(rawObj.insulatedRoomCount, 0));
  const upgradedTileCount = Math.max(1, wave69SafeInt(rawObj.upgradedTileCount, 24));
  const day = Math.max(1, wave69SafeInt(rawObj.day, fallbackDay));

  const resRaw =
    rawObj.resources && typeof rawObj.resources === 'object'
      ? (rawObj.resources as Partial<MultiEraResourceStockpile>)
      : undefined;
  const chipsRaw =
    rawObj.bossChips && typeof rawObj.bossChips === 'object'
      ? (rawObj.bossChips as Partial<MultiEraBossChipInventory>)
      : undefined;
  const unlockedTech = Array.isArray(rawObj.unlockedTech)
    ? rawObj.unlockedTech.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
    : [];

  const base = createMultiEraArchitectureState({
    seed: wave69SafeInt(rawObj.seed, 6801),
    day,
    biome,
    currentMaterialTier,
    upgradedTileCount,
    insulatedRoomCount,
    totalRoomCount,
    resources: resRaw,
    unlockedTech,
    bossChips: chipsRaw,
  });

  const rawWings =
    rawObj.wings && typeof rawObj.wings === 'object' && !Array.isArray(rawObj.wings)
      ? (rawObj.wings as Record<string, Partial<CivilizationWingProgress>>)
      : null;
  if (rawWings) {
    for (const wingId of CIVILIZATION_WING_IDS) {
      const rw = rawWings[wingId];
      if (!rw || typeof rw !== 'object') continue;
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      const status: CivilizationWingStatus =
        rw.status === 'under_construction' || rw.status === 'operational'
          ? rw.status
          : 'not_started';
      const stepsRequired = Math.max(1, wave69SafeInt(rw.stepsRequired, spec.constructionSteps));
      const stepsCompleted = Math.min(
        stepsRequired,
        Math.max(0, typeof rw.stepsCompleted === 'number' && Number.isFinite(rw.stepsCompleted) ? Math.round(rw.stepsCompleted * 100) / 100 : 0)
      );
      const completedCount = Math.min(
        MAX_COPIES_PER_CIVILIZATION_WING,
        wave69SafeInt(rw.completedCount, status === 'operational' ? 1 : 0)
      );
      const tierBuiltRaw = String(rw.materialTierBuilt ?? '') as MultiEraMaterialTierId;
      base.wings[wingId] = {
        wingId,
        status,
        stepsCompleted,
        stepsRequired,
        completedCount,
        startedDay: typeof rw.startedDay === 'number' && rw.startedDay > 0 ? Math.floor(rw.startedDay) : null,
        completedDay: typeof rw.completedDay === 'number' && rw.completedDay > 0 ? Math.floor(rw.completedDay) : null,
        materialTierBuilt: MULTI_ERA_MATERIAL_TIER_ORDER.includes(tierBuiltRaw) ? tierBuiltRaw : null,
      };
    }
  }
  return base;
}

function wave69DecodeMultiEraArchFromState(state: GameState | null | undefined): {
  arch: MultiEraArchitectureState;
  persistedFormat: Wave69MultiEraPersistedFormat;
  hasExplicitMultiEraArch: boolean;
} {
  const safeDay = Math.max(1, wave69SafeInt(state?.day, 1));
  const stateBiome = wave69ResolveStateBiome(state);
  const liveResources = wave69ResolveLiveResources(state, wave69ZeroResources());
  const liveTechs = wave69CollectUnlockedTech(state, []);

  const makeFresh = (
    persistedFormat: 'absent' | 'idle'
  ): {
    arch: MultiEraArchitectureState;
    persistedFormat: Wave69MultiEraPersistedFormat;
    hasExplicitMultiEraArch: boolean;
  } => ({
    arch: createMultiEraArchitectureState({
      day: safeDay,
      biome: stateBiome,
      resources: liveResources,
      unlockedTech: liveTechs,
    }),
    persistedFormat,
    hasExplicitMultiEraArch: false,
  });

  const rawTop = (state as unknown as StateWithWave69MultiEraArch)?.livingExpansion?.multiEraArch;
  if (rawTop === undefined || rawTop === null || rawTop === '') {
    return makeFresh('absent');
  }

  let candidate: unknown = rawTop;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return makeFresh('absent');
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return makeFresh('absent');
    }
  }

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return makeFresh('absent');
  }

  let obj = candidate as Record<string, unknown>;
  if ('p' in obj && obj.p !== undefined && !('h' in obj) && !('tier' in obj) && !('currentMaterialTier' in obj)) {
    const unwrapped = obj.p;
    if (typeof unwrapped === 'string') {
      try {
        const parsedInner = JSON.parse(unwrapped);
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) {
          obj = parsedInner as Record<string, unknown>;
        } else {
          return makeFresh('idle');
        }
      } catch {
        return makeFresh('idle');
      }
    } else if (unwrapped && typeof unwrapped === 'object' && !Array.isArray(unwrapped)) {
      obj = unwrapped as Record<string, unknown>;
    } else {
      return makeFresh('idle');
    }
  }

  const isCompact = Number(obj.m) === 1 && Array.isArray(obj.h);
  const isHydrated =
    typeof obj.currentMaterialTier === 'string' &&
    Boolean(obj.wings) &&
    typeof obj.wings === 'object' &&
    !Array.isArray(obj.wings);
  const isRich =
    !isCompact &&
    !isHydrated &&
    (obj.mode === 'rich' ||
      typeof obj.tier === 'string' ||
      Array.isArray(obj.wings) ||
      typeof obj.biome === 'string' ||
      typeof obj.rooms === 'number');

  if (!isCompact && !isHydrated && !isRich) {
    return makeFresh('idle');
  }

  if (isCompact) {
    return {
      arch: deserializeMultiEraArchitectureFromSave(obj),
      persistedFormat: 'compact',
      hasExplicitMultiEraArch: true,
    };
  }
  if (isHydrated) {
    return {
      arch: wave69NormalizeHydratedArchState(obj, safeDay, stateBiome),
      persistedFormat: 'hydrated',
      hasExplicitMultiEraArch: true,
    };
  }
  return {
    arch: deserializeMultiEraArchitectureFromSave(obj),
    persistedFormat: 'rich',
    hasExplicitMultiEraArch: true,
  };
}

function wave69MissingTierPrerequisites(
  targetTier: MultiEraMaterialTierId,
  techSet: ReadonlySet<string>,
  chips: Readonly<MultiEraBossChipInventory>
): string[] {
  const missing: string[] = [];
  if (targetTier === 'stone') {
    if (!techSet.has('stonecutting')) {
      missing.push('Stonecutting');
    }
  } else if (targetTier === 'steel') {
    if (!techSet.has('electricity')) {
      missing.push('Electricity');
    }
    if (!techSet.has('metallurgy') && !techSet.has('fabrication')) {
      missing.push('Metallurgy');
    }
  } else if (targetTier === 'bio_alloy') {
    const hasXeno =
      techSet.has('xeno_decoding') ||
      techSet.has('alien_xeno_decoding') ||
      techSet.has('bio_alloy_wall');
    if (!hasXeno) {
      missing.push('Alien Xeno-Decoding');
    }
  } else if (targetTier === 'crystal_alloy') {
    const hasZeroPoint =
      techSet.has('zero_point') ||
      techSet.has('zero_point_generator') ||
      techSet.has('alien_tech');
    if (!hasZeroPoint) {
      missing.push('Zero-Point Alien Tech');
    }
    const hasBossChip =
      chips.nano_structuring_chip >= 1 ||
      chips.signal_chip >= 1 ||
      techSet.has('nano_structuring_chip') ||
      techSet.has('signal_chip');
    if (!hasBossChip) {
      missing.push('Nano Structuring Chip or Signal Chip');
    }
  }
  return missing;
}

function wave69MissingWingPrerequisites(
  wingId: CivilizationWingId,
  currentTier: MultiEraMaterialTierId,
  techSet: ReadonlySet<string>
): string[] {
  const spec = CIVILIZATION_WING_CATALOG[wingId];
  const currentRank = MULTI_ERA_MATERIAL_TIERS[currentTier].tierRank;
  const requiredRank = MULTI_ERA_MATERIAL_TIERS[spec.minMaterialTier].tierRank;
  const missing: string[] = [];
  if (currentRank < requiredRank) {
    missing.push(`${MULTI_ERA_MATERIAL_TIERS[spec.minMaterialTier].label} tier`);
  }
  for (const tech of spec.requiredTech) {
    let met = techSet.has(tech);
    if (!met && tech === 'biotech_gestation') {
      met = techSet.has('biotech_mechs') || techSet.has('mechanized_farming');
    }
    if (!met && tech === 'grand_architecture') {
      met = techSet.has('fabrication');
    }
    if (!met) {
      missing.push(formatArchitecturalPlainEnglishLabel(tech));
    }
  }
  return missing;
}

function wave69WingActiveBonusSummary(
  wingId: CivilizationWingId,
  completedCount: number
): string {
  const spec = CIVILIZATION_WING_CATALOG[wingId];
  if (completedCount <= 1) {
    return wave69SanitizeText(spec.bonusSummary, spec.bonusSummary);
  }
  const extra = Math.min(MAX_COPIES_PER_CIVILIZATION_WING - 1, completedCount - 1) * 5;
  if (wingId === 'hospital_wing') {
    const imm = spec.bonuses.immunityGainBonusPct + extra;
    const surg = spec.bonuses.surgeryQualityBonusPct + extra;
    return `+${imm}% immunity gain and +${surg}% surgery quality`;
  }
  if (wingId === 'throne_sanctuary') {
    const maj = spec.bonuses.majestyBonusPct + extra;
    const rit = spec.bonuses.ritualQualityBonusPct + extra;
    return `+${maj}% majesty and +${rit}% ritual quality`;
  }
  if (wingId === 'academy_university') {
    const sch = spec.bonuses.childSchoolingSpeedBonusPct + extra;
    const res = spec.bonuses.researchSpeedBonusPct + extra;
    return `+${sch}% child schooling and +${res}% research speed`;
  }
  if (wingId === 'biotech_gene_lab') {
    const gest = spec.bonuses.mechGestationEfficiencyBonusPct + extra;
    const cont = spec.bonuses.pollutionContainmentBonusPct + extra;
    return `+${gest}% gestation and gene extraction efficiency plus +${cont}% pollution containment`;
  }
  const prep = spec.bonuses.launchPrepReductionPct + extra;
  const ready = spec.bonuses.interWorldReadinessBonusPct + extra;
  return `-${prep}% launch and expedition prep time plus +${ready}% inter-world readiness`;
}

/**
 * Pure zero-mutation Wave 69 Multi-Era 5-Tier Architectural Evolution &
 * 5 Megastructure Wings view model. Reads `livingExpansion.multiEraArch`
 * across compact wire, rich wire, hydrated, idle `{ v: 1 }`, and absent states.
 */
export function buildMultiEraArchitectureViewModel(
  state: GameState
): MultiEraArchitectureViewModel {
  const decoded = wave69DecodeMultiEraArchFromState(state);
  const arch = decoded.arch;
  const safeDay = Math.max(1, wave69SafeInt(state?.day, 1));
  const stateBiome = wave69ResolveStateBiome(state);

  const effectiveDay = decoded.hasExplicitMultiEraArch
    ? Math.max(arch.day, safeDay)
    : safeDay;
  const effectiveBiome: MultiEraBiome = !decoded.hasExplicitMultiEraArch
    ? stateBiome
    : arch.biome !== 'temperate'
      ? arch.biome
      : stateBiome;
  const effectiveResources = wave69ResolveLiveResources(state, arch.resources);
  const effectiveUnlockedTech = wave69CollectUnlockedTech(state, arch.unlockedTech);
  const techSet = new Set<string>(effectiveUnlockedTech);
  const effectiveBossChips = wave69ResolveBossChips(state, arch.bossChips);

  const currentTier = arch.currentMaterialTier;
  const currentSpec = MULTI_ERA_MATERIAL_TIERS[currentTier];
  const currentIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(currentTier);
  const nextTier: MultiEraMaterialTierId | null =
    currentIdx >= 0 && currentIdx + 1 < MULTI_ERA_MATERIAL_TIER_ORDER.length
      ? MULTI_ERA_MATERIAL_TIER_ORDER[currentIdx + 1]
      : null;

  const tileCount = Math.max(1, arch.upgradedTileCount);
  const totalRoomCount = Math.max(1, arch.totalRoomCount);
  const insulatedRoomCount = Math.min(totalRoomCount, Math.max(0, arch.insulatedRoomCount));
  const uninsulatedRoomCount = Math.max(0, totalRoomCount - insulatedRoomCount);

  const plan = evaluateMultiEraCityEvolutionPlan(arch, {
    day: effectiveDay,
    biome: effectiveBiome,
    unlockedTech: effectiveUnlockedTech,
    bossChips: effectiveBossChips,
    resources: effectiveResources,
    totalRoomCount,
    uninsulatedRoomCount,
    tileCountToUpgrade: tileCount,
  });

  const tiers: MultiEraMaterialTierView[] = MULTI_ERA_MATERIAL_TIER_ORDER.map((tierId) => {
    const spec = MULTI_ERA_MATERIAL_TIERS[tierId];
    const missingPrereqs = wave69MissingTierPrerequisites(tierId, techSet, effectiveBossChips);
    const prerequisiteBadges = spec.requiredTechLabels.map((lbl) =>
      wave69SanitizeText(lbl, lbl)
    );
    return {
      id: tierId,
      rank: spec.tierRank,
      label: spec.label,
      eraLabel: spec.eraLabel,
      wallHp: spec.wallHp,
      wallHpLabel: `${formatCommaInt(spec.wallHp)} HP`,
      coverPct: spec.coverPct,
      beautyBonus: spec.beautyBonus,
      fireproof: spec.fireproof,
      breachResistant: spec.breachResistant,
      selfRepairHpPerSec: spec.selfRepairHpPerSec,
      selfRepairLabel:
        spec.selfRepairHpPerSec > 0
          ? `+${spec.selfRepairHpPerSec} HP/s Self-Repair`
          : 'Manual Repair',
      thermalInsulationBonusPct: spec.thermalInsulationBonusPct,
      thermalBonusLabel:
        spec.thermalInsulationBonusPct > 0
          ? `+${spec.thermalInsulationBonusPct}% Thermal Insulation`
          : null,
      roomImpressivenessBonusPct: spec.roomImpressivenessBonusPct,
      prerequisiteBadges,
      missingPrerequisites: missingPrereqs,
      reached: spec.tierRank <= currentSpec.tierRank,
      isCurrent: tierId === currentTier,
      isNextSequential: tierId === nextTier,
    };
  });

  let nextTierUpgrade: MultiEraTierUpgradeActionView | null = null;
  if (nextTier) {
    const nextSpec = MULTI_ERA_MATERIAL_TIERS[nextTier];
    const costEval = evaluateArchitecturalUpgradeCost(currentTier, nextTier, tileCount);
    const cost = costEval.totalCost;
    const shortfall = wave69ComputeShortfall(effectiveResources, cost);
    const affordable = wave69CanAfford(effectiveResources, cost);
    const missingPrerequisites = wave69MissingTierPrerequisites(
      nextTier,
      techSet,
      effectiveBossChips
    );
    const shortfallLabel = affordable ? null : `Short by ${wave69FormatCost(shortfall)}`;
    const canUpgrade = missingPrerequisites.length === 0 && affordable;
    const disabledReason =
      missingPrerequisites.length > 0
        ? `Locked — requires ${missingPrerequisites.join(' & ')}.`
        : !affordable
          ? `Short by ${wave69FormatCost(shortfall)}.`
          : null;

    nextTierUpgrade = {
      targetTier: nextTier,
      targetTierLabel: nextSpec.label,
      tileCount,
      wallHpFrom: currentSpec.wallHp,
      wallHpTo: nextSpec.wallHp,
      cost,
      costLabel: wave69FormatCost(cost),
      shortfall,
      shortfallLabel,
      missingPrerequisites,
      canUpgrade,
      disabledReason,
      buttonLabel: `Upgrade to ${nextSpec.label}`,
    };
  }

  let operationalWingTypesCount = 0;
  let totalOperationalWings = 0;
  let underConstructionWingsCount = 0;

  const wings: MultiEraWingView[] = CIVILIZATION_WING_IDS.map((wingId) => {
    const spec = CIVILIZATION_WING_CATALOG[wingId];
    const prog = arch.wings[wingId];
    const completedCount = Math.min(
      MAX_COPIES_PER_CIVILIZATION_WING,
      Math.max(0, prog.completedCount)
    );
    const stepsRequired = Math.max(1, prog.stepsRequired || spec.constructionSteps);
    const stepsCompleted = Math.min(stepsRequired, Math.max(0, prog.stepsCompleted));
    const status: CivilizationWingStatus = prog.status;
    if (completedCount > 0) operationalWingTypesCount += 1;
    totalOperationalWings += completedCount;
    if (status === 'under_construction') underConstructionWingsCount += 1;

    const progressPct =
      status === 'under_construction'
        ? Math.min(99, Math.max(0, Math.round((stepsCompleted / stepsRequired) * 100)))
        : completedCount > 0
          ? 100
          : 0;
    const stepsText = Number.isInteger(stepsCompleted)
      ? `${stepsCompleted}/${stepsRequired}`
      : `${stepsCompleted.toFixed(1)}/${stepsRequired}`;
    const statusLabel =
      status === 'under_construction'
        ? `Under Construction ${stepsText} steps`
        : completedCount > 0
          ? `Operational ${completedCount}/${MAX_COPIES_PER_CIVILIZATION_WING}`
          : 'Not Started';

    const missingPrerequisites = wave69MissingWingPrerequisites(wingId, currentTier, techSet);
    const cost = { ...spec.cost };
    const shortfall = wave69ComputeShortfall(effectiveResources, cost);
    const affordable = wave69CanAfford(effectiveResources, cost);

    let disabledReason: string | null = null;
    if (status === 'under_construction') {
      disabledReason = `Under construction (${stepsText} steps complete).`;
    } else if (completedCount >= MAX_COPIES_PER_CIVILIZATION_WING) {
      disabledReason = `Maximum ${MAX_COPIES_PER_CIVILIZATION_WING}/${MAX_COPIES_PER_CIVILIZATION_WING} operational wings reached.`;
    } else if (missingPrerequisites.length > 0) {
      disabledReason = `Locked — requires ${missingPrerequisites.join(', ')}.`;
    } else if (!affordable) {
      disabledReason = `Short by ${wave69FormatCost(shortfall)}.`;
    }

    const minTierSpec = MULTI_ERA_MATERIAL_TIERS[spec.minMaterialTier];
    const prerequisiteBadges = [
      minTierSpec.label,
      ...spec.requiredTechLabels.map((lbl) => wave69SanitizeText(lbl, lbl)),
    ];

    return {
      wingId,
      label: spec.label,
      shortLabel: spec.shortLabel,
      categoryLabel: spec.categoryLabel,
      dimensionsLabel: `${spec.width}×${spec.height}`,
      status,
      statusLabel,
      stepsCompleted,
      stepsRequired,
      progressPct,
      completedCount,
      maxCopies: MAX_COPIES_PER_CIVILIZATION_WING,
      powerDrawW: spec.powerDrawW,
      powerLabel: `${formatCommaInt(spec.powerDrawW)}W`,
      bonusSummary: wave69SanitizeText(spec.bonusSummary, spec.bonusSummary),
      activeBonusSummary: wave69WingActiveBonusSummary(wingId, completedCount),
      minMaterialTier: spec.minMaterialTier,
      minMaterialTierLabel: minTierSpec.label,
      prerequisiteBadges,
      missingPrerequisites,
      cost,
      costLabel: wave69FormatCost(cost),
      shortfall,
      canCommission: disabledReason === null,
      disabledReason,
      buttonLabel: 'Commission Wing',
    };
  });

  const biomeProfile = MULTI_ERA_BIOME_PROFILES[effectiveBiome];
  const thermalRiskActive =
    biomeProfile.requiresThermalInsulation && uninsulatedRoomCount > 0;
  const insulationCost =
    uninsulatedRoomCount > 0
      ? wave69ScaleResources(biomeProfile.perRoomInsulationCost, uninsulatedRoomCount)
      : wave69ZeroResources();
  const insulationShortfall = wave69ComputeShortfall(effectiveResources, insulationCost);
  const insulationAffordable = wave69CanAfford(effectiveResources, insulationCost);
  const canInsulate = uninsulatedRoomCount > 0 && insulationAffordable;
  const insulateDisabledReason =
    uninsulatedRoomCount <= 0
      ? `All ${totalRoomCount} rooms are thermally insulated.`
      : !insulationAffordable
        ? `Short by ${wave69FormatCost(insulationShortfall)}.`
        : null;

  const biomeThermal: MultiEraBiomeThermalView = {
    biome: effectiveBiome,
    biomeLabel: biomeProfile.label,
    requiresThermalInsulation: biomeProfile.requiresThermalInsulation,
    insulatedRoomCount,
    totalRoomCount,
    uninsulatedRoomCount,
    coverageLabel: `Insulated ${insulatedRoomCount}/${totalRoomCount} Rooms`,
    thermalRiskActive,
    thermalBadge: thermalRiskActive ? 'Needs Insulation' : 'Insulated',
    thermalAlert: plan.thermalAlert ? wave69SanitizeText(plan.thermalAlert) : null,
    insulationCost,
    insulationCostLabel: wave69FormatCost(insulationCost),
    insulationShortfall,
    canInsulate,
    insulateDisabledReason,
    insulateButtonLabel: 'Insulate Rooms',
  };

  const recommendedActionLabel = wave69SanitizeText(
    plan.actionLabel,
    'Advance Colony Architecture'
  );
  const recommendedMilestone = wave69SanitizeText(
    plan.nextMilestoneLabel,
    'Continue architectural evolution.'
  );
  const recommendedRationale = wave69SanitizeText(plan.rationale, '');
  const stallReason = plan.stallReason ? wave69SanitizeText(plan.stallReason) : null;

  const wallHpLabel = `${formatCommaInt(currentSpec.wallHp)} HP`;
  const selfRepairLabel =
    currentSpec.selfRepairHpPerSec > 0
      ? `+${currentSpec.selfRepairHpPerSec} HP/s Self-Repair`
      : 'Manual Repair';

  const summaryLine =
    `Tier ${currentSpec.tierRank}/5 · ${currentSpec.label} (${wallHpLabel}) · ` +
    `${operationalWingTypesCount}/5 Megastructure Wings · ${biomeThermal.coverageLabel}`;

  return {
    persistedFormat: decoded.persistedFormat,
    hasExplicitMultiEraArch: decoded.hasExplicitMultiEraArch,
    day: effectiveDay,
    currentTier,
    currentTierRank: currentSpec.tierRank,
    currentTierLabel: currentSpec.label,
    currentEraLabel: currentSpec.eraLabel,
    wallHp: currentSpec.wallHp,
    wallHpLabel,
    coverPct: currentSpec.coverPct,
    selfRepairHpPerSec: currentSpec.selfRepairHpPerSec,
    selfRepairLabel,
    thermalInsulationBonusPct: currentSpec.thermalInsulationBonusPct,
    roomImpressivenessBonusPct: currentSpec.roomImpressivenessBonusPct,
    beautyBonus: currentSpec.beautyBonus,
    upgradedTileCount: tileCount,
    tiers,
    nextTierUpgrade,
    wings,
    operationalWingTypesCount,
    totalOperationalWings,
    underConstructionWingsCount,
    biomeThermal,
    recommendedActionLabel,
    recommendedMilestone,
    recommendedRationale,
    stallDetected: plan.stallDetected,
    stallReason,
    plan,
    summaryLine,
  };
}

function tierBadgeClass(tier: ToolQualityTier): string {
  if (tier >= 3) return 'bg-[#E8AD55]/25 text-[#FFD584] border-[#E8AD55]/60';
  if (tier === 2) return 'bg-[#71BD88]/20 text-[#9BE3B2] border-[#71BD88]/50';
  return 'bg-[#26353A]/85 text-[#BFD0D1] border-white/15';
}

export function EraProgressionHeader({
  state,
  onOpenRoadmap,
  onOpenProsthetics,
}: {
  state: GameState;
  onOpenRoadmap: () => void;
  onOpenProsthetics?: () => void;
}) {
  const vm = buildCivilizationEraViewModel(state);
  const nextMilestone = vm.milestones.find((m) => !m.completed);

  return (
    <div
      data-testid="civilization-era-header"
      className="rounded-2xl bg-gradient-to-br from-[#1C2A30] via-[#172328] to-[#131C20] border border-[#E8AD55]/30 p-3 space-y-2.5 text-xs text-[#C7D7D8]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8AD55]/20 border border-[#E8AD55]/55 text-[#FFD584] text-[10px] font-extrabold uppercase tracking-wider">
              <Compass size={12} aria-hidden="true" />
              Era {vm.eraRank}/5 · {vm.eraLabel}
            </span>
            <span className="text-[11px] rf-nums text-[#9EC6C9] font-semibold">
              {vm.completedMilestones}/{vm.totalMilestones} Districts
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[#DCE6E6] leading-snug">
            {vm.nextEraLabel
              ? `Next Era: ${vm.nextEraLabel}${nextMilestone ? ` · Target ${nextMilestone.label}` : ''}`
              : 'Sovereign City achieved · All frontier eras unlocked.'}
          </p>
        </div>
        <button
          type="button"
          data-testid="open-era-roadmap-btn"
          onClick={onOpenRoadmap}
          className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold shrink-0 inline-flex items-center gap-1.5"
        >
          <Sparkles size={14} aria-hidden="true" />
          <span>Era Roadmap</span>
        </button>
      </div>

      <div className="h-1.5 rounded-full bg-black/40 overflow-hidden" aria-label={`Era progression ${vm.eraProgressPct}%`}>
        <div
          className="h-full bg-gradient-to-r from-[#D49543] to-[#71BD88] transition-all"
          style={{ width: `${vm.eraProgressPct}%` }}
        />
      </div>

      <div className="flex flex-wrap gap-1.5 items-center" data-testid="cdda-tool-tiers">
        {vm.toolQualities.map((tq) => (
          <span
            key={tq.quality}
            title={`${tq.label} Tier ${tq.tier}: ${tq.source}`}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold rf-nums ${tierBadgeClass(tq.tier)}`}
          >
            <span>{tq.label}</span>
            <span>T{tq.tier}</span>
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
        <div className="inline-flex items-center gap-1.5 text-[11px] rf-nums" data-testid="cold-cellar-badge">
          <Snowflake
            size={13}
            aria-hidden="true"
            className={vm.storageBonus.coldCellarActive ? 'text-[#7CD6F2]' : 'text-[#9AB3B5]'}
          />
          <span className="font-semibold text-[#F1EDE2]">Cellar:</span>
          <span className={vm.storageBonus.coldCellarActive ? 'text-[#8EE1FA] font-bold' : 'text-[#C7D7D8]'}>
            {vm.storageBonus.shelfLifeLabel} ({vm.storageBonus.roomTempC}°C)
          </span>
        </div>
        {onOpenProsthetics && (
          <button
            type="button"
            data-testid="open-prosthetics-shortcut"
            onClick={onOpenProsthetics}
            className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-[11px] font-bold inline-flex items-center gap-1.5"
          >
            <Cog size={13} aria-hidden="true" />
            <span>
              Prosthetics ({vm.totalProstheticStock}) · Manuals ({vm.manuals.length})
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

export function ProstheticsAndManualsPanel({
  state,
  onChange,
}: {
  state: GameState;
  onChange: () => void;
}) {
  const [notice, setNotice] = useState('');
  const vm = buildCivilizationEraViewModel(state);

  return (
    <div className="space-y-3 text-xs text-[#C7D7D8]" data-testid="prosthetics-manuals-panel">
      {/* Section A: Locally Forgeable Prosthetics */}
      <div className="rounded-2xl bg-[#182429] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <Cog size={16} aria-hidden="true" className="text-[#E8AD55] shrink-0" />
            <h3 className="rim-display text-sm uppercase font-bold text-[#E8AD55]">
              Forgeable Prosthetics
            </h3>
          </div>
          <span className="rf-nums text-[11px] text-[#F1EDE2] font-semibold whitespace-nowrap shrink-0">
            {vm.totalProstheticStock} in clinic stock
          </span>
        </div>
        <p className="leading-relaxed text-[#B2C4C6]">
          Craft mechanical replacements at an operational Forge using real Steel and Wood. Surgeons install stocked prosthetics at the Infirmary.
        </p>

        <div className="grid grid-cols-1 gap-2">
          {vm.prosthetics.map((row) => (
            <div
              key={row.kind}
              data-testid={`prosthetic-card-${row.kind}`}
              className="rounded-xl bg-[#11191C]/90 border border-white/10 p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <strong className="text-[#F1EDE2] text-xs">{row.shortName}</strong>
                    <span className="px-1.5 py-0.5 rounded bg-[#26353A] text-[#A8C8CB] text-[10px] font-semibold whitespace-nowrap shrink-0">
                      {row.slotsLabel}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#71BD88]/15 text-[#9BE3B2] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0">
                      {row.restoredEfficiencyPct}% eff.
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#9FB5B7]">
                    {row.label} · Skill {row.minCraftingSkill}+
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-[#FFD584] font-bold rf-nums whitespace-nowrap shrink-0">
                  Stock: {row.stockCount}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] rf-nums text-[#F4CA86]">
                  {row.steelCost} steel{row.woodCost > 0 ? ` · ${row.woodCost} wood` : ''}
                  {row.crafterName ? ` · Smith: ${row.crafterName} (Lv ${row.crafterSkill})` : ''}
                </div>
                <button
                  type="button"
                  data-testid={`forge-prosthetic-${row.kind}`}
                  disabled={!row.canForge}
                  onClick={() => {
                    const res = triggerForgeProsthetic(state, row.kind, row.crafterId ?? undefined);
                    if (res.ok) {
                      onChange();
                      setNotice(
                        `Forged ${row.shortName} (${res.costPaid?.steel ?? row.steelCost} steel, ${res.costPaid?.wood ?? row.woodCost} wood). Stock: ${res.stockCount}.`
                      );
                    } else {
                      setNotice(res.reason ?? `Cannot forge ${row.shortName}.`);
                    }
                  }}
                  className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45 disabled:text-slate-400 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <Hammer size={13} aria-hidden="true" />
                  <span>Forge {row.shortName}</span>
                </button>
              </div>
              {row.blockedReason && (
                <p className="text-[11px] text-[#FFCA80]">{row.blockedReason}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Section B: Physical Expert Manuals */}
      <div className="rounded-2xl bg-[#182429] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <BookOpen size={16} aria-hidden="true" className="text-[#8EE1FA] shrink-0" />
            <h3 className="rim-display text-sm uppercase font-bold text-[#8EE1FA]">
              Physical Expert Manuals
            </h3>
          </div>
          <span className="rf-nums text-[11px] text-[#F1EDE2] font-semibold whitespace-nowrap shrink-0">
            {vm.manuals.length} preserved
          </span>
        </div>
        <p className="leading-relaxed text-[#B2C4C6]">
          Specialists (Skill {EXPERT_MANUAL_MIN_SKILL}+) bind physical reference manuals that survive their death or retirement, granting <strong className="text-[#9BE3B2]">+35% learning</strong> and <strong className="text-[#FFD584]">+1 quality floor</strong> on Masterwork volumes.
        </p>

        {vm.lostMasteries.length > 0 && (
          <div className="rounded-xl bg-[#472020]/70 border border-[#F07167]/45 p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 text-[#FFB4AD] font-bold text-[11px]">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>Lost Craft Mastery</span>
            </div>
            {vm.lostMasteries.map((lm) => (
              <p key={lm.skill} className="text-[11px] text-[#FAD1CD]">
                {lm.skillLabel}: -{lm.penaltyPct}% output until a new specialist documents a manual.
              </p>
            ))}
          </div>
        )}

        {vm.manuals.length === 0 ? (
          <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 text-[11px] text-[#9EB2B4]">
            No physical expert manuals bound yet. Raise a colonist to Skill {EXPERT_MANUAL_MIN_SKILL}+ to preserve their craft lineage.
          </div>
        ) : (
          <ul className="space-y-2" data-testid="expert-manuals-list">
            {vm.manuals.map((m) => (
              <li
                key={m.id}
                data-testid={`expert-manual-${m.id}`}
                className="rounded-xl bg-[#11191C]/90 border border-white/10 p-2.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <strong className="text-[#F1EDE2]">{m.title}</strong>
                      <span className="px-1.5 py-0.5 rounded bg-[#233740] text-[#8EE1FA] text-[10px] font-bold uppercase">
                        {m.skillLabel}
                      </span>
                      {m.quality === 'masterwork' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#FFD584] text-[10px] font-bold uppercase">
                          Masterwork
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#A9BCBE] mt-0.5">
                      Author: <strong className="text-[#E6EBEB]">{m.authorName}</strong> (Lv {m.authorSkillLevel})
                      {' · '}
                      {m.authorStatus === 'active'
                        ? 'Active'
                        : m.authorStatus === 'deceased'
                          ? 'Deceased · Legacy Preserved'
                          : 'Retired · Legacy Preserved'}
                    </div>
                  </div>
                  <span className="text-[10px] rf-nums px-2 py-0.5 rounded bg-black/35 text-[#C7D7D8]">
                    {m.durability}/{m.maxDurability} cond · {m.studyCount} studies
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#71BD88]/15 border border-[#71BD88]/40 text-[#9BE3B2] text-[11px] font-bold">
                  <Sparkles size={11} aria-hidden="true" />
                  <span>{m.bonusSummary}</span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {vm.authorCandidate && (
          <div className="rounded-xl bg-[#11191C]/90 border border-[#8EE1FA]/25 p-2.5 flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#F1EDE2]">
                Bind {vm.authorCandidate.skillLabel} Manual
              </div>
              <div className="text-[11px] text-[#A9BCBE] rf-nums">
                {vm.authorCandidate.pawnName} (Lv {vm.authorCandidate.skillLevel}) · Costs {vm.authorCandidate.woodCost} wood
              </div>
            </div>
            <button
              type="button"
              data-testid="author-expert-manual-btn"
              disabled={!vm.authorCandidate.canWrite}
              onClick={() => {
                if (!vm.authorCandidate) return;
                const res = triggerAuthorExpertManual(
                  state,
                  vm.authorCandidate.pawnId,
                  vm.authorCandidate.skill
                );
                if (res.ok) {
                  onChange();
                  setNotice(`Bound "${res.manual?.title ?? 'Expert Manual'}" (+35% learning bonus active).`);
                } else {
                  setNotice(res.reason);
                }
              }}
              className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold disabled:opacity-45 disabled:text-slate-400 shrink-0"
            >
              Write Manual
            </button>
          </div>
        )}
      </div>

      {notice && (
        <p role="status" className="text-[#97d9b8] font-medium px-1">
          {notice}
        </p>
      )}
    </div>
  );
}

export function EraForgeRoadmapModal({
  state,
  open,
  onClose,
  onChange,
  initialTab = 'era',
  onSelectExoplanetFocus,
  onOpenOffworldAtlas,
  onUpgradeMaterialTier,
  onCommissionWing,
  onInsulateBiomeRooms,
}: {
  state: GameState;
  open: boolean;
  onClose: () => void;
  onChange: () => void;
  initialTab?: 'era' | 'prosthetics' | 'chains';
  onSelectExoplanetFocus?: (exoplanetId: ExoplanetId | null) => void;
  onOpenOffworldAtlas?: () => void;
  onUpgradeMaterialTier?: (tier: MultiEraMaterialTierId) => void;
  onCommissionWing?: (wingId: CivilizationWingId) => void;
  onInsulateBiomeRooms?: () => void;
}) {
  const [tab, setTab] = useState<'era' | 'prosthetics' | 'chains'>(initialTab);
  const [showWorldBrief, setShowWorldBrief] = useState(false);
  if (!open) return null;

  const vm = buildCivilizationEraViewModel(state);
  const civMasterplan = buildWave49CivMasterplanViewModel(state);
  const exoHud = buildWave51ExoplanetHudViewModel(state);
  const multiEraArch = buildMultiEraArchitectureViewModel(state);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Civilization Era and Forge Roadmap"
      data-testid="era-forge-roadmap-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-[#141E22] border border-[#E8AD55]/40 shadow-2xl overflow-hidden text-xs text-[#C7D7D8]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#1B282E] border-b border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Compass size={17} aria-hidden="true" className="text-[#E8AD55]" />
              <h2 className="rim-display text-sm uppercase font-extrabold text-[#FFD584]">
                Civilization Era &amp; Forge Roadmap
              </h2>
            </div>
            <p className="text-[11px] text-[#A8BCBE] mt-0.5">
              Era {vm.eraRank}/5 · {vm.eraLabel} — {vm.eraTagline}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Era Roadmap"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-2 bg-[#11191C] border-b border-white/10">
          {(
            [
              { id: 'era', label: 'Era & Districts' },
              { id: 'prosthetics', label: `Prosthetics (${vm.totalProstheticStock})` },
              { id: 'chains', label: `Manuals (${vm.manuals.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold ${
                tab === t.id ? 'rim-btn-brass' : 'rim-btn-steel'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {tab === 'era' && (
            <>
              {/* Wave 51: Active Exoplanet Civilization & Interstellar Legacy HUD */}
              <section
                data-testid="wave51-exoplanet-hud-card"
                aria-label="Active Exoplanet Civilization and Planetary Modifiers"
                className={`rounded-xl p-3 space-y-2.5 min-w-0 overflow-hidden border ${
                  exoHud.isExoplanet
                    ? 'bg-gradient-to-br from-[#1C2638] via-[#15222C] to-[#111A21] border-[#E8AD55]/45'
                    : 'bg-gradient-to-br from-[#18252C] via-[#141F25] to-[#11191D] border-white/15'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span
                        data-testid="wave51-hud-world-badge"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                          exoHud.isExoplanet
                            ? 'bg-[#E8AD55]/20 border-[#E8AD55]/60 text-[#FFD584]'
                            : 'bg-[#26353A]/85 border-white/15 text-[#D2E2E4]'
                        }`}
                      >
                        <Orbit size={11} aria-hidden="true" className="shrink-0" />
                        <span>{exoHud.worldBadge}</span>
                      </span>
                      <strong className="text-xs text-[#F7F1E5] break-words min-w-0">
                        {exoHud.planetName}
                      </strong>
                      <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-[10px] font-bold text-[#9BE3B2] whitespace-nowrap shrink-0">
                        {exoHud.isExoplanet
                          ? `${exoHud.totalWorldsAscended} ${exoHud.totalWorldsAscended === 1 ? 'World' : 'Worlds'} Ascended`
                          : 'Frontier Homeworld'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#C8D8DA] leading-snug break-words">
                      <span className="font-semibold text-[#F1EDE2]">{exoHud.dynastyName}</span>
                      {' · '}
                      <span>{exoHud.vesselLabel}</span>
                      {exoHud.originColonyName ? ` · Departed ${exoHud.originColonyName}` : ''}
                    </p>
                    <p className="text-[10px] text-[#9EB5B8] leading-snug break-words">
                      {exoHud.tagline}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 shrink-0">
                    {onSelectExoplanetFocus && (
                      <button
                        type="button"
                        data-testid="wave51-select-exoplanet-focus-btn"
                        onClick={() => onSelectExoplanetFocus(exoHud.exoplanetId)}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <Orbit size={13} aria-hidden="true" />
                        <span>{exoHud.isExoplanet ? 'Focus Exoplanet' : 'Inspect Homeworld'}</span>
                      </button>
                    )}
                    {onOpenOffworldAtlas && (
                      <button
                        type="button"
                        data-testid="wave51-open-offworld-atlas-btn"
                        onClick={onOpenOffworldAtlas}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <Rocket size={13} aria-hidden="true" />
                        <span>Off-World Atlas</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="wave51-exoplanet-brief-toggle"
                      aria-expanded={showWorldBrief}
                      onClick={() => setShowWorldBrief((prev) => !prev)}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                    >
                      <Sparkles size={13} aria-hidden="true" />
                      <span>{showWorldBrief ? 'Hide Brief' : 'World Brief'}</span>
                    </button>
                  </div>
                </div>

                {/* Planetary Modifier Badges */}
                <div
                  data-testid="wave51-planetary-modifiers-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0"
                >
                  {exoHud.modifierBadges.map((mod) => (
                    <div
                      key={mod.id}
                      data-testid={`wave51-modifier-${mod.id.replace(/_/g, '-')}`}
                      className={`rounded-lg px-2.5 py-1.5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0 ${wave51ModifierToneClass(mod.tone)}`}
                    >
                      <span className="text-[11px] font-semibold break-words min-w-0">
                        {mod.label}
                      </span>
                      <span className="rf-nums text-[10px] font-extrabold whitespace-nowrap shrink-0">
                        {mod.valueLabel}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Carried Interstellar Heirlooms Strip */}
                <div
                  data-testid="wave51-carried-heirlooms-strip"
                  className="rounded-lg bg-[#101A1F]/90 border border-white/10 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                >
                  {exoHud.isExoplanet ? (
                    <>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFD584] whitespace-nowrap shrink-0">
                        Carried Heirlooms
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="px-2 py-0.5 rounded bg-[#1E2E36] border border-white/10 text-[10px] font-bold rf-nums text-[#E8F1F2] whitespace-nowrap shrink-0">
                          Founders {exoHud.foundersCarried}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#1E2E36] border border-white/10 text-[10px] font-bold rf-nums text-[#A5F3FC] whitespace-nowrap shrink-0">
                          Androids {exoHud.androidsCarried}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#1E2E36] border border-white/10 text-[10px] font-bold rf-nums text-[#FFD584] whitespace-nowrap shrink-0">
                          Books {exoHud.booksCarried}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#27203B] border border-[#A882F5]/40 text-[10px] font-bold rf-nums text-[#E6DAFF] whitespace-nowrap shrink-0">
                          Alien Tech {exoHud.blueprintsCarried}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-[#A8BCBE] leading-snug break-words min-w-0">
                      Founding homeworld colony. Construct a Modular Starship or Xeno-Drive Gravship to carry Founders, Androids, Books, and Alien Tech to a new exoplanet.
                    </p>
                  )}
                </div>

                {showWorldBrief && (
                  <div
                    data-testid="wave51-world-brief-details"
                    className="rounded-lg bg-[#0F181D]/95 border border-white/10 p-2.5 space-y-1 min-w-0"
                  >
                    {exoHud.modifierBadges.map((mod) => (
                      <p key={mod.id} className="text-[11px] text-[#B8CACC] leading-snug break-words">
                        <strong className="text-[#F1EDE2]">{mod.label}:</strong> {mod.detail}
                      </p>
                    ))}
                  </div>
                )}
              </section>

              {/* Wave 49: 7-Stage Civilization Mission, Master City Grid, Schoolhouse & Alien Facilities */}
              <section
                data-testid="wave49-civ-mission-city-panel"
                aria-label="Civilization Mission, Master City Grid, Schoolhouse and Alien Production"
                className="rounded-xl bg-gradient-to-br from-[#192830] via-[#152229] to-[#111B20] border border-[#71BD88]/35 p-3 space-y-3 min-w-0 overflow-hidden"
              >
                {/* 1. 7-Stage Civilization Mission Bar */}
                <div
                  data-testid="wave49-civ-mission-bar"
                  className="rounded-lg bg-[#101A1F]/90 border border-[#E8AD55]/30 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8AD55]/20 border border-[#E8AD55]/55 text-[#FFD584] text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap shrink-0">
                        <Rocket size={11} aria-hidden="true" />
                        <span>{civMasterplan.stageBadge}</span>
                      </span>
                      <strong className="text-xs text-[#F5EFE2] truncate">
                        {civMasterplan.stageTitle}
                      </strong>
                    </div>
                    <span className="rf-nums text-[11px] font-bold text-[#9BE3B2] whitespace-nowrap shrink-0">
                      {civMasterplan.overallProgressPct}% Overall · Stage {civMasterplan.stageProgressPct}%
                    </span>
                  </div>

                  {/* 7-Stage Progress Meter */}
                  <div
                    className="grid grid-cols-7 gap-1"
                    role="progressbar"
                    aria-label={`Civilization Mission ${civMasterplan.stageBadge} ${civMasterplan.overallProgressPct}%`}
                    aria-valuenow={civMasterplan.overallProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    {civMasterplan.stages.map((st) => {
                      const isCurrent = st.stage === civMasterplan.stage && !st.completed;
                      return (
                        <div
                          key={st.stage}
                          title={`Stage ${st.stage}/7: ${st.title} (${st.progressPct}%)`}
                          className={`h-2 rounded-full overflow-hidden border ${
                            st.completed
                              ? 'bg-[#71BD88] border-[#8EE3A8]/70'
                              : isCurrent
                                ? 'bg-[#E8AD55]/25 border-[#E8AD55]/75'
                                : 'bg-black/45 border-white/10'
                          }`}
                        >
                          {isCurrent && (
                            <div
                              className="h-full bg-[#E8AD55]"
                              style={{ width: `${Math.max(12, st.progressPct)}%` }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-md bg-[#18262D]/85 border border-white/10 px-2.5 py-1.5 space-y-0.5 min-w-0">
                    <div className="text-[11px] text-[#EEF4F4] leading-snug">
                      <span className="font-bold text-[#FFD584]">Next Objective: </span>
                      <span>{civMasterplan.nextObjective}</span>
                    </div>
                    {civMasterplan.activeBottleneck && (
                      <div className="text-[10px] text-[#B7C9CB] leading-snug">
                        Focus: {civMasterplan.activeBottleneck}
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Master City Grid & Indoor Children's Schoolhouse Card */}
                <div
                  data-testid="wave49-master-city-school-card"
                  className="rounded-lg bg-[#101A1F]/90 border border-[#65B5CE]/30 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Building2 size={14} aria-hidden="true" className="text-[#8EE1FA] shrink-0" />
                      <span className="font-bold uppercase tracking-wide text-[#8EE1FA] text-[11px] truncate">
                        Master City Grid &amp; Schoolhouse
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <span
                        data-testid="wave49-grid-score-badge"
                        className="px-2 py-0.5 rounded-md bg-[#65B5CE]/20 border border-[#65B5CE]/45 text-[#B4EEFF] text-[10px] font-extrabold rf-nums whitespace-nowrap shrink-0"
                      >
                        Grid Score {civMasterplan.layoutScore}/100
                      </span>
                      <span
                        data-testid="wave49-avenue-pct-badge"
                        className="px-2 py-0.5 rounded-md bg-[#71BD88]/15 border border-[#71BD88]/40 text-[#A7ECC0] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0"
                      >
                        2-Tile Avenues {civMasterplan.avenueCompletionPct}%
                      </span>
                    </div>
                  </div>

                  {/* Specialized Rooms Grid */}
                  <div
                    data-testid="wave49-specialized-rooms-grid"
                    className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 min-w-0"
                  >
                    {civMasterplan.specializedRooms.map((room) => (
                      <div
                        key={room.id}
                        data-testid={`wave49-room-${room.id}`}
                        className={`rounded-md px-2 py-1.5 border flex items-center justify-between gap-1.5 min-w-0 ${
                          room.active
                            ? 'bg-[#71BD88]/12 border-[#71BD88]/40 text-[#E6F8EC]'
                            : 'bg-[#152026]/85 border-white/10 text-[#9BB0B2]'
                        }`}
                      >
                        <span className="text-[11px] font-semibold truncate">{room.label}</span>
                        <span className="rf-nums text-[10px] font-extrabold whitespace-nowrap shrink-0">
                          {room.count}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Indoor Children's Schoolhouse & Playroom Status */}
                  <div
                    data-testid="wave49-schoolhouse-status"
                    className={`rounded-md px-2.5 py-2 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0 ${
                      civMasterplan.schoolhouseActive
                        ? 'bg-[#163128]/90 border-[#71BD88]/50 text-[#D9F9E6]'
                        : 'bg-[#18232A]/90 border-white/10 text-[#C3D3D5]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GraduationCap
                        size={14}
                        aria-hidden="true"
                        className={
                          civMasterplan.schoolhouseActive
                            ? 'text-[#86E5AA] shrink-0'
                            : 'text-[#9CB3B5] shrink-0'
                        }
                      />
                      <span className="text-[11px] font-bold truncate">
                        Indoor Children&apos;s Schoolhouse &amp; Playroom
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 ${
                        civMasterplan.schoolhouseActive
                          ? 'bg-[#71BD88]/25 border-[#71BD88]/60 text-[#A7F3C4]'
                          : 'bg-black/35 border-white/15 text-[#B8C9CB]'
                      }`}
                    >
                      {civMasterplan.schoolhouseStatusLabel}
                    </span>
                  </div>

                  {civMasterplan.nextPlannedRoomName && (
                    <p className="text-[10px] text-[#9FB5B7] leading-snug">
                      Next Masterplan Room: <strong className="text-[#E1ECEC]">{civMasterplan.nextPlannedRoomName}</strong>
                    </p>
                  )}
                </div>

                {/* 3. Physical Alien Production & Zero-Point Power Readiness Strip */}
                <div
                  data-testid="wave49-alien-production-strip"
                  className="rounded-lg bg-[#101A1F]/90 border border-[#A882F5]/30 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Cpu size={14} aria-hidden="true" className="text-[#C7B0FF] shrink-0" />
                      <span className="font-bold uppercase tracking-wide text-[#C7B0FF] text-[11px] truncate">
                        Physical Alien Production &amp; Power
                      </span>
                    </div>
                    <span
                      data-testid="wave49-zero-point-power-badge"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold rf-nums whitespace-nowrap shrink-0 ${
                        civMasterplan.zeroPointPowerW > 0
                          ? 'bg-[#22D3EE]/20 border-[#22D3EE]/55 text-[#A5F3FC]'
                          : 'bg-black/35 border-white/15 text-[#B4C6C8]'
                      }`}
                    >
                      <Zap size={11} aria-hidden="true" className="shrink-0" />
                      <span>{civMasterplan.zeroPointPowerLabel}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
                    {civMasterplan.alienFacilities.map((fac) => {
                      const online = fac.operational > 0 && !(fac.id === 'zeroPointGen' && civMasterplan.solarFlare);
                      return (
                        <div
                          key={fac.id}
                          data-testid={`wave49-alien-facility-${fac.id}`}
                          className={`rounded-md px-2.5 py-1.5 border flex items-center justify-between gap-2 min-w-0 ${
                            online
                              ? 'bg-[#1D243A]/90 border-[#A882F5]/45 text-[#EFE9FF]'
                              : fac.built > 0
                                ? 'bg-[#2A2216]/90 border-[#E8AD55]/40 text-[#FBE1B2]'
                                : 'bg-[#152026]/85 border-white/10 text-[#9FB3B5]'
                          }`}
                        >
                          <span className="text-[11px] font-semibold truncate">{fac.label}</span>
                          <span className="rf-nums text-[10px] font-bold whitespace-nowrap shrink-0">
                            {fac.statusLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Wave 69: Multi-Era 5-Tier Architectural Evolution & 5 Megastructure Wings */}
              <section
                data-testid="wave69-multi-era-arch-panel"
                aria-label="Multi-Era Architecture and Megastructure Wings"
                className="rounded-xl bg-gradient-to-br from-[#162730] via-[#132028] to-[#0F191F] border border-[#38BDF8]/40 p-3 space-y-3 min-w-0 overflow-hidden"
              >
                {/* Header Summary */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <Building2 size={14} aria-hidden="true" className="text-[#7DD3FC] shrink-0" />
                      <h3 className="rim-display text-xs uppercase font-extrabold tracking-wide text-[#E0F2FE] break-words min-w-0">
                        Multi-Era Architecture &amp; Megastructure Wings
                      </h3>
                    </div>
                    <p className="text-[11px] text-[#B7CDD2] leading-snug break-words">
                      <strong className="text-[#F8FAFC]">{multiEraArch.currentTierLabel}</strong>
                      {' · '}
                      <span className="rf-nums">{multiEraArch.wallHpLabel}</span>
                      {' · '}
                      <span>{multiEraArch.selfRepairLabel}</span>
                      {multiEraArch.thermalInsulationBonusPct > 0
                        ? ` · +${multiEraArch.thermalInsulationBonusPct}% Thermal Insulation`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span
                      data-testid="wave69-current-tier-badge"
                      className="px-2 py-0.5 rounded-md bg-[#38BDF8]/20 border border-[#38BDF8]/55 text-[#BAE6FD] text-[10px] font-extrabold rf-nums whitespace-nowrap shrink-0"
                    >
                      Tier {multiEraArch.currentTierRank}/5 · {multiEraArch.wallHpLabel}
                    </span>
                    <span
                      data-testid="wave69-wings-summary-badge"
                      className="px-2 py-0.5 rounded-md bg-[#10B981]/20 border border-[#34D399]/50 text-[#A7F3D0] text-[10px] font-extrabold rf-nums whitespace-nowrap shrink-0"
                    >
                      {multiEraArch.operationalWingTypesCount}/5 Wings Operational
                    </span>
                  </div>
                </div>

                {/* 1. 5-Tier Material Evolution Ladder */}
                <div
                  data-testid="wave69-material-ladder"
                  className="rounded-lg bg-[#0F1A20]/90 border border-[#E8AD55]/30 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                    <span className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#FFD584] text-[11px] min-w-0">
                      <Shield size={13} aria-hidden="true" className="shrink-0" />
                      <span className="break-words">5-Tier Material Evolution Ladder</span>
                    </span>
                    <span className="text-[10px] rf-nums font-semibold text-[#9EC6C9] whitespace-nowrap shrink-0">
                      140 → 740 HP · {multiEraArch.upgradedTileCount} Wall Tiles
                    </span>
                  </div>

                  <ol className="space-y-1.5 min-w-0">
                    {multiEraArch.tiers.map((tier) => (
                      <li
                        key={tier.id}
                        data-testid={`wave69-tier-${tier.id.replace(/_/g, '-')}`}
                        className={`rounded-lg px-2.5 py-2 border space-y-1 min-w-0 ${
                          tier.isCurrent
                            ? tier.id === 'crystal_alloy'
                              ? 'bg-[#17283D]/95 border-[#38BDF8]/70 text-[#F0F9FF]'
                              : tier.id === 'bio_alloy'
                                ? 'bg-[#132C26]/95 border-[#34D399]/65 text-[#ECFDF5]'
                                : 'bg-[#2B2415]/95 border-[#E8AD55]/65 text-[#FFF7E6]'
                            : tier.reached
                              ? 'bg-[#152822]/85 border-[#71BD88]/40 text-[#D7F5E2]'
                              : 'bg-[#111A1F]/85 border-white/10 text-[#A7BCBF]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            {tier.reached ? (
                              <CheckCircle2
                                size={13}
                                aria-hidden="true"
                                className="text-[#86E5AA] shrink-0"
                              />
                            ) : (
                              <Circle
                                size={13}
                                aria-hidden="true"
                                className="text-white/30 shrink-0"
                              />
                            )}
                            <strong className="text-[11px] break-words min-w-0">
                              {tier.rank}. {tier.label}
                            </strong>
                            {tier.isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 border border-[#E8AD55]/55 text-[#FFD584] text-[10px] font-extrabold uppercase whitespace-nowrap shrink-0">
                                Active Tier
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/10 text-[10px] font-extrabold rf-nums text-[#F1EDE2] whitespace-nowrap">
                              {tier.wallHpLabel}
                            </span>
                            {tier.selfRepairHpPerSec > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#10B981]/20 border border-[#34D399]/50 text-[10px] font-bold rf-nums text-[#A7F3D0] whitespace-nowrap">
                                +{tier.selfRepairHpPerSec} HP/s
                              </span>
                            )}
                            {tier.thermalBonusLabel && (
                              <span className="px-1.5 py-0.5 rounded bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[10px] font-bold rf-nums text-[#BAE6FD] whitespace-nowrap">
                                {tier.thermalBonusLabel}
                              </span>
                            )}
                            {tier.roomImpressivenessBonusPct > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#A882F5]/20 border border-[#A882F5]/50 text-[10px] font-bold rf-nums text-[#E9D5FF] whitespace-nowrap">
                                +{tier.roomImpressivenessBonusPct}% Room Impressiveness
                              </span>
                            )}
                          </div>
                        </div>

                        {tier.prerequisiteBadges.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pl-5 min-w-0">
                            <span className="text-[10px] text-[#9BB0B3] shrink-0">Requires:</span>
                            {tier.prerequisiteBadges.map((req) => {
                              const missing = tier.missingPrerequisites.includes(req);
                              return (
                                <span
                                  key={req}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold break-words ${
                                    missing
                                      ? 'bg-[#351E19]/80 border-[#E56358]/50 text-[#FFC4BC]'
                                      : 'bg-[#172821]/80 border-[#71BD88]/45 text-[#B6F2C9]'
                                  }`}
                                >
                                  {req}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>

                  {multiEraArch.nextTierUpgrade ? (
                    <div className="rounded-lg bg-[#14222A]/95 border border-[#E8AD55]/40 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11px] font-bold text-[#F5EFE2] break-words">
                          Next Tier: {multiEraArch.nextTierUpgrade.targetTierLabel} (
                          {formatCommaInt(multiEraArch.nextTierUpgrade.wallHpFrom)} →{' '}
                          {formatCommaInt(multiEraArch.nextTierUpgrade.wallHpTo)} HP)
                        </div>
                        <div className="text-[11px] rf-nums text-[#F4CA86] break-words">
                          Cost ({multiEraArch.nextTierUpgrade.tileCount} tiles):{' '}
                          {multiEraArch.nextTierUpgrade.costLabel}
                        </div>
                        {multiEraArch.nextTierUpgrade.disabledReason && (
                          <p
                            data-testid="wave69-upgrade-tier-hint"
                            className="text-[11px] font-semibold text-[#FFD08A] break-words"
                          >
                            {multiEraArch.nextTierUpgrade.disabledReason}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid="wave69-upgrade-material-tier-btn"
                        disabled={!multiEraArch.nextTierUpgrade.canUpgrade}
                        title={
                          multiEraArch.nextTierUpgrade.disabledReason ??
                          `${multiEraArch.nextTierUpgrade.buttonLabel} (${multiEraArch.nextTierUpgrade.costLabel})`
                        }
                        onClick={() =>
                          onUpgradeMaterialTier?.(multiEraArch.nextTierUpgrade!.targetTier)
                        }
                        className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <ArrowUpCircle size={14} aria-hidden="true" className="shrink-0" />
                        <span>{multiEraArch.nextTierUpgrade.buttonLabel}</span>
                      </button>
                    </div>
                  ) : (
                    <div
                      data-testid="wave69-max-tier-banner"
                      className="rounded-lg bg-[#162C3C]/90 border border-[#38BDF8]/55 px-2.5 py-2 text-[11px] font-semibold text-[#BAE6FD] break-words"
                    >
                      Peak Photonic Crystal-Alloy Bastion achieved — 740 HP walls, +4 HP/s self-repair, and +12% thermal insulation active.
                    </div>
                  )}
                </div>

                {/* 2. 5 Specialized Megastructure Wings */}
                <div
                  data-testid="wave69-megastructure-wings-grid"
                  className="rounded-lg bg-[#0F1A20]/90 border border-[#A882F5]/35 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                    <span className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#DDD6FE] text-[11px] min-w-0">
                      <Sparkles size={13} aria-hidden="true" className="text-[#C4B5FD] shrink-0" />
                      <span className="break-words">5 Specialized Megastructure Wings</span>
                    </span>
                    <span className="text-[10px] rf-nums font-semibold text-[#C7D7D8] whitespace-nowrap shrink-0">
                      {multiEraArch.totalOperationalWings} Built ·{' '}
                      {multiEraArch.underConstructionWingsCount} Under Construction
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 min-w-0">
                    {multiEraArch.wings.map((wing) => (
                      <div
                        key={wing.wingId}
                        data-testid={`wave69-wing-${wing.wingId.replace(/_/g, '-')}`}
                        className={`rounded-lg p-2.5 border space-y-2 min-w-0 ${
                          wing.status === 'operational' || wing.completedCount > 0
                            ? 'bg-[#132924]/90 border-[#34D399]/50'
                            : wing.status === 'under_construction'
                              ? 'bg-[#262014]/90 border-[#E8AD55]/55'
                              : 'bg-[#141F26]/90 border-white/10'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 min-w-0">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              {wing.wingId === 'hospital_wing' ? (
                                <HeartPulse size={13} aria-hidden="true" className="text-[#9BE3B2] shrink-0" />
                              ) : wing.wingId === 'academy_university' ? (
                                <GraduationCap size={13} aria-hidden="true" className="text-[#FDE68A] shrink-0" />
                              ) : wing.wingId === 'orbital_spaceport' ? (
                                <Rocket size={13} aria-hidden="true" className="text-[#7DD3FC] shrink-0" />
                              ) : wing.wingId === 'biotech_gene_lab' ? (
                                <Cpu size={13} aria-hidden="true" className="text-[#6EE7B7] shrink-0" />
                              ) : (
                                <Home size={13} aria-hidden="true" className="text-[#FFD584] shrink-0" />
                              )}
                              <strong className="text-xs text-[#F5EFE2] break-words min-w-0">
                                {wing.label}
                              </strong>
                              <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/10 text-[10px] font-semibold text-[#B4C8CA] rf-nums whitespace-nowrap shrink-0">
                                {wing.dimensionsLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#9BE3B2] leading-snug break-words">
                              {wing.activeBonusSummary}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span
                              data-testid={`wave69-wing-status-${wing.wingId.replace(/_/g, '-')}`}
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold rf-nums whitespace-nowrap ${
                                wing.status === 'under_construction'
                                  ? 'bg-[#E8AD55]/20 border-[#E8AD55]/60 text-[#FFD584]'
                                  : wing.completedCount > 0
                                    ? 'bg-[#10B981]/20 border-[#34D399]/55 text-[#A7F3D0]'
                                    : 'bg-black/35 border-white/15 text-[#B4C6C8]'
                              }`}
                            >
                              {wing.statusLabel}
                            </span>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#13262E] border border-[#65B5CE]/45 text-[10px] font-bold rf-nums text-[#98DBEC] whitespace-nowrap">
                              <Zap size={10} aria-hidden="true" className="shrink-0" />
                              <span>{wing.powerLabel}</span>
                            </span>
                          </div>
                        </div>

                        {wing.status === 'under_construction' && (
                          <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#E8AD55] to-[#71BD88]"
                              style={{ width: `${Math.max(10, wing.progressPct)}%` }}
                            />
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-[11px] rf-nums text-[#F4CA86] break-words">
                              Cost: {wing.costLabel}
                            </div>
                            <div className="text-[10px] text-[#A2B7BA] break-words">
                              Requires: {wing.prerequisiteBadges.join(' · ')}
                            </div>
                            {wing.disabledReason && (
                              <p className="text-[10px] font-semibold text-[#FFD08A] break-words">
                                {wing.disabledReason}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            data-testid={`wave69-commission-wing-${wing.wingId.replace(/_/g, '-')}`}
                            disabled={!wing.canCommission}
                            title={
                              wing.disabledReason ??
                              `${wing.buttonLabel}: ${wing.label} (${wing.costLabel})`
                            }
                            onClick={() => onCommissionWing?.(wing.wingId)}
                            className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-steel border border-[#A882F5]/50 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <Hammer size={13} aria-hidden="true" className="shrink-0" />
                            <span>{wing.buttonLabel}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. Biome Thermal Resilience & Zero-Stall Blueprint Card */}
                <div
                  data-testid="wave69-biome-thermal-blueprint-card"
                  className="rounded-lg bg-[#0F1A20]/90 border border-[#65B5CE]/40 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {multiEraArch.biomeThermal.biome === 'desert' ? (
                        <Flame size={14} aria-hidden="true" className="text-[#F59E0B] shrink-0" />
                      ) : (
                        <Snowflake size={14} aria-hidden="true" className="text-[#7DD3FC] shrink-0" />
                      )}
                      <span className="font-bold uppercase tracking-wide text-[#BAE6FD] text-[11px] break-words">
                        Biome Thermal Resilience &amp; Blueprint
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/15 text-[10px] font-bold text-[#E2EEF0] whitespace-nowrap">
                        {multiEraArch.biomeThermal.biomeLabel}
                      </span>
                      <span
                        data-testid="wave69-thermal-coverage-badge"
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold rf-nums whitespace-nowrap ${
                          multiEraArch.biomeThermal.thermalRiskActive
                            ? 'bg-[#351E19] border-[#E56358]/65 text-[#FFB4AC]'
                            : 'bg-[#163128] border-[#71BD88]/55 text-[#A7F3C4]'
                        }`}
                      >
                        {multiEraArch.biomeThermal.coverageLabel}
                      </span>
                    </div>
                  </div>

                  {multiEraArch.biomeThermal.thermalAlert && (
                    <div
                      data-testid="wave69-biome-thermal-alert"
                      className="rounded-md bg-[#331D19]/90 border border-[#E56358]/60 px-2.5 py-2 flex items-start gap-1.5 text-[11px] font-semibold text-[#FFC7C0] leading-snug min-w-0"
                    >
                      <AlertTriangle
                        size={14}
                        aria-hidden="true"
                        className="text-[#F97316] shrink-0 mt-0.5"
                      />
                      <span className="break-words">{multiEraArch.biomeThermal.thermalAlert}</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-[#14222A]/90 border border-white/10 p-2 min-w-0">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-bold text-[#F1EDE2] break-words">
                        {multiEraArch.biomeThermal.thermalRiskActive
                          ? `Thermal Retrofit Needed (${multiEraArch.biomeThermal.uninsulatedRoomCount} Exposed ${multiEraArch.biomeThermal.uninsulatedRoomCount === 1 ? 'Room' : 'Rooms'})`
                          : multiEraArch.biomeThermal.uninsulatedRoomCount > 0
                            ? `Optional Weatherproofing (${multiEraArch.biomeThermal.uninsulatedRoomCount} ${multiEraArch.biomeThermal.uninsulatedRoomCount === 1 ? 'Room' : 'Rooms'})`
                            : 'All Colony Rooms Thermally Sealed'}
                      </div>
                      {multiEraArch.biomeThermal.uninsulatedRoomCount > 0 && (
                        <div className="text-[11px] rf-nums text-[#F4CA86] break-words">
                          Retrofit Cost: {multiEraArch.biomeThermal.insulationCostLabel}
                        </div>
                      )}
                      {multiEraArch.biomeThermal.insulateDisabledReason && (
                        <p className="text-[10px] font-semibold text-[#FFD08A] break-words">
                          {multiEraArch.biomeThermal.insulateDisabledReason}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="wave69-insulate-rooms-btn"
                      disabled={!multiEraArch.biomeThermal.canInsulate}
                      title={
                        multiEraArch.biomeThermal.insulateDisabledReason ??
                        `${multiEraArch.biomeThermal.insulateButtonLabel} (${multiEraArch.biomeThermal.insulationCostLabel})`
                      }
                      onClick={() => onInsulateBiomeRooms?.()}
                      className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Snowflake size={13} aria-hidden="true" className="shrink-0" />
                      <span>{multiEraArch.biomeThermal.insulateButtonLabel}</span>
                    </button>
                  </div>

                  {/* Recommended Zero-Stall Architectural Milestone */}
                  <div
                    data-testid="wave69-recommended-blueprint"
                    className="rounded-md bg-[#16252D]/85 border border-white/10 px-2.5 py-2 space-y-1 min-w-0"
                  >
                    <div className="text-[11px] text-[#EEF4F4] leading-snug break-words">
                      <span className="font-bold text-[#FFD584]">Recommended Blueprint: </span>
                      <span>{multiEraArch.recommendedActionLabel}</span>
                    </div>
                    <p className="text-[10px] text-[#B7C9CB] leading-snug break-words">
                      Next Milestone: {multiEraArch.recommendedMilestone}
                    </p>
                    {multiEraArch.stallDetected && multiEraArch.stallReason && (
                      <p className="text-[10px] font-semibold text-[#FFD08A] leading-snug break-words">
                        Zero-Stall Alert: {multiEraArch.stallReason}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* 5-Era Ladder */}
              <div className="rounded-xl bg-[#1A262B] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wide text-[#E8AD55] text-[11px]">
                    Civilization Evolution
                  </span>
                  <span className="rf-nums text-[#F1EDE2] font-bold">{vm.eraProgressPct}%</span>
                </div>
                <ol className="space-y-1.5">
                  {vm.phases.map((stage) => (
                    <li
                      key={stage.id}
                      className={`rounded-lg px-2.5 py-2 border flex items-center justify-between gap-2 ${
                        stage.current
                          ? 'bg-[#E8AD55]/15 border-[#E8AD55]/60 text-[#FFF2D6]'
                          : stage.reached
                            ? 'bg-[#71BD88]/10 border-[#71BD88]/35 text-[#CDEFD9]'
                            : 'bg-[#11191C]/80 border-white/10 text-[#97ABAE]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {stage.reached ? (
                          <CheckCircle2 size={14} aria-hidden="true" className="text-[#86D9A8] shrink-0" />
                        ) : (
                          <Circle size={14} aria-hidden="true" className="text-white/30 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-xs">
                            {stage.rank}. {stage.label}
                            {stage.current ? ' · Current Era' : ''}
                          </div>
                          <div className="text-[11px] opacity-85">{stage.tagline}</div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* 8 District Milestones Checklist */}
              <div className="rounded-xl bg-[#1A262B] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#E8AD55] text-[11px]">
                    <Shield size={13} aria-hidden="true" />
                    <span>District Milestone Checklist</span>
                  </div>
                  <span className="rf-nums font-bold text-[#F1EDE2]">
                    {vm.completedMilestones}/{vm.totalMilestones}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {vm.milestones.map((m) => (
                    <div
                      key={m.id}
                      data-testid={`era-milestone-${m.id}`}
                      className={`rounded-lg p-2 border space-y-0.5 ${
                        m.completed
                          ? 'bg-[#71BD88]/12 border-[#71BD88]/40'
                          : 'bg-[#11191C]/80 border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#F1EDE2]">
                          {m.completed ? (
                            <CheckCircle2 size={13} aria-hidden="true" className="text-[#86D9A8]" />
                          ) : (
                            <Circle size={13} aria-hidden="true" className="text-white/30" />
                          )}
                          <span>{m.label}</span>
                        </span>
                        <span className="text-[10px] text-[#9BB0B2] whitespace-nowrap shrink-0">{m.eraHint}</span>
                      </div>
                      <p className="text-[11px] text-[#B6C8CA] pl-5">{m.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* CDDA Tool Quality Tiers */}
              <div className="rounded-xl bg-[#1A262B] border border-white/10 p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#E8AD55] text-[11px]">
                  <Wrench size={13} aria-hidden="true" />
                  <span>CDDA Tool Quality Tiers (T1–T3)</span>
                </div>
                <div className="space-y-1.5">
                  {vm.toolQualities.map((tq) => (
                    <div
                      key={tq.quality}
                      className="rounded-lg bg-[#11191C]/85 border border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold rf-nums whitespace-nowrap shrink-0 ${tierBadgeClass(tq.tier)}`}>
                            {tq.label} T{tq.tier}
                          </span>
                          <span className="text-[11px] text-[#E6ECEC] truncate">{tq.source}</span>
                        </div>
                      </div>
                      <span className="rf-nums text-[11px] text-[#9BE3B2] whitespace-nowrap shrink-0">
                        {tq.speedBonusPct > 0 ? `+${tq.speedBonusPct}% speed · +${tq.qualityBonus} qual` : 'Baseline'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cold Cellar Shelf-Life Bonus */}
              <div className="rounded-xl bg-[#1A262B] border border-white/10 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#8EE1FA] text-[11px]">
                    <Snowflake size={13} aria-hidden="true" className="shrink-0" />
                    <span>Cold Cellar Shelf-Life Bonus</span>
                  </div>
                  <span className="rf-nums font-bold text-[#8EE1FA] whitespace-nowrap shrink-0">
                    {vm.storageBonus.shelfLifeLabel}
                  </span>
                </div>
                <p className="text-[11px] text-[#D7E2E3] rf-nums">
                  Best Storage: {vm.storageBonus.kindLabel} · {vm.storageBonus.roomTempC}°C (Ambient {vm.storageBonus.ambientTempC}°C) · {vm.storageBonus.shelfCount} shelves
                </p>
                <p className="text-[11px] text-[#A2B7B9]">{vm.storageBonus.recommendation}</p>
              </div>
            </>
          )}

          {tab === 'prosthetics' && <ProstheticsAndManualsPanel state={state} onChange={onChange} />}

          {tab === 'chains' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#1A262B] border border-white/10 p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#E8AD55] text-[11px]">
                  <Flame size={13} aria-hidden="true" />
                  <span>Live Colony Production Chains</span>
                </div>
                <div className="space-y-1.5">
                  {vm.productionChains.map((pc) => (
                    <div
                      key={pc.id}
                      className={`rounded-lg p-2.5 border space-y-0.5 ${
                        pc.ready
                          ? 'bg-[#71BD88]/10 border-[#71BD88]/35'
                          : 'bg-[#11191C]/85 border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[#F1EDE2]">{pc.title}</strong>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                            pc.ready ? 'bg-[#71BD88]/20 text-[#9BE3B2]' : 'bg-white/10 text-[#9EB2B4]'
                          }`}
                        >
                          {pc.ready ? 'Online' : 'Not Built'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#E8AD55]">{pc.chain}</div>
                      <div className="text-[11px] text-[#B7C9CB] rf-nums">{pc.detail}</div>
                    </div>
                  ))}
                </div>
              </div>

              <ProstheticsAndManualsPanel state={state} onChange={onChange} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
