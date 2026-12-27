import { availableForAssignment } from '../character/journey';
import { Crop, crops, isCrop } from '../fieldCrops';
import { simulationId, simulationRandom } from '../simulation';
import { addPawnMemory } from '../social/social';
import { skipFirstLightStory } from '../story/firstLight';
import {
  FactionId,
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
  WeaponType,
  WeatherState,
  WorldNode,
} from '../types';
import { createWorldNodes } from './livingWorld';
import { getWorldDay } from './worldCalendar';

// ============================================================================
// Shared Types & Constants
// ============================================================================

export type VesselClass = 'coastal_skiff' | 'cargo_sloop' | 'ocean_brig';
export type VesselStatus = 'docked' | 'at_sea' | 'quarantined' | 'damaged' | 'lost';
export type IslandDestinationId = 'reed_atoll' | 'saltwind_haven' | 'basalt_archipelago';
export type IslandVoyageStatus =
  | 'at_sea'
  | 'quarantine_pending'
  | 'completed'
  | 'storm_aborted'
  | 'purged_quarantine';

export type QuarantineAction = 'inspect_and_treat' | 'purge_contaminated' | 'bypass_quarantine';
export type QuarantineOutcome = 'cleared' | 'decontaminated' | 'purged' | 'breach';

export type AircraftModel = 'bush_plane' | 'cargo_lifter' | 'evac_shuttle';
export type AircraftManufacturingStage =
  | 'blueprint'
  | 'airframe'
  | 'avionics_and_engine'
  | 'flight_ready';
export type PilotRating = 'untrained' | 'trainee' | 'certified' | 'instrument_rated';
export type AirMissionKind = 'cargo_airlift' | 'emergency_evacuation';
export type AirMissionStatus = 'in_flight' | 'completed' | 'aborted';

export type OrbitalWorkStage =
  | 'prototype'
  | 'static_test'
  | 'flight_production'
  | 'crew_training';
export type OrbitalStage =
  | 'not_started'
  | OrbitalWorkStage
  | 'player_launch_decision'
  | 'launched'
  | 'scrubbed_stay';
export type StaticTestOutcome = 'nominal' | 'anomaly_repaired' | 'aborted_scrub';
export type OrbitalLaunchReadiness =
  | 'in_progress'
  | 'awaiting_player_authorization'
  | 'held_by_player'
  | 'launched'
  | 'scrubbed_stay';

export type SiteArchetype = 'river_wreckage' | 'riverside_camp' | 'fortified_stronghold';
export type SiteEncounterApproach = 'salvage' | 'parley' | 'stealth' | 'assault';

export type CausalEvidenceKind =
  | 'bed_loan'
  | 'family_code'
  | 'tribute_receipt'
  | 'eyewitness'
  | 'river_signal';

export type DownstreamEncounterKind =
  | 'river_reunion'
  | 'faction_parley'
  | 'island_trade_recognition'
  | 'stronghold_intel'
  | 'airlift_clearance'
  | 'tribunal_testimony';

// ============================================================================
// System 1: Coastal Shipyard & Island Voyages (RF-090) Types
// ============================================================================

export interface VesselBlueprint {
  vesselClass: VesselClass;
  label: string;
  woodCost: number;
  clothCost: number;
  steelCost: number;
  cargoCapacity: number;
  maxCrew: number;
  maxHullHp: number;
  stormResistance: number; // 0..1 reduction factor
  minConstructionSkill: number;
}

export interface IslandDestinationSpec {
  id: IslandDestinationId;
  name: string;
  roundTripDays: number;
  baseStormRisk: number; // 0..1
  baseContagionRisk: number; // 0..1
  returnCargo: Partial<Record<ResourceType, number>>;
  returnSeeds: Partial<Record<Crop, number>>;
  newsTemplate: string;
}

export interface CoastalShipyardState {
  builtWorldDay: number;
  anchor: { x: number; y: number };
  builderPawnId: string;
  berthCapacity: number;
}

export interface CoastalVessel {
  id: string;
  name: string;
  vesselClass: VesselClass;
  builtWorldDay: number;
  builderPawnId: string;
  hullHp: number;
  maxHullHp: number;
  cargoCapacity: number;
  maxCrew: number;
  stormResistance: number;
  status: VesselStatus;
  voyagesCompleted: number;
  activeVoyageId?: string;
}

export interface IslandVoyageRecord {
  id: string;
  vesselId: string;
  destinationId: IslandDestinationId;
  destinationName: string;
  crewPawnIds: string[];
  departedWorldDay: number;
  returnWorldDay: number;
  outboundCargo: Partial<Record<ResourceType, number>>;
  outboundSeeds: Partial<Record<Crop, number>>;
  outboundNews?: string;
  mealsProvisioned: number;
  computedStormRisk: number;
  status: IslandVoyageStatus;
  stormEncountered: boolean;
  hullDamageTaken: number;
  jettisonedCargo?: Partial<Record<ResourceType, number>>;
  pendingReturnCargo: Partial<Record<ResourceType, number>>;
  pendingReturnSeeds: Partial<Record<Crop, number>>;
  pendingIslandNews?: string;
  contagionExposure: boolean;
  contagionTag?: string;
  quarantineOutcome?: QuarantineOutcome;
  deliveredWorldDay?: number;
  summary: string;
}

export interface QuarantineInspectionRecord {
  id: string;
  voyageId: string;
  vesselId: string;
  worldDay: number;
  inspectorPawnId?: string;
  action: QuarantineAction;
  contagionDetected: boolean;
  medicineSpent: number;
  outcome: QuarantineOutcome;
  cargoDelivered: Partial<Record<ResourceType, number>>;
  seedsDelivered: Partial<Record<Crop, number>>;
  summary: string;
}

export interface IslandNewsEntry {
  id: string;
  voyageId: string;
  destinationId: IslandDestinationId;
  worldDay: number;
  headline: string;
}

export interface MaritimeIndustryState {
  shipyard: CoastalShipyardState | null;
  vessels: CoastalVessel[];
  voyages: IslandVoyageRecord[];
  seedVault: Partial<Record<Crop, number>>;
  quarantineHistory: QuarantineInspectionRecord[];
  islandNewsLog: IslandNewsEntry[];
}

