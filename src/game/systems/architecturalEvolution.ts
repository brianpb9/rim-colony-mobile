/**
 * Wave 33 Core Engine Module:
 * Civilization Architectural Tier-Up (Wood -> Stone Estates -> Steel Citadels),
 * Grand Monumental Multi-Room Blueprints (7x5..9x7 — zero tiny boxes!),
 * Mechanized Agriculture (Auto-Irrigators & Agri-Harvesters), and
 * Biotech Helper Mechs (Agrihand / Lifter / Constructoid) with real multi-day
 * process time, authentic resource debits (zero freebies), 100% determinism
 * (zero non-deterministic RNG), and compact < 4 KB save serialization.
 */

export type ArchitectureTier = 1 | 2 | 3;

export type ArchitectureEpochId =
  | 'frontier_timber'
  | 'stone_masonry'
  | 'steel_citadel';

export type GrandBlueprintId =
  | 'grand_family_estate'
  | 'great_market_hall'
  | 'bionic_hospital_wing'
  | 'cathedral_temple_nave'
  | 'fortified_bastion';

export type MechanizedAgriUnit = 'auto_irrigator' | 'agri_harvester';

export type BiotechHelperMech = 'agrihand' | 'lifter' | 'constructoid';

export type ArchitecturalStructureKind =
  | 'wood_wall'
  | 'stone_wall'
  | 'steel_wall'
  | 'plasteel_wall'
  | 'wood_floor'
  | 'stone_floor'
  | 'sterile_floor'
  | 'door'
  | 'autodoor';

export type GrandBlueprintFloorKind =
  | 'wood_floor'
  | 'stone_floor'
  | 'sterile_floor';

export type GrandBlueprintStructureKind =
  | 'wood_wall'
  | 'stone_wall'
  | 'steel_wall'
  | 'plasteel_wall'
  | 'embrasure_wall'
  | 'door'
  | 'autodoor'
  | 'double_bed'
  | 'royal_bed'
  | 'bed'
  | 'dresser'
  | 'end_table'
  | 'hearth_lamp'
  | 'sculpture_plinth'
  | 'table'
  | 'trade_stall'
  | 'shelf'
  | 'lantern'
  | 'hospital_bed'
  | 'vitals_monitor'
  | 'medicine_shelf'
  | 'drug_lab'
  | 'lamp'
  | 'altar'
  | 'pew'
  | 'relic_pedestal'
  | 'sandbag'
  | 'turret_pad'
  | 'power_switch';

export interface MaterialCost {
  wood: number;
  stone: number;
  steel: number;
  component: number;
}

export interface EvolutionResourcePool {
  wood?: number;
  stone?: number;
  steel?: number;
  component?: number;
  chemfuel?: number;
  silver?: number;
  plasteel?: number;
}

export interface ArchitectureEpochSpec {
  tier: ArchitectureTier;
  id: ArchitectureEpochId;
  name: string;
  wallKind: ArchitecturalStructureKind;
  fortifiedWallKind: ArchitecturalStructureKind;
  floorKind: GrandBlueprintFloorKind;
  doorKind: 'door' | 'autodoor';
  requiredTech: readonly string[];
  recommendedMinDay: number;
  unlocks: readonly string[];
  summary: string;
}

export interface UpgradeableTile {
  x: number;
  y: number;
  kind: ArchitecturalStructureKind;
  role?: 'perimeter' | 'hall' | 'interior' | 'hospital' | 'entry';
  hpRatio?: number;
}

export interface WallUpgradeAction {
  x: number;
  y: number;
  from: ArchitecturalStructureKind;
  to: ArchitecturalStructureKind;
  tier: ArchitectureTier;
  cost: MaterialCost;
  workRequired: number;
  hpGain: number;
  powerDrawW: number;
  speedMultiplier: number;
  role: 'perimeter' | 'hall' | 'interior' | 'hospital' | 'entry';
}

export interface WallUpgradeBatchResult {
  targetTier: ArchitectureTier;
  epochId: ArchitectureEpochId;
  upgrades: WallUpgradeAction[];
  totalCost: MaterialCost;
  remainingResources: MaterialCost;
  eligibleCount: number;
  deferredByBatchCap: number;
  skippedInsufficientResources: number;
  shortfall: MaterialCost;
  totalWorkRequired: number;
  addedPowerDrawW: number;
  blockedReason: string | null;
}

export interface GrandBlueprintCell {
  dx: number;
  dy: number;
  floor?: GrandBlueprintFloorKind;
  structure?: GrandBlueprintStructureKind;
}

export interface GrandBlueprintSpec {
  id: GrandBlueprintId;
  name: string;
  shortName: string;
  minTier: ArchitectureTier;
  width: number;
  height: number;
  interiorArea: number;
  requiredTech: readonly string[];
  powerDrawW: number;
  beautyBonus: number;
  workDays: number;
  purpose: string;
  cells: readonly GrandBlueprintCell[];
  materialCost: MaterialCost;
}

export interface MechanizedAgriSpec {
  id: MechanizedAgriUnit;
  name: string;
  requiredTech: 'mechanized_farming';
  cost: MaterialCost;
  powerDrawW: number;
  chemfuelPerDay: number;
  assemblyDays: number;
  effectRadiusTiles: number;
  cropGrowthSpeedBonus: number;
  autoHarvestsPerDay: number;
  description: string;
}

export interface MechanizedAgriInstance {
  id: string;
  kind: MechanizedAgriUnit;
  x: number;
  y: number;
  assemblyDaysCompleted: number;
  assemblyDaysRequired: number;
  operational: boolean;
}

export interface BiotechMechSpec {
  kind: BiotechHelperMech;
  name: string;
  station: 'mech_gestator';
  requiredTech: readonly string[];
  gestationDays: number;
  cost: MaterialCost;
  gestatorPowerDrawW: number;
  activeRechargePowerW: number;
  cropsHarvestedPerDay: number;
  cropGrowthAssistBonus: number;
  haulTripsPerDay: number;
  constructionWorkPerDay: number;
  role: string;
}

export interface MechGestationJob {
  id: string;
  mechKind: BiotechHelperMech;
  station: 'mech_gestator';
  startedDay: number;
  daysElapsed: number;
  daysRequired: number;
  powerDrawW: number;
  pausedNoPower: boolean;
}

export interface ActiveHelperMech {
  id: string;
  kind: BiotechHelperMech;
  gestatedDay: number;
  chargePct: number;
  active: boolean;
}

export interface StartMechGestationInput {
  mechKind: BiotechHelperMech;
  existingMechs: readonly ActiveHelperMech[];
  activeJobs: readonly MechGestationJob[];
  resources: EvolutionResourcePool;
  unlockedTech: readonly string[];
  hasMechGestator: boolean;
  currentDay: number;
  nextSequenceId?: number;
}

export interface StartMechGestationResult {
  ok: boolean;
  job: MechGestationJob | null;
  debitedCost: MaterialCost;
  remainingResources: MaterialCost;
  shortfall: MaterialCost;
  reason:
    | null
    | 'missing_mech_gestator'
    | 'missing_tech'
    | 'mech_cap_reached'
    | 'insufficient_resources';
}

export interface StepMechGestationResult {
  remainingJobs: MechGestationJob[];
  completedMechs: ActiveHelperMech[];
  activePowerDrawW: number;
  pausedCount: number;
}

export interface StartMechanizedAgriBuildInput {
  unitKind: MechanizedAgriUnit;
  x: number;
  y: number;
  resources: EvolutionResourcePool;
  unlockedTech: readonly string[];
  currentDay: number;
  nextSequenceId?: number;
}

export interface StartMechanizedAgriBuildResult {
  ok: boolean;
  unit: MechanizedAgriInstance | null;
  debitedCost: MaterialCost;
  remainingResources: MaterialCost;
  shortfall: MaterialCost;
  reason: null | 'missing_tech' | 'insufficient_resources';
}

export interface StepMechanizedAgriResult {
  units: MechanizedAgriInstance[];
  newlyOperationalIds: string[];
  assemblingCount: number;
  operationalCount: number;
}

export interface MechanizedFarmingOutput {
  powered: boolean;
  unpoweredHalted: boolean;
  operationalIrrigators: number;
  operationalHarvesters: number;
  assemblingUnits: number;
  fueledHarvesters: number;
  unfueledHarvesters: number;
  activeAgrihands: number;
  activeLifters: number;
  activeConstructoids: number;
  irrigatedRadiusTiles: number;
  irrigatorGrowthBonus: number;
  agrihandGrowthBonus: number;
  cropGrowthSpeedMultiplier: number;
  harvesterCropsPerDay: number;
  mechCropsPerDay: number;
  totalAutoHarvestsPerDay: number;
  chemfuelConsumedPerDay: number;
  lifterHaulTripsPerDay: number;
  constructoidWorkPerDay: number;
  totalPowerDrawW: number;
}

export type ExpansionActionKind =
  | 'upgrade_walls_to_stone'
  | 'upgrade_floors_to_stone'
  | 'build_grand_blueprint'
  | 'upgrade_walls_to_steel'
  | 'upgrade_doors_to_autodoor'
  | 'deploy_mechanized_agri'
  | 'gestate_helper_mech'
  | 'research_milestone'
  | 'expand_power_grid'
  | 'citadel_monument_expansion';

export interface CivilizationSnapshot {
  day: number;
  population: number;
  marriedCouples: number;
  childrenCount?: number;
  unlockedTech: readonly string[];
  resources: EvolutionResourcePool;
  woodWallCount: number;
  stoneWallCount: number;
  steelWallCount: number;
  woodFloorCount: number;
  stoneFloorCount: number;
  doorCount?: number;
  autodoorCount?: number;
  builtBlueprints: Partial<Record<GrandBlueprintId, number>>;
  mechanizedAgriUnits?: Partial<Record<MechanizedAgriUnit, number>>;
  activeMechsCount?: number;
  activeGestationJobsCount?: number;
  activeMechsByKind?: Partial<Record<BiotechHelperMech, number>>;
  hasMechGestator?: boolean;
  powerSurplusW?: number;
  existingWalls?: readonly UpgradeableTile[];
}

export interface CivilizationExpansionPlan {
  action: ExpansionActionKind;
  currentTier: ArchitectureTier;
  targetTier: ArchitectureTier;
  epochId: ArchitectureEpochId;
  epochName: string;
  phaseLabel: string;
  priority: number;
  blueprintId?: GrandBlueprintId;
  blueprintTier?: ArchitectureTier;
  agriUnitId?: MechanizedAgriUnit;
  mechKind?: BiotechHelperMech;
  recommendedTech?: string;
  upgradeTileCount?: number;
  wallUpgradeBatch?: WallUpgradeBatchResult;
  cost: MaterialCost;
  powerNeededW: number;
  canExecuteNow: boolean;
  blockers: string[];
  rationale: string;
  estimatedDays: number;
  nextMilestoneHint: string;
}

export interface ArchitecturalEvolutionState {
  version: 1;
  currentTier: ArchitectureTier;
  epochId: ArchitectureEpochId;
  totalWallsUpgradedToStone: number;
  totalFloorsUpgradedToStone: number;
  totalWallsUpgradedToSteel: number;
  totalDoorsUpgradedToAutodoor: number;
  builtBlueprints: Partial<Record<GrandBlueprintId, number>>;
  agriUnits: MechanizedAgriInstance[];
  gestationJobs: MechGestationJob[];
  helperMechs: ActiveHelperMech[];
  lastPlannedDay: number;
  lastPlannedAction: ExpansionActionKind | null;
}

