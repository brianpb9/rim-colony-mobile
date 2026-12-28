import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Flame,
  HeartHandshake,
  Scale,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { handsFreeActive } from '../game/ai/living';
import {
  getPendingMortalChoices,
  resolveMortalChoice,
  type MortalChoiceOption,
  type MortalChoiceOutcome,
  type MortalChoiceRecord,
} from '../game/combat/tacticalMedicine17';
import {
  getStressLevel,
  peekPawnPsychology,
  previewChoiceStress,
} from '../game/social/social';
import {
  getStoryletDirectorSummary,
  resolveStoryletChoice,
  type StoryletCategory,
  type StoryletChoice,
  type StoryletRecord,
  type StoryletSpendResource,
  type StoryletTemplateId,
} from '../game/story/storyletDirector18';
import type { BodyPartSlot, GameState, Pawn } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { RESOURCE_META, ResourceCostPills } from './ResourceIcon';

export interface StoryletStressPillDisplay {
  stressDelta: number;
  axisLabel: string;
  pillText: string;
  projectedStress: number;
  projectedLevel: 0 | 1 | 2 | 3 | 4;
  crossesThreshold: boolean;
  thresholdValue: 100 | 200 | 300 | 400 | null;
  thresholdWarning: string | null;
  tone: 'relief' | 'warn' | 'danger' | 'neutral';
}

export interface StoryletChoiceItemVM {
  choice: StoryletChoice;
  actionTag: string;
  stressPill: StoryletStressPillDisplay;
  resourceCosts: Array<{
    resource: StoryletSpendResource;
    amount: number;
    available: number;
    enough: boolean;
  }>;
  canAfford: boolean;
  unaffordableReason: string | null;
  effectBadges: Array<{ label: string; tone: 'good' | 'warn' | 'neutral' }>;
}

export interface StoryletChoiceViewModel {
  storylet: StoryletRecord;
  actor: Pawn | undefined;
  secondaryActor: Pawn | undefined;
  categoryLabel: string;
  choices: StoryletChoiceItemVM[];
}

export interface MortalChoiceOptionVM {
  option: MortalChoiceOption;
  title: string;
  badge: string;
  tone: 'amber' | 'danger' | 'emerald';
  stressPill: StoryletStressPillDisplay;
  available: boolean;
  disabledReason: string | null;
}

export interface MortalChoiceViewModel {
  record: MortalChoiceRecord;
  pawn: Pawn | undefined;
  slotLabel: string;
  options: MortalChoiceOptionVM[];
}

export interface StoryletAutoOpenDecision {
  open: boolean;
  mode: 'mortal' | 'storylet' | null;
  reason: string;
}

const CATEGORY_LABELS: Record<StoryletCategory, string> = {
  weather: 'Frontier Weather',
  shortage: 'Supply Crisis',
  rivalry: 'Camp Rivalry',
  secret: 'Camp Secret',
  heirloom: 'Craft Legacy',
  guest: 'Frontier Guest',
  scar: 'Veteran Counsel',
};

const SLOT_LABELS: Record<BodyPartSlot, string> = {
  head: 'Head',
  torso: 'Torso',
  left_arm: 'Left Arm',
  right_arm: 'Right Arm',
  left_leg: 'Left Leg',
  right_leg: 'Right Leg',
};

const THRESHOLD_TITLES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Crosses 100 · Coping Break',
  2: 'Crosses 200 · Severe Crisis',
  3: 'Crosses 300 · Trait Mutation',
  4: 'Crosses 400 · Collapse',
};

