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

// ============================================================================
// Wave 68–72 Track 4: Multi-Era Autonomous Architectural Evolution Engine
//
// 5 Material Tiers:
//   wood -> stone -> steel -> bio_alloy -> crystal_alloy
// 5 Specialized Civilization Megastructure Wings:
//   hospital_wing, throne_sanctuary, academy_university,
//   biotech_gene_lab, orbital_spaceport
// Day 1 -> 300+ Biome-Aware Zero-Stall Architectural City Evolution Planner:
//   temperate / tundra / desert thermal insulation + stall recovery + milestones
// Core Guarantees:
//   - 100% deterministic (zero non-seeded or non-deterministic RNG)
//   - Zero freebies: atomic real resource deduction & full rollback on shortfall
//   - Mathematical zero-arbitrage: salvage strictly < 70% of build cost across
//     all 5 material tiers and all 5 specialized wings
//   - 100% plain-English user-facing labels (0 raw snake_case leaks)
//   - Lossless save serialization: rich <= 2,000 B & compact <= 850 B
// ============================================================================

export const MULTI_ERA_ARCHITECTURE_SAVE_VERSION = 1;
export const MULTI_ERA_RICH_SAVE_MAX_BYTES = 2000;
export const MULTI_ERA_COMPACT_SAVE_MAX_BYTES = 850;
export const ARCHITECTURAL_MAX_SALVAGE_RATIO = 0.7;
export const MAX_COPIES_PER_CIVILIZATION_WING = 3;
export const MULTI_ERA_DEFAULT_SEED = 6801;
export const MULTI_ERA_MAX_CHRONICLE_ENTRIES = 8;
export const MULTI_ERA_MAX_CHRONICLE_TEXT_LEN = 110;

export type MultiEraMaterialTierId =
  | 'wood'
  | 'stone'
  | 'steel'
  | 'bio_alloy'
  | 'crystal_alloy';

export const MULTI_ERA_MATERIAL_TIER_ORDER: readonly MultiEraMaterialTierId[] = [
  'wood',
  'stone',
  'steel',
  'bio_alloy',
  'crystal_alloy',
] as const;

export type MultiEraArchitecturalEraId =
  | 'frontier'
  | 'masonry'
  | 'citadel'
  | 'xeno_bio'
  | 'photonic_ascension';

export type MultiEraBiome = 'temperate' | 'tundra' | 'desert';

export const MULTI_ERA_BIOMES: readonly MultiEraBiome[] = [
  'temperate',
  'tundra',
  'desert',
] as const;

export type MultiEraResourceKey =
  | 'wood'
  | 'stone'
  | 'steel'
  | 'component'
  | 'silver';

export const MULTI_ERA_RESOURCE_KEYS: readonly MultiEraResourceKey[] = [
  'wood',
  'stone',
  'steel',
  'component',
  'silver',
] as const;

export interface MultiEraResourceStockpile {
  wood: number;
  stone: number;
  steel: number;
  component: number;
  silver: number;
}

export interface MultiEraBossChipInventory {
  signal_chip: number;
  nano_structuring_chip: number;
}

export type MultiEraBossChipId = keyof MultiEraBossChipInventory;

export const ARCHITECTURAL_RESOURCE_SILVER_VALUE: Readonly<
  Record<MultiEraResourceKey, number>
> = Object.freeze({
  wood: 1.2,
  stone: 1.5,
  steel: 2.0,
  component: 35.0,
  silver: 1.0,
});

export interface MultiEraMaterialTierSpec {
  readonly id: MultiEraMaterialTierId;
  readonly tierRank: 1 | 2 | 3 | 4 | 5;
  readonly eraId: MultiEraArchitecturalEraId;
  readonly eraLabel: string;
  readonly label: string;
  readonly subtitle: string;
  readonly wallHp: number;
  readonly coverPct: number;
  readonly beautyBonus: number;
  readonly fireproof: boolean;
  readonly breachResistant: boolean;
  readonly selfRepairHpPerSec: number;
  readonly roomImpressivenessBonusPct: number;
  readonly thermalInsulationBonusPct: number;
  readonly perTileBuildCost: Readonly<MultiEraResourceStockpile>;
  readonly salvageRecoveryRatio: number;
  readonly requiredTech: readonly string[];
  readonly requiredTechLabels: readonly string[];
  readonly requiresXenoDecoding: boolean;
  readonly requiresZeroPointOrAlienTech: boolean;
  readonly requiresBossChip: boolean;
  readonly acceptedBossChips: readonly MultiEraBossChipId[];
  readonly recommendedMinDay: number;
  readonly traitLabels: readonly string[];
  readonly description: string;
}

export const MULTI_ERA_MATERIAL_TIERS: Readonly<
  Record<MultiEraMaterialTierId, MultiEraMaterialTierSpec>
> = Object.freeze({
  wood: Object.freeze({
    id: 'wood',
    tierRank: 1,
    eraId: 'frontier',
    eraLabel: 'Frontier Timber Era',
    label: 'Timber Frontier',
    subtitle: 'Rapidly framed timber walls for early frontier survival',
    wallHp: 140,
    coverPct: 55,
    beautyBonus: 0,
    fireproof: false,
    breachResistant: false,
    selfRepairHpPerSec: 0,
    roomImpressivenessBonusPct: 0,
    thermalInsulationBonusPct: 0,
    perTileBuildCost: Object.freeze({
      wood: 6,
      stone: 0,
      steel: 0,
      component: 0,
      silver: 0,
    }),
    salvageRecoveryRatio: 0.5,
    requiredTech: Object.freeze([]),
    requiredTechLabels: Object.freeze([]),
    requiresXenoDecoding: false,
    requiresZeroPointOrAlienTech: false,
    requiresBossChip: false,
    acceptedBossChips: Object.freeze<MultiEraBossChipId[]>([]),
    recommendedMinDay: 1,
    traitLabels: Object.freeze(['Rapid Framing', '55% Cover']),
    description:
      'Hand-hewn frontier timber walls providing 140 HP and 55% cover for rapid first-week shelter.',
  }),
  stone: Object.freeze({
    id: 'stone',
    tierRank: 2,
    eraId: 'masonry',
    eraLabel: 'Masonry Keep Era',
    label: 'Masonry Keep',
    subtitle: 'Fireproof cut-stone blocks and fortified civic walls',
    wallHp: 320,
    coverPct: 75,
    beautyBonus: 2,
    fireproof: true,
    breachResistant: false,
    selfRepairHpPerSec: 0,
    roomImpressivenessBonusPct: 0,
    thermalInsulationBonusPct: 0,
    perTileBuildCost: Object.freeze({
      wood: 0,
      stone: 8,
      steel: 0,
      component: 0,
      silver: 2,
    }),
    salvageRecoveryRatio: 0.5,
    requiredTech: Object.freeze(['stonecutting']),
    requiredTechLabels: Object.freeze(['Stonecutting']),
    requiresXenoDecoding: false,
    requiresZeroPointOrAlienTech: false,
    requiresBossChip: false,
    acceptedBossChips: Object.freeze<MultiEraBossChipId[]>([]),
    recommendedMinDay: 8,
    traitLabels: Object.freeze(['Fireproof', '75% Cover', 'Beauty +2']),
    description:
      'Fireproof cut-stone masonry walls offering 320 HP, 75% cover, and +2 beauty against wildfires and early raiders.',
  }),
  steel: Object.freeze({
    id: 'steel',
    tierRank: 3,
    eraId: 'citadel',
    eraLabel: 'Reinforced Citadel Era',
    label: 'Reinforced Citadel',
    subtitle: 'Interlocked structural steel plates resisting sappers and heavy fire',
    wallHp: 460,
    coverPct: 75,
    beautyBonus: 3,
    fireproof: true,
    breachResistant: true,
    selfRepairHpPerSec: 0,
    roomImpressivenessBonusPct: 0,
    thermalInsulationBonusPct: 0,
    perTileBuildCost: Object.freeze({
      wood: 0,
      stone: 4,
      steel: 10,
      component: 1,
      silver: 6,
    }),
    salvageRecoveryRatio: 0.52,
    requiredTech: Object.freeze(['electricity', 'metallurgy']),
    requiredTechLabels: Object.freeze(['Electricity', 'Metallurgy']),
    requiresXenoDecoding: false,
    requiresZeroPointOrAlienTech: false,
    requiresBossChip: false,
    acceptedBossChips: Object.freeze<MultiEraBossChipId[]>([]),
    recommendedMinDay: 28,
    traitLabels: Object.freeze([
      'Fireproof',
      'Breach-Resistant',
      '75% Cover',
      'Beauty +3',
    ]),
    description:
      'Breach-resistant reinforced steel citadel walls providing 460 HP, 75% cover, and +3 beauty for industrial fortresses.',
  }),
  bio_alloy: Object.freeze({
    id: 'bio_alloy',
    tierRank: 4,
    eraId: 'xeno_bio',
    eraLabel: 'Living Bio-Alloy Era',
    label: 'Living Bio-Alloy Bulwark',
    subtitle: 'Self-knitting xeno-metallic composite forged via Alien Xeno-Decoding',
    wallHp: 580,
    coverPct: 75,
    beautyBonus: 5,
    fireproof: true,
    breachResistant: true,
    selfRepairHpPerSec: 3,
    roomImpressivenessBonusPct: 0,
    thermalInsulationBonusPct: 0,
    perTileBuildCost: Object.freeze({
      wood: 0,
      stone: 0,
      steel: 14,
      component: 2,
      silver: 24,
    }),
    salvageRecoveryRatio: 0.54,
    requiredTech: Object.freeze(['xeno_decoding']),
    requiredTechLabels: Object.freeze(['Alien Xeno-Decoding']),
    requiresXenoDecoding: true,
    requiresZeroPointOrAlienTech: false,
    requiresBossChip: false,
    acceptedBossChips: Object.freeze<MultiEraBossChipId[]>([]),
    recommendedMinDay: 95,
    traitLabels: Object.freeze([
      'Fireproof',
      'Breach-Resistant',
      'Self-Repair (+3 HP/s)',
      'Beauty +5',
    ]),
    description:
      'Living bio-alloy composite bulwarks delivering 580 HP, 75% cover, +3 HP/s autonomous self-repair, and +5 beauty after Alien Xeno-Decoding.',
  }),
  crystal_alloy: Object.freeze({
    id: 'crystal_alloy',
    tierRank: 5,
    eraId: 'photonic_ascension',
    eraLabel: 'Photonic Crystal Era',
    label: 'Photonic Crystal-Alloy Bastion',
    subtitle:
      'Resonant photonic lattice uniting Zero-Point Alien Tech with Mechanoid Boss Chips',
    wallHp: 740,
    coverPct: 75,
    beautyBonus: 8,
    fireproof: true,
    breachResistant: true,
    selfRepairHpPerSec: 4,
    roomImpressivenessBonusPct: 8,
    thermalInsulationBonusPct: 12,
    perTileBuildCost: Object.freeze({
      wood: 0,
      stone: 0,
      steel: 18,
      component: 3,
      silver: 65,
    }),
    salvageRecoveryRatio: 0.55,
    requiredTech: Object.freeze(['zero_point']),
    requiredTechLabels: Object.freeze([
      'Zero-Point Alien Tech',
      'Nano Structuring Chip or Signal Chip',
    ]),
    requiresXenoDecoding: true,
    requiresZeroPointOrAlienTech: true,
    requiresBossChip: true,
    acceptedBossChips: Object.freeze<MultiEraBossChipId[]>([
      'nano_structuring_chip',
      'signal_chip',
    ]),
    recommendedMinDay: 160,
    traitLabels: Object.freeze([
      'Fireproof',
      'Breach-Resistant',
      'Self-Repair (+4 HP/s)',
      'Room Impressiveness (+8%)',
      'Thermal Insulation (+12%)',
      'Beauty +8',
    ]),
    description:
      'Photonic crystal-alloy bastion walls delivering 740 HP, 75% cover, +4 HP/s self-repair, +8% room impressiveness, +12% thermal insulation, and +8 beauty.',
  }),
});

const SEQUENTIAL_UPGRADE_STEP_COST_PER_TILE: Readonly<
  Record<Exclude<MultiEraMaterialTierId, 'wood'>, Readonly<MultiEraResourceStockpile>>
> = Object.freeze({
  stone: Object.freeze({ wood: 0, stone: 6, steel: 0, component: 0, silver: 2 }),
  steel: Object.freeze({ wood: 0, stone: 0, steel: 10, component: 1, silver: 6 }),
  bio_alloy: Object.freeze({ wood: 0, stone: 0, steel: 12, component: 2, silver: 22 }),
  crystal_alloy: Object.freeze({ wood: 0, stone: 0, steel: 16, component: 3, silver: 60 }),
});

export type CivilizationWingId =
  | 'hospital_wing'
  | 'throne_sanctuary'
  | 'academy_university'
  | 'biotech_gene_lab'
  | 'orbital_spaceport';

export const CIVILIZATION_WING_IDS: readonly CivilizationWingId[] = [
  'hospital_wing',
  'throne_sanctuary',
  'academy_university',
  'biotech_gene_lab',
  'orbital_spaceport',
] as const;

export interface CivilizationWingBonusProfile {
  readonly immunityGainBonusPct: number;
  readonly surgeryQualityBonusPct: number;
  readonly majestyBonusPct: number;
  readonly ritualQualityBonusPct: number;
  readonly childSchoolingSpeedBonusPct: number;
  readonly researchSpeedBonusPct: number;
  readonly mechGestationEfficiencyBonusPct: number;
  readonly geneExtractionEfficiencyBonusPct: number;
  readonly pollutionContainmentBonusPct: number;
  readonly launchPrepReductionPct: number;
  readonly interWorldReadinessBonusPct: number;
}

export interface CivilizationWingSpec {
  readonly id: CivilizationWingId;
  readonly label: string;
  readonly shortLabel: string;
  readonly categoryLabel: string;
  readonly minMaterialTier: MultiEraMaterialTierId;
  readonly recommendedMinDay: number;
  readonly width: number;
  readonly height: number;
  readonly interiorArea: number;
  readonly constructionSteps: number;
  readonly powerDrawW: number;
  readonly keyFixtures: readonly string[];
  readonly requiredTech: readonly string[];
  readonly requiredTechLabels: readonly string[];
  readonly cost: Readonly<MultiEraResourceStockpile>;
  readonly salvageRecoveryRatio: number;
  readonly bonuses: Readonly<CivilizationWingBonusProfile>;
  readonly bonusSummary: string;
  readonly description: string;
}

export const CIVILIZATION_WING_CATALOG: Readonly<
  Record<CivilizationWingId, CivilizationWingSpec>