// ---------------------------------------------------------------------------
// Core Constants (Zero Freebies, Exact Spec Numbers)
// ---------------------------------------------------------------------------

export const AUTODOOR_SPEED_MULTIPLIER = 4;
export const AUTODOOR_POWER_DRAW_W = 50;
export const MAX_COLONY_HELPER_MECHS = 6;
export const MECH_GESTATOR_POWER_DRAW_W = 200;

export const UPGRADE_COSTS = {
  woodWallToStone: { wood: 0, stone: 6, steel: 0, component: 0 } as const,
  woodFloorToStone: { wood: 0, stone: 3, steel: 0, component: 0 } as const,
  wallToSteelCitadel: { wood: 0, stone: 0, steel: 10, component: 1 } as const,
  doorToAutodoor: { wood: 0, stone: 0, steel: 12, component: 1 } as const,
  floorToSterile: { wood: 0, stone: 0, steel: 4, component: 0 } as const,
  powerExpansionRig: { wood: 0, stone: 0, steel: 25, component: 1 } as const,
} as const;

export const ARCHITECTURE_EPOCHS: Record<ArchitectureTier, ArchitectureEpochSpec> = {
  1: {
    tier: 1,
    id: 'frontier_timber',
    name: 'Frontier Timber',
    wallKind: 'wood_wall',
    fortifiedWallKind: 'wood_wall',
    floorKind: 'wood_floor',
    doorKind: 'door',
    requiredTech: [],
    recommendedMinDay: 1,
    unlocks: ['wood_wall', 'wood_floor', 'door', 'starter_cabins'],
    summary: 'Early survival timber walls and plank floors for initial shelter.',
  },
  2: {
    tier: 2,
    id: 'stone_masonry',
    name: 'Stone Masonry Estates',
    wallKind: 'stone_wall',
    fortifiedWallKind: 'stone_wall',
    floorKind: 'stone_floor',
    doorKind: 'door',
    requiredTech: ['stonecutting'],
    recommendedMinDay: 6,
    unlocks: [
      'stone_wall',
      'stone_floor',
      'grand_family_estate',
      'double_bed',
      'royal_bed',
      'dresser',
      'end_table',
      'great_market_hall',
      'cathedral_temple_nave',
      'fortified_bastion',
    ],
    summary:
      'Fireproof cut-stone masonry (6 Stone/wall, 3 Stone/floor) and monumental 7x7–9x7 civic halls & family estates.',
  },
  3: {
    tier: 3,
    id: 'steel_citadel',
    name: 'Steel & Plasteel Citadel',
    wallKind: 'steel_wall',
    fortifiedWallKind: 'plasteel_wall',
    floorKind: 'sterile_floor',
    doorKind: 'autodoor',
    requiredTech: ['electricity', 'metallurgy'],
    recommendedMinDay: 24,
    unlocks: [
      'steel_wall',
      'plasteel_wall',
      'autodoor',
      'sterile_floor',
      'bionic_hospital_wing',
      'mechanized_greenhouse',
      'auto_irrigator',
      'agri_harvester',
      'mech_gestator',
    ],
    summary:
      'Fortified steel/plasteel citadel walls (10 Steel + 1 Component), 4x-speed 50W autodoors, bionic hospital wings, mechanized farms & biotech helper mechs.',
  },
};

const FLOOR_MATERIAL_COSTS: Record<GrandBlueprintFloorKind, MaterialCost> = {
  wood_floor: { wood: 3, stone: 0, steel: 0, component: 0 },
  stone_floor: { wood: 0, stone: 3, steel: 0, component: 0 },
  sterile_floor: { wood: 0, stone: 0, steel: 4, component: 0 },
};

const STRUCTURE_MATERIAL_COSTS: Record<GrandBlueprintStructureKind, MaterialCost> = {
  wood_wall: { wood: 5, stone: 0, steel: 0, component: 0 },
  stone_wall: { wood: 0, stone: 6, steel: 0, component: 0 },
  steel_wall: { wood: 0, stone: 0, steel: 10, component: 1 },
  plasteel_wall: { wood: 0, stone: 0, steel: 10, component: 1 },
  embrasure_wall: { wood: 0, stone: 8, steel: 4, component: 0 },
  door: { wood: 12, stone: 0, steel: 0, component: 0 },
  autodoor: { wood: 0, stone: 0, steel: 12, component: 1 },
  double_bed: { wood: 35, stone: 0, steel: 10, component: 0 },
  royal_bed: { wood: 40, stone: 12, steel: 20, component: 1 },
  bed: { wood: 18, stone: 0, steel: 0, component: 0 },
  dresser: { wood: 20, stone: 0, steel: 0, component: 0 },
  end_table: { wood: 12, stone: 0, steel: 0, component: 0 },
  hearth_lamp: { wood: 10, stone: 0, steel: 8, component: 0 },
  sculpture_plinth: { wood: 0, stone: 18, steel: 0, component: 0 },
  table: { wood: 15, stone: 0, steel: 0, component: 0 },
  trade_stall: { wood: 22, stone: 0, steel: 8, component: 0 },
  shelf: { wood: 12, stone: 0, steel: 0, component: 0 },
  lantern: { wood: 6, stone: 0, steel: 4, component: 0 },
  hospital_bed: { wood: 0, stone: 0, steel: 25, component: 1 },
  vitals_monitor: { wood: 0, stone: 0, steel: 20, component: 1 },
  medicine_shelf: { wood: 12, stone: 0, steel: 8, component: 0 },
  drug_lab: { wood: 0, stone: 0, steel: 35, component: 2 },
  lamp: { wood: 0, stone: 0, steel: 8, component: 0 },
  altar: { wood: 15, stone: 30, steel: 10, component: 0 },
  pew: { wood: 10, stone: 0, steel: 0, component: 0 },
  relic_pedestal: { wood: 0, stone: 18, steel: 6, component: 0 },
  sandbag: { wood: 0, stone: 0, steel: 4, component: 0 },
  turret_pad: { wood: 0, stone: 0, steel: 35, component: 1 },
  power_switch: { wood: 0, stone: 0, steel: 10, component: 1 },
};

export const MECHANIZED_AGRI_SPECS: Record<MechanizedAgriUnit, MechanizedAgriSpec> = {
  auto_irrigator: {
    id: 'auto_irrigator',
    name: 'Auto-Irrigator Rig',
    requiredTech: 'mechanized_farming',
    cost: { wood: 0, stone: 0, steel: 35, component: 2 },
    powerDrawW: 120,
    chemfuelPerDay: 0,
    assemblyDays: 1.0,
    effectRadiusTiles: 5,
    cropGrowthSpeedBonus: 0.4,
    autoHarvestsPerDay: 0,
    description:
      'Pressurized rotary sprinkler rig boosting crop growth speed by +40% across a 5-tile radius while powered (120W).',
  },
  agri_harvester: {
    id: 'agri_harvester',
    name: 'Automated Agri-Harvester',
    requiredTech: 'mechanized_farming',
    cost: { wood: 0, stone: 0, steel: 65, component: 4 },
    powerDrawW: 150,
    chemfuelPerDay: 2,
    assemblyDays: 2.0,
    effectRadiusTiles: 6,
    cropGrowthSpeedBonus: 0,
    autoHarvestsPerDay: 18,
    description:
      'Self-propelled gantry harvester assembled over 2.0 game days; automatically harvests up to 18 mature crops/day using 150W and 2 Chemfuel/day.',
  },
};

export const BIOTECH_MECH_SPECS: Record<BiotechHelperMech, BiotechMechSpec> = {
  agrihand: {
    kind: 'agrihand',
    name: 'Agrihand Helper Mech',
    station: 'mech_gestator',
    requiredTech: ['electricity', 'mechanized_farming'],
    gestationDays: 2.5,
    cost: { wood: 0, stone: 0, steel: 55, component: 4 },
    gestatorPowerDrawW: MECH_GESTATOR_POWER_DRAW_W,
    activeRechargePowerW: 40,
    cropsHarvestedPerDay: 10,
    cropGrowthAssistBonus: 0.1,
    haulTripsPerDay: 0,
    constructionWorkPerDay: 0,
    role: 'Autonomous sowing, tending, and crop harvesting (+10 crops/day, +10% crop care speed).',
  },
  lifter: {
    kind: 'lifter',
    name: 'Lifter Helper Mech',
    station: 'mech_gestator',
    requiredTech: ['electricity', 'mechanized_farming'],
    gestationDays: 3.0,
    cost: { wood: 0, stone: 0, steel: 55, component: 4 },
    gestatorPowerDrawW: MECH_GESTATOR_POWER_DRAW_W,
    activeRechargePowerW: 40,
    cropsHarvestedPerDay: 0,
    cropGrowthAssistBonus: 0,
    haulTripsPerDay: 36,
    constructionWorkPerDay: 0,
    role: 'Autonomous warehouse hauling, stockpile sorting, and workshop delivery (36 trips/day).',
  },
  constructoid: {
    kind: 'constructoid',
    name: 'Constructoid Helper Mech',
    station: 'mech_gestator',
    requiredTech: ['electricity', 'mechanized_farming'],
    gestationDays: 3.5,
    cost: { wood: 0, stone: 0, steel: 55, component: 4 },
    gestatorPowerDrawW: MECH_GESTATOR_POWER_DRAW_W,
    activeRechargePowerW: 45,
    cropsHarvestedPerDay: 0,
    cropGrowthAssistBonus: 0,
    haulTripsPerDay: 0,
    constructionWorkPerDay: 24,
    role: 'Autonomous masonry upgrades, citadel wall plating, and machine repair (24 build work/day).',
  },
};

// ---------------------------------------------------------------------------
// Internal Math & Resource Helpers (100% Pure, Deterministic)
// ---------------------------------------------------------------------------

function zeroCost(): MaterialCost {
  return { wood: 0, stone: 0, steel: 0, component: 0 };
}

function normalizePool(pool: EvolutionResourcePool | undefined): MaterialCost {
  return {
    wood: Math.max(0, Math.floor(Number.isFinite(pool?.wood) ? (pool!.wood as number) : 0)),
    stone: Math.max(0, Math.floor(Number.isFinite(pool?.stone) ? (pool!.stone as number) : 0)),
    steel: Math.max(0, Math.floor(Number.isFinite(pool?.steel) ? (pool!.steel as number) : 0)),
    component: Math.max(
      0,
      Math.floor(Number.isFinite(pool?.component) ? (pool!.component as number) : 0)
    ),
  };
}

function addCost(a: MaterialCost, b: MaterialCost): MaterialCost {
  return {
    wood: a.wood + b.wood,
    stone: a.stone + b.stone,
    steel: a.steel + b.steel,
    component: a.component + b.component,
  };
}

function canAfford(pool: MaterialCost, cost: MaterialCost): boolean {
  return (
    pool.wood >= cost.wood &&
    pool.stone >= cost.stone &&
    pool.steel >= cost.steel &&
    pool.component >= cost.component
  );
}

function subtractCost(pool: MaterialCost, cost: MaterialCost): MaterialCost {
  return {
    wood: pool.wood - cost.wood,
    stone: pool.stone - cost.stone,
    steel: pool.steel - cost.steel,
    component: pool.component - cost.component,
  };
}

