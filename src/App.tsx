import type { Station } from './components/Production';
import { neighborhoodStatus } from './game/ai/neighborhood';
import { newsOf } from './game/world/campNews';
import { BookOpen as StoryBook } from 'lucide-react';
import { clearAdvice } from './game/ai/adviser';
import { stopMobilePlan, tickMobilePlan } from './game/ai/mobilePlan';
import { activateAutopilot, returnToCamp, restoreAutopilot, stopAutopilot } from './game/ai/autopilot';
import { newcomer } from './game/ai/arrivals';
import { crops } from './game/fieldCrops';
import type { ZoneReview, ZoneTool } from './game/zones';
import { Eraser, Warehouse } from 'lucide-react';
import { decisionBlocks } from './game/ai/handsFree';
import { handsFreeActive, startHandsFree, endHandsFree } from './game/ai/living';
import { rescueLabel } from './game/ai/rescue';
import { activeMilestone, getActiveObjective } from './game/activeObjective';
import { finished, type PlanTarget } from './components/planTarget';
import { availableForAssignment } from './game/character/journey';
import { focusProject, gatherWood, planAction, policyFor } from './game/ai/projects';
import { Eye, ClipboardList } from 'lucide-react';
import { isResting } from './game/character/rest';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Axe,
  BookOpen,
  Compass,
  Crosshair,
  FlaskConical,
  Globe,
  Hammer,
  Hand,
  Heart,
  HeartPulse,
  HelpCircle,
  Home,
  Layers,
  MapPin,
  MoreHorizontal,
  MousePointer2,
  Move,
  Music,
  Pause,
  Pickaxe,
  Play,
  Rocket,
  RotateCcw,
  Save,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sprout,
  Sun,
  Moon,
  CloudRain,
  Snowflake,
  Flame,
  Swords,
  Trash2,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  Coins,
  Check,
  Flag,
  Radio,
  Sparkles,
} from 'lucide-react';
import { BUILD_MENU_ORDER, SECONDS_PER_DAY, ROOM_PREFABS, STRUCTURES, TECH_TREE, TILE_SIZE } from './game/constants';
import { isTileIndoors } from './game/colonyIndex';
import {
  applyToolAtTile,
  canApplyAidNow,
  criticalBloodLoss,
  isWithdrawingUnderTruce,
  prefabCost,
  useFieldMedkit,
  computeActiveAlerts,
  getAmbientTemperature,
  getColonyFoodAnalytics,
  getColonyPower,
  getCriticalTriageStatus,
  getShelterStatus,
  hasBuiltStructure,
  openVisitorProfile,
  quickMarkNearbyResource,
  repairStructureAt,
  resolveArrivalEvent,
  resolveOwedLifeOffer,
  resolvePostRaidProposal,
  resolveRaidNegotiation,
  startShipLaunch, launchStatus, cancelShipLaunch,
  stepSimulation,
  triggerStorytellerEvent,
  undoLastBuildBatch,
} from './game/engine';
import { pendingFavor, respondToReciprocityOffer } from './game/social/social';
import { createExoplanetNewWorldState, createInitialGameState } from './game/mapGen';
import type { NewWorldSeedManifest } from './game/systems/offworldMigration';
import { getPawnJourney, isAtCamp } from './game/character/journey';
import type { Camera } from './game/renderer';
import { sound } from './game/sound';
import {
  FIRST_LIGHT_BANNER_COLORS,
  actOnRiverLead,
  callRexToPawn,
  chooseFirstLightPath,
  customizeFirstLightCamp,
  getScoutChoreImpact,
  riverWitness,
  settleRiverLight,
  placePortableLamp,
  skipFirstLightStory,
  triggerLampBlink,
} from './game/story/firstLight';
import {
  hasUrgentColonyCrisis,
  resolveBedJacketChoice,
  resolveOffBeatSignalChoice,
} from './game/story/earlyPrototypes';
import {
  archiveColonyLegacy,
  loadEchoColonies,
  accessSaves, checkpointOnExit, COLONY_KEY_PREFIX, currentSaveMatches,
  saveNewColony,
  saveEchoColony,
  saveProgress,
} from './game/storage';
import {
  ActiveTool,
  BiomeType,
  DifficultyType,
  GameState,
  Pawn,
  ResourceType,
  ScenarioType,
  Structure,
  StructureType,
} from './game/types';
import type { MissingResourceInfo } from './components/GameCanvas';
import type { ProfileTab } from './components/CharacterProfileModal';
import type { ColonyConfig } from './components/TitleDashboard';
import { BuildIcon } from './components/BuildIcon';
import { CharacterPortraitSVG } from './components/CharacterPortraitSVG';
import { RESOURCE_META, ResourceCostPills, ResourceIcon } from './components/ResourceIcon';
import { canOfferHearthside } from './game/hearthsideShop';

// RF-051: Lazy-loaded heavy non-initial modals, sheets, and panels to keep the initial entry bundle lean.
let loadedCouncil: { councilTick: (s: GameState) => void; stopCouncil: (s: GameState) => void } | null = null;
function councilTick(s: GameState): void {
  if (loadedCouncil) loadedCouncil.councilTick(s);
  else tickMobilePlan(s);
}
function stopCouncil(s: GameState): void {
  if (loadedCouncil) loadedCouncil.stopCouncil(s);
  else {
    stopMobilePlan(s);
    clearAdvice(s);
  }
}

function hasRecentCampFavor(s: GameState): boolean {
  const favorites = s.campLife?.favors;
  const arc = s.campLife?.arc;
  if (!favorites || (arc && !['complete', 'released'].includes(arc.stage))) return false;
  const event = favorites.return ?? favorites.table ?? favorites.hearth;
  if (!event || s.gameTime - event.when > 14) return false;
  const helper = s.pawns.find((p) => p.id === event.actor);
  const guest = s.pawns.find((p) => p.id === event.recipients[0]);
  return Boolean(helper && guest);
}

function hasCampCard(s: GameState): boolean {
  const a = s.campLife?.arc;
  return (
    s.firstLight?.riverWatch?.reunion === 'met' ||
    hasRecentCampFavor(s) ||
    (!!a &&
      a.stage !== 'released' &&
      (!a.hidden || a.stage === 'decide') &&
      (a.stage !== 'complete' || s.gameTime - (a.completed ?? 0) < 12))
  );
}

function shouldShowPlanCard(
  state: GameState,
  delegatedSession: boolean = handsFreeActive(state) || Boolean(state.autopilot?.enabled)
): boolean {
  const p = focusProject(state);
  if (!p) return false;
  const active =
    p.status === 'proposed' ||
    p.status === 'blocked' ||
    p.status === 'building' ||
    p.status === 'gathering' ||
    (p.status === 'paused' && Boolean(p.deferred)) ||
    (finished(p) &&
      state.alerts.some((a) => a.projectId === p.id && state.gameTime - a.createdAt < 12));
  if (!active) return false;
  if (delegatedSession) {
    const policy = policyFor(state);
    const goalPolicy = policy.overrides[p.goal] ?? 'delegate';
    return goalPolicy === 'ask';
  }
  return true;
}

const TitleDashboard = lazy(() =>
  import('./components/TitleDashboard').then((m) => ({ default: m.TitleDashboard }))
);
const KitchenOrders = lazy(() =>
  import('./components/KitchenOrders').then((m) => ({ default: m.KitchenOrders }))
);
const CombatOrders = lazy(() =>
  import('./components/CombatOrders').then((m) => ({ default: m.CombatOrders }))
);
const DefenseCard = lazy(() =>
  import('./components/DefenseCard').then((m) => ({ default: m.DefenseCard }))
);
const SaveConflict = lazy(() =>
  import('./components/SaveConflict').then((m) => ({ default: m.SaveConflict }))
);
const MixSettings = lazy(() =>
  import('./components/MixSettings').then((m) => ({ default: m.MixSettings }))
);
const RescueBanner = lazy(() =>
  import('./components/RescueBanner').then((m) => ({ default: m.RescueBanner }))
);
const CampDecisions = lazy(() =>
  import('./components/CampDecisions').then((m) => ({ default: m.CampDecisions }))
);
const GameCanvas = lazy(() => import('./components/GameCanvas').then((m) => ({ default: m.GameCanvas })));
const ColonistInspector = lazy(() => import('./components/ColonistInspector').then((m) => ({ default: m.ColonistInspector })));
const CharacterProfileModal = lazy(() =>
  import('./components/CharacterProfileModal').then((m) => ({ default: m.CharacterProfileModal }))
);
const ResearchTradeModal = lazy(() =>
  import('./components/ResearchTradeModal').then((m) => ({ default: m.ResearchTradeModal }))
);
const SocietyModal = lazy(() => import('./components/SocietyModal').then((m) => ({ default: m.SocietyModal })));
const WorldModal = lazy(() => import('./components/WorldModal').then((m) => ({ default: m.WorldModal })));
const EventDecisionModal = lazy(() =>
  import('./components/EventDecisionModal').then((m) => ({ default: m.EventDecisionModal }))
);
const EarlyGameGuide = lazy(() =>
  import('./components/EarlyGameGuide').then((m) => ({ default: m.EarlyGameGuide }))
);
const StoryCardModal = lazy(() =>
  import('./components/StoryCardModal').then((m) => ({ default: m.StoryCardModal }))
);
const HearthsidePreviewModal = lazy(() =>
  import('./components/HearthsidePreviewModal').then((m) => ({ default: m.HearthsidePreviewModal }))
);
const StoryletChoiceModal = lazy(() =>
  import('./components/StoryletChoiceModal').then((m) => ({ default: m.StoryletChoiceModal }))
);
const BattleScalesBar = lazy(() =>
  import('./components/BattleScalesBar').then((m) => ({ default: m.BattleScalesBar }))
);
const Production = lazy(() => import('./components/Production').then((m) => ({ default: m.Production })));
const ReleaseNotes = lazy(() => import('./components/ReleaseNotes').then((m) => ({ default: m.ReleaseNotes })));
const PlanCard = lazy(() => import('./components/ColonyPlans').then((m) => ({ default: m.PlanCard })));
const PlanSheet = lazy(() => import('./components/ColonyPlans').then((m) => ({ default: m.PlanSheet })));
const WatchBar = lazy(() => import('./components/WatchBar').then((m) => ({ default: m.WatchBar })));
const LiveDramaRibbon = lazy(() =>
  import('./components/LiveDramaRibbon').then((m) => ({ default: m.LiveDramaRibbon }))
);
const ZoneSheet = lazy(() => import('./components/ZoneSheet').then((m) => ({ default: m.ZoneSheet })));
const ZoneUndo = lazy(() => import('./components/ZoneSheet').then((m) => ({ default: m.ZoneUndo })));
const TileContextCard = lazy(() =>
  import('./components/TileContextCard').then((m) => ({ default: m.TileContextCard }))
);
const ColonyBrain = lazy(() =>
  import('./components/ColonyBrain').then((m) => {
    loadedCouncil = { councilTick: m.councilTick, stopCouncil: m.stopCouncil };
    return { default: m.ColonyBrain };
  })
);
const PilotControls = lazy(async () => {
  const [pilotMod, brainMod] = await Promise.all([
    import('./components/PilotControls'),
    import('./components/ColonyBrain'),
  ]);
  loadedCouncil = { councilTick: brainMod.councilTick, stopCouncil: brainMod.stopCouncil };
  return { default: pilotMod.PilotControls };
});

const MODAL_LOADING_FALLBACK = (
  <div
    role="status"
    aria-live="polite"
    className="fixed inset-0 z-50 bg-[#0A1012]/55 flex items-center justify-center pointer-events-none"
  >
    <div className="rim-panel-warm rounded-full px-4 py-2 text-xs font-semibold text-[#E8AD55] shadow-xl">
      Loading…
    </div>
  </div>
);

const INLINE_PANEL_FALLBACK = (
  <div role="status" aria-live="polite" className="py-3 text-center text-xs text-[#AEC0C1]">
    Loading…
  </div>
);

type DockTab = 'select' | 'orders' | 'build' | 'colony' | 'more';
type BuildCategory = 'production' | 'structure' | 'furniture' | 'defense' | 'power' | 'prefab';
type RosterFilter = 'all' | 'injured' | 'drafted' | 'pinned';

const MOVABLE_STRUCTURE_TYPES: ReadonlySet<Structure['type']> = new Set([
  'bed',
  'med_bed',
  'table',
  'research_bench',
  'lamp',
  'heater',
  'cooler',
  'shelf',
]);

const TILE_CONTEXT_STRUCTURES: ReadonlySet<string> = new Set([
  'shelf',
  'stockpile',
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
  'stonecutter',
  'machining_table',
  'tool_cabinet',
  'multi_analyzer',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'deep_drill',
  'drug_lab',
  'art_bench',
  'sun_lamp',
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'vanometric_cell',
  'power_switch',
  'solar_panel',
  'battery',
]);

interface UiSettings {
  showMinimap: boolean;
  showOverlay: boolean;
  reducedMotion: boolean;
  noShake: boolean;
  noHaptics: boolean;
  lowPerf: boolean;
}

const DEFAULT_SETTINGS: UiSettings = {
  showMinimap: true,
  showOverlay: false,
  reducedMotion: false,
  noShake: false,
  noHaptics: false,
  lowPerf: false,
};

