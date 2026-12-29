import { useState } from 'react';
import {
  AlertTriangle,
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
  const stock = getAvailableProstheticStock(state);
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
}: {
  state: GameState;
  open: boolean;
  onClose: () => void;
  onChange: () => void;
  initialTab?: 'era' | 'prosthetics' | 'chains';
  onSelectExoplanetFocus?: (exoplanetId: ExoplanetId | null) => void;
  onOpenOffworldAtlas?: () => void;
}) {
  const [tab, setTab] = useState<'era' | 'prosthetics' | 'chains'>(initialTab);
  const [showWorldBrief, setShowWorldBrief] = useState(false);
  if (!open) return null;

  const vm = buildCivilizationEraViewModel(state);
  const civMasterplan = buildWave49CivMasterplanViewModel(state);
  const exoHud = buildWave51ExoplanetHudViewModel(state);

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
