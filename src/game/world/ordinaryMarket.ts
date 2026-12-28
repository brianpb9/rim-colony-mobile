import { emitLiving } from '../ai/living';
import { availableForAssignment, hasArrived } from '../character/journey';
import { hasLineOfSight } from '../engine';
import { canConverse } from '../social/bonds';
import { addPawnMemory } from '../social/social';
import type { GameState, Pawn } from '../types';
import { announce } from './campNews';
import type { FrontierLedger } from './economy';
import { keepsVigil } from './protection';
import { spendMarkedPay } from './lastPay';

type Account=FrontierLedger['accounts'][number];
type Depot=FrontierLedger['depots'][number];
type Offer={p:Pawn;a:Account;trade:string;units:number};
type Entry={
  day:number;hour:number;kind:'pay'|'sale'|'miss';actor:string;depot:string;
  black:boolean;amount:number;text:string;other?:string;
};
export type MarketMode='open'|'fair'|'off';
export type IndependentMarket={
  mode:MarketMode; paid:number;sales:number;missed:number;black:number;events:Entry[];
  manual?:boolean;
  visitor?:string;
  hired?:number;
  booked?:number;
};
export const marketMode=(mode:unknown):mode is MarketMode=>mode==='open'||mode==='fair'||mode==='off';
export const freshMarket=(mode:MarketMode):IndependentMarket=>({mode,paid:0,sales:0,missed:0,black:0,events:[]});
const whole=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function validMarket(m?:IndependentMarket):m is IndependentMarket {
  return !!m && marketMode(m.mode) && [m.paid,m.sales,m.missed,m.black].every(whole) &&
    (m.manual===undefined||typeof m.manual==='boolean') && (m.booked===undefined||whole(m.booked)) &&
    (m.hired===undefined && m.visitor===undefined || whole(m.hired!) && typeof m.visitor==='string') &&
    Array.isArray(m.events) && m.events.length<=12 && m.events.every(v=>v&&whole(v.day)&&whole(v.hour)&&
      v.hour<=23 && ['pay','sale','miss'].includes(v.kind) && whole(v.amount) && typeof v.black==='boolean' &&
      [v.actor,v.depot,v.text].every(t=>typeof t==='string') && (v.other===undefined||typeof v.other==='string'));
}

const canMeet=(s:GameState,p:Pawn)=>availableForAssignment(s,p) && hasArrived(s,p) && !p.drafted &&
  !p.bleeding && !p.mentalBreakType && p.mentalBreakUntil<=s.gameTime && (p.age??18)>=18 &&
  !p.isYouth && !['sleep','rescue','tend','firefight','attack','bury'].includes(p.job.type);
const alarm=(s:GameState)=>s.defense || s.pendingRaidNegotiation || s.pawns.some(p=>
  !p.dead && !p.downed && !p.fleeing && !p.awayOnExpeditionId && (p.faction==='raider'||p.faction==='animal'));

function merchant(s:GameState,e:FrontierLedger,d:Depot) {
  const f=s.factions?.find(x=>x.id===d.id), black=f?.kind==='pirate';
  if(!f || !e.independent || e.independent.mode==='off' ||
     (black ? e.independent.mode!=='open' : f.goodwill<0))return;
  const road=e.roads.filter(r=>(r.a===d.id||r.b===d.id) && r.closedUntil<=s.day)
    .sort((a,b)=>b.loads-a.loads || b.trust-a.trust)[0];
  if(!road)return;
  return {d,road,black,name:f.name,price:black?1:2,drink:black?'smoked tea':'bark tea'};
}
type Merchant=NonNullable<ReturnType<typeof merchant>>;

function record(s:GameState,m:IndependentMarket,shop:Merchant,p:Pawn,kind:Entry['kind'],
  amount:number,text:string,title?:string,other?:Pawn){
  const plan='market-'+s.day+'-'+shop.d.id;
  m.events.unshift({day:s.day,hour:Math.floor(s.hour),actor:p.id,kind,depot:shop.d.id,
    black:shop.black,amount,text,other:other?.id});
  if(m.events.length>12)m.events.length=12;
  if(shop.black && kind!=='miss')m.black++;
  const action=kind==='pay'?'marketPay':kind==='sale'?'marketSale':'marketMiss';
  emitLiving(s,{kind:'effect',action,plan,actor:p.id,other:other?.id,x:p.x,y:p.y,text,
    target:shop.name,knownBy:other?[p.id,other.id]:[p.id]});
  if(title)announce(s,{category:'market',actor:p,other,title,text,plan});
}