function loadUiSettings(): UiSettings {
  try {
    const raw = localStorage.getItem('rimfront_ui_settings_v2');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function formatClock(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function isPawnAway(state: GameState, pawn: Pawn): boolean {
  return !isAtCamp(pawn) || Boolean(getPawnJourney(state, pawn));
}

function buildWelcomeBackDelta(st: GameState): string {
  const header = `Welcome back to ${st.colonyName} (Day ${st.day}, ${formatClock(st.hour)}).`;
  const lastEventTitle = st.eventHistory?.[0]?.title;
  const eventPart = lastEventTitle ? ` Last event: ${lastEventTitle}.` : '';

  const pendingOffer = pendingFavor(st);
  const readyExp = (st.activeExpeditions ?? []).find((e) => e.status === 'dilemma');
  const activeExp = (st.activeExpeditions ?? [])[0];
  const fl = st.firstLight;

  let leadPart = '';
  if (st.pendingRaidNegotiation) {
    leadPart = ` Open decision: Raid demand from ${st.pendingRaidNegotiation.factionName}.`;
  } else if (st.pendingEvent) {
    leadPart = ` Open decision: ${st.pendingEvent.title}.`;
  } else if (st.postRaidProposal && !st.postRaidProposal.resolvedChoice) {
    leadPart = ` Open decision: ${st.postRaidProposal.proposerName} proposed a post-raid plan.`;
  } else if (pendingOffer) {
    leadPart = ` Open offer: ${pendingOffer.reason}`;
  } else if (readyExp) {
    leadPart = ` Open lead: Expedition ready at ${readyExp.nodeName}.`;
  } else if (activeExp) {
    leadPart = ` Active expedition: ${activeExp.nodeName}.`;
  } else if (fl?.enabled && fl.stage !== 'skipped') {
    if (fl.riverWatch?.welcome === 'pending') {
      leadPart = ` Two meals are set aside for ${fl.missingFriendName ?? 'the new medic'}. The crew is waiting to meet at camp.`;
    } else if (fl.riverWatch?.phase === 'answered') {
      leadPart = ` Open lead: ${fl.missingFriendName ?? 'Traveler'} answered at the river.`;
    } else if (fl.stage === 'aftermath_open' && !fl.riverLeadAction) {
      leadPart = ' Open lead: River lantern sighting awaits your call.';
    } else if (fl.stage === 'stranger_choice' && !fl.choiceMade) {
      leadPart = ` Open decision: ${fl.strangerName ?? 'Traveler'} awaits your choice.`;
    } else if (fl.stage === 'signal_reply') {
      leadPart = ' Open lead: Distant signal beyond the trees.';
    } else if (fl.stage === 'lamp_setup' && !fl.lampPlaced) {
      leadPart = ' Open lead: Place the portable emergency lamp.';
    } else {
      leadPart = ` Next goal: ${getActiveObjective(st)}.`;
    }
  } else {
    leadPart = ` Next goal: ${getActiveObjective(st)}.`;
  }

  return `${header}${eventPart}${leadPart}`;
}

const WAVE52_EXOPLANET_PLAIN_NAMES: Readonly<Record<string, string>> = {
  verdant_gaia: 'Verdant Gaia-IV',
  verdant_gaia_iv: 'Verdant Gaia-IV',
  crystalline_forge: 'Crystalline Forge-IX',
  crystalline_forge_ix: 'Crystalline Forge-IX',
  archon_relic_world: 'Archon Prime',
  archon_prime: 'Archon Prime',
  crimson_frontier: 'Crimson Frontier',
};

function resolveWave52PlainExoplanetName(manifest: NewWorldSeedManifest): string {
  const raw = typeof manifest?.exoplanetName === 'string' ? manifest.exoplanetName.trim() : '';
  if (raw && !raw.includes('_')) return raw;
  const mapped = manifest?.exoplanetId ? WAVE52_EXOPLANET_PLAIN_NAMES[manifest.exoplanetId] : undefined;
  return mapped ?? 'Exoplanet Frontier';
}

export interface AppExoplanetSaveOutcome {
  ok: boolean;
  colonyId?: string;
  error?: string;
  conflict?: boolean;
}

export interface ExecuteAppExoplanetTouchdownParams {
  currentState: GameState;
  manifest: NewWorldSeedManifest;
  createWorld?: (
    manifest: NewWorldSeedManifest,
    options?: {
      difficulty?: DifficultyType;
      originColonyName?: string;
      colonyName?: string;
    }
  ) => GameState | Promise<GameState>;
  saveOrigin?: (
    originState: GameState
  ) => AppExoplanetSaveOutcome | Promise<AppExoplanetSaveOutcome>;
  saveNewWorld?: (
    newWorldState: GameState
  ) => AppExoplanetSaveOutcome | Promise<AppExoplanetSaveOutcome>;
  onApplyNewState?: (
    newWorldState: GameState,
    meta: { toastMessage: string; exoplanetName: string; worldNumber: number }
  ) => void | Promise<void>;
}

export interface ExecuteAppExoplanetTouchdownResult {
  ok: boolean;
  newWorldState: GameState | null;
  originSaved: boolean;
  newWorldSaved: boolean;
  applied: boolean;
  exoplanetName: string;
  worldNumber: number;
  toastMessage: string;
  error?: string;
}

/**
 * Wave 52 Track 3: Deterministic, zero-freebie App orchestration helper for
 * touching down on a real playable Day-1 World #2+ Exoplanet colony.
 * 1) Persists the origin homeworld save first so World #1 is never lost.
 * 2) Generates the playable Exoplanet GameState via createExoplanetNewWorldState.
 * 3) Auto-saves the new World #2+ slot so TitleDashboard shows Interstellar Legacy.
 * 4) Transitions the active game state with a plain-English arrival toast.
 */
export async function executeAppExoplanetTouchdown(
  params: ExecuteAppExoplanetTouchdownParams
): Promise<ExecuteAppExoplanetTouchdownResult> {
  const { currentState, manifest, createWorld, saveOrigin, saveNewWorld, onApplyNewState } = params;
  const exoplanetName = resolveWave52PlainExoplanetName(manifest);
  const worldNumber = Math.max(
    2,
    Math.floor(typeof manifest?.worldNumber === 'number' && Number.isFinite(manifest.worldNumber) ? manifest.worldNumber : 2)
  );

  if (!currentState || currentState.gameOver) {
    return {
      ok: false,
      newWorldState: null,
      originSaved: false,
      newWorldSaved: false,
      applied: false,
      exoplanetName,
      worldNumber,
      toastMessage: '',
      error: 'Cannot touch down on an exoplanet from an ended colony.',
    };
  }

  if (!manifest || !manifest.exoplanetId) {
    return {
      ok: false,
      newWorldState: null,
      originSaved: false,
      newWorldSaved: false,
      applied: false,
      exoplanetName,
      worldNumber,
      toastMessage: '',
      error: 'Missing exoplanet touchdown manifest.',
    };
  }

  // Step 1: Save the origin homeworld first so World #1 is always safely preserved.
  const originSaveResult = await (saveOrigin
    ? saveOrigin(currentState)
    : saveProgress(currentState, false));

  if (!originSaveResult?.ok) {
    return {
      ok: false,
      newWorldState: null,
      originSaved: false,
      newWorldSaved: false,
      applied: false,
      exoplanetName,
      worldNumber,
      toastMessage: '',
      error:
        originSaveResult?.error ??
        'Could not save your homeworld colony before exoplanet touchdown.',
    };
  }

  // Step 2: Generate the real playable Day-1 World #2+ Exoplanet colony state.
  const newWorldState = await (createWorld
    ? createWorld(manifest, {
        difficulty: currentState.difficulty,
        originColonyName: currentState.colonyName,
      })
    : createExoplanetNewWorldState(manifest, {
        difficulty: currentState.difficulty,
        originColonyName: currentState.colonyName,
      }));

  if (currentState.hudPrefs) {
    newWorldState.hudPrefs = { ...currentState.hudPrefs };
  }

  if (
    currentState.colonyId &&
    newWorldState.colonyId &&
    newWorldState.colonyId === currentState.colonyId
  ) {
    newWorldState.colonyId = `${newWorldState.colonyId}_w${worldNumber}`;
  }

  // Step 3: Auto-save the new World #2+ Exoplanet slot so TitleDashboard reflects Interstellar Legacy.
  const newWorldSaveResult = await (saveNewWorld
    ? saveNewWorld(newWorldState)
    : accessSaves(() => {
        let saved = saveNewColony(newWorldState);
        if (
          !saved.ok &&
          saved.error === 'A save with this ID already exists.' &&
          newWorldState.colonyId
        ) {
          const baseId = newWorldState.colonyId;
          for (let suffix = 2; suffix <= 9; suffix += 1) {
            newWorldState.colonyId = `${baseId}_${suffix}`;
            saved = saveNewColony(newWorldState);
            if (saved.ok || saved.error !== 'A save with this ID already exists.') break;
          }
        }
        return saved;
      }));

  if (!newWorldSaveResult?.ok) {
    return {
      ok: false,
      newWorldState,
      originSaved: true,
      newWorldSaved: false,
      applied: false,
      exoplanetName,
      worldNumber,
      toastMessage: '',
      error:
        newWorldSaveResult?.error ??
        'Could not save the new exoplanet colony. Check All colonies or free up browser storage.',
    };
  }

  // Step 4: Transition active state & emit plain-English arrival toast.
  const toastMessage = `Touched down on ${exoplanetName} · World #${worldNumber}`;
  if (onApplyNewState) {
    await onApplyNewState(newWorldState, { toastMessage, exoplanetName, worldNumber });
  }

  return {
    ok: true,
    newWorldState,
    originSaved: true,
    newWorldSaved: true,
    applied: Boolean(onApplyNewState),
    exoplanetName,
    worldNumber,
    toastMessage,
  };
}

export type Wave54PlacementGuideCategory =
  | 'power'
  | 'school'
  | 'alien'
  | 'defense'
  | 'structure'
  | 'general';

export interface Wave54PlacementGuide {
  toolId: string;
  canonicalId: string;
  title: string;
  category: Wave54PlacementGuideCategory;
  wattageBadge: string;
  headline: string;
  placementTip: string;
  unlockNote: string | null;
  liveStatusNote: string | null;
  isPowerRelated: boolean;
  isLocked: boolean;
}

export type Wave54BuildFilterId =
  | 'all'
  | 'essential'
  | 'power'
  | 'alien'
  | 'school_town'
  | 'defense';

export interface Wave54BuildFilterGroup {
  id: Wave54BuildFilterId;
  label: string;
  shortDescription: string;
  structures: StructureType[];
}

type W54Cat = 'p' | 's' | 'a' | 'd' | 't';
type W54Spec = readonly [
  cat: W54Cat,
  badge: string,
  headline: string,
  tip: string,
  pwr?: 1,
  title?: string,
  unlock?: string,
];

const W54_CAT_MAP: Readonly<Record<W54Cat, Wave54PlacementGuideCategory>> = {
  p: 'power',
  s: 'school',
  a: 'alien',
  d: 'defense',
  t: 'structure',
};

const W54_GRID =
  'Connects automatically within 6 tiles of batteries/conduits — or extend with Power Conduits.';
const W54_BAT = 'Pair with Power Batteries';
const W54_C55 = '55% cover';
const W54_C75 = '75% corner peek';
const W54_24 = 'clean 24/7 fuel-free';

const WAVE54_TOOL_ALIASES: Readonly<Record<string, string>> = {
  solar: 'solar_panel',
  geothermal_gen: 'geothermal_generator',
  sandbags: 'sandbag',
  zero_point_generator: 'zero_point_gen',
  molecular_synth_kitchen: 'synth_kitchen',
  holographic_dream_dome: 'dream_dome',
  anti_grav_skimmer: 'grav_pad',
  phase_gate_teleporter: 'phase_gate',
};

const WAVE54_PLACEMENT_SPECS: Readonly<Record<string, W54Spec>> = {
  solar_panel: ['p', '+420W/panel (+1,700W Daytime)', 'Daytime solar power (+420W/panel; +1,700W 4-panel array, 06:00–19:00).', `${W54_GRID} ${W54_BAT} for overnight power.`, 1],
  battery: ['p', '600 Wh · 320W Night', 'Stores 600 Wh of daytime surplus to run turrets, heaters, and stoves overnight.', `${W54_GRID} Place indoors under a roof to shield from rain and raiders.`, 1],
  wind_turbine: ['p', 'Up to +2,300W Wind', 'Up to +2,300W wind output; keep its 6×3 zone clear of trees, rocks, and walls.', `${W54_GRID} ${W54_BAT} for calm lulls.`, 1],
  wood_generator: ['p', '+1,000W 24/7', 'Burns 22 Wood/day for steady +1,000W 24/7 baseload power.', `${W54_GRID} ${W54_BAT} for peak loads.`, 1],
  chemfuel_generator: ['p', '+1,000W 24/7', 'Burns 4.5 Chemfuel/day for steady +1,000W 24/7 power.', `${W54_GRID} Pairs with Biofuel Refinery & Batteries.`, 1],
  watermill_generator: ['p', '+1,100W 24/7', 'Riverbank turbine (+1,100W 24/7); space >3 tiles apart to avoid turbulence.', `Place within 2 tiles of water. ${W54_GRID}`, 1],
  geothermal_generator: ['p', '+3,600W 24/7', `Taps a Steam Geyser for +3,600W ${W54_24} power.`, `Build directly on a Steam Geyser. ${W54_GRID} ${W54_BAT}.`, 1],
  vanometric_cell: ['p', '+1,000W 24/7 Relic', `Archotech relic outputting +1,000W ${W54_24} power with zero breakdowns.`, `${W54_GRID} Place indoors.`, 1],
  power_switch: ['p', '0W Load Shedding', 'Breaker toggling Colony Load Shedding to pause heavy industry during deficits.', `${W54_GRID} Flip OFF to protect defenses and stoves.`, 1],
  school_desk: ['s', '0W Power · +8%/day', "Build inside an enclosed roofed room to create an Indoor Children's Schoolhouse (+8%/day learning, 0W power).", 'Enclose with walls & door so children study safely in any weather. Buildable Day 1.', undefined, undefined, 'Available Day 1'],
  zero_point_gen: ['a', '+5,000W Clean 24/7', `Alien reactor generating +5,000W ${W54_24} power across camp.`, `${W54_GRID} ${W54_BAT} for solar flare reserve.`, 1],
  xeno_lab: ['a', '-300W Power', 'Decodes Alien Salvage from Day 10+ vaults (+35% speed powered).', `${W54_GRID} Link Tool Cabinets & Multi-Analyzers within 5 tiles.`, 1],
  xeno_forge: ['a', '-420W Power', 'Crafts Alien Weapons & Phase-Exo Armor (Rifles, Glaives, Arc Cannons, Exo-Armor).', 'Needs decoded blueprints & Alien Salvage. Link Tool Cabinets within 5 tiles.', 1],
  android_cradle: ['a', '-480W Power', 'Upgrades colonists into Xeno-Androids (no bleeding, climate immune, +28% efficiency).', 'Needs decoded Xeno-Android Chassis, Bio-Circuit & Xeno-Core. Place indoors.', 1],
  synth_kitchen: ['a', '-260W Power', 'Synthesizes 10 Raw Food -> 14 Meals with zero waste.', 'Strictly requires Raw Food and steady power. Link Tool Cabinets within 5 tiles.', 1],
  bio_alloy_wall: ['a', '0W · +3 HP/s Heal', `+3 HP/s self-healing wall (560 HP, ${W54_C75} cover, fireproof, 0W).`, 'Drag 3×3+ for insulated rooms; heals automatically when not burning.'],
  dream_dome: ['a', '-320W Power', 'Holographic starscapes granting +8 Colony Morale and +25% Recreation Joy.', 'Place indoors or in a town plaza for rapid stress relief.', 1],
  grav_pad: ['a', '-250W Power', 'Walkable skimmer launchpad (+22% strike launch speed, +25% caravan speed, 1-day faster logistics).', 'Place on an open perimeter avenue for fast departures.', 1],
  phase_gate: ['a', '-400W Power', 'Walkable spatial relay (+30% instant colony logistics, +32% faster expedition reach).', 'Place near central stockpiles with steady grid power.', 1],
  zero_g_arena: ['a', '-360W Power', 'Low-gravity civic arena boosting recreation joy and festival morale.', `${W54_GRID} Place near dormitories.`, 1, 'Zero-G Recreation Arena', 'Requires decoded Alien Blueprint'],
  empathic_resonance_spire: ['a', '-380W Power', 'Harmonic psychic beacon calming colony stress and rivalries.', `${W54_GRID} Place near living quarters.`, 1, 'Empathic Resonance Spire', 'Requires decoded Alien Blueprint'],
  sandbag: ['d', `0W · ${W54_C55}`, `${W54_C55} for drafted shooters with clear line of sight; slows melee rushers.`, `Alternate with solid walls for ${W54_C75} firing embrasures.`],
  barricade: ['d', `0W · ${W54_C55}`, `${W54_C55} timber-steel barrier with clear friendly line of sight.`, `Alternate with walls for ${W54_C75} protection while slowing breachers.`, undefined, 'Fortified Barricade', 'Available Day 1'],
  turret: ['d', '-150W · 12-Tile Range', 'Automated perimeter gun (12-tile range, -150W) engaging raiders on sight.', `${W54_GRID} Place behind ${W54_C55} Sandbags; separate with stone blast walls.`, 1],
  autocannon_turret: ['d', '-150W · 18-Tile Range', 'Heavy armor-piercing burst turret (18-tile range, -150W) vs armored raiders & mechs.', `Place down open lanes behind ${W54_C55} barriers; separate with stone walls (3.2-tile blast).`, 1, 'Autocannon Turret', 'Requires Precision Turrets'],
  uranium_slug_turret: ['d', '-200W · 24-Tile Range', 'Long-range sniper railgun turret (24-tile range, high AP, -200W).', `Set deep behind ${W54_C75} walls with long sightlines & Battery backup.`, 1, 'Uranium Slug Turret', 'Requires Precision Turrets'],
  mortar: ['d', '0W · 26-Tile Range', 'Long-range 26-tile explosive shell artillery (0W power; Solar Flare immune).', `Build in an open-sky courtyard behind ${W54_C75} walls to shell sieges.`],
  spike_trap: ['d', '0W · 42 Dmg', 'Hidden ambush trap dealing 42 damage + heavy bleed (0W power).', 'Place in 1-tile chokepoints; leave a separate safe door lane for colonists.'],
  ied_he: ['d', '0W · Blast Mine', 'Pressure-triggered explosive mine shattering clustered raider waves (0W power).', `Place in killbox lanes >=4 tiles clear of ${W54_C55} Sandbags & ${W54_C75} walls.`, undefined, 'High-Explosive IED Trap', 'Requires Precision Turrets'],
  wood_wall: ['t', `0W · ${W54_C75}`, `Encloses roofed rooms and gives ${W54_C75} cover.`, 'Drag 3×3+ for hollow rooms; tap any wall with Door to enclose.'],
  stone_wall: ['t', `0W · ${W54_C75}`, `Fireproof 340 HP wall with ${W54_C75} cover and blast shielding.`, 'Drag 3×3+ for fireproof rooms or place between turrets.'],
};

const WAVE54_FILTER_TUPLES: ReadonlyArray<readonly [Wave54BuildFilterId, string, string, readonly StructureType[]]> = [
  ['all', 'All', 'All structures & prefabs', BUILD_MENU_ORDER],
  ['essential', 'Essential', 'Day-1 shelter, school, defense & power', ['wood_wall', 'door', 'bed', 'campfire', 'table', 'torch', 'school_desk', 'research_bench', 'sandbag', 'spike_trap', 'solar_panel', 'battery', 'stone_wall', 'wood_floor']],
  ['power', 'Power', 'Generators, batteries & climate', ['solar_panel', 'battery', 'wind_turbine', 'wood_generator', 'chemfuel_generator', 'watermill_generator', 'geothermal_generator', 'zero_point_gen', 'power_switch', 'lamp', 'heater', 'cooler']],
  ['alien', 'Alien & Sci-Fi', 'Xeno machines, Zero-Point & citadel tech', ['xeno_lab', 'xeno_forge', 'zero_point_gen', 'android_cradle', 'synth_kitchen', 'bio_alloy_wall', 'dream_dome', 'grav_pad', 'phase_gate']],
  ['school_town', 'School & Town', 'Schoolhouse, taverns, homes & culture', ['school_desk', 'tavern_bar', 'hearth_cafe', 'game_hall', 'horseshoe_pin', 'table', 'bed', 'med_bed', 'shelf', 'art_bench', 'brewery']],
  ['defense', 'Defense', 'Cover, traps, turrets & walls', ['sandbag', 'spike_trap', 'turret', 'mortar', 'stone_wall', 'bio_alloy_wall', 'wood_wall', 'door']],
];

/**
 * Wave 54 Track 1: Pure zero-mutation quick-filter catalog for the Mobile Build Drawer.
 */
export function getWave54BuildDrawerFilterGroups(): Wave54BuildFilterGroup[] {
  return WAVE54_FILTER_TUPLES.map(([id, label, shortDescription, structures]) => ({
    id,
    label,
    shortDescription,
    structures: [...structures],
  }));
}

/**
 * Wave 54 Track 1: Pure zero-mutation mobile placement guide for build tools.
 */
export function buildWave54PlacementGuide(
  buildTool: string,
  state?: GameState | null
): Wave54PlacementGuide | null {
  const normalized = typeof buildTool === 'string' ? buildTool.trim().toLowerCase() : '';
  if (!normalized) return null;

  const canonicalId = WAVE54_TOOL_ALIASES[normalized] ?? normalized;
  const spec = WAVE54_PLACEMENT_SPECS[canonicalId];
  const structDef = (STRUCTURES as Record<string, (typeof STRUCTURES)[StructureType] | undefined>)[
    canonicalId
  ];
  if (!spec && !structDef) return null;

  const reqTechId = structDef?.requiresTech;
  const reqTechDef = reqTechId ? TECH_TREE.find((t) => t.id === reqTechId) : undefined;
  const isUnlocked = reqTechId ? Boolean(state?.research?.unlocked?.[reqTechId]) : true;
  const isLocked = Boolean(reqTechId && state && !isUnlocked);
  const unlockNote = reqTechDef
    ? state && isUnlocked
      ? `Unlocked (${reqTechDef.name})`
      : `Requires ${reqTechDef.name}`
    : spec?.[6] ?? 'Available Day 1';

  const isPowerRelated = Boolean(
    spec?.[4] === 1 ||
      structDef?.category === 'power' ||
      structDef?.powerGen ||
      structDef?.powerUse ||
      structDef?.powerDraw
  );

  let liveStatusNote: string | null = null;
  if (state) {
    if (isPowerRelated && Array.isArray(state.tiles) && state.tiles.length > 0) {
      const p = getColonyPower(state);
      const hint =
        p.maxWh === 0 && (canonicalId === 'solar_panel' || canonicalId === 'wind_turbine')
          ? ' · Add a Power Battery for night backup'
          : '';
      liveStatusNote = `Colony Grid: ${p.generated}W / -${p.demand}W · Battery ${p.storedWh}/${p.maxWh} Wh${hint}`;
    } else if (canonicalId === 'school_desk' && Array.isArray(state.pawns)) {
      const kids = state.pawns.filter(
        (p) => p && p.faction === 'colony' && !p.dead && Boolean(p.isYouth)
      ).length;
      liveStatusNote =
        kids > 0
          ? `${kids} colony ${kids === 1 ? 'child' : 'children'} ready for Indoor Schoolhouse`
          : 'Enclose with walls & door to prepare an Indoor Schoolhouse';
    }
  }

  if (spec) {
    return {
      toolId: normalized,
      canonicalId,
      title: spec[5] ?? structDef?.name ?? canonicalId,
      category: W54_CAT_MAP[spec[0]],
      wattageBadge: spec[1],
      headline: spec[2],
      placementTip: spec[3],
      unlockNote,
      liveStatusNote,
      isPowerRelated,
      isLocked,
    };
  }

  const def = structDef!;
  const drawW = def.powerUse ?? def.powerDraw ?? 0;
  const genW = def.powerGen ?? 0;
  return {
    toolId: normalized,
    canonicalId,
    title: def.name,
    category:
      def.category === 'power'
        ? 'power'
        : def.category === 'defense'
          ? 'defense'
          : def.category === 'structure' || def.category === 'floor'
            ? 'structure'
            : 'general',
    wattageBadge:
      genW > 0 ? `+${genW.toLocaleString('en-US')}W Power` : drawW > 0 ? `-${drawW}W Power` : '0W Power',
    headline: def.description,
    placementTip: def.helpTip ?? (drawW > 0 || genW > 0 ? W54_GRID : def.description),
    unlockNote,
    liveStatusNote,
    isPowerRelated,
    isLocked,
  };
}

const WAVE59_FILTER_GUIDE_SPECS: Readonly<Record<Exclude<Wave54BuildFilterId, 'all'>, W54Spec>> = {
  power: ['p', '+420W–+5,000W Auto-Grid', `Solar (+1,700W array), Batteries (600 Wh), Power Switch load-shedding & Zero-Point (+5,000W ${W54_24}).`, `${W54_GRID} ${W54_BAT} indoors.`, 1, 'Power Grid Guide'],
  alien: ['a', 'Vault Tech · +5,000W', 'Build Xeno Lab (-300W) to decode Alien Salvage into Zero-Point Reactor (+5,000W), Xeno Forge & Phase Gate.', `${W54_GRID} Link Tool Cabinets within 5 tiles.`, 1, 'Alien & Sci-Fi Guide'],
  school_town: ['s', '0W Schoolhouse · +8%/day', "Build a School Desk inside a roofed room for an Indoor Children's Schoolhouse (+8%/day learning, 0W power), plus Tavern & Beds.", 'Enclose rooms with Walls & Door for warm schoolhouses, bedrooms, and dining halls.', undefined, 'School & Town Guide'],
  defense: ['d', `${W54_C55} · ${W54_C75}`, `Pair Sandbags (${W54_C55}), stone walls (${W54_C75}), Spike Traps in 1-tile chokepoints, and powered Turrets.`, 'Leave a separate safe door lane past traps; back -150W turrets with indoor Power Batteries.', undefined, 'Defense Guide'],
  essential: ['t', 'Day-1 Shelter & Grid', 'Start with a 3×3+ walled room, Door, Beds, Campfire, and School Desk — then add Sandbags, Solar Panels & Batteries.', 'Drag Walls 3×3+ for hollow rooms; tap any wall with Door to enclose a warm roofed shelter.', undefined, 'Essential Camp Guide'],
};

/**
 * Wave 59 Track 1: Pure zero-mutation filter-level placement guide for non-'all' Build Drawer chips.
 */
export function buildWave59FilterPlacementGuide(
  filterId: Wave54BuildFilterId,
  state?: GameState | null
): Wave54PlacementGuide | null {
  if (filterId === 'all') return null;
  const spec = WAVE59_FILTER_GUIDE_SPECS[filterId];
  if (!spec) return null;
  const isPowerRelated = spec[4] === 1;
  let liveStatusNote: string | null = null;
  if (state) {
    if (isPowerRelated && Array.isArray(state.tiles) && state.tiles.length > 0) {
      const p = getColonyPower(state);
      liveStatusNote = `Colony Grid: ${p.generated}W / -${p.demand}W · Battery ${p.storedWh}/${p.maxWh} Wh`;
    } else if (filterId === 'school_town' && Array.isArray(state.pawns)) {
      const kids = state.pawns.filter((p) => p && p.faction === 'colony' && !p.dead && Boolean(p.isYouth)).length;
      liveStatusNote =
        kids > 0
          ? `${kids} colony ${kids === 1 ? 'child' : 'children'} ready for Indoor Schoolhouse`
          : 'Enclose with walls & door to prepare an Indoor Schoolhouse';
    }
  }
  return {
    toolId: `filter:${filterId}`,
    canonicalId: filterId,
    title: spec[5] ?? filterId,
    category: W54_CAT_MAP[spec[0]],
    wattageBadge: spec[1],
    headline: spec[2],
    placementTip: spec[3],
    unlockNote: null,
    liveStatusNote,
    isPowerRelated,
    isLocked: false,
  };
}

/**
 * Wave 59 Track 1: Hide CombatOrders & DefenseCard while Build Drawer is open (and Orders in landscape).
 */
export function shouldHideTacticalHudForDrawer(
  dockTab: DockTab,
  isLandscape: boolean,
  compactLandscape: boolean
): boolean {
  return dockTab === 'build' || (dockTab === 'orders' && (isLandscape || compactLandscape));
}

/**
 * Wave 59 Track 1: Pure portrait minimap visibility rule — hides minimap whenever any proposal or bottom card is visible.
 */
export function shouldShowPortraitMinimap(opts: {
  showPlan: boolean;
  showCamp: boolean;
  plansOpen: boolean;
  settingEnabled: boolean;
  isLandscape: boolean;
  isWide: boolean;
  dockTab: DockTab;
  hasSelectedPawn: boolean;
  hasBottomOverlayCard: boolean;
}): boolean {
  return (
    !opts.showPlan &&
    !opts.plansOpen &&
    opts.settingEnabled &&
    !opts.isLandscape &&
    !opts.showCamp &&
    (opts.isWide || (opts.dockTab === 'select' && !opts.hasSelectedPawn && !opts.hasBottomOverlayCard))
  );
}

export function App() {
  const [started, setStarted] = useState(false);
  const [saveConflict,setSaveConflict] = useState(false);
  const conflicted = useRef<GameState | null>(null);
  const [uiTick, setUiTick] = useState(0);
  const [muted, setMuted] = useState(sound.muted);
  const [musicMuted, setMusicMuted] = useState(sound.musicMuted);
  const audioStalled = React.useSyncExternalStore(sound.subscribe, sound.needsTap, sound.needsTap);
  const [settings, setSettings] = useState<UiSettings>(loadUiSettings);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  // Active tools & dock state
  const [dockTab, setDockTab] = useState<DockTab>('select');
  const [buildCat, setBuildCat] = useState<BuildCategory>('structure');
  const [buildQuickFilter, setBuildQuickFilter] = useState<Wave54BuildFilterId>('all');
  const [buildFilterGuideActive, setBuildFilterGuideActive] = useState(false);
  const [zoneReview,setZoneReview] = useState<ZoneReview|null>(null);
  const [activeTool, setActiveTool] = useState<ActiveTool>({ category: 'select' });
  const [buildInfoDismissed, setBuildInfoDismissed] = useState(false);
  const [lockedPreview, setLockedPreview] = useState<StructureType | null>(null);
  const [selectedPawnIds, setSelectedPawnIds] = useState<string[]>([]);
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');

  // Modals & Popovers
  const [profileModal, setProfileModal] = useState<{ pawnId: string; tab?: ProfileTab } | null>(null);
  const [researchTradeTab, setResearchTradeTab] = useState<'research' | 'trade' | 'overview' | null>(null);
  const [worldTab, setWorldTab] = useState<'map' | 'factions' | 'politics' | 'legacy' | 'society' | 'stories' | null>(null);
  const prePlanCamera = useRef<Camera|null>(null);
  const [planTarget, setPlanTarget] = useState<PlanTarget>();
  const [plansOpen, setPlansOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string>();
  const [watch, setWatch] = useState(false);
  const [follow, setFollow] = useState<string|null>(null);
  const [liveDramaOpen, setLiveDramaOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [station, setStation] = useState<Station>('sewing_table');
  const [settingsOpen, setSettingsOpen] = useState<boolean|'ai'|'production'|'release'>(false);
  const openStation=(name:Station)=>{setStation(name);setSettingsOpen('production')};
  const [storyCardOpen, setStoryCardOpen] = useState(false);
  const [hearthsideOpen, setHearthsideOpen] = useState(false);
  const [storyletModalMode, setStoryletModalMode] = useState<'mortal' | 'storylet' | null>(null);
  const [dismissedStoryletId, setDismissedStoryletId] = useState<string | null>(null);
  const [dismissedMortalId, setDismissedMortalId] = useState<string | null>(null);
  const [raidConfirmOpen, setRaidConfirmOpen] = useState(false);
  const [resourcePopover, setResourcePopover] = useState<'meal' | 'medicine' | 'wood' | 'steel' | 'power' | 'all' | null>(null);
  const [missingResBanner, setMissingResBanner] = useState<MissingResourceInfo | null>(null);
  const [saveToast, setSaveToast] = useState<{ text: string; ok: boolean } | null>(null);
  const [welcomeBackMsg, setWelcomeBackMsg] = useState<string | null>(null);

  // 1-Tap Object History & Move Mode state
  const [inspectedStructureTile, setInspectedStructureTile] = useState<{ x: number; y: number } | null>(null);
  const [movingStructureFrom, setMovingStructureFrom] = useState<{ x: number; y: number } | null>(null);

  // First Light non-blocking Story Chip & Lamp Control state
  const [lampPanelOpen, setLampPanelOpen] = useState(false);
  const [lampCustomizeMode, setLampCustomizeMode] = useState(false);
  const [campNameDraft, setCampNameDraft] = useState('Lantern Rest');
  const [campColorDraft, setCampColorDraft] = useState('#E8AD55');
  const [selectedScoutId, setSelectedScoutId] = useState<string>('');
  const [storyChipCollapsed, setStoryChipCollapsed] = useState(false);

  // Core mutable simulation & camera refs
  // The simulation is mutable. Construct it once, never on each HUD refresh.
  const [stateRef] = useState(() => ({
    current: createInitialGameState('Emberfall', 'temperate', 'classic', 'crashlanded'),
  }));
  const cameraRef = useRef<Camera>({
    x: (stateRef.current.width * TILE_SIZE) / 2,
    y: (stateRef.current.height * TILE_SIZE) / 2,
    zoom: 1.0,
  });

  // Modal Auto-Pause Stack tracking (P1-03)
  const modalPausedSpeedRef = useRef<1 | 2 | 3 | 5 | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const [launchOpen,setLaunchOpen]=useState(false);
  const archivedEndRef = useRef<string | null>(null);

  const isLandscape = viewport.w > viewport.h && viewport.h < 540;
  const compactLandscape = viewport.w > viewport.h && viewport.h <= 500;
  const shortLandscape = viewport.w > viewport.h && viewport.h <= 460;
  const isWide = viewport.w >= 768 || isLandscape;
  const isNarrow = viewport.w < 420;
  const isExtraNarrow = viewport.w <= 360;
  const resTrackRef = useRef<HTMLDivElement>(null);
  const [resCanScrollRight, setResCanScrollRight] = useState(false);

  const syncResTrackOverflow = useCallback(() => {
    const el = resTrackRef.current;
    if (!el) {
      setResCanScrollRight(false);
      return;
    }
    const canRight = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
    setResCanScrollRight((prev) => (prev === canRight ? prev : canRight));
  }, []);

  const forceUiSync = useCallback(() => {
    setUiTick((t) => t + 1);
  }, []);

  const showToast = useCallback((text: string, ok = true) => {
    setSaveToast({ text, ok });
    window.setTimeout(() => {
      setSaveToast((curr) => (curr?.text === text ? null : curr));
    }, 2800);
  }, []);

  // Viewport resize listener
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track horizontal overflow on the resource strip so right-edge fade only shows when scrollable
  useEffect(() => {
    if (!started) return;
    syncResTrackOverflow();
  }, [started, viewport.w, viewport.h, watch, plansOpen, uiTick, syncResTrackOverflow]);
  useEffect(() => {
    if (!started || watch || plansOpen) return;
    const el = resTrackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncResTrackOverflow());
    ro.observe(el);
    return () => ro.disconnect();
  }, [started, watch, plansOpen, syncResTrackOverflow]);

  // Auto-dismiss Welcome Back banner after 10 seconds
  useEffect(() => {
    if (!welcomeBackMsg) return;
    const timer = window.setTimeout(() => {
      setWelcomeBackMsg(null);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [welcomeBackMsg]);

  // Expand story chip cleanly when First Light advances to a new beat
  const riverPhase = stateRef.current.firstLight?.riverWatch?.phase;
  const currentFirstLightStage = stateRef.current.firstLight?.stage;
  useEffect(() => {
    if (currentFirstLightStage) {
      setStoryChipCollapsed(false);
      setLampCustomizeMode(false);
    }
  }, [currentFirstLightStage, riverPhase]);

  // Sync accessibility prefs to DOM & GameState
  useEffect(() => {
    try {
      localStorage.setItem('rimfront_ui_settings_v2', JSON.stringify(settings));
    } catch {
      // ignore
    }
    document.documentElement.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    document.documentElement.dataset.blur = settings.lowPerf ? 'off' : 'on';
    stateRef.current.hudPrefs = {
      reducedMotion: settings.reducedMotion,
      noShake: settings.noShake,
      noHaptics: settings.noHaptics,
      lowPerf: settings.lowPerf,
    };
  }, [settings]);

  // Dismiss structure inspection when a pawn is selected
  useEffect(() => {
    if (selectedPawnIds.length > 0) {
      setInspectedStructureTile(null);
      setMovingStructureFrom(null);
    }
  }, [selectedPawnIds]);

  const delegatedSession = handsFreeActive(stateRef.current);
  const [dismissedProfile,setDismissedProfile]=useState<string>();
  useEffect(()=>{
    if(!profileModal)return;
    const p=stateRef.current.pawns.find(q=>q.id===profileModal.pawnId);
    if(p?.welcome)p.welcome.seen=true;
  },[profileModal]);
  const hasBlockingDecision = decisionBlocks(stateRef.current);
  const closePlans = useCallback(() => {
    const previous = prePlanCamera.current;
    prePlanCamera.current = null;
    if (previous) {
      cameraRef.current.targetX = previous.targetX ?? previous.x;
      cameraRef.current.targetY = previous.targetY ?? previous.y;
    }
    setPlansOpen(false);
    setPlanTarget(undefined);
  }, []);

  const activeStorylet =
    stateRef.current.storyletDirector18?.activeStorylet?.status === 'pending'
      ? stateRef.current.storyletDirector18.activeStorylet
      : null;
  const activeMortalChoice =
    stateRef.current.tacticalMedicine17?.mortalChoices?.find((m) => m.status === 'pending') ?? null;
  const autopilotRunning = delegatedSession || Boolean(stateRef.current.autopilot?.enabled);
  const baseMenuOpen = Boolean(launchOpen || zoneReview || plansOpen || profileModal || researchTradeTab || worldTab ||
    guideOpen || moreOpen || settingsOpen || storyCardOpen || hearthsideOpen);
  const activeRaidersAtCamp = stateRef.current.pawns.some(
    (p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing && isAtCamp(p)
  );
  const autoOpenMortal =
    !autopilotRunning &&
    Boolean(
      activeMortalChoice &&
        activeMortalChoice.id !== dismissedMortalId &&
        !baseMenuOpen &&
        !hasBlockingDecision &&
        !saveConflict &&
        !stateRef.current.gameOver &&
        !stateRef.current.victory
    );
  const autoOpenStorylet =
    !autopilotRunning &&
    !autoOpenMortal &&
    Boolean(
      activeStorylet &&
        activeStorylet.id !== dismissedStoryletId &&
        !baseMenuOpen &&
        !hasBlockingDecision &&
        !saveConflict &&
        !activeRaidersAtCamp &&
        !stateRef.current.gameOver &&
        !stateRef.current.victory
    );
  const storyletChoiceOpen = Boolean(
    (storyletModalMode && (activeMortalChoice || activeStorylet)) ||
      autoOpenMortal ||
      autoOpenStorylet
  );
  const menuOpen = baseMenuOpen || storyletChoiceOpen;
  const anyFullModalOpen = menuOpen || hasBlockingDecision || saveConflict;
  const offeredSignaler = useRef<string | undefined>(undefined);
  const supper = stateRef.current.campLife?.arc;
  const mealDecision = !delegatedSession && supper?.stage === 'decide' && !supper.hidden && dockTab==='select' &&
    !selectedPawnIds.length && !inspectedStructureTile && !resourcePopover && !movingStructureFrom &&
    !stateRef.current.pawns.some(p=>!p.dead && (p.faction==='colony' ? p.downed :
      (p.faction==='animal' || p.faction==='raider') && !p.fleeing && !p.downed));

  // A whole menu session (including tab switches) owns one same-document entry.
  // Browser Back dismisses the menu without leaving the running game. Never
  // navigate away on cleanup if another entry has already replaced ours.
  useEffect(() => {
    if (!started || !menuOpen) return;
    const marker = performance.now();
    try {
      window.history.pushState({ ...window.history.state, rimfrontMenu: marker }, '');
    } catch {
      return; // Some embedded browsers disallow history changes.
    }
    const backToColony = () => {
      setLaunchOpen(false);
      setZoneReview(null);
      if (prePlanCamera.current) closePlans();
      setWorldTab(null);
      setResearchTradeTab(null);
      setProfileModal(null);
      setStoryCardOpen(false);
      setHearthsideOpen(false);
      setStoryletModalMode(null);
      if (stateRef.current.storyletDirector18?.activeStorylet?.id) {
        setDismissedStoryletId(stateRef.current.storyletDirector18.activeStorylet.id);
      }
      const pm = stateRef.current.tacticalMedicine17?.mortalChoices?.find((m) => m.status === 'pending');
      if (pm) setDismissedMortalId(pm.id);
      setGuideOpen(false);
      setSettingsOpen(false);
      setMoreOpen(false);
      setRaidConfirmOpen(false);
    };
    window.addEventListener('popstate', backToColony);
    return () => {
      window.removeEventListener('popstate', backToColony);
      if (window.history.state?.rimfrontMenu === marker) window.history.back();
    };
  }, [started, menuOpen, closePlans]);

  // Modal Auto-Pause Stack (P1-03): auto-pause behind full modals & arrival/negotiation cards, then restore speed cleanly
  useEffect(() => {
    if (!started) return;
    const st = stateRef.current;
    if (anyFullModalOpen || mealDecision) {
      if (delegatedSession && !saveConflict && !hasBlockingDecision) return;
      if (st.speed !== 0 && modalPausedSpeedRef.current === null) {
        modalPausedSpeedRef.current = st.speed;
        st.lastActiveSpeed = st.speed;
        st.speed = 0;
        st.pauseReason = hasBlockingDecision ? 'event' : 'modal';
        st.pauseDetail = st.pendingRaidNegotiation
          ? 'Raid demand — decide now'
          : st.pendingEvent
            ? 'Arrival decision required'
            : mealDecision ? 'One meal left' : 'Paused while viewing menu';
        forceUiSync();
      }
    } else if (modalPausedSpeedRef.current !== null) {
      const resumeSpd = modalPausedSpeedRef.current;
      modalPausedSpeedRef.current = null;
      const hasBlockingEvent = Boolean(
        decisionBlocks(st) || st.gameOver || st.victory
      );
      const hasActiveHostiles = st.pawns.some(
        (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p) && !p.fleeing
      );
      if (
        st.speed === 0 &&
        (st.pauseReason === 'modal' || (st.pauseReason === 'event' && !hasActiveHostiles)) &&
        !hasBlockingEvent
      ) {
        st.speed = resumeSpd;
        st.pauseReason = null;
        st.pauseDetail = undefined;
        forceUiSync();
      }
    } else if (!anyFullModalOpen && st.speed === 0 && st.pauseReason === 'modal') {
      st.pauseReason = 'manual';
      st.pauseDetail = undefined;
      forceUiSync();
    }
  }, [anyFullModalOpen, hasBlockingDecision, mealDecision, started, forceUiSync, delegatedSession, saveConflict]);

  const blockStaleSave = useCallback((snapshot: GameState) => {
    if (stateRef.current !== snapshot || conflicted.current === snapshot) return;
    conflicted.current = snapshot;
    endHandsFree(snapshot);
    setSaveConflict(true);
    setMoreOpen(false);
    setRaidConfirmOpen(false);
    setStoryCardOpen(false);
    setStoryletModalMode(null);
    setWorldTab(null);
    setResearchTradeTab(null);
    setProfileModal(null);
    setGuideOpen(false);
    setSettingsOpen(false);
    setWatch(false);
    closePlans();
  },[stateRef,closePlans]);

  // All entry points, including manual and background saves, take the same
  // library lock and re-check the actual primary before rotating a backup.
  const performSave = useCallback(
    async (silent = false, archiveEnding = false) => {
      const st = stateRef.current;
      if (conflicted.current === st) return {ok:false};
      st.lastCameraX = cameraRef.current.x;
      st.lastCameraY = cameraRef.current.y;
      st.lastCameraZoom = cameraRef.current.zoom;
      st.lastPlayedRealTime = Date.now();
      const res = await saveProgress(st,archiveEnding);
      if (stateRef.current !== st) return {ok:false};
      if (res.conflict) blockStaleSave(st);
      else if (!res.ok) {
        showToast(res.error ?? 'Save failed! Free a colony slot.', false);
      } else if (!silent) {
        const kb = res.bytes ? ` (${(res.bytes / 1024).toFixed(0)} KB)` : '';
        showToast(`Saved ${st.colonyName}${kb}`, true);
      }
      return res;
    },
    [showToast,blockStaleSave,stateRef]
  );

  // Visibilitychange & pagehide auto-pause + autosave (P0-01 & P1-03)
  useEffect(() => {
    if (!started) return;
    const checkRevision = () => {
      const st=stateRef.current;
      if (conflicted.current === st) return;
      accessSaves(()=>currentSaveMatches(st)).then(current=>{
        if (live && !current) blockStaleSave(st);
        else if (live && current && !document.hidden && st===stateRef.current && st.pauseReason==='background') {
          returnToCamp(st);
          if(st.speed)sound.unlock();
          forceUiSync();
        }
      }).catch(()=>{if (live) showToast('Cannot verify this save. Check browser storage.',false);});
    };
    let live=true;
    const onStored = (event:StorageEvent) => {
      if (!event.key || event.key === COLONY_KEY_PREFIX+stateRef.current.colonyId) checkRevision();
    };
    const onVisChange = () => {
      const st = stateRef.current;
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        if (st.speed !== 0) {
          st.lastActiveSpeed = st.speed;
          st.speed = 0;
          st.pauseReason = 'background';
          st.pauseDetail = 'Paused while app was in background';
        }
        performSave(true);
      } else {
        checkRevision();
        const awaySec = hiddenAtRef.current ? Math.round((Date.now() - hiddenAtRef.current) / 1000) : 0;
        hiddenAtRef.current = null;
        if (awaySec >= 20) {
          setWelcomeBackMsg(buildWelcomeBackDelta(st));
        }
        forceUiSync();
      }
    };
    const onPageHide = () => {
      const st=stateRef.current;
      if (conflicted.current !== st && !checkpointOnExit(st)) performSave(true);
    };
    window.addEventListener('storage',onStored);
    window.addEventListener('pageshow',checkRevision);
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      live=false;
      window.removeEventListener('storage',onStored);
      window.removeEventListener('pageshow',checkRevision);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [started, performSave, forceUiSync,blockStaleSave,showToast,stateRef]);

  // Main Simulation Loop (0Hz React re-render while paused!)
  useEffect(() => {
    if (!started) {
      sound.setMusicMode('title');
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;
    let saveAccum = 0;
    let nextFireCheck = 0;

    const tick = (now: number) => {
      const qaOnly = import.meta.env.VITE_WATCH_QA === '1';
      const inputMs = qaOnly ? now - lastTime : 0;
      const rawDt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const st = stateRef.current;
      if (!document.hidden && st.speed !== 0 && !st.gameOver && !st.victory) {
        const revision = st.autonomy?.serial;
        const campRevision = st.campLife?.serial;
        const simBefore = qaOnly ? st.gameTime : 0;
        const start = qaOnly ? performance.now() : 0;
        stepSimulation(st, rawDt);
        councilTick(st);
        // Local measurement only. Keep the real input and admitted delta
        // separate, including on an artificially stalled renderer.
        if (qaOnly) {
          (window as Window & {rimfrontTick?: (row:Record<string,number>)=>void}).rimfrontTick?.({
            raf:now, inputMs, admittedMs:rawDt*1000,
            simulationMs:performance.now()-start, tickDelta:st.gameTime-simBefore,
          });
        }
        uiAccum += rawDt;
        saveAccum += rawDt;

        // Immediately auto-pause on the exact frame an arrival/negotiation decision appears
        const postStepSpeed = st.speed as 0 | 1 | 2 | 3 | 5;
        if (decisionBlocks(st) && postStepSpeed !== 0) {
          if (modalPausedSpeedRef.current === null) {
            modalPausedSpeedRef.current = postStepSpeed;
          }
          st.lastActiveSpeed = postStepSpeed;
          st.speed = 0;
          st.pauseReason = 'event';
          st.pauseDetail = st.pendingRaidNegotiation
            ? 'Raid demand — decide now'
            : 'Arrival decision required';
          uiAccum = 0;
          setUiTick((t) => t + 1);
        }

        // Update music mode dynamically
        const hasHostiles = st.pawns.some(
          (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
        );
        const hasCrisis = st.pawns.some(
          (p) => p.faction === 'colony' && !p.dead && (p.downed || p.mentalBreakUntil > st.gameTime)
        );
        sound.setMusicMode(hasHostiles ? 'combat' : hasCrisis || st.weather.type === 'solar_flare' ? 'tension' : 'peace');
        sound.setRaining(st.weather.type === 'rain');
        if (now >= nextFireCheck) {
          nextFireCheck = now + 1000;
          sound.setCampfire((st.hour >= 18 || st.hour < 6) && hasBuiltStructure(st, 'campfire'));
        }

        // Archive legacy once on Victory / Game Over
        if ((st.victory || st.gameOver) && archivedEndRef.current !== st.colonyId) {
          setLaunchOpen(false);
          setWorldTab(null);
          archivedEndRef.current = st.colonyId ?? 'ended';
          performSave(true,true);
          setUiTick((t) => t + 1);
        } else if (uiAccum >= 0.18 || postStepSpeed === 0) {
          uiAccum = 0;
          setUiTick((t) => t + 1);
        }

        if (!st.victory && !st.gameOver && (saveAccum >= 25 || revision !== st.autonomy?.serial || campRevision !== st.campLife?.serial)) {
          saveAccum = 0;
          performSave(true);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [started, performSave]);

  useEffect(()=>{
    if(!started)return;
    const current=stateRef.current;
    return ()=>stopCouncil(current);
  },[started]);

  // Keyboard shortcuts (desktop convenience: Space pause, 1/2/3/5 speed, Esc clear tool/modal)
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement || (e.code === 'Space' && e.target instanceof HTMLButtonElement)) return;
      const st = stateRef.current;
      if ((st.victory || st.gameOver) && e.key!=='Escape')return;
      if (zoneReview || ((anyFullModalOpen || mealDecision) && e.key !== 'Escape')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (st.speed === 0) {
          st.speed = st.lastActiveSpeed ?? 1;
          st.pauseReason = null;
          st.pauseDetail = undefined;
          setWelcomeBackMsg(null);
        } else {
          st.lastActiveSpeed = st.speed;
          st.speed = 0;
          st.pauseReason = 'manual';
          st.pauseDetail = 'Paused by commander';
        }
        forceUiSync();
      } else if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '5') {
        const s = Number(e.key) as 1 | 2 | 3 | 5;
        st.speed = s;
        st.lastActiveSpeed = s;
        st.pauseReason = null;
        st.pauseDetail = undefined;
        setWelcomeBackMsg(null);
        forceUiSync();
      } else if (e.key === 'Escape') {
        if (launchOpen) setLaunchOpen(false);
        else if (plansOpen) closePlans();
        else if (worldTab) setWorldTab(null);
        else if (profileModal) setProfileModal(null);
        else if (researchTradeTab) setResearchTradeTab(null);
        else if (guideOpen) setGuideOpen(false);
        else if (moreOpen) setMoreOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (storyCardOpen) setStoryCardOpen(false);
        else if (hearthsideOpen) setHearthsideOpen(false);
        else if (storyletChoiceOpen) {
          setStoryletModalMode(null);
          if (activeMortalChoice) setDismissedMortalId(activeMortalChoice.id);
          if (activeStorylet) setDismissedStoryletId(activeStorylet.id);
        } else if (liveDramaOpen) setLiveDramaOpen(false);
        else if (watch) setWatch(false);
        else if (resourcePopover) setResourcePopover(null);
        else if (movingStructureFrom) setMovingStructureFrom(null);
        else if (inspectedStructureTile) setInspectedStructureTile(null);
        else if (lampPanelOpen) {
          setLampPanelOpen(false);
          setLampCustomizeMode(false);
        } else {
          setActiveTool({ category: 'select' });
          setDockTab('select');
          setSelectedPawnIds([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    started, anyFullModalOpen, launchOpen, mealDecision, plansOpen, closePlans, watch, liveDramaOpen, zoneReview,
    profileModal,
    researchTradeTab,
    worldTab,
    guideOpen,
    moreOpen,
    settingsOpen,
    storyCardOpen,
    hearthsideOpen,
    storyletChoiceOpen,
    activeMortalChoice,
    activeStorylet,
    resourcePopover,
    movingStructureFrom,
    inspectedStructureTile,
    lampPanelOpen,
    forceUiSync,
  ]);

  // Title Dashboard handlers
  const handleContinueSlot = useCallback((loaded: GameState) => {
    sound.unlock();
    conflicted.current = null;
    setSaveConflict(false);
    loaded.hudPrefs = {
      reducedMotion: settings.reducedMotion,
      noShake: settings.noShake,
      noHaptics: settings.noHaptics,
      lowPerf: settings.lowPerf,
    };
    restoreAutopilot(loaded);
    stateRef.current = loaded;
    cameraRef.current = {
      x: loaded.lastCameraX ?? ((loaded.landing?.x ?? loaded.width/2)+.5)*TILE_SIZE,
      y: loaded.lastCameraY ?? ((loaded.landing?.y ?? loaded.height/2)+.5)*TILE_SIZE,
      zoom: loaded.lastCameraZoom ?? (window.innerWidth < 640 ? 0.85 : 1.0),
    };
    archivedEndRef.current = null;
    modalPausedSpeedRef.current = null;
    setWelcomeBackMsg(hasCampCard(loaded) || loaded.autonomy?.projects.some(p => p.status === 'building' || p.status === 'gathering')
      ? null : buildWelcomeBackDelta(loaded));
    setSelectedPawnIds([]);
    setInspectedStructureTile(null);
    setMovingStructureFrom(null);
    setStoryCardOpen(false);
    setActiveTool({ category: 'select' });
    setDockTab('select');
    setLampPanelOpen(false);
    setLampCustomizeMode(false);
    setStoryChipCollapsed(false);
    setCampNameDraft(loaded.firstLight?.campLabel || 'Lantern Rest');
    setCampColorDraft(loaded.firstLight?.campBannerColor || '#E8AD55');
    setSelectedScoutId('');
    setStarted(true);
    forceUiSync();
  }, [settings, showToast, forceUiSync]);

  const handleStartNewColony = useCallback(
    async (config: ColonyConfig) => {
      sound.unlock();
      // NEVER call clearSaveGame() here — Colony A stays preserved in its own slot (P0-01)!
      const echos = loadEchoColonies();
      const fresh = createInitialGameState(
        config.colonyName.trim() || 'Emberfall',
        config.biome,
        config.difficulty,
        config.scenario,
        config.crew,
        echos,
        config.firstLightPrototype ?? false,
        config.earlyStoryPrototypes ?? false,
        config.firstRoof,
        config.lastMeal,
        config.landingSeed
      );
      fresh.hudPrefs = {
        reducedMotion: settings.reducedMotion,
        noShake: settings.noShake,
        noHaptics: settings.noHaptics,
        lowPerf: settings.lowPerf,
      };
      const saved = await accessSaves(()=>saveNewColony(fresh));
      if (!saved.ok) return saved.error ?? 'Could not save. Check All colonies or free up browser storage.';
      stateRef.current = fresh;
      cameraRef.current = {
        x: ((fresh.landing?.x ?? fresh.width/2)+.5)*TILE_SIZE,
        y: ((fresh.landing?.y ?? fresh.height/2)+.5)*TILE_SIZE,
        zoom: window.innerHeight < 540 ? .64 : window.innerHeight < 610 ? .72 : window.innerWidth < 640 ? .85 : 1.0,
      };
      archivedEndRef.current = null;
      modalPausedSpeedRef.current = null;
      setWelcomeBackMsg(null);
      setSelectedPawnIds([]);
      setInspectedStructureTile(null);
      setMovingStructureFrom(null);
      setStoryCardOpen(false);
      setActiveTool({ category: 'select' });
      setDockTab('select');
      setLampPanelOpen(false);
      setLampCustomizeMode(false);
      setStoryChipCollapsed(false);
      setCampNameDraft(fresh.firstLight?.campLabel || 'Lantern Rest');
      setCampColorDraft(fresh.firstLight?.campBannerColor || '#E8AD55');
      setSelectedScoutId('');
      setStarted(true);
      forceUiSync();
    },
    [settings, forceUiSync]
  );

  const handleToggleMute = useCallback(() => {
    sound.unlock();
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
  }, [muted]);

  const handleToggleMusic = useCallback(() => {
    sound.unlock();
    const next = !musicMuted;
    setMusicMuted(next);
    sound.setMusicMuted(next);
  }, [musicMuted]);

  const jumpToTile = useCallback((tx: number, ty: number) => {
    cameraRef.current.targetX = (tx + 0.5) * TILE_SIZE;
    cameraRef.current.targetY = (ty + 0.5) * TILE_SIZE;
  }, []);

  const handleZoom = useCallback((factor: number) => {
    cameraRef.current.zoom = Math.max(0.45, Math.min(2.2, cameraRef.current.zoom * factor));
    forceUiSync();
  }, [forceUiSync]);

  const handleSetSpeed = useCallback(
    (spd: 0 | 1 | 2 | 3 | 5) => {
      sound.unlock();
      const st = stateRef.current;
      setWelcomeBackMsg(null);
      if (spd === 0) {
        if (st.speed !== 0) st.lastActiveSpeed = st.speed;
        st.speed = 0;
        st.pauseReason = 'manual';
        st.pauseDetail = 'Paused by commander';
      } else {
        st.speed = spd;
        st.lastActiveSpeed = spd;
        st.pauseReason = null;
        st.pauseDetail = undefined;
      }
      sound.play('click');
      forceUiSync();
    },
    [forceUiSync]
  );

  const handleSelectTool = useCallback((tool: ActiveTool, tab?: DockTab) => {
    sound.unlock();
    // Looking up a locked item must also disarm the previous placement tool.
    const tech = tool.category === 'build' && STRUCTURES[tool.structure].requiresTech;
    const preview = tool.category === 'build' && tech && !stateRef.current.research.unlocked[tech]
      ? tool.structure : null;
    setLockedPreview(preview);
    setBuildFilterGuideActive(false);
    setActiveTool(preview ? { category: 'select' } : tool);
    if (tab) setDockTab(tab);
    if (tool.category === 'build') {
      setBuildInfoDismissed(false);
    }
    setResourcePopover(null);
    setMovingStructureFrom(null);
    if (tool.category !== 'select') {
      setSelectedPawnIds([]);
      setInspectedStructureTile(null);
    }
    sound.play('click');
  }, []);

  function finishZoneEdit(message:string,tool?:ZoneTool) {
    setZoneReview(null);
    handleSelectTool(tool??{category:'select'},'orders');
    if (!tool) void performSave(true);
    forceUiSync();
    showToast(message,true);
  }

  const migrating = useRef(false);
  const handleMigrateEcho = useCallback(
    async (newState: GameState) => {
      const old = stateRef.current;
      if (migrating.current || old===newState || old.gameOver) return;
      migrating.current = true;
      try {
        const migrated = await accessSaves(()=>{
          if (!currentSaveMatches(old)) {blockStaleSave(old); return false;}
          const saved=saveNewColony(newState);
          if (!saved.ok) {showToast(saved.error || 'Could not save the new colony.',false); return false;}
          const latestEcho = newState.echoColonies?.[newState.echoColonies.length - 1];
          if (latestEcho) saveEchoColony(latestEcho);
          if (!old.victory) archiveColonyLegacy(old,'active');
          return true;
        });
        if (!migrated) return;
      } catch {
        showToast('Could not migrate. Check browser storage.',false);
        return;
      } finally { migrating.current = false; }
      stateRef.current = newState;
      setWelcomeBackMsg(null);
      archivedEndRef.current=null;
      modalPausedSpeedRef.current=null;
      cameraRef.current = {
        x: ((newState.landing?.x ?? newState.width/2)+.5)*TILE_SIZE,
        y: ((newState.landing?.y ?? newState.height/2)+.5)*TILE_SIZE,
        zoom: window.innerWidth < 640 ? .85 : 1.0,
      };
      setWorldTab(null);
      setSelectedPawnIds([]);
      setInspectedStructureTile(null);
      setMovingStructureFrom(null);
      setStoryCardOpen(false);
      setActiveTool({ category: 'select' });
      setDockTab('select');
      forceUiSync();
    },
    [blockStaleSave,showToast,forceUiSync,stateRef]
  );

  const handleEnterExoplanetWorld = useCallback(
    async (manifest: NewWorldSeedManifest) => {
      const old = stateRef.current;
      if (migrating.current || old.gameOver) return;
      migrating.current = true;
      try {
        const result = await executeAppExoplanetTouchdown({
          currentState: old,
          manifest,
          saveOrigin: async (origin) => {
            if (conflicted.current === origin) {
              return {
                ok: false,
                conflict: true,
                error: 'This colony save is out of sync with another tab.',
              };
            }
            const res = await performSave(true);
            if (!res.ok) {
              return {
                ok: false,
                conflict: 'conflict' in res ? Boolean(res.conflict) : false,
                error:
                  'error' in res && typeof res.error === 'string'
                    ? res.error
                    : 'Could not save the homeworld colony before exoplanet touchdown.',
              };
            }
            if (!origin.victory) {
              await accessSaves(() => {
                archiveColonyLegacy(origin, 'active');
              });
            }
            return { ok: true, colonyId: origin.colonyId };
          },
          onApplyNewState: (newWorld, { toastMessage }) => {
            newWorld.hudPrefs = {
              reducedMotion: settings.reducedMotion,
              noShake: settings.noShake,
              noHaptics: settings.noHaptics,
              lowPerf: settings.lowPerf,
            };
            stateRef.current = newWorld;
            conflicted.current = null;
            setSaveConflict(false);
            setWelcomeBackMsg(null);
            archivedEndRef.current = null;
            modalPausedSpeedRef.current = null;
            cameraRef.current = {
              x: ((newWorld.landing?.x ?? newWorld.width / 2) + 0.5) * TILE_SIZE,
              y: ((newWorld.landing?.y ?? newWorld.height / 2) + 0.5) * TILE_SIZE,
              zoom: window.innerWidth < 640 ? 0.85 : 1.0,
            };
            setWorldTab(null);
            setSelectedPawnIds([]);
            setInspectedStructureTile(null);
            setMovingStructureFrom(null);
            setStoryCardOpen(false);
            setActiveTool({ category: 'select' });
            setDockTab('select');
            showToast(toastMessage, true);
            forceUiSync();
          },
        });
        if (!result.ok && result.error) {
          showToast(result.error, false);
        }
      } catch {
        showToast('Could not complete exoplanet touchdown. Check browser storage.', false);
      } finally {
        migrating.current = false;
      }
    },
    [performSave, settings, showToast, forceUiSync, stateRef]
  );

  // Derived HUD snapshot (only evaluated when started)
  const state = stateRef.current;

  const buildQuickFilterGroups = useMemo(() => getWave54BuildDrawerFilterGroups(), []);

  const filteredBuildStructures = useMemo(() => {
    if (buildQuickFilter !== 'all') {
      const activeGroup = buildQuickFilterGroups.find((g) => g.id === buildQuickFilter);
      if (activeGroup) {
        return activeGroup.structures.filter((st) => Boolean(STRUCTURES[st]));
      }
    }
    return BUILD_MENU_ORDER.filter((st) => {
      const def = STRUCTURES[st];
      if (buildCat === 'structure') return def.category === 'structure' || def.category === 'floor';
      if (buildCat === 'furniture') return def.category === 'furniture';
      if (buildCat === 'defense') return def.category === 'defense';
      if (buildCat === 'production') return def.category === 'production';
      if (buildCat === 'power') return def.category === 'power' || def.category === 'special';
      return false;
    });
  }, [buildCat, buildQuickFilter, buildQuickFilterGroups]);

  useEffect(() => {
    if (!started || mealDecision || selectedPawnIds.length || state.gameOver || state.victory ||
        (!delegatedSession && (state.pendingEvent || state.pendingRaidNegotiation || state.pauseReason === 'raid' ||
        state.pawns.some(p => !p.dead && !p.awayOnExpeditionId &&
          ((p.faction === 'colony' && (p.downed || criticalBloodLoss(p))) ||
            (p.faction === 'raider' && !p.fleeing && !p.downed)))))) setWatch(false);
  });
  useEffect(() => {
    if (import.meta.env.DEV || import.meta.env.VITE_WATCH_QA === '1') {
      Object.assign(window, { rimfrontQA: () => stateRef.current, rimfrontFrame: () => ({...cameraRef.current, tile:TILE_SIZE}) });
      return () => { Reflect.deleteProperty(window,'rimfrontQA'); Reflect.deleteProperty(window,'rimfrontFrame'); };
    }
  }, [stateRef]);

  if (!started) {
    return (
      <Suspense fallback={<div className="w-screen h-[100dvh] bg-[#11191C]" />}>
        <TitleDashboard
          onContinueSlot={handleContinueSlot}
          onStartNewColony={handleStartNewColony}
          muted={muted}
          musicMuted={musicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
        />
      </Suspense>
    );
  }

  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const hostiles = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
  );
  const downedColonists = colonists.filter((p) => !p.awayOnExpeditionId && p.downed);
  const critical = colonists.filter(criticalBloodLoss)
    .sort((a, b) => a.hp / a.bleeding - b.hp / b.bleeding).at(0);
  const anyDrafted = colonists.some((p) => p.drafted && !p.awayOnExpeditionId);
  const isTacticalMode = hostiles.length > 0 || anyDrafted;
  const canMobilize = colonists.some(p => !p.downed && isAtCamp(p));

  const displayedColonists = colonists.filter((p) => {
    if (rosterFilter === 'injured') return p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.85;
    if (rosterFilter === 'drafted') return p.drafted && !p.awayOnExpeditionId;
    if (rosterFilter === 'pinned') return Boolean(p.pinned);
    return true;
  });

  const selectedPawn =
    selectedPawnIds.length > 0
      ? state.pawns.find((p) => p.id === selectedPawnIds[0] && !p.dead) ?? null
      : null;
  const isInspectorOpenInLandscape = Boolean(
    isLandscape && selectedPawn && dockTab === 'select' && !anyFullModalOpen
  );

  const power = getColonyPower(state);
  const ambientTemp = getAmbientTemperature(state);
  const milestone = activeMilestone(state);
  const shelter = getShelterStatus(state);
  const { exposedBeds, blueprintBeds, exposedBedCoords } = shelter;
  const foodStats = getColonyFoodAnalytics(state);
  const activeAlerts = computeActiveAlerts(state);
  const criticalTriage = getCriticalTriageStatus(state);
  const visibleAlerts = criticalTriage
    ? activeAlerts.filter(
        (al) => al.severity === 'danger' && al.id !== `live_downed_${criticalTriage.patientId}`
      )
    : activeAlerts;
  const pendingReciprocityOffer = delegatedSession ? null :
    pendingFavor(state) ?? null;
  const activePostRaidProposal =
    !delegatedSession && state.postRaidProposal && !state.postRaidProposal.resolvedChoice
      ? state.postRaidProposal
      : null;
  const bedJacketPrompt =
    state.storyPrototypes?.bedJacket?.stage === 'victim_waiting'
      ? state.storyPrototypes.bedJacket
      : null;
  const offBeatSignalPrompt =
    state.storyPrototypes?.offBeatSignal?.stage === 'heard'
      ? state.storyPrototypes.offBeatSignal
      : null;
  const canShowStoryPrototypeCard = !delegatedSession &&
    !hasUrgentColonyCrisis(state) &&
    riverPhase !== 'answered' && // Keep the other signal queued until the invitation is answered.
    !state.pendingEvent &&
    !state.pendingRaidNegotiation &&
    !activePostRaidProposal &&
    !anyFullModalOpen &&
    !state.gameOver &&
    !state.victory &&
    !criticalTriage;
  const activeStoryPrototypeCard: 'bed_jacket' | 'off_beat_signal' | null =
    !canShowStoryPrototypeCard
      ? null
      : bedJacketPrompt
        ? 'bed_jacket'
        : offBeatSignalPrompt
          ? 'off_beat_signal'
          : null;
  const inspectedTile = inspectedStructureTile
    ? state.tiles[inspectedStructureTile.y]?.[inspectedStructureTile.x] ?? null
    : null;
  const inspectedStructure = inspectedTile?.structure ?? null;
  const isTileContextTarget = Boolean(
    inspectedTile &&
      ((inspectedTile.structure &&
        (TILE_CONTEXT_STRUCTURES.has(inspectedTile.structure.type) ||
          inspectedTile.structure.brokenDown === true)) ||
        (!inspectedTile.structure && inspectedTile.zone === 'stockpile'))
  );
  const movingTile = movingStructureFrom
    ? state.tiles[movingStructureFrom.y]?.[movingStructureFrom.x] ?? null
    : null;
  const movingStructureName = movingTile?.structure
    ? STRUCTURES[movingTile.structure.type]?.name ?? movingTile.structure.type
    : 'Structure';
  const readyExpedition = (state.activeExpeditions ?? []).find((e) => e.status === 'dilemma') ?? null;
  const hasReactor = hasBuiltStructure(state, 'ship_reactor');
  const launch=hasReactor && (launchOpen || state.victory || state.shipLaunch.active && state.shipLaunch.progress>=100) ?
    launchStatus(state):null;
  const undoCount = state.undoStack?.length ?? 0;
  const isPlacementOrOrderTool =
    activeTool.category === 'build' ||
    activeTool.category === 'prefab' ||
    activeTool.category === 'orders' ||
    activeTool.category === 'zones';
  const compactLandscapeBuildOpen =
    compactLandscape && (dockTab === 'build' || dockTab === 'orders' || isPlacementOrOrderTool);

  const fl = state.firstLight;
  const flActive = Boolean(
    fl?.enabled &&
      fl.stage !== 'skipped' &&
      !anyFullModalOpen &&
      !state.gameOver &&
      !state.victory
  );

  type FirstLightChipMode =
    | null
    | 'rex_wrench'
    | 'lamp_place'
    | 'camp_touch'
    | 'signal_reply'
    | 'lamp_controls'
    | 'stranger_choice'
    | 'aftermath_lead'
    | 'river_reply';

  let firstLightChipMode: FirstLightChipMode = null;
  if (!delegatedSession && flActive && fl && !criticalTriage && !critical && !hostiles.length && !downedColonists.length) {
    if (fl.stage === 'rex_wrench' && fl.rexHasWrench) {
      firstLightChipMode = 'rex_wrench';
    } else if (activeTool.category === 'lamp') {
      firstLightChipMode = 'lamp_place';
    } else if (fl.stage === 'lamp_setup' && !fl.lampPlaced) {
      firstLightChipMode = 'lamp_place';
    } else if (fl.stage === 'lamp_setup' && fl.lampPlaced && (!fl.campCustomized || lampPanelOpen)) {
      firstLightChipMode = 'camp_touch';
    } else if (lampPanelOpen && fl.lampPlaced) {
      firstLightChipMode = lampCustomizeMode ? 'camp_touch' : 'lamp_controls';
    } else if (fl.stage === 'signal_reply') {
      firstLightChipMode = 'signal_reply';
    } else if (fl.stage === 'stranger_choice' && !fl.choiceMade) {
      firstLightChipMode = 'stranger_choice';
    } else if (fl.stage === 'aftermath_open' && !fl.riverLeadAction) {
      firstLightChipMode = 'aftermath_lead';
    } else if (fl.stage === 'aftermath_open' && riverPhase === 'answered') {
      firstLightChipMode = 'river_reply';
    }
  }

  if (activeStoryPrototypeCard || activePostRaidProposal) firstLightChipMode = null;
  const watcher = firstLightChipMode === 'aftermath_lead' ? riverWitness(state, true) : undefined;
  const endRiver = (ending: 'welcomed' | 'trail') => {
    sound.unlock();
    if (!settleRiverLight(state, ending)) {
      showToast('Check food, available crew and an open path from the river.', false);
      return;
    }
    const medic = state.pawns.find(p => p.id === fl?.riverWatch?.friendId);
    if (medic) jumpToTile(Math.floor(medic.x), Math.floor(medic.y));
    showToast(fl?.riverLeadSummary || 'The river is quiet.');
    forceUiSync();
  };
  const eligibleScouts = colonists.filter((p) => availableForAssignment(state,p));
  const effectiveScout =
    eligibleScouts.find((p) => p.id === selectedScoutId) ?? eligibleScouts[0] ?? null;
  const scoutImpact =
    firstLightChipMode === 'stranger_choice' && effectiveScout
      ? getScoutChoreImpact(state, effectiveScout.id)
      : null;

  const WeatherIcon =
    state.weather.type === 'rain'
      ? CloudRain
      : state.weather.type === 'cold_snap' || state.season === 'winter'
        ? Snowflake
        : state.weather.type === 'heatwave' || state.weather.type === 'solar_flare'
          ? Flame
          : state.hour >= 6 && state.hour <= 19
            ? Sun
            : Moon;

  const openPlans = (target?: PlanTarget) => {
    setPlanTarget(target);
    prePlanCamera.current ??= { ...cameraRef.current };
    setResourcePopover(null);
    setPlansOpen(true);
  };
  const persistPlan = () => { performSave(true); forceUiSync(); };
  const runPilot = (keepSettings=false) => {
    if (state.gameOver || state.victory || saveConflict || document.hidden) return;
    sound.unlock();
    if(!activateAutopilot(state, { invite: state.autopilot?.invite ?? true })) {showToast('Autopilot unavailable for this colony.',false);return;}
    setDismissedProfile(state.pendingEvent?.id);
    setWelcomeBackMsg(null);
    modalPausedSpeedRef.current=null;
    setRaidConfirmOpen(false);
    setProfileModal(null);
    setResearchTradeTab(null);
    setWorldTab(null);
    setGuideOpen(false);
    if(!keepSettings)setSettingsOpen(false);
    setMoreOpen(false);
    setStoryCardOpen(false);
    setHearthsideOpen(false);
    if(plansOpen)closePlans();
    persistPlan();
  };
  const takeColony = () => {
    stopCouncil(state);
    stopAutopilot(state);
    handleSetSpeed(0);
    persistPlan();
  };
  const enterWatch = (id: string) => {
    setSelectedPawnIds([]);
    setInspectedStructureTile(null);
    setMovingStructureFrom(null);
    handleSelectTool({ category:'select' }, 'select');
    setFollow(id);
    setWatch(true);
  };
  const inspectorActions = {
    onFollow: enterWatch, onPlans: openPlans,
    onTakeOver: (id:string,version:number) => {
      showToast(planAction(state,id,version,'takeover'));
      persistPlan();
    },
  };
  const planProps = {
    state, onOpen:openPlans, onClose:closePlans, onChange:persistPlan,
    target:planTarget, onPreview:setPreviewId,
    onFollow:(id:string) => { closePlans(); enterWatch(id); },
    onLocate:(x:number,y:number) => { closePlans(); setWatch(false); jumpToTile(x,y); },
    onBuildFire:() => {
      closePlans();
      setWatch(false);
      handleSelectTool({category:'build', structure:'campfire'}, 'build');
    },
    onFocus:(x:number,y:number) => {
      const side = window.innerWidth >= 720 || (window.innerWidth > window.innerHeight && window.innerHeight < 465);
      const scale = TILE_SIZE * cameraRef.current.zoom;
      jumpToTile(x + (side ? Math.min(380,window.innerWidth*.42)/(2*scale) : 0),
        y + (side ? 0 : window.innerHeight*.275/scale));
    },
  };
  const freeHUD = !anyFullModalOpen && !selectedPawn && !inspectedStructure && !isTileContextTarget && !resourcePopover &&
    !movingStructureFrom && !criticalTriage && !critical && !isTacticalMode && !state.victory && !state.gameOver &&
    dockTab === 'select' && activeTool.category === 'select';
  const showCamp = !delegatedSession && freeHUD && !activeStoryPrototypeCard && !pendingReciprocityOffer && !activePostRaidProposal &&
    !firstLightChipMode && !watch && state.owedLifeArc?.stage!=='quest_offered' && hasCampCard(state);
  const showPlan = !showCamp && freeHUD && !activeStoryPrototypeCard && !pendingReciprocityOffer &&
    !activePostRaidProposal && (!firstLightChipMode || storyChipCollapsed) &&
    state.owedLifeArc?.stage !== 'quest_offered' && shouldShowPlanCard(state, delegatedSession);
  const pauseLabel =
    state.pauseReason === 'raid'
      ? `PAUSED · ${state.pauseDetail ?? 'Threat Detected'}`
      : state.pauseReason === 'event'
        ? `PAUSED · ${state.pauseDetail ?? 'Decision Required'}`
        : state.pauseReason === 'modal'
          ? mealDecision ? 'PAUSED · One meal left' : 'PAUSED · Menu Open'
          : state.pauseReason === 'background'
            ? 'PAUSED · Returned from Background'
            : 'PAUSED';

  const inlineTools = !isLandscape && viewport.h < 755 && freeHUD;
  const compactMap = ((showPlan || showCamp) && isLandscape) || inlineTools;
  const hideTacticalForDrawer = shouldHideTacticalHudForDrawer(dockTab, isLandscape, compactLandscape);
  const hasPortraitBottomOverlayCard = Boolean(
    showCamp ||
      activePostRaidProposal ||
      pendingReciprocityOffer ||
      activeStoryPrototypeCard ||
      (firstLightChipMode && !storyChipCollapsed) ||
      isTacticalMode ||
      criticalTriage ||
      critical ||
      inspectedStructure ||
      isTileContextTarget ||
      movingStructureFrom
  );
  const showMinimap = !showPlan && !plansOpen && settings.showMinimap && !isLandscape && !showCamp && (isWide || (dockTab === 'select' && !selectedPawn && !hasPortraitBottomOverlayCard));
  const planTools = freeHUD && (
    <div className="pointer-events-auto flex gap-1.5 text-[12px] font-bold">
          <button type="button" data-plan-source="plans" onClick={() => openPlans()}
            className="rim-panel rounded-xl min-h-[46px] min-w-[54px] px-1.5 whitespace-nowrap flex flex-col justify-center items-center gap-0.5">
            <ClipboardList size={17} className="text-[#E8AD55]" />Plans
          </button>
          <button type="button" onClick={() => enterWatch('director')}
            className="rim-panel rounded-xl min-h-[46px] min-w-[54px] px-1.5 whitespace-nowrap flex flex-col justify-center items-center gap-0.5">
            <Eye size={17} className="text-[#E8AD55]" />{delegatedSession ? 'Hands-free' : 'Watch'}
          </button>
    </div>
  );
  const mapTools = <>
        <button
          type="button"
          onClick={() => handleZoom(1.22)}
          aria-label="Zoom in"
          className="min-h-[44px] min-w-[44px] rim-panel rounded-xl flex items-center justify-center text-[#F1EDE2] hover:border-[#E8AD55] shadow-lg"
        >
          <ZoomIn className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(0.82)}
          aria-label="Zoom out"
          className="min-h-[44px] min-w-[44px] rim-panel rounded-xl flex items-center justify-center text-[#F1EDE2] hover:border-[#E8AD55] shadow-lg"
        >
          <ZoomOut className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            const c = colonists.find(p => !p.awayOnExpeditionId);
            if (c) jumpToTile(c.x, c.y);
          }}
          aria-label="Center on colony"
          className="min-h-[44px] min-w-[44px] rim-panel rounded-xl flex items-center justify-center text-[#E8AD55] hover:border-[#E8AD55] shadow-lg"
          title="Center on Colony"
        >
          <MapPin className="w-5 h-5" />
        </button>
  </>;

  return (
    <div
      data-minimap-visible={showMinimap ? 'true' : 'false'}
      className="relative w-screen h-[100dvh] overflow-hidden bg-[#11191C] text-[#F1EDE2] select-none"
    >
      {audioStalled && !muted && !settingsOpen && (
        <button type="button" aria-live="polite"
          onClick={() => { if (sound.needsTap()) sound.repairAudio(); }}
          className="fixed z-30 top-[30%] left-1/2 -translate-x-1/2 min-h-[44px] whitespace-nowrap rim-btn-brass rounded-xl px-4 text-sm font-bold shadow-lg">
          Tap to restore sound
        </button>
      )}
      {saveConflict && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <SaveConflict id={state.colonyId!} name={state.colonyName} snapshot={state}
            onOpen={handleContinueSlot}
            onExit={()=>{conflicted.current=null; setSaveConflict(false);setStarted(false);}}/>
        </Suspense>
      )}
      {zoneReview && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <ZoneSheet state={state} review={zoneReview} change={setZoneReview}
            complete={finishZoneEdit} inspect={point=>{
              setZoneReview(null);
              handleSelectTool({category:'select'},'select');
              setInspectedStructureTile(point);
            }}/>
        </Suspense>
      )}
      {/* FULL-BLEED GAME WORLD CANVAS */}
      <Suspense fallback={null}>
      <GameCanvas
        inputBlocked={anyFullModalOpen}
        watching={watch} follow={follow} onFollow={setFollow}
        previewPlan={showPlan || plansOpen} previewId={previewId}
        stateRef={stateRef}
        cameraRef={cameraRef}
        selectedPawnIds={selectedPawnIds}
        setSelectedPawnIds={setSelectedPawnIds}
        activeTool={activeTool}
        showOverlay={settings.showOverlay}
        showMinimap={showMinimap}
        active={started}
        onStateMutated={forceUiSync}
        zoneReview={zoneReview}
        onZoneReview={review=>{setInspectedStructureTile(null);setZoneReview(review);}}
        onZoneNotice={text=>showToast(text,false)}
        onTileTap={(tx, ty) => {
          const tile = stateRef.current.tiles[ty]?.[tx];
          if (tile?.structure || tile?.zone === 'stockpile') {
            sound.unlock();
            sound.play('click');
            setInspectedStructureTile({ x: tx, y: ty });
          } else {
            setInspectedStructureTile(null);
          }
        }}
        onStructureTap={(tx, ty) => {
          sound.unlock();
          sound.play('click');
          setInspectedStructureTile({ x: tx, y: ty });
        }}
        movingStructureFrom={movingStructureFrom}
        onMoveStructureComplete={(toX, toY, moved) => {
          if (moved) {
            setMovingStructureFrom(null);
            setInspectedStructureTile({ x: toX, y: toY });
            showToast('Relocated structure with its history intact.', true);
          } else {
            showToast('Tap an open floor tile to relocate this structure.', false);
          }
          forceUiSync();
        }}
        onVisitorTap={(vid) => {
          if (openVisitorProfile(stateRef.current, vid)) endHandsFree(stateRef.current);
          forceUiSync();
        }}
        onLampTap={() => {
          const curFl = stateRef.current.firstLight;
          setCampNameDraft(curFl?.campLabel || 'Lantern Rest');
          setCampColorDraft(curFl?.campBannerColor || FIRST_LIGHT_BANNER_COLORS[0].hex);
          setStoryChipCollapsed(false);
          if (activeTool.category === 'lamp') {
            setActiveTool({ category: 'select' });
            setDockTab('select');
            setLampCustomizeMode(!curFl?.campCustomized);
            setLampPanelOpen(true);
          } else {
            setLampCustomizeMode(false);
            setLampPanelOpen((v) => !v);
          }
          forceUiSync();
        }}
        onMissingResource={(info) => {
          if (activeTool.category === 'prefab' && info.type !== 'wood') {
            const pf = ROOM_PREFABS.find((p) => p.id === activeTool.prefab);
            const label = RESOURCE_META[info.type]?.label ?? info.type;
            showToast(
              `Need ${info.required} ${label} (have ${info.available}) for ${pf?.shortName ?? 'Room Prefab'}.`,
              false
            );
            return;
          }
          setMissingResBanner(info);
          window.setTimeout(() => {
            setMissingResBanner((curr) => (curr?.type === info.type ? null : curr));
          }, 5500);
        }}
      />
      </Suspense>

      {plansOpen && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <PlanSheet {...planProps} />
        </Suspense>
      )}
      {watch && !plansOpen && (
        <Suspense fallback={null}>
          <WatchBar onStories={()=>setWorldTab('stories')}
            onOpenStorylet={() => setStoryletModalMode('storylet')}
            onOpenMortalChoice={() => setStoryletModalMode('mortal')}
            onOpenLiveDrama={() => setLiveDramaOpen((v) => !v)}
            state={state} follow={follow} onFollow={setFollow}
            onSpeed={handleSetSpeed} onExit={() => setWatch(false)} onPlans={openPlans}
            onBeginHandsFree={(keepAwake,tribute) => {
              if ((handsFreeActive(state) || startHandsFree(state,{tribute})) && state.living) {
                state.living.keepAwake = keepAwake;
                persistPlan();
              }
            }}
            onTakeOver={(scope,id) => {
              if (scope === 'task') {
                const task = state.autonomy?.projects.find(p => p.id === id);
                if (task) planAction(state,task.id,task.version,'takeover');
              } else {
                endHandsFree(state);
              }
              setWatch(false);
              persistPlan();
            }} />
        </Suspense>
      )}
      {watch && !plansOpen && liveDramaOpen && !anyFullModalOpen && !state.gameOver && !state.victory && (
        <Suspense fallback={null}>
          <LiveDramaRibbon
            state={state}
            drawerOpen={liveDramaOpen}
            onDrawerOpenChange={setLiveDramaOpen}
            showPill={false}
            compact={isExtraNarrow}
            isLandscape={isLandscape}
            onFocusEntry={(entry) => {
              if (entry.followTarget) setFollow(entry.followTarget);
              else if (entry.focusX !== undefined && entry.focusY !== undefined) {
                jumpToTile(Math.floor(entry.focusX), Math.floor(entry.focusY));
              }
            }}
            onOpenCouncil={() => {
              setLiveDramaOpen(false);
              setWatch(false);
              setSettingsOpen('ai');
            }}
            onOpenSociety={() => {
              setLiveDramaOpen(false);
              setWatch(false);
              setWorldTab('society');
            }}
          />
        </Suspense>
      )}
      {!watch && !plansOpen && <>
      {/* TOP HUD STACK: Status Bar + Priority-5 Resource Strip + Living Portrait Bar */}
      <div
        className={`rf-play-hud ${freeHUD && !inlineTools && !isLandscape ? 'rf-hud-rails' : ''} pointer-events-none absolute top-0 inset-x-0 ${compactMap ? "rf-compact-map" : ""} ${
          resourcePopover ? 'z-30' : 'z-20'
        } flex flex-col px-2 safe-top safe-x ${
          shortLandscape ? 'gap-1 pt-1' : 'gap-1.5 pt-2'
        }`}
      >
        {/* ROW 1: UNIFIED TOP STATUS BAR */}
        <div
          className={`pointer-events-auto flex items-center justify-between rim-panel rounded-xl shadow-lg ${
            shortLandscape ? 'py-0.5' : 'py-1.5'
          } ${isExtraNarrow ? 'gap-0.5 px-1' : isNarrow ? 'gap-0.5 px-1' : 'gap-2 px-2.5'}`}
        >
          {/* Colony + Day/Clock + Weather */}
          <div className={`flex items-center flex-1 min-w-0 ${isExtraNarrow ? 'gap-0.5' : isNarrow ? 'gap-0.5' : 'gap-2'}`}>
            <button
              type="button"
              onClick={() => setResearchTradeTab('overview')}
              className={`flex items-center min-h-[44px] rounded-lg hover:bg-[#26363B] active:scale-[0.98] transition text-left min-w-0 ${
                isExtraNarrow ? 'gap-1 px-0.5 flex-1' : isNarrow ? 'gap-1 px-1 flex-1 max-w-[168px]' : 'gap-1.5 px-2'
              }`}
              title="Open Colony Overview"
            >
              <Home className={`${isExtraNarrow ? 'w-3 h-3' : isNarrow ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-[#E8AD55] shrink-0`} />
              <div className="min-w-0 flex-1 leading-tight">
                <div
                  className={`rim-display rf-colony-name font-bold truncate whitespace-nowrap text-[#F1EDE2] ${
                    isExtraNarrow ? 'text-[12px] tracking-normal' : isNarrow ? 'text-[13px] tracking-normal' : 'text-sm tracking-wide'
                  }`}
                >
                  {state.colonyName}
                </div>
                <div
                  className={`rf-nums text-[#AEC0C1] flex items-center whitespace-nowrap ${
                    isExtraNarrow ? 'text-[10px] gap-0.5' : isNarrow ? 'text-[10px] gap-1' : 'text-[11px] gap-1.5'
                  }`}
                >
                  <span>{isExtraNarrow ? 'D' : 'Day '}{state.day}</span>
                  <span>·</span>
                  <span>{formatClock(state.hour)}</span>
                  <span className="capitalize hidden sm:inline">· {state.season ?? 'spring'}</span>
                </div>
              </div>
            </button>

            <div
              className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-lg text-xs rf-nums border ${
                ambientTemp <= 2
                  ? 'bg-[#65B5CE]/15 text-[#65B5CE] border-[#65B5CE]/40'
                  : ambientTemp >= 35
                    ? 'bg-[#E56358]/15 text-[#F08076] border-[#E56358]/40'
                    : 'bg-[#26363B] text-[#F1EDE2] border-[#3E5056]/60'
              }`}
              title={`Weather: ${state.weather.type}`}
            >
              <WeatherIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{ambientTemp}°C</span>
            </div>

            {/* Adaptive Milestone Pill (Primary Objective synced with Guide & Home — suppressed during critical triage) */}
            {!isLandscape && !criticalTriage && !critical && !hostiles.length && !downedColonists.length &&
             (!firstLightChipMode || storyChipCollapsed) && (
              <button
                type="button"
                onClick={() => state.autonomy ? openPlans() : setGuideOpen(true)}
                className="hidden md:flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg bg-[#26363B] border border-[#E8AD55]/35 hover:border-[#E8AD55] text-xs text-[#F1EDE2] transition"
                title={`Primary Objective: ${milestone.tip}`}
              >
                <Compass className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                <span className="truncate max-w-[200px] font-medium">{milestone.label}</span>
                <span className="rf-nums text-[11px] text-[#E8AD55] font-bold">
                  {milestone.done}/{milestone.total}
                </span>
              </button>
            )}

            {/* Ship Launch CTA when built */}
            {hasReactor && !state.victory && !state.gameOver && (
              <button
                type="button"
                onClick={() => {
                  if (state.shipLaunch.active) setLaunchOpen(true);
                  else {
                    if(startShipLaunch(state))void performSave(true);
                    forceUiSync();
                  }
                }}
                className={`min-h-[44px] min-w-[44px] shrink-0 rounded-lg text-xs font-bold flex items-center justify-center transition ${viewport.w<540?'flex-col leading-tight':'px-2.5 gap-1.5'} ${
                  state.shipLaunch.active
                    ? 'bg-[#65B5CE]/25 border border-[#65B5CE] text-[#F1EDE2]'
                    : 'rim-btn-brass'
                }`}
              >
                <Rocket className="w-4 h-4 shrink-0" />
                <span className={viewport.w<540?'sr-only':'rf-nums'}>
                  {state.shipLaunch.active
                    ? state.weather.type === 'solar_flare' || !power.powered
                      ? `PAUSED ${Math.round(state.shipLaunch.progress)}%`
                      : state.shipLaunch.progress>=100 && launch?.reason?'Boarding'
                      : `Launch ${Math.floor(state.shipLaunch.progress)}%`
                    : 'Launch Ship'}
                </span>
                {viewport.w<540 && <span aria-hidden className="text-[11px]">
                  {!state.shipLaunch.active?'Ship':state.shipLaunch.progress>=100?'Board':Math.floor(state.shipLaunch.progress)+'%'}
                </span>}
              </button>
            )}
          </div>

          {/* The speed menu also contains Autopilot preferences and the session report. */}
          <div className={`flex items-center shrink-0 ${isNarrow ? 'gap-0.5' : 'gap-1'}`}>
            {!state.gameOver && !state.victory && (
              <Suspense fallback={null}>
                <PilotControls s={state} begin={()=>runPilot()} stop={takeColony} speed={handleSetSpeed} save={persistPlan}/>
              </Suspense>
            )}
            <button
              type="button"
              onClick={() => handleSetSpeed(state.speed === 0 ? (state.lastActiveSpeed ?? 1) : 0)}
              aria-label={state.speed === 0 ? 'Play simulation' : 'Pause simulation'}
              data-testid="hud-pause-btn"
              className={`min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center border transition ${
                state.speed === 0
                  ? 'bg-[#E8AD55] text-[#11191C] border-[#F6CA80] font-bold'
                  : 'bg-[#26363B] text-[#F1EDE2] border-[#3E5056] hover:bg-[#31454B]'
              }`}
            >
              {state.speed === 0 ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-lg items-center justify-center bg-[#26363B] border border-[#3E5056]/70 text-[#AEC0C1] hover:text-[#F1EDE2]"
            >
              {muted ? <VolumeX className="w-4 h-4 text-[#E56358]" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => performSave(false)}
              aria-label="Save colony"
              data-testid="hud-save-btn"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center bg-[#26363B] border border-[#3E5056]/70 text-[#E8AD55] hover:bg-[#31454B]"
              title="Save Colony"
            >
              <Save className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ROW 2: PRIORITY-5 RESOURCE STRIP + NON-DARKENING PAUSE PILL */}
        <div
          style={(showPlan || showCamp) && isLandscape ? {maxWidth:'calc(100% - min(334px,44vw) - 64px)'} : undefined}
          className={`flex flex-wrap items-center gap-1.5 ${
            isInspectorOpenInLandscape ? 'justify-start pr-[344px]' : 'justify-between'
          }`}
        >
          <div
            data-testid="resource-strip"
            className={`rf-res-strip pointer-events-auto flex items-center rim-panel rounded-xl shadow max-w-full ${
              isExtraNarrow ? 'gap-0.5 px-1 py-0.5' : 'gap-1 px-1.5 py-1'
            }`}
          >
            <div className="relative min-w-0 shrink flex items-center">
              <div
                ref={resTrackRef}
                onScroll={syncResTrackOverflow}
                className={`rf-res-track flex items-center overflow-x-auto no-scrollbar min-w-0 ${
                  isExtraNarrow ? 'gap-0.5' : 'gap-1'
                }`}
              >
                {(
                  [
                    { key: 'meal', val: Math.round(state.resources.meal), warn: foodStats.daysLeft !== null && foodStats.daysLeft < 2 },
                    { key: 'medicine', val: Math.round(state.resources.medicine), warn: state.resources.medicine < 2 },
                    { key: 'wood', val: Math.round(state.resources.wood), warn: state.resources.wood < 15 },
                    { key: 'steel', val: Math.round(state.resources.steel), warn: false },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setResourcePopover((prev) => (prev === item.key ? null : item.key))}
                    data-testid={`res-pill-${item.key}`}
                    className={`flex items-center justify-center min-h-[44px] min-w-[44px] ${
                      isExtraNarrow ? 'gap-0.5 px-1 text-[11px]' : (isNarrow || shortLandscape) ? 'gap-1 px-1.5 text-xs' : 'gap-1 px-2 text-xs'
                    } rounded-lg font-semibold rf-nums transition border shrink-0 ${
                      resourcePopover === item.key
                        ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#F1EDE2]'
                        : item.warn
                          ? 'bg-[#B9382F]/25 border-[#E56358]/60 text-[#F08076]'
                          : 'bg-[#26363B]/80 border-transparent hover:border-[#3E5056] text-[#F1EDE2]'
                    }`}
                  >
                    <ResourceIcon type={item.key} className={`${isExtraNarrow ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0`} />
                    <span>{item.val}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setResourcePopover((prev) => (prev === 'power' ? null : 'power'))}
                  data-testid="res-pill-power"
                  className={`flex items-center justify-center min-h-[44px] min-w-[44px] ${
                    isExtraNarrow ? 'gap-0.5 px-1 text-[11px]' : (isNarrow || shortLandscape) ? 'gap-1 px-1.5 text-xs' : 'gap-1 px-2 text-xs'
                  } rounded-lg font-semibold rf-nums transition border shrink-0 ${
                    resourcePopover === 'power'
                      ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#F1EDE2]'
                      : state.weather.type === 'solar_flare' || (!power.powered && power.demand > 0)
                        ? 'bg-[#B9382F]/25 border-[#E56358]/60 text-[#F08076]'
                        : 'bg-[#26363B]/80 border-transparent hover:border-[#3E5056] text-[#E8AD55]'
                  }`}
                  title="Colony Power Grid"
                >
                  <ResourceIcon type="power" className={`${isExtraNarrow ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0`} />
                  <span>{power.generated - power.demand >= 0 ? `+${power.generated - power.demand}W` : `${power.generated - power.demand}W`}</span>
                </button>
              </div>
              {resCanScrollRight && (
                <div
                  aria-hidden="true"
                  data-testid="res-strip-fade"
                  className="rf-res-fade pointer-events-none absolute inset-y-0 right-0 w-5 rounded-r-lg"
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => setResourcePopover((prev) => (prev === 'all' ? null : 'all'))}
              data-testid="res-pill-all"
              className={`min-h-[44px] min-w-[44px] ${
                isExtraNarrow || shortLandscape ? 'px-1.5' : isNarrow ? 'px-2' : 'px-2.5'
              } rounded-lg text-[11px] font-semibold border transition shrink-0 ${
                resourcePopover === 'all'
                  ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#E8AD55]'
                  : resCanScrollRight
                    ? 'bg-[#26363B]/90 border-[#3E5056]/80 text-[#F1EDE2] hover:border-[#E8AD55]/60'
                    : 'bg-[#26363B]/60 border-transparent text-[#AEC0C1] hover:text-[#F1EDE2]'
              }`}
            >
              +All
            </button>
          </div>

          {/* Explicit Non-Darkening PAUSED Banner */}
          {state.speed === 0 && !(compactMap && state.pauseReason === 'manual') && !(compactLandscape && dockTab === 'build') && (
            <div
              data-testid="paused-banner"
              className={`pointer-events-auto flex items-center rounded-xl bg-[#1C282D]/95 border border-[#E8AD55] shadow-lg max-w-full ${
                isInspectorOpenInLandscape
                  ? 'gap-1.5 pl-2 pr-1 py-0.5'
                  : 'gap-2 pl-3 pr-1.5 py-1'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-[#E8AD55] animate-pulse shrink-0" />
              <span
                className={`font-bold tracking-wide text-[#E8AD55] ${
                  isInspectorOpenInLandscape
                    ? 'text-[11px] truncate max-w-[130px]'
                    : 'text-xs'
                }`}
              >
                {isInspectorOpenInLandscape && state.pauseReason === 'raid'
                  ? 'PAUSED · Raid'
                  : pauseLabel}
              </span>
              {!anyFullModalOpen && !state.pendingEvent && !state.gameOver && !state.victory && (
                <button
                  type="button"
                  onClick={() => handleSetSpeed(state.lastActiveSpeed ?? 1)}
                  className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-[#E8AD55] text-[#11191C] text-xs font-bold flex items-center justify-center shrink-0"
                >
                  Resume
                </button>
              )}
            </div>
          )}
        </div>

        {/* LIVE RAID BATTLE SCALES HUD (top-center, active raids only; yields in compact landscape Build/Orders mode) */}
        {activeRaidersAtCamp && !compactLandscapeBuildOpen && !anyFullModalOpen && !state.gameOver && !state.victory && (
          <Suspense fallback={null}>
            <BattleScalesBar state={state} compact={shortLandscape || isExtraNarrow} />
          </Suspense>
        )}

        {/* NON-INTRUSIVE STORYLET & MORTAL CHOICE TRIGGERS (zero-nag during Autopilot or deferred; yields in compact landscape Build/Orders mode) */}
        {!anyFullModalOpen && !state.gameOver && !state.victory && (activeMortalChoice || (activeStorylet && !compactLandscapeBuildOpen)) && (
          <div
            data-testid="hud-storylet-bar"
            data-landscape-lane={shortLandscape ? 'clear-portraits' : undefined}
            style={
              shortLandscape
                ? {
                    marginLeft: '216px',
                    maxWidth: 'min(204px, calc(100vw - 240px))',
                    marginBottom: '2px',
                  }
                : undefined
            }
            className={`rf-hud-storylet-bar pointer-events-auto flex flex-wrap items-center gap-1.5 ${
              shortLandscape ? 'self-start justify-start ml-[160px] max-w-[248px]' : 'self-center justify-center'
            }`}
          >
            {activeMortalChoice && (
              <button
                type="button"
                data-testid="hud-mortal-choice-pill"
                onClick={() => setStoryletModalMode('mortal')}
                className="min-h-[44px] max-w-full min-w-0 px-3 rounded-full bg-[#3A1718]/95 border border-[#E56358]/80 text-[#FFB4AC] text-xs font-extrabold shadow-lg flex items-center gap-1.5 hover:bg-[#4B1D1F] transition"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="truncate">Mortal Choice · {activeMortalChoice.pawnName}</span>
              </button>
            )}
            {activeStorylet && !activeRaidersAtCamp && !compactLandscapeBuildOpen && (
              <button
                type="button"
                data-testid="hud-storylet-pill"
                onClick={() => setStoryletModalMode('storylet')}
                className="min-h-[44px] max-w-full min-w-0 px-3 rounded-full bg-[#2E2314]/95 border border-[#E8AD55]/75 text-[#FFD28A] text-xs font-bold shadow-lg flex items-center gap-1.5 hover:bg-[#3B2D19] transition"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="max-w-[180px] truncate">{activeStorylet.title}</span>
              </button>
            )}
          </div>
        )}

        {/* RESOURCE ANALYTICS POPOVER */}
        {resourcePopover && (
          <div
            data-testid="resource-analytics-popover"
            className="pointer-events-auto max-w-sm rim-panel-warm rounded-xl p-3 shadow-2xl text-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 rim-display text-sm font-bold text-[#E8AD55] uppercase tracking-wide">
                {resourcePopover !== 'all' && <ResourceIcon type={resourcePopover} className="w-4 h-4" />}
                <span>
                  {resourcePopover === 'meal'
                    ? 'Food Supply Analytics'
                    : resourcePopover === 'power'
                      ? 'Power Grid Analytics'
                      : resourcePopover === 'all'
                        ? 'Full Stockpile Inventory'
                        : `${RESOURCE_META[resourcePopover].label} Reserve`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setResourcePopover(null)}
                className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center hover:bg-[#26363B] text-[#AEC0C1]"
                aria-label="Close resource details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resourcePopover === 'meal' && (
              <>
                <div className="grid grid-cols-3 gap-1.5 rf-nums">
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Meals / Raw</div>
                    <div className="font-bold text-sm text-[#F1EDE2]">
                      {foodStats.meals} / {foodStats.rawFood}
                    </div>
                  </div>
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Prod / Cons</div>
                    <div className="font-bold text-sm text-[#71BD88]">
                      +{foodStats.productionPerDay} / -{foodStats.consumptionPerDay}
                    </div>
                  </div>
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Est. Supply</div>
                    <div
                      className={`font-bold text-sm ${
                        foodStats.daysLeft !== null && foodStats.daysLeft < 2 ? 'text-[#F08076]' : 'text-[#E8AD55]'
                      }`}
                    >
                      {foodStats.daysLeft === null
                        ? 'N/A'
                        : foodStats.daysLeft >= 99
                          ? 'Surplus'
                          : `${foodStats.daysLeft}d`}
                    </div>
                  </div>
                </div>
                {foodStats.problemSummary && (
                  <div className="rounded-lg bg-[#B9382F]/20 border border-[#E56358]/50 px-2.5 py-1.5 text-[#F08076] text-[11px]">
                    <strong>Bottleneck:</strong> {foodStats.problemSummary}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectTool({ category: 'zones', zone: 'grow' }, 'orders');
                      setResourcePopover(null);
                    }}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-semibold"
                  >
                    Expand Farm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      quickMarkNearbyResource(state, 'raw_food', 5);
                      forceUiSync();
                      setResourcePopover(null);
                    }}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-semibold"
                  >
                    Mark Berries
                  </button>
                </div>
              </>
            )}

            {resourcePopover === 'power' && (
              <>
                <div className="grid grid-cols-3 gap-1.5 rf-nums">
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Output</div>
                    <div className="font-bold text-sm text-[#71BD88]">{power.generated}W</div>
                  </div>
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Demand</div>
                    <div className="font-bold text-sm text-[#F1A543]">{power.demand}W</div>
                  </div>
                  <div className="bg-[#11191C]/70 rounded-lg p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Battery</div>
                    <div className="font-bold text-sm text-[#65B5CE]">
                      {power.storedWh}/{power.maxWh}Wh
                    </div>
                  </div>
                </div>
                <div className="rounded-lg bg-[#11191C]/65 border border-[#65B5CE]/35 px-2.5 py-1.5 text-[11px] text-[#AEC0C1] leading-snug">
                  <strong className="text-[#65B5CE]">Colony Grid:</strong> Auto-linked across the entire map — Solar Panels, Batteries &amp; machines connect automatically with no cables or distance limit.
                </div>
                {state.weather.type === 'solar_flare' && (
                  <div className="rounded-lg bg-[#B9382F]/25 border border-[#E56358]/60 px-2.5 py-1.5 text-[#F08076] text-[11px]">
                    Solar Flare active — power grid, turrets, coolers & launch are offline!
                  </div>
                )}
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBuildQuickFilter('power');
                      setBuildCat('power');
                      handleSelectTool({ category: 'build', structure: 'solar_panel' }, 'build');
                    }}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-semibold"
                  >
                    Build Solar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBuildQuickFilter('power');
                      setBuildCat('power');
                      handleSelectTool({ category: 'build', structure: 'battery' }, 'build');
                    }}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-semibold"
                  >
                    Build Battery
                  </button>
                </div>
              </>
            )}

            {(resourcePopover === 'wood' || resourcePopover === 'steel' || resourcePopover === 'medicine') && (
              <div className="space-y-2">
                <div className="text-[#AEC0C1]">
                  Available: <strong className="text-[#F1EDE2] rf-nums">{Math.round(state.resources[resourcePopover])}</strong>{' '}
                  {RESOURCE_META[resourcePopover].label}
                </div>
                <div className="flex gap-1.5">
                  {resourcePopover !== 'medicine' ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (resourcePopover === 'wood') {
                          showToast(gatherWood(state));
                          persistPlan();
                        } else quickMarkNearbyResource(state, resourcePopover, 5);
                        forceUiSync();
                        setResourcePopover(null);
                      }}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-semibold"
                    >
                      {resourcePopover === 'wood' ? 'Gather Wood' : 'Mark 5 Nearby Steel Veins'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setResourcePopover(null);
                        setResearchTradeTab('trade');
                      }}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-semibold"
                    >
                      Open Trade Caravan
                    </button>
                  )}
                </div>
              </div>
            )}

            {resourcePopover === 'all' && (
              <div className="grid grid-cols-2 gap-1.5 rf-nums">
                {(['meal', 'raw_food', 'medicine', 'wood', 'steel', 'stone', 'silver'] as ResourceType[]).map((r) => (
                  <div
                    key={r}
                    className="flex items-center justify-between bg-[#11191C]/70 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#AEC0C1]">
                      <ResourceIcon type={r} className="w-4 h-4" />
                      {RESOURCE_META[r].label}
                    </span>
                    <span className="font-bold text-[#F1EDE2]">{Math.round(state.resources[r])}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ROW 3: LIVING COLONIST PORTRAIT BAR (Stable order, crisis-only badges; yields in compact landscape Build/Orders mode) */}
        {!compactLandscapeBuildOpen && (
        <div
          data-testid="colonist-portrait-strip"
          style={(showPlan || showCamp) && isLandscape ? {maxWidth:'calc(100% - min(334px,44vw) - 64px)'} : undefined}
          className={`rf-colonist-portrait-strip w-fit max-w-full self-start pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 ${
            isInspectorOpenInLandscape ? 'pr-[344px]' : ''
          }`}
        >
          {colonists.length > 6 && (
            <div className="flex items-center gap-1 shrink-0 rim-panel rounded-lg p-1">
              {(['all', 'injured', 'drafted', 'pinned'] as RosterFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRosterFilter(f)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold capitalize ${
                    rosterFilter === f ? 'bg-[#E8AD55] text-[#11191C]' : 'text-[#AEC0C1]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {displayedColonists.map((p) => {
            const journey = getPawnJourney(state, p);
            const away = isPawnAway(state, p);
            const isSelected = selectedPawnIds.includes(p.id);
            const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
            const moodPct = Math.max(0, Math.min(100, p.mood));
            const isCrisis = p.downed || p.bleeding > 0.05 || p.mentalBreakUntil > state.gameTime;
            const isWarn = !isCrisis && (p.food < 20 || p.hp < p.maxHp * 0.65 || p.mood < 30);

            return (
              <button
                key={p.id}
                type="button"
                title={journey?.summary}
                data-testid={`portrait-card-${p.name.toLowerCase()}`}
                onClick={() => {
                  sound.unlock();
                  setInspectedStructureTile(null);
                  setMovingStructureFrom(null);
                  setSelectedPawnIds([p.id]);
                  setActiveTool({ category: 'select' });
                  setDockTab('select');
                  if (away) {
                    // Away on expedition/scouting: do NOT jump camera to an empty camp spot
                    return;
                  }
                  jumpToTile(p.x, p.y);
                  const isCriticalPawn = p.downed || p.bleeding > 0.05 || p.hp < p.maxHp * 0.3;
                  if (isCriticalPawn) {
                    const rescue = rescueLabel(state, p);
                    showToast(rescue.text, !!rescue.helper && !rescue.helper.drafted);
                  }
                }}
                onDoubleClick={() => setProfileModal({ pawnId: p.id })}
                className={`relative shrink-0 w-[62px] rounded-xl px-1.5 pt-1 pb-1.5 flex flex-col items-center transition border ${
                  isSelected
                    ? 'bg-[#26363B] border-[#E8AD55] shadow-md ring-1 ring-[#E8AD55]/60'
                    : isCrisis
                      ? 'bg-[#2A181A]/95 border-[#E56358] rf-pulse-danger'
                      : isWarn
                        ? 'bg-[#1C282D]/95 border-[#F1A543]/80'
                        : 'bg-[#1C282D]/90 border-[#3E5056]/70 hover:border-[#AEC0C1]/60'
                }`}
              >
                <div className="relative">
                  <CharacterPortraitSVG
                    pawn={p}
                    size={compactMap ? 28 : 36}
                    hasHostiles={hostiles.length > 0}
                    isRally={Boolean(state.rallyUntil && state.rallyUntil > state.gameTime)}
                  />
                  {/* Crisis-only corner badge */}
                  {journey ? (
                    <span className="absolute -top-1 -right-1 p-0.5 rounded-full bg-[#65B5CE] text-[#11191C]">
                      <Compass className="w-3.5 h-3.5" />
                    </span>
                  ) : p.downed ? (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#B9382F] text-white text-[10px] font-bold flex items-center justify-center border border-[#11191C]">
                      +
                    </span>
                  ) : p.drafted ? (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E8AD55] text-[#11191C] flex items-center justify-center border border-[#11191C]">
                      <Swords className="w-2.5 h-2.5" />
                    </span>
                  ) : isResting(p) ? (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#65B5CE] text-[#11191C] text-[10px] font-bold flex items-center justify-center border border-[#11191C]">
                      z
                    </span>
                  ) : null}
                </div>
                {newcomer(state,p) && <span className="absolute top-0 left-0 px-1 bg-[#ffcd78] text-[#1c282b] text-[9px] leading-4 font-bold rounded-md" aria-label="New resident">✦ NEW</span>}
                <span className="text-[11px] font-semibold leading-tight truncate w-full text-center mt-0.5 text-[#F1EDE2]">
                  {p.name}
                </span>
                {journey && <span className="text-[10px] leading-tight text-center text-[#98DBEC]">{journey.label}</span>}
                <div className="w-full flex flex-col gap-0.5 mt-0.5">
                  <div className="w-full h-1 rounded-full bg-[#11191C] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: hpPct < 45 ? '#E56358' : hpPct < 75 ? '#F1A543' : '#71BD88',
                      }}
                    />
                  </div>
                  <div className="w-full h-1 rounded-full bg-[#11191C] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${moodPct}%`,
                        backgroundColor: moodPct < 28 ? '#E56358' : moodPct < 55 ? '#F1A543' : '#65B5CE',
                      }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        )}

        {/* A wrapping crew status, pause reason or safe area moves alerts
            and field controls together, even after rotation. */}
        <div className={isLandscape ? 'rf-side-alerts flex items-start gap-2 empty:hidden' : 'contents'}>
          {isLandscape && planTools}
        {/* REACTIVE LIVE ALERTS + EXPEDITION DILEMMA ACTION PILL (>=44px touch targets; routine alerts suppressed during critical triage) */}
        {(() => {
          const displayedAlerts =
            (shortLandscape || (state.defense?.order === 'ask' && viewport.h < 690 && !criticalTriage && !critical)) &&
            canMobilize && hostiles.length > 0
              ? visibleAlerts.filter((al) => !al.title.startsWith('Hostiles Active'))
              : visibleAlerts;
          if (!((!criticalTriage && readyExpedition) || displayedAlerts.length > 0)) {
            const last=freeHUD&&!showCamp&&!showPlan&&!isLandscape&&viewport.h>=680&&newsOf(state)?.entries[0];
            if(!last||state.gameTime-last.sim>10)return null;
            return <button className="pointer-events-auto min-h-11 max-w-[74vw] rounded-xl rim-panel px-3 flex items-center gap-2 text-xs font-bold text-[#f9bf74]"
              onClick={()=>setWorldTab('stories')} aria-label={'Camp stories · '+last.title}>
              <StoryBook size={16} className="shrink-0"/><span className="truncate">{last.title} ›</span>
            </button>;
          }
          return (
          <div
            className={`flex min-w-0 items-center gap-1.5 [&>button]:pointer-events-auto [&>button]:min-w-[44px] ${isLandscape ? 'flex-nowrap' : 'flex-wrap'} ${!freeHUD && !isLandscape ? 'rf-side-alerts' : ''} ${
              isInspectorOpenInLandscape ? 'max-w-[calc(100%-344px)]' : 'max-w-xl'
            }`}
          >
            {!criticalTriage && readyExpedition && (
              <button
                type="button"
                data-testid="hud-expedition-dilemma-pill"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  setWorldTab('map');
                }}
                className="min-h-[44px] flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold rim-btn-brass shadow-lg transition"
                title={`Resolve expedition dilemma at ${readyExpedition.nodeName}`}
              >
                <Globe className="w-4 h-4 shrink-0" />
                <span className="min-w-0 truncate">
                  Expedition Ready: {readyExpedition.nodeName}
                </span>
              </button>
            )}
            {displayedAlerts.slice(0, 2).map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => {
                  if (al.focusX !== undefined && al.focusY !== undefined) {
                    jumpToTile(al.focusX, al.focusY);
                  }
                  if (al.actionKind === 'trade') setResearchTradeTab('trade');
                  else if (al.actionKind === 'owed_life') setWorldTab('politics');
                }}
                className={`min-h-[44px] flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border shadow transition ${
                  al.severity === 'danger'
                    ? 'bg-[#B9382F]/90 border-[#F08076] text-white'
                    : al.severity === 'warn'
                      ? 'bg-[#1C282D]/95 border-[#F1A543] text-[#F1A543]'
                      : 'bg-[#1C282D]/95 border-[#71BD88]/70 text-[#71BD88]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[230px]">{al.title}</span>
              </button>
            ))}
            {displayedAlerts.length > 2 && (
              <button
                type="button"
                onClick={() => setResearchTradeTab('overview')}
                className="min-h-[44px] min-w-[44px] rounded-xl px-3 py-1.5 text-xs font-bold bg-[#1C282D]/90 border border-[#3E5056] text-[#AEC0C1]"
              >
                +{displayedAlerts.length - 2} more
              </button>
            )}
          </div>
          );
        })()}
        </div>
        {!isLandscape && freeHUD && (
          <div className="rf-field-tools flex items-start justify-between gap-1 pt-1">
            {planTools}
            <div className="pointer-events-auto flex gap-1.5">{mapTools}</div>
          </div>
        )}
      </div>

      {/* WELCOME BACK / SAVE / MISSING RESOURCE TOASTS (positioned clear of portrait bar) */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-2 px-3 ${
          shortLandscape ? 'top-[116px]' : isLandscape ? 'top-[136px]' : 'top-[228px]'
        }`}
      >
        {welcomeBackMsg && !criticalTriage && !isTacticalMode && (
          <div className="pointer-events-auto rim-panel-warm rounded-xl pl-3 pr-1.5 py-1.5 flex items-center gap-2 text-xs shadow-xl max-w-md">
            <Compass className="w-4 h-4 text-[#E8AD55] shrink-0" />
            <span className="text-[#F1EDE2]">{welcomeBackMsg}</span>
            <button
              type="button"
              onClick={() => setWelcomeBackMsg(null)}
              aria-label="Dismiss welcome back banner"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {saveToast && !(criticalTriage && isLandscape) && (
          <div
            data-testid="save-toast"
            className={`pointer-events-none rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-2 shadow-xl border ${
              saveToast.ok
                ? 'bg-[#1C282D]/95 border-[#71BD88] text-[#71BD88]'
                : 'bg-[#B9382F] border-[#F08076] text-white'
            }`}
          >
            {saveToast.ok ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{saveToast.text}</span>
          </div>
        )}

        {missingResBanner && (
          <div className="pointer-events-auto rim-panel rounded-xl px-3 py-2 border border-[#E56358] shadow-xl flex items-center gap-2.5 text-xs max-w-md">
            <ResourceIcon type={missingResBanner.type} className="w-5 h-5" />
            <div className="leading-tight">
              <div className="font-bold text-[#F08076]">
                Insufficient {RESOURCE_META[missingResBanner.type].label}
              </div>
              <div className="text-[11px] text-[#AEC0C1] rf-nums">
                Have {missingResBanner.available} · Need {missingResBanner.required} · Missing {missingResBanner.missing}
              </div>
            </div>
            {(missingResBanner.type === 'wood' ||
              missingResBanner.type === 'steel' ||
              missingResBanner.type === 'stone') && (
              <button
                type="button"
                onClick={() => {
                  if (missingResBanner.type === 'wood') {
                    showToast(gatherWood(state,missingResBanner.required + policyFor(state).reserve));
                    persistPlan();
                  } else quickMarkNearbyResource(state,missingResBanner.type as 'steel' | 'stone',5);
                  setMissingResBanner(null);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-bold shrink-0"
              >
                {missingResBanner.type === 'wood' ? 'Gather Wood' : 'Mark Nearby'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMissingResBanner(null)}
              aria-label="Dismiss insufficient resource notice"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#AEC0C1] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {(isLandscape || !freeHUD) && <div className={`rf-side-map absolute z-20 flex flex-col gap-1.5 ${!isWide && selectedPawn
        ? 'top-[32%]' : 'top-1/2 -translate-y-1/2'}`}>{mapTools}</div>}

      {/* LEVEL 1 QUICK INSPECTOR (Side-docked on Desktop/Landscape — clean z-40 drawer in mobile landscape) */}
      {isWide && selectedPawn && dockTab === 'select' && !anyFullModalOpen && (
        <div
          className={
            isLandscape
              ? 'pointer-events-none fixed z-40 right-16 top-[52px] bottom-[66px] max-h-[calc(100dvh-118px)] flex flex-col justify-start'
              : 'pointer-events-auto absolute z-30 right-16 top-28'
          }
        >
          <Suspense fallback={null}>
            <ColonistInspector {...inspectorActions}
              onOpenWorld={() => setWorldTab('map')}
              state={state}
              pawn={selectedPawn}
              isLandscape={isWide}
              onClose={() => setSelectedPawnIds([])}
              onLocate={jumpToTile}
              onOpenFullProfile={(id, tab) => setProfileModal({ pawnId: id, tab })}
              onMutate={forceUiSync}
            />
          </Suspense>
        </div>
      )}

      {/* BOTTOM CONTEXTUAL DOCK & SUB-BARS */}
      <div
        className={`pointer-events-none absolute bottom-0 inset-x-0 z-[25] flex flex-col items-center px-2 safe-bottom safe-x ${
          shortLandscape ? 'gap-1 pb-1.5' : 'gap-1.5 pb-2'
        }`}
      >
        {showCamp && (
          <div className={isLandscape ? 'w-[min(334px,44vw)] self-end mr-14' : inlineTools ? 'rf-compact-offer w-full max-w-[390px]' : 'w-full max-w-[390px]'}>
            <Suspense fallback={null}>
              <CampDecisions state={state} change={persistPlan} message={showToast} onMap={()=>setWorldTab('map')}
                onStory={pawnId=>setProfileModal({pawnId,tab:'story'})}/>
            </Suspense>
          </div>
        )}
        {showPlan && (
          <div className={isLandscape ? 'w-[min(334px,44vw)] self-end mr-14' : inlineTools ? 'rf-compact-offer w-full max-w-[390px]' : 'w-full max-w-[390px]'}>
            <Suspense fallback={null}>
              <PlanCard {...planProps} />
            </Suspense>
          </div>
        )}
        {!delegatedSession && flActive && fl?.riverWatch?.phase === 'waiting' && !firstLightChipMode &&
         !isTacticalMode && !criticalTriage && !critical && !downedColonists.length && !selectedPawn && dockTab === 'select' && (
          <button type="button" onClick={() => {
              if (fl.riverLeadPos) jumpToTile(fl.riverLeadPos.x, fl.riverLeadPos.y);
            }}
            className="pointer-events-auto min-h-[44px] rounded-xl rim-panel-warm px-3 text-xs text-[#E8AD55]">
            {fl.missingFriendName} · River watch · {fl.riverWatch.replyAt <= state.gameTime ? 'Waiting for a lookout' : ((fl.riverWatch.replyAt - state.gameTime) * 24 / SECONDS_PER_DAY).toFixed(1) + 'h'}
          </button>
        )}
        {/* FIRST LIGHT COMPACT NON-BLOCKING STORY CHIP (Lifts smoothly above Inspector/Tactical/Dock) */}
        {firstLightChipMode && fl && (
          storyChipCollapsed &&
          firstLightChipMode !== 'lamp_controls' &&
          activeTool.category !== 'lamp' ? (
            <button
              type="button"
              data-testid="first-light-chip-reopen"
              onClick={() => {
                sound.unlock();
                sound.play('click');
                setStoryChipCollapsed(false);
              }}
              className="pointer-events-auto min-h-[44px] px-3.5 rounded-xl rim-panel-warm border border-[#E8AD55]/85 text-xs font-bold text-[#E8AD55] shadow-xl flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{firstLightChipMode === 'river_reply' ? `${fl.missingFriendName} is waiting` : 'First Light · Show Prompt'}</span>
            </button>
          ) : (
            <section
              data-testid={`first-light-chip-${firstLightChipMode}`}
              aria-label="First Light Story Prompt"
              className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/85 shadow-2xl ${
                isLandscape
                  ? 'max-w-[min(350px,calc(100vw-194px))] self-end mr-14 px-2 pt-2 pb-2 space-y-1.5'
                  : 'max-w-xl px-3 py-2.5 space-y-2'
              } ${
                firstLightChipMode === 'stranger_choice'
                  ? isLandscape
                    ? 'max-h-[215px] overflow-y-auto'
                    : 'max-h-[46dvh] overflow-y-auto pb-3.5'
                  : isLandscape
                    ? 'max-h-[195px] overflow-y-auto'
                    : ''
              }`}
            >
              {/* BEAT 1: REX & WRENCH */}
              {firstLightChipMode === 'rex_wrench' && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>First Light · Camp Hound</span>
                      </div>
                      <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                        Rex stole a wrench. Who should call him back?
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStoryChipCollapsed(true)}
                      aria-label="Minimize story prompt"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {eligibleScouts.map((person, i) => (
                      <button type="button" key={person.id}
                        data-testid={i === 0 ? 'first-light-call-rex' : `first-light-greet-${person.id}`}
                        onClick={() => {
                          sound.unlock();
                          if (callRexToPawn(state, person.id)) {
                            jumpToTile(Math.floor(person.x), Math.floor(person.y));
                            showToast(`${person.name} • ${fl.rexGreetingStyle === 'warm' ? 'Good boy, Rex.' : 'Tools stay in the kit, Rex.'}`);
                          }
                          forceUiSync();
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1">
                        {person.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      data-testid="first-light-play-free"
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        skipFirstLightStory(state);
                        setLampPanelOpen(false);
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1] hover:text-[#F1EDE2]"
                    >
                      Play Free
                    </button>
                  </div>
                </>
              )}

              {/* BEAT 2A: PLACE PORTABLE EMERGENCY LAMP */}
              {firstLightChipMode === 'lamp_place' && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                        <Flame className="w-3 h-3 shrink-0" />
                        <span>First Light · Portable Emergency Lamp</span>
                      </div>
                      <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                        {activeTool.category === 'lamp'
                          ? 'Tap any clear ground tile on the map to set down your lamp.'
                          : 'Place your Portable Emergency Lamp anywhere valid.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTool.category === 'lamp') {
                          setActiveTool({ category: 'select' });
                        } else {
                          setStoryChipCollapsed(true);
                        }
                      }}
                      aria-label={activeTool.category === 'lamp' ? 'Cancel lamp placement' : 'Minimize story prompt'}
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="first-light-place-lamp-btn"
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        if (activeTool.category === 'lamp') {
                          setActiveTool({ category: 'select' });
                        } else {
                          setSelectedPawnIds([]);
                          setDockTab('select');
                          setActiveTool({ category: 'lamp' });
                        }
                      }}
                      className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                        activeTool.category === 'lamp'
                          ? 'bg-[#E8AD55] text-[#11191C] border border-[#F6CA80]'
                          : 'rim-btn-brass'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      <span>{activeTool.category === 'lamp' ? 'Tap Map to Place…' : 'Place Lamp'}</span>
                    </button>
                    {!fl.lampPlaced &&
                      (fl.suggestedSpots ?? []).slice(0, 2).map((spot) => (
                        <button
                          key={spot.id}
                          type="button"
                          data-testid={`first-light-spot-${spot.id}`}
                          onClick={() => {
                            sound.unlock();
                            jumpToTile(spot.x, spot.y);
                            const placed = placePortableLamp(state, spot.x, spot.y);
                            if (placed) {
                              setActiveTool({ category: 'select' });
                              setDockTab('select');
                              setCampNameDraft(fl.campLabel || 'Lantern Rest');
                              setCampColorDraft(fl.campBannerColor || FIRST_LIGHT_BANNER_COLORS[0].hex);
                              setLampPanelOpen(true);
                              setLampCustomizeMode(true);
                            } else {
                              setActiveTool({ category: 'lamp' });
                            }
                            forceUiSync();
                          }}
                          title={spot.reason}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#F1EDE2] flex items-center gap-1"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                          <span>{spot.id === 'sheltered' ? 'Sheltered' : 'Lookout'}</span>
                        </button>
                      ))}
                    {!fl.lampPlaced && (
                      <button
                        type="button"
                        data-testid="first-light-skip"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setActiveTool({ category: 'select' });
                          skipFirstLightStory(state);
                          setLampPanelOpen(false);
                          forceUiSync();
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
                      >
                        Skip
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* BEAT 2B: CAMP TOUCH (CLOTH SWATCHES + NICKNAME) */}
              {firstLightChipMode === 'camp_touch' && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                        <Flag className="w-3 h-3 shrink-0" />
                        <span>Camp Touch · Mark Your Lantern</span>
                      </div>
                      <p className="text-xs text-[#AEC0C1] mt-0.5 leading-snug">
                        Tie a cloth pennant to the lamp post and name your clearing.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLampPanelOpen(false);
                        setLampCustomizeMode(false);
                        if (!fl.campCustomized) setStoryChipCollapsed(true);
                      }}
                      aria-label="Close camp mark panel"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Camp cloth color">
                      {FIRST_LIGHT_BANNER_COLORS.map((swatch) => {
                        const selected =
                          campColorDraft.toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={swatch.name}
                            title={swatch.name}
                            data-testid={`camp-swatch-${swatch.id}`}
                            onClick={() => {
                              sound.unlock();
                              sound.play('click');
                              setCampColorDraft(swatch.hex);
                            }}
                            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition ${
                              selected
                                ? 'bg-[#2B281E] border-[#E8AD55] ring-1 ring-[#E8AD55]/70'
                                : 'bg-[#162024] border-[#3E5056]/80 hover:border-[#AEC0C1]'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-md border border-black/40 shadow-sm"
                              style={{ backgroundColor: swatch.hex }}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      maxLength={24}
                      value={campNameDraft}
                      onChange={(e) => setCampNameDraft(e.target.value)}
                      placeholder="Lantern Rest"
                      aria-label="Camp nickname"
                      data-testid="camp-name-input"
                      className="flex-1 min-w-[140px] min-h-[44px] rounded-xl bg-[#11191C] border border-[#AEC0C1]/35 px-3 text-xs font-bold text-[#F1EDE2] focus:border-[#E8AD55] outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="first-light-save-camp"
                      onClick={() => {
                        sound.unlock();
                        customizeFirstLightCamp(
                          state,
                          campNameDraft.trim() || 'Lantern Rest',
                          campColorDraft
                        );
                        setLampPanelOpen(false);
                        setLampCustomizeMode(false);
                        showToast(`Camp marked as ${fl.campLabel || 'Lantern Rest'}`, true);
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass text-xs font-bold flex-1 min-w-[140px]"
                    >
                      Save Camp Mark
                    </button>
                    <button
                      type="button"
                      data-testid="first-light-move-lamp"
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        setLampPanelOpen(false);
                        setLampCustomizeMode(false);
                        setDockTab('select');
                        setActiveTool({ category: 'lamp' });
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl rim-btn-steel text-xs font-semibold"
                    >
                      Move Lamp
                    </button>
                  </div>
                </>
              )}

              {/* BEAT 3: SIGNAL REPLY OR INLINE LAMP CONTROLS */}
              {(firstLightChipMode === 'signal_reply' ||
                firstLightChipMode === 'lamp_controls') && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1.5">
                        <Radio className="w-3 h-3 shrink-0" />
                        <span>
                          {firstLightChipMode === 'signal_reply'
                            ? 'First Light · Distant Signal'
                            : `${fl.campLabel || 'Portable Lamp'} · Lamp Controls`}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                        {firstLightChipMode === 'signal_reply'
                          ? (fl.replyEchoedCount ? 'Someone is copying your signal.' : 'Two flashes beyond the trees.')
                          : 'Test your lantern shutter, reposition the lamp, or update your camp cloth mark.'}
                      </p>
                      {fl.playerBlinkPattern && (
                        <div
                          data-testid="first-light-echo-status"
                          className="text-[11px] font-bold text-[#65B5CE] mt-0.5"
                        >
                          {fl.replyBlinkPattern &&
                          fl.replyBlinkAt !== undefined &&
                          state.gameTime >= fl.replyBlinkAt
                            ? `Echo confirmed: the distant light answered ${fl.replyBlinkPattern}× back!`
                            : fl.stage === 'signal_reply'
                              ? `Flashed ${fl.playerBlinkPattern}× — watching the treeline for an echo...`
                              : `Flashed ${fl.playerBlinkPattern}× from camp lantern.`}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (lampPanelOpen) {
                          setLampPanelOpen(false);
                          setLampCustomizeMode(false);
                        } else {
                          setStoryChipCollapsed(true);
                        }
                      }}
                      aria-label="Close lamp controls"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="first-light-blink-1"
                      onClick={() => {
                        sound.unlock();
                        triggerLampBlink(state, 1);
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold"
                    >
                      Blink 1×
                    </button>
                    <button
                      type="button"
                      data-testid="first-light-blink-3"
                      onClick={() => {
                        sound.unlock();
                        triggerLampBlink(state, 3);
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold"
                    >
                      Blink 3×
                    </button>
                    <button
                      type="button"
                      data-testid="first-light-move-lamp"
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        setLampPanelOpen(false);
                        setLampCustomizeMode(false);
                        setDockTab('select');
                        setActiveTool({ category: 'lamp' });
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold"
                    >
                      Move Lamp
                    </button>
                    {fl.signalEdgeX !== undefined && fl.signalEdgeY !== undefined && (
                      <button
                        type="button"
                        data-testid="first-light-locate-signal"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          jumpToTile(fl.signalEdgeX!, fl.signalEdgeY!);
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#65B5CE] flex items-center gap-1"
                      >
                        <Compass className="w-3.5 h-3.5 shrink-0" />
                        <span>Locate Signal</span>
                      </button>
                    )}
                    {firstLightChipMode === 'lamp_controls' && (
                      <button
                        type="button"
                        data-testid="first-light-customize-camp"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setCampNameDraft(fl.campLabel || 'Lantern Rest');
                          setCampColorDraft(
                            fl.campBannerColor || FIRST_LIGHT_BANNER_COLORS[0].hex
                          );
                          setLampCustomizeMode(true);
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#E8AD55]"
                      >
                        Customize Camp
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* BEAT 4: STRANGER ARRIVES — 3 BALANCED CHOICES */}
              {firstLightChipMode === 'stranger_choice' && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                        <Users className="w-3 h-3 shrink-0" />
                        <span>First Light · {fl.strangerName ?? 'Traveler'} at Camp</span>
                      </div>
                      <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                        <strong>{fl.strangerName ?? 'Traveler'}</strong>{' '}
                        {fl.strangerHelpfulDeedLabel
                          ? `(${fl.strangerHelpfulDeedLabel.toLowerCase()})`
                          : 'stepped into the lamp light'}{' '}
                        — searching for{' '}
                        <strong className="text-[#E8AD55]">
                          {fl.missingFriendName ?? 'their friend'}
                        </strong>
                        .
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStoryChipCollapsed(true)}
                      aria-label="Minimize decision card"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div
                    className={
                      isLandscape
                        ? 'grid grid-cols-[1.35fr_1fr_1fr] gap-1.5 items-stretch'
                        : 'space-y-1.5'
                    }
                  >
                    {/* Option 1: Send Scout */}
                    <div className="rounded-xl bg-[#162024]/90 border border-[#E8AD55]/45 p-2 flex flex-col justify-between gap-1.5">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#F1EDE2]">1. Send Scout</span>
                          {eligibleScouts.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {eligibleScouts.map((sc) => {
                                const picked = effectiveScout?.id === sc.id;
                                return (
                                  <button
                                    key={sc.id}
                                    type="button"
                                    data-testid={`scout-pick-${sc.name.toLowerCase()}`}
                                    onClick={() => {
                                      sound.unlock();
                                      sound.play('click');
                                      setSelectedScoutId(sc.id);
                                    }}
                                    className={`min-h-[44px] px-2.5 rounded-lg text-[11px] font-bold border transition ${
                                      picked
                                        ? 'bg-[#E8AD55] text-[#11191C] border-[#F6CA80]'
                                        : 'bg-[#26363B] text-[#AEC0C1] border-[#3E5056] hover:text-[#F1EDE2]'
                                    }`}
                                  >
                                    {sc.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] leading-snug">
                          Paused chore:{' '}
                          <strong className="text-[#F1A543]">
                            {scoutImpact?.pausedChore ?? 'Camp chores'}
                          </strong>{' '}
                          · Reward: Shortcut trail ({scoutImpact?.speedGain ?? '+22% trail speed'}) +
                          track {fl.missingFriendName ?? 'missing friend'}.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!effectiveScout}
                        data-testid="first-light-choice-scout"
                        onClick={() => {
                          if (!effectiveScout) return;
                          sound.unlock();
                          const msg = chooseFirstLightPath(state, 'send_scout', effectiveScout.id);
                          showToast(msg, true);
                          forceUiSync();
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                      >
                        {effectiveScout ? `Send ${effectiveScout.name} to Scout` : 'No Able Scout Available'}
                      </button>
                    </div>

                    {/* Option 2: Make Camp a Beacon */}
                    <button
                      type="button"
                      data-testid="first-light-choice-beacon"
                      onClick={() => {
                        sound.unlock();
                        const msg = chooseFirstLightPath(state, 'camp_beacon');
                        showToast(msg, true);
                        forceUiSync();
                      }}
                      className="w-full min-h-[44px] text-left rounded-xl bg-[#162024]/90 border border-[#65B5CE]/50 hover:border-[#65B5CE] p-2.5 flex flex-col justify-between transition"
                    >
                      <div className="text-xs font-bold text-[#F1EDE2]">
                        2. Make Camp a Beacon
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] leading-snug mt-1">
                        +1 bed &amp; +1.8 meals/day upkeep · Reward:{' '}
                        <strong className="text-[#71BD88]">
                          {fl.strangerName ?? 'Traveler'} joins &amp; lights crossroads lamp
                        </strong>
                      </div>
                    </button>

                    {/* Option 3: Mark for Tomorrow */}
                    <button
                      type="button"
                      data-testid="first-light-choice-tomorrow"
                      onClick={() => {
                        sound.unlock();
                        const msg = chooseFirstLightPath(state, 'mark_tomorrow');
                        showToast(msg, true);
                        forceUiSync();
                      }}
                      className="w-full min-h-[44px] text-left rounded-xl bg-[#162024]/90 border border-[#AEC0C1]/30 hover:border-[#E8AD55] p-2.5 flex flex-col justify-between transition"
                    >
                      <div className="text-xs font-bold text-[#F1EDE2]">
                        3. Mark for Tomorrow
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] leading-snug mt-1">
                        Crew stays home to finish shelter · {fl.strangerName ?? 'Traveler'} searches
                        river solo
                      </div>
                    </button>
                  </div>
                </>
              )}

              {/* BEAT 5: RIVER LANTERN LEAD */}
              {firstLightChipMode === 'aftermath_lead' && (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                        <Compass className="w-3 h-3 shrink-0" />
                        <span>First Light · River Lantern Sighting</span>
                      </div>
                      <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                        {fl.missingFriendName} might see our ribbon in 8.4h. A flare takes 2.8h.
                        {' '}{watcher ? `${watcher.name} can signal for 12 rest.` : 'No rested signaler.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStoryChipCollapsed(true)}
                      aria-label="Minimize river lead prompt"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="first-light-river-mark" disabled={!riverWitness(state)}
                      onClick={() => {
                        sound.unlock();
                        actOnRiverLead(state, 'marked');
                        if (fl.riverLeadPos) {
                          jumpToTile(fl.riverLeadPos.x, fl.riverLeadPos.y);
                        }
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1 min-w-[100px]"
                    >
                      Mark River
                    </button>
                    <button
                      type="button"
                      data-testid="first-light-river-watch" disabled={!watcher}
                      onPointerDown={()=>{offeredSignaler.current=watcher?.id}}
                      onPointerCancel={()=>{offeredSignaler.current=undefined}}
                      onClick={() => {
                        sound.unlock();
                        if (!actOnRiverLead(state, 'lookout', offeredSignaler.current ?? watcher?.id))
                          showToast('The lookout changed. Review who can send the flare.',false);
                        else performSave(true);
                        offeredSignaler.current=undefined;
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex-1 min-w-[100px]"
                    >
                      Send flare
                    </button>
                    <button
                      type="button"
                      data-testid="first-light-river-focus"
                      onClick={() => {
                        sound.unlock();
                        actOnRiverLead(state, 'deferred');
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
                    >
                      Tomorrow 06:00
                    </button>
                  </div>
                </>
              )}
              {firstLightChipMode === 'river_reply' && (
                <>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 text-xs leading-snug text-[#F1EDE2]">
                      <strong className="text-[#E8AD55]">{fl.riverLeadSummary}</strong>
                      <p>“I can tend wounds here, or mark the way upriver.”</p>
                      {!riverWitness(state) && <p className="text-[#E8AD55]">Waiting for an awake crew member at camp.</p>}
                    </div>
                    <button type="button" aria-label="Decide later" onClick={() => setStoryChipCollapsed(true)}
                      className="min-w-[44px] min-h-[44px] grid place-items-center text-[#AEC0C1]"><X className="w-4 h-4"/></button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" data-testid="river-welcome" disabled={state.resources.meal < 2 || !riverWitness(state)}
                      onClick={() => endRiver('welcomed')}
                      className="flex-1 min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold px-2 disabled:opacity-50">
                      Invite {fl.missingFriendName} · Set aside 2 meals · needs a bed
                    </button>
                    <button type="button" data-testid="river-trail" disabled={!riverWitness(state)}
                      onClick={() => endRiver('trail')}
                      className="flex-1 min-h-[44px] rounded-xl rim-btn-steel text-xs px-2">
                      Send upriver · map the trail
                    </button>
                  </div>
                </>
              )}
            </section>
          )
        )}

        {/* LEVEL 1 QUICK INSPECTOR ON PORTRAIT (Stacked cleanly below Story Chip & above Tactical/Dock!) */}
        {!isWide && selectedPawn && dockTab === 'select' && !anyFullModalOpen && (
          <div className={'pointer-events-auto w-full max-w-[420px]'+(isTacticalMode?' rf-battle-person':'')}>
          <Suspense fallback={null}>
            <ColonistInspector {...inspectorActions}
              onOpenWorld={() => setWorldTab('map')}
              state={state}
              pawn={selectedPawn}
              isLandscape={false}
              onClose={() => setSelectedPawnIds([])}
              onLocate={jumpToTile}
              onOpenFullProfile={(id, tab) => setProfileModal({ pawnId: id, tab })}
              onMutate={forceUiSync}
            />
          </Suspense>
          </div>
        )}

        {/* MOVE STRUCTURE MODE BANNER */}
        {movingStructureFrom && !anyFullModalOpen && (
          <div
            data-testid="move-structure-banner"
            className="pointer-events-auto w-full max-w-xl rim-panel-warm rounded-2xl border border-[#E8AD55] px-3 py-2 shadow-2xl flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Move className="w-4 h-4 text-[#E8AD55] shrink-0" />
              <span className="font-semibold text-[#F1EDE2] leading-snug">
                Tap any open floor tile to move <strong>{movingStructureName}</strong> (keeps its history).
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMovingStructureFrom(null)}
              className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
            >
              Cancel
            </button>
          </div>
        )}

        {/* 1-TAP MAP TILE CONTEXT INSPECTOR (Indoor Shelf / Stockpile & Modular Starship Modules) */}
        {isTileContextTarget &&
          inspectedStructureTile &&
          !movingStructureFrom &&
          !anyFullModalOpen &&
          dockTab === 'select' && (
            <Suspense fallback={null}>
              <TileContextCard
                state={state}
                tx={inspectedStructureTile.x}
                ty={inspectedStructureTile.y}
                compactLandscape={compactLandscape}
                onClose={() => setInspectedStructureTile(null)}
                onMutate={forceUiSync}
                onOpenDepotLedger={() => {
                  sound.unlock();
                  sound.play('click');
                  setInspectedStructureTile(null);
                  setResearchTradeTab('overview');
                }}
                onDeconstruct={(tx, ty, title) => {
                  sound.unlock();
                  const ok = applyToolAtTile(
                    state,
                    tx,
                    ty,
                    { category: 'orders', action: 'deconstruct', confirmedStructure: true },
                    false,
                    true
                  );
                  if (ok) {
                    sound.play('click');
                    showToast(`Marked ${title} for deconstruction.`, true);
                  }
                  forceUiSync();
                }}
                onLaunchStarship={() => {
                  sound.unlock();
                  if (startShipLaunch(state)) {
                    void performSave(true);
                  }
                  forceUiSync();
                }}
                onOpenLaunchStatus={() => {
                  sound.unlock();
                  sound.play('click');
                  setInspectedStructureTile(null);
                  setLaunchOpen(true);
                }}
              />
            </Suspense>
          )}

        {/* 1-TAP OBJECT HISTORY & STRUCTURE INSPECTOR CARD (Non-blocking, above dock) */}
        {!isTileContextTarget &&
          inspectedStructure &&
          inspectedStructureTile &&
          !movingStructureFrom &&
          !anyFullModalOpen &&
          dockTab === 'select' && (() => {
            const history = inspectedStructure.history;
            const structDef = STRUCTURES[inspectedStructure.type];
            const structName = inspectedStructure.earthGrave ? 'Earthen Grave' : structDef?.name ?? inspectedStructure.type.replace(/_/g, ' ');
            const isDamaged = inspectedStructure.hp < inspectedStructure.maxHp;
            const isMovable = MOVABLE_STRUCTURE_TYPES.has(inspectedStructure.type);
            const isPowerStruct =
              inspectedStructure.type === 'solar_panel' ||
              inspectedStructure.type === 'battery' ||
              Boolean(structDef?.powerUse);
            const isBedStruct =
              inspectedStructure.type === 'bed' || inspectedStructure.type === 'med_bed';
            const bedIndoors = isBedStruct
              ? isTileIndoors(state, inspectedStructureTile.x, inspectedStructureTile.y)
              : false;
            const builderPawn = history
              ? state.pawns.find(
                  (p) =>
                    (history.builtById && p.id === history.builtById) ||
                    (history.builtByName && p.name === history.builtByName)
                )
              : undefined;
            const builderLabel = history?.builtByName ?? builderPawn?.name;
            const recentNotes = (history?.notes ?? []).slice(-2);
            const powerTag =
              inspectedStructure.type === 'solar_panel'
                ? '+420W Day'
                : inspectedStructure.type === 'battery'
                  ? '600 Wh / 320W Night'
                  : structDef?.powerUse
                    ? `-${structDef.powerUse}W Auto-Grid`
                    : null;

            return (
              <section
                data-testid="object-history-card"
                style={{maxHeight:'min(64dvh, calc(100dvh - 145px - var(--sat) - var(--sab)))',overflowY:'auto',overscrollBehavior:'contain'}}
                aria-label={`${structName} history`}
                className="pointer-events-auto w-full max-w-xl rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-2.5 shadow-2xl space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <BuildIcon type={inspectedStructure.type} className="w-4 h-4 shrink-0" />
                      <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight">
                        {structName}
                      </span>
                      {powerTag && (
                        <span className="px-1.5 py-0.5 rounded bg-[#65B5CE]/20 border border-[#65B5CE]/50 text-[#98DBEC] text-[11px] font-bold rf-nums leading-none">
                          {powerTag}
                        </span>
                      )}
                      {history?.customLabel && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/45 text-[#E8AD55] text-[11px] font-semibold leading-none">
                          {history.customLabel}
                        </span>
                      )}
                      {isDamaged && (
                        <span className="px-1.5 py-0.5 rounded bg-[#B9382F]/25 border border-[#E56358]/50 text-[#F08076] text-[11px] font-bold rf-nums leading-none">
                          HP {Math.ceil(inspectedStructure.hp)}/{inspectedStructure.maxHp}
                        </span>
                      )}
                    </div>

                    {STRUCTURES[inspectedStructure.type]?.category==='production'&&
                      (inspectedStructure.type==='irrigator'?<p className="text-sm text-[#97d9b8]">+35% total growth within five tiles. Does not stack.</p>:
                      <button className="min-h-11 px-4 rim-btn-brass rounded-lg font-bold" onClick={()=>openStation(inspectedStructure.type==='loom'?'sewing_table':inspectedStructure.type as Station)}>Work orders</button>)}
                    {(inspectedStructure.type==='stove'||inspectedStructure.type==='campfire') && (
                      <Suspense fallback={null}>
                        <KitchenOrders state={state} onChange={persistPlan}/>
                      </Suspense>
                    )}
                    {inspectedStructure.type === 'grave' && (
                      <p className="text-xs leading-snug text-[#EBC88F]">
                        {inspectedStructure.buriedEpitaph ?? (inspectedStructure.buriedName
                          ? 'In memory of ' + inspectedStructure.buriedName
                          : 'An empty grave. The crew will bring a fallen colonist here when it’s safe.')}
                      </p>
                    )}
                    {isBedStruct && (
                      <div
                        data-testid="inspected-bed-shelter-status"
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                          bedIndoors
                            ? 'bg-[#172821] border-[#71BD88]/60 text-[#71BD88]'
                            : 'bg-[#2B2016] border-[#F1A543]/70 text-[#F1A543]'
                        }`}
                      >
                        <Home className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {bedIndoors
                            ? 'Sheltered (Enclosed Room)'
                            : 'Outdoors / Unenclosed (Check walls & door!)'}
                        </span>
                      </div>
                    )}

                    {isPowerStruct && (
                      <div
                        data-testid="inspected-power-grid-info"
                        className="rounded-xl bg-[#11191C]/80 border border-[#65B5CE]/45 px-2.5 py-1.5 space-y-1"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#98DBEC] rf-nums leading-snug">
                          <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                          <span>
                            Colony Grid: Auto-linked (no distance limit) · Now {power.generated}W / -
                            {power.demand}W · Battery {power.storedWh}/{power.maxWh} Wh
                          </span>
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] leading-snug">
                          {structDef?.helpTip ?? structDef?.description}
                        </p>
                      </div>
                    )}

                    {history && (
                      <>
                        <div className="text-[11px] text-[#F1EDE2]/90">
                          {builderLabel
                            ? `Built by ${builderLabel} on Day ${history.builtDay}`
                            : `Built on Day ${history.builtDay}`}
                        </div>
                        {history.firstUserName && (
                          <div className="text-[11px] text-[#AEC0C1]">
                            First used by <span className="text-[#F1EDE2] font-semibold">{history.firstUserName}</span>
                          </div>
                        )}
                        {history.reciprocalForName && (
                          <div className="text-[11px] text-[#E8AD55] flex items-center gap-1">
                            <Heart className="w-3 h-3 shrink-0" />
                            <span>Built in gratitude for {history.reciprocalForName}</span>
                          </div>
                        )}
                        {recentNotes.length > 0 && (
                          <div className="space-y-0.5">
                            {recentNotes.map((note, idx) => (
                              <div key={idx} className="text-[11px] text-[#AEC0C1] italic leading-snug">
                                “{note}”
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    {!history && !isPowerStruct && structDef && (
                      <div className="text-[11px] text-[#AEC0C1] leading-snug">
                        {structDef.helpTip ?? structDef.description}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedStructureTile(null)}
                    aria-label="Close object history"
                    className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {(builderLabel || isDamaged || isMovable) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {builderLabel && (
                      <button
                        type="button"
                        data-testid="object-history-locate-builder"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setInspectedStructureTile(null);
                          if (builderPawn && !builderPawn.dead) {
                            setSelectedPawnIds([builderPawn.id]);
                            setActiveTool({ category: 'select' });
                            setDockTab('select');
                            if (!isPawnAway(state, builderPawn)) {
                              jumpToTile(builderPawn.x, builderPawn.y);
                            }
                          } else if (builderPawn && builderPawn.dead) {
                            setProfileModal({ pawnId: builderPawn.id });
                          } else {
                            setWorldTab('legacy');
                          }
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Locate {builderLabel}</span>
                      </button>
                    )}

                    {isDamaged && (
                      <button
                        type="button"
                        data-testid="object-history-repair"
                        onClick={() => {
                          sound.unlock();
                          const ok = repairStructureAt(
                            state,
                            inspectedStructureTile.x,
                            inspectedStructureTile.y
                          );
                          if (ok) {
                            showToast(`Repaired ${structName}.`, true);
                          } else {
                            showToast(`Need materials or a builder to repair ${structName}.`, false);
                          }
                          forceUiSync();
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] hover:bg-[#71BD88]/30 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span>Repair</span>
                      </button>
                    )}

                    {isMovable && (
                      <button
                        type="button"
                        data-testid="object-history-move"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setMovingStructureFrom(inspectedStructureTile);
                          setInspectedStructureTile(null);
                          setSelectedPawnIds([]);
                          setActiveTool({ category: 'select' });
                          setDockTab('select');
                        }}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Move className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                        <span>Move</span>
                      </button>
                    )}

                    {isDamaged && (
                      <button
                        type="button"
                        data-testid="object-history-leave"
                        onClick={() => setInspectedStructureTile(null)}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
                      >
                        Leave
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })()}

        {/* HIGH-PRIORITY CRITICAL TRIAGE BANNER (Always wins screen priority over routine banners) */}
        {criticalTriage && !anyFullModalOpen && (
          <Suspense fallback={null}>
            <RescueBanner state={state} info={criticalTriage} refresh={forceUiSync} toast={showToast}
              narrow={isInspectorOpenInLandscape}
              others={downedColonists.filter(p => p.id !== criticalTriage.patientId)}
              locate={p => { jumpToTile(p.x, p.y); setSelectedPawnIds([p.id]); }} />
          </Suspense>
        )}

        {/* Fallback critical blood loss alert only if criticalTriage did not fire */}
        {!criticalTriage && critical && !anyFullModalOpen && (
          <div
            role="alert"
            className={`pointer-events-auto flex gap-2 items-center rounded-xl bg-[#421C22] border border-[#F08076] text-white text-xs px-2 py-1 ${
              isInspectorOpenInLandscape ? 'self-start max-w-[calc(100%-344px)]' : 'max-w-full'
            }`}
          >
            <button type="button" className="min-h-[44px] px-2 text-left font-bold"
              onClick={() => { jumpToTile(critical.x, critical.y); setProfileModal({ pawnId: critical.id, tab: 'health' }); }}>
              {critical.name} · {Math.ceil(critical.hp)} HP · Bleeding
            </button>
            <button type="button" className="min-h-[44px] px-3 rounded-lg rim-btn-brass font-bold disabled:opacity-70"
              disabled={!canApplyAidNow(state, critical) || state.resources.medicine < 1}
              onClick={() => { if (useFieldMedkit(state, critical.id)) forceUiSync(); }}>
              {state.resources.medicine < 1 ? 'No medicine' : canApplyAidNow(state, critical) ? 'Medkit · 1' : 'Resume for aid'}
            </button>
          </div>
        )}

        {/* POST-RAID AFTERMATH PROPOSAL CHIP (Suppressed while criticalTriage is active) */}
        {activePostRaidProposal && !criticalTriage && !anyFullModalOpen && (
          <section
            data-testid="post-raid-proposal-chip"
            aria-label="Post-raid proposal"
            className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55] px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
              isInspectorOpenInLandscape ? 'self-start max-w-[calc(100%-344px)]' : 'max-w-xl'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1">
                  <Shield className="w-3 h-3 shrink-0" />
                  <span>Post-Raid Proposal · {activePostRaidProposal.proposerName}</span>
                </div>
                <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                  {activePostRaidProposal.issueSummary}
                </p>
              </div>
              {activePostRaidProposal.focusX !== undefined &&
                activePostRaidProposal.focusY !== undefined && (
                  <button
                    type="button"
                    onClick={() =>
                      jumpToTile(activePostRaidProposal.focusX!, activePostRaidProposal.focusY!)
                    }
                    aria-label="Locate raid aftermath area"
                    className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#E8AD55] hover:bg-white/10 shrink-0"
                  >
                    <MapPin className="w-4 h-4" />
                  </button>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="post-raid-reinforce"
                onClick={() => {
                  sound.unlock();
                  const msg = resolvePostRaidProposal(state, 'reinforce');
                  showToast(msg, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1 min-w-[130px] rf-nums"
              >
                Reinforce ({activePostRaidProposal.reinforceCostSteel} Steel)
              </button>
              <button
                type="button"
                data-testid="post-raid-triage"
                onClick={() => {
                  sound.unlock();
                  const msg = resolvePostRaidProposal(state, 'triage');
                  showToast(msg, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold flex-1 min-w-[130px] rf-nums"
              >
                Medical Care ({activePostRaidProposal.medicalCostMeds} Med)
              </button>
              <button
                type="button"
                data-testid="post-raid-ignore"
                onClick={() => {
                  sound.unlock();
                  const msg = resolvePostRaidProposal(state, 'ignore');
                  showToast(msg, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
              >
                Hold Stock
              </button>
            </div>
          </section>
        )}

        {/* EARLY STORY PROTOTYPES DECISION CARD (At most one compact non-blocking card; deferred during crises/modals) */}
        {activeStoryPrototypeCard === 'bed_jacket' && bedJacketPrompt && (
          <section
            data-testid="story-prototype-bed-jacket-card"
            aria-label="Jacket on Empty Bed"
            className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/85 shadow-2xl space-y-2 text-xs ${
              isLandscape
                ? 'max-w-[min(42rem,calc(100vw-112px))] px-3 pt-2 pb-3.5 max-h-[195px] overflow-y-auto'
                : 'max-w-xl px-3 py-2.5'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/40"
                    style={{ backgroundColor: bedJacketPrompt.clothColor || '#b86c25' }}
                    aria-hidden="true"
                  />
                  <span>Jacket on Empty Bed</span>
                </div>
                <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                  <strong>{bedJacketPrompt.placedByName}</strong> folded{' '}
                  <strong>{bedJacketPrompt.explorerName}</strong>&apos;s jacket across this empty bed.{' '}
                  <strong>{bedJacketPrompt.occupantName || 'An injured settler'}</strong> needs a place to rest now.
                </p>
              </div>
              <button
                type="button"
                onClick={() => jumpToTile(bedJacketPrompt.bedX, bedJacketPrompt.bedY)}
                aria-label="Locate reserved bed"
                className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#E8AD55] hover:bg-white/10 shrink-0"
              >
                <MapPin className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="bed-jacket-yield"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  const res: unknown = resolveBedJacketChoice(state, 'yield_to_victim');
                  const toastText =
                    typeof res === 'string' && res.trim().length > 0
                      ? res
                      : state.storyPrototypes?.bedJacket?.outcome ||
                        `${bedJacketPrompt.explorerName}'s jacket was set aside.`;
                  showToast(toastText, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1 min-w-[140px]"
              >
                Yield Bed (Move Jacket)
              </button>
              <button
                type="button"
                data-testid="bed-jacket-keep"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  const res: unknown = resolveBedJacketChoice(state, 'keep_reserved');
                  if (typeof res === 'string' && res.trim().length > 0) {
                    showToast(res, true);
                  }
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold flex-1 min-w-[130px] text-[#F1EDE2]"
              >
                Keep Bed Reserved
              </button>
            </div>
          </section>
        )}

        {activeStoryPrototypeCard === 'off_beat_signal' && offBeatSignalPrompt && (
          <section
            data-testid="story-prototype-offbeat-signal-card"
            aria-label="Off-Beat River Signal"
            className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#65B5CE]/85 shadow-2xl space-y-2 text-xs ${
              isLandscape
                ? 'max-w-[min(42rem,calc(100vw-112px))] px-3 pt-2 pb-3.5 max-h-[195px] overflow-y-auto'
                : 'max-w-xl px-3 py-2.5'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#65B5CE] flex items-center gap-1">
                  <Radio className="w-3 h-3 shrink-0" />
                  <span>Off-Beat River Signal</span>
                </div>
                <p className="text-xs font-semibold text-[#F1EDE2] mt-0.5 leading-snug">
                  Your lantern received a river reply one beat late from the far bank.
                  {offBeatSignalPrompt.recognizedByName && (
                    <>
                      {' '}
                      <strong className="text-[#E8AD55]">{offBeatSignalPrompt.recognizedByName}</strong>{' '}
                      recognizes the cadence from upstream.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => jumpToTile(offBeatSignalPrompt.sourceX, offBeatSignalPrompt.sourceY)}
                aria-label="Locate river signal"
                className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#65B5CE] hover:bg-white/10 shrink-0"
              >
                <MapPin className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="offbeat-signal-scout" disabled={!effectiveScout}
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  const res: unknown = resolveOffBeatSignalChoice(state, 'send_scout', effectiveScout?.id);
                  const toastText =
                    typeof res === 'string' && res.trim().length > 0
                      ? res
                      : state.storyPrototypes?.offBeatSignal?.outcome ||
                        'A scout is heading toward the river bank signal.';
                  showToast(toastText, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1 min-w-[100px]"
              >
                {effectiveScout ? `Send ${effectiveScout.name} to Scout` : 'No able scout'}
              </button>
              <button
                type="button"
                data-testid="offbeat-signal-watch"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  const res: unknown = resolveOffBeatSignalChoice(state, 'watch_dawn');
                  const toastText =
                    typeof res === 'string' && res.trim().length > 0
                      ? res
                      : state.storyPrototypes?.offBeatSignal?.outcome ||
                        'Watch set for first light along the river.';
                  showToast(toastText, true);
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold flex-1 min-w-[112px] text-[#F1EDE2]"
              >
                Watch at Dawn
              </button>
              <button
                type="button"
                data-testid="offbeat-signal-shutter"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  const res: unknown = resolveOffBeatSignalChoice(state, 'shutter_lantern');
                  if (typeof res === 'string' && res.trim().length > 0) {
                    showToast(res, true);
                  }
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
              >
                Shutter Lantern
              </button>
            </div>
          </section>
        )}

        {/* RECIPROCITY OFFER CHIP (Compact 1-line warm chip, suppressed while criticalTriage is active) */}
        {pendingReciprocityOffer && !activeStoryPrototypeCard && !firstLightChipMode && !activePostRaidProposal && !criticalTriage && !anyFullModalOpen && (
          <div
            data-testid="reciprocity-offer-chip"
            className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-1.5 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs ${
              isInspectorOpenInLandscape ? 'self-start max-w-[calc(100%-344px)]' : 'max-w-xl'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Heart className="w-4 h-4 text-[#E8AD55] shrink-0" />
              <span className="text-[#F1EDE2] font-semibold leading-snug">
                {pendingReciprocityOffer.reason}
              </span>
              {(pendingReciprocityOffer.costWood ?? 0) > 0 && (
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#26363B] border border-[#E8AD55]/40 text-[#E8AD55] text-[11px] font-bold rf-nums">
                  {pendingReciprocityOffer.costWood} Wood
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="reciprocity-accept"
                onClick={() => {
                  sound.unlock();
                  const ok = respondToReciprocityOffer(state, pendingReciprocityOffer.id, 'accept');
                  if (ok) {
                    showToast(`${pendingReciprocityOffer.helperName} stepped in to help.`, true);
                  } else {
                    showToast('Needs or supplies changed. Check the plan again.', false);
                  }
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold"
              >
                Accept
              </button>
              <button
                type="button"
                data-testid="reciprocity-defer"
                onClick={() => {
                  sound.unlock();
                  respondToReciprocityOffer(state, pendingReciprocityOffer.id, 'defer');
                  forceUiSync();
                }}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold text-[#AEC0C1]"
              >
                Later
              </button>
            </div>
          </div>
        )}

        {isTacticalMode && !hideTacticalForDrawer && !anyFullModalOpen && !criticalTriage && !critical && (
          <Suspense fallback={null}>
            <DefenseCard state={state} refresh={forceUiSync} narrow={isInspectorOpenInLandscape} />
          </Suspense>
        )}
        {/* TACTICAL RAID MODE BAR */}
        {isTacticalMode && canMobilize && !hideTacticalForDrawer && !anyFullModalOpen && (
          <Suspense fallback={null}>
            <CombatOrders state={state} refresh={forceUiSync} toast={showToast} reserve={!criticalTriage?.release}
              narrow={isInspectorOpenInLandscape} isLandscape={isLandscape} select={setSelectedPawnIds} resume={handleSetSpeed}/>
          </Suspense>
        )}

        {/* LIVE AI MIND & COLONY DRAMA RIBBON (lazy-loaded, non-blocking, zero-nag) */}
        {(() => {
          if (anyFullModalOpen || state.gameOver || state.victory) return null;
          const canShowRibbonPill =
            !firstLightChipMode &&
            !selectedPawn &&
            !inspectedStructure &&
            !showCamp &&
            !showPlan &&
            !isTacticalMode &&
            !criticalTriage &&
            !critical &&
            dockTab === 'select';
          if (!liveDramaOpen && !canShowRibbonPill) return null;
          return (
            <Suspense fallback={null}>
              <LiveDramaRibbon
                state={state}
                drawerOpen={liveDramaOpen}
                onDrawerOpenChange={setLiveDramaOpen}
                showPill={canShowRibbonPill}
                compact={isExtraNarrow}
                isLandscape={isLandscape}
                avoidMinimap={showMinimap}
                onFocusEntry={(entry) => {
                  if (entry.focusX !== undefined && entry.focusY !== undefined) {
                    jumpToTile(Math.floor(entry.focusX), Math.floor(entry.focusY));
                  } else if (entry.actorId) {
                    const p = state.pawns.find((c) => c.id === entry.actorId && !c.dead && isAtCamp(c));
                    if (p) jumpToTile(Math.floor(p.x), Math.floor(p.y));
                  }
                }}
                onOpenCouncil={() => {
                  setLiveDramaOpen(false);
                  setSettingsOpen('ai');
                }}
                onOpenSociety={() => {
                  setLiveDramaOpen(false);
                  setWorldTab('society');
                }}
              />
            </Suspense>
          );
        })()}

        {/* FLOATING TOP-LEFT ACTION PILLS (Undo + Quick Pan/Select) & BUILD STRUCTURE INFO CARD */}
        {(() => {
          const activeQuickFilterGroup =
            dockTab === 'build' && buildQuickFilter !== 'all'
              ? buildQuickFilterGroups.find((g) => g.id === buildQuickFilter) ?? null
              : null;
          const useFilterGuide = Boolean(activeQuickFilterGroup && buildFilterGuideActive);
          const inspectedType = useFilterGuide
            ? activeQuickFilterGroup!.structures[0]
            : lockedPreview ?? (activeTool.category === 'build' ? activeTool.structure : null);
          const activeBuildDef = dockTab === 'build' && inspectedType ? STRUCTURES[inspectedType] : null;
          const placementGuide =
            dockTab === 'build'
              ? useFilterGuide
                ? buildWave59FilterPlacementGuide(buildQuickFilter, state)
                : inspectedType
                  ? buildWave54PlacementGuide(inspectedType, state)
                  : null
              : null;
          const requiredTech = !useFilterGuide && lockedPreview && TECH_TREE.find(t => t.id === activeBuildDef?.requiresTech);
          const showBuildInfo = Boolean(activeBuildDef && !buildInfoDismissed && !anyFullModalOpen);
          const showFloatingPills = (undoCount > 0 || isPlacementOrOrderTool) && !anyFullModalOpen;
          if (!showFloatingPills && !showBuildInfo) return null;

          const isPowerItem = Boolean(
            activeBuildDef &&
              (placementGuide?.isPowerRelated ||
                (!useFilterGuide &&
                  (activeBuildDef.id === 'solar_panel' ||
                    activeBuildDef.id === 'battery' ||
                    activeBuildDef.category === 'power' ||
                    activeBuildDef.powerGen ||
                    activeBuildDef.powerUse)))
          );
          const isBedItem = Boolean(
            !useFilterGuide && activeBuildDef && (activeBuildDef.id === 'bed' || activeBuildDef.id === 'med_bed')
          );
          const powerTag = placementGuide?.wattageBadge ?? (activeBuildDef
            ? activeBuildDef.id === 'solar_panel'
              ? '+420W Day'
              : activeBuildDef.id === 'battery'
                ? '600 Wh / 320W Night'
                : activeBuildDef.powerGen
                  ? `+${activeBuildDef.powerGen.toLocaleString('en-US')}W Grid`
                  : activeBuildDef.powerUse
                    ? `-${activeBuildDef.powerUse}W Auto-Grid`
                    : null
            : null);

          return (
            <div
              data-testid="floating-action-row"
              data-build-lane={compactLandscapeBuildOpen ? 'compact-landscape' : undefined}
              className={`rf-floating-action-row ${compactLandscapeBuildOpen ? 'rf-floating-action-row--build' : ''} w-full flex ${
                compactLandscapeBuildOpen
                  ? 'self-start w-[min(720px,calc(100%-68px))] max-w-[calc(100%-68px)] mr-[68px] flex-row items-end gap-2'
                  : shortLandscape
                    ? 'max-w-none flex-row items-end gap-2 pl-[160px] pr-[calc(max(10px,env(safe-area-inset-right,0px),var(--rf-feedback))+54px)]'
                    : 'max-w-3xl flex-col gap-1.5'
              }`}
            >
              {showFloatingPills && (
                <div
                  data-testid="floating-action-pills"
                  className={`rf-floating-action-pills pointer-events-auto self-start flex items-center gap-1.5 shrink-0 max-w-full ${
                    compactLandscapeBuildOpen ? 'flex-nowrap' : 'flex-wrap'
                  }`}
                >
                  {undoCount > 0 && (
                    <button
                      type="button"
                      data-testid="floating-undo-btn"
                      onClick={() => {
                        sound.unlock();
                        const n = undoLastBuildBatch(state);
                        if (n > 0) {
                          sound.play('click');
                          showToast(`Undid ${n} blueprint${n > 1 ? 's' : ''} (100% refunded)`, true);
                          forceUiSync();
                        }
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#1C282D]/95 hover:bg-[#26363B] border-2 border-[#E8AD55] text-[#F1EDE2] text-xs font-extrabold flex items-center gap-1.5 shadow-xl active:scale-[0.97] transition shrink-0 whitespace-nowrap"
                      title="Undo last build batch with 100% resource refund"
                    >
                      <Undo2 className="w-4 h-4 text-[#E8AD55] shrink-0" />
                      <span className="rf-nums">Undo ({undoCount})</span>
                    </button>
                  )}
                  {isPlacementOrOrderTool && (
                    <button
                      type="button"
                      data-testid="quick-pan-select-btn"
                      onClick={() => handleSelectTool({ category: 'select' }, 'select')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#1C282D]/95 hover:bg-[#26363B] border border-[#65B5CE]/85 text-[#F1EDE2] text-xs font-bold flex items-center gap-1.5 shadow-xl active:scale-[0.97] transition shrink-0 whitespace-nowrap"
                      title="Return to Pan / Select mode"
                    >
                      <Hand className="w-4 h-4 text-[#65B5CE] shrink-0" />
                      <span>Pan / Select</span>
                    </button>
                  )}
                </div>
              )}

              {showBuildInfo && activeBuildDef && (
                <div
                  data-testid="build-structure-info"
                  data-portrait-clearance={!compactLandscape && !isWide ? 'side-rail-safe' : undefined}
                  className={`pointer-events-auto rim-panel-warm rounded-xl border border-[#E8AD55]/75 shadow-2xl text-xs ${
                    compactLandscape
                      ? 'flex-1 min-w-0 px-2.5 py-1.5 space-y-0.5'
                      : !isWide
                        ? 'self-start w-full max-w-[calc(100vw-68px)] px-3 py-2 space-y-1.5'
                        : 'w-full px-3 py-2 space-y-1.5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <BuildIcon type={activeBuildDef.id} className="w-4 h-4 shrink-0" />
                        <span className="rim-display text-[13px] font-bold text-[#F1EDE2] leading-tight">
                          {placementGuide?.title ?? activeBuildDef.name}
                        </span>
                        {powerTag && (
                          <span className="px-1.5 py-0.5 rounded bg-[#65B5CE]/20 border border-[#65B5CE]/50 text-[#98DBEC] text-[10px] font-bold rf-nums leading-none">
                            {powerTag}
                          </span>
                        )}
                        {requiredTech && (
                          <span className="text-[#D4BFF8] font-bold">
                            {state.research.unlocked[requiredTech.id] ? 'Unlocked · Tap to select' : `Requires ${requiredTech.name}`}
                          </span>
                        )}
                      </div>
                      {placementGuide ? (
                        <div
                          data-testid="wave54-placement-guide-banner"
                          className={`min-w-0 break-words space-y-0.5 text-[11px] leading-snug ${
                            compactLandscape && !lockedPreview ? 'line-clamp-1' : ''
                          }`}
                        >
                          <p className="min-w-0 break-words text-[#F1EDE2]/95 font-medium">
                            {placementGuide.headline}
                          </p>
                          {!compactLandscape && (
                            <p className="min-w-0 break-words text-[#AEC0C1]">
                              {placementGuide.placementTip}
                            </p>
                          )}
                          {!compactLandscape && !isPowerItem && placementGuide.liveStatusNote && (
                            <p className="min-w-0 break-words text-[#E8AD55] font-semibold">
                              {placementGuide.liveStatusNote}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p
                          className={`text-[11px] text-[#F1EDE2]/90 leading-snug min-w-0 break-words ${
                            compactLandscape && !lockedPreview ? 'line-clamp-1' : ''
                          }`}
                        >
                          {activeBuildDef.helpTip ?? activeBuildDef.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setBuildInfoDismissed(true)}
                      aria-label="Hide structure info"
                      data-testid="dismiss-build-info-btn"
                      className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1.5 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {isPowerItem && !(compactLandscape && lockedPreview) && (
                    <div
                      data-testid="build-power-grid-badge"
                      className="rounded-lg bg-[#11191C]/80 border border-[#65B5CE]/40 px-2 py-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#98DBEC] rf-nums leading-snug min-w-0"
                    >
                      <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                      <span className={compactLandscape ? 'truncate' : 'min-w-0 break-words'}>
                        Colony Grid: Now {power.generated}W / -
                        {power.demand}W · Battery {power.storedWh}/{power.maxWh} Wh
                      </span>
                    </div>
                  )}

                  {isBedItem && exposedBeds > 0 && exposedBedCoords[0] && (
                    <div className="rounded-lg bg-[#2B2016]/90 border border-[#F1A543]/55 px-2.5 py-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#F1A543] font-semibold leading-snug">
                        {exposedBeds} bed{exposedBeds > 1 ? 's' : ''} outdoors — enclose with walls &amp; door
                      </span>
                      <button
                        type="button"
                        onClick={() => jumpToTile(exposedBedCoords[0].x, exposedBedCoords[0].y)}
                        className="min-h-[44px] px-2.5 rounded-lg rim-btn-brass text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Locate</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* CONTEXTUAL SUB-BAR: ORDERS */}
        {dockTab === 'orders' && (
          <div className="zone-orders rim-panel shadow-xl pointer-events-auto" role="group" aria-label="Orders and zones">
            {([
              { label:'Chop', icon:Axe, tool:{category:'orders',action:'chop'} },
              { label:'Mine', icon:Pickaxe, tool:{category:'orders',action:'mine'} },
              { label:'Harvest', icon:Sprout, tool:{category:'orders',action:'harvest'} },
              { label:'Hunt', icon:Crosshair, tool:{category:'orders',action:'hunt'} },
              { label:'Cancel', icon:RotateCcw, tool:{category:'orders',action:'cancel'} },
              { label:'Grow Zone', icon:Layers, tool:{category:'zones',zone:'grow'} },
              { label:'Stockpile', icon:Warehouse, tool:{category:'zones',zone:'stockpile'} },
              { label:'Clear Zone', icon:Eraser, tool:{category:'zones',zone:'clear'} },
              { label:'Deconstruct', icon:Trash2, tool:{category:'orders',action:'deconstruct'} },
            ] as const).map(({label,icon:Icon,tool})=>{
              const selected=activeTool.category==='zones' && tool.category==='zones'
                ? activeTool.zone===tool.zone : JSON.stringify(activeTool)===JSON.stringify(tool);
              const resizing=selected && activeTool.category==='zones' && activeTool.resize;
              const crop=selected && !resizing && activeTool.category==='zones' && activeTool.zone==='grow' ? activeTool.crop??'rice' : null;
              return <button key={label} type="button" aria-pressed={selected}
                aria-label={crop?'Choose a crop · '+crops[crop].name:undefined}
                onClick={()=>crop?setZoneReview({mode:'crop',points:[],crop}):handleSelectTool(tool,'orders')}>
                <Icon aria-hidden/><span>{resizing ? activeTool.zone==='clear'?'Trim':'Expand' : crop?crops[crop].name+' ▾':label}</span>
              </button>;
            })}
            <Suspense fallback={null}>
              <ZoneUndo state={state} complete={finishZoneEdit}/>
            </Suspense>
          </div>
        )}

        {/* CONTEXTUAL SUB-BAR: BUILD (Categorized, Wave 54 Quick-Filters, Unambiguous Cost Icons & Prefabs) */}
        {dockTab === 'build' && (
          <div
            data-testid="build-palette"
            className={`rf-build-palette pointer-events-auto rim-panel rounded-xl shadow-xl ${
              compactLandscape
                ? 'self-start w-[min(720px,calc(100%-68px))] max-w-[calc(100%-68px)] mr-[68px] p-1.5 space-y-1'
                : 'w-full max-w-3xl p-2 space-y-1.5'
            }`}
          >
            {(() => {
              const buildCategories = [
                { id: 'structure', label: 'Walls & Floors' },
                { id: 'production', label: 'Production' },
                { id: 'furniture', label: 'Shelter & Living' },
                { id: 'defense', label: 'Defense' },
                { id: 'power', label: 'Power & Tech' },
                { id: 'prefab', label: 'Room Prefabs' },
              ] as const;

              const renderQuickFilterButtons = () =>
                buildQuickFilterGroups.map((group) => {
                  const isActive = buildQuickFilter === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      data-testid={`wave54-build-filter-${group.id}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        setBuildQuickFilter(group.id);
                        if (group.id !== 'all') {
                          if (buildCat === 'prefab') {
                            setBuildCat(group.id === 'power' ? 'power' : group.id === 'defense' ? 'defense' : 'structure');
                          }
                          setBuildFilterGuideActive(true);
                          setBuildInfoDismissed(false);
                        } else {
                          setBuildFilterGuideActive(false);
                        }
                        setLockedPreview(null);
                      }}
                      className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center px-2.5 rounded-lg text-xs font-bold shrink-0 whitespace-nowrap border transition ${
                        isActive
                          ? 'bg-[#65B5CE]/25 text-[#98DBEC] border-[#65B5CE]'
                          : 'bg-[#1C282D]/85 text-[#AEC0C1] border-[#3E5056]/60 hover:text-[#F1EDE2]'
                      }`}
                    >
                      {group.label}
                    </button>
                  );
                });

              const renderCategoryButtons = () =>
                buildCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setBuildQuickFilter('all');
                      setBuildFilterGuideActive(false);
                      setBuildCat(cat.id);
                      setLockedPreview(null);
                      setBuildInfoDismissed(true);
                    }}
                    className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center px-2.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap border transition ${
                      buildQuickFilter === 'all' && buildCat === cat.id
                        ? 'bg-[#E8AD55]/20 text-[#E8AD55] border-[#E8AD55]'
                        : 'bg-[#26363B]/70 text-[#AEC0C1] border-transparent hover:text-[#F1EDE2]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ));

              if (compactLandscape) {
                return (
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <div
                      data-testid="wave54-build-quick-filters"
                      role="group"
                      aria-label="Quick build filters"
                      className="flex items-center gap-1 shrink-0"
                    >
                      {renderQuickFilterButtons()}
                    </div>
                    {buildQuickFilter === 'all' && (
                      <>
                        <span aria-hidden="true" className="w-px h-6 bg-[#3E5056]/80 shrink-0 mx-0.5" />
                        {renderCategoryButtons()}
                      </>
                    )}
                  </div>
                );
              }

              return (
                <>
                  <div
                    data-testid="wave54-build-quick-filters"
                    role="group"
                    aria-label="Quick build filters"
                    className="flex items-center gap-1 overflow-x-auto no-scrollbar"
                  >
                    {renderQuickFilterButtons()}
                  </div>
                  {buildQuickFilter === 'all' && (
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                      {renderCategoryButtons()}
                    </div>
                  )}
                </>
              );
            })()}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {buildQuickFilter === 'all' && buildCat === 'production' && (
                <button
                  type="button"
                  className="shrink-0 min-h-[56px] px-3 text-sm font-bold rounded-xl rim-btn-brass"
                  onClick={() => openStation('sewing_table')}
                >
                  Work orders
                </button>
              )}
              {buildQuickFilter === 'all' && buildCat === 'prefab'
                ? ROOM_PREFABS.map((pf) => {
                    const isAct = activeTool.category === 'prefab' && activeTool.prefab === pf.id;
                    const cost = prefabCost(pf);
                    return (
                      <button
                        key={pf.id}
                        type="button"
                        onClick={() => {
                          handleSelectTool({ category: 'prefab', prefab: pf.id }, 'build');
                          const shortage = (Object.entries(cost) as Array<[ResourceType, number]>).find(
                            ([res, req]) => Math.floor(state.resources[res] ?? 0) < (req ?? 0)
                          );
                          if (shortage) {
                            const [res, req] = shortage;
                            const have = Math.floor(state.resources[res] ?? 0);
                            showToast(
                              `Need ${req} ${RESOURCE_META[res]?.label ?? res} (have ${have}) for ${pf.shortName}.`,
                              false
                            );
                          }
                        }}
                        className={`min-h-[54px] px-3 py-1.5 rounded-xl border text-left shrink-0 transition ${
                          isAct
                            ? 'bg-[#E8AD55]/25 border-[#E8AD55] text-[#F1EDE2]'
                            : 'bg-[#26363B] border-[#3E5056]/80 text-[#F1EDE2] hover:border-[#AEC0C1]'
                        }`}
                      >
                        <div className="text-xs font-bold">{pf.shortName}</div>
                        <div className="text-[11px] text-[#AEC0C1]">
                          {pf.width}×{pf.height}
                        </div>
                        <ResourceCostPills cost={cost} available={state.resources} compact />
                      </button>
                    );
                  })
                : filteredBuildStructures.map((st: StructureType) => {
                    const def = STRUCTURES[st];
                    const locked = Boolean(def.requiresTech && !state.research.unlocked[def.requiresTech]);
                    const lockedTechName = def.requiresTech
                      ? TECH_TREE.find((t) => t.id === def.requiresTech)?.name ?? 'Research'
                      : null;
                    const isAct = activeTool.category === 'build' && activeTool.structure === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-label={locked ? `${def.name} locked · View requirements` : undefined}
                        onClick={() => handleSelectTool({ category: 'build', structure: st }, 'build')}
                        title={locked ? `Requires ${lockedTechName}` : def.description}
                        className={`min-h-[56px] px-2.5 py-1.5 rounded-xl border flex flex-col items-start gap-1 shrink-0 transition ${
                          locked
                            ? 'bg-[#11191C]/70 border-[#A799D6]/50 text-[#D7D3E8]'
                            : isAct
                              ? 'bg-[#E8AD55]/25 border-[#E8AD55] text-[#F1EDE2]'
                              : 'bg-[#26363B] border-[#3E5056]/80 text-[#F1EDE2] hover:border-[#AEC0C1]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          <BuildIcon type={st} className="w-4 h-4" />
                          <span>{def.shortName}</span>
                          {locked && <span className="text-[11px] text-[#A799D6]">Locked</span>}
                        </div>
                        <ResourceCostPills cost={def.cost} available={state.resources} compact />
                      </button>
                    );
                  })}
            </div>
            {buildQuickFilter === 'all' && buildCat === 'prefab' && (
              <p className="px-2 text-xs text-[#eec380]">{neighborhoodStatus(state)}</p>
            )}
          </div>
        )}

        {/* PRIMARY 5-TAB THUMB DOCK (>=48px touch targets) */}
        <nav
          aria-label="Main game controls"
          className="pointer-events-auto w-full max-w-xl rim-panel rounded-2xl p-1.5 shadow-2xl grid grid-cols-5 gap-1.5"
        >
          {(
            [
              {
                id: 'select',
                label: 'Select',
                icon: MousePointer2,
                onClick: () => handleSelectTool({ category: 'select' }, 'select'),
              },
              {
                id: 'orders',
                label: 'Orders',
                icon: Axe,
                onClick: () => {
                  if (dockTab === 'orders') {
                    handleSelectTool({ category: 'select' }, 'select');
                  } else {
                    handleSelectTool({ category: 'orders', action: 'chop' }, 'orders');
                  }
                },
              },
              {
                id: 'build',
                label: 'Build',
                icon: Hammer,
                onClick: () => {
                  if (dockTab === 'build') {
                    handleSelectTool({ category: 'select' }, 'select');
                  } else {
                    handleSelectTool({ category: 'build', structure: 'wood_wall' }, 'build');
                  }
                },
              },
              {
                id: 'colony',
                label: 'Colony',
                icon: Users,
                onClick: () => setResearchTradeTab('overview'),
              },
              {
                id: 'more',
                label: 'More',
                icon: MoreHorizontal,
                onClick: () => setMoreOpen((v) => !v),
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active =
              (item.id === 'more' && moreOpen) ||
              (item.id === 'colony' && researchTradeTab !== null) ||
              (item.id !== 'more' && item.id !== 'colony' && dockTab === item.id);
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`dock-${item.id}`}
                onClick={item.onClick}
                className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition border ${
                  active
                    ? 'bg-[#E8AD55] text-[#11191C] border-[#F6CA80] shadow'
                    : 'bg-[#26363B]/80 text-[#AEC0C1] border-transparent hover:text-[#F1EDE2] hover:bg-[#304349]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      </>}
      {/* MORE DRAWER (Tech, Trade, World Map, Politics, Guide, Settings, Debug Raid with Confirm) */}
      {moreOpen && (
        <div className="rf-modal-frame fixed inset-0 z-40 bg-black/60 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-md rim-panel rounded-2xl p-4 shadow-2xl space-y-3 max-h-[88dvh] overflow-y-auto">
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 px-4 py-2 bg-[#1C282D] flex items-center justify-between gap-2 border-b border-white/10">
              <h2 className="rim-display text-lg font-bold text-[#E8AD55] tracking-wide">
                COMMAND DECK
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setRaidConfirmOpen(false);
                }}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#26363B] flex items-center justify-center text-[#AEC0C1]"
                aria-label="Close command deck"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setResearchTradeTab('research');
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <FlaskConical className="w-4 h-4 text-[#A799D6]" />
                <span>Tech Research</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setResearchTradeTab('trade');
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <Coins className="w-4 h-4 text-[#E8AD55]" />
                <span>Trade Caravan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setWorldTab('map');
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <Globe className="w-4 h-4 text-[#65B5CE]" />
                <span>Drift-7 World Map</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setWorldTab('politics');
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#71BD88]" />
                <span>Edicts & Echoes</span>
              </button>
              <button type="button" onClick={()=>{setMoreOpen(false); setWorldTab('society')}}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold">
                <Users className="w-4 h-4 text-[#E8AD55]" />
                <span>Society</span>
              </button>
              <button type="button" onClick={()=>{setMoreOpen(false);setWorldTab('stories')}}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold">
                <StoryBook className="w-4 h-4 text-[#E8AD55]"/><span>Camp stories</span>
              </button>
              <button type="button" onClick={()=>{setMoreOpen(false);setSettingsOpen('ai')}}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold">
                <SlidersHorizontal className="w-4 h-4 text-[#71BD88]" />
                <span>Colony AI</span>
              </button>
              <button type="button" onClick={()=>{setMoreOpen(false);openStation('sewing_table')}} className="min-h-[48px] px-3 rounded-xl rim-btn-steel text-xs font-bold">Work orders</button>
              <button type="button" onClick={()=>{setMoreOpen(false);setSettingsOpen('release')}} className="min-h-[48px] px-3 rounded-xl rim-btn-steel text-xs font-bold">What's new · 1.3</button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setGuideOpen(true);
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <BookOpen className="w-4 h-4 text-[#E8AD55]" />
                <span>Survival Guide</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setSettingsOpen(true);
                }}
                className="min-h-[48px] px-3 rounded-xl rim-btn-steel flex items-center gap-2 text-xs font-bold"
              >
                <Settings className="w-4 h-4 text-[#AEC0C1]" />
                <span>Settings & Perf</span>
              </button>
              <button
                type="button"
                data-testid="more-story-card-btn"
                onClick={() => {
                  sound.unlock();
                  sound.play('click');
                  setMoreOpen(false);
                  setStoryCardOpen(true);
                }}
                className="col-span-2 min-h-[48px] px-3 rounded-xl rim-btn-brass flex items-center justify-center gap-2 text-xs font-bold"
              >
                <ScrollText className="w-4 h-4 shrink-0" />
                <span>Story &amp; Saga Card</span>
              </button>
              {canOfferHearthside(state).allowed && (
                <button
                  type="button"
                  data-testid="more-hearthside-btn"
                  onClick={() => {
                    sound.unlock();
                    sound.play('click');
                    setMoreOpen(false);
                    setHearthsideOpen(true);
                  }}
                  className="col-span-2 min-h-[44px] px-3 rounded-xl rim-btn-steel flex items-center justify-center gap-2 text-xs font-semibold text-[#D4E0E0]"
                >
                  <Sparkles className="w-4 h-4 text-[#E8AD55] shrink-0" />
                  <span>Hearthside Decor Preview (Cosmetic Only)</span>
                </button>
              )}
            </div>

            {/* Synced Primary Objective Summary (matches Home, HUD & Guide) */}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                if (state.autonomy) openPlans();
                else setGuideOpen(true);
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#11191C]/80 border border-[#E8AD55]/45 hover:border-[#E8AD55] p-2.5 text-left flex items-center justify-between gap-2 transition"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E8AD55]">
                  Primary Objective
                </div>
                <div className="text-xs font-semibold text-[#F1EDE2] truncate">
                  {milestone.label}
                </div>
              </div>
              <span className="rf-nums text-xs font-bold text-[#E8AD55] shrink-0">
                {milestone.done}/{milestone.total}
              </span>
            </button>

            {/* Active Shelter Status Summary */}
            <div
              data-testid="shelter-status-summary"
              className="rounded-xl bg-[#11191C]/70 border border-[#3E5056]/60 p-2.5 text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#AEC0C1]">Shelter Status</span>
                <span className="rf-nums font-semibold text-[#F1EDE2] text-right">
                  {shelter.shelteredBeds}/{shelter.neededBeds} Sheltered · {shelter.beds} Built ·{' '}
                  {shelter.enclosedRooms} Rooms
                  {blueprintBeds > 0 ? ` · ${blueprintBeds} Building` : ''}
                </span>
              </div>
              {exposedBeds > 0 && (
                <div
                  data-testid="exposed-beds-hint"
                  className="rounded-lg bg-[#2B2016] border border-[#F1A543]/60 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="text-[11px] font-semibold text-[#F1A543] leading-snug">
                    {exposedBeds} bed{exposedBeds > 1 ? 's' : ''} outdoors — enclose with walls &amp; door
                  </span>
                  {exposedBedCoords[0] && (
                    <button
                      type="button"
                      data-testid="locate-exposed-bed-btn"
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        setMoreOpen(false);
                        jumpToTile(exposedBedCoords[0].x, exposedBedCoords[0].y);
                      }}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>Locate Exposed Bed</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {import.meta.env.DEV && (
            <div className="rounded-xl bg-[#11191C]/70 border border-[#E56358]/40 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#F08076] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Challenge / Debug
                </span>
                {!raidConfirmOpen ? (
                  <button
                    type="button"
                    onClick={() => setRaidConfirmOpen(true)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#B9382F]/30 border border-[#E56358]/60 text-[#F08076] text-xs font-bold"
                  >
                    Trigger Raid...
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRaidConfirmOpen(false)}
                      className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerStorytellerEvent(state, 'raid');
                        setRaidConfirmOpen(false);
                        setMoreOpen(false);
                        forceUiSync();
                      }}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-danger text-xs font-bold"
                    >
                      Confirm Raid!
                    </button>
                  </div>
                )}
              </div>
            </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  performSave(false);
                  setMoreOpen(false);
                }}
                className="min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>Save Colony</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!(await performSave(true)).ok) return;
                  setMoreOpen(false);
                  setStarted(false);
                }}
                className="min-h-[44px] rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Home className="w-4 h-4" />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & ACCESSIBILITY MODAL */}
      {settingsOpen && (
        <div className="rf-modal-frame fixed inset-0 z-40 bg-black/65 flex items-center justify-center">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rim-panel rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 px-4 py-2 bg-[#1C282D] flex items-center justify-between gap-2 border-b border-white/10">
              <h2 className="rim-display text-lg font-bold text-[#E8AD55]">{settingsOpen==='ai'?'COLONY AI':settingsOpen==='production'?'PRODUCTION':settingsOpen==='release'?'RIMFRONT · 1.3':'SETTINGS & ACCESSIBILITY'}</h2>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#26363B] flex items-center justify-center text-[#AEC0C1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <Suspense fallback={INLINE_PANEL_FALLBACK}>
              {settingsOpen==='production'?<Production key={station} initial={station} s={state} save={persistPlan}/>:settingsOpen==='release'?<ReleaseNotes/>:<ColonyBrain key={state.colonyId} s={state} settings startPilot={()=>runPilot(true)}/>}
            </Suspense>
            {settingsOpen===true&&<>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between bg-[#11191C]/70 rounded-xl px-3 py-2.5">
                <span className="font-semibold">Master audio</span>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="min-h-[44px] px-3 rounded-lg rim-btn-steel font-bold flex items-center gap-1.5"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-[#E56358]" /> : <Volume2 className="w-4 h-4 text-[#71BD88]" />}
                  <span>{muted ? 'Muted' : 'On'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between bg-[#11191C]/70 rounded-xl px-3 py-2.5">
                <span className="font-semibold">Background Music</span>
                <button
                  type="button"
                  onClick={handleToggleMusic}
                  className="min-h-[44px] px-3 rounded-lg rim-btn-steel font-bold flex items-center gap-1.5"
                >
                  <Music className="w-4 h-4 text-[#E8AD55]" />
                  <span>{musicMuted ? 'Off' : 'On'}</span>
                </button>
              </div>
              <Suspense fallback={null}>
                <MixSettings muted={muted} />
              </Suspense>
              {(
                [
                  { key: 'showMinimap', label: 'Show Tactical Minimap' },
                  { key: 'showOverlay', label: 'Show Room & Zone Overlays' },
                  { key: 'reducedMotion', label: 'Reduced Motion (Calmer Animations)' },
                  { key: 'noShake', label: 'Disable Combat Screen Shake' },
                  { key: 'noHaptics', label: 'Disable Vibration Haptics' },
                  { key: 'lowPerf', label: 'Battery Saver / Low-Spec Graphics' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSettings((prev) => ({ ...prev, [opt.key]: !prev[opt.key] }))}
                  className="w-full min-h-[44px] flex items-center justify-between bg-[#11191C]/70 rounded-xl px-3 py-2 text-left"
                >
                  <span className="font-semibold">{opt.label}</span>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                      settings[opt.key] ? 'bg-[#71BD88]/25 text-[#71BD88]' : 'bg-[#26363B] text-[#AEC0C1]'
                    }`}
                  >
                    {settings[opt.key] ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
              {canOfferHearthside(state).allowed && (
                <button
                  type="button"
                  data-testid="settings-hearthside-btn"
                  onClick={() => {
                    sound.unlock();
                    sound.play('click');
                    setSettingsOpen(false);
                    setHearthsideOpen(true);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 bg-[#11191C]/70 rounded-xl px-3 py-2 text-left border border-white/10 hover:border-[#E8AD55]/45"
                >
                  <span className="font-semibold flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <span>Hearthside Decor Preview</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#26363B] text-[#AEC0C1]">
                    Cosmetic
                  </span>
                </button>
              )}
            </div>
            </>}
          </div>
        </div>
      )}

      {/* LEVEL 2 FULL 7-TAB CHARACTER PROFILE MODAL */}
      {profileModal && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <CharacterProfileModal
            onOpenWorld={() => setWorldTab('map')}
            state={state}
            pawnId={profileModal.pawnId}
            initialTab={profileModal.tab}
            onSelectPawn={(id) => {
              setProfileModal((curr) => ({ pawnId: id, tab: curr?.tab }));
              setSelectedPawnIds([id]);
            }}
            onLocate={(x, y) => {
              setProfileModal(null);
              jumpToTile(x, y);
            }}
            onClose={() => setProfileModal(null)}
            onMutate={forceUiSync}
          />
        </Suspense>
      )}

      {/* RESEARCH, TRADE & COLONY OVERVIEW MODAL */}
      {researchTradeTab && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <ResearchTradeModal
            state={state}
            initialTab={researchTradeTab}
            onClose={() => setResearchTradeTab(null)}
            onMutate={forceUiSync}
            onOpenProfile={(pid) => {
              setResearchTradeTab(null);
              setProfileModal({ pawnId: pid });
            }}
            onJumpTo={(x, y) => {
              setResearchTradeTab(null);
              jumpToTile(x, y);
            }}
          />
        </Suspense>
      )}

      {/* WORLD MAP, FACTIONS, POLITICS, TIME-LAPSE & ECHO MIGRATION MODAL */}
      {worldTab==='society'||worldTab==='stories' ? (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <SocietyModal stories={worldTab==='stories'} s={state} focus={(x,y)=>{setWorldTab(null);jumpToTile(Math.floor(x),Math.floor(y))}} close={()=>setWorldTab(null)} save={()=>{performSave(true);forceUiSync()}}/>
        </Suspense>
      ) : worldTab && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <WorldModal
            onPlans={() => {setWorldTab(null); openPlans();}}
            state={state}
            initialTab={worldTab}
            onClose={() => setWorldTab(null)}
            onMutate={() => { performSave(true); forceUiSync(); }}
            onMigrateEcho={handleMigrateEcho}
            onEnterExoplanetWorld={handleEnterExoplanetWorld}
          />
        </Suspense>
      )}

      {/* ADAPTIVE EARLY GAME GUIDE */}
      {guideOpen && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <EarlyGameGuide
            state={state}
            onSelectBuild={(structure) => {
              setGuideOpen(false);
              setBuildQuickFilter('all');
              setBuildCat(STRUCTURES[structure].category === 'production' ? 'production' : (STRUCTURES[structure].category === 'power' || STRUCTURES[structure].category === 'special') ? 'power' : STRUCTURES[structure].category === 'defense' ? 'defense' : STRUCTURES[structure].category === 'furniture' ? 'furniture' : 'structure');
              handleSelectTool({ category: 'build', structure }, 'build');
            }}
            onSelectZone={(zone) => {
              setGuideOpen(false);
              handleSelectTool({ category: 'zones', zone }, 'orders');
            }}
            onOpenTech={() => {
              setGuideOpen(false);
              setResearchTradeTab('research');
            }}
            onLocate={(x, y) => {
              setGuideOpen(false);
              jumpToTile(x, y);
            }}
            onClose={() => setGuideOpen(false)}
          />
        </Suspense>
      )}

      {/* ARRIVAL / VISITOR & RAID NEGOTIATION MODALS */}
      {hasBlockingDecision && !delegatedSession && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <EventDecisionModal
            onAuto={()=>runPilot()}
            event={state.pendingEvent}
            raidNegotiation={!state.pendingEvent ? state.pendingRaidNegotiation : null}
            colonySilver={state.resources.silver}
            colonists={colonists}
            onDecision={(decision) => {
              resolveArrivalEvent(state, decision);
              forceUiSync();
            }}
            onRaidDecision={(pay) => {
              resolveRaidNegotiation(state, pay);
              forceUiSync();
            }}
          />
        </Suspense>
      )}

      {/* LAZY-LOADED STORYLET VIGNETTE & WILDERMYTH MORTAL CHOICE MODAL */}
      {storyletChoiceOpen && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <StoryletChoiceModal
            state={state}
            preferredMode={storyletModalMode}
            onResolved={(message, ok) => {
              setStoryletModalMode(null);
              showToast(message, ok);
              forceUiSync();
            }}
            onDismiss={(dismissedId, mode) => {
              setStoryletModalMode(null);
              if (mode === 'mortal') setDismissedMortalId(dismissedId);
              else setDismissedStoryletId(dismissedId);
              forceUiSync();
            }}
          />
        </Suspense>
      )}

      {/* OPTIONAL STORY CARD MODAL */}
      {storyCardOpen && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <StoryCardModal state={state} onClose={() => setStoryCardOpen(false)} />
        </Suspense>
      )}

      {/* OPTIONAL COSMETIC HEARTHSIDE PREVIEW MODAL (LAZY-LOADED, ETHICAL GUARD GATED) */}
      {hearthsideOpen && (
        <Suspense fallback={MODAL_LOADING_FALLBACK}>
          <HearthsidePreviewModal
            state={state}
            onClose={() => setHearthsideOpen(false)}
            onVisualsChange={() => {
              performSave(true);
              forceUiSync();
            }}
          />
        </Suspense>
      )}

      {/* OWED LIFE PERSONAL PLEA QUICK PROMPT (when offered and no other modal open; suppressed during critical triage) */}
      {!delegatedSession && state.owedLifeArc?.stage === 'quest_offered' && !criticalTriage && !anyFullModalOpen && !state.pendingEvent && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-md rim-panel-warm rounded-2xl p-3.5 shadow-2xl border border-[#E8AD55]">
          <div className="text-xs font-bold text-[#E8AD55] rim-display uppercase tracking-wide">
            Owed Life · Personal Plea
          </div>
          <p className="text-xs text-[#F1EDE2] mt-1">
            <strong>{state.owedLifeArc.savedName}</strong> remembers how{' '}
            <strong>{state.owedLifeArc.rescuerName}</strong> saved their life, and asks for an expedition to rescue
            their missing kin on the Drift-7 Sector Map.
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            <button
              type="button"
              onClick={() => {
                resolveOwedLifeOffer(state, 'promise');
                setWorldTab('map');
                forceUiSync();
              }}
              className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex-1"
            >
              Promise Rescue
            </button>
            <button
              type="button"
              onClick={() => {
                resolveOwedLifeOffer(state, 'delay');
                forceUiSync();
              }}
              className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold"
            >
              Delay
            </button>
            <button
              type="button"
              onClick={() => {
                resolveOwedLifeOffer(state, 'decline');
                forceUiSync();
              }}
              className="min-h-[44px] px-3 rounded-xl rim-btn-danger text-xs font-semibold"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {launchOpen && launch && state.shipLaunch.active && !state.victory && !state.gameOver &&
        <div className="rf-modal-frame fixed inset-0 z-50 bg-black/75 flex items-center justify-center">
          <section role="dialog" aria-label="Launch control" className="w-full max-w-sm max-h-full overflow-y-auto rim-panel-warm rounded-2xl p-4 space-y-3 text-sm text-[#F1EDE2]">
            <h2 className="font-bold text-base">Launch · {Math.floor(state.shipLaunch.progress)}% · Wave {state.shipLaunch.wavesSpawned}/3</h2>
            <p>{launch.reason || 'Ready for liftoff.'}</p>
            <p>Move the crew next to the reactor. Only settlers standing beside it can board when the last wave clears.</p>
            <p>At the hatch · {launch.crew.map(p=>p.name).join(', ') || 'Nobody'}</p>
            <p>Still outside · {launch.waiting.map(p=>p.name).join(', ') || 'Nobody'}</p>
            <div className="flex gap-2">
              <button className="rim-btn-brass rounded-xl min-h-11 flex-1" onClick={()=>{
                if(launch.reactor)jumpToTile(launch.reactor.x,launch.reactor.y);
                setLaunchOpen(false);
              }}>Find reactor</button>
              <button className="rim-btn-steel rounded-xl min-h-11 flex-1" onClick={()=>setLaunchOpen(false)}>Close</button>
            </div>
            <details><summary className="min-h-11 py-3 cursor-pointer">Abort launch…</summary>
              <p>Lose this charge and restart all three waves next time. Attackers already here will keep fighting.</p>
              <button className="rim-btn-steel w-full rounded-xl min-h-11 mt-2" onClick={()=>{
                if(cancelShipLaunch(state))void performSave(true);
                setLaunchOpen(false);
              }}>Abort and lose charge</button>
            </details>
          </section>
        </div>}

      {/* VICTORY / GAME OVER OVERLAY */}
      {((state.victory && worldTab!=='legacy') || state.gameOver) && (
        <div className="rf-modal-frame fixed inset-0 z-50 bg-black/75 flex items-center justify-center">
          <div className="w-full max-w-md max-h-full rim-panel-warm rounded-2xl p-6 text-center space-y-4 shadow-2xl overflow-y-auto">
            <div className="inline-flex w-14 h-14 rounded-2xl bg-[#E8AD55]/20 border border-[#E8AD55] items-center justify-center mx-auto">
              {state.victory ? (
                <Trophy className="w-8 h-8 text-[#E8AD55]" />
              ) : (
                <AlertTriangle className="w-8 h-8 text-[#E56358]" />
              )}
            </div>
            <h2 className="rim-display text-2xl font-bold text-[#F1EDE2]">
              {state.victory ? `${state.colonyName} Reached Orbit!` : `${state.colonyName} Has Fallen`}
            </h2>
            <p className="text-xs text-[#AEC0C1]">
              {state.victory
                ? `Survived ${state.day} ${state.day === 1 ? 'day' : 'days'} across Drift-7, repelled ${state.raidsDefeated} ${state.raidsDefeated === 1 ? 'assault' : 'assaults'}, and ignited the Orbital Launch Drive. Your colony legacy has been archived!`
                : `Your settlers fought bravely for ${state.day} ${state.day === 1 ? 'day' : 'days'} and defeated ${state.raidsDefeated} ${state.raidsDefeated === 1 ? 'raid' : 'raids'}. Their chronicle has been preserved in your Colony Legacy archive.`}
            </p>
            {state.victory && launch && launch.crew.length>0 && <p className="text-xs text-[#F1EDE2]">
              Aboard · {launch.crew.map(p=>p.name).join(', ')}<br/>
              Stayed behind · {launch.waiting.map(p=>p.name).join(', ') || 'Nobody'}
            </p>}
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              {state.victory && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldTab('legacy');
                    forceUiSync();
                  }}
                  className="min-h-[48px] flex-1 rounded-xl rim-btn-brass text-xs font-bold"
                >
                  Echo Migrate (New Biome)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStarted(false);
                }}
                className="min-h-[48px] flex-1 rounded-xl rim-btn-steel text-xs font-bold"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
