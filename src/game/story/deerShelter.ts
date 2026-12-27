import { readyToHarvest } from '../harvest';
import { isAtCamp } from '../character/journey';
import { getColonyIndex, isTileIndoors } from '../colonyIndex';
import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import { addPawnMemory, setSpeechBubble } from '../social/social';
import type { GameAlert, GameState, Pawn, Tile } from '../types';

type Notify = (s: GameState, title: string, text: string, severity: GameAlert['severity'], x: number, y: number) => void;
type Visit = NonNullable<GameState['deerShelter']>;
const available = (p: Pawn) => !p.dead && !p.downed && isAtCamp(p);
const distance = (p: Pawn, t: Tile) => Math.hypot(t.x + 0.5 - p.x, t.y + 0.5 - p.y);
const clear = (t?: Tile): t is Tile => !!t && !t.fire && !t.structure && !t.blueprint &&
  t.terrain !== 'water' && isTileWalkable(t, 'wildlife');
const ripe = (t?: Tile): boolean => clear(t) && t.natural === 'berry_bush' &&
  readyToHarvest(t) && t.designation === 'none';

function route(s: GameState, p: Pawn, t: Tile) {
  const path = findPath(s, p.x, p.y, t.x, t.y, { faction: 'wildlife', maxIterations: 360 });
  return path.length <= 25 && path.every(n => !s.tiles[Math.floor(n.y)][Math.floor(n.x)].fire) ? path : [];
}

// The encounter is rare because it requires an actual bond, rain, a quiet
// outdoor hearth, and an unmarked deer already wandering close to its light.
function approach(s: GameState) {
  const fires = getColonyIndex(s).structureTiles.campfire;
  if (!fires?.length) return;
  const pet = s.pawns.find(p => p.faction === 'pet' && available(p) && p.job.type === 'idle');
  if (!pet) return;
  const owner = s.pawns.find(p => p.faction === 'colony' && available(p) &&
    (p.bondedPetId === pet.id || pet.bondedPetId === p.id));
  const fire = fires.find(t => distance(pet, t) <= 7 && !isTileIndoors(s, t.x, t.y));
  if (!owner || !fire) return;
  const deer = s.pawns.find(p => p.faction === 'wildlife' && available(p) && !p.markedForHunt &&
    p.hp === p.maxHp && p.job.type === 'idle' && !p.path.length && distance(p, fire) >= 7 && distance(p, fire) <= 17);
  if (!deer) return;
  const ring: Tile[] = [];
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    const radius = Math.hypot(dx, dy);
    if (radius < 4.5 || radius > 5.5) continue;
    const t = s.tiles[fire.y + dy]?.[fire.x + dx];
    if (clear(t) && t.natural === 'none' && !isTileIndoors(s, t.x, t.y)) ring.push(t);
  }
  ring.sort((a, b) => distance(deer, a) - distance(deer, b));
  for (const t of ring.slice(0, 3)) {
    const path = route(s, deer, t);
    if (!path.length) continue;
    s.deerShelter = {
      stage: 'approach', deerId: deer.id, petId: pet.id, ownerId: owner.id,
      fireX: fire.x, fireY: fire.y, targetX: t.x, targetY: t.y, deadline: s.weather.endsAt + 20,
    };
    deer.path = path;
    deer.job = { type: 'idle', label: 'Approaching the fire' };
    return;
  }
}

function finish(v: Visit, deer: Pawn | undefined, stage: 'found' | 'fled' | 'lost') {
  v.stage = stage;
  if (!deer || deer.job.type !== 'idle') return;
  deer.path = [];
  deer.job = { type: 'idle', label: 'Grazing' };
}

function flee(s: GameState, v: Visit, deer: Pawn) {
  finish(v, deer, 'fled');
  const away = Math.atan2(deer.y - v.fireY - 0.5, deer.x - v.fireX - 0.5);
  for (const turn of [0, 0.7, -0.7]) {
    const t = s.tiles[Math.floor(deer.y + 6 * Math.sin(away + turn))]?.[Math.floor(deer.x + 6 * Math.cos(away + turn))];
    if (!clear(t)) continue;
    deer.path = route(s, deer, t);
    if (deer.path.length) break;
  }
  setSpeechBubble(deer, '!', s.gameTime, 2);
}

