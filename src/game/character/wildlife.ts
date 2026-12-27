import type { Pawn } from '../types';

// Original 36 x 32 Drift-7 sprites. The world and the inspector use the
// same coat, ears, face, eyes and antlers. One source per species.
type Species = 'deer' | 'wolf';
type Pose = 'idle' | 'look' | 'graze' | 'stepA' | 'stepB' | 'passA' | 'passB';
const W = 36, H = 32;
const colors: Record<Species, Record<string,string>> = {
  deer: {
    '#': '#372329', d: '#653635', s: '#984931', m: '#c56d3a', l: '#ea9850',
    h: '#ffc478', c: '#ffe6b1', w: '#fff7d7', e: '#15161d', r: '#d85746',
  },
  wolf: {
    '#': '#191f30', d: '#2a3347', s: '#414d64', m: '#616f87', l: '#8c9aa9',
    h: '#b8c5cd', c: '#dfe2da', w: '#fff2d4', e: '#131720', r: '#ff693e',
  },
};
const deerCoat = [
  '....ssmmmmmssssss',
  '..smllhhhllllllmmm',
  '.smlchllllclllclmm',
  'smlllhllcllllllmmm',
  'smlcmlcllllcmlmmms',
  'smllmmmmmmmmmmmmss',
  'cmlmmmmmmmmmmsmsss',
  'ccmmsmmmmmssccclss',
  '.cdmsscccccwwccmsd',
  '..dssd..cccc...ssd',
];
const stag = [
  '....c.....c',
  '.c..h...c.c',
  '.hc.h...hcc',
  '..hch...ch',
  '...hc...lh..h',
  '....hch.hhch',
  'mm...hm.mh',
  'mhlm.smlmlm',
  '.shclmlhhllm',
  '..smmllhllmlm',
  '...smlhleecllmm',
  '....smlceemcchee',
  '....smlmmcccwwee',
  '...smmllcccwwwc',
  '..smmmllhcc',
  '.smmmmlhcw',
  'smmmmlhcw',
  'smmmlhcw',
  '.smmhcc',
  '..smcc',
];
const muzzleDown = [
  '.........c...c',
  '......c..hc.ch',
  '.......h..chh',
  '......shhhmm',
  '...mmmlmmh',
  '.smlhhllm',
  'smlhhllhlm',
  'smlllllhlmm',
  'smmlllhlllm',
  '.csmllleelm',
  '..csmllceem',
  '...csmllccm',
  '....chllccc',
  '.....chccee',
  '......cweee',
];
const wolfCoat = [
  '............smlmlms',
  '......smmmlmllmllms',
  '...smllhhllmllmllmm',
  '.smllmmllmmmllmlmms',
  'smllmmmmsmmmsllmsms',
  'smlmmmmsmmssmlmssms',
  'smmlmmssmsssmmlmssd',
  'smsmmssshhsshmssssd',
  '.ssssshhcclhclmmssd',
  '.dsssd..hhhhhssssd',
  '..dsd........dsdd',
];
const wolfHead = [
  '..m.......m',
  '..lm.....ml',
  '..lrm...msm',
  '..lrrm.mmlm',
  '.smsmlllllm',
  '.smllhhllhmm',
  'smllmlhllslmm',
  'dsmmlm#err#mml',
  '.smlhclddmhlhee',
  'smlhccccchcceee',
  '.smhccchdddrr#',
  '..lchccdsww#',
  '..shccchccc',
  '...sllhcc',
  '....shlc',
  '.....sl',
];
const tail = ['.....lls','...smlhs','..smlhms','.smllms','smlmss','hmls','clm','ch','c'];

// Each leg has a planted or lifted hoof, staggered on the diagonals.
// Build poses once, then cache their color runs and browser raster.
interface Span { x:number; y:number; width:number; color:string }
interface Sprite { spans: Span[]; image?: HTMLCanvasElement; portrait?: Array<{fill: string; d: string}> }
const sprites = new Map<string, Sprite>();

