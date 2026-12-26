import React from 'react';
import { BookOpen, CheckCircle2, Circle, Compass, FlaskConical, Hammer, Layers, X } from 'lucide-react';
import { countBuiltStructure, hasBuiltStructure } from '../game/engine';
import { ActiveTool, GameState } from '../game/types';

interface EarlyGameGuideProps {
  state: GameState;
  onSelectBuild: (structure: Extract<ActiveTool, { category: 'build' }>['structure']) => void;
  onSelectZone: (zone: 'grow' | 'stockpile') => void;
  onOpenTech: () => void;
  onTriggerSampleEvent: () => void;
  onClose: () => void;
}

export const EarlyGameGuide: React.FC<EarlyGameGuideProps> = ({
  state,
  onSelectBuild,
  onSelectZone,
  onOpenTech,
  onTriggerSampleEvent,
  onClose,
}) => {
  const beds = countBuiltStructure(state, 'bed') + countBuiltStructure(state, 'med_bed');
  const hearth = countBuiltStructure(state, 'campfire') + countBuiltStructure(state, 'stove');
  const table = countBuiltStructure(state, 'table');
  const desk = countBuiltStructure(state, 'research_bench');
  const hasElec = Boolean(state.research.unlocked.electricity);
  const solar = countBuiltStructure(state, 'solar_panel');
  const cover = countBuiltStructure(state, 'sandbag') + countBuiltStructure(state, 'turret');
  const hasShip = Boolean(state.research.unlocked.starship) && hasBuiltStructure(state, 'ship_reactor');

  const steps = [
    {
      num: 1,
      title: 'Shelter & 3 Beds (Early Day 1)',
      desc: 'Bangun dinding kayu + pintu + 3 Bed agar colonist tidak tidur di tanah (-4 Mood).',
      done: beds >= 3,
      progress: `${Math.min(3, beds)}/3 Beds`,
      ctaLabel: 'Build Bed',
      ctaIcon: Hammer,
      action: () => {
        onSelectBuild('bed');
        onClose();
      },
    },
    {
      num: 2,
      title: 'Food, Campfire & Dining Table',
      desc: 'Tanam padi (Grow Rice), lalu bangun Campfire untuk masak & Dining Table (+4 Mood).',
      done: hearth >= 1 && table >= 1,
      progress: `${hearth >= 1 ? 1 : 0}/1 Fire · ${table >= 1 ? 1 : 0}/1 Table`,
      ctaLabel: hearth < 1 ? 'Build Campfire' : 'Build Table',
      ctaIcon: hearth < 1 ? Hammer : Layers,
      action: () => {
        onSelectBuild(hearth < 1 ? 'campfire' : 'table');
        onClose();
      },
    },
    {
      num: 3,
      title: 'Build Research Desk (Buka Teknologi)',
      desc: 'Solar Panel, Battery, & Turret terkunci di awal! Bangun Research Desk dulu untuk mulai riset.',
      done: desk >= 1,
      progress: `${Math.min(1, desk)}/1 Desk`,
      ctaLabel: 'Build Desk',
      ctaIcon: Hammer,
      action: () => {
        onSelectBuild('research_bench');
        onClose();
      },
    },
    {
      num: 4,
      title: 'Research "Solar & Batteries" (Electricity)',
      desc: 'Colonist peneliti otomatis bekerja di Desk. Selesai riset -> buka Solar Panel, Battery & Electric Stove!',
      done: hasElec,
      progress: hasElec ? 'Unlocked!' : `${Math.round(state.research.progress.electricity ?? 0)}/35 RP`,
      ctaLabel: 'Open Tech',
      ctaIcon: FlaskConical,
      action: () => {
        onOpenTech();
        onClose();
      },
    },
    {
      num: 5,
      title: 'Power Grid & Raid Defenses (Mid Game)',
      desc: 'Pasang Solar Panel (+600W), Sandbags, Spike Traps, lalu riset Gun Turrets & Flak Armor.',
      done: solar >= 1 && cover >= 2,
      progress: `${Math.min(1, solar)}/1 Solar · ${Math.min(2, cover)}/2 Def`,
      ctaLabel: hasElec && solar < 1 ? 'Build Solar' : 'Build Cover',
      ctaIcon: Hammer,
      action: () => {
        onSelectBuild(hasElec && solar < 1 ? 'solar_panel' : 'sandbag');
        onClose();
      },
    },
    {
      num: 6,
      title: 'Starship Escape (Late Game)',
      desc: 'Riset Starship Escape, bangun Ship Reactor, dan tahan 3 gelombang Raid terakhir untuk menang!',
      done: hasShip,
      progress: state.research.unlocked.starship ? 'Tech Ready' : 'Late Goal',
      ctaLabel: 'View Tech',
      ctaIcon: FlaskConical,
      action: () => {
        onOpenTech();
        onClose();
      },
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rim-panel-warm rounded-2xl p-3.5 sm:p-4 shadow-2xl space-y-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#e2a84b]" />
            <div>
              <h2 className="rim-display text-base sm:text-lg font-bold text-[#f8f3e9] leading-none">
                RimWorld Colony Survival Guide
              </h2>
              <p className="text-[10px] text-[#b4bfd0] mt-0.5">
                Panduan Early → Mid → Late Game · Tap tombol aksi untuk langsung pilih alat
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg rim-btn-steel text-slate-300 hover:text-white"
            aria-label="Close Guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          {steps.map((s) => {
            const Icon = s.ctaIcon;
            return (
              <div
                key={s.num}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 border ${
                  s.done
                    ? 'bg-emerald-950/45 border-emerald-500/40'
                    : 'bg-[#121720]/85 border-white/10'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {s.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#e2a84b] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-[#f3efe6]">{s.title}</span>
                      <span className="rim-mono text-[9.5px] px-1.5 py-0.2 rounded bg-white/10 text-[#e6ba6e] font-bold">
                        {s.progress}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#a7b3c4] leading-snug mt-0.5">{s.desc}</p>
                  </div>
                </div>
                {!s.done && (
                  <button
                    onClick={s.action}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg rim-btn-brass text-[10.5px] font-black flex items-center gap-1 shrink-0"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {s.ctaLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 flex-wrap">
          <button
            onClick={() => {
              onSelectZone('grow');
              onClose();
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg rim-btn-steel text-[11px] font-bold flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            Expand Rice Farm
          </button>
          <button
            onClick={() => {
              onTriggerSampleEvent();
              onClose();
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#282115] border border-[#e2a84b]/60 text-[#f3ce8d] text-[11px] font-bold flex items-center gap-1.5"
          >
            <Compass className="w-3.5 h-3.5" />
            Meet Frontier Stranger / Caravan
          </button>
        </div>
      </div>
    </div>
  );
};
