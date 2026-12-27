import type { GameState, Tile } from '../types';

export function projectOnHold(state: GameState, tile: Tile) {
  const id = tile.blueprint?.projectId;
  if (!id) return false;
  const project = state.autonomy?.projects.find((p) => p.id === id);
  return Boolean(project && (project.blocked || project.status === 'paused'));
}