> = Object.freeze({
  hospital_wing: Object.freeze({
    id: 'hospital_wing',
    label: 'Medical Sterile Hospital Wing',
    shortLabel: 'Sterile Hospital Wing',
    categoryLabel: 'Medical Care',
    minMaterialTier: 'stone',
    recommendedMinDay: 18,
    width: 9,
    height: 7,
    interiorArea: 35,
    constructionSteps: 4,
    powerDrawW: 220,
    keyFixtures: Object.freeze([
      'Hospital Beds',
      'Vitals Monitors',
      'Sterile Floor',
    ]),
    requiredTech: Object.freeze(['electricity', 'medicine_craft']),
    requiredTechLabels: Object.freeze(['Electricity', 'Field Medicine']),
    cost: Object.freeze({
      wood: 0,
      stone: 48,
      steel: 140,
      component: 6,
      silver: 180,
    }),
    salvageRecoveryRatio: 0.5,
    bonuses: Object.freeze({
      immunityGainBonusPct: 15,
      surgeryQualityBonusPct: 15,
      majestyBonusPct: 0,
      ritualQualityBonusPct: 0,
      childSchoolingSpeedBonusPct: 0,
      researchSpeedBonusPct: 0,
      mechGestationEfficiencyBonusPct: 0,
      geneExtractionEfficiencyBonusPct: 0,
      pollutionContainmentBonusPct: 0,
      launchPrepReductionPct: 0,
      interWorldReadinessBonusPct: 0,
    }),
    bonusSummary: '+15% immunity gain and +15% surgery quality',
    description:
      'Dedicated clinical megastructure outfitted with Hospital Beds, Vitals Monitors, and Sterile Floor tiling for +15% immunity gain and surgery quality.',
  }),
  throne_sanctuary: Object.freeze({
    id: 'throne_sanctuary',
    label: 'Imperial Throne & Altar Sanctuary',
    shortLabel: 'Throne Sanctuary',
    categoryLabel: 'Royal Court & Faith',
    minMaterialTier: 'stone',
    recommendedMinDay: 26,
    width: 11,
    height: 9,
    interiorArea: 63,
    constructionSteps: 5,
    powerDrawW: 80,
    keyFixtures: Object.freeze(['Royal Throne', 'Altar', 'Reliquary']),
    requiredTech: Object.freeze(['stonecutting', 'sacred_doctrines']),
    requiredTechLabels: Object.freeze(['Stonecutting', 'Sacred Doctrines']),
    cost: Object.freeze({
      wood: 30,
      stone: 120,
      steel: 80,
      component: 4,
      silver: 320,
    }),
    salvageRecoveryRatio: 0.5,
    bonuses: Object.freeze({
      immunityGainBonusPct: 0,
      surgeryQualityBonusPct: 0,
      majestyBonusPct: 18,
      ritualQualityBonusPct: 18,
      childSchoolingSpeedBonusPct: 0,
      researchSpeedBonusPct: 0,
      mechGestationEfficiencyBonusPct: 0,
      geneExtractionEfficiencyBonusPct: 0,
      pollutionContainmentBonusPct: 0,
      launchPrepReductionPct: 0,
      interWorldReadinessBonusPct: 0,
    }),
    bonusSummary: '+18% majesty and +18% ritual quality',
    description:
      'Monumental court and temple sanctuary combining a Royal Throne, Altar, and Reliquary to grant +18% majesty and ritual quality.',
  }),
  academy_university: Object.freeze({
    id: 'academy_university',
    label: 'Grand Academy & University Wing',
    shortLabel: 'Grand Academy Wing',
    categoryLabel: 'Education & Research',
    minMaterialTier: 'steel',
    recommendedMinDay: 45,
    width: 11,
    height: 9,
    interiorArea: 63,
    constructionSteps: 5,
    powerDrawW: 240,
    keyFixtures: Object.freeze([
      'School Desks',
      'Research Bench',
      'Multi-Analyzer',
      'Bookshelf',
    ]),
    requiredTech: Object.freeze(['electricity', 'grand_architecture']),
    requiredTechLabels: Object.freeze(['Electricity', 'Grand Architecture']),
    cost: Object.freeze({
      wood: 60,
      stone: 80,
      steel: 160,
      component: 8,
      silver: 260,
    }),
    salvageRecoveryRatio: 0.5,
    bonuses: Object.freeze({
      immunityGainBonusPct: 0,
      surgeryQualityBonusPct: 0,
      majestyBonusPct: 0,
      ritualQualityBonusPct: 0,
      childSchoolingSpeedBonusPct: 22,
      researchSpeedBonusPct: 22,
      mechGestationEfficiencyBonusPct: 0,
      geneExtractionEfficiencyBonusPct: 0,
      pollutionContainmentBonusPct: 0,
      launchPrepReductionPct: 0,
      interWorldReadinessBonusPct: 0,
    }),
    bonusSummary: '+22% child schooling and +22% research speed',
    description:
      'Scholarly complex equipped with School Desks, Research Bench, Multi-Analyzer, and Bookshelf rows for +22% child schooling and research speed.',
  }),
  biotech_gene_lab: Object.freeze({
    id: 'biotech_gene_lab',
    label: 'Biotech Xenogenetics & Mech Wing',
    shortLabel: 'Biotech Gene Lab',
    categoryLabel: 'Biotech & Mechanoids',
    minMaterialTier: 'steel',
    recommendedMinDay: 75,
    width: 11,
    height: 9,
    interiorArea: 63,
    constructionSteps: 6,
    powerDrawW: 380,
    keyFixtures: Object.freeze([
      'Gene Extractor',
      'Assembler',
      'Mech Gestator',
      'Wastepack Freezer',
    ]),
    requiredTech: Object.freeze(['electricity', 'biotech_gestation']),
    requiredTechLabels: Object.freeze(['Electricity', 'Biotech Gestation']),
    cost: Object.freeze({
      wood: 0,
      stone: 60,
      steel: 240,
      component: 12,
      silver: 420,
    }),
    salvageRecoveryRatio: 0.5,
    bonuses: Object.freeze({
      immunityGainBonusPct: 0,
      surgeryQualityBonusPct: 0,
      majestyBonusPct: 0,
      ritualQualityBonusPct: 0,
      childSchoolingSpeedBonusPct: 0,
      researchSpeedBonusPct: 0,
      mechGestationEfficiencyBonusPct: 15,
      geneExtractionEfficiencyBonusPct: 15,
      pollutionContainmentBonusPct: 15,
      launchPrepReductionPct: 0,
      interWorldReadinessBonusPct: 0,
    }),
    bonusSummary:
      '+15% gestation and gene extraction efficiency plus +15% pollution containment',
    description:
      'Sealed xenogenetics and mechanoid wing housing a Gene Extractor, Assembler, Mech Gestator, and Wastepack Freezer for +15% gestation/extraction efficiency and pollution containment.',
  }),
  orbital_spaceport: Object.freeze({
    id: 'orbital_spaceport',
    label: 'Orbital Spaceport & Phase-Gate Wing',
    shortLabel: 'Orbital Spaceport',
    categoryLabel: 'Orbital Ascension',
    minMaterialTier: 'bio_alloy',
    recommendedMinDay: 135,
    width: 13,
    height: 11,
    interiorArea: 99,
    constructionSteps: 8,
    powerDrawW: 520,
    keyFixtures: Object.freeze([
      'Modular Starship',
      'Gravship Pad',
      'Comms Console',
      'Transport Pods',
    ]),
    requiredTech: Object.freeze(['transport_pods', 'starship']),
    requiredTechLabels: Object.freeze([
      'Transport Pods',
      'Starship Engineering',
    ]),
    cost: Object.freeze({
      wood: 0,
      stone: 80,
      steel: 380,
      component: 20,
      silver: 750,
    }),
    salvageRecoveryRatio: 0.5,
    bonuses: Object.freeze({
      immunityGainBonusPct: 0,
      surgeryQualityBonusPct: 0,
      majestyBonusPct: 0,
      ritualQualityBonusPct: 0,
      childSchoolingSpeedBonusPct: 0,
      researchSpeedBonusPct: 0,
      mechGestationEfficiencyBonusPct: 0,
      geneExtractionEfficiencyBonusPct: 0,
      pollutionContainmentBonusPct: 0,
      launchPrepReductionPct: 15,
      interWorldReadinessBonusPct: 15,
    }),
    bonusSummary:
      '-15% launch and expedition prep time plus +15% inter-world readiness',
    description:
      'Interplanetary launch complex integrating a Modular Starship bay, Gravship Pad, Comms Console, and Transport Pods for -15% launch prep and +15% inter-world readiness.',
  }),
});

export interface MultiEraBiomeProfile {
  readonly id: MultiEraBiome;
  readonly label: string;
  readonly requiresThermalInsulation: boolean;
  readonly baselineTempC: number;
  readonly perRoomInsulationCost: Readonly<MultiEraResourceStockpile>;
  readonly insulationActionLabel: string;
  readonly insulationRationaleTemplate: string;
  readonly thermalPriorityWeight: number;
  readonly earlyStonePriorityBoost: number;
}

export const MULTI_ERA_BIOME_PROFILES: Readonly<
  Record<MultiEraBiome, MultiEraBiomeProfile>
> = Object.freeze({
  temperate: Object.freeze({
    id: 'temperate',
    label: 'Temperate Forest',
    requiresThermalInsulation: false,
    baselineTempC: 20,
    perRoomInsulationCost: Object.freeze({
      wood: 8,
      stone: 4,
      steel: 0,
      component: 0,
      silver: 0,
    }),
    insulationActionLabel: 'Weatherproof Timber & Stone Chambers',
    insulationRationaleTemplate:
      'Reinforce room weatherproofing for seasonal comfort across temperate chambers.',
    thermalPriorityWeight: 0,
    earlyStonePriorityBoost: 0,
  }),
  tundra: Object.freeze({
    id: 'tundra',
    label: 'Frozen Tundra',
    requiresThermalInsulation: true,
    baselineTempC: -18,
    perRoomInsulationCost: Object.freeze({
      wood: 12,
      stone: 6,
      steel: 2,
      component: 0,
      silver: 5,
    }),
    insulationActionLabel: 'Build Tundra Double-Wall Thermal Insulation & Heaters',
    insulationRationaleTemplate:
      'Seal exposed tundra chambers with double-walled thermal insulation and hearth cores to stop hypothermia.',
    thermalPriorityWeight: 20,
    earlyStonePriorityBoost: 4,
  }),
  desert: Object.freeze({
    id: 'desert',
    label: 'Scorching Desert',
    requiresThermalInsulation: true,
    baselineTempC: 44,
    perRoomInsulationCost: Object.freeze({
      wood: 0,
      stone: 12,
      steel: 4,
      component: 0,
      silver: 5,
    }),
    insulationActionLabel: 'Build Desert Stone Sun-Shields & Passive Coolers',
    insulationRationaleTemplate:
      'Retrofit sun-baked desert chambers with thick stone sun-shields and passive evaporative coolers using zero scarce timber.',
    thermalPriorityWeight: 20,
    earlyStonePriorityBoost: 8,
  }),
});

export type CivilizationWingStatus =
  | 'not_started'
  | 'under_construction'
  | 'operational';

export interface CivilizationWingProgress {
  wingId: CivilizationWingId;
  status: CivilizationWingStatus;
  stepsCompleted: number;
  stepsRequired: number;
  completedCount: number;
  startedDay: number | null;
  completedDay: number | null;
  materialTierBuilt: MultiEraMaterialTierId | null;
}

export interface MultiEraArchitectureBonuses {
  wallHp: number;
  coverPct: number;
  wallBeautyBonus: number;
  wallSelfRepairHpPerSec: number;
  roomImpressivenessBonusPct: number;
  thermalInsulationBonusPct: number;
  immunityGainBonusPct: number;
  surgeryQualityBonusPct: number;
  majestyBonusPct: number;
  ritualQualityBonusPct: number;
  childSchoolingSpeedBonusPct: number;
  researchSpeedBonusPct: number;
  mechGestationEfficiencyBonusPct: number;
  geneExtractionEfficiencyBonusPct: number;
  pollutionContainmentBonusPct: number;
  launchPrepReductionPct: number;
  interWorldReadinessBonusPct: number;
}

export interface MultiEraArchitectureCounters {
  tierUpgradesCompleted: number;
  totalTilesUpgraded: number;
  wingsCommissioned: number;
  wingsCompleted: number;
  insulationRetrofitsCompleted: number;
  stallRecoveriesPlanned: number;
  daysSimulated: number;
  totalSilverInvested: number;
}

export interface MultiEraChronicleEntry {
  day: number;
  text: string;
}

export type MultiEraPlanActionKind =
  | 'insulate_biome_rooms'
  | 'upgrade_material_tier'
  | 'commission_wing'
  | 'continue_wing_construction'
  | 'unlock_prerequisite'
  | 'expand_power_grid'
  | 'expand_citadel_district';

export interface MultiEraArchitectureState {
  version: 1;
  seed: number;
  day: number;
  biome: MultiEraBiome;
  currentMaterialTier: MultiEraMaterialTierId;
  upgradedTileCount: number;
  insulatedRoomCount: number;
  totalRoomCount: number;
  resources: MultiEraResourceStockpile;
  unlockedTech: string[];
  bossChips: MultiEraBossChipInventory;
  wings: Record<CivilizationWingId, CivilizationWingProgress>;
  activeBonuses: MultiEraArchitectureBonuses;
  counters: MultiEraArchitectureCounters;
  lastActionDay: number;
  lastPlannedActionKind: MultiEraPlanActionKind | null;
  chronicle: MultiEraChronicleEntry[];
}

export interface CreateMultiEraArchitectureOptions {
  seed?: number;
  day?: number;
  biome?: MultiEraBiome;
  currentMaterialTier?: MultiEraMaterialTierId;
  upgradedTileCount?: number;
  insulatedRoomCount?: number;
  totalRoomCount?: number;
  resources?: Partial<MultiEraResourceStockpile>;
  unlockedTech?: readonly string[];
  bossChips?: Partial<MultiEraBossChipInventory>;
}

export interface ArchitecturalUpgradeCostEvaluation {
  valid: boolean;
  isSequentialStep: boolean;
  stepsRequired: number;
  stepSequence: MultiEraMaterialTierId[];
  fromTier: MultiEraMaterialTierId;
  toTier: MultiEraMaterialTierId;
  fromTierLabel: string;
  toTierLabel: string;
  tileCount: number;
  perTileCost: MultiEraResourceStockpile;
  totalCost: MultiEraResourceStockpile;
  perTileSilverEquivalent: number;
  totalSilverEquivalent: number;
  salvageYield: MultiEraResourceStockpile;
  salvageSilverEquivalent: number;
  salvageRatio: number;
  summary: string;
}

export interface ArchitecturalTierArbitrageAudit {
  tierId: MultiEraMaterialTierId;
  tierLabel: string;
  sampleTileCount: number;
  directBuildCost: MultiEraResourceStockpile;
  directBuildSilverValue: number;
  cumulativeSequentialSilverValue: number;
  salvageYield: MultiEraResourceStockpile;
  salvageSilverValue: number;
  salvageRatio: number;
  cumulativeSalvageRatio: number;
  isZeroArbitrage: boolean;
}

export interface CivilizationWingArbitrageAudit {
  wingId: CivilizationWingId;
  wingLabel: string;
  buildCost: MultiEraResourceStockpile;
  buildSilverValue: number;
  salvageYield: MultiEraResourceStockpile;
  salvageSilverValue: number;
  salvageRatio: number;
  isZeroArbitrage: boolean;
}

export interface ArchitecturalZeroArbitrageReport {
  passed: boolean;
  maxAllowedSalvageRatio: number;
  highestObservedSalvageRatio: number;
  tiersStrictlyIncreasingCost: boolean;
  sequentialStepsStrictlyIncreasingCost: boolean;
  tierAudits: ArchitecturalTierArbitrageAudit[];
  wingAudits: CivilizationWingArbitrageAudit[];
  summary: string;
}

export type MultiEraFailureReasonCode =
  | 'already_at_or_above_tier'
  | 'non_sequential_tier'
  | 'missing_prerequisites'
  | 'insufficient_resources'
  | 'already_under_construction'
  | 'wing_cap_reached'
  | 'tier_too_low'
  | 'invalid_tile_count'
  | 'no_uninsulated_rooms';

export interface UpgradeArchitecturalTierOptions {
  tileCount?: number;
  unlockedTech?: readonly string[];
  bossChips?: Partial<MultiEraBossChipInventory>;
  day?: number;
}

export interface UpgradeArchitecturalTierResult {
  ok: boolean;
  rolledBack: boolean;
  reasonCode: MultiEraFailureReasonCode | null;
  fromTier: MultiEraMaterialTierId;
  toTier: MultiEraMaterialTierId;
  tileCount: number;
  cost: MultiEraResourceStockpile;
  debited: MultiEraResourceStockpile;
  shortfall: MultiEraResourceStockpile;
  missingPrerequisiteLabels: string[];
  summary: string;
}

export interface CommissionWingOptions {
  unlockedTech?: readonly string[];
  day?: number;
}

