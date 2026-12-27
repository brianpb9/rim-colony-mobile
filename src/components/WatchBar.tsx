import { housingShape } from '../game/ai/projectSites';
import { projectLabel } from '../game/ai/planTypes';
import React, { useRef } from 'react';
import { ArrowLeft, ChevronRight, Focus, Pause, Play } from 'lucide-react';
import type { GameState, Pawn } from '../game/types';
import type { Point, Project } from '../game/ai/planTypes';
import { focusProject } from '../game/ai/projects';
import { isAtCamp, getPawnJourney } from '../game/character/journey';
import { restJobLabel } from '../game/character/rest';
import { planTarget, type PlanTarget } from './planTarget';


// A project owner isn't necessarily the person doing this task. Only highlight
// actual workers with a matching job target, including player-designated trees.
export function isProjectJob(pawn: Pawn, plan: Project): boolean {
  if (pawn.dead || pawn.downed || !isAtCamp(pawn) || pawn.drafted) return false;
  const { type, targetX: x, targetY: y } = pawn.job;
  if (type === 'chop' && plan.status === 'gathering') {
    return plan.trees.some(t => t.x === x && t.y === y);
  }
  const site = plan.site;
  if (!site || x == null || y == null) return false;
  if (plan.goal==='table' && type==='eat') return site.x===x && site.y===y;
  if (plan.goal === 'desk' && type === 'research') return site.x === x && site.y === y;
  if (type !== 'build' || plan.status !== 'building') return false;
  if (plan.goal !== 'dorm') return site.x === x && site.y === y;
  return plan.goal === 'dorm' && housingShape(plan.housing).cells.some(c => site.x + c.dx === x && site.y + c.dy === y);
}

function recentSiteNews(state: GameState, plan: Project) {
  return state.alerts.find(a => a.severity === 'good' && a.projectId === plan.id &&
    state.gameTime - a.createdAt < 7);
}

// Don't cut away from construction or the first night to frame a new
// suggestion. The plans sheet can still open the next pending proposal.
export function watchProject(state: GameState) {
  const projects = state.autonomy?.projects;
  return projects?.find(p => p.status === 'building' || p.status === 'gathering')
    ?? projects?.find(p => p.goal === 'dorm' && (p.status === 'operational' ||
      (p.status === 'used' && recentSiteNews(state, p))))
    ?? focusProject(state);
}

export function watchActivity(pawn: Pawn) {
  if (pawn.path.length && pawn.job.type==='eat') return 'Walking to eat';
  if (pawn.path.length && pawn.job.type === 'chop') return 'Walking to the tree';
  if (pawn.path.length && pawn.job.type === 'build') return 'Walking to the site';
  return restJobLabel(pawn);
}

export function watchSubject(state: GameState, follow: string | null, plan?: Project): Pawn | Point | undefined {
  if (!follow) return undefined;
  if (follow !== 'project') {
    return state.pawns.find(p => p.id === follow && !p.dead && isAtCamp(p));
  }
  if (!plan) return undefined;
  // Stay with the cutter until the tree falls. Once walls go up, keep a
  // steady overview of the room instead of jumping between builders.
  if (plan.status === 'gathering') {
    const cutter = state.pawns.find(p => isProjectJob(p, plan));
    if (cutter) return cutter;
    const tree = plan.trees.find(t => state.tiles[t.y]?.[t.x]?.natural === 'tree');
    if (tree) return { x: tree.x + 0.5, y: tree.y + 0.5 };
  }
  if (plan.site) return {
    x: plan.site.x + (plan.goal === 'dorm' ? housingShape(plan.housing).width / 2 : 0.5),
    y: plan.site.y + (plan.goal === 'dorm' ? housingShape(plan.housing).height / 2 : 0.5),
  };
  return state.pawns.find(p => p.id === plan.ownerId && !p.dead && isAtCamp(p));
}

// Bind the message and its destination together, even while following a
// particular worker. The newly proposed desk must never take over dorm news.
function watchMessage(state: GameState, follow: string | null, plan?: Project) {
  const danger = state.alerts.find(a => a.severity === 'danger' && state.gameTime - a.createdAt < 7);
  if (danger) return { text: danger.title, urgent: true };
  if (state.pauseReason === 'background') return { text: 'Paused while away · Tap play to continue' };
  const favor = state.alerts.find(a=>a.actorId && !a.projectId && a.severity==='good' && state.gameTime-a.createdAt<7);
  if (favor) return {text:favor.detail};
  const project = plan && planTarget(state, plan, 'watch');
  if (plan && project?.result) {
    const news = recentSiteNews(state, plan);
    const text = plan.status === 'used' && news ? news.title : project.summary;
    return { text, target: project };
  }
  const news = state.alerts.find(a => a.projectId && a.severity === 'good' && state.gameTime - a.createdAt < 7);
  if (news?.projectId && !state.autonomy?.projects.some(p => p.id === news.projectId)) {
    const target: PlanTarget = {projectId: news.projectId, actorId: news.actorId, result: true,
      summary: news.title, source: 'watch'};
    return { text: news.title, target };
  }
  if (plan?.blocked) return { text: plan.blocked, target: project };
  if (plan && (plan.status === 'building' || plan.status === 'gathering')) {
    const workers = state.pawns.filter(p => isProjectJob(p, plan));
    const worker = workers.find(p => p.id === follow) ?? workers[0];
    const action = plan.status === 'building' ? `${projectLabel(plan, true)} · ${plan.completed}/${plan.total} built`
      : worker ? watchActivity(worker) : 'Waiting for timber';
    return { text: worker ? `${worker.name} · ${action}` : action, target: project };
  }
  if (follow && follow !== 'project') {
    const pawn = state.pawns.find(p => p.id === follow);
    if (!pawn || pawn.dead) return { text: pawn ? `${pawn.name} has fallen` : 'No longer in camp' };
    if (!isAtCamp(pawn)) return { text: getPawnJourney(state, pawn)?.summary ?? 'Away from camp' };
    return { text: `${pawn.name} · ${watchActivity(pawn)}` };
  }
  if (plan) {
    const proposer = state.pawns.find(p => p.id === plan.proposerId);
    return { text: plan.status === 'paused' ? `${projectLabel(plan, true)} · On hold`
      : `${proposer?.name ?? 'Crew'} suggests ${plan.goal === 'wood' ? 'gathering timber' : (plan.housing === 'bed' ? 'an ' : 'a ') + projectLabel(plan, true).toLowerCase()}`, target: project };
  }
  return { text: 'View colony plans' };
}

