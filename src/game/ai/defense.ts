import { emitLiving, handsFreeActive } from './living';
import { decisionBlocks } from './handsFree';
import { isAtCamp } from '../character/journey';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { HELMETS, HELMET_QUALITY_ARMOR_BONUS, WEAPONS } from '../constants';
import {
  addAlert,
  computeCoverBonus,
  computePawnCombatArmor,
  craftHelmet,
  equipColonistHelmet,
  equipColonistWeapon,
  getColonyPower,
  hasLineOfSight,
  spottingBonus,
  useFieldMedkit,
} from '../engine';
import { isTileWalkable } from '../pathfinding';
import type { GameState, HelmetItem, Pawn } from '../types';
import type {} from '../autoEquip';
import {
  getPendingWeaponOrderReservedResources,
  hasWeaponCraftStation,
  selectAutoHelmetForColony,
  weaponQueue,
} from './weaponOrders';
import { activeMedic, bloodSeconds, rankCare, dispatch, isMedical, recovering, urgentPatient } from './rescue';
import {
  cancelEmergencySelfTend,
  canEmergencySelfTend,
  hasActiveSelfTend,
  hasImmediateHostileWithin,
  startEmergencySelfTend,
} from './utility';
import {
  evaluateBattleScales,
  evaluateCommanderStance,
  recordEnemyScoutObservation,
  type BattleScalesReadout,
  type CardinalFlank,
  type CommanderStance,
  type CommanderStanceOrder,
} from '../combat/tacticalMedicine17';

export {
  evaluateBattleScales,
  evaluateCommanderStance,
  type BattleScalesReadout,
  type CommanderStance,
  type CommanderStanceOrder,
};

export type Defense = {
  version: 1;
  started: number;
  until: number;
  next: number;
  order: 'ask' | 'player' | 'delegate' | 'manual';
  controlled: string[];
  excluded: string[];
  spent: number;
  limit: number;
  nextKit: number;
  reconsider: Record<string, number>;
  reserve?: string;
  result?: string;
  alarm?: string;
  loan?: {id:string; previous:Pawn['weapon']};
  rifles?: {id:string; previous:Pawn['weapon']; issued:'rifle'|'charge_rifle'|'smg'|'pistol'|'bow'}[];
  commanderStance?: CommanderStance;
  battleBalance?: number;
};

const threat = (p: Pawn) => (p.faction === 'raider' || p.faction === 'animal') &&
  !p.dead && !p.downed && !p.fleeing && isAtCamp(p);
const resident = (p: Pawn) => p.faction === 'colony' && !p.dead && isAtCamp(p);
const active = (d: Defense) => d.order === 'player' || d.order === 'delegate';
const eligible = (s: GameState, p: Pawn) => resident(p) && !p.downed &&
  !p.drafted && !p.carrying && !isMedical(p) && (p.job.type !== 'move' || Boolean(p.job.pickup)) &&
  p.id !== s.rescueWatch?.reserveId && p.mentalBreakUntil <= s.gameTime &&
  !s.defense?.excluded.includes(p.id);

function startDefense(s: GameState, order: 'manual' | 'delegate' | 'ask'): Defense {
  return s.defense = {
    version:1, started:s.gameTime, until:s.gameTime + 18, next:0, order,
    controlled:[], reconsider:{}, excluded:s.pawns.filter(p => p.drafted).map(p => p.id), spent:0,
    limit: Math.min(2, Math.max(0, Math.floor(s.resources.medicine) - 1)), nextKit:s.gameTime + .65,
  };
}

export function takePlayerControl(s: GameState, p: Pawn) {
  const mode = s.autonomy?.policy.mode;
  // A player can undraft an already mobilized crew before this incident gets
  // an automatic order. Remember that instruction for the rest of the attack.
  if (!s.defense && p.drafted && mode && mode !== 'manual' && s.pawns.some(threat)) {
    startDefense(s, s.pawns.some(other => eligible(s, other)) ? mode : 'manual');
  }
  const d = s.defense;
  if (!d) return;
  returnRifles(s,d,p.id);
  if (d.loan?.id===p.id) returnPistol(s,d);
  if (!d.excluded.includes(p.id)) d.excluded.push(p.id);
  d.controlled = d.controlled.filter(id => id !== p.id);
  if (d.reserve === p.id) d.reserve = undefined;
  if (!d.controlled.length && !s.pawns.some(other => eligible(s, other))) d.order = 'manual';
}

function recoverFallenLoan(s: GameState, c: Pawn, issued: Pawn['weapon']) {
  if (c.weapon !== issued || issued === 'fists') return;
  if (!s.weaponStash) s.weaponStash = {};
  s.weaponStash[issued] = (s.weaponStash[issued] ?? 0) + 1;
  if (s.weaponOrders?.fits?.length) {
    for (const f of s.weaponOrders.fits) {
      if (f.holder === c.id && f.weapon === issued) delete f.holder;
    }
  }
  c.weapon = 'fists';
}

// Do not borrow a pawn's old weapon a second time while it is in the
// armory. Any subsequent manual change of loadout takes precedence.
function returnRifles(s:GameState,d:Defense,only?:string) {
  if(!Array.isArray(d.rifles))return;
  d.rifles=d.rifles.filter(loan=>{
    if(only && loan.id!==only)return true;
    const c=s.pawns.find(p=>p.id===loan.id);
    if(c && c.faction==='colony' && c.dead && c.weapon===loan.issued){
      recoverFallenLoan(s, c, loan.issued);
      return false;
    }
    if(c && resident(c) && d.controlled.includes(c.id) && c.weapon===loan.issued &&
       WEAPONS[loan.previous] && !equipColonistWeapon(s,c.id,loan.previous,true))
      addAlert(s,'Loadout changed',c.name+' kept the '+WEAPONS[loan.issued].name.toLowerCase()+'. The old weapon is no longer in storage.','info');
    return false;
  });
  if(!d.rifles.length)delete d.rifles;
}

function issueRifles(s:GameState,d:Defense,fresh:Pawn[]) {
  if(!handsFreeActive(s) || !fresh.length)return;
  for(const issued of ['charge_rifle','rifle','smg','bow'] as const){
    const available=(s.weaponStash?.[issued]??0)-(d.rifles??[]).filter(r=>r.previous===issued).length;
    if(available<1)continue;
    const team=fresh.filter(p=>(p.age??18)>=18 &&
      (issued==='bow'
        ? WEAPONS[p.weapon].melee
        : issued==='smg'
          ? (WEAPONS[p.weapon].melee || p.weapon==='bow')
          : (WEAPONS[p.weapon].range<12 || (issued==='charge_rifle'&&p.weapon==='rifle'))) &&
      d.loan?.id!==p.id && !d.rifles?.some(l=>l.id===p.id))
      .sort((a,b)=>b.skills.shooting-a.skills.shooting || a.id.localeCompare(b.id));
    for(const c of team.slice(0,available)){
      const previous=c.weapon;
      if(equipColonistWeapon(s,c.id,issued,true))(d.rifles??=[]).push({id:c.id,previous,issued});
    }
  }
}

function issueSurplusPistols(s:GameState,d:Defense,fresh:Pawn[]) {
  if(!handsFreeActive(s) || !fresh.length)return;
  const available=(s.weaponStash?.pistol??0)-(d.rifles??[]).filter(r=>r.previous==='pistol').length;
  if(available<1)return;
  const team=fresh.filter(p=>(p.age??18)>=18 &&
    (WEAPONS[p.weapon].melee || p.weapon==='bow') &&
    d.loan?.id!==p.id && !d.rifles?.some(l=>l.id===p.id))
    .sort((a,b)=>b.skills.shooting-a.skills.shooting || a.id.localeCompare(b.id));
  for(const c of team.slice(0,available)){
    const previous=c.weapon;
    if(equipColonistWeapon(s,c.id,'pistol',true))(d.rifles??=[]).push({id:c.id,previous,issued:'pistol'});
  }
}

const HELMET_AUTOPILOT_STEEL_BUFFER = 48;
const HELMET_AUTOPILOT_WOOD_BUFFER = 24;
const lastHelmetReadinessAt = new WeakMap<GameState, number>();

function helmetEffectiveScore(h?: HelmetItem): number {
  if (!h || !HELMETS[h.kind] || h.condition <= 0) return 0;
  const base = HELMETS[h.kind].armorPct + (HELMET_QUALITY_ARMOR_BONUS[h.quality] ?? 0);
  return h.condition >= 50 ? base : base * 0.5;
}

/**
 * Equips existing helmets from `state.helmetStash` onto adult defenders whenever a stored helmet
 * provides strictly better effective head protection (atomic single-custody swap, zero duplication).
 */
