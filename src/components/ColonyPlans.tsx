import {ColonyTarget} from './ColonyTarget';
import {
  WorkshopReport,
  summarizeColonyIdle,
  summarizeForemanRow,
  summarizePowerGrid,
  summarizeWarehouseStorage,
} from './WorkshopReport';
import { foremanReport } from '../game/ai/jobForeman';
import { fieldMandate, fieldOutlook } from '../game/ai/fieldExpansion';
import { handsFreeActive, endHandsFree, setLivingEnabled } from '../game/ai/living';
import { eventInbox } from '../game/ai/handsFree';
import { CouncilAgenda } from './CouncilAgenda';
import { housingShape } from '../game/ai/projectSites';
import { projectLabel, projectNames as goals } from '../game/ai/planTypes';
import { useEffect, useRef, useState } from 'react';
import {
  Axe, BedDouble, Check, ChevronRight, CircleCheck, ClipboardList, FlaskConical, Hammer,
  MapPin, Minus, Plus, SlidersHorizontal, Trees, X, Utensils, Flame, Sprout, Sun, Battery, Shield, Thermometer,
} from 'lucide-react';
import type { GameState } from '../game/types';
import { TREE_WOOD } from '../game/constants';
import type { Goal, Mode, Policy, Project } from '../game/ai/planTypes';
import {
  focusProject, gatherWood, planAction, planFacts, policyFor, requestPlan, setPolicy,
} from '../game/ai/projects';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { isProjectJob, watchActivity } from './WatchBar';
import { finished, planTarget, type PlanTarget } from './planTarget';
export type { PlanTarget } from './planTarget';
import './ColonyPlans.css';

interface PlanProps {
  state: GameState;
  onChange: () => void;
  onOpen: (target?: PlanTarget) => void;
  target?: PlanTarget;
  onFollow: (id: string) => void;
  onLocate: (x: number, y: number) => void;
  onBuildFire: () => void;
  onClose: () => void;
  onFocus: (x: number, y: number) => void;
  onPreview?: (id?: string) => void;
}

const icons = { dorm: BedDouble, desk: FlaskConical, wood: Trees, table:Utensils, farm:Sprout,
  solar_panel:Sun,battery:Battery,sandbag:Shield,stove:Utensils,campfire:Flame,heater:Thermometer };
const price = (p:Project) => Object.entries(p.cost).filter(([,amount])=>amount).map(([kind,amount])=>amount+' '+kind).join(' · ');
const modes = { manual: 'Manual', ask: 'Ask Me', delegate: 'Delegate' };
const stages: Record<Project['status'], string> = {
  proposed: 'Proposed', blocked: 'Blocked', gathering: 'Gathering wood',
  building: 'Building', paused: 'Paused', operational: 'Ready', used: 'In use', cancelled: 'Cancelled',
};
const isOffer = (p: Project) => p.status === 'proposed' || p.status === 'blocked';
const isWorking = (p: Project) => p.status === 'building' || p.status === 'gathering';
const approveText = (p: Project) => p.goal === 'wood' ? 'Gather Wood' : p.goal==='table' ? 'Build here' : p.goal==='farm' ? 'Mark plot' : 'Approve & Build';

type Facts = ReturnType<typeof planFacts>;
type WarmthProps = Pick<PlanProps, 'onLocate' | 'onBuildFire'>;

