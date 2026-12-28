import {WorkshopReport} from './WorkshopReport';
import {KitchenOrders} from './KitchenOrders';
import {WeaponOrders} from './WeaponOrders';
import {
  EraForgeRoadmapModal,
  EraProgressionHeader,
  ProstheticsAndManualsPanel,
  buildCivilizationEraViewModel,
} from './EraForgeRoadmapModal';
import {isAtCamp} from '../game/character/journey';
import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type {GameState} from '../game/types';
import {STRUCTURES,TECH_TREE} from '../game/constants';
import {workshop,workshopRecipes,issue,output,jobInfo,placeBatch,cancelBatch,type Product} from '../game/ai/workshop';
import {clothStock} from '../game/character/wardrobe';
import {TailorShop} from './TailorShop';

export { buildCivilizationEraViewModel };

export interface ProductionAutoSupplyState {
  quotas: Partial<Record<Product, number>>;
  boostedOrderId?: number;
}

declare module '../game/types' {
  interface GameState {
    productionAutoSupply?: ProductionAutoSupplyState;
  }
}

export const stations=['sewing_table','mill','forge','herb_bench'] as const;
export type Station=typeof stations[number];

export const QUOTA_META: Record<Product, { step: number; max: number; unit: string }> = {
  flour: { step: 2, max: 40, unit: 'flour' },
  bread: { step: 3, max: 60, unit: 'meals' },
  biscuits: { step: 5, max: 60, unit: 'meals' },
  dressing: { step: 1, max: 20, unit: 'meds' },
  tincture: { step: 2, max: 20, unit: 'meds' },
  tools: { step: 10, max: 120, unit: 's' },
  picks: { step: 12, max: 120, unit: 's' },
};

function ensureAutoSupply(s: GameState): ProductionAutoSupplyState {
  if (!s.productionAutoSupply || typeof s.productionAutoSupply !== 'object') {
    s.productionAutoSupply = { quotas: {} };
  }
  if (!s.productionAutoSupply.quotas || typeof s.productionAutoSupply.quotas !== 'object') {
    s.productionAutoSupply.quotas = {};
  }
  return s.productionAutoSupply;
}

export function workshopQuotaStock(s: GameState, k: Product): number {
  const q = workshop(s);
  if (k === 'flour') return Math.floor(q.flour);
  if (k === 'bread' || k === 'biscuits') return Math.floor(s.resources.meal);
  if (k === 'dressing' || k === 'tincture') return Math.floor(s.resources.medicine);
  if (k === 'tools') return Math.ceil(q.tools);
  return Math.ceil(q.picks);
}

export function getWorkshopQuota(s: GameState, k: Product): number {
  const raw = s.productionAutoSupply?.quotas?.[k];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(QUOTA_META[k].max, Math.floor(raw));
}

export function setWorkshopQuota(s: GameState, k: Product, target: number): { target: number; queued: boolean } {
  const meta = QUOTA_META[k];
  const clamped = Number.isFinite(target) ? Math.max(0, Math.min(meta.max, Math.floor(target))) : 0;
  const prefs = ensureAutoSupply(s);
  if (clamped <= 0) {
    delete prefs.quotas[k];
    return { target: 0, queued: false };
  }
  prefs.quotas[k] = clamped;
  const q = workshop(s);
  let queued = false;
  if (
    workshopQuotaStock(s, k) < clamped &&
    !q.orders.some((o) => o.product === k) &&
    q.orders.length < 8 &&
    !issue(s, k, q)
  ) {
    queued = placeBatch(s, k);
  }
  return { target: clamped, queued };
}

export function syncWorkshopQuotas(s: GameState, bench?: Exclude<Station, 'sewing_table'>): number {
  let queued = 0;
  const products = (Object.keys(workshopRecipes) as Product[]).filter(
    (k) => !bench || jobInfo(k).bench === bench
  );
  for (const k of products) {
    const target = getWorkshopQuota(s, k);
    if (target <= 0) continue;
    const q = workshop(s);
    if (
      workshopQuotaStock(s, k) < target &&
      !q.orders.some((o) => o.product === k) &&
      q.orders.length < 8 &&
      !issue(s, k, q)
    ) {
      if (placeBatch(s, k)) queued++;
    }
  }
  return queued;
}