function computeShortfall(pool: MaterialCost, cost: MaterialCost): MaterialCost {
  return {
    wood: Math.max(0, cost.wood - pool.wood),
    stone: Math.max(0, cost.stone - pool.stone),
    steel: Math.max(0, cost.steel - pool.steel),
    component: Math.max(0, cost.component - pool.component),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function sumBlueprintCellsCost(cells: readonly GrandBlueprintCell[]): MaterialCost {
  let total = zeroCost();
  for (const cell of cells) {
    if (cell.floor) {
      total = addCost(total, FLOOR_MATERIAL_COSTS[cell.floor]);
    }
    if (cell.structure) {
      total = addCost(total, STRUCTURE_MATERIAL_COSTS[cell.structure]);
    }
  }
  return total;
}

function buildGrandRoomCells(params: {
  width: number;
  height: number;
  wallKind: GrandBlueprintStructureKind;
  doorKind: 'door' | 'autodoor';
  floorKind: GrandBlueprintFloorKind;
  doorPositions: ReadonlyArray<{ dx: number; dy: number }>;
  perimeterOverrides?: ReadonlyArray<{
    dx: number;
    dy: number;
    structure: GrandBlueprintStructureKind;
  }>;
  interiorItems: ReadonlyArray<{
    dx: number;
    dy: number;
    structure: GrandBlueprintStructureKind;
  }>;
}): GrandBlueprintCell[] {
  const { width, height, wallKind, doorKind, floorKind, doorPositions, perimeterOverrides, interiorItems } = params;
  const doorKey = new Set(doorPositions.map((p) => `${p.dx},${p.dy}`));
  const perimOverrideMap = new Map<string, GrandBlueprintStructureKind>();
  if (perimeterOverrides) {
    for (const o of perimeterOverrides) {
      perimOverrideMap.set(`${o.dx},${o.dy}`, o.structure);
    }
  }
  const interiorMap = new Map<string, GrandBlueprintStructureKind>();
  for (const item of interiorItems) {
    interiorMap.set(`${item.dx},${item.dy}`, item.structure);
  }

  const cells: GrandBlueprintCell[] = [];
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      const key = `${dx},${dy}`;
      const isPerimeter = dx === 0 || dy === 0 || dx === width - 1 || dy === height - 1;
      if (isPerimeter) {
        if (doorKey.has(key)) {
          cells.push({ dx, dy, floor: floorKind, structure: doorKind });
        } else {
          cells.push({ dx, dy, structure: perimOverrideMap.get(key) ?? wallKind });
        }
      } else {
        const structure = interiorMap.get(key);
        if (structure) {
          cells.push({ dx, dy, floor: floorKind, structure });
        } else {
          cells.push({ dx, dy, floor: floorKind });
        }
      }
    }
  }
  return cells;
}

// ---------------------------------------------------------------------------
// Grand Monumental Room Blueprints (All >= 7x5, Zero Tiny Boxes!)
// ---------------------------------------------------------------------------

function createGrandBlueprints(): Record<GrandBlueprintId, GrandBlueprintSpec> {
  const estateCells = buildGrandRoomCells({
    width: 7,
    height: 7,
    wallKind: 'stone_wall',
    doorKind: 'door',
    floorKind: 'stone_floor',
    doorPositions: [{ dx: 3, dy: 6 }],
    interiorItems: [
      { dx: 2, dy: 1, structure: 'end_table' },
      { dx: 3, dy: 1, structure: 'double_bed' },
      { dx: 4, dy: 1, structure: 'dresser' },
      { dx: 1, dy: 2, structure: 'hearth_lamp' },
      { dx: 5, dy: 2, structure: 'sculpture_plinth' },
      { dx: 1, dy: 4, structure: 'bed' },
      { dx: 5, dy: 4, structure: 'table' },
    ],
  });

  const marketCells = buildGrandRoomCells({
    width: 9,
    height: 7,
    wallKind: 'stone_wall',
    doorKind: 'door',
    floorKind: 'stone_floor',
    doorPositions: [
      { dx: 3, dy: 6 },
      { dx: 5, dy: 6 },
    ],
    interiorItems: [
      { dx: 2, dy: 1, structure: 'trade_stall' },
      { dx: 4, dy: 1, structure: 'trade_stall' },
      { dx: 6, dy: 1, structure: 'trade_stall' },
      { dx: 1, dy: 2, structure: 'shelf' },
      { dx: 2, dy: 2, structure: 'lantern' },
      { dx: 6, dy: 2, structure: 'lantern' },
      { dx: 7, dy: 2, structure: 'shelf' },
      { dx: 3, dy: 3, structure: 'table' },
      { dx: 5, dy: 3, structure: 'table' },
      { dx: 1, dy: 4, structure: 'shelf' },
      { dx: 4, dy: 4, structure: 'lantern' },
      { dx: 7, dy: 4, structure: 'shelf' },
    ],
  });

  const hospitalCells = buildGrandRoomCells({
    width: 7,
    height: 7,
    wallKind: 'steel_wall',
    doorKind: 'autodoor',
    floorKind: 'sterile_floor',
    doorPositions: [{ dx: 3, dy: 6 }],
    interiorItems: [
      { dx: 1, dy: 1, structure: 'hospital_bed' },
      { dx: 2, dy: 1, structure: 'vitals_monitor' },
      { dx: 3, dy: 1, structure: 'hospital_bed' },
      { dx: 4, dy: 1, structure: 'vitals_monitor' },
      { dx: 5, dy: 1, structure: 'hospital_bed' },
      { dx: 3, dy: 3, structure: 'lamp' },
      { dx: 1, dy: 4, structure: 'medicine_shelf' },
      { dx: 5, dy: 4, structure: 'drug_lab' },
    ],
  });

  const templeCells = buildGrandRoomCells({
    width: 9,
    height: 7,
    wallKind: 'stone_wall',
    doorKind: 'door',
    floorKind: 'stone_floor',
    doorPositions: [{ dx: 4, dy: 6 }],
    interiorItems: [
      { dx: 2, dy: 1, structure: 'relic_pedestal' },
      { dx: 4, dy: 1, structure: 'altar' },
      { dx: 6, dy: 1, structure: 'relic_pedestal' },
      { dx: 1, dy: 2, structure: 'lantern' },
      { dx: 7, dy: 2, structure: 'lantern' },
      { dx: 2, dy: 3, structure: 'pew' },
      { dx: 3, dy: 3, structure: 'pew' },
      { dx: 5, dy: 3, structure: 'pew' },
      { dx: 6, dy: 3, structure: 'pew' },
      { dx: 2, dy: 4, structure: 'pew' },
      { dx: 3, dy: 4, structure: 'pew' },
      { dx: 5, dy: 4, structure: 'pew' },
      { dx: 6, dy: 4, structure: 'pew' },
      { dx: 1, dy: 5, structure: 'lantern' },
      { dx: 7, dy: 5, structure: 'lantern' },
    ],
  });

  const bastionCells = buildGrandRoomCells({
    width: 7,
    height: 5,
    wallKind: 'stone_wall',
    doorKind: 'door',
    floorKind: 'stone_floor',
    doorPositions: [{ dx: 3, dy: 4 }],
    perimeterOverrides: [
      { dx: 1, dy: 0, structure: 'embrasure_wall' },
      { dx: 2, dy: 0, structure: 'embrasure_wall' },
      { dx: 4, dy: 0, structure: 'embrasure_wall' },
      { dx: 5, dy: 0, structure: 'embrasure_wall' },
    ],
    interiorItems: [
      { dx: 1, dy: 1, structure: 'sandbag' },
      { dx: 3, dy: 1, structure: 'sandbag' },
      { dx: 5, dy: 1, structure: 'sandbag' },
      { dx: 2, dy: 2, structure: 'turret_pad' },
      { dx: 4, dy: 2, structure: 'turret_pad' },
      { dx: 3, dy: 3, structure: 'power_switch' },
    ],
  });

  return {
    grand_family_estate: {
      id: 'grand_family_estate',
      name: 'Grand Family Estate',
      shortName: 'Family Estate',
      minTier: 2,
      width: 7,
      height: 7,
      interiorArea: 25,
      requiredTech: ['stonecutting'],
      powerDrawW: 0,
      beautyBonus: 28,
      workDays: 1.8,
      purpose:
        'Spacious 7x7 stone masonry suite with double/royal bed, dresser, end table, hearth lamp, child bunk, and sculpture plinth for married couples & children.',
      cells: estateCells,
      materialCost: sumBlueprintCellsCost(estateCells),
    },
    great_market_hall: {
      id: 'great_market_hall',
      name: 'Great Market Hall',
      shortName: 'Market Hall',
      minTier: 2,
      width: 9,
      height: 7,
      interiorArea: 35,
      requiredTech: ['stonecutting'],
      powerDrawW: 0,
      beautyBonus: 34,
      workDays: 2.2,
      purpose:
        'Grand 9x7 bazaar hall with twin entry doors, three trade stalls, dining tables, stock shelves, and warm lanterns.',
      cells: marketCells,
      materialCost: sumBlueprintCellsCost(marketCells),
    },
    bionic_hospital_wing: {
      id: 'bionic_hospital_wing',
      name: 'Bionic Hospital Wing',
      shortName: 'Bionic Clinic',
      minTier: 3,
      width: 7,
      height: 7,
      interiorArea: 25,
      requiredTech: ['electricity', 'medicine_craft'],
      powerDrawW: 190, // 50W autodoor + 2*40W vitals monitors + 40W drug lab + 20W surgical lamp
      beautyBonus: 32,
      workDays: 2.6,
      purpose:
        'Sterile 7x7 surgical clinic with steel walls, 4x-speed autodoor, sterile tiling, three hospital beds, vitals monitors, medicine shelf, and drug lab.',
      cells: hospitalCells,
      materialCost: sumBlueprintCellsCost(hospitalCells),
    },
    cathedral_temple_nave: {
      id: 'cathedral_temple_nave',
      name: 'Cathedral Temple Nave',
      shortName: 'Temple Nave',
      minTier: 2,
      width: 9,
      height: 7,
      interiorArea: 35,
      requiredTech: ['stonecutting'],
      powerDrawW: 0,
      beautyBonus: 46,
      workDays: 2.4,
      purpose:
        'Monumental 9x7 sanctuary nave with central altar, twin relic pedestals, formal pew rows, and lantern-lit aisle.',
      cells: templeCells,
      materialCost: sumBlueprintCellsCost(templeCells),
    },
    fortified_bastion: {
      id: 'fortified_bastion',
      name: 'Fortified Bastion',
      shortName: 'Bastion Fort',
      minTier: 2,
      width: 7,
      height: 5,
      interiorArea: 15,
      requiredTech: ['stonecutting'],
      powerDrawW: 140, // twin turret pads + power switch
      beautyBonus: 12,
      workDays: 1.9,
      purpose:
        'Defensive 7x5 gun emplacement with north embrasure firing walls, sandbag line, twin turret pads, and central grid power switch.',
      cells: bastionCells,
      materialCost: sumBlueprintCellsCost(bastionCells),
    },
  };
}

export const GRAND_BLUEPRINTS: Record<GrandBlueprintId, GrandBlueprintSpec> =
  createGrandBlueprints();

/**
 * Returns a tier-upgraded realization of any Grand Blueprint (e.g., Tier 3
 * upgrades stone walls -> steel/plasteel walls, wood doors -> 50W autodoors,
 * and double_bed -> royal_bed, paying exact differential material costs).
 */