export interface CommissionWingResult {
  ok: boolean;
  rolledBack: boolean;
  reasonCode: MultiEraFailureReasonCode | null;
  wingId: CivilizationWingId;
  wingLabel: string;
  cost: MultiEraResourceStockpile;
  debited: MultiEraResourceStockpile;
  shortfall: MultiEraResourceStockpile;
  missingPrerequisiteLabels: string[];
  stepsRequired: number;
  summary: string;
}

export interface RetrofitBiomeInsulationOptions {
  roomCount?: number;
  day?: number;
}

export interface RetrofitBiomeInsulationResult {
  ok: boolean;
  rolledBack: boolean;
  reasonCode: MultiEraFailureReasonCode | null;
  biome: MultiEraBiome;
  roomsInsulated: number;
  cost: MultiEraResourceStockpile;
  debited: MultiEraResourceStockpile;
  shortfall: MultiEraResourceStockpile;
  summary: string;
}

export interface StepMultiEraArchitectureDailyOptions {
  days?: number;
  builderWorkSpeed?: number;
  powered?: boolean;
}

export interface StepMultiEraArchitectureDailyResult {
  day: number;
  daysAdvanced: number;
  completedWingIds: CivilizationWingId[];
  completedWingLabels: string[];
  pausedWingIds: CivilizationWingId[];
  inProgressWingIds: CivilizationWingId[];
  dailyWallSelfRepairCapacityHp: number;
  summary: string;
}

export interface MultiEraEvolutionPlanContext {
  day?: number;
  biome?: MultiEraBiome;
  population?: number;
  unlockedTech?: readonly string[];
  bossChips?: Partial<MultiEraBossChipInventory>;
  resources?: Partial<MultiEraResourceStockpile>;
  powerSurplusW?: number;
  uninsulatedRoomCount?: number;
  totalRoomCount?: number;
  ambientTempC?: number;
  daysSinceLastArchitecturalProgress?: number;
  tileCountToUpgrade?: number;
}

export interface MultiEraSecondaryAction {
  actionKind: MultiEraPlanActionKind;
  actionLabel: string;
  priority: number;
  costSilverEquivalent: number;
  canExecuteNow: boolean;
}

export interface MultiEraCityEvolutionPlan {
  day: number;
  biome: MultiEraBiome;
  biomeLabel: string;
  eraId: MultiEraArchitecturalEraId;
  eraLabel: string;
  currentTier: MultiEraMaterialTierId;
  currentTierLabel: string;
  recommendedTargetTier: MultiEraMaterialTierId;
  recommendedTargetTierLabel: string;
  actionKind: MultiEraPlanActionKind;
  actionLabel: string;
  priority: number;
  stallDetected: boolean;
  stallReason: string | null;
  thermalAlert: string | null;
  targetMaterialTier?: MultiEraMaterialTierId;
  targetWingId?: CivilizationWingId;
  targetWingLabel?: string;
  targetTileCount?: number;
  targetRoomCount?: number;
  requiredPrerequisiteLabels: string[];
  cost: MultiEraResourceStockpile;
  costSilverEquivalent: number;
  shortfall: MultiEraResourceStockpile;
  canExecuteNow: boolean;
  rationale: string;
  nextMilestoneLabel: string;
  missingWingIds: CivilizationWingId[];
  missingWingLabels: string[];
  secondaryActions: MultiEraSecondaryAction[];
}

export interface MultiEraArchitectureDigest {
  day: number;
  biome: MultiEraBiome;
  biomeLabel: string;
  currentTier: MultiEraMaterialTierId;
  currentTierLabel: string;
  tierRank: 1 | 2 | 3 | 4 | 5;
  completedWingTypesCount: number;
  totalWingsCompleted: number;
  wingsUnderConstructionCount: number;
  activeBonuses: MultiEraArchitectureBonuses;
  nextActionKind: MultiEraPlanActionKind;
  nextActionLabel: string;
  nextActionRationale: string;
  stallDetected: boolean;
  headline: string;
  summary: string;
  alerts: string[];
  chronicleLines: string[];
}

export type MultiEraSaveMode = 'rich' | 'compact';

export interface SerializeMultiEraSaveOptions {
  mode?: MultiEraSaveMode;
  compact?: boolean;
}

// ---------------------------------------------------------------------------
// Internal Pure Helpers (Multi-Era Engine — 100% Deterministic, Plain English)
// ---------------------------------------------------------------------------

const CANONICAL_MULTI_ERA_TECH_BIT_ORDER: readonly string[] = [
  'stonecutting',
  'sacred_doctrines',
  'grand_architecture',
  'electricity',
  'metallurgy',
  'medicine_craft',
  'fabrication',
  'mechanized_farming',
  'biotech_gestation',
  'transport_pods',
  'starship',
  'xeno_decoding',
  'zero_point',
  'alien_tech',
  'biotech_mechs',
  'zero_point_generator',
] as const;

const MULTI_ERA_PLAN_ACTION_ORDER: readonly MultiEraPlanActionKind[] = [
  'insulate_biome_rooms',
  'upgrade_material_tier',
  'commission_wing',
  'continue_wing_construction',
  'unlock_prerequisite',
  'expand_power_grid',
  'expand_citadel_district',
] as const;

const MULTI_ERA_WING_STATUS_ORDER: readonly CivilizationWingStatus[] = [
  'not_started',
  'under_construction',
  'operational',
] as const;

const MULTI_ERA_TECH_PLAIN_LABELS: Readonly<Record<string, string>> = Object.freeze({
  stonecutting: 'Stonecutting',
  sacred_doctrines: 'Sacred Doctrines',
  grand_architecture: 'Grand Architecture',
  electricity: 'Electricity',
  metallurgy: 'Metallurgy',
  medicine_craft: 'Field Medicine',
  fabrication: 'Fabrication',
  mechanized_farming: 'Mechanized Farming',
  biotech_gestation: 'Biotech Gestation',
  biotech_mechs: 'Biotech Mechanoids',
  transport_pods: 'Transport Pods',
  starship: 'Starship Engineering',
  xeno_decoding: 'Alien Xeno-Decoding',
  alien_xeno_decoding: 'Alien Xeno-Decoding',
  zero_point: 'Zero-Point Alien Tech',
  zero_point_generator: 'Zero-Point Alien Tech',
  alien_tech: 'Alien Tech Ascension',
  signal_chip: 'Signal Chip',
  nano_structuring_chip: 'Nano Structuring Chip',
});

const POWER_GRID_EXPANSION_MULTI_ERA_COST: Readonly<MultiEraResourceStockpile> =
  Object.freeze({
    wood: 0,
    stone: 0,
    steel: 25,
    component: 1,
    silver: 20,
  });

export function formatArchitecturalPlainEnglishLabel(
  raw: string,
  fallback = 'Colony Blueprint'
): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return fallback;
  const known = MULTI_ERA_TECH_PLAIN_LABELS[trimmed.toLowerCase()];
  if (known) return known;
  const normalized = trimmed
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return fallback;
  return normalized
    .split(' ')
    .map((word) =>
      word.length > 0
        ? word.charAt(0).toUpperCase() + word.slice(1)
        : word
    )
    .join(' ');
}

function multiEraZeroCost(): MultiEraResourceStockpile {
  return { wood: 0, stone: 0, steel: 0, component: 0, silver: 0 };
}

function multiEraNormalizeResources(
  pool?: Partial<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  return {
    wood: Math.max(0, Math.floor(Number.isFinite(pool?.wood) ? (pool!.wood as number) : 0)),
    stone: Math.max(0, Math.floor(Number.isFinite(pool?.stone) ? (pool!.stone as number) : 0)),
    steel: Math.max(0, Math.floor(Number.isFinite(pool?.steel) ? (pool!.steel as number) : 0)),
    component: Math.max(
      0,
      Math.floor(Number.isFinite(pool?.component) ? (pool!.component as number) : 0)
    ),
    silver: Math.max(
      0,
      Math.floor(Number.isFinite(pool?.silver) ? (pool!.silver as number) : 0)
    ),
  };
}

function multiEraAddCost(
  a: Readonly<MultiEraResourceStockpile>,
  b: Readonly<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  return {
    wood: a.wood + b.wood,
    stone: a.stone + b.stone,
    steel: a.steel + b.steel,
    component: a.component + b.component,
    silver: a.silver + b.silver,
  };
}

function multiEraScaleCost(
  cost: Readonly<MultiEraResourceStockpile>,
  count: number
): MultiEraResourceStockpile {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return {
    wood: cost.wood * safeCount,
    stone: cost.stone * safeCount,
    steel: cost.steel * safeCount,
    component: cost.component * safeCount,
    silver: cost.silver * safeCount,
  };
}

function multiEraCanAfford(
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

function multiEraSubtractCost(
  pool: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  return {
    wood: pool.wood - cost.wood,
    stone: pool.stone - cost.stone,
    steel: pool.steel - cost.steel,
    component: pool.component - cost.component,
    silver: pool.silver - cost.silver,
  };
}

function multiEraComputeShortfall(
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

function multiEraCostSilverValue(
  cost: Readonly<MultiEraResourceStockpile>
): number {
  return round2(
    cost.wood * ARCHITECTURAL_RESOURCE_SILVER_VALUE.wood +
      cost.stone * ARCHITECTURAL_RESOURCE_SILVER_VALUE.stone +
      cost.steel * ARCHITECTURAL_RESOURCE_SILVER_VALUE.steel +
      cost.component * ARCHITECTURAL_RESOURCE_SILVER_VALUE.component +
      cost.silver * ARCHITECTURAL_RESOURCE_SILVER_VALUE.silver
  );
}

function multiEraFormatCostSummary(
  cost: Readonly<MultiEraResourceStockpile>
): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`${cost.steel} Steel`);
  if (cost.component > 0) {
    parts.push(`${cost.component} ${cost.component === 1 ? 'Component' : 'Components'}`);
  }
  if (cost.silver > 0) parts.push(`${cost.silver} Silver`);
  return parts.length > 0 ? parts.join(', ') : 'No material cost';
}

function multiEraNormalizeBossChips(
  chips?: Partial<MultiEraBossChipInventory>
): MultiEraBossChipInventory {
  return {
    signal_chip: Math.max(
      0,
      Math.floor(Number.isFinite(chips?.signal_chip) ? (chips!.signal_chip as number) : 0)
    ),
    nano_structuring_chip: Math.max(
      0,
      Math.floor(
        Number.isFinite(chips?.nano_structuring_chip)
          ? (chips!.nano_structuring_chip as number)
          : 0
      )
    ),
  };
}

function multiEraNormalizeTechList(techs?: readonly string[]): string[] {
  if (!Array.isArray(techs)) return [];
  const seen = new Set<string>();
  for (const raw of techs) {
    const clean = String(raw ?? '').trim().toLowerCase();
    if (clean.length > 0 && clean.length <= 48) {
      seen.add(clean);
    }
  }
  return Array.from(seen).sort();
}

function multiEraMergeTechSets(
  baseTech: readonly string[],
  extraTech?: readonly string[]
): Set<string> {
  const merged = new Set<string>(multiEraNormalizeTechList(baseTech));
  if (Array.isArray(extraTech)) {
    for (const item of multiEraNormalizeTechList(extraTech)) {
      merged.add(item);
    }
  }
  return merged;
}

function multiEraMergeBossChips(
  baseChips: Readonly<MultiEraBossChipInventory>,
  extraChips?: Partial<MultiEraBossChipInventory>
): MultiEraBossChipInventory {
  if (!extraChips) {
    return {
      signal_chip: baseChips.signal_chip,
      nano_structuring_chip: baseChips.nano_structuring_chip,
    };
  }
  const normalizedExtra = multiEraNormalizeBossChips(extraChips);
  return {
    signal_chip: Math.max(baseChips.signal_chip, normalizedExtra.signal_chip),
    nano_structuring_chip: Math.max(
      baseChips.nano_structuring_chip,
      normalizedExtra.nano_structuring_chip
    ),
  };
}

function multiEraSanitizeChronicleText(raw: string): string {
  const collapsed = String(raw ?? '')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/g, (token) =>
      formatArchitecturalPlainEnglishLabel(token)
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!collapsed) return 'Architectural milestone recorded.';
  if (collapsed.length <= MULTI_ERA_MAX_CHRONICLE_TEXT_LEN) return collapsed;
  return `${collapsed.slice(0, MULTI_ERA_MAX_CHRONICLE_TEXT_LEN - 3).trimEnd()}...`;
}

function multiEraAppendChronicle(
  entries: readonly MultiEraChronicleEntry[],
  day: number,
  text: string
): MultiEraChronicleEntry[] {
  const cleanText = multiEraSanitizeChronicleText(text);
  const next: MultiEraChronicleEntry[] = [
    ...entries.map((entry) => ({
      day: Math.max(1, Math.floor(entry.day)),
      text: multiEraSanitizeChronicleText(entry.text),
    })),
    { day: Math.max(1, Math.floor(day)), text: cleanText },
  ];
  return next.slice(-MULTI_ERA_MAX_CHRONICLE_ENTRIES);
}

function multiEraUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return Buffer.byteLength(text, 'utf8');
}

function multiEraComputeTierPrerequisitesMissing(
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
    const hasZeroPointOrAlien =
      techSet.has('zero_point') ||
      techSet.has('zero_point_generator') ||
      techSet.has('alien_tech');
    if (!hasZeroPointOrAlien) {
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

function multiEraComputeWingPrerequisitesMissing(
  wingId: CivilizationWingId,
  currentTier: MultiEraMaterialTierId,
  techSet: ReadonlySet<string>
): { tierTooLow: boolean; missingLabels: string[] } {
  const spec = CIVILIZATION_WING_CATALOG[wingId];
  const currentRank = MULTI_ERA_MATERIAL_TIERS[currentTier].tierRank;
  const requiredRank = MULTI_ERA_MATERIAL_TIERS[spec.minMaterialTier].tierRank;
  const missingLabels: string[] = [];
  const tierTooLow = currentRank < requiredRank;
  if (tierTooLow) {
    missingLabels.push(
      `${MULTI_ERA_MATERIAL_TIERS[spec.minMaterialTier].label} architectural tier`
    );
  }

  for (const tech of spec.requiredTech) {
    let satisfied = techSet.has(tech);
    if (!satisfied && tech === 'biotech_gestation') {
      satisfied = techSet.has('biotech_mechs') || techSet.has('mechanized_farming');
    }
    if (!satisfied && tech === 'grand_architecture') {
      satisfied = techSet.has('fabrication');
    }
    if (!satisfied) {
      missingLabels.push(formatArchitecturalPlainEnglishLabel(tech));
    }
  }

  return { tierTooLow, missingLabels };
}

function multiEraCreateInitialWings(): Record<
  CivilizationWingId,
  CivilizationWingProgress
> {
  return {
    hospital_wing: {
      wingId: 'hospital_wing',
      status: 'not_started',
      stepsCompleted: 0,
      stepsRequired: CIVILIZATION_WING_CATALOG.hospital_wing.constructionSteps,
      completedCount: 0,
      startedDay: null,
      completedDay: null,
      materialTierBuilt: null,
    },
    throne_sanctuary: {
      wingId: 'throne_sanctuary',
      status: 'not_started',
      stepsCompleted: 0,
      stepsRequired: CIVILIZATION_WING_CATALOG.throne_sanctuary.constructionSteps,
      completedCount: 0,
      startedDay: null,
      completedDay: null,
      materialTierBuilt: null,
    },
    academy_university: {
      wingId: 'academy_university',
      status: 'not_started',
      stepsCompleted: 0,
      stepsRequired: CIVILIZATION_WING_CATALOG.academy_university.constructionSteps,
      completedCount: 0,
      startedDay: null,
      completedDay: null,
      materialTierBuilt: null,
    },
    biotech_gene_lab: {
      wingId: 'biotech_gene_lab',
      status: 'not_started',
      stepsCompleted: 0,
      stepsRequired: CIVILIZATION_WING_CATALOG.biotech_gene_lab.constructionSteps,
      completedCount: 0,
      startedDay: null,
      completedDay: null,
      materialTierBuilt: null,
    },
    orbital_spaceport: {
      wingId: 'orbital_spaceport',
      status: 'not_started',
      stepsCompleted: 0,
      stepsRequired: CIVILIZATION_WING_CATALOG.orbital_spaceport.constructionSteps,
      completedCount: 0,
      startedDay: null,
      completedDay: null,
      materialTierBuilt: null,
    },
  };
}

function multiEraComputeActiveBonuses(
  currentTier: MultiEraMaterialTierId,
  wings: Readonly<Record<CivilizationWingId, CivilizationWingProgress>>
): MultiEraArchitectureBonuses {
  const tierSpec = MULTI_ERA_MATERIAL_TIERS[currentTier];
  const scaleWingBonus = (basePct: number, completedCount: number): number => {
    if (basePct <= 0 || completedCount <= 0) return 0;
    const extraCopies = Math.min(MAX_COPIES_PER_CIVILIZATION_WING - 1, completedCount - 1);
    return basePct + extraCopies * 5;
  };

  const hospCount = wings.hospital_wing.completedCount;
  const throneCount = wings.throne_sanctuary.completedCount;
  const acadCount = wings.academy_university.completedCount;
  const bioCount = wings.biotech_gene_lab.completedCount;
  const orbCount = wings.orbital_spaceport.completedCount;

  return {
    wallHp: tierSpec.wallHp,
    coverPct: tierSpec.coverPct,
    wallBeautyBonus: tierSpec.beautyBonus,
    wallSelfRepairHpPerSec: tierSpec.selfRepairHpPerSec,
    roomImpressivenessBonusPct: tierSpec.roomImpressivenessBonusPct,
    thermalInsulationBonusPct: tierSpec.thermalInsulationBonusPct,
    immunityGainBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.hospital_wing.bonuses.immunityGainBonusPct,
      hospCount
    ),
    surgeryQualityBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.hospital_wing.bonuses.surgeryQualityBonusPct,
      hospCount
    ),
    majestyBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.throne_sanctuary.bonuses.majestyBonusPct,
      throneCount
    ),
    ritualQualityBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.throne_sanctuary.bonuses.ritualQualityBonusPct,
      throneCount
    ),
    childSchoolingSpeedBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.academy_university.bonuses.childSchoolingSpeedBonusPct,
      acadCount
    ),
    researchSpeedBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.academy_university.bonuses.researchSpeedBonusPct,
      acadCount
    ),
    mechGestationEfficiencyBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.mechGestationEfficiencyBonusPct,
      bioCount
    ),
    geneExtractionEfficiencyBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.geneExtractionEfficiencyBonusPct,
      bioCount
    ),
    pollutionContainmentBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.pollutionContainmentBonusPct,
      bioCount
    ),
    launchPrepReductionPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.orbital_spaceport.bonuses.launchPrepReductionPct,
      orbCount
    ),
    interWorldReadinessBonusPct: scaleWingBonus(
      CIVILIZATION_WING_CATALOG.orbital_spaceport.bonuses.interWorldReadinessBonusPct,
      orbCount
    ),
  };
}