export function issueHelmets(s: GameState, candidates: Pawn[]): number {
  if (!s.helmetStash?.length || !candidates.length) return 0;
  const adults = candidates
    .filter((p) => resident(p) && !p.downed && (p.age ?? 18) >= 18)
    .sort(
      (a, b) =>
        Number(!a.helmet) - Number(!b.helmet) ||
        Math.max(b.skills.shooting, b.skills.melee) - Math.max(a.skills.shooting, a.skills.melee) ||
        a.id.localeCompare(b.id)
    );
  let equipped = 0;
  for (const defender of adults) {
    if (!s.helmetStash.length) break;
    const currentScore = helmetEffectiveScore(defender.helmet);
    let best: HelmetItem | null = null;
    let bestScore = currentScore;
    for (const item of s.helmetStash) {
      const score = helmetEffectiveScore(item);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    if (best && equipColonistHelmet(s, defender.id, best.id, true)) {
      equipped += 1;
    }
  }
  return equipped;
}

/**
 * Autopilot & hands-free combat helmet readiness:
 * 1. Equips any better helmets already sitting in `state.helmetStash` onto adult defenders.
 * 2. When safe and prosperous (metallurgy/armory unlocked + surplus steel/wood above pending
 *    weapon orders and combat buffers), crafts 1 real paid `steel_helmet` or `flak_helmet`
 *    and equips it atomically onto an adult defender (ZERO freebies!).
 */
export function ensureAutopilotHelmetReadiness(s: GameState): {
  crafted: HelmetItem | null;
  equippedCount: number;
} {
  const adultDefenders = s.pawns.filter(
    (p) =>
      resident(p) &&
      !p.downed &&
      (p.age ?? 18) >= 18 &&
      p.mentalBreakUntil <= s.gameTime
  );
  if (!adultDefenders.length) return { crafted: null, equippedCount: 0 };

  let equippedCount = issueHelmets(s, adultDefenders);

  const autoMode = handsFreeActive(s) || Boolean(s.autopilot?.enabled);
  if (!autoMode || s.pawns.some(threat)) {
    return { crafted: null, equippedCount };
  }

  const idx = getColonyIndex(s);
  if (
    idx.fireTiles.length ||
    idx.shelteredBeds < adultDefenders.length ||
    !hasWeaponCraftStation(s).any ||
    s.resources.meal < adultDefenders.length ||
    s.pawns.some((p) => resident(p) && (p.downed || p.bleeding > 0.1))
  ) {
    return { crafted: null, equippedCount };
  }

  if (weaponQueue(s).length > 0) {
    return { crafted: null, equippedCount };
  }

  const pendingWeapons = getPendingWeaponOrderReservedResources(s);
  const projectSteel = (s.autonomy?.projects ?? []).reduce(
    (sum, proj) => sum + (!proj.paid && !proj.deferred ? (proj.cost?.steel ?? 0) : 0),
    0
  );
  const projectWood = (s.autonomy?.projects ?? []).reduce(
    (sum, proj) => sum + (!proj.paid && !proj.deferred ? (proj.cost?.wood ?? 0) : 0),
    0
  );

  const spareSteel =
    s.resources.steel - pendingWeapons.steel - projectSteel - HELMET_AUTOPILOT_STEEL_BUFFER;
  const spareWood =
    s.resources.wood - pendingWeapons.wood - projectWood - HELMET_AUTOPILOT_WOOD_BUFFER;

  const kind = selectAutoHelmetForColony(s, spareWood, spareSteel);
  if (!kind) return { crafted: null, equippedCount };

  const targetBaseScore = HELMETS[kind].armorPct;
  const recipient = adultDefenders
    .filter((p) => helmetEffectiveScore(p.helmet) < targetBaseScore)
    .sort(
      (a, b) =>
        Number(!a.helmet) - Number(!b.helmet) ||
        Math.max(b.skills.shooting, b.skills.melee) - Math.max(a.skills.shooting, a.skills.melee) ||
        a.id.localeCompare(b.id)
    )[0];
  if (!recipient) return { crafted: null, equippedCount };

  const crafter = adultDefenders
    .filter((p) => p.roles.builder && p.priorities?.builder !== 0)
    .sort((a, b) => b.skills.construction - a.skills.construction || a.id.localeCompare(b.id))[0] ??
    adultDefenders[0];

  const crafted = craftHelmet(s, kind, crafter);
  if (!crafted) return { crafted: null, equippedCount };

  if (equipColonistHelmet(s, recipient.id, crafted.id, true)) {
    equippedCount += 1;
  }
  return { crafted, equippedCount };
}

function returnPistol(s: GameState, d: Defense) {
  const loan = d.loan;
  if (!loan) return;
  const p = s.pawns.find(c => c.id === loan.id);
  if (p && p.faction === 'colony' && p.dead && p.weapon === 'pistol') {
    recoverFallenLoan(s, p, 'pistol');
  } else if (p && resident(p) && d.controlled.includes(p.id) && p.weapon === 'pistol' && WEAPONS[loan.previous]?.melee) {
    if (!equipColonistWeapon(s,p.id,loan.previous,true)) {
      addAlert(s,'Loadout changed',p.name + ' kept the pistol. Their old weapon is no longer in storage.', 'info');
    }
  }
  delete d.loan;
}

/**
 * Returns true when at least one living non-downed hostile remains at camp
 * and EVERY remaining hostile is already fleeing / withdrawing from the raid.
 */
export function areAllHostilesFleeing(s: GameState): boolean {
  let fleeingCount = 0;
  for (const p of s.pawns) {
    if ((p.faction !== 'raider' && p.faction !== 'animal') || p.dead || p.downed || !isAtCamp(p)) continue;
    if (!p.fleeing) return false;
    fleeingCount++;
  }
  return fleeingCount > 0;
}

function releaseFleeingCombatLocks(s: GameState): void {
  if (s.pawns.some(threat)) return;
  for (const p of s.pawns) {
    if (!resident(p) || p.downed || p.drafted || p.carrying || isMedical(p)) continue;
    if (p.job.type === 'attack' && p.job.label === 'Self-defense!') {
      const target = s.pawns.find(h => h.id === p.job.targetId);
      if (!target || target.dead || target.downed || target.fleeing) {
        p.path = [];
        p.job = { type: 'idle', label: 'Triage ready' };
        p.lastAiEval = 0;
        p.idleWaitUntil = 0;
      }
    }
  }
}

function dispatchPostRaidTriage(s: GameState, excluded: string[] = []): number {
  if (s.pawns.some(threat)) return 0;
  releaseFleeingCombatLocks(s);

  let dispatched = 0;
  const claimedMedics = new Set<string>();
  let remainingPatients = s.pawns.filter(
    p => resident(p) && !excluded.includes(p.id) && !activeMedic(s, p) && (p.downed || p.bleeding > 0.08)
  );

  // Iteratively pair every available medic with downed/bleeding comrades so multiple
  // rescuers dispatch immediately instead of leaving casualties waiting while raiders flee.
  while (remainingPatients.length) {
    const primaryMedics = s.pawns.filter(
      p => resident(p) && !p.downed && !p.drafted && !p.carrying && !isMedical(p) &&
        !claimedMedics.has(p.id) && p.roles.doctor && p.priorities?.doctor !== 0 &&
        p.hp > p.maxHp * 0.25 && p.bleeding < 1.5 && p.mentalBreakUntil <= s.gameTime
    );
    const orderedPrimary = rankCare(s, remainingPatients, primaryMedics, true)
      .slice()
      .sort((a, b) => Number(b.patient.downed) - Number(a.patient.downed));
    const pick = orderedPrimary.find(r => r.candidate && !claimedMedics.has(r.candidate.medic.id));
    if (pick?.candidate && dispatch(s, pick.patient, false, pick.candidate.medic, true, pick.reason)) {
      claimedMedics.add(pick.candidate.medic.id);
      dispatched++;
      remainingPatients = remainingPatients.filter(p => p.id !== pick.patient.id);
      continue;
    }

    // Fallback for life-threatening downed/bleeding patients when no doctor-role responder is free:
    // any healthy walking colonist steps in for emergency rescue/triage.
    const criticalRemaining = remainingPatients.filter(p => p.downed || p.bleeding >= 0.35);
    if (!criticalRemaining.length) break;
    const backupResponders = s.pawns.filter(
      p => resident(p) && !p.downed && !p.drafted && !p.carrying && !isMedical(p) &&
        !claimedMedics.has(p.id) && p.hp > p.maxHp * 0.25 && p.bleeding < 1.5 &&
        p.mentalBreakUntil <= s.gameTime
    );
    const orderedBackup = rankCare(s, criticalRemaining, backupResponders, true)
      .slice()
      .sort((a, b) => Number(b.patient.downed) - Number(a.patient.downed));
    const fallbackPick = orderedBackup.find(r => r.candidate && !claimedMedics.has(r.candidate.medic.id));
    if (fallbackPick?.candidate && dispatch(s, fallbackPick.patient, false, fallbackPick.candidate.medic, true, fallbackPick.reason)) {
      claimedMedics.add(fallbackPick.candidate.medic.id);
      dispatched++;
      remainingPatients = remainingPatients.filter(p => p.id !== fallbackPick.patient.id);
      continue;
    }
    break;
  }

  // Any remaining standing bleeding survivor with no medic coming starts Emergency Field Self-Tend immediately.
  for (const p of remainingPatients) {
    if (!p.downed && !p.drafted && !isMedical(p) && p.bleeding > 0.2 && !activeMedic(s, p)) {
      if (canEmergencySelfTend(s, p) && startEmergencySelfTend(s, p)) {
        dispatched++;
      }
    }
  }
  return dispatched;
}

function standDown(s: GameState, d: Defense) {
  returnPistol(s,d);
  returnRifles(s,d);
  const reserveId = s.rescueWatch?.reserveId;
  const anyUrgent = s.pawns.some(urgentPatient);
  const noActiveThreats = !s.pawns.some(threat);
  for (const p of s.pawns) {
    if (reserveId && p.id === reserveId && d.controlled.includes(p.id) && !anyUrgent && !isMedical(p)) {
      delete s.rescueWatch!.reserveId;
    }
    if (!d.controlled.includes(p.id) || !p.drafted) continue;
    if (p.draftAttackId) {
      // Release stale attack lock if the target is already dead, downed, or fleeing.
      const lockedTarget = s.pawns.find(h => h.id === p.draftAttackId);
      if (!noActiveThreats && lockedTarget && !lockedTarget.dead && !lockedTarget.downed && !lockedTarget.fleeing) {
        continue;
      }
      p.draftAttackId = undefined;
    }
    p.drafted = false;
    p.assault = p.approachAt = undefined;
    p.draftTargetX = p.draftTargetY = undefined;
    p.path = [];
    if (resident(p) && !p.downed) {
      if (hasActiveSelfTend(s, p) && p.bleeding > 0.2) {
        startEmergencySelfTend(s, p);
      } else {
        cancelEmergencySelfTend(s, p);
        // The normal scheduler revalidates the interrupted blueprint, designation,
        // meal, etc. Replaying an obsolete target could pay twice or destroy work.
        p.job = {type:'idle', label:'Returning to work'};
        p.lastAiEval = 0;
        p.idleWaitUntil = 0;
      }
    }
  }
  const shouldTriage = handsFreeActive(s) || d.order === 'delegate' || d.order === 'player';
  const excluded = [...d.excluded];
  d.controlled.length = 0;
  d.reserve = undefined;
  // Prompt post-raid triage: immediately dispatch free healthy medics to any downed or bleeding colonists
  // instead of waiting for the normal AI evaluation cycle while casualties bleed out or raiders flee.
  if (shouldTriage && noActiveThreats) {
    dispatchPostRaidTriage(s, excluded);
  }
}

// Releasing a temporary mandate must not undo the player's orders or
// interrupt treatment already in progress. Keep the same incident budget.
export function endEmergencyOrders(s: GameState) {
  const d = s.defense;
  const prior = s.autonomy?.policy.mode ?? 'manual';
  if (!d || !Array.isArray(d.controlled)) return;
  returnPistol(s,d);
  returnRifles(s,d);
  if (d.order !== 'delegate' || prior === 'delegate') return;
  standDown(s,d);
  d.order = prior === 'ask' && s.gameTime < d.until ? 'ask' : 'manual';
}

export function answerDefense(s: GameState, approve: boolean) {
  const d = s.defense;
  if (!d || !s.pawns.some(threat)) return;
  if (!approve) {
    standDown(s, d);
    d.order = 'manual';
    return;
  }
  if (d.order !== 'ask' || s.gameTime >= d.until) return;
  d.order = 'player';
  stepDefense(s);
}

// An existing care job can finish after the alarm. Charge the same incident
// even if this medic was busy and never joined the guard team. Without a
// budget under fire they can still apply pressure and stabilize the patient.
export function allowTreatmentSupply(s: GameState, p: Pawn, consume = true) {
  const d = s.defense;
  if (handsFreeActive(s)) {
    if (s.resources.medicine < 2) return false;
    if (!d) return !s.pawns.some(threat);
  } else if (!d || !active(d) || !d.controlled.includes(p.id)) return true;
  if (s.resources.medicine < 2 || d.spent >= d.limit) return false;
  if (consume) d.spent++;
  return true;
}

type Point = Pawn['path'][number];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function isBodyBlocked(s: GameState, shooter: Pawn, target: Pawn, hostiles: Pawn[]): boolean {
  const dx = target.x - shooter.x, dy = target.y - shooter.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.8) return false;
  const targetIdx = s.pawns.indexOf(target);
  for (const other of hostiles) {
    if (other === target) continue;
    // Stacked on the same tile ahead in pawn update order intercepts the swept projectile first.
    if (distance(other, target) < 0.55) {
      const otherIdx = s.pawns.indexOf(other);
      if (otherIdx >= 0 && otherIdx < targetIdx) return true;
    }
    const ox = other.x - shooter.x, oy = other.y - shooter.y;
    const proj = (ox * dx + oy * dy) / dist;
    if (proj <= 0.25 || proj >= dist - 0.15) continue;
    const perp = Math.abs(ox * dy - oy * dx) / dist;
    if (perp < 0.56) return true;
  }
  return false;
}