export function boostWorkshopOrder(
  s: GameState,
  orderId: number
): { ok: boolean; boostedId?: number; movedToFront: boolean } {
  const q = workshop(s);
  const idx = q.orders.findIndex((o) => o.id === orderId);
  if (idx < 0) return { ok: false, movedToFront: false };
  const prefs = ensureAutoSupply(s);
  const role = jobInfo(q.orders[idx].product).role;
  const wakeWorkers = () => {
    for (const p of s.pawns) {
      if (p.faction === 'colony' && !p.dead && !p.downed && p.job.type === 'idle' && p.roles[role]) {
        p.idleWaitUntil = 0;
      }
    }
  };

  if (idx === 0) {
    const nextBoost = prefs.boostedOrderId === orderId ? undefined : orderId;
    prefs.boostedOrderId = nextBoost;
    if (nextBoost !== undefined) wakeWorkers();
    return { ok: true, boostedId: nextBoost, movedToFront: false };
  }

  // Reorder chosen order to slot #1 while preserving strictly ascending monotonic IDs
  // required by workshop(s) validation, and remap any active pawn batch pointers.
  const [chosen] = q.orders.splice(idx, 1);
  q.orders.unshift(chosen);
  if (q.serial + q.orders.length >= Number.MAX_SAFE_INTEGER) {
    return { ok: false, movedToFront: false };
  }
  const remap = new Map<number, number>();
  for (const order of q.orders) {
    const prevId = order.id;
    const nextId = ++q.serial;
    order.id = nextId;
    remap.set(prevId, nextId);
  }
  for (const p of s.pawns) {
    if (p.job.type === 'workshop' && p.job.batch != null) {
      const remapped = remap.get(p.job.batch);
      if (remapped !== undefined) p.job.batch = remapped;
    }
  }
  s.productionQueue = q;
  prefs.boostedOrderId = q.orders[0].id;
  wakeWorkers();
  return { ok: true, boostedId: q.orders[0].id, movedToFront: true };
}