// A visiting supplier buys one practical demonstration, not any of the
// colony's output. Its own staff turn their wood and stone into a tool
// flask for the next production cycle. No colony order or dispatch is used.
export function licenseWork(s:GameState,e:FrontierLedger,offers:Offer[]) {
  const m=e.independent;
  if(!m || m.mode==='off' || s.hour<6 || s.hour>=18 || alarm(s))return;
  const workers=offers.filter(w=>canMeet(s,w.p));
  for(const {a} of workers)a.workedDay=s.day;
  if(!workers.length || m.hired===s.day)return;
  const {p,a,trade,units}=workers.sort((x,y)=>y.units-x.units || y.a.earned-x.a.earned)[0];
  // Struggling households attract smugglers, but any empty chest, shortage
  // or embargo can change the bid. A different supplier gets first refusal.
  const poor=e.accounts.some(x=>x.short>0 && x.silver<(x.missedPrice||1));
  const contact=poor && (s.worldNodes?.some(n=>n.kind==='smuggler' && (n.visits??0)>0) ||
    s.pawns.some(c=>canMeet(s,c) && (c.secretTrait?.id==='smuggler_contact'||c.secretTrait?.id==='ex_pirate')));
  const bids=e.depots.flatMap(d=>{
    const shop=merchant(s,e,d);
    if(!shop || d.stock.wood<2 || d.stock.stone<1 || d.flasks>=30 || shop.black && (!contact||keepsVigil(s,p.id)))return [];
    const wage=(shop.black?4:3)+Number(units>=3);
    if(d.silver<wage)return [];
    const score=Number(d.id!==m.visitor)*10 + wage*4 +
      Number(shop.road.trust>=4) + Math.min(3,Math.floor(d.silver/40));
    return [{shop,wage,score}];
  });
  if(!bids.length)return;
  const {shop,wage}=bids.sort((x,y)=>y.score-x.score)[0], {d}=shop;
  if(![a.silver+wage,a.earned+wage,m.paid+wage].every(whole))return;
  const first=!m.paid, shadow=shop.black&&!m.black;
  d.stock.wood--;d.stock.stone--;d.flasks++;
  d.silver-=wage;
  a.silver+=wage;a.earned+=wage;
  m.paid+=wage;m.visitor=d.id;m.hired=s.day;
  const text=shop.name+' paid '+p.name+' '+wage+' silver for a '+trade.toLowerCase()+' demonstration.';
  record(s,m,shop,p,'pay',wage,text,shadow?'Black market wages':first?'First private wages':undefined);
}

// The offer is only a quote. It cannot be exported or banked; every cup
// is brewed at the instant of sale from the visitor's remaining stock.
export function visitorQuote(s:GameState,e:FrontierLedger) {
  const m=e.independent;
  if(!m || m.hired!==s.day || m.manual || e.price || alarm(s))return;
  const depot=e.depots.find(d=>d.id===m.visitor);
  const shop=depot&&merchant(s,e,depot);
  if(!shop)return;
  const stock=Math.min(shop.road.trust>=4?3:2,depot.stock.wood);
  if(!stock)return;
  const line=s.pawns.flatMap(p=>{
    const a=e.accounts.find(v=>v.id===p.id);
    const wantsBreak=p.mood<75 || (p.joy??100)<65;
    const celebrate=a?.workedDay===s.day && (p.mood<84 || (p.joy??100)<75 || p.trait==='Gourmand' ||
      m.events.some(x=>x.day===s.day && x.actor===p.id && x.kind==='pay'));
    return a && a.lastDrink!==s.day && canMeet(s,p) && (wantsBreak||celebrate)?[{p,a}]:[];
  }).sort((a,b)=>a.p.mood-b.p.mood);
  return {...shop,stock,line};
}

