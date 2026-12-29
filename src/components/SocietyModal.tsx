import { newsOf } from '../game/world/campNews';
import { CampStories } from './CampStories';
import { CampBriefing } from './CampBriefing';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BedDouble,
  Crown,
  HeartPulse,
  Scale,
  HandCoins,
  Landmark,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import type { GameState } from '../game/types';
import { CREED_PRESETS, type CreedPresetId } from '../game/systems/ideoligionFaith';
import {
  deserializeLivingTownMemoirs,
  resolveTownSeason,
  serializeLivingTownMemoirs,
  type LivingTownMemoirsState,
  type TownSeasonType,
} from '../game/systems/livingTownMemoirs';
import { FrontierEconomy } from './FrontierEconomy';
import { LegacyPolitics } from './LegacyPolitics';
import { Beliefs } from './Beliefs';
import { Infirmary } from './Infirmary';
import {
  CivicDynastyTab,
  FrontierInnSection,
  buildCivilizationDepthUiViewModel,
  buildFrontierFestivalsViewModel,
  buildFrontierInnViewModel,
  buildWave32RegimesAndPetsViewModel,
  buildWave43DynastyInnovViewModel,
  welcomeInnTravellerAction,
  askGuestRoadIntelAction,
  recruitInnGuestAction,
  type FrontierInnViewModel,
} from './CivicDynastyTab';

export {
  buildFrontierInnViewModel,
  welcomeInnTravellerAction,
  askGuestRoadIntelAction,
  recruitInnGuestAction,
  type FrontierInnViewModel,
};

export interface Wave54SocietyOverviewBannerViewModel {
  colonyName: string;
  day: number;
  seasonLabel: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  regimeName: string;
  rulerTitle: string;
  mayorName: string;
  regimeAndMayorLabel: string;
  creedName: string;
  toleranceLabel: string;
  toleranceTone: 'good' | 'warn' | 'danger';
  faithAndToleranceLabel: string;
  marriedCoupleCount: number;
  enrolledChildrenCount: number;
  avgSchoolingPct: number;
  dynastyAndSchoolLabel: string;
  festivalActive: boolean;
  festivalName: string | null;
  festivalAuraLabel: string;
  memorialHallCount: number;
  memorialHallLabel: string;
  summaryLine: string;
}

type Wave54SocietyAugmentedState = GameState & {
  ideoligionFaith?: { colonyCreed?: string };
  livingExpansion?: {
    townMemoirs?: unknown;
    dynastyInnov?: unknown;
    ideoligion?: { colonyCreed?: string };
    [key: string]: unknown;
  };
  wave53TownMemoirs?: unknown;
  wave43DynastyInnov?: unknown;
};

function sanitizeWave54SocietyText(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/\[histfig\]/gi, '')
    .replace(/\(\s*(?:alive|dead)\s*\)/gi, '')
    .replace(/\b([a-z0-9]+_[a-z0-9_]+)\b/gi, (token) => {
      const lower = token.toLowerCase();
      if (lower in CREED_PRESETS) {
        return CREED_PRESETS[lower as CreedPresetId].name;
      }
      return token
        .split('_')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(' ');
    })
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function isWave54TownSeason(val: unknown): val is TownSeasonType {
  return val === 'spring' || val === 'summer' || val === 'autumn' || val === 'winter';
}

function readWave54TownMemoirsReadOnly(state: GameState): LivingTownMemoirsState | null {
  const host = (state ?? {}) as Wave54SocietyAugmentedState;
  const candidate: unknown = host.livingExpansion?.townMemoirs ?? host.wave53TownMemoirs;
  if (!candidate) return null;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeLivingTownMemoirs(trimmed);
    } catch {
      return null;
    }
  }

  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        if (typeof obj.p === 'string') {
          return deserializeLivingTownMemoirs(obj.p);
        }
        if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
          const inner = obj.p as Record<string, unknown>;
          if (Array.isArray(inner.livingMemoirs) && Array.isArray(inner.memorialHall)) {
            return deserializeLivingTownMemoirs(
              serializeLivingTownMemoirs(inner as unknown as LivingTownMemoirsState)
            );
          }
          return deserializeLivingTownMemoirs(JSON.stringify(inner));
        }
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.lm) && Array.isArray(obj.st)) {
      try {
        return deserializeLivingTownMemoirs(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.livingMemoirs) && Array.isArray(obj.memorialHall)) {
      try {
        return deserializeLivingTownMemoirs(
          serializeLivingTownMemoirs(obj as unknown as LivingTownMemoirsState)
        );
      } catch {
        return null;
      }
    }
  }

  return null;
}