function poweredTurrets(s: GameState) {
  if (s.weather.type === 'solar_flare') return { turrets: [] as Point[], range: 9.5 };
  const list = getColonyIndex(s).structureTiles.turret ?? [];
  if (!list.length || !getColonyPower(s).powered) return { turrets: [] as Point[], range: 9.5 };
  const range = s.research.unlocked.precision_turrets ? 12.5 : 9.5;
  const turrets: Point[] = [];
  for (const t of list) {
    if (t.structure?.type === 'turret' && t.structure.hp > 0) turrets.push({ x: t.x + 0.5, y: t.y + 0.5 });
  }
  return { turrets, range };
}

// The player may focus a target manually. Automated defenders concentrate
// fire only on opponents they can actually engage from their current tile.
export function defenseTarget(s:GameState, p:Pawn): Pawn | null | undefined {
  const d = s.defense;
  if (!d || !active(d) || !d.controlled.includes(p.id)) return undefined;
  if (hasActiveSelfTend(s, p)) return null;
  let best:Pawn|null=null;
  let priority = -Infinity;
  const weapon = WEAPONS[p.weapon];
  const hf = handsFreeActive(s);
  const hostiles = hf ? s.pawns.filter(threat) : [];
  const allies = hf ? s.pawns.filter(a => a !== p && resident(a) && a.drafted && !a.downed && d.controlled.includes(a.id)) : [];
  const woundedAllies = hf
    ? s.pawns.filter(a => a !== p && resident(a) && (a.downed || a.hp < a.maxHp * 0.40 || a.bleeding >= 1.2))
    : [];
  const turretTargets = new Set<string>();
  if (hf && hostiles.length) {
    const { turrets, range: tRange } = poweredTurrets(s);
    for (const tur of turrets) {
      let nearest: Pawn | null = null;
      let bestD = tRange;
      for (const h of hostiles) {
        const td = distance(tur, h);
        if (td < bestD && hasLineOfSight(s, tur.x, tur.y, h.x, h.y)) {
          bestD = td;
          nearest = h;
        }
      }
      if (nearest) turretTargets.add(nearest.id);
    }
  }
  for (const h of hf ? hostiles : s.pawns) {
    if (!hf && !threat(h)) continue;
    const range = distance(p,h);
    if (range > weapon.range || !hasLineOfSight(s,p.x,p.y,h.x,h.y)) continue;
    const w = WEAPONS[h.weapon];
    let score: number;
    if (hf) {
      const targetArmor = computePawnCombatArmor(s, h);
      const effDmg =
        targetArmor.totalArmorPct > 0
          ? Math.max(2, Math.round(weapon.damage * (1 - targetArmor.totalArmorPct / 100)))
          : weapon.damage;
      const shotsToKill = Math.ceil(Math.max(1, h.hp) / Math.max(1, effDmg));
      const finishBonus = shotsToKill <= 1 ? 11 : shotsToKill === 2 ? 6.5 : shotsToKill === 3 ? 3 : 0;
      const spot = spottingBonus(s, p, h) > 0 ? 4.8 : 0;
      let allyFocus = 0;
      for (const a of allies) {
        if (a.job.type === 'attack' && a.job.targetId === h.id) allyFocus++;
      }
      const targetCover = w.melee ? 0 : computeCoverBonus(s, h, p.x, p.y);
      const blocked = !weapon.melee && hostiles.length >= 2 && isBodyBlocked(s, p, h, hostiles);
      const dpsThreat = (w.damage / w.cooldown) * 0.16;
      const rapidPressure = !w.melee && w.cooldown <= 0.65 && range <= 9 ? 1.8 : 0;
      const turretFocus = turretTargets.has(h.id) ? 2.6 : 0;
      const closeThreat = w.melee
        ? (range <= 3.8 ? (4.8 - range) * 2.6 : range > 5 ? -2.2 : 0)
        : (range < 2.5 ? 4.5 : 0);
      const coverWoundedBonus = woundedAllies.some(wa => distance(h, wa) <= 5.2) ? 2.2 : 0;
      const sniperBonus = h.raiderRole === 'sniper' && !w.melee ? 2.4 : 0;
      const armorBias =
        targetArmor.totalArmorPct >= 25 ? -1.4 : targetArmor.totalArmorPct > 0 ? -0.6 : 0.7;
      score = finishBonus + (1 - h.hp / h.maxHp) * 5.5 + spot + Math.min(3, allyFocus) * 2.8 +
        dpsThreat + rapidPressure + turretFocus + closeThreat + coverWoundedBonus + sniperBonus + armorBias -
        targetCover * 4.5 - (blocked ? 8.5 : 0) - range * 0.08;
    } else {
      score = (h.hp <= weapon.damage ? 6 : 0) + (1-h.hp/h.maxHp)*4 +
        w.damage/w.cooldown*.1 + (range<2 ? 5:0) - (w.melee && range>4 ? 2:0) - range*.04;
    }
    if (score > priority) {best=h;priority=score;}
  }
  return best;
}

