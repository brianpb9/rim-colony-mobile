import { STRUCTURES, TILE_SIZE, WEAPONS } from './constants';
import { ActiveTool, GameState, Pawn, Tile } from './types';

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

function tileHash(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function drawTerrain(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number, time: number) {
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
      const shimmer = Math.sin(time * 2.2 + tile.x * 0.7 + tile.y * 0.5) * 0.5 + 0.5;
      fill = shimmer > 0.6 ? '#2d6ea3' : '#256091';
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

  if (tile.terrain === 'grass' && h > 0.72) {
    // Subtle RimWorld grass tuft
    ctx.strokeStyle = 'rgba(28, 56, 22, 0.35)';
    ctx.lineWidth = 1.2;
    const gx = px + 10 + (h * 19) % 18;
    const gy = py + 14 + (h * 23) % 16;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 2, gy - 5);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 2, gy - 4);
    ctx.stroke();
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
    // Staggered vertical plank seams
    const j1 = (tile.x + tile.y) % 2 === 0 ? 15 : 25;
    const j2 = (tile.x + tile.y) % 2 === 0 ? 29 : 11;
    ctx.moveTo(px + j1, py);
    ctx.lineTo(px + j1, py + TILE_SIZE * 0.33);
    ctx.moveTo(px + j2, py + TILE_SIZE * 0.33);
    ctx.lineTo(px + j2, py + TILE_SIZE * 0.66);
    ctx.moveTo(px + j1 - 4, py + TILE_SIZE * 0.66);
    ctx.lineTo(px + j1 - 4, py + TILE_SIZE);
    ctx.stroke();

    // Subtle warm wood highlight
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
    const waveOffset = Math.sin(time * 2 + tile.x + tile.y) * 3;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px + 6 + waveOffset, py + TILE_SIZE * 0.36);
    ctx.lineTo(px + 19 + waveOffset, py + TILE_SIZE * 0.36);
    ctx.moveTo(px + 16 - waveOffset, py + TILE_SIZE * 0.68);
    ctx.lineTo(px + 30 - waveOffset, py + TILE_SIZE * 0.68);
    ctx.stroke();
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

