import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Compass,
  Dices,
  Download,
  Flame,
  HeartPulse,
  Mountain,
  Music,
  Pin,
  Play,
  Plus,
  Rocket,
  Shield,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Sun,
  Trash2,
  Trees,
  Trophy,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { DIRECTORS, SCENARIOS, WEAPONS } from '../game/constants';
import { generateStartingCrew } from '../game/mapGen';
import { sound } from '../game/sound';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  listSaveSlots,
  loadPlayerLegacy,
  MAX_SAVE_SLOTS,
  PlayerLegacyProfile,
  SaveSlotMeta,
  SaveSlotPreviewPawn,
  togglePinSaveSlot,
  updatePlayerProfile,
} from '../game/storage';
import { BiomeType, DifficultyType, Pawn, ScenarioType } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { ResourceIcon } from './ResourceIcon';

export interface TitleDashboardProps {
  onContinueSlot: (colonyId: string) => void;
  onStartNewColony: (config: {
    colonyName: string;
    biome: BiomeType;
    difficulty: DifficultyType;
    scenario: ScenarioType;
    crew: Pawn[];
    firstRoof?: boolean;
    firstLightPrototype?: boolean;
    earlyStoryPrototypes?: boolean;
  }) => void;
  onQuickStart?: () => void;
  muted?: boolean;
  musicMuted?: boolean;
  onToggleMute?: () => void;
  onToggleMusic?: () => void;
}

type DashboardView = 'colonies' | 'new' | 'legacy';

const COLONY_NAME_PRESETS = [
  'New Horizon',
  'Iron Mesa',
  'Frosthold',
  'Dustwatch',
  'Emberfall',
  'Starhaven',
  'Redrock',
  'Dawnspire',
  'Aegis Ridge',
  'Solstice Reach',
];

const BIOME_CARDS: Array<{
  id: BiomeType;
  label: string;
  temp: string;
  summary: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'temperate',
    label: 'Temperate',
    temp: '14–26°C',
    summary: 'Fertile rice soil, pine timber, mild seasonal swings.',
    accent: '#71BD88',
    icon: Trees,
  },
  {
    id: 'desert',
    label: 'Desert',
    temp: '24–45°C',
    summary: 'Rich steel veins, scarce timber, punishing heatwaves.',
    accent: '#E8AD55',
    icon: Sun,
  },
  {
    id: 'tundra',
    label: 'Tundra',
    temp: '-22–4°C',
    summary: 'Bitter frost, brief growing windows, vital hearth heat.',
    accent: '#65B5CE',
    icon: Snowflake,
  },
];

const EMBERS = [
  { left: '12%', delay: '0s', duration: '9s', size: 3 },
  { left: '24%', delay: '2.1s', duration: '11s', size: 4 },
  { left: '38%', delay: '4.4s', duration: '8.5s', size: 3 },
  { left: '54%', delay: '1.2s', duration: '10.5s', size: 3.5 },
  { left: '68%', delay: '3.5s', duration: '9.5s', size: 4 },
  { left: '81%', delay: '0.8s', duration: '12s', size: 3 },
  { left: '91%', delay: '5.1s', duration: '10s', size: 3.5 },
];

const STARS = [
  { x: 8, y: 30, r: 0.85, o: 0.45 },
  { x: 17, y: 26, r: 0.95, o: 0.5 },
  { x: 26, y: 36, r: 0.7, o: 0.4 },
  { x: 35, y: 29, r: 0.9, o: 0.45 },
  { x: 46, y: 34, r: 0.8, o: 0.4 },
  { x: 58, y: 27, r: 1.0, o: 0.5 },
  { x: 67, y: 35, r: 0.8, o: 0.4 },
  { x: 76, y: 28, r: 0.9, o: 0.45 },
  { x: 84, y: 38, r: 0.85, o: 0.45 },
  { x: 93, y: 31, r: 0.95, o: 0.5 },
];

function previewToPortraitPawn(preview: SaveSlotPreviewPawn): Pawn {
  return {
    id: preview.id,
    name: preview.name,
    faction: 'colony',
    x: 0,
    y: 0,
    hp: preview.hp,
    maxHp: preview.maxHp,
    bleeding: 0,
    downed: preview.downed,
    dead: false,
    skinColor: preview.skinColor,
    shirtColor: preview.shirtColor,
    hairColor: preview.hairColor,
    food: 80,
    rest: 80,
    mood: 75,
    targetMood: 75,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: preview.trait,
    traitDesc: '',
    skills: {
      shooting: 5,
      melee: 5,
      construction: 5,
      mining: 5,
      growing: 5,
      cooking: 5,
      medical: 5,
      intellectual: 5,
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    },
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Ready' },
    facing: 1,
    bobPhase: 0,
  };
}