function openExits(s: GameState, x: number, y: number): number {
  let n = 0;
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const t = s.tiles[y + dy]?.[x + dx];
    if (t && !t.fire && t.terrain !== 'water' && isTileWalkable(t)) n++;
  }
  return n;
}

function findWoundedRefuge(s: GameState, p: Pawn, enemies: Pawn[]): Point | null {
  const idx = getColonyIndex(s);
  const pools = [
    idx.structureTiles.med_bed ?? [],
    idx.structureTiles.bed ?? [],
  ];
  const enemyCenter = enemies.length ? {
    x: enemies.reduce((sum, h) => sum + h.x, 0) / enemies.length,
    y: enemies.reduce((sum, h) => sum + h.y, 0) / enemies.length,
  } : null;
  const pEnemyDist = enemyCenter ? distance(p, enemyCenter) : 0;
  for (const tiles of pools) {
    let best: Point | null = null;
    let bestScore = -Infinity;
    for (const t of tiles) {
      if (!t.structure || t.structure.hp <= 0 || t.fire || !isTileWalkable(t)) continue;
      const pt = { x: t.x + 0.5, y: t.y + 0.5 };
      const eDist = enemyCenter ? distance(pt, enemyCenter) : 0;
      if (enemyCenter && eDist + 1.0 < pEnemyDist) continue;
      const d = distance(p, pt);
      const score = (eDist - pEnemyDist) * 0.8 - d * 0.5 + (t.structure.type === 'med_bed' ? 4 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
    if (best) return best;
  }
  return null;
}

// A short walk to cover is useful only if the approach is safe and the
// defender can still fire. Use the exact cover and sight rules from combat.
function position(s: GameState, p: Pawn, enemies: Pawn[], claimed: Set<number>, protect: boolean, pinned: boolean) {
  const weapon = WEAPONS[p.weapon];
  const hf = handsFreeActive(s);
  const tileId = (pos: Point) => Math.floor(pos.y) * s.width + Math.floor(pos.x);
  const enemyCenter = enemies.length ? {
    x: enemies.reduce((sum, h) => sum + h.x, 0) / enemies.length,
    y: enemies.reduce((sum, h) => sum + h.y, 0) / enemies.length,
  } : null;
  let nearEnemy = enemies[0];
  let nearEnemyDist = Infinity;
  for (const h of enemies) {
    const d = distance(p, h);
    if (d < nearEnemyDist) { nearEnemyDist = d; nearEnemy = h; }
  }
  const { turrets, range: turretRange } = hf ? poweredTurrets(s) : { turrets: [] as Point[], range: 9.5 };
  const risk = (pos: Point) => {
    let exposed = 0, shot = false, near = Infinity, cover = 0;
    for (const h of enemies) {
      const range = distance(pos, h);
      near = Math.min(near, range);
      const w = WEAPONS[h.weapon];
      const enemyRange = w.melee ? 2.5 : w.range + (h.raiderRole === 'sniper' ? 1.5 : 0);
      if (!hasLineOfSight(s, pos.x, pos.y, h.x, h.y)) continue;
      if (range <= weapon.range) shot = true;
      const shield = w.melee ? 0 : computeCoverBonus(s, pos, h.x, h.y);
      if (range <= enemyRange) exposed += 1 - shield;
      if (range <= enemyRange + 2) cover = Math.max(cover, shield);
    }
    const approachLos = Boolean(
      shot || (nearEnemy && hasLineOfSight(s, pos.x, pos.y, nearEnemy.x, nearEnemy.y))
    );
    const approachCover = cover > 0
      ? cover
      : (!enemyCenter || !approachLos || isTileEnclosed(s, pos.x, pos.y))
        ? 0
        : computeCoverBonus(s, pos, enemyCenter.x, enemyCenter.y);
    return {exposed, shot, near, cover, approachCover, approachLos};
  };
  const origin = risk(p);
  // Enemy rifles can outrange an isolated guard. When a teammate is already
  // taking fire, look for a short supporting lane instead of abandoning them.
  // A healthy guard can cross one covered line, never a crossfire.
  const squad = hf && enemies.length>=2 && !weapon.melee;
  const heavyAssault = hf && enemies.length>=4 && !weapon.melee;
  const allies = s.pawns.filter(a=>a!==p && resident(a) && a.drafted && !a.downed && s.defense?.controlled.includes(a.id));
  const downedAllies = s.pawns.filter(a=>a!==p && resident(a) && a.downed);
  const hasHealthyAlly = allies.some(a => a.hp >= a.maxHp * .45);
  const spacing = (pos:Point) => {
    let value=0;
    const px = Math.floor(pos.x), py = Math.floor(pos.y);
    for(const a of allies){
      const d=distance(a,pos);
      if (Math.floor(a.x)===px && Math.floor(a.y)===py) value -= 8;
      else if (d<1.4) value -= 1.8;
      else if (squad) {
        value -= Math.max(0,d-3)*(heavyAssault ? .72 : .58) + Math.max(0,d-5.5)*(heavyAssault ? 1.15 : .85);
      }
    }
    for(const da of downedAllies){
      const d=distance(da,pos);
      if (Math.floor(da.x)===px && Math.floor(da.y)===py) value -= 14;
      else if (d<1.2) value -= 5;
      else if (squad && d>5) value -= Math.min(6,(d-5)*.35);
    }
    return value;
  };
  const turretBonus = (pos: Point) => {
    if (!turrets.length || !enemyCenter) return 0;
    let bestTurret = 0;
    for (const tur of turrets) {
      const dTur = distance(pos, tur);
      if (dTur > turretRange - 1) continue;
      // Favor fighting inside the turret's firing arc, ideally slightly behind or flanking
      // the turret relative to the enemy approach so closing raiders walk into turret fire.
      const turToEnemy = distance(tur, enemyCenter);
      const posToEnemy = distance(pos, enemyCenter);
      const behindArc = posToEnemy >= turToEnemy - 1.5 ? 1.4 : 0.4;
      const distScore = dTur >= 1.5 && dTur <= Math.min(7.5, turretRange - 2) ? 3.2 : 1.8;
      bestTurret = Math.max(bestTurret, distScore + behindArc);
    }
    return bestTurret;
  };
  const edgePenalty = (pos: Point) => {
    if (!hf) return 0;
    const border = Math.min(pos.x, pos.y, s.width - pos.x, s.height - pos.y);
    if (border < 2.0) return -8.0;
    if (border < 3.5) return -4.2;
    return 0;
  };
  const trapPenalty = (r: typeof origin, pos: Point) => {
    if (!hf && r.near >= 16) return 0;
    const close = r.near < 8;
    let pen = 0;
    if (isTileEnclosed(s, pos.x, pos.y)) pen -= close ? 4.5 : 3.2;
    if (r.near < 16 && openExits(s, Math.floor(pos.x), Math.floor(pos.y)) <= 1) pen -= close ? 3.5 : 1.6;
    return pen;
  };
  const support = pinned && !origin.shot && !weapon.melee && p.hp >= p.maxHp * .32;
  // Opening skirmish: long-range rifles step out from blind walls to fire on approaching
  // shorter-range raiders before SMGs and melee close to point-blank.
  const engage = hf && !support && !origin.shot && !weapon.melee && weapon.range >= 11 &&
    p.hp >= p.maxHp * .42 && enemies.length >= 2 && origin.near <= weapon.range + 4;
  // Pre-contact rally: while raiders are still marching in from beyond weapon range,
  // step outdoors into clear-LOS sandbags, stone-wall corners, or powered turret arcs
  // BEFORE first contact — never into enclosed blind rooms.
  const rally = hf && !support && !engage && !origin.shot && !weapon.melee && origin.near > weapon.range + 1;
  const evacuate = (s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)]?.fire ?? 0) > 0;
  const outrangeable = hf && !weapon.melee && weapon.range >= 11 && enemies.some(h => {
    const hw = WEAPONS[h.weapon];
    return !hw.melee && hw.range < weapon.range - 1.5 && distance(p, h) <= hw.range + 0.6 &&
      hasLineOfSight(s, p.x, p.y, h.x, h.y);
  });
  const closeMelee = hf && !weapon.melee && enemies.some(h =>
    WEAPONS[h.weapon].melee && distance(p, h) < 4.5 && hasLineOfSight(s, p.x, p.y, h.x, h.y));
  const woundedDisengage = hf && !evacuate &&
    (p.hp < p.maxHp * .40 || (p.bleeding > 0.35 && p.hp < p.maxHp * .70) || (p.bleeding >= 1.2 && p.hp < p.maxHp * .55)) &&
    (origin.exposed > .15 || origin.near < 4.5 || p.bleeding > 0.35) && hasHealthyAlly;
  const refuge = woundedDisengage ? findWoundedRefuge(s, p, enemies) : null;
  const refugeOriginDist = refuge ? distance(p, refuge) : 0;
  const inTurretArc = turretBonus(p) >= 3.0;
  const holdShortRangeCover = origin.cover >= 0.55 && (!outrangeable && weapon.range < 11 || inTurretArc) && origin.near >= 5.2;
  // A disciplined watch yields ground during reload when outranging shorter enemy guns
  // (e.g. Rifle/Carbine vs SMG), lacking cover, rushed by melee, or critically wounded;
  // short-range defenders or turret-supported guards hold strong stone/sandbag cover.
  const falling = hf && !evacuate && (
    woundedDisengage ||
    (!weapon.melee && weapon.range >= 8 && (closeMelee || (!holdShortRangeCover && p.attackCooldown > .12 &&
      origin.exposed > .45 && (origin.near < 7.5 || origin.cover < .35 || outrangeable))))
  );
  const escapeTrap = falling && (origin.near < 5.5 || woundedDisengage || closeMelee);
  const maxExposure = evacuate ? Infinity :
    support ? (hf ? Math.max(2.4, enemies.length * 0.92, origin.exposed) : Math.max(2.4, origin.exposed)) :
    engage ? Math.max(1.5, enemies.length * 0.45, origin.exposed) :
    origin.exposed;
  const sweetSpot = (r: typeof origin) =>
    hf && weapon.range >= 11 && enemies.length >= 2 && r.shot && r.near >= 8.8 && r.exposed <= 1.2 ? 3.5 : 0;
  const coverWeight = hf ? 2.6 : 2.2;
  const refugePull = (pos: Point) => {
    if (!refuge) return 0;
    const delta = refugeOriginDist - distance(pos, refuge);
    return Math.max(-2, Math.min(6, delta * 0.85));
  };
  const score = (r: typeof origin, length: number, pos:Point) => spacing(pos) + (woundedDisengage ? 0 : trapPenalty(r, pos)) +
    turretBonus(pos) + edgePenalty(pos) +
    (woundedDisengage ?
      (r.exposed <= 0.01 ? 15 : 0) + Math.min(14, r.near) * 1.45 + r.cover * 3.6 + refugePull(pos) -
        r.exposed * 6.8 - length * .16 :
    rally ?
      r.approachCover * 5.2 + (r.approachLos ? 3.0 : -3.5) + (r.approachCover >= 0.50 && r.approachLos ? 2.5 : 0) -
        r.exposed * 5 - length * .45 :
    falling ?
      Math.min(weapon.range,r.near)*1.7 + r.cover*2.6 + (r.shot?2.2:0) + sweetSpot(r) -
        r.exposed*5 - length*.09 :
      (r.shot && !weapon.melee ? (support ? 12 : engage ? 10 : protect ? 6 : 8) : 0) +
        r.cover * coverWeight + sweetSpot(r) -
      r.exposed * (protect ? 6 : 2.5) - length * .56 +
      (protect ? Math.min(10, r.near) * .25 : 0));
  let best = evacuate ? -Infinity : score(origin, 0,p);
  let path: Point[] = [];
  const visited = new Set<number>([tileId(p)]);
  const queue: {at: Point; steps: Point[]}[] = [{at:p, steps:[]}];
  const maxSteps = woundedDisengage ? 6 :
    falling ? Math.min(3, Math.max(1, Math.ceil(2.6 * p.attackCooldown))) :
    rally ? 5 : support ? 7 : engage ? 6 : 4;
  for (let i = 0; i < queue.length; i++) {
    const {at, steps} = queue[i];
    if (steps.length >= maxSteps) continue;
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = Math.floor(at.x) + dx, y = Math.floor(at.y) + dy;
      const t = s.tiles[y]?.[x], key = y * s.width + x;
      if (!t || visited.has(key) || t.fire || t.terrain === 'water' || !isTileWalkable(t)) continue;
      visited.add(key);
      const next = {x:x+.5, y:y+.5};
      const r = risk(next);
      // Allow support defenders to step briefly around a wall corner during BFS transit,
      // and allow trapped close-range / wounded defenders to break out of poor cover away from enemies.
      const transitLimit = escapeTrap && (r.near >= origin.near - 0.5 || (woundedDisengage && r.exposed <= origin.exposed + 0.25))
        ? Math.max(maxExposure + 1.8, enemies.length)
        : (support && (!r.shot || r.cover <= 0) ? Math.max(2.0, hf ? enemies.length * 0.92 : 2.0, origin.exposed) : maxExposure);
      if (r.exposed > transitLimit + .01 || !evacuate && r.near < 2 && r.near < origin.near) continue;
      const trail = [...steps, next];
      queue.push({at:next, steps:trail});
      if (rally && (r.exposed > 0.01 || isTileEnclosed(s, next.x, next.y) || !r.approachLos ||
          (r.approachCover < 0.5 && turretBonus(next) < 3.0 && !isTileEnclosed(s, p.x, p.y)) ||
          (r.near < Math.max(11, weapon.range) && r.near < origin.near))) continue;
      if (engage && (!r.shot || (r.exposed > maxExposure + .01 && r.near < 8.7))) continue;
      if (escapeTrap && r.exposed > origin.exposed + .01 &&
          !(r.near >= origin.near + 1.2 || r.near >= 8.7 || (woundedDisengage && r.exposed < 0.5))) continue;
      if (!evacuate && !escapeTrap && !engage && !rally && r.exposed > origin.exposed && !r.shot) continue;
      // Move across the firing line during reload, not straight down it.
      const lateral = falling && !woundedDisengage ? Math.min(...enemies.map(h=>
        Math.abs((next.x-p.x)*(h.y-p.y)-(next.y-p.y)*(h.x-p.x))/Math.max(1,distance(h,p)))) : 0;
      const value = score(r, trail.length,next)+Math.min(3,lateral)*2.5;
      if (claimed.has(key) || value <= best) continue;
      best = value;
      path = trail;
    }
  }
  const target = path.at(-1);
  claimed.add(tileId(target ?? p));
  if (!target) return;
  p.path = path;
  p.draftTargetX = target.x;
  p.draftTargetY = target.y;
  p.job = {type:'move', targetX:Math.floor(target.x), targetY:Math.floor(target.y),
    label:woundedDisengage?'Falling back to recover':falling?'Falling back to reload':'Taking cover!'};
}

