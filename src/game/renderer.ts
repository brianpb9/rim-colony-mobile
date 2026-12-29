import {drawWorkshop} from './workshopArt';
import { cropOf, cropPlan, crops, fieldSoil } from './fieldCrops';
import { zoneTargets, type ZonePreview } from './zones';
import { pawnAnchor } from './character/rest';
import { readyToHarvest } from './harvest';
import { drawWildlife } from './character/wildlife';
import { isResting, restJobLabel } from './character/rest';
import { ROOM_PREFABS, STRUCTURES, TILE_SIZE, WEAPONS } from './constants';
import { CharacterAppearance, resolveAppearance } from './character/appearance';
import { isAtCamp } from './character/journey';
import { analyzeAllRooms, type DynamicRoomFunction, type RoomDynamicsReport } from './ai/roomDynamics';
import { ColonyIndex, getColonyIndex, getSteamGeysers, isTileEnclosed } from './colonyIndex';
import {
  getAmbientTemperature,
  getColonyPower,
  getDragTiles,
  getLiveRoomTemperatureAt,
  getWindTurbineOutput,
  isSunLampActiveHour,
} from './engine';
import { isColonyFestivalDay } from './social/civicPolitics16';
import type { AnimalPen, AnimalRecord, AnimalSpecies } from './ai/animalHusbandry';
import { ActiveTool, FirstLightState, GameState, HelmetItem, Pawn, ResourceType, StructureType, TerrainType, Tile } from './types';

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
  docRef: unknown;
  key: string;
  tilesRef: Tile[][];
  width: number;
  height: number;
}

let minimapCache: MinimapCache | null = null;

interface LightCanvasCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  docRef: unknown;
  w: number;
  h: number;
}

let lightCanvasCache: LightCanvasCache | null = null;

interface PawnAppearanceCacheEntry {
  look: Pawn['look'];
  worn: Pawn['worn'];
  sig: string;
  app: CharacterAppearance;
}

const pawnAppearanceCache = new WeakMap<Pawn, PawnAppearanceCacheEntry>();

function getPawnAppearance(pawn: Pawn): CharacterAppearance {
  const sig = `${pawn.id}|${pawn.appearanceSeed ?? pawn.name}|${pawn.heroKey}|${pawn.origin?.profession}|${pawn.coatTint}|${pawn.faction}|${pawn.skinColor}|${pawn.shirtColor}|${pawn.hairColor}|${pawn.hatColor ?? ''}|${pawn.hasBionic ? 1 : 0}|${pawn.age ?? ''}|${pawn.isYouth ? 1 : 0}|${pawn.scars?.length ?? 0}`;
  const cached = pawnAppearanceCache.get(pawn);
  if (cached && cached.sig === sig && cached.look===pawn.look && cached.worn===pawn.worn) {
    return cached.app;
  }
  const app = resolveAppearance(pawn);
  pawnAppearanceCache.set(pawn, { sig, app, look:pawn.look, worn:pawn.worn });
  return app;
}

function getLightCanvas(viewW: number, viewH: number): LightCanvasCache | null {
  if (typeof document === 'undefined') return null;
  const qw = Math.max(1, Math.ceil(viewW / 4));
  const qh = Math.max(1, Math.ceil(viewH / 4));
  if (!lightCanvasCache || lightCanvasCache.docRef !== document) {
    const canvas = document.createElement('canvas');
    canvas.width = qw;
    canvas.height = qh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    lightCanvasCache = { canvas, ctx, docRef: document, w: qw, h: qh };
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
// Terrain, Organic Biome Transitions, Shoreline Reeds, Footpaths & Filth
// ============================================================================

const QUILT_PALETTE: ReadonlyArray<{ base: string; cuff: string; stitch: string }> = [
  { base: '#1f6f78', cuff: '#5fb4b8', stitch: 'rgba(241, 245, 249, 0.28)' }, // Frontier Teal
  { base: '#b86c25', cuff: '#e5a858', stitch: 'rgba(254, 243, 199, 0.3)' },  // Warm Ochre
  { base: '#a64336', cuff: '#d97a68', stitch: 'rgba(254, 226, 226, 0.28)' }, // Terracotta
  { base: '#345882', cuff: '#6e97c4', stitch: 'rgba(224, 242, 254, 0.28)' }, // Hearth Indigo
];

function getTerrainBaseFill(terrain: TerrainType, h: number): string {
  switch (terrain) {
    case 'grass':
      return h > 0.66 ? '#548447' : h < 0.33 ? '#46743b' : '#4d7c41';
    case 'rich_soil':
      return h > 0.5 ? '#3e5f32' : '#36552b';
    case 'dirt':
      return h > 0.5 ? '#725f47' : '#66543f';
    case 'sand':
      return h > 0.5 ? '#cbb37d' : '#bfa771';
    case 'snow':
      return h > 0.66 ? '#e5ebf2' : h < 0.33 ? '#d2dce8' : '#dde6f0';
    case 'wood_floor':
      return '#8f6239';
    case 'stone_floor':
      return '#7d8794';
    default:
      return '#235c8a';
  }
}

// A world-space texture with a fixed pixel pitch. Build only the visible
// blocks on first visit. Floors, fire, jobs and growing plants stay live.
// A 72 × 50 world uses one 720 × 500 RGBA canvas, about 1.4 MiB.
const GROUND_PITCH = 10;
const BLOCK = 8;
interface Ground {
  tiles: Tile[][];
  biome: GameState['biome'];
  seed: number;
  blocks: Array<{ version:number; terrain:TerrainType[] } | undefined>;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}
let ground: Ground | undefined;
const groundWave=Float32Array.from({length:4096},(_,i)=>Math.sin(i*Math.PI*2/4096));
const wave=(radians:number)=>groundWave[(radians*(4096/(Math.PI*2)))&4095];

// Four neighboring tile centers determine the shore and soil boundaries.
// Keep displacement under a fifth of a tile so a water tile stays legible at
// its center. The same samples on either side of a block give seamless edges.
function paintGroundBlock(g:Ground, x0:number, y0:number, width:number, height:number) {
  const image=g.ctx.createImageData(width,height);
  const data=image.data;
  const rows=g.tiles, maxY=rows.length-1, maxX=rows[0].length-1;
  const desert=g.biome==='desert', frost=g.biome==='tundra';
  const land:Record<TerrainType,number>={
    water:0, sand:desert?0xe0ae6d:0xd1ba81, snow:0xd8e6ed,
    dirt:desert?0xba754d:frost?0x91887e:0x937553,
    grass:frost?0x819885:0x628b49, rich_soil:0x416239,
    wood_floor:0x977347, stone_floor:0x898582,
  };
  const sand=land.sand;
  const phase=g.seed%1024;
  let n=0;
  for(let iy=0;iy<height;iy++){
    const y=iy+y0, ty=(y+.5)/GROUND_PITCH-.5;
    for(let ix=0;ix<width;ix++){
      const x=ix+x0;
      const grain=tileHash(x+phase,y)-.5;
      const fold=wave(x*.106+y*.213+phase)+.46*wave(x*.351-y*.44);
      const sway=wave(x*.197-y*.122+phase)+.53*wave(x*.45+y*.35);
      const u=Math.max(0,Math.min(maxX,(x+.5)/GROUND_PITCH-.5+fold*.10+grain*.09));
      const v=Math.max(0,Math.min(maxY,ty+sway*.10+grain*.07));
      const l=u|0,t=v|0,r=Math.min(l+1,maxX),b=Math.min(t+1,maxY);
      const a=land[rows[t][l].terrain], c=land[rows[t][r].terrain];
      const d=land[rows[b][l].terrain], e=land[rows[b][r].terrain];
      const h=u-l, k=v-t;
      const nw=(1-h)*(1-k),ne=h*(1-k),sw=(1-h)*k,se=h*k;
      const wet=(a?0:nw)+(c?0:ne)+(d?0:sw)+(e?0:se);
      // Tone bands continue across tiles. The lee face of a dune drops
      // sharply and a pale wind ridge crosses the sunward slope.
      const roll=wave(x*.058+y*.097+phase)+wave(y*.076-x*.042)+fold*.35;
      let tone=Math.round((roll*4.7+grain*6)/5)*5;
      let color=a;
      if(wet>.5){
        color=wet<.56 ? (frost?0xe3f5fa:0xa1e1d2) :
          wet<.66 ? (frost?0x95cada:0x54b6ae) :
          wet<.82 ? (frost?0x6fa4bf:0x349c9e) :
          wet<.99 ? (frost?0x5480a9:0x287d92) :
          frost?0x426a94:desert?0x1f7489:0x266e88;
        tone+=Math.round(sway*1.5)*3;
      }else if(wet>.25){
        color=wet>.43?(frost?0x829ba4:0x916741):frost?0xc1dbe1:desert?0xeebd79:0xd8c085;
      }else if(a!==c || a!==d || a!==e){
        // Sum weights of equal neighbors before picking the dominant soil.
        // This rounds headlands and solitary patches in either orientation.
        const wa=a?nw+(c===a?ne:0)+(d===a?sw:0)+(e===a?se:0):0;
        const wc=c?ne+(d===c?sw:0)+(e===c?se:0):0;
        const wd=d?sw+(e===d?se:0):0;
        const we=e?se:0;
        const peak=Math.max(wa,wc,wd,we);
        color=peak===wa?a:peak===wc?c:peak===wd?d:e;
        if(peak<.72) {
          // Thin transitional bands of gravel, dry grasses or frosted moss.
          color=frost?(peak<.56?0xa3aba1:color===land.snow?0xc4d2d6:0x929886):
            color===land.rich_soil?0x52743b:desert?(color===sand?0xd99a5e:0xc58552):
            color===land.grass?0x79874b:color===sand?0xbfa769:0x927b48;
        }
      }
      if((color===sand && desert) || color===land.snow){
        const crest=wave(y*.38-x*.077+roll*.73+fold*.32);
        const face=wave(y*.38-x*.077+roll*.73+fold*.32+1.1);
        if(crest>.89) tone+=face>.46?12:-4;
        else if(face<-.45) tone-=6;
      }
      data[n++]=(color>>16)+tone;
      data[n++]=((color>>8)&255)+tone;
      data[n++]=(color&255)+tone;
      data[n++]=255;
    }
  }
  g.ctx.putImageData(image,x0,y0);
}

function drawGround(ctx: CanvasRenderingContext2D, state:GameState,
  minX:number,maxX:number,minY:number,maxY:number) {
  if(typeof document==='undefined' || maxX<minX || maxY<minY)return false;
  const pitch=GROUND_PITCH;
  const cols=Math.ceil(state.width/BLOCK);
  const seed=state.mapSeed??0;
  if(ground?.tiles!==state.tiles || ground.biome!==state.biome || ground.seed!==seed) {
    const canvas=document.createElement('canvas');
    canvas.width=state.width*pitch;
    canvas.height=state.height*pitch;
    const context=canvas.getContext('2d');
    if(!context?.createImageData)return false;
    ground={tiles:state.tiles,biome:state.biome,seed,blocks:[],canvas,ctx:context};
  }
  for(let by=Math.floor(minY/BLOCK);by*BLOCK<=maxY;by++){
    for(let bx=Math.floor(minX/BLOCK);bx*BLOCK<=maxX;bx++){
      const i=by*cols+bx;
      const version=state.gridVersion??0;
      const old=ground.blocks[i];
      if(old?.version===version)continue;
      // A fire, harvest or zoning edit can also mark the grid dirty. Redraw
      // only changed terrain and the one-tile halo sampled across boundaries.
      const x=bx*BLOCK,y=by*BLOCK;
      const width=Math.min(BLOCK,state.width-x), height=Math.min(BLOCK,state.height-y);
      const terrain=old?.terrain??[];
      let changed=false, index=0;
      for(let yy=Math.max(0,y-1); yy<=Math.min(state.height-1,y+height); yy++){
        const row=state.tiles[yy];
        for(let xx=Math.max(0,x-1); xx<=Math.min(state.width-1,x+width); xx++){
          if(terrain[index]!==row[xx].terrain) {
            changed=true;
            terrain[index]=row[xx].terrain;
          }
          index++;
        }
      }
      if(changed)paintGroundBlock(ground,x*pitch,y*pitch,width*pitch,height*pitch);
      if(old)old.version=version;
      else ground.blocks[i]={version,terrain};
    }
  }
  const w=maxX-minX+1,h=maxY-minY+1;
  const smooth=ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(ground.canvas,minX*pitch,minY*pitch,w*pitch,h*pitch,minX*TILE_SIZE,minY*TILE_SIZE,w*TILE_SIZE,h*TILE_SIZE);
  ctx.imageSmoothingEnabled=smooth;
  return true;
}

function isDoorOrHubTile(t: Tile | undefined): number {
  if (!t || !t.structure) return 0;
  const st = t.structure.type;
  if (st === 'door') return 2;
  if (
    st === 'campfire' ||
    st === 'table' ||
    st === 'stove' ||
    st === 'shelf' ||
    st === 'research_bench' ||
    st === 'horseshoe_pin' ||
    st === 'tavern_bar' ||
    st === 'hearth_cafe' ||
    st === 'game_hall'
  ) {
    return 1;
  }
  return 0;
}

/**
 * Renders subtle organic worn dirt footpaths right outside doors and linking nearby colony hubs.
 */
function drawWornFootpath(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  h: number
) {
  if (tile.structure || tile.natural === 'rock' || tile.natural === 'steel_ore') return;
  if (
    tile.terrain === 'water' ||
    tile.terrain === 'wood_floor' ||
    tile.terrain === 'stone_floor'
  ) {
    return;
  }

  const x = tile.x;
  const y = tile.y;
  const tiles = state.tiles;
  const nScore = y > 0 ? isDoorOrHubTile(tiles[y - 1][x]) : 0;
  const sScore = y < state.height - 1 ? isDoorOrHubTile(tiles[y + 1][x]) : 0;
  const wScore = x > 0 ? isDoorOrHubTile(tiles[y][x - 1]) : 0;
  const eScore = x < state.width - 1 ? isDoorOrHubTile(tiles[y][x + 1]) : 0;

  let pathStrength = nScore + sScore + wScore + eScore;

  // Also connect 2 tiles out in front of a door so entrances have a natural trodden apron
  if (pathStrength === 0) {
    const n2 = y > 1 && tiles[y - 2][x].structure?.type === 'door' && !tiles[y - 1][x].structure;
    const s2 = y < state.height - 2 && tiles[y + 2][x].structure?.type === 'door' && !tiles[y + 1][x].structure;
    const w2 = x > 1 && tiles[y][x - 2].structure?.type === 'door' && !tiles[y][x - 1].structure;
    const e2 = x < state.width - 2 && tiles[y][x + 2].structure?.type === 'door' && !tiles[y][x + 1].structure;
    if (n2 || s2 || w2 || e2) pathStrength = 1;
  }

  if (pathStrength === 0) return;

  const isSnow = tile.terrain === 'snow';
  const isSand = tile.terrain === 'sand';
  const alpha = pathStrength >= 2 ? 0.34 : 0.22;
  ctx.fillStyle = isSnow
    ? `rgba(148, 163, 184, ${alpha})`
    : isSand
      ? `rgba(146, 112, 64, ${alpha})`
      : `rgba(116, 92, 62, ${alpha})`;

  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;
  ctx.beginPath();
  ctx.ellipse(
    cx + (h - 0.5) * 4,
    cy + ((h * 7) % 1 - 0.5) * 4,
    13 + (pathStrength >= 2 ? 3.5 : 0),
    10.5 + (pathStrength >= 2 ? 2.5 : 0),
    h * Math.PI,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Subtle directional stepping wear toward adjacent doors/hubs
  if (nScore > 0) {
    ctx.beginPath();
    ctx.ellipse(cx, py + 6, 9.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (sScore > 0) {
    ctx.beginPath();
    ctx.ellipse(cx, py + TILE_SIZE - 6, 9.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (wScore > 0) {
    ctx.beginPath();
    ctx.ellipse(px + 6, cy, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (eScore > 0) {
    ctx.beginPath();
    ctx.ellipse(px + TILE_SIZE - 6, cy, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny compacted stepping pebbles on trodden dirt
  ctx.fillStyle = isSnow ? 'rgba(100, 116, 139, 0.28)' : 'rgba(68, 52, 34, 0.28)';
  ctx.beginPath();
  ctx.arc(cx - 5 + h * 4, cy + 3, 1.5, 0, Math.PI * 2);
  ctx.arc(cx + 6 - h * 3, cy - 4, 1.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawTerrain(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean,
  colonyIdx?: ColonyIndex,
  zoom = 1
) {
  const h = tileHash(tile.x + (state.mapSeed??0), tile.y);
  const h2 = tileHash(tile.x + 31, tile.y + 17);
  // Subtle worn dirt footpaths near doors & colony hubs
  if (!lowPerf) {
    drawWornFootpath(ctx, state, tile, px, py, h);
  }

  // Biome & terrain handcrafted surface accents
  if (tile.terrain === 'grass' && !lowPerf) {
    if (h > 0.62) {
      // Soft multi-blade grass tuft
      ctx.strokeStyle = 'rgba(26, 56, 20, 0.38)';
      ctx.lineWidth = 1.2;
      const gx = px + 9 + ((h * 19) % 20);
      const gy = py + 14 + ((h2 * 21) % 18);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2.6, gy - 5.2);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 0.4, gy - 6.0);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 2.8, gy - 4.4);
      ctx.stroke();
    }
    // Wildflower clusters (warm marigold, frontier bluebell & cream blossoms on temperate grass)
    if (state.biome === 'temperate' && h2 > 0.84 && !tile.structure && tile.zone === 'none') {
      const fx = px + 10 + ((h * 17) % 18);
      const fy = py + 11 + ((h2 * 19) % 17);
      const flowerColor = h > 0.62 ? '#fbbf24' : h > 0.3 ? '#60a5fa' : '#fef3c7';
      ctx.fillStyle = 'rgba(28, 62, 24, 0.45)';
      ctx.beginPath();
      ctx.arc(fx, fy + 1.2, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flowerColor;
      ctx.beginPath();
      ctx.arc(fx - 2.2, fy - 0.6, 1.5, 0, Math.PI * 2);
      ctx.arc(fx + 2.3, fy + 0.4, 1.4, 0, Math.PI * 2);
      ctx.arc(fx + 0.2, fy - 2.3, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fx - 2.2, fy - 0.6, 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tile.terrain === 'dirt' && !lowPerf && h > 0.56) {
    // Small scattered river pebbles
    const rx = px + 9 + ((h * 21) % 19);
    const ry = py + 10 + ((h2 * 19) % 18);
    ctx.fillStyle = 'rgba(42, 31, 20, 0.32)';
    ctx.beginPath();
    ctx.ellipse(rx + 0.8, ry + 1, 2.7, 1.8, h * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = h2 > 0.5 ? '#9c8c78' : '#857868';
    ctx.beginPath();
    ctx.ellipse(rx, ry, 2.5, 1.6, h * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(241, 245, 249, 0.3)';
    ctx.fillRect(rx - 1, ry - 0.8, 1.2, 0.8);
    if (h > 0.78) {
      ctx.fillStyle = '#7d6e5c';
      ctx.beginPath();
      ctx.ellipse(rx + 5.5, ry + 3.2, 1.8, 1.2, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tile.terrain === 'sand' && !lowPerf) {
    if (h > 0.72) {
      // Wind-swept desert sand ripple
      ctx.strokeStyle = 'rgba(138, 108, 62, 0.28)';
      ctx.lineWidth = 1.1;
      const ry = py + 14 + ((h * 14) % 14);
      ctx.beginPath();
      ctx.moveTo(px + 5, ry);
      ctx.quadraticCurveTo(px + 20, ry - 3, px + 35, ry + 1);
      ctx.stroke();
    } else if (h2 > 0.86 && !tile.structure) {
      // Dry desert scrub sprig or sun-baked crack
      const sx = px + 11 + ((h * 17) % 16);
      const sy = py + 12 + ((h2 * 17) % 16);
      if (h > 0.45) {
        ctx.strokeStyle = 'rgba(116, 118, 66, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 3.5, sy - 4);
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 3.2, sy - 3.5);
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 0.5, sy - 5);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(118, 88, 48, 0.34)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy);
        ctx.lineTo(sx + 1, sy + 2);
        ctx.lineTo(sx + 5, sy - 1);
        ctx.moveTo(sx + 1, sy + 2);
        ctx.lineTo(sx + 2, sy + 6);
        ctx.stroke();
      }
    }
  } else if (tile.terrain === 'snow' && !lowPerf) {
    if (h > 0.68) {
      // Soft sculpted snowdrift ridge
      const dy = py + 12 + ((h2 * 16) % 16);
      ctx.strokeStyle = 'rgba(148, 174, 206, 0.36)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 6, dy + 1.4);
      ctx.quadraticCurveTo(px + 20, dy - 2.6, px + 34, dy + 1.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 7, dy);
      ctx.quadraticCurveTo(px + 20, dy - 3.8, px + 33, dy);
      ctx.stroke();
    } else if (h2 > 0.82) {
      // Subtle frost glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.fillRect(px + 8 + ((h * 21) % 20), py + 8 + ((h2 * 17) % 20), 2.4, 2.4);
    }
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

    ctx.fillStyle = 'rgba(255, 226, 178, 0.12)';
    ctx.fillRect(px + 1, py + 1.5, TILE_SIZE - 2, 2);
    ctx.fillRect(px + 1, py + TILE_SIZE * 0.66 + 1.5, TILE_SIZE - 2, 2);

    // Wave 13: Handcrafted outdoor boardwalk timber-grain, nail pegs & exposed-edge sleepers
    const isOutdoorFloor =
      colonyIdx !== undefined &&
      tile.y >= 0 &&
      tile.y < state.height &&
      tile.x >= 0 &&
      tile.x < state.width &&
      (colonyIdx.roomGrid[tile.y * state.width + tile.x] ?? -1) <= 0;
    if (isOutdoorFloor && !lowPerf && zoom >= MIN_ZOOM_IN_LIFE_ZOOM) {
      const isFloorTile = (tx: number, ty: number) => {
        const nt = state.tiles[ty]?.[tx];
        return Boolean(nt && (nt.terrain === 'wood_floor' || nt.terrain === 'stone_floor'));
      };
      const nOpen = !isFloorTile(tile.x, tile.y - 1);
      const sOpen = !isFloorTile(tile.x, tile.y + 1);
      const wOpen = !isFloorTile(tile.x - 1, tile.y);
      const eOpen = !isFloorTile(tile.x + 1, tile.y);

      // Subtle weathered timber grain hairlines & bevel highlights
      ctx.strokeStyle = 'rgba(54, 28, 10, 0.24)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      const gOff = 2 + (h * 4);
      ctx.moveTo(px + 3, py + 5.5 + (h > 0.5 ? 0.8 : 0));
      ctx.lineTo(px + TILE_SIZE - 4 - gOff, py + 5.5);
      ctx.moveTo(px + 5 + gOff, py + TILE_SIZE * 0.33 + 6.5);
      ctx.lineTo(px + TILE_SIZE - 3, py + TILE_SIZE * 0.33 + 6.5);
      ctx.moveTo(px + 4, py + TILE_SIZE * 0.66 + 6.8);
      ctx.lineTo(px + TILE_SIZE - 5, py + TILE_SIZE * 0.66 + 6.2);
      ctx.stroke();

      // Tiny wrought-iron plank peg dots beside plank joints
      ctx.fillStyle = 'rgba(34, 20, 10, 0.58)';
      ctx.fillRect(px + j1 - 2.6, py + 2.5, 1.4, 1.4);
      ctx.fillRect(px + j1 + 1.4, py + 9.5, 1.4, 1.4);
      ctx.fillRect(px + j2 - 2.4, py + TILE_SIZE * 0.33 + 3.0, 1.4, 1.4);
      ctx.fillRect(px + j2 + 1.4, py + TILE_SIZE * 0.33 + 9.0, 1.4, 1.4);

      // Exposed boardwalk edge bevel sleepers & sunlit lip
      if (nOpen) {
        ctx.fillStyle = '#5c381b';
        ctx.fillRect(px, py, TILE_SIZE, 2.6);
        ctx.fillStyle = 'rgba(255, 228, 182, 0.28)';
        ctx.fillRect(px + 1, py + 2.6, TILE_SIZE - 2, 1.2);
      }
      if (sOpen) {
        ctx.fillStyle = '#4a2b13';
        ctx.fillRect(px, py + TILE_SIZE - 3.0, TILE_SIZE, 3.0);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(px, py + TILE_SIZE - 0.8, TILE_SIZE, 1.4);
      }
      if (wOpen) {
        ctx.fillStyle = '#5c381b';
        ctx.fillRect(px, py, 2.6, TILE_SIZE);
        ctx.fillStyle = 'rgba(255, 228, 182, 0.22)';
        ctx.fillRect(px + 2.6, py + 1, 1.1, TILE_SIZE - 2);
      }
      if (eOpen) {
        ctx.fillStyle = '#4a2b13';
        ctx.fillRect(px + TILE_SIZE - 2.6, py, 2.6, TILE_SIZE);
      }
    }
  } else if (tile.terrain === 'stone_floor') {
    // Chiseled granite flagstone tiles
    ctx.fillStyle = '#85909e';
    ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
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

    // Wave 13: Handcrafted outdoor stepping-stone bevels & earthy frontier mortar curb
    const isOutdoorFloor =
      colonyIdx !== undefined &&
      tile.y >= 0 &&
      tile.y < state.height &&
      tile.x >= 0 &&
      tile.x < state.width &&
      (colonyIdx.roomGrid[tile.y * state.width + tile.x] ?? -1) <= 0;
    if (isOutdoorFloor && !lowPerf && zoom >= MIN_ZOOM_IN_LIFE_ZOOM) {
      const isFloorTile = (tx: number, ty: number) => {
        const nt = state.tiles[ty]?.[tx];
        return Boolean(nt && (nt.terrain === 'wood_floor' || nt.terrain === 'stone_floor'));
      };
      const nOpen = !isFloorTile(tile.x, tile.y - 1);
      const sOpen = !isFloorTile(tile.x, tile.y + 1);
      const wOpen = !isFloorTile(tile.x - 1, tile.y);
      const eOpen = !isFloorTile(tile.x + 1, tile.y);

      // Subtle beveled stepping-stone pads inside the flagstone quadrants
      const padShift = h > 0.5 ? 1 : 0;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.14)';
      ctx.beginPath();
      ctx.roundRect(px + 2.5 + padShift, py + 2.5, 14.5, 14.0, 3);
      ctx.roundRect(px + 22.0 - padShift, py + 22.5, 15.0, 14.0, 3);
      ctx.fill();

      ctx.strokeStyle = 'rgba(30, 41, 59, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px + 2.5 + padShift, py + 2.5, 14.5, 14.0, 3);
      ctx.roundRect(px + 22.0 - padShift, py + 22.5, 15.0, 14.0, 3);
      ctx.stroke();

      // Tiny warm earthy mortar/pebble flecks in seams
      ctx.fillStyle = h2 > 0.5 ? 'rgba(78, 96, 62, 0.34)' : 'rgba(92, 74, 54, 0.34)';
      ctx.fillRect(px + TILE_SIZE * 0.5 - 1.2, py + 6 + h * 8, 2.4, 3.2);
      ctx.fillRect(px + 8 + h2 * 10, py + TILE_SIZE * 0.5 - 1.2, 3.4, 2.2);

      // Outer stone path curb bevel where walkway meets open ground
      if (nOpen) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
        ctx.fillRect(px, py, TILE_SIZE, 2.2);
      }
      if (sOpen) {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
        ctx.fillRect(px, py + TILE_SIZE - 2.6, TILE_SIZE, 2.6);
      }
      if (wOpen) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
        ctx.fillRect(px, py, 2.2, TILE_SIZE);
      }
      if (eOpen) {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.34)';
        ctx.fillRect(px + TILE_SIZE - 2.2, py, 2.2, TILE_SIZE);
      }
    }
  } else if (tile.terrain === 'water') {
    // Soft curved riverbank shallow tint, animated foam & shoreline reeds
    const nLand = tile.y > 0 && state.tiles[tile.y - 1][tile.x].terrain !== 'water';
    const sLand = tile.y < state.height - 1 && state.tiles[tile.y + 1][tile.x].terrain !== 'water';
    const wLand = tile.x > 0 && state.tiles[tile.y][tile.x - 1].terrain !== 'water';
    const eLand = tile.x < state.width - 1 && state.tiles[tile.y][tile.x + 1].terrain !== 'water';
    if (nLand || sLand || wLand || eLand) {
      // Curved shoreline reeds & cattails along land-water banks
      if (!lowPerf && h > 0.61) {
        const reedSway = reducedMotion ? 0 : Math.sin(animTime * 2.1 + tile.x * 1.4 + tile.y) * 1.5;
        const rx = nLand
          ? px + 10 + ((h * 20) % 20)
          : sLand
            ? px + 10 + ((h2 * 20) % 20)
            : wLand
              ? px + 5.5
              : px + TILE_SIZE - 5.5;
        const ry = nLand
          ? py + 5.5
          : sLand
            ? py + TILE_SIZE - 3.5
            : py + 12 + ((h * 18) % 16);

        ctx.strokeStyle = state.biome === 'tundra' ? '#5e766b' : '#356b38';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(rx - 2, ry);
        ctx.quadraticCurveTo(rx - 3.5, ry - 5, rx - 4 + reedSway, ry - 9.5);
        ctx.moveTo(rx, ry + 0.5);
        ctx.quadraticCurveTo(rx + 0.5, ry - 6, rx + 0.8 + reedSway, ry - 11);
        ctx.moveTo(rx + 2.2, ry);
        ctx.quadraticCurveTo(rx + 4, ry - 4.5, rx + 4.5 + reedSway, ry - 8.5);
        ctx.stroke();

        // Warm brown cattail tip on temperate banks
        if (state.biome === 'temperate' && h2 > 0.55) {
          ctx.fillStyle = '#6b3e1f';
          ctx.beginPath();
          ctx.ellipse(rx + 0.8 + reedSway, ry - 9.5, 1.3, 2.6, 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Gentle specular water ripples & sunlit shimmer lines
    if (h > (lowPerf ? 0.74 : 0.48)) {
      const waveOffset = reducedMotion ? 0 : Math.sin(animTime * 2 + tile.x + tile.y) * 2.8;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      const wx=px+7+((h*47)%12)+waveOffset;
      const wy=py+10+h2*17;
      ctx.moveTo(wx,wy);
      ctx.quadraticCurveTo(wx+6,wy-1.6,wx+11+h2*5,wy);
      if(h2>.51){
        ctx.moveTo(wx-1,wy+4);
        ctx.lineTo(wx+4,wy+4);
      }
      ctx.stroke();

      // Tiny specular sun glint sparkle on open water
      if (!lowPerf && h2 > 0.65) {
        const glint = reducedMotion
          ? 0.45
          : 0.2 + 0.55 * (Math.sin(animTime * 3.4 + tile.x * 2.1 + tile.y * 1.7) * 0.5 + 0.5);
        ctx.fillStyle = `rgba(240, 249, 255, ${glint.toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(px + 14 + ((h * 14) % 14) + waveOffset * 0.4, py + 12 + ((h2 * 16) % 16), 2.4, 1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (tile.terrain === 'rich_soil') {
    if (h>.48) {
      ctx.fillStyle='rgba(23, 36, 18, 0.26)';
      ctx.fillRect(px+7+h2*16,py+9+h*21,5,2);
      ctx.fillRect(px+15+h2*12,py+6+h*18,3,2);
    }
  }
}

function drawZone(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  px: number,
  py: number,
  stockpileSlot?: StockpileTileVisualSlot
) {
  if (tile.zone === 'none') return;
  if (tile.zone === 'stockpile') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    // Grounded wooden pallet slats so stockpile zones feel tangible
    ctx.fillStyle = 'rgba(138, 96, 52, 0.30)';
    ctx.fillRect(px + 3, py + 5, TILE_SIZE - 6, 2.4);
    ctx.fillRect(px + 3, py + TILE_SIZE / 2 - 1.2, TILE_SIZE - 6, 2.2);
    ctx.fillRect(px + 3, py + TILE_SIZE - 7.4, TILE_SIZE - 6, 2.4);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    // Wave 22: Render real physical stockpile goods on wooden pallet bays (when not overlaid by a shelf)
    if (!tile.structure && stockpileSlot && stockpileSlot.items.length > 0) {
      const count = Math.min(stockpileSlot.items.length, STOCKPILE_BAY_OFFSETS.length);
      for (let i = 0; i < count; i++) {
        const item = stockpileSlot.items[i];
        const off = STOCKPILE_BAY_OFFSETS[i];
        drawStockpileItemSprite(ctx, item.kind, px + off.x, py + off.y, item.tint);
      }
    }
  } else if (tile.zone === 'grow') {
    ctx.fillStyle = 'rgba(74, 222, 128, 0.12)';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    if(tile.cropPlan){
      ctx.fillStyle='#473525';
      ctx.fillRect(px+3,py+3,8,8);
      ctx.fillStyle=crops[cropPlan(tile)].color;
      ctx.fillRect(px+4,py+4,6,6);
    }
    // Subtle plowed furrow guides inside grow zones
    ctx.fillStyle = 'rgba(52, 34, 18, 0.2)';
    ctx.fillRect(px + 4, py + 10, TILE_SIZE - 8, 2);
    ctx.fillRect(px + 4, py + 20, TILE_SIZE - 8, 2);
    ctx.fillRect(px + 4, py + 30, TILE_SIZE - 8, 2);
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
// Natural Objects & Handcrafted 2.5D Biome Flora & Faceted Landmarks
// ============================================================================

/**
 * Deterministic, NaN-safe wind sway offset for stylized 2.5D frontier trees.
 */
export function computeTreeWindSway(
  x: number,
  y: number,
  timeSec: number,
  reducedMotion = false,
  amplitude = 1.65
): number {
  if (reducedMotion) return 0;
  const tx = Number.isFinite(x) ? x : 0;
  const ty = Number.isFinite(y) ? y : 0;
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const amp = Number.isFinite(amplitude) ? amplitude : 1.65;
  return Math.sin(t + tx * 0.7 + ty * 1.1) * amp;
}

function drawNatural(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
) {
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const h = tileHash(tile.x+(state.mapSeed??0), tile.y);

  if (tile.natural === 'rock' || tile.natural === 'steel_ore') {
    const isOre = tile.natural === 'steel_ore';
    // Neighboring rock cells share displaced corners. Cut an irregular
    // silhouette at the outside and keep a lit facet on each mineable cell.
    const rock = (t?:Tile)=>t?.natural==='rock'||t?.natural==='steel_ore';
    const {x,y}=tile;
    const w=rock(state.tiles[y][x-1]), e=rock(state.tiles[y][x+1]);
    const n=rock(state.tiles[y-1]?.[x]), s=rock(state.tiles[y+1]?.[x]);
    const v=tileHash(y+103,x);
    const desert=state.biome==='desert', frost=state.biome==='tundra';
    const dark=isOre?'#283547':desert?'#66362b':frost?'#394557':'#3f3936';
    const wall=isOre?'#3a4d61':desert?'#914732':frost?'#566a7e':'#64584c';
    const mid=isOre?'#506680':desert?'#b95d3d':frost?'#778d9d':'#837467';
    const cap=isOre?'#7690a6':desert?(h>.45?'#e1935c':'#d98050'):frost?'#a7bcca':h>.45?'#a2937e':'#998673';
    const shape=(color:string,...points:number[])=>{
      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
      ctx.closePath();
      ctx.fill();
    };
    const nw=tileHash(x,y),ne=tileHash(x+1,y),sw=tileHash(x,y+1),se=tileHash(x+1,y+1);
    const ax=px+(w?nw*17-9:5+nw*7),ay=py+(n?tileHash(y,x+4)*18-10:nw*8+1);
    const bx=px+(e?ne*17+32:36-ne*6),by=py+(n?tileHash(y,x+5)*18-10:ne*9+1);
    const cx1=px+(w?sw*17-9:sw*9+4),cy1=py+(s?tileHash(y+1,x+4)*18+32:39-sw*4);
    const dx=px+(e?se*17+32:36-se*8),dy=py+(s?tileHash(y+1,x+5)*18+32:39-se*4);
    const u=px+10+17*h,m=py+11+13*v,b=px+20+v*9,z=py+21+h*7;
    const wallH=s?0:10;
    if(!s || !e){
      ctx.fillStyle='rgba(45,26,23,.28)';
      ctx.beginPath();
      ctx.ellipse(cx+3,cy+9,18,12,.12,0,Math.PI*2);
      ctx.fill();
    }
    const lx=px+(w?(nw+sw)*8.5-9:1), rx=px+(e?(ne+se)*8.5+32:39);
    const ly=(ay+cy1)*.5,ry=(by+dy)*.5;
    shape(dark,ax,ay,bx,by,rx,ry,dx,dy,cx1,cy1,lx,ly);
    shape(mid,ax,ay,bx,by,rx,ry,dx,dy-wallH,cx1,cy1-wallH,lx,ly);
    const ridge=py+v*7+4;
    const edge=n && h>.51;
    shape(cap,lx,ly,ax,ay,bx,by,bx-5,edge?ridge:m-3,u,m,lx+5,ly+2);
    if(!lowPerf)shape('rgba(255,229,187,.14)',ax+4,ay+3,u,ridge,bx-5,by,u,m);
    shape(e && s?'rgba(25,19,20,.13)':wall,u,m,bx-5,edge?ridge:m-3,bx,by,rx,ry,dx,dy-wallH,u+6,m+7);
    if(!s){
      shape(wall,lx+1,ly+2,cx1,cy1-wallH,dx,dy-wallH,dx,dy-2,cx1+1,cy1-2);
      if(desert && !isOre)shape('#e59460',cx1,cy1-9,dx,dy-9,dx,dy-7,cx1+1,cy1-7);
    }
    if(!lowPerf || frost){
      shape(frost&&!isOre?'#e8f4f7':'rgba(255,224,169,.55)',
        lx+1,ly,ax+1,ay+1,bx,by,ax+4,ay+(frost?9:3));
      if(frost&&!isOre && h>.35)shape('#c8dce5',ax+4,ay+9,bx,by,bx-6,by+6,u,m,lx+1,ly);
      if(h>.36)shape('rgba(28,24,30,.33)',u,m,u-3,m+6,lx+5,ly+4,u-5,m+4);
      if(!s && v>.38){
        ctx.fillStyle=wall;
        ctx.fillRect(dx+1,dy-2,5,3);
        ctx.fillStyle=cap;
        ctx.fillRect(dx+1,dy-3,4,2);
      }
    }

    if (isOre) {
      // Cool blue facets distinguish the ore even under snow or dusk.
      const offset=5-h*9;
      shape('#4076ad',px+6,py+13+offset,px+15,py+7+offset,px+20,py+12+offset,px+11,py+18+offset);
      shape('#83c3f4',px+6,py+13+offset,px+15,py+7+offset,px+17,py+10+offset,px+9,py+15+offset);
      shape('#60a5fa',px+18,z-2,b+4,z-8,b+6,z-3,px+20,z+2);
      const glint = reducedMotion || lowPerf
        ? .7
        : .45+.55*(Math.sin(animTime*2.8+x*1.9+y*1.3)*.5+.5);
      ctx.fillStyle='rgba(224,242,254,'+glint.toFixed(2)+')';
      ctx.fillRect(px+11,py+10+offset,4,2);
      ctx.fillRect(b-1,z-5,4,2);
    }
    return;
  }

  if (tile.natural === 'tree') {
    const sway = lowPerf
      ? 0
      : computeTreeWindSway(tile.x, tile.y, animTime, reducedMotion, 1.65);

    // Soft double-layered grounded contact shadow (canopy drop + darker trunk AO disc)
    ctx.fillStyle = 'rgba(11, 17, 20, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx + 5 + sway * 0.22, cy + 11.5, 14.8, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(8, 13, 16, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 0.5, cy + 12.2, 7.2, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (state.biome === 'desert') {
      if(h<.19){
        // A low flowering paddle cactus uses the same wood-source marker.
        for(const [dx,dy,angle] of [[0,6,0],[-6,0,-.7],[6,1,.72],[1,-6,.3],[-8,-8,.08]]){
          const ax=cx+dx+sway*.28,ay=cy+dy;
          ctx.fillStyle=dy<0?'#589456':'#31704b';
          ctx.strokeStyle='#274334';
          ctx.lineWidth=1.3;
          ctx.beginPath();
          ctx.ellipse(ax,ay,4.4,6.8,angle,0,Math.PI*2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle='#a6bd66';
          ctx.fillRect(ax-2,ay-3,1.7,3.3);
          ctx.fillRect(ax+1,ay+1,1.4,1.4);
        }
        ctx.fillStyle='#c34039';
        ctx.fillRect(cx-10,cy-17,5,4);
        ctx.fillRect(cx,cy-15,4,3);
        ctx.fillStyle='#ffca5f';
        ctx.fillRect(cx-9,cy-17,3,2);
        return;
      }
      if (h > 0.58) {
        // Twisted Desert Acacia with flared roots & layered umbrella canopy
        ctx.strokeStyle = '#5c3a1d';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 1, cy + 12);
        ctx.quadraticCurveTo(cx + 2, cy + 4, cx + sway * 0.45, cy - 3);
        ctx.moveTo(cx + 0.5, cy + 2);
        ctx.lineTo(cx - 6 + sway * 0.5, cy - 4);
        ctx.moveTo(cx + 0.5, cy + 1);
        ctx.lineTo(cx + 7 + sway * 0.5, cy - 3.5);
        ctx.stroke();
        ctx.lineCap = 'butt';

        // Root flare
        ctx.fillStyle = '#472b14';
        ctx.beginPath();
        ctx.ellipse(cx - 1, cy + 12.2, 4.8, 2.1, 0, 0, Math.PI * 2);
        ctx.fill();

        // 4 overlapping flat-topped acacia canopy pads
        ctx.fillStyle = '#2d4b23';
        ctx.beginPath();
        ctx.ellipse(cx + 1 + sway * 0.8, cy - 4, 15, 6.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#182b12';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.fillStyle = '#446b31';
        ctx.beginPath();
        ctx.ellipse(cx - 6.5 + sway * 0.9, cy - 6.5, 9.2, 4.8, -0.08, 0, Math.PI * 2);
        ctx.ellipse(cx + 6.5 + sway * 0.9, cy - 5.8, 8.8, 4.4, 0.08, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#628d42';
        ctx.beginPath();
        ctx.ellipse(cx - 1 + sway, cy - 8.5, 10.2, 4.6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Warm top-left sunlit desert-gold rim highlight
        ctx.fillStyle = 'rgba(218, 232, 134, 0.42)';
        ctx.beginPath();
        ctx.ellipse(cx - 3.5 + sway, cy - 10.2, 6.2, 2.2, -0.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Sculpted Ribbed Saguaro Cactus
        const csw = sway * 0.28;
        ctx.fillStyle = '#1b4726';
        ctx.beginPath();
        ctx.ellipse(cx + csw * 0.2, cy + 11.8, 5.2, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2b6738';
        ctx.strokeStyle = '#13311a';
        ctx.lineWidth = 1.3;
        // Left arm
        ctx.beginPath();
        ctx.roundRect(cx - 11.5 + csw, cy - 4.5, 7, 4.6, 2.2);
        ctx.roundRect(cx - 11.5 + csw, cy - 11.5, 4.6, 9.5, 2.2);
        ctx.fill();
        ctx.stroke();
        // Right arm
        ctx.beginPath();
        ctx.roundRect(cx + 4 + csw, cy - 0.5, 7.5, 4.6, 2.2);
        ctx.roundRect(cx + 7 + csw, cy - 9.5, 4.6, 11.5, 2.2);
        ctx.fill();
        ctx.stroke();
        // Main ribbed column
        ctx.fillStyle = '#387e46';
        ctx.beginPath();
        ctx.roundRect(cx - 4.2 + csw, cy - 14.5, 8.4, 26.5, 4.2);
        ctx.fill();
        ctx.stroke();
        // Sunlit left rib & dark right groove
        ctx.fillStyle = '#68b270';
        ctx.fillRect(cx - 2.3 + csw, cy - 12.5, 2.1, 22);
        ctx.fillStyle = 'rgba(15, 42, 22, 0.32)';
        ctx.fillRect(cx + 1.4 + csw, cy - 12, 1.4, 21.5);
        // Occasional warm desert crown blossom
        if (h < 0.34) {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(cx - 0.5 + csw, cy - 15.2, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(cx - 0.8 + csw, cy - 15.6, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // Textured Bark Trunk with Flared Roots (Temperate & Tundra)
    ctx.fillStyle = '#4d2f18';
    ctx.beginPath();
    ctx.moveTo(cx - 5.2, cy + 12.5);
    ctx.quadraticCurveTo(cx - 3.4, cy + 7.5, cx - 3.2, cy + 1);
    ctx.lineTo(cx + 3.2, cy + 1);
    ctx.quadraticCurveTo(cx + 3.4, cy + 7.5, cx + 5.2, cy + 12.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6e4526';
    ctx.fillRect(cx - 2.2, cy + 2, 1.8, 9.5);
    ctx.strokeStyle = '#241409';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    if (state.biome === 'tundra') {
      // Snow-Dusted Alpine Fir (4 scalloped curved conifer bough tiers + snow pillows)
      for (let i = 0; i < 4; i++) {
        const ty = cy + 6.5 - i * 6.2;
        const w = 14.2 - i * 2.4;
        const bh = 10.5 - i * 0.8;
        const sw = sway * (0.28 + i * 0.24);
        const fillCol =
          i === 0 ? '#13362a' : i === 1 ? '#1b4a39' : i === 2 ? '#24604a' : '#2f765b';

        ctx.fillStyle = fillCol;
        ctx.strokeStyle = '#0c231b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + sw, ty - bh);
        ctx.quadraticCurveTo(cx + w * 0.62 + sw * 0.6, ty - bh * 0.35, cx + w + sw * 0.5, ty);
        ctx.quadraticCurveTo(cx + sw * 0.5, ty + 2.4, cx - w + sw * 0.5, ty);
        ctx.quadraticCurveTo(cx - w * 0.62 + sw * 0.6, ty - bh * 0.35, cx + sw, ty - bh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Sculpted snow pillow resting along upper-left bough cap
        ctx.fillStyle = '#e8f0f7';
        ctx.beginPath();
        ctx.moveTo(cx + sw, ty - bh + 0.7);
        ctx.quadraticCurveTo(cx + w * 0.45 + sw * 0.7, ty - bh * 0.55, cx + w * 0.66 + sw * 0.65, ty - bh * 0.32);
        ctx.quadraticCurveTo(cx + sw * 0.65, ty - bh * 0.2, cx - w * 0.72 + sw * 0.65, ty - bh * 0.28);
        ctx.quadraticCurveTo(cx - w * 0.45 + sw * 0.7, ty - bh * 0.6, cx + sw, ty - bh + 0.7);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    // Temperate Biome: Frontier Pines & Broadleaf Frontier Oaks
    if (h > 0.56) {
      // 4-tier scalloped Frontier Pine with sunlit top-left needles
      for (let i = 0; i < 4; i++) {
        const ty = cy + 6 - i * 5.8;
        const w = 14 - i * 2.4;
        const bh = 10.2 - i * 0.8;
        const sw = sway * (0.28 + i * 0.24);
        const fillCol =
          i === 0 ? '#153d21' : i === 1 ? '#1e542c' : i === 2 ? '#296c37' : '#398645';

        ctx.fillStyle = fillCol;
        ctx.strokeStyle = '#0c2413';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx + sw, ty - bh);
        ctx.quadraticCurveTo(cx + w * 0.62 + sw * 0.6, ty - bh * 0.35, cx + w + sw * 0.5, ty);
        ctx.quadraticCurveTo(cx + sw * 0.5, ty + 2.2, cx - w + sw * 0.5, ty);
        ctx.quadraticCurveTo(cx - w * 0.62 + sw * 0.6, ty - bh * 0.35, cx + sw, ty - bh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Warm sunlit upper-left rim glint
        ctx.fillStyle = 'rgba(176, 224, 128, 0.24)';
        ctx.beginPath();
        ctx.moveTo(cx + sw, ty - bh + 1);
        ctx.lineTo(cx - w * 0.15 + sw * 0.7, ty - bh * 0.28);
        ctx.lineTo(cx - w * 0.68 + sw * 0.65, ty - bh * 0.26);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Broadleaf Frontier Oak: 4 overlapping organic foliage clusters with rich depth
      const sw = sway;
      // 1. Deep shaded underside base canopy cluster
      ctx.fillStyle = '#153f20';
      ctx.strokeStyle = '#0c2613';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.arc(cx + 2 + sw * 0.85, cy - 1.5, 13.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 2. Left & right midtone bough clusters
      ctx.fillStyle = '#215c2d';
      ctx.beginPath();
      ctx.arc(cx - 7.5 + sw * 0.9, cy - 4.5, 8.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#266833';
      ctx.beginPath();
      ctx.arc(cx + 7.2 + sw * 0.9, cy - 5, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 3. Central lush crown cluster
      ctx.fillStyle = '#317c3c';
      ctx.beginPath();
      ctx.arc(cx - 1.2 + sw, cy - 8.2, 10.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(12, 38, 19, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // 4. Warm top-left sunlit highlight cluster & rim
      ctx.fillStyle = '#4ea04f';
      ctx.beginPath();
      ctx.arc(cx - 4.2 + sw, cy - 10.2, 6.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(208, 240, 146, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx - 5.5 + sw, cy - 12.2, 4.2, 2.3, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tile.natural === 'berry_bush') {
    const sway = reducedMotion || lowPerf ? 0 : Math.sin(animTime * 1.8 + tile.x + tile.y) * 0.6;
    ctx.fillStyle = 'rgba(11, 17, 20, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx + 2.5, cy + 9.5, 11.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3-lobe scalloped leafy bush
    ctx.fillStyle = '#194e25';
    ctx.strokeStyle = '#0e2f16';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx + 3.5 + sway, cy + 2.5, 8.4, 0, Math.PI * 2);
    ctx.arc(cx - 4 + sway, cy + 2.5, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#297036';
    ctx.beginPath();
    ctx.arc(cx - 0.5 + sway, cy - 1.5, 8.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 47, 22, 0.6)';
    ctx.stroke();

    ctx.fillStyle = '#429149';
    ctx.beginPath();
    ctx.arc(cx - 3 + sway, cy - 3.8, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Plump ruby berry clusters with specular shine dots
    if (readyToHarvest(tile)) {
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(cx - 4.8 + sway, cy - 0.5, 2.5, 0, Math.PI * 2);
      ctx.arc(cx + 4.2 + sway, cy + 2.2, 2.5, 0, Math.PI * 2);
      ctx.arc(cx + 1.5 + sway, cy - 4.5, 2.3, 0, Math.PI * 2);
      ctx.arc(cx - 0.6 + sway, cy + 3.5, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx - 5.1 + sway, cy - 0.9, 1.7, 0, Math.PI * 2);
      ctx.arc(cx + 3.9 + sway, cy + 1.8, 1.7, 0, Math.PI * 2);
      ctx.arc(cx + 1.2 + sway, cy - 4.9, 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(cx - 5.8 + sway, cy - 1.8, 1.1, 1.1);
      ctx.fillRect(cx + 3.2 + sway, cy + 0.9, 1.1, 1.1);
      ctx.fillRect(cx + 0.7 + sway, cy - 5.6, 1.0, 1.0);
    }
    return;
  }

  if (tile.natural === 'crop_rice') {
    const g = tile.cropGrowth;
    const stalkH = 5 + g * 12;
    const sway = reducedMotion || lowPerf ? 0 : Math.sin(animTime * 2.2 + tile.x * 0.8 + tile.y) * 1.4;
    const ripe = readyToHarvest(tile);
    if (tile.crop) {
      const id=cropOf(tile);
      for (let i=0;i<3;i++) {
        const x=px+9+i*11, y=py+33-(i%2)*5;
        const tip=y-Math.round(stalkH*(id==='maize'?1.43:id==='potato'||id==='sweetpotato'||id==='squash'||id==='berries'?.61:1));
        ctx.fillStyle='#563c2e';
        ctx.fillRect(x-5,y-3,11,4);
        ctx.fillStyle=id==='berries'?'#245639':'#386538';
        ctx.fillRect(x-1,tip,3,y-tip);
        const w=id==='beans'||id==='yarrow'?4:6;
        ctx.fillRect(x-w,tip+2,w,5);
        ctx.fillRect(x+1,tip-1,w,6);
        ctx.fillStyle=id==='maize'?'#a7c954':'#75b850';
        ctx.fillRect(x-w,tip+1,w-1,3);
        ctx.fillRect(x+1,tip-1,w,3);
        if (g<.48) continue;
        ctx.fillStyle=ripe?crops[id].color:'#9db774';
        if (id==='potato'||id==='sweetpotato'||id==='squash') {
          ctx.fillRect(x-5,y-2,5,3);
          ctx.fillRect(x+2,y-4,4,4);
        } else if (id==='berries'||id==='tomato') {
          ctx.fillRect(x-5,tip+2,3,3);
          ctx.fillRect(x+1,tip-3,3,3);
          ctx.fillRect(x+4,tip+3,3,3);
        } else if (id==='cotton'||id==='yarrow'||id==='flax') {
          ctx.fillRect(x-4,tip-3,8,5);
          ctx.fillRect(x-2,tip-5,4,8);
          if(ripe){ctx.fillStyle='#fff';ctx.fillRect(x-2,tip-3,3,2);}
        } else {
          ctx.fillRect(x-4,tip+2,3,id==='beans'?7:9);
          ctx.fillRect(x+2,tip,3,6);
          if(ripe){ctx.fillStyle='#fcf6a4';ctx.fillRect(x-4,tip+3,1,4);}
        }
      }
      return;
    }
    ctx.strokeStyle = ripe ? '#eab308' : g > 0.5 ? '#4ade80' : '#86efac';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const rx = px + 7.5 + i * 8.2;
      const baseY = py + TILE_SIZE - 7 - (i % 2) * 3;
      const tipX = rx + (ripe ? 2.5 : 0.6) + sway * (0.6 + g * 0.4);
      const tipY = baseY - stalkH;
      ctx.beginPath();
      ctx.moveTo(rx, baseY);
      ctx.quadraticCurveTo(rx + sway * 0.4, baseY - stalkH * 0.55, tipX, tipY);
      ctx.stroke();

      if (ripe) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(tipX + 1.2, tipY + 1, 2.2, 1.2, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// ============================================================================
// Structures (All 26 Types + 2.5D Bevel, Glowing Windows & Living Atmosphere)
// ============================================================================

const SPIKE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [12, 12],
  [28, 12],
  [20, 20],
  [12, 28],
  [28, 28],
];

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
  ctx.fillStyle = 'rgba(11, 17, 20, 0.30)';
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 3.5, w, h, radius);
  ctx.fill();
}

/**
 * Rising translucent chimney/hearth smoke or kitchen steam wisps (zero allocations).
 */
function drawRisingSmokeWisps(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  animTime: number,
  seed: number,
  isSteam: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
) {
  if (lowPerf || reducedMotion) return;
  for (let i = 0; i < 3; i++) {
    const phase = (animTime * 0.42 + seed * 3.1 + i * 0.333) % 1;
    const driftX = Math.sin(phase * Math.PI * 2.2 + seed * 5 + i) * (2.6 + phase * 3.2);
    const sx = baseX + driftX;
    const sy = baseY - phase * 18;
    const radius = 2.2 + phase * 4.2;
    const alpha = Math.sin(phase * Math.PI) * (isSteam ? 0.34 : 0.28);
    if (alpha <= 0.02) continue;
    ctx.fillStyle = isSteam
      ? `rgba(241, 245, 249, ${alpha.toFixed(2)})`
      : `rgba(203, 213, 225, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Gentle rising ember sparks for active campfires, stoves, and forges (zero heap allocations).
 */
function drawEmberSparks(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  animTime: number,
  seed: number,
  mode: 'hearth' | 'forge' | 'kitchen',
  lowPerf: boolean,
  reducedMotion: boolean
) {
  if (lowPerf || reducedMotion) return;
  const count = mode === 'kitchen' ? 2 : 3;
  const riseH = mode === 'forge' ? 20 : mode === 'hearth' ? 17 : 12;
  const speed = mode === 'forge' ? 0.95 : mode === 'hearth' ? 0.72 : 0.6;
  for (let i = 0; i < count; i++) {
    const phase = (animTime * speed + seed * 4.7 + i * (1 / count)) % 1;
    const weave = Math.sin(phase * Math.PI * 3.1 + seed * 7 + i * 2.3) * (2.4 + phase * 3.6);
    const ex = baseX + weave;
    const ey = baseY - phase * riseH;
    const alpha = Math.sin(phase * Math.PI) * (mode === 'kitchen' ? 0.62 : 0.9);
    if (alpha <= 0.05) continue;
    const r = (mode === 'forge' ? 1.45 : 1.2) * (1 - phase * 0.45);
    ctx.fillStyle =
      phase < 0.42
        ? `rgba(254, 240, 138, ${alpha.toFixed(2)})`
        : `rgba(251, 146, 60, ${(alpha * 0.88).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawConnectedWall(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  colonyIdx: ColonyIndex,
  tile: Tile,
  px: number,
  py: number,
  isStone: boolean,
  darkness: number,
  lowPerf = false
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
    ctx.fillStyle = 'rgba(11, 17, 20, 0.38)';
    ctx.fillRect(px + (w ? 0 : 2), py + TILE_SIZE - 1, TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 1), 7);
  }
  if (!e) {
    ctx.fillStyle = 'rgba(11, 17, 20, 0.2)';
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

  // Subtle vertical masonry/timber texture on south-facing wall facade
  if (!s) {
    ctx.strokeStyle = isStone ? 'rgba(15, 23, 42, 0.45)' : 'rgba(32, 16, 6, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wallX + wallW * 0.33, py + TILE_SIZE - 8.5);
    ctx.lineTo(wallX + wallW * 0.33, wallY + wallH);
    ctx.moveTo(wallX + wallW * 0.67, py + TILE_SIZE - 8.5);
    ctx.lineTo(wallX + wallW * 0.67, wallY + wallH);
    ctx.stroke();
  }

  // Raised top cap
  const capX = wallX + (w ? 0 : 2);
  const capY = wallY + (n ? 0 : 2);
  const capW = wallW - (w ? 0 : 2) - (e ? 0 : 2);
  const capH = wallH - (n ? 0 : 2) - (s ? 0 : 7);
  ctx.fillStyle = topColor;
  ctx.fillRect(capX, capY, capW, capH);

  // Crisp 2.5D top-face bevel highlight & bottom lip shade
  ctx.fillStyle = highlightColor;
  ctx.fillRect(capX, capY, capW, 3);
  if (!s) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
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

  // Warm amber glowing interior window slits on south-facing enclosed room walls!
  if (
    !s &&
    w &&
    e &&
    !n &&
    (tile.x + tile.y) % 2 === 0 &&
    tile.y > 0 &&
    colonyIdx.roomGrid[(tile.y - 1) * state.width + tile.x] > 0
  ) {
    const winX = px + 11;
    const winY = py + TILE_SIZE - 8.2;
    const winW = 18;
    const winH = 5.4;
    const nightGlow = Math.max(0, Math.min(1, (darkness - 0.08) / 0.38));

    // Recessed timber/stone window frame
    ctx.fillStyle = rimColor;
    ctx.fillRect(winX - 1.2, winY - 1, winW + 2.4, winH + 1.8);

    if (nightGlow > 0.05) {
      // Glowing warm hearthlight shining through enclosed cabin window at dusk/night
      ctx.fillStyle = `rgba(245, 158, 11, ${(0.55 + nightGlow * 0.45).toFixed(2)})`;
      ctx.fillRect(winX, winY, winW, winH);
      ctx.fillStyle = `rgba(254, 240, 138, ${(0.5 + nightGlow * 0.48).toFixed(2)})`;
      ctx.fillRect(winX + 2, winY + 0.8, winW - 4, winH - 1.8);

      // Soft warm amber light spill onto the ground just south of the wall
      ctx.fillStyle = `rgba(245, 166, 66, ${(nightGlow * 0.28).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(winX, py + TILE_SIZE);
      ctx.lineTo(winX + winW, py + TILE_SIZE);
      ctx.lineTo(winX + winW + 5, py + TILE_SIZE + 9);
      ctx.lineTo(winX - 5, py + TILE_SIZE + 9);
      ctx.closePath();
      ctx.fill();
    } else {
      // Daytime shaded glass pane with subtle sky sheen
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(winX, winY, winW, winH);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.fillRect(winX + 1.5, winY + 0.7, 5, 2.2);
    }

    // Center window mullion bar
    ctx.fillStyle = rimColor;
    ctx.fillRect(px + TILE_SIZE / 2 - 0.8, winY - 0.5, 1.6, winH + 1);
  }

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

  // Wave 21: Winter / cold_snap crisp pale frost highlights along exposed roof eaves
  if (isWinterOrColdSnap(state)) {
    const frostSeed = tileHash(tile.x + 17, tile.y + 31);
    // Crisp pale frost sheen along exposed north/top roof eave
    if (!n || !s) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(capX + 0.5, capY, Math.max(2, capW - 1), !n ? 3.2 : 2.2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(capX + 1, capY + 0.4, Math.max(1, capW - 2), 1.2);
    }
    // Exposed south roof eave frost lip + subtle deterministic crystalline icicle pips
    if (!s) {
      const eaveY = capY + capH - 1.6;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.86)';
      ctx.fillRect(capX + 0.5, eaveY, Math.max(2, capW - 1), 2.1);
      if (!lowPerf) {
        ctx.fillStyle = '#bae6fd';
        const pipCount = 2 + (frostSeed > 0.55 ? 1 : 0);
        for (let k = 0; k < pipCount; k++) {
          const frac = (k + 0.5) / pipCount;
          const ix = capX + 3 + frac * Math.max(4, capW - 6);
          const ih = 2.0 + tileHash(tile.x * 3 + k, tile.y * 5 + 1) * 1.8;
          ctx.beginPath();
          ctx.moveTo(ix - 1.1, eaveY + 1.8);
          ctx.lineTo(ix + 1.1, eaveY + 1.8);
          ctx.lineTo(ix, eaveY + 1.8 + ih);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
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
  colonyIdx: ColonyIndex,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  powered: boolean,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean,
  stockpileSlot?: StockpileTileVisualSlot
) {
  const s = tile.structure;
  if (!s) return;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  const rawStructType = s.type as string;
  if (isShipModuleType(rawStructType)) {
    drawShipModuleStructure(
      ctx,
      state,
      tile,
      rawStructType,
      px,
      py,
      animTime,
      lowPerf,
      reducedMotion
    );
  } else if (isWave26ProductionStructure(rawStructType)) {
    drawWave26ProductionStructure(
      ctx,
      state,
      tile,
      rawStructType,
      px,
      py,
      animTime,
      powered,
      lowPerf,
      reducedMotion
    );
  } else if (isWave27ProductionStructure(rawStructType)) {
    drawWave27ProductionStructure(
      ctx,
      state,
      tile,
      rawStructType,
      px,
      py,
      animTime,
      powered,
      lowPerf,
      reducedMotion
    );
  } else if (isWave28ProductionStructure(rawStructType)) {
    drawWave28ProductionStructure(
      ctx,
      state,
      tile,
      rawStructType,
      px,
      py,
      animTime,
      powered,
      lowPerf,
      reducedMotion
    );
  } else if (isWave29PowerStructure(rawStructType)) {
    drawWave29PowerStructure(
      ctx,
      state,
      tile,
      rawStructType,
      px,
      py,
      animTime,
      powered,
      lowPerf,
      reducedMotion
    );
  } else if (isWave36StructTempType(rawStructType)) {
    const meta = s as unknown as {
      isOpen?: boolean;
      fuelWood?: number;
      comfortLinked?: boolean;
      quality?: string;
      powered?: boolean;
    };
    drawWave36StructTempSprite(ctx, rawStructType, px, py, {
      powered: typeof meta.powered === 'boolean' ? meta.powered : powered,
      isOpen: typeof meta.isOpen === 'boolean' ? meta.isOpen : undefined,
      fuelWood: typeof meta.fuelWood === 'number' ? meta.fuelWood : undefined,
      comfortLinked: typeof meta.comfortLinked === 'boolean' ? meta.comfortLinked : undefined,
      quality: typeof meta.quality === 'string' ? meta.quality : undefined,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tile.x,
      tileY: tile.y,
    });
  } else if (isWave37OrbitalPodType(rawStructType)) {
    const meta = s as unknown as {
      powered?: boolean;
      hasActiveShip?: boolean;
      shipHailed?: boolean;
      fuelChemfuel?: number;
      maxFuelChemfuel?: number;
      hasPod?: boolean;
      showTradeRing?: boolean;
      launching?: boolean;
      launchProgress?: number;
      landing?: boolean;
      dropPodLanding?: boolean;
    };
    drawWave37OrbitalPodSprite(ctx, rawStructType, px, py, {
      powered: typeof meta.powered === 'boolean' ? meta.powered : powered,
      hasActiveShip: typeof meta.hasActiveShip === 'boolean' ? meta.hasActiveShip : undefined,
      shipHailed: typeof meta.shipHailed === 'boolean' ? meta.shipHailed : undefined,
      fuelChemfuel: typeof meta.fuelChemfuel === 'number' ? meta.fuelChemfuel : undefined,
      maxFuelChemfuel: typeof meta.maxFuelChemfuel === 'number' ? meta.maxFuelChemfuel : undefined,
      hasPod: typeof meta.hasPod === 'boolean' ? meta.hasPod : undefined,
      showTradeRing: typeof meta.showTradeRing === 'boolean' ? meta.showTradeRing : undefined,
      launching: typeof meta.launching === 'boolean' ? meta.launching : undefined,
      launchProgress: typeof meta.launchProgress === 'number' ? meta.launchProgress : undefined,
      landing: typeof meta.landing === 'boolean' ? meta.landing : undefined,
      dropPodLanding: typeof meta.dropPodLanding === 'boolean' ? meta.dropPodLanding : undefined,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tile.x,
      tileY: tile.y,
    });
  } else if (isWave38AnomOdysType(rawStructType)) {
    const meta = s as unknown as {
      powered?: boolean;
      monolithLevel?: number;
      entityId?: string | null;
      hasHarvester?: boolean;
      hasInhibitor?: boolean;
      reinforcementLevel?: number;
      blackoutDanger?: boolean;
      escapeRiskPct?: number;
      agitation?: number;
      gravcoreTier?: number;
      thrustersTier?: number;
      chemfuelTankTier?: number;
      crewCabinsTier?: number;
      hullPct?: number;
      expeditionActive?: boolean;
      launchReady?: boolean;
    };
    drawWave38AnomOdysSprite(ctx, rawStructType, px, py, {
      powered: typeof meta.powered === 'boolean' ? meta.powered : powered,
      monolithLevel: typeof meta.monolithLevel === 'number' ? meta.monolithLevel : undefined,
      entityId: typeof meta.entityId === 'string' || meta.entityId === null ? meta.entityId : undefined,
      hasHarvester: typeof meta.hasHarvester === 'boolean' ? meta.hasHarvester : undefined,
      hasInhibitor: typeof meta.hasInhibitor === 'boolean' ? meta.hasInhibitor : undefined,
      reinforcementLevel: typeof meta.reinforcementLevel === 'number' ? meta.reinforcementLevel : undefined,
      blackoutDanger: typeof meta.blackoutDanger === 'boolean' ? meta.blackoutDanger : undefined,
      escapeRiskPct: typeof meta.escapeRiskPct === 'number' ? meta.escapeRiskPct : undefined,
      agitation: typeof meta.agitation === 'number' ? meta.agitation : undefined,
      gravcoreTier: typeof meta.gravcoreTier === 'number' ? meta.gravcoreTier : undefined,
      thrustersTier: typeof meta.thrustersTier === 'number' ? meta.thrustersTier : undefined,
      chemfuelTankTier: typeof meta.chemfuelTankTier === 'number' ? meta.chemfuelTankTier : undefined,
      crewCabinsTier: typeof meta.crewCabinsTier === 'number' ? meta.crewCabinsTier : undefined,
      hullPct: typeof meta.hullPct === 'number' ? meta.hullPct : undefined,
      expeditionActive: typeof meta.expeditionActive === 'boolean' ? meta.expeditionActive : undefined,
      launchReady: typeof meta.launchReady === 'boolean' ? meta.launchReady : undefined,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tile.x,
      tileY: tile.y,
    });
  } else if (isWave39MechsCourtType(rawStructType)) {
    const meta = s as unknown as {
      powered?: boolean;
      gestating?: string | null;
      progress?: number;
      active?: boolean;
      carrying?: boolean;
      welding?: boolean;
    };
    drawWave39MechsCourtSprite(ctx, rawStructType, px, py, {
      powered: typeof meta.powered === 'boolean' ? meta.powered : powered,
      gestating: typeof meta.gestating === 'string' || meta.gestating === null ? meta.gestating : undefined,
      progress: typeof meta.progress === 'number' ? meta.progress : undefined,
      active: typeof meta.active === 'boolean' ? meta.active : undefined,
      carrying: typeof meta.carrying === 'boolean' ? meta.carrying : undefined,
      welding: typeof meta.welding === 'boolean' ? meta.welding : undefined,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tile.x,
      tileY: tile.y,
    });
  } else switch (s.type) {
    case 'wood_wall':
      drawConnectedWall(ctx, state, colonyIdx, tile, px, py, false, darkness, lowPerf);
      break;
    case 'stone_wall':
      drawConnectedWall(ctx, state, colonyIdx, tile, px, py, true, darkness, lowPerf);
      break;
    case 'door': {
      const vertWall =
        isWallLike(state.tiles[tile.y - 1]?.[tile.x]) ||
        isWallLike(state.tiles[tile.y + 1]?.[tile.x]);
      // Warm threshold sill & 2.5D south-face drop shadow
      ctx.fillStyle = 'rgba(11, 17, 20, 0.32)';
      ctx.fillRect(px + 2, py + TILE_SIZE - 4, TILE_SIZE - 4, 5.5);
      if (vertWall) {
        ctx.fillStyle = '#4a2b13';
        ctx.beginPath();
        ctx.roundRect(px + 7.5, py + 1, TILE_SIZE - 15, TILE_SIZE - 2, 2.5);
        ctx.fill();
        ctx.fillStyle = '#ba7e42';
        ctx.fillRect(px + 10.5, py + 4, TILE_SIZE - 21, TILE_SIZE - 8);
        ctx.fillStyle = 'rgba(255, 228, 184, 0.3)';
        ctx.fillRect(px + 10.5, py + 4, TILE_SIZE - 21, 2.5);
        ctx.strokeStyle = '#693d18';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 12.5, py + 6, TILE_SIZE - 25, TILE_SIZE - 12);
        // Iron strap hinges
        ctx.fillStyle = '#334155';
        ctx.fillRect(px + 10.5, py + 8, 4.5, 2);
        ctx.fillRect(px + 10.5, py + TILE_SIZE - 10, 4.5, 2);
        // Brass knob
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(cx + 2, py + TILE_SIZE - 13, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#4a2b13';
        ctx.beginPath();
        ctx.roundRect(px + 1, py + 7, TILE_SIZE - 2, TILE_SIZE - 14, 2.5);
        ctx.fill();
        ctx.fillStyle = '#ba7e42';
        ctx.fillRect(px + 4, py + 10, TILE_SIZE - 8, TILE_SIZE - 20);
        ctx.fillStyle = 'rgba(255, 228, 184, 0.32)';
        ctx.fillRect(px + 4, py + 10, TILE_SIZE - 8, 2.5);
        ctx.strokeStyle = '#693d18';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 6, py + 12, TILE_SIZE - 12, TILE_SIZE - 24);
        // Iron strap hinges
        ctx.fillStyle = '#334155';
        ctx.fillRect(px + 6, py + 13, 4.5, 2);
        ctx.fillRect(px + 6, py + TILE_SIZE - 15, 4.5, 2);
        // Brass knob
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
      for (let i = 0; i < SPIKE_OFFSETS.length; i++) {
        const sx = SPIKE_OFFSETS[i][0];
        const sy = SPIKE_OFFSETS[i][1];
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
    case 'table': {
      drawBuildingShadow(ctx, px + 4, py + 9, TILE_SIZE - 8, TILE_SIZE - 17, 4);
      // Tucked timber benches
      ctx.fillStyle = '#6b3812';
      ctx.beginPath();
      ctx.roundRect(px + 12, py + 2.5, 16, 5.5, 2);
      ctx.roundRect(px + 12, py + TILE_SIZE - 8, 16, 5.5, 2);
      ctx.fill();
      // Grained honey-wood tabletop
      ctx.fillStyle = '#a46828';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 8.5, TILE_SIZE - 8, TILE_SIZE - 17, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.22)';
      ctx.fillRect(px + 6, py + 10, TILE_SIZE - 12, 2.4);
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + 5, cy - 1);
      ctx.lineTo(px + TILE_SIZE - 5, cy - 1);
      ctx.moveTo(px + 5, cy + 4);
      ctx.lineTo(px + TILE_SIZE - 5, cy + 4);
      ctx.stroke();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 8.5, TILE_SIZE - 8, TILE_SIZE - 17, 4);
      ctx.stroke();

      // A temporary work mat, vise and blank replace the place setting only
      // while a builder is physically working on a tabletop order.
      if (state.weaponOrders?.items?.length && state.pawns.some(p =>
          p.job.type === 'craft_weapon' && p.job.targetX === tile.x && p.job.targetY === tile.y &&
          !p.dead && !p.downed && !p.awayOnExpeditionId && !p.path.length &&
          Math.hypot(tile.x + .5 - p.x, tile.y + .5 - p.y) <= 1.55)) {
        ctx.fillStyle = '#263941';
        ctx.beginPath();
        ctx.roundRect(px + 7, cy - 7, 26, 14, 2);
        ctx.fill();
        ctx.fillStyle = '#965623';
        ctx.fillRect(px + 9, cy - 2, 12, 4);
        ctx.fillStyle = '#f3b84b';
        ctx.fillRect(px + 10, cy - 1.5, 9, 1);
        ctx.fillStyle = '#b2c0cc';
        ctx.fillRect(px + 18, cy - 1.5, 13, 3);
        ctx.fillStyle = '#f2f5ea';
        ctx.fillRect(px + 18, cy - 1.5, 13, 1);
        ctx.fillStyle = '#8095a6';
        ctx.fillRect(px + 17, cy - 5, 7, 3.5);
        ctx.fillRect(px + 17, cy + 1.5, 7, 3.5);
        ctx.fillStyle = '#e3a44d';
        ctx.fillRect(px + 20, cy + 5, 1.5, 3);
        ctx.fillRect(px + 17.5, cy + 8, 6.5, 1.5);
        break;
      }

      // Lived-in frontier tableware (ceramic mug & wooden plate or warm candle)
      const th = tileHash(tile.x, tile.y);
      ctx.fillStyle = '#e7dec8';
      ctx.beginPath();
      ctx.arc(px + 12, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(px + 12, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (th > 0.45) {
        // Warm brass tabletop candle
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(px + 25.5, cy - 2.5, 3, 4.5);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(px + 27, cy - 3.6, 1.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Frontier tin mug
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(px + 27, cy + 1, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'shelf': {
      drawBuildingShadow(ctx, px + 3.5, py + 5, TILE_SIZE - 7, TILE_SIZE - 9, 3.5);
      // Sturdy walnut storage rack frame
      ctx.fillStyle = '#5c371a';
      ctx.beginPath();
      ctx.roundRect(px + 3.5, py + 5, TILE_SIZE - 7, TILE_SIZE - 10, 3.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 178, 0.18)';
      ctx.fillRect(px + 5, py + 5.5, TILE_SIZE - 10, 2);
      ctx.strokeStyle = '#27170b';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Recessed walnut interior cabinet bays (truthfully visible when empty)
      ctx.fillStyle = '#3d2412';
      ctx.fillRect(px + 5.5, py + 7.5, TILE_SIZE - 11, 10.5);
      ctx.fillRect(px + 5.5, py + 21.3, TILE_SIZE - 11, 11.2);

      // Crisp walnut horizontal shelf slats & subtle vertical bay divider
      ctx.fillStyle = '#854d1e';
      ctx.fillRect(px + 5.5, py + 15.8, TILE_SIZE - 11, 2.2);
      ctx.fillRect(px + 5.5, py + 18.5, TILE_SIZE - 11, 2.8);
      ctx.fillRect(px + 5.5, py + 30.2, TILE_SIZE - 11, 2.2);
      ctx.fillStyle = 'rgba(255, 224, 178, 0.22)';
      ctx.fillRect(px + 5.5, py + 18.5, TILE_SIZE - 11, 0.9);
      ctx.fillRect(px + 5.5, py + 30.2, TILE_SIZE - 11, 0.8);
      // Center vertical timber post dividing left/right shelf cubbies
      ctx.fillStyle = '#4e2e16';
      ctx.fillRect(px + TILE_SIZE / 2 - 0.8, py + 7.5, 1.6, TILE_SIZE - 15);

      // Wave 22: Render real stocked colony goods (coats, weapons, gear, medicine, meals, tools, books, sculptures)
      if (stockpileSlot && stockpileSlot.items.length > 0) {
        const count = Math.min(stockpileSlot.items.length, SHELF_BAY_OFFSETS.length);
        for (let i = 0; i < count; i++) {
          const item = stockpileSlot.items[i];
          const off = SHELF_BAY_OFFSETS[i];
          drawStockpileItemSprite(ctx, item.kind, px + off.x, py + off.y, item.tint);
        }
      }
      break;
    }
    case 'horseshoe_pin':
      ctx.fillStyle = 'rgba(11, 17, 20, 0.24)';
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
    case 'tavern_bar': {
      // Frontier Timber Bar Counter + Warm Amber Lantern Glow + Frothy Mugs & Stools
      const barPulse = reducedMotion ? 0.9 : 0.78 + Math.sin(animTime * 4.5 + tile.x * 1.3) * 0.16;
      drawBuildingShadow(ctx, px + 2.5, py + 6.5, TILE_SIZE - 5, TILE_SIZE - 13, 4);
      // Two tucked barstools along the front edge
      ctx.fillStyle = '#5c2d0e';
      ctx.strokeStyle = '#291205';
      ctx.lineWidth = 1;
      for (const sx of [px + 11, px + 29]) {
        ctx.beginPath();
        ctx.arc(sx, py + TILE_SIZE - 5.5, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#9a5824';
        ctx.beginPath();
        ctx.arc(sx, py + TILE_SIZE - 5.8, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c2d0e';
      }
      // Polished mahogany/walnut bar counter body
      ctx.fillStyle = '#7c3f14';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 7, TILE_SIZE - 6, TILE_SIZE - 17, 4);
      ctx.fill();
      // Warm amber counter sheen & front brass rail
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.fillRect(px + 5, py + 8.2, TILE_SIZE - 10, 2.5);
      ctx.fillStyle = '#d99a3a';
      ctx.fillRect(px + 5, py + TILE_SIZE - 11.5, TILE_SIZE - 10, 1.8);
      ctx.strokeStyle = '#3b1d07';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 7, TILE_SIZE - 6, TILE_SIZE - 17, 4);
      ctx.stroke();
      // Row of amber bottle & frothy ale mugs on the bar top
      ctx.fillStyle = '#15803d';
      ctx.fillRect(px + 7.5, py + 11.5, 3, 6.5);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 13.5, py + 13, 4.5, 5.5);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + 13.5, py + 11.8, 4.5, 1.8);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(px + 20.5, py + 13.5, 4.2, 5);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + 20.5, py + 12.2, 4.2, 1.7);
      // Warm glowing amber tavern lantern on the right counter corner
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.32 * barPulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px + 31, py + 14.5, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(px + 31, py + 14.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'hearth_cafe': {
      // Brick Hearth Oven + Warm Cafe Counter + Striped Awning & Rising Coffee Steam
      const cafePulse = reducedMotion ? 0.88 : 0.76 + Math.sin(animTime * 5.2 + tile.y * 1.7) * 0.18;
      drawBuildingShadow(ctx, px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);
      // Brick hearth baking oven body (top/back half)
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4.5, TILE_SIZE - 6, 15, 3.5);
      ctx.fill();
      // Subtle terracotta mortar courses
      ctx.strokeStyle = 'rgba(67, 20, 7, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 10);
      ctx.lineTo(px + TILE_SIZE - 4, py + 10);
      ctx.moveTo(px + 14, py + 5);
      ctx.lineTo(px + 14, py + 10);
      ctx.moveTo(px + 26, py + 5);
      ctx.lineTo(px + 26, py + 10);
      ctx.stroke();
      // Glowing hearth firebox arch
      ctx.fillStyle = `rgba(251, 146, 60, ${(0.88 * cafePulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, py + 15.5, 5.2, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, py + 15.5, 2.6, Math.PI, 0);
      ctx.fill();
      // Striped warm canvas cafe awning lip along top edge
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#fef3c7';
        ctx.fillRect(px + 4 + i * 5.3, py + 4.5, 5.3, 3.4);
      }
      // Timber cafe serving counter (front half)
      ctx.fillStyle = '#b4692c';
      ctx.beginPath();
      ctx.roundRect(px + 3.5, py + 19, TILE_SIZE - 7, 15, 3.5);
      ctx.fill();
      ctx.strokeStyle = '#431407';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      // Ceramic steaming cups & pastry tray on counter
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(px + 12.5, py + 26, 3.0, 0, Math.PI * 2);
      ctx.arc(px + 27.5, py + 26, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(px + 12.5, py + 26, 1.7, 0, Math.PI * 2);
      ctx.arc(px + 27.5, py + 26, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(px + 17.5, py + 23.2, 5.5, 5.6, 1.5);
      ctx.fill();
      // Gentle cafe steam wisps
      const cafeSeed = tileHash(tile.x, tile.y) + 0.63;
      drawRisingSmokeWisps(ctx, px + 12.5, py + 22, animTime * 0.85, cafeSeed, true, lowPerf, reducedMotion);
      break;
    }
    case 'game_hall': {
      // Carved Recreation Chess & Music Table + Stools + Warm Candle
      drawBuildingShadow(ctx, px + 4, py + 6.5, TILE_SIZE - 8, TILE_SIZE - 13, 4);
      // Four carved stools tucked around the sides
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#2e1065';
      ctx.lineWidth = 0.9;
      for (const [sx, sy] of [
        [px + 12, py + 4.2],
        [px + 28, py + 4.2],
        [px + 12, py + TILE_SIZE - 4.2],
        [px + 28, py + TILE_SIZE - 4.2],
      ]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Rich carved plum-mahogany recreation table
      ctx.fillStyle = '#5b2a4a';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 7.5, TILE_SIZE - 8, TILE_SIZE - 15, 4);
      ctx.fill();
      ctx.strokeStyle = '#271022';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Inlaid 4x4 checkered strategy board on left side
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#fef3c7' : '#3b1d07';
          ctx.fillRect(px + 7.5 + c * 3.4, py + 13.2 + r * 3.4, 3.4, 3.4);
        }
      }
      // Miniature brass lute / music sheet & warm table candle on right side
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(px + 23.5, py + 13.5, 7.5, 6.2);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(px + 24.8, py + 15.5);
      ctx.lineTo(px + 29.8, py + 15.5);
      ctx.moveTo(px + 24.8, py + 17.6);
      ctx.lineTo(px + 29.8, py + 17.6);
      ctx.stroke();
      // Carved lute body & neck
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.ellipse(px + 26.5, py + 24, 3.4, 2.4, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 28.8, py + 22.8);
      ctx.lineTo(px + 33.2, py + 20.5);
      ctx.stroke();
      break;
    }
    case 'solar_panel': {
      drawBuildingShadow(ctx, px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 7, 3);
      // Chamfered brushed aluminum frame
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 8, 3);
      ctx.fill();
      ctx.stroke();
      // Deep silicon solar array
      ctx.fillStyle = '#075985';
      ctx.fillRect(px + 5.5, py + 6.5, TILE_SIZE - 11, TILE_SIZE - 13);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
      ctx.fillRect(px + 5.5, py + 6.5, TILE_SIZE - 11, 3);
      // Crisp photovoltaic cell grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(px + 15, py + 6.5);
      ctx.lineTo(px + 15, py + TILE_SIZE - 6.5);
      ctx.moveTo(px + 25, py + 6.5);
      ctx.lineTo(px + 25, py + TILE_SIZE - 6.5);
      ctx.moveTo(px + 5.5, py + 15.5);
      ctx.lineTo(px + TILE_SIZE - 5.5, py + 15.5);
      ctx.moveTo(px + 5.5, py + 24.5);
      ctx.lineTo(px + TILE_SIZE - 5.5, py + 24.5);
      ctx.stroke();

      // Animated diagonal metallic sunlight sheen sweep
      if (!lowPerf && !reducedMotion && darkness < 0.35) {
        const sweep = ((animTime * 0.45 + tile.x * 0.17 + tile.y * 0.11) % 2.4) - 0.6;
        if (sweep >= 0 && sweep <= 1) {
          const sx = px + 6 + sweep * 20;
          ctx.fillStyle = 'rgba(224, 242, 254, 0.26)';
          ctx.beginPath();
          ctx.moveTo(sx, py + 6.5);
          ctx.lineTo(sx + 6, py + 6.5);
          ctx.lineTo(sx + 1, py + TILE_SIZE - 6.5);
          ctx.lineTo(sx - 5, py + TILE_SIZE - 6.5);
          ctx.closePath();
          ctx.fill();
        }
      }
      // Power status LED
      ctx.fillStyle = darkness < 0.35 && state.weather.type !== 'solar_flare' ? '#34d399' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE - 7.5, py + 7.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'battery': {
      drawBuildingShadow(ctx, px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 7, 4);
      // Heavy industrial steel capacitor casing
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 8, 4);
      ctx.fill();
      // Copper top terminal posts
      ctx.fillStyle = '#d97706';
      ctx.fillRect(px + 10, py + 2.5, 5, 2.5);
      ctx.fillRect(px + TILE_SIZE - 15, py + 2.5, 5, 2.5);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(px + 7, py + 5.2, TILE_SIZE - 14, 2);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 4, TILE_SIZE - 10, TILE_SIZE - 8, 4);
      ctx.stroke();

      const isOff = state.weather.type === 'solar_flare';
      const chargePct = Math.max(0, Math.min(1, (state.batteryCharge ?? 300) / 600));
      const litBars = isOff ? 0 : Math.max(1, Math.round(chargePct * 4));
      const pulse = reducedMotion ? 1 : 0.78 + Math.sin(animTime * 4.5 + tile.x) * 0.22;
      for (let i = 0; i < 4; i++) {
        const barIdx = 3 - i;
        if (isOff) {
          ctx.fillStyle = '#ef4444';
        } else if (barIdx < litBars) {
          ctx.fillStyle =
            barIdx === litBars - 1
              ? `rgba(52, 211, 153, ${pulse.toFixed(2)})`
              : '#10b981';
        } else {
          ctx.fillStyle = '#334155';
        }
        ctx.fillRect(px + 9, py + 9 + i * 6, TILE_SIZE - 18, 4);
      }
      break;
    }
    case 'bed': {
      // Handcrafted Frontier Wooden Bed + Soft Pillow + Warm Stitched Quilt
      const quilt = QUILT_PALETTE[Math.floor(tileHash(tile.x, tile.y) * QUILT_PALETTE.length)];
      drawBuildingShadow(ctx, px + 4.5, py + 3, TILE_SIZE - 9, TILE_SIZE - 5, 4);
      // Warm walnut/oak timber frame
      ctx.fillStyle = '#6b3e1b';
      ctx.beginPath();
      ctx.roundRect(px + 4.5, py + 2.5, TILE_SIZE - 9, TILE_SIZE - 5, 4);
      ctx.fill();
      // Carved headboard bevel & corner posts
      ctx.fillStyle = '#8d5324';
      ctx.fillRect(px + 5.5, py + 3, TILE_SIZE - 11, 3.2);
      ctx.fillStyle = '#4a2810';
      ctx.fillRect(px + 4.5, py + 2.5, 3.2, 4.5);
      ctx.fillRect(px + TILE_SIZE - 7.7, py + 2.5, 3.2, 4.5);
      ctx.strokeStyle = '#1e1208';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(px + 4.5, py + 2.5, TILE_SIZE - 9, TILE_SIZE - 5, 4);
      ctx.stroke();

      // Plump soft cream pillow with crease shading
      ctx.fillStyle = '#f8f3e9';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 6.5, TILE_SIZE - 16, 7.8, 3.2);
      ctx.fill();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.fillRect(px + 10, py + 11.8, TILE_SIZE - 20, 1.8);

      // Warm stitched frontier quilt
      ctx.fillStyle = quilt.base;
      ctx.beginPath();
      ctx.roundRect(px + 7.5, py + 15, TILE_SIZE - 15, TILE_SIZE - 19.5, 2.5);
      ctx.fill();
      // Folded top quilt cuff
      ctx.fillStyle = quilt.cuff;
      ctx.fillRect(px + 7.5, py + 15, TILE_SIZE - 15, 3.8);
      // Delicate diagonal frontier quilt stitching
      ctx.strokeStyle = quilt.stitch;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(px + 9, py + 20);
      ctx.lineTo(px + TILE_SIZE - 9, py + 32);
      ctx.moveTo(px + TILE_SIZE - 9, py + 20);
      ctx.lineTo(px + 9, py + 32);
      ctx.moveTo(px + 9, py + 26);
      ctx.lineTo(px + TILE_SIZE - 9, py + 26);
      ctx.stroke();
      break;
    }
    case 'med_bed': {
      // Crisp Clinical Hospital Bed + White Linen + Crimson Cross + Bedside IV Pulse Glow
      drawBuildingShadow(ctx, px + 4.5, py + 3, TILE_SIZE - 9, TILE_SIZE - 5, 4);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(px + 4.5, py + 3, TILE_SIZE - 9, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.28)';
      ctx.fillRect(px + 6, py + 3.5, TILE_SIZE - 12, 2);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      // Crisp hospital pillow
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(px + 8, py + 6.5, TILE_SIZE - 16, 7.5, 3);
      ctx.fill();
      // Crisp white linen & soft teal clinical fold cuff
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(px + 7.5, py + 15, TILE_SIZE - 15, TILE_SIZE - 19.5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(px + 7.5, py + 15, TILE_SIZE - 15, 3.4);
      // Bold crimson medical cross emblem
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx - 5, cy + 4.5, 10, 3);
      ctx.fillRect(cx - 1.5, cy + 1, 3, 10);

      // Miniature bedside IV stand & pulsing emerald/cyan vital sign glow
      const ivPulse = reducedMotion ? 0.85 : 0.45 + 0.55 * (Math.sin(animTime * 4.2 + tile.x) * 0.5 + 0.5);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + TILE_SIZE - 6.5, py + 2, 2, 10);
      ctx.fillStyle = `rgba(45, 212, 191, ${ivPulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE - 5.5, py + 4.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE - 5.5, py + 4.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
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
      if (s.earthGrave) {
        // A soil mound and a spray of wildflowers distinguish a hand-dug grave.
        ctx.fillStyle = 'rgba(17,25,24,.35)';
        ctx.beginPath();
        ctx.ellipse(cx + 1, cy + 3, 10.5, 14.5, -.12, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = '#79503d';
        ctx.strokeStyle = '#3e3030';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 10, 14, -.12, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#aa7550';
        ctx.beginPath();
        ctx.ellipse(cx - 1, cy - 2, 8, 11, -.12, 0, 2 * Math.PI);
        ctx.fill();
        for (const dx of [-4, 3, 0]) {
          const tip = cy - (dx === 0 ? 7 : 2);
          ctx.strokeStyle = '#354832';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx - 1, cy + 7);
          ctx.lineTo(cx + dx, tip);
          ctx.stroke();
          ctx.fillStyle = dx === 0 ? '#ffe4a0' : '#fff4cf';
          ctx.beginPath();
          ctx.arc(cx + dx, tip, 2.35, 0, 2 * Math.PI);
          ctx.fill();
          ctx.fillStyle = '#d28130';
          ctx.fillRect(cx + dx - 1, tip - 1, 2, 2);
        }
        break;
      }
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
      // Cozy Frontier Hearth: Stone Ring, Crossed Logs, Dancing Flame Tongues & Rising Smoke Wisps
      const flick1 = reducedMotion ? 0 : Math.sin(animTime * 11.5 + tile.x * 1.7) * 2.1;
      const flick2 = reducedMotion ? 0 : Math.cos(animTime * 14.2 + tile.y * 2.1) * 1.6;
      // Soft warm ground halo + shadow
      ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, 17, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx + 1, cy + 4.5, 14, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Faceted hearth stones
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.2;
        const sx = cx + Math.cos(a) * 10.5;
        const sy = cy + 1 + Math.sin(a) * 8.6;
        ctx.fillStyle = i % 2 === 0 ? '#78716c' : '#57534e';
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 3.8, 3, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Charred crossed firewood logs
      ctx.strokeStyle = '#5c3416';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 5);
      ctx.lineTo(cx + 7, cy - 2);
      ctx.moveTo(cx + 7, cy + 5);
      ctx.lineTo(cx - 7, cy - 2);
      ctx.stroke();
      ctx.lineCap = 'butt';
      // Glowing ember bed
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2.5, 6.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Outer dancing orange flame tongue
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 3);
      ctx.quadraticCurveTo(cx - 8, cy - 4, cx + flick1 * 0.65, cy - 12 - Math.abs(flick2) * 0.8);
      ctx.quadraticCurveTo(cx + 8, cy - 4, cx + 7, cy + 3);
      ctx.quadraticCurveTo(cx, cy + 6.5, cx - 7, cy + 3);
      ctx.fill();
      // Side dancing tongue
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, cy + 2);
      ctx.quadraticCurveTo(cx - 7.5 + flick2 * 0.4, cy - 3, cx - 3.5 + flick2 * 0.5, cy - 8.5);
      ctx.quadraticCurveTo(cx - 0.5, cy - 3, cx - 1, cy + 2);
      ctx.fill();
      // Bright golden inner flame core
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + 2.5);
      ctx.quadraticCurveTo(cx - 4.5, cy - 2.5, cx + flick2 * 0.45, cy - 7.5 - Math.abs(flick1) * 0.4);
      ctx.quadraticCurveTo(cx + 4.5, cy - 2.5, cx + 4, cy + 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(cx, cy + 0.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
      // Rising translucent hearth smoke wisps & floating ember sparks
      const hearthSeed = tileHash(tile.x, tile.y);
      drawRisingSmokeWisps(ctx, cx, cy - 11, animTime, hearthSeed, false, lowPerf, reducedMotion);
      drawEmberSparks(ctx, cx, cy - 5, animTime, hearthSeed + 0.17, 'hearth', lowPerf, reducedMotion);
      break;
    }
    case 'stove': {
      // Cast-iron Frontier Kitchen Range + Simmering Pot + Glowing Burners + Steam/Smoke Wisps & Embers
      const stoveInUse = state.pawns.some(
        (p) =>
          !p.dead &&
          !p.downed &&
          p.job.type === 'cook' &&
          p.job.targetX === tile.x &&
          p.job.targetY === tile.y
      );
      const stoveWarm = powered || stoveInUse;
      drawBuildingShadow(ctx, px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 9, 4);
      ctx.fillStyle = '#293548';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 4);
      ctx.fill();
      ctx.stroke();
      // Brushed iron stovetop plate
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 5.5, py + 7.5, TILE_SIZE - 11, TILE_SIZE - 16);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.26)';
      ctx.fillRect(px + 5.5, py + 7.5, TILE_SIZE - 11, 2);
      // Warm brass oven handle along front lip
      ctx.fillStyle = '#d4a353';
      ctx.fillRect(px + 10, py + TILE_SIZE - 8.2, TILE_SIZE - 20, 2);
      // Twin glowing hearth burners
      const glow = stoveWarm ? (reducedMotion ? 1 : 0.8 + Math.sin(animTime * 9 + tile.x) * 0.2) : 0;
      ctx.fillStyle = stoveWarm ? `rgba(249, 115, 22, ${glow.toFixed(2)})` : '#334155';
      ctx.beginPath();
      ctx.arc(px + 13, cy - 0.5, 5, 0, Math.PI * 2);
      ctx.arc(px + 27, cy - 0.5, 4.6, 0, Math.PI * 2);
      ctx.fill();
      // Simmering cast-iron stew pot on left burner
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(px + 13, cy - 0.5, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = stoveWarm ? '#d97706' : '#475569';
      ctx.beginPath();
      ctx.arc(px + 13, cy - 0.5, 2.7, 0, Math.PI * 2);
      ctx.fill();
      // Skillet on right burner
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(px + 27, cy - 0.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 29.5, cy + 2);
      ctx.lineTo(px + 33, cy + 5.5);
      ctx.stroke();
      // Gentle rising kitchen steam wisps & subtle firebox ember sparks when active
      if (stoveWarm) {
        const stoveSeed = tileHash(tile.x, tile.y) + 0.3;
        drawRisingSmokeWisps(ctx, px + 13, cy - 5, animTime, stoveSeed, true, lowPerf, reducedMotion);
        drawEmberSparks(ctx, px + 27, cy - 3, animTime, stoveSeed + 0.41, 'kitchen', lowPerf, reducedMotion);
      }
      break;
    }
    case 'forge': {
      drawWorkshop(ctx, s.type, px, py);
      const forgeSeed = tileHash(tile.x, tile.y) + 0.52;
      const pulse = reducedMotion ? 0.85 : 0.72 + Math.sin(animTime * 8.5 + tile.x * 1.9) * 0.24;
      // Warm breathing hearth core glow on forge opening
      ctx.fillStyle = `rgba(251, 146, 60, ${(0.28 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px + 14, py + 24, 8.5, 0, Math.PI * 2);
      ctx.fill();
      // Rising chimney smoke wisps & bright anvil/forge ember sparks
      drawRisingSmokeWisps(ctx, px + 13, py + 2, animTime, forgeSeed, false, lowPerf, reducedMotion);
      drawEmberSparks(ctx, px + 14, py + 17, animTime, forgeSeed + 0.23, 'forge', lowPerf, reducedMotion);
      break;
    }
    case 'mill': {
      drawWorkshop(ctx, s.type, px, py);
      const millSeed = tileHash(tile.x, tile.y) + 0.71;
      // Subtle animated stone-mill handle shimmer & warm pale flour-dust wisps
      if (!lowPerf && !reducedMotion) {
        const crankAngle = animTime * 1.9 + millSeed * 6.28;
        const hx = px + 16 + Math.cos(crankAngle) * 7.5;
        const hy = py + 17 + Math.sin(crankAngle) * 7.5;
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px + 16, py + 17);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawRisingSmokeWisps(ctx, px + 16, py + 10, animTime * 0.8, millSeed, true, lowPerf, reducedMotion);
      drawEmberSparks(ctx, px + 26, py + 18, animTime * 0.75, millSeed + 0.19, 'kitchen', lowPerf, reducedMotion);
      break;
    }
    case 'sewing_table': case 'loom': case 'irrigator': case 'herb_bench':
      drawWorkshop(ctx, s.type, px, py);
      break;
    case 'research_bench': {
      // Handcrafted Frontier Research Workbench + Glowing Blueprint Parchment + Warm Brass Desk Lamp
      drawBuildingShadow(ctx, px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 9, 4.5);
      // Rich mahogany/walnut desk frame
      ctx.fillStyle = '#4c2b1a';
      ctx.strokeStyle = '#1e120a';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 4.5);
      ctx.fill();
      ctx.stroke();
      // Smooth worktop with warm top highlight
      ctx.fillStyle = '#6f4128';
      ctx.fillRect(px + 5.5, py + 7.5, TILE_SIZE - 11, TILE_SIZE - 15);
      ctx.fillStyle = 'rgba(255, 232, 194, 0.2)';
      ctx.fillRect(px + 5.5, py + 7.5, TILE_SIZE - 11, 2);

      // Glowing schematic blueprint parchment unrolled on desk
      const pulse = powered
        ? reducedMotion
          ? 0.85
          : 0.72 + Math.sin(animTime * 4.5 + tile.x) * 0.22
        : 0.48;
      ctx.fillStyle = powered ? '#1e3a5f' : '#d6c8a8';
      ctx.fillRect(px + 8, py + 11, 16, 13);
      ctx.strokeStyle = powered
        ? `rgba(125, 211, 252, ${pulse.toFixed(2)})`
        : 'rgba(100, 72, 42, 0.55)';
      ctx.lineWidth = 0.85;
      ctx.strokeRect(px + 8, py + 11, 16, 13);
      // Blueprint schematic grid & geometric diagram lines
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 15);
      ctx.lineTo(px + 22, py + 15);
      ctx.moveTo(px + 10, py + 19);
      ctx.lineTo(px + 18, py + 19);
      ctx.arc(px + 19.5, py + 19.5, 2.3, 0, Math.PI * 2);
      ctx.stroke();

      // Stacked leather field journal on right
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(px + 26.5, py + 15, 6.5, 9.5);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + 27.5, py + 16, 4.5, 7.5);

      // Warm articulated brass desk lamp casting golden light over the blueprint
      ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
      ctx.beginPath();
      ctx.ellipse(px + 21, py + 15, 9, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d4a353';
      ctx.beginPath();
      ctx.arc(px + 29, py + 10.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(px + 27.5, py + 11.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ship_reactor':
      break;
    case 'torch': {
      const flick = reducedMotion ? 0 : Math.sin(animTime * 13 + tile.y * 1.9 + tile.x) * 1.6;
      ctx.fillStyle = 'rgba(11, 17, 20, 0.24)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 11.5, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Timber post + iron sconce cup
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 2.3, cy - 2, 4.6, 13.5);
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 4, cy - 3.5, 8, 2.8);
      // Warm glow halo
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy - 7, 10, 0, Math.PI * 2);
      ctx.fill();
      // Teardrop dancing flame
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, cy - 4);
      ctx.quadraticCurveTo(cx - 5, cy - 9, cx + flick * 0.5, cy - 13.5 - Math.abs(flick) * 0.4);
      ctx.quadraticCurveTo(cx + 5, cy - 9, cx + 4.5, cy - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, cy - 6.8, 2.6, 0, Math.PI * 2);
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

  if (isStructureBrokenDown(s)) {
    drawBrokenDownMachineIndicator(ctx, tile, px, py, animTime, lowPerf, reducedMotion);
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
// Progressive 3-Stage Construction Blueprints (0-33% / 33-70% / 70-100%)
// ============================================================================

export type ConstructionVisualStage = 'foundation' | 'framing' | 'finishing';

export interface ConstructionStageInfo {
  ratio: number;
  stage: ConstructionVisualStage;
  stageIndex: 1 | 2 | 3;
  label: string;
}

/**
 * Maps blueprint progress into deterministic 3-stage visual construction milestones:
 * - 0–33%: foundation stakes & string outline
 * - 33–70%: timber or stone framing
 * - 70–100%: near-finished rising structure
 */
export function computeConstructionStage(
  progress: number,
  workRequired: number
): ConstructionStageInfo {
  const safeProg = Number.isFinite(progress) ? progress : 0;
  const safeReq = Number.isFinite(workRequired) && workRequired > 0 ? workRequired : 1;
  const ratio = Math.max(0, Math.min(1, safeProg / safeReq));
  if (ratio < 0.33) {
    return { ratio, stage: 'foundation', stageIndex: 1, label: 'Foundation' };
  }
  if (ratio < 0.7) {
    return { ratio, stage: 'framing', stageIndex: 2, label: 'Framing' };
  }
  return { ratio, stage: 'finishing', stageIndex: 3, label: 'Finishing' };
}

function drawBlueprint(ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number) {
  const bp = tile.blueprint;
  if (!bp) return;
  const def = STRUCTURES[bp.structure];
  const stageInfo = computeConstructionStage(bp.progress, bp.workRequired);
  const pct = stageInfo.ratio;
  const isStoneStructure =
    bp.structure === 'stone_wall' ||
    bp.structure === 'stone_floor' ||
    bp.structure === 'forge' ||
    bp.structure === 'mill' ||
    bp.structure === 'grave';

  // Stage 1 (0–33%): Foundation stakes & blueprint string outline
  if (stageInfo.stage === 'foundation') {
    ctx.fillStyle = pct > 0 ? 'rgba(212, 163, 83, 0.16)' : 'rgba(56, 189, 248, 0.16)';
    ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    ctx.strokeStyle = pct > 0 ? 'rgba(245, 166, 66, 0.82)' : 'rgba(56, 189, 248, 0.82)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.3;
    ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    ctx.setLineDash([]);

    // 4 Corner survey stakes + dug footing pads
    const stakeCoords = [
      [px + 4, py + 4],
      [px + TILE_SIZE - 7, py + 4],
      [px + 4, py + TILE_SIZE - 7],
      [px + TILE_SIZE - 7, py + TILE_SIZE - 7],
    ];
    for (const [sx, sy] of stakeCoords) {
      ctx.fillStyle = 'rgba(42, 30, 18, 0.35)';
      ctx.beginPath();
      ctx.arc(sx + 1.6, sy + 3.4, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#92400e';
      ctx.fillRect(sx, sy, 3.2, 4.4);
      ctx.fillStyle = '#f5a642';
      ctx.fillRect(sx, sy, 3.2, 1.5);
    }

    // Subtle foundation chalk marks once work has begun (>0%)
    if (pct > 0) {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 9, py + 9);
      ctx.lineTo(px + TILE_SIZE - 9, py + TILE_SIZE - 9);
      ctx.moveTo(px + TILE_SIZE - 9, py + 9);
      ctx.lineTo(px + 9, py + TILE_SIZE - 9);
      ctx.stroke();
    }
  } else if (stageInfo.stage === 'framing') {
    // Stage 2 (33–70%): Timber or stone masonry framing
    const frameProgress = (pct - 0.33) / 0.37;
    ctx.fillStyle = isStoneStructure ? 'rgba(100, 116, 139, 0.28)' : 'rgba(180, 122, 58, 0.24)';
    ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    if (isStoneStructure) {
      // Laid stone masonry courses & mortar joints
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 5, py + TILE_SIZE - 14, 13, 8);
      ctx.fillRect(px + 20, py + TILE_SIZE - 14, 15, 8);
      if (frameProgress > 0.4) {
        ctx.fillStyle = '#788496';
        ctx.fillRect(px + 8, py + TILE_SIZE - 22, 14, 7);
        ctx.fillRect(px + 23, py + TILE_SIZE - 22, 11, 7);
      }
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 5, py + TILE_SIZE - 14);
      ctx.lineTo(px + TILE_SIZE - 5, py + TILE_SIZE - 14);
      ctx.stroke();
    } else {
      // Timber frame perimeter beams + cross-bracing studs
      ctx.strokeStyle = '#b07b42';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);

      ctx.strokeStyle = 'rgba(146, 64, 14, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 5, py + TILE_SIZE - 5);
      ctx.lineTo(px + TILE_SIZE - 5, py + 5);
      ctx.moveTo(px + TILE_SIZE / 2, py + 5);
      ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE - 5);
      if (frameProgress > 0.45) {
        ctx.moveTo(px + 5, py + TILE_SIZE / 2);
        ctx.lineTo(px + TILE_SIZE - 5, py + TILE_SIZE / 2);
      }
      ctx.stroke();
    }

    // Sturdy corner post / stone quoins
    ctx.fillStyle = isStoneStructure ? '#475569' : '#78350f';
    ctx.fillRect(px + 2.5, py + 2.5, 4.5, 4.5);
    ctx.fillRect(px + TILE_SIZE - 7, py + 2.5, 4.5, 4.5);
    ctx.fillRect(px + 2.5, py + TILE_SIZE - 7, 4.5, 4.5);
    ctx.fillRect(px + TILE_SIZE - 7, py + TILE_SIZE - 7, 4.5, 4.5);
  } else {
    // Stage 3 (70–100%): Near-finished rising 2.5D structure + trim cap & scaffolding
    const rise = 0.68 + ((pct - 0.7) / 0.3) * 0.32;
    const bodyH = (TILE_SIZE - 6) * rise;
    const bodyY = py + TILE_SIZE - 3 - bodyH;

    // Soft grounded drop shadow
    ctx.fillStyle = 'rgba(11, 17, 20, 0.30)';
    ctx.fillRect(px + 4, py + TILE_SIZE - 2, TILE_SIZE - 6, 4.5);

    // Rising shaded body in structure material hue
    ctx.fillStyle = def?.color ?? (isStoneStructure ? '#64748b' : '#8b5a2b');
    ctx.globalAlpha = 0.86;
    ctx.beginPath();
    ctx.roundRect(px + 3, bodyY, TILE_SIZE - 6, bodyH, 3);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Crisp top bevel cap highlight + interior seam hint
    ctx.fillStyle = 'rgba(255, 240, 210, 0.36)';
    ctx.fillRect(px + 4, bodyY + 1, TILE_SIZE - 8, 2.8);
    ctx.strokeStyle = isStoneStructure ? 'rgba(30, 41, 59, 0.45)' : 'rgba(52, 28, 10, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 4, bodyY + bodyH * 0.5);
    ctx.lineTo(px + TILE_SIZE - 4, bodyY + bodyH * 0.5);
    ctx.stroke();

    // Dark 2.5D ink outline + brass finishing scaffold plank
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(px + 3, bodyY, TILE_SIZE - 6, bodyH);
    ctx.strokeStyle = '#d4a353';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px + 5, bodyY + 4.5);
    ctx.lineTo(px + TILE_SIZE - 5, bodyY + 4.5);
    ctx.stroke();
  }

  // Blueprint short label
  const shortLabel = def?.shortName ?? 'Plan';
  ctx.fillStyle = stageInfo.stage === 'finishing' ? '#fef3c7' : '#e0f2fe';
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
// Upgraded 2.5D Living Pawns (`resolveAppearance`) + Expressive Faces & Work VFX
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
  'rescue',
  'clean',
  'craft_weapon',
  'bury',
  'tailor',
]);

function pawnIdHash(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967295;
}

export type ColonistApparelLayer = 'none' | 'coat' | 'parka' | 'wrap';
export type ColonistMicroStatus = 'none' | 'downed' | 'sleeping' | 'wounded' | 'cold';
export type ColonistWorkAnimKind =
  | 'none'
  | 'chop'
  | 'mine'
  | 'build'
  | 'cook'
  | 'tend'
  | 'farm'
  | 'research'
  | 'clean'
  | 'other';

export interface ColonistVisualProfile {
  pawnId: string;
  apparelLayer: ColonistApparelLayer;
  hasColdGear: boolean;
  hasParkaCollar: boolean;
  coatTint: string | null;
  workGearKind: string | null;
  hasWorkGearBadge: boolean;
  hasArmorVest: boolean;
  isInjured: boolean;
  isBleeding: boolean;
  hasBandageAccent: boolean;
  hasScarMark: boolean;
  effectiveTempC: number;
  isColdShivering: boolean;
  shiverOffsetX: number;
  isSleeping: boolean;
  isDowned: boolean;
  microStatus: ColonistMicroStatus;
  isWorking: boolean;
  workAnimKind: ColonistWorkAnimKind;
  workSwing: number;
  workLeanRad: number;
  idleBreath: number;
  visualSignature: string;
}

/**
 * Pure, deterministic visual profile for an on-map colonist:
 * equipped apparel layers (coat/parka/wrap, workGear badge, flak vest),
 * injury/bandage/scar cues, thermal cold-shiver state, and rhythmic work-swing.
 */
export function computeColonistVisualProfile(
  p: Pawn,
  ambientTemp: number,
  timeSec: number,
  reducedMotion = false
): ColonistVisualProfile {
  const safeTemp = Number.isFinite(ambientTemp) ? ambientTemp : 18;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const safeX = Number.isFinite(p.x) ? p.x : 0;
  const safeY = Number.isFinite(p.y) ? p.y : 0;

  let apparelLayer: ColonistApparelLayer = 'none';
  let warmthBonus = 0;
  let coatTint: string | null = null;
  if (p.worn && (p.worn.condition === undefined || p.worn.condition > 0)) {
    const pat = p.worn.pattern ?? 'coat';
    if (pat === 'parka') {
      apparelLayer = 'parka';
      warmthBonus = 13;
    } else if (pat === 'wrap') {
      apparelLayer = 'wrap';
      warmthBonus = 0;
    } else {
      apparelLayer = 'coat';
      warmthBonus = 7;
    }
    coatTint = p.worn.tint || p.coatTint || null;
  }

  const hasColdGear = apparelLayer === 'coat' || apparelLayer === 'parka';
  const hasParkaCollar = apparelLayer === 'parka';
  const workGearKind = p.workGear?.kind ?? null;
  const hasWorkGearBadge = Boolean(workGearKind);
  const hasArmorVest = Boolean(p.hasArmor);

  const isDowned = !p.dead && Boolean(p.downed);
  const isSleeping = !p.dead && !isDowned && isResting(p);
  const isBleeding = !p.dead && (p.bleeding ?? 0) > 0;
  const maxHp = Number.isFinite(p.maxHp) && p.maxHp > 0 ? p.maxHp : 100;
  const hp = Number.isFinite(p.hp) ? p.hp : maxHp;
  const isLowHp = !p.dead && hp < maxHp * 0.78;
  const isSick = !p.dead && Boolean(p.illness && p.illness.severity > 0.25);
  const isInjured = !p.dead && (isBleeding || isDowned || isLowHp || isSick);
  const hasBandageAccent = !p.dead && (isBleeding || isDowned || isLowHp);
  const hasScarMark = !p.dead && Array.isArray(p.scars) && p.scars.length > 0;

  const effectiveTempC = safeTemp + warmthBonus;
  const isColdShivering = !p.dead && !isSleeping && effectiveTempC <= 4;
  const phaseSeed = pawnIdHash(p.id || 'pawn') * 6.28318 + safeX * 0.37 + safeY * 0.23;
  const shiverOffsetX =
    isColdShivering && !reducedMotion
      ? Math.sin(safeTime * 28 + phaseSeed) * 0.85
      : 0;

  const microStatus: ColonistMicroStatus = isDowned
    ? 'downed'
    : isSleeping
      ? 'sleeping'
      : hasBandageAccent
        ? 'wounded'
        : isColdShivering
          ? 'cold'
          : 'none';

  const jobType = p.job?.type ?? 'idle';
  const hasPath = Array.isArray(p.path) && p.path.length > 0;
  const isWorking = !p.dead && !isDowned && !isSleeping && !hasPath && ACTIVE_WORK_JOBS.has(jobType);

  let workAnimKind: ColonistWorkAnimKind = 'none';
  if (isWorking) {
    if (jobType === 'chop') workAnimKind = 'chop';
    else if (jobType === 'mine') workAnimKind = 'mine';
    else if (
      jobType === 'build' ||
      jobType === 'repair' ||
      jobType === 'deconstruct' ||
      jobType === 'craft_weapon' ||
      jobType === 'tailor'
    ) {
      workAnimKind = 'build';
    } else if (jobType === 'cook') workAnimKind = 'cook';
    else if (jobType === 'tend' || jobType === 'rescue') workAnimKind = 'tend';
    else if (jobType === 'sow' || jobType === 'harvest') workAnimKind = 'farm';
    else if (jobType === 'research') workAnimKind = 'research';
    else if (jobType === 'clean') workAnimKind = 'clean';
    else workAnimKind = 'other';
  }

  let workSwing = 0;
  if (isWorking && !reducedMotion) {
    const swingPhase = phaseSeed + 0.65;
    if (workAnimKind === 'chop' || workAnimKind === 'mine') {
      workSwing = Math.sin(safeTime * 9.8 + swingPhase);
    } else if (workAnimKind === 'build') {
      workSwing = Math.sin(safeTime * 11.2 + swingPhase);
    } else if (workAnimKind === 'cook') {
      workSwing = Math.sin(safeTime * 7.2 + swingPhase) * 0.78;
    } else if (workAnimKind === 'tend') {
      workSwing = Math.sin(safeTime * 5.6 + swingPhase) * 0.6;
    } else {
      workSwing = Math.sin(safeTime * 8.2 + swingPhase) * 0.72;
    }
  }

  const workLeanRad =
    isWorking && !reducedMotion
      ? workAnimKind === 'research'
        ? 0.14
        : workSwing * 0.09
      : 0;

  const idleBreath =
    !reducedMotion && !p.dead && !isDowned && !isSleeping && !isWorking && !hasPath
      ? Math.sin(safeTime * 2.4 + safeX * 3.1 + safeY * 2.3) * 0.7
      : 0;

  const visualSignature = [
    `apparel:${apparelLayer}`,
    `gear:${workGearKind ?? 'none'}`,
    `armor:${hasArmorVest ? 1 : 0}`,
    `bandage:${hasBandageAccent ? 1 : 0}`,
    `scar:${hasScarMark ? 1 : 0}`,
    `status:${microStatus}`,
    `work:${workAnimKind}`,
  ].join('|');

  return {
    pawnId: p.id,
    apparelLayer,
    hasColdGear,
    hasParkaCollar,
    coatTint,
    workGearKind,
    hasWorkGearBadge,
    hasArmorVest,
    isInjured,
    isBleeding,
    hasBandageAccent,
    hasScarMark,
    effectiveTempC,
    isColdShivering,
    shiverOffsetX,
    isSleeping,
    isDowned,
    microStatus,
    isWorking,
    workAnimKind,
    workSwing,
    workLeanRad,
    idleBreath,
    visualSignature,
  };
}

export interface PetVisualProfile {
  nearBondedColonist: boolean;
  nearFriendlyColonist: boolean;
  tailWagSpeed: number;
  tailWagOffset: number;
  earPerkLift: number;
  earTwitchOffset: number;
  bounceOffset: number;
  happyExpression: boolean;
}

/**
 * Pure visual animation profile for colony pet (Rex):
 * heightened tail wag, perked ears, and happy bounce near bonded colonists.
 */
export function computePetVisualProfile(
  state: GameState,
  pet: Pawn,
  timeSec: number,
  reducedMotion = false
): PetVisualProfile {
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const fl = state.firstLight?.enabled ? state.firstLight : null;
  const rexHasWrench = Boolean(fl && fl.rexHasWrench && !pet.downed && !pet.dead);
  const flGreetId = fl?.rexGreetedById;
  const deerOwnerId = state.deerShelter?.petId === pet.id ? state.deerShelter.ownerId : undefined;

  let nearBondedColonist = false;
  let nearFriendlyColonist = false;
  if (!pet.dead && !pet.downed && Number.isFinite(pet.x) && Number.isFinite(pet.y)) {
    for (let i = 0; i < state.pawns.length; i++) {
      const other = state.pawns[i];
      if (other.faction !== 'colony' || other.dead || !isAtCamp(other)) continue;
      if (!Number.isFinite(other.x) || !Number.isFinite(other.y)) continue;
      const dist = Math.hypot(other.x - pet.x, other.y - pet.y);
      const isBonded =
        other.bondedPetId === pet.id ||
        pet.bondedPetId === other.id ||
        (flGreetId !== undefined && other.id === flGreetId) ||
        (deerOwnerId !== undefined && other.id === deerOwnerId);
      if (isBonded && dist < 4.2) {
        nearBondedColonist = true;
      }
      if (dist < 3.4) {
        nearFriendlyColonist = true;
      }
    }
  }

  const excited = nearBondedColonist || rexHasWrench;
  const tailWagSpeed = excited ? 21 : nearFriendlyColonist ? 16 : 12;
  const tailWagAmp = excited ? 4.8 : nearFriendlyColonist ? 3.8 : 2.8;
  const tailWagOffset = reducedMotion ? 0 : Math.sin(safeTime * tailWagSpeed) * tailWagAmp;
  const earPerkLift = excited ? 2.1 : nearFriendlyColonist ? 1.1 : 0;
  const earTwitchOffset = reducedMotion ? 0 : Math.sin(safeTime * (excited ? 6.4 : 4.8)) * (excited ? 1.05 : 0.75);
  const bounceOffset =
    !reducedMotion && excited
      ? -Math.abs(Math.sin(safeTime * (rexHasWrench ? 8.2 : 6.8))) * 2.6
      : 0;

  return {
    nearBondedColonist,
    nearFriendlyColonist,
    tailWagSpeed,
    tailWagOffset,
    earPerkLift,
    earTwitchOffset,
    bounceOffset,
    happyExpression: nearBondedColonist && !pet.downed && !pet.dead,
  };
}

// ============================================================================
// RF-309: Observable On-Map Relationship Cues (Tight Cap + Anti-Overlap)
// ============================================================================

export const MAX_ON_MAP_RELATIONSHIP_CUES = 3;
export const MIN_RELATIONSHIP_CUE_SPACING_TILES = 3.2;

export type OnMapRelationshipCueKind =
  | 'bedside_vigil'
  | 'rival_spark'
  | 'shared_hearth'
  | 'warm_chat';

export interface OnMapRelationshipCue {
  id: string;
  kind: OnMapRelationshipCueKind;
  actorId: string;
  targetId: string;
  x: number;
  y: number;
  priority: number;
  label: string;
}

function getMutualRelationSummary(state: GameState, aId: string, bId: string) {
  const ab = state.relationships?.[aId]?.[bId];
  const ba = state.relationships?.[bId]?.[aId];
  const opinions: number[] = [];
  if (ab && Number.isFinite(ab.opinion)) opinions.push(ab.opinion);
  if (ba && Number.isFinite(ba.opinion)) opinions.push(ba.opinion);
  const minOpinion = opinions.length > 0 ? Math.min(...opinions) : 0;
  const maxOpinion = opinions.length > 0 ? Math.max(...opinions) : 0;
  const statuses = [ab?.status, ba?.status];
  const isRival = statuses.includes('rival') || statuses.includes('ex') || minOpinion <= -20;
  const isWarm =
    statuses.includes('friend') ||
    statuses.includes('lover') ||
    statuses.includes('spouse') ||
    maxOpinion >= 20;
  return { minOpinion, maxOpinion, isRival, isWarm };
}

/**
 * Builds subtle, non-overlapping on-map relationship cues (RF-309):
 * bedside vigil cross, rival spark, shared meal/hearth warmth, warm chat dots.
 * Strictly capped (`<= 3` simultaneous cues) and spaced for clean mobile readability.
 */
export function buildOnMapRelationshipCues(
  s: GameState,
  maxCues: number = MAX_ON_MAP_RELATIONSHIP_CUES
): OnMapRelationshipCue[] {
  const cap = Math.max(
    0,
    Math.min(
      MAX_ON_MAP_RELATIONSHIP_CUES,
      Number.isFinite(maxCues) ? Math.floor(maxCues) : MAX_ON_MAP_RELATIONSHIP_CUES
    )
  );
  if (cap === 0 || !Array.isArray(s.pawns) || s.pawns.length < 2) return [];

  const colonists = s.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      isAtCamp(p) &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y)
  );
  if (colonists.length < 2) return [];

  const idx = getColonyIndex(s);
  const hearthAnchors: Array<{ x: number; y: number }> = [];
  for (const st of ['campfire', 'stove', 'table'] as const) {
    const list = idx.structureTiles[st];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      hearthAnchors.push({ x: list[i].x + 0.5, y: list[i].y + 0.5 });
    }
  }

  const nearHearth = (mx: number, my: number): boolean => {
    for (let i = 0; i < hearthAnchors.length; i++) {
      if (Math.hypot(hearthAnchors[i].x - mx, hearthAnchors[i].y - my) <= 3.8) return true;
    }
    return false;
  };

  const isPatient = (p: Pawn): boolean => {
    const maxHp = Number.isFinite(p.maxHp) && p.maxHp > 0 ? p.maxHp : 100;
    return (
      Boolean(p.downed) ||
      (p.bleeding ?? 0) > 0 ||
      p.hp < maxHp * 0.78 ||
      Boolean(p.illness && p.illness.severity > 0.2)
    );
  };

  const candidates: OnMapRelationshipCue[] = [];

  for (let i = 0; i < colonists.length; i++) {
    const a = colonists[i];
    const aSleeping = isResting(a);
    const aPatient = isPatient(a);
    for (let j = i + 1; j < colonists.length; j++) {
      const b = colonists[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (!Number.isFinite(dist) || dist > 4.5) continue;

      const bSleeping = isResting(b);
      const bPatient = isPatient(b);
      const isKin = Boolean(a.familyIds?.includes(b.id) || b.familyIds?.includes(a.id));
      const isRescuer = a.owedLifeTo === b.id || b.owedLifeTo === a.id;
      const rel = getMutualRelationSummary(s, a.id, b.id);
      const bonded = isKin || isRescuer || rel.isWarm;

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;

      // 1. Bedside Vigil Cross (tending/rescuing or bonded colonist keeping watch by an injured/sick friend/kin)
      const aTendingB =
        !a.downed &&
        !aSleeping &&
        (a.job.type === 'tend' || a.job.type === 'rescue') &&
        (a.job.targetId === b.id || (bPatient && dist <= 2.6));
      const bTendingA =
        !b.downed &&
        !bSleeping &&
        (b.job.type === 'tend' || b.job.type === 'rescue') &&
        (b.job.targetId === a.id || (aPatient && dist <= 2.6));
      const aVigilB = !a.downed && !aSleeping && bPatient && bonded && dist <= 3.2;
      const bVigilA = !b.downed && !bSleeping && aPatient && bonded && dist <= 3.2;

      if (aTendingB || bTendingA || aVigilB || bVigilA) {
        const actor = aTendingB || aVigilB ? a : b;
        const target = actor === a ? b : a;
        candidates.push({
          id: `${actor.id}:${target.id}:bedside_vigil`,
          kind: 'bedside_vigil',
          actorId: actor.id,
          targetId: target.id,
          x: (actor.x + target.x * 2) / 3,
          y: (actor.y + target.y * 2) / 3,
          priority: 400 + (aTendingB || bTendingA ? 30 : 0) + (isKin || isRescuer ? 15 : 0) - dist,
          label: 'Bedside vigil',
        });
        continue;
      }

      // Skip remaining cues if either colonist is downed or asleep
      if (a.downed || b.downed || aSleeping || bSleeping) continue;

      // 2. Rival Spark (rivals or social fight in close quarters)
      const fighting = a.job.type === 'social_fight' || b.job.type === 'social_fight';
      if ((rel.isRival || fighting) && dist <= 4.2) {
        candidates.push({
          id: `${a.id}:${b.id}:rival_spark`,
          kind: 'rival_spark',
          actorId: a.id,
          targetId: b.id,
          x: mx,
          y: my,
          priority: 300 + (fighting ? 40 : 0) + Math.min(30, Math.abs(rel.minOpinion) * 0.4) - dist,
          label: 'Rival tension',
        });
        continue;
      }

      // 3. Shared Meal / Hearth Warmth
      const diningOrWarming =
        a.job.type === 'hearth' ||
        b.job.type === 'hearth' ||
        a.job.type === 'eat' ||
        b.job.type === 'eat';
      if (dist <= 3.8 && !rel.isRival && (nearHearth(mx, my) || diningOrWarming)) {
        candidates.push({
          id: `${a.id}:${b.id}:shared_hearth`,
          kind: 'shared_hearth',
          actorId: a.id,
          targetId: b.id,
          x: mx,
          y: my,
          priority:
            200 +
            (diningOrWarming ? 25 : 0) +
            (bonded ? 18 : 0) +
            Math.max(0, rel.maxOpinion) * 0.2 -
            dist,
          label: 'Shared hearth',
        });
        continue;
      }

      // 4. Warm Chat Dots (friends, kin, rescuers, or actively socializing nearby)
      const socializing = a.job.type === 'socialize' || b.job.type === 'socialize';
      if (dist <= 3.6 && (bonded || socializing)) {
        candidates.push({
          id: `${a.id}:${b.id}:warm_chat`,
          kind: 'warm_chat',
          actorId: a.id,
          targetId: b.id,
          x: mx,
          y: my,
          priority:
            100 +
            (socializing ? 24 : 0) +
            (isKin || isRescuer ? 16 : 0) +
            Math.max(0, rel.maxOpinion) * 0.25 -
            dist,
          label: 'Warm chat',
        });
      }
    }
  }

  candidates.sort((c1, c2) => {
    if (c2.priority !== c1.priority) return c2.priority - c1.priority;
    return c1.id.localeCompare(c2.id);
  });

  const selected: OnMapRelationshipCue[] = [];
  const usedPawns = new Set<string>();

  for (let i = 0; i < candidates.length && selected.length < cap; i++) {
    const cand = candidates[i];
    if (usedPawns.has(cand.actorId) || usedPawns.has(cand.targetId)) continue;
    let overlaps = false;
    for (let k = 0; k < selected.length; k++) {
      if (Math.hypot(selected[k].x - cand.x, selected[k].y - cand.y) < MIN_RELATIONSHIP_CUE_SPACING_TILES) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    selected.push(cand);
    usedPawns.add(cand.actorId);
    usedPawns.add(cand.targetId);
  }

  return selected;
}

/**
 * Draws subtle, crisp RF-309 on-map relationship micro-icons in screen space
 * with strict viewport & spacing guards so 320–390px screens stay uncluttered.
 */
function drawOnMapRelationshipCues(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean,
  shakeX: number,
  shakeY: number
) {
  if (lowPerf || camera.zoom < 0.72) return;
  const cues = buildOnMapRelationshipCues(state, MAX_ON_MAP_RELATIONSHIP_CUES);
  if (cues.length === 0) return;

  const placedScreen: Array<{ x: number; y: number }> = [];
  const minScreenSpacing = 48;

  ctx.save();
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const floatY = reducedMotion ? 0 : Math.sin(animTime * 2.8 + i * 1.9) * 1.8;
    const sx = (cue.x * TILE_SIZE - camera.x) * camera.zoom + width / 2 + shakeX;
    const sy =
      (cue.y * TILE_SIZE - camera.y) * camera.zoom +
      height / 2 +
      shakeY -
      22 * Math.min(1.15, camera.zoom) +
      floatY;

    if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
    if (sx < 22 || sx > width - 22 || sy < 24 || sy > height - 24) continue;

    let tooClose = false;
    for (let j = 0; j < placedScreen.length; j++) {
      if (Math.hypot(placedScreen[j].x - sx, placedScreen[j].y - sy) < minScreenSpacing) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    placedScreen.push({ x: sx, y: sy });

    if (cue.kind === 'bedside_vigil') {
      // Crisp teal/ivory bedside vigil cross badge
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(sx - 4.2, sy - 1.3, 8.4, 2.6);
      ctx.fillRect(sx - 1.3, sy - 4.2, 2.6, 8.4);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(sx - 0.9, sy - 0.9, 1.8, 1.8);
    } else if (cue.kind === 'shared_hearth') {
      // Warm amber shared hearth/meal glow pill
      ctx.fillStyle = 'rgba(41, 24, 10, 0.86)';
      ctx.strokeStyle = '#f5a642';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Miniature hearth flame + golden core
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(sx - 3.6, sy + 2.8);
      ctx.quadraticCurveTo(sx - 4, sy - 1.5, sx, sy - 4.6);
      ctx.quadraticCurveTo(sx + 4, sy - 1.5, sx + 3.6, sy + 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, sy + 0.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (cue.kind === 'rival_spark') {
      // Crisp crimson-amber rival spark bolt
      ctx.fillStyle = 'rgba(30, 14, 18, 0.88)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(sx + 1.4, sy - 4.6);
      ctx.lineTo(sx - 2.8, sy + 0.2);
      ctx.lineTo(sx + 0.2, sy + 0.2);
      ctx.lineTo(sx - 1.4, sy + 4.6);
      ctx.lineTo(sx + 2.8, sy - 0.3);
      ctx.lineTo(sx - 0.2, sy - 0.3);
      ctx.closePath();
      ctx.fill();
    } else {
      // Subtle warm parchment chat lozenge with 3 animated dots
      ctx.fillStyle = 'rgba(254, 243, 199, 0.92)';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(sx - 9, sy - 5.5, 18, 11, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b45309';
      for (let d = -1; d <= 1; d++) {
        const dotBounce = reducedMotion ? 0 : Math.sin(animTime * 4.5 + d * 1.1) * 0.9;
        ctx.beginPath();
        ctx.arc(sx + d * 3.8, sy + dotBounce, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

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
    if (app.hatStyle==='field') {
      ctx.beginPath();
      ctx.ellipse(0,-10+bob,12.2,2.6,0,0,Math.PI*2);
      ctx.fill();
      ctx.strokeStyle='#271f1b';
      ctx.stroke();
      ctx.fillStyle=app.trimColor;
      ctx.fillRect(-7.5,-13+bob,15,1.7);
    } else ctx.fillRect(-9.2, -10.5 + bob, 18.4, 2.4);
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

/**
 * Expressive Zoom-In Map Character Faces (zoom >= 0.85) with blinking,
 * mood/injury/fatigue/combat expressions, and accessory sync.
 */
function drawPawnFace(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  pawn: Pawn,
  app: CharacterAppearance,
  bob: number,
  isSleeping: boolean,
  animTime: number,
  zoom: number,
  reducedMotion: boolean
) {
  if (app.accessories.includes('visor') || pawn.trait === 'Mechanoid') {
    ctx.fillStyle = pawn.trait === 'Mechanoid' ? '#22d3ee' : '#ef4444';
    ctx.fillRect(-5.2, -8.8 + bob, 10.4, 2.5);
    return;
  }

  if (isSleeping) {
    // Peaceful curved sleeping eyelids
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(-2.7, -7.6 + bob, 1.6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(2.7, -7.6 + bob, 1.6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    if (zoom >= 0.85) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.beginPath();
      ctx.arc(0, -4.3 + bob, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Simplified crisp eye dots when zoomed out far
  if (zoom < 0.85) {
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
    return;
  }

  // Determine live expression state (zero allocations)
  const isInjured = pawn.bleeding > 0 || pawn.hp < pawn.maxHp * 0.65 || pawn.downed;
  const isGrieving = !isInjured && (pawn.mood < 28 || pawn.mentalBreakUntil > state.gameTime);
  const isFocusedCombat =
    !isInjured &&
    (pawn.drafted ||
      pawn.faction === 'raider' ||
      pawn.job.type === 'attack' ||
      pawn.job.type === 'hunt' ||
      pawn.job.type === 'social_fight');
  const isTired = !isInjured && !isFocusedCombat && pawn.rest < 25;
  const isHappy =
    !isInjured &&
    !isGrieving &&
    !isFocusedCombat &&
    !isTired &&
    (pawn.mood >= 68 ||
      pawn.job.type === 'socialize' ||
      pawn.job.type === 'hearth' ||
      pawn.job.type === 'play_pet' ||
      pawn.job.type === 'recreation');

  // Natural periodic blink (~every 4.2s per pawn, staggered by pawn id)
  const blinkPhase = reducedMotion ? 0 : (animTime + pawnIdHash(pawn.id) * 9.7) % 4.2;
  const isBlinking = !reducedMotion && !isInjured && blinkPhase > 4.05;

  // Soft warm rosy cheek blush when happy / socializing
  if (isHappy && pawn.faction !== 'raider') {
    ctx.fillStyle = 'rgba(244, 114, 130, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-4.6, -5.6 + bob, 1.6, 0.9, 0, 0, Math.PI * 2);
    ctx.ellipse(4.6, -5.6 + bob, 1.6, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes
  const eyeY = -7.2 + bob;
  if (isBlinking) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, eyeY);
    ctx.lineTo(-1.4, eyeY);
    ctx.moveTo(1.4, eyeY);
    ctx.lineTo(4, eyeY);
    ctx.stroke();
  } else if (isInjured) {
    // Wincing pained > < eyes
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-4, eyeY - 0.9);
    ctx.lineTo(-1.8, eyeY);
    ctx.lineTo(-4, eyeY + 0.9);
    ctx.moveTo(4, eyeY - 0.9);
    ctx.lineTo(1.8, eyeY);
    ctx.lineTo(4, eyeY + 0.9);
    ctx.stroke();
  } else {
    // Crisp sclera + iris/pupil + specular catchlight
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(-2.6, eyeY, 1.55, isTired ? 1.0 : 1.35, 0, 0, Math.PI * 2);
    ctx.ellipse(2.6, eyeY, 1.55, isTired ? 1.0 : 1.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Left pupil
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-2.5, eyeY + (isTired ? 0.25 : 0), 0.95, 0, Math.PI * 2);
    ctx.fill();
    // Right pupil (cyan bionic glow if bionic)
    ctx.fillStyle = app.hasBionicEye || pawn.hasBionic ? '#06b6d4' : '#0f172a';
    ctx.beginPath();
    ctx.arc(2.5, eyeY + (isTired ? 0.25 : 0), 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Specular eye catchlight dots
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-3.0, eyeY - 0.7, 0.7, 0.7);
    ctx.fillRect(2.0, eyeY - 0.7, 0.7, 0.7);

    // Heavy half-lids when tired (rest < 25)
    if (isTired) {
      ctx.fillStyle = app.skinShade;
      ctx.fillRect(-4.2, eyeY - 1.5, 3.2, 1.1);
      ctx.fillRect(1.0, eyeY - 1.5, 3.2, 1.1);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-4.1, eyeY - 0.4);
      ctx.lineTo(-1.1, eyeY - 0.4);
      ctx.moveTo(1.1, eyeY - 0.4);
      ctx.lineTo(4.1, eyeY - 0.4);
      ctx.stroke();
    }
  }

  // Expressive Brows
  ctx.strokeStyle = app.hairStyle === 'bald' ? '#334155' : app.hairColor;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  if (isFocusedCombat || isInjured) {
    // Focused furrowed brows angled inward
    ctx.moveTo(-4.4, eyeY - 2.3);
    ctx.lineTo(-1.2, eyeY - 1.4);
    ctx.moveTo(4.4, eyeY - 2.3);
    ctx.lineTo(1.2, eyeY - 1.4);
  } else if (isGrieving) {
    // Drooped sorrowful brows angled upward in center
    ctx.moveTo(-4.3, eyeY - 1.4);
    ctx.lineTo(-1.3, eyeY - 2.4);
    ctx.moveTo(4.3, eyeY - 1.4);
    ctx.lineTo(1.3, eyeY - 2.4);
  } else if (isHappy) {
    // Relaxed arched cheerful brows
    ctx.moveTo(-4.2, eyeY - 1.9);
    ctx.quadraticCurveTo(-2.6, eyeY - 2.9, -1.2, eyeY - 1.9);
    ctx.moveTo(1.2, eyeY - 1.9);
    ctx.quadraticCurveTo(2.6, eyeY - 2.9, 4.2, eyeY - 1.9);
  } else {
    // Calm straight/natural brows
    ctx.moveTo(-4.1, eyeY - 2.0);
    ctx.lineTo(-1.3, eyeY - 2.0);
    ctx.moveTo(1.3, eyeY - 2.0);
    ctx.lineTo(4.1, eyeY - 2.0);
  }
  ctx.stroke();

  // Glistening teardrop when grieving / very low mood
  if (isGrieving && pawn.mood < 25) {
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(-3.2, eyeY + 2.1, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny expressive mouth (skip if hidden by full beard)
  if (app.facialHair !== 'full_beard') {
    const mouthY = -4.2 + bob;
    ctx.strokeStyle = '#3b2114';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    if (isHappy) {
      ctx.arc(0, mouthY - 0.8, 2.0, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (isInjured || isGrieving) {
      ctx.arc(0, mouthY + 1.5, 1.8, 1.15 * Math.PI, 1.85 * Math.PI);
    } else if (isFocusedCombat) {
      ctx.moveTo(-1.7, mouthY);
      ctx.lineTo(1.7, mouthY);
    } else if (isTired) {
      ctx.arc(0, mouthY + 0.2, 0.9, 0, Math.PI * 2);
    } else {
      ctx.moveTo(-1.4, mouthY);
      ctx.quadraticCurveTo(0, mouthY + 0.7, 1.4, mouthY);
    }
    ctx.stroke();
  }

  // Goggles / Glasses accessory overlay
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

/**
 * Renders detailed carried resource bundle gripped in front of colonist's chest.
 */
function drawCarriedBundle(
  ctx: CanvasRenderingContext2D,
  type: ResourceType,
  skinHex: string,
  bob: number
) {
  const bx = 0;
  const by = 4.5 + bob;

  if (type === 'wood') {
    // Tied bundle of 3 miniature timber logs with bright cut ends
    ctx.fillStyle = '#7c451d';
    ctx.strokeStyle = '#271408';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx - 7.5, by + 1, 15, 4, 2);
    ctx.roundRect(bx - 7.5, by - 2.6, 15, 4, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab676';
    ctx.beginPath();
    ctx.arc(bx + 6.5, by + 3, 1.6, 0, Math.PI * 2);
    ctx.arc(bx + 6.5, by - 0.6, 1.6, 0, Math.PI * 2);
    ctx.fill();
    // Twine binding strap
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(bx - 1, by - 2.8, 2, 8);
  } else if (type === 'steel') {
    // Stacked gleaming metallic steel ingots
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx - 7, by + 0.5, 14, 4.5, 1.2);
    ctx.roundRect(bx - 5.5, by - 3.2, 11, 4.2, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(bx - 4, by - 2.4, 8, 1.3);
    ctx.fillRect(bx - 5.5, by + 1.4, 11, 1.2);
  } else if (type === 'stone') {
    // Dressed granite masonry block
    ctx.fillStyle = '#78716c';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx - 6.5, by - 2.5, 13, 8, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(bx - 5, by - 1.5, 10, 2);
  } else if (type === 'medicine') {
    // Crisp white first-aid case with bold red cross
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx - 6.5, by - 2.5, 13, 8, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(bx - 3, by + 0.6, 6, 1.8);
    ctx.fillRect(bx - 0.9, by - 1.5, 1.8, 6);
  } else if (type === 'meal') {
    // Warm wooden frontier meal box/tray
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx - 6.5, by - 2, 13, 7.5, 2.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(bx, by + 1.5, 4.2, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'silver') {
    // Banded gleaming coin strongbox
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx - 6, by - 2, 12, 7.5, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx - 1.4, by + 0.5, 2.8, 2.8);
  } else {
    // Woven raw food harvest basket brimming with greens/berries
    ctx.fillStyle = '#a16207';
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx - 6.5, by - 1, 13, 6.5, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(bx - 2.2, by - 1.2, 2.6, 0, Math.PI * 2);
    ctx.arc(bx + 2.2, by - 1.2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bx, by - 2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two tiny gripping hands clasping the sides of the bundle
  ctx.fillStyle = skinHex;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(bx - 6.8, by + 1.5, 2.1, 0, Math.PI * 2);
  ctx.arc(bx + 6.8, by + 1.5, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/**
 * Renders job-specific animated frontier tools + crisp micro-VFX flecks during active work!
 */
function drawWorkToolAndVfx(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  bob: number,
  workSwing: number,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean
) {
  const jt = pawn.job.type;
  const strikePhase = reducedMotion ? 0 : (animTime * 3.5 + pawn.x * 1.7) % 1;

  if (jt === 'chop') {
    // Swinging Frontier Woodcutter's Axe + Flying Woodchip Flecks
    ctx.save();
    ctx.translate(6.5, 1.5 + bob);
    ctx.rotate(-0.55 + workSwing * 0.95);
    ctx.fillStyle = '#854d1e';
    ctx.fillRect(-1.1, -9, 2.2, 12);
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0.8, -9.5);
    ctx.quadraticCurveTo(6.8, -8, 6.2, -3.5);
    ctx.lineTo(0.8, -5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (!lowPerf && !reducedMotion && strikePhase < 0.55) {
      const p = strikePhase / 0.55;
      ctx.fillStyle = `rgba(217, 155, 86, ${(1 - p).toFixed(2)})`;
      ctx.fillRect(10 + p * 7, -2 - p * 6 + p * p * 8, 2.2, 1.6);
      ctx.fillRect(12 + p * 5, 1 - p * 4 + p * p * 7, 1.8, 1.5);
      ctx.fillStyle = `rgba(146, 82, 34, ${(1 - p).toFixed(2)})`;
      ctx.fillRect(9 + p * 9, 2 - p * 3 + p * p * 6, 2, 1.4);
    }
  } else if (jt === 'mine') {
    // Swinging Miner's Pickaxe + Warm Stone/Metal Spark Flecks
    ctx.save();
    ctx.translate(6.5, 1.5 + bob);
    ctx.rotate(-0.55 + workSwing * 0.95);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-1.1, -9, 2.2, 12);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.7;
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(-5.8, -6.8);
    ctx.quadraticCurveTo(0, -10.8, 6.4, -6.5);
    ctx.lineTo(5.6, -5.2);
    ctx.quadraticCurveTo(0, -8.4, -5.2, -5.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (!lowPerf && !reducedMotion && strikePhase < 0.45) {
      const p = strikePhase / 0.45;
      ctx.fillStyle = `rgba(253, 224, 71, ${(1 - p).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(11 + p * 8, -2 - p * 5, 1.4, 0, Math.PI * 2);
      ctx.arc(12 + p * 6, 2 + p * 4, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(251, 146, 60, ${(1 - p).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(10 + p * 9, 0 - p * 2, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (jt === 'build' || jt === 'repair' || jt === 'deconstruct' || jt === 'craft_weapon') {
    // Swinging Carpenter's Hammer + Timber Dust Puffs
    ctx.save();
    ctx.translate(6.5, 1.5 + bob);
    ctx.rotate(-0.4 + workSwing * 0.85);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-1, -7.5, 2, 10.5);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(-3.8, -9.8, 7.6, 3.6, 1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (!lowPerf && !reducedMotion && strikePhase < 0.5) {
      const p = strikePhase / 0.5;
      ctx.fillStyle = `rgba(226, 212, 186, ${((1 - p) * 0.65).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(10 + p * 4, 2 - p * 3, 2 + p * 2.5, 0, Math.PI * 2);
      ctx.arc(12 + p * 3, 5 - p * 2, 1.6 + p * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (jt === 'sow' || jt === 'harvest') {
    // Kneeling/Bobbing Garden Trowel (sow) or Curved Frontier Sickle (harvest)
    ctx.save();
    ctx.translate(6, 4 + bob);
    ctx.rotate(0.2 + workSwing * 0.55);
    ctx.fillStyle = '#854d1e';
    ctx.fillRect(-1, -3, 2, 6);
    if (jt === 'harvest') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(2.5, -5, 4.2, Math.PI * 0.75, Math.PI * 1.95);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(2.4, -3);
      ctx.lineTo(-2.4, -3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (!lowPerf && !reducedMotion && strikePhase < 0.55) {
      const p = strikePhase / 0.55;
      ctx.fillStyle = jt === 'harvest'
        ? `rgba(74, 222, 128, ${(1 - p).toFixed(2)})`
        : `rgba(250, 204, 21, ${(1 - p).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(8 + p * 5, 3 - p * 4, 1.4, 0, Math.PI * 2);
      ctx.arc(11 + p * 3, 5 - p * 3, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (jt === 'cook') {
    // Stirring Spatula/Skillet over Warm Hearth Glow + Rising Steam Curl
    const stir = reducedMotion ? 0 : Math.sin(animTime * 9 + pawn.x) * 2.2;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.beginPath();
    ctx.arc(8, 3 + bob, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(4, 3 + bob);
    ctx.lineTo(10 + stir * 0.4, 1 + bob + stir * 0.35);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(10.5 + stir * 0.4, 1 + bob + stir * 0.35, 2.2, 0, Math.PI * 2);
    ctx.fill();

    if (!lowPerf && !reducedMotion) {
      const sp = (animTime * 0.9 + pawn.x) % 1;
      ctx.fillStyle = `rgba(241, 245, 249, ${(Math.sin(sp * Math.PI) * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(10 + Math.sin(sp * 5) * 1.5, -2 - sp * 9 + bob, 1.8 + sp * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (jt === 'tend' || jt === 'rescue') {
    // Kneeling Medic Bandage Kit + Gentle Pulsing Crimson/Teal Medical Cross
    const pulse = reducedMotion ? 0.9 : 0.65 + Math.sin(animTime * 7) * 0.35;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(4, 1 + bob, 8, 6.5, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(2)})`;
    ctx.fillRect(5.8, 3.5 + bob, 4.4, 1.5);
    ctx.fillRect(7.25, 2.05 + bob, 1.5, 4.4);
    if (!lowPerf) {
      ctx.strokeStyle = `rgba(45, 212, 191, ${(pulse * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(8, 4.2 + bob, 5.5 + pulse * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (jt === 'research') {
    // Leaning over Glowing Blueprint Slate & Quill Writing Motion
    const write = reducedMotion ? 0 : Math.sin(animTime * 10 + pawn.x) * 1.6;
    ctx.fillStyle = 'rgba(125, 211, 252, 0.24)';
    ctx.beginPath();
    ctx.arc(7, 2 + bob, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e3a5f';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(3, -1 + bob, 8.5, 7, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6 + write * 0.5, 3 + bob);
    ctx.lineTo(10.5 + write * 0.5, -1.5 + bob);
    ctx.stroke();
  } else if (jt === 'clean') {
    // Sweeping Frontier Broom
    ctx.save();
    ctx.translate(6, 2 + bob);
    ctx.rotate(-0.2 + workSwing * 0.55);
    ctx.fillStyle = '#854d1e';
    ctx.fillRect(-0.9, -7, 1.8, 12);
    ctx.fillStyle = '#d4a353';
    ctx.beginPath();
    ctx.moveTo(-3.2, 4.5);
    ctx.lineTo(3.2, 4.5);
    ctx.lineTo(4.2, 8);
    ctx.lineTo(-4.2, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (jt === 'firefight') {
    // Water splash spray arc
    if (!lowPerf && !reducedMotion) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(6, 2 + bob);
      ctx.quadraticCurveTo(12, -2 + bob + workSwing * 3, 17, 4 + bob);
      ctx.stroke();
    }
  } else if (jt === 'tailor') {
    // Rhythmic frontier cloth stitching & needle shimmer
    ctx.fillStyle = '#5fb4b8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(4, 1 + bob, 7.5, 5.5, 1.4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(6.5, 3 + bob);
    ctx.lineTo(10.5 + workSwing * 2.2, 0.5 + bob - Math.abs(workSwing) * 2);
    ctx.stroke();
  } else {
    // Default tool (bury shovel etc.)
    ctx.save();
    ctx.translate(6, 2 + bob);
    ctx.rotate(-0.4 + workSwing * 0.7);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-1, -7, 2.2, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-3.5, -9, 7, 3.2);
    ctx.restore();
  }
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
  reducedMotion: boolean,
  zoom: number,
  lowPerf: boolean,
  ambientTemp = 18,
  electedLeaderId: string | null = null,
  darkness = 0,
  raiderCommanderId: string | null = null,
  colonyIdx?: ColonyIndex
) {
  const anchor = pawnAnchor(state, pawn);
  const px = anchor.x * TILE_SIZE;
  const py = anchor.y * TILE_SIZE;
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;

  const visual = computeColonistVisualProfile(pawn, ambientTemp, animTime, reducedMotion);
  const isSleeping = visual.isSleeping;
  const isWorking = visual.isWorking;
  const isKneelingJob =
    isWorking &&
    (pawn.job.type === 'sow' ||
      pawn.job.type === 'harvest' ||
      pawn.job.type === 'tend' ||
      pawn.job.type === 'rescue');

  const fl = state.firstLight?.enabled ? state.firstLight : null;
  const rexHasWrench = Boolean(
    fl && pawn.faction === 'pet' && fl.rexHasWrench && !pawn.downed && !pawn.dead
  );

  // Expressive pet visual profile (bonded colonist proximity, tail wag, ear perk, bounce)
  const petProfile =
    pawn.faction === 'pet' ? computePetVisualProfile(state, pawn, animTime, reducedMotion) : null;
  const petNearOwner = Boolean(petProfile?.nearBondedColonist);
  let petNearGreeter = false;
  if (pawn.faction === 'pet' && !pawn.downed && !pawn.dead && fl?.rexGreetedById) {
    for (let i = 0; i < state.pawns.length; i++) {
      const other = state.pawns[i];
      if (other.id === fl.rexGreetedById && !other.dead && isAtCamp(other)) {
        if (Math.hypot(other.x - pawn.x, other.y - pawn.y) < 4.0) {
          petNearGreeter = true;
        }
        break;
      }
    }
  }

  // Wave 19: Subtle deterministic breathing & living posture/working sway on active colonists
  const livingMotion =
    pawn.faction !== 'pet' && pawn.faction !== 'animal' && pawn.faction !== 'wildlife'
      ? computeLivingPawnMotion(pawn, isWorking, isSleeping, animTime, reducedMotion)
      : { breathOffsetY: 0, swayRad: 0 };

  const idleBreath = visual.idleBreath;
  const walkBob =
    !reducedMotion && pawn.path.length > 0 && !pawn.downed && !pawn.dead
      ? Math.sin(pawn.bobPhase) * 2.2
      : 0;
  const petBounce = petProfile ? petProfile.bounceOffset : 0;
  const workSwing = visual.workSwing;
  const kneelOffset = isKneelingJob ? 2.2 + Math.abs(workSwing) * 1.1 : 0;
  const bob =
    walkBob +
    idleBreath +
    livingMotion.breathOffsetY +
    petBounce +
    kneelOffset +
    (isWorking && !isKneelingJob ? Math.abs(workSwing) * -1.4 : 0);

  // Check if sleeping inside an actual bed for tucked-in cozy blanket drape
  const tx = Math.floor(pawn.x);
  const ty = Math.floor(pawn.y);
  const underTile =
    ty >= 0 && ty < state.height && tx >= 0 && tx < state.width ? state.tiles[ty][tx] : null;
  const sleepingBedType =
    isSleeping &&
    pawn.job.targetX !== undefined &&
    underTile?.structure &&
    (underTile.structure.type === 'bed' ||
      underTile.structure.type === 'med_bed' ||
      underTile.structure.type === 'prison_bed')
      ? underTile.structure.type
      : null;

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

  // Ground shadow (widened when lying down, softened when tucked in bed)
  if (!sleepingBedType) {
    ctx.fillStyle = 'rgba(11, 17, 20, 0.32)';
    ctx.beginPath();
    if (isSleeping || pawn.downed || pawn.dead) {
      ctx.ellipse(0, 5, 14, 5.5, 0, 0, Math.PI * 2);
    } else {
      ctx.ellipse(0, 11, 10, 5, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Subtle horizontal cold shiver applied after anchor translate so base pawn coordinates stay exact
  if (pawn.faction !== 'pet' && visual.shiverOffsetX !== 0) {
    ctx.translate(visual.shiverOffsetX, 0);
  }

  if (pawn.downed || pawn.dead) {
    ctx.rotate(Math.PI / 2);
  } else if (isSleeping) {
    // Horizontal cozy sleeping posture with gentle breathing
    const breath = reducedMotion ? 1 : 1 + Math.sin(animTime * 2.2 + px) * 0.032;
    ctx.translate(0, sleepingBedType ? -1 : 2);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(breath, 1);
  } else if (isWorking && !reducedMotion) {
    ctx.rotate(visual.workLeanRad + livingMotion.swayRad);
  } else if (!reducedMotion && livingMotion.swayRad !== 0) {
    ctx.rotate(livingMotion.swayRad);
  }

  if (pawn.faction === 'pet') {
    // Expressive Frontier Hound (Rex): perked ears, wagging tail, animated paws & happy expression near bonded colonists
    const wag = petProfile ? petProfile.tailWagOffset : 0;
    const earPerk = petProfile ? petProfile.earPerkLift : 0;
    const earTwitch = petProfile ? petProfile.earTwitchOffset : 0;
    const trot =
      !reducedMotion && (pawn.path.length > 0 || rexHasWrench)
        ? Math.sin(pawn.path.length > 0 ? pawn.bobPhase * 1.4 : animTime * 8.2) * 2.2
        : 0;

    // Wagging feathered tail
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7.5, 0.5 + bob);
    ctx.quadraticCurveTo(-11.5, -2.5 + bob, -13.8, -5.8 - earPerk * 0.4 + wag + bob);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Animated little paws
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(-4.5 + trot, 6.2 + bob, 2.3, 1.8, 0, 0, Math.PI * 2);
    ctx.ellipse(4.5 - trot, 6.2 + bob, 2.3, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hound torso with lighter cream chest/belly
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#1e1208';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(0, 1 + bob, 9.5, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(2.5, 3.2 + bob, 5.5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Red frontier bandana collar + gleaming brass tag
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(4.2, -4.4 + bob);
    ctx.lineTo(4.2, 4.4 + bob);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(5.4, 3.4 + bob, 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Perked triangular ears (visibly lift higher near bonded colonists!)
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#1e1208';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5.2, -5.2 + bob);
    ctx.lineTo(3.5 + earTwitch, -10.5 - earPerk + bob);
    ctx.lineTo(7.4, -6.4 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8.2, -5.5 + bob);
    ctx.lineTo(9.4 - earTwitch * 0.7, -10.2 - earPerk + bob);
    ctx.lineTo(10.6, -5.2 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Expressive hound head + cream muzzle + dark nose + bright or happy curved eye
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1e1208';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(7.5, -2.2 + bob, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(10.8, -1.2 + bob, 2.5, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(12.2, -1.8 + bob, 1.35, 0, Math.PI * 2);
    ctx.fill();

    if (petProfile?.happyExpression && zoom >= 0.85 && !rexHasWrench) {
      // Happy squinting hound eye & tiny playful rosy tongue tip
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(8.6, -2.9 + bob, 1.25, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(11.4, 0.7 + bob, 1.1, 1.4, 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Bright hound eye with tiny catchlight
      ctx.beginPath();
      ctx.arc(8.6, -3.2 + bob, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8.1, -3.7 + bob, 0.55, 0.55);
    }

    // First Light Beat 1: Gleaming silver crescent wrench gripped proudly across Rex's muzzle
    if (rexHasWrench) {
      const wrenchTilt = -0.32 + (reducedMotion ? 0 : Math.sin(animTime * 8.2) * 0.1);
      ctx.save();
      ctx.translate(11.1, 0.2 + bob);
      ctx.rotate(wrenchTilt);

      // Subtle jaw-grip dark shadow under wrench bar
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.fillRect(-5.6, -0.4, 11.4, 2.4);

      // Brushed silver wrench shaft
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.roundRect(-6.2, -1.2, 12.2, 2.4, 1);
      ctx.fill();
      ctx.stroke();

      // Open crescent C-jaw on the right tip
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.arc(6.6, 0, 2.9, 0.45, Math.PI * 2 - 0.45);
      ctx.lineTo(5.6, -1.0);
      ctx.lineTo(5.6, 1.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Box-end ring jaw on the left tip
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(-6.4, 0, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(-6.4, 0, 0.85, 0, Math.PI * 2);
      ctx.fill();

      // Specular metallic highlight streak along shaft
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-4.2, -0.75, 8.2, 0.85);

      // Tiny crisp 4-point silver sparkle glint at the crescent head
      const glintScale = reducedMotion
        ? 0.85
        : 0.45 + Math.pow(Math.sin(animTime * 5.4) * 0.5 + 0.5, 2) * 0.85;
      if (!lowPerf || reducedMotion) {
        const gx = 7.4;
        const gy = -3.1;
        const gr = 3.2 * glintScale;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(gx, gy - gr);
        ctx.lineTo(gx + gr * 0.28, gy - gr * 0.28);
        ctx.lineTo(gx + gr, gy);
        ctx.lineTo(gx + gr * 0.28, gy + gr * 0.28);
        ctx.lineTo(gx, gy + gr);
        ctx.lineTo(gx - gr * 0.28, gy + gr * 0.28);
        ctx.lineTo(gx - gr, gy);
        ctx.lineTo(gx - gr * 0.28, gy - gr * 0.28);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (pawn.faction === 'animal' || pawn.faction === 'wildlife') {
    drawWildlife(ctx, pawn, animTime, reducedMotion || lowPerf);
  } else {
    // 2.5D Stylized Frontier Pawn synced with resolveAppearance(pawn) + equipped apparel layers
    const app = getPawnAppearance(pawn);
    const visualLifeStage =
      pawn.faction === 'colony' ? resolvePawnVisualLifeStage(pawn) : 'adult';
    const lifeScale = getLifeStageBodyScale(visualLifeStage);
    if (lifeScale !== 1) {
      ctx.save();
      ctx.translate(0, (1 - lifeScale) * 11);
      ctx.scale(lifeScale, lifeScale);
    }

    if (app.pants && !sleepingBedType) {
      ctx.fillStyle = app.pants;
      ctx.strokeStyle = '#1b1c23';
      ctx.lineWidth = 1;
      for (const x of [-6.7, 0.6]) {
        ctx.beginPath();
        ctx.roundRect(x, 7 + bob, 6.2, 7.3, 1.8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Torso silhouette widens subtly when wearing heavy winter parka/coat cold gear
    const torsoX = visual.apparelLayer === 'parka' ? -9.4 : visual.apparelLayer === 'coat' ? -9.0 : -8.5;
    const torsoW = visual.apparelLayer === 'parka' ? 18.8 : visual.apparelLayer === 'coat' ? 18.0 : 17;
    const torsoH = visual.apparelLayer === 'parka' ? 15.0 : visual.apparelLayer === 'coat' ? 14.5 : 14;
    const torsoY = visual.hasColdGear ? -2.8 + bob : -2.5 + bob;

    // Coat / Tunic body
    ctx.fillStyle = visual.coatTint ?? app.coatColor;
    ctx.beginPath();
    ctx.roundRect(torsoX, torsoY, torsoW, torsoH, 7);
    ctx.fill();

    // Outfit collar / lapel trim matching portrait appearance + cold-gear collar
    if (visual.hasParkaCollar) {
      // Plush winter parka fur collar ruff & insulated baffle quilting
      ctx.fillStyle = '#e2ece9';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.roundRect(-8.8, -3.4 + bob, 17.6, 4.4, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-7.8, 3.6 + bob);
      ctx.lineTo(7.8, 3.6 + bob);
      ctx.moveTo(-7.5, 7.6 + bob);
      ctx.lineTo(7.5, 7.6 + bob);
      ctx.stroke();
      ctx.fillStyle = '#d9ece9';
      ctx.fillRect(-7.5, 10.2 + bob, 15, 1.5);
    } else if (visual.apparelLayer === 'coat') {
      // Warm folded frontier winter coat collar & center placket buttons
      ctx.fillStyle = '#e7dec8';
      ctx.beginPath();
      ctx.moveTo(-7.8, -2.6 + bob);
      ctx.lineTo(-1.2, 1.6 + bob);
      ctx.lineTo(-7.4, 2.2 + bob);
      ctx.closePath();
      ctx.moveTo(7.8, -2.6 + bob);
      ctx.lineTo(1.2, 1.6 + bob);
      ctx.lineTo(7.4, 2.2 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-0.8, 2.4 + bob, 1.6, 1.6);
      ctx.fillRect(-0.8, 5.8 + bob, 1.6, 1.6);
      ctx.fillRect(-0.8, 9.0 + bob, 1.6, 1.6);
    } else if (app.accessories.includes('collar_fur')) {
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
    ctx.roundRect(torsoX + 1.7, torsoY + 1.5, 5.5, 10, 3.5);
    ctx.fill();

    // Crisp 1.8px ink outline
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(torsoX, torsoY, torsoW, torsoH, 7);
    ctx.stroke();

    if (app.patched) {
      ctx.fillStyle = app.trimColor;
      ctx.fillRect(-6, 1 + bob, 5, 5);
      ctx.strokeStyle = '#6b4734';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-6, 1 + bob, 5, 5);
      ctx.fillRect(2, 3 + bob, 4, 1.5);
      ctx.fillRect(2, 6 + bob, 4, 1.5);
    } else if (app.outfitStyle === 'work_apron') {
      ctx.fillStyle = app.trimColor;
      ctx.fillRect(-5, 1 + bob, 10, 8);
      ctx.fillStyle = app.coatColor;
      ctx.fillRect(-3, 5 + bob, 6, 3);
    } else if (app.outfitStyle === 'timber_vest') {
      ctx.fillStyle = 'rgba(34,22,12,.48)';
      ctx.fillRect(-7, 0.6 + bob, 4, 8);
      ctx.fillRect(3, 0.6 + bob, 4, 8);
    }
    if (app.accessories.includes('bandana')) {
      ctx.fillStyle = '#b84c36';
      ctx.beginPath();
      ctx.moveTo(-6, bob - 1);
      ctx.lineTo(6, bob - 1);
      ctx.lineTo(1, bob + 5);
      ctx.closePath();
      ctx.fill();
    }

    // Wave 15: Unmistakable 2.5D life-stage torso accents (child/youth warm neckerchief; elder vest trim)
    if (!sleepingBedType && !pawn.dead) {
      if (visualLifeStage === 'child' || visualLifeStage === 'youth') {
        // Warm frontier neckerchief tucked at the collar
        ctx.fillStyle = visualLifeStage === 'child' ? '#ea580c' : '#d97706';
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-6.4, -1.6 + bob);
        ctx.lineTo(6.4, -1.6 + bob);
        ctx.lineTo(0.8, 4.6 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Warm cream kerchief knot & stitch highlight
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(0.4, 0.4 + bob, 1.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (visualLifeStage === 'elder') {
        // Distinguished quilted slate-wool elder vest trim & brass buttons
        ctx.fillStyle = 'rgba(51, 65, 85, 0.78)';
        ctx.fillRect(-6.8, 0.4 + bob, 4.4, 9.6);
        ctx.fillRect(2.4, 0.4 + bob, 4.4, 9.6);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-2.4, 0.5 + bob);
        ctx.lineTo(-2.4, 10.0 + bob);
        ctx.moveTo(2.4, 0.5 + bob);
        ctx.lineTo(2.4, 10.0 + bob);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-0.7, 2.2 + bob, 1.4, 1.4);
        ctx.fillRect(-0.7, 5.4 + bob, 1.4, 1.4);
        ctx.fillRect(-0.7, 8.2 + bob, 1.4, 1.4);
      }
    }

    // Flak / Composite Vest Torso Plate overlay (shoulder straps, sternum plate & rivets)
    if (visual.hasArmorVest) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-6.4, -2.2 + bob, 2.4, 3.2);
      ctx.fillRect(4.0, -2.2 + bob, 2.4, 3.2);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-7.4, 0.1 + bob, 14.8, 9.8, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
      ctx.fillRect(-5.6, 1.2 + bob, 11.2, 2.3);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4.6, 4.2 + bob, 9.2, 4.2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(-7.4, 0.1 + bob, 14.8, 9.8, 3);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-6.0, 1.3 + bob, 1.2, 1.2);
      ctx.fillRect(4.8, 1.3 + bob, 1.2, 1.2);
    }

    if (pawn.worn?.pattern === 'wrap' || pawn.workGear?.kind === 'satchel') {
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = pawn.workGear?.kind === 'satchel' ? '#563820' : '#fff0cd';
      ctx.beginPath();
      ctx.moveTo(-7, bob);
      ctx.lineTo(6, 7 + bob);
      ctx.stroke();
    }

    // Wave 24: Allied Frontier Ranger crisp emerald-gold shoulder mantle & golden clasp
    if (
      isAlliedRangerPawn(pawn) &&
      !sleepingBedType &&
      !pawn.dead
    ) {
      drawAlliedRangerMantle(ctx, bob);
    } else if (
      // Wave 13: Distinct leather travel pack, brass hip pouch & lantern on Inn guests (visitor) and traders
      (pawn.faction === 'visitor' || pawn.faction === 'trader') &&
      !sleepingBedType &&
      !pawn.dead
    ) {
      const isTrader = pawn.faction === 'trader';
      // Back-slung warm leather travel pack
      ctx.fillStyle = isTrader ? '#8c3b2b' : '#9a5828';
      ctx.strokeStyle = '#261408';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-11.4, -1.6 + bob, 5.2, 10.6, 2.2);
      ctx.fill();
      ctx.stroke();

      // Strapped bedroll / trade goods roll atop pack
      ctx.fillStyle = isTrader ? '#d9a453' : '#e7d5b5';
      ctx.beginPath();
      ctx.roundRect(-11.8, -3.4 + bob, 6.0, 2.8, 1.3);
      ctx.fill();
      ctx.stroke();

      // Diagonal leather cross-chest satchel strap
      ctx.strokeStyle = isTrader ? '#5c2418' : '#693a17';
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      ctx.moveTo(-6.2, -0.8 + bob);
      ctx.lineTo(6.2, 6.4 + bob);
      ctx.stroke();

      // Warm brass-clasped hip pouch / merchant coin satchel
      ctx.fillStyle = isTrader ? '#a15a24' : '#b4692e';
      ctx.strokeStyle = '#261408';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.roundRect(4.2, 4.4 + bob, 5.6, 5.0, 1.6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isTrader ? '#fde047' : '#f59e0b';
      ctx.fillRect(6.2, 5.5 + bob, 1.8, 1.8);
      if (isTrader) {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-10.0, 2.4 + bob, 2.2, 1.4);
      }

      // Miniature hanging brass travel lantern when zoomed in
      if (zoom >= MIN_ZOOM_IN_LIFE_ZOOM && !pawn.downed) {
        const sway = reducedMotion
          ? 0
          : Math.sin(animTime * 3.4 + pawnIdHash(pawn.id) * 6.283) * 0.9;
        const lx = -10.8 + sway;
        const ly = 8.4 + bob;
        if (darkness > 0.12 && !lowPerf) {
          const halo = ctx.createRadialGradient(lx, ly, 0.8, lx, ly, 9.5);
          halo.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
          halo.addColorStop(1, 'rgba(245, 166, 66, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(lx, ly, 9.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#b45309';
        ctx.fillRect(lx - 1.6, ly - 2.6, 3.2, 1.2);
        ctx.fillStyle = darkness > 0.12 ? '#fef08a' : '#fde68a';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(lx - 1.5, ly - 1.4, 3.0, 3.2, 0.9);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Wave 19: Expressive warm handheld twilight lantern when colonists walk outdoors after dusk (hour >= 19 || hour < 6)
    if (!sleepingBedType && shouldCarryTwilightLantern(state, pawn, colonyIdx)) {
      drawColonistTwilightLantern(ctx, pawn, animTime, bob, lowPerf, reducedMotion);
    }

    // Work Gear overlays + readable work-gear badge
    if (pawn.workGear?.kind === 'belt') {
      ctx.fillStyle = '#5c3523';
      ctx.fillRect(-8, 5 + bob, 16, 3);
      ctx.fillStyle = '#edb764';
      ctx.fillRect(-2, 5 + bob, 4, 3);
      ctx.fillStyle = '#b16c36';
      ctx.fillRect(-9, 5 + bob, 5, 5);
      ctx.fillStyle = '#d8dfe2';
      ctx.fillRect(-8, 2 + bob, 2, 4);
      ctx.fillRect(-9, 2 + bob, 4, 1.5);
    } else if (pawn.workGear?.kind === 'satchel') {
      ctx.fillStyle = '#ab4337';
      ctx.fillRect(1, 4 + bob, 8, 6);
      ctx.fillStyle = '#fff2d8';
      ctx.fillRect(4, 5 + bob, 2, 4);
      ctx.fillRect(3, 6 + bob, 4, 2);
    } else if (pawn.workGear?.kind === 'cape') {
      ctx.fillStyle = '#ae4227';
      ctx.beginPath();
      ctx.moveTo(-8, bob);
      ctx.lineTo(8, bob);
      ctx.lineTo(11, bob + 9);
      ctx.lineTo(5, bob + 5);
      ctx.lineTo(-5, bob + 5);
      ctx.lineTo(-11, bob + 9);
      ctx.fill();
      ctx.fillStyle = '#fbc672';
      ctx.fillRect(-2, bob + 2, 4, 2);
    } else if (
      pawn.workGear?.kind === 'apron' ||
      pawn.workGear?.kind === 'vest' ||
      pawn.workGear?.kind === 'mining'
    ) {
      const apron = pawn.workGear.kind === 'apron';
      ctx.fillStyle = apron ? '#367365' : '#353e57';
      ctx.fillRect(-6, 1 + bob, 12, 10);
      ctx.fillStyle = apron ? '#98cead' : '#7989a0';
      if (apron) ctx.fillRect(-4, 6 + bob, 8, 3);
      else for (let y = 2; y <= 8; y += 3) ctx.fillRect(-5, bob + y, 10, 1);
      // Distinct amber miner chest badge for mining rig
      if (pawn.workGear.kind === 'mining') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(3.5, 3.2 + bob, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(3.5, 3.2 + bob, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pawn.workGear) {
      for (const sign of [-1, 1]) {
        ctx.fillStyle =
          pawn.workGear.kind === 'gloves'
            ? '#598640'
            : pawn.workGear.kind === 'cuffs'
              ? '#40779b'
              : '#c35038';
        ctx.strokeStyle = '#542f22';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(
          sign * 8 - 2.6,
          3 + bob,
          5.2,
          pawn.workGear.kind === 'cuffs' ? 3.5 : 6,
          2
        );
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f2c582';
        ctx.fillRect(sign * 8 - 2.6, 3 + bob, 5.2, 1.5);
      }
    }

    // Visible linen bandage wrap on torso when injured or bleeding
    if (visual.hasBandageAccent && !sleepingBedType) {
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-6.2, 1.2 + bob);
      ctx.lineTo(6.0, 7.6 + bob);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-6.2, 2.3 + bob);
      ctx.lineTo(6.0, 8.7 + bob);
      ctx.stroke();
      if (visual.isBleeding) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(0.4, 4.6 + bob, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle cold shiver frost sheen across shoulders when freezing
    if (visual.isColdShivering && !sleepingBedType) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.24)';
      ctx.beginPath();
      ctx.roundRect(torsoX + 0.5, torsoY, torsoW - 1, 5.2, 3);
      ctx.fill();
    }

    // Cozy tucked-in quilt blanket drape when sleeping in a bed!
    if (sleepingBedType) {
      const quiltColor =
        sleepingBedType === 'med_bed'
          ? '#f1f5f9'
          : sleepingBedType === 'prison_bed'
            ? '#d97706'
            : QUILT_PALETTE[Math.floor(tileHash(tx, ty) * QUILT_PALETTE.length)].base;
      const cuffColor =
        sleepingBedType === 'med_bed'
          ? '#2dd4bf'
          : sleepingBedType === 'prison_bed'
            ? '#fbbf24'
            : QUILT_PALETTE[Math.floor(tileHash(tx, ty) * QUILT_PALETTE.length)].cuff;
      ctx.fillStyle = quiltColor;
      ctx.beginPath();
      ctx.roundRect(-9.2, 0.2 + bob, 18.4, 12.2, 4);
      ctx.fill();
      ctx.fillStyle = cuffColor;
      ctx.fillRect(-9.0, 0.2 + bob, 18.0, 2.8);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-9.2, 0.2 + bob, 18.4, 12.2, 4);
      ctx.stroke();
    }

    // Bionic Arm highlight (gleaming steel + cyan energy vein on right arm)
    if (!sleepingBedType && (app.hasBionicArm || pawn.hasBionic)) {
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

    // Visible scar mark on cheek/brow for scarred veterans
    if (visual.hasScarMark && zoom >= 0.85) {
      ctx.strokeStyle = '#9f4a4a';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(2.4, -6.4 + bob);
      ctx.lineTo(5.0, -4.4 + bob);
      ctx.stroke();
    }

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

    // Wave 15: Life-stage head accents (elder silver-white hair crown; child/youth frontier cap)
    if (!pawn.dead) {
      if (visualLifeStage === 'elder') {
        // Distinguished silver-white crown & temple wisps
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(0, -10.8 + bob, 7.2, Math.PI * 1.06, Math.PI * 1.94);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.arc(0, -10.6 + bob, 6.2, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();
        // Silver side-temple accents
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-7.7, -10.5 + bob, 1.9, 3.6);
        ctx.fillRect(5.8, -10.5 + bob, 1.9, 3.6);
      } else if ((visualLifeStage === 'child' || visualLifeStage === 'youth') && !app.hatColor && !pawn.helmet) {
        // Warm frontier peaked cap accent
        ctx.fillStyle = visualLifeStage === 'child' ? '#d97706' : '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(0, -11.4 + bob, 7.4, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Visor brim
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.roundRect(-5.6, -12.2 + bob, 12.6, 2.3, 1.1);
        ctx.fill();
        // Warm cream cap crown button
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(0, -18.5 + bob, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Forehead bandage gauze strip for severely injured or bleeding colonists
    if (visual.hasBandageAccent && (visual.isBleeding || pawn.hp < pawn.maxHp * 0.6)) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-6.8, -11.4 + bob, 13.6, 2.3);
      if (visual.isBleeding) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(1.5, -11.1 + bob, 2.2, 1.7);
      }
    }

    // Miner's headlamp crest badge when wearing mining workGear
    if (visual.workGearKind === 'mining') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-3.2, -13.6 + bob, 6.4, 2.4);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -12.4 + bob, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive Face synced with mood, fatigue, injury, combat & blinking
    drawPawnFace(ctx, state, pawn, app, bob, isSleeping, animTime, zoom, reducedMotion);

    // Wave 23: Visible craftable colonist helmets (cloth_hood, steel_helmet, flak_helmet + masterwork glint)
    if (pawn.helmet && !pawn.dead) {
      drawColonistHelmet(ctx, pawn.helmet, bob, animTime, lowPerf, reducedMotion);
    }

    // Wave 31: Passive prosthetics & bionics visual accents (wooden peg leg, steel prosthetic, cyan bionic limb / neural halo)
    if (pawn.faction === 'colony' && !pawn.dead) {
      const colonistImplants = resolveColonistProstheticsOverlay(state, pawn);
      if (colonistImplants) {
        drawColonistProstheticsOverlay(ctx, colonistImplants, bob, animTime, lowPerf);
      }
    }

    // Wave 34: Passive Power Armor pauldrons/visors & glowing cyan Shield Belt dome (zero draw calls when unequipped)
    if (pawn.faction === 'colony' && !pawn.dead) {
      const powerArmorOverlay = resolveColonistPowerArmorOverlay(state, pawn);
      if (powerArmorOverlay) {
        drawColonistPowerArmorOverlay(
          ctx,
          powerArmorOverlay.tier,
          powerArmorOverlay.shieldPct,
          bob,
          animTime,
          lowPerf
        );
      }
    }

    // Subtle cold frost breath puff when shivering in freezing air
    if (visual.isColdShivering && !reducedMotion && !lowPerf && zoom >= 0.85) {
      const bp = (animTime * 0.75 + pawnIdHash(pawn.id) * 3) % 1;
      const ba = Math.sin(bp * Math.PI) * 0.42;
      if (ba > 0.05) {
        ctx.fillStyle = `rgba(224, 242, 254, ${ba.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(4.5 + bp * 5.5, -4.4 - bp * 2.5 + bob, 1.3 + bp * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Wave 22: Detailed carried resource bundle OR crafted parcel (clothes, weapons, medkits, books, tools) in hauler hands
    const carryVisual =
      !isSleeping && !pawn.downed && !pawn.dead ? resolveHaulerCarryVisual(state, pawn) : null;
    if (carryVisual) {
      drawHaulerCarryItem(ctx, carryVisual, app.skinHex, bob);
    }

    // Job-specific visible held tools & animated work VFX when working
    if (isWorking && !pawn.drafted && !carryVisual) {
      drawWorkToolAndVfx(ctx, pawn, bob, workSwing, animTime, reducedMotion, lowPerf);
    } else if (!isSleeping && !pawn.downed && !pawn.dead && !carryVisual && pawn.weapon !== 'fists') {
      // Visible held weapon matching portrait loadout (aimed in combat/draft, relaxed side-carry otherwise)
      const combatStance =
        pawn.drafted || pawn.faction === 'raider' || pawn.job.type === 'attack' || pawn.job.type === 'hunt';
      const weaponAngle = combatStance ? pawn.facing : 0.45;
      drawHeldWeapon(ctx, pawn, bob, weaponAngle);
    }

    // Wave 15: Subtle carved timber walking staff for elders when idle/walking
    if (
      visualLifeStage === 'elder' &&
      !sleepingBedType &&
      !pawn.downed &&
      !pawn.dead &&
      !isWorking &&
      !pawn.drafted &&
      !carryVisual
    ) {
      const staffSway = reducedMotion ? 0 : Math.sin(pawn.bobPhase) * 0.6;
      const sx = 9.4 + staffSway;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, -5.8 + bob);
      ctx.lineTo(sx - 0.6, 13.4 + bob);
      ctx.stroke();
      // Carved bone/brass crook handle
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(sx + 1.2, -5.8 + bob, 1.8, Math.PI, Math.PI * 1.95);
      ctx.stroke();
      // Subtle iron tip ferrule
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(sx - 1.4, 12.2 + bob, 1.7, 1.8);
    }

    // First Light Beat 1: Subtle pocket-pat motion arcs on the wrench owner searching pockets
    if (
      fl &&
      fl.stage === 'rex_wrench' &&
      fl.rexHasWrench &&
      fl.wrenchOwnerId === pawn.id &&
      !isSleeping &&
      !pawn.downed &&
      !pawn.dead &&
      zoom >= 0.85 &&
      !lowPerf
    ) {
      const patPhase = reducedMotion ? 0.5 : (animTime * 2.6) % 1;
      const patOffset = reducedMotion ? 0 : Math.sin(patPhase * Math.PI * 2) * 1.4;
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.78)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(8.5 + patOffset, 5.2 + bob, 3.2, -0.65, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(10.8 + patOffset, 5.2 + bob, 4.6, -0.5, 0.6);
      ctx.stroke();
    }

    if (lifeScale !== 1) {
      ctx.restore();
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

  // Drifting staggered sleeping Z motes
  if (isSleeping) {
    const seed = pawnIdHash(pawn.id);
    const count = lowPerf || reducedMotion ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const ph = reducedMotion ? 0.25 : (animTime * 0.55 + seed * 4 + i * 0.5) % 1;
      const alpha = Math.sin(ph * Math.PI) * 0.92;
      if (alpha <= 0.08) continue;
      ctx.fillStyle = `rgba(147, 197, 253, ${alpha.toFixed(2)})`;
      ctx.font = i === 0 ? 'bold 10px sans-serif' : 'bold 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        i === 0 ? 'Z' : 'z',
        px + 10 + Math.sin(ph * 4.2) * 2.5 + i * 3,
        py - 11 - ph * 12
      );
    }
  }

  // Warm social chat / heart / playful pet micro-indicators (when no full speech bubble is active)
  const hasSpeech = Boolean(pawn.speechBubble && pawn.speechBubble.until > state.gameTime);

  // Clean non-cluttered wounded bandage / cold frost micro-status cue on upper-left shoulder
  if (
    !hasSpeech &&
    !pawn.downed &&
    !isSleeping &&
    pawn.faction === 'colony' &&
    !lowPerf &&
    zoom >= 0.8
  ) {
    if (visual.microStatus === 'wounded') {
      const bx = px - 11;
      const by = py - 18;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx - 4.8, by - 3.2, 9.6, 6.4, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bx - 2.2, by - 0.7, 4.4, 1.4);
      ctx.fillRect(bx - 0.7, by - 2.2, 1.4, 4.4);
    } else if (visual.microStatus === 'cold') {
      const fx = px - 11;
      const fy = py - 18;
      ctx.fillStyle = 'rgba(14, 116, 144, 0.88)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(fx, fy - 2.7);
      ctx.lineTo(fx + 2.3, fy);
      ctx.lineTo(fx, fy + 2.7);
      ctx.lineTo(fx - 2.3, fy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wave 13: Elected Colony Leader miniature brass/gold frontier crown crest (zoom >= 0.90)
  if (
    zoom >= MIN_ZOOM_IN_LIFE_ZOOM &&
    pawn.faction === 'colony' &&
    !pawn.downed &&
    !isSleeping &&
    electedLeaderId !== null &&
    pawn.id === electedLeaderId
  ) {
    const crownFloat = reducedMotion ? 0 : Math.sin(animTime * 2.6 + pawnIdHash(pawn.id) * 6.283) * 0.65;
    const cx = px;
    const cy = py - 20.5 + crownFloat;
    ctx.save();
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1e1208';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx - 5.2, cy + 2.4);
    ctx.lineTo(cx - 5.6, cy - 2.2);
    ctx.lineTo(cx - 2.3, cy + 0.1);
    ctx.lineTo(cx, cy - 3.6);
    ctx.lineTo(cx + 2.3, cy + 0.1);
    ctx.lineTo(cx + 5.6, cy - 2.2);
    ctx.lineTo(cx + 5.2, cy + 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass rim band & gleaming tips
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(cx - 4.4, cy + 0.9, 8.8, 1.1);
    ctx.beginPath();
    ctx.arc(cx - 5.5, cy - 2.3, 0.95, 0, Math.PI * 2);
    ctx.arc(cx, cy - 3.7, 1.15, 0, Math.PI * 2);
    ctx.arc(cx + 5.5, cy - 2.3, 0.95, 0, Math.PI * 2);
    ctx.fill();
    // Tiny warm frontier ruby center stud
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, cy - 0.1, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Wave 16: Raider Commander sharp crimson frontier pennant & tactical chevron accent
  if (
    raiderCommanderId !== null &&
    pawn.id === raiderCommanderId &&
    pawn.faction === 'raider' &&
    !pawn.dead &&
    !pawn.downed
  ) {
    const seed = pawnIdHash(pawn.id);
    const wave = reducedMotion ? 0 : Math.sin(animTime * 6.4 + seed * 6.283) * 2.1;
    const poleX = px + 8.5;
    const poleBottomY = py - 3.5;
    const poleTopY = py - 28.5;
    ctx.save();

    // Wrought-iron war banner pole & steel spear tip
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(poleX, poleBottomY);
    ctx.lineTo(poleX, poleTopY);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(poleX, poleTopY - 3.2);
    ctx.lineTo(poleX + 2.0, poleTopY + 0.4);
    ctx.lineTo(poleX - 2.0, poleTopY + 0.4);
    ctx.closePath();
    ctx.fill();

    // Fluttering swallowtail crimson frontier pennant
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(poleX + 0.6, poleTopY + 1.2);
    ctx.quadraticCurveTo(poleX + 7.5, poleTopY + 0.2 + wave * 0.45, poleX + 14.2, poleTopY + 2.1 + wave);
    ctx.lineTo(poleX + 10.6, poleTopY + 5.6 + wave * 0.65);
    ctx.lineTo(poleX + 14.0, poleTopY + 9.2 + wave * 0.85);
    ctx.quadraticCurveTo(poleX + 7.2, poleTopY + 8.6 + wave * 0.35, poleX + 0.6, poleTopY + 9.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gold frontier command stripe inside pennant
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(poleX + 2.4, poleTopY + 5.4);
    ctx.lineTo(poleX + 8.6, poleTopY + 5.4 + wave * 0.5);
    ctx.stroke();

    // Crisp tactical crimson-and-gold commander chevron hovering above head
    const chevBob = reducedMotion ? 0 : Math.sin(animTime * 4.2 + seed * 4.1) * 0.9;
    const chevX = px;
    const chevY = py - 22.5 + chevBob;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(chevX - 5.2, chevY + 1.8);
    ctx.lineTo(chevX, chevY - 3.6);
    ctx.lineTo(chevX + 5.2, chevY + 1.8);
    ctx.lineTo(chevX + 3.2, chevY + 3.4);
    ctx.lineTo(chevX, chevY + 0.1);
    ctx.lineTo(chevX - 3.2, chevY + 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(chevX - 2.6, chevY + 1.2);
    ctx.lineTo(chevX, chevY - 1.5);
    ctx.lineTo(chevX + 2.6, chevY + 1.2);
    ctx.stroke();
    ctx.restore();
  }

  // Wave 34: Exiled Nemesis Rival Crest above returning bionic nemesis raiders
  if (pawn.faction === 'raider' && !pawn.dead && !pawn.downed) {
    const nemesisRec = pawn as unknown as { isExiledNemesis?: unknown; nemesisId?: unknown };
    if (
      nemesisRec.isExiledNemesis === true ||
      (typeof nemesisRec.nemesisId === 'string' && nemesisRec.nemesisId.length > 0)
    ) {
      drawNemesisRivalBadge(ctx, px, py - 24.5, reducedMotion ? 0 : animTime, lowPerf);
    }
  }

  // Wave 39: Passive Norland Noble Steward gold circlet & Schemer intrigue whisper indicator (0 draw calls when inactive)
  if (!pawn.dead && (pawn.faction === 'colony' || pawn.faction === 'visitor')) {
    drawPawnNorlandCourtIndicators(ctx, state, pawn, px, py, animTime, lowPerf, reducedMotion);
  }

  // Wave 13: Tavern / Cafe / Game Hall rising deterministic amber musical notes or steam curls (zoom >= 0.90)
  if (
    zoom >= MIN_ZOOM_IN_LIFE_ZOOM &&
    !lowPerf &&
    !pawn.downed &&
    !isSleeping &&
    (pawn.faction === 'colony' || pawn.faction === 'visitor' || pawn.id.startsWith('inn_'))
  ) {
    const venueMood = findActiveVenuePatronEffect(state, pawn);
    if (venueMood !== null) {
      const seed = pawnIdHash(pawn.id);
      ctx.save();
      if (venueMood === 'cafe') {
        // Subtle rising warm hearth-tea steam curls & gentle golden comfort mote
        const count = reducedMotion ? 1 : 2;
        for (let sIdx = 0; sIdx < count; sIdx++) {
          const cycle = reducedMotion
            ? 0.35 + sIdx * 0.32
            : (animTime * 0.52 + seed * 3.1 + sIdx * 0.5) % 1;
          const fade = Math.sin(cycle * Math.PI);
          if (fade <= 0.08) continue;
          const sx = px + 9.5 + sIdx * 3.2 + Math.sin(cycle * Math.PI * 2 + seed * 5) * 2.1;
          const sy = py - 14 - cycle * 11;
          ctx.strokeStyle = `rgba(254, 243, 199, ${(fade * 0.72).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy + 2.8);
          ctx.quadraticCurveTo(sx - 2.2, sy, sx + 1.1, sy - 3.2);
          ctx.stroke();
        }
      } else {
        // Tavern or Game Hall: rising deterministic amber musical note (♪) + cheer sparkle
        const cycle = reducedMotion ? 0.38 : (animTime * 0.58 + seed * 4.3) % 1;
        const fade = Math.sin(cycle * Math.PI);
        if (fade > 0.08) {
          const nx = px + (hasSpeech ? 15 : 11) + Math.sin(cycle * Math.PI * 2 + seed * 6) * 2.2;
          const ny = py - 16 - cycle * 11.5;
          ctx.globalAlpha = Math.max(0.15, Math.min(0.95, fade * 0.95));
          ctx.font = 'bold 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.2;
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeText('♪', nx, ny);
          ctx.fillStyle = venueMood === 'tavern' ? '#fbbf24' : '#fde047';
          ctx.fillText('♪', nx, ny);

          // Tiny 4-point amber cheer sparkle trailing the note
          const spCycle = reducedMotion ? 0.62 : (cycle + 0.45) % 1;
          const spFade = Math.sin(spCycle * Math.PI);
          if (spFade > 0.12) {
            const sx = px - 10 + Math.cos(spCycle * Math.PI * 2 + seed * 4) * 2.0;
            const sy = py - 15 - spCycle * 9.5;
            const sr = 2.1 * (0.65 + spFade * 0.35);
            ctx.globalAlpha = spFade * 0.82;
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.moveTo(sx, sy - sr);
            ctx.lineTo(sx + sr * 0.42, sy - sr * 0.42);
            ctx.lineTo(sx + sr, sy);
            ctx.lineTo(sx + sr * 0.42, sy + sr * 0.42);
            ctx.lineTo(sx, sy + sr);
            ctx.lineTo(sx - sr * 0.42, sy + sr * 0.42);
            ctx.lineTo(sx - sr, sy);
            ctx.lineTo(sx - sr * 0.42, sy - sr * 0.42);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  }

  // First Light Beat 1: Subtle whistle musical note + amber alert chevron on wrench owner when zoomed in
  if (
    fl &&
    fl.stage === 'rex_wrench' &&
    fl.rexHasWrench &&
    fl.wrenchOwnerId === pawn.id &&
    !pawn.downed &&
    !isSleeping &&
    zoom >= 0.85
  ) {
    const bobNote = reducedMotion ? 0 : Math.sin(animTime * 4.2) * 2.1;
    const nx = px + (hasSpeech ? 15 : 11);
    const ny = py - 21 + bobNote;
    ctx.save();
    // Tiny warm whistle musical note with dark readability halo
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(12, 23, 38, 0.88)';
    ctx.strokeText('♪', nx, ny);
    ctx.fillStyle = '#fde047';
    ctx.fillText('♪', nx, ny);

    // Subtle tiny amber chevron right beside the note
    const cx = nx + 7;
    const cy = ny - 3.5;
    ctx.strokeStyle = '#f5a642';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 2.2, cy + 1.4);
    ctx.lineTo(cx, cy - 1.4);
    ctx.lineTo(cx + 2.2, cy + 1.4);
    ctx.stroke();
    ctx.restore();
  }

  if (!hasSpeech && !pawn.downed && !isSleeping && !lowPerf) {
    const isSocial =
      pawn.job.type === 'socialize' ||
      pawn.job.type === 'hearth' ||
      pawn.job.type === 'play_pet' ||
      pawn.job.type === 'recreation';
    if (isSocial || petNearOwner) {
      const floatY = reducedMotion ? 0 : Math.sin(animTime * 3.8 + px) * 2.2;
      const ix = px + 10;
      const iy = py - 21 + floatY;
      if (petNearOwner || pawn.job.type === 'play_pet') {
        // Tiny warm rose heart mote
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(ix - 1.6, iy - 1, 1.9, 0, Math.PI * 2);
        ctx.arc(ix + 1.6, iy - 1, 1.9, 0, Math.PI * 2);
        ctx.moveTo(ix - 3.3, iy - 0.3);
        ctx.lineTo(ix, iy + 3.4);
        ctx.lineTo(ix + 3.3, iy - 0.3);
        ctx.fill();
      } else {
        // Cozy warm miniature chat bubble with 3 dots
        ctx.fillStyle = 'rgba(254, 243, 199, 0.92)';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(ix - 6, iy - 4.5, 12, 8, 3.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(ix - 2.6, iy - 0.5, 0.9, 0, Math.PI * 2);
        ctx.arc(ix, iy - 0.5, 0.9, 0, Math.PI * 2);
        ctx.arc(ix + 2.6, iy - 0.5, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (petNearGreeter) {
      // First Light Beat 1: Occasional warm floating heart glint when Rex is close to the greeter
      const heartCycle = reducedMotion ? 0.28 : (animTime * 0.38 + 0.15) % 1;
      if (heartCycle < 0.52) {
        const p = heartCycle / 0.52;
        const alpha = reducedMotion ? 0.85 : Math.sin(p * Math.PI) * 0.92;
        const rise = reducedMotion ? 0 : p * 7.5;
        const ix = px + 9.5;
        const iy = py - 20 - rise;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(ix - 1.7, iy - 1, 2.0, 0, Math.PI * 2);
        ctx.arc(ix + 1.7, iy - 1, 2.0, 0, Math.PI * 2);
        ctx.moveTo(ix - 3.5, iy - 0.2);
        ctx.lineTo(ix, iy + 3.6);
        ctx.lineTo(ix + 3.5, iy - 0.2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(ix - 1.9, iy - 1.5, 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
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
}

// ============================================================================
// 2-Pass Screen-Space Crowd Label Anti-Overlap + Zoom LOD
// ============================================================================

interface ScreenPawnLabel {
  pawn: Pawn;
  isSelected: boolean;
  isAlliedRanger: boolean;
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
  shakeY: number,
  watching: boolean
) {
  const zoom = camera.zoom;
  const showNames = zoom >= 0.72;
  const showJobSub = zoom > 1.05;

  const entries: ScreenPawnLabel[] = [];
  ctx.save();

  for (const pawn of state.pawns) {
    if (pawn.dead || !isAtCamp(pawn)) continue;
    const isSelected = selectedPawnIds.includes(pawn.id);
    if (pawn.faction === 'wildlife' && !isSelected && !pawn.markedForHunt) continue;

    const anchor = pawnAnchor(state,pawn);
    const sx = (anchor.x * TILE_SIZE - camera.x) * zoom + width / 2 + shakeX;
    const sy = (anchor.y * TILE_SIZE - camera.y) * zoom + height / 2 + shakeY;
    if (sx < -60 || sx > width + 60 || sy < -60 || sy > height + 60) continue;

    const isAlliedRanger = isAlliedRangerPawn(pawn);
    const showHpBar =
      pawn.hp < pawn.maxHp || pawn.faction === 'raider' || pawn.faction === 'animal' || pawn.downed;

    // Priority: selected > drafted/downed > colonists > allied rangers > traders/visitors/pets > raiders/other
    let priority = 20;
    if (isSelected) priority = 100;
    else if (pawn.drafted || pawn.downed) priority = 80;
    else if (pawn.faction === 'colony') priority = 60;
    else if (isAlliedRanger) priority = 52;
    else if (pawn.faction === 'trader' || pawn.faction === 'visitor' || pawn.faction === 'pet') {
      priority = 40;
    }

    const labelText =
      pawn.faction === 'trader'
        ? `💰 ${pawn.name}`
        : isAlliedRanger
          ? pawn.name
          : pawn.faction === 'visitor'
            ? `🧭 ${pawn.name}`
            : pawn.name;

    let jobText: string | null = null;
    if (
      showJobSub &&
      pawn.faction === 'colony' &&
      !pawn.downed &&
      !pawn.drafted &&
      pawn.job.type !== 'idle'
    ) {
      const label = restJobLabel(pawn);
      jobText = label.length > 16 ? label.slice(0, 15) + '…' : label;
    }

    const badgeSlot = isAlliedRanger ? 12 : 0;
    ctx.font = '600 10px Inter, sans-serif';
    const nameW = showNames ? ctx.measureText(labelText).width + 10 + badgeSlot : 0;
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
      isAlliedRanger,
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

  // All transient text shares one screen-space layout. Reserve the bodies
  // first so a name cannot cover a neighbour's face or a patient's HP bar.
  const sideBars=watching && width>height && height<=520;
  const top=watching && !sideBars ? 61 : 8;
  const bottom=height-(watching && !sideBars ? 123 : 10);
  const occupied=entries.map(e=>({
    left:e.sx-12*zoom,right:e.sx+12*zoom,
    top:e.sy-(e.showHpBar || e.pawn.job.progress ? 27:18)*zoom,bottom:e.sy+10*zoom
  }));
  if(sideBars) occupied.push(
    {left:0,right:338,top:0,bottom:60},
    {left:width-340,right:width,top:height-115,bottom:height}
  );
  function fit(x:number, preferred:number, w:number, h:number, direction:1|-1) {
    const left=x-w/2-2, right=x+w/2+2;
    if (left<0 || right>width) return;
    for (let attempt=0;attempt<6;attempt++) {
      const y=preferred+attempt*(h+2)*direction;
      if(y<top || y+h>bottom)continue;
      if(occupied.some(r=>left<r.right && right>r.left && y<r.bottom+1 && y+h+1>r.top)) continue;
      occupied.push({left,right,top:y,bottom:y+h});
      return y;
    }
  }
  if(showNames) for (const e of entries) {
    const y=fit(e.sx,e.baseY,e.boxW,e.boxH,1) ??
      fit(e.sx,e.sy-29*zoom-e.boxH,e.boxW,e.boxH,-1);
    if (y===undefined) e.showName=false;
    else e.boxY=y;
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
        p.faction === 'colony'
          ? pct > 0.45
            ? '#22c55e'
            : '#ef4444'
          : e.isAlliedRanger
            ? pct > 0.45
              ? '#10b981'
              : '#fbbf24'
            : '#ef4444';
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
    const badgeSlot = e.isAlliedRanger ? 12 : 0;
    const nameW = ctx.measureText(e.labelText).width + 10 + badgeSlot;
    ctx.fillStyle =
      p.faction === 'colony'
        ? p.drafted
          ? 'rgba(14, 116, 144, 0.92)'
          : e.isSelected
            ? 'rgba(30, 41, 59, 0.96)'
            : 'rgba(12, 23, 38, 0.86)'
        : p.faction === 'trader'
          ? 'rgba(180, 83, 9, 0.94)'
          : e.isAlliedRanger
            ? 'rgba(6, 95, 70, 0.95)'
            : p.faction === 'visitor' || p.faction === 'pet'
              ? 'rgba(15, 118, 110, 0.94)'
              : p.faction === 'wildlife'
                ? 'rgba(120, 53, 15, 0.88)'
                : 'rgba(153, 27, 27, 0.92)';

    const pillLeft = e.sx - nameW / 2;
    ctx.beginPath();
    ctx.roundRect(pillLeft, e.boxY, nameW, 13.5, 4);
    ctx.fill();

    if (e.isSelected) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else if (e.isAlliedRanger) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }

    if (e.isAlliedRanger) {
      drawAlliedRangerShieldBadge(ctx, pillLeft + 7.2, e.boxY + 6.75);
    }

    ctx.fillStyle = e.isAlliedRanger ? '#fef9c3' : '#f8fafc';
    ctx.fillText(e.labelText, e.sx + (e.isAlliedRanger ? 5.2 : 0), e.boxY + 10);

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

  // Speech has priority over incidental gains and damage. Keep text at a
  // legible CSS size independent of the camera zoom, just like the names.
  // Wave 21: Crisp geometric canvas mini-glyphs & color-coded semantic borders
  // without widening bubbles into overlap.
  const speechLeaderId = resolveElectedLeaderId(state);
  ctx.font = '600 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  for (const e of entries) {
    const hello = e.pawn.welcome?.greeting;
    const speech =
      hello && hello.from <= state.gameTime && hello.until > state.gameTime && !e.pawn.downed
        ? hello
        : e.pawn.speechBubble;
    if (!speech || (speech.from ?? 0) > state.gameTime || speech.until <= state.gameTime) continue;
    const raw = ((speech.icon ?? '') + ' ' + (speech.text ?? '')).trim();
    if (!raw) continue;

    const badge = classifySemanticSpeechBubble(speech, e.pawn, speechLeaderId);
    const hasGlyph = badge.category !== 'neutral';
    const maxSpeechChars = width < 380 ? (hasGlyph ? 26 : 28) : hasGlyph ? 34 : 36;
    const baseText = badge.cleanText;
    const words =
      baseText.length > maxSpeechChars ? baseText.slice(0, maxSpeechChars - 1) + '…' : baseText;
    const nearby = entries.some(
      (n) => n !== e && Math.abs(n.sx - e.sx) < 60 && Math.abs(n.sy - e.sy) < 46
    );
    const text =
      words.length > 0 ? (nearby && speech !== hello ? e.pawn.name + ' · ' + words : words) : '';
    const glyphSlot = hasGlyph ? (text.length > 0 ? 11 : 10) : 0;
    const measuredW = text.length > 0 ? ctx.measureText(text).width : 0;
    const w = Math.min(Math.max(22, width - 12), measuredW + 12 + glyphSlot);
    const x = Math.max(w / 2 + 4, Math.min(width - 4 - w / 2, e.sx));
    const y = fit(x, e.sy - 24 * zoom - 19, w, 19, -1);
    if (y === undefined) continue;

    const pillLeft = x - w / 2;
    ctx.beginPath();
    ctx.roundRect(pillLeft, y, w, 18, 6);
    ctx.fillStyle = 'rgba(248,243,233,0.97)';
    ctx.fill();
    ctx.lineWidth = hasGlyph ? 1.35 : 1;
    ctx.strokeStyle = badge.borderColor;
    ctx.stroke();

    if (hasGlyph) {
      // Compact left accent bar inside pill (0 extra width)
      ctx.fillStyle = badge.accentFill;
      ctx.beginPath();
      ctx.roundRect(pillLeft + 1.2, y + 2.4, 2.2, 13.2, 1.1);
      ctx.fill();
    }

    if (!nearby && y + 19 > e.sy - 24 * zoom - 2) {
      ctx.fillStyle = 'rgba(248,243,233,0.97)';
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 17);
      ctx.lineTo(x + 4, y + 17);
      ctx.lineTo(x, y + 22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = badge.borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 3.6, y + 17.6);
      ctx.lineTo(x, y + 22);
      ctx.lineTo(x + 3.6, y + 17.6);
      ctx.stroke();
    }

    if (hasGlyph) {
      const glyphCx = text.length > 0 ? pillLeft + 9.8 : x;
      drawSemanticSpeechGlyph(
        ctx,
        badge.glyphKind,
        glyphCx,
        y + 9.1,
        badge.accentFill,
        badge.borderColor
      );
    }

    if (text.length > 0) {
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(text, x + (hasGlyph ? glyphSlot * 0.45 : 0), y + 13);
    }
  }
  ctx.font='bold 12px Inter, sans-serif';
  for(const ft of state.floatingTexts) {
    const x=(ft.x*TILE_SIZE-camera.x)*zoom+width/2+shakeX;
    const projected=(ft.y*TILE_SIZE-camera.y)*zoom+height/2+shakeY;
    if(x<0 || x>width || projected<0 || projected>height) continue;
    const w=ctx.measureText(ft.text).width+4;
    const y=fit(x,projected-12,w,16,-1);
    if(y===undefined)continue;
    ctx.globalAlpha=Math.max(0,ft.life/ft.maxLife);
    ctx.lineWidth=2.8;
    ctx.lineJoin='round';
    ctx.strokeStyle='rgba(10,18,25,.92)';
    ctx.strokeText(ft.text,x,y+12);
    ctx.fillStyle=ft.color;
    ctx.fillText(ft.text,x,y+12);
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
      !fieldSoil(tile.terrain,tool.crop)
    ) {
      return false;
    }
    return true;
  }

  if (tool.category === 'orders') {
    if (tool.action === 'chop') return tile.natural === 'tree';
    if (tool.action === 'mine') return tile.natural === 'rock' || tile.natural === 'steel_ore';
    if (tool.action === 'harvest') {
      return readyToHarvest(tile);
    }
    if (tool.action === 'deconstruct') return Boolean(tile.structure);
    if (tool.action === 'cancel') return tile.designation !== 'none' || Boolean(tile.blueprint);
    return true;
  }

  if (tool.category === 'lamp') {
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (tile.structure || tile.blueprint) return false;
    return true;
  }

  return true;
}

function drawZonePreview(ctx:CanvasRenderingContext2D,state:GameState,preview:ZonePreview) {
  ctx.save();
  const size=TILE_SIZE;
  for (const p of preview.cells) {
    const x=p.x*size;
    const y=p.y*size;
    const structure=preview.structures;
    const stock=state.tiles[p.y]?.[p.x]?.zone==='stockpile';
    const ink=structure?'#ff9b66':stock?'#76d9ff':'#88ffc5';
    ctx.fillStyle=structure?'rgba(255,134,86,.27)':stock?'rgba(74,188,255,.19)':'rgba(64,227,166,.17)';
    ctx.fillRect(x+2,y+2,size-4,size-4);
    ctx.strokeStyle=ink;
    ctx.lineWidth=2.5;
    ctx.setLineDash(structure?[]:[6,3]);
    ctx.strokeRect(x+2,y+2,size-4,size-4);
    ctx.fillStyle=ink;
    ctx.fillRect(x+5,y+size-9,size-10,3);
    if (structure) {
      ctx.beginPath();
      ctx.moveTo(x+8,y+8);ctx.lineTo(x+size-8,y+size-12);
      ctx.moveTo(x+size-8,y+8);ctx.lineTo(x+8,y+size-12);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderDragPreview(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  dragRect: DragRect,
  activeTool: ActiveTool
) {
  if (activeTool.category === 'select' || activeTool.category === 'lamp') return;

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
    const targets=activeTool.category==='zones'?zoneTargets(state,coords,activeTool):
      activeTool.category==='orders' && activeTool.action==='deconstruct'?
        coords.filter(p=>{const t=state.tiles[p.y]?.[p.x];return t?.structure && t.designation!=='deconstruct';}):coords;
    for (const pt of targets) {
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

  const zone=activeTool.category==='zones';
  const dismantle=activeTool.category==='orders' && activeTool.action==='deconstruct';
  if (zone||dismantle) drawZonePreview(ctx,state,{cells,structures:dismantle});
  for (const c of cells) {
    const txPx = c.x * TILE_SIZE;
    const tyPx = c.y * TILE_SIZE;
    if (txPx < minPx) minPx = txPx;
    if (txPx + TILE_SIZE > maxPx) maxPx = txPx + TILE_SIZE;
    if (tyPx < minPy) minPy = tyPx;

    const ok = c.valid && canPay;
    if (c.valid) validCount++;
    if (zone||dismantle) continue;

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
  const countLabel = (zone?'Zone · ':dismantle?'Structures · ':'')+`${cells.length} ${tileWord}`;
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

export interface NightLightingMetrics {
  darkness: number;
  readabilityFloor: number;
  lightCount: number;
  warmLightCount: number;
  maxPoolRadiusTiles: number;
  hasCampLegibility: boolean;
}

/**
 * Computes dusk/night darkness alpha capped safely (`<= 0.58`) so night
 * atmosphere feels cozy without ever turning the colony muddy black.
 */
export function computeNightDarkness(state: Pick<GameState, 'hour' | 'weather'>): number {
  const hour = Number.isFinite(state.hour) ? ((state.hour % 24) + 24) % 24 : 12;
  let darkness = 0;
  if (hour >= 20 || hour < 5) {
    darkness = 0.54;
  } else if (hour >= 18 && hour < 20) {
    darkness = ((hour - 18) / 2) * 0.54;
  } else if (hour >= 5 && hour < 7) {
    darkness = ((7 - hour) / 2) * 0.54;
  }
  if (state.weather?.type === 'eclipse') {
    darkness = Math.max(darkness, 0.58);
  }
  return Math.max(0, Math.min(0.58, darkness));
}

interface WorldLight {
  wx: number;
  wy: number;
  r: number;
  haloColor: string;
  haloAlpha: number;
  warm?: boolean;
}

function collectWorldLights(
  state: GameState,
  powered: boolean,
  animTime: number,
  reducedMotion: boolean
): WorldLight[] {
  const idx = getColonyIndex(state);
  const lights: WorldLight[] = [];
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const flick = reducedMotion ? 0 : Math.sin(safeTime * 11) * 5;

  const pushStructLights = (
    st: StructureType,
    radiusTiles: number,
    haloColor: string,
    haloAlpha: number,
    jitter = false,
    warm = true
  ) => {
    const tiles = idx.structureTiles[st];
    if (!tiles) return;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const f = jitter && !reducedMotion ? Math.sin(safeTime * 10 + t.x * 1.7 + t.y) * 6 : 0;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: Math.max(TILE_SIZE, radiusTiles * TILE_SIZE + f),
        haloColor,
        haloAlpha,
        warm,
      });
    }
  };

  pushStructLights('campfire', 6.6, '245, 166, 66', 0.26, true, true);
  pushStructLights('torch', 7.0, '245, 166, 66', 0.24, true, true);
  pushStructLights('forge', 4.6, '251, 146, 60', 0.24, true, true);
  pushStructLights('tavern_bar', 4.8, '245, 166, 66', 0.24, true, true);
  pushStructLights('hearth_cafe', 4.2, '251, 146, 60', 0.22, true, true);
  pushStructLights('game_hall', 3.4, '253, 224, 71', 0.17, true, true);
  if (powered) {
    pushStructLights('lamp', 7.8, '245, 166, 66', 0.22, false, true);
    pushStructLights('heater', 3.0, '251, 146, 60', 0.18, false, true);
    pushStructLights('stove', 3.4, '245, 166, 66', 0.18, false, true);
  } else {
    // Active cooks at an unpowered/wood stove still cast a cozy kitchen glow
    const stoveTiles = idx.structureTiles.stove;
    if (stoveTiles) {
      for (let i = 0; i < stoveTiles.length; i++) {
        const t = stoveTiles[i];
        const cookingHere = state.pawns.some(
          (p) =>
            !p.dead &&
            !p.downed &&
            p.job.type === 'cook' &&
            p.job.targetX === t.x &&
            p.job.targetY === t.y
        );
        if (cookingHere) {
          lights.push({
            wx: (t.x + 0.5) * TILE_SIZE,
            wy: (t.y + 0.5) * TILE_SIZE,
            r: 2.6 * TILE_SIZE,
            haloColor: '245, 166, 66',
            haloAlpha: 0.16,
            warm: true,
          });
        }
      }
    }
  }
  const launchVisual = getShipLaunchVisualStage(state.shipLaunch);
  pushStructLights(
    'ship_reactor',
    launchVisual.stage === 0 ? 7.0 : 8.2 + launchVisual.normalized * 2.8,
    launchVisual.stage === 0
      ? '56, 189, 248'
      : launchVisual.stage === 3
        ? '254, 240, 138'
        : '251, 191, 36',
    launchVisual.stage === 0 ? 0.18 : 0.25 + launchVisual.normalized * 0.12,
    false,
    launchVisual.stage > 0
  );
  const structTilesMap = idx.structureTiles as Record<string, Tile[] | undefined>;
  const pushShipKeyLights = (key: string, r: number, col: string, alpha: number, warm: boolean) => {
    const list = structTilesMap[key];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      lights.push({ wx: (t.x + 0.5) * TILE_SIZE, wy: (t.y + 0.5) * TILE_SIZE, r: r * TILE_SIZE, haloColor: col, haloAlpha: alpha, warm });
    }
  };
  if (launchVisual.stage > 0) {
    pushShipKeyLights(
      'ship_engine',
      4.4 + launchVisual.normalized * 2.4,
      launchVisual.stage >= 2 ? '56, 189, 248' : '249, 115, 22',
      0.22 + launchVisual.normalized * 0.12,
      true
    );
  }
  pushShipKeyLights(
    'ship_ai_core',
    launchVisual.stage >= 2 ? 4.2 : 3.4,
    '34, 211, 238',
    launchVisual.stage >= 2 ? 0.22 : 0.16,
    false
  );
  pushShipKeyLights(
    'ship_casket',
    launchVisual.stage === 3 ? 3.2 : 2.4,
    launchVisual.stage === 3 ? '52, 211, 153' : '16, 185, 129',
    launchVisual.stage === 3 ? 0.19 : 0.12,
    false
  );
  pushStructLights(
    'research_bench',
    powered ? 3.2 : 2.0,
    powered ? '192, 132, 252' : '245, 166, 66',
    powered ? 0.16 : 0.1,
    false,
    !powered
  );
  const breweryTiles = structTilesMap['brewery'];
  if (breweryTiles) {
    for (let i = 0; i < breweryTiles.length; i++) {
      const t = breweryTiles[i];
      if (isStructureBrokenDown(t.structure)) continue;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 2.0 * TILE_SIZE,
        haloColor: '245, 158, 11',
        haloAlpha: 0.14,
        warm: true,
      });
    }
  }
  const drugLabTiles = structTilesMap['drug_lab'];
  if (drugLabTiles) {
    for (let i = 0; i < drugLabTiles.length; i++) {
      const t = drugLabTiles[i];
      if (isStructureBrokenDown(t.structure)) continue;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 2.1 * TILE_SIZE,
        haloColor: '251, 191, 36',
        haloAlpha: 0.15,
        warm: true,
      });
    }
  }
  if (powered) {
    const pushOperationalMachineLights = (
      key: string,
      radiusTiles: number,
      haloColor: string,
      haloAlpha: number,
      warm = false
    ) => {
      const list = structTilesMap[key];
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (isStructureBrokenDown(t.structure)) continue;
        lights.push({
          wx: (t.x + 0.5) * TILE_SIZE,
          wy: (t.y + 0.5) * TILE_SIZE,
          r: radiusTiles * TILE_SIZE,
          haloColor,
          haloAlpha,
          warm,
        });
      }
    };
    pushOperationalMachineLights('machining_table', 2.6, '52, 211, 153', 0.15);
    pushOperationalMachineLights('multi_analyzer', 3.6, '34, 211, 238', 0.2);
    pushOperationalMachineLights('nutrient_paste', 2.4, '16, 185, 129', 0.14);
    pushOperationalMachineLights('hydroponics_basin', 3.0, '103, 232, 249', 0.21);
    pushOperationalMachineLights('biofuel_refinery', 2.6, '245, 158, 11', 0.17, true);
    pushOperationalMachineLights('fabrication_bench', 3.2, '56, 189, 248', 0.19);
    pushOperationalMachineLights('electric_smelter', 3.0, '234, 88, 12', 0.21, true);
    if (isSunLampActiveHour(state)) {
      pushOperationalMachineLights('sun_lamp', 4.4, '254, 243, 199', 0.28, true);
    }
  }

  // Wave 29: Power generator & breaker night light halos
  const isSolarFlareNight = state.weather?.type === 'solar_flare';
  const woodGenTiles = structTilesMap['wood_generator'];
  if (woodGenTiles) {
    for (let i = 0; i < woodGenTiles.length; i++) {
      const t = woodGenTiles[i];
      const st = t.structure;
      const fuel = typeof st?.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0;
      if (!st || isStructureBrokenDown(st) || fuel <= 0) continue;
      const f = reducedMotion ? 0 : Math.sin(safeTime * 9.5 + t.x * 1.9 + t.y) * 4.2;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: Math.max(TILE_SIZE, 2.8 * TILE_SIZE + f),
        haloColor: '249, 115, 22',
        haloAlpha: 0.22,
        warm: true,
      });
    }
  }
  const chemGenTiles = structTilesMap['chemfuel_generator'];
  if (chemGenTiles && !isSolarFlareNight) {
    for (let i = 0; i < chemGenTiles.length; i++) {
      const t = chemGenTiles[i];
      const st = t.structure;
      const fuel = typeof st?.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0;
      if (!st || isStructureBrokenDown(st) || fuel <= 0) continue;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 2.4 * TILE_SIZE,
        haloColor: '245, 158, 11',
        haloAlpha: 0.18,
        warm: true,
      });
    }
  }
  const vanoTiles = structTilesMap['vanometric_cell'];
  if (vanoTiles && !isSolarFlareNight) {
    for (let i = 0; i < vanoTiles.length; i++) {
      const t = vanoTiles[i];
      if (!t.structure || isStructureBrokenDown(t.structure)) continue;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 3.1 * TILE_SIZE,
        haloColor: '56, 189, 248',
        haloAlpha: 0.22,
        warm: false,
      });
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 1.6 * TILE_SIZE,
        haloColor: '251, 191, 36',
        haloAlpha: 0.16,
        warm: true,
      });
    }
  }
  const geoTiles = structTilesMap['geothermal_generator'];
  if (geoTiles && !isSolarFlareNight) {
    for (let i = 0; i < geoTiles.length; i++) {
      const t = geoTiles[i];
      if (!t.structure || isStructureBrokenDown(t.structure)) continue;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 2.5 * TILE_SIZE,
        haloColor: '16, 185, 129',
        haloAlpha: 0.17,
        warm: false,
      });
    }
  }
  const switchTiles = structTilesMap['power_switch'];
  if (switchTiles && !isSolarFlareNight) {
    for (let i = 0; i < switchTiles.length; i++) {
      const t = switchTiles[i];
      const st = t.structure;
      if (!st || isStructureBrokenDown(st)) continue;
      const isOff = st.switchOff === true;
      lights.push({
        wx: (t.x + 0.5) * TILE_SIZE,
        wy: (t.y + 0.5) * TILE_SIZE,
        r: 1.5 * TILE_SIZE,
        haloColor: isOff ? '245, 158, 11' : '16, 185, 129',
        haloAlpha: 0.16,
        warm: isOff,
      });
    }
  }

  for (let i = 0; i < idx.fireTiles.length; i++) {
    const t = idx.fireTiles[i];
    lights.push({
      wx: (t.x + 0.5) * TILE_SIZE,
      wy: (t.y + 0.5) * TILE_SIZE,
      r: 4.5 * TILE_SIZE + flick,
      haloColor: '249, 115, 22',
      haloAlpha: 0.26,
      warm: true,
    });
  }

  // First Light 30-Minute Prototype: Portable Emergency Lamp, Crossroads Lantern & Signal Glows
  const fl = state.firstLight?.enabled ? state.firstLight : null;
  if (fl) {
    if (fl.lampPlaced && fl.lampX !== undefined && fl.lampY !== undefined) {
      const lampFlick = reducedMotion ? 0 : Math.sin(safeTime * 6.5 + fl.lampX) * 3.5;
      const blinkAge = fl.playerBlinkAt !== undefined ? state.gameTime - fl.playerBlinkAt : -1;
      const blinkBoost =
        !reducedMotion && blinkAge >= 0 && blinkAge <= 2.4
          ? Math.max(0, Math.sin(blinkAge * 7.5)) * 0.45 * TILE_SIZE
          : 0;
      lights.push({
        wx: (fl.lampX + 0.5) * TILE_SIZE,
        wy: (fl.lampY + 0.5) * TILE_SIZE,
        r: 4.8 * TILE_SIZE + lampFlick + blinkBoost,
        haloColor: '245, 166, 66',
        haloAlpha: blinkBoost > 0 ? 0.32 : 0.26,
        warm: true,
      });
    }
    if (fl.secondLampX !== undefined && fl.secondLampY !== undefined) {
      const crossFlick = reducedMotion ? 0 : Math.sin(safeTime * 8.2 + fl.secondLampY) * 4;
      lights.push({
        wx: (fl.secondLampX + 0.5) * TILE_SIZE,
        wy: (fl.secondLampY + 0.5) * TILE_SIZE,
        r: 4.2 * TILE_SIZE + crossFlick,
        haloColor: '245, 166, 66',
        haloAlpha: 0.23,
        warm: true,
      });
    }
    if (
      fl.signalEdgeX !== undefined &&
      fl.signalEdgeY !== undefined &&
      (fl.stage === 'signal_reply' || fl.stage === 'stranger_choice')
    ) {
      const replyAge = fl.replyBlinkAt !== undefined ? state.gameTime - fl.replyBlinkAt : -1;
      const replyBoost =
        !reducedMotion && replyAge >= 0 && replyAge <= 3.2
          ? Math.max(0, Math.sin(replyAge * 6.8)) * 0.5 * TILE_SIZE
          : 0;
      lights.push({
        wx: (fl.signalEdgeX + 0.5) * TILE_SIZE,
        wy: (fl.signalEdgeY + 0.5) * TILE_SIZE,
        r: 2.1 * TILE_SIZE + replyBoost,
        haloColor: '251, 191, 36',
        haloAlpha: 0.25,
        warm: true,
      });
    }
    if (fl.stage === 'aftermath_open' && fl.riverLeadAction !== 'found' && fl.riverLeadPos) {
      lights.push({
        wx: (fl.riverLeadPos.x + 0.5) * TILE_SIZE,
        wy: (fl.riverLeadPos.y + 0.5) * TILE_SIZE,
        r: 1.8 * TILE_SIZE,
        haloColor: '251, 191, 36',
        haloAlpha: 0.2,
        warm: true,
      });
    }
  }

  // Early Story Prototypes: Off-Beat River Reply bank glow (steady under reducedMotion)
  const offBeatSig = state.storyPrototypes?.offBeatSignal;
  if (
    offBeatSig &&
    (offBeatSig.stage === 'heard' ||
      offBeatSig.stage === 'watching_dawn' ||
      offBeatSig.stage === 'scouting')
  ) {
    const pulse = computeOffBeatPulse(safeTime, offBeatSig.pulseAt, reducedMotion);
    lights.push({
      wx: (offBeatSig.sourceX + 0.5) * TILE_SIZE,
      wy: (offBeatSig.sourceY + 0.5) * TILE_SIZE,
      r: (1.55 + pulse * 0.95) * TILE_SIZE,
      haloColor: pulse > 0.45 ? '245, 180, 72' : '56, 189, 248',
      haloAlpha: reducedMotion ? 0.22 : 0.12 + pulse * 0.2,
      warm: pulse > 0.45,
    });
  }

  // Wave 13: Warm dusk/night porch lantern pools right outside enclosed hall doors
  const doorBadges = computeDoorSignboardBadges(state);
  for (let i = 0; i < doorBadges.length; i++) {
    const badge = doorBadges[i];
    const flick = reducedMotion
      ? 0
      : Math.sin(safeTime * 4.4 + badge.x * 1.9 + badge.y) * 2.4;
    lights.push({
      wx: badge.porchX * TILE_SIZE,
      wy: badge.porchY * TILE_SIZE,
      r: 1.75 * TILE_SIZE + flick,
      haloColor: '245, 174, 72',
      haloAlpha: 0.22,
      warm: true,
    });
  }

  // Wave 16: Active colony festival overhead lantern garlands cast warm amber light across the hearth/tavern square
  if (isColonyFestivalDay(state)) {
    const spans = computeFestivalGarlandSpans(state);
    for (let i = 0; i < spans.length; i++) {
      const span = spans[i];
      const midX = (span.x0 + span.x1) * 0.5 * TILE_SIZE;
      const midY = (span.y0 + span.y1) * 0.5 * TILE_SIZE;
      const flick = reducedMotion
        ? 0
        : Math.sin(safeTime * 4.1 + i * 2.3) * 3.0;
      lights.push({
        wx: midX,
        wy: midY,
        r: 2.35 * TILE_SIZE + flick,
        haloColor: '251, 191, 36',
        haloAlpha: 0.24,
        warm: true,
      });
    }
  }

  // Wave 19: Installed Frontier Relic monument halos, active market stall lantern, and outdoor twilight colonist lanterns
  const relicPlacements = computeRelicMonumentPlacements(state);
  for (let i = 0; i < relicPlacements.length; i++) {
    const rp = relicPlacements[i];
    const pulse = reducedMotion ? 0 : Math.sin(safeTime * 3.1 + i * 2.1) * 2.8;
    const isSolar = rp.relicId === 'archon_solar_lens';
    const isCompass = rp.relicId === 'orbital_star_compass';
    lights.push({
      wx: rp.tileX * TILE_SIZE,
      wy: rp.tileY * TILE_SIZE,
      r: 2.3 * TILE_SIZE + pulse,
      haloColor: isSolar ? '251, 191, 36' : isCompass ? '56, 189, 248' : '52, 211, 153',
      haloAlpha: 0.23,
      warm: isSolar,
    });
  }

  const marketAnchor = computeMarketStallAnchor(state);
  if (marketAnchor) {
    const mFlick = reducedMotion ? 0 : Math.sin(safeTime * 4.6 + marketAnchor.anchorX) * 2.2;
    lights.push({
      wx: marketAnchor.anchorX * TILE_SIZE,
      wy: marketAnchor.anchorY * TILE_SIZE,
      r: 2.15 * TILE_SIZE + mFlick,
      haloColor: '245, 174, 72',
      haloAlpha: 0.2,
      warm: true,
    });
  }

  let twilightLanternCount = 0;
  for (let i = 0; i < state.pawns.length && twilightLanternCount < 6; i++) {
    const p = state.pawns[i];
    if (!shouldCarryTwilightLantern(state, p, idx)) continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const lFlick = reducedMotion ? 0 : Math.sin(safeTime * 5.2 + i * 1.9) * 2.0;
    lights.push({
      wx: p.x * TILE_SIZE,
      wy: p.y * TILE_SIZE,
      r: 2.25 * TILE_SIZE + lFlick,
      haloColor: '245, 174, 72',
      haloAlpha: 0.21,
      warm: true,
    });
    twilightLanternCount++;
  }

  return lights;
}

/**
 * Pure summary of dusk/night camp lighting readability for headless verification.
 */
export function computeNightLightingMetrics(
  state: GameState,
  powered?: boolean,
  timeSec?: number
): NightLightingMetrics {
  const effectivePowered = powered ?? getColonyPower(state).powered;
  const safeTime = Number.isFinite(timeSec) ? timeSec! : state.gameTime;
  const darkness = computeNightDarkness(state);
  const lights = collectWorldLights(state, effectivePowered, safeTime, false);
  let warmLightCount = 0;
  let maxPoolRadiusPx = 0;
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    if (l.warm) warmLightCount++;
    if (Number.isFinite(l.r) && l.r > maxPoolRadiusPx) maxPoolRadiusPx = l.r;
  }
  const readabilityFloor = Number((1 - darkness).toFixed(3));
  const maxPoolRadiusTiles = Number((maxPoolRadiusPx / TILE_SIZE).toFixed(2));
  const hasCampLegibility =
    readabilityFloor >= 0.4 && (darkness <= 0.1 || warmLightCount > 0 || lights.length > 0);
  return {
    darkness,
    readabilityFloor,
    lightCount: lights.length,
    warmLightCount,
    maxPoolRadiusTiles,
    hasCampLegibility,
  };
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
  const clampedDarkness = Math.min(0.58, darkness);
  const lights = collectWorldLights(state, powered, animTime, reducedMotion);

  const lc = getLightCanvas(width, height);
  if (lc) {
    const { canvas, ctx: lctx, w: lw, h: lh } = lc;
    lctx.clearRect(0, 0, lw, lh);

    // 1. Deep readable midnight navy #0C1726 fill at controlled alpha (max 0.58)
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
  const key = `${state.colonyId ?? 'default'}:${state.mapSeed ?? 0}:${state.gridVersion ?? 0}:${state.width}x${state.height}`;

  if (
    minimapCache &&
    minimapCache.docRef === document &&
    minimapCache.key === key &&
    minimapCache.tilesRef === state.tiles &&
    minimapCache.width === cw &&
    minimapCache.height === ch
  ) {
    return minimapCache.canvas;
  }

  if (!minimapCache || minimapCache.docRef !== document) {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    minimapCache = { canvas, ctx, docRef: document, key: '', tilesRef: state.tiles, width: cw, height: ch };
  } else if (minimapCache.width !== cw || minimapCache.height !== ch) {
    minimapCache.canvas.width = cw;
    minimapCache.canvas.height = ch;
    minimapCache.width = cw;
    minimapCache.height = ch;
  }

  const geyserSet = new Set<number>();
  const geyserList = getSteamGeysers(state);
  for (let i = 0; i < geyserList.length; i++) {
    const g = geyserList[i];
    if (g && Number.isFinite(g.x) && Number.isFinite(g.y)) {
      geyserSet.add(g.y * state.width + g.x);
    }
  }

  const mctx = minimapCache.ctx;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.width; x++) {
      const t = row[x];
      if (t.structure) {
        const st = t.structure.type;
        const stStr = String(st);
        if (isShipModuleType(stStr)) mctx.fillStyle = '#22d3ee';
        else if (isStructureBrokenDown(t.structure)) mctx.fillStyle = '#f97316';
        else if (isWave26ProductionStructure(stStr)) {
          mctx.fillStyle =
            stStr === 'multi_analyzer'
              ? '#22d3ee'
              : stStr === 'machining_table'
                ? '#60a5fa'
                : stStr === 'tool_cabinet'
                  ? '#ef4444'
                  : '#cbd5e1';
        } else if (isWave27ProductionStructure(stStr)) {
          mctx.fillStyle =
            stStr === 'butcher_table'
              ? '#b45309'
              : stStr === 'nutrient_paste'
                ? '#10b981'
                : stStr === 'brewery'
                  ? '#d97706'
                  : stStr === 'hydroponics_basin'
                    ? '#06b6d4'
                    : stStr === 'biofuel_refinery'
                      ? '#f59e0b'
                      : '#38bdf8';
        } else if (isWave28ProductionStructure(stStr)) {
          mctx.fillStyle =
            stStr === 'electric_smelter'
              ? '#ea580c'
              : stStr === 'deep_drill'
                ? '#eab308'
                : stStr === 'drug_lab'
                  ? '#10b981'
                  : stStr === 'art_bench'
                    ? '#e2e8f0'
                    : '#fde047';
        } else if (isWave29PowerStructure(stStr)) {
          mctx.fillStyle =
            stStr === 'wood_generator'
              ? '#b45309'
              : stStr === 'chemfuel_generator'
                ? '#f59e0b'
                : stStr === 'wind_turbine'
                  ? '#cbd5e1'
                  : stStr === 'watermill_generator'
                    ? '#0284c7'
                    : stStr === 'geothermal_generator'
                      ? '#14b8a6'
                      : stStr === 'vanometric_cell'
                        ? '#38bdf8'
                        : t.structure.switchOff
                          ? '#d97706'
                          : '#10b981';
        }
        else if (st === 'turret' || st === 'mortar') mctx.fillStyle = '#38bdf8';
        else if (st === 'campfire' || st === 'torch' || st === 'lamp') mctx.fillStyle = '#f5a642';
        else mctx.fillStyle = '#e2e8f0';
      } else if (geyserSet.has(y * state.width + x)) {
        mctx.fillStyle = '#67e8f9';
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

  // First Light home camp diamond marker, shortcut trail & landmarks on minimap
  const fl = state.firstLight?.enabled ? state.firstLight : null;
  if (fl) {
    if (fl.shortcutTiles && fl.shortcutTiles.length > 0) {
      ctx.fillStyle = 'rgba(232, 173, 85, 0.55)';
      for (let i = 0; i < fl.shortcutTiles.length; i++) {
        const st = fl.shortcutTiles[i];
        ctx.fillRect(mx + st.x * sx, my + st.y * sy, Math.max(1.5, sx), Math.max(1.5, sy));
      }
    }
    if (fl.lampPlaced && fl.lampX !== undefined && fl.lampY !== undefined) {
      const lx = mx + (fl.lampX + 0.5) * sx;
      const ly = my + (fl.lampY + 0.5) * sy;
      ctx.fillStyle = fl.campBannerColor || '#E8AD55';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 3.6);
      ctx.lineTo(lx + 3.4, ly);
      ctx.lineTo(lx, ly + 3.6);
      ctx.lineTo(lx - 3.4, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (fl.secondLampX !== undefined && fl.secondLampY !== undefined) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(mx + (fl.secondLampX + 0.5) * sx, my + (fl.secondLampY + 0.5) * sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (
      fl.signalEdgeX !== undefined &&
      fl.signalEdgeY !== undefined &&
      (fl.stage === 'signal_reply' || fl.stage === 'stranger_choice')
    ) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(
        mx + (fl.signalEdgeX + 0.5) * sx,
        my + (fl.signalEdgeY + 0.5) * sy,
        2.3,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    if (fl.stage === 'aftermath_open' && fl.riverLeadAction !== 'found' && fl.riverLeadPos) {
      ctx.fillStyle = '#fcd34d';
      ctx.beginPath();
      ctx.arc(
        mx + (fl.riverLeadPos.x + 0.5) * sx,
        my + (fl.riverLeadPos.y + 0.5) * sy,
        2,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Early Story Prototypes markers on minimap (Off-Beat River Signal)
  const spSig = state.storyPrototypes?.offBeatSignal;
  if (
    spSig &&
    (spSig.stage === 'heard' || spSig.stage === 'watching_dawn' || spSig.stage === 'scouting')
  ) {
    const ox = mx + (spSig.sourceX + 0.5) * sx;
    const oy = my + (spSig.sourceY + 0.5) * sy;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(ox, oy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wave 29: Live untapped Steam Geyser thermal pips on minimap
  const minimapGeysers = getSteamGeysers(state);
  if (minimapGeysers.length > 0) {
    for (let i = 0; i < minimapGeysers.length; i++) {
      const g = minimapGeysers[i];
      if (state.tiles?.[g.y]?.[g.x]?.structure) continue;
      const gx = mx + (g.x + 0.5) * sx;
      const gy = my + (g.y + 0.5) * sy;
      ctx.fillStyle = '#0e7490';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(gx, gy, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Live broken-down electric machine alerts on minimap
  const structBuckets = getColonyIndex(state).structureTiles as Record<string, Tile[] | undefined>;
  for (const key in structBuckets) {
    const list = structBuckets[key];
    if (!list || list.length === 0) continue;
    for (let i = 0; i < list.length; i++) {
      const bt = list[i];
      if (!isStructureBrokenDown(bt.structure)) continue;
      ctx.fillStyle = '#f97316';
      ctx.fillRect(mx + bt.x * sx, my + bt.y * sy, Math.max(2.2, sx), Math.max(2.2, sy));
    }
  }

  // Live livestock herd dots on minimap (read-only, capped <= 14)
  const rawAnimals = state.animalHusbandry?.animals;
  if (Array.isArray(rawAnimals) && rawAnimals.length > 0) {
    let drawnLivestock = 0;
    for (let i = 0; i < rawAnimals.length && drawnLivestock < MAX_VISIBLE_LIVESTOCK; i++) {
      const a = rawAnimals[i];
      if (!a || a.dead || a.kind === 'pet' || !isVisibleLivestockSpecies(a.species)) continue;
      if (typeof a.health === 'number' && a.health <= 0) continue;
      const ax = Number.isFinite(a.x) ? a.x + 0.5 : (state.landing?.x ?? state.width / 2);
      const ay = Number.isFinite(a.y) ? a.y + 0.5 : (state.landing?.y ?? state.height / 2);
      ctx.fillStyle = a.species === 'muffalo' ? '#93c5fd' : '#fde68a';
      ctx.beginPath();
      ctx.arc(mx + ax * sx, my + ay * sy, 1.6, 0, Math.PI * 2);
      ctx.fill();
      drawnLivestock++;
    }
  }

  // Live pawn dots
  for (const p of state.pawns) {
    if (p.dead || !isAtCamp(p)) continue;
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

const WOOD_LOG_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-10, 0],
  [-10, -5],
  [-7, -9],
];
const STEEL_BAR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-10, 1],
  [-8, -4],
  [-6, -9],
];
const SILVER_COIN_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-4, 1],
  [4, 2],
  [0, -4],
];

// ============================================================================
// First Light 30-Minute Prototype — 2.5D World Storytelling Visuals (Beats 2-5)
// ============================================================================

function drawPortableEmergencyLampBody(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  animTime: number,
  reducedMotion: boolean,
  isGhost: boolean,
  validGhost = true
) {
  const glowPulse = reducedMotion ? 1 : 0.92 + Math.sin(animTime * 4.5) * 0.08;
  const blocked = isGhost && !validGhost;

  ctx.save();
  if (isGhost) {
    ctx.globalAlpha = 0.84;
  }

  // Grounded soft tripod shadow
  ctx.fillStyle = 'rgba(11, 17, 20, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + 12.5, 11, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Three splayed forged-iron tripod legs with brass foot caps
  ctx.strokeStyle = blocked ? '#7f1d1d' : '#1e293b';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx - 8.5, cy + 11.5);
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx + 8.5, cy + 11.5);
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx, cy + 13);
  ctx.stroke();

  ctx.strokeStyle = blocked ? '#ef4444' : '#64748b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx - 8.2, cy + 11);
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx + 8.2, cy + 11);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Brass tripod collar & central lantern stanchion
  ctx.fillStyle = blocked ? '#dc2626' : '#b48a46';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(cx - 2.6, cy - 3.5, 5.2, 6, 1.5);
  ctx.fill();
  ctx.stroke();

  // Soft warm glow behind the amber glass globe
  const globeY = cy - 9.5;
  const haloR = (isGhost ? 14 : 18) * glowPulse;
  const halo = ctx.createRadialGradient(cx, globeY, 1.5, cx, globeY, haloR);
  if (blocked) {
    halo.addColorStop(0, 'rgba(248, 113, 113, 0.55)');
    halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
  } else {
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    halo.addColorStop(0.5, 'rgba(245, 166, 66, 0.28)');
    halo.addColorStop(1, 'rgba(245, 166, 66, 0)');
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, globeY, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Warm amber beacon glass globe
  ctx.fillStyle = blocked ? '#fca5a5' : '#f59e0b';
  ctx.strokeStyle = blocked ? '#991b1b' : '#451a03';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(cx - 5.2, globeY - 5.2, 10.4, 10.4, 4.2);
  ctx.fill();
  ctx.stroke();

  // Bright warm filament core + specular glass highlight
  ctx.fillStyle = blocked ? '#fee2e2' : '#fef08a';
  ctx.beginPath();
  ctx.arc(cx, globeY, 3.1 * glowPulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 1.5, globeY - 1.6, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Protective vertical iron cage bars & vented frontier hood
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 4.8, globeY - 4.5);
  ctx.lineTo(cx - 4.8, globeY + 4.8);
  ctx.moveTo(cx + 4.8, globeY - 4.5);
  ctx.lineTo(cx + 4.8, globeY + 4.8);
  ctx.stroke();

  // Top vented weather cap + brass carry bail ring
  ctx.fillStyle = blocked ? '#991b1b' : '#1e293b';
  ctx.beginPath();
  ctx.moveTo(cx - 7.5, globeY - 4.6);
  ctx.lineTo(cx, globeY - 9.2);
  ctx.lineTo(cx + 7.5, globeY - 4.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = blocked ? '#f87171' : '#d4a353';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.strokeStyle = blocked ? '#fca5a5' : '#e8ad55';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(cx, globeY - 10.5, 2.3, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function renderLampGhostPreview(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tx: number,
  ty: number,
  animTime: number,
  reducedMotion: boolean
) {
  const clampedX = Math.max(0, Math.min(state.width - 1, tx));
  const clampedY = Math.max(0, Math.min(state.height - 1, ty));
  const valid = isTileValidForTool(state, clampedX, clampedY, { category: 'lamp' });
  const px = clampedX * TILE_SIZE;
  const py = clampedY * TILE_SIZE;
  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;
  const radiusPx = 4.5 * TILE_SIZE;

  ctx.save();

  // Soft golden translucent light-radius preview circle (~4.5 tiles)
  const radGrad = ctx.createRadialGradient(cx, cy, TILE_SIZE * 0.3, cx, cy, radiusPx);
  if (valid) {
    radGrad.addColorStop(0, 'rgba(253, 224, 71, 0.22)');
    radGrad.addColorStop(0.55, 'rgba(245, 166, 66, 0.11)');
    radGrad.addColorStop(0.88, 'rgba(245, 166, 66, 0.05)');
    radGrad.addColorStop(1, 'rgba(245, 166, 66, 0)');
  } else {
    radGrad.addColorStop(0, 'rgba(239, 68, 68, 0.18)');
    radGrad.addColorStop(0.7, 'rgba(239, 68, 68, 0.07)');
    radGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  }
  ctx.fillStyle = radGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
  ctx.fill();

  // Crisp perimeter light-radius ring
  ctx.strokeStyle = valid ? 'rgba(253, 224, 71, 0.72)' : 'rgba(248, 113, 113, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tile footprint frame
  ctx.fillStyle = valid ? 'rgba(245, 166, 66, 0.2)' : 'rgba(239, 68, 68, 0.26)';
  ctx.strokeStyle = valid ? '#fde047' : '#ef4444';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 5);
  ctx.fill();
  ctx.stroke();

  // Portable Emergency Lamp ghost silhouette
  drawPortableEmergencyLampBody(ctx, cx, cy, animTime, reducedMotion, true, valid);

  // Compact floating placement pill above tile
  const label = valid ? 'Lamp · 4.5t light' : 'Blocked';
  ctx.font = 'bold 10px Inter, sans-serif';
  const tw = ctx.measureText(label).width + 14;
  const bx = cx - tw / 2;
  const by = py - 24;
  ctx.fillStyle = 'rgba(12, 23, 38, 0.92)';
  ctx.strokeStyle = valid ? '#f5a642' : '#ef4444';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw, 16.5, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = valid ? '#fef3c7' : '#fca5a5';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, by + 11.5);

  ctx.restore();
}

function drawFirstLightGroundOverlays(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  fl: FirstLightState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
) {
  // Beat 5: Lantern-Marked Shortcut Trail (compacted amber-gravel path stones + occasional trail cairn stakes)
  const shortcut = fl.shortcutTiles;
  if (shortcut && shortcut.length > 0) {
    ctx.save();
    for (let i = 0; i < shortcut.length; i++) {
      const pt = shortcut[i];
      if (pt.x < minX - 1 || pt.x > maxX + 1 || pt.y < minY - 1 || pt.y > maxY + 1) {
        continue;
      }
      if (pt.y < 0 || pt.y >= state.height || pt.x < 0 || pt.x >= state.width) continue;
      const tile = state.tiles[pt.y][pt.x];
      const px = pt.x * TILE_SIZE;
      const py = pt.y * TILE_SIZE;
      const cx = px + TILE_SIZE * 0.5;
      const cy = py + TILE_SIZE * 0.5;
      const h = tileHash(pt.x * 3 + 5, pt.y * 5 + 11);
      const h2 = tileHash(pt.x * 7 + 19, pt.y * 3 + 23);

      // Smooth gravel bridge connector toward next adjacent tile on the trail
      if (i + 1 < shortcut.length) {
        const nxt = shortcut[i + 1];
        const dx = nxt.x - pt.x;
        const dy = nxt.y - pt.y;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
          ctx.fillStyle = 'rgba(182, 138, 78, 0.34)';
          ctx.beginPath();
          ctx.ellipse(
            cx + dx * TILE_SIZE * 0.5,
            cy + dy * TILE_SIZE * 0.5,
            dx !== 0 ? 15 : 11,
            dy !== 0 ? 15 : 11,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }

      if (tile.terrain === 'water') {
        // Wooden stepping-stone ford markers on shallow water
        ctx.fillStyle = '#92623a';
        ctx.strokeStyle = '#452610';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx - 10, cy - 4.5, 20, 9, 3);
        ctx.fill();
        ctx.stroke();
      } else {
        // Outer trodden earth lip
        ctx.fillStyle = 'rgba(128, 92, 48, 0.34)';
        ctx.beginPath();
        ctx.ellipse(
          cx + (h - 0.5) * 3,
          cy + (h2 - 0.5) * 3,
          15.5,
          12.5,
          h * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Warm compacted amber-gravel path core
        ctx.fillStyle = 'rgba(214, 172, 108, 0.52)';
        ctx.beginPath();
        ctx.ellipse(
          cx + (h2 - 0.5) * 2.5,
          cy + (h - 0.5) * 2.5,
          12.2,
          9.4,
          h2 * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Crisp scattered amber-ochre gravel stones
        if (!lowPerf) {
          ctx.fillStyle = '#e7cfa0';
          ctx.beginPath();
          ctx.ellipse(cx - 5.5 + h * 4, cy - 2.5 + h2 * 3, 2.4, 1.5, h, 0, Math.PI * 2);
          ctx.ellipse(cx + 5.2 - h2 * 3, cy + 3.2 - h * 2, 2.1, 1.4, -h2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#a87d48';
          ctx.beginPath();
          ctx.arc(cx + 1.5, cy - 4.2 + h * 3, 1.4, 0, Math.PI * 2);
          ctx.arc(cx - 2.2, cy + 4.8 - h2 * 2, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Occasional tiny frontier trail cairn stake along the path edge
      if (i % 3 === 1 && !tile.structure && tile.terrain !== 'water') {
        const side = i % 2 === 0 ? 1 : -1;
        const sx = cx + side * 12.5;
        const sy = cy - 4;
        // Tiny stacked pebble cairn base
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.ellipse(sx + 0.8, sy + 4.2, 4.2, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94897d';
        ctx.beginPath();
        ctx.ellipse(sx, sy + 3.4, 3.4, 1.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b5aaa0';
        ctx.beginPath();
        ctx.ellipse(sx - 0.3, sy + 1.6, 2.2, 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        // Slender wooden trail stake + warm amber cloth ribbon
        ctx.strokeStyle = '#5c3415';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx + 1.2, sy + 3);
        ctx.lineTo(sx + 1.6, sy - 6.5);
        ctx.stroke();
        ctx.fillStyle = '#f5a642';
        ctx.beginPath();
        ctx.moveTo(sx + 1.8, sy - 5.8);
        ctx.lineTo(sx + 6.4, sy - 4.6);
        ctx.lineTo(sx + 1.8, sy - 3.2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Beat 2: Subtle pulsing amber terrain-suggestion rings before the lamp is placed
  if (fl.stage === 'lamp_setup' && !fl.lampPlaced && fl.suggestedSpots && fl.suggestedSpots.length > 0) {
    const pulse = reducedMotion ? 0.5 : Math.sin(animTime * 3.1) * 0.5 + 0.5;
    ctx.save();
    for (let i = 0; i < fl.suggestedSpots.length; i++) {
      const spot = fl.suggestedSpots[i];
      if (spot.x < minX - 2 || spot.x > maxX + 2 || spot.y < minY - 2 || spot.y > maxY + 2) {
        continue;
      }
      const cx = (spot.x + 0.5) * TILE_SIZE;
      const cy = (spot.y + 0.5) * TILE_SIZE;
      const outerR = 17.5 + pulse * 4.2;

      // Soft warm amber ground pool
      ctx.fillStyle = `rgba(245, 166, 66, ${(0.12 + pulse * 0.08).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fill();

      // Pulsing outer golden ring
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.52 + pulse * 0.34).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // Inner dashed guide circle
      ctx.strokeStyle = 'rgba(245, 166, 66, 0.78)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny warm center marker pip
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFirstLightWorldProps(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  fl: FirstLightState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  darkness: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
) {
  // Beat 1 fallback: Gleaming silver wrench on ground if not yet held by Rex & unresolved
  if (
    fl.stage === 'rex_wrench' &&
    !fl.rexHasWrench &&
    !fl.rexResolvedAt &&
    fl.wrenchX !== undefined &&
    fl.wrenchY !== undefined &&
    fl.wrenchX >= minX - 1 &&
    fl.wrenchX <= maxX + 1 &&
    fl.wrenchY >= minY - 1 &&
    fl.wrenchY <= maxY + 1
  ) {
    const wx = (fl.wrenchX + 0.5) * TILE_SIZE;
    const wy = (fl.wrenchY + 0.5) * TILE_SIZE;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(-0.4);
    ctx.fillStyle = 'rgba(11, 17, 20, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 9, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-6.5, -1.4, 13, 2.8, 1);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(6.8, 0, 3, 0.45, Math.PI * 2 - 0.45);
    ctx.lineTo(5.6, -1.1);
    ctx.lineTo(5.6, 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Beat 2: Placed Portable Emergency Lamp + Warm Halo + Waving Camp Pennant + Brass Nameplate
  if (
    fl.lampPlaced &&
    fl.lampX !== undefined &&
    fl.lampY !== undefined &&
    fl.lampX >= minX - 3 &&
    fl.lampX <= maxX + 3 &&
    fl.lampY >= minY - 3 &&
    fl.lampY <= maxY + 3
  ) {
    const cx = (fl.lampX + 0.5) * TILE_SIZE;
    const cy = (fl.lampY + 0.5) * TILE_SIZE;

    // Warm radial ground halo right beneath the emergency lamp
    const groundR = 34 + darkness * 24;
    const groundGrad = ctx.createRadialGradient(cx, cy + 4, 3, cx, cy + 4, groundR);
    groundGrad.addColorStop(0, `rgba(253, 224, 71, ${(0.24 + darkness * 0.16).toFixed(3)})`);
    groundGrad.addColorStop(0.52, `rgba(245, 166, 66, ${(0.12 + darkness * 0.1).toFixed(3)})`);
    groundGrad.addColorStop(1, 'rgba(245, 166, 66, 0)');
    ctx.fillStyle = groundGrad;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, groundR, 0, Math.PI * 2);
    ctx.fill();

    // Handcrafted 2.5D frontier tripod Emergency Beacon Lamp
    drawPortableEmergencyLampBody(ctx, cx, cy, animTime, reducedMotion, false, true);

    // Camp Pennant Flag planted cleanly beside the lamp post
    const bannerColor = fl.campBannerColor || '#E8AD55';
    const poleX = cx + 12.5;
    const poleBaseY = cy + 10.5;
    const poleTopY = cy - 15.5;

    ctx.save();
    // Pennant ground shadow
    ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
    ctx.beginPath();
    ctx.ellipse(poleX + 2.5, poleBaseY + 1.5, 4.5, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Timber & iron pennant staff + brass finial
    ctx.strokeStyle = '#3b1f0b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(poleX, poleBaseY);
    ctx.lineTo(poleX, poleTopY);
    ctx.stroke();
    ctx.strokeStyle = '#925e32';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(poleX - 0.3, poleBaseY);
    ctx.lineTo(poleX - 0.3, poleTopY);
    ctx.stroke();

    ctx.fillStyle = '#e8ad55';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(poleX, poleTopY - 1.2, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gently waving triangular cloth pennant (static graceful drape when reducedMotion)
    const wave1 = reducedMotion ? 0.6 : Math.sin(animTime * 3.3) * 2.2;
    const wave2 = reducedMotion ? -0.4 : Math.cos(animTime * 3.3 + 1.1) * 2.6;
    ctx.fillStyle = bannerColor;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(poleX + 0.8, poleTopY + 1);
    ctx.quadraticCurveTo(poleX + 8.5, poleTopY + 0.5 + wave1, poleX + 16.5, poleTopY + 4.8 + wave2);
    ctx.quadraticCurveTo(poleX + 8.5, poleTopY + 9.2 + wave1 * 0.75, poleX + 0.8, poleTopY + 10.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle frontier pale-gold trim stitch along the pennant center
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.52)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(poleX + 2.5, poleTopY + 5.5);
    ctx.quadraticCurveTo(poleX + 8.5, poleTopY + 4.8 + wave1 * 0.85, poleX + 13.5, poleTopY + 5.1 + wave2 * 0.8);
    ctx.stroke();
    ctx.restore();

    // Clean subtle brass nameplate tag beneath the lamp when campLabel is set
    if (fl.campLabel && fl.campLabel.trim().length > 0) {
      const rawName = fl.campLabel.trim();
      const label = rawName.length > 20 ? rawName.slice(0, 19) + '…' : rawName;
      ctx.save();
      ctx.font = 'bold 8.5px Inter, sans-serif';
      const nw = Math.max(30, ctx.measureText(label).width + 12);
      const nh = 13;
      const nx = cx - nw / 2;
      const ny = cy + 16.5;

      ctx.fillStyle = 'rgba(12, 23, 38, 0.88)';
      ctx.strokeStyle = '#d4a353';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, 3.5);
      ctx.fill();
      ctx.stroke();

      // Tiny corner brass rivets
      ctx.fillStyle = '#e8ad55';
      ctx.fillRect(nx + 2, ny + nh / 2 - 0.7, 1.4, 1.4);
      ctx.fillRect(nx + nw - 3.4, ny + nh / 2 - 0.7, 1.4, 1.4);

      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, ny + 9.4);
      ctx.restore();
    }
  }

  // Beat 5: Second Crossroads Lantern (handcrafted wooden-post frontier lantern with warm flame)
  if (
    fl.secondLampX !== undefined &&
    fl.secondLampY !== undefined &&
    fl.secondLampX >= minX - 2 &&
    fl.secondLampX <= maxX + 2 &&
    fl.secondLampY >= minY - 2 &&
    fl.secondLampY <= maxY + 2
  ) {
    const cx = (fl.secondLampX + 0.5) * TILE_SIZE;
    const cy = (fl.secondLampY + 0.5) * TILE_SIZE;
    const flick = reducedMotion ? 0 : Math.sin(animTime * 9.5 + fl.secondLampX) * 0.9;
    const sway = reducedMotion ? 0 : Math.sin(animTime * 2.4) * 0.7;

    ctx.save();
    // Warm radial amber ground pool
    const groundR = 28 + darkness * 18;
    const grad = ctx.createRadialGradient(cx + 3, cy + 4, 2, cx + 3, cy + 4, groundR);
    grad.addColorStop(0, `rgba(253, 224, 71, ${(0.22 + darkness * 0.14).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(245, 166, 66, ${(0.1 + darkness * 0.08).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 166, 66, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 4, groundR, 0, Math.PI * 2);
    ctx.fill();

    // Grounded post shadow
    ctx.fillStyle = 'rgba(11, 17, 20, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 8.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sturdy carved timber crossroads post + top iron-bracket arm
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#3b1f0b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(cx - 5.2, cy - 13, 4.4, 25, 1.5);
    ctx.fill();
    ctx.stroke();

    // Angled wooden cross-arm + brace
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.roundRect(cx - 5.5, cy - 14.2, 14.5, 3.2, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#5c2d0c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 1.2, cy - 7);
    ctx.lineTo(cx + 4.2, cy - 11.2);
    ctx.stroke();

    // Hanging iron frontier lantern box & warm dancing flame
    const lx = cx + 6.5 + sway;
    const ly = cy - 5.5;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + 6.5, cy - 11);
    ctx.lineTo(lx, ly - 4.5);
    ctx.stroke();

    // Lantern glow
    ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
    ctx.beginPath();
    ctx.arc(lx, ly, 10.5 + flick * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Iron frame & amber glass housing
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(lx - 3.6, ly - 4, 7.2, 8, 2);
    ctx.fill();
    ctx.stroke();
    // Lantern roof cap
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(lx - 4.8, ly - 3.8);
    ctx.lineTo(lx, ly - 6.8);
    ctx.lineTo(lx + 4.8, ly - 3.8);
    ctx.closePath();
    ctx.fill();
    // Inner golden flame
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(lx + flick * 0.25, ly + 0.3, 1.8, 2.7 + Math.abs(flick) * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Beat 3: Distant Answering Lantern nestled at the tree edge
  if (
    fl.signalEdgeX !== undefined &&
    fl.signalEdgeY !== undefined &&
    (fl.stage === 'signal_reply' || fl.stage === 'stranger_choice') &&
    fl.signalEdgeX >= minX - 2 &&
    fl.signalEdgeX <= maxX + 2 &&
    fl.signalEdgeY >= minY - 2 &&
    fl.signalEdgeY <= maxY + 2
  ) {
    const sx = (fl.signalEdgeX + 0.5) * TILE_SIZE;
    const sy = (fl.signalEdgeY + 0.5) * TILE_SIZE;
    const breathe = reducedMotion ? 1 : 0.9 + Math.sin(animTime * 3.8) * 0.1;

    ctx.save();
    const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 24 * breathe);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
    glow.addColorStop(0.45, 'rgba(245, 166, 66, 0.22)');
    glow.addColorStop(1, 'rgba(245, 166, 66, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 24 * breathe, 0, Math.PI * 2);
    ctx.fill();

    // Small nestled hand-lantern housing in the treeline
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(sx - 3.6, sy - 4.6, 7.2, 8.8, 2.2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(sx, sy - 0.2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Beat 5: Drifting River Signal Lantern (aftermath_open) + optional Marked Pennant
  if (
    fl.stage === 'aftermath_open' && fl.riverLeadAction !== 'found' &&
    fl.riverLeadPos &&
    fl.riverLeadPos.x >= minX - 2 &&
    fl.riverLeadPos.x <= maxX + 2 &&
    fl.riverLeadPos.y >= minY - 2 &&
    fl.riverLeadPos.y <= maxY + 2
  ) {
    const baseX = (fl.riverLeadPos.x + 0.5) * TILE_SIZE;
    const baseY = (fl.riverLeadPos.y + 0.5) * TILE_SIZE;
    const bobY = reducedMotion ? 0 : Math.sin(animTime * 1.9) * 2.4;
    const driftX = reducedMotion ? 0 : Math.cos(animTime * 1.1) * 1.8;
    const rx = baseX + driftX;
    const ry = baseY + bobY;

    ctx.save();
    // Soft water reflection shimmer & concentric water ripples
    const ripple = reducedMotion ? 0.5 : (animTime * 0.45) % 1;
    if (!lowPerf) {
      ctx.strokeStyle = `rgba(224, 242, 254, ${(0.38 * (1 - ripple)).toFixed(2)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(rx, ry + 4.5, 8 + ripple * 11, 3.8 + ripple * 5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const waterGlow = ctx.createRadialGradient(rx, ry + 2, 1.5, rx, ry + 2, 22);
    waterGlow.addColorStop(0, 'rgba(253, 224, 71, 0.36)');
    waterGlow.addColorStop(0.55, 'rgba(245, 166, 66, 0.14)');
    waterGlow.addColorStop(1, 'rgba(245, 166, 66, 0)');
    ctx.fillStyle = waterGlow;
    ctx.beginPath();
    ctx.arc(rx, ry + 2, 22, 0, Math.PI * 2);
    ctx.fill();

    // Miniature floating cedar raft base
    ctx.fillStyle = '#6b3e1f';
    ctx.strokeStyle = '#291508';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(rx, ry + 3.8, 6.8, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing floating warm paper/amber lantern
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(rx - 3.6, ry - 4.4, 7.2, 7.8, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(rx, ry - 0.6, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Tiny pennant marker stake if player marked the river lead
    if (fl.riverLeadAction === 'marked') {
      const mx = baseX + 14;
      const my = baseY - 2;
      const bannerColor = fl.campBannerColor || '#E8AD55';
      const wave = reducedMotion ? 0 : Math.sin(animTime * 3.5) * 1.4;
      ctx.strokeStyle = '#3b1f0b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(mx, my + 7);
      ctx.lineTo(mx, my - 11);
      ctx.stroke();
      ctx.fillStyle = bannerColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(mx + 0.6, my - 10.5);
      ctx.lineTo(mx + 10.5, my - 7.5 + wave);
      ctx.lineTo(mx + 0.6, my - 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSignalPulseRings(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  age: number,
  totalWindow: number,
  patternCount: 1 | 2 | 3,
  zoom: number,
  reducedMotion: boolean
) {
  ctx.save();
  if (reducedMotion) {
    // Calm, non-flashing steady concentric golden rings so reduced-motion players read the exact count safely
    const progress = Math.max(0, Math.min(1, age / totalWindow));
    const fade = Math.sin(progress * Math.PI);
    for (let i = 0; i < patternCount; i++) {
      const ringR = (16 + i * 15 + progress * 24) * Math.max(0.75, zoom);
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.78 * fade).toFixed(3)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Crisp count pip badge above the signal source
    const badge = `✦ ×${patternCount}`;
    ctx.font = 'bold 10px Inter, sans-serif';
    const bw = ctx.measureText(badge).width + 10;
    const by = sy - (26 + patternCount * 5) * Math.max(0.8, zoom);
    ctx.globalAlpha = Math.min(1, fade * 1.4);
    ctx.fillStyle = 'rgba(12, 23, 38, 0.9)';
    ctx.strokeStyle = '#f5a642';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(sx - bw / 2, by - 8, bw, 15, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.fillText(badge, sx, by + 3);
  } else {
    // Crisp rhythmic staggered golden signal rings matching exact count (1, 2, or 3)
    const spacing = totalWindow >= 3 ? 0.62 : 0.48;
    const pulseDur = totalWindow >= 3 ? 1.35 : 1.18;
    for (let i = 0; i < patternCount; i++) {
      const localAge = age - i * spacing;
      if (localAge < 0 || localAge > pulseDur) continue;
      const p = localAge / pulseDur;
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const alpha = (1 - p) * (p < 0.12 ? p / 0.12 : 1);
      const r = (10 + easeOut * 74) * Math.max(0.7, zoom);

      // Soft warm outer glow ring
      ctx.strokeStyle = `rgba(245, 166, 66, ${(alpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp golden signal wave
      ctx.strokeStyle = `rgba(253, 224, 71, ${(alpha * 0.94).toFixed(3)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Warm onset flare right at the lantern core
      if (p < 0.28) {
        const coreAlpha = (1 - p / 0.28) * 0.85;
        const coreR = (10 + (1 - p / 0.28) * 9) * Math.max(0.75, zoom);
        const flare = ctx.createRadialGradient(sx, sy, 1, sx, sy, coreR);
        flare.addColorStop(0, `rgba(255, 251, 235, ${coreAlpha.toFixed(3)})`);
        flare.addColorStop(0.55, `rgba(253, 224, 71, ${(coreAlpha * 0.55).toFixed(3)})`);
        flare.addColorStop(1, 'rgba(245, 166, 66, 0)');
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawFirstLightPostLightSignals(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  fl: FirstLightState,
  camera: Camera,
  showMinimap: boolean,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean,
  shakeX: number,
  shakeY: number
) {
  const zoom = camera.zoom;
  const cxView = width / 2;
  const cyView = height / 2;

  // Beat 2: Crisp terrain-suggestion labels (Sheltered / Lookout) projected cleanly above dusk/night
  if (fl.stage === 'lamp_setup' && !fl.lampPlaced && fl.suggestedSpots && fl.suggestedSpots.length > 0) {
    ctx.save();
    ctx.font = 'bold 9.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < fl.suggestedSpots.length; i++) {
      const spot = fl.suggestedSpots[i];
      const sx = ((spot.x + 0.5) * TILE_SIZE - camera.x) * zoom + cxView + shakeX;
      const sy = ((spot.y + 0.5) * TILE_SIZE - camera.y) * zoom + cyView + shakeY;
      if (sx < -60 || sx > width + 60 || sy < -40 || sy > height + 40) continue;

      const text = spot.label || (spot.id === 'sheltered' ? 'Sheltered' : 'Lookout');
      const bw = ctx.measureText(text).width + 12;
      const bh = 15;
      const by = sy - 22 * Math.max(0.85, zoom) - bh;

      ctx.fillStyle = 'rgba(12, 23, 38, 0.9)';
      ctx.strokeStyle = '#f5a642';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.roundRect(sx - bw / 2, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.fillText(text, sx, by + 10.6);
    }
    ctx.restore();
  }

  // Beat 2: Interactive Player Lamp Blink Ripples (within 2.4s of playerBlinkAt)
  if (
    fl.lampPlaced &&
    fl.lampX !== undefined &&
    fl.lampY !== undefined &&
    fl.playerBlinkAt !== undefined
  ) {
    const blinkAge = state.gameTime - fl.playerBlinkAt;
    if (blinkAge >= 0 && blinkAge <= 2.4) {
      const sx = ((fl.lampX + 0.5) * TILE_SIZE - camera.x) * zoom + cxView + shakeX;
      const sy = ((fl.lampY + 0.5) * TILE_SIZE - camera.y - 8) * zoom + cyView + shakeY;
      if (sx > -120 && sx < width + 120 && sy > -120 && sy < height + 120) {
        drawSignalPulseRings(
          ctx,
          sx,
          sy,
          blinkAge,
          2.4,
          fl.playerBlinkPattern ?? 1,
          zoom,
          reducedMotion
        );
      }
    }
  }

  // Beat 3: Distant Answering Light Across the Trees + Mirrored Blink + Off-Screen Golden Chevron
  if (
    fl.signalEdgeX !== undefined &&
    fl.signalEdgeY !== undefined &&
    (fl.stage === 'signal_reply' || fl.stage === 'stranger_choice')
  ) {
    const sx = ((fl.signalEdgeX + 0.5) * TILE_SIZE - camera.x) * zoom + cxView + shakeX;
    const sy = ((fl.signalEdgeY + 0.5) * TILE_SIZE - camera.y) * zoom + cyView + shakeY;
    const onScreen = sx >= 22 && sx <= width - 22 && sy >= 46 && sy <= height - 62;

    const replyAge = fl.replyBlinkAt !== undefined ? state.gameTime - fl.replyBlinkAt : -1;
    const replyActive = replyAge >= 0 && replyAge <= 3.2;
    const replyCount = fl.replyBlinkPattern ?? fl.playerBlinkPattern ?? 1;

    if (onScreen) {
      // Crisp luminous distant lantern glint piercing twilight trees
      const twinkle = reducedMotion ? 1 : 0.78 + Math.sin(animTime * 4.6) * 0.22;
      const starR = (replyActive ? 10.5 : 7.5) * twinkle * Math.max(0.85, Math.min(1.4, zoom));
      ctx.save();
      const glint = ctx.createRadialGradient(sx, sy, 1, sx, sy, starR * 2.4);
      glint.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
      glint.addColorStop(0.35, 'rgba(253, 224, 71, 0.65)');
      glint.addColorStop(1, 'rgba(245, 166, 66, 0)');
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(sx, sy, starR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      if (!lowPerf || replyActive) {
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.moveTo(sx, sy - starR);
        ctx.lineTo(sx + starR * 0.22, sy - starR * 0.22);
        ctx.lineTo(sx + starR, sy);
        ctx.lineTo(sx + starR * 0.22, sy + starR * 0.22);
        ctx.lineTo(sx, sy + starR);
        ctx.lineTo(sx - starR * 0.22, sy + starR * 0.22);
        ctx.lineTo(sx - starR, sy);
        ctx.lineTo(sx - starR * 0.22, sy - starR * 0.22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (replyActive) {
        drawSignalPulseRings(ctx, sx, sy, replyAge, 3.2, replyCount, zoom, reducedMotion);
      }
    } else if (replyAge >= 0 && replyAge <= 5.5) {
      // Subtle off-screen directional golden chevron "Signal ×N" on the viewport edge
      const padL = 44;
      const padR = 44;
      const padT = 68;
      const padB = 84;
      const halfSafeW = Math.max(20, width / 2 - padR);
      const halfSafeH = Math.max(20, (height - padT - padB) / 2);
      const centerY = padT + halfSafeH;

      const dx = sx - cxView;
      const dy = sy - centerY;
      const scaleX = dx !== 0 ? halfSafeW / Math.abs(dx) : Infinity;
      const scaleY = dy !== 0 ? halfSafeH / Math.abs(dy) : Infinity;
      const t = Math.min(scaleX, scaleY, 1);

      let ex = Math.max(padL, Math.min(width - padR, cxView + dx * t));
      let ey = Math.max(padT, Math.min(height - padB, centerY + dy * t));

      const minimap = showMinimap ? getMinimapRect(width, height) : null;
      if (minimap && ex > minimap.mx - 36 && ey > minimap.my - 26) {
        ey = Math.max(padT, minimap.my - 28);
      }

      const angle = Math.atan2(sy - ey, sx - ex);
      const label = `Signal ×${replyCount}`;
      const fadeOut = replyAge <= 3.2 ? 1 : Math.max(0, 1 - (replyAge - 3.2) / 2.3);
      const pulse = reducedMotion ? 1 : 0.88 + Math.sin(animTime * 5.2) * 0.12;

      ctx.save();
      ctx.globalAlpha = fadeOut * pulse;
      ctx.font = 'bold 10.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      const pillW = Math.max(66, ctx.measureText(label).width + 18);
      const pillH = 22;

      // Outward golden directional chevron pointer
      const tipX = ex + Math.cos(angle) * (pillW / 2 + 8);
      const tipY = ey + Math.sin(angle) * (pillH / 2 + 8);
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.rotate(angle);
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.5, -5.2);
      ctx.lineTo(-2.4, 0);
      ctx.lineTo(-4.5, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Warm twilight-navy pill with brass/gold rim
      ctx.fillStyle = 'rgba(15, 25, 40, 0.94)';
      ctx.strokeStyle = '#f5a642';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(ex - pillW / 2, ey - pillH / 2, pillW, pillH, 11);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.fillText(label, ex, ey + 3.8);
      ctx.restore();
    }
  }
}

// ============================================================================
// Early Story Prototypes World Visuals (Jacket on Empty Bed & Off-Beat River)
// ============================================================================

/**
 * Computes a 1-beat-delayed off-beat cadence bloom in [0, 1].
 * Cycle (3.2s = 4 beats of 0.8s):
 * - Beats 0–1 (0.0s–1.6s): double-pause quiet baseline
 * - Beats 2–3.5 (1.6s–2.95s): soft steady amber-cyan bloom
 * - Tail (2.95s–3.2s): quiet settle before next cycle
 * Under reducedMotion, returns a calm constant so nothing flashes.
 */
function computeOffBeatPulse(
  animTime: number,
  pulseAt: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 0.72;
  const cycle = 3.2;
  const elapsed = animTime - (Number.isFinite(pulseAt) ? pulseAt : 0);
  const phase = ((elapsed % cycle) + cycle) % cycle;
  if (phase < 1.6 || phase > 2.95) return 0;
  const u = (phase - 1.6) / 1.35;
  return Math.pow(Math.sin(u * Math.PI), 0.78);
}

/**
 * Draws a folded frontier jacket/cloth marker either neatly across an empty bed
 * (`on_bed`) or draped respectfully over a nearby chair/post (`on_chair`).
 */
function drawFoldedFrontierJacket(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  clothColor: string,
  variant: 'on_bed' | 'on_chair',
  hasExistingStructure: boolean
) {
  const fill = clothColor || '#b86c25';
  ctx.save();

  if (variant === 'on_bed') {
    const jx = px + 9.5;
    const jy = py + 17.5;
    const jw = 21;
    const jh = 13.5;

    // Soft grounded shadow over the quilt
    ctx.fillStyle = 'rgba(11, 17, 20, 0.36)';
    ctx.beginPath();
    ctx.roundRect(jx + 1.2, jy + 1.8, jw, jh, 3.2);
    ctx.fill();

    // Main folded frontier jacket body
    ctx.fillStyle = fill;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(jx, jy, jw, jh, 3);
    ctx.fill();
    ctx.stroke();

    // Upper folded sleeve/shoulder band highlight
    ctx.fillStyle = 'rgba(255, 248, 231, 0.18)';
    ctx.beginPath();
    ctx.roundRect(jx + 1.5, jy + 1.2, jw - 3, 4.6, 1.8);
    ctx.fill();

    // Folded collar V-lapel accent + warm shearling inner peek
    const midX = jx + jw * 0.5;
    ctx.fillStyle = '#f1ede2';
    ctx.beginPath();
    ctx.moveTo(midX - 3.6, jy + 0.6);
    ctx.lineTo(midX + 3.6, jy + 0.6);
    ctx.lineTo(midX, jy + 5.2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(midX - 5.2, jy + 1);
    ctx.lineTo(midX - 1.4, jy + 5.6);
    ctx.lineTo(midX, jy + 4.4);
    ctx.lineTo(midX + 1.4, jy + 5.6);
    ctx.lineTo(midX + 5.2, jy + 1);
    ctx.stroke();

    // Subtle horizontal fold crease line + highlight
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(jx + 2.2, jy + 8.6);
    ctx.lineTo(jx + jw - 2.2, jy + 8.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(jx + 2.4, jy + 9.6);
    ctx.lineTo(jx + jw - 2.4, jy + 9.6);
    ctx.stroke();

    // Tiny brass frontier coat button accent
    ctx.fillStyle = '#e8ad55';
    ctx.beginPath();
    ctx.arc(midX, jy + 6.9, 1.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Draped respectfully over a nearby chair/post
    const cx = px + TILE_SIZE * 0.5;
    const cy = py + TILE_SIZE * 0.5;

    // If the tile has no furniture structure, draw a grounded wooden chair/post frame beneath the jacket
    if (!hasExistingStructure) {
      ctx.fillStyle = 'rgba(11, 17, 20, 0.3)';
      ctx.beginPath();
      ctx.ellipse(cx + 1, cy + 9.5, 10.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Simple wooden stool/chair rails & backrest posts
      ctx.fillStyle = '#6b3e1b';
      ctx.strokeStyle = '#1e1208';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx - 8.5, cy + 1.5, 17, 7.5, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8d5324';
      ctx.fillRect(cx - 8, cy - 8.5, 2.6, 11);
      ctx.fillRect(cx + 5.4, cy - 8.5, 2.6, 11);
      ctx.fillRect(cx - 8, cy - 8.5, 16, 3.2);
    }

    // Soft drop shadow for draped jacket
    ctx.fillStyle = 'rgba(11, 17, 20, 0.34)';
    ctx.beginPath();
    ctx.roundRect(cx - 8.5, cy - 5.5, 18.5, 14, 3.5);
    ctx.fill();

    // Draped jacket body curving over the chair back/post
    ctx.fillStyle = fill;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx - 8.5, cy - 6.8);
    ctx.quadraticCurveTo(cx, cy - 9.4, cx + 8.5, cy - 6.8);
    ctx.lineTo(cx + 9.2, cy + 5.5);
    ctx.quadraticCurveTo(cx + 4, cy + 7.2, cx, cy + 5.6);
    ctx.quadraticCurveTo(cx - 4, cy + 7.2, cx - 9.2, cy + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft draped shoulder highlight & collar lapel accent
    ctx.fillStyle = 'rgba(255, 248, 231, 0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 5.5, 6.8, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f1ede2';
    ctx.beginPath();
    ctx.moveTo(cx - 3.2, cy - 7.4);
    ctx.lineTo(cx + 3.2, cy - 7.4);
    ctx.lineTo(cx, cy - 3.2);
    ctx.closePath();
    ctx.fill();

    // Vertical drape fold lines + brass button
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, cy - 3.5);
    ctx.lineTo(cx - 4.2, cy + 4.8);
    ctx.moveTo(cx + 3.6, cy - 3.5);
    ctx.lineTo(cx + 4.2, cy + 4.8);
    ctx.stroke();

    ctx.fillStyle = '#e8ad55';
    ctx.beginPath();
    ctx.arc(cx, cy - 1.2, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawStoryPrototypesWorldProps(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
) {
  const sp = state.storyPrototypes;
  if (!sp) return;

  // 1. Jacket on Empty Bed (or moved respectfully onto a nearby chair/post)
  const bj = sp.bedJacket;
  if (bj) {
    if (bj.stage === 'on_bed' || bj.stage === 'victim_waiting') {
      if (
        bj.bedX >= minX - 1 &&
        bj.bedX <= maxX + 1 &&
        bj.bedY >= minY - 1 &&
        bj.bedY <= maxY + 1
      ) {
        drawFoldedFrontierJacket(
          ctx,
          bj.bedX * TILE_SIZE,
          bj.bedY * TILE_SIZE,
          bj.clothColor,
          'on_bed',
          true
        );
      }
    } else if (
      bj.stage === 'on_chair' &&
      bj.chairX !== undefined &&
      bj.chairY !== undefined &&
      bj.chairX >= minX - 1 &&
      bj.chairX <= maxX + 1 &&
      bj.chairY >= minY - 1 &&
      bj.chairY <= maxY + 1
    ) {
      const chairTile = state.tiles[bj.chairY]?.[bj.chairX];
      drawFoldedFrontierJacket(
        ctx,
        bj.chairX * TILE_SIZE,
        bj.chairY * TILE_SIZE,
        bj.clothColor,
        'on_chair',
        Boolean(chairTile?.structure)
      );
    }
  }

  // 2. Off-Beat River Reply — amber-cyan water bank reflection & delayed pulse
  const sig = sp.offBeatSignal;
  if (
    sig &&
    (sig.stage === 'heard' || sig.stage === 'watching_dawn' || sig.stage === 'scouting') &&
    sig.sourceX >= minX - 2 &&
    sig.sourceX <= maxX + 2 &&
    sig.sourceY >= minY - 2 &&
    sig.sourceY <= maxY + 2
  ) {
    const rx = (sig.sourceX + 0.5) * TILE_SIZE;
    const ry = (sig.sourceY + 0.5) * TILE_SIZE;
    const pulse = computeOffBeatPulse(animTime, sig.pulseAt, reducedMotion);

    ctx.save();
    if (reducedMotion) {
      // Calm, steady, high-contrast amber-cyan reflection + static ripple arcs (no rapid flashing)
      const steadyGlow = ctx.createRadialGradient(rx, ry, 2, rx, ry, 24);
      steadyGlow.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
      steadyGlow.addColorStop(0.45, 'rgba(245, 158, 11, 0.28)');
      steadyGlow.addColorStop(0.8, 'rgba(56, 189, 248, 0.2)');
      steadyGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = steadyGlow;
      ctx.beginPath();
      ctx.arc(rx, ry, 24, 0, Math.PI * 2);
      ctx.fill();

      // Static high-contrast ripple arcs on the river water
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rx, ry + 3.5, 14, 6.2, 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rx, ry, 10.5, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp calm reflection core
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Baseline subtle river reflection shimmer during the 2-beat pause
      const baseShimmer = 0.22 + 0.08 * Math.sin(animTime * 1.6);
      const glowR = 16 + pulse * 14;
      const reflectionGlow = ctx.createRadialGradient(rx, ry + 1, 1.5, rx, ry + 1, glowR);
      reflectionGlow.addColorStop(0, `rgba(254, 243, 199, ${(0.35 + pulse * 0.55).toFixed(3)})`);
      reflectionGlow.addColorStop(0.42, `rgba(245, 158, 11, ${(0.18 + pulse * 0.36).toFixed(3)})`);
      reflectionGlow.addColorStop(0.75, `rgba(56, 189, 248, ${(baseShimmer + pulse * 0.26).toFixed(3)})`);
      reflectionGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = reflectionGlow;
      ctx.beginPath();
      ctx.arc(rx, ry + 1, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Horizontal water reflection streaks beneath the signal point
      if (!lowPerf) {
        const streakAlpha = (0.28 + pulse * 0.52).toFixed(3);
        ctx.strokeStyle = `rgba(253, 224, 71, ${streakAlpha})`;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(rx - 6 - pulse * 3, ry + 6.5);
        ctx.lineTo(rx + 6 + pulse * 3, ry + 6.5);
        ctx.stroke();

        ctx.strokeStyle = `rgba(103, 232, 249, ${(0.24 + pulse * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(rx - 9 - pulse * 4, ry + 10);
        ctx.lineTo(rx + 9 + pulse * 4, ry + 10);
        ctx.stroke();
      }

      // Expanding off-beat amber-cyan ripple arc during bloom phase
      if (pulse > 0.03) {
        const ringExpand = (1 - Math.abs(pulse - 0.5)) * 6 + pulse * 10;
        ctx.strokeStyle = `rgba(56, 189, 248, ${(pulse * 0.72).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(rx, ry + 3, 9 + ringExpand, 4.4 + ringExpand * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(251, 191, 36, ${(pulse * 0.82).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(rx, ry, 5.5 + pulse * 8.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Luminous reflection glint core
      ctx.fillStyle = pulse > 0.25 ? '#fef08a' : '#7dd3fc';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.8 + pulse * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Post-night-lighting readability pass for the Off-Beat River Signal so dusk/night
 * players (including muted & reduced-motion players) keep clear visual parity.
 */
function drawStoryPrototypesPostLight(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean,
  shakeX: number,
  shakeY: number
) {
  const sig = state.storyPrototypes?.offBeatSignal;
  if (
    !sig ||
    (sig.stage !== 'heard' && sig.stage !== 'watching_dawn' && sig.stage !== 'scouting')
  ) {
    return;
  }

  const zoom = camera.zoom;
  const sx = ((sig.sourceX + 0.5) * TILE_SIZE - camera.x) * zoom + width / 2 + shakeX;
  const sy = ((sig.sourceY + 0.5) * TILE_SIZE - camera.y) * zoom + height / 2 + shakeY;
  if (sx < -48 || sx > width + 48 || sy < -48 || sy > height + 48) return;

  const scale = Math.max(0.75, Math.min(1.4, zoom));
  const pulse = computeOffBeatPulse(animTime, sig.pulseAt, reducedMotion);

  ctx.save();
  if (reducedMotion) {
    // High-contrast steady marker ring + ripple arc projected crisply above night overlay
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.arc(sx, sy, 13.5 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sx, sy, 19 * scale, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, 19 * scale, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  } else if (pulse > 0.04) {
    // Soft off-beat amber-cyan pulse halo above darkness
    const outerR = (11 + pulse * 17) * scale;
    ctx.strokeStyle = `rgba(56, 189, 248, ${(pulse * 0.52).toFixed(3)})`;
    ctx.lineWidth = lowPerf ? 1.5 : 2.2;
    ctx.beginPath();
    ctx.arc(sx, sy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(253, 224, 71, ${(pulse * 0.82).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, (7 + pulse * 10) * scale, 0, Math.PI * 2);
    ctx.stroke();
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
  showMinimap = true,
  watching = false,
  zonePreview?:ZonePreview
) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f1419';
  ctx.fillRect(0, 0, width, height);

  const reducedMotion = Boolean(state.hudPrefs?.reducedMotion);
  const noShake = Boolean(state.hudPrefs?.noShake);
  const lowPerf = Boolean(state.hudPrefs?.lowPerf);
  const time = Number.isFinite(state.gameTime) ? state.gameTime : 0;
  const animTime = reducedMotion ? 0 : time;

  const safeShakeAmp =
    !noShake && Number.isFinite(state.screenShake) && state.screenShake > 0
      ? state.screenShake
      : 0;
  const shakeX =
    safeShakeAmp > 0
      ? Math.sin(time * 61.7 + 0.9) * Math.cos(time * 27.3) * safeShakeAmp
      : 0;
  const shakeY =
    safeShakeAmp > 0
      ? Math.cos(time * 53.9 + 1.7) * Math.sin(time * 31.1) * safeShakeAmp
      : 0;

  const colonyPowered = getColonyPower(state).powered;
  const colonyIdx = getColonyIndex(state);
  const fl = state.firstLight?.enabled ? state.firstLight : null;
  const ambientTemp = getAmbientTemperature(state);

  // Compute day/night darkness upfront so enclosed cabin walls glow warmly at dusk/night
  const darkness = computeNightDarkness(state);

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

  // Wave 22: Deterministic live-inventory stockpile & indoor shelf visual allocation
  const stockpileSlotMap = new Map<number, StockpileTileVisualSlot>();
  const stockpileSlots = computeStockpileVisualSlots(state, { lowPerf });
  for (let i = 0; i < stockpileSlots.length; i++) {
    const slot = stockpileSlots[i];
    if (slot.items.length > 0) {
      stockpileSlotMap.set(slot.y * state.width + slot.x, slot);
    }
  }

  // Layer 1: Organic Terrain, Biome Transitions, Shoreline Reeds, Footpaths, Zones & Filth
  const textured = drawGround(ctx,state,minX,maxX,minY,maxY);
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    for (let x = minX; x <= maxX; x++) {
      const tile = row[x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      if (!textured) {
        ctx.fillStyle=getTerrainBaseFill(tile.terrain, tileHash(x,y));
        ctx.fillRect(px,py,TILE_SIZE+1,TILE_SIZE+1);
      }
      drawTerrain(ctx, state, tile, px, py, animTime, lowPerf, reducedMotion, colonyIdx, camera.zoom);
      drawZone(ctx, tile, px, py, tile.zone === 'stockpile' ? stockpileSlotMap.get(y * state.width + x) : undefined);
      if ((tile.filth ?? 0) > 0.15) {
        drawFilth(ctx, tile, px, py);
      }
    }
  }

  // Wave 21: Subtle deterministic concentric raindrop ripples on open ground/water during rain/storm (capped <= 12)
  drawRaindropRipples(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf, reducedMotion);

  // Layer 1b: First Light Ground Overlays (Shortcut Gravel Trail & Camp Spot Suggestions)
  if (fl) {
    drawFirstLightGroundOverlays(
      ctx,
      state,
      fl,
      minX,
      maxX,
      minY,
      maxY,
      animTime,
      lowPerf,
      reducedMotion
    );
  }

  // Wave 29: Deterministic untapped Steam Geyser thermal vents on terrain (wisps culled in lowPerf)
  drawSteamGeysers(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf, reducedMotion);

  // Layer 2: Natural Objects, Structures, 4-Stage Blueprints, Designations, Tactical Overlays & Fires
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    for (let x = minX; x <= maxX; x++) {
      const tile = row[x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      if (tile.natural !== 'none') {
        drawNatural(ctx, state, tile, px, py, animTime, lowPerf, reducedMotion);
      }
      if (tile.structure) {
        drawStructure(
          ctx,
          state,
          colonyIdx,
          tile,
          px,
          py,
          animTime,
          colonyPowered,
          darkness,
          lowPerf,
          reducedMotion,
          tile.structure.type === 'shelf' ? stockpileSlotMap.get(y * state.width + x) : undefined
        );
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

  // Wave 26: Subtle dotted golden tool_cabinet & cyan multi_analyzer workshop link lines (culled in lowPerf)
  drawProductionLinkLines(
    ctx,
    state,
    activeTool,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    colonyPowered,
    lowPerf,
    reducedMotion
  );

  // Wave 13: Swinging hanging signboards & dusk/night porch lantern glow pools above enclosed hall doors
  if (camera.zoom >= MIN_DOOR_SIGNBOARD_ZOOM) {
    drawDoorSignboardsAndPorchLanterns(
      ctx,
      state,
      minX,
      maxX,
      minY,
      maxY,
      animTime,
      darkness,
      camera.zoom,
      lowPerf,
      reducedMotion
    );
  }

  // Wave 19: Cozy striped frontier market stall canopies & stacked trade crates + glowing Frontier Relic stone pedestals
  drawMarketStallAccents(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    darkness,
    lowPerf,
    reducedMotion
  );
  drawRelicMonuments(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    darkness,
    lowPerf,
    reducedMotion
  );

  // Layer 2b: First Light 2.5D Props (Portable Lamp + Pennant, Crossroads Lamp, Treeline & River Signals)
  if (fl) {
    drawFirstLightWorldProps(
      ctx,
      state,
      fl,
      minX,
      maxX,
      minY,
      maxY,
      darkness,
      animTime,
      lowPerf,
      reducedMotion
    );
  }

  // Layer 2c: Early Story Prototypes World Props (Folded Bed/Chair Jacket & Off-Beat River Signal)
  if (state.storyPrototypes) {
    drawStoryPrototypesWorldProps(
      ctx,
      state,
      minX,
      maxX,
      minY,
      maxY,
      animTime,
      lowPerf,
      reducedMotion
    );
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

    ctx.fillStyle = 'rgba(11, 17, 20, 0.30)';
    ctx.beginPath();
    ctx.ellipse(ix, iy + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.type === 'wood') {
      for (let i = 0; i < WOOD_LOG_OFFSETS.length; i++) {
        const lx = WOOD_LOG_OFFSETS[i][0];
        const ly = WOOD_LOG_OFFSETS[i][1];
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
      for (let i = 0; i < STEEL_BAR_OFFSETS.length; i++) {
        const lx = STEEL_BAR_OFFSETS[i][0];
        const ly = STEEL_BAR_OFFSETS[i][1];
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
      for (let i = 0; i < SILVER_COIN_OFFSETS.length; i++) {
        const cxOff = SILVER_COIN_OFFSETS[i][0];
        const cyOff = SILVER_COIN_OFFSETS[i][1];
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
    if (pawn.dead || !isAtCamp(pawn) || pawn.path.length === 0) continue;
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

  // Wave 26: 2.5D Living Livestock Herd (chicken, goat, sheep, muffalo; read-only, capped <= 14)
  drawLivingLivestockHerd(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf, reducedMotion);

  // Wave 31: Passive 2.5D Frontier Life hooks (civic/faith landmarks, companion pets, horses & river craft; draws nothing on empty state)
  drawLiveCivicLandmarks(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf);
  drawLiveCompanionPets(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf);
  drawLiveMountsAndVessels(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf);
  // Wave 36: Passive 2.5D Structures, Furniture, Temperature & Recreation hook (draws nothing on empty state)
  drawLiveStructuresTemp(ctx, state, minX, maxX, minY, maxY, animTime, colonyPowered, lowPerf, reducedMotion);
  // Wave 37: Passive 2.5D Comms Console, Orbital Trade Beacon & Transport Pods hook (draws nothing on empty state)
  drawLiveCommsOrbitalPods(ctx, state, minX, maxX, minY, maxY, animTime, colonyPowered, lowPerf, reducedMotion);
  // Wave 38: Passive 2.5D Anomaly & Odyssey Gravship hook (draws nothing on empty state)
  drawLiveAnomalyOdyssey(ctx, state, minX, maxX, minY, maxY, animTime, colonyPowered, lowPerf, reducedMotion);
  // Wave 39: Passive 2.5D Biotech Helper Mechs & Mech Gestator hook (draws nothing on empty state)
  drawLiveMechsCourt(ctx, state, minX, maxX, minY, maxY, animTime, colonyPowered, lowPerf, reducedMotion);

  // Layer 5: Pass 1 Living Pawns (Y-sorted for 2.5D depth)
  const focusIds = new Set(
    state.pawns
      .filter((p) => p.faction === 'colony' && isAtCamp(p) && p.drafted && p.draftAttackId)
      .map((p) => p.draftAttackId!)
  );

  const electedLeaderId = resolveElectedLeaderId(state);
  const raiderCommanderId = resolveRaiderCommanderId(state);
  const sortedPawns = state.pawns.filter(isAtCamp).sort((a, b) => a.y - b.y);
  for (const pawn of sortedPawns) {
    if (pawn.dead && (pawn.faction !== 'colony' || pawn.buried)) continue;
    drawPawnBody(
      ctx,
      state,
      pawn,
      selectedPawnIds.includes(pawn.id),
      animTime,
      reducedMotion,
      camera.zoom,
      lowPerf,
      ambientTemp,
      electedLeaderId,
      darkness,
      raiderCommanderId,
      colonyIdx
    );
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

  // Wave 15: Subtle warm amber heart / lantern ember sparks between bonded spouses/family near a hearth, table, or Tavern/Cafe
  drawBondedFamilyHearthSparks(ctx, state, animTime, camera.zoom, reducedMotion, lowPerf);

  // Wave 16: Active Colony Festival overhead bunting flags & warm glowing amber lantern garlands
  if (isColonyFestivalDay(state)) {
    drawFestivalGarlands(
      ctx,
      state,
      minX,
      maxX,
      minY,
      maxY,
      animTime,
      darkness,
      lowPerf,
      reducedMotion
    );
  }

  // Wave 19: Dynamic curling chimney smoke puffs & dusk/night amber ember sparks from active hearths, stoves & forges
  drawChimneySmokePuffs(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    colonyPowered,
    darkness,
    lowPerf,
    reducedMotion
  );

  // Wave 41: Passive 2.5D Strategic Enemy Sieges, Sappers & Breachers FX hook (0 draw calls when no siege is active)
  drawLiveStrategicSiegeFx(ctx, state, minX, maxX, minY, maxY, animTime, lowPerf, reducedMotion);

  // Wave 22: Finished crafted parcels waiting on the floor display their real item sprite;
  // when picked up by a carrier, drawPawnBody renders the item cleanly gripped in the hauler's hands.
  if (Array.isArray(state.stockDelivery?.items) && state.stockDelivery.items.length) {
    ctx.save();
    for (const box of state.stockDelivery.items) {
      const carrier = box.carrier
        ? sortedPawns.find(
            (p) => p.id === box.carrier && !p.dead && !p.downed && p.job.type !== 'sleep'
          )
        : undefined;
      if (carrier) continue;
      const px = (box.x + 0.5) * TILE_SIZE;
      const py = (box.y + 0.5) * TILE_SIZE;
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      // Grounded miniature timber staging pad
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(px - 7.5, py - 5.5, 15, 12);
      ctx.fillStyle = '#9a6534';
      ctx.fillRect(px - 7, py - 6, 14, 11);
      ctx.strokeStyle = '#3b2410';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(px - 7, py - 6, 14, 11);
      const itemSpec = classifyStockDeliveryParcel(box);
      drawStockpileItemSprite(ctx, itemSpec.kind, px, py - 0.5, itemSpec.tint);
    }
    ctx.restore();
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

  // Live deterministic workshop & social venue micro-particles/glows
  drawVenueAmbientEffects(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    lowPerf,
    reducedMotion
  );

  // Wave 21: Active production & craft visuals (golden forge sparks, cooking steam curls, research desk lamp halo)
  drawActiveCraftVisuals(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    darkness,
    lowPerf,
    reducedMotion
  );

  // Wave 21: Tavern / Cafe / Entertainment nightlife doorway lantern spill & rising musical/toast sparkle motes
  drawVenueNightlife(
    ctx,
    state,
    minX,
    maxX,
    minY,
    maxY,
    animTime,
    darkness,
    lowPerf,
    reducedMotion
  );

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

  if (zonePreview) drawZonePreview(ctx,state,zonePreview);
  if (!watching) for (let y=minY;y<=maxY;y++) for (let x=minX;x<=maxX;x++) {
    const t=state.tiles[y]?.[x];
    if (t?.zonePolicy!=='paused' && t?.zonePolicy!=='lastHarvest') continue;
    ctx.fillStyle='#10242c';
    ctx.fillRect(x*TILE_SIZE+2,y*TILE_SIZE+2,13,13);
    ctx.fillStyle=t.zonePolicy==='lastHarvest'?'#ffc769':'#f3f6ed';
    ctx.fillRect(x*TILE_SIZE+5,y*TILE_SIZE+5,2,7);
    ctx.fillRect(x*TILE_SIZE+10,y*TILE_SIZE+5,2,7);
  }

  // Layer 7: Hollow-Wall Drag Preview & Portable Lamp Ghost Light-Radius Preview
  if (activeTool.category === 'lamp') {
    const previewTx = dragRect ? dragRect.x1 : Math.floor(camera.x / TILE_SIZE);
    const previewTy = dragRect ? dragRect.y1 : Math.floor(camera.y / TILE_SIZE);
    renderLampGhostPreview(ctx, state, previewTx, previewTy, animTime, reducedMotion);
  } else if (dragRect && activeTool.category !== 'select') {
    renderDragPreview(ctx, state, dragRect, activeTool);
  }

  ctx.restore();

  // --- ATMOSPHERE & QUARTER-RES NIGHT LIGHTING PASS ---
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

  // Weather & Biome Ambient Atmosphere (100% deterministic from gameTime)
  const realT = reducedMotion ? 0 : animTime * 1000;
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
  } else if (isRainOrStormWeather(state)) {
    const isStorm = String(state.weather?.type ?? '') === 'storm';
    ctx.strokeStyle = isStorm ? 'rgba(186, 230, 253, 0.36)' : 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = isStorm ? 1.35 : 1.2;
    const t = realT * (isStorm ? 0.6 : 0.45);
    const dropCount = lowPerf ? 28 : isStorm ? 78 : 65;
    ctx.beginPath();
    for (let i = 0; i < dropCount; i++) {
      const rx = ((i * 97 + t * 0.4) % (width + 80)) - 40;
      const ry = ((i * 151 + t * 1.4) % (height + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - (isStorm ? 9 : 6), ry + (isStorm ? 21 : 18));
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

  // Wave 16: Subtle deterministic seasonal atmosphere motes (Spring pollen, Summer twilight fireflies, Autumn leaves, Winter snow)
  drawSeasonalAtmosphereMotes(
    ctx,
    state,
    width,
    height,
    darkness,
    animTime,
    reducedMotion,
    lowPerf
  );

  // Wave 21: Up to 8 warm glowing amber sky lanterns drifting upward across the village during active Colony Festivals
  drawFestivalSkyLanterns(
    ctx,
    state,
    width,
    height,
    animTime,
    darkness,
    lowPerf,
    reducedMotion
  );

  // --- SCREEN-SPACE READABILITY PASS (Crisp above Night Lighting) ---
  // First Light Luminous Signal Ripples, Suggested Spot Labels & Off-Screen Reply Chevron
  if (fl) {
    drawFirstLightPostLightSignals(
      ctx,
      width,
      height,
      state,
      fl,
      camera,
      showMinimap,
      animTime,
      reducedMotion,
      lowPerf,
      shakeX,
      shakeY
    );
  }

  if (state.storyPrototypes) {
    drawStoryPrototypesPostLight(
      ctx,
      width,
      height,
      state,
      camera,
      animTime,
      reducedMotion,
      lowPerf,
      shakeX,
      shakeY
    );
  }

  // Wave 10: Diegetic Room & District Labels when zoomed in (zoom >= 0.85)
  drawCanvasRoomLabels(
    ctx,
    width,
    height,
    state,
    camera,
    shakeX,
    shakeY,
    showMinimap
  );

  // RF-309: Observable On-Map Relationship Micro-Cues (capped <= 3, spaced for mobile screens)
  drawOnMapRelationshipCues(
    ctx,
    width,
    height,
    state,
    camera,
    animTime,
    reducedMotion,
    lowPerf,
    shakeX,
    shakeY
  );

  // Pass 2: 2-Pass Anti-Overlapping Crowd Pawn Labels + Zoom LOD
  drawScreenPawnLabels(ctx, width, height, state, camera, selectedPawnIds, shakeX, shakeY, watching);

  // Clustered Off-Screen Threat Edge Pills & Cached Tactical Minimap
  drawOffscreenHostileArrows(ctx, width, height, state, camera, showMinimap, animTime, reducedMotion);
  if (showMinimap) {
    drawMinimap(ctx, width, height, state, camera);
  }
}

// ============================================================================
// Wave 10: Diegetic Room & District Labels + Ambient Venue Atmosphere
// ============================================================================

export const MIN_ROOM_LABEL_ZOOM = 0.85;
export const MAX_CANVAS_ROOM_LABELS = 10;

export interface CanvasRoomLabel {
  roomId: number;
  dynamicFunction: DynamicRoomFunction;
  title: string;
  label: string;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  roomTemp: number;
  showTemp: boolean;
  tempBadge: string | null;
  tone: 'warm' | 'cold' | 'clinic' | 'craft' | 'neutral';
  priority: number;
}

interface RoomGeometryEntry {
  roomId: number;
  sumX: number;
  sumY: number;
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  sampleX: number;
  sampleY: number;
}

const roomGeometryCache = new WeakMap<
  Int16Array,
  { gridVersion: number; entries: Map<number, RoomGeometryEntry> }
>();

function getRoomGeometryMap(idx: ColonyIndex): Map<number, RoomGeometryEntry> {
  const cached = roomGeometryCache.get(idx.roomGrid);
  if (cached && cached.gridVersion === idx.gridVersion) {
    return cached.entries;
  }

  const entries = new Map<number, RoomGeometryEntry>();
  const w = idx.width;
  const h = idx.height;
  const grid = idx.roomGrid;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const rid = grid[rowOff + x];
      if (rid <= 0) continue;
      let g = entries.get(rid);
      if (!g) {
        g = {
          roomId: rid,
          sumX: x,
          sumY: y,
          count: 1,
          minX: x,
          maxX: x,
          minY: y,
          maxY: y,
          sampleX: x,
          sampleY: y,
        };
        entries.set(rid, g);
      } else {
        g.sumX += x;
        g.sumY += y;
        g.count += 1;
        if (x < g.minX) g.minX = x;
        if (x > g.maxX) g.maxX = x;
        if (y < g.minY) g.minY = y;
        if (y > g.maxY) g.maxY = y;
      }
    }
  }

  roomGeometryCache.set(idx.roomGrid, { gridVersion: idx.gridVersion, entries });
  return entries;
}

function resolveCanvasRoomMeta(
  dynamicFunction: DynamicRoomFunction,
  hasWorkstations: boolean,
  hasCooler: boolean,
  liveTemp: number
): { title: string; tone: CanvasRoomLabel['tone']; priority: number; isColdCellar: boolean } {
  const isColdStorageLike =
    dynamicFunction === 'cold_storage' ||
    dynamicFunction === 'cellar_storage' ||
    (dynamicFunction === 'storage' && (hasCooler || liveTemp < 5)) ||
    (dynamicFunction === 'workshop' && !hasWorkstations && hasCooler);

  if (isColdStorageLike) {
    return { title: 'Cold Cellar', tone: 'cold', priority: 88, isColdCellar: true };
  }

  switch (dynamicFunction) {
    case 'tavern':
      return { title: 'Frontier Tavern', tone: 'warm', priority: 100, isColdCellar: false };
    case 'hearth_cafe':
      return { title: 'Hearth Cafe', tone: 'warm', priority: 98, isColdCellar: false };
    case 'entertainment_hall':
    case 'recreation':
      return { title: 'Entertainment Hall', tone: 'warm', priority: 96, isColdCellar: false };
    case 'clinic':
      return { title: 'Clinic', tone: 'clinic', priority: 92, isColdCellar: false };
    case 'production_hall':
    case 'workshop':
      return { title: 'Workshop Hall', tone: 'craft', priority: 90, isColdCellar: false };
    case 'dining':
      return { title: 'Dining Hall', tone: 'warm', priority: 82, isColdCellar: false };
    case 'kitchen':
      return { title: 'Kitchen', tone: 'warm', priority: 78, isColdCellar: false };
    case 'lab':
      return { title: 'Research Lab', tone: 'clinic', priority: 76, isColdCellar: false };
    case 'barracks':
      return { title: 'Barracks', tone: 'neutral', priority: 74, isColdCellar: false };
    case 'couple_bedroom':
      return { title: 'Couple Quarters', tone: 'neutral', priority: 66, isColdCellar: false };
    case 'private_bedroom':
      return { title: 'Private Room', tone: 'neutral', priority: 60, isColdCellar: false };
    case 'storage':
      return { title: 'Warehouse', tone: 'neutral', priority: 55, isColdCellar: false };
    case 'prison':
      return { title: 'Prison Cell', tone: 'neutral', priority: 50, isColdCellar: false };
    default:
      return { title: 'Workshop Hall', tone: 'neutral', priority: 45, isColdCellar: false };
  }
}

/**
 * Pure helper returning bounded, non-overlapping diegetic room & district labels
 * when zoomed in (`zoom >= 0.85`). Returns `[]` when zoomed out (`zoom < 0.85`) to prevent clutter.
 */
export function buildCanvasRoomLabels(
  s: GameState,
  zoom: number,
  maxLabels: number = MAX_CANVAS_ROOM_LABELS
): CanvasRoomLabel[] {
  if (!Number.isFinite(zoom) || zoom < MIN_ROOM_LABEL_ZOOM) return [];
  const cap = Math.max(0, Math.min(MAX_CANVAS_ROOM_LABELS, Math.floor(maxLabels)));
  if (cap === 0) return [];

  const idx = getColonyIndex(s);
  if (idx.rooms.size === 0) return [];

  const reports = analyzeAllRooms(s);
  if (reports.length === 0) return [];

  const geoMap = getRoomGeometryMap(idx);
  const candidates: CanvasRoomLabel[] = [];

  for (let i = 0; i < reports.length; i++) {
    const report = reports[i];
    const roomInfo = idx.rooms.get(report.roomId);
    if (!roomInfo || !roomInfo.enclosed || report.area < 4) continue;
    const geo = geoMap.get(report.roomId);
    if (!geo || geo.count < 4) continue;

    const liveThermal = getLiveRoomTemperatureAt(s, geo.sampleX, geo.sampleY);
    const rawTemp = Number.isFinite(liveThermal.roomTemp) ? liveThermal.roomTemp : report.roomTemp;
    const roomTemp = Math.round(rawTemp);

    const meta = resolveCanvasRoomMeta(
      report.dynamicFunction,
      report.hasWorkstations,
      roomInfo.hasCooler,
      roomTemp
    );

    const isHeated = liveThermal.heatGainC >= 2 || roomInfo.hasHeater;
    const isCooledOrColdCellar =
      meta.isColdCellar && (roomTemp < 5 || liveThermal.coolingGainC >= 2 || roomInfo.hasCooler);
    const showTemp = isCooledOrColdCellar || isHeated;
    const tempBadge = showTemp ? `${roomTemp}°C` : null;
    const label = tempBadge ? `${meta.title} ${tempBadge}` : meta.title;

    const cx = geo.sumX / geo.count + 0.5;
    const cy = geo.sumY / geo.count + 0.5;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;

    const priority =
      meta.priority +
      Math.min(6, report.occupantCount * 1.5) +
      Math.min(4, report.area / 12);

    candidates.push({
      roomId: report.roomId,
      dynamicFunction: report.dynamicFunction,
      title: meta.title,
      label,
      x: Number(cx.toFixed(2)),
      y: Number(cy.toFixed(2)),
      minX: geo.minX,
      maxX: geo.maxX,
      minY: geo.minY,
      maxY: geo.maxY,
      area: report.area,
      roomTemp,
      showTemp,
      tempBadge,
      tone: meta.tone,
      priority,
    });
  }

  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.roomId - b.roomId;
  });

  // Tile-space non-overlap spacing scaled inversely with zoom so pills never pile up
  const minDx = Math.max(2.6, 3.8 / Math.max(zoom, MIN_ROOM_LABEL_ZOOM));
  const minDy = Math.max(1.4, 2.0 / Math.max(zoom, MIN_ROOM_LABEL_ZOOM));

  const selected: CanvasRoomLabel[] = [];
  for (let i = 0; i < candidates.length && selected.length < cap; i++) {
    const cand = candidates[i];
    let overlaps = false;
    for (let j = 0; j < selected.length; j++) {
      const other = selected[j];
      if (Math.abs(other.x - cand.x) < minDx && Math.abs(other.y - cand.y) < minDy) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    selected.push(cand);
  }

  return selected;
}

/**
 * Draws subtle warm frontier-styled diegetic room pills centered over enclosed rooms
 * when zoomed in (`zoom >= 0.85`), avoiding colonists and interactive HUD margins.
 */
function drawCanvasRoomLabels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  shakeX: number,
  shakeY: number,
  showMinimap: boolean
): void {
  if (!Number.isFinite(camera.zoom) || camera.zoom < MIN_ROOM_LABEL_ZOOM) return;
  const labels = buildCanvasRoomLabels(state, camera.zoom, MAX_CANVAS_ROOM_LABELS);
  if (labels.length === 0) return;

  const fadeAlpha = Math.max(0.45, Math.min(0.94, 0.48 + (camera.zoom - MIN_ROOM_LABEL_ZOOM) * 1.8));
  const topSafe = 54;
  const bottomSafe = height - 66;
  const leftSafe = 46;
  const rightSafe = showMinimap ? width - 132 : width - 46;

  // Collect screen coords of active colonists so room pills gently step clear of colonists' faces
  const pawnPts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.dead || !isAtCamp(p)) continue;
    const px = (p.x * TILE_SIZE - camera.x) * camera.zoom + width / 2 + shakeX;
    const py = (p.y * TILE_SIZE - camera.y) * camera.zoom + height / 2 + shakeY;
    if (Number.isFinite(px) && Number.isFinite(py)) {
      pawnPts.push({ x: px, y: py });
    }
  }

  const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];

  ctx.save();
  ctx.font = '600 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < labels.length; i++) {
    const item = labels[i];
    const sx = (item.x * TILE_SIZE - camera.x) * camera.zoom + width / 2 + shakeX;
    // Anchor slightly toward the upper half of the enclosed room for a natural architectural sign feel
    const roomSpanPx = (item.maxY - item.minY + 1) * TILE_SIZE * camera.zoom;
    let sy =
      (item.y * TILE_SIZE - camera.y) * camera.zoom +
      height / 2 +
      shakeY -
      Math.min(18, roomSpanPx * 0.22);

    if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;

    const textW = ctx.measureText(item.label).width;
    const pillW = Math.max(46, textW + 18);
    const pillH = 17;

    if (
      sx - pillW / 2 < leftSafe ||
      sx + pillW / 2 > rightSafe ||
      sy - pillH / 2 < topSafe ||
      sy + pillH / 2 > bottomSafe
    ) {
      continue;
    }

    // Nudge pill slightly above if a colonist is standing directly beneath it
    for (let k = 0; k < pawnPts.length; k++) {
      const pp = pawnPts[k];
      if (Math.abs(pp.x - sx) < pillW * 0.45 && Math.abs(pp.y - sy) < 18) {
        const nudgedY = sy - 16;
        if (nudgedY - pillH / 2 >= topSafe) {
          sy = nudgedY;
        }
        break;
      }
    }

    const box = {
      x0: sx - pillW / 2 - 4,
      y0: sy - pillH / 2 - 3,
      x1: sx + pillW / 2 + 4,
      y1: sy + pillH / 2 + 3,
    };

    let overlaps = false;
    for (let j = 0; j < placed.length; j++) {
      const o = placed[j];
      if (box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    placed.push(box);

    const bg =
      item.tone === 'cold'
        ? 'rgba(12, 26, 39, 0.78)'
        : item.tone === 'clinic'
          ? 'rgba(13, 30, 32, 0.78)'
          : item.tone === 'warm'
            ? 'rgba(32, 20, 12, 0.76)'
            : 'rgba(20, 18, 16, 0.72)';
    const border =
      item.tone === 'cold'
        ? 'rgba(125, 211, 252, 0.62)'
        : item.tone === 'clinic'
          ? 'rgba(45, 212, 191, 0.58)'
          : item.tone === 'warm'
            ? 'rgba(245, 166, 66, 0.62)'
            : item.tone === 'craft'
              ? 'rgba(217, 154, 78, 0.55)'
              : 'rgba(214, 198, 170, 0.42)';
    const dot =
      item.tone === 'cold'
        ? '#7dd3fc'
        : item.tone === 'clinic'
          ? '#2dd4bf'
          : item.tone === 'warm'
            ? '#f5a642'
            : item.tone === 'craft'
              ? '#fb923c'
              : '#d6c6aa';

    ctx.globalAlpha = fadeAlpha;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sx - pillW / 2, sy - pillH / 2, pillW, pillH, 8.5);
    ctx.fill();
    ctx.stroke();

    // Subtle frontier accent dot on left interior of pill
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(sx - pillW / 2 + 6.5, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp warm parchment label text
    ctx.fillStyle = item.tone === 'cold' ? '#e0f2fe' : '#f8efe0';
    ctx.fillText(item.label, sx + 3, sy + 0.3);
  }

  ctx.restore();
}

export type VenueAmbientKind = 'forge' | 'hearth_cafe' | 'tavern_bar' | 'game_hall' | 'mill';

export type VenueAmbientEffectType =
  | 'anvil_sparks'
  | 'steam_oven_glow'
  | 'lantern_cheer'
  | 'candle_shimmer'
  | 'flour_dust';

export interface VenueAmbientEffect {
  id: string;
  kind: VenueAmbientKind;
  x: number;
  y: number;
  active: boolean;
  occupantCount: number;
  effectType: VenueAmbientEffectType;
  intensity: number;
  glowRadiusTiles: number;
  glowColor: string;
  particleColor: string;
  particleCount: number;
  phase: number;
}

const VENUE_AMBIENT_STRUCTS: readonly VenueAmbientKind[] = [
  'forge',
  'hearth_cafe',
  'tavern_bar',
  'game_hall',
  'mill',
];

function countVenueOccupants(
  s: GameState,
  tx: number,
  ty: number,
  jobTypes: readonly string[],
  maxDist: number
): number {
  let count = 0;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (p.faction !== 'colony' || p.dead || p.downed || !isAtCamp(p)) continue;
    if (!jobTypes.includes(p.job.type)) continue;
    if (
      (p.job.targetX === tx && p.job.targetY === ty) ||
      Math.hypot(p.x - (tx + 0.5), p.y - (ty + 0.5)) <= maxDist
    ) {
      count++;
    }
  }
  return count;
}

/**
 * Pure deterministic helper computing live workshop & social venue visual atmosphere
 * specs (`forge`, `hearth_cafe`, `tavern_bar`, `game_hall`, `mill`) for canvas rendering.
 */
export function computeVenueAmbientEffects(s: GameState): VenueAmbientEffect[] {
  const idx = getColonyIndex(s);
  const effects: VenueAmbientEffect[] = [];
  const isEvening = s.hour >= 17 || s.hour <= 2;
  const safeGameTime = Number.isFinite(s.gameTime) ? s.gameTime : 0;

  for (let k = 0; k < VENUE_AMBIENT_STRUCTS.length; k++) {
    const kind = VENUE_AMBIENT_STRUCTS[k];
    const tiles = idx.structureTiles[kind];
    if (!tiles || tiles.length === 0) continue;

    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (!t.structure || t.structure.hp <= 0 || t.designation === 'deconstruct') continue;

      const phase = Number(((tileHash(t.x, t.y) * 6.283185 + safeGameTime * 0.35) % 6.283185).toFixed(3));

      if (kind === 'forge') {
        const occ = countVenueOccupants(s, t.x, t.y, ['workshop', 'craft_weapon', 'craft'], 1.9);
        const active = occ > 0;
        effects.push({
          id: `forge:${t.x},${t.y}`,
          kind,
          x: t.x,
          y: t.y,
          active,
          occupantCount: occ,
          effectType: 'anvil_sparks',
          intensity: active ? 0.92 : 0.34,
          glowRadiusTiles: active ? 2.1 : 1.15,
          glowColor: '251, 146, 60',
          particleColor: '#fbbf24',
          particleCount: active ? 5 : 2,
          phase,
        });
      } else if (kind === 'hearth_cafe') {
        const occ = countVenueOccupants(s, t.x, t.y, ['recreation', 'eat', 'socialize'], 2.6);
        const active = occ > 0;
        effects.push({
          id: `hearth_cafe:${t.x},${t.y}`,
          kind,
          x: t.x,
          y: t.y,
          active,
          occupantCount: occ,
          effectType: 'steam_oven_glow',
          intensity: active ? 0.9 : 0.62,
          glowRadiusTiles: active ? 2.0 : 1.45,
          glowColor: '251, 160, 74',
          particleColor: '#fef3c7',
          particleCount: active ? 5 : 3,
          phase,
        });
      } else if (kind === 'tavern_bar') {
        const occ = countVenueOccupants(s, t.x, t.y, ['recreation', 'socialize'], 2.8);
        const active = occ > 0 || isEvening;
        effects.push({
          id: `tavern_bar:${t.x},${t.y}`,
          kind,
          x: t.x,
          y: t.y,
          active,
          occupantCount: occ,
          effectType: 'lantern_cheer',
          intensity: occ > 0 ? 0.96 : isEvening ? 0.8 : 0.5,
          glowRadiusTiles: occ > 0 ? 2.35 : isEvening ? 1.9 : 1.35,
          glowColor: '245, 166, 66',
          particleColor: '#fde047',
          particleCount: occ > 0 ? 5 : isEvening ? 3 : 1,
          phase,
        });
      } else if (kind === 'game_hall') {
        const occ = countVenueOccupants(s, t.x, t.y, ['recreation', 'socialize'], 2.6);
        const active = occ > 0;
        effects.push({
          id: `game_hall:${t.x},${t.y}`,
          kind,
          x: t.x,
          y: t.y,
          active,
          occupantCount: occ,
          effectType: 'candle_shimmer',
          intensity: active ? 0.84 : 0.48,
          glowRadiusTiles: active ? 1.75 : 1.2,
          glowColor: '253, 224, 71',
          particleColor: '#fef08a',
          particleCount: active ? 4 : 2,
          phase,
        });
      } else {
        const occ = countVenueOccupants(s, t.x, t.y, ['workshop', 'cook', 'craft'], 1.9);
        const active = occ > 0;
        effects.push({
          id: `mill:${t.x},${t.y}`,
          kind,
          x: t.x,
          y: t.y,
          active,
          occupantCount: occ,
          effectType: 'flour_dust',
          intensity: active ? 0.86 : 0.16,
          glowRadiusTiles: active ? 1.15 : 0,
          glowColor: '248, 243, 233',
          particleColor: '#f8f3e9',
          particleCount: active ? 5 : 0,
          phase,
        });
      }
    }
  }

  return effects;
}

/**
 * Renders live deterministic micro-particles and cozy glows for workshops and social venues.
 */
function drawVenueAmbientEffects(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const effects = computeVenueAmbientEffects(state);
  if (effects.length === 0) return;
  const safeT = Number.isFinite(animTime) ? animTime : 0;

  ctx.save();
  for (let i = 0; i < effects.length; i++) {
    const ef = effects[i];
    if (ef.x < minX - 1 || ef.x > maxX + 1 || ef.y < minY - 1 || ef.y > maxY + 1) continue;

    const cx = (ef.x + 0.5) * TILE_SIZE;
    const cy = (ef.y + 0.5) * TILE_SIZE;
    const flicker = reducedMotion
      ? 0.92
      : 0.82 + Math.sin(safeT * 5.2 + ef.phase) * 0.14 + Math.cos(safeT * 8.7 + ef.x) * 0.04;

    // 1. Soft atmospheric radial glow
    if (ef.glowRadiusTiles > 0) {
      const r = Math.max(8, ef.glowRadiusTiles * TILE_SIZE * 0.55);
      const alpha = Math.max(0.04, Math.min(0.32, ef.intensity * 0.24 * flicker));
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      grad.addColorStop(0, `rgba(${ef.glowColor}, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${ef.glowColor}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (lowPerf || ef.particleCount <= 0) continue;

    // 2. Live deterministic micro-particles per venue type
    const count = reducedMotion ? Math.min(2, ef.particleCount) : ef.particleCount;
    for (let p = 0; p < count; p++) {
      const seed = tileHash(ef.x + p * 7, ef.y + p * 13);
      const cycle = reducedMotion ? (seed + p * 0.27) % 1 : (safeT * 0.72 + seed + p * 0.23) % 1;
      const fade = Math.sin(cycle * Math.PI);

      if (ef.effectType === 'anvil_sparks') {
        // Ballistic warm amber anvil sparks arcing outward when smithing
        const dir = (seed - 0.5) * 2.2;
        const sx = cx - 4 + dir * cycle * 15;
        const sy = cy - 2 - cycle * 14 + cycle * cycle * 9;
        const r = Math.max(0.7, (ef.active ? 1.85 : 1.2) * (1 - cycle * 0.4));
        ctx.fillStyle = `rgba(251, 191, 36, ${(fade * ef.intensity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ef.effectType === 'steam_oven_glow') {
        // Gentle rising curling tea/bread steam wisps
        const sx = cx - 6 + p * 3.2 + Math.sin(cycle * Math.PI * 2 + seed * 6.28) * 3.2;
        const sy = cy + 2 - cycle * 19;
        const r = 1.6 + cycle * 2.4;
        ctx.fillStyle = `rgba(254, 243, 199, ${(fade * 0.42 * ef.intensity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ef.effectType === 'lantern_cheer') {
        // Flickering warm amber lantern sparks & evening cheer shimmer
        const angle = ef.phase + p * 1.4 + (reducedMotion ? 0 : safeT * 0.9);
        const radius = 5 + cycle * (ef.occupantCount > 0 ? 11 : 7);
        const sx = cx + 6 + Math.cos(angle) * radius * 0.65;
        const sy = cy - 4 - cycle * 14;
        const r = Math.max(0.8, (1.65 - cycle * 0.5) * (ef.occupantCount > 0 ? 1.15 : 0.9));
        ctx.fillStyle = `rgba(253, 224, 71, ${(fade * 0.72 * ef.intensity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ef.effectType === 'candle_shimmer') {
        // Subtle golden candlelight shimmer over strategy/music table
        const sx = cx + 5 + Math.sin(cycle * Math.PI * 2 + p) * 4.5;
        const sy = cy - 3 - cycle * 11;
        const r = Math.max(0.7, 1.35 * (1 - cycle * 0.35));
        ctx.fillStyle = `rgba(254, 240, 138, ${(fade * 0.65 * ef.intensity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ef.effectType === 'flour_dust') {
        // Soft pale ivory flour dust puffs while milling
        const drift = (seed - 0.5) * 16;
        const sx = cx - 2 + drift * cycle;
        const sy = cy - 1 - cycle * 12;
        const r = 2.0 + cycle * 3.1;
        ctx.fillStyle = `rgba(248, 243, 233, ${(fade * 0.5 * ef.intensity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// ============================================================================
// Wave 13: Cozy Frontier Village Visuals (Swinging Signboards, Porch Lanterns,
// Leader Crown Resolution & Expressive Venue Life)
// ============================================================================

export const MIN_DOOR_SIGNBOARD_ZOOM = 0.72;
export const MIN_ZOOM_IN_LIFE_ZOOM = 0.9;

export type DoorSignboardKind =
  | 'tavern'
  | 'cafe'
  | 'entertainment'
  | 'workshop'
  | 'hospital'
  | 'storage';

export type DoorSignboardEmblem = 'tankard' | 'teacup' | 'music' | 'anvil' | 'cross' | 'frost';

export interface DoorSignboardBadge {
  id: string;
  x: number;
  y: number;
  roomId: number;
  kind: DoorSignboardKind;
  emblem: DoorSignboardEmblem;
  dynamicFunction: DynamicRoomFunction;
  isColdCellar: boolean;
  vertWall: boolean;
  outDx: number;
  outDy: number;
  porchX: number;
  porchY: number;
}

const DOOR_CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

/**
 * Pure deterministic pendulum sway angle (radians) for a hanging hall signboard.
 * Returns strictly `0` when `reducedMotion` is enabled and guards all non-finite inputs.
 */
export function computeSignboardSwayAngle(
  tileX: number,
  timeSec: number,
  reducedMotion = false
): number {
  if (reducedMotion) return 0;
  const safeX = Number.isFinite(tileX) ? tileX : 0;
  const safeT = Number.isFinite(timeSec) ? timeSec : 0;
  return Math.sin(safeT * 1.6 + safeX) * 0.14;
}

function classifyDoorSignboardRoom(
  roomKind: string,
  hasCooler: boolean,
  report: RoomDynamicsReport,
  liveTemp: number
): { kind: DoorSignboardKind; emblem: DoorSignboardEmblem; isColdCellar: boolean; priority: number } | null {
  const dyn = report.dynamicFunction;
  const isColdStorageLike =
    dyn === 'cold_storage' ||
    dyn === 'cellar_storage' ||
    ((dyn === 'storage' || roomKind === 'storage') && (hasCooler || liveTemp < 5)) ||
    (dyn === 'workshop' && !report.hasWorkstations && hasCooler);

  if (dyn === 'tavern' || roomKind === 'tavern') {
    return { kind: 'tavern', emblem: 'tankard', isColdCellar: false, priority: 100 };
  }
  if (dyn === 'hearth_cafe' || roomKind === 'cafe') {
    return { kind: 'cafe', emblem: 'teacup', isColdCellar: false, priority: 98 };
  }
  if (dyn === 'entertainment_hall' || dyn === 'recreation' || roomKind === 'entertainment') {
    return { kind: 'entertainment', emblem: 'music', isColdCellar: false, priority: 95 };
  }
  if (dyn === 'clinic' || roomKind === 'hospital') {
    return { kind: 'hospital', emblem: 'cross', isColdCellar: false, priority: 92 };
  }
  if (isColdStorageLike) {
    return { kind: 'storage', emblem: 'frost', isColdCellar: true, priority: 88 };
  }
  if (
    dyn === 'production_hall' ||
    ((dyn === 'workshop' || roomKind === 'workshop') && report.hasWorkstations)
  ) {
    return { kind: 'workshop', emblem: 'anvil', isColdCellar: false, priority: 90 };
  }
  return null;
}

/**
 * Pure deterministic helper that inspects built `door` tiles adjacent to enclosed hall rooms
 * (`tavern`, `cafe`, `entertainment`, `workshop`, `hospital`, `storage`/Cold Cellar)
 * and computes swinging signboard + dusk/night porch lantern placement badges.
 */
export function computeDoorSignboardBadges(state: GameState): DoorSignboardBadge[] {
  const idx = getColonyIndex(state);
  const doors = idx.structureTiles.door;
  if (!doors || doors.length === 0 || idx.rooms.size === 0) return [];

  const reports = analyzeAllRooms(state);
  if (reports.length === 0) return [];

  const reportByRoomId = new Map<number, RoomDynamicsReport>();
  for (let i = 0; i < reports.length; i++) {
    reportByRoomId.set(reports[i].roomId, reports[i]);
  }

  const geoMap = getRoomGeometryMap(idx);
  const roomClassCache = new Map<
    number,
    {
      kind: DoorSignboardKind;
      emblem: DoorSignboardEmblem;
      isColdCellar: boolean;
      priority: number;
      dynamicFunction: DynamicRoomFunction;
    } | null
  >();

  const getRoomClassification = (rid: number) => {
    if (roomClassCache.has(rid)) return roomClassCache.get(rid)!;
    const roomInfo = idx.rooms.get(rid);
    const report = reportByRoomId.get(rid);
    if (!roomInfo || !roomInfo.enclosed || roomInfo.tileCount < 4 || !report) {
      roomClassCache.set(rid, null);
      return null;
    }
    const geo = geoMap.get(rid);
    const liveThermal = geo ? getLiveRoomTemperatureAt(state, geo.sampleX, geo.sampleY) : null;
    const liveTemp =
      liveThermal && Number.isFinite(liveThermal.roomTemp) ? liveThermal.roomTemp : report.roomTemp;
    const classified = classifyDoorSignboardRoom(roomInfo.kind, roomInfo.hasCooler, report, liveTemp);
    const entry = classified ? { ...classified, dynamicFunction: report.dynamicFunction } : null;
    roomClassCache.set(rid, entry);
    return entry;
  };

  const w = idx.width;
  const h = idx.height;
  const grid = idx.roomGrid;
  const badges: DoorSignboardBadge[] = [];

  for (let i = 0; i < doors.length; i++) {
    const door = doors[i];
    if (
      !door.structure ||
      door.structure.type !== 'door' ||
      door.structure.hp <= 0 ||
      door.designation === 'deconstruct'
    ) {
      continue;
    }

    let bestRoomId = -1;
    let bestInDx = 0;
    let bestInDy = -1;
    let bestClass: NonNullable<ReturnType<typeof getRoomClassification>> | null = null;

    for (let d = 0; d < DOOR_CARDINAL_DIRS.length; d++) {
      const dx = DOOR_CARDINAL_DIRS[d][0];
      const dy = DOOR_CARDINAL_DIRS[d][1];
      const nx = door.x + dx;
      const ny = door.y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const rid = grid[ny * w + nx];
      if (rid <= 0) continue;
      const cls = getRoomClassification(rid);
      if (!cls) continue;
      if (
        !bestClass ||
        cls.priority > bestClass.priority ||
        (cls.priority === bestClass.priority && rid < bestRoomId)
      ) {
        bestClass = cls;
        bestRoomId = rid;
        bestInDx = dx;
        bestInDy = dy;
      }
    }

    if (!bestClass || bestRoomId <= 0) continue;

    // Resolve exterior porch threshold direction: prefer opposite side of the hall if outdoors
    let outDx = -bestInDx;
    let outDy = -bestInDy;
    const oppX = door.x + outDx;
    const oppY = door.y + outDy;
    const isOutdoorNonWall = (tx: number, ty: number) => {
      if (tx < 0 || tx >= w || ty < 0 || ty >= h) return false;
      if (grid[ty * w + tx] > 0) return false;
      return !isWallLike(state.tiles[ty]?.[tx]);
    };
    if (!isOutdoorNonWall(oppX, oppY)) {
      for (let d = 0; d < DOOR_CARDINAL_DIRS.length; d++) {
        const dx = DOOR_CARDINAL_DIRS[d][0];
        const dy = DOOR_CARDINAL_DIRS[d][1];
        if (isOutdoorNonWall(door.x + dx, door.y + dy)) {
          outDx = dx;
          outDy = dy;
          break;
        }
      }
    }

    const vertWall =
      isWallLike(state.tiles[door.y - 1]?.[door.x]) ||
      isWallLike(state.tiles[door.y + 1]?.[door.x]);

    const porchX = Number((door.x + 0.5 + outDx * 0.72).toFixed(2));
    const porchY = Number((door.y + 0.5 + outDy * 0.72).toFixed(2));

    badges.push({
      id: `door_sign:${door.x},${door.y}`,
      x: door.x,
      y: door.y,
      roomId: bestRoomId,
      kind: bestClass.kind,
      emblem: bestClass.emblem,
      dynamicFunction: bestClass.dynamicFunction,
      isColdCellar: bestClass.isColdCellar,
      vertWall,
      outDx,
      outDy,
      porchX,
      porchY,
    });
  }

  badges.sort((a, b) => a.y - b.y || a.x - b.x);
  return badges;
}

/**
 * Pure read-only resolver for the elected Colony Leader's pawn ID.
 * Checks `state.leadership?.leaderId`, `state.civicLife?.leaderId`, `state.mayorId`,
 * and `pawn.isMayor` without mutating state.
 */
export function resolveElectedLeaderId(state: GameState): string | null {
  const ext = state as GameState & {
    leadership?: { leaderId?: string | null; mayorId?: string | null };
    civicLife?: { leaderId?: string | null };
  };
  const candidateId =
    ext.leadership?.leaderId ??
    ext.leadership?.mayorId ??
    ext.civicLife?.leaderId ??
    state.mayorId ??
    null;

  if (typeof candidateId === 'string' && candidateId.length > 0) {
    for (let i = 0; i < state.pawns.length; i++) {
      const p = state.pawns[i];
      if (p.id === candidateId && p.faction === 'colony' && !p.dead) {
        return p.id;
      }
    }
  }

  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction === 'colony' && !p.dead && p.isMayor) {
      return p.id;
    }
  }
  return null;
}

/**
 * Pure read-only helper checking whether a living colonist or physical Inn guest (`inn_*`)
 * is currently recreating or socializing at or inside a built `tavern_bar`, `hearth_cafe`, or `game_hall`.
 */
export function findActiveVenuePatronEffect(
  state: GameState,
  pawn: Pawn
): 'tavern' | 'cafe' | 'game_hall' | null {
  if (pawn.dead || pawn.downed || isResting(pawn)) return null;
  const isInnGuest = pawn.faction === 'visitor' || pawn.id.startsWith('inn_');
  if (pawn.faction !== 'colony' && !isInnGuest) return null;

  const jobType = pawn.job.type;
  const jobLabel = pawn.job.label ?? '';
  const isSocialOrRec =
    jobType === 'recreation' ||
    jobType === 'socialize' ||
    jobType === 'hearth' ||
    jobType === 'eat' ||
    (isInnGuest &&
      (jobType === 'idle' ||
        jobLabel.includes('Tavern') ||
        jobLabel.includes('Cafe') ||
        jobLabel.includes('Game')));

  if (!isSocialOrRec) return null;

  const idx = getColonyIndex(state);
  const tx = Math.floor(pawn.x);
  const ty = Math.floor(pawn.y);
  let venue: 'tavern' | 'cafe' | 'game_hall' | null = null;

  // 1. Check enclosed room under the patron
  if (tx >= 0 && tx < idx.width && ty >= 0 && ty < idx.height) {
    const rid = idx.roomGrid[ty * idx.width + tx];
    if (rid > 0) {
      const rKind = idx.rooms.get(rid)?.kind;
      if (rKind === 'tavern') venue = 'tavern';
      else if (rKind === 'cafe') venue = 'cafe';
      else if (rKind === 'entertainment') venue = 'game_hall';
    }
  }

  // 2. Fallback proximity check near built tavern_bar / hearth_cafe / game_hall stations
  if (!venue) {
    const checkStation = (
      kind: 'tavern_bar' | 'hearth_cafe' | 'game_hall',
      mapped: 'tavern' | 'cafe' | 'game_hall'
    ): boolean => {
      const tiles = idx.structureTiles[kind];
      if (!tiles || tiles.length === 0) return false;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (!t.structure || t.structure.hp <= 0 || t.designation === 'deconstruct') continue;
        if (
          (pawn.job.targetX === t.x && pawn.job.targetY === t.y) ||
          Math.hypot(pawn.x - (t.x + 0.5), pawn.y - (t.y + 0.5)) <= 2.8
        ) {
          venue = mapped;
          return true;
        }
      }
      return false;
    };
    checkStation('tavern_bar', 'tavern') ||
      checkStation('hearth_cafe', 'cafe') ||
      checkStation('game_hall', 'game_hall');
  }

  if (!venue) return null;
  // Colonists merely eating outside a cafe should not emit musical tavern notes
  if (!isInnGuest && jobType === 'eat' && venue !== 'cafe') return null;
  return venue;
}

// ============================================================================
// Wave 15: 2.5D Life-Stage Visuals & Bonded Family Hearth Ember Sparks
// ============================================================================

export type PawnVisualLifeStage = 'child' | 'youth' | 'adult' | 'elder';

export interface BondedFamilyHearthPair {
  aId: string;
  bId: string;
  relation: 'spouse' | 'family';
  midX: number;
  midY: number;
  hearthType: StructureType;
  distance: number;
}

const FAMILY_HEARTH_SPARK_STRUCTURES: readonly StructureType[] = [
  'campfire',
  'stove',
  'table',
  'tavern_bar',
  'hearth_cafe',
] as const;

export const MAX_FAMILY_HEARTH_PAIR_DIST = 2.2;
const MAX_FAMILY_HEARTH_ANCHOR_RADIUS = 3.2;

/**
 * Pure deterministic life-stage resolver for 2.5D map visuals.
 * Matches civicPolitics16 age bands (<12 child, <18 youth, >=58 elder).
 */
export function resolvePawnVisualLifeStage(pawn: Pawn): PawnVisualLifeStage {
  const explicit = (pawn as Pawn & { lifeStage?: string }).lifeStage;
  if (explicit === 'child' || explicit === 'youth' || explicit === 'adult' || explicit === 'elder') {
    return explicit;
  }
  const age = Number.isFinite(pawn.age) ? pawn.age! : pawn.isYouth ? 14 : 26;
  if (age < 12) return 'child';
  if (age < 18 || pawn.isYouth) return 'youth';
  if (age >= 58) return 'elder';
  return 'adult';
}

/**
 * Deterministic proportional body scale for 2.5D life-stage silhouettes.
 */
export function getLifeStageBodyScale(stage: PawnVisualLifeStage): number {
  if (stage === 'child') return 0.78;
  if (stage === 'youth') return 0.88;
  if (stage === 'elder') return 0.97;
  return 1.0;
}

/**
 * Pure read-only detector for bonded spouses or family members seated/standing
 * together (distance <= 2.2 tiles) near a hearth, dining table, or Tavern/Cafe.
 */
export function findBondedFamilyHearthPairs(state: GameState): BondedFamilyHearthPair[] {
  const idx = getColonyIndex(state);
  const anchors: Array<{ x: number; y: number; type: StructureType }> = [];
  for (let i = 0; i < FAMILY_HEARTH_SPARK_STRUCTURES.length; i++) {
    const kind = FAMILY_HEARTH_SPARK_STRUCTURES[i];
    const tiles = idx.structureTiles[kind];
    if (!tiles || tiles.length === 0) continue;
    for (let j = 0; j < tiles.length; j++) {
      const t = tiles[j];
      if (!t.structure || t.structure.hp <= 0 || t.designation === 'deconstruct') continue;
      anchors.push({ x: t.x + 0.5, y: t.y + 0.5, type: kind });
    }
  }
  if (anchors.length === 0) return [];

  const nearHearthColonists: Array<{ pawn: Pawn; hearthType: StructureType }> = [];
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (
      p.faction !== 'colony' ||
      p.dead ||
      p.downed ||
      p.drafted ||
      !isAtCamp(p) ||
      isResting(p)
    ) {
      continue;
    }
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    let matchedType: StructureType | null = null;
    for (let k = 0; k < anchors.length; k++) {
      const a = anchors[k];
      if (Math.hypot(p.x - a.x, p.y - a.y) <= MAX_FAMILY_HEARTH_ANCHOR_RADIUS) {
        matchedType = a.type;
        break;
      }
    }
    if (matchedType) {
      nearHearthColonists.push({ pawn: p, hearthType: matchedType });
    }
  }
  if (nearHearthColonists.length < 2) return [];

  const pairs: BondedFamilyHearthPair[] = [];
  for (let i = 0; i < nearHearthColonists.length; i++) {
    const entryA = nearHearthColonists[i];
    const a = entryA.pawn;
    const aMeta = a as Pawn & { parentIds?: string[] };
    for (let j = i + 1; j < nearHearthColonists.length; j++) {
      const entryB = nearHearthColonists[j];
      const b = entryB.pawn;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (!Number.isFinite(dist) || dist > MAX_FAMILY_HEARTH_PAIR_DIST) continue;

      const relAB = state.relationships?.[a.id]?.[b.id];
      const relBA = state.relationships?.[b.id]?.[a.id];
      const isSpouse = relAB?.status === 'spouse' && relBA?.status === 'spouse';
      const bMeta = b as Pawn & { parentIds?: string[] };
      const isFamily =
        Boolean(a.familyIds?.includes(b.id)) ||
        Boolean(b.familyIds?.includes(a.id)) ||
        Boolean(aMeta.parentIds?.includes(b.id)) ||
        Boolean(bMeta.parentIds?.includes(a.id));

      if (!isSpouse && !isFamily) continue;
      const orderedA = a.id < b.id ? a : b;
      const orderedB = a.id < b.id ? b : a;
      pairs.push({
        aId: orderedA.id,
        bId: orderedB.id,
        relation: isSpouse ? 'spouse' : 'family',
        midX: (a.x + b.x) * 0.5,
        midY: (a.y + b.y) * 0.5,
        hearthType: entryA.hearthType,
        distance: Number(dist.toFixed(3)),
      });
      if (pairs.length >= 16) return pairs;
    }
  }

  return pairs;
}

function drawBondedFamilyHearthSparks(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  animTime: number,
  zoom: number,
  reducedMotion: boolean,
  lowPerf: boolean
): void {
  if (zoom < MIN_ZOOM_IN_LIFE_ZOOM || lowPerf) return;
  const pairs = findBondedFamilyHearthPairs(state);
  if (pairs.length === 0) return;

  ctx.save();
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    const baseX = pair.midX * TILE_SIZE;
    const baseY = pair.midY * TILE_SIZE;
    if (!Number.isFinite(baseX) || !Number.isFinite(baseY)) continue;

    const seed = pawnIdHash(`${pair.aId}:${pair.bId}`);
    const cycle = reducedMotion ? 0.36 : (animTime * 0.46 + seed * 3.7) % 1;
    const fade = Math.sin(cycle * Math.PI);
    if (fade <= 0.08) continue;

    const mx = baseX + (reducedMotion ? 0 : Math.sin(cycle * Math.PI * 2 + seed * 5.1) * 1.5);
    const my = baseY - 15.5 - cycle * 9.5;
    if (!Number.isFinite(mx) || !Number.isFinite(my)) continue;

    // Subtle warm lantern-ember radial halo
    const glowR = 8.5;
    const halo = ctx.createRadialGradient(mx, my, 0.8, mx, my, glowR);
    halo.addColorStop(0, `rgba(251, 191, 36, ${(fade * 0.38).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.max(0.15, Math.min(0.95, fade * 0.92));
    if (pair.relation === 'spouse') {
      // Crisp warm floating amber-rose vector heart between bonded spouses
      const hs = 3.2;
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(mx, my + hs * 0.95);
      ctx.quadraticCurveTo(mx - hs * 1.45, my - hs * 0.15, mx - hs * 0.65, my - hs * 0.85);
      ctx.quadraticCurveTo(mx, my - hs * 1.15, mx, my - hs * 0.35);
      ctx.quadraticCurveTo(mx, my - hs * 1.15, mx + hs * 0.65, my - hs * 0.85);
      ctx.quadraticCurveTo(mx + hs * 1.45, my - hs * 0.15, mx, my + hs * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm golden inner glint
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(mx - hs * 0.35, my - hs * 0.32, 0.85, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Warm golden lantern ember diamond spark for family / parent-child hearth companionship
      const sr = 3.0 * (0.75 + fade * 0.25);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(mx, my - sr);
      ctx.lineTo(mx + sr * 0.55, my - sr * 0.2);
      ctx.lineTo(mx + sr * 0.9, my);
      ctx.lineTo(mx + sr * 0.55, my + sr * 0.2);
      ctx.lineTo(mx, my + sr);
      ctx.lineTo(mx - sr * 0.55, my + sr * 0.2);
      ctx.lineTo(mx - sr * 0.9, my);
      ctx.lineTo(mx - sr * 0.55, my - sr * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Trailing tiny rising amber ember mote
    const emberCycle = reducedMotion ? 0.62 : (cycle + 0.42) % 1;
    const emberFade = Math.sin(emberCycle * Math.PI);
    if (emberFade > 0.12) {
      const ex = baseX + Math.cos(emberCycle * Math.PI * 2 + seed * 4.3) * 4.2;
      const ey = baseY - 12.0 - emberCycle * 10.5;
      ctx.globalAlpha = emberFade * 0.78;
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSignboardEmblem(
  ctx: CanvasRenderingContext2D,
  emblem: DoorSignboardEmblem
): void {
  if (emblem === 'tankard') {
    // Amber tavern tankard + creamy foam cap
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(-3.0, -1.6, 5.0, 5.4, 1.0);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(2.2, 1.1, 1.6, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(-1.8, -2.0, 1.4, 0, Math.PI * 2);
    ctx.arc(0.0, -2.4, 1.5, 0, Math.PI * 2);
    ctx.arc(1.4, -1.9, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === 'teacup') {
    // Steaming hearth teacup + saucer
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.roundRect(-3.0, -0.4, 5.2, 3.6, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(2.4, 1.2, 1.2, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-3.8, 3.1, 6.8, 1.0);
    // Twin rising steam curls
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.88)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-1.4, -1.0);
    ctx.quadraticCurveTo(-2.3, -2.4, -1.0, -3.5);
    ctx.moveTo(0.8, -1.0);
    ctx.quadraticCurveTo(1.7, -2.4, 0.6, -3.5);
    ctx.stroke();
  } else if (emblem === 'anvil') {
    // Gleaming golden workshop anvil
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-4.2, -1.4);
    ctx.lineTo(3.2, -1.4);
    ctx.lineTo(2.4, 0.8);
    ctx.lineTo(1.5, 1.2);
    ctx.lineTo(2.8, 3.4);
    ctx.lineTo(-3.2, 3.4);
    ctx.lineTo(-1.8, 1.2);
    ctx.lineTo(-2.4, 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-2.6, -1.0, 4.6, 0.9);
  } else if (emblem === 'cross') {
    // Crisp white/red clinic cross
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-3.8, -3.2, 7.6, 6.8, 1.4);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-2.7, -0.8, 5.4, 2.0);
    ctx.fillRect(-1.0, -2.5, 2.0, 5.4);
  } else if (emblem === 'music') {
    // Entertainment hall musical note + ivory die pip
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-1.0, 2.2);
    ctx.lineTo(-1.0, -2.6);
    ctx.lineTo(2.6, -3.3);
    ctx.lineTo(2.6, 1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-2.1, 2.3, 1.35, 0, Math.PI * 2);
    ctx.arc(1.5, 1.5, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-3.8, -3.1, 1.5, 1.5);
  } else {
    // Cold Cellar 6-point frost crystal
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(0, 3.5);
    ctx.moveTo(-3.1, -1.8);
    ctx.lineTo(3.1, 1.8);
    ctx.moveTo(-3.1, 1.8);
    ctx.lineTo(3.1, -1.8);
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Renders wooden mounting brackets, gently swaying hall signboards, and warm dusk/night
 * porch lantern glow pools right outside built enclosed hall doors (`zoom >= 0.72`).
 */
function drawDoorSignboardsAndPorchLanterns(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  zoom: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(zoom) || zoom < MIN_DOOR_SIGNBOARD_ZOOM) return;
  const badges = computeDoorSignboardBadges(state);
  if (badges.length === 0) return;

  const safeT = Number.isFinite(animTime) ? animTime : 0;
  const showLanternGlow = darkness > 0.12;
  const nightStrength = showLanternGlow ? Math.min(1, (darkness - 0.12) / 0.34) : 0;

  ctx.save();
  for (let i = 0; i < badges.length; i++) {
    const badge = badges[i];
    if (
      badge.x < minX - 1 ||
      badge.x > maxX + 1 ||
      badge.y < minY - 1 ||
      badge.y > maxY + 1
    ) {
      continue;
    }

    // 1. Dusk/night warm radial porch lantern glow pool outside doorway threshold
    if (showLanternGlow) {
      const gx = badge.porchX * TILE_SIZE;
      const gy = badge.porchY * TILE_SIZE;
      const flicker = reducedMotion
        ? 0.94
        : 0.88 + Math.sin(safeT * 4.4 + badge.x * 1.9 + badge.y) * 0.08;
      const radius = TILE_SIZE * (0.95 + nightStrength * 0.45);
      const alpha = (0.14 + nightStrength * 0.22) * flicker;
      if (lowPerf) {
        ctx.fillStyle = `rgba(245, 174, 72, ${(alpha * 0.6).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, radius);
        grad.addColorStop(0, `rgba(253, 224, 130, ${(alpha * 1.15).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(245, 166, 66, ${(alpha * 0.65).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(245, 166, 66, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(gx, gy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Compact wooden bracket + gently swaying hanging signboard plaque above door lintel
    const px = badge.x * TILE_SIZE;
    const py = badge.y * TILE_SIZE;
    const pivotX = badge.vertWall
      ? px + TILE_SIZE * 0.5 + badge.outDx * 11
      : px + TILE_SIZE * 0.5 + 9;
    const pivotY = badge.vertWall ? py + 6.5 : py + 3.5;
    const sway = computeSignboardSwayAngle(badge.x, safeT, reducedMotion);

    // Timber wall post & horizontal wrought-iron bracket arm
    ctx.strokeStyle = '#291709';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(pivotX - (badge.vertWall ? badge.outDx * 5 : 8), pivotY);
    ctx.lineTo(pivotX + 3.5, pivotY);
    ctx.stroke();

    ctx.strokeStyle = '#7c4a21';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pivotX - (badge.vertWall ? badge.outDx * 5 : 8), pivotY);
    ctx.lineTo(pivotX + 3.5, pivotY);
    ctx.stroke();

    // Small glowing porch lantern bead mounted on bracket tip at dusk/night
    if (showLanternGlow) {
      const lx = pivotX + 3.8;
      const ly = pivotY + 2.2;
      ctx.fillStyle = '#fde68a';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(lx, ly, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Swaying hanging plaque
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(sway);

    // Two tiny hanging iron links
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-3.2, 0.5);
    ctx.lineTo(-3.2, 2.5);
    ctx.moveTo(3.2, 0.5);
    ctx.lineTo(3.2, 2.5);
    ctx.stroke();

    // Handcrafted wood signboard plaque
    const plaqueBg = badge.isColdCellar
      ? '#1b3852'
      : badge.kind === 'hospital'
        ? '#1d3c40'
        : '#5a3519';
    const plaqueBorder = badge.isColdCellar
      ? '#7dd3fc'
      : badge.kind === 'hospital'
        ? '#5eead4'
        : '#d9a453';

    ctx.fillStyle = plaqueBg;
    ctx.strokeStyle = '#1e1208';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-6.8, 2.2, 13.6, 11.2, 2.2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = plaqueBorder;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.roundRect(-5.9, 3.1, 11.8, 9.4, 1.5);
    ctx.stroke();

    // Crisp vector emblem centered on plaque
    ctx.translate(0, 7.8);
    drawSignboardEmblem(ctx, badge.emblem);

    ctx.restore();
  }
  ctx.restore();
}

// ============================================================================
// Wave 16: Festival Bunting & Lantern Garlands, Seasonal Motes & Raider Commander
// ============================================================================

export const MAX_SEASONAL_ATMOSPHERE_MOTES = 18;

export type SeasonalMoteKind =
  | 'spring_pollen'
  | 'summer_firefly'
  | 'autumn_leaf'
  | 'winter_snow';

export interface SeasonalAtmosphereMote {
  kind: SeasonalMoteKind;
  x: number;
  y: number;
  size: number;
  alpha: number;
  rotation: number;
  color: string;
  glow: boolean;
}

export interface FestivalGarlandSpan {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  flagCount: number;
  lanternCount: number;
}

const FESTIVAL_HUB_PRIORITY: readonly StructureType[] = [
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'campfire',
  'table',
  'stove',
];

const FESTIVAL_BUNTING_COLORS: readonly string[] = [
  '#f59e0b', // Frontier Amber
  '#dc2626', // Hearth Crimson
  '#fef3c7', // Warm Cream
  '#0d9488', // Oasis Teal
  '#fbbf24', // Marigold Gold
];

const SPRING_POLLEN_COLORS: readonly string[] = [
  '#fde68a',
  '#fbbf24',
  '#fef3c7',
  '#fbcfe8',
];

const AUTUMN_LEAF_COLORS: readonly string[] = [
  '#d97706',
  '#ea580c',
  '#b45309',
  '#dc2626',
];

const WINTER_SNOW_COLORS: readonly string[] = [
  '#f8fafc',
  '#e0f2fe',
  '#f1f5f9',
];

function positiveMod(value: number, span: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(span) || span <= 0) return 0;
  return ((value % span) + span) % span;
}

/**
 * Pure read-only resolver for the active Raider Commander leading an active raid wave:
 * selects the highest-HP standing hostile raider at camp (tie-breaking by maxHp, then first in roster).
 */
export function resolveRaiderCommanderId(state: GameState): string | null {
  let best: Pawn | null = null;
  let bestHp = -1;
  let bestMaxHp = -1;

  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction !== 'raider' || p.dead || p.downed || !isAtCamp(p)) continue;
    const hp = Number.isFinite(p.hp) ? p.hp : 0;
    const maxHp = Number.isFinite(p.maxHp) ? p.maxHp : hp;
    if (
      best === null ||
      hp > bestHp ||
      (hp === bestHp && maxHp > bestMaxHp)
    ) {
      best = p;
      bestHp = hp;
      bestMaxHp = maxHp;
    }
  }
  return best ? best.id : null;
}

/**
 * Pure read-only planner for overhead colony festival bunting & warm lantern garland spans
 * strung across the central hearth/tavern square on active festival days (`isColonyFestivalDay(state)`).
 */
export function computeFestivalGarlandSpans(state: GameState): FestivalGarlandSpan[] {
  if (!isColonyFestivalDay(state)) return [];

  const idx = getColonyIndex(state);
  const anchors: Array<{ x: number; y: number; priority: number }> = [];
  for (let pIdx = 0; pIdx < FESTIVAL_HUB_PRIORITY.length; pIdx++) {
    const st = FESTIVAL_HUB_PRIORITY[pIdx];
    const tiles = idx.structureTiles[st];
    if (!tiles || tiles.length === 0) continue;
    for (let j = 0; j < tiles.length; j++) {
      const t = tiles[j];
      if (!t.structure || t.structure.hp <= 0 || t.designation === 'deconstruct') continue;
      anchors.push({ x: t.x + 0.5, y: t.y + 0.5, priority: pIdx });
      if (anchors.length >= 12) break;
    }
    if (anchors.length >= 12) break;
  }

  const maxW = Math.max(2, state.width - 0.5);
  const maxH = Math.max(2, state.height - 0.5);
  const clampX = (v: number) => Math.max(0.5, Math.min(maxW, v));
  const clampY = (v: number) => Math.max(0.5, Math.min(maxH, v));

  const spans: FestivalGarlandSpan[] = [];
  if (anchors.length >= 2) {
    const usedPairs = new Set<string>();
    for (let i = 0; i < anchors.length && spans.length < 3; i++) {
      const a = anchors[i];
      let bestJ = -1;
      let bestDist = Infinity;
      for (let j = i + 1; j < anchors.length; j++) {
        const b = anchors[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 1.4 || d > 7.5) continue;
        const key = `${i}:${j}`;
        if (usedPairs.has(key)) continue;
        if (d < bestDist) {
          bestDist = d;
          bestJ = j;
        }
      }
      if (bestJ !== -1) {
        usedPairs.add(`${i}:${bestJ}`);
        const b = anchors[bestJ];
        const flagCount = Math.max(5, Math.min(7, Math.round(bestDist * 1.35)));
        const lanternCount = bestDist >= 3.2 ? 3 : 2;
        spans.push({
          x0: clampX(a.x),
          y0: clampY(a.y - 0.55),
          x1: clampX(b.x),
          y1: clampY(b.y - 0.55),
          flagCount,
          lanternCount,
        });
      }
    }
  }

  if (spans.length === 0) {
    let cx = state.width * 0.5;
    let cy = state.height * 0.5;
    if (anchors.length >= 1) {
      cx = anchors[0].x;
      cy = anchors[0].y;
    } else {
      let sumX = 0;
      let sumY = 0;
      let count = 0;
      for (let i = 0; i < state.pawns.length; i++) {
        const p = state.pawns[i];
        if (p.faction === 'colony' && !p.dead && isAtCamp(p) && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          sumX += p.x;
          sumY += p.y;
          count++;
        }
      }
      if (count > 0) {
        cx = sumX / count;
        cy = sumY / count;
      }
    }
    spans.push({
      x0: clampX(cx - 2.1),
      y0: clampY(cy - 1.15),
      x1: clampX(cx + 2.1),
      y1: clampY(cy - 0.85),
      flagCount: 6,
      lanternCount: 3,
    });
    spans.push({
      x0: clampX(cx - 1.75),
      y0: clampY(cy + 0.95),
      x1: clampX(cx + 1.85),
      y1: clampY(cy - 1.25),
      flagCount: 5,
      lanternCount: 2,
    });
  }

  return spans;
}

function drawFestivalGarlands(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const spans = computeFestivalGarlandSpans(state);
  if (spans.length === 0) return;

  const safeT = Number.isFinite(animTime) ? animTime : 0;
  const nightBoost = Math.max(0, Math.min(1, darkness / 0.45));

  ctx.save();
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    const spanMinX = Math.min(span.x0, span.x1);
    const spanMaxX = Math.max(span.x0, span.x1);
    const spanMinY = Math.min(span.y0, span.y1);
    const spanMaxY = Math.max(span.y0, span.y1);
    if (
      spanMaxX < minX - 2 ||
      spanMinX > maxX + 2 ||
      spanMaxY < minY - 2 ||
      spanMinY > maxY + 2
    ) {
      continue;
    }

    const x0 = span.x0 * TILE_SIZE;
    const y0 = span.y0 * TILE_SIZE;
    const x1 = span.x1 * TILE_SIZE;
    const y1 = span.y1 * TILE_SIZE;
    const distPx = Math.hypot(x1 - x0, y1 - y0);
    if (!Number.isFinite(distPx) || distPx < 8) continue;

    const breeze = reducedMotion ? 0 : Math.sin(safeT * 2.1 + i * 1.7) * 1.6;
    const sag = Math.min(22, distPx * 0.14) + breeze;
    const ctrlX = (x0 + x1) * 0.5;
    const ctrlY = (y0 + y1) * 0.5 + sag;

    // 1. Overhead hemp garland cord + timber anchor pins
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
    ctx.stroke();

    ctx.fillStyle = '#5c381b';
    ctx.beginPath();
    ctx.arc(x0, y0, 2.4, 0, Math.PI * 2);
    ctx.arc(x1, y1, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Helper to evaluate point along quadratic Bezier
    const pointAt = (t: number) => {
      const u = 1 - t;
      return {
        x: u * u * x0 + 2 * u * t * ctrlX + t * t * x1,
        y: u * u * y0 + 2 * u * t * ctrlY + t * t * y1,
      };
    };

    // 2. Triangular warm frontier festival bunting flags strung along the cord
    const flags = span.flagCount;
    for (let f = 0; f < flags; f++) {
      const t0 = (f + 0.35) / (flags + 0.7);
      const t1 = (f + 1.05) / (flags + 0.7);
      const pA = pointAt(t0);
      const pB = pointAt(t1);
      const midX = (pA.x + pB.x) * 0.5;
      const midY = (pA.y + pB.y) * 0.5;
      const flutter = reducedMotion ? 0 : Math.sin(safeT * 3.6 + i * 2.1 + f * 1.1) * 1.3;
      const tipX = midX + flutter;
      const tipY = midY + 8.2;

      ctx.fillStyle = FESTIVAL_BUNTING_COLORS[(i * 3 + f) % FESTIVAL_BUNTING_COLORS.length];
      ctx.strokeStyle = 'rgba(41, 23, 9, 0.75)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.lineTo(tipX, tipY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 3. Glowing warm amber hanging lanterns along the garland
    const lanterns = span.lanternCount;
    for (let l = 0; l < lanterns; l++) {
      const tl = (l + 1) / (lanterns + 1);
      const pt = pointAt(tl);
      const swayX = reducedMotion ? 0 : Math.sin(safeT * 2.8 + i * 1.9 + l * 2.4) * 0.9;
      const lx = pt.x + swayX;
      const ly = pt.y + 6.5;
      const flick = reducedMotion
        ? 0.94
        : 0.88 + Math.sin(safeT * 4.5 + i * 2.7 + l * 1.8) * 0.09;
      const haloR = 13.5 + nightBoost * 8.5;
      const haloAlpha = (0.18 + nightBoost * 0.24) * flick;

      if (lowPerf) {
        ctx.fillStyle = `rgba(251, 191, 36, ${(haloAlpha * 0.65).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, haloR * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(lx, ly, 1.2, lx, ly, haloR);
        grad.addColorStop(0, `rgba(254, 240, 138, ${(haloAlpha * 1.2).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(245, 158, 11, ${(haloAlpha * 0.62).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hanging cord & brass lantern cap
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(lx, ly - 3.2);
      ctx.stroke();

      ctx.fillStyle = '#78350f';
      ctx.fillRect(lx - 2.4, ly - 3.6, 4.8, 1.5);

      // Warm amber glowing lantern globe
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 3.1, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(lx - 0.5, ly - 0.5, 1.3, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Pure deterministic seasonal atmosphere mote planner (`<= 18` subtle particles, sin/cos phase from `gameTime`).
 * - Spring: gentle drifting golden pollen & blossom petals
 * - Summer: warm twilight fireflies (only at dusk/night)
 * - Autumn: drifting tumbling autumn leaves
 * - Winter: crisp drifting snow motes
 */
export function computeSeasonalAtmosphereMotes(
  state: Pick<GameState, 'season' | 'hour' | 'mapSeed'>,
  width: number,
  height: number,
  darkness: number,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean
): SeasonalAtmosphereMote[] {
  if (
    lowPerf ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return [];
  }

  const season = state.season ?? 'spring';
  const hour = Number.isFinite(state.hour) ? ((state.hour % 24) + 24) % 24 : 12;
  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const seed = Number.isFinite(state.mapSeed) ? (state.mapSeed as number) % 997 : 0;

  let kind: SeasonalMoteKind;
  let count: number;
  if (season === 'spring') {
    kind = 'spring_pollen';
    count = 12;
  } else if (season === 'summer') {
    const isTwilightOrNight = darkness > 0.08 || hour >= 18 || hour < 6;
    if (!isTwilightOrNight) return [];
    kind = 'summer_firefly';
    count = 14;
  } else if (season === 'autumn') {
    kind = 'autumn_leaf';
    count = 14;
  } else {
    kind = 'winter_snow';
    count = 16;
  }

  const capped = Math.min(MAX_SEASONAL_ATMOSPHERE_MOTES, count);
  const spanX = width + 48;
  const spanY = height + 48;
  const motes: SeasonalAtmosphereMote[] = [];

  for (let i = 0; i < capped; i++) {
    const phase = i * 1.6180339 + seed * 0.137;
    const baseX = positiveMod(i * 107.3 + seed * 19.7, spanX);
    const baseY = positiveMod(i * 71.9 + seed * 13.1, spanY);

    let x: number;
    let y: number;
    let size: number;
    let alpha: number;
    let rotation: number;
    let color: string;
    let glow = false;

    if (kind === 'spring_pollen') {
      const driftX = safeT * (9.5 + (i % 4) * 2.1) + Math.sin(safeT * 0.75 + phase) * 18;
      const driftY = safeT * (4.2 + (i % 3) * 1.4) + Math.cos(safeT * 0.9 + phase * 1.3) * 12;
      x = positiveMod(baseX + driftX, spanX) - 24;
      y = positiveMod(baseY + driftY, spanY) - 24;
      size = 1.6 + (i % 3) * 0.55;
      alpha = 0.34 + 0.22 * (Math.sin(safeT * 1.4 + phase) * 0.5 + 0.5);
      rotation = safeT * 0.5 + phase;
      color = SPRING_POLLEN_COLORS[i % SPRING_POLLEN_COLORS.length];
    } else if (kind === 'summer_firefly') {
      const driftX = Math.sin(safeT * 0.52 + phase) * 34 + Math.cos(safeT * 0.28 + phase * 0.7) * 16;
      const driftY = Math.cos(safeT * 0.44 + phase * 1.1) * 24 + Math.sin(safeT * 0.22 + phase) * 10;
      x = positiveMod(baseX + driftX, Math.max(16, width - 32)) + 16;
      y = positiveMod(baseY + driftY, Math.max(16, height - 48)) + 24;
      size = 1.9 + (i % 2) * 0.55;
      const pulse = Math.sin(safeT * 2.1 + phase * 1.9) * 0.5 + 0.5;
      alpha = 0.28 + 0.56 * pulse;
      rotation = 0;
      color = i % 3 === 0 ? '#fde047' : '#fbbf24';
      glow = true;
    } else if (kind === 'autumn_leaf') {
      const driftX = safeT * (14.0 + (i % 4) * 3.0) + Math.sin(safeT * 1.15 + phase) * 24;
      const driftY = safeT * (16.5 + (i % 3) * 3.8) + Math.cos(safeT * 0.95 + phase) * 9;
      x = positiveMod(baseX + driftX, spanX) - 24;
      y = positiveMod(baseY + driftY, spanY) - 24;
      size = 2.8 + (i % 3) * 0.65;
      alpha = 0.48 + 0.2 * (Math.cos(safeT * 1.2 + phase) * 0.5 + 0.5);
      rotation = safeT * (1.1 + (i % 3) * 0.35) + phase;
      color = AUTUMN_LEAF_COLORS[i % AUTUMN_LEAF_COLORS.length];
    } else {
      const driftX = safeT * (6.5 + (i % 3) * 2.2) + Math.sin(safeT * 0.85 + phase) * 16;
      const driftY = safeT * (19.0 + (i % 4) * 4.0);
      x = positiveMod(baseX + driftX, spanX) - 24;
      y = positiveMod(baseY + driftY, spanY) - 24;
      size = 1.5 + (i % 3) * 0.55;
      alpha = 0.44 + 0.26 * (Math.sin(safeT * 1.3 + phase) * 0.5 + 0.5);
      rotation = 0;
      color = WINTER_SNOW_COLORS[i % WINTER_SNOW_COLORS.length];
    }

    motes.push({
      kind,
      x,
      y,
      size,
      alpha: Math.max(0.1, Math.min(0.9, alpha)),
      rotation,
      color,
      glow,
    });
  }

  return motes;
}

function drawSeasonalAtmosphereMotes(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  darkness: number,
  animTime: number,
  reducedMotion: boolean,
  lowPerf: boolean
): void {
  const motes = computeSeasonalAtmosphereMotes(
    state,
    width,
    height,
    darkness,
    animTime,
    reducedMotion,
    lowPerf
  );
  if (motes.length === 0) return;

  ctx.save();
  for (let i = 0; i < motes.length; i++) {
    const m = motes[i];
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || !Number.isFinite(m.size)) continue;

    if (m.kind === 'autumn_leaf') {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rotation);
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, m.size * 1.35, m.size * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-m.size * 1.1, 0);
      ctx.lineTo(m.size * 1.1, 0);
      ctx.stroke();
      ctx.restore();
    } else if (m.kind === 'summer_firefly') {
      ctx.globalAlpha = m.alpha * 0.34;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = Math.min(0.95, m.alpha + 0.14);
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.kind === 'spring_pollen') {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rotation);
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, m.size * 1.15, m.size * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ============================================================================
// Wave 19: 2.5D Living Town Square — Dynamic Chimney Smoke, Market Stall
// Canopies & Trade Crates, Frontier Relic Pedestals & Twilight Lanterns
// ============================================================================

export const MAX_CHIMNEY_SMOKE_SOURCES = 8;
export const MAX_CHIMNEY_SMOKE_PUFFS = 28;
export const MAX_CHIMNEY_EMBER_SPARKS = 16;

export type ChimneySourceKind = 'stove' | 'campfire' | 'hearth' | 'forge';

export interface ChimneySmokePuff {
  sourceKind: ChimneySourceKind;
  tileX: number;
  tileY: number;
  wx: number;
  wy: number;
  radius: number;
  alpha: number;
  warmTint: string;
  isEmber: boolean;
}

export interface ChimneySmokeOptions {
  lowPerf?: boolean;
  reducedMotion?: boolean;
  powered?: boolean;
  darkness?: number;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
}

export interface MarketStallAnchor {
  active: boolean;
  anchorX: number;
  anchorY: number;
  reason: 'trade_beacon' | 'active_trader' | 'artisan_contract';
  hasTradeBeacon: boolean;
  hasActiveTrader: boolean;
  openContractCount: number;
}

export type FrontierRelicVisualId =
  | 'archon_solar_lens'
  | 'orbital_star_compass'
  | 'cryo_seed_vault';

export interface RelicMonumentPlacement {
  relicId: FrontierRelicVisualId;
  tileX: number;
  tileY: number;
}

export interface LivingPawnMotion {
  breathOffsetY: number;
  swayRad: number;
}

const VALID_FRONTIER_RELIC_IDS: readonly FrontierRelicVisualId[] = [
  'archon_solar_lens',
  'orbital_star_compass',
  'cryo_seed_vault',
];

function isFrontierRelicVisualId(value: unknown): value is FrontierRelicVisualId {
  return (
    value === 'archon_solar_lens' ||
    value === 'orbital_star_compass' ||
    value === 'cryo_seed_vault'
  );
}

function isIntactTileStructure(tile: Tile | undefined): boolean {
  return Boolean(
    tile &&
      tile.structure &&
      tile.structure.hp > 0 &&
      tile.designation !== 'deconstruct'
  );
}

function isAfterDuskHour(hourInput: number): boolean {
  const hour = Number.isFinite(hourInput) ? positiveMod(hourInput, 24) : 12;
  return hour >= 19 || hour < 6;
}

/**
 * Pure deterministic planner for layered curling warm smoke puffs (plus rising amber
 * ember sparks at dusk/night) rising from active `stove`, `campfire`, `hearth` (`hearth_cafe`),
 * and `forge` structures. Gracefully culled in `lowPerf` and capped for mobile FPS.
 */
export function computeChimneySmokePuffs(
  state: GameState,
  animTime: number,
  opts?: ChimneySmokeOptions
): ChimneySmokePuff[] {
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  if (lowPerf) return [];

  const reducedMotion = Boolean(opts?.reducedMotion ?? state.hudPrefs?.reducedMotion);
  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const powered = opts?.powered ?? getColonyPower(state).powered;
  const darkness =
    opts?.darkness !== undefined && Number.isFinite(opts.darkness)
      ? opts.darkness
      : computeNightDarkness(state);
  const isDuskOrNight = darkness > 0.08 || isAfterDuskHour(state.hour);

  const minX = opts?.minX !== undefined && Number.isFinite(opts.minX) ? opts.minX : -1;
  const maxX = opts?.maxX !== undefined && Number.isFinite(opts.maxX) ? opts.maxX : state.width + 1;
  const minY = opts?.minY !== undefined && Number.isFinite(opts.minY) ? opts.minY : -1;
  const maxY = opts?.maxY !== undefined && Number.isFinite(opts.maxY) ? opts.maxY : state.height + 1;

  const idx = getColonyIndex(state);
  const structureMap = idx.structureTiles as Record<string, Tile[] | undefined>;
  const sources: Array<{ kind: ChimneySourceKind; tile: Tile }> = [];

  const collectKind = (key: string, kind: ChimneySourceKind, checkStoveActive = false) => {
    const list = structureMap[key];
    if (!list || list.length === 0) return;
    for (let i = 0; i < list.length && sources.length < MAX_CHIMNEY_SMOKE_SOURCES; i++) {
      const tile = list[i];
      if (!isIntactTileStructure(tile)) continue;
      if (tile.x < minX - 1 || tile.x > maxX + 1 || tile.y < minY - 2 || tile.y > maxY + 2) {
        continue;
      }
      if (checkStoveActive && !powered) {
        const stoveInUse = state.pawns.some(
          (p) =>
            !p.dead &&
            !p.downed &&
            p.job.type === 'cook' &&
            ((p.job.targetX === tile.x && p.job.targetY === tile.y) ||
              Math.hypot(p.x - (tile.x + 0.5), p.y - (tile.y + 0.5)) <= 1.6)
        );
        if (!stoveInUse) continue;
      }
      sources.push({ kind, tile });
    }
  };

  collectKind('forge', 'forge');
  collectKind('hearth', 'hearth');
  collectKind('hearth_cafe', 'hearth');
  collectKind('campfire', 'campfire');
  collectKind('stove', 'stove', true);

  if (sources.length === 0) return [];

  const puffs: ChimneySmokePuff[] = [];
  let smokeCount = 0;
  let emberCount = 0;

  for (let sIdx = 0; sIdx < sources.length; sIdx++) {
    const src = sources[sIdx];
    const seed = tileHash(src.tile.x + 11, src.tile.y + 29);
    const baseWx =
      (src.tile.x + (src.kind === 'forge' ? 0.36 : src.kind === 'stove' ? 0.34 : 0.5)) * TILE_SIZE;
    const baseWy =
      (src.tile.y + (src.kind === 'forge' ? 0.08 : src.kind === 'stove' ? 0.16 : 0.18)) * TILE_SIZE;

    const riseHeight = src.kind === 'forge' ? 32 : src.kind === 'hearth' ? 28 : 24;
    const riseSpeed = src.kind === 'forge' ? 0.36 : src.kind === 'campfire' ? 0.32 : 0.28;
    const warmTint =
      src.kind === 'forge'
        ? '#d6ccc2'
        : src.kind === 'stove'
          ? '#f5ebe0'
          : src.kind === 'hearth'
            ? '#efe3d2'
            : '#e7dccb';

    const puffsPerSource = 3;
    for (let i = 0; i < puffsPerSource; i++) {
      if (smokeCount >= MAX_CHIMNEY_SMOKE_PUFFS) break;
      const phase = positiveMod(safeT * riseSpeed + seed * 3.7 + i / puffsPerSource, 1);
      const fade = Math.sin(phase * Math.PI);
      if (fade <= 0.04) continue;
      const curlX =
        Math.sin(phase * Math.PI * 2.1 + seed * 6.283 + i * 1.4) * (3.2 + phase * 6.8) +
        phase * 5.2;
      const wx = baseWx + curlX;
      const wy = baseWy - 5 - phase * riseHeight;
      const radius = 3.0 + phase * (src.kind === 'forge' ? 5.6 : 4.5);
      const alpha = fade * (src.kind === 'forge' ? 0.34 : 0.28);

      puffs.push({
        sourceKind: src.kind,
        tileX: src.tile.x,
        tileY: src.tile.y,
        wx,
        wy,
        radius,
        alpha,
        warmTint,
        isEmber: false,
      });
      smokeCount++;
    }

    if (isDuskOrNight) {
      const embersPerSource = 2;
      for (let e = 0; e < embersPerSource; e++) {
        if (emberCount >= MAX_CHIMNEY_EMBER_SPARKS) break;
        const ePhase = positiveMod(safeT * 0.62 + seed * 5.1 + e * 0.48 + 0.17, 1);
        const eFade = Math.sin(ePhase * Math.PI);
        if (eFade <= 0.06) continue;
        const weaveX =
          Math.sin(ePhase * Math.PI * 3.2 + seed * 9.1 + e * 2.6) * (2.6 + ePhase * 4.8) +
          ePhase * 3.0;
        const wx = baseWx + weaveX;
        const wy = baseWy - 4 - ePhase * (riseHeight * 0.92);
        const radius = (src.kind === 'forge' ? 1.65 : 1.35) * (1 - ePhase * 0.42);
        const alpha = eFade * 0.88;
        puffs.push({
          sourceKind: src.kind,
          tileX: src.tile.x,
          tileY: src.tile.y,
          wx,
          wy,
          radius,
          alpha,
          warmTint: ePhase < 0.45 ? '#fde047' : '#fb923c',
          isEmber: true,
        });
        emberCount++;
      }
    }
  }

  return puffs;
}

/**
 * Renders deterministic curling chimney smoke puffs and dusk/night amber ember sparks.
 */
export function drawChimneySmokePuffs(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  powered: boolean,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const puffs = computeChimneySmokePuffs(state, animTime, {
    lowPerf,
    reducedMotion,
    powered,
    darkness,
    minX,
    maxX,
    minY,
    maxY,
  });
  if (puffs.length === 0) return;

  ctx.save();
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    if (!Number.isFinite(p.wx) || !Number.isFinite(p.wy) || !Number.isFinite(p.radius)) continue;
    if (p.isEmber) {
      // Soft amber ember halo + bright glowing core
      ctx.globalAlpha = Math.max(0.08, Math.min(0.95, p.alpha * 0.36));
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(p.wx, p.wy, p.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = Math.max(0.12, Math.min(0.98, p.alpha));
      ctx.fillStyle = p.warmTint;
      ctx.beginPath();
      ctx.arc(p.wx, p.wy, p.radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Layered twin-lobe curling warm smoke puff
      ctx.globalAlpha = Math.max(0.04, Math.min(0.65, p.alpha));
      ctx.fillStyle = p.warmTint;
      ctx.beginPath();
      ctx.arc(p.wx, p.wy, p.radius, 0, Math.PI * 2);
      ctx.arc(p.wx + p.radius * 0.52, p.wy - p.radius * 0.22, p.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = Math.max(0.02, Math.min(0.45, p.alpha * 0.55));
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(p.wx - p.radius * 0.25, p.wy - p.radius * 0.25, p.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Pure read-only town-square anchor resolver used by market stalls and relic pedestals.
 */
function resolveLivingSquareHub(state: GameState): { x: number; y: number } {
  const idx = getColonyIndex(state);
  const structureMap = idx.structureTiles as Record<string, Tile[] | undefined>;
  const priority = ['tavern_bar', 'hearth_cafe', 'campfire', 'table', 'stove'];
  for (let i = 0; i < priority.length; i++) {
    const list = structureMap[priority[i]];
    if (!list) continue;
    for (let j = 0; j < list.length; j++) {
      if (isIntactTileStructure(list[j])) {
        return { x: list[j].x + 0.5, y: list[j].y + 0.5 };
      }
    }
  }
  if (Number.isFinite(idx.colonyCenterX) && Number.isFinite(idx.colonyCenterY) && idx.colonyCenterX > 0) {
    return { x: idx.colonyCenterX, y: idx.colonyCenterY };
  }
  return { x: Math.max(2, state.width * 0.5), y: Math.max(2, state.height * 0.5) };
}

function isOpenWalkableGround(state: GameState, tx: number, ty: number): boolean {
  if (tx < 1 || tx >= state.width - 1 || ty < 1 || ty >= state.height - 1) return false;
  const tile = state.tiles[ty]?.[tx];
  if (!tile) return false;
  if (tile.terrain === 'water') return false;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return false;
  if (tile.structure) return false;
  return true;
}

/**
 * Pure read-only resolver for Market Stall Striped Canopies & Stacked Trade Crates.
 * Activates when a Trade Beacon (`trade_beacon`) exists, an active trader is present,
 * or at least one Artisan Guild Contract is open.
 */
export function computeMarketStallAnchor(state: GameState): MarketStallAnchor | null {
  const idx = getColonyIndex(state);
  const structureMap = idx.structureTiles as Record<string, Tile[] | undefined>;
  const beaconTiles = structureMap['trade_beacon'];
  let beaconTile: Tile | null = null;
  if (beaconTiles) {
    for (let i = 0; i < beaconTiles.length; i++) {
      if (isIntactTileStructure(beaconTiles[i])) {
        beaconTile = beaconTiles[i];
        break;
      }
    }
  }
  const hasTradeBeacon = beaconTile !== null;

  let traderPawn: Pawn | null = null;
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction === 'trader' && !p.dead && isAtCamp(p)) {
      traderPawn = p;
      break;
    }
  }
  const hasActiveTrader = Boolean(state.trader?.available) || traderPawn !== null;

  const extState = state as GameState & {
    artisanContracts?: Array<{ status?: string }>;
  };
  let openContractCount = 0;
  if (Array.isArray(extState.artisanContracts)) {
    for (let i = 0; i < extState.artisanContracts.length; i++) {
      if (extState.artisanContracts[i]?.status === 'open') openContractCount++;
    }
  }

  if (!hasTradeBeacon && !hasActiveTrader && openContractCount === 0) {
    return null;
  }

  const reason: MarketStallAnchor['reason'] = hasTradeBeacon
    ? 'trade_beacon'
    : hasActiveTrader
      ? 'active_trader'
      : 'artisan_contract';

  let baseX: number;
  let baseY: number;
  if (beaconTile) {
    baseX = beaconTile.x + 0.5;
    baseY = beaconTile.y + 0.5;
  } else {
    const hub = resolveLivingSquareHub(state);
    baseX = hub.x;
    baseY = hub.y;
  }

  // Pick a clean adjacent outdoor tile beside the Trade Beacon or Tavern square
  const bx = Math.floor(baseX);
  const by = Math.floor(baseY);
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
    [0, -1],
    [2, 0],
  ];
  let anchorX = Math.max(1.5, Math.min(state.width - 1.5, baseX + 1.05));
  let anchorY = Math.max(1.5, Math.min(state.height - 1.5, baseY + 0.25));
  for (let i = 0; i < offsets.length; i++) {
    const cx = bx + offsets[i][0];
    const cy = by + offsets[i][1];
    if (isOpenWalkableGround(state, cx, cy)) {
      anchorX = cx + 0.5;
      anchorY = cy + 0.5;
      break;
    }
  }

  return {
    active: true,
    anchorX,
    anchorY,
    reason,
    hasTradeBeacon,
    hasActiveTrader,
    openContractCount,
  };
}

/**
 * Renders cozy striped frontier canvas awning accents & stacked timber supply crates
 * beside the Trade Beacon or Tavern square whenever trade activity is present.
 */
export function drawMarketStallAccents(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const anchor = computeMarketStallAnchor(state);
  if (!anchor) return;
  if (
    anchor.anchorX < minX - 2 ||
    anchor.anchorX > maxX + 2 ||
    anchor.anchorY < minY - 2 ||
    anchor.anchorY > maxY + 2
  ) {
    return;
  }

  const cx = anchor.anchorX * TILE_SIZE;
  const cy = anchor.anchorY * TILE_SIZE;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;

  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const breeze = reducedMotion ? 0 : Math.sin(safeT * 2.1 + anchor.anchorX * 1.7) * 0.7;

  ctx.save();

  // 1. Soft ground contact shadow beneath stall & supply crates
  ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - 1, cy + 12, 22, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Oak timber counter base & four corner support posts
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#3b1c08';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(cx - 17, cy + 1, 24, 9.5, 2);
  ctx.fill();
  ctx.stroke();

  // Warm plank top highlight
  ctx.fillStyle = '#b45309';
  ctx.fillRect(cx - 16, cy + 1.8, 22, 2.4);

  // Small trade wares on counter (oasis teal cloth bolt, ochre spice sack, brass coin scales)
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(cx - 13.5, cy - 0.8, 5.5, 3.2);
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.ellipse(cx - 4.5, cy + 0.8, 3.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(cx + 2.5, cy + 0.8, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Four stout wooden awning poles
  ctx.fillStyle = '#5c381b';
  ctx.fillRect(cx - 17.5, cy - 11.5, 2.2, 22);
  ctx.fillRect(cx + 5.2, cy - 11.5, 2.2, 22);

  // 3. Cozy striped frontier canvas awning canopy (crimson-terracotta & warm linen cream)
  const canopyX = cx - 19;
  const canopyY = cy - 15.5 + breeze * 0.35;
  const canopyW = 28;
  const canopyH = 11.5;
  const stripeCount = 5;
  const stripeW = canopyW / stripeCount;

  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b91c1c' : '#fef3c7';
    ctx.fillRect(canopyX + i * stripeW, canopyY, stripeW + 0.3, canopyH);
  }

  // Sunlit top ridge highlight + crisp dark outline
  ctx.fillStyle = 'rgba(255, 251, 235, 0.22)';
  ctx.fillRect(canopyX + 1, canopyY + 1, canopyW - 2, 2.4);
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(canopyX, canopyY, canopyW, canopyH);

  // Scalloped front valance trim (simplified cleanly in lowPerf)
  if (!lowPerf) {
    for (let i = 0; i < stripeCount; i++) {
      const sx = canopyX + (i + 0.5) * stripeW;
      const sy = canopyY + canopyH + breeze * 0.25;
      ctx.fillStyle = i % 2 === 0 ? '#991b1b' : '#fde68a';
      ctx.beginPath();
      ctx.arc(sx, sy, stripeW * 0.48, 0, Math.PI);
      ctx.fill();
    }
  }

  // 4. Stacked handcrafted timber supply crates beside the stall
  const drawCrate = (kx: number, ky: number, size: number, tint: string) => {
    ctx.fillStyle = tint;
    ctx.strokeStyle = '#3b1c08';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(kx, ky, size, size * 0.88, 1.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(254, 243, 199, 0.22)';
    ctx.fillRect(kx + 1.2, ky + 1.2, size - 2.4, 1.8);

    if (!lowPerf) {
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.65)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(kx + 1.5, ky + 1.5);
      ctx.lineTo(kx + size - 1.5, ky + size * 0.88 - 1.5);
      ctx.moveTo(kx + size - 1.5, ky + 1.5);
      ctx.lineTo(kx + 1.5, ky + size * 0.88 - 1.5);
      ctx.stroke();
    }
  };

  drawCrate(cx + 9.5, cy + 2.5, 10.5, '#a16207');
  drawCrate(cx + 15.0, cy + 5.0, 9.2, '#854d0e');
  drawCrate(cx + 11.2, cy - 5.2, 8.8, '#b45309');

  // 5. Warm hanging stall corner lantern at dusk/night
  if (darkness > 0.12 || isAfterDuskHour(state.hour)) {
    const lx = cx + 6.5;
    const ly = cy - 4.0 + breeze * 0.4;
    if (!lowPerf) {
      const grad = ctx.createRadialGradient(lx, ly, 1.0, lx, ly, 15);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
      grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.24)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(lx, ly, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Pure decoupled reader for installed Frontier Relics on `state.frontierRelics`.
 * Uses optional chaining and defensive shape checks so zero hard coupling exists
 * with Track 2 (`livingWorld.ts`) and corrupt/legacy saves never throw.
 */
export function resolveInstalledFrontierRelics(state: GameState): FrontierRelicVisualId[] {
  const raw = (state as GameState & { frontierRelics?: unknown })?.frontierRelics;
  if (!raw || typeof raw !== 'object') return [];

  const found = new Set<FrontierRelicVisualId>();

  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (isFrontierRelicVisualId(item)) {
        found.add(item);
      } else if (item && typeof item === 'object') {
        const rec = item as { id?: unknown; relicId?: unknown; installed?: unknown; status?: unknown };
        const candidateId = isFrontierRelicVisualId(rec.id)
          ? rec.id
          : isFrontierRelicVisualId(rec.relicId)
            ? rec.relicId
            : null;
        if (candidateId && (rec.installed === true || rec.status === 'installed')) {
          found.add(candidateId);
        }
      }
    }
  } else {
    const obj = raw as Record<string, unknown>;
    // Primary Track 2 shape: { installed: FrontierRelicId[], records?: Partial<Record<..., { installed?: boolean }>> }
    const installedList = Array.isArray(obj.installed)
      ? obj.installed
      : Array.isArray(obj.installedIds)
        ? obj.installedIds
        : null;
    if (installedList) {
      for (let i = 0; i < installedList.length; i++) {
        if (isFrontierRelicVisualId(installedList[i])) {
          found.add(installedList[i] as FrontierRelicVisualId);
        }
      }
    }
    const recordsObj = obj.records && typeof obj.records === 'object' ? (obj.records as Record<string, unknown>) : null;
    if (recordsObj) {
      for (let i = 0; i < VALID_FRONTIER_RELIC_IDS.length; i++) {
        const id = VALID_FRONTIER_RELIC_IDS[i];
        const entry = recordsObj[id];
        if (entry && typeof entry === 'object' && (entry as { installed?: unknown }).installed === true) {
          found.add(id);
        }
      }
    }
    // Fallback direct map shape: { archon_solar_lens: true | 'installed' | { installed: true } }
    for (let i = 0; i < VALID_FRONTIER_RELIC_IDS.length; i++) {
      const id = VALID_FRONTIER_RELIC_IDS[i];
      const direct = obj[id];
      if (
        direct === true ||
        direct === 'installed' ||
        (direct && typeof direct === 'object' && (direct as { installed?: unknown }).installed === true)
      ) {
        found.add(id);
      }
    }
  }

  // Return strictly canonical deterministic order
  const ordered: FrontierRelicVisualId[] = [];
  for (let i = 0; i < VALID_FRONTIER_RELIC_IDS.length; i++) {
    const id = VALID_FRONTIER_RELIC_IDS[i];
    if (found.has(id)) ordered.push(id);
  }
  return ordered;
}

/**
 * Pure deterministic planner placing installed Frontier Relic stone pedestals
 * in a ceremonial arc beside the town square.
 */
export function computeRelicMonumentPlacements(state: GameState): RelicMonumentPlacement[] {
  const installed = resolveInstalledFrontierRelics(state);
  if (installed.length === 0) return [];

  const hub = resolveLivingSquareHub(state);
  const slotOffsets: ReadonlyArray<readonly [number, number]> = [
    [-1.65, -1.35],
    [0.0, -1.65],
    [1.65, -1.35],
  ];

  const maxX = Math.max(1.5, state.width - 1.5);
  const maxY = Math.max(1.5, state.height - 1.5);

  const placements: RelicMonumentPlacement[] = [];
  for (let i = 0; i < installed.length; i++) {
    const relicId = installed[i];
    const [ox, oy] = slotOffsets[i % slotOffsets.length];
    const tileX = Math.max(1.5, Math.min(maxX, hub.x + ox));
    const tileY = Math.max(1.5, Math.min(maxY, hub.y + oy));
    placements.push({ relicId, tileX, tileY });
  }
  return placements;
}

/**
 * Renders handcrafted glowing stone pedestals near the town square for each installed
 * Frontier Relic (`archon_solar_lens`, `orbital_star_compass`, `cryo_seed_vault`).
 */
export function drawRelicMonuments(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const placements = computeRelicMonumentPlacements(state);
  if (placements.length === 0) return;

  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const nightBoost = Math.max(0, Math.min(1, darkness / 0.45));

  ctx.save();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    if (
      p.tileX < minX - 2 ||
      p.tileX > maxX + 2 ||
      p.tileY < minY - 2 ||
      p.tileY > maxY + 2
    ) {
      continue;
    }

    const cx = p.tileX * TILE_SIZE;
    const cy = p.tileY * TILE_SIZE;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;

    const floatY = reducedMotion ? 0 : Math.sin(safeT * 2.2 + i * 2.1) * 1.45;
    const pulse = reducedMotion ? 0.9 : 0.82 + Math.sin(safeT * 3.1 + i * 1.7) * 0.16;

    // 1. Ground contact shadow
    ctx.fillStyle = 'rgba(11, 17, 20, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10.5, 13, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Stepped handcrafted carved granite stone pedestal plinth
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(cx - 11.5, cy + 4.2, 23, 6.2, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.roundRect(cx - 8.5, cy - 3.6, 17, 8.6, 1.8);
    ctx.fill();
    ctx.stroke();

    // Chiseled sunlit stone bevel & brass filigree plaque
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 7.5, cy - 2.8, 15, 2.0);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(cx - 3.2, cy + 0.6, 6.4, 2.4);

    // 3. Relic-specific luminous centerpiece floating above the stone plinth
    const relicY = cy - 11.5 + floatY;
    const haloR = 15.5 + nightBoost * 7.5;

    if (p.relicId === 'archon_solar_lens') {
      // Golden prism glow aura
      if (lowPerf) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(cx, relicY, 1.5, cx, relicY, haloR);
        grad.addColorStop(0, `rgba(254, 249, 195, ${(0.58 * pulse + nightBoost * 0.2).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(245, 158, 11, ${(0.34 * pulse + nightBoost * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp golden solar rays radiating from prism
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(cx, relicY - 9.5);
        ctx.lineTo(cx, relicY - 6.5);
        ctx.moveTo(cx - 8.5, relicY);
        ctx.lineTo(cx - 5.8, relicY);
        ctx.moveTo(cx + 5.8, relicY);
        ctx.lineTo(cx + 8.5, relicY);
        ctx.stroke();
      }

      // Faceted golden solar prism diamond
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, relicY - 6.8);
      ctx.lineTo(cx + 5.4, relicY);
      ctx.lineTo(cx, relicY + 6.4);
      ctx.lineTo(cx - 5.4, relicY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(cx, relicY - 5.2);
      ctx.lineTo(cx + 2.8, relicY - 0.4);
      ctx.lineTo(cx, relicY + 2.2);
      ctx.lineTo(cx - 2.8, relicY - 0.4);
      ctx.closePath();
      ctx.fill();
    } else if (p.relicId === 'orbital_star_compass') {
      // Celestial brass & starlight halo
      if (lowPerf) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(cx, relicY, 1.5, cx, relicY, haloR);
        grad.addColorStop(0, `rgba(224, 242, 254, ${(0.52 * pulse + nightBoost * 0.18).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.28 * pulse + nightBoost * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Engraved rotating brass astrolabe rings
      const spin = reducedMotion ? 0.35 : safeT * 0.95;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.arc(cx, relicY, 6.4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(cx, relicY, 6.2, 2.8, spin, 0, Math.PI * 2);
      ctx.stroke();

      if (!lowPerf) {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(cx, relicY, 2.8, 6.2, -spin * 0.7, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Central sapphire star compass core
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(cx, relicY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(cx - 0.6, relicY - 0.6, 1.0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // cryo_seed_vault: Frost-emerald biosphere capsule
      if (lowPerf) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(cx, relicY, 1.5, cx, relicY, haloR);
        grad.addColorStop(0, `rgba(167, 243, 208, ${(0.54 * pulse + nightBoost * 0.2).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(16, 185, 129, ${(0.3 * pulse + nightBoost * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, relicY, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Frosted glass biosphere dome capsule
      ctx.fillStyle = '#0f766e';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx - 5.2, relicY - 6.4, 10.4, 12.6, 5.2);
      ctx.fill();
      ctx.stroke();

      // Glowing emerald frontier sprout inside capsule
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.ellipse(cx - 1.5, relicY - 0.8, 2.4, 1.4, -0.5, 0, Math.PI * 2);
      ctx.ellipse(cx + 1.6, relicY - 1.4, 2.3, 1.35, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, relicY + 3.6);
      ctx.lineTo(cx, relicY - 1.2);
      ctx.stroke();

      // Frosted specular highlight along left glass wall
      ctx.fillStyle = 'rgba(240, 253, 250, 0.45)';
      ctx.fillRect(cx - 3.6, relicY - 4.2, 1.5, 5.5);
    }
  }
  ctx.restore();
}

/**
 * Pure deterministic helper computing subtle living breathing & working/idle posture sway
 * for active colonists (0 when dead, downed, sleeping, or `reducedMotion`).
 */
export function computeLivingPawnMotion(
  pawn: Pawn,
  isWorking: boolean,
  isSleeping: boolean,
  animTime: number,
  reducedMotion: boolean
): LivingPawnMotion {
  if (reducedMotion || pawn.dead || pawn.downed || isSleeping) {
    return { breathOffsetY: 0, swayRad: 0 };
  }
  const safeT = Number.isFinite(animTime) ? animTime : 0;
  const phase = pawnIdHash(pawn.id || 'colonist') * 6.28318;
  const isWalking = Array.isArray(pawn.path) && pawn.path.length > 0;

  // Gentle vertical chest-breathing offset across all standing/working colonists
  const breathOffsetY = Math.sin(safeT * 2.15 + phase) * 0.35;

  // Responsive working rhythm sway or subtle relaxed idle posture sway
  let swayRad = 0;
  if (isWorking) {
    swayRad = Math.sin(safeT * 5.2 + phase) * 0.048;
  } else if (!isWalking) {
    swayRad = Math.sin(safeT * 1.45 + phase) * 0.024;
  }

  return {
    breathOffsetY: Number.isFinite(breathOffsetY) ? breathOffsetY : 0,
    swayRad: Number.isFinite(swayRad) ? swayRad : 0,
  };
}

/**
 * Pure predicate determining whether a colonist should carry a warm handheld twilight
 * lantern: walking outdoors after dusk (`hour >= 19 || hour < 6`).
 */
export function shouldCarryTwilightLantern(
  state: GameState,
  pawn: Pawn,
  colonyIdx?: ColonyIndex
): boolean {
  if (pawn.faction !== 'colony' || pawn.dead || pawn.downed || isResting(pawn) || !isAtCamp(pawn)) {
    return false;
  }
  if (!isAfterDuskHour(state.hour)) return false;
  if (!Array.isArray(pawn.path) || pawn.path.length === 0) return false;
  if (!Number.isFinite(pawn.x) || !Number.isFinite(pawn.y)) return false;

  const idx = colonyIdx ?? getColonyIndex(state);
  const tx = Math.floor(pawn.x);
  const ty = Math.floor(pawn.y);
  const isOutdoors =
    tx < 0 ||
    tx >= state.width ||
    ty < 0 ||
    ty >= state.height ||
    (idx.roomGrid[ty * state.width + tx] ?? -1) <= 0;
  return isOutdoors;
}

/**
 * Renders a warm handcrafted handheld brass frontier lantern & soft amber glow halo
 * in the colonist's hand when walking outdoors after dusk (`hour >= 19 || hour < 6`).
 */
export function drawColonistTwilightLantern(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  animTime: number,
  bob: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const safeBob = Number.isFinite(bob) ? bob : 0;
  const seed = pawnIdHash(pawn.id || 'lantern') * 6.28318;
  const swing = reducedMotion ? 0 : Math.sin(safeT * 4.2 + seed) * 0.85;
  const flick = reducedMotion ? 0.94 : 0.88 + Math.sin(safeT * 6.4 + seed) * 0.1;

  const lx = 10.4 + swing;
  const ly = 3.8 + safeBob;

  ctx.save();
  // 1. Warm amber handheld lantern glow halo (culled to flat soft disc in lowPerf)
  if (lowPerf) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.beginPath();
    ctx.arc(lx, ly, 9.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const haloR = 17.5;
    const grad = ctx.createRadialGradient(lx, ly, 1.0, lx, ly, haloR);
    grad.addColorStop(0, `rgba(254, 249, 195, ${(0.58 * flick).toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(251, 191, 36, ${(0.32 * flick).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Extended lantern handle & bronze cap
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(7.4, 1.4 + safeBob);
  ctx.lineTo(lx, ly - 3.2);
  ctx.stroke();

  ctx.fillStyle = '#78350f';
  ctx.fillRect(lx - 2.0, ly - 3.2, 4.0, 1.3);
  ctx.fillRect(lx - 2.0, ly + 2.2, 4.0, 1.2);

  // 3. Glowing warm amber lantern glass & bright wick core
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(lx - 1.8, ly - 1.9, 3.6, 4.1, 1.0);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(lx, ly + 0.1, 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// Wave 21 Track 4: 2.5D Living Craft, Tavern Nightlife, Weather Atmosphere,
// Festival Sky Lanterns & Crisp Semantic Speech Badges
// ============================================================================

export const MAX_ACTIVE_CRAFT_STATIONS = 10;
export const MAX_CRAFT_PARTICLES_PER_STATION = 5;
export const MAX_NIGHTLIFE_VENUES = 6;
export const MAX_NIGHTLIFE_MOTES_PER_VENUE = 4;
export const MAX_NIGHTLIFE_MOTES = 16;
export const MAX_RAIN_RIPPLES = 12;
export const MAX_FESTIVAL_SKY_LANTERNS = 8;

export type ActiveCraftEffectKind = 'forge_sparks' | 'cooking_steam' | 'research_lamp_halo';

export interface ActiveCraftVisualSpec {
  id: string;
  structureType: string;
  effectKind: ActiveCraftEffectKind;
  tileX: number;
  tileY: number;
  workerId: string;
  workerName: string;
  intensity: number;
  phase: number;
}

export type NightlifeVenueKind = 'tavern' | 'cafe' | 'entertainment';

export interface VenueNightlifeSpec {
  id: string;
  venueKind: NightlifeVenueKind;
  stationX: number;
  stationY: number;
  doorX: number;
  doorY: number;
  hasDoor: boolean;
  patronCount: number;
  isDuskOrNight: boolean;
  intensity: number;
  moteCount: number;
}

export interface RainRippleSpec {
  tileX: number;
  tileY: number;
  wx: number;
  wy: number;
  phase: number;
  radius: number;
  innerRadius: number;
  alpha: number;
  isWater: boolean;
}

export interface FestivalSkyLanternSpec {
  index: number;
  x: number;
  y: number;
  scale: number;
  swayRad: number;
  glowAlpha: number;
  lanternColor: string;
}

export type SemanticSpeechCategory =
  | 'leader_decree'
  | 'combat_alert'
  | 'trade_market'
  | 'hearth_bond'
  | 'neutral';

export type SemanticSpeechGlyphKind = 'crown' | 'alert' | 'coin' | 'heart' | 'dot';

export interface SemanticSpeechBadgeStyle {
  category: SemanticSpeechCategory;
  borderColor: string;
  accentFill: string;
  glyphKind: SemanticSpeechGlyphKind;
  cleanText: string;
}

const CRAFT_FORGE_TYPES = new Set<string>([
  'forge',
  'sewing_table',
  'loom',
  'mill',
  'herb_bench',
  'workshop',
  'tailor',
  'stonecutter',
  'machining_table',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'drug_lab',
  'art_bench',
]);

const CRAFT_COOK_TYPES = new Set<string>(['stove', 'campfire', 'butcher_table', 'brewery']);

const CRAFT_RESEARCH_TYPES = new Set<string>(['research_bench', 'research_desk']);

const NON_WORK_JOB_TYPES = new Set<string>([
  'idle',
  'sleep',
  'eat',
  'recreation',
  'socialize',
  'hearth',
  'wander_break',
  'move',
  'haul',
  'shelter',
  'warm_up',
  'play_pet',
  'visit_grave',
  'social_fight',
  'attack',
  'bury',
  'tend',
  'rescue',
  'firefight',
]);

const FORGE_CRAFT_JOBS = new Set<string>([
  'workshop',
  'craft_weapon',
  'tailor',
  'build',
  'repair',
  'craft',
  'mend',
  'refurbish',
  'weave',
]);

const NIGHTLIFE_COLONIST_JOBS = new Set<string>([
  'recreation',
  'socialize',
  'hearth',
  'eat',
  'sleep',
  'warm_up',
]);

function classifyCraftStructureEffect(structType: string): ActiveCraftEffectKind | null {
  if (CRAFT_FORGE_TYPES.has(structType)) return 'forge_sparks';
  if (CRAFT_COOK_TYPES.has(structType)) return 'cooking_steam';
  if (CRAFT_RESEARCH_TYPES.has(structType)) return 'research_lamp_halo';
  return null;
}

function isWorkerActiveForEffect(
  pawn: Pawn,
  effectKind: ActiveCraftEffectKind,
  tx: number,
  ty: number
): boolean {
  if (pawn.faction !== 'colony' || pawn.dead || pawn.downed || isResting(pawn) || !isAtCamp(pawn)) {
    return false;
  }
  const jobType = String(pawn.job?.type ?? 'idle');
  if (NON_WORK_JOB_TYPES.has(jobType)) return false;

  const targetsTile = pawn.job?.targetX === tx && pawn.job?.targetY === ty;
  const dist = Math.hypot(pawn.x - (tx + 0.5), pawn.y - (ty + 0.5));
  if (!Number.isFinite(dist)) return false;
  if (targetsTile && dist > 2.8) return false;
  if (!targetsTile && dist > 2.05) return false;

  if (effectKind === 'cooking_steam') {
    return jobType === 'cook' || targetsTile;
  }
  if (effectKind === 'research_lamp_halo') {
    return jobType === 'research' || targetsTile;
  }
  return FORGE_CRAFT_JOBS.has(jobType) || jobType.startsWith('craft') || targetsTile;
}

/**
 * Pure deterministic planner identifying actively staffed production stations
 * (workshops/forges/tailors/mills, stoves/campfires, and research benches/desks)
 * for subtle 2.5D craft feedback. Gracefully culled in `lowPerf`.
 */
export function computeActiveCraftVisuals(
  state: GameState,
  opts?: {
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
    lowPerf?: boolean;
  }
): ActiveCraftVisualSpec[] {
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  if (lowPerf) return [];

  const minX = opts?.minX !== undefined && Number.isFinite(opts.minX) ? opts.minX : -1;
  const maxX = opts?.maxX !== undefined && Number.isFinite(opts.maxX) ? opts.maxX : state.width + 1;
  const minY = opts?.minY !== undefined && Number.isFinite(opts.minY) ? opts.minY : -1;
  const maxY = opts?.maxY !== undefined && Number.isFinite(opts.maxY) ? opts.maxY : state.height + 1;

  const activeWorkers = state.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !isResting(p) &&
      isAtCamp(p) &&
      !NON_WORK_JOB_TYPES.has(String(p.job?.type ?? 'idle'))
  );
  if (activeWorkers.length === 0) return [];

  const seenTiles = new Set<string>();
  const specs: ActiveCraftVisualSpec[] = [];

  const tryRegisterTile = (tile: Tile | undefined) => {
    if (!isIntactTileStructure(tile) || !tile?.structure) return;
    if (tile.x < minX - 1 || tile.x > maxX + 1 || tile.y < minY - 1 || tile.y > maxY + 1) return;
    const key = `${tile.x},${tile.y}`;
    if (seenTiles.has(key)) return;
    const structType = String(tile.structure.type);
    const effectKind = classifyCraftStructureEffect(structType);
    if (!effectKind) return;

    let matchedWorker: Pawn | null = null;
    for (let i = 0; i < activeWorkers.length; i++) {
      const w = activeWorkers[i];
      if (isWorkerActiveForEffect(w, effectKind, tile.x, tile.y)) {
        matchedWorker = w;
        break;
      }
    }
    if (!matchedWorker) return;

    seenTiles.add(key);
    const phase = Number((tileHash(tile.x + 19, tile.y + 41) * 6.283185).toFixed(3));
    specs.push({
      id: `craft:${structType}:${tile.x},${tile.y}`,
      structureType: structType,
      effectKind,
      tileX: tile.x,
      tileY: tile.y,
      workerId: matchedWorker.id,
      workerName: matchedWorker.name,
      intensity: effectKind === 'research_lamp_halo' ? 0.92 : 0.88,
      phase: Number.isFinite(phase) ? phase : 0,
    });
  };

  // Scan local neighborhood + explicit target tile around each active worker (O(workers * 25), fast & alias-safe)
  for (let i = 0; i < activeWorkers.length; i++) {
    const w = activeWorkers[i];
    if (
      typeof w.job?.targetX === 'number' &&
      typeof w.job?.targetY === 'number' &&
      Number.isFinite(w.job.targetX) &&
      Number.isFinite(w.job.targetY)
    ) {
      const ty = Math.floor(w.job.targetY);
      const tx = Math.floor(w.job.targetX);
      tryRegisterTile(state.tiles[ty]?.[tx]);
    }
    const baseTx = Math.floor(w.x);
    const baseTy = Math.floor(w.y);
    for (let dy = -2; dy <= 2; dy++) {
      const row = state.tiles[baseTy + dy];
      if (!row) continue;
      for (let dx = -2; dx <= 2; dx++) {
        tryRegisterTile(row[baseTx + dx]);
      }
    }
  }

  specs.sort((a, b) => a.tileY - b.tileY || a.tileX - b.tileX || a.id.localeCompare(b.id));
  if (specs.length > MAX_ACTIVE_CRAFT_STATIONS) {
    specs.length = MAX_ACTIVE_CRAFT_STATIONS;
  }
  return specs;
}

/**
 * Renders subtle deterministic active craft feedback:
 * - Tiny golden forge sparks at active workshops/forges/tailors/mills
 * - Soft white cooking steam curls at active stoves/campfires
 * - Warm amber desk lamp halo at active research benches/desks
 */
export function drawActiveCraftVisuals(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (lowPerf) return;
  const specs = computeActiveCraftVisuals(state, { minX, maxX, minY, maxY, lowPerf: false });
  if (specs.length === 0) return;

  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const safeDark = Number.isFinite(darkness) ? Math.max(0, Math.min(1, darkness)) : 0;

  ctx.save();
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const px = sp.tileX * TILE_SIZE;
    const py = sp.tileY * TILE_SIZE;
    const cx = px + TILE_SIZE * 0.5;
    const cy = py + TILE_SIZE * 0.5;

    if (sp.effectKind === 'forge_sparks') {
      const isTailorStation = sp.structureType === 'sewing_table' || sp.structureType === 'loom';
      const isForgeStation = sp.structureType === 'forge';

      if (isTailorStation) {
        // Wave 24: Subtle deterministic golden needle-thread shimmer curve & drifting silk motes at active sewing_table / loom
        const weaveWave = reducedMotion ? 0.5 : Math.sin(safeT * 4.6 + sp.phase) * 0.5 + 0.5;
        const threadSwing = (weaveWave - 0.5) * 6.0;
        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.42 + weaveWave * 0.34).toFixed(3)})`;
        ctx.lineWidth = 1.05;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 7.5, cy - 1.5);
        ctx.quadraticCurveTo(cx + threadSwing * 0.45, cy - 9.5 - weaveWave * 3.0, cx + 7.5, cy - 2.5);
        ctx.stroke();

        // Crisp silver needle-tip glint sweeping deterministically along the golden thread
        const needleT = reducedMotion ? 0.52 : positiveMod(safeT * 0.85 + sp.phase * 0.25, 1);
        const nt = needleT;
        const invT = 1 - nt;
        const nx =
          invT * invT * (cx - 7.5) +
          2 * invT * nt * (cx + threadSwing * 0.45) +
          nt * nt * (cx + 7.5);
        const ny =
          invT * invT * (cy - 1.5) +
          2 * invT * nt * (cy - 9.5 - weaveWave * 3.0) +
          nt * nt * (cy - 2.5);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(nx - 2.0, ny + 1.4);
        ctx.lineTo(nx + 2.2, ny - 1.6);
        ctx.stroke();

        // Drifting golden needle-thread shimmer motes
        const moteCount = reducedMotion ? 2 : 3;
        for (let k = 0; k < moteCount; k++) {
          const seed = tileHash(sp.tileX * 13 + k * 7, sp.tileY * 5 + k * 19);
          const cycle = reducedMotion
            ? (seed * 0.6 + 0.2) % 1
            : positiveMod(safeT * (0.72 + seed * 0.34) + seed * 2.9 + k * 0.31, 1);
          const fade = Math.sin(cycle * Math.PI);
          if (fade <= 0.05) continue;
          const mx = cx + (seed - 0.5) * 14 + Math.sin(cycle * Math.PI * 2 + sp.phase + k) * 2.2;
          const my = cy - 3 - cycle * 11.5;
          const mr = Math.max(0.65, 1.35 * (1 - cycle * 0.35));

          ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#f59e0b';
          ctx.globalAlpha = Math.max(0.18, Math.min(0.92, fade * 0.88));
          ctx.beginPath();
          ctx.moveTo(mx, my - mr * 1.35);
          ctx.lineTo(mx + mr, my);
          ctx.lineTo(mx, my + mr * 1.35);
          ctx.lineTo(mx - mr, my);
          ctx.closePath();
          ctx.fill();
        }
        // Soft golden thread-eye sheen
        ctx.globalAlpha = reducedMotion ? 0.6 : 0.4 + 0.42 * weaveWave;
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(nx + 1.4, ny - 1.0, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Crisp tiny golden forge/workshop sparks arcing upward with brief bright streaks
        const sparkCount = reducedMotion ? 2 : Math.min(4, MAX_CRAFT_PARTICLES_PER_STATION);
        for (let k = 0; k < sparkCount; k++) {
          const seed = tileHash(sp.tileX * 7 + k * 13, sp.tileY * 11 + k * 5);
          const cycle = reducedMotion ? (seed * 0.65 + 0.18) % 1 : positiveMod(safeT * (1.25 + seed * 0.55) + seed * 3.1 + k * 0.24, 1);
          const fade = Math.sin(cycle * Math.PI);
          if (fade <= 0.05) continue;
          const spread = (seed - 0.5) * 2.4;
          const sx = cx - 2 + spread * cycle * 14;
          const sy = cy - 4 - cycle * 15 + cycle * cycle * 9.5;
          const prevC = Math.max(0, cycle - 0.09);
          const prevX = cx - 2 + spread * prevC * 14;
          const prevY = cy - 4 - prevC * 15 + prevC * prevC * 9.5;

          ctx.strokeStyle = `rgba(251, 191, 36, ${(fade * 0.82).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(sx, sy);
          ctx.stroke();

          ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#f59e0b';
          ctx.globalAlpha = Math.max(0.15, Math.min(0.96, fade * sp.intensity));
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(0.75, 1.55 * (1 - cycle * 0.35)), 0, Math.PI * 2);
          ctx.fill();
        }

        // Wave 24: Subtle deterministic silver anvil refurbish sparks + metallic hammer cross-glint on active forge
        if (isForgeStation) {
          const silverCount = reducedMotion ? 1 : 2;
          for (let k = 0; k < silverCount; k++) {
            const seed = tileHash(sp.tileX * 19 + k * 17, sp.tileY * 23 + k * 11);
            const cycle = reducedMotion
              ? (seed * 0.5 + 0.28) % 1
              : positiveMod(safeT * (1.55 + seed * 0.45) + seed * 4.3 + k * 0.47, 1);
            const fade = Math.sin(cycle * Math.PI);
            if (fade <= 0.06) continue;
            const dir = k === 0 ? 1 : -1;
            const ax = cx + 2.5 + dir * (3.2 + cycle * 10.5);
            const ay = cy - 3.5 - cycle * 12.5 + cycle * cycle * 8.2;
            const prevC = Math.max(0, cycle - 0.11);
            const prevAx = cx + 2.5 + dir * (3.2 + prevC * 10.5);
            const prevAy = cy - 3.5 - prevC * 12.5 + prevC * prevC * 8.2;

            ctx.strokeStyle = `rgba(226, 232, 240, ${(fade * 0.88).toFixed(3)})`;
            ctx.lineWidth = 1.0;
            ctx.beginPath();
            ctx.moveTo(prevAx, prevAy);
            ctx.lineTo(ax, ay);
            ctx.stroke();

            ctx.fillStyle = k === 0 ? '#f8fafc' : '#cbd5e1';
            ctx.globalAlpha = Math.max(0.2, Math.min(0.95, fade * 0.92));
            ctx.beginPath();
            ctx.arc(ax, ay, Math.max(0.7, 1.3 * (1 - cycle * 0.3)), 0, Math.PI * 2);
            ctx.fill();
          }

          // Crisp silver hammer-strike star glint on anvil face
          const strikeBeat = reducedMotion ? 0.72 : Math.sin(safeT * 6.8 + sp.phase) * 0.5 + 0.5;
          if (strikeBeat > 0.35) {
            const glintR = 1.6 + strikeBeat * 1.4;
            ctx.globalAlpha = Math.min(0.9, strikeBeat * 0.85);
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 0.95;
            ctx.beginPath();
            ctx.moveTo(cx + 2.5 - glintR, cy - 3.0);
            ctx.lineTo(cx + 2.5 + glintR, cy - 3.0);
            ctx.moveTo(cx + 2.5, cy - 3.0 - glintR);
            ctx.lineTo(cx + 2.5, cy - 3.0 + glintR);
            ctx.stroke();
          }
        }

        // Subtle anvil strike glint
        ctx.globalAlpha = reducedMotion ? 0.55 : 0.35 + 0.45 * (Math.sin(safeT * 7.4 + sp.phase) * 0.5 + 0.5);
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(cx - 2, cy - 3, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (sp.effectKind === 'cooking_steam') {
      // Soft white curling cooking steam wisps rising gracefully from active stove / campfire
      const curlCount = reducedMotion ? 2 : 3;
      for (let k = 0; k < curlCount; k++) {
        const seed = tileHash(sp.tileX * 5 + k * 17, sp.tileY * 9 + k * 7);
        const cycle = reducedMotion ? (seed * 0.55 + 0.22) % 1 : positiveMod(safeT * 0.52 + seed * 2.7 + k * 0.33, 1);
        const fade = Math.sin(cycle * Math.PI);
        if (fade <= 0.05) continue;
        const baseX = px + (sp.structureType === 'stove' ? 13 + k * 4.5 : 16 + k * 4);
        const baseY = cy - 4 - cycle * 12;
        const sway = Math.sin(cycle * Math.PI * 2 + sp.phase + k * 1.4) * 3.2;

        ctx.strokeStyle = `rgba(255, 255, 255, ${(fade * 0.58).toFixed(3)})`;
        ctx.lineWidth = 1.45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, baseY + 5);
        ctx.quadraticCurveTo(baseX + sway, baseY, baseX - sway * 0.55, baseY - 6.5);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.globalAlpha = Math.max(0.08, fade * 0.34);
        ctx.beginPath();
        ctx.arc(baseX - sway * 0.35, baseY - 7.5, 2.1 + cycle * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      // Warm amber desk lamp halo bathing an actively used research bench/desk
      const lx = px + 27.5;
      const ly = py + 11.5;
      const pulse = reducedMotion ? 0.94 : 0.88 + Math.sin(safeT * 3.8 + sp.phase) * 0.09;
      const haloR = 23 + safeDark * 9;
      const haloAlpha = (0.28 + safeDark * 0.24) * pulse;

      const grad = ctx.createRadialGradient(lx, ly, 1.5, lx, ly, haloR);
      grad.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.85, haloAlpha * 1.35).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(251, 191, 36, ${(haloAlpha * 0.72).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Warm golden lamp filament bead & gentle blueprint gleam
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.globalAlpha = Math.min(0.55, 0.22 + safeDark * 0.25);
      ctx.beginPath();
      ctx.ellipse(px + 16.5, py + 17.5, 7.5, 4.5, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/**
 * Pure deterministic planner for Tavern / Cafe / Entertainment Hall nightlife:
 * activates when colonists or physical Inn guests are resting/socializing at a venue
 * OR during dusk/night hours.
 */
export function computeVenueNightlifeSpecs(
  state: GameState,
  opts?: { darkness?: number; lowPerf?: boolean }
): VenueNightlifeSpec[] {
  const idx = getColonyIndex(state);
  const darkness =
    opts?.darkness !== undefined && Number.isFinite(opts.darkness)
      ? opts.darkness
      : computeNightDarkness(state);
  const hour = Number.isFinite(state.hour) ? positiveMod(state.hour, 24) : 12;
  const isDuskOrNight = darkness > 0.1 || isAfterDuskHour(hour) || hour >= 18;

  const venueDefs: Array<{ structKey: 'tavern_bar' | 'hearth_cafe' | 'game_hall'; kind: NightlifeVenueKind }> = [
    { structKey: 'tavern_bar', kind: 'tavern' },
    { structKey: 'hearth_cafe', kind: 'cafe' },
    { structKey: 'game_hall', kind: 'entertainment' },
  ];

  const doors = idx.structureTiles.door ?? [];
  const specs: VenueNightlifeSpec[] = [];

  for (let v = 0; v < venueDefs.length; v++) {
    const def = venueDefs[v];
    const tiles = idx.structureTiles[def.structKey];
    if (!tiles || tiles.length === 0) continue;

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (!isIntactTileStructure(tile)) continue;

      const rid =
        tile.y >= 0 && tile.y < idx.height && tile.x >= 0 && tile.x < idx.width
          ? idx.roomGrid[tile.y * idx.width + tile.x]
          : 0;

      // Count active colonists AND physical Inn guests resting/socializing at or inside this venue
      let patronCount = 0;
      for (let pIdx = 0; pIdx < state.pawns.length; pIdx++) {
        const p = state.pawns[pIdx];
        if (p.dead || p.downed || !isAtCamp(p)) continue;
        const isInnGuest = p.faction === 'visitor' || p.id.startsWith('inn_');
        if (p.faction !== 'colony' && !isInnGuest) continue;

        const jobType = String(p.job?.type ?? 'idle');
        const validActivity = isInnGuest
          ? NIGHTLIFE_COLONIST_JOBS.has(jobType) || jobType === 'idle'
          : NIGHTLIFE_COLONIST_JOBS.has(jobType);
        if (!validActivity) continue;

        const ptx = Math.floor(p.x);
        const pty = Math.floor(p.y);
        const sameRoom =
          rid > 0 &&
          ptx >= 0 &&
          ptx < idx.width &&
          pty >= 0 &&
          pty < idx.height &&
          idx.roomGrid[pty * idx.width + ptx] === rid;
        const nearStation =
          (p.job?.targetX === tile.x && p.job?.targetY === tile.y) ||
          Math.hypot(p.x - (tile.x + 0.5), p.y - (tile.y + 0.5)) <= 3.0;
        if (sameRoom || nearStation) {
          patronCount++;
        }
      }

      if (patronCount === 0 && !isDuskOrNight) continue;

      // Locate door threshold if enclosed in a room, else front threshold of the venue station
      let doorX = tile.x + 0.5;
      let doorY = tile.y + 0.95;
      let hasDoor = false;
      if (rid > 0 && doors.length > 0) {
        let bestDist = Infinity;
        for (let dIdx = 0; dIdx < doors.length; dIdx++) {
          const dTile = doors[dIdx];
          if (!isIntactTileStructure(dTile)) continue;
          let touchesRoom = false;
          for (let k = 0; k < DOOR_CARDINAL_DIRS.length; k++) {
            const nx = dTile.x + DOOR_CARDINAL_DIRS[k][0];
            const ny = dTile.y + DOOR_CARDINAL_DIRS[k][1];
            if (nx >= 0 && nx < idx.width && ny >= 0 && ny < idx.height && idx.roomGrid[ny * idx.width + nx] === rid) {
              touchesRoom = true;
              break;
            }
          }
          if (!touchesRoom) continue;
          const dist = Math.hypot(dTile.x - tile.x, dTile.y - tile.y);
          if (dist < bestDist) {
            bestDist = dist;
            doorX = dTile.x + 0.5;
            doorY = dTile.y + 0.82;
            hasDoor = true;
          }
        }
      }

      const intensity = Math.min(1, (patronCount > 0 ? 0.72 + Math.min(0.28, patronCount * 0.1) : 0.62) + (isDuskOrNight ? 0.12 : 0));
      const moteCount = Math.min(
        MAX_NIGHTLIFE_MOTES_PER_VENUE,
        patronCount > 0 ? Math.min(4, 2 + patronCount) : isDuskOrNight ? 2 : 0
      );

      specs.push({
        id: `nightlife:${def.kind}:${tile.x},${tile.y}`,
        venueKind: def.kind,
        stationX: tile.x,
        stationY: tile.y,
        doorX: Number(doorX.toFixed(2)),
        doorY: Number(doorY.toFixed(2)),
        hasDoor,
        patronCount,
        isDuskOrNight,
        intensity: Number(intensity.toFixed(3)),
        moteCount,
      });
    }
  }

  specs.sort((a, b) => a.stationY - b.stationY || a.stationX - b.stationX || a.id.localeCompare(b.id));
  if (specs.length > MAX_NIGHTLIFE_VENUES) {
    specs.length = MAX_NIGHTLIFE_VENUES;
  }
  return specs;
}

/**
 * Renders warm lantern doorway spill glow plus subtle rising musical notes and
 * amber toast sparkle motes at active Tavern, Cafe, and Entertainment Halls.
 */
export function drawVenueNightlife(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const specs = computeVenueNightlifeSpecs(state, { darkness, lowPerf });
  if (specs.length === 0) return;

  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const safeDark = Number.isFinite(darkness) ? Math.max(0, Math.min(1, darkness)) : 0;
  let totalMotesDrawn = 0;

  ctx.save();
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    if (
      sp.stationX < minX - 2 ||
      sp.stationX > maxX + 2 ||
      sp.stationY < minY - 2 ||
      sp.stationY > maxY + 2
    ) {
      continue;
    }

    const dx = sp.doorX * TILE_SIZE;
    const dy = sp.doorY * TILE_SIZE;
    const sx = (sp.stationX + 0.5) * TILE_SIZE;
    const sy = (sp.stationY + 0.35) * TILE_SIZE;
    const seed = tileHash(sp.stationX + 37, sp.stationY + 13);
    const flicker = reducedMotion ? 0.94 : 0.88 + Math.sin(safeT * 4.1 + seed * 6.28) * 0.09;
    const spillAlpha = Math.min(0.46, (0.16 + safeDark * 0.22 + (sp.patronCount > 0 ? 0.08 : 0)) * flicker);

    // 1. Warm welcoming lantern doorway light spill fan
    ctx.fillStyle = `rgba(245, 158, 11, ${(spillAlpha * 0.65).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(dx - 8, dy - 1);
    ctx.lineTo(dx + 8, dy - 1);
    ctx.lineTo(dx + 18, dy + 17);
    ctx.lineTo(dx - 18, dy + 17);
    ctx.closePath();
    ctx.fill();

    if (lowPerf) continue;

    // 2. Soft radial doorway lantern glow pool (culled in lowPerf)
    const glowR = TILE_SIZE * (0.85 + safeDark * 0.45);
    const grad = ctx.createRadialGradient(dx, dy + 3, 2, dx, dy + 3, glowR);
    grad.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.75, spillAlpha * 1.4).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(245, 158, 11, ${(spillAlpha * 0.72).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(dx, dy + 3, glowR, 0, Math.PI * 2);
    ctx.fill();

    // 3. Subtle rising musical note & amber toast sparkle motes (strictly capped <= MAX_NIGHTLIFE_MOTES)
    const count = reducedMotion ? Math.min(2, sp.moteCount) : sp.moteCount;
    for (let m = 0; m < count && totalMotesDrawn < MAX_NIGHTLIFE_MOTES; m++) {
      const mSeed = tileHash(sp.stationX * 11 + m * 7, sp.stationY * 13 + m * 5);
      const cycle = reducedMotion
        ? (mSeed * 0.6 + 0.2) % 1
        : positiveMod(safeT * 0.44 + mSeed * 3.1 + m * 0.28, 1);
      const fade = Math.sin(cycle * Math.PI);
      if (fade <= 0.06) continue;

      const sway = Math.sin(cycle * Math.PI * 2 + mSeed * 6.28) * 5.2;
      const mx = sx + (mSeed - 0.5) * 18 + sway;
      const my = sy - 6 - cycle * 24;
      const isMusicNote = (m + (sp.venueKind === 'entertainment' ? 0 : 1)) % 2 === 0;

      ctx.globalAlpha = Math.max(0.15, Math.min(0.92, fade * sp.intensity));
      if (isMusicNote) {
        // Clean geometric eighth-note glyph (oval notehead + vertical stem + top flag)
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.ellipse(mx, my, 2.3, 1.65, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(mx + 1.9, my - 0.4);
        ctx.lineTo(mx + 1.9, my - 6.8);
        ctx.lineTo(mx + 4.8, my - 5.2);
        ctx.stroke();
      } else {
        // Crisp 4-point amber toast sparkle star
        const r = 2.6 + (1 - cycle) * 1.1;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(mx, my - r);
        ctx.lineTo(mx + r * 0.34, my - r * 0.34);
        ctx.lineTo(mx + r, my);
        ctx.lineTo(mx + r * 0.34, my + r * 0.34);
        ctx.lineTo(mx, my + r);
        ctx.lineTo(mx - r * 0.34, my + r * 0.34);
        ctx.lineTo(mx - r, my);
        ctx.lineTo(mx - r * 0.34, my - r * 0.34);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(mx, my, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      totalMotesDrawn++;
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/**
 * True when weather is active rain or storm (handles both `'rain'` and `'storm'`).
 */
export function isRainOrStormWeather(state: Pick<GameState, 'weather'>): boolean {
  const wt = String(state.weather?.type ?? '');
  return wt === 'rain' || wt === 'storm';
}

/**
 * True when season is `'winter'` or active weather is `'cold_snap'`.
 */
export function isWinterOrColdSnap(state: Pick<GameState, 'season' | 'weather'>): boolean {
  return state.season === 'winter' || state.weather?.type === 'cold_snap';
}

/**
 * True when a Colony Festival is active via `isColonyFestivalDay(state)` or an active festival banner flag.
 */
export function isColonyFestivalVisualActive(state: GameState): boolean {
  if (isColonyFestivalDay(state)) return true;
  const ext = state as GameState & {
    festivalBannerActive?: boolean;
    civicPolitics16?: { activeFestivalDay?: number };
  };
  if (ext.festivalBannerActive === true) return true;
  if (
    typeof ext.civicPolitics16?.activeFestivalDay === 'number' &&
    ext.civicPolitics16.activeFestivalDay === state.day
  ) {
    return true;
  }
  return false;
}

/**
 * Pure deterministic planner computing up to 12 concentric raindrop ripples on visible
 * open ground and water tiles during active `rain` / `storm`. Culled in `lowPerf`.
 */
export function computeRaindropRipples(
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  opts?: { lowPerf?: boolean; reducedMotion?: boolean }
): RainRippleSpec[] {
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  if (lowPerf || !isRainOrStormWeather(state)) return [];

  const reducedMotion = Boolean(opts?.reducedMotion ?? state.hudPrefs?.reducedMotion);
  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const x0 = Math.max(0, Math.floor(Number.isFinite(minX) ? minX : 0));
  const x1 = Math.min(state.width - 1, Math.ceil(Number.isFinite(maxX) ? maxX : state.width - 1));
  const y0 = Math.max(0, Math.floor(Number.isFinite(minY) ? minY : 0));
  const y1 = Math.min(state.height - 1, Math.ceil(Number.isFinite(maxY) ? maxY : state.height - 1));
  if (x1 < x0 || y1 < y0) return [];

  const idx = getColonyIndex(state);
  const isStorm = String(state.weather?.type ?? '') === 'storm';
  const candidates: Array<{ tileX: number; tileY: number; isWater: boolean; score: number }> = [];

  for (let y = y0; y <= y1; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = x0; x <= x1; x++) {
      const tile = row[x];
      if (!tile || tile.structure) continue;
      if (tile.natural === 'rock' || tile.natural === 'steel_ore') continue;
      if (idx.roomGrid[y * idx.width + x] > 0) continue;

      const isWater = tile.terrain === 'water';
      const h = tileHash(x * 7 + 3, y * 11 + 5);
      // Sparse deterministic distribution across visible tiles (prefer water tiles slightly)
      if (!isWater && h < 0.72) continue;
      candidates.push({
        tileX: x,
        tileY: y,
        isWater,
        score: (isWater ? 1.0 : 0.0) + h,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.tileY - b.tileY || a.tileX - b.tileX);
  const capped = Math.min(MAX_RAIN_RIPPLES, candidates.length);
  const ripples: RainRippleSpec[] = [];

  for (let i = 0; i < capped; i++) {
    const c = candidates[i];
    const seed = tileHash(c.tileX + 53, c.tileY + 29);
    const speed = (isStorm ? 1.55 : 1.15) + seed * 0.45;
    const phase = reducedMotion
      ? 0.24 + seed * 0.56
      : positiveMod(safeT * speed + seed * 6.7 + i * 0.19, 1);
    const fade = Math.sin(phase * Math.PI);
    const maxR = c.isWater ? 11.5 : 8.4;
    const radius = 2.0 + phase * maxR;
    const innerRadius = phase > 0.25 ? 1.2 + (phase - 0.25) * (maxR * 0.72) : 0;
    const ox = (tileHash(c.tileX + 3, c.tileY + 19) - 0.5) * 18;
    const oy = (tileHash(c.tileX + 17, c.tileY + 7) - 0.5) * 16;

    ripples.push({
      tileX: c.tileX,
      tileY: c.tileY,
      wx: (c.tileX + 0.5) * TILE_SIZE + ox,
      wy: (c.tileY + 0.5) * TILE_SIZE + oy,
      phase,
      radius,
      innerRadius,
      alpha: Math.max(0.05, Math.min(0.65, fade * (c.isWater ? 0.58 : 0.36))),
      isWater: c.isWater,
    });
  }

  return ripples;
}

/**
 * Draws subtle deterministic concentric raindrop ripples on open ground and water tiles
 * during `rain` / `storm` (capped <= 12, culled in `lowPerf`).
 */
export function drawRaindropRipples(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (lowPerf) return;
  const ripples = computeRaindropRipples(state, minX, maxX, minY, maxY, animTime, {
    lowPerf: false,
    reducedMotion,
  });
  if (ripples.length === 0) return;

  ctx.save();
  for (let i = 0; i < ripples.length; i++) {
    const rp = ripples[i];
    if (!Number.isFinite(rp.wx) || !Number.isFinite(rp.wy) || !Number.isFinite(rp.radius)) continue;

    ctx.strokeStyle = rp.isWater
      ? `rgba(186, 230, 253, ${rp.alpha.toFixed(3)})`
      : `rgba(224, 242, 254, ${rp.alpha.toFixed(3)})`;
    ctx.lineWidth = rp.isWater ? 1.15 : 0.95;
    ctx.beginPath();
    ctx.ellipse(rp.wx, rp.wy, rp.radius, rp.radius * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (rp.innerRadius > 0.8) {
      ctx.strokeStyle = rp.isWater
        ? `rgba(224, 242, 254, ${(rp.alpha * 0.65).toFixed(3)})`
        : `rgba(241, 245, 249, ${(rp.alpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(rp.wx, rp.wy, rp.innerRadius, rp.innerRadius * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Pure deterministic planner computing up to 8 warm glowing amber sky lanterns gently
 * drifting upward across the village during an active Colony Festival. Culled in `lowPerf`.
 */
export function computeFestivalSkyLanterns(
  state: GameState,
  width: number,
  height: number,
  animTime: number,
  opts?: { darkness?: number; lowPerf?: boolean; reducedMotion?: boolean }
): FestivalSkyLanternSpec[] {
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  if (
    lowPerf ||
    !isColonyFestivalVisualActive(state) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return [];
  }

  const reducedMotion = Boolean(opts?.reducedMotion ?? state.hudPrefs?.reducedMotion);
  const safeT = reducedMotion || !Number.isFinite(animTime) ? 0 : animTime;
  const darkness =
    opts?.darkness !== undefined && Number.isFinite(opts.darkness)
      ? Math.max(0, Math.min(1, opts.darkness))
      : computeNightDarkness(state);
  const seed = Number.isFinite(state.mapSeed) ? (state.mapSeed as number) % 997 : 17;
  const dayOffset = Number.isFinite(state.day) ? state.day : 1;

  const spanX = Math.max(40, width - 48);
  const spanY = height + 72;
  const lanterns: FestivalSkyLanternSpec[] = [];

  for (let i = 0; i < MAX_FESTIVAL_SKY_LANTERNS; i++) {
    const phase = i * 1.91 + seed * 0.13 + dayOffset * 0.37;
    const baseX = positiveMod(i * (spanX / MAX_FESTIVAL_SKY_LANTERNS) + 24 + seed * 11.3, spanX) + 24;
    const baseY = positiveMod(i * 97.4 + seed * 17.9 + dayOffset * 23, spanY);

    const riseSpeed = 14.5 + (i % 3) * 4.2;
    const windSway = reducedMotion ? 0 : Math.sin(safeT * (0.48 + (i % 3) * 0.11) + phase) * 22;
    const x = Math.max(18, Math.min(width - 18, baseX + windSway));
    const y = positiveMod(baseY - safeT * riseSpeed, spanY) - 36;
    const scale = 0.78 + (i % 4) * 0.12;
    const swayRad = reducedMotion ? 0 : Math.sin(safeT * 0.95 + phase) * 0.085;
    const flicker = reducedMotion ? 0.94 : 0.86 + Math.sin(safeT * 3.6 + phase * 1.7) * 0.12;
    const glowAlpha = Math.max(0.24, Math.min(0.88, (0.34 + darkness * 0.42) * flicker));

    lanterns.push({
      index: i,
      x,
      y,
      scale,
      swayRad,
      glowAlpha,
      lanternColor: i % 2 === 0 ? '#f59e0b' : '#fb923c',
    });
  }

  return lanterns;
}

/**
 * Renders up to 8 warm glowing amber paper sky lanterns gently floating upward across
 * the village during an active Colony Festival. Gracefully culled in `lowPerf`.
 */
export function drawFestivalSkyLanterns(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  animTime: number,
  darkness: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (lowPerf) return;
  const lanterns = computeFestivalSkyLanterns(state, width, height, animTime, {
    darkness,
    lowPerf: false,
    reducedMotion,
  });
  if (lanterns.length === 0) return;

  ctx.save();
  for (let i = 0; i < lanterns.length; i++) {
    const l = lanterns[i];
    if (!Number.isFinite(l.x) || !Number.isFinite(l.y) || !Number.isFinite(l.scale)) continue;

    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.swayRad);

    // 1. Soft warm glowing amber halo around rising sky lantern
    const haloR = 20 * l.scale;
    const grad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, haloR);
    grad.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.9, l.glowAlpha * 1.15).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(245, 158, 11, ${(l.glowAlpha * 0.56).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Tapered handcrafted paper lantern body
    const topW = 5.4 * l.scale;
    const botW = 3.4 * l.scale;
    const halfH = 6.2 * l.scale;
    ctx.fillStyle = l.lanternColor;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-topW, -halfH * 0.55);
    ctx.quadraticCurveTo(0, -halfH * 1.15, topW, -halfH * 0.55);
    ctx.lineTo(botW, halfH * 0.85);
    ctx.lineTo(-botW, halfH * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 3. Luminous golden inner core & tiny ember flame at lantern mouth
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(0, 0.4 * l.scale, 2.5 * l.scale, 3.6 * l.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(0, halfH * 0.55, 1.35 * l.scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

const LEADING_SPEECH_EMOJI_RE =
  /^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]+)\s*/u;

function stripLeadingSpeechGlyph(text: string): string {
  return text.replace(LEADING_SPEECH_EMOJI_RE, '').trim();
}

/**
 * Pure classifier mapping floating speech/thought bubbles to crisp semantic categories,
 * color-coded accent borders, clean text (stripped of raw unicode fallback prefixes),
 * and geometric canvas mini-glyphs:
 * - Leader decrees: gold crown accent (`#d97706` / `#f59e0b`)
 * - Combat / alerts: crimson (`#dc2626` / `#ef4444`)
 * - Trade / market: amber coin (`#b45309` / `#fbbf24`)
 * - Hearth / bonds: rose or emerald (`#e11d48` / `#059669`)
 */
export function classifySemanticSpeechBubble(
  speech: { icon?: string; text?: string },
  pawn?: Pick<Pawn, 'id' | 'faction' | 'isMayor' | 'drafted'> | null,
  electedLeaderId?: string | null
): SemanticSpeechBadgeStyle {
  const icon = String(speech.icon ?? '').trim();
  const rawText = String(speech.text ?? '').trim();
  const combined = `${icon} ${rawText}`.toLowerCase();
  const cleanText = stripLeadingSpeechGlyph(rawText);
  const isLeaderPawn = Boolean(
    pawn && (pawn.isMayor || (electedLeaderId && pawn.id === electedLeaderId))
  );

  // 1. Leader decrees (gold crown accent)
  if (
    icon.includes('👑') ||
    icon.includes('📜') ||
    (isLeaderPawn &&
      /\b(decree|edict|council|charter|hearing|proclaim|ruling|tradition|treaty|law|order|festival)\b/i.test(
        combined
      )) ||
    /\b(decree|edict|proclaim|ruling|council hearing)\b/i.test(combined)
  ) {
    return {
      category: 'leader_decree',
      borderColor: '#d97706',
      accentFill: '#f59e0b',
      glyphKind: 'crown',
      cleanText,
    };
  }

  // 2. Combat & colony alerts (crimson)
  if (
    icon.includes('⚔') ||
    icon.includes('🛡') ||
    icon.includes('🚨') ||
    icon.includes('⚠') ||
    icon.includes('🩸') ||
    icon.includes('💥') ||
    icon === '!' ||
    pawn?.faction === 'raider' ||
    pawn?.drafted ||
    /\b(raid|raider|attack|alarm|danger|ambush|breach|defend|hostile|alert|wounded|bleed|fire!)\b/i.test(
      combined
    )
  ) {
    return {
      category: 'combat_alert',
      borderColor: '#dc2626',
      accentFill: '#ef4444',
      glyphKind: 'alert',
      cleanText,
    };
  }

  // 3. Trade & market (amber coin)
  if (
    icon.includes('💰') ||
    icon.includes('🪙') ||
    icon.includes('📦') ||
    icon.includes('💎') ||
    pawn?.faction === 'trader' ||
    /\b(silver|trade|caravan|market|coin|contract|guild|barter|merchant|deal|price|sale)\b/i.test(
      combined
    )
  ) {
    return {
      category: 'trade_market',
      borderColor: '#b45309',
      accentFill: '#fbbf24',
      glyphKind: 'coin',
      cleanText,
    };
  }

  // 4. Hearth, hospitality & personal bonds (rose for affection/toasts, emerald for hearth/inn/welcome)
  const isWarmRomance =
    icon.includes('❤') ||
    icon.includes('💕') ||
    icon.includes('🥂') ||
    icon.includes('🍻') ||
    icon.includes('🎵') ||
    /\b(love|spouse|heart|toast|cheers|bond|sweetheart|wedding|family)\b/i.test(combined);
  const isHearthWelcome =
    icon.includes('🔥') ||
    icon.includes('🏠') ||
    icon.includes('🤝') ||
    icon.includes('✨') ||
    icon.includes('🌿') ||
    pawn?.faction === 'visitor' ||
    /\b(hearth|tavern|inn|frontier|friend|warm|welcome|good morning|feast|festival|story|cafe)\b/i.test(
      combined
    );

  if (isWarmRomance || isHearthWelcome) {
    return {
      category: 'hearth_bond',
      borderColor: isWarmRomance ? '#e11d48' : '#059669',
      accentFill: isWarmRomance ? '#f43f5e' : '#10b981',
      glyphKind: 'heart',
      cleanText,
    };
  }

  return {
    category: 'neutral',
    borderColor: '#475569',
    accentFill: '#64748b',
    glyphKind: 'dot',
    cleanText: cleanText || rawText,
  };
}

/**
 * Draws a crisp geometric canvas mini-glyph inside a speech bubble pill
 * (replaces raw unicode fallback emojis without widening the bubble).
 */
export function drawSemanticSpeechGlyph(
  ctx: CanvasRenderingContext2D,
  kind: SemanticSpeechGlyphKind,
  cx: number,
  cy: number,
  accentFill: string,
  borderColor: string
): void {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  ctx.save();
  if (kind === 'crown') {
    // 3-peak golden crown mini-glyph
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx - 3.8, cy + 2.6);
    ctx.lineTo(cx - 4.2, cy - 1.8);
    ctx.lineTo(cx - 1.7, cy + 0.1);
    ctx.lineTo(cx, cy - 3.0);
    ctx.lineTo(cx + 1.7, cy + 0.1);
    ctx.lineTo(cx + 4.2, cy - 1.8);
    ctx.lineTo(cx + 3.8, cy + 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy - 3.1, 0.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'alert') {
    // Crisp crimson warning diamond/triangle + exclamation mark
    ctx.fillStyle = accentFill;
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4.1);
    ctx.lineTo(cx + 4.0, cy + 3.1);
    ctx.lineTo(cx - 4.0, cy + 3.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 0.55, cy - 1.9, 1.1, 2.7);
    ctx.beginPath();
    ctx.arc(cx, cy + 1.95, 0.65, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'coin') {
    // Lustrous amber trade coin + stamped inner rim
    ctx.fillStyle = accentFill;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.1, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'heart') {
    // Clean geometric heart/hearth bond glyph (rose or emerald)
    ctx.fillStyle = accentFill;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 3.4);
    ctx.quadraticCurveTo(cx - 4.5, cy + 0.4, cx - 3.4, cy - 2.1);
    ctx.quadraticCurveTo(cx - 1.8, cy - 4.0, cx, cy - 1.5);
    ctx.quadraticCurveTo(cx + 1.8, cy - 4.0, cx + 3.4, cy - 2.1);
    ctx.quadraticCurveTo(cx + 4.5, cy + 0.4, cx, cy + 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = accentFill;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================================
// Wave 22: Visible 2.5D Physical Stockpile & Indoor Shelf Goods + Hauler Carry
// ============================================================================

export const MAX_SHELF_ITEMS_PER_TILE = 4;
export const MAX_STOCKPILE_ITEMS_PER_TILE = 4;
export const MAX_STOCKPILE_ITEMS_LOW_PERF_PER_TILE = 2;
export const MAX_VISIBLE_STOCKPILE_ITEMS_FULL = 48;
export const MAX_VISIBLE_STOCKPILE_ITEMS_LOW_PERF = 12;

export type StockpileItemKind =
  | 'coat'
  | 'parka'
  | 'wrap'
  | 'work_gear'
  | 'weapon_bow'
  | 'weapon_rifle'
  | 'weapon_blade'
  | 'bow'
  | 'rifle'
  | 'smg'
  | 'charge_rifle'
  | 'pistol'
  | 'spear'
  | 'knife'
  | 'club'
  | 'medicine'
  | 'meal'
  | 'flour'
  | 'cloth'
  | 'tools'
  | 'picks'
  | 'manual'
  | 'sculpture'
  | 'helmet_cloth'
  | 'helmet_steel'
  | 'helmet_flak';

export interface StockpileVisualItem {
  kind: StockpileItemKind;
  tint?: string;
  subkind?: string;
}

export interface StockpileTileVisualSlot {
  x: number;
  y: number;
  surface: 'shelf' | 'stockpile';
  indoor: boolean;
  items: StockpileVisualItem[];
}

export type HaulerCarryKind = StockpileItemKind | ResourceType;

export interface HaulerCarryVisual {
  kind: HaulerCarryKind;
  tint?: string;
  source: 'parcel' | 'carrying' | 'haul_job';
}

const SHELF_BAY_OFFSETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 12.5, y: 12.0 },
  { x: 27.5, y: 12.0 },
  { x: 12.5, y: 26.0 },
  { x: 27.5, y: 26.0 },
];

const STOCKPILE_BAY_OFFSETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 12.0, y: 12.5 },
  { x: 28.0, y: 12.5 },
  { x: 12.0, y: 27.5 },
  { x: 28.0, y: 27.5 },
];

const CANONICAL_WEAPON_ORDER: ReadonlyArray<string> = [
  'charge_rifle',
  'rifle',
  'smg',
  'bow',
  'pistol',
  'spear',
  'knife',
  'club',
];

const WORK_GEAR_TINTS: Readonly<Record<string, string>> = {
  vest: '#475569',
  mining: '#eab308',
  belt: '#92400e',
  cape: '#dc2626',
  satchel: '#e11d48',
  gloves: '#65a30d',
  mitts: '#ea580c',
  cuffs: '#6366f1',
  apron: '#0d9488',
};

const RESOURCE_CARRY_TYPES = new Set<string>([
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
]);

function sanitizeSpriteTint(tint: unknown, fallback: string): string {
  if (typeof tint === 'string') {
    const trimmed = tint.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

function readPositiveNumber(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function weaponKeyToSpriteKind(weaponKey: string): StockpileItemKind {
  const key = weaponKey.toLowerCase();
  if (key === 'bow') return 'weapon_bow';
  if (key === 'charge_rifle') return 'charge_rifle';
  if (key === 'smg') return 'smg';
  if (key === 'rifle' || key === 'pistol') return 'weapon_rifle';
  if (key === 'spear') return 'spear';
  if (key === 'knife') return 'knife';
  if (key === 'club') return 'club';
  return 'weapon_blade';
}

function weaponKeyToTint(weaponKey: string): string {
  const key = weaponKey.toLowerCase();
  if (key === 'charge_rifle') return '#38bdf8';
  if (key === 'smg') return '#475569';
  if (key === 'pistol') return '#64748b';
  if (key === 'rifle') return '#78350f';
  if (key === 'bow') return '#92400e';
  if (key === 'spear') return '#cbd5e1';
  if (key === 'knife') return '#e2e8f0';
  if (key === 'club') return '#92400e';
  return '#cbd5e1';
}

function extractOptionalShelfCraftables(
  sources: ReadonlyArray<unknown>,
  kind: 'manual' | 'sculpture',
  maxItems: number
): StockpileVisualItem[] {
  const out: StockpileVisualItem[] = [];
  for (const src of sources) {
    if (out.length >= maxItems) break;
    if (Array.isArray(src)) {
      for (let i = 0; i < src.length && out.length < maxItems; i++) {
        const entry = src[i] as Record<string, unknown> | null | undefined;
        let tint: string;
        if (kind === 'manual') {
          tint = sanitizeSpriteTint(entry?.tint, out.length % 2 === 0 ? '#4338ca' : '#b45309');
        } else {
          const mat = typeof entry?.material === 'string' ? entry.material.toLowerCase() : '';
          const matFallback =
            mat.includes('wood') || mat.includes('timber')
              ? '#b45309'
              : mat.includes('marble')
                ? '#f1f5f9'
                : '#cbd5e1';
          tint = sanitizeSpriteTint(entry?.tint, matFallback);
        }
        out.push({ kind, tint });
      }
    } else {
      const count = Math.min(maxItems - out.length, readPositiveNumber(src));
      for (let i = 0; i < count; i++) {
        const tint =
          kind === 'manual'
            ? out.length % 2 === 0
              ? '#4338ca'
              : '#b45309'
            : out.length % 2 === 0
              ? '#cbd5e1'
              : '#b45309';
        out.push({ kind, tint });
      }
    }
  }
  return out;
}

/**
 * Pure, deterministic live-inventory-driven distributor for visible 2.5D goods
 * across indoor `shelf` tiles first (up to 4 items/shelf), then indoor `stockpile`
 * pallets, then outdoor `shelf` / `stockpile` tiles.
 * Reads ONLY real colony state fields (safely optional-chained) with zero mutations
 * and graceful `lowPerf` culling.
 */
export function computeStockpileVisualSlots(
  state: GameState,
  opts?: { lowPerf?: boolean; minX?: number; maxX?: number; minY?: number; maxY?: number }
): StockpileTileVisualSlot[] {
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  const idx = getColonyIndex(state);
  const width = state.width;

  // 1. Gather unique active storage tiles prioritized:
  //    indoor shelf -> indoor stockpile -> outdoor shelf -> outdoor stockpile
  const seen = new Set<number>();
  const indoorShelves: Tile[] = [];
  const indoorStockpiles: Tile[] = [];
  const outdoorShelves: Tile[] = [];
  const outdoorStockpiles: Tile[] = [];

  const shelves = idx.structureTiles.shelf ?? [];
  for (let i = 0; i < shelves.length; i++) {
    const t = shelves[i];
    if (
      !t ||
      t.structure?.type !== 'shelf' ||
      t.structure.hp <= 0 ||
      (t.fire ?? 0) > 0.05 ||
      t.zonePolicy === 'paused' ||
      t.terrain === 'water'
    ) {
      continue;
    }
    const key = t.y * width + t.x;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isTileEnclosed(state, t.x, t.y)) {
      indoorShelves.push(t);
    } else {
      outdoorShelves.push(t);
    }
  }

  const stockTiles = idx.stockpileTiles ?? [];
  for (let i = 0; i < stockTiles.length; i++) {
    const t = stockTiles[i];
    if (
      !t ||
      t.zone !== 'stockpile' ||
      t.structure !== null ||
      (t.fire ?? 0) > 0.05 ||
      t.zonePolicy === 'paused' ||
      t.terrain === 'water'
    ) {
      continue;
    }
    const key = t.y * width + t.x;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isTileEnclosed(state, t.x, t.y)) {
      indoorStockpiles.push(t);
    } else {
      outdoorStockpiles.push(t);
    }
  }

  const byCoord = (a: Tile, b: Tile) => (a.y !== b.y ? a.y - b.y : a.x - b.x);
  indoorShelves.sort(byCoord);
  indoorStockpiles.sort(byCoord);
  outdoorShelves.sort(byCoord);
  outdoorStockpiles.sort(byCoord);

  const orderedTiles: Array<{ tile: Tile; surface: 'shelf' | 'stockpile'; indoor: boolean }> = [
    ...indoorShelves.map((tile) => ({ tile, surface: 'shelf' as const, indoor: true })),
    ...indoorStockpiles.map((tile) => ({ tile, surface: 'stockpile' as const, indoor: true })),
    ...outdoorShelves.map((tile) => ({ tile, surface: 'shelf' as const, indoor: false })),
    ...outdoorStockpiles.map((tile) => ({ tile, surface: 'stockpile' as const, indoor: false })),
  ];

  if (orderedTiles.length === 0) return [];

  // 2. Build deterministic live-inventory category queues (strictly real state).
  //    Primary queues hold unique crafted goods (every distinct coat tint, every distinct weapon type,
  //    work gear, 1st kit of each bulk good, books & sculptures); overflow queues hold extra bulk stacks
  //    so duplicate flour/cloth stacks never crowd out unique weapons or coats on indoor shelves.
  const primaryQueues: StockpileVisualItem[][] = [];
  const overflowQueues: StockpileVisualItem[][] = [];

  // (a) Folded Coats / Parkas / Sun Wraps with each coat's REAL .tint color
  const coatItems: StockpileVisualItem[] = [];
  const shelfCoats = state.wardrobe?.shelf;
  if (Array.isArray(shelfCoats)) {
    const limit = Math.min(shelfCoats.length, 16);
    for (let i = 0; i < limit; i++) {
      const coat = shelfCoats[i];
      if (!coat) continue;
      const pattern = coat.pattern === 'parka' ? 'parka' : coat.pattern === 'wrap' ? 'wrap' : 'coat';
      const fallback = pattern === 'wrap' ? '#f59e0b' : pattern === 'parka' ? '#2563eb' : '#3b82f6';
      coatItems.push({
        kind: pattern,
        tint: sanitizeSpriteTint(coat.tint, fallback),
        subkind: pattern,
      });
    }
  }
  if (coatItems.length > 0) primaryQueues.push(coatItems);

  // (b) Distinct Weapons from state.weaponStash (1 of every distinct weapon type first, extras in overflow)
  const distinctWeapons: StockpileVisualItem[] = [];
  const extraWeapons: StockpileVisualItem[] = [];
  const stash = state.weaponStash as Record<string, unknown> | undefined;
  if (stash && typeof stash === 'object') {
    const stashKeys = Object.keys(stash).filter((k) => k !== 'fists');
    const orderedKeys: string[] = [];
    for (const ck of CANONICAL_WEAPON_ORDER) {
      if (Object.prototype.hasOwnProperty.call(stash, ck)) orderedKeys.push(ck);
    }
    const extraKeys = stashKeys
      .filter((k) => !CANONICAL_WEAPON_ORDER.includes(k))
      .sort((a, b) => a.localeCompare(b));
    orderedKeys.push(...extraKeys);

    for (const wk of orderedKeys) {
      const count = readPositiveNumber(stash[wk]);
      if (count <= 0) continue;
      const kind = weaponKeyToSpriteKind(wk);
      const tint = weaponKeyToTint(wk);
      distinctWeapons.push({ kind, tint, subkind: wk });
      const extraCount = Math.min(count - 1, 2);
      for (let i = 0; i < extraCount && extraWeapons.length < 8; i++) {
        extraWeapons.push({ kind, tint, subkind: wk });
      }
    }
  }
  if (distinctWeapons.length > 0) primaryQueues.push(distinctWeapons);
  if (extraWeapons.length > 0) overflowQueues.push(extraWeapons);

  // (b2) Forged Helmets from state.helmetStash on indoor armory shelves
  const helmetItems: StockpileVisualItem[] = [];
  const helmetStash = state.helmetStash;
  if (Array.isArray(helmetStash) && helmetStash.length > 0) {
    const limit = Math.min(helmetStash.length, 8);
    for (let i = 0; i < limit; i++) {
      const h = helmetStash[i];
      if (!h || (typeof h.condition === 'number' && h.condition <= 0)) continue;
      const hKind: StockpileItemKind =
        h.kind === 'flak_helmet'
          ? 'helmet_flak'
          : h.kind === 'steel_helmet'
            ? 'helmet_steel'
            : 'helmet_cloth';
      helmetItems.push({
        kind: hKind,
        tint: h.quality === 'masterwork' ? '#facc15' : undefined,
        subkind: `${h.kind}:${h.quality}`,
      });
    }
  }
  if (helmetItems.length > 0) primaryQueues.push(helmetItems);

  // (c) Work Gear & Padded Vests / Miner's Armor from state.wardrobe?.tools
  const gearItems: StockpileVisualItem[] = [];
  const wardTools = state.wardrobe?.tools;
  if (Array.isArray(wardTools)) {
    const limit = Math.min(wardTools.length, 10);
    for (let i = 0; i < limit; i++) {
      const g = wardTools[i];
      if (!g) continue;
      const gKind = typeof g.kind === 'string' ? g.kind : 'vest';
      gearItems.push({
        kind: 'work_gear',
        tint: WORK_GEAR_TINTS[gKind] ?? '#64748b',
        subkind: gKind,
      });
    }
  }
  if (gearItems.length > 0) primaryQueues.push(gearItems);

  // (d) Red-Cross Medicine Kits
  const medCount = readPositiveNumber(state.resources?.medicine);
  if (medCount > 0) {
    primaryQueues.push([{ kind: 'medicine' }]);
    const extraMed = Math.min(2, Math.max(0, Math.ceil(medCount / 4) - 1));
    if (extraMed > 0) {
      overflowQueues.push(Array.from({ length: extraMed }, () => ({ kind: 'medicine' as const })));
    }
  }

  // (e) Golden Meal Boxes / Bread Loaves
  const mealCount = readPositiveNumber(state.resources?.meal);
  if (mealCount > 0) {
    primaryQueues.push([{ kind: 'meal' }]);
    const extraMeal = Math.min(2, Math.max(0, Math.ceil(mealCount / 8) - 1));
    if (extraMeal > 0) {
      overflowQueues.push(Array.from({ length: extraMeal }, () => ({ kind: 'meal' as const })));
    }
  }

  // (f) Optional Frontier Skill Manuals / Books (wardrobe / workshop / productionQueue)
  const wardrobeAny = state.wardrobe as Record<string, unknown> | undefined;
  const workshopAny = state.workshop as Record<string, unknown> | undefined;
  const prodAny = state.productionQueue as Record<string, unknown> | undefined;
  const manualItems = extractOptionalShelfCraftables(
    [wardrobeAny?.manuals, workshopAny?.manuals, prodAny?.manuals],
    'manual',
    4
  );
  if (manualItems.length > 0) primaryQueues.push(manualItems);

  // (g) Optional Carved Sculptures (workshop / wardrobe / productionQueue)
  const sculptureItems = extractOptionalShelfCraftables(
    [workshopAny?.sculptures, wardrobeAny?.sculptures, prodAny?.sculptures],
    'sculpture',
    4
  );
  if (sculptureItems.length > 0) primaryQueues.push(sculptureItems);

  // (h) Tempered Pickaxes & Carpenter Tools (productionQueue + optional workshop alias)
  const primaryTools: StockpileVisualItem[] = [];
  const extraTools: StockpileVisualItem[] = [];
  const picksCount = readPositiveNumber(prodAny?.picks) + readPositiveNumber(workshopAny?.picks);
  const toolsCount = readPositiveNumber(prodAny?.tools) + readPositiveNumber(workshopAny?.tools);
  if (picksCount > 0) {
    primaryTools.push({ kind: 'picks' });
    if (picksCount > 12) extraTools.push({ kind: 'picks' });
  }
  if (toolsCount > 0) {
    primaryTools.push({ kind: 'tools' });
    if (toolsCount > 8) extraTools.push({ kind: 'tools' });
  }
  if (primaryTools.length > 0) primaryQueues.push(primaryTools);
  if (extraTools.length > 0) overflowQueues.push(extraTools);

  // (i) Rolled Cloth Bolts
  const clothCount = readPositiveNumber(state.wardrobe?.cloth);
  if (clothCount > 0) {
    primaryQueues.push([{ kind: 'cloth' }]);
    if (clothCount > 4) overflowQueues.push([{ kind: 'cloth' }]);
  }

  // (j) Milled Flour Sacks (productionQueue + optional workshop alias)
  const flourCount = readPositiveNumber(prodAny?.flour) + readPositiveNumber(workshopAny?.flour);
  if (flourCount > 0) {
    primaryQueues.push([{ kind: 'flour' }]);
    if (flourCount > 4) overflowQueues.push([{ kind: 'flour' }]);
  }

  // 3. Round-robin interleave primary distinct queues first, then overflow duplicate queues
  const globalCap = lowPerf
    ? MAX_VISIBLE_STOCKPILE_ITEMS_LOW_PERF
    : MAX_VISIBLE_STOCKPILE_ITEMS_FULL;
  const interleaved: StockpileVisualItem[] = [];
  const drainRoundRobin = (queues: StockpileVisualItem[][]) => {
    const cursors = new Array<number>(queues.length).fill(0);
    let progressed = true;
    while (progressed && interleaved.length < globalCap) {
      progressed = false;
      for (let q = 0; q < queues.length && interleaved.length < globalCap; q++) {
        const idxInQ = cursors[q];
        if (idxInQ < queues[q].length) {
          interleaved.push(queues[q][idxInQ]);
          cursors[q] = idxInQ + 1;
          progressed = true;
        }
      }
    }
  };
  drainRoundRobin(primaryQueues);
  drainRoundRobin(overflowQueues);

  // 4. Distribute deterministically across prioritized storage tiles
  const allSlots: StockpileTileVisualSlot[] = [];
  let itemCursor = 0;
  for (let i = 0; i < orderedTiles.length; i++) {
    const entry = orderedTiles[i];
    const perTileCap = lowPerf
      ? MAX_STOCKPILE_ITEMS_LOW_PERF_PER_TILE
      : entry.surface === 'shelf'
        ? MAX_SHELF_ITEMS_PER_TILE
        : MAX_STOCKPILE_ITEMS_PER_TILE;
    const assigned: StockpileVisualItem[] = [];
    while (assigned.length < perTileCap && itemCursor < interleaved.length) {
      assigned.push(interleaved[itemCursor++]);
    }
    allSlots.push({
      x: entry.tile.x,
      y: entry.tile.y,
      surface: entry.surface,
      indoor: entry.indoor,
      items: assigned,
    });
  }

  if (
    opts?.minX !== undefined &&
    opts?.maxX !== undefined &&
    opts?.minY !== undefined &&
    opts?.maxY !== undefined
  ) {
    return allSlots.filter(
      (s) =>
        s.x >= opts.minX! && s.x <= opts.maxX! && s.y >= opts.minY! && s.y <= opts.maxY!
    );
  }
  return allSlots;
}

/**
 * Draws a crisp, recognizable miniature 2.5D physical stockpile/shelf/carried sprite
 * centered at `(px, py)` with deterministic geometry and zero `NaN` calls.
 */
export function drawStockpileItemSprite(
  ctx: CanvasRenderingContext2D,
  kind: StockpileItemKind,
  px: number,
  py: number,
  tint?: string
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  ctx.save();

  // Subtle grounded contact shadow beneath each physical item
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(px, py + 3.6, 5.2, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'coat' || kind === 'parka' || kind === 'wrap') {
    // Folded Coat / Parka / Sun Wrap rendered using the garment's real .tint color
    const clothFill = sanitizeSpriteTint(
      tint,
      kind === 'wrap' ? '#f59e0b' : kind === 'parka' ? '#2563eb' : '#3b82f6'
    );
    ctx.fillStyle = clothFill;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 5.4, py - 3.8, 10.8, 7.6, 1.7);
    ctx.fill();
    ctx.stroke();

    // Crisp collar & lapel V-fold
    ctx.fillStyle = kind === 'parka' ? '#f1f5f9' : kind === 'wrap' ? '#fef3c7' : '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(px - 2.6, py - 3.7);
    ctx.lineTo(px, py - 1.1);
    ctx.lineTo(px + 2.6, py - 3.7);
    ctx.closePath();
    ctx.fill();

    if (kind === 'parka') {
      // Fluffy fur hood trim bar along the top collar
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px - 4.2, py - 4.4, 8.4, 1.6);
    } else if (kind === 'wrap') {
      // Woven sunlit sash diagonal band
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px - 4.6, py + 1.8);
      ctx.lineTo(px + 4.4, py - 1.6);
      ctx.stroke();
    }

    // Folded garment crease lines & center placket buttons
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(px - 4.8, py + 0.9);
    ctx.lineTo(px + 4.8, py + 0.9);
    ctx.moveTo(px, py - 1.0);
    ctx.lineTo(px, py + 3.4);
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.fillRect(px - 0.55, py - 0.2, 1.1, 1.0);
    ctx.fillRect(px - 0.55, py + 1.7, 1.1, 1.0);
  } else if (kind === 'work_gear') {
    // Quilted Vest / Miner's Armor / Leather Utility Belt mini-sprite
    const gearFill = sanitizeSpriteTint(tint, '#475569');
    ctx.fillStyle = gearFill;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(px - 4.4, py - 4.0);
    ctx.lineTo(px - 1.6, py - 4.0);
    ctx.lineTo(px, py - 2.0);
    ctx.lineTo(px + 1.6, py - 4.0);
    ctx.lineTo(px + 4.4, py - 4.0);
    ctx.lineTo(px + 5.0, py + 3.6);
    ctx.lineTo(px - 5.0, py + 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Quilted stitching + leather utility belt with brass buckle
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px - 4.8, py + 0.5, 9.6, 2.0);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(px - 1.2, py + 0.6, 2.4, 1.8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(px - 3.6, py - 2.5, 2.2, 2.0);
    ctx.fillRect(px + 1.4, py - 2.5, 2.2, 2.0);
  } else if (kind === 'weapon_bow' || kind === 'bow') {
    // Curved recurve wooden bow with taut pale bowstring & nocked steel arrow
    ctx.strokeStyle = sanitizeSpriteTint(tint, '#92400e');
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 4.4, py - 4.0);
    ctx.quadraticCurveTo(px + 3.4, py - 2.2, px + 3.6, py + 4.0);
    ctx.stroke();

    // Bowstring
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(px - 4.2, py - 3.8);
    ctx.lineTo(px + 3.4, py + 3.8);
    ctx.stroke();

    // Miniature nocked arrow + steel tip glint
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(px - 3.4, py + 2.8);
    ctx.lineTo(px + 4.4, py - 3.2);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(px + 5.1, py - 3.7);
    ctx.lineTo(px + 3.0, py - 3.4);
    ctx.lineTo(px + 4.1, py - 1.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px - 4.2, py + 2.0, 1.6, 1.5);
  } else if (
    kind === 'weapon_rifle' ||
    kind === 'rifle' ||
    kind === 'smg' ||
    kind === 'charge_rifle' ||
    kind === 'pistol'
  ) {
    // Angled rifle / SMG / charge rifle silhouette with metallic barrel & wooden/polymer stock
    const isCharge = kind === 'charge_rifle' || tint === '#38bdf8';
    const isSmg = kind === 'smg';
    const stockColor = isCharge
      ? '#334155'
      : isSmg
        ? '#475569'
        : sanitizeSpriteTint(tint, '#78350f');

    // Stock
    ctx.strokeStyle = stockColor;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 5.4, py + 3.1);
    ctx.lineTo(px - 1.0, py + 0.6);
    ctx.stroke();

    // Metallic receiver & barrel
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(px - 1.6, py + 0.9);
    ctx.lineTo(px + 5.2, py - 3.2);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(px - 1.2, py + 0.5);
    ctx.lineTo(px + 5.2, py - 3.3);
    ctx.stroke();

    // Specular metallic glint or cyan charge coil
    ctx.fillStyle = isCharge ? '#38bdf8' : '#f8fafc';
    ctx.fillRect(px + 0.6, py - 1.6, 2.4, 1.1);
    if (isSmg) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px - 0.5, py + 0.8, 1.5, 2.8);
    }
  } else if (
    kind === 'weapon_blade' ||
    kind === 'spear' ||
    kind === 'knife' ||
    kind === 'club'
  ) {
    // Steel Spear / Knife / Forged Blade with gleaming metallic edge & crossguard
    const isClub = kind === 'club';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = isClub ? 2.1 : 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 5.0, py + 3.6);
    ctx.lineTo(px + (isClub ? 3.8 : 0.6), py - (isClub ? 2.6 : 0.5));
    ctx.stroke();

    if (isClub) {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(px + 3.6, py - 2.6, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Gleaming steel blade / spearhead
      ctx.fillStyle = sanitizeSpriteTint(tint, '#cbd5e1');
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(px - 0.2, py - 0.1);
      ctx.lineTo(px + 5.4, py - 4.1);
      ctx.lineTo(px + 2.2, py + 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White specular steel glint + brass guard
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(px + 1.0, py - 0.7);
      ctx.lineTo(px + 4.4, py - 3.3);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px - 1.4, py - 0.8, 2.4, 1.3);
    }
  } else if (kind === 'medicine') {
    // Red-Cross White Medicine Kit
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px - 2.0, py - 4.9, 4.0, 1.4);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 5.2, py - 3.6, 10.4, 7.2, 1.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(px - 2.6, py - 0.8, 5.2, 1.6);
    ctx.fillRect(px - 0.8, py - 2.6, 1.6, 5.2);
  } else if (kind === 'meal') {
    // Golden Frontier Meal Box / Artisan Bread Loaf
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 5.3, py - 3.2, 10.6, 6.8, 2.2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(px, py - 0.6, 4.3, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Crisp golden baker's score highlights
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(px - 2.1, py - 1.6);
    ctx.lineTo(px - 0.8, py + 0.3);
    ctx.moveTo(px + 0.6, py - 1.6);
    ctx.lineTo(px + 1.9, py + 0.3);
    ctx.stroke();
  } else if (kind === 'flour') {
    // Tied Cream-Burlap Flour Sack
    ctx.fillStyle = '#e7dcc6';
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 4.4, py - 2.8, 8.8, 6.6, 2.4);
    ctx.fill();
    ctx.stroke();
    // Tied neck & cord
    ctx.fillStyle = '#d6c7ab';
    ctx.fillRect(px - 2.2, py - 4.5, 4.4, 2.0);
    ctx.fillStyle = '#a16207';
    ctx.fillRect(px - 2.5, py - 3.0, 5.0, 1.1);
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(px - 1.5, py - 0.4, 3.0, 2.0);
  } else if (kind === 'cloth') {
    // Rolled Woven Cloth Bolt with end-spiral & binding cord
    const boltColor = sanitizeSpriteTint(tint, '#0ea5e9');
    ctx.fillStyle = boltColor;
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 5.4, py - 3.0, 10.8, 6.0, 2.6);
    ctx.fill();
    ctx.stroke();
    // Spiral rolled end-cap
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(px + 3.5, py, 1.8, 2.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(px + 3.5, py, 0.9, 0, Math.PI * 1.6);
    ctx.stroke();
    // Twine tie
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(px - 1.2, py - 3.1, 1.6, 6.2);
  } else if (kind === 'picks') {
    // Tempered Steel Pickaxe
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 4.6, py + 3.8);
    ctx.lineTo(px + 2.4, py - 2.6);
    ctx.stroke();

    // Curved steel pickaxe head + glint
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(px - 2.6, py - 4.0);
    ctx.quadraticCurveTo(px + 2.4, py - 3.2, px + 4.8, py + 0.8);
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(px - 2.0, py - 3.9);
    ctx.lineTo(px + 1.8, py - 2.8);
    ctx.stroke();
  } else if (kind === 'tools') {
    // Carpenter Hammer / Wrench & Saw Toolset
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 4.4, py + 3.4);
    ctx.lineTo(px + 1.4, py - 2.4);
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.fillRect(px - 0.8, py - 4.2, 5.4, 2.5);
    ctx.strokeRect(px - 0.8, py - 4.2, 5.4, 2.5);
    // Steel chisel / wrench highlight
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px - 4.8, py - 1.6, 3.6, 1.6);
  } else if (kind === 'manual') {
    // Bound Frontier Skill Book (indigo/amber leather spine, cream pages & gold clasp!)
    const coverFill = sanitizeSpriteTint(tint, '#4338ca');
    ctx.fillStyle = coverFill;
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(px - 4.6, py - 4.2, 9.2, 8.2, 1.3);
    ctx.fill();
    ctx.stroke();

    // Spine band
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(px - 4.6, py - 4.0, 2.0, 7.8);
    // Visible cream page fore-edge
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(px + 3.1, py - 3.5, 1.4, 6.8);
    // Gold clasp & embossed emblem
    ctx.fillStyle = '#facc15';
    ctx.fillRect(px + 2.4, py - 0.8, 2.3, 1.6);
    ctx.fillRect(px - 1.1, py - 2.2, 2.6, 1.5);
  } else if (kind === 'sculpture') {
    // Carved Stone / Timber Sculpture on stepped display pedestal
    const figureFill = sanitizeSpriteTint(tint, '#cbd5e1');
    // Stepped dark slate pedestal
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.fillRect(px - 4.4, py + 1.5, 8.8, 2.4);
    ctx.strokeRect(px - 4.4, py + 1.5, 8.8, 2.4);
    // Carved figure / bust silhouette
    ctx.fillStyle = figureFill;
    ctx.beginPath();
    ctx.moveTo(px - 2.8, py + 1.5);
    ctx.lineTo(px - 2.0, py - 2.0);
    ctx.lineTo(px, py - 4.5);
    ctx.lineTo(px + 2.0, py - 2.0);
    ctx.lineTo(px + 2.8, py + 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Chisel specular gleam
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(px - 0.6, py - 3.3, 1.1, 2.8);
  } else if (kind === 'helmet_cloth' || kind === 'helmet_steel' || kind === 'helmet_flak') {
    // Forged Helmet sitting on an indoor armory shelf or carried by a hauler
    if (kind === 'helmet_cloth') {
      // Warm woven frontier hood
      ctx.fillStyle = '#92633e';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(px, py - 0.4, 4.6, Math.PI * 0.86, Math.PI * 2.14);
      ctx.lineTo(px + 4.8, py + 3.2);
      ctx.lineTo(px + 2.4, py + 3.2);
      ctx.lineTo(px + 2.4, py + 0.4);
      ctx.lineTo(px - 2.4, py + 0.4);
      ctx.lineTo(px - 2.4, py + 3.2);
      ctx.lineTo(px - 4.8, py + 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b07d4f';
      ctx.beginPath();
      ctx.arc(px - 1.0, py - 2.2, 1.9, Math.PI, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'helmet_steel') {
      // Brushed-steel domed frontier helmet with riveted brow rim
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(px, py + 0.6, 4.7, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(px - 1.1, py - 1.5, 2.0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px - 5.2, py + 0.3, 10.4, 1.8);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px - 3.6, py + 0.8, 1.0, 0.9);
      ctx.fillRect(px - 0.5, py + 0.8, 1.0, 0.9);
      ctx.fillRect(px + 2.6, py + 0.8, 1.0, 0.9);
    } else {
      // Tactical charcoal-slate ballistic flak helmet with amber goggle visor
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(px, py + 0.4, 4.9, Math.PI * 0.94, Math.PI * 2.06);
      ctx.lineTo(px + 5.0, py + 2.8);
      ctx.lineTo(px - 5.0, py + 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px - 4.7, py - 0.8, 9.4, 2.3);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px - 3.8, py - 0.4, 7.6, 1.5);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px - 3.0, py - 0.3, 2.5, 0.6);
    }
    if (tint === '#facc15') {
      // Masterwork stored helmet golden glint pip
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(px + 3.2, py - 3.2, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Classifies a `state.stockDelivery` parcel into its recognizable 2.5D visual item kind & tint.
 */
function classifyStockDeliveryParcel(box: {
  coat?: { tint?: string; pattern?: string };
  gear?: { kind?: string };
  weapon?: { weapon?: string };
  goods?: string;
  name?: string;
  manual?: unknown;
  sculpture?: unknown;
}): { kind: StockpileItemKind; tint?: string } {
  if (box.coat) {
    const pattern =
      box.coat.pattern === 'parka' ? 'parka' : box.coat.pattern === 'wrap' ? 'wrap' : 'coat';
    return {
      kind: pattern,
      tint: sanitizeSpriteTint(box.coat.tint, '#3b82f6'),
    };
  }
  if (box.gear) {
    const gk = typeof box.gear.kind === 'string' ? box.gear.kind : 'vest';
    return { kind: 'work_gear', tint: WORK_GEAR_TINTS[gk] ?? '#64748b' };
  }
  if (box.weapon?.weapon) {
    return {
      kind: weaponKeyToSpriteKind(box.weapon.weapon),
      tint: weaponKeyToTint(box.weapon.weapon),
    };
  }
  if (box.manual && typeof box.manual === 'object') {
    const m = box.manual as Record<string, unknown>;
    return { kind: 'manual', tint: sanitizeSpriteTint(m.tint, '#4338ca') };
  }
  if (box.sculpture && typeof box.sculpture === 'object') {
    const sc = box.sculpture as Record<string, unknown>;
    const mat = typeof sc.material === 'string' ? sc.material.toLowerCase() : '';
    const fallback = mat.includes('wood') || mat.includes('timber') ? '#b45309' : '#cbd5e1';
    return { kind: 'sculpture', tint: sanitizeSpriteTint(sc.tint, fallback) };
  }
  if (box.goods) {
    if (box.goods === 'cloth') return { kind: 'cloth' };
    if (box.goods === 'flour') return { kind: 'flour' };
    if (box.goods === 'tools') return { kind: 'tools' };
    if (box.goods === 'picks') return { kind: 'picks' };
    if (box.goods === 'medicine') return { kind: 'medicine' };
    if (box.goods === 'meal') return { kind: 'meal' };
  }
  const n = (box.name ?? '').toLowerCase();
  if (/\bflak\s*helmet\b/.test(n)) return { kind: 'helmet_flak' };
  if (/\b(steel\s*helmet|helmet)\b/.test(n)) return { kind: 'helmet_steel' };
  if (/\bhood\b/.test(n)) return { kind: 'helmet_cloth' };
  if (/\bparka\b/.test(n)) return { kind: 'parka', tint: '#2563eb' };
  if (/\bwrap\b/.test(n)) return { kind: 'wrap', tint: '#f59e0b' };
  if (/\b(coat|jacket|cloak|garment|apparel|clothes)\b/.test(n)) return { kind: 'coat', tint: '#3b82f6' };
  if (/\b(cloth|fabric|linen)\b/.test(n)) return { kind: 'cloth' };
  if (/\b(vest|armor|belt|gloves?|mitts?|apron|satchel|cape|gear)\b/.test(n)) return { kind: 'work_gear' };
  if (/\bbow\b/.test(n)) return { kind: 'weapon_bow' };
  if (/\bcharge/.test(n)) return { kind: 'charge_rifle', tint: '#38bdf8' };
  if (/\bsmg\b/.test(n)) return { kind: 'smg', tint: '#475569' };
  if (/\b(rifle|pistol|gun)\b/.test(n)) return { kind: 'weapon_rifle' };
  if (/\b(spear|knife|blade|club|weapon)\b/.test(n)) return { kind: 'weapon_blade' };
  if (/\b(medicine|medkit|tincture|dressings?|herbs?)\b/.test(n)) return { kind: 'medicine' };
  if (/\b(books?|manuals?|tomes?)\b/.test(n)) return { kind: 'manual', tint: '#4338ca' };
  if (/\b(sculptures?|statues?|carvings?)\b/.test(n)) return { kind: 'sculpture', tint: '#cbd5e1' };
  if (/\b(picks?|pickaxes?)\b/.test(n)) return { kind: 'picks' };
  if (/\btools?\b/.test(n)) return { kind: 'tools' };
  if (/\b(flour|grain)\b/.test(n)) return { kind: 'flour' };
  return { kind: 'meal' };
}

/**
 * Resolves the recognizable carried item currently in a colonist's hands
 * (from `state.stockDelivery.items`, `pawn.carrying`, or an active `haul` job).
 */
export function resolveHaulerCarryVisual(
  state: GameState,
  pawn: Pawn
): HaulerCarryVisual | null {
  if (!pawn || pawn.dead || pawn.downed || pawn.job?.type === 'sleep') return null;

  // 1. Check active stockDelivery parcel where this pawn is listed as carrier (or hauling that parcel)
  const parcels = state.stockDelivery?.items;
  if (Array.isArray(parcels) && parcels.length > 0) {
    for (let i = 0; i < parcels.length; i++) {
      const box = parcels[i];
      if (!box) continue;
      if (
        box.carrier === pawn.id ||
        (pawn.job?.type === 'haul' && pawn.job.parcel && box.id === pawn.job.parcel)
      ) {
        const spec = classifyStockDeliveryParcel(
          box as Parameters<typeof classifyStockDeliveryParcel>[0]
        );
        return { kind: spec.kind, tint: spec.tint, source: 'parcel' };
      }
    }
  }

  // 2. Direct carried resource bundle (wood, steel, stone, meal, medicine, raw_food, silver)
  if (pawn.carrying?.type) {
    return { kind: pawn.carrying.type, source: 'carrying' };
  }

  // 3. Active haul job without explicit carrying/parcel record (infer recognizable item from label)
  if (pawn.job?.type === 'haul') {
    const label = (pawn.job.label ?? '').toLowerCase();
    if (/\bflak\s*helmet\b/.test(label)) return { kind: 'helmet_flak', source: 'haul_job' };
    if (/\b(steel\s*helmet|helmet)\b/.test(label)) return { kind: 'helmet_steel', source: 'haul_job' };
    if (/\bhood\b/.test(label)) return { kind: 'helmet_cloth', source: 'haul_job' };
    if (/\bparka\b/.test(label)) {
      return { kind: 'parka', tint: sanitizeSpriteTint(pawn.worn?.tint, '#2563eb'), source: 'haul_job' };
    }
    if (/\bwrap\b/.test(label)) {
      return { kind: 'wrap', tint: sanitizeSpriteTint(pawn.worn?.tint, '#f59e0b'), source: 'haul_job' };
    }
    if (/\b(coat|jacket|cloak|garment|apparel|clothes)\b/.test(label)) {
      return { kind: 'coat', tint: sanitizeSpriteTint(pawn.worn?.tint, '#3b82f6'), source: 'haul_job' };
    }
    if (/\b(cloth|fabric|linen)\b/.test(label)) return { kind: 'cloth', source: 'haul_job' };
    if (/\b(vest|armor|belt|gloves?|mitts?|apron|satchel|cape|gear)\b/.test(label)) {
      return { kind: 'work_gear', source: 'haul_job' };
    }
    if (/\bbow\b/.test(label)) return { kind: 'weapon_bow', source: 'haul_job' };
    if (/\bcharge/.test(label)) return { kind: 'charge_rifle', tint: '#38bdf8', source: 'haul_job' };
    if (/\bsmg\b/.test(label)) return { kind: 'smg', tint: '#475569', source: 'haul_job' };
    if (/\b(rifle|pistol|gun)\b/.test(label)) return { kind: 'weapon_rifle', source: 'haul_job' };
    if (/\b(spear|knife|blade|club|weapon)\b/.test(label)) return { kind: 'weapon_blade', source: 'haul_job' };
    if (/\b(medicine|medkit|tincture|dressings?|herbs?)\b/.test(label)) return { kind: 'medicine', source: 'haul_job' };
    if (/\b(books?|manuals?|tomes?)\b/.test(label)) return { kind: 'manual', tint: '#4338ca', source: 'haul_job' };
    if (/\b(sculptures?|statues?|carvings?)\b/.test(label)) return { kind: 'sculpture', tint: '#cbd5e1', source: 'haul_job' };
    if (/\b(picks?|pickaxes?)\b/.test(label)) return { kind: 'picks', source: 'haul_job' };
    if (/\btools?\b/.test(label)) return { kind: 'tools', source: 'haul_job' };
    if (/\b(flour|grain)\b/.test(label)) return { kind: 'flour', source: 'haul_job' };
    if (/\b(steel|ingots?)\b/.test(label)) return { kind: 'steel', source: 'haul_job' };
    if (/\b(stone|granite)\b/.test(label)) return { kind: 'stone', source: 'haul_job' };
    if (/\b(wood|timber|logs?)\b/.test(label)) return { kind: 'wood', source: 'haul_job' };
    if (/\b(silver|coins?)\b/.test(label)) return { kind: 'silver', source: 'haul_job' };
    return { kind: 'meal', source: 'haul_job' };
  }

  return null;
}

/**
 * Renders the miniature recognizable carried item gripped in a hauler's hands
 * (resource bundle or folded garment / weapon / medkit / book / sculpture / tool / helmet).
 */
export function drawHaulerCarryItem(
  ctx: CanvasRenderingContext2D,
  carry: HaulerCarryVisual,
  skinHex: string,
  bob: number
): void {
  if (!Number.isFinite(bob)) return;
  if (RESOURCE_CARRY_TYPES.has(carry.kind) && carry.source !== 'parcel') {
    drawCarriedBundle(ctx, carry.kind as ResourceType, skinHex, bob);
    return;
  }

  const by = 4.5 + bob;
  drawStockpileItemSprite(ctx, carry.kind as StockpileItemKind, 0, by, carry.tint);

  // Two tiny gripping hands clasping the carried item cleanly
  ctx.save();
  ctx.fillStyle = sanitizeSpriteTint(skinHex, '#f1c27d');
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(-6.4, by + 1.0, 2.0, 0, Math.PI * 2);
  ctx.arc(6.4, by + 1.0, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// Wave 23: 2.5D Modular Starship Hull/Thrusters/Cryopods & Colonist Helmets
// ============================================================================

export type ShipModuleKind =
  | 'ship_reactor'
  | 'ship_beam'
  | 'ship_engine'
  | 'ship_ai_core'
  | 'ship_casket';

export const SHIP_MODULE_KINDS: ReadonlyArray<ShipModuleKind> = [
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
];

const SHIP_MODULE_KIND_SET = new Set<string>(SHIP_MODULE_KINDS);

export function isShipModuleType(st: string | undefined | null): st is ShipModuleKind {
  return typeof st === 'string' && SHIP_MODULE_KIND_SET.has(st);
}

function hasAdjacentShipTile(state: GameState, x: number, y: number): boolean {
  const t = state.tiles[y]?.[x];
  return Boolean(t?.structure && isShipModuleType(t.structure.type as string));
}

function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotOffset = 0
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotOffset + (i * Math.PI * 2) / sides;
    const vx = cx + Math.cos(a) * radius;
    const vy = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

export type ShipLaunchVisualStage = 0 | 1 | 2 | 3;

export function getShipLaunchVisualStage(
  shipLaunch?: { active?: boolean; progress?: number } | null
): { stage: ShipLaunchVisualStage; progress: number; normalized: number } {
  if (!shipLaunch?.active) {
    return { stage: 0, progress: 0, normalized: 0 };
  }
  const raw =
    typeof shipLaunch.progress === 'number' && Number.isFinite(shipLaunch.progress)
      ? shipLaunch.progress
      : 0;
  const progress = Math.max(0, Math.min(100, raw));
  const stage: ShipLaunchVisualStage = progress >= 67 ? 3 : progress >= 34 ? 2 : 1;
  return { stage, progress, normalized: progress / 100 };
}

function hasNearbyStagedColonist(state: GameState, tx: number, ty: number, radius = 3.8): boolean {
  const pawns = state.pawns;
  if (!pawns || pawns.length === 0) return false;
  const cx = tx + 0.5;
  const cy = ty + 0.5;
  const r2 = radius * radius;
  for (let i = 0; i < pawns.length; i++) {
    const p = pawns[i];
    if (p.faction !== 'colony' || p.dead || p.downed) continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= r2) return true;
    if (p.job?.targetX === tx && p.job?.targetY === ty) return true;
    const jLabel = String(p.job?.label ?? '').toLowerCase();
    if (
      (jLabel.includes('board') || jLabel.includes('casket') || jLabel.includes('launch')) &&
      d2 <= 36
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Renders any of the 5 RimWorld-inspired 2.5D Modular Starship structures:
 * `ship_beam`, `ship_reactor`, `ship_engine`, `ship_ai_core`, `ship_casket`.
 * Wave 24 upgrades active launch visuals across 3 deterministic stages:
 * - Stage 1 (0..33% Ignition Warmup): warm amber core glow + compact thruster ignition cones.
 * - Stage 2 (34..66% Reactor Overdrive): cyan-gold conduit surge pulses on connected beams +
 *   double-layer thruster plasma exhaust + radar sweep intensification on ship_ai_core.
 * - Stage 3 (67..100% Orbital Ascent Ready): radiant golden-cyan harmonic halo around reactor,
 *   full-length multi-core thruster plumes, and emerald-gold illuminated ship_casket visors
 *   when colonists are staged/boarding nearby.
 * Strictly deterministic (zero RNG calls, zero NaN) with graceful `lowPerf` culling.
 */
export function drawShipModuleStructure(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  kind: ShipModuleKind,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const launchInfo = getShipLaunchVisualStage(state.shipLaunch);
  const launchActive = launchInfo.stage > 0;
  const launchStage = launchInfo.stage;
  const launchNorm = launchInfo.normalized;
  const connN = hasAdjacentShipTile(state, tile.x, tile.y - 1);
  const connS = hasAdjacentShipTile(state, tile.x, tile.y + 1);
  const connW = hasAdjacentShipTile(state, tile.x - 1, tile.y);
  const connE = hasAdjacentShipTile(state, tile.x + 1, tile.y);

  ctx.save();

  if (kind === 'ship_beam') {
    // Riveted titanium structural spine truss with auto-connecting orthogonal bridge struts
    ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
    ctx.fillRect(px + 10, py + 11.5, 20, 20);
    if (connN) ctx.fillRect(cx - 6, py + 1.5, 12, 16);
    if (connS) ctx.fillRect(cx - 6, cy + 5.5, 12, 15);
    if (connW) ctx.fillRect(px + 1, cy - 4.5, 16, 12);
    if (connE) ctx.fillRect(cx + 4, cy - 4.5, 16, 12);

    const drawStrut = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      horiz: boolean,
      dirIdx: number
    ) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.fillStyle = '#94a3b8';
      if (horiz) {
        ctx.fillRect(sx, sy, sw, 2.4);
        ctx.fillRect(sx, sy + sh - 2.4, sw, 2.4);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(sx, sy + 0.4, sw, 0.9);
      } else {
        ctx.fillRect(sx, sy, 2.4, sh);
        ctx.fillRect(sx + sw - 2.4, sy, 2.4, sh);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(sx + 0.4, sy, 0.9, sh);
      }
      // Diagonal truss cross-bracing
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sx + 2, sy + 2);
      ctx.lineTo(sx + sw - 2, sy + sh - 2);
      ctx.moveTo(sx + sw - 2, sy + 2);
      ctx.lineTo(sx + 2, sy + sh - 2);
      ctx.stroke();
      // Power conduit centerline
      ctx.fillStyle = launchActive ? '#67e8f9' : '#0ea5e9';
      if (horiz) ctx.fillRect(sx, sy + sh / 2 - 0.8, sw, 1.6);
      else ctx.fillRect(sx + sw / 2 - 0.8, sy, 1.6, sh);

      // Wave 24 Stage 2 & 3: Deterministic cyan-gold power-conduit surge pulses along connected trusses (culled in lowPerf)
      if (launchStage >= 2 && !lowPerf) {
        const pulseCount = launchStage === 3 ? 2 : 1;
        const speed = launchStage === 3 ? 2.35 : 1.55;
        const packetLen = launchStage === 3 ? 6.4 : 4.8;
        for (let p = 0; p < pulseCount; p++) {
          const u = reducedMotion
            ? 0.3 + p * 0.42
            : positiveMod(
                safeTime * speed + tile.x * 0.37 + tile.y * 0.53 + dirIdx * 0.23 + p * 0.5,
                1
              );
          const span = Math.max(2, (horiz ? sw : sh) - packetLen);
          const offset = u * span;
          ctx.fillStyle = launchStage === 3 ? 'rgba(34, 211, 238, 0.88)' : 'rgba(103, 232, 249, 0.80)';
          if (horiz) {
            ctx.fillRect(sx + offset, sy + sh / 2 - 1.5, packetLen, 3.0);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(sx + offset + 1.1, sy + sh / 2 - 0.85, Math.max(1.8, packetLen - 2.2), 1.7);
          } else {
            ctx.fillRect(sx + sw / 2 - 1.5, sy + offset, 3.0, packetLen);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(sx + sw / 2 - 0.85, sy + offset + 1.1, 1.7, Math.max(1.8, packetLen - 2.2));
          }
        }
      }
    };

    if (connN) drawStrut(cx - 6, py, 12, 15, false, 0);
    if (connS) drawStrut(cx - 6, cy + 5, 12, 15, false, 1);
    if (connW) drawStrut(px, cy - 6, 15, 12, true, 2);
    if (connE) drawStrut(cx + 5, cy - 6, 15, 12, true, 3);

    // Central riveted titanium hub node
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 10, py + 10, 20, 20, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 13, py + 13, 14, 14);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px + 13.5, py + 13.5);
    ctx.lineTo(px + 26.5, py + 26.5);
    ctx.moveTo(px + 26.5, py + 13.5);
    ctx.lineTo(px + 13.5, py + 26.5);
    ctx.stroke();

    // Titanium rivets & conduit hub node
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(px + 11.2, py + 11.2, 1.6, 1.6);
    ctx.fillRect(px + 27.2, py + 11.2, 1.6, 1.6);
    ctx.fillRect(px + 11.2, py + 27.2, 1.6, 1.6);
    ctx.fillRect(px + 27.2, py + 27.2, 1.6, 1.6);

    if (launchActive && !lowPerf) {
      const hubPulse = reducedMotion
        ? 0.72
        : 0.55 + Math.sin(safeTime * (4.5 + launchStage * 2.2) + tile.x * 0.7 + tile.y * 0.5) * 0.35;
      if (launchStage === 1) {
        ctx.fillStyle = `rgba(251, 191, 36, ${(hubPulse * 0.34).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = launchStage === 3 ? '#fde047' : '#67e8f9';
        ctx.lineWidth = launchStage === 3 ? 1.55 : 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, launchStage === 3 ? 5.6 : 4.6, 0, Math.PI * 2);
        ctx.stroke();
        if (launchStage === 3) {
          ctx.fillStyle = `rgba(34, 211, 238, ${(hubPulse * 0.36).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.fillStyle = launchActive ? (launchStage === 3 ? '#fef08a' : '#fbbf24') : '#22d3ee';
    ctx.beginPath();
    ctx.arc(cx, cy, launchStage === 3 ? 2.8 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ship_reactor') {
    // Central fusion core turbine with radial golden fins, metallic octagonal housing & multi-stage plasma core
    drawBuildingShadow(ctx, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 3, 8);
    // Orthogonal docking collar stubs
    ctx.fillStyle = '#64748b';
    if (connN) ctx.fillRect(cx - 5, py, 10, 4);
    if (connS) ctx.fillRect(cx - 5, py + TILE_SIZE - 4, 10, 4);
    if (connW) ctx.fillRect(px, cy - 5, 4, 10);
    if (connE) ctx.fillRect(px + TILE_SIZE - 4, cy - 5, 4, 10);

    // Metallic octagonal containment housing
    traceRegularPolygon(ctx, cx, cy, 18.2, 8, Math.PI / 8);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    traceRegularPolygon(ctx, cx, cy, 15.6, 8, Math.PI / 8);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 8 Radial golden cooling turbine fins
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.strokeStyle = i % 2 === 0 ? '#f59e0b' : '#d97706';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx + cos * 8.2, cy + sin * 8.2);
      ctx.lineTo(cx + cos * 14.8, cy + sin * 14.8);
      ctx.stroke();
      ctx.fillStyle = launchStage >= 2 ? '#fef08a' : '#fde68a';
      ctx.beginPath();
      ctx.arc(cx + cos * 14.2, cy + sin * 14.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner fusion turbine chamber
    ctx.fillStyle = '#0c1929';
    ctx.beginPath();
    ctx.arc(cx, cy, 10.6, 0, Math.PI * 2);
    ctx.fill();

    const freq = launchStage === 0 ? 3.8 : 9.0 + launchStage * 2.5;
    const pulse =
      reducedMotion || lowPerf ? 0.84 : 0.65 + Math.sin(safeTime * freq + tile.x * 0.5) * 0.35;

    if (!lowPerf) {
      // Stage 3 (67..100% Orbital Ascent Ready): Radiant golden-cyan harmonic halo around ship_reactor
      if (launchStage === 3) {
        const haloR = 23.5 + pulse * 3.8;
        const grad = ctx.createRadialGradient(cx, cy, 4.5, cx, cy, haloR);
        grad.addColorStop(0, `rgba(254, 240, 138, ${(0.42 + pulse * 0.22).toFixed(2)})`);
        grad.addColorStop(0.52, `rgba(34, 211, 238, ${(0.28 + pulse * 0.16).toFixed(2)})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fill();

        const harmRot = reducedMotion ? 0.4 : -safeTime * 3.4;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.arc(cx, cy, 16.8, harmRot, harmRot + Math.PI * 0.72);
        ctx.stroke();
        ctx.strokeStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(cx, cy, 16.8, harmRot + Math.PI, harmRot + Math.PI * 1.72);
        ctx.stroke();

        // 4 Harmonic orbital flare nodes
        for (let f = 0; f < 4; f++) {
          const fa = harmRot * 1.35 + (f * Math.PI) / 2;
          ctx.fillStyle = f % 2 === 0 ? '#fef9c3' : '#67e8f9';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(fa) * 16.8, cy + Math.sin(fa) * 16.8, 1.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Outer plasma halo + pulsing cyan/amber launch ring (culled in lowPerf)
      const outerHaloR =
        launchStage === 0 ? 12.8 : 13.4 + launchNorm * 3.6 + (launchStage === 3 ? 1.2 : 0);
      ctx.fillStyle = launchActive
        ? `rgba(251, 191, 36, ${(pulse * (0.28 + launchStage * 0.06)).toFixed(2)})`
        : `rgba(34, 211, 238, ${(pulse * 0.32).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, outerHaloR, 0, Math.PI * 2);
      ctx.fill();

      const rot = reducedMotion
        ? 0
        : safeTime * (launchStage === 0 ? 1.6 : 3.6 + launchStage * 1.6);
      ctx.strokeStyle = launchActive ? '#fbbf24' : '#67e8f9';
      ctx.lineWidth = launchStage >= 2 ? 2.25 : 2.0;
      ctx.beginPath();
      ctx.arc(cx, cy, 9.8, rot, rot + Math.PI * 0.65);
      ctx.stroke();
      ctx.strokeStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(cx, cy, 9.8, rot + Math.PI, rot + Math.PI * 1.65);
      ctx.stroke();

      // Stage 2 & 3: Overdrive cyan-gold plasma conduit discharges from turbine ring to fins
      if (launchStage >= 2) {
        for (let d = 0; d < 4; d++) {
          const da = rot * 0.8 + (d * Math.PI) / 2;
          ctx.strokeStyle = d % 2 === 0 ? '#67e8f9' : '#fde047';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(da) * 9.8, cy + Math.sin(da) * 9.8);
          ctx.lineTo(cx + Math.cos(da) * 14.4, cy + Math.sin(da) * 14.4);
          ctx.stroke();
        }
      }
    } else if (launchActive) {
      // Compact static high-contrast amber+cyan launch ring in lowPerf
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 10.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Containment cyan rim + radiant fusion core (Stage 1 warm amber warmup, Stage 2/3 cyan-gold overdrive)
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle =
      launchStage === 1
        ? `rgba(245, 158, 11, ${(0.55 + pulse * 0.38).toFixed(2)})`
        : `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 6.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = launchActive
      ? launchStage === 3
        ? '#ffffff'
        : '#fef08a'
      : '#ecfeff';
    ctx.beginPath();
    ctx.arc(cx, cy, launchStage === 3 ? 4.0 : 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ship_engine') {
    // Twin brushed-steel thruster nacelles with golden heat baffles + multi-stage deterministic plasma exhaust
    let angle = 0; // Exhaust faces South by default (+y)
    if (connN && !connS) angle = 0;
    else if (connS && !connN) angle = Math.PI;
    else if (connW && !connE) angle = -Math.PI / 2;
    else if (connE && !connW) angle = Math.PI / 2;

    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Grounded thruster shadow
    ctx.fillStyle = 'rgba(11, 17, 20, 0.30)';
    ctx.beginPath();
    ctx.roundRect(-15.5, -15.5, 31, 32, 4);
    ctx.fill();

    // Forward titanium bulkhead yoke
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-16, -18, 32, 8.5, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-14.5, -16.8, 29, 2.0);

    // Center hydraulic tie-bar
    ctx.fillStyle = '#334155';
    ctx.fillRect(-2.6, -10, 5.2, 17);

    // Twin brushed-steel nacelles at x = -8.5 and x = +8.5
    for (let i = 0; i < 2; i++) {
      const nx = i === 0 ? -8.5 : 8.5;
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(nx - 5.4, -12.5, 10.8, 22, 3);
      ctx.fill();
      ctx.stroke();

      // Brushed-steel vertical sheen + shadowed right edge
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(nx - 3.9, -11.4, 2.5, 19.6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(nx + 2.5, -11.4, 2.2, 19.6);

      // Golden thermal heat baffles
      for (let b = 0; b < 3; b++) {
        const by = -8.2 + b * 5.4;
        ctx.fillStyle = '#d97706';
        ctx.fillRect(nx - 5.2, by, 10.4, 2.3);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(nx - 4.2, by + 0.3, 6.2, 0.9);
      }

      // Flared dark exhaust nozzle bell
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(nx - 4.2, 9.2);
      ctx.lineTo(nx + 4.2, 9.2);
      ctx.lineTo(nx + 5.6, 15.8);
      ctx.lineTo(nx - 5.6, 15.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Brass nozzle collar rim
      ctx.fillStyle = '#b45309';
      ctx.fillRect(nx - 4.8, 8.8, 9.6, 1.8);

      // Multi-stage launch plasma exhaust flames
      if (launchActive) {
        if (!lowPerf) {
          const flick = reducedMotion
            ? 0.85
            : 0.72 + Math.sin(safeTime * (14 + launchStage * 4) + tile.x * 2.1 + tile.y * 1.3 + i * 1.9) * 0.28;
          const sway = reducedMotion
            ? 0
            : Math.sin(safeTime * (18 + launchStage * 4) + tile.x + i * 2.4) *
              (launchStage === 3 ? 1.45 : 1.0);

          // Stage 1: compact ignition cones; Stage 2: double-layer plasma exhaust; Stage 3: full-length multi-core plumes
          const flameLen =
            launchStage === 1
              ? 7.8 + launchNorm * 9.0 + flick * 4.8
              : launchStage === 2
                ? 14.8 + Math.max(0, launchNorm - 0.33) * 14.0 + flick * 7.2
                : 23.0 + Math.max(0, launchNorm - 0.66) * 15.0 + flick * 9.5;
          const plumeWidth = launchStage === 1 ? 4.4 : launchStage === 2 ? 5.1 : 5.8;

          // Stage 3 radiant nozzle heat halo
          if (launchStage === 3) {
            const exhaustHalo = ctx.createRadialGradient(nx, 18.0, 1.5, nx, 22.0, 14.5);
            exhaustHalo.addColorStop(0, `rgba(254, 240, 138, ${(0.38 + flick * 0.14).toFixed(2)})`);
            exhaustHalo.addColorStop(0.55, 'rgba(56, 189, 248, 0.24)');
            exhaustHalo.addColorStop(1, 'rgba(249, 115, 22, 0)');
            ctx.fillStyle = exhaustHalo;
            ctx.beginPath();
            ctx.arc(nx, 20.0, 14.5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Outer orange-amber thermal plume
          ctx.fillStyle = `rgba(249, 115, 22, ${(0.72 + flick * 0.22).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(nx - plumeWidth, 15.6);
          ctx.quadraticCurveTo(nx - plumeWidth * 0.88, 15.6 + flameLen * 0.55, nx + sway, 15.6 + flameLen);
          ctx.quadraticCurveTo(nx + plumeWidth * 0.88, 15.6 + flameLen * 0.55, nx + plumeWidth, 15.6);
          ctx.closePath();
          ctx.fill();

          // Stage 2 & 3 intermediate golden plasma overdrive sheath (double-layer exhaust)
          if (launchStage >= 2) {
            ctx.fillStyle = `rgba(250, 204, 21, ${(0.68 + flick * 0.2).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(nx - plumeWidth * 0.74, 15.6);
            ctx.quadraticCurveTo(
              nx - plumeWidth * 0.62,
              15.6 + flameLen * 0.48,
              nx + sway * 0.78,
              15.6 + flameLen * 0.86
            );
            ctx.quadraticCurveTo(
              nx + plumeWidth * 0.62,
              15.6 + flameLen * 0.48,
              nx + plumeWidth * 0.74,
              15.6
            );
            ctx.closePath();
            ctx.fill();
          }

          // Electric blue-cyan inner plasma jet
          const innerW = launchStage === 1 ? 2.6 : launchStage === 2 ? 3.3 : 3.9;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(nx - innerW, 15.6);
          ctx.quadraticCurveTo(nx - innerW * 0.8, 15.6 + flameLen * 0.42, nx + sway * 0.6, 15.6 + flameLen * 0.72);
          ctx.quadraticCurveTo(nx + innerW * 0.8, 15.6 + flameLen * 0.42, nx + innerW, 15.6);
          ctx.closePath();
          ctx.fill();

          // White-hot core spear (multi-core in Stage 3)
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.ellipse(nx, 17.8, launchStage === 3 ? 2.2 : 1.7, Math.max(2.0, flameLen * 0.24), 0, 0, Math.PI * 2);
          ctx.fill();

          if (launchStage === 3) {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.ellipse(nx, 18.6, 1.15, Math.max(2.8, flameLen * 0.34), 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Stage 2 & 3 deterministic mach shock diamonds pulsing down the plasma jet
          if (launchStage >= 2) {
            const diamondCount = launchStage === 3 ? 3 : 1;
            for (let d = 0; d < diamondCount; d++) {
              const frac = 0.28 + d * 0.22;
              const dy = 15.6 + flameLen * frac;
              const dx = nx + sway * frac * 0.65;
              const dw = Math.max(1.2, (3.2 - d * 0.65) * (0.85 + flick * 0.15));
              ctx.fillStyle = d % 2 === 0 ? '#fef9c3' : '#67e8f9';
              ctx.beginPath();
              ctx.ellipse(dx, dy, dw, 1.35, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else {
          // Graceful lowPerf culling: compact static nozzle ignition glow only
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(nx, 15.4, 3.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(nx, 15.0, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (kind === 'ship_ai_core') {
    // Sleek hexagonal flight computer core with glowing cyan orbital sensor dish & multi-stage radar sweep
    drawBuildingShadow(ctx, px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 5, 9);
    ctx.fillStyle = '#64748b';
    if (connN) ctx.fillRect(cx - 4.5, py, 9, 4);
    if (connS) ctx.fillRect(cx - 4.5, py + TILE_SIZE - 4, 9, 4);
    if (connW) ctx.fillRect(px, cy - 4.5, 4, 9);
    if (connE) ctx.fillRect(px + TILE_SIZE - 4, cy - 4.5, 4, 9);

    // Sleek hexagonal titanium computer chassis
    traceRegularPolygon(ctx, cx, cy, 17.6, 6, 0);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    traceRegularPolygon(ctx, cx, cy, 14.4, 6, 0);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Golden data-bus corner nodes at the 6 hex vertices
    ctx.fillStyle = launchStage >= 2 ? '#fde047' : '#f59e0b';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 14.8, cy + Math.sin(a) * 14.8, launchStage >= 2 ? 1.55 : 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing cyan orbital sensor dish
    ctx.fillStyle = '#083344';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 10.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(103, 232, 249, 0.42)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 6.8, 0, Math.PI * 2);
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    // Deterministic rotating radar sweep (intensifies in Stage 2/3, culled cleanly in lowPerf)
    if (!lowPerf) {
      const sweepSpeed =
        launchStage === 0 ? 1.65 : launchStage === 1 ? 2.8 : launchStage === 2 ? 4.6 : 6.2;
      const sweep = reducedMotion
        ? -Math.PI * 0.35
        : (safeTime * sweepSpeed + tile.x * 0.7 + tile.y * 1.1) % (Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 10.5, sweep - 0.72, sweep);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweep) * 10.4, cy + Math.sin(sweep) * 10.4);
      ctx.stroke();

      // Telemetry contact blip inside sweep wake
      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(sweep - 0.28) * 6.8, cy + Math.sin(sweep - 0.28) * 6.8, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Wave 24 Stage 2 & 3: Radar sweep intensification — counter-sweep golden harmonic wedge & expanding orbital lock pulse
      if (launchStage >= 2) {
        const counterSweep = reducedMotion ? Math.PI * 0.65 : sweep + Math.PI;
        ctx.fillStyle =
          launchStage === 3 ? 'rgba(253, 224, 71, 0.34)' : 'rgba(250, 204, 21, 0.24)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 10.5, counterSweep - 0.62, counterSweep);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(counterSweep) * 10.2, cy + Math.sin(counterSweep) * 10.2);
        ctx.stroke();

        // Expanding deterministic orbital telemetry lock ring
        const pingPhase = reducedMotion
          ? 0.55
          : positiveMod(safeTime * (launchStage === 3 ? 1.7 : 1.15) + tile.x * 0.3, 1);
        const pingR = 3.5 + pingPhase * 11.5;
        const pingAlpha = Math.max(0.08, (1 - pingPhase) * (launchStage === 3 ? 0.85 : 0.65));
        ctx.strokeStyle = `rgba(103, 232, 249, ${pingAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.arc(cx, cy, pingR, 0, Math.PI * 2);
        ctx.stroke();

        // Golden orbital lock blip
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(counterSweep - 0.22) * 7.4,
          cy + Math.sin(counterSweep - 0.22) * 7.4,
          1.45,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Central orbital transceiver core
    ctx.fillStyle = launchStage === 3 ? '#fde047' : '#22d3ee';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ship_casket') {
    // Pressurized white-titanium oval cryptosleep stasis pod with frosted glass visor & steady emerald/cyan life-support LEDs
    drawBuildingShadow(ctx, px + 6.5, py + 3.5, TILE_SIZE - 13, TILE_SIZE - 5, 10);

    // Titanium mounting cradle & docking clamps
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 9, py + 1.5, TILE_SIZE - 18, 4.5);
    ctx.fillRect(px + 9, py + TILE_SIZE - 6, TILE_SIZE - 18, 4.5);
    if (connW) ctx.fillRect(px, cy - 4, 8, 8);
    if (connE) ctx.fillRect(px + TILE_SIZE - 8, cy - 4, 8, 8);

    // White-titanium pressurized oval capsule shell
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(px + 7.5, py + 3.5, TILE_SIZE - 15, TILE_SIZE - 7, 11);
    ctx.fill();
    ctx.stroke();

    // Upper white-titanium bevel highlight & pressure rib bands
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(px + 9.2, py + 5.0, TILE_SIZE - 20.5, TILE_SIZE - 11, 8.5);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(px + 8.5, py + 27.5);
    ctx.lineTo(px + TILE_SIZE - 8.5, py + 27.5);
    ctx.stroke();

    const stagedBoardingReady =
      launchStage === 3 && hasNearbyStagedColonist(state, tile.x, tile.y);

    // Frosted cyan-ice glass visor dome
    ctx.fillStyle = stagedBoardingReady ? '#064e3b' : '#0c4a6e';
    ctx.beginPath();
    ctx.ellipse(cx, py + 15.2, 7.2, 8.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = stagedBoardingReady
      ? 'rgba(52, 211, 153, 0.84)'
      : 'rgba(125, 211, 252, 0.78)';
    ctx.strokeStyle = stagedBoardingReady ? '#fde047' : '#bae6fd';
    ctx.lineWidth = stagedBoardingReady ? 1.55 : 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, py + 15.2, 6.4, 7.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Frosted glass diagonal specular gleam
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 3.2, py + 11.2);
    ctx.lineTo(cx + 1.8, py + 16.0);
    ctx.moveTo(cx - 1.4, py + 9.8);
    ctx.lineTo(cx + 2.8, py + 13.8);
    ctx.stroke();

    // Steady emerald & cyan life-support LED status bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px + 12.2, py + 29.4, 15.6, 3.6);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(px + 13.4, py + 30.2, 3.4, 2.0);
    ctx.fillRect(px + 18.2, py + 30.2, 3.4, 2.0);
    ctx.fillStyle = stagedBoardingReady ? '#fde047' : '#22d3ee';
    ctx.fillRect(px + 23.0, py + 30.2, 3.4, 2.0);

    if (launchActive && !lowPerf) {
      const cryoPulse = reducedMotion ? 0.24 : 0.16 + Math.sin(safeTime * (4.5 + launchStage) + tile.x) * 0.1;
      if (stagedBoardingReady) {
        // Wave 24 Stage 3 Orbital Ascent Ready: Illuminated emerald-gold stasis visor when colonists are staged/boarding nearby
        ctx.fillStyle = `rgba(16, 185, 129, ${(0.28 + cryoPulse).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(cx, py + 15.2, 9.4, 11.0, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.ellipse(cx, py + 15.2, 8.6, 10.2, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Golden boarding-ready lock pips on cradle clamps
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 3.2, py + 2.6, 6.4, 1.8);
        ctx.fillRect(cx - 3.2, py + TILE_SIZE - 4.6, 6.4, 1.8);
      } else {
        ctx.fillStyle = `rgba(34, 211, 238, ${Math.max(0.05, cryoPulse + (launchStage >= 2 ? 0.08 : 0)).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(cx, py + 15.2, 8.6, 10.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

/**
 * Renders a colonist's equipped Wave 22 craftable helmet cleanly on top of the head
 * (`cloth_hood`, `steel_helmet`, `flak_helmet`) plus a deterministic golden star glint
 * for `quality === 'masterwork'` (culled cleanly in `lowPerf`).
 */
export function drawColonistHelmet(
  ctx: CanvasRenderingContext2D,
  helmet: HelmetItem,
  bob: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!helmet || !Number.isFinite(bob)) return;
  if (typeof helmet.condition === 'number' && helmet.condition <= 0) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;

  ctx.save();

  if (helmet.kind === 'cloth_hood') {
    // Warm woven frontier hood wrapping the crown and draping softly along both cheeks
    ctx.fillStyle = '#92633e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, -10.0 + bob, 9.1, Math.PI * 0.84, Math.PI * 2.16);
    ctx.lineTo(9.0, -2.6 + bob);
    ctx.lineTo(6.3, -2.6 + bob);
    ctx.lineTo(6.5, -8.8 + bob);
    ctx.arc(0, -9.8 + bob, 6.7, Math.PI * 1.94, Math.PI * 1.06, true);
    ctx.lineTo(-6.3, -2.6 + bob);
    ctx.lineTo(-9.0, -2.6 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Woven wool crown highlight & stitched seam
    ctx.fillStyle = '#b07d4f';
    ctx.beginPath();
    ctx.arc(-1.2, -12.6 + bob, 4.6, Math.PI * 1.08, Math.PI * 1.92);
    ctx.fill();
    ctx.strokeStyle = '#5c3a1e';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(0, -10.2 + bob, 7.6, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  } else if (helmet.kind === 'steel_helmet') {
    // Brushed-steel domed frontier helmet with riveted brow rim
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, -10.4 + bob, 9.0, Math.PI * 0.94, Math.PI * 2.06);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Side temple flanges
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-9.0, -10.6 + bob, 2.2, 3.6);
    ctx.fillRect(6.8, -10.6 + bob, 2.2, 3.6);

    // Brushed-steel dome specular sheen
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(-1.8, -13.2 + bob, 4.2, Math.PI * 1.06, Math.PI * 1.94);
    ctx.fill();

    // Riveted brow rim
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(-9.5, -11.9 + bob, 19.0, 2.6, 1.1);
    ctx.fill();
    ctx.stroke();

    // Three steel rivets across the brow band
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-6.2, -11.1 + bob, 1.3, 1.2);
    ctx.fillRect(-0.65, -11.1 + bob, 1.3, 1.2);
    ctx.fillRect(4.9, -11.1 + bob, 1.3, 1.2);
  } else if (helmet.kind === 'flak_helmet') {
    // Tactical charcoal-slate ballistic helmet with amber goggle visor
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(0, -10.4 + bob, 9.3, Math.PI * 0.90, Math.PI * 2.10);
    ctx.lineTo(9.2, -5.8 + bob);
    ctx.lineTo(6.9, -5.8 + bob);
    ctx.lineTo(6.9, -9.8 + bob);
    ctx.lineTo(-6.9, -9.8 + bob);
    ctx.lineTo(-6.9, -5.8 + bob);
    ctx.lineTo(-9.2, -5.8 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sloped ballistic crown armor plate
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(0, -12.6 + bob, 6.2, Math.PI * 1.08, Math.PI * 1.92);
    ctx.fill();

    // Tactical goggle visor housing & glowing amber lens
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(-7.8, -12.3 + bob, 15.6, 3.4, 1.3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(-6.6, -11.7 + bob, 13.2, 2.2, 0.9);
    ctx.fill();

    // Amber visor specular glare streak & side strap clips
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-5.2, -11.4 + bob, 4.4, 0.85);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-8.3, -11.4 + bob, 1.3, 1.6);
    ctx.fillRect(7.0, -11.4 + bob, 1.3, 1.6);
  }

  // Subtle golden masterwork star glint when quality === 'masterwork' (animated glint culled in lowPerf)
  if (helmet.quality === 'masterwork') {
    if (!lowPerf) {
      const glintScale = reducedMotion ? 1.0 : 0.78 + Math.sin(safeTime * 4.2 + bob) * 0.22;
      const gx = 5.4;
      const gy = -15.8 + bob;
      const rOuter = 3.2 * glintScale;
      const rInner = 1.1 * glintScale;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? rOuter : rInner;
        const sx = gx + Math.cos(a) * r;
        const sy = gy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(gx, gy, Math.max(0.6, 1.0 * glintScale), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Static minimal gold crest pip in lowPerf
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-1.4, -17.2 + bob, 2.8, 1.3);
    }
  }

  ctx.restore();
}

// ============================================================================
// Wave 24: Allied Frontier Ranger Distinction (Mantle/Clasp & Nameplate Shield)
// ============================================================================

export function isAlliedRangerPawn(
  pawn: Pick<Pawn, 'id' | 'faction' | 'job'> | null | undefined
): boolean {
  if (!pawn) return false;
  if (typeof pawn.id === 'string' && pawn.id.startsWith('ally-ranger-')) return true;
  if (pawn.faction === 'visitor' && pawn.job?.label === 'Allied Ranger') return true;
  return false;
}

/**
 * Draws a crisp emerald-gold frontier shoulder mantle, twin epaulets, and golden
 * chest clasp on an arriving Allied Frontier Ranger pawn. Deterministic, 0 NaN.
 */
export function drawAlliedRangerMantle(ctx: CanvasRenderingContext2D, bob: number): void {
  if (!Number.isFinite(bob)) return;
  ctx.save();

  // Emerald frontier shoulder mantle draped across upper shoulders & collar
  ctx.fillStyle = '#047857';
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-10.4, 2.2 + bob);
  ctx.quadraticCurveTo(-9.6, -2.4 + bob, -4.6, -2.5 + bob);
  ctx.lineTo(4.6, -2.5 + bob);
  ctx.quadraticCurveTo(9.6, -2.4 + bob, 10.4, 2.2 + bob);
  ctx.lineTo(8.4, 5.2 + bob);
  ctx.quadraticCurveTo(0, 3.4 + bob, -8.4, 5.2 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Upper emerald-jade shoulder highlight bevel
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.moveTo(-8.4, -0.4 + bob);
  ctx.quadraticCurveTo(0, -2.1 + bob, 8.4, -0.4 + bob);
  ctx.lineTo(7.4, 1.4 + bob);
  ctx.quadraticCurveTo(0, -0.2 + bob, -7.4, 1.4 + bob);
  ctx.closePath();
  ctx.fill();

  // Crisp golden frontier trim along lower mantle hem
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(-8.2, 4.4 + bob);
  ctx.quadraticCurveTo(0, 2.7 + bob, 8.2, 4.4 + bob);
  ctx.stroke();

  // Twin emerald-gold shoulder epaulets
  for (const sign of [-1, 1]) {
    ctx.fillStyle = '#059669';
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(sign < 0 ? -9.8 : 6.0, -1.6 + bob, 3.8, 2.6, 1.0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(sign < 0 ? -8.6 : 7.2, -0.9 + bob, 1.4, 1.2);
  }

  // Ornate golden frontier collar clasp brooch
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -1.6 + bob);
  ctx.lineTo(2.7, 0.7 + bob);
  ctx.lineTo(0, 3.2 + bob);
  ctx.lineTo(-2.7, 0.7 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(-0.4, 0.2 + bob, 0.85, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a crisp miniature golden chevron/shield badge beside an Allied Frontier
 * Ranger's nameplate so players immediately distinguish allies from travelers/raiders.
 */
export function drawAlliedRangerShieldBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number
): void {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  ctx.save();

  // Miniature golden heraldic shield silhouette
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 4.4);
  ctx.lineTo(cx + 3.8, cy - 3.1);
  ctx.lineTo(cx + 3.3, cy + 1.1);
  ctx.quadraticCurveTo(cx + 2.0, cy + 3.4, cx, cy + 4.4);
  ctx.quadraticCurveTo(cx - 2.0, cy + 3.4, cx - 3.3, cy + 1.1);
  ctx.lineTo(cx - 3.8, cy - 3.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Emerald inner heraldic field
  ctx.fillStyle = '#059669';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3.1);
  ctx.lineTo(cx + 2.5, cy - 2.2);
  ctx.lineTo(cx + 2.1, cy + 0.7);
  ctx.lineTo(cx, cy + 2.9);
  ctx.lineTo(cx - 2.1, cy + 0.7);
  ctx.lineTo(cx - 2.5, cy - 2.2);
  ctx.closePath();
  ctx.fill();

  // Crisp golden chevron inside shield
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 1.6, cy - 0.5);
  ctx.lineTo(cx, cy + 1.2);
  ctx.lineTo(cx + 1.6, cy - 0.5);
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// Wave 26: 2.5D RimWorld Production Machines, Electric Breakdown Sparks &
// Visible Living Livestock Herd (Strict zero RNG calls, 0 NaN, Read-Only)
// ============================================================================

export type Wave26ProductionStructureKind =
  | 'stonecutter'
  | 'machining_table'
  | 'tool_cabinet'
  | 'multi_analyzer';

const WAVE26_PRODUCTION_STRUCTURE_SET = new Set<string>([
  'stonecutter',
  'machining_table',
  'tool_cabinet',
  'multi_analyzer',
]);

const TOOL_CABINET_LINK_WORKSHOP_SET = new Set<string>([
  'stonecutter',
  'machining_table',
  'butcher_table',
  'brewery',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'drug_lab',
  'art_bench',
  'forge',
  'stove',
  'mill',
  'sewing_table',
  'loom',
  'herb_bench',
  'research_bench',
]);

const PRODUCTION_LINK_MAX_DIST = 5;
const PRODUCTION_LINK_MAX_DIST_SQ = PRODUCTION_LINK_MAX_DIST * PRODUCTION_LINK_MAX_DIST;
const MAX_VISIBLE_LIVESTOCK = 14;

export function isWave26ProductionStructure(
  st: string | undefined | null
): st is Wave26ProductionStructureKind {
  return typeof st === 'string' && WAVE26_PRODUCTION_STRUCTURE_SET.has(st);
}

export function isStructureBrokenDown(
  s: Tile['structure'] | { brokenDown?: boolean } | null | undefined
): boolean {
  return Boolean(s && (s as { brokenDown?: boolean }).brokenDown === true);
}

export interface ProductionLinkTarget {
  x: number;
  y: number;
  type: string;
  active: boolean;
}

function isWorkshopActivelyStaffed(state: GameState, tx: number, ty: number): boolean {
  const pawns = state.pawns;
  if (!Array.isArray(pawns) || pawns.length === 0) return false;
  for (let i = 0; i < pawns.length; i++) {
    const p = pawns[i];
    if (p.faction !== 'colony' || p.dead || p.downed || isResting(p) || !isAtCamp(p)) continue;
    const jobType = String(p.job?.type ?? 'idle');
    if (NON_WORK_JOB_TYPES.has(jobType)) continue;
    if (p.job?.targetX === tx && p.job?.targetY === ty) return true;
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const dx = p.x - (tx + 0.5);
      const dy = p.y - (ty + 0.5);
      if (dx * dx + dy * dy <= 2.6) return true;
    }
  }
  return false;
}

/**
 * Pure read-only helper returning intact workshop tiles within link range (<= 5 tiles)
 * of a `tool_cabinet`. Deterministic ordering (row-major).
 */
export function computeToolCabinetLinkTargets(
  state: GameState,
  tileX: number,
  tileY: number
): ProductionLinkTarget[] {
  if (!Number.isFinite(tileX) || !Number.isFinite(tileY)) return [];
  const targets: ProductionLinkTarget[] = [];
  const y0 = Math.max(0, tileY - PRODUCTION_LINK_MAX_DIST);
  const y1 = Math.min(state.height - 1, tileY + PRODUCTION_LINK_MAX_DIST);
  const x0 = Math.max(0, tileX - PRODUCTION_LINK_MAX_DIST);
  const x1 = Math.min(state.width - 1, tileX + PRODUCTION_LINK_MAX_DIST);

  for (let y = y0; y <= y1; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = x0; x <= x1; x++) {
      if (x === tileX && y === tileY) continue;
      const dx = x - tileX;
      const dy = y - tileY;
      if (dx * dx + dy * dy > PRODUCTION_LINK_MAX_DIST_SQ) continue;
      const t = row[x];
      if (!t?.structure || t.structure.hp <= 0) continue;
      const st = String(t.structure.type);
      if (!TOOL_CABINET_LINK_WORKSHOP_SET.has(st)) continue;
      targets.push({
        x,
        y,
        type: st,
        active: isWorkshopActivelyStaffed(state, x, y),
      });
    }
  }
  return targets;
}

/**
 * Draws subtle dotted golden link lines from `tool_cabinet` structures to adjacent workshops
 * (and dotted cyan links from operational powered `multi_analyzer` pedestals to nearby
 * `research_bench` tiles). Brightens during build mode or active crafting; cleanly culled in `lowPerf`.
 */
export function drawProductionLinkLines(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  activeTool: ActiveTool,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  powered: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (lowPerf) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const idx = getColonyIndex(state);
  const structMap = idx.structureTiles as Record<string, Tile[] | undefined>;
  const cabinets = structMap['tool_cabinet'];
  const analyzers = structMap['multi_analyzer'];
  const hasCabinets = Array.isArray(cabinets) && cabinets.length > 0;
  const hasAnalyzers = Array.isArray(analyzers) && analyzers.length > 0;
  if (!hasCabinets && !hasAnalyzers) return;

  const isBuildMode = activeTool?.category === 'build';
  const pad = PRODUCTION_LINK_MAX_DIST + 1;
  const pulse = reducedMotion ? 0.85 : 0.72 + Math.sin(safeTime * 4.2) * 0.22;

  ctx.save();
  ctx.lineCap = 'round';

  if (hasCabinets) {
    for (let i = 0; i < cabinets.length; i++) {
      const cab = cabinets[i];
      if (!cab?.structure || cab.structure.hp <= 0) continue;
      if (
        cab.x < minX - pad ||
        cab.x > maxX + pad ||
        cab.y < minY - pad ||
        cab.y > maxY + pad
      ) {
        continue;
      }
      const targets = computeToolCabinetLinkTargets(state, cab.x, cab.y);
      if (targets.length === 0) continue;
      const sx = (cab.x + 0.5) * TILE_SIZE;
      const sy = (cab.y + 0.5) * TILE_SIZE;

      for (let j = 0; j < targets.length; j++) {
        const tgt = targets[j];
        const tx = (tgt.x + 0.5) * TILE_SIZE;
        const ty = (tgt.y + 0.5) * TILE_SIZE;
        const highlighted = isBuildMode || tgt.active;
        const alpha = highlighted ? 0.74 * pulse : 0.44 * pulse;

        ctx.strokeStyle = `rgba(251, 191, 36, ${alpha.toFixed(2)})`;
        ctx.lineWidth = highlighted ? 1.75 : 1.25;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Crisp miniature brass-gold link anchor dots at endpoints
        ctx.setLineDash([]);
        ctx.fillStyle = highlighted ? '#fde047' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(tx, ty, highlighted ? 2.4 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (hasAnalyzers && powered) {
    const benches = structMap['research_bench'];
    if (Array.isArray(benches) && benches.length > 0) {
      for (let i = 0; i < analyzers.length; i++) {
        const an = analyzers[i];
        if (!an?.structure || an.structure.hp <= 0 || isStructureBrokenDown(an.structure)) continue;
        if (
          an.x < minX - pad ||
          an.x > maxX + pad ||
          an.y < minY - pad ||
          an.y > maxY + pad
        ) {
          continue;
        }
        const sx = (an.x + 0.5) * TILE_SIZE;
        const sy = (an.y + 0.5) * TILE_SIZE;
        for (let j = 0; j < benches.length; j++) {
          const b = benches[j];
          if (!b?.structure || b.structure.hp <= 0) continue;
          const dx = b.x - an.x;
          const dy = b.y - an.y;
          if (dx * dx + dy * dy > PRODUCTION_LINK_MAX_DIST_SQ) continue;
          const tx = (b.x + 0.5) * TILE_SIZE;
          const ty = (b.y + 0.5) * TILE_SIZE;
          const activeResearch = isBuildMode || isWorkshopActivelyStaffed(state, b.x, b.y);
          const alpha = activeResearch ? 0.68 * pulse : 0.4 * pulse;

          ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
          ctx.lineWidth = activeResearch ? 1.65 : 1.2;
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
  }

  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Renders the 4 Wave 26 RimWorld-inspired 2.5D production & link structures:
 * - `stonecutter`: timber workbench with slate slab, iron chisel rack, and scattered stone chips.
 * - `machining_table`: steel-blue industrial assembly bench with articulated lathe arm, vice clamp,
 *   and green power LED when powered & operational.
 * - `tool_cabinet`: crimson-and-steel frontier mechanics chest with brass drawer pulls.
 * - `multi_analyzer`: hi-tech steel pedestal with floating cyan-gold holographic data rings &
 *   pulsing optic lens when powered & operational (rings cleanly culled in `lowPerf`).
 */
export function drawWave26ProductionStructure(
  ctx: CanvasRenderingContext2D,
  _state: GameState,
  tile: Tile,
  kind: Wave26ProductionStructureKind,
  px: number,
  py: number,
  animTime: number,
  powered: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const seed = tileHash(tile.x + 13, tile.y + 29);
  const broken = isStructureBrokenDown(tile.structure);
  const operational = powered && !broken;

  ctx.save();

  if (kind === 'stonecutter') {
    // Timber workbench with slate slab, iron chisel rack & scattered stone chips
    drawBuildingShadow(ctx, px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);

    // Heavy frontier timber workbench frame
    ctx.fillStyle = '#4a2c17';
    ctx.strokeStyle = '#1e120a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5, TILE_SIZE - 5, TILE_SIZE - 9.5, 4);
    ctx.fill();
    ctx.stroke();

    // Warm oak plank worktop + grain highlight
    ctx.fillStyle = '#8b572e';
    ctx.fillRect(px + 4.5, py + 7, TILE_SIZE - 9, TILE_SIZE - 13.5);
    ctx.fillStyle = 'rgba(255, 228, 184, 0.24)';
    ctx.fillRect(px + 4.5, py + 7, TILE_SIZE - 9, 2);
    ctx.fillStyle = 'rgba(60, 32, 14, 0.35)';
    ctx.fillRect(px + 4.5, py + 15.5, TILE_SIZE - 9, 1);
    ctx.fillRect(px + 4.5, py + 24, TILE_SIZE - 9, 1);

    // Cut slate slab resting on left-center of workbench
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 7.5, py + 12.5, 16, 14.5);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(px + 6.8, py + 10.8, 16, 13.8, 1.8);
    ctx.fill();
    ctx.stroke();
    // Beveled slate cut ridge & masonry score lines
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 8, py + 11.8, 13.6, 2.2);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(px + 9.5, py + 17.8);
    ctx.lineTo(px + 20.5, py + 17.8);
    ctx.moveTo(px + 14.8, py + 14.5);
    ctx.lineTo(px + 14.8, py + 23);
    ctx.stroke();

    // Right-side iron chisel & mallet rack
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 25.5, py + 9.5, 8.2, 16.5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 26.2, py + 10.5, 6.8, 1.8);
    for (let c = 0; c < 3; c++) {
      const chX = px + 26.8 + c * 2.2;
      // Timber chisel handle
      ctx.fillStyle = '#92400e';
      ctx.fillRect(chX, py + 12.6, 1.5, 5.2);
      // Forged iron chisel blade
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(chX + 0.1, py + 17.8, 1.3, 6.4);
    }

    // Scattered stone chips around the slate slab & front bench apron
    const chipCoords: ReadonlyArray<readonly [number, number, number, string]> = [
      [px + 8.5, py + 27.6, 2.2, '#94a3b8'],
      [px + 13.5, py + 28.8, 1.8, '#cbd5e1'],
      [px + 19.2, py + 27.2, 2.1, '#78716c'],
      [px + 23.4, py + 28.5, 1.6, '#94a3b8'],
    ];
    const chipCount = lowPerf ? 2 : chipCoords.length;
    for (let i = 0; i < chipCount; i++) {
      const [sx, sy, sz, col] = chipCoords[i];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sz * 0.6);
      ctx.lineTo(sx + sz, sy);
      ctx.lineTo(sx + sz * 0.2, sy + sz * 0.75);
      ctx.lineTo(sx - sz * 0.8, sy + sz * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'machining_table') {
    // Steel-blue industrial assembly bench with articulated lathe arm, vice clamp & green power LED
    drawBuildingShadow(ctx, px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);

    // Steel-blue industrial chassis
    ctx.fillStyle = '#1e3a5f';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 3.8);
    ctx.fill();
    ctx.stroke();

    // Brushed gunmetal steel workdeck with industrial blue trim
    ctx.fillStyle = '#2c5282';
    ctx.fillRect(px + 4.5, py + 6.5, TILE_SIZE - 9, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 4.5, py + 10.5, TILE_SIZE - 9, TILE_SIZE - 17);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(px + 4.5, py + 10.5, TILE_SIZE - 9, 1.8);

    // Left-side heavy vice clamp with twin steel jaws & brass crank
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.fillRect(px + 6.5, py + 17.5, 8.5, 8.2);
    ctx.strokeRect(px + 6.5, py + 17.5, 8.5, 8.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 7.2, py + 18.2, 2.8, 6.8);
    ctx.fillRect(px + 11.4, py + 18.2, 2.8, 6.8);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px + 4.8, py + 20.6, 2.2, 2.2);

    // Articulated industrial lathe / machining arm
    const armShift =
      operational && !lowPerf && !reducedMotion
        ? Math.sin(safeTime * 4.6 + seed * 6.28) * 1.6
        : 0;
    // Shoulder mount on top-right
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(px + 27.5, py + 11.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // Upper & forearm linkage
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 27.5, py + 11.5);
    ctx.lineTo(px + 22.5 + armShift * 0.5, py + 16.5);
    ctx.lineTo(px + 18.5 + armShift, py + 21.5);
    ctx.stroke();
    // Elbow pivot rivet
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(px + 22.5 + armShift * 0.5, py + 16.5, 2.1, 0, Math.PI * 2);
    ctx.fill();
    // Lathe spindle head & chuck
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(px + 18.5 + armShift, py + 21.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Right console strip & green power LED when powered & operational
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px + 26.5, py + 20.5, 7.5, 8.5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 27.8, py + 25.2, 4.8, 2.4);

    if (operational) {
      if (!lowPerf) {
        const ledPulse = reducedMotion ? 0.35 : 0.25 + Math.sin(safeTime * 5.2 + seed * 6) * 0.14;
        ctx.fillStyle = `rgba(34, 197, 94, ${ledPulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px + 30.2, py + 22.8, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(px + 30.2, py + 22.8, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bbf7d0';
      ctx.beginPath();
      ctx.arc(px + 29.7, py + 22.3, 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = broken ? '#ef4444' : '#64748b';
      ctx.beginPath();
      ctx.arc(px + 30.2, py + 22.8, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'tool_cabinet') {
    // Crimson-and-steel frontier mechanics chest with brass drawer pulls
    drawBuildingShadow(ctx, px + 5, py + 5.5, TILE_SIZE - 10, TILE_SIZE - 7.5, 3.5);

    // Steel corner frame & crimson enameled chest body
    ctx.fillStyle = '#991b1b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 5.5, py + 5, TILE_SIZE - 11, TILE_SIZE - 8.5, 3.5);
    ctx.fill();
    ctx.stroke();

    // Brushed dark-steel top tray lid
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 6.8, py + 6.2, TILE_SIZE - 13.6, 7.2);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 7.5, py + 6.8, TILE_SIZE - 15, 1.8);
    // Steel wrench resting on top tray
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 12, py + 10.5);
    ctx.lineTo(px + 26, py + 10.5);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(px + 11.5, py + 10.5, 1.9, 0, Math.PI * 2);
    ctx.arc(px + 26.5, py + 10.5, 1.7, 0, Math.PI * 2);
    ctx.fill();

    // Three stacked crimson mechanic drawers with gleaming brass pulls
    for (let d = 0; d < 3; d++) {
      const dy = py + 15 + d * 6.4;
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(px + 7.5, dy, TILE_SIZE - 15, 5.2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(px + 8.2, dy + 0.6, TILE_SIZE - 16.4, 3.8);
      // Brass drawer pull bar
      ctx.fillStyle = '#eab308';
      ctx.fillRect(cx - 5.2, dy + 1.8, 10.4, 1.8);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(cx - 4.4, dy + 1.8, 8.8, 0.7);
    }

    // Reinforced steel corner guards
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 5.5, py + 5, 3, 3);
    ctx.fillRect(px + TILE_SIZE - 8.5, py + 5, 3, 3);
    ctx.fillRect(px + 5.5, py + TILE_SIZE - 6.5, 3, 3);
    ctx.fillRect(px + TILE_SIZE - 8.5, py + TILE_SIZE - 6.5, 3, 3);
  } else {
    // `multi_analyzer`: hi-tech steel pedestal with floating cyan-gold holographic data rings
    // & pulsing optic lens when powered (rings culled cleanly in `lowPerf`)
    drawBuildingShadow(ctx, px + 5.5, py + 6.5, TILE_SIZE - 11, TILE_SIZE - 9, 5);

    // Octagonal brushed steel pedestal base
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    traceRegularPolygon(ctx, cx, cy + 2, 14, 8, Math.PI / 8);
    ctx.fill();
    ctx.stroke();

    // Elevated brushed-steel collar plate
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.1;
    traceRegularPolygon(ctx, cx, cy + 1, 10.6, 8, Math.PI / 8);
    ctx.fill();
    ctx.stroke();

    // Four golden perimeter sensor pins
    ctx.fillStyle = '#eab308';
    const pinOffsets: ReadonlyArray<readonly [number, number]> = [
      [-8.2, -5.5],
      [8.2, -5.5],
      [-8.2, 7.5],
      [8.2, 7.5],
    ];
    for (let i = 0; i < pinOffsets.length; i++) {
      ctx.beginPath();
      ctx.arc(cx + pinOffsets[i][0], cy + pinOffsets[i][1], 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Central recessed optic lens housing
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy + 0.5, 6.2, 0, Math.PI * 2);
    ctx.fill();

    const opticPulse = operational
      ? reducedMotion
        ? 0.85
        : 0.68 + Math.sin(safeTime * 4.4 + seed * 6.28) * 0.28
      : 0.25;

    if (operational) {
      // Pulsing cyan optic lens
      ctx.fillStyle = `rgba(6, 182, 212, ${(0.45 + opticPulse * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, cy + 0.5, 4.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(cx, cy + 0.5, 3.2 + opticPulse * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cffafe';
      ctx.beginPath();
      ctx.arc(cx - 1.1, cy - 0.8, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Floating cyan-gold holographic data rings (culled cleanly in lowPerf)
      if (!lowPerf) {
        const hoverY = reducedMotion ? -5.5 : -5.5 + Math.sin(safeTime * 3.1 + seed * 5.1) * 1.4;
        const rotA = reducedMotion ? 0.35 : safeTime * 1.45 + seed * 6.28;
        const rotB = reducedMotion ? -0.55 : -safeTime * 1.9 + seed * 4.2;

        // Outer cyan holographic data ring
        ctx.strokeStyle = `rgba(34, 211, 238, ${(0.58 + opticPulse * 0.28).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(cx, cy + hoverY, 12.2, 4.8, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Inner golden holographic data ring
        ctx.strokeStyle = `rgba(251, 191, 36, ${(0.55 + opticPulse * 0.3).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + hoverY - 1.5, 8.2, 3.2, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Twin orbiting data motes on the holographic rings
        const node1X = cx + Math.cos(rotA) * 12.2;
        const node1Y = cy + hoverY + Math.sin(rotA) * 4.8;
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(node1X, node1Y, 1.7, 0, Math.PI * 2);
        ctx.fill();

        const node2X = cx + Math.cos(rotB) * 8.2;
        const node2Y = cy + hoverY - 1.5 + Math.sin(rotB) * 3.2;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(node2X, node2Y, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Unpowered / broken optic lens (dark glass)
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy + 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(cx - 1.2, cy - 0.8, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws a deterministic electric breakdown overlay when any structure has `brokenDown === true`:
 * - Amber-blue electric fizzle spark arcs & glowing motes (simplified in `lowPerf`).
 * - Crisp red-amber wrench/bolt alert badge so players immediately spot machines needing 1 Component.
 */
export function drawBrokenDownMachineIndicator(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const seed = tileHash(tile.x + 37, tile.y + 71);
  const pulse = reducedMotion ? 0.9 : 0.72 + Math.sin(safeTime * 8.5 + seed * 6.28) * 0.28;

  ctx.save();

  // Subtle dashed amber-red fault outline around the tile
  ctx.strokeStyle = `rgba(245, 158, 11, ${(0.52 * pulse).toFixed(2)})`;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5);
  ctx.setLineDash([]);

  // Deterministic amber-blue electric fizzle spark arcs
  const arcCount = lowPerf ? 1 : 3;
  for (let i = 0; i < arcCount; i++) {
    const phase = reducedMotion
      ? (seed + i * 0.37) % 1
      : (safeTime * (1.8 + i * 0.45) + seed * 3.7 + i * 0.33) % 1;
    const angle = seed * Math.PI * 2 + i * 2.15 + Math.floor(phase * 4) * 0.55;
    const r0 = 3.5 + phase * 4.5;
    const r1 = r0 + 5.5;
    const x0 = cx - 4 + Math.cos(angle) * r0;
    const y0 = cy + 2 + Math.sin(angle) * r0;
    const xm = cx - 4 + Math.cos(angle + 0.38) * ((r0 + r1) * 0.52);
    const ym = cy + 2 + Math.sin(angle + 0.38) * ((r0 + r1) * 0.52);
    const x1 = cx - 4 + Math.cos(angle - 0.12) * r1;
    const y1 = cy + 2 + Math.sin(angle - 0.12) * r1;

    ctx.strokeStyle = i % 2 === 0 ? '#38bdf8' : '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(xm, ym);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Bright fizzle tip dot
    ctx.fillStyle = i % 2 === 0 ? '#bae6fd' : '#fde047';
    ctx.beginPath();
    ctx.arc(x1, y1, 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp red-amber wrench/bolt alert badge in upper-right corner of tile
  const bx = px + TILE_SIZE - 9.5;
  const by = py + 9.5;
  ctx.fillStyle = '#dc2626';
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(bx, by, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner dark crimson ring for contrast
  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Crisp geometric golden lightning bolt + wrench jaw icon
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(bx + 0.6, by - 4.1);
  ctx.lineTo(bx - 2.6, by + 0.3);
  ctx.lineTo(bx - 0.1, by + 0.3);
  ctx.lineTo(bx - 1.1, by + 4.1);
  ctx.lineTo(bx + 2.7, by - 0.6);
  ctx.lineTo(bx + 0.2, by - 0.6);
  ctx.closePath();
  ctx.fill();

  // Miniature steel wrench jaw accent at bottom-left of badge
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(bx - 3.6, by + 3.2);
  ctx.lineTo(bx - 1.6, by + 1.2);
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// Wave 26: 2.5D Living Livestock Herd Rendering (Read-Only, Cap <= 14)
// ============================================================================

export type VisibleLivestockSpecies = 'chicken' | 'goat' | 'sheep' | 'muffalo';

const VISIBLE_LIVESTOCK_SPECIES_SET = new Set<string>([
  'chicken',
  'goat',
  'sheep',
  'muffalo',
]);

export function isVisibleLivestockSpecies(
  species: string | undefined | null
): species is VisibleLivestockSpecies {
  return typeof species === 'string' && VISIBLE_LIVESTOCK_SPECIES_SET.has(species);
}

function hashLivestockId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface LivestockVisualPlacement {
  id: string;
  species: VisibleLivestockSpecies;
  name: string;
  tileX: number;
  tileY: number;
  wx: number;
  wy: number;
  facing: 1 | -1;
  bob: number;
  grazeDip: number;
  sheltered: boolean;
}

/**
 * Pure read-only planner computing deterministic 2.5D world positions & grazing motion
 * for up to 14 living non-pet livestock animals (`chicken`, `goat`, `sheep`, `muffalo`)
 * from `state.animalHusbandry?.animals`. Strictly zero RNG calls, 0 `NaN`, zero mutation.
 */
export function computeLivestockVisualPlacements(
  state: GameState,
  simTime: number,
  opts?: {
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
    lowPerf?: boolean;
    reducedMotion?: boolean;
  }
): LivestockVisualPlacement[] {
  const husbandry = state.animalHusbandry;
  const rawAnimals = husbandry?.animals;
  if (!Array.isArray(rawAnimals) || rawAnimals.length === 0) return [];

  const safeTime = Number.isFinite(simTime) ? simTime : 0;
  const lowPerf = Boolean(opts?.lowPerf ?? state.hudPrefs?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion ?? state.hudPrefs?.reducedMotion);
  const minX = opts?.minX !== undefined && Number.isFinite(opts.minX) ? opts.minX : -2;
  const maxX = opts?.maxX !== undefined && Number.isFinite(opts.maxX) ? opts.maxX : state.width + 2;
  const minY = opts?.minY !== undefined && Number.isFinite(opts.minY) ? opts.minY : -2;
  const maxY = opts?.maxY !== undefined && Number.isFinite(opts.maxY) ? opts.maxY : state.height + 2;

  const pens: readonly AnimalPen[] = Array.isArray(husbandry?.pens) ? husbandry.pens : [];
  const penById = new Map<string, AnimalPen>();
  for (let i = 0; i < pens.length; i++) {
    const p = pens[i];
    if (p && typeof p.id === 'string') penById.set(p.id, p);
  }

  const fallbackX =
    state.landing && Number.isFinite(state.landing.x)
      ? state.landing.x
      : Math.floor(Math.max(1, state.width) / 2);
  const fallbackY =
    state.landing && Number.isFinite(state.landing.y)
      ? state.landing.y
      : Math.floor(Math.max(1, state.height) / 2);

  const placements: LivestockVisualPlacement[] = [];
  let livingCount = 0;

  for (let i = 0; i < rawAnimals.length && livingCount < MAX_VISIBLE_LIVESTOCK; i++) {
    const a: AnimalRecord | undefined = rawAnimals[i];
    if (!a || a.dead || a.kind === 'pet') continue;
    if (typeof a.health === 'number' && a.health <= 0) continue;
    const sp: AnimalSpecies | string = a.species;
    if (!isVisibleLivestockSpecies(sp)) continue;

    const id = typeof a.id === 'string' && a.id.length > 0 ? a.id : `herd_${i}`;
    const h = hashLivestockId(id);
    const u1 = ((h & 0xffff) / 0xffff);
    const u2 = (((h >>> 16) & 0xffff) / 0xffff);
    const phaseA = u1 * Math.PI * 2;
    const phaseB = u2 * Math.PI * 2;
    const wanderSpeed = sp === 'chicken' ? 0.72 : sp === 'muffalo' ? 0.28 : 0.44;

    const pen = a.penId ? penById.get(a.penId) : undefined;
    let tileX: number;
    let tileY: number;

    if (
      pen &&
      Number.isFinite(pen.x) &&
      Number.isFinite(pen.y) &&
      Number.isFinite(pen.width) &&
      Number.isFinite(pen.height)
    ) {
      const pw = Math.max(1, pen.width);
      const ph = Math.max(1, pen.height);
      const innerSpanX = Math.max(0.4, pw - 0.8);
      const innerSpanY = Math.max(0.4, ph - 0.8);
      const baseOffX = (u1 - 0.5) * innerSpanX * 0.78;
      const baseOffY = (u2 - 0.5) * innerSpanY * 0.78;
      const driftX =
        reducedMotion || lowPerf
          ? 0
          : Math.sin(safeTime * wanderSpeed + phaseA) * Math.min(0.65, innerSpanX * 0.22);
      const driftY =
        reducedMotion || lowPerf
          ? 0
          : Math.cos(safeTime * wanderSpeed * 0.77 + phaseB) * Math.min(0.55, innerSpanY * 0.22);
      tileX = pen.x + pw * 0.5 + baseOffX + driftX;
      tileY = pen.y + ph * 0.5 + baseOffY + driftY;
    } else if (
      Number.isFinite(a.x) &&
      Number.isFinite(a.y) &&
      a.x >= 0 &&
      a.x < state.width &&
      a.y >= 0 &&
      a.y < state.height
    ) {
      const ringAngle = phaseA + livingCount * 1.15;
      const ringDist = 0.22 + (u2 * 0.45);
      const driftX =
        reducedMotion || lowPerf ? 0 : Math.sin(safeTime * wanderSpeed + phaseA) * 0.28;
      const driftY =
        reducedMotion || lowPerf ? 0 : Math.cos(safeTime * wanderSpeed * 0.81 + phaseB) * 0.22;
      tileX = a.x + 0.5 + Math.cos(ringAngle) * ringDist + driftX;
      tileY = a.y + 0.5 + Math.sin(ringAngle) * ringDist + driftY;
    } else {
      // Camp courtyard deterministic pasture fallback
      const angle = phaseA + livingCount * 0.88;
      const radius = 1.4 + (livingCount % 4) * 0.65 + u2 * 0.5;
      const driftX =
        reducedMotion || lowPerf ? 0 : Math.sin(safeTime * wanderSpeed + phaseA) * 0.34;
      const driftY =
        reducedMotion || lowPerf ? 0 : Math.cos(safeTime * wanderSpeed * 0.79 + phaseB) * 0.26;
      tileX = fallbackX + 0.5 + Math.cos(angle) * radius + driftX;
      tileY = fallbackY + 0.5 + Math.sin(angle) * radius + driftY;
    }

    tileX = Math.max(0.5, Math.min(Math.max(0.5, state.width - 0.5), tileX));
    tileY = Math.max(0.5, Math.min(Math.max(0.5, state.height - 0.5), tileY));
    livingCount++;

    if (tileX < minX - 1 || tileX > maxX + 1 || tileY < minY - 1 || tileY > maxY + 1) {
      continue;
    }

    const facingSignal =
      reducedMotion || lowPerf
        ? (h & 1) === 0
          ? 1
          : -1
        : Math.cos(safeTime * wanderSpeed + phaseA) >= 0
          ? 1
          : -1;
    const facing: 1 | -1 = facingSignal >= 0 ? 1 : -1;
    const bob =
      lowPerf || reducedMotion
        ? 0
        : Math.sin(safeTime * (sp === 'chicken' ? 5.8 : 3.2) + phaseB) *
          (sp === 'chicken' ? 1.15 : 0.85);
    const grazeWave =
      lowPerf || reducedMotion
        ? 0
        : Math.max(0, Math.sin(safeTime * (sp === 'chicken' ? 2.4 : 1.1) + phaseA) - 0.35) / 0.65;

    placements.push({
      id,
      species: sp,
      name: typeof a.name === 'string' && a.name.length > 0 ? a.name : sp,
      tileX,
      tileY,
      wx: tileX * TILE_SIZE,
      wy: tileY * TILE_SIZE,
      facing,
      bob,
      grazeDip: grazeWave,
      sheltered: Boolean(a.sheltered),
    });
  }

  placements.sort((a, b) => a.wy - b.wy || a.wx - b.wx || a.id.localeCompare(b.id));
  return placements;
}

/**
 * Renders a charming stylized 2.5D livestock sprite (`chicken`, `goat`, `sheep`, `muffalo`)
 * with deterministic grazing bobbing and clean `lowPerf` culling of secondary flourishes.
 */
export function drawLivestockSprite(
  ctx: CanvasRenderingContext2D,
  species: VisibleLivestockSpecies,
  wx: number,
  wy: number,
  facing: 1 | -1,
  bob: number,
  grazeDip: number,
  lowPerf: boolean
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  const safeBob = lowPerf || !Number.isFinite(bob) ? 0 : bob;
  const safeDip = lowPerf || !Number.isFinite(grazeDip) ? 0 : Math.max(0, Math.min(1, grazeDip));
  const dir = facing < 0 ? -1 : 1;

  ctx.save();
  ctx.translate(wx, wy);

  // Ground contact shadow (secondary grazing shadow flourish culled in lowPerf)
  if (!lowPerf) {
    const shRx =
      species === 'muffalo' ? 13.5 : species === 'chicken' ? 5.8 : species === 'sheep' ? 9.8 : 9.2;
    const shRy = species === 'muffalo' ? 5.4 : species === 'chicken' ? 2.5 : 4.0;
    ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 6.2, shRx, shRy, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(dir, 1);

  if (species === 'chicken') {
    // Tiny cream-russet hen with red comb & bobbing beak
    const headDrop = safeDip * 2.4;

    // Slender orange legs
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-1.8, 2.2);
    ctx.lineTo(-2.1, 6.2);
    ctx.moveTo(1.6, 2.2);
    ctx.lineTo(1.9, 6.2);
    ctx.stroke();

    // Perked russet tail feathers
    ctx.fillStyle = '#9a3412';
    ctx.beginPath();
    ctx.moveTo(-4.8, -0.8 + safeBob);
    ctx.lineTo(-8.2, -4.2 + safeBob);
    ctx.lineTo(-6.2, 1.4 + safeBob);
    ctx.closePath();
    ctx.fill();

    // Plump cream-russet hen body
    ctx.fillStyle = '#f5e6c8';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.ellipse(-0.4, 0.4 + safeBob, 5.6, 4.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Russet wing saddle
    ctx.fillStyle = '#c26b2a';
    ctx.beginPath();
    ctx.ellipse(-1.2, -0.2 + safeBob, 3.7, 2.4, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Head with bobbing grazing motion
    const hx = 4.6;
    const hy = -2.8 + safeBob + headDrop;
    ctx.fillStyle = '#f5e6c8';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(hx, hy, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bright crimson-red comb atop crown
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(hx - 0.9, hy - 2.6, 1.35, 0, Math.PI * 2);
    ctx.arc(hx + 0.5, hy - 2.9, 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Golden bobbing beak
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(hx + 2.2, hy - 0.6);
    ctx.lineTo(hx + 4.9, hy + 0.5 + headDrop * 0.25);
    ctx.lineTo(hx + 2.1, hy + 1.1);
    ctx.closePath();
    ctx.fill();

    // Tiny bead eye
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(hx + 1.0, hy - 0.5, 0.65, 0, Math.PI * 2);
    ctx.fill();
  } else if (species === 'goat') {
    // Warm tan frontier goat with curved horns & stub tail
    const headDrop = safeDip * 3.2;

    // Four nimble tan legs with dark hooves
    const legXs = [-5.4, -2.2, 2.2, 5.0];
    for (let i = 0; i < legXs.length; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#b8864b' : '#d6a76c';
      ctx.fillRect(legXs[i] - 1.0, 1.8, 2.0, 5.6);
      ctx.fillStyle = '#292524';
      ctx.fillRect(legXs[i] - 1.1, 6.2, 2.2, 1.6);
    }

    // Perky uplifted stub tail
    ctx.fillStyle = '#e7c89b';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-7.2, -1.6 + safeBob);
    ctx.lineTo(-10.1, -4.4 + safeBob);
    ctx.lineTo(-8.0, 0.4 + safeBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm tan frontier torso
    ctx.fillStyle = '#d6a76c';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(-7.8, -4.4 + safeBob, 14.6, 7.8, 3.6);
    ctx.fill();
    ctx.stroke();

    // Soft warm-tan dorsal highlight
    if (!lowPerf) {
      ctx.fillStyle = '#ecc896';
      ctx.beginPath();
      ctx.ellipse(-0.5, -2.5 + safeBob, 5.4, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Neck & head
    const hx = 7.2;
    const hy = -4.2 + safeBob + headDrop;
    ctx.fillStyle = '#d6a76c';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 4.1, 3.0, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Little cream chin beard
    ctx.fillStyle = '#f3dfc1';
    ctx.beginPath();
    ctx.moveTo(hx + 1.5, hy + 2.2);
    ctx.lineTo(hx + 0.5, hy + 4.8);
    ctx.lineTo(hx + 3.0, hy + 2.6);
    ctx.closePath();
    ctx.fill();

    // Curved dark frontier horns
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.75;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - 1.1, hy - 2.3);
    ctx.quadraticCurveTo(hx - 3.6, hy - 6.8, hx - 6.2, hy - 5.4);
    ctx.moveTo(hx + 0.4, hy - 2.4);
    ctx.quadraticCurveTo(hx - 1.5, hy - 6.6, hx - 4.0, hy - 5.6);
    ctx.stroke();

    // Eye & dark muzzle tip
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(hx + 1.5, hy - 0.6, 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.arc(hx + 3.6, hy + 0.8, 0.9, 0, Math.PI * 2);
    ctx.fill();
  } else if (species === 'sheep') {
    // Fluffy cream wool coat with charcoal face & ears
    const headDrop = safeDip * 2.8;

    // Charcoal legs
    const legXs = [-5.0, -2.0, 2.0, 4.8];
    for (let i = 0; i < legXs.length; i++) {
      ctx.fillStyle = '#27272a';
      ctx.fillRect(legXs[i] - 1.1, 2.0, 2.2, 5.4);
    }

    // Fluffy multi-lobe cream wool fleece body
    ctx.fillStyle = '#f8f4e8';
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(-0.4, -0.6 + safeBob, 8.2, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Secondary fluffy wool cloud puffs (culled cleanly in lowPerf)
    if (!lowPerf) {
      const puffs: ReadonlyArray<readonly [number, number, number]> = [
        [-5.2, -2.6, 3.4],
        [-1.0, -3.6, 3.8],
        [3.4, -2.4, 3.2],
        [-5.8, 0.6, 2.9],
        [2.4, 1.4, 3.0],
      ];
      ctx.fillStyle = '#fffdf7';
      for (let i = 0; i < puffs.length; i++) {
        ctx.beginPath();
        ctx.arc(puffs[i][0], puffs[i][1] + safeBob, puffs[i][2], 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Charcoal sheep face & drooping ears
    const hx = 7.2;
    const hy = -1.6 + safeBob + headDrop;
    // Drooping charcoal ear behind/beside crown
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.ellipse(hx - 2.3, hy - 0.5, 2.4, 1.25, -0.55, 0, Math.PI * 2);
    ctx.fill();
    // Charcoal muzzle/head
    ctx.fillStyle = '#27272a';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 3.7, 3.1, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cream wool forelock tuft atop forehead
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(hx - 1.0, hy - 2.6, 2.0, 0, Math.PI * 2);
    ctx.fill();
    // Expressive bright eye glint
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(hx + 1.3, hy - 0.6, 0.85, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // `muffalo`: iconic blue-white woolly pack muffalo with dark horns!
    const headDrop = safeDip * 2.5;

    // Sturdy dark legs
    const legXs = [-7.8, -3.4, 2.8, 6.8];
    for (let i = 0; i < legXs.length; i++) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(legXs[i] - 1.5, 2.2, 3.0, 6.2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(legXs[i] - 1.6, 7.0, 3.2, 1.8);
    }

    // Broad blue-white woolly muffalo body
    ctx.fillStyle = '#60a5fa';
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.ellipse(-0.8, -1.6 + safeBob, 11.4, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Deep frontier steel-blue lower wool skirt
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.ellipse(-1.0, 1.4 + safeBob, 10.2, 3.6, 0, 0, Math.PI);
    ctx.fill();

    // Thick snowy-white shoulder hump & wool crest
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(1.6, -4.4 + safeBob, 7.4, 4.4, -0.1, 0, Math.PI * 2);
    ctx.fill();
    if (!lowPerf) {
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(-5.6, -3.8 + safeBob, 3.6, 0, Math.PI * 2);
      ctx.arc(5.4, -3.4 + safeBob, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Broad shaggy charcoal-slate head
    const hx = 9.8;
    const hy = -1.6 + safeBob + headDrop;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 4.8, 4.1, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Snowy frost-blue woolly brow crest
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(hx - 0.6, hy - 2.6, 3.4, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thick dark curved muffalo horns
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - 1.6, hy - 2.8);
    ctx.quadraticCurveTo(hx - 4.6, hy - 7.4, hx - 1.8, hy - 8.4);
    ctx.moveTo(hx + 1.2, hy - 2.8);
    ctx.quadraticCurveTo(hx + 4.4, hy - 7.0, hx + 2.0, hy - 8.2);
    ctx.stroke();

    // Calm bright eye glint
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(hx + 1.8, hy - 0.4, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders up to 14 living non-pet livestock animals from `state.animalHusbandry?.animals`
 * in Y-sorted 2.5D depth. Zero state mutation, zero RNG calls, 0 `NaN`.
 */
export function drawLivingLivestockHerd(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const placements = computeLivestockVisualPlacements(state, animTime, {
    minX,
    maxX,
    minY,
    maxY,
    lowPerf,
    reducedMotion,
  });
  if (placements.length === 0) return;

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    drawLivestockSprite(ctx, p.species, p.wx, p.wy, p.facing, p.bob, p.grazeDip, lowPerf);
  }
}

// ============================================================================
// Wave 27: 2.5D RimWorld Production Machines II Visuals
// (Butcher Table, Nutrient Paste Dispenser, Brewery, Hydroponics Basin,
//  Biofuel Refinery, Fabrication Bench — zero RNG calls, 0 NaN, lowPerf safe)
// ============================================================================

export type Wave27ProductionStructureKind =
  | 'butcher_table'
  | 'nutrient_paste'
  | 'brewery'
  | 'hydroponics_basin'
  | 'biofuel_refinery'
  | 'fabrication_bench';

export const WAVE27_PRODUCTION_STRUCTURE_KINDS: readonly Wave27ProductionStructureKind[] = [
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
] as const;

const WAVE27_PRODUCTION_STRUCTURE_SET = new Set<string>(WAVE27_PRODUCTION_STRUCTURE_KINDS);

export function isWave27ProductionStructure(
  st: string | undefined | null
): st is Wave27ProductionStructureKind {
  return typeof st === 'string' && WAVE27_PRODUCTION_STRUCTURE_SET.has(st);
}

/**
 * Renders the 6 Wave 27 RimWorld Production Machines II stylized 2.5D sprites:
 * - `butcher_table`: solid timber butcher block, steel cleaver resting on oak top,
 *   brass hook bar, and subtle wood grain.
 * - `nutrient_paste`: brushed-steel paste dispenser tower, emerald-green glass nutrient hopper,
 *   stainless tap spout, and green LED when powered & `!brokenDown`.
 * - `brewery`: hammered copper mash kettle + oak fermenting barrel with golden amber head
 *   & deterministic gentle steam motes (culled in `lowPerf`).
 * - `hydroponics_basin`: gleaming white-steel hydroponic trough with lush bright-green hydro shoots,
 *   shallow aqua water line, and soft cyan-white grow-light aura when powered & `!brokenDown`.
 * - `biofuel_refinery`: riveted dark-steel chem-vat with coiled brass condenser pipe,
 *   glowing amber fuel sight-glass, and pressure dial.
 * - `fabrication_bench`: spacer-grade white-and-slate CNC fabricator with articulated cyan-tipped
 *   laser gantry & subtle golden precision shimmer when powered & `!brokenDown` (shimmer culled in `lowPerf`).
 */
export function drawWave27ProductionStructure(
  ctx: CanvasRenderingContext2D,
  _state: GameState,
  tile: Tile,
  kind: Wave27ProductionStructureKind,
  px: number,
  py: number,
  animTime: number,
  powered: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const safeTx = Number.isFinite(tile?.x) ? tile.x : 0;
  const safeTy = Number.isFinite(tile?.y) ? tile.y : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const seed = tileHash(safeTx + 19, safeTy + 41);
  const broken = isStructureBrokenDown(tile.structure);
  const operational = powered && !broken;

  ctx.save();

  if (kind === 'butcher_table') {
    // Solid timber butcher block, steel cleaver resting on oak top, brass hook bar & subtle wood grain
    drawBuildingShadow(ctx, px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);

    // Heavy frontier timber base & legs
    ctx.fillStyle = '#4a2c17';
    ctx.strokeStyle = '#1e120a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 9.5, 3.8);
    ctx.fill();
    ctx.stroke();

    // Thick end-grain oak butcher block worktop + lower apron bevel
    ctx.fillStyle = '#9a5d28';
    ctx.fillRect(px + 4.5, py + 28.5, TILE_SIZE - 9, 4.2);
    ctx.fillStyle = '#b47439';
    ctx.fillRect(px + 4.5, py + 9.5, TILE_SIZE - 9, 19.5);
    ctx.fillStyle = '#d69b5c';
    ctx.fillRect(px + 4.5, py + 9.5, TILE_SIZE - 9, 2.2);

    // Subtle oak wood grain seams & highlights
    ctx.fillStyle = 'rgba(74, 44, 23, 0.34)';
    ctx.fillRect(px + 4.5, py + 15.8, TILE_SIZE - 9, 1);
    ctx.fillRect(px + 4.5, py + 22.4, TILE_SIZE - 9, 1);
    ctx.fillStyle = 'rgba(255, 234, 198, 0.24)';
    ctx.fillRect(px + 5.5, py + 13.0, TILE_SIZE - 13, 0.9);
    ctx.fillRect(px + 6.5, py + 25.2, TILE_SIZE - 15, 0.9);
    if (!lowPerf) {
      ctx.strokeStyle = 'rgba(74, 44, 23, 0.28)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + 8.5, py + 18.2);
      ctx.lineTo(px + 13.2, py + 21.0);
      ctx.moveTo(px + 11.4, py + 17.6);
      ctx.lineTo(px + 15.2, py + 20.1);
      ctx.stroke();
    }

    // Rear brass hook bar with end brackets & 3 hanging meat/tool hooks
    ctx.fillStyle = '#92400e';
    ctx.fillRect(px + 5.2, py + 6.4, 2.4, 3.4);
    ctx.fillRect(px + TILE_SIZE - 7.6, py + 6.4, 2.4, 3.4);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(px + 6.8, py + 7.2, TILE_SIZE - 13.6, 2.0);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(px + 7.2, py + 7.2, TILE_SIZE - 14.4, 0.75);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (let h = 0; h < 3; h++) {
      const hx = px + 11.5 + h * 8.5;
      ctx.beginPath();
      ctx.moveTo(hx, py + 9.1);
      ctx.lineTo(hx, py + 11.2);
      ctx.arc(hx + 1.1, py + 11.4, 1.1, Math.PI, 0, true);
      ctx.stroke();
    }

    // Steel cleaver resting on the oak butcher block
    ctx.save();
    ctx.translate(cx - 1.5, cy + 1.2);
    ctx.rotate(-0.34);
    // Broad rectangular forged steel blade
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(-8.5, -4.6, 11.2, 7.6, 1.1);
    ctx.fill();
    ctx.stroke();
    // Honed bright steel edge along bottom of cleaver
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-8.0, 1.3, 10.2, 1.3);
    // Blade hanging hole
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(-6.0, -2.5, 0.95, 0, Math.PI * 2);
    ctx.fill();
    // Riveted walnut handle
    ctx.fillStyle = '#5c3317';
    ctx.strokeStyle = '#1e120a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(2.7, -3.5, 6.8, 3.0, 1.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(4.8, -2.0, 0.65, 0, Math.PI * 2);
    ctx.arc(7.4, -2.0, 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Side sharpening whetstone block on right apron
    ctx.fillStyle = '#78716c';
    ctx.fillRect(px + 27.6, py + 23.2, 6.4, 3.8);
    if (!lowPerf) {
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(px + 28.1, py + 23.6, 5.4, 1.1);
    }
  } else if (kind === 'nutrient_paste') {
    // Brushed-steel paste dispenser tower, emerald-green glass nutrient hopper,
    // stainless tap spout & green LED when powered & !brokenDown
    drawBuildingShadow(ctx, px + 3.5, py + 4, TILE_SIZE - 7, TILE_SIZE - 6.5, 4);

    // Brushed-steel vertical dispenser tower chassis
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 4, py + 3.5, TILE_SIZE - 8, TILE_SIZE - 6.5, 4);
    ctx.fill();
    ctx.stroke();

    // Front brushed-steel panel & vertical metallic highlight
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 6, py + 5.5, TILE_SIZE - 12, TILE_SIZE - 10.5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 6, py + 5.5, 3.2, TILE_SIZE - 10.5);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.28)';
    ctx.fillRect(px + 6, py + 5.5, TILE_SIZE - 12, 1.8);

    // Emerald-green glass nutrient hopper
    ctx.fillStyle = '#064e3b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(px + 8.5, py + 7.2, TILE_SIZE - 17, 12.6, 3);
    ctx.fill();
    ctx.stroke();

    // Hopper emerald nutrient fill level
    ctx.fillStyle = operational ? '#10b981' : '#065f46';
    ctx.beginPath();
    ctx.roundRect(px + 9.7, py + 9.2, TILE_SIZE - 19.4, 9.4, 2);
    ctx.fill();
    if (operational) {
      ctx.fillStyle = '#34d399';
      ctx.fillRect(px + 10.4, py + 9.8, TILE_SIZE - 20.8, 2.2);
      if (!lowPerf) {
        const bubblePhase = reducedMotion ? 0.5 : (safeTime * 0.85 + seed * 3.1) % 1;
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.arc(px + 14.2, py + 17.2 - bubblePhase * 5.8, 1.15, 0, Math.PI * 2);
        ctx.arc(px + 22.8, py + 16.4 - ((bubblePhase + 0.45) % 1) * 5.2, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Hopper stainless collar cap & vertical glass glare
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(px + 10, py + 5.8, TILE_SIZE - 20, 2.1);
    ctx.fillStyle = 'rgba(236, 253, 245, 0.45)';
    ctx.fillRect(px + 10.6, py + 8.4, 2.1, 10.0);

    // Recessed dispensing bay & stainless tap spout
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 8.2, py + 21.8, 16.2, 11.0);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(px + 8.2, py + 21.8, 16.2, 11.0);

    // Stainless steel tap spout nozzle & drip tray grate
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(px + 14.3, py + 21.8, 3.8, 5.2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px + 13.5, py + 25.8, 5.4, 1.7);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 9.4, py + 30.2, 13.8, 2.0);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 11.0, py + 30.8, 3.0, 0.9);
    ctx.fillRect(px + 16.0, py + 30.8, 3.0, 0.9);

    // Right status bezel & green LED when powered & !brokenDown
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px + 26.2, py + 21.8, 6.8, 10.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 27.4, py + 28.0, 4.4, 2.6);

    if (operational) {
      if (!lowPerf) {
        const ledPulse = reducedMotion ? 0.34 : 0.24 + Math.sin(safeTime * 4.8 + seed * 6) * 0.14;
        ctx.fillStyle = `rgba(34, 197, 94, ${ledPulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px + 29.6, py + 24.8, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(px + 29.6, py + 24.8, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bbf7d0';
      ctx.beginPath();
      ctx.arc(px + 29.1, py + 24.3, 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = broken ? '#f97316' : '#64748b';
      ctx.beginPath();
      ctx.arc(px + 29.6, py + 24.8, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'brewery') {
    // Hammered copper mash kettle + oak fermenting barrel with golden amber head
    // & deterministic gentle steam motes (culled in lowPerf)
    drawBuildingShadow(ctx, px + 2.5, py + 5, TILE_SIZE - 5, TILE_SIZE - 8, 4);

    // Timber brewer's platform deck
    ctx.fillStyle = '#4a2c17';
    ctx.strokeStyle = '#1e120a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 9, 3.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7c4a21';
    ctx.fillRect(px + 4.5, py + 7.5, TILE_SIZE - 9, TILE_SIZE - 13);

    // Left: Hammered copper mash kettle
    const kx = px + 13.0;
    const ky = py + 20.5;
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(kx, ky + 1.2, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(kx, ky, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hammered copper sheen crescent
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(kx - 1.2, ky - 1.1, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(kx - 2.6, ky - 2.6, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // Simmering golden amber mash top
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(kx, ky - 0.6, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(kx - 1.3, ky - 1.8, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Arched copper transfer pipe linking kettle to oak barrel
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(kx + 4.8, ky - 5.2);
    ctx.quadraticCurveTo(cx + 1.5, py + 7.2, px + 26.8, py + 12.6);
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(kx + 4.8, ky - 5.6);
    ctx.quadraticCurveTo(cx + 1.5, py + 6.8, px + 26.6, py + 12.2);
    ctx.stroke();

    // Right: Oak fermenting barrel with twin iron hoops & golden amber head
    ctx.fillStyle = '#8b5a2b';
    ctx.strokeStyle = '#2d190b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(px + 22.0, py + 12.0, 12.6, 18.8, 4.5);
    ctx.fill();
    ctx.stroke();
    // Center sunlit oak stave + stave seams
    ctx.fillStyle = '#a16634';
    ctx.fillRect(px + 26.2, py + 13.0, 4.2, 16.8);
    ctx.fillStyle = '#4a2c17';
    ctx.fillRect(px + 25.5, py + 13.2, 0.9, 16.4);
    ctx.fillRect(px + 30.5, py + 13.2, 0.9, 16.4);
    // Twin forged-iron hoops
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 22.2, py + 16.2, 12.2, 2.2);
    ctx.fillRect(px + 22.2, py + 24.4, 12.2, 2.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 24.2, py + 16.6, 3.4, 0.8);
    ctx.fillRect(px + 24.2, py + 24.8, 3.4, 0.8);
    // Brass barrel spigot
    ctx.fillStyle = '#eab308';
    ctx.fillRect(px + 27.1, py + 27.6, 2.4, 3.2);

    // Golden amber ale head froth cresting the barrel rim
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(px + 28.3, py + 12.8, 5.2, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(px + 26.3, py + 12.1, 2.2, 0, Math.PI * 2);
    ctx.arc(px + 29.4, py + 11.8, 2.4, 0, Math.PI * 2);
    ctx.arc(px + 31.4, py + 12.7, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(px + 28.6, py + 11.3, 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Deterministic gentle rising steam motes above copper mash kettle (culled in lowPerf)
    if (!lowPerf && !broken) {
      for (let m = 0; m < 3; m++) {
        const phase = reducedMotion
          ? (0.22 + m * 0.28) % 1
          : (safeTime * 0.42 + seed * 4.3 + m * 0.33) % 1;
        const driftX = Math.sin(phase * Math.PI * 2 + seed * 6.28 + m * 1.9) * 2.4;
        const sx = kx - 1.5 + m * 1.6 + driftX;
        const sy = ky - 4.5 - phase * 12.5;
        const sr = 1.45 + phase * 1.65;
        const alpha = Math.max(0.08, (1 - phase) * 0.56);
        ctx.fillStyle = `rgba(254, 249, 195, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'hydroponics_basin') {
    // Gleaming white-steel hydroponic trough with lush bright-green hydro shoots,
    // shallow aqua water line & soft cyan-white grow-light aura when powered & !brokenDown
    drawBuildingShadow(ctx, px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);

    // Gleaming white-steel outer trough chassis
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 9.5, 4);
    ctx.fill();
    ctx.stroke();

    // Crisp gleaming white-steel upper rim bevel
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(px + 4.2, py + 6.6, TILE_SIZE - 8.4, 3.0);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 4.2, py + 32.0, TILE_SIZE - 8.4, 2.4);

    // Recessed hydroponic water trough & shallow aqua water line
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(px + 5.2, py + 10.0, TILE_SIZE - 10.4, 21.6);
    ctx.fillStyle = operational ? '#06b6d4' : '#0891b2';
    ctx.fillRect(px + 6.0, py + 11.2, TILE_SIZE - 12.0, 19.2);
    // Shallow aqua water line shimmer bands
    ctx.fillStyle = operational ? '#22d3ee' : '#0e7490';
    ctx.fillRect(px + 6.4, py + 12.2, TILE_SIZE - 12.8, 3.2);
    ctx.fillRect(px + 6.4, py + 23.0, TILE_SIZE - 12.8, 3.0);
    ctx.fillStyle = operational ? '#a5f3fc' : '#67e8f9';
    ctx.fillRect(px + 7.2, py + 12.8, TILE_SIZE - 14.4, 1.1);
    ctx.fillRect(px + 7.6, py + 23.8, TILE_SIZE - 15.2, 1.0);

    // Lush bright-green hydro shoots (2 neat rows × 3 pods)
    const leafSway =
      operational && !lowPerf && !reducedMotion
        ? Math.sin(safeTime * 2.4 + seed * 6.28) * 0.9
        : 0;
    const baseLeaf = operational ? '#16a34a' : '#166534';
    const midLeaf = operational ? '#22c55e' : '#15803d';
    const tipLeaf = operational ? '#4ade80' : '#22c55e';
    for (let row = 0; row < 2; row++) {
      const pyPod = py + 16.0 + row * 10.6;
      for (let col = 0; col < 3; col++) {
        const pxPod = px + 10.8 + col * 9.2;
        const sway = (col - 1) * 0.35 + leafSway;
        // Hydro pod cup
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(pxPod, pyPod + 1.2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        // Base & mid lush green leaf blades
        ctx.fillStyle = baseLeaf;
        ctx.beginPath();
        ctx.ellipse(pxPod - 2.0 + sway * 0.5, pyPod - 0.6, 2.6, 1.5, -0.45, 0, Math.PI * 2);
        ctx.ellipse(pxPod + 2.0 + sway * 0.5, pyPod - 0.6, 2.6, 1.5, 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = midLeaf;
        ctx.beginPath();
        ctx.arc(pxPod + sway * 0.6, pyPod - 1.9, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tipLeaf;
        ctx.beginPath();
        ctx.arc(pxPod + sway * 0.8, pyPod - 2.6, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center-top aluminum grow-light rail
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px + 4.8, py + 19.6, TILE_SIZE - 9.6, 2.4);
    ctx.fillStyle = operational ? '#cffafe' : '#64748b';
    ctx.fillRect(px + 6.4, py + 20.1, TILE_SIZE - 12.8, 1.4);

    // Soft cyan-white grow-light aura when powered & !brokenDown (culled in lowPerf)
    if (operational && !lowPerf) {
      const growPulse = reducedMotion ? 0.34 : 0.28 + Math.sin(safeTime * 3.2 + seed * 6.28) * 0.08;
      const auraGrad = ctx.createRadialGradient(cx, cy, 2.0, cx, cy, 18.5);
      auraGrad.addColorStop(0, `rgba(236, 254, 255, ${(growPulse * 1.2).toFixed(2)})`);
      auraGrad.addColorStop(0.55, `rgba(103, 232, 249, ${(growPulse * 0.68).toFixed(2)})`);
      auraGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 18.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(px + 8.0, py + 20.3, TILE_SIZE - 16.0, 0.9);
    }
  } else if (kind === 'biofuel_refinery') {
    // Riveted dark-steel chem-vat with coiled brass condenser pipe,
    // glowing amber fuel sight-glass & pressure dial
    drawBuildingShadow(ctx, px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 7.5, 4);

    // Industrial dark-slate plinth
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 7.5, 4);
    ctx.fill();
    ctx.stroke();

    // Left-center riveted dark-steel chem-vat cylinder
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(px + 5.2, py + 6.8, 17.8, 25.4, 5.5);
    ctx.fill();
    ctx.stroke();
    // Brushed vertical tank highlight & top dome bevel
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 7.2, py + 8.4, 3.6, 22.0);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 8.0, py + 7.6, 12.0, 1.8);

    // Steel tank rivets along upper & lower collars
    ctx.fillStyle = '#94a3b8';
    const rivetXs = lowPerf ? [px + 8.0, px + 20.0] : [px + 7.6, px + 11.8, px + 16.2, px + 20.4];
    for (let i = 0; i < rivetXs.length; i++) {
      ctx.beginPath();
      ctx.arc(rivetXs[i], py + 10.6, 0.9, 0, Math.PI * 2);
      ctx.arc(rivetXs[i], py + 29.4, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing amber fuel sight-glass recessed into chem-vat
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(px + 11.4, py + 12.2, 5.4, 15.2, 2.0);
    ctx.fill();
    ctx.fillStyle = operational ? '#f59e0b' : '#b45309';
    ctx.fillRect(px + 12.3, py + 14.0, 3.6, 12.4);
    if (operational) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 12.9, py + 14.6, 2.4, 11.2);
      if (!lowPerf) {
        const fuelPulse = reducedMotion ? 0.34 : 0.26 + Math.sin(safeTime * 4.4 + seed * 6) * 0.12;
        ctx.fillStyle = `rgba(251, 191, 36, ${fuelPulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px + 14.1, py + 19.8, 6.2, 0, Math.PI * 2);
        ctx.fill();
        const bPhase = reducedMotion ? 0.45 : (safeTime * 0.95 + seed * 5.2) % 1;
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(px + 14.1, py + 25.0 - bPhase * 9.5, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fillRect(px + 12.4, py + 13.0, 1.0, 13.2);

    // Right side: Coiled brass condenser pipe feeding collector drum
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 22.8, py + 15.6);
    ctx.quadraticCurveTo(px + 33.4, py + 16.0, px + 26.8, py + 19.4);
    ctx.quadraticCurveTo(px + 21.8, py + 21.6, px + 32.8, py + 23.0);
    ctx.quadraticCurveTo(px + 34.4, py + 25.0, px + 29.4, py + 26.8);
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(px + 22.8, py + 15.2);
    ctx.quadraticCurveTo(px + 33.0, py + 15.6, px + 26.6, py + 19.0);
    ctx.quadraticCurveTo(px + 22.0, py + 21.2, px + 32.4, py + 22.6);
    ctx.stroke();

    // Lower-right fuel collector canister
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(px + 25.4, py + 26.2, 8.6, 6.4, 2.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px + 26.4, py + 28.6, 6.6, 1.8);

    // Upper-right brass-bezel pressure dial gauge
    const dx = px + 30.2;
    const dy = py + 10.6;
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(dx, dy, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
    ctx.fill();
    // Pressure needle (active high-zone quiver when operational, zero-left when off)
    const needleAngle = operational
      ? -0.45 + (reducedMotion || lowPerf ? 0 : Math.sin(safeTime * 6.2 + seed * 6.28) * 0.22)
      : -2.45;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx + Math.cos(needleAngle) * 2.5, dy + Math.sin(needleAngle) * 2.5);
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(dx, dy, 0.9, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // `fabrication_bench`: spacer-grade white-and-slate CNC fabricator with articulated
    // cyan-tipped laser gantry & subtle golden precision shimmer when powered & !brokenDown
    // (shimmer cleanly culled in lowPerf)
    drawBuildingShadow(ctx, px + 2, py + 4.5, TILE_SIZE - 4, TILE_SIZE - 7.5, 4);

    // Dark-slate armored chassis base
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 8, 4);
    ctx.fill();
    ctx.stroke();

    // Spacer-grade white composite side cowlings & upper console fascia
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(px + 4.0, py + 6.0, TILE_SIZE - 8.0, 5.4);
    ctx.fillRect(px + 4.0, py + 11.4, 4.4, 19.6);
    ctx.fillRect(px + TILE_SIZE - 8.4, py + 11.4, 4.4, 19.6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(px + 4.0, py + 29.0, TILE_SIZE - 8.0, 3.4);

    // Recessed dark-slate CNC milling bed with precision grid ticks
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px + 9.2, py + 12.2, TILE_SIZE - 18.4, 16.0);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 10.4, py + 16.0, TILE_SIZE - 20.8, 0.9);
    ctx.fillRect(px + 10.4, py + 23.6, TILE_SIZE - 20.8, 0.9);
    ctx.fillRect(cx - 0.4, py + 13.0, 0.8, 14.4);

    // Miniature precision component workpiece clamped in center of CNC bed
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 4.4, cy - 0.8, 8.8, 5.4);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(cx - 2.2, cy + 0.4, 4.4, 3.0);

    // Articulated cyan-tipped laser gantry bridging across the milling bed
    const gantryShiftX =
      operational && !lowPerf && !reducedMotion
        ? Math.sin(safeTime * 2.8 + seed * 6.28) * 4.2
        : 0;
    const gantryShiftY =
      operational && !lowPerf && !reducedMotion
        ? Math.cos(safeTime * 2.1 + seed * 4.1) * 1.6
        : 0;
    const railY = py + 15.2 + gantryShiftY;
    const headX = cx + gantryShiftX;

    // Gantry side rail carriages + white-steel crossbeam
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 5.2, railY - 2.0, 3.6, 4.6);
    ctx.fillRect(px + TILE_SIZE - 8.8, railY - 2.0, 3.6, 4.6);
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.9;
    ctx.fillRect(px + 7.8, railY - 1.4, TILE_SIZE - 15.6, 3.2);
    ctx.strokeRect(px + 7.8, railY - 1.4, TILE_SIZE - 15.6, 3.2);

    // Articulated servo spindle carriage
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.roundRect(headX - 3.6, railY - 2.8, 7.2, 6.2, 1.4);
    ctx.fill();
    ctx.stroke();

    // Cyan status strip on upper fascia & gantry head
    ctx.fillStyle = operational ? '#38bdf8' : '#475569';
    ctx.fillRect(px + 7.5, py + 7.6, 8.5, 2.0);
    ctx.fillRect(headX - 2.2, railY - 1.5, 4.4, 1.5);

    // Cyan-tipped laser nozzle & active micro-beam
    const tipY = railY + 4.4;
    if (operational) {
      // Focused cyan laser beam down onto workpiece
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(headX, tipY);
      ctx.lineTo(headX, cy + 1.9);
      ctx.stroke();

      // Cyan laser emitter tip
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(headX, tipY, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cffafe';
      ctx.beginPath();
      ctx.arc(headX, tipY, 0.95, 0, Math.PI * 2);
      ctx.fill();

      // Subtle golden precision shimmer at focal contact point (culled in lowPerf)
      if (!lowPerf) {
        const shimPulse = reducedMotion
          ? 0.78
          : 0.56 + Math.sin(safeTime * 6.4 + seed * 6.28) * 0.34;
        const contactY = cy + 1.9;
        ctx.fillStyle = `rgba(251, 191, 36, ${(0.34 * shimPulse).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(headX, contactY, 4.6, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 4-point golden calibration shimmer glint
        const arm = 2.8 + shimPulse * 1.4;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(headX - arm, contactY);
        ctx.lineTo(headX + arm, contactY);
        ctx.moveTo(headX, contactY - arm);
        ctx.lineTo(headX, contactY + arm);
        ctx.stroke();

        // Twin orbiting golden micro precision motes
        const orbA = reducedMotion ? 0.6 : safeTime * 3.4 + seed * 6.28;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(headX + Math.cos(orbA) * 3.8, contactY + Math.sin(orbA) * 2.2, 1.0, 0, Math.PI * 2);
        ctx.arc(
          headX + Math.cos(orbA + Math.PI) * 3.8,
          contactY + Math.sin(orbA + Math.PI) * 2.2,
          0.9,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    } else {
      ctx.fillStyle = broken ? '#f97316' : '#475569';
      ctx.beginPath();
      ctx.arc(headX, tipY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// ============================================================================
// Wave 28: 2.5D RimWorld Production Machines III Visuals
// (Electric Smelter, Deep Drill, Drug Lab, Art Bench, Sun Lamp —
//  strict zero RNG calls, 0 NaN, read-only, lowPerf safe)
// ============================================================================

export type Wave28ProductionStructureKind =
  | 'electric_smelter'
  | 'deep_drill'
  | 'drug_lab'
  | 'art_bench'
  | 'sun_lamp';

export const WAVE28_PRODUCTION_STRUCTURE_KINDS: readonly Wave28ProductionStructureKind[] = [
  'electric_smelter',
  'deep_drill',
  'drug_lab',
  'art_bench',
  'sun_lamp',
] as const;

const WAVE28_PRODUCTION_STRUCTURE_SET = new Set<string>(WAVE28_PRODUCTION_STRUCTURE_KINDS);

export function isWave28ProductionStructure(
  st: string | undefined | null
): st is Wave28ProductionStructureKind {
  return typeof st === 'string' && WAVE28_PRODUCTION_STRUCTURE_SET.has(st);
}

/**
 * Renders the 5 Wave 28 RimWorld Production Machines III stylized 2.5D sprites:
 * - `electric_smelter`: heavy riveted cast-iron smelter housing, recessed molten orange-amber
 *   crucible glow (`#f59e0b`/`#ea580c`) with deterministic gentle heat shimmer/ember motes
 *   when powered & `!brokenDown`, stacked steel ingots on side shelf (`lowPerf` culls shimmer/embers).
 * - `deep_drill`: rugged industrial steel tripod gantry with yellow-amber hazard chevrons,
 *   vertical helical drill auger shaft with deterministic rotation lines & subtle rock-dust puffs
 *   when powered & `!brokenDown`, bore collar on ground (`lowPerf` culls dust/spin highlights).
 * - `drug_lab`: timber-and-steel apothecary bench with emerald (`#10b981`) & amber glass vials,
 *   copper alembic condenser coil, ceramic mortar & pestle, warm tabletop oil lamp.
 * - `art_bench`: oak sculptor's workbench with pale marble/alabaster bust on carved plinth,
 *   brass chisel & wooden mallet, subtle stone dust curls (`lowPerf` culls dust curls).
 * - `sun_lamp`: brushed-steel tripod dome reflector with glowing warm-white/golden photosynthetic
 *   light cone & gentle radial grow-aura during daytime (`isSunLampActiveHour(state)`) when powered
 *   & `!brokenDown`; visibly dimmed/standby at night (`20:00–06:00`); radial aura culled in `lowPerf`.
 */
export function drawWave28ProductionStructure(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  kind: Wave28ProductionStructureKind,
  px: number,
  py: number,
  animTime: number,
  powered: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const safeTx = Number.isFinite(tile?.x) ? tile.x : 0;
  const safeTy = Number.isFinite(tile?.y) ? tile.y : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const seed = tileHash(safeTx + 29, safeTy + 53);
  const broken = isStructureBrokenDown(tile.structure);
  const operational = powered && !broken;

  ctx.save();

  if (kind === 'electric_smelter') {
    // Heavy riveted cast-iron smelter housing, recessed molten orange-amber crucible glow,
    // deterministic heat shimmer/ember motes (culled in lowPerf), and stacked steel ingots on side shelf
    drawBuildingShadow(ctx, px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 7.5, 4);

    // Outer heavy cast-iron furnace base
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 4.5, TILE_SIZE - 5, TILE_SIZE - 8, 4);
    ctx.fill();
    ctx.stroke();

    // Main riveted cast-iron furnace body & beveled top hood
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 4.2, py + 6.4, 20.6, TILE_SIZE - 11.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 4.2, py + 6.4, 20.6, 4.4);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 4.6, py + 6.4, 19.8, 1.5);

    // Rear flue chimney stack
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 6.8, py + 4.8, 8.2, 3.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 6.2, py + 4.4, 9.4, 1.4);

    // Cast-iron perimeter rivets along upper hood and lower apron
    ctx.fillStyle = '#94a3b8';
    const rivetXs = lowPerf ? [px + 6.4, px + 22.6] : [px + 6.4, px + 11.8, px + 17.2, px + 22.6];
    for (let i = 0; i < rivetXs.length; i++) {
      ctx.beginPath();
      ctx.arc(rivetXs[i], py + 9.4, 0.85, 0, Math.PI * 2);
      ctx.arc(rivetXs[i], py + 31.2, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Recessed molten crucible chamber
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(px + 5.8, py + 11.8, 17.4, 17.6, 3.0);
    ctx.fill();
    ctx.fillStyle = '#431407';
    ctx.beginPath();
    ctx.roundRect(px + 6.8, py + 12.8, 15.4, 15.6, 2.4);
    ctx.fill();

    if (operational) {
      // Molten orange-amber crucible bath (#ea580c -> #f59e0b -> #fbbf24)
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(px + 7.4, py + 14.0, 14.2, 13.6, 2.2);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(px + 8.6, py + 15.6, 11.8, 10.6, 2.0);
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 9.6, py + 17.4, 9.8, 6.2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + 10.8, py + 18.8, 7.4, 2.8);

      // Heavy cast-iron furnace grate bars across crucible opening
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 11.2, py + 12.6, 1.5, 16.0);
      ctx.fillRect(px + 16.4, py + 12.6, 1.5, 16.0);

      // Deterministic radial heat bloom, heat shimmer curves & rising ember motes (culled in lowPerf)
      if (!lowPerf) {
        const glowPulse = reducedMotion ? 0.36 : 0.28 + Math.sin(safeTime * 4.6 + seed * 6.28) * 0.1;
        const crucibleX = px + 14.5;
        const crucibleY = py + 20.6;
        const heatGrad = ctx.createRadialGradient(crucibleX, crucibleY, 1.8, crucibleX, crucibleY, 13.5);
        heatGrad.addColorStop(0, `rgba(254, 240, 138, ${(glowPulse * 1.15).toFixed(2)})`);
        heatGrad.addColorStop(0.5, `rgba(245, 158, 11, ${(glowPulse * 0.72).toFixed(2)})`);
        heatGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
        ctx.fillStyle = heatGrad;
        ctx.beginPath();
        ctx.arc(crucibleX, crucibleY, 13.5, 0, Math.PI * 2);
        ctx.fill();

        // Gentle wavy heat-shimmer curves rising above crucible mouth
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.52)';
        ctx.lineWidth = 1.05;
        ctx.lineCap = 'round';
        for (let sIdx = 0; sIdx < 2; sIdx++) {
          const sway = reducedMotion
            ? (sIdx === 0 ? -1.4 : 1.4)
            : Math.sin(safeTime * 3.8 + seed * 5.2 + sIdx * 2.4) * 1.8;
          const baseX = px + 11.5 + sIdx * 6.0;
          ctx.beginPath();
          ctx.moveTo(baseX, py + 14.8);
          ctx.quadraticCurveTo(baseX + sway, py + 11.2, baseX - sway * 0.6, py + 7.6);
          ctx.stroke();
        }

        // 3 deterministic rising molten ember motes
        for (let e = 0; e < 3; e++) {
          const phase = reducedMotion
            ? (0.2 + e * 0.31) % 1
            : (safeTime * 0.68 + seed * 4.7 + e * 0.33) % 1;
          const drift = Math.sin(phase * Math.PI * 2 + seed * 6.28 + e * 2.1) * 2.2;
          const ex = px + 10.6 + e * 3.8 + drift;
          const ey = py + 18.6 - phase * 12.2;
          const er = Math.max(0.7, 1.35 - phase * 0.55);
          ctx.fillStyle = e % 2 === 0 ? '#fde047' : '#fb923c';
          ctx.beginPath();
          ctx.arc(ex, ey, er, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Cooled dark slag bed when unpowered or brokenDown
      ctx.fillStyle = '#3f3f46';
      ctx.beginPath();
      ctx.roundRect(px + 7.6, py + 14.2, 13.8, 13.2, 2.0);
      ctx.fill();
      ctx.fillStyle = '#52525b';
      ctx.fillRect(px + 9.2, py + 16.4, 10.4, 7.6);
      if (!broken) {
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(px + 10.6, py + 19.2, 7.6, 2.4);
      }
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 11.2, py + 12.6, 1.5, 16.0);
      ctx.fillRect(px + 16.4, py + 12.6, 1.5, 16.0);
    }

    // Right side steel ingot shelf & stacked beveled steel ingots
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 25.4, py + 11.4, 10.2, 20.6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 26.2, py + 12.2, 8.6, 19.0);
    // Shelf horizontal steel tier divider
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 26.2, py + 21.4, 8.6, 1.6);

    // Lower pair of stacked steel ingots + upper central ingot
    const drawSteelIngot = (ix: number, iy: number, iw: number, ih: number) => {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.85;
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeRect(ix, iy, iw, ih);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(ix + 0.6, iy + 0.6, iw - 1.2, ih * 0.48);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(ix + 0.8, iy + 0.7, iw - 1.6, 1.0);
    };
    drawSteelIngot(px + 26.9, py + 26.8, 3.4, 3.8);
    drawSteelIngot(px + 30.7, py + 26.8, 3.4, 3.8);
    drawSteelIngot(px + 28.6, py + 23.2, 3.8, 3.6);
    drawSteelIngot(px + 27.2, py + 16.8, 6.4, 3.8);
    drawSteelIngot(px + 28.0, py + 13.2, 4.8, 3.4);

    // Upper-right status indicator lamp
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px + 26.2, py + 6.4, 8.6, 3.8);
    ctx.fillStyle = operational ? '#f59e0b' : broken ? '#f97316' : '#64748b';
    ctx.beginPath();
    ctx.arc(px + 30.5, py + 8.3, 1.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'deep_drill') {
    // Rugged industrial steel tripod gantry with yellow-amber hazard chevrons,
    // vertical helical drill auger shaft with deterministic rotation lines & subtle rock-dust puffs,
    // and ground bore collar (lowPerf culls dust/spin highlights)
    drawBuildingShadow(ctx, px + 3.5, py + 5.5, TILE_SIZE - 7, TILE_SIZE - 8, 5);

    // Ground bore collar & drilled shaft opening
    const boreY = py + 29.8;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, boreY, 10.6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(cx, boreY - 0.5, 7.9, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx, boreY - 0.3, 4.8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Collar anchor bolts
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx - 8.4, boreY, 0.9, 0, Math.PI * 2);
    ctx.arc(cx + 8.4, boreY, 0.9, 0, Math.PI * 2);
    ctx.arc(cx, boreY + 3.8, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Rugged steel tripod gantry legs & bolted footpads
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, py + 8.4);
    ctx.lineTo(px + 6.4, py + 32.8);
    ctx.moveTo(cx, py + 8.4);
    ctx.lineTo(px + 33.6, py + 32.8);
    ctx.moveTo(cx, py + 8.4);
    ctx.lineTo(cx, py + 4.4);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - 1.2, py + 9.2);
    ctx.lineTo(px + 6.0, py + 32.2);
    ctx.moveTo(cx + 1.2, py + 9.2);
    ctx.lineTo(px + 33.2, py + 32.2);
    ctx.stroke();

    // Heavy tripod footpads
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 3.8, py + 31.2, 5.4, 3.6);
    ctx.fillRect(px + 30.8, py + 31.2, 5.4, 3.6);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 4.4, py + 31.6, 4.2, 1.2);
    ctx.fillRect(px + 31.4, py + 31.6, 4.2, 1.2);

    // Mid-gantry cross-brace beam with yellow-amber hazard chevrons
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.05;
    ctx.fillRect(px + 9.4, py + 14.4, 21.2, 4.5);
    ctx.strokeRect(px + 9.4, py + 14.4, 21.2, 4.5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px + 9.9, py + 17.1, 20.2, 1.3);

    // Diagonal charcoal hazard chevrons across the yellow-amber beam
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let c = 0; c < 4; c++) {
      const chx = px + 11.2 + c * 4.8;
      ctx.moveTo(chx, py + 18.6);
      ctx.lineTo(chx + 2.6, py + 14.7);
    }
    ctx.stroke();

    // Vertical helical drill auger shaft descending into bore collar
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.05;
    ctx.fillRect(cx - 2.8, py + 11.4, 5.6, 18.2);
    ctx.strokeRect(cx - 2.8, py + 11.4, 5.6, 18.2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(cx - 2.1, py + 11.8, 1.8, 17.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx + 1.0, py + 11.8, 1.2, 17.4);

    // Deterministic helical rotation lines along drill auger shaft
    const spinPhase =
      operational && !reducedMotion ? (safeTime * 3.8 + seed * 6.28) % 1 : 0.25;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let f = 0; f < 4; f++) {
      const fy = py + 12.6 + ((f + spinPhase) % 4) * 4.1;
      ctx.moveTo(cx - 2.9, fy);
      ctx.lineTo(cx + 2.9, fy + 1.9);
    }
    ctx.stroke();

    // Active spin highlight streaks & subtle deterministic rock-dust puffs (culled in lowPerf)
    if (operational && !lowPerf) {
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let f = 0; f < 3; f++) {
        const fy = py + 13.0 + ((f + spinPhase + 0.5) % 3) * 5.0;
        ctx.moveTo(cx - 2.0, fy);
        ctx.lineTo(cx + 1.4, fy + 1.2);
      }
      ctx.stroke();

      // Subtle deterministic rock-dust puffs erupting gently from bore collar
      for (let d = 0; d < 3; d++) {
        const dPhase = reducedMotion
          ? (0.25 + d * 0.28) % 1
          : (safeTime * 1.15 + seed * 5.3 + d * 0.33) % 1;
        const side = d === 0 ? -1 : d === 1 ? 1 : 0;
        const dx = cx + side * (3.2 + dPhase * 5.8) + Math.sin(dPhase * 6.28 + d) * 1.0;
        const dy = boreY - 0.8 - dPhase * 4.8;
        const dr = 1.5 + dPhase * 2.1;
        const alpha = Math.max(0.08, (1 - dPhase) * 0.55);
        ctx.fillStyle = `rgba(214, 211, 209, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Upper hydraulic rotary motor crown
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - 7.0, py + 4.8, 14.0, 7.6, 2.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(cx - 5.4, py + 5.7, 10.8, 1.8);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(cx - 5.6, py + 9.2, 7.0, 1.8);

    // Rotary motor power status LED
    ctx.fillStyle = operational ? '#22c55e' : broken ? '#f97316' : '#64748b';
    ctx.beginPath();
    ctx.arc(cx + 4.0, py + 10.0, 1.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'drug_lab') {
    // Non-electric timber-and-steel apothecary bench with emerald (#10b981) & amber glass vials,
    // copper alembic condenser coil, ceramic mortar & pestle, and warm tabletop oil lamp
    drawBuildingShadow(ctx, px + 2.5, py + 5.2, TILE_SIZE - 5, TILE_SIZE - 8.2, 4);

    // Steel-framed apothecary workbench base
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 9, 3.8);
    ctx.fill();
    ctx.stroke();

    // Brushed-steel rear splash rail
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 4.2, py + 6.8, TILE_SIZE - 8.4, 3.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 4.6, py + 6.8, TILE_SIZE - 9.2, 1.1);

    // Warm varnished oak tabletop + front bevel
    ctx.fillStyle = '#92592c';
    ctx.fillRect(px + 4.2, py + 29.0, TILE_SIZE - 8.4, 4.0);
    ctx.fillStyle = '#b47439';
    ctx.fillRect(px + 4.2, py + 10.0, TILE_SIZE - 8.4, 19.2);
    ctx.fillStyle = '#d69b5c';
    ctx.fillRect(px + 4.6, py + 10.0, TILE_SIZE - 9.2, 1.8);

    // Left vial rack with emerald (#10b981) & amber (#f59e0b) glass vials
    ctx.fillStyle = '#4a2c17';
    ctx.fillRect(px + 5.2, py + 18.8, 9.6, 2.2);
    const vials: Array<{ vx: number; body: string; glint: string }> = [
      { vx: px + 6.0, body: '#10b981', glint: '#34d399' },
      { vx: px + 9.0, body: '#f59e0b', glint: '#fde047' },
      { vx: px + 12.0, body: '#10b981', glint: '#a7f3d0' },
    ];
    for (let v = 0; v < vials.length; v++) {
      const vl = vials[v];
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(vl.vx + 0.5, py + 11.4, 1.4, 1.8);
      ctx.fillStyle = vl.body;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.roundRect(vl.vx, py + 13.0, 2.4, 6.2, 0.9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = vl.glint;
      ctx.fillRect(vl.vx + 0.4, py + 13.8, 0.8, 3.8);
    }

    // Center-back copper alembic bulb & coiled condenser pipe
    const ax = px + 19.4;
    const ay = py + 14.6;
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(ax, ay, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(ax - 0.8, ay - 0.8, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Coiled copper condenser tube
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax + 2.4, ay - 2.4);
    ctx.quadraticCurveTo(px + 27.6, py + 10.6, px + 24.4, py + 14.0);
    ctx.quadraticCurveTo(px + 21.8, py + 16.2, px + 27.2, py + 17.2);
    ctx.stroke();
    if (!lowPerf) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(ax + 2.4, ay - 2.8);
      ctx.quadraticCurveTo(px + 27.2, py + 10.2, px + 24.2, py + 13.6);
      ctx.stroke();
    }

    // Emerald distillate catch flask beneath condenser tip
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(px + 27.2, py + 18.8, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a7f3d0';
    ctx.beginPath();
    ctx.arc(px + 26.6, py + 18.2, 0.75, 0, Math.PI * 2);
    ctx.fill();

    // Front-center ceramic mortar & pestle with crushed medicinal herbs
    const mx = px + 18.0;
    const my = py + 25.8;
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.ellipse(mx, my + 0.6, 4.6, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(mx, my - 0.4, 4.0, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    // Crushed green herbal medicine paste inside mortar
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(mx, my - 0.3, 2.5, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Angled ceramic pestle
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mx + 0.6, my - 0.6);
    ctx.lineTo(mx + 4.4, my - 4.4);
    ctx.stroke();

    // Right-side warm tabletop oil lamp
    const lx = px + 30.8;
    const ly = py + 24.4;
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(lx, ly + 2.2, 3.4, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(lx - 1.8, ly + 0.2, 3.6, 2.0);
    // Glass chimney
    ctx.fillStyle = 'rgba(254, 249, 195, 0.42)';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.roundRect(lx - 2.1, ly - 5.4, 4.2, 5.8, 1.4);
    ctx.fill();
    ctx.stroke();

    if (!broken) {
      const flicker = reducedMotion ? 0 : Math.sin(safeTime * 6.0 + seed * 6.28) * 0.45;
      if (!lowPerf) {
        const lampPulse = reducedMotion ? 0.36 : 0.28 + Math.sin(safeTime * 5.2 + seed * 6.28) * 0.09;
        const lampGrad = ctx.createRadialGradient(lx, ly - 2.4, 1.0, lx, ly - 2.4, 8.8);
        lampGrad.addColorStop(0, `rgba(254, 240, 138, ${(lampPulse * 1.15).toFixed(2)})`);
        lampGrad.addColorStop(0.55, `rgba(245, 158, 11, ${(lampPulse * 0.6).toFixed(2)})`);
        lampGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = lampGrad;
        ctx.beginPath();
        ctx.arc(lx, ly - 2.4, 8.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.ellipse(lx, ly - 2.2 + flicker * 0.3, 1.25, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly - 2.1, 0.85, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#475569';
      ctx.fillRect(lx - 0.5, ly - 2.0, 1.0, 1.8);
    }
  } else if (kind === 'art_bench') {
    // Non-electric oak sculptor's workbench with pale marble/alabaster bust on carved plinth,
    // brass chisel & wooden mallet, and subtle stone dust curls (culled in lowPerf)
    drawBuildingShadow(ctx, px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);

    // Heavy oak sculptor's workbench base
    ctx.fillStyle = '#4a2c17';
    ctx.strokeStyle = '#1e120a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5, TILE_SIZE - 9.2, 3.8);
    ctx.fill();
    ctx.stroke();

    // Warm honey-oak plank tabletop & lower apron
    ctx.fillStyle = '#9a5d28';
    ctx.fillRect(px + 4.4, py + 28.6, TILE_SIZE - 8.8, 4.2);
    ctx.fillStyle = '#b8763b';
    ctx.fillRect(px + 4.4, py + 8.6, TILE_SIZE - 8.8, 20.2);
    ctx.fillStyle = '#d9a066';
    ctx.fillRect(px + 4.6, py + 8.6, TILE_SIZE - 9.2, 2.0);
    // Subtle oak plank seams
    ctx.fillStyle = 'rgba(74, 44, 23, 0.3)';
    ctx.fillRect(px + 4.4, py + 15.2, TILE_SIZE - 8.8, 0.9);
    ctx.fillRect(px + 4.4, py + 22.0, TILE_SIZE - 8.8, 0.9);

    // Front iron bench clamping vise
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 7.4, py + 31.4, 7.4, 2.6);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 6.0, py + 32.1, 10.2, 1.1);

    // Center-left carved stone plinth + pale marble/alabaster bust
    const bx = px + 14.4;
    // Stepped carved plinth
    ctx.fillStyle = '#64748b';
    ctx.fillRect(bx - 6.0, py + 23.4, 12.0, 4.4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(bx - 5.2, py + 21.0, 10.4, 4.6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(bx - 4.4, py + 19.6, 8.8, 2.2);

    // Pale marble/alabaster bust shoulders & classical head
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.ellipse(bx, py + 17.6, 5.2, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(bx - 0.3, py + 16.9, 4.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted neck & alabaster head
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.9;
    ctx.fillRect(bx - 1.5, py + 13.4, 3.0, 3.0);
    ctx.beginPath();
    ctx.ellipse(bx, py + 11.4, 3.2, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Subtle carved alabaster brow & cheek contour
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(bx + 1.0, py + 11.8, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Right side: brass chisel & wooden carving mallet
    // Brass chisel (angled)
    ctx.save();
    ctx.translate(px + 28.0, py + 15.6);
    ctx.rotate(-0.55);
    ctx.fillStyle = '#5c3317';
    ctx.fillRect(-6.2, -1.4, 4.6, 2.8);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-1.6, -1.2, 5.6, 2.4);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-1.2, -1.0, 4.8, 0.8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4.0, -1.0, 2.4, 2.0);
    ctx.restore();

    // Wooden sculptor's mallet
    ctx.save();
    ctx.translate(px + 29.0, py + 24.2);
    ctx.rotate(0.42);
    ctx.fillStyle = '#c08448';
    ctx.fillRect(-5.8, -1.0, 7.6, 2.0);
    ctx.fillStyle = '#7c4a21';
    ctx.strokeStyle = '#2d190b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(1.2, -3.5, 4.6, 7.0, 1.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9a5d28';
    ctx.fillRect(2.0, -2.7, 2.2, 5.4);
    ctx.restore();

    // Subtle stone dust curls & fine alabaster chips around plinth (culled in lowPerf)
    if (!lowPerf && !broken) {
      const curlShift = reducedMotion ? 0 : Math.sin(safeTime * 2.2 + seed * 6.28) * 1.1;
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
      ctx.lineWidth = 1.05;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx + 4.4, py + 16.4);
      ctx.quadraticCurveTo(bx + 7.6 + curlShift, py + 13.8, bx + 5.8 + curlShift * 0.6, py + 10.6);
      ctx.moveTo(bx - 5.2, py + 18.8);
      ctx.quadraticCurveTo(bx - 7.8 - curlShift, py + 16.0, bx - 6.0, py + 13.2);
      ctx.stroke();

      // Fine marble dust chips on oak tabletop
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(bx + 6.8, py + 24.6, 0.9, 0, Math.PI * 2);
      ctx.arc(bx + 8.4, py + 26.2, 0.75, 0, Math.PI * 2);
      ctx.arc(bx - 6.4, py + 25.4, 0.85, 0, Math.PI * 2);
      ctx.arc(bx - 4.2, py + 27.6, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // `sun_lamp`: brushed-steel tripod dome reflector with glowing warm-white/golden
    // photosynthetic light cone & gentle radial grow-aura during daytime (isSunLampActiveHour)
    // when powered & !brokenDown; visibly dimmed/standby at night (20:00-06:00); aura culled in lowPerf
    const sunActive = operational && isSunLampActiveHour(state);
    drawBuildingShadow(ctx, px + 4.5, py + 5.5, TILE_SIZE - 9, TILE_SIZE - 8.5, 8);

    // Gentle radial photosynthetic grow-aura during daytime when powered & !brokenDown (culled in lowPerf)
    if (sunActive && !lowPerf) {
      const auraPulse = reducedMotion ? 0.38 : 0.32 + Math.sin(safeTime * 2.8 + seed * 6.28) * 0.08;
      const auraGrad = ctx.createRadialGradient(cx, cy + 1.0, 2.2, cx, cy + 1.0, 19.5);
      auraGrad.addColorStop(0, `rgba(255, 251, 235, ${(auraPulse * 1.25).toFixed(2)})`);
      auraGrad.addColorStop(0.5, `rgba(253, 224, 71, ${(auraPulse * 0.72).toFixed(2)})`);
      auraGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy + 1.0, 19.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing warm-white/golden photosynthetic light cone beneath reflector dome when sunActive
    if (sunActive) {
      ctx.fillStyle = 'rgba(254, 249, 195, 0.38)';
      ctx.beginPath();
      ctx.moveTo(cx - 8.5, cy + 0.5);
      ctx.lineTo(cx + 8.5, cy + 0.5);
      ctx.lineTo(cx + 15.6, py + 35.4);
      ctx.lineTo(cx - 15.6, py + 35.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 251, 235, 0.28)';
      ctx.beginPath();
      ctx.moveTo(cx - 4.8, cy + 0.8);
      ctx.lineTo(cx + 4.8, cy + 0.8);
      ctx.lineTo(cx + 9.4, py + 34.4);
      ctx.lineTo(cx - 9.4, py + 34.4);
      ctx.closePath();
      ctx.fill();
    }

    // Brushed-steel tripod legs & stabilizer feet
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 1.4);
    ctx.lineTo(px + 7.6, py + 33.4);
    ctx.moveTo(cx, cy + 1.4);
    ctx.lineTo(px + 32.4, py + 33.4);
    ctx.moveTo(cx, cy + 1.4);
    ctx.lineTo(cx, py + 34.8);
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx - 0.8, cy + 2.0);
    ctx.lineTo(px + 7.3, py + 32.8);
    ctx.moveTo(cx + 0.8, cy + 2.0);
    ctx.lineTo(px + 32.1, py + 32.8);
    ctx.stroke();

    // Rubberized tripod footpads
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 5.6, py + 32.2, 4.0, 2.6);
    ctx.fillRect(px + 30.4, py + 32.2, 4.0, 2.6);
    ctx.fillRect(cx - 2.0, py + 33.6, 4.0, 2.4);

    // Central brushed-steel stanchion pole
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx - 2.0, cy - 1.0, 4.0, 12.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 1.2, cy - 0.8, 1.3, 11.6);

    // Wide parabolic brushed-steel dome reflector hood
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 4.2, 13.0, 8.6, 0, Math.PI, 0, false);
    ctx.lineTo(cx + 13.0, cy - 1.6);
    ctx.ellipse(cx, cy - 1.6, 13.0, 4.8, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brushed-steel dome crown highlight & metallic upper bevel
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.ellipse(cx - 1.2, cy - 6.6, 9.2, 4.4, 0, Math.PI, 0, false);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.ellipse(cx - 2.4, cy - 7.8, 5.2, 2.0, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Secondary ventilation louvers on reflector crown (culled in lowPerf)
    if (!lowPerf) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx - 5.2, cy - 8.2);
      ctx.lineTo(cx + 5.2, cy - 8.2);
      ctx.moveTo(cx - 6.8, cy - 6.0);
      ctx.lineTo(cx + 6.8, cy - 6.0);
      ctx.stroke();
    }

    // Underside parabolic reflector dish & HID photosynthetic emitter bulb
    if (sunActive) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 1.2, 10.6, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 1.1, 7.8, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 1.0, 4.2, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Visibly dimmed / standby reflector dish at night (20:00-06:00), unpowered, or brokenDown
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 1.2, 10.6, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 1.1, 5.6, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top power/standby telemetry indicator dot on dome apex
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, cy - 11.4, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sunActive
      ? '#fde047'
      : broken
        ? '#f97316'
        : powered
          ? '#38bdf8'
          : '#475569';
    ctx.beginPath();
    ctx.arc(cx, cy - 11.4, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// Wave 29: 2.5D RimWorld Power Generators & Deterministic Steam Geysers
// (wood_generator, chemfuel_generator, wind_turbine, watermill_generator,
//  geothermal_generator, vanometric_cell, power_switch + untapped Steam Geysers —
//  strict zero RNG calls, 0 NaN, zero state mutation, lowPerf safe)
// ============================================================================

export type Wave29PowerStructureKind =
  | 'wood_generator'
  | 'chemfuel_generator'
  | 'wind_turbine'
  | 'watermill_generator'
  | 'geothermal_generator'
  | 'vanometric_cell'
  | 'power_switch';

export const WAVE29_POWER_STRUCTURE_KINDS: readonly Wave29PowerStructureKind[] = [
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'vanometric_cell',
  'power_switch',
] as const;

const WAVE29_POWER_STRUCTURE_SET = new Set<string>(WAVE29_POWER_STRUCTURE_KINDS);

export function isWave29PowerStructure(
  st: string | undefined | null
): st is Wave29PowerStructureKind {
  return typeof st === 'string' && WAVE29_POWER_STRUCTURE_SET.has(st);
}

/**
 * Renders deterministic untapped Steam Geysers from `getSteamGeysers(state)`:
 * - Dark mineral rock fissure rim
 * - Warm aqua-white thermal vent pool
 * - Gentle rising deterministic steam wisps (culled in `lowPerf`)
 * Strictly read-only, zero RNG, zero NaN, and avoids Suite 203 & Wave 21 sentinel hexes.
 */
export function drawSteamGeysers(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY)
  ) {
    return;
  }
  const geysers = getSteamGeysers(state);
  if (!geysers || geysers.length === 0) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;

  ctx.save();
  for (let i = 0; i < geysers.length; i++) {
    const g = geysers[i];
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y)) continue;
    if (g.x < minX || g.x > maxX || g.y < minY || g.y > maxY) continue;
    const tile = state.tiles?.[g.y]?.[g.x];
    if (!tile || tile.structure) continue;

    const px = g.x * TILE_SIZE;
    const py = g.y * TILE_SIZE;
    const cx = px + TILE_SIZE / 2;
    const cy = py + TILE_SIZE / 2 + 1.2;
    const seed = tileHash(g.x + 67, g.y + 41);

    // Soft subterranean thermal shadow base
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 0.8, cy + 2.8, 16.4, 11.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark mineral basalt rock fissure rim
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 0.8, 15.6, 10.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Layered mineral shelf & crag lobes around fissure rim
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx - 0.5, cy - 0.4, 13.8, 8.9, -0.06, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx - 6.8, cy - 3.6, 4.6, 2.7, -0.32, 0, Math.PI * 2);
    ctx.ellipse(cx + 7.2, cy - 2.6, 4.3, 2.5, 0.28, 0, Math.PI * 2);
    ctx.ellipse(cx + 4.4, cy + 5.2, 4.8, 2.3, -0.15, 0, Math.PI * 2);
    ctx.ellipse(cx - 5.8, cy + 4.6, 4.2, 2.2, 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Mineral fissure fracture lines along rim (culled in lowPerf)
    if (!lowPerf) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(cx - 12.6, cy + 0.4);
      ctx.lineTo(cx - 8.8, cy - 0.8);
      ctx.moveTo(cx + 12.4, cy - 0.6);
      ctx.lineTo(cx + 8.6, cy + 0.5);
      ctx.moveTo(cx - 1.4, cy + 8.6);
      ctx.lineTo(cx + 0.6, cy + 5.8);
      ctx.stroke();
    }

    // Warm aqua-white thermal vent pool nested inside mineral fissure
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10.4, 6.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0e7490';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 0.2, 9.2, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.ellipse(cx - 0.2, cy - 0.2, 7.2, 4.1, 0, 0, Math.PI * 2);
    ctx.fill();

    const simmerPulse = reducedMotion ? 1.0 : 0.9 + Math.sin(safeTime * 3.1 + seed * 6.28) * 0.1;
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.ellipse(cx - 0.3, cy - 0.4, 4.8 * simmerPulse, 2.6 * simmerPulse, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f0fdfa';
    ctx.beginPath();
    ctx.ellipse(cx - 0.5, cy - 0.6, 2.5 * simmerPulse, 1.3 * simmerPulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gentle rising deterministic steam wisps & thermal mist glow (culled in lowPerf)
    if (!lowPerf) {
      const mistAlpha = reducedMotion ? 0.28 : 0.22 + Math.sin(safeTime * 2.4 + seed * 6.28) * 0.07;
      const ventGrad = ctx.createRadialGradient(cx, cy - 1.5, 1.5, cx, cy - 1.5, 15.0);
      ventGrad.addColorStop(0, `rgba(207, 250, 254, ${(mistAlpha * 1.15).toFixed(2)})`);
      ventGrad.addColorStop(0.55, `rgba(103, 232, 249, ${(mistAlpha * 0.55).toFixed(2)})`);
      ventGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
      ctx.fillStyle = ventGrad;
      ctx.beginPath();
      ctx.arc(cx, cy - 1.5, 15.0, 0, Math.PI * 2);
      ctx.fill();

      for (let w = 0; w < 3; w++) {
        const phase = reducedMotion
          ? (0.18 + w * 0.31) % 1
          : (safeTime * 0.42 + seed * 5.1 + w * 0.33) % 1;
        const driftX = Math.sin(phase * Math.PI * 2 + seed * 6.28 + w * 1.9) * 3.4;
        const wx = cx + (w - 1) * 2.4 + driftX;
        const wy = cy - 2.4 - phase * 16.5;
        const wr = 2.6 + phase * 3.4;
        const alpha = Math.max(0.05, (1 - phase) * 0.52);
        ctx.fillStyle =
          w % 2 === 0
            ? `rgba(241, 245, 249, ${alpha.toFixed(2)})`
            : `rgba(207, 250, 254, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Renders the 7 Wave 29 RimWorld Power Grid 2.5D sprites:
 * - `wood_generator`: dark riveted cast-iron boiler box, timber feed hatch, warm orange firebox
 *   glow + exhaust puffs when `(fuelLevel ?? 0) > 0 && !brokenDown`, visibly dark/cold when dry (`lowPerf` culls exhaust puffs).
 * - `chemfuel_generator`: olive-steel turbine generator with translucent amber chemfuel tank (`#f59e0b`)
 *   showing real `fuelLevel` height, brass muffler pipe & pulse LED when running (`lowPerf` culls exhaust shimmer).
 * - `wind_turbine`: tall pale-steel pylon mast with deterministic rotating 3-blade rotor scaled by
 *   `getWindTurbineOutput` clearance/wind (stalled when `brokenDown`), subtle shadow sweep (`lowPerf` culls blade motion trail).
 * - `watermill_generator`: timber mill house with deterministic turning wooden paddlewheel & soft
 *   aqua water-foam ripples when operational (`lowPerf` culls foam droplets).
 * - `geothermal_generator`: industrial heavy-plate steam turbine hall straddling the geyser with dual
 *   copper pressure pipes & twin rising cool-white steam vents (`lowPerf` culls secondary steam plumes).
 * - `vanometric_cell`: sleek white-gold & cyan archotech obelisk power core with floating deterministic
 *   geometric ring halo (`#38bdf8`/`#fbbf24`), crisp glow (`lowPerf` culls ring halo).
 * - `power_switch`: compact steel breaker housing with heavy industrial lever (emerald `#10b981` UP when ON,
 *   warm amber `#f59e0b` DOWN when `switchOff === true`).
 */
export function drawWave29PowerStructure(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: Tile,
  kind: Wave29PowerStructureKind,
  px: number,
  py: number,
  animTime: number,
  _powered: boolean,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = Number.isFinite(animTime) ? animTime : 0;
  const safeTx = Number.isFinite(tile?.x) ? tile.x : 0;
  const safeTy = Number.isFinite(tile?.y) ? tile.y : 0;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const seed = tileHash(safeTx + 73, safeTy + 29);
  const st = tile.structure;
  const broken = isStructureBrokenDown(st);
  const solarFlare = state.weather?.type === 'solar_flare';
  const rawFuel = st?.fuelLevel;
  const fuelLevel =
    typeof rawFuel === 'number' && Number.isFinite(rawFuel)
      ? Math.max(0, Math.min(1, rawFuel))
      : 0;

  ctx.save();

  if (kind === 'wood_generator') {
    const running = fuelLevel > 0 && !broken;
    drawBuildingShadow(ctx, px + 2.5, py + 4.8, TILE_SIZE - 5, TILE_SIZE - 7.8, 4);

    // Dark riveted cast-iron boiler outer casing
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.0, TILE_SIZE - 5, TILE_SIZE - 8.5, 4);
    ctx.fill();
    ctx.stroke();

    // Main riveted boiler box deck (left 22px)
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 4.0, py + 7.0, 21.0, TILE_SIZE - 12.2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 4.0, py + 7.0, 21.0, 4.4);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 4.4, py + 7.0, 20.2, 1.4);

    // Cast-iron perimeter rivets along boiler plates
    ctx.fillStyle = '#94a3b8';
    const rivets = lowPerf ? [px + 6.0, px + 23.0] : [px + 6.0, px + 11.6, px + 17.4, px + 23.0];
    for (let i = 0; i < rivets.length; i++) {
      ctx.beginPath();
      ctx.arc(rivets[i], py + 9.6, 0.85, 0, Math.PI * 2);
      ctx.arc(rivets[i], py + 31.6, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cast-iron rear-left smokestack exhaust chimney
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.fillRect(px + 6.2, py + 2.4, 6.2, 6.4);
    ctx.strokeRect(px + 6.2, py + 2.4, 6.2, 6.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 5.4, py + 2.0, 7.8, 1.7);

    // Right-side timber feed hatch & firewood bunker
    ctx.fillStyle = '#5c3317';
    ctx.strokeStyle = '#2d190b';
    ctx.lineWidth = 1.0;
    ctx.fillRect(px + 25.8, py + 11.4, 10.0, 20.6);
    ctx.strokeRect(px + 25.8, py + 11.4, 10.0, 20.6);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px + 26.6, py + 12.2, 8.4, 19.0);
    // Recessed dark wood-feed opening
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(px + 27.2, py + 14.0, 7.2, 15.6);

    // Stacked timber logs proportional to real fuelLevel
    if (fuelLevel > 0) {
      const logCount = Math.max(1, Math.min(4, Math.ceil(fuelLevel * 4)));
      for (let l = 0; l < logCount; l++) {
        const ly = py + 26.6 - l * 3.1;
        ctx.fillStyle = l % 2 === 0 ? '#92400e' : '#b45309';
        ctx.fillRect(px + 27.6, ly, 6.4, 2.4);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(px + 27.8, ly, 6.0, 0.85);
      }
    }

    // Top-right brass pressure dial gauge
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(px + 30.8, py + 8.0, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(px + 30.8, py + 8.0, 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = running ? '#ea580c' : '#475569';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(px + 30.8, py + 8.0);
    ctx.lineTo(px + (running ? 32.1 : 29.5), py + (running ? 6.8 : 8.7));
    ctx.stroke();

    // Recessed cast-iron firebox chamber
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(px + 5.8, py + 12.4, 17.4, 16.4, 2.8);
    ctx.fill();

    if (running) {
      // Warm orange firebox glow (#ea580c -> #f97316 -> #fbbf24 -> #fef08a)
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(px + 6.8, py + 13.4, 15.4, 14.4, 2.2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.roundRect(px + 8.0, py + 15.0, 13.0, 11.4, 2.0);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 9.4, py + 17.4, 10.2, 6.8);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + 11.0, py + 19.2, 7.0, 3.2);

      // Cast-iron firebox grate bars
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 10.4, py + 13.0, 1.5, 15.2);
      ctx.fillRect(px + 14.2, py + 13.0, 1.5, 15.2);
      ctx.fillRect(px + 18.0, py + 13.0, 1.5, 15.2);

      // Warm radial firebox bloom & deterministic exhaust smoke puffs (culled in lowPerf)
      if (!lowPerf) {
        const pulse = reducedMotion ? 0.34 : 0.27 + Math.sin(safeTime * 5.4 + seed * 6.28) * 0.08;
        const fGrad = ctx.createRadialGradient(px + 14.5, py + 20.6, 1.5, px + 14.5, py + 20.6, 12.6);
        fGrad.addColorStop(0, `rgba(254, 240, 138, ${(pulse * 1.1).toFixed(2)})`);
        fGrad.addColorStop(0.55, `rgba(249, 115, 22, ${(pulse * 0.68).toFixed(2)})`);
        fGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(px + 14.5, py + 20.6, 12.6, 0, Math.PI * 2);
        ctx.fill();

        for (let p = 0; p < 3; p++) {
          const phase = reducedMotion
            ? (0.2 + p * 0.3) % 1
            : (safeTime * 0.56 + seed * 4.3 + p * 0.33) % 1;
          const sx = px + 9.3 + Math.sin(phase * 6.28 + seed * 4.1 + p) * 2.4;
          const sy = py + 1.4 - phase * 11.4;
          const sr = 2.0 + phase * 2.7;
          const alpha = Math.max(0.06, (1 - phase) * 0.52);
          ctx.fillStyle = `rgba(148, 163, 184, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Visibly dark & cold ash bed when dry or brokenDown
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.roundRect(px + 6.8, py + 13.4, 15.4, 14.4, 2.2);
      ctx.fill();
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(px + 8.4, py + 18.2, 12.2, 7.6);
      ctx.fillStyle = '#52525b';
      ctx.fillRect(px + 10.2, py + 21.6, 8.6, 2.8);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 10.4, py + 13.0, 1.5, 15.2);
      ctx.fillRect(px + 14.2, py + 13.0, 1.5, 15.2);
      ctx.fillRect(px + 18.0, py + 13.0, 1.5, 15.2);
    }
  } else if (kind === 'chemfuel_generator') {
    const running = fuelLevel > 0 && !broken && !solarFlare;
    drawBuildingShadow(ctx, px + 2.5, py + 4.8, TILE_SIZE - 5, TILE_SIZE - 7.8, 4);

    // Olive-steel industrial turbine generator base
    ctx.fillStyle = '#365314';
    ctx.strokeStyle = '#1a2e05';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 5.2, TILE_SIZE - 5, TILE_SIZE - 8.6, 4);
    ctx.fill();
    ctx.stroke();

    // Olive-steel upper deck bevel & trim
    ctx.fillStyle = '#3f6212';
    ctx.fillRect(px + 4.2, py + 7.0, TILE_SIZE - 8.4, TILE_SIZE - 12.2);
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(px + 4.2, py + 7.0, TILE_SIZE - 8.4, 4.2);

    // Left-side translucent amber chemfuel tank showing real `fuelLevel` height
    const tankX = px + 5.6;
    const tankY = py + 10.6;
    const tankW = 9.8;
    const tankH = 19.6;
    // Brass tank end-caps
    ctx.fillStyle = '#b45309';
    ctx.fillRect(tankX + 0.6, tankY - 2.2, tankW - 1.2, 2.6);
    ctx.fillRect(tankX + 0.6, tankY + tankH - 0.4, tankW - 1.2, 2.6);
    // Dark recessed interior glass chamber
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(tankX, tankY, tankW, tankH, 2.2);
    ctx.fill();
    ctx.stroke();

    const innerH = tankH - 2.4;
    if (fuelLevel > 0) {
      const fillH = Math.max(1.8, innerH * fuelLevel);
      const fillTop = tankY + tankH - 1.2 - fillH;
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(tankX + 1.2, fillTop, tankW - 2.4, fillH);
      // Warm amber fluid meniscus highlight
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(tankX + 1.4, fillTop, tankW - 2.8, Math.min(2.0, fillH));
    }
    // Translucent glass specular streak & level ticks
    ctx.fillStyle = 'rgba(241, 245, 249, 0.24)';
    ctx.fillRect(tankX + 1.6, tankY + 1.2, 2.0, innerH);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(tankX + tankW - 3.0, tankY + 5.2, 2.2, 0.9);
    ctx.fillRect(tankX + tankW - 3.0, tankY + 10.0, 2.2, 0.9);
    ctx.fillRect(tankX + tankW - 3.0, tankY + 14.8, 2.2, 0.9);

    // Right-side cylindrical turbine alternator & cooling fins
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(px + 17.2, py + 13.2, 17.6, 17.4, 3.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 18.2, py + 14.2, 15.6, 4.0);
    // Horizontal steel cooling fins
    ctx.fillStyle = '#64748b';
    for (let fin = 0; fin < 4; fin++) {
      ctx.fillRect(px + 18.8, py + 19.6 + fin * 2.6, 14.4, 1.3);
    }

    // Brass muffler exhaust pipe along top-right
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.roundRect(px + 18.6, py + 7.2, 13.6, 4.4, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.fillRect(px + 19.8, py + 7.8, 11.0, 2.0);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(px + 20.2, py + 8.0, 10.0, 0.85);
    // Vertical brass exhaust outlet nozzle
    ctx.fillStyle = '#b45309';
    ctx.fillRect(px + 30.8, py + 3.6, 3.2, 4.8);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(px + 30.2, py + 3.0, 4.4, 1.4);

    // Status pulse LED on generator housing
    const ledPulse = reducedMotion ? 1 : 0.72 + Math.sin(safeTime * 6.2 + seed * 6.28) * 0.28;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(px + 32.2, py + 16.0, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = running
      ? ledPulse > 0.82
        ? '#34d399'
        : '#22c55e'
      : broken
        ? '#f97316'
        : '#64748b';
    ctx.beginPath();
    ctx.arc(px + 32.2, py + 16.0, 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Deterministic exhaust heat shimmer & soft amber-green LED halo when running (culled in lowPerf)
    if (running && !lowPerf) {
      const shimmerGrad = ctx.createRadialGradient(px + 32.4, py + 4.0, 1.0, px + 32.4, py + 4.0, 9.2);
      shimmerGrad.addColorStop(0, 'rgba(251, 191, 36, 0.34)');
      shimmerGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.16)');
      shimmerGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = shimmerGrad;
      ctx.beginPath();
      ctx.arc(px + 32.4, py + 4.0, 9.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.54)';
      ctx.lineWidth = 1.05;
      ctx.lineCap = 'round';
      for (let sIdx = 0; sIdx < 2; sIdx++) {
        const sway = reducedMotion
          ? sIdx === 0
            ? -1.2
            : 1.2
          : Math.sin(safeTime * 4.8 + seed * 5.7 + sIdx * 2.6) * 1.9;
        const bx = px + 31.2 + sIdx * 2.4;
        ctx.beginPath();
        ctx.moveTo(bx, py + 2.6);
        ctx.quadraticCurveTo(bx + sway, py - 1.6, bx - sway * 0.65, py - 6.2);
        ctx.stroke();
      }
    }
  } else if (kind === 'wind_turbine') {
    const windOut = getWindTurbineOutput(state, safeTx, safeTy);
    const windWatts =
      broken || solarFlare ? 0 : Math.max(0, Number.isFinite(windOut.watts) ? windOut.watts : 0);
    const windRatio = Math.max(0, Math.min(1, windWatts / 2300));
    const spinning = windWatts > 0 && !broken && !solarFlare;
    const spinSpeed = spinning ? 0.55 + windRatio * 4.45 : 0;
    const rotorAngle =
      spinning && !reducedMotion
        ? seed * Math.PI * 2 + safeTime * spinSpeed
        : seed * Math.PI * 2 + windRatio * 1.15;

    // Concrete foundation pad
    ctx.fillStyle = 'rgba(11, 17, 20, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 1.2, py + 33.4, 11.4, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(cx, py + 32.0, 9.6, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(cx, py + 31.4, 6.8, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle ground shadow sweep synced with deterministic rotor angle
    ctx.save();
    ctx.translate(cx + 4.0, py + 31.6);
    ctx.scale(1.0, 0.42);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) {
      const a = rotorAngle + (b * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 14.2, Math.sin(a) * 14.2);
      ctx.stroke();
    }
    ctx.restore();

    // Tall tapered pale-steel pylon mast
    const hubX = cx;
    const hubY = py + 11.2;
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx - 4.4, py + 31.8);
    ctx.lineTo(cx - 2.0, hubY + 1.0);
    ctx.lineTo(cx + 2.0, hubY + 1.0);
    ctx.lineTo(cx + 4.4, py + 31.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sunlit left bevel & right shadow on pylon mast
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, py + 31.2);
    ctx.lineTo(cx - 1.5, hubY + 1.5);
    ctx.lineTo(cx - 0.1, hubY + 1.5);
    ctx.lineTo(cx - 0.8, py + 31.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(cx + 0.6, hubY + 1.5);
    ctx.lineTo(cx + 1.6, hubY + 1.5);
    ctx.lineTo(cx + 3.6, py + 31.2);
    ctx.lineTo(cx + 1.4, py + 31.2);
    ctx.closePath();
    ctx.fill();

    // Steel service hatch at mast base
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx - 1.6, py + 26.8, 3.2, 4.4);

    // Aerodynamic white-steel nacelle behind rotor hub
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(hubX - 4.6, hubY - 3.4, 9.2, 6.2, 2.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(hubX - 3.6, hubY - 2.6, 7.2, 1.8);

    // Nacelle output telemetry LED
    ctx.fillStyle = broken
      ? '#f97316'
      : spinning
        ? windRatio >= 0.45
          ? '#22c55e'
          : '#38bdf8'
        : '#64748b';
    ctx.beginPath();
    ctx.arc(hubX, hubY - 4.6, 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Deterministic blade motion trail arcs when spinning (culled in lowPerf)
    if (spinning && !lowPerf) {
      const trailSweep = 0.24 + windRatio * 0.56;
      const trailAlpha = (0.2 + windRatio * 0.26).toFixed(2);
      ctx.strokeStyle = `rgba(203, 213, 225, ${trailAlpha})`;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      for (let b = 0; b < 3; b++) {
        const a = rotorAngle + (b * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(hubX, hubY, 13.6, a - trailSweep, a - 0.08);
        ctx.stroke();
      }
    }

    // Deterministic rotating 3-blade rotor
    for (let b = 0; b < 3; b++) {
      const a = rotorAngle + (b * Math.PI * 2) / 3;
      ctx.save();
      ctx.translate(hubX, hubY);
      ctx.rotate(a);

      // Tapered aerodynamic turbine blade
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(1.8, -1.5);
      ctx.lineTo(14.8, -0.7);
      ctx.lineTo(15.6, 0.2);
      ctx.lineTo(14.6, 1.1);
      ctx.lineTo(1.8, 1.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Trailing blade shade & crisp sky-blue tip accent
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(2.4, 0.1, 11.0, 0.95);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(12.2, -0.6, 2.4, 1.5);

      ctx.restore();
    }

    // Central spinner nose cone
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(hubX, hubY, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(hubX - 0.8, hubY - 0.8, 1.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'watermill_generator') {
    const operational = !broken && !solarFlare;
    const wheelAngle =
      operational && !reducedMotion
        ? seed * Math.PI * 2 + safeTime * 2.35
        : seed * Math.PI * 2 + 0.42;

    drawBuildingShadow(ctx, px + 2.5, py + 5.2, TILE_SIZE - 5, TILE_SIZE - 8.2, 4);

    // Right-side water raceway channel
    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.roundRect(px + 22.8, py + 7.4, 14.4, TILE_SIZE - 12.2, 3.2);
    ctx.fill();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(px + 24.0, py + 8.6, 12.0, TILE_SIZE - 14.6);

    // Left-side frontier timber mill house
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#2d190b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(px + 2.8, py + 6.4, 21.6, TILE_SIZE - 10.6, 3.2);
    ctx.fill();
    ctx.stroke();

    // Warm timber plank wall & pitched cedar roof
    ctx.fillStyle = '#9a5d28';
    ctx.fillRect(px + 4.2, py + 23.8, 18.8, 10.4);
    ctx.fillStyle = '#b8763b';
    ctx.fillRect(px + 4.0, py + 7.8, 19.2, 16.4);
    ctx.fillStyle = '#d9a066';
    ctx.fillRect(px + 4.0, py + 15.0, 19.2, 2.2);
    // Subtle cedar roof plank seams
    ctx.fillStyle = 'rgba(74, 44, 23, 0.32)';
    ctx.fillRect(px + 4.0, py + 11.4, 19.2, 0.9);
    ctx.fillRect(px + 4.0, py + 19.8, 19.2, 0.9);

    // Warm lit mill workshop window
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px + 7.6, py + 25.8, 6.2, 5.4);
    ctx.fillStyle = operational ? '#fbbf24' : '#475569';
    ctx.fillRect(px + 8.4, py + 26.6, 4.6, 3.8);

    // Heavy iron drive shaft connecting mill house to paddlewheel
    const wheelX = px + 29.8;
    const wheelY = py + 20.6;
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 22.8, wheelY - 1.8, 7.6, 3.6);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 23.0, wheelY - 1.2, 7.0, 1.1);

    // Deterministic turning wooden paddlewheel
    ctx.fillStyle = '#5c3317';
    ctx.strokeStyle = '#2d190b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(wheelX, wheelY, 9.2, 0, Math.PI * 2);
    ctx.stroke();

    // 6 rotating wooden spokes & paddle blades
    for (let p = 0; p < 6; p++) {
      const a = wheelAngle + (p * Math.PI) / 3;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(wheelX, wheelY);
      ctx.lineTo(wheelX + cosA * 9.8, wheelY + sinA * 9.8);
      ctx.stroke();

      // Broad wooden water paddle blade at rim
      ctx.save();
      ctx.translate(wheelX + cosA * 9.2, wheelY + sinA * 9.2);
      ctx.rotate(a);
      ctx.fillStyle = p % 2 === 0 ? '#b45309' : '#d97706';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.7;
      ctx.fillRect(-1.4, -2.5, 2.8, 5.0);
      ctx.strokeRect(-1.4, -2.5, 2.8, 5.0);
      ctx.restore();
    }

    // Outer wooden wheel rim ring & iron axle hub
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.arc(wheelX, wheelY, 7.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(wheelX, wheelY, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft aqua water-foam ripples when operational
    if (operational) {
      const rippleShift = reducedMotion ? 0 : Math.sin(safeTime * 4.2 + seed * 6.28) * 1.4;
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(wheelX, py + 31.4, 6.2 + rippleShift * 0.3, 2.0, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();

      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px + 25.0, py + 33.4 + rippleShift * 0.3);
      ctx.quadraticCurveTo(wheelX, py + 35.0, px + 34.8, py + 33.2 - rippleShift * 0.3);
      ctx.stroke();

      // Spraying aqua foam droplets rising off the turning paddles (culled in lowPerf)
      if (!lowPerf) {
        for (let d = 0; d < 4; d++) {
          const dPhase = reducedMotion
            ? (0.2 + d * 0.23) % 1
            : (safeTime * 1.15 + seed * 5.2 + d * 0.25) % 1;
          const dx = wheelX - 5.2 + d * 3.4 + Math.sin(dPhase * 6.28 + d) * 1.2;
          const dy = py + 30.8 - dPhase * 6.2;
          const dr = Math.max(0.7, 1.5 - dPhase * 0.7);
          const alpha = Math.max(0.12, (1 - dPhase) * 0.78);
          ctx.fillStyle = `rgba(165, 243, 252, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(dx, dy, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (kind === 'geothermal_generator') {
    const operational = !broken && !solarFlare;
    drawBuildingShadow(ctx, px + 1.8, py + 3.8, TILE_SIZE - 3.6, TILE_SIZE - 6.4, 4);

    // Industrial heavy-plate steam turbine hall straddling the geyser
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px + 1.8, py + 4.0, TILE_SIZE - 3.6, TILE_SIZE - 7.0, 4);
    ctx.fill();
    ctx.stroke();

    // Heavy armored steel platform deck
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 3.4, py + 5.8, TILE_SIZE - 6.8, TILE_SIZE - 10.6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 3.4, py + 5.8, TILE_SIZE - 6.8, 4.4);

    // Underlying geyser thermal intake grate visible in lower center bay
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(cx - 7.2, py + 23.2, 14.4, 9.0, 2.2);
    ctx.fill();
    ctx.fillStyle = operational ? '#06b6d4' : '#334155';
    ctx.fillRect(cx - 5.8, py + 24.6, 11.6, 6.2);
    if (operational) {
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(cx - 4.0, py + 26.2, 8.0, 3.0);
    }
    // Heavy intake grating bars
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - 3.2, py + 23.6, 1.3, 8.2);
    ctx.fillRect(cx + 1.9, py + 23.6, 1.3, 8.2);

    // Central heavy-plate steam turbine drum
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(cx - 8.2, py + 9.2, 16.4, 12.6, 3.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx - 6.8, py + 10.4, 13.6, 3.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 6.2, py + 10.6, 12.4, 1.1);

    // Dual copper pressure pipes flanking the turbine hall
    const drawCopperPipe = (side: -1 | 1) => {
      const xOuter = cx + side * 13.6;
      const xInner = cx + side * 8.2;
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(xInner, py + 14.6);
      ctx.lineTo(xOuter, py + 14.6);
      ctx.lineTo(xOuter, py + 27.6);
      ctx.lineTo(cx + side * 7.4, py + 27.6);
      ctx.stroke();

      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(xInner, py + 14.2);
      ctx.lineTo(xOuter, py + 14.2);
      ctx.lineTo(xOuter, py + 27.2);
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(xOuter - side * 0.4, py + 15.0);
      ctx.lineTo(xOuter - side * 0.4, py + 26.2);
      ctx.stroke();

      // Dark steel pressure flange collars
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(xOuter - 2.4, py + 19.6, 4.8, 2.2);
    };
    drawCopperPipe(-1);
    drawCopperPipe(1);

    // Operational emerald/amber status indicator strip on turbine hall
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 4.4, py + 16.0, 8.8, 3.4);
    ctx.fillStyle = operational ? '#10b981' : broken ? '#f97316' : '#64748b';
    ctx.fillRect(cx - 3.4, py + 16.8, 6.8, 1.8);

    // Twin heavy steel exhaust steam vent ports on upper flanks
    const ventXs = [px + 9.2, px + TILE_SIZE - 9.2];
    const ventY = py + 8.0;
    for (let v = 0; v < 2; v++) {
      const vx = ventXs[v];
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(vx, ventY, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(vx, ventY, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twin rising cool-white steam vents (primary puffs when operational; secondary plumes culled in lowPerf)
    if (operational) {
      for (let v = 0; v < 2; v++) {
        const vx = ventXs[v];
        const p1 = reducedMotion
          ? (0.28 + v * 0.34) % 1
          : (safeTime * 0.65 + seed * 4.9 + v * 0.48) % 1;
        const drift1 = Math.sin(p1 * 6.28 + seed * 5.2 + v * 2.1) * 2.1;
        const a1 = Math.max(0.12, (1 - p1) * 0.66);
        ctx.fillStyle = `rgba(241, 245, 249, ${a1.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(vx + drift1, ventY - 2.2 - p1 * 9.5, 2.2 + p1 * 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Secondary taller layered cool-white plumes & steam mist glow (culled in lowPerf)
        if (!lowPerf) {
          for (let layer = 0; layer < 2; layer++) {
            const p2 = reducedMotion
              ? (0.55 + v * 0.21 + layer * 0.22) % 1
              : (safeTime * 0.52 + seed * 6.1 + v * 0.45 + layer * 0.36) % 1;
            const drift2 = Math.sin(p2 * 6.28 + seed * 3.7 + v * 1.7 + layer) * 3.2;
            const a2 = Math.max(0.06, (1 - p2) * 0.48);
            ctx.fillStyle =
              layer === 0
                ? `rgba(248, 250, 252, ${a2.toFixed(2)})`
                : `rgba(207, 250, 254, ${a2.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(vx + drift2, ventY - 5.2 - p2 * 13.8, 2.6 + p2 * 3.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  } else if (kind === 'vanometric_cell') {
    const operational = !broken && !solarFlare;
    drawBuildingShadow(ctx, px + 5.5, py + 5.2, TILE_SIZE - 11, TILE_SIZE - 8.0, 6);

    // Crisp radial archotech cyan-gold glow behind obelisk (culled in lowPerf)
    if (operational && !lowPerf) {
      const glowPulse = reducedMotion ? 0.36 : 0.3 + Math.sin(safeTime * 3.2 + seed * 6.28) * 0.08;
      const aGrad = ctx.createRadialGradient(cx, cy - 1.5, 2.0, cx, cy - 1.5, 18.2);
      aGrad.addColorStop(0, `rgba(207, 250, 254, ${(glowPulse * 1.2).toFixed(2)})`);
      aGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(glowPulse * 0.72).toFixed(2)})`);
      aGrad.addColorStop(0.78, `rgba(251, 191, 36, ${(glowPulse * 0.32).toFixed(2)})`);
      aGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aGrad;
      ctx.beginPath();
      ctx.arc(cx, cy - 1.5, 18.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Recessed chamfered titanium & gold archotech pedestal base
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(px + 6.4, py + 24.4, TILE_SIZE - 12.8, 10.6, 3.6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(px + 8.0, py + 25.4, TILE_SIZE - 16.0, 7.6, 2.6);
    ctx.fill();
    // Golden base filigree strips
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(px + 9.4, py + 31.6, TILE_SIZE - 18.8, 1.5);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(px + 10.8, py + 26.2, TILE_SIZE - 21.6, 1.2);

    // Sleek tapered white-gold archotech obelisk spire
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx, py + 3.6);
    ctx.lineTo(cx + 6.8, py + 11.4);
    ctx.lineTo(cx + 8.6, py + 28.4);
    ctx.lineTo(cx - 8.6, py + 28.4);
    ctx.lineTo(cx - 6.8, py + 11.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right shaded pearl facet for 2.5D sculptural depth
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx, py + 4.4);
    ctx.lineTo(cx + 6.3, py + 11.6);
    ctx.lineTo(cx + 8.0, py + 27.8);
    ctx.lineTo(cx, py + 27.8);
    ctx.closePath();
    ctx.fill();

    // Golden archotech trim channels & apex cap
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx - 4.4, py + 27.2);
    ctx.lineTo(cx - 3.4, py + 12.2);
    ctx.lineTo(cx, py + 7.2);
    ctx.lineTo(cx + 3.4, py + 12.2);
    ctx.lineTo(cx + 4.4, py + 27.2);
    ctx.stroke();

    // Central cyan archotech energy core diamond & conduit
    ctx.fillStyle = operational ? '#0284c7' : '#475569';
    ctx.beginPath();
    ctx.moveTo(cx, py + 10.6);
    ctx.lineTo(cx + 3.4, py + 17.6);
    ctx.lineTo(cx, py + 24.6);
    ctx.lineTo(cx - 3.4, py + 17.6);
    ctx.closePath();
    ctx.fill();

    if (operational) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(cx, py + 12.0);
      ctx.lineTo(cx + 2.4, py + 17.6);
      ctx.lineTo(cx, py + 23.2);
      ctx.lineTo(cx - 2.4, py + 17.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#cffafe';
      ctx.beginPath();
      ctx.arc(cx, py + 17.6, 1.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating deterministic geometric ring halo (#38bdf8 / #fbbf24) — culled in lowPerf
    if (operational && !lowPerf) {
      const orbitA = reducedMotion ? 0.35 : safeTime * 1.65 + seed * 6.28;
      const haloY = py + 15.8 + (reducedMotion ? 0 : Math.sin(safeTime * 2.4 + seed * 6.28) * 1.1);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.ellipse(cx, haloY, 13.6, 4.6, -0.24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(cx, haloY, 11.4, 3.8, 0.32, 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting geometric diamond nodes along the cyan-gold halo
      const nx1 = cx + Math.cos(orbitA) * 13.2;
      const ny1 = haloY + Math.sin(orbitA) * 4.3;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(nx1, ny1, 1.55, 0, Math.PI * 2);
      ctx.fill();

      const nx2 = cx + Math.cos(-orbitA + 1.8) * 11.2;
      const ny2 = haloY + Math.sin(-orbitA + 1.8) * 3.7;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(nx2, ny2, 1.45, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // `power_switch`: compact steel breaker housing with heavy industrial lever
    // (emerald #10b981 UP when ON, warm amber #f59e0b DOWN when switchOff === true)
    const isOff = st?.switchOff === true;
    const leverColor = isOff ? '#f59e0b' : '#10b981';
    const leverHighlight = isOff ? '#fbbf24' : '#34d399';
    drawBuildingShadow(ctx, px + 7.2, py + 6.2, TILE_SIZE - 14.4, TILE_SIZE - 9.8, 4);

    // Top & bottom copper power conduit terminal lugs
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx - 2.6, py + 3.2, 5.2, 3.8);
    ctx.fillRect(cx - 2.6, py + TILE_SIZE - 7.0, 5.2, 3.8);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(cx - 1.6, py + 3.4, 3.2, 3.2);
    ctx.fillRect(cx - 1.6, py + TILE_SIZE - 6.8, 3.2, 3.2);

    // Compact bolted steel breaker box
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(px + 7.2, py + 6.4, TILE_SIZE - 14.4, TILE_SIZE - 12.8, 4.0);
    ctx.fill();
    ctx.stroke();

    // Brushed steel front faceplate
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(px + 9.2, py + 8.4, TILE_SIZE - 18.4, TILE_SIZE - 16.8, 2.6);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(px + 9.6, py + 8.4, TILE_SIZE - 19.2, 3.0);

    // Corner faceplate bolts (simplified in lowPerf)
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(px + 11.2, py + 10.4, 0.85, 0, Math.PI * 2);
    ctx.arc(px + TILE_SIZE - 11.2, py + TILE_SIZE - 10.4, 0.85, 0, Math.PI * 2);
    if (!lowPerf) {
      ctx.arc(px + TILE_SIZE - 11.2, py + 10.4, 0.85, 0, Math.PI * 2);
      ctx.arc(px + 11.2, py + TILE_SIZE - 10.4, 0.85, 0, Math.PI * 2);
    }
    ctx.fill();

    // Subtle breaker state radial glow behind indicator (culled in lowPerf)
    if (!solarFlare && !broken && !lowPerf) {
      const sGrad = ctx.createRadialGradient(cx, isOff ? cy + 6.2 : cy - 6.2, 1.0, cx, isOff ? cy + 6.2 : cy - 6.2, 10.5);
      if (isOff) {
        sGrad.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
        sGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      } else {
        sGrad.addColorStop(0, 'rgba(16, 185, 129, 0.42)');
        sGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      }
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(cx, isOff ? cy + 6.2 : cy - 6.2, 10.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Recessed vertical breaker throw channel
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(cx - 2.6, py + 10.8, 5.2, 18.4, 2.0);
    ctx.fill();

    // Breaker polarity indicator LED (top = ON emerald, bottom = OFF amber)
    ctx.fillStyle = isOff ? '#334155' : '#10b981';
    ctx.beginPath();
    ctx.arc(px + 27.2, py + 12.8, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isOff ? '#f59e0b' : '#334155';
    ctx.beginPath();
    ctx.arc(px + 27.2, py + 27.2, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Heavy industrial throw lever: UP when ON (#10b981), DOWN when switchOff === true (#f59e0b)
    const handleY = isOff ? cy + 7.4 : cy - 7.4;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, handleY);
    ctx.stroke();

    // Central steel pivot knuckle
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Insulated industrial T-bar lever grip
    ctx.fillStyle = leverColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(cx - 6.8, handleY - 2.4, 13.6, 4.8, 2.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = leverHighlight;
    ctx.fillRect(cx - 5.2, handleY - 1.5, 10.4, 1.3);
  }

  ctx.restore();
}

// ============================================================================
// Wave 31 Track 5: 2.5D Frontier Life Visuals
// (Prosthetics/Bionics on Colonists, Companion Pets, Tamed Horses & River Craft,
//  Civic & Faith Landmarks — zero RNG calls, 0 NaN, lowPerf culling, deterministic)
// ============================================================================

export type Wave31ImplantTierVisual =
  | 'natural'
  | 'missing'
  | 'peg_leg'
  | 'wooden_hand'
  | 'steel_prosthetic_leg'
  | 'steel_prosthetic_arm'
  | 'bionic_leg'
  | 'bionic_arm'
  | 'bionic_eye'
  | 'neural_ai_chip';

export interface ColonistProstheticsOverlaySpec {
  left_leg?: Wave31ImplantTierVisual;
  right_leg?: Wave31ImplantTierVisual;
  left_arm?: Wave31ImplantTierVisual;
  right_arm?: Wave31ImplantTierVisual;
  eye?: Wave31ImplantTierVisual;
  brain?: Wave31ImplantTierVisual;
}

export type CompanionPetVisualSpecies =
  | 'tracker_dog'
  | 'hauling_husky'
  | 'guard_mastiff'
  | 'hearth_cat';

export const WAVE31_COMPANION_PET_SPECIES: readonly CompanionPetVisualSpecies[] = [
  'tracker_dog',
  'hauling_husky',
  'guard_mastiff',
  'hearth_cat',
] as const;

export type FrontierMountOrVesselKind =
  | 'wild_horse'
  | 'mounted_rider'
  | 'fishing_pier'
  | 'river_skiff'
  | 'viking_longship'
  | 'overland_wagon'
  | 'steam_rover';

export const WAVE31_MOUNT_OR_VESSEL_KINDS: readonly FrontierMountOrVesselKind[] = [
  'wild_horse',
  'mounted_rider',
  'fishing_pier',
  'river_skiff',
  'viking_longship',
  'overland_wagon',
  'steam_rover',
] as const;

export type CivicLandmarkAccentKind =
  | 'frontier_altar'
  | 'singularity_shrine'
  | 'mayor_manor'
  | 'council_hall'
  | 'wedding_pavilion'
  | 'steel_citadel_wall'
  | 'autodoor';

export const WAVE31_CIVIC_LANDMARK_KINDS: readonly CivicLandmarkAccentKind[] = [
  'frontier_altar',
  'singularity_shrine',
  'mayor_manor',
  'council_hall',
  'wedding_pavilion',
  'steel_citadel_wall',
  'autodoor',
] as const;

const WAVE31_COMPANION_PET_SET = new Set<string>(WAVE31_COMPANION_PET_SPECIES);
const WAVE31_CIVIC_LANDMARK_SET = new Set<string>(WAVE31_CIVIC_LANDMARK_KINDS);

function finiteOr(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function deterministicHash2D(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function isActiveVisualImplant(tier: unknown): tier is Wave31ImplantTierVisual {
  return (
    tier === 'peg_leg' ||
    tier === 'wooden_hand' ||
    tier === 'steel_prosthetic_leg' ||
    tier === 'steel_prosthetic_arm' ||
    tier === 'bionic_leg' ||
    tier === 'bionic_arm' ||
    tier === 'bionic_eye' ||
    tier === 'neural_ai_chip'
  );
}

/**
 * Passively extracts installed prosthetics/bionics for a colonist from either
 * pawn-local implant records or colony livingExpansion/bionics state.
 * Returns null when the colonist has no installed prosthetics or bionics.
 */
export function resolveColonistProstheticsOverlay(
  state: GameState,
  pawn: Pawn
): ColonistProstheticsOverlaySpec | null {
  if (!pawn || pawn.faction !== 'colony' || pawn.dead) return null;
  const pawnRec = pawn as unknown as {
    implants?: Record<string, unknown>;
    bionics?: Record<string, unknown>;
  };
  const stateRec = state as unknown as {
    bionics?: { colonists?: Record<string, { implants?: Record<string, unknown> } | Record<string, unknown>> };
    livingExpansion?: {
      bionics?: { colonists?: Record<string, { implants?: Record<string, unknown> } | Record<string, unknown>> };
    };
  };

  const stateEntry =
    stateRec.livingExpansion?.bionics?.colonists?.[pawn.id] ??
    stateRec.bionics?.colonists?.[pawn.id];
  const stateImplants =
    stateEntry && typeof stateEntry === 'object' && 'implants' in stateEntry
      ? (stateEntry as { implants?: Record<string, unknown> }).implants
      : (stateEntry as Record<string, unknown> | undefined);

  const raw = pawnRec.implants ?? pawnRec.bionics ?? stateImplants;
  if (!raw || typeof raw !== 'object') return null;

  const out: ColonistProstheticsOverlaySpec = {};
  let hasAny = false;
  const slots: Array<keyof ColonistProstheticsOverlaySpec> = [
    'left_leg',
    'right_leg',
    'left_arm',
    'right_arm',
    'eye',
    'brain',
  ];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const val = raw[slot];
    if (isActiveVisualImplant(val)) {
      out[slot] = val;
      hasAny = true;
    }
  }
  return hasAny ? out : null;
}

/**
 * Draws crisp 2.5D prosthetic & bionic visual accents on a colonist in local pawn space:
 * - Wooden peg leg / wooden hand (`#78350f` with grain & brass/iron ferrule)
 * - Brushed steel prosthetic leg / arm (`#94a3b8` with dark steel joint rivets)
 * - Glowing cyan bionic leg / arm / eye & neural AI halo (`#38bdf8`, soft aura culled in `lowPerf`)
 */
export function drawColonistProstheticsOverlay(
  ctx: CanvasRenderingContext2D,
  implants: ColonistProstheticsOverlaySpec | null | undefined,
  bob: number,
  time: number,
  lowPerf = false
): void {
  if (!implants) return;
  const safeBob = finiteOr(bob, 0);
  const safeTime = finiteOr(time, 0);

  const hasAny =
    isActiveVisualImplant(implants.left_leg) ||
    isActiveVisualImplant(implants.right_leg) ||
    isActiveVisualImplant(implants.left_arm) ||
    isActiveVisualImplant(implants.right_arm) ||
    isActiveVisualImplant(implants.eye) ||
    isActiveVisualImplant(implants.brain);
  if (!hasAny) return;

  ctx.save();

  const drawLegProsthetic = (side: -1 | 1, tier: Wave31ImplantTierVisual | undefined) => {
    if (!isActiveVisualImplant(tier)) return;
    const lx = side * 3.4;
    const ly = 8.4 + safeBob;

    if (tier === 'peg_leg') {
      // Tapered carved wooden peg leg (#78350f) with iron foot ferrule
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(lx - 1.5, ly - 1.2);
      ctx.lineTo(lx + 1.5, ly - 1.2);
      ctx.lineTo(lx + 0.9, ly + 4.4);
      ctx.lineTo(lx - 0.9, ly + 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Iron cuff & wood highlight
      ctx.fillStyle = '#b45309';
      ctx.fillRect(lx - 0.5, ly - 0.6, 0.9, 3.8);
      ctx.fillStyle = '#475569';
      ctx.fillRect(lx - 1.0, ly + 3.6, 2.0, 1.1);
    } else if (tier === 'steel_prosthetic_leg') {
      // Brushed steel prosthetic leg (#94a3b8) with articulated knee bolt
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.roundRect(lx - 1.6, ly - 1.4, 3.2, 5.6, 0.9);
      ctx.fill();
      ctx.stroke();

      // Steel knee joint & metallic sheen
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(lx - 0.8, ly - 0.8, 1.0, 4.4);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(lx, ly + 1.0, 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else if (tier === 'bionic_leg') {
      // Sleek titanium-and-cyan bionic leg (#38bdf8)
      if (!lowPerf) {
        const pulse = 0.28 + Math.sin(safeTime * 4.2 + side) * 0.08;
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(lx, ly + 1.4, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.roundRect(lx - 1.7, ly - 1.4, 3.4, 5.8, 1.0);
      ctx.fill();
      ctx.stroke();

      // Glowing cyan hydraulic servo strip
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(lx - 0.75, ly - 0.6, 1.5, 4.2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(lx - 0.35, ly + 0.4, 0.7, 2.2);
    }
  };

  const drawArmProsthetic = (side: -1 | 1, tier: Wave31ImplantTierVisual | undefined) => {
    if (!isActiveVisualImplant(tier)) return;
    const ax = side * 7.8;
    const ay = 2.6 + safeBob;

    if (tier === 'wooden_hand') {
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(ax - 1.5, ay - 1.8, 3.0, 4.2, 1.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b45309';
      ctx.fillRect(ax - 0.6, ay - 1.0, 1.0, 2.6);
    } else if (tier === 'steel_prosthetic_arm') {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.roundRect(ax - 1.6, ay - 2.2, 3.2, 5.2, 1.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(ax - 0.8, ay - 1.5, 1.0, 3.8);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(ax, ay + 0.4, 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (tier === 'bionic_arm') {
      if (!lowPerf) {
        const pulse = 0.3 + Math.sin(safeTime * 4.5 + side * 1.4) * 0.08;
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ax, ay + 0.4, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.roundRect(ax - 1.7, ay - 2.2, 3.4, 5.4, 1.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(ax - 0.75, ay - 1.3, 1.5, 3.6);
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(ax, ay + 0.5, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawLegProsthetic(-1, implants.left_leg);
  drawLegProsthetic(1, implants.right_leg);
  drawArmProsthetic(-1, implants.left_arm);
  drawArmProsthetic(1, implants.right_arm);

  // Glowing cyan bionic eye lens (#38bdf8)
  if (implants.eye === 'bionic_eye') {
    const ex = 2.5;
    const ey = -7.2 + safeBob;
    if (!lowPerf) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
      ctx.beginPath();
      ctx.arc(ex, ey, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(ex - 0.25, ey - 0.25, 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Neural AI chip crown halo (#38bdf8) hovering delicately above brow
  if (implants.brain === 'neural_ai_chip') {
    const haloY = -15.6 + safeBob + Math.sin(safeTime * 2.8) * 0.55;
    if (!lowPerf) {
      const hGrad = ctx.createRadialGradient(0, haloY, 1.0, 0, haloY, 9.2);
      hGrad.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
      hGrad.addColorStop(0.6, 'rgba(56, 189, 248, 0.14)');
      hGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = hGrad;
      ctx.beginPath();
      ctx.arc(0, haloY, 9.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.ellipse(0, haloY, 6.4, 2.1, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Orbiting neural telemetry node
    const nodeAngle = safeTime * 2.2;
    const nx = Math.cos(nodeAngle) * 6.4;
    const ny = haloY + Math.sin(nodeAngle) * 2.1;
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(nx, ny, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws crisp deterministic 2.5D companion pet sprites centered at world (x, y):
 * - `tracker_dog`: lean chestnut scent-hound with alert ears, wagging tail & leather collar
 * - `hauling_husky`: thick-coated slate & white Arctic husky with miniature saddle pack & ice-blue eyes
 * - `guard_mastiff`: broad-chested dark umber mastiff with riveted steel guard collar
 * - `hearth_cat`: sleek ginger frontier tabby with upright swaying tail, emerald eyes & brass bell
 */
export function drawCompanionPetSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  species: CompanionPetVisualSpecies,
  time: number,
  lowPerf = false
): void {
  const sx = finiteOr(x, 0);
  const sy = finiteOr(y, 0);
  const safeTime = finiteOr(time, 0);
  const seed = deterministicHash2D(sx * 0.13, sy * 0.17);
  const bob = Math.sin(safeTime * 4.4 + seed * 6.28) * 0.85;
  const tailWag = Math.sin(safeTime * 7.2 + seed * 6.28) * 2.4;

  ctx.save();
  ctx.translate(sx, sy);

  // Soft 2.5D contact shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 6.2, species === 'hearth_cat' ? 6.8 : species === 'guard_mastiff' ? 10.4 : 8.8, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (species === 'tracker_dog') {
    // Wagging lean hound tail
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6.8, 0.2 + bob);
    ctx.quadraticCurveTo(-10.2, -2.4 + bob, -11.4, -5.2 + tailWag * 0.6 + bob);
    ctx.stroke();

    // Paws
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(-4.4, 5.2 + bob * 0.3, 1.8, 1.3, 0, 0, Math.PI * 2);
    ctx.ellipse(3.8, 5.2 - bob * 0.3, 1.8, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lean chestnut hound body
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(-0.6, 1.2 + bob, 7.2, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm tan saddle markings
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(-1.2, 0.4 + bob, 4.4, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Leather tracking collar & brass tag
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(3.4, -1.8 + bob);
    ctx.lineTo(5.6, 1.4 + bob);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(5.4, 1.6 + bob, 1.0, 0, Math.PI * 2);
    ctx.fill();

    // Alert head & elongated tracking snout
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(6.2, -2.6 + bob, 4.1, 3.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.ellipse(9.6, -1.8 + bob, 2.2, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(11.3, -2.0 + bob, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Pointed hound ears & alert eye
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.moveTo(4.2, -5.2 + bob);
    ctx.lineTo(5.8, -8.4 + bob);
    ctx.lineTo(7.1, -5.0 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(7.4, -3.2 + bob, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Subtle scent-trail tracking motes (culled in lowPerf)
    if (!lowPerf) {
      const sp = (safeTime * 0.9 + seed) % 1;
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.45 * (1 - sp)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(12.2 + sp * 4.5, -2.2 - sp * 2.8 + bob, 1.1 + sp * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (species === 'hauling_husky') {
    // Plumed curled Arctic tail
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6.8, -0.4 + bob);
    ctx.quadraticCurveTo(-11.2, -3.6 + bob, -8.8, -6.8 + tailWag * 0.4 + bob);
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-8.2, -2.2 + bob);
    ctx.quadraticCurveTo(-10.6, -4.4 + bob, -8.8, -6.6 + tailWag * 0.4 + bob);
    ctx.stroke();

    // Snow-white paws
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(-4.6, 5.2 + bob * 0.25, 2.0, 1.4, 0, 0, Math.PI * 2);
    ctx.ellipse(4.0, 5.2 - bob * 0.25, 2.0, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Stocky slate-grey & snow-white husky body
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(-0.4, 1.0 + bob, 7.8, 5.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0.6, 2.2 + bob, 5.8, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Miniature timber/leather hauling saddle-pack with brass buckle
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(-4.6, -2.6 + bob, 6.4, 4.4, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-2.0, -1.0 + bob, 1.5, 1.4);

    // Husky head with white facial mask & bright cyan eyes
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(6.4, -2.6 + bob, 4.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(7.6, -1.8 + bob, 2.8, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upright triangular ears
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(4.0, -5.4 + bob);
    ctx.lineTo(5.2, -8.8 + bob);
    ctx.lineTo(6.8, -5.4 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(7.4, -3.1 + bob, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(10.2, -1.8 + bob, 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Subtle crisp frost breath puff (culled in lowPerf)
    if (!lowPerf) {
      const fp = (safeTime * 0.7 + seed * 2.1) % 1;
      ctx.fillStyle = `rgba(224, 242, 254, ${(0.42 * (1 - fp)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(11.4 + fp * 4.2, -2.0 - fp * 2.4 + bob, 1.2 + fp * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (species === 'guard_mastiff') {
    // Broad-shouldered muscular guard mastiff
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7.8, 0.4 + bob * 0.6);
    ctx.lineTo(-11.4, -2.0 + tailWag * 0.35 + bob * 0.6);
    ctx.stroke();

    // Heavy paws
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.ellipse(-5.2, 5.4, 2.3, 1.6, 0, 0, Math.PI * 2);
    ctx.ellipse(4.8, 5.4, 2.3, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Broad umber & brindle torso
    ctx.fillStyle = '#451a03';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0.8 + bob * 0.6, 8.8, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(1.4, 0.2 + bob * 0.6, 5.4, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy spiked steel guard collar (#94a3b8)
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(4.2, -2.8 + bob * 0.6);
    ctx.lineTo(6.4, 2.2 + bob * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(4.8, -1.4 + bob * 0.6, 0.9, 0, Math.PI * 2);
    ctx.arc(5.8, 0.8 + bob * 0.6, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Heavy square mastiff head & muzzle
    ctx.fillStyle = '#451a03';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(4.4, -6.2 + bob * 0.6, 6.8, 6.0, 2.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.roundRect(9.2, -4.0 + bob * 0.6, 2.8, 3.2, 1.0);
    ctx.fill();

    // Amber watchful eye
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(8.4, -4.2 + bob * 0.6, 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Subtle steel collar glint (culled in lowPerf)
    if (!lowPerf) {
      const glint = 0.35 + Math.sin(safeTime * 3.6 + seed * 6.28) * 0.25;
      ctx.fillStyle = `rgba(226, 232, 240, ${glint.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(5.4, -0.2 + bob * 0.6, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // `hearth_cat`: sleek ginger tabby with upright curving tail, emerald eyes & brass bell
    const tailSway = Math.sin(safeTime * 3.4 + seed * 6.28) * 2.1;
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5.0, 0.8 + bob * 0.7);
    ctx.bezierCurveTo(-8.6, -1.6 + bob, -9.0 + tailSway * 0.5, -6.8 + bob, -6.4 + tailSway, -9.2 + bob);
    ctx.stroke();

    // Cream paws
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(-3.2, 4.8, 1.5, 1.1, 0, 0, Math.PI * 2);
    ctx.ellipse(2.8, 4.8, 1.5, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Compact warm ginger body with subtle tabby stripes
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.ellipse(-0.4, 1.6 + bob * 0.7, 5.4, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-2.4, -1.0 + bob * 0.7, 1.1, 3.2);
    ctx.fillRect(-0.2, -1.2 + bob * 0.7, 1.1, 3.4);

    // Cream chest & tiny brass collar bell
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(3.4, 2.0 + bob * 0.7, 2.1, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(4.2, 1.0 + bob * 0.7, 1.05, 0, Math.PI * 2);
    ctx.fill();

    // Round feline head with upright triangular ears & emerald eyes
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(4.6, -2.4 + bob * 0.7, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2.2, -4.6 + bob * 0.7);
    ctx.lineTo(3.0, -7.8 + bob * 0.7);
    ctx.lineTo(4.4, -5.2 + bob * 0.7);
    ctx.moveTo(4.8, -5.2 + bob * 0.7);
    ctx.lineTo(6.4, -7.8 + bob * 0.7);
    ctx.lineTo(7.2, -4.4 + bob * 0.7);
    ctx.fill();

    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(3.8, -2.6 + bob * 0.7, 0.8, 0, Math.PI * 2);
    ctx.arc(6.0, -2.6 + bob * 0.7, 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Cozy hearth warmth mote (culled in lowPerf)
    if (!lowPerf) {
      const hp = (safeTime * 0.6 + seed * 3.1) % 1;
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.38 * (1 - hp)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(4.8 + Math.sin(hp * 6.28) * 1.6, -6.2 - hp * 4.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws crisp deterministic 2.5D frontier mounts, piers, river craft & overland vehicles
 * centered at world (x, y):
 * - `wild_horse`, `mounted_rider`, `fishing_pier`, `river_skiff`,
 *   `viking_longship`, `overland_wagon`, `steam_rover`
 */
export function drawFrontierMountOrVessel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: FrontierMountOrVesselKind,
  time: number,
  lowPerf = false
): void {
  const sx = finiteOr(x, 0);
  const sy = finiteOr(y, 0);
  const safeTime = finiteOr(time, 0);
  const seed = deterministicHash2D(sx * 0.09, sy * 0.11);

  ctx.save();
  ctx.translate(sx, sy);

  if (kind === 'wild_horse' || kind === 'mounted_rider') {
    const stride = Math.sin(safeTime * 5.6 + seed * 6.28) * 2.2;
    const bob = Math.abs(Math.sin(safeTime * 5.6 + seed * 6.28)) * 1.1;

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.beginPath();
    ctx.ellipse(0, 10.6, 14.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swishing dark mane/tail
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11.2, -1.2 - bob);
    ctx.quadraticCurveTo(-15.4, 2.0 - bob, -14.8 + Math.sin(safeTime * 4.0 + seed) * 1.8, 6.8 - bob);
    ctx.stroke();

    // Animated hooves & legs
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7.2, 2.2 - bob);
    ctx.lineTo(-7.8 - stride * 0.7, 9.8);
    ctx.moveTo(-3.6, 2.4 - bob);
    ctx.lineTo(-3.0 + stride * 0.7, 9.8);
    ctx.moveTo(4.2, 2.2 - bob);
    ctx.lineTo(4.8 - stride * 0.7, 9.8);
    ctx.moveTo(7.8, 2.0 - bob);
    ctx.lineTo(8.4 + stride * 0.7, 9.8);
    ctx.stroke();

    // Chestnut horse barrel & neck
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(-0.4, -0.6 - bob, 11.4, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Neck & head
    ctx.beginPath();
    ctx.moveTo(6.4, -4.4 - bob);
    ctx.lineTo(10.8, -11.6 - bob);
    ctx.lineTo(15.6, -9.2 - bob);
    ctx.lineTo(14.2, -6.2 - bob);
    ctx.lineTo(10.2, -5.8 - bob);
    ctx.lineTo(8.8, 1.2 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dark mane ridge & white facial blaze
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(6.6, -4.8 - bob);
    ctx.lineTo(10.4, -11.4 - bob);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(13.6, -9.2 - bob, 1.4, 2.2);

    if (kind === 'mounted_rider') {
      // Stitched leather saddle & brass stirrup
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.roundRect(-4.6, -6.8 - bob, 8.6, 5.2, 1.8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-0.8, -1.6 - bob, 2.0, 2.4);

      // Frontier mounted rider torso, cloak & brimmed hat
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-3.6, -15.4 - bob, 7.6, 9.4, 2.6);
      ctx.fill();
      ctx.stroke();

      // Scarf & rider head
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-3.4, -14.8 - bob, 7.2, 1.8);
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(0.4, -17.6 - bob, 3.0, 0, Math.PI * 2);
      ctx.fill();

      // Frontier brimmed hat
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(0.4, -19.8 - bob, 5.2, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-2.4, -22.2 - bob, 5.6, 2.8, 1.0);
      ctx.fill();

      // Leather reins to horse bit
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(3.4, -11.6 - bob);
      ctx.lineTo(13.8, -7.2 - bob);
      ctx.stroke();
    }

    // Hoof dust motes (culled in lowPerf)
    if (!lowPerf) {
      const dp = (safeTime * 1.1 + seed) % 1;
      ctx.fillStyle = `rgba(214, 211, 209, ${(0.38 * (1 - dp)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-9.2 - dp * 5.2, 9.2 - dp * 2.0, 1.6 + dp * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'fishing_pier') {
    // Water ripples around pilings (secondary rings culled in lowPerf)
    if (!lowPerf) {
      const rp = (safeTime * 0.55 + seed) % 1;
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.42 * (1 - rp)).toFixed(2)})`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(0, 6.2, 14.0 + rp * 6.5, 6.0 + rp * 2.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Submerged timber pilings
    ctx.fillStyle = '#451a03';
    const postXs = [-14, -4.5, 5.0, 14.2];
    for (let i = 0; i < postXs.length; i++) {
      ctx.fillRect(postXs[i] - 1.8, -6.2, 3.6, 17.0);
    }

    // Planked oak pier deck
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-16.5, -8.4, 33.0, 13.6, 2.0);
    ctx.fill();
    ctx.stroke();

    // Wood slat seams
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.9;
    for (let p = -12; p <= 12; p += 4.8) {
      ctx.beginPath();
      ctx.moveTo(p, -8.2);
      ctx.lineTo(p, 5.0);
      ctx.stroke();
    }

    // Mooring bollard & coiled hemp rope
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(-11.5, -2.2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d6d3d1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-11.5, -2.2, 3.5, 0.2, Math.PI * 1.7);
    ctx.stroke();

    // Angled fishing rod & bobbing float
    const bobberY = 8.4 + Math.sin(safeTime * 3.1 + seed * 6.28) * 1.1;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(8.0, -3.0);
    ctx.lineTo(17.6, -11.8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(17.6, -11.8);
    ctx.lineTo(17.8, bobberY);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(17.8, bobberY, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'river_skiff') {
    const waveBob = Math.sin(safeTime * 2.8 + seed * 6.28) * 1.2;
    const oarSweep = Math.sin(safeTime * 3.8 + seed * 6.28) * 2.2;

    // Water wake ring
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 4.2 + waveBob * 0.4, 16.5, 6.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Paired wooden oars
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2.0, -3.4 + waveBob);
    ctx.lineTo(-5.4 + oarSweep, -11.6 + waveBob);
    ctx.moveTo(-2.0, 3.4 + waveBob);
    ctx.lineTo(-5.4 + oarSweep, 11.4 + waveBob);
    ctx.stroke();

    // Clinker timber skiff hull
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(16.0, waveBob);
    ctx.quadraticCurveTo(6.5, -7.2 + waveBob, -14.0, -5.2 + waveBob);
    ctx.lineTo(-15.5, waveBob);
    ctx.lineTo(-14.0, 5.2 + waveBob);
    ctx.quadraticCurveTo(6.5, 7.2 + waveBob, 16.0, waveBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Interior thwarts
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-7.5, -4.0 + waveBob, 3.2, 8.0);
    ctx.fillRect(1.5, -4.4 + waveBob, 3.2, 8.8);

    // Bow amber lantern
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(12.2, waveBob, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (!lowPerf) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.beginPath();
      ctx.arc(12.2, waveBob, 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'viking_longship') {
    const waveBob = Math.sin(safeTime * 2.2 + seed * 6.28) * 1.4;
    const sailBillow = Math.sin(safeTime * 2.6 + seed * 6.28) * 1.4;

    // Foaming longship wake (secondary foam culled in lowPerf)
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(-2.0, 6.2 + waveBob * 0.4, 24.0, 7.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (!lowPerf) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.32)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(-5.0, 6.6 + waveBob * 0.3, 28.0, 8.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sweeping oar bank
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.3;
    for (let o = -10; o <= 8; o += 6) {
      ctx.beginPath();
      ctx.moveTo(o, 4.2 + waveBob);
      ctx.lineTo(o - 3.6, 11.4 + waveBob);
      ctx.stroke();
    }

    // Long curved dark-oak hull with dragon-prow stempost
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(22.0, -7.8 + waveBob);
    ctx.quadraticCurveTo(18.0, 4.8 + waveBob, 11.0, 6.4 + waveBob);
    ctx.lineTo(-14.5, 6.4 + waveBob);
    ctx.quadraticCurveTo(-20.0, 3.2 + waveBob, -21.5, -5.6 + waveBob);
    ctx.quadraticCurveTo(-15.5, 0.4 + waveBob, -12.0, 0.4 + waveBob);
    ctx.lineTo(11.5, 0.4 + waveBob);
    ctx.quadraticCurveTo(16.5, -0.4 + waveBob, 22.0, -7.8 + waveBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Carved dragon-head prow finial
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(22.2, -8.4 + waveBob, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Row of round timber-and-steel gunwale shields
    const shieldXs = [-9, -3, 3, 9];
    for (let i = 0; i < shieldXs.length; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#94a3b8' : '#f59e0b';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(shieldXs[i], 3.2 + waveBob, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Mast & billowed striped linen square sail
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, 1.0 + waveBob);
    ctx.lineTo(0, -18.5 + waveBob);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-9.5, -16.2 + waveBob);
    ctx.lineTo(9.5, -16.2 + waveBob);
    ctx.quadraticCurveTo(11.5 + sailBillow, -9.6 + waveBob, 9.0, -3.2 + waveBob);
    ctx.lineTo(-9.0, -3.2 + waveBob);
    ctx.quadraticCurveTo(-7.0 + sailBillow, -9.6 + waveBob, -9.5, -16.2 + waveBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sky-blue vertical sail stripes (Suite 203 safe: #0284c7)
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-5.6, -15.6 + waveBob, 2.8, 12.0);
    ctx.fillRect(2.8, -15.6 + waveBob, 2.8, 12.0);
  } else if (kind === 'overland_wagon') {
    const jolt = Math.sin(safeTime * 6.0 + seed * 6.28) * 0.65;

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.beginPath();
    ctx.ellipse(0, 10.2, 18.0, 5.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Timber wagon bed
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-14.5, -1.6 + jolt, 29.0, 8.6, 1.8);
    ctx.fill();
    ctx.stroke();

    // Arched white canvas Conestoga prairie canopy
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-13.8, -1.2 + jolt);
    ctx.quadraticCurveTo(-13.0, -14.8 + jolt, 0, -15.4 + jolt);
    ctx.quadraticCurveTo(13.0, -14.8 + jolt, 13.8, -1.2 + jolt);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Canopy hoop ribs
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-5.0, -14.6 + jolt);
    ctx.lineTo(-5.6, -1.4 + jolt);
    ctx.moveTo(5.0, -14.6 + jolt);
    ctx.lineTo(5.6, -1.4 + jolt);
    ctx.stroke();

    // Spoked wooden wheels with iron rims
    const wheelXs = [-9.4, 9.4];
    for (let i = 0; i < wheelXs.length; i++) {
      const wx = wheelXs[i];
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(wx, 6.8, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(wx, 6.8, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Side amber lantern
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(14.8, 0.8 + jolt, 1.7, 0, Math.PI * 2);
    ctx.fill();
    if (!lowPerf) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.beginPath();
      ctx.arc(14.8, 0.8 + jolt, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // `steam_rover`: riveted dark-iron chassis, brass boiler drum, twin wheels & steam puffs
    const rumble = Math.sin(safeTime * 9.5 + seed * 6.28) * 0.55;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 10.4, 18.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Armored chassis
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-15.5, -2.4 + rumble, 31.0, 9.6, 2.6);
    ctx.fill();
    ctx.stroke();

    // Brass steam boiler drum & pressure dial
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-12.2, -10.8 + rumble, 16.4, 9.0, 3.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-4.0, -6.4 + rumble, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Cab & brass chimney stack
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(4.4, -12.6 + rumble, 8.8, 10.6, 2.0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(6.2, -10.6 + rumble, 5.2, 3.6);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10.4, -16.8 + rumble, 3.6, 6.4);

    // Heavy treaded wheels
    const wheelXs = [-10.0, 0.0, 10.0];
    for (let i = 0; i < wheelXs.length; i++) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(wheelXs[i], 6.8, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Warm headlamp
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(15.6, 1.2 + rumble, 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Deterministic rising white steam puffs (secondary plume culled in lowPerf)
    const p1 = (safeTime * 0.85 + seed) % 1;
    ctx.fillStyle = `rgba(241, 245, 249, ${(0.62 * (1 - p1)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-8.6 - p1 * 4.5, -18.2 - p1 * 8.5, 2.0 + p1 * 2.4, 0, Math.PI * 2);
    ctx.fill();

    if (!lowPerf) {
      const p2 = (safeTime * 0.85 + seed + 0.5) % 1;
      ctx.fillStyle = `rgba(248, 250, 252, ${(0.45 * (1 - p2)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-8.2 - p2 * 6.0, -20.0 - p2 * 10.2, 2.4 + p2 * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws crisp deterministic 2.5D civic, faith, and fortification landmark accents
 * anchored at tile top-left pixel (px, py):
 * - `frontier_altar`, `singularity_shrine`, `mayor_manor`, `council_hall`,
 *   `wedding_pavilion`, `steel_citadel_wall`, `autodoor`
 */
export function drawCivicLandmarkAccent(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  kind: CivicLandmarkAccentKind,
  time: number,
  lowPerf = false
): void {
  const sx = finiteOr(px, 0);
  const sy = finiteOr(py, 0);
  const safeTime = finiteOr(time, 0);
  const cx = sx + TILE_SIZE * 0.5;
  const cy = sy + TILE_SIZE * 0.5;
  const seed = deterministicHash2D(sx * 0.07, sy * 0.09);

  ctx.save();

  if (kind === 'frontier_altar') {
    // Stepped carved stone plinth
    drawBuildingShadow(ctx, sx + 4.5, sy + 5.5, TILE_SIZE - 9, TILE_SIZE - 8, 4);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(sx + 4.5, sy + 9.0, TILE_SIZE - 9, TILE_SIZE - 13, 3.0);
    ctx.fill();
    ctx.stroke();

    // Ivory woven altar cloth with gold trim
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sx + 8.0, sy + 11.2, TILE_SIZE - 16, TILE_SIZE - 18);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(sx + 8.0, sy + 11.2, TILE_SIZE - 16, 2.2);
    ctx.fillRect(cx - 1.2, sy + 13.4, 2.4, 14.0);

    // Twin flickering wax candles
    const flicker = Math.sin(safeTime * 7.5 + seed * 6.28) * 0.6;
    const candleXs = [cx - 8.2, cx + 8.2];
    for (let i = 0; i < candleXs.length; i++) {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(candleXs[i] - 1.4, sy + 14.6, 2.8, 6.2);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(candleXs[i], sy + 13.2 + flicker * 0.3, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(candleXs[i], sy + 13.2 + flicker * 0.3, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm candlelight halo (culled in lowPerf)
    if (!lowPerf) {
      const aGrad = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy - 2, 16);
      aGrad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
      aGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = aGrad;
      ctx.beginPath();
      ctx.arc(cx, cy - 2, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'singularity_shrine') {
    drawBuildingShadow(ctx, sx + 5.0, sy + 5.5, TILE_SIZE - 10, TILE_SIZE - 8.5, 5);

    // Obsidian-steel octagonal dais with cyan circuit channels
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(sx + 5.5, sy + 7.0, TILE_SIZE - 11, TILE_SIZE - 11, 5.0);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(sx + 9.0, sy + 10.5, TILE_SIZE - 18, TILE_SIZE - 18);

    // Levitating cyan crystal prism
    const hover = Math.sin(safeTime * 2.8 + seed * 6.28) * 1.4;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(cx, sy + 8.5 + hover);
    ctx.lineTo(cx + 5.8, cy + hover);
    ctx.lineTo(cx, sy + TILE_SIZE - 9.5 + hover);
    ctx.lineTo(cx - 5.8, cy + hover);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(cx, cy + hover, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting telemetry ring & aura (culled in lowPerf)
    if (!lowPerf) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + hover, 13.0, 4.4, -0.28, 0, Math.PI * 2);
      ctx.stroke();
      const ox = cx + Math.cos(safeTime * 2.1 + seed) * 12.6;
      const oy = cy + hover + Math.sin(safeTime * 2.1 + seed) * 4.2;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(ox, oy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'mayor_manor') {
    drawBuildingShadow(ctx, sx + 3.5, sy + 4.5, TILE_SIZE - 7, TILE_SIZE - 6.5, 4);

    // Stone manor facade
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(sx + 4.0, sy + 13.0, TILE_SIZE - 8, TILE_SIZE - 16, 2.2);
    ctx.fill();
    ctx.stroke();

    // Pitched slate gable roof
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx + 2.5, sy + 14.5);
    ctx.lineTo(cx, sy + 3.8);
    ctx.lineTo(sx + TILE_SIZE - 2.5, sy + 14.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden civic finial weathervane
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(cx - 0.8, sy + 1.2, 1.6, 3.4);
    ctx.fillRect(cx - 3.0, sy + 2.0, 6.0, 1.2);

    // Timber double door & twin glowing mullioned windows
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 3.6, sy + 24.0, 7.2, 12.0);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(sx + 7.2, sy + 17.5, 5.4, 5.4);
    ctx.fillRect(sx + TILE_SIZE - 12.6, sy + 17.5, 5.4, 5.4);

    // Twin sky-blue civic banners
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(sx + 5.2, sy + 24.5, 2.6, 8.2);
    ctx.fillRect(sx + TILE_SIZE - 7.8, sy + 24.5, 2.6, 8.2);

    if (!lowPerf) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, sy + 20.5, 13.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'council_hall') {
    drawBuildingShadow(ctx, sx + 3.5, sy + 4.5, TILE_SIZE - 7, TILE_SIZE - 6.5, 4);

    // Colonnaded limestone facade
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.fillRect(sx + 4.5, sy + 12.5, TILE_SIZE - 9, TILE_SIZE - 16);
    ctx.strokeRect(sx + 4.5, sy + 12.5, TILE_SIZE - 9, TILE_SIZE - 16);

    // Classical triangular pediment with golden scales emblem
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(sx + 3.0, sy + 13.0);
    ctx.lineTo(cx, sy + 4.0);
    ctx.lineTo(sx + TILE_SIZE - 3.0, sy + 13.0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, sy + 9.2, 2.0, 0, Math.PI * 2);
    ctx.fill();

    // Four classical stone columns & oak entry
    ctx.fillStyle = '#f8fafc';
    const colXs = [sx + 7.2, sx + 13.2, sx + TILE_SIZE - 15.8, sx + TILE_SIZE - 9.8];
    for (let i = 0; i < colXs.length; i++) {
      ctx.fillRect(colXs[i], sy + 14.0, 2.6, 20.0);
    }
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 3.4, sy + 22.0, 6.8, 12.5);

    // Flanking bronze braziers
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(sx + 6.5, sy + 33.0, 1.8, 0, Math.PI * 2);
    ctx.arc(sx + TILE_SIZE - 6.5, sy + 33.0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (!lowPerf) {
      const em = 0.32 + Math.sin(safeTime * 6.2 + seed * 6.28) * 0.12;
      ctx.fillStyle = `rgba(251, 191, 36, ${em.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx + 6.5, sy + 32.5, 4.6, 0, Math.PI * 2);
      ctx.arc(sx + TILE_SIZE - 6.5, sy + 32.5, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'wedding_pavilion') {
    drawBuildingShadow(ctx, sx + 4.5, sy + 5.5, TILE_SIZE - 9, TILE_SIZE - 8, 5);

    // Circular white-timber floral gazebo base & golden aisle runner
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy + 2.0, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(cx - 2.6, cy - 10.5, 5.2, 24.5);

    // Curved white lattice arch with emerald vine garland & peach-gold blossoms
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy - 1.0, 11.2, Math.PI, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy - 1.0, 11.2, Math.PI + 0.15, Math.PI * 2 - 0.15);
    ctx.stroke();

    const flowerAngles = [Math.PI + 0.4, Math.PI + 1.0, Math.PI + 1.57, Math.PI + 2.15, Math.PI + 2.75];
    for (let i = 0; i < flowerAngles.length; i++) {
      const a = flowerAngles[i];
      ctx.fillStyle = i % 2 === 0 ? '#fbbf24' : '#fdba74';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 11.2, cy - 1.0 + Math.sin(a) * 11.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting blossom petals (culled in lowPerf)
    if (!lowPerf) {
      const pp = (safeTime * 0.45 + seed) % 1;
      ctx.fillStyle = `rgba(253, 186, 116, ${(0.72 * (1 - pp)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx - 6.0 + pp * 12.0, cy - 8.0 + pp * 14.0, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'steel_citadel_wall') {
    // Heavy sloped reinforced steel citadel parapet with crenellations
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(sx + 2.0, sy + 2.5, TILE_SIZE - 4, TILE_SIZE - 5, 2.0);
    ctx.fill();
    ctx.stroke();

    // Raised armored bevel plate
    ctx.fillStyle = '#64748b';
    ctx.fillRect(sx + 4.5, sy + 5.0, TILE_SIZE - 9, TILE_SIZE - 10);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(sx + 4.5, sy + 5.0, TILE_SIZE - 9, 4.0);

    // Top crenellated merlons & central recessed firing embrasure
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(sx + 4.5, sy + 2.5, 7.5, 4.0);
    ctx.fillRect(cx - 3.75, sy + 2.5, 7.5, 4.0);
    ctx.fillRect(sx + TILE_SIZE - 12.0, sy + 2.5, 7.5, 4.0);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 4.5, cy - 1.5, 9.0, 3.4);

    // Corner armor rivets (culled in lowPerf)
    if (!lowPerf) {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(sx + 7.5, sy + 11.5, 1.0, 0, Math.PI * 2);
      ctx.arc(sx + TILE_SIZE - 7.5, sy + 11.5, 1.0, 0, Math.PI * 2);
      ctx.arc(sx + 7.5, sy + TILE_SIZE - 8.5, 1.0, 0, Math.PI * 2);
      ctx.arc(sx + TILE_SIZE - 7.5, sy + TILE_SIZE - 8.5, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // `autodoor`: pneumatic split steel sliding door with optical sensor LED
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(sx + 3.0, sy + 4.0, TILE_SIZE - 6, TILE_SIZE - 8, 2.6);
    ctx.fill();
    ctx.stroke();

    // Brushed steel split sliding leaves
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(sx + 6.0, sy + 8.0, cx - sx - 7.0, TILE_SIZE - 16);
    ctx.fillRect(cx + 1.0, sy + 8.0, cx - sx - 7.0, TILE_SIZE - 16);

    // Central amber hazard seam strip
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(cx - 1.0, sy + 8.0, 2.0, TILE_SIZE - 16);

    // Optical motion sensor housing & emerald/cyan LED
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 4.5, sy + 4.8, 9.0, 3.2);
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(cx - 1.6, sy + 6.4, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx + 1.8, sy + 6.4, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Subtle optical scan beam (culled in lowPerf)
    if (!lowPerf) {
      const scanA = 0.22 + Math.sin(safeTime * 4.0 + seed * 6.28) * 0.08;
      ctx.strokeStyle = `rgba(56, 189, 248, ${scanA.toFixed(2)})`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(cx, sy + 8.0);
      ctx.lineTo(cx, sy + TILE_SIZE - 6.0);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Passive live rendering hook for active Wave 31 companion pets in colony state.
 * Draws nothing on an empty colony/depot map.
 */
export function drawLiveCompanionPets(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean
): void {
  const rec = state as unknown as {
    companionPets?: Array<Record<string, unknown>>;
    mayorPetsCiv?: { pets?: Array<Record<string, unknown>> };
    livingExpansion?: { mayorPetsCiv?: { pets?: Array<Record<string, unknown>> } };
  };
  const pets =
    rec.livingExpansion?.mayorPetsCiv?.pets ??
    rec.mayorPetsCiv?.pets ??
    rec.companionPets;
  if (!Array.isArray(pets) || pets.length === 0) return;

  const limit = Math.min(pets.length, lowPerf ? 6 : 12);
  let drawn = 0;
  for (let i = 0; i < pets.length && drawn < limit; i++) {
    const pet = pets[i];
    if (!pet || pet.alive === false || pet.dead === true) continue;
    const sp = pet.species;
    if (typeof sp !== 'string' || !WAVE31_COMPANION_PET_SET.has(sp)) continue;

    // Resolve pet world position from explicit tile coords or bonded owner colonist
    let tx = typeof pet.x === 'number' && Number.isFinite(pet.x) ? pet.x : NaN;
    let ty = typeof pet.y === 'number' && Number.isFinite(pet.y) ? pet.y : NaN;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
      const ownerId = typeof pet.bondedColonistId === 'string' ? pet.bondedColonistId : null;
      const owner = ownerId
        ? state.pawns.find((p) => p.id === ownerId && !p.dead && !p.awayOnExpeditionId)
        : state.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId);
      if (!owner) continue;
      tx = owner.x + 0.65 + (i % 3) * 0.25;
      ty = owner.y + 0.35;
    }
    if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
    drawCompanionPetSprite(
      ctx,
      tx * TILE_SIZE,
      ty * TILE_SIZE,
      sp as CompanionPetVisualSpecies,
      animTime,
      lowPerf
    );
    drawn++;
  }
}

/**
 * Passive live rendering hook for active Wave 31 horses, fishing piers, and transport vehicles.
 * Draws nothing on an empty colony/depot map.
 */
export function drawLiveMountsAndVessels(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean
): void {
  const rec = state as unknown as {
    frontierTransport?: {
      horses?: Array<Record<string, unknown>>;
      piers?: Array<Record<string, unknown>>;
      fleet?: { vehicles?: Array<Record<string, unknown>> };
    };
    livingExpansion?: {
      frontierTransport?: {
        horses?: Array<Record<string, unknown>>;
        piers?: Array<Record<string, unknown>>;
        fleet?: { vehicles?: Array<Record<string, unknown>> };
      };
    };
  };
  const ft = rec.livingExpansion?.frontierTransport ?? rec.frontierTransport;
  if (!ft || typeof ft !== 'object') return;

  // 1. Fishing piers
  if (Array.isArray(ft.piers)) {
    const cap = Math.min(ft.piers.length, lowPerf ? 4 : 8);
    for (let i = 0; i < cap; i++) {
      const pier = ft.piers[i];
      if (!pier) continue;
      const tx = typeof pier.x === 'number' && Number.isFinite(pier.x) ? pier.x : NaN;
      const ty = typeof pier.y === 'number' && Number.isFinite(pier.y) ? pier.y : NaN;
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
      if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
      drawFrontierMountOrVessel(ctx, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 'fishing_pier', animTime, lowPerf);
    }
  }

  // 2. Wild & tamed/mounted horses
  if (Array.isArray(ft.horses)) {
    const cap = Math.min(ft.horses.length, lowPerf ? 5 : 10);
    for (let i = 0; i < cap; i++) {
      const horse = ft.horses[i];
      if (!horse || horse.alive === false) continue;
      const riderId = typeof horse.riderColonistId === 'string' ? horse.riderColonistId : null;
      let tx = typeof horse.x === 'number' && Number.isFinite(horse.x) ? horse.x : NaN;
      let ty = typeof horse.y === 'number' && Number.isFinite(horse.y) ? horse.y : NaN;
      if ((!Number.isFinite(tx) || !Number.isFinite(ty)) && riderId) {
        const rider = state.pawns.find((p) => p.id === riderId && !p.dead && !p.awayOnExpeditionId);
        if (rider) {
          tx = rider.x;
          ty = rider.y;
        }
      }
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
      if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
      const kind: FrontierMountOrVesselKind = riderId ? 'mounted_rider' : 'wild_horse';
      drawFrontierMountOrVessel(ctx, tx * TILE_SIZE, ty * TILE_SIZE, kind, animTime, lowPerf);
    }
  }

  // 3. Moored/parked transport vehicles (skiff, longship, wagon, steam rover)
  const vehicles = ft.fleet?.vehicles;
  if (Array.isArray(vehicles)) {
    const cap = Math.min(vehicles.length, lowPerf ? 4 : 8);
    for (let i = 0; i < cap; i++) {
      const v = vehicles[i];
      if (!v || v.inTransit === true) continue;
      const tx = typeof v.x === 'number' && Number.isFinite(v.x) ? v.x : NaN;
      const ty = typeof v.y === 'number' && Number.isFinite(v.y) ? v.y : NaN;
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
      if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
      const mode = String(v.modeId ?? v.kind ?? '');
      const kind: FrontierMountOrVesselKind | null =
        mode === 'river_skiff' || mode === 'skiff'
          ? 'river_skiff'
          : mode === 'viking_longship' || mode === 'longship'
            ? 'viking_longship'
            : mode === 'overland_wagon' || mode === 'wagon' || mode === 'stagecoach'
              ? 'overland_wagon'
              : mode === 'steam_rover' || mode === 'steam_truck'
                ? 'steam_rover'
                : null;
      if (!kind) continue;
      drawFrontierMountOrVessel(ctx, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, kind, animTime, lowPerf);
    }
  }
}

/**
 * Passive live rendering hook for active Wave 31 civic, faith & citadel landmarks.
 * Draws nothing on an empty colony/depot map.
 */
export function drawLiveCivicLandmarks(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean
): void {
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(state.height - 1, Math.ceil(maxY));
  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(state.width - 1, Math.ceil(maxX));

  for (let ty = y0; ty <= y1; ty++) {
    const row = state.tiles[ty];
    if (!row) continue;
    for (let tx = x0; tx <= x1; tx++) {
      const st = row[tx]?.structure;
      if (!st) continue;
      const stType = st.type as string;
      if (stType !== 'autodoor' && WAVE31_CIVIC_LANDMARK_SET.has(stType)) {
        drawCivicLandmarkAccent(
          ctx,
          tx * TILE_SIZE,
          ty * TILE_SIZE,
          stType as CivicLandmarkAccentKind,
          animTime,
          lowPerf
        );
      }
    }
  }

  // Also passively render built landmarks recorded in livingExpansion.mayorPetsCiv.landmarks if they carry tile coordinates
  const rec = state as unknown as {
    mayorPetsCiv?: { landmarks?: Array<Record<string, unknown>> };
    livingExpansion?: { mayorPetsCiv?: { landmarks?: Array<Record<string, unknown>> } };
  };
  const landmarks = rec.livingExpansion?.mayorPetsCiv?.landmarks ?? rec.mayorPetsCiv?.landmarks;
  if (!Array.isArray(landmarks) || landmarks.length === 0) return;
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    if (!lm || lm.built === false) continue;
    const kind = lm.id ?? lm.kind;
    if (typeof kind !== 'string' || !WAVE31_CIVIC_LANDMARK_SET.has(kind)) continue;
    const tx = typeof lm.x === 'number' && Number.isFinite(lm.x) ? lm.x : NaN;
    const ty = typeof lm.y === 'number' && Number.isFinite(lm.y) ? lm.y : NaN;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
    if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
    drawCivicLandmarkAccent(ctx, tx * TILE_SIZE, ty * TILE_SIZE, kind as CivicLandmarkAccentKind, animTime, lowPerf);
  }
}

// ============================================================================
// WAVE 34 TRACK 2: 2.5D Power Armor, Shield Belt Domes, Forbidden Lab Marvels
// & Exiled Nemesis Rival Crests
// (100% deterministic, zero PRNG calls, NaN-safe, lowPerf-culled, Suite-203-safe)
// ============================================================================

export const WAVE34_POWER_ARMOR_TIERS = ['flak', 'recon', 'marine', 'cataphract'] as const;
export type PowerArmorVisualTier = (typeof WAVE34_POWER_ARMOR_TIERS)[number];

export interface ColonistPowerArmorOverlaySpec {
  tier: PowerArmorVisualTier | null;
  shieldPct: number;
}

export const WAVE34_FORBIDDEN_LAB_INVENTION_IDS = [
  'self_heating_moss_lantern',
  'singing_windmill',
  'clockwork_scarecrow',
  'bioluminescent_frontier_ale',
  'magnetic_ore_sifter',
  'neural_dream_loom',
] as const;
export type ForbiddenLabMarvelId = (typeof WAVE34_FORBIDDEN_LAB_INVENTION_IDS)[number];

function normalizePowerArmorTier(raw: unknown): PowerArmorVisualTier | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'cataphract' || v === 'cataphract_armor' || v === 'cataphract_helmet') return 'cataphract';
  if (v === 'marine' || v === 'marine_armor' || v === 'marine_helmet') return 'marine';
  if (v === 'recon' || v === 'recon_armor' || v === 'recon_helmet') return 'recon';
  if (v === 'flak' || v === 'flak_vest' || v === 'flak_jacket' || v === 'flak_helmet' || v === 'cloth_flak') {
    return 'flak';
  }
  return null;
}

function normalizeShieldPct(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return raw > 1 ? Math.min(1, raw / 100) : Math.min(1, raw);
}

/**
 * Passively inspects a colonist and state armor/shield-belt loadout for Wave 34 visual rendering.
 * Returns null when unequipped so standard colonists incur zero extra draw calls.
 */
export function resolveColonistPowerArmorOverlay(
  state: GameState,
  pawn: Pawn
): ColonistPowerArmorOverlaySpec | null {
  if (!pawn || pawn.faction !== 'colony' || pawn.dead) return null;

  const pawnRec = pawn as unknown as {
    powerArmorTier?: unknown;
    armorTier?: unknown;
    armor?: { id?: unknown; progressionTier?: unknown; tier?: unknown } | string | null;
    shieldBeltPct?: unknown;
    shieldBeltHp?: unknown;
    shieldBelt?: { energy?: unknown; maxEnergy?: unknown; broken?: unknown } | null;
  };

  type RawArmorLoadout = {
    armor?: { id?: unknown; progressionTier?: unknown } | null;
    helmet?: { id?: unknown; progressionTier?: unknown } | null;
    shieldBelt?: { energy?: unknown; maxEnergy?: unknown; broken?: unknown } | null;
  };

  const stateRec = state as unknown as {
    rimworldArmory?: {
      colonistLoadouts?: Record<string, RawArmorLoadout>;
      loadouts?: Record<string, RawArmorLoadout>;
    };
    weaponsArmor?: {
      colonistLoadouts?: Record<string, RawArmorLoadout>;
      loadouts?: Record<string, RawArmorLoadout>;
    };
    livingExpansion?: {
      rimworldArmory?: {
        colonistLoadouts?: Record<string, RawArmorLoadout>;
        loadouts?: Record<string, RawArmorLoadout>;
      };
      weaponsArmor?: {
        colonistLoadouts?: Record<string, RawArmorLoadout>;
        loadouts?: Record<string, RawArmorLoadout>;
      };
      rimworldWeaponsArmor?: {
        colonistLoadouts?: Record<string, RawArmorLoadout>;
        loadouts?: Record<string, RawArmorLoadout>;
      };
    };
  };

  const loadout =
    stateRec.rimworldArmory?.colonistLoadouts?.[pawn.id] ??
    stateRec.rimworldArmory?.loadouts?.[pawn.id] ??
    stateRec.livingExpansion?.rimworldArmory?.colonistLoadouts?.[pawn.id] ??
    stateRec.livingExpansion?.weaponsArmor?.colonistLoadouts?.[pawn.id] ??
    stateRec.livingExpansion?.weaponsArmor?.loadouts?.[pawn.id] ??
    stateRec.livingExpansion?.rimworldWeaponsArmor?.colonistLoadouts?.[pawn.id] ??
    stateRec.livingExpansion?.rimworldWeaponsArmor?.loadouts?.[pawn.id] ??
    stateRec.weaponsArmor?.colonistLoadouts?.[pawn.id] ??
    stateRec.weaponsArmor?.loadouts?.[pawn.id];

  let tier: PowerArmorVisualTier | null =
    normalizePowerArmorTier(pawnRec.powerArmorTier) ??
    normalizePowerArmorTier(pawnRec.armorTier) ??
    (typeof pawnRec.armor === 'string'
      ? normalizePowerArmorTier(pawnRec.armor)
      : pawnRec.armor && typeof pawnRec.armor === 'object'
        ? normalizePowerArmorTier(pawnRec.armor.progressionTier) ??
          normalizePowerArmorTier(pawnRec.armor.tier) ??
          normalizePowerArmorTier(pawnRec.armor.id)
        : null);

  if (!tier && loadout) {
    tier =
      normalizePowerArmorTier(loadout.armor?.progressionTier) ??
      normalizePowerArmorTier(loadout.armor?.id) ??
      normalizePowerArmorTier(loadout.helmet?.progressionTier) ??
      normalizePowerArmorTier(loadout.helmet?.id);
  }

  let shieldPct = normalizeShieldPct(pawnRec.shieldBeltPct);
  if (shieldPct <= 0 && typeof pawnRec.shieldBeltHp === 'number' && Number.isFinite(pawnRec.shieldBeltHp) && pawnRec.shieldBeltHp > 0) {
    shieldPct = Math.min(1, pawnRec.shieldBeltHp / 90);
  }
  const beltObj = pawnRec.shieldBelt ?? loadout?.shieldBelt ?? null;
  if (shieldPct <= 0 && beltObj && typeof beltObj === 'object' && beltObj.broken !== true) {
    const energy = typeof beltObj.energy === 'number' && Number.isFinite(beltObj.energy) ? beltObj.energy : 0;
    const maxEnergy =
      typeof beltObj.maxEnergy === 'number' && Number.isFinite(beltObj.maxEnergy) && beltObj.maxEnergy > 0
        ? beltObj.maxEnergy
        : 90;
    if (energy > 0) {
      shieldPct = Math.min(1, energy / maxEnergy);
    }
  }

  if (!tier && shieldPct <= 0) return null;
  return { tier, shieldPct };
}

/**
 * Draws 2.5D Power Armor shoulder pauldrons & visors (`flak`, `recon`, `marine`, `cataphract`)
 * plus a translucent glowing cyan Shield Belt dome (`#38bdf8`) when `shieldPct > 0`.
 * Operates in local pawn coordinates (same coordinate frame as `drawColonistHelmet`).
 */
export function drawColonistPowerArmorOverlay(
  ctx: CanvasRenderingContext2D,
  tier: PowerArmorVisualTier | null | undefined,
  shieldPct: number,
  bob: number,
  time: number,
  lowPerf = false
): void {
  const normalizedTier = normalizePowerArmorTier(tier);
  const clampedShield = normalizeShieldPct(shieldPct);
  if (!normalizedTier && clampedShield <= 0) return;

  const safeBob = finiteOr(bob, 0);
  const safeTime = finiteOr(time, 0);

  ctx.save();

  if (normalizedTier === 'flak') {
    // Rugged ballistic shoulder pads & tactical goggle visor
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.05;
    // Left & right riveted shoulder pauldrons
    ctx.beginPath();
    ctx.roundRect(-10.2, -1.8 + safeBob, 4.4, 5.2, 1.8);
    ctx.roundRect(5.8, -1.8 + safeBob, 4.4, 5.2, 1.8);
    ctx.fill();
    ctx.stroke();

    // Pauldron top bevel highlight & rivets
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-9.2, -1.0 + safeBob, 2.6, 1.4);
    ctx.fillRect(6.6, -1.0 + safeBob, 2.6, 1.4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-8.4, 1.6 + safeBob, 1.1, 1.1);
    ctx.fillRect(7.3, 1.6 + safeBob, 1.1, 1.1);

    // Ballistic amber goggle visor
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-6.4, -11.4 + safeBob, 12.8, 3.3, 1.2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-5.1, -10.6 + safeBob, 4.4, 1.7);
    ctx.fillRect(0.7, -10.6 + safeBob, 4.4, 1.7);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-4.6, -10.4 + safeBob, 1.4, 0.7);
    ctx.fillRect(1.2, -10.4 + safeBob, 1.4, 0.7);
  } else if (normalizedTier === 'recon') {
    // Sleek matte-titanium contoured pauldrons with teal trim & cyan HUD visor
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    // Swept aerodynamic left pauldron
    ctx.beginPath();
    ctx.moveTo(-5.8, -2.4 + safeBob);
    ctx.lineTo(-11.4, -1.2 + safeBob);
    ctx.lineTo(-10.6, 3.6 + safeBob);
    ctx.lineTo(-5.8, 2.8 + safeBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Swept aerodynamic right pauldron
    ctx.beginPath();
    ctx.moveTo(5.8, -2.4 + safeBob);
    ctx.lineTo(11.4, -1.2 + safeBob);
    ctx.lineTo(10.6, 3.6 + safeBob);
    ctx.lineTo(5.8, 2.8 + safeBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Titanium sheen & teal tactical stripe
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-10.0, -1.2 + safeBob, 3.6, 1.2);
    ctx.fillRect(6.4, -1.2 + safeBob, 3.6, 1.2);
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(-9.6, 1.4 + safeBob, 3.2, 1.1);
    ctx.fillRect(6.4, 1.4 + safeBob, 3.2, 1.1);

    // Narrow wrapped cyan HUD recon visor
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-7.2, -11.6 + safeBob, 14.4, 3.6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.roundRect(-6.0, -10.8 + safeBob, 12.0, 2.0, 0.9);
    ctx.fill();
    ctx.fillStyle = '#ecfeff';
    ctx.fillRect(-4.6, -10.5 + safeBob, 3.4, 0.7);
  } else if (normalizedTier === 'marine') {
    // Heavy cobalt-steel layered rounded power-armor pauldrons & sealed blue visor
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    // Left & right rounded heavy pauldrons
    ctx.beginPath();
    ctx.ellipse(-8.6, 0.6 + safeBob, 3.8, 4.4, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(8.6, 0.6 + safeBob, 3.8, 4.4, 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Raised cobalt bevels & armored gorget collar
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath();
    ctx.ellipse(-8.9, -0.9 + safeBob, 2.2, 1.5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(8.9, -0.9 + safeBob, 2.2, 1.5, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(-6.2, -2.5 + safeBob, 12.4, 2.6, 1.1);
    ctx.fill();
    ctx.stroke();

    // Sealed power-helm visor with bright azure specular streak
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-7.8, -12.4 + safeBob, 15.6, 4.8, 2.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(-6.4, -11.3 + safeBob, 12.8, 2.6, 1.1);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-5.0, -10.9 + safeBob, 4.2, 0.9);
  } else if (normalizedTier === 'cataphract') {
    // Massive siege-grade gilded pauldrons, armored gorget, chest core & T-visor
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.35;
    // Heavy tiered shoulder pauldrons
    ctx.beginPath();
    ctx.roundRect(-13.2, -3.4 + safeBob, 6.2, 7.8, 2.6);
    ctx.roundRect(7.0, -3.4 + safeBob, 6.2, 7.8, 2.6);
    ctx.fill();
    ctx.stroke();

    // Gilded siege trim & crown rivets
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-12.4, -2.6 + safeBob, 4.6, 6.2, 2.0);
    ctx.roundRect(7.8, -2.6 + safeBob, 4.6, 6.2, 2.0);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.fillRect(-11.2, -1.8 + safeBob, 2.2, 1.3);
    ctx.fillRect(9.0, -1.8 + safeBob, 2.2, 1.3);

    // High armored gorget collar & glowing chest reactor core
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.roundRect(-7.2, -3.2 + safeBob, 14.4, 3.2, 1.3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 2.6 + safeBob, 1.85, 0, Math.PI * 2);
    ctx.fill();

    // Cataphract armored helm brow & glowing cyan T-visor
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(-8.2, -13.2 + safeBob, 16.4, 5.4, 2.2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-6.2, -11.4 + safeBob, 12.4, 1.9);
    ctx.fillRect(-1.3, -11.4 + safeBob, 2.6, 3.3);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-4.8, -11.1 + safeBob, 3.2, 0.7);
  }

  // Translucent glowing cyan Shield Belt dome (#38bdf8) when shieldPct > 0
  if (clampedShield > 0) {
    const domeCenterY = -1.2 + safeBob;
    const domeRadius = 15.6;

    // Waist emitter buckle
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-3.0, 6.0 + safeBob, 6.0, 2.6, 0.9);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 7.3 + safeBob, 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Translucent cyan energy dome fill
    const baseFillAlpha = 0.09 + clampedShield * 0.13;
    ctx.fillStyle = `rgba(56, 189, 248, ${baseFillAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, domeCenterY, domeRadius, 0, Math.PI * 2);
    ctx.fill();

    // Crisp #38bdf8 shield rim
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.35 + clampedShield * 0.55;
    ctx.beginPath();
    ctx.arc(0, domeCenterY, domeRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Specular energy sheen arc on upper-left dome
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(0, domeCenterY, domeRadius - 2.1, Math.PI * 1.12, Math.PI * 1.46);
    ctx.stroke();

    // Pulsing outer ripple & radial shield aura (culled cleanly in lowPerf)
    if (!lowPerf) {
      const ripplePhase = (safeTime * 0.95) % 1;
      const rippleR = domeRadius + 0.6 + ripplePhase * 3.4;
      const rippleAlpha = (1 - ripplePhase) * (0.22 + clampedShield * 0.25);
      if (rippleAlpha > 0.02) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${rippleAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(0, domeCenterY, rippleR, 0, Math.PI * 2);
        ctx.stroke();
      }

      const auraPulse = 0.14 + Math.sin(safeTime * 4.0) * 0.05;
      const auraGrad = ctx.createRadialGradient(0, domeCenterY, domeRadius * 0.55, 0, domeCenterY, domeRadius + 3.2);
      auraGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      auraGrad.addColorStop(0.75, `rgba(56, 189, 248, ${auraPulse.toFixed(3)})`);
      auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, domeCenterY, domeRadius + 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws crisp 2.5D procedural sprites for all 6 Forbidden Lab Marvels:
 * `self_heating_moss_lantern`, `singing_windmill`, `clockwork_scarecrow`,
 * `bioluminescent_frontier_ale`, `magnetic_ore_sifter`, `neural_dream_loom`.
 * Centered at `(px, py)` in world pixels. Ambient halos/particles cull cleanly in `lowPerf`.
 */
export function drawForbiddenLabMarvelSprite(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  inventionId: ForbiddenLabMarvelId,
  time: number,
  lowPerf = false
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = finiteOr(time, 0);

  ctx.save();
  ctx.translate(px, py);

  // Soft 2.5D ground contact shadow
  ctx.fillStyle = 'rgba(11, 17, 20, 0.30)';
  ctx.beginPath();
  ctx.ellipse(0, 12.5, 13.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (inventionId === 'self_heating_moss_lantern') {
    // Ambient bioluminescent emerald-amber glow (culled in lowPerf)
    if (!lowPerf) {
      const pulse = 0.28 + Math.sin(safeTime * 3.1) * 0.08;
      const glow = ctx.createRadialGradient(0, -1, 2, 0, -1, 21);
      glow.addColorStop(0, `rgba(52, 211, 153, ${pulse.toFixed(3)})`);
      glow.addColorStop(0.6, `rgba(251, 191, 36, ${(pulse * 0.55).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -1, 21, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wrought-iron pedestal base
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-8.5, 6.5, 17.0, 5.8, 2.0);
    ctx.fill();
    ctx.stroke();

    // Bell-jar glass housing
    ctx.fillStyle = 'rgba(167, 243, 208, 0.26)';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-7.4, -10.2, 14.8, 17.2, 6.2);
    ctx.fill();
    ctx.stroke();

    // Lush glowing emerald moss mounds inside jar
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(-2.6, 2.6, 4.4, 0, Math.PI * 2);
    ctx.arc(2.8, 2.8, 4.1, 0, Math.PI * 2);
    ctx.arc(0, -0.8, 4.8, 0, Math.PI * 2);
    ctx.fill();

    // Warm self-heating amber core & emerald highlights
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(-1.6, -1.6, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0.4, 0.8, 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Brass lantern dome cap & ring handle
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-6.8, -13.0, 13.6, 3.6, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -14.8, 2.2, 0, Math.PI * 2);
    ctx.stroke();

    // Floating warm spore motes (culled in lowPerf)
    if (!lowPerf) {
      for (let i = 0; i < 3; i++) {
        const phase = (safeTime * 0.7 + i * 0.33) % 1;
        const mx = Math.sin(safeTime * 2.1 + i * 2.2) * 5.2;
        const my = -4 - phase * 12;
        ctx.fillStyle = i % 2 === 0 ? '#a7f3d0' : '#fde047';
        ctx.beginPath();
        ctx.arc(mx, my, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (inventionId === 'singing_windmill') {
    // Tapered stone-and-timber windmill tower
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-6.2, -10.5);
    ctx.lineTo(6.2, -10.5);
    ctx.lineTo(9.2, 11.8);
    ctx.lineTo(-9.2, 11.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stone foundation collar & brass acoustic chime pipes
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-8.6, 7.2, 17.2, 4.4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-5.2, -2.5, 1.6, 7.2);
    ctx.fillRect(-2.4, -4.0, 1.6, 8.7);
    ctx.fillRect(0.8, -3.2, 1.6, 7.9);
    ctx.fillRect(3.6, -1.8, 1.6, 6.5);

    // Conical copper roof cap
    ctx.fillStyle = '#0d9488';
    ctx.strokeStyle = '#134e4a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -17.5);
    ctx.lineTo(7.4, -10.2);
    ctx.lineTo(-7.4, -10.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rotating 4-blade acoustic sails
    const spin = safeTime * 2.1;
    ctx.save();
    ctx.translate(0, -9.2);
    ctx.rotate(spin);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -13.5);
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.roundRect(0.8, -13.0, 3.8, 9.6, 1.0);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floating golden acoustic sound-wave arcs (culled in lowPerf)
    if (!lowPerf) {
      for (let i = 0; i < 2; i++) {
        const wave = (safeTime * 1.1 + i * 0.5) % 1;
        const r = 9.5 + wave * 9.5;
        const a = (1 - wave) * 0.55;
        ctx.strokeStyle = `rgba(251, 191, 36, ${a.toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, -9.2, r, -0.55, 0.55);
        ctx.stroke();
      }
    }
  } else if (inventionId === 'clockwork_scarecrow') {
    const sway = Math.sin(safeTime * 2.8) * 0.08;
    ctx.save();
    ctx.rotate(sway);

    // Timber mounting post
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.15;
    ctx.fillRect(-2.0, -6.5, 4.0, 18.8);
    ctx.strokeRect(-2.0, -6.5, 4.0, 18.8);

    // Articulated crossbar arms
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-13.5, -4.6, 27.0, 2.8);
    ctx.strokeRect(-13.5, -4.6, 27.0, 2.8);

    // Patched burlap coat torso
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#451a03';
    ctx.beginPath();
    ctx.roundRect(-6.8, -5.8, 13.6, 12.6, 2.4);
    ctx.fill();
    ctx.stroke();

    // Rotating interlocked brass chest cogwheel
    const gearAngle = safeTime * 2.6;
    ctx.save();
    ctx.translate(0, 0.4);
    ctx.rotate(gearAngle);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    for (let t = 0; t < 6; t++) {
      const a = (t * Math.PI) / 3;
      ctx.fillRect(Math.cos(a) * 3.2 - 0.8, Math.sin(a) * 3.2 - 0.8, 1.6, 1.6);
    }
    ctx.restore();

    // Burlap head & glowing brass clockwork eyes
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(0, -10.4, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-2.4, -11.2, 1.5, 1.5);
    ctx.fillRect(0.9, -11.2, 1.5, 1.5);

    // Wide-brimmed weathered frontier hat
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#292524';
    ctx.beginPath();
    ctx.ellipse(0, -14.0, 9.2, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4.8, -14.2);
    ctx.lineTo(0, -20.0);
    ctx.lineTo(4.8, -14.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Ticking brass glint sparkles (culled in lowPerf)
    if (!lowPerf) {
      const glint = 0.45 + Math.sin(safeTime * 6.0) * 0.4;
      ctx.fillStyle = `rgba(253, 224, 71, ${glint.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(9.8, -6.5, 1.7, 0, Math.PI * 2);
      ctx.arc(-9.8, -6.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (inventionId === 'bioluminescent_frontier_ale') {
    // Soft bioluminescent cyan-lime fermentation glow (culled in lowPerf)
    if (!lowPerf) {
      const glow = ctx.createRadialGradient(-2, 0, 2, -2, 0, 19);
      glow.addColorStop(0, 'rgba(34, 211, 238, 0.30)');
      glow.addColorStop(0.65, 'rgba(163, 230, 53, 0.16)');
      glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(-2, 0, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    // Oak fermentation barrel cask
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-10.2, -7.2, 15.6, 18.4, 4.4);
    ctx.fill();
    ctx.stroke();

    // Iron barrel hoops
    ctx.fillStyle = '#475569';
    ctx.fillRect(-10.2, -3.4, 15.6, 2.0);
    ctx.fillRect(-10.2, 5.2, 15.6, 2.0);

    // Glowing cyan-lime sight glass on cask front
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-5.0, -1.6, 5.2, 7.2, 1.8);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(-4.1, 0.2, 3.4, 4.6);
    ctx.fillStyle = '#a3e635';
    ctx.fillRect(-4.1, -0.6, 3.4, 1.4);

    // Curved copper condenser coil on top
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-2.4, -7.2);
    ctx.bezierCurveTo(-2.4, -14.8, 6.6, -14.8, 6.6, -5.6);
    ctx.stroke();

    // Frosted glowing frontier ale mug beside tap
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(6.4, 3.2, 5.6, 7.6, 1.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(7.3, 5.0, 3.8, 4.8);
    ctx.fillStyle = '#ecfccb';
    ctx.fillRect(7.0, 3.4, 4.4, 1.9);

    // Rising glowing fermentation bubbles (culled in lowPerf)
    if (!lowPerf) {
      for (let i = 0; i < 3; i++) {
        const bp = (safeTime * 0.9 + i * 0.34) % 1;
        const bx = 8.4 + Math.sin(safeTime * 3.0 + i * 2.0) * 2.2;
        const by = 2.2 - bp * 11.0;
        ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#bef264';
        ctx.beginPath();
        ctx.arc(bx, by, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (inventionId === 'magnetic_ore_sifter') {
    const jitter = Math.sin(safeTime * 14.0) * 0.55;

    // Iron-framed vibrating sluice hopper
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(-11.4 + jitter, 2.2, 22.8, 9.2, 2.2);
    ctx.fill();
    ctx.stroke();

    // Sorted metallic ore nuggets in catch tray
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(-5.2 + jitter, 6.4, 2.4, 0, Math.PI * 2);
    ctx.arc(0.4 + jitter, 7.0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(5.4 + jitter, 6.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Arched horseshoe electromagnet coil
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(0, -4.5, 7.8, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Copper-wound pole terminals
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.0;
    ctx.fillRect(-10.2, -5.0, 4.8, 5.2);
    ctx.strokeRect(-10.2, -5.0, 4.8, 5.2);
    ctx.fillRect(5.4, -5.0, 4.8, 5.2);
    ctx.strokeRect(5.4, -5.0, 4.8, 5.2);

    // Energized cyan magnetic tips
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-9.6, -0.4, 3.6, 1.8);
    ctx.fillRect(6.0, -0.4, 3.6, 1.8);

    // Animated cyan magnetic flux arcs (culled in lowPerf)
    if (!lowPerf) {
      const fluxPulse = 0.45 + Math.sin(safeTime * 5.2) * 0.35;
      ctx.strokeStyle = `rgba(56, 189, 248, ${fluxPulse.toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-7.8, 1.4);
      ctx.quadraticCurveTo(0, -3.2 + Math.sin(safeTime * 6.0) * 1.8, 7.8, 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7.8, 1.4);
      ctx.quadraticCurveTo(0, 4.8 - Math.sin(safeTime * 6.0) * 1.5, 7.8, 1.4);
      ctx.stroke();
    }
  } else if (inventionId === 'neural_dream_loom') {
    // Soft violet-cyan psychic halo (culled in lowPerf)
    if (!lowPerf) {
      const pulse = 0.24 + Math.sin(safeTime * 2.9) * 0.08;
      const halo = ctx.createRadialGradient(0, -2, 2, 0, -2, 20);
      halo.addColorStop(0, `rgba(139, 92, 246, ${pulse.toFixed(3)})`);
      halo.addColorStop(0.65, `rgba(56, 189, 248, ${(pulse * 0.55).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -2, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    // Carved mahogany vertical loom posts & crossbeams
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-10.5, -13.0, 3.0, 24.5);
    ctx.strokeRect(-10.5, -13.0, 3.0, 24.5);
    ctx.fillRect(7.5, -13.0, 3.0, 24.5);
    ctx.strokeRect(7.5, -13.0, 3.0, 24.5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-11.4, -14.2, 22.8, 2.8);
    ctx.strokeRect(-11.4, -14.2, 22.8, 2.8);
    ctx.fillRect(-11.4, 8.8, 22.8, 2.8);
    ctx.strokeRect(-11.4, 8.8, 22.8, 2.8);

    // Shimmering violet & cyan psychic warp threads
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = i % 2 === 0 ? '#a78bfa' : '#38bdf8';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(i * 2.8, -11.4);
      ctx.lineTo(i * 2.8, 8.8);
      ctx.stroke();
    }

    // Floating crystalline shuttle gliding deterministically across warp threads
    const shuttleX = Math.sin(safeTime * 2.4) * 6.2;
    ctx.fillStyle = '#8b5cf6';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(shuttleX - 4.2, -2.0);
    ctx.lineTo(shuttleX, -4.4);
    ctx.lineTo(shuttleX + 4.2, -2.0);
    ctx.lineTo(shuttleX, 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Drifting dream-thread sparkles (culled in lowPerf)
    if (!lowPerf) {
      for (let i = 0; i < 3; i++) {
        const sp = (safeTime * 0.8 + i * 0.33) % 1;
        const sx = Math.cos(safeTime * 2.2 + i * 2.1) * 7.5;
        const sy = 4.0 - sp * 16.0;
        ctx.fillStyle = i % 2 === 0 ? '#c4b5fd' : '#7dd3fc';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

/**
 * Draws a crisp 2.5D floating Exiled Nemesis Rival Crest badge for returning bionic nemesis leaders.
 * Uses obsidian-steel, ember-crimson, gilded spikes, and a glowing bionic cyan ocular core.
 * Pulsing outer threat aura is culled cleanly in `lowPerf`.
 */
export function drawNemesisRivalBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  lowPerf = false
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = finiteOr(time, 0);
  const hoverY = Math.sin(safeTime * 3.6) * 1.4;

  ctx.save();
  ctx.translate(x, y + hoverY);

  // Pulsing ember-cyan rival threat aura (culled in lowPerf)
  if (!lowPerf) {
    const pulse = 0.24 + Math.sin(safeTime * 4.8) * 0.09;
    const aura = ctx.createRadialGradient(0, 0, 3.0, 0, 0, 14.5);
    aura.addColorStop(0, `rgba(249, 115, 22, ${pulse.toFixed(3)})`);
    aura.addColorStop(0.65, `rgba(56, 189, 248, ${(pulse * 0.55).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spiked iron crown fins behind crest
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-7.2, -3.5);
  ctx.lineTo(-9.6, -9.2);
  ctx.lineTo(-3.6, -6.2);
  ctx.lineTo(0, -10.8);
  ctx.lineTo(3.6, -6.2);
  ctx.lineTo(9.6, -9.2);
  ctx.lineTo(7.2, -3.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sharp obsidian-steel diamond shield crest
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(0, -7.8);
  ctx.lineTo(8.2, -1.6);
  ctx.lineTo(5.6, 6.4);
  ctx.lineTo(0, 9.8);
  ctx.lineTo(-5.6, 6.4);
  ctx.lineTo(-8.2, -1.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Scarred burnt-ember crossed rival blades inside crest (Suite 203 color-safe: #b91c1c / #f97316)
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.4, -3.4);
  ctx.lineTo(4.4, 4.6);
  ctx.moveTo(4.4, -3.4);
  ctx.lineTo(-4.4, 4.6);
  ctx.stroke();

  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-3.8, -2.8);
  ctx.lineTo(3.8, 4.0);
  ctx.moveTo(3.8, -2.8);
  ctx.lineTo(-3.8, 4.0);
  ctx.stroke();

  // Central glowing bionic cyan ocular diamond
  ctx.fillStyle = '#38bdf8';
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, -2.8);
  ctx.lineTo(2.8, 0.4);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-2.8, 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// WAVE 36 TRACK 2: 2.5D RimWorld Structures, Furniture, Temperature & Recreation
// (100% deterministic, zero PRNG calls, NaN-safe, lowPerf-culled, Suite-203-safe)
// ============================================================================

export const WAVE36_STRUCT_TEMP_IDS = [
  'autodoor',
  'bridge',
  'roof_column',
  'fence',
  'double_bed',
  'royal_bed',
  'hospital_bed',
  'vitals_monitor',
  'dresser',
  'end_table',
  'vent',
  'passive_cooler',
  'chess_table',
  'billiards_table',
] as const;

export type Wave36StructTempId = (typeof WAVE36_STRUCT_TEMP_IDS)[number];

const WAVE36_STRUCT_TEMP_SET: ReadonlySet<string> = new Set(WAVE36_STRUCT_TEMP_IDS);

export function isWave36StructTempType(type: string | null | undefined): type is Wave36StructTempId {
  return typeof type === 'string' && WAVE36_STRUCT_TEMP_SET.has(type);
}

export interface Wave36StructTempDrawOptions {
  powered?: boolean;
  isOpen?: boolean;
  fuelWood?: number;
  comfortLinked?: boolean;
  quality?: string;
  time?: number;
  lowPerf?: boolean;
  reducedMotion?: boolean;
  tileX?: number;
  tileY?: number;
}

/**
 * Draws a crisp 2.5D RimWorld Structures, Furniture, Temperature & Recreation sprite
 * at top-left pixel coordinates `(px, py)` for a single `TILE_SIZE` tile.
 * Strictly deterministic (time + tileHash), NaN-safe, lowPerf-culled, and Suite-203 color-safe.
 */
export function drawWave36StructTempSprite(
  ctx: CanvasRenderingContext2D,
  kind: Wave36StructTempId,
  px: number,
  py: number,
  opts?: Wave36StructTempDrawOptions
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const powered = opts?.powered ?? true;
  const isOpen = opts?.isOpen ?? (kind === 'vent');
  const fuelWood = Math.max(0, finiteOr(opts?.fuelWood ?? 50, 50));
  const comfortLinked = opts?.comfortLinked ?? true;
  const tx = finiteOr(opts?.tileX ?? Math.round(px / TILE_SIZE), 0);
  const ty = finiteOr(opts?.tileY ?? Math.round(py / TILE_SIZE), 0);
  const seed = tileHash(tx, ty);

  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;

  ctx.save();

  switch (kind) {
    case 'autodoor': {
      // Heavy brushed-steel armored door frame with 2.5D top header lintel
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(px + 3, py + TILE_SIZE - 5, TILE_SIZE - 6, 4);

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 3.5, TILE_SIZE - 5, TILE_SIZE - 7, 2.5);
      ctx.fill();
      ctx.stroke();

      // 2.5D top lintel bevel
      ctx.fillStyle = '#475569';
      ctx.fillRect(px + 4, py + 4.5, TILE_SIZE - 8, 4.5);

      // Pneumatic split steel sliding leaves (part smoothly when open)
      const slideGap = isOpen ? 5.5 : 0.8;
      const leafW = Math.max(4, (TILE_SIZE - 12) * 0.5 - slideGap);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 5.5, py + 9.5, leafW, TILE_SIZE - 15);
      ctx.fillRect(px + TILE_SIZE - 5.5 - leafW, py + 9.5, leafW, TILE_SIZE - 15);

      // Brushed specular highlight ribs on leaves
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(px + 6.5, py + 11, Math.max(1.5, leafW - 2), 2);
      ctx.fillRect(px + TILE_SIZE - 4.5 - leafW, py + 11, Math.max(1.5, leafW - 2), 2);

      // Sensor housing on top lintel
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 5, py + 5.2, 10, 3.2);

      if (powered) {
        // Powered: glowing cyan optical LED + subtle status pip + optical scan beam
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(cx - 1.8, py + 6.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx + 2.0, py + 6.8, 1.1, 0, Math.PI * 2);
        ctx.fill();

        // Subtle energized center seam
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 0.7, py + 9.5, 1.4, TILE_SIZE - 15);

        if (!lowPerf) {
          const scanA = 0.24 + Math.sin(animT * 4.2 + seed * 6.28) * 0.1;
          ctx.strokeStyle = `rgba(34, 211, 238, ${scanA.toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, py + 9.0);
          ctx.lineTo(cx, py + TILE_SIZE - 5.5);
          ctx.stroke();
        }
      } else {
        // Blackout: dim sensor + prominent amber manual release latch across center seam
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(cx - 1.8, py + 6.8, 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx + 2.0, py + 6.8, 1.2, 0, Math.PI * 2);
        ctx.fill();

        // Heavy amber manual fallback latch bar & pull handle
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.roundRect(cx - 5.2, cy - 2.2, 10.4, 5.4, 1.4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 3.2, cy - 0.8, 6.4, 2.2);
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(cx, cy + 0.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bridge': {
      // Wooden river-crossing bridge: pilings, weathered oak deck planks, log side rails
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.fillRect(px + 2, py + TILE_SIZE - 4, TILE_SIZE - 4, 3.5);

      // Underwater/ground support pilings
      ctx.fillStyle = '#451a03';
      ctx.fillRect(px + 4, py + TILE_SIZE - 7, 4.5, 6);
      ctx.fillRect(px + TILE_SIZE - 8.5, py + TILE_SIZE - 7, 4.5, 6);

      // Parallel weathered timber deck planks
      const plankColors = ['#a16207', '#92400e', '#b45309', '#92400e', '#a16207'];
      const plankW = (TILE_SIZE - 4) / plankColors.length;
      for (let i = 0; i < plankColors.length; i++) {
        const shadeIdx = (i + Math.floor(seed * 5)) % plankColors.length;
        ctx.fillStyle = plankColors[shadeIdx];
        ctx.fillRect(px + 2 + i * plankW, py + 6, plankW - 1.0, TILE_SIZE - 13);
        ctx.fillStyle = '#451a03';
        ctx.fillRect(px + 2 + (i + 1) * plankW - 1.0, py + 6, 1.0, TILE_SIZE - 13);
      }

      // Upper & lower log side rails with highlight bevel
      ctx.fillStyle = '#713f12';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.0;
      ctx.fillRect(px + 1.5, py + 4, TILE_SIZE - 3, 4.2);
      ctx.strokeRect(px + 1.5, py + 4, TILE_SIZE - 3, 4.2);
      ctx.fillRect(px + 1.5, py + TILE_SIZE - 9.5, TILE_SIZE - 3, 4.2);
      ctx.strokeRect(px + 1.5, py + TILE_SIZE - 9.5, TILE_SIZE - 3, 4.2);

      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(px + 2.5, py + 4.8, TILE_SIZE - 5, 1.2);
      ctx.fillRect(px + 2.5, py + TILE_SIZE - 8.7, TILE_SIZE - 5, 1.2);

      // Iron bolt rivets
      ctx.fillStyle = '#64748b';
      for (const bx of [px + 6, cx, px + TILE_SIZE - 6]) {
        ctx.beginPath();
        ctx.arc(bx, py + 6.1, 1.0, 0, Math.PI * 2);
        ctx.arc(bx, py + TILE_SIZE - 7.4, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'roof_column': {
      // Stone roof-support column: elliptical contact shadow, stepped plinth, fluted shaft, capital cornice
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.beginPath();
      ctx.ellipse(cx + 1.5, py + TILE_SIZE - 5.5, 11.5, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stepped stone plinth base
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(cx - 10, py + TILE_SIZE - 12, 20, 7, 1.8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 8.5, py + TILE_SIZE - 13.5, 17, 2.5);

      // Tall 2.5D fluted limestone shaft
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.fillRect(cx - 6.5, py + 9.5, 13, TILE_SIZE - 22.5);
      ctx.strokeRect(cx - 6.5, py + 9.5, 13, TILE_SIZE - 22.5);

      // Right-side 2.5D shadow facet + vertical flute grooves
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx + 1.5, py + 10, 4.5, TILE_SIZE - 23.5);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx - 3.2, py + 10.5);
      ctx.lineTo(cx - 3.2, py + TILE_SIZE - 13.5);
      ctx.moveTo(cx, py + 10.5);
      ctx.lineTo(cx, py + TILE_SIZE - 13.5);
      ctx.moveTo(cx + 3.2, py + 10.5);
      ctx.lineTo(cx + 3.2, py + TILE_SIZE - 13.5);
      ctx.stroke();

      // Flared stone capital cornice
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(cx - 10.5, py + 4.5, 21, 5.5, 1.6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(cx - 9, py + 5.5, 18, 1.6);
      break;
    }

    case 'fence': {
      // Livestock split-rail wooden pen fence
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.fillRect(px + 3, py + TILE_SIZE - 8, TILE_SIZE - 6, 3.2);

      // Dual horizontal split rails
      ctx.fillStyle = '#a16207';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.9;
      ctx.fillRect(px + 2, py + 14.5, TILE_SIZE - 4, 3.4);
      ctx.strokeRect(px + 2, py + 14.5, TILE_SIZE - 4, 3.4);

      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 2, py + 23.5, TILE_SIZE - 4, 3.4);
      ctx.strokeRect(px + 2, py + 23.5, TILE_SIZE - 4, 3.4);

      // Diagonal livestock brace
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(px + 7.5, py + 25.5);
      ctx.lineTo(cx, py + 15.8);
      ctx.stroke();

      // Three sturdy vertical split-timber posts with chamfered top caps
      for (const postX of [px + 5, cx - 2.2, px + TILE_SIZE - 9.4]) {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.roundRect(postX, py + 9.5, 4.4, TILE_SIZE - 17, 1.2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#b45309';
        ctx.fillRect(postX + 0.8, py + 10.2, 2.8, 2.2);

        // Iron nail heads
        ctx.fillStyle = '#64748b';
        ctx.fillRect(postX + 1.6, py + 15.6, 1.2, 1.2);
        ctx.fillRect(postX + 1.6, py + 24.6, 1.2, 1.2);
      }
      break;
    }

    case 'double_bed': {
      // Wide walnut double bed with dual pillows and quilted slate-blue blanket
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + TILE_SIZE - 6.5, TILE_SIZE - 8, 4.5, 2);
      ctx.fill();

      // Timber bedframe & headboard
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 9, 2.5);
      ctx.fill();
      ctx.stroke();

      // Raised paneled headboard trim
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 4.5, py + 5, TILE_SIZE - 9, 5);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(px + 5.5, py + 5.6, TILE_SIZE - 11, 1.6);

      // Linen top sheet
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(px + 5.5, py + 10.5, TILE_SIZE - 11, TILE_SIZE - 18.5);

      // Dual fluffy pillows side-by-side
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(px + 6.8, py + 11.2, 12.2, 6.2, 2.2);
      ctx.roundRect(cx + 1.0, py + 11.2, 12.2, 6.2, 2.2);
      ctx.fill();
      ctx.stroke();

      // Cozy quilted blanket
      ctx.fillStyle = '#0369a1';
      ctx.beginPath();
      ctx.roundRect(px + 5.5, py + 19, TILE_SIZE - 11, 13.5, 1.5);
      ctx.fill();

      // Blanket fold highlight & quilt seam
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(px + 5.5, py + 19, TILE_SIZE - 11, 2.8);
      ctx.strokeStyle = '#075985';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(cx, py + 22);
      ctx.lineTo(cx, py + 32);
      ctx.stroke();
      break;
    }

    case 'royal_bed': {
      // Gilded royal bed: gold-leaf posts, crown crest, royal burgundy velvet & silk pillows
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.roundRect(px + 3.5, py + TILE_SIZE - 6.5, TILE_SIZE - 7, 4.8, 2);
      ctx.fill();

      // Carved mahogany & gilded frame
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 9, 2.8);
      ctx.fill();
      ctx.stroke();

      // Tall gilded headboard with crown crest
      ctx.fillStyle = '#b45309';
      ctx.fillRect(px + 4.5, py + 5.2, TILE_SIZE - 9, 5.2);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(cx - 5, py + 8.8);
      ctx.lineTo(cx - 3.6, py + 5.4);
      ctx.lineTo(cx - 1.5, py + 7.2);
      ctx.lineTo(cx, py + 4.6);
      ctx.lineTo(cx + 1.5, py + 7.2);
      ctx.lineTo(cx + 3.6, py + 5.4);
      ctx.lineTo(cx + 5, py + 8.8);
      ctx.closePath();
      ctx.fill();

      // Silk cream under-sheet & dual pillows
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + 5.5, py + 10.8, TILE_SIZE - 11, TILE_SIZE - 19);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(px + 6.8, py + 11.4, 12.2, 6.2, 2.2);
      ctx.roundRect(cx + 1.0, py + 11.4, 12.2, 6.2, 2.2);
      ctx.fill();
      ctx.stroke();

      // Royal burgundy velvet bedspread (Suite 203 color-safe: #881337 / #9f1239)
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.roundRect(px + 5.5, py + 19, TILE_SIZE - 11, 13.5, 1.6);
      ctx.fill();

      ctx.fillStyle = '#9f1239';
      ctx.fillRect(px + 6.5, py + 21.5, TILE_SIZE - 13, 9.5);

      // Gold-braid trim along velvet fold
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 5.5, py + 19, TILE_SIZE - 11, 2.2);

      // Four gilded corner finials
      ctx.fillStyle = '#fde047';
      for (const [fx, fy] of [
        [px + 4.5, py + 5.5],
        [px + TILE_SIZE - 4.5, py + 5.5],
        [px + 4.5, py + TILE_SIZE - 6.5],
        [px + TILE_SIZE - 4.5, py + TILE_SIZE - 6.5],
      ]) {
        ctx.beginPath();
        ctx.arc(fx, fy, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle gilded shimmer sparkle (culled in lowPerf)
      if (!lowPerf) {
        const spark = 0.35 + Math.sin(animT * 3.4 + seed * 6.28) * 0.25;
        ctx.strokeStyle = `rgba(253, 224, 71, ${spark.toFixed(3)})`;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(cx - 2.6, py + 5.0);
        ctx.lineTo(cx + 2.6, py + 5.0);
        ctx.moveTo(cx, py + 2.6);
        ctx.lineTo(cx, py + 7.4);
        ctx.stroke();
      }
      break;
    }

    case 'hospital_bed': {
      // Clinical steel hospital bed with side rails, sterile sky-blue sheet & medical cross
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + TILE_SIZE - 6, TILE_SIZE - 10, 4, 2);
      ctx.fill();

      // Caster wheels
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 6, py + TILE_SIZE - 7, 3, 3.2);
      ctx.fillRect(px + TILE_SIZE - 9, py + TILE_SIZE - 7, 3, 3.2);

      // Brushed-steel chassis
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 5.5, py + 4.5, TILE_SIZE - 11, TILE_SIZE - 10, 2.4);
      ctx.fill();
      ctx.stroke();

      // Sterile white mattress & pillow
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 8, py + 8, TILE_SIZE - 16, TILE_SIZE - 16.5);
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(px + 10.5, py + 9.2, TILE_SIZE - 21, 5.8, 2);
      ctx.fill();
      ctx.stroke();

      // Sterile sky-blue clinical blanket
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(px + 8, py + 17.5, TILE_SIZE - 16, 13.5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 8, py + 17.5, TILE_SIZE - 16, 2.0);

      // Tubular steel side guard rails
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px + 6.5, py + 12);
      ctx.lineTo(px + 6.5, py + 29);
      ctx.moveTo(px + TILE_SIZE - 6.5, py + 12);
      ctx.lineTo(px + TILE_SIZE - 6.5, py + 29);
      ctx.stroke();

      // Clinical cross emblem (#b91c1c, Suite 203 color-safe)
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(cx - 1.2, py + 21.8, 2.4, 6.4);
      ctx.fillRect(cx - 3.2, py + 23.8, 6.4, 2.4);
      break;
    }

    case 'vitals_monitor': {
      // Wheeled medical vitals monitor with live animated ECG pulse wave (powered) or amber standby (blackout)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 6, 10, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wheeled steel stand & pedestal
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cx - 7, py + TILE_SIZE - 10, 14, 3.2);
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 7.5, py + TILE_SIZE - 7.5, 2.8, 2.6);
      ctx.fillRect(cx + 4.7, py + TILE_SIZE - 7.5, 2.8, 2.6);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(cx - 2.2, py + 22, 4.4, 9);

      // Clinical monitor bezel housing
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 6.5, py + 6.5, TILE_SIZE - 13, 17, 2.6);
      ctx.fill();
      ctx.stroke();

      // Recessed CRT/LCD screen
      const scrX = px + 9;
      const scrY = py + 9;
      const scrW = TILE_SIZE - 18;
      const scrH = 11.5;
      ctx.fillStyle = powered ? '#042f2e' : '#1e293b';
      ctx.fillRect(scrX, scrY, scrW, scrH);

      if (powered) {
        // Animated ECG P-QRS-T heartbeat pulse wave
        const phase = (animT * 1.8 + seed) % 1;
        const beatX = scrX + 3 + phase * (scrW - 6);
        const midY = scrY + scrH * 0.58;

        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(scrX + 1.2, midY);
        ctx.lineTo(Math.max(scrX + 1.5, beatX - 3.6), midY);
        ctx.lineTo(Math.max(scrX + 2.0, beatX - 2.2), midY + 1.5);
        ctx.lineTo(beatX, midY - 4.4);
        ctx.lineTo(Math.min(scrX + scrW - 1.5, beatX + 1.8), midY + 2.6);
        ctx.lineTo(Math.min(scrX + scrW - 1.2, beatX + 3.4), midY);
        ctx.lineTo(scrX + scrW - 1.2, midY);
        ctx.stroke();

        // Glowing leading pulse dot + cyan SpO2 readout bar
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(beatX, midY - 4.4, 1.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(scrX + 1.5, scrY + 1.3, 6.5, 1.4);

        if (!lowPerf) {
          const glowA = 0.16 + Math.sin(animT * 5.0 + seed * 6.28) * 0.06;
          ctx.fillStyle = `rgba(34, 197, 94, ${glowA.toFixed(3)})`;
          ctx.fillRect(scrX - 1, scrY - 1, scrW + 2, scrH + 2);
        }
      } else {
        // Blackout: flat muted line + amber standby LED
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(scrX + 1.5, scrY + scrH * 0.55);
        ctx.lineTo(scrX + scrW - 1.5, scrY + scrH * 0.55);
        ctx.stroke();

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(scrX + scrW - 2.5, scrY + 2.2, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'dresser': {
      // Hardwood chest of drawers with brass pulls + comfort shimmer
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(px + 5, py + TILE_SIZE - 6.5, TILE_SIZE - 10, 4);

      // Main cabinet body
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 5.5, py + 7, TILE_SIZE - 11, TILE_SIZE - 13, 2.0);
      ctx.fill();
      ctx.stroke();

      // 2.5D beveled top surface
      ctx.fillStyle = '#b45309';
      ctx.fillRect(px + 6.2, py + 7.8, TILE_SIZE - 12.4, 4.6);

      // 3 stacked drawer fronts with brass pulls
      for (let d = 0; d < 3; d++) {
        const dy = py + 14.0 + d * 6.2;
        ctx.fillStyle = '#92400e';
        ctx.fillRect(px + 7.5, dy, TILE_SIZE - 15, 4.8);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 5.5, dy + 1.8, 3.0, 1.2);
        ctx.fillRect(cx + 2.5, dy + 1.8, 3.0, 1.2);
      }

      // Comfort-link shimmer halo (culled in lowPerf)
      if (comfortLinked && !lowPerf) {
        const shim = 0.24 + Math.sin(animT * 3.1 + seed * 6.28) * 0.12;
        ctx.strokeStyle = `rgba(253, 224, 71, ${shim.toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(cx, py + 10, 10.5, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.fillStyle = `rgba(253, 224, 71, ${(shim + 0.14).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx - 5.5, py + 4.8 + Math.sin(animT * 2.5 + seed) * 1.0, 1.2, 0, Math.PI * 2);
        ctx.arc(cx + 6.0, py + 5.2 + Math.cos(animT * 2.7 + seed) * 1.0, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'end_table': {
      // Compact bedside nightstand with brass knob, lamp & comfort shimmer
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 7.5, 10.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Nightstand body
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(cx - 9.5, py + 12, 19, 19.5, 2.0);
      ctx.fill();
      ctx.stroke();

      // Beveled tabletop
      ctx.fillStyle = '#a16207';
      ctx.fillRect(cx - 8.6, py + 12.8, 17.2, 5.2);

      // Single front drawer + brass knob
      ctx.fillStyle = '#92400e';
      ctx.fillRect(cx - 7.2, py + 19.8, 14.4, 7.6);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, py + 23.6, 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Ceramic bedside lamp cup + warm flame/bulb
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(cx - 2.2, py + 10.2, 4.4, 3.8);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, py + 9.2, 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Warm comfort shimmer (culled in lowPerf)
      if (comfortLinked && !lowPerf) {
        const shim = 0.24 + Math.sin(animT * 3.5 + seed * 6.28) * 0.1;
        const halo = ctx.createRadialGradient(cx, py + 9.5, 1.5, cx, py + 9.5, 10.5);
        halo.addColorStop(0, `rgba(251, 191, 36, ${shim.toFixed(3)})`);
        halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, py + 9.5, 10.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'vent': {
      // Galvanized steel HVAC wall/room louver grille (open airflow vs closed damper)
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 7, TILE_SIZE - 10, TILE_SIZE - 14, 2.2);
      ctx.fill();
      ctx.stroke();

      // Recessed dark duct cavity
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 8, py + 10, TILE_SIZE - 16, TILE_SIZE - 20);

      // Corner rivets
      ctx.fillStyle = '#94a3b8';
      for (const [rx, ry] of [
        [px + 6.8, py + 8.8],
        [px + TILE_SIZE - 6.8, py + 8.8],
        [px + 6.8, py + TILE_SIZE - 8.8],
        [px + TILE_SIZE - 6.8, py + TILE_SIZE - 8.8],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isOpen) {
        // Open angled metallic louver slats
        ctx.fillStyle = '#cbd5e1';
        for (let i = 0; i < 4; i++) {
          const sy = py + 11.4 + i * 4.5;
          ctx.fillRect(px + 9.2, sy, TILE_SIZE - 18.4, 2.1);
        }

        // Subtle room-equalization airflow wisps (culled in lowPerf)
        if (!lowPerf) {
          const drift = (animT * 6.0 + seed * 10) % 6;
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(cx - 5, py + 6.5 - drift * 0.4);
          ctx.lineTo(cx - 2, py + 4.5 - drift * 0.4);
          ctx.moveTo(cx + 2, py + TILE_SIZE - 5.5 + drift * 0.4);
          ctx.lineTo(cx + 5, py + TILE_SIZE - 3.5 + drift * 0.4);
          ctx.stroke();
        }
      } else {
        // Closed solid shutter blades + amber damper lock tab
        ctx.fillStyle = '#64748b';
        ctx.fillRect(px + 8.5, py + 10.5, TILE_SIZE - 17, TILE_SIZE - 21);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 0.8;
        for (let i = 1; i < 4; i++) {
          const sy = py + 10.5 + i * 4.8;
          ctx.beginPath();
          ctx.moveTo(px + 8.5, sy);
          ctx.lineTo(px + TILE_SIZE - 8.5, sy);
          ctx.stroke();
        }
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cx - 3.5, cy - 1.5, 7, 3);
      }
      break;
    }

    case 'passive_cooler': {
      // Evaporative terracotta clay pot + damp wood slats + rising cool mist motes
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 6.5, 12, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Terracotta amphora body
      ctx.fillStyle = '#c2410c';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 3.5, 11.2, 9.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Lit terracotta cheek highlight
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.ellipse(cx - 3.2, cy + 2.5, 4.4, 6.2, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Damp wooden evaporative slats around mid-belly
      ctx.fillStyle = '#92400e';
      ctx.fillRect(cx - 10.8, cy + 2.0, 21.6, 3.2);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 10.8, cy + 5.2, 21.6, 1.4);

      // Top rim & evaporative water basin
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.ellipse(cx, py + 14.5, 9.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();

      if (fuelWood > 0) {
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.ellipse(cx, py + 14.5, 7.2, 3.0, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(cx - 1.5, py + 14.0, 3.4, 1.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Rising deterministic cool mist motes (culled in lowPerf)
        if (!lowPerf) {
          for (let m = 0; m < 3; m++) {
            const cycle = (animT * 0.55 + seed + m * 0.333) % 1;
            const mx = cx + Math.sin(cycle * Math.PI * 2 + m * 2.1) * 5.2;
            const my = py + 12.5 - cycle * 10.5;
            const mr = 1.6 + (1 - cycle) * 1.1;
            const alpha = Math.max(0.08, (1 - cycle) * 0.62);
            ctx.fillStyle = `rgba(186, 230, 253, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(mx, my, mr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Dry/unfueled basin
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        ctx.ellipse(cx, py + 14.5, 7.2, 3.0, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'chess_table': {
      // Carved walnut pedestal table with crisp 4x4 checkered chessboard & carved pieces
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.roundRect(px + 5, py + TILE_SIZE - 6.5, TILE_SIZE - 10, 4.2, 2);
      ctx.fill();

      // Walnut table base & frame
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 5.5, py + 6.5, TILE_SIZE - 11, TILE_SIZE - 13, 2.2);
      ctx.fill();
      ctx.stroke();

      // 4x4 checkered ivory/ebony board
      const boardX = px + 9;
      const boardY = py + 9.5;
      const cell = 5.5;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#fef3c7' : '#1e293b';
          ctx.fillRect(boardX + c * cell, boardY + r * cell, cell, cell);
        }
      }

      // Miniature carved chess pieces (ivory & obsidian)
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.6;
      for (const [gx, gy] of [
        [boardX + 2.8, boardY + 2.8],
        [boardX + 13.8, boardY + 8.2],
      ]) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.6;
      for (const [gx, gy] of [
        [boardX + 8.2, boardY + 19.2],
        [boardX + 19.2, boardY + 13.8],
      ]) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'billiards_table': {
      // Mahogany rail frame, rich emerald-felt baize, 6 pockets, cue stick & colored balls
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + TILE_SIZE - 6.5, TILE_SIZE - 6, 4.5, 2);
      ctx.fill();

      // Mahogany outer rail frame
      ctx.fillStyle = '#7c2d12';
      ctx.strokeStyle = '#431407';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 6.5, TILE_SIZE - 5, TILE_SIZE - 13, 2.6);
      ctx.fill();
      ctx.stroke();

      // Emerald-felt baize playing surface
      ctx.fillStyle = '#059669';
      ctx.fillRect(px + 5.5, py + 9.5, TILE_SIZE - 11, TILE_SIZE - 19);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(px + 7.0, py + 11.0, TILE_SIZE - 14, 3.2);

      // 6 corner & side recessed pockets
      ctx.fillStyle = '#0f172a';
      for (const [pkx, pky] of [
        [px + 6.2, py + 10.2],
        [cx, py + 9.8],
        [px + TILE_SIZE - 6.2, py + 10.2],
        [px + 6.2, py + TILE_SIZE - 10.2],
        [cx, py + TILE_SIZE - 9.8],
        [px + TILE_SIZE - 6.2, py + TILE_SIZE - 10.2],
      ]) {
        ctx.beginPath();
        ctx.arc(pkx, pky, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cue ball & racked triangle of billiard balls (Suite 203 color-safe)
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(px + 12.2, cy, 1.4, 0, Math.PI * 2);
      ctx.fill();

      const rackBalls: Array<[number, number, string]> = [
        [cx + 3.5, cy, '#f59e0b'],
        [cx + 6.2, cy - 1.7, '#0284c7'],
        [cx + 6.2, cy + 1.7, '#b91c1c'],
      ];
      for (const [bx, by, col] of rackBalls) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(bx, by, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Wooden cue stick resting diagonally across rail
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 5.5, py + TILE_SIZE - 12);
      ctx.lineTo(px + 19.5, py + 11.5);
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(px + 19.5, py + 11.5, 0.9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

/**
 * Passive live rendering hook for Wave 35/36 `livingExpansion.structuresTemp` placements.
 * Reads `state.livingExpansion?.structuresTemp?.placements` (or fallback `state.structuresTemp?.placements`)
 * directly from GameState. Draws nothing on an empty colony/depot map.
 */
export function drawLiveStructuresTemp(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  colonyPowered: boolean,
  lowPerf: boolean,
  reducedMotion = false
): void {
  const rec = state as unknown as {
    structuresTemp?: {
      gridPowered?: boolean;
      placements?: Array<Record<string, unknown>>;
    };
    livingExpansion?: {
      structuresTemp?: {
        gridPowered?: boolean;
        placements?: Array<Record<string, unknown>>;
      };
    };
  };
  const st = rec.livingExpansion?.structuresTemp ?? rec.structuresTemp;
  const placements = st?.placements;
  if (!Array.isArray(placements) || placements.length === 0) return;

  const gridPowered = typeof st?.gridPowered === 'boolean' ? st.gridPowered : colonyPowered;

  // Pre-collect bed coordinates so dressers & end_tables within 3 tiles show comfort shimmer
  const bedCoords: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    if (!p) continue;
    const pid = p.id;
    if (
      (pid === 'double_bed' || pid === 'royal_bed' || pid === 'hospital_bed') &&
      typeof p.x === 'number' &&
      Number.isFinite(p.x) &&
      typeof p.y === 'number' &&
      Number.isFinite(p.y)
    ) {
      bedCoords.push({ x: p.x, y: p.y });
    }
  }

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    if (!p) continue;
    const kind = p.id;
    if (typeof kind !== 'string' || !isWave36StructTempType(kind)) continue;
    const tx = typeof p.x === 'number' && Number.isFinite(p.x) ? p.x : NaN;
    const ty = typeof p.y === 'number' && Number.isFinite(p.y) ? p.y : NaN;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
    if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;

    // Avoid double-drawing if the tile already carries the same placed structure
    const tileStructType = state.tiles[Math.floor(ty)]?.[Math.floor(tx)]?.structure?.type as string | undefined;
    if (tileStructType === kind) continue;

    let comfortLinked = true;
    if (kind === 'dresser' || kind === 'end_table') {
      comfortLinked = bedCoords.some(
        (b) => Math.max(Math.abs(b.x - tx), Math.abs(b.y - ty)) <= 3
      );
    }

    drawWave36StructTempSprite(ctx, kind, tx * TILE_SIZE, ty * TILE_SIZE, {
      powered: typeof p.powered === 'boolean' ? p.powered : gridPowered,
      isOpen: typeof p.isOpen === 'boolean' ? p.isOpen : undefined,
      fuelWood: typeof p.fuelWood === 'number' ? p.fuelWood : undefined,
      comfortLinked,
      quality: typeof p.quality === 'string' ? p.quality : undefined,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tx,
      tileY: ty,
    });
  }
}

// ============================================================================
// WAVE 37 TRACK 3: 2.5D RimWorld Comms Console, Orbital Trade Beacon & Transport Pods
// (100% deterministic, zero PRNG calls, NaN-safe, lowPerf-culled, Suite-203-safe)
// ============================================================================

export const WAVE37_ORBITAL_POD_IDS = [
  'comms_console',
  'orbital_trade_beacon',
  'pod_launcher',
  'transport_pod',
] as const;

export type Wave37OrbitalPodId = (typeof WAVE37_ORBITAL_POD_IDS)[number];

const WAVE37_ORBITAL_POD_SET: ReadonlySet<string> = new Set(WAVE37_ORBITAL_POD_IDS);

export function isWave37OrbitalPodType(type: string | null | undefined): type is Wave37OrbitalPodId {
  return typeof type === 'string' && WAVE37_ORBITAL_POD_SET.has(type);
}

export interface Wave37OrbitalPodDrawOptions {
  powered?: boolean;
  hasActiveShip?: boolean;
  shipHailed?: boolean;
  fuelChemfuel?: number;
  maxFuelChemfuel?: number;
  hasPod?: boolean;
  showTradeRing?: boolean;
  tradeRadiusTiles?: number;
  launching?: boolean;
  launchProgress?: number;
  landing?: boolean;
  dropPodLanding?: boolean;
  time?: number;
  lowPerf?: boolean;
  reducedMotion?: boolean;
  tileX?: number;
  tileY?: number;
}

/**
 * Helper to draw a compact 2.5D metallic rocket pod body centered at `(rx, ry)`
 * with optional scale factor and fuel indicator stripe.
 */
function drawRocketPodBody25d(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  scale: number,
  fueled: boolean,
  launching: boolean
): void {
  const s = finiteOr(scale, 1);
  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(s, s);

  // Stabilizer fins
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(-6.5, 4.5);
  ctx.lineTo(-10.2, 10.5);
  ctx.lineTo(-4.8, 9.2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(6.5, 4.5);
  ctx.lineTo(10.2, 10.5);
  ctx.lineTo(4.8, 9.2);
  ctx.closePath();
  ctx.fill();

  // Thruster nozzle bell
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(-4.4, 8.2);
  ctx.lineTo(4.4, 8.2);
  ctx.lineTo(5.6, 12.2);
  ctx.lineTo(-5.6, 12.2);
  ctx.closePath();
  ctx.fill();

  if (fueled || launching) {
    ctx.fillStyle = launching ? '#fef08a' : '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(0, 11.6, 3.6, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cylindrical fuselage shadow + metallic sheen
  ctx.fillStyle = '#64748b';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-6.8, -5.5, 13.6, 14.5, 2.5);
  ctx.fill();
  ctx.stroke();

  // Right-side lit metallic panel
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-4.6, -5.0, 7.6, 13.4);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-3.4, -4.6, 2.2, 12.6);

  // Mission fuel/status stripe
  ctx.fillStyle = launching ? '#f97316' : fueled ? '#f59e0b' : '#475569';
  ctx.fillRect(-6.4, 2.8, 12.8, 2.4);

  // Aerodynamic ogive nosecone
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(-6.8, -5.2);
  ctx.quadraticCurveTo(-5.5, -13.5, 0, -16.8);
  ctx.quadraticCurveTo(5.5, -13.5, 6.8, -5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Nosecone tip glint
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-2.4, -6.2);
  ctx.quadraticCurveTo(-1.8, -11.8, 0, -14.8);
  ctx.quadraticCurveTo(0.8, -11.0, 0.2, -6.2);
  ctx.closePath();
  ctx.fill();

  // Viewport porthole
  ctx.fillStyle = '#082f49';
  ctx.beginPath();
  ctx.arc(0, -1.2, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fueled ? '#38bdf8' : '#64748b';
  ctx.beginPath();
  ctx.arc(-0.5, -1.7, 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Helper to draw a fiery transport-pod launch streak and pad scorch glow
 * centered at `(cx, baseY)`. Strictly deterministic.
 */
function drawFieryLaunchStreak25d(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  streakHeight: number,
  animT: number,
  seed: number,
  lowPerf: boolean
): void {
  const h = Math.max(10, finiteOr(streakHeight, 24));
  const flicker = 0.85 + 0.15 * Math.sin(animT * 18.0 + seed * 12.566);

  ctx.save();

  // Ground scorch / pad heat bloom
  if (!lowPerf) {
    const glow = ctx.createRadialGradient(cx, baseY + 2, 2, cx, baseY + 2, 18 * flicker);
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.50)');
    glow.addColorStop(0.55, 'rgba(249, 115, 22, 0.28)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, baseY + 2, 18 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer fiery orange exhaust plume
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(cx - 5.5, baseY - h);
  ctx.quadraticCurveTo(cx - 9.5 * flicker, baseY - h * 0.35, cx, baseY + 5.5);
  ctx.quadraticCurveTo(cx + 9.5 * flicker, baseY - h * 0.35, cx + 5.5, baseY - h);
  ctx.closePath();
  ctx.fill();

  // Mid amber flame streak
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(cx - 3.6, baseY - h);
  ctx.quadraticCurveTo(cx - 5.8 * flicker, baseY - h * 0.42, cx, baseY + 2.0);
  ctx.quadraticCurveTo(cx + 5.8 * flicker, baseY - h * 0.42, cx + 3.6, baseY - h);
  ctx.closePath();
  ctx.fill();

  // Inner white-hot core
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.moveTo(cx - 1.8, baseY - h);
  ctx.lineTo(cx, baseY - h * 0.15);
  ctx.lineTo(cx + 1.8, baseY - h);
  ctx.closePath();
  ctx.fill();

  // Deterministic exhaust embers & smoke puffs (culled in lowPerf)
  if (!lowPerf) {
    for (let i = 0; i < 4; i++) {
      const phase = (animT * 2.4 + seed + i * 0.27) % 1;
      const side = i % 2 === 0 ? -1 : 1;
      const sx = cx + side * (4 + phase * 10);
      const sy = baseY + 3 - phase * 10;
      const r = 1.6 + phase * 2.6;
      ctx.fillStyle = `rgba(226, 232, 240, ${(0.42 * (1 - phase)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Helper to draw an orbital drop-pod landing glow & concentric reticle centered at `(cx, cy)`.
 */
function drawOrbitalDropLandingGlow25d(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  animT: number,
  seed: number,
  lowPerf: boolean
): void {
  const pulse = 0.5 + 0.5 * Math.sin(animT * 5.2 + seed * Math.PI * 2);
  ctx.save();

  if (!lowPerf) {
    const grad = ctx.createRadialGradient(cx, cy, 3, cx, cy, 22 + pulse * 5);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
    grad.addColorStop(0.5, 'rgba(251, 146, 60, 0.26)');
    grad.addColorStop(0.82, 'rgba(56, 189, 248, 0.16)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 22 + pulse * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Concentric landing reticle ring
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 14 + pulse * 2.5, 8.5 + pulse * 1.4, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 9.5 + pulse * 1.2, 5.8 + pulse * 0.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a crisp 2.5D RimWorld Comms Console, Orbital Trade Beacon, Pod Launcher
 * or Transport Pod sprite at top-left pixel coordinates `(px, py)` for a `TILE_SIZE` tile.
 * Strictly deterministic (time + tileHash), NaN-safe, lowPerf-culled, and Suite-203 color-safe.
 */
export function drawWave37OrbitalPodSprite(
  ctx: CanvasRenderingContext2D,
  kind: Wave37OrbitalPodId,
  px: number,
  py: number,
  opts?: Wave37OrbitalPodDrawOptions
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const powered = opts?.powered ?? true;
  const hasActiveShip = Boolean(opts?.hasActiveShip);
  const shipHailed = Boolean(opts?.shipHailed);
  const maxFuel = Math.max(1, finiteOr(opts?.maxFuelChemfuel ?? 150, 150));
  const fuelChemfuel = Math.max(0, finiteOr(opts?.fuelChemfuel ?? (kind === 'transport_pod' ? 75 : 0), 0));
  const fuelRatio = Math.max(0, Math.min(1, fuelChemfuel / maxFuel));
  const hasPod = opts?.hasPod ?? false;
  const showTradeRing = opts?.showTradeRing ?? true;
  const tradeRadiusTiles = Math.max(1, finiteOr(opts?.tradeRadiusTiles ?? 7, 7));
  const rawLaunchProg = finiteOr(opts?.launchProgress ?? 0, 0);
  const launching = Boolean(opts?.launching) || rawLaunchProg > 0;
  const launchProgress = launching
    ? rawLaunchProg > 0
      ? Math.max(0.05, Math.min(1, rawLaunchProg))
      : reducedMotion
        ? 0.35
        : 0.2 + 0.65 * ((animT * 0.65) % 1)
    : 0;
  const landing = Boolean(opts?.landing) || Boolean(opts?.dropPodLanding);
  const tx = finiteOr(opts?.tileX ?? Math.round(px / TILE_SIZE), 0);
  const ty = finiteOr(opts?.tileY ?? Math.round(py / TILE_SIZE), 0);
  const seed = tileHash(tx, ty);

  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;

  ctx.save();

  switch (kind) {
    case 'comms_console': {
      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + TILE_SIZE - 6.5, TILE_SIZE - 5, 5.2, 2.2);
      ctx.fill();

      // Heavy brushed-steel console base & angled desk body
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.roundRect(px + 3.5, py + 14, TILE_SIZE - 7, TILE_SIZE - 19, 2.4);
      ctx.fill();
      ctx.stroke();

      // Upper steel bevel & workstation deck
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.roundRect(px + 4.5, py + 11.5, TILE_SIZE - 9, 11.5, 2.0);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 5.5, py + 12.2, TILE_SIZE - 11, 2.0);

      // Left-side recessed tactical comms screen
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 6.5, py + 15.0, 14.5, 9.2);
      ctx.fillStyle = powered ? '#082f49' : '#1e293b';
      ctx.fillRect(px + 7.5, py + 16.0, 12.5, 7.2);

      if (powered) {
        // Animated cyan radio waveform across console screen
        ctx.strokeStyle = hasActiveShip ? '#38bdf8' : '#22d3ee';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let i = 0; i <= 5; i++) {
          const wx = px + 8.2 + i * 2.2;
          const amp = hasActiveShip ? 2.1 : 1.4;
          const wy = py + 19.6 + Math.sin(animT * 6.0 + i * 1.3 + seed * 6.28) * amp;
          if (i === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();

        // Status power LED (cyan, or amber-gold lock if hailed orbital ship)
        ctx.fillStyle = shipHailed ? '#fbbf24' : '#22d3ee';
        ctx.beginPath();
        ctx.arc(px + 18.6, py + 26.2, 1.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Unpowered blackout standby amber LED
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(px + 18.6, py + 26.2, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Keyboard / toggle bank along console lip
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(px + 7.0, py + 25.4, 9.5, 2.2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(px + 8.0, py + 26.0, 2.2, 1.0);
      ctx.fillRect(px + 11.2, py + 26.0, 2.2, 1.0);
      ctx.fillRect(px + 14.2, py + 26.0, 1.8, 1.0);

      // Right-rear steel antenna mast pedestal
      const dishX = px + TILE_SIZE - 10.5;
      const dishY = py + 11.5;
      ctx.fillStyle = '#475569';
      ctx.fillRect(dishX - 2.0, dishY + 1.5, 4.0, 12.5);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(dishX - 0.8, dishY + 2.0, 1.6, 11.5);

      // Rotating parabolic dish (deterministic with animT + tileHash; halts when unpowered or reducedMotion)
      const dishAngle = powered
        ? -Math.PI * 0.35 + Math.sin(animT * 1.15 + seed * Math.PI * 2) * 0.72
        : -Math.PI * 0.35 + (seed - 0.5) * 0.4;

      ctx.save();
      ctx.translate(dishX, dishY);
      ctx.rotate(dishAngle);

      // Parabolic reflector outer bowl
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(0, 0, 7.6, Math.PI * 0.58, Math.PI * 1.42, false);
      ctx.quadraticCurveTo(-2.0, 0, -1.9, 7.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner concave dish face highlight
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(-0.8, 0, 5.4, Math.PI * 0.64, Math.PI * 1.36, false);
      ctx.fill();

      // Feed horn strut + transmitter tip
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-2.5, 0);
      ctx.lineTo(4.6, 0);
      ctx.stroke();

      ctx.fillStyle = powered ? '#22d3ee' : '#64748b';
      ctx.beginPath();
      ctx.arc(4.8, 0, 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Pulsing cyan radio arcs radiating from dish focal point when powered (culled in lowPerf)
      if (powered && !lowPerf) {
        for (let i = 0; i < 3; i++) {
          const wavePhase = (animT * 1.2 + seed + i / 3) % 1;
          const arcR = 5.5 + wavePhase * 11.5;
          const alpha = Math.max(0.08, (1 - wavePhase) * 0.78);
          ctx.strokeStyle = hasActiveShip ? '#38bdf8' : '#22d3ee';
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(4.8, 0, arcR, -0.58, 0.58);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      break;
    }

    case 'orbital_trade_beacon': {
      // Subtle radius-7 trade coverage ring (when powered & showTradeRing & !lowPerf)
      if (powered && showTradeRing && !lowPerf) {
        const ringR = tradeRadiusTiles * TILE_SIZE;
        ctx.save();
        ctx.fillStyle = hasActiveShip
          ? 'rgba(251, 191, 36, 0.045)'
          : 'rgba(34, 211, 238, 0.035)';
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = hasActiveShip ? '#fbbf24' : '#22d3ee';
        ctx.globalAlpha = hasActiveShip ? 0.34 : 0.24;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 5.5, 11.5, 5.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Heavy 2.5D steel tripod stabilizer legs
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (const [lx, ly] of [
        [px + 6.5, py + TILE_SIZE - 7.0],
        [px + TILE_SIZE - 6.5, py + TILE_SIZE - 7.0],
        [cx, py + 7.5],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + 1);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(lx, ly, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Octagonal steel collar housing
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(cx, cy, 8.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(cx, cy, 7.2, 0, Math.PI * 2);
      ctx.stroke();

      // Pulsing cyan/amber beacon dome
      const pulse = 0.5 + 0.5 * Math.sin(animT * 3.4 + seed * Math.PI * 2);
      if (powered) {
        if (!lowPerf) {
          const haloR = 11 + pulse * 5.5;
          const halo = ctx.createRadialGradient(cx, cy - 1, 2, cx, cy - 1, haloR);
          if (hasActiveShip) {
            halo.addColorStop(0, `rgba(251, 191, 36, ${(0.36 + pulse * 0.24).toFixed(3)})`);
            halo.addColorStop(0.55, 'rgba(34, 211, 238, 0.22)');
            halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
          } else {
            halo.addColorStop(0, `rgba(34, 211, 238, ${(0.34 + pulse * 0.24).toFixed(3)})`);
            halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
          }
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(cx, cy - 1, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Translucent cyan beacon dome
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(cx, cy - 1, 5.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = hasActiveShip && pulse > 0.5 ? '#fbbf24' : '#22d3ee';
        ctx.beginPath();
        ctx.arc(cx, cy - 1.4, 4.1 + pulse * 0.6, 0, Math.PI * 2);
        ctx.fill();

        // Top glass specular glint
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.arc(cx - 1.6, cy - 3.0, 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Blackout / unpowered amber standby dome
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.arc(cx, cy - 1, 5.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx, cy - 1.2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Orbital drop-pod landing glow when orbital goods are dropping in
      if (landing) {
        drawOrbitalDropLandingGlow25d(ctx, cx, cy, animT, seed, lowPerf);
      }
      break;
    }

    case 'pod_launcher': {
      // Ground shadow & blast trench
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      ctx.beginPath();
      ctx.roundRect(px + 2, py + TILE_SIZE - 6.5, TILE_SIZE - 4, 5.5, 2.0);
      ctx.fill();

      // Heavy steel launch pad base plate
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 4, TILE_SIZE - 6, TILE_SIZE - 8, 2.5);
      ctx.fill();
      ctx.stroke();

      // Inner recessed blast grating
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 7.5, py + 8.5, TILE_SIZE - 15, TILE_SIZE - 17);

      // Caution chevron stripes along lower apron
      ctx.fillStyle = '#f59e0b';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(px + 5.5 + i * 6.5, py + TILE_SIZE - 7.5, 3.6, 2.4);
      }

      // 4 corner steel anchor bolts
      ctx.fillStyle = '#94a3b8';
      for (const [bx, by] of [
        [px + 5.8, py + 6.8],
        [px + TILE_SIZE - 5.8, py + 6.8],
        [px + 5.8, py + TILE_SIZE - 10.5],
        [px + TILE_SIZE - 5.8, py + TILE_SIZE - 10.5],
      ]) {
        ctx.beginPath();
        ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Curved steel cradle clamp arms
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(cx, cy, 8.6, Math.PI * 0.22, Math.PI * 0.78);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 8.6, Math.PI * 1.22, Math.PI * 1.78);
      ctx.stroke();

      // Left-side Chemfuel tank & proportional fuel gauge bar
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 4.5, py + 10.5, 3.4, 13.0);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 5.2, py + 11.2, 2.0, 11.6);
      if (fuelRatio > 0) {
        const fillH = Math.max(1.5, fuelRatio * 11.6);
        ctx.fillStyle = fuelRatio >= 0.99 ? '#38bdf8' : '#fb923c';
        ctx.fillRect(px + 5.2, py + 11.2 + (11.6 - fillH), 2.0, fillH);
      }

      // Seated or launching rocket pod on cradle
      if (launching) {
        const lift = 6 + launchProgress * 22;
        drawFieryLaunchStreak25d(ctx, cx, cy + 4, lift + 8, animT, seed, lowPerf);
        drawRocketPodBody25d(ctx, cx, cy - lift, 0.88, true, true);
      } else if (hasPod) {
        drawRocketPodBody25d(ctx, cx, cy - 2.0, 0.85, fuelChemfuel > 0, false);
      }
      break;
    }

    case 'transport_pod': {
      if (launching) {
        // Ascending rocket pod with fiery launch streak
        const lift = 8 + launchProgress * 24;
        drawFieryLaunchStreak25d(ctx, cx, cy + 6, lift + 10, animT, seed, lowPerf);
        drawRocketPodBody25d(ctx, cx, cy - lift, 0.95, true, true);
      } else if (landing) {
        // Orbital drop-pod landing glow + atmospheric reentry heat-shield arc + descending pod
        const descent = reducedMotion ? 6 : 3 + (1 - ((animT * 0.8 + seed) % 1)) * 14;
        drawOrbitalDropLandingGlow25d(ctx, cx, cy + 2, animT, seed, lowPerf);

        // Reentry heat-shield flare under descending pod
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy - descent + 9, 8.5, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy - descent + 9.5, 6.2, Math.PI * 0.18, Math.PI * 0.82);
        ctx.stroke();

        drawRocketPodBody25d(ctx, cx, cy - descent, 0.95, true, false);
      } else {
        // Ground shadow + fueled rocket pod resting on landing struts
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.beginPath();
        ctx.ellipse(cx, py + TILE_SIZE - 5.0, 9.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();

        drawRocketPodBody25d(ctx, cx, cy - 1.5, 0.96, fuelChemfuel > 0, false);
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Passive live rendering hook for Wave 36/37 `livingExpansion.commsOrbital` structures.
 * Reads `state.livingExpansion?.commsOrbital` (or fallback `state.commsOrbital`)
 * directly from GameState. Draws nothing on an empty colony/depot map.
 */
export function drawLiveCommsOrbitalPods(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  colonyPowered: boolean,
  lowPerf: boolean,
  reducedMotion = false
): void {
  const rec = state as unknown as {
    commsOrbital?: Record<string, unknown>;
    livingExpansion?: {
      commsOrbital?: Record<string, unknown>;
      commsOrbitalPods?: Record<string, unknown>;
    };
  };
  const co =
    rec.livingExpansion?.commsOrbital ??
    rec.livingExpansion?.commsOrbitalPods ??
    rec.commsOrbital;
  if (!co || typeof co !== 'object') return;

  const structures = co.structures as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(structures) || structures.length === 0) return;

  const gridPowered = typeof co.gridPowered === 'boolean' ? co.gridPowered : colonyPowered;
  const activeShip = co.activeShip as { hailed?: boolean } | null | undefined;
  const hasActiveShip = Boolean(activeShip && typeof activeShip === 'object');
  const shipHailed = Boolean(activeShip?.hailed);
  const currentDay = typeof co.currentDay === 'number' && Number.isFinite(co.currentDay)
    ? co.currentDay
    : state.day;

  // Identify launchers with a recent pod mission on currentDay for fiery launch streak feedback
  const recentLauncherUids = new Set<string>();
  const podMissions = co.podMissions as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(podMissions)) {
    for (let i = 0; i < podMissions.length; i++) {
      const m = podMissions[i];
      if (!m || typeof m.launcherUid !== 'string') continue;
      const mDay = typeof m.day === 'number' && Number.isFinite(m.day) ? m.day : -1;
      if (mDay === currentDay) {
        recentLauncherUids.add(m.launcherUid);
      }
    }
  }

  // Check if an orbital drop-pod trade occurred on currentDay for beacon landing glow
  let recentOrbitalDrop = false;
  const tradeReceipts = co.tradeReceipts as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(tradeReceipts)) {
    for (let i = 0; i < tradeReceipts.length; i++) {
      const r = tradeReceipts[i];
      if (!r) continue;
      const rDay = typeof r.day === 'number' && Number.isFinite(r.day) ? r.day : -1;
      if (rDay === currentDay && r.side === 'buy') {
        recentOrbitalDrop = true;
        break;
      }
    }
  }

  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    if (!s) continue;
    const kind = s.id;
    if (typeof kind !== 'string' || !isWave37OrbitalPodType(kind)) continue;
    const tx = typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : NaN;
    const ty = typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : NaN;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;

    // Generous culling margin for orbital_trade_beacon so its radius-7 ring remains visible
    const margin = kind === 'orbital_trade_beacon' ? 8 : 2;
    if (tx < minX - margin || tx > maxX + margin || ty < minY - margin || ty > maxY + margin) {
      continue;
    }

    // Avoid double-drawing if the tile already carries the same placed structure
    const tileStructType = state.tiles[Math.floor(ty)]?.[Math.floor(tx)]?.structure?.type as string | undefined;
    if (tileStructType === kind) continue;

    const uid = typeof s.uid === 'string' ? s.uid : '';
    const isLaunching =
      Boolean(s.launching) ||
      (typeof s.launchProgress === 'number' && Number.isFinite(s.launchProgress) && s.launchProgress > 0) ||
      (kind === 'pod_launcher' && uid.length > 0 && recentLauncherUids.has(uid));
    const isLanding =
      Boolean(s.landing) ||
      Boolean(s.dropPodLanding) ||
      (kind === 'orbital_trade_beacon' && recentOrbitalDrop);

    drawWave37OrbitalPodSprite(ctx, kind, tx * TILE_SIZE, ty * TILE_SIZE, {
      powered: typeof s.powered === 'boolean' ? s.powered : gridPowered,
      hasActiveShip,
      shipHailed,
      fuelChemfuel: typeof s.fuelChemfuel === 'number' ? s.fuelChemfuel : undefined,
      hasPod: typeof s.hasPod === 'boolean' ? s.hasPod : undefined,
      showTradeRing: typeof s.showTradeRing === 'boolean' ? s.showTradeRing : true,
      launching: isLaunching,
      launchProgress: typeof s.launchProgress === 'number' ? s.launchProgress : undefined,
      landing: isLanding,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: tx,
      tileY: ty,
    });
  }
}

// ============================================================================
// WAVE 38 TRACK 3: RimWorld Anomaly & Odyssey Gravship 2.5D Sprites
// ============================================================================
// Pure deterministic 2.5D canvas sprites for:
//  - void_monolith: obsidian archotech obelisk + pulsing violet/indigo Level 0->3 runes
//  - containment_cell: reinforced steel cage + glowing containment field + optional
//    bioferrite siphon & contained anomaly silhouette, flickering red on blackout escape danger
//  - bioferrite_harvester: industrial bioferrite siphon & pressurized collector vial,
//    flickering red on blackout escape danger
//  - gravship_pad: reinforced launch pad + Modular Odyssey Gravship (sleek swept hull +
//    blue gravcore glow + twin thrusters + hover aura, or recall beacon pad while away)
// Strictly deterministic (time + tileHash), 0 NaN draw args, lowPerf-culled,
// reducedMotion-safe, and Suite-203 color-safe.

export const WAVE38_ANOM_ODYS_IDS = [
  'void_monolith',
  'containment_cell',
  'bioferrite_harvester',
  'gravship_pad',
] as const;

export type Wave38AnomOdysId = (typeof WAVE38_ANOM_ODYS_IDS)[number];

const WAVE38_ANOM_ODYS_SET = new Set<string>(WAVE38_ANOM_ODYS_IDS);

export function isWave38AnomOdysType(kind: unknown): kind is Wave38AnomOdysId {
  return typeof kind === 'string' && WAVE38_ANOM_ODYS_SET.has(kind);
}

export interface Wave38AnomOdysDrawOptions {
  powered?: boolean;
  monolithLevel?: number;
  entityId?: string | null;
  hasHarvester?: boolean;
  hasInhibitor?: boolean;
  reinforcementLevel?: number;
  blackoutDanger?: boolean;
  escapeRiskPct?: number;
  agitation?: number;
  gravcoreTier?: number;
  thrustersTier?: number;
  chemfuelTankTier?: number;
  crewCabinsTier?: number;
  hullPct?: number;
  expeditionActive?: boolean;
  launchReady?: boolean;
  time?: number;
  lowPerf?: boolean;
  reducedMotion?: boolean;
  tileX?: number;
  tileY?: number;
}

/**
 * Draws a compact 2.5D silhouette of a contained Frontier Anomaly inside a containment cell.
 */
function drawContainedAnomalyEntity25d(
  ctx: CanvasRenderingContext2D,
  entityId: string,
  cx: number,
  cy: number,
  animT: number,
  seed: number,
  danger: boolean
): void {
  const bob = Math.sin(animT * (danger ? 6.5 : 2.6) + seed * Math.PI * 2) * (danger ? 1.4 : 0.7);
  ctx.save();
  ctx.translate(cx, cy + bob);

  if (entityId === 'sightstealer') {
    // Translucent phase-cloaked stalker silhouette with glowing eyes
    ctx.fillStyle = danger ? '#7f1d1d' : '#312e81';
    ctx.beginPath();
    ctx.ellipse(0, 0.5, 4.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = danger ? '#f87171' : '#c084fc';
    ctx.beginPath();
    ctx.arc(-1.5, -1.2, 1.0, 0, Math.PI * 2);
    ctx.arc(1.5, -1.2, 1.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (entityId === 'shambler_pack') {
    // Clustered void-dust husks
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(-2.1, 1.2, 2.5, 0, Math.PI * 2);
    ctx.arc(2.1, 1.0, 2.5, 0, Math.PI * 2);
    ctx.arc(0, -1.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = danger ? '#ef4444' : '#a855f7';
    ctx.beginPath();
    ctx.arc(0, -1.6, 1.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (entityId === 'metalhorror') {
    // Bladed silver-dark archotech parasite
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(0, -5.6);
    ctx.lineTo(4.6, 0);
    ctx.lineTo(2.4, 4.8);
    ctx.lineTo(-2.4, 4.8);
    ctx.lineTo(-4.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = danger ? '#ef4444' : '#cbd5e1';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.fillStyle = danger ? '#f87171' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(0, -0.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // obelisk_shard or generic void entity: floating crystalline shard
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.moveTo(0, -5.8);
    ctx.lineTo(3.6, 0.4);
    ctx.lineTo(0, 5.2);
    ctx.lineTo(-3.6, 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = danger ? '#f87171' : '#a855f7';
    ctx.lineWidth = 1.0;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a crisp 2.5D RimWorld Anomaly or Odyssey Gravship sprite at top-left pixel
 * coordinates `(px, py)` for a `TILE_SIZE` tile.
 * Strictly deterministic (time + tileHash), NaN-safe, lowPerf-culled, and Suite-203 color-safe.
 */
export function drawWave38AnomOdysSprite(
  ctx: CanvasRenderingContext2D,
  kind: Wave38AnomOdysId,
  px: number,
  py: number,
  opts?: Wave38AnomOdysDrawOptions
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const powered = opts?.powered ?? true;
  const monolithLevel = Math.max(0, Math.min(3, Math.floor(finiteOr(opts?.monolithLevel ?? 0, 0))));
  const entityId = typeof opts?.entityId === 'string' && opts.entityId.length > 0 ? opts.entityId : null;
  const hasHarvester = Boolean(opts?.hasHarvester);
  const hasInhibitor = Boolean(opts?.hasInhibitor);
  const reinforcementLevel = Math.max(0, Math.min(2, Math.floor(finiteOr(opts?.reinforcementLevel ?? 0, 0))));
  const escapeRiskPct = Math.max(0, Math.min(100, finiteOr(opts?.escapeRiskPct ?? 0, 0)));
  const agitation = Math.max(0, Math.min(100, finiteOr(opts?.agitation ?? 0, 0)));
  const blackoutDanger =
    Boolean(opts?.blackoutDanger) ||
    (!powered && (entityId !== null || kind === 'bioferrite_harvester')) ||
    escapeRiskPct >= 40 ||
    agitation >= 60;

  const gravcoreTier = Math.max(0, Math.min(3, Math.floor(finiteOr(opts?.gravcoreTier ?? 1, 1))));
  const thrustersTier = Math.max(0, Math.min(3, Math.floor(finiteOr(opts?.thrustersTier ?? 1, 1))));
  const chemfuelTankTier = Math.max(0, Math.min(3, Math.floor(finiteOr(opts?.chemfuelTankTier ?? 1, 1))));
  const crewCabinsTier = Math.max(0, Math.min(3, Math.floor(finiteOr(opts?.crewCabinsTier ?? 1, 1))));
  const hullPct = Math.max(0, Math.min(100, finiteOr(opts?.hullPct ?? 100, 100)));
  const expeditionActive = Boolean(opts?.expeditionActive);
  const launchReady = opts?.launchReady ?? (gravcoreTier >= 1 && thrustersTier >= 1);

  const tx = finiteOr(opts?.tileX ?? Math.round(px / TILE_SIZE), 0);
  const ty = finiteOr(opts?.tileY ?? Math.round(py / TILE_SIZE), 0);
  const seed = tileHash(tx, ty);

  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;

  ctx.save();

  switch (kind) {
    case 'void_monolith': {
      const pulse = 0.5 + 0.5 * Math.sin(animT * (2.2 + monolithLevel * 0.9) + seed * Math.PI * 2);

      // Pulsing violet/indigo void aura for awakened levels 1..3 (culled in lowPerf)
      if (monolithLevel > 0 && !lowPerf) {
        const auraR = 13 + monolithLevel * 4.2 + pulse * (2.2 + monolithLevel * 1.1);
        const aura = ctx.createRadialGradient(cx, cy - 3, 2, cx, cy - 3, auraR);
        if (monolithLevel >= 3) {
          aura.addColorStop(0, `rgba(192, 132, 252, ${(0.42 + pulse * 0.24).toFixed(3)})`);
          aura.addColorStop(0.5, `rgba(139, 92, 246, ${(0.24 + pulse * 0.14).toFixed(3)})`);
          aura.addColorStop(1, 'rgba(99, 102, 241, 0)');
        } else if (monolithLevel === 2) {
          aura.addColorStop(0, `rgba(139, 92, 246, ${(0.34 + pulse * 0.20).toFixed(3)})`);
          aura.addColorStop(0.6, 'rgba(99, 102, 241, 0.16)');
          aura.addColorStop(1, 'rgba(99, 102, 241, 0)');
        } else {
          aura.addColorStop(0, `rgba(99, 102, 241, ${(0.24 + pulse * 0.14).toFixed(3)})`);
          aura.addColorStop(1, 'rgba(99, 102, 241, 0)');
        }
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy - 3, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 4.2, 11.5, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stepped basalt plinth base
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.roundRect(px + 5.0, py + TILE_SIZE - 11.0, TILE_SIZE - 10.0, 6.5, 1.8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 7.2, py + TILE_SIZE - 13.0, TILE_SIZE - 14.4, 2.8);

      // Tall jagged obsidian obelisk shaft (2.5D left/right faceted planes)
      const tipY = py - 5.5 - monolithLevel * 1.4;
      const baseY = py + TILE_SIZE - 12.2;

      // Left obsidian face
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx - 7.4, baseY);
      ctx.lineTo(cx, baseY + 1.4);
      ctx.closePath();
      ctx.fill();

      // Right obsidian bevel face
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx + 7.4, baseY);
      ctx.lineTo(cx, baseY + 1.4);
      ctx.closePath();
      ctx.fill();

      // Crisp obsidian edge highlight
      ctx.strokeStyle = monolithLevel > 0 ? '#6366f1' : '#475569';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx - 7.4, baseY);
      ctx.lineTo(cx, baseY + 1.4);
      ctx.lineTo(cx + 7.4, baseY);
      ctx.closePath();
      ctx.stroke();

      // Etched void runes (Level 0 dormant slate-indigo -> Level 1..3 pulsing violet/indigo)
      const runeColor =
        monolithLevel === 0
          ? '#312e81'
          : monolithLevel === 1
            ? '#6366f1'
            : monolithLevel === 2
              ? '#8b5cf6'
              : '#c084fc';
      const runeCoreColor =
        monolithLevel === 0
          ? '#475569'
          : monolithLevel === 1
            ? '#8b5cf6'
            : monolithLevel === 2
              ? '#a855f7'
              : '#e879f9';

      ctx.strokeStyle = runeColor;
      ctx.lineWidth = monolithLevel > 0 ? 1.45 : 1.0;
      ctx.globalAlpha = monolithLevel > 0 ? 0.65 + pulse * 0.35 : 0.72;

      // Central spine rune channel
      ctx.beginPath();
      ctx.moveTo(cx, tipY + 6.5);
      ctx.lineTo(cx, baseY - 3.0);
      ctx.stroke();

      // Tiered diamond/chevron glyphs matching level 0..3
      const glyphCount = Math.max(1, monolithLevel);
      for (let g = 0; g < glyphCount; g++) {
        const gy = tipY + 10.5 + g * 5.8;
        const gw = 2.6 + g * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx, gy - 2.3);
        ctx.lineTo(cx + gw, gy);
        ctx.lineTo(cx, gy + 2.3);
        ctx.lineTo(cx - gw, gy);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = runeCoreColor;
        ctx.beginPath();
        ctx.arc(cx, gy, monolithLevel >= 3 ? 1.45 : 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Level 2 & 3 orbiting void shards + Level 3 crown rift (culled in lowPerf)
      if (monolithLevel >= 2 && !lowPerf) {
        const shardCount = monolithLevel >= 3 ? 3 : 2;
        for (let s = 0; s < shardCount; s++) {
          const ang = animT * (1.4 + monolithLevel * 0.35) + seed * 6.28 + (s * Math.PI * 2) / shardCount;
          const sx = cx + Math.cos(ang) * (9.2 + monolithLevel * 1.1);
          const sy = cy - 4.0 + Math.sin(ang) * 4.0;
          ctx.fillStyle = monolithLevel >= 3 ? '#e879f9' : '#a855f7';
          ctx.beginPath();
          ctx.arc(sx, sy, 1.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (monolithLevel >= 3) {
        // Void Ascendant crown singularity glow
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(cx, tipY + 1.2, 2.2 + pulse * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'containment_cell': {
      const flickerWave = Math.sin(animT * 11.5 + seed * Math.PI * 2);
      const dangerFlickerOn = blackoutDanger && (reducedMotion || flickerWave >= -0.25);
      const fieldPulse = 0.5 + 0.5 * Math.sin(animT * 3.6 + seed * Math.PI * 2);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.roundRect(px + 2.0, py + TILE_SIZE - 6.0, TILE_SIZE - 4.0, 5.2, 2.0);
      ctx.fill();

      // Reinforced steel holding platform base
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 3.0, py + 4.0, TILE_SIZE - 6.0, TILE_SIZE - 8.5, 2.4);
      ctx.fill();
      ctx.stroke();

      // Inner dark containment floor recess
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 6.0, py + 7.0, TILE_SIZE - 12.0, TILE_SIZE - 14.5);

      // Containment floor shackle ring
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, 7.0, 0, Math.PI * 2);
      ctx.stroke();

      // Contained entity silhouette (when occupied)
      if (entityId) {
        drawContainedAnomalyEntity25d(ctx, entityId, cx, cy, animT, seed, blackoutDanger);
      }

      // Reinforced vertical steel cage bars
      ctx.strokeStyle = reinforcementLevel >= 1 ? '#cbd5e1' : '#94a3b8';
      ctx.lineWidth = reinforcementLevel >= 2 ? 1.85 : 1.35;
      for (let b = 0; b < 4; b++) {
        const bx = px + 8.0 + b * 5.3;
        ctx.beginPath();
        ctx.moveTo(bx, py + 5.8);
        ctx.lineTo(bx, py + TILE_SIZE - 8.2);
        ctx.stroke();
      }

      // Horizontal steel crossbar & corner reinforcement pylons
      ctx.fillStyle = '#475569';
      ctx.fillRect(px + 5.0, py + 5.0, TILE_SIZE - 10.0, 2.4);
      ctx.fillRect(px + 5.0, py + TILE_SIZE - 9.8, TILE_SIZE - 10.0, 2.4);

      const pylonColor = reinforcementLevel >= 2 ? '#e2e8f0' : '#94a3b8';
      ctx.fillStyle = pylonColor;
      for (const [kx, ky] of [
        [px + 5.2, py + 5.8],
        [px + TILE_SIZE - 5.2, py + 5.8],
        [px + 5.2, py + TILE_SIZE - 9.0],
        [px + TILE_SIZE - 5.2, py + TILE_SIZE - 9.0],
      ]) {
        ctx.beginPath();
        ctx.arc(kx, ky, reinforcementLevel >= 1 ? 2.1 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing containment field (cyan/sky when powered & safe; flickering red on blackout escape danger)
      if (blackoutDanger) {
        if (!lowPerf && dangerFlickerOn) {
          const alarmGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 15.5);
          alarmGrad.addColorStop(0, 'rgba(239, 68, 68, 0.34)');
          alarmGrad.addColorStop(0.65, 'rgba(248, 113, 113, 0.16)');
          alarmGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = alarmGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, 15.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = dangerFlickerOn ? '#ef4444' : '#b91c1c';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, 10.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Flickering red alarm strobe LED
        ctx.fillStyle = dangerFlickerOn ? '#f87171' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE - 6.5, py + 6.5, dangerFlickerOn ? 2.2 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (powered) {
        if (!lowPerf) {
          const fieldGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 13.5 + fieldPulse * 2.0);
          fieldGrad.addColorStop(0, `rgba(56, 189, 248, ${(0.18 + fieldPulse * 0.12).toFixed(3)})`);
          fieldGrad.addColorStop(0.7, 'rgba(34, 211, 238, 0.10)');
          fieldGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = fieldGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, 13.5 + fieldPulse * 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = hasInhibitor ? '#38bdf8' : '#22d3ee';
        ctx.lineWidth = hasInhibitor ? 1.65 : 1.25;
        ctx.globalAlpha = 0.62 + fieldPulse * 0.30;
        ctx.beginPath();
        ctx.arc(cx, cy, 9.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Safe powered emerald-teal status LED
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE - 6.5, py + 6.5, 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Unpowered empty cell: amber standby LED
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE - 6.5, py + 6.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Attached Bioferrite Harvester siphon conduit on right flank
      if (hasHarvester) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(px + TILE_SIZE - 5.2, py + 11.0, 3.8, 10.5);
        ctx.fillStyle = blackoutDanger ? '#ef4444' : powered ? '#a855f7' : '#64748b';
        ctx.fillRect(px + TILE_SIZE - 4.4, py + 12.2, 2.2, 8.0);
        if (powered && !blackoutDanger) {
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE - 3.3, py + 14.0 + fieldPulse * 4.0, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'bioferrite_harvester': {
      const pulse = 0.5 + 0.5 * Math.sin(animT * 4.2 + seed * Math.PI * 2);
      const flickerWave = Math.sin(animT * 11.5 + seed * Math.PI * 2);
      const dangerFlickerOn = blackoutDanger && (reducedMotion || flickerWave >= -0.25);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      ctx.beginPath();
      ctx.roundRect(px + 3.0, py + TILE_SIZE - 6.0, TILE_SIZE - 6.0, 5.0, 2.0);
      ctx.fill();

      // Heavy industrial steel housing
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px + 4.0, py + 6.0, TILE_SIZE - 8.0, TILE_SIZE - 11.0, 2.5);
      ctx.fill();
      ctx.stroke();

      // Top manifold cap
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 6.0, py + 7.2, TILE_SIZE - 12.0, 4.0);

      // Pressurized central bioferrite siphon chamber
      ctx.fillStyle = '#1e1b4b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.roundRect(px + 10.5, py + 10.5, 11.0, 14.0, 2.6);
      ctx.fill();
      ctx.stroke();

      // Glowing bioferrite liquid column inside chamber
      const fillH = powered && !blackoutDanger ? 8.0 + pulse * 3.4 : 5.5;
      ctx.fillStyle = blackoutDanger ? (dangerFlickerOn ? '#ef4444' : '#b91c1c') : '#a855f7';
      ctx.fillRect(px + 12.0, py + 23.2 - fillH, 8.0, fillH);

      if (powered && !blackoutDanger) {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(px + 13.0, py + 23.2 - fillH, 6.0, 2.2);
        // Specular vial highlight
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(px + 12.6, py + 12.0, 1.5, 10.0);
      }

      // Twin lateral siphon conduits
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px + 5.5, py + 17.5);
      ctx.lineTo(px + 10.5, py + 17.5);
      ctx.moveTo(px + 21.5, py + 17.5);
      ctx.lineTo(px + TILE_SIZE - 5.5, py + 17.5);
      ctx.stroke();

      // Active siphon flow aura or blackout danger red flicker
      if (blackoutDanger) {
        if (!lowPerf && dangerFlickerOn) {
          const warnGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 14.0);
          warnGrad.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
          warnGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = warnGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, 14.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = dangerFlickerOn ? '#f87171' : '#ef4444';
        ctx.beginPath();
        ctx.arc(cx, py + 8.8, dangerFlickerOn ? 2.1 : 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (powered) {
        if (!lowPerf) {
          const glow = ctx.createRadialGradient(cx, cy + 1, 2, cx, cy + 1, 12.5 + pulse * 2.5);
          glow.addColorStop(0, `rgba(168, 85, 247, ${(0.28 + pulse * 0.16).toFixed(3)})`);
          glow.addColorStop(0.6, 'rgba(244, 63, 94, 0.14)');
          glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy + 1, 12.5 + pulse * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, py + 8.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx, py + 8.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'gravship_pad': {
      const pulse = 0.5 + 0.5 * Math.sin(animT * 3.0 + seed * Math.PI * 2);
      const hoverBob = !expeditionActive && powered ? Math.sin(animT * 2.4 + seed * Math.PI * 2) * 1.4 : 0;

      // Ground contact shadow beneath gravship launch pad
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.roundRect(px - 2.0, py + TILE_SIZE - 5.5, TILE_SIZE + 4.0, 5.5, 2.2);
      ctx.fill();

      // Reinforced octagonal-style grav-launch pad deck
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(px - 1.0, py + 2.0, TILE_SIZE + 2.0, TILE_SIZE - 4.0, 3.5);
      ctx.fill();
      ctx.stroke();

      // Inner dark alloy deck plate
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 5.5, TILE_SIZE - 5.0, TILE_SIZE - 11.0, 2.4);
      ctx.fill();

      // Pad hazard docking chevrons (amber)
      ctx.fillStyle = '#f59e0b';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(px + 4.2 + i * 6.4, py + TILE_SIZE - 5.0, 3.6, 1.8);
      }

      if (expeditionActive) {
        // Away on Odyssey expedition: pulsing blue recall beacon rings on empty pad
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, 8.5 + pulse * 2.0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.8 + pulse * 0.8, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      // Hover aura beneath the docked Modular Gravship (culled in lowPerf)
      if (powered && gravcoreTier >= 1 && !lowPerf) {
        const auraR = 13.5 + gravcoreTier * 2.2 + pulse * 2.6;
        const hoverGrad = ctx.createRadialGradient(cx, cy + 2.5, 2.5, cx, cy + 2.5, auraR);
        hoverGrad.addColorStop(0, `rgba(56, 189, 248, ${(0.34 + pulse * 0.20).toFixed(3)})`);
        hoverGrad.addColorStop(0.55, 'rgba(14, 165, 233, 0.18)');
        hoverGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = hoverGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2.5, auraR, auraR * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp anti-grav hover ring
        ctx.strokeStyle = '#38bdf8';
        ctx.globalAlpha = 0.45 + pulse * 0.35;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4.5, 12.2 + pulse * 1.4, 6.2 + pulse * 0.7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Modular Gravship vessel (hovering slightly above pad)
      const sy = cy - 2.0 + hoverBob;

      // Twin rear thruster pods + glowing exhaust cones
      const thrusterLen = 3.5 + thrustersTier * 1.8 + pulse * 1.4;
      for (const side of [-1, 1]) {
        const txPod = cx + side * 7.2;
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(txPod - 2.4, sy + 2.2, 4.8, 6.8, 1.4);
        ctx.fill();
        ctx.stroke();

        // Thruster exhaust glow when powered & thrusters installed
        if (powered && thrustersTier >= 1) {
          ctx.fillStyle = launchReady ? '#38bdf8' : '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(txPod - 1.6, sy + 9.0);
          ctx.lineTo(txPod + 1.6, sy + 9.0);
          ctx.lineTo(txPod, sy + 9.0 + thrusterLen);
          ctx.closePath();
          ctx.fill();

          if (!lowPerf) {
            ctx.fillStyle = '#bae6fd';
            ctx.beginPath();
            ctx.arc(txPod, sy + 9.4, 1.15, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Optional Chemfuel saddle tanks (tier >= 2)
      if (chemfuelTankTier >= 2) {
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(cx - 10.6, sy - 0.5, 2.2, 5.2);
        ctx.fillRect(cx + 8.4, sy - 0.5, 2.2, 5.2);
      }

      // Sleek swept-wing Gravship hull body
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(cx, sy - 11.5);
      ctx.lineTo(cx + 5.2, sy - 4.2);
      ctx.lineTo(cx + 11.2, sy + 4.8);
      ctx.lineTo(cx + 5.5, sy + 6.8);
      ctx.lineTo(cx - 5.5, sy + 6.8);
      ctx.lineTo(cx - 11.2, sy + 4.8);
      ctx.lineTo(cx - 5.2, sy - 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Upper ceramic hull specular ridge
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(cx, sy - 10.0);
      ctx.lineTo(cx + 3.2, sy - 2.5);
      ctx.lineTo(cx, sy + 5.2);
      ctx.lineTo(cx - 3.2, sy - 2.5);
      ctx.closePath();
      ctx.fill();

      // Forward cockpit canopy glass
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.moveTo(cx, sy - 8.6);
      ctx.lineTo(cx + 2.4, sy - 4.4);
      ctx.lineTo(cx - 2.4, sy - 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(cx - 0.8, sy - 7.2, 1.2, 2.0);

      // Central blue Gravcore reactor glow
      const coreR = 2.4 + gravcoreTier * 0.65;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx, sy + 1.2, coreR + 1.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = powered && gravcoreTier >= 1 ? '#0ea5e9' : '#64748b';
      ctx.beginPath();
      ctx.arc(cx, sy + 1.2, coreR, 0, Math.PI * 2);
      ctx.fill();

      if (powered && gravcoreTier >= 1) {
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.arc(cx, sy + 1.2, Math.max(1.2, coreR * 0.58 + pulse * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }

      // Crew cabin illuminated viewports (tier >= 1)
      if (crewCabinsTier >= 1) {
        const pipCount = Math.min(3, crewCabinsTier);
        ctx.fillStyle = powered ? '#bae6fd' : '#64748b';
        for (let p = 0; p < pipCount; p++) {
          const pxOff = (p - (pipCount - 1) * 0.5) * 2.8;
          ctx.fillRect(cx + pxOff - 0.8, sy - 3.2, 1.6, 1.2);
        }
      }

      // Hull damage scorch mark when hullPct < 50
      if (hullPct < 50) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(cx - 3.5, sy + 2.0);
        ctx.lineTo(cx - 1.2, sy + 4.4);
        ctx.stroke();
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Passive live rendering hook for Wave 38 `livingExpansion.anomalyOdyssey` structures.
 * Reads `state.livingExpansion?.anomalyOdyssey` (or fallback `state.anomalyOdyssey`)
 * directly from GameState. Draws nothing on an empty colony/depot map.
 */
export function drawLiveAnomalyOdyssey(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  colonyPowered: boolean,
  lowPerf: boolean,
  reducedMotion = false
): void {
  const rec = state as unknown as {
    anomalyOdyssey?: Record<string, unknown>;
    livingExpansion?: {
      anomalyOdyssey?: Record<string, unknown>;
    };
  };
  const ao = rec.livingExpansion?.anomalyOdyssey ?? rec.anomalyOdyssey;
  if (!ao || typeof ao !== 'object') return;

  const gridPowered = typeof ao.gridPowered === 'boolean' ? ao.gridPowered : colonyPowered;
  const currentDay =
    typeof ao.day === 'number' && Number.isFinite(ao.day) ? ao.day : state.day;

  // Identify cells with a recent power-loss alarm or escape breach on currentDay
  const dangerCellUids = new Set<string>();
  const recentIncidents = ao.recentIncidents as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(recentIncidents)) {
    for (let i = 0; i < recentIncidents.length; i++) {
      const inc = recentIncidents[i];
      if (!inc || typeof inc.cellUid !== 'string') continue;
      const incDay = typeof inc.day === 'number' && Number.isFinite(inc.day) ? inc.day : -1;
      if (incDay === currentDay && (inc.kind === 'power_loss_alarm' || inc.kind === 'escape_breach')) {
        dangerCellUids.add(inc.cellUid);
      }
    }
  }

  const drawnTileKeys = new Set<string>();
  const shouldSkipTile = (kind: Wave38AnomOdysId, tx: number, ty: number): boolean => {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return true;
    const margin = 3;
    if (tx < minX - margin || tx > maxX + margin || ty < minY - margin || ty > maxY + margin) {
      return true;
    }
    const tileStructType = state.tiles[Math.floor(ty)]?.[Math.floor(tx)]?.structure?.type as string | undefined;
    if (tileStructType === kind) return true;
    const key = `${kind}:${Math.floor(tx)},${Math.floor(ty)}`;
    if (drawnTileKeys.has(key)) return true;
    drawnTileKeys.add(key);
    return false;
  };

  // 1. Optional explicit structures array (void_monolith, containment_cell, bioferrite_harvester, gravship_pad)
  const structures = ao.structures as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(structures)) {
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      if (!s) continue;
      const kind = s.id;
      if (typeof kind !== 'string' || !isWave38AnomOdysType(kind)) continue;
      const tx = typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : NaN;
      const ty = typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : NaN;
      if (shouldSkipTile(kind, tx, ty)) continue;

      drawWave38AnomOdysSprite(ctx, kind, tx * TILE_SIZE, ty * TILE_SIZE, {
        powered: typeof s.powered === 'boolean' ? s.powered : gridPowered,
        monolithLevel: typeof s.monolithLevel === 'number' ? s.monolithLevel : undefined,
        entityId: typeof s.entityId === 'string' || s.entityId === null ? s.entityId : undefined,
        hasHarvester: typeof s.hasHarvester === 'boolean' ? s.hasHarvester : undefined,
        hasInhibitor: typeof s.hasInhibitor === 'boolean' ? s.hasInhibitor : undefined,
        reinforcementLevel: typeof s.reinforcementLevel === 'number' ? s.reinforcementLevel : undefined,
        blackoutDanger: typeof s.blackoutDanger === 'boolean' ? s.blackoutDanger : undefined,
        escapeRiskPct: typeof s.escapeRiskPct === 'number' ? s.escapeRiskPct : undefined,
        agitation: typeof s.agitation === 'number' ? s.agitation : undefined,
        gravcoreTier: typeof s.gravcoreTier === 'number' ? s.gravcoreTier : undefined,
        thrustersTier: typeof s.thrustersTier === 'number' ? s.thrustersTier : undefined,
        chemfuelTankTier: typeof s.chemfuelTankTier === 'number' ? s.chemfuelTankTier : undefined,
        crewCabinsTier: typeof s.crewCabinsTier === 'number' ? s.crewCabinsTier : undefined,
        hullPct: typeof s.hullPct === 'number' ? s.hullPct : undefined,
        expeditionActive: typeof s.expeditionActive === 'boolean' ? s.expeditionActive : undefined,
        time: animTime,
        lowPerf,
        reducedMotion,
        tileX: tx,
        tileY: ty,
      });
    }
  }

  // 2. Void Monolith (when explicitly positioned or awakened level > 0)
  const monolith = ao.monolith as Record<string, unknown> | undefined;
  if (monolith && typeof monolith === 'object') {
    const level = typeof monolith.level === 'number' && Number.isFinite(monolith.level) ? monolith.level : 0;
    const explicitX = typeof monolith.x === 'number' && Number.isFinite(monolith.x) ? monolith.x : NaN;
    const explicitY = typeof monolith.y === 'number' && Number.isFinite(monolith.y) ? monolith.y : NaN;
    const hasExplicitPos = Number.isFinite(explicitX) && Number.isFinite(explicitY);
    if (hasExplicitPos || level > 0) {
      const mx = hasExplicitPos ? explicitX : Math.max(2, Math.floor((state.width || 24) * 0.5) - 5);
      const my = hasExplicitPos ? explicitY : Math.max(2, Math.floor((state.height || 24) * 0.5) - 3);
      if (!shouldSkipTile('void_monolith', mx, my)) {
        drawWave38AnomOdysSprite(ctx, 'void_monolith', mx * TILE_SIZE, my * TILE_SIZE, {
          powered: gridPowered,
          monolithLevel: level,
          time: animTime,
          lowPerf,
          reducedMotion,
          tileX: mx,
          tileY: my,
        });
      }
    }
  }

  // 3. Containment Cells (with attached Bioferrite Harvester siphon & blackout escape danger)
  const cells = ao.cells as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(cells)) {
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell) continue;
      const tx = typeof cell.x === 'number' && Number.isFinite(cell.x) ? cell.x : NaN;
      const ty = typeof cell.y === 'number' && Number.isFinite(cell.y) ? cell.y : NaN;
      if (shouldSkipTile('containment_cell', tx, ty)) continue;

      const uid = typeof cell.uid === 'string' ? cell.uid : '';
      const cellPowered = typeof cell.powered === 'boolean' ? cell.powered : gridPowered;
      const entityId = typeof cell.entityId === 'string' && cell.entityId.length > 0 ? cell.entityId : null;
      const agitation = typeof cell.agitation === 'number' && Number.isFinite(cell.agitation) ? cell.agitation : 0;
      const isDanger =
        Boolean(cell.blackoutDanger) ||
        (!cellPowered && entityId !== null) ||
        agitation >= 60 ||
        (uid.length > 0 && dangerCellUids.has(uid));

      drawWave38AnomOdysSprite(ctx, 'containment_cell', tx * TILE_SIZE, ty * TILE_SIZE, {
        powered: cellPowered,
        entityId,
        hasHarvester: Boolean(cell.hasHarvester),
        hasInhibitor: Boolean(cell.hasInhibitor),
        reinforcementLevel: typeof cell.reinforcementLevel === 'number' ? cell.reinforcementLevel : 0,
        blackoutDanger: isDanger,
        agitation,
        time: animTime,
        lowPerf,
        reducedMotion,
        tileX: tx,
        tileY: ty,
      });
    }
  }

  // 4. Odyssey Modular Gravship & Launch Pad (when explicitly positioned or any module tier > 0)
  const gravship = ao.gravship as Record<string, unknown> | undefined;
  if (gravship && typeof gravship === 'object') {
    const mods = (gravship.modules ?? {}) as Record<string, unknown>;
    const gravcoreTier = typeof mods.gravcore === 'number' && Number.isFinite(mods.gravcore) ? mods.gravcore : 0;
    const thrustersTier = typeof mods.thrusters === 'number' && Number.isFinite(mods.thrusters) ? mods.thrusters : 0;
    const chemfuelTankTier =
      typeof mods.chemfuel_tank === 'number' && Number.isFinite(mods.chemfuel_tank) ? mods.chemfuel_tank : 0;
    const crewCabinsTier =
      typeof mods.crew_cabins === 'number' && Number.isFinite(mods.crew_cabins) ? mods.crew_cabins : 0;
    const hasAnyModule = gravcoreTier + thrustersTier + chemfuelTankTier + crewCabinsTier > 0;
    const explicitX = typeof gravship.x === 'number' && Number.isFinite(gravship.x) ? gravship.x : NaN;
    const explicitY = typeof gravship.y === 'number' && Number.isFinite(gravship.y) ? gravship.y : NaN;
    const hasExplicitPos = Number.isFinite(explicitX) && Number.isFinite(explicitY);

    if (hasExplicitPos || hasAnyModule) {
      const gx = hasExplicitPos ? explicitX : Math.max(2, Math.floor((state.width || 24) * 0.5) + 4);
      const gy = hasExplicitPos ? explicitY : Math.max(2, Math.floor((state.height || 24) * 0.5) - 3);
      if (!shouldSkipTile('gravship_pad', gx, gy)) {
        const hull = typeof gravship.hull === 'number' && Number.isFinite(gravship.hull) ? gravship.hull : 100;
        const maxHull =
          typeof gravship.maxHull === 'number' && Number.isFinite(gravship.maxHull) && gravship.maxHull > 0
            ? gravship.maxHull
            : 100;
        const hullPct = Math.round((hull / maxHull) * 100);
        const expeditionActive = Boolean(gravship.activeExpedition && typeof gravship.activeExpedition === 'object');

        drawWave38AnomOdysSprite(ctx, 'gravship_pad', gx * TILE_SIZE, gy * TILE_SIZE, {
          powered: gridPowered,
          gravcoreTier,
          thrustersTier,
          chemfuelTankTier,
          crewCabinsTier,
          hullPct,
          expeditionActive,
          launchReady: gravcoreTier >= 1 && thrustersTier >= 1 && hullPct >= 30,
          time: animTime,
          lowPerf,
          reducedMotion,
          tileX: gx,
          tileY: gy,
        });
      }
    }
  }
}

// ============================================================================
// Wave 39 — 2.5D Biotech Helper Mechs & Norland Noble Court Sprites
// (mech_gestator, agrihand, lifter, constructoid, Steward gold circlet,
//  Schemer intrigue whisper indicator — deterministic, 0 NaN, Suite 203 clean)
// ============================================================================

export const WAVE39_HELPER_MECH_KINDS = ['agrihand', 'lifter', 'constructoid'] as const;
export type Wave39HelperMechKind = (typeof WAVE39_HELPER_MECH_KINDS)[number];

export const WAVE39_MECHS_COURT_IDS = [
  'mech_gestator',
  'agrihand',
  'lifter',
  'constructoid',
] as const;
export type Wave39MechsCourtId = (typeof WAVE39_MECHS_COURT_IDS)[number];

const WAVE39_MECHS_COURT_SET: ReadonlySet<string> = new Set(WAVE39_MECHS_COURT_IDS);
const WAVE39_HELPER_MECH_SET: ReadonlySet<string> = new Set(WAVE39_HELPER_MECH_KINDS);

export function isWave39MechsCourtType(kind: unknown): kind is Wave39MechsCourtId {
  return typeof kind === 'string' && WAVE39_MECHS_COURT_SET.has(kind);
}

export function isWave39HelperMechType(kind: unknown): kind is Wave39HelperMechKind {
  return typeof kind === 'string' && WAVE39_HELPER_MECH_SET.has(kind);
}

export interface Wave39MechsCourtDrawOptions {
  powered?: boolean;
  /** Mech kind currently gestating inside `mech_gestator` (optional). */
  gestating?: string | null;
  /** Gestation progress 0..1 (optional). */
  progress?: number;
  /** Whether a helper mech is actively working (optional, default true). */
  active?: boolean;
  /** Lifter carrying cargo crate toggle (optional, default true when active). */
  carrying?: boolean;
  /** Constructoid plasma welding torch active toggle (optional, default true when active). */
  welding?: boolean;
  time?: number;
  lowPerf?: boolean;
  reducedMotion?: boolean;
  tileX?: number;
  tileY?: number;
}

export interface Wave39StewardCircletOptions {
  mandateActive?: boolean;
  needsRenewal?: boolean;
  lowPerf?: boolean;
  reducedMotion?: boolean;
}

export interface Wave39SchemerWhisperOptions {
  coupPlotProgress?: number;
  exposed?: boolean;
  lowPerf?: boolean;
  reducedMotion?: boolean;
}

export interface PawnNorlandCourtVisualState {
  isSteward: boolean;
  mandateActive: boolean;
  needsRenewal: boolean;
  isSchemer: boolean;
  coupPlotProgress: number;
  exposed: boolean;
}

/**
 * Pure read-only helper that resolves whether a pawn wears a Norland Noble Steward
 * gold circlet and/or displays a Schemer intrigue whisper indicator.
 * Never mutates state; returns all-false when `norlandCourt` is absent.
 */
export function resolvePawnNorlandCourtVisual(
  state: GameState,
  pawn: Pawn
): PawnNorlandCourtVisualState {
  const empty: PawnNorlandCourtVisualState = {
    isSteward: false,
    mandateActive: false,
    needsRenewal: false,
    isSchemer: false,
    coupPlotProgress: 0,
    exposed: false,
  };
  if (!pawn || pawn.dead) return empty;

  const pawnRec = pawn as unknown as {
    isNobleSteward?: unknown;
    mandateNeedsRenewal?: unknown;
    isCourtSchemer?: unknown;
    coupPlotProgress?: unknown;
    schemerExposed?: unknown;
  };

  let isSteward = pawnRec.isNobleSteward === true;
  let mandateActive = isSteward && pawnRec.mandateNeedsRenewal !== true;
  let needsRenewal = isSteward && pawnRec.mandateNeedsRenewal === true;
  let isSchemer = pawnRec.isCourtSchemer === true;
  let coupPlotProgress =
    typeof pawnRec.coupPlotProgress === 'number' && Number.isFinite(pawnRec.coupPlotProgress)
      ? Math.max(0, Math.min(100, pawnRec.coupPlotProgress))
      : 0;
  let exposed = pawnRec.schemerExposed === true;

  const stateRec = state as unknown as {
    norlandCourt?: Record<string, unknown>;
    livingExpansion?: {
      norlandCourt?: Record<string, unknown>;
    };
  };
  const court = stateRec.livingExpansion?.norlandCourt ?? stateRec.norlandCourt;
  if (!court || typeof court !== 'object') {
    return {
      isSteward,
      mandateActive,
      needsRenewal,
      isSchemer: isSchemer || coupPlotProgress > 0,
      coupPlotProgress,
      exposed,
    };
  }

  const currentDay = finiteOr(state.day, 1);

  // Check Steward mandates
  const mandates = court.mandates as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(mandates)) {
    for (let i = 0; i < mandates.length; i++) {
      const m = mandates[i];
      if (!m || typeof m !== 'object') continue;
      const stewardId = typeof m.stewardId === 'string' ? m.stewardId : '';
      if (stewardId !== pawn.id) continue;
      isSteward = true;
      const expiresDay =
        typeof m.expiresDay === 'number' && Number.isFinite(m.expiresDay)
          ? m.expiresDay
          : currentDay + 3;
      const active = currentDay <= expiresDay;
      mandateActive = active;
      needsRenewal = !active;
      break;
    }
  }

  // Check Noble psyche entries for Schemers (and optional steward role fallback)
  const nobles = court.nobles as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(nobles)) {
    for (let i = 0; i < nobles.length; i++) {
      const n = nobles[i];
      if (!n || typeof n !== 'object') continue;
      const nobleId = typeof n.nobleId === 'string' ? n.nobleId : '';
      const nobleName = typeof n.name === 'string' ? n.name : '';
      const matches =
        (nobleId.length > 0 && nobleId === pawn.id) ||
        (nobleId.length === 0 && nobleName.length > 0 && nobleName === pawn.name);
      if (!matches) continue;

      const progress =
        typeof n.coupPlotProgress === 'number' && Number.isFinite(n.coupPlotProgress)
          ? Math.max(0, Math.min(100, n.coupPlotProgress))
          : 0;
      if (n.isSchemer === true || progress > 0) {
        isSchemer = true;
        coupPlotProgress = Math.max(coupPlotProgress, progress);
      }
      if (n.exposed === true) {
        exposed = true;
      }
      break;
    }
  }

  return {
    isSteward,
    mandateActive,
    needsRenewal,
    isSchemer,
    coupPlotProgress,
    exposed,
  };
}

/**
 * Draws a crisp 2.5D Norland Noble Steward gold circlet above a steward pawn's brow.
 * Active mandates shine with a sapphire crest jewel (`#38bdf8`) and warm golden shimmer;
 * expired mandates awaiting renewal display an urgent amber crest (`#f97316`).
 */
export function drawNobleStewardCirclet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time = 0,
  opts?: Wave39StewardCircletOptions
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = finiteOr(time, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const mandateActive = opts?.mandateActive ?? !(opts?.needsRenewal ?? false);
  const needsRenewal = Boolean(opts?.needsRenewal) || !mandateActive;
  const shimmer = 0.5 + 0.5 * Math.sin(animT * 3.4);

  ctx.save();
  ctx.translate(x, y);

  // Subtle warm golden aura behind active steward circlet (culled in lowPerf)
  if (!lowPerf && mandateActive) {
    const auraR = 9.5 + shimmer * 1.4;
    const aura = ctx.createRadialGradient(0, -1, 1.5, 0, -1, auraR);
    aura.addColorStop(0, `rgba(251, 191, 36, ${(0.28 + shimmer * 0.14).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -1, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Circlet shadow under-rim for 2.5D depth
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 1.0, 6.8, 2.2, 0, Math.PI * 0.92, Math.PI * 2.08);
  ctx.stroke();

  // Main forged gold circlet band
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-6.8, 1.0);
  ctx.lineTo(-5.8, -2.4);
  ctx.lineTo(-3.2, -0.8);
  ctx.lineTo(0, -4.4);
  ctx.lineTo(3.2, -0.8);
  ctx.lineTo(5.8, -2.4);
  ctx.lineTo(6.8, 1.0);
  ctx.quadraticCurveTo(0, 2.6, -6.8, 1.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Specular gold filigree highlight
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-5.4, -0.6);
  ctx.lineTo(0, -3.4);
  ctx.lineTo(5.4, -0.6);
  ctx.stroke();

  // Side gold rivets
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(-4.2, 0.2, 0.9, 0, Math.PI * 2);
  ctx.arc(4.2, 0.2, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Central crest jewel (sapphire when active, amber when mandate needs renewal)
  ctx.fillStyle = needsRenewal ? '#f97316' : '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, -3.1);
  ctx.lineTo(1.7, -1.1);
  ctx.lineTo(0, 0.8);
  ctx.lineTo(-1.7, -1.1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-0.4, -1.5, 0.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a crisp 2.5D Norland Court Schemer intrigue whisper indicator beside a plotting pawn.
 * Renders a velvet-obsidian whisper plume with violet intrigue border, pulsing whisper motes,
 * and an escalated amber-violet warning trim when coup progress >= 50 or exposed.
 */
export function drawSchemerIntrigueWhisper(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time = 0,
  opts?: Wave39SchemerWhisperOptions
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = finiteOr(time, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const coupPlotProgress = Math.max(0, Math.min(100, finiteOr(opts?.coupPlotProgress ?? 0, 0)));
  const escalated = Boolean(opts?.exposed) || coupPlotProgress >= 50;
  const bob = Math.sin(animT * 3.1) * 1.1;

  ctx.save();
  ctx.translate(x, y + bob);

  // Subtle violet shadow-whisper haze (culled in lowPerf)
  if (!lowPerf) {
    const hazeAlpha = escalated ? 0.32 : 0.22;
    const haze = ctx.createRadialGradient(0, 0, 1.5, 0, 0, 10.5);
    haze.addColorStop(0, `rgba(168, 85, 247, ${hazeAlpha.toFixed(3)})`);
    haze.addColorStop(1, 'rgba(30, 27, 75, 0)');
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark obsidian-velvet whisper speech plume with pointed tail
  ctx.fillStyle = '#1e1b4b';
  ctx.strokeStyle = escalated ? '#f59e0b' : '#a855f7';
  ctx.lineWidth = escalated ? 1.3 : 1.05;
  ctx.beginPath();
  ctx.moveTo(-6.2, -4.4);
  ctx.lineTo(6.2, -4.4);
  ctx.quadraticCurveTo(8.0, -4.4, 8.0, -2.6);
  ctx.lineTo(8.0, 2.2);
  ctx.quadraticCurveTo(8.0, 4.0, 6.2, 4.0);
  ctx.lineTo(-1.2, 4.0);
  ctx.lineTo(-4.8, 7.0);
  ctx.lineTo(-4.0, 4.0);
  ctx.lineTo(-6.2, 4.0);
  ctx.quadraticCurveTo(-8.0, 4.0, -8.0, 2.2);
  ctx.lineTo(-8.0, -2.6);
  ctx.quadraticCurveTo(-8.0, -4.4, -6.2, -4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner hooded-eye / intrigue slit motif
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-4.4, -1.6);
  ctx.quadraticCurveTo(0, -3.5, 4.4, -1.6);
  ctx.stroke();

  // 3 deterministic pulsing whisper dots inside plume
  for (let d = 0; d < 3; d++) {
    const phase = 0.55 + 0.45 * Math.sin(animT * 4.2 - d * 1.15);
    const dotX = -3.4 + d * 3.4;
    const dotY = 1.0 - (reducedMotion ? 0 : Math.sin(animT * 4.2 - d * 1.15) * 0.45);
    ctx.fillStyle = escalated && d === 1 ? '#f59e0b' : '#d8b4fe';
    ctx.globalAlpha = Math.max(0.35, Math.min(1, phase));
    ctx.beginPath();
    ctx.arc(dotX, dotY, 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Rising whisper curl mote above plume when !lowPerf
  if (!lowPerf) {
    const cycle = reducedMotion ? 0.35 : (animT * 0.65) % 1;
    const curlAlpha = Math.max(0.12, Math.sin(cycle * Math.PI) * 0.78);
    ctx.strokeStyle = `rgba(216, 180, 254, ${curlAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(2.4, -5.2 - cycle * 4.2);
    ctx.quadraticCurveTo(4.6, -7.0 - cycle * 4.2, 2.0, -8.8 - cycle * 4.2);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Passive drawPawnBody hook for Wave 39 Norland Noble Court indicators.
 * Draws zero ops when the pawn has no Steward mandate or Schemer intrigue status.
 */
function drawPawnNorlandCourtIndicators(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  pawn: Pawn,
  px: number,
  py: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion: boolean
): void {
  const role = resolvePawnNorlandCourtVisual(state, pawn);
  if (!role.isSteward && !role.isSchemer) return;

  if (role.isSteward) {
    drawNobleStewardCirclet(ctx, px, py - 15.5, animTime, {
      mandateActive: role.mandateActive,
      needsRenewal: role.needsRenewal,
      lowPerf,
      reducedMotion,
    });
  }
  if (role.isSchemer) {
    drawSchemerIntrigueWhisper(ctx, px + 10.5, py - 21.5, animTime, {
      coupPlotProgress: role.coupPlotProgress,
      exposed: role.exposed,
      lowPerf,
      reducedMotion,
    });
  }
}

/**
 * Draws a crisp 2.5D Biotech Helper Mech (`agrihand`, `lifter`, or `constructoid`)
 * or `mech_gestator` gestation vat at top-left tile pixel coordinates `(px, py)`.
 * Strictly deterministic (zero unseeded PRNG), NaN-safe, lowPerf-culled, and Suite-203 color-safe.
 */
export function drawWave39MechsCourtSprite(
  ctx: CanvasRenderingContext2D,
  kind: Wave39MechsCourtId,
  px: number,
  py: number,
  opts?: Wave39MechsCourtDrawOptions
): void {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const safeTime = finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const animT = reducedMotion ? 0 : safeTime;
  const powered = opts?.powered ?? true;
  const active = opts?.active ?? true;
  const progress = Math.max(0, Math.min(1, finiteOr(opts?.progress ?? 0.65, 0.65)));
  const gestating = typeof opts?.gestating === 'string' && opts.gestating.length > 0 ? opts.gestating : null;

  const tx = finiteOr(opts?.tileX ?? Math.round(px / TILE_SIZE), 0);
  const ty = finiteOr(opts?.tileY ?? Math.round(py / TILE_SIZE), 0);
  const seed = tileHash(tx, ty);

  const cx = px + TILE_SIZE * 0.5;
  const cy = py + TILE_SIZE * 0.5;

  ctx.save();

  switch (kind) {
    case 'mech_gestator': {
      const pulse = 0.5 + 0.5 * Math.sin(animT * 2.8 + seed * Math.PI * 2);

      // Ambient cyan gestation glow aura (culled in lowPerf or unpowered)
      if (powered && !lowPerf) {
        const auraR = 15.5 + pulse * 2.4;
        const aura = ctx.createRadialGradient(cx, cy - 2, 2.5, cx, cy - 2, auraR);
        aura.addColorStop(0, `rgba(34, 211, 238, ${(0.34 + pulse * 0.16).toFixed(3)})`);
        aura.addColorStop(0.6, 'rgba(6, 182, 212, 0.14)');
        aura.addColorStop(1, 'rgba(8, 51, 68, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy - 2, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground contact shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 3.6, 12.6, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Reinforced steel pedestal plinth (2.5D beveled base)
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.fillRect(px + 4.5, py + 21.5, 23, 7.2);
      ctx.strokeRect(px + 4.5, py + 21.5, 23, 7.2);

      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 5.8, py + 19.2, 20.4, 3.2);

      // Left & right coolant manifold pipes
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(px + 6.5, py + 21);
      ctx.lineTo(px + 5.2, py + 11.5);
      ctx.lineTo(px + 8.5, py + 8.2);
      ctx.moveTo(px + 25.5, py + 21);
      ctx.lineTo(px + 26.8, py + 11.5);
      ctx.lineTo(px + 23.5, py + 8.2);
      ctx.stroke();

      // Corner hazard studs
      ctx.fillStyle = '#d97706';
      ctx.fillRect(px + 5.8, py + 25.6, 2.2, 1.8);
      ctx.fillRect(px + 24.0, py + 25.6, 2.2, 1.8);

      // Central cylindrical cyan gestation vat chamber
      const vatX = px + 9.0;
      const vatY = py + 5.8;
      const vatW = 14.0;
      const vatH = 14.2;

      ctx.fillStyle = powered ? '#083344' : '#1e293b';
      ctx.fillRect(vatX, vatY, vatW, vatH);

      if (powered) {
        const vatGrad = ctx.createLinearGradient(vatX, vatY, vatX + vatW, vatY + vatH);
        vatGrad.addColorStop(0, '#0e7490');
        vatGrad.addColorStop(0.5, '#06b6d4');
        vatGrad.addColorStop(1, '#22d3ee');
        ctx.fillStyle = vatGrad;
        ctx.fillRect(vatX + 1.0, vatY + 1.0, vatW - 2.0, vatH - 2.0);
      } else {
        ctx.fillStyle = '#334155';
        ctx.fillRect(vatX + 1.0, vatY + 1.0, vatW - 2.0, vatH - 2.0);
      }

      // Suspended mech core silhouette inside the vat
      ctx.fillStyle = powered ? '#083344' : '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx, vatY + 7.2 + Math.sin(animT * 2.0 + seed * 4) * 0.7, 3.2, 4.1, 0, 0, Math.PI * 2);
      ctx.fill();

      // Inner mech optical dot inside gestation vat
      ctx.fillStyle = gestating === 'agrihand'
        ? '#10b981'
        : gestating === 'lifter'
          ? '#f59e0b'
          : powered
            ? '#67e8f9'
            : '#64748b';
      ctx.beginPath();
      ctx.arc(cx, vatY + 6.4, 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Rising deterministic bubble motes inside the cyan gestation vat
      if (powered) {
        const bubbleCount = lowPerf ? 2 : 5;
        for (let b = 0; b < bubbleCount; b++) {
          const phase = reducedMotion
            ? ((b + 0.35) / bubbleCount) % 1
            : (animT * (0.42 + b * 0.08) + seed * 3.7 + b * 0.23) % 1;
          const bx = vatX + 2.6 + ((b * 3.1 + seed * 7) % (vatW - 5.2)) + Math.sin(phase * Math.PI * 2 + b) * 0.7;
          const by = vatY + vatH - 2.0 - phase * (vatH - 3.6);
          const br = b % 2 === 0 ? 1.05 : 0.75;
          ctx.fillStyle = b % 2 === 0 ? '#a5f3fc' : '#67e8f9';
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Glass tube specular highlight & frame
      ctx.strokeStyle = powered ? '#67e8f9' : '#475569';
      ctx.lineWidth = 1.0;
      ctx.strokeRect(vatX, vatY, vatW, vatH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(vatX + 2.2, vatY + 2.0);
      ctx.lineTo(vatX + 2.2, vatY + vatH - 2.0);
      ctx.stroke();

      // Top armored dome cap & neural status beacon
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(px + 8.0, py + 6.0);
      ctx.lineTo(px + 10.5, py + 2.6);
      ctx.lineTo(px + 21.5, py + 2.6);
      ctx.lineTo(px + 24.0, py + 6.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = powered ? '#22d3ee' : '#64748b';
      ctx.beginPath();
      ctx.arc(cx, py + 3.8, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Front pedestal gestation progress bar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 10.0, py + 23.2, 12.0, 2.4);
      if (powered && progress > 0) {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(px + 10.4, py + 23.6, Math.max(1.2, 11.2 * progress), 1.6);
      }
      break;
    }

    case 'agrihand': {
      // Emerald Biotech Farming Bot
      const bob = active ? Math.sin(animT * 3.8 + seed * 6) * 0.9 : 0;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 5.2, 8.6, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle emerald work aura (culled in lowPerf)
      if (active && !lowPerf) {
        const aura = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 12.5);
        aura.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
        aura.addColorStop(1, 'rgba(6, 78, 59, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy + bob, 12.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(cx, cy + bob);

      // Tracked undercarriage
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-7.2, 5.2, 14.4, 3.8);
      ctx.strokeRect(-7.2, 5.2, 14.4, 3.8);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-5.6, 6.2, 3.0, 1.8);
      ctx.fillRect(2.6, 6.2, 3.0, 1.8);

      // Emerald rounded chassis torso + seed hopper
      ctx.fillStyle = '#059669';
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-6.4, 5.2);
      ctx.lineTo(-5.8, -2.6);
      ctx.quadraticCurveTo(0, -6.2, 5.8, -2.6);
      ctx.lineTo(6.4, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lighter emerald chest armor plate
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-4.2, -1.2, 8.4, 4.8);

      // Rounded dome head with bright emerald optical visor
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, -4.4, 4.4, Math.PI, Math.PI * 2);
      ctx.lineTo(4.4, -2.4);
      ctx.lineTo(-4.4, -2.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#34d399';
      ctx.fillRect(-3.1, -5.1, 6.2, 2.0);
      ctx.fillStyle = '#6ee7b7';
      ctx.fillRect(-1.8, -4.7, 3.6, 1.0);

      // Small botanical sensor antenna
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, -8.8);
      ctx.lineTo(0, -11.4);
      ctx.stroke();
      ctx.fillStyle = '#6ee7b7';
      ctx.beginPath();
      ctx.arc(0, -11.6, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Articulated twin cultivator / pruning claws
      const clawWave = active ? Math.sin(animT * 5.2 + seed * 5) * 1.1 : 0;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-5.8, 0.2);
      ctx.lineTo(-9.4, 2.4 + clawWave);
      ctx.lineTo(-8.2, 4.8 + clawWave);
      ctx.moveTo(5.8, 0.2);
      ctx.lineTo(9.4, 2.4 - clawWave);
      ctx.lineTo(8.2, 4.8 - clawWave);
      ctx.stroke();

      // Emerald pruning tips
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(-8.2, 5.0 + clawWave, 1.25, 0, Math.PI * 2);
      ctx.arc(8.2, 5.0 - clawWave, 1.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'lifter': {
      // Amber Biotech Cargo Loader Bot
      const bob = active ? Math.sin(animT * 3.0 + seed * 5) * 0.7 : 0;
      const carrying = opts?.carrying ?? active;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.40)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 4.8, 9.6, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle amber work beacon aura (culled in lowPerf)
      if (active && !lowPerf) {
        const aura = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 12.2);
        aura.addColorStop(0, 'rgba(245, 158, 11, 0.24)');
        aura.addColorStop(1, 'rgba(120, 53, 15, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy + bob, 12.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(cx, cy + bob);

      // Heavy dual-tread wheeled base
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-8.4, 4.8, 16.8, 4.4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-7.2, 5.8, 4.2, 2.4);
      ctx.fillRect(3.0, 5.8, 4.2, 2.4);

      // Broad industrial amber loader hull
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-7.4, -4.0, 14.8, 9.2);
      ctx.strokeRect(-7.4, -4.0, 14.8, 9.2);

      // Bright amber front cowling & dark slate hazard bar
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-5.8, -2.6, 11.6, 5.6);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-6.4, 3.2, 12.8, 1.6);

      // Armored optical head visor
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-4.6, -7.8, 9.2, 4.0);
      ctx.strokeRect(-4.6, -7.8, 9.2, 4.0);

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-3.4, -6.6, 6.8, 1.7);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-2.0, -6.3, 4.0, 0.9);

      // Top amber warning light
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, -9.2, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Front hydraulic cargo-clamp arms
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7.4, -0.4);
      ctx.lineTo(-10.2, 1.4);
      ctx.lineTo(-7.8, 3.6);
      ctx.moveTo(7.4, -0.4);
      ctx.lineTo(10.2, 1.4);
      ctx.lineTo(7.8, 3.6);
      ctx.stroke();

      // Strapped cargo crate held in front clamps when carrying
      if (carrying) {
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.9;
        ctx.fillRect(-4.2, -0.6, 8.4, 4.8);
        ctx.strokeRect(-4.2, -0.6, 8.4, 4.8);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(-0.8, -0.6, 1.6, 4.8);
      }
      break;
    }

    case 'constructoid': {
      // Cyan Biotech Welding & Construction Bot
      const bob = active ? Math.sin(animT * 4.2 + seed * 7) * 0.85 : 0;
      const welding = opts?.welding ?? active;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx, py + TILE_SIZE - 5.0, 8.8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cyan welding glow aura (culled in lowPerf)
      if (welding && !lowPerf) {
        const sparkPulse = 0.5 + 0.5 * Math.sin(animT * 9.5 + seed * 11);
        const aura = ctx.createRadialGradient(cx + 8, cy + 2 + bob, 1.5, cx + 8, cy + 2 + bob, 9.5 + sparkPulse * 2.5);
        aura.addColorStop(0, `rgba(186, 230, 253, ${(0.42 + sparkPulse * 0.22).toFixed(3)})`);
        aura.addColorStop(0.55, 'rgba(56, 189, 248, 0.22)');
        aura.addColorStop(1, 'rgba(12, 74, 110, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx + 8, cy + 2 + bob, 9.5 + sparkPulse * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(cx, cy + bob);

      // Gyro-wheel stabilizer base
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.ellipse(0, 6.8, 6.2, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sleek cobalt-cyan precision chassis
      ctx.fillStyle = '#0284c7';
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-6.2, 5.2);
      ctx.lineTo(-6.8, -2.2);
      ctx.lineTo(-3.8, -5.2);
      ctx.lineTo(3.8, -5.2);
      ctx.lineTo(6.8, -2.2);
      ctx.lineTo(6.2, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cyan armor chest core
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(-4.2, -1.8, 8.4, 5.0);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-2.6, -0.6, 5.2, 2.2);

      // Angular scanner head & glowing cyan visor
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-4.4, -8.8, 8.8, 3.8);
      ctx.strokeRect(-4.4, -8.8, 8.8, 3.8);

      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-3.4, -7.7, 6.8, 1.8);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(-1.8, -7.3, 3.6, 0.9);

      // Left rivet-clamp arm + right plasma welding torch arm
      const torchAngle = welding ? Math.sin(animT * 7.5 + seed * 9) * 0.8 : 0;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6.4, -0.2);
      ctx.lineTo(-9.6, 1.8);
      ctx.lineTo(-8.4, 3.8);
      ctx.moveTo(6.4, -0.4);
      ctx.lineTo(10.0, 1.2 + torchAngle);
      ctx.stroke();

      // Cyan plasma welding spark flare at torch tip
      if (welding) {
        const sparkR = lowPerf ? 1.8 : 2.3 + Math.abs(Math.sin(animT * 11.0 + seed * 13)) * 1.1;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(10.4, 1.4 + torchAngle, sparkR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.arc(10.4, 1.4 + torchAngle, sparkR * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Convenience helper for drawing an active Biotech Helper Mech centered at pixel `(cx, cy)`.
 */
export function drawWave39HelperMechSprite(
  ctx: CanvasRenderingContext2D,
  kind: Wave39HelperMechKind,
  cx: number,
  cy: number,
  opts?: Wave39MechsCourtDrawOptions
): void {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  drawWave39MechsCourtSprite(ctx, kind, cx - TILE_SIZE * 0.5, cy - TILE_SIZE * 0.5, opts);
}

/**
 * Passive live rendering hook for Wave 39 `livingExpansion.norlandCourt` Biotech Helper Mechs
 * and `mech_gestator` gestation vat.
 * Reads `state.livingExpansion?.norlandCourt` (or fallback `state.norlandCourt`) cleanly
 * with zero mutation and zero runtime-bridge imports. Draws nothing on empty state.
 */
export function drawLiveMechsCourt(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  colonyPowered: boolean,
  lowPerf: boolean,
  reducedMotion = false
): void {
  const rec = state as unknown as {
    norlandCourt?: Record<string, unknown>;
    livingExpansion?: {
      norlandCourt?: Record<string, unknown>;
      helperMechs?: unknown;
    };
  };
  const court = rec.livingExpansion?.norlandCourt ?? rec.norlandCourt;
  if (!court || typeof court !== 'object') return;

  const mapW = Math.max(8, finiteOr(state.width, 24));
  const mapH = Math.max(8, finiteOr(state.height, 24));
  const defaultBaseX = Math.max(2, Math.floor(mapW * 0.5) - 2);
  const defaultBaseY = Math.max(2, Math.floor(mapH * 0.5) + 2);

  const drawnTileKeys = new Set<string>();
  const shouldSkipTile = (kind: Wave39MechsCourtId, tx: number, ty: number): boolean => {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return true;
    const margin = 3;
    if (tx < minX - margin || tx > maxX + margin || ty < minY - margin || ty > maxY + margin) {
      return true;
    }
    const tileStructType = state.tiles[Math.floor(ty)]?.[Math.floor(tx)]?.structure?.type as string | undefined;
    if (tileStructType === kind) return true;
    const key = `${kind}:${Math.floor(tx)},${Math.floor(ty)}`;
    if (drawnTileKeys.has(key)) return true;
    drawnTileKeys.add(key);
    return false;
  };

  // 1. Optional explicit structures array (e.g. mech_gestator)
  const structures = court.structures as Array<Record<string, unknown>> | undefined;
  let gestatorDrawn = false;
  if (Array.isArray(structures)) {
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      if (!s || typeof s !== 'object') continue;
      const rawKind = s.id ?? s.type;
      if (!isWave39MechsCourtType(rawKind)) continue;
      const tx = typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : NaN;
      const ty = typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : NaN;
      if (shouldSkipTile(rawKind, tx, ty)) continue;
      if (rawKind === 'mech_gestator') gestatorDrawn = true;
      drawWave39MechsCourtSprite(ctx, rawKind, tx * TILE_SIZE, ty * TILE_SIZE, {
        powered: typeof s.powered === 'boolean' ? s.powered : colonyPowered,
        gestating: typeof s.gestating === 'string' || s.gestating === null ? s.gestating : undefined,
        progress: typeof s.progress === 'number' ? s.progress : undefined,
        active: typeof s.active === 'boolean' ? s.active : true,
        time: animTime,
        lowPerf,
        reducedMotion,
        tileX: tx,
        tileY: ty,
      });
    }
  }

  // 2. Collect active Biotech Helper Mechs from array or count map
  interface ResolvedMechEntry {
    kind: Wave39HelperMechKind;
    id: string;
    x?: number;
    y?: number;
    active: boolean;
  }
  const activeMechs: ResolvedMechEntry[] = [];
  const rawMechs = court.helperMechs ?? court.mechs ?? rec.livingExpansion?.helperMechs;

  if (Array.isArray(rawMechs)) {
    for (let i = 0; i < rawMechs.length && activeMechs.length < 6; i++) {
      const item = rawMechs[i];
      if (typeof item === 'string' && isWave39HelperMechType(item)) {
        activeMechs.push({ kind: item, id: `${item}-${i}`, active: true });
      } else if (item && typeof item === 'object') {
        const m = item as Record<string, unknown>;
        const rawKind = m.kind ?? m.type ?? m.mechType;
        if (!isWave39HelperMechType(rawKind)) continue;
        if (m.active === false || m.status === 'destroyed' || m.status === 'offline') continue;
        activeMechs.push({
          kind: rawKind,
          id: typeof m.id === 'string' ? m.id : `${rawKind}-${i}`,
          x: typeof m.x === 'number' && Number.isFinite(m.x) ? m.x : undefined,
          y: typeof m.y === 'number' && Number.isFinite(m.y) ? m.y : undefined,
          active: m.working !== false,
        });
      }
    }
  } else if (rawMechs && typeof rawMechs === 'object') {
    const countMap = rawMechs as Record<string, unknown>;
    for (const kind of WAVE39_HELPER_MECH_KINDS) {
      const rawCount = countMap[kind];
      const count =
        typeof rawCount === 'number' && Number.isFinite(rawCount)
          ? Math.max(0, Math.min(3, Math.floor(rawCount)))
          : 0;
      for (let c = 0; c < count && activeMechs.length < 6; c++) {
        activeMechs.push({ kind, id: `${kind}-${c}`, active: true });
      }
    }
  }

  // 3. Mech Gestator vat (when explicitly configured or when active helper mechs exist)
  const gestatorRec = (court.mechGestator ?? court.gestator) as Record<string, unknown> | undefined;
  const hasGestatorObj = Boolean(gestatorRec && typeof gestatorRec === 'object');
  const gestatorBuilt = hasGestatorObj
    ? gestatorRec!.built !== false
    : activeMechs.length > 0;

  let gestatorX = defaultBaseX;
  let gestatorY = defaultBaseY;
  if (!gestatorDrawn && gestatorBuilt) {
    const gx =
      hasGestatorObj && typeof gestatorRec!.x === 'number' && Number.isFinite(gestatorRec!.x)
        ? gestatorRec!.x
        : defaultBaseX;
    const gy =
      hasGestatorObj && typeof gestatorRec!.y === 'number' && Number.isFinite(gestatorRec!.y)
        ? gestatorRec!.y
        : defaultBaseY;
    gestatorX = gx;
    gestatorY = gy;
    if (!shouldSkipTile('mech_gestator', gx, gy)) {
      drawWave39MechsCourtSprite(ctx, 'mech_gestator', gx * TILE_SIZE, gy * TILE_SIZE, {
        powered:
          hasGestatorObj && typeof gestatorRec!.powered === 'boolean'
            ? gestatorRec!.powered
            : colonyPowered,
        gestating:
          hasGestatorObj && typeof gestatorRec!.gestating === 'string'
            ? gestatorRec!.gestating
            : activeMechs[0]?.kind ?? null,
        progress:
          hasGestatorObj && typeof gestatorRec!.progress === 'number'
            ? gestatorRec!.progress
            : activeMechs.length > 0
              ? 1
              : 0.5,
        time: animTime,
        lowPerf,
        reducedMotion,
        tileX: gx,
        tileY: gy,
      });
    }
  }

  // 4. Render active Biotech Helper Mechs with deterministic patrol offsets
  const safeAnimT = reducedMotion ? 0 : finiteOr(animTime, 0);
  for (let i = 0; i < activeMechs.length; i++) {
    const mech = activeMechs[i];
    const hash = pawnIdHash(mech.id);
    const orbitAngle = hash * Math.PI * 2 + safeAnimT * 0.22 + i * 2.094;
    const orbitRadius = 1.45 + (i % 3) * 0.55;
    const tx = mech.x !== undefined ? mech.x : gestatorX + Math.cos(orbitAngle) * orbitRadius;
    const ty = mech.y !== undefined ? mech.y : gestatorY + Math.sin(orbitAngle) * orbitRadius;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
    const margin = 3;
    if (tx < minX - margin || tx > maxX + margin || ty < minY - margin || ty > maxY + margin) {
      continue;
    }
    drawWave39MechsCourtSprite(ctx, mech.kind, tx * TILE_SIZE, ty * TILE_SIZE, {
      powered: colonyPowered,
      active: mech.active,
      carrying: mech.kind === 'lifter' && mech.active,
      welding: mech.kind === 'constructoid' && mech.active,
      time: animTime,
      lowPerf,
      reducedMotion,
      tileX: Math.round(tx),
      tileY: Math.round(ty),
    });
  }
}

// ============================================================================
// Wave 41 Track 2 — 2.5D Strategic Enemy Sieges, Sappers & Breachers FX
//
// Passively renders `livingExpansion.strategicSiege` (full state, compact wire,
// or JSON string) with zero runtime-bridge imports, zero state mutation,
// zero non-seeded RNG, zero NaN draw coordinates, `lowPerf`/`reducedMotion`
// awareness, and 0 draw calls when no siege is active.
// ============================================================================

export const WAVE41_SIEGE_FX_KINDS = [
  'siege_staging_camp',
  'incoming_shell_reticle',
  'arcing_mortar_tracer',
  'sapper_tunnel_sparks',
  'breacher_emp_shockwave',
  'breacher_axe_flash',
] as const;

export type Wave41SiegeFxKind = (typeof WAVE41_SIEGE_FX_KINDS)[number];

export interface Wave41SiegeDrawOptions {
  time?: number;
  lowPerf?: boolean;
  reducedMotion?: boolean;
  shellKind?: 'he' | 'incendiary';
  progress?: number;
  blastRadiusTiles?: number;
  empRadiusTiles?: number;
  intensity?: number;
  hpRatio?: number;
  operational?: boolean;
  stunned?: boolean;
  breached?: boolean;
  ammoCookoff?: boolean;
  seedSalt?: number;
  approachPath?: ReadonlyArray<{ x: number; y: number }>;
}

export interface Wave41SiegeSandbagInput {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

export interface Wave41SiegeMortarInput {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  operational: boolean;
  stunnedSec: number;
  shellsFired: number;
}

export interface Wave41SiegeCampRenderInput {
  id: string;
  x: number;
  y: number;
  flank: 'N' | 'S' | 'E' | 'W';
  status: string;
  shellIntervalSec: number;
  shellTimerSec: number;
  heShells: number;
  incendiaryShells: number;
  ammoCookoffTriggered: boolean;
  sandbags: Wave41SiegeSandbagInput[];
  mortars: Wave41SiegeMortarInput[];
}

export interface Wave41SapperOpRenderInput {
  targetWallX: number;
  targetWallY: number;
  targetWallHp: number;
  targetWallMaxHp: number;
  breached: boolean;
  approachPath: Array<{ x: number; y: number }>;
}

export interface Wave41BreacherOpRenderInput {
  dropCenterX: number;
  dropCenterY: number;
  podsLanded: boolean;
  empDetonations: number;
  empGrenadesRemaining: number;
  breachingAxeWallHits: number;
  shieldLockoutTimerSec: number;
  stunnedTurretTimerSec: number;
  disabledConduitTimerSec: number;
}

export interface Wave41ResolvedStrategicSiegeVisual {
  raidId: string;
  archetype: 'direct_assault' | 'wall_sapper' | 'mortar_siege' | 'drop_pod_breacher';
  phase: string;
  flank: 'N' | 'S' | 'E' | 'W';
  elapsedSec: number;
  raidersAlive: number;
  siegeCamp: Wave41SiegeCampRenderInput | null;
  sapperOp: Wave41SapperOpRenderInput | null;
  breacherOp: Wave41BreacherOpRenderInput | null;
  incomingTarget: { x: number; y: number; shellKind: 'he' | 'incendiary' } | null;
}

const WAVE41_ARCHETYPE_CODES = [
  'direct_assault',
  'wall_sapper',
  'mortar_siege',
  'drop_pod_breacher',
] as const;
const WAVE41_FLANK_CODES = ['N', 'S', 'E', 'W'] as const;
const WAVE41_CAMP_STATUS_CODES = [
  'staging',
  'shelling',
  'assaulting',
  'counter_battered',
  'defeated',
] as const;
const WAVE41_RAID_PHASE_CODES = [
  'approaching',
  'staging',
  'shelling',
  'sapping_wall',
  'breaching_drop',
  'assaulting',
  'counter_battered',
  'repelled',
] as const;

const WAVE41_DEFAULT_SANDBAG_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

function clamp01W41(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function asFlankW41(v: unknown): 'N' | 'S' | 'E' | 'W' {
  if (v === 'N' || v === 'S' || v === 'E' || v === 'W') return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return WAVE41_FLANK_CODES[Math.max(0, Math.min(3, Math.floor(v)))] ?? 'N';
  }
  return 'N';
}

function asArchetypeW41(
  v: unknown
): 'direct_assault' | 'wall_sapper' | 'mortar_siege' | 'drop_pod_breacher' {
  if (
    v === 'direct_assault' ||
    v === 'wall_sapper' ||
    v === 'mortar_siege' ||
    v === 'drop_pod_breacher'
  ) {
    return v;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    return WAVE41_ARCHETYPE_CODES[Math.max(0, Math.min(3, Math.floor(v)))] ?? 'direct_assault';
  }
  return 'direct_assault';
}

/**
 * Pure read-only parser for `state.livingExpansion?.strategicSiege` (or fallback
 * `state.strategicSiege`). Supports full `StrategicSiegeState`, compact wire
 * `{ v, st, ar }`, serialized JSON string, or direct `ActiveStrategicRaid`.
 * Returns `null` when no siege is active.
 */
export function resolveLiveStrategicSiegeVisual(
  state: GameState
): Wave41ResolvedStrategicSiegeVisual | null {
  const rec = state as unknown as {
    strategicSiege?: unknown;
    livingExpansion?: { strategicSiege?: unknown };
  };
  let raw: unknown = rec.livingExpansion?.strategicSiege ?? rec.strategicSiege;
  if (!raw) return null;

  if (typeof raw === 'string') {
    if (raw.length < 4 || raw.indexOf('{') < 0) return null;
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  let raidRec: Record<string, unknown> | null = null;
  let isWire = false;

  if (typeof obj.v === 'number' && 'ar' in obj) {
    if (!obj.ar || typeof obj.ar !== 'object') return null;
    raidRec = obj.ar as Record<string, unknown>;
    isWire = true;
  } else if ('activeRaid' in obj) {
    if (!obj.activeRaid || typeof obj.activeRaid !== 'object') return null;
    raidRec = obj.activeRaid as Record<string, unknown>;
  } else if (
    typeof obj.archetype === 'string' &&
    ('siegeCamp' in obj || 'sapperOp' in obj || 'breacherOp' in obj || 'phase' in obj)
  ) {
    raidRec = obj;
  } else {
    return null;
  }

  const phase = isWire
    ? WAVE41_RAID_PHASE_CODES[Math.max(0, Math.floor(finiteOr(Number(raidRec.ph), 0)))] ?? 'approaching'
    : typeof raidRec.phase === 'string'
      ? raidRec.phase
      : 'approaching';
  if (phase === 'repelled' || phase === 'defeated') return null;

  const archetype = isWire ? asArchetypeW41(raidRec.a) : asArchetypeW41(raidRec.archetype);
  const flank = isWire ? asFlankW41(raidRec.fl) : asFlankW41(raidRec.flank);
  const raidId = String((isWire ? raidRec.i : raidRec.id) ?? 'siege-active');
  const elapsedSec = Math.max(0, finiteOr(Number(isWire ? raidRec.el : raidRec.elapsedSec), 0));
  const raidersAlive = Math.max(
    0,
    Math.floor(finiteOr(Number(isWire ? raidRec.ra : raidRec.raidersAlive), 1))
  );

  // Decode siegeCamp
  let siegeCamp: Wave41SiegeCampRenderInput | null = null;
  const rawCamp = (isWire ? raidRec.sc : raidRec.siegeCamp) as Record<string, unknown> | null | undefined;
  if (rawCamp && typeof rawCamp === 'object') {
    const campStatus = isWire
      ? WAVE41_CAMP_STATUS_CODES[Math.max(0, Math.floor(finiteOr(Number(rawCamp.st), 0)))] ?? 'staging'
      : typeof rawCamp.status === 'string'
        ? rawCamp.status
        : 'staging';
    if (campStatus !== 'defeated') {
      const cx = finiteOr(Number(rawCamp.x), Math.floor(finiteOr(state.width, 32) * 0.5));
      const cy = finiteOr(Number(rawCamp.y), 4);
      const rawBags = (isWire ? rawCamp.sb : rawCamp.sandbags) as unknown;
      const sandbags: Wave41SiegeSandbagInput[] = [];
      if (Array.isArray(rawBags)) {
        for (let i = 0; i < rawBags.length && sandbags.length < 8; i++) {
          const item = rawBags[i];
          if (Array.isArray(item)) {
            sandbags.push({
              id: String(item[0] ?? `sb-${i}`),
              x: finiteOr(Number(item[1]), cx),
              y: finiteOr(Number(item[2]), cy),
              hp: Math.max(0, finiteOr(Number(item[3]), 180)),
              maxHp: 180,
            });
          } else if (item && typeof item === 'object') {
            const b = item as Record<string, unknown>;
            sandbags.push({
              id: String(b.id ?? `sb-${i}`),
              x: finiteOr(Number(b.x), cx),
              y: finiteOr(Number(b.y), cy),
              hp: Math.max(0, finiteOr(Number(b.hp), 180)),
              maxHp: Math.max(1, finiteOr(Number(b.maxHp), 180)),
            });
          }
        }
      }
      const rawMortars = (isWire ? rawCamp.mt : rawCamp.mortars) as unknown;
      const mortars: Wave41SiegeMortarInput[] = [];
      if (Array.isArray(rawMortars)) {
        for (let i = 0; i < rawMortars.length && mortars.length < 4; i++) {
          const item = rawMortars[i];
          if (Array.isArray(item)) {
            mortars.push({
              id: String(item[0] ?? `mt-${i}`),
              x: finiteOr(Number(item[1]), cx),
              y: finiteOr(Number(item[2]), cy),
              hp: Math.max(0, finiteOr(Number(item[3]), 240)),
              maxHp: 240,
              operational: Boolean(item[4]),
              stunnedSec: Math.max(0, finiteOr(Number(item[5]), 0)),
              shellsFired: Math.max(0, Math.floor(finiteOr(Number(item[6]), 0))),
            });
          } else if (item && typeof item === 'object') {
            const m = item as Record<string, unknown>;
            mortars.push({
              id: String(m.id ?? `mt-${i}`),
              x: finiteOr(Number(m.x), cx),
              y: finiteOr(Number(m.y), cy),
              hp: Math.max(0, finiteOr(Number(m.hp), 240)),
              maxHp: Math.max(1, finiteOr(Number(m.maxHp), 240)),
              operational: m.operational !== false,
              stunnedSec: Math.max(0, finiteOr(Number(m.stunnedSec), 0)),
              shellsFired: Math.max(0, Math.floor(finiteOr(Number(m.shellsFired), 0))),
            });
          }
        }
      }
      siegeCamp = {
        id: String((isWire ? rawCamp.i : rawCamp.id) ?? 'camp-1'),
        x: cx,
        y: cy,
        flank: asFlankW41(isWire ? rawCamp.fl : rawCamp.flank),
        status: campStatus,
        shellIntervalSec: Math.max(1, finiteOr(Number(isWire ? rawCamp.si : rawCamp.shellIntervalSec), 18)),
        shellTimerSec: Math.max(0, finiteOr(Number(isWire ? rawCamp.tm : rawCamp.shellTimerSec), 0)),
        heShells: Math.max(0, Math.floor(finiteOr(Number(isWire ? rawCamp.he : rawCamp.heShells), 0))),
        incendiaryShells: Math.max(
          0,
          Math.floor(finiteOr(Number(isWire ? rawCamp.ic : rawCamp.incendiaryShells), 0))
        ),
        ammoCookoffTriggered: Boolean(isWire ? rawCamp.ck : rawCamp.ammoCookoffTriggered),
        sandbags,
        mortars,
      };
    }
  }

  // Decode sapperOp
  let sapperOp: Wave41SapperOpRenderInput | null = null;
  const rawSap = (isWire ? raidRec.sp : raidRec.sapperOp) as Record<string, unknown> | null | undefined;
  if (rawSap && typeof rawSap === 'object') {
    const wx = finiteOr(Number(isWire ? rawSap.wx : rawSap.targetWallX), NaN);
    const wy = finiteOr(Number(isWire ? rawSap.wy : rawSap.targetWallY), NaN);
    if (Number.isFinite(wx) && Number.isFinite(wy)) {
      const rawPath = (isWire ? rawSap.ap : rawSap.approachPath) as unknown;
      const approachPath: Array<{ x: number; y: number }> = [];
      if (Array.isArray(rawPath)) {
        for (let i = 0; i < rawPath.length && approachPath.length < 10; i++) {
          const pt = rawPath[i];
          if (Array.isArray(pt) && pt.length >= 2) {
            const px = finiteOr(Number(pt[0]), NaN);
            const py = finiteOr(Number(pt[1]), NaN);
            if (Number.isFinite(px) && Number.isFinite(py)) approachPath.push({ x: px, y: py });
          } else if (pt && typeof pt === 'object') {
            const p = pt as Record<string, unknown>;
            const px = finiteOr(Number(p.x), NaN);
            const py = finiteOr(Number(p.y), NaN);
            if (Number.isFinite(px) && Number.isFinite(py)) approachPath.push({ x: px, y: py });
          }
        }
      }
      sapperOp = {
        targetWallX: wx,
        targetWallY: wy,
        targetWallHp: Math.max(0, finiteOr(Number(isWire ? rawSap.wh : rawSap.targetWallHp), 120)),
        targetWallMaxHp: Math.max(1, finiteOr(Number(isWire ? rawSap.wxm : rawSap.targetWallMaxHp), 180)),
        breached: Boolean(isWire ? rawSap.br : rawSap.breached),
        approachPath,
      };
    }
  }

  // Decode breacherOp
  let breacherOp: Wave41BreacherOpRenderInput | null = null;
  const rawBr = (isWire ? raidRec.bp : raidRec.breacherOp) as Record<string, unknown> | null | undefined;
  if (rawBr && typeof rawBr === 'object') {
    const dropCenterObj = !isWire && rawBr.dropCenter && typeof rawBr.dropCenter === 'object'
      ? (rawBr.dropCenter as Record<string, unknown>)
      : null;
    const dx = finiteOr(Number(isWire ? rawBr.dx : dropCenterObj?.x ?? rawBr.dropCenterX), NaN);
    const dy = finiteOr(Number(isWire ? rawBr.dy : dropCenterObj?.y ?? rawBr.dropCenterY), NaN);
    if (Number.isFinite(dx) && Number.isFinite(dy)) {
      breacherOp = {
        dropCenterX: dx,
        dropCenterY: dy,
        podsLanded: Boolean(isWire ? rawBr.pl : rawBr.podsLanded),
        empDetonations: Math.max(0, Math.floor(finiteOr(Number(isWire ? rawBr.ed : rawBr.empDetonations), 0))),
        empGrenadesRemaining: Math.max(
          0,
          Math.floor(finiteOr(Number(isWire ? rawBr.eg : rawBr.empGrenadesRemaining), 0))
        ),
        breachingAxeWallHits: Math.max(
          0,
          Math.floor(finiteOr(Number(isWire ? rawBr.bh : rawBr.breachingAxeWallHits), 0))
        ),
        shieldLockoutTimerSec: Math.max(
          0,
          finiteOr(Number(isWire ? rawBr.slt : rawBr.shieldLockoutTimerSec), 0)
        ),
        stunnedTurretTimerSec: Math.max(
          0,
          finiteOr(Number(isWire ? rawBr.stt : rawBr.stunnedTurretTimerSec), 0)
        ),
        disabledConduitTimerSec: Math.max(
          0,
          finiteOr(Number(isWire ? rawBr.dt : rawBr.disabledConduitTimerSec), 0)
        ),
      };
    }
  }

  // Optional explicit incoming shell target (or deterministic colony center target during active mortar siege)
  let incomingTarget: { x: number; y: number; shellKind: 'he' | 'incendiary' } | null = null;
  const explicitTarget = (obj.incomingTarget ?? raidRec.incomingTarget) as
    | Record<string, unknown>
    | undefined;
  if (explicitTarget && typeof explicitTarget === 'object') {
    const ix = finiteOr(Number(explicitTarget.x), NaN);
    const iy = finiteOr(Number(explicitTarget.y), NaN);
    if (Number.isFinite(ix) && Number.isFinite(iy)) {
      incomingTarget = {
        x: ix,
        y: iy,
        shellKind: explicitTarget.shellKind === 'incendiary' ? 'incendiary' : 'he',
      };
    }
  } else if (siegeCamp && (siegeCamp.status === 'shelling' || siegeCamp.status === 'staging')) {
    const operationalMortar = siegeCamp.mortars.some((m) => m.operational && m.hp > 0);
    if (operationalMortar && siegeCamp.heShells + siegeCamp.incendiaryShells > 0) {
      const mapW = Math.max(12, finiteOr(state.width, 32));
      const mapH = Math.max(12, finiteOr(state.height, 32));
      const hash = pawnIdHash(`${raidId}:${siegeCamp.id}`);
      const offX = (hash - 0.5) * 4;
      const offY = (pawnIdHash(`${siegeCamp.id}:y`) - 0.5) * 4;
      incomingTarget = {
        x: Math.max(2, Math.min(mapW - 3, Math.floor(mapW * 0.5 + offX))),
        y: Math.max(2, Math.min(mapH - 3, Math.floor(mapH * 0.5 + offY))),
        shellKind: siegeCamp.incendiaryShells > siegeCamp.heShells ? 'incendiary' : 'he',
      };
    }
  }

  if (!siegeCamp && !sapperOp && !breacherOp && !incomingTarget) {
    return null;
  }

  return {
    raidId,
    archetype,
    phase,
    flank,
    elapsedSec,
    raidersAlive,
    siegeCamp,
    sapperOp,
    breacherOp,
    incomingTarget,
  };
}

/**
 * Draws a single 2.5D enemy fortified sandbag berm segment (55% cover).
 */
export function drawSiegeSandbagSegmentSprite(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  const hpRatio = clamp01W41(opts?.hpRatio ?? 1);
  const lowPerf = Boolean(opts?.lowPerf);
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;

  ctx.save();
  if (hpRatio <= 0.01) {
    // Destroyed sandbag rubble scatter
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b5b47';
    ctx.fillRect(cx - 8, cy + 1, 6, 4);
    ctx.fillRect(cx + 1, cy + 2, 7, 3.5);
    ctx.fillStyle = '#a18868';
    ctx.fillRect(cx - 5, cy + 3, 5, 2.5);
    ctx.restore();
    return;
  }

  // Ground drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 8, 13.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lower sandbag row (2 overlapping burlap sacks)
  ctx.fillStyle = '#786144';
  ctx.beginPath();
  ctx.ellipse(cx - 5.5, cy + 4.5, 7.2, 4.3, -0.08, 0, Math.PI * 2);
  ctx.ellipse(cx + 5.5, cy + 4.5, 7.2, 4.3, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Upper sandbag pillow (2.5D top-lit burlap)
  ctx.fillStyle = hpRatio < 0.5 ? '#8c7355' : '#a18868';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.5, 10.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Top specular burlap highlight
  ctx.fillStyle = '#c4ab89';
  ctx.beginPath();
  ctx.ellipse(cx - 1.2, cy - 2.1, 7.2, 2.2, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Burlap tie seams & outline
  ctx.strokeStyle = '#57442d';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.5, 10.5, 5.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (!lowPerf) {
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 4.8);
    ctx.lineTo(cx - 3.5, cy + 4.2);
    ctx.moveTo(cx + 4, cy - 4.8);
    ctx.lineTo(cx + 3.5, cy + 4.2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a 2.5D enemy siege mortar emplacement (cast-iron baseplate, bipod, angled tube).
 */
export function drawEnemyMortarTubeSprite(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  const safeTime = opts?.reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const operational = opts?.operational !== false;
  const stunned = Boolean(opts?.stunned);
  const hpRatio = clamp01W41(opts?.hpRatio ?? 1);
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 8.5, 12.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Heavy steel baseplate
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.ellipse(cx - 1, cy + 6, 9.5, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  if (!operational || hpRatio <= 0.01) {
    // Destroyed/counter-battered mortar wreckage
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - 7, cy + 1, 13, 4.5);
    ctx.fillStyle = '#78716c';
    ctx.beginPath();
    ctx.arc(cx + 2, cy - 2, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Bipod legs
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx + 3, cy - 3);
  ctx.lineTo(cx + 9, cy + 6.5);
  ctx.moveTo(cx + 3, cy - 3);
  ctx.lineTo(cx - 3.5, cy + 6.5);
  ctx.stroke();

  // Angled cast-iron mortar tube
  const recoil = opts?.reducedMotion ? 0 : Math.max(0, Math.sin(safeTime * 4.2)) * 1.1;
  ctx.save();
  ctx.translate(cx - 1 - recoil * 0.5, cy + 3.5 + recoil * 0.4);
  ctx.rotate(-0.92);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, -3.6, 17, 7.2);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(1, -3.2, 15, 2.0);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(0, -3.6, 17, 7.2);
  // Dark bore muzzle
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(17, 0, 1.8, 3.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle muzzle heat shimmer when active & not stunned
  if (!lowPerf && !stunned) {
    const pulse = opts?.reducedMotion ? 0.55 : 0.4 + 0.4 * Math.sin(safeTime * 5.0);
    ctx.fillStyle = '#f97316';
    ctx.globalAlpha = pulse * 0.55;
    ctx.beginPath();
    ctx.arc(cx + 9.2, cy - 9.8, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // EMP stun crackle if stunned by colony counter-battery
  if (stunned) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 4);
    ctx.lineTo(cx - 2, cy - 8);
    ctx.lineTo(cx + 3, cy - 3);
    ctx.lineTo(cx + 8, cy - 7);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a 2.5D enemy siege HE or Incendiary artillery shell crate.
 */
export function drawSiegeAmmoCrateSprite(
  ctx: CanvasRenderingContext2D,
  kind: 'he' | 'incendiary',
  wx: number,
  wy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;
  const isIncendiary = kind === 'incendiary';

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.fillRect(cx - 10, cy + 2.5, 20, 8);

  // Crate front face (2.5D extrusion)
  ctx.fillStyle = isIncendiary ? '#292524' : '#364228';
  ctx.fillRect(cx - 9.5, cy - 1, 19, 8.5);
  // Crate top lid
  ctx.fillStyle = isIncendiary ? '#44403c' : '#4d5d3b';
  ctx.fillRect(cx - 9.5, cy - 7.5, 19, 6.8);

  // Hazard stripe band (amber/yellow for HE, bright flame orange for Incendiary)
  ctx.fillStyle = isIncendiary ? '#f97316' : '#eab308';
  ctx.fillRect(cx - 9, cy + 1.2, 18, 2.6);

  // Exposed shell tips peeking from open crate tray
  const tipColor = isIncendiary ? '#ea580c' : '#d97706';
  ctx.fillStyle = tipColor;
  ctx.beginPath();
  ctx.arc(cx - 4.5, cy - 4.5, 2.2, 0, Math.PI * 2);
  ctx.arc(cx, cy - 4.5, 2.2, 0, Math.PI * 2);
  ctx.arc(cx + 4.5, cy - 4.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Iron corner straps
  ctx.strokeStyle = isIncendiary ? '#fb923c' : '#1f2918';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(cx - 9.5, cy - 7.5, 19, 15);
  ctx.restore();
}

/**
 * Draws the complete enemy fortified sandbag staging camp:
 * 8 sandbags + 1–2 enemy mortar tubes + HE/Incendiary ammo crates.
 */
export function drawSiegeStagingCamp25d(
  ctx: CanvasRenderingContext2D,
  camp: Wave41SiegeCampRenderInput,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!camp || !Number.isFinite(camp.x) || !Number.isFinite(camp.y)) return;
  const cx = camp.x;
  const cy = camp.y;

  // 1. Render 8 fortified sandbags around the staging camp
  const bags: Wave41SiegeSandbagInput[] =
    camp.sandbags.length > 0
      ? camp.sandbags.slice(0, 8)
      : WAVE41_DEFAULT_SANDBAG_OFFSETS.map(([dx, dy], idx) => ({
          id: `sb-default-${idx}`,
          x: cx + dx,
          y: cy + dy,
          hp: 180,
          maxHp: 180,
        }));

  for (let i = 0; i < bags.length; i++) {
    const bag = bags[i];
    if (!Number.isFinite(bag.x) || !Number.isFinite(bag.y)) continue;
    drawSiegeSandbagSegmentSprite(ctx, bag.x * TILE_SIZE, bag.y * TILE_SIZE, {
      ...opts,
      hpRatio: bag.maxHp > 0 ? bag.hp / bag.maxHp : 1,
    });
  }

  // 2. Render HE & Incendiary shell crates inside staging camp perimeter
  if (camp.heShells > 0 || (camp.heShells === 0 && camp.incendiaryShells === 0 && !camp.ammoCookoffTriggered)) {
    drawSiegeAmmoCrateSprite(ctx, 'he', (cx - 0.55) * TILE_SIZE, (cy + 0.35) * TILE_SIZE, opts);
  }
  if (camp.incendiaryShells > 0) {
    drawSiegeAmmoCrateSprite(ctx, 'incendiary', (cx + 0.55) * TILE_SIZE, (cy + 0.35) * TILE_SIZE, opts);
  }

  // 3. Ammo cook-off scorch crater if counter-battery detonated the crates
  if (camp.ammoCookoffTriggered) {
    const px = (cx + 0.5) * TILE_SIZE;
    const py = (cy + 0.5) * TILE_SIZE;
    ctx.save();
    ctx.fillStyle = '#292524';
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(px, py + 4, 15, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Render enemy mortar tubes
  const mortars: Wave41SiegeMortarInput[] =
    camp.mortars.length > 0
      ? camp.mortars
      : [
          {
            id: 'mortar-default-0',
            x: cx,
            y: cy,
            hp: 240,
            maxHp: 240,
            operational: true,
            stunnedSec: 0,
            shellsFired: 0,
          },
        ];

  for (let i = 0; i < mortars.length; i++) {
    const mortar = mortars[i];
    if (!Number.isFinite(mortar.x) || !Number.isFinite(mortar.y)) continue;
    drawEnemyMortarTubeSprite(ctx, mortar.x * TILE_SIZE, mortar.y * TILE_SIZE, {
      ...opts,
      operational: mortar.operational,
      stunned: mortar.stunnedSec > 0,
      hpRatio: mortar.maxHp > 0 ? mortar.hp / mortar.maxHp : 1,
    });
  }
}

/**
 * Draws the pulsing crimson incoming-shell target reticle at world pixel `(tx, ty)`.
 * Uses Suite-203-safe crimson hexes (`#b91c1c`, `#ef4444`, `#f43f5e`, `#991b1b`).
 */
export function drawIncomingShellTargetReticle(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
  const safeTime = opts?.reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const lowPerf = Boolean(opts?.lowPerf);
  const blastTiles = Math.max(1.5, Math.min(6, finiteOr(opts?.blastRadiusTiles ?? 3.5, 3.5)));
  const outerRadius = blastTiles * TILE_SIZE * 0.52;
  const pulseWave = opts?.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(safeTime * 6.4);
  const innerRadius = outerRadius * (0.28 + pulseWave * 0.16);

  ctx.save();
  // Translucent danger blast fill
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.beginPath();
  ctx.arc(tx, ty, outerRadius, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed blast perimeter ring
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 2.0;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(tx, ty, outerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Pulsing crimson inner target ring
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.65 + pulseWave * 0.35;
  ctx.beginPath();
  ctx.arc(tx, ty, innerRadius, 0, Math.PI * 2);
  ctx.stroke();

  if (!lowPerf) {
    // Secondary expanding shock accent ring
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.45 * (1 - pulseWave * 0.5);
    ctx.beginPath();
    ctx.arc(tx, ty, outerRadius * (0.55 + pulseWave * 0.25), 0, Math.PI * 2);
    ctx.stroke();
  }

  // 4 cardinal tactical crosshair ticks
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 2.0;
  const tickIn = innerRadius + 4;
  const tickOut = outerRadius + 5;
  ctx.beginPath();
  ctx.moveTo(tx - tickOut, ty);
  ctx.lineTo(tx - tickIn, ty);
  ctx.moveTo(tx + tickIn, ty);
  ctx.lineTo(tx + tickOut, ty);
  ctx.moveTo(tx, ty - tickOut);
  ctx.lineTo(tx, ty - tickIn);
  ctx.moveTo(tx, ty + tickIn);
  ctx.lineTo(tx, ty + tickOut);
  ctx.stroke();

  // Bullseye center dot
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a 2.5D parabolic arcing mortar tracer & glowing shell head from `(fromX, fromY)` to `(toX, toY)`.
 */
export function drawArcingMortarTracer(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (
    !Number.isFinite(fromX) ||
    !Number.isFinite(fromY) ||
    !Number.isFinite(toX) ||
    !Number.isFinite(toY)
  ) {
    return;
  }
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const safeTime = reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const rawProgress =
    opts?.progress !== undefined && Number.isFinite(opts.progress)
      ? clamp01W41(opts.progress)
      : reducedMotion
        ? 0.55
        : (safeTime * 0.35) % 1;
  const t = clamp01W41(rawProgress);

  const dist = Math.hypot(toX - fromX, toY - fromY);
  const apexLift = Math.max(42, Math.min(180, dist * 0.42));
  const ctrlX = (fromX + toX) * 0.5;
  const ctrlY = Math.min(fromY, toY) - apexLift;

  // Quadratic Bezier point at t
  const oneMinusT = 1 - t;
  const shellX = oneMinusT * oneMinusT * fromX + 2 * oneMinusT * t * ctrlX + t * t * toX;
  const shellY = oneMinusT * oneMinusT * fromY + 2 * oneMinusT * t * ctrlY + t * t * toY;
  // Trailing tail point at max(0, t - 0.12)
  const tTail = Math.max(0, t - 0.12);
  const omTail = 1 - tTail;
  const tailX = omTail * omTail * fromX + 2 * omTail * tTail * ctrlX + tTail * tTail * toX;
  const tailY = omTail * omTail * fromY + 2 * omTail * tTail * ctrlY + tTail * tTail * toY;

  const isIncendiary = opts?.shellKind === 'incendiary';

  ctx.save();
  // Full dashed ballistic arc preview
  ctx.strokeStyle = isIncendiary ? '#fb923c' : '#ef4444';
  ctx.lineWidth = lowPerf ? 1.4 : 1.8;
  ctx.globalAlpha = 0.52;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, toX, toY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Ground shadow directly beneath arcing shell
  const groundX = fromX + (toX - fromX) * t;
  const groundY = fromY + (toY - fromY) * t;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.ellipse(groundX, groundY, 5.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing hot tracer tail
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = isIncendiary ? '#f97316' : '#fb923c';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(shellX, shellY);
  ctx.stroke();

  if (!lowPerf) {
    ctx.fillStyle = isIncendiary ? '#fb923c' : '#ef4444';
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(shellX, shellY, 8.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Artillery shell warhead core
  ctx.globalAlpha = 1;
  ctx.fillStyle = isIncendiary ? '#f97316' : '#b91c1c';
  ctx.beginPath();
  ctx.arc(shellX, shellY, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(shellX, shellY, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the wall-sapper tunnel dust plume, breach rubble, and deterministic pickaxe sparks
 * at world pixel `(wx, wy)`.
 */
export function drawSapperTunnelDustAndSparks(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const safeTime = reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const breached = Boolean(opts?.breached);
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;

  ctx.save();
  // Optional dotted sapper stealth approach trail
  if (Array.isArray(opts?.approachPath) && opts!.approachPath.length >= 2) {
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < opts!.approachPath.length; i++) {
      const pt = opts!.approachPath[i];
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const px = (pt.x + 0.5) * TILE_SIZE;
      const py = (pt.y + 0.5) * TILE_SIZE;
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  // Dark earthen breach / tunnel rubble base
  ctx.fillStyle = '#44403c';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 7, 14, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#57534e';
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy + 5, 5.5, 3.2, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 6, cy + 6, 4.8, 2.8, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Rising layered tunnel dust plume (deterministic cycle, zero non-seeded RNG)
  const puffCount = lowPerf ? 3 : 6;
  const dustColors = ['#78716c', '#a8a29e', '#d6d3d1'];
  for (let i = 0; i < puffCount; i++) {
    const phase = reducedMotion
      ? (i + 0.5) / puffCount
      : ((safeTime * 0.65 + i / puffCount) % 1 + 1) % 1;
    const driftX = Math.sin(i * 2.1 + phase * 2.4) * (5 + phase * 7);
    const liftY = -phase * (breached ? 26 : 20);
    const radius = 5.5 + phase * 7.5;
    ctx.fillStyle = dustColors[i % dustColors.length];
    ctx.globalAlpha = (1 - phase) * 0.68;
    ctx.beginPath();
    ctx.arc(cx + driftX, cy + 2 + liftY, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deterministic pickaxe metallic sparks bursting from wall strike point
  ctx.globalAlpha = 1;
  const sparkCount = lowPerf ? 4 : 8;
  const strikeCycle = reducedMotion ? 0.35 : ((safeTime * 2.4) % 1 + 1) % 1;
  for (let i = 0; i < sparkCount; i++) {
    const angle = -Math.PI * 0.85 + (i / Math.max(1, sparkCount - 1)) * Math.PI * 1.45;
    const len = (5 + (i % 3) * 3.5) * (0.45 + strikeCycle * 0.75);
    const x0 = cx + Math.cos(angle) * 3;
    const y0 = cy - 1 + Math.sin(angle) * 3;
    const x1 = cx + Math.cos(angle) * (3 + len);
    const y1 = cy - 1 + Math.sin(angle) * (3 + len) + strikeCycle * 4.5;
    ctx.strokeStyle = i % 2 === 0 ? '#facc15' : '#f97316';
    ctx.lineWidth = i % 2 === 0 ? 1.8 : 1.3;
    ctx.globalAlpha = Math.max(0.25, 1 - strikeCycle * 0.65);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Hot white-gold strike core + tiny sapper pickaxe head glint
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(cx, cy - 1, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 5, cy - 5);
  ctx.quadraticCurveTo(cx, cy - 8, cx + 5, cy - 4);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws the drop-pod breacher EMP shockwave ring (`#38bdf8`) & jagged electric arcs
 * centered at world pixel `(cx, cy)`.
 */
export function drawBreacherEmpShockwave(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const safeTime = reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const empTiles = Math.max(1.5, Math.min(6, finiteOr(opts?.empRadiusTiles ?? 4, 4)));
  const maxRadius = empTiles * TILE_SIZE * 0.48;
  const wavePhase = reducedMotion ? 0.65 : ((safeTime * 0.85) % 1 + 1) % 1;
  const radius = maxRadius * (0.28 + wavePhase * 0.72);

  ctx.save();
  // Drop-pod landing scorch crater & steel hull shards
  ctx.fillStyle = '#334155';
  ctx.globalAlpha = 0.68;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillRect(cx - 6, cy - 3, 5, 4);
  ctx.fillRect(cx + 2, cy - 2, 5, 3.5);

  // Translucent electric EMP field wash
  ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.globalAlpha = Math.max(0.25, 1 - wavePhase * 0.6);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Primary #38bdf8 EMP shockwave ring
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.8;
  ctx.globalAlpha = Math.max(0.4, 1 - wavePhase * 0.5);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (!lowPerf) {
    // Secondary bright inner harmonic ring & outer cyan halo
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = Math.max(0.3, 0.85 - wavePhase * 0.45);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.68, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(cx, cy, maxRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Deterministic jagged lightning bolts radiating along the EMP shockwave
  const boltCount = lowPerf ? 4 : 8;
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < boltCount; i++) {
    const baseAngle = (i / boltCount) * Math.PI * 2 + (reducedMotion ? 0 : safeTime * 0.6);
    const r0 = radius * 0.55;
    const rMid = radius * 0.82;
    const r1 = radius * 1.05;
    const jag = i % 2 === 0 ? 0.14 : -0.14;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(baseAngle) * r0, cy + Math.sin(baseAngle) * r0);
    ctx.lineTo(cx + Math.cos(baseAngle + jag) * rMid, cy + Math.sin(baseAngle + jag) * rMid);
    ctx.lineTo(cx + Math.cos(baseAngle) * r1, cy + Math.sin(baseAngle) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the drop-pod breacher heavy breaching-axe cleave flash (5x wall damage)
 * & masonry impact shards centered at world pixel `(cx, cy)`.
 */
export function drawBreachingAxeFlash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts?: Wave41SiegeDrawOptions
): void {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  const lowPerf = Boolean(opts?.lowPerf);
  const reducedMotion = Boolean(opts?.reducedMotion);
  const safeTime = reducedMotion ? 0 : finiteOr(opts?.time ?? 0, 0);
  const flashCycle = reducedMotion ? 0.4 : ((safeTime * 2.8) % 1 + 1) % 1;
  const swingAngle = -0.9 + flashCycle * 1.5;

  ctx.save();
  // Sweeping steel crescent cleave arc
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = lowPerf ? 2.4 : 3.4;
  ctx.globalAlpha = Math.max(0.35, 1 - flashCycle * 0.55);
  ctx.beginPath();
  ctx.arc(cx, cy, 17, swingAngle - 0.85, swingAngle + 0.45);
  ctx.stroke();

  if (!lowPerf) {
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.8;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(cx, cy, 13.5, swingAngle - 0.65, swingAngle + 0.35);
    ctx.stroke();
  }

  // Heavy breaching axe head bevel silhouette
  ctx.globalAlpha = 0.95;
  ctx.save();
  ctx.translate(cx + Math.cos(swingAngle) * 10, cy + Math.sin(swingAngle) * 10);
  ctx.rotate(swingAngle + Math.PI * 0.25);
  ctx.fillStyle = '#475569';
  ctx.fillRect(-5, -3, 10, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(2, -4, 3.5, 8);
  ctx.restore();

  // Impact sparks & cleaved stone shards
  const shardCount = lowPerf ? 3 : 6;
  for (let i = 0; i < shardCount; i++) {
    const a = swingAngle - 0.5 + (i / Math.max(1, shardCount - 1)) * 1.1;
    const dist = 10 + flashCycle * 12 + (i % 2) * 3;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist;
    ctx.fillStyle = i % 2 === 0 ? '#f59e0b' : '#78716c';
    ctx.globalAlpha = Math.max(0.3, 1 - flashCycle * 0.6);
    ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
  }
  ctx.restore();
}

/**
 * Passive live rendering hook for Wave 41 `livingExpansion.strategicSiege`.
 * Draws 0 canvas calls when no siege is active; zero runtime-bridge imports;
 * 100% read-only; deterministic (zero non-seeded RNG, 0 NaN).
 */
export function drawLiveStrategicSiegeFx(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  animTime: number,
  lowPerf: boolean,
  reducedMotion = false
): void {
  const siege = resolveLiveStrategicSiegeVisual(state);
  if (!siege) return;

  const safeAnimT = reducedMotion ? 0 : finiteOr(animTime, 0);
  const margin = 8;
  const inBounds = (tx: number, ty: number): boolean =>
    Number.isFinite(tx) &&
    Number.isFinite(ty) &&
    tx >= minX - margin &&
    tx <= maxX + margin &&
    ty >= minY - margin &&
    ty <= maxY + margin;

  // 1. Enemy fortified sandbag staging camp (8 sandbags + mortar tubes + HE/Incendiary crates)
  if (siege.siegeCamp && inBounds(siege.siegeCamp.x, siege.siegeCamp.y)) {
    drawSiegeStagingCamp25d(ctx, siege.siegeCamp, {
      time: safeAnimT,
      lowPerf,
      reducedMotion,
    });
  }

  // 2. Pulsing crimson incoming-shell target reticle & arcing mortar tracer
  if (siege.incomingTarget) {
    const targetPx = (siege.incomingTarget.x + 0.5) * TILE_SIZE;
    const targetPy = (siege.incomingTarget.y + 0.5) * TILE_SIZE;
    if (inBounds(siege.incomingTarget.x, siege.incomingTarget.y)) {
      drawIncomingShellTargetReticle(ctx, targetPx, targetPy, {
        time: safeAnimT,
        lowPerf,
        reducedMotion,
        shellKind: siege.incomingTarget.shellKind,
        blastRadiusTiles: 3.5,
      });
    }
    if (siege.siegeCamp) {
      const activeMortar =
        siege.siegeCamp.mortars.find((m) => m.operational && m.hp > 0) ?? siege.siegeCamp.mortars[0];
      const originTileX = activeMortar ? activeMortar.x : siege.siegeCamp.x;
      const originTileY = activeMortar ? activeMortar.y : siege.siegeCamp.y;
      if (
        inBounds(originTileX, originTileY) ||
        inBounds(siege.incomingTarget.x, siege.incomingTarget.y)
      ) {
        const interval = Math.max(1, siege.siegeCamp.shellIntervalSec);
        const timerProgress = reducedMotion
          ? 0.55
          : clamp01W41(((siege.siegeCamp.shellTimerSec + safeAnimT * 2.2) % interval) / interval);
        drawArcingMortarTracer(
          ctx,
          (originTileX + 0.5) * TILE_SIZE,
          (originTileY + 0.5) * TILE_SIZE,
          targetPx,
          targetPy,
          {
            time: safeAnimT,
            lowPerf,
            reducedMotion,
            shellKind: siege.incomingTarget.shellKind,
            progress: timerProgress,
          }
        );
      }
    }
  }

  // 3. Wall-sapper tunnel dust plume & pickaxe sparks
  if (siege.sapperOp && inBounds(siege.sapperOp.targetWallX, siege.sapperOp.targetWallY)) {
    drawSapperTunnelDustAndSparks(
      ctx,
      siege.sapperOp.targetWallX * TILE_SIZE,
      siege.sapperOp.targetWallY * TILE_SIZE,
      {
        time: safeAnimT,
        lowPerf,
        reducedMotion,
        breached: siege.sapperOp.breached,
        approachPath: siege.sapperOp.approachPath,
      }
    );
  }

  // 4. Drop-pod breacher EMP shockwave ring (#38bdf8) & breaching axe flash
  if (siege.breacherOp && inBounds(siege.breacherOp.dropCenterX, siege.breacherOp.dropCenterY)) {
    const bx = (siege.breacherOp.dropCenterX + 0.5) * TILE_SIZE;
    const by = (siege.breacherOp.dropCenterY + 0.5) * TILE_SIZE;
    drawBreacherEmpShockwave(ctx, bx, by, {
      time: safeAnimT,
      lowPerf,
      reducedMotion,
      empRadiusTiles: 4,
    });
    drawBreachingAxeFlash(ctx, bx + TILE_SIZE * 0.45, by - TILE_SIZE * 0.25, {
      time: safeAnimT,
      lowPerf,
      reducedMotion,
    });
  }
}







