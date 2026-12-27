import type { Pawn } from '../src/game/types';
import { createDeer } from '../src/game/mapGen';
import { drawWildlife, wildlifePortrait, wildlifeIdentity } from '../src/game/character/wildlife';

// Record authored pixels in Node without a DOM or native Canvas dependency.
function capture(pawn: Pawn, time: number, still = false) {
  const pixels: string[] = [];
  const colors = new Set<string>();
  let mirrored = false;
  let inBounds = true;
  const ctx = {
    fillStyle: '',
    save() {}, restore() {}, translate() {},
    scale(x: number, y: number) { mirrored = x === -1 && y === 1; },
    fillRect(x: number, y: number, w: number, h: number) {
      inBounds &&= x >= 0 && y >= 0 && x + w <= 36 && y + h <= 32 && w > 0 && h === 1;
      colors.add(this.fillStyle);
      pixels.push([x, y, w, this.fillStyle].join(','));
    },
  };
  drawWildlife(ctx as unknown as CanvasRenderingContext2D, pawn, time, still);
  return { fingerprint: pixels.join('|'), colors, mirrored, inBounds };
}

export function runWildlifeTests() {
  let assertions = 0;
  const check = (value: boolean, detail: string) => {
    assertions++;
    if (!value) throw new Error('Wildlife: ' + detail);
  };
  const deer = createDeer(0, 0);
  deer.bobPhase = 0;
  const wolf: Pawn = { ...deer, faction: 'animal', name: 'Mad Wolf' };
  check(wildlifeIdentity(deer) === 'Wild herbivore', 'deer inspector label');
  check(wildlifeIdentity({ ...deer, markedForHunt: true })?.includes('Hunt marked') === true, 'hunt mark');
  check(wildlifeIdentity(wolf) === 'Hostile predator', 'predator inspector label');
  check(wildlifeIdentity({ ...deer, faction: 'pet' }) === null, 'Rex keeps companion identity');
  check(capture(deer, 0).fingerprint !== capture(wolf, 0).fingerprint, 'species have different map sprites');
  check(wildlifePortrait(deer)[0].d !== wildlifePortrait(wolf)[0].d, 'distinct portrait silhouettes');
  check(capture(deer, 2.7).fingerprint !== capture(deer, 0).fingerprint, 'idle deer grazes');
  check(capture(wolf, 2.7).fingerprint === capture(wolf, 0).fingerprint, 'wolf never grazes');
  for (const pawn of [deer, wolf]) {
    const idle = capture(pawn, 0);
    const alert = capture(pawn, 0.8);
    check(idle.inBounds && alert.inBounds, pawn.name + ' frame bounds');
    check(alert.colors.size >= 8 && [...alert.colors].every(c => /^#[a-f0-9]{6}$/i.test(c)), pawn.name + ' palette');
    check(alert.fingerprint !== idle.fingerprint, pawn.name + ' head movement');
    check(!idle.mirrored && capture({ ...pawn, facing: Math.PI }, 0).mirrored, pawn.name + ' facing');
    const portrait = wildlifePortrait(pawn);
    check(portrait.length === alert.colors.size && portrait.every(p => alert.colors.has(p.fill) && p.d.length > 0), pawn.name + ' portrait shares map palette');
    const injured = { ...pawn, hp: 10 };
    check(capture(injured, 0).fingerprint !== idle.fingerprint, pawn.name + ' injured sprite');
    check(wildlifePortrait(injured) !== portrait, pawn.name + ' injured portrait');
    const walker = { ...pawn, path: [{ x: 1, y: 2 }] };
    const steps = [0, 1, 2, 3].map(i => capture({ ...walker, bobPhase: i * Math.PI / 2 }, 0));
    check(steps.every(s => s.inBounds) && new Set(steps.map(s => s.fingerprint)).size === 4, pawn.name + ' four walk frames');
    check(capture(walker, 0.8, true).fingerprint === idle.fingerprint, pawn.name + ' reduced motion');
    check(capture({ ...walker, downed: true }, 0.8).fingerprint === idle.fingerprint, pawn.name + ' downed pose');
    check(capture({ ...walker, dead: true }, 2.7).fingerprint === idle.fingerprint, pawn.name + ' dead pose');
  }
  return { assertions, detail: 'Deer and wolf map poses, injury, reduced motion, portrait and inspector identity' };
}

export const runAllTests = runWildlifeTests;
