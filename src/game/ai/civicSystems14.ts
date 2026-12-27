import { getColonyIndex, getRoomAt, type RoomInfo } from '../colonyIndex';
import { TECH_TREE } from '../constants';
import { getColonyPower } from '../engine';
import { isAtCamp } from '../character/journey';
import { canColonyReach, findPath } from '../pathfinding';
import type { GameState, Pawn, SkillKey, StructureType, TechId } from '../types';
import { evaluateWildlifePressure, getAnimalHusbandryState } from './animalHusbandry';
import type { Point } from './planTypes';
import { analyzeStructuralSupport } from './structuralSupport';
import { getWeatherWardrobeState } from './weatherWardrobe';

// ============================================================================
// v1.4.0 Civic Growth Systems:
// - Settlement Progression Tiers (RF-188) & Civic Institutions (RF-089, RF-093)
// - Water & Ventilation Supply Graph (RF-278)
// - Discovery-Driven Tech Inspiration (RF-241)
// - Layered Goal Reviewer (RF-307)
// ============================================================================

export type SettlementTierId =
  | 'camp'
  | 'productive_village'
  | 'powered_settlement'
  | 'civic_town'
  | 'regional_network';

export const SETTLEMENT_TIERS: readonly SettlementTierId[] = [
  'camp',
  'productive_village',
  'powered_settlement',
  'civic_town',
  'regional_network',
] as const;

export const SETTLEMENT_TIER_LABELS: Record<SettlementTierId, string> = {
  camp: 'Frontier Camp',
  productive_village: 'Productive Village',
  powered_settlement: 'Powered Settlement',
  civic_town: 'Civic Town',
  regional_network: 'Regional Network',
};

export type CivicFacilityId = 'water_well' | 'schoolroom' | 'clinic' | 'tavern' | 'library';

export interface CivicFacilityStatus {
  id: CivicFacilityId;
  label: string;
  active: boolean;
  roomId: number | null;
  location: Point | null;
  qualityScore: number; // 0..100
  requirementsMet: string[];
  missingRequirements: string[];
  bonusSummary: string;
}

export interface CivicModifiers {
  cropGrowthBonus: number;
  hygieneBonus: number;
  learningRateBonus: number;
  youthGrowthBonus: number;
  healRateBonus: number;
  joyRecoveryBonus: number;
  moodBonus: number;
  researchSpeedBonus: number;
}

export interface TierRequirementCheck {
  id: string;
  label: string;
  met: boolean;
  current: number;
  target: number;
}

export interface SettlementProgressionReport {
  currentTier: SettlementTierId;
  tierIndex: number;
  tierLabel: string;
  reachedTiers: Partial<Record<SettlementTierId, number>>;
  facilities: Record<CivicFacilityId, CivicFacilityStatus>;
  unlockedFacilities: CivicFacilityId[];
  modifiers: CivicModifiers;
  nextTier: SettlementTierId | null;
  nextTierLabel: string | null;
  nextTierProgress: number; // 0..100
  nextTierRequirements: TierRequirementCheck[];
  summary: string;
}

export interface SchoolSessionRecord {
  id: string;
  day: number;
  gameTime: number;
  roomId: number;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  skill: SkillKey;
  skillXpGain: number;
  youthGrowthGain: number;
}

// ----------------------------------------------------------------------------
// Water & Ventilation Supply Graph Types (RF-278)
// ----------------------------------------------------------------------------

export type UtilityNetworkKind = 'water' | 'ventilation';
export type UtilityNodeRole = 'source' | 'junction' | 'consumer';
export type UtilityPriority = 1 | 2 | 3 | 4 | 5;
export type UtilityConsumerCategory =
  | 'clinic'
  | 'kitchen'
  | 'quarters'
  | 'crops'
  | 'industry'
  | 'civic'
  | 'storage';

export interface UtilityNode {
  id: string;
  network: UtilityNetworkKind;
  role: UtilityNodeRole;
  label: string;
  x: number;
  y: number;
  priority: UtilityPriority;
  capacity: number; // positive for sources
  demand: number; // positive for consumers
  operational: boolean;
  category?: UtilityConsumerCategory;
  roomId?: number;
}

export interface UtilityConduit {
  id: string;
  network: UtilityNetworkKind;
  fromId: string;
  toId: string;
  kind: 'pipe' | 'vent';
  capacity: number;
  operational: boolean;
  blockedReason?: string;
}

export interface UtilityConsumerDegradation {
  efficiencyMultiplier: number; // 0.35..1.0
  moodPenalty: number; // <= 0
  healthRisk: number; // 0..1
  cleanlinessPenalty: number; // 0..0.5
  cropGrowthMultiplier: number; // 0.45..1.15
  airQuality?: 'fresh' | 'stuffy' | 'stale' | 'hazardous';
  reason: string;
}

export interface UtilityConsumerEvaluation {
  nodeId: string;
  label: string;
  category: UtilityConsumerCategory;
  priority: UtilityPriority;
  roomId?: number;
  connected: boolean;
  demand: number;
  supplied: number;
  satisfactionRatio: number; // 0..1
  status: 'supplied' | 'rationed' | 'starved' | 'disconnected';
  degradation: UtilityConsumerDegradation;
}

export interface UtilityNetworkReport {
  network: UtilityNetworkKind;
  status: 'optimal' | 'strained' | 'shortage' | 'collapsed' | 'recovering';
  totalCapacity: number;
  effectiveCapacity: number;
  totalDemand: number;
  totalSupplied: number;
  coverageRatio: number; // 0..1
  activeSourceCount: number;
  brokenConduitCount: number;
  consumers: UtilityConsumerEvaluation[];
  shortageConsumerIds: string[];
  disconnectedConsumerIds: string[];
  shortageActive: boolean;
  shortageTicks: number;
  recoveryCount: number;
  lastRecoveredAt: number | null;
  summary: string;
}

// ----------------------------------------------------------------------------
// Discovery-Driven Tech Inspiration Types (RF-241)
// ----------------------------------------------------------------------------

export type DiscoveryTriggerKind =
  | 'tool_use'
  | 'structure_use'
  | 'salvage'
  | 'field_observation';

export interface TechDiscoveryRule {
  sourceKey: string;
  techId: TechId;
  triggerKind: DiscoveryTriggerKind;
  label: string;
  insightRatio: number; // fraction of tech cost awarded (e.g. 0.2 = 20%)
  minInsightPoints: number;
}

export interface TechDiscoveryReceipt {
  id: string;
  techId: TechId;
  techName: string;
  triggerKind: DiscoveryTriggerKind;
  sourceKey: string;
  sourceLabel: string;
  workerId: string;
  workerName: string;
  site: Point;
  route: Point[];
  routeLength: number;
  discoveredAt: number;
  discoveredDay: number;
  insightPoints: number;
  progressAfter: number;
  techCost: number;
  unlockedNow: boolean;
  summary: string;
}

// ----------------------------------------------------------------------------
// Layered Goal Reviewer Types (RF-307)
// ----------------------------------------------------------------------------

export type CampaignAmbitionKind =
  | 'civic_prosperity'
  | 'orbital_escape'
  | 'regional_network'
  | 'enduring_sanctuary';

export interface ShortTaskGoal {
  id: string;
  label: string;
  category: 'survival' | 'utility' | 'construction' | 'research' | 'husbandry' | 'weather' | 'structural';
  urgency: 'critical' | 'high' | 'normal';
  ownerId?: string;
  ownerName?: string;
  progress: number; // 0..100
  blocker?: string;
  linkedAgendaId: string;
}

export interface SessionAgendaGoal {
  id: string;
  label: string;
  horizonDays: number;
  progress: number; // 0..100
  status: 'active' | 'blocked' | 'completed';
  blocker?: string;
  linkedTaskIds: string[];
  linkedAmbitionId: string;
}

export interface CampaignAmbitionGoal {
  id: string;
  kind: CampaignAmbitionKind;
  label: string;
  progressPercent: number; // 0..100
  pillars: Array<{ id: string; label: string; done: boolean; detail: string }>;
  summary: string;
}

export interface EchoMomentEvaluation {
  id: string;
  readiness: 'not_ready' | 'emerging' | 'ready' | 'triggered';
  score: number; // 0..100
  minTierMet: boolean;
  eligibleVeterans: Array<{ id: string; name: string; score: number }>;
  preservedInstitutions: CivicFacilityId[];
  existingEchoCount: number;
  recommendedAction: string;
  narrativeSummary: string;
}

export interface GoalLayerLink {
  fromLayer: 'short_task' | 'session_agenda' | 'campaign_ambition';
  fromId: string;
  toLayer: 'session_agenda' | 'campaign_ambition' | 'echo_moment';
  toId: string;
  relation: 'advances' | 'unblocks' | 'culminates_in';
}

export interface LayeredGoalReview {
  generatedAt: number;
  day: number;
  colonyName: string;
  settlementTier: SettlementTierId;
  shortTasks: ShortTaskGoal[];
  sessionAgenda: SessionAgendaGoal[];
  campaignAmbition: CampaignAmbitionGoal;
  echoMoment: EchoMomentEvaluation;
  links: GoalLayerLink[];
  isCoherent: boolean;
  summary: string;
}

// ----------------------------------------------------------------------------
// Persistent State Schema & GameState Augmentation
// ----------------------------------------------------------------------------

interface UtilityTrackerState {
  shortageActive: boolean;
  shortageTicks: number;
  recoveryCount: number;
  lastRecoveredAt: number | null;
}

export interface CivicSystems14State {
  version: 1;
  serial: number;
  reachedTiers: Partial<Record<SettlementTierId, number>>;
  designatedRooms: Record<number, CivicFacilityId>;
  schoolSessions: SchoolSessionRecord[];
  utilityNodes: UtilityNode[];
  utilityConduits: UtilityConduit[];
  utilityTrackers: Record<UtilityNetworkKind, UtilityTrackerState>;
  discoveries: TechDiscoveryReceipt[];
  campaignAmbition: CampaignAmbitionKind;
  echoTriggeredDay: number | null;
}

declare module '../types' {
  interface GameState {
    civicSystems14?: CivicSystems14State;
  }
}

