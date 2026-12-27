import { professionOf, limitationOf } from '../game/crew';
import { recovering, rescueLabel, urgentPatient } from '../game/ai/rescue';
import { summarizeColonistExplainability } from './WorkshopReport';
export { summarizeColonistExplainability } from './WorkshopReport';
import { focusProject } from '../game/ai/projects';
import { isProjectJob, watchActivity } from './WatchBar';
import { projectLabel } from '../game/ai/planTypes';
import { buildCoalescedTimelineMemories } from '../game/story/profileTimeline';
import { readyToHarvest } from '../game/harvest';
import React, { useMemo } from 'react';
import { wildlifeIdentity } from '../game/character/wildlife';
import {
  AlertTriangle,
  Compass,
  Crosshair,
  Crown,
  Heart,
  HeartPulse,
  MapPin,
  Pin,
  Shield,
  Sparkles,
  Swords,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { ROLE_LABELS, TRAIT_POOL, WEAPONS } from '../game/constants';
import { getPawnJourney, isAtCamp, hasArrived } from '../game/character/journey';
import {
  EXPRESSION_LABELS,
  resolveExpression,
} from '../game/character/expressions';
import {
  commandRescuePawn,
  getPrisonerRecruitCost,
  openVisitorProfile,
  ransomPrisoner,
  recruitDownedRaider,
  toggleDraft,
  togglePawnPinned,
  canApplyAidNow,
  useFieldMedkit,
} from '../game/engine';
import type { BodyPartSlot, GameState, Pawn } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import type { ProfileTab } from './CharacterProfileModal';
import { BODY_PART_NAMES } from './HealthBodyMapSVG';

export interface ColonistInspectorProps {
  state: GameState;
  pawn: Pawn;
  isLandscape?: boolean;
  onClose: () => void;
  onLocate: (x: number, y: number) => void;
  onOpenWorld?: () => void;
  onOpenFullProfile: (pawnId: string, tab?: ProfileTab) => void;
  onMutate: () => void;
  onFollow?: (id: string) => void;
  onPlans?: () => void;
  onTakeOver?: (id:string,version:number) => void;
}

interface UrgentConcern {
  label: string;
  severity: 'danger' | 'warn';
}

function getMostUrgentConcern(state: GameState, pawn: Pawn): UrgentConcern | null {
  if (pawn.dead) {
    return { label: wildlifeIdentity(pawn) ? 'Dead' : 'Fallen Colonist', severity: 'danger' };
  }

  if (pawn.mentalBreakUntil > state.gameTime) {
    const breakName = (pawn.mentalBreakType ?? 'stress').replace(/_/g, ' ');
    return {
      label: `Mental Break: ${breakName.charAt(0).toUpperCase() + breakName.slice(1)}`,
      severity: 'danger',
    };
  }

  // Check highest bleeding limb from live per-limb bodyParts
  if (pawn.bodyParts) {
    const slots = Object.keys(pawn.bodyParts) as BodyPartSlot[];
    let worstBleedSlot: BodyPartSlot | null = null;
    let worstBleed = 0.02;
    for (const slot of slots) {
      const part = pawn.bodyParts[slot];
      if (part && part.bleeding > worstBleed) {
        worstBleed = part.bleeding;
        worstBleedSlot = slot;
      }
    }
    if (worstBleedSlot) {
      const part = pawn.bodyParts[worstBleedSlot];
      return {
        label: `Bleeding: ${BODY_PART_NAMES[worstBleedSlot].full}${part.injuryLabel ? ` (${part.injuryLabel})` : ''}`,
        severity: 'danger',
      };
    }
  }

  if (pawn.bleeding > 0.05) {
    return { label: 'Active Bleeding — Needs Tending', severity: 'danger' };
  }

  if (pawn.downed) {
    return {
      label: pawn.faction === 'raider' ? 'Captured Prisoner (Downed)' : 'Downed — Needs Rescue',
      severity: pawn.faction === 'raider' ? 'warn' : 'danger',
    };
  }

  if (pawn.illness && pawn.illness.severity > 0.1) {
    const immPct = Math.round(pawn.illness.immunity * 100);
    return {
      label: `${pawn.illness.name} (${immPct}% Immunity)`,
      severity: pawn.illness.severity > 0.55 ? 'danger' : 'warn',
    };
  }

  if (pawn.faction === 'colony' && pawn.food < 20) {
    return { label: `Starving (${Math.round(pawn.food)}% Food)`, severity: 'danger' };
  }

  if (pawn.bodyParts) {
    const slots = Object.keys(pawn.bodyParts) as BodyPartSlot[];
    const severeSlot =
      slots.find((s) => pawn.bodyParts?.[s]?.status === 'critical') ??
      slots.find((s) => pawn.bodyParts?.[s]?.status === 'wounded');
    if (severeSlot) {
      const part = pawn.bodyParts[severeSlot];
      return {
        label: `${part.status === 'critical' ? 'Critical' : 'Wounded'}: ${BODY_PART_NAMES[severeSlot].full}`,
        severity: part.status === 'critical' ? 'danger' : 'warn',
      };
    }
  }

  if (pawn.faction === 'colony' && pawn.rest < 15) {
    return { label: `Exhausted (${Math.round(pawn.rest)}% Rest)`, severity: 'warn' };
  }

  if (pawn.faction === 'colony' && pawn.mood < 28) {
    return { label: `Mental Break Risk (${Math.round(pawn.mood)}% Mood)`, severity: 'warn' };
  }

  return null;
}

function workContext(state: GameState, pawn: Pawn) {
  const project = state.autonomy?.projects.find(p=>isProjectJob(pawn,p)) ?? focusProject(state);
  const assigned = project && (isProjectJob(pawn, project) || project.ownerId === pawn.id ||
    project.crew?.includes(pawn.id)) ? project : undefined;
  const projectBlocked = assigned?.blocked || (assigned?.status === 'paused' ? 'Project on hold' : undefined);
  const explain = summarizeColonistExplainability(state, pawn, projectBlocked);
  const interrupted = explain.isInterrupted;
  const why = explain.currentReason;
  const title = assigned && projectLabel(assigned, true);
  let next = 'Recheck needs and priorities';
  if (interrupted) next = pawn.drafted ? 'Tap an enemy or a destination' : 'Recover';
  else if (pawn.path.length && pawn.job.type === 'sleep') next = 'Rest on arrival';
  else if (pawn.job.type==='warm_up') next = 'Warm up before going outside';
  else if (pawn.job.type==='eat') next = pawn.path.length?'Eat on arrival':'Finish this meal';
  else if (assigned?.blocked) next = 'Wait until work is safe';
  else if (assigned?.status === 'gathering') next = assigned.goal === 'wood' ?
    'Restock the wood supply' : `Plan the ${title?.toLowerCase()} when timber arrives`;
  else if (assigned?.status === 'building') next = `${title} · ${assigned.completed}/${assigned.total} built`;
  else if (assigned?.status === 'proposed') next = `${title} · Awaiting approval`;
  else if (assigned?.status === 'operational') next = assigned.goal === 'dorm' ? 'Rest when tired' :
    assigned.goal==='table' ? 'Eat when hungry' : assigned.goal==='desk'?'Research when scheduled':'Recheck needs and priorities';
  else if (pawn.path.length) next = 'Reach the destination';
  const blocked = explain.blocker ?? (interrupted ? 'Routine work on hold' : undefined);
  const trust = state.autonomy?.projects.reduce((total, p) =>
    p.proposerId === pawn.id ? total + (p.trust ?? 0) : total, 0);
  return { why, next, blocked, trust, assigned, explain };
}

export const ColonistInspector: React.FC<ColonistInspectorProps> = ({
  state,
  pawn,
  isLandscape = false,
  onClose,
  onLocate,
  onOpenWorld,
  onOpenFullProfile,
  onMutate,
  onFollow,
  onPlans,
  onTakeOver,
}) => {
  const visit = state.deerShelter;
  const trail = visit && !pawn.dead && (visit.deerId === pawn.id || visit.petId === pawn.id) ? visit : null;
  const berries = trail?.stage === 'found' ? state.tiles[trail.targetY]?.[trail.targetX] : null;
  const isColony = pawn.faction === 'colony';
  const isRaiderPrisoner = pawn.faction === 'raider' && pawn.downed && !pawn.dead;
  const isVisitorOrTrader = (pawn.faction === 'visitor' || pawn.faction === 'trader') && !pawn.dead;
  const isHardPaused = state.speed === 0 && !canApplyAidNow(state, pawn);

  const hasHostiles = useMemo(
    () =>
      state.pawns.some(
        (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
      ),
    [state.pawns]
  );

  const isRally = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);
  const expression = resolveExpression(pawn, hasHostiles, isRally);
  const expressionLabel = expression === 'sad' && (pawn.mourning?.until ?? 0) > state.gameTime
    ? 'Grieving' : EXPRESSION_LABELS[expression];
  const journey = getPawnJourney(state, pawn);
  const isAway = !isAtCamp(pawn) || Boolean(journey);
  const concern = getMostUrgentConcern(state, pawn);
  const work = isColony && !pawn.dead && !isAway ? workContext(state, pawn) : null;
  const memories = isColony ? buildCoalescedTimelineMemories(pawn.memories ?? []) : [];
  const moment = memories.find(item => item.summary && item.memory.kind !== 'chat') ??
    memories.find(item => item.summary);
  const personal = pawn.memories?.find(m=>m.eventId?.startsWith('life-') || m.eventId?.startsWith('river-'));
  const day = personal?.day ?? moment?.memory.day ?? pawn.lifeStats?.joinedDay;
  const targetId=work?.assigned?.id, targetVersion=work?.assigned?.version;

  const isCriticalDanger =
    isColony &&
    !pawn.dead &&
    !isAway &&
    (urgentPatient(pawn) || pawn.bleeding > 0.05);

  const criticalHelperInfo = isCriticalDanger ? rescueLabel(state, pawn) : null;

  const traitDef = useMemo(
    () => TRAIT_POOL.find((t) => t.name === pawn.trait),
    [pawn.trait]
  );

  const hpPct = Math.max(0, Math.min(100, (pawn.hp / Math.max(1, pawn.maxHp)) * 100));
  const hpColor = hpPct >= 65 ? '#71BD88' : hpPct >= 35 ? '#F1A543' : '#E56358';
  const moodPct = Math.max(0, Math.min(100, pawn.mood));
  const moodColor = moodPct >= 60 ? '#71BD88' : moodPct >= 32 ? '#F1A543' : '#E56358';

  const weaponDef = WEAPONS[pawn.weapon] ?? WEAPONS.fists;
  const needsMedical =
    isColony &&
    !pawn.dead &&
    (pawn.downed || pawn.bleeding > 0 || pawn.hp < pawn.maxHp || Boolean(pawn.illness));

  const medkitCooldownLeft =
    pawn.medicalRecoveryUntil && pawn.medicalRecoveryUntil > state.gameTime
      ? Math.ceil(pawn.medicalRecoveryUntil - state.gameTime)
      : 0;
  const stabilized = recovering(state, pawn);
  const recoveryLabel = pawn.downed && pawn.stabilizedWhileDown
    ? 'Stabilized · needs rescue'
    : `Ready in ${medkitCooldownLeft}s`;
  const medkitDisabled =
    Boolean(pawn.awayOnExpeditionId) ||
    !needsMedical ||
    isHardPaused ||
    state.resources.medicine < 1 ||
    stabilized;
  const medkitTooltip = !needsMedical
    ? `${pawn.name} has no active injuries or illness`
    : isHardPaused
      ? 'Simulation is paused — unpause to apply Field Medkit'
      : state.resources.medicine < 1
        ? 'No Medicine available in stockpile'
        : stabilized
          ? recoveryLabel
          : 'Use 1 Medicine to stop bleeding & restore +18 HP';

  const recruitCost = getPrisonerRecruitCost(state);
  const canAffordRecruit = state.resources.silver >= recruitCost;
  const wasFriendlyPrisoner =
    pawn.factionId === 'starfarer_guild' || pawn.factionId === 'outlander_union';
  const ransomPayout = wasFriendlyPrisoner ? 25 : 75;

  const isMayor = Boolean(pawn.isMayor || state.mayorId === pawn.id);

  // Active top role tag for compact context
  const primaryRoleLabel = useMemo(() => {
    if (!isColony) return null;
    const roles = Object.keys(ROLE_LABELS) as Array<keyof typeof ROLE_LABELS>;
    let bestRole: keyof typeof ROLE_LABELS | null = null;
    let bestPrio = 99;
    for (const r of roles) {
      if (!pawn.roles[r]) continue;
      const p = pawn.priorities?.[r] ?? 2;
      if (p > 0 && p < bestPrio) {
        bestPrio = p;
        bestRole = r;
      }
    }
    return bestRole ? ROLE_LABELS[bestRole].label : null;
  }, [isColony, pawn.priorities, pawn.roles]);

  const handleTogglePin = () => {
    if (togglePawnPinned(state, pawn.id)) {
      onMutate();
    }
  };

  const handleToggleDraft = () => {
    toggleDraft(state, pawn.id);
    onMutate();
  };

  const handleRescue = () => {
    if (criticalHelperInfo?.button && commandRescuePawn(state, pawn.id, criticalHelperInfo.button === 'Release one medic')) {
      onMutate();
    }
  };

  const handleMedkit = () => {
    if (medkitDisabled) return;
    if (useFieldMedkit(state, pawn.id)) {
      onMutate();
    }
  };

  const handleRecruit = () => {
    if (recruitDownedRaider(state, pawn.id)) {
      onMutate();
    }
  };

  const handleRansom = () => {
    if (ransomPrisoner(state, pawn.id)) {
      onMutate();
      onClose();
    }
  };

  const handleOpenVisitor = () => {
    if (openVisitorProfile(state, pawn.id)) {
      onMutate();
    }
  };

  const portrait = (
    <CharacterPortraitSVG
      pawn={pawn}
      size={isLandscape ? 44 : 56}
      hasHostiles={hasHostiles}
      isRally={isRally}
      memorial={pawn.dead}
    />
  );

  return (
    <div
      className={`rp-inspector ${
        isLandscape
          ? 'w-[272px] p-2 max-h-[calc(100dvh-118px)]'
          : 'w-full max-w-[420px] p-3 max-h-[calc(100dvh-140px)]'
      } overflow-y-auto no-scrollbar rim-panel rounded-2xl text-[#F1EDE2] pointer-events-auto`}
      role="region"
      aria-label={`Quick inspector for ${pawn.name}`}
    >
      {/* Top Row: Portrait, Identity, Pin & Close */}
      <div className="flex items-start gap-2">
        {isColony ? (
          <button
            type="button"
            onClick={() => onOpenFullProfile(pawn.id)}
            className="shrink-0 min-h-[44px] min-w-[44px] rounded-xl overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E8AD55]"
            aria-label={`Open ${pawn.name}’s full profile`}
          >
            {portrait}
          </button>
        ) : (
          <div className="shrink-0 rounded-xl overflow-hidden">{portrait}</div>
        )}

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className={`rim-display ${isLandscape ? 'text-sm' : 'text-base'} font-bold text-[#F1EDE2] leading-tight truncate`}>
              {pawn.name}
            </h3>
            {isMayor && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/50 text-[#E8AD55] text-[10px] font-bold leading-none"
                title="Elected Colony Mayor"
              >
                <Crown className="w-3 h-3" />
                Mayor
              </span>
            )}
            {pawn.age !== undefined && (
              <span className="text-[10px] text-[#AEC0C1] rf-nums font-medium">
                Age {pawn.age}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 mt-0.5 min-w-0 flex-wrap">
            <span className="text-[13px] text-[#BEC9CD]">
              {wildlifeIdentity(pawn) || pawn.backstory ||
                (pawn.faction === 'raider'
                  ? 'Hostile Raider'
                  : pawn.faction === 'trader'
                    ? 'Caravan Merchant'
                    : pawn.faction === 'visitor'
                      ? 'Frontier Traveler'
                      : pawn.faction === 'pet'
                        ? 'Colony Companion'
                        : 'Frontier Settler')}
            </span>
            {isLandscape && pawn.trait && (
              <span
                title={pawn.traitDesc}
                className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold leading-none border ${
                  traitDef?.flaw
                    ? 'bg-[#F1A543]/15 text-[#F1A543] border-[#F1A543]/40'
                    : 'bg-[#26363B] text-[#E8AD55] border-[#E8AD55]/35'
                }`}
              >
                {pawn.trait}
              </span>
            )}
          </div>

          {!isLandscape && (
            <div className="flex items-center gap-1.5 flex-wrap mt-1">
              {pawn.trait && (
                <span
                  title={pawn.traitDesc}
                  className={`text-[11px] px-1.5 py-0.5 rounded font-semibold leading-none border ${
                    traitDef?.flaw
                      ? 'bg-[#F1A543]/15 text-[#F1A543] border-[#F1A543]/40'
                      : 'bg-[#26363B] text-[#E8AD55] border-[#E8AD55]/35'
                  }`}
                >
                  {pawn.trait}
                </span>
              )}
              {primaryRoleLabel && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#26363B] text-[#AEC0C1] border border-white/10 font-medium leading-none">
                  {primaryRoleLabel}
                </span>
              )}
              {pawn.drafted && pawn.inCover && (
                <span
                  className="text-[11px] px-1.5 py-0.5 rounded bg-[#65B5CE]/20 text-[#65B5CE] border border-[#65B5CE]/45 font-semibold leading-none"
                  title="In Ballistic Cover"
                >
                  In Cover
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
          {isColony && !pawn.dead && (
            <button
              type="button"
              onClick={handleTogglePin}
              aria-label={pawn.pinned ? 'Unpin colonist' : 'Pin colonist'}
              aria-pressed={Boolean(pawn.pinned)}
              title={pawn.pinned ? 'Unpin from HUD strip' : 'Pin colonist'}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition border ${
                pawn.pinned
                  ? 'bg-[#E8AD55]/20 border-[#E8AD55]/60 text-[#E8AD55]'
                  : 'bg-transparent border-transparent text-[#AEC0C1] hover:bg-white/10 hover:text-[#F1EDE2]'
              }`}
            >
              <Pin className={`w-4 h-4 ${pawn.pinned ? 'fill-[#E8AD55]' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#AEC0C1] hover:bg-white/10 hover:text-[#F1EDE2] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Expression & Current Activity */}
      <div className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#11191C]/80 border border-white/10 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#65B5CE] shrink-0">
          {expressionLabel}
        </span>
        <span className="text-sm text-[#FFF9F0] font-semibold text-right">
          {work && <span className="text-[#AEC0C1]">Now · </span>}
          {isAway
            ? journey?.isScout
              ? 'Scouting Trail'
              : 'On Expedition'
            : pawn.faction === 'wildlife' && pawn.job.label === 'Grazing' && pawn.path.length
              ? 'Roaming'
              : watchActivity(pawn)}
        </span>
      </div>

      {trail?.stage === 'waiting' && (
        <p className="mt-2 text-xs text-[#E8AD55]">The deer is sheltering. Watch where it goes when the rain stops.</p>
      )}
      {trail?.stage === 'trail' && (
        <p className="mt-2 text-xs text-[#E8AD55]">The deer is moving again. Follow its tracks.</p>
      )}
      {berries?.natural === 'berry_bush' && readyToHarvest(berries) && !berries.fire && !berries.blueprint && !berries.structure && (
        <button type="button" onClick={() => onLocate(berries.x + .5, berries.y + .5)}
          className="w-full mt-2 rounded-xl min-h-[44px] text-xs font-semibold rim-btn-steel">
          Show the berries the deer found
        </button>
      )}

      {/* Away Expedition / Scouting Destination & ETA Pill (shown cleanly once) */}
      {isAway && (
        <div
          data-testid="inspector-away-status"
          className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#65B5CE]/15 border border-[#65B5CE]/45 flex items-center justify-between gap-2 text-[11px]"
          role="status"
        >
          <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC] min-w-0">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{journey?.summary ?? 'Away from camp'}</span>
          </span>
          <span className="shrink-0 font-bold text-[#65B5CE]">Off-Map</span>
        </div>
      )}

      {/* Single Most Urgent Concern Pill */}
      {concern && (
        <div
          className={`mt-1.5 px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[11px] font-semibold ${
            concern.severity === 'danger'
              ? 'bg-[#B9382F]/25 border-[#E56358]/60 text-[#F08076]'
              : 'bg-[#F1A543]/15 border-[#F1A543]/50 text-[#F1A543]'
          }`}
          role="status"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{concern.label}</span>
        </div>
      )}

      {/* Critical Danger: Highlight Who Can Help */}
      {criticalHelperInfo && (
        <div
          data-testid="inspector-helper-highlight"
          className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#162624]/90 border border-[#71BD88]/50 flex items-center justify-between gap-2 text-[11px]"
          role="status"
        >
          <span className="flex items-center gap-1.5 min-w-0 text-[#F1EDE2] font-semibold">
            <HeartPulse className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
            <span>
              {criticalHelperInfo.text}
            </span>
          </span>
          {criticalHelperInfo.helper && (
            <button
              type="button"
              onClick={() => onLocate(criticalHelperInfo.helper!.x, criticalHelperInfo.helper!.y)}
              className="min-h-[44px] px-2.5 rounded-lg bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] font-bold shrink-0 transition hover:bg-[#71BD88]/30"
            >
              {criticalHelperInfo.button ? 'Locate' : 'Follow'}
            </button>
          )}
        </div>
      )}

      {work && (
        <section className="mt-2 text-sm leading-snug" data-testid="inspector-work-context">
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 px-1">
            <dt className="text-[#AEC0C1]">Task</dt>
            <dd data-testid="inspector-current-task" className="font-medium text-[#FFF9F0]">
              {work.explain.currentTaskLabel}
            </dd>
            <dt className="text-[#AEC0C1]">Why?</dt><dd className="first-letter:uppercase">{work.why}</dd>
            <dt className="text-[#AEC0C1]">Next</dt><dd>{work.next}</dd>
            {work.blocked && <>
              <dt className="text-[#BEC9CD]">Blocked by</dt>
              <dd data-testid="inspector-blocker" className="text-[#FFCB75]">{work.blocked}</dd>
            </>}
            {work.explain.backupLabel && <>
              <dt className="text-[#AEC0C1]">Backup</dt>
              <dd data-testid="inspector-backup-worker" className="text-[#D4E4E7]">{work.explain.backupLabel}</dd>
            </>}
            <dt className="text-[#AEC0C1]">Review</dt>
            <dd data-testid="inspector-next-review" className="rf-nums text-[#AEC0C1]">
              {work.explain.nextReviewLabel}
              {work.explain.avoidableIdleNote ? ` · ${work.explain.avoidableIdleNote}` : ''}
            </dd>
            {work.explain.previousDecision && <>
              <dt className="text-[#8FA3A8]">Previous</dt>
              <dd data-testid="inspector-previous-decision" className="text-[#8FA3A8] text-xs">
                {work.explain.previousDecision}
              </dd>
            </>}
            {!!work.trust && <>
              <dt className="text-[#AEC0C1]">Trust</dt>
              <dd className="text-[#71BD88]">+{work.trust} from colony plans</dd>
            </>}
            {pawn.origin && <>
              <dt className="text-[#AEC0C1]">{professionOf(pawn).name}</dt><dd>{pawn.origin.ambition} · Social {pawn.origin.socialSkill}</dd>
              <dt className="text-[#AEC0C1]">Motive</dt><dd>{pawn.origin.reason}</dd>
              <dt className="text-[#AEC0C1]">{limitationOf(pawn).name}</dt><dd>{limitationOf(pawn).hint}</dd>
              {pawn.origin.mentorId && <><dt className="text-[#AEC0C1]">Mentor</dt><dd>{state.pawns.find(c=>c.id===pawn.origin?.mentorId)?.name ?? state.memorials?.find(m=>m.id===pawn.origin?.mentorId)?.name ?? 'Away'}</dd></>}
            </>}
          </dl>
          {day != null && <button type="button" className="rp-moment" onClick={() => onOpenFullProfile(pawn.id, 'story')}>
            <span>Life Story · {!personal && moment?.daySpan || `Day ${day}`}</span>
            {personal?.summary ?? moment?.summary ?? (hasArrived(state,pawn) ? 'Arrived at ' + state.colonyName + '.' : 'On the way to camp.')}
          </button>}
          <div className="rp-quick-actions flex flex-wrap gap-1 mt-2 font-bold">
            {onFollow && <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
              onClick={() => onFollow(pawn.id)}>Follow</button>}
            <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
              onClick={() => onOpenFullProfile(pawn.id, 'skills')}>Prioritize</button>
            {onTakeOver && work.assigned && ['building', 'gathering', 'proposed', 'blocked'].includes(work.assigned.status)
              ? <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
                onClick={()=>targetId && targetVersion!=null && onTakeOver(targetId,targetVersion)}>Take Over</button>
              : onPlans && <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
                onClick={() => onPlans()}>Plans</button>}
          </div>
        </section>
      )}

      {/* Compact HP & Mood Bars */}
      <div className={`mt-1.5 grid ${isColony ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
        <div className="bg-[#11191C]/65 rounded-xl px-2 py-1.5 border border-white/5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1 text-[#AEC0C1] font-medium">
              <Heart className="w-3 h-3 text-[#E56358]" />
              HP
            </span>
            <span className="rf-nums font-bold text-[#F1EDE2]">
              {Math.ceil(pawn.hp)}/{pawn.maxHp}
            </span>
          </div>
          <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${hpPct}%`, backgroundColor: hpColor }}
            />
          </div>
        </div>

        {isColony && (
          <div className="bg-[#11191C]/65 rounded-xl px-2 py-1.5 border border-white/5">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="flex items-center gap-1 text-[#AEC0C1] font-medium">
                <Sparkles className="w-3 h-3 text-[#E8AD55]" />
                Mood
              </span>
              <span className="rf-nums font-bold text-[#F1EDE2]">{Math.round(moodPct)}%</span>
            </div>
            <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${moodPct}%`, backgroundColor: moodColor }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Equipped Weapon Badge (P0-03: NO free weapon dropdown — links to Full Profile -> Gear) */}
      {(isColony || pawn.faction === 'raider' || isVisitorOrTrader) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-0.5 min-h-[44px] rounded-xl bg-[#26363B]/75 border border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <Swords className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
            <span className="text-[11px] font-semibold text-[#F1EDE2] truncate">
              {weaponDef.name}
            </span>
            {pawn.hasArmor && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] text-[#71BD88] shrink-0"
                title="Composite Vest Equipped (-35% incoming damage)"
              >
                <Shield className="w-3 h-3" />
              </span>
            )}
          </div>
          {isColony && !pawn.dead && (
            <button
              type="button"
              onClick={() => onOpenFullProfile(pawn.id, 'gear')}
              className="min-h-[44px] px-2 -mr-1.5 rounded-lg inline-flex items-center text-[11px] font-semibold text-[#E8AD55] hover:underline shrink-0"
              title="Equip owned armory stock or craft weapons in Full Profile → Gear"
            >
              Armory &rarr;
            </button>
          )}
        </div>
      )}

      {/* Colony Pawn Actions (>=44px touch targets; Locate ONLY shown when pawn is on the map) */}
      {isColony && !pawn.dead && (
        <div className="mt-2 space-y-1.5">
          {isAway ? (
            <div className={`grid ${journey && !journey.isScout && onOpenWorld ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="min-h-[44px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition"
              >
                Full Profile
              </button>
              {journey && !journey.isScout && onOpenWorld && (
                <button
                  type="button"
                  onClick={() => onOpenWorld()}
                  aria-label="Open World Map"
                  title={journey.summary}
                  className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <Compass className="w-3.5 h-3.5 text-[#65B5CE] shrink-0" />
                  <span>World Map</span>
                </button>
              )}
            </div>
          ) : isLandscape ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl rim-btn-brass rim-display text-[11px] font-bold uppercase tracking-wide whitespace-nowrap flex items-center justify-center transition"
              >
                Full Profile
              </button>
              <button
                type="button"
                onClick={handleToggleDraft}
                disabled={pawn.downed}
                className={`shrink-0 min-h-[44px] px-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center justify-center gap-1 transition disabled:opacity-40 ${
                  pawn.drafted
                    ? 'bg-[#65B5CE] text-[#11191C] border border-[#9CD5E8]'
                    : 'rim-btn-steel'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span>{pawn.drafted ? 'Back to Work' : 'Hold Here'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLocate(pawn.x, pawn.y)}
                aria-label={`Locate ${pawn.name}`}
                className="shrink-0 min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center transition"
              >
                <MapPin className="w-4 h-4 text-[#E8AD55] shrink-0" />
              </button>
            </div>
          ) : (
            <div className="rp-profile-actions flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="flex-1 min-h-[52px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition"
              >
                Full Profile
              </button>
              <button
                type="button"
                onClick={handleToggleDraft}
                disabled={pawn.downed}
                className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition disabled:opacity-40 ${
                  pawn.drafted
                    ? 'bg-[#65B5CE] text-[#11191C] border border-[#9CD5E8]'
                    : 'rim-btn-steel'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span>{pawn.drafted ? 'Back to Work' : 'Hold Here'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLocate(pawn.x, pawn.y)}
                aria-label={`Locate ${pawn.name}`}
                className="min-w-[44px] min-h-[44px] px-2 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
              >
                <MapPin className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                <span>Locate</span>
              </button>
            </div>
          )}

          {needsMedical && !isAway && (
            <div className={`grid ${urgentPatient(pawn) ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              {urgentPatient(pawn) && (
                <button
                  type="button"
                  disabled={!criticalHelperInfo?.button}
                  onClick={handleRescue}
                  className="min-h-[44px] px-2.5 rounded-xl bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] hover:bg-[#71BD88]/30 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <HeartPulse className="w-4 h-4 shrink-0" />
                  <span>{criticalHelperInfo?.button ?? 'Check rescue'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleMedkit}
                disabled={medkitDisabled}
                title={medkitTooltip}
                className="min-h-[44px] px-2.5 rounded-xl bg-[#71BD88]/15 border border-[#71BD88]/50 text-[#F1EDE2] hover:bg-[#71BD88]/25 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex flex-col items-center justify-center leading-tight transition"
              >
                <span className="flex items-center gap-1">
                  <HeartPulse className="w-3.5 h-3.5 text-[#71BD88]" />
                  <span>Medkit (1 Med)</span>
                </span>
                {isHardPaused && (
                  <span className="text-[11px] font-medium text-[#F1A543]">
                    Unpause to use
                  </span>
                )}
                {!isHardPaused && stabilized && (
                  <span className="text-[11px] font-medium text-[#AEC0C1] rf-nums">
                    {recoveryLabel}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fallen Colony Pawn Action */}
      {isColony && pawn.dead && (
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenFullProfile(pawn.id)}
            className="min-h-[44px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center transition"
          >
            Life &amp; Memorial
          </button>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            Locate
          </button>
        </div>
      )}

      {/* Downed Raider (Prisoner) Actions */}
      {isRaiderPrisoner && (
        <div className="mt-2.5 space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleRecruit}
              disabled={!canAffordRecruit}
              title={
                canAffordRecruit
                  ? `Recruit ${pawn.name} for ${recruitCost} Silver`
                  : `Need ${recruitCost} Silver (have ${Math.floor(state.resources.silver)})`
              }
              className="min-h-[44px] px-2 rounded-xl bg-[#71BD88] text-[#11191C] hover:brightness-105 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1 transition rf-nums"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Recruit ({recruitCost} Ag)</span>
            </button>
            <button
              type="button"
              onClick={handleRansom}
              className="min-h-[44px] px-2 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1 transition rf-nums"
            >
              <span>Ransom (+{ransomPayout} Ag)</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="w-full min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            <span>Locate Prisoner</span>
          </button>
        </div>
      )}

      {/* Visitor / Trader Actions */}
      {isVisitorOrTrader && (
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={handleOpenVisitor}
            className="col-span-2 min-h-[44px] px-2.5 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>Inspect / Offer Shelter</span>
          </button>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="col-span-1 min-h-[44px] px-2 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            {!isLandscape && <span>Locate</span>}
          </button>
        </div>
      )}

      {/* Wildlife / Pet / Active Hostile fallback */}
      {!isColony && !isRaiderPrisoner && !isVisitorOrTrader && (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="w-full min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            <span>Locate on Map</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ColonistInspector;