export function getGrandBlueprintForTier(
  id: GrandBlueprintId,
  tier: ArchitectureTier
): GrandBlueprintSpec {
  const base = GRAND_BLUEPRINTS[id];
  const effectiveTier: ArchitectureTier = tier < base.minTier ? base.minTier : tier;
  if (effectiveTier === base.minTier) {
    return base;
  }

  let addedPowerW = 0;
  const upgradedCells: GrandBlueprintCell[] = base.cells.map((cell) => {
    const next: GrandBlueprintCell = { dx: cell.dx, dy: cell.dy };
    if (cell.floor) {
      next.floor = cell.floor;
    }
    if (cell.structure) {
      let s = cell.structure;
      if (effectiveTier === 3) {
        if (s === 'stone_wall' || s === 'wood_wall') {
          s = id === 'fortified_bastion' ? 'plasteel_wall' : 'steel_wall';
        } else if (s === 'door') {
          s = 'autodoor';
          addedPowerW += AUTODOOR_POWER_DRAW_W;
        } else if (s === 'double_bed') {
          s = 'royal_bed';
        }
      }
      next.structure = s;
    }
    return next;
  });

  return {
    ...base,
    powerDrawW: base.powerDrawW + addedPowerW,
    beautyBonus: base.beautyBonus + (effectiveTier === 3 ? 10 : 0),
    cells: upgradedCells,
    materialCost: sumBlueprintCellsCost(upgradedCells),
  };
}

// ---------------------------------------------------------------------------
// Wall, Floor & Door Upgrade Batch Planner (Exact Real Costs, Zero Freebies!)
// ---------------------------------------------------------------------------

function getStructureTier(kind: ArchitecturalStructureKind): ArchitectureTier {
  switch (kind) {
    case 'wood_wall':
    case 'wood_floor':
    case 'door':
      return 1;
    case 'stone_wall':
    case 'stone_floor':
      return 2;
    case 'steel_wall':
    case 'plasteel_wall':
    case 'sterile_floor':
    case 'autodoor':
      return 3;
  }
}

function getUpgradeRolePriority(
  role: UpgradeableTile['role'],
  kind: ArchitecturalStructureKind
): number {
  if (role === 'perimeter') return 0;
  if (role === 'entry' || kind === 'door') return 1;
  if (role === 'hall') return 2;
  if (role === 'hospital') return 3;
  if (kind === 'wood_wall' || kind === 'stone_wall') return 4;
  return 5; // interior floors last
}

function computeTileUpgradeSpec(
  tile: UpgradeableTile,
  targetTier: ArchitectureTier
): {
  to: ArchitecturalStructureKind;
  cost: MaterialCost;
  workRequired: number;
  hpGain: number;
  powerDrawW: number;
  speedMultiplier: number;
} | null {
  const currentTier = getStructureTier(tile.kind);
  if (targetTier <= currentTier) return null;

  if (targetTier === 2) {
    if (tile.kind === 'wood_wall') {
      return {
        to: 'stone_wall',
        cost: { ...UPGRADE_COSTS.woodWallToStone },
        workRequired: 3.4,
        hpGain: 200, // 140 -> 340
        powerDrawW: 0,
        speedMultiplier: 1,
      };
    }
    if (tile.kind === 'wood_floor') {
      return {
        to: 'stone_floor',
        cost: { ...UPGRADE_COSTS.woodFloorToStone },
        workRequired: 1.8,
        hpGain: 60,
        powerDrawW: 0,
        speedMultiplier: 1,
      };
    }
    return null;
  }

  // targetTier === 3
  if (tile.kind === 'wood_wall' || tile.kind === 'stone_wall') {
    const to: ArchitecturalStructureKind =
      tile.role === 'perimeter' ? 'plasteel_wall' : 'steel_wall';
    return {
      to,
      cost: { ...UPGRADE_COSTS.wallToSteelCitadel },
      workRequired: 5.0,
      hpGain: tile.kind === 'wood_wall' ? 460 : 260,
      powerDrawW: 0,
      speedMultiplier: 1,
    };
  }
  if (tile.kind === 'door') {
    return {
      to: 'autodoor',
      cost: { ...UPGRADE_COSTS.doorToAutodoor },
      workRequired: 4.2,
      hpGain: 130,
      powerDrawW: AUTODOOR_POWER_DRAW_W,
      speedMultiplier: AUTODOOR_SPEED_MULTIPLIER,
    };
  }
  if (tile.kind === 'wood_floor') {
    if (tile.role === 'hospital') {
      return {
        to: 'sterile_floor',
        cost: { ...UPGRADE_COSTS.floorToSterile },
        workRequired: 2.6,
        hpGain: 90,
        powerDrawW: 0,
        speedMultiplier: 1,
      };
    }
    return {
      to: 'stone_floor',
      cost: { ...UPGRADE_COSTS.woodFloorToStone },
      workRequired: 1.8,
      hpGain: 60,
      powerDrawW: 0,
      speedMultiplier: 1,
    };
  }
  if (tile.kind === 'stone_floor' && tile.role === 'hospital') {
    return {
      to: 'sterile_floor',
      cost: { ...UPGRADE_COSTS.floorToSterile },
      workRequired: 2.4,
      hpGain: 30,
      powerDrawW: 0,
      speedMultiplier: 1,
    };
  }
  return null;
}

/**
 * Computes an exact, deterministic batch of wall/floor/door upgrades for the
 * requested target ArchitectureTier with full real-cost resource debiting
 * (zero free upgrades, zero input mutation, 100% deterministic).
 */
export function computeWallUpgradeBatch(
  existingWalls: readonly UpgradeableTile[],
  targetTier: ArchitectureTier,
  resources: EvolutionResourcePool,
  maxTilesPerStep = 8
): WallUpgradeBatchResult {
  const epoch = ARCHITECTURE_EPOCHS[targetTier];
  const initialPool = normalizePool(resources);
  const clampedCap = Math.max(0, Math.floor(Number.isFinite(maxTilesPerStep) ? maxTilesPerStep : 0));

  if (targetTier <= 1) {
    return {
      targetTier,
      epochId: epoch.id,
      upgrades: [],
      totalCost: zeroCost(),
      remainingResources: { ...initialPool },
      eligibleCount: 0,
      deferredByBatchCap: 0,
      skippedInsufficientResources: 0,
      shortfall: zeroCost(),
      totalWorkRequired: 0,
      addedPowerDrawW: 0,
      blockedReason: 'target_tier_is_base',
    };
  }

  // Deterministic ordering: perimeter -> entry doors -> halls -> hospital -> walls -> floors, then (y, x)
  const sorted = [...existingWalls].sort((a, b) => {
    const prioDiff =
      getUpgradeRolePriority(a.role, a.kind) - getUpgradeRolePriority(b.role, b.kind);
    if (prioDiff !== 0) return prioDiff;
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });

  const upgrades: WallUpgradeAction[] = [];
  let remaining = { ...initialPool };
  let totalCost = zeroCost();
  let shortfall = zeroCost();
  let eligibleCount = 0;
  let deferredByBatchCap = 0;
  let skippedInsufficientResources = 0;
  let totalWorkRequired = 0;
  let addedPowerDrawW = 0;

  for (const tile of sorted) {
    const spec = computeTileUpgradeSpec(tile, targetTier);
    if (!spec) continue;
    eligibleCount++;

    if (upgrades.length >= clampedCap) {
      deferredByBatchCap++;
      continue;
    }

    if (!canAfford(remaining, spec.cost)) {
      skippedInsufficientResources++;
      const tileShort = computeShortfall(remaining, spec.cost);
      shortfall = {
        wood: Math.max(shortfall.wood, tileShort.wood),
        stone: Math.max(shortfall.stone, tileShort.stone),
        steel: Math.max(shortfall.steel, tileShort.steel),
        component: Math.max(shortfall.component, tileShort.component),
      };
      continue;
    }

    remaining = subtractCost(remaining, spec.cost);
    totalCost = addCost(totalCost, spec.cost);
    totalWorkRequired = round2(totalWorkRequired + spec.workRequired);
    addedPowerDrawW += spec.powerDrawW;
    upgrades.push({
      x: tile.x,
      y: tile.y,
      from: tile.kind,
      to: spec.to,
      tier: targetTier,
      cost: spec.cost,
      workRequired: spec.workRequired,
      hpGain: spec.hpGain,
      powerDrawW: spec.powerDrawW,
      speedMultiplier: spec.speedMultiplier,
      role: tile.role ?? (tile.kind === 'door' ? 'entry' : 'interior'),
    });
  }

  let blockedReason: string | null = null;
  if (eligibleCount === 0) {
    blockedReason = 'all_tiles_at_or_above_target_tier';
  } else if (clampedCap === 0) {
    blockedReason = 'batch_cap_zero';
  } else if (upgrades.length === 0 && skippedInsufficientResources > 0) {
    blockedReason = 'insufficient_resources';
  }

  return {
    targetTier,
    epochId: epoch.id,
    upgrades,
    totalCost,
    remainingResources: remaining,
    eligibleCount,
    deferredByBatchCap,
    skippedInsufficientResources,
    shortfall,
    totalWorkRequired,
    addedPowerDrawW,
    blockedReason,
  };
}

// ---------------------------------------------------------------------------
// Mechanized Agriculture & Biotech Helper Mechs (Real Process Time & Costs!)
// ---------------------------------------------------------------------------

export function startMechanizedAgriBuild(
  input: StartMechanizedAgriBuildInput
): StartMechanizedAgriBuildResult {
  const spec = MECHANIZED_AGRI_SPECS[input.unitKind];
  const pool = normalizePool(input.resources);
  const techSet = new Set(input.unlockedTech);

  if (!techSet.has(spec.requiredTech)) {
    return {
      ok: false,
      unit: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: zeroCost(),
      reason: 'missing_tech',
    };
  }

  if (!canAfford(pool, spec.cost)) {
    return {
      ok: false,
      unit: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: computeShortfall(pool, spec.cost),
      reason: 'insufficient_resources',
    };
  }

  const seq = Math.max(1, Math.floor(input.nextSequenceId ?? 1));
  const unit: MechanizedAgriInstance = {
    id: `agri_${input.unitKind}_d${Math.max(1, Math.floor(input.currentDay))}_${seq}`,
    kind: input.unitKind,
    x: input.x,
    y: input.y,
    assemblyDaysCompleted: 0,
    assemblyDaysRequired: spec.assemblyDays,
    operational: false,
  };

  return {
    ok: true,
    unit,
    debitedCost: { ...spec.cost },
    remainingResources: subtractCost(pool, spec.cost),
    shortfall: zeroCost(),
    reason: null,
  };
}

export function stepMechanizedAgriAssembly(
  units: readonly MechanizedAgriInstance[],
  dtDays: number
): StepMechanizedAgriResult {
  const safeDt = Math.max(0, Number.isFinite(dtDays) ? dtDays : 0);
  const nextUnits: MechanizedAgriInstance[] = [];
  const newlyOperationalIds: string[] = [];
  let assemblingCount = 0;
  let operationalCount = 0;

  for (const u of units) {
    const req = Math.max(0.1, u.assemblyDaysRequired || MECHANIZED_AGRI_SPECS[u.kind].assemblyDays);
    if (u.operational || u.assemblyDaysCompleted + 1e-9 >= req) {
      operationalCount++;
      nextUnits.push({
        ...u,
        assemblyDaysCompleted: req,
        assemblyDaysRequired: req,
        operational: true,
      });
      continue;
    }

    const updatedDays = Math.min(req, round4(u.assemblyDaysCompleted + safeDt));
    const becameReady = updatedDays + 1e-9 >= req;
    if (becameReady) {
      operationalCount++;
      newlyOperationalIds.push(u.id);
    } else {
      assemblingCount++;
    }
    nextUnits.push({
      ...u,
      assemblyDaysCompleted: becameReady ? req : updatedDays,
      assemblyDaysRequired: req,
      operational: becameReady,
    });
  }

  return {
    units: nextUnits,
    newlyOperationalIds,
    assemblingCount,
    operationalCount,
  };
}