export interface ShipyardBuildResult {
  ok: boolean;
  reason?:
    | 'already_built'
    | 'no_waterfront'
    | 'invalid_builder'
    | 'insufficient_resources';
  shipyard?: CoastalShipyardState;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface VesselBuildResult {
  ok: boolean;
  reason?:
    | 'shipyard_required'
    | 'berth_full'
    | 'invalid_builder'
    | 'insufficient_skill'
    | 'insufficient_resources'
    | 'insufficient_cloth';
  vessel?: CoastalVessel;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  clothSpent: number;
  summary: string;
}

export interface VesselRepairResult {
  ok: boolean;
  reason?:
    | 'vessel_not_found'
    | 'vessel_not_docked'
    | 'already_full_hull'
    | 'invalid_builder'
    | 'insufficient_resources';
  repairedHp: number;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface DispatchVoyageParams {
  vesselId: string;
  destinationId: IslandDestinationId;
  crewPawnIds: string[];
  outboundCargo?: Partial<Record<ResourceType, number>>;
  outboundSeeds?: Partial<Record<Crop, number>>;
  outboundNews?: string;
  allowHighStormRisk?: boolean;
}

export interface DispatchVoyageResult {
  ok: boolean;
  reason?:
    | 'shipyard_required'
    | 'vessel_not_found'
    | 'vessel_unavailable'
    | 'vessel_damaged'
    | 'invalid_crew'
    | 'over_cargo_capacity'
    | 'insufficient_cargo'
    | 'insufficient_seeds'
    | 'insufficient_meals'
    | 'storm_warning_abort';
  voyage?: IslandVoyageRecord;
  stormRisk: number;
  summary: string;
}

export interface IslandVoyageResolution {
  voyageId: string;
  vesselId: string;
  status: IslandVoyageStatus;
  stormEncountered: boolean;
  hullDamageTaken: number;
  contagionExposure: boolean;
  awaitingQuarantine: boolean;
  summary: string;
}

export interface QuarantineCheckOptions {
  inspectorPawnId?: string;
  action?: QuarantineAction;
  useMedicine?: boolean;
}

export interface QuarantineCheckResult {
  ok: boolean;
  reason?:
    | 'voyage_not_found'
    | 'not_awaiting_quarantine'
    | 'invalid_inspector'
    | 'insufficient_medicine';
  record?: QuarantineInspectionRecord;
  outbreakTriggered: boolean;
  summary: string;
}

// ============================================================================
// System 2: Air Transport & Evacuation Industry (RF-091) Types
// ============================================================================

export interface AircraftBlueprint {
  model: AircraftModel;
  label: string;
  cargoCapacity: number;
  passengerCapacity: number;
  rangeDays: number;
  fuelPerDay: number;
  stageCosts: Record<
    Exclude<AircraftManufacturingStage, 'blueprint'>,
    {
      steel: number;
      wood: number;
      silver: number;
      cloth: number;
      minSkill: number;
    }
  >;
  blueprintCost: {
    silver: number;
    minIntellectual: number;
  };
}

export interface AirfieldState {
  builtWorldDay: number;
  builderPawnId: string;
  hangarSlots: number;
  runwayIntegrity: number; // 0..100
}

export interface AircraftRecord {
  id: string;
  callsign: string;
  model: AircraftModel;
  stage: AircraftManufacturingStage;
  startedWorldDay: number;
  completedWorldDay?: number;
  cargoCapacity: number;
  passengerCapacity: number;
  rangeDays: number;
  fuelPerDay: number;
  airframeHp: number;
  inFlightMissionId?: string;
  flightsCompleted: number;
  stageHistory: Array<{
    stage: AircraftManufacturingStage;
    worldDay: number;
    builderPawnId: string;
  }>;
}

export interface PilotCertification {
  pawnId: string;
  pawnName: string;
  rating: PilotRating;
  flightHours: number;
  missionsFlown: number;
  lastTrainedWorldDay: number;
}

export interface FlightWeatherWindow {
  open: boolean;
  weatherType: WeatherState['type'];
  visibilityScore: number; // 0..100
  icingRisk: number; // 0..1
  fuelMultiplier: number;
  emergencyOverrideUsed: boolean;
  blockingReason?: string;
}

export interface AirMissionRecord {
  id: string;
  kind: AirMissionKind;
  aircraftId: string;
  pilotPawnId: string;
  medicPawnId?: string;
  targetEchoId?: string;
  targetNodeId?: string;
  destinationLabel: string;
  distanceDays: number;
  departedWorldDay: number;
  returnWorldDay: number;
  fuelSpent: number;
  outboundCargo: Partial<Record<ResourceType, number>>;
  returnCargo: Partial<Record<ResourceType, number>>;
  passengerIds: string[];
  passengerNames: string[];
  stabilizedPassengerIds: string[];
  emergencyOverride: boolean;
  status: AirMissionStatus;
  summary: string;
}

export interface EvacuationFlightSummary {
  missionId: string;
  worldDay: number;
  aircraftId: string;
  pilotPawnId: string;
  medicPawnId?: string;
  evacuatedCount: number;
  stabilizedCount: number;
  destinationLabel: string;
  summary: string;
}

export interface AirTransportState {
  airfield: AirfieldState | null;
  fuelStock: number;
  totalFuelRefined: number;
  aircraft: AircraftRecord[];
  pilots: Record<string, PilotCertification>;
  missions: AirMissionRecord[];
  evacuationRecords: EvacuationFlightSummary[];
}

export interface AirfieldBuildResult {
  ok: boolean;
  reason?: 'already_built' | 'invalid_builder' | 'insufficient_resources';
  airfield?: AirfieldState;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface AircraftStageResult {
  ok: boolean;
  reason?:
    | 'airfield_required'
    | 'hangar_full'
    | 'aircraft_not_found'
    | 'already_flight_ready'
    | 'invalid_builder'
    | 'insufficient_skill'
    | 'insufficient_resources'
    | 'insufficient_cloth';
  aircraft?: AircraftRecord;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  clothSpent: number;
  summary: string;
}

export interface FuelRefineResult {
  ok: boolean;
  reason?: 'invalid_batches' | 'invalid_refiner' | 'insufficient_resources';
  fuelProduced: number;
  newFuelStock: number;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface PilotTrainingResult {
  ok: boolean;
  reason?: 'invalid_pawn' | 'insufficient_fuel' | 'pawn_exhausted';
  certification?: PilotCertification;
  fuelSpent: number;
  restSpent: number;
  summary: string;
}

export interface CargoAirliftParams {
  aircraftId: string;
  pilotPawnId: string;
  targetEchoId?: string;
  targetNodeId?: string;
  distanceDays?: number;
  outboundCargo: Partial<Record<ResourceType, number>>;
  expectedReturnCargo?: Partial<Record<ResourceType, number>>;
}

export interface EvacuationFlightParams {
  aircraftId: string;
  pilotPawnId: string;
  medicPawnId?: string;
  destinationLabel: string;
  distanceDays: number;
  passengerIds: string[];
  emergencyOverride?: boolean;
}

export interface AirMissionDispatchResult {
  ok: boolean;
  reason?:
    | 'airfield_required'
    | 'aircraft_not_found'
    | 'aircraft_not_ready'
    | 'aircraft_in_flight'
    | 'invalid_pilot'
    | 'pilot_untrained'
    | 'invalid_medic'
    | 'weather_window_closed'
    | 'out_of_range'
    | 'insufficient_fuel'
    | 'over_cargo_capacity'
    | 'over_passenger_capacity'
    | 'empty_manifest'
    | 'insufficient_cargo'
    | 'target_not_found';
  mission?: AirMissionRecord;
  weatherWindow?: FlightWeatherWindow;
  fuelRequired: number;
  summary: string;
}

export interface AirMissionCompletion {
  missionId: string;
  kind: AirMissionKind;
  status: AirMissionStatus;
  deliveredToEchoId?: string;
  returnedCargo: Partial<Record<ResourceType, number>>;
  evacuatedCount: number;
  stabilizedCount: number;
  summary: string;
}

// ============================================================================
// System 3: Staged Orbital Technology Program (RF-092) Types
// ============================================================================

export interface OrbitalStageRecord {
  stage: OrbitalWorkStage;
  completed: boolean;
  attempts: number;
  completedWorldDay?: number;
  leadPawnId?: string;
  materialsSpent: Partial<Record<ResourceType, number>>;
  clothSpent: number;
  fuelSpent: number;
  verificationNote?: string;
}

export interface StaticTestRunRecord {
  id: string;
  worldDay: number;
  leadPawnId: string;
  outcome: StaticTestOutcome;
  chamberPressureBar: number;
  telemetryScore: number; // 0..100
  fuelBurned: number;
  repairRequired: boolean;
  repaired: boolean;
  summary: string;
}

export interface OrbitalLaunchDecisionRecord {
  id: string;
  worldDay: number;
  action: 'launch_now' | 'hold_launch' | 'scrub_and_stay';
  authorizedByPlayer: boolean;
  playerConfirmed: boolean;
  reason?: string;
  crewPawnIds: string[];
  propellantBurned: number;
  summary: string;
}

export interface OrbitalProgramState {
  currentStage: OrbitalStage;
  stages: Record<OrbitalWorkStage, OrbitalStageRecord>;
  staticTests: StaticTestRunRecord[];
  certifiedCrewIds: string[];
  propellantLoaded: number;
  launchReadiness: OrbitalLaunchReadiness;
  launchDecisionHistory: OrbitalLaunchDecisionRecord[];
  autoLaunchBlockedCount: number;
}

export interface OrbitalStageActionResult {
  ok: boolean;
  reason?:
    | 'stage_prerequisite_unmet'
    | 'stage_already_completed'
    | 'static_test_not_nominal'
    | 'invalid_lead'
    | 'insufficient_skill'
    | 'insufficient_resources'
    | 'insufficient_cloth'
    | 'insufficient_fuel';
  stage: OrbitalWorkStage;
  currentStage: OrbitalStage;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  clothSpent: number;
  fuelSpent: number;
  summary: string;
}

export interface StaticTestResult extends OrbitalStageActionResult {
  testRecord?: StaticTestRunRecord;
}

export interface OrbitalCrewTrainingResult extends OrbitalStageActionResult {
  certifiedCrewIds: string[];
  rejectedPawnIds: string[];
}

export interface OrbitalLaunchDecisionInput {
  action: 'launch_now' | 'hold_launch' | 'scrub_and_stay';
  authorizedByPlayer: boolean;
  playerConfirmed: boolean;
  reason?: string;
}

export interface OrbitalLaunchDecisionResult {
  ok: boolean;
  reason?:
    | 'program_not_ready'
    | 'player_authority_required'
    | 'weather_window_closed'
    | 'insufficient_fuel'
    | 'crew_unready'
    | 'already_finalized';
  launchReadiness: OrbitalLaunchReadiness;
  currentStage: OrbitalStage;
  launched: boolean;
  propellantBurned: number;
  decisionRecord?: OrbitalLaunchDecisionRecord;
  summary: string;
}

// ============================================================================
// System 4: Site Differentiation (RF-022) & Post-First-Light Guard (RF-020)
// ============================================================================

export interface SiteArchetypeProfile {
  archetype: SiteArchetype;
  label: string;
  hazardTier: 'low_environmental' | 'moderate_social' | 'high_military';
  fortificationLevel: number; // 0..5
  garrisonStrength: number; // 0..10
  retaliationRisk: number; // 0..1
  requiresTacticalPrep: boolean;
  diplomacySensitive: boolean;
  recommendedSkills: SkillKey[];
  rewardCategories: string[];
  baseLoot: Partial<Record<ResourceType, number>>;
  description: string;
}

export interface SiteEncounterAssessment {
  ok: boolean;
  reason?: 'node_not_found' | 'node_undiscovered' | 'invalid_squad';
  nodeId: string;
  archetype?: SiteArchetype;
  profile?: SiteArchetypeProfile;
  approach: SiteEncounterApproach;
  tacticalPrepMet: boolean;
  successChance: number;
  estimatedCasualtyRisk: number;
  estimatedRetaliationRisk: number;
  warnings: string[];
}

export interface DifferentiatedSiteEncounterRecord {
  id: string;
  worldDay: number;
  nodeId: string;
  nodeName: string;
  archetype: SiteArchetype;
  approach: SiteEncounterApproach;
  squadPawnIds: string[];
  passed: boolean;
  loot: Partial<Record<ResourceType, number>>;
  weaponLoot?: Partial<Record<WeaponType, number>>;
  techRpGained: number;
  goodwillDelta: number;
  woundedPawnIds: string[];
  retaliationTriggered: boolean;
  raidPressureReduced: boolean;
  summary: string;
}

export interface DifferentiatedSiteEncounterResult {
  ok: boolean;
  reason?: 'node_not_found' | 'node_undiscovered' | 'invalid_squad';
  record?: DifferentiatedSiteEncounterRecord;
  summary: string;
}

export interface PostFirstLightWorldAccessOptions {
  unlockMysteryChain?: boolean;
}

export interface PostFirstLightWorldAccessReport {
  gatedByFirstLight: boolean;
  firstLightStage: string;
  unlockedNodeIds: string[];
  standardNodeIds: string[];
  chainLockedNodeIds: string[];
  totalDiscovered: number;
  unstrandedScoutId?: string;
  invariantPassed: boolean;
  summary: string;
}

// ============================================================================
// System 5: Cross-System Causal Story Ledger (RF-037) Types
// ============================================================================

export interface CausalEvidenceRecord {
  id: string;
  kind: CausalEvidenceKind;
  worldDay: number;
  actorIds: string[];
  factionId?: FactionId;
  nodeId?: string;
  parentEvidenceIds: string[];
  codeOrReceipt?: string;
  summary: string;
  metadata: Record<string, string | number | boolean>;
}

export interface CausalEvidenceInput {
  id?: string;
  kind: CausalEvidenceKind;
  actorIds: string[];
  factionId?: FactionId;
  nodeId?: string;
  parentEvidenceIds?: string[];
  codeOrReceipt?: string;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface DownstreamCausalEncounter {
  id: string;
  kind: DownstreamEncounterKind;
  worldDay: number;
  title: string;
  nodeId?: string;
  factionId?: FactionId;
  actorIds: string[];
  referencedEvidenceIds: string[];
  coveredKinds: CausalEvidenceKind[];
  survivingEyewitnessIds: string[];
  leverageScore: number; // 0..100
  goodwillDelta: number;
  summary: string;
}

export interface DownstreamEncounterInput {
  kind: DownstreamEncounterKind;
  title: string;
  nodeId?: string;
  factionId?: FactionId;
  actorIds: string[];
  referencedEvidenceIds: string[];
  summary?: string;
}

export interface CausalStoryLedgerState {
  evidence: CausalEvidenceRecord[];
  encounters: DownstreamCausalEncounter[];
}

export interface RecordEvidenceResult {
  ok: boolean;
  reason?:
    | 'duplicate_id'
    | 'missing_parent_evidence'
    | 'chronological_inversion'
    | 'empty_summary';
  record?: CausalEvidenceRecord;
  missingParentIds?: string[];
  summary: string;
}

export interface DownstreamEncounterResult {
  ok: boolean;
  reason?: 'empty_evidence_references' | 'missing_upstream_evidence';
  encounter?: DownstreamCausalEncounter;
  missingEvidenceIds?: string[];
  summary: string;
}

export interface CausalChainVerificationResult {
  valid: boolean;
  encounterId?: string;
  chainIds: string[];
  coveredKinds: CausalEvidenceKind[];
  missingReferences: string[];
  chronologicalViolations: string[];
  cycleDetected: boolean;
  summary: string;
}

// ============================================================================
// Root Module State
// ============================================================================

export interface TransportAndOrbit17State {
  version: 1;
  serial: number;
  maritime: MaritimeIndustryState;
  aviation: AirTransportState;
  orbital: OrbitalProgramState;
  siteEncounters: DifferentiatedSiteEncounterRecord[];
  worldAccessAudit?: PostFirstLightWorldAccessReport;
  causalLedger: CausalStoryLedgerState;
}

type GameStateWithTransportOrbit17 = GameState & {
  transportOrbit17?: TransportAndOrbit17State;
};

// ============================================================================
// Static Configuration Tables
// ============================================================================

export const SHIPYARD_BUILD_COST: Readonly<Record<'wood' | 'steel' | 'stone', number>> = {
  wood: 45,
  steel: 20,
  stone: 15,
};

export const VESSEL_BLUEPRINTS: Readonly<Record<VesselClass, VesselBlueprint>> = {
  coastal_skiff: {
    vesselClass: 'coastal_skiff',
    label: 'Coastal Skiff',
    woodCost: 30,
    clothCost: 6,
    steelCost: 8,
    cargoCapacity: 40,
    maxCrew: 2,
    maxHullHp: 100,
    stormResistance: 0.25,
    minConstructionSkill: 3,
  },
  cargo_sloop: {
    vesselClass: 'cargo_sloop',
    label: 'Cargo Sloop',
    woodCost: 55,
    clothCost: 12,
    steelCost: 18,
    cargoCapacity: 90,
    maxCrew: 4,
    maxHullHp: 150,
    stormResistance: 0.55,
    minConstructionSkill: 5,
  },
  ocean_brig: {
    vesselClass: 'ocean_brig',
    label: 'Ocean Brig',
    woodCost: 90,
    clothCost: 20,
    steelCost: 36,
    cargoCapacity: 160,
    maxCrew: 6,
    maxHullHp: 220,
    stormResistance: 0.8,
    minConstructionSkill: 7,
  },
};

export const ISLAND_DESTINATIONS: Readonly<Record<IslandDestinationId, IslandDestinationSpec>> = {
  reed_atoll: {
    id: 'reed_atoll',
    name: 'Reed Atoll',
    roundTripDays: 2,
    baseStormRisk: 0.22,
    baseContagionRisk: 0.15,
    returnCargo: { wood: 24, raw_food: 16, silver: 25 },
    returnSeeds: { sweetpotato: 6, aloe: 4, flax: 5 },
    newsTemplate: 'Reed Atoll fishers reported calm southern currents and shared drought-hardy root cuttings.',
  },
  saltwind_haven: {
    id: 'saltwind_haven',
    name: 'Saltwind Haven',
    roundTripDays: 3,
    baseStormRisk: 0.36,
    baseContagionRisk: 0.35,
    returnCargo: { medicine: 4, silver: 75, meal: 10 },
    returnSeeds: { wheat: 8, cotton: 6, tomato: 4 },
    newsTemplate: 'Saltwind Haven harbor masters traded port manifests and warned of fever ships along the outer shoals.',
  },
  basalt_archipelago: {
    id: 'basalt_archipelago',
    name: 'Basalt Archipelago',
    roundTripDays: 4,
    baseStormRisk: 0.54,
    baseContagionRisk: 0.22,
    returnCargo: { steel: 48, silver: 95, stone: 30 },
    returnSeeds: { yarrow: 5, maize: 8, barley: 6 },
    newsTemplate: 'Basalt Archipelago salvagers mapped an intact pre-collapse lighthouse beacon beyond the reef.',
  },
};

export const AIRFIELD_BUILD_COST: Readonly<Record<'stone' | 'steel' | 'wood', number>> = {
  stone: 40,
  steel: 30,
  wood: 25,
};

export const AIRCRAFT_STAGE_ORDER: readonly AircraftManufacturingStage[] = [
  'blueprint',
  'airframe',
  'avionics_and_engine',
  'flight_ready',
];

export const AIRCRAFT_BLUEPRINTS: Readonly<Record<AircraftModel, AircraftBlueprint>> = {
  bush_plane: {
    model: 'bush_plane',
    label: 'Frontier Bush Plane',
    cargoCapacity: 60,
    passengerCapacity: 3,
    rangeDays: 2,
    fuelPerDay: 8,
    blueprintCost: { silver: 30, minIntellectual: 4 },
    stageCosts: {
      airframe: { steel: 28, wood: 16, silver: 15, cloth: 6, minSkill: 4 },
      avionics_and_engine: { steel: 22, wood: 6, silver: 40, cloth: 2, minSkill: 5 },
      flight_ready: { steel: 10, wood: 4, silver: 20, cloth: 2, minSkill: 5 },
    },
  },
  cargo_lifter: {
    model: 'cargo_lifter',
    label: 'Twin-Prop Cargo Lifter',
    cargoCapacity: 140,
    passengerCapacity: 6,
    rangeDays: 4,
    fuelPerDay: 14,
    blueprintCost: { silver: 55, minIntellectual: 5 },
    stageCosts: {
      airframe: { steel: 55, wood: 24, silver: 30, cloth: 10, minSkill: 5 },
      avionics_and_engine: { steel: 42, wood: 8, silver: 65, cloth: 4, minSkill: 6 },
      flight_ready: { steel: 18, wood: 6, silver: 35, cloth: 2, minSkill: 6 },
    },
  },
  evac_shuttle: {
    model: 'evac_shuttle',
    label: 'Medevac Tilt-Shuttle',
    cargoCapacity: 45,
    passengerCapacity: 8,
    rangeDays: 4,
    fuelPerDay: 12,
    blueprintCost: { silver: 50, minIntellectual: 5 },
    stageCosts: {
      airframe: { steel: 45, wood: 18, silver: 25, cloth: 8, minSkill: 5 },
      avionics_and_engine: { steel: 38, wood: 6, silver: 60, cloth: 4, minSkill: 6 },
      flight_ready: { steel: 16, wood: 4, silver: 30, cloth: 4, minSkill: 6 },
    },
  },
};

export const ORBITAL_WORK_STAGES: readonly OrbitalWorkStage[] = [
  'prototype',
  'static_test',
  'flight_production',
  'crew_training',
];

export const ORBITAL_STAGE_COSTS = {
  prototype: { steel: 40, silver: 60, wood: 20, cloth: 0, fuel: 0, minIntellectual: 5 },
  static_test: { steel: 35, silver: 40, wood: 0, cloth: 0, fuel: 30, minIntellectual: 6 },
  static_test_repair: { steel: 18, silver: 20, wood: 0, cloth: 0, fuel: 0 },
  flight_production: { steel: 120, stone: 30, silver: 120, wood: 0, cloth: 10, fuel: 0, minConstruction: 6 },
  crew_training: { meal: 16, medicine: 4, fuel: 20, minCrewCount: 1 },
  launch_propellant: 40,
} as const;

export const SITE_ARCHETYPE_PROFILES: Readonly<Record<SiteArchetype, SiteArchetypeProfile>> = {
  river_wreckage: {
    archetype: 'river_wreckage',
    label: 'River Wreckage',
    hazardTier: 'low_environmental',
    fortificationLevel: 0,
    garrisonStrength: 0,
    retaliationRisk: 0,
    requiresTacticalPrep: false,
    diplomacySensitive: false,
    recommendedSkills: ['construction', 'intellectual'],
    rewardCategories: ['steel_salvage', 'orbital_wiring_rp', 'hull_scrap'],
    baseLoot: { steel: 28, silver: 35 },
    description:
      'Drifting or half-buried hull wreckage along the riverbank. Zero garrison and zero raid retaliation; risks are environmental debris and current, rewarding steel and technical salvage.',
  },
  riverside_camp: {
    archetype: 'riverside_camp',
    label: 'Riverside Camp',
    hazardTier: 'moderate_social',
    fortificationLevel: 1,
    garrisonStrength: 2,
    retaliationRisk: 0.15,
    requiresTacticalPrep: false,
    diplomacySensitive: true,
    recommendedSkills: ['medical', 'cooking', 'growing'],
    rewardCategories: ['food_supplies', 'medicine', 'goodwill_and_leads', 'seeds'],
    baseLoot: { meal: 14, medicine: 3, silver: 45 },
    description:
      'Unfortified riverbank traveler or refuge camp. Low fortification with diplomatic sensitivity; peaceful parley yields supplies, news, and goodwill, whereas hostility harms regional trust.',
  },
  fortified_stronghold: {
    archetype: 'fortified_stronghold',
    label: 'Fortified Stronghold',
    hazardTier: 'high_military',
    fortificationLevel: 4,
    garrisonStrength: 8,
    retaliationRisk: 0.72,
    requiresTacticalPrep: true,
    diplomacySensitive: true,
    recommendedSkills: ['shooting', 'melee', 'intellectual'],
    rewardCategories: ['military_weapons', 'heavy_silver_vault', 'raid_pressure_relief', 'strategic_intel'],
    baseLoot: { silver: 150, steel: 45, medicine: 4 },
    description:
      'Heavily fortified enemy outpost or armed bunker with perimeter defenses and active garrison. Demands ranged weapons or tactical sabotage; high casualty and retaliation risk if assaulted unprepared.',
  },
};

// ============================================================================
// Internal Helpers
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function nextId(state: GameState, prefix: string): string {
  const mod = ensureTransportOrbit17(state);
  mod.serial += 1;
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  return `${prefix}_${mod.serial}`;
}

function drawRng(rng?: () => number): number {
  const val = rng ? rng() : simulationRandom();
  return Number.isFinite(val) ? clamp(val, 0, 0.999999) : 0.5;
}

function ensureWardrobe(state: GameState): NonNullable<GameState['wardrobe']> {
  if (!state.wardrobe) {
    state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
  }
  return state.wardrobe;
}

function hasResources(
  state: GameState,
  costs: Partial<Record<ResourceType, number>>
): boolean {
  for (const [k, raw] of Object.entries(costs) as Array<[ResourceType, number | undefined]>) {
    const amount = raw ?? 0;
    if (amount > 0 && (state.resources[k] ?? 0) < amount) {
      return false;
    }
  }
  return true;
}

function spendResources(
  state: GameState,
  costs: Partial<Record<ResourceType, number>>
): Partial<Record<ResourceType, number>> {
  const spent: Partial<Record<ResourceType, number>> = {};
  for (const [k, raw] of Object.entries(costs) as Array<[ResourceType, number | undefined]>) {
    const amount = Math.max(0, Math.round(raw ?? 0));
    if (amount > 0) {
      state.resources[k] = Math.max(0, (state.resources[k] ?? 0) - amount);
      spent[k] = amount;
    }
  }
  return spent;
}

function grantResources(
  state: GameState,
  bundle: Partial<Record<ResourceType, number>>
): Partial<Record<ResourceType, number>> {
  const granted: Partial<Record<ResourceType, number>> = {};
  for (const [k, raw] of Object.entries(bundle) as Array<[ResourceType, number | undefined]>) {
    const amount = Math.max(0, Math.round(raw ?? 0));
    if (amount > 0) {
      state.resources[k] = (state.resources[k] ?? 0) + amount;
      granted[k] = amount;
    }
  }
  return granted;
}

function sumCargoWeight(bundle?: Partial<Record<ResourceType, number>>): number {
  if (!bundle) return 0;
  let total = 0;
  for (const v of Object.values(bundle)) {
    total += Math.max(0, Math.round(v ?? 0));
  }
  return total;
}

function sumSeedCount(seeds?: Partial<Record<Crop, number>>): number {
  if (!seeds) return 0;
  let total = 0;
  for (const v of Object.values(seeds)) {
    total += Math.max(0, Math.round(v ?? 0));
  }
  return total;
}

function pushWorldNews(state: GameState, text: string): void {
  if (!state.worldNews) state.worldNews = [];
  state.worldNews.unshift(text);
  if (state.worldNews.length > 30) state.worldNews.length = 30;
}

function pushChronicle(
  state: GameState,
  id: string,
  title: string,
  detail: string,
  severity: 'info' | 'good' | 'warn' | 'danger',
  actorIds?: string[]
): void {
  if (!state.eventHistory) state.eventHistory = [];
  state.eventHistory.unshift({
    id,
    day: state.day,
    hour: state.hour,
    severity,
    title,
    detail,
    ...(actorIds && actorIds.length > 0 ? { actorIds } : {}),
  });
  if (state.eventHistory.length > 80) state.eventHistory.length = 80;
}

function findAvailableColonist(state: GameState, pawnId: string): Pawn | null {
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn) return null;
  if (!availableForAssignment(state, pawn)) return null;
  return pawn;
}

function createEmptyOrbitalStages(): Record<OrbitalWorkStage, OrbitalStageRecord> {
  return {
    prototype: {
      stage: 'prototype',
      completed: false,
      attempts: 0,
      materialsSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
    },
    static_test: {
      stage: 'static_test',
      completed: false,
      attempts: 0,
      materialsSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
    },
    flight_production: {
      stage: 'flight_production',
      completed: false,
      attempts: 0,
      materialsSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
    },
    crew_training: {
      stage: 'crew_training',
      completed: false,
      attempts: 0,
      materialsSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
    },
  };
}

function createFreshState(): TransportAndOrbit17State {
  return {
    version: 1,
    serial: 0,
    maritime: {
      shipyard: null,
      vessels: [],
      voyages: [],
      seedVault: {},
      quarantineHistory: [],
      islandNewsLog: [],
    },
    aviation: {
      airfield: null,
      fuelStock: 0,
      totalFuelRefined: 0,
      aircraft: [],
      pilots: {},
      missions: [],
      evacuationRecords: [],
    },
    orbital: {
      currentStage: 'not_started',
      stages: createEmptyOrbitalStages(),
      staticTests: [],
      certifiedCrewIds: [],
      propellantLoaded: 0,
      launchReadiness: 'in_progress',
      launchDecisionHistory: [],
      autoLaunchBlockedCount: 0,
    },
    siteEncounters: [],
    causalLedger: {
      evidence: [],
      encounters: [],
    },
  };
}

// ============================================================================
// Root Accessor & Save/Reload Serialization
// ============================================================================

export function ensureTransportOrbit17(state: GameState): TransportAndOrbit17State {
  const s = state as GameStateWithTransportOrbit17;
  if (s.transportOrbit17 && s.transportOrbit17.version === 1) {
    // Defensive hydration for partial legacy or restored snapshots
    const mod = s.transportOrbit17;
    if (!mod.maritime) mod.maritime = createFreshState().maritime;
    if (!mod.maritime.seedVault) mod.maritime.seedVault = {};
    if (!Array.isArray(mod.maritime.vessels)) mod.maritime.vessels = [];
    if (!Array.isArray(mod.maritime.voyages)) mod.maritime.voyages = [];
    if (!Array.isArray(mod.maritime.quarantineHistory)) mod.maritime.quarantineHistory = [];
    if (!Array.isArray(mod.maritime.islandNewsLog)) mod.maritime.islandNewsLog = [];
    if (!mod.aviation) mod.aviation = createFreshState().aviation;
    if (!Array.isArray(mod.aviation.aircraft)) mod.aviation.aircraft = [];
    if (!mod.aviation.pilots) mod.aviation.pilots = {};
    if (!Array.isArray(mod.aviation.missions)) mod.aviation.missions = [];
    if (!Array.isArray(mod.aviation.evacuationRecords)) mod.aviation.evacuationRecords = [];
    if (!mod.orbital) mod.orbital = createFreshState().orbital;
    if (!mod.orbital.stages) mod.orbital.stages = createEmptyOrbitalStages();
    if (!Array.isArray(mod.orbital.staticTests)) mod.orbital.staticTests = [];
    if (!Array.isArray(mod.orbital.certifiedCrewIds)) mod.orbital.certifiedCrewIds = [];
    if (!Array.isArray(mod.orbital.launchDecisionHistory)) mod.orbital.launchDecisionHistory = [];
    if (!Array.isArray(mod.siteEncounters)) mod.siteEncounters = [];
    if (!mod.causalLedger) mod.causalLedger = { evidence: [], encounters: [] };
    if (!Array.isArray(mod.causalLedger.evidence)) mod.causalLedger.evidence = [];
    if (!Array.isArray(mod.causalLedger.encounters)) mod.causalLedger.encounters = [];
    return mod;
  }
  const fresh = createFreshState();
  s.transportOrbit17 = fresh;
  return fresh;
}

export function serializeTransportOrbit17State(state: GameState): string {
  return JSON.stringify(ensureTransportOrbit17(state));
}

export function deserializeTransportOrbit17State(raw: string): TransportAndOrbit17State | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TransportAndOrbit17State>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (!parsed.maritime || !parsed.aviation || !parsed.orbital || !parsed.causalLedger) return null;
    const base = createFreshState();
    return {
      ...base,
      ...parsed,
      version: 1,
      serial: Number.isFinite(parsed.serial) ? Number(parsed.serial) : 0,
      maritime: {
        ...base.maritime,
        ...parsed.maritime,
        vessels: Array.isArray(parsed.maritime.vessels) ? parsed.maritime.vessels : [],
        voyages: Array.isArray(parsed.maritime.voyages) ? parsed.maritime.voyages : [],
        quarantineHistory: Array.isArray(parsed.maritime.quarantineHistory)
          ? parsed.maritime.quarantineHistory
          : [],
        islandNewsLog: Array.isArray(parsed.maritime.islandNewsLog)
          ? parsed.maritime.islandNewsLog
          : [],
        seedVault: parsed.maritime.seedVault ?? {},
      },
      aviation: {
        ...base.aviation,
        ...parsed.aviation,
        fuelStock: Number.isFinite(parsed.aviation.fuelStock) ? Number(parsed.aviation.fuelStock) : 0,
        totalFuelRefined: Number.isFinite(parsed.aviation.totalFuelRefined)
          ? Number(parsed.aviation.totalFuelRefined)
          : 0,
        aircraft: Array.isArray(parsed.aviation.aircraft) ? parsed.aviation.aircraft : [],
        pilots: parsed.aviation.pilots ?? {},
        missions: Array.isArray(parsed.aviation.missions) ? parsed.aviation.missions : [],
        evacuationRecords: Array.isArray(parsed.aviation.evacuationRecords)
          ? parsed.aviation.evacuationRecords
          : [],
      },
      orbital: {
        ...base.orbital,
        ...parsed.orbital,
        stages: {
          ...createEmptyOrbitalStages(),
          ...(parsed.orbital.stages ?? {}),
        },
        staticTests: Array.isArray(parsed.orbital.staticTests) ? parsed.orbital.staticTests : [],
        certifiedCrewIds: Array.isArray(parsed.orbital.certifiedCrewIds)
          ? parsed.orbital.certifiedCrewIds
          : [],
        launchDecisionHistory: Array.isArray(parsed.orbital.launchDecisionHistory)
          ? parsed.orbital.launchDecisionHistory
          : [],
      },
      siteEncounters: Array.isArray(parsed.siteEncounters) ? parsed.siteEncounters : [],
      causalLedger: {
        evidence: Array.isArray(parsed.causalLedger.evidence) ? parsed.causalLedger.evidence : [],
        encounters: Array.isArray(parsed.causalLedger.encounters)
          ? parsed.causalLedger.encounters
          : [],
      },
    };
  } catch {
    return null;
  }
}

export function restoreTransportOrbit17State(
  state: GameState,
  raw: string | TransportAndOrbit17State
): boolean {
  const restored = typeof raw === 'string' ? deserializeTransportOrbit17State(raw) : raw;
  if (!restored || restored.version !== 1) return false;
  (state as GameStateWithTransportOrbit17).transportOrbit17 = restored;
  ensureTransportOrbit17(state);
  return true;
}

// ============================================================================
// 1. Coastal Shipyard & Island Voyages (RF-090)
// ============================================================================

export function hasCoastalWaterfront(state: GameState): {
  available: boolean;
  anchor?: { x: number; y: number };
  waterTileCount: number;
} {
  let waterTileCount = 0;
  let anchor: { x: number; y: number } | undefined;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const tile = row[x];
      if (tile?.terrain === 'water') {
        waterTileCount += 1;
        if (!anchor) {
          // Prefer a dry land tile adjacent to water for the shipyard slipway
          const neighbors = [
            { x: x - 1, y },
            { x: x + 1, y },
            { x, y: y - 1 },
            { x, y: y + 1 },
          ];
          const shore = neighbors.find((n) => {
            const nt = state.tiles[n.y]?.[n.x];
            return nt && nt.terrain !== 'water';
          });
          anchor = shore ?? { x, y };
        }
      }
    }
  }
  return { available: waterTileCount >= 3, anchor, waterTileCount };
}