function readWave54CompactDynastyCounts(state: GameState): {
  marriages: number;
  children: number;
  avgSchoolingPct: number;
} {
  const host = (state ?? {}) as Wave54SocietyAugmentedState;
  const raw: unknown = host.livingExpansion?.dynastyInnov ?? host.wave43DynastyInnov;
  if (!raw) return { marriages: 0, children: 0, avgSchoolingPct: 0 };

  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return { marriages: 0, children: 0, avgSchoolingPct: 0 };
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return { marriages: 0, children: 0, avgSchoolingPct: 0 };

  if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
    obj = obj.p as Record<string, unknown>;
  }

  const mArr = Array.isArray(obj.m)
    ? obj.m
    : Array.isArray(obj.marriages)
      ? obj.marriages
      : Array.isArray(obj.couples)
        ? obj.couples
        : [];
  const cArr = Array.isArray(obj.c)
    ? obj.c
    : Array.isArray(obj.children)
      ? obj.children
      : Array.isArray(obj.youth)
        ? obj.youth
        : [];

  let schoolingSum = 0;
  let schoolingCount = 0;
  for (let i = 0; i < cArr.length; i += 1) {
    const entry = cArr[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const sc = Number(rec.sc ?? rec.schoolingPct ?? rec.schooling ?? NaN);
    if (Number.isFinite(sc)) {
      schoolingSum += Math.max(0, Math.min(100, Math.round(sc)));
      schoolingCount += 1;
    }
  }

  return {
    marriages: mArr.length,
    children: cArr.length,
    avgSchoolingPct: schoolingCount > 0 ? Math.round(schoolingSum / schoolingCount) : 0,
  };
}

/**
 * Pure zero-mutation Wave 54 overview banner summarizing the living society
 * at a glance on 390x844 mobile:
 * - Active Regime & Mayor
 * - Ideoligion Faith & Tolerance
 * - Dynasty Marriages & Enrolled Schoolchildren
 * - Active Seasonal Festival Aura
 * - Memorial Hall count
 */
