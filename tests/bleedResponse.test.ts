import { startHandsFree, endHandsFree } from '../src/game/ai/living';
import {
  activeMedic,
  assessRescue,
  checkApproach,
  coordinateAid,
  dispatch,
  pressureRate,
} from '../src/game/ai/rescue';
import { getCriticalTriageStatus, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { WEAPONS } from '../src/game/constants';
import type { GameState, Pawn } from '../src/game/types';

function camp(count: number, mandate = true) {
  const s = createInitialGameState(
    'Pressure',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false
  );
  s.pawns = s.pawns.slice(0, count);
  s.speed = 1;
  s.simulation = { rng: 981, sequence: 0, remainder: 0 };
  s.nextEventAt = 10000;
  s.resources.medicine = 1;
  for (const row of s.tiles)
    for (const t of row)
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
      });
  markGridDirty(s);
  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 15.5 + i,
      y: 15.5,
      downed: false,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      path: [],
      job: { type: 'idle', label: 'Ready' },
      mentalBreakUntil: 0,
      drafted: false,
      food: 95,
      rest: 95,
      carrying: null,
    });
    p.roles.doctor = true;
    p.priorities!.doctor = 1;
    p.skills.medical = 5;
  }
  if (mandate) startHandsFree(s);
  return s;
}
function advance(s: GameState, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) stepSimulation(s, 1 / 30);
}
export function runBleedResponseTests() {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw Error(msg);
    assertions++;
  };
  {
    const s = camp(1),
      p = s.pawns[0];
    p.bleeding = 0.32;
    p.hp = 67;
    advance(s, 1);
    check(
      p.job.label.includes('Binding') && !p.path.length && p.bleeding > 0 && p.hp < 67,
      'Solo survivor never starts a physical dressing'
    );
    advance(s, 6);
    check(
      p.bleeding === 0 && p.hp < 67 && s.resources.medicine === 1 && !p.lifeStats?.patientsTended,
      'Solo binding supplied free HP, supplies or credit'
    );
  }
  {
    const s = camp(2),
      [patient, medic] = s.pawns;
    Object.assign(patient, { hp: 2.2, bleeding: 1, downed: true });
    coordinateAid(s);
    check(activeMedic(s, patient) === medic, 'Direct pressure can buy time but the medic refused');
    advance(s, 1);
    check(
      patient.downed && patient.bleeding === 1 && patient.hp < 2.2 && patient.hp > 1.25,
      'Stabilization must need actual contact and time'
    );
    const status = getCriticalTriageStatus(s);
    check(
      status?.triageReason?.includes('Direct pressure') && status.rescuerId === medic.id &&
      status.bloodSeconds > patient.hp / patient.bleeding,
      'Emergency card missed hands-on compression'
    );
    advance(s, 4);
    check(
      !patient.dead && !patient.downed && !patient.bleeding && s.resources.medicine === 1,
      'Safe last-second rescue failed'
    );
  }
  {
    const s = camp(1, false),
      p = s.pawns[0];
    p.bleeding = 0.32;
    advance(s, 7);
    check(p.bleeding === 0.32 && !p.job.label.includes('Binding'), 'Manual game gained hands-free care');
    p.hp = 20;
    startHandsFree(s);
    advance(s, 1);
    check(p.job.label.includes('Binding'), 'No field dressing after delegation');
    const status = getCriticalTriageStatus(s);
    check(
      status?.phase === 'Treating' && status.triageReason === p.job.label && !status.rescuerId &&
      !status.noSafeRescuerReason && (status.etaSec ?? 0) > 0,
      'Self-binding shown as waiting or credited to a nonexistent medic'
    );
    advance(s, 1);
    check((getCriticalTriageStatus(s)?.etaSec ?? 99) < (status?.etaSec ?? 0), 'Stale self-binding ETA');
    endHandsFree(s);
    check(getCriticalTriageStatus(s)?.phase === 'Waiting', 'Stale delegated care after takeover');
    advance(s, 6);
    check(!p.job.label.includes('Binding') && p.bleeding === 0.32, 'Takeover left a self-care order running');
  }
  {
    const s = camp(1),
      p = s.pawns[0];
    p.bleeding = 0.32;
    p.drafted = true;
    p.path = [{ x: 16.5, y: 15.5 }];
    p.job = { type: 'move', targetX: 16, targetY: 15, label: 'Line Formation' };
    advance(s, 6);
    check(p.drafted && p.x === 16.5 && p.bleeding === 0.32, 'Manual movement was replaced');
    p.drafted = false;
    p.downed = true;
    p.hp = 10;
    advance(s, 6);
    check(p.downed && p.bleeding === 0.32 && p.hp < 10, 'A fallen patient treated themselves');
  }
  {
    const s = camp(2),
      [patient, medic] = s.pawns;
    Object.assign(patient, { hp: 2.2, bleeding: 1, downed: true });
    medic.x = 32.5;
    coordinateAid(s);
    check(!activeMedic(s, patient), 'Compression credited for a distant doctor');
    advance(s, 3);
    check(patient.dead && s.resources.medicine === 1, 'Unreachable patient survived or medicine was spent');
  }
  {
    const s = camp(2),
      [patient, medic] = s.pawns;
    Object.assign(patient, { hp: 2.2, bleeding: 1, downed: true });
    coordinateAid(s);
    advance(s, 0.6);
    check(pressureRate(s, patient) < 1, 'No active pressure after medic arrived');
    medic.downed = true;
    check(pressureRate(s, patient) === 1, 'Fallen medic maintained pressure');
    medic.downed = false;
    medic.x += 5;
    check(pressureRate(s, patient) === 1, 'A departed medic maintained pressure from afar');
    advance(s, 3);
    check(patient.dead && s.resources.medicine === 1, 'Remote pressure concealed blood loss');
  }
  {
    const s = camp(2),
      [patient, medic] = s.pawns;
    Object.assign(patient, { hp: 2.2, bleeding: 1, downed: true });
    medic.hp = 20;
    coordinateAid(s);
    check(activeMedic(s, patient) === medic, 'A safe, stable walking survivor refused an emergency');
    advance(s, 5);
    check(
      !patient.downed && !patient.dead && !patient.bleeding && medic.hp <= 20,
      'Weakened helper got free HP'
    );
  }
  {
    const s = camp(2),
      [patient, medic] = s.pawns;
    Object.assign(patient, { hp: 2.2, bleeding: 1, downed: true });
    const h: Pawn = {
      ...structuredClone(medic),
      id: 'enemy',
      faction: 'raider',
      weapon: 'pistol',
      x: patient.x - WEAPONS.pistol.range + 0.5,
      attackCooldown: 90,
    };
    s.pawns.push(h);
    s.defense = {
      version: 1,
      started: s.gameTime,
      until: 99,
      next: 999,
      order: 'delegate',
      controlled: [medic.id],
      excluded: [],
      spent: 2,
      limit: 2,
      nextKit: 999,
      reconsider: {},
    };
    medic.drafted = true;
    medic.job = { type: 'move', label: 'Falling back to reload' };
    check(dispatch(s, patient, false, medic, true), 'Safe adjacent position overlooked during attack');
    medic.job.progress = 0.5;
    check(
      checkApproach(s, medic, patient) && pressureRate(s, patient) < 1,
      'Safe medic failed to apply pressure'
    );
    h.x += 1;
    check(
      !checkApproach(s, medic, patient) && pressureRate(s, patient) === 1,
      'Pressure continued under direct fire'
    );
    h.x -= 1;
    s.tiles[15][15].fire = 1;
    check(!checkApproach(s, medic, patient) && pressureRate(s, patient) === 1, 'Burning tile ignored');
    check(s.defense.spent === 2 && s.resources.medicine === 1, 'Compression spent medicine');
  }
  {
    const s = camp(2),
      [p, m] = s.pawns;
    Object.assign(p, { hp: 2.2, bleeding: 1, downed: true });
    m.priorities!.doctor = 0;
    check(!assessRescue(s, p, true).candidate, 'Disabled doctor forced into autonomous treatment');
    m.priorities!.doctor = 1;
    m.carrying = { type: 'wood', amount: 1 };
    check(!assessRescue(s, p, true).candidate, 'Medic dropped a carried resource');
    m.carrying = null;
    m.awayOnExpeditionId = 'at-sea';
    check(!assessRescue(s, p, true).candidate, 'Distant medic reached into camp');
  }
  return { assertions, detail: 'Blood loss, patient contact, self-binding, budgets and instructions' };
}
