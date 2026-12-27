import { useState } from 'react';
import { Hammer } from 'lucide-react';
import type { GameState, WeaponType } from '../game/types';
import { WEAPONS } from '../game/constants';
import {
  benchSeconds, benchStatus, cancelWeaponOrder, ORDER_LIMIT, orderBlock,
  price, queueWeapon, recipes, weaponQueue,
} from '../game/ai/weaponOrders';

export function WeaponOrders({ state, onChange }: {state: GameState; onChange: () => void}) {
  const [weapon, setWeapon] = useState<WeaponType>('knife');
  const orders = weaponQueue(state);
  const blocked = orderBlock(state,weapon);
  const details = WEAPONS[weapon];
  return (
    <section aria-label="Weapon orders" className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 text-xs text-[#AEC0C1] space-y-3">
      <div className="flex gap-2 items-center">
        <Hammer aria-hidden="true" size={17} className="text-[#E8AD55]" />
        <h3 className="rim-display text-sm uppercase font-bold text-[#E8AD55]">Tabletop bench</h3>
        <span className="ml-auto rf-nums text-[#F1EDE2]">{orders.length} / {ORDER_LIMIT}</span>
      </div>
      <p className="leading-relaxed">A builder uses a free Dining Table. Materials stay available until each weapon is finished and stored. Shortages pause work.</p>
      <select aria-label="Weapon to make" value={weapon} onChange={event=>setWeapon(event.target.value as WeaponType)}
        className="w-full min-w-0 min-h-[44px] rounded-xl border border-white/15 bg-[#11191C] px-2 text-base text-[#F1EDE2]">
        {recipes.map(r=><option key={r.id} value={r.id}>{r.name}{r.requiresTech && !state.research.unlocked[r.requiresTech]?' · Locked':''}</option>)}
      </select>
      <div className="flex flex-wrap gap-x-3 gap-y-1 items-center rf-nums">
        <strong className="text-[#F1EDE2]">{price(weapon)}</strong>
        <span>~{benchSeconds(weapon)}s + travel</span>
        <span>{state.weaponStash?.[weapon] ?? 0} stored</span>
      </div>
      <button type="button" disabled={!!blocked} className="w-full min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45"
        onClick={()=>{if (queueWeapon(state,weapon)) onChange();}}>
        Queue {details.name}
      </button>
      {blocked && <p role="status" className="text-[#FFCA80]">{blocked}</p>}
      {orders.length > 0 && <ol aria-label="Production queue" className="space-y-1.5">
        {orders.map((o,i)=>{
          const name = WEAPONS[o.weapon].name;
          const duration = benchSeconds(o.weapon);
          const label = i === 0 ? benchStatus(state,o) : 'Queued';
          return <li key={o.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5">
            <div className="flex gap-2 items-center">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#F1EDE2]">{i+1}. {name}</div>
                <div className="rf-nums mt-0.5">{price(o.weapon)} · ~{Math.ceil(duration - o.work)}s work</div>
              </div>
              <button type="button" aria-label={'Cancel order ' + (i+1) + ' for ' + name}
                className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
                onClick={()=>{if(cancelWeaponOrder(state,o.id)) onChange();}}>Cancel</button>
            </div>
            {i === 0 && <>
              <div className="mt-2 mb-1 h-1 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-[#71BD88]" style={{width:(100 * o.work / duration) + '%'}} />
              </div>
              <p role="status" className="leading-relaxed">{label}</p>
            </>}
          </li>;
        })}
      </ol>}
    </section>
  );
}
