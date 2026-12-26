import { ROOM_PREFABS, STRUCTURES, TILE_SIZE, WEAPONS } from './constants';
import { CharacterAppearance, resolveAppearance } from './character/appearance';
import { getColonyIndex } from './colonyIndex';
import { getColonyPower, getDragTiles } from './engine';
import { ActiveTool, GameState, Pawn, ResourceType, StructureType, Tile } from './types';

export interface Camera {
  x: number;
  y: number;
  zoom: number;
  targetX?: number;
  targetY?: number;
}

export interface DragRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ============================================================================
// Offscreen Caches (Minimap Terrain, Quarter-Res Night Lighting, Pawn Appearances)
// ============================================================================

interface MinimapCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  key: string;
  tilesRef: Tile[][];
  width: number;
  height: number;
}

let minimapCache: MinimapCache | null = null;

interface LightCanvasCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

let lightCanvasCache: LightCanvasCache | null = null;

interface PawnAppearanceCacheEntry {
  sig: string;
  app: CharacterAppearance;
}

const pawnAppearanceCache = new WeakMap<Pawn, PawnAppearanceCacheEntry>();

function getPawnAppearance(pawn: Pawn): CharacterAppearance {
  const sig = `${pawn.id}|${pawn.name}|${pawn.faction}|${pawn.skinColor}|${pawn.shirtColor}|${pawn.hairColor}|${pawn.hatColor ?? ''}|${pawn.hasBionic ? 1 : 0}|${pawn.age ?? ''}|${pawn.isYouth ? 1 : 0}|${pawn.scars?.length ?? 0}`;
  const cached = pawnAppearanceCache.get(pawn);
  if (cached && cached.sig === sig) {
    return cached.app;
  }
  const app = resolveAppearance(pawn);
  pawnAppearanceCache.set(pawn, { sig, app });
  return app;
}

function getLightCanvas(viewW: number, viewH: number): LightCanvasCache | null {
  if (typeof document === 'undefined') return null;
  const qw = Math.max(1, Math.ceil(viewW / 4));
  const qh = Math.max(1, Math.ceil(viewH / 4));
  if (!lightCanvasCache) {
    const canvas = document.createElement('canvas');
    canvas.width = qw;
    canvas.height = qh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    lightCanvasCache = { canvas, ctx, w: qw, h: qh };
  } else if (lightCanvasCache.w !== qw || lightCanvasCache.h !== qh) {
    lightCanvasCache.canvas.width = qw;
    lightCanvasCache.canvas.height = qh;
    lightCanvasCache.w = qw;
    lightCanvasCache.h = qh;
  }
  return lightCanvasCache;
}

function tileHash(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// ============================================================================
// Terrain, Shoreline, Zones & Filth
// ============================================================================

function drawTerrain(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean
) {
  const h = tileHash(tile.x, tile.y);
  let fill = '#4d7c41';

  switch (tile.terrain) {
    case 'grass':
      fill = h > 0.66 ? '#538346' : h < 0.33 ? '#46743b' : '#4d7c41';
      break;
    case 'rich_soil':
      fill = h > 0.5 ? '#3d5e31' : '#37562c';
      break;
    case 'dirt':
      fill = h > 0.5 ? '#6e5c45' : '#65533e';
      break;
    case 'sand':
      fill = h > 0.5 ? '#c7b07b' : '#bda56f';
      break;
    case 'snow':
      fill = h > 0.66 ? '#e2e8f0' : h < 0.33 ? '#cbd5e1' : '#dbe4ef';
      break;
    case 'water': {
      const shimmer = Math.sin(animTime * 2.2 + tile.x * 0.7 + tile.y * 0.5) * 0.5 + 0.5;
      fill = shimmer > 0.58 ? '#2b6da0' : '#235c8a';
      break;
    }
    case 'wood_floor':
      fill = '#8f6239';
      break;
    case 'stone_floor':
      fill = '#7d8794';
      break;
  }

  ctx.fillStyle = fill;
  ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

  if (tile.terrain === 'grass' && !lowPerf && h > 0.72) {
    // Subtle RimWorld grass tuft
    ctx.strokeStyle = 'rgba(28, 56, 22, 0.35)';
    ctx.lineWidth = 1.2;
    const gx = px + 10 + ((h * 19) % 18);
    const gy = py + 14 + ((h * 23) % 16);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 2, gy - 5);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 2, gy - 4);
    ctx.stroke();
  } else if (tile.terrain === 'sand' && !lowPerf && h > 0.78) {
    // Subtle wind-swept desert sand ripple
    ctx.strokeStyle = 'rgba(138, 108, 62, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 18 + (h * 10) % 10);
    ctx.quadraticCurveTo(px + 20, py + 15 + (h * 10) % 10, px + 34, py + 19 + (h * 10) % 10);
    ctx.stroke();
  } else if (tile.terrain === 'snow' && !lowPerf && h > 0.78) {
    // Subtle frost glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fillRect(px + 8 + ((h * 21) % 20), py + 8 + ((h * 17) % 20), 2.5, 2.5);
  } else if (tile.terrain === 'wood_floor') {
    // Rich warm honey-oak staggered cabin floorboards
    ctx.fillStyle = '#9c6b3d';
    ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE * 0.33);
    ctx.fillStyle = '#8d5e34';
    ctx.fillRect(px, py + TILE_SIZE * 0.33, TILE_SIZE + 0.5, TILE_SIZE * 0.33);
    ctx.fillStyle = '#96663a';
    ctx.fillRect(px, py + TILE_SIZE * 0.66, TILE_SIZE + 0.5, TILE_SIZE * 0.35);

    ctx.strokeStyle = 'rgba(42, 22, 8, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py + TILE_SIZE * 0.33);
    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE * 0.33);
    ctx.moveTo(px, py + TILE_SIZE * 0.66);
    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE * 0.66);
    const j1 = (tile.x + tile.y) % 2 === 0 ? 15 : 25;
    const j2 = (tile.x + tile.y) % 2 === 0 ? 29 : 11;
    ctx.moveTo(px + j1, py);
    ctx.lineTo(px + j1, py + TILE_SIZE * 0.33);
    ctx.moveTo(px + j2, py + TILE_SIZE * 0.33);
    ctx.lineTo(px + j2, py + TILE_SIZE * 0.66);
    ctx.moveTo(px + j1 - 4, py + TILE_SIZE * 0.66);
    ctx.lineTo(px + j1 - 4, py + TILE_SIZE);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 226, 178, 0.11)';
    ctx.fillRect(px + 1, py + 1.5, TILE_SIZE - 2, 2);
    ctx.fillRect(px + 1, py + TILE_SIZE * 0.66 + 1.5, TILE_SIZE - 2, 2);
  } else if (tile.terrain === 'stone_floor') {
    // Chiseled granite flagstone tiles
    ctx.fillStyle = '#85909e';
    ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(px + 1.5, py + 1.5, TILE_SIZE * 0.46, TILE_SIZE * 0.46);
    ctx.fillRect(px + TILE_SIZE * 0.52, py + TILE_SIZE * 0.52, TILE_SIZE * 0.44, TILE_SIZE * 0.44);
    ctx.strokeStyle = 'rgba(25, 34, 48, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    ctx.beginPath();
    ctx.moveTo(px + TILE_SIZE * 0.5, py);
    ctx.lineTo(px + TILE_SIZE * 0.5, py + TILE_SIZE);
    ctx.moveTo(px, py + TILE_SIZE * 0.5);
    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE * 0.5);
    ctx.stroke();
  } else if (tile.terrain === 'water') {
    // Shoreline foam & shallow bank tint where water meets land
    const nLand = tile.y > 0 && state.tiles[tile.y - 1][tile.x].terrain !== 'water';
    const sLand = tile.y < state.height - 1 && state.tiles[tile.y + 1][tile.x].terrain !== 'water';
    const wLand = tile.x > 0 && state.tiles[tile.y][tile.x - 1].terrain !== 'water';
    const eLand = tile.x < state.width - 1 && state.tiles[tile.y][tile.x + 1].terrain !== 'water';
    const foamPulse = 1 + Math.sin(animTime * 2.4 + tile.x * 1.1 + tile.y * 0.9) * 0.85;

    if (nLand || sLand || wLand || eLand) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
      if (nLand) ctx.fillRect(px, py, TILE_SIZE, 6.5);
      if (sLand) ctx.fillRect(px, py + TILE_SIZE - 6.5, TILE_SIZE, 6.5);
      if (wLand) ctx.fillRect(px, py, 6.5, TILE_SIZE);
      if (eLand) ctx.fillRect(px + TILE_SIZE - 6.5, py, 6.5, TILE_SIZE);

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (nLand) {
        ctx.moveTo(px + 2, py + 2.5 + foamPulse * 0.5);
        ctx.quadraticCurveTo(px + TILE_SIZE * 0.5, py + 4.5 + foamPulse, px + TILE_SIZE - 2, py + 2.5 + foamPulse * 0.5);
      }
      if (sLand) {
        ctx.moveTo(px + 2, py + TILE_SIZE - 2.5 - foamPulse * 0.5);
        ctx.quadraticCurveTo(
          px + TILE_SIZE * 0.5,
          py + TILE_SIZE - 4.5 - foamPulse,
          px + TILE_SIZE - 2,
          py + TILE_SIZE - 2.5 - foamPulse * 0.5
        );
      }
      if (wLand) {
        ctx.moveTo(px + 2.5 + foamPulse * 0.5, py + 2);
        ctx.quadraticCurveTo(px + 4.5 + foamPulse, py + TILE_SIZE * 0.5, px + 2.5 + foamPulse * 0.5, py + TILE_SIZE - 2);
      }
      if (eLand) {
        ctx.moveTo(px + TILE_SIZE - 2.5 - foamPulse * 0.5, py + 2);
        ctx.quadraticCurveTo(
          px + TILE_SIZE - 4.5 - foamPulse,
          py + TILE_SIZE * 0.5,
          px + TILE_SIZE - 2.5 - foamPulse * 0.5,
          py + TILE_SIZE - 2
        );
      }
      ctx.stroke();
    }

    // Gentle wave shimmer lines
    if (!lowPerf || h > 0.45) {
      const waveOffset = Math.sin(animTime * 2 + tile.x + tile.y) * 2.8;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(px + 7 + waveOffset, py + TILE_SIZE * 0.36);
      ctx.lineTo(px + 19 + waveOffset, py + TILE_SIZE * 0.36);
      ctx.moveTo(px + 16 - waveOffset, py + TILE_SIZE * 0.68);
      ctx.lineTo(px + 29 - waveOffset, py + TILE_SIZE * 0.68);
      ctx.stroke();
    }
  } else if (tile.terrain === 'rich_soil') {
    ctx.fillStyle = 'rgba(20, 35, 16, 0.28)';
    ctx.fillRect(px + 4, py + 8, 6, 3);
    ctx.fillRect(px + 22, py + 25, 7, 3);
    ctx.fillRect(px + 14, py + 17, 4, 2);
  }
}

function drawZone(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  if (tile.zone === 'none') return;
  if (tile.zone === 'stockpile') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
  } else if (tile.zone === 'grow') {
    ctx.fillStyle = 'rgba(74, 222, 128, 0.13)';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
  }
}

