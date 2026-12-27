import { Shield } from 'lucide-react';
import { answerDefense } from '../game/ai/defense';
import { secondsAtSpeed } from '../game/ai/rescue';
import type { GameState } from '../game/types';

type Props = {state: GameState; refresh: () => void; narrow?: boolean};

export function DefenseCard({state, refresh, narrow}: Props) {
  const d = state.defense;
  if (d?.order !== 'ask') return null;
  const hostiles = state.pawns.filter(p => (p.faction === 'raider' || p.faction === 'animal') &&
    !p.dead && !p.downed && !p.fleeing);
  if (!hostiles.length) return null;
  const seconds = secondsAtSpeed(state, Math.max(0, d.until - state.gameTime));
  const choose = (approve: boolean) => { answerDefense(state, approve); refresh(); };
  return (
    <section aria-label="Emergency response" data-testid="defense-card"
      className={'pointer-events-auto rounded-2xl border border-[#dba965] bg-[#251f1b] p-3 shadow-lg text-white text-xs ' +
        (narrow ? 'max-w-[calc(100%-344px)] self-start' : 'max-w-sm w-full')}>
      <div className="flex items-center gap-2 text-sm font-bold">
        <Shield className="size-4 shrink-0 text-[#f2bd69]" />
        <span className="grow">{hostiles.length === 1 ? 'One attacker nearby' : hostiles.length + ' attackers nearby'}</span>
        <span className="tabular-nums text-[#f2bd69]">{state.speed ? seconds + 's' : 'Paused'}</span>
      </div>
      <p className="mt-1 leading-4 text-[#e7d9c3]">Move to cover and help the wounded.
        {' '}{d.limit ? 'Use up to ' + d.limit + ' medicine. Keep the last one.' : 'No medicine to spare.'}
        {' '}No reply keeps current orders.</p>
      <div className="mt-2 flex gap-2">
        <button type="button" className="rim-btn-brass rounded-xl flex-1 min-h-[44px] font-semibold"
          onClick={() => choose(true)}>Cover &amp; aid</button>
        <button type="button" className="rim-btn-steel rounded-xl flex-1 min-h-[44px] font-semibold"
          onClick={() => choose(false)}>Handle myself</button>
      </div>
    </section>
  );
}

export function DefenseStatus({state, refresh}: Props) {
  const d = state.defense;
  if (!d || (d.order !== 'delegate' && d.order !== 'player')) return null;
  const reserve = state.pawns.find(p => p.id === d.reserve && !p.dead && !p.downed && !p.awayOnExpeditionId);
  return (
    <button type="button" data-testid="defense-end"
      className="rim-btn-steel text-left rounded-lg px-2 shrink-0 min-h-[44px] max-w-[160px] text-xs"
      onClick={() => { answerDefense(state, false); refresh(); }}>
      <span className="block text-[#f2bd69] font-semibold">Stand down · {d.spent}/{d.limit} meds</span>
      <span className="block truncate">{d.result ?? (reserve ? 'Backup · ' + reserve.name : 'Guarding camp')}</span>
    </button>
  );
}
