import { getActiveObjective } from '../src/game/activeObjective';
import { planAction, planFacts, stepProjects } from '../src/game/ai/projects';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { SCENARIOS, TREE_WOOD } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, getStartingResources } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';

export function runEntryTests() {
  let assertions = 0;
  const check = (value: unknown, message: string) => {
    if (!value) throw Error(message);
    assertions++;
  };
  for (const {id} of SCENARIOS) {
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      for (const difficulty of ['chill', 'classic', 'merciless'] as const) {
        const expected = getStartingResources(id, biome, difficulty);
        const actual = createInitialGameState('Cargo', biome, difficulty, id);
        check(JSON.stringify(expected) === JSON.stringify(actual.resources), [biome, difficulty, id].join(' '));
      }
    }
  }

  const ridge = createInitialGameState('Ridge','tundra','chill','lost_tribe',undefined,[],false,false,true);
  const camp = getColonyIndex(ridge).structureTiles.campfire![0];
  const lina = ridge.pawns.find(p => p.name === 'Lina')!;
  const tick = () => { ridge.gameTime++; stepProjects(ridge); };
  const move = (outside: boolean) => {
    lina.x = camp.x + .5 + (outside ? 9 : 1);
    lina.y = camp.y + .5;
  };
  move(true);
  tick(); tick();
  const dorm = ridge.autonomy!.projects[0];
  const facts = () => planFacts(ridge, dorm);
  const approve = () => planAction(ridge, dorm.id, dorm.version, 'approve');
  check(facts().beds === 3 && facts().stillNeeded === 2 && facts().users.length === 0,
    'Show three bunks for five without inventing assignments');
  check(facts().coldPawn === lina && facts().fire === camp, 'Warmth actions point at the right resident and fire');
  const startingWood = ridge.resources.wood;
  approve();
  check(!dorm.paid && !dorm.permissionId && ridge.resources.wood === startingWood, 'Blocked tap cannot authorize spending');
  const fire = camp.structure;
  camp.structure = undefined;
  markGridDirty(ridge);
  check(!facts().fire && facts().canBuildFire, 'Can build a replacement fire');
  ridge.resources.wood = 0;
  check(!facts().canBuildFire, 'No false promise of an unaffordable fire');
  ridge.resources.wood = startingWood;
  camp.structure = fire;
  markGridDirty(ridge);
  move(false); tick();
  check(dorm.status === 'proposed' && !dorm.paid && !dorm.permissionId, 'Ask again after warming up');
  approve();
  const paidWood = startingWood - dorm.cost.wood;
  check(dorm.paid && ridge.resources.wood === paidWood, 'One warm approval pays the invoice');
  move(true); tick(); move(false); tick();
  check(!dorm.blocked && dorm.paid && ridge.resources.wood === paidWood, 'Rewarming never pays twice');
  ridge.pawns.push({...lina, id:'later-arrival',name:'Mae'});
  check(facts().stillNeeded === 3 && facts().users.length === 0, 'New arrivals increase the deficit');
  check(getActiveObjective(ridge) === 'Crew dorm · 0/18', 'New work has one construction objective');

  const state = createInitialGameState('Bay','temperate','chill','crashlanded',undefined,[],false,false,true);
  const run = (seconds: number) => {
    for (let i=0; i<seconds*20; i++) stepSimulation(state,.05);
  };
  run(2);
  const p = state.autonomy!.projects[0];
  planAction(state,p.id,p.version,'approve');
  const point = p.trees[0];
  const tree = state.tiles[point.y][point.x];
  const before = planFacts(state,p);
  check(before.incoming === TREE_WOOD && before.stock === 130 && before.remaining === 13, 'Initial timber quote');
  // Between a job settling and the next project tick a felled tree is still in the plan.
  tree.natural = 'none';
  state.resources.wood += TREE_WOOD;
  check(planFacts(state,p).incoming === 0 && planFacts(state,p).remaining === 13, 'Never count timber twice');
  tree.natural = 'tree';
  state.resources.wood -= TREE_WOOD;
  run(55);
  const receipt = planFacts(state,p);
  check(receipt.incoming === TREE_WOOD && receipt.stock === 130 && receipt.remaining === 13, 'Final receipt');
  check(p.paid && p.trust === 4 && p.completed === 18, 'Finished, trusted once');
  const alert = state.alerts.find(a => a.projectId === p.id);
  check(alert && alert.actorId === p.proposerId, 'Results carry stable actor and project identity');
  state.speed = 0; state.pauseReason = 'modal'; state.lastActiveSpeed = 2;
  check(saveGame(state).ok && state.speed === 0, 'Saving must not unpause an open sheet');
  const restored = loadSaveSlot(state.colonyId!)!;
  check(restored.speed === 2 && !restored.pauseReason, 'Resume original speed after a menu save');
  const history = restored.eventHistory?.find(e => e.id === alert?.id);
  check(history?.actorId === p.proposerId && history?.projectId === p.id, 'History link survives reload');
  const record = restored.autonomy!.projects.find(item => item.id === p.id)!;
  restored.resources.wood += 40;
  check(planFacts(restored,record).remaining === 13, 'Other stock changes do not rewrite a receipt');
  deleteSaveSlot(state.colonyId!);
  return {assertions, detail:'Cargo across 36 starts, cold recovery, arrivals, project receipts, event identity and modal saves'};
}
