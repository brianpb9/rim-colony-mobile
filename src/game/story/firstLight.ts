import { settleKitchen } from '../recipes';
import { introduce } from '../ai/arrivals';
import { simulationRandom, simulationId } from '../simulation';
import { availableForAssignment } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY, HAIR_COLORS, SHIRT_COLORS, SKIN_TONES, TRAIT_POOL } from '../constants';
import {
  canColonyReach,
  CardinalEdge,
  findNearestWalkable,
  findPath,
  findReachableEdgeSpawn,
  isTileWalkable,
} from '../pathfinding';
import { remember } from './campLife';
import { addPawnMemory, adjustRelation, getRelation, setSpeechBubble } from '../social/social';
import { sound } from '../sound';
import {
  BodyPartSlot,
  BodyPartState,
  FirstLightCampSpot,
  FirstLightChoice,
  FirstLightState,
  GameAlert,
  GameState,
  Pawn,
  PawnLifeStats,
  RoleType,
  SkillKey,
} from '../types';

export const FIRST_LIGHT_BANNER_COLORS: Array<{ id: string; name: string; hex: string }> = [
  { id: 'ochre', name: 'Signal Ochre', hex: '#E8AD55' },
  { id: 'teal', name: 'Frontier Teal', hex: '#65B5CE' },
  { id: 'crimson', name: 'Ember Cloth', hex: '#E56358' },
  { id: 'sage', name: 'Pine Sage', hex: '#71BD88' },
];

const WARM_REX_TRAITS = new Set(['Kind', 'Optimist', 'Social', 'Empathetic', 'Fast Walker']);
const WAYFARER_NAMES = ['Sora', 'Maren', 'Kael', 'Nadia'];
const MISSING_FRIEND_NAMES = ['Talin', 'Juno'];
const WAYFARER_TRAITS = ['Kind', 'Fast Walker', 'Careful Shooter', 'Tough'];

const ROLE_CHORE_LABELS: Record<RoleType, string> = {
  builder: 'Building & Shelter',
  cook: 'Cooking & Food',
  grower: 'Farming & Harvest',
  doctor: 'Medical & Tending',
  miner: 'Mining & Stone',
  researcher: 'Research & Tech',
  hauler: 'Hauling & Supplies',
};

const ROLE_TO_SKILL: Record<RoleType, SkillKey> = {
  builder: 'construction',
  cook: 'cooking',
  grower: 'growing',
  doctor: 'medical',
  miner: 'mining',
  researcher: 'intellectual',
  hauler: 'melee',
};

let flCounter = 1;
function uid(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  flCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${flCounter}`;
}

function getLivingColonists(state: GameState): Pawn[] {
  return state.pawns.filter((p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId);
}

function getAvailableColonists(state: GameState): Pawn[] {
  return state.pawns.filter(
    (p) => availableForAssignment(state,p)
  );
}

function getRex(state: GameState): Pawn | undefined {
  return state.pawns.find((p) => p.faction === 'pet' && !p.dead);
}

function getColonyMidpoint(state: GameState): { x: number; y: number } {
  const cols = getAvailableColonists(state);
  const pool = cols.length > 0 ? cols : getLivingColonists(state);
  if (pool.length === 0) {
    return { x: Math.floor(state.width / 2) + 0.5, y: Math.floor(state.height / 2) + 0.5 };
  }
  let sx = 0;
  let sy = 0;
  for (const p of pool) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / pool.length, y: sy / pool.length };
}

function getCampAnchor(state: GameState): { x: number; y: number } {
  const fl = state.firstLight;
  if (fl?.lampPlaced && fl.lampX !== undefined && fl.lampY !== undefined) {
    return { x: fl.lampX + 0.5, y: fl.lampY + 0.5 };
  }
  return getColonyMidpoint(state);
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  now: number
): void {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = now + durationSec;
  } else {
    pawn.thoughts.push({ id, label, moodDelta, expiresAt: now + durationSec });
  }
}

function pushStoryAlert(
  state: GameState,
  title: string,
  detail: string,
  severity: GameAlert['severity'],
  focusX?: number,
  focusY?: number,
  id = uid('fl_alert')
): void {
  state.alerts.unshift({
    id,
    title,
    detail,
    severity,
    createdAt: state.gameTime,
    focusX,
    focusY,
  });
  if (state.alerts.length > 10) state.alerts.length = 10;
  recordStoryEntry(state, id, title, detail, severity, focusX, focusY);
}

// In-world moments can be remembered in the chronicle without opening an alert.
function recordStoryEntry(
  state: GameState, id: string, title: string, detail: string,
  severity: GameAlert['severity'], focusX?: number, focusY?: number
): void {
  if (!state.eventLog) state.eventLog = [];
  const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((state.hour % 1) * 60)).padStart(2, '0');
  state.eventLog.unshift(`D${state.day} ${hh}:${mm} — ${title}: ${detail}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  if (!state.eventHistory) state.eventHistory = [];
  state.eventHistory.unshift({
    id,
    day: state.day,
    hour: state.hour,
    severity,
    title,
    detail,
    focusX,
    focusY,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;
}

function addStoryFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color = '#fde68a'
): void {
  state.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.5,
    maxLife: 1.5,
  });
}

function spawnWarmSparks(state: GameState, x: number, y: number, color = '#fbbf24', count = 5): void {
  const cap = state.hudPrefs?.lowPerf ? 28 : 80;
  if (state.particles.length >= cap) return;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = 0.4 + Math.random() * 1.1;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 0.35,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      size: 2.0 + Math.random() * 1.6,
      color,
    });
  }
}

function createHealthyParts(maxHp = 100): Record<BodyPartSlot, BodyPartState> {
  const mk = (slot: BodyPartSlot, weight: number): BodyPartState => {
    const partMax = Math.max(15, Math.round(maxHp * weight));
    return {
      slot,
      hp: partMax,
      maxHp: partMax,
      status: 'healthy',
      bleeding: 0,
      treated: true,
    };
  };
  return {
    head: mk('head', 0.25),
    torso: mk('torso', 0.4),
    left_arm: mk('left_arm', 0.22),
    right_arm: mk('right_arm', 0.22),
    left_leg: mk('left_leg', 0.25),
    right_leg: mk('right_leg', 0.25),
  };
}

function createLifeStats(joinedDay: number): PawnLifeStats {
  return {
    joinedDay,
    structuresBuilt: 0,
    mealsCooked: 0,
    raidersDowned: 0,
    alliesRescued: 0,
    patientsTended: 0,
    cropsHarvested: 0,
    tilesMined: 0,
    researchPoints: 0,
    expeditionsReturned: 0,
  };
}

function isDryOpenTile(state: GameState, tx: number, ty: number): boolean {
  if (tx < 1 || ty < 1 || tx >= state.width - 1 || ty >= state.height - 1) return false;
  const tile = state.tiles[ty]?.[tx];
  if (!tile) return false;
  if (tile.terrain === 'water') return false;
  if (!isTileWalkable(tile, 'colony')) return false;
  if (tile.structure || tile.blueprint) return false;
  return true;
}

function measureTileCover(state: GameState, tx: number, ty: number): number {
  let cover = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (dx * dx + dy * dy > 6) continue;
      const t = state.tiles[ty + dy]?.[tx + dx];
      if (!t) continue;
      if (
        t.natural === 'rock' ||
        t.natural === 'steel_ore' ||
        t.structure?.type === 'stone_wall' ||
        t.structure?.type === 'wood_wall'
      ) {
        cover += 1;
      }
    }
  }
  return cover;
}

function measureTileSight(state: GameState, tx: number, ty: number): number {
  let sight = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (dx * dx + dy * dy > 10) continue;
      const t = state.tiles[ty + dy]?.[tx + dx];
      if (!t) continue;
      if (isTileWalkable(t, 'colony') && t.natural !== 'tree' && t.terrain !== 'water') {
        sight += 1;
      }
    }
  }
  return sight;
}

