import { activateAutopilot } from '../src/game/ai/autopilot';
import { decisionBlocks } from '../src/game/ai/handsFree';
import { handsFreeActive } from '../src/game/ai/living';
import { getShelterStatus, stepSimulation } from '../src/game/engine';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  generateStartingCrew,
} from '../src/game/mapGen';
import { loadSaveSlot, saveGameState, saveNewColony } from '../src/game/storage';
import { SECONDS_PER_DAY } from '../src/game/constants';
import type { BiomeType, GameState } from '../src/game/types';
import type { ExoplanetId } from '../src/game/systems/offworldMigration';

export interface Wave55MultiBiomeStressBenchReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
  };
}

interface BenchmarkMetrics {
  label: string;
  day: number;
  alive: number;
  totalStructs: number;
  enclosedRooms: number;
  stockpileTiles: number;
  cropTiles: number;
  idlePct: number;
  workSamples: number;
  maxKidJumpTiles: number;
  autoPauses: number;
  invalidResourceTicks: number;
  invalidPawnTicks: number;
  saveOk: boolean;
  reloadAlive: number;
}

function runAutopilotWindow(
  label: string,
  state: GameState,
  targetDay: number,
  seed: number
): BenchmarkMetrics {
  const origRandom = Math.random;
  const origNow = Date.now;
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;

  let rng = seed >>> 0;
  let fakeNow = 1798367480490 + seed * 1000;
  Math.random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  Date.now = () => fakeNow;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  try {
    const initialSave = saveNewColony(state);
    activateAutopilot(state);
    state.speed = 5;

    let ticks = 0;
    let jobSamples = 0;
    let idleSamples = 0;
    let workSamples = 0;
    let autoPauses = 0;
    let invalidResourceTicks = 0;
    let invalidPawnTicks = 0;
    let maxKidJumpTiles = 0;
    const kidPrev = new Map<string, { x: number; y: number }>();

    const maxSimSec = targetDay * SECONDS_PER_DAY + 60;
    while (state.day < targetDay && state.gameTime < maxSimSec && !state.gameOver && !state.victory) {
      if (state.speed === 0 || decisionBlocks(state)) {
        autoPauses++;
        break;
      }
      stepSimulation(state, 0.1);
      ticks++;
      fakeNow += 100;

      if (ticks % 10 === 0) {
        if (
          Object.values(state.resources).some((v) => !Number.isFinite(v) || v < -0.01)
        ) {
          invalidResourceTicks++;
        }
        for (const p of state.pawns) {
          if (p.faction !== 'colony' || p.dead) continue;
          if (![p.x, p.y, p.hp, p.mood, p.food].every(Number.isFinite)) {
            invalidPawnTicks++;
          }
          jobSamples++;
          const jt = p.job?.type ?? 'idle';
          if (jt === 'idle') idleSamples++;
          else workSamples++;
        }
        const liveExp = (state as unknown as {
          livingExpansion?: { dynasty?: { p?: { ch?: Array<{ id?: string; i?: string; x?: number; y?: number }> } } };
        }).livingExpansion;
        const kids = liveExp?.dynasty?.p?.ch ?? [];
        if (Array.isArray(kids)) {
          for (const k of kids) {
            const id = k.id ?? k.i;
            if (id && Number.isFinite(k.x) && Number.isFinite(k.y)) {
              const prev = kidPrev.get(id);
              if (prev) {
                const jump = Math.hypot((k.x as number) - prev.x, (k.y as number) - prev.y);
                if (jump > maxKidJumpTiles) maxKidJumpTiles = jump;
              }
              kidPrev.set(id, { x: k.x as number, y: k.y as number });
            }
          }
        }
      }
    }

    let totalStructs = 0;
    let stockpileTiles = 0;
    let cropTiles = 0;
    for (const row of state.tiles) {
      for (const t of row) {
        if (t.structure) totalStructs++;
        if (t.zone === 'stockpile') stockpileTiles++;
        if (t.zone === 'grow' || t.crop) cropTiles++;
      }
    }
    const shelter = getShelterStatus(state);
    const finalSaveOk = saveGameState(state);
    const reloaded = finalSaveOk ? loadSaveSlot(state.colonyId) : null;
    const reloadAlive = reloaded
      ? reloaded.pawns.filter((p) => p.faction === 'colony' && !p.dead).length
      : 0;

    return {
      label,
      day: state.day,
      alive: state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length,
      totalStructs,
      enclosedRooms: shelter.enclosedRooms,
      stockpileTiles,
      cropTiles,
      idlePct: jobSamples > 0 ? Math.round((idleSamples / jobSamples) * 1000) / 10 : 0,
      workSamples,
      maxKidJumpTiles: Math.round(maxKidJumpTiles * 100) / 100,
      autoPauses,
      invalidResourceTicks,
      invalidPawnTicks,
      saveOk: initialSave.ok && finalSaveOk && Boolean(reloaded),
      reloadAlive,
    };
  } finally {
    Math.random = origRandom;
    Date.now = origNow;
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

export async function runWave55MultiBiomeStressBenchTests(): Promise<Wave55MultiBiomeStressBenchReport> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) failures.push(msg);
  };

  // 1. Multi-biome untouched Autopilot Day-6 survival, work cadence & save integrity (Temperate, Tundra, Desert)
  const biomeRuns: Array<{ biome: BiomeType; seed: number }> = [
    { biome: 'temperate', seed: 155401 },
    { biome: 'tundra', seed: 155402 },
    { biome: 'desert', seed: 155403 },
  ];

  const biomeMetrics: BenchmarkMetrics[] = [];
  for (const run of biomeRuns) {
    const s = createInitialGameState(
      `Wave55-${run.biome}`,
      run.biome,
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      run.seed
    );
    const m = runAutopilotWindow(run.biome, s, 6, run.seed);
    biomeMetrics.push(m);

    check(m.day >= 6, `${run.biome}: must reach Day 6 cleanly in Autopilot (got Day ${m.day})`);
    check(m.alive >= 2, `${run.biome}: colony must stay alive through Day 6 (alive=${m.alive})`);
    check(m.autoPauses === 0, `${run.biome}: hands-free Autopilot must never auto-pause (got ${m.autoPauses})`);
    check(
      handsFreeActive(s),
      `${run.biome}: Autopilot hands-free mandate must remain active through Day 6`
    );
    check(
      m.invalidResourceTicks === 0,
      `${run.biome}: zero NaN/negative resource ticks (got ${m.invalidResourceTicks})`
    );
    check(
      m.invalidPawnTicks === 0,
      `${run.biome}: zero NaN/invalid pawn ticks (got ${m.invalidPawnTicks})`
    );
    check(
      m.totalStructs >= 12,
      `${run.biome}: Autopilot must build real infrastructure by Day 6 (structs=${m.totalStructs})`
    );
    check(
      m.stockpileTiles >= 8,
      `${run.biome}: Autopilot must organize stockpile zones (stockpileTiles=${m.stockpileTiles})`
    );
    check(
      m.workSamples >= 20 && m.idlePct < 35,
      `${run.biome}: colonists must stay actively working without stalling (idlePct=${m.idlePct}%, workSamples=${m.workSamples})`
    );
    check(
      m.maxKidJumpTiles <= 4.5,
      `${run.biome}: children must walk smoothly without teleporting (maxJump=${m.maxKidJumpTiles})`
    );
    check(
      m.saveOk && m.reloadAlive === m.alive,
      `${run.biome}: save/load roundtrip must preserve living colonists (saveOk=${m.saveOk}, reloadAlive=${m.reloadAlive}/${m.alive})`
    );
  }

  // 2. World #2 Playable Exoplanet Autopilot Continuity (Verdant Gaia-IV & Archon Prime)
  const exoRuns: Array<{ id: ExoplanetId; seed: number }> = [
    { id: 'verdant_gaia', seed: 155501 },
    { id: 'archon_relic_world', seed: 155502 },
  ];
  const exoMetrics: BenchmarkMetrics[] = [];
  for (const exo of exoRuns) {
    const s = createExoplanetNewWorldState(
      {
        exoplanetId: exo.id,
        seed: exo.seed,
        worldNumber: 2,
        originWorldNumber: 1,
        originColonyName: 'Origin Hearth',
        dynastyName: 'Starborn Vanguard',
        vesselMode: 'starship',
        heirloomFounders: [
          { id: 'f1', name: 'Elena Vance', dynastyRole: 'Founder', generation: 2, specialty: 'builder' },
          { id: 'f2', name: 'Marcus Cole', dynastyRole: 'Heir', generation: 2, specialty: 'researcher' },
          { id: 'f3', name: 'Sora Takahashi', dynastyRole: 'Pioneer', generation: 2, specialty: 'doctor' },
        ],
        carriedAndroids: [],
        carriedBooks: ['Frontier Metallurgy'],
        carriedAlienBlueprints: ['xeno_lab'],
        legacyPrestige: 140,
      },
      { difficulty: 'chill' }
    );
    const m = runAutopilotWindow(exo.id, s, 5, exo.seed);
    exoMetrics.push(m);

    check(m.day >= 5, `${exo.id}: World #2 Exoplanet must reach Day 5 cleanly (got Day ${m.day})`);
    check(m.alive >= 2, `${exo.id}: Exoplanet founders must survive Day 5 (alive=${m.alive})`);
    check(m.autoPauses === 0, `${exo.id}: Exoplanet Autopilot must have 0 auto-pauses`);
    check(m.invalidResourceTicks === 0, `${exo.id}: Exoplanet must have 0 invalid resource ticks`);
    check(m.invalidPawnTicks === 0, `${exo.id}: Exoplanet must have 0 invalid pawn ticks`);
    check(m.totalStructs >= 10, `${exo.id}: Exoplanet must construct real colony buildings (${m.totalStructs})`);
    check(m.idlePct < 35, `${exo.id}: Exoplanet colonists must work actively (idlePct=${m.idlePct}%)`);
    check(
      m.saveOk && m.reloadAlive === m.alive,
      `${exo.id}: Exoplanet save/load roundtrip must preserve founders (${m.reloadAlive}/${m.alive})`
    );
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `3 biomes (${biomeMetrics.map((m) => `${m.label}:d${m.day}/s${m.totalStructs}/idle${m.idlePct}%`).join(', ')}) + 2 Exoplanets (${exoMetrics.map((m) => `${m.label}:d${m.day}/s${m.totalStructs}`).join(', ')}) verified with 0 flags & lossless save roundtrip`
    : `Wave 55 multi-biome stress bench failed (${failures.length}): ${failures.slice(0, 4).join(' | ')}`;

  return { passed, assertions, summary };
}
