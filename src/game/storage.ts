import { GameState } from './types';

const SAVE_KEY = 'rimfront_colony_save_v2';

export function saveGameState(state: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGameState(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (
      parsed &&
      parsed.version === 2 &&
      Array.isArray(parsed.tiles) &&
      Array.isArray(parsed.pawns) &&
      parsed.research
    ) {
      if (parsed.research.progress.electricity === undefined) {
        parsed.research.progress.electricity = 0;
      }
      if (parsed.research.unlocked.electricity === undefined) {
        parsed.research.unlocked.electricity = false;
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSaveGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