function computeSuggestedCampSpots(state: GameState): FirstLightCampSpot[] {
  const center = getColonyMidpoint(state);
  const cx = Math.floor(center.x);
  const cy = Math.floor(center.y);

  interface Candidate {
    x: number;
    y: number;
    coverScore: number;
    sightScore: number;
    dist: number;
    ruinFloorBonus: number;
  }

  const candidates: Candidate[] = [];
  const minX = Math.max(2, cx - 14);
  const maxX = Math.min(state.width - 3, cx + 14);
  const minY = Math.max(2, cy - 12);
  const maxY = Math.min(state.height - 3, cy + 12);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!isDryOpenTile(state, x, y)) continue;
      const tile = state.tiles[y][x];
      if (tile.natural !== 'none') continue;
      const dist = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y);
      if (dist < 2.5 || dist > 14.5) continue;
      if (!canColonyReach(state, center.x, center.y, x + 0.5, y + 0.5, false)) continue;
      const coverScore = measureTileCover(state, x, y);
      const sightScore = measureTileSight(state, x, y);
      const ruinFloorBonus = tile.terrain === 'stone_floor' ? 2 : 0;
      candidates.push({ x, y, coverScore, sightScore, dist, ruinFloorBonus });
    }
  }

  if (candidates.length === 0) {
    const fallback = findNearestWalkable(state, center.x + 2, center.y, 'colony');
    const fx = Math.floor(fallback.x);
    const fy = Math.floor(fallback.y);
    const cov = measureTileCover(state, fx, fy);
    const sight = measureTileSight(state, fx, fy);
    return [
      {
        id: 'sheltered',
        label: 'Camp Clearing',
        reason: `${cov} nearby cover tiles and ${sight} open tiles around camp.`,
        x: fx,
        y: fy,
        coverScore: cov,
        sightScore: sight,
      },
    ];
  }

  // Pick sheltered candidate (maximizes actual rock/wall cover near ruins without being too far)
  let sheltered = candidates[0];
  let bestShelteredScore = -Infinity;
  for (const c of candidates) {
    const s = c.coverScore * 3.4 + c.ruinFloorBonus - c.dist * 0.22;
    if (s > bestShelteredScore) {
      bestShelteredScore = s;
      sheltered = c;
    }
  }

  // Pick open lookout candidate (maximizes clear open sightlines at least 4 tiles from sheltered)
  let lookout: Candidate | null = null;
  let bestLookoutScore = -Infinity;
  for (const c of candidates) {
    const sep = Math.hypot(c.x - sheltered.x, c.y - sheltered.y);
    if (sep < 4.5) continue;
    const s = c.sightScore * 1.5 - c.coverScore * 1.1 - c.dist * 0.16;
    if (s > bestLookoutScore) {
      bestLookoutScore = s;
      lookout = c;
    }
  }

  if (!lookout) {
    for (const c of candidates) {
      if (c.x === sheltered.x && c.y === sheltered.y) continue;
      const s = c.sightScore * 1.5 - c.coverScore * 1.1;
      if (s > bestLookoutScore) {
        bestLookoutScore = s;
        lookout = c;
      }
    }
  }

  const spots: FirstLightCampSpot[] = [];
  const lCover = lookout?.coverScore ?? 0;
  const lSight = lookout?.sightScore ?? 0;

  // Honest terrain descriptions based strictly on measured coverScore & sightScore
  const shelteredHasClearCover = sheltered.coverScore >= 2 && sheltered.coverScore > lCover;
  const shelteredReason = shelteredHasClearCover
    ? `${sheltered.coverScore} nearby rock/wall tiles give real wind cover (${sheltered.sightScore} open sight tiles).`
    : sheltered.coverScore > lCover
      ? `Slightly more nearby cover (${sheltered.coverScore} rock/wall tiles, ${sheltered.sightScore} open tiles).`
      : `Similar terrain cover (${sheltered.coverScore} nearby rock/wall, ${sheltered.sightScore} open tiles).`;

  spots.push({
    id: 'sheltered',
    label: shelteredHasClearCover ? 'Sheltered Ruins Edge' : 'Camp Edge Spot',
    reason: shelteredReason,
    x: sheltered.x,
    y: sheltered.y,
    coverScore: sheltered.coverScore,
    sightScore: sheltered.sightScore,
  });

  if (lookout) {
    const lookoutHasClearSight = lookout.sightScore >= sheltered.sightScore + 3;
    const lookoutReason = lookoutHasClearSight
      ? `Wider sightlines (${lookout.sightScore} open tiles vs ${sheltered.sightScore}) with ${lookout.coverScore} cover tiles.`
      : lookout.sightScore > sheltered.sightScore
        ? `Marginally clearer ground (${lookout.sightScore} open tiles, ${lookout.coverScore} nearby cover).`
        : `Comparable sightlines (${lookout.sightScore} open tiles, ${lookout.coverScore} nearby cover) — pick either side.`;

    spots.push({
      id: 'lookout',
      label: lookoutHasClearSight ? 'Open Lookout Clearing' : 'Open Clearing Spot',
      reason: lookoutReason,
      x: lookout.x,
      y: lookout.y,
      coverScore: lookout.coverScore,
      sightScore: lookout.sightScore,
    });
  }

  return spots;
}

function edgeLabel(edge: CardinalEdge): string {
  switch (edge) {
    case 'N':
      return 'north';
    case 'S':
      return 'south';
    case 'E':
      return 'east';
    case 'W':
      return 'west';
  }
}

function computeRiverLeadPos(state: GameState, fl: FirstLightState): { x: number; y: number } {
  const center = getColonyMidpoint(state);
  const edgeX = fl.signalEdgeX ?? 2;
  const edgeY = fl.signalEdgeY ?? Math.floor(state.height / 2);

  let best: { x: number; y: number; score: number } | null = null;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let y = 2; y < state.height - 2; y++) {
    for (let x = 2; x < state.width - 2; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile || tile.terrain === 'water' || !isTileWalkable(tile, 'colony')) continue;
      let touchesWater = false;
      for (const [dx, dy] of dirs) {
        if (state.tiles[y + dy]?.[x + dx]?.terrain === 'water') {
          touchesWater = true;
          break;
        }
      }
      if (!touchesWater) continue;
      const distCenter = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y);
      if (distCenter < 7) continue;
      const distEdge = Math.hypot(x - edgeX, y - edgeY);
      // Prefer a scenic riverbank bend slightly out toward the edge
      const score = distCenter * 0.45 - distEdge * 0.12 - Math.abs(y - state.height * 0.5) * 0.1;
      if (!best || score > best.score) {
        best = { x, y, score };
      }
    }
  }

  if (best) return { x: best.x, y: best.y };
  return { x: edgeX, y: edgeY };
}

function buildShortcutTiles(
  state: GameState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): Array<{ x: number; y: number }> {
  const rawPath = findPath(state, fromX, fromY, toX + 0.5, toY + 0.5, {
    faction: 'colony',
    maxIterations: 1400,
  });

  const seen = new Set<string>();
  const tiles: Array<{ x: number; y: number }> = [];

  for (const pt of rawPath) {
    const tx = Math.max(0, Math.min(state.width - 1, Math.floor(pt.x)));
    const ty = Math.max(0, Math.min(state.height - 1, Math.floor(pt.y)));
    const key = `${tx},${ty}`;
    if (seen.has(key)) continue;
    const tile = state.tiles[ty]?.[tx];
    if (!tile || !isTileWalkable(tile, 'colony')) continue;
    seen.add(key);
    tiles.push({ x: tx, y: ty });
  }

  // Keep a crisp 10..14 tile walkable path leading out from camp toward the treeline
  if (tiles.length > 14) {
    return tiles.slice(0, 14);
  }

  // If the path was shorter than 10 tiles, gently extend along walkable neighbors toward target
  if (tiles.length > 0 && tiles.length < 10) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let guard = 0;
    while (tiles.length < 10 && guard < 24) {
      guard += 1;
      const tail = tiles[tiles.length - 1];
      let nextBest: { x: number; y: number; d: number } | null = null;
      for (const [dx, dy] of dirs) {
        const nx = tail.x + dx;
        const ny = tail.y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        if (nx < 1 || ny < 1 || nx >= state.width - 1 || ny >= state.height - 1) continue;
        const t = state.tiles[ny]?.[nx];
        if (!t || !isTileWalkable(t, 'colony')) continue;
        const d = Math.hypot(nx - toX, ny - toY);
        if (!nextBest || d < nextBest.d) {
          nextBest = { x: nx, y: ny, d };
        }
      }
      if (!nextBest) break;
      seen.add(`${nextBest.x},${nextBest.y}`);
      tiles.push({ x: nextBest.x, y: nextBest.y });
    }
  }

  return tiles;
}

function findCrossroadsSecondLampSpot(
  state: GameState,
  anchorX: number,
  anchorY: number,
  signalX: number,
  signalY: number
): { x: number; y: number } {
  const ax = Math.floor(anchorX);
  const ay = Math.floor(anchorY);
  const tryRange = (
    minDist: number,
    maxDist: number
  ): { x: number; y: number; score: number } | null => {
    let best: { x: number; y: number; score: number } | null = null;
    for (let y = Math.max(2, ay - 9); y <= Math.min(state.height - 3, ay + 9); y++) {
      for (let x = Math.max(2, ax - 9); x <= Math.min(state.width - 3, ax + 9); x++) {
        if (x === ax && y === ay) continue;
        if (!isDryOpenTile(state, x, y)) continue;
        const dist = Math.hypot(x - ax, y - ay);
        if (dist < minDist || dist > maxDist) continue;
        if (!canColonyReach(state, anchorX, anchorY, x + 0.5, y + 0.5, false)) continue;
        let openAdj = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nt = state.tiles[y + oy]?.[x + ox];
            if (nt && isTileWalkable(nt, 'colony') && nt.terrain !== 'water') openAdj += 1;
          }
        }
        const towardSignal = -Math.hypot(x - signalX, y - signalY) * 0.25;
        const targetDistBonus = -Math.abs(dist - 6) * 1.1;
        const score = openAdj * 1.4 + towardSignal + targetDistBonus;
        if (!best || score > best.score) {
          best = { x, y, score };
        }
      }
    }
    return best;
  };

  const best = tryRange(5.0, 7.2) ?? tryRange(3.0, 9.5);
  if (best) return { x: best.x, y: best.y };

  const fallback = findNearestWalkable(state, anchorX + 5, anchorY, 'colony');
  return { x: Math.floor(fallback.x), y: Math.floor(fallback.y) };
}

function createWayfarerPawn(
  state: GameState,
  x: number,
  y: number,
  name: string
): Pawn {
  const traitName = WAYFARER_TRAITS[Math.floor(simulationRandom() * WAYFARER_TRAITS.length)] ?? 'Kind';
  const traitObj = TRAIT_POOL.find((t) => t.name === traitName) ?? TRAIT_POOL[0];
  const maxHp = traitObj.name === 'Tough' ? 130 : 100;

  return {
    id: uid('wayfarer'),
    name,
    faction: 'visitor',
    x,
    y,
    hp: maxHp,
    maxHp,
    bleeding: 0,
    downed: false,
    dead: false,
    backstory: 'Signal Wayfarer',
    age: 26 + Math.floor(simulationRandom() * 11),
    skinColor: SKIN_TONES[Math.floor(simulationRandom() * SKIN_TONES.length)],
    shirtColor: '#0e7490',
    hairColor: HAIR_COLORS[Math.floor(simulationRandom() * HAIR_COLORS.length)],
    hatColor: '#b45309',
    bodyParts: createHealthyParts(maxHp),
    lifeStats: createLifeStats(state.day),
    lastDecisionTrace: [],
    food: 82,
    rest: 78,
    joy: 76,
    social: 80,
    comfort: 70,
    mood: 74,
    targetMood: 74,
    thoughts: [
      {
        id: 'followed_camp_light',
        label: 'Followed a warm signal across the treeline',
        moodDelta: 6,
        expiresAt: state.gameTime + 280,
      },
    ],
    memories: [
      {
        id: uid('mem'),
        kind: 'chat',
        day: state.day,
        moodDelta: 4,
        opinionDelta: 0,
        expiresAt: state.gameTime + 600,
        summary: 'Spotted a camp lamp flashing across the Drift-7 trees.',
      },
    ],
    scars: [],
    mentalBreakUntil: 0,
    trait: traitObj.name,
    traitDesc: traitObj.desc,
    skills: {
      shooting: 6,
      melee: 5,
      construction: 6,
      mining: 5,
      growing: 7,
      cooking: 6,
      medical: 6,
      intellectual: 7,
    },
    passions: {
      shooting: 1,
      melee: 0,
      construction: 1,
      mining: 0,
      growing: 2,
      cooking: 0,
      medical: 1,
      intellectual: 1,
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: false,
    },
    priorities: {
      doctor: 2,
      cook: 2,
      builder: 2,
      grower: 1,
      miner: 3,
      hauler: 2,
      researcher: 0,
    },
    schedule: 'standard',
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'move', label: 'Approaching camp lamp' },
    carrying: null,
    facing: 0,
    bobPhase: simulationRandom() * Math.PI * 2,
  };
}