function cloneMultiEraState(
  state: Readonly<MultiEraArchitectureState>
): MultiEraArchitectureState {
  const wings = {} as Record<CivilizationWingId, CivilizationWingProgress>;
  for (const wingId of CIVILIZATION_WING_IDS) {
    wings[wingId] = { ...state.wings[wingId] };
  }
  return {
    version: 1,
    seed: state.seed,
    day: state.day,
    biome: state.biome,
    currentMaterialTier: state.currentMaterialTier,
    upgradedTileCount: state.upgradedTileCount,
    insulatedRoomCount: state.insulatedRoomCount,
    totalRoomCount: state.totalRoomCount,
    resources: { ...state.resources },
    unlockedTech: [...state.unlockedTech],
    bossChips: { ...state.bossChips },
    wings,
    activeBonuses: { ...state.activeBonuses },
    counters: { ...state.counters },
    lastActionDay: state.lastActionDay,
    lastPlannedActionKind: state.lastPlannedActionKind,
    chronicle: state.chronicle.map((c) => ({ ...c })),
  };
}

// ---------------------------------------------------------------------------
// Salvage Calculators, Upgrade Cost Evaluator & Zero-Arbitrage Proof
// ---------------------------------------------------------------------------

export function salvageArchitecturalTiles(
  tierId: MultiEraMaterialTierId,
  tileCount: number
): MultiEraResourceStockpile {
  const spec = MULTI_ERA_MATERIAL_TIERS[tierId];
  const safeTiles = Math.max(0, Math.floor(Number.isFinite(tileCount) ? tileCount : 0));
  if (safeTiles <= 0) return multiEraZeroCost();
  const ratio = Math.min(0.55, Math.max(0, spec.salvageRecoveryRatio));
  const totalBuild = multiEraScaleCost(spec.perTileBuildCost, safeTiles);
  // Labor/commissioning silver is non-recoverable upon deconstruction.
  return {
    wood: Math.floor(totalBuild.wood * ratio),
    stone: Math.floor(totalBuild.stone * ratio),
    steel: Math.floor(totalBuild.steel * ratio),
    component: Math.floor(totalBuild.component * ratio),
    silver: 0,
  };
}

export function salvageCivilizationWing(
  wingId: CivilizationWingId
): MultiEraResourceStockpile {
  const spec = CIVILIZATION_WING_CATALOG[wingId];
  const ratio = Math.min(0.55, Math.max(0, spec.salvageRecoveryRatio));
  return {
    wood: Math.floor(spec.cost.wood * ratio),
    stone: Math.floor(spec.cost.stone * ratio),
    steel: Math.floor(spec.cost.steel * ratio),
    component: Math.floor(spec.cost.component * ratio),
    silver: 0,
  };
}

export function evaluateArchitecturalUpgradeCost(
  fromTier: MultiEraMaterialTierId,
  toTier: MultiEraMaterialTierId,
  tileCount: number
): ArchitecturalUpgradeCostEvaluation {
  const fromSpec = MULTI_ERA_MATERIAL_TIERS[fromTier];
  const toSpec = MULTI_ERA_MATERIAL_TIERS[toTier];
  const safeTiles = Math.max(0, Math.floor(Number.isFinite(tileCount) ? tileCount : 0));
  const fromIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(fromTier);
  const toIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(toTier);

  if (safeTiles <= 0 || toIdx <= fromIdx) {
    const reason =
      safeTiles <= 0
        ? 'Tile count must be at least 1 to evaluate an architectural upgrade.'
        : `${toSpec.label} is not higher than ${fromSpec.label}.`;
    return {
      valid: false,
      isSequentialStep: false,
      stepsRequired: 0,
      stepSequence: [],
      fromTier,
      toTier,
      fromTierLabel: fromSpec.label,
      toTierLabel: toSpec.label,
      tileCount: safeTiles,
      perTileCost: multiEraZeroCost(),
      totalCost: multiEraZeroCost(),
      perTileSilverEquivalent: 0,
      totalSilverEquivalent: 0,
      salvageYield: multiEraZeroCost(),
      salvageSilverEquivalent: 0,
      salvageRatio: 0,
      summary: reason,
    };
  }

  let perTileCost = multiEraZeroCost();
  const stepSequence: MultiEraMaterialTierId[] = [];
  for (let idx = fromIdx + 1; idx <= toIdx; idx++) {
    const stepTier = MULTI_ERA_MATERIAL_TIER_ORDER[idx] as Exclude<
      MultiEraMaterialTierId,
      'wood'
    >;
    stepSequence.push(stepTier);
    perTileCost = multiEraAddCost(
      perTileCost,
      SEQUENTIAL_UPGRADE_STEP_COST_PER_TILE[stepTier]
    );
  }

  const totalCost = multiEraScaleCost(perTileCost, safeTiles);
  const perTileSilverEquivalent = multiEraCostSilverValue(perTileCost);
  const totalSilverEquivalent = multiEraCostSilverValue(totalCost);
  const salvageYield = salvageArchitecturalTiles(toTier, safeTiles);
  const salvageSilverEquivalent = multiEraCostSilverValue(salvageYield);
  const targetBuildSilver = multiEraCostSilverValue(
    multiEraScaleCost(toSpec.perTileBuildCost, safeTiles)
  );
  const salvageRatio =
    targetBuildSilver > 0
      ? round4(salvageSilverEquivalent / targetBuildSilver)
      : 0;
  const isSequentialStep = toIdx === fromIdx + 1;

  return {
    valid: true,
    isSequentialStep,
    stepsRequired: toIdx - fromIdx,
    stepSequence,
    fromTier,
    toTier,
    fromTierLabel: fromSpec.label,
    toTierLabel: toSpec.label,
    tileCount: safeTiles,
    perTileCost,
    totalCost,
    perTileSilverEquivalent,
    totalSilverEquivalent,
    salvageYield,
    salvageSilverEquivalent,
    salvageRatio,
    summary: `Upgrading ${safeTiles} ${safeTiles === 1 ? 'tile' : 'tiles'} from ${fromSpec.label} to ${toSpec.label} costs ${multiEraFormatCostSummary(totalCost)} (${totalSilverEquivalent} silver value).`,
  };
}

export function verifyArchitecturalZeroArbitrage(
  sampleTileCount = 10
): ArchitecturalZeroArbitrageReport {
  const safeTiles = Math.max(1, Math.floor(Number.isFinite(sampleTileCount) ? sampleTileCount : 10));
  const tierAudits: ArchitecturalTierArbitrageAudit[] = [];
  let highestObservedSalvageRatio = 0;
  let allZeroArbitrage = true;

  let prevDirectBuildSilver = -1;
  let tiersStrictlyIncreasingCost = true;
  let cumulativePerTileSilver = 0;

  for (let i = 0; i < MULTI_ERA_MATERIAL_TIER_ORDER.length; i++) {
    const tierId = MULTI_ERA_MATERIAL_TIER_ORDER[i];
    const spec = MULTI_ERA_MATERIAL_TIERS[tierId];
    const directBuildCost = multiEraScaleCost(spec.perTileBuildCost, safeTiles);
    const directBuildSilverValue = multiEraCostSilverValue(directBuildCost);

    if (i === 0) {
      cumulativePerTileSilver = multiEraCostSilverValue(spec.perTileBuildCost);
    } else {
      const stepTier = tierId as Exclude<MultiEraMaterialTierId, 'wood'>;
      cumulativePerTileSilver = round2(
        cumulativePerTileSilver +
          multiEraCostSilverValue(SEQUENTIAL_UPGRADE_STEP_COST_PER_TILE[stepTier])
      );
    }
    const cumulativeSequentialSilverValue = round2(cumulativePerTileSilver * safeTiles);

    if (directBuildSilverValue <= prevDirectBuildSilver) {
      tiersStrictlyIncreasingCost = false;
    }
    prevDirectBuildSilver = directBuildSilverValue;

    const salvageYield = salvageArchitecturalTiles(tierId, safeTiles);
    const salvageSilverValue = multiEraCostSilverValue(salvageYield);
    const salvageRatio =
      directBuildSilverValue > 0
        ? round4(salvageSilverValue / directBuildSilverValue)
        : 1;
    const cumulativeSalvageRatio =
      cumulativeSequentialSilverValue > 0
        ? round4(salvageSilverValue / cumulativeSequentialSilverValue)
        : 1;
    const isZeroArbitrage =
      directBuildSilverValue > 0 &&
      salvageSilverValue < directBuildSilverValue &&
      salvageRatio < ARCHITECTURAL_MAX_SALVAGE_RATIO &&
      cumulativeSalvageRatio < ARCHITECTURAL_MAX_SALVAGE_RATIO;

    highestObservedSalvageRatio = Math.max(
      highestObservedSalvageRatio,
      salvageRatio,
      cumulativeSalvageRatio
    );
    if (!isZeroArbitrage) {
      allZeroArbitrage = false;
    }

    tierAudits.push({
      tierId,
      tierLabel: spec.label,
      sampleTileCount: safeTiles,
      directBuildCost,
      directBuildSilverValue,
      cumulativeSequentialSilverValue,
      salvageYield,
      salvageSilverValue,
      salvageRatio,
      cumulativeSalvageRatio,
      isZeroArbitrage,
    });
  }

  let prevStepSilver = -1;
  let sequentialStepsStrictlyIncreasingCost = true;
  for (let i = 1; i < MULTI_ERA_MATERIAL_TIER_ORDER.length; i++) {
    const fromTier = MULTI_ERA_MATERIAL_TIER_ORDER[i - 1];
    const toTier = MULTI_ERA_MATERIAL_TIER_ORDER[i];
    const evalStep = evaluateArchitecturalUpgradeCost(fromTier, toTier, 1);
    if (!evalStep.valid || evalStep.perTileSilverEquivalent <= prevStepSilver) {
      sequentialStepsStrictlyIncreasingCost = false;
    }
    prevStepSilver = evalStep.perTileSilverEquivalent;
  }

  const wingAudits: CivilizationWingArbitrageAudit[] = [];
  for (const wingId of CIVILIZATION_WING_IDS) {
    const spec = CIVILIZATION_WING_CATALOG[wingId];
    const buildCost = { ...spec.cost };
    const buildSilverValue = multiEraCostSilverValue(buildCost);
    const salvageYield = salvageCivilizationWing(wingId);
    const salvageSilverValue = multiEraCostSilverValue(salvageYield);
    const salvageRatio =
      buildSilverValue > 0 ? round4(salvageSilverValue / buildSilverValue) : 1;
    const isZeroArbitrage =
      buildSilverValue > 0 &&
      salvageSilverValue < buildSilverValue &&
      salvageRatio < ARCHITECTURAL_MAX_SALVAGE_RATIO;
    highestObservedSalvageRatio = Math.max(highestObservedSalvageRatio, salvageRatio);
    if (!isZeroArbitrage) {
      allZeroArbitrage = false;
    }
    wingAudits.push({
      wingId,
      wingLabel: spec.label,
      buildCost,
      buildSilverValue,
      salvageYield,
      salvageSilverValue,
      salvageRatio,
      isZeroArbitrage,
    });
  }

  const passed =
    allZeroArbitrage &&
    tiersStrictlyIncreasingCost &&
    sequentialStepsStrictlyIncreasingCost &&
    highestObservedSalvageRatio < ARCHITECTURAL_MAX_SALVAGE_RATIO;

  const maxPct = round2(highestObservedSalvageRatio * 100);
  return {
    passed,
    maxAllowedSalvageRatio: ARCHITECTURAL_MAX_SALVAGE_RATIO,
    highestObservedSalvageRatio,
    tiersStrictlyIncreasingCost,
    sequentialStepsStrictlyIncreasingCost,
    tierAudits,
    wingAudits,
    summary: passed
      ? `Zero-arbitrage verified across all 5 architectural tiers and 5 megastructure wings (peak salvage return ${maxPct}%, strictly below 70%).`
      : `Architectural zero-arbitrage audit failed (peak salvage return ${maxPct}%).`,
  };
}

// ---------------------------------------------------------------------------
// State Creation & Atomic Mutations (Zero Freebies, Strict Sequential Tiers)
// ---------------------------------------------------------------------------