const sidestep = 'Sidestepping fire';

// Guards only observe incoming trajectories. At close quarters there is
// no time to clear a shot. At rifle range the guard may have time for a
// single step. Normal movement, injury penalties and collision still apply.
function evadeFire(s: GameState, p: Pawn, claimed: Set<number>) {
  if (!s.projectiles.length || p.carrying || isMedical(p) || p.draftAttackId) return false;
  const incoming = s.projectiles.filter(b => {
    if (b.sourceFaction !== 'raider' || b.explosiveRadius) return false;
    const range = distance(p, b), speed = Math.hypot(b.vx, b.vy);
    const dx = p.x - b.x, dy = p.y - b.y;
    if ((!p.path.length && range < .17 * speed) || range > speed * b.life + 1 || dx*b.vx + dy*b.vy <= 0) return false;
    return Math.abs(dx*b.vy - dy*b.vx) < speed * .92 && hasLineOfSight(s, p.x, p.y, b.x, b.y);
  });
  if (!incoming.length) return false;

  // Approximate lateral clearance at the time each round reaches the guard,
  // at a walking pace of 3 tiles/s. Evaluate the tightest lane in a volley.
  function clearance(next: Point) {
    const length = distance(p, next);
    let closest = 1;
    for (const b of incoming) {
      const speed = Math.hypot(b.vx, b.vy);
      const seconds = ((p.x-b.x)*b.vx + (p.y-b.y)*b.vy) / (speed*speed);
      const k = length > 0 ? Math.min(1, 3*seconds/length) : 0;
      const x = p.x + (next.x-p.x)*k, y = p.y + (next.y-p.y)*k;
      closest = Math.min(closest, Math.abs((x-b.x)*b.vy - (y-b.y)*b.vx) / speed);
    }
    return closest;
  }

  const current = p.path[0] ?? p;
  let best = clearance(current);
  let destination: Point | undefined;
  // Once committed, finish a viable step through the volley. Interrupting
  // it to take a shot at the last instant leaves the guard in the lane.
  if (p.job.label === sidestep && p.path.length && best > .5) {
    claimed.add(Math.floor(current.y)*s.width + Math.floor(current.x));
    return true;
  }
  // If stationary and ready to fire a ranged shot on this tick, fire first so
  // rapid enemy SMG volleys cannot lock a rifleman into perpetual dodging without shooting.
  if (!p.path.length && p.attackCooldown <= 0 && !WEAPONS[p.weapon].melee && defenseTarget(s, p)) {
    return false;
  }
  // Break close ties in favor of cover, distance from nearby pursuers, and squad cohesion.
  if (best < .62) {
    const pursuers = s.pawns.filter(h => threat(h) && distance(p,h)<9 && hasLineOfSight(s,p.x,p.y,h.x,h.y));
    const allies = s.pawns.filter(a => a !== p && resident(a) && a.drafted && !a.downed && s.defense?.controlled.includes(a.id));
    const allyCenter = allies.length ? {
      x: allies.reduce((sum, a) => sum + a.x, 0) / allies.length,
      y: allies.reduce((sum, a) => sum + a.y, 0) / allies.length,
    } : null;
    const margin = (at: Point) => Math.min(9, ...pursuers.map(h => distance(at,h))) +
      computeCoverBonus(s, at, incoming[0].x, incoming[0].y) -
      (allyCenter && pursuers.length >= 2 ? Math.max(0, distance(at, allyCenter) - 5) * 0.18 : 0);
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = Math.floor(p.x) + dx, y = Math.floor(p.y) + dy;
      const t = s.tiles[y]?.[x];
      if (!t || t.fire || t.terrain === 'water' || !isTileWalkable(t) || claimed.has(y*s.width+x)) continue;
      const next = {x:x+.5, y:y+.5};
      const value = clearance(next);
      // A pawn's collision radius is .55 tiles.
      if (value > .55 && (best < .55 || value + .3*margin(next) > best + .3*margin(destination ?? current) + .01)) {
        best = value;
        destination = next;
      }
    }
  }
  if (destination) {
    p.path = [destination];
    p.draftTargetX = destination.x;
    p.draftTargetY = destination.y;
    p.job = {type:'move', targetX:Math.floor(destination.x), targetY:Math.floor(destination.y),
      label:sidestep};
  }
  if (!p.path.length || best < .55) return false;
  claimed.add(Math.floor(p.path[0].y)*s.width + Math.floor(p.path[0].x));
  return true;
}