function maybeReactToRain(state: GameState, fl: FirstLightState): void {
  if (state.weather.type !== 'rain' || fl.rainMovedRationsAt !== undefined) return;
  const idx = getColonyIndex(state);
  if (idx.shelteredBeds > 0) return;
  const col = getAvailableColonists(state)[0] ?? getLivingColonists(state)[0];
  if (!col) return;
  fl.rainMovedRationsAt = state.gameTime;
  setSpeechBubble(col, '🌧️', state.gameTime, 5.2, 'Moving rations out of the rain.');
}

function enterSignalReplyStage(state: GameState, fl: FirstLightState): void {
  const anchor = getCampAnchor(state);

  // Pick a real visitable world node (prefer node_signal_404) and ensure ONLY that node is revealed
  const nodes = state.worldNodes ?? [];
  const signalNode =
    nodes.find((n) => n.id === 'node_signal_404') ??
    nodes.find((n) => n.kind === 'signal') ??
    nodes[0];

  if (signalNode) {
    signalNode.discovered = true;
    fl.signalNodeId = signalNode.id;
  } else {
    fl.signalNodeId = 'node_signal_404';
  }

  let preferredEdge: CardinalEdge = 'W';
  if (signalNode) {
    const dx = signalNode.x - 50;
    const dy = signalNode.y - 50;
    if (Math.abs(dx) >= Math.abs(dy)) {
      preferredEdge = dx < 0 ? 'W' : 'E';
    } else {
      preferredEdge = dy < 0 ? 'N' : 'S';
    }
  }

  const edgeSpawn = findReachableEdgeSpawn(state, preferredEdge, anchor.x, anchor.y);
  const edgeX = Math.max(0, Math.min(state.width - 1, Math.floor(edgeSpawn.x)));
  const edgeY = Math.max(0, Math.min(state.height - 1, Math.floor(edgeSpawn.y)));

  fl.stage = 'signal_reply';
  fl.signalTriggeredAt = state.gameTime;
  fl.signalDirection = edgeSpawn.edge;
  fl.signalEdgeX = edgeX;
  fl.signalEdgeY = edgeY;

  // Camp lamp blinks twice, distant edge echoes twice 2.2s later
  fl.playerBlinkPattern = 2;
  fl.playerBlinkAt = state.gameTime;
  fl.replyBlinkPattern = 2;
  fl.replyBlinkAt = state.gameTime + 2.2;
  fl.replyEchoedCount = 0;

  const rex = getRex(state);
  if (rex) {
    rex.facing = Math.atan2(edgeY + 0.5 - rex.y, edgeX + 0.5 - rex.x);
    setSpeechBubble(rex, '🐾', state.gameTime, 5.5, '!?');
  } else {
    const lookout = getAvailableColonists(state)[0] ?? getLivingColonists(state)[0];
    if (lookout) {
      lookout.facing = Math.atan2(edgeY + 0.5 - lookout.y, edgeX + 0.5 - lookout.x);
      setSpeechBubble(lookout, '🔦', state.gameTime, 5.5, 'Light beyond the trees…');
    }
  }

  if (!fl.lampPlaced) {
    const lookout = getAvailableColonists(state)[0] ?? getLivingColonists(state)[0];
    if (lookout) {
      setSpeechBubble(lookout, '🔦', state.gameTime, 5.5, 'Someone flashed a light out there!');
    }
  }

  spawnWarmSparks(state, edgeX + 0.5, edgeY + 0.5, '#fde047', 6);
  sound.play('click');
  pushStoryAlert(
    state,
    'Distant Light in the Trees',
    `Two faint blinks answered from the ${edgeLabel(edgeSpawn.edge)} treeline. Blink your lamp back or keep watching.`,
    'info',
    edgeX + 0.5,
    edgeY + 0.5
  );
}

function enterStrangerChoiceStage(state: GameState, fl: FirstLightState): void {
  fl.stage = 'stranger_choice';

  if (fl.strangerId && state.pawns.some((p) => p.id === fl.strangerId && !p.dead)) {
    return;
  }

  const existingNames = new Set(state.pawns.map((p) => p.name));
  const strangerName =
    WAYFARER_NAMES.find((n) => !existingNames.has(n)) ?? `Wayfarer-${Math.floor(10 + simulationRandom() * 89)}`;
  const friendName =
    MISSING_FRIEND_NAMES.find((n) => n !== strangerName && !existingNames.has(n)) ?? 'Talin';

  const anchor = getCampAnchor(state);
  const preferredEdge: CardinalEdge = fl.signalDirection ?? 'W';
  const spawn = findReachableEdgeSpawn(state, preferredEdge, anchor.x, anchor.y);

  const stranger = createWayfarerPawn(state, spawn.x, spawn.y, strangerName);
  const campDest = findNearestWalkable(state, anchor.x, anchor.y, 'visitor');
  stranger.path = findPath(state, stranger.x, stranger.y, campDest.x, campDest.y, {
    adjacentOk: true,
    faction: 'visitor',
    maxIterations: 1200,
  });
  stranger.job = {
    type: 'move',
    targetX: Math.floor(campDest.x),
    targetY: Math.floor(campDest.y),
    label: 'Approaching camp lamp',
  };

  state.pawns.push(stranger);

  fl.strangerId = stranger.id;
  fl.strangerName = stranger.name;
  fl.missingFriendName = friendName;
  fl.strangerHelpfulDeedDone = false;
  fl.signalDirection = spawn.edge;
  if (fl.signalEdgeX === undefined) fl.signalEdgeX = Math.floor(spawn.x);
  if (fl.signalEdgeY === undefined) fl.signalEdgeY = Math.floor(spawn.y);

  pushStoryAlert(
    state,
    `${stranger.name} Arrives From the Treeline`,
    `A Signal Wayfarer followed your light toward camp, searching for ${friendName}.`,
    'info',
    stranger.x,
    stranger.y
  );
}

function performStrangerHelpfulDeed(state: GameState, fl: FirstLightState, stranger: Pawn): void {
  if (fl.strangerHelpfulDeedDone) return;
  fl.strangerHelpfulDeedDone = true;
  fl.strangerHelpfulDeedLabel = 'Returned a dropped pod crate: +15 Wood, +2 Meals';
  state.resources.wood = (state.resources.wood ?? 0) + 15;
  state.resources.meal = (state.resources.meal ?? 0) + 2;

  setSpeechBubble(stranger, '📦', state.gameTime, 6.5, 'Left your dropped crate by the lamp.');
  addStoryFloatingText(state, stranger.x, stranger.y - 0.7, '+15 Wood, +2 Meals', '#86efac');
  spawnWarmSparks(state, stranger.x, stranger.y, '#86efac', 6);
  sound.play('good');

  pushStoryAlert(
    state,
    `${stranger.name} Returned a Dropped Crate`,
    `Left +15 Wood & +2 Meals by your camp before asking for help finding ${fl.missingFriendName ?? 'Talin'}.`,
    'good',
    stranger.x,
    stranger.y
  );
}

// ---------------------------------------------------------------------------
// Public Exported Contract
// ---------------------------------------------------------------------------

export function initFirstLightState(state: GameState): void {
  const living = getLivingColonists(state);
  const wrenchOwner = living[0];
  const rex = getRex(state);

  const defaultCampLabel = (state.colonyName || 'New Horizon').trim().slice(0, 24) || 'New Horizon';

  if (!wrenchOwner || !rex) {
    state.firstLight = {
      enabled: true,
      stage: 'lamp_setup',
      startedAt: state.gameTime,
      lampPlaced: false,
      suggestedSpots: computeSuggestedCampSpots(state),
      campLabel: defaultCampLabel,
      campBannerColor: FIRST_LIGHT_BANNER_COLORS[0].hex,
      campCustomized: false,
    };
    return;
  }

  // Place Rex 3..4 tiles away from wrenchOwner on a real reachable dry walkable tile
  const ownerTx = Math.floor(wrenchOwner.x);
  const ownerTy = Math.floor(wrenchOwner.y);
  let chosenSpot: { x: number; y: number } | null = null;
  let bestScore = -Infinity;

  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 3.0 || d > 4.35) continue;
      const tx = ownerTx + dx;
      const ty = ownerTy + dy;
      if (!isDryOpenTile(state, tx, ty)) continue;
      if (state.tiles[ty][tx].natural !== 'none') continue;
      if (!canColonyReach(state, wrenchOwner.x, wrenchOwner.y, tx + 0.5, ty + 0.5, false)) continue;
      // Slightly prefer tiles cleanly visible in front/side of camp
      const score = -Math.abs(d - 3.5) * 2 + (dy >= -1 ? 0.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        chosenSpot = { x: tx, y: ty };
      }
    }
  }

  if (!chosenSpot) {
    const fallback = findNearestWalkable(state, wrenchOwner.x + 3.2, wrenchOwner.y + 1.2, 'pet');
    chosenSpot = { x: Math.floor(fallback.x), y: Math.floor(fallback.y) };
  }

  rex.x = chosenSpot.x + 0.5;
  rex.y = chosenSpot.y + 0.5;
  rex.path = [];
  rex.facing = Math.atan2(wrenchOwner.y - rex.y, wrenchOwner.x - rex.x);
  rex.job = { type: 'idle', label: 'Holding a swiped wrench' };

  wrenchOwner.facing = Math.atan2(rex.y - wrenchOwner.y, rex.x - wrenchOwner.x);
  setSpeechBubble(wrenchOwner, '🔧', state.gameTime, 7.5, 'Rex. We talked about this.');

  state.firstLight = {
    enabled: true,
    stage: 'rex_wrench',
    startedAt: state.gameTime,
    wrenchOwnerId: wrenchOwner.id,
    wrenchX: chosenSpot.x,
    wrenchY: chosenSpot.y,
    rexHasWrench: true,
    lampPlaced: false,
    campLabel: defaultCampLabel,
    campBannerColor: FIRST_LIGHT_BANNER_COLORS[0].hex,
    campCustomized: false,
  };
}

