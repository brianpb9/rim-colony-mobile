import { FreightChart } from './FreightChart';
import { useState } from 'react';
import { FlaskConical, Landmark, Route } from 'lucide-react';
import { pantry } from '../game/recipes';
import { visitorQuote } from '../game/world/ordinaryMarket';
import { payCases } from '../game/world/lastPay';
import type { GameState } from '../game/types';
import {
  batchBlock, economyAction, economyView, livelihoodOf, quotation, routeName, routeStatus,
  standingStatus, stallPreview, heldCordial, type FrontierLedger, type EconomyAction
} from '../game/world/economy';

const card='rounded-xl bg-[#101b1f] border border-[#36494f] p-3 space-y-2';
const title='text-base font-bold leading-tight text-[#f5e8c9]';
const hint='text-xs leading-relaxed text-[#b9cccf]';
const row='flex flex-wrap items-center justify-between gap-2';
const button='min-h-11 px-3 py-2 rounded-xl text-xs font-bold flex-auto disabled:opacity-45 disabled:cursor-not-allowed ';
const action=button+'rim-btn-steel';
const active=button+'rim-btn-brass';
const tabs=[['Wages',Landmark],['Craft',FlaskConical],['Routes',Route]] as const;

function StandingOrders({s,e,act}:{s:GameState;e:FrontierLedger;act:(x:EconomyAction)=>void}){
  const [product,chooseProduct]=useState<'flask'|'cordial'>('flask');
  const [target,chooseTarget]=useState<3|6|9>(6);
  const [skill,chooseSkill]=useState<0|5|9>(0);
  const [limit,chooseLimit]=useState<2|4|6>(4);
  const t=e.standing, status=standingStatus(s,e), kind=t?.kind??product;
  const best=e.depots.map(d=>({d,q:quotation(s,e,d)})).filter(x=>!x.q.blocked && x.d.silver>=x.q[kind])
    .sort((a,b)=>b.q[kind]-a.q[kind])[0];
  const flasks=kind==='flask', stock=e[kind], amount=t?.remaining??limit;
  const selectClass='w-full min-h-11 px-2 rounded-lg bg-[#1a2a30] border border-[#3f5558] text-sm text-[#f7e6bd]';
  return <section className={card}>
    <div className={row}><h4 className={title}>Standing order</h4>
      <span className="text-xs font-bold text-[#f5c779]">{!t?'Off':!amount?'Finished':!status?.active?'On hold':status.blocked?'Waiting':'Active'}</span></div>
    {t && status?<div className="space-y-2">
      <p className="font-semibold">{stock} / {t.target} {flasks?'flasks':'cordial'} · {amount} of {t.limit} batches left</p>
      <p className={hint}>{t.skill?'Skill '+t.skill+' or higher':'Any skill level'}{amount>0?' · Next stage · '+(status.kind==='flask'?'Fire flasks':'Bottle cordial'):''}</p>
      {status.blocked?<p className="text-amber-200 text-xs" role="status">{status.blocked}</p>:
        <p className={hint}>Waiting for {status.kind==='flask'?'construction, mining or cooking':'harvesting or cooking'}.
          {' '}Eligible now · {status.crew.map(p=>p.name).join(', ')}</p>}
      <div className={row}>
        {!!amount && <button type="button" className={action} onClick={()=>act({type:status.active?'hold':'renew'})}>
          {status.active?'Pause order':'Renew order'}</button>}
        <button type="button" className={action} onClick={()=>act({type:'endStanding'})}>{amount?'End order':'Clear order'}</button>
      </div>
    </div>:<>
      <p className={hint}>Set a stock ceiling. Refill only when three more fit. Cordial includes making missing flasks. Each stage uses one batch.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={hint}>Product
          <select aria-label="Product" className={selectClass} value={product} onChange={ev=>chooseProduct(ev.target.value==='flask'?'flask':'cordial')}>
            <option value="flask">Flasks</option><option value="cordial">Cordial</option>
          </select>
        </label>
        <label className={hint}>Stock ceiling
          <select aria-label="Stock ceiling" className={selectClass} value={target} onChange={ev=>chooseTarget(Number(ev.target.value) as typeof target)}>
            {[3,6,9].map(n=><option key={n}>{n}</option>)}
          </select>
        </label>
        <label className={hint}>Minimum skill
          <select aria-label="Minimum skill" className={selectClass} value={skill} onChange={ev=>chooseSkill(Number(ev.target.value) as typeof skill)}>
            <option value={0}>Any</option><option value={5}>5</option><option value={9}>9</option>
          </select>
        </label>
        <label className={hint}>Batch limit
          <select aria-label="Batch limit" className={selectClass} value={limit} onChange={ev=>chooseLimit(Number(ev.target.value) as typeof limit)}>
            {[2,4,6].map(n=><option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
    </>}
    {!!amount && <div className={hint}>
      <p>Each firing uses 4 stone and 3 wood for 3 flasks.</p>
      {!flasks && <p>Each bottling uses 3 flasks and 2 berries for 3 cordial. Keep 2 raw food per resident.</p>}
      <p>One batch per hour after matching work. Waits for safety, reserves and one-time orders. Renew after loading.</p>
    </div>}
    <p className="text-xs text-[#9edac4]">{best?'Best offer today · '+routeName(s,best.d.id)+' pays '+best.q[kind]+' silver each.':'No buyers available today.'} Sales are manual in Routes.</p>
    {!t && <button type="button" className={action+' w-full'} onClick={()=>act({type:'standing',kind:product,target,skill,limit})}>
      Authorize up to {limit} batches</button>}
  </section>;
}

function PrivateTrade({s,e,act}:{s:GameState;e:FrontierLedger;act:(x:EconomyAction)=>void}){
  const m=e.independent!;
  const tonight=s.hour<18 && !heldCordial(s,e)?visitorQuote(s,e):undefined;
  let seats=tonight?.stock??0;
  const misses=tonight?.line.filter(({a})=>{
    if(!seats)return false;
    if(a.silver<tonight.price)return true;
    seats--;
    return false;
  });
  const modes=[['open','Open'],['fair','Fair only'],['off','Off']] as const;
  return <section className={card}>
    <div className={row}>
      <h4 className={title}>Independent trade</h4>
      <span className="text-xs font-semibold text-[#9edac4]">Private purses</span>
    </div>
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Independent trade">
      {modes.map(([mode,label])=><button key={mode} type="button" aria-pressed={m.mode===mode}
        className={(m.mode===mode?active:action)+' !px-1'} onClick={()=>act({type:'independent',mode})}>{label}</button>)}
    </div>
    <p className={hint}>{m.mode==='off'?'Outside work and visiting sellers are paused. Residents keep their earnings.':
      m.mode==='fair'?'Only licensed suppliers can hire or sell. No black market.':
      'Merchants pay for work demonstrations. A local contact can bring smugglers when a worker is priced out. They pay more and sell cheaper tea.'}</p>
    {m.mode!=='off' && <div className="space-y-1.5 border-t border-[#33484f] pt-2">
      {tonight?<div>
        <p className={tonight.black?'text-amber-200':'text-[#9edac4]'}>{tonight.name} · {tonight.black?'Black market':'Fair trade'}</p>
        <p>18:00 · {tonight.stock} cups of {tonight.drink} · {tonight.price} silver each</p>
        <p className={hint}>{routeName(s,tonight.road.a)} ↔ {routeName(s,tonight.road.b)} · Trust {tonight.road.trust} → {Math.max(-5,Math.min(6,tonight.road.trust+(tonight.black?-2:1)))} on first sale.</p>
        {!!misses?.length && <p className="mt-1 text-xs text-amber-200">Short on silver now · {misses.map(x=>x.p.name).join(', ')}. Give relief below.</p>}
      </div>:<p className={hint}>{
        e.price || m.manual?'Your stall setting keeps visiting sellers out.':
        s.hour>=18?'Tonight’s market has ended.':heldCordial(s,e)?'Sponsored cordial takes priority tonight.':
        m.hired===s.day?'No visiting seller available right now.':
        m.booked===s.day?'Colony orders claimed today’s shift.':'Waiting for paid work and an open route.'
      }</p>}
      {m.manual && !e.price && <button type="button" className={action+' w-full'} onClick={()=>act({type:'invite'})}>Allow visiting sellers again</button>}
    </div>}
    <p className={hint}>{m.paid} silver earned · {m.sales} cups sold · {m.missed} missed on price · {m.black} black market deals</p>
    {m.events[0] && <p className="text-xs text-[#f5c779]">D{m.events[0].day} · {m.events[0].text}</p>}
    <details>
      <summary className="font-semibold min-h-10 py-2 cursor-pointer">Terms and recent trades</summary>
      <div className={hint+' space-y-2'}>
        <p>6:00–18:00 · One adult can earn 3–5 silver after completing work. Your payroll and workshop have first claim. The depot pays from its own chest and uses 1 wood and 1 stone to make a tool flask.</p>
        <p>Merchants use their own wood to brew tea. Adults who worked or need a break can buy one cup for +3 mood. Two misses on price cost 3 mood. A nearby buyer may draw resentment.</p>
        <p>Fair tea costs 2 silver and builds road trust. Smoked tea costs 1 and hurts trust. A road can close for three days. Switch to Fair only before dusk to turn away smugglers.</p>
        {m.events.map((event,i)=><p className="border-t border-[#33484f] pt-1" key={i}>
          D{event.day} · {event.hour}:00 · {event.black?'Black market':'Fair'} · {event.text}
        </p>)}
      </div>
    </details>
  </section>;
}

export function FrontierEconomy({s,save}:{s:GameState;save:()=>void}) {
  const [tab,select]=useState(0);
  const [message,setMessage]=useState('');
  const e=economyView(s), r=s.resources;
  const residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  const stall=stallPreview(s,e);
  const poor=residents.filter(p=>livelihoodOf(s,p).poor).length;
  function act(x:EconomyAction) {
    if(economyAction(s,x)){
      setMessage(s.economy!.receipts[0]);
      save();
    } else setMessage('Order unavailable. Check current stock and terms.');
  }
  return <div className="space-y-3">
    <div className={row}>
      <h3 className="rim-display text-xl font-bold">Colony ledger</h3>
      <span className="text-[#f5c779] font-semibold tabular-nums">{r.silver} silver</span>
    </div>
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Colony ledger">
      {tabs.map(([label,Icon],i)=><button type="button" key={label} aria-pressed={i===tab}
        className={(i===tab?active:action)+' flex items-center justify-center gap-1 !px-1'}
        onClick={()=>{select(i);setMessage('');}}><Icon size={15}/>{label}</button>)}
    </div>
    {message && <p className="text-xs text-[#9edac4]" role="status">{message}</p>}

    {tab===0 && <>
      <PrivateTrade s={s} e={e} act={act}/>
      <section className={card}>
        <div className={row}><h4 className={title}>Household purses</h4>
          {!!poor && <span className="text-amber-300">{poor} in hardship</span>}</div>
        {!payCases(s).length && <p className={hint}>At burial, workers leave their remaining wages behind. Follow their last pay in Households.</p>}
        <p className={hint}>Basic rations stay free. Below 30 food with no supplies, or missing two stall purchases on price, leads to hardship. Six saved silver brings independence.</p>
        {residents.map(p=>{
          const a=e.accounts.find(x=>x.id===p.id), job=livelihoodOf(s,p);
          return <div key={p.id} className="flex gap-2 items-center justify-between border-t border-[#33484f] pt-2">
            <div className="min-w-0">
              <p className="font-bold text-white">{p.name} · {job.silver} silver</p>
              <p className={hint}>{job.trade} · <span className={job.poor?'text-amber-300':''}>{job.className}</span></p>
              <p className={hint}>{job.earned} earned{a?.short?' · '+a.short+' priced out':''}</p>
            </div>
            <button type="button" className={action+' !flex-none'} aria-label={'Give 3 silver to '+p.name}
              disabled={!a||!!p.awayOnExpeditionId||a.lastAid===s.day||r.silver<3} onClick={()=>act({type:'grant',id:p.id})}>
              {a?.lastAid===s.day?'Paid today':p.awayOnExpeditionId?'Away':'Give 3 silver'}</button>
          </div>;
        })}
      </section>
      <section className={card}>
        <div className={row}>
          <h4 className={title}>Piecework</h4>
          <span className="text-[#f5c779]">{e.budget?e.budget+' silver left':'Off'}</span>
        </div>
        {e.budget>0?<>
          <p>Pay {e.wage} silver per piece until the fund runs out. No automatic refill.</p>
          <button type="button" className={action+' w-full'} onClick={()=>act({type:'withdraw'})}>Stop and return unspent silver</button>
        </>:<>
          <p>Reserve 12 silver for the next completed jobs. Lowest balance gets paid first.</p>
          <div className={row}>
            {([1,3] as const).map(wage=><button key={wage} type="button" className={action} disabled={r.silver<12}
              onClick={()=>act({type:'fund',wage})}>Fund {12/wage} × {wage} silver</button>)}
          </div>
        </>}
        <p className={hint}>One piece per build, mining tile, meal cooked, harvest, rescue, treatment, expedition return, raider downed or 10 research points. Settles hourly.</p>
      </section>
    </>}
    {tab===1 && <>
      <section className={card}>
        <div className={row}><h4 className={title}>Hearth workshop</h4><span>{e.flask} flasks · {e.cordial} cordial</span></div>
        <p className={hint}>{r.stone} stone · {r.wood} wood · {pantry(s).berries} berries in {r.raw_food} raw food</p>
        {(['flask','cordial'] as const).map(k=>{
          const flask=k==='flask', waiting=e.batch?.kind===k, why=batchBlock(s,k,e);
          return <div key={k} className="border-t border-[#33484f] pt-2 space-y-1.5">
            <p className="font-semibold text-[#f7e6bd]">{flask?'4 stone + 3 wood → 3 flasks':'3 flasks + 2 berries → 3 cordial'}</p>
            <p className={hint}>{flask?'Fire stoneware alongside the next completed build, mining tile or meal.':'Bottle berry cordial alongside the next harvest or meal cooked.'}</p>
            {why && <p className="text-xs text-amber-200">{why}</p>}
            <button type="button" className={action+' w-full'} disabled={!!e.batch&&!waiting} onClick={()=>act(waiting?{type:'cancel'}:{type:'batch',kind:k})}>
              {waiting?'Cancel pending batch':flask?'Order 3 flasks':'Order 3 cordial'}</button>
          </div>;
        })}
        <p className={hint}>One batch per order. A safe campfire and materials are required at the hourly check. Until then, you can cancel for free.</p>
      </section>
      <StandingOrders s={s} e={e} act={act}/>
      <section className={card}>
        <div className={row}><h4 className={title}>Evening stall</h4><span>{e.cordial} left</span></div>
        <p>At 18:00, awake, stable residents below 75 mood can buy one bottle each. Drafted residents skip the stall. Lowest mood first.</p>
        <div className={row}>{([0,1,3] as const).map(price=><button type="button" key={price} aria-pressed={e.price===price}
          onClick={()=>act({type:'price',price})} className={e.price===price?active:action}>{price?price+' silver':'Closed'}</button>)}</div>
        <p className={hint}>Sales return silver to the colony. Drinking gives +6 mood for 18 hours. Being priced out twice costs 3 mood. Choosing any setting here, including Closed, stops visiting sellers. Invite them again under Wages.</p>
        <div className="pt-2 border-t border-[#33484f] space-y-2">
          <h4 className={title}>Sponsor tonight</h4>
          {s.hour>=18?<p className={hint}>Tonight’s stall has closed. Reserve again tomorrow.</p>:<>
            <p className={hint}>Set aside up to 3 bottles for people who cannot afford one. With the stall closed, empty purses qualify. Free servings come first at 18:00. Unused stock returns to the stall. Loading a save releases the hold.</p>
            {stall.held?<button type="button" className={action+' w-full'} onClick={()=>act({type:'releaseSponsor'})}>Release {stall.held} reserved</button>:
              <div className={row}>{([1,2,3] as const).map(count=><button key={count} type="button" className={action} disabled={e.cordial<count}
                onClick={()=>act({type:'sponsor',count})}>Reserve {count}</button>)}</div>}
            {!!stall.held && <p className={hint}>Would serve now · {stall.guests.map(x=>x.p.name).join(', ')||'No eligible guests'}</p>}
            {!!stall.missed.length && <p className="text-xs text-amber-200">Would miss on price · {stall.missed.map(x=>x.p.name+(x.a.short?' (−3 mood)':'')).join(', ')}</p>}
          </>}
        </div>
      </section>
    </>}
    {tab===2 && <>
      <section className={card}>
        <FreightChart s={s} e={e}/>
        <h4 className={title}>Freight agreements</h4>
        <p className={hint}>Neighbors produce, consume and trade at midnight. Mutual shipments lower fees. Missed loads can close a road for three days.</p>
        {e.roads.map(link=><div key={link.a+link.b} className="border-t border-[#33484f] pt-2">
          <p>{routeName(s,link.a)} ↔ {routeName(s,link.b)}</p>
          <div className={row+' '+hint}><span>{link.loads} loads · Trust {link.trust}</span>
            <span className={link.closedUntil>s.day?'text-amber-300':'text-[#9edac4]'}>{routeStatus(link,s.day)}{link.closedUntil>s.day?' to D'+link.closedUntil:''}</span></div>
        </div>)}
        <p className={hint}>One dispatch per faction per day. Trade adds 2 goodwill. From 25 goodwill, imports cost less and exports earn more.</p>
      </section>
      {e.depots.map(d=>{
        const q=quotation(s,e,d), f=s.factions?.find(x=>x.id===d.id);
        const send=(deal:'buy'|'flask'|'cordial'|'relief')=>act({type:'deal',day:s.day,id:d.id,deal,amount:deal==='relief'?6:q[deal]});
        return <section className={card} key={d.id}>
          <div className={row}><h4 className={title}>{routeName(s,d.id)}</h4><span>Goodwill {f?.goodwill}</span></div>
          <p className={hint}>{d.stock.wood} wood · {d.stock.steel} steel · {d.stock.stone} stone · {d.silver} silver</p>
          {!!q.congestion && <p className="text-xs text-[#ecc384]">Shortage · imports cost 1 extra silver until freight arrives.</p>}
          {q.blocked ? <p>{q.blocked}</p> : <>
            <button type="button" className={action+' w-full'} disabled={r.silver<q.buy||d.stock[d.product]<6} onClick={()=>send('buy')}>
              Buy 6 {d.product} for {q.buy} silver</button>
            <div className={row}>
              {(['flask','cordial'] as const).map(k=><button type="button" key={k} className={action} onClick={()=>send(k)}
                disabled={!e[k]||d.silver<q[k]||(k==='cordial'&&e.cordial<=heldCordial(s,e))}>Sell 1 {k} · {q[k]} silver</button>)}
            </div>
          </>}
          {d.visit!==s.day && <button type="button" className={action+' w-full'} disabled={!q.canSend||d.stock.wood>54} onClick={()=>send('relief')}>
            Give 6 wood · +8 goodwill{q.relief?' · Reopen talks':''}</button>}
        </section>;
      })}
      <p className={hint}>Flasks boost a buyer’s next output. Cordial eases shortages. A gift repairs the most strained route. Hostile factions require 0 goodwill to trade.</p>
    </>}
    <details className={card} open={tab===2}>
      <summary className="cursor-pointer font-semibold text-[#f5c779] min-h-8">{tab===2?'Freight news':'Local receipts'}</summary>
      {(tab===2?e.news:e.receipts).map((line,i)=><p key={i} className={hint}>{line}</p>)}
      {!(tab===2?e.news:e.receipts).length && <p className={hint}>No activity recorded yet.</p>}
    </details>
  </div>;
}