export function buildCoastalShipyard(
  state: GameState,
  builderPawnId: string,
  options?: { anchor?: { x: number; y: number } }
): ShipyardBuildResult {
  const mod = ensureTransportOrbit17(state);
  if (mod.maritime.shipyard) {
    return {
      ok: false,
      reason: 'already_built',
      shipyard: mod.maritime.shipyard,
      resourcesSpent: {},
      summary: 'Coastal shipyard is already operational.',
    };
  }
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      resourcesSpent: {},
      summary: 'Builder is unavailable to construct the coastal shipyard.',
    };
  }
  const waterfront = hasCoastalWaterfront(state);
  if (!waterfront.available && !options?.anchor) {
    return {
      ok: false,
      reason: 'no_waterfront',
      resourcesSpent: {},
      summary: 'No navigable waterfront (at least 3 water tiles) was found for a coastal shipyard.',
    };
  }
  if (!hasResources(state, SHIPYARD_BUILD_COST)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      resourcesSpent: {},
      summary: `Insufficient resources to build coastal shipyard (need ${SHIPYARD_BUILD_COST.wood} Wood, ${SHIPYARD_BUILD_COST.steel} Steel, ${SHIPYARD_BUILD_COST.stone} Stone).`,
    };
  }

  const spent = spendResources(state, SHIPYARD_BUILD_COST);
  const worldDay = getWorldDay(state);
  const shipyard: CoastalShipyardState = {
    builtWorldDay: worldDay,
    anchor: options?.anchor ?? waterfront.anchor ?? { x: 1, y: 1 },
    builderPawnId: builder.id,
    berthCapacity: 3,
  };
  mod.maritime.shipyard = shipyard;
  builder.lifeStats = builder.lifeStats ?? {
    joinedDay: state.day,
    structuresBuilt: 0,
    mealsCooked: 0,
    raidersDowned: 0,
    alliesRescued: 0,
    patientsTended: 0,
    cropsHarvested: 0,
    tilesMined: 0,
    researchPoints: 0,
    expeditionsReturned: 0,
  };
  builder.lifeStats.structuresBuilt += 1;
  pushWorldNews(state, `Day ${worldDay}: ${builder.name} completed the Coastal Shipyard slipway.`);

  return {
    ok: true,
    shipyard,
    resourcesSpent: spent,
    summary: `${builder.name} built the Coastal Shipyard (${spent.wood} Wood, ${spent.steel} Steel, ${spent.stone} Stone).`,
  };
}

export function buildVessel(
  state: GameState,
  vesselClass: VesselClass,
  builderPawnId: string,
  customName?: string
): VesselBuildResult {
  const mod = ensureTransportOrbit17(state);
  const shipyard = mod.maritime.shipyard;
  if (!shipyard) {
    return {
      ok: false,
      reason: 'shipyard_required',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'A Coastal Shipyard must be built before constructing boats.',
    };
  }
  const activeVessels = mod.maritime.vessels.filter((v) => v.status !== 'lost');
  if (activeVessels.length >= shipyard.berthCapacity) {
    return {
      ok: false,
      reason: 'berth_full',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Shipyard berths are full (${activeVessels.length}/${shipyard.berthCapacity}).`,
    };
  }
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Shipwright pawn is unavailable.',
    };
  }
  const bp = VESSEL_BLUEPRINTS[vesselClass];
  const constructionSkill = builder.skills.construction ?? 0;
  if (constructionSkill < bp.minConstructionSkill) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `${builder.name} needs Construction ${bp.minConstructionSkill}+ to build a ${bp.label} (has ${constructionSkill}).`,
    };
  }

  const resCost: Partial<Record<ResourceType, number>> = {
    wood: bp.woodCost,
    steel: bp.steelCost,
  };
  if (!hasResources(state, resCost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Insufficient timber/steel for ${bp.label} (need ${bp.woodCost} Wood, ${bp.steelCost} Steel).`,
    };
  }
  const wardrobe = ensureWardrobe(state);
  if (wardrobe.cloth < bp.clothCost) {
    return {
      ok: false,
      reason: 'insufficient_cloth',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Insufficient sailcloth for ${bp.label} (need ${bp.clothCost} Cloth, have ${wardrobe.cloth}).`,
    };
  }

  const spent = spendResources(state, resCost);
  wardrobe.cloth -= bp.clothCost;

  const worldDay = getWorldDay(state);
  const vesselId = nextId(state, 'vessel');
  const vessel: CoastalVessel = {
    id: vesselId,
    name: customName?.trim() || `${bp.label} #${mod.maritime.vessels.length + 1}`,
    vesselClass,
    builtWorldDay: worldDay,
    builderPawnId: builder.id,
    hullHp: bp.maxHullHp,
    maxHullHp: bp.maxHullHp,
    cargoCapacity: bp.cargoCapacity,
    maxCrew: bp.maxCrew,
    stormResistance: bp.stormResistance,
    status: 'docked',
    voyagesCompleted: 0,
  };
  mod.maritime.vessels.push(vessel);
  pushWorldNews(state, `Day ${worldDay}: Launched ${vessel.name} (${bp.label}) from the Coastal Shipyard.`);

  return {
    ok: true,
    vessel,
    resourcesSpent: spent,
    clothSpent: bp.clothCost,
    summary: `Built ${vessel.name} (${bp.woodCost} Wood, ${bp.clothCost} Cloth, ${bp.steelCost} Steel).`,
  };
}

export function repairVessel(
  state: GameState,
  vesselId: string,
  builderPawnId: string
): VesselRepairResult {
  const mod = ensureTransportOrbit17(state);
  const vessel = mod.maritime.vessels.find((v) => v.id === vesselId);
  if (!vessel) {
    return {
      ok: false,
      reason: 'vessel_not_found',
      repairedHp: 0,
      resourcesSpent: {},
      summary: 'Vessel not found.',
    };
  }
  if (vessel.status !== 'docked' && vessel.status !== 'damaged') {
    return {
      ok: false,
      reason: 'vessel_not_docked',
      repairedHp: 0,
      resourcesSpent: {},
      summary: `${vessel.name} must be docked to undergo hull repairs.`,
    };
  }
  const missingHp = Math.max(0, vessel.maxHullHp - vessel.hullHp);
  if (missingHp <= 0) {
    return {
      ok: false,
      reason: 'already_full_hull',
      repairedHp: 0,
      resourcesSpent: {},
      summary: `${vessel.name} is already at full hull integrity.`,
    };
  }
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      repairedHp: 0,
      resourcesSpent: {},
      summary: 'Builder is unavailable for hull repair.',
    };
  }
  const cost: Partial<Record<ResourceType, number>> = {
    wood: Math.max(4, Math.ceil(missingHp * 0.25)),
    steel: Math.max(2, Math.ceil(missingHp * 0.1)),
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      repairedHp: 0,
      resourcesSpent: {},
      summary: `Insufficient materials to repair ${vessel.name} (need ${cost.wood} Wood, ${cost.steel} Steel).`,
    };
  }
  const spent = spendResources(state, cost);
  vessel.hullHp = vessel.maxHullHp;
  vessel.status = 'docked';
  return {
    ok: true,
    repairedHp: missingHp,
    resourcesSpent: spent,
    summary: `${builder.name} repaired ${vessel.name} (+${missingHp} hull HP).`,
  };
}

export function calculateVoyageStormRisk(
  state: GameState,
  vessel: CoastalVessel,
  destinationId: IslandDestinationId,
  crew: Pawn[]
): number {
  const dest = ISLAND_DESTINATIONS[destinationId];
  let risk = dest.baseStormRisk;

  if (state.season === 'winter') risk += 0.22;
  else if (state.season === 'autumn') risk += 0.1;

  if (state.weather.type === 'rain') risk += 0.24;
  else if (state.weather.type === 'cold_snap') risk += 0.28;
  else if (state.weather.type === 'solar_flare') risk += 0.12;

  // Hull condition penalty
  const hullRatio = vessel.maxHullHp > 0 ? vessel.hullHp / vessel.maxHullHp : 0;
  if (hullRatio < 0.75) risk += (0.75 - hullRatio) * 0.4;

  // Vessel storm resistance and best navigator skill reduce risk
  const bestNavSkill = crew.reduce(
    (best, p) => Math.max(best, p.skills.intellectual ?? 0, p.skills.construction ?? 0),
    0
  );
  const mitigation = vessel.stormResistance * 0.35 + Math.min(0.18, bestNavSkill * 0.015);
  risk = clamp(risk - mitigation, 0.04, 0.96);
  return Number(risk.toFixed(3));
}

export function dispatchIslandVoyage(
  state: GameState,
  params: DispatchVoyageParams
): DispatchVoyageResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.maritime.shipyard) {
    return {
      ok: false,
      reason: 'shipyard_required',
      stormRisk: 0,
      summary: 'Coastal shipyard is required to dispatch island voyages.',
    };
  }
  const vessel = mod.maritime.vessels.find((v) => v.id === params.vesselId);
  if (!vessel) {
    return {
      ok: false,
      reason: 'vessel_not_found',
      stormRisk: 0,
      summary: 'Vessel not found.',
    };
  }
  if (vessel.status === 'damaged' || vessel.hullHp < Math.ceil(vessel.maxHullHp * 0.4)) {
    return {
      ok: false,
      reason: 'vessel_damaged',
      stormRisk: 0,
      summary: `${vessel.name} needs hull repairs before sailing (${vessel.hullHp}/${vessel.maxHullHp} HP).`,
    };
  }
  if (vessel.status !== 'docked') {
    return {
      ok: false,
      reason: 'vessel_unavailable',
      stormRisk: 0,
      summary: `${vessel.name} is currently ${vessel.status} and cannot depart.`,
    };
  }

  const uniqueCrewIds = Array.from(new Set(params.crewPawnIds));
  if (uniqueCrewIds.length === 0 || uniqueCrewIds.length > vessel.maxCrew) {
    return {
      ok: false,
      reason: 'invalid_crew',
      stormRisk: 0,
      summary: `${vessel.name} requires 1..${vessel.maxCrew} available crew members.`,
    };
  }
  const crew: Pawn[] = [];
  for (const id of uniqueCrewIds) {
    const p = findAvailableColonist(state, id);
    if (!p) {
      return {
        ok: false,
        reason: 'invalid_crew',
        stormRisk: 0,
        summary: `Crew member ${id} is not available at camp.`,
      };
    }
    crew.push(p);
  }

  const dest = ISLAND_DESTINATIONS[params.destinationId];
  const stormRisk = calculateVoyageStormRisk(state, vessel, params.destinationId, crew);
  if (stormRisk >= 0.72 && !params.allowHighStormRisk) {
    return {
      ok: false,
      reason: 'storm_warning_abort',
      stormRisk,
      summary: `Harbor master held ${vessel.name} in port: storm risk to ${dest.name} is ${Math.round(stormRisk * 100)}%.`,
    };
  }

  const outboundCargo = params.outboundCargo ?? {};
  const outboundSeeds = params.outboundSeeds ?? {};
  const cargoWeight = sumCargoWeight(outboundCargo) + sumSeedCount(outboundSeeds);
  if (cargoWeight > vessel.cargoCapacity) {
    return {
      ok: false,
      reason: 'over_cargo_capacity',
      stormRisk,
      summary: `Outbound load (${cargoWeight}) exceeds ${vessel.name} capacity (${vessel.cargoCapacity}).`,
    };
  }

  const mealsNeeded = uniqueCrewIds.length * dest.roundTripDays;
  const totalResNeeded: Partial<Record<ResourceType, number>> = { ...outboundCargo };
  totalResNeeded.meal = (totalResNeeded.meal ?? 0) + mealsNeeded;

  if (!hasResources(state, { meal: totalResNeeded.meal })) {
    return {
      ok: false,
      reason: 'insufficient_meals',
      stormRisk,
      summary: `Need ${totalResNeeded.meal} Meals for voyage provisions and cargo.`,
    };
  }
  if (!hasResources(state, totalResNeeded)) {
    return {
      ok: false,
      reason: 'insufficient_cargo',
      stormRisk,
      summary: 'Colony lacks the specified outbound cargo.',
    };
  }

  for (const [crop, count] of Object.entries(outboundSeeds) as Array<[Crop, number | undefined]>) {
    const req = Math.max(0, Math.round(count ?? 0));
    if (req > 0 && (mod.maritime.seedVault[crop] ?? 0) < req) {
      return {
        ok: false,
        reason: 'insufficient_seeds',
        stormRisk,
        summary: `Seed vault lacks ${req} ${crop} seeds.`,
      };
    }
  }

  // Commit deductions atomically
  spendResources(state, totalResNeeded);
  for (const [crop, count] of Object.entries(outboundSeeds) as Array<[Crop, number | undefined]>) {
    const req = Math.max(0, Math.round(count ?? 0));
    if (req > 0) {
      mod.maritime.seedVault[crop] = Math.max(0, (mod.maritime.seedVault[crop] ?? 0) - req);
    }
  }

  const worldDay = getWorldDay(state);
  const voyageId = nextId(state, 'voyage');
  const voyage: IslandVoyageRecord = {
    id: voyageId,
    vesselId: vessel.id,
    destinationId: dest.id,
    destinationName: dest.name,
    crewPawnIds: uniqueCrewIds,
    departedWorldDay: worldDay,
    returnWorldDay: worldDay + dest.roundTripDays,
    outboundCargo: { ...outboundCargo },
    outboundSeeds: { ...outboundSeeds },
    outboundNews: params.outboundNews,
    mealsProvisioned: mealsNeeded,
    computedStormRisk: stormRisk,
    status: 'at_sea',
    stormEncountered: false,
    hullDamageTaken: 0,
    pendingReturnCargo: {},
    pendingReturnSeeds: {},
    contagionExposure: false,
    summary: `${vessel.name} sailed for ${dest.name} (${dest.roundTripDays}d round-trip, ${Math.round(stormRisk * 100)}% storm risk).`,
  };

  vessel.status = 'at_sea';
  vessel.activeVoyageId = voyage.id;
  for (const p of crew) {
    p.awayOnExpeditionId = voyage.id;
    p.job = { type: 'move', label: `Sailing to ${dest.name}` };
  }
  mod.maritime.voyages.push(voyage);
  pushWorldNews(state, `Day ${worldDay}: ${voyage.summary}`);

  return {
    ok: true,
    voyage,
    stormRisk,
    summary: voyage.summary,
  };
}