export function shouldShowPlanCard(
  state: GameState,
  delegatedSession: boolean = handsFreeActive(state) || Boolean(state.autopilot?.enabled)
): boolean {
  const p = focusProject(state);
  if (!p) return false;
  const active =
    isOffer(p) ||
    isWorking(p) ||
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

export function projectLine(p: Project) {
  const status = p.blocked ?? (p.status === 'building' ? `${p.completed}/${p.total} built` : stages[p.status]);
  return `${projectLabel(p)} · ${status}`;
}

function benefit(p: Project, facts: Facts) {
  if (p.goal === 'dorm') {
    const count = facts.beds === 1 ? '1 bed' : facts.beds + ' beds';
    return facts.stillNeeded ? count + ' now · ' + facts.stillNeeded + ' still needed' : count;
  }
  if (p.goal==='farm') return '2 × 2 plots · No cost';
  if (facts.dining) return price(p)+' · '+facts.dining.seats+' places';
  return p.goal==='wood' ? `Target ${p.target} wood` : price(p);
}

function Proposal({state, project: p, facts}: {state: GameState; project: Project; facts: Facts}) {
  const speaker = state.pawns.find(person => person.id === p.proposerId && !person.dead);
  const Icon = icons[p.goal];
  const request = p.goal === 'wood' ? p.reason
    : p.goal === 'desk' ? 'Can we build a desk for research?'
    : p.goal !== 'dorm' ? p.reason
    : p.housing === 'bed' ? 'Can we fit another bed indoors?'
    : p.housing === 'cabin' ? 'Can we build a cabin for one?'
    : state.hour >= 6 && state.hour < 17 ? 'Can we build a dorm before dark?' : 'Can we build a dorm for the crew?';
  return (
    <>
      <div className="rp-speaker">
        <span className="rp-medallion">
          {speaker ? <CharacterPortraitSVG pawn={speaker} size={48} animate={false} /> : <Icon size={22} />}
        </span>
        <div>
          <p>{speaker && <>{speaker.name} · </>}<span>{projectLabel(p)}</span></p>
          <h3>{request}</h3>
        </div>
      </div>
      <p className="rp-summary">
        {benefit(p, facts)}
        {p.goal==='table' && !p.blocked ? <>
          {facts.incoming>0 && <> · Gather {facts.incoming}</>}
          {' · '}{facts.remaining} left
        </> : !p.blocked && <>
          {facts.incoming > 0 && <> · <span className="rp-long">Gather </span><span className="rp-short">+</span>{facts.incoming} wood</>}
          {facts.cost>0 && <> · {facts.remaining} <span className="rp-long">wood </span>left</>}
        </>}
      </p>
    </>
  );
}

function WarmthActions({facts, onLocate, onBuildFire}: WarmthProps & {facts: Facts}) {
  const {coldPawn, fire, canBuildFire} = facts;
  if (!coldPawn) return null;
  return (
    <div className="rp-warmth">
      <button type="button" onClick={() => onLocate(Math.floor(coldPawn.x), Math.floor(coldPawn.y))}>
        Find {coldPawn.name}
      </button>
      {fire ? <button type="button" onClick={() => onLocate(fire.x, fire.y)}>Show fire</button>
        : canBuildFire && <button type="button" onClick={onBuildFire}>Build fire</button>}
    </div>
  );
}

function Hold({project:p, facts, ...actions}: WarmthProps & {project:Project; facts:Facts}) {
  if (!p.blocked) return null;
  return (
    <>
      <p role="status" className="rp-warn">{p.blocked}{facts.coldPawn && (
        p.paid ? ' Already paid. Work resumes when safe.' :
        p.decision && p.permissionId ? ' Approval saved. Work resumes when safe.' :
        ' Approval needed once everyone is warm.'
      )}</p>
      <WarmthActions facts={facts} {...actions} />
    </>
  );
}

function ResultLink({state, project, onOpen}: Pick<PlanProps, 'state' | 'onOpen'> & {project: Project}) {
  const destination = planTarget(state, project, 'result');
  return (
    <button type="button" className="rp-result" data-plan-source="result" onClick={() => onOpen(destination)}>
      <CircleCheck size={19}/><span>{destination.summary}</span><ChevronRight size={18}/>
    </button>
  );
}

export function PlanCard({ state, onOpen, onChange, onFollow, onLocate, onBuildFire }: PlanProps) {
  const p = focusProject(state);
  const [notice, setNotice] = useState<{ id: string; version: number; text: string }>();
  const pressed = useRef<{ id: string; version: number } | null>(null);
  if (!p || !shouldShowPlanCard(state)) return null;
  const { id, version } = p;
  const facts = planFacts(state, p);
  const act = (action: 'approve' | 'later') => {
    const touched = pressed.current;
    pressed.current = null;
    const text = touched && (touched.id !== id || touched.version !== version)
      ? 'The plan changed. Review it before deciding.'
      : planAction(state, id, version, action);
    setNotice({ id, version: p.version, text });
    onChange();
  };
  if (finished(p)) return (
    <section className="rp-card"><ResultLink state={state} project={p} onOpen={onOpen}/></section>
  );
  if (isWorking(p) || p.status === 'paused') {
    const worker = state.pawns.find(person => isProjectJob(person, p));
    const destination = planTarget(state, p, 'progress');
    const label = p.status === 'paused' ? 'Saved for later' : p.status === 'gathering'
      ? `Gathering wood · ${facts.stock}/${p.target}` : `${p.completed}/${p.total} built`;
    return (
      <section className="rp-card" aria-label="Project progress">
        <div className="rp-progress">
          <button type="button" data-plan-source="progress" onClick={() => onOpen(destination)}>
            <span>
              <strong>{projectLabel(p)}</strong> · {label}
              {p.status === 'building' && <progress aria-label="Construction" value={p.completed} max={p.total}/>}
            </span>
            <ChevronRight size={17}/>
          </button>
          {worker && <button type="button" className="rp-link" onClick={() => onFollow(worker.id)}>Follow {worker.name}</button>}
        </div>
        <Hold project={p} facts={facts} onLocate={onLocate} onBuildFire={onBuildFire}/>
      </section>
    );
  }
  if (!isOffer(p)) return null;
  const blocked = Boolean(p.blocked) || p.status === 'blocked';
  const destination = planTarget(state, p, 'details');
  const prior = (p.goal === 'desk' || p.goal==='table') && state.autonomy?.projects.find(project =>
    (project.goal === 'dorm' || project.goal==='table') && finished(project) &&
    state.alerts.some(a=>a.projectId===project.id && state.gameTime-a.createdAt<15));
  return (
    <section className="rp-card" aria-label="Colony proposal" data-goal={p.goal}
      onPointerDown={() => { pressed.current = {id, version}; }}
      onPointerCancel={() => { pressed.current = null; }}
      onKeyDown={() => { pressed.current = null; }}>
      {prior && <ResultLink state={state} project={prior} onOpen={onOpen}/>}
      <Proposal state={state} project={p} facts={facts}/>
      <Hold project={p} facts={facts} onLocate={onLocate} onBuildFire={onBuildFire}/>
      {notice?.id === id && notice.version === version && notice.text && !blocked &&
        <p role="status" className="rp-warn">{notice.text}</p>}
      <div className="rp-actions">
        {!blocked && <button type="button" className="rp-primary" onClick={() => act('approve')}>
          {approveText(p)}
        </button>}
        <button type="button" data-plan-source="details" className="rp-link" onClick={() => onOpen(destination)}>{p.goal==='table'&&!blocked?'Choose spot':'Plan details'}</button>
        <button type="button" className="rp-subtle" onClick={() => act('later')}>Later</button>
      </div>
    </section>
  );
}

function PolicyControls({state, onChange}: Pick<PlanProps, 'state' | 'onChange'>) {
  const policy = policyFor(state);
  const update = (patch: Partial<Policy>) => {
    setPolicy(state, patch);
    onChange();
  };
  const limits = [
    { field: 'reserve', label: 'Keep in reserve', unit: 'wood', min: 0, max: 100, step: 10 },
    { field: 'woodTarget', label: 'Stock target', unit: 'wood', min: 0, max: 200, step: 10 },
    { field: 'radius', label: 'From camp', unit: 'tiles', min: 6, max: 24, step: 2 },
  ] as const;
  return (
    <>
      <div className="rp-row">
        <span className="grow">{handsFreeActive(state) ? 'Hands-free · temporary' : 'Hands-free in Watch'}</span>
        <button type="button" className="rp-secondary" onClick={() => {
          if (handsFreeActive(state)) endHandsFree(state);
          else setLivingEnabled(state,!!state.living?.disabled);
          onChange();
        }}>{handsFreeActive(state) ? 'End session' : state.living?.disabled ? 'Enable' : 'Disable'}</button>
      </div>
      {handsFreeActive(state) && <p className="rp-note">Choosing a default ends this session. Your saved policy is {modes[state.autonomy!.policy.mode]}.</p>}
      <div role="group" aria-label="Default colony policy"  className="rp-modes">
        {(Object.keys(modes) as Mode[]).map(mode =>
          <button type="button" key={mode} aria-pressed={mode === policy.mode}
            onClick={() => update({mode})}>{mode === policy.mode && <Check size={16}/>}{modes[mode]}</button>)}
      </div>
      <p className="rp-note">
        {policy.mode === 'manual' && 'You place orders. Residents still care for themselves.'}
        {policy.mode === 'ask' && 'Residents wait for you to approve plans and emergency cover.'}
        {policy.mode === 'delegate' && 'Residents can gather and build within these limits. Emergency cover can use up to 2 medicine per attack and keeps the last one in reserve.'}
        {' '}You can set each task separately. Crew dorm includes indoor beds and one-person cabins.
      </p>
      <h3 className="rp-caption">Task permissions</h3>
      {(Object.keys(goals) as Goal[]).map(goal => {
        const Icon = icons[goal];
        return (
          <label key={goal} className="rp-row">
            <Icon size={17} className="text-[var(--rf-gold)]" />
            <span className="grow font-semibold">{goals[goal]}</span>
            <select value={policy.overrides[goal] ?? ''} onChange={e => {
              const overrides = {...policy.overrides};
              if (e.target.value) overrides[goal] = e.target.value as Mode;
              else delete overrides[goal];
              update({overrides});
            }}>
              <option value="">Default · {modes[policy.mode]}</option>
              {Object.entries(modes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        );
      })}
      <h3 className="rp-caption">Work limits</h3>
      {limits.map(({field, label, unit, min, max, step}) => (
        <div key={field} className="rp-row">
          <span className="grow">{label}</span>
          <button type="button" className="rp-secondary" aria-label={`Decrease ${label}`}
            disabled={policy[field] <= min} onClick={() => update({[field]: Math.max(min, policy[field] - step)})}>
            <Minus size={16} />
          </button>
          <strong className="w-[4.75rem] text-center rf-nums">{policy[field]} {unit}</strong>
          <button type="button" className="rp-secondary" aria-label={`Increase ${label}`}
            disabled={policy[field] >= max} onClick={() => update({[field]: Math.min(max, policy[field] + step)})}>
            <Plus size={16} />
          </button>
        </div>
      ))}
      <p className="rp-note">
        Approving a building also authorizes the trees in its plan. Wood supply covers separate gathering orders.
      </p>
    </>
  );
}

function FieldForecast({state}:{state:GameState}) {
  const report=fieldOutlook(state);
  return <p className="rp-note"><b>Field forecast</b> · {report.reason} {report.status}</p>;
}

function Ledger({project:p, facts}: {project:Project; facts:Facts}) {
  if (p.goal==='farm') return <p className="rp-note">A grower plants the plot when the ground is warm.</p>;
  return (
    <dl className="rp-ledger">
      {facts.dining && <>
        <dt>From {facts.fire ? 'campfire':'camp'}</dt><dd>{facts.dining.distance} tiles</dd>
        <dt>Open places</dt><dd>{facts.dining.seats}</dd>
      </>}
      <dt>{p.paid ? 'Starting stock' : 'In stock'}</dt><dd>{facts.stock} wood</dd>
      {facts.incoming > 0 && <>
        <dt>{p.paid ? 'Gathered' : 'Gather nearby'}</dt><dd>+{facts.incoming} wood</dd>
      </>}
      {p.goal !== 'wood' && <>
        <dt>{p.paid ? 'Paid' : 'Build cost'}</dt>
        <dd>−{price(p)}</dd>
        <dt>After building</dt><dd>{facts.remaining} wood</dd>
        <dt>Minimum reserve</dt><dd>{facts.reserve} wood</dd>
      </>}
    </dl>
  );
}

function Result({state, project:p, target}: {state: GameState; project?: Project; target: PlanTarget}) {
  // History uses the captured identity. A newer dorm may occupy this site.
  const event = state.eventHistory?.find(e => e.projectId === target.projectId &&
    (!target.actorId || e.actorId === target.actorId));
  const actor = state.pawns.find(c => c.id === target.actorId);
  const facts = p && planFacts(state, p);
  return (
    <section aria-label="Project result" className="rp-receipt">
      <div className="rp-speaker">
        {actor ? <span className="rp-medallion">
          <CharacterPortraitSVG pawn={actor} size={48} animate={false} />
        </span> : <CircleCheck size={28}/>}
        <div>
          <p>{p ? projectLabel(p) : 'Project history'}</p>
          <h3>{target.summary}</h3>
        </div>
      </div>
      {event && <p className="rp-note">{event.detail}</p>}
      {p && facts && <>
        {p.goal === 'dorm' && <p className="rp-note"><strong>
          {facts.stillNeeded ? benefit(p, facts) : facts.beds === 1 ? '1 sheltered bed' : facts.beds + ' sheltered beds'}
        </strong></p>}
        {p.goal==='stove' && <p className="rp-note">{p.stoveMeals
          ? p.stoveMeals+(p.stoveMeals===1?' meal':' meals')+' cooked with electricity.' : 'Waiting for the first powered meal.'}</p>}
        {facts.users.length > 0 && <p className="rp-note">
          Used by {facts.users.map(c => c.name).join(', ')}
        </p>}
        <Ledger project={p} facts={facts}/>
        {p.goal === 'desk' && !state.research.activeTech &&
          <p className="rp-note">Choose a topic in Research to get started.</p>}
      </>}
      {!p && !event && <p className="rp-note">This project is no longer on the plans board.</p>}
    </section>
  );
}

function ProjectDetails({state, project: p, onMove, treeIndex, onInspect, ...actions}: WarmthProps & {
  state: GameState; project: Project; onMove: () => void;
  treeIndex: number; onInspect: (index: number) => void;
}) {
  if (finished(p)) return <Result state={state} project={p} target={planTarget(state, p, 'result')}/>;
  const facts = planFacts(state, p);
  const residents = state.pawns.filter(c => c.faction === 'colony' && !c.dead).length;
  const crew = state.pawns.filter(person => (p.crew ?? [p.ownerId]).includes(person.id) && !person.dead);
  const site = p.site;
  const siteIndex = p.sites.findIndex(pt => pt.x === site?.x && pt.y === site?.y);
  const movable = !p.paid && (isOffer(p) || p.status === 'gathering') && p.sites.length > 1;
  const tree = p.trees[treeIndex];
  return (
    <>
      {isOffer(p) ? <Proposal state={state} project={p} facts={facts}/> :
        <h3>{projectLabel(p)} · {p.status === 'building' ? `${p.completed}/${p.total} built` : stages[p.status]}</h3>}
      <Hold project={p} facts={facts} {...actions}/>
      {site && (
        <div className="rp-row">
          <MapPin size={17}/>
          <span className="grow rf-nums">{tree ? `Tree ${treeIndex + 1} of ${p.trees.length} · +${TREE_WOOD} wood` :
            siteIndex >= 0 && movable ? `Site ${siteIndex + 1} of ${p.sites.length}` : `Site · (${site.x}, ${site.y})`}</span>
          {p.trees.length > 0 && <button type="button" className="rp-secondary"
            onClick={() => onInspect(treeIndex + 1 < p.trees.length ? treeIndex + 1 : -1)}>
            {!tree ? 'View Tree' : treeIndex + 1 < p.trees.length ? 'Next Tree' : 'View Site'}
          </button>}
          {movable && <button type="button" className="rp-secondary" onClick={onMove}>
            {p.goal==='table'?'Next spot':'Next Site'} <ChevronRight size={15} />
          </button>}
        </div>
      )}
      <Ledger project={p} facts={facts}/>
      {crew.length > 0 && (
        <p className="rp-note">
          <strong>Work crew</strong> · {crew.map(c => `${c.name} (${c.awayOnExpeditionId ? 'away' : watchActivity(c)})`).join(', ')}
          {isOffer(p) && crew.some(person => person.job.type !== 'idle') && ' · Routine work may wait.'}
        </p>
      )}
      {p.goal === 'dorm' && <p className="rp-note">
        <strong>{facts.beds} {facts.beds === 1 ? 'bed' : 'beds'} for {residents} {residents === 1 ? 'resident' : 'residents'}.</strong>
        {' '}{facts.shiftNote ?? 'Settlers choose free beds at bedtime.'}
      </p>}
      {p.goal==='table' && <p className="rp-note">Each diner gets a separate place and +4 mood. Urgent repairs come first.</p>}
      {(p.goal === 'solar_panel' || p.goal === 'battery' || p.goal === 'stove' || p.goal === 'heater') && (() => {
        const power = summarizePowerGrid(state);
        return (
          <p className="rp-note" data-testid="plan-power-status">
            <strong>Power grid · {power.stageLabel}</strong> · {power.benefitLine}.
            {power.blocker ? ` Blocker: ${power.blocker}` : ''}
          </p>
        );
      })()}
      {p.decision && <p className="rp-note">
        {p.decision === 'delegate' ? 'Authorized by colony policy.' : 'Approved by you.'}
      </p>}
    </>
  );
}

function OperationsBrief({
  state,
  onFollow,
  onLocate,
}: {
  state: GameState;
  onFollow: (id: string) => void;
  onLocate: (x: number, y: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const power = summarizePowerGrid(state);
  const storage = summarizeWarehouseStorage(state);
  const idle = open ? summarizeColonyIdle(state) : null;
  const orders = open ? foremanReport(state).map((row) => summarizeForemanRow(state, row)) : [];

  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid="colony-ops-brief"
      className="mt-2 rounded-xl border border-white/10 bg-[#10181d]/70 px-3"
    >
      <summary className="min-h-[44px] py-3 font-bold cursor-pointer text-[#ffcb75]">
        Operations &amp; Foreman · {power.stageLabel} · {storage.badge}
      </summary>
      {open && idle && (
        <div className="pb-3 space-y-2 text-xs leading-snug">
          <div className="rounded-lg bg-black/25 p-2 break-words" data-testid="plans-power-brief">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#ffcb75]">Power Grid</strong>
              <span className="font-semibold text-[#bec9cd]">{power.stageLabel}</span>
            </div>
            <p className="mt-0.5 rf-nums text-[#fff9f0]">{power.metricsLine}</p>
            <p className="text-[#b0e3d4]">{power.benefitLine}</p>
            {power.blocker && <p className="text-[#ffcb75] mt-0.5">Blocker: {power.blocker}</p>}
            {power.recovery && power.blocker && <p className="text-[#bec9cd]">Next step: {power.recovery}</p>}
          </div>

          <div className="rounded-lg bg-black/25 p-2 break-words" data-testid="plans-storage-brief">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#ffcb75]">Warehouse Storage</strong>
              <span className={`font-semibold rf-nums ${storage.tone === 'warn' ? 'text-[#ffcb75]' : 'text-[#86d9a8]'}`}>
                {storage.badge}
              </span>
            </div>
            <p className="mt-0.5 rf-nums text-[#fff9f0]">{storage.headline}</p>
            <p className="text-[#bec9cd]">{storage.detailLine}</p>
          </div>

          <div className="rounded-lg bg-black/25 p-2 break-words" data-testid="plans-idle-brief">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#ffcb75]">Crew Idle Watch</strong>
              <span className={`font-semibold ${idle.tone === 'warn' ? 'text-[#ffcb75]' : 'text-[#86d9a8]'}`}>
                {idle.tone === 'warn' ? 'Attention' : 'Healthy'}
              </span>
            </div>
            <p className="mt-0.5 text-[#fff9f0]">{idle.headline}</p>
            {idle.flaggedRows.length > 0 && (
              <div className="mt-1.5 space-y-1.5">
                {idle.flaggedRows.map((row) => (
                  <div key={row.pawnId} className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                    <span className="min-w-0 text-[#ffcb75]">
                      <strong>{row.name}</strong> · {row.reason} · Next {row.nextReviewLabel}
                    </span>
                    <button
                      type="button"
                      className="rp-secondary shrink-0 min-h-[44px] min-w-[44px]"
                      onClick={() => onFollow(row.pawnId)}
                    >
                      Follow
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg bg-black/25 p-2 break-words space-y-1.5" data-testid="plans-foreman-brief">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#ffcb75]">Foreman Queue</strong>
              <span className="rf-nums text-[#bec9cd]">
                {orders.length} {orders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>
            {orders.length === 0 ? (
              <p className="text-[#bec9cd]">No manual build or bench orders queued.</p>
            ) : (
              orders.map((order, idx) => (
                <div key={idx} className="border-t border-white/10 pt-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#fff9f0]">
                      {order.workerLabel} · {order.title}
                    </strong>
                    <span className="text-[#b0e3d4] shrink-0">{order.statusLabel}</span>
                  </div>
                  <p className="rf-nums text-[#b0e3d4]">
                    {order.progressPct}%{!order.blockerReason || order.blockerReason !== order.reason ? ` · ${order.reason}` : ''}
                  </p>
                  {order.blockerReason && <p className="text-[#ffcb75]">Blocker: {order.blockerReason}</p>}
                  <p className="text-[#bec9cd]">Backup: {order.backupLabel ?? 'None available'}</p>
                  <p className="text-[#94aeb5] rf-nums">Next review: {order.nextReviewLabel}</p>
                  {(order.workerId || (order.x != null && order.y != null)) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {order.workerId && (
                        <button
                          type="button"
                          className="rp-secondary min-h-[44px] min-w-[44px]"
                          onClick={() => onFollow(order.workerId!)}
                        >
                          Follow {order.workerLabel}
                        </button>
                      )}
                      {order.x != null && order.y != null && (
                        <button
                          type="button"
                          className="rp-secondary min-h-[44px] min-w-[44px]"
                          onClick={() => onLocate(order.x!, order.y!)}
                        >
                          Locate
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </details>
  );
}

export function PlanSheet({state, onChange, onClose, onFocus, onPreview, onLocate, onBuildFire, onFollow, target}: PlanProps) {
  const [settings, setSettings] = useState(false);
  const [selected, select] = useState(target?.projectId);
  const [showResult, setShowResult] = useState(Boolean(target?.result));
  const [notice, report] = useState('');
  const [treeIndex, inspect] = useState(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const projects = state.autonomy?.projects.filter(p => p.status !== 'cancelled') ?? [];
  const p = selected ? projects.find(project => project.id === selected) : focusProject(state);
  const historical = target && selected === target.projectId && (showResult || !p);
  const {id, version, goal, site} = p ?? {};
  const point = p?.trees[treeIndex] ?? site ?? p?.trees[0];
  const dormSite = point === site && goal === 'dorm' ? housingShape(p?.housing) : undefined;
  const x = point?.x, y = point?.y;
  const focus = useRef(onFocus);
  focus.current = onFocus;
  const preview = useRef(onPreview);
  preview.current = onPreview;

  // A native modal isolates the map and keeps tab navigation inside this sheet.
  useEffect(() => {
    const el = dialog.current!;
    if (el.showModal) el.showModal();
    else el.setAttribute('open', '');
    return () => {
      el.close?.();
      preview.current?.(undefined);
      // The map toolbar is remounted on close. The native dialog cannot
      // return focus to the original node after that node has been removed.
      requestAnimationFrame(() => {
        if (document.querySelector('dialog[open]')) return;
        const trigger = document.querySelector<HTMLElement>(`[data-plan-source="${target?.source ?? 'plans'}"]`)
          ?? document.querySelector<HTMLElement>('[data-plan-source="plans"]');
        trigger?.focus({preventScroll: true});
      });
    };
  }, []);
  useEffect(() => {
    preview.current?.(id ?? selected);
    if (settings || x == null || y == null) return;
    const center = () => focus.current(x + ((dormSite?.width ?? 1) - 1) / 2, y + ((dormSite?.height ?? 1) - 1) / 2);
    center();
    window.addEventListener('resize', center);
    return () => window.removeEventListener('resize', center);
  }, [settings, id, selected, dormSite, x, y]);
  useEffect(() => {
    inspect(-1);
    content.current?.scrollTo(0, 0);
  }, [settings, id]);

  const act = (action: Parameters<typeof planAction>[3]) => {
    if (!id || version === undefined) return;
    const result = planAction(state, id, version, action);
    onChange();
    const updated = state.autonomy?.projects.find(project => project.id === id);
    if (action === 'move' && updated?.version !== version) {
      inspect(-1);
      report('');
      return;
    }
    if (!updated || updated.status === 'cancelled' || isWorking(updated) && action !== 'move' ||
        updated.status === 'paused' && action === 'later') {
      onClose();
      return;
    }
    report(result);
  };
  const request = (goal: Goal) => {
    const result = requestPlan(state, goal);
    const project = state.autonomy?.projects.find(item => item.goal === goal && item.status !== 'cancelled');
    select(project?.id);
    report(project ? '' : result);
    onChange();
  };
  const gather = () => {
    const result = gatherWood(state, p && !p.paid && (isOffer(p) || p.status === 'paused') ? p.target : undefined);
    onChange();
    if (state.autonomy?.projects.some(item => item.goal === 'wood' && isWorking(item))) onClose();
    else report(result);
  };
  const canApprove = p?.status === 'proposed' && !p.blocked;
  const canManage = p && (isWorking(p) || isOffer(p) || p.status === 'paused');
  const worker = p && isWorking(p) && state.pawns.find(person => isProjectJob(person, p));
  const canGather = !p?.blocked && !projects.some(item => item.status === 'gathering') &&
    (!p || (p.goal !== 'wood' && !p.paid && p.trees.length > 0) || p.status === 'used' || p.status === 'operational');
  const showSettings = (next: boolean) => {
    setSettings(next);
    report('');
  };

  const allPlans = () => {
    setShowResult(false);
    select(undefined);
  };
  return (
    <dialog ref={dialog} aria-label="Colony plans" className="rp-overlay"
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`rp-sheet ${settings ? 'rp-policy' : ''}`}>
        <header className="rp-header">
          {historical ? <button type="button" onClick={allPlans}><ClipboardList size={17}/> All plans</button> : <>
            <button type="button" aria-pressed={!settings} onClick={() => showSettings(false)}>
              <ClipboardList size={16} /> Plans
            </button>
            <button type="button" aria-pressed={settings} onClick={() => showSettings(true)}>
              <SlidersHorizontal size={16} /> Policies
            </button>
          </>}
          <span className="grow" />
          <button type="button" onClick={onClose} aria-label="Close plans">
            <X size={20} />
          </button>
        </header>
        <div ref={content} className="rp-scroll">
          {!settings && !historical && handsFreeActive(state) && <section aria-label="Waiting for you">
            <div className="rp-row"><strong className="grow">Hands-free</strong>
              <button className="rp-secondary" onClick={() => {
                endHandsFree(state);
                onChange();
                onClose();
              }}>End session</button>
            </div>
            <ColonyTarget s={state}/>
            {state.autopilot?.enabled && <WorkshopReport s={state} save={onChange}/>}
            {fieldMandate(state) && <FieldForecast state={state}/>}
            {eventInbox(state).map(event => <p key={event.id} className="rp-note"><b>{event.title}</b> · {event.detail}</p>)}
          </section>}
          {historical && target ? <Result target={target} state={state} project={p && finished(p) ? p : undefined}/> :
          settings ? <PolicyControls state={state} onChange={onChange} /> : (
            <>
              {state.campLife?.arc?.hidden && <div className="rp-actions">
                <h3>The Last Meal</h3>
                <button className="rp-secondary" onClick={()=>{
                  const life=state.campLife;
                  if (life?.arc) { life.arc.hidden=false;life.serial++; }
                  onChange();
                  onClose();
                }}>{state.campLife.arc.stage==='decide'?'Review serving':state.campLife.arc.work==='scout'?'Review expedition':'Review promise'}</button>
              </div>}
              <CouncilAgenda state={state} save={onChange}/>
              {projects.length > 1 && (
                <div className="rp-switcher" role="group" aria-label="Projects">
                  {projects.map(project => (
                    <button type="button" key={project.id} aria-pressed={project.id === id}
                      onClick={() => { select(project.id); report(''); }}>
                      {projectLabel(project)}
                    </button>
                  ))}
                </div>
              )}
              {p ? <ProjectDetails state={state} project={p} onLocate={onLocate} onBuildFire={onBuildFire} onMove={() => act('move')}
                treeIndex={treeIndex} onInspect={inspect} /> :
                <div className="flex gap-3 items-center">
                  <Hammer size={24} className="shrink-0 text-[var(--rf-gold)]" />
                  <div>
                    <h3 className="text-sm font-bold">{state.civicIdea?.stage==='supported'?'Other projects':'No open projects'}</h3>
                    <p className="rp-note">Request a plan to review the site and cost before you build.</p>
                  </div>
                </div>}
              {canManage && p.paid && <p className="rp-note">
                Take Over keeps blueprints under your control. Cancel refunds unfinished parts only.
              </p>}
              {canManage && <div className="rp-actions">
                {canGather && <button type="button" className="rp-secondary" onClick={gather}>
                  <Axe size={16} /> Gather Wood
                </button>}
                {!isWorking(p) &&
                  <button type="button" className="rp-link" onClick={() => act('takeover')}>Take Over</button>}
                <button type="button" className="rp-subtle" onClick={() => act('cancel')}>Cancel Plan</button>
              </div>}
              <OperationsBrief state={state} onFollow={onFollow} onLocate={onLocate} />
              <details>
                <summary className="min-h-[44px] py-3 font-bold cursor-pointer">Request another plan</summary>
              {(['dorm', 'table', 'desk','campfire','farm','solar_panel','battery','heater','sandbag','stove'] as const).map(kind => !projects.some(item => item.goal === kind) &&
                <button type="button" key={kind} className="rp-request" onClick={() => request(kind)}>
                  <Plus size={16} /> Request {kind === 'dorm' ? 'Dorm' : kind==='desk'?'Desk':goals[kind]} Plan
                </button>)}
              </details>
              {Boolean(state.autonomy?.log.length) && (
                <details className="text-xs text-[var(--rf-muted)]">
                  <summary className="min-h-[44px] py-3 font-bold cursor-pointer">Recent decisions</summary>
                  {state.autonomy?.log.map((entry, i) => <p className="pb-2" key={i}>{entry}</p>)}
                </details>
              )}
            </>
          )}
        </div>
        {!settings && notice && <p role="status" className="rp-notice">{notice}</p>}
        <footer className="rp-actions">
          {settings || historical ? <button type="button" className="rp-primary" onClick={onClose}>
            <Check size={17} /> Done
          </button> : (
            <>
              {canApprove && <button type="button" className="rp-primary" onClick={() => act('approve')}>
                {approveText(p)}
              </button>}
              {p?.status === 'paused' && <button type="button" className="rp-primary" onClick={() => act('resume')}>
                Resume Plan
              </button>}
              {!canManage && canGather && (
                <button type="button" className="rp-secondary grow" onClick={gather}>
                  <Axe size={16} /> Gather Wood
                </button>
              )}
              {p && isWorking(p) && <button type="button" className="rp-secondary" onClick={() => act('takeover')}>
                Take Over
              </button>}
              {worker && <button type="button" className="rp-primary" onClick={() => onFollow(worker.id)}>
                Follow {worker.name}
              </button>}
              {p && isOffer(p) && <button type="button" className="rp-subtle" onClick={() => act('later')}>Later</button>}
              {!canApprove && p?.status !== 'paused' && !worker &&
                <button type="button" className="rp-primary" onClick={onClose}>Back to Camp</button>}
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
}
