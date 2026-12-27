import { bedOfferState } from '../social/social';
import { resolveArrivalEvent, resolveRaidNegotiation } from '../engine';
import type { GameState } from '../types';
import { allowsDemand, handsFreeActive, revokeTribute } from './living';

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

export function arrivalBlocks(s: GameState) {
  return !!s.pendingEvent && (!handsFreeActive(s) || s.pendingEvent.kind === 'traveler_offer');
}

export function decisionBlocks(s: GameState) {
  return arrivalBlocks(s) || (!!s.pendingRaidNegotiation && !handsFreeActive(s));
}

// A profile deliberately opened by the player has no deadline. Never take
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
  if (pending && pending.kind !== 'traveler_offer') {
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
  if (!handsFreeActive(s) || (!s.pendingEvent && !s.pendingRaidNegotiation && !s.eventWait)) return;
  registerOffers(s);
  tryTribute(s);
  if ((s.eventWait?.demand?.until ?? Infinity) <= s.gameTime) resolveRaidNegotiation(s, 'expired');
  if ((s.eventWait?.arrival?.until ?? Infinity) <= s.gameTime) resolveArrivalEvent(s, 'expired');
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