export function callRexToPawn(
  state: GameState,
  targetPawnId?: string,
  tapX?: number,
  tapY?: number
): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled || fl.stage !== 'rex_wrench') return false;

  const living = getLivingColonists(state);
  if (living.length === 0) return false;

  let greeter: Pawn | undefined;
  if (targetPawnId) {
    greeter = living.find((p) => p.id === targetPawnId);
  }
  if (!greeter && typeof tapX === 'number' && typeof tapY === 'number') {
    let bestD = Infinity;
    for (const col of living) {
      const d = Math.hypot(col.x - tapX, col.y - tapY);
      if (d < bestD) {
        bestD = d;
        greeter = col;
      }
    }
  }
  if (!greeter && fl.wrenchOwnerId) {
    greeter = living.find((p) => p.id === fl.wrenchOwnerId);
  }
  if (!greeter) {
    greeter = living[0];
  }

  const rex = getRex(state);
  if (rex) {
    const path = findPath(state, rex.x, rex.y, greeter.x, greeter.y, {
      adjacentOk: true,
      faction: 'pet',
      maxIterations: 400,
    });
    rex.path = path;
    rex.facing = Math.atan2(greeter.y - rex.y, greeter.x - rex.x);
    rex.job = {
      type: 'move',
      targetX: Math.floor(greeter.x),
      targetY: Math.floor(greeter.y),
      label: `Trotting back to ${greeter.name}`,
    };
    rex.bondedPetId = greeter.id;
    greeter.bondedPetId = rex.id;
    adjustRelation(state, greeter.id, rex.id, 14, true);
    sound.play('wrench');
  }

  const isWarm = WARM_REX_TRAITS.has(greeter.trait);
  const style: 'warm' | 'strict' = isWarm ? 'warm' : 'strict';
  const calledByOwner =
    targetPawnId !== undefined
      ? targetPawnId === fl.wrenchOwnerId
      : greeter.id === fl.wrenchOwnerId;

  fl.rexHasWrench = false;
  fl.rexGreetedById = greeter.id;
  fl.rexGreetingStyle = style;
  fl.rexResolvedAt = state.gameTime;
  fl.rexOutcome = calledByOwner ? 'called' : 'greeted';
  fl.stage = 'lamp_setup';
  fl.suggestedSpots = computeSuggestedCampSpots(state);

  addPawnMemory(state, greeter, {
    kind: 'chat',
    otherId: rex?.id,
    otherName: rex?.name ?? 'Rex',
    moodDelta: 6,
    opinionDelta: 12,
    summary: 'Rex swiped a wrench and trotted right back to me.',
  });

  upsertThought(
    greeter,
    'first_light_rex',
    style === 'warm' ? 'Rex wagged his tail' : "Kept the wrench out of Rex's reach",
    6,
    280,
    state.gameTime
  );

  setSpeechBubble(
    greeter,
    style === 'warm' ? '🐾' : '🔧',
    state.gameTime,
    5.0,
    style === 'warm' ? 'Good boy, Rex.' : 'Tools stay in the kit, Rex.'
  );
  addStoryFloatingText(state, greeter.x, greeter.y - 0.7, '🐾 +6 Mood', '#f9a8d4');

  return true;
}

export function placePortableLamp(state: GameState, tx: number, ty: number): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled || fl.stage === 'skipped') return false;

  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) return false;

  const tile = state.tiles[iy]?.[ix];
  if (!tile || tile.terrain === 'water' || !isTileWalkable(tile, 'colony')) {
    return false;
  }

  const isFirstPlacement = !fl.lampPlaced;
  fl.lampPlaced = true;
  fl.lampX = ix;
  fl.lampY = iy;
  fl.lampLitAt = fl.lampLitAt ?? state.gameTime;

  sound.play('build');
  spawnWarmSparks(state, ix + 0.5, iy + 0.5, '#fbbf24', 8);

  if (isFirstPlacement) {
    const living = getLivingColonists(state);
    for (const col of living) {
      upsertThought(col, 'first_light_lamp', 'Warm camp lamp', 5, 320, state.gameTime);
    }

    const rex = getRex(state);
    if (rex && !fl.rexHasWrench) {
      const greeted = fl.rexGreetedById
        ? living.find((p) => p.id === fl.rexGreetedById)
        : undefined;
      const targetX = greeted && Math.hypot(greeted.x - (ix + 0.5), greeted.y - (iy + 0.5)) <= 5 ? greeted.x : ix + 0.5;
      const targetY = greeted && Math.hypot(greeted.x - (ix + 0.5), greeted.y - (iy + 0.5)) <= 5 ? greeted.y : iy + 0.5;
      const spot = findNearestWalkable(state, targetX, targetY, 'pet');
      rex.path = findPath(state, rex.x, rex.y, spot.x, spot.y, {
        adjacentOk: true,
        faction: 'pet',
        maxIterations: 300,
      });
      rex.job = {
        type: 'move',
        targetX: Math.floor(spot.x),
        targetY: Math.floor(spot.y),
        label: 'Curled up by the lamp',
      };
    }

    addStoryFloatingText(state, ix + 0.5, iy - 0.3, '🏮 Warm Camp Lamp (+5)', '#fde68a');
    maybeReactToRain(state, fl);
  } else {
    addStoryFloatingText(state, ix + 0.5, iy - 0.3, '🏮 Lamp Moved', '#fde68a');
  }

  return true;
}

export function customizeFirstLightCamp(
  state: GameState,
  campLabel: string,
  bannerColor: string
): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled) return false;

  const trimmed = campLabel.trim().slice(0, 24).trim();
  fl.campLabel = trimmed.length > 0 ? trimmed : (state.colonyName || 'First Camp').trim().slice(0, 24).trim();

  const preset = FIRST_LIGHT_BANNER_COLORS.find(
    (c) => c.id === bannerColor || c.hex.toLowerCase() === bannerColor.trim().toLowerCase()
  );
  if (preset) {
    fl.campBannerColor = preset.hex;
  } else if (/^#[0-9a-fA-F]{3,8}$/.test(bannerColor.trim())) {
    fl.campBannerColor = bannerColor.trim();
  } else {
    fl.campBannerColor = FIRST_LIGHT_BANNER_COLORS[0].hex;
  }

  fl.campCustomized = true;
  sound.play('click');
  return true;
}

export function triggerLampBlink(state: GameState, pattern: 1 | 3): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled || fl.stage === 'skipped' || fl.stage === 'rex_wrench') return false;

  fl.playerBlinkPattern = pattern;
  fl.playerBlinkAt = state.gameTime;

  if (fl.stage === 'signal_reply') {
    fl.replyBlinkPattern = pattern;
    fl.replyBlinkAt = state.gameTime + 2.2;
    fl.replyEchoedCount = (fl.replyEchoedCount ?? 0) + 1;
  }

  const anchor = getCampAnchor(state);
  spawnWarmSparks(state, anchor.x, anchor.y, '#fef08a', pattern === 3 ? 7 : 4);
  sound.play(pattern === 3 ? 'signal' : 'click');
  return true;
}

export function getScoutChoreImpact(
  state: GameState,
  pawnId: string
): { pausedChore: string; speedGain: string } {
  const pawn =
    state.pawns.find((p) => p.id === pawnId) ??
    getAvailableColonists(state)[0] ??
    getLivingColonists(state)[0];

  if (!pawn) {
    return {
      pausedChore: 'Camp Watch & Chores',
      speedGain: '+22% trail speed along shortcut',
    };
  }

  const allRoles: RoleType[] = [
    'builder',
    'cook',
    'grower',
    'doctor',
    'miner',
    'researcher',
    'hauler',
  ];

  const enabledRoles = allRoles.filter(
    (role) => pawn.roles[role] && (pawn.priorities?.[role] ?? 2) > 0
  );

  enabledRoles.sort((a, b) => {
    const pa = pawn.priorities?.[a] ?? 2;
    const pb = pawn.priorities?.[b] ?? 2;
    if (pa !== pb) return pa - pb;
    const sa = pawn.skills[ROLE_TO_SKILL[a]] ?? 0;
    const sb = pawn.skills[ROLE_TO_SKILL[b]] ?? 0;
    return sb - sa;
  });

  const topRole = enabledRoles[0];
  const pausedChore = topRole ? ROLE_CHORE_LABELS[topRole] : 'Camp Watch & Chores';
  const speedGain = '+22% trail speed along shortcut';

  return { pausedChore, speedGain };
}

