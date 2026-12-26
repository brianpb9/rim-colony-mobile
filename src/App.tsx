import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Axe,
  BookOpen,
  Check,
  CloudRain,
  Coins,
  Crosshair,
  Eye,
  Flame,
  FlaskConical,
  Hammer,
  HelpCircle,
  Home,
  Layers,
  LocateFixed,
  Maximize2,
  Moon,
  MousePointer2,
  Music,
  Pause,
  Pickaxe,
  Play,
  FastForward,
  Rocket,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Snowflake,
  Sprout,
  Sun,
  Swords,
  Target,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
  ZoomIn,
  ZoomOut,
  Package,
  HeartPulse,
  UtensilsCrossed,
  Trees,
  Gem,
  Mountain,
} from 'lucide-react';
import { BUILD_MENU_ORDER, STRUCTURES, TILE_SIZE } from './game/constants';
import {
  applyToolAtTile,
  commandDraftedAutoCover,
  completeActiveQuest,
  craftFlakArmor,
  equipColonistWeapon,
  executeTrade,
  getAmbientTemperature,
  getColonyPower,
  getColonyWealth,
  getCurrentMilestone,
  hasBuiltStructure,
  installBionicUpgrade,
  openVisitorProfile,
  ransomPrisoner,
  recruitDownedRaider,
  resolveArrivalEvent,
  selectResearchTech,
  setAllDrafted,
  startShipLaunch,
  stepSimulation,
  toggleDraft,
  triggerColonyRally,
  triggerStorytellerEvent,
  useFieldMedkit,
} from './game/engine';
import { createInitialGameState, generateStartingCrew } from './game/mapGen';
import { Camera } from './game/renderer';
import { sound } from './game/sound';
import { clearSaveGame, loadGameState, saveGameState } from './game/storage';
import {
  ActiveTool,
  BiomeType,
  DifficultyType,
  GameState,
  Pawn,
  RoleType,
  ScenarioType,
  StructureType,
  TechId,
  WeaponType,
} from './game/types';
import { GameCanvas } from './components/GameCanvas';
import { ColonistInspector } from './components/ColonistInspector';
import { ResearchTradeModal } from './components/ResearchTradeModal';
import { TitleDashboard } from './components/TitleDashboard';
import { BuildIcon } from './components/BuildIcon';
import { EventDecisionModal } from './components/EventDecisionModal';
import { EarlyGameGuide } from './components/EarlyGameGuide';

interface HudPrefs {
  density: 'auto' | 'compact' | 'minimal';
  showResources: boolean;
  showMinimap: boolean;
  showAlerts: boolean;
  showTools: boolean;
}

const DEFAULT_HUD_PREFS: HudPrefs = {
  density: 'auto',
  showResources: true,
  showMinimap: true,
  showAlerts: true,
  showTools: true,
};

