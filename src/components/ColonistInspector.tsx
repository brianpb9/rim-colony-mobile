import React from 'react';
import { Crosshair, Heart, Shield, Sparkles, Utensils, Moon, X } from 'lucide-react';
import { ROLE_LABELS, WEAPONS } from '../game/constants';
import { Pawn, RoleType, WeaponType } from '../game/types';

interface ColonistInspectorProps {
  pawn: Pawn;
  armoryUnlocked: boolean;
  bionicUnlocked: boolean;
  steelCount: number;
  silverCount: number;
  medicineCount: number;
  onClose: () => void;
  onToggleDraft: (pawnId: string) => void;
  onToggleRole: (pawnId: string, role: RoleType) => void;
  onEquipWeapon: (pawnId: string, weapon: WeaponType) => void;
  onCraftArmor: (pawnId: string) => void;
  onRecruitRaider: (pawnId: string) => void;
  onRansomPrisoner?: (pawnId: string) => void;
  onOpenVisitorProfile?: (pawnId: string) => void;
  onOpenTrade?: () => void;
  onUseMedkit: (pawnId: string) => void;
  onInstallBionic: (pawnId: string) => void;
}

const NEED_BAR = (value: number, color: string) => (
  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
    <div
      className="h-full rounded-full transition-all duration-200"
      style={{ width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }}
    />
  </div>
);