/**
 * Starts a multi-day Biotech Helper Mech gestation job inside `mech_gestator`
 * (2.5–3.5 game days, 55 Steel + 4 Components, 200W draw, hard cap 6 mechs).
 */
export function startMechGestation(
  input: StartMechGestationInput
): StartMechGestationResult {
  const spec = BIOTECH_MECH_SPECS[input.mechKind];
  const pool = normalizePool(input.resources);
  const techSet = new Set(input.unlockedTech);

  if (!input.hasMechGestator) {
    return {
      ok: false,
      job: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: zeroCost(),
      reason: 'missing_mech_gestator',
    };
  }

  const hasElectric = techSet.has('electricity');
  const hasAgriOrBiotech =
    techSet.has('mechanized_farming') || techSet.has('biotech_mechs');
  if (!hasElectric || !hasAgriOrBiotech) {
    return {
      ok: false,
      job: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: zeroCost(),
      reason: 'missing_tech',
    };
  }

  // Enforce colony-wide cap of 6 helper mechs (active + in-gestation combined!)
  const totalCommitted = input.existingMechs.length + input.activeJobs.length;
  if (totalCommitted >= MAX_COLONY_HELPER_MECHS) {
    return {
      ok: false,
      job: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: zeroCost(),
      reason: 'mech_cap_reached',
    };
  }

  if (!canAfford(pool, spec.cost)) {
    return {
      ok: false,
      job: null,
      debitedCost: zeroCost(),
      remainingResources: pool,
      shortfall: computeShortfall(pool, spec.cost),
      reason: 'insufficient_resources',
    };
  }

  const seq = Math.max(
    1,
    Math.floor(input.nextSequenceId ?? totalCommitted + 1)
  );
  const startedDay = Math.max(1, round2(input.currentDay));
  const job: MechGestationJob = {
    id: `mech_${input.mechKind}_d${Math.floor(startedDay)}_${seq}`,
    mechKind: input.mechKind,
    station: 'mech_gestator',
    startedDay,
    daysElapsed: 0,
    daysRequired: spec.gestationDays,
    powerDrawW: spec.gestatorPowerDrawW,
    pausedNoPower: false,
  };

  return {
    ok: true,
    job,
    debitedCost: { ...spec.cost },
    remainingResources: subtractCost(pool, spec.cost),
    shortfall: zeroCost(),
    reason: null,
  };
}

/**
 * Advances active Biotech Mech gestation jobs by `dtDays`.
 * Pauses cleanly with zero progress whenever `powered === false`!
 */
export function stepMechGestation(
  jobs: readonly MechGestationJob[],
  dtDays: number,
  powered: boolean,
  currentDay?: number
): StepMechGestationResult {
  const safeDt = Math.max(0, Number.isFinite(dtDays) ? dtDays : 0);
  const remainingJobs: MechGestationJob[] = [];
  const completedMechs: ActiveHelperMech[] = [];
  let activePowerDrawW = 0;
  let pausedCount = 0;

  for (const job of jobs) {
    if (!powered) {
      pausedCount++;
      remainingJobs.push({
        ...job,
        pausedNoPower: true,
      });
      continue;
    }

    const nextElapsed = Math.min(job.daysRequired, round4(job.daysElapsed + safeDt));
    if (nextElapsed + 1e-9 >= job.daysRequired) {
      const doneDay =
        typeof currentDay === 'number' && Number.isFinite(currentDay)
          ? round2(currentDay)
          : round2(job.startedDay + job.daysRequired);
      completedMechs.push({
        id: job.id,
        kind: job.mechKind,
        gestatedDay: doneDay,
        chargePct: 100,
        active: true,
      });
    } else {
      activePowerDrawW += job.powerDrawW;
      remainingJobs.push({
        ...job,
        daysElapsed: nextElapsed,
        pausedNoPower: false,
      });
    }
  }

  return {
    remainingJobs,
    completedMechs,
    activePowerDrawW,
    pausedCount,
  };
}

/**
 * Computes deterministic daily mechanized farming, hauling, and construction
 * output gated cleanly by grid power, assembly completion, and real Chemfuel!
 */
export function getMechanizedFarmingOutput(
  units: readonly MechanizedAgriInstance[],
  mechs: readonly ActiveHelperMech[],
  powered: boolean,
  chemfuelAvailable: number
): MechanizedFarmingOutput {
  let operationalIrrigators = 0;
  let operationalHarvesters = 0;
  let assemblingUnits = 0;

  for (const u of units) {
    const spec = MECHANIZED_AGRI_SPECS[u.kind];
    const ready = u.operational && u.assemblyDaysCompleted + 1e-9 >= spec.assemblyDays;
    if (!ready) {
      assemblingUnits++;
      continue;
    }
    if (u.kind === 'auto_irrigator') {
      operationalIrrigators++;
    } else if (u.kind === 'agri_harvester') {
      operationalHarvesters++;
    }
  }

  // Respect hard cap of 6 mechs even if caller passes an unvalidated list
  const cappedMechs = mechs.filter((m) => m.active).slice(0, MAX_COLONY_HELPER_MECHS);
  let activeAgrihands = 0;
  let activeLifters = 0;
  let activeConstructoids = 0;
  for (const m of cappedMechs) {
    if (m.kind === 'agrihand') activeAgrihands++;
    else if (m.kind === 'lifter') activeLifters++;
    else if (m.kind === 'constructoid') activeConstructoids++;
  }

  const totalPowerDrawW =
    operationalIrrigators * MECHANIZED_AGRI_SPECS.auto_irrigator.powerDrawW +
    operationalHarvesters * MECHANIZED_AGRI_SPECS.agri_harvester.powerDrawW +
    activeAgrihands * BIOTECH_MECH_SPECS.agrihand.activeRechargePowerW +
    activeLifters * BIOTECH_MECH_SPECS.lifter.activeRechargePowerW +
    activeConstructoids * BIOTECH_MECH_SPECS.constructoid.activeRechargePowerW;

  if (!powered) {
    return {
      powered: false,
      unpoweredHalted:
        operationalIrrigators + operationalHarvesters + cappedMechs.length > 0,
      operationalIrrigators,
      operationalHarvesters,
      assemblingUnits,
      fueledHarvesters: 0,
      unfueledHarvesters: operationalHarvesters,
      activeAgrihands: 0,
      activeLifters: 0,
      activeConstructoids: 0,
      irrigatedRadiusTiles: 0,
      irrigatorGrowthBonus: 0,
      agrihandGrowthBonus: 0,
      cropGrowthSpeedMultiplier: 1.0,
      harvesterCropsPerDay: 0,
      mechCropsPerDay: 0,
      totalAutoHarvestsPerDay: 0,
      chemfuelConsumedPerDay: 0,
      lifterHaulTripsPerDay: 0,
      constructoidWorkPerDay: 0,
      totalPowerDrawW,
    };
  }

  const safeFuel = Math.max(
    0,
    Math.floor(Number.isFinite(chemfuelAvailable) ? chemfuelAvailable : 0)
  );
  const fuelPerHarvester = MECHANIZED_AGRI_SPECS.agri_harvester.chemfuelPerDay;
  const fueledHarvesters = Math.min(
    operationalHarvesters,
    Math.floor(safeFuel / fuelPerHarvester)
  );
  const unfueledHarvesters = operationalHarvesters - fueledHarvesters;
  const chemfuelConsumedPerDay = fueledHarvesters * fuelPerHarvester;

  const irrigatorGrowthBonus =
    operationalIrrigators > 0 ? MECHANIZED_AGRI_SPECS.auto_irrigator.cropGrowthSpeedBonus : 0;
  const agrihandGrowthBonus = round2(
    Math.min(0.2, activeAgrihands * BIOTECH_MECH_SPECS.agrihand.cropGrowthAssistBonus)
  );
  const cropGrowthSpeedMultiplier = round2(1 + irrigatorGrowthBonus + agrihandGrowthBonus);

  const harvesterCropsPerDay =
    fueledHarvesters * MECHANIZED_AGRI_SPECS.agri_harvester.autoHarvestsPerDay;
  const mechCropsPerDay =
    activeAgrihands * BIOTECH_MECH_SPECS.agrihand.cropsHarvestedPerDay;
  const totalAutoHarvestsPerDay = harvesterCropsPerDay + mechCropsPerDay;

  return {
    powered: true,
    unpoweredHalted: false,
    operationalIrrigators,
    operationalHarvesters,
    assemblingUnits,
    fueledHarvesters,
    unfueledHarvesters,
    activeAgrihands,
    activeLifters,
    activeConstructoids,
    irrigatedRadiusTiles:
      operationalIrrigators > 0 ? MECHANIZED_AGRI_SPECS.auto_irrigator.effectRadiusTiles : 0,
    irrigatorGrowthBonus,
    agrihandGrowthBonus,
    cropGrowthSpeedMultiplier,
    harvesterCropsPerDay,
    mechCropsPerDay,
    totalAutoHarvestsPerDay,
    chemfuelConsumedPerDay,
    lifterHaulTripsPerDay: activeLifters * BIOTECH_MECH_SPECS.lifter.haulTripsPerDay,
    constructoidWorkPerDay:
      activeConstructoids * BIOTECH_MECH_SPECS.constructoid.constructionWorkPerDay,
    totalPowerDrawW,
  };
}

// ---------------------------------------------------------------------------
// Civilization Tier Classification & Continuous Anti-Stall Expansion Planner
// ---------------------------------------------------------------------------

export function determineArchitectureTier(snapshot: CivilizationSnapshot): ArchitectureTier {
  const tech = new Set(snapshot.unlockedTech);
  const built = snapshot.builtBlueprints;
  const grandTier2Built =
    (built.grand_family_estate ?? 0) +
    (built.great_market_hall ?? 0) +
    (built.cathedral_temple_nave ?? 0) +
    (built.fortified_bastion ?? 0);
  const tier3Infra =
    snapshot.steelWallCount >= 8 ||
    ((built.bionic_hospital_wing ?? 0) >= 1 && (snapshot.autodoorCount ?? 0) >= 1) ||
    (snapshot.steelWallCount >= 4 && (snapshot.activeMechsCount ?? 0) >= 1);

  if (
    tech.has('electricity') &&
    (tech.has('metallurgy') || tech.has('mechanized_farming')) &&
    tier3Infra
  ) {
    return 3;
  }

  const tier2Infra =
    snapshot.stoneWallCount >= 8 ||
    grandTier2Built >= 1 ||
    (snapshot.stoneWallCount >= 4 && snapshot.stoneFloorCount >= 6);
  if (tech.has('stonecutting') && tier2Infra) {
    return 2;
  }

  return 1;
}

function chooseNextMechKind(
  counts: Partial<Record<BiotechHelperMech, number>> | undefined,
  totalExisting: number
): BiotechHelperMech {
  const agri = counts?.agrihand ?? 0;
  const lift = counts?.lifter ?? 0;
  const cons = counts?.constructoid ?? 0;
  if (agri + lift + cons === 0 && totalExisting > 0) {
    const cycle: readonly BiotechHelperMech[] = ['agrihand', 'lifter', 'constructoid'];
    return cycle[totalExisting % cycle.length];
  }
  if (agri <= lift && agri <= cons) return 'agrihand';
  if (lift <= cons) return 'lifter';
  return 'constructoid';
}

