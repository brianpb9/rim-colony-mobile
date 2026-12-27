import { markGridDirty } from '../src/game/colonyIndex';
import { addAlert, applyToolAtTile, stepSimulation, quickMarkNearbyResource } from '../src/game/engine';
import { createDeer, createInitialGameState } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveNewColony } from '../src/game/storage';
import { stepDeerShelter } from '../src/game/story/deerShelter';
import type { GameState } from '../src/game/types';

function setup() {
  const s = createInitialGameState('Deer test');
  s.speed = 1;
  s.day = 2;
  s.gameTime = 119.95;
  s.nextEventAt = 99999;
  s.weather = { type: 'rain', endsAt: 155 };
  s.crashPods = [];
  s.groundItems = [];
  for (const row of s.tiles) for (const t of row) {
    Object.assign(t, { structure: null, blueprint: null, terrain: 'grass', fire: 0, natural: 'none',
      designation: 'none', zone: 'none', cropGrowth: 0 });
  }
  s.tiles[10][10].structure = { type: 'campfire', hp: 70, maxHp: 70 };
  Object.assign(s.tiles[10][21], { natural: 'berry_bush', naturalHp: 60, cropGrowth: 1 });
  const pet = s.pawns.find(p => p.faction === 'pet')!;
  const owner = s.pawns.find(p => p.faction === 'colony')!;
  const deer = createDeer(19.5, 10.5);
  Object.assign(pet, { x: 11.5, y: 10.5, path: [] });
  Object.assign(owner, { x: 9.5, y: 10.5, path: [], bondedPetId: pet.id, drafted: true });
  s.pawns = [owner, pet, deer];
  markGridDirty(s);
  return {s, deer, owner, pet};
}

function roundTrip(s: GameState) {
  const saved = saveNewColony(s);
  if (!saved.ok) throw Error('Could not save deer encounter');
  const loaded = loadSaveSlot(saved.colonyId)!;
  deleteSaveSlot(saved.colonyId);
  loaded.speed = 1;
  return loaded;
}

function advance(s: GameState, stage: string) {
  for (let i = 0; i < 140 && s.deerShelter?.stage !== stage; i++) stepSimulation(s, 0.1);
}