function drawNatural(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number, time: number) {
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  if (tile.natural === 'rock' || tile.natural === 'steel_ore') {
    // RimWorld rough mountain cliff block with dark outline & top rock strata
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
    const sway = Math.sin(time * 1.4 + tile.x * 0.9 + tile.y * 0.7) * 1.4;
    // Soft RimWorld ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + 10, 14, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Trunk with dark outline
    ctx.fillStyle = '#5c3a1e';
    ctx.fillRect(cx - 3.5, cy + 1, 7, 12);
    ctx.strokeStyle = '#27170b';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 3.5, cy + 1, 7, 12);
    // Layered RimWorld foliage with crisp dark outline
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
    ctx.fillStyle = '#3f8f47';
    ctx.beginPath();
    ctx.arc(cx - 4 + sway, cy - 8, 5.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (tile.natural === 'berry_bush') {
    ctx.fillStyle = '#1e5b2b';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 11, 0, Math.PI * 2);
    ctx.fill();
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

function isWallLike(tile: Tile | undefined): boolean {
  const t = tile?.structure?.type;
  return t === 'wood_wall' || t === 'stone_wall' || t === 'door';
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

  const baseColor = isStone ? '#3f4a59' : '#4f2f16';
  const topColor = isStone ? '#8c98a8' : '#a66d39';
  const highlightColor = isStone ? 'rgba(226, 232, 240, 0.34)' : 'rgba(255, 224, 178, 0.28)';
  const seamColor = isStone ? 'rgba(30, 41, 59, 0.55)' : 'rgba(46, 24, 9, 0.52)';
  const rimColor = isStone ? '#27313f' : '#2d1809';

  // Soft directional drop shadow on south/east if open
  if (!s) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(px + 2, py + TILE_SIZE - 1, TILE_SIZE - 2, 6);
  }
  if (!e) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px + TILE_SIZE - 2, py + 4, 4, TILE_SIZE - 4);
  }

  const insetL = w ? 0 : 2.5;
  const insetR = e ? 0 : 2.5;
  const insetT = n ? 0 : 2.5;
  const insetB = s ? 0 : 2.5;
  const wallX = px + insetL;
  const wallY = py + insetT;
  const wallW = TILE_SIZE - insetL - insetR;
  const wallH = TILE_SIZE - insetT - insetB;

  // Base 3D extrusion body
  ctx.fillStyle = baseColor;
  ctx.fillRect(wallX, wallY, wallW, wallH);

  // Raised top cap
  const capX = wallX + (w ? 0 : 2);
  const capY = wallY + (n ? 0 : 2);
  const capW = wallW - (w ? 0 : 2) - (e ? 0 : 2);
  const capH = wallH - (n ? 0 : 2) - (s ? 0 : 5.5);
  ctx.fillStyle = topColor;
  ctx.fillRect(capX, capY, capW, capH);

  // Subtle top bevel highlight
  ctx.fillStyle = highlightColor;
  ctx.fillRect(capX, capY, capW, 2.5);

  // Rich interior texture: Timber planks vs Carved Stone Masonry bricks
  ctx.strokeStyle = seamColor;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (isStone) {
    // Staggered stone masonry blocks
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
    // Timber cabin log/plank courses + wood grain ticks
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
  time: number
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
      // Framed cabin doorway with dual carved wood panels & brass doorknob
      const vertWall =
        isWallLike(state.tiles[tile.y - 1]?.[tile.x]) ||
        isWallLike(state.tiles[tile.y + 1]?.[tile.x]);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(px + 2, py + TILE_SIZE - 5, TILE_SIZE - 4, 4);
      if (vertWall) {
        ctx.fillStyle = '#4a2b13';
        ctx.beginPath();
        ctx.roundRect(px + 8, py + 1, TILE_SIZE - 16, TILE_SIZE - 2, 2);
        ctx.fill();
        ctx.fillStyle = '#ba7e42';
        ctx.fillRect(px + 11, py + 4, TILE_SIZE - 22, TILE_SIZE - 8);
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
      ctx.fillStyle = '#9c8258';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 10, TILE_SIZE - 8, TILE_SIZE - 18, 6);
      ctx.fill();
      ctx.fillStyle = '#c9b084';
      ctx.beginPath();
      ctx.roundRect(px + 6, py + 8, 13, 12, 4);
      ctx.roundRect(px + 20, py + 8, 13, 12, 4);
      ctx.roundRect(px + 12, py + 17, 16, 11, 4);
      ctx.fill();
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
      // Stools
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 14, py + 3, 12, 5);
      ctx.fillRect(px + 14, py + TILE_SIZE - 8, 12, 5);
      // Tabletop
      ctx.fillStyle = '#a16207';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 9, TILE_SIZE - 8, TILE_SIZE - 18, 4);
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      break;
    case 'shelf':
      ctx.fillStyle = '#5c3a1e';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 6, TILE_SIZE - 8, TILE_SIZE - 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#27170b';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Shelf divider + tidy supply crates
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
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 2, cy - 6, 4, 14);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 6, Math.PI * 0.2, Math.PI * 1.8);
      ctx.stroke();
      break;
    case 'solar_panel':
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 8, 3);
      ctx.fill();
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(px + 6, py + 7, TILE_SIZE - 12, TILE_SIZE - 14);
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
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 8, 4);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      const isOff = state.weather.type === 'solar_flare';
      ctx.fillStyle = isOff ? '#ef4444' : '#10b981';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(px + 9, py + 9 + i * 6, TILE_SIZE - 18, 4);
      }
      break;
    }
    case 'bed':
    case 'med_bed':
      // Drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.roundRect(px + 6, py + 6, TILE_SIZE - 10, TILE_SIZE - 8, 4);
      ctx.fill();
      // Bed frame & headboard
      ctx.fillStyle = s.type === 'med_bed' ? '#475569' : '#6b3e1b';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 3, TILE_SIZE - 10, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.strokeStyle = '#1e1208';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Plump shaded pillow
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 6, TILE_SIZE - 16, 8, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(148,163,184,0.35)';
      ctx.fillRect(px + 10, py + 11, TILE_SIZE - 20, 2);
      // Folded quilted blanket
      ctx.fillStyle = s.type === 'med_bed' ? '#e2e8f0' : '#2563eb';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 15, TILE_SIZE - 16, TILE_SIZE - 20, 2.5);
      ctx.fill();
      // Blanket top fold trim
      ctx.fillStyle = s.type === 'med_bed' ? '#cbd5e1' : '#60a5fa';
      ctx.fillRect(px + 8, py + 15, TILE_SIZE - 16, 3.5);
      if (s.type === 'med_bed') {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cx - 5, cy + 4, 10, 3);
        ctx.fillRect(cx - 1.5, cy + 0.5, 3, 10);
      }
      break;
    case 'campfire': {
      const flicker = Math.sin(time * 12 + tile.x) * 2;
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
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 4);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, TILE_SIZE - 16);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(px + 13, cy, 4, 0, Math.PI * 2);
      ctx.arc(px + 27, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'research_bench': {
      ctx.fillStyle = '#4c1d95';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 5);
      ctx.fill();
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(px + 6, py + 8, TILE_SIZE - 12, TILE_SIZE - 16);
      // Glowing holo screen
      const pulse = 0.7 + Math.sin(time * 5) * 0.25;
      ctx.fillStyle = `rgba(192, 132, 252, ${pulse})`;
      ctx.fillRect(px + 10, py + 11, 14, 9);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 26, py + 13, 6, 12);
      break;
    }
    case 'ship_reactor': {
      const pulse = 0.65 + Math.sin(time * (state.shipLaunch.active ? 14 : 4)) * 0.35;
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
      const flicker = Math.sin(time * 14 + tile.y) * 1.4;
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
      // Find nearest hostile to aim barrel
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
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = state.research.unlocked.precision_turrets ? '#fbbf24' : '#38bdf8';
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

      ctx.fillStyle = state.research.unlocked.precision_turrets ? '#fbbf24' : '#38bdf8';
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
      // Heavy olive/steel artillery base plate
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 6);
      ctx.fill();
      ctx.strokeStyle = '#1a2e05';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Rotating thick mortar tube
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

