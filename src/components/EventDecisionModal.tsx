import React from 'react';
import { AlertTriangle, Check, Gift, Lock, Shield, UserCheck, UserX } from 'lucide-react';
import { WEAPONS } from '../game/constants';
import { PendingArrivalEvent } from '../game/types';

interface EventDecisionModalProps {
  event: PendingArrivalEvent;
  onDecision: (decision: 'accept' | 'decline' | 'arrest') => void;
}

export const EventDecisionModal: React.FC<EventDecisionModalProps> = ({ event, onDecision }) => {
  const c = event.candidate;
  const allSkills: Array<[string, number]> = [
    ['Shooting', c.skills.shooting],
    ['Melee', c.skills.melee],
    ['Build', c.skills.construction],
    ['Mining', c.skills.mining],
    ['Growing', c.skills.growing],
    ['Cooking', c.skills.cooking],
    ['Medical', c.skills.medical],
    ['Intellect', c.skills.intellectual],
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/72 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rim-panel-warm rounded-2xl p-3.5 sm:p-4 shadow-2xl space-y-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e6b365]">
              {event.kind === 'chased_refugee'
                ? 'Urgent RimWorld Event'
                : event.kind === 'traveler_offer'
                  ? 'Visitor Interaction'
                  : 'Arrival Event'}
            </div>
            <h2 className="rim-display text-lg font-bold text-[#f8f3e9] leading-tight">
              {event.title}
            </h2>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-[#2a2216] border border-[#e2a84b]/45 text-[10px] font-bold text-[#f3ce8d] shrink-0">
            Age {event.age}
          </span>
        </div>

        <p className="text-xs text-[#d6dce6] leading-relaxed">{event.story}</p>

        {/* Randomized Stranger Profile Card */}
        <div className="bg-[#11161e]/90 border border-white/12 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {/* RimWorld Pawn Silhouette Portrait */}
              <div className="relative w-10 h-10 rounded-lg bg-[#0c1016] border border-[#e2a84b]/45 flex items-center justify-center shrink-0 overflow-hidden">
                <span
                  className="absolute bottom-0 w-7 h-4 rounded-t-full border border-black/50"
                  style={{ backgroundColor: c.shirtColor }}
                />
                <span
                  className="absolute top-1.5 w-4.5 h-4.5 rounded-full border border-black/60"
                  style={{ backgroundColor: c.skinColor }}
                />
                <span
                  className="absolute top-1 w-4.5 h-2 rounded-t-full"
                  style={{ backgroundColor: c.hairColor }}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-bold text-white">{c.name}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2a2216] border border-[#e2a84b]/35 text-[#f0c77c] font-bold">
                    {c.trait}
                  </span>
                </div>
                <div className="text-[10.5px] text-[#9aa6b8] truncate">
                  {event.backstory} · Gear: <span className="text-[#e2e8f0]">{WEAPONS[c.weapon].name}</span>
                  {c.hasArmor && <Shield className="inline w-3 h-3 text-amber-400 ml-1" />}
                </div>
              </div>
            </div>
          </div>

          {/* All 8 Skills Profiling Grid */}
          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-white/10">
            {allSkills.map(([label, lv]) => {
              const isHigh = lv >= 10;
              const isGood = lv >= 8 && lv < 10;
              return (
                <div
                  key={label}
                  className={`rounded-lg px-1.5 py-1 border text-center ${
                    isHigh
                      ? 'bg-[#362612]/90 border-[#e2a84b]/80 text-[#fde6b8]'
                      : isGood
                        ? 'bg-[#1a2433]/90 border-sky-400/40 text-sky-200'
                        : 'bg-[#131820]/80 border-white/8 text-[#9aa6b8]'
                  }`}
                >
                  <div className="text-[9px] font-semibold truncate">{label}</div>
                  <div className="rim-mono text-xs font-bold leading-tight">
                    {isHigh ? '🔥' : ''}
                    {lv}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Gift or Raid Risk Callout */}
        {event.giftNote && (
          <div className="flex items-center gap-2 bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold">
            <Gift className="w-4 h-4 shrink-0 text-emerald-300" />
            <span>{event.giftNote}</span>
          </div>
        )}
        {event.riskNote && (
          <div className="flex items-center gap-2 bg-rose-950/85 border border-rose-500/60 text-rose-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{event.riskNote}</span>
          </div>
        )}

        {/* 3 Authentic RimWorld Choices (Comfy Large Mobile Buttons) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <button
            onClick={() => onDecision('accept')}
            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass font-black text-xs flex items-center justify-center gap-1.5 transition"
          >
            <UserCheck className="w-4 h-4" />
            Accept Join
          </button>
          <button
            onClick={() => onDecision('arrest')}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-950/90 border border-amber-500/70 text-amber-200 hover:bg-amber-900 font-bold text-xs flex items-center justify-center gap-1.5 transition"
          >
            <Lock className="w-4 h-4" />
            Arrest (Prison)
          </button>
          <button
            onClick={() => onDecision('decline')}
            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel font-bold text-xs flex items-center justify-center gap-1.5 transition"
          >
            <UserX className="w-4 h-4" />
            Turn Away
          </button>
        </div>

        <div className="text-[10px] text-[#9aa6b8] text-center flex items-center justify-center gap-1">
          <Check className="w-3 h-3 text-[#e2a84b]" />
          Arrested prisoners can be Recruited later (25 Ag) or Ransomed (+90 Ag)!
        </div>
      </div>
    </div>
  );
};