function loadHudPrefs(): HudPrefs {
  try {
    const raw = localStorage.getItem('rimfront_hud_v1');
    if (raw) return { ...DEFAULT_HUD_PREFS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_HUD_PREFS;
}

function formatClock(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const COLONY_NAME_PRESETS = [
  'New Horizon',
  'Iron Mesa',
  'Frosthold',
  'Dustwatch',
  'Emberfall',
  'Starhaven',
  'Redrock',
  'Dawnspire',
];

export function App() {
  const [hasSavedGame, setHasSavedGame] = useState(() => loadGameState() !== null);
  const [started, setStarted] = useState(false);
  const [colonyNameInput, setColonyNameInput] = useState('New Horizon');
  const [selectedBiome, setSelectedBiome] = useState<BiomeType>('temperate');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyType>('classic');
  const [selectedScenario, setSelectedScenario] = useState<ScenarioType>('crashlanded');
  const [startingCrew, setStartingCrew] = useState<Pawn[]>(() => generateStartingCrew('crashlanded'));

  const stateRef = useRef<GameState>(createInitialGameState('New Horizon', 'temperate', 'classic', 'crashlanded'));
  const cameraRef = useRef<Camera>({
    x: (stateRef.current.width * TILE_SIZE) / 2,
    y: (stateRef.current.height * TILE_SIZE) / 2,
    zoom: 1.05,
  });

  const [, setUiTick] = useState(0);
  const [selectedPawnIds, setSelectedPawnIds] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<ActiveTool>({ category: 'select' });
  const [openDrawer, setOpenDrawer] = useState<'none' | 'orders' | 'build' | 'zones'>('none');
  const [buildCat, setBuildCat] = useState<'all' | 'base' | 'defense' | 'tech'>('all');
  const [quickTile, setQuickTile] = useState<{ x: number; y: number } | null>(null);
  const [modalTab, setModalTab] = useState<'none' | 'research' | 'trade' | 'colony'>('none');
  const [showHelp, setShowHelp] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 915,
    h: typeof window !== 'undefined' ? window.innerHeight : 412,
  }));
  const [hudPrefs, setHudPrefs] = useState<HudPrefs>(loadHudPrefs);
  const [showHudMenu, setShowHudMenu] = useState(false);
  const [resExpanded, setResExpanded] = useState(false);

  const updateHudPrefs = useCallback((patch: Partial<HudPrefs>) => {
    setHudPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('rimfront_hud_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sound.setMuted(next);
      if (!next) {
        sound.unlock();
        sound.play('click');
      }
      return next;
    });
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicMuted((prev) => {
      const next = !prev;
      sound.setMusicMuted(next);
      if (!next) {
        sound.unlock();
        sound.play('click');
      }
      return next;
    });
  }, []);

  const forceUiRefresh = useCallback(() => setUiTick((t) => (t + 1) % 100000), []);

  useEffect(() => {
    const check = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const isPortrait = viewport.h > viewport.w * 1.05 || viewport.w < 580;
  const isCompactHud =
    hudPrefs.density === 'compact' ||
    hudPrefs.density === 'minimal' ||
    isPortrait ||
    viewport.w < 860;
  const isMinimalHud = hudPrefs.density === 'minimal';
  const effectiveShowMinimap = hudPrefs.showMinimap && !isMinimalHud && viewport.h >= 300;
  const effectiveShowAlerts = hudPrefs.showAlerts && !isMinimalHud;
  const effectiveShowTools = hudPrefs.showTools && !isMinimalHud;

  // Desktop keyboard shortcuts (Space pause, 1/2/3 speed, WASD/Arrows pan)
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        stateRef.current.speed = stateRef.current.speed === 0 ? 1 : 0;
        forceUiRefresh();
      } else if (e.key === '1') {
        stateRef.current.speed = 1;
        forceUiRefresh();
      } else if (e.key === '2') {
        stateRef.current.speed = 2;
        forceUiRefresh();
      } else if (e.key === '3') {
        stateRef.current.speed = 3;
        forceUiRefresh();
      } else if (e.key === 'w' || e.key === 'ArrowUp') {
        cameraRef.current.y = Math.max(0, cameraRef.current.y - 48);
      } else if (e.key === 's' || e.key === 'ArrowDown') {
        cameraRef.current.y = Math.min(stateRef.current.height * TILE_SIZE, cameraRef.current.y + 48);
      } else if (e.key === 'a' || e.key === 'ArrowLeft') {
        cameraRef.current.x = Math.max(0, cameraRef.current.x - 48);
      } else if (e.key === 'd' || e.key === 'ArrowRight') {
        cameraRef.current.x = Math.min(stateRef.current.width * TILE_SIZE, cameraRef.current.x + 48);
      } else if (e.key === 'r' || e.key === 'R') {
        const cols = stateRef.current.pawns.filter((p) => p.faction === 'colony' && !p.dead);
        const nextDraft = !cols.some((c) => c.drafted);
        setAllDrafted(stateRef.current, nextDraft);
        if (nextDraft) {
          setSelectedPawnIds(cols.map((c) => c.id));
          setActiveTool({ category: 'select' });
          setOpenDrawer('none');
        }
        forceUiRefresh();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, forceUiRefresh]);

  useEffect(() => {
    if (!started) return;
    let lastTime = performance.now();
    let uiAccum = 0;
    let autoSaveAccum = 0;
    let rafId = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      stepSimulation(stateRef.current, dt);

      uiAccum += dt;
      if (uiAccum >= 0.14) {
        uiAccum = 0;
        forceUiRefresh();
      }

      autoSaveAccum += dt;
      if (autoSaveAccum >= 25) {
        autoSaveAccum = 0;
        saveGameState(stateRef.current);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [started, forceUiRefresh]);

  const startNewColony = () => {
    sound.unlock();
    clearSaveGame();
    const cleanName = colonyNameInput.trim() || 'New Horizon';
    stateRef.current = createInitialGameState(
      cleanName,
      selectedBiome,
      selectedDifficulty,
      selectedScenario,
      startingCrew
    );
    cameraRef.current = {
      x: (stateRef.current.width * TILE_SIZE) / 2,
      y: (stateRef.current.height * TILE_SIZE) / 2,
      zoom: 1.05,
    };
    setSelectedPawnIds([]);
    setActiveTool({ category: 'select' });
    setOpenDrawer('none');
    setModalTab('none');
    setStarted(true);
    sound.setMusicMode('peace');
    sound.play(selectedScenario === 'lost_tribe' ? 'good' : 'droppod');
    forceUiRefresh();
  };

  const continueSavedColony = () => {
    sound.unlock();
    const saved = loadGameState();
    if (saved) {
      stateRef.current = saved;
      cameraRef.current = {
        x: (saved.width * TILE_SIZE) / 2,
        y: (saved.height * TILE_SIZE) / 2,
        zoom: 1.05,
      };
    }
    setStarted(true);
    sound.setMusicMode('peace');
    sound.play('good');
    forceUiRefresh();
  };

  const handleSave = () => {
    const ok = saveGameState(stateRef.current);
    setSaveToast(ok ? 'Colony Saved!' : 'Save Failed');
    sound.play('click');
    setTimeout(() => setSaveToast(null), 1800);
  };

  const focusCamera = (tx: number, ty: number) => {
    cameraRef.current.targetX = tx * TILE_SIZE;
    cameraRef.current.targetY = ty * TILE_SIZE;
  };

  const state = stateRef.current;
  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const hostilesCount = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
  ).length;
  const isRaining = started && state.weather.type === 'rain';

  useEffect(() => {
    sound.setMusicMode(!started ? 'title' : hostilesCount > 0 ? 'combat' : 'peace');
  }, [started, hostilesCount]);

  useEffect(() => {
    sound.setRaining(isRaining);
  }, [isRaining]);
  const anyDrafted = colonists.some((c) => c.drafted);
  const selectedPawn =
    selectedPawnIds.length > 0
      ? state.pawns.find((p) => p.id === selectedPawnIds[0] && !p.dead) ?? null
      : null;

  const isNight = state.hour >= 20 || state.hour < 6;
  const milestone = getCurrentMilestone(state);
  const power = getColonyPower(state);
  const wealth = getColonyWealth(state);
  const ambientTemp = getAmbientTemperature(state);
  const hasReactor = hasBuiltStructure(state, 'ship_reactor');
  const hasResearchDesk = hasBuiltStructure(state, 'research_bench');
  const inspectedTile =
    quickTile && state.tiles[quickTile.y]?.[quickTile.x]
      ? state.tiles[quickTile.y][quickTile.x]
      : null;

  return (
    <div className="relative w-full h-full bg-[#0f1419] overflow-hidden select-none">
      {/* Main 60fps Canvas */}
      <GameCanvas
        stateRef={stateRef}
        cameraRef={cameraRef}
        selectedPawnIds={selectedPawnIds}
        setSelectedPawnIds={(ids) => {
          setSelectedPawnIds(ids);
          setQuickTile(null);
          setShowHudMenu(false);
        }}
        activeTool={activeTool}
        showOverlay={showOverlay}
        showMinimap={effectiveShowMinimap}
        onStateMutated={forceUiRefresh}
        onTileTap={(tx, ty) => {
          setShowHudMenu(false);
          const t = stateRef.current.tiles[ty]?.[tx];
          if (
            t &&
            (t.structure ||
              t.natural === 'tree' ||
              t.natural === 'rock' ||
              t.natural === 'steel_ore' ||
              t.natural === 'berry_bush')
          ) {
            setQuickTile({ x: tx, y: ty });
          } else {
            setQuickTile(null);
          }
        }}
      />

      {/* DYNAMIC TOP HUD BAR (Adapts cleanly to Portrait 390px, Compact Horizontal 667–859px & Wide 860px+) */}
      {started && (
        <div className="pointer-events-none absolute top-0 left-0 right-0 px-1.5 py-1 flex flex-col gap-1 z-20 safe-pad">
          <div className="flex items-start justify-between gap-1 w-full">
            {/* Left: Dynamic Resource Strip (Full on wide, 4-core + expand toggle on compact/portrait) */}
            {hudPrefs.showResources && !isMinimalHud ? (
              <div className="flex flex-col items-start gap-1 shrink-0">
                <div
                  className={`pointer-events-auto flex items-center rim-panel rounded-lg py-1 text-[10px] rim-mono font-bold flex-wrap ${
                    isPortrait ? 'gap-1 px-1.5' : 'gap-1.5 px-2'
                  }`}
                >
                  <span className="flex items-center gap-0.5 text-[#e6b365]" title="Wood">
                    <Trees className="w-3 h-3" />
                    {state.resources.wood}
                  </span>
                  <span className="flex items-center gap-0.5 text-[#93c5fd]" title="Steel">
                    <Gem className="w-3 h-3" />
                    {state.resources.steel}
                  </span>
                  {(!isCompactHud || resExpanded) && (
                    <span className="flex items-center gap-0.5 text-[#cbd5e1]" title="Stone">
                      <Mountain className="w-3 h-3" />
                      {state.resources.stone}
                    </span>
                  )}
                  {(!isCompactHud || resExpanded) && (
                    <span className="flex items-center gap-0.5 text-[#6ee7b7]" title="Raw Food">
                      <Sprout className="w-3 h-3" />
                      {state.resources.raw_food}
                    </span>
                  )}
                  <span className="flex items-center gap-0.5 text-[#fdba74]" title="Meals">
                    <UtensilsCrossed className="w-3 h-3" />
                    {state.resources.meal}
                  </span>
                  {(!isCompactHud || resExpanded) && (
                    <span className="flex items-center gap-0.5 text-[#fda4af]" title="Medicine">
                      <HeartPulse className="w-3 h-3" />
                      {state.resources.medicine}
                    </span>
                  )}
                  <span className="flex items-center gap-0.5 text-[#fde68a]" title="Silver">
                    <Coins className="w-3 h-3" />
                    {state.resources.silver}
                  </span>
                  {isCompactHud && (
                    <button
                      type="button"
                      onClick={() => {
                        setResExpanded((v) => !v);
                        sound.play('click');
                      }}
                      className="px-1 py-0.2 rounded bg-white/10 text-[#e6ba6e] text-[9px] font-sans font-bold hover:bg-white/20"
                      title={resExpanded ? 'Collapse resources' : 'Show Stone, Raw Food & Medicine'}
                    >
                      {resExpanded ? '−' : '+3'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="pointer-events-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    updateHudPrefs({ density: 'auto', showResources: true });
                    sound.play('click');
                  }}
                  className="rim-panel rounded-lg px-2 py-1 text-[10px] rim-mono font-bold text-[#e6b365] flex items-center gap-1"
                  title="Show Full Resources"
                >
                  <Trees className="w-3 h-3" />
                  {state.resources.wood}
                  <span className="text-[#9aa6b8]">·</span>
                  <UtensilsCrossed className="w-3 h-3 text-[#fdba74]" />
                  {state.resources.meal}
                </button>
              </div>
            )}

            {/* Center Portraits (on Landscape inline between Left & Right — guaranteed non-overlapping!) */}
            {!isPortrait && (
              <div className="pointer-events-none flex-1 min-w-0 flex justify-center overflow-hidden">
                <div className="pointer-events-auto max-w-full flex items-center gap-1 overflow-x-auto px-0.5 py-0.5 no-scrollbar">
                  {colonists.map((c) => {
                    const isSel = selectedPawnIds.includes(c.id);
                    const moodBorder =
                      c.mood >= 60
                        ? 'border-[#54a873]/75'
                        : c.mood >= 32
                          ? 'border-[#d99b43]/80'
                          : 'border-[#dc4c4c]/90';
                    return (
                      <button
                        key={c.id}
                        onClick={() => {
                          setSelectedPawnIds([c.id]);
                          focusCamera(c.x, c.y);
                          setActiveTool({ category: 'select' });
                          setOpenDrawer('none');
                          setShowHudMenu(false);
                          sound.play('click');
                        }}
                        className={`relative flex flex-col items-center px-1.5 py-0.5 rounded-lg bg-[#161b22]/94 backdrop-blur border-2 transition shrink-0 shadow-md ${
                          isSel ? 'border-[#e8ba63] ring-1 ring-[#e8ba63]/50' : moodBorder
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="relative w-3.5 h-3.5 rounded-sm bg-[#0f1318] border border-white/15 shrink-0 overflow-hidden inline-flex items-center justify-center">
                            <span
                              className="absolute bottom-0 w-2.5 h-1.5 rounded-t-full"
                              style={{ backgroundColor: c.shirtColor }}
                            />
                            <span
                              className="absolute top-0.5 w-2 h-2 rounded-full"
                              style={{ backgroundColor: c.skinColor }}
                            />
                            <span
                              className="absolute top-0 w-2 h-1 rounded-t-full"
                              style={{ backgroundColor: c.hairColor }}
                            />
                          </span>
                          <span className="text-[9.5px] font-bold text-[#f3efe6] leading-tight">
                            {c.name}
                          </span>
                          {c.drafted && (
                            <span className="bg-[#e2a84b] text-[#12151a] text-[8px] font-black px-0.5 rounded leading-tight">
                              ⚔
                            </span>
                          )}
                          {c.downed && (
                            <span className="bg-rose-600 text-white text-[8px] font-black px-0.5 rounded leading-tight">
                              !
                            </span>
                          )}
                          {!c.downed && c.food < 25 && (
                            <span className="text-[8px] leading-none" title="Hungry!">
                              🍗
                            </span>
                          )}
                          {!c.downed && c.mood < 28 && (
                            <span className="text-[8px] leading-none" title="Mental Break Risk!">
                              ⚠
                            </span>
                          )}
                        </div>
                        <div className="w-9 h-1 bg-[#0b0e12] rounded-full mt-0.5 overflow-hidden">
                          <div
                            className="h-full"
                            style={{
                              width: `${(c.hp / c.maxHp) * 100}%`,
                              backgroundColor: c.hp / c.maxHp > 0.45 ? '#4ade80' : '#ef4444',
                            }}
                          />
                        </div>
                        <div className="w-9 h-[2.5px] bg-[#0b0e12] rounded-full mt-[1.5px] overflow-hidden">
                          <div
                            className="h-full"
                            style={{
                              width: `${Math.max(4, Math.min(100, c.mood))}%`,
                              backgroundColor:
                                c.mood >= 60 ? '#60b6e8' : c.mood >= 32 ? '#e2a84b' : '#ef4444',
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Right: Compact Day/Time, Speed Controls & Dynamic HUD / Menu Button */}
            <div className="pointer-events-auto flex items-center gap-0.5 shrink-0">
              <div className="flex items-center gap-1 rim-panel rounded-lg px-1.5 py-1 text-[10px]">
                {state.weather.type === 'solar_flare' ? (
                  <Zap className="w-3 h-3 text-[#e2a84b] animate-pulse" />
                ) : state.weather.type === 'cold_snap' ? (
                  <Snowflake className="w-3 h-3 text-sky-300 animate-pulse" />
                ) : state.weather.type === 'heatwave' ? (
                  <Flame className="w-3 h-3 text-orange-400 animate-pulse" />
                ) : state.weather.type === 'rain' ? (
                  <CloudRain className="w-3 h-3 text-sky-400" />
                ) : isNight ? (
                  <Moon className="w-3 h-3 text-indigo-300" />
                ) : (
                  <Sun className="w-3 h-3 text-[#e2a84b]" />
                )}
                <span className="font-bold text-[#f3efe6]">D{state.day}</span>
                {!isPortrait && (
                  <span className="text-[#c5cedb] rim-mono">{formatClock(state.hour)}</span>
                )}

                <div className="flex items-center gap-0.5 ml-0.5 pl-1 border-l border-white/15">
                  {([0, 1, 2, 3] as const).map((spd) => {
                    const isRaidAutoPaused = spd === 0 && state.speed === 0 && hostilesCount > 0;
                    return (
                      <button
                        key={spd}
                        onClick={() => {
                          stateRef.current.speed = spd;
                          sound.play('click');
                          forceUiRefresh();
                        }}
                        title={
                          isRaidAutoPaused
                            ? 'Auto-Paused (Raid Active) — Tap Play to resume'
                            : spd === 0
                              ? 'Pause'
                              : `${spd}x Speed`
                        }
                        className={`${isPortrait ? 'px-1 py-1' : 'px-1.5 py-1'} rounded text-[10px] font-bold transition ${
                          isRaidAutoPaused
                            ? 'bg-rose-600 text-white animate-pulse'
                            : state.speed === spd
                              ? 'rim-btn-brass'
                              : 'text-[#9aa6b8] hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {spd === 0 ? (
                          <Pause className="w-3 h-3" />
                        ) : spd === 1 ? (
                          <Play className="w-3 h-3" />
                        ) : spd === 2 ? (
                          '2x'
                        ) : (
                          <FastForward className="w-3 h-3" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Show full utility icons only on wide screens (>= 960px); otherwise compact into the 1-tap HUD/Menu button! */}
              {viewport.w >= 960 && !isCompactHud && (
                <>
                  <button
                    onClick={handleSave}
                    className="p-2 rounded-lg rim-btn-steel"
                    title="Save Colony"
                  >
                    <Save className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={handleToggleMusic}
                    className={`p-2 rounded-lg rim-btn-steel ${!muted && !musicMuted ? 'text-[#e2a84b]' : 'text-slate-500'}`}
                    title={musicMuted ? 'Unmute Frontier BGM' : 'Mute Frontier BGM'}
                  >
                    <Music className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={handleToggleMute}
                    className={`p-2 rounded-lg rim-btn-steel ${muted ? 'text-rose-400' : 'text-[#e2a84b]'}`}
                    title={muted ? 'Unmute All Audio' : 'Mute All Audio'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}

              {/* Dynamic HUD Layout & Quick Menu Trigger (ALWAYS accessible, frees +140px on normal phones!) */}
              <button
                onClick={() => {
                  setShowHudMenu((v) => !v);
                  sound.play('click');
                }}
                className={`${isPortrait ? 'p-1.5' : 'px-2.5 py-2'} rounded-lg flex items-center gap-1 text-[10.5px] font-bold transition ${
                  showHudMenu ? 'rim-btn-brass' : 'rim-btn-steel text-[#f0d8a8]'
                }`}
                title="Adjust HUD Layout, Audio, Save & Menu"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {!isPortrait && <span>HUD</span>}
              </button>
            </div>
          </div>

          {/* Landscape Row 2: Clickable Early-Game Guide, Power & Temp Pill cleanly below Row 1 (ZERO overlap with Center Portraits!) */}
          {!isPortrait && activeTool.category === 'select' && hudPrefs.showResources && !isMinimalHud && (
            <div className="pointer-events-none flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setShowGuide(true);
                  sound.play('click');
                }}
                className="pointer-events-auto rim-panel border-[#e2a84b]/60 hover:border-[#e2a84b] rounded-lg px-2.5 py-1 text-[10.5px] text-[#f8f3e9] flex items-center gap-1.5 transition shadow"
                title={milestone.tip}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#e2a84b] shrink-0" />
                <span className="font-bold truncate max-w-[165px] sm:max-w-[205px]">
                  {milestone.label}
                </span>
                <span className="text-[#e6ba6e] rim-mono font-bold">
                  {milestone.done}/{milestone.total}
                </span>
              </button>

              {(power.generated > 0 || power.demand > 0) && (
                <div
                  className={`pointer-events-auto border rounded-md px-1.5 py-0.5 text-[9.5px] rim-mono font-bold flex items-center gap-0.5 shadow ${
                    power.powered
                      ? 'bg-[#152532]/90 border-[#56a8d8]/50 text-[#9dd6f7]'
                      : 'bg-[#2c2115]/90 border-[#e2a84b]/60 text-[#f3ce8d]'
                  }`}
                  title="Colony Power Grid"
                >
                  <Zap className="w-2.5 h-2.5" /> {power.generated}W/{power.demand}W
                </div>
              )}

              {!isCompactHud && (
                <div
                  className="pointer-events-auto rim-panel rounded-md px-1.5 py-0.5 text-[9.5px] text-[#cfd7e3] rim-mono"
                  title="Colony Wealth"
                >
                  ${wealth}
                </div>
              )}

              <div
                className={`pointer-events-auto border rounded-md px-1.5 py-0.5 text-[9.5px] rim-mono font-bold ${
                  ambientTemp <= 5
                    ? 'bg-[#132536]/90 border-[#60b6e8]/55 text-[#9ed8f9]'
                    : ambientTemp >= 36
                      ? 'bg-[#331d12]/90 border-[#ea7a3d]/55 text-[#fdbb8c]'
                      : 'rim-panel text-[#9ae6b4]'
                }`}
                title="Ambient Outdoor Temperature"
              >
                {ambientTemp}°C
              </div>

              {hasReactor && !state.shipLaunch.active && (
                <button
                  onClick={() => {
                    startShipLaunch(stateRef.current);
                    forceUiRefresh();
                  }}
                  className="pointer-events-auto animate-pulse flex items-center gap-1 rim-btn-brass font-black text-[9.5px] px-2 py-0.5 rounded-md"
                >
                  <Rocket className="w-3 h-3" /> Launch!
                </button>
              )}
            </div>
          )}

          {/* Portrait Row 2: Centered Colonist Portraits + Compact Guide Pill cleanly below Row 1 (ZERO overlap!) */}
          {isPortrait && (
            <div className="pointer-events-none w-full flex justify-center">
              <div className="pointer-events-auto max-w-full flex items-center gap-1 overflow-x-auto px-0.5 py-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setShowGuide(true);
                    sound.play('click');
                  }}
                  className="rim-panel border-[#e2a84b]/60 rounded-lg px-2 py-1.5 text-[10px] font-bold text-[#f8e4be] flex items-center gap-1 shrink-0 shadow-md"
                  title={milestone.tip}
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#e2a84b]" />
                  <span>Guide</span>
                  <span className="rim-mono text-[#e6ba6e]">
                    {milestone.done}/{milestone.total}
                  </span>
                </button>
                {colonists.map((c) => {
                  const isSel = selectedPawnIds.includes(c.id);
                  const moodBorder =
                    c.mood >= 60
                      ? 'border-[#54a873]/75'
                      : c.mood >= 32
                        ? 'border-[#d99b43]/80'
                        : 'border-[#dc4c4c]/90';
                  return (
                    <button
                      key={c.id}
                      onClick={() => {
                        setSelectedPawnIds([c.id]);
                        focusCamera(c.x, c.y);
                        setActiveTool({ category: 'select' });
                        setOpenDrawer('none');
                        setShowHudMenu(false);
                        sound.play('click');
                      }}
                      className={`relative flex flex-col items-center px-2 py-1 rounded-lg bg-[#161b22]/94 backdrop-blur border-2 transition shrink-0 shadow-md ${
                        isSel ? 'border-[#e8ba63] ring-1 ring-[#e8ba63]/50' : moodBorder
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <span className="relative w-3.5 h-3.5 rounded-sm bg-[#0f1318] border border-white/15 shrink-0 overflow-hidden inline-flex items-center justify-center">
                          <span
                            className="absolute bottom-0 w-2.5 h-1.5 rounded-t-full"
                            style={{ backgroundColor: c.shirtColor }}
                          />
                          <span
                            className="absolute top-0.5 w-2 h-2 rounded-full"
                            style={{ backgroundColor: c.skinColor }}
                          />
                          <span
                            className="absolute top-0 w-2 h-1 rounded-t-full"
                            style={{ backgroundColor: c.hairColor }}
                          />
                        </span>
                        <span className="text-[10px] font-bold text-[#f3efe6] leading-tight">
                          {c.name}
                        </span>
                        {c.drafted && (
                          <span className="bg-[#e2a84b] text-[#12151a] text-[8px] font-black px-0.5 rounded leading-tight">
                            ⚔
                          </span>
                        )}
                        {c.downed && (
                          <span className="bg-rose-600 text-white text-[8px] font-black px-0.5 rounded leading-tight">
                            !
                          </span>
                        )}
                      </div>
                      <div className="w-9 h-1 bg-[#0b0e12] rounded-full mt-0.5 overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${(c.hp / c.maxHp) * 100}%`,
                            backgroundColor: c.hp / c.maxHp > 0.45 ? '#4ade80' : '#ef4444',
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* DYNAMIC HUD CUSTOMIZER & QUICK MENU POPOVER */}
      {started && showHudMenu && (
        <div className="pointer-events-auto absolute top-11 right-2 z-35 w-60 rim-panel-warm rounded-xl p-2.5 shadow-2xl space-y-2 text-[10.5px]">
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="rim-display text-xs font-bold uppercase tracking-wider text-[#f3dfba]">
              Dynamic HUD &amp; Menu
            </span>
            <button
              onClick={() => setShowHudMenu(false)}
              className="text-slate-400 hover:text-white text-xs px-1"
            >
              ✕
            </button>
          </div>

          {/* Density Mode */}
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#9aa6b8] font-bold mb-1">
              HUD Layout Mode
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'compact', label: 'Compact' },
                  { id: 'minimal', label: 'Minimal' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    updateHudPrefs({ density: m.id });
                    sound.play('click');
                  }}
                  className={`py-1 rounded-md text-[10px] font-bold border transition ${
                    hudPrefs.density === m.id
                      ? 'rim-btn-brass'
                      : 'rim-btn-steel text-[#cbd5e1]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Individual Panel Toggles */}
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#9aa6b8] font-bold mb-1">
              Toggle Panels
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { key: 'showResources', label: 'Resources' },
                  { key: 'showMinimap', label: 'Minimap' },
                  { key: 'showAlerts', label: 'Alerts' },
                  { key: 'showTools', label: 'Zoom Bar' },
                ] as const
              ).map((item) => {
                const on = hudPrefs[item.key];
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      updateHudPrefs({ [item.key]: !on });
                      sound.play('click');
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold border text-left flex items-center justify-between transition ${
                      on
                        ? 'bg-[#1c3326] border-[#54b87d]/70 text-[#d5fce4]'
                        : 'bg-[#141921] border-white/10 text-[#9aa6b8]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="text-[9px]">{on ? 'ON' : 'OFF'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio & System Actions */}
          <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-white/10">
            <button
              onClick={handleToggleMusic}
              className={`py-1.5 rounded-md text-[9.5px] font-bold flex items-center justify-center gap-1 ${
                !muted && !musicMuted
                  ? 'bg-[#2b2318] border border-[#e2a84b]/60 text-[#f8e4be]'
                  : 'rim-btn-steel text-slate-400'
              }`}
            >
              <Music className="w-3 h-3" /> BGM
            </button>
            <button
              onClick={handleToggleMute}
              className={`py-1.5 rounded-md text-[9.5px] font-bold flex items-center justify-center gap-1 ${
                !muted
                  ? 'bg-[#2b2318] border border-[#e2a84b]/60 text-[#f8e4be]'
                  : 'rim-btn-steel text-rose-300'
              }`}
            >
              {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />} SFX
            </button>
            <button
              onClick={() => {
                handleSave();
                setShowHudMenu(false);
              }}
              className="py-1.5 rounded-md text-[9.5px] font-bold rim-btn-steel flex items-center justify-center gap-1"
            >
              <Save className="w-3 h-3" /> Save
            </button>
            <button
              onClick={() => {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {});
                } else {
                  document.exitFullscreen?.().catch(() => {});
                }
                setShowHudMenu(false);
              }}
              className="py-1.5 rounded-md text-[9.5px] font-bold rim-btn-steel flex items-center justify-center gap-1"
            >
              <Maximize2 className="w-3 h-3" /> Full
            </button>
            <button
              onClick={() => {
                setShowGuide(true);
                setShowHudMenu(false);
                sound.play('click');
              }}
              className="py-1.5 rounded-md text-[9.5px] font-bold rim-btn-steel flex items-center justify-center gap-1"
            >
              <HelpCircle className="w-3 h-3" /> Guide
            </button>
            <button
              onClick={() => {
                saveGameState(stateRef.current);
                setHasSavedGame(true);
                setStarted(false);
                setShowHudMenu(false);
                sound.play('click');
              }}
              className="py-1.5 rounded-md text-[9.5px] font-bold rim-btn-steel flex items-center justify-center gap-1 text-[#f3ce8d]"
            >
              <Home className="w-3 h-3" /> Menu
            </button>
          </div>
        </div>
      )}

      {/* LIVE SHIP LAUNCH REACTOR STARTUP BAR */}
      {started && state.shipLaunch.active && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 bg-slate-900/94 border border-cyan-400/80 rounded-xl px-3 py-1.5 shadow-2xl flex items-center gap-2.5">
          <Rocket className="w-4 h-4 text-cyan-300 animate-bounce" />
          <div className="w-44">
            <div className="flex justify-between text-[10px] font-bold text-cyan-200 mb-0.5">
              <span>Ship Reactor Launch</span>
              <span>
                {Math.round(state.shipLaunch.progress)}% · Wave {state.shipLaunch.wavesSpawned}/3
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-sky-300 transition-all"
                style={{ width: `${state.shipLaunch.progress}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* RIGHT-SIDE RIMWORLD ALERTS & ZOOM/RAID CONTROLS (Respects dynamic HUD toggles) */}
      {started && (effectiveShowTools || effectiveShowAlerts) && (
        <div
          className={`pointer-events-none absolute ${
            isPortrait ? 'top-[86px]' : 'top-12'
          } right-2 flex flex-col items-end gap-1 z-20 max-w-[216px] max-h-[218px] overflow-hidden`}
        >
          {/* Quick Zoom, Center Colony, Overlay Toggle & Storyteller Raid Trigger */}
          {effectiveShowTools && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 shrink-0">
            {colonists.some((c) => c.downed) && (
              <button
                onClick={() => {
                  const d = colonists.find((c) => c.downed);
                  if (d) {
                    setSelectedPawnIds([d.id]);
                    focusCamera(d.x, d.y);
                    sound.play('alert');
                  }
                }}
                className="animate-pulse bg-amber-500 text-slate-950 text-[10.5px] font-black px-2.5 py-1.5 rounded-lg flex items-center gap-1 shadow-lg"
                title="Jump to Downed Colonist"
              >
                ⚠ Downed!
              </button>
            )}
            {hostilesCount > 0 && (
              <div className="animate-alert-pulse bg-rose-600/95 text-white text-[10.5px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 shadow-lg">
                <ShieldAlert className="w-3.5 h-3.5" />
                {hostilesCount} Hostile{hostilesCount > 1 ? 's' : ''}
              </div>
            )}
            <button
              onClick={() => {
                focusCamera(state.width / 2, state.height / 2);
                sound.play('click');
              }}
              className="p-2 rounded-lg bg-slate-900/90 border border-slate-600 text-slate-200 hover:text-white shadow"
              title="Center Camera on Colony"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setShowOverlay((v) => !v);
                sound.play('click');
              }}
              className={`p-2 rounded-lg border transition shadow ${
                showOverlay
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-slate-900/90 border-slate-600 text-slate-200 hover:text-white'
              }`}
              title="Toggle Cover & Fertility Overlay"
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * 1.2);
              }}
              className="p-2 rounded-lg bg-slate-900/90 border border-slate-600 text-slate-200 hover:text-white shadow"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                cameraRef.current.zoom = Math.max(0.45, cameraRef.current.zoom * 0.82);
              }}
              className="p-2 rounded-lg bg-slate-900/90 border border-slate-600 text-slate-200 hover:text-white shadow"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                triggerStorytellerEvent(stateRef.current, 'raid');
                forceUiRefresh();
              }}
              className="p-2 rounded-lg bg-rose-950/90 border border-rose-600/80 text-rose-200 hover:text-white shadow"
              title="Trigger Raid Now"
            >
              <Swords className="w-4 h-4" />
            </button>
            </div>
          )}

          {effectiveShowAlerts &&
            state.alerts
              .filter((al) => !(state.activeQuest && al.title.startsWith('Quest:')))
              .slice(0, state.activeQuest ? 1 : 2)
              .map((al) => (
                <button
                  key={al.id}
                  onClick={() => {
                    if (al.focusX !== undefined && al.focusY !== undefined) {
                      focusCamera(al.focusX, al.focusY);
                      const nearbyDowned = stateRef.current.pawns.find(
                        (p) =>
                          !p.dead &&
                          p.downed &&
                          Math.hypot(p.x - al.focusX!, p.y - al.focusY!) <= 2.2
                      );
                      if (nearbyDowned) {
                        setSelectedPawnIds([nearbyDowned.id]);
                      }
                    }
                    stateRef.current.alerts = stateRef.current.alerts.filter((a) => a.id !== al.id);
                    forceUiRefresh();
                  }}
                  className={`pointer-events-auto text-left px-2 py-1 rounded-lg border backdrop-blur-md shadow-lg transition hover:scale-[1.02] shrink-0 ${
                    al.severity === 'danger'
                      ? 'bg-rose-950/90 border-rose-500/80 text-rose-100'
                      : al.severity === 'good'
                        ? 'bg-emerald-950/90 border-emerald-500/80 text-emerald-100'
                        : al.severity === 'warn'
                          ? 'bg-amber-950/90 border-amber-500/80 text-amber-100'
                          : 'bg-slate-900/88 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-[10.5px] font-bold leading-tight">{al.title}</div>
                  <div className="text-[8.5px] opacity-85 leading-snug mt-0.5">{al.detail}</div>
                </button>
              ))}

          {effectiveShowAlerts && state.activeQuest && (
            <div className="pointer-events-auto bg-indigo-950/92 border border-indigo-400/80 text-indigo-100 px-2 py-1 rounded-lg shadow-lg w-full shrink-0">
              <div className="text-[10px] font-black text-indigo-200 leading-tight">
                Quest: {state.activeQuest.title}
              </div>
              <div className="text-[8.5px] text-slate-300 mb-1">
                Need {state.activeQuest.needAmount} {state.activeQuest.needType} → +
                {state.activeQuest.rewardSilver} Ag, +{state.activeQuest.rewardMed} Med
              </div>
              <button
                onClick={() => {
                  completeActiveQuest(stateRef.current);
                  forceUiRefresh();
                }}
                disabled={
                  (state.resources[state.activeQuest.needType] ?? 0) < state.activeQuest.needAmount
                }
                className="w-full py-0.5 rounded bg-indigo-400 text-slate-950 font-black text-[9.5px] disabled:opacity-40"
              >
                Deliver Quest
              </button>
            </div>
          )}
        </div>
      )}

      {/* BOTTOM-LEFT INSPECTOR CARD */}
      {started && selectedPawn && openDrawer === 'none' && (
        <div className="pointer-events-none absolute bottom-16 left-2 z-20">
          <ColonistInspector
            pawn={selectedPawn}
            armoryUnlocked={state.research.unlocked.armory}
            bionicUnlocked={
              state.research.unlocked.medicine_craft || state.research.unlocked.armory
            }
            steelCount={state.resources.steel}
            silverCount={state.resources.silver}
            medicineCount={state.resources.medicine}
            onClose={() => setSelectedPawnIds([])}
            onToggleDraft={(id) => {
              toggleDraft(stateRef.current, id);
              forceUiRefresh();
            }}
            onToggleRole={(id, role: RoleType) => {
              const p = stateRef.current.pawns.find((x) => x.id === id);
              if (p) {
                p.roles[role] = !p.roles[role];
                sound.play('click');
                forceUiRefresh();
              }
            }}
            onEquipWeapon={(id, w: WeaponType) => {
              equipColonistWeapon(stateRef.current, id, w);
              forceUiRefresh();
            }}
            onCraftArmor={(id) => {
              craftFlakArmor(stateRef.current, id);
              forceUiRefresh();
            }}
            onRecruitRaider={(id) => {
              recruitDownedRaider(stateRef.current, id);
              forceUiRefresh();
            }}
            onRansomPrisoner={(id) => {
              ransomPrisoner(stateRef.current, id);
              setSelectedPawnIds([]);
              forceUiRefresh();
            }}
            onOpenVisitorProfile={(id) => {
              openVisitorProfile(stateRef.current, id);
              setSelectedPawnIds([]);
              forceUiRefresh();
            }}
            onOpenTrade={() => {
              setModalTab('trade');
              setSelectedPawnIds([]);
              sound.play('click');
            }}
            onUseMedkit={(id) => {
              useFieldMedkit(stateRef.current, id);
              forceUiRefresh();
            }}
            onInstallBionic={(id) => {
              installBionicUpgrade(stateRef.current, id);
              forceUiRefresh();
            }}
          />
        </div>
      )}

      {/* BOTTOM-LEFT 1-TAP QUICK-ACTION FOR TAPPED STRUCTURE OR RESOURCE TILE */}
      {started && !selectedPawn && inspectedTile && (
        <div className="pointer-events-auto absolute bottom-16 left-2 z-20 rim-panel rounded-xl px-3 py-2 flex items-center gap-2 max-w-[300px]">
          {inspectedTile.structure ? (
            <>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 flex items-center gap-1">
                  {STRUCTURES[inspectedTile.structure.type].name}
                  {inspectedTile.structure.quality === 'masterwork' && (
                    <span className="text-[10px] text-amber-300 font-black">★</span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400">
                  HP {Math.ceil(inspectedTile.structure.hp)}/{inspectedTile.structure.maxHp}
                  {STRUCTURES[inspectedTile.structure.type].cover > 0
                    ? ` · ${Math.round(STRUCTURES[inspectedTile.structure.type].cover * 100)}% Cover`
                    : ''}
                </div>
              </div>
              {inspectedTile.structure.type === 'research_bench' && (
                <button
                  onClick={() => {
                    setModalTab('research');
                    setQuickTile(null);
                    sound.play('click');
                  }}
                  className="px-2 py-1 rounded-lg bg-purple-500 text-slate-950 font-black text-[10px] shrink-0"
                >
                  Open Tech
                </button>
              )}
              {inspectedTile.structure.type === 'ship_reactor' && !state.shipLaunch.active && (
                <button
                  onClick={() => {
                    startShipLaunch(stateRef.current);
                    setQuickTile(null);
                    forceUiRefresh();
                  }}
                  className="px-2 py-1 rounded-lg bg-cyan-400 text-slate-950 font-black text-[10px] shrink-0"
                >
                  Launch!
                </button>
              )}
              <button
                onClick={() => {
                  applyToolAtTile(stateRef.current, inspectedTile.x, inspectedTile.y, {
                    category: 'orders',
                    action: 'deconstruct',
                  });
                  sound.play('click');
                  setQuickTile(null);
                  forceUiRefresh();
                }}
                className="px-2 py-1 rounded-lg bg-rose-950/90 border border-rose-700 text-rose-200 font-bold text-[10px] shrink-0"
              >
                Decon
              </button>
            </>
          ) : (
            <>
              <span className="text-xs font-bold text-slate-100 capitalize">
                {inspectedTile.natural.replace('_', ' ')}
              </span>
              <button
                onClick={() => {
                  const action =
                    inspectedTile.natural === 'tree'
                      ? 'chop'
                      : inspectedTile.natural === 'berry_bush'
                        ? 'harvest'
                        : 'mine';
                  applyToolAtTile(stateRef.current, inspectedTile.x, inspectedTile.y, {
                    category: 'orders',
                    action,
                  });
                  sound.play('click');
                  setQuickTile(null);
                  forceUiRefresh();
                }}
                className="px-2.5 py-1 rounded-lg rim-btn-brass text-[11px]"
              >
                {inspectedTile.natural === 'tree'
                  ? 'Chop'
                  : inspectedTile.natural === 'berry_bush'
                    ? 'Harvest'
                    : 'Mine'}
              </button>
            </>
          )}
          <button
            onClick={() => setQuickTile(null)}
            className="text-slate-400 hover:text-white text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1-TAP TACTICAL AUTO-COVER BAR WHEN DRAFTED */}
      {started && anyDrafted && openDrawer === 'none' && (
        <div className="pointer-events-auto absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-sky-950/94 backdrop-blur-md border border-sky-400/70 rounded-xl px-3 py-1.5 shadow-2xl whitespace-nowrap">
          <span className="text-[11px] font-bold text-sky-200">Tap map / enemy</span>
          <button
            onClick={() => {
              commandDraftedAutoCover(stateRef.current);
              forceUiRefresh();
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-400 text-slate-950 font-black text-[11px] hover:brightness-110 transition shrink-0"
          >
            <Shield className="w-3.5 h-3.5" /> Auto-Cover
          </button>
        </div>
      )}

      {/* BOTTOM SUB-DRAWER (Orders / Build / Zones — enlarged mobile touch targets!) */}
      {started && openDrawer !== 'none' && (
        <div
          className={`pointer-events-auto absolute bottom-16 left-1/2 -translate-x-1/2 ${
            isPortrait
              ? 'max-w-[calc(100vw-12px)]'
              : effectiveShowMinimap
                ? 'max-w-[calc(100vw-260px)]'
                : 'max-w-[calc(100vw-20px)]'
          } rim-panel rounded-xl p-1.5 z-20 flex items-center gap-1.5 overflow-x-auto no-scrollbar`}
        >
          {openDrawer === 'build' && (
            <div className="flex items-center gap-1 pr-1.5 mr-0.5 border-r border-slate-700/80 shrink-0">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'base', label: 'Base' },
                  { id: 'defense', label: 'Def' },
                  { id: 'tech', label: 'Tech' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => {
                    setBuildCat(cat.id);
                    sound.play('click');
                  }}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[11px] font-black transition ${
                    buildCat === cat.id
                      ? 'rim-btn-brass'
                      : 'rim-btn-steel text-slate-300 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
          {openDrawer === 'orders' && (
            <>
              {(
                [
                  { id: 'chop', label: 'Chop', icon: Axe, color: 'text-amber-400' },
                  { id: 'mine', label: 'Mine', icon: Pickaxe, color: 'text-sky-400' },
                  { id: 'harvest', label: 'Harvest', icon: Sprout, color: 'text-emerald-400' },
                  { id: 'hunt', label: 'Hunt', icon: Target, color: 'text-orange-400' },
                  { id: 'deconstruct', label: 'Decon', icon: Trash2, color: 'text-rose-400' },
                  { id: 'cancel', label: 'Cancel', icon: RotateCcw, color: 'text-slate-300' },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTool.category === 'orders' && activeTool.action === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTool({ category: 'orders', action: item.id });
                      sound.play('click');
                    }}
                    className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border shrink-0 transition ${
                      isActive
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-800/85 border-slate-600 text-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${item.color}`} />
                    {item.label}
                  </button>
                );
              })}
            </>
          )}

          {openDrawer === 'zones' && (
            <>
              {(
                [
                  { id: 'stockpile', label: 'Stockpile', icon: Package, color: 'text-sky-400' },
                  { id: 'grow', label: 'Grow Rice', icon: Sprout, color: 'text-emerald-400' },
                  { id: 'clear', label: 'Clear Zone', icon: Trash2, color: 'text-rose-400' },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTool.category === 'zones' && activeTool.zone === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTool({ category: 'zones', zone: item.id });
                      sound.play('click');
                    }}
                    className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border shrink-0 transition ${
                      isActive
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : 'bg-slate-800/85 border-slate-600 text-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${item.color}`} />
                    {item.label}
                  </button>
                );
              })}
            </>
          )}

          {openDrawer === 'build' &&
            BUILD_MENU_ORDER.filter((st: StructureType) => {
              if (buildCat === 'all') return true;
              const c = STRUCTURES[st].category;
              if (buildCat === 'base') return c === 'structure' || c === 'furniture' || c === 'floor';
              if (buildCat === 'defense') return c === 'defense' || st === 'wood_wall' || st === 'stone_wall';
              return c === 'special' || st === 'stove';
            }).map((st: StructureType) => {
              const def = STRUCTURES[st];
              const locked = def.requiresTech && !state.research.unlocked[def.requiresTech];
              const isActive =
                activeTool.category === 'build' && activeTool.structure === st;
              const costStr = Object.entries(def.cost)
                .map(([k, v]) => `${v}${k[0].toUpperCase()}`)
                .join(' ');
              return (
                <button
                  key={st}
                  disabled={Boolean(locked)}
                  onClick={() => {
                    setActiveTool({ category: 'build', structure: st });
                    sound.play('click');
                  }}
                  title={locked ? `Research ${def.requiresTech} first` : def.description}
                  className={`min-h-[46px] flex flex-col items-start justify-center px-3 py-1.5 rounded-lg border shrink-0 transition disabled:opacity-45 ${
                    isActive
                      ? 'bg-amber-500/22 border-amber-400 text-white shadow'
                      : 'bg-slate-800/85 border-slate-600 text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <BuildIcon type={st} className="w-[18px] h-[18px] shrink-0" />
                    {def.shortName}
                  </div>
                  <div className={`text-[9.5px] pl-6 ${locked ? 'text-amber-300 font-semibold' : 'text-[#a8b3c4]'}`}>
                    {locked ? '🔒 Locked' : costStr}
                  </div>
                </button>
              );
            })}
        </div>
      )}

      {/* BOTTOM MAIN THUMB DOCK (RimWorld Architect Bar — enlarged for comfortable mobile thumbs!) */}
      {started && (
        <div className="pointer-events-none absolute bottom-2 left-0 right-0 flex items-center justify-center z-20 px-1.5">
          <div className="pointer-events-auto max-w-[calc(100vw-12px)] overflow-x-auto no-scrollbar flex items-center gap-1.5 rim-panel-warm rounded-xl p-1.5 shadow-2xl">
            <button
              onClick={() => {
                setActiveTool({ category: 'select' });
                setOpenDrawer('none');
                sound.play('click');
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 transition ${
                activeTool.category === 'select'
                  ? 'rim-btn-brass'
                  : 'text-[#cfd6e0] hover:bg-white/10 hover:text-white'
              }`}
            >
              <MousePointer2 className="w-4 h-4" />
              Select
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'orders' ? 'none' : 'orders';
                setOpenDrawer(next);
                if (next === 'orders') setActiveTool({ category: 'orders', action: 'chop' });
                sound.play('click');
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 transition ${
                openDrawer === 'orders' || activeTool.category === 'orders'
                  ? 'rim-btn-brass'
                  : 'text-[#cfd6e0] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Axe className="w-4 h-4" />
              Orders
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'build' ? 'none' : 'build';
                setOpenDrawer(next);
                if (next === 'build') setActiveTool({ category: 'build', structure: 'wood_wall' });
                sound.play('click');
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 transition ${
                openDrawer === 'build' || activeTool.category === 'build'
                  ? 'rim-btn-brass'
                  : 'text-[#cfd6e0] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Hammer className="w-4 h-4" />
              Build
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'zones' ? 'none' : 'zones';
                setOpenDrawer(next);
                if (next === 'zones') setActiveTool({ category: 'zones', zone: 'grow' });
                sound.play('click');
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 transition ${
                openDrawer === 'zones' || activeTool.category === 'zones'
                  ? 'rim-btn-brass'
                  : 'text-[#cfd6e0] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4" />
              Zones
            </button>

            <div className="w-px h-6 bg-white/15 mx-0.5 shrink-0" />

            <button
              onClick={() => {
                setModalTab('research');
                sound.play('click');
              }}
              className="min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 rim-btn-steel text-[#e8dfcf]"
            >
              <FlaskConical className="w-4 h-4 text-[#c0a2f5]" />
              Tech
            </button>

            <button
              onClick={() => {
                setModalTab('trade');
                sound.play('click');
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 border transition ${
                state.trader.available
                  ? 'bg-[#193326] border-[#54b87d] text-[#d5fce4]'
                  : 'rim-btn-steel text-[#f1d39a]'
              }`}
            >
              <Coins className="w-4 h-4 text-[#e2a84b]" />
              Trade
            </button>

            <button
              onClick={() => {
                const nextDraft = !anyDrafted;
                setAllDrafted(stateRef.current, nextDraft);
                if (nextDraft) {
                  setSelectedPawnIds(colonists.map((c) => c.id));
                  setActiveTool({ category: 'select' });
                  setOpenDrawer('none');
                }
                forceUiRefresh();
              }}
              className={`min-h-[42px] flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shrink-0 transition ${
                anyDrafted
                  ? 'bg-[#b92c2c] border border-[#f87171]/60 text-white shadow-md'
                  : 'bg-[#2a1719] text-[#fca5a5] hover:bg-[#3c1e22] border border-[#b92c2c]/60'
              }`}
            >
              <Crosshair className="w-4 h-4" />
              {anyDrafted ? 'Undraft' : 'Draft All'}
            </button>
          </div>
        </div>
      )}

      {/* Active Tool Helper Pill (with touchscreen description!) */}
      {started && activeTool.category !== 'select' && (
        <div
          className={`pointer-events-auto absolute ${
            isPortrait ? 'top-[86px]' : 'top-12'
          } left-2 rim-panel border-sky-500/60 text-sky-200 text-[10.5px] font-semibold px-2.5 py-1.5 rounded-lg z-20 flex items-center gap-2 shadow-lg max-w-[66vw]`}
        >
          <span className="truncate">
            <strong className="text-white uppercase">
              {activeTool.category === 'orders'
                ? activeTool.action
                : activeTool.category === 'zones'
                  ? activeTool.zone
                  : STRUCTURES[activeTool.structure].name}
            </strong>
            {activeTool.category === 'build' && (
              <span className="text-slate-300 font-normal">
                {' '}— {STRUCTURES[activeTool.structure].description}
              </span>
            )}
          </span>
          <button
            onClick={() => {
              setActiveTool({ category: 'select' });
              setOpenDrawer('none');
              sound.play('click');
            }}
            className="px-2 py-0.5 rounded bg-sky-500 text-slate-950 font-black text-[10px] shrink-0"
          >
            Done
          </button>
        </div>
      )}

      {/* Interactive Early-Game RimWorld Guide Modal */}
      {started && showGuide && (
        <EarlyGameGuide
          state={state}
          onSelectBuild={(st) => {
            setOpenDrawer('build');
            setActiveTool({ category: 'build', structure: st });
            sound.play('click');
          }}
          onSelectZone={(z) => {
            setOpenDrawer('zones');
            setActiveTool({ category: 'zones', zone: z });
            sound.play('click');
          }}
          onOpenTech={() => {
            setModalTab('research');
            sound.play('click');
          }}
          onTriggerSampleEvent={() => {
            triggerStorytellerEvent(
              stateRef.current,
              Math.random() < 0.6 ? 'wanderer' : 'trader'
            );
            setShowGuide(false);
            forceUiRefresh();
          }}
          onClose={() => setShowGuide(false)}
        />
      )}

      {/* Authentic RimWorld Stranger / Chased Refugee / Visitor Profiling Event Modal */}
      {started && state.pendingEvent && (
        <EventDecisionModal
          event={state.pendingEvent}
          onDecision={(decision) => {
            resolveArrivalEvent(stateRef.current, decision);
            forceUiRefresh();
          }}
        />
      )}

      {/* Mobile Controls & Guide Modal (?) */}
      {started && showHelp && (
        <div className="fixed inset-0 bg-slate-950/78 backdrop-blur-sm z-50 flex items-center justify-center p-3">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="font-black text-sm text-amber-300">RimFront Mobile Controls & Tips</h3>
              <button
                onClick={() => setShowHelp(false)}
                className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white font-bold"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-200">
              <div className="bg-slate-800/70 rounded-xl p-2">
                <div className="font-bold text-sky-300 mb-0.5">Camera & Map</div>
                <p className="text-slate-300">1-finger drag to pan, 2-finger pinch to zoom, or tap anywhere on the bottom-right Minimap to jump.</p>
              </div>
              <div className="bg-slate-800/70 rounded-xl p-2">
                <div className="font-bold text-amber-300 mb-0.5">Quick Build & Orders</div>
                <p className="text-slate-300">Drag across tiles to paint walls/orders, or tap any Tree, Ore, or Structure directly in Select mode!</p>
              </div>
              <div className="bg-slate-800/70 rounded-xl p-2">
                <div className="font-bold text-rose-300 mb-0.5">Combat & Prisoners</div>
                <p className="text-slate-300">Tap Draft All, position behind Sandbags/Walls & Spike Traps, use Field Medkit, and Recruit Downed Raiders!</p>
              </div>
              <div className="bg-slate-800/70 rounded-xl p-2">
                <div className="font-bold text-emerald-300 mb-0.5">Late Game & Escape</div>
                <p className="text-slate-300">Build Research Desk → Unlock Solar &amp; Batteries → Auto-Turrets → Research Starship &amp; Launch!</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Research & Trade Modal */}
      {started && modalTab !== 'none' && (
        <ResearchTradeModal
          tab={modalTab}
          setTab={(t) => setModalTab(t)}
          state={state}
          hasResearchDesk={hasResearchDesk}
          onSelectTech={(id: TechId) => {
            selectResearchTech(stateRef.current, id);
            forceUiRefresh();
          }}
          onTrade={(offerId) => {
            executeTrade(stateRef.current, offerId);
            forceUiRefresh();
          }}
          onHailTrader={() => {
            if (stateRef.current.resources.silver >= 20) {
              stateRef.current.resources.silver -= 20;
              triggerStorytellerEvent(stateRef.current, 'trader');
              forceUiRefresh();
            }
          }}
          onRallyColony={() => {
            triggerColonyRally(stateRef.current);
            forceUiRefresh();
          }}
          onFocusPawn={(pawnId, x, y) => {
            setSelectedPawnIds([pawnId]);
            focusCamera(x, y);
            sound.play('click');
          }}
          onClose={() => setModalTab('none')}
        />
      )}

      {/* Save Toast */}
      {saveToast && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-xl z-40">
          <Check className="w-3.5 h-3.5" /> {saveToast}
        </div>
      )}

      {/* AAA RIMWORLD FRONTIER TITLE DASHBOARD */}
      {!started && (
        <TitleDashboard
          colonyName={colonyNameInput}
          onColonyNameChange={setColonyNameInput}
          onRandomizeName={() => {
            sound.unlock();
            const others = COLONY_NAME_PRESETS.filter((n) => n !== colonyNameInput);
            setColonyNameInput(others[Math.floor(Math.random() * others.length)]);
            sound.play('click');
          }}
          selectedScenario={selectedScenario}
          onSelectScenario={(sc) => {
            sound.unlock();
            setSelectedScenario(sc);
            setStartingCrew(generateStartingCrew(sc));
            sound.play('click');
          }}
          selectedBiome={selectedBiome}
          onSelectBiome={(b) => {
            sound.unlock();
            setSelectedBiome(b);
            sound.play('click');
          }}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={(d) => {
            sound.unlock();
            setSelectedDifficulty(d);
            sound.play('click');
          }}
          startingCrew={startingCrew}
          onRerollCrew={() => {
            sound.unlock();
            setStartingCrew(generateStartingCrew(selectedScenario));
            sound.play('click');
          }}
          hasSavedGame={hasSavedGame}
          onStartNew={startNewColony}
          onContinueSaved={continueSavedColony}
          muted={muted}
          musicMuted={musicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
        />
      )}

      {/* VICTORY OVERLAY */}
      {started && state.victory && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-cyan-400/80 rounded-2xl p-5 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto mb-2 rounded-full bg-cyan-500/20 border border-cyan-400 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-cyan-300" />
            </div>
            <h2 className="text-xl font-black text-cyan-300 mb-1">Escape Ship Launched!</h2>
            <p className="text-xs text-slate-300 mb-4">
              Your colonists escaped the rimworld on Day {state.day} after building{' '}
              {state.stats.structuresBuilt} structures, hunting {state.stats.animalsHunted} deer,
              and defeating {state.stats.raidersDefeated} raiders!
            </p>
            <button
              onClick={startNewColony}
              className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-sm"
            >
              Play Again
            </button>
          </div>
        </div>
      )}

      {/* GAME OVER OVERLAY */}
      {started && state.gameOver && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-rose-700/80 rounded-2xl p-5 text-center shadow-2xl">
            <h2 className="text-xl font-black text-rose-400 mb-1">Colony Lost</h2>
            <p className="text-xs text-slate-300 mb-4">
              Your colony survived {state.day} day{state.day > 1 ? 's' : ''}, built{' '}
              {state.stats.structuresBuilt} structures, and defeated {state.stats.raidersDefeated}{' '}
              hostiles.
            </p>
            <button
              onClick={startNewColony}
              className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm"
            >
              Start Fresh Colony
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
