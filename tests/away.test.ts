import { chooseUtilityJob } from '../src/game/ai/utility';
import {
  addAlert, addThought, commandRescuePawn, sendWorldExpedition,
  setAllDrafted, stepSimulation, toggleDraft, useFieldMedkit,
} from '../src/game/engine';
import { createColonist, createInitialGameState } from '../src/game/mapGen';
import { performSocialInteraction } from '../src/game/social/social';
import { resolveExpeditionChoice, stepExpeditions } from '../src/game/world/livingWorld';

export function runAwayTests() {
  let assertions = 0;
  function check(ok: boolean, message: string) {
    if (!ok) throw new Error(message);
    assertions++;
  }
  const s = createInitialGameState('Expedition isolation');
  s.nextEventAt = 99999;
  const [scout, local] = s.pawns.filter((p) => p.faction === 'colony');
  s.pawns = [scout, local];
  scout.skills.intellectual = 10;
  scout.hp = 70;
  scout.social = 30;
  s.resources.medicine = 3;
  check(sendWorldExpedition(s, 'node_signal_404', [scout.id]), 'Signal expedition should launch');
  const exp = s.activeExpeditions![0];
  const { food, rest, hp, job } = scout;
  setAllDrafted(s, true);
  check(local.drafted && !scout.drafted && scout.job === job, 'Draft All changed the expedition');
  toggleDraft(s, scout.id);
  check(!scout.drafted, 'Individual draft reached an absent pawn');
  check(!chooseUtilityJob(s, scout, 20, true), 'Away scout accepted a camp job');
  check(!useFieldMedkit(s, scout.id) && s.resources.medicine === 3, 'Remote medkit used camp stock');
  performSocialInteraction(s, local, scout, addThought, addAlert);
  check(scout.social === 30, 'A local chat reached an absent scout');
  local.downed = true;
  check(!commandRescuePawn(s, local.id), 'An absent scout volunteered for rescue');

  // An enemy and a passing round occupy the last known position of the sole survivor.
  const enemy = createColonist(scout.x, scout.y, 5, 'knife', new Set());
  enemy.faction = 'raider';
  enemy.attackCooldown = 0;
  s.pawns = [scout, enemy];
  s.projectiles.push({
    id: 'test_round', x: scout.x, y: scout.y, prevX: scout.x, prevY: scout.y,
    vx: 1, vy: 0, targetX: scout.x + 1, targetY: scout.y, life: 1,
    sourceFaction: 'raider', damage: 12, color: '#fff',
  });
  stepSimulation(s, 0.1);
  check(!s.gameOver && s.gameTime > 0, 'Travelers must keep the colony alive');
  check(enemy.attackCooldown === 0, 'Hostile targeted the absent scout');
  check(scout.hp === hp && s.projectiles.length === 1, 'An absent scout intercepted a bullet');
  check(scout.food === food && scout.rest === rest, 'Camp needs drained on expedition');

  s.gameTime = exp.arrivesAt + 0.1;
  stepExpeditions(s, addAlert);
  resolveExpeditionChoice(s, exp.id, 'decode');
  s.gameTime = exp.returnsAt + 0.1;
  stepExpeditions(s, addAlert);
  toggleDraft(s, scout.id);
  check(!scout.awayOnExpeditionId && scout.drafted, 'Returning scout did not rejoin the camp');
  return { assertions };
}

export { runAwayTests as runAllTests };