function sprite(kind: Species, pose: Pose, hurt: boolean): Sprite {
  const key = kind + pose + (hurt ? '!' : '');
  const reuse = sprites.get(key);
  if (reuse) return reuse;
  const grid = new Array<string>(W * H).fill('.');
  const stamp = (x: number, y: number, rows: string[]) => {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== '.') {
        const col = x + i, line = y + j;
        if (col >= 0 && line >= 0 && col < W && line < H) grid[line * W + col] = row[i];
      }
    });
  };
  const wolf = kind === 'wolf';
  const pass = pose === 'passA' || pose === 'passB';
  const lift = pass ? 1 : 0;
  const stride = pose === 'stepA' ? 1 : pose === 'stepB' ? -1 : 0;
  const leg = (x: number, front: boolean, near: boolean) => {
    const d = front === near ? 1 : -1;
    const raised = (pose === 'passA' && d === 1) || (pose === 'passB' && d === -1);
    const reach = 3 * stride * d;
    const knee = (front ? 1 : -1) + Math.round(reach / 2);
    const end = raised ? (front ? -1 : 1) : reach;
    const length = (raised ? 5 : 7) + lift;
    for (let i = 0; i < length; i++) {
      const k = Math.round(i < 3 ? (knee * i / 3) : knee + (end - knee) * (i - 3) / (length - 3));
      const shade = !near ? 'dd' : i < 3 ? 'sml' : i < length - 2 ? 'sm' : 'hc';
      stamp(x+k, 21+i-lift, [shade]);
    }
    stamp(x+end, 21+length-lift, [wolf ? 'ddm' : 'ed']);
  };
  leg(12, false, false);
  leg(19, true, false);
  if (wolf) stamp(1, 15-lift, tail);
  else stamp(4, (pose === 'look' ? 12 : 14)-lift, ['wh', 'cwwl', '.cwlm', '..ccm']);
  stamp(7, (wolf ? 12 : 13)-lift, wolf ? wolfCoat : deerCoat);
  leg(9, false, true);
  leg(22, true, true);
  if (wolf) stamp(19, (pose === 'look' ? 5 : 7)-lift, wolfHead);
  else if (pose === 'graze') stamp(21, 14, muzzleDown);
  else stamp(17, (pose === 'look' ? 1 : 2)-lift, stag);
  if (hurt) stamp(12, 16-lift, ['..#r', '.#r', '#r', 'r']);

  // A dark silhouette keeps antlers and paws legible on grass, snow and sand.
  const pixels = grid.slice();
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] !== '.') continue;
    const x = i % W;
    if ((x > 0 && grid[i-1] !== '.') || (x < W-1 && grid[i+1] !== '.') ||
        (i >= W && grid[i-W] !== '.') || (i < grid.length-W && grid[i+W] !== '.')) pixels[i] = '#';
  }
  const spans: Span[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W;) {
      const ink = pixels[y*W+x];
      let right = x+1;
      while (right < W && pixels[y*W+right] === ink) right++;
      if (ink !== '.') spans.push({ x, y, width: right-x, color: colors[kind][ink] });
      x = right;
    }
  }
  const frame = { spans };
  sprites.set(key, frame);
  return frame;
}

function paint(ctx: CanvasRenderingContext2D, frame: Sprite) {
  for (const run of frame.spans) {
    ctx.fillStyle = run.color;
    ctx.fillRect(run.x, run.y, run.width, 1);
  }
}

function wildlifeKind(pawn: Pawn): Species {
  return pawn.faction === 'animal' ? 'wolf' : 'deer';
}

function wildlifePose(p: Pawn, now: number, still: boolean): Pose {
  if (still || p.dead || p.downed) return 'idle';
  if (p.path.length) {
    const cycle = Math.floor((p.bobPhase % (2*Math.PI) + 2*Math.PI) * 2 / Math.PI) % 4;
    return (['stepA','passA','stepB','passB'] as const)[cycle];
  }
  const phase = Math.sin(now * 1.8 + p.bobPhase);
  if (p.faction === 'wildlife' && p.job.type === 'idle' && p.hp === p.maxHp && phase < -0.2) return 'graze';
  return phase > 0.55 ? 'look' : 'idle';
}

// Called in pawn-local coordinates. The renderer owns ground shadows,
// selection rings, unconscious rotation and hunt badges.
export function drawWildlife(ctx: CanvasRenderingContext2D, pawn: Pawn, now: number, still: boolean) {
  const frame = sprite(wildlifeKind(pawn), wildlifePose(pawn, now, still), pawn.hp < pawn.maxHp);
  if (!frame.image && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const pen = canvas.getContext('2d');
    if (pen) { paint(pen, frame); frame.image = canvas; }
  }
  ctx.save();
  if (Math.cos(pawn.facing) < 0) ctx.scale(-1, 1);
  ctx.translate(-18, -17);
  ctx.imageSmoothingEnabled = false;
  if (frame.image) ctx.drawImage(frame.image, 0, 0);
  else paint(ctx, frame);
  ctx.restore();
}

// Group contiguous pixels by color for compact static SVG portraits.
export function wildlifePortrait(pawn: Pawn): Array<{fill: string; d: string}> {
  const frame = sprite(wildlifeKind(pawn), 'look', pawn.hp < pawn.maxHp);
  if (frame.portrait) return frame.portrait;
  const paths = new Map<string,string>();
  for (const s of frame.spans) {
    paths.set(s.color, (paths.get(s.color) ?? '') + 'M' + s.x + ' ' + s.y + 'h' + s.width + 'v1h-' + s.width + 'z');
  }
  frame.portrait = Array.from(paths, ([fill, d]) => ({ fill, d }));
  return frame.portrait;
}

export function wildlifeIdentity(pawn: Pawn): string | null {
  if (pawn.faction === 'wildlife') return pawn.markedForHunt ? 'Wild herbivore · Hunt marked' : 'Wild herbivore';
  if (pawn.faction === 'animal') return 'Hostile predator';
  return null;
}