export const TECH_DISCOVERY_RULES: readonly TechDiscoveryRule[] = [
  {
    sourceKey: 'mine_steel_ore',
    techId: 'electricity',
    triggerKind: 'tool_use',
    label: 'Mining conductive steel ore veins',
    insightRatio: 0.2,
    minInsightPoints: 20,
  },
  {
    sourceKey: 'research_bench_study',
    techId: 'electricity',
    triggerKind: 'structure_use',
    label: 'Testing wiring circuits at the Research Desk',
    insightRatio: 0.15,
    minInsightPoints: 18,
  },
  {
    sourceKey: 'mine_stone',
    techId: 'stonecutting',
    triggerKind: 'tool_use',
    label: 'Quarrying fracture lines in bedrock',
    insightRatio: 0.2,
    minInsightPoints: 22,
  },
  {
    sourceKey: 'raider_gear_salvage',
    techId: 'armory',
    triggerKind: 'salvage',
    label: 'Salvaging composite plates from raider gear',
    insightRatio: 0.2,
    minInsightPoints: 30,
  },
  {
    sourceKey: 'field_triage',
    techId: 'medicine_craft',
    triggerKind: 'tool_use',
    label: 'Field triage of wounded colonists',
    insightRatio: 0.2,
    minInsightPoints: 28,
  },
  {
    sourceKey: 'med_bed_care',
    techId: 'medicine_craft',
    triggerKind: 'structure_use',
    label: 'Clinical recovery charting at a Med Bed',
    insightRatio: 0.15,
    minInsightPoints: 24,
  },
  {
    sourceKey: 'outpost_optics_salvage',
    techId: 'precision_turrets',
    triggerKind: 'salvage',
    label: 'Salvaging optical targeting servos from an outpost',
    insightRatio: 0.18,
    minInsightPoints: 38,
  },
  {
    sourceKey: 'sewing_table_craft',
    techId: 'weaving',
    triggerKind: 'structure_use',
    label: 'Drafting seam templates at the Sewing Table',
    insightRatio: 0.22,
    minInsightPoints: 20,
  },
  {
    sourceKey: 'loom_craft',
    techId: 'weaving',
    triggerKind: 'structure_use',
    label: 'Weaving reinforced cloth on the Loom',
    insightRatio: 0.18,
    minInsightPoints: 18,
  },
  {
    sourceKey: 'harvest_crop',
    techId: 'horticulture',
    triggerKind: 'tool_use',
    label: 'Selecting hardy seed heads during harvest',
    insightRatio: 0.2,
    minInsightPoints: 18,
  },
  {
    sourceKey: 'water_channel_survey',
    techId: 'irrigation',
    triggerKind: 'field_observation',
    label: 'Measuring river elevation for gravity irrigation',
    insightRatio: 0.22,
    minInsightPoints: 24,
  },
  {
    sourceKey: 'mill_grinding',
    techId: 'milling',
    triggerKind: 'structure_use',
    label: 'Calibrating millstones at the Grain Mill',
    insightRatio: 0.2,
    minInsightPoints: 22,
  },
  {
    sourceKey: 'forge_tempering',
    techId: 'metallurgy',
    triggerKind: 'structure_use',
    label: 'Quenching tool steel at the Charcoal Forge',
    insightRatio: 0.2,
    minInsightPoints: 26,
  },
  {
    sourceKey: 'herb_bench_distill',
    techId: 'herbalism',
    triggerKind: 'structure_use',
    label: 'Distilling yarrow poultices at the Herbalist Bench',
    insightRatio: 0.2,
    minInsightPoints: 24,
  },
  {
    sourceKey: 'signal_core_salvage',
    techId: 'starship',
    triggerKind: 'salvage',
    label: 'Reverse-engineering Drift-7 orbital telemetry core',
    insightRatio: 0.15,
    minInsightPoints: 55,
  },
] as const;

export function createCivicSystems14State(day = 1): CivicSystems14State {
  return {
    version: 1,
    serial: 0,
    reachedTiers: { camp: day },
    designatedRooms: {},
    schoolSessions: [],
    utilityNodes: [],
    utilityConduits: [],
    utilityTrackers: {
      water: { shortageActive: false, shortageTicks: 0, recoveryCount: 0, lastRecoveredAt: null },
      ventilation: { shortageActive: false, shortageTicks: 0, recoveryCount: 0, lastRecoveredAt: null },
    },
    discoveries: [],
    campaignAmbition: 'civic_prosperity',
    echoTriggeredDay: null,
  };
}

export function getCivicSystems14State(state: GameState): CivicSystems14State {
  if (!state.civicSystems14 || state.civicSystems14.version !== 1) {
    state.civicSystems14 = createCivicSystems14State(state.day);
  }
  return state.civicSystems14;
}

export function designateCivicRoom(
  state: GameState,
  roomId: number,
  facility: CivicFacilityId
): boolean {
  const idx = getColonyIndex(state);
  if (!idx.rooms.has(roomId)) return false;
  const civic = getCivicSystems14State(state);
  civic.designatedRooms[roomId] = facility;
  return true;
}

export function setCampaignAmbition(state: GameState, ambition: CampaignAmbitionKind): void {
  getCivicSystems14State(state).campaignAmbition = ambition;
}

export function markEchoMomentTriggered(state: GameState): void {
  getCivicSystems14State(state).echoTriggeredDay = state.day;
}

// ============================================================================
// 1. Water & Ventilation Supply Graph (RF-278)
// ============================================================================

export function addUtilityNode(state: GameState, node: UtilityNode): UtilityNode {
  const civic = getCivicSystems14State(state);
  const clean: UtilityNode = {
    ...node,
    capacity: Math.max(0, Number.isFinite(node.capacity) ? node.capacity : 0),
    demand: Math.max(0, Number.isFinite(node.demand) ? node.demand : 0),
    operational: Boolean(node.operational),
  };
  const idx = civic.utilityNodes.findIndex((n) => n.id === clean.id);
  if (idx >= 0) civic.utilityNodes[idx] = clean;
  else civic.utilityNodes.push(clean);
  return clean;
}

export function setUtilityNodeOperational(
  state: GameState,
  nodeId: string,
  operational: boolean
): boolean {
  const civic = getCivicSystems14State(state);
  const node = civic.utilityNodes.find((n) => n.id === nodeId);
  if (!node) return false;
  node.operational = operational;
  return true;
}

export function connectUtilityNodes(state: GameState, conduit: UtilityConduit): UtilityConduit {
  const civic = getCivicSystems14State(state);
  const clean: UtilityConduit = {
    ...conduit,
    capacity: Math.max(1, Number.isFinite(conduit.capacity) ? conduit.capacity : 50),
    operational: Boolean(conduit.operational),
  };
  const idx = civic.utilityConduits.findIndex((c) => c.id === clean.id);
  if (idx >= 0) civic.utilityConduits[idx] = clean;
  else civic.utilityConduits.push(clean);
  return clean;
}

export function damageUtilityConduit(
  state: GameState,
  conduitId: string,
  reason = 'Severed conduit'
): boolean {
  const civic = getCivicSystems14State(state);
  const c = civic.utilityConduits.find((item) => item.id === conduitId);
  if (!c) return false;
  c.operational = false;
  c.blockedReason = reason;
  return true;
}

export function repairUtilityConduit(state: GameState, conduitId: string): boolean {
  const civic = getCivicSystems14State(state);
  const c = civic.utilityConduits.find((item) => item.id === conduitId);
  if (!c) return false;
  c.operational = true;
  delete c.blockedReason;
  return true;
}

export function clearUtilityNetwork(state: GameState, network: UtilityNetworkKind): void {
  const civic = getCivicSystems14State(state);
  civic.utilityNodes = civic.utilityNodes.filter((n) => n.network !== network);
  civic.utilityConduits = civic.utilityConduits.filter((c) => c.network !== network);
}

/**
 * Automatically builds a live water or ventilation graph from the current colony map
 * if no explicit nodes are registered for that network (or when refresh=true).
 */