export function chooseFirstLightPath(
  state: GameState,
  choice: FirstLightChoice,
  scoutPawnId?: string
): string {
  const fl = state.firstLight;
  if (!fl?.enabled) return 'First Light story is not active.';
  if (fl.stage === 'skipped') return 'First Light story was skipped.';

  // Strictly idempotent — prevent double rewards, duplicate recruits, or double lamps
  if (fl.choiceMade) {
    if (fl.riverLeadSummary) return fl.riverLeadSummary;
    if (fl.choiceMade === 'send_scout') return 'Scout already dispatched along the treeline trail.';
    if (fl.choiceMade === 'camp_beacon') return 'Second crossroads lantern is already lit and wayfarer joined camp.';
    return 'Trail direction already noted for tomorrow.';
  }

  if (fl.stage !== 'stranger_choice') return 'The trail is not open yet.';
  // Ensure stranger exists if invoked right at stranger_choice transition
  if (fl.stage === 'stranger_choice' && !fl.strangerId) {
    enterStrangerChoiceStage(state, fl);
  }

  const stranger = fl.strangerId
    ? state.pawns.find((p) => p.id === fl.strangerId && !p.dead)
    : undefined;
  const strangerName = fl.strangerName ?? stranger?.name ?? 'Sora';
  const friendName = fl.missingFriendName ?? 'Talin';

  if (choice === 'send_scout') {
    const available = getAvailableColonists(state);
    const scout = scoutPawnId ? available.find(p => p.id === scoutPawnId) : available[0];

    if (!scout) {
      return 'No able colonist is available to scout right now.';
    }

    fl.choiceMade = 'send_scout';
    fl.choiceDay = state.day;
    fl.scoutPawnId = scout.id;
    fl.scoutReturnsAt = state.gameTime + 24;
    fl.scoutReturned = false;

    scout.awayOnExpeditionId = 'first_light_scout';
    scout.drafted = false;
    scout.path = [];
    scout.job = { type: 'idle', label: `Scouting trail with ${strangerName}` };

    if (stranger) {
      setSpeechBubble(stranger, '🧭', state.gameTime, 5.5, `Let's move, ${scout.name}.`);
      stranger.leavesAt = state.gameTime;
      if (fl.signalEdgeX !== undefined && fl.signalEdgeY !== undefined) {
        stranger.path = findPath(state, stranger.x, stranger.y, fl.signalEdgeX, fl.signalEdgeY, {
          faction: 'visitor',
          maxIterations: 800,
        });
      }
    }

    const summary = `${scout.name} set out with ${strangerName} to trace ${friendName}'s trail.`;
    fl.riverLeadSummary = summary;
    sound.play('good');
    pushStoryAlert(state, `${scout.name} Scouting the Trail`, summary, 'info', scout.x, scout.y);
    return summary;
  }

  if (choice === 'camp_beacon') {
    fl.choiceMade = 'camp_beacon';
    fl.choiceDay = state.day;

    const anchor = getCampAnchor(state);
    const sigX = fl.signalEdgeX ?? 2;
    const sigY = fl.signalEdgeY ?? Math.floor(state.height / 2);
    const secondSpot = findCrossroadsSecondLampSpot(state, anchor.x, anchor.y, sigX, sigY);

    fl.secondLampX = secondSpot.x;
    fl.secondLampY = secondSpot.y;

    if (stranger) {
      stranger.faction = 'colony';
      introduce(state,stranger);
      stranger.leavesAt = undefined;
      stranger.lifeStats = stranger.lifeStats
        ? { ...stranger.lifeStats, joinedDay: state.day }
        : createLifeStats(state.day);
      stranger.job = { type: 'idle', label: 'Settling into camp' };
      stranger.roles = {
        builder: true,
        miner: true,
        grower: true,
        cook: true,
        doctor: true,
        hauler: true,
        researcher: false,
      };
      stranger.priorities = {
        doctor: 2,
        cook: 2,
        builder: 2,
        grower: 1,
        miner: 3,
        hauler: 2,
        researcher: 0,
      };
      addPawnMemory(state, stranger, {
        kind: 'recruited',
        moodDelta: 10,
        opinionDelta: 0,
        summary: 'Answered our beacon and joined camp',
      });
      upsertThought(stranger, 'first_light_beacon', 'Welcomed by the camp beacon', 8, 360, state.gameTime);
      setSpeechBubble(
        stranger,
        '🏮',
        state.gameTime,
        6.0,
        'Two lanterns are harder to miss. Glad to stay.'
      );

      for (const col of getLivingColonists(state)) {
        if (col.id !== stranger.id) {
          adjustRelation(state, col.id, stranger.id, 10, true);
        }
      }
    }

    fl.riverLeadPos = computeRiverLeadPos(state, fl);
    const summary = `${strangerName} joined camp (+1 settler) and lit a second crossroads lantern to guide ${friendName} home.`;
    fl.riverLeadSummary = summary;
    fl.stage = 'aftermath_open';

    spawnWarmSparks(state, secondSpot.x + 0.5, secondSpot.y + 0.5, '#fbbf24', 10);
    sound.play('good');
    pushStoryAlert(
      state,
      `${strangerName} Joined Camp`,
      summary,
      'good',
      secondSpot.x + 0.5,
      secondSpot.y + 0.5
    );
    return summary;
  }

  // 'mark_tomorrow' — safe, honest, never punishes player
  fl.choiceMade = 'mark_tomorrow';
  fl.choiceDay = state.day;

  if (stranger) {
    setSpeechBubble(
      stranger,
      '🌊',
      state.gameTime,
      6.5,
      "I'll follow the river bend alone — signal if you can."
    );
    stranger.leavesAt = state.gameTime + 12;
  }

  fl.riverLeadPos = computeRiverLeadPos(state, fl);
  const dirText = edgeLabel(fl.signalDirection ?? 'W');
  const summary = `${strangerName} headed ${dirText} toward the river bend for ${friendName} — crew stayed safely at camp.`;
  fl.riverLeadSummary = summary;
  fl.stage = 'aftermath_open';

  sound.play('click');
  pushStoryAlert(state, 'Trail Marked for Tomorrow', summary, 'info', fl.riverLeadPos.x, fl.riverLeadPos.y);
  return summary;
}

type RiverMethod = NonNullable<FirstLightState['riverWatch']>['method'];

export function riverWitness(state: GameState, forWatch = false): Pawn | undefined {
  const fl = state.firstLight;
  const crew = getAvailableColonists(state).filter(p =>
    !p.drafted && p.mentalBreakUntil <= state.gameTime && p.job.type !== 'sleep' &&
    (!forWatch || (p.rest >= 32 && p.bleeding <= 0))
  );
  for (const id of [fl?.riverWatch?.witnessId, fl?.strangerId, fl?.scoutPawnId, fl?.rexGreetedById]) {
    const person = crew.find(p => p.id === id);
    if (person) return person;
  }
  return crew[0];
}

function makeWatch(state: GameState, method: RiverMethod, witness?: Pawn): NonNullable<FirstLightState['riverWatch']> {
  const delay = method === 'lookout' ? 14 : method === 'marked' ? 42 :
    (30 - state.hour) * SECONDS_PER_DAY / 24; // next day, 06:00
  return { method, witnessId: witness?.id, phase: 'waiting', replyAt: state.gameTime + delay };
}

export function actOnRiverLead(state: GameState, action: RiverMethod, offeredId?: string): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled || fl.stage !== 'aftermath_open' || fl.riverLeadAction || fl.riverWatch) return false;
  const col = riverWitness(state, action === 'lookout');
  if (action !== 'deferred' && (!col || (offeredId && offeredId !== col.id))) return false;
  fl.riverLeadPos ??= computeRiverLeadPos(state, fl);
  fl.riverWatch = makeWatch(state, action, col);
  fl.riverLeadAction = action;
  const friend = fl.missingFriendName ?? 'Talin';
  if (action === 'lookout' && col) {
    fl.riverWatch.signalerId = col.id;
    col.rest -= 12;
  }
  if (fl.choiceMade === 'camp_beacon') fl.riverWatch.seekerId = fl.strangerId;
  fl.riverLeadSummary = action === 'lookout'
    ? `${col?.name} sent a flare for ${friend} (−12 rest).`
    : action === 'marked' ? `${col?.name} marked a path for ${friend}.`
      : `Look for ${friend} again tomorrow at 06:00.`;
  if (col && action !== 'deferred') {
    setSpeechBubble(col, '🔦', state.gameTime, 4.8, action === 'marked' ? 'I tied a ribbon.' : 'Look up!');
    addPawnMemory(state, col, { kind: 'river_light', otherName: friend, moodDelta: 0,
      summary: fl.riverLeadSummary, durationSec: 12 * SECONDS_PER_DAY });
  }
  sound.play('click');
  pushStoryAlert(state, 'By the river', fl.riverLeadSummary, 'info', fl.riverLeadPos.x, fl.riverLeadPos.y);
  return true;
}

function checkRiverReply(state: GameState, fl: FirstLightState): void {
  const method = fl.riverLeadAction;
  if (!method || method === 'found') return;
  // Older saves have already made the decision. Never charge them retroactively.
  const watch = fl.riverWatch ??= makeWatch(state, method);
  if (watch.phase !== 'waiting' || state.gameTime < watch.replyAt) return;
  const witness = riverWitness(state);
  if (!witness) return;
  watch.phase = 'answered';
  watch.witnessId = witness.id;
  const friend = fl.missingFriendName ?? 'Talin';
  const clue = method === 'lookout' ? 'A flare in reply' : method === 'marked' ? 'A ribbon on the bank' : 'A lantern at dawn';
  fl.riverLeadSummary = `${clue}. ${witness.name} spotted ${friend} near ${fl.campLabel || state.colonyName}.`;
  setSpeechBubble(witness, '🏮', state.gameTime, 6, `It’s ${friend}!`);
  pushStoryAlert(state, `${friend} answered`, fl.riverLeadSummary, 'good', fl.riverLeadPos?.x, fl.riverLeadPos?.y);
  sound.play('signal');
}