export function mapStoryletChoiceToActionTag(
  templateId: StoryletTemplateId,
  choiceId: string
): string {
  const key = `${templateId}:${choiceId}`;
  switch (key) {
    case 'cold_hearth_ration:stoke_hearth':
      return 'generous_rations';
    case 'cold_hearth_ration:rotate_watch':
      return 'overtime_edict';
    case 'cold_hearth_ration:share_layers':
      return 'shared_hardship';
    case 'cellar_heat_alarm:shade_awning':
      return 'keep_promise';
    case 'cellar_heat_alarm:repack_stone':
      return 'shared_hardship';
    case 'cellar_heat_alarm:tighten_cook_cycle':
      return 'harsh_rations';
    case 'lean_pantry_ledger:open_rations':
      return 'shared_hardship';
    case 'lean_pantry_ledger:favor_workers':
      return 'harsh_rations';
    case 'lean_pantry_ledger:extended_forage':
      return 'overtime_edict';
    case 'workshop_rivalry_spark:joint_shift':
      return 'forgive_rival';
    case 'workshop_rivalry_spark:build_partition':
      return 'keep_promise';
    case 'workshop_rivalry_spark:back_lead':
      return 'harsh_rations';
    case 'whispered_camp_secret:open_council':
      return 'expose_secret';
    case 'whispered_camp_secret:keep_quiet':
      return 'blackmail_secret';
    case 'whispered_camp_secret:quiet_restitution':
      return 'keep_promise';
    case 'heirloom_makers_oath:inscribe_mark':
      return 'fund_research';
    case 'heirloom_makers_oath:lend_apprentice':
      return 'share_medicine';
    case 'heirloom_makers_oath:pure_utility':
      return 'harsh_rations';
    case 'frontier_guest_reckoning:formal_feast':
      return 'generous_rations';
    case 'frontier_guest_reckoning:trade_stories':
      return 'shelter_refugee';
    case 'frontier_guest_reckoning:strict_dues':
      return 'turn_away_refugee';
    case 'scarred_veteran_counsel:grant_convalescence':
      return 'share_medicine';
    case 'scarred_veteran_counsel:drill_talk':
      return 'shared_hardship';
    case 'scarred_veteran_counsel:press_watch':
      return 'overtime_edict';
    default:
      return choiceId;
  }
}

export function buildStressPillDisplay(
  pawn: Pawn | undefined,
  actionTag: string,
  explicitDelta?: number
): StoryletStressPillDisplay {
  if (!pawn) {
    const delta = Math.round(explicitDelta ?? 0);
    const sign = delta > 0 ? '+' : '';
    return {
      stressDelta: delta,
      axisLabel: 'Camp',
      pillText: delta === 0 ? '0 Stress · Steady' : `${sign}${delta} Stress · Camp`,
      projectedStress: Math.max(0, Math.min(400, delta)),
      projectedLevel: getStressLevel(Math.max(0, Math.min(400, delta))),
      crossesThreshold: false,
      thresholdValue: null,
      thresholdWarning: null,
      tone: delta < 0 ? 'relief' : delta > 0 ? 'warn' : 'neutral',
    };
  }

  const preview = previewChoiceStress(pawn, actionTag);
  const currentStress = peekPawnPsychology(pawn).stress;
  const currentLevel = getStressLevel(currentStress);
  const stressDelta = Math.round(explicitDelta !== undefined ? explicitDelta : preview.stressDelta);
  const projectedStress = Math.max(0, Math.min(400, currentStress + stressDelta));
  const projectedLevel = getStressLevel(projectedStress);
  const crossesThreshold = stressDelta > 0 && projectedLevel > currentLevel;
  const thresholdValue: 100 | 200 | 300 | 400 | null =
    crossesThreshold && projectedLevel >= 1
      ? ((projectedLevel * 100) as 100 | 200 | 300 | 400)
      : null;
  const thresholdWarning =
    crossesThreshold && projectedLevel !== 0 ? THRESHOLD_TITLES[projectedLevel] : null;
  const sign = stressDelta > 0 ? '+' : '';
  const pillText =
    stressDelta === 0
      ? `0 Stress · ${preview.axisLabel}`
      : `${sign}${stressDelta} Stress · ${preview.axisLabel}`;
  const tone: StoryletStressPillDisplay['tone'] =
    stressDelta < 0
      ? 'relief'
      : crossesThreshold || stressDelta >= 16
        ? 'danger'
        : stressDelta > 0
          ? 'warn'
          : 'neutral';

  return {
    stressDelta,
    axisLabel: preview.axisLabel,
    pillText,
    projectedStress,
    projectedLevel,
    crossesThreshold,
    thresholdValue,
    thresholdWarning,
    tone,
  };
}