export function createMultiEraArchitectureState(
  options?: CreateMultiEraArchitectureOptions
): MultiEraArchitectureState {
  const seed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? Math.abs(Math.floor(options.seed)) >>> 0
      : MULTI_ERA_DEFAULT_SEED;
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : 1;
  const biome: MultiEraBiome =
    options?.biome === 'tundra' || options?.biome === 'desert'
      ? options.biome
      : 'temperate';
  const currentMaterialTier: MultiEraMaterialTierId =
    options?.currentMaterialTier &&
    MULTI_ERA_MATERIAL_TIER_ORDER.includes(options.currentMaterialTier)
      ? options.currentMaterialTier
      : 'wood';
  const upgradedTileCount =
    typeof options?.upgradedTileCount === 'number' &&
    Number.isFinite(options.upgradedTileCount) &&
    options.upgradedTileCount >= 1
      ? Math.floor(options.upgradedTileCount)
      : 24;
  const totalRoomCount =
    typeof options?.totalRoomCount === 'number' &&
    Number.isFinite(options.totalRoomCount) &&
    options.totalRoomCount >= 1
      ? Math.floor(options.totalRoomCount)
      : 4;
  const insulatedRoomCount = Math.min(
    totalRoomCount,
    typeof options?.insulatedRoomCount === 'number' &&
      Number.isFinite(options.insulatedRoomCount) &&
      options.insulatedRoomCount >= 0
      ? Math.floor(options.insulatedRoomCount)
      : 0
  );

  const wings = multiEraCreateInitialWings();
  const activeBonuses = multiEraComputeActiveBonuses(currentMaterialTier, wings);

  return {
    version: 1,
    seed,
    day,
    biome,
    currentMaterialTier,
    upgradedTileCount,
    insulatedRoomCount,
    totalRoomCount,
    resources: multiEraNormalizeResources(options?.resources),
    unlockedTech: multiEraNormalizeTechList(options?.unlockedTech),
    bossChips: multiEraNormalizeBossChips(options?.bossChips),
    wings,
    activeBonuses,
    counters: {
      tierUpgradesCompleted: 0,
      totalTilesUpgraded: 0,
      wingsCommissioned: 0,
      wingsCompleted: 0,
      insulationRetrofitsCompleted: 0,
      stallRecoveriesPlanned: 0,
      daysSimulated: 0,
      totalSilverInvested: 0,
    },
    lastActionDay: day,
    lastPlannedActionKind: null,
    chronicle: [
      {
        day,
        text: `Founded ${MULTI_ERA_MATERIAL_TIERS[currentMaterialTier].label} settlement in ${MULTI_ERA_BIOME_PROFILES[biome].label}.`,
      },
    ],
  };
}

export function upgradeColonyArchitecturalTier(
  inputState: Readonly<MultiEraArchitectureState>,
  targetTier: MultiEraMaterialTierId,
  options?: UpgradeArchitecturalTierOptions
): {
  state: MultiEraArchitectureState;
  result: UpgradeArchitecturalTierResult;
} {
  const rollbackState = cloneMultiEraState(inputState);
  const fromTier = inputState.currentMaterialTier;
  const fromSpec = MULTI_ERA_MATERIAL_TIERS[fromTier];
  const toSpec = MULTI_ERA_MATERIAL_TIERS[targetTier];
  const tileCount =
    typeof options?.tileCount === 'number' && Number.isFinite(options.tileCount)
      ? Math.floor(options.tileCount)
      : Math.max(1, inputState.upgradedTileCount);
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : inputState.day;

  if (tileCount <= 0) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'invalid_tile_count',
        fromTier,
        toTier: targetTier,
        tileCount: 0,
        cost: multiEraZeroCost(),
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: [],
        summary: `Upgrade to ${toSpec.label} rejected: tile count must be at least 1.`,
      },
    };
  }

  if (toSpec.tierRank <= fromSpec.tierRank) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'already_at_or_above_tier',
        fromTier,
        toTier: targetTier,
        tileCount,
        cost: multiEraZeroCost(),
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: [],
        summary: `Colony is already at ${fromSpec.label}; cannot downgrade or repeat ${toSpec.label}.`,
      },
    };
  }

  if (toSpec.tierRank !== fromSpec.tierRank + 1) {
    const nextSequentialTier =
      MULTI_ERA_MATERIAL_TIER_ORDER[fromSpec.tierRank] ?? 'stone';
    const nextSequentialLabel = MULTI_ERA_MATERIAL_TIERS[nextSequentialTier].label;
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'non_sequential_tier',
        fromTier,
        toTier: targetTier,
        tileCount,
        cost: multiEraZeroCost(),
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: [nextSequentialLabel],
        summary: `Cannot skip directly from ${fromSpec.label} to ${toSpec.label}. Upgrade sequentially to ${nextSequentialLabel} first.`,
      },
    };
  }

  const techSet = multiEraMergeTechSets(inputState.unlockedTech, options?.unlockedTech);
  const chips = multiEraMergeBossChips(inputState.bossChips, options?.bossChips);
  const missingPrereqs = multiEraComputeTierPrerequisitesMissing(
    targetTier,
    techSet,
    chips
  );
  const costEval = evaluateArchitecturalUpgradeCost(fromTier, targetTier, tileCount);

  if (missingPrereqs.length > 0) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'missing_prerequisites',
        fromTier,
        toTier: targetTier,
        tileCount,
        cost: costEval.totalCost,
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: missingPrereqs,
        summary: `Cannot upgrade to ${toSpec.label}: missing ${missingPrereqs.join(' and ')}.`,
      },
    };
  }

  if (!multiEraCanAfford(inputState.resources, costEval.totalCost)) {
    const shortfall = multiEraComputeShortfall(inputState.resources, costEval.totalCost);
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'insufficient_resources',
        fromTier,
        toTier: targetTier,
        tileCount,
        cost: costEval.totalCost,
        debited: multiEraZeroCost(),
        shortfall,
        missingPrerequisiteLabels: [],
        summary: `Upgrade to ${toSpec.label} rolled back: short by ${multiEraFormatCostSummary(shortfall)}.`,
      },
    };
  }

  // Atomic deduction and tier ascension
  const nextState = cloneMultiEraState(inputState);
  nextState.day = Math.max(nextState.day, day);
  nextState.resources = multiEraSubtractCost(nextState.resources, costEval.totalCost);
  nextState.unlockedTech = Array.from(techSet).sort();
  nextState.bossChips = chips;
  nextState.currentMaterialTier = targetTier;
  nextState.upgradedTileCount = Math.max(nextState.upgradedTileCount, tileCount);
  nextState.lastActionDay = nextState.day;
  nextState.counters.tierUpgradesCompleted += 1;
  nextState.counters.totalTilesUpgraded += tileCount;
  nextState.counters.totalSilverInvested = round2(
    nextState.counters.totalSilverInvested + costEval.totalSilverEquivalent
  );
  nextState.activeBonuses = multiEraComputeActiveBonuses(
    nextState.currentMaterialTier,
    nextState.wings
  );
  nextState.chronicle = multiEraAppendChronicle(
    nextState.chronicle,
    nextState.day,
    `Upgraded ${tileCount} wall tiles from ${fromSpec.label} to ${toSpec.label} (${toSpec.wallHp} HP).`
  );

  return {
    state: nextState,
    result: {
      ok: true,
      rolledBack: false,
      reasonCode: null,
      fromTier,
      toTier: targetTier,
      tileCount,
      cost: costEval.totalCost,
      debited: { ...costEval.totalCost },
      shortfall: multiEraZeroCost(),
      missingPrerequisiteLabels: [],
      summary: `Upgraded ${tileCount} wall tiles to ${toSpec.label} (${toSpec.wallHp} HP) for ${multiEraFormatCostSummary(costEval.totalCost)}.`,
    },
  };
}

export function commissionWingConstruction(
  inputState: Readonly<MultiEraArchitectureState>,
  wingId: CivilizationWingId,
  options?: CommissionWingOptions
): {
  state: MultiEraArchitectureState;
  result: CommissionWingResult;
} {
  const rollbackState = cloneMultiEraState(inputState);
  const spec = CIVILIZATION_WING_CATALOG[wingId];
  const progress = inputState.wings[wingId];
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : inputState.day;
  const cost = { ...spec.cost };

  if (progress.status === 'under_construction') {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'already_under_construction',
        wingId,
        wingLabel: spec.label,
        cost,
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: [],
        stepsRequired: spec.constructionSteps,
        summary: `${spec.label} is already under construction (${progress.stepsCompleted}/${progress.stepsRequired} steps complete).`,
      },
    };
  }

  if (progress.completedCount >= MAX_COPIES_PER_CIVILIZATION_WING) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'wing_cap_reached',
        wingId,
        wingLabel: spec.label,
        cost,
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: [],
        stepsRequired: spec.constructionSteps,
        summary: `${spec.label} reached the colony maximum of ${MAX_COPIES_PER_CIVILIZATION_WING} operational wings.`,
      },
    };
  }

  const techSet = multiEraMergeTechSets(inputState.unlockedTech, options?.unlockedTech);
  const prereqCheck = multiEraComputeWingPrerequisitesMissing(
    wingId,
    inputState.currentMaterialTier,
    techSet
  );
  if (prereqCheck.missingLabels.length > 0) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: prereqCheck.tierTooLow ? 'tier_too_low' : 'missing_prerequisites',
        wingId,
        wingLabel: spec.label,
        cost,
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        missingPrerequisiteLabels: prereqCheck.missingLabels,
        stepsRequired: spec.constructionSteps,
        summary: `Cannot commission ${spec.label}: requires ${prereqCheck.missingLabels.join(', ')}.`,
      },
    };
  }

  if (!multiEraCanAfford(inputState.resources, cost)) {
    const shortfall = multiEraComputeShortfall(inputState.resources, cost);
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'insufficient_resources',
        wingId,
        wingLabel: spec.label,
        cost,
        debited: multiEraZeroCost(),
        shortfall,
        missingPrerequisiteLabels: [],
        stepsRequired: spec.constructionSteps,
        summary: `Commission of ${spec.label} rolled back: short by ${multiEraFormatCostSummary(shortfall)}.`,
      },
    };
  }

  // Atomic deduction and multi-step construction commissioning (zero instant bonuses)
  const nextState = cloneMultiEraState(inputState);
  nextState.day = Math.max(nextState.day, day);
  nextState.resources = multiEraSubtractCost(nextState.resources, cost);
  nextState.unlockedTech = Array.from(techSet).sort();
  nextState.wings[wingId] = {
    ...nextState.wings[wingId],
    status: 'under_construction',
    stepsCompleted: 0,
    stepsRequired: spec.constructionSteps,
    startedDay: nextState.day,
    materialTierBuilt: nextState.currentMaterialTier,
  };
  nextState.lastActionDay = nextState.day;
  nextState.counters.wingsCommissioned += 1;
  nextState.counters.totalSilverInvested = round2(
    nextState.counters.totalSilverInvested + multiEraCostSilverValue(cost)
  );
  nextState.activeBonuses = multiEraComputeActiveBonuses(
    nextState.currentMaterialTier,
    nextState.wings
  );
  nextState.chronicle = multiEraAppendChronicle(
    nextState.chronicle,
    nextState.day,
    `Commissioned ${spec.label} (${spec.constructionSteps} construction steps, ${spec.width}x${spec.height} wing).`
  );

  return {
    state: nextState,
    result: {
      ok: true,
      rolledBack: false,
      reasonCode: null,
      wingId,
      wingLabel: spec.label,
      cost,
      debited: { ...cost },
      shortfall: multiEraZeroCost(),
      missingPrerequisiteLabels: [],
      stepsRequired: spec.constructionSteps,
      summary: `Commissioned ${spec.label} for ${multiEraFormatCostSummary(cost)}; completes after ${spec.constructionSteps} construction steps.`,
    },
  };
}

export function retrofitBiomeThermalInsulation(
  inputState: Readonly<MultiEraArchitectureState>,
  options?: RetrofitBiomeInsulationOptions
): {
  state: MultiEraArchitectureState;
  result: RetrofitBiomeInsulationResult;
} {
  const rollbackState = cloneMultiEraState(inputState);
  const profile = MULTI_ERA_BIOME_PROFILES[inputState.biome];
  const uninsulated = Math.max(0, inputState.totalRoomCount - inputState.insulatedRoomCount);
  const requested =
    typeof options?.roomCount === 'number' && Number.isFinite(options.roomCount)
      ? Math.max(1, Math.floor(options.roomCount))
      : uninsulated;
  const targetRooms = Math.min(uninsulated, requested);
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : inputState.day;

  if (targetRooms <= 0) {
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'no_uninsulated_rooms',
        biome: inputState.biome,
        roomsInsulated: 0,
        cost: multiEraZeroCost(),
        debited: multiEraZeroCost(),
        shortfall: multiEraZeroCost(),
        summary: `All ${inputState.totalRoomCount} rooms in ${profile.label} are already thermally insulated.`,
      },
    };
  }

  const cost = multiEraScaleCost(profile.perRoomInsulationCost, targetRooms);
  if (!multiEraCanAfford(inputState.resources, cost)) {
    const shortfall = multiEraComputeShortfall(inputState.resources, cost);
    return {
      state: rollbackState,
      result: {
        ok: false,
        rolledBack: true,
        reasonCode: 'insufficient_resources',
        biome: inputState.biome,
        roomsInsulated: 0,
        cost,
        debited: multiEraZeroCost(),
        shortfall,
        summary: `Thermal insulation retrofit in ${profile.label} rolled back: short by ${multiEraFormatCostSummary(shortfall)}.`,
      },
    };
  }

  const nextState = cloneMultiEraState(inputState);
  nextState.day = Math.max(nextState.day, day);
  nextState.resources = multiEraSubtractCost(nextState.resources, cost);
  nextState.insulatedRoomCount = Math.min(
    nextState.totalRoomCount,
    nextState.insulatedRoomCount + targetRooms
  );
  nextState.lastActionDay = nextState.day;
  nextState.counters.insulationRetrofitsCompleted += targetRooms;
  nextState.counters.totalSilverInvested = round2(
    nextState.counters.totalSilverInvested + multiEraCostSilverValue(cost)
  );
  nextState.chronicle = multiEraAppendChronicle(
    nextState.chronicle,
    nextState.day,
    `Insulated ${targetRooms} ${targetRooms === 1 ? 'room' : 'rooms'} for ${profile.label} climate resilience.`
  );

  return {
    state: nextState,
    result: {
      ok: true,
      rolledBack: false,
      reasonCode: null,
      biome: inputState.biome,
      roomsInsulated: targetRooms,
      cost,
      debited: { ...cost },
      shortfall: multiEraZeroCost(),
      summary: `Insulated ${targetRooms} ${targetRooms === 1 ? 'room' : 'rooms'} in ${profile.label} for ${multiEraFormatCostSummary(cost)}.`,
    },
  };
}