// A real path in the current map is required. New walls or a moved lamp may have
// closed the route since the first sighting. No spending on an invalid request.
export function settleRiverLight(state: GameState, ending: 'welcomed' | 'trail'): boolean {
  const fl = state.firstLight;
  const watch = fl?.riverWatch;
  if (!fl?.enabled || fl.stage !== 'aftermath_open' || watch?.phase !== 'answered' || !fl.riverLeadPos) return false;
  const witness = riverWitness(state);
  if (!witness || (ending === 'welcomed' && !(state.resources.meal >= 2))) return false;
  const friend = fl.missingFriendName ?? 'Talin';
  const camp = fl.campLabel || state.colonyName;
  const pos = fl.riverLeadPos;
  const tile = state.tiles[pos.y]?.[pos.x];
  let summary: string;
  if (ending === 'welcomed') {
    if (!tile || !isTileWalkable(tile, 'colony') || tile.terrain === 'water' || (tile.fire ?? 0) > 0) return false;
    // A witness may be out chopping wood. Always enter camp first.
    const anchor = getCampAnchor(state);
    const target = nearCamp(state, witness) ? witness : anchor;
    const dest = findNearestWalkable(state, target.x, target.y, 'colony');
    if (!canColonyReach(state, witness.x, witness.y, dest.x, dest.y)) return false;
    const path = findPath(state, pos.x + 0.5, pos.y + 0.5, dest.x, dest.y, {
      faction: 'colony', maxIterations: state.width * state.height,
    });
    if (!path.length && Math.hypot(pos.x + 0.5 - dest.x, pos.y + 0.5 - dest.y) > 1) return false;
    const ally = createWayfarerPawn(state, pos.x + 0.5, pos.y + 0.5, friend);
    ally.faction = 'colony';
    introduce(state,ally);
    ally.weapon = 'fists';
    ally.backstory = 'River Medic';
    ally.skills.medical = 9;
    ally.priorities!.doctor = 1;
    ally.shirtColor = fl.campBannerColor || '#65B5CE';
    ally.path = path;
    ally.job = { type: 'move', targetId: witness.id, targetX: Math.floor(dest.x), targetY: Math.floor(dest.y),
      label: `Walking to ${camp}` };
    ally.memories = [];
    ally.thoughts = [];
    state.resources.meal -= 2;
    settleKitchen(state,0,2);
    state.pawns.push(ally);
    watch.friendId = ally.id;
    watch.welcome = 'pending';
    if (watch.seekerId) watch.reunion = 'searching';
    summary = `${witness.name} set aside two meals. ${friend}, a medic, is walking to ${camp}.`;
  } else {
    // Keep the existing scout shortcut. A map identifies a new site without
    // paying its loot, resolving its dilemma or skipping a trip.
    const site = state.worldNodes?.find(n => !n.discovered && !n.resolved && n.kind !== 'echo_city');
    if (site) site.discovered = true;
    const anchor = getCampAnchor(state);
    const route = buildShortcutTiles(state, anchor.x, anchor.y, pos.x, pos.y);
    const existing = new Set((fl.shortcutTiles ?? []).map(t => `${t.x},${t.y}`));
    const added = route.filter(t => !existing.has(`${t.x},${t.y}`));
    fl.shortcutTiles = [...(fl.shortcutTiles ?? []), ...added];
    summary = `${friend} carried news of ${camp} upriver.` +
      (site ? ` Mapped ${site.name}.` : '') +
      (added.length ? ` Trail extended by ${added.length} tiles.` : '');
  }
  watch.witnessId = witness.id;
  watch.phase = ending;
  fl.riverLeadAction = 'found';
  fl.riverLeadSummary = summary;
  if (ending === 'welcomed') {
    recordStoryEntry(state, uid('evt_invite'), `${friend} is on the way`, summary, 'info', pos.x, pos.y);
    sound.play('click');
    return true;
  }
  addPawnMemory(state, witness, { kind: 'river_light', otherName: friend,
    moodDelta: 5, durationSec: 12 * SECONDS_PER_DAY, summary });
  upsertThought(witness, 'river_reply', `${friend} made it`, 5, 240, state.gameTime);
  setSpeechBubble(witness, '🏮', state.gameTime, 5, `Safe travels, ${friend}.`);
  pushStoryAlert(state, `${friend} • ${camp}`, summary, 'good', witness.x, witness.y);
  spawnWarmSparks(state, witness.x, witness.y, fl.campBannerColor || '#fde68a');
  sound.play('good');
  return true;
}

function nearCamp(state: GameState, pawn: Pawn): boolean {
  // Suggested lamp sites can be fourteen tiles from the original clearing.
  // Use either real landmark, never a moving average of the two travelers.
  const fl = state.firstLight;
  return Math.hypot(pawn.x - (state.landing?.x ?? state.width / 2), pawn.y - (state.landing?.y ?? state.height / 2)) <= 9 ||
    (!!fl?.lampPlaced && fl.lampX !== undefined && fl.lampY !== undefined &&
      Math.hypot(pawn.x - fl.lampX - 0.5, pawn.y - fl.lampY - 0.5) <= 7);
}

function readyForWelcome(state: GameState, p: Pawn): boolean {
  if (p.dead || p.downed || p.hp <= 0 || p.bleeding > 0 || p.drafted || p.awayOnExpeditionId ||
      p.mentalBreakUntil > state.gameTime || p.carrying || p.fleeing ||
      ['sleep', 'attack', 'rescue', 'tend', 'firefight', 'social_fight', 'shelter'].includes(p.job.type)) return false;
  const t = state.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
  return !!t && t.terrain !== 'water' && (t.fire ?? 0) <= 0 && isTileWalkable(t);
}

// Close on the screen is insufficient if two pawns are separated by a wall
// or the diagonal corner of a room.
function canGreet(state: GameState, a: Pawn, b: Pawn): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > 1.65) return false;
  const ax = Math.floor(a.x), ay = Math.floor(a.y), bx = Math.floor(b.x), by = Math.floor(b.y);
  if (Math.abs(ax - bx) > 1 || Math.abs(ay - by) > 1) return false;
  return ax === bx || ay === by ||
    (isTileWalkable(state.tiles[ay][bx]) && isTileWalkable(state.tiles[by][ax]));
}

function checkRiverWelcome(state: GameState, fl: FirstLightState): void {
  const watch = fl.riverWatch;
  if (watch?.phase !== 'welcomed' || watch.welcome !== 'pending') return;
  const host = state.pawns.find(p => p.id === watch.witnessId);
  const medic = state.pawns.find(p => p.id === watch.friendId);
  if (!host || !medic || host === medic || host.dead || medic.dead ||
      host.faction !== 'colony' || medic.faction !== 'colony') {
    watch.welcome = 'missed';
    delete watch.nextApproachAt;
    fl.riverLeadSummary = 'Two meals were set aside, but the welcome never took place.';
    return;
  }
  if (!readyForWelcome(state, host) || !readyForWelcome(state, medic)) return;
  if (!nearCamp(state, host)) return;
  if (state.pawns.some(p => (p.faction === 'raider' || p.faction === 'animal') &&
      !p.dead && !p.downed && !p.fleeing && !p.awayOnExpeditionId &&
      Math.hypot(p.x - host.x, p.y - host.y) < 9)) return;
  if (getColonyIndex(state).fireTiles.some(t => Math.hypot(t.x + 0.5 - host.x, t.y + 0.5 - host.y) < 6)) return;

  const walkingIn = medic.job.type === 'move' && medic.job.targetId === host.id;
  if (!nearCamp(state, medic) || !canGreet(state, host, medic)) {
    // The host can move during the walk. Only redirect our arrival job or
    // use idle time, never cancel treatment, player orders, sleep or a haul.
    if ((!walkingIn && medic.job.type !== 'idle') || medic.food <= 14 || medic.rest <= 10 ||
        state.gameTime < (watch.nextApproachAt ?? 0)) return;
    watch.nextApproachAt = state.gameTime + 1.5;
    const x = Math.floor(host.x), y = Math.floor(host.y);
    if (walkingIn && medic.path.length && medic.job.targetX === x && medic.job.targetY === y) return;
    const path = findPath(state, medic.x, medic.y, x, y, { faction: 'colony' });
    if (!path.length) return;
    medic.path = path;
    medic.job = { type: 'move', targetId: host.id, targetX: x, targetY: y, label: `Meeting ${host.name}` };
    return;
  }

  if (host.id === watch.seekerId && refusesMeeting(state,host,medic)) {
    watch.welcome='missed';
    return;
  }
  watch.welcome = 'met';
  delete watch.nextApproachAt;
  if (walkingIn) {
    medic.path = [];
    medic.job = { type: 'idle', label: `Greeting ${host.name}` };
    medic.idleWaitUntil = state.gameTime + 2;
  }
  const camp = fl.campLabel || state.colonyName;
  const rex = getRex(state);
  const joins = rex && readyForWelcome(state, rex) && canGreet(state, rex, medic);
  const sign = watch.method === 'marked' ? 'ribbon' : watch.method === 'lookout' ? 'flare' : 'lantern';
  const eventId = 'river-welcome-'+medic.id;
  const shared = { kind: 'river_light' as const, eventId, place: camp, opinionDelta: 25, durationSec: 12 * SECONDS_PER_DAY };
  addPawnMemory(state, medic, { ...shared, otherId: host.id, otherName: host.name, moodDelta: 6,
    summary: `I followed the ${sign} to ${camp}. ${host.name} saved me a seat.` });
  addPawnMemory(state, host, { ...shared, otherId: medic.id, otherName: medic.name, moodDelta: 5,
    summary: `I shared a meal with ${medic.name} at ${camp}.${joins ? ' ' + rex.name + ' sniffed the medical bag.' : ''}` });
  upsertThought(medic, 'river_home', 'Someone kept a place for me', 6, 240, state.gameTime);
  upsertThought(host, 'river_reply', `${medic.name} made it`, 5, 240, state.gameTime);
  setSpeechBubble(host, '🏮', state.gameTime, 5, `Welcome, ${medic.name}. Sit here.`);
  setSpeechBubble(medic, '💚', state.gameTime, 5, joins ? `Just bandages, ${rex.name}!` : `I saw your ${sign}!`);
  if (joins) setSpeechBubble(rex, '🐾', state.gameTime, 4, 'Sniff, sniff…');
  fl.riverLeadSummary = `${host.name} and ${medic.name} shared their first meal at ${camp}.` +
    (joins ? ` ${rex.name} sniffed the medical bag.` : '');
  recordStoryEntry(state, eventId, `A seat for ${medic.name}`, fl.riverLeadSummary, 'good', medic.x, medic.y);
  spawnWarmSparks(state, medic.x, medic.y, fl.campBannerColor || '#fde68a');
  sound.play('signal');
}