function drawFilth(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  const filth = tile.filth ?? 0;
  if (filth <= 0.15) return;
  const intensity = Math.min(1, (filth - 0.15) / 0.85);
  const count = 2 + Math.floor(intensity * 4);
  const baseH = tileHash(tile.x + 17, tile.y + 31);

  for (let i = 0; i < count; i++) {
    const h1 = tileHash(tile.x * 7 + i * 13, tile.y * 11 + i * 5);
    const h2 = tileHash(tile.x * 19 + i * 3, tile.y * 23 + i * 17);
    const sx = px + 6 + h1 * (TILE_SIZE - 12);
    const sy = py + 6 + h2 * (TILE_SIZE - 12);
    const rx = 2.2 + h1 * 3.4 * (0.65 + intensity * 0.5);
    const ry = 1.6 + h2 * 2.4 * (0.65 + intensity * 0.5);
    const isBloodHint = filth > 0.52 && (i === 1 || (baseH > 0.65 && i === 0));

    ctx.fillStyle = isBloodHint
      ? `rgba(127, 29, 29, ${0.28 + intensity * 0.34})`
      : `rgba(68, 46, 28, ${0.26 + intensity * 0.36})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, h1 * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ============================================================================
// Natural Objects & Biome Flora
// ============================================================================

function drawNatural(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  animTime: number
) {
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  if (tile.natural === 'rock' || tile.natural === 'steel_ore') {
    // 2.5D mountain cliff block with south drop shadow, bevel & strata
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(px + 2, py + TILE_SIZE - 1, TILE_SIZE - 2, 5);
    ctx.fillStyle = '#292524';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = tile.natural === 'steel_ore' ? '#475569' : '#57534e';
    ctx.beginPath();
    ctx.roundRect(px + 1.5, py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3, 4);
    ctx.fill();
    ctx.fillStyle = tile.natural === 'steel_ore' ? '#64748b' : '#78716c';
    ctx.beginPath();
    ctx.roundRect(px + 4, py + 3, TILE_SIZE - 9, TILE_SIZE - 11, 3);
    ctx.fill();
    // Subtle top ridge bevel
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(px + 6, py + 3.5, TILE_SIZE - 13, 2);
    // Cracks / Strata
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 15);
    ctx.lineTo(px + 18, py + 19);
    ctx.lineTo(px + 26, py + 13);
    ctx.stroke();
    if (tile.natural === 'steel_ore') {
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(px + 7, py + 8, 9, 4.5);
      ctx.fillRect(px + 21, py + 20, 10, 5);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(px + 9, py + 9, 4, 2);
      ctx.fillRect(px + 23, py + 21, 5, 2);
    }
    return;
  }

  if (tile.natural === 'tree') {
    const h = tileHash(tile.x, tile.y);
    const sway = Math.sin(animTime * 1.4 + tile.x * 0.9 + tile.y * 0.7) * 1.4;

    if (state.biome === 'desert') {
      // Desert Saguaro Cactus or Scrub Palm
      ctx.fillStyle = 'rgba(42, 28, 12, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx + 4, cy + 12, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (h > 0.62) {
        // Desert Scrub Palm
        ctx.strokeStyle = '#6b4423';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy + 12);
        ctx.quadraticCurveTo(cx + 3, cy + 2, cx + sway * 0.6, cy - 5);
        ctx.stroke();
        ctx.lineCap = 'butt';

        const frondAngles = [-2.5, -1.7, -0.8, 0.1, 0.9, 2.2];
        for (const a of frondAngles) {
          const fx = cx + sway + Math.cos(a) * 12;
          const fy = cy - 6 + Math.sin(a) * 8;
          ctx.strokeStyle = '#3f6e33';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(cx + sway * 0.6, cy - 5);
          ctx.quadraticCurveTo((cx + fx) * 0.5, cy - 10, fx, fy);
          ctx.stroke();
          ctx.strokeStyle = '#659b49';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      } else {
        // Ribbed Desert Saguaro Cactus
        ctx.fillStyle = '#2f6a3c';
        ctx.strokeStyle = '#14331d';
        ctx.lineWidth = 1.3;
        // Left arm
        ctx.beginPath();
        ctx.roundRect(cx - 11 + sway * 0.3, cy - 5, 6, 4.5, 2);
        ctx.roundRect(cx - 11 + sway * 0.3, cy - 11, 4.5, 9, 2);
        ctx.fill();
        ctx.stroke();
        // Right arm
        ctx.beginPath();
        ctx.roundRect(cx + 4 + sway * 0.3, cy - 1, 7, 4.5, 2);
        ctx.roundRect(cx + 6.5 + sway * 0.3, cy - 9, 4.5, 11, 2);
        ctx.fill();
        ctx.stroke();
        // Main column
        ctx.fillStyle = '#3b7f48';
        ctx.beginPath();
        ctx.roundRect(cx - 4 + sway * 0.3, cy - 14, 8, 26, 4);
        ctx.fill();
        ctx.stroke();
        // Sunlit vertical rib highlight
        ctx.fillStyle = '#62a86b';
        ctx.fillRect(cx - 2 + sway * 0.3, cy - 12, 2, 22);
      }
      return;
    }

    if (state.biome === 'tundra') {
      // Snow-dusted Boreal Evergreen Spruce
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx + 4, cy + 11, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      ctx.fillStyle = '#4a2e19';
      ctx.fillRect(cx - 2.8, cy + 4, 5.6, 9);

      // 3 tiered conifer boughs
      const tiers = [
        { y: cy + 6, w: 13.5, h: 11, fill: '#173e2f' },
        { y: cy - 1, w: 11, h: 10, fill: '#1f5440' },
        { y: cy - 8, w: 8, h: 9, fill: '#2a6b52' },
      ];
      for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        const sw = sway * (0.4 + i * 0.3);
        ctx.fillStyle = t.fill;
        ctx.strokeStyle = '#0d261c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + sw, t.y - t.h);
        ctx.lineTo(cx + t.w + sw * 0.6, t.y);
        ctx.lineTo(cx - t.w + sw * 0.6, t.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp snow dusting on upper-left bough cap
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(cx + sw, t.y - t.h + 0.8);
        ctx.lineTo(cx + t.w * 0.55 + sw * 0.7, t.y - t.h * 0.45);
        ctx.lineTo(cx - t.w * 0.62 + sw * 0.7, t.y - t.h * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    // Temperate: Rich layered Pine / Oak canopy + soft offset drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 4.5, cy + 10.5, 14.5, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk with dark outline
    ctx.fillStyle = '#5c3a1e';
    ctx.fillRect(cx - 3.5, cy + 1, 7, 12);
    ctx.strokeStyle = '#27170b';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 3.5, cy + 1, 7, 12);

    if (h > 0.55) {
      // Layered frontier pine
      const layers = [
        { y: cy + 4, w: 13.5, h: 11, c: '#194927' },
        { y: cy - 3, w: 11, h: 10, c: '#256534' },
        { y: cy - 9, w: 7.5, h: 9, c: '#378244' },
      ];
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        const sw = sway * (0.4 + i * 0.3);
        ctx.fillStyle = l.c;
        ctx.strokeStyle = '#0e2c17';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx + sw, l.y - l.h);
        ctx.lineTo(cx + l.w + sw * 0.5, l.y);
        ctx.lineTo(cx - l.w + sw * 0.5, l.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Broad layered oak canopy
      ctx.fillStyle = '#1b4d27';
      ctx.beginPath();
      ctx.arc(cx + sway, cy - 3, 14.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f2e17';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#2d7236';
      ctx.beginPath();
      ctx.arc(cx - 2.5 + sway, cy - 6, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#43964a';
      ctx.beginPath();
      ctx.arc(cx - 4 + sway, cy - 8.5, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tile.natural === 'berry_bush') {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + 9, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e5b2b';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#103519';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = '#2d7a3c';
    ctx.beginPath();
    ctx.arc(cx - 3, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    if (tile.cropGrowth > 0.5) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx - 4, cy - 1, 2.3, 0, Math.PI * 2);
      ctx.arc(cx + 4, cy + 2, 2.3, 0, Math.PI * 2);
      ctx.arc(cx + 1, cy - 4, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tile.natural === 'crop_rice') {
    const g = tile.cropGrowth;
    const h = 4 + g * 12;
    ctx.strokeStyle = g >= 0.98 ? '#eab308' : '#4ade80';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const rx = px + 8 + i * 8;
      ctx.beginPath();
      ctx.moveTo(rx, py + TILE_SIZE - 8);
      ctx.lineTo(rx + (g >= 0.98 ? 2 : 0), py + TILE_SIZE - 8 - h);
      ctx.stroke();
    }
  }
}

// ============================================================================
// Structures (All 26 Types + 2.5D Bevel & South-Face Drop Shadows)
// ============================================================================

function isWallLike(tile: Tile | undefined): boolean {
  const t = tile?.structure?.type;
  return t === 'wood_wall' || t === 'stone_wall' || t === 'door';
}

function drawBuildingShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 4
) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 3.5, w, h, radius);
  ctx.fill();
}

function drawConnectedWall(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  isStone: boolean
) {
  const n = isWallLike(state.tiles[tile.y - 1]?.[tile.x]);
  const s = isWallLike(state.tiles[tile.y + 1]?.[tile.x]);
  const w = isWallLike(state.tiles[tile.y]?.[tile.x - 1]);
  const e = isWallLike(state.tiles[tile.y]?.[tile.x + 1]);

  const baseColor = isStone ? '#3b4554' : '#4a2b14';
  const topColor = isStone ? '#8c98a8' : '#a66d39';
  const highlightColor = isStone ? 'rgba(241, 245, 249, 0.38)' : 'rgba(255, 228, 184, 0.34)';
  const seamColor = isStone ? 'rgba(30, 41, 59, 0.55)' : 'rgba(46, 24, 9, 0.52)';
  const rimColor = isStone ? '#232c3a' : '#2b1608';

  // Pronounced 2.5D south-face drop shadow & subtle east shadow
  if (!s) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(px + (w ? 0 : 2), py + TILE_SIZE - 1, TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 1), 7);
  }
  if (!e) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(px + TILE_SIZE - 2, py + 4, 4.5, TILE_SIZE - 4);
  }

  const insetL = w ? 0 : 2.5;
  const insetR = e ? 0 : 2.5;
  const insetT = n ? 0 : 2.5;
  const insetB = s ? 0 : 2.5;
  const wallX = px + insetL;
  const wallY = py + insetT;
  const wallW = TILE_SIZE - insetL - insetR;
  const wallH = TILE_SIZE - insetT - insetB;

  // Base 2.5D south-extruded facade body
  ctx.fillStyle = baseColor;
  ctx.fillRect(wallX, wallY, wallW, wallH);

  // Raised top cap
  const capX = wallX + (w ? 0 : 2);
  const capY = wallY + (n ? 0 : 2);
  const capW = wallW - (w ? 0 : 2) - (e ? 0 : 2);
  const capH = wallH - (n ? 0 : 2) - (s ? 0 : 6.5);
  ctx.fillStyle = topColor;
  ctx.fillRect(capX, capY, capW, capH);

  // Crisp 2.5D top-face bevel highlight & bottom lip shade
  ctx.fillStyle = highlightColor;
  ctx.fillRect(capX, capY, capW, 3);
  if (!s) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(capX, capY + capH - 1.5, capW, 2);
  }

  // Rich interior texture: Timber planks vs Carved Stone Masonry bricks
  ctx.strokeStyle = seamColor;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (isStone) {
    const midY = capY + capH * 0.5;
    ctx.moveTo(capX, midY);
    ctx.lineTo(capX + capW, midY);
    ctx.moveTo(capX + capW * 0.45, capY);
    ctx.lineTo(capX + capW * 0.45, midY);
    ctx.moveTo(capX + capW * 0.22, midY);
    ctx.lineTo(capX + capW * 0.22, capY + capH);
    ctx.moveTo(capX + capW * 0.76, midY);
    ctx.lineTo(capX + capW * 0.76, capY + capH);
  } else {
    const r1 = capY + capH * 0.34;
    const r2 = capY + capH * 0.68;
    ctx.moveTo(capX, r1);
    ctx.lineTo(capX + capW, r1);
    ctx.moveTo(capX, r2);
    ctx.lineTo(capX + capW, r2);
    ctx.moveTo(capX + capW * 0.36, capY);
    ctx.lineTo(capX + capW * 0.36, r1);
    ctx.moveTo(capX + capW * 0.68, r1);
    ctx.lineTo(capX + capW * 0.68, r2);
  }
  ctx.stroke();

  // Sturdy wooden/stone corner post cap when a wall turns a corner or ends
  const isCornerOrEnd = (n !== s && w !== e) || (!n && !s) || (!w && !e);
  if (isCornerOrEnd) {
    ctx.fillStyle = isStone ? '#64748b' : '#6e4320';
    ctx.fillRect(px + TILE_SIZE / 2 - 4, py + TILE_SIZE / 2 - 5, 8, 8);
    ctx.fillStyle = highlightColor;
    ctx.fillRect(px + TILE_SIZE / 2 - 3.5, py + TILE_SIZE / 2 - 4.5, 7, 1.8);
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + TILE_SIZE / 2 - 4, py + TILE_SIZE / 2 - 5, 8, 8);
  }

  // Crisp exterior dark trim
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (!n) {
    ctx.moveTo(wallX, wallY + 0.5);
    ctx.lineTo(wallX + wallW, wallY + 0.5);
  }
  if (!s) {
    ctx.moveTo(wallX, wallY + wallH - 0.5);
    ctx.lineTo(wallX + wallW, wallY + wallH - 0.5);
  }
  if (!w) {
    ctx.moveTo(wallX + 0.5, wallY);
    ctx.lineTo(wallX + 0.5, wallY + wallH);
  }
  if (!e) {
    ctx.moveTo(wallX + wallW - 0.5, wallY);
    ctx.lineTo(wallX + wallW - 0.5, wallY + wallH);
  }
  ctx.stroke();
}

function drawStructure(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  powered: boolean
) {
  const s = tile.structure;
  if (!s) return;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  switch (s.type) {
    case 'wood_wall':
      drawConnectedWall(ctx, state, tile, px, py, false);
      break;
    case 'stone_wall':
      drawConnectedWall(ctx, state, tile, px, py, true);
      break;
    case 'door': {
      const vertWall =
        isWallLike(state.tiles[tile.y - 1]?.[tile.x]) ||
        isWallLike(state.tiles[tile.y + 1]?.[tile.x]);
      // 2.5D south-face drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(px + 2, py + TILE_SIZE - 4, TILE_SIZE - 4, 5.5);
      if (vertWall) {
        ctx.fillStyle = '#4a2b13';
        ctx.beginPath();
        ctx.roundRect(px + 8, py + 1, TILE_SIZE - 16, TILE_SIZE - 2, 2);
        ctx.fill();
        ctx.fillStyle = '#ba7e42';
        ctx.fillRect(px + 11, py + 4, TILE_SIZE - 22, TILE_SIZE - 8);
        ctx.fillStyle = 'rgba(255, 228, 184, 0.28)';
        ctx.fillRect(px + 11, py + 4, TILE_SIZE - 22, 2.5);
        ctx.strokeStyle = '#693d18';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 13, py + 6, TILE_SIZE - 26, TILE_SIZE - 12);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(cx, py + TILE_SIZE - 11, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#4a2b13';
        ctx.beginPath();
        ctx.roundRect(px + 1, py + 7, TILE_SIZE - 2, TILE_SIZE - 14, 2);
        ctx.fill();
        ctx.fillStyle = '#ba7e42';
        ctx.fillRect(px + 4, py + 10, TILE_SIZE - 8, TILE_SIZE - 20);
        ctx.fillStyle = 'rgba(255, 228, 184, 0.3)';
        ctx.fillRect(px + 4, py + 10, TILE_SIZE - 8, 2.5);
        ctx.strokeStyle = '#693d18';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 6, py + 12, TILE_SIZE - 12, TILE_SIZE - 24);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE - 9, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'sandbag':
      drawBuildingShadow(ctx, px + 4, py + 10, TILE_SIZE - 8, TILE_SIZE - 17, 6);
      ctx.fillStyle = '#8b724b';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 10, TILE_SIZE - 8, TILE_SIZE - 18, 6);
      ctx.fill();
      ctx.fillStyle = '#c9b084';
      ctx.strokeStyle = '#5c4b30';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px + 6, py + 8, 13, 12, 4);
      ctx.roundRect(px + 20, py + 8, 13, 12, 4);
      ctx.roundRect(px + 12, py + 17, 16, 11, 4);
      ctx.fill();
      ctx.stroke();
      break;
    case 'spike_trap':
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 5, py + 5, TILE_SIZE - 10, TILE_SIZE - 10);
      ctx.fillStyle = '#cbd5e1';
      for (const [sx, sy] of [
        [12, 12],
        [28, 12],
        [20, 20],
        [12, 28],
        [28, 28],
      ]) {
        ctx.beginPath();
        ctx.moveTo(px + sx, py + sy - 5);
        ctx.lineTo(px + sx + 3.5, py + sy + 3);
        ctx.lineTo(px + sx - 3.5, py + sy + 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 5, py + 5, TILE_SIZE - 10, TILE_SIZE - 10);
      break;
    case 'table':
      drawBuildingShadow(ctx, px + 4, py + 9, TILE_SIZE - 8, TILE_SIZE - 17, 4);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 14, py + 3, 12, 5);
      ctx.fillRect(px + 14, py + TILE_SIZE - 8, 12, 5);
      ctx.fillStyle = '#a16207';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 9, TILE_SIZE - 8, TILE_SIZE - 18, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.2)';
      ctx.fillRect(px + 6, py + 10.5, TILE_SIZE - 12, 2.5);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      break;
    case 'shelf':
      drawBuildingShadow(ctx, px + 4, py + 6, TILE_SIZE - 8, TILE_SIZE - 11, 3);
      ctx.fillStyle = '#5c3a1e';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 6, TILE_SIZE - 8, TILE_SIZE - 12, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 178, 0.16)';
      ctx.fillRect(px + 5, py + 6.5, TILE_SIZE - 10, 2);
      ctx.strokeStyle = '#27170b';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 6, py + 18, TILE_SIZE - 12, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(px + 8, py + 9, 9, 7);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 21, py + 9, 10, 7);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 10, py + 23, 12, 7);
      break;
    case 'horseshoe_pin':
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 9, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 2, cy - 6, 4, 14);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 6, Math.PI * 0.2, Math.PI * 1.8);
      ctx.stroke();
      break;
    case 'solar_panel':
      drawBuildingShadow(ctx, px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 7, 3);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 8, 3);
      ctx.fill();
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(px + 6, py + 7, TILE_SIZE - 12, TILE_SIZE - 14);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.2)';
      ctx.fillRect(px + 6, py + 7, TILE_SIZE - 12, 3);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 20, py + 7);
      ctx.lineTo(px + 20, py + TILE_SIZE - 7);
      ctx.moveTo(px + 6, py + 20);
      ctx.lineTo(px + TILE_SIZE - 6, py + 20);
      ctx.stroke();
      break;
    case 'battery': {
      drawBuildingShadow(ctx, px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 7, 4);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 8, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(px + 7, py + 5, TILE_SIZE - 14, 2);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      const isOff = state.weather.type === 'solar_flare';
      const chargePct = Math.max(0, Math.min(1, (state.batteryCharge ?? 300) / 600));
      const litBars = isOff ? 0 : Math.max(1, Math.round(chargePct * 4));
      for (let i = 0; i < 4; i++) {
        const barIdx = 3 - i;
        ctx.fillStyle = isOff ? '#ef4444' : barIdx < litBars ? '#10b981' : '#334155';
        ctx.fillRect(px + 9, py + 9 + i * 6, TILE_SIZE - 18, 4);
      }
      break;
    }
    case 'bed':
    case 'med_bed':
      drawBuildingShadow(ctx, px + 5, py + 3, TILE_SIZE - 10, TILE_SIZE - 5, 4);
      ctx.fillStyle = s.type === 'med_bed' ? '#475569' : '#6b3e1b';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 3, TILE_SIZE - 10, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(px + 6, py + 3.5, TILE_SIZE - 12, 2);
      ctx.strokeStyle = '#1e1208';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 6, TILE_SIZE - 16, 8, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(148,163,184,0.35)';
      ctx.fillRect(px + 10, py + 11, TILE_SIZE - 20, 2);
      ctx.fillStyle = s.type === 'med_bed' ? '#e2e8f0' : '#2563eb';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 15, TILE_SIZE - 16, TILE_SIZE - 20, 2.5);
      ctx.fill();
      ctx.fillStyle = s.type === 'med_bed' ? '#cbd5e1' : '#60a5fa';
      ctx.fillRect(px + 8, py + 15, TILE_SIZE - 16, 3.5);
      if (s.type === 'med_bed') {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cx - 5, cy + 4, 10, 3);
        ctx.fillRect(cx - 1.5, cy + 0.5, 3, 10);
      }
      break;
    case 'prison_bed': {
      // Steel cot frame, amber blanket, iron bar headboard indicator
      drawBuildingShadow(ctx, px + 5, py + 3, TILE_SIZE - 10, TILE_SIZE - 5, 4);
      // Brushed dark steel cot frame
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 3, TILE_SIZE - 10, TILE_SIZE - 6, 3.5);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      // Iron bar headboard indicator
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 6, py + 3.5, TILE_SIZE - 12, 3.5);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.4;
      for (let bx = px + 9; bx <= px + TILE_SIZE - 9; bx += 5.5) {
        ctx.beginPath();
        ctx.moveTo(bx, py + 3.5);
        ctx.lineTo(bx, py + 9.5);
        ctx.stroke();
      }
      // Thin canvas pillow
      ctx.fillStyle = '#d6d3d1';
      ctx.beginPath();
      ctx.roundRect(px + 9, py + 8.5, TILE_SIZE - 18, 6, 2);
      ctx.fill();
      // Amber prison blanket + fold trim
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 15.5, TILE_SIZE - 16, TILE_SIZE - 20.5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 8, py + 15.5, TILE_SIZE - 16, 3.2);
      // Subtle prisoner-cot stripe
      ctx.fillStyle = 'rgba(120, 53, 15, 0.5)';
      ctx.fillRect(px + 10, py + 23, TILE_SIZE - 20, 2);
      break;
    }
    case 'grave': {
      // Weathered carved stone mound + arched headstone + brass flower/plaque when occupied
      const occupied = Boolean(s.buriedName);
      // Soft ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.ellipse(cx + 1.5, cy + 5, 13, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      // Carved stone surround & earth/stone mound
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(px + 7, py + 13, TILE_SIZE - 14, TILE_SIZE - 17, 5);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = occupied ? '#64748b' : '#524940';
      ctx.beginPath();
      ctx.roundRect(px + 10, py + 16, TILE_SIZE - 20, TILE_SIZE - 23, 3.5);
      ctx.fill();

      // Arched carved headstone at north end
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx - 8, py + 15);
      ctx.lineTo(cx - 8, py + 9);
      ctx.arc(cx, py + 9, 8, Math.PI, 0, false);
      ctx.lineTo(cx + 8, py + 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Top bevel on headstone
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, py + 9, 6.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      if (occupied) {
        // Engraved brass memorial plaque on headstone
        ctx.fillStyle = '#eab308';
        ctx.fillRect(cx - 4.5, py + 8, 9, 3.5);
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(cx - 4.5, py + 8, 9, 3.5);
        // Soft brass/gold frontier flower resting on mound
        ctx.fillStyle = '#4d7c41';
        ctx.beginPath();
        ctx.moveTo(cx - 1, cy + 10);
        ctx.lineTo(cx + 3, cy + 4);
        ctx.strokeStyle = '#4d7c41';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f5a642';
        ctx.beginPath();
        ctx.arc(cx + 3, cy + 3.5, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx + 3, cy + 3.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle carved cross on empty headstone
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - 0.8, py + 6.5, 1.6, 5.5);
        ctx.fillRect(cx - 2.5, py + 8.2, 5, 1.5);
      }
      break;
    }
    case 'lamp': {
      // Tall brass/steel floor lamp with glowing warm bulb when powered, dim grey when unpowered
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 12, 8.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Weighted metallic pedestal base
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 10, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tall brass/steel stem
      ctx.fillStyle = '#b48a46';
      ctx.fillRect(cx - 1.8, cy - 6, 3.6, 16);
      ctx.strokeStyle = '#3f2e12';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(cx - 1.8, cy - 6, 3.6, 16);
      // Warm glow halo behind bulb when powered
      if (powered) {
        const glow = ctx.createRadialGradient(cx, cy - 8, 2, cx, cy - 8, 15);
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
        glow.addColorStop(0.55, 'rgba(245, 166, 66, 0.22)');
        glow.addColorStop(1, 'rgba(245, 166, 66, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy - 8, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      // Lamp bulb & top brass cap
      ctx.fillStyle = powered ? '#fef08a' : '#64748b';
      ctx.strokeStyle = powered ? '#d97706' : '#334155';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy - 8, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (powered) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx - 1.5, cy - 9.5, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Brass cap ring
      ctx.fillStyle = '#926d2f';
      ctx.fillRect(cx - 4.5, cy - 14, 9, 2.2);
      break;
    }
    case 'heater': {
      // Dark radiator housing with glowing orange-red heating coils when powered
      drawBuildingShadow(ctx, px + 5, py + 7, TILE_SIZE - 10, TILE_SIZE - 13, 4);
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 7, TILE_SIZE - 10, TILE_SIZE - 14, 4);
      ctx.fill();
      ctx.stroke();
      // Top bevel highlight
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(px + 7, py + 8, TILE_SIZE - 14, 2);
      // Recessed coil chamber
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 8, py + 11, TILE_SIZE - 16, TILE_SIZE - 21);

      const coilPulse = powered ? 0.8 + Math.sin(animTime * 6 + tile.x) * 0.2 : 0;
      for (let i = 0; i < 4; i++) {
        const cyCoil = py + 13.5 + i * 4;
        ctx.strokeStyle = powered
          ? `rgba(251, 113, 133, ${coilPulse})`
          : '#475569';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(px + 10, cyCoil);
        ctx.lineTo(px + TILE_SIZE - 10, cyCoil);
        ctx.stroke();
        if (powered) {
          ctx.strokeStyle = `rgba(253, 186, 116, ${coilPulse * 0.85})`;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
      // Status indicator LED
      ctx.fillStyle = powered ? '#f97316' : '#475569';
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE - 9, py + 9.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cooler': {
      // Brushed steel refrigeration unit with cyan frost grille & subtle cold vent when powered
      drawBuildingShadow(ctx, px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 7, 4);
      // Brushed steel casing
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 8, 4);
      ctx.fill();
      ctx.stroke();
      // Top metallic bevel highlight
      ctx.fillStyle = 'rgba(241, 245, 249, 0.35)';
      ctx.fillRect(px + 5, py + 5.5, TILE_SIZE - 10, 2.5);

      // Inner refrigeration intake grille
      ctx.fillStyle = powered ? '#0c4a6e' : '#334155';
      ctx.beginPath();
      ctx.roundRect(px + 7, py + 10, TILE_SIZE - 14, TILE_SIZE - 19, 2.5);
      ctx.fill();

      // Horizontal frost grille slats
      ctx.strokeStyle = powered ? '#38bdf8' : '#64748b';
      ctx.lineWidth = 1.6;
      for (let gy = py + 13; gy <= py + TILE_SIZE - 11; gy += 4) {
        ctx.beginPath();
        ctx.moveTo(px + 9, gy);
        ctx.lineTo(px + TILE_SIZE - 9, gy);
        ctx.stroke();
      }

      if (powered) {
        // Subtle cyan frost crystal + cold air vent wisps below unit
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 2.2, 0, Math.PI * 2);
        ctx.fill();

        const drift = (animTime * 10 + tile.x * 3) % 7;
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.55 - drift * 0.06})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx - 6, py + TILE_SIZE - 5 + drift * 0.6);
        ctx.lineTo(cx - 2, py + TILE_SIZE - 3 + drift * 0.6);
        ctx.moveTo(cx + 2, py + TILE_SIZE - 5 + ((drift + 3.5) % 7) * 0.6);
        ctx.lineTo(cx + 7, py + TILE_SIZE - 3 + ((drift + 3.5) % 7) * 0.6);
        ctx.stroke();
      }
      // Power LED
      ctx.fillStyle = powered ? '#22d3ee' : '#ef4444';
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE - 7.5, py + 7.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'campfire': {
      const flicker = Math.sin(animTime * 12 + tile.x) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.beginPath();
      ctx.ellipse(cx + 1, cy + 4, 14, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 10, cy + Math.sin(a) * 9, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + flicker * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx, cy - 1, 4.5 + flicker * 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'stove':
      drawBuildingShadow(ctx, px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 9, 4);
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, TILE_SIZE - 16);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, 2);
      ctx.fillStyle = powered ? '#f97316' : '#475569';
      ctx.beginPath();
      ctx.arc(px + 13, cy, 4, 0, Math.PI * 2);
      ctx.arc(px + 27, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'research_bench': {
      drawBuildingShadow(ctx, px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 9, 5);
      ctx.fillStyle = '#4c1d95';
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, TILE_SIZE - 16);
      ctx.fillStyle = 'rgba(233, 213, 255, 0.25)';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, 2);
      const pulse = powered ? 0.75 + Math.sin(animTime * 5) * 0.22 : 0.42;
      ctx.fillStyle = `rgba(192, 132, 252, ${pulse})`;
      ctx.fillRect(px + 10, py + 11, 14, 9);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 26, py + 13, 6, 12);
      break;
    }
    case 'ship_reactor': {
      const pulse = 0.65 + Math.sin(animTime * (state.shipLaunch.active ? 14 : 4)) * 0.35;
      drawBuildingShadow(ctx, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 3, 8);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 8);
      ctx.fill();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = `rgba(34, 211, 238, ${pulse})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'torch': {
      const flicker = Math.sin(animTime * 14 + tile.y) * 1.4;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 11, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 2.5, cy - 2, 5, 13);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(cx, cy - 5, 6 + flicker * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, cy - 6, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'turret': {
      let aimAngle = -Math.PI / 2;
      let bestD = 14;
      for (const h of state.pawns) {
        if ((h.faction !== 'raider' && h.faction !== 'animal') || h.dead || h.downed) continue;
        const d = Math.hypot(h.x - (tile.x + 0.5), h.y - (tile.y + 0.5));
        if (d < bestD) {
          bestD = d;
          aimAngle = Math.atan2(h.y - (tile.y + 0.5), h.x - (tile.x + 0.5));
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(cx + 1.5, cy + 4, 13, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
      ctx.fill();
      const ringColor = !powered
        ? '#ef4444'
        : state.research.unlocked.precision_turrets
          ? '#fbbf24'
          : '#38bdf8';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.fillRect(0, -3, 15, 6);
      ctx.strokeRect(0, -3, 15, 6);
      ctx.restore();

      ctx.fillStyle = ringColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mortar': {
      let aimAngle = -Math.PI / 3;
      let bestD = 26;
      for (const h of state.pawns) {
        if ((h.faction !== 'raider' && h.faction !== 'animal') || h.dead || h.downed) continue;
        const d = Math.hypot(h.x - (tile.x + 0.5), h.y - (tile.y + 0.5));
        if (d >= 5 && d < bestD) {
          bestD = d;
          aimAngle = Math.atan2(h.y - (tile.y + 0.5), h.x - (tile.x + 0.5));
        }
      }
      drawBuildingShadow(ctx, px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 5, 6);
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(px + 6, py + 4.5, TILE_SIZE - 12, 2);
      ctx.strokeStyle = '#1a2e05';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-4, -5, 20, 10);
      ctx.strokeRect(-4, -5, 20, 10);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(12, -3.5, 4, 7);
      ctx.restore();

      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  if (s.quality === 'masterwork') {
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('★', px + TILE_SIZE - 3, py + 11);
  }

  if (s.hp < s.maxHp) {
    const pct = Math.max(0, s.hp / s.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(px + 4, py + TILE_SIZE - 6, TILE_SIZE - 8, 4);
    ctx.fillStyle = pct > 0.5 ? '#22c55e' : '#ef4444';
    ctx.fillRect(px + 4, py + TILE_SIZE - 6, (TILE_SIZE - 8) * pct, 4);
  }
}

// ============================================================================
// 4-Stage Construction Blueprints & Designations
// ============================================================================

function drawBlueprint(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  const bp = tile.blueprint;
  if (!bp) return;
  const def = STRUCTURES[bp.structure];
  const pct = bp.workRequired > 0 ? Math.max(0, Math.min(1, bp.progress / bp.workRequired)) : 0;

  // Stage 1 (0–25%): Corner survey stakes & blueprint string line
  if (pct < 0.25) {
    ctx.fillStyle = pct > 0 ? 'rgba(212, 163, 83, 0.16)' : 'rgba(56, 189, 248, 0.16)';
    ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    ctx.strokeStyle = pct > 0 ? 'rgba(245, 166, 66, 0.8)' : 'rgba(56, 189, 248, 0.8)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.3;
    ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    ctx.setLineDash([]);

    // 4 Corner survey stakes
    const stakeCoords = [
      [px + 4, py + 4],
      [px + TILE_SIZE - 7, py + 4],
      [px + 4, py + TILE_SIZE - 7],
      [px + TILE_SIZE - 7, py + TILE_SIZE - 7],
    ];
    for (const [sx, sy] of stakeCoords) {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(sx, sy, 3.2, 4.2);
      ctx.fillStyle = '#f5a642';
      ctx.fillRect(sx, sy, 3.2, 1.5);
    }

    // Subtle foundation chalk marks once work has begun (>0%)
    if (pct > 0) {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 9, py + 9);
      ctx.lineTo(px + TILE_SIZE - 9, py + TILE_SIZE - 9);
      ctx.stroke();
    }
  } else if (pct < 0.6) {
    // Stage 2 (25–60%): Timber frame outline + diagonal cross-bracing
    ctx.fillStyle = 'rgba(180, 122, 58, 0.22)';
    ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    // Timber frame perimeter beams
    ctx.strokeStyle = '#b07b42';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);

    // Cross-bracing stud
    ctx.strokeStyle = 'rgba(146, 64, 14, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px + 5, py + TILE_SIZE - 5);
    ctx.lineTo(px + TILE_SIZE - 5, py + 5);
    ctx.moveTo(px + TILE_SIZE / 2, py + 5);
    ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE - 5);
    ctx.stroke();

    // Corner post caps
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px + 2.5, py + 2.5, 4.5, 4.5);
    ctx.fillRect(px + TILE_SIZE - 7, py + 2.5, 4.5, 4.5);
    ctx.fillRect(px + 2.5, py + TILE_SIZE - 7, 4.5, 4.5);
    ctx.fillRect(px + TILE_SIZE - 7, py + TILE_SIZE - 7, 4.5, 4.5);
  } else {
    // Stage 3 (60–99%): Rising shaded walls/body + scaffolding beam
    const rise = 0.55 + ((pct - 0.6) / 0.4) * 0.45;
    const bodyH = (TILE_SIZE - 6) * rise;
    const bodyY = py + TILE_SIZE - 3 - bodyH;

    // Soft drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(px + 4, py + TILE_SIZE - 2, TILE_SIZE - 6, 4);

    // Rising shaded body in structure material hue
    ctx.fillStyle = def?.color ?? '#8b5a2b';
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.roundRect(px + 3, bodyY, TILE_SIZE - 6, bodyH, 3);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Top bevel highlight
    ctx.fillStyle = 'rgba(255, 240, 210, 0.32)';
    ctx.fillRect(px + 4, bodyY + 1, TILE_SIZE - 8, 2.5);

    // Dark outline + diagonal scaffolding plank
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(px + 3, bodyY, TILE_SIZE - 6, bodyH);
    ctx.strokeStyle = '#d4a353';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 5, bodyY + 4);
    ctx.lineTo(px + TILE_SIZE - 5, bodyY + 4);
    ctx.stroke();
  }

  // Blueprint short label (fades slightly once structure body rises)
  const shortLabel = def?.shortName ?? 'Plan';
  ctx.fillStyle = pct >= 0.6 ? '#fef3c7' : '#e0f2fe';
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(shortLabel.toUpperCase(), px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 1);

  // Crisp brass construction progress bar whenever progress > 0
  if (pct > 0) {
    const barX = px + 4;
    const barY = py + TILE_SIZE - 7.5;
    const barW = TILE_SIZE - 8;
    ctx.fillStyle = 'rgba(12, 23, 38, 0.85)';
    ctx.fillRect(barX, barY, barW, 4.5);
    ctx.fillStyle = '#f5a642';
    ctx.fillRect(barX + 0.5, barY + 0.5, (barW - 1) * pct, 3.5);
    ctx.strokeStyle = 'rgba(212, 163, 83, 0.85)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(barX, barY, barW, 4.5);
  }
}

function drawDesignation(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  if (tile.designation === 'none') return;
  const color =
    tile.designation === 'chop'
      ? '#f59e0b'
      : tile.designation === 'mine'
        ? '#38bdf8'
        : tile.designation === 'harvest'
          ? '#4ade80'
          : '#ef4444';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

  ctx.fillStyle = color;
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  const symbol =
    tile.designation === 'chop'
      ? 'CHOP'
      : tile.designation === 'mine'
        ? 'MINE'
        : tile.designation === 'harvest'
          ? 'PICK'
          : 'X';
  ctx.fillText(symbol, px + TILE_SIZE / 2, py + 14);
}

// ============================================================================
// Upgraded 2.5D Living Pawns (`resolveAppearance`) + Postures & Speech Bubbles
// ============================================================================

const ACTIVE_WORK_JOBS = new Set<string>([
  'chop',
  'mine',
  'harvest',
  'sow',
  'build',
  'repair',
  'firefight',
  'deconstruct',
  'cook',
  'research',
  'tend',
  'clean',
  'bury',
]);

function drawHairStyle(
  ctx: CanvasRenderingContext2D,
  app: CharacterAppearance,
  bob: number
) {
  if (app.hatColor) {
    // Frontier cap / helmet with brim & highlight
    ctx.fillStyle = app.hatColor;
    ctx.beginPath();
    ctx.arc(0, -10.5 + bob, 8.2, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
    ctx.fillRect(-9.2, -10.5 + bob, 18.4, 2.4);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    return;
  }

  if (app.hairStyle === 'bald') return;

  ctx.fillStyle = app.hairColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.15;

  if (app.hairStyle === 'mohawk') {
    ctx.beginPath();
    ctx.roundRect(-2.4, -18.5 + bob, 4.8, 9.5, 2);
    ctx.fill();
    ctx.stroke();
    return;
  }

  // Base hair crown
  ctx.beginPath();
  ctx.arc(0, -10.2 + bob, 8.1, Math.PI * 0.88, Math.PI * 2.12);
  ctx.fill();
  ctx.stroke();

  // Style-specific silhouette accents
  if (app.hairStyle === 'bun') {
    ctx.beginPath();
    ctx.arc(0, -18.2 + bob, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (app.hairStyle === 'ponytail') {
    ctx.beginPath();
    ctx.ellipse(7.5, -9 + bob, 2.6, 4.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (app.hairStyle === 'braid') {
    ctx.beginPath();
    ctx.roundRect(5.2, -9.5 + bob, 3.2, 9.5, 1.5);
    ctx.fill();
    ctx.stroke();
  } else if (app.hairStyle === 'bob' || app.hairStyle === 'shaggy') {
    ctx.beginPath();
    ctx.roundRect(-8.4, -10.5 + bob, 2.8, 6.5, 1.2);
    ctx.roundRect(5.6, -10.5 + bob, 2.8, 6.5, 1.2);
    ctx.fill();
  } else if (app.hairStyle === 'curly' || app.hairStyle === 'tousled') {
    ctx.beginPath();
    ctx.arc(-5, -15.2 + bob, 2.8, 0, Math.PI * 2);
    ctx.arc(0, -16.6 + bob, 3.0, 0, Math.PI * 2);
    ctx.arc(5, -15.2 + bob, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle painterly hair specular highlight
  ctx.strokeStyle = app.hairHighlight;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, -10.8 + bob, 6.2, Math.PI * 1.18, Math.PI * 1.62);
  ctx.stroke();
}

function drawHeldWeapon(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  bob: number,
  angle: number
) {
  if (pawn.weapon === 'fists') return;
  ctx.save();
  ctx.translate(0, 2 + bob);
  ctx.rotate(angle);
  if (pawn.weapon === 'rifle') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, -2, 7, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(6, -1.5, 11, 3);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(6, -1.5, 11, 3);
  } else if (pawn.weapon === 'smg') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(1, -2.5, 10, 5);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(9, -1.2, 5, 2.4);
  } else if (pawn.weapon === 'charge_rifle') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -2.4, 13, 4.8);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(5, -1.1, 10, 2.2);
  } else if (pawn.weapon === 'pistol') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(2, -1.8, 9, 3.6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(2, 0.8, 3, 2.8);
  } else if (pawn.weapon === 'bow') {
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(5, 0, 7, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(6.2, -6.8);
    ctx.lineTo(6.2, 6.8);
    ctx.stroke();
  } else if (pawn.weapon === 'knife') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(1, -1.4, 4, 2.8);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(4.5, -2);
    ctx.lineTo(14, 0);
    ctx.lineTo(4.5, 2);
    ctx.closePath();
    ctx.fill();
  } else if (pawn.weapon === 'club') {
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.roundRect(2, -2.2, 12, 4.4, 2);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPawnBody(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  pawn: Pawn,
  isSelected: boolean,
  animTime: number,
  reducedMotion: boolean
) {
  const px = pawn.x * TILE_SIZE;
  const py = pawn.y * TILE_SIZE;
  const isSleeping = pawn.job.type === 'sleep' && !pawn.downed && !pawn.dead;
  const isWorking =
    !pawn.downed &&
    !pawn.dead &&
    !isSleeping &&
    pawn.path.length === 0 &&
    ACTIVE_WORK_JOBS.has(pawn.job.type);

  const walkBob =
    !reducedMotion && pawn.path.length > 0 && !pawn.downed && !pawn.dead
      ? Math.sin(pawn.bobPhase) * 2.2
      : 0;
  const workSwing = !reducedMotion && isWorking ? Math.sin(animTime * 11 + px * 0.1) : 0;
  const bob = walkBob + (isWorking ? Math.abs(workSwing) * -1.4 : 0);

  // Drafted weapon range circle when selected
  if (isSelected && pawn.faction === 'colony' && pawn.drafted && !pawn.dead) {
    const rangePx = WEAPONS[pawn.weapon].range * TILE_SIZE;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(px, py, rangePx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(px, py);

  if (isSelected) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 2, 16, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pawn.drafted) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 2, 15, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground shadow (widened when lying down)
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  if (isSleeping || pawn.downed || pawn.dead) {
    ctx.ellipse(0, 5, 14, 5.5, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0, 11, 10, 5, 0, 0, Math.PI * 2);
  }
  ctx.fill();

  if (pawn.downed || pawn.dead) {
    ctx.rotate(Math.PI / 2);
  } else if (isSleeping) {
    // Horizontal sleeping posture with gentle breathing
    const breath = reducedMotion ? 1 : 1 + Math.sin(animTime * 2.4 + px) * 0.03;
    ctx.translate(0, 2);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(breath, 1);
  } else if (isWorking && !reducedMotion) {
    ctx.rotate(workSwing * 0.09);
  }

  if (pawn.faction === 'pet') {
    const wag = reducedMotion ? 0 : Math.sin(animTime * 14) * 3;
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-8, 0 + bob);
    ctx.lineTo(-13, -4 + wag + bob);
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(0, 1 + bob, 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(7, -2 + bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(10.5, -2 + bob, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(4, -5 + bob);
    ctx.lineTo(4, 3 + bob);
    ctx.stroke();
  } else if (pawn.faction === 'animal') {
    ctx.fillStyle = pawn.shirtColor;
    ctx.beginPath();
    ctx.ellipse(0, bob, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(7, -2 + bob, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (pawn.faction === 'wildlife') {
    ctx.fillStyle = '#b47b48';
    ctx.beginPath();
    ctx.ellipse(0, 1 + bob, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#925e32';
    ctx.beginPath();
    ctx.arc(8, -4 + bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, -8 + bob);
    ctx.lineTo(12, -13 + bob);
    ctx.moveTo(7, -8 + bob);
    ctx.lineTo(4, -13 + bob);
    ctx.stroke();
  } else {
    // 2.5D Stylized Frontier Pawn synced with resolveAppearance(pawn)
    const app = getPawnAppearance(pawn);

    // Coat / Tunic body
    ctx.fillStyle = app.coatColor;
    ctx.beginPath();
    ctx.roundRect(-8.5, -2.5 + bob, 17, 14, 7);
    ctx.fill();

    // Outfit collar / lapel trim matching portrait appearance
    if (app.accessories.includes('collar_fur')) {
      ctx.fillStyle = app.trimColor;
      ctx.beginPath();
      ctx.roundRect(-7.5, -2.5 + bob, 15, 3.8, 2);
      ctx.fill();
    } else if (app.outfitStyle === 'medic_coat') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-5.5, 1.5 + bob, 4.5, 1.5);
      ctx.fillRect(-4, 0 + bob, 1.5, 4.5);
    } else if (app.accessories.includes('leather_strap')) {
      ctx.strokeStyle = app.trimColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -1.5 + bob);
      ctx.lineTo(6, 9.5 + bob);
      ctx.stroke();
    } else {
      // Subtle center coat lapel trim
      ctx.fillStyle = app.trimColor;
      ctx.fillRect(-1.5, -1 + bob, 3, 10.5);
    }

    // Subtle sunlit tunic highlight
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(-6.8, -1 + bob, 5.5, 10, 3.5);
    ctx.fill();

    // Crisp 1.8px ink outline
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8.5, -2.5 + bob, 17, 14, 7);
    ctx.stroke();

    // Composite Armor Plate overlay
    if (pawn.hasArmor) {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-7.2, 0.2 + bob, 14.4, 9.6, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.fillRect(-5.5, 1.4 + bob, 11, 2.2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    // Bionic Arm highlight (gleaming steel + cyan energy vein on right arm)
    if (app.hasBionicArm || pawn.hasBionic) {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(6.2, -0.5 + bob, 4.2, 9.5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(7.6, 1.5 + bob, 1.5, 5.5);
    }

    // Expressive 2.5D Head with portrait skin tone & subtle chin shading
    ctx.fillStyle = app.skinHex;
    ctx.beginPath();
    ctx.arc(0, -8 + bob, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = app.skinShade;
    ctx.beginPath();
    ctx.arc(0, -8 + bob, 8.1, Math.PI * 0.15, Math.PI * 0.85);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -8 + bob, 8.2, 0, Math.PI * 2);
    ctx.stroke();

    // Facial hair (matches Bram & bearded colonists)
    if (
      app.facialHair === 'full_beard' ||
      app.facialHair === 'trimmed_beard' ||
      app.facialHair === 'goatee'
    ) {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      const bw = app.facialHair === 'goatee' ? 4.2 : 6.8;
      ctx.arc(0, -5.2 + bob, bw, 0, Math.PI);
      ctx.fill();
    } else if (app.facialHair === 'mustache') {
      ctx.fillStyle = app.hairColor;
      ctx.fillRect(-3.2, -5.3 + bob, 6.4, 1.6);
    }

    // Hair / Hat synced with portrait
    drawHairStyle(ctx, app, bob);

    // Accessories on head (goggles / visor / glasses)
    if (app.accessories.includes('visor') || pawn.trait === 'Mechanoid') {
      ctx.fillStyle = pawn.trait === 'Mechanoid' ? '#22d3ee' : '#ef4444';
      ctx.fillRect(-5.2, -8.8 + bob, 10.4, 2.5);
    } else if (isSleeping) {
      // Closed peaceful eyes
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4.2, -7.2 + bob);
      ctx.lineTo(-1.4, -7.2 + bob);
      ctx.moveTo(1.4, -7.2 + bob);
      ctx.lineTo(4.2, -7.2 + bob);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-3.4, -7.8 + bob, 2, 2);
      ctx.fillStyle = app.hasBionicEye || pawn.hasBionic ? '#22d3ee' : '#0f172a';
      ctx.fillRect(1.5, -7.8 + bob, 2, 2);
      if (app.accessories.includes('goggles')) {
        ctx.strokeStyle = '#d4a353';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(-4.6, -11.8 + bob, 3.8, 2.5);
        ctx.strokeRect(0.8, -11.8 + bob, 3.8, 2.5);
      } else if (app.accessories.includes('glasses')) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(-4.5, -8.8 + bob, 3.6, 3);
        ctx.strokeRect(0.9, -8.8 + bob, 3.6, 3);
      }
    }

    // Carried resource bundle in front of colonist
    if (pawn.carrying && !isSleeping && !pawn.downed && !pawn.dead) {
      ctx.fillStyle =
        pawn.carrying.type === 'wood'
          ? '#92400e'
          : pawn.carrying.type === 'steel'
            ? '#64748b'
            : pawn.carrying.type === 'medicine'
              ? '#ef4444'
              : '#f97316';
      ctx.beginPath();
      ctx.roundRect(-6, 4 + bob, 12, 8, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Active worker tool swing hint when working without weapon drawn
    if (isWorking && !pawn.drafted && !pawn.carrying) {
      ctx.save();
      ctx.translate(6, 2 + bob);
      ctx.rotate(-0.4 + workSwing * 0.7);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(-1, -7, 2.2, 10);
      ctx.fillStyle = pawn.job.type === 'research' ? '#c084fc' : '#cbd5e1';
      ctx.fillRect(-3.5, -9, 7, 3.2);
      ctx.restore();
    } else if (!isSleeping && !pawn.downed && !pawn.dead && pawn.weapon !== 'fists') {
      // Visible held weapon matching portrait loadout (aimed in combat/draft, relaxed side-carry otherwise)
      const combatStance =
        pawn.drafted || pawn.faction === 'raider' || pawn.job.type === 'attack' || pawn.job.type === 'hunt';
      const weaponAngle = combatStance ? pawn.facing : 0.45;
      drawHeldWeapon(ctx, pawn, bob, weaponAngle);
    }
  }

  ctx.restore();

  if (pawn.dead) return;

  // Hunt target badge on wildlife
  if (pawn.faction === 'wildlife' && pawn.markedForHunt) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, py, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cover shield indicator
  if (pawn.drafted && pawn.inCover) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🛡', px + 14, py - 10);
  }

  // Sleeping floating Zzz
  if (isSleeping) {
    const zOff = reducedMotion ? 3 : (animTime * 10) % 12;
    const zAlpha = reducedMotion ? 0.9 : 1 - zOff / 14;
    ctx.fillStyle = `rgba(147, 197, 253, ${Math.max(0.25, zAlpha)})`;
    ctx.font = 'bold 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Zzz', px + 11, py - 12 - zOff * 0.55);
  }

  // Downed pulsing red medical cross
  if (pawn.downed) {
    const pulse = reducedMotion ? 1 : 0.72 + Math.sin(animTime * 7) * 0.28;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#fef2f2';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py - 14, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(px - 4, py - 15.3, 8, 2.6);
    ctx.fillRect(px - 1.3, py - 18, 2.6, 8);
    ctx.restore();
  }

  // Active work progress bar above working colonist
  if (
    pawn.faction === 'colony' &&
    pawn.job.progress !== undefined &&
    pawn.job.progressMax &&
    pawn.job.progress > 0 &&
    pawn.path.length === 0
  ) {
    const pct = Math.min(1, pawn.job.progress / pawn.job.progressMax);
    ctx.fillStyle = 'rgba(12, 23, 38, 0.8)';
    ctx.fillRect(px - 12, py - 27, 24, 3.8);
    ctx.fillStyle = pawn.job.type === 'research' ? '#c084fc' : '#f5a642';
    ctx.fillRect(px - 12, py - 27, 24 * pct, 3.8);
  }

  // Speech bubble cleanly above head when active
  if (pawn.speechBubble && pawn.speechBubble.until > state.gameTime) {
    const sb = pawn.speechBubble;
    const raw = sb.text ? `${sb.icon} ${sb.text}` : sb.icon;
    const bubbleText = raw.length > 22 ? raw.slice(0, 21) + '…' : raw;
    ctx.save();
    ctx.font = '600 9px Inter, sans-serif';
    const bw = Math.max(20, ctx.measureText(bubbleText).width + 10);
    const bh = 15;
    const bx = px - bw / 2;
    const by = py - 38;
    ctx.fillStyle = 'rgba(248, 243, 233, 0.96)';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 5);
    ctx.fill();
    ctx.stroke();
    // Tiny speech tail
    ctx.fillStyle = 'rgba(248, 243, 233, 0.96)';
    ctx.beginPath();
    ctx.moveTo(px - 3, by + bh - 0.5);
    ctx.lineTo(px + 3, by + bh - 0.5);
    ctx.lineTo(px, by + bh + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.fillText(bubbleText, px, by + 10.5);
    ctx.restore();
  }
}

// ============================================================================
// 2-Pass Screen-Space Crowd Label Anti-Overlap + Zoom LOD
// ============================================================================

interface ScreenPawnLabel {
  pawn: Pawn;
  isSelected: boolean;
  priority: number;
  sx: number;
  sy: number;
  baseY: number;
  boxY: number;
  boxW: number;
  boxH: number;
  labelText: string;
  jobText: string | null;
  showHpBar: boolean;
  showName: boolean;
}

function drawScreenPawnLabels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  selectedPawnIds: string[],
  shakeX: number,
  shakeY: number
) {
  const zoom = camera.zoom;
  const showNames = zoom >= 0.72;
  const showJobSub = zoom > 1.05;

  const entries: ScreenPawnLabel[] = [];
  ctx.save();

  for (const pawn of state.pawns) {
    if (pawn.dead) continue;
    const isSelected = selectedPawnIds.includes(pawn.id);
    if (pawn.faction === 'wildlife' && !isSelected && !pawn.markedForHunt) continue;

    const sx = (pawn.x * TILE_SIZE - camera.x) * zoom + width / 2 + shakeX;
    const sy = (pawn.y * TILE_SIZE - camera.y) * zoom + height / 2 + shakeY;
    if (sx < -60 || sx > width + 60 || sy < -60 || sy > height + 60) continue;

    const showHpBar =
      pawn.hp < pawn.maxHp || pawn.faction === 'raider' || pawn.faction === 'animal' || pawn.downed;

    // Priority: selected > drafted/downed > colonists > traders/visitors/pets > raiders/other
    let priority = 20;
    if (isSelected) priority = 100;
    else if (pawn.drafted || pawn.downed) priority = 80;
    else if (pawn.faction === 'colony') priority = 60;
    else if (pawn.faction === 'trader' || pawn.faction === 'visitor' || pawn.faction === 'pet') {
      priority = 40;
    }

    const labelText =
      pawn.faction === 'trader'
        ? `💰 ${pawn.name}`
        : pawn.faction === 'visitor'
          ? `🧭 ${pawn.name}`
          : pawn.name;

    let jobText: string | null = null;
    if (
      showJobSub &&
      pawn.faction === 'colony' &&
      !pawn.downed &&
      !pawn.drafted &&
      pawn.job.type !== 'idle' &&
      pawn.job.label
    ) {
      jobText = pawn.job.label.length > 16 ? pawn.job.label.slice(0, 15) + '…' : pawn.job.label;
    }

    ctx.font = '600 10px Inter, sans-serif';
    const nameW = showNames ? ctx.measureText(labelText).width + 10 : 0;
    let jobW = 0;
    if (jobText) {
      ctx.font = '600 8px Inter, sans-serif';
      jobW = ctx.measureText(jobText).width + 8;
    }
    const boxW = showNames ? Math.max(nameW, jobW) : 28;
    const boxH = showNames ? (jobText ? 24.5 : 13.5) : 5;
    const baseY = sy + Math.max(12, Math.min(20, 14 * zoom));

    entries.push({
      pawn,
      isSelected,
      priority,
      sx,
      sy,
      baseY,
      boxY: baseY,
      boxW,
      boxH,
      labelText,
      jobText,
      showHpBar,
      showName: showNames,
    });
  }

  // Sort high-priority first; deterministic top-to-bottom tie-breaker
  entries.sort((a, b) => b.priority - a.priority || a.sy - b.sy || a.sx - b.sx);

  // Resolve screen-space overlapping label boxes
  const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  if (showNames) {
    const maxY = height - 62;
    const minY = 46;
    for (const entry of entries) {
      let y = Math.max(minY, Math.min(maxY - entry.boxH, entry.baseY));
      const halfW = entry.boxW / 2 + 2;
      const step = entry.boxH + 2;
      const nudgeDir = y + step * 2 > maxY ? -1 : 1;

      for (let attempt = 0; attempt < 5; attempt++) {
        const x0 = entry.sx - halfW;
        const x1 = entry.sx + halfW;
        const y0 = y;
        const y1 = y + entry.boxH;
        let hit = false;
        for (let j = 0; j < placed.length; j++) {
          const p = placed[j];
          if (x0 < p.x1 && x1 > p.x0 && y0 < p.y1 && y1 > p.y0) {
            hit = true;
            break;
          }
        }
        if (!hit) break;
        y += step * nudgeDir;
        y = Math.max(minY, Math.min(maxY - entry.boxH, y));
      }

      entry.boxY = y;
      placed.push({
        x0: entry.sx - halfW,
        y0: y,
        x1: entry.sx + halfW,
        y1: y + entry.boxH,
      });
    }
  }

  // Draw in reverse priority order so highest priority labels render on top
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const p = e.pawn;

    // HP Bar above pawn head (visible at ALL zoom levels including < 0.72!)
    if (e.showHpBar) {
      const pct = Math.max(0, Math.min(1, p.hp / p.maxHp));
      const barW = Math.max(22, Math.min(30, 26 * zoom));
      const barY = e.sy - Math.max(15, Math.min(26, 20 * zoom));
      ctx.fillStyle = 'rgba(12, 23, 38, 0.8)';
      ctx.fillRect(e.sx - barW / 2, barY, barW, 4);
      ctx.fillStyle =
        p.faction === 'colony' ? (pct > 0.45 ? '#22c55e' : '#ef4444') : '#ef4444';
      ctx.fillRect(e.sx - barW / 2 + 0.5, barY + 0.5, (barW - 1) * pct, 3);
    }

    if (!e.showName) continue;

    // Subtle tether if nudged cleanly out of a crowd
    if (Math.abs(e.boxY - e.baseY) > 6) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(e.sx, e.sy + 10);
      ctx.lineTo(e.sx, e.boxY);
      ctx.stroke();
    }

    // Name pill
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    const nameW = ctx.measureText(e.labelText).width + 10;
    ctx.fillStyle =
      p.faction === 'colony'
        ? p.drafted
          ? 'rgba(14, 116, 144, 0.92)'
          : e.isSelected
            ? 'rgba(30, 41, 59, 0.96)'
            : 'rgba(12, 23, 38, 0.86)'
        : p.faction === 'trader'
          ? 'rgba(180, 83, 9, 0.94)'
          : p.faction === 'visitor'
            ? 'rgba(15, 118, 110, 0.94)'
            : p.faction === 'wildlife'
              ? 'rgba(120, 53, 15, 0.88)'
              : 'rgba(153, 27, 27, 0.92)';

    ctx.beginPath();
    ctx.roundRect(e.sx - nameW / 2, e.boxY, nameW, 13.5, 4);
    ctx.fill();

    if (e.isSelected) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(e.labelText, e.sx, e.boxY + 10);

    // Compact job subtitle at zoomed-in LOD (> 1.05)
    if (e.jobText) {
      ctx.font = '600 8px Inter, sans-serif';
      const jw = ctx.measureText(e.jobText).width + 7;
      ctx.fillStyle = 'rgba(11, 15, 22, 0.78)';
      ctx.beginPath();
      ctx.roundRect(e.sx - jw / 2, e.boxY + 14.2, jw, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#f5a642';
      ctx.fillText(e.jobText, e.sx, e.boxY + 21.6);
    }
  }

  ctx.restore();
}

// ============================================================================
// Hollow-Wall Drag Preview & Per-Tile Validation
// ============================================================================

function isTileValidForTool(
  state: GameState,
  tx: number,
  ty: number,
  tool: ActiveTool,
  structOverride?: StructureType
): boolean {
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;
  const tile = state.tiles[ty][tx];

  if (tool.category === 'build' || structOverride) {
    const structType = structOverride ?? (tool.category === 'build' ? tool.structure : 'wood_wall');
    const def = STRUCTURES[structType];
    if (def.requiresTech && !state.research.unlocked[def.requiresTech]) return false;
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (tile.blueprint) return false;
    const isFloor = structType === 'wood_floor' || structType === 'stone_floor';
    const replacingWallWithDoor =
      structType === 'door' &&
      tile.structure &&
      (tile.structure.type === 'wood_wall' || tile.structure.type === 'stone_wall');
    if (isFloor) return tile.terrain !== structType;
    if (tile.structure && !replacingWallWithDoor) return false;
    return true;
  }

  if (tool.category === 'zones') {
    if (tool.zone === 'clear') return tile.zone !== 'none';
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (
      tool.zone === 'grow' &&
      (tile.terrain === 'wood_floor' || tile.terrain === 'stone_floor' || tile.terrain === 'sand')
    ) {
      return false;
    }
    return true;
  }

  if (tool.category === 'orders') {
    if (tool.action === 'chop') return tile.natural === 'tree';
    if (tool.action === 'mine') return tile.natural === 'rock' || tile.natural === 'steel_ore';
    if (tool.action === 'harvest') {
      return tile.natural === 'berry_bush' || tile.natural === 'crop_rice';
    }
    if (tool.action === 'deconstruct') return Boolean(tile.structure);
    if (tool.action === 'cancel') return tile.designation !== 'none' || Boolean(tile.blueprint);
    return true;
  }

  return true;
}

function renderDragPreview(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  dragRect: DragRect,
  activeTool: ActiveTool
) {
  if (activeTool.category === 'select') return;

  interface PreviewCell {
    x: number;
    y: number;
    valid: boolean;
  }

  const cells: PreviewCell[] = [];
  const totalCost: Partial<Record<ResourceType, number>> = {};

  if (activeTool.category === 'prefab') {
    const prefab = ROOM_PREFABS.find((p) => p.id === activeTool.prefab);
    if (!prefab) return;
    const baseX = dragRect.x1;
    const baseY = dragRect.y1;
    for (const c of prefab.cells) {
      const tx = baseX + c.dx;
      const ty = baseY + c.dy;
      const valid = isTileValidForTool(state, tx, ty, activeTool, c.structure);
      cells.push({ x: tx, y: ty, valid });
      if (valid) {
        const def = STRUCTURES[c.structure];
        for (const [k, v] of Object.entries(def.cost)) {
          const rk = k as ResourceType;
          totalCost[rk] = (totalCost[rk] ?? 0) + (v ?? 0);
        }
      }
    }
  } else {
    // Uses getDragTiles so 3x3+ wood_wall/stone_wall highlights ONLY the hollow perimeter!
    const coords = getDragTiles(
      dragRect.x0,
      dragRect.y0,
      dragRect.x1,
      dragRect.y1,
      activeTool
    );
    const buildDef = activeTool.category === 'build' ? STRUCTURES[activeTool.structure] : null;
    for (const pt of coords) {
      const valid = isTileValidForTool(state, pt.x, pt.y, activeTool);
      cells.push({ x: pt.x, y: pt.y, valid });
      if (valid && buildDef) {
        for (const [k, v] of Object.entries(buildDef.cost)) {
          const rk = k as ResourceType;
          totalCost[rk] = (totalCost[rk] ?? 0) + (v ?? 0);
        }
      }
    }
  }

  if (cells.length === 0) return;

  let canPay = true;
  const costParts: string[] = [];
  for (const [k, v] of Object.entries(totalCost)) {
    const req = v ?? 0;
    if (req <= 0) continue;
    const have = state.resources[k as ResourceType] ?? 0;
    if (have < req) canPay = false;
    costParts.push(`${req}${k[0].toUpperCase()}`);
  }

  let validCount = 0;
  let minPx = Infinity;
  let maxPx = -Infinity;
  let minPy = Infinity;

  for (const c of cells) {
    const txPx = c.x * TILE_SIZE;
    const tyPx = c.y * TILE_SIZE;
    if (txPx < minPx) minPx = txPx;
    if (txPx + TILE_SIZE > maxPx) maxPx = txPx + TILE_SIZE;
    if (tyPx < minPy) minPy = tyPx;

    const ok = c.valid && canPay;
    if (c.valid) validCount++;

    ctx.fillStyle = ok ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.3)';
    ctx.fillRect(txPx + 1, tyPx + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    ctx.strokeStyle = ok ? '#f5a642' : '#ef4444';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(txPx + 1.5, tyPx + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);

    if (!c.valid) {
      // Blocked tile X mark
      ctx.strokeStyle = 'rgba(252, 165, 165, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(txPx + 9, tyPx + 9);
      ctx.lineTo(txPx + TILE_SIZE - 9, tyPx + TILE_SIZE - 9);
      ctx.moveTo(txPx + TILE_SIZE - 9, tyPx + 9);
      ctx.lineTo(txPx + 9, tyPx + TILE_SIZE - 9);
      ctx.stroke();
    }
  }

  // Crisp floating tile-count pill above selection
  const tileWord = cells.length === 1 ? 'tile' : 'tiles';
  const countLabel = `${cells.length} ${tileWord}`;
  const pillText =
    costParts.length > 0 ? `${countLabel} · ${costParts.join(' ')}` : countLabel;
  const allGood = validCount > 0 && canPay;

  ctx.save();
  ctx.font = 'bold 10.5px Inter, sans-serif';
  const tw = ctx.measureText(pillText).width + 14;
  const centerX = (minPx + maxPx) / 2;
  const bx = centerX - tw / 2;
  const by = minPy - 22;

  ctx.fillStyle = 'rgba(12, 23, 38, 0.94)';
  ctx.beginPath();
  ctx.roundRect(bx, by, tw, 17, 6);
  ctx.fill();
  ctx.strokeStyle = allGood ? '#34d399' : '#ef4444';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = allGood ? '#f8f3e9' : '#fca5a5';
  ctx.textAlign = 'center';
  ctx.fillText(pillText, centerX, by + 12);
  ctx.restore();
}

// ============================================================================
// Quarter-Res Offscreen Night Lighting (Midnight Navy #0C1726 + Warm Amber Halos)
// ============================================================================

interface WorldLight {
  wx: number;
  wy: number;
  r: number;
  haloColor: string;
  haloAlpha: number;
}

function collectWorldLights(
  state: GameState,
  powered: boolean,
  animTime: number,
  reducedMotion: boolean
): WorldLight[] {
  const idx = getColonyIndex(state);
  const lights: WorldLight[] = [];
  const flick = reducedMotion ? 0 : Math.sin(animTime * 11) * 5;

  const pushStructLights = (
    st: StructureType,
    radiusTiles: number,
    haloColor: string,
    haloAlpha: number,
    jitter = false
  ) => {
    const tiles = idx.structureTiles[st];
    if (!tiles) return;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const f = jitter && !reducedMotion ? Math.sin(animTime * 10 + t.x * 1.7 + t.y) * 6 : 0;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: radiusTiles * TILE_SIZE + f,
        haloColor,
        haloAlpha,
      });
    }
  };

  pushStructLights('campfire', 6.2, '245, 166, 66', 0.24, true);
  pushStructLights('torch', 6.8, '245, 166, 66', 0.22, true);
  if (powered) {
    pushStructLights('lamp', 7.5, '245, 166, 66', 0.2, false);
    pushStructLights('heater', 2.8, '251, 146, 60', 0.18, false);
    pushStructLights('stove', 2.8, '245, 166, 66', 0.14, false);
  }
  pushStructLights(
    'ship_reactor',
    state.shipLaunch.active ? 8.5 : 7.0,
    '56, 189, 248',
    state.shipLaunch.active ? 0.28 : 0.18,
    false
  );
  pushStructLights(
    'research_bench',
    powered ? 3.2 : 2.0,
    powered ? '192, 132, 252' : '245, 166, 66',
    powered ? 0.16 : 0.1,
    false
  );

  for (let i = 0; i < idx.fireTiles.length; i++) {
    const t = idx.fireTiles[i];
    lights.push({
      wx: (t.x + 0.5) * TILE_SIZE,
      wy: (t.y + 0.5) * TILE_SIZE,
      r: 4.5 * TILE_SIZE + flick,
      haloColor: '249, 115, 22',
      haloAlpha: 0.26,
    });
  }

  return lights;
}

function renderNightLighting(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  darkness: number,
  powered: boolean,
  animTime: number,
  reducedMotion: boolean,
  shakeX: number,
  shakeY: number
) {
  if (darkness <= 0.01) return;
  const clampedDarkness = Math.min(0.62, darkness);
  const lights = collectWorldLights(state, powered, animTime, reducedMotion);

  const lc = getLightCanvas(width, height);
  if (lc) {
    const { canvas, ctx: lctx, w: lw, h: lh } = lc;
    lctx.clearRect(0, 0, lw, lh);

    // 1. Deep readable midnight navy #0C1726 fill at controlled alpha (max 0.62)
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = clampedDarkness;
    lctx.fillStyle = '#0C1726';
    lctx.fillRect(0, 0, lw, lh);

    // 2. Punch warm clear visibility pools using destination-out radial gradients
    lctx.globalCompositeOperation = 'destination-out';
    lctx.globalAlpha = 1;

    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      const sx = (l.wx - camera.x) * camera.zoom + width / 2 + shakeX;
      const sy = (l.wy - camera.y) * camera.zoom + height / 2 + shakeY;
      const sr = l.r * camera.zoom;
      if (sx + sr < 0 || sx - sr > width || sy + sr < 0 || sy - sr > height) continue;

      const qx = sx / 4;
      const qy = sy / 4;
      const qr = Math.max(2, sr / 4);
      const grad = lctx.createRadialGradient(qx, qy, qr * 0.12, qx, qy, qr);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.arc(qx, qy, qr, 0, Math.PI * 2);
      lctx.fill();
    }

    lctx.globalCompositeOperation = 'source-over';

    // 3. Composite quarter-res lighting mask smoothly onto main canvas
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(canvas, 0, 0, width, height);
    ctx.restore();
  } else {
    // Fallback if document is unavailable
    ctx.fillStyle = `rgba(12, 23, 38, ${clampedDarkness})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 4. Layer subtle warm amber (#F5A642) radial glow halos over active hearths/lamps
  const haloScale = Math.min(1, clampedDarkness / 0.48);
  ctx.save();
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const sx = (l.wx - camera.x) * camera.zoom + width / 2 + shakeX;
    const sy = (l.wy - camera.y) * camera.zoom + height / 2 + shakeY;
    const sr = l.r * 0.78 * camera.zoom;
    if (sx + sr < 0 || sx - sr > width || sy + sr < 0 || sy - sr > height) continue;

    const a = l.haloAlpha * haloScale;
    const grad = ctx.createRadialGradient(sx, sy, Math.max(2, sr * 0.08), sx, sy, sr);
    grad.addColorStop(0, `rgba(${l.haloColor}, ${a.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${l.haloColor}, ${(a * 0.42).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${l.haloColor}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================================
// Offscreen Minimap Terrain Cache & Tactical Minimap
// ============================================================================

export function getMinimapRect(width: number, height: number) {
  const isNarrow = width < 540;
  const mw = isNarrow ? 92 : 108;
  const mh = isNarrow ? 62 : 72;
  const mx = width - mw - 10;
  const my = height - mh - (isNarrow ? 64 : 56);
  return { mx, my, mw, mh };
}

function getOrBuildMinimapTerrainCache(state: GameState): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cw = state.width * 2;
  const ch = state.height * 2;
  const key = `${state.colonyId ?? 'default'}:${state.gridVersion ?? 0}:${state.width}x${state.height}`;

  if (
    minimapCache &&
    minimapCache.key === key &&
    minimapCache.tilesRef === state.tiles &&
    minimapCache.width === cw &&
    minimapCache.height === ch
  ) {
    return minimapCache.canvas;
  }

  if (!minimapCache) {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    minimapCache = { canvas, ctx, key: '', tilesRef: state.tiles, width: cw, height: ch };
  } else if (minimapCache.width !== cw || minimapCache.height !== ch) {
    minimapCache.canvas.width = cw;
    minimapCache.canvas.height = ch;
    minimapCache.width = cw;
    minimapCache.height = ch;
  }

  const mctx = minimapCache.ctx;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.width; x++) {
      const t = row[x];
      if (t.structure) {
        const st = t.structure.type;
        if (st === 'ship_reactor') mctx.fillStyle = '#22d3ee';
        else if (st === 'turret' || st === 'mortar') mctx.fillStyle = '#38bdf8';
        else if (st === 'campfire' || st === 'torch' || st === 'lamp') mctx.fillStyle = '#f5a642';
        else mctx.fillStyle = '#e2e8f0';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        mctx.fillStyle = t.natural === 'steel_ore' ? '#60a5fa' : '#57534e';
      } else if (t.terrain === 'water') {
        mctx.fillStyle = '#256091';
      } else if (t.terrain === 'snow') {
        mctx.fillStyle = '#cbd5e1';
      } else if (t.terrain === 'sand') {
        mctx.fillStyle = '#b49c68';
      } else if (t.terrain === 'wood_floor') {
        mctx.fillStyle = '#8f6239';
      } else if (t.terrain === 'stone_floor') {
        mctx.fillStyle = '#7d8794';
      } else if (t.zone === 'grow') {
        mctx.fillStyle = '#22c55e';
      } else if (t.zone === 'stockpile') {
        mctx.fillStyle = '#0284c7';
      } else {
        mctx.fillStyle = '#365a2e';
      }
      mctx.fillRect(x * 2, y * 2, 2, 2);
    }
  }

  minimapCache.key = key;
  minimapCache.tilesRef = state.tiles;
  return minimapCache.canvas;
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera
) {
  const { mx, my, mw, mh } = getMinimapRect(width, height);
  const sx = mw / state.width;
  const sy = mh / state.height;

  ctx.save();
  ctx.fillStyle = 'rgba(12, 23, 38, 0.9)';
  ctx.strokeStyle = 'rgba(212, 163, 83, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mx - 3, my - 3, mw + 6, mh + 6, 8);
  ctx.fill();
  ctx.stroke();

  const cachedCanvas = getOrBuildMinimapTerrainCache(state);
  if (cachedCanvas) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cachedCanvas, mx, my, mw, mh);
    ctx.imageSmoothingEnabled = true;
  }

  // Live fire dots (via O(fireTiles) colony index)
  const fireTiles = getColonyIndex(state).fireTiles;
  if (fireTiles.length > 0) {
    ctx.fillStyle = '#fb923c';
    for (let i = 0; i < fireTiles.length; i++) {
      const ft = fireTiles[i];
      ctx.fillRect(mx + ft.x * sx, my + ft.y * sy, Math.max(2, sx), Math.max(2, sy));
    }
  }

  // Live pawn dots
  for (const p of state.pawns) {
    if (p.dead) continue;
    ctx.fillStyle =
      p.faction === 'colony'
        ? '#4ade80'
        : p.faction === 'trader'
          ? '#facc15'
          : p.faction === 'visitor'
            ? '#2dd4bf'
            : p.faction === 'pet'
              ? '#f472b6'
              : p.faction === 'wildlife'
                ? '#fbbf24'
                : p.downed
                  ? '#f59e0b'
                  : '#ef4444';
    ctx.beginPath();
    ctx.arc(mx + p.x * sx, my + p.y * sy, p.faction === 'colony' ? 2.4 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Camera viewport box
  const viewW = (width / camera.zoom / TILE_SIZE) * sx;
  const viewH = (height / camera.zoom / TILE_SIZE) * sy;
  const viewX = mx + (camera.x / TILE_SIZE) * sx - viewW / 2;
  const viewY = my + (camera.y / TILE_SIZE) * sy - viewH / 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.max(mx, viewX),
    Math.max(my, viewY),
    Math.min(mw, viewW),
    Math.min(mh, viewH)
  );
  ctx.restore();
}

// ============================================================================
// Clustered Off-Screen Threat Edge Chevron Pills
// ============================================================================

interface ThreatCluster {
  ex: number;
  ey: number;
  sumX: number;
  sumY: number;
  count: number;
}

function drawOffscreenHostileArrows(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  showMinimap: boolean,
  animTime: number,
  reducedMotion: boolean
) {
  const padL = 36;
  const padR = 36;
  const padT = 66;
  const padB = 82;
  const cx = width / 2;
  const cy = height / 2;
  const halfSafeW = Math.max(20, width / 2 - padR);
  const halfSafeH = Math.max(20, (height - padT - padB) / 2);
  const centerY = padT + halfSafeH;

  const minimap = showMinimap ? getMinimapRect(width, height) : null;
  const clusters: ThreatCluster[] = [];

  for (const p of state.pawns) {
    if ((p.faction !== 'raider' && p.faction !== 'animal') || p.dead || p.downed) continue;
    const sx = (p.x * TILE_SIZE - camera.x) * camera.zoom + cx;
    const sy = (p.y * TILE_SIZE - camera.y) * camera.zoom + cy;
    if (sx >= 24 && sx <= width - 24 && sy >= 48 && sy <= height - 62) continue;

    // Intersect ray from viewport center to hostile with inset safe edge rectangle
    const dx = sx - cx;
    const dy = sy - centerY;
    const scaleX = dx !== 0 ? halfSafeW / Math.abs(dx) : Infinity;
    const scaleY = dy !== 0 ? halfSafeH / Math.abs(dy) : Infinity;
    const t = Math.min(scaleX, scaleY, 1);

    let ex = Math.max(padL, Math.min(width - padR, cx + dx * t));
    let ey = Math.max(padT, Math.min(height - padB, centerY + dy * t));

    // Avoid overlapping the minimap box
    if (minimap && ex > minimap.mx - 28 && ey > minimap.my - 24) {
      ey = Math.max(padT, minimap.my - 26);
    }

    // Merge into nearby cluster within 54px
    let merged = false;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      if (Math.hypot(c.ex - ex, c.ey - ey) < 54) {
        c.count++;
        c.ex = (c.ex * (c.count - 1) + ex) / c.count;
        c.ey = (c.ey * (c.count - 1) + ey) / c.count;
        c.sumX += sx;
        c.sumY += sy;
        merged = true;
        break;
      }
    }
    if (!merged) {
      clusters.push({ ex, ey, sumX: sx, sumY: sy, count: 1 });
    }
  }

  if (clusters.length === 0) return;

  const pulse = reducedMotion ? 1 : 0.88 + Math.sin(animTime * 6) * 0.12;
  ctx.save();
  ctx.font = 'bold 10.5px Inter, sans-serif';
  ctx.textAlign = 'center';

  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const targetX = c.sumX / c.count;
    const targetY = c.sumY / c.count;
    const angle = Math.atan2(targetY - c.ey, targetX - c.ex);
    const label = `⚔ ${c.count}`;
    const pillW = Math.max(36, ctx.measureText(label).width + 14);
    const pillH = 20;

    ctx.save();
    ctx.globalAlpha = pulse;

    // Outward directional chevron pointer
    const tipDist = pillW / 2 + 7;
    const tipX = c.ex + Math.cos(angle) * tipDist;
    const tipY = c.ey + Math.sin(angle) * (pillH / 2 + 7);
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4.5, -5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Crimson rounded pill badge
    ctx.fillStyle = 'rgba(153, 27, 27, 0.94)';
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(c.ex - pillW / 2, c.ey - pillH / 2, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef2f2';
    ctx.fillText(label, c.ex, c.ey + 3.8);
    ctx.restore();
  }

  ctx.restore();
}

// ============================================================================
// Main Render Entry Point (Preserves Exact Public Signature)
// ============================================================================

export function renderGame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  selectedPawnIds: string[],
  activeTool: ActiveTool,
  dragRect: DragRect | null,
  showOverlay = false,
  showMinimap = true
) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f1419';
  ctx.fillRect(0, 0, width, height);

  const reducedMotion = Boolean(state.hudPrefs?.reducedMotion);
  const noShake = Boolean(state.hudPrefs?.noShake);
  const lowPerf = Boolean(state.hudPrefs?.lowPerf);
  const time = state.gameTime;
  const animTime = reducedMotion ? 0 : time;

  const shakeX =
    !noShake && state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 2 : 0;
  const shakeY =
    !noShake && state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 2 : 0;

  const colonyPowered = getColonyPower(state).powered;

  // --- WORLD PASS ---
  ctx.save();
  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  const halfW = width / 2 / camera.zoom;
  const halfH = height / 2 / camera.zoom;
  const minX = Math.max(0, Math.floor((camera.x - halfW) / TILE_SIZE) - 1);
  const maxX = Math.min(state.width - 1, Math.ceil((camera.x + halfW) / TILE_SIZE) + 1);
  const minY = Math.max(0, Math.floor((camera.y - halfH) / TILE_SIZE) - 1);
  const maxY = Math.min(state.height - 1, Math.ceil((camera.y + halfH) / TILE_SIZE) + 1);

  // Layer 1: Terrain, Shoreline, Zones & Filth
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    for (let x = minX; x <= maxX; x++) {
      const tile = row[x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      drawTerrain(ctx, state, tile, px, py, animTime, lowPerf);
      drawZone(ctx, tile, px, py);
      if ((tile.filth ?? 0) > 0.15) {
        drawFilth(ctx, tile, px, py);
      }
    }
  }

  // Layer 2: Natural Objects, Structures, 4-Stage Blueprints, Designations, Tactical Overlays & Fires
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    for (let x = minX; x <= maxX; x++) {
      const tile = row[x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      if (tile.natural !== 'none') drawNatural(ctx, state, tile, px, py, animTime);
      if (tile.structure) {
        drawStructure(ctx, state, tile, px, py, animTime, colonyPowered);
      }
      if (tile.blueprint) drawBlueprint(ctx, tile, px, py);
      if (tile.designation !== 'none') drawDesignation(ctx, tile, px, py);
      if (showOverlay) {
        if (tile.terrain === 'rich_soil' && !tile.structure) {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
          ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.fillStyle = '#86efac';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('140%', px + 20, py + 23);
        } else if (
          tile.structure &&
          (tile.structure.type === 'sandbag' ||
            tile.structure.type === 'wood_wall' ||
            tile.structure.type === 'stone_wall')
        ) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.fillStyle = '#e0f2fe';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          const cov =
            tile.structure.type === 'sandbag'
              ? '60%'
              : tile.structure.type === 'wood_wall'
                ? '72%'
                : '82%';
          ctx.fillText(`🛡${cov}`, px + 20, py + 23);
        }
      }
      if (tile.fire && tile.fire > 0.05) {
        const flick = Math.sin(animTime * 16 + x * 3 + y * 5) * 3;
        const r = 8 + tile.fire * 8 + flick * 0.4;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 22, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 20, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Layer 3: Ground Resource Stacks
  for (const item of state.groundItems) {
    if (
      item.x < minX - 1 ||
      item.x > maxX + 1 ||
      item.y < minY - 1 ||
      item.y > maxY + 1
    ) {
      continue;
    }
    const ix = item.x * TILE_SIZE;
    const iy = item.y * TILE_SIZE;

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(ix, iy + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.type === 'wood') {
      for (const [lx, ly] of [
        [-10, 0],
        [-10, -5],
        [-7, -9],
      ]) {
        ctx.fillStyle = '#8b5224';
        ctx.strokeStyle = '#3b1f0b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(ix + lx, iy + ly, 19, 5.5, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e4b882';
        ctx.beginPath();
        ctx.arc(ix + lx + 17, iy + ly + 2.75, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (item.type === 'steel') {
      for (const [lx, ly] of [
        [-10, 1],
        [-8, -4],
        [-6, -9],
      ]) {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(ix + lx, iy + ly, 18, 5.5, 1.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ix + lx + 2, iy + ly + 1, 13, 1.6);
      }
    } else if (item.type === 'stone') {
      ctx.fillStyle = '#78716c';
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(ix - 10, iy - 2, 11, 8, 2);
      ctx.roundRect(ix - 1, iy - 1, 11, 7, 2);
      ctx.roundRect(ix - 6, iy - 8, 12, 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(ix - 4, iy - 7, 8, 2);
    } else if (item.type === 'medicine') {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(ix - 9, iy - 7, 18, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(ix - 4.5, iy - 1.5, 9, 2.8);
      ctx.fillRect(ix - 1.4, iy - 4.5, 2.8, 9);
    } else if (item.type === 'meal') {
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(ix - 9, iy - 6, 18, 12, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(ix, iy - 0.5, 6.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#16a34a';
      ctx.beginPath();
      ctx.arc(ix + 2, iy - 1, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.type === 'silver') {
      for (const [cxOff, cyOff] of [
        [-4, 1],
        [4, 2],
        [0, -4],
      ]) {
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ix + cxOff, iy + cyOff, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(ix + cxOff - 1.2, iy + cyOff - 1.2, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#16a34a';
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(ix, iy - 1, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.arc(ix - 2, iy - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(ix + 2.5, iy + 0.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const amtText = String(item.amount);
    const badgeW = Math.max(14, amtText.length * 5.6 + 5);
    ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
    ctx.beginPath();
    ctx.roundRect(ix + 1, iy + 1, badgeW, 10.5, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 178, 99, 0.55)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#f8f3e9';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(amtText, ix + 1 + badgeW / 2, iy + 9);
  }

  // Layer 4: Selected/Drafted Movement Paths
  for (const pawn of state.pawns) {
    if (pawn.dead || pawn.path.length === 0) continue;
    if (!selectedPawnIds.includes(pawn.id) && !pawn.drafted) continue;
    ctx.strokeStyle = pawn.drafted ? 'rgba(56, 189, 248, 0.55)' : 'rgba(253, 224, 71, 0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pawn.x * TILE_SIZE, pawn.y * TILE_SIZE);
    for (const pt of pawn.path) {
      ctx.lineTo(pt.x * TILE_SIZE, pt.y * TILE_SIZE);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ground battle decals
  if (state.decals) {
    for (const d of state.decals) {
      ctx.globalAlpha = Math.max(0, d.life / d.maxLife);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x * TILE_SIZE, d.y * TILE_SIZE, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Layer 5: Pass 1 Living Pawns (Y-sorted for 2.5D depth)
  const focusIds = new Set(
    state.pawns
      .filter((p) => p.faction === 'colony' && p.drafted && p.draftAttackId)
      .map((p) => p.draftAttackId!)
  );

  const sortedPawns = [...state.pawns].sort((a, b) => a.y - b.y);
  for (const pawn of sortedPawns) {
    if (pawn.dead && pawn.faction !== 'colony') continue;
    drawPawnBody(ctx, state, pawn, selectedPawnIds.includes(pawn.id), animTime, reducedMotion);
    if (focusIds.has(pawn.id) && !pawn.dead) {
      const rx = pawn.x * TILE_SIZE;
      const ry = pawn.y * TILE_SIZE;
      const pulse = 16 + Math.sin(animTime * 10) * 2.5;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Layer 6: Projectiles & Combat Particles
  for (const proj of state.projectiles) {
    if (proj.explosiveRadius) {
      const rPulse = proj.explosiveRadius * TILE_SIZE * (0.85 + Math.sin(animTime * 12) * 0.12);
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(proj.targetX * TILE_SIZE, proj.targetY * TILE_SIZE, rPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(proj.x * TILE_SIZE, proj.y * TILE_SIZE, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(proj.x * TILE_SIZE, proj.y * TILE_SIZE, 2.5, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(proj.x * TILE_SIZE, proj.y * TILE_SIZE);
    ctx.lineTo((proj.x - proj.vx * 0.03) * TILE_SIZE, (proj.y - proj.vy * 0.03) * TILE_SIZE);
    ctx.stroke();
  }

  if (!lowPerf) {
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x * TILE_SIZE, pt.y * TILE_SIZE, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Streaking Orbital Crashlanding Drop Pods
  if (state.crashPods && state.crashPods.length > 0) {
    for (const pod of state.crashPods) {
      if (pod.landed) continue;
      const px = (pod.startX + (pod.x - pod.startX) * pod.progress) * TILE_SIZE;
      const py = (pod.startY + (pod.y - pod.startY) * pod.progress) * TILE_SIZE;
      const angle = Math.atan2(pod.y - pod.startY, pod.x - pod.startX);

      ctx.strokeStyle = 'rgba(251, 146, 60, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pod.x * TILE_SIZE, pod.y * TILE_SIZE, (1 - pod.progress) * 26 + 6, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(-48, 0, 8, 0);
      grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
      grad.addColorStop(0.7, 'rgba(251, 146, 60, 0.85)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0.95)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-48, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-10, -7, 20, 14, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(2, -3, 5, 6);
      ctx.restore();
    }
  }

  // Layer 7: Hollow-Wall Drag Preview
  if (dragRect && activeTool.category !== 'select') {
    renderDragPreview(ctx, state, dragRect, activeTool);
  }

  ctx.restore();

  // --- ATMOSPHERE & QUARTER-RES NIGHT LIGHTING PASS ---
  const hour = state.hour;
  let darkness = 0;
  if (hour >= 20 || hour < 5) {
    darkness = 0.56;
  } else if (hour >= 18 && hour < 20) {
    darkness = ((hour - 18) / 2) * 0.56;
  } else if (hour >= 5 && hour < 7) {
    darkness = ((7 - hour) / 2) * 0.56;
  }
  if (state.weather.type === 'eclipse') {
    darkness = Math.max(darkness, 0.6);
  }
  darkness = Math.min(0.62, darkness);

  renderNightLighting(
    ctx,
    width,
    height,
    state,
    camera,
    darkness,
    colonyPowered,
    animTime,
    reducedMotion,
    shakeX,
    shakeY
  );

  // Weather & Biome Ambient Atmosphere
  const realT = reducedMotion ? 0 : performance.now();
  if (state.weather.type === 'solar_flare') {
    const shimmer = 0.1 + Math.sin(realT * 0.004) * 0.04;
    ctx.fillStyle = `rgba(245, 158, 11, ${shimmer})`;
    ctx.fillRect(0, 0, width, height);
  } else if (state.weather.type === 'heatwave') {
    ctx.fillStyle = 'rgba(234, 88, 12, 0.11)';
    ctx.fillRect(0, 0, width, height);
  } else if (state.weather.type === 'cold_snap') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(0, 0, width, height);
    if (!lowPerf) {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
      const t = realT * 0.055;
      for (let i = 0; i < 48; i++) {
        const sx = ((i * 83 + Math.sin(t * 0.06 + i) * 32 + t * 0.9) % (width + 40)) - 20;
        const sy = ((i * 127 + t * 1.4) % (height + 40)) - 20;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.6 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (state.weather.type === 'rain') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 1.2;
    const t = realT * 0.45;
    const dropCount = lowPerf ? 28 : 65;
    ctx.beginPath();
    for (let i = 0; i < dropCount; i++) {
      const rx = ((i * 97 + t * 0.4) % (width + 80)) - 40;
      const ry = ((i * 151 + t * 1.4) % (height + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 18);
    }
    ctx.stroke();
  } else if (state.biome === 'tundra' && !lowPerf) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.52)';
    const t = realT * 0.04;
    for (let i = 0; i < 38; i++) {
      const sx = ((i * 83 + Math.sin(t * 0.06 + i) * 28 + t * 0.6) % (width + 40)) - 20;
      const sy = ((i * 127 + t * 1.1) % (height + 40)) - 20;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (state.biome === 'temperate' && darkness > 0.15 && !lowPerf) {
    const t = realT * 0.002;
    for (let i = 0; i < 16; i++) {
      const glow = 0.25 + 0.55 * (Math.sin(t * 2.5 + i * 1.7) * 0.5 + 0.5);
      const fx = ((i * 113 + Math.sin(t + i) * 35) % (width - 40)) + 20;
      const fy = ((i * 79 + Math.cos(t * 0.8 + i) * 25) % (height - 80)) + 40;
      ctx.fillStyle = `rgba(250, 204, 21, ${glow})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- SCREEN-SPACE READABILITY PASS (Crisp above Night Lighting) ---
  // Pass 2: 2-Pass Anti-Overlapping Crowd Pawn Labels + Zoom LOD
  drawScreenPawnLabels(ctx, width, height, state, camera, selectedPawnIds, shakeX, shakeY);

  // Floating combat/work texts projected crisply above darkness
  if (state.floatingTexts.length > 0) {
    ctx.save();
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const fx = (ft.x * TILE_SIZE - camera.x) * camera.zoom + width / 2 + shakeX;
      const fy = (ft.y * TILE_SIZE - camera.y) * camera.zoom + height / 2 + shakeY;
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, fx + 1, fy + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, fx, fy);
    }
    ctx.restore();
  }

  // Clustered Off-Screen Threat Edge Pills & Cached Tactical Minimap
  drawOffscreenHostileArrows(ctx, width, height, state, camera, showMinimap, animTime, reducedMotion);
  if (showMinimap) {
    drawMinimap(ctx, width, height, state, camera);
  }
}