function drawBlueprint(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  const bp = tile.blueprint;
  if (!bp) return;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  ctx.strokeStyle = '#38bdf8';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  ctx.setLineDash([]);

  const shortLabel = STRUCTURES[bp.structure]?.shortName ?? 'Plan';
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 8.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(shortLabel.toUpperCase(), px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 2);

  if (bp.progress > 0) {
    const pct = Math.min(1, bp.progress / bp.workRequired);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(px + 4, py + TILE_SIZE - 7, TILE_SIZE - 8, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(px + 4, py + TILE_SIZE - 7, (TILE_SIZE - 8) * pct, 4);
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

function drawPawn(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  isSelected: boolean,
  time: number
) {
  const px = pawn.x * TILE_SIZE;
  const py = pawn.y * TILE_SIZE;
  const bob = pawn.path.length > 0 && !pawn.downed ? Math.sin(pawn.bobPhase) * 2.2 : 0;

  // Drafted weapon range circle when selected!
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

  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 11, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (pawn.downed || pawn.dead) {
    ctx.rotate(Math.PI / 2);
  }

  if (pawn.faction === 'pet') {
    const wag = Math.sin(time * 14) * 3;
    // Tail
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-8, 0 + bob);
    ctx.lineTo(-13, -4 + wag + bob);
    ctx.stroke();
    // Dog body
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(0, 1 + bob, 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(7, -2 + bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Cute nose & collar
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
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(7, -2 + bob, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (pawn.faction === 'wildlife') {
    // Wild Deer
    ctx.fillStyle = '#b47b48';
    ctx.beginPath();
    ctx.ellipse(0, 1 + bob, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#925e32';
    ctx.beginPath();
    ctx.arc(8, -4 + bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Antlers
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, -8 + bob);
    ctx.lineTo(12, -13 + bob);
    ctx.moveTo(7, -8 + bob);
    ctx.lineTo(4, -13 + bob);
    ctx.stroke();
  } else {
    // Authentic RimWorld Bean-Silhouette Pawn with crisp 1.8px dark ink outline
    ctx.fillStyle = pawn.shirtColor;
    ctx.beginPath();
    ctx.roundRect(-8.5, -2.5 + bob, 17, 14, 7);
    ctx.fill();
    // Subtle tunic highlight
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(-6.5, -1 + bob, 6, 10, 4);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8.5, -2.5 + bob, 17, 14, 7);
    ctx.stroke();

    // Flak Armor Vest overlay
    if (pawn.hasArmor) {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-7, 0.5 + bob, 14, 9.5, 3);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Oversized expressive RimWorld Head
    ctx.fillStyle = pawn.skinColor;
    ctx.beginPath();
    ctx.arc(0, -8 + bob, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Hair / Helmet / Mechanoid Visor
    ctx.fillStyle = pawn.hatColor || pawn.hairColor;
    ctx.beginPath();
    ctx.arc(0, -10.2 + bob, 7.9, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Eyes (or glowing cyan Bionic / Mechanoid eye!)
    ctx.fillStyle = pawn.trait === 'Mechanoid' ? '#22d3ee' : '#0f172a';
    ctx.fillRect(-3.4, -7.8 + bob, 2, 2);
    ctx.fillStyle = pawn.hasBionic || pawn.trait === 'Mechanoid' ? '#22d3ee' : '#0f172a';
    ctx.fillRect(1.5, -7.8 + bob, 2, 2);

    // Carried resource bundle in front of colonist
    if (pawn.carrying) {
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

    // Detailed Equipped Weapon Sprite (always visible when drafted, raiding, or fighting)
    if (pawn.drafted || pawn.faction === 'raider' || pawn.job.type === 'attack' || pawn.job.type === 'hunt') {
      ctx.save();
      ctx.translate(0, 2 + bob);
      ctx.rotate(pawn.facing);
      if (pawn.weapon === 'rifle') {
        // Wood stock + long steel barrel
        ctx.fillStyle = '#78350f';
        ctx.fillRect(0, -2, 7, 4);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(6, -1.5, 11, 3);
      } else if (pawn.weapon === 'smg') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(1, -2.5, 10, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(9, -1.2, 5, 2.4);
      } else if (pawn.weapon === 'pistol') {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(2, -1.8, 9, 3.6);
      } else if (pawn.weapon === 'bow') {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(5, 0, 7, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      } else if (pawn.weapon === 'knife') {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(4, -2);
        ctx.lineTo(14, 0);
        ctx.lineTo(4, 2);
        ctx.closePath();
        ctx.fill();
      } else {
        // Club / Charge / Default
        ctx.fillStyle = pawn.weapon === 'club' ? '#92400e' : '#22d3ee';
        ctx.fillRect(2, -2, 12, 4);
      }
      ctx.restore();
    }
  }

  ctx.restore();

  if (pawn.dead) return;

  // Hunt target badge on deer
  if (pawn.faction === 'wildlife' && pawn.markedForHunt) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, py, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (pawn.drafted && pawn.inCover) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🛡', px + 14, py - 10);
  }

  if (pawn.job.type === 'sleep') {
    const zOff = (time * 12) % 12;
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Zzz', px + 10, py - 14 - zOff * 0.5);
  }

  // Active work progress bar above colonist
  if (
    pawn.faction === 'colony' &&
    pawn.job.progress !== undefined &&
    pawn.job.progressMax &&
    pawn.job.progress > 0 &&
    pawn.path.length === 0
  ) {
    const pct = Math.min(1, pawn.job.progress / pawn.job.progressMax);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(px - 12, py - 28, 24, 3.5);
    ctx.fillStyle = pawn.job.type === 'research' ? '#c084fc' : '#fbbf24';
    ctx.fillRect(px - 12, py - 28, 24 * pct, 3.5);
  }

  if (pawn.hp < pawn.maxHp || pawn.faction === 'raider' || pawn.faction === 'animal') {
    const pct = Math.max(0, pawn.hp / pawn.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(px - 14, py - 22, 28, 4);
    ctx.fillStyle = pawn.faction === 'colony' ? (pct > 0.45 ? '#22c55e' : '#ef4444') : '#ef4444';
    ctx.fillRect(px - 14, py - 22, 28 * pct, 4);
  }

  if (pawn.faction !== 'wildlife' || isSelected || pawn.markedForHunt) {
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    const label =
      pawn.faction === 'trader'
        ? `💰 ${pawn.name}`
        : pawn.faction === 'visitor'
          ? `🧭 ${pawn.name}`
          : pawn.name;
    const textW = ctx.measureText(label).width + 8;
    ctx.fillStyle =
      pawn.faction === 'colony'
        ? pawn.drafted
          ? 'rgba(14, 116, 144, 0.88)'
          : 'rgba(15, 23, 42, 0.82)'
        : pawn.faction === 'trader'
          ? 'rgba(180, 83, 9, 0.92)'
          : pawn.faction === 'visitor'
            ? 'rgba(15, 118, 110, 0.92)'
            : pawn.faction === 'wildlife'
              ? 'rgba(120, 53, 15, 0.85)'
              : 'rgba(153, 27, 27, 0.88)';
    ctx.beginPath();
    ctx.roundRect(px - textW / 2, py + 13, textW, 13, 4);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, px, py + 23);

    // Live subtle job sub-label under working colonists so players see purposeful AI at a glance!
    if (
      pawn.faction === 'colony' &&
      !pawn.downed &&
      !pawn.drafted &&
      pawn.job.type !== 'idle' &&
      pawn.job.label
    ) {
      const shortJob = pawn.job.label.length > 16 ? pawn.job.label.slice(0, 15) + '…' : pawn.job.label;
      ctx.font = '600 8px Inter, sans-serif';
      const jw = ctx.measureText(shortJob).width + 6;
      ctx.fillStyle = 'rgba(11, 15, 22, 0.72)';
      ctx.beginPath();
      ctx.roundRect(px - jw / 2, py + 26.5, jw, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#e6ba6e';
      ctx.fillText(shortJob, px, py + 34);
    }
  }
}

export function getMinimapRect(width: number, height: number) {
  const isNarrow = width < 540;
  const mw = isNarrow ? 92 : 108;
  const mh = isNarrow ? 62 : 72;
  const mx = width - mw - 10;
  const my = height - mh - (isNarrow ? 64 : 56);
  return { mx, my, mw, mh };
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
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mx - 3, my - 3, mw + 6, mh + 6, 8);
  ctx.fill();
  ctx.stroke();

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = state.tiles[y][x];
      if (t.structure) {
        ctx.fillStyle = t.structure.type === 'ship_reactor' ? '#22d3ee' : '#e2e8f0';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        ctx.fillStyle = t.natural === 'steel_ore' ? '#60a5fa' : '#57534e';
      } else if (t.terrain === 'water') {
        ctx.fillStyle = '#256091';
      } else if (t.terrain === 'snow') {
        ctx.fillStyle = '#cbd5e1';
      } else if (t.terrain === 'sand') {
        ctx.fillStyle = '#b49c68';
      } else if (t.zone === 'grow') {
        ctx.fillStyle = '#22c55e';
      } else if (t.zone === 'stockpile') {
        ctx.fillStyle = '#0284c7';
      } else {
        ctx.fillStyle = '#365a2e';
      }
      ctx.fillRect(mx + x * sx, my + y * sy, sx + 0.4, sy + 0.4);
    }
  }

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
    ctx.arc(mx + p.x * sx, my + p.y * sy, p.faction === 'colony' ? 2.4 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const viewW = (width / camera.zoom / TILE_SIZE) * sx;
  const viewH = (height / camera.zoom / TILE_SIZE) * sy;
  const viewX = mx + (camera.x / TILE_SIZE) * sx - viewW / 2;
  const viewY = my + (camera.y / TILE_SIZE) * sy - viewH / 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.max(mx, viewX),
    Math.max(my, viewY),
    Math.min(mw, viewW),
    Math.min(mh, viewH)
  );
  ctx.restore();
}

function drawOffscreenHostileArrows(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera
) {
  const margin = 46;
  for (const p of state.pawns) {
    if ((p.faction !== 'raider' && p.faction !== 'animal') || p.dead || p.downed) continue;
    const sx = (p.x * TILE_SIZE - camera.x) * camera.zoom + width / 2;
    const sy = (p.y * TILE_SIZE - camera.y) * camera.zoom + height / 2;
    if (sx >= 24 && sx <= width - 24 && sy >= 44 && sy <= height - 56) continue;

    const angle = Math.atan2(sy - height / 2, sx - width / 2);
    const ex = Math.max(margin, Math.min(width - margin, sx));
    const ey = Math.max(58, Math.min(height - 68, sy));

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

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

  const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 2 : 0;
  const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 2 : 0;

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

  const time = state.gameTime;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = state.tiles[y][x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      drawTerrain(ctx, tile, px, py, time);
      drawZone(ctx, tile, px, py);
    }
  }

  const lights: Array<{ x: number; y: number; r: number }> = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = state.tiles[y][x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      if (tile.natural !== 'none') drawNatural(ctx, tile, px, py, time);
      if (tile.structure) {
        drawStructure(ctx, state, tile, px, py, time);
        if (tile.structure.type === 'campfire') lights.push({ x: px + 20, y: py + 20, r: 190 });
        else if (tile.structure.type === 'torch') lights.push({ x: px + 20, y: py + 20, r: 220 });
        else if (tile.structure.type === 'stove') lights.push({ x: px + 20, y: py + 20, r: 100 });
        else if (tile.structure.type === 'ship_reactor') lights.push({ x: px + 20, y: py + 20, r: 260 });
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
        const flick = Math.sin(time * 16 + x * 3 + y * 5) * 3;
        const r = 8 + tile.fire * 8 + flick * 0.4;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 22, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 20, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        lights.push({ x: px + 20, y: py + 20, r: 160 });
      }
    }
  }

  for (const item of state.groundItems) {
    const ix = item.x * TILE_SIZE;
    const iy = item.y * TILE_SIZE;

    // Soft ground shadow under item stack
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(ix, iy + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.type === 'wood') {
      // Stacked brown timber logs with light tan cut end-rings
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
        // Cut timber end-grain circle
        ctx.fillStyle = '#e4b882';
        ctx.beginPath();
        ctx.arc(ix + lx + 17, iy + ly + 2.75, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (item.type === 'steel') {
      // Metallic steel ingots / beams with specular highlight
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
      // Sculpted granite stone blocks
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
      // Crisp RimWorld white first-aid case with red cross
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
      // Warm RimWorld simple meal ration tray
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
      // Gleaming silver coin stacks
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
      // Raw food / rice harvest bundle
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

    // Crisp corner quantity pill badge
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

  const focusIds = new Set(
    state.pawns
      .filter((p) => p.faction === 'colony' && p.drafted && p.draftAttackId)
      .map((p) => p.draftAttackId!)
  );

  const sortedPawns = [...state.pawns].sort((a, b) => a.y - b.y);
  for (const pawn of sortedPawns) {
    if (pawn.dead && pawn.faction !== 'colony') continue;
    drawPawn(ctx, pawn, selectedPawnIds.includes(pawn.id), time);
    if (focusIds.has(pawn.id) && !pawn.dead) {
      const rx = pawn.x * TILE_SIZE;
      const ry = pawn.y * TILE_SIZE;
      const pulse = 16 + Math.sin(time * 10) * 2.5;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  for (const proj of state.projectiles) {
    if (proj.explosiveRadius) {
      // Pulsing Mortar impact target reticle
      const rPulse = proj.explosiveRadius * TILE_SIZE * (0.85 + Math.sin(time * 12) * 0.12);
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

  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x * TILE_SIZE, pt.y * TILE_SIZE, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Streaking Orbital Crashlanding Drop Pods!
  if (state.crashPods && state.crashPods.length > 0) {
    for (const pod of state.crashPods) {
      if (pod.landed) continue;
      const px = (pod.startX + (pod.x - pod.startX) * pod.progress) * TILE_SIZE;
      const py = (pod.startY + (pod.y - pod.startY) * pod.progress) * TILE_SIZE;
      const angle = Math.atan2(pod.y - pod.startY, pod.x - pod.startX);

      // Impact landing ring on ground
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pod.x * TILE_SIZE, pod.y * TILE_SIZE, (1 - pod.progress) * 26 + 6, 0, Math.PI * 2);
      ctx.stroke();

      // Reentry flame trail + metallic pod capsule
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

  if (dragRect && activeTool.category !== 'select') {
    const tilesW = Math.abs(dragRect.x1 - dragRect.x0) + 1;
    const tilesH = Math.abs(dragRect.y1 - dragRect.y0) + 1;
    const count = tilesW * tilesH;
    const rx0 = Math.min(dragRect.x0, dragRect.x1) * TILE_SIZE;
    const ry0 = Math.min(dragRect.y0, dragRect.y1) * TILE_SIZE;
    const rw = tilesW * TILE_SIZE;
    const rh = tilesH * TILE_SIZE;

    let canPay = true;
    let label = `${tilesW}×${tilesH}`;
    if (activeTool.category === 'build') {
      const def = STRUCTURES[activeTool.structure];
      const parts: string[] = [];
      for (const [k, v] of Object.entries(def.cost)) {
        const total = (v ?? 0) * count;
        if ((state.resources[k as keyof typeof state.resources] ?? 0) < total) canPay = false;
        parts.push(`${total}${k[0].toUpperCase()}`);
      }
      label = `${tilesW}×${tilesH} · ${parts.join(' ')}`;
    } else {
      label = `${tilesW}×${tilesH} (${count})`;
    }

    ctx.fillStyle = canPay ? 'rgba(56, 189, 248, 0.22)' : 'rgba(239, 68, 68, 0.24)';
    ctx.fillRect(rx0, ry0, rw, rh);
    ctx.strokeStyle = canPay ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx0, ry0, rw, rh);

    // Floating RimWorld dimension & total cost badge
    ctx.font = 'bold 10px Inter, sans-serif';
    const tw = ctx.measureText(label).width + 12;
    const bx = rx0 + rw / 2 - tw / 2;
    const by = ry0 - 20;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, 16, 4);
    ctx.fill();
    ctx.strokeStyle = canPay ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = canPay ? '#e0f2fe' : '#fca5a5';
    ctx.textAlign = 'center';
    ctx.fillText(label, rx0 + rw / 2, by + 11.5);
  }

  const hour = state.hour;
  let darkness = 0;
  if (hour >= 20 || hour < 5) {
    darkness = 0.45;
  } else if (hour >= 18 && hour < 20) {
    darkness = ((hour - 18) / 2) * 0.45;
  } else if (hour >= 5 && hour < 7) {
    darkness = ((7 - hour) / 2) * 0.45;
  }

  if (darkness > 0.05) {
    for (const l of lights) {
      const grad = ctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r);
      grad.addColorStop(0, 'rgba(255, 190, 92, 0.28)');
      grad.addColorStop(1, 'rgba(255, 190, 92, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const ft of state.floatingTexts) {
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText(ft.text, ft.x * TILE_SIZE + 1, ft.y * TILE_SIZE + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x * TILE_SIZE, ft.y * TILE_SIZE);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  if (darkness > 0.01) {
    ctx.fillStyle = `rgba(10, 18, 38, ${darkness})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (state.weather.type === 'solar_flare') {
    const shimmer = 0.1 + Math.sin(performance.now() * 0.004) * 0.04;
    ctx.fillStyle = `rgba(245, 158, 11, ${shimmer})`;
    ctx.fillRect(0, 0, width, height);
  } else if (state.weather.type === 'heatwave') {
    ctx.fillStyle = 'rgba(234, 88, 12, 0.11)';
    ctx.fillRect(0, 0, width, height);
  } else if (state.weather.type === 'cold_snap') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
    const t = performance.now() * 0.055;
    for (let i = 0; i < 52; i++) {
      const sx = ((i * 83 + Math.sin(t * 0.06 + i) * 32 + t * 0.9) % (width + 40)) - 20;
      const sy = ((i * 127 + t * 1.4) % (height + 40)) - 20;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.6 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (state.weather.type === 'rain') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 1.2;
    const t = performance.now() * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 65; i++) {
      const rx = ((i * 97 + t * 0.4) % (width + 80)) - 40;
      const ry = ((i * 151 + t * 1.4) % (height + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 18);
    }
    ctx.stroke();
  } else if (state.biome === 'tundra') {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
    const t = performance.now() * 0.04;
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 83 + Math.sin(t * 0.06 + i) * 28 + t * 0.6) % (width + 40)) - 20;
      const sy = ((i * 127 + t * 1.1) % (height + 40)) - 20;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (state.biome === 'temperate' && darkness > 0.15) {
    const t = performance.now() * 0.002;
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

  // Off-screen hostile radar arrows & Tactical Minimap
  drawOffscreenHostileArrows(ctx, width, height, state, camera);
  if (showMinimap) {
    drawMinimap(ctx, width, height, state, camera);
  }
}
