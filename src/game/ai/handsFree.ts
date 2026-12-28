import { canWelcome } from './arrivals';
import { weaponQueue } from './weaponOrders';
import { isAtCamp } from '../character/journey';
import {
  addAlert,
  resolveArrivalEvent,
  resolvePostRaidProposal,
  resolveRaidNegotiation,
} from '../engine';
import { stepAutopilotLeaderTrading } from '../liveRuntimeBridge';
import {
  bedOfferState,
  respondToReciprocityOffer,
  reviewBedOffers,
} from '../social/social';
import { answerPromise, chooseServing } from '../story/campLife';
import type { Expedition, GameState, Pawn } from '../types';
import { announce } from '../world/campNews';
import { resolveExpeditionChoice } from '../world/livingWorld';
import { allowsDemand, emitLiving, handsFreeActive, revokeTribute } from './living';

export { stepAutopilotLeaderTrading } from '../liveRuntimeBridge';

// Store only the clocks. Invitations, rewards, ownership and expedition choices
// stay with the subsystem that validates and resolves them, including on reload.
interface Deadline { id: string; until: number }
export interface EventWait {
  arrival?: Deadline;
  demand?: Deadline;
}
export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  detail: string;
  deadline?: number;
}

const CHORE_GRACE_SEC = 15;
const choreTimers = new WeakMap<GameState, Map<string, number>>();
const RISKY_EXPEDITION_CHOICES = new Set([
  'assault',
  'ambush',
  'suppress_baffles',
  'breach_dome',
  'clear_ward',
  'rescue_assault',
]);

function colonyLeader(s: GameState): Pawn | undefined {
  const camp = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  return camp.find((p) => p.id === s.mayorId) ?? camp.find((p) => p.isMayor) ?? camp[0];
}

function choreReady(s: GameState, key: string, graceSec = CHORE_GRACE_SEC): boolean {
  let map = choreTimers.get(s);
  if (!map) {
    map = new Map<string, number>();
    choreTimers.set(s, map);
  }
  const until = map.get(key);
  if (until === undefined || !Number.isFinite(until) || until > s.gameTime + graceSec + 1) {
    map.set(key, s.gameTime + graceSec);
    return false;
  }
  if (s.gameTime < until) return false;
  map.delete(key);
  return true;
}

function selectSafeExpeditionChoice(s: GameState, exp: Expedition): string {
  const choices = exp.choices ?? [];
  if (choices.length === 0) return 'strip';
  const team = s.pawns.filter((p) => exp.pawnIds.includes(p.id) && !p.dead);
  const bestSkill = (skill: keyof Pawn['skills']) =>
    team.length > 0
      ? Math.max(...team.map((p) => (p.skills[skill] ?? 0) + (p.hasBionic ? 3 : 0)))
      : 0;

  const safeAnalytical = choices.find(
    (c) =>
      !RISKY_EXPEDITION_CHOICES.has(c.id) &&
      !c.requiresRanged &&
      c.skillCheck &&
      c.difficulty &&
      (c.skillCheck === 'intellectual' || c.skillCheck === 'medical') &&
      bestSkill(c.skillCheck) >= c.difficulty - 1
  );
  if (safeAnalytical) return safeAnalytical.id;

  const guaranteedSafe = choices.find(
    (c) => !c.skillCheck && !RISKY_EXPEDITION_CHOICES.has(c.id) && !c.requiresRanged
  );
  if (guaranteedSafe) return guaranteedSafe.id;

  const lowRisk = choices.find(
    (c) => !RISKY_EXPEDITION_CHOICES.has(c.id) && !c.requiresRanged
  );
  return (lowRisk ?? choices[0]).id;
}

