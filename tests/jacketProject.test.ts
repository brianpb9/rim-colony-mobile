import { isResting, planRest } from '../src/game/character/rest';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS } from '../src/game/constants';
import { stepSimulation, triggerStorytellerEvent } from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { adjustRelation, getRelation } from '../src/game/social/social';
import { deleteSaveSlot, loadSaveSlot, saveNewColony } from '../src/game/storage';
import { resolveBedJacketChoice, stepEarlyPrototypes } from '../src/game/story/earlyPrototypes';
import type { GameState } from '../src/game/types';
import { launchExpedition, stepExpeditions } from '../src/game/world/livingWorld';

export function runJacketProjectTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }
  function reload(s: GameState) {
    check(saveNewColony(s).ok, 'Save jacket scenario');
    const reloaded = loadSaveSlot(s.colonyId!)!;
    deleteSaveSlot(s.colonyId!);
    reloaded.speed = 1;
    return reloaded;
  }
  function comeHome(s: GameState) {
    const exp = s.activeExpeditions![0];
    exp.status = 'returning';
    exp.returnsAt = s.gameTime;
    stepExpeditions(s, () => {});
    stepEarlyPrototypes(s, 0.1);
    return s.storyPrototypes!.bedJacket!;
  }

  const s = createInitialGameState(
    'Ember',
    'temperate',
    'classic',
    'crashlanded',
    undefined,
    undefined,
    false,
    true
  );
  s.speed = 1;
  s.nextEventAt = 99999;
  s.crashPods = [];
  const [lina, bram, dax] = s.pawns.filter((p) => p.faction === 'colony');
  s.pawns = [lina, bram, dax]; // Isolate the visit from random rescue openings.
  lina.name = 'Lina';
  bram.name = 'Bram';
  dax.name = 'Dax';
  adjustRelation(s, dax.id, lina.id, 50, true);
  for (const c of ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!.cells) {
    if (c.structure === 'wood_floor' || c.structure === 'stone_floor') continue;
    s.tiles[13 + c.dy][25 + c.dx].structure = { type: c.structure, hp: 90, maxHp: 90 };
  }
  s.tiles[14][28].structure!.history = {
    id: 'dax-bunk',
    builtDay: 1,
    firstUserId: dax.id,
    firstUserName: dax.name,
  };
  markGridDirty(s);
  const node = s.worldNodes![0];
  node.discovered = true;
  check(
    launchExpedition(s, node.id, [dax.id], () => {}),
    'Dax must leave the colony'
  );
  s.activeExpeditions![0].arrivesAt = s.gameTime + 999;
  stepEarlyPrototypes(s, 0.1);
  const jacket = s.storyPrototypes!.bedJacket!;
  check(
    jacket.placedById === lina.id && jacket.explorerId === dax.id && jacket.bedX === 28,
    'Choose the explorer’s actual bunk and the friend who stayed behind'
  );
  triggerStorytellerEvent(s, 'visitor');
  const visitors = s.pawns.filter((p) => p.faction === 'visitor');
  const theo = visitors[0];
  theo.name = 'Theo';
  for (const visitor of visitors) visitor.rest = 90;
  stepEarlyPrototypes(s, 0.1);
  check(jacket.stage === 'on_bed', 'A healthy passing visitor is not a patient');
  theo.hp = 65;
  theo.rest = 30;
  theo.comfort = 40;
  stepEarlyPrototypes(s, 0.1);
  check(
    jacket.stage === 'victim_waiting' && jacket.occupantId === theo.id,
    'Invite the injured visitor who actually arrived'
  );

  const kept = reload(s);
  const stale = reload(s);
  stale.pawns.find((p) => p.id === theo.id)!.dead = true;
  resolveBedJacketChoice(stale, 'yield_to_victim');
  check(!stale.storyPrototypes!.bedJacket!.decision, 'A departed guest must invalidate the invitation');

  resolveBedJacketChoice(kept, 'keep_reserved');
  const keptReturn = comeHome(kept);
  check(
    keptReturn.outcome?.includes('Lina') && keptReturn.outcome.includes('Dax') && !keptReturn.restedAt,
    'Keep branch must name the right actors without recording a guest stay'
  );
  const summary = resolveBedJacketChoice(s, 'yield_to_victim');
  check(summary.includes('foot of the bunk') && !summary.includes('chair'), 'Describe the actual jacket location');
  check(
    !isResting(theo) && theo.comfort === 40 && !theo.thoughts.some((t) => t.id === 'given_warm_bed'),
    'A reservation gives neither comfort nor a sleeping pose before arrival'
  );
  resolveBedJacketChoice(s, 'keep_reserved');
  check(jacket.decision === 'yield_to_victim', 'Second tap must not rewrite the invitation');
  const inTransit = reload(s);
  const guest = inTransit.pawns.find((p) => p.id === theo.id)!;
  const loan = inTransit.storyPrototypes!.bedJacket!;
  check(!guest.path.length && guest.job.type === 'sleep', 'Restore intent without transient path');
  const other = inTransit.pawns.find((p) => p.id === bram.id)!;
  const otherBed = planRest(inTransit, other, false);
  check(otherBed && otherBed.x !== jacket.bedX, 'Residents must respect a visitor’s bed assignment');
  let passedDoor = false;
  for (let i = 0; i < 400 && loan.restedAt === undefined; i++) {
    stepSimulation(inTransit, 0.1);
    if (Math.floor(guest.x) === 27 && Math.floor(guest.y) === 16) passedDoor = true;
  }
  check(
    passedDoor && loan.restedAt !== undefined && isResting(guest) && guest.x === 28.5 && guest.y === 14.5,
    'Guest must walk through the actual dorm door and reach the bunk after a reload'
  );
  check(
    guest.comfort === 55 && guest.thoughts.some((t) => t.id === 'given_warm_bed'),
    'Award comfort once on arrival'
  );
  const after = reload(inTransit);
  after.pawns.find((p) => p.id === theo.id)!.hp = theo.maxHp;
  const result = comeHome(after);
  check(
    result.eventId === jacket.eventId &&
      result.outcome?.includes('Dax') &&
      result.outcome.includes('Lina') &&
      result.outcome.includes('Theo') &&
      !result.outcome.includes('chair'),
    'A healed guest still mattered when the owner returned'
  );
  check(
    getRelation(after, dax.id, lina.id).opinion !== getRelation(kept, dax.id, lina.id).opinion,
    'Sharing and keeping the same bunk must change the friendship differently'
  );
  const restored = reload(after);
  stepEarlyPrototypes(restored, 0.1);
  check(
    restored.pawns.find((p) => p.id === dax.id)?.memories?.filter((m) => m.eventId === jacket.eventId).length ===
      1,
    'The named memory must belong to Dax and survive reload exactly once'
  );
  return {
    assertions,
    detail: 'Ember · Theo walks to Dax’s bunk through the door. Two outcomes for Lina after reload.',
  };
}
