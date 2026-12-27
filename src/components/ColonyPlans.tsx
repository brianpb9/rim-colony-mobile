import { useEffect, useRef, useState } from 'react';
import {
  Axe, BedDouble, Check, ChevronRight, ClipboardList, FlaskConical, Hammer,
  MapPin, Minus, Plus, SlidersHorizontal, Trees, X,
} from 'lucide-react';
import type { GameState } from '../game/types';
import { TREE_WOOD } from '../game/constants';
import type { Goal, Mode, Policy, Project } from '../game/ai/planTypes';
import {
  focusProject, gatherWood, planAction, policyFor, requestPlan, setPolicy,
} from '../game/ai/projects';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { ResourceIcon } from './ResourceIcon';
import './ColonyPlans.css';

interface PlanProps {
  state: GameState;
  onChange: () => void;
  onOpen: () => void;
  onClose: () => void;
  onFocus: (x: number, y: number) => void;
  onPreview?: (id?: string) => void;
}

const goals = { dorm: 'Crew dorm', desk: 'Research desk', wood: 'Wood supply' };
const icons = { dorm: BedDouble, desk: FlaskConical, wood: Trees };
const modes = { manual: 'Manual', ask: 'Ask Me', delegate: 'Delegate' };
const stages: Record<Project['status'], string> = {
  proposed: 'Proposed', blocked: 'Blocked', gathering: 'Gathering wood',
  building: 'Building', paused: 'Paused', operational: 'Ready', used: 'In use', cancelled: 'Cancelled',
};
const isOffer = (p: Project) => p.status === 'proposed' || p.status === 'blocked';
const isWorking = (p: Project) => p.status === 'building' || p.status === 'gathering';
const approveText = (p: Project) => p.goal === 'wood' ? 'Gather Wood' : 'Approve & Build';

export function shouldShowPlanCard(state: GameState) {
  const p = focusProject(state);
  return Boolean(p && (isOffer(p) || isWorking(p)));
}

function summary(p: Project) {
  if (p.status === 'blocked' || p.blocked) return p.blocked || 'Waiting for a safe plan.';
  if (p.status === 'building') return `Building · ${p.completed}/${p.total} complete`;
  if (p.status === 'gathering') return `Gathering wood · target ${p.target}`;
  if (p.status === 'operational') {
    return p.goal === 'dorm' ? `Ready · ${p.usedBy.length} of 3 residents have slept here` : 'Ready';
  }
  if (p.status === 'used' && p.goal === 'wood') return 'Stock target reached';
  if (p.status !== 'proposed') return stages[p.status];
  const materials = p.goal === 'desk' ? `${p.cost.wood} wood · ${p.cost.steel} steel`
    : p.goal === 'dorm' ? '3 beds' : 'Wood supply';
  const trees = p.trees.length;
  return [materials, trees && `${trees} tree${trees === 1 ? '' : 's'}`,
    p.goal === 'wood' ? `target ${p.target}` : `${p.woodLeft} wood left`].filter(Boolean).join(' · ');
}

export function projectLine(p: Project) {
  return `${goals[p.goal]} · ${summary(p)}`;
}

function Proposal({state, project: p}: {state: GameState; project: Project}) {
  const speaker = state.pawns.find(person => person.id === p.proposerId && !person.dead);
  const Icon = icons[p.goal];
  return (
    <div className="flex items-center gap-2.5">
      <span className="rp-medallion">
        {speaker ? <CharacterPortraitSVG pawn={speaker} size={48} animate={false} /> : <Icon size={22} />}
      </span>
      <div className="min-w-0">
        <h3 className="text-xs font-bold text-[var(--rf-gold)]">
          {speaker && <>{speaker.name} · </>}{goals[p.goal]}
        </h3>
        <p className="mt-0.5 text-[13px] leading-[1.3]">{p.reason}</p>
      </div>
    </div>
  );
}

