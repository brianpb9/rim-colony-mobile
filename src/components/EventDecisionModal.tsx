import React from 'react';
import {
  AlertTriangle,
  Check,
  Gift,
  Lock,
  Scale,
  Shield,
  ShieldAlert,
  Swords,
  UserCheck,
  UserX,
} from 'lucide-react';
import { WEAPONS } from '../game/constants';
import { previewChoiceStress, type StressPreviewPill } from '../game/social/social';
import { Pawn, PendingArrivalEvent, RaidNegotiation, SkillKey } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { ResourceIcon } from './ResourceIcon';

export interface EventStressPreview {
  pawnId: string;
  pawnName: string;
  stressDelta: number;
  axisLabel: string;
  pillText: string;
  crossesThreshold: boolean;
  thresholdValue: 100 | 200 | 300 | 400 | null;
  tone: 'relief' | 'warn' | 'danger' | 'neutral';
  raw: StressPreviewPill;
}

export function buildEventStressPreview(
  colonists: Pawn[] | undefined,
  actionTag: string
): EventStressPreview | null {
  if (!colonists || colonists.length === 0) return null;
  const living = colonists.filter((p) => p.faction === 'colony' && !p.dead);
  if (living.length === 0) return null;

  let chosen: { pawn: Pawn; preview: StressPreviewPill } | null = null;
  for (const pawn of living) {
    const preview = previewChoiceStress(pawn, actionTag);
    if (!chosen) {
      chosen = { pawn, preview };
      continue;
    }
    const currScore =
      (preview.crossesThreshold ? 1000 : 0) + Math.abs(preview.stressDelta);
    const bestScore =
      (chosen.preview.crossesThreshold ? 1000 : 0) + Math.abs(chosen.preview.stressDelta);
    if (currScore > bestScore) {
      chosen = { pawn, preview };
    }
  }
  if (!chosen || chosen.preview.stressDelta === 0) return null;

  const { pawn, preview } = chosen;
  const sign = preview.stressDelta > 0 ? '+' : '';
  const thresholdValue: 100 | 200 | 300 | 400 | null =
    preview.crossesThreshold && preview.projectedLevel >= 1
      ? ((preview.projectedLevel * 100) as 100 | 200 | 300 | 400)
      : null;
  const tone: EventStressPreview['tone'] =
    preview.stressDelta < 0
      ? 'relief'
      : preview.crossesThreshold || preview.stressDelta >= 16
        ? 'danger'
        : preview.stressDelta > 0
          ? 'warn'
          : 'neutral';

  return {
    pawnId: pawn.id,
    pawnName: pawn.name,
    stressDelta: preview.stressDelta,
    axisLabel: preview.axisLabel,
    pillText: `${sign}${preview.stressDelta} Stress · ${preview.axisLabel}`,
    crossesThreshold: preview.crossesThreshold,
    thresholdValue,
    tone,
    raw: preview,
  };
}