function aid(s: GameState, d: Defense, team: Pawn[], threatCount = 1) {
  if (d.nextKit <= s.gameTime) d.result = undefined;
  const patients = s.pawns.filter(p => resident(p) && !d.excluded.includes(p.id) && (p.downed || p.bleeding > .12 || p.hp < p.maxHp * .4));
  const medics = team.filter(p => p.drafted && p.roles.doctor && p.priorities?.doctor !== 0);
  const ordered = rankCare(s, patients, medics, true)
    .slice()
    .sort((a, b) => Number(b.patient.downed) - Number(a.patient.downed));
  const hf = handsFreeActive(s);
  for (const {patient, candidate, reason} of ordered) {
    const assigned = activeMedic(s, patient);
    if (assigned) {
      d.result = assigned.name + ' → ' + patient.name;
      continue;
    }
    // Never pull an active combatant off the firing line to haul an already-stabilized
    // casualty or make a long map-spanning detour during a multi-raider firefight.
    const kitReady = d.nextKit <= s.gameTime && s.resources.medicine >= 2 && d.spent < d.limit;
    const deferForFirefight = hf && threatCount >= 2 && (
      recovering(s, patient) ||
      patient.bleeding <= 0 ||
      (!patient.downed && bloodSeconds(patient) > 16) ||
      (candidate && candidate.seconds > 9) ||
      (threatCount >= 3 && team.length <= 2 && kitReady)
    );
    if (!deferForFirefight && candidate && urgentPatient(patient) && (patient.downed || patient.bleeding > 0) &&
        dispatch(s, patient, false, candidate.medic, true, reason)) {
      d.reserve = candidate.medic.id;
      d.result = candidate.medic.name + ' → ' + patient.name;
      return;
    }
    if (recovering(s, patient) || d.nextKit > s.gameTime) continue;
    const bleedSec = bloodSeconds(patient);
    const criticalForFinalKit = patient.downed || patient.hp <= patient.maxHp * .25 || bleedSec <= 12;
    const eligibleForKit = hf && threatCount >= 5
      ? (patient.downed || patient.hp <= patient.maxHp * .30 || bleedSec <= 15)
      : (patient.downed || patient.hp <= patient.maxHp * .38 || bleedSec <= 22);
    const isFinalKit = d.spent + 1 >= d.limit;
    if (!eligibleForKit || (isFinalKit && !criticalForFinalKit)) continue;
    if (s.resources.medicine < 2 || d.spent >= d.limit) {
      d.result = s.resources.medicine < 2 ? 'No spare medicine' : 'Medicine limit reached';
      return;
    }
    if (!useFieldMedkit(s, patient.id)) continue;
    d.spent++;
    d.nextKit = s.gameTime + 2;
    d.result = patient.name + ' · field kit';
    return;
  }
}

function isSafeCoverForSelfStaunch(s: GameState, p: Pawn, enemies: Pawn[]): boolean {
  if (hasImmediateHostileWithin(s, p, 4)) return false;
  let exposed = 0;
  let cover = 0;
  let near = Infinity;
  for (const h of enemies) {
    const r = distance(p, h);
    near = Math.min(near, r);
    const w = WEAPONS[h.weapon];
    const enemyRange = w.melee ? 2.5 : w.range + (h.raiderRole === 'sniper' ? 1.5 : 0);
    if (!hasLineOfSight(s, p.x, p.y, h.x, h.y)) continue;
    const shield = w.melee ? 0 : computeCoverBonus(s, p, h.x, h.y);
    if (r <= enemyRange) exposed += 1 - shield;
    if (r <= enemyRange + 2) cover = Math.max(cover, shield);
  }
  if (near <= 4) return false;
  if (exposed <= 0.01) return true;
  if (cover >= 0.45 && near >= 5) return true;
  const idx = getColonyIndex(s);
  const atRefuge = [...(idx.structureTiles.med_bed ?? []), ...(idx.structureTiles.bed ?? [])].some(
    t => t.structure && t.structure.hp > 0 && distance(p, { x: t.x + 0.5, y: t.y + 0.5 }) <= 1.6
  );
  return atRefuge && near >= 4.5 && exposed <= 0.5;
}

function hasFreeHealthyMedic(s: GameState, patient: Pawn): boolean {
  if (activeMedic(s, patient)) return true;
  return s.pawns.some(
    m => m !== patient && resident(m) && !m.downed && !m.drafted && !m.carrying && !isMedical(m) &&
      m.roles.doctor && m.priorities?.doctor !== 0 && m.hp > m.maxHp * 0.45 && m.bleeding <= 0.1 &&
      m.mentalBreakUntil <= s.gameTime
  );
}

function tryDefenderCoverSelfStaunch(s: GameState, d: Defense, p: Pawn, enemies: Pawn[], burning: (pt: Point) => boolean): boolean {
  const needsStaunch = (p.hp < p.maxHp * 0.4 || p.bleeding > 0.35) && p.bleeding > 0.2;
  if (!needsStaunch || burning(p) || p.draftAttackId || p.path.length > 0 || hasFreeHealthyMedic(s, p)) {
    if (hasActiveSelfTend(s, p) && (!needsStaunch || burning(p) || hasFreeHealthyMedic(s, p) || hasImmediateHostileWithin(s, p, 4))) {
      cancelEmergencySelfTend(s, p);
    }
    return false;
  }
  if (!isSafeCoverForSelfStaunch(s, p, enemies)) {
    if (hasActiveSelfTend(s, p)) cancelEmergencySelfTend(s, p);
    return false;
  }
  if (hasActiveSelfTend(s, p)) return true;
  // Let an immediately authorized field kit in aid() take precedence if one is ready right now.
  const kitReadyNow =
    d.nextKit <= s.gameTime &&
    s.resources.medicine >= 2 &&
    d.spent < d.limit &&
    (p.hp <= p.maxHp * 0.38 || bloodSeconds(p) <= 22);
  if (kitReadyNow) return false;
  return startEmergencySelfTend(s, p, { fromCover: true });
}

