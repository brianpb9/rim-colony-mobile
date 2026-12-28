import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Shield, Swords } from 'lucide-react';
import { isAtCamp } from '../game/character/journey';
import {
  evaluateBattleScales,
  evaluateCommanderStance,
  type BattleScalesReadout,
  type CommanderStance,
  type CommanderStanceOrder,
} from '../game/combat/tacticalMedicine17';
import type { GameState } from '../game/types';

export type CommanderStanceBadgeLabel = 'Probing' | 'Flanking' | 'Siege Harass' | 'Routing!';

export interface BattleScalesViewModel {
  active: boolean;
  colonyCount: number;
  raiderCount: number;
  colonyPower: number;
  raiderPower: number;
  colonyPct: number;
  raiderPct: number;
  barColonyWidthPct: number;
  advantage: BattleScalesReadout['advantage'];
  advantageLabel: string;
  stance: CommanderStance;
  stanceLabel: CommanderStanceBadgeLabel;
  stanceTone: 'info' | 'warn' | 'danger' | 'good';
  counterCue: string;
  commanderReason: string;
  scales: BattleScalesReadout;
  order: CommanderStanceOrder;
}

const STANCE_META: Record<
  CommanderStance,
  { label: CommanderStanceBadgeLabel; tone: BattleScalesViewModel['stanceTone'] }
> = {
  probe: { label: 'Probing', tone: 'info' },
  flank_push: { label: 'Flanking', tone: 'warn' },
  siege_harass: { label: 'Siege Harass', tone: 'danger' },
  rout_retreat: { label: 'Routing!', tone: 'good' },
};

const ADVANTAGE_LABELS: Record<BattleScalesReadout['advantage'], string> = {
  defender_decisive: 'Colony Dominant',
  defender_edge: 'Colony Edge',
  contested: 'Contested',
  attacker_edge: 'Raider Edge',
  attacker_decisive: 'Raider Overwhelming',
};

export function hasActiveRaidForBattleScales(state: GameState): boolean {
  return state.pawns.some(
    (p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing && isAtCamp(p)
  );
}

export function buildBattleScalesViewModel(state: GameState): BattleScalesViewModel | null {
  if (!hasActiveRaidForBattleScales(state)) return null;

  const scales = evaluateBattleScales(state);
  if (!scales.activeBattle) return null;

  const order = evaluateCommanderStance(state, { scales });
  const colonyPct = Math.max(0, Math.min(100, Math.round(scales.balanceRatio * 100)));
  const raiderPct = Math.max(0, 100 - colonyPct);
  const barColonyWidthPct = Math.max(8, Math.min(92, colonyPct));
  const stanceInfo = STANCE_META[order.stance];

  return {
    active: true,
    colonyCount: scales.defender.count,
    raiderCount: scales.attacker.count,
    colonyPower: Math.round(scales.defender.combatPower),
    raiderPower: Math.round(scales.attacker.combatPower),
    colonyPct,
    raiderPct,
    barColonyWidthPct,
    advantage: scales.advantage,
    advantageLabel: ADVANTAGE_LABELS[scales.advantage],
    stance: order.stance,
    stanceLabel: stanceInfo.label,
    stanceTone: stanceInfo.tone,
    counterCue: order.counterCue,
    commanderReason: order.reason,
    scales,
    order,
  };
}

function stanceBadgeClass(tone: BattleScalesViewModel['stanceTone']): string {
  switch (tone) {
    case 'good':
      return 'bg-[#153326] border-[#42B883]/65 text-[#8EE6B8]';
    case 'danger':
      return 'bg-[#3D1819] border-[#E56358]/70 text-[#FFABA4]';
    case 'warn':
      return 'bg-[#382712] border-[#F1A543]/65 text-[#FFD28A]';
    default:
      return 'bg-[#162A33] border-[#65B5CE]/55 text-[#98DBEC]';
  }
}

export interface BattleScalesBarProps {
  state: GameState;
  compact?: boolean;
  className?: string;
}

export const BattleScalesBar: React.FC<BattleScalesBarProps> = ({
  state,
  compact = false,
  className = '',
}) => {
  const [expanded, setExpanded] = useState(false);
  const vm = buildBattleScalesViewModel(state);
  if (!vm) return null;

  return (
    <div
      data-testid="battle-scales-bar"
      data-stance={vm.stance}
      aria-label={`Raid Battle Scales: Colony ${vm.colonyPct}% versus Raiders ${vm.raiderPct}%. Raider stance: ${vm.stanceLabel}`}
      className={`pointer-events-auto self-center w-full max-w-[350px] sm:max-w-[420px] rounded-2xl bg-[#101A1F]/94 border border-[#E56358]/55 shadow-lg overflow-hidden text-[#F1EDE2] ${className}`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        data-testid="battle-scales-toggle"
        className={`w-full min-h-[44px] ${
          compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
        } flex flex-col justify-center gap-1 text-left hover:bg-white/5 transition`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[11px] leading-none">
          <span className="inline-flex items-center gap-1 font-bold text-[#9CE3B2] rf-nums shrink-0">
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>Colony {vm.colonyPower}</span>
            {!compact && <span className="text-[#AEC0C1] font-semibold">({vm.colonyCount})</span>}
          </span>

          <span
            data-testid="battle-scales-stance"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wide shrink-0 ${stanceBadgeClass(vm.stanceTone)}`}
          >
            {vm.stanceLabel}
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </span>

          <span className="inline-flex items-center gap-1 font-bold text-[#FF9B91] rf-nums shrink-0">
            {!compact && <span className="text-[#AEC0C1] font-semibold">({vm.raiderCount})</span>}
            <span>Raiders {vm.raiderPower}</span>
            <Swords className="w-3.5 h-3.5 shrink-0" />
          </span>
        </div>

        {/* Tug-of-War Balance Bar */}
        <div
          className="relative w-full h-2 rounded-full bg-[#3A191B] overflow-hidden border border-white/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={vm.colonyPct}
          aria-label={`Colony combat advantage ${vm.colonyPct}%`}
        >
          <div
            className="h-full bg-gradient-to-r from-[#3DA572] via-[#71BD88] to-[#E8AD55] transition-[width] duration-300"
            style={{ width: `${vm.barColonyWidthPct}%` }}
          />
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-[#F1EDE2]/70"
          />
        </div>
      </button>

      {expanded && (
        <div
          data-testid="battle-scales-intel"
          className="px-3 pb-2 pt-1 border-t border-white/10 text-[11px] space-y-1 bg-[#0C1418]/90"
        >
          <div className="flex items-center justify-between gap-2 text-[#AEC0C1] rf-nums">
            <span>
              Balance: <strong className="text-[#F1EDE2]">{vm.advantageLabel}</strong> ({vm.colonyPct}% / {vm.raiderPct}%)
            </span>
            <span>
              Morale {Math.round(vm.scales.defender.moraleScore)} vs {Math.round(vm.scales.attacker.moraleScore)}
            </span>
          </div>
          <p className="text-[#98DBEC] leading-snug">
            <strong>Counter-Intel:</strong> {vm.counterCue}
          </p>
        </div>
      )}
    </div>
  );
};
