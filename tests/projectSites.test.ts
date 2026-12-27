import {
  accessibleDesk,
  accessibleDorm,
  findSites,
  safeTrees,
  validSite,
  withinArea,
} from '../src/game/ai/projectSites';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS } from '../src/game/constants';
import { createInitialGameState } from '../src/game/mapGen';
import type { Tile } from '../src/game/types';

export function runProjectSiteTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }

  const s = createInitialGameState('Planning');
  const cx = Math.floor(s.width / 2),
    cy = Math.floor(s.height / 2);
  const at = (dx: number, dy: number) => s.tiles[cy + dy][cx + dx];
  const starter = findSites(s, 'dorm', 16);
  check(starter.length >= 2, 'Starter map must have a safe alternate site');
  check(
    starter.every((p) => validSite(s, 'dorm', p, 16)),
    'Every proposed starter site must pass approval checks'
  );
  check(findSites(s, 'dorm', 6).length > 0, 'A compact work radius still permits a north dorm');
  check(withinArea(s, at(6, 0), 6) && !withinArea(s, at(6, 1), 6), 'Mandate boundary must be circular');
  check(
    !validSite(s, 'desk', at(-2, 1), 12) && !validSite(s, 'desk', at(2, 0), 12),
    'Stockpiles and farm plots must be preserved'
  );

  s.groundItems = [];
  for (const row of s.tiles)
    for (const t of row) {
      t.zone = 'none';
      t.terrain = 'grass';
      t.natural = 'none';
      if (t.structure?.type !== 'campfire') t.structure = null;
    }
  markGridDirty(s);
  const near = at(-3, 0),
    direct = at(0, 5),
    far = at(7, 0);
  for (const t of [near, direct, far]) t.natural = 'tree';
  for (let i = -3; i <= 3; i++) at(-2, i).natural = 'rock';
  const trees = safeTrees(s, 6);
  check(
    trees.length === 2 && trees[0].y === direct.y,
    'Prefer a shorter working route over straight-line distance'
  );
  near.designation = 'chop';
  check(safeTrees(s, 6)[0].x === near.x, 'Count a safe manual order before issuing another one');
  near.zone = 'grow';
  check(safeTrees(s, 6).length === 1, 'A marked tree inside a protected zone is not available');
  direct.fire = 0.2;
  check(safeTrees(s, 6).length === 0, 'An unsafe route must not trigger cutting outside the authorized radius');
  check(direct.designation === 'none' && near.designation === 'chop', 'Survey must not issue or revoke orders');
  direct.fire = 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      if (dx || dy) at(dx, 5 + dy).natural = 'rock';
    }
  check(safeTrees(s, 6).length === 0, 'Inaccessible timber must not count');

  const site = at(1, -5);
  check(validSite(s, 'dorm', site, 12), 'Expected clear north plot');
  const inside = at(4, -3);
  inside.terrain = 'stone_floor';
  check(!validSite(s, 'dorm', site, 12), 'Preserve a paved path even in an empty interior cell');
  inside.terrain = 'grass';
  inside.blueprint = { structure: 'torch', progress: 0, workRequired: 1 };
  check(!validSite(s, 'dorm', site, 12), 'Do not overbuild a new manual blueprint');
  inside.blueprint = null;
  const entry = at(3, -1);
  entry.natural = 'rock';
  check(!validSite(s, 'dorm', site, 12), 'Reject a door facing solid rock');
  entry.natural = 'none';
  for (const c of ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!.cells) {
    const t = s.tiles[site.y + c.dy][site.x + c.dx];
    t.structure = { type: c.structure as NonNullable<Tile['structure']>['type'], hp: 1, maxHp: 1 };
  }
  markGridDirty(s);
  check(accessibleDorm(s, site), 'All three beds can be reached through the door');
  check(!validSite(s, 'desk', entry, 12), 'A desk must not seal the only route to occupied beds');
  entry.natural = 'rock';
  check(!accessibleDorm(s, site), 'A newly obstructed entrance prevents dorm use');

  const bench = at(3, 2);
  bench.structure = { type: 'research_bench', hp: 1, maxHp: 1 };
  markGridDirty(s);
  check(accessibleDesk(s, bench), 'A researcher must be able to stand beside the desk');
  for (const t of [at(2, 2), at(4, 2), at(3, 1), at(3, 3)]) t.natural = 'rock';
  check(!accessibleDesk(s, bench), 'A sealed workplace is not operational');

  return {
    assertions,
    detail: 'Safe project sites, route distance, mandates, manual zones and completed access.',
  };
}