export function skipFirstLightStory(state: GameState): void {
  const fl = state.firstLight;
  if (!fl) return;

  fl.stage = 'skipped';
  fl.enabled = false;
  fl.rexHasWrench = false;

  // Never strand a scout off-map if skipped mid-scout
  if (fl.scoutPawnId) {
    const scout = state.pawns.find((p) => p.id === fl.scoutPawnId);
    if (scout && scout.awayOnExpeditionId === 'first_light_scout') {
      scout.awayOnExpeditionId = null;
      scout.job = { type: 'idle', label: 'Back at camp' };
    }
  }

  // Let any visiting wayfarer depart cleanly
  if (fl.strangerId) {
    const stranger = state.pawns.find((p) => p.id === fl.strangerId && p.faction === 'visitor' && !p.dead);
    if (stranger && stranger.leavesAt === undefined) {
      stranger.leavesAt = state.gameTime + 2;
    }
  }
}

export function stepFirstLight(state: GameState, dt: number): void {
  const fl = state.firstLight;
  if (!fl || !fl.enabled || fl.stage === 'skipped') return;

  // Beat 1: Rex & Wrench graceful ignore path
  if (fl.stage === 'rex_wrench') {
    if (state.gameTime - fl.startedAt >= 32 || state.stats.structuresBuilt > 0) {
      fl.rexHasWrench = false;
      fl.rexOutcome = 'self_returned';
      fl.rexResolvedAt = state.gameTime;
      fl.stage = 'lamp_setup';
      fl.suggestedSpots = computeSuggestedCampSpots(state);

      const rex = getRex(state);
      const owner =
        (fl.wrenchOwnerId ? state.pawns.find((p) => p.id === fl.wrenchOwnerId && !p.dead && !p.awayOnExpeditionId) : undefined) ??
        getLivingColonists(state)[0];

      if (rex && owner) {
        rex.path = findPath(state, rex.x, rex.y, owner.x, owner.y, {
          adjacentOk: true,
          faction: 'pet',
          maxIterations: 350,
        });
        rex.job = {
          type: 'move',
          targetX: Math.floor(owner.x),
          targetY: Math.floor(owner.y),
          label: 'Dropping wrench back at camp',
        };
        setSpeechBubble(rex, '🐾', state.gameTime, 4.0, 'Dropped the wrench.');
      }
    }
    return;
  }

  // Beat 2: Lamp setup -> rain flavor + dusk/timer transition into Beat 3
  if (fl.stage === 'lamp_setup') {
    if (!fl.suggestedSpots || fl.suggestedSpots.length === 0) {
      fl.suggestedSpots = computeSuggestedCampSpots(state);
    }
    maybeReactToRain(state, fl);

    const lampTriggered =
      fl.lampPlaced &&
      (state.hour >= 17.2 || state.gameTime >= (fl.lampLitAt ?? fl.startedAt) + 28);
    const naturalDuskFallback = state.gameTime >= fl.startedAt + 115;

    if (lampTriggered || naturalDuskFallback) {
      enterSignalReplyStage(state, fl);
    }
    return;
  }

  // Beat 3: Signal reply across the trees -> advance smoothly to Beat 4
  if (fl.stage === 'signal_reply') {
    if (
      fl.replyBlinkAt !== undefined &&
      state.gameTime >= fl.replyBlinkAt &&
      state.gameTime - dt < fl.replyBlinkAt &&
      fl.signalEdgeX !== undefined &&
      fl.signalEdgeY !== undefined
    ) {
      spawnWarmSparks(state, fl.signalEdgeX + 0.5, fl.signalEdgeY + 0.5, '#fde047', 6);
    }

    const echoedAndReplied =
      (fl.replyEchoedCount ?? 0) >= 1 &&
      fl.replyBlinkAt !== undefined &&
      state.gameTime >= fl.replyBlinkAt + 2.5;
    const watchedTimeout =
      fl.signalTriggeredAt !== undefined && state.gameTime >= fl.signalTriggeredAt + 22;

    if (echoedAndReplied || watchedTimeout) {
      enterStrangerChoiceStage(state, fl);
    }
    return;
  }

  // Beat 4: Stranger arrives, performs helpful deed, and resolves scout return
  if (fl.stage === 'stranger_choice') {
    if (!fl.strangerHelpfulDeedDone && fl.strangerId) {
      const stranger = state.pawns.find((p) => p.id === fl.strangerId && !p.dead);
      if (stranger) {
        const anchor = getCampAnchor(state);
        const dist = Math.hypot(stranger.x - anchor.x, stranger.y - anchor.y);
        const arrivedOrTimed =
          dist <= 4.5 ||
          (fl.signalTriggeredAt !== undefined && state.gameTime >= fl.signalTriggeredAt + 42);
        if (arrivedOrTimed) {
          performStrangerHelpfulDeed(state, fl, stranger);
        }
      }
    }

    // Scout homecoming after 24s
    if (
      fl.choiceMade === 'send_scout' &&
      !fl.scoutReturned &&
      fl.scoutReturnsAt !== undefined &&
      state.gameTime >= fl.scoutReturnsAt
    ) {
      const anchor = getCampAnchor(state);
      const edgeX = fl.signalEdgeX ?? 2;
      const edgeY = fl.signalEdgeY ?? Math.floor(state.height / 2);
      const returnSpawn = findReachableEdgeSpawn(state, fl.signalDirection ?? 'W', anchor.x, anchor.y);

      const scout = fl.scoutPawnId
        ? state.pawns.find((p) => p.id === fl.scoutPawnId)
        : undefined;

      const homecomingId = uid('fl_alert');
      fl.shortcutTiles = buildShortcutTiles(state, anchor.x, anchor.y, edgeX, edgeY);

      if (scout && !scout.dead) {
        scout.awayOnExpeditionId = null;
        scout.x = returnSpawn.x;
        scout.y = returnSpawn.y;
        scout.food = Math.max(scout.food, 55);
        scout.rest = Math.max(scout.rest, 55);
        if (scout.lifeStats) {
          scout.lifeStats.expeditionsReturned += 1;
        }
        const homeDest = findNearestWalkable(state, anchor.x, anchor.y, 'colony');
        scout.path = findPath(state, scout.x, scout.y, homeDest.x, homeDest.y, {
          faction: 'colony',
          maxIterations: 1200,
        });
        scout.job = {
          type: 'move',
          targetX: Math.floor(homeDest.x),
          targetY: Math.floor(homeDest.y),
          label: 'Returning along cleared shortcut',
        };
        setSpeechBubble(
          scout,
          '🧭',
          state.gameTime,
          6.5,
          'Blazed a faster trail back — saw a glint near the river.'
        );
        addPawnMemory(state, scout, {
          eventId: homecomingId,
          kind: 'expedition',
          otherName: fl.strangerName ?? 'Wayfarer',
          moodDelta: 8,
          opinionDelta: 0,
          summary: `Scouted the treeline with ${fl.strangerName ?? 'the wayfarer'} and cleared a camp shortcut.`,
        });
        upsertThought(scout, 'first_light_homecoming', 'Blazed a shortcut home', 8, 300, state.gameTime);

        // Homecoming celebration: Rex sprints if alive & reachable, else a colonist waves
        const rex = getRex(state);
        if (rex && !rex.downed && canColonyReach(state, rex.x, rex.y, scout.x, scout.y, true)) {
          rex.path = findPath(state, rex.x, rex.y, scout.x, scout.y, {
            adjacentOk: true,
            faction: 'pet',
            maxIterations: 900,
          });
          rex.job = {
            type: 'move',
            targetX: Math.floor(scout.x),
            targetY: Math.floor(scout.y),
            label: `Sprinting to greet ${scout.name}!`,
          };
          setSpeechBubble(rex, '🐾', state.gameTime, 5.0, 'Welcome back!');
          adjustRelation(state, scout.id, rex.id, 12, true);
          sound.play('bark');
        } else {
          const greeter = getLivingColonists(state).find((p) => p.id !== scout.id);
          if (greeter) {
            setSpeechBubble(greeter, '👋', state.gameTime, 5.0, `Welcome back, ${scout.name}!`);
            adjustRelation(state, scout.id, greeter.id, 10, true);
          }
          sound.play('good');
        }
      }

      fl.scoutReturned = true;
      fl.homecomingCelebrated = true;
      fl.riverLeadPos = computeRiverLeadPos(state, fl);
      fl.riverLeadSummary = `${scout?.name ?? 'Your scout'} returned with a ${fl.shortcutTiles.length}-tile shortcut (+22% trail speed) and spotted a faint lantern near the river.`;
      fl.stage = 'aftermath_open';

      pushStoryAlert(
        state,
        `${scout?.name ?? 'Scout'} Returned With a Shortcut!`,
        fl.riverLeadSummary,
        'good',
        returnSpawn.x,
        returnSpawn.y,
        homecomingId
      );
    }
    return;
  }

  // Beat 5: Aftermath open — gentle drifting river lantern glint & upriver follow-up
  if (fl.stage === 'aftermath_open') {
    if (!fl.riverLeadPos) {
      fl.riverLeadPos = computeRiverLeadPos(state, fl);
    }
    checkRiverReply(state, fl);
    checkRiverWelcome(state, fl);
    checkReunion(state, fl);
    checkUpriverFollowUp(state, fl);
    if (fl.riverLeadAction === 'found') return;
    if (Math.random() < dt * 0.45 && state.particles.length < 70) {
      state.particles.push({
        x: fl.riverLeadPos.x + 0.5 + (Math.random() - 0.5) * 0.6,
        y: fl.riverLeadPos.y + 0.5 + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -0.25 - Math.random() * 0.2,
        life: 0.9,
        maxLife: 0.9,
        size: 2.0,
        color: '#fde68a',
      });
    }
  }
}

function refusesMeeting(s: GameState, a: Pawn, b: Pawn) {
  return getRelation(s,a.id,b.id).opinion <= -30 || getRelation(s,b.id,a.id).opinion <= -30;
}