function stepAutopilotLeaderChores(s: GameState) {
  if (s.gameOver || s.victory) return;

  // 1. Post-raid recovery proposals (triage injured / reinforce if safe steel buffer / ignore)
  const after = s.postRaidProposal;
  if (after && !after.resolvedChoice && choreReady(s, `post_raid:${after.id}`)) {
    const camp = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
    const hasCritical = camp.some((p) => p.downed || p.bleeding > 0);
    const hasInjured = hasCritical || camp.some((p) => p.hp < p.maxHp * 0.85);
    const meds = s.resources.medicine ?? 0;
    const medThreshold = hasCritical ? after.medicalCostMeds : after.medicalCostMeds + 1;
    let choice: 'triage' | 'reinforce' | 'ignore' = 'ignore';
    if (hasInjured && meds >= medThreshold) {
      choice = 'triage';
    } else if (
      weaponQueue(s).length === 0 &&
      (s.resources.steel ?? 0) >= after.reinforceCostSteel + 20
    ) {
      choice = 'reinforce';
    }
    resolvePostRaidProposal(s, choice);
    if (s.postRaidProposal && !s.postRaidProposal.resolvedChoice) {
      resolvePostRaidProposal(s, 'ignore');
    }
  }

  // 2. Expedition dilemmas (choose safe/balanced option after grace window)
  for (const exp of s.activeExpeditions ?? []) {
    if (exp.status !== 'dilemma') continue;
    if (!choreReady(s, `exp_dilemma:${exp.id}`)) continue;
    const choiceId = selectSafeExpeditionChoice(s, exp);
    resolveExpeditionChoice(s, exp.id, choiceId);
  }

  // 3. Reciprocity bed offers (accept when ready & no pending weapon orders; otherwise review/defer)
  for (const offer of s.reciprocityOffers ?? []) {
    if (offer.status !== 'pending') continue;
    if (!choreReady(s, `reciprocity:${offer.id}`)) continue;
    const st = bedOfferState(s, offer);
    if (st === 'ready' && weaponQueue(s).length === 0) {
      if (!respondToReciprocityOffer(s, offer.id, 'accept')) {
        respondToReciprocityOffer(s, offer.id, 'defer');
      }
    } else {
      reviewBedOffers(s);
      if (offer.status === 'pending') {
        respondToReciprocityOffer(s, offer.id, 'defer');
      }
    }
  }

  // 4. Camp life meal / promise arc (share meal or approve/release promise cleanly)
  const arc = s.campLife?.arc;
  if (arc?.stage === 'decide' && !arc.hidden && choreReady(s, `camp_arc_decide:${arc.id}`)) {
    chooseServing(s, 'split');
  } else if (arc?.stage === 'promise' && choreReady(s, `camp_arc_promise:${arc.id}`)) {
    let err = answerPromise(s, 'approve');
    if (err === 'The site changed. Review the new location.') {
      err = answerPromise(s, 'approve');
    }
    if (err && s.campLife?.arc?.stage === 'promise') {
      answerPromise(s, 'release');
    }
  }
}

export function arrivalBlocks(s: GameState) {
  return !!s.pendingEvent && !handsFreeActive(s);
}

export function decisionBlocks(s: GameState) {
  return arrivalBlocks(s) || (!!s.pendingRaidNegotiation && !handsFreeActive(s));
}

// A visitor profile has the same deadline as any other offer. Never take
// ownership of a manual pause, background pause or another open menu.
export function requestIncidentPause(s: GameState, reason: 'raid' | 'event', detail: string) {
  if (handsFreeActive(s)) {
    registerOffers(s);
    if (reason !== 'event' || !arrivalBlocks(s)) return;
  }
  if (s.speed === 0 || s.gameOver || s.victory) return;
  s.lastActiveSpeed = s.speed;
  s.speed = 0;
  s.pauseReason = reason;
  s.pauseDetail = detail;
}

function registerOffers(s: GameState) {
  const pending = s.pendingEvent;
  const demand = s.pendingRaidNegotiation;
  if (!pending && !demand && !s.eventWait) return;
  const timers = s.eventWait ??= {};
  if (pending) {
    if (timers.arrival?.id !== pending.id || !Number.isFinite(timers.arrival.until))
      timers.arrival = {id:pending.id, until:s.gameTime + 18};
  } else delete timers.arrival;
  if (demand) {
    if (timers.demand?.id !== demand.id || !Number.isFinite(timers.demand.until))
      timers.demand = {id:demand.id, until:s.gameTime + 8};
  } else delete timers.demand;
  if (!timers.demand && !timers.arrival) delete s.eventWait;
}

// Explicit one-use authority is separate from the deadline fallback. Spend
// through the normal parley command so the actual raiders must withdraw.
function tryTribute(s: GameState) {
  const demand = s.pendingRaidNegotiation;
  if (!s.living || !demand || typeof demand.id !== 'string' || !demand.id.trim() ||
      !Number.isSafeInteger(demand.raiderCount) || !allowsDemand(s,demand.id) ||
      s.eventWait?.demand?.id !== demand.id || s.eventWait.demand.until <= s.gameTime) return;
  const amount = demand.demandSilver;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 175 ||
      !Number.isFinite(s.resources.silver) || s.resources.silver - amount < 75) return;
  const attackers = s.pawns.filter(p=>p.faction==='raider' && !p.dead && !p.downed &&
    !p.fleeing && !p.awayOnExpeditionId).length;
  if (attackers < 4 || demand.raiderCount < 4) return;
  if (!resolveRaidNegotiation(s,true)) return;
  revokeTribute(s);
  const reason = attackers + ' active raiders. One payment authorized for this session.';
  s.living.tributeReceipt = {session:s.living.sessions, demand:demand.id,amount,
    balance:s.resources.silver,reason};
  (s.eventHistory ??= []).unshift({id:demand.id+'-payment',day:s.day,hour:s.hour,severity:'warn',
    title:'Paid '+amount+' silver to protect the camp',detail:reason+' '+s.resources.silver+' silver left.'});
  if (s.eventHistory.length>60) s.eventHistory.length=60;
}

