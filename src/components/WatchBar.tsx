import React from 'react';
import { ArrowLeft, ChevronRight, Focus, Pause, Play } from 'lucide-react';
import type { GameState, Pawn } from '../game/types';
import type { Point, Project } from '../game/ai/planTypes';
import { focusProject } from '../game/ai/projects';
import { isAtCamp, getPawnJourney } from '../game/character/journey';
import { restJobLabel } from '../game/character/rest';
import { ROOM_PREFABS } from '../game/constants';

export const dorm = ROOM_PREFABS.find(room => room.id === 'dorm_3bed')!;
export const projectNames = { dorm: 'Dorm', desk: 'Research desk', wood: 'Timber' };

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
  if (plan.goal === 'desk' && type === 'research') return site.x === x && site.y === y;
  if (type !== 'build' || plan.status !== 'building') return false;
  if (plan.goal === 'desk') return site.x === x && site.y === y;
  return plan.goal === 'dorm' && dorm.cells.some(c => site.x + c.dx === x && site.y + c.dy === y);
}

function recentSiteNews(state: GameState, plan: Project) {
  const site = plan.site;
  return site && state.alerts.find(a => a.severity === 'good' &&
    a.focusX === site.x && a.focusY === site.y && state.gameTime - a.createdAt < 7);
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
    x: plan.site.x + (plan.goal === 'dorm' ? dorm.width / 2 : 0.5),
    y: plan.site.y + (plan.goal === 'dorm' ? dorm.height / 2 : 0.5),
  };
  return state.pawns.find(p => p.id === plan.ownerId && !p.dead && isAtCamp(p));
}

function watchCaption(state: GameState, follow: string | null, plan?: Project) {
  if (state.pauseReason === 'background') return 'Paused while away · Tap play to continue';
  if (follow && follow !== 'project') {
    const pawn = state.pawns.find(p => p.id === follow);
    if (!pawn || pawn.dead) return pawn ? `${pawn.name} has fallen` : 'No longer in camp';
    if (!isAtCamp(pawn)) return getPawnJourney(state, pawn)?.summary ?? 'Away from camp';
    return `${pawn.name} · ${watchActivity(pawn)}${plan && isProjectJob(pawn, plan) ? ' · ' + projectNames[plan.goal] : ''}`;
  }
  const recent = state.alerts.find(a => state.gameTime - a.createdAt < 7 && a.severity === 'danger')
    ?? (plan?.status === 'used' && recentSiteNews(state, plan));
  if (recent) return recent.title;
  if (plan) {
    if (plan.blocked) return plan.blocked;
    const name = projectNames[plan.goal];
    const worker = state.pawns.find(p => isProjectJob(p, plan));
    const proposer = state.pawns.find(p => p.id === plan.proposerId);
    switch (plan.status) {
      case 'proposed': return `${proposer?.name ?? 'Crew'} suggests ${plan.goal === 'wood' ? 'gathering timber' : 'a ' + name.toLowerCase()}`;
      case 'gathering': return worker ? `${worker.name} · ${watchActivity(worker)} · ${name}` : `${name} · Waiting for timber`;
      case 'building': return `${worker ? worker.name + ' · ' : ''}${name} · ${plan.completed}/${plan.total} built`;
      case 'operational':
        if (proposer && plan.trust && !plan.usedBy.length) return `${name} ready · ${proposer.name}’s trust +${plan.trust}`;
        return plan.goal === 'dorm' ? `Dorm ready · ${plan.usedBy.length}/3 settled in` : `${name} ready`;
      case 'used':
        if (plan.goal === 'wood') return 'Timber target reached';
        return plan.goal === 'dorm' ? 'Three residents slept here' : 'Research desk used';
      case 'paused': return `${name} · On hold`;
    }
  }
  return state.alerts[0]?.title ?? 'View colony plans';
}

interface WatchBarProps {
  state: GameState;
  follow: string | null;
  onFollow: (id: string | null) => void;
  onExit: () => void;
  onSpeed: (speed: 0 | 1 | 2 | 3) => void;
  onPlans: () => void;
}

export const WatchBar: React.FC<WatchBarProps> = ({ state, follow, onFollow, onExit, onSpeed, onPlans }) => {
  const plan = watchProject(state);
  const hour = Math.floor(state.hour);
  const minute = Math.floor((state.hour - hour) * 60);
  const caption = watchCaption(state, follow, plan);
  const paused = state.speed === 0;
  const crew = state.pawns.filter(p => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const unavailable = follow && follow !== 'project' && !crew.some(p => p.id === follow);

  return (
    <section aria-label="Watch mode"
      className="pointer-events-none absolute inset-0 z-30 safe-pad safe-bottom flex flex-col justify-between items-center text-[#F1EDE2] text-xs">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1 rim-panel">
        <button type="button" onClick={onExit} aria-label="Exit Watch"
          className="flex items-center gap-1 rounded-xl px-2 min-h-[44px] min-w-[44px] font-bold hover:bg-white/10">
          <ArrowLeft size={16} className="text-[#E8AD55]" /> Exit
        </button>
        <div className="px-2 text-center leading-tight tabular-nums">
          <div className="text-[10px] text-[#AEC0C1] uppercase tracking-widest">Day {state.day}</div>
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
      <div className="pointer-events-auto rim-panel-warm rounded-2xl w-full max-w-lg flex items-center p-1">
        <label className="relative flex shrink-0 items-center">
          <Focus size={15} className="pointer-events-none absolute left-2 text-[#E8AD55]" />
          <span aria-hidden className="pointer-events-none absolute left-7 top-1 text-[9px] text-[#AEC0C1] uppercase tracking-wider">Follow</span>
          <select aria-label="Follow" className="h-11 w-[7.25rem] rounded-xl appearance-none bg-white/5 pl-7 pr-1 pt-3 text-xs font-bold truncate"
            value={follow ?? ''} onChange={event => onFollow(event.target.value || null)} style={{ colorScheme: 'dark' }}>
            <option value="">Free camera</option>
            <option value="project">Project</option>
            {unavailable && <option disabled value={follow!}>Away</option>}
            {crew.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={onPlans} aria-label={`Colony plans · ${caption}`} title={caption}
          className="flex items-center gap-1 text-left min-w-0 flex-1 min-h-[44px] pl-3 pr-1 hover:text-[#F7C476]">
          <span className="truncate flex-1">{caption}</span>
          <ChevronRight size={16} className="text-[#E8AD55] shrink-0" />
        </button>
      </div>
    </section>
  );
};
