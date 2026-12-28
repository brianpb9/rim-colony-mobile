import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_SEASONAL_ATMOSPHERE_MOTES,
  computeFestivalGarlandSpans,
  computeNightDarkness,
  computeNightLightingMetrics,
  computeSeasonalAtmosphereMotes,
  renderGame,
  resolveRaiderCommanderId,
} from '../src/game/renderer';
import { SoundManager, WAVE16_FRONTIER_SFX, type SfxType } from '../src/game/sound';
import {
  isColonyFestivalDay,
  triggerColonyFestival,
} from '../src/game/social/civicPolitics16';
import type { GameState, Pawn, SeasonType, StructureType } from '../src/game/types';

function makeAtmosphereVillage(seed = 160416): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Hearth Watch',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  state.groundItems = [];
  state.crashPods = [];
  state.projectiles = [];
  state.particles = [];
  state.decals = [];
  state.relationships = {};
  state.screenShake = 0;
  state.gameTime = 216.5;
  state.day = 14;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.resources.meal = 48;
  state.resources.silver = 180;

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];
  for (let i = 0; i < 4; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w16_col_${i + 1}`,
      name: `Settler ${i + 1}`,
      faction: 'colony',
      x: 13.5 + i * 1.4,
      y: 13.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 82,
      mood: 84,
      targetMood: 84,
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      familyIds: [],
      awayOnExpeditionId: null,
      speechBubble: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      thoughts: [],
    });
  }

  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType) {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  let drawCalls = 0;
  let radialGradients = 0;
  let quadraticCurves = 0;
  let currentFillStyle = '';
  let currentStrokeStyle = '';

  const record = (name: string, args: unknown[]) => {
    drawCalls++;
    const formatted: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) {
          nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
        }
        formatted.push(v.toFixed(3));
      } else if (typeof v === 'string') {
        formatted.push(v);
      }
    }
    opTrace.push(`${name}(${formatted.join(',')})`);
  };

  const gradient = () => ({ addColorStop() {} });
  const target: Record<string, unknown> = {
    createLinearGradient: (...args: unknown[]) => {
      record('createLinearGradient', args);
      return gradient();
    },
    createRadialGradient: (...args: unknown[]) => {
      radialGradients++;
      record('createRadialGradient', args);
      return gradient();
    },
    measureText: (text: string) => ({ width: String(text).length * 5.8 }),
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => record('scale', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fillText: (...args: unknown[]) => record('fillText', args),
    strokeText: (...args: unknown[]) => record('strokeText', args),
    fill: () => {
      if (currentFillStyle) fillStylesUsed.add(currentFillStyle);
      record('fill', []);
    },
    stroke: () => {
      if (currentStrokeStyle) strokeStylesUsed.add(currentStrokeStyle);
      record('stroke', []);
    },
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => {
      if (key === 'fillStyle') return currentFillStyle;
      if (key === 'strokeStyle') return currentStrokeStyle;
      return key in obj ? obj[key as string] : () => {};
    },
    set: (_obj, key, value) => {
      if (key === 'fillStyle' && typeof value === 'string') {
        currentFillStyle = value;
        fillStylesUsed.add(value);
      } else if (key === 'strokeStyle' && typeof value === 'string') {
        currentStrokeStyle = value;
        strokeStylesUsed.add(value);
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    nonFiniteCalls,
    opTrace,
    fillStylesUsed,
    strokeStylesUsed,
    getDrawCalls: () => drawCalls,
    getRadialGradients: () => radialGradients,
    getQuadraticCurves: () => quadraticCurves,
  };
}

export async function runWave16AtmosphereAudioTests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave16AtmosphereAudio failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. Headless / SSR SoundManager Safety (0 uncaught throws without window)
  // =========================================================================
  {
    const headlessSound = new SoundManager();
    check(!headlessSound.isAudioRunning(), 'headless SoundManager reports not running');
    check(headlessSound.ensureAudioAlive(false) === false, 'headless ensureAudioAlive(false) returns false cleanly');
    check(headlessSound.ensureAudioAlive(true) === false, 'headless ensureAudioAlive(true) returns false cleanly');
    check(headlessSound.unlock() === false, 'headless unlock() returns false cleanly');
    check(headlessSound.repairAudio('festival_toast') === false, 'headless repairAudio() returns false cleanly');
    for (const cue of WAVE16_FRONTIER_SFX) {
      headlessSound.play(cue);
    }
    check(WAVE16_FRONTIER_SFX.length === 5, 'WAVE16_FRONTIER_SFX exposes all 5 new frontier cues');
    const expectedCues: SfxType[] = [
      'festival_toast',
      'tavern_lute',
      'forge_clink',
      'family_chime',
      'raider_horn',
    ];
    for (const cue of expectedCues) {
      check(WAVE16_FRONTIER_SFX.includes(cue), `WAVE16_FRONTIER_SFX includes "${cue}"`);
    }
  }

  // =========================================================================
  // 2. WebAudio Synthesis for All 5 Frontier Cues + Mobile/iOS Recovery
  // =========================================================================
  {
    const savedGlobals = new Map<string, PropertyDescriptor | undefined>();
    const mockAudioSession = { type: 'ambient' };
    const contexts: MockAudioCtx[] = [];
    let fetchCalls = 0;
    let throwNextResume = false;
    let nextTimerId = 1;

    class MockParam {
      value = 1;
      cancelScheduledValues() {}
      setValueAtTime(v: number) {
        this.value = v;
      }
      setTargetAtTime(v: number) {
        this.value = v;
      }
      linearRampToValueAtTime(v: number) {
        this.value = v;
      }
      exponentialRampToValueAtTime(v: number) {
        this.value = v;
      }
    }

    class MockNode {
      type = 'sine';
      gain = new MockParam();
      frequency = new MockParam();
      Q = new MockParam();
      playbackRate = new MockParam();
      threshold = new MockParam();
      knee = new MockParam();
      ratio = new MockParam();
      attack = new MockParam();
      release = new MockParam();
      started = false;
      stopped = false;
      loop = false;
      connect(dest: MockNode) {
        return dest;
      }
      disconnect() {}
      start() {
        this.started = true;
      }
      stop() {
        this.stopped = true;
      }
    }

    class MockAudioCtx {
      state: 'suspended' | 'interrupted' | 'running' | 'closed' = 'suspended';
      currentTime = 1.0;
      sampleRate = 8000;
      destination = new MockNode();
      tones: MockNode[] = [];
      buffers: MockNode[] = [];
      resumeCalls = 0;
      suspendCalls = 0;
      onstatechange?: () => void;

      constructor() {
        contexts.push(this);
      }
      createGain() {
        return new MockNode();
      }
      createDynamicsCompressor() {
        return new MockNode();
      }
      createBiquadFilter() {
        return new MockNode();
      }
      createBuffer(_ch: number, n: number) {
        return { getChannelData: () => new Float32Array(n) };
      }
      createBufferSource() {
        const b = new MockNode();
        this.buffers.push(b);
        return b;
      }
      createOscillator() {
        const o = new MockNode();
        this.tones.push(o);
        return o;
      }
      async close() {
        this.state = 'closed';
      }
      async suspend() {
        this.suspendCalls++;
        this.state = 'suspended';
      }
      resume() {
        this.resumeCalls++;
        if (throwNextResume) {
          throwNextResume = false;
          throw new Error('Transient iOS WebKit audio daemon error');
        }
        return Promise.resolve().then(() => {
          this.state = 'running';
          this.currentTime += 0.05;
          this.onstatechange?.();
        });
      }
    }

    const storage = new Map<string, string>();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const win = Object.assign(new EventTarget(), {
      AudioContext: MockAudioCtx,
      localStorage: {
        setItem: (k: string, v: string) => storage.set(k, v),
        getItem: (k: string) => storage.get(k) ?? null,
      },
      fetch: () => {
        fetchCalls++;
        return Promise.resolve({ ok: false });
      },
      setTimeout: (_fn: () => void) => nextTimerId++,
      clearTimeout: () => {},
      setInterval: (_fn: () => void) => nextTimerId++,
      clearInterval: () => {},
    });

    const overrides: Record<string, unknown> = {
      window: win,
      document: doc,
      AudioContext: MockAudioCtx,
      localStorage: win.localStorage,
      navigator: { audioSession: mockAudioSession },
    };

    try {
      for (const [key, val] of Object.entries(overrides)) {
        savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, { value: val, configurable: true, writable: true });
      }

      const mgr = new SoundManager();
      mgr.setMusicMuted(true);
      check(contexts.length === 0, 'SoundManager defers AudioContext until user gesture');

      // Unlock via user tap/click
      win.dispatchEvent(new Event('click'));
      for (let i = 0; i < 6; i++) await Promise.resolve();
      check(contexts.length === 1, 'User gesture creates AudioContext');
      const ctx = contexts[0];
      check(ctx.state === 'running' && mgr.isAudioRunning(), 'AudioContext is running after gesture');
      check(mockAudioSession.type === 'playback', 'iOS audioSession switches to playback on unlock');

      // Reset fetch counter after FrontierAudio init so we verify all 5 new cues do 0 external fetches
      fetchCalls = 0;

      // Play each of the 5 new procedural frontier cues and confirm WebAudio oscillators fire cleanly
      for (const cue of WAVE16_FRONTIER_SFX) {
        const before = ctx.tones.length;
        mgr.play(cue);
        const created = ctx.tones.length - before;
        check(
          created >= 3 && ctx.tones.slice(before).every((o) => o.started),
          `Procedural cue "${cue}" synthesizes warm WebAudio voices (created=${created})`
        );
      }
      check(fetchCalls === 0, `Wave 16 procedural cues require 0 external audio fetches (got ${fetchCalls})`);

      // Muted state suppresses all 5 cues cleanly
      mgr.setMuted(true);
      const tonesBeforeMuted = ctx.tones.length;
      for (const cue of WAVE16_FRONTIER_SFX) {
        mgr.play(cue);
      }
      check(ctx.tones.length === tonesBeforeMuted, 'Muted SoundManager produces 0 oscillators for all 5 cues');

      // Unmute and recover via gesture
      mgr.setMuted(false);
      for (let i = 0; i < 6; i++) await Promise.resolve();
      check(mgr.isAudioRunning(), 'Unmuting restores running audio cleanly');

      // Simulate iOS Safari mid-session OS interruption (`state = 'interrupted'`)
      ctx.state = 'interrupted';
      ctx.onstatechange?.();
      for (let i = 0; i < 6; i++) await Promise.resolve();
      check(
        ctx.state === 'running' && mgr.isAudioRunning(),
        'SoundManager auto-recovers from iOS "interrupted" state via onstatechange'
      );

      // Simulate mobile app background -> visibilitychange hidden -> visible return
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 4; i++) await Promise.resolve();
      check(ctx.state === 'suspended', 'Background visibilitychange suspends AudioContext');

      doc.hidden = false;
      doc.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 6; i++) await Promise.resolve();
      check(
        ctx.state === 'running' && mgr.isAudioRunning(),
        'Returning from background via visibilitychange auto-resumes AudioContext'
      );

      // Simulate synchronous resume() throw + subsequent user tap recovery
      ctx.state = 'suspended';
      throwNextResume = true;
      const syncRecover = mgr.ensureAudioAlive(false);
      check(syncRecover === false, 'ensureAudioAlive catches synchronous resume() throw without throwing');
      win.dispatchEvent(new Event('pointerdown'));
      for (let i = 0; i < 6; i++) await Promise.resolve();
      check(
        ctx.state === 'running' && mgr.isAudioRunning(),
        'Subsequent user gesture recovers AudioContext cleanly after transient resume error'
      );

      // Clean mute teardown
      mgr.setMuted(true);
    } finally {
      for (const [key, desc] of savedGlobals) {
        if (desc) Object.defineProperty(globalThis, key, desc);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  }

  // =========================================================================
  // 3. Renderer: Active Festival Garlands (Bunting + Glowing Amber Lanterns)
  // =========================================================================
  {
    const s = makeAtmosphereVillage(16101);
    putStruct(s, 13, 12, 'campfire');
    putStruct(s, 17, 12, 'tavern_bar');
    putStruct(s, 15, 14, 'table');
    markGridDirty(s);

    check(!isColonyFestivalDay(s), 'Colony starts with no active festival');
    check(
      computeFestivalGarlandSpans(s).length === 0,
      'computeFestivalGarlandSpans returns 0 spans when no festival is active'
    );

    const cam = { x: 15 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.2 };
    s.hour = 13;
    s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: true };
    const noFestRec = createRecordingCanvasContext();
    renderGame(noFestRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
    const noFestNightLights = computeNightLightingMetrics(s, true, s.gameTime).warmLightCount;

    // Trigger an active colony festival
    const festRes = triggerColonyFestival(s, 'harvest_feast');
    check(festRes.ok && isColonyFestivalDay(s), 'triggerColonyFestival activates festival day');
    const spans = computeFestivalGarlandSpans(s);
    check(spans.length >= 1, `Active festival produces overhead garland spans (count=${spans.length})`);
    for (const sp of spans) {
      check(
        Number.isFinite(sp.x0) &&
          Number.isFinite(sp.y0) &&
          Number.isFinite(sp.x1) &&
          Number.isFinite(sp.y1) &&
          sp.flagCount >= 5 &&
          sp.lanternCount >= 2,
        'Each festival garland span has valid finite coordinates, bunting flags, and lanterns'
      );
    }

    const festRec = createRecordingCanvasContext();
    renderGame(festRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
    check(festRec.nonFiniteCalls.length === 0, 'Active festival render emits 0 NaN/Infinity calls');
    check(
      festRec.getQuadraticCurves() > noFestRec.getQuadraticCurves(),
      `Festival garland adds catenary bunting curves (${festRec.getQuadraticCurves()} > ${noFestRec.getQuadraticCurves()})`
    );
    check(
      festRec.getRadialGradients() > noFestRec.getRadialGradients(),
      `Festival garland adds warm glowing amber lantern halos (${festRec.getRadialGradients()} > ${noFestRec.getRadialGradients()})`
    );
    check(
      festRec.fillStylesUsed.has('#0d9488') && festRec.fillStylesUsed.has('#fbbf24'),
      'Festival bunting flags and amber lantern globes render with warm frontier festival palette'
    );
    const festNightLights = computeNightLightingMetrics(s, true, s.gameTime).warmLightCount;
    check(
      festNightLights > noFestNightLights,
      `Active festival garlands add warm night lantern pools (${festNightLights} > ${noFestNightLights})`
    );
  }

  // =========================================================================
  // 4. Renderer: Subtle Deterministic Seasonal Atmosphere Motes (All 4 Seasons)
  // =========================================================================
  {
    const s = makeAtmosphereVillage(16202);
    const seasons: Array<{ season: SeasonType; hour: number; expectedKind: string }> = [
      { season: 'spring', hour: 13, expectedKind: 'spring_pollen' },
      { season: 'summer', hour: 20, expectedKind: 'summer_firefly' },
      { season: 'autumn', hour: 14, expectedKind: 'autumn_leaf' },
      { season: 'winter', hour: 11, expectedKind: 'winter_snow' },
    ];

    // Summer daytime has no fireflies (twilight/night only)
    s.season = 'summer';
    s.hour = 13;
    const summerDayMotes = computeSeasonalAtmosphereMotes(
      s,
      840,
      560,
      computeNightDarkness(s),
      s.gameTime,
      false,
      false
    );
    check(summerDayMotes.length === 0, 'Summer midday emits 0 fireflies (twilight/night gated)');

    for (const sc of seasons) {
      s.season = sc.season;
      s.hour = sc.hour;
      const darkness = computeNightDarkness(s);
      const motesT1 = computeSeasonalAtmosphereMotes(s, 840, 560, darkness, 100.0, false, false);
      const motesT1Repeat = computeSeasonalAtmosphereMotes(s, 840, 560, darkness, 100.0, false, false);
      const motesT2 = computeSeasonalAtmosphereMotes(s, 840, 560, darkness, 103.5, false, false);

      check(
        motesT1.length > 0 && motesT1.length <= MAX_SEASONAL_ATMOSPHERE_MOTES,
        `Season "${sc.season}" produces subtle bounded motes (count=${motesT1.length} <= ${MAX_SEASONAL_ATMOSPHERE_MOTES})`
      );
      check(
        motesT1.every(
          (m) =>
            m.kind === sc.expectedKind &&
            Number.isFinite(m.x) &&
            Number.isFinite(m.y) &&
            Number.isFinite(m.size) &&
            Number.isFinite(m.alpha) &&
            Number.isFinite(m.rotation)
        ),
        `Season "${sc.season}" motes match kind "${sc.expectedKind}" with all finite values`
      );
      check(
        JSON.stringify(motesT1) === JSON.stringify(motesT1Repeat),
        `Season "${sc.season}" motes are strictly deterministic for identical gameTime`
      );
      check(
        motesT1[0].x !== motesT2[0].x || motesT1[0].y !== motesT2[0].y,
        `Season "${sc.season}" motes drift smoothly as gameTime advances`
      );
    }

    // lowPerf cleanly disables seasonal motes
    s.season = 'autumn';
    s.hour = 14;
    check(
      computeSeasonalAtmosphereMotes(s, 840, 560, 0, s.gameTime, false, true).length === 0,
      'lowPerf disables seasonal atmosphere motes cleanly'
    );
  }

  // =========================================================================
  // 5. Renderer: Raider Commander Tactical Crimson Pennant & Chevron
  // =========================================================================
  {
    const s = makeAtmosphereVillage(16303);
    check(resolveRaiderCommanderId(s) === null, 'No Raider Commander when no hostile raiders exist');

    const cam = { x: 15 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.1 };
    const peacefulRec = createRecordingCanvasContext();
    renderGame(peacefulRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

    // Spawn a 3-raider wave with one high-HP Raider Commander
    const basePawn = s.pawns[0];
    const raiderFlank: Pawn = {
      ...structuredClone(basePawn),
      id: 'raider_flank_1',
      name: 'Rust Fang',
      faction: 'raider',
      x: 14.0,
      y: 12.2,
      hp: 95,
      maxHp: 100,
      downed: false,
      dead: false,
    };
    const raiderBoss: Pawn = {
      ...structuredClone(basePawn),
      id: 'raider_cmd_boss',
      name: 'Warchief Vex',
      faction: 'raider',
      x: 15.2,
      y: 12.4,
      hp: 165,
      maxHp: 165,
      downed: false,
      dead: false,
    };
    const raiderScout: Pawn = {
      ...structuredClone(basePawn),
      id: 'raider_scout_2',
      name: 'Ash Runner',
      faction: 'raider',
      x: 16.4,
      y: 12.6,
      hp: 110,
      maxHp: 110,
      downed: false,
      dead: false,
    };
    s.pawns.push(raiderFlank, raiderBoss, raiderScout);

    check(
      resolveRaiderCommanderId(s) === 'raider_cmd_boss',
      'resolveRaiderCommanderId selects highest-HP standing hostile raider'
    );

    const raidRec = createRecordingCanvasContext();
    renderGame(raidRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
    check(raidRec.nonFiniteCalls.length === 0, 'Active raid render emits 0 NaN/Infinity calls');
    check(
      raidRec.fillStylesUsed.has('#dc2626') &&
        raidRec.fillStylesUsed.has('#ef4444') &&
        raidRec.strokeStylesUsed.has('#450a0a') &&
        raidRec.strokeStylesUsed.has('#fbbf24'),
      'Raider Commander renders sharp crimson frontier pennant and gold-trimmed tactical chevron'
    );

    // Equal HP tie-break picks first standing hostile raider deterministically
    raiderBoss.downed = true;
    raiderFlank.hp = 100;
    raiderFlank.maxHp = 100;
    raiderScout.hp = 100;
    raiderScout.maxHp = 100;
    check(
      resolveRaiderCommanderId(s) === 'raider_flank_1',
      'When boss is downed and remaining raiders tie on HP, first standing hostile raider becomes commander'
    );

    // All raiders downed/dead -> null
    raiderFlank.downed = true;
    raiderScout.dead = true;
    check(
      resolveRaiderCommanderId(s) === null,
      'resolveRaiderCommanderId returns null when all raiders are downed or dead'
    );
  }

  // =========================================================================
  // 6. Strict 0 Math.random(), 0 NaN, and Byte-for-Byte Deterministic Parity
  // =========================================================================
  {
    const s = makeAtmosphereVillage(16404);
    putStruct(s, 13, 12, 'campfire');
    putStruct(s, 17, 12, 'tavern_bar');
    markGridDirty(s);
    triggerColonyFestival(s, 'harvest_feast');

    s.pawns.push({
      ...structuredClone(s.pawns[0]),
      id: 'raider_parity_cmd',
      name: 'Iron Captain',
      faction: 'raider',
      x: 15.5,
      y: 13.0,
      hp: 150,
      maxHp: 150,
      downed: false,
      dead: false,
    });

    const origRandom = Math.random;
    const origNow = performance.now.bind(performance);
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 16 render loops');
    };
    performance.now = () => 42424.0;

    try {
      const cam = { x: 15 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.25 };
      const scenarios: Array<{ season: SeasonType; hour: number; reducedMotion: boolean }> = [
        { season: 'spring', hour: 13, reducedMotion: false },
        { season: 'summer', hour: 21, reducedMotion: false },
        { season: 'autumn', hour: 15, reducedMotion: false },
        { season: 'winter', hour: 11, reducedMotion: false },
        { season: 'winter', hour: 22, reducedMotion: true },
      ];

      for (const sc of scenarios) {
        s.season = sc.season;
        s.hour = sc.hour;
        s.hudPrefs = { reducedMotion: sc.reducedMotion, lowPerf: false, noShake: true };
        s.screenShake = 0;

        const r1 = createRecordingCanvasContext();
        const r2 = createRecordingCanvasContext();
        renderGame(r1.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
        renderGame(r2.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

        check(
          r1.nonFiniteCalls.length === 0 && r2.nonFiniteCalls.length === 0,
          `Parity(${sc.season}, h=${sc.hour}, rm=${sc.reducedMotion}): 0 NaN/Infinity calls`
        );
        check(
          r1.opTrace.length === r2.opTrace.length && r1.opTrace.join('|') === r2.opTrace.join('|'),
          `Parity(${sc.season}, h=${sc.hour}, rm=${sc.reducedMotion}): byte-for-byte identical canvas stream (${r1.opTrace.length} ops)`
        );
      }
    } finally {
      Math.random = origRandom;
      performance.now = origNow;
    }

    check(randomCalls === 0, `0 Math.random() calls invoked across all Wave 16 renders (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 16 Living Frontier Soundscape, Festival Garlands, Seasonal Particles & Raider Banners: 5 procedural WebAudio cues + mobile/iOS suspended/interrupted/headless recovery, overhead festival bunting & amber lantern garlands, deterministic <=18 seasonal motes across all 4 seasons, Raider Commander crimson pennant/chevron, 0 NaN, 0 Math.random(), and byte-for-byte render parity',
  };
}