export function buildStoryletChoiceViewModel(
  state: GameState,
  storylet: StoryletRecord
): StoryletChoiceViewModel {
  const actor = state.pawns.find((p) => p.id === storylet.actorId);
  const secondaryActor = storylet.secondaryActorId
    ? state.pawns.find((p) => p.id === storylet.secondaryActorId)
    : undefined;

  const choices: StoryletChoiceItemVM[] = storylet.choices.map((choice) => {
    const actionTag = mapStoryletChoiceToActionTag(storylet.templateId, choice.id);
    const stressPill = buildStressPillDisplay(actor, actionTag, choice.cost.stressDelta);

    const resourceCosts: StoryletChoiceItemVM['resourceCosts'] = [];
    let unaffordableReason: string | null = null;
    if (choice.cost.resources) {
      for (const [resKey, rawAmt] of Object.entries(choice.cost.resources) as Array<
        [StoryletSpendResource, number]
      >) {
        if (!rawAmt || rawAmt <= 0) continue;
        const available = Math.floor(state.resources[resKey] ?? 0);
        const enough = available >= rawAmt;
        resourceCosts.push({ resource: resKey, amount: rawAmt, available, enough });
        if (!enough && !unaffordableReason) {
          const label = RESOURCE_META[resKey]?.label ?? resKey.replace('_', ' ');
          unaffordableReason = `Need ${rawAmt} ${label} (have ${available})`;
        }
      }
    }

    const effectBadges: StoryletChoiceItemVM['effectBadges'] = [];
    if (choice.cost.trustDelta !== 0) {
      effectBadges.push({
        label: `${choice.cost.trustDelta > 0 ? '+' : ''}${choice.cost.trustDelta} Trust`,
        tone: choice.cost.trustDelta > 0 ? 'good' : 'warn',
      });
    }
    if (choice.cost.moodDelta !== 0) {
      effectBadges.push({
        label: `${choice.cost.moodDelta > 0 ? '+' : ''}${choice.cost.moodDelta} Mood`,
        tone: choice.cost.moodDelta > 0 ? 'good' : 'warn',
      });
    }
    if (choice.cost.restDelta && choice.cost.restDelta !== 0) {
      effectBadges.push({
        label: `${choice.cost.restDelta > 0 ? '+' : ''}${choice.cost.restDelta} Rest`,
        tone: choice.cost.restDelta > 0 ? 'good' : 'warn',
      });
    }

    return {
      choice,
      actionTag,
      stressPill,
      resourceCosts,
      canAfford: unaffordableReason === null,
      unaffordableReason,
      effectBadges,
    };
  });

  return {
    storylet,
    actor,
    secondaryActor,
    categoryLabel: CATEGORY_LABELS[storylet.category] ?? 'Colony Story',
    choices,
  };
}

export function buildMortalChoiceViewModel(
  state: GameState,
  record: MortalChoiceRecord
): MortalChoiceViewModel {
  const pawn = state.pawns.find((p) => p.id === record.pawnId);
  const slotLabel = SLOT_LABELS[record.lethalSlot] ?? record.lethalSlot;

  const metaByOutcome: Record<
    MortalChoiceOutcome,
    { title: string; badge: string; tone: 'amber' | 'danger' | 'emerald'; actionTag: string; stressDelta: number }
  > = {
    maimed_survivor: {
      title: 'Maimed Survivor',
      badge: 'Permanent Scar · Prosthetic Only',
      tone: 'amber',
      actionTag: 'shared_hardship',
      stressDelta: 22,
    },
    last_stand_sacrifice: {
      title: 'Last Stand Sacrifice',
      badge: 'Permanent Death · Rally + Pin',
      tone: 'danger',
      actionTag: 'volunteer_frontline',
      stressDelta: -18,
    },
    narrow_rescue: {
      title: 'Narrow Rescue',
      badge: 'Rescuer Wounded · Owed Life',
      tone: 'emerald',
      actionTag: 'share_medicine',
      stressDelta: 12,
    },
  };

  const options: MortalChoiceOptionVM[] = record.options.map((option) => {
    const meta = metaByOutcome[option.outcome];
    const rescuerPawn = option.rescuerId
      ? state.pawns.find((p) => p.id === option.rescuerId)
      : undefined;
    const stressTarget = option.outcome === 'narrow_rescue' ? rescuerPawn ?? pawn : pawn;
    const stressPill = buildStressPillDisplay(stressTarget, meta.actionTag, meta.stressDelta);

    return {
      option,
      title: meta.title,
      badge: meta.badge,
      tone: meta.tone,
      stressPill,
      available: option.available,
      disabledReason: option.available ? null : option.reason,
    };
  });

  return {
    record,
    pawn,
    slotLabel,
    options,
  };
}

/**
 * Autopilot Zero-Nag Rule:
 * When Autopilot (handsFreeActive or autopilot.enabled) is ON, NEVER auto-open a
 * blocking storylet or mortal-choice modal. Surface a tappable WatchBar/HUD badge instead.
 */