export function buildWave54SocietyOverviewBanner(
  state: GameState
): Wave54SocietyOverviewBannerViewModel {
  const s = (state ?? {}) as Wave54SocietyAugmentedState;
  const day = Math.max(1, Math.floor(Number.isFinite(s.day) ? s.day : 1));
  const colonyName = sanitizeWave54SocietyText(s.colonyName, 'Frontier Colony');

  const townMemoirs = readWave54TownMemoirsReadOnly(s);
  const effectiveSeason: TownSeasonType = isWave54TownSeason(s.season)
    ? s.season
    : townMemoirs && isWave54TownSeason(townMemoirs.season)
      ? townMemoirs.season
      : resolveTownSeason(day).season;
  const seasonLabel = (
    effectiveSeason.charAt(0).toUpperCase() + effectiveSeason.slice(1)
  ) as 'Spring' | 'Summer' | 'Autumn' | 'Winter';

  const regimesVm = buildWave32RegimesAndPetsViewModel(s);
  const depthVm = buildCivilizationDepthUiViewModel(s);
  const dynastyVm = buildWave43DynastyInnovViewModel(s);
  const festivalsVm = buildFrontierFestivalsViewModel(s);

  // 1. Active Regime & Mayor
  const gov = regimesVm.government;
  const regimeName = sanitizeWave54SocietyText(gov.regimeName, 'Communal Collective');
  const rulerTitle = sanitizeWave54SocietyText(gov.rulerTitle, 'Mayor');
  const electedMayor =
    s.mayorId && Array.isArray(s.pawns)
      ? s.pawns.find((p) => p && p.id === s.mayorId && !p.dead)
      : undefined;
  const mayorName = electedMayor?.name
    ? sanitizeWave54SocietyText(electedMayor.name, 'Elected Mayor')
    : sanitizeWave54SocietyText(gov.rulerName, 'Council Assembly');
  const officeLabel = electedMayor
    ? `Mayor ${mayorName}`
    : rulerTitle === 'Mayor'
      ? `Mayor ${mayorName}`
      : `${rulerTitle}: ${mayorName}`;
  const regimeAndMayorLabel = `${regimeName} · ${officeLabel}`;

  // 2. Ideoligion Faith & Tolerance
  const livingCreedRaw =
    s.ideoligionFaith?.colonyCreed ?? s.livingExpansion?.ideoligion?.colonyCreed;
  const resolvedCreedName =
    typeof livingCreedRaw === 'string' && livingCreedRaw in CREED_PRESETS
      ? CREED_PRESETS[livingCreedRaw as CreedPresetId].name
      : sanitizeWave54SocietyText(depthVm.faith.colonyCreedName, 'Church of Dawn');

  let toleranceLabel = 'Tolerant Harmony';
  let toleranceTone: 'good' | 'warn' | 'danger' = 'good';
  if (gov.civilWarActive || gov.conflictStage === 'civil_war') {
    toleranceLabel = 'Religious Civil War';
    toleranceTone = 'danger';
  } else if (gov.conflictStage === 'sectarian_clash' || gov.creedTensionPct >= 65) {
    toleranceLabel = 'Sectarian Friction';
    toleranceTone = 'warn';
  } else if (gov.conflictStage === 'heated_debates' || gov.creedTensionPct >= 35) {
    toleranceLabel = 'Debated Tolerance';
    toleranceTone = 'warn';
  } else if (gov.regimeId === 'frontier_republic') {
    toleranceLabel = 'Charter of Tolerance';
    toleranceTone = 'good';
  }
  const faithAndToleranceLabel = `${resolvedCreedName} · ${toleranceLabel}`;

  // 3. Dynasty Marriages & Enrolled Schoolchildren
  const compactDyn = readWave54CompactDynastyCounts(s);
  const livingYouthCount = Array.isArray(s.pawns)
    ? s.pawns.filter((p) => p && p.faction === 'colony' && !p.dead && p.isYouth).length
    : 0;
  const marriedCoupleCount = Math.max(dynastyVm.marriedCoupleCount, compactDyn.marriages);
  const enrolledChildrenCount = Math.max(
    dynastyVm.childCount,
    compactDyn.children,
    livingYouthCount
  );
  const avgSchoolingPct =
    dynastyVm.childCount > 0
      ? dynastyVm.avgSchoolingPct
      : compactDyn.children > 0
        ? compactDyn.avgSchoolingPct
        : 0;
  const marriageText = `${marriedCoupleCount} ${marriedCoupleCount === 1 ? 'Marriage' : 'Marriages'}`;
  const schoolText = `${enrolledChildrenCount} ${enrolledChildrenCount === 1 ? 'Schoolchild' : 'Schoolchildren'}`;
  const dynastyAndSchoolLabel =
    enrolledChildrenCount > 0 && avgSchoolingPct > 0
      ? `${marriageText} · ${schoolText} (${avgSchoolingPct}% avg)`
      : `${marriageText} · ${schoolText}`;

  // 4. Active Seasonal Festival Aura
  const liveTownFest =
    townMemoirs?.activeFestival && townMemoirs.activeFestival.endsOnDay >= day
      ? townMemoirs.activeFestival
      : null;
  let festivalActive = false;
  let festivalName: string | null = null;
  let festivalAuraLabel = `${seasonLabel} · No Active Festival`;

  if (liveTownFest) {
    festivalActive = true;
    festivalName = sanitizeWave54SocietyText(liveTownFest.name, 'Seasonal Festival');
    const morale = Math.max(0, Math.round(liveTownFest.moraleBoost ?? 0));
    const unity = Math.max(0, Math.round(liveTownFest.unityBoost ?? 0));
    festivalAuraLabel = `${festivalName} (+${morale} Mood · +${unity} Unity Aura)`;
  } else if (festivalsVm.activeBanner?.active) {
    festivalActive = true;
    festivalName = sanitizeWave54SocietyText(festivalsVm.activeBanner.title, 'Frontier Festival');
    const morale = Math.max(0, Math.round(festivalsVm.activeBanner.moodBonusApplied ?? 0));
    festivalAuraLabel = `${festivalName} (+${morale} Mood Aura)`;
  } else if ((townMemoirs?.activeMoraleCapBonus ?? 0) > 0) {
    festivalActive = true;
    festivalName = 'Town Spirit Aura';
    festivalAuraLabel = `Town Spirit Aura (+${Math.round(townMemoirs!.activeMoraleCapBonus)} Mood Cap)`;
  }

  // 5. Memorial Hall Count (deduplicated across Town Memoirs + Colony Memorials)
  const memorialKeys = new Set<string>();
  for (const ep of townMemoirs?.memorialHall ?? []) {
    if (!ep) continue;
    const key =
      ep.colonistName?.trim().toLowerCase() || ep.colonistId?.trim().toLowerCase();
    if (key) memorialKeys.add(key);
  }
  for (const mem of s.memorials ?? []) {
    if (!mem) continue;
    const key = mem.name?.trim().toLowerCase() || mem.id?.trim().toLowerCase();
    if (key) memorialKeys.add(key);
  }
  const memorialHallCount = memorialKeys.size;
  const memorialHallLabel = `Memorial Hall: ${memorialHallCount} Honored`;

  const summaryLine = `${regimeAndMayorLabel} · ${faithAndToleranceLabel} · ${dynastyAndSchoolLabel}`;

  return {
    colonyName,
    day,
    seasonLabel,
    regimeName,
    rulerTitle,
    mayorName,
    regimeAndMayorLabel,
    creedName: resolvedCreedName,
    toleranceLabel,
    toleranceTone,
    faithAndToleranceLabel,
    marriedCoupleCount,
    enrolledChildrenCount,
    avgSchoolingPct,
    dynastyAndSchoolLabel,
    festivalActive,
    festivalName,
    festivalAuraLabel,
    memorialHallCount,
    memorialHallLabel,
    summaryLine,
  };
}

