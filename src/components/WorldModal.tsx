import { TeachingRequest } from './TeachingRequest';
import { appliance } from '../game/ai/council';
import { leadership, residents } from '../game/world/leadership';
import { availableForAssignment } from '../game/character/journey';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Compass,
  Cpu,
  Crosshair,
  Crown,
  Dices,
  Film,
  Flag,
  Flame,
  Globe2,
  HeartHandshake,
  Landmark,
  Lightbulb,
  MapPin,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ScrollText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { COLONY_EDICTS, SECONDS_PER_DAY, WEAPONS } from '../game/constants';
import { focusProject, requestPlan } from '../game/ai/projects';
import {
  chooseExpeditionOption,
  enactColonyEdict,
  resolveColonistSuggestion,
  resolveOwedLifeOffer,
  sendWorldExpedition,
  startEchoWorldMigration, veteranBlock, veteranMedicine, migrationBlock,
} from '../game/engine';
import {
  BiomeType,
  EchoColonyRecord,
  Expedition,
  FactionState,
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
  WorldNode,
} from '../game/types';
import {
  createInitialFactions,
  createWorldNodes,
  ensureEchoStockpile,
  findEchoForNode,
  getExpeditionBriefingSummary,
  getExpeditionTravelEstimate,
  getNextBiome,
  isRangedWeapon,
} from '../game/world/livingWorld';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { projectLine } from './ColonyPlans';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';

export interface WorldModalProps {
  state: GameState;
  initialTab?: 'map' | 'factions' | 'politics' | 'legacy';
  onClose: () => void;
  onMutate: () => void;
  onPlans: () => void;
  onMigrateEcho: (newState: GameState) => void;
}

type WorldTab = 'map' | 'factions' | 'politics' | 'legacy';

const HOME_POS = { x: 50, y: 48 };

const SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Build',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellect',
};

const TACTIC_ROLE_META: Record<
  'shooting' | 'hacking' | 'distraction',
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  shooting: {
    label: 'Shooting · Ranged Req.',
    badgeClass: 'bg-[#E56358]/20 border-[#E56358]/55 text-[#F08076]',
    icon: Crosshair,
  },
  hacking: {
    label: 'Hacking · Intellect',
    badgeClass: 'bg-[#65B5CE]/20 border-[#65B5CE]/55 text-[#65B5CE]',
    icon: Cpu,
  },
  distraction: {
    label: 'Distraction · Low Risk',
    badgeClass: 'bg-[#71BD88]/20 border-[#71BD88]/55 text-[#71BD88]',
    icon: Flame,
  },
};

function getWeaponRangeBonusForUi(weapon: Pawn['weapon']): number {
  if (weapon === 'rifle' || weapon === 'charge_rifle' || weapon === 'smg') return 2;
  if (weapon === 'pistol' || weapon === 'bow') return 1;
  return -5;
}

const NODE_KIND_META: Record<
  WorldNode['kind'],
  { label: string; color: string; short: string }
> = {
  signal: { label: 'Distress Signal', color: '#65B5CE', short: 'SIG' },
  bunker: { label: 'Sealed Bunker', color: '#E8AD55', short: 'BNK' },
  ruined_city: { label: 'Ruined Settlement', color: '#AEC0C1', short: 'RUI' },
  shipwreck: { label: 'Orbital Vault', color: '#A799D6', short: 'VLT' },
  shrine: { label: 'Monolith Site', color: '#71BD88', short: 'SHR' },
  smuggler: { label: 'Trade Relay', color: '#F1A543', short: 'RLY' },
  pirate_camp: { label: 'Raider Outpost', color: '#E56358', short: 'RDR' },
  echo_city: { label: 'Echo Settlement', color: '#71BD88', short: 'ECO' },
};

const MARKET_RESOURCES: Array<Exclude<ResourceType, 'silver' | 'raw_food'>> = [
  'wood',
  'stone',
  'meal',
  'steel',
  'medicine',
];