export function runDeerShelterTests() {
  let assertions = 0;
  function check(ok: unknown, msg: string) {
    if (!ok) throw new Error('Deer shelter: ' + msg);
    assertions++;
  }
  {
    const { s, owner } = setup();
    s.weather = { type: 'clear', endsAt: 190 };
    const target = s.tiles[10][21];
    const action = {category:'orders', action:'harvest'} as const;
    const food = s.resources.raw_food;
    owner.drafted = false;
    owner.x = 20.5;
    owner.y = 10.5;
    owner.lastAiEval = s.gameTime;
    const finish = () => {
      owner.job = { type:'harvest', targetX:21, targetY:10, label:'Harvesting', progress:1.2 };
      stepSimulation(s, 0.1);
    };
    check(applyToolAtTile(s,21,10,action),'Mark a ripe bush');
    finish();
    check(s.resources.raw_food===food+5 && target.cropGrowth<0.2,'One berry harvest');
    check(!applyToolAtTile(s,21,10,action) && quickMarkNearbyResource(s,'raw_food')===0,'No instant second harvest');
    finish();
    check(s.resources.raw_food===food+5,'No stale job payout');
    target.cropGrowth=0.9;
    check(quickMarkNearbyResource(s,'raw_food')===1,'Regrowth re-enables harvest');
    target.natural='crop_rice';
    target.designation='none';
    target.cropGrowth=0.05;
    check(!applyToolAtTile(s,21,10,action),'Young rice cannot be turned into food');
    target.cropGrowth=1;
    check(applyToolAtTile(s,21,10,action),'Ripe rice can be harvested');
    finish();
    check(s.resources.raw_food===food+11,'Ripe rice gives one payout');
  }
  {
    const {s, deer, owner, pet} = setup();
    s.gameTime = 120;
    s.day = 1;
    stepDeerShelter(s, 0.1, false, addAlert);
    check(!s.deerShelter, 'No first-day interruption');
    s.day = 2;
    owner.bondedPetId = undefined;
    pet.bondedPetId = undefined;
    stepDeerShelter(s, 0.1, false, addAlert);
    check(!s.deerShelter, 'Dog must be bonded');
    owner.bondedPetId = pet.id;
    stepDeerShelter(s, 0.1, true, addAlert);
    check(!s.deerShelter, 'Never trigger under attack or in a fire');
    deer.markedForHunt = true;
    stepDeerShelter(s, 0.1, false, addAlert);
    check(!s.deerShelter, 'Do not take over existing hunts');
    deer.markedForHunt = false;
    s.weather.type = 'clear';
    stepDeerShelter(s, 0.1, false, addAlert);
    check(!s.deerShelter, 'Rain required');
    s.weather.type = 'rain';
    s.tiles[10][10].structure = null;
    markGridDirty(s);
    stepDeerShelter(s, 0.1, false, addAlert);
    check(!s.deerShelter, 'No imaginary campfire');
  }
  {
    const {s, deer, owner} = setup();
    const initialFood = s.resources.raw_food;
    stepSimulation(s, 0.1);
    check(s.deerShelter?.stage === 'approach' && deer.path.length && deer.x < 19.5, 'Approach by walking');
    check(!s.alerts.some(a => a.title.includes('went quiet')), 'Never announce before arrival');
    check(owner.drafted && !owner.path.length, 'Do not steal player control');
    const reload = roundTrip(s);
    check(!reload.pawns[2].path.length, 'Save prunes movement');
    stepSimulation(reload, 0.1);
    check(reload.deerShelter?.stage === 'approach' && reload.pawns[2].path.length, 'Rebuild approach after loading');
    advance(reload, 'waiting');
    check(reload.deerShelter?.stage === 'waiting' && reload.pawns[1].speechBubble?.icon === '🐾', 'Bonded dog notices at the hearth');
    const pos = reload.pawns[2].x;
    for (let i = 0; i < 25; i++) stepSimulation(reload, 0.1);
    check(reload.pawns[2].x === pos && reload.speed === 1, 'Waiting deer stays put, no forced pause');
    reload.weather.endsAt = reload.gameTime;
    stepSimulation(reload, 0.1);
    check(reload.deerShelter?.stage === 'trail' && reload.pawns[2].path.length, 'Walk towards existing bush when rain stops');
    const trail = roundTrip(reload);
    stepSimulation(trail, 0.1);
    check(trail.deerShelter?.stage === 'trail' && trail.pawns[2].path.length, 'Save cannot skip the trail');
    advance(trail, 'found');
    check(trail.deerShelter?.stage === 'found' && Math.floor(trail.pawns[2].x) === 21, 'Discovery after physical arrival');
    const focus = trail.eventHistory?.find(a => a.title === 'Tracks to ripe berries');
    check(focus && focus.focusX === 21.5 && focus.focusY === 10.5, 'Discovery focuses the actual bush');
    check(trail.pawns[0].memories?.some(m => m.eventId === focus?.id && m.summary.includes('Rex')), 'Owner remembers one linked event');
    check(trail.pawns.length === 3 && trail.resources.raw_food === initialFood && !trail.groundItems.length, 'No free food, items or animals');
    check(trail.tiles[10][21].designation === 'none' && applyToolAtTile(trail, 21, 10, {category:'orders', action:'harvest'}), 'Harvest remains optional');
    const done = roundTrip(trail);
    done.gameTime = 150;
    done.weather = {type: 'rain', endsAt: 185};
    stepDeerShelter(done, 0.1, false, addAlert);
    check(done.deerShelter?.stage === 'found' && done.eventHistory?.filter(a => a.title.includes('went quiet')).length === 1, 'Once per save');
  }
  {
    const {s, deer} = setup();
    advance(s, 'waiting');
    const x = deer.x;
    check(applyToolAtTile(s, Math.floor(x), Math.floor(deer.y), {category:'orders', action:'hunt'}), 'Player can hunt sheltering animal');
    stepSimulation(s, 0.1);
    check(s.deerShelter?.stage === 'fled' && deer.markedForHunt && deer.x > x, 'Deer bolts, hunt remains in force');
    s.weather.type = 'clear';
    stepSimulation(s, 0.1);
    check(!s.eventHistory?.some(a => a.title.includes('berries')), 'No berry reveal after a hunt');
  }
  {
    const {s} = setup();
    advance(s, 'waiting');
    s.weather.type = 'clear';
    stepSimulation(s, 0.1);
    s.tiles[10][21].cropGrowth = 0.1;
    stepSimulation(s, 0.1);
    check(s.deerShelter?.stage === 'lost' && !s.eventHistory?.some(a => a.title.includes('berries')), 'A harvested bush invalidates the lead');
  }
  {
    const {s, deer} = setup();
    advance(s, 'waiting');
    deer.dead = true;
    stepSimulation(s, 0.1);
    check(s.deerShelter?.stage === 'lost', 'A dead deer cannot lead anyone');
  }
  return { assertions, detail: 'Shelter, dog bond, rain, opt-in harvest, hunt, loss, save/load and map focus' };
}
export const runAllTests = runDeerShelterTests;