export function autoBuildUtilityGraphFromColony(
  state: GameState,
  network: UtilityNetworkKind,
  refresh = false
): { nodes: UtilityNode[]; conduits: UtilityConduit[] } {
  const civic = getCivicSystems14State(state);
  const existingNodes = civic.utilityNodes.filter((n) => n.network === network);
  if (existingNodes.length > 0 && !refresh) {
    return {
      nodes: existingNodes,
      conduits: civic.utilityConduits.filter((c) => c.network === network),
    };
  }
  clearUtilityNetwork(state, network);
  const idx = getColonyIndex(state);
  const nodes: UtilityNode[] = [];
  const conduits: UtilityConduit[] = [];

  if (network === 'water') {
    const sources: UtilityNode[] = [];
    // Irrigators act as gravity-fed cisterns/wells
    for (const tile of idx.structureTiles.irrigator ?? []) {
      if (!tile.structure || tile.structure.hp <= 0) continue;
      const src = addUtilityNode(state, {
        id: `water-src-irr-${tile.x}-${tile.y}`,
        network: 'water',
        role: 'source',
        label: 'Gravity Water Tank',
        x: tile.x,
        y: tile.y,
        priority: 1,
        capacity: 55,
        demand: 0,
        operational: !tile.fire,
      });
      sources.push(src);
      nodes.push(src);
    }

    // Natural water tiles near colony act as river/well draw points
    let nearestWater: Point | null = null;
    let bestWaterDist = Infinity;
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.tiles[y][x].terrain !== 'water') continue;
        const d = Math.hypot(x - idx.colonyCenterX, y - idx.colonyCenterY);
        if (d < bestWaterDist && d <= 22) {
          bestWaterDist = d;
          nearestWater = { x, y };
        }
      }
    }
    if (nearestWater) {
      const src = addUtilityNode(state, {
        id: `water-src-river-${nearestWater.x}-${nearestWater.y}`,
        network: 'water',
        role: 'source',
        label: 'River Intake Well',
        x: nearestWater.x,
        y: nearestWater.y,
        priority: 1,
        capacity: 45,
        demand: 0,
        operational: true,
      });
      sources.push(src);
      nodes.push(src);
    }

    // Consumers: clinics (P1), kitchens (P2), quarters/dining (P3), crops (P4), workshops (P5)
    const consumers: UtilityNode[] = [];
    for (const room of idx.rooms.values()) {
      const center = findRoomRepresentativeTile(state, room.id);
      if (!center) continue;
      if (room.kind === 'hospital') {
        consumers.push(
          addUtilityNode(state, {
            id: `water-cons-clinic-${room.id}`,
            network: 'water',
            role: 'consumer',
            label: `Clinic Room #${room.id}`,
            x: center.x,
            y: center.y,
            priority: 1,
            capacity: 0,
            demand: 14,
            operational: true,
            category: 'clinic',
            roomId: room.id,
          })
        );
      } else if (room.kind === 'kitchen') {
        consumers.push(
          addUtilityNode(state, {
            id: `water-cons-kitchen-${room.id}`,
            network: 'water',
            role: 'consumer',
            label: `Kitchen Room #${room.id}`,
            x: center.x,
            y: center.y,
            priority: 2,
            capacity: 0,
            demand: 12,
            operational: true,
            category: 'kitchen',
            roomId: room.id,
          })
        );
      } else if (room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'dining') {
        consumers.push(
          addUtilityNode(state, {
            id: `water-cons-quarters-${room.id}`,
            network: 'water',
            role: 'consumer',
            label: `${room.kind === 'dining' ? 'Hall' : 'Quarters'} #${room.id}`,
            x: center.x,
            y: center.y,
            priority: 3,
            capacity: 0,
            demand: Math.max(6, room.bedCount * 4),
            operational: true,
            category: 'quarters',
            roomId: room.id,
          })
        );
      } else if (room.kind === 'workshop') {
        consumers.push(
          addUtilityNode(state, {
            id: `water-cons-work-${room.id}`,
            network: 'water',
            role: 'consumer',
            label: `Workshop #${room.id}`,
            x: center.x,
            y: center.y,
            priority: 5,
            capacity: 0,
            demand: 8,
            operational: true,
            category: 'industry',
            roomId: room.id,
          })
        );
      }
    }

    if (idx.growTiles.length > 0) {
      const cropTile = idx.growTiles[0];
      consumers.push(
        addUtilityNode(state, {
          id: 'water-cons-crops',
          network: 'water',
          role: 'consumer',
          label: `Colony Fields (${idx.growTiles.length} tiles)`,
          x: cropTile.x,
          y: cropTile.y,
          priority: 4,
          capacity: 0,
          demand: Math.min(40, Math.max(8, Math.round(idx.growTiles.length * 0.9))),
          operational: true,
          category: 'crops',
        })
      );
    }

    nodes.push(...consumers);
    if (sources.length > 0) {
      const mainSource = sources[0];
      for (const c of consumers) {
        const pipe = connectUtilityNodes(state, {
          id: `pipe-${mainSource.id}-to-${c.id}`,
          network: 'water',
          fromId: mainSource.id,
          toId: c.id,
          kind: 'pipe',
          capacity: 120,
          operational: true,
        });
        conduits.push(pipe);
      }
      for (let i = 1; i < sources.length; i++) {
        const tie = connectUtilityNodes(state, {
          id: `pipe-tie-${sources[i].id}`,
          network: 'water',
          fromId: sources[i].id,
          toId: mainSource.id,
          kind: 'pipe',
          capacity: 120,
          operational: true,
        });
        conduits.push(tie);
      }
    }
  } else {
    // Ventilation graph: intake shaft + coolers as airflow sources, enclosed rooms as consumers
    const sources: UtilityNode[] = [];
    const intake = addUtilityNode(state, {
      id: 'vent-src-intake',
      network: 'ventilation',
      role: 'source',
      label: 'Fresh Air Intake Shaft',
      x: Math.floor(idx.colonyCenterX),
      y: Math.floor(idx.colonyCenterY),
      priority: 1,
      capacity: 42,
      demand: 0,
      operational: true,
    });
    sources.push(intake);
    nodes.push(intake);

    const power = getColonyPower(state);
    for (const tile of idx.structureTiles.cooler ?? []) {
      if (!tile.structure || tile.structure.hp <= 0) continue;
      const blower = addUtilityNode(state, {
        id: `vent-src-blower-${tile.x}-${tile.y}`,
        network: 'ventilation',
        role: 'source',
        label: 'Powered Air Handler',
        x: tile.x,
        y: tile.y,
        priority: 1,
        capacity: 30,
        demand: 0,
        operational: power.powered && state.weather.type !== 'solar_flare' && !tile.fire,
      });
      sources.push(blower);
      nodes.push(blower);
      conduits.push(
        connectUtilityNodes(state, {
          id: `vent-tie-${blower.id}`,
          network: 'ventilation',
          fromId: blower.id,
          toId: intake.id,
          kind: 'vent',
          capacity: 90,
          operational: true,
        })
      );
    }

    for (const room of idx.rooms.values()) {
      const center = findRoomRepresentativeTile(state, room.id);
      if (!center) continue;
      const priority: UtilityPriority =
        room.kind === 'hospital'
          ? 1
          : room.kind === 'kitchen'
            ? 2
            : room.kind === 'bedroom' || room.kind === 'barracks'
              ? 3
              : room.kind === 'workshop'
                ? 4
                : 5;
      const category: UtilityConsumerCategory =
        room.kind === 'hospital'
          ? 'clinic'
          : room.kind === 'kitchen'
            ? 'kitchen'
            : room.kind === 'workshop'
              ? 'industry'
              : room.kind === 'storage'
                ? 'storage'
                : 'quarters';
      const smokeLoad = room.hasHeat ? 5 : 0;
      const demand = Math.max(6, Math.round(room.tileCount * 0.45 + room.bedCount * 3 + smokeLoad));
      const cons = addUtilityNode(state, {
        id: `vent-cons-room-${room.id}`,
        network: 'ventilation',
        role: 'consumer',
        label: `Ventilation Room #${room.id} (${room.kind})`,
        x: center.x,
        y: center.y,
        priority,
        capacity: 0,
        demand,
        operational: true,
        category,
        roomId: room.id,
      });
      nodes.push(cons);
      conduits.push(
        connectUtilityNodes(state, {
          id: `vent-duct-${intake.id}-to-${cons.id}`,
          network: 'ventilation',
          fromId: intake.id,
          toId: cons.id,
          kind: 'vent',
          capacity: 80,
          operational: true,
        })
      );
    }
  }

  return { nodes, conduits };
}

function getEnvironmentalCapacityFactor(state: GameState, network: UtilityNetworkKind): number {
  if (network === 'water') {
    if (state.weather.type === 'rain') return 1.2;
    if (state.weather.type === 'heatwave') return state.biome === 'desert' ? 0.65 : 0.8;
    if (state.weather.type === 'cold_snap' && state.biome === 'tundra') return 0.75;
    return 1.0;
  }
  // Ventilation suffers during solar flares (powered air handlers) or active camp fires
  const idx = getColonyIndex(state);
  if (idx.fireTiles.length >= 3) return 0.7;
  if (state.weather.type === 'heatwave') return 0.9;
  return 1.0;
}

function buildDegradation(
  network: UtilityNetworkKind,
  category: UtilityConsumerCategory,
  satisfactionRatio: number,
  connected: boolean
): UtilityConsumerDegradation {
  if (!connected) {
    return {
      efficiencyMultiplier: 0.45,
      moodPenalty: network === 'water' ? -8 : -7,
      healthRisk: category === 'clinic' ? 0.65 : 0.35,
      cleanlinessPenalty: network === 'water' ? 0.4 : 0.25,
      cropGrowthMultiplier: category === 'crops' ? 0.5 : 1.0,
      airQuality: network === 'ventilation' ? 'hazardous' : undefined,
      reason: `Disconnected from ${network} supply graph.`,
    };
  }
  if (satisfactionRatio >= 0.95) {
    return {
      efficiencyMultiplier: 1.0,
      moodPenalty: 0,
      healthRisk: 0,
      cleanlinessPenalty: 0,
      cropGrowthMultiplier: category === 'crops' ? 1.15 : 1.0,
      airQuality: network === 'ventilation' ? 'fresh' : undefined,
      reason: `Fully supplied (${network}).`,
    };
  }
  if (satisfactionRatio >= 0.5) {
    return {
      efficiencyMultiplier: Number((0.65 + satisfactionRatio * 0.35).toFixed(2)),
      moodPenalty: -3,
      healthRisk: category === 'clinic' ? 0.2 : 0.08,
      cleanlinessPenalty: network === 'water' ? 0.18 : 0.1,
      cropGrowthMultiplier: category === 'crops' ? 0.82 : 1.0,
      airQuality: network === 'ventilation' ? 'stuffy' : undefined,
      reason: `Rationed ${network} (${Math.round(satisfactionRatio * 100)}% of demand).`,
    };
  }
  return {
    efficiencyMultiplier: Number((0.45 + satisfactionRatio * 0.35).toFixed(2)),
    moodPenalty: -6,
    healthRisk: category === 'clinic' ? 0.5 : 0.25,
    cleanlinessPenalty: network === 'water' ? 0.32 : 0.22,
    cropGrowthMultiplier: category === 'crops' ? 0.58 : 1.0,
    airQuality: network === 'ventilation' ? 'stale' : undefined,
    reason: `Severe ${network} shortage (${Math.round(satisfactionRatio * 100)}% of demand).`,
  };
}