export function stepOffers(s: GameState) {
  if (!handsFreeActive(s)) return;
  if (s.pendingEvent || s.pendingRaidNegotiation || s.eventWait) {
    registerOffers(s);
    tryTribute(s);
    if ((s.eventWait?.demand?.until ?? Infinity) <= s.gameTime) resolveRaidNegotiation(s, 'expired');
    if ((s.eventWait?.arrival?.until ?? Infinity) <= s.gameTime) {
      const pending = s.pendingEvent;
      const welcomed = canWelcome(s);
      const acceptedName = pending?.candidate?.name;
      if (resolveArrivalEvent(s, welcomed ? 'accept' : 'expired') && welcomed && acceptedName) {
        const note = `👑 Leader welcomed ${acceptedName} into the colony`;
        const leader = colonyLeader(s);
        const joinedPawn = pending
          ? s.pawns.find((p) => p.id === pending.candidate.id && p.faction === 'colony')
          : undefined;
        addAlert(
          s,
          'Leader Welcomed Newcomer',
          note,
          'good',
          joinedPawn?.x ?? leader?.x,
          joinedPawn?.y ?? leader?.y
        );
        if (leader) {
          announce(s, {
            actor: leader,
            other: joinedPawn,
            category: 'house',
            title: 'Leader Welcomed Newcomer',
            text: note,
            plan: `leader_welcome_${pending?.id ?? acceptedName}`,
          });
          emitLiving(s, {
            kind: 'effect',
            actor: leader.id,
            other: joinedPawn?.id,
            action: 'leader_welcome',
            plan: `leader_welcome_${pending?.id ?? acceptedName}`,
            text: note,
            x: joinedPawn?.x ?? leader.x,
            y: joinedPawn?.y ?? leader.y,
          });
        }
      }
    }
  }
  if (s.autopilot?.enabled === true) {
    stepAutopilotLeaderChores(s);
    if (s.trader?.available) {
      stepAutopilotLeaderTrading(s);
    }
  }
}

// Read-only projection. Order by danger, expiring choices and then personal
// decisions. No second copy of rewards, no confirmation implied by visibility.
export function eventInbox(s: GameState): InboxItem[] {
  const list: InboxItem[] = [];
  const demand = s.pendingRaidNegotiation;
  if (demand) list.push({id:demand.id, kind:'raid', title:'Tribute demand',
    detail:allowsDemand(s,demand.id) ? 'One payment allowed for 4+ raiders. Keep 75 silver.' :
      'Defend the camp. No silver will be paid.', deadline:s.eventWait?.demand?.until});
  const arrival = s.pendingEvent;
  if (arrival) list.push({id:arrival.id, kind:'arrival', title:arrival.title,
    detail:arrival.kind === 'traveler_offer' ? 'Visitor profile' : 'Without an invitation they will move on.',
    deadline:s.eventWait?.arrival?.until});
  const arc = s.campLife?.arc;
  if (arc?.stage === 'decide') list.push({id:arc.id,kind:'meal',title:'One serving left',
    detail:'The cook can share it if the crew can meet safely.', deadline:arc.started + 32});
  const after = s.postRaidProposal;
  if (after && !after.resolvedChoice) list.push({id:after.id,kind:'recovery',title:'After the attack',
    detail:'Reinforcement and extra supplies need your approval.'});
  const first = s.firstLight?.enabled ? s.firstLight : undefined;
  if (first?.riverWatch?.phase === 'answered')
    list.push({id:'river-reply-'+first.startedAt,kind:'invitation',
      title:(first.missingFriendName ?? 'A friend') + ' answered',detail:'Their invitation awaits your decision.'});
  if (first?.stage === 'stranger_choice' && !first.choiceMade &&
      s.pawns.some(p => p.id === first.strangerId && !p.dead))
    list.push({id:'visitor-'+first.strangerId,kind:'invitation',title:'A visitor from the treeline',
      detail:'No one will join or leave on a scouting trip without your decision.'});
  const jacket = s.storyPrototypes?.bedJacket;
  if (jacket?.stage === 'victim_waiting') list.push({id:jacket.eventId,kind:'jacket',
    title:'A reserved bed', detail:'A visitor needs a place to rest.', deadline:jacket.deadlineTime});
  const signal = s.storyPrototypes?.offBeatSignal;
  if (signal?.stage === 'heard') list.push({id:signal.eventId,kind:'signal',title:'Off-beat river signal',
    detail:'No scout will leave without orders.',deadline:signal.deadlineTime});
  for (const exp of s.activeExpeditions ?? []) if (exp.status === 'dilemma') {
    list.push({id:exp.id,kind:'expedition',title:exp.nodeName, detail:'The expedition is waiting for orders.'});
  }
  if (arc?.stage === 'promise') list.push({id:arc.id,kind:'promise',title:'A promise over supper',
    detail:'A personal commitment needs your approval.'});
  const plea = s.owedLifeArc;
  if (plea?.stage === 'quest_offered') list.push({id:plea.id,kind:'quest',
    title:plea.savedName + ' asks for help',detail:'No rescue trip will launch without you.'});
  for (const offer of s.reciprocityOffers ?? []) if (offer.status === 'pending' && bedOfferState(s,offer) === 'ready')
    list.push({id:offer.id,kind:'favor',title:offer.helperName+' offers help',detail:offer.reason});
  return list;
}
