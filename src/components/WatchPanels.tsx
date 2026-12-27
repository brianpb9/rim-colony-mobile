import { outfitLimits } from '../game/ai/readiness';
import { useState } from 'react';
import type { GameState, Pawn } from '../game/types';
import { projectNames, projectLabel, type Goal, type Project } from '../game/ai/planTypes';
import { policyFor } from '../game/ai/projects';
import { handsFreeActive, revokeTribute, tributeAvailable, type LivingEvent } from '../game/ai/living';
import { deliberationFor } from '../game/ai/deliberation';
import { restJobLabel } from '../game/character/rest';
import { Captions, ChevronRight, Crosshair, History, MapPin, Shield, Trees, Users } from 'lucide-react';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { EntrySheet } from './EntryUI';
import { eventClock, eventSite, present, watchCost, watchObservation } from './watchDirector';

export type Panel = {kind:'why'|'transcript'|'mandate'|'takeover'; actor?:Pawn; event?:LivingEvent};
interface PanelProps {
  state: GameState;
  panel: Panel;
  project?: Project;
  captions: boolean;
  toggleCaptions: () => void;
  onPanel: (p: Panel) => void;
  onClose: () => void;
  wakeUnavailable:boolean;
  onActivate: (requested:boolean,tribute:boolean) => void;
  onTakeOver: (scope: 'task'|'colony', id?:string) => void;
  onLocate: (id:string) => void;
}

const modeName = {manual:'Manual',ask:'Ask Me',delegate:'Delegate'};

function Mandate({state, onActivate, onClose, onPanel, wakeUnavailable}: PanelProps) {
  const [awake,setAwake]=useState(state.living?.keepAwake ?? true);
  // This consent exists only for this prompt. Reopening a dismissed prompt,
  // Continue, and copies must all begin without spending authority.
  const [allow,setAllow]=useState(false);
  const [revoked,setRevoked]=useState(false);
  const supported=!!navigator.wakeLock;
  const active = handsFreeActive(state);
  const receipt = state.living?.tributeReceipt;
  const paid = receipt && receipt.session===state.living?.sessions ? receipt : undefined;
  const terms = 'Only for a new demand from 4+ active raiders this session. Pay at most 175 silver once and keep at least 75.';
  const policy = state.autonomy?.policy ?? policyFor(state);
  const exceptions = (Object.keys(policy.overrides) as Goal[])
    .filter(k => policy.overrides[k] && policy.overrides[k] !== 'delegate')
    .map(k => projectNames[k] + ' · ' + modeName[policy.overrides[k]!]);
  return <>
    <p className="rw-summary">{active ? 'Routine work and rescue are delegated.' :
      policy.mode === 'delegate' ? 'Keep Delegate and let the crew handle crises.' :
      'Switch from ' + modeName[policy.mode] + ' to Delegate for this session.'} Time keeps moving during attacks and decisions.</p>
    <div className="rw-limits">
      <div><Trees size={20}/><p><strong>Work within {policy.radius} tiles</strong>Keep {policy.reserve} wood in reserve. The crew can share a meal, build solar power with up to two batteries and dig graves away from camp once it’s safe.
        {exceptions.length > 0 && <span>Your exceptions stay in force. {exceptions.join(' · ')}</span>}</p></div>
      <div><Shield size={20}/><p><strong>Supply power and defense</strong>Mine up to {outfitLimits.veins} reachable steel veins within {Math.min(policy.radius,outfitLimits.radius)} tiles per session. Equip up to three guards with carbines. Gear budget up to {outfitLimits.steel} steel and {outfitLimits.wood} wood per session. Mine one rock at a time for approved defenses or the ship reactor. Build a stove only with spare power and supplies. Gear leaves {outfitLimits.keep} steel and your wood reserve. Borrow weapons only during attacks.
        <span>Use up to 2 medicine per raid and keep 1. {state.rescueWatch?.pauseAtSpeed ? 'Your 3× / 5× crisis pause is temporarily off.' : 'No crisis pause, even at 5×.'}</span></p></div>
      <div><Users size={20}/><p><strong>Major decisions stay yours</strong>No silver spent without permission. Arrivals move on after 18 seconds. Invitations, promises and expeditions wait.</p></div>
    </div>
    {!active ? <label className="rw-tribute">
      <input type="checkbox" checked={allow} aria-label="Allow one tribute" aria-describedby="tribute-terms"
        onChange={e=>setAllow(e.target.checked)}/>
      <span><strong>Allow one tribute</strong><span id="tribute-terms">{terms}</span></span>
    </label> : paid ? <div className="rw-tribute">
      <span><strong>Paid {paid.amount} silver · {paid.balance} left</strong>{paid.reason} No further payments allowed.</span>
    </div> : tributeAvailable(state) ? <div className="rw-tribute">
      <span><strong>One tribute allowed</strong>{terms}
        <button type="button" onClick={()=>{revokeTribute(state);setRevoked(true);}}>Revoke tribute</button></span>
    </div> : <p className="rw-footnote" role="status">{revoked ? 'Tribute revoked. No payment is allowed.' : 'Tribute is off for this session.'}</p>}
    <p className="rw-footnote">Exiting Watch keeps Hands-free on. Take over the whole colony or reload to restore {modeName[policy.mode]}.</p>
    {supported ? <label className="rw-keep">
      <input type="checkbox" checked={awake} onChange={e=>setAwake(e.target.checked)}/>
      Keep screen awake during Watch
    </label> : <p className="rw-footnote">Your browser controls screen sleep.</p>}
    {supported && awake && wakeUnavailable && <p className="rw-footnote">Screen lock unavailable. Your display may sleep.</p>}
    {active ? <>
      <button className="entry-primary" onClick={()=>onPanel({kind:'takeover'})}>Take over</button>
      <button className="entry-secondary" onClick={()=>onActivate(supported && awake,false)}>Keep watching</button>
    </> : <>
      <button className="entry-primary" data-testid="watch-start" onClick={()=>onActivate(supported && awake,allow)}>Start hands-free</button>
      <button className="entry-secondary" onClick={onClose}>Keep current settings</button>
    </>}
  </>;
}