function startTrail(s: GameState, v: Visit, deer: Pawn, owner: Pawn) {
  const bushes = getColonyIndex(s).berryTiles.filter(t => ripe(t) && distance(deer, t) <= 17 &&
    Math.hypot(t.x - v.fireX, t.y - v.fireY) >= 9 && canColonyReach(s, owner.x, owner.y, t.x, t.y));
  bushes.sort((a, b) => distance(deer, a) - distance(deer, b));
  for (const t of bushes.slice(0, 4)) {
    const path = route(s, deer, t);
    if (!path.length) continue;
    v.stage = 'trail';
    v.targetX = t.x;
    v.targetY = t.y;
    v.deadline = s.gameTime + 25;
    deer.path = path;
    deer.job = { type: 'idle', label: 'Leaving a trail' };
    return;
  }
  finish(v, deer, 'lost');
}

// The engine owns movement, weather, player orders and combat. Only the
// resting deer pauses its usual wandering. No colonist or dog is redirected.
export function stepDeerShelter(s: GameState, dt: number, danger: boolean, notify: Notify) {
  const v = s.deerShelter;
  if (!v) {
    if (!danger && s.day > 1 && s.weather.type === 'rain' && s.weather.endsAt - s.gameTime > 15 &&
        Math.floor(s.gameTime / 2) !== Math.floor((s.gameTime - dt) / 2)) approach(s);
    return;
  }
  if (v.stage === 'found' || v.stage === 'lost' || v.stage === 'fled') return;
  const deer = s.pawns.find(p => p.id === v.deerId && p.faction === 'wildlife');
  if (!deer || !available(deer) || deer.job.type !== 'idle') return finish(v, deer, 'lost');
  if (danger || deer.markedForHunt || deer.hp < deer.maxHp) return flee(s, v, deer);
  const pet = s.pawns.find(p => p.id === v.petId && available(p));
  const owner = s.pawns.find(p => p.id === v.ownerId && available(p));
  const target = s.tiles[v.targetY]?.[v.targetX];
  const hearth = s.tiles[v.fireY]?.[v.fireX];
  if (!pet || !owner || s.gameTime > v.deadline || !clear(target) ||
      (v.stage !== 'trail' && hearth?.structure?.type !== 'campfire') ||
      (v.stage === 'trail' && (!ripe(target) || !canColonyReach(s, owner.x, owner.y, target.x, target.y)))) {
    return finish(v, deer, 'lost');
  }
  if (v.stage === 'waiting') {
    if (s.weather.type === 'clear') {
      startTrail(s, v, deer, owner);
    } else if (s.weather.type !== 'rain') {
      finish(v, deer, 'lost');
    }
    return;
  }
  if (v.stage === 'approach' && s.weather.type !== 'rain') return finish(v, deer, 'lost');
  if (Math.floor(deer.x) !== target.x || Math.floor(deer.y) !== target.y) {
    // Compact saves deliberately omit paths. Rebuild instead of mistaking
    // an empty route for arrival, and avoid walking through newly built walls.
    const next = deer.path[0];
    const tile = next && s.tiles[Math.floor(next.y)]?.[Math.floor(next.x)];
    if (!tile || !isTileWalkable(tile, 'wildlife') || tile.fire) {
      deer.path = route(s, deer, target);
      if (!deer.path.length) finish(v, deer, 'lost');
    }
    return;
  }
  if (v.stage === 'approach') {
    v.stage = 'waiting';
    deer.path = [];
    deer.job = { type: 'idle', label: 'Sheltering from rain' };
    setSpeechBubble(pet, '🐾', s.gameTime, 5);
    notify(s, pet.name + ' went quiet',
      'A drenched deer stands just inside the firelight. Leave it in peace and watch where it goes after the rain.',
      'info', deer.x, deer.y);
    return;
  }
  finish(v, deer, 'found');
  const title = 'Tracks to ripe berries';
  const text = pet.name + ' was right to stay quiet. The deer led us to a ripe berry bush. Mark it for harvest when you need food.';
  notify(s, title, text, 'good', target.x + 0.5, target.y + 0.5);
  const event = s.eventHistory?.[0];
  addPawnMemory(s, owner, {
    kind: 'wildlife_trail', otherId: pet.id, otherName: pet.name, moodDelta: 1, place: 'Berry bush',
    eventId: event?.title === title ? event.id : undefined,
    summary: pet.name + ' let a deer share our firelight. Its tracks led us to berries after the rain.',
  });
}