const sections = [
  ['Households', Crown, LegacyPolitics],
  ['Economy', HandCoins, FrontierEconomy],
  ['Beliefs', Scale, Beliefs],
  ['Infirmary', HeartPulse, Infirmary],
  ['Dynasty', Landmark, CivicDynastyTab],
] as const;

type SocietySection = 0 | 1 | 2 | 3 | 4 | 'briefing' | 'stories' | 'inn';

export function SocietyModal({s,save,close,focus,stories}:{stories?:boolean;s:GameState;save:()=>void;close:()=>void;focus:(x:number,y:number)=>void}){
  const [section,select] = useState<SocietySection>(stories?'stories':0);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(()=>{back.current?.focus({preventScroll:true})},[]);
  const nav=useRef<HTMLElement>(null);
  const Panel=typeof section==='number'?sections[section]?.[2]:undefined;
  const innVm = buildFrontierInnViewModel(s);
  const societyBannerVm = buildWave54SocietyOverviewBanner(s);
  function open(index:0|1|2|3){
    select(index);
    nav.current?.querySelectorAll('button')[index]?.focus({preventScroll:true});
  }
  return <div role="dialog" aria-modal="true" aria-label="Society" onClick={e=>{if(e.target===e.currentTarget)close()}}
    className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/85 backdrop-blur-sm flex items-center justify-center">
    <section className="w-full max-w-2xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
      <header className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 px-3 py-2 bg-[#11191C] shrink-0 border-b border-white/10">
        <div className="flex items-center justify-between gap-2 sm:contents">
          <button ref={back} type="button" aria-label="Back to colony" onClick={close}
            className="shrink-0 whitespace-nowrap min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:text-slate-400 flex gap-1 items-center font-bold text-sm">
            <ArrowLeft size={18}/> Back
          </button>
          <div className="flex items-center gap-1.5 sm:order-3 sm:ml-auto shrink-0">
            <button type="button" className={'shrink-0 whitespace-nowrap rounded-xl min-h-[44px] px-2.5 text-xs font-bold disabled:text-slate-400 flex items-center gap-1 '+(section==='inn'?'rim-btn-brass':'rim-btn-steel')} aria-pressed={section==='inn'} onClick={()=>select(section==='inn'?0:'inn')}>
              <BedDouble size={14} aria-hidden="true"/>Inn{innVm.stayingCount>0?` (${innVm.stayingCount})`:''}
            </button>
            <button type="button" className={'shrink-0 whitespace-nowrap rounded-xl min-h-[44px] px-2.5 text-xs font-bold disabled:text-slate-400 '+(section==='briefing'?'rim-btn-brass':'rim-btn-steel')} aria-pressed={section==='briefing'} onClick={()=>select(section==='briefing'?0:'briefing')}>Briefing</button>
          </div>
        </div>
        <div className="min-w-0 flex flex-row-reverse items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0 sm:flex-1 sm:order-2 px-0.5 sm:px-0">
          <div className="shrink-0 whitespace-nowrap text-[#E8AD55] uppercase tracking-wider text-[11px] font-bold rf-nums">Society · Day {s.day}</div>
          <h2 className="min-w-0 truncate rim-display text-base sm:text-lg font-bold leading-tight">{s.colonyName}</h2>
        </div>
      </header>
      <nav ref={nav} aria-label="Society sections" className="rf-world-tabs grid grid-cols-2 sm:grid-cols-5 gap-1.5 px-2 py-1.5 bg-[#162024] shrink-0">
        {sections.map(([name,Icon],i)=><button key={name} type="button" aria-pressed={section===i} onClick={()=>select(i as 0|1|2|3|4)}
          className={'min-h-[44px] rounded-xl text-xs font-bold disabled:text-slate-400 flex items-center justify-center gap-1 '+(section===i?'rim-btn-brass':'rim-btn-steel text-[#c2d1d1]')}>
          <Icon size={15}/>{name}</button>)}
      </nav>
      <div key={String(section)} data-testid="society-body" className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4 text-sm text-[#dae4e5] leading-relaxed [overflow-wrap:anywhere]">
        <div
          data-testid="wave54-society-clarity-banner"
          className="rounded-xl bg-[#11191C]/90 border border-[#E8AD55]/45 px-3 py-2.5 mb-3 space-y-2 min-w-0 disabled:text-slate-400"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Crown size={15} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
              <span
                data-testid="wave54-society-regime-mayor"
                className="font-bold text-xs sm:text-sm text-[#F1EDE2] break-words min-w-0"
              >
                {societyBannerVm.regimeAndMayorLabel}
              </span>
            </div>
            <span
              data-testid="wave54-society-tolerance-badge"
              className={`inline-flex items-center self-start sm:self-auto px-2 py-0.5 rounded-md border text-[11px] font-bold leading-none shrink-0 ${
                societyBannerVm.toleranceTone === 'danger'
                  ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                  : societyBannerVm.toleranceTone === 'warn'
                    ? 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                    : 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
              }`}
            >
              {societyBannerVm.toleranceLabel}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs min-w-0">
            <div
              data-testid="wave54-society-faith-pill"
              className="rounded-lg bg-[#162024]/90 border border-[#3E5056]/70 px-2.5 py-1.5 flex items-start gap-1.5 min-w-0"
            >
              <Scale size={13} className="text-[#98DBEC] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="text-[#dae4e5] break-words min-w-0">
                <strong className="text-[#F1EDE2]">Faith:</strong>{' '}
                {societyBannerVm.faithAndToleranceLabel}
              </span>
            </div>
            <div
              data-testid="wave54-society-dynasty-pill"
              className="rounded-lg bg-[#162024]/90 border border-[#3E5056]/70 px-2.5 py-1.5 flex items-start gap-1.5 min-w-0"
            >
              <BookOpen size={13} className="text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="text-[#dae4e5] break-words min-w-0">
                <strong className="text-[#F1EDE2]">Dynasty:</strong>{' '}
                {societyBannerVm.dynastyAndSchoolLabel}
              </span>
            </div>
            <div
              data-testid="wave54-society-festival-pill"
              className={`rounded-lg border px-2.5 py-1.5 flex items-start gap-1.5 min-w-0 ${
                societyBannerVm.festivalActive
                  ? 'bg-[#241D12]/90 border-[#F59E0B]/60'
                  : 'bg-[#162024]/90 border-[#3E5056]/70'
              }`}
            >
              <Sparkles size={13} className="text-[#E8AD55] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="text-[#dae4e5] break-words min-w-0">
                <strong className="text-[#F1EDE2]">Festival Aura:</strong>{' '}
                {societyBannerVm.festivalAuraLabel}
              </span>
            </div>
            <div
              data-testid="wave54-society-memorial-pill"
              className="rounded-lg bg-[#162024]/90 border border-[#3E5056]/70 px-2.5 py-1.5 flex items-start gap-1.5 min-w-0"
            >
              <Landmark size={13} className="text-[#AEC0C1] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="text-[#dae4e5] break-words min-w-0">
                <strong className="text-[#F1EDE2]">{societyBannerVm.memorialHallLabel}</strong>
              </span>
            </div>
          </div>
        </div>
        {section!=='stories'&&(newsOf(s)?.entries?.length??0)>0&&<button type="button" onClick={()=>select('stories')}
          className="w-full rim-btn-steel text-sm font-semibold disabled:text-slate-400 flex items-center justify-between px-3 min-h-[44px] rounded-xl mb-3 gap-2">
          <span>Camp stories</span><span className="text-xs text-[#f4c477] truncate">{newsOf(s)?.entries?.[0]?.title} ›</span>
        </button>}
        {section==='stories'?<CampStories s={s} save={save} open={open}/>:section==='briefing'?<CampBriefing s={s} open={open} focus={focus}/>:section==='inn'?<FrontierInnSection s={s} save={save}/>:Panel?<Panel s={s} save={save}/>:null}
      </div>
    </section>
  </div>
}