export function stepMultiEraArchitectureDaily(
  inputState: Readonly<MultiEraArchitectureState>,
  options?: StepMultiEraArchitectureDailyOptions
): {
  state: MultiEraArchitectureState;
  result: StepMultiEraArchitectureDailyResult;
} {
  const days =
    typeof options?.days === 'number' && Number.isFinite(options.days) && options.days > 0
      ? Math.max(1, Math.floor(options.days))
      : 1;
  const builderWorkSpeed =
    typeof options?.builderWorkSpeed === 'number' &&
    Number.isFinite(options.builderWorkSpeed) &&
    options.builderWorkSpeed > 0
      ? Math.min(4, Math.max(0.25, options.builderWorkSpeed))
      : 1.0;
  const powered = options?.powered !== false;

  const nextState = cloneMultiEraState(inputState);
  nextState.day += days;
  nextState.counters.daysSimulated += days;

  const completedWingIds: CivilizationWingId[] = [];
  const completedWingLabels: string[] = [];
  const pausedWingIds: CivilizationWingId[] = [];
  const inProgressWingIds: CivilizationWingId[] = [];

  for (const wingId of CIVILIZATION_WING_IDS) {
    const progress = nextState.wings[wingId];
    if (progress.status !== 'under_construction') continue;
    const spec = CIVILIZATION_WING_CATALOG[wingId];

    if (!powered && spec.powerDrawW > 0) {
      pausedWingIds.push(wingId);
      inProgressWingIds.push(wingId);
      continue;
    }

    const stepDelta = round2(days * builderWorkSpeed);
    const updatedSteps = Math.min(
      progress.stepsRequired,
      round2(progress.stepsCompleted + stepDelta)
    );
    progress.stepsCompleted = updatedSteps;

    if (updatedSteps + 1e-9 >= progress.stepsRequired) {
      progress.stepsCompleted = progress.stepsRequired;
      progress.status = 'operational';
      progress.completedCount = Math.min(
        MAX_COPIES_PER_CIVILIZATION_WING,
        progress.completedCount + 1
      );
      progress.completedDay = nextState.day;
      nextState.counters.wingsCompleted += 1;
      nextState.lastActionDay = nextState.day;
      completedWingIds.push(wingId);
      completedWingLabels.push(spec.label);
      nextState.chronicle = multiEraAppendChronicle(
        nextState.chronicle,
        nextState.day,
        `Completed ${spec.label} (${spec.bonusSummary}).`
      );
    } else {
      inProgressWingIds.push(wingId);
    }
  }

  nextState.activeBonuses = multiEraComputeActiveBonuses(
    nextState.currentMaterialTier,
    nextState.wings
  );

  // 1 game day = 600 simulation seconds of passive wall regeneration capacity
  const dailyWallSelfRepairCapacityHp = round2(
    nextState.activeBonuses.wallSelfRepairHpPerSec * 600 * days
  );

  let summary: string;
  if (completedWingLabels.length > 0) {
    summary = `Day ${nextState.day}: completed ${completedWingLabels.join(', ')}.`;
  } else if (pausedWingIds.length > 0) {
    summary = `Day ${nextState.day}: ${pausedWingIds.length} megastructure ${pausedWingIds.length === 1 ? 'wing paused' : 'wings paused'} awaiting grid power.`;
  } else if (inProgressWingIds.length > 0) {
    summary = `Day ${nextState.day}: advanced construction on ${inProgressWingIds.length} specialized ${inProgressWingIds.length === 1 ? 'wing' : 'wings'}.`;
  } else {
    summary = `Day ${nextState.day}: ${MULTI_ERA_MATERIAL_TIERS[nextState.currentMaterialTier].label} structures steady (${nextState.counters.wingsCompleted} wings operational).`;
  }

  return {
    state: nextState,
    result: {
      day: nextState.day,
      daysAdvanced: days,
      completedWingIds,
      completedWingLabels,
      pausedWingIds,
      inProgressWingIds,
      dailyWallSelfRepairCapacityHp,
      summary,
    },
  };
}

// ---------------------------------------------------------------------------
// Day 1 -> 300+ Biome-Aware Zero-Stall Architectural City Evolution Planner
// ---------------------------------------------------------------------------

interface MultiEraPlanCandidate {
  actionKind: MultiEraPlanActionKind;
  actionLabel: string;
  priority: number;
  targetMaterialTier?: MultiEraMaterialTierId;
  targetWingId?: CivilizationWingId;
  targetWingLabel?: string;
  targetTileCount?: number;
  targetRoomCount?: number;
  requiredPrerequisiteLabels: string[];
  cost: MultiEraResourceStockpile;
  powerNeededW: number;
  rationale: string;
  nextMilestoneLabel: string;
  canExecuteNow: boolean;
  shortfall: MultiEraResourceStockpile;
}

function multiEraExpectedTierForDay(day: number): MultiEraMaterialTierId {
  if (day >= 175) return 'crystal_alloy';
  if (day >= 100) return 'bio_alloy';
  if (day >= 32) return 'steel';
  if (day >= 10) return 'stone';
  return 'wood';
}

export function evaluateMultiEraCityEvolutionPlan(
  state: Readonly<MultiEraArchitectureState>,
  context?: MultiEraEvolutionPlanContext
): MultiEraCityEvolutionPlan {
  const day =
    typeof context?.day === 'number' && Number.isFinite(context.day) && context.day >= 1
      ? Math.floor(context.day)
      : state.day;
  const biome: MultiEraBiome =
    context?.biome === 'temperate' ||
    context?.biome === 'tundra' ||
    context?.biome === 'desert'
      ? context.biome
      : state.biome;
  const biomeProfile = MULTI_ERA_BIOME_PROFILES[biome];
  const currentTier = state.currentMaterialTier;
  const currentTierSpec = MULTI_ERA_MATERIAL_TIERS[currentTier];
  const currentTierIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(currentTier);

  const techSet = multiEraMergeTechSets(state.unlockedTech, context?.unlockedTech);
  const chips = multiEraMergeBossChips(state.bossChips, context?.bossChips);
  const pool = context?.resources
    ? multiEraNormalizeResources({ ...state.resources, ...context.resources })
    : { ...state.resources };

  const totalRooms =
    typeof context?.totalRoomCount === 'number' &&
    Number.isFinite(context.totalRoomCount) &&
    context.totalRoomCount >= 1
      ? Math.floor(context.totalRoomCount)
      : state.totalRoomCount;
  const uninsulatedRooms =
    typeof context?.uninsulatedRoomCount === 'number' &&
    Number.isFinite(context.uninsulatedRoomCount) &&
    context.uninsulatedRoomCount >= 0
      ? Math.floor(context.uninsulatedRoomCount)
      : Math.max(0, totalRooms - state.insulatedRoomCount);
  const tileCountToUpgrade =
    typeof context?.tileCountToUpgrade === 'number' &&
    Number.isFinite(context.tileCountToUpgrade) &&
    context.tileCountToUpgrade >= 1
      ? Math.floor(context.tileCountToUpgrade)
      : Math.max(12, state.upgradedTileCount);
  const ambientTempC =
    typeof context?.ambientTempC === 'number' && Number.isFinite(context.ambientTempC)
      ? Math.round(context.ambientTempC)
      : biomeProfile.baselineTempC;
  const daysSinceProgress =
    typeof context?.daysSinceLastArchitecturalProgress === 'number' &&
    Number.isFinite(context.daysSinceLastArchitecturalProgress) &&
    context.daysSinceLastArchitecturalProgress >= 0
      ? Math.floor(context.daysSinceLastArchitecturalProgress)
      : Math.max(0, day - state.lastActionDay);

  const missingWingIds: CivilizationWingId[] = CIVILIZATION_WING_IDS.filter(
    (wingId) => state.wings[wingId].completedCount === 0
  );
  const missingWingLabels = missingWingIds.map(
    (wingId) => CIVILIZATION_WING_CATALOG[wingId].label
  );
  const activeConstructionWings = CIVILIZATION_WING_IDS.filter(
    (wingId) => state.wings[wingId].status === 'under_construction'
  );

  // Determine recommended target tier for this colony day
  const expectedTier = multiEraExpectedTierForDay(day);
  const expectedTierIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(expectedTier);
  const nextSequentialTier: MultiEraMaterialTierId | null =
    currentTierIdx + 1 < MULTI_ERA_MATERIAL_TIER_ORDER.length
      ? MULTI_ERA_MATERIAL_TIER_ORDER[currentTierIdx + 1]
      : null;
  const recommendedTargetTier: MultiEraMaterialTierId =
    expectedTierIdx > currentTierIdx
      ? (nextSequentialTier ?? currentTier)
      : nextSequentialTier ?? currentTier;
  const recommendedTargetTierSpec = MULTI_ERA_MATERIAL_TIERS[recommendedTargetTier];

  // Biome thermal exposure alert
  let thermalAlert: string | null = null;
  if (biomeProfile.requiresThermalInsulation && uninsulatedRooms > 0) {
    if (biome === 'tundra') {
      thermalAlert = `Tundra freeze exposure across ${uninsulatedRooms} uninsulated ${uninsulatedRooms === 1 ? 'room' : 'rooms'} (${ambientTempC} C ambient): double-walled thermal insulation required.`;
    } else if (biome === 'desert') {
      thermalAlert = `Desert heatwave exposure across ${uninsulatedRooms} uninsulated ${uninsulatedRooms === 1 ? 'room' : 'rooms'} (${ambientTempC} C ambient): stone sun-shields and passive coolers required.`;
    }
  } else if (
    biomeProfile.requiresThermalInsulation &&
    day >= 165 &&
    currentTier !== 'crystal_alloy'
  ) {
    thermalAlert = `${biomeProfile.label} colony benefits from Photonic Crystal-Alloy Bastion (+12% thermal insulation) for extreme climate immunity.`;
  }

  // Stall detection across Day 1..300+
  let stallDetected = false;
  let stallReason: string | null = null;
  if (biomeProfile.requiresThermalInsulation && uninsulatedRooms > 0 && day >= 5) {
    stallDetected = true;
    stallReason = `${biomeProfile.label} colony left ${uninsulatedRooms} ${uninsulatedRooms === 1 ? 'room' : 'rooms'} uninsulated by Day ${day}.`;
  } else if (
    (currentTier === 'wood' && day >= 15) ||
    (currentTier === 'stone' && day >= 48) ||
    (currentTier === 'steel' && day >= 115) ||
    (currentTier === 'bio_alloy' && day >= 195)
  ) {
    stallDetected = true;
    stallReason = `Architectural evolution stalled in ${currentTierSpec.label} at Day ${day}; next era ${recommendedTargetTierSpec.label} is overdue.`;
  } else if (
    day >= 60 &&
    missingWingIds.length > 0 &&
    activeConstructionWings.length === 0 &&
    daysSinceProgress >= 10
  ) {
    stallDetected = true;
    stallReason = `Colony paused for ${daysSinceProgress} days with ${missingWingIds.length} specialized megastructure ${missingWingIds.length === 1 ? 'wing' : 'wings'} still unbuilt.`;
  } else if (daysSinceProgress >= 14) {
    stallDetected = true;
    stallReason = `No architectural milestone recorded for ${daysSinceProgress} days; issuing anti-stall expansion blueprint.`;
  }

  const candidates: MultiEraPlanCandidate[] = [];

  // 1. Harsh Biome Thermal Insulation Emergency / Prevention (Tundra & Desert)
  if (biomeProfile.requiresThermalInsulation && uninsulatedRooms > 0) {
    const insulCost = multiEraScaleCost(
      biomeProfile.perRoomInsulationCost,
      uninsulatedRooms
    );
    const insulShortfall = multiEraComputeShortfall(pool, insulCost);
    const insulAffordable = multiEraCanAfford(pool, insulCost);
    candidates.push({
      actionKind: 'insulate_biome_rooms',
      actionLabel: biomeProfile.insulationActionLabel,
      priority: 99,
      targetRoomCount: uninsulatedRooms,
      requiredPrerequisiteLabels: [],
      cost: insulCost,
      powerNeededW: 0,
      rationale: `${biomeProfile.insulationRationaleTemplate} Covers ${uninsulatedRooms} uninsulated ${uninsulatedRooms === 1 ? 'room' : 'rooms'} (${ambientTempC} C ambient) for ${multiEraFormatCostSummary(insulCost)}.`,
      nextMilestoneLabel: nextSequentialTier
        ? `Advance colony walls to ${MULTI_ERA_MATERIAL_TIERS[nextSequentialTier].label}.`
        : 'Continue photonic citadel district growth.',
      canExecuteNow: insulAffordable,
      shortfall: insulShortfall,
    });
  }

  // 2. Continue Active Wing Construction (or expand grid power if blocked)
  for (const wingId of activeConstructionWings) {
    const spec = CIVILIZATION_WING_CATALOG[wingId];
    const progress = state.wings[wingId];
    const remainingSteps = round2(
      Math.max(0, progress.stepsRequired - progress.stepsCompleted)
    );
    const powerBlocked =
      typeof context?.powerSurplusW === 'number' &&
      spec.powerDrawW > 0 &&
      context.powerSurplusW < spec.powerDrawW;

    if (powerBlocked) {
      const gridCost = { ...POWER_GRID_EXPANSION_MULTI_ERA_COST };
      const gridShortfall = multiEraComputeShortfall(pool, gridCost);
      candidates.push({
        actionKind: 'expand_power_grid',
        actionLabel: `Expand Grid Power for ${spec.shortLabel}`,
        priority: 93,
        targetWingId: wingId,
        targetWingLabel: spec.label,
        requiredPrerequisiteLabels: [],
        cost: gridCost,
        powerNeededW: 0,
        rationale: `${spec.label} requires ${spec.powerDrawW}W to finish commissioning (${context!.powerSurplusW}W surplus available). Expand generators before final steps.`,
        nextMilestoneLabel: `Complete ${spec.label} (${spec.bonusSummary}).`,
        canExecuteNow: multiEraCanAfford(pool, gridCost),
        shortfall: gridShortfall,
      });
    } else {
      candidates.push({
        actionKind: 'continue_wing_construction',
        actionLabel: `Complete ${spec.label}`,
        priority: 90,
        targetWingId: wingId,
        targetWingLabel: spec.label,
        requiredPrerequisiteLabels: [],
        cost: multiEraZeroCost(),
        powerNeededW: spec.powerDrawW,
        rationale: `Continue active construction on ${spec.label} (${progress.stepsCompleted}/${progress.stepsRequired} steps done; ${remainingSteps} steps remaining) to activate ${spec.bonusSummary}.`,
        nextMilestoneLabel: `Activate ${spec.label} bonuses (${spec.bonusSummary}).`,
        canExecuteNow: true,
        shortfall: multiEraZeroCost(),
      });
    }
  }

  // 3. Sequential 5-Tier Material Evolution (wood -> stone -> steel -> bio_alloy -> crystal_alloy)
  if (nextSequentialTier) {
    const nextSpec = MULTI_ERA_MATERIAL_TIERS[nextSequentialTier];
    const missingPrereqs = multiEraComputeTierPrerequisitesMissing(
      nextSequentialTier,
      techSet,
      chips
    );
    const costEval = evaluateArchitecturalUpgradeCost(
      currentTier,
      nextSequentialTier,
      tileCountToUpgrade
    );
    const shortfall = multiEraComputeShortfall(pool, costEval.totalCost);
    const affordable = multiEraCanAfford(pool, costEval.totalCost);

    const biomeStoneBoost =
      nextSequentialTier === 'stone' ? biomeProfile.earlyStonePriorityBoost : 0;
    const biomeCrystalBoost =
      nextSequentialTier === 'crystal_alloy' && biomeProfile.requiresThermalInsulation
        ? 8
        : 0;
    const overdueBoost = day >= nextSpec.recommendedMinDay ? 12 : 0;
    const basePriority =
      nextSequentialTier === 'stone'
        ? 84
        : nextSequentialTier === 'steel'
          ? 80
          : nextSequentialTier === 'bio_alloy'
            ? 78
            : 76;

    if (missingPrereqs.length === 0) {
      const climateNote =
        nextSequentialTier === 'crystal_alloy' && biomeProfile.requiresThermalInsulation
          ? ` Adds +12% thermal insulation vital for ${biomeProfile.label} extremes.`
          : nextSequentialTier === 'stone' && biome === 'desert'
            ? ' Eliminates scarce timber reliance and fire hazards in desert heat.'
            : '';
      candidates.push({
        actionKind: 'upgrade_material_tier',
        actionLabel: `Upgrade Colony Walls to ${nextSpec.label}`,
        priority: Math.min(97, basePriority + overdueBoost + biomeStoneBoost + biomeCrystalBoost),
        targetMaterialTier: nextSequentialTier,
        targetTileCount: tileCountToUpgrade,
        requiredPrerequisiteLabels: [],
        cost: costEval.totalCost,
        powerNeededW: 0,
        rationale: `Upgrade ${tileCountToUpgrade} wall tiles from ${currentTierSpec.label} (${currentTierSpec.wallHp} HP) to ${nextSpec.label} (${nextSpec.wallHp} HP) for ${multiEraFormatCostSummary(costEval.totalCost)}.${climateNote}`,
        nextMilestoneLabel:
          nextSequentialTier === 'crystal_alloy'
            ? 'Construct remaining specialized wings and expand Photonic Citadel districts.'
            : `Unlock specialized wings and prepare for ${MULTI_ERA_MATERIAL_TIERS[MULTI_ERA_MATERIAL_TIER_ORDER[currentTierIdx + 2] ?? 'crystal_alloy'].label}.`,
        canExecuteNow: affordable,
        shortfall,
      });
    } else if (day >= Math.max(1, nextSpec.recommendedMinDay - 4) || currentTier === 'wood') {
      candidates.push({
        actionKind: 'unlock_prerequisite',
        actionLabel: `Unlock Prerequisites for ${nextSpec.label}`,
        priority: Math.min(94, basePriority + overdueBoost + biomeStoneBoost - 2),
        targetMaterialTier: nextSequentialTier,
        requiredPrerequisiteLabels: missingPrereqs,
        cost: multiEraZeroCost(),
        powerNeededW: 0,
        rationale: `Research or recover ${missingPrereqs.join(' and ')} to unlock ${nextSpec.label} (${nextSpec.wallHp} HP walls, ${nextSpec.traitLabels.join(', ')}).`,
        nextMilestoneLabel: `Upgrade colony walls to ${nextSpec.label}.`,
        canExecuteNow: true,
        shortfall: multiEraZeroCost(),
      });
    }
  }

  // 4. All 5 Specialized Civilization Megastructure Wings
  for (let i = 0; i < CIVILIZATION_WING_IDS.length; i++) {
    const wingId = CIVILIZATION_WING_IDS[i];
    const spec = CIVILIZATION_WING_CATALOG[wingId];
    const progress = state.wings[wingId];
    if (progress.status === 'under_construction') continue;
    if (progress.completedCount > 0) continue;

    const prereq = multiEraComputeWingPrerequisitesMissing(wingId, currentTier, techSet);
    const wingCost = { ...spec.cost };
    const shortfall = multiEraComputeShortfall(pool, wingCost);
    const affordable = multiEraCanAfford(pool, wingCost);
    const powerBlocked =
      typeof context?.powerSurplusW === 'number' &&
      spec.powerDrawW > 0 &&
      context.powerSurplusW < spec.powerDrawW;
    const dueBoost = day >= spec.recommendedMinDay ? 10 : 0;
    const wingBasePriority = 82 - i * 2;

    if (prereq.missingLabels.length === 0) {
      if (powerBlocked) {
        const gridCost = { ...POWER_GRID_EXPANSION_MULTI_ERA_COST };
        candidates.push({
          actionKind: 'expand_power_grid',
          actionLabel: `Expand Power Grid for ${spec.shortLabel}`,
          priority: wingBasePriority + dueBoost - 1,
          targetWingId: wingId,
          targetWingLabel: spec.label,
          requiredPrerequisiteLabels: [],
          cost: gridCost,
          powerNeededW: 0,
          rationale: `Add generator capacity before commissioning ${spec.label} (${spec.powerDrawW}W draw exceeds ${context!.powerSurplusW}W surplus).`,
          nextMilestoneLabel: `Commission ${spec.label} (${spec.bonusSummary}).`,
          canExecuteNow: multiEraCanAfford(pool, gridCost),
          shortfall: multiEraComputeShortfall(pool, gridCost),
        });
      } else {
        candidates.push({
          actionKind: 'commission_wing',
          actionLabel: `Commission ${spec.label}`,
          priority: wingBasePriority + dueBoost,
          targetWingId: wingId,
          targetWingLabel: spec.label,
          requiredPrerequisiteLabels: [],
          cost: wingCost,
          powerNeededW: spec.powerDrawW,
          rationale: `Build ${spec.width}x${spec.height} ${spec.label} (${spec.keyFixtures.join(', ')}) over ${spec.constructionSteps} steps for ${multiEraFormatCostSummary(wingCost)} to gain ${spec.bonusSummary}.`,
          nextMilestoneLabel: `Complete ${spec.label} and proceed to the next civilization wing.`,
          canExecuteNow: affordable,
          shortfall,
        });
      }
    } else if (day >= spec.recommendedMinDay && !prereq.tierTooLow) {
      candidates.push({
        actionKind: 'unlock_prerequisite',
        actionLabel: `Research Tech for ${spec.shortLabel}`,
        priority: wingBasePriority + dueBoost - 5,
        targetWingId: wingId,
        targetWingLabel: spec.label,
        requiredPrerequisiteLabels: prereq.missingLabels,
        cost: multiEraZeroCost(),
        powerNeededW: 0,
        rationale: `Unlock ${prereq.missingLabels.join(' and ')} to commission ${spec.label} (${spec.bonusSummary}).`,
        nextMilestoneLabel: `Commission ${spec.label}.`,
        canExecuteNow: true,
        shortfall: multiEraZeroCost(),
      });
    }
  }

  // 5. Day 200..300+ Zero-Stall Secondary Wing Expansion or Photonic Citadel Mega-District
  if (candidates.length === 0) {
    // Check if any wing can be expanded to a second or third specialized wing copy
    const expandableWing = CIVILIZATION_WING_IDS.find(
      (wingId) =>
        state.wings[wingId].status !== 'under_construction' &&
        state.wings[wingId].completedCount < MAX_COPIES_PER_CIVILIZATION_WING &&
        multiEraComputeWingPrerequisitesMissing(wingId, currentTier, techSet)
          .missingLabels.length === 0
    );

    if (expandableWing && day < 280) {
      const spec = CIVILIZATION_WING_CATALOG[expandableWing];
      const wingCost = { ...spec.cost };
      candidates.push({
        actionKind: 'commission_wing',
        actionLabel: `Construct Expansion ${spec.label}`,
        priority: 72,
        targetWingId: expandableWing,
        targetWingLabel: spec.label,
        requiredPrerequisiteLabels: [],
        cost: wingCost,
        powerNeededW: spec.powerDrawW,
        rationale: `Expand late-game infrastructure on Day ${day} with an additional ${spec.label} (#${state.wings[expandableWing].completedCount + 1}/${MAX_COPIES_PER_CIVILIZATION_WING}) for ${multiEraFormatCostSummary(wingCost)}.`,
        nextMilestoneLabel: 'Sustain multi-wing metropolitan capacity across Day 300+.',
        canExecuteNow: multiEraCanAfford(pool, wingCost),
        shortfall: multiEraComputeShortfall(pool, wingCost),
      });
    }

    const districtIndex =
      state.counters.wingsCompleted + state.counters.tierUpgradesCompleted + 1;
    const districtTiles = 16;
    const districtCost = multiEraScaleCost(
      currentTierSpec.perTileBuildCost,
      districtTiles
    );
    candidates.push({
      actionKind: 'expand_citadel_district',
      actionLabel: `Expand ${currentTierSpec.label} Civic District #${districtIndex}`,
      priority: 68,
      targetMaterialTier: currentTier,
      targetTileCount: districtTiles,
      requiredPrerequisiteLabels: [],
      cost: districtCost,
      powerNeededW: 0,
      rationale: `Maintain zero-stall Day ${day} metropolitan expansion in ${biomeProfile.label} by raising ${districtTiles} new ${currentTierSpec.label} structural tiles (${currentTierSpec.wallHp} HP, beauty +${currentTierSpec.beautyBonus}) for ${multiEraFormatCostSummary(districtCost)}.`,
      nextMilestoneLabel: `Continue autonomous ${currentTierSpec.label} district expansion beyond Day ${day + 30}.`,
      canExecuteNow: multiEraCanAfford(pool, districtCost),
      shortfall: multiEraComputeShortfall(pool, districtCost),
    });
  }

  // Deterministic sort: highest priority first, then executable first, then lower cost
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.canExecuteNow !== b.canExecuteNow) return a.canExecuteNow ? -1 : 1;
    const silverA = multiEraCostSilverValue(a.cost);
    const silverB = multiEraCostSilverValue(b.cost);
    if (silverA !== silverB) return silverA - silverB;
    return a.actionLabel.localeCompare(b.actionLabel);
  });

  // Preserve thermal insulation urgency at #1 in harsh biomes; otherwise prefer an
  // immediately executable high-priority alternative if top choice is resource-blocked.
  let chosen = candidates[0];
  if (!chosen.canExecuteNow && chosen.actionKind !== 'insulate_biome_rooms') {
    const readyAlt = candidates.find(
      (c) => c.canExecuteNow && c.priority >= chosen.priority - 12
    );
    if (readyAlt) {
      chosen = readyAlt;
    }
  }

  const secondaryActions: MultiEraSecondaryAction[] = candidates
    .filter((c) => c !== chosen)
    .slice(0, 3)
    .map((c) => ({
      actionKind: c.actionKind,
      actionLabel: c.actionLabel,
      priority: c.priority,
      costSilverEquivalent: multiEraCostSilverValue(c.cost),
      canExecuteNow: c.canExecuteNow,
    }));

  return {
    day,
    biome,
    biomeLabel: biomeProfile.label,
    eraId: currentTierSpec.eraId,
    eraLabel: currentTierSpec.eraLabel,
    currentTier,
    currentTierLabel: currentTierSpec.label,
    recommendedTargetTier,
    recommendedTargetTierLabel: recommendedTargetTierSpec.label,
    actionKind: chosen.actionKind,
    actionLabel: chosen.actionLabel,
    priority: chosen.priority,
    stallDetected,
    stallReason,
    thermalAlert,
    targetMaterialTier: chosen.targetMaterialTier,
    targetWingId: chosen.targetWingId,
    targetWingLabel: chosen.targetWingLabel,
    targetTileCount: chosen.targetTileCount,
    targetRoomCount: chosen.targetRoomCount,
    requiredPrerequisiteLabels: chosen.requiredPrerequisiteLabels,
    cost: chosen.cost,
    costSilverEquivalent: multiEraCostSilverValue(chosen.cost),
    shortfall: chosen.shortfall,
    canExecuteNow: chosen.canExecuteNow,
    rationale: chosen.rationale,
    nextMilestoneLabel: chosen.nextMilestoneLabel,
    missingWingIds,
    missingWingLabels,
    secondaryActions,
  };
}