export function stepIslandVoyages(
  state: GameState,
  currentWorldDay = getWorldDay(state),
  rng?: () => number
): IslandVoyageResolution[] {
  const mod = ensureTransportOrbit17(state);
  const results: IslandVoyageResolution[] = [];

  for (const voyage of mod.maritime.voyages) {
    if (voyage.status !== 'at_sea') continue;
    if (currentWorldDay < voyage.returnWorldDay) continue;

    const vessel = mod.maritime.vessels.find((v) => v.id === voyage.vesselId);
    const dest = ISLAND_DESTINATIONS[voyage.destinationId];
    const stormRoll = drawRng(rng);
    const stormHit = stormRoll < voyage.computedStormRisk;
    voyage.stormEncountered = stormHit;

    // Release crew back to harbor (if quarantine is required they still arrive at quarantine dock, not lost at sea)
    for (const pid of voyage.crewPawnIds) {
      const pawn = state.pawns.find((p) => p.id === pid);
      if (pawn && pawn.awayOnExpeditionId === voyage.id) {
        pawn.awayOnExpeditionId = null;
        pawn.job = { type: 'idle', label: 'Returned to harbor' };
      }
    }

    if (stormHit && stormRoll < voyage.computedStormRisk * 0.55) {
      // Severe squall forced storm abort: vessel turns back with hull damage & partial jettisoned cargo
      const hullDmg = Math.min(
        vessel ? vessel.hullHp - 10 : 35,
        Math.max(18, Math.round(45 * (1 - (vessel?.stormResistance ?? 0.2) * 0.5)))
      );
      voyage.hullDamageTaken = Math.max(0, hullDmg);
      voyage.status = 'storm_aborted';

      const jettisoned: Partial<Record<ResourceType, number>> = {};
      const salvagedOutbound: Partial<Record<ResourceType, number>> = {};
      for (const [k, v] of Object.entries(voyage.outboundCargo) as Array<[ResourceType, number | undefined]>) {
        const amt = Math.max(0, Math.round(v ?? 0));
        if (amt <= 0) continue;
        const lost = Math.ceil(amt * 0.5);
        const kept = amt - lost;
        if (lost > 0) jettisoned[k] = lost;
        if (kept > 0) salvagedOutbound[k] = kept;
      }
      voyage.jettisonedCargo = jettisoned;
      grantResources(state, salvagedOutbound);

      if (vessel) {
        vessel.hullHp = Math.max(10, vessel.hullHp - voyage.hullDamageTaken);
        vessel.status = vessel.hullHp < Math.ceil(vessel.maxHullHp * 0.4) ? 'damaged' : 'docked';
        vessel.activeVoyageId = undefined;
      }

      voyage.summary = `${vessel?.name ?? voyage.vesselId} aborted the voyage to ${dest.name} due to a severe storm (-${voyage.hullDamageTaken} hull HP, half of outbound cargo jettisoned).`;
      pushWorldNews(state, `Day ${currentWorldDay}: ${voyage.summary}`);
      results.push({
        voyageId: voyage.id,
        vesselId: voyage.vesselId,
        status: voyage.status,
        stormEncountered: true,
        hullDamageTaken: voyage.hullDamageTaken,
        contagionExposure: false,
        awaitingQuarantine: false,
        summary: voyage.summary,
      });
      continue;
    }

    // Completed island crossing (possibly with light storm wear), now entering mandatory harbor quarantine
    const hullDmg = stormHit ? Math.max(8, Math.round(22 * (1 - (vessel?.stormResistance ?? 0.2) * 0.4))) : 0;
    voyage.hullDamageTaken = hullDmg;
    if (vessel) {
      vessel.hullHp = Math.max(15, vessel.hullHp - hullDmg);
      vessel.status = 'quarantined';
      vessel.activeVoyageId = voyage.id;
    }

    // Scale trade payout slightly if outbound cargo/news was sent
    const tradeBonus = sumCargoWeight(voyage.outboundCargo) >= 15 ? 1.2 : 1.0;
    const returnCargo: Partial<Record<ResourceType, number>> = {};
    for (const [k, v] of Object.entries(dest.returnCargo) as Array<[ResourceType, number | undefined]>) {
      if (v && v > 0) {
        returnCargo[k] = Math.round(v * tradeBonus);
      }
    }
    const returnSeeds: Partial<Record<Crop, number>> = {};
    for (const [crop, v] of Object.entries(dest.returnSeeds) as Array<[Crop, number | undefined]>) {
      if (v && v > 0) returnSeeds[crop] = v;
    }

    const contagionRoll = drawRng(rng);
    const contagionExposure = contagionRoll < dest.baseContagionRisk;

    voyage.pendingReturnCargo = returnCargo;
    voyage.pendingReturnSeeds = returnSeeds;
    voyage.pendingIslandNews =
      voyage.outboundNews
        ? `${dest.newsTemplate} Island traders acknowledged our dispatch: "${voyage.outboundNews}".`
        : dest.newsTemplate;
    voyage.contagionExposure = contagionExposure;
    if (contagionExposure) {
      voyage.contagionTag = dest.id === 'saltwind_haven' ? 'harbor_fever_spores' : 'sea_blight_mildew';
    }
    voyage.status = 'quarantine_pending';
    voyage.summary = `${vessel?.name ?? voyage.vesselId} returned from ${dest.name} and anchored at the quarantine buoy awaiting health inspection.`;

    results.push({
      voyageId: voyage.id,
      vesselId: voyage.vesselId,
      status: voyage.status,
      stormEncountered: stormHit,
      hullDamageTaken: hullDmg,
      contagionExposure,
      awaitingQuarantine: true,
      summary: voyage.summary,
    });
  }

  return results;
}

export function runVoyageQuarantineCheck(
  state: GameState,
  voyageId: string,
  options: QuarantineCheckOptions = {}
): QuarantineCheckResult {
  const mod = ensureTransportOrbit17(state);
  const voyage = mod.maritime.voyages.find((v) => v.id === voyageId);
  if (!voyage) {
    return {
      ok: false,
      reason: 'voyage_not_found',
      outbreakTriggered: false,
      summary: 'Voyage not found.',
    };
  }
  if (voyage.status !== 'quarantine_pending') {
    return {
      ok: false,
      reason: 'not_awaiting_quarantine',
      outbreakTriggered: false,
      summary: `Voyage ${voyageId} is not awaiting quarantine inspection (status: ${voyage.status}).`,
    };
  }

  const action: QuarantineAction = options.action ?? 'inspect_and_treat';
  const vessel = mod.maritime.vessels.find((v) => v.id === voyage.vesselId);
  let inspector: Pawn | null = null;
  if (action !== 'bypass_quarantine') {
    if (options.inspectorPawnId) {
      inspector = findAvailableColonist(state, options.inspectorPawnId);
      if (!inspector) {
        return {
          ok: false,
          reason: 'invalid_inspector',
          outbreakTriggered: false,
          summary: 'Quarantine inspector is unavailable.',
        };
      }
    } else {
      inspector =
        state.pawns
          .filter((p) => availableForAssignment(state, p))
          .sort((a, b) => (b.skills.medical ?? 0) - (a.skills.medical ?? 0))[0] ?? null;
    }
  }

  const worldDay = getWorldDay(state);
  const detected = voyage.contagionExposure;
  let medicineSpent = 0;
  let outcome: QuarantineOutcome = 'cleared';
  let outbreakTriggered = false;
  let deliveredCargo: Partial<Record<ResourceType, number>> = {};
  let deliveredSeeds: Partial<Record<Crop, number>> = {};

  if (action === 'bypass_quarantine') {
    deliveredCargo = grantResources(state, voyage.pendingReturnCargo);
    for (const [crop, count] of Object.entries(voyage.pendingReturnSeeds) as Array<
      [Crop, number | undefined]
    >) {
      if (isCrop(crop) && count && count > 0) {
        mod.maritime.seedVault[crop] = (mod.maritime.seedVault[crop] ?? 0) + count;
        deliveredSeeds[crop] = count;
      }
    }
    if (detected) {
      outcome = 'breach';
      outbreakTriggered = true;
      for (const pid of voyage.crewPawnIds) {
        const p = state.pawns.find((c) => c.id === pid && !c.dead);
        if (p) {
          p.hp = Math.max(20, p.hp - 18);
          p.mood = Math.max(10, p.mood - 15);
        }
      }
      pushChronicle(
        state,
        nextId(state, 'quarantine_breach'),
        'Harbor Quarantine Breach',
        `${vessel?.name ?? voyage.vesselId} unloaded ${voyage.contagionTag ?? 'contagion'} from ${voyage.destinationName} without screening.`,
        'danger',
        voyage.crewPawnIds
      );
    } else {
      outcome = 'cleared';
    }
    voyage.status = 'completed';
  } else if (action === 'purge_contaminated' && detected) {
    // Burn organic cargo & seeds safely; keep sterile inorganic goods (steel, silver, stone)
    const sterileCargo: Partial<Record<ResourceType, number>> = {};
    for (const k of ['steel', 'silver', 'stone'] as const) {
      const amt = voyage.pendingReturnCargo[k];
      if (amt && amt > 0) sterileCargo[k] = amt;
    }
    deliveredCargo = grantResources(state, sterileCargo);
    outcome = 'purged';
    voyage.status = 'purged_quarantine';
  } else {
    // inspect_and_treat
    if (detected) {
      const neededMed = (inspector?.skills.medical ?? 0) >= 6 ? 1 : 2;
      const wantsTreatment = options.useMedicine !== false;
      if (!wantsTreatment || (state.resources.medicine ?? 0) < neededMed) {
        return {
          ok: false,
          reason: 'insufficient_medicine',
          outbreakTriggered: false,
          summary: `Quarantine detected ${voyage.contagionTag ?? 'contagion'} — need ${neededMed} Medicine to decontaminate (or choose purge_contaminated).`,
        };
      }
      spendResources(state, { medicine: neededMed });
      medicineSpent = neededMed;
      outcome = 'decontaminated';
    } else {
      outcome = 'cleared';
    }

    deliveredCargo = grantResources(state, voyage.pendingReturnCargo);
    for (const [crop, count] of Object.entries(voyage.pendingReturnSeeds) as Array<
      [Crop, number | undefined]
    >) {
      if (isCrop(crop) && count && count > 0) {
        mod.maritime.seedVault[crop] = (mod.maritime.seedVault[crop] ?? 0) + count;
        deliveredSeeds[crop] = count;
      }
    }
    voyage.status = 'completed';
  }

  voyage.quarantineOutcome = outcome;
  voyage.deliveredWorldDay = worldDay;
  voyage.pendingReturnCargo = {};
  voyage.pendingReturnSeeds = {};

  if (voyage.pendingIslandNews) {
    const newsEntry: IslandNewsEntry = {
      id: nextId(state, 'island_news'),
      voyageId: voyage.id,
      destinationId: voyage.destinationId,
      worldDay,
      headline: voyage.pendingIslandNews,
    };
    mod.maritime.islandNewsLog.push(newsEntry);
    pushWorldNews(state, `Day ${worldDay} [${voyage.destinationName}]: ${voyage.pendingIslandNews}`);
  }

  if (vessel) {
    vessel.voyagesCompleted += 1;
    vessel.activeVoyageId = undefined;
    vessel.status = vessel.hullHp < Math.ceil(vessel.maxHullHp * 0.4) ? 'damaged' : 'docked';
  }

  const summary =
    outcome === 'decontaminated'
      ? `Quarantine decontaminated ${voyage.contagionTag} (${medicineSpent} Medicine) and cleared cargo & seeds from ${voyage.destinationName}.`
      : outcome === 'purged'
        ? `Quarantine purged contaminated biological cargo from ${voyage.destinationName}; sterile cargo salvaged safely.`
        : outcome === 'breach'
          ? `Quarantine bypassed! ${voyage.contagionTag} entered port from ${voyage.destinationName}, sickening the crew.`
          : `Quarantine cleared ${vessel?.name ?? voyage.vesselId}: cargo, seeds, and news from ${voyage.destinationName} delivered.`;

  const record: QuarantineInspectionRecord = {
    id: nextId(state, 'quar'),
    voyageId: voyage.id,
    vesselId: voyage.vesselId,
    worldDay,
    inspectorPawnId: inspector?.id,
    action,
    contagionDetected: detected,
    medicineSpent,
    outcome,
    cargoDelivered: deliveredCargo,
    seedsDelivered: deliveredSeeds,
    summary,
  };
  mod.maritime.quarantineHistory.push(record);
  voyage.summary = summary;

  return {
    ok: true,
    record,
    outbreakTriggered,
    summary,
  };
}

// ============================================================================
// 2. Air Transport & Evacuation Industry (RF-091)
// ============================================================================

export function buildAirfield(
  state: GameState,
  builderPawnId: string
): AirfieldBuildResult {
  const mod = ensureTransportOrbit17(state);
  if (mod.aviation.airfield) {
    return {
      ok: false,
      reason: 'already_built',
      airfield: mod.aviation.airfield,
      resourcesSpent: {},
      summary: 'Colony airfield is already built.',
    };
  }
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      resourcesSpent: {},
      summary: 'Builder is unavailable to construct the airfield.',
    };
  }
  if (!hasResources(state, AIRFIELD_BUILD_COST)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      resourcesSpent: {},
      summary: `Insufficient resources for airfield (need ${AIRFIELD_BUILD_COST.stone} Stone, ${AIRFIELD_BUILD_COST.steel} Steel, ${AIRFIELD_BUILD_COST.wood} Wood).`,
    };
  }
  const spent = spendResources(state, AIRFIELD_BUILD_COST);
  const worldDay = getWorldDay(state);
  const airfield: AirfieldState = {
    builtWorldDay: worldDay,
    builderPawnId: builder.id,
    hangarSlots: 3,
    runwayIntegrity: 100,
  };
  mod.aviation.airfield = airfield;
  pushWorldNews(state, `Day ${worldDay}: ${builder.name} finished grading the colony Airfield runway.`);

  return {
    ok: true,
    airfield,
    resourcesSpent: spent,
    summary: `${builder.name} constructed the Airfield (${spent.stone} Stone, ${spent.steel} Steel, ${spent.wood} Wood).`,
  };
}

export function startAircraftProject(
  state: GameState,
  model: AircraftModel,
  builderPawnId: string,
  callsign?: string
): AircraftStageResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.aviation.airfield) {
    return {
      ok: false,
      reason: 'airfield_required',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Build an Airfield before starting aircraft manufacturing.',
    };
  }
  if (mod.aviation.aircraft.length >= mod.aviation.airfield.hangarSlots) {
    return {
      ok: false,
      reason: 'hangar_full',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Hangar capacity full (${mod.aviation.aircraft.length}/${mod.aviation.airfield.hangarSlots}).`,
    };
  }
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Lead engineer is unavailable.',
    };
  }
  const bp = AIRCRAFT_BLUEPRINTS[model];
  const intel = builder.skills.intellectual ?? 0;
  if (intel < bp.blueprintCost.minIntellectual) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `${builder.name} needs Intellectual ${bp.blueprintCost.minIntellectual}+ to draft ${bp.label} blueprints (has ${intel}).`,
    };
  }
  const cost: Partial<Record<ResourceType, number>> = { silver: bp.blueprintCost.silver };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Need ${bp.blueprintCost.silver} Silver to procure tooling blueprints for ${bp.label}.`,
    };
  }
  const spent = spendResources(state, cost);
  const worldDay = getWorldDay(state);
  const craft: AircraftRecord = {
    id: nextId(state, 'air'),
    callsign: callsign?.trim() || `RF-${mod.aviation.aircraft.length + 1}`,
    model,
    stage: 'blueprint',
    startedWorldDay: worldDay,
    cargoCapacity: bp.cargoCapacity,
    passengerCapacity: bp.passengerCapacity,
    rangeDays: bp.rangeDays,
    fuelPerDay: bp.fuelPerDay,
    airframeHp: 100,
    flightsCompleted: 0,
    stageHistory: [{ stage: 'blueprint', worldDay, builderPawnId: builder.id }],
  };
  mod.aviation.aircraft.push(craft);
  return {
    ok: true,
    aircraft: craft,
    resourcesSpent: spent,
    clothSpent: 0,
    summary: `Started ${craft.callsign} (${bp.label}) at blueprint stage.`,
  };
}