export function stepDefense(s: GameState) {
  if (decisionBlocks(s) || s.gameOver || s.victory) return;
  let d = s.defense;
  if (d && (d.version !== 1 || !Array.isArray(d.controlled) || !Array.isArray(d.excluded) ||
      !d.reconsider || !Number.isSafeInteger(d.limit) || d.limit < 0 || d.limit > 2 ||
      !Number.isSafeInteger(d.spent) || d.spent < 0 || d.spent > d.limit)) {
    delete s.defense;
    return;
  }
  if (!s.pawns.some(threat)) {
    if (d) {
      standDown(s, d);
      if (d.spent) addAlert(s, 'Emergency orders ended', d.spent + ' medicine used. Routine work can resume.', 'info');
      delete s.defense;
    }
    // When all remaining hostiles are already fleeing to the map edge, release any
    // lingering non-critical combat locks and immediately dispatch triage/self-tend
    // so downed or bleeding comrades never wait 20+ seconds while raiders walk off-map.
    if (areAllHostilesFleeing(s)) {
      const hasUnhandledCasualty = s.pawns.some(
        p => resident(p) && !activeMedic(s, p) &&
          (p.downed || (p.bleeding > 0.08 && !hasActiveSelfTend(s, p)))
      );
      if (hasUnhandledCasualty) {
        dispatchPostRaidTriage(s);
      }
    }
    if (
      (handsFreeActive(s) || s.autopilot?.enabled) &&
      !(s.autonomy && s.autonomy.nextCheck > s.gameTime + 120)
    ) {
      const lastCheck = lastHelmetReadinessAt.get(s);
      if (lastCheck === undefined || s.gameTime < lastCheck) {
        lastHelmetReadinessAt.set(s, s.gameTime);
      } else if (s.gameTime - lastCheck >= 12) {
        lastHelmetReadinessAt.set(s, s.gameTime);
        ensureAutopilotHelmetReadiness(s);
      }
    }
    return;
  }
  const policy = handsFreeActive(s) ? 'delegate' : s.autonomy?.policy.mode ?? 'manual';
  if (!d) {
    if (policy === 'manual' || !s.pawns.some(p => eligible(s,p))) return;
    d = startDefense(s, policy);
  }
  if (d.order === 'delegate' && policy !== 'delegate' || d.order === 'player' && policy === 'manual') {
    standDown(s,d);
    d.order = 'manual';
  }
  if (d.order === 'ask') {
    if (policy === 'delegate') d.order = 'delegate';
    else if (s.gameTime >= d.until || policy === 'manual') d.order = 'manual';
  }
  if (!active(d)) return;
  const burning = (pt: Point) => (s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire ?? 0) > 0;
  // A guard can enter a new fire between tactical checks. Interrupt the
  // current route before movement, even on the fastest simulation setting.
  if (d.next > s.gameTime && !s.pawns.some(p => p.drafted && d.controlled.includes(p.id) &&
    (p.path.length ? burning(p.path[0]) : burning(p)))) {
    // Shots can cross the whole lane between two path searches. The quick
    // check only adjusts the next step. It does not rerun triage or orders.
    if (handsFreeActive(s)) {
      const hasRaiderFire = s.projectiles.some(b => b.sourceFaction === 'raider');
      const reserved = hasRaiderFire ? new Set<number>() : null;
      const activeTeam = s.pawns.filter(p => p.drafted && resident(p) && d.controlled.includes(p.id) && !p.downed);
      for (const p of activeTeam) {
        if (burning(p)) continue;
        if (hasActiveSelfTend(s, p) && !hasImmediateHostileWithin(s, p, 4)) continue;
        if (p.job.label === 'Falling back to recover' && p.path.length) continue;
        if (reserved && evadeFire(s, p, reserved)) continue;
        if (p.path.length && p.job.type === 'move' && p.attackCooldown <= 0 &&
            p.job.label !== sidestep && p.job.label !== 'Falling back to recover' &&
            !WEAPONS[p.weapon].melee && !p.draftAttackId) {
          const critWounded = p.hp < p.maxHp * .40 || (p.bleeding > 0.35 && p.hp < p.maxHp * .70) || (p.bleeding >= 1.2 && p.hp < p.maxHp * .55);
          const hasHealthy = activeTeam.some(a => a !== p && a.hp >= a.maxHp * .45);
          if (!(critWounded && hasHealthy) && defenseTarget(s, p)) {
            p.path = [];
            p.draftTargetX = p.draftTargetY = undefined;
            d.reconsider[p.id] = 0;
          }
        }
      }
    }
    return;
  }
  d.next = s.gameTime + (handsFreeActive(s) ? .14 : .32);
  const defenders: Pawn[] = [];
  const fresh: Pawn[] = [];
  for (const p of s.pawns) {
    // Release a stale medical claim immediately if a rescuer was downed so
    // backup handoff proceeds without waiting for the end-of-tick pass.
    if (resident(p) && p.downed && isMedical(p)) {
      p.path = [];
      p.job = {type:'idle', label:'Downed'};
      if (s.rescueWatch?.reserveId === p.id) delete s.rescueWatch.reserveId;
      if (d.reserve === p.id) d.reserve = undefined;
    }
    // A dispatched guard returns to defense after reaching a casualty or
    // aborting an unsafe route. A player's explicit reserve stays excluded.
    if (s.rescueWatch?.reserveId === p.id && d.controlled.includes(p.id) && !isMedical(p)) {
      delete s.rescueWatch.reserveId;
    }
    if (eligible(s,p)) {
      if (!d.controlled.includes(p.id)) d.controlled.push(p.id);
      p.drafted = true;
      p.job = {type:'idle', label:'Guarding camp'};
      p.path = [];
      fresh.push(p);
    }
    if (d.controlled.includes(p.id) && resident(p) && !p.downed) defenders.push(p);
  }
  issueRifles(s,d,fresh);
  // One existing sidearm can extend a guard's reach. Use the same stock
  // exchange as the armory. Never create a weapon or replace a manual loadout.
  if (!d.loan && handsFreeActive(s) &&
      (s.weaponStash?.pistol ?? 0) > (d.rifles??[]).filter(r=>r.previous==='pistol').length) {
    const guard = fresh.filter(p => WEAPONS[p.weapon].melee && (p.age ?? 0) >= 18)
      .sort((a,b) => b.skills.shooting - a.skills.shooting || a.id.localeCompare(b.id))[0];
    if (guard) {
      const previous = guard.weapon;
      if (equipColonistWeapon(s,guard.id,'pistol',true)) d.loan = {id:guard.id, previous};
    }
  }
  issueSurplusPistols(s,d,fresh);
  if (handsFreeActive(s) && fresh.length) {
    issueHelmets(s, fresh);
  }
  const candidates = defenders.filter(p => p.roles.doctor && p.priorities?.doctor !== 0 &&
    p.hp > p.maxHp * .32 && p.bleeding < 1.5 && !p.carrying);
  if (!candidates.some(p => p.id === d.reserve)) {
    const rank = (p: Pawn) => p.skills.medical - WEAPONS[p.weapon].range * .5;
    d.reserve = defenders.length > 1 ? candidates.sort((a,b) => rank(b) - rank(a))[0]?.id : undefined;
  }
  const enemies = s.pawns.filter(threat);
  const tileKey = (pt: Point) => Math.floor(pt.y) * s.width + Math.floor(pt.x);
  const claimed = new Set<number>();
  for (const dp of s.pawns) {
    if (resident(dp) && dp.downed) claimed.add(tileKey(dp));
  }
  const defenderTiles = new Map<string, number>();
  for (const a of defenders) {
    if (!a.drafted) continue;
    const k = tileKey(a.path.at(-1) ?? a);
    defenderTiles.set(a.id, k);
    claimed.add(k);
  }
  const pinned = enemies.some(h => !WEAPONS[h.weapon].melee && defenders.some(p =>
    distance(h,p) <= WEAPONS[h.weapon].range + (h.raiderRole==='sniper'?1.5:0) &&
    hasLineOfSight(s,p.x,p.y,h.x,h.y)));
  // Allow the current shot or short move to complete before changing cover.
  // Reassess immediately if a new fire or wall closes the approach.
  for (const p of defenders) {
    if (!p.drafted) continue;
    const blocked = p.path.some(pt => {
      const t = s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
      return !t || t.fire || !isTileWalkable(t);
    });
    if (tryDefenderCoverSelfStaunch(s, d, p, enemies, burning)) continue;
    const recoveringPath = !blocked && p.job.label === 'Falling back to recover' && p.path.length > 0;
    if (!recoveringPath && !blocked && !burning(p) && handsFreeActive(s) && evadeFire(s,p,claimed)) continue;
    const armed = handsFreeActive(s) && !WEAPONS[p.weapon].melee;
    const criticalWounded = handsFreeActive(s) && (p.hp < p.maxHp * .40 || (p.bleeding > 0.35 && p.hp < p.maxHp * .70) || (p.bleeding >= 1.2 && p.hp < p.maxHp * .55));
    const hasHealthyAlly = defenders.some(a => a !== p && a.hp >= a.maxHp * .45);
    // Stutter-step fire discipline: never march past a clear shot with a loaded weapon
    // unless critically wounded and disengaging or actively sidestepping an incoming round.
    if (!blocked && p.path.length && !burning(p) && handsFreeActive(s) &&
        !WEAPONS[p.weapon].melee && p.job.type === 'move' && p.attackCooldown <= 0 &&
        !(criticalWounded && hasHealthyAlly) && p.job.label !== sidestep &&
        p.job.label !== 'Falling back to recover' && defenseTarget(s,p)) {
      p.path = [];
      p.draftTargetX = p.draftTargetY = undefined;
      d.reconsider[p.id] = 0;
      continue;
    }
    if (blocked) p.path = [];
    if (!blocked && (p.path.length || !burning(p) && !fresh.includes(p) && d.reconsider[p.id] > s.gameTime)) continue;
    d.reconsider[p.id] = s.gameTime + (armed ? .15 : (criticalWounded && hasHealthyAlly ? .25 : 2.6));
    if (armed && !fresh.includes(p) && !burning(p) && p.attackCooldown<=0 && !(criticalWounded && hasHealthyAlly) && defenseTarget(s,p)) continue;
    const prevKey = defenderTiles.get(p.id);
    const sharedByOther = prevKey !== undefined && (
      s.pawns.some(dp => resident(dp) && dp.downed && tileKey(dp) === prevKey) ||
      Array.from(defenderTiles.entries()).some(([id, k]) => id !== p.id && k === prevKey)
    );
    if (prevKey !== undefined && !sharedByOther) claimed.delete(prevKey);
    position(s, p, enemies, claimed, p.id === d.reserve || p.hp < p.maxHp * .6 || WEAPONS[p.weapon].melee,pinned);
    defenderTiles.set(p.id, tileKey(p.path.at(-1) ?? p));
  }
  if (fresh.length && !d.alarm && handsFreeActive(s)) {
    const borrower = fresh.find(p => p.id === d.loan?.id);
    const lead = fresh.find(p => p.isMayor) ?? fresh[0];
    const backup = defenders.find(p => p.id === d.reserve);
    const actor = lead.id, plan = 'guard-' + d.started;
    const at = {actor, plan, x:lead.x, y:lead.y, knownBy:fresh.map(p => p.id)};
    const fact = emitLiving(s,{...at, kind:'fact',text: enemies.length === 1
      ? 'One hostile has entered the valley.' : enemies.length + ' hostiles have entered the valley.'});
    d.alarm = emitLiving(s,{...at,kind:'decision',causes:[fact],choice:'defend',alternative:'continue work',
      why:'An immediate threat to the camp.',next:'Stand down when the threat passes.',
      text:lead.name + ' calls for cover.' + (backup ? ' ' + backup.name + ' is on rescue duty.' : '')});
    const moved = fresh.filter(p => p.path.length > 0).length;
    emitLiving(s,{...at,kind:'effect',action:'assign',decision:d.alarm,target:'guard-duty',
      before:'0 newly drafted',after:fresh.length + ' newly drafted',
      text:fresh.length + (fresh.length === 1 ? ' defender on duty.' : ' defenders on duty.') +
        (d.rifles?.length ? ' Rifles issued: '+d.rifles.length+'.' : borrower ? ' ' + borrower.name + ' borrowed a pistol.' :
          moved ? ' ' + moved + ' moving to cover.' : ' Holding position.')});
  }
  const scales = evaluateBattleScales(s);
  d.commanderStance = scales.commanderStance;
  d.battleBalance = scales.balanceRatio;
  aid(s,d,defenders,enemies.length);
}