function TakeOver({state, project, onTakeOver, onClose}: PanelProps) {
  return <>
    <p className="rw-summary">Time is paused. Work already completed is safe.</p>
    <div className="entry-surface entry-menu rw-controls">
      {project && <button onClick={()=>onTakeOver('task',project.id)} aria-label="This task">
        <Crosshair/><span><strong>This task · {projectLabel(project)}</strong>
        Keep existing blueprints. Other work stays delegated when you resume.</span><ChevronRight/>
      </button>}
      <button onClick={()=>onTakeOver('colony')} aria-label="Whole colony">
        <Users/><span><strong>Whole colony</strong>End Hands-free and restore {modeName[state.autonomy?.policy.mode ?? 'manual']}. Time stays paused.</span><ChevronRight/>
      </button>
    </div>
    {!project && <p className="rw-footnote">No active project to take over individually.</p>}
    <button className="entry-secondary" onClick={onClose}>Keep watching</button>
  </>;
}

function Transcript({state,captions,toggleCaptions,onLocate}: PanelProps) {
  const history = state.living?.events.slice(-30).reverse() ?? [];
  return <>
    <div className="entry-surface entry-menu">
      <button role="switch" aria-checked={captions} onClick={toggleCaptions}>
        <Captions/>Show captions<i aria-hidden/>
      </button>
    </div>
    {!history.length && <p className="rw-summary">The crew’s first Hands-free decisions will appear here.</p>}
    <ol className="rw-log">
      {history.map(event=>{
        const actor = state.pawns.find(p => p.id === event.actor);
        const site = eventSite(event);
        const target = site ? 'place:'+site.x+','+site.y : present(state,event.actor)?.id;
        return <li key={event.id}>
          <div><strong>{actor?.name ?? 'Colony'}</strong> · {eventClock(state,event)}</div>
          <p>{event.text}</p>
          {target && <button onClick={()=>onLocate(target)}>
            {site ? <><MapPin size={16}/>Show location</> : <><Crosshair size={16}/>Follow {actor?.name}</>}
          </button>}
        </li>;
      })}
    </ol>
  </>;
}