const MIGRATION_KEY_SKILLS: SkillKey[] = [
  'shooting',
  'construction',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

const ECHO_NAME_PRESETS = [
  'Vanguard Reach',
  'Solstice Basin',
  'Aegis Ridge',
  'Cinder Point',
  'Meridian Post',
  'Driftwatch',
  'Hearthstone',
  'Northstar',
];

const BIOME_CHOICES: Array<{ id: BiomeType; name: string; note: string }> = [
  { id: 'temperate', name: 'Temperate', note: 'Balanced seasons & fertile soil' },
  { id: 'desert', name: 'Desert', note: 'Rich steel ore, extreme summer heat' },
  { id: 'tundra', name: 'Tundra', note: 'Harsh cold, short harvest windows' },
];

const TIMELAPSE_COLORS: Record<string, string> = {
  W: '#B4763E', // Wood wall/door
  S: '#95A2B1', // Stone wall
  E: '#65B5CE', // Power / turrets
  R: '#E8AD55', // Ship reactor
  B: '#D8A35A', // Structures / furniture
  C: '#58A86C', // Grow crops
  w: '#285A75', // Water
  f: '#6A5643', // Floors
  t: '#264E38', // Trees
  r: '#526167', // Rock / ore
  g: '#1D2D2B', // Grass / ground
};

function getFactionStance(goodwill: number): { label: string; color: string } {
  if (goodwill >= 50) return { label: 'Allied', color: '#71BD88' };
  if (goodwill >= 15) return { label: 'Friendly', color: '#65B5CE' };
  if (goodwill >= -15) return { label: 'Neutral', color: '#AEC0C1' };
  if (goodwill >= -50) return { label: 'Hostile', color: '#F1A543' };
  return { label: 'At War', color: '#E56358' };
}

function getEchoStatusMeta(echo: EchoColonyRecord): {
  label: 'Thriving' | 'Struggling' | 'Abandoned';
  color: string;
} {
  if (echo.status === 'abandoned' || echo.population <= 0) {
    return { label: 'Abandoned', color: '#94A3B8' };
  }
  if (echo.status === 'struggling') {
    return { label: 'Struggling', color: '#F1A543' };
  }
  return { label: 'Thriving', color: '#71BD88' };
}

function formatEdictLabel(edictId: string): string {
  const found = COLONY_EDICTS.find((e) => e.id === edictId);
  if (found) return found.name;
  return edictId
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function isNodeDepleted(node: WorldNode, state: GameState): boolean {
  if (node.kind !== 'echo_city') return Boolean(node.resolved);
  const echo = findEchoForNode(state, node);
  const isAbandoned = !echo || echo.status === 'abandoned' || echo.population <= 0;
  return Boolean((isAbandoned && echo?.salvaged) || (isAbandoned && node.resolved));
}

function formatSimHoursFromSec(sec: number): string {
  const secPerHour = SECONDS_PER_DAY / 24;
  const hrs = Math.max(0.1, sec / secPerHour);
  return `${hrs.toFixed(1)}h`;
}

function isActiveDoctor(pawn: Pawn): boolean {
  return (
    pawn.faction === 'colony' &&
    !pawn.dead &&
    !pawn.downed &&
    !pawn.awayOnExpeditionId &&
    Boolean(pawn.roles.doctor) &&
    (pawn.priorities?.doctor ?? 2) > 0
  );
}

function getTopSkills(pawn: Pawn): Array<{ key: SkillKey; label: string; val: number }> {
  return (Object.keys(SKILL_LABELS) as SkillKey[])
    .map((key) => ({ key, label: SKILL_LABELS[key], val: pawn.skills[key] }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 2);
}

function buildLiveSnapshotCells(state: GameState): string {
  const w2 = Math.floor(state.width / 2);
  const h2 = Math.floor(state.height / 2);
  let cells = '';
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const t = state.tiles[y * 2]?.[x * 2];
      if (!t) {
        cells += 'g';
        continue;
      }
      if (t.structure) {
        const st = t.structure.type;
        if (st === 'wood_wall' || st === 'door') cells += 'W';
        else if (st === 'stone_wall') cells += 'S';
        else if (st === 'solar_panel' || st === 'battery' || st === 'turret') cells += 'E';
        else if (st === 'ship_reactor') cells += 'R';
        else cells += 'B';
      } else if (t.zone === 'grow') {
        cells += 'C';
      } else if (t.terrain === 'water') {
        cells += 'w';
      } else if (t.terrain === 'wood_floor' || t.terrain === 'stone_floor') {
        cells += 'f';
      } else if (t.natural === 'tree') {
        cells += 't';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        cells += 'r';
      } else {
        cells += 'g';
      }
    }
  }
  return cells;
}

export const WorldModal: React.FC<WorldModalProps> = ({
  state,
  initialTab = 'map',
  onClose,
  onMutate,
  onPlans,
  onMigrateEcho,
}) => {
  const scrollBody = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<WorldTab>(initialTab);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => {
    const nodes = state.worldNodes ?? [];
    const owed = nodes.find((n) => n.id === 'owed_life_kin' && n.discovered);
    if (owed) return owed.id;
    return nodes.find((n) => n.discovered && !n.resolved)?.id ?? nodes.find((n) => n.discovered)?.id ?? null;
  });
  const [selectedSquadIds, setSelectedSquadIds] = useState<string[]>([]);
  const [dilemmaFeedback, setDilemmaFeedback] = useState<string | null>(null);
  const [owedFeedback, setOwedFeedback] = useState<string | null>(null);
  const [proposalFeedback, setProposalFeedback] = useState('');

  // Time-lapse player state
  const [frameIdx, setFrameIdx] = useState(0);
  const [playingTimelapse, setPlayingTimelapse] = useState(false);
  const timelapseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Echo Network migration wizard state
  const [echoColonyName, setEchoColonyName] = useState(() => `${state.colonyName} II`);
  const [echoTargetBiome, setEchoTargetBiome] = useState<BiomeType>(() => getNextBiome(state.biome));
  const [echoVeteranIds, setEchoVeteranIds] = useState<string[]>(() =>
    state.pawns
      .filter(p => !veteranBlock(state,p))
      .slice(0, 3)
      .map((p) => p.id)
  );
  const [confirmEchoMigrate, setConfirmEchoMigrate] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (scrollBody.current) scrollBody.current.scrollTop = 0;
  }, [tab]);

  const worldNodes: WorldNode[] = useMemo(
    () => (state.worldNodes && state.worldNodes.length > 0 ? state.worldNodes : createWorldNodes(state.echoColonies)),
    [state.worldNodes, state.echoColonies]
  );

  const factions: FactionState[] = useMemo(
    () => (state.factions && state.factions.length > 0 ? state.factions : createInitialFactions(state.echoColonies)),
    [state.factions, state.echoColonies]
  );

  const activeExpeditions: Expedition[] = state.activeExpeditions ?? [];
  const dilemmaExpeditions = activeExpeditions.filter((e) => e.status === 'dilemma');

  // Launching mutates the pawns in place while the map stays open.
  const availableColonists = state.pawns.filter((pawn) => availableForAssignment(state, pawn));

  const livingColonists = residents(state);

  // Keep selected squad pruned to currently available colonists
  const validSquadIds = useMemo(
    () => selectedSquadIds.filter((id) => availableColonists.some((p) => p.id === id)),
    [selectedSquadIds, availableColonists]
  );

  const selectedNode = useMemo(
    () => worldNodes.find((n) => n.id === selectedNodeId) ?? null,
    [worldNodes, selectedNodeId]
  );

  const selectedEcho = useMemo(
    () => (selectedNode?.kind === 'echo_city' ? findEchoForNode(state, selectedNode) ?? null : null),
    [selectedNode, state]
  );

  const selectedNodeDepleted = useMemo(
    () => (selectedNode ? isNodeDepleted(selectedNode, state) : false),
    [selectedNode, state]
  );

  const kin = state.care?.kin;
  const mission = state.owedLifeArc;
  const kinReport = kin && mission && kin.arc===mission.id && kin.owner===mission.savedId &&
    ['quest_offered','promised','delayed'].includes(mission.stage) && kin.report &&
    state.worldNodes?.some(n=>n.id===mission.nodeId && n.discovered && !n.resolved)
      ? <div className="rounded-xl border border-[#69C1AE]/40 bg-[#143431] p-3 text-sm break-words">
          <strong className="block text-[#97E3CC]">{mission.savedName} · {kin.report.method==='trader'?'Caravan contact':'Route checked'}</strong>
          <span className="text-[#F1EDE2]">{kin.report.text}</span>
        </div>
      : null;

  const watchGuard = state.campLife?.arc?.watchBonus ? state.campLife.arc.guard : undefined;
  const watchTrip = !!watchGuard && validSquadIds.includes(watchGuard);
  const selectedTravelEst = selectedNode ? getExpeditionTravelEstimate(selectedNode.distanceDays, watchTrip) : null;

  const dispatchBriefing = useMemo(
    () =>
      selectedNode
        ? getExpeditionBriefingSummary(state, selectedNode.id, validSquadIds)
        : null,
    [state, selectedNode, validSquadIds]
  );

  // Echo Migration Preview (Who Leaves vs Who Stays + Predicted Leader)
  const validEchoVeteranIds = useMemo(
    () => echoVeteranIds.filter((id) => livingColonists.some((p) => p.id === id && !veteranBlock(state,p))).slice(0, 3),
    [echoVeteranIds, livingColonists]
  );
  const leavingVeterans = useMemo(
    () => livingColonists.filter((p) => validEchoVeteranIds.includes(p.id)),
    [livingColonists, validEchoVeteranIds]
  );
  const migrationHold=migrationBlock(state,validEchoVeteranIds);
  const arrivalCare=leavingVeterans.reduce((n,p)=>n+veteranMedicine(p),0);
  const stayingColonists = useMemo(
    () => livingColonists.filter((p) => !validEchoVeteranIds.includes(p.id)),
    [livingColonists, validEchoVeteranIds]
  );
  const predictedEchoLeader = useMemo(() => {
    if (stayingColonists.length === 0) return null;
    const mayorStaying = stayingColonists.find((p) => p.id === state.mayorId);
    if (mayorStaying) return mayorStaying;
    return [...stayingColonists].sort((a, b) => {
      const scoreA =
        a.skills.intellectual * 5 +
        (a.social ?? 50) * 0.5 +
        (a.trait === 'Kind' || a.trait === 'Socialite' ? 15 : 0);
      const scoreB =
        b.skills.intellectual * 5 +
        (b.social ?? 50) * 0.5 +
        (b.trait === 'Kind' || b.trait === 'Socialite' ? 15 : 0);
      return scoreB - scoreA;
    })[0];
  }, [stayingColonists, state.mayorId]);

  // Doctor Warning calculation
  const healthyDoctorsAtCamp = useMemo(
    () => availableColonists.filter(isActiveDoctor),
    [availableColonists]
  );
  const selectedDoctorsCount = useMemo(
    () => healthyDoctorsAtCamp.filter((p) => validSquadIds.includes(p.id)).length,
    [healthyDoctorsAtCamp, validSquadIds]
  );
  const leavesNoDoctorAtHome =
    validSquadIds.length > 0 &&
    healthyDoctorsAtCamp.length > 0 &&
    healthyDoctorsAtCamp.length - selectedDoctorsCount <= 0;

  const nodeActiveExpedition = selectedNode
    ? activeExpeditions.find((e) => e.nodeId === selectedNode.id)
    : undefined;

  const { mayor:mayorPawn, steward, history, last } = leadership(state);
  const suggestionPawn = livingColonists.find(p => p.id === state.pendingSuggestion?.pawnId);

  // Time-lapse frames (include live preview frame if none captured yet)
  const timelapseFrames = useMemo(() => {
    const saved = state.timelapseFrames ?? [];
    if (saved.length > 0) return saved;
    return [{ day: state.day, cells: buildLiveSnapshotCells(state) }];
  }, [state]);

  const safeFrameIdx = Math.min(frameIdx, Math.max(0, timelapseFrames.length - 1));

  // 6-second playback timer for Time-Lapse
  useEffect(() => {
    if (!playingTimelapse || tab !== 'legacy') return;
    if (timelapseFrames.length <= 1) {
      setPlayingTimelapse(false);
      return;
    }
    const intervalMs = Math.max(110, Math.round(6000 / timelapseFrames.length));
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => {
        if (prev + 1 >= timelapseFrames.length) {
          setPlayingTimelapse(false);
          return timelapseFrames.length - 1;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playingTimelapse, tab, timelapseFrames.length]);

  // Draw Time-Lapse canvas
  useEffect(() => {
    if (tab !== 'legacy') return;
    const canvas = timelapseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = timelapseFrames[safeFrameIdx];
    const cols = Math.floor(state.width / 2) || 27;
    const rows = Math.floor(state.height / 2) || 18;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;

    ctx.fillStyle = '#11191C';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!frame) return;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const ch = frame.cells[y * cols + x] ?? 'g';
        ctx.fillStyle = TIMELAPSE_COLORS[ch] ?? '#1D2D2B';
        ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
    // Subtle tactical grid overlay
    ctx.strokeStyle = 'rgba(17, 25, 28, 0.25)';
    ctx.lineWidth = 0.6;
    for (let x = 0; x <= cols; x += 3) {
      ctx.beginPath();
      ctx.moveTo(x * cellW, 0);
      ctx.lineTo(x * cellW, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y * cellH);
      ctx.lineTo(canvas.width, y * cellH);
      ctx.stroke();
    }
  }, [tab, timelapseFrames, safeFrameIdx, state.width, state.height]);

  const toggleSquadPawn = (id: string) => {
    setSelectedSquadIds((prev) => {
      const clean = prev.filter((x) => availableColonists.some((c) => c.id === x));
      if (clean.includes(id)) return clean.filter((x) => x !== id);
      if (clean.length >= 3) return [...clean.slice(1), id];
      return [...clean, id];
    });
  };

  const toggleEchoVeteran = (id: string) => {
    setEchoVeteranIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleLaunchExpedition = () => {
    if (!selectedNode || selectedNodeDepleted || validSquadIds.length === 0) return;
    const ok = sendWorldExpedition(state, selectedNode.id, validSquadIds);
    if (ok) {
      setSelectedSquadIds([]);
      setDilemmaFeedback(null);
      if (scrollBody.current) scrollBody.current.scrollTop = 0;
      onMutate();
    }
  };

  const handleResolveDilemma = (expId: string, choiceId: string) => {
    const result = chooseExpeditionOption(state, expId, choiceId);
    if (result) {
      setDilemmaFeedback(result);
      onMutate();
    }
  };

  const handleOwedLifeDecision = (choice: 'promise' | 'delay' | 'decline') => {
    const msg = resolveOwedLifeOffer(state, choice);
    setOwedFeedback(msg);
    if (choice === 'promise') {
      setSelectedNodeId('owed_life_kin');
    }
    onMutate();
  };

  const handleEchoMigrate = () => {
    if(migrationHold)return;
    const nextState = startEchoWorldMigration(
      state,
      echoColonyName.trim() || `${state.colonyName} II`,
      validEchoVeteranIds,
      echoTargetBiome
    );
    if(nextState!==state)onMigrateEcho(nextState);
  };

  const project = focusProject(state);
  const hasPoliticsAlert =
    state.owedLifeArc?.stage === 'quest_offered' || Boolean(state.pendingSuggestion) ||
    project?.status === 'proposed';

  const tabItems: Array<{ id: WorldTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number | boolean }> = [
    { id: 'map', label: 'Sector Map', icon: Compass, badge: dilemmaExpeditions.length > 0 ? dilemmaExpeditions.length : undefined },
    { id: 'factions', label: 'Factions & Market', icon: Globe2 },
    { id: 'politics', label: 'Politics & Edicts', icon: Landmark, badge: hasPoliticsAlert },
    { id: 'legacy', label: 'Echo & Time-Lapse', icon: Film },
  ];

  return (
    <div role="dialog" aria-modal="true" aria-label="Drift-7 Living World"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
      <div className="w-full max-w-4xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-[#11191C] border-b border-[#AEC0C1]/20 shrink-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg rim-btn-brass flex items-center justify-center shrink-0">
              <Globe2 className="w-5 h-5 text-[#11191C]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] uppercase tracking-[0.14em] text-[#E8AD55] font-bold leading-none">
                Drift-7 Living World
              </div>
              <h2 className="rim-display truncate text-lg sm:text-xl font-bold text-[#F1EDE2] leading-tight">
                {state.colonyName} · Day <span className="rf-nums">{state.day}</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            ref={closeButton}
            onClick={onClose}
            className="shrink-0 min-w-[44px] min-h-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2]"
            aria-label="Close World Map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Crisp Tabs (>=44px buttons) */}
        <div className="rf-world-tabs grid grid-cols-2 sm:grid-cols-4 gap-1.5 px-3 py-1.5 bg-[#162024] border-b border-[#AEC0C1]/18 shrink-0">
          {tabItems.filter(item=>!state.victory || item.id==='legacy').map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(item.id)}
                className={`min-w-0 min-h-[44px] px-1.5 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition relative ${
                  active ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="leading-tight text-balance">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#E56358] text-[#F1EDE2] rf-nums leading-none">
                    {item.badge}
                  </span>
                )}
                {item.badge === true && (
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E8AD55] ring-2 ring-[#11191C]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div ref={scrollBody} className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-[#11191C]/65">
          {/* ============================================================== */}
          {/* TAB 1: SECTOR MAP                                              */}
          {/* ============================================================== */}
          {tab === 'map' && (
            <div className="space-y-3">
              {/* Expedition Dilemma Feedback Banner */}
              {dilemmaFeedback && (
                <div className="rounded-xl bg-[#1C282D] border border-[#71BD88]/65 p-3 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#71BD88] shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-[#F1EDE2]">{dilemmaFeedback}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDilemmaFeedback(null)}
                    className="text-xs font-bold text-[#AEC0C1] hover:text-[#F1EDE2] px-2 py-1"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Active Expedition Dilemmas (tactical choices) */}
              {dilemmaExpeditions.map((exp) => {
                const team = state.pawns.filter((p) => exp.pawnIds.includes(p.id));
                const teamHasRanged = team.some((p) => isRangedWeapon(p.weapon));
                const isOwedKin = exp.nodeId === 'owed_life_kin';
                return (
                  <div
                    key={exp.id}
                    className={`rounded-2xl border p-3.5 space-y-3 ${
                      isOwedKin
                        ? 'bg-[#281E20] border-[#E56358]/70'
                        : 'bg-[#202B2F] border-[#E8AD55]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                          {isOwedKin ? 'Urgent Rescue Dilemma' : 'Expedition Tactical Decision'}
                        </div>
                        <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                          {exp.dilemmaTitle ?? `Expedition at ${exp.nodeName}`}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {team.map((p) => {
                          const wName = WEAPONS[p.weapon]?.name ?? p.weapon;
                          const ranged = isRangedWeapon(p.weapon);
                          return (
                            <div
                              key={p.id}
                              className="flex items-center gap-1.5 bg-[#11191C] border border-[#AEC0C1]/25 rounded-lg px-2 py-1"
                            >
                              <CharacterPortraitSVG pawn={p} size={26} />
                              <div className="leading-tight">
                                <div className="text-[11px] font-bold text-[#F1EDE2]">{p.name}</div>
                                <div
                                  className={`text-[10px] font-semibold ${
                                    ranged ? 'text-[#71BD88]' : 'text-[#F1A543]'
                                  }`}
                                >
                                  {wName}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-xs text-[#AEC0C1] leading-relaxed">{exp.dilemmaText}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(exp.choices ?? []).map((ch) => {
                        const roleMeta = ch.tacticRole ? TACTIC_ROLE_META[ch.tacticRole] : null;
                        const RoleIcon = roleMeta?.icon;
                        const missingRanged = Boolean(ch.requiresRanged && !teamHasRanged);
                        const bestSkill = ch.skillCheck
                          ? team.length > 0
                            ? ch.requiresRanged
                              ? Math.max(
                                  ...team.map(
                                    (p) =>
                                      p.skills[ch.skillCheck!] +
                                      (p.hasBionic ? 3 : 0) +
                                      getWeaponRangeBonusForUi(p.weapon)
                                  )
                                )
                              : Math.max(
                                  ...team.map((p) => p.skills[ch.skillCheck!] + (p.hasBionic ? 3 : 0))
                                )
                            : 0
                          : null;
                        const strongOdds =
                          !missingRanged &&
                          (bestSkill !== null && ch.difficulty !== undefined
                            ? bestSkill >= ch.difficulty
                            : true);

                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleResolveDilemma(exp.id, ch.id)}
                            className={`min-h-[44px] text-left rounded-xl p-3 bg-[#1C282D] border transition flex flex-col justify-between gap-2 ${
                              missingRanged
                                ? 'border-[#E56358]/60 hover:border-[#E56358]'
                                : 'border-[#AEC0C1]/30 hover:border-[#E8AD55]'
                            }`}
                          >
                            <div className="space-y-1.5">
                              {roleMeta && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.05em] px-1.5 py-0.5 rounded border ${roleMeta.badgeClass}`}
                                  >
                                    {RoleIcon && <RoleIcon className="w-3 h-3 shrink-0" />}
                                    {roleMeta.label}
                                  </span>
                                  {missingRanged && (
                                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#B9382F]/35 border border-[#E56358]/65 text-[#F08076] rf-nums">
                                      No Ranged (-5)
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="text-xs font-bold text-[#F1EDE2] leading-snug">
                                {ch.label}
                              </div>
                              <p className="text-[11px] text-[#AEC0C1] leading-snug">{ch.desc}</p>
                            </div>
                            <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#AEC0C1]/15">
                              {ch.skillCheck && ch.difficulty !== undefined ? (
                                <span
                                  className={`text-[11px] font-bold rf-nums px-2 py-0.5 rounded-md ${
                                    missingRanged
                                      ? 'bg-[#E56358]/20 text-[#F08076]'
                                      : strongOdds
                                        ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                        : 'bg-[#F1A543]/20 text-[#F1A543]'
                                  }`}
                                >
                                  {SKILL_LABELS[ch.skillCheck]} {bestSkill}/{ch.difficulty}
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#65B5CE]/20 text-[#65B5CE]">
                                  Guaranteed Safe
                                </span>
                              )}
                              <span className="text-[11px] font-extrabold text-[#E8AD55]">
                                Execute →
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Main 2-Column Sector Map + Briefing */}
              <div className="rf-sector-layout grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-3">
                {/* Interactive Stylized Drift-7 Sector Map */}
                <div className="rim-panel min-w-0 rounded-2xl p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#65B5CE]" />
                      <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F1EDE2]">
                        Drift-7 Orbital Sector Chart
                      </span>
                    </div>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                      {worldNodes.filter((n) => n.discovered).length}/{worldNodes.length} Sites Charted
                    </span>
                  </div>

                  {/* Positioned Interactive Map Surface */}
                  <div className="relative w-full shrink-0 min-h-[208px] aspect-[16/10] rounded-xl overflow-hidden border border-[#AEC0C1]/25 bg-[#0E1619]">
                    {/* Stylized Topographic + Radar SVG Layer */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <defs>
                        <radialGradient id="rfSectorGlow" cx="50%" cy="48%" r="58%">
                          <stop offset="0%" stopColor="#263B42" stopOpacity="0.65" />
                          <stop offset="65%" stopColor="#162328" stopOpacity="0.85" />
                          <stop offset="100%" stopColor="#0C1316" stopOpacity="1" />
                        </radialGradient>
                      </defs>
                      <rect x="0" y="0" width="100" height="100" fill="url(#rfSectorGlow)" />

                      {/* Contour Rings & Tactical Grid */}
                      <circle cx="50" cy="48" r="16" fill="none" stroke="#65B5CE" strokeOpacity="0.16" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
                      <circle cx="50" cy="48" r="32" fill="none" stroke="#65B5CE" strokeOpacity="0.14" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
                      <circle cx="50" cy="48" r="48" fill="none" stroke="#AEC0C1" strokeOpacity="0.1" strokeWidth="0.35" />

                      {/* Stylized Terrain Ridges */}
                      <path
                        d="M 4 38 Q 22 25 39 36 T 72 28 T 96 40"
                        fill="none"
                        stroke="#71BD88"
                        strokeOpacity="0.14"
                        strokeWidth="0.7"
                      />
                      <path
                        d="M 6 72 Q 28 60 52 74 T 95 66"
                        fill="none"
                        stroke="#E8AD55"
                        strokeOpacity="0.13"
                        strokeWidth="0.7"
                      />

                      {/* Mystery Chain Connectors */}
                      {worldNodes.map((node) => {
                        if (!node.nextNodeId) return null;
                        const next = worldNodes.find((n) => n.id === node.nextNodeId);
                        if (!next) return null;
                        return (
                          <line
                            key={`chain_${node.id}`}
                            x1={node.x}
                            y1={node.y}
                            x2={next.x}
                            y2={next.y}
                            stroke={next.discovered ? '#E8AD55' : '#AEC0C1'}
                            strokeOpacity={next.discovered ? 0.45 : 0.2}
                            strokeWidth="0.55"
                            strokeDasharray="1.4 1.4"
                          />
                        );
                      })}

                      {/* Active Expedition Route Lines */}
                      {activeExpeditions.map((exp) => {
                        const target = worldNodes.find((n) => n.id === exp.nodeId);
                        if (!target) return null;
                        const totalTravel = Math.max(1, exp.arrivesAt - exp.departedAt);
                        const progress =
                          exp.status === 'traveling'
                            ? Math.max(0.08, Math.min(0.95, (state.gameTime - exp.departedAt) / totalTravel))
                            : exp.status === 'dilemma'
                              ? 1
                              : Math.max(
                                  0.05,
                                  Math.min(0.95, (exp.returnsAt - state.gameTime) / 16)
                                );
                        const px = HOME_POS.x + (target.x - HOME_POS.x) * progress;
                        const py = HOME_POS.y + (target.y - HOME_POS.y) * progress;
                        const routeColor =
                          exp.status === 'dilemma'
                            ? '#E8AD55'
                            : exp.status === 'returning'
                              ? '#71BD88'
                              : '#65B5CE';
                        return (
                          <g key={`route_${exp.id}`}>
                            <line
                              x1={HOME_POS.x}
                              y1={HOME_POS.y}
                              x2={target.x}
                              y2={target.y}
                              stroke={routeColor}
                              strokeWidth="0.85"
                              strokeDasharray="2 1.2"
                            />
                            <circle cx={px} cy={py} r="1.9" fill={routeColor} stroke="#11191C" strokeWidth="0.6" />
                          </g>
                        );
                      })}
                    </svg>

                    {/* Home Colony Marker */}
                    <div
                      title={state.colonyName}
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ left: `${HOME_POS.x}%`, top: `${HOME_POS.y}%` }}
                    >
                      <div className="w-7 h-7 rounded-full bg-[#E8AD55] text-[#11191C] border-2 border-[#F1EDE2] shadow-lg flex items-center justify-center">
                        <Flag className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    {/* Plotted World Nodes */}
                    {worldNodes.map((node) => {
                      const isSelected = selectedNode?.id === node.id;
                      const isOwedKin = node.id === 'owed_life_kin';
                      const depleted = isNodeDepleted(node, state);
                      const activeExp = activeExpeditions.find((e) => e.nodeId === node.id);
                      const kindMeta = NODE_KIND_META[node.kind] ?? NODE_KIND_META.signal;

                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          style={{ left: `${node.x}%`, top: `${node.y}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-[44px] h-[44px] grid place-items-center rounded-full"
                          aria-pressed={isSelected}
                          title={node.discovered ? node.name : 'Uncharted Signal'}
                          aria-label={node.discovered ? node.name : 'Uncharted Sector Signal'}
                        >
                          <span
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-extrabold border-2 transition ${
                              !node.discovered
                                ? 'bg-[#1C282D]/90 border-[#AEC0C1]/40 text-[#AEC0C1]'
                                : isOwedKin
                                  ? 'bg-[#B9382F] border-[#F1EDE2] text-[#F1EDE2] rf-pulse-danger'
                                  : depleted
                                    ? 'bg-[#1B2529] border-[#94A3B8]/60 text-[#94A3B8] opacity-80'
                                    : 'bg-[#1C282D] text-[#F1EDE2]'
                            } ${isSelected ? 'scale-115 ring-2 ring-[#E8AD55]' : 'hover:scale-105'}`}
                            style={
                              node.discovered && !isOwedKin && !depleted
                                ? { borderColor: kindMeta.color }
                                : undefined
                            }
                          >
                            {!node.discovered ? '?' : isOwedKin ? 'SOS' : depleted ? '✓' : kindMeta.short}
                          </span>
                          {activeExp && (
                            <span className="absolute top-0.5 right-0.5 h-3 w-3 rounded-full bg-[#65B5CE] border-2 border-[#11191C]" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Keep the full name out of the radar so it never obscures a neighboring target. */}
                  {selectedNode && (
                    <div className="flex gap-2 items-center text-[13px] text-[#E8AD55] font-bold" aria-live="polite">
                      <MapPin size={16} className="shrink-0" />
                      <span>{selectedNode.discovered ? selectedNode.name : 'Uncharted Signal'}</span>
                      {nodeActiveExpedition && (
                        <span className="ml-auto shrink-0 text-[11px] text-[#98DBEC]">
                          {nodeActiveExpedition.status === 'dilemma' ? 'Act Now!' :
                            nodeActiveExpedition.status === 'returning' ? 'Returning' : 'En Route'}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Active Expeditions Live Status Strip */}
                  {activeExpeditions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                        Active Field Expeditions ({activeExpeditions.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {activeExpeditions.map((exp) => {
                          const eta =
                            exp.status === 'traveling'
                              ? Math.max(0, Math.round(exp.arrivesAt - state.gameTime))
                              : exp.status === 'returning'
                                ? Math.max(0, Math.round(exp.returnsAt - state.gameTime))
                                : 0;
                          const etaSim = eta > 0 ? formatSimHoursFromSec(eta) : '0.0h';
                          return (
                            <div
                              key={exp.id}
                              className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#F1EDE2] truncate">
                                  {exp.nodeName}
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                  {exp.pawnIds.length} scout{exp.pawnIds.length > 1 ? 's' : ''} ·{' '}
                                  {exp.status === 'dilemma'
                                    ? 'Awaiting tactical order'
                                    : exp.status === 'returning'
                                      ? `Home in ~${etaSim} (${eta}s)`
                                      : `Arrives in ~${etaSim} (${eta}s)`}
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                                  exp.status === 'dilemma'
                                    ? 'bg-[#E8AD55] text-[#11191C]'
                                    : exp.status === 'returning'
                                      ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                      : 'bg-[#65B5CE]/20 text-[#65B5CE]'
                                }`}
                              >
                                {exp.status === 'dilemma'
                                  ? 'Dilemma'
                                  : exp.status === 'returning'
                                    ? 'Returning'
                                    : 'Traveling'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Site Selector Chips (for effortless thumb selection) */}
                  <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#AEC0C1]/15">
                    {worldNodes.map((node) => {
                      const active = selectedNode?.id === node.id;
                      const depleted = isNodeDepleted(node, state);
                      return (
                        <button
                          key={`chip_${node.id}`}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          aria-pressed={active}
                          className={`min-h-[44px] px-2 py-1 rounded-lg text-[11px] font-bold text-left border transition flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#E8AD55]'
                              : node.id === 'owed_life_kin'
                                ? 'bg-[#B9382F]/25 border-[#E56358]/70 text-[#F08076]'
                                : depleted
                                  ? 'bg-[#192327]/75 border-[#94A3B8]/25 text-[#94A3B8]'
                                  : 'bg-[#26363B]/75 border-[#AEC0C1]/20 text-[#AEC0C1] hover:text-[#F1EDE2]'
                          }`}
                        >
                          <span aria-hidden="true" className="w-6 shrink-0 text-center text-[10px] font-extrabold"
                            style={{ color: !node.discovered ? '#AEC0C1' : node.id === 'owed_life_kin' ? '#F08076' : NODE_KIND_META[node.kind]?.color }}>
                            {!node.discovered ? '?' : node.id === 'owed_life_kin' ? 'SOS' : depleted ? '✓' : NODE_KIND_META[node.kind]?.short}
                          </span>
                          <span>
                            {node.discovered ? node.name : 'Uncharted Signal'}
                            {depleted ? ' (Depleted)' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Mission Briefing & Squad Selector */}
                <div className="rim-panel min-w-0 rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                  {selectedNode ? (
                    <>
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                              {selectedNode.id === 'owed_life_kin'
                                ? 'Owed Life Rescue Mission'
                                : selectedNode.discovered
                                  ? NODE_KIND_META[selectedNode.kind]?.label ?? 'Sector Site'
                                  : 'Fog of War'}
                            </div>
                            <h3 className="rim-display text-lg font-bold text-[#F1EDE2] leading-tight">
                              {selectedNode.discovered ? selectedNode.name : 'Uncharted Sector Signal'}
                            </h3>
                          </div>
                          {selectedNode.discovered && (
                            <span
                              className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-md border shrink-0 ${
                                selectedNodeDepleted
                                  ? 'bg-[#94A3B8]/15 border-[#94A3B8]/50 text-[#CBD5E1]'
                                  : selectedNode.risk === 'high'
                                    ? 'bg-[#E56358]/20 border-[#E56358]/60 text-[#F08076]'
                                    : selectedNode.risk === 'medium'
                                      ? 'bg-[#F1A543]/20 border-[#F1A543]/60 text-[#F1A543]'
                                      : 'bg-[#71BD88]/20 border-[#71BD88]/60 text-[#71BD88]'
                              }`}
                            >
                              {selectedNodeDepleted ? 'Depleted' : `${selectedNode.risk} Risk`}
                            </span>
                          )}
                        </div>

                        {!selectedNode.discovered ? (
                          <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 p-3 text-xs text-[#AEC0C1] leading-relaxed">
                            Coordinates are shrouded in orbital static. Investigate earlier{' '}
                            <strong className="text-[#F1EDE2]">Signal</strong> or{' '}
                            <strong className="text-[#F1EDE2]">Bunker</strong> sites on Drift-7 to
                            decrypt this sector node.
                          </div>
                        ) : (
                          <>
                            {selectedNode.id===mission?.nodeId && kinReport}
                            {/* Priority 1: Clear SITE DEPLETED badge & historical outcome */}
                            {selectedNodeDepleted && (
                              <div className="rounded-xl bg-[#192327] border border-[#94A3B8]/55 p-2.5 space-y-1.5">
                                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#94A3B8]/20 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#E2E8F0] rf-nums">
                                  SITE DEPLETED
                                  {selectedNode.resolvedDay !== undefined
                                    ? ` · Resolved Day ${selectedNode.resolvedDay}`
                                    : ' · Already Explored'}
                                </div>
                                {selectedNode.resolvedOutcome ? (
                                  <p className="text-xs text-[#AEC0C1] leading-snug">
                                    {selectedNode.resolvedOutcome}
                                  </p>
                                ) : (
                                  <p className="text-xs text-[#AEC0C1] leading-snug">
                                    This sector site has already been cleared. Nothing of value remains.
                                  </p>
                                )}
                              </div>
                            )}

                            <p className="text-xs text-[#AEC0C1] leading-relaxed">
                              {selectedNode.clueText}
                            </p>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2">
                                <div className="text-[11px] text-[#AEC0C1]">Est. Round-Trip</div>
                                <div className="font-bold text-[#F1EDE2] rf-nums">
                                  ~{selectedTravelEst?.roundTripHours ?? 8.8}h sim
                                </div>
                                <div className="text-[10px] text-[#AEC0C1] rf-nums">
                                  {watchGuard && <span className="block text-[#82DDA9]">{watchTrip ? 'Night watch · 20% shorter outbound trip' : 'Take ' + state.pawns.find(p=>p.id===watchGuard)?.name + ' for a 20% shorter outbound trip'}</span>}
                                  {selectedTravelEst?.outboundHours ?? 5.6}h out ({selectedTravelEst?.outboundSec ?? 28}s) ·{' '}
                                  {selectedTravelEst?.returnHours ?? 3.2}h back ({selectedTravelEst?.returnSec ?? 16}s)
                                </div>
                              </div>
                              <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2">
                                <div className="text-[11px] text-[#AEC0C1]">Site Status</div>
                                <div
                                  className={`font-bold ${
                                    selectedNodeDepleted
                                      ? 'text-[#94A3B8]'
                                      : nodeActiveExpedition
                                        ? 'text-[#65B5CE]'
                                        : 'text-[#71BD88]'
                                  }`}
                                >
                                  {nodeActiveExpedition
                                    ? 'Expedition Active'
                                    : selectedNodeDepleted
                                      ? 'Depleted'
                                      : 'Ready to Scout'}
                                </div>
                                {selectedNode.visits !== undefined && selectedNode.visits > 0 && (
                                  <div className="text-[10px] text-[#AEC0C1] rf-nums">
                                    Visits: {selectedNode.visits}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Priority 4: Live Echo Settlement Telemetry when selecting an echo_city node */}
                            {selectedNode.kind === 'echo_city' && selectedEcho && (() => {
                              const statusMeta = getEchoStatusMeta(selectedEcho);
                              const sp = ensureEchoStockpile(selectedEcho);
                              const isAbandoned =
                                selectedEcho.status === 'abandoned' || selectedEcho.population <= 0;
                              const edicts = selectedEcho.edicts ?? [];
                              const recentChronicle = [...(selectedEcho.chronicle ?? [])].slice(-4).reverse();
                              const aidCooldownLeft =
                                selectedEcho.lastAidDay !== undefined
                                  ? Math.max(0, 4 - (state.day - selectedEcho.lastAidDay))
                                  : 0;

                              return (
                                <div className="rounded-xl bg-[#162226] border border-[#71BD88]/40 p-2.5 space-y-2">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71BD88]">
                                        Echo Settlement Live Status
                                      </span>
                                      {(selectedEcho.campLabel || selectedEcho.campBannerColor) && (
                                        <span
                                          data-testid="map-echo-pennant"
                                          className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/35 text-[#F1EDE2]"
                                        >
                                          <span
                                            className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                                            style={{
                                              backgroundColor:
                                                selectedEcho.campBannerColor || '#E8AD55',
                                            }}
                                            aria-hidden="true"
                                          />
                                          <span className="truncate max-w-[130px]">
                                            {selectedEcho.campLabel || selectedEcho.name}
                                          </span>
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className="text-[11px] font-extrabold px-2 py-0.5 rounded border"
                                      style={{
                                        color: statusMeta.color,
                                        borderColor: `${statusMeta.color}66`,
                                        backgroundColor: `${statusMeta.color}1F`,
                                      }}
                                    >
                                      {statusMeta.label}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                                    <div className="rounded-lg bg-[#11191C]/75 px-2 py-1.5 border border-[#AEC0C1]/15">
                                      <div className="text-[#AEC0C1]">Leadership</div>
                                      <div className="font-bold text-[#F1EDE2] truncate">
                                        {isAbandoned
                                          ? 'Uninhabited Ghost Outpost'
                                          : selectedEcho.leaderName ?? 'Settler Council'}
                                      </div>
                                      {!isAbandoned && selectedEcho.leaderTrait && (
                                        <div className="text-[10px] text-[#E8AD55]">{selectedEcho.leaderTrait}</div>
                                      )}
                                    </div>
                                    <div className="rounded-lg bg-[#11191C]/75 px-2 py-1.5 border border-[#AEC0C1]/15 rf-nums">
                                      <div className="text-[#AEC0C1]">Residents &amp; Trust</div>
                                      <div className="font-bold text-[#F1EDE2]">
                                        {selectedEcho.population} pop · GW{' '}
                                        {selectedEcho.goodwill >= 0 ? `+${selectedEcho.goodwill}` : selectedEcho.goodwill}
                                      </div>
                                      <div className="text-[10px] text-[#AEC0C1] capitalize">
                                        {selectedEcho.biome} biome
                                      </div>
                                    </div>
                                  </div>

                                  {/* Real Stockpile */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                                      <span>Real Storeroom Stockpile</span>
                                      {selectedEcho.salvaged && (
                                        <span className="text-[#F08076]">Salvaged Clean</span>
                                      )}
                                    </div>
                                    <div className="grid grid-cols-3 gap-1 text-[11px] rf-nums">
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Wood: <strong>{sp.wood}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Steel: <strong>{sp.steel}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Meals: <strong>{sp.meal}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Silver: <strong>{sp.silver}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Meds: <strong>{sp.medicine}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Stone: <strong>{sp.stone}</strong>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Policies / Edicts */}
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-bold uppercase text-[#AEC0C1] mr-1">
                                      Policy:
                                    </span>
                                    {edicts.length > 0 ? (
                                      edicts.map((ed) => (
                                        <span
                                          key={ed}
                                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#26363B] border border-[#E8AD55]/35 text-[#E8AD55]"
                                        >
                                          {formatEdictLabel(ed)}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[10px] text-[#AEC0C1]">Balanced Charter</span>
                                    )}
                                    {!isAbandoned && aidCooldownLeft > 0 && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1A543]/15 text-[#F1A543] rf-nums">
                                        Aid Cooldown: {aidCooldownLeft}d
                                      </span>
                                    )}
                                  </div>

                                  {/* Echo Chronicle */}
                                  {recentChronicle.length > 0 && (
                                    <div className="space-y-1 pt-1 border-t border-[#AEC0C1]/15">
                                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                                        Echo Chronicle
                                      </div>
                                      <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                                        {recentChronicle.map((entry, idx) => (
                                          <div
                                            key={idx}
                                            className="text-[11px] text-[#AEC0C1] leading-snug bg-[#11191C]/65 rounded px-2 py-1"
                                          >
                                            {entry}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {!selectedNodeDepleted && (
                              <div className="rounded-xl bg-[#162125] border border-[#65B5CE]/35 p-2.5">
                                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#65B5CE] mb-0.5">
                                  Projected Salvage &amp; Outcomes
                                </div>
                                <div className="text-xs text-[#F1EDE2]">{selectedNode.rewardSummary}</div>
                              </div>
                            )}

                            {/* Squad Picker (hidden when site is depleted) */}
                            {!nodeActiveExpedition && !selectedNodeDepleted && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-[#F1EDE2]">
                                    Select Expedition Squad ({validSquadIds.length}/3)
                                  </span>
                                  <span className="text-[11px] text-[#AEC0C1]">
                                    {availableColonists.length} healthy ready
                                  </span>
                                </div>

                                {availableColonists.length === 0 ? (
                                  <div className="rounded-xl bg-[#26363B] border border-[#F1A543]/40 p-2.5 text-xs text-[#F1A543]">
                                    No healthy colonists are available at camp right now.
                                  </div>
                                ) : (
                                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                                    {availableColonists.map((pawn) => {
                                      const picked = validSquadIds.includes(pawn.id);
                                      const top = getTopSkills(pawn);
                                      const doc = isActiveDoctor(pawn);
                                      const weaponName = WEAPONS[pawn.weapon]?.name ?? pawn.weapon;
                                      const ranged = isRangedWeapon(pawn.weapon);
                                      return (
                                        <button
                                          key={pawn.id}
                                          type="button"
                                          onClick={() => toggleSquadPawn(pawn.id)}
                                          className={`w-full min-h-[48px] text-left rounded-xl px-2.5 py-1.5 border transition flex items-center justify-between gap-2 ${
                                            picked
                                              ? 'bg-[#2E2A1E] border-[#E8AD55] shadow-sm'
                                              : 'bg-[#26363B]/75 border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <CharacterPortraitSVG pawn={pawn} size={32} />
                                            <div className="min-w-0">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-xs font-bold text-[#F1EDE2] truncate">
                                                  {pawn.name}
                                                </span>
                                                <span
                                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                    ranged
                                                      ? 'bg-[#71BD88]/18 text-[#71BD88]'
                                                      : 'bg-[#F1A543]/18 text-[#F1A543]'
                                                  }`}
                                                >
                                                  {weaponName}
                                                </span>
                                                {doc && (
                                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#E56358]/20 text-[#F08076]">
                                                    <Stethoscope className="w-3 h-3" />
                                                    Doc
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                                HP {Math.round(pawn.hp)}/{pawn.maxHp} ·{' '}
                                                {top.map((s) => `${s.label} ${s.val}`).join(' · ')}
                                              </div>
                                            </div>
                                          </div>
                                          <span
                                            className={`text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                                              picked
                                                ? 'bg-[#E8AD55] text-[#11191C]'
                                                : 'bg-[#11191C] text-[#AEC0C1]'
                                            }`}
                                          >
                                            {picked ? 'Assigned' : 'Pick'}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Honest Pre-Dispatch Squad & Home Readiness Card */}
                                {dispatchBriefing && (
                                  <div
                                    data-testid="squad-home-readiness"
                                    className="rounded-xl bg-[#162125] border border-[#AEC0C1]/30 p-2.5 space-y-2 text-[11px]"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold uppercase tracking-[0.08em] text-[#E8AD55] flex items-center gap-1">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Squad &amp; Home Readiness
                                      </span>
                                      {validSquadIds.length > 0 ? (
                                        <span
                                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                                            dispatchBriefing.hasRangedWeapon
                                              ? 'bg-[#71BD88]/18 border-[#71BD88]/50 text-[#71BD88]'
                                              : 'bg-[#F1A543]/18 border-[#F1A543]/55 text-[#F1A543]'
                                          }`}
                                        >
                                          {dispatchBriefing.hasRangedWeapon
                                            ? 'Ranged Armed'
                                            : 'Melee-Only'}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-[#AEC0C1]">
                                          Pick 1–3 scouts
                                        </span>
                                      )}
                                    </div>

                                    {/* Equipped Weapons & Peak Squad Skills */}
                                    <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-1">
                                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1]">
                                        <span>Equipped Weapons</span>
                                        {validSquadIds.length > 0 && (
                                          <span className="rf-nums text-[#F1EDE2]">
                                            Shoot {dispatchBriefing.bestShooting} · Int{' '}
                                            {dispatchBriefing.bestIntellectual} · Med{' '}
                                            {dispatchBriefing.bestMedical}
                                          </span>
                                        )}
                                      </div>
                                      {dispatchBriefing.equippedWeapons.length > 0 ? (
                                        <div className="flex flex-wrap gap-1">
                                          {dispatchBriefing.equippedWeapons.map((w) => (
                                            <span
                                              key={w.pawnId}
                                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                                w.ranged
                                                  ? 'bg-[#71BD88]/15 border-[#71BD88]/40 text-[#71BD88]'
                                                  : 'bg-[#F1A543]/15 border-[#F1A543]/40 text-[#F1A543]'
                                              }`}
                                            >
                                              {w.pawnName}: {WEAPONS[w.weapon]?.name ?? w.weapon}
                                            </span>
                                          ))}
                                        </div>
                                      ) : (
                                        <div className="text-[11px] text-[#AEC0C1]">
                                          No scouts assigned yet.
                                        </div>
                                      )}
                                    </div>

                                    {/* Amber Gear Warning Callout (Melee-only vs Turret Vault / Combat Site) */}
                                    {dispatchBriefing.gearWarning && (
                                      <div
                                        role="alert"
                                        className="rounded-lg bg-[#F1A543]/18 border border-[#F1A543]/75 p-2 flex items-start gap-2 text-[11px] text-[#FDE68A]"
                                      >
                                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F1A543]" />
                                        <div>
                                          <strong className="text-[#F1EDE2]">Gear Readiness Warning:</strong>{' '}
                                          {dispatchBriefing.gearWarning}
                                        </div>
                                      </div>
                                    )}

                                    {/* Staying at Camp + Trip Cost & Estimated Return */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-0.5">
                                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1]">
                                          Staying at Camp ({dispatchBriefing.stayingCount})
                                        </div>
                                        <div className="text-[11px] font-semibold text-[#F1EDE2] leading-snug">
                                          {dispatchBriefing.stayingNames.length > 0
                                            ? dispatchBriefing.stayingNames.join(', ')
                                            : 'Nobody — camp left unattended!'}
                                        </div>
                                        <div
                                          className={`text-[10px] font-bold ${
                                            dispatchBriefing.doctorStayingHome
                                              ? 'text-[#71BD88]'
                                              : 'text-[#F08076]'
                                          }`}
                                        >
                                          {dispatchBriefing.doctorStayingHome
                                            ? 'Doctor on duty at camp'
                                            : 'No healthy doctor staying home'}
                                        </div>
                                      </div>

                                      <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-0.5 rf-nums">
                                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1] flex items-center gap-1">
                                          <Clock className="w-3 h-3 text-[#65B5CE]" />
                                          Trip Cost &amp; Est. Return
                                        </div>
                                        <div className="text-[11px] font-bold text-[#F1EDE2]">
                                          ~{dispatchBriefing.travelHours}h sim round-trip
                                        </div>
                                        <div className="text-[10px] text-[#AEC0C1]">
                                          {dispatchBriefing.outboundHours}h out ·{' '}
                                          {dispatchBriefing.returnHours}h return
                                        </div>
                                        <div className="text-[10px] font-semibold text-[#E8AD55]">
                                          Est. Rations: ~{dispatchBriefing.mealConsumptionEstimate}{' '}
                                          Meal{dispatchBriefing.mealConsumptionEstimate === 1 ? '' : 's'}{' '}
                                          (Camp: {Math.max(0, Math.round(state.resources.meal ?? 0))})
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Real Colony Doctor Warning */}
                                {leavesNoDoctorAtHome && (
                                  <div
                                    role="alert"
                                    className="rounded-xl bg-[#B9382F]/25 border border-[#E56358] p-2.5 flex items-start gap-2 text-xs text-[#F08076]"
                                  >
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E56358]" />
                                    <div>
                                      <strong className="text-[#F1EDE2]">Colony Doctor Warning:</strong>{' '}
                                      Sending this squad leaves <strong>0 healthy doctors</strong> at
                                      camp! Injured colonists will not receive medical tending until
                                      the team returns.
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {selectedNode.discovered && !nodeActiveExpedition && (
                        <button
                          type="button"
                          disabled={selectedNodeDepleted || validSquadIds.length === 0}
                          onClick={handleLaunchExpedition}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-display text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center gap-2 transition ${
                            selectedNodeDepleted
                              ? 'bg-[#1C282D] border border-[#94A3B8]/35 text-[#94A3B8] cursor-not-allowed'
                              : 'rim-btn-brass disabled:opacity-40'
                          }`}
                        >
                          <Send className="w-4 h-4" />
                          {selectedNodeDepleted
                            ? 'Site Depleted — Already Explored'
                            : `Launch Expedition (${validSquadIds.length}/3)`}
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-[#AEC0C1] text-center py-8">
                      Select any site on the Drift-7 Sector Map to view its mission briefing.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: FACTIONS & MARKET                                       */}
          {/* ============================================================== */}
          {tab === 'factions' && (
            <div className="space-y-3">
              {/* Regional Supply & Demand Market Trends */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Regional Caravan Market Multipliers
                    </h3>
                  </div>
                  <span className="text-[11px] text-[#AEC0C1]">Updated daily at dawn</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {MARKET_RESOURCES.map((res) => {
                    const mult = state.marketMultipliers?.[res] ?? 1;
                    const pct = Math.round((mult - 1) * 100);
                    const meta = RESOURCE_META[res];
                    const isUp = pct > 2;
                    const isDown = pct < -2;
                    return (
                      <div
                        key={res}
                        className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <ResourceIcon type={res} className="w-4 h-4 shrink-0" />
                          <span className="text-xs font-bold text-[#F1EDE2]">{meta.label}</span>
                        </div>
                        <div
                          className={`text-xs font-extrabold rf-nums flex items-center gap-1 ${
                            isUp ? 'text-[#71BD88]' : isDown ? 'text-[#F08076]' : 'text-[#AEC0C1]'
                          }`}
                        >
                          {isUp ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : isDown ? (
                            <TrendingDown className="w-3.5 h-3.5" />
                          ) : null}
                          <span>
                            {pct > 0 ? `+${pct}%` : pct < 0 ? `${pct}%` : 'Steady'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#AEC0C1]">
                          {isUp ? 'High Demand' : isDown ? 'Surplus' : 'Normal Rate'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Factions Diplomatic Standing */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {factions.map((faction) => {
                  const stance = getFactionStance(faction.goodwill);
                  // Convert -100..+100 into 0..100 bar
                  const normalized = Math.max(0, Math.min(100, (faction.goodwill + 100) / 2));
                  return (
                    <div
                      key={faction.id}
                      className="rim-panel rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-[#11191C]"
                            style={{ backgroundColor: faction.color }}
                          />
                          <div className="min-w-0">
                            <h4 className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                              {faction.name}
                            </h4>
                            <div className="text-[11px] text-[#AEC0C1] rf-nums">
                              Military Strength {faction.strength}/10
                              {faction.isEchoColony ? ' · Legacy Settlement' : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 rf-nums"
                          style={{
                            color: stance.color,
                            borderColor: `${stance.color}66`,
                            backgroundColor: `${stance.color}1F`,
                          }}
                        >
                          {stance.label} ({faction.goodwill > 0 ? `+${faction.goodwill}` : faction.goodwill})
                        </span>
                      </div>

                      <p className="text-xs text-[#AEC0C1] leading-snug">{faction.description}</p>

                      {/* Goodwill Bar (-100 .. 0 .. +100) */}
                      <div className="space-y-1">
                        <div className="relative w-full h-2.5 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                          <div
                            className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#AEC0C1]/45 z-10"
                            aria-hidden="true"
                          />
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${normalized}%`,
                              backgroundColor: stance.color,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#AEC0C1] rf-nums">
                          <span>-100 Hostile</span>
                          <span>0</span>
                          <span>+100 Allied</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Regional Drift-7 World News Ticker */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#65B5CE]" />
                  <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Drift-7 Regional Dispatches
                  </h3>
                </div>
                {state.worldNews && state.worldNews.length > 0 ? (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {state.worldNews.map((headline, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-[#26363B]/75 border border-[#AEC0C1]/18 px-3 py-2 text-xs text-[#F1EDE2]"
                      >
                        {headline}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1]">
                    Orbital radio relays are quiet. Regional trade and faction dispatches arrive
                    each dawn.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: POLITICS & EDICTS                                       */}
          {/* ============================================================== */}
          {tab === 'politics' && (
            <div className="space-y-3">
              {/* Mayor & Active Personal Arcs Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Colony Mayor Card */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colony Leadership
                    </h3>
                  </div>

                  {mayorPawn ? (
                    <div className="flex items-center gap-3 rounded-xl bg-[#26363B] border border-[#E8AD55]/45 p-3">
                      <CharacterPortraitSVG pawn={mayorPawn} size={48} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-[#F1EDE2]">{mayorPawn.name}</span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55]">
                            Elected Mayor
                          </span>
                        </div>
                        <div className="text-xs text-[#AEC0C1]">
                          {mayorPawn.backstory ?? 'Frontier Pioneer'} · {mayorPawn.trait}
                        </div>
                        <div className="text-[11px] text-[#71BD88] mt-0.5">
                          Inspires colony cohesion and oversees Frontier Edicts.
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] p-3 text-sm text-[#BEC9CD]">
                      <strong className="text-[#FFF9F0]">
                        {last?.ended === 'death' ? `Vacant since ${last.name}’s death`
                          : last ? 'The mayor’s seat is vacant' : 'No mayor elected yet'}
                      </strong>
                      <p className="mt-1">With four residents at camp, the colony can elect a mayor at midnight.</p>
                    </div>
                  )}
                  {mayorPawn && last?.mandate && last.pawnId === mayorPawn.id && (
                    <div className="text-sm text-[#BEC9CD] leading-relaxed">
                      <p>{last.mandate.backers.length} votes · {last.mandate.reason}
                        {last.mandate.runnerUp && ' · Runner-up ' + last.mandate.runnerUp}</p>
                      <p className="text-[#FFCB75]">“I’ll {last.mandate.pledge} by Day {last.mandate.due}.”</p>
                      {last.mandate.outcome && <p>Pledge {last.mandate.outcome} ·
                        {' '}present supporters {last.mandate.outcome === 'kept' ? '+4' : '−3'} trust</p>}
                    </div>
                  )}
                  {steward && (
                    <p className="text-sm text-[#BEC9CD]">
                      {mayorPawn?.awayOnExpeditionId && <>{mayorPawn.name} is away. </>}
                      <strong className="text-[#FFCB75]">{steward.name}</strong> handles daily decisions as steward.
                    </p>
                  )}
                  {history.length > 0 && (
                    <details className="text-sm text-[#BEC9CD]">
                      <summary className="flex items-center min-h-[44px] cursor-pointer text-[#FFCB75]">
                        Mayor history
                      </summary>
                      {history.slice().reverse().map((term,index) => (
                        <div key={index} className="py-2 border-t border-[#334047]">
                          <strong>{term.name}</strong>
                          {term.electedDay != null && <> · Elected Day {term.electedDay}</>}
                          {term.ended === 'death' ? <> · Died{term.diedDay != null && <> Day {term.diedDay}</>}</>
                            : term.ended === 'left' ? ' · Left office' : ' · In office'}
                        </div>
                      ))}
                    </details>
                  )}
                  <TeachingRequest s={state} save={onMutate}/>
                </div>

                {/* Pending Colonist Suggestion */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-[#65B5CE]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colonist Council Proposal
                    </h3>
                  </div>

                  {state.pendingSuggestion ? (
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-2.5 rounded-xl bg-[#26363B] border border-[#65B5CE]/45 p-2.5">
                        {suggestionPawn && <CharacterPortraitSVG pawn={suggestionPawn} size={40} />}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#65B5CE]">
                            {state.pendingSuggestion.pawnName} speaks up:
                          </div>
                          <p className="text-xs text-[#F1EDE2] italic mt-0.5">
                            {state.pendingSuggestion.text}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (state.pendingSuggestion?.actionKind === 'build_desk') {
                              const result = requestPlan(state, 'desk');
                              onMutate();
                              if (focusProject(state)?.goal === 'desk') onPlans();
                              else setProposalFeedback(result);
                              return;
                            }
                            const opensPlan=appliance(state.pendingSuggestion?.actionKind);
                            resolveColonistSuggestion(state, true);
                            onMutate();
                            if (opensPlan) onPlans();
                          }}
                          className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold"
                        >
                          {state.pendingSuggestion.actionKind === 'build_desk'
                            ? 'Review Desk Plan'
                            : appliance(state.pendingSuggestion.actionKind) ? 'Support idea' : 'Approve Proposal (+6 Mood)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resolveColonistSuggestion(state, false);
                            onMutate();
                          }}
                          className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#AEC0C1]"
                        >
                          Not Right Now
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-3 text-xs text-[#AEC0C1]">
                      {state.civicIdea?.stage==='supported' ? 'Idea supported. Check power and staffing in Plans.' : project ? projectLine(project) :
                        'No proposals right now. Check colony plans to request a project or change who makes decisions.'}
                    </div>
                  )}
                  {proposalFeedback && <p role="status" className="text-xs text-[#E8AD55]">{proposalFeedback}</p>}
                  {state.pendingSuggestion?.actionKind !== 'build_desk' && (
                    <button type="button" onClick={onPlans}
                      className="min-h-[44px] w-full px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold">
                      View Colony Plans
                    </button>
                  )}
                </div>
              </div>

              {/* Owed Life Personal Arc Section */}
              {(state.owedLifeArc || owedFeedback) && (
                <div className="rim-panel rounded-2xl p-3.5 border-[#E8AD55]/55 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HeartHandshake className="w-4 h-4 text-[#E8AD55]" />
                      <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                        Owed Life Bond Story Arc
                      </h3>
                    </div>
                    {state.owedLifeArc && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55]">
                        {state.owedLifeArc.stage.replace('_', ' ')}
                      </span>
                    )}
                  </div>

                  {owedFeedback && (
                    <div className="rounded-xl bg-[#162823] border border-[#71BD88]/55 p-2.5 text-xs text-[#71BD88] font-semibold">
                      {owedFeedback}
                    </div>
                  )}

                  {state.owedLifeArc && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-[#AEC0C1] leading-relaxed">
                        <strong className="text-[#F1EDE2]">{state.owedLifeArc.savedName}</strong> owes
                        their life to{' '}
                        <strong className="text-[#F1EDE2]">{state.owedLifeArc.rescuerName}</strong>{' '}
                        (bonded Day {state.owedLifeArc.triggeredDay}).{' '}
                        {state.owedLifeArc.stage === 'quest_offered'
                          ? `${state.owedLifeArc.savedName} intercepted a distress relay from their missing kin pinned down by raiders in a nearby canyon and asks the colony to mount a rescue expedition.`
                          : state.owedLifeArc.stage === 'promised'
                            ? 'You promised to rescue their kin! Open the Sector Map tab and launch an expedition to the SOS Rescue Node.'
                            : state.owedLifeArc.outcome ?? 'The bond continues to shape colony morale.'}
                      </p>

                      {kinReport}
                      {state.owedLifeArc.stage === 'quest_offered' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('promise')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold"
                          >
                            Promise Rescue (Open SOS Site)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('delay')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F1A543]"
                          >
                            Delay for Now
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('decline')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-danger text-xs font-bold"
                          >
                            Decline Request
                          </button>
                        </div>
                      )}

                      {state.owedLifeArc.stage === 'promised' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNodeId('owed_life_kin');
                            setTab('map');
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-bold inline-flex items-center gap-2"
                        >
                          <Compass className="w-4 h-4" />
                          View Rescue Site on Sector Map
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 5 Colony Edicts */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Frontier Colony Edicts
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1]">
                    1 active edict at a time · Instant policy switch
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {COLONY_EDICTS.map((edict) => {
                    const active = (state.activeEdict ?? 'balanced') === edict.id;
                    return (
                      <div
                        key={edict.id}
                        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                          active
                            ? 'bg-[#29271E] border-[#E8AD55] shadow-md'
                            : 'rim-panel border-[#AEC0C1]/22'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rim-display text-base font-bold text-[#F1EDE2]">
                              {edict.name}
                            </span>
                            {active && (
                              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#E8AD55] text-[#11191C]">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="rounded-lg bg-[#11191C]/65 px-2.5 py-1.5 border border-[#71BD88]/30">
                            <div className="text-[11px] uppercase font-bold text-[#71BD88]">
                              Effect
                            </div>
                            <p className="text-xs text-[#F1EDE2]">{edict.effect}</p>
                          </div>
                          <div className="rounded-lg bg-[#11191C]/65 px-2.5 py-1.5 border border-[#F1A543]/30">
                            <div className="text-[11px] uppercase font-bold text-[#F1A543]">
                              Tradeoff
                            </div>
                            <p className="text-xs text-[#AEC0C1]">{edict.tradeoff}</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={active}
                          onClick={() => {
                            enactColonyEdict(state, edict.id);
                            onMutate();
                          }}
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                            active
                              ? 'bg-[#26363B] text-[#71BD88] border border-[#71BD88]/40 cursor-default'
                              : 'rim-btn-steel hover:border-[#E8AD55]'
                          }`}
                        >
                          {active ? 'Currently Enacted' : `Enact ${edict.name}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: ECHO & TIME-LAPSE                                       */}
          {/* ============================================================== */}
          {tab === 'legacy' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* 6-Second Colony Growth Time-Lapse Replay */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-[#A799D6]" />
                      <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                        Colony Growth Time-Lapse
                      </h3>
                    </div>
                    <span className="text-xs font-bold text-[#E8AD55] rf-nums">
                      Day {timelapseFrames[safeFrameIdx]?.day ?? state.day} ({safeFrameIdx + 1}/
                      {timelapseFrames.length})
                    </span>
                  </div>

                  <div className="rounded-xl overflow-hidden border border-[#AEC0C1]/25 bg-[#11191C]">
                    <canvas
                      ref={timelapseCanvasRef}
                      width={378}
                      height={252}
                      className="w-full h-auto block"
                    />
                  </div>

                  {/* Playback Controls */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (timelapseFrames.length <= 1) return;
                        if (safeFrameIdx >= timelapseFrames.length - 1) setFrameIdx(0);
                        setPlayingTimelapse((p) => !p);
                      }}
                      disabled={timelapseFrames.length <= 1}
                      className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-40"
                    >
                      {playingTimelapse ? (
                        <>
                          <Pause className="w-4 h-4" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" /> Play 6s Replay
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingTimelapse(false);
                        setFrameIdx(0);
                      }}
                      className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center shrink-0"
                      aria-label="Reset replay to Day 1"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, timelapseFrames.length - 1)}
                      value={safeFrameIdx}
                      onChange={(e) => {
                        setPlayingTimelapse(false);
                        setFrameIdx(Number(e.target.value));
                      }}
                      aria-label="Time-lapse day scrubber"
                      className="flex-1 accent-[#E8AD55]"
                    />
                  </div>

                  {/* Compact Legend */}
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#AEC0C1]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#B4763E]" /> Walls
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#58A86C]" /> Crops
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#65B5CE]" /> Power/Turrets
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#E8AD55]" /> Reactor
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#285A75]" /> Water
                    </span>
                  </div>

                  {(state.timelapseFrames?.length ?? 0) === 0 && (
                    <p className="text-[11px] text-[#AEC0C1]">
                      Showing live camp blueprint. Full time-lapse frames record automatically each
                      dawn starting Day 2.
                    </p>
                  )}
                </div>

                {/* Existing Echo Colonies Live Ledger */}
                <div className="pt-2.5 border-t border-[#AEC0C1]/18 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#F1EDE2]">
                      Echo Network Settlements ({state.echoColonies?.length ?? 0})
                    </div>
                    <span className="text-[10px] text-[#AEC0C1]">Simulated daily on Drift-7</span>
                  </div>
                  {state.echoColonies && state.echoColonies.length > 0 ? (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                      {state.echoColonies.map((ec) => {
                        const statusMeta = getEchoStatusMeta(ec);
                        const sp = ensureEchoStockpile(ec);
                        const isAbandoned = ec.status === 'abandoned' || ec.population <= 0;
                        const edicts = ec.edicts ?? [];
                        const recentChronicle = [...(ec.chronicle ?? [])].slice(-3).reverse();
                        return (
                          <div
                            key={ec.id}
                            className="rounded-xl bg-[#202D32] border border-[#AEC0C1]/25 p-2.5 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <div className="font-bold text-[#F1EDE2] truncate">{ec.name}</div>
                                  {(ec.campLabel || ec.campBannerColor) && (
                                    <span
                                      data-testid="echo-ledger-pennant"
                                      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/35 text-[#F1EDE2]"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                                        style={{
                                          backgroundColor: ec.campBannerColor || '#E8AD55',
                                        }}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate max-w-[130px]">
                                        {ec.campLabel || ec.name}
                                      </span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] capitalize rf-nums">
                                  {ec.biome} · Day {ec.dayFounded}–{ec.dayArchived} · {ec.population} pop
                                  {!isAbandoned ? ` · GW ${ec.goodwill >= 0 ? `+${ec.goodwill}` : ec.goodwill}` : ''}
                                </div>
                              </div>
                              <span
                                className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border shrink-0"
                                style={{
                                  color: statusMeta.color,
                                  borderColor: `${statusMeta.color}66`,
                                  backgroundColor: `${statusMeta.color}1F`,
                                }}
                              >
                                {statusMeta.label}
                              </span>
                            </div>

                            {/* Leader & Policies */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <span className="text-[#AEC0C1]">
                                Leader:{' '}
                                <strong className="text-[#F1EDE2]">
                                  {isAbandoned
                                    ? 'Uninhabited Ghost Outpost'
                                    : ec.leaderName ?? 'Settler Council'}
                                </strong>
                                {!isAbandoned && ec.leaderTrait ? (
                                  <span className="text-[#E8AD55]"> ({ec.leaderTrait})</span>
                                ) : null}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {edicts.length > 0 ? (
                                  edicts.map((ed) => (
                                    <span
                                      key={ed}
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#E8AD55]/35 text-[#E8AD55]"
                                    >
                                      {formatEdictLabel(ed)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#11191C] text-[#AEC0C1]">
                                    Balanced Charter
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Real Stockpile */}
                            <div className="grid grid-cols-3 gap-1 text-[10px] rf-nums">
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Wood <strong>{sp.wood}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Steel <strong>{sp.steel}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Meals <strong>{sp.meal}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Silver <strong>{sp.silver}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Meds <strong>{sp.medicine}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Stone <strong>{sp.stone}</strong>
                              </div>
                            </div>
                            {ec.salvaged && (
                              <div className="text-[10px] font-bold text-[#F08076]">
                                Storeroom salvaged clean — no supplies remain.
                              </div>
                            )}

                            {/* Latest Chronicle */}
                            {recentChronicle.length > 0 && (
                              <div className="space-y-1 pt-1 border-t border-[#AEC0C1]/15">
                                <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                                  Latest Chronicle
                                </div>
                                {recentChronicle.map((line, i) => (
                                  <div
                                    key={i}
                                    className="text-[11px] text-[#AEC0C1] leading-snug bg-[#11191C]/65 rounded px-2 py-1"
                                  >
                                    {line}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#AEC0C1]">
                      No Echo settlements archived yet. Migrating turns your remaining colonists and
                      real storeroom into an autonomous settlement (or silent outpost if everyone
                      departs) on Drift-7!
                    </p>
                  )}
                </div>
              </div>

              {/* Echo Network Migration Wizard */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#71BD88]">
                      New Game+ · Persistent World
                    </div>
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      Echo Network Migration
                    </h3>
                    <p className="text-xs text-[#AEC0C1] mt-0.5 leading-relaxed">
                      Archive <strong className="text-[#F1EDE2]">{state.colonyName}</strong> on the
                      Drift-7 Sector Map with its real remaining residents and storeroom, and
                      dispatch up to <strong className="text-[#E8AD55]">3 veterans</strong> to found
                      a new frontier outpost!
                    </p>
                  </div>

                  {/* New Colony Name */}
                  <div className="space-y-1">
                    <label
                      htmlFor="echo-colony-name"
                      className="text-xs font-bold text-[#F1EDE2] block"
                    >
                      New Outpost Name
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="echo-colony-name"
                        type="text"
                        maxLength={20}
                        value={echoColonyName}
                        onChange={(e) => setEchoColonyName(e.target.value)}
                        className="flex-1 min-h-[44px] rounded-xl bg-[#11191C] border border-[#AEC0C1]/30 px-3 text-sm font-bold text-[#F1EDE2] focus:border-[#E8AD55] outline-none"
                        placeholder="New Outpost Name"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const pool = ECHO_NAME_PRESETS.filter((n) => n !== echoColonyName);
                          setEchoColonyName(pool[Math.floor(Math.random() * pool.length)]);
                        }}
                        className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#E8AD55]"
                        aria-label="Randomize new outpost name"
                      >
                        <Dices className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Target Biome */}
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[#F1EDE2]">Target Biome</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {BIOME_CHOICES.map((b) => {
                        const active = echoTargetBiome === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setEchoTargetBiome(b.id)}
                            className={`min-h-[44px] rounded-xl px-2 py-2 border text-center transition ${
                              active
                                ? 'bg-[#2E2A1E] border-[#E8AD55] text-[#F1EDE2]'
                                : 'bg-[#26363B] border-[#AEC0C1]/20 text-[#AEC0C1] hover:text-[#F1EDE2]'
                            }`}
                          >
                            <div className="text-xs font-bold">{b.name}</div>
                            <div className="text-[11px] opacity-80 truncate">{b.note.split(',')[0]}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Select up to 3 Veterans */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#F1EDE2] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#E8AD55]" />
                        Carry Up to 3 Veterans ({validEchoVeteranIds.length}/3)
                      </span>
                      <span className="text-[11px] text-[#AEC0C1]">Keep skills &amp; gear</span>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {livingColonists.map((pawn) => {
                        const picked = validEchoVeteranIds.includes(pawn.id);
                        const hold=veteranBlock(state,pawn);
                        return (
                          <button
                            key={pawn.id}
                            type="button"
                            disabled={!!hold}
                            onClick={() => toggleEchoVeteran(pawn.id)}
                            className={`w-full min-h-[44px] text-left rounded-xl px-2.5 py-1.5 border transition flex items-center justify-between gap-2 ${
                              picked
                                ? 'bg-[#1C3227] border-[#71BD88]'
                                : 'bg-[#26363B]/75 border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CharacterPortraitSVG pawn={pawn} size={32} />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#F1EDE2] truncate">
                                  {pawn.name}{' '}
                                  <span className="text-[11px] font-semibold text-[#AEC0C1]">
                                    · {pawn.trait}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                  {getTopSkills(pawn)
                                    .map((s) => `${s.label} ${s.val}`)
                                    .join(' · ')}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                                picked
                                  ? 'bg-[#71BD88] text-[#11191C]'
                                  : 'bg-[#11191C] text-[#AEC0C1]'
                              }`}
                            >
                              {hold || (picked ? 'Leaving' : 'Staying')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Truthful Echo Migration Preview: Who Leaves vs Who Stays, Skills & Leftover Stockpile */}
                  <div className="rounded-xl bg-[#162125] border border-[#AEC0C1]/25 p-2.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                          Migration Impact Preview
                        </span>
                        {(state.firstLight?.campLabel || state.firstLight?.campBannerColor) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/30 text-[#F1EDE2]">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                              style={{
                                backgroundColor: state.firstLight?.campBannerColor || '#E8AD55',
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate max-w-[120px]">
                              {state.firstLight?.campLabel || state.colonyName}
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-bold rf-nums text-[#AEC0C1]">
                        {leavingVeterans.length} leaving · {stayingColonists.length} staying
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      <div className="rounded-lg bg-[#11191C]/80 border border-[#71BD88]/30 p-2 space-y-0.5">
                        <div className="font-bold text-[#71BD88]">
                          Departing Veterans ({leavingVeterans.length})
                        </div>
                        <div className="text-[#F1EDE2]">
                          {leavingVeterans.length > 0
                            ? leavingVeterans.map((p) => p.name).join(', ')
                            : 'None selected (fresh crew)'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#11191C]/80 border border-[#E8AD55]/30 p-2 space-y-0.5">
                        <div className="font-bold text-[#E8AD55]">
                          Staying at {state.colonyName} ({stayingColonists.length})
                        </div>
                        <div className="text-[#F1EDE2]">
                          {stayingColonists.length > 0
                            ? stayingColonists.map((p) => p.name).join(', ')
                            : 'Nobody — Ghost Outpost'}
                        </div>
                        {predictedEchoLeader && (
                          <div className="text-[10px] text-[#71BD88]">
                            Projected Leader: <strong>{predictedEchoLeader.name}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Best Skills Leaving vs Staying */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                        Peak Skills (Leaving / Staying)
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[10px] rf-nums">
                        {MIGRATION_KEY_SKILLS.map((sk) => {
                          const leaveMax =
                            leavingVeterans.length > 0
                              ? Math.max(...leavingVeterans.map((p) => p.skills[sk]))
                              : 0;
                          const stayMax =
                            stayingColonists.length > 0
                              ? Math.max(...stayingColonists.map((p) => p.skills[sk]))
                              : 0;
                          const stayZero = stayingColonists.length === 0 || stayMax === 0;
                          return (
                            <div
                              key={sk}
                              className="rounded bg-[#11191C]/75 px-1.5 py-1 flex items-center justify-between"
                            >
                              <span className="text-[#AEC0C1]">{SKILL_LABELS[sk]}</span>
                              <span>
                                <strong className="text-[#71BD88]">{leaveMax}</strong>
                                <span className="text-[#AEC0C1]">/</span>
                                <strong className={stayZero ? 'text-[#F08076]' : 'text-[#E8AD55]'}>
                                  {stayMax}
                                </strong>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Real Leftover Stockpile */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                        Real Leftover Stockpile Archived at {state.colonyName}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] rf-nums text-[#F1EDE2]">
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Wood <strong>{Math.max(0, Math.round(state.resources.wood ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Steel <strong>{Math.max(0, Math.round(state.resources.steel ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Stone <strong>{Math.max(0, Math.round(state.resources.stone ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Meals <strong>{Math.max(0, Math.round(state.resources.meal ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Meds <strong>{Math.max(0, Math.round(state.resources.medicine ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Silver <strong>{Math.max(0, Math.round(state.resources.silver ?? 0))}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Explicit Warning when migrating everyone */}
                    {stayingColonists.length === 0 && (
                      <div
                        role="alert"
                        className="rounded-lg bg-[#B9382F]/25 border border-[#E56358] p-2 flex items-start gap-2 text-[11px] text-[#F08076]"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E56358]" />
                        <div>
                          <strong className="text-[#F1EDE2]">Abandoned Outpost Warning:</strong>{' '}
                          Migrating all living colonists leaves <strong>0 residents</strong> behind.{' '}
                          <strong>{state.colonyName}</strong> will become an uninhabited{' '}
                          <strong>Abandoned Outpost</strong> (no future supply pods — only leftover
                          storeroom salvage).
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Confirm Migration */}
                <div className="pt-2 border-t border-[#AEC0C1]/18">
                  {arrivalCare>0 && <p className="text-xs text-[#F1EDE2] mb-2">Arrival care for the wounded uses {arrivalCare} medicine from the new colony.</p>}
                  {migrationHold && <p role="status" className="text-xs text-[#E8AD55] mb-2">{migrationHold}</p>}
                  {!confirmEchoMigrate ? (
                    <button
                      type="button"
                      disabled={!!migrationHold}
                      onClick={() => setConfirmEchoMigrate(true)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-btn-brass rim-display text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center gap-2"
                    >
                      <Globe2 className="w-4 h-4" />
                      Prepare Echo Migration
                    </button>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] border border-[#E8AD55] p-2.5 space-y-2">
                      <div className="flex items-start gap-2 text-xs text-[#F1EDE2]">
                        <ShieldAlert className="w-4 h-4 text-[#E8AD55] shrink-0 mt-0.5" />
                        <span>
                          Archive <strong>{state.colonyName}</strong> as{' '}
                          {stayingColonists.length === 0 ? (
                            <strong className="text-[#F08076]">an Abandoned Ghost Outpost (0 pop)</strong>
                          ) : (
                            <>
                              an autonomous Echo Settlement ({stayingColonists.length} staying under{' '}
                              <strong>{predictedEchoLeader?.name ?? 'Settlers'}</strong>)
                            </>
                          )}{' '}
                          and launch{' '}
                          <strong>{echoColonyName.trim() || `${state.colonyName} II`}</strong> in{' '}
                          <strong className="capitalize">{echoTargetBiome}</strong>?
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!!migrationHold}
                          onClick={handleEchoMigrate}
                          className="min-h-[44px] rounded-xl rim-btn-brass text-xs font-extrabold"
                        >
                          Confirm Launch
                        </button>
                        <button
                          type="button"
                          onClick={() => state.victory ? onClose() : setConfirmEchoMigrate(false)}
                          className="min-h-[44px] rounded-xl rim-btn-steel text-xs font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <footer className="rf-world-footer shrink-0 flex items-center gap-3 bg-[#11191C] border-t border-white/10 px-3 py-2">
          {state.speed === 0 && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#AEC0C1]">
              <Pause size={14} aria-hidden="true" /> Paused
            </span>
          )}
          <button type="button" onClick={onClose}
            className="rim-btn-brass ml-auto flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl min-h-[46px] px-3 text-sm font-bold">
            <ArrowLeft size={18} aria-hidden="true" /> Back to Colony
          </button>
        </footer>
      </div>
    </div>
  );
};