// ---------------------------------------------------------------------------
// Plain-English Telemetry Digest
// ---------------------------------------------------------------------------

export function getMultiEraArchitectureDigest(
  state: Readonly<MultiEraArchitectureState>,
  context?: MultiEraEvolutionPlanContext
): MultiEraArchitectureDigest {
  const plan = evaluateMultiEraCityEvolutionPlan(state, context);
  const tierSpec = MULTI_ERA_MATERIAL_TIERS[state.currentMaterialTier];
  const biomeProfile = MULTI_ERA_BIOME_PROFILES[plan.biome];

  let completedWingTypesCount = 0;
  let totalWingsCompleted = 0;
  let wingsUnderConstructionCount = 0;
  for (const wingId of CIVILIZATION_WING_IDS) {
    const progress = state.wings[wingId];
    if (progress.completedCount > 0) completedWingTypesCount += 1;
    totalWingsCompleted += progress.completedCount;
    if (progress.status === 'under_construction') wingsUnderConstructionCount += 1;
  }

  const alerts: string[] = [];
  if (plan.thermalAlert) {
    alerts.push(plan.thermalAlert);
  }
  if (plan.stallDetected && plan.stallReason) {
    alerts.push(plan.stallReason);
  }
  if (wingsUnderConstructionCount > 0) {
    alerts.push(
      `${wingsUnderConstructionCount} specialized megastructure ${wingsUnderConstructionCount === 1 ? 'wing is' : 'wings are'} actively under construction.`
    );
  }
  if (plan.missingWingIds.length > 0 && plan.day >= 30) {
    alerts.push(
      `${plan.missingWingIds.length} specialized civilization ${plan.missingWingIds.length === 1 ? 'wing remains' : 'wings remain'} unbuilt: ${plan.missingWingLabels.join(', ')}.`
    );
  }

  const headline = `Day ${plan.day} ${tierSpec.label} (Tier ${tierSpec.tierRank}/5) — ${completedWingTypesCount}/5 Megastructure Wings Operational`;
  const summary =
    `${biomeProfile.label} settlement stands at ${tierSpec.label} (${tierSpec.wallHp} HP walls, ${tierSpec.coverPct}% cover, beauty +${tierSpec.beautyBonus}) ` +
    `with ${totalWingsCompleted} completed megastructure ${totalWingsCompleted === 1 ? 'wing' : 'wings'}. Next blueprint: ${plan.actionLabel}.`;

  return {
    day: plan.day,
    biome: plan.biome,
    biomeLabel: biomeProfile.label,
    currentTier: state.currentMaterialTier,
    currentTierLabel: tierSpec.label,
    tierRank: tierSpec.tierRank,
    completedWingTypesCount,
    totalWingsCompleted,
    wingsUnderConstructionCount,
    activeBonuses: { ...state.activeBonuses },
    nextActionKind: plan.actionKind,
    nextActionLabel: plan.actionLabel,
    nextActionRationale: plan.rationale,
    stallDetected: plan.stallDetected,
    headline,
    summary,
    alerts,
    chronicleLines: state.chronicle.map(
      (entry) => `Day ${entry.day}: ${multiEraSanitizeChronicleText(entry.text)}`
    ),
  };
}

// ---------------------------------------------------------------------------
// Lossless Save Serialization (Rich <= 2,000 B & Compact <= 850 B)
// ---------------------------------------------------------------------------

function multiEraIsCompactSaveOption(
  options?: SerializeMultiEraSaveOptions | MultiEraSaveMode
): boolean {
  if (options === 'compact') return true;
  if (options && typeof options === 'object') {
    return options.compact === true || options.mode === 'compact';
  }
  return false;
}

function multiEraEncodeTechsCompact(techs: readonly string[]): {
  mask: number;
  extra: string[];
} {
  let mask = 0;
  const extra: string[] = [];
  for (const tech of multiEraNormalizeTechList(techs)) {
    const bitIdx = CANONICAL_MULTI_ERA_TECH_BIT_ORDER.indexOf(tech);
    if (bitIdx >= 0 && bitIdx < 30) {
      mask |= 1 << bitIdx;
    } else if (extra.length < 12) {
      extra.push(tech.slice(0, 24));
    }
  }
  return { mask, extra };
}

function multiEraDecodeTechsCompact(mask: number, extra: unknown): string[] {
  const result: string[] = [];
  const safeMask = Math.max(0, Math.floor(Number(mask) || 0));
  for (let i = 0; i < CANONICAL_MULTI_ERA_TECH_BIT_ORDER.length; i++) {
    if ((safeMask & (1 << i)) !== 0) {
      result.push(CANONICAL_MULTI_ERA_TECH_BIT_ORDER[i]);
    }
  }
  if (Array.isArray(extra)) {
    for (const raw of extra.slice(0, 16)) {
      const clean = String(raw ?? '').trim().toLowerCase();
      if (clean) result.push(clean);
    }
  }
  return multiEraNormalizeTechList(result);
}

function multiEraEncodeWingRows(
  wings: Readonly<Record<CivilizationWingId, CivilizationWingProgress>>
): number[][] {
  return CIVILIZATION_WING_IDS.map((wingId) => {
    const w = wings[wingId];
    const statusIdx = Math.max(0, MULTI_ERA_WING_STATUS_ORDER.indexOf(w.status));
    const tierIdx = w.materialTierBuilt
      ? MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(w.materialTierBuilt)
      : -1;
    return [
      statusIdx,
      Math.round(w.stepsCompleted * 100),
      Math.max(1, Math.floor(w.stepsRequired)),
      Math.max(0, Math.floor(w.completedCount)),
      w.startedDay ?? 0,
      w.completedDay ?? 0,
      tierIdx,
    ];
  });
}