function formatSavedTime(savedAt: number): string {
  if (!savedAt) return 'Recently';
  const diffMin = Math.max(0, Math.round((Date.now() - savedAt) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatDirectorName(directorId: string): string {
  return DIRECTORS.find((d) => d.id === directorId)?.name ?? 'Director Kestrel';
}

function formatScenarioName(scenario: ScenarioType): string {
  return SCENARIOS.find((s) => s.id === scenario)?.name ?? 'Drop-Pod Survivors';
}

function formatBiomeName(biome: BiomeType): string {
  return BIOME_CARDS.find((b) => b.id === biome)?.label ?? (biome.charAt(0).toUpperCase() + biome.slice(1));
}

function formatSeasonName(season: string): string {
  return season ? season.charAt(0).toUpperCase() + season.slice(1) : 'Spring';
}

function isSlotFallen(slot: SaveSlotMeta): boolean {
  return slot.survivorsCount <= 0 || slot.nextChallenge === 'Colony Fallen';
}

export const TitleDashboard: React.FC<TitleDashboardProps> = ({
  onContinueSlot,
  onStartNewColony,
  onQuickStart,
  muted: mutedProp,
  musicMuted: musicMutedProp,
  onToggleMute: onToggleMuteProp,
  onToggleMusic: onToggleMusicProp,
}) => {
  const [slots, setSlots] = useState<SaveSlotMeta[]>(() => listSaveSlots());
  const [legacy, setLegacy] = useState<PlayerLegacyProfile>(() => loadPlayerLegacy());
  const [view, setView] = useState<DashboardView>(() => (listSaveSlots().length > 0 ? 'colonies' : 'new'));

  // Local fallback audio states when props aren't passed
  const [localMuted, setLocalMuted] = useState(() => sound.muted);
  const [localMusicMuted, setLocalMusicMuted] = useState(() => sound.musicMuted);

  const muted = mutedProp ?? localMuted;
  const musicMuted = musicMutedProp ?? localMusicMuted;

  // New Colony Setup State
  const [colonyName, setColonyName] = useState('New Horizon');
  const [selectedBiome, setSelectedBiome] = useState<BiomeType>('temperate');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyType>('classic');
  const [selectedScenario, setSelectedScenario] = useState<ScenarioType>('crashlanded');
  const [firstLightPrototype, setFirstLightPrototype] = useState(true);
  const [earlyStoryPrototypes, setEarlyStoryPrototypes] = useState(false);
  const [crewMode, setCrewMode] = useState<'hero' | 'random'>('hero');
  const [crew, setCrew] = useState<Pawn[]>(() => generateStartingCrew('crashlanded', true));

  // Save management UI states
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<{ kind: 'good' | 'warn'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Commander Profile name editing
  const [editingName, setEditingName] = useState(false);
  const [commanderNameDraft, setCommanderNameDraft] = useState(() => legacy.playerName);

  const showToast = (kind: 'good' | 'warn', text: string) => {
    setStatusToast({ kind, text });
    window.setTimeout(() => {
      setStatusToast((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const handleToggleMute = () => {
    if (onToggleMuteProp) {
      onToggleMuteProp();
      return;
    }
    const next = !localMuted;
    setLocalMuted(next);
    sound.setMuted(next);
    if (!next) {
      sound.unlock();
      sound.play('click');
    }
  };

  const handleToggleMusic = () => {
    if (onToggleMusicProp) {
      onToggleMusicProp();
      return;
    }
    const next = !localMusicMuted;
    setLocalMusicMuted(next);
    sound.setMusicMuted(next);
    if (!next) {
      sound.unlock();
      sound.play('click');
    }
  };

  const handleSelectScenario = (sc: ScenarioType) => {
    sound.unlock();
    sound.play('click');
    setSelectedScenario(sc);
    setCrew(generateStartingCrew(sc, crewMode === 'hero'));
  };

  const handleRerollCrew = () => {
    sound.unlock();
    sound.play('click');
    setCrewMode('random');
    setCrew(generateStartingCrew(selectedScenario, false));
  };

  const handleUseHeroCrew = () => {
    sound.unlock();
    sound.play('click');
    setCrewMode('hero');
    setCrew(generateStartingCrew(selectedScenario, true));
  };

  const handleRandomizeName = () => {
    sound.unlock();
    sound.play('click');
    const pool = COLONY_NAME_PRESETS.filter((n) => n !== colonyName);
    setColonyName(pool[Math.floor(Math.random() * pool.length)]);
  };

  const handleTogglePin = (slot: SaveSlotMeta) => {
    sound.unlock();
    sound.play('click');
    const nowPinned = togglePinSaveSlot(slot.colonyId);
    setSlots(listSaveSlots());
    showToast(
      'good',
      nowPinned
        ? `"${slot.colonyName}" pinned — protected from auto-archiving.`
        : `"${slot.colonyName}" unpinned.`
    );
  };

  const handleDeleteSlot = (colonyId: string) => {
    deleteSaveSlot(colonyId);
    const updated = listSaveSlots();
    setSlots(updated);
    setLegacy(loadPlayerLegacy());
    setConfirmDeleteId(null);
    sound.play('click');
    showToast('good', 'Colony slot removed — chronicle preserved in Colony Legacy.');
    if (updated.length === 0 && view === 'colonies') {
      setView('new');
    }
  };

  const handleExportSlot = (slot: SaveSlotMeta) => {
    const json = exportSaveJson(slot.colonyId);
    if (!json) {
      showToast('warn', 'Could not read colony save data for export.');
      return;
    }
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = slot.colonyName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.href = url;
      a.download = `rimfront-${slug}-day${slot.day}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('good', `Exported "${slot.colonyName}" JSON backup.`);
    } catch {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(json).catch(() => {});
        showToast('good', `Copied "${slot.colonyName}" JSON to clipboard.`);
      } else {
        showToast('warn', 'Export unavailable in this browser.');
      }
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = importSaveJson(text);
      if (result.ok) {
        const updated = listSaveSlots();
        setSlots(updated);
        setLegacy(loadPlayerLegacy());
        setView('colonies');
        showToast(
          'good',
          result.archivedEvictedName
            ? `Colony imported! "${result.archivedEvictedName}" was archived to Colony Legacy.`
            : 'Colony save imported cleanly!'
        );
      } else {
        showToast('warn', result.error ?? 'Invalid colony save file.');
      }
    } catch {
      showToast('warn', 'Failed to read save file.');
    }
  };

  const handleSaveCommanderName = () => {
    const updated = updatePlayerProfile({ playerName: commanderNameDraft });
    setLegacy(updated);
    setCommanderNameDraft(updated.playerName);
    setEditingName(false);
    showToast('good', 'Commander profile updated locally.');
  };

  const primarySlot = slots[0] ?? null;
  const secondarySlots = slots.slice(1);
  const slotsFull = slots.length >= MAX_SAVE_SLOTS;
  const oldestUnpinnedSlot =
    slots
      .filter((s) => !s.pinned)
      .sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0))[0] ?? null;
  const scenarioDef = SCENARIOS.find((s) => s.id === selectedScenario) ?? SCENARIOS[0];
  const directorDef = DIRECTORS.find((d) => d.difficulty === selectedDifficulty) ?? DIRECTORS[1];

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#11191C] text-[#F1EDE2]">
      {/* Scoped Ember Drift Keyframes (respecting reduced motion) */}
      <style>{`
        @keyframes rfEmberRise {
          0% { transform: translateY(0) translateX(0) scale(0.8); opacity: 0; }
          20% { opacity: 0.72; }
          80% { opacity: 0.45; }
          100% { transform: translateY(-48vh) translateX(18px) scale(0.35); opacity: 0; }
        }
        .rf-ember {
          animation: rfEmberRise var(--ember-dur, 10s) ease-out infinite;
          animation-delay: var(--ember-delay, 0s);
        }
        @media (prefers-reduced-motion: reduce) {
          .rf-ember { animation: none !important; opacity: 0.25 !important; }
        }
      `}</style>

      {/* Lush Animated Frontier Twilight Backdrop */}
      <div className="fixed inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 85% 55% at 50% 82%, rgba(232,173,85,0.22) 0%, rgba(162,88,48,0.12) 34%, rgba(17,25,28,0.92) 72%, #0B1215 100%)',
          }}
        />

        {/* SVG Sky, Stars, Drift-7 Horizon Moon, Mountain Ridges & Pine Silhouettes */}
        <svg
          viewBox="0 0 1440 800"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-0 w-full h-full opacity-90"
        >
          <defs>
            <linearGradient id="rfTwilightSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0B1317" />
              <stop offset="48%" stopColor="#15232A" />
              <stop offset="80%" stopColor="#2A2B2B" />
              <stop offset="100%" stopColor="#3B2B22" />
            </linearGradient>
            <radialGradient id="rfMoonGlow" cx="76%" cy="22%" r="22%">
              <stop offset="0%" stopColor="#E8AD55" stopOpacity="0.28" />
              <stop offset="50%" stopColor="#65B5CE" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#11191C" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="1440" height="800" fill="url(#rfTwilightSky)" />
          <rect width="1440" height="800" fill="url(#rfMoonGlow)" />

          {/* Stars */}
          {STARS.map((s, i) => (
            <circle
              key={i}
              cx={s.x * 14.4}
              cy={s.y * 7}
              r={s.r * 1.5}
              fill="#F1EDE2"
              opacity={s.o}
            />
          ))}

          {/* Distant Drift-7 Gas Giant Arc & Companion Moon */}
          <circle cx="1090" cy="180" r="68" fill="#1D2E35" stroke="#65B5CE" strokeOpacity="0.28" strokeWidth="1.5" />
          <path
            d="M 1035 168 Q 1092 142 1152 172"
            fill="none"
            stroke="#E8AD55"
            strokeOpacity="0.32"
            strokeWidth="2.5"
          />
          <circle cx="972" cy="134" r="16" fill="#2A393F" stroke="#E8AD55" strokeOpacity="0.35" strokeWidth="1" />

          {/* Far Mountain Range */}
          <path
            d="M 0 600 L 140 500 L 290 545 L 470 455 L 650 535 L 840 465 L 1030 520 L 1220 440 L 1380 510 L 1440 490 L 1440 800 L 0 800 Z"
            fill="#141F24"
          />
          {/* Mid Ridge */}
          <path
            d="M 0 650 L 190 570 L 390 620 L 580 555 L 780 615 L 980 560 L 1190 615 L 1440 555 L 1440 800 L 0 800 Z"
            fill="#10191D"
          />
          {/* Pine Silhouette Fringe */}
          <path
            d="M 0 720 L 22 672 L 42 718 L 62 662 L 85 720 L 115 680 L 138 724 L 185 692 L 214 732 L 258 678 L 288 730 L 340 700 L 380 738 L 430 698 L 468 742 L 540 715 L 610 745 L 710 730 L 820 742 L 910 712 L 950 742 L 1020 695 L 1058 738 L 1110 682 L 1144 732 L 1195 675 L 1228 728 L 1272 668 L 1304 724 L 1352 660 L 1385 720 L 1418 672 L 1440 712 L 1440 800 L 0 800 Z"
            fill="#0B1114"
          />
        </svg>

        {/* Warm Drifting Hearth Embers */}
        {EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className="rf-ember absolute bottom-6 rounded-full"
            style={
              {
                left: ember.left,
                width: `${ember.size}px`,
                height: `${ember.size}px`,
                backgroundColor: idx % 2 === 0 ? '#E8AD55' : '#F1A543',
                boxShadow: '0 0 8px rgba(232,173,85,0.75)',
                '--ember-dur': ember.duration,
                '--ember-delay': ember.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Hidden File Input for Save JSON Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* Centered max-w-5xl Full-Viewport Responsive Shell */}
      <div className="relative z-10 max-w-5xl mx-auto min-h-full flex flex-col justify-between px-3 sm:px-6 py-4 sm:py-6 safe-pad gap-4">
        {/* TOP HEADER BAR: Original RIMFRONT Emblem + Navigation + Audio */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Original RimFront Forged Brass Emblem */}
            <div className="w-11 h-11 rounded-xl rim-btn-brass flex items-center justify-center shrink-0">
              <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
                <path
                  d="M18 3L31 10.5V25.5L18 33L5 25.5V10.5L18 3Z"
                  stroke="#11191C"
                  strokeWidth="2.2"
                  fill="rgba(17,25,28,0.12)"
                />
                <path
                  d="M18 8C21.5 12.6 24 15.8 24 20A6 6 0 1 1 12 20C12 17 13.4 14.3 15.6 11.8C15.6 14 16.7 15.2 18 15.2C18 12.6 18.8 10.3 18 8Z"
                  fill="#11191C"
                />
                <circle cx="18" cy="21.5" r="2.2" fill="#E8AD55" />
              </svg>
            </div>
            <div>
              <h1 className="rim-display text-2xl sm:text-3xl font-bold tracking-[0.14em] text-[#F1EDE2] leading-none">
                RIMFRONT
              </h1>
              <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#E8AD55] mt-1">
                DRIFT-7 COLONY SURVIVAL
              </p>
            </div>
          </div>

          {/* Primary Navigation + Audio Controls */}
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <nav className="flex items-center gap-1 sm:gap-1.5 bg-[#1C282D]/90 border border-[#AEC0C1]/25 rounded-xl p-1 max-w-full overflow-x-auto no-scrollbar">
              {slots.length > 0 && (
                <button
                  type="button"
                  onClick={() => setView('colonies')}
                  className={`min-h-[44px] px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1 sm:gap-1.5 transition rf-nums ${
                    view === 'colonies' ? 'rim-btn-brass' : 'text-[#AEC0C1] hover:text-[#F1EDE2]'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Colonies ({slots.length} / {MAX_SAVE_SLOTS})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setView('new')}
                className={`min-h-[44px] px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1 sm:gap-1.5 transition ${
                  view === 'new' ? 'rim-btn-brass' : 'text-[#AEC0C1] hover:text-[#F1EDE2]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>New Colony</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLegacy(loadPlayerLegacy());
                  setView('legacy');
                }}
                className={`min-h-[44px] px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1 sm:gap-1.5 transition ${
                  view === 'legacy' ? 'rim-btn-brass' : 'text-[#AEC0C1] hover:text-[#F1EDE2]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>Legacy</span>
              </button>
            </nav>

            <button
              type="button"
              onClick={handleToggleMusic}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 border transition ${
                !muted && !musicMuted
                  ? 'bg-[#2C281E] border-[#E8AD55]/70 text-[#E8AD55]'
                  : 'rim-btn-steel text-[#AEC0C1]'
              }`}
              title={musicMuted ? 'Unmute Frontier Music' : 'Mute Frontier Music'}
            >
              <Music className="w-4 h-4" />
              <span>{!muted && !musicMuted ? 'BGM' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition ${
                !muted
                  ? 'bg-[#2C281E] border-[#E8AD55]/70 text-[#E8AD55]'
                  : 'rim-btn-steel text-[#F08076]'
              }`}
              aria-label={muted ? 'Unmute All Audio' : 'Mute All Audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Feedback Toast */}
        {statusToast && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center justify-between gap-2 border ${
              statusToast.kind === 'good'
                ? 'bg-[#172B22] border-[#71BD88]/65 text-[#71BD88]'
                : 'bg-[#33221C] border-[#F1A543]/65 text-[#F1A543]'
            }`}
          >
            <span>{statusToast.text}</span>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              className="min-h-[44px] px-2.5 text-[#F1EDE2] opacity-80 hover:opacity-100 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 1: MULTI-SLOT CONTINUE COLONY CARDS                         */}
        {/* ================================================================ */}
        {view === 'colonies' && primarySlot && (() => {
          const primaryFallen = isSlotFallen(primarySlot);
          return (
          <main className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.95fr] gap-4 flex-1 items-start">
            {/* Left: Primary Hero Continue Card + Secondary Slots */}
            <div className="space-y-3.5">
              {/* Primary Hero Continue Card */}
              <section className="rim-panel-warm rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-[0.14em] ${
                          primaryFallen ? 'text-[#F08076]' : 'text-[#E8AD55]'
                        }`}
                      >
                        {primaryFallen ? 'Fallen Colony Record' : 'Active Frontier Save'}
                      </span>
                      {primarySlot.pinned && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E8AD55]/20 border border-[#E8AD55]/60 text-[#E8AD55]">
                          <Pin className="w-3 h-3 fill-current" />
                          Protected
                        </span>
                      )}
                      {primarySlot.hasBackup && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#71BD88]/20 border border-[#71BD88]/50 text-[#71BD88]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Backup Protected
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <h2 className="rim-display text-2xl sm:text-3xl font-bold text-[#F1EDE2]">
                        {primarySlot.colonyName}
                      </h2>
                      {primarySlot.campLabel && (
                        <span
                          data-testid="hero-camp-badge"
                          className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-[#162024] border border-[#AEC0C1]/35 text-[#F1EDE2]"
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-black/35 shadow-sm"
                            style={{ backgroundColor: primarySlot.campBannerColor || '#E8AD55' }}
                            aria-hidden="true"
                          />
                          <span>{primarySlot.campLabel}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#AEC0C1] mt-0.5 rf-nums">
                      Day {primarySlot.day} · {formatSeasonName(primarySlot.season)} ·{' '}
                      {formatBiomeName(primarySlot.biome)} ·{' '}
                      {formatDirectorName(primarySlot.directorId)}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#AEC0C1] bg-[#11191C] border border-[#AEC0C1]/20 rounded-lg px-2.5 py-1 rf-nums">
                    Saved {formatSavedTime(primarySlot.savedAt)}
                  </span>
                </div>

                {/* Colony Vitals Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 p-2.5">
                    <div className="text-[11px] text-[#AEC0C1] font-semibold">Survivors</div>
                    <div className="text-sm font-bold text-[#F1EDE2] rf-nums flex items-center gap-1.5 mt-0.5">
                      <Users className={`w-4 h-4 shrink-0 ${primaryFallen ? 'text-[#F08076]' : 'text-[#71BD88]'}`} />
                      <span>{primarySlot.survivorsCount} Living</span>
                      {primarySlot.injuredCount > 0 && (
                        <span className="text-xs text-[#F08076] inline-flex items-center gap-1.5">
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <HeartPulse className="w-3.5 h-3.5 shrink-0" />
                            <span>{primarySlot.injuredCount}</span>
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 p-2.5">
                    <div className="text-[11px] text-[#AEC0C1] font-semibold">Scenario</div>
                    <div className="text-xs font-bold text-[#F1EDE2] truncate mt-1">
                      {formatScenarioName(primarySlot.scenario)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 p-2.5 col-span-2 sm:col-span-1">
                    <div className="text-[11px] text-[#AEC0C1] font-semibold">
                      {primaryFallen ? 'Status' : 'Next Objective'}
                    </div>
                    <div
                      className={`text-xs font-bold truncate mt-1 ${
                        primaryFallen ? 'text-[#F08076]' : 'text-[#E8AD55]'
                      }`}
                    >
                      {primarySlot.nextChallenge}
                    </div>
                  </div>
                </div>

                {/* Crew Portraits Preview */}
                {primarySlot.previewPawns.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                      Colonist Roster Preview
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {primarySlot.previewPawns.slice(0, 6).map((pp) => (
                        <div
                          key={pp.id}
                          className="flex items-center gap-2 rounded-xl bg-[#26363B] border border-[#AEC0C1]/22 px-2.5 py-1.5"
                        >
                          <CharacterPortraitSVG pawn={previewToPortraitPawn(pp)} size={36} />
                          <div>
                            <div className="text-xs font-bold text-[#F1EDE2] leading-tight">
                              {pp.name}
                            </div>
                            <div className="text-[11px] text-[#AEC0C1] leading-tight">
                              {pp.downed ? (
                                <span className="text-[#F08076] font-bold">Downed</span>
                              ) : (
                                pp.trait
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Last Recorded Event */}
                <div className="rounded-xl bg-[#162125] border border-[#65B5CE]/30 px-3 py-2 text-xs text-[#AEC0C1]">
                  <span className="text-[#65B5CE] font-bold">Last Event:</span>{' '}
                  <span className="text-[#F1EDE2]">{primarySlot.lastEvent}</span>
                </div>

                {primarySlot.firstLightLead && (
                  <div
                    data-testid="hero-active-lead"
                    className="rounded-xl bg-[#2B281E]/90 border border-[#E8AD55]/55 px-3 py-1.5 text-xs text-[#F1EDE2] flex items-center gap-1.5 min-w-0"
                  >
                    <Compass className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                    <span className="text-[#E8AD55] font-bold shrink-0">Active Lead:</span>
                    <span className="truncate">{primarySlot.firstLightLead}</span>
                  </div>
                )}

                {/* Primary Hero CTA + Pin / Export / Delete */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
                  {primaryFallen ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setView('new');
                        }}
                        className="flex-1 min-w-[152px] min-h-[48px] px-3 sm:px-5 py-3 rounded-xl rim-btn-brass rim-display text-xs sm:text-base font-bold uppercase tracking-[0.04em] sm:tracking-[0.08em] whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2"
                      >
                        <Rocket className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                        <span>Start New Colony</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.unlock();
                          onContinueSlot(primarySlot.colonyId);
                        }}
                        className="min-h-[48px] px-3.5 rounded-xl rim-btn-steel text-xs font-bold text-[#AEC0C1] hover:text-[#F1EDE2] whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <Compass className="w-4 h-4 shrink-0" />
                        <span>Inspect Ruins</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        sound.unlock();
                        onContinueSlot(primarySlot.colonyId);
                      }}
                      className="flex-1 min-w-[148px] min-h-[48px] px-2.5 sm:px-5 py-3 rounded-xl rim-btn-brass rim-display text-xs sm:text-base font-bold uppercase tracking-[0.04em] sm:tracking-[0.08em] whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2"
                    >
                      <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current shrink-0" />
                      <span>CONTINUE COLONY</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleTogglePin(primarySlot)}
                    className={`min-h-[48px] min-w-[44px] px-3 rounded-xl text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0 border transition ${
                      primarySlot.pinned
                        ? 'bg-[#2C281E] border-[#E8AD55] text-[#E8AD55]'
                        : 'rim-btn-steel text-[#AEC0C1] hover:text-[#E8AD55]'
                    }`}
                    title={primarySlot.pinned ? 'Unpin Colony' : 'Pin & Protect Colony'}
                    aria-label={
                      primarySlot.pinned
                        ? `Unpin ${primarySlot.colonyName}`
                        : `Pin and protect ${primarySlot.colonyName}`
                    }
                    aria-pressed={Boolean(primarySlot.pinned)}
                  >
                    <Pin className={`w-4 h-4 shrink-0 ${primarySlot.pinned ? 'fill-current' : ''}`} />
                    <span className="hidden sm:inline">
                      {primarySlot.pinned ? 'Protected' : 'Pin'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleExportSlot(primarySlot)}
                    className="min-h-[48px] min-w-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0"
                    title="Export Save JSON"
                    aria-label={`Export ${primarySlot.colonyName}`}
                  >
                    <Download className="w-4 h-4 text-[#65B5CE] shrink-0" />
                    <span className="hidden sm:inline">Export</span>
                  </button>

                  {confirmDeleteId === primarySlot.colonyId ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteSlot(primarySlot.colonyId)}
                        className="min-h-[48px] px-3 rounded-xl rim-btn-danger text-xs font-bold"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[48px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(primarySlot.colonyId)}
                      className="min-h-[48px] min-w-[44px] px-3 rounded-xl rim-btn-steel text-[#F08076] hover:border-[#E56358] flex items-center justify-center shrink-0"
                      aria-label={`Delete ${primarySlot.colonyName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </section>

              {/* Secondary Save Slots List */}
              {secondarySlots.length > 0 && (
                <section className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                      Other Saved Colonies ({secondarySlots.length})
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                      {slots.length} / {MAX_SAVE_SLOTS} local slots
                    </span>
                  </div>

                  <div className="space-y-2">
                    {secondarySlots.map((slot) => {
                      const slotFallen = isSlotFallen(slot);
                      return (
                      <div
                        key={slot.colonyId}
                        className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/20 p-3 flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#F1EDE2] truncate">
                              {slot.colonyName}
                            </span>
                            {slotFallen && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E56358]/20 border border-[#E56358]/50 text-[#F08076]">
                                Fallen
                              </span>
                            )}
                            {slot.campLabel && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#162024] border border-[#AEC0C1]/30 text-[#F1EDE2]">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                                  style={{ backgroundColor: slot.campBannerColor || '#E8AD55' }}
                                  aria-hidden="true"
                                />
                                <span className="truncate max-w-[130px]">{slot.campLabel}</span>
                              </span>
                            )}
                            {slot.pinned && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E8AD55]/20 border border-[#E8AD55]/60 text-[#E8AD55]">
                                <Pin className="w-3 h-3 fill-current" />
                                Protected
                              </span>
                            )}
                            {slot.hasBackup && (
                              <span className="text-[11px] font-bold text-[#71BD88] inline-flex items-center gap-0.5">
                                <ShieldCheck className="w-3.5 h-3.5" /> Safe
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#AEC0C1] rf-nums">
                            Day {slot.day} · {formatSeasonName(slot.season)} ·{' '}
                            {formatBiomeName(slot.biome)} · {slot.survivorsCount}{' '}
                            {slot.survivorsCount === 1 ? 'survivor' : 'survivors'} ·{' '}
                            {formatSavedTime(slot.savedAt)}
                          </div>
                          {slot.firstLightLead && (
                            <div className="mt-1 inline-flex items-center gap-1 max-w-full rounded-md bg-[#2B281E]/90 border border-[#E8AD55]/45 px-2 py-0.5 text-[11px] text-[#F1EDE2]">
                              <Compass className="w-3 h-3 text-[#E8AD55] shrink-0" />
                              <span className="text-[#E8AD55] font-bold shrink-0">Active Lead:</span>
                              <span className="truncate">{slot.firstLightLead}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              sound.unlock();
                              onContinueSlot(slot.colonyId);
                            }}
                            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1 ${
                              slotFallen ? 'rim-btn-steel text-[#AEC0C1] hover:text-[#F1EDE2]' : 'rim-btn-brass'
                            }`}
                          >
                            {slotFallen ? (
                              <>
                                <Compass className="w-3.5 h-3.5 shrink-0" />
                                Inspect Ruins
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5 fill-current" />
                                Load
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePin(slot)}
                            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition ${
                              slot.pinned
                                ? 'bg-[#2C281E] border-[#E8AD55] text-[#E8AD55]'
                                : 'rim-btn-steel text-[#AEC0C1] hover:text-[#E8AD55]'
                            }`}
                            title={slot.pinned ? 'Unpin Colony' : 'Pin & Protect Colony'}
                            aria-label={
                              slot.pinned
                                ? `Unpin ${slot.colonyName}`
                                : `Pin and protect ${slot.colonyName}`
                            }
                            aria-pressed={Boolean(slot.pinned)}
                          >
                            <Pin className={`w-4 h-4 ${slot.pinned ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportSlot(slot)}
                            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#65B5CE]"
                            aria-label={`Export ${slot.colonyName}`}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === slot.colonyId ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(slot.colonyId)}
                                className="min-h-[44px] px-2.5 rounded-xl rim-btn-danger text-xs font-bold"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-bold"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(slot.colonyId)}
                              className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#F08076]"
                              aria-label={`Delete ${slot.colonyName}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Right Column: Launch New Outpost + JSON Backup + Legacy Summary */}
            <aside className="space-y-3.5">
              <div className="rim-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Rocket className="w-5 h-5 text-[#E8AD55]" />
                  <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                    Found a New Settlement
                  </h3>
                </div>
                <p className="text-xs text-[#AEC0C1] leading-relaxed">
                  Customize your biome, AI Director, scenario cargo, and starting crew — or drop
                  straight into a fresh temperate frontier landing.
                </p>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setView('new')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-btn-brass text-xs font-extrabold uppercase tracking-[0.08em] flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    Configure New Colony
                  </button>
                  {onQuickStart && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.unlock();
                        onQuickStart();
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-2 text-[#F1EDE2]"
                    >
                      <Zap className="w-4 h-4 text-[#E8AD55]" />
                      Instant Drop-Pod Quick Start
                    </button>
                  )}
                </div>
              </div>

              {/* Save Transfer / JSON Backup Card */}
              <div className="rim-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#65B5CE]" />
                  <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Save Backup &amp; Transfer
                  </h3>
                </div>
                <p className="text-xs text-[#AEC0C1] leading-relaxed">
                  Colonies auto-save locally with automatic corruption backup. Import a JSON backup
                  file anytime to restore a run on this device.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4 text-[#65B5CE]" />
                  Import Colony JSON
                </button>
              </div>

              {/* Local Commander Career Snapshot */}
              <div className="rim-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <User className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <span className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                      {legacy.playerName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLegacy(loadPlayerLegacy());
                      setView('legacy');
                    }}
                    className="min-h-[44px] px-2.5 -mr-2 rounded-lg text-xs font-bold text-[#E8AD55] hover:underline inline-flex items-center shrink-0 whitespace-nowrap"
                  >
                    Full Legacy →
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#26363B] p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Colonies</div>
                    <div className="text-sm font-bold text-[#F1EDE2] rf-nums">
                      {Math.max(legacy.totalColonies, slots.length)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B] p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Best Run</div>
                    <div className="text-sm font-bold text-[#E8AD55] rf-nums">
                      Day {legacy.longestRunDays}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B] p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Raids Beat</div>
                    <div className="text-sm font-bold text-[#71BD88] rf-nums">
                      {legacy.totalRaidsDefeated}
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </main>
          );
        })()}

        {/* ================================================================ */}
        {/* VIEW 2: NEW COLONY SETUP                                         */}
        {/* ================================================================ */}
        {view === 'new' && (
          <main className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4 flex-1 items-start">
            {!slotsFull && (
              <section className="lg:col-span-2 rim-panel-warm rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[155px]">
                  <h2 className="rim-display text-lg font-bold text-[#E8AD55]">The First Roof</h2>
                  <p className="text-xs text-[#D2DFDC]">Lina, Bram &amp; Dax · 130 wood · Ask Me</p>
                  <p className="text-xs text-[#AEC0C1]">Approve a dorm and watch the crew build it.</p>
                </div>
                <button type="button" className="rim-btn-brass min-h-[46px] px-4 rounded-xl font-bold text-sm grow sm:grow-0"
                  onClick={() => onStartNewColony({colonyName:'First Roof', biome:'temperate',
                    difficulty:'chill', scenario:'crashlanded', crew:generateStartingCrew(), firstRoof:true})}>
                  Play The First Roof
                </button>
              </section>
            )}
            {slotsFull && (
              <div
                role="alert"
                className="lg:col-span-2 rounded-2xl bg-[#332514]/95 border border-[#F1A543]/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AlertTriangle className="w-5 h-5 text-[#F1A543] shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <div className="font-bold text-[#F1A543] rf-nums">
                      All {MAX_SAVE_SLOTS} Local Save Slots Full ({slots.length} / {MAX_SAVE_SLOTS})
                    </div>
                    {oldestUnpinnedSlot ? (
                      <p className="text-[#F1EDE2]/90 leading-relaxed">
                        Launching a new colony will automatically archive your oldest unpinned save{' '}
                        <strong className="text-[#E8AD55]">
                          &ldquo;{oldestUnpinnedSlot.colonyName}&rdquo; (Day {oldestUnpinnedSlot.day})
                        </strong>{' '}
                        into Colony Legacy so its record is permanently preserved. Pin it to keep
                        its slot, or delete another colony first.
                      </p>
                    ) : (
                      <p className="text-[#F1EDE2]/90 leading-relaxed">
                        All {MAX_SAVE_SLOTS} local save slots are currently pinned and protected. No
                        pinned colony will be evicted — unpin or delete a slot if you want to stay
                        within {MAX_SAVE_SLOTS} slots.
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setView('colonies')}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#2C281E] border border-[#F1A543]/70 text-[#F1A543] hover:bg-[#3D3322] text-xs font-bold shrink-0 transition"
                >
                  Manage Slots
                </button>
              </div>
            )}

            {/* LEFT: Colony Name, Biome, AI Director, Scenario */}
            <section className="rim-panel rounded-2xl p-4 space-y-4">
              {/* Colony Name + Import */}
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="flex-1 min-w-[210px] space-y-1">
                  <label
                    htmlFor="rf-colony-name"
                    className="rim-display text-xs uppercase tracking-[0.12em] text-[#E8AD55] font-bold block"
                  >
                    1. Colony Designation
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="rf-colony-name"
                      type="text"
                      maxLength={20}
                      value={colonyName}
                      onChange={(e) => setColonyName(e.target.value)}
                      placeholder="Colony Name"
                      className="flex-1 min-h-[44px] rounded-xl bg-[#11191C] border border-[#AEC0C1]/30 px-3 text-sm font-bold text-[#F1EDE2] focus:border-[#E8AD55] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleRandomizeName}
                      className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#E8AD55]"
                      title="Randomize Colony Name"
                      aria-label="Randomize Colony Name"
                    >
                      <Dices className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Upload className="w-4 h-4 text-[#65B5CE]" />
                  <span>Import JSON</span>
                </button>
              </div>

              {/* Landing Biome */}
              <div className="space-y-1.5">
                <div className="rim-display text-xs uppercase tracking-[0.12em] text-[#E8AD55] font-bold">
                  2. Landing Biome
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {BIOME_CARDS.map((b) => {
                    const Icon = b.icon;
                    const active = selectedBiome === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setSelectedBiome(b.id);
                        }}
                        className={`min-h-[44px] text-left rounded-xl p-2.5 border transition ${
                          active
                            ? 'bg-[#26363B] border-[#E8AD55] shadow-md'
                            : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#F1EDE2] flex items-center gap-1.5">
                            <Icon className="w-4 h-4 shrink-0" />
                            {b.label}
                          </span>
                          <span className="text-[11px] font-bold rf-nums" style={{ color: b.accent }}>
                            {b.temp}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">{b.summary}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Original AI Directors */}
              <div className="space-y-1.5">
                <div className="rim-display text-xs uppercase tracking-[0.12em] text-[#E8AD55] font-bold">
                  3. Frontier AI Director
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {DIRECTORS.map((dir) => {
                    const active = selectedDifficulty === dir.difficulty;
                    return (
                      <button
                        key={dir.id}
                        type="button"
                        onClick={() => {
                          sound.unlock();
                          sound.play('click');
                          setSelectedDifficulty(dir.difficulty);
                        }}
                        className={`min-h-[44px] text-left rounded-xl p-2.5 border transition ${
                          active
                            ? 'bg-[#2B281E] border-[#E8AD55] shadow-md'
                            : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#F1EDE2]">{dir.name}</span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: dir.color }}
                          />
                        </div>
                        <div
                          className="text-[11px] font-bold mt-0.5"
                          style={{ color: dir.color }}
                        >
                          {dir.tagline}
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">{dir.summary}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Original Scenarios */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rim-display text-xs uppercase tracking-[0.12em] text-[#E8AD55] font-bold">
                    4. Starting Scenario
                  </span>
                  <span className="text-[11px] text-[#AEC0C1] truncate">{scenarioDef.summary}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SCENARIOS.map((sc) => {
                    const active = selectedScenario === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSelectScenario(sc.id)}
                        className={`min-h-[44px] text-left rounded-xl p-2.5 border transition ${
                          active
                            ? 'bg-[#2B281E] border-[#E8AD55] shadow-md'
                            : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#F1EDE2]">{sc.name}</span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                              active
                                ? 'bg-[#E8AD55] text-[#11191C]'
                                : 'bg-[#26363B] text-[#AEC0C1]'
                            }`}
                          >
                            {sc.tag}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">{sc.summary}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opening Style (A/B) — Drop-Pod Survivors only */}
              {selectedScenario === 'crashlanded' && (
                <div className="space-y-1.5" data-testid="opening-style-ab-toggle">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rim-display text-xs uppercase tracking-[0.12em] text-[#E8AD55] font-bold">
                      5. How will you land?
                    </span>
                    <span className="text-[11px] text-[#AEC0C1]">
                      Drop-Pod Survivors only
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="opening-style-first-light"
                      aria-pressed={firstLightPrototype}
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        setFirstLightPrototype(true);
                      }}
                      className={`min-h-[44px] text-left rounded-xl p-2.5 border transition ${
                        firstLightPrototype
                          ? 'bg-[#2B281E] border-[#E8AD55] shadow-md'
                          : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#F1EDE2]">
                          First Light
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                            firstLightPrototype
                              ? 'bg-[#E8AD55] text-[#11191C]'
                              : 'bg-[#26363B] text-[#AEC0C1]'
                          }`}
                        >
                          Story
                        </span>
                      </div>
                      <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">
                        Rex stole a wrench. Across the river, someone is answering your light.
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="opening-style-classic"
                      aria-pressed={!firstLightPrototype}
                      onClick={() => {
                        sound.unlock();
                        sound.play('click');
                        setFirstLightPrototype(false);
                      }}
                      className={`min-h-[44px] text-left rounded-xl p-2.5 border transition ${
                        !firstLightPrototype
                          ? 'bg-[#2B281E] border-[#E8AD55] shadow-md'
                          : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#F1EDE2]">
                          Classic Opening
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                            !firstLightPrototype
                              ? 'bg-[#E8AD55] text-[#11191C]'
                              : 'bg-[#26363B] text-[#AEC0C1]'
                          }`}
                        >
                          Sandbox
                        </span>
                      </div>
                      <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">
                        Land with your crew and build freely, without the lantern story.
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Early Story Prototypes (Opt-In alongside Classic or First Light) */}
              <div className="space-y-1.5" data-testid="early-story-prototypes-section">
                <button
                  type="button"
                  data-testid="early-story-prototypes-toggle"
                  aria-pressed={earlyStoryPrototypes}
                  onClick={() => {
                    sound.unlock();
                    sound.play('click');
                    setEarlyStoryPrototypes((prev) => !prev);
                  }}
                  className={`w-full min-h-[44px] text-left rounded-xl p-2.5 border transition flex items-start justify-between gap-2.5 ${
                    earlyStoryPrototypes
                      ? 'bg-[#2B281E] border-[#E8AD55] shadow-md'
                      : 'bg-[#162024] border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className={`w-3.5 h-3.5 shrink-0 ${
                          earlyStoryPrototypes ? 'text-[#E8AD55]' : 'text-[#AEC0C1]'
                        }`}
                      />
                      <span className="text-xs font-bold text-[#F1EDE2]">
                        Early Story Prototypes
                      </span>
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">
                      Enable Jacket on Empty Bed &amp; Off-Beat River Reply alongside Classic or First Light
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-md shrink-0 mt-0.5 ${
                      earlyStoryPrototypes
                        ? 'bg-[#E8AD55] text-[#11191C]'
                        : 'bg-[#26363B] text-[#AEC0C1]'
                    }`}
                  >
                    {earlyStoryPrototypes && <Check className="w-3 h-3 shrink-0" />}
                    <span>{earlyStoryPrototypes ? 'ON' : 'OFF'}</span>
                  </span>
                </button>
              </div>

              {/* Starting Cargo Manifest Strip */}
              <div className="rounded-xl bg-[#11191C]/85 border border-[#AEC0C1]/20 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                  Cargo Manifest
                </span>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold rf-nums">
                  {(['wood', 'steel', 'meal', 'medicine', 'silver'] as const).map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1C282D] border border-[#AEC0C1]/18 text-[#F1EDE2]"
                    >
                      <ResourceIcon type={r} className="w-3.5 h-3.5" />
                      <span>{scenarioDef.startResources[r]}</span>
                    </span>
                  ))}
                  {scenarioDef.hasPet && (
                    <span className="px-2 py-0.5 rounded-md bg-[#172B22] border border-[#71BD88]/40 text-[#71BD88] text-[11px]">
                      + Colony Dog Rex
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* RIGHT: Live Crew Preview + Hero/Reroll + Launch CTA */}
            <section className="rim-panel-warm rounded-2xl p-4 flex flex-col justify-between gap-3.5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Landing Crew ({crew.length})
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleUseHeroCrew}
                      className={`min-h-[44px] px-3 rounded-lg text-xs font-bold border transition ${
                        crewMode === 'hero'
                          ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#E8AD55]'
                          : 'rim-btn-steel text-[#AEC0C1]'
                      }`}
                    >
                      Hero Crew
                    </button>
                    <button
                      type="button"
                      onClick={handleRerollCrew}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold flex items-center gap-1.5 text-[#F1EDE2]"
                    >
                      <Dices className="w-3.5 h-3.5 text-[#E8AD55]" />
                      Reroll Crew
                    </button>
                  </div>
                </div>

                {/* Live Crew Cards with CharacterPortraitSVG size={44} */}
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
                  {crew.map((pawn) => {
                    const topSkills = (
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
                      .slice(0, 2);

                    return (
                      <div
                        key={pawn.id}
                        className="rounded-xl bg-[#162024] border border-[#AEC0C1]/20 p-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CharacterPortraitSVG pawn={pawn} size={44} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold text-[#F1EDE2]">{pawn.name}</span>
                              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#2B281E] border border-[#E8AD55]/35 text-[#E8AD55]">
                                {pawn.trait}
                              </span>
                              {pawn.hasArmor && (
                                <Shield className="w-3.5 h-3.5 text-[#E8AD55]" />
                              )}
                            </div>
                            <div className="text-[11px] text-[#AEC0C1] truncate">
                              {pawn.backstory ?? 'Settler'} · Age {pawn.age ?? 28} ·{' '}
                              <span className="text-[#F1EDE2]">{WEAPONS[pawn.weapon].name}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {topSkills.map(([label, lv]) => (
                            <span
                              key={label}
                              className="text-[11px] font-bold rf-nums px-2 py-0.5 rounded-md bg-[#26363B] border border-[#AEC0C1]/20 text-[#F1EDE2]"
                            >
                              {label} {lv}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Launch Summary + Action Buttons */}
              <div className="space-y-2.5 pt-3 border-t border-[#AEC0C1]/20">
                <div className="text-xs text-[#AEC0C1] flex items-center justify-between gap-2">
                  <span>
                    Director:{' '}
                    <strong style={{ color: directorDef.color }}>{directorDef.name}</strong>
                  </span>
                  <span>
                    Biome: <strong className="text-[#F1EDE2]">{formatBiomeName(selectedBiome)}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sound.unlock();
                    onStartNewColony({
                      colonyName: colonyName.trim() || 'New Horizon',
                      biome: selectedBiome,
                      difficulty: selectedDifficulty,
                      scenario: selectedScenario,
                      crew,
                      firstLightPrototype: selectedScenario === 'crashlanded' ? firstLightPrototype : false,
                      earlyStoryPrototypes,
                    });
                  }}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl rim-btn-brass rim-display text-base font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-2"
                >
                  <Rocket className="w-5 h-5" />
                  {selectedScenario === 'lost_tribe'
                    ? 'Begin Wayfarer Journey'
                    : 'Launch Drop Pods'}
                </button>

                {onQuickStart && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.unlock();
                      onQuickStart();
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-1.5 text-[#AEC0C1] hover:text-[#F1EDE2]"
                  >
                    <Flame className="w-4 h-4 text-[#E8AD55]" />
                    Quick Start Default Landing
                  </button>
                )}
              </div>
            </section>
          </main>
        )}

        {/* ================================================================ */}
        {/* VIEW 3: PLAYER PROFILE & COLONY LEGACY (100% LOCAL, ZERO LOGIN)  */}
        {/* ================================================================ */}
        {view === 'legacy' && (
          <main className="space-y-4 flex-1">
            {/* Commander Identity + Career Metrics */}
            <section className="rim-panel-warm rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#26363B] border border-[#E8AD55]/60 flex items-center justify-center text-[#E8AD55]">
                    <Compass className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                      Local Commander Profile · Offline Ready
                    </div>
                    {editingName ? (
                      <div className="flex items-center gap-2 mt-1">
                        <input
                          type="text"
                          maxLength={24}
                          value={commanderNameDraft}
                          onChange={(e) => setCommanderNameDraft(e.target.value)}
                          className="min-h-[44px] rounded-lg bg-[#11191C] border border-[#E8AD55] px-2.5 text-sm font-bold text-[#F1EDE2] outline-none"
                          aria-label="Commander Name"
                        />
                        <button
                          type="button"
                          onClick={handleSaveCommanderName}
                          className="min-h-[44px] px-3.5 rounded-lg rim-btn-brass text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h2 className="rim-display text-2xl font-bold text-[#F1EDE2]">
                          {legacy.playerName}
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setCommanderNameDraft(legacy.playerName);
                            setEditingName(true);
                          }}
                          className="min-h-[44px] px-2.5 rounded-lg text-xs font-bold text-[#65B5CE] hover:underline inline-flex items-center"
                        >
                          Rename
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-[#26363B] border border-[#71BD88]/40 text-[#71BD88]">
                    {legacy.endingsAchieved.length > 0
                      ? `Endings: ${legacy.endingsAchieved.join(', ')}`
                      : 'No Orbital Escapes Yet'}
                  </span>
                </div>
              </div>

              {/* Career Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  { label: 'Colonies Founded', value: legacy.totalColonies, color: '#F1EDE2' },
                  { label: 'Longest Run', value: `Day ${legacy.longestRunDays}`, color: '#E8AD55' },
                  { label: 'Total Days', value: legacy.totalDaysSurvived, color: '#65B5CE' },
                  { label: 'Peak Pop', value: legacy.peakPopulation, color: '#71BD88' },
                  { label: 'Raids Repelled', value: legacy.totalRaidsDefeated, color: '#F08076' },
                  { label: 'Allies Rescued', value: legacy.totalRescued, color: '#A799D6' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-[#162024] border border-[#AEC0C1]/20 p-3 text-center"
                  >
                    <div className="text-[11px] font-semibold text-[#AEC0C1]">{stat.label}</div>
                    <div
                      className="rim-display text-xl font-bold rf-nums mt-0.5"
                      style={{ color: stat.color }}
                    >
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Archived Colony Legacy Cards */}
            <section className="rim-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#E8AD55]" />
                  <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                    Archived Colony Chronicles ({legacy.archives.length})
                  </h3>
                </div>
                <span className="text-xs text-[#AEC0C1]">
                  {legacy.biomesPlayed.length}/3 Biomes · {legacy.techsDiscovered.length}/6 Techs
                </span>
              </div>

              {legacy.archives.length === 0 ? (
                <div className="rounded-xl bg-[#162024] border border-[#AEC0C1]/20 p-5 text-center space-y-2">
                  <Mountain className="w-7 h-7 text-[#AEC0C1] mx-auto" />
                  <div className="text-sm font-bold text-[#F1EDE2]">
                    Your Drift-7 Legacy Awaits
                  </div>
                  <p className="text-xs text-[#AEC0C1] max-w-md mx-auto">
                    Every colony you launch, escape from, or retire is memorialized here with its
                    days survived, peak population, and raids repelled.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {legacy.archives.map((arch) => {
                    const endingBadge =
                      arch.ending === 'escaped'
                        ? { text: 'Escaped Orbit', cls: 'bg-[#71BD88]/20 text-[#71BD88] border-[#71BD88]/50' }
                        : arch.ending === 'fallen'
                          ? { text: 'Fallen', cls: 'bg-[#E56358]/20 text-[#F08076] border-[#E56358]/50' }
                          : arch.ending === 'abandoned'
                            ? { text: 'Archived', cls: 'bg-[#F1A543]/20 text-[#F1A543] border-[#F1A543]/50' }
                            : { text: 'Active', cls: 'bg-[#65B5CE]/20 text-[#65B5CE] border-[#65B5CE]/50' };

                    return (
                      <div
                        key={arch.colonyId}
                        className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/20 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                              {arch.colonyName}
                            </h4>
                            <div className="text-[11px] text-[#AEC0C1]">
                              {formatBiomeName(arch.biome)} · {formatScenarioName(arch.scenario)} ·{' '}
                              {formatDirectorName(arch.directorId)}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${endingBadge.cls}`}
                          >
                            {endingBadge.text}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs text-[#F1EDE2] rf-nums">
                          <span>Day {arch.daysSurvived}</span>
                          <span className="text-[#AEC0C1]">·</span>
                          <span>Peak {arch.peakPopulation} Pop</span>
                          <span className="text-[#AEC0C1]">·</span>
                          <span>
                            {arch.raidsDefeated} {arch.raidsDefeated === 1 ? 'Raid' : 'Raids'}
                          </span>
                          <span className="text-[#AEC0C1]">·</span>
                          <span>{arch.techsUnlocked.length}/6 Techs</span>
                        </div>

                        {arch.memorials && arch.memorials.length > 0 && (
                          <div className="text-[11px] text-[#AEC0C1]">
                            <span className="text-[#F08076] font-bold">
                              Memorials ({arch.memorials.length}):
                            </span>{' '}
                            {arch.memorials
                              .slice(0, 4)
                              .map((m) => m.name)
                              .join(', ')}
                            {arch.memorials.length > 4 ? ` +${arch.memorials.length - 4}` : ''}
                          </div>
                        )}

                        {arch.epitaph && (
                          <p className="text-xs italic text-[#AEC0C1] border-t border-[#AEC0C1]/15 pt-1.5">
                            &ldquo;{arch.epitaph}&rdquo;
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </main>
        )}

        {/* FOOTER STRIP */}
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#AEC0C1] pt-1 border-t border-[#AEC0C1]/15">
          <span>Dynamic Seasons · Living Sector Expeditions · Multi-Slot Backup Saves</span>
          <span className="rf-nums font-bold text-[#E8AD55]">RimFront · Drift-7 Frontier</span>
        </footer>
      </div>
    </div>
  );
};