// The person who found the signal may not be the person who came looking.
function checkReunion(s: GameState, fl: FirstLightState) {
  const w = fl.riverWatch;
  if (!w || (w.reunion !== 'searching' && w.reunion !== 'met' && w.reunion !== 'letter')) return;
  const seeker = s.pawns.find(p=>p.id===w.seekerId && p.faction==='colony');
  if (!seeker) return;
  if (w.reunion === 'letter') {
    if (fl.upriverReport && readyForWelcome(s,seeker) &&
        !seeker.memories?.some(m=>m.eventId==='river-letter-'+seeker.id)) {
      addPawnMemory(s,seeker,{kind:'river_light',eventId:'river-letter-'+seeker.id,
        otherName:fl.missingFriendName, moodDelta:4,summary:'News from upriver. '+fl.upriverReport.summary,
        durationSec:12*SECONDS_PER_DAY});
    }
    return;
  }
  const medic = s.pawns.find(p=>p.id===w.friendId && p.faction==='colony');
  if (!medic || medic===seeker) return;
  const event = 'river-reunion-'+medic.id;
  if (seeker.dead || medic.dead) {
    const [left,gone] = seeker.dead ? [medic,seeker] : [seeker,medic];
    if (!left.dead && (gone.awayOnExpeditionId || !readyForWelcome(s,left) || !nearCamp(s,left))) return;
    w.reunion='lost';
    if (!left.dead) addPawnMemory(s,left,{kind:'river_light',eventId:event+'-lost',otherId:gone.id,
      otherName:gone.name,summary:'I heard at camp that '+gone.name+' was gone.',moodDelta:-5,durationSec:12*SECONDS_PER_DAY});
    return;
  }
  if (w.reunion==='met' || (w.nextMeetingAt??0)>s.gameTime || !readyForWelcome(s,seeker) || !readyForWelcome(s,medic)) return;
  if (!nearCamp(s,medic) || s.pawns.some(p=>(p.faction==='raider'||p.faction==='animal') &&
    !p.dead && !p.downed && !p.fleeing) || getColonyIndex(s).fireTiles.length) return;
  if (!canGreet(s,seeker,medic)) {
    if (seeker.job.type!=='idle' || seeker.food<20 || seeker.rest<15) return;
    w.nextMeetingAt=s.gameTime+1;
    const x=Math.floor(medic.x), y=Math.floor(medic.y);
    const path=findPath(s,seeker.x,seeker.y,x,y,{faction:'colony',adjacentOk:true});
    if (path.length) {
      seeker.path=path;
      seeker.job={type:'move',targetId:medic.id,targetX:x,targetY:y,label:'Looking for '+medic.name};
    }
    return;
  }
  const refused=refusesMeeting(s,seeker,medic);
  if (!refused && w.witnessId===seeker.id && w.welcome==='pending') return;
  w.reunion=refused ? 'declined' : 'met';
  const change=refused || (w.welcome==='met' && w.witnessId===seeker.id) ? 0 : 25;
  remember(s,seeker,medic,event,refused ? 'I saw '+medic.name+' but we kept our distance.' :
    'I found '+medic.name+' after searching along the river.',change);
  remember(s,medic,seeker,event,refused ? 'We need time apart, '+seeker.name+'.' :
    seeker.name+' came all this way looking for me.',change);
  setSpeechBubble(seeker,'🏮',s.gameTime,5,refused?'I need time.':'I found you!');
  setSpeechBubble(medic,'💚',s.gameTime,5,refused?'I understand.':'You came for me!');
  const note=refused ? 'They decided to keep their distance.' : 'They found each other at camp.';
  pushStoryAlert(s,seeker.name+' & '+medic.name,note,'info',seeker.x,seeker.y);
}

export function answerReunion(s:GameState, rounds:boolean) {
  const w=s.firstLight?.riverWatch;
  if (w?.reunion!=='met') return false;
  const seeker=s.pawns.find(p=>p.id===w.seekerId), medic=s.pawns.find(p=>p.id===w.friendId);
  if (!seeker || !medic || seeker.dead || medic.dead || (rounds && (!readyForWelcome(s,seeker) ||
      !readyForWelcome(s,medic) || refusesMeeting(s,seeker,medic)))) return false;
  w.reunion=rounds?'paired':'space';
  if (rounds) for (const p of [seeker,medic]) {
    p.roles.doctor=true;
    if (p.priorities) p.priorities.doctor=1;
  }
  for (const [a,b] of [[seeker,medic],[medic,seeker]]) remember(s,a,b,'river-rounds-'+medic.id,
    rounds?'I agreed to help '+b.name+' on medical rounds.':'I gave '+b.name+' some space.',rounds?3:0);
  return true;
}

function checkUpriverFollowUp(state: GameState, fl: FirstLightState): void {
  const watch = fl.riverWatch;
  if (!watch || watch.phase !== 'trail' || fl.upriverReport) return;

  const minDay = (fl.choiceDay ?? 1) + 2;
  const readyByDay = state.day >= minDay;
  const readyByTime = state.gameTime >= watch.replyAt + 95;
  if (!readyByDay && !readyByTime) return;

  const friendName = fl.missingFriendName ?? 'Talin';
  const echo = state.echoColonies?.[0];

  if (echo) {
    if (echo.status === 'abandoned' || echo.population === 0) {
      const sp = echo.stockpile;
      const stockParts: string[] = [];
      if ((sp?.wood ?? 0) > 0) stockParts.push(`${sp!.wood} Wood`);
      if ((sp?.steel ?? 0) > 0) stockParts.push(`${sp!.steel} Steel`);
      if ((sp?.meal ?? 0) > 0) stockParts.push(`${sp!.meal} Meals`);
      const stockSummary =
        stockParts.length > 0
          ? `Leftover stockpile found: ${stockParts.join(', ')}.`
          : 'Leftover crates were empty, only weathered frames remain.';
      const pennantLabel = echo.campLabel || echo.name;
      const summary = `${friendName} found ${echo.name} abandoned upriver — their old "${pennantLabel}" pennant still hangs there. ${stockSummary}`;

      fl.upriverReport = {
        day: state.day,
        echoName: echo.name,
        summary,
        foundPennant: pennantLabel,
        foundBannerColor: echo.campBannerColor,
      };
    } else {
      const campSuffix = echo.campLabel ? ` ("${echo.campLabel}")` : '';
      const crewText = echo.leaderName
        ? `${echo.leaderName} and ${echo.population} settlers`
        : `${echo.population} settlers`;
      const summary = `Reached ${echo.name}${campSuffix} upriver — ${crewText} still hold the camp.`;

      fl.upriverReport = {
        day: state.day,
        echoName: echo.name,
        summary,
        foundPennant: echo.campLabel,
        foundBannerColor: echo.campBannerColor,
      };
    }
  } else {
    state.resources.wood = (state.resources.wood ?? 0) + 12;
    state.resources.medicine = (state.resources.medicine ?? 0) + 2;
    const summary = `${friendName} charted a real upriver supply trail past the bend and stashed +12 Wood and +2 Medicine for camp.`;

    fl.upriverReport = {
      day: state.day,
      echoName: 'Upriver Bend',
      summary,
    };
  }

  fl.riverLeadSummary = fl.upriverReport.summary;
  if (watch.seekerId) watch.reunion = 'letter';

  const witness = state.pawns.find(p => p.id===watch.seekerId && readyForWelcome(state,p)) ?? riverWitness(state);
  if (witness) {
    setSpeechBubble(witness, '✉️', state.gameTime, 5.5, `Word from ${friendName}!`);
    addPawnMemory(state, witness, {
      kind: 'river_light',
      eventId: 'river-letter-'+witness.id,
      place: fl.upriverReport.echoName,
      otherName: friendName,
      moodDelta: 4,
      opinionDelta: 0,
      durationSec: 12 * SECONDS_PER_DAY,
      summary: fl.upriverReport.summary,
    });
  }

  pushStoryAlert(
    state,
    `Upriver Report: ${fl.upriverReport.echoName}`,
    fl.upriverReport.summary,
    'good',
    fl.riverLeadPos?.x,
    fl.riverLeadPos?.y
  );
  sound.play('good');
}

/**
 * Records a warm personal memory when a welcomed River Medic treats the colonist
 * who originally welcomed them (witnessId or strangerId) via the real medical system.
 */
export function maybeRecordRiverMedicTreatmentMemory(
  state: GameState,
  doctor: Pawn,
  patient: Pawn
): boolean {
  const fl = state.firstLight;
  if (!fl?.enabled || fl.riverWatch?.phase !== 'welcomed') return false;
  if (fl.riverWatch.welcome && fl.riverWatch.welcome !== 'met') return false;
  if (!fl.riverWatch.friendId || doctor.id !== fl.riverWatch.friendId) return false;

  const isWelcomer =
    patient.id === fl.riverWatch.witnessId ||
    (fl.strangerId !== undefined && patient.id === fl.strangerId);
  if (!isWelcomer) return false;

  const alreadyRecorded = doctor.memories?.some(
    (m) =>
      m.kind === 'river_light' &&
      m.otherId === patient.id &&
      m.summary.includes(`Treated my welcomer ${patient.name}`)
  );
  if (alreadyRecorded) return false;

  const camp = fl.campLabel || state.colonyName;
  const evtId = uid('evt_river_treat');
  addPawnMemory(state, doctor, {
    kind: 'river_light',
    eventId: evtId,
    place: camp,
    otherId: patient.id,
    otherName: patient.name,
    moodDelta: 8,
    opinionDelta: 12,
    durationSec: 12 * SECONDS_PER_DAY,
    summary: `Treated my welcomer ${patient.name} at ${camp}.`,
  });
  addPawnMemory(state, patient, {
    kind: 'river_light',
    eventId: evtId,
    place: camp,
    otherId: doctor.id,
    otherName: doctor.name,
    moodDelta: 8,
    opinionDelta: 10,
    durationSec: 12 * SECONDS_PER_DAY,
    summary: `${doctor.name} tended my wounds — glad we kept a light on by the river.`,
  });
  upsertThought(
    doctor,
    `treated_welcomer_${patient.id}`,
    `Treated my welcomer ${patient.name}`,
    8,
    280,
    state.gameTime
  );
  setSpeechBubble(doctor, '💚', state.gameTime, 5.0, `Got you covered, ${patient.name}.`);
  return true;
}