export function shouldAutoOpenStoryletModal(
  state: GameState,
  opts: {
    hasBlockingDecision?: boolean;
    hasActiveRaiders?: boolean;
    hasCriticalTriage?: boolean;
    anyFullModalOpen?: boolean;
    dismissedStoryletId?: string | null;
    dismissedMortalId?: string | null;
  } = {}
): StoryletAutoOpenDecision {
  if (handsFreeActive(state) || Boolean(state.autopilot?.enabled)) {
    return { open: false, mode: null, reason: 'autopilot_zero_nag' };
  }
  if (state.gameOver || state.victory || opts.hasBlockingDecision || opts.anyFullModalOpen) {
    return { open: false, mode: null, reason: 'blocked_by_other_modal' };
  }

  const pendingMortal = getPendingMortalChoices(state)[0] ?? null;
  if (pendingMortal && pendingMortal.id !== opts.dismissedMortalId) {
    return { open: true, mode: 'mortal', reason: 'pending_mortal_choice' };
  }

  const pendingStorylet = getStoryletDirectorSummary(state).activeStorylet;
  if (
    pendingStorylet &&
    pendingStorylet.status === 'pending' &&
    pendingStorylet.id !== opts.dismissedStoryletId &&
    !opts.hasActiveRaiders &&
    !opts.hasCriticalTriage
  ) {
    return { open: true, mode: 'storylet', reason: 'pending_storylet' };
  }

  return { open: false, mode: null, reason: 'none_pending' };
}

function stressPillClasses(tone: StoryletStressPillDisplay['tone']): string {
  switch (tone) {
    case 'relief':
      return 'bg-[#132C24] border-[#42B883]/60 text-[#8EE6B8]';
    case 'danger':
      return 'bg-[#3A1718] border-[#E56358]/70 text-[#FFABA4]';
    case 'warn':
      return 'bg-[#352613] border-[#F1A543]/65 text-[#FFD28A]';
    default:
      return 'bg-[#1F2D33] border-[#AEC0C1]/35 text-[#D1DCE0]';
  }
}

export interface StoryletChoiceModalProps {
  state: GameState;
  preferredMode?: 'mortal' | 'storylet' | null;
  onResolved: (message: string, ok: boolean) => void;
  onDismiss: (dismissedId: string, mode: 'mortal' | 'storylet') => void;
}