interface WatchBarProps {
  state: GameState;
  follow: string | null;
  onFollow: (id: string | null) => void;
  onExit: () => void;
  onSpeed: (speed: 0 | 1 | 2 | 3) => void;
  onPlans: (target?: PlanTarget) => void;
}

export const WatchBar: React.FC<WatchBarProps> = ({ state, follow, onFollow, onExit, onSpeed, onPlans }) => {
  const plan = watchProject(state);
  const hour = Math.floor(state.hour);
  const minute = Math.floor((state.hour - hour) * 60);
  const message = watchMessage(state, follow, plan);
  const pressed = useRef<typeof message | null>(null);
  const openMessage = () => {
    const event = pressed.current ?? message;
    pressed.current = null;
    if (event.urgent || message.urgent) onExit();
    else onPlans(event.target);
  };
  const paused = state.speed === 0;
  const crew = state.pawns.filter(p => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const unavailable = follow && follow !== 'project' && !crew.some(p => p.id === follow);

  return (
    <section aria-label="Watch mode"
      className="rp-watch pointer-events-none absolute inset-0 z-30 safe-pad safe-bottom flex flex-col justify-between items-center">
      <div className="rp-watch-nav pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1">
        <button type="button" onClick={onExit} aria-label="Exit Watch"
          className="flex items-center gap-1 rounded-xl px-2 min-h-[44px] min-w-[44px] font-bold hover:bg-white/10">
          <ArrowLeft size={16} className="text-[#E8AD55]" /> Exit
        </button>
        <div className="px-1 text-center leading-tight tabular-nums">
          <div className="text-xs text-[#BEC9CD]">Day {state.day}</div>
          <div className="font-bold">{String(hour % 24).padStart(2,'0')}:{String(minute).padStart(2,'0')}</div>
        </div>
        <button type="button" onClick={() => onSpeed(paused ? state.lastActiveSpeed ?? 1 : 0)}
          aria-label={paused ? 'Play simulation' : 'Pause simulation'}
          className={`w-11 h-11 rounded-xl flex items-center justify-center ${paused ? 'rim-btn-brass' : 'rim-btn-steel'}`}>
          {paused ? <Play size={16} fill="currentColor"/> : <Pause size={16} fill="currentColor"/>}
        </button>
        {([1, 2, 3] as const).map(speed => (
          <button type="button" key={speed} onClick={() => onSpeed(speed)}
            aria-pressed={state.speed === speed} aria-label={`Set speed ${speed}x`}
            className={`w-11 h-11 rounded-xl font-bold ${state.speed === speed ? 'bg-[#E8AD55]/15 text-[#F7C476]' : 'text-[#AEC0C1] hover:bg-white/10'}`}>
            {speed}×
          </button>
        ))}
      </div>
      <div className="rp-watch-feed pointer-events-auto rounded-2xl w-full max-w-lg flex items-center p-1">
        <label className="relative flex shrink-0 items-center">
          <Focus size={15} className="pointer-events-none absolute left-2 text-[#E8AD55]" />
          <span aria-hidden className="pointer-events-none absolute left-7 top-1 text-[11px] text-[#BEC9CD] uppercase tracking-wider">Follow</span>
          <select aria-label="Follow" className="min-h-[44px] w-[7.25rem] rounded-xl appearance-none bg-white/5 pl-7 pr-1 pt-3 text-sm font-bold truncate"
            value={follow ?? ''} onChange={event => onFollow(event.target.value || null)} style={{ colorScheme: 'dark' }}>
            <option value="">Free camera</option>
            <option value="project">Project</option>
            {unavailable && <option disabled value={follow!}>Away</option>}
            {crew.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="button" data-plan-source="watch" onClick={openMessage}
          onPointerDown={() => { pressed.current = message; }}
          onPointerCancel={() => { pressed.current = null; }}
          onKeyDown={() => { pressed.current = null; }}
          aria-label={`${message.urgent ? 'Exit Watch' : message.target?.result ? 'Project result' : 'Colony plans'} · ${message.text}`} title={message.text}
          className="flex items-center gap-1 text-left min-w-0 flex-1 min-h-[44px] pl-3 pr-1 hover:text-[#F7C476]">
          <span className="flex-1" data-urgent={message.urgent} role={message.urgent ? 'alert' : undefined}>{message.text}</span>
          <ChevronRight size={16} className="text-[#E8AD55] shrink-0" />
        </button>
      </div>
    </section>
  );
};
