import {WorkshopReport} from './WorkshopReport';
import {KitchenOrders} from './KitchenOrders';
import {WeaponOrders} from './WeaponOrders';
import {isAtCamp} from '../game/character/journey';
import { useState } from 'react';
import type {GameState} from '../game/types';
import {STRUCTURES,TECH_TREE} from '../game/constants';
import {workshop,workshopRecipes,issue,output,jobInfo,placeBatch,cancelBatch,type Product} from '../game/ai/workshop';
import {clothStock} from '../game/character/wardrobe';
import {TailorShop} from './TailorShop';

export const stations=['sewing_table','mill','forge','herb_bench'] as const;
export type Station=typeof stations[number];
const button='min-h-11 px-3 rounded-xl font-bold text-sm ';
const text=(o:object)=>Object.entries(o).map(([k,v])=>v+' '+({raw_food:'raw food',tools:'s building boost',picks:'s mining boost'}[k]??k)).join(' + ');
export function Production({s,save,initial}:{s:GameState;save:()=>void;initial:Station}){
 const [station,select]=useState<Station|'Food'|'Hunt'|'Weapons'|'Armor'>(initial);
 const wildlife=s.pawns.filter(p=>p.faction==='wildlife'&&!p.dead);
 const crew=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&!p.downed&&isAtCamp(p));
 const [notice,set]=useState('');
 const q=workshop(s);
 return <section data-testid="production" className="space-y-3 text-sm">
   <div className="grid grid-cols-2 gap-1">
     {stations.map(k=><button key={k} className={button+(station===k?'rim-btn-brass':'rim-btn-steel')}
       aria-pressed={station===k} onClick={()=>{select(k);set('')}}>{STRUCTURES[k].shortName}</button>)}
     {(['Food','Hunt','Weapons','Armor'] as const).map(k=><button key={k} className={button+(station===k?'rim-btn-brass':'rim-btn-steel')} aria-pressed={station===k} onClick={()=>{select(k);set('')}}>{k}</button>)}
   </div>
   <WorkshopReport s={s} save={save}/>
   {station==='Food'?<KitchenOrders state={s} onChange={save} expanded/>:station==='Weapons'?<WeaponOrders state={s} onChange={save}/>:station==='Hunt'?<>
    <p className="text-[#f4c683]">{wildlife.length} animals · {crew.filter(p=>p.skills.shooting>=3).length} trained hunters</p>
    <p>Choose an animal. A free resident with Shooting 3 or higher can take the hunt. You can also mark wildlife directly on the map with Orders → Hunt.</p>
    {!wildlife.length&&<p>No wild animals in this sector right now.</p>}
    {wildlife.map(p=>{
      const hunter=crew.find(q=>q.job.type==='hunt'&&q.job.targetId===p.id);
      return <div key={p.id} className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
       <div className="min-w-0"><b>{p.name}</b><p className="text-xs">{Math.floor(p.x)}, {Math.floor(p.y)} · {hunter?'Hunted by '+hunter.name:p.markedForHunt?'Marked':'Roaming'}</p></div>
       <button className={button+'shrink-0 '+(p.markedForHunt?'rim-btn-steel':'rim-btn-brass')} onClick={()=>{
         if(!p.dead&&s.pawns.includes(p)){
           p.markedForHunt=!p.markedForHunt;
           if(!p.markedForHunt&&hunter){hunter.job={type:'idle',label:'Hunt cancelled'};hunter.path=[]}
           save();
         }
       }}>{p.markedForHunt?'Cancel hunt':'Mark hunt'}</button>
      </div>
    })}
   </>:station==='Armor'?<>
    <p>Order work armor below. Choose the wearer, then equip the finished item from Storage. For a composite vest open a resident’s equipment after researching Composite Armory.</p>
    <TailorShop key="armor" s={s} save={save} initial="mining"/>
   </>:station==='sewing_table'?<TailorShop s={s} save={save}/>:<>
     <p className="font-semibold text-[#f3cc89]">{s.resources.raw_food} raw food · {clothStock(s).fiber} fiber · {q.flour} flour · {s.resources.medicine} medicine</p>
     <p>{Math.ceil(q.tools)}s building boost · {Math.ceil(q.picks)}s mining boost</p>
     <div className="rounded-xl border border-white/15 p-3 space-y-1">
       <h3 className="font-bold">Work orders · {q.orders.length}/8</h3>
       <p className="text-xs text-[#bed3d3]">Workers use materials on completion. Treatments and threats take priority. Available jobs can pass a blocked order.</p>
       {q.orders.map(o=>{
         const current=s.pawns.find(p=>p.job.type==='workshop'&&p.job.batch===o.id&&!p.dead);
         const r=jobInfo(o.product);
         return <div key={o.id} className="flex items-center justify-between gap-1 py-1 border-t border-white/10">
          <div><b>{r.name}</b><p className="text-xs">{current?.name??(issue(s,o.product)||'Waiting for a '+r.role)} · {Math.floor(100*o.work/r.time)}%</p></div>
          <button className={button+'rim-btn-steel'} onClick={()=>{cancelBatch(s,o.id);save();set('Order cancelled.')}}>Cancel</button></div>
       })}
       {q.receipt&&<p className="text-[#97d9b8]">{q.receipt}</p>}
       <p role="status">{notice}</p>
     </div>
     {(Object.keys(workshopRecipes) as Product[]).filter(k=>jobInfo(k).bench===station).map(k=>{
       const r=jobInfo(k),blocked=issue(s,k);
       return <div key={k} className="space-y-1 bg-black/20 rounded-xl p-3">
        <h3 className="text-base font-bold">{r.name}</h3><p className="text-[#f5ca87]">{text(r.cost)} → {text(output(s,k))}</p>
        <p className="text-[#bdced1] text-xs">{r.tip} Needs a {r.role}.</p>
        <button disabled={!!blocked||q.orders.length>=8} className={button+'w-full rim-btn-brass disabled:opacity-60'} onClick={()=>{
          if(placeBatch(s,k)){save();set(r.name+' added.')}
        }}>{blocked==='Research required'?'Research '+TECH_TREE.find(t=>t.id===r.tech)?.name:blocked|| (q.orders.length>=8?'Queue full':'Order '+r.name.toLowerCase())}</button>
       </div>
     })}
   </>}
 </section>
}
