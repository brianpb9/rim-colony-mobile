import { useState } from 'react';
import { Award, Hammer, Minus, Plus } from 'lucide-react';
import type { GameState, WeaponType } from '../game/types';
import { WEAPONS } from '../game/constants';
import {
  benchSeconds, benchStatus, cancelWeaponOrder, ORDER_LIMIT, orderBlock,
  fitsFor, fitLabel, price, queueWeapon, recipes, weaponQueue,
} from '../game/ai/weaponOrders';

export interface WeaponAutoSupplyState {
  quotas: Partial<Record<WeaponType, { target: number; fitted?: boolean }>>;
  boostedOrderId?: number;
}

declare module '../game/types' {
  interface GameState {
    weaponAutoSupply?: WeaponAutoSupplyState;
  }
}

export const WEAPON_QUOTA_MAX = 10;

function ensureWeaponAutoSupply(state: GameState): WeaponAutoSupplyState {
  if (!state.weaponAutoSupply || typeof state.weaponAutoSupply !== 'object') {
    state.weaponAutoSupply = { quotas: {} };
  }
  if (!state.weaponAutoSupply.quotas || typeof state.weaponAutoSupply.quotas !== 'object') {
    state.weaponAutoSupply.quotas = {};
  }
  return state.weaponAutoSupply;
}

export function getWeaponQuota(state: GameState, weapon: WeaponType): number {
  const raw = state.weaponAutoSupply?.quotas?.[weapon]?.target;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(WEAPON_QUOTA_MAX, Math.floor(raw));
}

export function setWeaponQuota(
  state: GameState,
  weapon: WeaponType,
  target: number,
  fitted = false
): { target: number; queued: number } {
  const clamped = Number.isFinite(target) ? Math.max(0, Math.min(WEAPON_QUOTA_MAX, Math.floor(target))) : 0;
  const prefs = ensureWeaponAutoSupply(state);
  if (clamped <= 0) {
    delete prefs.quotas[weapon];
    return { target: 0, queued: 0 };
  }
  prefs.quotas[weapon] = { target: clamped, fitted };
  const stored = state.weaponStash?.[weapon] ?? 0;
  const alreadyQueued = weaponQueue(state).filter((o) => o.weapon === weapon).length;
  let missing = Math.max(0, clamped - (stored + alreadyQueued));
  let queued = 0;
  while (missing > 0 && !orderBlock(state, weapon)) {
    if (!queueWeapon(state, weapon, fitted)) break;
    queued++;
    missing--;
  }
  return { target: clamped, queued };
}

export function boostWeaponOrder(
  state: GameState,
  orderId: number
): { ok: boolean; boostedId?: number; movedToFront: boolean } {
  const queue = weaponQueue(state);
  const idx = queue.findIndex((o) => o.id === orderId);
  if (idx < 0 || !state.weaponOrders) return { ok: false, movedToFront: false };
  const prefs = ensureWeaponAutoSupply(state);
  const wakeBuilders = () => {
    for (const p of state.pawns) {
      if (p.faction === 'colony' && !p.dead && !p.downed && p.job.type === 'idle' && p.roles.builder) {
        p.idleWaitUntil = 0;
      }
    }
  };

  if (idx === 0) {
    const nextBoost = prefs.boostedOrderId === orderId ? undefined : orderId;
    prefs.boostedOrderId = nextBoost;
    if (nextBoost !== undefined) wakeBuilders();
    return { ok: true, boostedId: nextBoost, movedToFront: false };
  }

  // Move boosted order to slot #1 while preserving strictly ascending monotonic IDs
  // required by weaponQueue(state) validation and existing Fit provenance IDs.
  const items = queue.slice();
  const [chosen] = items.splice(idx, 1);
  items.unshift(chosen);
  let serial = state.weaponOrders.serial;
  if (serial + items.length >= Number.MAX_SAFE_INTEGER) {
    return { ok: false, movedToFront: false };
  }
  const reindexed = items.map((o) => ({ ...o, id: ++serial }));
  for (const p of state.pawns) {
    if (p.job.type === 'craft_weapon') {
      p.job = { type: 'idle', label: 'Idle' };
      p.path = [];
      p.idleWaitUntil = 0;
    }
  }
  state.weaponOrders = { ...state.weaponOrders, serial, items: reindexed };
  prefs.boostedOrderId = reindexed[0].id;
  wakeBuilders();
  return { ok: true, boostedId: reindexed[0].id, movedToFront: true };
}

