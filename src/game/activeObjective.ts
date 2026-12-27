import { projectLabel } from './ai/planTypes';
import { getCurrentMilestone } from './engine';
import type { GameState } from './types';

// The shelf, guide and HUD use the same unit of progress. Weather and other
// emergencies belong in alerts and must not silently change the player's goal.
export function activeMilestone(state: GameState) {
  const milestone = getCurrentMilestone(state);
  const projects = state.autonomy?.projects;
  const plan = projects?.find(p => p.status === 'building') ?? projects?.find(p => p.status === 'gathering');
  if (!plan) return { ...milestone, label: milestone.label.replace(/^Step \d+: /, '') };
  const name = projectLabel(plan);
  const gathering = plan.status === 'gathering';
  return {
    step: plan.goal === 'desk' ? 3 : plan.goal==='dorm'||plan.goal==='wood'?1:
      plan.goal==='table'||plan.goal==='campfire'||plan.goal==='farm'?2:5,
    label: gathering ? (plan.goal === 'wood' ? 'Gather wood' : name + ' · Gather wood') : name,
    done: gathering ? Math.floor(state.resources.wood) : plan.completed,
    total: gathering ? plan.target : plan.total,
    tip: plan.blocked ?? (gathering ? 'The crew is collecting the approved timber.' :
      'Construction is underway. Open Plans to follow the crew or take over.'),
  };
}

export function getActiveObjective(state: GameState): string {
  const arc = state.campLife?.arc;
  if (arc && !arc.hidden && arc.stage !== 'released' && arc.stage !== 'complete') {
    const name = state.pawns.find(p => p.id === (arc.owner ?? arc.cook))?.name ?? 'The crew';
    if (arc.stage === 'cooking') return name + ' is cooking the last meal.';
    if (arc.stage === 'decide') return name + ' is waiting for you to choose who eats.';
    if (arc.stage === 'deliver') return name + ' is taking food to the crew.';
    if (arc.stage === 'recover') return 'The last meal was served. Check on ' + name + '.';
    if (arc.stage === 'promise') return name + ' wants to return a favor.';
    if (arc.work === 'scout') return 'Choose an expedition for ' + name + '.';
    if (arc.work === 'wall') return 'Repair the damaged wall.';
    if (arc.work === 'table') return 'Finish the kitchen table.';
    return 'Cover the kitchen shift.';
  }
  const {label, done, total} = activeMilestone(state);
  return total > 0 ? `${label} · ${done}/${total}` : label;
}