export function evaluateUtilityNetwork(
  state: GameState,
  network: UtilityNetworkKind,
  options?: { autoDiscoverIfEmpty?: boolean; recordTransition?: boolean }
): UtilityNetworkReport {
  const civic = getCivicSystems14State(state);
  if (
    options?.autoDiscoverIfEmpty !== false &&
    !civic.utilityNodes.some((n) => n.network === network)
  ) {
    autoBuildUtilityGraphFromColony(state, network, false);
  }

  const nodes = civic.utilityNodes.filter((n) => n.network === network);
  const conduits = civic.utilityConduits.filter((c) => c.network === network);
  const nodeMap = new Map<string, UtilityNode>(nodes.map((n) => [n.id, n]));

  // Build adjacency of operational conduits
  const adj = new Map<string, Array<{ to: string; conduit: UtilityConduit }>>();
  let brokenConduitCount = 0;
  for (const c of conduits) {
    if (!c.operational) {
      brokenConduitCount++;
      continue;
    }
    if (!nodeMap.has(c.fromId) || !nodeMap.has(c.toId)) continue;
    const fromNode = nodeMap.get(c.fromId)!;
    const toNode = nodeMap.get(c.toId)!;
    if (!fromNode.operational || !toNode.operational) continue;
    if (!adj.has(c.fromId)) adj.set(c.fromId, []);
    if (!adj.has(c.toId)) adj.set(c.toId, []);
    adj.get(c.fromId)!.push({ to: c.toId, conduit: c });
    adj.get(c.toId)!.push({ to: c.fromId, conduit: c });
  }

  // Partition connected components and aggregate operational source capacity per component
  const visited = new Set<string>();
  const envFactor = getEnvironmentalCapacityFactor(state, network);
  const componentPools = new Map<string, { capacity: number; consumers: UtilityNode[] }>();

  let totalCapacity = 0;
  let effectiveCapacity = 0;
  let activeSourceCount = 0;

  for (const n of nodes) {
    if (n.role === 'source' && n.operational) {
      activeSourceCount++;
      totalCapacity += n.capacity;
      effectiveCapacity += n.capacity * envFactor;
    }
  }

  for (const startNode of nodes) {
    if (visited.has(startNode.id)) continue;
    const compId = startNode.id;
    const queue = [startNode.id];
    visited.add(startNode.id);
    let compCap = 0;
    const compConsumers: UtilityNode[] = [];

    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = nodeMap.get(curId)!;
      if (cur.role === 'source' && cur.operational) {
        compCap += cur.capacity * envFactor;
      } else if (cur.role === 'consumer' && cur.operational) {
        compConsumers.push(cur);
      }
      for (const edge of adj.get(curId) ?? []) {
        if (!visited.has(edge.to)) {
          visited.add(edge.to);
          queue.push(edge.to);
        }
      }
    }
    componentPools.set(compId, { capacity: compCap, consumers: compConsumers });
  }

  // Allocate supply strictly by consumer priority (1 = highest .. 5 = lowest) within each connected component
  const evaluations: UtilityConsumerEvaluation[] = [];
  const shortageConsumerIds: string[] = [];
  const disconnectedConsumerIds: string[] = [];
  let totalDemand = 0;
  let totalSupplied = 0;

  // Map component bottleneck: for consumers connected to sources, verify min conduit capacity along shortest path
  const pathCapToSource = (targetId: string): number => {
    const start = nodeMap.get(targetId);
    if (!start || !start.operational) return 0;
    if (start.role === 'source') return start.capacity * envFactor;
    const seen = new Set<string>([targetId]);
    const q: Array<{ id: string; bottleneck: number }> = [{ id: targetId, bottleneck: Infinity }];
    let bestCap = 0;
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const edge of adj.get(cur.id) ?? []) {
        const nextNode = nodeMap.get(edge.to);
        if (!nextNode || !nextNode.operational) continue;
        const neck = Math.min(cur.bottleneck, edge.conduit.capacity);
        if (nextNode.role === 'source') {
          if (neck > bestCap) bestCap = neck;
        }
        if (!seen.has(edge.to)) {
          seen.add(edge.to);
          q.push({ id: edge.to, bottleneck: neck });
        }
      }
    }
    return bestCap;
  };

  for (const pool of componentPools.values()) {
    let remaining = pool.capacity;
    const sortedConsumers = [...pool.consumers].sort(
      (a, b) => a.priority - b.priority || a.id.localeCompare(b.id)
    );
    for (const cons of sortedConsumers) {
      const category = cons.category ?? 'quarters';
      const demand = Math.max(0, cons.demand);
      totalDemand += demand;

      const conduitCap = pathCapToSource(cons.id);
      const connected = pool.capacity > 0 && conduitCap > 0;
      const deliverable = connected ? Math.min(remaining, conduitCap, demand) : 0;
      remaining = Math.max(0, remaining - deliverable);
      totalSupplied += deliverable;

      const ratio = demand <= 0 ? 1 : Number(Math.min(1, deliverable / demand).toFixed(2));
      const status: UtilityConsumerEvaluation['status'] = !connected
        ? 'disconnected'
        : ratio >= 0.95
          ? 'supplied'
          : ratio >= 0.5
            ? 'rationed'
            : 'starved';

      if (status === 'disconnected') disconnectedConsumerIds.push(cons.id);
      if (status !== 'supplied') shortageConsumerIds.push(cons.id);

      evaluations.push({
        nodeId: cons.id,
        label: cons.label,
        category,
        priority: cons.priority,
        roomId: cons.roomId,
        connected,
        demand: Number(demand.toFixed(1)),
        supplied: Number(deliverable.toFixed(1)),
        satisfactionRatio: ratio,
        status,
        degradation: buildDegradation(network, category, ratio, connected),
      });
    }
  }

  evaluations.sort((a, b) => a.priority - b.priority || a.nodeId.localeCompare(b.nodeId));
  const coverageRatio =
    totalDemand <= 0 ? 1 : Number(Math.min(1, totalSupplied / totalDemand).toFixed(2));
  const hasShortage = shortageConsumerIds.length > 0;

  const tracker = civic.utilityTrackers[network];
  let justRecovered = false;
  if (options?.recordTransition) {
    if (hasShortage) {
      tracker.shortageActive = true;
      tracker.shortageTicks += 1;
    } else if (tracker.shortageActive) {
      tracker.shortageActive = false;
      tracker.shortageTicks = 0;
      tracker.recoveryCount += 1;
      tracker.lastRecoveredAt = state.gameTime;
      justRecovered = true;
    }
  }

  const status: UtilityNetworkReport['status'] = justRecovered
    ? 'recovering'
    : !hasShortage
      ? 'optimal'
      : coverageRatio <= 0.25 || (totalDemand > 0 && activeSourceCount === 0)
        ? 'collapsed'
        : coverageRatio < 0.75 || disconnectedConsumerIds.length > 0
          ? 'shortage'
          : 'strained';

  const summary =
    status === 'optimal'
      ? `${network === 'water' ? 'Water' : 'Ventilation'} optimal: ${Math.round(totalSupplied)}/${Math.round(totalDemand)} demand covered across ${evaluations.length} consumer(s).`
      : status === 'recovering'
        ? `${network === 'water' ? 'Water' : 'Ventilation'} recovered to 100% coverage (${Math.round(totalSupplied)}/${Math.round(totalDemand)}).`
        : `${network === 'water' ? 'Water' : 'Ventilation'} ${status}: ${Math.round(totalSupplied)}/${Math.round(totalDemand)} supplied; ${shortageConsumerIds.length} consumer(s) degraded (${disconnectedConsumerIds.length} disconnected).`;

  return {
    network,
    status,
    totalCapacity: Number(totalCapacity.toFixed(1)),
    effectiveCapacity: Number(effectiveCapacity.toFixed(1)),
    totalDemand: Number(totalDemand.toFixed(1)),
    totalSupplied: Number(totalSupplied.toFixed(1)),
    coverageRatio,
    activeSourceCount,
    brokenConduitCount,
    consumers: evaluations,
    shortageConsumerIds,
    disconnectedConsumerIds,
    shortageActive: tracker.shortageActive,
    shortageTicks: tracker.shortageTicks,
    recoveryCount: tracker.recoveryCount,
    lastRecoveredAt: tracker.lastRecoveredAt,
    summary,
  };
}

export function stepUtilityNetworks(state: GameState): {
  water: UtilityNetworkReport;
  ventilation: UtilityNetworkReport;
} {
  return {
    water: evaluateUtilityNetwork(state, 'water', { autoDiscoverIfEmpty: true, recordTransition: true }),
    ventilation: evaluateUtilityNetwork(state, 'ventilation', {
      autoDiscoverIfEmpty: true,
      recordTransition: true,
    }),
  };
}

// ============================================================================
// 2. Civic Facilities (RF-089, RF-093) & Settlement Progression Tiers (RF-188)
// ============================================================================

function findRoomRepresentativeTile(state: GameState, roomId: number): Point | null {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (idx.roomGrid[y * w + x] === roomId) return { x, y };
    }
  }
  return null;
}

interface RoomFurnitureScan {
  room: RoomInfo;
  location: Point;
  counts: Partial<Record<StructureType, number>>;
}

function scanAllEnclosedRooms(state: GameState): RoomFurnitureScan[] {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  const map = new Map<number, RoomFurnitureScan>();

  for (const room of idx.rooms.values()) {
    if (!room.enclosed) continue;
    const loc = findRoomRepresentativeTile(state, room.id);
    if (!loc) continue;
    map.set(room.id, { room, location: loc, counts: {} });
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const rid = idx.roomGrid[y * w + x];
      if (rid <= 0) continue;
      const entry = map.get(rid);
      if (!entry) continue;
      const st = state.tiles[y][x].structure?.type;
      if (st) {
        entry.counts[st] = (entry.counts[st] ?? 0) + 1;
      }
    }
  }
  return Array.from(map.values());
}

export function evaluateCivicFacilities(state: GameState): Record<CivicFacilityId, CivicFacilityStatus> {
  const civic = getCivicSystems14State(state);
  const idx = getColonyIndex(state);
  const rooms = scanAllEnclosedRooms(state);
  const waterNet = evaluateUtilityNetwork(state, 'water', { autoDiscoverIfEmpty: true });

  // 1. Water Well & Distribution (RF-089)
  const waterSources = civic.utilityNodes.filter(
    (n) => n.network === 'water' && n.role === 'source' && n.operational
  );
  const hasIrrigator = (idx.structureCounts.irrigator ?? 0) > 0;
  const waterActive = (waterSources.length > 0 || hasIrrigator) && waterNet.coverageRatio >= 0.7;
  const waterWell: CivicFacilityStatus = {
    id: 'water_well',
    label: 'Water Well & Distribution',
    active: waterActive,
    roomId: null,
    location: waterSources[0]
      ? { x: waterSources[0].x, y: waterSources[0].y }
      : idx.structureTiles.irrigator?.[0]
        ? { x: idx.structureTiles.irrigator[0].x, y: idx.structureTiles.irrigator[0].y }
        : null,
    qualityScore: Math.round(waterNet.coverageRatio * 100),
    requirementsMet: [
      ...(waterSources.length > 0 || hasIrrigator ? ['Active water source / well'] : []),
      ...(waterNet.coverageRatio >= 0.7 ? [`Distribution coverage ${Math.round(waterNet.coverageRatio * 100)}%`] : []),
    ],
    missingRequirements: [
      ...(waterSources.length === 0 && !hasIrrigator ? ['Build an Irrigation Tank or register a Water Well'] : []),
      ...(waterNet.coverageRatio < 0.7 ? ['Restore pipe coverage to >= 70% of consumers'] : []),
    ],
    bonusSummary: '+15% crop growth and +15% colony hygiene when active.',
  };

  // 2. Clinic (RF-089)
  const clinicRoom =
    rooms.find((r) => civic.designatedRooms[r.room.id] === 'clinic' && (r.counts.med_bed ?? 0) > 0) ??
    rooms
      .filter((r) => (r.counts.med_bed ?? 0) > 0 && r.room.cleanliness >= 0.65)
      .sort((a, b) => b.room.impressiveness - a.room.impressiveness)[0];
  const clinicActive = Boolean(clinicRoom && clinicRoom.room.hasLight);
  const clinic: CivicFacilityStatus = {
    id: 'clinic',
    label: 'Colony Clinic',
    active: clinicActive,
    roomId: clinicRoom?.room.id ?? null,
    location: clinicRoom?.location ?? null,
    qualityScore: clinicRoom
      ? Math.min(100, Math.round(clinicRoom.room.impressiveness * 0.6 + clinicRoom.room.cleanliness * 40))
      : 0,
    requirementsMet: [
      ...(clinicRoom ? ['Enclosed room with Med Bed', `Cleanliness ${Math.round(clinicRoom.room.cleanliness * 100)}%`] : []),
      ...(clinicRoom?.room.hasLight ? ['Lit medical workspace'] : []),
      ...((clinicRoom?.counts.herb_bench ?? 0) > 0 ? ['Herbalist supply bench'] : []),
    ],
    missingRequirements: [
      ...(!clinicRoom ? ['Enclose a clean room (>= 65% cleanliness) with at least 1 Med Bed'] : []),
      ...(clinicRoom && !clinicRoom.room.hasLight ? ['Add a Lamp or Torch inside the clinic'] : []),
    ],
    bonusSummary: '+30% injury healing & immunity recovery speed.',
  };

  // 3. Tavern / Recreation Hall (RF-089)
  const tavernRoom =
    rooms.find(
      (r) =>
        civic.designatedRooms[r.room.id] === 'tavern' &&
        (r.counts.table ?? 0) > 0 &&
        (r.counts.horseshoe_pin ?? 0) > 0
    ) ??
    rooms
      .filter((r) => (r.counts.table ?? 0) > 0 && (r.counts.horseshoe_pin ?? 0) > 0 && r.room.hasLight)
      .sort((a, b) => b.room.impressiveness - a.room.impressiveness)[0];
  const tavernActive = Boolean(tavernRoom && tavernRoom.room.hasLight);
  const tavern: CivicFacilityStatus = {
    id: 'tavern',
    label: 'Tavern & Recreation Hall',
    active: tavernActive,
    roomId: tavernRoom?.room.id ?? null,
    location: tavernRoom?.location ?? null,
    qualityScore: tavernRoom ? tavernRoom.room.impressiveness : 0,
    requirementsMet: [
      ...(tavernRoom ? ['Enclosed hall with Dining Table & Horseshoe Pin'] : []),
      ...(tavernRoom?.room.hasLight ? ['Warm lighting for evening gatherings'] : []),
    ],
    missingRequirements: [
      ...(!tavernRoom ? ['Enclose a lit room with both a Dining Table and a Horseshoe Pin'] : []),
    ],
    bonusSummary: '+25% joy recovery & +5 colony morale bonus.',
  };

  // 4. Library / Archive (RF-089, RF-093)
  const libraryRoom =
    rooms.find(
      (r) =>
        civic.designatedRooms[r.room.id] === 'library' &&
        (r.counts.research_bench ?? 0) > 0 &&
        (r.counts.shelf ?? 0) >= 1
    ) ??
    rooms
      .filter(
        (r) =>
          (r.counts.research_bench ?? 0) > 0 &&
          (r.counts.shelf ?? 0) >= 2 &&
          r.room.hasLight
      )
      .sort((a, b) => b.room.impressiveness - a.room.impressiveness)[0];
  const libraryActive = Boolean(libraryRoom && libraryRoom.room.hasLight);
  const library: CivicFacilityStatus = {
    id: 'library',
    label: 'Archive & Library',
    active: libraryActive,
    roomId: libraryRoom?.room.id ?? null,
    location: libraryRoom?.location ?? null,
    qualityScore: libraryRoom
      ? Math.min(100, libraryRoom.room.impressiveness + (libraryRoom.counts.shelf ?? 0) * 5)
      : 0,
    requirementsMet: [
      ...(libraryRoom ? ['Enclosed room with Research Desk & Archive Shelves', 'Study lighting'] : []),
    ],
    missingRequirements: [
      ...(!libraryRoom
        ? ['Enclose a lit room with a Research Desk and 2+ Storage Shelves (or designate a Library room)']
        : []),
    ],
    bonusSummary: '+25% research speed and +15% cross-generational skill retention.',
  };

  // 5. Physical Schoolroom (RF-089, RF-093)
  const schoolRoom =
    rooms.find(
      (r) =>
        civic.designatedRooms[r.room.id] === 'schoolroom' &&
        ((r.counts.table ?? 0) > 0 || (r.counts.research_bench ?? 0) > 0) &&
        r.room.hasLight
    ) ??
    rooms
      .filter(
        (r) =>
          r.room.id !== libraryRoom?.room.id &&
          r.room.id !== tavernRoom?.room.id &&
          (r.counts.table ?? 0) > 0 &&
          (r.counts.shelf ?? 0) >= 1 &&
          r.room.hasLight
      )
      .sort((a, b) => b.room.impressiveness - a.room.impressiveness)[0];
  const schoolActive = Boolean(schoolRoom && schoolRoom.room.hasLight);
  const schoolroom: CivicFacilityStatus = {
    id: 'schoolroom',
    label: 'Physical Schoolroom',
    active: schoolActive,
    roomId: schoolRoom?.room.id ?? null,
    location: schoolRoom?.location ?? null,
    qualityScore: schoolRoom
      ? Math.min(100, Math.round(schoolRoom.room.impressiveness * 0.8 + Math.min(20, civic.schoolSessions.length * 4)))
      : 0,
    requirementsMet: [
      ...(schoolRoom ? ['Enclosed lit classroom with study Table & Shelf'] : []),
      ...(civic.schoolSessions.length > 0 ? [`${civic.schoolSessions.length} lesson(s) held`] : []),
    ],
    missingRequirements: [
      ...(!schoolRoom
        ? ['Enclose a lit room with a Table and Shelf (or designate a Schoolroom)']
        : []),
    ],
    bonusSummary: '+35% apprentice learning rate & +30% youth growth progress.',
  };

  return {
    water_well: waterWell,
    schoolroom,
    clinic,
    tavern,
    library,
  };
}