const button='min-h-[44px] px-3 rounded-xl font-bold text-sm ';
const text=(o:object)=>Object.entries(o).map(([k,v])=>v+' '+({raw_food:'raw food',tools:'s building boost',picks:'s mining boost'}[k]??k)).join(' + ');
export function Production({s,save,initial}:{s:GameState;save:()=>void;initial:Station}){
 const [station,select]=useState<Station|'Food'|'Hunt'|'Weapons'|'Armor'|'Prosthetics'>(initial);
 const [roadmapOpen,setRoadmapOpen]=useState(false);
 const wildlife=s.pawns.filter(p=>p.faction==='wildlife'&&!p.dead);
 const crew=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&!p.downed&&isAtCamp(p));
 const [notice,set]=useState('');
 const q=workshop(s);
 const boostedId=s.productionAutoSupply?.boostedOrderId;
 const benchProducts=station==='mill'||station==='forge'||station==='herb_bench'
   ?(Object.keys(workshopRecipes) as Product[]).filter(k=>jobInfo(k).bench===station)
   :[];
 const activeBenchQuotas=benchProducts.filter(k=>getWorkshopQuota(s,k)>0).length;
 return <section data-testid="production" className="space-y-3 text-sm">
   <EraProgressionHeader
     state={s}
     onOpenRoadmap={()=>setRoadmapOpen(true)}
     onOpenProsthetics={()=>{select('Prosthetics');set('')}}
   />
   <div className="grid grid-cols-2 gap-1">
     {stations.map(k=><button key={k} type="button" className={button+(station===k?'rim-btn-brass':'rim-btn-steel')}
       aria-pressed={station===k} onClick={()=>{select(k);set('')}}>{STRUCTURES[k].shortName}</button>)}
     {(['Food','Hunt','Weapons','Armor'] as const).map(k=><button key={k} type="button" className={button+(station===k?'rim-btn-brass':'rim-btn-steel')} aria-pressed={station===k} onClick={()=>{select(k);set('')}}>{k}</button>)}
     <button
       type="button"
       data-testid="production-prosthetics-tab"
       className={button+'col-span-2 '+(station==='Prosthetics'?'rim-btn-brass':'rim-btn-steel')}
       aria-pressed={station==='Prosthetics'}
       onClick={()=>{select('Prosthetics');set('')}}
     >
       Prosthetics &amp; Expert Manuals
     </button>
   </div>
   <WorkshopReport s={s} save={save}/>
   {station==='Prosthetics'?<ProstheticsAndManualsPanel state={s} onChange={save}/>:station==='Food'?<KitchenOrders state={s} onChange={save} expanded/>:station==='Weapons'?<WeaponOrders state={s} onChange={save}/>:station==='Hunt'?<>
    <p className="text-[#f4c683]">{wildlife.length} animals · {crew.filter(p=>p.skills.shooting>=3).length} trained hunters</p>
    <p>Choose an animal. A free resident with Shooting 3 or higher can take the hunt. You can also mark wildlife directly on the map with Orders → Hunt.</p>
    {!wildlife.length&&<p>No wild animals in this sector right now.</p>}
    {wildlife.map(p=>{
      const hunter=crew.find(q=>q.job.type==='hunt'&&q.job.targetId===p.id);
      return <div key={p.id} className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
       <div className="min-w-0"><b>{p.name}</b><p className="text-xs">{Math.floor(p.x)}, {Math.floor(p.y)} · {hunter?'Hunted by '+hunter.name:p.markedForHunt?'Marked':'Roaming'}</p></div>
       <button type="button" className={button+'shrink-0 '+(p.markedForHunt?'rim-btn-steel':'rim-btn-brass')} onClick={()=>{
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
     <div className="rounded-xl border border-white/15 p-3 space-y-1.5">
       <div className="flex items-center justify-between gap-2">
         <h3 className="font-bold">Work orders · {q.orders.length}/8</h3>
         {activeBenchQuotas>0&&<button type="button" data-testid="sync-workshop-quotas"
           className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
           onClick={()=>{
             const added=syncWorkshopQuotas(s,station);
             save();
             set(added>0?`Auto-Supply queued ${added} ${added===1?'batch':'batches'}.`:'All Auto-Supply quotas are satisfied or queued.');
           }}>Sync Quotas</button>}
       </div>
       <p className="text-xs text-[#bed3d3]">Workers use materials on completion. Tap ! to rush an order to priority #1.</p>
       {q.orders.map((o,idx)=>{
         const current=s.pawns.find(p=>p.job.type==='workshop'&&p.job.batch===o.id&&!p.dead);
         const r=jobInfo(o.product);
         const isBoosted=boostedId===o.id;
         return <div key={o.id} className="flex items-center justify-between gap-1.5 py-1.5 border-t border-white/10">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <b>{idx+1}. {r.name}</b>
              {isBoosted&&<span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#FFD584] text-[10px] font-bold uppercase tracking-wide">! Boosted</span>}
            </div>
            <p className="text-xs text-[#bed3d3]">{current?.name??(issue(s,o.product)||'Waiting for a '+r.role)} · {Math.floor(100*o.work/r.time)}%</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" data-testid={`boost-order-${o.id}`}
              aria-pressed={isBoosted}
              aria-label={`Priority boost ${r.name}`}
              title="1-tap Priority Boost"
              className={'min-h-[44px] min-w-[44px] px-2.5 rounded-xl font-extrabold text-sm '+(isBoosted?'rim-btn-brass':'rim-btn-steel')}
              onClick={()=>{
                const res=boostWorkshopOrder(s,o.id);
                if(res.ok){
                  save();
                  set(res.boostedId?`Priority ! boosted: ${r.name}.`:`Priority boost cleared for ${r.name}.`);
                }
              }}>!</button>
            <button type="button" className={button+'rim-btn-steel'} onClick={()=>{
              if(boostedId===o.id&&s.productionAutoSupply)delete s.productionAutoSupply.boostedOrderId;
              cancelBatch(s,o.id);save();set('Order cancelled.');
            }}>Cancel</button>
          </div>
         </div>
       })}
       {q.receipt&&<p className="text-[#97d9b8]">{q.receipt}</p>}
       <p role="status">{notice}</p>
     </div>
     {benchProducts.map(k=>{
       const r=jobInfo(k),blocked=issue(s,k);
       const meta=QUOTA_META[k];
       const quota=getWorkshopQuota(s,k);
       const stock=workshopQuotaStock(s,k);
       const met=quota>0&&stock>=quota;
       return <div key={k} className="space-y-2 bg-black/20 rounded-xl p-3">
        <div>
          <h3 className="text-base font-bold">{r.name}</h3>
          <p className="text-[#f5ca87]">{text(r.cost)} → {text(output(s,k))}</p>
          <p className="text-[#bdced1] text-xs">{r.tip} Needs a {r.role}.</p>
        </div>
        <div className="rounded-xl bg-[#11191C]/80 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2" data-testid={`quota-row-${k}`}>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">Auto-Supply · Do Until X</div>
            <div className="text-xs rf-nums text-[#F1EDE2]">
              {quota>0
                ?<>Target {quota} {meta.unit} · <span className={met?'text-[#86d9a8]':'text-[#ffcb75]'}>{met?'Quota met':`Stock ${stock}/${quota}`}</span></>
                :<>Off · Current stock {stock} {meta.unit}</>}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button type="button"
              aria-label={`Decrease Do Until quota for ${r.name}`}
              disabled={quota<=0}
              className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
              onClick={()=>{
                const res=setWorkshopQuota(s,k,quota-meta.step);
                save();
                set(res.target>0?`Auto-Supply set: Do Until ${res.target} ${meta.unit}.`:`Auto-Supply off for ${r.name}.`);
              }}><Minus size={16}/></button>
            <span className="w-10 text-center text-xs font-bold rf-nums text-[#F1EDE2]">{quota||'Off'}</span>
            <button type="button"
              aria-label={`Increase Do Until quota for ${r.name}`}
              disabled={quota>=meta.max}
              className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
              onClick={()=>{
                const res=setWorkshopQuota(s,k,quota+meta.step);
                save();
                set(res.queued?`Do Until ${res.target} ${meta.unit} active · ${r.name} queued.`:`Auto-Supply set: Do Until ${res.target} ${meta.unit}.`);
              }}><Plus size={16}/></button>
          </div>
        </div>
        <button type="button" disabled={!!blocked||q.orders.length>=8} className={button+'w-full rim-btn-brass disabled:opacity-60'} onClick={()=>{
          if(placeBatch(s,k)){save();set(r.name+' added.')}
        }}>{blocked==='Research required'?'Research '+TECH_TREE.find(t=>t.id===r.tech)?.name:blocked|| (q.orders.length>=8?'Queue full':'Order '+r.name.toLowerCase())}</button>
       </div>
     })}
   </>}
   <EraForgeRoadmapModal
     state={s}
     open={roadmapOpen}
     onClose={()=>setRoadmapOpen(false)}
     onChange={save}
   />
 </section>
}