export const StoryletChoiceModal: React.FC<StoryletChoiceModalProps> = ({
  state,
  preferredMode = null,
  onResolved,
  onDismiss,
}) => {
  const pendingMortal = getPendingMortalChoices(state)[0] ?? null;
  const pendingStorylet = getStoryletDirectorSummary(state).activeStorylet;
  const activeStorylet =
    pendingStorylet && pendingStorylet.status === 'pending' ? pendingStorylet : null;

  const mode: 'mortal' | 'storylet' | null =
    preferredMode === 'storylet' && activeStorylet
      ? 'storylet'
      : pendingMortal
        ? 'mortal'
        : activeStorylet
          ? 'storylet'
          : null;

  if (!mode) return null;

  if (mode === 'mortal' && pendingMortal) {
    const vm = buildMortalChoiceViewModel(state, pendingMortal);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Mortal Choice for ${vm.record.pawnName}`}
        data-testid="mortal-choice-modal"
        className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/86 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      >
        <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rim-panel-warm rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 text-[#F1EDE2] border border-[#E56358]/70">
          <div className="flex items-start justify-between gap-2 border-b border-[#E56358]/25 pb-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF9B91] flex items-center gap-1.5">
                <Skull className="w-3.5 h-3.5 shrink-0" />
                Mortal Crisis · Day {vm.record.day}
              </div>
              <h2 className="rim-display text-lg sm:text-xl font-bold text-[#F1EDE2] leading-tight mt-0.5">
                {vm.record.pawnName} Faces a Fatal Blow
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(vm.record.id, 'mortal')}
              aria-label="Defer Mortal Choice"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/25 text-[#AEC0C1] hover:text-[#F1EDE2] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Colonist Header Card */}
          <div className="rounded-2xl bg-[#11191C]/90 border border-[#E56358]/35 p-3 flex items-center gap-3">
            {vm.pawn && (
              <div className="rounded-xl overflow-hidden border border-[#E56358]/55 bg-[#1C282D] shrink-0">
                <CharacterPortraitSVG pawn={vm.pawn} size={64} />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="rim-display text-base font-bold text-[#F1EDE2]">
                  {vm.record.pawnName}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#352613] border border-[#E8AD55]/50 text-[#FFD28A] rf-nums">
                  Veteran {vm.record.veteranScore}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#3A1718] border border-[#E56358]/55 text-[#FFABA4]">
                  {vm.slotLabel} Hit
                </span>
              </div>
              <p className="text-xs text-[#D5E0E2] leading-snug">
                Struck down by <strong className="text-[#FFABA4]">{vm.record.attackerName}</strong>.
                Every outcome carries a real, permanent consequence—no free revives.
              </p>
            </div>
          </div>

          {/* 3 Honest Mortal Choice Buttons */}
          <div className="space-y-2.5">
            {vm.options.map((item) => {
              const borderTone = !item.available
                ? 'border-[#AEC0C1]/20 bg-[#151E22]/60 opacity-55'
                : item.tone === 'danger'
                  ? 'border-[#E56358]/70 bg-[#2A1516]/90 hover:bg-[#361B1C]'
                  : item.tone === 'emerald'
                    ? 'border-[#42B883]/60 bg-[#132620]/90 hover:bg-[#19332B]'
                    : 'border-[#E8AD55]/65 bg-[#2A2215]/90 hover:bg-[#352A19]';
              const badgeTone =
                item.tone === 'danger'
                  ? 'bg-[#B9382F]/35 text-[#FFB4AC] border-[#E56358]/55'
                  : item.tone === 'emerald'
                    ? 'bg-[#1D4D3A]/50 text-[#9CE3B2] border-[#42B883]/50'
                    : 'bg-[#543E19]/50 text-[#FFD28A] border-[#E8AD55]/50';
              return (
                <button
                  key={item.option.outcome}
                  type="button"
                  disabled={!item.available}
                  data-testid={`mortal-option-${item.option.outcome}`}
                  onClick={() => {
                    const res = resolveMortalChoice(state, vm.record.id, item.option.outcome);
                    onResolved(
                      res.ok
                        ? res.record?.heroicChronicleText ?? `${vm.record.pawnName}: ${item.title}.`
                        : res.reason ?? 'Could not resolve mortal choice.',
                      res.ok
                    );
                  }}
                  className={`w-full min-h-[52px] rounded-xl border p-3 text-left transition space-y-1.5 disabled:cursor-not-allowed ${borderTone}`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-sm text-[#F1EDE2]">
                      {item.option.outcome === 'last_stand_sacrifice' ? (
                        <Flame className="w-4 h-4 text-[#FF8A80] shrink-0" />
                      ) : item.option.outcome === 'narrow_rescue' ? (
                        <HeartHandshake className="w-4 h-4 text-[#71BD88] shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-[#E8AD55] shrink-0" />
                      )}
                      {item.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${badgeTone}`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-xs text-[#E3ECEE]/90 leading-snug">
                    {item.available ? item.option.permanentConsequence : item.disabledReason}
                  </p>
                  {item.available && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span
                        data-testid={`mortal-stress-pill-${item.option.outcome}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold rf-nums ${stressPillClasses(item.stressPill.tone)}`}
                      >
                        <Scale className="w-3 h-3 shrink-0" />
                        {item.stressPill.pillText}
                      </span>
                      {item.stressPill.thresholdWarning && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#E56358]/70 bg-[#3A1718] text-[#FFABA4] text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          {item.stressPill.thresholdWarning}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // MODE B: Storylet Vignette Choice Modal
  if (!activeStorylet) return null;
  const vm = buildStoryletChoiceViewModel(state, activeStorylet);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Colony Storylet: ${vm.storylet.title}`}
      data-testid="storylet-choice-modal"
      className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/84 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rim-panel-warm rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 text-[#F1EDE2]">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#AEC0C1]/20 pb-2.5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              {vm.categoryLabel} · Day {vm.storylet.firedDay}
            </div>
            <h2 className="rim-display text-lg sm:text-xl font-bold text-[#F1EDE2] leading-tight mt-0.5">
              {vm.storylet.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(vm.storylet.id, 'storylet')}
            aria-label="Decide Later"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/25 text-[#AEC0C1] hover:text-[#F1EDE2] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Participating Colonists + Grounded Vignette Beat */}
        <div className="rounded-2xl bg-[#11191C]/90 border border-[#AEC0C1]/22 p-3 space-y-2.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            {vm.actor && (
              <div className="flex items-center gap-2 pr-2">
                <div className="rounded-xl overflow-hidden border border-[#E8AD55]/55 bg-[#1C282D] shrink-0">
                  <CharacterPortraitSVG pawn={vm.actor} size={52} />
                </div>
                <div className="leading-tight">
                  <div className="text-sm font-bold text-[#F1EDE2]">{vm.actor.name}</div>
                  <div className="text-[11px] text-[#AEC0C1]">
                    {vm.actor.trait} · Stress {Math.round(peekPawnPsychology(vm.actor).stress)}
                  </div>
                </div>
              </div>
            )}
            {vm.secondaryActor && (
              <div className="flex items-center gap-2 pl-2 border-l border-[#AEC0C1]/20">
                <div className="rounded-xl overflow-hidden border border-[#65B5CE]/50 bg-[#1C282D] shrink-0">
                  <CharacterPortraitSVG pawn={vm.secondaryActor} size={44} />
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-[#E4EFF2]">{vm.secondaryActor.name}</div>
                  <div className="text-[11px] text-[#AEC0C1]">{vm.secondaryActor.trait}</div>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs sm:text-sm text-[#F1EDE2]/95 leading-relaxed">
            {vm.storylet.summary}
          </p>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1B282E] border border-[#65B5CE]/35 text-[11px] text-[#98DBEC]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{vm.storylet.groundingFact}</span>
          </div>
        </div>

        {/* 2-3 Real-Cost Choices with CK3 Stress Preview Pills */}
        <div className="space-y-2">
          {vm.choices.map((item) => (
            <button
              key={item.choice.id}
              type="button"
              disabled={!item.canAfford}
              data-testid={`storylet-choice-${item.choice.id}`}
              onClick={() => {
                const res = resolveStoryletChoice(state, vm.storylet.id, item.choice.id);
                onResolved(
                  res.ok
                    ? `${vm.storylet.title}: ${item.choice.label}`
                    : res.reason ?? 'Could not apply storylet choice.',
                  res.ok
                );
              }}
              className={`w-full min-h-[52px] rounded-xl border p-3 text-left transition space-y-2 ${
                item.canAfford
                  ? 'bg-[#1A262B]/95 border-[#AEC0C1]/30 hover:border-[#E8AD55]/75 hover:bg-[#223138] active:scale-[0.99]'
                  : 'bg-[#141B1E]/65 border-[#AEC0C1]/18 opacity-55 cursor-not-allowed'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#F1EDE2] leading-snug">
                  {item.choice.label}
                </span>
                {!item.canAfford && item.unaffordableReason && (
                  <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#3A1718] border border-[#E56358]/60 text-[10px] font-bold text-[#FFABA4]">
                    {item.unaffordableReason}
                  </span>
                )}
              </div>

              {/* CK3 Stress Preview Pill + Resource Costs + Trust/Mood/Rest Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid={`storylet-stress-pill-${item.choice.id}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold rf-nums ${stressPillClasses(item.stressPill.tone)}`}
                >
                  <Scale className="w-3 h-3 shrink-0" />
                  {item.stressPill.pillText}
                </span>

                {item.stressPill.thresholdWarning && (
                  <span
                    data-testid={`storylet-threshold-warn-${item.choice.id}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#E56358]/70 bg-[#3A1718] text-[#FFABA4] text-[10px] font-bold"
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    {item.stressPill.thresholdWarning}
                  </span>
                )}

                {item.choice.cost.resources && (
                  <ResourceCostPills
                    cost={item.choice.cost.resources}
                    available={state.resources}
                    compact
                  />
                )}

                {item.effectBadges.map((b) => (
                  <span
                    key={b.label}
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold rf-nums ${
                      b.tone === 'good'
                        ? 'bg-[#152B22] border-[#71BD88]/45 text-[#9CE3B2]'
                        : b.tone === 'warn'
                          ? 'bg-[#2E2216] border-[#F1A543]/45 text-[#FFD08A]'
                          : 'bg-[#1F2C31] border-[#AEC0C1]/30 text-[#CBD5E1]'
                    }`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-[#AEC0C1] flex items-center gap-1">
            <Swords className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
            Real resource, stress, and trust consequences apply immediately.
          </span>
          <button
            type="button"
            onClick={() => onDismiss(vm.storylet.id, 'storylet')}
            className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
};
