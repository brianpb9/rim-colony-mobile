import type { Tile } from './types';

// Use a single threshold for art, orders, recommendations and payout.
export function readyToHarvest(tile: Tile): boolean {
  return (tile.natural === 'berry_bush' && tile.cropGrowth >= 0.9) ||
    (tile.natural === 'crop_rice' && tile.cropGrowth >= 1);
}
