import { milestoneOnHold } from './milestones';
import { industryOnHold } from '../autoIndustry';
import type { GameState, Tile } from '../types';
import { laneOnHold, neighborhoodOnHold } from './neighborhood';

export function projectOnHold(state: GameState, tile: Tile) {
  const id = tile.blueprint?.projectId;
  if (!id) return false;
  if (id.startsWith('milestone-')) return milestoneOnHold(state,tile);
  if (id === 'workroom-sewing') return industryOnHold(state,tile);
  if (id === 'lantern-annex') return neighborhoodOnHold(state);
  if (id === 'lantern-lane') return laneOnHold(state);
  const project = state.autonomy?.projects.find((p) => p.id === id);
  return Boolean(project && (project.blocked || project.status === 'paused'));
}