export const ColonistInspector: React.FC<ColonistInspectorProps> = ({
  pawn,
  armoryUnlocked,
  bionicUnlocked,
  steelCount,
  silverCount,
  medicineCount,
  onClose,
  onToggleDraft,
  onToggleRole,
  onEquipWeapon,
  onCraftArmor,
  onRecruitRaider,
  onRansomPrisoner,
  onOpenVisitorProfile,
  onOpenTrade,
  onUseMedkit,
  onInstallBionic,
}) => {
  const isColony = pawn.faction === 'colony';
  const hpPct = (pawn.hp / pawn.maxHp) * 100;
  const moodColor = pawn.mood >= 60 ? '#22c55e' : pawn.mood >= 32 ? '#f59e0b' : '#ef4444';

  return (
    <div className="w-64 sm:w-72 max-h-[calc(100vh-126px)] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rim-panel rounded-xl p-2 text-[#f3efe6] pointer-events-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="relative w-7 h-7 rounded-md bg-[#11151b] border-2 flex items-center justify-center shrink-0 overflow-hidden shadow-inner"
            style={{
              borderColor: isColony ? moodColor : pawn.faction === 'wildlife' ? '#d99b43' : '#ef4444',
            }}
          >
            <span
              className="absolute bottom-0 w-5 h-3 rounded-t-full border border-black/50"
              style={{ backgroundColor: pawn.shirtColor }}
            />
            <span
              className="absolute top-1 w-3.5 h-3.5 rounded-full border border-black/60"
              style={{ backgroundColor: pawn.skinColor }}
            />
            <span
              className="absolute top-0.5 w-3.5 h-1.5 rounded-t-full"
              style={{ backgroundColor: pawn.hairColor }}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-bold text-xs truncate text-[#f6f1e7]">{pawn.name}</span>
              <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-[#2a241b] text-[#e6ba6e] border border-[#e2a84b]/35 font-semibold">
                {pawn.trait}
              </span>
              {pawn.drafted && pawn.inCover && (
                <span
                  className="text-[9px] px-1 py-0.2 rounded bg-[#182936] border border-[#56a8d8]/60 text-[#bfe4fb] font-bold"
                  title="In Cover (-55% enemy accuracy)"
                >
                  🛡Cover
                </span>
              )}
              {pawn.bleeding > 0 && (
                <span className="text-[9px] px-1 py-0.2 rounded bg-rose-950 border border-rose-500/70 text-rose-200 font-bold animate-pulse">
                  🩸Bleed
                </span>
              )}
              {pawn.downed && (
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-950 border border-amber-500/70 text-amber-200 font-bold">
                  ⚠Down
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#9aa6b8] truncate">{pawn.job.label}</div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-white/10 text-[#9aa6b8] hover:text-white"
          aria-label="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Needs Bars */}
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 mb-1.5 text-[10px]">
        <div>
          <div className="flex items-center justify-between text-slate-300 mb-0.5">
            <span className="flex items-center gap-1">
              <Heart className="w-2.5 h-2.5 text-rose-400" /> HP
            </span>
            <span>
              {Math.ceil(pawn.hp)}/{pawn.maxHp}
            </span>
          </div>
          {NEED_BAR(hpPct, hpPct > 45 ? '#22c55e' : '#ef4444')}
        </div>

        {isColony && (
          <>
            <div>
              <div className="flex items-center justify-between text-slate-300 mb-0.5">
                <span className="flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5 text-amber-400" /> Mood
                </span>
                <span>{Math.round(pawn.mood)}%</span>
              </div>
              {NEED_BAR(pawn.mood, moodColor)}
            </div>
            <div>
              <div className="flex items-center justify-between text-slate-300 mb-0.5">
                <span className="flex items-center gap-1">
                  <Utensils className="w-2.5 h-2.5 text-emerald-400" /> Food
                </span>
                <span>{Math.round(pawn.food)}%</span>
              </div>
              {NEED_BAR(pawn.food, pawn.food > 30 ? '#10b981' : '#ef4444')}
            </div>
            <div>
              <div className="flex items-center justify-between text-slate-300 mb-0.5">
                <span className="flex items-center gap-1">
                  <Moon className="w-2.5 h-2.5 text-sky-400" /> Rest
                </span>
                <span>{Math.round(pawn.rest)}%</span>
              </div>
              {NEED_BAR(pawn.rest, pawn.rest > 28 ? '#38bdf8' : '#f59e0b')}
            </div>
          </>
        )}
      </div>

      {isColony && !pawn.dead && (
        <>
          <div className="flex items-center gap-1.5 mb-1.5">
            <button
              onClick={() => onToggleDraft(pawn.id)}
              disabled={pawn.downed}
              className={`flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-bold transition ${
                pawn.drafted
                  ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/30'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              {pawn.drafted ? 'DRAFTED' : 'Draft'}
            </button>

            <select
              value={pawn.weapon}
              onChange={(e) => onEquipWeapon(pawn.id, e.target.value as WeaponType)}
              className="bg-slate-800 border border-slate-700 text-[10px] text-slate-200 rounded-lg px-1.5 py-1 outline-none"
              title="Equip Weapon"
            >
              {(
                armoryUnlocked
                  ? (['charge_rifle', 'rifle', 'smg', 'pistol', 'bow', 'knife', 'club'] as WeaponType[])
                  : (['rifle', 'smg', 'pistol', 'bow', 'knife', 'club'] as WeaponType[])
              ).map((w) => (
                <option key={w} value={w}>
                  {WEAPONS[w].name}
                </option>
              ))}
            </select>
          </div>

          {/* 1-Tap Emergency Field Medkit */}
          {(pawn.hp < pawn.maxHp || pawn.bleeding > 0 || pawn.downed) && (
            <button
              onClick={() => onUseMedkit(pawn.id)}
              disabled={medicineCount < 1}
              className="w-full mb-1 py-1 px-2 rounded-lg text-[10px] font-black bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40 transition"
            >
              + Field Medkit (1 Med · Heal +40 HP)
            </button>
          )}

          {/* Flak Armor Status / Craft */}
          {pawn.hasArmor ? (
            <div className="flex items-center gap-1 text-[10px] text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded px-2 py-0.5 mb-1">
              <Shield className="w-3 h-3" /> Flak Vest Equipped (-35% dmg)
            </div>
          ) : armoryUnlocked ? (
            <button
              onClick={() => onCraftArmor(pawn.id)}
              disabled={steelCount < 15}
              className="w-full mb-1 py-1 px-2 rounded-lg text-[10px] font-bold bg-amber-500/20 border border-amber-500/60 text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
            >
              Craft Flak Vest (15 Steel)
            </button>
          ) : null}

          {pawn.hasBionic ? (
            <div className="flex items-center gap-1 text-[10px] text-cyan-300 bg-cyan-950/50 border border-cyan-700/50 rounded px-2 py-0.5 mb-1">
              🦾 Bionic Enhanced (+30% Speed, +25 HP)
            </div>
          ) : bionicUnlocked ? (
            <button
              onClick={() => onInstallBionic(pawn.id)}
              disabled={steelCount < 40 || medicineCount < 2}
              className="w-full mb-1 py-1 px-2 rounded-lg text-[10px] font-bold bg-cyan-500/20 border border-cyan-500/60 text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
            >
              Install Bionic (40 Steel + 2 Med)
            </button>
          ) : null}

          {/* RimWorld Top Skills & Passion Strip */}
          <div className="flex flex-wrap gap-1 mb-1.5">
            {(
              [
                ['Shoot', pawn.skills.shooting],
                ['Melee', pawn.skills.melee],
                ['Build', pawn.skills.construction],
                ['Mine', pawn.skills.mining],
                ['Grow', pawn.skills.growing],
                ['Cook', pawn.skills.cooking],
                ['Med', pawn.skills.medical],
                ['Intel', pawn.skills.intellectual],
              ] as Array<[string, number]>
            )
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([label, lv]) => (
                <span
                  key={label}
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                    lv >= 8
                      ? 'bg-amber-950/60 border-amber-500/60 text-amber-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300'
                  }`}
                >
                  {lv >= 8 ? '🔥' : ''}
                  {label} {lv}
                </span>
              ))}
          </div>

          {/* Streamlined Role Toggles */}
          <div className="mb-1.5">
            <div className="grid grid-cols-4 gap-1">
              {(Object.keys(ROLE_LABELS) as RoleType[]).map((role) => {
                const active = pawn.roles[role];
                const meta = ROLE_LABELS[role];
                return (
                  <button
                    key={role}
                    onClick={() => onToggleRole(pawn.id, role)}
                    className={`py-0.5 px-1 rounded text-[9px] font-semibold border transition ${
                      active
                        ? 'bg-slate-800 text-white border-slate-500'
                        : 'bg-slate-950/50 text-slate-500 border-slate-800'
                    }`}
                  >
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full mr-0.5"
                      style={{ backgroundColor: active ? meta.color : '#475569' }}
                    />
                    {meta.short}
                  </button>
                );
              })}
            </div>
          </div>

          {pawn.thoughts.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-800">
              {pawn.thoughts.slice(0, 3).map((t) => (
                <span
                  key={t.id}
                  className={`text-[9px] px-1.5 py-0.5 rounded ${
                    t.moodDelta >= 0
                      ? 'bg-emerald-950/70 text-emerald-300'
                      : 'bg-rose-950/70 text-rose-300'
                  }`}
                >
                  {t.label} {t.moodDelta >= 0 ? `+${t.moodDelta}` : t.moodDelta}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      {pawn.faction === 'raider' && pawn.downed && !pawn.dead && (
        <div className="grid grid-cols-2 gap-1.5 mt-1">
          <button
            onClick={() => onRecruitRaider(pawn.id)}
            disabled={silverCount < 25}
            className="min-h-[38px] py-1.5 px-2 rounded-lg text-[11px] font-black bg-emerald-400 text-slate-950 hover:brightness-110 disabled:opacity-40 transition"
          >
            Recruit (25 Ag)
          </button>
          {onRansomPrisoner && (
            <button
              onClick={() => onRansomPrisoner(pawn.id)}
              className="min-h-[38px] py-1.5 px-2 rounded-lg text-[11px] font-black rim-btn-brass transition"
            >
              Ransom (+90 Ag)
            </button>
          )}
        </div>
      )}
      {(pawn.faction === 'visitor' || pawn.faction === 'trader') && !pawn.dead && (
        <div className="space-y-1.5 mt-1 pt-1 border-t border-white/10">
          {pawn.backstory && (
            <div className="text-[10px] text-[#b4bfd0]">
              {pawn.backstory} · {WEAPONS[pawn.weapon].name}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {pawn.faction === 'trader' && onOpenTrade && (
              <button
                onClick={onOpenTrade}
                className="min-h-[38px] py-1.5 px-2 rounded-lg text-[11px] font-black rim-btn-brass transition"
              >
                💰 Trade Caravan
              </button>
            )}
            {onOpenVisitorProfile && (
              <button
                onClick={() => onOpenVisitorProfile(pawn.id)}
                className={`${
                  pawn.faction === 'trader' ? '' : 'col-span-2'
                } min-h-[38px] py-1.5 px-2 rounded-lg text-[11px] font-bold bg-teal-900/90 border border-teal-400/60 text-teal-100 hover:bg-teal-800 transition`}
              >
                Inspect / Invite / Arrest
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