export function advanceAircraftManufacturing(
  state: GameState,
  aircraftId: string,
  builderPawnId: string
): AircraftStageResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.aviation.airfield) {
    return {
      ok: false,
      reason: 'airfield_required',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Airfield required.',
    };
  }
  const craft = mod.aviation.aircraft.find((a) => a.id === aircraftId);
  if (!craft) {
    return {
      ok: false,
      reason: 'aircraft_not_found',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Aircraft project not found.',
    };
  }
  const currentIdx = AIRCRAFT_STAGE_ORDER.indexOf(craft.stage);
  if (currentIdx < 0 || currentIdx >= AIRCRAFT_STAGE_ORDER.length - 1) {
    return {
      ok: false,
      reason: 'already_flight_ready',
      aircraft: craft,
      resourcesSpent: {},
      clothSpent: 0,
      summary: `${craft.callsign} is already flight-ready.`,
    };
  }
  const nextStage = AIRCRAFT_STAGE_ORDER[currentIdx + 1] as Exclude<
    AircraftManufacturingStage,
    'blueprint'
  >;
  const builder = findAvailableColonist(state, builderPawnId);
  if (!builder) {
    return {
      ok: false,
      reason: 'invalid_builder',
      resourcesSpent: {},
      clothSpent: 0,
      summary: 'Engineer is unavailable.',
    };
  }
  const bp = AIRCRAFT_BLUEPRINTS[craft.model];
  const stageCost = bp.stageCosts[nextStage];
  const bestSkill = Math.max(builder.skills.construction ?? 0, builder.skills.intellectual ?? 0);
  if (bestSkill < stageCost.minSkill) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `${builder.name} needs Construction or Intellectual ${stageCost.minSkill}+ for ${nextStage} (has ${bestSkill}).`,
    };
  }

  const resCost: Partial<Record<ResourceType, number>> = {
    steel: stageCost.steel,
    wood: stageCost.wood,
    silver: stageCost.silver,
  };
  if (!hasResources(state, resCost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Insufficient materials for ${craft.callsign} ${nextStage} stage.`,
    };
  }
  const wardrobe = ensureWardrobe(state);
  if (wardrobe.cloth < stageCost.cloth) {
    return {
      ok: false,
      reason: 'insufficient_cloth',
      resourcesSpent: {},
      clothSpent: 0,
      summary: `Need ${stageCost.cloth} Cloth for ${craft.callsign} ${nextStage} (have ${wardrobe.cloth}).`,
    };
  }

  const spent = spendResources(state, resCost);
  wardrobe.cloth -= stageCost.cloth;
  const worldDay = getWorldDay(state);
  craft.stage = nextStage;
  craft.stageHistory.push({ stage: nextStage, worldDay, builderPawnId: builder.id });
  if (nextStage === 'flight_ready') {
    craft.completedWorldDay = worldDay;
    pushWorldNews(state, `Day ${worldDay}: ${craft.callsign} (${bp.label}) passed final check and is flight-ready.`);
  }

  return {
    ok: true,
    aircraft: craft,
    resourcesSpent: spent,
    clothSpent: stageCost.cloth,
    summary: `Advanced ${craft.callsign} to ${nextStage}.`,
  };
}

export function refineAviationFuel(
  state: GameState,
  batches: number,
  method: 'biofuel' | 'synthetic' = 'biofuel',
  refinerPawnId?: string
): FuelRefineResult {
  const mod = ensureTransportOrbit17(state);
  const count = Math.floor(batches);
  if (!Number.isFinite(count) || count <= 0) {
    return {
      ok: false,
      reason: 'invalid_batches',
      fuelProduced: 0,
      newFuelStock: mod.aviation.fuelStock,
      resourcesSpent: {},
      summary: 'Refining batch count must be a positive integer.',
    };
  }

  let refiner: Pawn | null = null;
  if (refinerPawnId) {
    refiner = findAvailableColonist(state, refinerPawnId);
    if (!refiner) {
      return {
        ok: false,
        reason: 'invalid_refiner',
        fuelProduced: 0,
        newFuelStock: mod.aviation.fuelStock,
        resourcesSpent: {},
        summary: 'Refiner pawn is unavailable.',
      };
    }
  }

  const perBatch: Partial<Record<ResourceType, number>> =
    method === 'biofuel'
      ? { wood: 10, raw_food: 6 }
      : { wood: 8, steel: 2, silver: 6 };
  const totalCost: Partial<Record<ResourceType, number>> = {};
  for (const [k, v] of Object.entries(perBatch) as Array<[ResourceType, number | undefined]>) {
    if (v) totalCost[k] = v * count;
  }

  if (!hasResources(state, totalCost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      fuelProduced: 0,
      newFuelStock: mod.aviation.fuelStock,
      resourcesSpent: {},
      summary: `Insufficient feedstock to refine ${count} ${method} fuel batch(es).`,
    };
  }

  const spent = spendResources(state, totalCost);
  const skillBonus = refiner && (refiner.skills.intellectual ?? 0) >= 6 ? 2 : 0;
  const basePerBatch = method === 'synthetic' ? 14 : 10;
  const fuelProduced = count * (basePerBatch + skillBonus);

  mod.aviation.fuelStock += fuelProduced;
  mod.aviation.totalFuelRefined += fuelProduced;

  return {
    ok: true,
    fuelProduced,
    newFuelStock: mod.aviation.fuelStock,
    resourcesSpent: spent,
    summary: `Refined +${fuelProduced} aviation fuel via ${method} (stock: ${mod.aviation.fuelStock}).`,
  };
}

export function trainPilot(
  state: GameState,
  pawnId: string,
  sessions = 1
): PilotTrainingResult {
  const mod = ensureTransportOrbit17(state);
  const pawn = findAvailableColonist(state, pawnId);
  const count = Math.max(1, Math.floor(sessions));
  if (!pawn) {
    return {
      ok: false,
      reason: 'invalid_pawn',
      fuelSpent: 0,
      restSpent: 0,
      summary: 'Colonist is unavailable for pilot training.',
    };
  }

  const fuelCost = count * 4;
  const restCost = count * 10;
  if (mod.aviation.fuelStock < fuelCost) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      fuelSpent: 0,
      restSpent: 0,
      summary: `Need ${fuelCost} aviation fuel for ${count} pilot training session(s) (have ${mod.aviation.fuelStock}).`,
    };
  }
  if (pawn.rest < restCost + 10) {
    return {
      ok: false,
      reason: 'pawn_exhausted',
      fuelSpent: 0,
      restSpent: 0,
      summary: `${pawn.name} is too fatigued for flight training (rest ${Math.round(pawn.rest)}).`,
    };
  }

  mod.aviation.fuelStock -= fuelCost;
  pawn.rest = Math.max(5, pawn.rest - restCost);

  const worldDay = getWorldDay(state);
  const existing = mod.aviation.pilots[pawn.id];
  const hoursAdded = count * 6;
  const totalHours = (existing?.flightHours ?? 0) + hoursAdded;
  const rating: PilotRating =
    totalHours >= 18 ? 'instrument_rated' : totalHours >= 6 ? 'certified' : 'trainee';

  const cert: PilotCertification = {
    pawnId: pawn.id,
    pawnName: pawn.name,
    rating,
    flightHours: totalHours,
    missionsFlown: existing?.missionsFlown ?? 0,
    lastTrainedWorldDay: worldDay,
  };
  mod.aviation.pilots[pawn.id] = cert;

  return {
    ok: true,
    certification: cert,
    fuelSpent: fuelCost,
    restSpent: restCost,
    summary: `${pawn.name} logged +${hoursAdded} flight hours (total ${totalHours}h, rating: ${rating}).`,
  };
}

export function evaluateFlightWeatherWindow(
  state: GameState,
  pilotRating: PilotRating,
  options?: { emergencyOverride?: boolean }
): FlightWeatherWindow {
  const weatherType = state.weather.type;
  const override = Boolean(options?.emergencyOverride);

  if (weatherType === 'solar_flare') {
    return {
      open: false,
      weatherType,
      visibilityScore: 45,
      icingRisk: 0,
      fuelMultiplier: 1.5,
      emergencyOverrideUsed: false,
      blockingReason: 'Solar flare disrupts avionics and radio navigation across all flight corridors.',
    };
  }

  if (weatherType === 'rain') {
    const allowed = pilotRating === 'instrument_rated';
    return {
      open: allowed,
      weatherType,
      visibilityScore: 48,
      icingRisk: state.season === 'winter' ? 0.45 : 0.1,
      fuelMultiplier: 1.25,
      emergencyOverrideUsed: false,
      ...(allowed
        ? {}
        : {
            blockingReason:
              'Heavy rain requires an instrument-rated pilot for safe takeoff and landing.',
          }),
    };
  }

  if (weatherType === 'cold_snap') {
    const allowed = pilotRating === 'instrument_rated' && override;
    return {
      open: allowed,
      weatherType,
      visibilityScore: 35,
      icingRisk: 0.72,
      fuelMultiplier: 1.45,
      emergencyOverrideUsed: allowed,
      ...(allowed
        ? {}
        : {
            blockingReason:
              'Severe cold snap icing hazard closes routine flight windows (only instrument-rated emergency override permitted).',
          }),
    };
  }

  if (weatherType === 'heatwave') {
    return {
      open: true,
      weatherType,
      visibilityScore: 88,
      icingRisk: 0,
      fuelMultiplier: 1.15,
      emergencyOverrideUsed: false,
    };
  }

  return {
    open: true,
    weatherType,
    visibilityScore: weatherType === 'eclipse' ? 76 : 98,
    icingRisk: 0,
    fuelMultiplier: 1.0,
    emergencyOverrideUsed: false,
  };
}

export function dispatchCargoAirlift(
  state: GameState,
  params: CargoAirliftParams
): AirMissionDispatchResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.aviation.airfield) {
    return {
      ok: false,
      reason: 'airfield_required',
      fuelRequired: 0,
      summary: 'Airfield must be operational before dispatching flights.',
    };
  }
  const craft = mod.aviation.aircraft.find((a) => a.id === params.aircraftId);
  if (!craft) {
    return {
      ok: false,
      reason: 'aircraft_not_found',
      fuelRequired: 0,
      summary: 'Aircraft not found.',
    };
  }
  if (craft.stage !== 'flight_ready') {
    return {
      ok: false,
      reason: 'aircraft_not_ready',
      fuelRequired: 0,
      summary: `${craft.callsign} is still in ${craft.stage} stage and not flight-ready.`,
    };
  }
  if (craft.inFlightMissionId) {
    return {
      ok: false,
      reason: 'aircraft_in_flight',
      fuelRequired: 0,
      summary: `${craft.callsign} is already assigned to an active flight.`,
    };
  }

  const pilot = findAvailableColonist(state, params.pilotPawnId);
  if (!pilot) {
    return {
      ok: false,
      reason: 'invalid_pilot',
      fuelRequired: 0,
      summary: 'Selected pilot is not available at camp.',
    };
  }
  const cert = mod.aviation.pilots[pilot.id];
  if (!cert || (cert.rating !== 'certified' && cert.rating !== 'instrument_rated')) {
    return {
      ok: false,
      reason: 'pilot_untrained',
      fuelRequired: 0,
      summary: `${pilot.name} is not a certified pilot (rating: ${cert?.rating ?? 'untrained'}).`,
    };
  }

  let destinationLabel = 'Regional Air Corridor';
  let distanceDays = Math.max(1, Math.round(params.distanceDays ?? 1));
  if (params.targetEchoId) {
    const echo = state.echoColonies?.find((e) => e.id === params.targetEchoId);
    if (!echo) {
      return {
        ok: false,
        reason: 'target_not_found',
        fuelRequired: 0,
        summary: `Target Echo colony ${params.targetEchoId} not found.`,
      };
    }
    destinationLabel = echo.name;
  } else if (params.targetNodeId) {
    const node = state.worldNodes?.find((n) => n.id === params.targetNodeId);
    if (!node) {
      return {
        ok: false,
        reason: 'target_not_found',
        fuelRequired: 0,
        summary: `Target world node ${params.targetNodeId} not found.`,
      };
    }
    destinationLabel = node.name;
    distanceDays = Math.max(1, node.distanceDays);
  }

  if (distanceDays > craft.rangeDays) {
    return {
      ok: false,
      reason: 'out_of_range',
      fuelRequired: 0,
      summary: `${destinationLabel} (${distanceDays}d) exceeds ${craft.callsign} range (${craft.rangeDays}d).`,
    };
  }

  const weatherWindow = evaluateFlightWeatherWindow(state, cert.rating, { emergencyOverride: false });
  if (!weatherWindow.open) {
    return {
      ok: false,
      reason: 'weather_window_closed',
      weatherWindow,
      fuelRequired: 0,
      summary: weatherWindow.blockingReason ?? 'Flight weather window is closed.',
    };
  }

  const cargoWeight = sumCargoWeight(params.outboundCargo);
  if (cargoWeight <= 0) {
    return {
      ok: false,
      reason: 'empty_manifest',
      weatherWindow,
      fuelRequired: 0,
      summary: 'Cargo airlift requires non-empty outbound cargo.',
    };
  }
  if (cargoWeight > craft.cargoCapacity) {
    return {
      ok: false,
      reason: 'over_cargo_capacity',
      weatherWindow,
      fuelRequired: 0,
      summary: `Cargo weight (${cargoWeight}) exceeds ${craft.callsign} capacity (${craft.cargoCapacity}).`,
    };
  }

  const fuelRequired = Math.ceil(distanceDays * craft.fuelPerDay * weatherWindow.fuelMultiplier);
  if (mod.aviation.fuelStock < fuelRequired) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      weatherWindow,
      fuelRequired,
      summary: `Insufficient aviation fuel for ${destinationLabel} airlift (need ${fuelRequired}, have ${mod.aviation.fuelStock}).`,
    };
  }
  if (!hasResources(state, params.outboundCargo)) {
    return {
      ok: false,
      reason: 'insufficient_cargo',
      weatherWindow,
      fuelRequired,
      summary: 'Colony stockpile does not cover the outbound airlift cargo.',
    };
  }

  // Commit atomic deductions
  mod.aviation.fuelStock -= fuelRequired;
  spendResources(state, params.outboundCargo);
  pilot.rest = Math.max(10, pilot.rest - 8);

  const worldDay = getWorldDay(state);
  const missionId = nextId(state, 'airlift');
  const mission: AirMissionRecord = {
    id: missionId,
    kind: 'cargo_airlift',
    aircraftId: craft.id,
    pilotPawnId: pilot.id,
    targetEchoId: params.targetEchoId,
    targetNodeId: params.targetNodeId,
    destinationLabel,
    distanceDays,
    departedWorldDay: worldDay,
    returnWorldDay: worldDay + distanceDays,
    fuelSpent: fuelRequired,
    outboundCargo: { ...params.outboundCargo },
    returnCargo: { ...(params.expectedReturnCargo ?? {}) },
    passengerIds: [],
    passengerNames: [],
    stabilizedPassengerIds: [],
    emergencyOverride: false,
    status: 'in_flight',
    summary: `${craft.callsign} departed with ${pilot.name} carrying cargo to ${destinationLabel} (${fuelRequired} fuel).`,
  };

  craft.inFlightMissionId = mission.id;
  pilot.awayOnExpeditionId = mission.id;
  pilot.job = { type: 'move', label: `Flying airlift to ${destinationLabel}` };
  mod.aviation.missions.push(mission);

  return {
    ok: true,
    mission,
    weatherWindow,
    fuelRequired,
    summary: mission.summary,
  };
}

export function dispatchEvacuationFlight(
  state: GameState,
  params: EvacuationFlightParams
): AirMissionDispatchResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.aviation.airfield) {
    return {
      ok: false,
      reason: 'airfield_required',
      fuelRequired: 0,
      summary: 'Airfield required for evacuation flights.',
    };
  }
  const craft = mod.aviation.aircraft.find((a) => a.id === params.aircraftId);
  if (!craft) {
    return {
      ok: false,
      reason: 'aircraft_not_found',
      fuelRequired: 0,
      summary: 'Aircraft not found.',
    };
  }
  if (craft.stage !== 'flight_ready') {
    return {
      ok: false,
      reason: 'aircraft_not_ready',
      fuelRequired: 0,
      summary: `${craft.callsign} is not flight-ready.`,
    };
  }
  if (craft.inFlightMissionId) {
    return {
      ok: false,
      reason: 'aircraft_in_flight',
      fuelRequired: 0,
      summary: `${craft.callsign} is already in flight.`,
    };
  }

  const pilot = findAvailableColonist(state, params.pilotPawnId);
  if (!pilot) {
    return {
      ok: false,
      reason: 'invalid_pilot',
      fuelRequired: 0,
      summary: 'Pilot is unavailable.',
    };
  }
  const cert = mod.aviation.pilots[pilot.id];
  if (!cert || (cert.rating !== 'certified' && cert.rating !== 'instrument_rated')) {
    return {
      ok: false,
      reason: 'pilot_untrained',
      fuelRequired: 0,
      summary: `${pilot.name} lacks pilot certification for evacuation duty.`,
    };
  }

  let medic: Pawn | null = null;
  if (params.medicPawnId) {
    medic = findAvailableColonist(state, params.medicPawnId);
    if (!medic || medic.id === pilot.id) {
      return {
        ok: false,
        reason: 'invalid_medic',
        fuelRequired: 0,
        summary: 'Flight medic is unavailable or duplicates pilot.',
      };
    }
  }

  const uniquePassengers = Array.from(new Set(params.passengerIds));
  if (uniquePassengers.length === 0) {
    return {
      ok: false,
      reason: 'empty_manifest',
      fuelRequired: 0,
      summary: 'Evacuation manifest must list at least one passenger.',
    };
  }
  if (uniquePassengers.length > craft.passengerCapacity) {
    return {
      ok: false,
      reason: 'over_passenger_capacity',
      fuelRequired: 0,
      summary: `Evacuation manifest (${uniquePassengers.length}) exceeds ${craft.callsign} seats (${craft.passengerCapacity}).`,
    };
  }

  const distanceDays = Math.max(1, Math.round(params.distanceDays));
  if (distanceDays > craft.rangeDays) {
    return {
      ok: false,
      reason: 'out_of_range',
      fuelRequired: 0,
      summary: `Evacuation zone (${distanceDays}d) exceeds ${craft.callsign} range (${craft.rangeDays}d).`,
    };
  }

  const weatherWindow = evaluateFlightWeatherWindow(state, cert.rating, {
    emergencyOverride: params.emergencyOverride,
  });
  if (!weatherWindow.open) {
    return {
      ok: false,
      reason: 'weather_window_closed',
      weatherWindow,
      fuelRequired: 0,
      summary: weatherWindow.blockingReason ?? 'Weather window blocks evacuation launch.',
    };
  }

  // Emergency evacuations carry a +4 fuel reserve margin
  const fuelRequired = Math.ceil(distanceDays * craft.fuelPerDay * weatherWindow.fuelMultiplier) + 4;
  if (mod.aviation.fuelStock < fuelRequired) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      weatherWindow,
      fuelRequired,
      summary: `Insufficient aviation fuel for evacuation flight (need ${fuelRequired}, have ${mod.aviation.fuelStock}).`,
    };
  }

  mod.aviation.fuelStock -= fuelRequired;
  pilot.rest = Math.max(10, pilot.rest - 12);
  if (medic) medic.rest = Math.max(10, medic.rest - 10);

  const passengerNames = uniquePassengers.map(
    (id) => state.pawns.find((p) => p.id === id)?.name ?? `Evacuee ${id}`
  );

  const worldDay = getWorldDay(state);
  const missionId = nextId(state, 'evac');
  const mission: AirMissionRecord = {
    id: missionId,
    kind: 'emergency_evacuation',
    aircraftId: craft.id,
    pilotPawnId: pilot.id,
    medicPawnId: medic?.id,
    destinationLabel: params.destinationLabel,
    distanceDays,
    departedWorldDay: worldDay,
    returnWorldDay: worldDay + distanceDays,
    fuelSpent: fuelRequired,
    outboundCargo: {},
    returnCargo: {},
    passengerIds: uniquePassengers,
    passengerNames,
    stabilizedPassengerIds: [],
    emergencyOverride: weatherWindow.emergencyOverrideUsed,
    status: 'in_flight',
    summary: `${craft.callsign} launched emergency evacuation to ${params.destinationLabel} for ${uniquePassengers.length} passenger(s) (${fuelRequired} fuel).`,
  };

  craft.inFlightMissionId = mission.id;
  pilot.awayOnExpeditionId = mission.id;
  pilot.job = { type: 'move', label: `Evacuation flight: ${params.destinationLabel}` };
  if (medic) {
    medic.awayOnExpeditionId = mission.id;
    medic.job = { type: 'move', label: `Flight medic: ${params.destinationLabel}` };
  }
  mod.aviation.missions.push(mission);

  return {
    ok: true,
    mission,
    weatherWindow,
    fuelRequired,
    summary: mission.summary,
  };
}

export function stepAirOperations(
  state: GameState,
  currentWorldDay = getWorldDay(state),
  _rng?: () => number
): AirMissionCompletion[] {
  const mod = ensureTransportOrbit17(state);
  const completions: AirMissionCompletion[] = [];

  for (const mission of mod.aviation.missions) {
    if (mission.status !== 'in_flight') continue;
    if (currentWorldDay < mission.returnWorldDay) continue;

    const craft = mod.aviation.aircraft.find((a) => a.id === mission.aircraftId);
    const pilot = state.pawns.find((p) => p.id === mission.pilotPawnId);
    const medic = mission.medicPawnId
      ? state.pawns.find((p) => p.id === mission.medicPawnId)
      : undefined;

    if (pilot && pilot.awayOnExpeditionId === mission.id) {
      pilot.awayOnExpeditionId = null;
      pilot.job = { type: 'idle', label: 'Landed at airfield' };
    }
    if (medic && medic.awayOnExpeditionId === mission.id) {
      medic.awayOnExpeditionId = null;
      medic.job = { type: 'idle', label: 'Landed at airfield' };
    }
    if (craft) {
      craft.inFlightMissionId = undefined;
      craft.flightsCompleted += 1;
    }
    const cert = mod.aviation.pilots[mission.pilotPawnId];
    if (cert) {
      cert.missionsFlown += 1;
      cert.flightHours += mission.distanceDays * 3;
      if (cert.flightHours >= 18) cert.rating = 'instrument_rated';
    }

    mission.status = 'completed';

    if (mission.kind === 'cargo_airlift') {
      if (mission.targetEchoId) {
        const echo = state.echoColonies?.find((e) => e.id === mission.targetEchoId);
        if (echo) {
          echo.stockpile ??= { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
          for (const key of ['wood', 'steel', 'stone', 'meal', 'medicine', 'silver'] as const) {
            const amt = mission.outboundCargo[key] ?? 0;
            if (amt > 0) echo.stockpile[key] += amt;
          }
          echo.goodwill = clamp(echo.goodwill + 6, -100, 100);
          echo.chronicle ??= [];
          echo.chronicle.unshift(
            `Day ${currentWorldDay}: Received airlift delivery from ${state.colonyName} via ${craft?.callsign ?? mission.aircraftId}.`
          );
        }
      }
      const returnedCargo = grantResources(state, mission.returnCargo);
      mission.summary = `${craft?.callsign ?? mission.aircraftId} completed cargo airlift to ${mission.destinationLabel}.`;
      pushWorldNews(state, `Day ${currentWorldDay}: ${mission.summary}`);
      completions.push({
        missionId: mission.id,
        kind: mission.kind,
        status: 'completed',
        deliveredToEchoId: mission.targetEchoId,
        returnedCargo,
        evacuatedCount: 0,
        stabilizedCount: 0,
        summary: mission.summary,
      });
    } else {
      // Emergency evacuation completion: stabilize wounded colony pawns on board if flight medic present
      const stabilized: string[] = [];
      for (const pid of mission.passengerIds) {
        const passenger = state.pawns.find((p) => p.id === pid && !p.dead);
        if (!passenger) continue;
        if (medic && (passenger.bleeding > 0 || passenger.hp < passenger.maxHp)) {
          passenger.bleeding = 0;
          passenger.hp = Math.min(passenger.maxHp, passenger.hp + 20 + (medic.skills.medical ?? 0) * 2);
          passenger.downed = false;
          stabilized.push(passenger.id);
        } else if (passenger.downed) {
          passenger.bleeding = Math.max(0, passenger.bleeding - 5);
        }
      }
      mission.stabilizedPassengerIds = stabilized;
      mission.summary = `${craft?.callsign ?? mission.aircraftId} evacuated ${mission.passengerIds.length} passenger(s) via ${mission.destinationLabel}${stabilized.length > 0 ? ` (${stabilized.length} stabilized in flight)` : ''}.`;
      mod.aviation.evacuationRecords.push({
        missionId: mission.id,
        worldDay: currentWorldDay,
        aircraftId: mission.aircraftId,
        pilotPawnId: mission.pilotPawnId,
        medicPawnId: mission.medicPawnId,
        evacuatedCount: mission.passengerIds.length,
        stabilizedCount: stabilized.length,
        destinationLabel: mission.destinationLabel,
        summary: mission.summary,
      });
      pushWorldNews(state, `Day ${currentWorldDay}: ${mission.summary}`);
      completions.push({
        missionId: mission.id,
        kind: mission.kind,
        status: 'completed',
        returnedCargo: {},
        evacuatedCount: mission.passengerIds.length,
        stabilizedCount: stabilized.length,
        summary: mission.summary,
      });
    }
  }

  return completions;
}

// ============================================================================
// 3. Staged Orbital Technology Program (RF-092)
// ============================================================================

export function advanceOrbitalPrototype(
  state: GameState,
  leadPawnId: string
): OrbitalStageActionResult {
  const mod = ensureTransportOrbit17(state);
  const rec = mod.orbital.stages.prototype;
  if (rec.completed) {
    return {
      ok: false,
      reason: 'stage_already_completed',
      stage: 'prototype',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Orbital prototype stage is already completed.',
    };
  }
  const lead = findAvailableColonist(state, leadPawnId);
  if (!lead) {
    return {
      ok: false,
      reason: 'invalid_lead',
      stage: 'prototype',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Lead researcher is unavailable.',
    };
  }
  const intel = lead.skills.intellectual ?? 0;
  if (intel < ORBITAL_STAGE_COSTS.prototype.minIntellectual) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      stage: 'prototype',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `${lead.name} needs Intellectual ${ORBITAL_STAGE_COSTS.prototype.minIntellectual}+ to build the orbital prototype (has ${intel}).`,
    };
  }
  const cost: Partial<Record<ResourceType, number>> = {
    steel: ORBITAL_STAGE_COSTS.prototype.steel,
    silver: ORBITAL_STAGE_COSTS.prototype.silver,
    wood: ORBITAL_STAGE_COSTS.prototype.wood,
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      stage: 'prototype',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Insufficient materials for orbital thruster prototype.',
    };
  }

  const spent = spendResources(state, cost);
  const worldDay = getWorldDay(state);
  rec.attempts += 1;
  rec.completed = true;
  rec.completedWorldDay = worldDay;
  rec.leadPawnId = lead.id;
  rec.materialsSpent = spent;
  rec.verificationNote = `Subscale thruster & guidance bench assembled by ${lead.name}.`;
  mod.orbital.currentStage = 'static_test';
  pushWorldNews(state, `Day ${worldDay}: Orbital Program completed Stage 1 (Prototype).`);

  return {
    ok: true,
    stage: 'prototype',
    currentStage: mod.orbital.currentStage,
    resourcesSpent: spent,
    clothSpent: 0,
    fuelSpent: 0,
    summary: `Orbital Stage 1 (Prototype) completed by ${lead.name}. Ready for Static Test.`,
  };
}

export function repairOrbitalStaticTestStand(
  state: GameState,
  leadPawnId: string
): OrbitalStageActionResult {
  const mod = ensureTransportOrbit17(state);
  const pendingRepair = [...mod.orbital.staticTests].reverse().find((t) => t.repairRequired && !t.repaired);
  if (!pendingRepair) {
    return {
      ok: false,
      reason: 'stage_already_completed',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'No damaged static test stand requires repair.',
    };
  }
  const lead = findAvailableColonist(state, leadPawnId);
  if (!lead) {
    return {
      ok: false,
      reason: 'invalid_lead',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Lead engineer unavailable for test stand repair.',
    };
  }
  const cost: Partial<Record<ResourceType, number>> = {
    steel: ORBITAL_STAGE_COSTS.static_test_repair.steel,
    silver: ORBITAL_STAGE_COSTS.static_test_repair.silver,
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Insufficient resources to repair orbital static test stand.',
    };
  }
  const spent = spendResources(state, cost);
  pendingRepair.repaired = true;
  return {
    ok: true,
    stage: 'static_test',
    currentStage: mod.orbital.currentStage,
    resourcesSpent: spent,
    clothSpent: 0,
    fuelSpent: 0,
    summary: `${lead.name} repaired the static test stand after ${pendingRepair.outcome}. Ready for re-test.`,
  };
}

export function runOrbitalStaticTest(
  state: GameState,
  leadPawnId: string,
  options?: { rng?: () => number; forceOutcome?: StaticTestOutcome }
): StaticTestResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.orbital.stages.prototype.completed) {
    return {
      ok: false,
      reason: 'stage_prerequisite_unmet',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Complete Stage 1 (Prototype) before running a Static Test.',
    };
  }
  const rec = mod.orbital.stages.static_test;
  if (rec.completed) {
    return {
      ok: false,
      reason: 'stage_already_completed',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Static Test already passed nominal certification.',
    };
  }
  const unrepaired = mod.orbital.staticTests.find((t) => t.repairRequired && !t.repaired);
  if (unrepaired) {
    return {
      ok: false,
      reason: 'stage_prerequisite_unmet',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `Repair the static test stand from ${unrepaired.id} before firing again.`,
    };
  }
  const lead = findAvailableColonist(state, leadPawnId);
  if (!lead) {
    return {
      ok: false,
      reason: 'invalid_lead',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Lead engineer is unavailable for static test.',
    };
  }
  const bestSkill = Math.max(lead.skills.intellectual ?? 0, lead.skills.construction ?? 0);
  if (bestSkill < ORBITAL_STAGE_COSTS.static_test.minIntellectual) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `${lead.name} needs Intellectual/Construction ${ORBITAL_STAGE_COSTS.static_test.minIntellectual}+ to run static hot-fire (has ${bestSkill}).`,
    };
  }
  const cost: Partial<Record<ResourceType, number>> = {
    steel: ORBITAL_STAGE_COSTS.static_test.steel,
    silver: ORBITAL_STAGE_COSTS.static_test.silver,
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Insufficient steel/silver for orbital static test.',
    };
  }
  const fuelNeed = ORBITAL_STAGE_COSTS.static_test.fuel;
  if (mod.aviation.fuelStock < fuelNeed) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      stage: 'static_test',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `Need ${fuelNeed} refined fuel for static hot-fire (have ${mod.aviation.fuelStock}).`,
    };
  }

  const spent = spendResources(state, cost);
  mod.aviation.fuelStock -= fuelNeed;
  rec.attempts += 1;
  rec.fuelSpent += fuelNeed;
  for (const [k, v] of Object.entries(spent) as Array<[ResourceType, number | undefined]>) {
    if (v) rec.materialsSpent[k] = (rec.materialsSpent[k] ?? 0) + v;
  }

  let outcome: StaticTestOutcome;
  if (options?.forceOutcome) {
    outcome = options.forceOutcome;
  } else {
    const roll = drawRng(options?.rng);
    const nominalThreshold = clamp(0.55 + (bestSkill - 6) * 0.05 + (rec.attempts - 1) * 0.15, 0.45, 0.92);
    if (roll < nominalThreshold) outcome = 'nominal';
    else if (roll < nominalThreshold + 0.22) outcome = 'anomaly_repaired';
    else outcome = 'aborted_scrub';
  }

  const worldDay = getWorldDay(state);
  const testRecord: StaticTestRunRecord = {
    id: nextId(state, 'static_test'),
    worldDay,
    leadPawnId: lead.id,
    outcome,
    chamberPressureBar: outcome === 'nominal' ? 210 : outcome === 'anomaly_repaired' ? 174 : 92,
    telemetryScore: outcome === 'nominal' ? 96 : outcome === 'anomaly_repaired' ? 68 : 34,
    fuelBurned: fuelNeed,
    repairRequired: outcome !== 'nominal',
    repaired: outcome === 'nominal',
    summary:
      outcome === 'nominal'
        ? `Static hot-fire ${rec.attempts} achieved nominal chamber pressure (210 bar). Flight production unlocked.`
        : outcome === 'anomaly_repaired'
          ? `Static hot-fire ${rec.attempts} flagged a nozzle valve anomaly — stand repair and re-test required.`
          : `Static hot-fire ${rec.attempts} auto-scrubbed on ignition instability — stand repair and re-test required.`,
  };
  mod.orbital.staticTests.push(testRecord);

  if (outcome === 'nominal') {
    rec.completed = true;
    rec.completedWorldDay = worldDay;
    rec.leadPawnId = lead.id;
    rec.verificationNote = testRecord.summary;
    mod.orbital.currentStage = 'flight_production';
    pushWorldNews(state, `Day ${worldDay}: Orbital Program passed Stage 2 (Static Test — Nominal).`);
  }

  return {
    ok: true,
    stage: 'static_test',
    currentStage: mod.orbital.currentStage,
    resourcesSpent: spent,
    clothSpent: 0,
    fuelSpent: fuelNeed,
    testRecord,
    summary: testRecord.summary,
  };
}

export function completeOrbitalFlightProduction(
  state: GameState,
  leadPawnId: string
): OrbitalStageActionResult {
  const mod = ensureTransportOrbit17(state);
  const hasNominalTest =
    mod.orbital.stages.static_test.completed &&
    mod.orbital.staticTests.some((t) => t.outcome === 'nominal');
  if (!hasNominalTest) {
    return {
      ok: false,
      reason: 'static_test_not_nominal',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Stage 2 Static Test must pass with a nominal outcome before Flight Production.',
    };
  }
  const rec = mod.orbital.stages.flight_production;
  if (rec.completed) {
    return {
      ok: false,
      reason: 'stage_already_completed',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Orbital Flight Production is already complete.',
    };
  }
  const lead = findAvailableColonist(state, leadPawnId);
  if (!lead) {
    return {
      ok: false,
      reason: 'invalid_lead',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Lead engineer is unavailable for flight vehicle production.',
    };
  }
  const buildSkill = Math.max(lead.skills.construction ?? 0, lead.skills.intellectual ?? 0);
  if (buildSkill < ORBITAL_STAGE_COSTS.flight_production.minConstruction) {
    return {
      ok: false,
      reason: 'insufficient_skill',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `${lead.name} needs Construction/Intellectual ${ORBITAL_STAGE_COSTS.flight_production.minConstruction}+ for flight production.`,
    };
  }

  const cost: Partial<Record<ResourceType, number>> = {
    steel: ORBITAL_STAGE_COSTS.flight_production.steel,
    stone: ORBITAL_STAGE_COSTS.flight_production.stone,
    silver: ORBITAL_STAGE_COSTS.flight_production.silver,
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: 'Insufficient Steel/Stone/Silver for orbital flight vehicle production.',
    };
  }
  const wardrobe = ensureWardrobe(state);
  const clothNeed = ORBITAL_STAGE_COSTS.flight_production.cloth;
  if (wardrobe.cloth < clothNeed) {
    return {
      ok: false,
      reason: 'insufficient_cloth',
      stage: 'flight_production',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      summary: `Need ${clothNeed} Cloth for thermal insulation & recovery chutes (have ${wardrobe.cloth}).`,
    };
  }

  const spent = spendResources(state, cost);
  wardrobe.cloth -= clothNeed;
  const worldDay = getWorldDay(state);
  rec.attempts += 1;
  rec.completed = true;
  rec.completedWorldDay = worldDay;
  rec.leadPawnId = lead.id;
  rec.materialsSpent = spent;
  rec.clothSpent = clothNeed;
  rec.verificationNote = `Orbital flight hull & life-support assembled by ${lead.name}.`;
  mod.orbital.currentStage = 'crew_training';
  pushWorldNews(state, `Day ${worldDay}: Orbital Program completed Stage 3 (Flight Production).`);

  return {
    ok: true,
    stage: 'flight_production',
    currentStage: mod.orbital.currentStage,
    resourcesSpent: spent,
    clothSpent: clothNeed,
    fuelSpent: 0,
    summary: `Orbital Stage 3 (Flight Production) completed by ${lead.name}. Ready for Crew Training.`,
  };
}

export function certifyOrbitalCrew(
  state: GameState,
  crewPawnIds: string[]
): OrbitalCrewTrainingResult {
  const mod = ensureTransportOrbit17(state);
  if (!mod.orbital.stages.flight_production.completed) {
    return {
      ok: false,
      reason: 'stage_prerequisite_unmet',
      stage: 'crew_training',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      certifiedCrewIds: [],
      rejectedPawnIds: [],
      summary: 'Complete Stage 3 (Flight Production) before Crew Training.',
    };
  }
  const rec = mod.orbital.stages.crew_training;
  if (rec.completed) {
    return {
      ok: false,
      reason: 'stage_already_completed',
      stage: 'crew_training',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      certifiedCrewIds: [...mod.orbital.certifiedCrewIds],
      rejectedPawnIds: [],
      summary: 'Orbital crew is already certified.',
    };
  }

  const uniqueIds = Array.from(new Set(crewPawnIds));
  const validCrew: Pawn[] = [];
  const rejectedIds: string[] = [];
  for (const id of uniqueIds) {
    const p = findAvailableColonist(state, id);
    if (!p || p.hp < p.maxHp * 0.6 || p.bleeding > 0) {
      rejectedIds.push(id);
    } else {
      validCrew.push(p);
    }
  }
  if (validCrew.length < ORBITAL_STAGE_COSTS.crew_training.minCrewCount || rejectedIds.length > 0) {
    return {
      ok: false,
      reason: 'invalid_lead',
      stage: 'crew_training',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      certifiedCrewIds: [],
      rejectedPawnIds: rejectedIds,
      summary: 'All orbital crew candidates must be healthy, available colonists.',
    };
  }

  const cost: Partial<Record<ResourceType, number>> = {
    meal: ORBITAL_STAGE_COSTS.crew_training.meal,
    medicine: ORBITAL_STAGE_COSTS.crew_training.medicine,
  };
  if (!hasResources(state, cost)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      stage: 'crew_training',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      certifiedCrewIds: [],
      rejectedPawnIds: [],
      summary: 'Insufficient meals/medicine for orbital crew certification drills.',
    };
  }
  const fuelNeed = ORBITAL_STAGE_COSTS.crew_training.fuel;
  if (mod.aviation.fuelStock < fuelNeed) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      stage: 'crew_training',
      currentStage: mod.orbital.currentStage,
      resourcesSpent: {},
      clothSpent: 0,
      fuelSpent: 0,
      certifiedCrewIds: [],
      rejectedPawnIds: [],
      summary: `Need ${fuelNeed} fuel for orbital centrifuge & abort-drill training.`,
    };
  }

  const spent = spendResources(state, cost);
  mod.aviation.fuelStock -= fuelNeed;
  const worldDay = getWorldDay(state);
  rec.attempts += 1;
  rec.completed = true;
  rec.completedWorldDay = worldDay;
  rec.leadPawnId = validCrew[0].id;
  rec.materialsSpent = spent;
  rec.fuelSpent = fuelNeed;
  rec.verificationNote = `Certified ${validCrew.length} orbital crew member(s) for liftoff.`;

  mod.orbital.certifiedCrewIds = validCrew.map((p) => p.id);
  mod.orbital.currentStage = 'player_launch_decision';
  mod.orbital.launchReadiness = 'awaiting_player_authorization';
  pushWorldNews(
    state,
    `Day ${worldDay}: Orbital Stage 4 (Crew Training) complete. Vehicle on pad awaiting Player Launch Authority.`
  );

  return {
    ok: true,
    stage: 'crew_training',
    currentStage: mod.orbital.currentStage,
    resourcesSpent: spent,
    clothSpent: 0,
    fuelSpent: fuelNeed,
    certifiedCrewIds: [...mod.orbital.certifiedCrewIds],
    rejectedPawnIds: [],
    summary: `Certified ${validCrew.length} orbital crew member(s). Final launch authority rests strictly with the player.`,
  };
}

/**
 * Steps the orbital program passively. Enforces RF-092 invariant:
 * orbital escape NEVER auto-launches without explicit player confirmation.
 */
export function stepOrbitalProgram(state: GameState): {
  autoLaunched: false;
  stage: OrbitalStage;
  launchReadiness: OrbitalLaunchReadiness;
  note: string;
} {
  const mod = ensureTransportOrbit17(state);
  if (
    mod.orbital.currentStage === 'player_launch_decision' &&
    (mod.orbital.launchReadiness === 'awaiting_player_authorization' ||
      mod.orbital.launchReadiness === 'held_by_player')
  ) {
    mod.orbital.autoLaunchBlockedCount += 1;
    return {
      autoLaunched: false,
      stage: mod.orbital.currentStage,
      launchReadiness: mod.orbital.launchReadiness,
      note: 'Orbital vehicle standing by on pad — final launch authority is retained by the player.',
    };
  }
  return {
    autoLaunched: false,
    stage: mod.orbital.currentStage,
    launchReadiness: mod.orbital.launchReadiness,
    note: `Orbital program stage: ${mod.orbital.currentStage}.`,
  };
}

export function authorizeOrbitalLaunch(
  state: GameState,
  decision: OrbitalLaunchDecisionInput
): OrbitalLaunchDecisionResult {
  const mod = ensureTransportOrbit17(state);
  if (mod.orbital.currentStage === 'launched' || mod.orbital.currentStage === 'scrubbed_stay') {
    return {
      ok: false,
      reason: 'already_finalized',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: mod.orbital.currentStage === 'launched',
      propellantBurned: 0,
      summary: `Orbital launch decision already finalized (${mod.orbital.currentStage}).`,
    };
  }
  const allPriorComplete = ORBITAL_WORK_STAGES.every((st) => mod.orbital.stages[st].completed);
  if (!allPriorComplete || mod.orbital.currentStage !== 'player_launch_decision') {
    return {
      ok: false,
      reason: 'program_not_ready',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      summary: 'All four orbital program stages (prototype, static_test, flight_production, crew_training) must complete first.',
    };
  }

  if (!decision.authorizedByPlayer || !decision.playerConfirmed) {
    return {
      ok: false,
      reason: 'player_authority_required',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      summary: 'Launch rejected: explicit player confirmation is required for final orbital authority.',
    };
  }

  const worldDay = getWorldDay(state);

  if (decision.action === 'hold_launch') {
    mod.orbital.launchReadiness = 'held_by_player';
    const rec: OrbitalLaunchDecisionRecord = {
      id: nextId(state, 'orb_dec'),
      worldDay,
      action: 'hold_launch',
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason: decision.reason,
      crewPawnIds: [...mod.orbital.certifiedCrewIds],
      propellantBurned: 0,
      summary: `Player placed orbital launch on pad hold${decision.reason ? `: ${decision.reason}` : ''}.`,
    };
    mod.orbital.launchDecisionHistory.push(rec);
    return {
      ok: true,
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      decisionRecord: rec,
      summary: rec.summary,
    };
  }

  if (decision.action === 'scrub_and_stay') {
    const recovered = Math.floor(mod.orbital.propellantLoaded * 0.5);
    mod.aviation.fuelStock += recovered;
    mod.orbital.propellantLoaded = 0;
    mod.orbital.currentStage = 'scrubbed_stay';
    mod.orbital.launchReadiness = 'scrubbed_stay';
    const rec: OrbitalLaunchDecisionRecord = {
      id: nextId(state, 'orb_dec'),
      worldDay,
      action: 'scrub_and_stay',
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason: decision.reason,
      crewPawnIds: [...mod.orbital.certifiedCrewIds],
      propellantBurned: 0,
      summary: `Player scrubbed orbital departure and chose to remain on the frontier${decision.reason ? ` (${decision.reason})` : ''}.`,
    };
    mod.orbital.launchDecisionHistory.push(rec);
    pushWorldNews(state, `Day ${worldDay}: ${rec.summary}`);
    return {
      ok: true,
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      decisionRecord: rec,
      summary: rec.summary,
    };
  }

  // action === 'launch_now'
  const livingReadyCrew = mod.orbital.certifiedCrewIds.filter((id) =>
    Boolean(findAvailableColonist(state, id))
  );
  if (livingReadyCrew.length === 0) {
    return {
      ok: false,
      reason: 'crew_unready',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      summary: 'No certified orbital crew are currently healthy and available at camp.',
    };
  }

  const weatherWindow = evaluateFlightWeatherWindow(state, 'instrument_rated', {
    emergencyOverride: false,
  });
  if (!weatherWindow.open) {
    return {
      ok: false,
      reason: 'weather_window_closed',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      summary: weatherWindow.blockingReason ?? 'Orbital launch corridor closed by weather.',
    };
  }

  const launchPropellant = ORBITAL_STAGE_COSTS.launch_propellant;
  if (mod.aviation.fuelStock < launchPropellant) {
    return {
      ok: false,
      reason: 'insufficient_fuel',
      launchReadiness: mod.orbital.launchReadiness,
      currentStage: mod.orbital.currentStage,
      launched: false,
      propellantBurned: 0,
      summary: `Need ${launchPropellant} propellant fuel for orbital liftoff (have ${mod.aviation.fuelStock}).`,
    };
  }

  mod.aviation.fuelStock -= launchPropellant;
  mod.orbital.propellantLoaded = launchPropellant;
  mod.orbital.currentStage = 'launched';
  mod.orbital.launchReadiness = 'launched';
  state.shipLaunch.active = true;
  state.shipLaunch.progress = Math.max(state.shipLaunch.progress, 100);

  const rec: OrbitalLaunchDecisionRecord = {
    id: nextId(state, 'orb_dec'),
    worldDay,
    action: 'launch_now',
    authorizedByPlayer: true,
    playerConfirmed: true,
    reason: decision.reason,
    crewPawnIds: livingReadyCrew,
    propellantBurned: launchPropellant,
    summary: `Player authorized orbital launch! ${livingReadyCrew.length} certified crew lifted off (${launchPropellant} propellant burned).`,
  };
  mod.orbital.launchDecisionHistory.push(rec);
  pushWorldNews(state, `Day ${worldDay}: ${rec.summary}`);

  return {
    ok: true,
    launchReadiness: 'launched',
    currentStage: 'launched',
    launched: true,
    propellantBurned: launchPropellant,
    decisionRecord: rec,
    summary: rec.summary,
  };
}

// ============================================================================
// 4. Site Differentiation (RF-022) & Post-First-Light World Access Guard (RF-020)
// ============================================================================

export function classifyWorldSiteArchetype(node: WorldNode): SiteArchetype {
  const idLower = node.id.toLowerCase();
  const nameLower = node.name.toLowerCase();

  if (
    idLower.includes('wreck') ||
    nameLower.includes('wreck') ||
    (node.kind === 'shipwreck' && node.risk !== 'high') ||
    (node.kind === 'signal' && nameLower.includes('river'))
  ) {
    return 'river_wreckage';
  }

  if (
    node.kind === 'pirate_camp' ||
    node.kind === 'bunker' ||
    (node.kind === 'shipwreck' && node.risk === 'high') ||
    idLower.includes('stronghold') ||
    nameLower.includes('stronghold') ||
    nameLower.includes('fortress')
  ) {
    return 'fortified_stronghold';
  }

  return 'riverside_camp';
}

export function getSiteArchetypeProfile(archetype: SiteArchetype): SiteArchetypeProfile {
  return SITE_ARCHETYPE_PROFILES[archetype];
}

export function ensureDifferentiatedWorldNodes(state: GameState): {
  addedIds: string[];
  archetypes: Record<SiteArchetype, string[]>;
} {
  if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
  const addedIds: string[] = [];

  const desired: WorldNode[] = [
    {
      id: 'river_hull_wreckage',
      name: 'Riverbend Hull Wreckage',
      kind: 'shipwreck',
      x: 28,
      y: 42,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'Half-buried orbital hull plating catching lantern glare along the river bend.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Steel salvage, orbital wiring RP, zero garrison retaliation',
    },
    {
      id: 'river_traveler_camp',
      name: 'Reedbank Traveler Camp',
      kind: 'ruined_city',
      x: 36,
      y: 48,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'Canvas shelters and cooking smoke beside a shallow river ford.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Meals, Medicine, traveler goodwill & regional clues',
    },
    {
      id: 'node_pirate_camp',
      name: 'Bloodclaw Fortified Stronghold',
      kind: 'pirate_camp',
      x: 86,
      y: 78,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'Fortified raider bastion with watchtowers, stolen silver vaults, and active garrison.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Bolt Rifle, heavy Silver vault, Steel & reduced raid pressure',
    },
  ];

  for (const spec of desired) {
    if (!state.worldNodes.some((n) => n.id === spec.id)) {
      state.worldNodes.push(spec);
      addedIds.push(spec.id);
    }
  }

  const archetypes: Record<SiteArchetype, string[]> = {
    river_wreckage: [],
    riverside_camp: [],
    fortified_stronghold: [],
  };
  for (const node of state.worldNodes) {
    archetypes[classifyWorldSiteArchetype(node)].push(node.id);
  }
  return { addedIds, archetypes };
}

function hasRangedWeapon(pawn: Pawn): boolean {
  return ['bow', 'pistol', 'rifle', 'smg', 'charge_rifle'].includes(pawn.weapon);
}

export function evaluateSiteEncounter(
  state: GameState,
  nodeId: string,
  squadPawnIds: string[],
  approach: SiteEncounterApproach
): SiteEncounterAssessment {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  if (!node) {
    return {
      ok: false,
      reason: 'node_not_found',
      nodeId,
      approach,
      tacticalPrepMet: false,
      successChance: 0,
      estimatedCasualtyRisk: 0,
      estimatedRetaliationRisk: 0,
      warnings: ['Site node not found.'],
    };
  }
  if (!node.discovered) {
    return {
      ok: false,
      reason: 'node_undiscovered',
      nodeId,
      approach,
      tacticalPrepMet: false,
      successChance: 0,
      estimatedCasualtyRisk: 0,
      estimatedRetaliationRisk: 0,
      warnings: ['Site has not been discovered yet.'],
    };
  }

  const squad = Array.from(new Set(squadPawnIds))
    .map((id) => findAvailableColonist(state, id))
    .filter((p): p is Pawn => Boolean(p));
  if (squad.length === 0) {
    return {
      ok: false,
      reason: 'invalid_squad',
      nodeId,
      approach,
      tacticalPrepMet: false,
      successChance: 0,
      estimatedCasualtyRisk: 0,
      estimatedRetaliationRisk: 0,
      warnings: ['Squad has no available colonists.'],
    };
  }

  const archetype = classifyWorldSiteArchetype(node);
  const profile = getSiteArchetypeProfile(archetype);
  const warnings: string[] = [];

  const rangedCount = squad.filter(hasRangedWeapon).length;
  const bestSkill = (skill: SkillKey): number =>
    squad.reduce((max, p) => Math.max(max, p.skills[skill] ?? 0), 0);

  let tacticalPrepMet = true;
  let successChance = 0.65;
  let casualtyRisk = 0.08;
  let retaliationRisk = profile.retaliationRisk;

  if (archetype === 'river_wreckage') {
    const salvageSkill = Math.max(bestSkill('construction'), bestSkill('intellectual'));
    successChance = clamp(0.58 + salvageSkill * 0.04 + (approach === 'salvage' ? 0.14 : -0.08), 0.2, 0.96);
    casualtyRisk = approach === 'assault' ? 0.22 : 0.06;
    retaliationRisk = 0;
    if (approach === 'parley') {
      warnings.push('Wreckage has no inhabitants to parley with; salvage approach is recommended.');
    }
  } else if (archetype === 'riverside_camp') {
    const diplomacySkill = Math.max(
      bestSkill('medical'),
      bestSkill('cooking'),
      bestSkill('intellectual')
    );
    if (approach === 'parley') {
      successChance = clamp(0.6 + diplomacySkill * 0.045, 0.25, 0.96);
      casualtyRisk = 0.03;
      retaliationRisk = 0;
    } else if (approach === 'assault') {
      successChance = clamp(0.55 + bestSkill('shooting') * 0.04, 0.2, 0.92);
      casualtyRisk = 0.24;
      retaliationRisk = 0.35;
      warnings.push('Attacking a riverside camp damages regional diplomatic goodwill.');
    } else {
      successChance = clamp(0.52 + bestSkill('intellectual') * 0.04, 0.2, 0.9);
      casualtyRisk = 0.1;
      retaliationRisk = 0.12;
    }
  } else {
    // fortified_stronghold
    tacticalPrepMet =
      (approach === 'assault' && rangedCount >= 2 && squad.length >= 2) ||
      (approach === 'stealth' && (bestSkill('intellectual') >= 6 || bestSkill('shooting') >= 6));
    if (!tacticalPrepMet) {
      warnings.push(
        'Fortified stronghold requires tactical preparation (2+ ranged fighters for assault, or skill 6+ for stealth infiltration).'
      );
    }
    if (approach === 'parley' || approach === 'salvage') {
      tacticalPrepMet = false;
      successChance = 0.2;
      casualtyRisk = 0.65;
      retaliationRisk = 0.85;
      warnings.push('Fortified strongholds reject casual salvage or unbacked parley.');
    } else if (approach === 'assault') {
      const combatPower = bestSkill('shooting') * 0.035 + rangedCount * 0.12 + (squad.length - 1) * 0.06;
      successChance = clamp((tacticalPrepMet ? 0.5 : 0.22) + combatPower, 0.12, 0.94);
      casualtyRisk = tacticalPrepMet ? 0.28 : 0.72;
      retaliationRisk = tacticalPrepMet ? 0.35 : 0.85;
    } else {
      // stealth
      successChance = clamp((tacticalPrepMet ? 0.52 : 0.25) + bestSkill('intellectual') * 0.04, 0.15, 0.92);
      casualtyRisk = tacticalPrepMet ? 0.16 : 0.45;
      retaliationRisk = tacticalPrepMet ? 0.25 : 0.65;
    }
  }

  return {
    ok: true,
    nodeId,
    archetype,
    profile,
    approach,
    tacticalPrepMet,
    successChance: Number(successChance.toFixed(3)),
    estimatedCasualtyRisk: Number(casualtyRisk.toFixed(3)),
    estimatedRetaliationRisk: Number(retaliationRisk.toFixed(3)),
    warnings,
  };
}

export function resolveDifferentiatedSiteEncounter(
  state: GameState,
  nodeId: string,
  squadPawnIds: string[],
  approach: SiteEncounterApproach,
  rng?: () => number
): DifferentiatedSiteEncounterResult {
  const assessment = evaluateSiteEncounter(state, nodeId, squadPawnIds, approach);
  if (!assessment.ok || !assessment.archetype || !assessment.profile) {
    return {
      ok: false,
      reason: assessment.reason,
      summary: assessment.warnings[0] ?? 'Cannot resolve site encounter.',
    };
  }

  const node = state.worldNodes!.find((n) => n.id === nodeId)!;
  const squad = Array.from(new Set(squadPawnIds))
    .map((id) => findAvailableColonist(state, id))
    .filter((p): p is Pawn => Boolean(p));

  const passRoll = drawRng(rng);
  const passed = passRoll < assessment.successChance;
  const casualtyRoll = drawRng(rng);
  const retaliationRoll = drawRng(rng);

  const loot: Partial<Record<ResourceType, number>> = {};
  const weaponLoot: Partial<Record<WeaponType, number>> = {};
  let techRpGained = 0;
  let goodwillDelta = 0;
  const woundedPawnIds: string[] = [];
  let retaliationTriggered = false;
  let raidPressureReduced = false;

  if (assessment.archetype === 'river_wreckage') {
    if (passed) {
      loot.steel = assessment.profile.baseLoot.steel ?? 28;
      loot.silver = assessment.profile.baseLoot.silver ?? 35;
      techRpGained = 18;
      node.resolved = true;
      node.mysteryStage = 2;
    } else {
      loot.steel = 10;
    }
    if (casualtyRoll < assessment.estimatedCasualtyRisk) {
      const target = squad[0];
      target.hp = Math.max(25, target.hp - 10);
      woundedPawnIds.push(target.id);
    }
    retaliationTriggered = false;
  } else if (assessment.archetype === 'riverside_camp') {
    if (approach === 'parley' && passed) {
      loot.meal = assessment.profile.baseLoot.meal ?? 14;
      loot.medicine = assessment.profile.baseLoot.medicine ?? 3;
      loot.silver = assessment.profile.baseLoot.silver ?? 45;
      goodwillDelta = 12;
      const outlander = state.factions?.find((f) => f.id === 'outlander_union');
      if (outlander) outlander.goodwill = clamp(outlander.goodwill + goodwillDelta, -100, 100);
      node.resolved = true;
      node.mysteryStage = 2;
    } else if (approach === 'assault') {
      goodwillDelta = -18;
      const outlander = state.factions?.find((f) => f.id === 'outlander_union');
      if (outlander) outlander.goodwill = clamp(outlander.goodwill + goodwillDelta, -100, 100);
      if (passed) {
        loot.meal = 10;
        loot.silver = 30;
      }
      if (casualtyRoll < assessment.estimatedCasualtyRisk) {
        const target = squad[0];
        target.hp = Math.max(20, target.hp - 14);
        woundedPawnIds.push(target.id);
      }
      retaliationTriggered = retaliationRoll < assessment.estimatedRetaliationRisk;
    } else if (passed) {
      loot.meal = 8;
      loot.silver = 25;
      node.resolved = true;
      node.mysteryStage = 2;
    }
  } else {
    // fortified_stronghold
    if (passed) {
      loot.silver = assessment.profile.baseLoot.silver ?? 150;
      loot.steel = assessment.profile.baseLoot.steel ?? 45;
      loot.medicine = assessment.profile.baseLoot.medicine ?? 4;
      weaponLoot.rifle = 1;
      state.weaponStash ??= {};
      state.weaponStash.rifle = (state.weaponStash.rifle ?? 0) + 1;
      raidPressureReduced = true;
      goodwillDelta = 20;
      const outlander = state.factions?.find((f) => f.id === 'outlander_union');
      if (outlander) outlander.goodwill = clamp(outlander.goodwill + goodwillDelta, -100, 100);
      node.resolved = true;
      node.mysteryStage = 2;
    }
    if (casualtyRoll < assessment.estimatedCasualtyRisk) {
      for (const p of squad.slice(0, assessment.tacticalPrepMet ? 1 : 2)) {
        p.hp = Math.max(15, p.hp - (assessment.tacticalPrepMet ? 18 : 34));
        woundedPawnIds.push(p.id);
      }
    }
    retaliationTriggered = !passed || retaliationRoll < assessment.estimatedRetaliationRisk;
  }

  grantResources(state, loot);
  if (techRpGained > 0 && state.research.activeTech) {
    state.research.progress[state.research.activeTech] =
      (state.research.progress[state.research.activeTech] ?? 0) + techRpGained;
  }

  const worldDay = getWorldDay(state);
  node.visits = (node.visits ?? 0) + 1;
  if (node.resolved) node.resolvedDay = worldDay;

  const summary = `${assessment.profile.label} (${node.name}) via ${approach}: ${passed ? 'SUCCESS' : 'SETBACK'}${woundedPawnIds.length > 0 ? ` (${woundedPawnIds.length} wounded)` : ''}${retaliationTriggered ? ' [retaliation alerted]' : ''}.`;
  const record: DifferentiatedSiteEncounterRecord = {
    id: nextId(state, 'site_enc'),
    worldDay,
    nodeId: node.id,
    nodeName: node.name,
    archetype: assessment.archetype,
    approach,
    squadPawnIds: squad.map((p) => p.id),
    passed,
    loot,
    ...(Object.keys(weaponLoot).length > 0 ? { weaponLoot } : {}),
    techRpGained,
    goodwillDelta,
    woundedPawnIds,
    retaliationTriggered,
    raidPressureReduced,
    summary,
  };
  ensureTransportOrbit17(state).siteEncounters.push(record);
  pushWorldNews(state, `Day ${worldDay}: ${summary}`);

  return {
    ok: true,
    record,
    summary,
  };
}

function getChainTargetNodeIds(nodes: WorldNode[]): Set<string> {
  const targets = new Set<string>();
  for (const node of nodes) {
    if (node.nextNodeId) {
      targets.add(node.nextNodeId);
    }
  }
  return targets;
}

/**
 * RF-020 Post-First-Light World Access Guard:
 * Ensures all standard world nodes unlock cleanly whenever First Light completes
 * (`stage === 'aftermath_open'`) or is skipped (`skipFirstLightStory` -> `stage === 'skipped'` or `!enabled`),
 * and ensures no scout remains stranded on `first_light_scout`.
 */
export function ensurePostFirstLightWorldAccess(
  state: GameState,
  options?: PostFirstLightWorldAccessOptions
): PostFirstLightWorldAccessReport {
  const mod = ensureTransportOrbit17(state);
  if (!state.worldNodes || state.worldNodes.length === 0) {
    state.worldNodes = createWorldNodes(state.echoColonies);
  }

  const fl = state.firstLight;
  const stage = fl?.stage ?? 'none';
  const activelyGated = Boolean(
    fl &&
      fl.enabled &&
      fl.stage !== 'aftermath_open' &&
      fl.stage !== 'skipped'
  );

  const chainTargets = getChainTargetNodeIds(state.worldNodes);
  const standardNodeIds: string[] = [];
  const chainLockedNodeIds: string[] = [];
  const unlockedNodeIds: string[] = [];

  for (const node of state.worldNodes) {
    const isChainTarget = chainTargets.has(node.id);
    const parentResolved = state.worldNodes.some(
      (parent) => parent.nextNodeId === node.id && parent.resolved
    );
    if (!isChainTarget || parentResolved || options?.unlockMysteryChain) {
      standardNodeIds.push(node.id);
    } else {
      chainLockedNodeIds.push(node.id);
    }
  }

  if (activelyGated) {
    const report: PostFirstLightWorldAccessReport = {
      gatedByFirstLight: true,
      firstLightStage: stage,
      unlockedNodeIds: [],
      standardNodeIds,
      chainLockedNodeIds,
      totalDiscovered: state.worldNodes.filter((n) => n.discovered).length,
      invariantPassed: true,
      summary: `First Light is active (${stage}); curated world gating remains intact.`,
    };
    mod.worldAccessAudit = report;
    return report;
  }

  // First Light completed, skipped, or disabled: unlock all eligible standard world nodes!
  for (const node of state.worldNodes) {
    const shouldUnlock =
      options?.unlockMysteryChain ||
      !chainTargets.has(node.id) ||
      state.worldNodes.some((p) => p.nextNodeId === node.id && p.resolved);
    if (shouldUnlock && !node.discovered) {
      node.discovered = true;
      unlockedNodeIds.push(node.id);
    }
  }

  // Also ensure no pawn is left stranded on 'first_light_scout' once First Light ends/skips
  let unstrandedScoutId: string | undefined;
  for (const pawn of state.pawns) {
    if (pawn.awayOnExpeditionId === 'first_light_scout') {
      pawn.awayOnExpeditionId = null;
      pawn.job = { type: 'idle', label: 'Back at camp' };
      unstrandedScoutId = pawn.id;
    }
  }

  const totalDiscovered = state.worldNodes.filter((n) => n.discovered).length;
  const invariantCheck = verifyPostFirstLightWorldAccessInvariant(state);

  const report: PostFirstLightWorldAccessReport = {
    gatedByFirstLight: false,
    firstLightStage: stage,
    unlockedNodeIds,
    standardNodeIds,
    chainLockedNodeIds,
    totalDiscovered,
    ...(unstrandedScoutId ? { unstrandedScoutId } : {}),
    invariantPassed: invariantCheck.valid,
    summary:
      unlockedNodeIds.length > 0
        ? `Unlocked ${unlockedNodeIds.length} overworld node(s) after First Light (${stage}); ${totalDiscovered} total nodes accessible.`
        : `All ${standardNodeIds.length} standard overworld nodes are already accessible post-First-Light (${stage}).`,
  };
  mod.worldAccessAudit = report;
  return report;
}

export function skipFirstLightAndUnlockWorld(
  state: GameState,
  options?: PostFirstLightWorldAccessOptions
): PostFirstLightWorldAccessReport {
  skipFirstLightStory(state);
  return ensurePostFirstLightWorldAccess(state, options);
}

export function verifyPostFirstLightWorldAccessInvariant(state: GameState): {
  valid: boolean;
  violations: string[];
  discoveredCount: number;
  standardNodesCount: number;
} {
  const fl = state.firstLight;
  const nodes = state.worldNodes ?? [];
  const violations: string[] = [];

  const postFirstLight =
    !fl || !fl.enabled || fl.stage === 'skipped' || fl.stage === 'aftermath_open';
  const chainTargets = getChainTargetNodeIds(nodes);
  const standardNodes = nodes.filter(
    (n) => !chainTargets.has(n.id) || nodes.some((p) => p.nextNodeId === n.id && p.resolved)
  );

  if (postFirstLight) {
    if (nodes.length === 0) {
      violations.push('No worldNodes initialized after First Light ended/skipped.');
    }
    for (const node of standardNodes) {
      if (!node.discovered) {
        violations.push(`Standard world node ${node.id} (${node.name}) remained locked after First Light.`);
      }
    }
    for (const pawn of state.pawns) {
      if (pawn.awayOnExpeditionId === 'first_light_scout') {
        violations.push(`Pawn ${pawn.id} (${pawn.name}) remained stranded on first_light_scout.`);
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    discoveredCount: nodes.filter((n) => n.discovered).length,
    standardNodesCount: standardNodes.length,
  };
}

// ============================================================================
// 5. Cross-System Causal Story Ledger (RF-037)
// ============================================================================

export function recordCausalEvidence(
  state: GameState,
  input: CausalEvidenceInput
): RecordEvidenceResult {
  const mod = ensureTransportOrbit17(state);
  const ledger = mod.causalLedger;
  if (!input.summary || input.summary.trim().length === 0) {
    return {
      ok: false,
      reason: 'empty_summary',
      summary: 'Evidence record requires a non-empty summary.',
    };
  }

  const worldDay = getWorldDay(state);
  const parentIds = Array.from(new Set(input.parentEvidenceIds ?? []));
  const missingParents: string[] = [];

  for (const pid of parentIds) {
    const parent = ledger.evidence.find((e) => e.id === pid);
    if (!parent) {
      missingParents.push(pid);
    } else if (parent.worldDay > worldDay) {
      return {
        ok: false,
        reason: 'chronological_inversion',
        summary: `Parent evidence ${pid} (Day ${parent.worldDay}) post-dates current Day ${worldDay}.`,
      };
    }
  }
  if (missingParents.length > 0) {
    return {
      ok: false,
      reason: 'missing_parent_evidence',
      missingParentIds: missingParents,
      summary: `Cannot link evidence: missing upstream ID(s) ${missingParents.join(', ')}.`,
    };
  }

  const id = input.id?.trim() || nextId(state, `ev_${input.kind}`);
  if (ledger.evidence.some((e) => e.id === id)) {
    return {
      ok: false,
      reason: 'duplicate_id',
      summary: `Evidence ID ${id} already exists in the causal ledger.`,
    };
  }

  const record: CausalEvidenceRecord = {
    id,
    kind: input.kind,
    worldDay,
    actorIds: Array.from(new Set(input.actorIds)),
    ...(input.factionId ? { factionId: input.factionId } : {}),
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    parentEvidenceIds: parentIds,
    ...(input.codeOrReceipt ? { codeOrReceipt: input.codeOrReceipt } : {}),
    summary: input.summary.trim(),
    metadata: { ...(input.metadata ?? {}) },
  };
  ledger.evidence.push(record);

  return {
    ok: true,
    record,
    summary: `Recorded ${record.kind} evidence [${record.id}]: ${record.summary}`,
  };
}

/**
 * Harvests existing colony prototype/story state (bed-loan jacket, off-beat river signal,
 * First Light river watch, raid tribute demand) into the Causal Story Ledger without duplicating IDs.
 */
export function ingestExistingColonyEvidence(state: GameState): CausalEvidenceRecord[] {
  const mod = ensureTransportOrbit17(state);
  const ledger = mod.causalLedger;
  const created: CausalEvidenceRecord[] = [];

  const bed = state.storyPrototypes?.bedJacket;
  if (bed) {
    const evId = `ev_bed_${bed.eventId}`;
    if (!ledger.evidence.some((e) => e.id === evId)) {
      const actors = [bed.explorerId, bed.placedById, ...(bed.occupantId ? [bed.occupantId] : [])];
      const res = recordCausalEvidence(state, {
        id: evId,
        kind: 'bed_loan',
        actorIds: actors,
        codeOrReceipt: `${bed.clothColor}@${bed.bedX},${bed.bedY}`,
        summary:
          bed.decision === 'yield_to_victim'
            ? `${bed.explorerName}'s reserved bed (${bed.clothColor}) was lent to ${bed.occupantName ?? 'an injured colonist'}.`
            : `${bed.placedByName} marked ${bed.explorerName}'s bed with a ${bed.clothColor} cloth.`,
        metadata: {
          bedX: bed.bedX,
          bedY: bed.bedY,
          decision: bed.decision ?? bed.stage,
        },
      });
      if (res.ok && res.record) created.push(res.record);
    }
  }

  const signal = state.storyPrototypes?.offBeatSignal;
  if (signal) {
    const evId = `ev_river_${signal.eventId}`;
    if (!ledger.evidence.some((e) => e.id === evId)) {
      const actors = [
        ...(signal.recognizedById ? [signal.recognizedById] : []),
        ...(signal.scoutId ? [signal.scoutId] : []),
      ];
      const res = recordCausalEvidence(state, {
        id: evId,
        kind: 'river_signal',
        actorIds: actors,
        codeOrReceipt: `offbeat_${signal.source}_${signal.sourceX}_${signal.sourceY}`,
        summary: `Off-beat riverbank lantern reply traced to ${signal.source} at (${signal.sourceX}, ${signal.sourceY}).`,
        metadata: {
          source: signal.source,
          sourceX: signal.sourceX,
          sourceY: signal.sourceY,
          stage: signal.stage,
        },
      });
      if (res.ok && res.record) created.push(res.record);
    }
  }

  const riverWatch = state.firstLight?.riverWatch;
  if (riverWatch && riverWatch.witnessId) {
    const evId = `ev_witness_river_${riverWatch.witnessId}`;
    if (!ledger.evidence.some((e) => e.id === evId)) {
      const existingRiver = ledger.evidence.find((e) => e.kind === 'river_signal');
      const res = recordCausalEvidence(state, {
        id: evId,
        kind: 'eyewitness',
        actorIds: [
          riverWatch.witnessId,
          ...(riverWatch.friendId ? [riverWatch.friendId] : []),
        ],
        parentEvidenceIds: existingRiver ? [existingRiver.id] : [],
        summary: `Eyewitness ${riverWatch.witnessId} verified the river lantern watch (${riverWatch.phase}).`,
        metadata: {
          phase: riverWatch.phase,
          method: riverWatch.method,
        },
      });
      if (res.ok && res.record) created.push(res.record);
    }
  }

  const raidNeg = state.pendingRaidNegotiation;
  if (raidNeg) {
    const evId = `ev_tribute_${raidNeg.id}`;
    if (!ledger.evidence.some((e) => e.id === evId)) {
      const res = recordCausalEvidence(state, {
        id: evId,
        kind: 'tribute_receipt',
        actorIds: [],
        factionId: raidNeg.factionId,
        codeOrReceipt: `TRB-${raidNeg.id}-${raidNeg.demandSilver}AG`,
        summary: `${raidNeg.leaderName} (${raidNeg.factionName}) issued a ${raidNeg.demandSilver} Silver tribute demand.`,
        metadata: {
          demandSilver: raidNeg.demandSilver,
          leaderName: raidNeg.leaderName,
        },
      });
      if (res.ok && res.record) created.push(res.record);
    }
  }

  return created;
}