const StressPillBadge: React.FC<{ preview: EventStressPreview | null; testId: string }> = ({
  preview,
  testId,
}) => {
  if (!preview) return null;
  const toneClass =
    preview.tone === 'relief'
      ? 'bg-[#122D23]/95 border-[#42B883]/65 text-[#8EE6B8]'
      : preview.tone === 'danger'
        ? 'bg-[#3B1718]/95 border-[#E56358]/70 text-[#FFABA4]'
        : 'bg-[#362713]/95 border-[#F1A543]/65 text-[#FFD28A]';
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-bold rf-nums leading-none max-w-full truncate ${toneClass}`}
      title={`${preview.pawnName}: ${preview.pillText}`}
    >
      <Scale className="w-2.5 h-2.5 shrink-0" />
      <span className="truncate">{preview.pillText}</span>
      {preview.thresholdValue && (
        <span className="text-[#FFABA4] font-extrabold shrink-0">⚠{preview.thresholdValue}</span>
      )}
    </span>
  );
};

export interface EventDecisionModalProps {
  onAuto?:()=>void;
  event?: PendingArrivalEvent | null;
  raidNegotiation?: RaidNegotiation | null;
  colonySilver?: number;
  colonists?: Pawn[];
  onDecision?: (decision: 'accept' | 'decline' | 'arrest') => void;
  onRaidDecision?: (payTribute: boolean) => void;
}

const SKILL_ENTRIES: Array<{ key: SkillKey; label: string }> = [
  { key: 'shooting', label: 'Shooting' },
  { key: 'melee', label: 'Melee' },
  { key: 'construction', label: 'Build' },
  { key: 'mining', label: 'Mining' },
  { key: 'growing', label: 'Growing' },
  { key: 'cooking', label: 'Cooking' },
  { key: 'medical', label: 'Medical' },
  { key: 'intellectual', label: 'Intellect' },
];

export const EventDecisionModal: React.FC<EventDecisionModalProps> = ({
  event,
  raidNegotiation,
  colonySilver,
  colonists,
  onDecision,
  onRaidDecision,onAuto,
}) => {
  const auto=onAuto&&<button type="button" data-testid="crisis-autopilot" onClick={onAuto}
    className="w-full min-h-[46px] rounded-xl bg-[#23463f] text-[#ccf3dc] font-bold border border-[#70b099] text-sm">
    ▶ Autopilot · Continue safely
  </button>;
  // -------------------------------------------------------------------------
  // MODE A: Arrival / Visitor / Chased Refugee / Exile Return Decision Modal
  // -------------------------------------------------------------------------
  if (event) {
    const c = event.candidate;
    const isFactionVisitor =
      event.kind === 'traveler_offer' ||
      Boolean(event.factionId) ||
      c.faction === 'visitor' ||
      c.faction === 'trader';

    const rankedSkills = SKILL_ENTRIES.map(({ key, label }) => ({
      key,
      label,
      val: c.skills[key],
      passion: c.passions?.[key] ?? 0,
    }));

    const topSkills = [...rankedSkills].sort((a, b) => b.val - a.val).slice(0, 3);

    const headerTag =
      event.kind === 'chased_refugee'
        ? 'Urgent Distress Call'
        : event.kind === 'traveler_offer'
          ? 'Faction Visitor Encounter'
          : event.kind === 'exile_return'
            ? 'Returning Frontier Exile'
            : 'Frontier Arrival';

    return (
      <div className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
        <div className="w-full max-w-lg max-h-full overflow-y-auto rim-panel-warm rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 text-[#F1EDE2]">
          {auto}
          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-[#AEC0C1]/20 pb-2.5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                {headerTag}
              </div>
              <h2 className="rim-display text-xl font-bold text-[#F1EDE2] leading-tight">
                {event.title}
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#26363B] border border-[#E8AD55]/45 text-xs font-bold text-[#E8AD55] rf-nums shrink-0">
              Age {event.age}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#F1EDE2]/90 leading-relaxed">{event.story}</p>

          {/* Candidate Profile Card with Large CharacterPortraitSVG (size={76}) */}
          <div className="rounded-2xl bg-[#11191C]/90 border border-[#AEC0C1]/22 p-3 space-y-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl overflow-hidden border border-[#E8AD55]/55 bg-[#1C282D] shrink-0">
                <CharacterPortraitSVG pawn={c} size={76} />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rim-display text-lg font-bold text-[#F1EDE2] leading-none">
                    {c.name}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#2B281E] border border-[#E8AD55]/45 text-[#E8AD55]">
                    {c.trait}
                  </span>
                  {c.hasArmor && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#65B5CE]">
                      <Shield className="w-3.5 h-3.5" /> Vest
                    </span>
                  )}
                </div>

                <div className="text-xs text-[#AEC0C1]">
                  {event.backstory} · Gear:{' '}
                  <strong className="text-[#F1EDE2]">{WEAPONS[c.weapon].name}</strong>
                </div>

                {c.traitDesc && (
                  <div className="text-[11px] text-[#AEC0C1] leading-snug">{c.traitDesc}</div>
                )}

                {/* Top 3 Highlighted Skills */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {topSkills.map((sk) => (
                    <span
                      key={sk.key}
                      className="text-[11px] font-bold rf-nums px-2 py-0.5 rounded-md bg-[#26363B] border border-[#E8AD55]/40 text-[#E8AD55]"
                    >
                      {sk.label} {sk.val}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Full 8-Skill Profiling Grid */}
            <div className="grid grid-cols-4 gap-1.5 pt-2.5 border-t border-[#AEC0C1]/18">
              {rankedSkills.map((sk) => {
                const isHigh = sk.val >= 9 || sk.passion >= 2;
                const isGood = !isHigh && (sk.val >= 7 || sk.passion === 1);
                return (
                  <div
                    key={sk.key}
                    className={`rounded-xl px-2 py-1.5 border text-center ${
                      isHigh
                        ? 'bg-[#2E261A] border-[#E8AD55]/70 text-[#E8AD55]'
                        : isGood
                          ? 'bg-[#1A2A31] border-[#65B5CE]/45 text-[#65B5CE]'
                          : 'bg-[#1C282D] border-[#AEC0C1]/18 text-[#AEC0C1]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold truncate">{sk.label}</div>
                    <div className="text-xs font-extrabold rf-nums leading-tight mt-0.5">
                      {sk.val}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gift & Risk Callouts */}
          {event.giftNote && (
            <div className="flex items-start gap-2 rounded-xl bg-[#162921] border border-[#71BD88]/55 px-3 py-2 text-xs font-semibold text-[#71BD88]">
              <Gift className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{event.giftNote}</span>
            </div>
          )}

          {event.riskNote && (
            <div className="flex items-start gap-2 rounded-xl bg-[#2E1B1C] border border-[#E56358]/65 px-3 py-2 text-xs font-semibold text-[#F08076]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E56358]" />
              <span>{event.riskNote}</span>
            </div>
          )}

          {/* Explicit Faction Warning when arresting a Visitor/Trader */}
          {isFactionVisitor && (
            <div className="flex items-start gap-2 rounded-xl bg-[#2D2318] border border-[#F1A543]/60 px-3 py-2 text-xs text-[#F1A543]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Faction Warning:</strong> Arresting a peaceful visitor or trader severely
                damages diplomatic Goodwill with their faction!
              </span>
            </div>
          )}

          {/* 3 >=44px Decision Buttons with CK3 Stress Preview Pills */}
          {(() => {
            const acceptStress = buildEventStressPreview(colonists, 'shelter_refugee');
            const declineStress = buildEventStressPreview(colonists, 'turn_away_refugee');
            const arrestStress = buildEventStressPreview(
              colonists,
              isFactionVisitor ? 'break_promise' : 'execute_prisoner'
            );
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onDecision?.('accept')}
                  className="min-h-[48px] px-3 py-2 rounded-xl rim-btn-brass font-extrabold text-xs flex flex-col items-center justify-center gap-1 transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 shrink-0" />
                    <span>Accept into Colony</span>
                  </span>
                  <StressPillBadge preview={acceptStress} testId="event-stress-accept" />
                </button>

                <button
                  type="button"
                  onClick={() => onDecision?.('decline')}
                  className="min-h-[48px] px-3 py-2 rounded-xl rim-btn-steel font-bold text-xs flex flex-col items-center justify-center gap-1 transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <UserX className="w-4 h-4 shrink-0" />
                    <span>Turn Away</span>
                  </span>
                  <StressPillBadge preview={declineStress} testId="event-stress-decline" />
                </button>

                <button
                  type="button"
                  onClick={() => onDecision?.('arrest')}
                  className={`min-h-[48px] px-3 py-2 rounded-xl font-bold text-xs flex flex-col items-center justify-center gap-1 transition ${
                    isFactionVisitor
                      ? 'rim-btn-danger'
                      : 'bg-[#332718] border border-[#F1A543]/70 text-[#F1A543] hover:bg-[#3F301D]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Arrest as Prisoner</span>
                  </span>
                  <StressPillBadge preview={arrestStress} testId="event-stress-arrest" />
                </button>
              </div>
            );
          })()}

          <div className="text-[11px] text-[#AEC0C1] text-center flex items-center justify-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
            <span>
              Prisoners can be recruited later in a Prison Cot or ransomed for Silver.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // MODE B: Raider Tribute Negotiation Modal (`state.pendingRaidNegotiation`)
  // -------------------------------------------------------------------------
  if (raidNegotiation) {
    const canAffordTribute =
      colonySilver === undefined ? true : colonySilver >= raidNegotiation.demandSilver;
    const payStress = buildEventStressPreview(colonists, 'retreat_from_battle');
    const defendStress = buildEventStressPreview(colonists, 'volunteer_frontline');

    return (
      <div className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
        <div className="w-full max-w-md max-h-full overflow-y-auto rim-panel-warm rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 text-[#F1EDE2] border-[#E56358]/65">
          {auto}
          <div className="flex items-start justify-between gap-2 border-b border-[#AEC0C1]/20 pb-2.5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F08076] flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                Raider Parley · {raidNegotiation.factionName}
              </div>
              <h2 className="rim-display text-xl font-bold text-[#F1EDE2] leading-tight mt-0.5">
                {raidNegotiation.leaderName} Demands Tribute
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#B9382F]/30 border border-[#E56358]/65 text-xs font-bold text-[#F08076] rf-nums shrink-0">
              {raidNegotiation.raiderCount} {raidNegotiation.raiderCount===1?'Raider':'Raiders'}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#F1EDE2]/90 leading-relaxed">
            &ldquo;Drop{' '}
            <strong className="text-[#E8AD55] rf-nums">{raidNegotiation.demandSilver} Silver</strong>{' '}
            at the perimeter and my crew walks away clean. Refuse, and we take everything.&rdquo;
          </p>

          <div className="rounded-xl bg-[#11191C]/90 border border-[#AEC0C1]/22 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#AEC0C1] font-semibold">Tribute Demand</span>
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[#E8AD55] rf-nums">
                <ResourceIcon type="silver" className="w-4 h-4" />
                {raidNegotiation.demandSilver} Silver
              </span>
            </div>
            {colonySilver !== undefined && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#AEC0C1] font-semibold">Colony Treasury</span>
                <span
                  className={`font-bold rf-nums ${
                    canAffordTribute ? 'text-[#71BD88]' : 'text-[#F08076]'
                  }`}
                >
                  {Math.floor(colonySilver)} Silver
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-[#AEC0C1]/18 text-xs text-[#65B5CE]">
              <strong>Scout Intel:</strong> {raidNegotiation.tacticHint}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={!canAffordTribute}
              onClick={() => onRaidDecision?.(true)}
              className="min-h-[48px] px-3 py-2 rounded-xl rim-btn-brass font-extrabold text-xs flex flex-col items-center justify-center gap-1 disabled:opacity-40 transition"
            >
              <span className="inline-flex items-center gap-1.5">
                <ResourceIcon type="silver" className="w-4 h-4" />
                <span>
                  {canAffordTribute
                    ? `Pay ${raidNegotiation.demandSilver} Silver`
                    : 'Insufficient Silver'}
                </span>
              </span>
              <StressPillBadge preview={payStress} testId="raid-stress-pay" />
            </button>

            <button
              type="button"
              onClick={() => onRaidDecision?.(false)}
              className="min-h-[48px] px-3 py-2 rounded-xl rim-btn-danger font-extrabold text-xs flex flex-col items-center justify-center gap-1 transition"
            >
              <span className="inline-flex items-center gap-1.5">
                <Swords className="w-4 h-4" />
                <span>Refuse &amp; Defend!</span>
              </span>
              <StressPillBadge preview={defendStress} testId="raid-stress-defend" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
