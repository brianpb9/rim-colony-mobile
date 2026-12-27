import { useState } from 'react';
import { Hammer } from 'lucide-react';
import type { GameState, WeaponType } from '../game/types';
import { WEAPONS } from '../game/constants';
import {
  benchSeconds, benchStatus, cancelWeaponOrder, ORDER_LIMIT, orderBlock,
  fitsFor, fitLabel, price, queueWeapon, recipes, weaponQueue,
} from '../game/ai/weaponOrders';

export function WeaponOrders({ state, onChange }: {state: GameState; onChange: () => void}) {
  const [weapon, setWeapon] = useState<WeaponType>('knife');
  const [fitted, setFitted] = useState(false);
  const marks = fitsFor(state,weapon);
  const orders = weaponQueue(state);
  const blocked = orderBlock(state,weapon);
  const details = WEAPONS[weapon];
  return (
    <section aria-label="Weapon orders" className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 text-xs text-[#AEC0C1] space-y-3">
      <div className="flex gap-2 items-center">
        <Hammer aria-hidden="true" size={17} className="text-[#E8AD55]" />
        <h3 className="rim-display text-sm uppercase font-bold text-[#E8AD55]">Weapons workshop</h3>
        <span className="ml-auto rf-nums text-[#F1EDE2]">{orders.length} / {ORDER_LIMIT}</span>
      </div>
      <p className="leading-relaxed">A builder uses a free dining table or charcoal forge (+25% speed). Materials are consumed on completion. A hauler brings the weapon to your stockpile before anyone can equip it. Colonies without a first zone store it locally.</p>
      <select aria-label="Weapon to make" value={weapon} onChange={event=>setWeapon(event.target.value as WeaponType)}
        className="w-full min-w-0 min-h-[44px] rounded-xl border border-white/15 bg-[#11191C] px-2 text-base text-[#F1EDE2]">
        {recipes.map(r=><option key={r.id} value={r.id}>{r.name}{r.requiresTech && !state.research.unlocked[r.requiresTech]?' · Locked':''}</option>)}
      </select>
      <div role="group" aria-label="Weapon finish" className="flex gap-1 rounded-xl p-1 bg-[#11191C]">
        {[false,true].map(fit => <button key={String(fit)} type="button" aria-pressed={fit === fitted}
          onClick={()=>setFitted(fit)}
          className={'flex-1 min-h-[44px] rounded-lg font-bold ' + (fit === fitted ? 'bg-[#36484B] text-[#FFCA80]' : '')}>
          {fit ? 'Fitted' : 'Standard'} · {benchSeconds(weapon,fit)}s
        </button>)}
      </div>
      {fitted && <p className="leading-relaxed">Extra time gives the builder practice and pride. Building skill, healthy arms, rest and mood set the finish at +2, +4 or +6 accuracy points before combat modifiers.</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1 items-center rf-nums">
        <strong className="text-[#F1EDE2]">{price(weapon)}</strong>
        <span>~{benchSeconds(weapon,fitted)}s + travel</span>
        <span>{state.weaponStash?.[weapon] ?? 0} stored</span>
      </div>
      {marks.length > 0 && <div className="space-y-1 leading-relaxed">
        <p>Equip the best stored finish first. Unequip to return it.</p>
        <ul className="max-h-32 overflow-y-auto space-y-1">{marks.map(f => <li key={f.id} className="break-words">
          <strong className="text-[#FFCA80]">{fitLabel(f.points)}</strong> · {f.maker} made it · {f.holder
            ? 'Held by ' + state.pawns.find(p=>p.id===f.holder)?.name : 'Stored'}
        </li>)}</ul>
      </div>}
      <button type="button" disabled={!!blocked} className="w-full min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45"
        onClick={()=>{if (queueWeapon(state,weapon,fitted)) onChange();}}>
        Queue {fitted ? 'fitted ' : ''}{details.name}
      </button>
      {blocked && <p role="status" className="text-[#FFCA80]">{blocked}</p>}
      {orders.length > 0 && <ol aria-label="Production queue" className="space-y-1.5">
        {orders.map((o,i)=>{
          const name = WEAPONS[o.weapon].name;
          const duration = benchSeconds(o.weapon,o.fitted);
          const label = i === 0 ? benchStatus(state,o) : 'Queued';
          return <li key={o.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5">
            <div className="flex gap-2 items-center">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#F1EDE2]">{i+1}. {name}{o.fitted ? ' · Fitted' : ''}</div>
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