function formatShortfallBlockers(shortfall: MaterialCost): string[] {
  const blockers: string[] = [];
  if (shortfall.wood > 0) blockers.push(`need_${shortfall.wood}_wood`);
  if (shortfall.stone > 0) blockers.push(`need_${shortfall.stone}_stone`);
  if (shortfall.steel > 0) blockers.push(`need_${shortfall.steel}_steel`);
  if (shortfall.component > 0) blockers.push(`need_${shortfall.component}_component`);
  return blockers;
}

interface CandidateMilestone {
  action: ExpansionActionKind;
  targetTier: ArchitectureTier;
  phaseLabel: string;
  priority: number;
  blueprintId?: GrandBlueprintId;
  blueprintTier?: ArchitectureTier;
  agriUnitId?: MechanizedAgriUnit;
  mechKind?: BiotechHelperMech;
  recommendedTech?: string;
  upgradeTileCount?: number;
  wallUpgradeBatch?: WallUpgradeBatchResult;
  cost: MaterialCost;
  powerNeededW: number;
  estimatedDays: number;
  rationale: string;
  nextMilestoneHint: string;
}

/**
 * Pure deterministic Civilization Architectural Planner (Day 1..100+).
 * Inspects current day, population, married couples, unlocked tech, resources,
 * and existing building tiers to return the exact next Real-Cost Upgrade or
 * Grand Expansion Plan — guaranteeing Autopilot NEVER stalls at Day 28–38!
 */
