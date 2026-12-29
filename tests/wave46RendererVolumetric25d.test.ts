import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE43_CHILD_GROWTH_STAGES,
  WAVE46_CHILD_ACTIVITY_KINDS,
  computeLivingChildMotion25d,
  drawChildSchoolingSprite25d,
  drawDefenseMortar25d,
  drawDefenseTurret25d,
  drawLiveDynastyInnovFx,
  drawLivestockSprite,
  drawSandbagBarricade25d,
  drawSpikeTrapOrIed25d,
  drawVolumetricCrop25d,
  drawVolumetricTable25d,
  drawVolumetricWildAnimal25d,
  renderGame,
  resolveLiveDynastyInnovVisual,
} from '../src/game/renderer';
import type { GameState, Pawn } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  texts: string[];
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  const texts: string[] = [];
  let nanCount = 0;
  let saveCount = 0;
  let restoreCount = 0;

  let currentFill: unknown = '#000000';
  let currentStroke: unknown = '#000000';
  let currentLineWidth = 1;
  let currentAlpha = 1;

  const fmtArg = (a: unknown): string => {
    if (typeof a === 'number') {
      if (!Number.isFinite(a)) {
        nanCount++;
        return 'NaN';
      }
      return a.toFixed(3);
    }
    if (typeof a === 'string') return a;
    if (Array.isArray(a)) return `[${a.map(fmtArg).join(',')}]`;
    return String(a);
  };

  const record = (name: string, args: unknown[]) => {
    ops.push(`${name}(${args.map(fmtArg).join(',')})`);
  };

  const makeGrad = (kind: string, args: unknown[]) => {
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) nanCount++;
        record('stop', [offset, color]);
      },
    };
  };

  const ctxObj: Record<string, unknown> = {
    canvas: { width: 960, height: 640 },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v: unknown) {
      currentFill = v;
      if (typeof v === 'string') {
        fillStyles.add(v.toLowerCase());
        ops.push(`fillStyle=${v}`);
      } else {
        ops.push('fillStyle=[grad]');
      }
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v: unknown) {
      currentStroke = v;
      if (typeof v === 'string') {
        strokeStyles.add(v.toLowerCase());
        ops.push(`strokeStyle=${v}`);
      } else {
        ops.push('strokeStyle=[grad]');
      }
    },
    get lineWidth() {
      return currentLineWidth;
    },
    set lineWidth(v: number) {
      if (!Number.isFinite(v)) nanCount++;
      currentLineWidth = v;
      ops.push(`lineWidth=${fmtArg(v)}`);
    },
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(v: number) {
      if (!Number.isFinite(v)) nanCount++;
      currentAlpha = v;
      ops.push(`globalAlpha=${fmtArg(v)}`);
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: () => {
      saveCount++;
      ops.push('save');
    },
    restore: () => {
      restoreCount++;
      ops.push('restore');
    },
    translate: (...a: unknown[]) => record('translate', a),
    scale: (...a: unknown[]) => record('scale', a),
    rotate: (...a: unknown[]) => record('rotate', a),
    setTransform: (...a: unknown[]) => record('setTransform', a),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: (...a: unknown[]) => record('moveTo', a),
    lineTo: (...a: unknown[]) => record('lineTo', a),
    quadraticCurveTo: (...a: unknown[]) => record('quadraticCurveTo', a),
    bezierCurveTo: (...a: unknown[]) => record('bezierCurveTo', a),
    arc: (...a: unknown[]) => record('arc', a),
    ellipse: (...a: unknown[]) => record('ellipse', a),
    rect: (...a: unknown[]) => record('rect', a),
    roundRect: (...a: unknown[]) => record('roundRect', a),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    clip: () => ops.push('clip'),
    clearRect: (...a: unknown[]) => record('clearRect', a),
    fillRect: (...a: unknown[]) => record('fillRect', a),
    strokeRect: (...a: unknown[]) => record('strokeRect', a),
    fillText: (text: string, ...a: unknown[]) => {
      texts.push(String(text));
      record('fillText', [text, ...a]);
    },
    strokeText: (text: string, ...a: unknown[]) => {
      texts.push(String(text));
      record('strokeText', [text, ...a]);
    },
    measureText: (text: string) => ({ width: String(text).length * 6.2 }),
    setLineDash: (...a: unknown[]) => record('setLineDash', a),
    drawImage: (...a: unknown[]) => record('drawImage', a),
    createLinearGradient: (...a: unknown[]) => makeGrad('createLinearGradient', a),
    createRadialGradient: (...a: unknown[]) => makeGrad('createRadialGradient', a),
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    ops,
    fillStyles,
    strokeStyles,
    texts,
    get nanCount() {
      return nanCount;
    },
    get saveCount() {
      return saveCount;
    },
    get restoreCount() {
      return restoreCount;
    },
  };
}

