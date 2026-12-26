import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Axe,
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
  Pause,
  Pickaxe,
  Play,
  FastForward,
  Rocket,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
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
  recruitDownedRaider,
  selectResearchTech,
  setAllDrafted,
  startShipLaunch,
  stepSimulation,
  toggleDraft,
  triggerColonyRally,
  triggerStorytellerEvent,
  useFieldMedkit,
} from './game/engine';
import { createInitialGameState } from './game/mapGen';
import { Camera } from './game/renderer';
import { sound } from './game/sound';
import { clearSaveGame, loadGameState, saveGameState } from './game/storage';
import {
  ActiveTool,
  BiomeType,
  DifficultyType,
  GameState,
  RoleType,
  StructureType,
  TechId,
  WeaponType,
} from './game/types';
import { GameCanvas } from './components/GameCanvas';
import { ColonistInspector } from './components/ColonistInspector';
import { ResearchTradeModal } from './components/ResearchTradeModal';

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

  const stateRef = useRef<GameState>(createInitialGameState('New Horizon', 'temperate', 'classic'));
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
  const [showOverlay, setShowOverlay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissPortrait, setDismissPortrait] = useState(false);

  const forceUiRefresh = useCallback(() => setUiTick((t) => (t + 1) % 100000), []);

  useEffect(() => {
    const check = () => setIsPortrait(window.innerHeight > window.innerWidth * 1.08);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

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
    clearSaveGame();
    const cleanName = colonyNameInput.trim() || 'New Horizon';
    stateRef.current = createInitialGameState(cleanName, selectedBiome, selectedDifficulty);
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
    sound.play('good');
    forceUiRefresh();
  };

  const continueSavedColony = () => {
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
    sound.play('click');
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
        }}
        activeTool={activeTool}
        showOverlay={showOverlay}
        onStateMutated={forceUiRefresh}
        onTileTap={(tx, ty) => {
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

      {/* TOP HUD BAR */}
      {started && (
        <div className="pointer-events-none absolute top-0 left-0 right-0 px-1.5 py-1 flex items-start justify-between gap-1.5 z-20">
          {/* Left: Compact Resource Strip + Milestone & Power Pill */}
          <div className="flex flex-col items-start gap-1 shrink-0">
            <div className="pointer-events-auto flex items-center gap-1.5 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl px-2 py-1 shadow-lg text-[10px] font-semibold">
              <span className="flex items-center gap-0.5 text-amber-400" title="Wood">
                <Trees className="w-3 h-3" />
                {state.resources.wood}
              </span>
              <span className="flex items-center gap-0.5 text-sky-300" title="Steel">
                <Gem className="w-3 h-3" />
                {state.resources.steel}
              </span>
              <span className="flex items-center gap-0.5 text-slate-300" title="Stone">
                <Mountain className="w-3 h-3" />
                {state.resources.stone}
              </span>
              <span className="flex items-center gap-0.5 text-emerald-400" title="Raw Food">
                <Sprout className="w-3 h-3" />
                {state.resources.raw_food}
              </span>
              <span className="flex items-center gap-0.5 text-orange-400" title="Meals">
                <UtensilsCrossed className="w-3 h-3" />
                {state.resources.meal}
              </span>
              <span className="flex items-center gap-0.5 text-rose-400" title="Medicine">
                <HeartPulse className="w-3 h-3" />
                {state.resources.medicine}
              </span>
              <span className="flex items-center gap-0.5 text-yellow-300" title="Silver">
                <Coins className="w-3 h-3" />
                {state.resources.silver}
              </span>
            </div>

            {/* Compact Milestone Tracker, Power Grid & Wealth Pill (hidden while active tool hint is shown) */}
            {activeTool.category === 'select' && (
              <div className="pointer-events-auto flex items-center gap-1 flex-wrap">
                <div className="bg-slate-900/82 backdrop-blur border border-slate-700/70 rounded-lg px-2 py-0.5 text-[10px] text-slate-200 flex items-center gap-1.5 shadow">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span className="font-semibold">{milestone.label}</span>
                  <span className="text-amber-300 font-mono font-bold">
                    {milestone.done}/{milestone.total}
                  </span>
                </div>

                {(power.generated > 0 || power.demand > 0) && (
                  <div
                    className={`backdrop-blur border rounded-lg px-1.5 py-0.5 text-[10px] font-bold flex items-center gap-0.5 shadow ${
                      power.powered
                        ? 'bg-sky-950/80 border-sky-500/60 text-sky-300'
                        : 'bg-amber-950/80 border-amber-500/60 text-amber-300'
                    }`}
                    title="Colony Power Grid (+35% boost when powered!)"
                  >
                    <Zap className="w-3 h-3" /> {power.generated}W/{power.demand}W
                  </div>
                )}

                <div
                  className="bg-slate-900/78 border border-slate-700/60 rounded-lg px-1.5 py-0.5 text-[10px] text-slate-300 font-mono"
                  title="Colony Wealth"
                >
                  ${wealth}
                </div>

                <div
                  className={`border rounded-lg px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                    ambientTemp <= 5
                      ? 'bg-sky-950/85 border-sky-500/60 text-sky-300'
                      : ambientTemp >= 36
                        ? 'bg-orange-950/85 border-orange-500/60 text-orange-300'
                        : 'bg-slate-900/78 border-slate-700/60 text-emerald-300'
                  }`}
                  title="Ambient Outdoor Temperature (Build Campfires in cold, Floors indoors in heat)"
                >
                  {ambientTemp}°C
                </div>

                {hasReactor && !state.shipLaunch.active && (
                  <button
                    onClick={() => {
                      startShipLaunch(stateRef.current);
                      forceUiRefresh();
                    }}
                    className="animate-pulse flex items-center gap-1 bg-cyan-400 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-lg shadow-lg"
                  >
                    <Rocket className="w-3 h-3" /> Launch Ship!
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Center: Iconic RimWorld Colonist Portrait Bar (safe centering, never clips left/right) */}
          <div className="pointer-events-none flex-1 min-w-0 flex justify-center overflow-hidden">
            <div className="pointer-events-auto max-w-full flex items-center gap-1 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {colonists.map((c) => {
                const isSel = selectedPawnIds.includes(c.id);
                const moodBg =
                  c.mood >= 60 ? 'border-emerald-400' : c.mood >= 32 ? 'border-amber-400' : 'border-rose-500';
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedPawnIds([c.id]);
                      focusCamera(c.x, c.y);
                      setActiveTool({ category: 'select' });
                      setOpenDrawer('none');
                      sound.play('click');
                    }}
                    className={`relative flex flex-col items-center px-1.5 py-0.5 rounded-lg bg-slate-900/90 backdrop-blur border-2 transition shrink-0 ${
                      isSel ? 'border-yellow-300 shadow-lg' : moodBg
                    }`}
                  >
                    <div className="flex items-center gap-0.5">
                      <span
                        className="w-2 h-2 rounded-full border border-black/40 shrink-0"
                        style={{ backgroundColor: c.shirtColor }}
                      />
                      <span className="text-[9.5px] font-bold text-slate-100 leading-tight">{c.name}</span>
                      {c.drafted && (
                        <span className="bg-sky-500 text-slate-950 text-[8px] font-black px-0.5 rounded leading-tight">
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
                    <div className="w-8 h-1 bg-slate-800 rounded-full mt-0.5 overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${(c.hp / c.maxHp) * 100}%`,
                          backgroundColor: c.hp / c.maxHp > 0.45 ? '#22c55e' : '#ef4444',
                        }}
                      />
                    </div>
                    <div className="w-8 h-[2.5px] bg-slate-800 rounded-full mt-[1.5px] overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.max(4, Math.min(100, c.mood))}%`,
                          backgroundColor:
                            c.mood >= 60 ? '#38bdf8' : c.mood >= 32 ? '#f59e0b' : '#ef4444',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Day/Time, Speed Controls & Utility Buttons */}
          <div className="pointer-events-auto flex items-center gap-0.5 shrink-0">
            <div className="flex items-center gap-1 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl px-1.5 py-1 shadow-lg text-[10.5px]">
              {state.weather.type === 'solar_flare' ? (
                <Zap className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              ) : state.weather.type === 'cold_snap' ? (
                <Snowflake className="w-3.5 h-3.5 text-sky-300 animate-pulse" />
              ) : state.weather.type === 'heatwave' ? (
                <Flame className="w-3.5 h-3.5 text-orange-400 animate-pulse" />
              ) : state.weather.type === 'rain' ? (
                <CloudRain className="w-3.5 h-3.5 text-sky-400" />
              ) : isNight ? (
                <Moon className="w-3.5 h-3.5 text-indigo-300" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span className="font-bold text-slate-100">D{state.day}</span>
              <span className="text-slate-300 font-mono">{formatClock(state.hour)}</span>

              <div className="flex items-center gap-0.5 ml-0.5 pl-1 border-l border-slate-700">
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
                      className={`px-1 py-0.5 rounded text-[10px] font-bold transition ${
                        isRaidAutoPaused
                          ? 'bg-rose-500 text-white animate-pulse'
                          : state.speed === spd
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-400 hover:bg-slate-800 hover:text-white'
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

            <button
              onClick={handleSave}
              className="p-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white"
              title="Save Colony"
            >
              <Save className="w-3 h-3" />
            </button>
            <button
              onClick={() => {
                sound.muted = !muted;
                setMuted(!muted);
              }}
              className="p-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white"
              title="Toggle Sound"
            >
              {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
            <button
              onClick={() => {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {});
                } else {
                  document.exitFullscreen?.().catch(() => {});
                }
              }}
              className="p-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white"
              title="Toggle Fullscreen"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
            <button
              onClick={() => {
                setShowHelp(true);
                sound.play('click');
              }}
              className="p-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white"
              title="Controls & Guide"
            >
              <HelpCircle className="w-3 h-3" />
            </button>
            <button
              onClick={() => {
                saveGameState(stateRef.current);
                setHasSavedGame(true);
                setStarted(false);
                sound.play('click');
              }}
              className="p-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white"
              title="Main Menu / Switch Biome"
            >
              <Home className="w-3 h-3" />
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

      {/* RIGHT-SIDE RIMWORLD ALERTS & ZOOM/RAID CONTROLS (pinned cleanly above Tactical Minimap) */}
      {started && (
        <div className="pointer-events-none absolute top-11 right-2 flex flex-col items-end gap-1 z-20 max-w-[204px] max-h-[222px] overflow-hidden">
          {/* Quick Zoom, Center Colony, Overlay Toggle & Storyteller Raid Trigger — pinned at top so never pushed onto minimap */}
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
                className="animate-pulse bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-1 rounded-lg flex items-center gap-1 shadow-lg"
                title="Jump to Downed Colonist"
              >
                ⚠ Downed!
              </button>
            )}
            {hostilesCount > 0 && (
              <div className="animate-alert-pulse bg-rose-600/95 text-white text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 shadow-lg">
                <ShieldAlert className="w-3 h-3" />
                {hostilesCount} Hostile{hostilesCount > 1 ? 's' : ''}
              </div>
            )}
            <button
              onClick={() => {
                focusCamera(state.width / 2, state.height / 2);
                sound.play('click');
              }}
              className="p-1.5 rounded-lg bg-slate-900/85 border border-slate-700 text-slate-300 hover:text-white"
              title="Center Camera on Colony"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setShowOverlay((v) => !v);
                sound.play('click');
              }}
              className={`p-1.5 rounded-lg border transition ${
                showOverlay
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:text-white'
              }`}
              title="Toggle Cover & Fertility Overlay"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * 1.2);
              }}
              className="p-1.5 rounded-lg bg-slate-900/85 border border-slate-700 text-slate-300 hover:text-white"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                cameraRef.current.zoom = Math.max(0.45, cameraRef.current.zoom * 0.82);
              }}
              className="p-1.5 rounded-lg bg-slate-900/85 border border-slate-700 text-slate-300 hover:text-white"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                triggerStorytellerEvent(stateRef.current, 'raid');
                forceUiRefresh();
              }}
              className="p-1.5 rounded-lg bg-rose-950/85 border border-rose-700/80 text-rose-300 hover:text-white"
              title="Trigger Raid Now"
            >
              <Swords className="w-3.5 h-3.5" />
            </button>
          </div>

          {state.alerts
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

          {state.activeQuest && (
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
      {started && selectedPawn && (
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
        <div className="pointer-events-auto absolute bottom-16 left-2 z-20 bg-slate-900/94 backdrop-blur-md border border-slate-700 rounded-xl px-3 py-2 shadow-2xl flex items-center gap-2 max-w-[300px]">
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
                className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px]"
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
        <div className="pointer-events-auto absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-sky-950/94 backdrop-blur-md border border-sky-400/70 rounded-xl px-2.5 py-1 shadow-2xl whitespace-nowrap">
          <span className="text-[10px] font-bold text-sky-200">Tap map / enemy</span>
          <button
            onClick={() => {
              commandDraftedAutoCover(stateRef.current);
              forceUiRefresh();
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-400 text-slate-950 font-black text-[10px] hover:brightness-110 transition shrink-0"
          >
            <Shield className="w-3 h-3" /> Auto-Cover
          </button>
        </div>
      )}

      {/* BOTTOM SUB-DRAWER (Orders / Build / Zones) */}
      {started && openDrawer !== 'none' && (
        <div className="pointer-events-auto absolute bottom-14 left-1/2 -translate-x-1/2 max-w-[calc(100vw-285px)] bg-slate-900/94 backdrop-blur-md border border-slate-700/90 rounded-xl p-1.5 shadow-2xl z-20 flex items-center gap-1.5 overflow-x-auto">
          {openDrawer === 'build' && (
            <div className="flex items-center gap-1 pr-1.5 mr-0.5 border-r border-slate-700 shrink-0">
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
                  className={`px-2 py-1 rounded-lg text-[10px] font-black transition ${
                    buildCat === cat.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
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
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border shrink-0 transition ${
                      isActive
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${item.color}`} />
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
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border shrink-0 transition ${
                      isActive
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${item.color}`} />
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
                  title={locked ? `Unlock ${def.requiresTech} tech first` : def.description}
                  className={`flex flex-col items-start px-2.5 py-1 rounded-lg border shrink-0 transition disabled:opacity-40 ${
                    isActive
                      ? 'bg-amber-500/20 border-amber-400 text-white'
                      : 'bg-slate-800/80 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1 text-[11px] font-bold">
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-black/40"
                      style={{ backgroundColor: def.color }}
                    />
                    {def.shortName}
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {locked ? 'Locked' : costStr}
                  </div>
                </button>
              );
            })}
        </div>
      )}

      {/* BOTTOM MAIN THUMB DOCK */}
      {started && (
        <div className="pointer-events-none absolute bottom-2 left-0 right-0 flex items-center justify-center z-20 px-2">
          <div className="pointer-events-auto flex items-center gap-1 bg-slate-900/94 backdrop-blur-md border border-slate-700/90 rounded-2xl p-1 shadow-2xl">
            <button
              onClick={() => {
                setActiveTool({ category: 'select' });
                setOpenDrawer('none');
                sound.play('click');
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                activeTool.category === 'select'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              Select
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'orders' ? 'none' : 'orders';
                setOpenDrawer(next);
                if (next === 'orders') setActiveTool({ category: 'orders', action: 'chop' });
                sound.play('click');
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                openDrawer === 'orders' || activeTool.category === 'orders'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Axe className="w-3.5 h-3.5" />
              Orders
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'build' ? 'none' : 'build';
                setOpenDrawer(next);
                if (next === 'build') setActiveTool({ category: 'build', structure: 'wood_wall' });
                sound.play('click');
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                openDrawer === 'build' || activeTool.category === 'build'
                  ? 'bg-orange-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Hammer className="w-3.5 h-3.5" />
              Build
            </button>

            <button
              onClick={() => {
                const next = openDrawer === 'zones' ? 'none' : 'zones';
                setOpenDrawer(next);
                if (next === 'zones') setActiveTool({ category: 'zones', zone: 'grow' });
                sound.play('click');
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                openDrawer === 'zones' || activeTool.category === 'zones'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Zones
            </button>

            <div className="w-px h-6 bg-slate-700 mx-0.5" />

            <button
              onClick={() => {
                setModalTab('research');
                sound.play('click');
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-purple-300 hover:bg-purple-950/60 border border-purple-800/50 transition"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Tech
            </button>

            <button
              onClick={() => {
                setModalTab('trade');
                sound.play('click');
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                state.trader.available
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'text-amber-300 hover:bg-amber-950/50 border-amber-800/50'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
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
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                anyDrafted
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                  : 'bg-slate-800 text-rose-300 hover:bg-rose-950/80 border border-rose-800/60'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              {anyDrafted ? 'Undraft' : 'Draft All'}
            </button>
          </div>
        </div>
      )}

      {/* Active Tool Helper Pill (with touchscreen description!) */}
      {started && activeTool.category !== 'select' && (
        <div className="pointer-events-auto absolute top-11 left-2 bg-slate-900/94 border border-sky-500/60 text-sky-200 text-[10px] font-semibold px-2.5 py-1 rounded-lg z-20 flex items-center gap-2 shadow-lg max-w-[68vw]">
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
            className="px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 font-black text-[9px] shrink-0"
          >
            Done
          </button>
        </div>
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
                <p className="text-slate-300">Replace Wood with fireproof Stone, build Solar Panels (+35% boost), Research Starship & Launch!</p>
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

      {/* Portrait Mode Hint */}
      {isPortrait && !dismissPortrait && (
        <div className="fixed inset-0 bg-slate-950/92 backdrop-blur-md z-50 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center mb-3">
            <RotateCcw className="w-7 h-7 text-amber-400" />
          </div>
          <h2 className="text-lg font-bold text-white mb-1">Rotate to Landscape</h2>
          <p className="text-xs text-slate-300 max-w-xs mb-4">
            RimFront is designed for wide landscape play so you can command your colony & battle
            lines comfortably.
          </p>
          <button
            onClick={() => setDismissPortrait(true)}
            className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200"
          >
            Play Anyway
          </button>
        </div>
      )}

      {/* START / TITLE OVERLAY */}
      {!started && (
        <div className="fixed inset-0 bg-slate-950/78 backdrop-blur-sm z-40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900/95 border border-slate-700/90 rounded-2xl p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-orange-600/30 shrink-0">
                  <Flame className="w-5 h-5 text-slate-950" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg font-black tracking-tight text-white leading-tight">RIMFRONT</h1>
                  <p className="text-[10.5px] text-amber-300/90 font-medium truncate">
                    RimWorld Survival · Mobile Landscape
                  </p>
                </div>
              </div>
              {/* Custom Colony Name + Dice Randomizer */}
              <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-700 rounded-xl px-2 py-1 shrink-0">
                <input
                  type="text"
                  value={colonyNameInput}
                  maxLength={18}
                  onChange={(e) => setColonyNameInput(e.target.value)}
                  aria-label="Colony Name"
                  placeholder="Colony Name"
                  className="w-24 sm:w-28 bg-transparent text-[11px] font-bold text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const others = COLONY_NAME_PRESETS.filter((n) => n !== colonyNameInput);
                    setColonyNameInput(others[Math.floor(Math.random() * others.length)]);
                    sound.play('click');
                  }}
                  title="Randomize Colony Name"
                  className="text-xs hover:scale-110 transition px-0.5"
                >
                  🎲
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3 text-[10.5px]">
              <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                <div className="font-bold text-amber-300 mb-0.5">1. Survive & Explore</div>
                <p className="text-slate-300 leading-snug">
                  Loot Ancient Ruins, chop, mine, hunt deer, farm rice & manage temp/mood.
                </p>
              </div>
              <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                <div className="font-bold text-sky-300 mb-0.5">2. Draft & Defend</div>
                <p className="text-slate-300 leading-snug">
                  Auto-Pause raids, line up behind sandbags, Spike Traps, Turrets & Mortars.
                </p>
              </div>
              <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                <div className="font-bold text-purple-300 mb-0.5">3. Research & Escape</div>
                <p className="text-slate-300 leading-snug">
                  Solar+Battery grid, Bionics, Orbital Trade & launch the Escape Ship!
                </p>
              </div>
            </div>

            {/* Biome & RimWorld Storyteller Selector */}
            <div className="grid grid-cols-2 gap-2 mb-3 text-[11px]">
              <div className="bg-slate-800/60 border border-slate-700/70 rounded-xl p-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                  Landing Biome
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'temperate', label: 'Forest' },
                      { id: 'desert', label: 'Desert' },
                      { id: 'tundra', label: 'Tundra' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        setSelectedBiome(b.id);
                        sound.play('click');
                      }}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition ${
                        selectedBiome === b.id
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                          : 'bg-slate-900/70 text-slate-300 border-slate-700'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-800/60 border border-slate-700/70 rounded-xl p-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                  AI Storyteller
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'chill', label: 'Phoebe' },
                      { id: 'classic', label: 'Cassandra' },
                      { id: 'merciless', label: 'Randy' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      onClick={() => {
                        setSelectedDifficulty(d.id);
                        sound.play('click');
                      }}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition ${
                        selectedDifficulty === d.id
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-900/70 text-slate-300 border-slate-700'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={startNewColony}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow-lg shadow-orange-500/25 hover:brightness-110 transition"
              >
                Crashland New Colony
              </button>
              {hasSavedGame && (
                <button
                  onClick={continueSavedColony}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 font-bold text-sm hover:bg-slate-700 transition"
                >
                  Continue Saved
                </button>
              )}
            </div>
          </div>
        </div>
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
