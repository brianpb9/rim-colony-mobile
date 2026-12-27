import { getCurrentMilestone } from './engine';
import type { GameState } from './types';

// The shelf, guide and HUD use the same unit of progress. Weather and other
// emergencies belong in alerts and must not silently change the player's goal.
export function activeMilestone(state: GameState) {
  const milestone = getCurrentMilestone(state);
  const projects = state.autonomy?.projects;
  const plan = projects?.find(p => p.status === 'building') ?? projects?.find(p => p.status === 'gathering');
  if (!plan) return { ...milestone, label: milestone.label.replace(/^Step \d+: /, '') };
  const name = plan.goal === 'dorm' ? 'Crew dorm' : plan.goal === 'desk' ? 'Research desk' : 'Timber';
  const gathering = plan.status === 'gathering';
  return {
    step: plan.goal === 'desk' ? 3 : 1,
    label: gathering ? (plan.goal === 'wood' ? 'Gather wood' : name + ' · Gather wood') : name,
    done: gathering ? Math.floor(state.resources.wood) : plan.completed,
    total: gathering ? plan.target : plan.total,
    tip: plan.blocked ?? (gathering ? 'The crew is collecting the approved timber.' :
      'Construction is underway. Open Plans to follow the crew or take over.'),
  };
}

export function getActiveObjective(state: GameState): string {
  const {label, done, total} = activeMilestone(state);
  return total > 0 ? `${label} · ${done}/${total}` : label;
}