function collectAncestorEvidence(
  ledger: CausalStoryLedgerState,
  startIds: string[]
): {
  chainIds: string[];
  coveredKinds: CausalEvidenceKind[];
  missingIds: string[];
  chronologicalViolations: string[];
  cycleDetected: boolean;
} {
  const byId = new Map<string, CausalEvidenceRecord>();
  for (const e of ledger.evidence) byId.set(e.id, e);

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: string[] = [];
  const kinds = new Set<CausalEvidenceKind>();
  const missingIds: string[] = [];
  const chronologicalViolations: string[] = [];
  let cycleDetected = false;

  function dfs(id: string): void {
    if (visiting.has(id)) {
      cycleDetected = true;
      return;
    }
    if (visited.has(id)) return;
    const rec = byId.get(id);
    if (!rec) {
      if (!missingIds.includes(id)) missingIds.push(id);
      return;
    }
    visiting.add(id);
    for (const parentId of rec.parentEvidenceIds) {
      const parent = byId.get(parentId);
      if (!parent) {
        if (!missingIds.includes(parentId)) missingIds.push(parentId);
      } else {
        if (parent.worldDay > rec.worldDay) {
          chronologicalViolations.push(`${parentId} (D${parent.worldDay}) > ${rec.id} (D${rec.worldDay})`);
        }
        dfs(parentId);
      }
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(rec.id);
    kinds.add(rec.kind);
  }

  for (const id of startIds) {
    dfs(id);
  }

  return {
    chainIds: ordered,
    coveredKinds: Array.from(kinds),
    missingIds,
    chronologicalViolations,
    cycleDetected,
  };
}

export function recordDownstreamCausalEncounter(
  state: GameState,
  input: DownstreamEncounterInput
): DownstreamEncounterResult {
  const mod = ensureTransportOrbit17(state);
  const ledger = mod.causalLedger;
  const refs = Array.from(new Set(input.referencedEvidenceIds));

  if (refs.length === 0) {
    return {
      ok: false,
      reason: 'empty_evidence_references',
      summary: 'Downstream causal encounter must reference at least one upstream evidence ID.',
    };
  }

  const missing = refs.filter((id) => !ledger.evidence.some((e) => e.id === id));
  if (missing.length > 0) {
    return {
      ok: false,
      reason: 'missing_upstream_evidence',
      missingEvidenceIds: missing,
      summary: `Downstream encounter rejected: unknown upstream evidence ID(s) ${missing.join(', ')}.`,
    };
  }

  const traversal = collectAncestorEvidence(ledger, refs);
  const survivingEyewitnessIds: string[] = [];
  for (const id of traversal.chainIds) {
    const rec = ledger.evidence.find((e) => e.id === id);
    if (rec?.kind === 'eyewitness') {
      for (const aid of rec.actorIds) {
        const pawn = state.pawns.find((p) => p.id === aid && !p.dead);
        if (pawn && !survivingEyewitnessIds.includes(pawn.id)) {
          survivingEyewitnessIds.push(pawn.id);
        }
      }
    }
  }

  // Leverage scales with distinct causal pillars + transitive chain depth + living eyewitness testimony
  const leverageScore = clamp(
    traversal.coveredKinds.length * 16 +
      Math.min(20, traversal.chainIds.length * 3) +
      survivingEyewitnessIds.length * 8,
    10,
    100
  );

  let goodwillDelta = 0;
  if (input.factionId) {
    const faction = state.factions?.find((f) => f.id === input.factionId);
    if (faction) {
      goodwillDelta = Math.max(4, Math.round(leverageScore / 10));
      faction.goodwill = clamp(faction.goodwill + goodwillDelta, -100, 100);
    }
  }

  const worldDay = getWorldDay(state);
  const encId = nextId(state, 'causal_enc');
  const defaultSummary = `${input.title}: substantiated by upstream evidence [${refs.join(', ')}] (chain depth ${traversal.chainIds.length}, leverage ${leverageScore}/100).`;
  const encounter: DownstreamCausalEncounter = {
    id: encId,
    kind: input.kind,
    worldDay,
    title: input.title,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    ...(input.factionId ? { factionId: input.factionId } : {}),
    actorIds: Array.from(new Set(input.actorIds)),
    referencedEvidenceIds: refs,
    coveredKinds: traversal.coveredKinds,
    survivingEyewitnessIds,
    leverageScore,
    goodwillDelta,
    summary: input.summary?.trim() || defaultSummary,
  };

  ledger.encounters.push(encounter);
  pushWorldNews(state, `Day ${worldDay}: ${encounter.summary}`);
  pushChronicle(state, encounter.id, encounter.title, encounter.summary, 'good', encounter.actorIds);

  // Award personal memory to participating colonists
  for (const aid of encounter.actorIds) {
    const pawn = state.pawns.find((p) => p.id === aid && !p.dead);
    if (pawn) {
      addPawnMemory(state, pawn, {
        kind: 'river_light',
        eventId: encounter.id,
        place: input.nodeId ?? state.colonyName,
        moodDelta: 4,
        opinionDelta: 0,
        summary: encounter.summary,
      });
    }
  }

  return {
    ok: true,
    encounter,
    summary: encounter.summary,
  };
}

export function verifyCausalStoryChain(
  state: GameState,
  encounterId?: string
): CausalChainVerificationResult {
  const ledger = ensureTransportOrbit17(state).causalLedger;

  if (encounterId) {
    const enc = ledger.encounters.find((e) => e.id === encounterId);
    if (!enc) {
      return {
        valid: false,
        encounterId,
        chainIds: [],
        coveredKinds: [],
        missingReferences: [encounterId],
        chronologicalViolations: [],
        cycleDetected: false,
        summary: `Encounter ${encounterId} not found in causal story ledger.`,
      };
    }

    const traversal = collectAncestorEvidence(ledger, enc.referencedEvidenceIds);
    const chrono = [...traversal.chronologicalViolations];
    for (const refId of enc.referencedEvidenceIds) {
      const ev = ledger.evidence.find((e) => e.id === refId);
      if (ev && ev.worldDay > enc.worldDay) {
        chrono.push(`${refId} (D${ev.worldDay}) > ${enc.id} (D${enc.worldDay})`);
      }
    }

    const valid =
      traversal.missingIds.length === 0 &&
      chrono.length === 0 &&
      !traversal.cycleDetected &&
      traversal.chainIds.length > 0;

    return {
      valid,
      encounterId: enc.id,
      chainIds: traversal.chainIds,
      coveredKinds: traversal.coveredKinds,
      missingReferences: traversal.missingIds,
      chronologicalViolations: chrono,
      cycleDetected: traversal.cycleDetected,
      summary: valid
        ? `Causal chain verified for ${enc.id}: ${traversal.chainIds.length} linked evidence nodes across [${traversal.coveredKinds.join(', ')}].`
        : `Causal chain invalid for ${enc.id}.`,
    };
  }

  // Whole-ledger audit
  const allStartIds = ledger.evidence.map((e) => e.id);
  const traversal = collectAncestorEvidence(ledger, allStartIds);
  const missing = [...traversal.missingIds];
  const chrono = [...traversal.chronologicalViolations];

  for (const enc of ledger.encounters) {
    for (const refId of enc.referencedEvidenceIds) {
      const ev = ledger.evidence.find((e) => e.id === refId);
      if (!ev) {
        if (!missing.includes(refId)) missing.push(refId);
      } else if (ev.worldDay > enc.worldDay) {
        chrono.push(`${refId} (D${ev.worldDay}) > ${enc.id} (D${enc.worldDay})`);
      }
    }
  }

  const valid = missing.length === 0 && chrono.length === 0 && !traversal.cycleDetected;
  return {
    valid,
    chainIds: traversal.chainIds,
    coveredKinds: traversal.coveredKinds,
    missingReferences: missing,
    chronologicalViolations: chrono,
    cycleDetected: traversal.cycleDetected,
    summary: valid
      ? `Entire causal story ledger verified (${ledger.evidence.length} evidence nodes, ${ledger.encounters.length} downstream encounters).`
      : `Causal story ledger audit failed (${missing.length} missing, ${chrono.length} chronological issues).`,
  };
}
