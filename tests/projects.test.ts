import {
  applyToolBatch,
  getCurrentMilestone,
  getShelterStatus,
  resolveColonistSuggestion,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { focusProject, gatherWood, planAction, policyFor, requestPlan, setPolicy } from '../src/game/ai/projects';
import { deleteSaveSlot, exportSaveJson, importSaveJson, loadSaveSlot, saveNewColony } from '../src/game/storage';
import type { Goal } from '../src/game/ai/planTypes';
import type { GameState } from '../src/game/types';
import { availableForAssignment } from '../src/game/character/journey';

export function runProjectTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw new Error(message);
    assertions++;
  }
  function fresh() {
    return createInitialGameState(
      'First Roof',
      'temperate',
      'chill',
      'crashlanded',
      undefined,
      [],
      false,
      false,
      true
    );
  }
  function reload(s: GameState) {
    check(saveNewColony(s).ok, 'Save project');
    const json = exportSaveJson(s.colonyId)!;
    deleteSaveSlot(s.colonyId!);
    check(importSaveJson(json).ok, 'Import in empty slot');
    const copy = loadSaveSlot(s.colonyId!)!;
    deleteSaveSlot(s.colonyId!);
    copy.speed = 1;
    return copy;
  }
  function run(s: GameState, seconds: number) {
    for (let i = 0; i < seconds * 20; i++) stepSimulation(s, 0.05);
  }
  const plan = (s: GameState, goal: Goal = 'dorm') => s.autonomy!.projects.find((p) => p.goal === goal)!;
  const action = (s: GameState, command: Parameters<typeof planAction>[3], goal: Goal = 'dorm') => {
    const p = plan(s, goal);
    return planAction(s, p.id, p.version, command);
  };
  const marked = (s: GameState) => getColonyIndex(s).designations.chop.length;
  const blueprints = (s: GameState) => getColonyIndex(s).blueprints.length;

  let s = fresh();
  run(s, 2);
  check(plan(s).cost.wood === 139 && plan(s).trees.length === 1 && plan(s).woodLeft === 13, 'Exact quote');
  check(!marked(s) && !blueprints(s) && s.resources.wood === 130, 'Ask before acting');
  const locked = applyToolBatch(s, [plan(s).site!], { category: 'build', structure: 'solar_panel' });
  check(!locked.placed && !blueprints(s) && s.resources.wood === 130 && s.resources.steel === 80,
    'A locked Solar Panel cannot be placed or charged while planning the dorm');
  const { id, version, site } = plan(s);
  action(s, 'move');
  check(JSON.stringify(site) !== JSON.stringify(plan(s).site), 'Change the site');
  planAction(s, id, version, 'approve');
  check(!marked(s), 'Reject stale version');
  s = reload(s);
  const approved = plan(s).version;
  action(s, 'approve');
  planAction(s, id, approved, 'approve');
  check(marked(s) === 1 && s.resources.wood === 130, 'Double tap cannot pay or mark twice');
  s = reload(s);
  for (let i = 0; i < 400 && !plan(s).paid; i++) stepSimulation(s, 0.05);
  check(plan(s).paid && blueprints(s) === 18 && s.resources.wood === 13, 'Paid batch after real chop');
  s = reload(s);
  run(s, 42);
  check(
    plan(s).status === 'operational' && getShelterStatus(s).shelteredBeds === 3,
    'Enclosed, not used until rest'
  );
  check(getColonyIndex(s).structureCounts.door === 1, 'No spurious anti-trap doors');
  check(s.resources.wood === 13 && plan(s).trust === 4, 'No repeated charge or bonus');
  s = reload(s);
  run(s, 50);
  check(plan(s).status === 'used' && new Set(plan(s).usedBy).size === 3, 'Three distinct residents');
  check(
    new Set(getColonyIndex(s).structureTiles.bed!.map((t) => t.structure!.history?.firstUserId)).size === 3,
    'Three distinct bunks'
  );
  check(
    s.pawns.some((c) => c.memories?.some((m) => m.summary.includes('helped me finish') && m.opinionDelta === 5)),
    'Real coworker remembered'
  );

  s.pawns.push({ ...s.pawns[0], id: 'arrival', name: 'Raya' });
  s.research.progress.electricity = 35;
  const milestone = getCurrentMilestone(s);
  check(
    milestone.subStatus === 'Raya needs a bed' && milestone.done === 35 && milestone.total === 120,
    'Keep research visible on arrival'
  );
  s.pawns.push({ ...s.pawns[1], id: 'fourth' }, { ...s.pawns[2], id: 'fifth' });
  run(s, 1);
  check(plan(s).id !== id && !plan(s).decision && !blueprints(s) && s.resources.wood === 13,
    'Three more residents require a fresh approval, never reuse the first decision');

  s = fresh();
  run(s, 2);
  action(s, 'approve');
  plan(s).cost.wood -= 1;
  s = reload(s);
  run(s, 1);
  check(plan(s).status === 'proposed' && plan(s).cost.wood === 139 && !marked(s) && !blueprints(s),
    'An outdated price on load requires a fresh approval');

  s = fresh();
  run(s, 2);
  action(s, 'approve');
  const originalSite = plan(s).site;
  action(s, 'move');
  check(
    JSON.stringify(plan(s).site) !== JSON.stringify(originalSite) && marked(s) === 1,
    'Move during gathering, one order'
  );
  const invader = {
    ...s.pawns[0],
    id: 'threat',
    faction: 'raider' as const,
    x: 2.5,
    y: 2.5,
    job: { type: 'idle' as const, label: 'Idle' },
  };
  s.pawns.push(invader);
  run(s, 1);
  check(!marked(s) && !blueprints(s) && !!plan(s).blocked, 'Raid suspends timber and payment');
  s.pawns = s.pawns.filter((c) => c.id !== invader.id);
  s = reload(s);
  run(s, 40);
  check(
    plan(s).paid && s.resources.wood === 13 && getShelterStatus(s).shelteredBeds === 3,
    'Resume after threat, exactly one charge'
  );

  s = fresh();
  run(s, 2);
  const manualTree = plan(s).trees[0];
  applyToolBatch(s, [manualTree], { category: 'orders', action: 'chop' });
  action(s, 'approve');
  action(s, 'cancel');
  check(marked(s) === 1, 'Keep pre-existing manual chop on cancellation');

  s = fresh();
  setPolicy(s, { reserve: 30 });
  run(s, 2);
  check(plan(s).trees.length === 2 && plan(s).woodLeft === 35, 'Reserve 30');
  action(s, 'approve');
  requestPlan(s, 'desk');
  check(plan(s, 'desk').status === 'blocked', 'Unpaid claim blocks rival');
  run(s, 35);
  check(plan(s).paid && s.resources.wood === 35, 'Two trees, no extra spend');

  s = fresh();
  run(s, 2);
  s.resources.wood = 105;
  action(s, 'approve');
  check(plan(s).status === 'proposed' && plan(s).trees.length === 2 && !marked(s), 'Cost changed before approval');
  action(s, 'approve');
  s.resources.wood = 150;
  run(s, 1);
  check(marked(s) === 0 && s.resources.wood === 11, 'Alternative supply cancels excess orders');
  action(s, 'cancel');
  check(blueprints(s) === 0 && s.resources.wood === 150, 'Refund unfinished cells');
  action(s, 'cancel');
  check(s.resources.wood === 150, 'Refund once');

  s = fresh();
  for (const t of s.tiles.flat()) if (t.natural === 'tree') t.natural = 'none';
  markGridDirty(s);
  run(s, 2);
  check(plan(s).blocked?.includes('safe trees') && !marked(s), 'No safe harvest');
  check(gatherWood(s, 149).includes('safe trees') && !marked(s), 'Gather alone refuses unsafe harvest');

  s = fresh();
  run(s, 2);
  action(s, 'approve');
  action(s, 'cancel');
  run(s, 5);
  check(!marked(s) && !blueprints(s) && s.resources.wood === 130, 'Cancel before payment');
  s = fresh();
  run(s, 2);
  action(s, 'later');
  run(s, 4);
  check(plan(s).status === 'paused' && !marked(s), 'Later respects cooldown');
  action(s, 'resume');
  action(s, 'approve');
  const owner = plan(s).ownerId;
  const injured = s.pawns.find((c) => c.id === owner)!;
  injured.hp = 20;
  run(s, 1);
  check(!!plan(s).blocked && !marked(s), 'Pause for injury');
  injured.hp = injured.maxHp;
  injured.awayOnExpeditionId = 'out';
  run(s, 1);
  check(plan(s).ownerId !== owner && marked(s) === 1, 'Successor retains authorized tree');
  run(s, 45);
  check(plan(s).paid && s.resources.wood === 13, 'Continue after owner leaves');

  s = fresh();
  delete s.autonomy;
  s = reload(s);
  run(s, 4);
  check(policyFor(s).mode === 'manual' && !focusProject(s), 'Legacy manual until opt-in');
  setPolicy(s, { mode: 'ask' });
  run(s, 1);
  const at = plan(s).site!;
  gatherWood(s, 149);
  run(s, 20);
  check(s.resources.wood === 152 && !blueprints(s), 'Wood only, no purchase');
  applyToolBatch(s, [at], { category: 'prefab', prefab: 'dorm_3bed' });
  run(s, 1);
  check(plan(s).status === 'cancelled' && s.resources.wood === 13, 'Recognize manual solution');
  run(s, 35);
  check(getShelterStatus(s).shelteredBeds === 3 && s.resources.wood === 13, 'No duplicate dorm');

  s = fresh();
  s.resources.wood = 60;
  setPolicy(s, { mode: 'manual', overrides: { wood: 'delegate' } });
  run(s, 1);
  check(marked(s) === 1 && !plan(s), 'Delegate one category');
  setPolicy(s, { overrides: {} });
  check(!marked(s) && !blueprints(s), 'Revocation releases claim');
  setPolicy(s, { overrides: { wood: 'delegate' } });
  s.mayorId = s.pawns[2].id;
  run(s, 25);
  check(
    s.resources.wood === 82 && marked(s) === 0 && blueprints(s) === 0,
    'Stop at stock target despite succession'
  );

  s = fresh();
  // Isolate the paid dorm. Routine timber restocking has its own test above.
  setPolicy(s, { mode: 'delegate', woodTarget: 0 });
  for (let i = 0; i < 500 && !plan(s)?.paid; i++) stepSimulation(s, 0.05);
  check(plan(s).decision === 'delegate' && plan(s).paid, 'Mandate creates real work');
  setPolicy(s, { mode: 'manual' });
  const count = blueprints(s);
  run(s, 5);
  check(count === blueprints(s) && count > 0, `Revocation pauses paid project. ${count} -> ${blueprints(s)} status ${plan(s).status} wood ${s.resources.wood}`);
  action(s, 'takeover');
  run(s, 45);
  check(
    getShelterStatus(s).shelteredBeds === 3 && s.resources.wood === 13,
    `Take over: wood=${s.resources.wood}, beds=${getShelterStatus(s).shelteredBeds}, log=${s.autonomy?.log}`
  );

  s = fresh();
  setPolicy(s, { mode: 'manual' });
  const scientist = s.pawns[1];
  s.pendingSuggestion = {
    id: 'desk',
    pawnId: scientist.id,
    pawnName: scientist.name,
    text: 'Desk',
    actionKind: 'build_desk',
    createdAt: 0,
  };
  check(resolveColonistSuggestion(s, true) && blueprints(s) === 1, 'Existing council approval makes a blueprint');
  check(
    !resolveColonistSuggestion(s, true) && s.resources.wood === 105 && s.resources.steel === 65,
    'No second charge'
  );
  run(s, 45);
  check(plan(s, 'desk').status === 'used' && s.research.progress.electricity > 0, 'Real research, real points');
  s.storyPrototypes = {
    enabled: true,
    offBeatSignal: { stage: 'scouting', scoutId: scientist.id },
  } as GameState['storyPrototypes'];
  check(!availableForAssignment(s, scientist), 'No second mission for a river scout');
  return {
    assertions,
    detail: 'First Roof · 139 wood · 3 sleepers · 1 door · reload, reserve, delegation, takeover, desk use',
  };
}
