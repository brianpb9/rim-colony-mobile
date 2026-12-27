import { projectLabel } from '../game/ai/planTypes';
import type { GameState } from '../game/types';
import type { Project } from '../game/ai/planTypes';

// A caption can outlive the plan it describes. Persist its identity at render
// time so a tap can't accidentally open a different project or spend resources.
export interface PlanTarget {
  projectId: string;
  actorId?: string;
  summary: string;
  result?: boolean;
  source?: 'watch' | 'result' | 'details' | 'progress';
}

export const projectNames = { dorm: 'Dorm', desk: 'Research desk', wood: 'Timber' };
export const finished = (p: Project) => p.status === 'operational' || p.status === 'used';

export function resultLabel(state: GameState, p: Project) {
  const name = state.pawns.find(c => c.id === p.proposerId)?.name;
  const trust = name && p.trust ? ` · ${name}’s trust +${p.trust}` : '';
  if (p.goal === 'wood') return 'Timber target reached';
  return `${projectLabel(p, true)} ready${trust}`;
}

export function planTarget(state: GameState, p: Project, source: PlanTarget['source']): PlanTarget {
  const result = finished(p);
  return {
    projectId: p.id, actorId: p.proposerId, result, source,
    summary: result ? resultLabel(state, p) : p.reason,
  };
}