export function heirloomBadgeFor(points: 2 | 4 | 6): {
  tier: 'Masterwork' | 'Fine' | 'Hand-Fit';
  seal: 'Heirloom Seal' | "Maker's Mark";
  badgeClass: string;
} {
  if (points === 6) {
    return {
      tier: 'Masterwork',
      seal: 'Heirloom Seal',
      badgeClass: 'bg-[#E8AD55]/25 text-[#FFD584] border-[#E8AD55]/60',
    };
  }
  if (points === 4) {
    return {
      tier: 'Fine',
      seal: "Maker's Mark",
      badgeClass: 'bg-[#71BD88]/20 text-[#9BE3B2] border-[#71BD88]/50',
    };
  }
  return {
    tier: 'Hand-Fit',
    seal: "Maker's Mark",
    badgeClass: 'bg-[#36484B]/80 text-[#D4E0E0] border-white/20',
  };
}

export function WeaponOrders({ state, onChange }: {state: GameState; onChange: () => void}) {
  const [weapon, setWeapon] = useState<WeaponType>('knife');
  const [fitted, setFitted] = useState(false);
  const [notice, setNotice] = useState('');
  const marks = fitsFor(state,weapon);
  const orders = weaponQueue(state);
  const blocked = orderBlock(state,weapon);
  const details = WEAPONS[weapon];
  const storedCount = state.weaponStash?.[weapon] ?? 0;
  const quota = getWeaponQuota(state, weapon);
  const quotaMet = quota > 0 && storedCount >= quota;
  const boostedId = state.weaponAutoSupply?.boostedOrderId;
  return (
    <section aria-label="Weapon orders" className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 text-xs text-[#AEC0C1] space-y-3">
      <div className="flex gap-2 items-center">
        <Hammer aria-hidden="true" size={17} className="text-[#E8AD55]" />
        <h3 className="rim-display text-sm uppercase font-bold text-[#E8AD55]">Weapons workshop</h3>
        <span className="ml-auto rf-nums text-[#F1EDE2]">{orders.length} / {ORDER_LIMIT}</span>
      </div>
      <p className="leading-relaxed">A builder uses a free dining table or charcoal forge (+25% speed). Materials are consumed on completion. A hauler brings the weapon to your stockpile before anyone can equip it. Colonies without a first zone store it locally.</p>
      <select aria-label="Weapon to make" value={weapon} onChange={event=>{setWeapon(event.target.value as WeaponType); setNotice('');}}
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
      {fitted && <p className="leading-relaxed">Extra time gives the builder practice and pride. Building skill, healthy arms, rest and mood stamp a Maker&apos;s Mark at +2, +4 or +6 accuracy points.</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1 items-center rf-nums">
        <strong className="text-[#F1EDE2]">{price(weapon)}</strong>
        <span>~{benchSeconds(weapon,fitted)}s + travel</span>
        <span>{storedCount} stored</span>
      </div>
      <div data-testid={`weapon-quota-${weapon}`} className="rounded-xl bg-[#11191C]/85 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">Auto-Supply · Do Until X</div>
          <div className="text-xs rf-nums text-[#F1EDE2]">
            {quota > 0 ? (
              <>Target {quota} stored · <span className={quotaMet ? 'text-[#86d9a8]' : 'text-[#ffcb75]'}>{quotaMet ? 'Quota met' : `Stored ${storedCount}/${quota}`}</span></>
            ) : (
              <>Off · Keep a stocked reserve automatically</>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={`Decrease Do Until quota for ${details.name}`}
            disabled={quota <= 0}
            onClick={() => {
              const res = setWeaponQuota(state, weapon, quota - 1, fitted);
              onChange();
              setNotice(res.target > 0 ? `Auto-Supply set: Do Until ${res.target} ${details.name}.` : `Auto-Supply off for ${details.name}.`);
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
          >
            <Minus size={16} />
          </button>
          <span className="w-8 text-center font-bold rf-nums text-[#F1EDE2]">{quota || 'Off'}</span>
          <button
            type="button"
            aria-label={`Increase Do Until quota for ${details.name}`}
            disabled={quota >= WEAPON_QUOTA_MAX}
            onClick={() => {
              const res = setWeaponQuota(state, weapon, quota + 1, fitted);
              onChange();
              setNotice(res.queued > 0
                ? `Do Until ${res.target} active · queued ${res.queued} ${details.name}.`
                : `Auto-Supply set: Do Until ${res.target} ${details.name}.`);
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      {marks.length > 0 && <div className="space-y-1.5 leading-relaxed" data-testid="weapon-heirloom-marks">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">
          <Award size={14} aria-hidden="true" />
          <span>Maker&apos;s Mark &amp; Heirloom Quality</span>
        </div>
        <p>Equip the best stored finish first. Unequip to return it to the armory.</p>
        <ul className="max-h-36 overflow-y-auto space-y-1.5">{marks.map(f => {
          const badge = heirloomBadgeFor(f.points);
          const holderName = f.holder ? state.pawns.find(p => p.id === f.holder)?.name : undefined;
          return <li key={f.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 px-2.5 py-2 break-words space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${badge.badgeClass}`}>
                <Award size={11} aria-hidden="true" />
                {badge.tier} · {badge.seal}
              </span>
              <strong className="text-[#FFCA80] rf-nums">{fitLabel(f.points)}</strong>
            </div>
            <div className="text-[11px] text-[#D7E0E0]">
              Forged by <strong className="text-[#F1EDE2]">{f.maker}</strong> · {holderName ? `Wielded by ${holderName}` : 'Armory Stockpile'}
            </div>
          </li>;
        })}</ul>
      </div>}
      <button type="button" disabled={!!blocked} className="w-full min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45"
        onClick={()=>{if (queueWeapon(state,weapon,fitted)) { onChange(); setNotice(`Queued ${fitted ? 'fitted ' : ''}${details.name}.`); }}}>
        Queue {fitted ? 'fitted ' : ''}{details.name}
      </button>
      {blocked && <p role="status" className="text-[#FFCA80]">{blocked}</p>}
      {notice && !blocked && <p role="status" className="text-[#97d9b8]">{notice}</p>}
      {orders.length > 0 && <ol aria-label="Production queue" className="space-y-1.5">
        {orders.map((o,i)=>{
          const name = WEAPONS[o.weapon].name;
          const duration = benchSeconds(o.weapon,o.fitted);
          const label = i === 0 ? benchStatus(state,o) : 'Queued';
          const isBoosted = boostedId === o.id;
          return <li key={o.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5">
            <div className="flex gap-1.5 items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap font-bold text-[#F1EDE2]">
                  <span>{i+1}. {name}{o.fitted ? ' · Fitted' : ''}</span>
                  {isBoosted && <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#FFD584] text-[10px] font-bold uppercase tracking-wide">! Boosted</span>}
                </div>
                <div className="rf-nums mt-0.5">{price(o.weapon)} · ~{Math.ceil(duration - o.work)}s work</div>
              </div>
              <button
                type="button"
                data-testid={`boost-weapon-${o.id}`}
                aria-pressed={isBoosted}
                aria-label={`Priority boost order ${i + 1} for ${name}`}
                title="1-tap Priority Boost"
                className={'min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-sm font-extrabold shrink-0 ' + (isBoosted ? 'rim-btn-brass' : 'rim-btn-steel')}
                onClick={() => {
                  const res = boostWeaponOrder(state, o.id);
                  if (res.ok) {
                    onChange();
                    setNotice(res.boostedId ? `Priority ! boosted: ${name}.` : `Priority boost cleared for ${name}.`);
                  }
                }}
              >
                !
              </button>
              <button type="button" aria-label={'Cancel order ' + (i+1) + ' for ' + name}
                className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
                onClick={()=>{
                  if (boostedId === o.id && state.weaponAutoSupply) delete state.weaponAutoSupply.boostedOrderId;
                  if(cancelWeaponOrder(state,o.id)) onChange();
                }}>Cancel</button>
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