function Reason({state,panel,onLocate,onPanel}:PanelProps) {
  const {actor:pawn,event} = panel;
  const here = pawn && present(state,pawn.id);
  const thought = here && deliberationFor(state,here);
  const history = state.living?.events ?? [];
  const cause = event?.kind === 'fact' ? history.find(e => e.causes?.includes(event.id) && e.kind==='decision') :
    event?.decision && history.find(e => e.id === event.decision);
  const study = !event && here?.job.type==='research' && state.research.study;
  const choice = cause || event || (study && study.tech===state.research.activeTech ?
    history.find(e => e.id===study.decision) : undefined);
  const debt = here && state.workshop?.favors[here.id];
  const teacher = debt && present(state,debt.teacher);
  const reference = choice?.memory ?? (teacher && !event ? debt?.effect : undefined);
  const memory = reference && history.find(e => e.id===reference);
  const reason = choice?.why || thought?.why || here?.lastWorkReason;
  const cost = watchCost(state,event ?? choice);
  const alternative = choice?.alternative || thought?.alternative;
  const next = event?.next || choice?.next || thought?.next;
  const evidence = choice?.debate && history.find(e => e.id === choice.debate?.evidence);
  const witness = evidence && state.pawns.find(p => p.id===evidence.actor);
  return <>
    {here && <div className="rw-person">
      <CharacterPortraitSVG pawn={here} size={58} animate={false}/>
      <p><strong>{here.name}</strong>{thought?.aim || restJobLabel(here)}</p>
    </div>}
    {event && <p className="rw-event">{event.text}</p>}
    <dl className="rw-reasons">
      {here && <><dt>Now</dt><dd>{here.downed ? 'Downed' : watchObservation(state,here)}</dd></>}
      {evidence && evidence.id!==event?.id && <><dt>{witness?.name ?? 'Report'}</dt><dd>{evidence.text}</dd></>}
      {reason && <><dt>Why</dt><dd>{reason}</dd></>}
      {cost && <><dt>Cost</dt><dd>{cost}</dd></>}
      {alternative && alternative!==next && <><dt>Set aside</dt><dd>{alternative}</dd></>}
      {next && <><dt>Next</dt><dd>{next}</dd></>}
      {thought?.trust && <><dt>Trust</dt><dd>{thought.trust}</dd></>}
      {teacher && here && !event && <><dt>Promise</dt><dd>
        I owe {teacher.name} a lesson.{(here.hp < here.maxHp*.82 || teacher.hp < teacher.maxHp*.82) &&
          ' We need to recover before we can practice.'}
      </dd></>}
      {memory && <><dt>Memory</dt><dd>{memory.text}</dd></>}
    </dl>
    {here && <button className="entry-primary" onClick={()=>onLocate(here.id)}>
      <Crosshair size={20}/> Follow {here.name}
    </button>}
    <button className="entry-secondary" onClick={()=>onPanel({kind:'transcript'})}>
      <History size={18}/>Transcript
    </button>
  </>;
}

const titles = {mandate:'Hands-free',takeover:'Take over',why:'Why this choice?',transcript:'Transcript'};
export function WatchPanels(props: PanelProps) {
  const kind = props.panel.kind;
  const Content = {mandate:Mandate,takeover:TakeOver,why:Reason,transcript:Transcript}[kind];
  return <div className="rw-layer" onKeyDown={e=>e.stopPropagation()}>
    <EntrySheet title={titles[kind]} onClose={props.onClose}>
      <Content {...props}/>
    </EntrySheet>
  </div>;
}
