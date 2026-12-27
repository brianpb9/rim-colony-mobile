import { HeartPulse, MapPin, Shield } from 'lucide-react';
import { releaseMedic, reserveMedic, rescueLabel, rescueWatch, secondsAtSpeed } from '../game/ai/rescue';
import {
  canApplyAidNow, commandDraftedAutoCover, commandRescuePawn,
  useFieldMedkit, type CriticalTriageInfo,
} from '../game/engine';
import type { GameState, Pawn } from '../game/types';

type Props = {
  state: GameState;
  refresh: () => void;
  toast: (text: string, ok?: boolean) => void;
};

export function RescueControls({state, refresh, toast, showReserve}: Props & {showReserve: boolean}) {
  const medic = reserveMedic(state);
  const held = state.pawns.find(p => p.id === state.rescueWatch?.reserveId && !p.drafted && !p.downed && !p.dead);
  const paused = !!state.rescueWatch?.pauseAtSpeed;
  return <>
    {showReserve && !held && medic && (
      <button className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-semibold shrink-0"
        type="button" onClick={() => {
          const held = releaseMedic(state);
          if (held) toast(held.name + ' on standby. Use Hold Here on their card to cancel.');
          refresh();
        }}>
        Release one medic · {medic.name}
      </button>
    )}
    <button type="button" aria-pressed={paused}
      className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-semibold shrink-0"
      onClick={() => {
        rescueWatch(state).pauseAtSpeed = !paused;
        toast(paused ? '3× / 5× rescue pause off.' : 'At 3× / 5×, pause on the first critical bleed.');
        refresh();
      }}>
      Pause at 3× / 5× · {paused ? 'On' : 'Off'}
    </button>
  </>;
}

type BannerProps = Props & {
  info: CriticalTriageInfo;
  locate: (p: Pawn) => void;
  narrow: boolean;
  others: Pawn[];
};

export function RescueBanner({state, info, locate, narrow, others, refresh, toast}: BannerProps) {
  const patient = state.pawns.find(p => p.id === info.patientId);
  if (!patient) return null;
  const medic = state.pawns.find(p => p.id === info.rescuerId);
  const stable = info.phase === 'Stable' || info.phase === 'Evacuating';
  const countdown = Number.isFinite(info.bloodSeconds) ? secondsAtSpeed(state, info.bloodSeconds) : null;
  const threat = state.pawns.some(p => !p.dead && !p.downed && !p.fleeing &&
    (p.faction === 'raider' || p.faction === 'animal'));
  const time = countdown === null ? '' : ' · ' + (patient.downed ? 'Blood loss' : 'Collapse') + ' ~' + countdown + 's';
  const phase = [info.phase, info.rescuerName, info.etaSec && 'Aid ~' + secondsAtSpeed(state, info.etaSec) + 's',
    info.noSafeRescuerReason, info.triageReason].filter(Boolean).join(' · ');
  const act = (p: Pawn, release: boolean) => {
    if (commandRescuePawn(state, p.id, release)) toast('Rescue assigned for ' + p.name + '.');
    else toast(rescueLabel(state, p).text, false);
    refresh();
  };
  const action = 'min-h-[44px] shrink-0 px-3 rounded-xl font-semibold text-xs';
  return (
    <section data-testid="critical-triage-banner" aria-label="Rescue"
      className={'pointer-events-auto w-full rounded-2xl border text-white p-2 shadow-xl text-xs ' +
        (stable ? 'bg-[#173930] border-[#71BD88] ' : 'bg-[#44181E] border-[#F08076] ') +
        (narrow ? 'self-start max-w-[calc(100%-344px)]' : 'max-w-xl landscape:sm:max-w-[min(52vw,36rem)]')}>
      <div className="flex items-center gap-2">
        <button type="button" data-testid="critical-triage-locate-patient"
          className="min-h-[44px] flex-1 min-w-0 text-left leading-snug [overflow-wrap:anywhere]" onClick={() => locate(patient)}>
          <span className="font-bold"><HeartPulse className="inline size-4 mr-1" aria-hidden/>
            {patient.name} · {info.hp}/{info.maxHp} HP{time}
          </span>
          <span role="status" className="block mt-0.5">{phase}</span>
        </button>
        {!stable && <button type="button" className={action + ' rim-btn-brass disabled:opacity-75'}
          disabled={!canApplyAidNow(state, patient) || state.resources.medicine < 1}
          onClick={() => {
            if (useFieldMedkit(state, patient.id)) toast(patient.name + ' stabilized · 1 medicine used');
            refresh();
          }}>
          {state.resources.medicine < 1 ? 'No meds' : canApplyAidNow(state, patient) ? 'Medkit · 1' : 'Resume for aid'}
        </button>}
      </div>
      {(medic || info.canDispatch || (threat && !stable) || others.length > 0) &&
        <div className="flex gap-1.5 overflow-x-auto pt-1">
          {medic ? (
            <button data-testid="critical-triage-follow-rescuer" type="button" className={action + ' rim-btn-steel'} onClick={() => locate(medic)}>
              <MapPin className="inline size-4 mr-1" aria-hidden/>Follow {medic.name}
            </button>
          ) : info.canDispatch && (
            <button data-testid="critical-triage-rescue" type="button" className={action + ' rim-btn-steel'}
              onClick={() => act(patient, !!info.release)}>
              {info.release ? 'Release one medic' : 'Rescue'}
            </button>
          )}
          {threat && !stable && <button type="button" className={action + ' rim-btn-steel'}
            onClick={() => {
              const n = commandDraftedAutoCover(state, patient);
              if (!n) toast('No free drafted defender with reachable cover.', false);
              else toast('Defenders moving to cover near ' + patient.name + '.');
              refresh();
            }}>
            <Shield className="inline size-4 mr-1" aria-hidden/>Cover rescue
          </button>}
          {others.map(other => {
            const {button} = rescueLabel(state, other);
            return <button type="button" className={action + ' rim-btn-steel'} key={other.id}
              onClick={() => button ? act(other, button === 'Release one medic') : locate(other)}>
              {button ?? 'Locate'} · {other.name}
            </button>;
          })}
        </div>}
    </section>
  );
}
