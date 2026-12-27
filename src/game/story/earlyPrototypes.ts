import { isAtCamp } from '../character/journey';
import { findPath, isTileWalkable } from '../pathfinding';
import { addPawnMemory, adjustRelation, getRelation, setSpeechBubble } from '../social/social';
import { sound } from '../sound';
import type {
  BedJacketPrototypeState,
  GameAlert,
  GameState,
  OffBeatSignalPrototypeState,
  Pawn,
  Tile,
} from '../types';

const BED_JACKET_DURATION_SEC = 180;
const SIGNAL_DURATION_SEC = 240;
const SIGNAL_SCOUT_DURATION_SEC = 45;
const SIGNAL_SCOUT_REST_COST = 12;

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

function recordPrototypeChronicle(
  state: GameState,
  eventId: string,
  title: string,
  detail: string,
  severity: GameAlert['severity'],
  actorIds?: string[],
  focusX?: number,
  focusY?: number,
  pushAlert = true
): void {
  if (pushAlert) {
    state.alerts.unshift({
      id: eventId,
      title,
      detail,
      severity,
      createdAt: state.gameTime,
      focusX,
      focusY,
    });
    if (state.alerts.length > 10) state.alerts.length = 10;
  }

  if (!state.eventHistory) state.eventHistory = [];
  state.eventHistory.unshift({
    id: eventId,
    day: state.day,
    hour: state.hour,
    severity,
    title,
    detail,
    ...(actorIds && actorIds.length > 0 ? { actorIds } : {}),
    focusX,
    focusY,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;

  if (!state.eventLog) state.eventLog = [];
  const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((state.hour % 1) * 60)).padStart(2, '0');
  state.eventLog.unshift(`D${state.day} ${hh}:${mm} — ${title}: ${detail}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;
}

function isBuiltBedTile(tile: Tile | undefined): tile is Tile {
  return Boolean(
    tile?.structure &&
      (tile.structure.type === 'bed' || tile.structure.type === 'med_bed') &&
      tile.structure.hp > 0 &&
      (tile.fire ?? 0) <= 0
  );
}

function getBuiltBedTiles(state: GameState): Tile[] {
  const beds: Tile[] = [];
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const t = row[x];
      if (isBuiltBedTile(t)) beds.push(t);
    }
  }
  return beds;
}

function isBedOccupied(state: GameState, x: number, y: number): boolean {
  return state.pawns.some(
    (p) =>
      !p.dead &&
      isAtCamp(p) &&
      ((p.job.type === 'sleep' && p.job.targetX === x && p.job.targetY === y) ||
        (p.downed && Math.floor(p.x) === x && Math.floor(p.y) === y))
  );
}

function findNearestChairSpot(state: GameState, bedX: number, bedY: number): { x: number; y: number } {
  let furnitureBest: { x: number; y: number; dist: number } | null = null;
  let wallPostBest: { x: number; y: number; dist: number } | null = null;
  let walkableBest: { x: number; y: number; dist: number } | null = null;

  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = bedX + dx;
      const y = bedY + dy;
      const tile = state.tiles[y]?.[x];
      if (!tile || (tile.fire ?? 0) > 0) continue;
      const dist = Math.hypot(dx, dy);

      if (tile.structure?.type === 'table' || tile.structure?.type === 'shelf') {
        if (!furnitureBest || dist < furnitureBest.dist) {
          furnitureBest = { x, y, dist };
        }
        continue;
      }

      if (isTileWalkable(tile, 'colony') && tile.structure?.type !== 'bed' && tile.structure?.type !== 'med_bed') {
        const nearWall =
          state.tiles[y - 1]?.[x]?.structure?.type === 'wood_wall' ||
          state.tiles[y + 1]?.[x]?.structure?.type === 'wood_wall' ||
          state.tiles[y]?.[x - 1]?.structure?.type === 'wood_wall' ||
          state.tiles[y]?.[x + 1]?.structure?.type === 'wood_wall' ||
          state.tiles[y - 1]?.[x]?.structure?.type === 'stone_wall' ||
          state.tiles[y + 1]?.[x]?.structure?.type === 'stone_wall' ||
          state.tiles[y]?.[x - 1]?.structure?.type === 'stone_wall' ||
          state.tiles[y]?.[x + 1]?.structure?.type === 'stone_wall';
        if (nearWall && (!wallPostBest || dist < wallPostBest.dist)) {
          wallPostBest = { x, y, dist };
        }
        if (!walkableBest || dist < walkableBest.dist) {
          walkableBest = { x, y, dist };
        }
      }
    }
  }

  const chosen = furnitureBest ?? wallPostBest ?? walkableBest;
  return chosen ? { x: chosen.x, y: chosen.y } : { x: bedX, y: bedY };
}

function findRiverEdgeCoordinate(state: GameState, seed: number): { x: number; y: number } {
  const candidates: Array<{ x: number; y: number }> = [];
  const h = state.tiles.length;
  const w = state.tiles[0]?.length ?? state.width;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile || tile.terrain === 'water' || !isTileWalkable(tile, 'colony')) continue;
      const touchesWater =
        state.tiles[y - 1]?.[x]?.terrain === 'water' ||
        state.tiles[y + 1]?.[x]?.terrain === 'water' ||
        state.tiles[y]?.[x - 1]?.terrain === 'water' ||
        state.tiles[y]?.[x + 1]?.terrain === 'water';
      if (touchesWater) {
        candidates.push({ x, y });
      }
    }
  }

  if (candidates.length > 0) {
    const idx = Math.abs(seed) % candidates.length;
    return candidates[idx];
  }

  return {
    x: Math.max(2, Math.min(w - 3, w - 10)),
    y: Math.max(2, Math.min(h - 3, Math.floor(h / 2))),
  };
}

function isExplorerStillAway(state: GameState, explorer: Pawn | undefined): boolean {
  if (!explorer || explorer.dead) return false;
  if (explorer.awayOnExpeditionId) return true;
  return (state.activeExpeditions ?? []).some(
    (e) =>
      (e.status === 'traveling' || e.status === 'dilemma' || e.status === 'returning') &&
      e.pawnIds.includes(explorer.id)
  );
}

/**
 * Initializes opt-in Early-Game Story Prototypes state with strict feature-toggle isolation.
 */
export function initStoryPrototypes(state: GameState, enabled: boolean, seed?: number): void {
  state.storyPrototypes = {
    enabled,
    seed: seed ?? Math.floor(Math.random() * 1_000_000),
    bedJacket: null,
    offBeatSignal: null,
  };
}

/**
 * Story Director safety gate: returns true when an active crisis (critical bleeding/downed/low HP,
 * active fire, or live hostile raiders) must take priority over casual story prompts.
 */
export function hasUrgentColonyCrisis(state: GameState): boolean {
  for (const p of state.pawns) {
    if (p.dead) continue;
    if (p.faction === 'raider' && !p.downed) {
      return true;
    }
    if (p.faction === 'colony' && isAtCamp(p)) {
      if ((p.bleeding ?? 0) > 0.35 || p.downed || p.hp < 35) {
        return true;
      }
    }
  }

  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      if ((row[x]?.fire ?? 0) > 0) {
        return true;
      }
    }
  }

  return false;
}

function handleExplorerReturn(state: GameState, bj: BedJacketPrototypeState, explorer: Pawn): void {
  const placedBy = state.pawns.find((p) => p.id === bj.placedById && !p.dead);
  const occupant = bj.occupantId ? state.pawns.find((p) => p.id === bj.occupantId) : undefined;
  const actorIds = [explorer.id, bj.placedById, ...(bj.occupantId ? [bj.occupantId] : [])];

  if (bj.decision === 'yield_to_victim' || bj.stage === 'on_chair') {
    const opinion = bj.occupantId ? getRelation(state, explorer.id, bj.occupantId).opinion : 0;
    const occupantInjured = Boolean(
      occupant && (occupant.hp < occupant.maxHp || (occupant.bleeding ?? 0) > 0 || occupant.downed)
    );

    if (opinion >= 10 || occupantInjured) {
      upsertThought(
        explorer,
        'jacket_yield_warm',
        `Glad my bunk helped ${bj.occupantName ?? 'a comrade'}`,
        6,
        360,
        state.gameTime
      );
      if (placedBy) {
        upsertThought(
          placedBy,
          'jacket_yield_warm',
          `${explorer.name} was glad we shared the bunk`,
          6,
          360,
          state.gameTime
        );
        adjustRelation(state, explorer.id, placedBy.id, 8, true);
      }
      bj.outcome = `${explorer.name} returned, spotted their jacket folded neatly on the chair, and thanked ${bj.placedByName} for lending the bunk to ${bj.occupantName ?? 'someone in need'}.`;
      setSpeechBubble(explorer, '💛', state.gameTime, 5.5, 'Glad it helped.');
    } else if (opinion < 0) {
      upsertThought(
        explorer,
        'jacket_yield_guarded',
        `Found ${bj.occupantName ?? 'a rival'} in my bunk`,
        -3,
        240,
        state.gameTime
      );
      bj.outcome = `${explorer.name} returned to find their jacket set aside for ${bj.occupantName ?? 'a stranger'} and pulled it back on with a wry glare.`;
      setSpeechBubble(explorer, '😒', state.gameTime, 5, 'My bunk, huh?');
    } else {
      upsertThought(
        explorer,
        'jacket_yield_neutral',
        'My bunk helped keep camp running',
        3,
        280,
        state.gameTime
      );
      if (placedBy) {
        adjustRelation(state, explorer.id, placedBy.id, 4, true);
      }
      bj.outcome = `${explorer.name} returned, nodded at their jacket folded on the chair, and understood camp needed the bunk.`;
      setSpeechBubble(explorer, '🙂', state.gameTime, 4.5, 'Good call.');
    }

    addPawnMemory(state, explorer, {
      kind: 'reciprocity',
      eventId: bj.eventId,
      place: state.colonyName,
      otherId: bj.placedById,
      otherName: bj.placedByName,
      moodDelta: opinion < 0 && !occupantInjured ? -3 : opinion >= 10 || occupantInjured ? 6 : 3,
      opinionDelta: 0,
      durationSec: 900,
      summary: bj.outcome,
    });
  } else {
    upsertThought(
      explorer,
      'jacket_kept_ready',
      `${bj.placedByName} kept my bunk ready`,
      8,
      400,
      state.gameTime
    );
    if (placedBy) {
      adjustRelation(state, explorer.id, placedBy.id, 10, true);
    }
    bj.outcome = `${explorer.name} returned from the frontier and found their jacket waiting right where ${bj.placedByName} laid it—their bunk still ready.`;
    setSpeechBubble(explorer, '💛', state.gameTime, 5.5, 'You kept my bunk!');
    addPawnMemory(state, explorer, {
      kind: 'reciprocity',
      eventId: bj.eventId,
      place: state.colonyName,
      otherId: bj.placedById,
      otherName: bj.placedByName,
      moodDelta: 8,
      opinionDelta: 0,
      durationSec: 900,
      summary: bj.outcome,
    });
  }

  bj.stage = 'resolved';
  recordPrototypeChronicle(
    state,
    bj.eventId,
    `Jacket on Empty Bed: ${explorer.name} Returns`,
    bj.outcome,
    'good',
    actorIds,
    bj.bedX + 0.5,
    bj.bedY + 0.5
  );
  sound.play('good');
}

function stepBedJacketPrototype(state: GameState, crisis: boolean): void {
  const sp = state.storyPrototypes;
  if (!sp) return;
  const bj = sp.bedJacket;

  if (!bj) {
    if (crisis) return;

    // Need an active expedition or a colonist currently marked away on expedition
    const activeExp = (state.activeExpeditions ?? []).find(
      (e) => e.status === 'traveling' || e.status === 'dilemma' || e.status === 'returning'
    );
    const explorer =
      (activeExp
        ? state.pawns.find(
            (p) => p.faction === 'colony' && !p.dead && activeExp.pawnIds.includes(p.id)
          )
        : undefined) ??
      state.pawns.find(
        (p) => p.faction === 'colony' && !p.dead && Boolean(p.awayOnExpeditionId)
      );
    if (!explorer) return;

    // Require at least 2 built beds and at least 2 unoccupied beds (leaving >= 1 free for emergencies)
    const builtBeds = getBuiltBedTiles(state);
    if (builtBeds.length < 2) return;
    const freeBeds = builtBeds.filter((t) => !isBedOccupied(state, t.x, t.y));
    if (freeBeds.length < 2) return;

    // Find a close friend at camp (opinion >= 15, or fallback best friend when >= 2 camp colonists remain)
    const campColonists = state.pawns.filter(
      (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && p.id !== explorer.id
    );
    if (campColonists.length === 0) return;

    const scoredFriends = campColonists
      .map((p) => ({
        pawn: p,
        opinion: Math.max(
          getRelation(state, p.id, explorer.id).opinion,
          getRelation(state, explorer.id, p.id).opinion
        ),
      }))
      .sort((a, b) => b.opinion - a.opinion);

    const bestFriend = scoredFriends[0];
    if (!bestFriend) return;
    if (bestFriend.opinion < 15 && campColonists.length < 2) return;

    const friend = bestFriend.pawn;
    const chosenBed =
      freeBeds.find((t) => t.structure?.claimedBy === explorer.id) ??
      freeBeds.find((t) => t.structure?.type === 'bed') ??
      freeBeds[0];

    const eventId = `proto_jacket_d${state.day}_${Math.abs(sp.seed) % 997}`;
    const clothColor = explorer.shirtColor || friend.shirtColor || '#b45309';

    sp.bedJacket = {
      eventId,
      stage: 'on_bed',
      explorerId: explorer.id,
      explorerName: explorer.name,
      placedById: friend.id,
      placedByName: friend.name,
      clothColor,
      bedX: chosenBed.x,
      bedY: chosenBed.y,
      createdDay: state.day,
      deadlineTime: state.gameTime + BED_JACKET_DURATION_SEC,
    };

    setSpeechBubble(friend, '🧥', state.gameTime, 5.5, `Keeping ${explorer.name}'s bunk ready.`);
    recordPrototypeChronicle(
      state,
      eventId,
      `Jacket on Empty Bed`,
      `${friend.name} draped ${explorer.name}'s jacket across an empty bunk while ${explorer.name} is out on expedition.`,
      'info',
      [friend.id, explorer.id],
      chosenBed.x + 0.5,
      chosenBed.y + 0.5
    );
    return;
  }

  if (bj.stage === 'resolved' || bj.stage === 'expired') return;

  // Verify bed still exists
  const bedTile = state.tiles[bj.bedY]?.[bj.bedX];
  if (!isBuiltBedTile(bedTile)) {
    bj.stage = 'expired';
    bj.outcome = `The bunk holding ${bj.explorerName}'s jacket was dismantled.`;
    recordPrototypeChronicle(
      state,
      bj.eventId,
      `Jacket on Empty Bed: Bunk Cleared`,
      bj.outcome,
      'info',
      [bj.placedById, bj.explorerId],
      bj.bedX + 0.5,
      bj.bedY + 0.5,
      false
    );
    return;
  }

  // Emergency auto-yield: NEVER block emergency medical care if no other free bed exists
  if (bj.stage === 'on_bed' || bj.stage === 'victim_waiting') {
    const builtBeds = getBuiltBedTiles(state);
    const otherFreeBeds = builtBeds.filter(
      (t) => !(t.x === bj.bedX && t.y === bj.bedY) && !isBedOccupied(state, t.x, t.y)
    );
    const emergencyPatient = state.pawns.find(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        isAtCamp(p) &&
        (p.downed || (p.bleeding ?? 0) > 0.35 || p.hp < 50)
    );
    if ((builtBeds.length < 2 || otherFreeBeds.length === 0) && emergencyPatient) {
      bj.occupantId = bj.occupantId ?? emergencyPatient.id;
      bj.occupantName = bj.occupantName ?? emergencyPatient.name;
      resolveBedJacketChoice(state, 'yield_to_victim');
      return;
    }
  }

  // Check explorer return or death
  const explorer = state.pawns.find((p) => p.id === bj.explorerId);
  if (!explorer || explorer.dead) {
    bj.stage = 'resolved';
    bj.outcome = `${bj.explorerName} never returned; ${bj.placedByName} quietly folded the jacket away.`;
    recordPrototypeChronicle(
      state,
      bj.eventId,
      `Jacket on Empty Bed`,
      bj.outcome,
      'warn',
      [bj.placedById, bj.explorerId],
      bj.bedX + 0.5,
      bj.bedY + 0.5
    );
    return;
  }

  if (!isExplorerStillAway(state, explorer) && isAtCamp(explorer)) {
    handleExplorerReturn(state, bj, explorer);
    return;
  }

  // Transition Stage 1 -> Stage 2 ('victim_waiting') when a wounded/exhausted colonist or visitor needs rest
  if (bj.stage === 'on_bed' && !bj.decision && !crisis) {
    const woundedOrTired = state.pawns.find(
      (p) =>
        !p.dead &&
        isAtCamp(p) &&
        p.id !== bj.explorerId &&
        ((p.faction === 'colony' &&
          (p.hp < 80 || (p.bleeding ?? 0) > 0 || p.downed || p.rest < 35)) ||
          p.faction === 'visitor')
    );
    const candidate = woundedOrTired ?? state.pendingEvent?.candidate;

    if (candidate) {
      bj.stage = 'victim_waiting';
      bj.occupantId = candidate.id;
      bj.occupantName = candidate.name;
      const placedBy = state.pawns.find((p) => p.id === bj.placedById && !p.dead);
      if (placedBy) {
        setSpeechBubble(
          placedBy,
          '🛏️',
          state.gameTime,
          5.5,
          `${candidate.name} needs a bunk... move ${bj.explorerName}'s jacket?`
        );
      }
      recordPrototypeChronicle(
        state,
        bj.eventId,
        `Jacket on Empty Bed: ${candidate.name} Needs Rest`,
        `${candidate.name} needs a bunk while ${bj.explorerName}'s jacket still marks this bed. Fold it onto a chair or keep it reserved?`,
        'info',
        [bj.placedById, bj.explorerId, candidate.id],
        bj.bedX + 0.5,
        bj.bedY + 0.5
      );
      return;
    }
  }

  // Expiry without choice
  if ((bj.stage === 'on_bed' || bj.stage === 'victim_waiting') && state.gameTime >= bj.deadlineTime) {
    bj.stage = 'expired';
    bj.outcome = `Time passed without moving ${bj.explorerName}'s jacket from the bunk.`;
    recordPrototypeChronicle(
      state,
      bj.eventId,
      `Jacket on Empty Bed: Faded`,
      bj.outcome,
      'info',
      [bj.placedById, bj.explorerId],
      bj.bedX + 0.5,
      bj.bedY + 0.5,
      false
    );
  }
}

function resolveRiverSignalOutcome(
  state: GameState,
  sig: OffBeatSignalPrototypeState,
  fullScoutPayoff: boolean,
  scout?: Pawn
): void {
  if (!state.discoveryFlags) state.discoveryFlags = {};
  if (!state.worldNodes) state.worldNodes = [];

  if (sig.source === 'lost_traveler') {
    const silverGain = fullScoutPayoff ? 18 : 8;
    const medGain = fullScoutPayoff ? 3 : 1;
    state.resources.silver = (state.resources.silver ?? 0) + silverGain;
    state.resources.medicine = (state.resources.medicine ?? 0) + medGain;
    state.discoveryFlags.medicine_craft =
      state.discoveryFlags.medicine_craft ?? 'Riverbank wayfarer shared field remedy notes';

    if (fullScoutPayoff && !state.worldNodes.some((n) => n.id === 'river_traveler_camp')) {
      state.worldNodes.push({
        id: 'river_traveler_camp',
        name: 'Riverbank Wayfarer Camp',
        kind: 'signal',
        x: 38,
        y: 56,
        distanceDays: 1,
        risk: 'low',
        mysteryStage: 1,
        clueText: 'A grateful river traveler marked a dry ford and supply cache downstream.',
        discovered: true,
        resolved: false,
        rewardSummary: 'Wayfarer supplies & friendly regional intel',
      });
    }

    sig.outcome = fullScoutPayoff
      ? `${scout?.name ?? 'Your scout'} traced the off-beat reply to a lost traveler sheltering in the reeds (+${silverGain} Silver, +${medGain} Medicine).`
      : `Dawn mist parted over camp smoke by the riverbank—a lost traveler waved from the reeds and left a gratitude pack (+${silverGain} Silver, +${medGain} Medicine).`;

    if (scout) {
      upsertThought(
        scout,
        'river_signal_rescue',
        'Found a lost traveler by the river',
        6,
        360,
        state.gameTime
      );
      addPawnMemory(state, scout, {
        kind: 'river_light',
        eventId: sig.eventId,
        place: 'Riverbank',
        moodDelta: 6,
        opinionDelta: 0,
        durationSec: 900,
        summary: sig.outcome,
      });
    }
  } else {
    const steelGain = fullScoutPayoff ? 22 : 10;
    const silverGain = fullScoutPayoff ? 12 : 0;
    state.resources.steel = (state.resources.steel ?? 0) + steelGain;
    if (silverGain > 0) {
      state.resources.silver = (state.resources.silver ?? 0) + silverGain;
    }
    state.discoveryFlags.electricity =
      state.discoveryFlags.electricity ?? 'Salvaged orbital hull wiring from riverbank wreckage';

    if (fullScoutPayoff && !state.worldNodes.some((n) => n.id === 'river_hull_wreckage')) {
      state.worldNodes.push({
        id: 'river_hull_wreckage',
        name: 'Riverbank Hull Wreckage',
        kind: 'shipwreck',
        x: 72,
        y: 54,
        distanceDays: 1,
        risk: 'low',
        mysteryStage: 1,
        clueText: 'Half-buried orbital plating catching lantern glare along the river bend.',
        discovered: true,
        resolved: false,
        rewardSummary: 'Salvageable hull steel & trade scrap',
      });
    }

    sig.outcome = fullScoutPayoff
      ? `${scout?.name ?? 'Your scout'} found half-buried hull wreckage catching the lantern light along the riverbank (+${steelGain} Steel, +${silverGain} Silver).`
      : `Morning sunlight glinted off bent hull plates wedged in the riverbank—the off-beat reply was drifting wreckage (+${steelGain} Steel salvaged).`;

    if (scout) {
      upsertThought(
        scout,
        'river_signal_salvage',
        'Salvaged riverbank hull wreckage',
        4,
        300,
        state.gameTime
      );
      addPawnMemory(state, scout, {
        kind: 'river_light',
        eventId: sig.eventId,
        place: 'Riverbank',
        moodDelta: 4,
        opinionDelta: 0,
        durationSec: 900,
        summary: sig.outcome,
      });
    }
  }

  sig.stage = 'resolved';
  recordPrototypeChronicle(
    state,
    sig.eventId,
    `Off-Beat River Reply Resolved`,
    sig.outcome,
    'good',
    scout ? [scout.id] : sig.recognizedById ? [sig.recognizedById] : undefined,
    sig.sourceX + 0.5,
    sig.sourceY + 0.5
  );
  sound.play('good');
}

function stepOffBeatSignalPrototype(state: GameState, crisis: boolean): void {
  const sp = state.storyPrototypes;
  if (!sp) return;
  const sig = sp.offBeatSignal;

  if (!sig) {
    if (crisis) return;
    // Strictly requires that the player has actually placed/used the lantern
    if (state.firstLight?.lampPlaced !== true) return;
    // Only at dusk or night when river lantern reflection is visible
    if (state.hour >= 5 && state.hour < 19) return;

    const source: OffBeatSignalPrototypeState['source'] =
      Math.abs(sp.seed) % 2 === 0 ? 'lost_traveler' : 'metal_wreckage';
    const coords = findRiverEdgeCoordinate(state, sp.seed);

    const talin = state.pawns.find(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        isAtCamp(p) &&
        (p.name.toLowerCase() === 'talin' || p.id.toLowerCase().includes('talin'))
    );

    const eventId = `proto_signal_d${state.day}_${Math.abs(sp.seed) % 991}`;
    sp.offBeatSignal = {
      eventId,
      stage: 'heard',
      source,
      sourceX: coords.x,
      sourceY: coords.y,
      ...(talin ? { recognizedById: talin.id, recognizedByName: talin.name } : {}),
      createdDay: state.day,
      deadlineTime: state.gameTime + SIGNAL_DURATION_SEC,
      pulseAt: state.gameTime + 1.4,
    };

    if (talin) {
      setSpeechBubble(talin, '🏮', state.gameTime, 6, 'One beat late... I know that river cadence!');
    }

    // Subtle visual pulse + optional audio cue (sound.play respects mute & SFX volume)
    state.floatingTexts.push({
      x: coords.x + 0.5,
      y: coords.y + 0.2,
      text: '✦ Off-beat river glint',
      color: '#fde68a',
      life: 2.6,
      maxLife: 2.6,
    });
    sound.play('signal');

    recordPrototypeChronicle(
      state,
      eventId,
      `Off-Beat River Reply`,
      talin
        ? `A second glint answered your lantern from the riverbank—one beat late. ${talin.name} froze, recognizing the cadence.`
        : `A faint glint answered your lantern from the riverbank—always one beat late. Send a scout, watch at dawn, or shutter the lantern?`,
      'info',
      talin ? [talin.id] : undefined,
      coords.x + 0.5,
      coords.y + 0.5
    );
    return;
  }

  if (sig.stage === 'resolved' || sig.stage === 'expired' || sig.stage === 'shuttered') return;

  if (sig.stage === 'heard') {
    if (state.gameTime >= sig.deadlineTime) {
      sig.stage = 'expired';
      sig.outcome = 'The off-beat reply across the water faded before anyone answered.';
      recordPrototypeChronicle(
        state,
        sig.eventId,
        `Off-Beat River Reply Faded`,
        sig.outcome,
        'info',
        sig.recognizedById ? [sig.recognizedById] : undefined,
        sig.sourceX + 0.5,
        sig.sourceY + 0.5,
        false
      );
      return;
    }

    if (state.gameTime >= sig.pulseAt) {
      sig.pulseAt = state.gameTime + 6.0;
      if (state.floatingTexts.length < 18) {
        state.floatingTexts.push({
          x: sig.sourceX + 0.5,
          y: sig.sourceY + 0.2,
          text: '✦ ...1-beat reply',
          color: '#fef08a',
          life: 2.2,
          maxLife: 2.2,
        });
      }
      sound.play('signal');
    }
    return;
  }

  if (sig.stage === 'scouting') {
    if (sig.scoutReturnsAt !== undefined && state.gameTime >= sig.scoutReturnsAt) {
      const scout = sig.scoutId
        ? state.pawns.find((p) => p.id === sig.scoutId && !p.dead)
        : undefined;
      if (scout && scout.job.label === 'Scouting river signal') {
        scout.job = { type: 'idle', label: 'Idle' };
      }
      resolveRiverSignalOutcome(state, sig, true, scout);
    }
    return;
  }

  if (sig.stage === 'watching_dawn') {
    if (state.hour >= 6 && state.hour < 18) {
      resolveRiverSignalOutcome(state, sig, false);
    }
  }
}

/**
 * Advances both Early-Game Story Prototypes each simulation tick.
 * Strictly a no-op when `state.storyPrototypes?.enabled` is not true.
 */
export function stepEarlyPrototypes(state: GameState, _dt: number): void {
  if (!state.storyPrototypes?.enabled) return;
  const crisis = hasUrgentColonyCrisis(state);
  stepBedJacketPrototype(state, crisis);
  stepOffBeatSignalPrototype(state, crisis);
}

/**
 * Resolves the player's decision for Prototype 1 (Jacket on Empty Bed).
 */
export function resolveBedJacketChoice(
  state: GameState,
  choice: 'yield_to_victim' | 'keep_reserved'
): string {
  const bj = state.storyPrototypes?.bedJacket;
  if (!bj) return '';
  if (bj.stage === 'resolved' || bj.stage === 'expired') {
    return bj.outcome ?? '';
  }

  const placedBy = state.pawns.find((p) => p.id === bj.placedById && !p.dead);
  const occupant = bj.occupantId ? state.pawns.find((p) => p.id === bj.occupantId && !p.dead) : undefined;

  // Never allow reserving the last remaining bed during an emergency
  let effectiveChoice = choice;
  if (effectiveChoice === 'keep_reserved') {
    const builtBeds = getBuiltBedTiles(state);
    const otherFreeBeds = builtBeds.filter(
      (t) => !(t.x === bj.bedX && t.y === bj.bedY) && !isBedOccupied(state, t.x, t.y)
    );
    if (builtBeds.length <= 1 || (occupant && (occupant.hp < 50 || occupant.downed || (occupant.bleeding ?? 0) > 0.35) && otherFreeBeds.length === 0)) {
      effectiveChoice = 'yield_to_victim';
    }
  }

  if (effectiveChoice === 'yield_to_victim') {
    const chair = findNearestChairSpot(state, bj.bedX, bj.bedY);
    bj.chairX = chair.x;
    bj.chairY = chair.y;
    bj.stage = 'on_chair';
    bj.decision = 'yield_to_victim';

    if (occupant) {
      upsertThought(
        occupant,
        'given_warm_bed',
        'Given a bunk to recover',
        5,
        240,
        state.gameTime
      );
      occupant.comfort = Math.min(100, (occupant.comfort ?? 60) + 15);
      if (
        occupant.faction === 'colony' &&
        !occupant.downed &&
        !occupant.drafted &&
        isAtCamp(occupant)
      ) {
        const path = findPath(state, occupant.x, occupant.y, bj.bedX, bj.bedY, {
          faction: 'colony',
        });
        occupant.path = path;
        occupant.job = {
          type: 'sleep',
          targetX: bj.bedX,
          targetY: bj.bedY,
          label: path.length > 0 ? 'Walking to bed' : 'Sleeping in Bed',
        };
      }
    }

    if (placedBy) {
      setSpeechBubble(placedBy, '🧥', state.gameTime, 5, 'Folded it onto the chair.');
    }

    const msg = `Moved ${bj.explorerName}'s jacket neatly onto a nearby chair and freed the bunk${bj.occupantName ? ` for ${bj.occupantName}` : ''}.`;
    recordPrototypeChronicle(
      state,
      bj.eventId,
      `Jacket Moved to Chair`,
      msg,
      'info',
      [bj.placedById, bj.explorerId, ...(bj.occupantId ? [bj.occupantId] : [])],
      chair.x + 0.5,
      chair.y + 0.5
    );
    sound.play('click');
    return msg;
  }

  bj.decision = 'keep_reserved';
  bj.stage = 'on_bed';

  if (placedBy) {
    upsertThought(
      placedBy,
      'kept_friend_bed',
      `Kept ${bj.explorerName}'s bunk waiting`,
      3,
      240,
      state.gameTime
    );
    setSpeechBubble(placedBy, '🧥', state.gameTime, 5, `${bj.explorerName}'s bunk stays ready.`);
  }

  if (occupant) {
    upsertThought(
      occupant,
      'bed_kept_reserved',
      'Had to wait for another bunk',
      -4,
      180,
      state.gameTime
    );
  }

  const msg = `Kept ${bj.explorerName}'s jacket on the bunk until they return.`;
  recordPrototypeChronicle(
    state,
    bj.eventId,
    `Bunk Kept Reserved`,
    msg,
    'info',
    [bj.placedById, bj.explorerId, ...(bj.occupantId ? [bj.occupantId] : [])],
    bj.bedX + 0.5,
    bj.bedY + 0.5
  );
  sound.play('click');
  return msg;
}

/**
 * Resolves the player's decision for Prototype 2 (Off-Beat River Reply).
 */
export function resolveOffBeatSignalChoice(
  state: GameState,
  choice: 'send_scout' | 'watch_dawn' | 'shutter_lantern',
  scoutId?: string
): string {
  const sig = state.storyPrototypes?.offBeatSignal;
  if (!sig) return '';
  if (sig.stage !== 'heard') {
    return sig.outcome ?? '';
  }

  if (choice === 'send_scout') {
    const campAble = state.pawns.filter(
      (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
    );
    const scout =
      (scoutId ? campAble.find((p) => p.id === scoutId) : undefined) ??
      (sig.recognizedById ? campAble.find((p) => p.id === sig.recognizedById) : undefined) ??
      campAble.find((p) => !p.drafted) ??
      campAble[0];

    if (!scout) {
      return 'No able colonist is available to scout the riverbank right now.';
    }

    sig.scoutId = scout.id;
    sig.scoutReturnsAt = state.gameTime + SIGNAL_SCOUT_DURATION_SEC;
    sig.decision = 'send_scout';
    sig.stage = 'scouting';

    // Real work effort: rest cost and active scouting assignment
    scout.rest = Math.max(0, scout.rest - SIGNAL_SCOUT_REST_COST);
    scout.path = findPath(state, scout.x, scout.y, sig.sourceX, sig.sourceY, {
      adjacentOk: true,
      faction: 'colony',
    });
    scout.job = {
      type: 'move',
      targetX: sig.sourceX,
      targetY: sig.sourceY,
      label: 'Scouting river signal',
    };
    setSpeechBubble(scout, '🏮', state.gameTime, 5, 'Checking the river...');

    const msg = `${scout.name} set out toward the riverbank to trace the off-beat reply.`;
    recordPrototypeChronicle(
      state,
      sig.eventId,
      `River Scout Dispatched`,
      msg,
      'info',
      [scout.id],
      sig.sourceX + 0.5,
      sig.sourceY + 0.5
    );
    sound.play('click');
    return msg;
  }

  if (choice === 'watch_dawn') {
    sig.decision = 'watch_dawn';
    sig.stage = 'watching_dawn';
    const msg = 'Marked the riverbank bearing to inspect safely once dawn breaks.';
    recordPrototypeChronicle(
      state,
      sig.eventId,
      `River Signal Marked for Dawn`,
      msg,
      'info',
      sig.recognizedById ? [sig.recognizedById] : undefined,
      sig.sourceX + 0.5,
      sig.sourceY + 0.5
    );
    sound.play('click');
    return msg;
  }

  sig.decision = 'shutter_lantern';
  sig.stage = 'shuttered';
  sig.outcome = 'Lantern shuttered; the river fell quiet.';
  recordPrototypeChronicle(
    state,
    sig.eventId,
    `Lantern Shuttered`,
    sig.outcome,
    'info',
    sig.recognizedById ? [sig.recognizedById] : undefined,
    sig.sourceX + 0.5,
    sig.sourceY + 0.5
  );
  sound.play('click');
  return sig.outcome;
}