function detectHostileFlank(s: GameState, hostiles: Pawn[]): CardinalFlank {
  const avgX = hostiles.reduce((sum, h) => sum + h.x, 0) / Math.max(1, hostiles.length);
  const avgY = hostiles.reduce((sum, h) => sum + h.y, 0) / Math.max(1, hostiles.length);
  const dx = avgX - s.width / 2;
  const dy = avgY - s.height / 2;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'E' : 'W') : dy >= 0 ? 'S' : 'N';
}

/**
 * Going Medieval non-omniscient Raider Commander AI step.
 * Evaluates Battle Scales + observed enemy faction memory to drive
 * `probe`, `flank_push`, `siege_harass`, and `rout_retreat` stances,
 * assign sapper breachers to weak wooden walls, and record escaped-scout intel.
 */
export function stepRaiderCommanderAI(
  s: GameState,
  options: {
    applyRout?: boolean;
    assignBreachers?: boolean;
    recordScoutEscape?: boolean;
  } = {}
): CommanderStanceOrder | null {
  const hostiles = s.pawns.filter(threat);
  if (!hostiles.length) return null;

  const scales = evaluateBattleScales(s);
  const activeFlank = detectHostileFlank(s, hostiles);
  const factionId = hostiles.find((h) => h.factionId)?.factionId ?? 'raiders';
  const order = evaluateCommanderStance(s, { factionId, activeFlank, scales });

  if (s.defense) {
    s.defense.commanderStance = order.stance;
    s.defense.battleBalance = scales.balanceRatio;
  }

  if (options.assignBreachers && order.assignBreachers) {
    // Assign sapper/breacher raiders to nearest weak wooden wall/door within reasonable range
    const breachers = hostiles.filter((h) => (h.raiderRole === 'sapper' || h.raiderRole === 'breacher') && !h.breachTarget);
    if (breachers.length) {
      const weakWalls: Array<{ x: number; y: number }> = [];
      for (let y = 0; y < s.height; y++) {
        for (let x = 0; x < s.width; x++) {
          const st = s.tiles[y]?.[x]?.structure;
          if (st && st.hp > 0 && (st.type === 'wood_wall' || st.type === 'door')) {
            weakWalls.push({ x, y });
          }
        }
      }
      if (weakWalls.length) {
        for (const b of breachers) {
          let bestWall: { x: number; y: number } | null = null;
          let bestDist = Infinity;
          for (const w of weakWalls) {
            const dist = Math.hypot(w.x + 0.5 - b.x, w.y + 0.5 - b.y);
            if (dist < bestDist) {
              bestDist = dist;
              bestWall = w;
            }
          }
          if (bestWall) b.breachTarget = bestWall;
        }
      }
    }
  }

  if (options.applyRout && order.shouldRout) {
    for (const h of hostiles) {
      h.fleeing = true;
    }
    if (options.recordScoutEscape) {
      // Only observe what active raiders actually encountered on their flank
      let seenTurrets = 0;
      let seenStone = 0;
      let seenSandbags = 0;
      for (const h of hostiles) {
        const hx = Math.floor(h.x);
        const hy = Math.floor(h.y);
        for (let dy = -6; dy <= 6; dy++) {
          for (let dx = -6; dx <= 6; dx++) {
            const st = s.tiles[hy + dy]?.[hx + dx]?.structure;
            if (!st || st.hp <= 0) continue;
            if (st.type === 'turret' || st.type === 'mortar') seenTurrets += 1;
            else if (st.type === 'stone_wall') seenStone += 1;
            else if (st.type === 'sandbag') seenSandbags += 1;
          }
        }
      }
      const observedProfile =
        seenTurrets >= 1
          ? 'turret_nest'
          : seenStone >= 4
            ? 'stone_wall_ring'
            : seenSandbags >= 3
              ? 'sandbag_line'
              : 'open_lane';
      const losses = s.pawns.filter(
        (p) => (p.faction === 'raider' || p.faction === 'animal') && isAtCamp(p) && (p.dead || p.downed)
      ).length;
      recordEnemyScoutObservation(s, {
        factionId,
        flank: activeFlank,
        observedProfile,
        observedTurrets: Math.min(8, seenTurrets),
        observedCoverScore: Math.min(1, scales.defender.coverScore / 100),
        casualtiesSufferedHere: losses,
        scoutEscaped: true,
      });
    }
  }

  return order;
}
