import { FreightChart } from './FreightChart';
import { useState } from 'react';
import { FlaskConical, Landmark, Route } from 'lucide-react';
import { pantry } from '../game/recipes';
import type { GameState } from '../game/types';
import {
  batchBlock, economyAction, economyView, livelihoodOf, quotation, routeName, routeStatus,
  type EconomyAction
} from '../game/world/economy';

const card='rounded-xl bg-[#101b1f] border border-[#36494f] p-3 space-y-2';
const title='text-base font-bold leading-tight text-[#f5e8c9]';
const hint='text-xs leading-relaxed text-[#b9cccf]';
const row='flex flex-wrap items-center justify-between gap-2';
const button='min-h-11 px-3 py-2 rounded-xl text-xs font-bold flex-auto disabled:opacity-45 disabled:cursor-not-allowed ';
const action=button+'rim-btn-steel';
const active=button+'rim-btn-brass';
const tabs=[['Wages',Landmark],['Craft',FlaskConical],['Routes',Route]] as const;

export function FrontierEconomy({s,save}:{s:GameState;save:()=>void}) {
  const [tab,select]=useState(0);
  const [message,setMessage]=useState('');
  const e=economyView(s), r=s.resources;
  const residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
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
      <section className={card}>
        <div className={row}><h4 className={title}>Household purses</h4>
          {!!poor && <span className="text-amber-300">{poor} in hardship</span>}</div>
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
      <section className={card}>
        <div className={row}><h4 className={title}>Evening stall</h4><span>{e.cordial} left</span></div>
        <p>At 18:00, awake, stable residents below 75 mood can buy one bottle each. Drafted residents skip the stall. Lowest mood first.</p>
        <div className={row}>{([0,1,3] as const).map(price=><button type="button" key={price} aria-pressed={e.price===price}
          onClick={()=>act({type:'price',price})} className={e.price===price?active:action}>{price?price+' silver':'Closed'}</button>)}</div>
        <p className={hint}>Sales return silver to the colony. Drinking gives +6 mood for 18 hours. Being priced out twice costs 3 mood. Closing the stall keeps bottles for export.</p>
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
                disabled={!e[k]||d.silver<q[k]}>Sell 1 {k} · {q[k]} silver</button>)}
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