/**
 * Conducts a concrete physical schoolroom lesson (RF-089, RF-093), awarding measurable
 * skill XP and youth growth progress to an eligible student when a physical schoolroom exists.
 */
export function runSchoolroomSession(
  state: GameState,
  teacherId: string,
  studentId: string,
  skill: SkillKey
): { ok: boolean; session?: SchoolSessionRecord; reason: string } {
  const facilities = evaluateCivicFacilities(state);
  const school = facilities.schoolroom;
  if (!school.active || school.roomId == null) {
    return { ok: false, reason: 'No active physical schoolroom exists yet.' };
  }
  const teacher = state.pawns.find(
    (p) => p.id === teacherId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  const student = state.pawns.find(
    (p) => p.id === studentId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  if (!teacher || !student || teacher.id === student.id) {
    return { ok: false, reason: 'Requires two distinct active colonists at camp.' };
  }
  if (teacher.skills[skill] <= student.skills[skill]) {
    return {
      ok: false,
      reason: `${teacher.name}'s ${skill} (${teacher.skills[skill]}) must exceed ${student.name}'s (${student.skills[skill]}).`,
    };
  }

  const libraryBonus = facilities.library.active ? 1.2 : 1.0;
  const rawGain = Number((Math.min(2, 0.8 + (teacher.skills[skill] - student.skills[skill]) * 0.15) * libraryBonus).toFixed(2));
  const skillGain = Math.max(1, Math.round(rawGain));
  student.skills[skill] = Math.min(20, student.skills[skill] + skillGain);

  let youthGrowthGain = 0;
  if (student.isYouth) {
    youthGrowthGain = Math.round(14 * libraryBonus);
    student.growthProgress = Math.min(100, (student.growthProgress ?? 0) + youthGrowthGain);
  }

  const civic = getCivicSystems14State(state);
  const session: SchoolSessionRecord = {
    id: `school-${++civic.serial}`,
    day: state.day,
    gameTime: state.gameTime,
    roomId: school.roomId,
    teacherId: teacher.id,
    teacherName: teacher.name,
    studentId: student.id,
    studentName: student.name,
    skill,
    skillXpGain: skillGain,
    youthGrowthGain,
  };
  civic.schoolSessions.push(session);
  if (civic.schoolSessions.length > 40) civic.schoolSessions = civic.schoolSessions.slice(-40);

  return {
    ok: true,
    session,
    reason: `${teacher.name} taught ${student.name} ${skill} (+${skillGain}) in Schoolroom #${school.roomId}.`,
  };
}

export function evaluateSettlementProgression(state: GameState): SettlementProgressionReport {
  const civic = getCivicSystems14State(state);
  const idx = getColonyIndex(state);
  const facilities = evaluateCivicFacilities(state);
  const unlockedFacilities = (Object.keys(facilities) as CivicFacilityId[]).filter(
    (k) => facilities[k].active
  );

  const aliveColony = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const pop = aliveColony.length;
  const enclosedRooms = Array.from(idx.rooms.values()).filter((r) => r.enclosed).length;
  const workshops =
    (idx.structureCounts.stove ?? 0) +
    (idx.structureCounts.sewing_table ?? 0) +
    (idx.structureCounts.loom ?? 0) +
    (idx.structureCounts.mill ?? 0) +
    (idx.structureCounts.forge ?? 0) +
    (idx.structureCounts.herb_bench ?? 0) +
    (idx.structureCounts.research_bench ?? 0);
  const foodReserve = Math.floor(state.resources.meal + state.resources.raw_food * 0.5);
  const power = getColonyPower(state);
  const hasPowerGrid =
    Boolean(state.research.unlocked.electricity) &&
    ((idx.structureCounts.solar_panel ?? 0) > 0 || (idx.structureCounts.battery ?? 0) > 0) &&
    (power.generated > 0 || power.storedWh > 0);
  const waterNet = evaluateUtilityNetwork(state, 'water', { autoDiscoverIfEmpty: true });
  const ventNet = evaluateUtilityNetwork(state, 'ventilation', { autoDiscoverIfEmpty: true });
  const utilityStable = waterNet.coverageRatio >= 0.75 && ventNet.coverageRatio >= 0.75;
  const alliedFactions = (state.factions ?? []).filter((f) => f.goodwill >= 40).length;
  const resolvedNodes = (state.worldNodes ?? []).filter((n) => n.resolved).length;
  const echoLinks = (state.echoColonies ?? []).length;
  const regionalReach = alliedFactions + resolvedNodes + echoLinks;

  // Tier requirement ladders (RF-188)
  const reqVillage: TierRequirementCheck[] = [
    { id: 'pop_4', label: 'Colonists (>= 4)', met: pop >= 4, current: pop, target: 4 },
    { id: 'rooms_2', label: 'Enclosed rooms (>= 2)', met: enclosedRooms >= 2, current: enclosedRooms, target: 2 },
    { id: 'crops_6', label: 'Farm plots (>= 6 tiles)', met: idx.growTiles.length >= 6, current: idx.growTiles.length, target: 6 },
    { id: 'workshops_2', label: 'Production stations (>= 2)', met: workshops >= 2, current: workshops, target: 2 },
    { id: 'water_well', label: 'Active Water Well / Distribution', met: facilities.water_well.active, current: facilities.water_well.active ? 1 : 0, target: 1 },
  ];

  const reqPowered: TierRequirementCheck[] = [
    { id: 'pop_5', label: 'Colonists (>= 5)', met: pop >= 5, current: pop, target: 5 },
    { id: 'elec_tech', label: 'Electricity researched', met: Boolean(state.research.unlocked.electricity), current: state.research.unlocked.electricity ? 1 : 0, target: 1 },
    { id: 'power_grid', label: 'Active Solar / Battery grid', met: hasPowerGrid, current: hasPowerGrid ? 1 : 0, target: 1 },
    { id: 'facilities_2', label: 'Civic facilities (>= 2)', met: unlockedFacilities.length >= 2, current: unlockedFacilities.length, target: 2 },
    { id: 'food_reserve', label: 'Food reserves (>= 20)', met: foodReserve >= 20, current: foodReserve, target: 20 },
  ];

  const reqCivicTown: TierRequirementCheck[] = [
    { id: 'pop_7', label: 'Colonists (>= 7)', met: pop >= 7, current: pop, target: 7 },
    { id: 'clinic', label: 'Active Colony Clinic', met: facilities.clinic.active, current: facilities.clinic.active ? 1 : 0, target: 1 },
    { id: 'tavern', label: 'Active Tavern / Recreation Hall', met: facilities.tavern.active, current: facilities.tavern.active ? 1 : 0, target: 1 },
    { id: 'edu', label: 'Schoolroom or Library active', met: facilities.schoolroom.active || facilities.library.active, current: (facilities.schoolroom.active ? 1 : 0) + (facilities.library.active ? 1 : 0), target: 1 },
    { id: 'utilities', label: 'Water & Ventilation >= 75% covered', met: utilityStable, current: utilityStable ? 1 : 0, target: 1 },
  ];

  const reqRegional: TierRequirementCheck[] = [
    { id: 'pop_9', label: 'Colonists (>= 9)', met: pop >= 9, current: pop, target: 9 },
    { id: 'facilities_4', label: 'Civic institutions (>= 4 of 5)', met: unlockedFacilities.length >= 4, current: unlockedFacilities.length, target: 4 },
    { id: 'regional_reach', label: 'Regional ties (allies + resolved sites + Echo >= 3)', met: regionalReach >= 3, current: regionalReach, target: 3 },
    { id: 'tech_6', label: 'Technologies unlocked (>= 6)', met: Object.values(state.research.unlocked).filter(Boolean).length >= 6, current: Object.values(state.research.unlocked).filter(Boolean).length, target: 6 },
  ];

  const ladders: Array<{ tier: SettlementTierId; reqs: TierRequirementCheck[] }> = [
    { tier: 'productive_village', reqs: reqVillage },
    { tier: 'powered_settlement', reqs: reqPowered },
    { tier: 'civic_town', reqs: reqCivicTown },
    { tier: 'regional_network', reqs: reqRegional },
  ];

  let currentTier: SettlementTierId = 'camp';
  let nextTier: SettlementTierId | null = 'productive_village';
  let nextTierRequirements: TierRequirementCheck[] = reqVillage;

  for (let i = 0; i < ladders.length; i++) {
    const step = ladders[i];
    if (step.reqs.every((r) => r.met)) {
      currentTier = step.tier;
      if (civic.reachedTiers[step.tier] == null) {
        civic.reachedTiers[step.tier] = state.day;
      }
      if (i + 1 < ladders.length) {
        nextTier = ladders[i + 1].tier;
        nextTierRequirements = ladders[i + 1].reqs;
      } else {
        nextTier = null;
        nextTierRequirements = [];
      }
    } else {
      nextTier = step.tier;
      nextTierRequirements = step.reqs;
      break;
    }
  }

  const tierIndex = SETTLEMENT_TIERS.indexOf(currentTier);
  const nextTierProgress =
    nextTier == null
      ? 100
      : Math.round(
          (nextTierRequirements.filter((r) => r.met).length / Math.max(1, nextTierRequirements.length)) *
            100
        );

  const modifiers: CivicModifiers = {
    cropGrowthBonus: facilities.water_well.active ? 0.15 : 0,
    hygieneBonus: facilities.water_well.active ? 0.15 : 0,
    learningRateBonus: (facilities.schoolroom.active ? 0.35 : 0) + (facilities.library.active ? 0.15 : 0),
    youthGrowthBonus: facilities.schoolroom.active ? 0.3 : 0,
    healRateBonus: facilities.clinic.active ? 0.3 : 0,
    joyRecoveryBonus: facilities.tavern.active ? 0.25 : 0,
    moodBonus: (facilities.tavern.active ? 5 : 0) + tierIndex * 2,
    researchSpeedBonus: facilities.library.active ? 0.25 : 0,
  };

  const summary =
    nextTier == null
      ? `${SETTLEMENT_TIER_LABELS[currentTier]} achieved (${unlockedFacilities.length}/5 civic institutions active).`
      : `${SETTLEMENT_TIER_LABELS[currentTier]} (${unlockedFacilities.length}/5 civic institutions) — ${nextTierProgress}% toward ${SETTLEMENT_TIER_LABELS[nextTier]}.`;

  return {
    currentTier,
    tierIndex,
    tierLabel: SETTLEMENT_TIER_LABELS[currentTier],
    reachedTiers: { ...civic.reachedTiers },
    facilities,
    unlockedFacilities,
    modifiers,
    nextTier,
    nextTierLabel: nextTier ? SETTLEMENT_TIER_LABELS[nextTier] : null,
    nextTierProgress,
    nextTierRequirements,
    summary,
  };
}

// ============================================================================
// 3. Discovery-Driven Tech Inspiration (RF-241)
// ============================================================================

export function recordTechDiscovery(
  state: GameState,
  input: {
    workerId: string;
    sourceKey: string;
    site: Point;
    techIdOverride?: TechId;
    customLabel?: string;
  }
): { ok: boolean; receipt?: TechDiscoveryReceipt; reason: string } {
  const civic = getCivicSystems14State(state);
  const rule = TECH_DISCOVERY_RULES.find((r) => r.sourceKey === input.sourceKey);
  const techId = input.techIdOverride ?? rule?.techId;
  if (!techId) {
    return { ok: false, reason: `Unknown discovery source "${input.sourceKey}".` };
  }
  const techDef = TECH_TREE.find((t) => t.id === techId);
  if (!techDef) {
    return { ok: false, reason: `Unknown tech "${techId}".` };
  }

  // Validate worker
  const worker: Pawn | undefined = state.pawns.find(
    (p) => p.id === input.workerId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  if (!worker) {
    return { ok: false, reason: 'Discovery worker must be an alive, active colonist at camp.' };
  }

  // Validate site coordinates & reachability route
  const sx = Math.floor(input.site.x);
  const sy = Math.floor(input.site.y);
  if (sx < 0 || sy < 0 || sx >= state.width || sy >= state.height) {
    return { ok: false, reason: 'Discovery site is out of map bounds.' };
  }

  const startX = Math.floor(worker.x);
  const startY = Math.floor(worker.y);
  let route: Point[] = [];
  if (Math.abs(startX - sx) <= 1 && Math.abs(startY - sy) <= 1) {
    route = [{ x: startX, y: startY }, { x: sx, y: sy }];
  } else {
    if (!canColonyReach(state, worker.x, worker.y, sx, sy, true)) {
      return {
        ok: false,
        reason: `${worker.name} has no reachable route to discovery site (${sx}, ${sy}).`,
      };
    }
    const found = findPath(state, startX, startY, sx, sy, {
      adjacentOk: true,
      faction: 'colony',
      maxIterations: 400,
    });
    if (!found || found.length === 0) {
      return {
        ok: false,
        reason: `Could not verify path for ${worker.name} to (${sx}, ${sy}).`,
      };
    }
    route = [{ x: startX, y: startY }, ...found.map((pt) => ({ x: pt.x, y: pt.y }))];
  }

  // Prevent duplicate credit for same sourceKey + techId
  const already = civic.discoveries.find(
    (d) => d.techId === techId && d.sourceKey === input.sourceKey
  );
  if (already) {
    return {
      ok: false,
      receipt: already,
      reason: `Discovery "${input.sourceKey}" for ${techDef.name} was already recorded on Day ${already.discoveredDay}.`,
    };
  }

  if (state.research.unlocked[techId]) {
    return { ok: false, reason: `${techDef.name} is already unlocked.` };
  }

  const ratio = rule?.insightRatio ?? 0.2;
  const minPts = rule?.minInsightPoints ?? 20;
  const intelBonus = Math.min(1.35, 1 + worker.skills.intellectual * 0.03);
  const insightPoints = Math.round(Math.max(minPts, techDef.cost * ratio) * intelBonus);

  const prevProgress = state.research.progress[techId] ?? 0;
  const prereqsMet = (techDef.requires ?? []).every((req) => state.research.unlocked[req]);
  const nextProgress = Math.min(techDef.cost, prevProgress + insightPoints);
  state.research.progress[techId] = nextProgress;

  let unlockedNow = false;
  if (prereqsMet && nextProgress >= techDef.cost) {
    state.research.unlocked[techId] = true;
    unlockedNow = true;
  }

  state.discoveryFlags = state.discoveryFlags ?? {};
  const sourceLabel = input.customLabel ?? rule?.label ?? input.sourceKey;
  state.discoveryFlags[techId] = `${worker.name}: ${sourceLabel} (Day ${state.day})`;

  const receipt: TechDiscoveryReceipt = {
    id: `disc-${++civic.serial}`,
    techId,
    techName: techDef.name,
    triggerKind: rule?.triggerKind ?? 'field_observation',
    sourceKey: input.sourceKey,
    sourceLabel,
    workerId: worker.id,
    workerName: worker.name,
    site: { x: sx, y: sy },
    route,
    routeLength: Math.max(1, route.length - 1),
    discoveredAt: state.gameTime,
    discoveredDay: state.day,
    insightPoints,
    progressAfter: nextProgress,
    techCost: techDef.cost,
    unlockedNow,
    summary: `${worker.name} gained +${insightPoints} ${techDef.name} insight from ${sourceLabel} (route ${Math.max(1, route.length - 1)} tiles, Day ${state.day}).`,
  };
  civic.discoveries.push(receipt);

  return { ok: true, receipt, reason: receipt.summary };
}

export function inspectTechDiscoveries(state: GameState): {
  recorded: TechDiscoveryReceipt[];
  availableLeads: TechDiscoveryRule[];
  totalInsightAwarded: number;
} {
  const civic = getCivicSystems14State(state);
  const recordedKeys = new Set(civic.discoveries.map((d) => `${d.techId}:${d.sourceKey}`));
  const availableLeads = TECH_DISCOVERY_RULES.filter(
    (r) => !state.research.unlocked[r.techId] && !recordedKeys.has(`${r.techId}:${r.sourceKey}`)
  );
  const totalInsightAwarded = civic.discoveries.reduce((s, d) => s + d.insightPoints, 0);
  return {
    recorded: civic.discoveries.map((d) => ({ ...d, route: d.route.map((pt) => ({ ...pt })) })),
    availableLeads,
    totalInsightAwarded,
  };
}

// ============================================================================
// 4. Layered Goal Reviewer (RF-307)
// ============================================================================

export function reviewLayeredGoals(state: GameState): LayeredGoalReview {
  const civic = getCivicSystems14State(state);
  const progression = evaluateSettlementProgression(state);
  const waterNet = evaluateUtilityNetwork(state, 'water', { autoDiscoverIfEmpty: true });
  const ventNet = evaluateUtilityNetwork(state, 'ventilation', { autoDiscoverIfEmpty: true });
  const supportReport = analyzeStructuralSupport(state);
  const wildlife = evaluateWildlifePressure(state);
  const husbandry = getAnimalHusbandryState(state);
  const weatherState = getWeatherWardrobeState(state);
  const idx = getColonyIndex(state);

  const ambitionId = `ambition-${civic.campaignAmbition}`;
  const echoId = 'echo-horizon';

  // --- Layer 3: Campaign Ambition ---
  const unlockedTechCount = Object.values(state.research.unlocked).filter(Boolean).length;
  const totalTechCount = TECH_TREE.length;
  const resolvedNodes = (state.worldNodes ?? []).filter((n) => n.resolved).length;
  const alliedFactions = (state.factions ?? []).filter((f) => f.goodwill >= 40).length;

  let ambitionLabel = 'Build a Thriving Civic Town';
  let pillars: CampaignAmbitionGoal['pillars'] = [];

  if (civic.campaignAmbition === 'orbital_escape') {
    ambitionLabel = 'Orbital Launch Escape';
    pillars = [
      {
        id: 'p-elec',
        label: 'Electricity & Power Grid',
        done: Boolean(state.research.unlocked.electricity),
        detail: state.research.unlocked.electricity ? 'Electricity unlocked' : 'Research Electricity',
      },
      {
        id: 'p-turrets',
        label: 'Launch Perimeter Defenses',
        done: Boolean(state.research.unlocked.precision_turrets),
        detail: state.research.unlocked.precision_turrets ? 'Turrets unlocked' : 'Research Gun Turrets',
      },
      {
        id: 'p-starship',
        label: 'Orbital Launch Drive',
        done: Boolean(state.research.unlocked.starship),
        detail: state.research.unlocked.starship ? 'Starship tech unlocked' : 'Research Starship',
      },
      {
        id: 'p-reactor',
        label: 'Ship Reactor Constructed',
        done: (idx.structureCounts.ship_reactor ?? 0) > 0,
        detail: `${idx.structureCounts.ship_reactor ?? 0}/1 Ship Reactor`,
      },
    ];
  } else if (civic.campaignAmbition === 'regional_network') {
    ambitionLabel = 'Unite the Drift-7 Regional Network';
    pillars = [
      {
        id: 'p-tier',
        label: 'Reach Civic Town or higher',
        done: progression.tierIndex >= 3,
        detail: progression.tierLabel,
      },
      {
        id: 'p-allies',
        label: 'Forge Neighbor Alliances (>= 2)',
        done: alliedFactions >= 2,
        detail: `${alliedFactions}/2 allied factions`,
      },
      {
        id: 'p-sites',
        label: 'Resolve World Sites (>= 2)',
        done: resolvedNodes >= 2,
        detail: `${resolvedNodes}/2 resolved nodes`,
      },
      {
        id: 'p-echo',
        label: 'Establish Echo Network Link',
        done: (state.echoColonies ?? []).length >= 1,
        detail: `${(state.echoColonies ?? []).length} archived Echo colonies`,
      },
    ];
  } else if (civic.campaignAmbition === 'enduring_sanctuary') {
    ambitionLabel = 'Enduring Generational Sanctuary';
    pillars = [
      {
        id: 'p-clinic',
        label: 'Colony Clinic',
        done: progression.facilities.clinic.active,
        detail: progression.facilities.clinic.active ? 'Active' : 'Needs Med Bed room',
      },
      {
        id: 'p-school',
        label: 'Physical Schoolroom & Library',
        done: progression.facilities.schoolroom.active && progression.facilities.library.active,
        detail: `School: ${progression.facilities.schoolroom.active ? 'Yes' : 'No'}, Library: ${progression.facilities.library.active ? 'Yes' : 'No'}`,
      },
      {
        id: 'p-food',
        label: 'Food & Husbandry Security',
        done: wildlife.foodSecurityImpact === 'stable' && state.resources.meal + state.resources.raw_food >= 30,
        detail: `Wildlife: ${wildlife.foodSecurityImpact}, Food: ${Math.round(state.resources.meal + state.resources.raw_food)}`,
      },
      {
        id: 'p-util',
        label: 'Water & Ventilation Resilience',
        done: waterNet.coverageRatio >= 0.85 && ventNet.coverageRatio >= 0.85,
        detail: `Water ${Math.round(waterNet.coverageRatio * 100)}%, Vent ${Math.round(ventNet.coverageRatio * 100)}%`,
      },
    ];
  } else {
    ambitionLabel = 'Civic Town Prosperity';
    pillars = [
      {
        id: 'p-tier',
        label: 'Advance to Civic Town',
        done: progression.tierIndex >= 3,
        detail: `${progression.tierLabel} (Tier ${progression.tierIndex + 1}/5)`,
      },
      {
        id: 'p-civic',
        label: 'Activate >= 3 Civic Institutions',
        done: progression.unlockedFacilities.length >= 3,
        detail: `${progression.unlockedFacilities.length}/5 active (${progression.unlockedFacilities.join(', ') || 'none'})`,
      },
      {
        id: 'p-tech',
        label: 'Unlock >= 5 Technologies',
        done: unlockedTechCount >= 5,
        detail: `${unlockedTechCount}/${totalTechCount} techs unlocked`,
      },
      {
        id: 'p-util',
        label: 'Stabilize Water & Ventilation',
        done: waterNet.coverageRatio >= 0.8 && ventNet.coverageRatio >= 0.8,
        detail: `Water ${Math.round(waterNet.coverageRatio * 100)}%, Vent ${Math.round(ventNet.coverageRatio * 100)}%`,
      },
    ];
  }

  const campaignProgress = Math.round(
    (pillars.filter((p) => p.done).length / Math.max(1, pillars.length)) * 100
  );
  const campaignAmbition: CampaignAmbitionGoal = {
    id: ambitionId,
    kind: civic.campaignAmbition,
    label: ambitionLabel,
    progressPercent: campaignProgress,
    pillars,
    summary: `${ambitionLabel}: ${campaignProgress}% complete (${pillars.filter((p) => p.done).length}/${pillars.length} pillars).`,
  };

  // --- Layer 2: Session Agenda (1-3 Days) ---
  const sessionAgenda: SessionAgendaGoal[] = [];

  const agendaTierId = 'agenda-tier-advance';
  sessionAgenda.push({
    id: agendaTierId,
    label: progression.nextTierLabel
      ? `Advance to ${progression.nextTierLabel}`
      : 'Sustain Regional Network Leadership',
    horizonDays: 3,
    progress: progression.nextTierProgress,
    status: progression.nextTier == null ? 'completed' : 'active',
    blocker: progression.nextTierRequirements.find((r) => !r.met)?.label,
    linkedTaskIds: [],
    linkedAmbitionId: ambitionId,
  });

  const agendaInfraId = 'agenda-utilities-safety';
  const infraScore = Math.round(
    ((waterNet.coverageRatio + ventNet.coverageRatio) / 2) * 100 -
      (supportReport.hasCollapseRisk ? 25 : 0)
  );
  sessionAgenda.push({
    id: agendaInfraId,
    label: 'Maintain Utilities, Shelter & Structural Safety',
    horizonDays: 1,
    progress: Math.max(0, Math.min(100, infraScore)),
    status:
      supportReport.hasCollapseRisk || waterNet.status === 'collapsed' || ventNet.status === 'collapsed'
        ? 'blocked'
        : infraScore >= 90
          ? 'completed'
          : 'active',
    blocker: supportReport.hasCollapseRisk
      ? supportReport.summary
      : waterNet.shortageConsumerIds.length > 0
        ? waterNet.summary
        : ventNet.shortageConsumerIds.length > 0
          ? ventNet.summary
          : undefined,
    linkedTaskIds: [],
    linkedAmbitionId: ambitionId,
  });

  const agendaResearchId = 'agenda-research-discovery';
  const activeTech = state.research.activeTech
    ? TECH_TREE.find((t) => t.id === state.research.activeTech)
    : TECH_TREE.find((t) => !state.research.unlocked[t.id]);
  const techPct = activeTech
    ? Math.min(100, Math.round(((state.research.progress[activeTech.id] ?? 0) / activeTech.cost) * 100))
    : 100;
  sessionAgenda.push({
    id: agendaResearchId,
    label: activeTech ? `Research ${activeTech.name}` : 'All Technologies Researched',
    horizonDays: 2,
    progress: techPct,
    status: !activeTech ? 'completed' : 'active',
    linkedTaskIds: [],
    linkedAmbitionId: ambitionId,
  });

  const agendaFoodId = 'agenda-food-husbandry';
  const foodPct =
    wildlife.foodSecurityImpact === 'stable'
      ? 100
      : wildlife.foodSecurityImpact === 'strained'
        ? 55
        : 20;
  sessionAgenda.push({
    id: agendaFoodId,
    label: 'Secure Food Reserves, Crops & Livestock',
    horizonDays: 2,
    progress: foodPct,
    status: wildlife.foodSecurityImpact === 'threatened' ? 'blocked' : foodPct >= 95 ? 'completed' : 'active',
    blocker: wildlife.foodSecurityImpact !== 'stable' ? wildlife.mitigations[0] : undefined,
    linkedTaskIds: [],
    linkedAmbitionId: ambitionId,
  });

  // --- Layer 1: Short Tasks (Immediate Actions) ---
  const shortTasks: ShortTaskGoal[] = [];
  const aliveCols = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));

  const wounded = aliveCols.filter((p) => p.downed || p.bleeding > 0.05 || p.hp < p.maxHp * 0.6);
  if (wounded.length > 0) {
    shortTasks.push({
      id: 'task-triage',
      label: `Tend ${wounded.length} injured colonist(s) (${wounded[0].name})`,
      category: 'survival',
      urgency: 'critical',
      ownerId: aliveCols.find((p) => p.roles.doctor)?.id,
      ownerName: aliveCols.find((p) => p.roles.doctor)?.name,
      progress: 0,
      linkedAgendaId: agendaInfraId,
    });
  }

  if (supportReport.hasCollapseRisk) {
    shortTasks.push({
      id: 'task-roof-pillars',
      label: `Reinforce ${supportReport.totalUnsupportedTiles} unsupported roof tile(s) with pillars`,
      category: 'structural',
      urgency: 'critical',
      ownerId: aliveCols.find((p) => p.roles.builder)?.id,
      ownerName: aliveCols.find((p) => p.roles.builder)?.name,
      progress: 0,
      blocker: supportReport.summary,
      linkedAgendaId: agendaInfraId,
    });
  }

  const coldOrWetPawns = Object.values(weatherState.pawns).filter(
    (pw) => pw.hypothermiaRisk >= 30 || pw.clothingState === 'soaked'
  );
  if (coldOrWetPawns.length > 0) {
    const worst = [...coldOrWetPawns].sort((a, b) => b.hypothermiaRisk - a.hypothermiaRisk)[0];
    const pawn = state.pawns.find((p) => p.id === worst.pawnId);
    shortTasks.push({
      id: 'task-dry-warmup',
      label: `Dry & warm ${coldOrWetPawns.length} wet/chilled colonist(s) (${pawn?.name ?? worst.pawnId})`,
      category: 'weather',
      urgency: worst.hypothermiaRisk >= 55 ? 'critical' : 'high',
      ownerId: worst.pawnId,
      ownerName: pawn?.name,
      progress: Math.max(0, Math.round(100 - worst.wetness)),
      linkedAgendaId: agendaInfraId,
    });
  }

  if (waterNet.shortageConsumerIds.length > 0) {
    shortTasks.push({
      id: 'task-water-restore',
      label: `Restore water flow (${waterNet.shortageConsumerIds.length} consumer(s) affected)`,
      category: 'utility',
      urgency: waterNet.status === 'collapsed' ? 'critical' : 'high',
      progress: Math.round(waterNet.coverageRatio * 100),
      blocker: waterNet.summary,
      linkedAgendaId: agendaInfraId,
    });
  }

  if (ventNet.shortageConsumerIds.length > 0) {
    shortTasks.push({
      id: 'task-vent-restore',
      label: `Restore room ventilation (${ventNet.shortageConsumerIds.length} room(s) degraded)`,
      category: 'utility',
      urgency: ventNet.status === 'collapsed' ? 'critical' : 'high',
      progress: Math.round(ventNet.coverageRatio * 100),
      blocker: ventNet.summary,
      linkedAgendaId: agendaInfraId,
    });
  }

  const hungryLivestock = husbandry.animals.filter((a) => !a.dead && a.hunger < 40);
  if (hungryLivestock.length > 0 || wildlife.foodSecurityImpact !== 'stable') {
    shortTasks.push({
      id: 'task-feed-crops',
      label:
        hungryLivestock.length > 0
          ? `Feed ${hungryLivestock.length} hungry animal(s) & protect crops`
          : `Mitigate ${wildlife.pressureLevel} wildlife pressure on ${wildlife.exposedCropTiles} crop tile(s)`,
      category: 'husbandry',
      urgency: wildlife.foodSecurityImpact === 'threatened' ? 'high' : 'normal',
      progress: foodPct,
      blocker: wildlife.mitigations[0],
      linkedAgendaId: agendaFoodId,
    });
  }

  if (idx.blueprints.length > 0) {
    shortTasks.push({
      id: 'task-blueprints',
      label: `Finish ${idx.blueprints.length} queued blueprint(s)`,
      category: 'construction',
      urgency: 'normal',
      ownerId: aliveCols.find((p) => p.roles.builder)?.id,
      ownerName: aliveCols.find((p) => p.roles.builder)?.name,
      progress: 25,
      linkedAgendaId: agendaTierId,
    });
  }

  if (activeTech) {
    shortTasks.push({
      id: 'task-research-active',
      label: `Advance ${activeTech.name} study or field discovery`,
      category: 'research',
      urgency: 'normal',
      ownerId: aliveCols.find((p) => p.roles.researcher)?.id,
      ownerName: aliveCols.find((p) => p.roles.researcher)?.name,
      progress: techPct,
      linkedAgendaId: agendaResearchId,
    });
  }

  // Ensure at least one short task exists so all 4 layers are connected even in peaceful equilibrium
  if (shortTasks.length === 0) {
    shortTasks.push({
      id: 'task-civic-upkeep',
      label: `Maintain ${progression.tierLabel} operations and reserves`,
      category: 'construction',
      urgency: 'normal',
      ownerId: aliveCols[0]?.id,
      ownerName: aliveCols[0]?.name,
      progress: progression.nextTierProgress,
      linkedAgendaId: agendaTierId,
    });
  }

  // Wire reverse links from sessionAgenda -> shortTasks
  for (const task of shortTasks) {
    const agenda = sessionAgenda.find((a) => a.id === task.linkedAgendaId);
    if (agenda) agenda.linkedTaskIds.push(task.id);
  }

  // --- Layer 4: Restart / Echo Moment Horizon ---
  const eligibleVeterans = aliveCols
    .filter((p) => !p.downed && !p.isYouth)
    .map((p) => {
      const stats = p.lifeStats;
      const skillSum =
        p.skills.construction +
        p.skills.growing +
        p.skills.medical +
        p.skills.intellectual +
        p.skills.shooting;
      const statScore =
        (stats?.structuresBuilt ?? 0) * 2 +
        (stats?.patientsTended ?? 0) * 3 +
        (stats?.raidersDowned ?? 0) * 4 +
        (stats?.expeditionsReturned ?? 0) * 6;
      return { id: p.id, name: p.name, score: Math.round(skillSum + statScore) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const minTierMet = progression.tierIndex >= 2; // Powered Settlement or higher
  const echoScore = Math.min(
    100,
    Math.round(
      progression.tierIndex * 18 +
        progression.unlockedFacilities.length * 8 +
        Math.min(20, eligibleVeterans.length * 7) +
        Math.min(15, state.day * 1.5)
    )
  );
  const echoReadiness: EchoMomentEvaluation['readiness'] =
    civic.echoTriggeredDay != null
      ? 'triggered'
      : minTierMet && eligibleVeterans.length >= 1 && (campaignProgress >= 75 || progression.tierIndex >= 3)
        ? 'ready'
        : progression.tierIndex >= 1 && eligibleVeterans.length >= 1
          ? 'emerging'
          : 'not_ready';

  const echoMoment: EchoMomentEvaluation = {
    id: echoId,
    readiness: echoReadiness,
    score: echoScore,
    minTierMet,
    eligibleVeterans,
    preservedInstitutions: progression.unlockedFacilities,
    existingEchoCount: (state.echoColonies ?? []).length,
    recommendedAction:
      echoReadiness === 'triggered'
        ? `Echo migration archived on Day ${civic.echoTriggeredDay}; continue network stewardship.`
        : echoReadiness === 'ready'
          ? `Ready to found a sister Echo colony with ${eligibleVeterans.map((v) => v.name).join(', ')} while preserving ${state.colonyName}.`
          : echoReadiness === 'emerging'
            ? `Build toward ${progression.nextTierLabel ?? 'Civic Town'} to unlock a durable Echo handoff.`
            : 'Establish shelter, food security, and a Productive Village before planning an Echo restart.',
    narrativeSummary: `${state.colonyName} (${progression.tierLabel}) — Echo readiness: ${echoReadiness} (${echoScore}/100) with ${eligibleVeterans.length} eligible veteran(s).`,
  };

  // --- Explicit Cross-Layer Links ---
  const links: GoalLayerLink[] = [];
  for (const task of shortTasks) {
    links.push({
      fromLayer: 'short_task',
      fromId: task.id,
      toLayer: 'session_agenda',
      toId: task.linkedAgendaId,
      relation: task.blocker ? 'unblocks' : 'advances',
    });
  }
  for (const ag of sessionAgenda) {
    links.push({
      fromLayer: 'session_agenda',
      fromId: ag.id,
      toLayer: 'campaign_ambition',
      toId: ag.linkedAmbitionId,
      relation: 'advances',
    });
  }
  links.push({
    fromLayer: 'campaign_ambition',
    fromId: campaignAmbition.id,
    toLayer: 'echo_moment',
    toId: echoMoment.id,
    relation: 'culminates_in',
  });

  const agendaIds = new Set(sessionAgenda.map((a) => a.id));
  const isCoherent =
    shortTasks.length > 0 &&
    sessionAgenda.length > 0 &&
    shortTasks.every((t) => agendaIds.has(t.linkedAgendaId)) &&
    sessionAgenda.every((a) => a.linkedAmbitionId === campaignAmbition.id) &&
    links.some((l) => l.fromLayer === 'campaign_ambition' && l.toLayer === 'echo_moment');

  return {
    generatedAt: state.gameTime,
    day: state.day,
    colonyName: state.colonyName,
    settlementTier: progression.currentTier,
    shortTasks,
    sessionAgenda,
    campaignAmbition,
    echoMoment,
    links,
    isCoherent,
    summary: `[${progression.tierLabel}] ${shortTasks.length} short task(s) -> ${sessionAgenda.length} session goal(s) -> ${campaignAmbition.label} (${campaignAmbition.progressPercent}%) -> Echo ${echoMoment.readiness}.`,
  };
}

// ============================================================================
// 5. Save / Reload Serialization
// ============================================================================

export function serializeCivicSystems14(state: GameState): string {
  const civic = getCivicSystems14State(state);
  return JSON.stringify(civic);
}

export function deserializeCivicSystems14(raw: unknown): CivicSystems14State {
  if (typeof raw === 'string') {
    try {
      return deserializeCivicSystems14(JSON.parse(raw));
    } catch {
      return createCivicSystems14State();
    }
  }
  if (!raw || typeof raw !== 'object') return createCivicSystems14State();
  const obj = raw as Partial<CivicSystems14State>;
  const out = createCivicSystems14State();

  out.serial = typeof obj.serial === 'number' && Number.isInteger(obj.serial) ? Math.max(0, obj.serial) : 0;

  if (obj.reachedTiers && typeof obj.reachedTiers === 'object') {
    for (const tier of SETTLEMENT_TIERS) {
      const val = obj.reachedTiers[tier];
      if (typeof val === 'number' && Number.isFinite(val)) {
        out.reachedTiers[tier] = Math.max(1, Math.floor(val));
      }
    }
  }

  const validFacility = (f: unknown): f is CivicFacilityId =>
    f === 'water_well' || f === 'schoolroom' || f === 'clinic' || f === 'tavern' || f === 'library';
  if (obj.designatedRooms && typeof obj.designatedRooms === 'object') {
    for (const [roomKey, fac] of Object.entries(obj.designatedRooms)) {
      const rid = Number(roomKey);
      if (Number.isInteger(rid) && rid > 0 && validFacility(fac)) {
        out.designatedRooms[rid] = fac;
      }
    }
  }

  if (Array.isArray(obj.schoolSessions)) {
    out.schoolSessions = obj.schoolSessions
      .filter(
        (s): s is SchoolSessionRecord =>
          !!s &&
          typeof s === 'object' &&
          typeof s.id === 'string' &&
          typeof s.teacherId === 'string' &&
          typeof s.studentId === 'string'
      )
      .slice(-40)
      .map((s) => ({ ...s }));
  }

  if (Array.isArray(obj.utilityNodes)) {
    out.utilityNodes = obj.utilityNodes
      .filter(
        (n): n is UtilityNode =>
          !!n &&
          typeof n === 'object' &&
          typeof n.id === 'string' &&
          (n.network === 'water' || n.network === 'ventilation') &&
          (n.role === 'source' || n.role === 'junction' || n.role === 'consumer')
      )
      .map((n) => ({
        ...n,
        capacity: Math.max(0, Number.isFinite(n.capacity) ? n.capacity : 0),
        demand: Math.max(0, Number.isFinite(n.demand) ? n.demand : 0),
        operational: Boolean(n.operational),
      }));
  }

  if (Array.isArray(obj.utilityConduits)) {
    out.utilityConduits = obj.utilityConduits
      .filter(
        (c): c is UtilityConduit =>
          !!c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          (c.network === 'water' || c.network === 'ventilation') &&
          typeof c.fromId === 'string' &&
          typeof c.toId === 'string'
      )
      .map((c) => ({
        ...c,
        kind: c.kind === 'vent' ? 'vent' : 'pipe',
        capacity: Math.max(1, Number.isFinite(c.capacity) ? c.capacity : 50),
        operational: Boolean(c.operational),
      }));
  }

  if (obj.utilityTrackers && typeof obj.utilityTrackers === 'object') {
    for (const net of ['water', 'ventilation'] as const) {
      const tr = obj.utilityTrackers[net];
      if (tr && typeof tr === 'object') {
        out.utilityTrackers[net] = {
          shortageActive: Boolean(tr.shortageActive),
          shortageTicks: typeof tr.shortageTicks === 'number' ? Math.max(0, tr.shortageTicks) : 0,
          recoveryCount: typeof tr.recoveryCount === 'number' ? Math.max(0, tr.recoveryCount) : 0,
          lastRecoveredAt:
            typeof tr.lastRecoveredAt === 'number' && Number.isFinite(tr.lastRecoveredAt)
              ? tr.lastRecoveredAt
              : null,
        };
      }
    }
  }

  if (Array.isArray(obj.discoveries)) {
    out.discoveries = obj.discoveries
      .filter(
        (d): d is TechDiscoveryReceipt =>
          !!d &&
          typeof d === 'object' &&
          typeof d.id === 'string' &&
          typeof d.techId === 'string' &&
          typeof d.workerId === 'string' &&
          Array.isArray(d.route)
      )
      .map((d) => ({
        ...d,
        site: { x: Math.floor(d.site?.x ?? 0), y: Math.floor(d.site?.y ?? 0) },
        route: d.route.map((pt) => ({ x: Math.floor(pt.x), y: Math.floor(pt.y) })),
      }));
  }

  if (
    obj.campaignAmbition === 'civic_prosperity' ||
    obj.campaignAmbition === 'orbital_escape' ||
    obj.campaignAmbition === 'regional_network' ||
    obj.campaignAmbition === 'enduring_sanctuary'
  ) {
    out.campaignAmbition = obj.campaignAmbition;
  }

  out.echoTriggeredDay =
    typeof obj.echoTriggeredDay === 'number' && Number.isFinite(obj.echoTriggeredDay)
      ? Math.max(1, Math.floor(obj.echoTriggeredDay))
      : null;

  return out;
}

export function restoreCivicSystems14(state: GameState, raw: unknown): CivicSystems14State {
  const restored = deserializeCivicSystems14(raw);
  state.civicSystems14 = restored;
  return restored;
}