export function planNextCivilizationExpansion(
  snapshot: CivilizationSnapshot
): CivilizationExpansionPlan {
  const day = Math.max(1, Math.floor(snapshot.day));
  const population = Math.max(1, Math.floor(snapshot.population));
  const marriedCouples = Math.max(0, Math.floor(snapshot.marriedCouples));
  const tech = new Set(snapshot.unlockedTech);
  const pool = normalizePool(snapshot.resources);
  const built = snapshot.builtBlueprints;
  const agriCounts = snapshot.mechanizedAgriUnits ?? {};
  const activeMechs = Math.max(0, Math.floor(snapshot.activeMechsCount ?? 0));
  const activeJobs = Math.max(0, Math.floor(snapshot.activeGestationJobsCount ?? 0));
  const committedMechs = activeMechs + activeJobs;
  const doorCount = Math.max(0, Math.floor(snapshot.doorCount ?? 0));
  const currentTier = determineArchitectureTier(snapshot);

  const desiredTargetTier: ArchitectureTier =
    currentTier === 3 ||
    day >= 24 ||
    (currentTier === 2 &&
      (tech.has('metallurgy') || tech.has('mechanized_farming') || tech.has('electricity')))
      ? 3
      : day >= 5 || tech.has('stonecutting')
        ? 2
        : 1;

  const candidates: CandidateMilestone[] = [];

  // -------------------------------------------------------------------------
  // Epoch 1 -> Epoch 2: Stone Masonry & First Monumental Halls (Days 5–26)
  // -------------------------------------------------------------------------
  if (!tech.has('stonecutting')) {
    candidates.push({
      action: 'research_milestone',
      targetTier: 2,
      phaseLabel: 'Epoch I -> II: Unlock Masonry',
      priority: 98,
      recommendedTech: 'stonecutting',
      cost: zeroCost(),
      powerNeededW: 0,
      estimatedDays: 2.0,
      rationale:
        'Research Stonecutting to upgrade timber cabins into fireproof Stone Masonry walls and 7x7 Grand Family Estates.',
      nextMilestoneHint: 'Upgrade timber walls to Stone Masonry (6 Stone/tile).',
    });
  }

  if (tech.has('stonecutting')) {
    // 1. Upgrade timber walls -> stone walls
    if (snapshot.woodWallCount > 0) {
      const maxBatch = Math.min(8, snapshot.woodWallCount);
      const affordableWalls = Math.min(
        maxBatch,
        Math.floor(pool.stone / UPGRADE_COSTS.woodWallToStone.stone)
      );
      const batchTiles = affordableWalls > 0 ? affordableWalls : maxBatch;
      const cost: MaterialCost = {
        wood: 0,
        stone: batchTiles * UPGRADE_COSTS.woodWallToStone.stone,
        steel: 0,
        component: 0,
      };
      const wallBatch = snapshot.existingWalls
        ? computeWallUpgradeBatch(snapshot.existingWalls, 2, pool, maxBatch)
        : undefined;
      const chosenTiles =
        wallBatch && wallBatch.upgrades.length > 0 ? wallBatch.upgrades.length : batchTiles;
      candidates.push({
        action: 'upgrade_walls_to_stone',
        targetTier: 2,
        phaseLabel: 'Epoch II: Stone Masonry Retrofit',
        priority: 95,
        upgradeTileCount: chosenTiles,
        wallUpgradeBatch: wallBatch,
        cost: wallBatch && wallBatch.upgrades.length > 0 ? wallBatch.totalCost : cost,
        powerNeededW: 0,
        estimatedDays: round2(chosenTiles * 0.15),
        rationale: `Upgrade ${chosenTiles} timber walls into fireproof Stone Walls (${UPGRADE_COSTS.woodWallToStone.stone} Stone each) to eliminate fire vulnerability.`,
        nextMilestoneHint: 'Construct a 7x7 Grand Family Estate for married couples.',
      });
    }

    // 2. Grand Family Estates for married couples & growing households
    const estatesBuilt = built.grand_family_estate ?? 0;
    const targetEstates = Math.max(
      1,
      marriedCouples,
      day >= 34 ? Math.ceil(population / 4) : Math.ceil(population / 5)
    );
    if (estatesBuilt < targetEstates) {
      const bpTier: ArchitectureTier = currentTier === 3 ? 3 : 2;
      const bp = getGrandBlueprintForTier('grand_family_estate', bpTier);
      candidates.push({
        action: 'build_grand_blueprint',
        targetTier: bpTier,
        phaseLabel:
          bpTier === 3
            ? 'Epoch III: Citadel Family Estate Wing'
            : 'Epoch II: Grand Family Estate',
        priority: marriedCouples > estatesBuilt ? 92 : 76,
        blueprintId: 'grand_family_estate',
        blueprintTier: bpTier,
        cost: bp.materialCost,
        powerNeededW: bp.powerDrawW,
        estimatedDays: bp.workDays,
        rationale: `Construct ${bp.width}x${bp.height} ${bp.name} (#${estatesBuilt + 1}/${targetEstates}) with double/royal bed, dresser, end table, hearth lamp & sculpture plinth.`,
        nextMilestoneHint: 'Upgrade plank floors to cut stone and open the Great Market Hall.',
      });
    }

    // 3. Upgrade wood floors -> stone floors
    if (snapshot.woodFloorCount > 0) {
      const maxFloorBatch = Math.min(12, snapshot.woodFloorCount);
      const affordableFloors = Math.min(
        maxFloorBatch,
        Math.floor(pool.stone / UPGRADE_COSTS.woodFloorToStone.stone)
      );
      const floorBatch = affordableFloors > 0 ? affordableFloors : maxFloorBatch;
      candidates.push({
        action: 'upgrade_floors_to_stone',
        targetTier: 2,
        phaseLabel: 'Epoch II: Cut-Stone Flooring',
        priority: 86,
        upgradeTileCount: floorBatch,
        cost: {
          wood: 0,
          stone: floorBatch * UPGRADE_COSTS.woodFloorToStone.stone,
          steel: 0,
          component: 0,
        },
        powerNeededW: 0,
        estimatedDays: round2(floorBatch * 0.08),
        rationale: `Lay ${floorBatch} cut Stone Floor tiles (${UPGRADE_COSTS.woodFloorToStone.stone} Stone each) to raise room beauty and cleanliness.`,
        nextMilestoneHint: 'Raise a 9x7 Great Market Hall for domestic trade.',
      });
    }

    // 4. Great Market Hall (9x7)
    const marketsBuilt = built.great_market_hall ?? 0;
    const targetMarkets = day >= 55 || population >= 12 ? 2 : day >= 12 || population >= 5 ? 1 : 0;
    if (marketsBuilt < targetMarkets) {
      const bpTier: ArchitectureTier = currentTier === 3 && marketsBuilt >= 1 ? 3 : 2;
      const bp = getGrandBlueprintForTier('great_market_hall', bpTier);
      candidates.push({
        action: 'build_grand_blueprint',
        targetTier: bpTier,
        phaseLabel: 'Epoch II: Civic Commerce Center',
        priority: marketsBuilt === 0 ? 84 : 62,
        blueprintId: 'great_market_hall',
        blueprintTier: bpTier,
        cost: bp.materialCost,
        powerNeededW: bp.powerDrawW,
        estimatedDays: bp.workDays,
        rationale: `Construct ${bp.width}x${bp.height} ${bp.name} with three trade stalls, dining tables, stock shelves & lanterns.`,
        nextMilestoneHint: 'Fortify the settlement perimeter with a 7x5 Bastion Fort.',
      });
    }

    // 5. Fortified Bastion (7x5) — scales from 1 up to 4 across cardinal flanks
    const bastionsBuilt = built.fortified_bastion ?? 0;
    const targetBastions =
      day >= 16 || population >= 6 ? Math.min(4, 1 + Math.floor(Math.max(0, day - 16) / 18)) : 0;
    if (bastionsBuilt < targetBastions) {
      const bpTier: ArchitectureTier =
        tech.has('electricity') && tech.has('metallurgy') && day >= 28 ? 3 : 2;
      const bp = getGrandBlueprintForTier('fortified_bastion', bpTier);
      candidates.push({
        action: 'build_grand_blueprint',
        targetTier: bpTier,
        phaseLabel:
          bpTier === 3 ? 'Epoch III: Plasteel Citadel Bastion' : 'Epoch II: Perimeter Bastion',
        priority: bastionsBuilt === 0 ? 82 : 66,
        blueprintId: 'fortified_bastion',
        blueprintTier: bpTier,
        cost: bp.materialCost,
        powerNeededW: bp.powerDrawW,
        estimatedDays: bp.workDays,
        rationale: `Build ${bp.width}x${bp.height} ${bp.name} (#${bastionsBuilt + 1}/${targetBastions}) with embrasure firing slits, sandbags, twin turret pads & power switch.`,
        nextMilestoneHint: 'Erect the 9x7 Cathedral Temple Nave to anchor colony culture.',
      });
    }

    // 6. Cathedral Temple Nave (9x7)
    const templesBuilt = built.cathedral_temple_nave ?? 0;
    const targetTemples = day >= 18 || population >= 6 ? 1 : 0;
    if (templesBuilt < targetTemples) {
      const bp = GRAND_BLUEPRINTS.cathedral_temple_nave;
      candidates.push({
        action: 'build_grand_blueprint',
        targetTier: 2,
        phaseLabel: 'Epoch II: Monumental Civic Sanctuary',
        priority: 80,
        blueprintId: 'cathedral_temple_nave',
        blueprintTier: 2,
        cost: bp.materialCost,
        powerNeededW: bp.powerDrawW,
        estimatedDays: bp.workDays,
        rationale: `Build ${bp.width}x${bp.height} ${bp.name} with central altar, twin relic pedestals, seating rows & nave lanterns.`,
        nextMilestoneHint: 'Advance into Epoch III Steel Citadel walls, Bionic Clinic & Mechanized Farming.',
      });
    }
  }

  // -------------------------------------------------------------------------
  // Epoch II -> Epoch III Transition & Day 28–38 Anti-Stall Surge!
  // -------------------------------------------------------------------------
  if (day >= 18 && !tech.has('electricity')) {
    candidates.push({
      action: 'research_milestone',
      targetTier: 3,
      phaseLabel: 'Epoch II -> III: Electrification',
      priority: 88,
      recommendedTech: 'electricity',
      cost: zeroCost(),
      powerNeededW: 0,
      estimatedDays: 2.5,
      rationale:
        'Research Electricity to power 4x-speed autodoors, Bionic Hospital Wings, Auto-Irrigators & Mech Gestators.',
      nextMilestoneHint: 'Research Metallurgy & Mechanized Farming for Steel Citadel tier-up.',
    });
  }

  if (day >= 22 && tech.has('electricity') && !tech.has('metallurgy')) {
    candidates.push({
      action: 'research_milestone',
      targetTier: 3,
      phaseLabel: 'Epoch II -> III: Citadel Metallurgy',
      priority: 85,
      recommendedTech: 'metallurgy',
      cost: zeroCost(),
      powerNeededW: 0,
      estimatedDays: 2.5,
      rationale:
        'Research Metallurgy to fortify perimeter walls into Steel/Plasteel Citadel armor.',
      nextMilestoneHint: 'Upgrade stone perimeter walls into Steel/Plasteel Citadel sections.',
    });
  }

  if (day >= 24 && tech.has('electricity') && !tech.has('medicine_craft')) {
    candidates.push({
      action: 'research_milestone',
      targetTier: 3,
      phaseLabel: 'Epoch III: Surgical Medicine',
      priority: 83,
      recommendedTech: 'medicine_craft',
      cost: zeroCost(),
      powerNeededW: 0,
      estimatedDays: 2.5,
      rationale:
        'Research Field Medicine to unlock the sterile 7x7 Bionic Hospital Wing.',
      nextMilestoneHint: 'Construct the 7x7 Bionic Hospital Wing.',
    });
  }

  if (day >= 26 && tech.has('electricity') && !tech.has('mechanized_farming')) {
    candidates.push({
      action: 'research_milestone',
      targetTier: 3,
      phaseLabel: 'Epoch III: Mechanized Agriculture & Biotech',
      priority: 81,
      recommendedTech: 'mechanized_farming',
      cost: zeroCost(),
      powerNeededW: 0,
      estimatedDays: 3.0,
      rationale:
        'Research Mechanized Farming to unlock Auto-Irrigators (+40% growth), Agri-Harvesters (18 crops/day) & Biotech Helper Mechs.',
      nextMilestoneHint: 'Deploy Auto-Irrigator & Agri-Harvester units and gestate Helper Mechs.',
    });
  }

  // Tier 3 Steel/Plasteel Perimeter & Hall Wall Upgrades (Day 24+ once Electricity + Metallurgy unlocked)
  if (tech.has('electricity') && tech.has('metallurgy') && (snapshot.stoneWallCount > 0 || snapshot.woodWallCount > 0)) {
    const upgradeableWalls = snapshot.stoneWallCount + snapshot.woodWallCount;
    const maxBatch = Math.min(6, upgradeableWalls);
    const affordableSteelWalls = Math.min(
      maxBatch,
      Math.floor(pool.steel / UPGRADE_COSTS.wallToSteelCitadel.steel),
      Math.floor(pool.component / UPGRADE_COSTS.wallToSteelCitadel.component)
    );
    const batchTiles = affordableSteelWalls > 0 ? affordableSteelWalls : maxBatch;
    const defaultCost: MaterialCost = {
      wood: 0,
      stone: 0,
      steel: batchTiles * UPGRADE_COSTS.wallToSteelCitadel.steel,
      component: batchTiles * UPGRADE_COSTS.wallToSteelCitadel.component,
    };
    const wallBatch = snapshot.existingWalls
      ? computeWallUpgradeBatch(snapshot.existingWalls, 3, pool, maxBatch)
      : undefined;
    const chosenTiles =
      wallBatch && wallBatch.upgrades.length > 0 ? wallBatch.upgrades.length : batchTiles;
    candidates.push({
      action: 'upgrade_walls_to_steel',
      targetTier: 3,
      phaseLabel: 'Epoch III: Steel/Plasteel Citadel Fortification',
      priority: snapshot.steelWallCount < 12 ? 79 : 64,
      upgradeTileCount: chosenTiles,
      wallUpgradeBatch: wallBatch,
      cost: wallBatch && wallBatch.upgrades.length > 0 ? wallBatch.totalCost : defaultCost,
      powerNeededW: 0,
      estimatedDays: round2(chosenTiles * 0.25),
      rationale: `Fortify ${chosenTiles} perimeter/hall wall sections into Steel/Plasteel Citadel armor (10 Steel + 1 Component each).`,
      nextMilestoneHint: 'Upgrade doors to 4x-speed 50W Autodoors and erect the Bionic Hospital Wing.',
    });
  }

  // Tier 3 Autodoor Upgrade (4x speed, 50W)
  if (tech.has('electricity') && tech.has('metallurgy') && doorCount > 0 && day >= 26) {
    const maxDoorBatch = Math.min(3, doorCount);
    const affordableDoors = Math.min(
      maxDoorBatch,
      Math.floor(pool.steel / UPGRADE_COSTS.doorToAutodoor.steel),
      Math.floor(pool.component / UPGRADE_COSTS.doorToAutodoor.component),
      typeof snapshot.powerSurplusW === 'number'
        ? Math.max(0, Math.floor(snapshot.powerSurplusW / AUTODOOR_POWER_DRAW_W))
        : maxDoorBatch
    );
    const doorBatch = affordableDoors > 0 ? affordableDoors : maxDoorBatch;
    candidates.push({
      action: 'upgrade_doors_to_autodoor',
      targetTier: 3,
      phaseLabel: 'Epoch III: Powered Autodoor Network',
      priority: 75,
      upgradeTileCount: doorBatch,
      cost: {
        wood: 0,
        stone: 0,
        steel: doorBatch * UPGRADE_COSTS.doorToAutodoor.steel,
        component: doorBatch * UPGRADE_COSTS.doorToAutodoor.component,
      },
      powerNeededW: doorBatch * AUTODOOR_POWER_DRAW_W,
      estimatedDays: round2(doorBatch * 0.2),
      rationale: `Upgrade ${doorBatch} manual door(s) to 4x-speed powered Autodoors (${AUTODOOR_POWER_DRAW_W}W each) to slash colonist transit times.`,
      nextMilestoneHint: 'Build the 7x7 Bionic Hospital Wing.',
    });
  }

  // Tier 3 Bionic Hospital Wing (7x7)
  if (tech.has('electricity') && tech.has('medicine_craft')) {
    const hospitalsBuilt = built.bionic_hospital_wing ?? 0;
    const targetHospitals = day >= 62 || population >= 14 ? 2 : 1;
    if (hospitalsBuilt < targetHospitals) {
      const bp = GRAND_BLUEPRINTS.bionic_hospital_wing;
      candidates.push({
        action: 'build_grand_blueprint',
        targetTier: 3,
        phaseLabel: 'Epoch III: Sterile Bionic Clinic Wing',
        priority: hospitalsBuilt === 0 ? 78 : 58,
        blueprintId: 'bionic_hospital_wing',
        blueprintTier: 3,
        cost: bp.materialCost,
        powerNeededW: bp.powerDrawW,
        estimatedDays: bp.workDays,
        rationale: `Construct ${bp.width}x${bp.height} ${bp.name} (#${hospitalsBuilt + 1}/${targetHospitals}) with sterile floor, 3 hospital beds, vitals monitors, medicine shelf & drug lab.`,
        nextMilestoneHint: 'Deploy Mechanized Farming rigs and gestate Biotech Helper Mechs.',
      });
    }
  }

  // Tier 3 Mechanized Agriculture: Auto-Irrigators & Agri-Harvesters
  if (tech.has('electricity') && tech.has('mechanized_farming')) {
    const irrigators = agriCounts.auto_irrigator ?? 0;
    const harvesters = agriCounts.agri_harvester ?? 0;
    const targetIrrigators = Math.min(4, Math.max(1, Math.ceil(population / 5)));
    const targetHarvesters = Math.min(3, Math.max(1, Math.ceil(population / 6)));

    if (irrigators < targetIrrigators) {
      const spec = MECHANIZED_AGRI_SPECS.auto_irrigator;
      candidates.push({
        action: 'deploy_mechanized_agri',
        targetTier: 3,
        phaseLabel: 'Epoch III: Mechanized Irrigation',
        priority: irrigators === 0 ? 77 : 63,
        agriUnitId: 'auto_irrigator',
        cost: { ...spec.cost },
        powerNeededW: spec.powerDrawW,
        estimatedDays: spec.assemblyDays,
        rationale: `Deploy Auto-Irrigator Rig (#${irrigators + 1}/${targetIrrigators}) for +40% crop growth in a 5-tile radius (${spec.cost.steel} Steel + ${spec.cost.component} Components, ${spec.powerDrawW}W).`,
        nextMilestoneHint: 'Assemble an Automated Agri-Harvester (18 crops/day).',
      });
    }

    if (harvesters < targetHarvesters) {
      const spec = MECHANIZED_AGRI_SPECS.agri_harvester;
      candidates.push({
        action: 'deploy_mechanized_agri',
        targetTier: 3,
        phaseLabel: 'Epoch III: Automated Harvest Gantry',
        priority: harvesters === 0 ? 74 : 61,
        agriUnitId: 'agri_harvester',
        cost: { ...spec.cost },
        powerNeededW: spec.powerDrawW,
        estimatedDays: spec.assemblyDays,
        rationale: `Assemble Automated Agri-Harvester (#${harvesters + 1}/${targetHarvesters}) over ${spec.assemblyDays} days to harvest 18 crops/day (${spec.powerDrawW}W + ${spec.chemfuelPerDay} Chemfuel/day).`,
        nextMilestoneHint: 'Gestate Biotech Helper Mechs (Agrihand / Lifter / Constructoid).',
      });
    }

    // Biotech Helper Mechs up to hard cap of 6!
    const targetMechs = Math.min(
      MAX_COLONY_HELPER_MECHS,
      day >= 52 ? MAX_COLONY_HELPER_MECHS : Math.max(2, Math.min(4, Math.floor((day - 20) / 5)))
    );
    if (committedMechs < targetMechs) {
      const nextMechKind = chooseNextMechKind(snapshot.activeMechsByKind, committedMechs);
      const spec = BIOTECH_MECH_SPECS[nextMechKind];
      candidates.push({
        action: 'gestate_helper_mech',
        targetTier: 3,
        phaseLabel: 'Epoch III: Biotech Helper Mech Gestation',
        priority: committedMechs < 3 ? 73 : 60,
        mechKind: nextMechKind,
        cost: { ...spec.cost },
        powerNeededW: spec.gestatorPowerDrawW,
        estimatedDays: spec.gestationDays,
        rationale: `Gestate ${spec.name} (#${committedMechs + 1}/${MAX_COLONY_HELPER_MECHS}) in mech_gestator over ${spec.gestationDays} game days (${spec.cost.steel} Steel + ${spec.cost.component} Components, ${spec.gestatorPowerDrawW}W).`,
        nextMilestoneHint:
          committedMechs + 1 < MAX_COLONY_HELPER_MECHS
            ? `Continue scaling helper mech roster toward ${MAX_COLONY_HELPER_MECHS} cap.`
            : 'Expand monumental Citadel districts (Estates, Market Halls, Bastions).',
      });
    }
  }

  // -------------------------------------------------------------------------
  // Endless Late-Game Citadel District Growth (Day 50–100+, Never Stalls!)
  // -------------------------------------------------------------------------
  if (candidates.length === 0) {
    const totalBuilt =
      (built.grand_family_estate ?? 0) +
      (built.great_market_hall ?? 0) +
      (built.bionic_hospital_wing ?? 0) +
      (built.cathedral_temple_nave ?? 0) +
      (built.fortified_bastion ?? 0);
    const rotation: readonly GrandBlueprintId[] = [
      'grand_family_estate',
      'fortified_bastion',
      'great_market_hall',
      'cathedral_temple_nave',
    ];
    const nextBpId = rotation[totalBuilt % rotation.length];
    const bpTier: ArchitectureTier = desiredTargetTier === 3 ? 3 : 2;
    const bp = getGrandBlueprintForTier(nextBpId, bpTier);
    candidates.push({
      action: 'citadel_monument_expansion',
      targetTier: bpTier,
      phaseLabel: `Epoch ${bpTier === 3 ? 'III' : 'II'}: Grand Citadel District #${totalBuilt + 1}`,
      priority: 55,
      blueprintId: nextBpId,
      blueprintTier: bpTier,
      cost: bp.materialCost,
      powerNeededW: bp.powerDrawW,
      estimatedDays: bp.workDays,
      rationale: `Expand the thriving civilization with a new ${bp.width}x${bp.height} ${bp.name} wing (Day ${day} district growth).`,
      nextMilestoneHint: 'Continue monumental district expansion across the frontier.',
    });
  }

  // Deterministic sort by highest priority, then lower material sum as tie-breaker
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const sumA = a.cost.wood + a.cost.stone + a.cost.steel + a.cost.component * 10;
    const sumB = b.cost.wood + b.cost.stone + b.cost.steel + b.cost.component * 10;
    return sumA - sumB;
  });

  // Evaluate power & resource feasibility. If the top candidate is blocked by
  // insufficient grid power, emit an actionable power-grid expansion plan!
  const evaluateCandidate = (c: CandidateMilestone): { ok: boolean; blockers: string[] } => {
    const blockers: string[] = [];
    const short = computeShortfall(pool, c.cost);
    blockers.push(...formatShortfallBlockers(short));
    if (
      typeof snapshot.powerSurplusW === 'number' &&
      c.powerNeededW > 0 &&
      snapshot.powerSurplusW < c.powerNeededW
    ) {
      blockers.push(`need_${c.powerNeededW - snapshot.powerSurplusW}W_power`);
    }
    if (c.action === 'gestate_helper_mech' && snapshot.hasMechGestator === false) {
      blockers.push('missing_mech_gestator');
    }
    return { ok: blockers.length === 0, blockers };
  };

  // Prefer the highest-priority candidate that can execute right now; if none can,
  // check if top candidate is power-blocked (suggest real-cost power grid build)
  // or return the top-priority candidate with exact resource blockers!
  let chosen = candidates[0];
  let chosenEval = evaluateCandidate(chosen);

  if (!chosenEval.ok) {
    const executableAlternative = candidates.find((c) => evaluateCandidate(c).ok);
    if (executableAlternative) {
      chosen = executableAlternative;
      chosenEval = { ok: true, blockers: [] };
    } else if (
      typeof snapshot.powerSurplusW === 'number' &&
      chosen.powerNeededW > 0 &&
      snapshot.powerSurplusW < chosen.powerNeededW
    ) {
      const powerCost = { ...UPGRADE_COSTS.powerExpansionRig };
      const powerShort = computeShortfall(pool, powerCost);
      const powerBlockers = formatShortfallBlockers(powerShort);
      const epoch = ARCHITECTURE_EPOCHS[currentTier];
      return {
        action: 'expand_power_grid',
        currentTier,
        targetTier: chosen.targetTier,
        epochId: epoch.id,
        epochName: epoch.name,
        phaseLabel: 'Grid Expansion Prerequisite',
        priority: chosen.priority + 1,
        cost: powerCost,
        powerNeededW: 0,
        canExecuteNow: powerBlockers.length === 0,
        blockers: powerBlockers,
        rationale: `Expand power grid (+220W solar/battery capacity) to supply ${chosen.powerNeededW}W required for ${chosen.phaseLabel}.`,
        estimatedDays: 0.8,
        nextMilestoneHint: chosen.rationale,
      };
    }
  }

  const epoch = ARCHITECTURE_EPOCHS[currentTier];
  return {
    action: chosen.action,
    currentTier,
    targetTier: chosen.targetTier,
    epochId: epoch.id,
    epochName: epoch.name,
    phaseLabel: chosen.phaseLabel,
    priority: chosen.priority,
    blueprintId: chosen.blueprintId,
    blueprintTier: chosen.blueprintTier,
    agriUnitId: chosen.agriUnitId,
    mechKind: chosen.mechKind,
    recommendedTech: chosen.recommendedTech,
    upgradeTileCount: chosen.upgradeTileCount,
    wallUpgradeBatch: chosen.wallUpgradeBatch,
    cost: chosen.cost,
    powerNeededW: chosen.powerNeededW,
    canExecuteNow: chosenEval.ok,
    blockers: chosenEval.blockers,
    rationale: chosen.rationale,
    estimatedDays: chosen.estimatedDays,
    nextMilestoneHint: chosen.nextMilestoneHint,
  };
}