const SUITE_203_GUARDED = ['#e11d48', '#dc2626', '#4338ca'] as const;

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function makeTestState(seed = 4601): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  return createInitialGameState(
    'Frontier Haven',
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
}

function makeWildPawn(species: string, moving: boolean): Pawn {
  return {
    id: `wild-${species}`,
    name: species === 'wolf' ? 'Timber Wolf' : 'Frontier Stag',
    faction: 'animal',
    species,
    x: 12,
    y: 12,
    hp: 60,
    maxHp: 60,
    dead: false,
    downed: false,
    bobPhase: 1.85,
    facingX: 1,
    path: moving ? [{ x: 13, y: 12 }] : [],
    job: { type: 'idle', label: 'Roaming' },
  } as unknown as Pawn;
}

export function runWave46RendererVolumetric25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] ${label}`);
    }
  };

  // =========================================================================
  // 1. Living Moving 2.5D Children (roaming activities, 3D volume, age badge)
  // =========================================================================
  {
    const mA = computeLivingChildMotion25d(14, 14, 1.5, 0.2, 'child', 55, false);
    const mB = computeLivingChildMotion25d(14, 14, 4.2, 0.2, 'child', 55, false);
    const mC = computeLivingChildMotion25d(14, 14, 1.5, 0.2, 'child', 55, false);
    check(
      mA.worldX === mC.worldX && mA.worldY === mC.worldY && mA.activity === mC.activity,
      'computeLivingChildMotion25d is strictly deterministic'
    );
    check(
      Math.hypot(mA.worldX - mB.worldX, mA.worldY - mB.worldY) > 1.0,
      'Living children visibly roam over time rather than staying frozen'
    );

    const seenActivities = new Set<string>();
    for (let t = 0; t < 30; t += 1.5) {
      const m = computeLivingChildMotion25d(14, 14, t, 0, 'apprentice', 70, false);
      seenActivities.add(m.activity);
    }
    check(
      seenActivities.size === 4,
      `Living child cycles through all 4 activities (${Array.from(seenActivities).join(', ')})`
    );

    const rmA = computeLivingChildMotion25d(14, 14, 2.0, 0.5, 'child', 60, true);
    const rmB = computeLivingChildMotion25d(14, 14, 19.0, 0.5, 'child', 60, true);
    check(
      rmA.worldX === rmB.worldX && rmA.worldY === rmB.worldY && rmA.strideAmp === 0 && !rmA.isMoving,
      'computeLivingChildMotion25d honors reducedMotion invariance'
    );

    for (const act of WAVE46_CHILD_ACTIVITY_KINDS) {
      const full = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawChildSchoolingSprite25d(full.ctx, 260, 240, {
        stage: 'apprentice',
        schooling: 72,
        time: 5.5,
        activity: act,
        daysToAdult: 3,
        stridePhase: 2.1,
        facing: 1,
        lowPerf: false,
        reducedMotion: false,
      });
      drawChildSchoolingSprite25d(low.ctx, 260, 240, {
        stage: 'apprentice',
        schooling: 72,
        time: 5.5,
        activity: act,
        daysToAdult: 3,
        stridePhase: 2.1,
        facing: 1,
        lowPerf: true,
        reducedMotion: false,
      });
      check(
        full.ops.length > 35 && full.nanCount === 0 && full.saveCount === full.restoreCount && hasNoSuite203Hex(full),
        `Child 2.5D sprite (${act}) renders richly with 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
      check(
        low.ops.length < full.ops.length,
        `Child 2.5D sprite (${act}) culls secondary highlights in lowPerf (${low.ops.length} < ${full.ops.length})`
      );
      check(
        full.texts.some((txt) => txt.includes('Apprentice') && txt.includes('3d')),
        `Child 2.5D sprite (${act}) renders crisp age-stage + days-to-adult badge`
      );
    }

    for (const st of WAVE43_CHILD_GROWTH_STAGES) {
      const rec = createRecordingCanvas();
      drawChildSchoolingSprite25d(rec.ctx, 200, 200, {
        stage: st,
        schooling: 65,
        time: 3.1,
        activity: 'light_errands',
        daysToAdult: st === 'infant' ? 10 : st === 'child' ? 5 : st === 'apprentice' ? 2 : 1,
      });
      check(
        rec.nanCount === 0 && rec.saveCount === rec.restoreCount && rec.texts.length >= 1,
        `Child 2.5D sprite (${st}) emits age badge and balanced context`
      );
    }

    // End-to-end live dynasty child motion & daysToAdult resolution
    const state = makeTestState(4602);
    (state as unknown as Record<string, unknown>).dynastyInnov = {
      unlocked: true,
      children: [
        { id: 'kid-1', name: 'Mina', stage: 'child', schooling: 60, daysToAdult: 5, anchorX: 16, anchorY: 16 },
        { id: 'kid-2', name: 'Taro', stage: 'apprentice', schooling: 82, daysToAdult: 2, anchorX: 18, anchorY: 16 },
      ],
    };
    const resolved = resolveLiveDynastyInnovVisual(state);
    check(
      resolved !== null && resolved.children.length === 2 && resolved.children[0].daysToAdult === 5,
      'resolveLiveDynastyInnovVisual resolves daysToAdult for living children'
    );
    const fxA = createRecordingCanvas();
    const fxB = createRecordingCanvas();
    drawLiveDynastyInnovFx(fxA.ctx, state, 0, 36, 0, 36, 2.0, false, false);
    drawLiveDynastyInnovFx(fxB.ctx, state, 0, 36, 0, 36, 5.2, false, false);
    check(
      fxA.ops.length > 80 && fxA.ops.join('|') !== fxB.ops.join('|') && fxA.nanCount === 0,
      'drawLiveDynastyInnovFx animates living moving 2.5D children across frames'
    );
  }

  // =========================================================================
  // 2. 2.5D Sandbags & Barricades
  // =========================================================================
  {
    for (const variant of ['sandbag', 'barricade'] as const) {
      const fullA = createRecordingCanvas();
      const fullB = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawSandbagBarricade25d(fullA.ctx, 120, 120, { variant, lowPerf: false, seed: 0.42 });
      drawSandbagBarricade25d(fullB.ctx, 120, 120, { variant, lowPerf: false, seed: 0.42 });
      drawSandbagBarricade25d(low.ctx, 120, 120, { variant, lowPerf: true, seed: 0.42 });
      check(
        fullA.ops.length > 40 && fullA.ops.join('|') === fullB.ops.join('|'),
        `drawSandbagBarricade25d (${variant}) renders deterministically (${fullA.ops.length} ops)`
      );
      check(
        fullA.nanCount === 0 && fullA.saveCount === fullA.restoreCount && hasNoSuite203Hex(fullA),
        `drawSandbagBarricade25d (${variant}) has 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
      check(
        low.ops.length < fullA.ops.length,
        `drawSandbagBarricade25d (${variant}) culls fine weave/rivet ticks in lowPerf (${low.ops.length} < ${fullA.ops.length})`
      );
    }
    const nanRec = createRecordingCanvas();
    drawSandbagBarricade25d(nanRec.ctx, Number.NaN, 120);
    check(nanRec.ops.length === 0 && nanRec.nanCount === 0, 'drawSandbagBarricade25d guards NaN coords');
  }

  // =========================================================================
  // 3. 2.5D Spike Traps & IEDs
  // =========================================================================
  {
    for (const variant of ['spike_trap', 'ied'] as const) {
      const full = createRecordingCanvas();
      const low = createRecordingCanvas();
      const rmA = createRecordingCanvas();
      const rmB = createRecordingCanvas();
      drawSpikeTrapOrIed25d(full.ctx, 160, 160, { variant, time: 3.4, lowPerf: false, reducedMotion: false });
      drawSpikeTrapOrIed25d(low.ctx, 160, 160, { variant, time: 3.4, lowPerf: true, reducedMotion: false });
      drawSpikeTrapOrIed25d(rmA.ctx, 160, 160, { variant, time: 1.0, lowPerf: false, reducedMotion: true });
      drawSpikeTrapOrIed25d(rmB.ctx, 160, 160, { variant, time: 14.0, lowPerf: false, reducedMotion: true });
      check(
        full.ops.length > 45 && full.nanCount === 0 && full.saveCount === full.restoreCount && hasNoSuite203Hex(full),
        `drawSpikeTrapOrIed25d (${variant}) renders 2.5D recessed pit & spikes/IED with 0 NaN & 0 Suite 203 hexes`
      );
      check(
        low.ops.length < full.ops.length,
        `drawSpikeTrapOrIed25d (${variant}) culls secondary detail in lowPerf (${low.ops.length} < ${full.ops.length})`
      );
      check(
        rmA.ops.join('|') === rmB.ops.join('|'),
        `drawSpikeTrapOrIed25d (${variant}) honors reducedMotion invariance`
      );
    }
    const nanRec = createRecordingCanvas();
    drawSpikeTrapOrIed25d(nanRec.ctx, 120, Number.POSITIVE_INFINITY);
    check(nanRec.ops.length === 0 && nanRec.nanCount === 0, 'drawSpikeTrapOrIed25d guards non-finite coords');
  }

  // =========================================================================
  // 4. 2.5D Tables & Benches
  // =========================================================================
  {
    for (const mode of [
      { label: 'candle', seed: 0.72, craftingWeapon: false },
      { label: 'mug', seed: 0.22, craftingWeapon: false },
      { label: 'crafting', seed: 0.5, craftingWeapon: true },
    ]) {
      const full = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawVolumetricTable25d(full.ctx, 200, 160, {
        seed: mode.seed,
        craftingWeapon: mode.craftingWeapon,
        time: 4.5,
        lowPerf: false,
      });
      drawVolumetricTable25d(low.ctx, 200, 160, {
        seed: mode.seed,
        craftingWeapon: mode.craftingWeapon,
        time: 4.5,
        lowPerf: true,
      });
      check(
        full.ops.length > 50 && full.nanCount === 0 && full.saveCount === full.restoreCount && hasNoSuite203Hex(full),
        `drawVolumetricTable25d (${mode.label}) renders extruded 3D table/benches/props cleanly`
      );
      check(
        low.ops.length < full.ops.length,
        `drawVolumetricTable25d (${mode.label}) culls secondary grain/halo in lowPerf`
      );
    }
    const rmA = createRecordingCanvas();
    const rmB = createRecordingCanvas();
    drawVolumetricTable25d(rmA.ctx, 200, 160, { seed: 0.8, time: 1.0, reducedMotion: true });
    drawVolumetricTable25d(rmB.ctx, 200, 160, { seed: 0.8, time: 11.0, reducedMotion: true });
    check(rmA.ops.join('|') === rmB.ops.join('|'), 'drawVolumetricTable25d honors reducedMotion invariance');

    const nanRec = createRecordingCanvas();
    drawVolumetricTable25d(nanRec.ctx, Number.NaN, Number.NaN);
    check(nanRec.ops.length === 0 && nanRec.nanCount === 0, 'drawVolumetricTable25d guards NaN coords');
  }

  // =========================================================================
  // 5. 2.5D Crops & Plants (furrows, growth stages, species, wind sway)
  // =========================================================================
  {
    const cropSamples: Array<{ id: string | null; color: string }> = [
      { id: null, color: '#eab308' },
      { id: 'maize', color: '#facc15' },
      { id: 'berries', color: '#f43f5e' },
      { id: 'potato', color: '#d97706' },
      { id: 'cotton', color: '#f8fafc' },
      { id: 'beans', color: '#84cc16' },
    ];
    for (const c of cropSamples) {
      const young = createRecordingCanvas();
      const ripeFull = createRecordingCanvas();
      const ripeLow = createRecordingCanvas();
      drawVolumetricCrop25d(young.ctx, 120, 120, {
        cropId: c.id,
        growth: 0.25,
        ripe: false,
        cropColor: c.color,
        time: 2.0,
        tileX: 5,
        tileY: 6,
      });
      drawVolumetricCrop25d(ripeFull.ctx, 120, 120, {
        cropId: c.id,
        growth: 1.0,
        ripe: true,
        cropColor: c.color,
        time: 2.0,
        tileX: 5,
        tileY: 6,
        lowPerf: false,
      });
      drawVolumetricCrop25d(ripeLow.ctx, 120, 120, {
        cropId: c.id,
        growth: 1.0,
        ripe: true,
        cropColor: c.color,
        time: 2.0,
        tileX: 5,
        tileY: 6,
        lowPerf: true,
      });
      check(
        ripeFull.ops.length > young.ops.length &&
          ripeFull.nanCount === 0 &&
          ripeFull.saveCount === ripeFull.restoreCount &&
          hasNoSuite203Hex(ripeFull),
        `drawVolumetricCrop25d (${c.id ?? 'rice'}) scales foliage/produce by growth stage with 0 NaN`
      );
      check(
        ripeLow.ops.length < ripeFull.ops.length,
        `drawVolumetricCrop25d (${c.id ?? 'rice'}) culls specular produce highlights in lowPerf`
      );
    }

    // Wind sway animation vs reducedMotion invariance
    const swayA = createRecordingCanvas();
    const swayB = createRecordingCanvas();
    drawVolumetricCrop25d(swayA.ctx, 120, 120, { cropId: 'maize', growth: 1, ripe: true, time: 0.5, tileX: 3, tileY: 4 });
    drawVolumetricCrop25d(swayB.ctx, 120, 120, { cropId: 'maize', growth: 1, ripe: true, time: 1.9, tileX: 3, tileY: 4 });
    check(swayA.ops.join('|') !== swayB.ops.join('|'), 'drawVolumetricCrop25d animates deterministic wind sway over time');

    const rmA = createRecordingCanvas();
    const rmB = createRecordingCanvas();
    drawVolumetricCrop25d(rmA.ctx, 120, 120, { cropId: 'maize', growth: 1, ripe: true, time: 0.5, reducedMotion: true });
    drawVolumetricCrop25d(rmB.ctx, 120, 120, { cropId: 'maize', growth: 1, ripe: true, time: 9.5, reducedMotion: true });
    check(rmA.ops.join('|') === rmB.ops.join('|'), 'drawVolumetricCrop25d honors reducedMotion invariance');

    const nanRec = createRecordingCanvas();
    drawVolumetricCrop25d(nanRec.ctx, Number.NaN, 120, { growth: 1, ripe: true });
    check(nanRec.ops.length === 0 && nanRec.nanCount === 0, 'drawVolumetricCrop25d guards NaN coords');
  }

  // =========================================================================
  // 6. 2.5D Mortars & Defense Turrets
  // =========================================================================
  {
    for (const cfg of [
      { label: 'powered', powered: true, precisionUnlocked: false, aimAngle: -0.7 },
      { label: 'precision', powered: true, precisionUnlocked: true, aimAngle: 1.1 },
      { label: 'unpowered', powered: false, precisionUnlocked: false, aimAngle: 0.2 },
    ]) {
      const full = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawDefenseTurret25d(full.ctx, 240, 200, { ...cfg, lowPerf: false });
      drawDefenseTurret25d(low.ctx, 240, 200, { ...cfg, lowPerf: true });
      check(
        full.ops.length > 55 && full.nanCount === 0 && full.saveCount === full.restoreCount && hasNoSuite203Hex(full),
        `drawDefenseTurret25d (${cfg.label}) renders 3D pedestal, rotating barrel, ammo drum & glint`
      );
      check(
        low.ops.length < full.ops.length,
        `drawDefenseTurret25d (${cfg.label}) culls secondary rivets/catchlights in lowPerf`
      );
    }

    const mFull = createRecordingCanvas();
    const mLow = createRecordingCanvas();
    const mRot = createRecordingCanvas();
    drawDefenseMortar25d(mFull.ctx, 280, 200, { aimAngle: -1.0, lowPerf: false });
    drawDefenseMortar25d(mLow.ctx, 280, 200, { aimAngle: -1.0, lowPerf: true });
    drawDefenseMortar25d(mRot.ctx, 280, 200, { aimAngle: 0.85, lowPerf: false });
    check(
      mFull.ops.length > 55 && mFull.nanCount === 0 && mFull.saveCount === mFull.restoreCount && hasNoSuite203Hex(mFull),
      'drawDefenseMortar25d renders 3D armored baseplate, elevation tube, specular ridge & HE ammo drum'
    );
    check(mLow.ops.length < mFull.ops.length, 'drawDefenseMortar25d culls secondary catchlight in lowPerf');
    check(mFull.ops.join('|') !== mRot.ops.join('|'), 'drawDefenseMortar25d rotates mortar tube with aimAngle');

    const nanRec = createRecordingCanvas();
    drawDefenseTurret25d(nanRec.ctx, Number.NaN, 100);
    drawDefenseMortar25d(nanRec.ctx, 100, Number.NEGATIVE_INFINITY);
    check(nanRec.ops.length === 0 && nanRec.nanCount === 0, 'Turret & Mortar guard non-finite coords');
  }

  // =========================================================================
  // 7. 2.5D Livestock, Pets & Wild Animals (stride, volume, shadows)
  // =========================================================================
  {
    for (const sp of ['chicken', 'goat', 'sheep', 'muffalo'] as const) {
      const poseA = createRecordingCanvas();
      const poseB = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawLivestockSprite(poseA.ctx, sp, 300, 240, 1, 0.85, 0.4, false);
      drawLivestockSprite(poseB.ctx, sp, 300, 240, 1, -0.85, 0.4, false);
      drawLivestockSprite(low.ctx, sp, 300, 240, -1, 0.85, 0.4, true);
      check(
        poseA.ops.join('|') !== poseB.ops.join('|') && poseA.nanCount === 0 && poseA.saveCount === poseA.restoreCount,
        `drawLivestockSprite (${sp}) articulates legs & body motion deterministically with 0 NaN`
      );
      check(
        low.ops.length < poseA.ops.length,
        `drawLivestockSprite (${sp}) culls secondary volumetric shading in lowPerf`
      );
    }

    for (const species of ['deer', 'wolf'] as const) {
      const movingA = createRecordingCanvas();
      const movingB = createRecordingCanvas();
      const low = createRecordingCanvas();
      const rmA = createRecordingCanvas();
      const rmB = createRecordingCanvas();
      const pMovingA = makeWildPawn(species, true);
      const pMovingB = { ...makeWildPawn(species, true), bobPhase: 3.9 } as Pawn;
      drawVolumetricWildAnimal25d(movingA.ctx, pMovingA, 2.0, false, false);
      drawVolumetricWildAnimal25d(movingB.ctx, pMovingB, 2.5, false, false);
      drawVolumetricWildAnimal25d(low.ctx, pMovingA, 2.0, true, false);
      drawVolumetricWildAnimal25d(rmA.ctx, pMovingA, 1.0, false, true);
      drawVolumetricWildAnimal25d(rmB.ctx, pMovingB, 8.0, false, true);
      check(
        movingA.ops.length > 45 &&
          movingA.nanCount === 0 &&
          movingA.saveCount === movingA.restoreCount &&
          hasNoSuite203Hex(movingA),
        `drawVolumetricWildAnimal25d (${species}) renders volumetric fur, antlers/ears, articulated legs & shadow`
      );
      check(
        movingA.ops.join('|') !== movingB.ops.join('|'),
        `drawVolumetricWildAnimal25d (${species}) animates walking leg stride with motion`
      );
      check(
        low.ops.length < movingA.ops.length,
        `drawVolumetricWildAnimal25d (${species}) culls secondary shadow/highlights in lowPerf`
      );
      check(
        rmA.ops.join('|') === rmB.ops.join('|'),
        `drawVolumetricWildAnimal25d (${species}) honors reducedMotion invariance`
      );
    }
  }

  // =========================================================================
  // 8. End-to-End Full Frame renderGame Smoke Test with All 7 Upgraded Visuals
  // =========================================================================
  {
    const state = makeTestState(4609);
    const cx = Math.floor(state.width / 2);
    const cy = Math.floor(state.height / 2);
    state.tiles[cy][cx].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    state.tiles[cy][cx + 1].structure = { type: 'spike_trap', hp: 90, maxHp: 90 };
    state.tiles[cy][cx + 2].structure = { type: 'table', hp: 120, maxHp: 120 };
    state.tiles[cy + 1][cx].structure = { type: 'turret', hp: 160, maxHp: 160 };
    state.tiles[cy + 1][cx + 1].structure = { type: 'mortar', hp: 180, maxHp: 180 };
    state.tiles[cy + 1][cx + 2].natural = 'crop_rice';
    state.tiles[cy + 1][cx + 2].cropGrowth = 1.0;
    state.pawns.push(makeWildPawn('deer', true), makeWildPawn('wolf', true));
    (state as unknown as Record<string, unknown>).dynastyInnov = {
      unlocked: true,
      children: [{ id: 'c1', name: 'Sora', stage: 'child', schooling: 64, daysToAdult: 4, anchorX: cx, anchorY: cy + 2 }],
    };

    const rec = createRecordingCanvas();
    const cam = { x: cx * TILE_SIZE, y: cy * TILE_SIZE, zoom: 1.0 };
    renderGame(rec.ctx, 960, 640, state, cam, [], { category: 'select' }, null, false, false, false);
    check(
      rec.ops.length > 200 && rec.nanCount === 0 && rec.saveCount === rec.restoreCount,
      `End-to-end renderGame with all 7 upgraded 2.5D volumetric entities runs cleanly (${rec.ops.length} ops, 0 NaN)`
    );
  }

  // =========================================================================
  // 9. Critical Static Guardrails on src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    check(!src.includes('Math.random'), 'src/game/renderer.ts contains ZERO occurrences of Math.random');
    check(!src.includes('liveRuntimeBridge'), 'src/game/renderer.ts contains ZERO occurrences of liveRuntimeBridge');

    const w46Marker = '// Wave 46 Track 1: Full 2.5D Volumetric Isometric Overhaul';
    const w46Idx = src.indexOf(w46Marker);
    check(w46Idx > 0, 'Wave 46 Track 1 volumetric section marker present in src/game/renderer.ts');
    const w46Slice = w46Idx > 0 ? src.slice(w46Idx).toLowerCase() : '';
    for (const hex of SUITE_203_GUARDED) {
      check(!w46Slice.includes(hex), `Wave 46 Track 1 section contains ZERO Suite 203 hex (${hex})`);
    }
  }

  return { passed, failed };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('wave46RendererVolumetric25d');

if (isCli) {
  const { passed, failed } = runWave46RendererVolumetric25dTests();
  console.log(`Wave 46 Renderer Volumetric 2.5D: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