type Thought=(s:GameState,p:Pawn,id:string,label:string,moodDelta:number)=>void;
export function visitMarket(s:GameState,e:FrontierLedger,thought:Thought) {
  const m=e.independent, shop=visitorQuote(s,e);
  if(!m || !shop)return;
  const {d,road,price,black,drink}=shop;
  const buyers:Pawn[]=[], misses:typeof shop.line=[];
  for(const {p,a} of shop.line){
    if(buyers.length>=shop.stock)break;
    if(a.silver<price){
      misses.push({p,a});
      continue;
    }
    if(!whole(d.silver+price))continue;
    spendMarkedPay(s,p.id,price);
    d.silver+=price;d.stock.wood--;
    a.silver-=price;a.lastDrink=s.day;a.short=0;
    delete a.missedPrice;
    p.thoughts=p.thoughts.filter(t=>t.id!=='priced_out');
    thought(s,p,'market_tea',black?'Smoked tea after work':'Bark tea after work',3);
    buyers.push(p);
    const prior=road.trust;
    if(buyers.length===1){
      road.trust=Math.max(-5,Math.min(6,road.trust+(black?-2:1)));
      if(road.trust<=-3)road.closedUntil=s.day+3;
    }
    const text=p.name+' paid '+shop.name+' '+price+' silver for '+drink+'.'+
      (road.trust!==prior?' Road trust '+prior+' → '+road.trust+'.':'');
    record(s,m,shop,p,'sale',price,text,!m.sales?'First tea sale':
      black && buyers.length===1 && road.closedUntil>s.day?'Smuggling closed a road':undefined);
    m.sales++;
  }
  for(const {p,a} of misses){
    a.missedPrice=price;
    a.short=Math.min(5,a.short+1);
    m.missed++;
    if(a.short>=2)thought(s,p,'priced_out','Priced out at the market',-3);
    // A grievance requires personally seeing a buyer while shut out twice.
    // No resentment toward someone sleeping, behind a wall or elsewhere.
    const other=a.short===2?buyers.find(q=>canConverse(p,q) && hasLineOfSight(s,p.x,p.y,q.x,q.y)):undefined;
    const text=p.name+' had '+a.silver+' of '+price+' silver for '+drink+'.'+
      (other?' Seeing '+other.name+' buy a cup stung. Trust −4.':'');
    if(other)addPawnMemory(s,p,{kind:'chat',eventId:'tea-'+s.day+'-'+p.id,otherId:other.id,
      otherName:other.name,moodDelta:0,opinionDelta:-4,summary:text});
    record(s,m,shop,p,'miss',price,text,a.short===2?(other?'A bitter cup':'Priced out twice'):undefined,other);
  }
}

/**
 * Wave 8 (W8-E): Clanfolk Inn & Seasonal Market Bridge.
 * Summarizes independent market activity alongside active seasonal lodging guests
 * without mutating `IndependentMarket` save schema (`validMarket`).
 */
export interface SeasonalInnMarketReport {
  marketMode: MarketMode;
  independentWagesPaid: number;
  independentTeaSales: number;
  activeInnGuests: number;
  totalInnSilverEarned: number;
  totalGuestWorkHours: number;
  averageGuestHospitality: number;
}

export function getSeasonalInnMarketReport(s: GameState): SeasonalInnMarketReport {
  const m = s.economy?.independent;
  const geo = (s as GameState & {
    geopoliticsLegacy17?: {
      lodgingGuests?: Array<{
        status: string;
        silverPaid: number;
        workHoursContributed: number;
        hospitalityScore: number;
      }>;
    };
  }).geopoliticsLegacy17;
  const guests = Array.isArray(geo?.lodgingGuests) ? geo.lodgingGuests : [];
  const staying = guests.filter((g) => g.status === 'staying');
  const totalInnSilverEarned = guests.reduce((sum, g) => sum + (g.silverPaid || 0), 0);
  const totalGuestWorkHours = guests.reduce((sum, g) => sum + (g.workHoursContributed || 0), 0);
  const avgHosp =
    staying.length > 0
      ? Math.round(staying.reduce((sum, g) => sum + (g.hospitalityScore || 0), 0) / staying.length)
      : 0;

  return {
    marketMode: m && marketMode(m.mode) ? m.mode : 'off',
    independentWagesPaid: m?.paid ?? 0,
    independentTeaSales: m?.sales ?? 0,
    activeInnGuests: staying.length,
    totalInnSilverEarned,
    totalGuestWorkHours,
    averageGuestHospitality: avgHosp,
  };
}

export function recordGuestMarketGossip(
  s: GameState,
  guestName: string,
  originFactionName: string,
  gossipText: string
): void {
  const actor = s.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId);
  if (!actor) return;
  emitLiving(s, {
    kind: 'effect',
    action: 'marketGossip',
    plan: `inn-gossip-${s.day}`,
    actor: actor.id,
    x: actor.x,
    y: actor.y,
    text: `${guestName} (${originFactionName}) shared road gossip: ${gossipText}`,
    target: originFactionName,
    knownBy: [actor.id],
  });
}