export function PlanCard({ state, onOpen, onChange }: PlanProps) {
  const p = focusProject(state);
  const [notice, setNotice] = useState<{ id: string; version: number; text: string }>();
  const pressed = useRef<{ id: string; version: number } | null>(null);
  if (!p || !(isOffer(p) || isWorking(p))) return null;
  // A quote can change between touch-down and click, including across renders.
  const { id, version } = p;
  const act = (action: 'approve' | 'later') => {
    const touched = pressed.current;
    pressed.current = null;
    const text = touched && (touched.id !== id || touched.version !== version)
      ? 'The plan changed. Review it before deciding.'
      : planAction(state, id, version, action);
    setNotice({ id, version: p.version, text });
    onChange();
  };
  const Icon = icons[p.goal];
  if (isWorking(p)) {
    return (
      <button type="button" className="rp-card rim-panel rp-progress" onClick={onOpen}>
        <Icon size={20} className="shrink-0 text-[var(--rf-gold)]" />
        <span className="flex-1 text-left">
          <strong>{goals[p.goal]}</strong> · {summary(p)}
        </span>
        <ChevronRight size={17} className="shrink-0" />
      </button>
    );
  }
  const blocked = Boolean(p.blocked) || p.status === 'blocked';
  return (
    <section className="rp-card rim-panel-warm" aria-label="Colony proposal"
      onPointerDown={() => { pressed.current = {id, version}; }}
      onPointerCancel={() => { pressed.current = null; }}
      onKeyDown={() => { pressed.current = null; }}>
      <Proposal state={state} project={p} />
      <p role="status" className={`rp-summary rf-nums ${blocked ? 'rp-warn' : ''}`}>
        {summary(p)}
        {notice?.id === id && notice.version === version && notice.text && !blocked &&
          <span className="block rp-warn">{notice.text}</span>}
      </p>
      <div className="rp-actions">
        {!blocked && <button type="button" className="rim-btn-brass" onClick={() => act('approve')}>
          {approveText(p)}
        </button>}
        <button type="button" className={blocked ? 'rim-btn-brass grow' : 'rim-btn-steel'} onClick={onOpen}>Adjust Plan</button>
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
      <div role="group" aria-label="Default colony policy" className="rp-modes">
        {(Object.keys(modes) as Mode[]).map(mode =>
          <button type="button" key={mode} aria-pressed={mode === policy.mode}
            className={mode === policy.mode ? 'rim-btn-brass' : 'rim-btn-steel'}
            onClick={() => update({mode})}>{modes[mode]}</button>)}
      </div>
      <p className="rp-note">
        {policy.mode === 'manual' && 'You place orders. Residents still care for themselves.'}
        {policy.mode === 'ask' && 'Residents suggest plans and wait for your approval.'}
        {policy.mode === 'delegate' && 'Residents can gather and build within the limits below.'}
        {' '}Only the three tasks below follow this policy.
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
          <button type="button" className="rim-btn-steel" aria-label={`Decrease ${label}`}
            disabled={policy[field] <= min} onClick={() => update({[field]: Math.max(min, policy[field] - step)})}>
            <Minus size={16} />
          </button>
          <strong className="w-[4.75rem] text-center rf-nums">{policy[field]} {unit}</strong>
          <button type="button" className="rim-btn-steel" aria-label={`Increase ${label}`}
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

function ProjectDetails({state, project: p, onMove, treeIndex, onInspect}: {
  state: GameState; project: Project; onMove: () => void;
  treeIndex: number; onInspect: (index: number) => void;
}) {
  const crew = state.pawns.filter(person => (p.crew ?? [p.ownerId]).includes(person.id) && !person.dead);
  const names = (ids: string[]) => state.pawns.filter(person => ids.includes(person.id)).map(person => person.name).join(', ');
  const ready = p.status === 'operational' || p.status === 'used';
  const lead = state.pawns.find(person => person.id === p.proposerId);
  const site = p.site;
  const siteIndex = p.sites.findIndex(pt => pt.x === site?.x && pt.y === site?.y);
  const movable = !p.paid && (isOffer(p) || p.status === 'gathering') && p.sites.length > 1;
  const tree = p.trees[treeIndex];
  return (
    <>
      {isOffer(p) ? <Proposal state={state} project={p} /> :
        <h3 className="text-sm font-bold text-[var(--rf-gold)]">{goals[p.goal]}</h3>}
      <p className={`rp-summary rf-nums ${p.blocked ? 'rp-warn' : ''}`}>{summary(p)}</p>
      {site && !ready && (
        <div className="rp-row">
          <MapPin size={17} className="text-[var(--rf-info)]" />
          <span className="grow rf-nums">{tree ? `Tree ${treeIndex + 1} of ${p.trees.length} · +${TREE_WOOD} wood` :
            siteIndex >= 0 && movable ? `Site ${siteIndex + 1} of ${p.sites.length}` : `Site · (${site.x}, ${site.y})`}</span>
          {p.trees.length > 0 && <button type="button" className="rim-btn-steel"
            onClick={() => onInspect(treeIndex + 1 < p.trees.length ? treeIndex + 1 : -1)}>
            {!tree ? 'View Tree' : treeIndex + 1 < p.trees.length ? 'Next Tree' : 'View Site'}
          </button>}
          {movable && <button type="button" className="rim-btn-steel" onClick={onMove}>
            Next Site <ChevronRight size={15} />
          </button>}
        </div>
      )}
      {p.goal !== 'wood' && (
        <div className="rp-row">
          <span className="grow">{p.paid ? 'Paid' : 'Build cost'}</span>
          <ResourceIcon type="wood" /><strong>{p.cost.wood} wood</strong>
          {p.cost.steel > 0 && <><ResourceIcon type="steel" /><strong>{p.cost.steel} steel</strong></>}
        </div>
      )}
      {!ready && <div className="rp-row">
        <span className="grow">In stock</span>
        <strong>{Math.floor(state.resources.wood)} wood</strong>
        {p.cost.steel > 0 && <strong>{Math.floor(state.resources.steel)} steel</strong>}
        {!p.paid && <span>· Keep {policyFor(state).reserve} wood</span>}
      </div>}
      {crew.length > 0 && !ready && (
        <p className="rp-note">
          <strong>Work crew</strong> · {crew.map(c => `${c.name} (${c.awayOnExpeditionId ? 'away' : c.job.label})`).join(', ')}
          {isOffer(p) && crew.some(person => person.job.type !== 'idle') && ' · Routine work may wait.'}
        </p>
      )}
      {p.beneficiaryIds.length > 0 && p.goal === 'dorm' && !ready &&
        <p className="rp-note"><strong>For</strong> · {names(p.beneficiaryIds)}</p>}
      {p.usedBy.length > 0 && <p className="rp-note"><strong>Used by</strong> · {names(p.usedBy)}</p>}
      {Boolean(p.trust) && lead && <p className="rp-note"><strong>{lead.name}</strong> · Trust +{p.trust}</p>}
      {p.goal === 'desk' && ready && !state.research.activeTech &&
        <p className="rp-note">Choose a topic in Research so a researcher can start work.</p>}
      {p.decision && <p className="rp-note">
        {p.decision === 'delegate' ? 'Authorized by colony policy.' : 'Approved by you.'}
      </p>}
    </>
  );
}

export function PlanSheet({state, onChange, onClose, onFocus, onPreview}: PlanProps) {
  const [settings, setSettings] = useState(false);
  const [selected, select] = useState<string>();
  const [notice, report] = useState('');
  const [treeIndex, inspect] = useState(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const projects = state.autonomy?.projects.filter(p => p.status !== 'cancelled') ?? [];
  const p = projects.find(project => project.id === selected) ?? focusProject(state) ?? projects[0];
  const {id, version, goal, site} = p ?? {};
  const point = p?.trees[treeIndex] ?? site ?? p?.trees[0];
  const dormSite = point === site && goal === 'dorm';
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
    };
  }, []);
  useEffect(() => {
    preview.current?.(id);
    if (settings || x == null || y == null) return;
    const center = () => focus.current(x + (dormSite ? 2 : 0), y + (dormSite ? 1.5 : 0));
    center();
    window.addEventListener('resize', center);
    return () => window.removeEventListener('resize', center);
  }, [settings, id, dormSite, x, y]);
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
  const canGather = !projects.some(item => item.status === 'gathering') &&
    (!p || (p.goal !== 'wood' && !p.paid && p.trees.length > 0) || p.status === 'used' || p.status === 'operational');
  const showSettings = (next: boolean) => {
    setSettings(next);
    report('');
  };

  return (
    <dialog ref={dialog} aria-label="Colony plans" className="rp-overlay"
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`rp-sheet rim-panel-warm ${settings ? 'rp-policy' : ''}`}>
        <header className="rp-header">
          <button type="button" aria-pressed={!settings} onClick={() => showSettings(false)}>
            <ClipboardList size={16} /> Plans
          </button>
          <button type="button" aria-pressed={settings} onClick={() => showSettings(true)}>
            <SlidersHorizontal size={16} /> Policies
          </button>
          <span className="grow" />
          {!settings && canManage && (
            <button type="button" className="rim-btn-steel" onClick={() => act('takeover')}>Take Over</button>
          )}
          <button type="button" onClick={onClose} aria-label="Close plans">
            <X size={20} />
          </button>
        </header>
        <div ref={content} className="rp-scroll">
          {settings ? <PolicyControls state={state} onChange={onChange} /> : (
            <>
              {projects.length > 1 && (
                <div className="rp-switcher" role="group" aria-label="Projects">
                  {projects.map(project => (
                    <button type="button" key={project.id} aria-pressed={project.id === id}
                      onClick={() => { select(project.id); report(''); }}>
                      {goals[project.goal]}
                    </button>
                  ))}
                </div>
              )}
              {p ? <ProjectDetails state={state} project={p} onMove={() => act('move')}
                treeIndex={treeIndex} onInspect={inspect} /> :
                <div className="flex gap-3 items-center">
                  <Hammer size={24} className="shrink-0 text-[var(--rf-gold)]" />
                  <div>
                    <h3 className="text-sm font-bold">No open projects</h3>
                    <p className="rp-note">Request a plan to review the site and cost before you build.</p>
                  </div>
                </div>}
              {canManage && p.paid && <p className="rp-note">
                Take Over keeps blueprints under your control. Cancel refunds unfinished parts only.
              </p>}
              {canManage && <button type="button" className="pr-2 mr-2 text-[var(--rf-muted)]"
                onClick={() => act('cancel')}>Cancel Plan</button>}
              {(['dorm', 'desk'] as const).map(kind => !projects.some(item => item.goal === kind) &&
                <button type="button" key={kind} className="rp-request" onClick={() => request(kind)}>
                  <Plus size={16} /> Request {kind === 'dorm' ? 'Dorm' : 'Desk'} Plan
                </button>)}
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
          {settings ? <button type="button" className="rim-btn-brass" onClick={onClose}>
            <Check size={17} /> Done
          </button> : (
            <>
              {canApprove && <button type="button" className="rim-btn-brass" onClick={() => act('approve')}>
                {approveText(p)}
              </button>}
              {p?.status === 'paused' && <button type="button" className="rim-btn-brass" onClick={() => act('resume')}>
                Resume Plan
              </button>}
              {canGather && (
                <button type="button" className="rim-btn-steel grow" onClick={gather}>
                  <Axe size={16} /> Gather Wood
                </button>
              )}
              {p && isOffer(p) && !canApprove &&
                <button type="button" className="rim-btn-brass" onClick={() => showSettings(true)}>Work Limits</button>}
              {p && isOffer(p) && <button type="button" className="rp-subtle" onClick={() => act('later')}>Later</button>}
              {!canApprove && p?.status !== 'paused' && !(p && isOffer(p)) &&
                <button type="button" className="rim-btn-brass" onClick={onClose}>Back to Camp</button>}
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
}