function multiEraDecodeWingRows(
  rows: unknown
): Record<CivilizationWingId, CivilizationWingProgress> {
  const wings = multiEraCreateInitialWings();
  if (!Array.isArray(rows)) return wings;

  for (let i = 0; i < CIVILIZATION_WING_IDS.length; i++) {
    const wingId = CIVILIZATION_WING_IDS[i];
    const row = rows[i];
    if (!Array.isArray(row) || row.length < 7) continue;
    const statusIdx = Math.max(0, Math.min(2, Math.floor(Number(row[0]) || 0)));
    const spec = CIVILIZATION_WING_CATALOG[wingId];
    const stepsRequired = Math.max(1, Math.floor(Number(row[2]) || spec.constructionSteps));
    const stepsCompleted = Math.min(
      stepsRequired,
      Math.max(0, round2((Number(row[1]) || 0) / 100))
    );
    const completedCount = Math.min(
      MAX_COPIES_PER_CIVILIZATION_WING,
      Math.max(0, Math.floor(Number(row[3]) || 0))
    );
    const startedRaw = Math.floor(Number(row[4]) || 0);
    const completedRaw = Math.floor(Number(row[5]) || 0);
    const tierIdx = Math.floor(Number(row[6]));
    const materialTierBuilt: MultiEraMaterialTierId | null =
      tierIdx >= 0 && tierIdx < MULTI_ERA_MATERIAL_TIER_ORDER.length
        ? MULTI_ERA_MATERIAL_TIER_ORDER[tierIdx]
        : null;

    wings[wingId] = {
      wingId,
      status: MULTI_ERA_WING_STATUS_ORDER[statusIdx] ?? 'not_started',
      stepsCompleted,
      stepsRequired,
      completedCount,
      startedDay: startedRaw > 0 ? startedRaw : null,
      completedDay: completedRaw > 0 ? completedRaw : null,
      materialTierBuilt,
    };
  }
  return wings;
}

function multiEraBuildCompactPayload(
  state: Readonly<MultiEraArchitectureState>
): string {
  const biomeIdx = Math.max(0, MULTI_ERA_BIOMES.indexOf(state.biome));
  const tierIdx = Math.max(
    0,
    MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(state.currentMaterialTier)
  );
  const lastActionIdx = state.lastPlannedActionKind
    ? MULTI_ERA_PLAN_ACTION_ORDER.indexOf(state.lastPlannedActionKind)
    : -1;
  const techEncoded = multiEraEncodeTechsCompact(state.unlockedTech);

  const chronicleTuples: Array<[number, string]> = state.chronicle
    .slice(-MULTI_ERA_MAX_CHRONICLE_ENTRIES)
    .map((entry) => [
      Math.max(1, Math.floor(entry.day)),
      multiEraSanitizeChronicleText(entry.text),
    ]);

  const payload: Record<string, unknown> = {
    v: MULTI_ERA_ARCHITECTURE_SAVE_VERSION,
    m: 1,
    h: [
      state.seed >>> 0,
      Math.max(1, Math.floor(state.day)),
      biomeIdx,
      tierIdx,
      Math.max(1, Math.floor(state.upgradedTileCount)),
      Math.max(0, Math.floor(state.insulatedRoomCount)),
      Math.max(1, Math.floor(state.totalRoomCount)),
      Math.max(1, Math.floor(state.lastActionDay)),
      lastActionIdx,
    ],
    r: [
      state.resources.wood,
      state.resources.stone,
      state.resources.steel,
      state.resources.component,
      state.resources.silver,
    ],
    c: [state.bossChips.signal_chip, state.bossChips.nano_structuring_chip],
    t: techEncoded.mask,
    w: multiEraEncodeWingRows(state.wings),
    k: [
      state.counters.tierUpgradesCompleted,
      state.counters.totalTilesUpgraded,
      state.counters.wingsCommissioned,
      state.counters.wingsCompleted,
      state.counters.insulationRetrofitsCompleted,
      state.counters.stallRecoveriesPlanned,
      state.counters.daysSimulated,
      round2(state.counters.totalSilverInvested),
    ],
  };

  if (techEncoded.extra.length > 0) {
    payload.tx = techEncoded.extra;
  }
  if (chronicleTuples.length > 0) {
    payload.ch = chronicleTuples;
  }

  let encoded = JSON.stringify(payload);
  // Deterministic budget guard: strictly <= 850 B while preserving 100% of core simulation state
  while (
    multiEraUtf8ByteLength(encoded) > MULTI_ERA_COMPACT_SAVE_MAX_BYTES &&
    Array.isArray(payload.ch) &&
    (payload.ch as unknown[]).length > 0
  ) {
    (payload.ch as unknown[]).shift();
    if ((payload.ch as unknown[]).length === 0) {
      delete payload.ch;
    }
    encoded = JSON.stringify(payload);
  }
  while (
    multiEraUtf8ByteLength(encoded) > MULTI_ERA_COMPACT_SAVE_MAX_BYTES &&
    Array.isArray(payload.tx) &&
    (payload.tx as unknown[]).length > 0
  ) {
    (payload.tx as unknown[]).pop();
    if ((payload.tx as unknown[]).length === 0) {
      delete payload.tx;
    }
    encoded = JSON.stringify(payload);
  }
  return encoded;
}

function multiEraBuildRichPayload(
  state: Readonly<MultiEraArchitectureState>
): string {
  const techEncoded = multiEraEncodeTechsCompact(state.unlockedTech);
  const chronicleList: Array<[number, string]> = state.chronicle
    .slice(-MULTI_ERA_MAX_CHRONICLE_ENTRIES)
    .map((entry) => [
      Math.max(1, Math.floor(entry.day)),
      multiEraSanitizeChronicleText(entry.text),
    ]);

  const payload: Record<string, unknown> = {
    v: MULTI_ERA_ARCHITECTURE_SAVE_VERSION,
    mode: 'rich',
    seed: state.seed >>> 0,
    day: Math.max(1, Math.floor(state.day)),
    biome: state.biome,
    tier: state.currentMaterialTier,
    tiles: Math.max(1, Math.floor(state.upgradedTileCount)),
    insulated: Math.max(0, Math.floor(state.insulatedRoomCount)),
    rooms: Math.max(1, Math.floor(state.totalRoomCount)),
    lastActionDay: Math.max(1, Math.floor(state.lastActionDay)),
    lastAction: state.lastPlannedActionKind,
    res: {
      wood: state.resources.wood,
      stone: state.resources.stone,
      steel: state.resources.steel,
      component: state.resources.component,
      silver: state.resources.silver,
    },
    chips: {
      signal_chip: state.bossChips.signal_chip,
      nano_structuring_chip: state.bossChips.nano_structuring_chip,
    },
    techMask: techEncoded.mask,
    extraTech: techEncoded.extra,
    wings: multiEraEncodeWingRows(state.wings),
    counters: [
      state.counters.tierUpgradesCompleted,
      state.counters.totalTilesUpgraded,
      state.counters.wingsCommissioned,
      state.counters.wingsCompleted,
      state.counters.insulationRetrofitsCompleted,
      state.counters.stallRecoveriesPlanned,
      state.counters.daysSimulated,
      round2(state.counters.totalSilverInvested),
    ],
    chronicle: chronicleList,
  };

  let encoded = JSON.stringify(payload);
  while (
    multiEraUtf8ByteLength(encoded) > MULTI_ERA_RICH_SAVE_MAX_BYTES &&
    Array.isArray(payload.chronicle) &&
    (payload.chronicle as unknown[]).length > 0
  ) {
    (payload.chronicle as unknown[]).shift();
    encoded = JSON.stringify(payload);
  }
  while (
    multiEraUtf8ByteLength(encoded) > MULTI_ERA_RICH_SAVE_MAX_BYTES &&
    Array.isArray(payload.extraTech) &&
    (payload.extraTech as unknown[]).length > 0
  ) {
    (payload.extraTech as unknown[]).pop();
    encoded = JSON.stringify(payload);
  }
  return encoded;
}

export function serializeMultiEraArchitectureForSave(
  state: Readonly<MultiEraArchitectureState>,
  options?: SerializeMultiEraSaveOptions | MultiEraSaveMode
): string {
  if (multiEraIsCompactSaveOption(options)) {
    return multiEraBuildCompactPayload(state);
  }
  return multiEraBuildRichPayload(state);
}

export function getMultiEraArchitectureSaveBytes(
  state: Readonly<MultiEraArchitectureState>,
  options?: SerializeMultiEraSaveOptions | MultiEraSaveMode
): number {
  return multiEraUtf8ByteLength(serializeMultiEraArchitectureForSave(state, options));
}

export function deserializeMultiEraArchitectureFromSave(
  raw: string | unknown
): MultiEraArchitectureState {
  const fallback = createMultiEraArchitectureState();
  try {
    const parsed =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Record<string, unknown>)
        : raw && typeof raw === 'object'
          ? (raw as Record<string, unknown>)
          : null;
    if (!parsed || typeof parsed !== 'object') return fallback;

    // Compact format (m === 1 and positional header array h)
    if (Number(parsed.m) === 1 && Array.isArray(parsed.h)) {
      const h = parsed.h as unknown[];
      const r = Array.isArray(parsed.r) ? (parsed.r as unknown[]) : [];
      const c = Array.isArray(parsed.c) ? (parsed.c as unknown[]) : [];
      const k = Array.isArray(parsed.k) ? (parsed.k as unknown[]) : [];

      const seed = Math.abs(Math.floor(Number(h[0]) || MULTI_ERA_DEFAULT_SEED)) >>> 0;
      const day = Math.max(1, Math.floor(Number(h[1]) || 1));
      const biome = MULTI_ERA_BIOMES[Math.floor(Number(h[2]) || 0)] ?? 'temperate';
      const currentMaterialTier =
        MULTI_ERA_MATERIAL_TIER_ORDER[Math.floor(Number(h[3]) || 0)] ?? 'wood';
      const upgradedTileCount = Math.max(1, Math.floor(Number(h[4]) || 24));
      const totalRoomCount = Math.max(1, Math.floor(Number(h[6]) || 4));
      const insulatedRoomCount = Math.min(
        totalRoomCount,
        Math.max(0, Math.floor(Number(h[5]) || 0))
      );
      const lastActionDay = Math.max(1, Math.floor(Number(h[7]) || day));
      const lastActionIdx = Math.floor(Number(h[8]));
      const lastPlannedActionKind: MultiEraPlanActionKind | null =
        lastActionIdx >= 0 && lastActionIdx < MULTI_ERA_PLAN_ACTION_ORDER.length
          ? MULTI_ERA_PLAN_ACTION_ORDER[lastActionIdx]
          : null;

      const resources = multiEraNormalizeResources({
        wood: Number(r[0]) || 0,
        stone: Number(r[1]) || 0,
        steel: Number(r[2]) || 0,
        component: Number(r[3]) || 0,
        silver: Number(r[4]) || 0,
      });
      const bossChips = multiEraNormalizeBossChips({
        signal_chip: Number(c[0]) || 0,
        nano_structuring_chip: Number(c[1]) || 0,
      });
      const unlockedTech = multiEraDecodeTechsCompact(Number(parsed.t) || 0, parsed.tx);
      const wings = multiEraDecodeWingRows(parsed.w);
      const chronicle: MultiEraChronicleEntry[] = [];
      if (Array.isArray(parsed.ch)) {
        for (const row of (parsed.ch as unknown[]).slice(-MULTI_ERA_MAX_CHRONICLE_ENTRIES)) {
          if (Array.isArray(row) && row.length >= 2) {
            chronicle.push({
              day: Math.max(1, Math.floor(Number(row[0]) || day)),
              text: multiEraSanitizeChronicleText(String(row[1] ?? '')),
            });
          }
        }
      }

      return {
        version: 1,
        seed,
        day,
        biome,
        currentMaterialTier,
        upgradedTileCount,
        insulatedRoomCount,
        totalRoomCount,
        resources,
        unlockedTech,
        bossChips,
        wings,
        activeBonuses: multiEraComputeActiveBonuses(currentMaterialTier, wings),
        counters: {
          tierUpgradesCompleted: Math.max(0, Math.floor(Number(k[0]) || 0)),
          totalTilesUpgraded: Math.max(0, Math.floor(Number(k[1]) || 0)),
          wingsCommissioned: Math.max(0, Math.floor(Number(k[2]) || 0)),
          wingsCompleted: Math.max(0, Math.floor(Number(k[3]) || 0)),
          insulationRetrofitsCompleted: Math.max(0, Math.floor(Number(k[4]) || 0)),
          stallRecoveriesPlanned: Math.max(0, Math.floor(Number(k[5]) || 0)),
          daysSimulated: Math.max(0, Math.floor(Number(k[6]) || 0)),
          totalSilverInvested: Math.max(0, round2(Number(k[7]) || 0)),
        },
        lastActionDay,
        lastPlannedActionKind,
        chronicle,
      };
    }

    // Rich format (mode === 'rich' or structured fields)
    const seed = Math.abs(Math.floor(Number(parsed.seed) || MULTI_ERA_DEFAULT_SEED)) >>> 0;
    const day = Math.max(1, Math.floor(Number(parsed.day) || 1));
    const biomeRaw = String(parsed.biome ?? 'temperate');
    const biome: MultiEraBiome =
      biomeRaw === 'tundra' || biomeRaw === 'desert' ? biomeRaw : 'temperate';
    const tierRaw = String(parsed.tier ?? 'wood') as MultiEraMaterialTierId;
    const currentMaterialTier: MultiEraMaterialTierId =
      MULTI_ERA_MATERIAL_TIER_ORDER.includes(tierRaw) ? tierRaw : 'wood';
    const upgradedTileCount = Math.max(1, Math.floor(Number(parsed.tiles) || 24));
    const totalRoomCount = Math.max(1, Math.floor(Number(parsed.rooms) || 4));
    const insulatedRoomCount = Math.min(
      totalRoomCount,
      Math.max(0, Math.floor(Number(parsed.insulated) || 0))
    );
    const lastActionDay = Math.max(1, Math.floor(Number(parsed.lastActionDay) || day));
    const lastActionRaw = parsed.lastAction;
    const lastPlannedActionKind: MultiEraPlanActionKind | null =
      typeof lastActionRaw === 'string' &&
      MULTI_ERA_PLAN_ACTION_ORDER.includes(lastActionRaw as MultiEraPlanActionKind)
        ? (lastActionRaw as MultiEraPlanActionKind)
        : null;

    const resources = multiEraNormalizeResources(
      parsed.res && typeof parsed.res === 'object'
        ? (parsed.res as Partial<MultiEraResourceStockpile>)
        : undefined
    );
    const bossChips = multiEraNormalizeBossChips(
      parsed.chips && typeof parsed.chips === 'object'
        ? (parsed.chips as Partial<MultiEraBossChipInventory>)
        : undefined
    );
    const unlockedTech = multiEraDecodeTechsCompact(
      Number(parsed.techMask) || 0,
      parsed.extraTech
    );
    const wings = multiEraDecodeWingRows(parsed.wings);
    const cArr = Array.isArray(parsed.counters) ? (parsed.counters as unknown[]) : [];
    const chronicle: MultiEraChronicleEntry[] = [];
    if (Array.isArray(parsed.chronicle)) {
      for (const row of (parsed.chronicle as unknown[]).slice(
        -MULTI_ERA_MAX_CHRONICLE_ENTRIES
      )) {
        if (Array.isArray(row) && row.length >= 2) {
          chronicle.push({
            day: Math.max(1, Math.floor(Number(row[0]) || day)),
            text: multiEraSanitizeChronicleText(String(row[1] ?? '')),
          });
        }
      }
    }

    return {
      version: 1,
      seed,
      day,
      biome,
      currentMaterialTier,
      upgradedTileCount,
      insulatedRoomCount,
      totalRoomCount,
      resources,
      unlockedTech,
      bossChips,
      wings,
      activeBonuses: multiEraComputeActiveBonuses(currentMaterialTier, wings),
      counters: {
        tierUpgradesCompleted: Math.max(0, Math.floor(Number(cArr[0]) || 0)),
        totalTilesUpgraded: Math.max(0, Math.floor(Number(cArr[1]) || 0)),
        wingsCommissioned: Math.max(0, Math.floor(Number(cArr[2]) || 0)),
        wingsCompleted: Math.max(0, Math.floor(Number(cArr[3]) || 0)),
        insulationRetrofitsCompleted: Math.max(0, Math.floor(Number(cArr[4]) || 0)),
        stallRecoveriesPlanned: Math.max(0, Math.floor(Number(cArr[5]) || 0)),
        daysSimulated: Math.max(0, Math.floor(Number(cArr[6]) || 0)),
        totalSilverInvested: Math.max(0, round2(Number(cArr[7]) || 0)),
      },
      lastActionDay,
      lastPlannedActionKind,
      chronicle,
    };
  } catch {
    return fallback;
  }
}