// ---------------------------------------------------------------------------
// Compact Save State Serialization (< 4 KB guaranteed)
// ---------------------------------------------------------------------------

export function createInitialArchitecturalEvolutionState(): ArchitecturalEvolutionState {
  return {
    version: 1,
    currentTier: 1,
    epochId: 'frontier_timber',
    totalWallsUpgradedToStone: 0,
    totalFloorsUpgradedToStone: 0,
    totalWallsUpgradedToSteel: 0,
    totalDoorsUpgradedToAutodoor: 0,
    builtBlueprints: {},
    agriUnits: [],
    gestationJobs: [],
    helperMechs: [],
    lastPlannedDay: 1,
    lastPlannedAction: null,
  };
}

const VALID_BLUEPRINT_IDS = new Set<string>(Object.keys(GRAND_BLUEPRINTS));
const VALID_AGRI_IDS = new Set<string>(Object.keys(MECHANIZED_AGRI_SPECS));
const VALID_MECH_KINDS = new Set<string>(Object.keys(BIOTECH_MECH_SPECS));

export function serializeArchitecturalEvolutionState(
  state: ArchitecturalEvolutionState
): string {
  // Compact, deterministic key order, capped arrays for < 4 KB guarantee
  const compact = {
    v: 1,
    t: state.currentTier,
    e: state.epochId,
    ws: Math.max(0, Math.floor(state.totalWallsUpgradedToStone)),
    fs: Math.max(0, Math.floor(state.totalFloorsUpgradedToStone)),
    wt: Math.max(0, Math.floor(state.totalWallsUpgradedToSteel)),
    ad: Math.max(0, Math.floor(state.totalDoorsUpgradedToAutodoor)),
    bp: state.builtBlueprints,
    au: state.agriUnits.slice(0, 12).map((u) => [
      u.id,
      u.kind,
      u.x,
      u.y,
      round2(u.assemblyDaysCompleted),
      round2(u.assemblyDaysRequired),
      u.operational ? 1 : 0,
    ]),
    gj: state.gestationJobs.slice(0, MAX_COLONY_HELPER_MECHS).map((j) => [
      j.id,
      j.mechKind,
      round2(j.startedDay),
      round2(j.daysElapsed),
      round2(j.daysRequired),
      j.pausedNoPower ? 1 : 0,
    ]),
    hm: state.helperMechs.slice(0, MAX_COLONY_HELPER_MECHS).map((m) => [
      m.id,
      m.kind,
      round2(m.gestatedDay),
      Math.round(m.chargePct),
      m.active ? 1 : 0,
    ]),
    ld: Math.max(1, Math.floor(state.lastPlannedDay)),
    la: state.lastPlannedAction,
  };
  return JSON.stringify(compact);
}

export function deserializeArchitecturalEvolutionState(
  raw: string
): ArchitecturalEvolutionState {
  const base = createInitialArchitecturalEvolutionState();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;

    const tier: ArchitectureTier =
      parsed.t === 3 ? 3 : parsed.t === 2 ? 2 : 1;
    const builtBlueprints: Partial<Record<GrandBlueprintId, number>> = {};
    if (parsed.bp && typeof parsed.bp === 'object') {
      for (const [k, v] of Object.entries(parsed.bp)) {
        if (VALID_BLUEPRINT_IDS.has(k) && typeof v === 'number' && v > 0) {
          builtBlueprints[k as GrandBlueprintId] = Math.floor(v);
        }
      }
    }

    const agriUnits: MechanizedAgriInstance[] = [];
    if (Array.isArray(parsed.au)) {
      for (const row of parsed.au.slice(0, 12)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const kind = String(row[1]);
        if (!VALID_AGRI_IDS.has(kind)) continue;
        const k = kind as MechanizedAgriUnit;
        agriUnits.push({
          id: String(row[0]),
          kind: k,
          x: Math.floor(Number(row[2]) || 0),
          y: Math.floor(Number(row[3]) || 0),
          assemblyDaysCompleted: Math.max(0, Number(row[4]) || 0),
          assemblyDaysRequired: Math.max(
            0.1,
            Number(row[5]) || MECHANIZED_AGRI_SPECS[k].assemblyDays
          ),
          operational: Boolean(row[6]),
        });
      }
    }

    const gestationJobs: MechGestationJob[] = [];
    if (Array.isArray(parsed.gj)) {
      for (const row of parsed.gj.slice(0, MAX_COLONY_HELPER_MECHS)) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const kind = String(row[1]);
        if (!VALID_MECH_KINDS.has(kind)) continue;
        const k = kind as BiotechHelperMech;
        gestationJobs.push({
          id: String(row[0]),
          mechKind: k,
          station: 'mech_gestator',
          startedDay: Math.max(1, Number(row[2]) || 1),
          daysElapsed: Math.max(0, Number(row[3]) || 0),
          daysRequired: Math.max(
            0.5,
            Number(row[4]) || BIOTECH_MECH_SPECS[k].gestationDays
          ),
          powerDrawW: BIOTECH_MECH_SPECS[k].gestatorPowerDrawW,
          pausedNoPower: Boolean(row[5]),
        });
      }
    }

    const helperMechs: ActiveHelperMech[] = [];
    if (Array.isArray(parsed.hm)) {
      for (const row of parsed.hm.slice(0, MAX_COLONY_HELPER_MECHS)) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const kind = String(row[1]);
        if (!VALID_MECH_KINDS.has(kind)) continue;
        helperMechs.push({
          id: String(row[0]),
          kind: kind as BiotechHelperMech,
          gestatedDay: Math.max(1, Number(row[2]) || 1),
          chargePct: Math.max(0, Math.min(100, Number(row[3]) || 0)),
          active: Boolean(row[4]),
        });
      }
    }

    return {
      version: 1,
      currentTier: tier,
      epochId: ARCHITECTURE_EPOCHS[tier].id,
      totalWallsUpgradedToStone: Math.max(0, Math.floor(Number(parsed.ws) || 0)),
      totalFloorsUpgradedToStone: Math.max(0, Math.floor(Number(parsed.fs) || 0)),
      totalWallsUpgradedToSteel: Math.max(0, Math.floor(Number(parsed.wt) || 0)),
      totalDoorsUpgradedToAutodoor: Math.max(0, Math.floor(Number(parsed.ad) || 0)),
      builtBlueprints,
      agriUnits,
      gestationJobs,
      helperMechs,
      lastPlannedDay: Math.max(1, Math.floor(Number(parsed.ld) || 1)),
      lastPlannedAction: typeof parsed.la === 'string' ? (parsed.la as ExpansionActionKind) : null,
    };
  } catch {
    return base;
  }
}
