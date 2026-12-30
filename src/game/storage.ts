import { isCrop, packField, restoreField } from './fieldCrops';
import { restoreKitchen } from './recipes';
import { endEmergencyOrders } from './ai/defense';
import { releaseSessionWork } from './ai/living';
import { matchesCommittedToken, mayWriteSlots, recordCommit, withSaveLock } from './saveLock';
import { reconcileLeadership } from './world/leadership';
import { normalizeBonds } from './social/bonds';
import { refreshMemoryNames } from './story/campLife';
import { freezeAppearance } from './character/appearance';
import { newAutonomy, restoreAutonomy } from "./ai/planTypes";
import { STRUCTURES } from './constants';
import { getActiveObjective } from './activeObjective';
import {
  BiomeType,
  Blueprint,
  BodyPartSlot,
  BodyPartState,
  ColonyMemorial,
  DesignationType,
  DirectorId,
  EchoColonyRecord,
  GameState,
  NaturalObjectType,
  ScenarioType,
  SeasonType,
  Structure,
  TechId,
  TerrainType,
  Tile,
  ZoneType,
} from './types';

// ---------------------------------------------------------------------------
// Storage Keys & Constants
// ---------------------------------------------------------------------------

export const LEGACY_SAVE_KEY = 'rimfront_colony_save_v2';
export const SLOTS_INDEX_KEY = 'rimfront_slots_index_v3';
export const COLONY_KEY_PREFIX = 'rimfront_colony_v3_';
export const ECHO_COLONIES_KEY = 'rimfront_echo_colonies_v1';
export const PLAYER_LEGACY_KEY = 'rimfront_player_legacy_v1';

// Previous interim numeric slot keys (migrated automatically if present)
const LEGACY_NUMERIC_SLOT_PREFIX = 'rimfront_slot_v3_';
const LEGACY_ACTIVE_SLOT_KEY = 'rimfront_active_slot_v3';
const LEGACY_META_KEY = 'rimfront_slots_meta_v3';

export const MAX_SAVE_SLOTS = 15;
const SAVE_FORMAT_VERSION = 3;
const MAX_ECHO_COLONIES = 12;
export const MAX_LEGACY_ARCHIVES = 60;

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export interface SaveSlotPreviewPawn {
  id: string;
  name: string;
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  trait: string;
  hp: number;
  maxHp: number;
  downed: boolean;
}

export interface SaveSlotMeta {
  saveToken?: string;
  colonyId: string;
  colonyName: string;
  day: number;
  hour: number;
  season: SeasonType;
  biome: BiomeType;
  scenario: ScenarioType;
  directorId: DirectorId;
  survivorsCount: number;
  injuredCount: number;
  lastEvent: string;
  nextChallenge: string;
  savedAt: number;
  saveRevision: number;
  bytes: number;
  hasBackup: boolean;
  pinned?: boolean;
  previewPawns: SaveSlotPreviewPawn[];
  campLabel?: string;
  campBannerColor?: string;
  firstLightLead?: string;
}

export interface SaveResult {
  conflict?: boolean;
  ok: boolean;
  colonyId: string;
  error?: string;
  bytes?: number;
  pruned?: boolean;
  archivedEvictedName?: string;
}

export interface LoadedSaveState extends GameState {
  saveToken?: string;
  savedColonyId?: string;
  previousSaveToken?: string;
  recoveredFromBackup?: boolean;
}

export interface LibrarySlot extends SaveSlotMeta {
  status: 'active' | 'fallen' | 'escaped' | 'unreadable';
  fromBackup: boolean;
}

export type CompactTile = [
  terrain: number | TerrainType,
  natural?: number | NaturalObjectType,
  naturalHp?: number,
  cropGrowth?: number,
  zone?: number | ZoneType,
  designation?: number | DesignationType,
  structure?: Structure | 0,
  blueprint?: Blueprint | 0,
  fire?: number,
  filth?: number,
  zonePolicy?: Tile['zonePolicy'],
  field?: number,
];

export type LegacyEndingType = 'escaped' | 'fallen' | 'abandoned' | 'active';

export interface ColonyLegacyArchive {
  colonyId: string;
  colonyName: string;
  biome: BiomeType;
  scenario: ScenarioType;
  directorId: DirectorId;
  daysSurvived: number;
  peakPopulation: number;
  survivorsCount: number;
  raidsDefeated: number;
  rescuedCount: number;
  techsUnlocked: TechId[];
  ending: LegacyEndingType;
  archivedAt: number;
  epitaph?: string;
  memorials?: ColonyMemorial[];
}

export interface PlayerLegacyProfile {
  /** Read-only warning, never serialized into the profile. */
  damaged?: boolean;
  playerName: string;
  emblem: string;
  totalColonies: number;
  totalDaysSurvived: number;
  longestRunDays: number;
  peakPopulation: number;
  totalRescued: number;
  totalRaidsDefeated: number;
  biomesPlayed: BiomeType[];
  techsDiscovered: TechId[];
  endingsAchieved: string[];
  archives: ColonyLegacyArchive[];
}

interface CompactColonyPayloadV3 extends Omit<GameState, 'tiles'> {
  formatVersion: 3;
  encodedTiles: CompactTile[][];
}

// ---------------------------------------------------------------------------
// Tile Codec Tables (Lossless Compact Tuple Serialization)
// ---------------------------------------------------------------------------

const TERRAIN_TO_CODE: Record<TerrainType, number> = {
  grass: 0,
  rich_soil: 1,
  dirt: 2,
  sand: 3,
  snow: 4,
  water: 5,
  wood_floor: 6,
  stone_floor: 7,
};

const CODE_TO_TERRAIN: readonly TerrainType[] = [
  'grass',
  'rich_soil',
  'dirt',
  'sand',
  'snow',
  'water',
  'wood_floor',
  'stone_floor',
];

const NATURAL_TO_CODE: Record<NaturalObjectType, number> = {
  none: 0,
  tree: 1,
  berry_bush: 2,
  rock: 3,
  steel_ore: 4,
  crop_rice: 5,
};

const CODE_TO_NATURAL: readonly NaturalObjectType[] = [
  'none',
  'tree',
  'berry_bush',
  'rock',
  'steel_ore',
  'crop_rice',
];

const ZONE_TO_CODE: Record<ZoneType, number> = {
  none: 0,
  stockpile: 1,
  grow: 2,
};

const CODE_TO_ZONE: readonly ZoneType[] = ['none', 'stockpile', 'grow'];

const DESIGNATION_TO_CODE: Record<DesignationType, number> = {
  none: 0,
  chop: 1,
  mine: 2,
  harvest: 3,
  deconstruct: 4,
};

const CODE_TO_DESIGNATION: readonly DesignationType[] = [
  'none',
  'chop',
  'mine',
  'harvest',
  'deconstruct',
];

const ALL_TECH_IDS: readonly TechId[] = [
  'electricity',
  'stonecutting',
  'armory',
  'medicine_craft',
  'precision_turrets',
  'starship',
  'weaving', 'horticulture', 'irrigation', 'milling', 'metallurgy', 'herbalism',
];

// Monotonic clock guard so rapid back-to-back saves stay strictly ordered
let lastSaveTimestamp = 0;

function nextSavedAt(preferred?: number): number {
  if (typeof preferred === 'number' && Number.isFinite(preferred) && preferred > 0) {
    if (preferred > lastSaveTimestamp) lastSaveTimestamp = preferred;
    return preferred;
  }
  const now = Date.now();
  const next = now > lastSaveTimestamp ? now : lastSaveTimestamp + 1;
  lastSaveTimestamp = next;
  return next;
}

// ---------------------------------------------------------------------------
// Safe Storage Helpers (Browser + Headless Node / Mocked localStorage)
// ---------------------------------------------------------------------------

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    if (typeof localStorage !== 'undefined' && localStorage) {
      return localStorage;
    }
  } catch {
    // Restricted storage access (e.g. opaque iframe / private mode)
  }
  return null;
}

function safeGetItem(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeRemoveItem(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // ignore
  }
}

function getByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && /quota/i.test(e.message))
  );
}

function slotPrimaryKey(colonyId: string): string {
  return `${COLONY_KEY_PREFIX}${colonyId}`;
}

function slotBackupKey(colonyId: string): string {
  return `${COLONY_KEY_PREFIX}${colonyId}_bak`;
}

export function generateColonyId(): string {
  return `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------
// Compact Tile Serialization (encodeTiles / decodeTiles)
// ---------------------------------------------------------------------------

export function encodeTiles(tiles: Tile[][]): CompactTile[][] {
  const rows: CompactTile[][] = new Array(tiles.length);
  for (let y = 0; y < tiles.length; y++) {
    const srcRow = tiles[y];
    const outRow: CompactTile[] = new Array(srcRow.length);
    for (let x = 0; x < srcRow.length; x++) {
      const tile = srcRow[x];
      const t: number | TerrainType =
        TERRAIN_TO_CODE[tile.terrain] !== undefined ? TERRAIN_TO_CODE[tile.terrain] : tile.terrain;
      const n: number | NaturalObjectType =
        NATURAL_TO_CODE[tile.natural] !== undefined ? NATURAL_TO_CODE[tile.natural] : tile.natural;
      const nhp = tile.naturalHp || 0;
      const cg = tile.cropGrowth || 0;
      const z: number | ZoneType =
        ZONE_TO_CODE[tile.zone] !== undefined ? ZONE_TO_CODE[tile.zone] : tile.zone;
      const d: number | DesignationType =
        DESIGNATION_TO_CODE[tile.designation] !== undefined
          ? DESIGNATION_TO_CODE[tile.designation]
          : tile.designation;
      const s: Structure | 0 = tile.structure ? tile.structure : 0;
      const b: Blueprint | 0 = tile.blueprint ? tile.blueprint : 0;
      const fire = tile.fire && tile.fire > 0 ? tile.fire : 0;
      const filth = tile.filth && tile.filth > 0 ? tile.filth : 0;

      const tuple: CompactTile = [t, n, nhp, cg, z, d, s, b, fire, filth];
      if (tile.zonePolicy) tuple[10] = tile.zonePolicy;
      if (tile.crop || tile.cropPlan) {
        const field=packField(tile);
        if(field)tuple[11]=field;
      }
      // Strip trailing default/empty slots so plain tiles serialize as `[0]`
      while (tuple.length > 1 && tuple[tuple.length - 1] === 0) {
        tuple.pop();
      }
      outRow[x] = tuple;
    }
    rows[y] = outRow;
  }
  return rows;
}

function isRawTileObject(value: unknown): value is Tile {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'terrain' in (value as Record<string, unknown>)
  );
}

export function decodeTiles(encoded: CompactTile[][] | Tile[][]): Tile[][] {
  if (!Array.isArray(encoded)) return [];
  const height = encoded.length;
  const out: Tile[][] = new Array(height);

  for (let y = 0; y < height; y++) {
    const srcRow = encoded[y];
    if (!Array.isArray(srcRow)) {
      out[y] = [];
      continue;
    }
    const width = srcRow.length;
    const outRow: Tile[] = new Array(width);

    for (let x = 0; x < width; x++) {
      const cell = srcRow[x];
      if (isRawTileObject(cell)) {
        const tile: Tile = {
          x: typeof cell.x === 'number' ? cell.x : x,
          y: typeof cell.y === 'number' ? cell.y : y,
          terrain: cell.terrain || 'grass',
          natural: cell.natural || 'none',
          naturalHp: typeof cell.naturalHp === 'number' ? cell.naturalHp : 0,
          cropGrowth: typeof cell.cropGrowth === 'number' ? cell.cropGrowth : 0,
          zone: cell.zone || 'none',
          designation: cell.designation || 'none',
          structure: cell.structure ? { ...cell.structure } : null,
          blueprint: cell.blueprint ? { ...cell.blueprint } : null,
        };
        if(cell.crop || cell.cropPlan)restoreField(tile,packField(cell));
        if (cell.zonePolicy === 'paused' || cell.zonePolicy === 'cleared' ||
            cell.zonePolicy === 'lastHarvest') tile.zonePolicy = cell.zonePolicy;
        if (typeof cell.fire === 'number' && cell.fire > 0) tile.fire = cell.fire;
        if (typeof cell.filth === 'number' && cell.filth > 0) tile.filth = cell.filth;
        outRow[x] = tile;
        continue;
      }

      const tuple = Array.isArray(cell) ? (cell as CompactTile) : ([0] as CompactTile);
      const rawTerrain = tuple[0];
      const terrain: TerrainType =
        typeof rawTerrain === 'number'
          ? (CODE_TO_TERRAIN[rawTerrain] ?? 'grass')
          : ((rawTerrain as TerrainType) || 'grass');

      const rawNatural = tuple[1];
      const natural: NaturalObjectType =
        rawNatural === undefined
          ? 'none'
          : typeof rawNatural === 'number'
            ? (CODE_TO_NATURAL[rawNatural] ?? 'none')
            : (rawNatural as NaturalObjectType);

      const naturalHp = typeof tuple[2] === 'number' ? tuple[2] : 0;
      const cropGrowth = typeof tuple[3] === 'number' ? tuple[3] : 0;

      const rawZone = tuple[4];
      const zone: ZoneType =
        rawZone === undefined
          ? 'none'
          : typeof rawZone === 'number'
            ? (CODE_TO_ZONE[rawZone] ?? 'none')
            : (rawZone as ZoneType);

      const rawDes = tuple[5];
      const designation: DesignationType =
        rawDes === undefined
          ? 'none'
          : typeof rawDes === 'number'
            ? (CODE_TO_DESIGNATION[rawDes] ?? 'none')
            : (rawDes as DesignationType);

      const rawStruct = tuple[6];
      const structure: Structure | null =
        rawStruct && typeof rawStruct === 'object' ? { ...(rawStruct as Structure) } : null;

      const rawBp = tuple[7];
      const blueprint: Blueprint | null =
        rawBp && typeof rawBp === 'object' ? { ...(rawBp as Blueprint) } : null;

      const tile: Tile = {
        x,
        y,
        terrain,
        natural,
        naturalHp,
        cropGrowth,
        zone,
        designation,
        structure,
        blueprint,
      };

      if(tuple[11])restoreField(tile,tuple[11]);
      const policy = tuple[10];
      if (policy === 'paused' || policy === 'cleared' || policy === 'lastHarvest') tile.zonePolicy = policy;
      const rawFire = tuple[8];
      if (typeof rawFire === 'number' && rawFire > 0) {
        tile.fire = rawFire;
      }
      const rawFilth = tuple[9];
      if (typeof rawFilth === 'number' && rawFilth > 0) {
        tile.filth = rawFilth;
      }

      outRow[x] = tile;
    }
    out[y] = outRow;
  }

  return out;
}

// ---------------------------------------------------------------------------
// Serialization, Validation & Migration
// ---------------------------------------------------------------------------

function tailCap<T>(arr: unknown, limit: number): T[] | unknown {
  if (!Array.isArray(arr)) return arr;
  return arr.length > limit ? arr.slice(-limit) : arr;
}

const ACTIVE_EXOPLANET_MAX_BYTES = 450;

function compactActiveExoplanetForSave(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const rawId = typeof src.id === 'string' ? src.id.trim() : '';
  if (!rawId) return undefined;
  const worldNum =
    typeof src.worldNumber === 'number' && Number.isFinite(src.worldNumber)
      ? Math.floor(src.worldNumber)
      : 2;
  if (worldNum < 2) return undefined;

  const cleanStr = (val: unknown, fallback: string, maxLen: number): string => {
    const s = typeof val === 'string' ? val.trim() : '';
    return (s || fallback).slice(0, maxLen);
  };
  const cleanCount = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;

  let compactMods: Record<string, number> | undefined;
  if (src.modifiers && typeof src.modifiers === 'object' && !Array.isArray(src.modifiers)) {
    const modEntries = Object.entries(src.modifiers as Record<string, unknown>);
    const nextMods: Record<string, number> = {};
    let kept = 0;
    for (const [k, v] of modEntries) {
      if (kept >= 8) break;
      if (typeof v === 'number' && Number.isFinite(v)) {
        nextMods[k.slice(0, 22)] = Math.round(v * 100) / 100;
        kept += 1;
      }
    }
    if (kept > 0) compactMods = nextMods;
  }

  let compactGeo: Array<[number, number]> | undefined;
  if (Array.isArray(src.geo)) {
    const validGeo: Array<[number, number]> = [];
    for (const entry of src.geo) {
      if (validGeo.length >= 4) break;
      if (
        Array.isArray(entry) &&
        entry.length >= 2 &&
        typeof entry[0] === 'number' &&
        Number.isFinite(entry[0]) &&
        typeof entry[1] === 'number' &&
        Number.isFinite(entry[1])
      ) {
        validGeo.push([Math.floor(entry[0]), Math.floor(entry[1])]);
      }
    }
    if (validGeo.length > 0) compactGeo = validGeo;
  }

  const buildPayload = (
    nameMax: number,
    dynMax: number,
    origMax: number,
    includeMods: boolean,
    includeGeo: boolean
  ): Record<string, unknown> => ({
    id: rawId.slice(0, 24),
    name: cleanStr(src.name, rawId, nameMax),
    worldNumber: worldNum,
    dynastyName: cleanStr(src.dynastyName, 'Frontier Dynasty', dynMax),
    vesselMode: cleanStr(src.vesselMode, 'modular_starship', 24),
    originColonyName: cleanStr(src.originColonyName, 'New Horizon', origMax),
    ...(includeMods && compactMods ? { modifiers: compactMods } : {}),
    booksCarried: cleanCount(src.booksCarried),
    blueprintsCarried: cleanCount(src.blueprintsCarried),
    foundersCarried: cleanCount(src.foundersCarried),
    androidsCarried: cleanCount(src.androidsCarried),
    ...(includeGeo && compactGeo ? { geo: compactGeo } : {}),
  });

  let out = buildPayload(32, 28, 28, true, true);
  if (getByteLength(JSON.stringify(out)) >= ACTIVE_EXOPLANET_MAX_BYTES) {
    out = buildPayload(22, 18, 18, true, true);
  }
  if (getByteLength(JSON.stringify(out)) >= ACTIVE_EXOPLANET_MAX_BYTES) {
    out = buildPayload(18, 14, 14, true, false);
  }
  if (getByteLength(JSON.stringify(out)) >= ACTIVE_EXOPLANET_MAX_BYTES) {
    out = buildPayload(24, 20, 20, false, false);
  }
  return out;
}

const WAVE53_NORMAL_MAX_BYTES = 1380;
const WAVE53_PRUNE_MAX_BYTES = 1180;

function trimTownMemoirsPayloadObject(
  srcPayload: Record<string, unknown>,
  aggressivePrune: boolean,
  envelopeDay: number | null
): Record<string, unknown> {
  const limit = aggressivePrune ? WAVE53_PRUNE_MAX_BYTES : WAVE53_NORMAL_MAX_BYTES;
  const p: Record<string, unknown> = { ...srcPayload };
  if (Array.isArray(srcPayload.ch)) {
    p.ch = aggressivePrune
      ? (tailCap(srcPayload.ch, 1) as unknown[]).map((row) => (Array.isArray(row) ? [...row] : row))
      : srcPayload.ch.slice(-2).map((row) => (Array.isArray(row) ? [...row] : row));
  }
  if (Array.isArray(srcPayload.lm)) {
    p.lm = srcPayload.lm.slice(0, aggressivePrune ? 10 : 16).map((row) => {
      if (!Array.isArray(row)) return row;
      const copy = [...row];
      if (Array.isArray(row[5])) {
        copy[5] = row[5].map((ch) => (Array.isArray(ch) ? [...ch] : ch));
      }
      return copy;
    });
  }
  if (Array.isArray(srcPayload.mh)) {
    p.mh = srcPayload.mh.slice(0, aggressivePrune ? 8 : 12).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }

  const measure = (): number =>
    getByteLength(
      JSON.stringify(envelopeDay !== null ? { v: 1, d: envelopeDay, p } : p)
    );

  let bytes = measure();
  if (bytes >= limit && Array.isArray(p.ch)) {
    while (bytes >= limit && p.ch.length > 0) {
      p.ch.shift();
      bytes = measure();
    }
  }
  if (bytes >= limit && Array.isArray(p.lm)) {
    for (const maxLen of [24, 12, 0]) {
      for (const row of p.lm) {
        if (Array.isArray(row) && Array.isArray(row[5])) {
          for (const ch of row[5]) {
            if (Array.isArray(ch) && typeof ch[2] === 'string' && ch[2].length > maxLen) {
              ch[2] = maxLen === 0 ? '' : ch[2].slice(0, maxLen).trim();
            }
          }
        }
      }
      bytes = measure();
      if (bytes < limit) break;
    }
  }
  if (bytes >= limit && Array.isArray(p.mh)) {
    for (const maxLen of [36, 18, 0]) {
      for (const row of p.mh) {
        if (Array.isArray(row) && typeof row[6] === 'string' && row[6].length > maxLen) {
          row[6] = maxLen === 0 ? '' : row[6].slice(0, maxLen).trim();
        }
      }
      bytes = measure();
      if (bytes < limit) break;
    }
  }
  if (bytes >= limit && Array.isArray(p.lm)) {
    for (const cap of [3, 2, 1]) {
      for (const row of p.lm) {
        if (Array.isArray(row) && Array.isArray(row[5])) {
          const chList = row[5] as unknown[];
          while (chList.length > cap) {
            const firstKind = Array.isArray(chList[0]) ? Number(chList[0][0]) : -1;
            if (chList.length >= 2 && (firstKind === 0 || firstKind === 1)) {
              chList.splice(1, 1);
            } else {
              chList.shift();
            }
          }
        }
      }
      bytes = measure();
      if (bytes < limit) break;
    }
  }
  if (bytes >= limit && Array.isArray(p.mh)) {
    while (bytes >= limit && p.mh.length > 0) {
      p.mh.shift();
      bytes = measure();
    }
  }
  if (bytes >= limit && Array.isArray(p.lm)) {
    while (bytes >= limit && p.lm.length > 0) {
      p.lm.shift();
      bytes = measure();
    }
  }
  return p;
}

function compactTownMemoirsForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  const limit = aggressivePrune ? WAVE53_PRUNE_MAX_BYTES : WAVE53_NORMAL_MAX_BYTES;

  if (typeof raw === 'string') {
    if (getByteLength(raw) < limit) return raw;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return JSON.stringify(trimTownMemoirsPayloadObject(parsed, aggressivePrune, null));
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  if ('p' in obj && obj.p !== undefined) {
    const d =
      typeof obj.d === 'number' && Number.isFinite(obj.d) ? Math.max(1, Math.floor(obj.d)) : 1;
    let payloadObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsed = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payloadObj = parsed;
        }
      } catch {
        payloadObj = null;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      payloadObj = obj.p as Record<string, unknown>;
    }
    if (!payloadObj) return undefined;
    const trimmed = trimTownMemoirsPayloadObject(payloadObj, aggressivePrune, d);
    return { v: 1, d, p: trimmed };
  }

  return trimTownMemoirsPayloadObject(obj, aggressivePrune, null);
}

function trimRivalGeopoliticsPayloadObject(
  srcPayload: Record<string, unknown>,
  aggressivePrune: boolean,
  envelopeDay: number | null
): Record<string, unknown> {
  const limit = aggressivePrune ? WAVE53_PRUNE_MAX_BYTES : WAVE53_NORMAL_MAX_BYTES;
  const p: Record<string, unknown> = { ...srcPayload };
  if (Array.isArray(srcPayload.am)) {
    p.am = aggressivePrune
      ? (tailCap(srcPayload.am, 1) as unknown[]).map((row) => (Array.isArray(row) ? [...row] : row))
      : srcPayload.am.slice(-2).map((row) => (Array.isArray(row) ? [...row] : row));
  }
  if (Array.isArray(srcPayload.ch)) {
    p.ch = aggressivePrune
      ? (tailCap(srcPayload.ch, 1) as unknown[]).map((row) => (Array.isArray(row) ? [...row] : row))
      : srcPayload.ch.slice(-2).map((row) => (Array.isArray(row) ? [...row] : row));
  }
  if (Array.isArray(srcPayload.b)) {
    p.b = srcPayload.b.slice(0, 3).map((row) => (Array.isArray(row) ? [...row] : row));
  }

  const measure = (): number =>
    getByteLength(
      JSON.stringify(envelopeDay !== null ? { v: 1, d: envelopeDay, p } : p)
    );

  let bytes = measure();
  if (bytes >= limit && Array.isArray(p.am)) {
    while (bytes >= limit && p.am.length > 0) {
      p.am.shift();
      bytes = measure();
    }
  }
  if (bytes >= limit && Array.isArray(p.ch)) {
    while (bytes >= limit && p.ch.length > 0) {
      p.ch.shift();
      bytes = measure();
    }
  }
  if (bytes >= limit && Array.isArray(p.b)) {
    for (const row of p.b) {
      if (Array.isArray(row) && typeof row[6] === 'string' && row[6].length > 20) {
        row[6] = row[6].slice(0, 20).trim();
      }
    }
  }
  return p;
}

function compactRivalGeopoliticsForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  const limit = aggressivePrune ? WAVE53_PRUNE_MAX_BYTES : WAVE53_NORMAL_MAX_BYTES;

  if (typeof raw === 'string') {
    if (getByteLength(raw) < limit) return raw;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return JSON.stringify(trimRivalGeopoliticsPayloadObject(parsed, aggressivePrune, null));
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  if ('p' in obj && obj.p !== undefined) {
    const d =
      typeof obj.d === 'number' && Number.isFinite(obj.d) ? Math.max(1, Math.floor(obj.d)) : 1;
    let payloadObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsed = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payloadObj = parsed;
        }
      } catch {
        payloadObj = null;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      payloadObj = obj.p as Record<string, unknown>;
    }
    if (!payloadObj) return undefined;
    const trimmed = trimRivalGeopoliticsPayloadObject(payloadObj, aggressivePrune, d);
    return { v: 1, d, p: trimmed };
  }

  return trimRivalGeopoliticsPayloadObject(obj, aggressivePrune, null);
}

const WAVE62_MED_MOOD_NORMAL_MAX_BYTES = 890;
const WAVE62_MED_MOOD_PRUNE_MAX_BYTES = 540;

function trimRimworldMedQualPayloadObject(
  srcPayload: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const limit = aggressivePrune ? WAVE62_MED_MOOD_PRUNE_MAX_BYTES : WAVE62_MED_MOOD_NORMAL_MAX_BYTES;
  const p: Record<string, unknown> = { ...srcPayload };
  if (Array.isArray(srcPayload.ev)) {
    p.ev = (tailCap(srcPayload.ev, aggressivePrune ? 1 : 2) as unknown[]).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }
  if (Array.isArray(srcPayload.ft)) {
    p.ft = (tailCap(srcPayload.ft, aggressivePrune ? 1 : 3) as unknown[]).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }
  if (Array.isArray(srcPayload.aw)) {
    p.aw = (tailCap(srcPayload.aw, aggressivePrune ? 2 : 3) as unknown[]).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }
  if (Array.isArray(srcPayload.ac)) {
    p.ac = srcPayload.ac.slice(0, 8).map((row) => (Array.isArray(row) ? [...row] : row));
  }
  if (Array.isArray(srcPayload.bi)) {
    p.bi = srcPayload.bi.slice(0, aggressivePrune ? 8 : 12).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }

  let bytes = getByteLength(JSON.stringify(p));
  while (bytes > limit && Array.isArray(p.ev) && p.ev.length > 0) {
    p.ev.shift();
    bytes = getByteLength(JSON.stringify(p));
  }
  if (bytes > limit && Array.isArray(p.aw)) {
    for (const row of p.aw) {
      if (Array.isArray(row)) {
        if (typeof row[7] === 'string' && row[7].length > 0) row[7] = '';
        if (typeof row[8] === 'string' && row[8].length > 10) row[8] = row[8].slice(0, 10).trim();
        if (typeof row[5] === 'string' && row[5].length > 10) row[5] = row[5].slice(0, 10).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(p));
  }
  while (bytes > limit && Array.isArray(p.ft) && p.ft.length > 1) {
    p.ft.shift();
    bytes = getByteLength(JSON.stringify(p));
  }
  while (bytes > limit && Array.isArray(p.aw) && p.aw.length > 1) {
    p.aw.shift();
    bytes = getByteLength(JSON.stringify(p));
  }
  if (bytes > limit && Array.isArray(p.ft) && p.ft.length > 0) {
    p.ft = [];
    bytes = getByteLength(JSON.stringify(p));
  }
  if (bytes > limit && Array.isArray(p.aw) && p.aw.length > 0) {
    p.aw = [];
  }
  return p;
}

function compactRimworldMedQualForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
    const inner = trimRimworldMedQualPayloadObject(obj.p as Record<string, unknown>, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimRimworldMedQualPayloadObject(obj, aggressivePrune);
}

function trimRimworldMoodMentalPayloadObject(
  srcPayload: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const limit = aggressivePrune ? 520 : WAVE62_MED_MOOD_NORMAL_MAX_BYTES;
  const p: Record<string, unknown> = { ...srcPayload };
  const isNotable = (row: unknown): boolean =>
    Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);

  if (Array.isArray(srcPayload.ch)) {
    p.ch = (tailCap(srcPayload.ch, aggressivePrune ? 1 : 2) as unknown[]).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }
  if (Array.isArray(srcPayload.rm)) {
    p.rm = srcPayload.rm.slice(0, aggressivePrune ? 4 : 5).map((row) =>
      Array.isArray(row) ? [...row] : row
    );
  }
  if (Array.isArray(srcPayload.co)) {
    const notable = srcPayload.co.filter(isNotable);
    const calm = srcPayload.co.filter((r) => !isNotable(r));
    const maxCols = aggressivePrune ? 5 : 8;
    p.co = [...notable, ...calm]
      .slice(0, Math.max(notable.length, maxCols))
      .map((row) => (Array.isArray(row) ? [...row] : row));
  }

  let bytes = getByteLength(JSON.stringify(p));
  while (bytes > limit && Array.isArray(p.ch) && p.ch.length > 0) {
    p.ch.shift();
    bytes = getByteLength(JSON.stringify(p));
  }
  if (bytes > limit && Array.isArray(p.rm)) {
    for (const row of p.rm) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(p));
  }
  if (bytes > limit && Array.isArray(p.co)) {
    for (const row of p.co) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(p));
  }
  while (bytes > limit && Array.isArray(p.rm) && p.rm.length > 2) {
    p.rm.pop();
    bytes = getByteLength(JSON.stringify(p));
  }
  while (bytes > limit && Array.isArray(p.co) && p.co.length > 2) {
    let dropIdx = -1;
    for (let i = p.co.length - 1; i >= 0; i--) {
      if (!isNotable(p.co[i])) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    p.co.splice(dropIdx, 1);
    bytes = getByteLength(JSON.stringify(p));
  }
  while (bytes > limit && Array.isArray(p.rm) && p.rm.length > 1) {
    p.rm.pop();
    bytes = getByteLength(JSON.stringify(p));
  }
  return p;
}

function compactRimworldMoodMentalForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
    const inner = trimRimworldMoodMentalPayloadObject(obj.p as Record<string, unknown>, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimRimworldMoodMentalPayloadObject(obj, aggressivePrune);
}

function trimRimworldAgriPayloadObject(
  payload: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const maxBytes = aggressivePrune ? 460 : 880;
  const activeCv = Array.isArray(payload.cv)
    ? payload.cv.filter((row) => Array.isArray(row) && Number(row[3]) < 3)
    : [];
  const cvQuestIds = new Set(
    activeCv
      .map((row) => (Array.isArray(row) && typeof row[2] === 'string' ? row[2] : ''))
      .filter((id) => id.length > 0)
  );
  const qsArr = Array.isArray(payload.qs) ? payload.qs : [];
  const inProgQs = qsArr.filter(
    (row) => Array.isArray(row) && (Number(row[5]) === 1 || cvQuestIds.has(String(row[0] ?? '')))
  );
  const openQs = qsArr
    .filter(
      (row) =>
        Array.isArray(row) &&
        Number(row[5]) === 0 &&
        !cvQuestIds.has(String(row[0] ?? ''))
    )
    .slice(0, aggressivePrune ? 2 : 4);
  const txArr = Array.isArray(payload.tx)
    ? payload.tx.filter((row) => Array.isArray(row) && Number(row[2]) > 0).slice(0, aggressivePrune ? 2 : 4)
    : [];
  const next: Record<string, unknown> = {
    ...payload,
    ...(Array.isArray(payload.cv) ? { cv: activeCv } : {}),
    ...(Array.isArray(payload.qs) ? { qs: [...inProgQs, ...openQs] } : {}),
    ...(Array.isArray(payload.tx) ? { tx: txArr } : {}),
    ...(Array.isArray(payload.ch) ? { ch: tailCap(payload.ch, aggressivePrune ? 1 : 2) } : {}),
  };

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > maxBytes && Array.isArray(next.ch) && next.ch.length > 0) {
    next.ch = (next.ch as unknown[]).slice(1);
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > maxBytes && Array.isArray(next.qs) && next.qs.length > 1) {
    const arr = [...(next.qs as unknown[])];
    const dropIdx = arr.findIndex(
      (row) => Array.isArray(row) && Number(row[5]) !== 1 && !cvQuestIds.has(String(row[0] ?? ''))
    );
    if (dropIdx < 0) break;
    arr.splice(dropIdx, 1);
    next.qs = arr;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > maxBytes && Array.isArray(next.tx) && next.tx.length > 0) {
    next.tx = (next.tx as unknown[]).slice(0, -1);
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > maxBytes && Array.isArray(next.pl) && next.pl.length > 2) {
    const arr = [...(next.pl as unknown[])];
    let dropIdx = -1;
    for (let i = arr.length - 1; i >= 0; i--) {
      const row = arr[i];
      if (Array.isArray(row) && Number(row[7]) <= 0 && Number(row[3]) !== 3) {
        dropIdx = i;
        break;
      }
    }
    arr.splice(dropIdx >= 0 ? dropIdx : arr.length - 1, 1);
    next.pl = arr;
    bytes = getByteLength(JSON.stringify(next));
  }
  return next;
}

function compactRimworldAgriForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) innerObj = parsedInner;
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimRimworldAgriPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    if (typeof obj.hd === 'number' && Number.isFinite(obj.hd) && inner.hd === undefined) {
      inner.hd = Math.max(0, Math.floor(obj.hd));
    }
    return inner;
  }
  return trimRimworldAgriPayloadObject(obj, aggressivePrune);
}

function trimMechClustersPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 460 : 850;
  const clArr = Array.isArray(obj.cl) ? obj.cl : [];
  const activeCl = clArr.filter((c) => Array.isArray(c) && Number(c[2]) !== 2);
  const clearedCl = aggressivePrune
    ? []
    : clArr.filter((c) => Array.isArray(c) && Number(c[2]) === 2).slice(-1);
  const keptCl = [...activeCl, ...clearedCl].slice(0, aggressivePrune ? 2 : 3).map((c) =>
    Array.isArray(c)
      ? [
          ...c.slice(0, 10),
          Array.isArray(c[10]) ? c[10].map((b) => (Array.isArray(b) ? [...b] : b)) : [],
          Array.isArray(c[11]) ? c[11].map((u) => (Array.isArray(u) ? [...u] : u)) : [],
        ]
      : c
  );

  const wkArr = Array.isArray(obj.wk) ? obj.wk : [];
  const pendingWk = wkArr.filter((w) => Array.isArray(w) && Number(w[5]) === 0);
  const doneWk = aggressivePrune
    ? []
    : wkArr.filter((w) => Array.isArray(w) && Number(w[5]) === 1).slice(-1);
  const keptWk = [...pendingWk, ...doneWk].slice(0, aggressivePrune ? 4 : 8).map((w) =>
    Array.isArray(w) ? [...w] : w
  );

  // NEVER truncate 32-char colonistId (inj[0])!
  const inArr = Array.isArray(obj.in)
    ? obj.in.slice(-(aggressivePrune ? 2 : 4)).map((inj) => (Array.isArray(inj) ? [...inj] : inj))
    : [];

  const chArr = Array.isArray(obj.ch)
    ? obj.ch.slice(-(aggressivePrune ? 1 : 2)).map((e) =>
        Array.isArray(e) && typeof e[2] === 'string' && e[2].length > (aggressivePrune ? 36 : 52)
          ? [e[0], e[1], e[2].slice(0, aggressivePrune ? 36 : 52).trim()]
          : Array.isArray(e)
            ? [...e]
            : e
      )
    : [];

  const next: Record<string, unknown> = {
    ...obj,
    cl: keptCl,
    wk: keptWk,
    in: inArr,
    ch: chArr,
  };

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && (next.ch as unknown[]).length > 0) {
    (next.ch as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit) {
    const wks = next.wk as unknown[];
    const disIdx = wks.findIndex((w) => Array.isArray(w) && Number(w[5]) === 1);
    if (disIdx < 0) break;
    wks.splice(disIdx, 1);
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit) {
    const cls = next.cl as unknown[];
    const clrIdx = cls.findIndex((c) => Array.isArray(c) && Number(c[2]) === 2);
    if (clrIdx < 0) break;
    cls.splice(clrIdx, 1);
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.in as unknown[]).length > 1) {
    (next.in as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.wk as unknown[]).length > 2) {
    (next.wk as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit) {
    for (const c of next.cl as unknown[]) {
      if (!Array.isArray(c)) continue;
      if (typeof c[1] === 'string' && c[1].length > 10) c[1] = c[1].slice(0, 10).trim();
      if (Array.isArray(c[10])) c[10] = c[10].filter((b) => Array.isArray(b) && Number(b[2]) > 0);
      if (Array.isArray(c[11])) c[11] = c[11].filter((u) => Array.isArray(u) && Number(u[2]) > 0);
    }
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && (next.in as unknown[]).length > 0) {
    (next.in as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && (next.wk as unknown[]).length > 0) {
    (next.wk as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && (next.cl as unknown[]).length > 1) {
    (next.cl as unknown[]).pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (Array.isArray(next.wk) && next.wk.length === 0) delete next.wk;
  if (Array.isArray(next.in) && next.in.length === 0) delete next.in;
  if (Array.isArray(next.ch) && next.ch.length === 0) delete next.ch;
  return next;
}

function compactMechClustersForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) innerObj = parsedInner;
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimMechClustersPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    if (typeof obj.ls === 'number' && Number.isFinite(obj.ls) && inner.ls === undefined) {
      inner.ls = Math.max(0, Math.floor(obj.ls));
    }
    return inner;
  }
  return trimMechClustersPayloadObject(obj, aggressivePrune);
}

function trimRoyaltyPsycastsPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 460 : 850;
  // Preserve FULL 32-char colonistId (nb[i][0], ef[i][0])!
  const nbArr = Array.isArray(obj.nb)
    ? obj.nb
        .filter((row) => Array.isArray(row))
        .slice(0, aggressivePrune ? 4 : 6)
        .map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const efArr = Array.isArray(obj.ef)
    ? obj.ef.slice(-(aggressivePrune ? 2 : 4)).map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const cqArr = Array.isArray(obj.cq) ? obj.cq.slice(-(aggressivePrune ? 4 : 8)) : [];
  const chArr = Array.isArray(obj.ch)
    ? obj.ch.slice(-(aggressivePrune ? 1 : 2)).map((e) =>
        Array.isArray(e) && typeof e[2] === 'string' && e[2].length > (aggressivePrune ? 36 : 52)
          ? [e[0], e[1], e[2].slice(0, aggressivePrune ? 36 : 52).trim()]
          : Array.isArray(e)
            ? [...e]
            : e
      )
    : [];

  const next: Record<string, unknown> = {
    ...obj,
    nb: nbArr,
    ef: efArr,
    cq: cqArr,
    ch: chArr,
  };

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && (next.ch as unknown[]).length > 0) {
    (next.ch as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.ef as unknown[]).length > 1) {
    (next.ef as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.cq as unknown[]).length > 2) {
    (next.cq as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit) {
    for (const row of next.nb as unknown[]) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 8) {
        row[1] = row[1].slice(0, 8).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.ef as unknown[]).length > 0) {
    (next.ef as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && (next.cq as unknown[]).length > 0) {
    (next.cq as unknown[]).shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && (next.nb as unknown[]).length > 1) {
    (next.nb as unknown[]).pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (Array.isArray(next.ef) && next.ef.length === 0) delete next.ef;
  if (Array.isArray(next.cq) && next.cq.length === 0) delete next.cq;
  if (Array.isArray(next.ch) && next.ch.length === 0) delete next.ch;
  if (
    Array.isArray(next.nb) &&
    next.nb.length === 0 &&
    Number(next.q ?? 0) === 0 &&
    Array.isArray(next.st) &&
    next.st.every((n) => Number(n) === 0)
  ) {
    delete next.q;
    delete next.st;
  }
  return next;
}

function compactRoyaltyPsycastsForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) innerObj = parsedInner;
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimRoyaltyPsycastsPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimRoyaltyPsycastsPayloadObject(obj, aggressivePrune);
}

function isStorageBiotechStDefaultIdle(st: unknown): boolean {
  if (!Array.isArray(st) || st.length < 24) return false;
  return (
    Number(st[4]) === 1 &&
    Number(st[5]) === 1 &&
    Number(st[6]) === 0 &&
    Number(st[7]) === 0 &&
    Number(st[8]) === 0 &&
    Number(st[9]) === 0 &&
    Number(st[10]) === 0 &&
    Number(st[12]) === 0 &&
    Number(st[13]) === 0 &&
    Number(st[14]) === 0 &&
    Number(st[15]) === 0 &&
    st.slice(16, 24).every((n) => Number(n) === 0)
  );
}

function trimBiotechXenoPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 460 : 850;
  // Preserve FULL 32-char colonistId (co[i][0]) and mech master references!
  const coArr = Array.isArray(obj.co)
    ? obj.co
        .filter((row) => Array.isArray(row))
        .slice(0, aggressivePrune ? 4 : 7)
        .map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const gpArr = Array.isArray(obj.gp)
    ? obj.gp.slice(-(aggressivePrune ? 3 : 7)).map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const xgArr = Array.isArray(obj.xg)
    ? obj.xg.slice(-(aggressivePrune ? 2 : 4)).map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const mcArr = Array.isArray(obj.mc)
    ? obj.mc
        .filter((row) => Array.isArray(row) && (!aggressivePrune || Number(row[6]) !== 3))
        .slice(0, aggressivePrune ? 4 : 8)
        .map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const chArr = Array.isArray(obj.ch)
    ? obj.ch.slice(-(aggressivePrune ? 1 : 2)).map((e) =>
        Array.isArray(e) && typeof e[2] === 'string' && e[2].length > (aggressivePrune ? 36 : 52)
          ? [e[0], e[1], e[2].slice(0, aggressivePrune ? 36 : 52).trim()]
          : Array.isArray(e)
            ? [...e]
            : e
      )
    : [];

  const next: Record<string, unknown> = {
    ...obj,
    co: coArr,
    ...(gpArr.length > 0 ? { gp: gpArr } : {}),
    ...(xgArr.length > 0 ? { xg: xgArr } : {}),
    ...(mcArr.length > 0 ? { mc: mcArr } : {}),
    ...(chArr.length > 0 ? { ch: chArr } : {}),
  };
  if (gpArr.length === 0) delete next.gp;
  if (xgArr.length === 0) delete next.xg;
  if (mcArr.length === 0) delete next.mc;
  if (chArr.length === 0) delete next.ch;

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && Array.isArray(next.ch) && next.ch.length > 0) {
    next.ch.shift();
    if (next.ch.length === 0) delete next.ch;
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit) {
    for (const row of next.co as unknown[]) {
      if (Array.isArray(row)) {
        if (typeof row[1] === 'string' && row[1].length > 8) row[1] = row[1].slice(0, 8).trim();
        if (typeof row[2] === 'string' && row[2].length > 10) row[2] = row[2].slice(0, 10).trim();
        if (typeof row[11] === 'string' && row[11].length > 18) row[11] = row[11].slice(0, 18).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.gp) && next.gp.length > 2) {
    next.gp.shift();
    if (next.gp.length === 0) delete next.gp;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.xg) && next.xg.length > 1) {
    next.xg.shift();
    if (next.xg.length === 0) delete next.xg;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && Array.isArray(next.gp) && next.gp.length > 0) {
    next.gp.shift();
    if (next.gp.length === 0) delete next.gp;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && Array.isArray(next.mc) && next.mc.length > 2) {
    next.mc.pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && Array.isArray(next.co) && next.co.length > 1) {
    next.co.pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (
    Array.isArray(next.co) &&
    next.co.length === 0 &&
    !next.gp &&
    !next.xg &&
    !next.mc &&
    !next.ch &&
    isStorageBiotechStDefaultIdle(next.st)
  ) {
    delete next.st;
  }
  return next;
}

function compactBiotechXenoForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) innerObj = parsedInner;
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimBiotechXenoPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimBiotechXenoPayloadObject(obj, aggressivePrune);
}

function stripStorageDefaultIdeologyFields(next: Record<string, unknown>): void {
  if (Array.isArray(next.ch) && next.ch.length === 0) delete next.ch;
  if (Array.isArray(next.fs) && next.fs.every((n) => Number(n) === 0)) delete next.fs;
  if (Array.isArray(next.rc) && next.rc.every((n) => Number(n) === 0)) delete next.rc;
  if (Array.isArray(next.st) && next.st.every((n) => Number(n) === 0)) delete next.st;
  if (typeof next.pg === 'number' && next.pg === 0) delete next.pg;
  if (Array.isArray(next.mg) && String(next.mg[0] ?? '') === '' && Number(next.mg[1] ?? 0) === 0) {
    delete next.mg;
  }
  if (
    Array.isArray(next.al) &&
    Number(next.al[0]) === 0 &&
    Number(next.al[1]) === 0 &&
    Number(next.al[2]) === 2 &&
    Number(next.al[3]) === 3
  ) {
    delete next.al;
  }
  if (
    Array.isArray(next.hi) &&
    next.hi.length >= 10 &&
    Number(next.hi[0]) === 0 &&
    Number(next.hi[1]) === 0 &&
    Number(next.hi[2]) === 0 &&
    Number(next.hi[3]) === 0 &&
    Number(next.hi[4]) === 0 &&
    Number(next.hi[5]) === 0 &&
    Number(next.hi[6]) === 1 &&
    Number(next.hi[7]) === 0 &&
    Number(next.hi[8]) === 0 &&
    Number(next.hi[9]) === 0
  ) {
    delete next.hi;
  }
  if (
    Array.isArray(next.rl) &&
    next.rl.every(
      (r) =>
        Array.isArray(r) &&
        Number(r[0]) === 0 &&
        Number(r[1]) === 0 &&
        (!Array.isArray(r[2]) || r[2].length === 0) &&
        Number(r[3]) === 0 &&
        Number(r[4]) === 0 &&
        Number(r[5]) === 0
    )
  ) {
    delete next.rl;
  }
  if (Array.isArray(next.cp) && next.cp.length <= 1) delete next.cp;
  if (
    Array.isArray(next.cr) &&
    next.cr.length >= 6 &&
    String(next.cr[0] ?? '') === 'creed_frontier_charter' &&
    String(next.cr[1] ?? '') === 'Frontier Charter' &&
    Array.isArray(next.cr[2]) &&
    next.cr[2].length === 1 &&
    Number(next.cr[2][0]) === 4 &&
    Number(next.cr[4]) === 0 &&
    Number(next.cr[5]) === 0 &&
    Array.isArray(next.cr[3]) &&
    next.cr[3].join(',') === '1,1,1,0,0,0,1,0,0,0,1,1'
  ) {
    next.cr = ['', '', [4]];
    if (Array.isArray(next.co) && next.co.length === 0) {
      delete next.co;
    }
  }
}

function trimIdeologyPreceptsPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 460 : 850;
  // Preserve FULL 32-char colonistId (co[i][0], mg[0])!
  const coArr = Array.isArray(obj.co)
    ? obj.co
        .filter((row) => Array.isArray(row))
        .slice(0, aggressivePrune ? 4 : 6)
        .map((row) => (Array.isArray(row) ? [...row] : row))
    : [];
  const chArr = Array.isArray(obj.ch)
    ? obj.ch.slice(-(aggressivePrune ? 1 : 2)).map((e) =>
        Array.isArray(e) && typeof e[2] === 'string' && e[2].length > (aggressivePrune ? 36 : 52)
          ? [e[0], e[1], e[2].slice(0, aggressivePrune ? 36 : 52).trim()]
          : Array.isArray(e)
            ? [...e]
            : e
      )
    : [];

  const next: Record<string, unknown> = {
    ...obj,
    co: coArr,
    ...(chArr.length > 0 ? { ch: chArr } : {}),
  };
  if (chArr.length === 0) delete next.ch;
  stripStorageDefaultIdeologyFields(next);

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && Array.isArray(next.ch) && next.ch.length > 0) {
    next.ch.shift();
    if (next.ch.length === 0) delete next.ch;
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit) {
    for (const row of next.co as unknown[]) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 8) {
        row[1] = row[1].slice(0, 8).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.co) && next.co.length > 2) {
    const guideId = Array.isArray(next.mg) ? String(next.mg[0] ?? '') : '';
    let dropIdx = -1;
    for (let i = next.co.length - 1; i >= 0; i--) {
      const row = next.co[i];
      if (!Array.isArray(row)) continue;
      if (String(row[0]) === guideId || Number(row[2]) !== 0) continue;
      dropIdx = i;
      break;
    }
    if (dropIdx < 0) break;
    next.co.splice(dropIdx, 1);
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && Array.isArray(next.co) && next.co.length > 1) {
    next.co.pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  stripStorageDefaultIdeologyFields(next);
  return next;
}

function compactIdeologyPreceptsForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) innerObj = parsedInner;
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimIdeologyPreceptsPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimIdeologyPreceptsPayloadObject(obj, aggressivePrune);
}

function isStorageCrossDlcStDefaultIdle(st: unknown): boolean {
  if (!Array.isArray(st) || st.length === 0) return true;
  return st.every((n) => Number(n) === 0);
}

function stripStorageDefaultCrossDlcFields(next: Record<string, unknown>): void {
  if (Array.isArray(next.wk) && next.wk.length === 0) delete next.wk;
  if (Array.isArray(next.ca) && next.ca.length === 0) delete next.ca;
  if (Array.isArray(next.ch) && next.ch.length === 0) delete next.ch;
  if (next.ab === null) delete next.ab;
  if (next.sc === null) delete next.sc;
  if (next.vw === null) delete next.vw;
  if (typeof next.ld === 'number' && typeof next.d === 'number' && next.ld === next.d) {
    delete next.ld;
  }
  if (!next.ab && !next.wk && !next.sc && !next.vw && isStorageCrossDlcStDefaultIdle(next.st)) {
    delete next.st;
    delete next.w;
    delete next.s;
  }
}

function trimCrossDlcSynergyPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 450 : 850;
  // Preserve FULL 32-char instigatorId (sc[1]) & moralGuideId (vw[4])!
  const next: Record<string, unknown> = { ...obj };
  delete next.ch;
  delete next.ca;
  if (Array.isArray(next.ab) && Array.isArray(next.ab[10])) {
    const abCopy = [...next.ab];
    abCopy[10] = aggressivePrune
      ? (next.ab[10] as unknown[]).filter((e) => Array.isArray(e) && (Number(e[4]) & 1) !== 0)
      : [...(next.ab[10] as unknown[])];
    next.ab = abCopy;
  }
  if (Array.isArray(next.wk)) {
    next.wk = next.wk.slice(-(aggressivePrune ? 1 : 3));
  }
  stripStorageDefaultCrossDlcFields(next);

  let bytes = getByteLength(JSON.stringify(next));
  if (bytes > byteLimit && Array.isArray(next.ab) && Array.isArray(next.ab[10])) {
    const abCopy = [...next.ab];
    abCopy[10] = (next.ab[10] as unknown[]).filter(
      (e) => Array.isArray(e) && (Number(e[4]) & 1) !== 0
    );
    next.ab = abCopy;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.wk) && next.wk.length > 1) {
    next.wk.shift();
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > 850 && Array.isArray(next.wk)) {
    delete next.wk;
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > 850 && Array.isArray(next.ab) && Array.isArray(next.ab[10])) {
    const abCopy = [...next.ab];
    abCopy[10] = (next.ab[10] as unknown[]).slice(0, 6);
    next.ab = abCopy;
  }
  stripStorageDefaultCrossDlcFields(next);
  return next;
}

function compactCrossDlcSynergyForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) {
          innerObj = parsedInner;
        }
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimCrossDlcSynergyPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimCrossDlcSynergyPayloadObject(obj, aggressivePrune);
}

function stripStorageDefaultFreeSimMindsFields(next: Record<string, unknown>): void {
  if (Array.isArray(next.ch) && next.ch.length === 0) delete next.ch;
  if (Array.isArray(next.pr) && next.pr.length === 0) delete next.pr;
  if (Array.isArray(next.st) && next.st.every((n) => Number(n) === 0)) delete next.st;
  if (typeof next.sq === 'number' && next.sq === 0) delete next.sq;
  if (typeof next.lp === 'number' && next.lp === 0) delete next.lp;
  if (typeof next.t === 'number' && next.t === 12) delete next.t;
  if (typeof next.ld === 'number' && typeof next.d === 'number' && next.ld === next.d) {
    delete next.ld;
  }
  if (
    (!Array.isArray(next.co) || next.co.length === 0) &&
    !next.pr &&
    !next.st &&
    next.sq === undefined &&
    next.lp === undefined &&
    next.t === undefined
  ) {
    delete next.co;
    delete next.m;
    delete next.s;
  }
}

function trimFreeSimMindsPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean
): Record<string, unknown> {
  const byteLimit = aggressivePrune ? 440 : 850;
  // Preserve FULL 32-char colonistId (co[i][0])!
  const next: Record<string, unknown> = { ...obj };
  delete next.ch;
  if (Array.isArray(next.pr)) {
    const active = next.pr.filter(
      (row) => Array.isArray(row) && Number(row[3]) !== 2 && Number(row[3]) !== 4
    );
    const resolved = aggressivePrune
      ? []
      : next.pr.filter((row) => Array.isArray(row) && (Number(row[3]) === 2 || Number(row[3]) === 4)).slice(-1);
    const keptPr = [...active, ...resolved].slice(-(aggressivePrune ? 1 : 3));
    if (keptPr.length > 0) next.pr = keptPr;
    else delete next.pr;
  }
  if (Array.isArray(next.co)) {
    next.co = next.co.map((row) => (Array.isArray(row) ? [...row] : row));
  }
  stripStorageDefaultFreeSimMindsFields(next);

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && Array.isArray(next.pr) && next.pr.length > 1) {
    const resIdx = next.pr.findIndex(
      (row) => Array.isArray(row) && (Number(row[3]) === 2 || Number(row[3]) === 4)
    );
    if (resIdx >= 0) next.pr.splice(resIdx, 1);
    else next.pr.shift();
    stripStorageDefaultFreeSimMindsFields(next);
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit && Array.isArray(next.co)) {
    for (const row of next.co) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 8) {
        row[1] = row[1].slice(0, 8).trim();
      }
    }
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > 850 && Array.isArray(next.co) && next.co.length > 1) {
    next.co.pop();
    bytes = getByteLength(JSON.stringify(next));
  }
  stripStorageDefaultFreeSimMindsFields(next);
  return next;
}

function compactFreeSimMindsForSave(raw: unknown, aggressivePrune: boolean): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) {
          innerObj = parsedInner;
        }
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    const inner = trimFreeSimMindsPayloadObject(innerObj, aggressivePrune);
    if (typeof obj.d === 'number' && Number.isFinite(obj.d) && inner.ld === undefined) {
      inner.ld = Math.max(0, Math.floor(obj.d));
    }
    return inner;
  }
  return trimFreeSimMindsPayloadObject(obj, aggressivePrune);
}

function isStorageMultiEraArchPristine(obj: Record<string, unknown>): boolean {
  if (Number(obj.m) !== 1 && !Array.isArray(obj.h) && !obj.tier && !Array.isArray(obj.wings)) {
    return true;
  }
  if (Number(obj.m) === 1 && Array.isArray(obj.h)) {
    const h = obj.h as unknown[];
    if (Math.floor(Number(h[3]) || 0) > 0 || Math.floor(Number(h[5]) || 0) > 0) return false;
    const k = Array.isArray(obj.k) ? (obj.k as unknown[]) : [];
    if (
      Math.floor(Number(k[0]) || 0) > 0 ||
      Math.floor(Number(k[2]) || 0) > 0 ||
      Math.floor(Number(k[3]) || 0) > 0 ||
      Math.floor(Number(k[4]) || 0) > 0
    ) {
      return false;
    }
    if (Array.isArray(obj.w)) {
      for (const row of obj.w) {
        if (!Array.isArray(row)) continue;
        if (
          Math.floor(Number(row[0]) || 0) > 0 ||
          Math.floor(Number(row[1]) || 0) > 0 ||
          Math.floor(Number(row[3]) || 0) > 0
        ) {
          return false;
        }
      }
    }
    return true;
  }
  if (typeof obj.tier === 'string' && obj.tier !== 'wood') return false;
  if (typeof obj.insulated === 'number' && obj.insulated > 0) return false;
  if (Array.isArray(obj.wings)) {
    for (const row of obj.wings) {
      if (!Array.isArray(row)) continue;
      if (
        Math.floor(Number(row[0]) || 0) > 0 ||
        Math.floor(Number(row[1]) || 0) > 0 ||
        Math.floor(Number(row[3]) || 0) > 0
      ) {
        return false;
      }
    }
  }
  return true;
}

function trimMultiEraArchPayloadObject(
  obj: Record<string, unknown>,
  aggressivePrune: boolean,
  omitIfPristine: boolean
): Record<string, unknown> | undefined {
  if (isStorageMultiEraArchPristine(obj)) {
    if (omitIfPristine) return undefined;
    const d =
      typeof obj.d === 'number' && Number.isFinite(obj.d)
        ? Math.max(1, Math.floor(obj.d))
        : Array.isArray(obj.h)
          ? Math.max(1, Math.floor(Number(obj.h[1]) || 1))
          : typeof obj.day === 'number' && Number.isFinite(obj.day)
            ? Math.max(1, Math.floor(obj.day))
            : undefined;
    return d !== undefined ? { v: 1, d } : { v: 1 };
  }

  const byteLimit = aggressivePrune ? 320 : 550;
  const next: Record<string, unknown> = { ...obj };
  if (aggressivePrune) {
    delete next.ch;
    delete next.chronicle;
    delete next.tx;
    delete next.extraTech;
    if (Array.isArray(next.r)) next.r = [0, 0, 0, 0, 0];
  } else {
    if (Array.isArray(next.ch) && next.ch.length > 2) {
      next.ch = next.ch.slice(-2);
    }
    if (Array.isArray(next.chronicle) && next.chronicle.length > 2) {
      next.chronicle = next.chronicle.slice(-2);
    }
  }
  if (Array.isArray(next.h) && typeof next.ld === 'number' && next.ld === Number(next.h[1])) {
    delete next.ld;
  }

  let bytes = getByteLength(JSON.stringify(next));
  while (bytes > byteLimit && Array.isArray(next.ch) && next.ch.length > 0) {
    next.ch = next.ch.slice(1);
    if ((next.ch as unknown[]).length === 0) delete next.ch;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.chronicle) && next.chronicle.length > 0) {
    next.chronicle = next.chronicle.slice(1);
    if ((next.chronicle as unknown[]).length === 0) delete next.chronicle;
    bytes = getByteLength(JSON.stringify(next));
  }
  while (bytes > byteLimit && Array.isArray(next.tx) && next.tx.length > 0) {
    next.tx = next.tx.slice(0, -1);
    if ((next.tx as unknown[]).length === 0) delete next.tx;
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > byteLimit && Array.isArray(next.r)) {
    next.r = [0, 0, 0, 0, 0];
    bytes = getByteLength(JSON.stringify(next));
  }
  if (bytes > 850) {
    delete next.ch;
    delete next.chronicle;
    delete next.tx;
    delete next.extraTech;
    if (Array.isArray(next.r)) next.r = [0, 0, 0, 0, 0];
  }
  return next;
}

function compactMultiEraArchForSave(
  raw: unknown,
  aggressivePrune: boolean,
  omitIfPristine = false
): unknown {
  if (!raw) return undefined;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return undefined;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return undefined;
  if ('p' in obj && obj.p !== undefined) {
    let innerObj: Record<string, unknown> | null = null;
    if (typeof obj.p === 'string') {
      try {
        const parsedInner = JSON.parse(obj.p) as Record<string, unknown>;
        if (parsedInner && typeof parsedInner === 'object' && !Array.isArray(parsedInner)) {
          innerObj = parsedInner;
        }
      } catch {
        return undefined;
      }
    } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
      innerObj = obj.p as Record<string, unknown>;
    }
    if (!innerObj) return undefined;
    return trimMultiEraArchPayloadObject(innerObj, aggressivePrune, omitIfPristine);
  }
  return trimMultiEraArchPayloadObject(obj, aggressivePrune, omitIfPristine);
}

function compactRuntimeBridgeMetadata(
  state: GameState,
  aggressivePrune: boolean
): Record<string, unknown> {
  const raw = state as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  const ss = raw.signatureStories16 as Record<string, unknown> | undefined;
  if (ss && typeof ss === 'object' && !Array.isArray(ss)) {
    const bp = ss.berryProvenance as Record<string, unknown> | undefined;
    out.signatureStories16 = {
      ...ss,
      weatherHistory: tailCap(ss.weatherHistory, aggressivePrune ? 8 : 24),
      rejectedTravelers: tailCap(ss.rejectedTravelers, aggressivePrune ? 6 : 20),
      ...(bp && typeof bp === 'object' && !Array.isArray(bp)
        ? {
            berryProvenance: {
              ...bp,
              seenBushTiles: tailCap(bp.seenBushTiles, aggressivePrune ? 6 : 12),
              lots: tailCap(bp.lots, aggressivePrune ? 6 : 12),
              cookedBatches: tailCap(bp.cookedBatches, aggressivePrune ? 6 : 12),
              namedRecipes: tailCap(bp.namedRecipes, aggressivePrune ? 6 : 12),
            },
          }
        : {}),
    };
  }

  const eb = raw.everydayBonds16 as Record<string, unknown> | undefined;
  if (eb && typeof eb === 'object' && !Array.isArray(eb)) {
    const sariArcs = Array.isArray(eb.sariArcs)
      ? eb.sariArcs.slice(-4).map((arc) => {
          if (!arc || typeof arc !== 'object' || Array.isArray(arc)) return arc;
          const a = arc as Record<string, unknown>;
          return {
            ...a,
            chronicle: tailCap(a.chronicle, aggressivePrune ? 4 : 12),
            adaptations: tailCap(a.adaptations, aggressivePrune ? 4 : 8),
          };
        })
      : eb.sariArcs;
    out.everydayBonds16 = {
      ...eb,
      gatherings: tailCap(eb.gatherings, aggressivePrune ? 2 : 12),
      openingArcs: tailCap(eb.openingArcs, aggressivePrune ? 2 : 4),
      sariArcs,
      bedContentions: tailCap(eb.bedContentions, aggressivePrune ? 2 : 12),
      portionMisunderstandings: tailCap(eb.portionMisunderstandings, aggressivePrune ? 2 : 12),
      diningRecords: tailCap(eb.diningRecords, aggressivePrune ? 3 : 16),
      lifeWeb: tailCap(eb.lifeWeb, aggressivePrune ? 3 : 24),
      onboardings: tailCap(eb.onboardings, aggressivePrune ? 3 : 12),
      householdFavors: tailCap(eb.householdFavors, aggressivePrune ? 3 : 16),
      leanSeasonHistory: tailCap(eb.leanSeasonHistory, aggressivePrune ? 2 : 12),
      behavioralReports: tailCap(eb.behavioralReports, aggressivePrune ? 2 : 12),
      breakthroughs: tailCap(eb.breakthroughs, aggressivePrune ? 3 : 12),
      culturalTensions: tailCap(eb.culturalTensions, aggressivePrune ? 2 : 12),
      spaceAssessments: tailCap(eb.spaceAssessments, aggressivePrune ? 2 : 12),
    };
  }

  const cp = raw.civicPolitics16 as Record<string, unknown> | undefined;
  if (cp && typeof cp === 'object' && !Array.isArray(cp)) {
    const boundedGriefs =
      aggressivePrune && Array.isArray(cp.griefRecords)
        ? cp.griefRecords.slice(-1).map((gr) => {
            if (!gr || typeof gr !== 'object' || Array.isArray(gr)) return gr;
            const g = gr as Record<string, unknown>;
            return {
              ...g,
              ...(Array.isArray(g.entries) ? { entries: g.entries.slice(-2) } : {}),
            };
          })
        : tailCap(cp.griefRecords, 12);
    out.civicPolitics16 = {
      ...cp,
      commitments: tailCap(cp.commitments, aggressivePrune ? 4 : 16),
      griefRecords: boundedGriefs,
      votes: tailCap(cp.votes, aggressivePrune ? 3 : 12),
      voluntaryAids: tailCap(cp.voluntaryAids, aggressivePrune ? 3 : 12),
      betrayals: tailCap(cp.betrayals, aggressivePrune ? 3 : 12),
      tributeMemories: tailCap(cp.tributeMemories, aggressivePrune ? 3 : 12),
      hvacPromises: tailCap(cp.hvacPromises, aggressivePrune ? 3 : 12),
      patronageDebts: tailCap(cp.patronageDebts, aggressivePrune ? 3 : 16),
      enterpriseLedger: tailCap(cp.enterpriseLedger, aggressivePrune ? 3 : 16),
      apprenticeships: tailCap(cp.apprenticeships, aggressivePrune ? 3 : 12),
      lifeStageTransitions: tailCap(cp.lifeStageTransitions, aggressivePrune ? 3 : 16),
      ...(Array.isArray(cp.festivalHistory)
        ? { festivalHistory: tailCap(cp.festivalHistory, aggressivePrune ? 2 : 8) }
        : {}),
      ...(Array.isArray(cp.hearingHistory)
        ? { hearingHistory: tailCap(cp.hearingHistory, aggressivePrune ? 2 : 6) }
        : {}),
    };
  }

  const cs = raw.civicSystems14 as Record<string, unknown> | undefined;
  if (cs && typeof cs === 'object' && !Array.isArray(cs)) {
    out.civicSystems14 = {
      ...cs,
      schoolSessions: tailCap(cs.schoolSessions, aggressivePrune ? 4 : 12),
      utilityNodes: tailCap(cs.utilityNodes, aggressivePrune ? 6 : 24),
      utilityConduits: tailCap(cs.utilityConduits, aggressivePrune ? 6 : 24),
      discoveries: tailCap(cs.discoveries, aggressivePrune ? 6 : 24),
    };
  }

  const tm = raw.tacticalMedicine17 as Record<string, unknown> | undefined;
  if (tm && typeof tm === 'object' && !Array.isArray(tm)) {
    const fm = tm.flankMemory as Record<string, Record<string, unknown>> | undefined;
    let boundedFlankMemory: unknown = fm;
    if (fm && typeof fm === 'object' && !Array.isArray(fm)) {
      const nextFm: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fm)) {
        nextFm[k] =
          v && typeof v === 'object' && !Array.isArray(v)
            ? { ...v, history: tailCap(v.history, aggressivePrune ? 4 : 8) }
            : v;
      }
      boundedFlankMemory = nextFm;
    }
    out.tacticalMedicine17 = {
      ...tm,
      crises: tailCap(tm.crises, 12),
      conditions: tailCap(tm.conditions, 16),
      intelCues: tailCap(tm.intelCues, 12),
      flankMemory: boundedFlankMemory,
    };
  }

  const geo = raw.geopoliticsLegacy17 as Record<string, unknown> | undefined;
  if (geo && typeof geo === 'object' && !Array.isArray(geo)) {
    const cities = Array.isArray(geo.autonomousCities)
      ? geo.autonomousCities.slice(-(aggressivePrune ? 4 : 8)).map((city) => {
          if (!city || typeof city !== 'object' || Array.isArray(city)) return city;
          const c = city as Record<string, unknown>;
          return {
            ...c,
            leadershipHistory: tailCap(c.leadershipHistory, aggressivePrune ? 1 : 6),
          };
        })
      : geo.autonomousCities;
    let guests: unknown = geo.lodgingGuests;
    if (Array.isArray(geo.lodgingGuests) && geo.lodgingGuests.length > (aggressivePrune ? 6 : 16)) {
      const staying = geo.lodgingGuests.filter(
        (g) => g && typeof g === 'object' && (g as Record<string, unknown>).status === 'staying'
      );
      const departed = geo.lodgingGuests
        .filter(
          (g) => !g || typeof g !== 'object' || (g as Record<string, unknown>).status !== 'staying'
        )
        .slice(-(aggressivePrune ? 2 : 8));
      guests = [...staying, ...departed];
    }
    const histfigs = Array.isArray(geo.histfigs)
      ? geo.histfigs.slice(-(aggressivePrune ? 3 : 8)).map((fig) => {
          if (!fig || typeof fig !== 'object' || Array.isArray(fig)) return fig;
          const f = fig as Record<string, unknown>;
          return {
            ...f,
            ...(Array.isArray(f.actionLog) ? { actionLog: tailCap(f.actionLog, aggressivePrune ? 1 : 4) } : {}),
            ...(Array.isArray(f.deeds) ? { deeds: tailCap(f.deeds, aggressivePrune ? 1 : 6) } : {}),
          };
        })
      : geo.histfigs;
    const rawFavorLedger = geo.favorLedger as Record<string, Record<string, unknown>> | undefined;
    let favorLedger: unknown = rawFavorLedger;
    if (rawFavorLedger && typeof rawFavorLedger === 'object' && !Array.isArray(rawFavorLedger)) {
      const nextLedger: Record<string, unknown> = {};
      for (const [fk, fv] of Object.entries(rawFavorLedger)) {
        nextLedger[fk] =
          fv && typeof fv === 'object' && !Array.isArray(fv)
            ? { ...fv, recentEvents: tailCap(fv.recentEvents, aggressivePrune ? 1 : 5) }
            : fv;
      }
      favorLedger = nextLedger;
    }
    const rawPreLanding = geo.preLandingHistory as Record<string, unknown> | undefined;
    const boundedPreLanding =
      aggressivePrune && rawPreLanding && typeof rawPreLanding === 'object' && !Array.isArray(rawPreLanding)
        ? {
            ...rawPreLanding,
            ...(Array.isArray(rawPreLanding.figures) ? { figures: rawPreLanding.figures.slice(0, 2) } : {}),
            ...(Array.isArray(rawPreLanding.events) ? { events: rawPreLanding.events.slice(-2) } : {}),
            ...(Array.isArray(rawPreLanding.wars) ? { wars: rawPreLanding.wars.slice(-1) } : {}),
            ...(Array.isArray(rawPreLanding.artifacts) ? { artifacts: rawPreLanding.artifacts.slice(0, 2) } : {}),
          }
        : rawPreLanding;
    out.geopoliticsLegacy17 = {
      ...geo,
      historicalArcs: tailCap(geo.historicalArcs, aggressivePrune ? 2 : 12),
      followUpEvents: tailCap(geo.followUpEvents, aggressivePrune ? 2 : 12),
      regionalTradeHistory: tailCap(geo.regionalTradeHistory, aggressivePrune ? 2 : 16),
      eyewitnessIntel: tailCap(geo.eyewitnessIntel, aggressivePrune ? 2 : 12),
      compoundOutcomeTraces: tailCap(geo.compoundOutcomeTraces, aggressivePrune ? 2 : 12),
      ...(Array.isArray(geo.frontlineEvents) ? { frontlineEvents: tailCap(geo.frontlineEvents, aggressivePrune ? 2 : 6) } : {}),
      autonomousCities: cities,
      lodgingGuests: guests,
      ...(histfigs !== undefined ? { histfigs } : {}),
      ...(favorLedger !== undefined ? { favorLedger } : {}),
      ...(boundedPreLanding !== undefined ? { preLandingHistory: boundedPreLanding } : {}),
    };
  }

  const to = raw.transportOrbit17 as Record<string, unknown> | undefined;
  if (to && typeof to === 'object' && !Array.isArray(to)) {
    const maritime = to.maritime as Record<string, unknown> | undefined;
    const aviation = to.aviation as Record<string, unknown> | undefined;
    const orbital = to.orbital as Record<string, unknown> | undefined;
    const causal = to.causalLedger as Record<string, unknown> | undefined;
    out.transportOrbit17 = {
      ...to,
      ...(maritime && typeof maritime === 'object' && !Array.isArray(maritime)
        ? {
            maritime: {
              ...maritime,
              islandNewsLog: tailCap(maritime.islandNewsLog, aggressivePrune ? 4 : 12),
              quarantineHistory: tailCap(maritime.quarantineHistory, aggressivePrune ? 4 : 12),
            },
          }
        : {}),
      ...(aviation && typeof aviation === 'object' && !Array.isArray(aviation)
        ? {
            aviation: {
              ...aviation,
              evacuationRecords: tailCap(aviation.evacuationRecords, aggressivePrune ? 4 : 12),
            },
          }
        : {}),
      ...(orbital && typeof orbital === 'object' && !Array.isArray(orbital)
        ? {
            orbital: {
              ...orbital,
              staticTests: tailCap(orbital.staticTests, aggressivePrune ? 4 : 12),
              launchDecisionHistory: tailCap(orbital.launchDecisionHistory, aggressivePrune ? 4 : 12),
            },
          }
        : {}),
      siteEncounters: tailCap(to.siteEncounters, aggressivePrune ? 4 : 16),
      ...(causal && typeof causal === 'object' && !Array.isArray(causal)
        ? {
            causalLedger: {
              ...causal,
              evidence: tailCap(causal.evidence, aggressivePrune ? 6 : 24),
              encounters: tailCap(causal.encounters, aggressivePrune ? 4 : 16),
            },
          }
        : {}),
    };
  }

  const sd = raw.storyletDirector18 as Record<string, unknown> | undefined;
  if (aggressivePrune && sd && typeof sd === 'object' && !Array.isArray(sd) && Array.isArray(sd.history) && sd.history.length > 2) {
    out.storyletDirector18 = {
      ...sd,
      history: tailCap(sd.history, 2),
    };
  }

  const sl = raw.societyLegacy16 as Record<string, unknown> | undefined;
  if (sl && typeof sl === 'object' && !Array.isArray(sl)) {
    const cap = aggressivePrune ? 3 : 14;
    let boundedSecretHooks: unknown = sl.secretHooks;
    if (aggressivePrune && Array.isArray(sl.secretHooks) && sl.secretHooks.length > 4) {
      const activeHooks = sl.secretHooks.filter(
        (h) => h && typeof h === 'object' && (h as { active?: boolean }).active
      );
      const inactiveHooks = sl.secretHooks.filter(
        (h) => !h || typeof h !== 'object' || !(h as { active?: boolean }).active
      );
      boundedSecretHooks = [...activeHooks.slice(-3), ...inactiveHooks.slice(-1)].slice(-4);
    }
    out.societyLegacy16 = {
      ...sl,
      ...(Array.isArray(sl.secrets) ? { secrets: tailCap(sl.secrets, cap) } : {}),
      ...(Array.isArray(sl.hooks) ? { hooks: tailCap(sl.hooks, cap) } : {}),
      ...(Array.isArray(sl.secretHooks) ? { secretHooks: boundedSecretHooks } : {}),
      ...(aggressivePrune && Array.isArray(sl.opinionClaims) && sl.opinionClaims.length > 2
        ? { opinionClaims: tailCap(sl.opinionClaims, 2) }
        : {}),
      ...(Array.isArray(sl.witnessedSecrets) ? { witnessedSecrets: tailCap(sl.witnessedSecrets, cap) } : {}),
      ...(Array.isArray(sl.gossipLog) ? { gossipLog: tailCap(sl.gossipLog, cap) } : {}),
      ...(Array.isArray(sl.justiceCases) ? { justiceCases: tailCap(sl.justiceCases, cap) } : {}),
      ...(Array.isArray(sl.strikes) ? { strikes: tailCap(sl.strikes, cap) } : {}),
      ...(Array.isArray(sl.successions) ? { successions: tailCap(sl.successions, cap) } : {}),
      ...(Array.isArray(sl.wageLedger) ? { wageLedger: tailCap(sl.wageLedger, cap) } : {}),
      ...(Array.isArray(sl.history) ? { history: tailCap(sl.history, cap) } : {}),
      ...(Array.isArray(sl.colonyHistory) ? { colonyHistory: tailCap(sl.colonyHistory, cap) } : {}),
    };
  }

  const le = raw.livingExpansion as Record<string, unknown> | undefined;
  if (le && typeof le === 'object' && !Array.isArray(le)) {
    const compactedLe: Record<string, unknown> = {
      version: typeof le.version === 'number' ? le.version : 1,
      lastExpansionDay: typeof le.lastExpansionDay === 'number' ? le.lastExpansionDay : 0,
    };
    const gw = le.grandWorld as Record<string, unknown> | undefined;
    if (gw && typeof gw === 'object' && !Array.isArray(gw)) {
      compactedLe.grandWorld = {
        ...gw,
        ...(Array.isArray(gw.ch) ? { ch: tailCap(gw.ch, aggressivePrune ? 1 : 2) } : {}),
      };
    }
    const am = le.aiMind as Record<string, unknown> | undefined;
    if (am && typeof am === 'object' && !Array.isArray(am)) {
      compactedLe.aiMind = {
        ...am,
        ...(Array.isArray(am.t) ? { t: tailCap(am.t, 1) } : {}),
        ...(Array.isArray(am.d) ? { d: tailCap(am.d, 2) } : {}),
        ...(Array.isArray(am.thoughts) ? { thoughts: tailCap(am.thoughts, 1) } : {}),
        ...(Array.isArray(am.dialogues) ? { dialogues: tailCap(am.dialogues, 2) } : {}),
      };
    }
    if (le.professionsByColonist && typeof le.professionsByColonist === 'object') {
      compactedLe.professionsByColonist = le.professionsByColonist;
    }
    if (le.domesticEconomy && typeof le.domesticEconomy === 'object') {
      compactedLe.domesticEconomy = le.domesticEconomy;
    }
    if (le.ideoligion && typeof le.ideoligion === 'object') {
      compactedLe.ideoligion = le.ideoligion;
    }
    if (le.offensiveAssault && typeof le.offensiveAssault === 'object') {
      compactedLe.offensiveAssault = le.offensiveAssault;
    }
    if (le.acn && typeof le.acn === 'object') {
      compactedLe.acn = le.acn;
    }
    if (le.gov && typeof le.gov === 'object') {
      compactedLe.gov = le.gov;
    }
    if (le.mayorPets && typeof le.mayorPets === 'object') {
      compactedLe.mayorPets = le.mayorPets;
    }
    if (le.frontierTransport && typeof le.frontierTransport === 'object') {
      compactedLe.frontierTransport = le.frontierTransport;
    }
    if (le.emergentSandbox && typeof le.emergentSandbox === 'object') {
      compactedLe.emergentSandbox = le.emergentSandbox;
    }
    if (le.federation && typeof le.federation === 'object') {
      const fed = le.federation as Record<string, unknown>;
      compactedLe.federation = aggressivePrune
        ? {
            ...fed,
            ...(Array.isArray(fed.cr) ? { cr: tailCap(fed.cr, 2) } : {}),
            ...(Array.isArray(fed.rc) ? { rc: tailCap(fed.rc, 2) } : {}),
          }
        : fed;
    }
    if (le.structuresTemp && typeof le.structuresTemp === 'object') {
      const stTemp = le.structuresTemp as Record<string, unknown>;
      compactedLe.structuresTemp =
        aggressivePrune && Array.isArray(stTemp.c)
          ? { ...stTemp, c: tailCap(stTemp.c, 2) }
          : stTemp;
    }
    if (le.commsOrbital && typeof le.commsOrbital === 'object') {
      const co = le.commsOrbital as Record<string, unknown>;
      compactedLe.commsOrbital = aggressivePrune
        ? {
            ...co,
            ...(Array.isArray(co.ch) ? { ch: tailCap(co.ch, 1) } : {}),
            ...(Array.isArray(co.c) ? { c: tailCap(co.c, 2) } : {}),
            ...(Array.isArray(co.tr) ? { tr: tailCap(co.tr, 2) } : {}),
            ...(Array.isArray(co.fc) ? { fc: tailCap(co.fc, 2) } : {}),
            ...(Array.isArray(co.pm) ? { pm: tailCap(co.pm, 2) } : {}),
          }
        : co;
    }
    if (le.anomalyOdyssey && typeof le.anomalyOdyssey === 'object') {
      const ao = le.anomalyOdyssey as Record<string, unknown>;
      compactedLe.anomalyOdyssey = aggressivePrune
        ? {
            ...ao,
            ...(Array.isArray(ao.ch) ? { ch: tailCap(ao.ch, 1) } : {}),
            ...(Array.isArray(ao.inc) ? { inc: tailCap(ao.inc, 1) } : {}),
            ...(Array.isArray(ao.exp) ? { exp: tailCap(ao.exp, 1) } : {}),
          }
        : ao;
    }
    if (le.norlandCourt && typeof le.norlandCourt === 'object') {
      const nc = le.norlandCourt as Record<string, unknown>;
      compactedLe.norlandCourt = aggressivePrune
        ? {
            ...nc,
            ...(Array.isArray(nc.ch) ? { ch: tailCap(nc.ch, 1) } : {}),
            ...(Array.isArray(nc.dp) ? { dp: tailCap(nc.dp, 4) } : {}),
            ...(Array.isArray(nc.b) ? { b: tailCap(nc.b, 4) } : {}),
          }
        : nc;
    }
    if (le.strategicSiege && typeof le.strategicSiege === 'object') {
      compactedLe.strategicSiege = le.strategicSiege;
    }
    if (le.cityQuarters && typeof le.cityQuarters === 'object') {
      compactedLe.cityQuarters = le.cityQuarters;
    }
    if (le.dynastyInnov && typeof le.dynastyInnov === 'object') {
      compactedLe.dynastyInnov = le.dynastyInnov;
    }
    if (le.maritimePolitics && typeof le.maritimePolitics === 'object') {
      const mp = le.maritimePolitics as Record<string, unknown>;
      const mpPayload = mp.p as Record<string, unknown> | undefined;
      compactedLe.maritimePolitics =
        aggressivePrune && mpPayload && typeof mpPayload === 'object'
          ? {
              ...mp,
              p: {
                ...mpPayload,
                ...(Array.isArray(mpPayload.ch) ? { ch: tailCap(mpPayload.ch, 1) } : {}),
                ...(Array.isArray(mpPayload.al) ? { al: tailCap(mpPayload.al, 2) } : {}),
              },
            }
          : mp;
    }
    if (le.alienAscension && typeof le.alienAscension === 'object') {
      const aa = le.alienAscension as Record<string, unknown>;
      const aaPayload = aa.p as Record<string, unknown> | undefined;
      compactedLe.alienAscension =
        aggressivePrune && aaPayload && typeof aaPayload === 'object'
          ? {
              ...aa,
              p: {
                ...aaPayload,
                ...(Array.isArray(aaPayload.ch) ? { ch: tailCap(aaPayload.ch, 1) } : {}),
                ...(Array.isArray(aaPayload.pr) ? { pr: tailCap(aaPayload.pr, 1) } : {}),
              },
            }
          : aa;
    }
    if (le.storyteller && typeof le.storyteller === 'object') {
      compactedLe.storyteller = le.storyteller;
      if (aggressivePrune) {
        const st = le.storyteller as Record<string, unknown>;
        const stPayload = st.p as Record<string, unknown> | undefined;
        if (stPayload && typeof stPayload === 'object' && Array.isArray(stPayload.ch)) {
          compactedLe.storyteller = { ...st, p: { ...stPayload, ch: tailCap(stPayload.ch, 1) } };
        }
      }
    }
    if (le.offworld && typeof le.offworld === 'object' && !Array.isArray(le.offworld)) {
      const ow = le.offworld as Record<string, unknown>;
      const owPayload = ow.p as Record<string, unknown> | undefined;
      if (aggressivePrune && owPayload && typeof owPayload === 'object' && !Array.isArray(owPayload)) {
        compactedLe.offworld = {
          ...ow,
          p: {
            ...owPayload,
            ...(Array.isArray(owPayload.ch) ? { ch: tailCap(owPayload.ch, 1) } : {}),
            ...(Array.isArray(owPayload.la) ? { la: tailCap(owPayload.la, 2) } : {}),
          },
        };
      } else if (aggressivePrune && (Array.isArray(ow.ch) || Array.isArray(ow.la))) {
        compactedLe.offworld = {
          ...ow,
          ...(Array.isArray(ow.ch) ? { ch: tailCap(ow.ch, 1) } : {}),
          ...(Array.isArray(ow.la) ? { la: tailCap(ow.la, 2) } : {}),
        };
      } else {
        compactedLe.offworld = ow;
      }
    } else if (typeof le.offworld === 'string') {
      compactedLe.offworld = le.offworld;
    }
    if (
      le.activeExoplanet &&
      typeof le.activeExoplanet === 'object' &&
      !Array.isArray(le.activeExoplanet)
    ) {
      const compactExo = compactActiveExoplanetForSave(le.activeExoplanet);
      if (compactExo) {
        compactedLe.activeExoplanet = compactExo;
      }
    }
    if (
      le.exoplanetRuntime &&
      typeof le.exoplanetRuntime === 'object' &&
      !Array.isArray(le.exoplanetRuntime)
    ) {
      const er = le.exoplanetRuntime as Record<string, unknown>;
      const compactRt: Record<string, unknown> = {
        v: 1,
        d: typeof er.d === 'number' && Number.isFinite(er.d) ? Math.max(1, Math.floor(er.d)) : 1,
        r: typeof er.r === 'number' && Number.isFinite(er.r) ? Math.max(0, Math.floor(er.r)) : 0,
        vp: typeof er.vp === 'number' && Number.isFinite(er.vp) ? Math.max(0, Math.floor(er.vp)) : 0,
      };
      if (typeof er.m === 'string' && er.m.trim().length > 0) {
        compactRt.m = er.m.trim().slice(0, 28);
      }
      compactedLe.exoplanetRuntime = compactRt;
    }
    if (le.alienTech && typeof le.alienTech === 'object' && !Array.isArray(le.alienTech)) {
      const at = le.alienTech as Record<string, unknown>;
      const compactAt: Record<string, unknown> = {
        ...at,
        ...(Array.isArray(at.decodedBlueprints)
          ? { decodedBlueprints: at.decodedBlueprints.slice(0, 14) }
          : {}),
        ...(Array.isArray(at.xenoAndroids)
          ? { xenoAndroids: at.xenoAndroids.slice(0, 6) }
          : {}),
        ...(Array.isArray(at.androids) ? { androids: at.androids.slice(0, 6) } : {}),
      };
      if (getByteLength(JSON.stringify(compactAt)) <= 1200) {
        compactedLe.alienTech = compactAt;
      }
    }
    if (
      le.exoplanetCarryover &&
      typeof le.exoplanetCarryover === 'object' &&
      !Array.isArray(le.exoplanetCarryover)
    ) {
      const ec = le.exoplanetCarryover as Record<string, unknown>;
      const compactEc: Record<string, unknown> = {
        ...ec,
        ...(Array.isArray(ec.decodedBlueprints)
          ? { decodedBlueprints: ec.decodedBlueprints.slice(0, 14) }
          : {}),
        ...(Array.isArray(ec.carriedAlienBlueprints)
          ? { carriedAlienBlueprints: ec.carriedAlienBlueprints.slice(0, 14) }
          : {}),
      };
      if (getByteLength(JSON.stringify(compactEc)) <= 1200) {
        compactedLe.exoplanetCarryover = compactEc;
      }
    }
    if (le.townMemoirs !== undefined) {
      const compactTm = compactTownMemoirsForSave(le.townMemoirs, aggressivePrune);
      if (compactTm !== undefined) {
        compactedLe.townMemoirs = compactTm;
      }
    }
    if (le.rivalGeopolitics !== undefined) {
      const compactRg = compactRivalGeopoliticsForSave(le.rivalGeopolitics, aggressivePrune);
      if (compactRg !== undefined) {
        compactedLe.rivalGeopolitics = compactRg;
      }
    }
    if (le.rimworldMedQual !== undefined) {
      const compactMq = compactRimworldMedQualForSave(le.rimworldMedQual, aggressivePrune);
      if (compactMq !== undefined) {
        compactedLe.rimworldMedQual = compactMq;
      }
    }
    if (le.rimworldMoodMental !== undefined) {
      const compactMm = compactRimworldMoodMentalForSave(le.rimworldMoodMental, aggressivePrune);
      if (compactMm !== undefined) {
        compactedLe.rimworldMoodMental = compactMm;
      }
    }
    if (le.rimworldAgri !== undefined) {
      const compactAg = compactRimworldAgriForSave(le.rimworldAgri, aggressivePrune);
      if (compactAg !== undefined) {
        compactedLe.rimworldAgri = compactAg;
      }
    }
    if (le.mechClusters !== undefined) {
      const compactMc = compactMechClustersForSave(le.mechClusters, aggressivePrune);
      if (compactMc !== undefined) {
        compactedLe.mechClusters = compactMc;
      }
    }
    if (le.royaltyPsycasts !== undefined) {
      const compactRp = compactRoyaltyPsycastsForSave(le.royaltyPsycasts, aggressivePrune);
      if (compactRp !== undefined) {
        compactedLe.royaltyPsycasts = compactRp;
      }
    }
    if (le.biotechXeno !== undefined) {
      const compactBx = compactBiotechXenoForSave(le.biotechXeno, aggressivePrune);
      if (compactBx !== undefined) {
        compactedLe.biotechXeno = compactBx;
      }
    }
    if (le.ideologyPrecepts !== undefined) {
      const compactIp = compactIdeologyPreceptsForSave(le.ideologyPrecepts, aggressivePrune);
      if (compactIp !== undefined) {
        compactedLe.ideologyPrecepts = compactIp;
      }
    }
    if (le.crossDlcSynergy !== undefined) {
      const compactCd = compactCrossDlcSynergyForSave(le.crossDlcSynergy, aggressivePrune);
      if (compactCd !== undefined) {
        compactedLe.crossDlcSynergy = compactCd;
      }
    }
    if (le.freeSimMinds !== undefined) {
      const compactSm = compactFreeSimMindsForSave(le.freeSimMinds, aggressivePrune);
      if (compactSm !== undefined) {
        compactedLe.freeSimMinds = compactSm;
      }
    }
    if (le.multiEraArch !== undefined) {
      const compactMa = compactMultiEraArchForSave(le.multiEraArch, aggressivePrune, false);
      if (compactMa !== undefined) {
        compactedLe.multiEraArch = compactMa;
      }
    }

    // Wave 56 Track 3 + Wave 62 Track 1: Enforce strict < 9.6 KB (< 10 KB) livingExpansion save budget across all 22+ subsystems
    let leBytes = getByteLength(JSON.stringify(compactedLe));
    if (aggressivePrune || leBytes > 7600) {
      const livingColonyIds = new Set<string>();
      for (const p of state.pawns ?? []) {
        if (p.faction === 'colony' && !p.dead) livingColonyIds.add(p.id);
      }
      const hasLivingColony = livingColonyIds.size > 0;

      if (compactedLe.ideoligion && typeof compactedLe.ideoligion === 'object' && !Array.isArray(compactedLe.ideoligion)) {
        const idObj = compactedLe.ideoligion as Record<string, unknown>;
        const rawCols = idObj.colonists as Record<string, Record<string, unknown>> | undefined;
        if (rawCols && typeof rawCols === 'object') {
          const nextCols: Record<string, Record<string, unknown>> = {};
          for (const [cid, cf] of Object.entries(rawCols)) {
            if (!cf || typeof cf !== 'object') continue;
            if (hasLivingColony && !livingColonyIds.has(cid)) continue;
            nextCols[cid] = {
              ...cf,
              ...(typeof cf.certainty === 'number' ? { certainty: Math.round(cf.certainty) } : {}),
              ...(typeof cf.worshipNeed === 'number' ? { worshipNeed: Math.round(cf.worshipNeed) } : {}),
            };
          }
          const nextMat =
            idObj.matriarch && typeof idObj.matriarch === 'object'
              ? {
                  ...(idObj.matriarch as Record<string, unknown>),
                  ...(((idObj.matriarch as { activeProphecy?: { resolved?: boolean } }).activeProphecy?.resolved)
                    ? { activeProphecy: null }
                    : {}),
                }
              : idObj.matriarch;
          compactedLe.ideoligion = {
            ...idObj,
            colonists: nextCols,
            matriarch: nextMat,
          };
        }
      }

      if (
        compactedLe.domesticEconomy &&
        typeof compactedLe.domesticEconomy === 'object' &&
        !Array.isArray(compactedLe.domesticEconomy)
      ) {
        const deObj = compactedLe.domesticEconomy as Record<string, unknown>;
        const rawWallets = deObj.wallets as Record<string, number> | undefined;
        if (rawWallets && typeof rawWallets === 'object') {
          const nextWallets: Record<string, number> = {};
          for (const [wid, bal] of Object.entries(rawWallets)) {
            if (!Number.isFinite(bal)) continue;
            if (hasLivingColony && !livingColonyIds.has(wid)) continue;
            nextWallets[wid] = Math.max(0, Math.round(bal));
          }
          compactedLe.domesticEconomy = { ...deObj, wallets: nextWallets };
        }
      }

      if (compactedLe.dynastyInnov && typeof compactedLe.dynastyInnov === 'object' && !Array.isArray(compactedLe.dynastyInnov)) {
        const di = compactedLe.dynastyInnov as Record<string, unknown>;
        compactedLe.dynastyInnov = {
          ...di,
          ...(Array.isArray(di.m) ? { m: tailCap(di.m, 2) } : {}),
          ...(Array.isArray(di.c) ? { c: tailCap(di.c, 3) } : {}),
          ...(Array.isArray(di.i) ? { i: tailCap(di.i, 3) } : {}),
        };
      }

      if (compactedLe.grandWorld && typeof compactedLe.grandWorld === 'object' && !Array.isArray(compactedLe.grandWorld)) {
        const gwObj = compactedLe.grandWorld as Record<string, unknown>;
        if (Array.isArray(gwObj.ch) && gwObj.ch.length > 1) {
          compactedLe.grandWorld = { ...gwObj, ch: tailCap(gwObj.ch, 1) };
        }
      }
      if (compactedLe.federation && typeof compactedLe.federation === 'object' && !Array.isArray(compactedLe.federation)) {
        const fObj = compactedLe.federation as Record<string, unknown>;
        compactedLe.federation = {
          ...fObj,
          ...(Array.isArray(fObj.cr) ? { cr: tailCap(fObj.cr, 2) } : {}),
          ...(Array.isArray(fObj.rc) ? { rc: tailCap(fObj.rc, 2) } : {}),
          ...(Array.isArray(fObj.vt) ? { vt: tailCap(fObj.vt, 2) } : {}),
        };
      }
      if (compactedLe.structuresTemp && typeof compactedLe.structuresTemp === 'object' && !Array.isArray(compactedLe.structuresTemp)) {
        const sObj = compactedLe.structuresTemp as Record<string, unknown>;
        if (Array.isArray(sObj.c) && sObj.c.length > 2) {
          compactedLe.structuresTemp = { ...sObj, c: tailCap(sObj.c, 2) };
        }
      }
      if (compactedLe.commsOrbital && typeof compactedLe.commsOrbital === 'object' && !Array.isArray(compactedLe.commsOrbital)) {
        const cObj = compactedLe.commsOrbital as Record<string, unknown>;
        compactedLe.commsOrbital = {
          ...cObj,
          ...(Array.isArray(cObj.c) ? { c: tailCap(cObj.c, 2) } : {}),
          ...(Array.isArray(cObj.tr) ? { tr: tailCap(cObj.tr, 2) } : {}),
          ...(Array.isArray(cObj.fc) ? { fc: tailCap(cObj.fc, 2) } : {}),
          ...(Array.isArray(cObj.pm) ? { pm: tailCap(cObj.pm, 2) } : {}),
        };
      }
      if (compactedLe.norlandCourt && typeof compactedLe.norlandCourt === 'object' && !Array.isArray(compactedLe.norlandCourt)) {
        const ncObj = compactedLe.norlandCourt as Record<string, unknown>;
        compactedLe.norlandCourt = {
          ...ncObj,
          ...(Array.isArray(ncObj.ch) ? { ch: tailCap(ncObj.ch, 1) } : {}),
          ...(Array.isArray(ncObj.dp) ? { dp: tailCap(ncObj.dp, 4) } : {}),
          ...(Array.isArray(ncObj.b) ? { b: tailCap(ncObj.b, 4) } : {}),
        };
      }
      if (compactedLe.townMemoirs !== undefined) {
        compactedLe.townMemoirs = compactTownMemoirsForSave(compactedLe.townMemoirs, true);
      }
      if (compactedLe.rivalGeopolitics !== undefined) {
        compactedLe.rivalGeopolitics = compactRivalGeopoliticsForSave(compactedLe.rivalGeopolitics, true);
      }
      if (compactedLe.rimworldMedQual !== undefined) {
        compactedLe.rimworldMedQual = compactRimworldMedQualForSave(compactedLe.rimworldMedQual, true);
      }
      if (compactedLe.rimworldMoodMental !== undefined) {
        compactedLe.rimworldMoodMental = compactRimworldMoodMentalForSave(compactedLe.rimworldMoodMental, true);
      }
      if (compactedLe.rimworldAgri !== undefined) {
        compactedLe.rimworldAgri = compactRimworldAgriForSave(compactedLe.rimworldAgri, true);
      }
      if (compactedLe.mechClusters !== undefined) {
        compactedLe.mechClusters = compactMechClustersForSave(compactedLe.mechClusters, true);
      }
      if (compactedLe.royaltyPsycasts !== undefined) {
        compactedLe.royaltyPsycasts = compactRoyaltyPsycastsForSave(compactedLe.royaltyPsycasts, true);
      }
      if (compactedLe.biotechXeno !== undefined) {
        compactedLe.biotechXeno = compactBiotechXenoForSave(compactedLe.biotechXeno, true);
      }
      if (compactedLe.ideologyPrecepts !== undefined) {
        compactedLe.ideologyPrecepts = compactIdeologyPreceptsForSave(compactedLe.ideologyPrecepts, true);
      }
      if (compactedLe.crossDlcSynergy !== undefined) {
        compactedLe.crossDlcSynergy = compactCrossDlcSynergyForSave(compactedLe.crossDlcSynergy, true);
      }
      if (compactedLe.freeSimMinds !== undefined) {
        compactedLe.freeSimMinds = compactFreeSimMindsForSave(compactedLe.freeSimMinds, true);
      }
      if (compactedLe.multiEraArch !== undefined) {
        const nextMa = compactMultiEraArchForSave(compactedLe.multiEraArch, true, false);
        if (nextMa !== undefined) compactedLe.multiEraArch = nextMa;
        else delete compactedLe.multiEraArch;
      }

      leBytes = getByteLength(JSON.stringify(compactedLe));
      // Stage 2 history-only trim if STILL > 8750 B
      if (leBytes > 8750) {
        if (compactedLe.ideoligion && typeof compactedLe.ideoligion === 'object' && !Array.isArray(compactedLe.ideoligion)) {
          const idObj = compactedLe.ideoligion as Record<string, unknown>;
          const creed = idObj.colonyCreed;
          const cols = idObj.colonists as Record<string, Record<string, unknown>> | undefined;
          if (cols && typeof cols === 'object') {
            const nextCols: Record<string, Record<string, unknown>> = {};
            let keptDefault = 0;
            for (const [cid, cf] of Object.entries(cols).sort((a, b) => a[0].localeCompare(b[0]))) {
              const special = Boolean(cf.role) || cf.creedId !== creed;
              if (special) {
                nextCols[cid] = cf;
              } else if (keptDefault < 4) {
                keptDefault += 1;
                nextCols[cid] = cf;
              }
            }
            compactedLe.ideoligion = { ...idObj, colonists: nextCols };
          }
        }
        if (compactedLe.domesticEconomy && typeof compactedLe.domesticEconomy === 'object' && !Array.isArray(compactedLe.domesticEconomy)) {
          const deObj = compactedLe.domesticEconomy as Record<string, unknown>;
          const wallets = deObj.wallets as Record<string, number> | undefined;
          if (wallets && typeof wallets === 'object') {
            const nextWallets: Record<string, number> = {};
            for (const [wid, bal] of Object.entries(wallets)) {
              if (Number.isFinite(bal) && bal > 0) nextWallets[wid] = Math.round(bal);
            }
            compactedLe.domesticEconomy = { ...deObj, wallets: nextWallets };
          }
        }
        if (compactedLe.dynastyInnov && typeof compactedLe.dynastyInnov === 'object' && !Array.isArray(compactedLe.dynastyInnov)) {
          const di = compactedLe.dynastyInnov as Record<string, unknown>;
          compactedLe.dynastyInnov = {
            ...di,
            ...(Array.isArray(di.m) ? { m: tailCap(di.m, 1) } : {}),
            ...(Array.isArray(di.c) ? { c: tailCap(di.c, 3) } : {}),
            ...(Array.isArray(di.i) ? { i: tailCap(di.i, 2) } : {}),
          };
        }
        if (compactedLe.federation && typeof compactedLe.federation === 'object' && !Array.isArray(compactedLe.federation)) {
          const fObj = compactedLe.federation as Record<string, unknown>;
          compactedLe.federation = {
            ...fObj,
            ...(Array.isArray(fObj.cr) ? { cr: tailCap(fObj.cr, 1) } : {}),
            ...(Array.isArray(fObj.rc) ? { rc: tailCap(fObj.rc, 1) } : {}),
            ...(Array.isArray(fObj.vt) ? { vt: tailCap(fObj.vt, 1) } : {}),
          };
        }
        if (compactedLe.structuresTemp && typeof compactedLe.structuresTemp === 'object' && !Array.isArray(compactedLe.structuresTemp)) {
          const sObj = compactedLe.structuresTemp as Record<string, unknown>;
          if (Array.isArray(sObj.c)) compactedLe.structuresTemp = { ...sObj, c: tailCap(sObj.c, 1) };
        }
        if (compactedLe.commsOrbital && typeof compactedLe.commsOrbital === 'object' && !Array.isArray(compactedLe.commsOrbital)) {
          const cObj = compactedLe.commsOrbital as Record<string, unknown>;
          compactedLe.commsOrbital = {
            ...cObj,
            ...(Array.isArray(cObj.c) ? { c: tailCap(cObj.c, 1) } : {}),
            ...(Array.isArray(cObj.tr) ? { tr: tailCap(cObj.tr, 1) } : {}),
            ...(Array.isArray(cObj.fc) ? { fc: tailCap(cObj.fc, 1) } : {}),
            ...(Array.isArray(cObj.pm) ? { pm: tailCap(cObj.pm, 1) } : {}),
          };
        }
        if (compactedLe.anomalyOdyssey && typeof compactedLe.anomalyOdyssey === 'object' && !Array.isArray(compactedLe.anomalyOdyssey)) {
          const aObj = compactedLe.anomalyOdyssey as Record<string, unknown>;
          compactedLe.anomalyOdyssey = {
            ...aObj,
            ...(Array.isArray(aObj.ch) ? { ch: tailCap(aObj.ch, 1) } : {}),
            ...(Array.isArray(aObj.inc) ? { inc: tailCap(aObj.inc, 1) } : {}),
            ...(Array.isArray(aObj.exp) ? { exp: tailCap(aObj.exp, 1) } : {}),
          };
        }
        if (compactedLe.norlandCourt && typeof compactedLe.norlandCourt === 'object' && !Array.isArray(compactedLe.norlandCourt)) {
          const ncObj = compactedLe.norlandCourt as Record<string, unknown>;
          compactedLe.norlandCourt = {
            ...ncObj,
            ...(Array.isArray(ncObj.dp) ? { dp: tailCap(ncObj.dp, 2) } : {}),
            ...(Array.isArray(ncObj.ch) ? { ch: tailCap(ncObj.ch, 1) } : {}),
          };
        }
        if (compactedLe.townMemoirs && typeof compactedLe.townMemoirs === 'object' && !Array.isArray(compactedLe.townMemoirs)) {
          const tm = compactedLe.townMemoirs as Record<string, unknown>;
          const tp = tm.p as Record<string, unknown> | undefined;
          if (tp && typeof tp === 'object') {
            const nextTp: Record<string, unknown> = {
              ...tp,
              ...(Array.isArray(tp.ch) ? { ch: tailCap(tp.ch, 1) } : {}),
              ...(Array.isArray(tp.mh) ? { mh: (tp.mh as unknown[]).slice(0, 4) } : {}),
            };
            if (Array.isArray(tp.lm)) {
              nextTp.lm = (tp.lm as unknown[]).slice(0, 8).map((row) => {
                if (!Array.isArray(row) || !Array.isArray(row[5])) return row;
                const nextRow = [...row];
                nextRow[5] = (row[5] as unknown[]).slice(0, 2).map((ch) =>
                  Array.isArray(ch) && typeof ch[2] === 'string' && ch[2].length > 16
                    ? [ch[0], ch[1], ch[2].slice(0, 16).trim()]
                    : ch
                );
                return nextRow;
              });
            }
            compactedLe.townMemoirs = { ...tm, p: nextTp };
          }
        }
        if (compactedLe.rimworldMedQual && typeof compactedLe.rimworldMedQual === 'object' && !Array.isArray(compactedLe.rimworldMedQual)) {
          const mq = compactedLe.rimworldMedQual as Record<string, unknown>;
          compactedLe.rimworldMedQual = {
            ...mq,
            ...(Array.isArray(mq.ev) ? { ev: tailCap(mq.ev, 1) } : {}),
            ...(Array.isArray(mq.ft) ? { ft: tailCap(mq.ft, 1) } : {}),
            ...(Array.isArray(mq.aw) ? { aw: tailCap(mq.aw, 2) } : {}),
          };
        }
        if (compactedLe.rimworldMoodMental && typeof compactedLe.rimworldMoodMental === 'object' && !Array.isArray(compactedLe.rimworldMoodMental)) {
          const mm = compactedLe.rimworldMoodMental as Record<string, unknown>;
          const isNotable = (row: unknown): boolean =>
            Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);
          const coArr = Array.isArray(mm.co) ? mm.co : [];
          const notable = coArr.filter(isNotable);
          const calm = coArr.filter((r) => !isNotable(r));
          compactedLe.rimworldMoodMental = {
            ...mm,
            ...(Array.isArray(mm.ch) ? { ch: tailCap(mm.ch, 1) } : {}),
            ...(Array.isArray(mm.rm) ? { rm: mm.rm.slice(0, 3) } : {}),
            co: [...notable, ...calm].slice(0, Math.max(notable.length, 4)),
          };
        }
        if (compactedLe.rimworldAgri && typeof compactedLe.rimworldAgri === 'object' && !Array.isArray(compactedLe.rimworldAgri)) {
          const ag = compactedLe.rimworldAgri as Record<string, unknown>;
          const activeCv = Array.isArray(ag.cv)
            ? ag.cv.filter((row) => Array.isArray(row) && Number(row[3]) < 3)
            : [];
          const cvQuestIds = new Set(
            activeCv
              .map((row) => (Array.isArray(row) && typeof row[2] === 'string' ? row[2] : ''))
              .filter((id) => id.length > 0)
          );
          const qsArr = Array.isArray(ag.qs) ? ag.qs : [];
          const inProgQs = qsArr.filter(
            (row) => Array.isArray(row) && (Number(row[5]) === 1 || cvQuestIds.has(String(row[0] ?? '')))
          );
          const openQs = qsArr
            .filter(
              (row) =>
                Array.isArray(row) &&
                Number(row[5]) === 0 &&
                !cvQuestIds.has(String(row[0] ?? ''))
            )
            .slice(0, 2);
          const txArr = Array.isArray(ag.tx)
            ? ag.tx.filter((row) => Array.isArray(row) && Number(row[2]) > 0).slice(0, 2)
            : [];
          compactedLe.rimworldAgri = {
            ...ag,
            ...(Array.isArray(ag.ch) ? { ch: tailCap(ag.ch, 1) } : {}),
            ...(Array.isArray(ag.cv) ? { cv: activeCv } : {}),
            ...(Array.isArray(ag.qs) ? { qs: [...inProgQs, ...openQs] } : {}),
            ...(Array.isArray(ag.tx) ? { tx: txArr } : {}),
          };
        }
        if (compactedLe.mechClusters && typeof compactedLe.mechClusters === 'object' && !Array.isArray(compactedLe.mechClusters)) {
          const mc = compactedLe.mechClusters as Record<string, unknown>;
          compactedLe.mechClusters = {
            ...mc,
            ...(Array.isArray(mc.cl) ? { cl: mc.cl.filter((c) => Array.isArray(c) && Number(c[2]) !== 2) } : {}),
            ...(Array.isArray(mc.wk) ? { wk: mc.wk.filter((w) => Array.isArray(w) && Number(w[5]) === 0).slice(0, 5) } : {}),
            ...(Array.isArray(mc.in) ? { in: tailCap(mc.in, 2) } : {}),
            ...(Array.isArray(mc.ch) ? { ch: tailCap(mc.ch, 1) } : {}),
          };
        }
        if (compactedLe.royaltyPsycasts && typeof compactedLe.royaltyPsycasts === 'object' && !Array.isArray(compactedLe.royaltyPsycasts)) {
          const rp = compactedLe.royaltyPsycasts as Record<string, unknown>;
          compactedLe.royaltyPsycasts = {
            ...rp,
            ...(Array.isArray(rp.ef) ? { ef: tailCap(rp.ef, 2) } : {}),
            ...(Array.isArray(rp.cq) ? { cq: tailCap(rp.cq, 4) } : {}),
            ...(Array.isArray(rp.ch) ? { ch: tailCap(rp.ch, 1) } : {}),
          };
        }
        if (compactedLe.biotechXeno && typeof compactedLe.biotechXeno === 'object' && !Array.isArray(compactedLe.biotechXeno)) {
          const bx = compactedLe.biotechXeno as Record<string, unknown>;
          const nextBx: Record<string, unknown> = {
            ...bx,
            ...(Array.isArray(bx.ch) ? { ch: tailCap(bx.ch, 1) } : {}),
          };
          if (Array.isArray(nextBx.ch) && nextBx.ch.length === 0) delete nextBx.ch;
          compactedLe.biotechXeno = nextBx;
        }
        if (compactedLe.ideologyPrecepts && typeof compactedLe.ideologyPrecepts === 'object' && !Array.isArray(compactedLe.ideologyPrecepts)) {
          const ip = compactedLe.ideologyPrecepts as Record<string, unknown>;
          const nextIp: Record<string, unknown> = {
            ...ip,
            ...(Array.isArray(ip.ch) ? { ch: tailCap(ip.ch, 1) } : {}),
          };
          stripStorageDefaultIdeologyFields(nextIp);
          compactedLe.ideologyPrecepts = nextIp;
        }
        if (compactedLe.crossDlcSynergy && typeof compactedLe.crossDlcSynergy === 'object' && !Array.isArray(compactedLe.crossDlcSynergy)) {
          const cd = compactedLe.crossDlcSynergy as Record<string, unknown>;
          const nextCd: Record<string, unknown> = { ...cd };
          delete nextCd.ch;
          delete nextCd.ca;
          if (Array.isArray(nextCd.wk) && nextCd.wk.length > 2) nextCd.wk = tailCap(nextCd.wk, 2);
          stripStorageDefaultCrossDlcFields(nextCd);
          compactedLe.crossDlcSynergy = nextCd;
        }
        if (compactedLe.freeSimMinds && typeof compactedLe.freeSimMinds === 'object' && !Array.isArray(compactedLe.freeSimMinds)) {
          const sm = compactedLe.freeSimMinds as Record<string, unknown>;
          const nextSm: Record<string, unknown> = { ...sm };
          delete nextSm.ch;
          if (Array.isArray(nextSm.pr) && nextSm.pr.length > 2) nextSm.pr = tailCap(nextSm.pr, 2);
          stripStorageDefaultFreeSimMindsFields(nextSm);
          compactedLe.freeSimMinds = nextSm;
        }
        if (compactedLe.multiEraArch !== undefined) {
          const nextMa = compactMultiEraArchForSave(compactedLe.multiEraArch, true, true);
          if (nextMa !== undefined) compactedLe.multiEraArch = nextMa;
          else delete compactedLe.multiEraArch;
        }
        leBytes = getByteLength(JSON.stringify(compactedLe));
      }

      // Final Stage 2B chronicle/history-only safety guard if still > 8950 B
      if (leBytes > 8950) {
        const trimHistorySteps: Array<() => void> = [
          () => {
            const sObj = compactedLe.structuresTemp as Record<string, unknown> | undefined;
            if (sObj && Array.isArray(sObj.c)) compactedLe.structuresTemp = { ...sObj, c: [] };
          },
          () => {
            const aObj = compactedLe.anomalyOdyssey as Record<string, unknown> | undefined;
            if (aObj && Array.isArray(aObj.ch)) compactedLe.anomalyOdyssey = { ...aObj, ch: [] };
          },
          () => {
            const stObj = compactedLe.storyteller as { p?: Record<string, unknown> } | undefined;
            if (stObj?.p && Array.isArray(stObj.p.ch) && stObj.p.ch.length > 1) {
              compactedLe.storyteller = { ...stObj, p: { ...stObj.p, ch: tailCap(stObj.p.ch, 1) } };
            }
          },
          () => {
            const mpObj = compactedLe.maritimePolitics as { p?: Record<string, unknown> } | undefined;
            if (mpObj?.p && Array.isArray(mpObj.p.ch)) compactedLe.maritimePolitics = { ...mpObj, p: { ...mpObj.p, ch: [] } };
          },
          () => {
            const cObj = compactedLe.commsOrbital as Record<string, unknown> | undefined;
            if (cObj && Array.isArray(cObj.c)) compactedLe.commsOrbital = { ...cObj, c: [] };
          },
          () => {
            const ncObj = compactedLe.norlandCourt as Record<string, unknown> | undefined;
            if (ncObj && Array.isArray(ncObj.ch)) {
              const nextNc = { ...ncObj };
              delete nextNc.ch;
              compactedLe.norlandCourt = nextNc;
            }
          },
          () => {
            const rgObj = compactedLe.rivalGeopolitics as { p?: Record<string, unknown> } | undefined;
            if (rgObj?.p && Array.isArray(rgObj.p.am)) compactedLe.rivalGeopolitics = { ...rgObj, p: { ...rgObj.p, am: [] } };
          },
          () => {
            const rgObj = compactedLe.rivalGeopolitics as { p?: Record<string, unknown> } | undefined;
            if (rgObj?.p && Array.isArray(rgObj.p.ch)) compactedLe.rivalGeopolitics = { ...rgObj, p: { ...rgObj.p, ch: [] } };
          },
          () => {
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p && Array.isArray(tmObj.p.ch)) compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, ch: [] } };
          },
          () => {
            const owObj = compactedLe.offworld as { p?: Record<string, unknown> } | undefined;
            if (owObj?.p && Array.isArray(owObj.p.ch)) compactedLe.offworld = { ...owObj, p: { ...owObj.p, ch: [] } };
          },
          () => {
            const fObj = compactedLe.federation as Record<string, unknown> | undefined;
            if (fObj && Array.isArray(fObj.cr)) compactedLe.federation = { ...fObj, cr: [] };
          },
          () => {
            const gwObj = compactedLe.grandWorld as Record<string, unknown> | undefined;
            if (gwObj && Array.isArray(gwObj.ch)) compactedLe.grandWorld = { ...gwObj, ch: [] };
          },
          () => {
            const mqObj = compactedLe.rimworldMedQual as Record<string, unknown> | undefined;
            if (mqObj && typeof mqObj === 'object') {
              compactedLe.rimworldMedQual = {
                ...mqObj,
                ev: [],
                ...(Array.isArray(mqObj.ft) ? { ft: tailCap(mqObj.ft, 1) } : {}),
                ...(Array.isArray(mqObj.aw) ? { aw: tailCap(mqObj.aw, 1) } : {}),
              };
            }
          },
          () => {
            const mmObj = compactedLe.rimworldMoodMental as Record<string, unknown> | undefined;
            if (mmObj && typeof mmObj === 'object') {
              const isNotable = (row: unknown): boolean =>
                Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);
              const coArr = Array.isArray(mmObj.co) ? mmObj.co : [];
              const notable = coArr.filter(isNotable);
              const calm = coArr.filter((r) => !isNotable(r));
              compactedLe.rimworldMoodMental = {
                ...mmObj,
                ch: [],
                ...(Array.isArray(mmObj.rm) ? { rm: mmObj.rm.slice(0, 2) } : {}),
                co: [...notable, ...calm].slice(0, Math.max(notable.length, 3)),
              };
            }
          },
          () => {
            const agObj = compactedLe.rimworldAgri as Record<string, unknown> | undefined;
            if (agObj && typeof agObj === 'object') {
              const activeCv = Array.isArray(agObj.cv)
                ? agObj.cv.filter((row) => Array.isArray(row) && Number(row[3]) < 3)
                : [];
              const cvQuestIds = new Set(
                activeCv
                  .map((row) => (Array.isArray(row) && typeof row[2] === 'string' ? row[2] : ''))
                  .filter((id) => id.length > 0)
              );
              const qsArr = Array.isArray(agObj.qs) ? agObj.qs : [];
              const inProgQs = qsArr.filter(
                (row) => Array.isArray(row) && (Number(row[5]) === 1 || cvQuestIds.has(String(row[0] ?? '')))
              );
              const openQs = qsArr
                .filter(
                  (row) =>
                    Array.isArray(row) &&
                    Number(row[5]) === 0 &&
                    !cvQuestIds.has(String(row[0] ?? ''))
                )
                .slice(0, 1);
              const plArr = Array.isArray(agObj.pl) ? agObj.pl : [];
              const urgentPl = plArr.filter(
                (row) => Array.isArray(row) && (Number(row[7]) > 0 || Number(row[3]) === 3)
              );
              const calmPl = plArr.filter(
                (row) => Array.isArray(row) && Number(row[7]) <= 0 && Number(row[3]) !== 3
              );
              compactedLe.rimworldAgri = {
                ...agObj,
                ch: [],
                cv: activeCv,
                qs: [...inProgQs, ...openQs],
                pl: [...urgentPl, ...calmPl].slice(0, Math.max(urgentPl.length, 2)),
                ...(Array.isArray(agObj.tx)
                  ? { tx: agObj.tx.filter((row) => Array.isArray(row) && Number(row[2]) > 0).slice(0, 1) }
                  : {}),
              };
            }
          },
          () => {
            const mcObj = compactedLe.mechClusters as Record<string, unknown> | undefined;
            if (mcObj && typeof mcObj === 'object') {
              compactedLe.mechClusters = {
                ...mcObj,
                ch: [],
                ...(Array.isArray(mcObj.cl) ? { cl: mcObj.cl.filter((c) => Array.isArray(c) && Number(c[2]) !== 2) } : {}),
                ...(Array.isArray(mcObj.wk) ? { wk: mcObj.wk.filter((w) => Array.isArray(w) && Number(w[5]) === 0).slice(0, 3) } : {}),
                ...(Array.isArray(mcObj.in) ? { in: tailCap(mcObj.in, 1) } : {}),
              };
            }
          },
          () => {
            const rpObj = compactedLe.royaltyPsycasts as Record<string, unknown> | undefined;
            if (rpObj && typeof rpObj === 'object') {
              compactedLe.royaltyPsycasts = {
                ...rpObj,
                ch: [],
                ...(Array.isArray(rpObj.ef) ? { ef: tailCap(rpObj.ef, 1) } : {}),
                ...(Array.isArray(rpObj.cq) ? { cq: tailCap(rpObj.cq, 2) } : {}),
              };
            }
          },
          () => {
            const bxObj = compactedLe.biotechXeno as Record<string, unknown> | undefined;
            if (bxObj && typeof bxObj === 'object') {
              const nextBx: Record<string, unknown> = { ...bxObj };
              delete nextBx.ch;
              compactedLe.biotechXeno = nextBx;
            }
          },
          () => {
            const ipObj = compactedLe.ideologyPrecepts as Record<string, unknown> | undefined;
            if (ipObj && typeof ipObj === 'object') {
              const nextIp: Record<string, unknown> = { ...ipObj };
              delete nextIp.ch;
              stripStorageDefaultIdeologyFields(nextIp);
              compactedLe.ideologyPrecepts = nextIp;
            }
          },
          () => {
            const cdObj = compactedLe.crossDlcSynergy as Record<string, unknown> | undefined;
            if (cdObj && typeof cdObj === 'object') {
              const nextCd: Record<string, unknown> = { ...cdObj };
              delete nextCd.ch;
              delete nextCd.ca;
              if (Array.isArray(nextCd.ab) && Array.isArray(nextCd.ab[10])) {
                const abCopy = [...nextCd.ab];
                abCopy[10] = (nextCd.ab[10] as unknown[]).filter(
                  (e) => Array.isArray(e) && (Number(e[4]) & 1) !== 0
                );
                nextCd.ab = abCopy;
              }
              if (Array.isArray(nextCd.wk) && nextCd.wk.length > 1) nextCd.wk = tailCap(nextCd.wk, 1);
              stripStorageDefaultCrossDlcFields(nextCd);
              compactedLe.crossDlcSynergy = nextCd;
            }
          },
          () => {
            const smObj = compactedLe.freeSimMinds as Record<string, unknown> | undefined;
            if (smObj && typeof smObj === 'object') {
              const nextSm: Record<string, unknown> = { ...smObj };
              delete nextSm.ch;
              if (Array.isArray(nextSm.pr)) {
                const active = nextSm.pr.filter(
                  (row) => Array.isArray(row) && Number(row[3]) !== 2 && Number(row[3]) !== 4
                );
                if (active.length > 0) nextSm.pr = active.slice(-1);
                else delete nextSm.pr;
              }
              stripStorageDefaultFreeSimMindsFields(nextSm);
              compactedLe.freeSimMinds = nextSm;
            }
          },
          () => {
            if (compactedLe.multiEraArch !== undefined) {
              const nextMa = compactMultiEraArchForSave(compactedLe.multiEraArch, true, true);
              if (nextMa !== undefined) compactedLe.multiEraArch = nextMa;
              else delete compactedLe.multiEraArch;
            }
          },
          () => {
            const cObj = compactedLe.commsOrbital as Record<string, unknown> | undefined;
            if (cObj) {
              compactedLe.commsOrbital = {
                ...cObj,
                tr: [],
                ...(Array.isArray(cObj.fc) ? { fc: tailCap(cObj.fc, 2) } : {}),
                ...(Array.isArray(cObj.pm) ? { pm: tailCap(cObj.pm, 2) } : {}),
              };
            }
          },
          () => {
            const aObj = compactedLe.anomalyOdyssey as Record<string, unknown> | undefined;
            if (aObj) compactedLe.anomalyOdyssey = { ...aObj, inc: [], exp: [] };
          },
          () => {
            const mpObj = compactedLe.maritimePolitics as { p?: Record<string, unknown> } | undefined;
            if (mpObj?.p && Array.isArray(mpObj.p.al)) compactedLe.maritimePolitics = { ...mpObj, p: { ...mpObj.p, al: [] } };
          },
          () => {
            const fObj = compactedLe.federation as Record<string, unknown> | undefined;
            if (fObj) {
              compactedLe.federation = {
                ...fObj,
                rc: [],
                ...(Array.isArray(fObj.vt) ? { vt: tailCap(fObj.vt, 2) } : {}),
              };
            }
          },
          () => {
            const ncObj = compactedLe.norlandCourt as Record<string, unknown> | undefined;
            if (ncObj) {
              const nextNc = { ...ncObj };
              delete nextNc.dp;
              if (Array.isArray(nextNc.m) && nextNc.m.length > 1 && typeof nextNc.d === 'number') {
                const activeMandates = (nextNc.m as Array<{ e?: number }>).filter((md) => (md?.e ?? 0) >= (nextNc.d as number));
                nextNc.m = activeMandates.length > 0 ? activeMandates : nextNc.m.slice(-1);
              }
              if (Array.isArray(nextNc.b) && nextNc.b.length > 2) {
                nextNc.b = nextNc.b.slice(-2);
              }
              compactedLe.norlandCourt = nextNc;
            }
          },
          () => {
            const di = compactedLe.dynastyInnov as {
              m?: unknown[];
              c?: Array<{ st?: number; ap?: string }>;
              i?: unknown[];
              tg?: number;
              tb?: number;
            } | undefined;
            if (di) {
              const canClear =
                (Array.isArray(di.c) && di.c.length >= 2) ||
                (typeof di.tg === 'number' && di.tg >= 2) ||
                (typeof di.tb === 'number' && di.tb >= 2);
              compactedLe.dynastyInnov = {
                ...di,
                ...(Array.isArray(di.m) ? { m: canClear ? [] : tailCap(di.m, 1) } : {}),
                ...(Array.isArray(di.i) ? { i: tailCap(di.i, 1) } : {}),
              };
            }
          },
          () => {
            const idObj = compactedLe.ideoligion as Record<string, unknown> | undefined;
            const cols = idObj?.colonists as Record<string, Record<string, unknown>> | undefined;
            if (idObj && cols && typeof cols === 'object') {
              const creed = idObj.colonyCreed;
              const nextCols: Record<string, Record<string, unknown>> = {};
              let kept = 0;
              for (const [cid, cf] of Object.entries(cols).sort((a, b) => a[0].localeCompare(b[0]))) {
                if (Boolean(cf.role) || cf.creedId !== creed) {
                  nextCols[cid] = cf;
                } else if (kept < 2) {
                  kept += 1;
                  nextCols[cid] = cf;
                }
              }
              compactedLe.ideoligion = { ...idObj, colonists: nextCols };
            }
          },
          () => {
            const aaObj = compactedLe.alienAscension as { p?: Record<string, unknown> } | undefined;
            if (aaObj?.p && Array.isArray(aaObj.p.ch)) {
              compactedLe.alienAscension = { ...aaObj, p: { ...aaObj.p, ch: [], pr: [] } };
            }
          },
          () => {
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p && Array.isArray(tmObj.p.lm) && tmObj.p.lm.length > 2) {
              compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, lm: tmObj.p.lm.slice(0, 2) } };
            }
          },
          () => {
            const deObj = compactedLe.domesticEconomy as Record<string, unknown> | undefined;
            const wallets = deObj?.wallets as Record<string, number> | undefined;
            if (deObj && wallets && typeof wallets === 'object') {
              const entries = Object.entries(wallets).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
              if (entries.length > 4) {
                const topWallets: Record<string, number> = {};
                for (const [k, v] of entries.slice(0, 4)) topWallets[k] = v;
                compactedLe.domesticEconomy = { ...deObj, wallets: topWallets };
              }
            }
          },
          () => {
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p && Array.isArray(tmObj.p.lm) && tmObj.p.lm.length > 1) {
              compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, lm: tmObj.p.lm.slice(0, 1) } };
            }
          },
          () => {
            if (compactedLe.professionsByColonist && typeof compactedLe.professionsByColonist === 'object' && !Array.isArray(compactedLe.professionsByColonist)) {
              const prof = compactedLe.professionsByColonist as Record<string, unknown>;
              if (hasLivingColony) {
                const nextProf: Record<string, unknown> = {};
                for (const [cid, val] of Object.entries(prof)) {
                  if (livingColonyIds.has(cid)) nextProf[cid] = val;
                }
                compactedLe.professionsByColonist = nextProf;
              }
            }
          },
          () => {
            const mqObj = compactedLe.rimworldMedQual as Record<string, unknown> | undefined;
            if (mqObj && Array.isArray(mqObj.ft) && mqObj.ft.length > 0) {
              compactedLe.rimworldMedQual = { ...mqObj, ft: [] };
            }
          },
          () => {
            const mmObj = compactedLe.rimworldMoodMental as Record<string, unknown> | undefined;
            if (mmObj && typeof mmObj === 'object') {
              const isNotable = (row: unknown): boolean =>
                Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);
              const coArr = Array.isArray(mmObj.co) ? mmObj.co : [];
              const notable = coArr.filter(isNotable);
              const calm = coArr.filter((r) => !isNotable(r));
              compactedLe.rimworldMoodMental = {
                ...mmObj,
                ch: [],
                ...(Array.isArray(mmObj.rm) ? { rm: mmObj.rm.slice(0, 1) } : {}),
                co: notable.length > 0 ? notable : calm.slice(0, 1),
              };
            }
          },
          () => {
            const agObj = compactedLe.rimworldAgri as Record<string, unknown> | undefined;
            if (agObj && typeof agObj === 'object') {
              const activeCv = Array.isArray(agObj.cv)
                ? agObj.cv.filter((row) => Array.isArray(row) && Number(row[3]) < 3)
                : [];
              const cvQuestIds = new Set(
                activeCv
                  .map((row) => (Array.isArray(row) && typeof row[2] === 'string' ? row[2] : ''))
                  .filter((id) => id.length > 0)
              );
              const cvAnimalIds = new Set<string>();
              for (const row of activeCv) {
                if (Array.isArray(row) && Array.isArray(row[9])) {
                  for (const aid of row[9]) {
                    if (typeof aid === 'string') cvAnimalIds.add(aid);
                  }
                }
              }
              const plArr = Array.isArray(agObj.pl) ? agObj.pl : [];
              const urgentPl = plArr.filter(
                (row) => Array.isArray(row) && (Number(row[7]) > 0 || Number(row[3]) === 3)
              );
              const anArr = Array.isArray(agObj.an) ? agObj.an : [];
              const keyAn = anArr.filter(
                (row) =>
                  Array.isArray(row) &&
                  (row[7] !== 0 || cvAnimalIds.has(String(row[0] ?? '')))
              );
              const qsArr = Array.isArray(agObj.qs) ? agObj.qs : [];
              const inProgQs = qsArr.filter(
                (row) => Array.isArray(row) && (Number(row[5]) === 1 || cvQuestIds.has(String(row[0] ?? '')))
              );
              compactedLe.rimworldAgri = {
                ...agObj,
                ch: [],
                cv: activeCv,
                pl: urgentPl.length > 0 ? urgentPl.slice(0, 2) : plArr.slice(0, 1),
                an: keyAn.length > 0 ? keyAn.slice(0, 3) : anArr.slice(0, 1),
                qs: inProgQs.length > 0 ? inProgQs : qsArr.slice(0, 1),
                tx: Array.isArray(agObj.tx)
                  ? agObj.tx.filter((row) => Array.isArray(row) && Number(row[2]) >= 25).slice(0, 1)
                  : [],
              };
            }
          },
          () => {
            const mcObj = compactedLe.mechClusters as Record<string, unknown> | undefined;
            if (mcObj && typeof mcObj === 'object') {
              compactedLe.mechClusters = {
                ...mcObj,
                ch: [],
                in: [],
                ...(Array.isArray(mcObj.cl)
                  ? { cl: mcObj.cl.filter((c) => Array.isArray(c) && Number(c[2]) !== 2).slice(0, 1) }
                  : {}),
                ...(Array.isArray(mcObj.wk)
                  ? { wk: mcObj.wk.filter((w) => Array.isArray(w) && Number(w[5]) === 0).slice(0, 2) }
                  : {}),
              };
            }
          },
          () => {
            const rpObj = compactedLe.royaltyPsycasts as Record<string, unknown> | undefined;
            if (rpObj && typeof rpObj === 'object') {
              compactedLe.royaltyPsycasts = {
                ...rpObj,
                ch: [],
                cq: [],
                ...(Array.isArray(rpObj.ef) ? { ef: tailCap(rpObj.ef, 1) } : {}),
                ...(Array.isArray(rpObj.nb)
                  ? {
                      nb: rpObj.nb
                        .filter((r) => Array.isArray(r) && (Number(r[2]) > 0 || Number(r[3]) > 0 || Number(r[12]) > 0))
                        .slice(0, 3),
                    }
                  : {}),
              };
            }
          },
          () => {
            const bxObj = compactedLe.biotechXeno as Record<string, unknown> | undefined;
            if (bxObj && typeof bxObj === 'object') {
              const keptCo = Array.isArray(bxObj.co) ? bxObj.co.slice(0, 4) : [];
              const keptMc = Array.isArray(bxObj.mc)
                ? bxObj.mc.filter((m) => Array.isArray(m) && Number(m[6]) !== 3).slice(0, 4)
                : [];
              const keptGp = Array.isArray(bxObj.gp) ? bxObj.gp.slice(-3) : [];
              const keptXg = Array.isArray(bxObj.xg) ? bxObj.xg.slice(-2) : [];
              const nextBx: Record<string, unknown> = { ...bxObj, co: keptCo };
              if (keptMc.length > 0) nextBx.mc = keptMc;
              else delete nextBx.mc;
              if (keptGp.length > 0) nextBx.gp = keptGp;
              else delete nextBx.gp;
              if (keptXg.length > 0) nextBx.xg = keptXg;
              else delete nextBx.xg;
              delete nextBx.ch;
              if (keptCo.length === 0 && !nextBx.mc && !nextBx.gp && !nextBx.xg && isStorageBiotechStDefaultIdle(nextBx.st)) {
                delete nextBx.st;
              }
              compactedLe.biotechXeno = nextBx;
            }
          },
          () => {
            const ipObj = compactedLe.ideologyPrecepts as Record<string, unknown> | undefined;
            if (ipObj && typeof ipObj === 'object') {
              const nextIp: Record<string, unknown> = { ...ipObj };
              const guideId = Array.isArray(nextIp.mg) ? String(nextIp.mg[0] ?? '') : '';
              if (Array.isArray(nextIp.co)) {
                const essential = nextIp.co.filter(
                  (row) => Array.isArray(row) && (String(row[0]) === guideId || Number(row[2]) !== 0 || Number(row[5]) > 0)
                );
                const rest = nextIp.co.filter((row) => !essential.includes(row));
                nextIp.co = [...essential, ...rest].slice(0, Math.max(essential.length, Math.min(2, nextIp.co.length)));
              }
              delete nextIp.ch;
              stripStorageDefaultIdeologyFields(nextIp);
              compactedLe.ideologyPrecepts = nextIp;
            }
          },
          () => {
            const cdObj = compactedLe.crossDlcSynergy as Record<string, unknown> | undefined;
            if (cdObj && typeof cdObj === 'object') {
              const nextCd: Record<string, unknown> = { ...cdObj };
              delete nextCd.ch;
              delete nextCd.ca;
              if (Array.isArray(nextCd.ab) && Array.isArray(nextCd.ab[10])) {
                const abCopy = [...nextCd.ab];
                abCopy[10] = (nextCd.ab[10] as unknown[]).filter(
                  (e) => Array.isArray(e) && (Number(e[4]) & 1) !== 0
                );
                nextCd.ab = abCopy;
              }
              if (Array.isArray(nextCd.wk) && nextCd.wk.length > 1) nextCd.wk = tailCap(nextCd.wk, 1);
              stripStorageDefaultCrossDlcFields(nextCd);
              compactedLe.crossDlcSynergy = nextCd;
            }
          },
          () => {
            const smObj = compactedLe.freeSimMinds as Record<string, unknown> | undefined;
            if (smObj && typeof smObj === 'object') {
              const nextSm: Record<string, unknown> = { ...smObj };
              delete nextSm.ch;
              if (Array.isArray(nextSm.pr)) {
                const active = nextSm.pr.filter(
                  (row) => Array.isArray(row) && Number(row[3]) !== 2 && Number(row[3]) !== 4
                );
                if (active.length > 0) nextSm.pr = active.slice(-1);
                else delete nextSm.pr;
              }
              if (Array.isArray(nextSm.co) && nextSm.co.length > 4) {
                nextSm.co = nextSm.co.slice(0, 4);
              }
              stripStorageDefaultFreeSimMindsFields(nextSm);
              compactedLe.freeSimMinds = nextSm;
            }
          },
          () => {
            if (compactedLe.multiEraArch !== undefined) {
              const nextMa = compactMultiEraArchForSave(compactedLe.multiEraArch, true, true);
              if (nextMa !== undefined) compactedLe.multiEraArch = nextMa;
              else delete compactedLe.multiEraArch;
            }
          },
          () => {
            const di = compactedLe.dynastyInnov as { m?: unknown[]; c?: Array<{ st?: number; ap?: string; ad?: number }> } | undefined;
            if (di && Array.isArray(di.c) && di.c.length > 1 && (!Array.isArray(di.m) || di.m.length === 0)) {
              const currentDay = Math.max(1, Math.floor(state.day ?? 1));
              const preservedKids = di.c.filter(
                (ch) => (ch?.st ?? 0) < 3 || !ch?.ap || (typeof ch?.ad === 'number' && currentDay - ch.ad < 3)
              );
              const nextKids = preservedKids.length > 0 ? preservedKids : di.c.slice(-1);
              if (nextKids.length < di.c.length) {
                compactedLe.dynastyInnov = { ...di, c: nextKids };
              }
            }
          },
          () => {
            const mqObj = compactedLe.rimworldMedQual as Record<string, unknown> | undefined;
            if (mqObj && typeof mqObj === 'object') {
              const nextMq: Record<string, unknown> = { ...mqObj };
              delete nextMq.aw;
              delete nextMq.ev;
              delete nextMq.ft;
              if (Array.isArray(nextMq.ac) && nextMq.ac.length === 0) delete nextMq.ac;
              if (Array.isArray(nextMq.bi) && nextMq.bi.length === 0) delete nextMq.bi;
              compactedLe.rimworldMedQual = nextMq;
            }
            const mmObj = compactedLe.rimworldMoodMental as Record<string, unknown> | undefined;
            if (mmObj && typeof mmObj === 'object') {
              const nextMm: Record<string, unknown> = { ...mmObj };
              delete nextMm.ch;
              delete nextMm.rm;
              compactedLe.rimworldMoodMental = nextMm;
            }
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p) {
              compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, lm: [] } };
            }
            const agObj = compactedLe.rimworldAgri as Record<string, unknown> | undefined;
            if (agObj && typeof agObj === 'object') {
              const nextAg: Record<string, unknown> = {
                ...agObj,
                ...(Array.isArray(agObj.pl) ? { pl: agObj.pl.slice(0, 1) } : {}),
              };
              delete nextAg.ch;
              delete nextAg.tx;
              if (Array.isArray(agObj.qs)) {
                const q = agObj.qs.slice(0, 1);
                if (q.length > 0) nextAg.qs = q;
                else delete nextAg.qs;
              }
              if (Array.isArray(nextAg.hz) && nextAg.hz.length === 0) delete nextAg.hz;
              if (Array.isArray(nextAg.gr) && nextAg.gr.length === 0) delete nextAg.gr;
              if (Array.isArray(nextAg.cv) && nextAg.cv.length === 0) delete nextAg.cv;
              if (Array.isArray(nextAg.an) && nextAg.an.length === 0) delete nextAg.an;
              compactedLe.rimworldAgri = nextAg;
            }
            const mcObj = compactedLe.mechClusters as Record<string, unknown> | undefined;
            if (mcObj && typeof mcObj === 'object') {
              const nextMc: Record<string, unknown> = {
                ...mcObj,
                ...(Array.isArray(mcObj.cl)
                  ? { cl: mcObj.cl.filter((c) => Array.isArray(c) && Number(c[2]) !== 2).slice(0, 1) }
                  : {}),
              };
              const keptWk = Array.isArray(mcObj.wk)
                ? mcObj.wk.filter((w) => Array.isArray(w) && Number(w[5]) === 0).slice(0, 2)
                : [];
              if (keptWk.length > 0) nextMc.wk = keptWk;
              else delete nextMc.wk;
              delete nextMc.ch;
              delete nextMc.in;
              compactedLe.mechClusters = nextMc;
            }
            const rpObj = compactedLe.royaltyPsycasts as Record<string, unknown> | undefined;
            if (rpObj && typeof rpObj === 'object') {
              const keptNb = Array.isArray(rpObj.nb) ? rpObj.nb.slice(0, 3) : [];
              const nextRp: Record<string, unknown> = {
                ...rpObj,
                nb: keptNb,
              };
              delete nextRp.ch;
              delete nextRp.cq;
              delete nextRp.ef;
              if (
                keptNb.length === 0 &&
                Number(nextRp.q ?? 0) === 0 &&
                Array.isArray(nextRp.st) &&
                nextRp.st.every((n) => Number(n) === 0)
              ) {
                delete nextRp.q;
                delete nextRp.st;
              }
              compactedLe.royaltyPsycasts = nextRp;
            }
            const bxObj = compactedLe.biotechXeno as Record<string, unknown> | undefined;
            if (bxObj && typeof bxObj === 'object') {
              const keptCo = Array.isArray(bxObj.co) ? bxObj.co.slice(0, 4) : [];
              const nextBx: Record<string, unknown> = { ...bxObj, co: keptCo };
              delete nextBx.ch;
              if (Array.isArray(nextBx.gp) && nextBx.gp.length === 0) delete nextBx.gp;
              if (Array.isArray(nextBx.xg) && nextBx.xg.length === 0) delete nextBx.xg;
              if (Array.isArray(nextBx.mc) && nextBx.mc.length === 0) delete nextBx.mc;
              if (keptCo.length === 0 && !nextBx.gp && !nextBx.xg && !nextBx.mc && isStorageBiotechStDefaultIdle(nextBx.st)) {
                delete nextBx.st;
              }
              compactedLe.biotechXeno = nextBx;
            }
            const ipObj = compactedLe.ideologyPrecepts as Record<string, unknown> | undefined;
            if (ipObj && typeof ipObj === 'object') {
              const nextIp: Record<string, unknown> = { ...ipObj };
              delete nextIp.ch;
              stripStorageDefaultIdeologyFields(nextIp);
              compactedLe.ideologyPrecepts = nextIp;
            }
            const cdObj = compactedLe.crossDlcSynergy as Record<string, unknown> | undefined;
            if (cdObj && typeof cdObj === 'object') {
              const nextCd: Record<string, unknown> = { ...cdObj };
              delete nextCd.ch;
              delete nextCd.ca;
              stripStorageDefaultCrossDlcFields(nextCd);
              compactedLe.crossDlcSynergy = nextCd;
            }
            const smObj = compactedLe.freeSimMinds as Record<string, unknown> | undefined;
            if (smObj && typeof smObj === 'object') {
              const nextSm: Record<string, unknown> = { ...smObj };
              delete nextSm.ch;
              stripStorageDefaultFreeSimMindsFields(nextSm);
              compactedLe.freeSimMinds = nextSm;
            }
            if (compactedLe.multiEraArch !== undefined) {
              const nextMa = compactMultiEraArchForSave(compactedLe.multiEraArch, true, true);
              if (nextMa !== undefined) compactedLe.multiEraArch = nextMa;
              else delete compactedLe.multiEraArch;
            }
            const rgObj = compactedLe.rivalGeopolitics as { p?: Record<string, unknown> } | undefined;
            if (rgObj?.p && typeof rgObj.p === 'object') {
              const rgP: Record<string, unknown> = { ...rgObj.p };
              if (Array.isArray(rgP.r)) {
                rgP.r = rgP.r.filter((row) => Array.isArray(row) && Number(row[7]) !== 1);
              }
              if (Array.isArray(rgP.b)) {
                rgP.b = rgP.b.slice(-1).map((row) =>
                  Array.isArray(row) && typeof row[6] === 'string' && row[6].length > 16
                    ? [...row.slice(0, 6), row[6].slice(0, 16).trim()]
                    : row
                );
              }
              compactedLe.rivalGeopolitics = { ...rgObj, p: rgP };
            }
            const mpObj = compactedLe.maritimePolitics as { p?: Record<string, unknown> } | undefined;
            if (mpObj?.p && typeof mpObj.p === 'object' && Array.isArray(mpObj.p.g)) {
              const g = [...mpObj.p.g];
              if (typeof g[1] === 'string' && g[1].length > 12) g[1] = g[1].slice(0, 12).trim();
              if (typeof g[2] === 'string' && g[2].length > 12) g[2] = g[2].slice(0, 12).trim();
              compactedLe.maritimePolitics = { ...mpObj, p: { ...mpObj.p, g } };
            }
          },
          () => {
            const cObj = compactedLe.commsOrbital as Record<string, unknown> | undefined;
            if (cObj) compactedLe.commsOrbital = { ...cObj, tr: [] };
            const fObj = compactedLe.federation as Record<string, unknown> | undefined;
            if (fObj) compactedLe.federation = { ...fObj, rc: [] };
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p && Array.isArray(tmObj.p.mh) && tmObj.p.mh.length > 1) {
              compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, mh: tmObj.p.mh.slice(-1) } };
            }
            const ncObj = compactedLe.norlandCourt as Record<string, unknown> | undefined;
            if (ncObj && Array.isArray(ncObj.b) && ncObj.b.length > 1) {
              compactedLe.norlandCourt = { ...ncObj, b: ncObj.b.slice(0, 1) };
            }
          },
          () => {
            const cObj = compactedLe.commsOrbital as Record<string, unknown> | undefined;
            if (cObj) compactedLe.commsOrbital = { ...cObj, tr: [], fc: [], pm: [] };
            const fObj = compactedLe.federation as Record<string, unknown> | undefined;
            if (fObj) compactedLe.federation = { ...fObj, rc: [], vt: [] };
            const tmObj = compactedLe.townMemoirs as { p?: Record<string, unknown> } | undefined;
            if (tmObj?.p) {
              compactedLe.townMemoirs = { ...tmObj, p: { ...tmObj.p, lm: [], mh: [] } };
            }
            const ncObj = compactedLe.norlandCourt as Record<string, unknown> | undefined;
            if (ncObj) {
              compactedLe.norlandCourt = {
                ...ncObj,
                b: [],
                ...(Array.isArray(ncObj.n) && ncObj.n.length > 1 ? { n: ncObj.n.slice(0, 1) } : {}),
              };
            }
          },
        ];
        const stopLeBytes = aggressivePrune ? 7900 : 8750;
        for (const step of trimHistorySteps) {
          step();
          leBytes = getByteLength(JSON.stringify(compactedLe));
          if (leBytes <= stopLeBytes) break;
        }
      }
    }

    out.livingExpansion = compactedLe;
    // Deduplicate top-level save mirrors that are already stored inside livingExpansion
    if (compactedLe.acn) out.wave32Acn = undefined;
    if (compactedLe.gov) out.wave32Gov = undefined;
    if (compactedLe.mayorPets) out.wave32MayorPets = undefined;
    if (compactedLe.frontierTransport) out.wave32FrontierTransport = undefined;
    if (compactedLe.emergentSandbox) out.wave33EmergentSandbox = undefined;
    if (compactedLe.federation) out.wave35Federation = undefined;
    if (compactedLe.structuresTemp) out.wave36StructuresTemp = undefined;
    if (compactedLe.commsOrbital) out.wave37CommsOrbital = undefined;
    if (compactedLe.anomalyOdyssey) out.wave38AnomalyOdyssey = undefined;
    if (compactedLe.norlandCourt) out.wave39NorlandCourt = undefined;
    if (compactedLe.strategicSiege) out.wave41StrategicSiege = undefined;
    if (compactedLe.cityQuarters) out.wave42CityQuarters = undefined;
    if (compactedLe.dynastyInnov) out.wave43DynastyInnov = undefined;
    if (compactedLe.maritimePolitics) out.wave45MaritimePolitics = undefined;
    if (compactedLe.alienAscension) out.wave46AlienAscension = undefined;
    if (compactedLe.storyteller) out.wave47Storyteller = undefined;
    if (compactedLe.offworld) out.wave50Offworld = undefined;
    if (compactedLe.rimworldMedQual) {
      out.wave61MedicalQuality = undefined;
      out.wave62RimworldMedQual = undefined;
      out.rimworldMedQual = undefined;
    }
    if (compactedLe.rimworldMoodMental) {
      out.wave61MoodMental = undefined;
      out.wave62RimworldMoodMental = undefined;
      out.rimworldMoodMental = undefined;
    }
    if (compactedLe.rimworldAgri) {
      out.wave62RimworldAgri = undefined;
      out.wave63RimworldAgri = undefined;
      out.rimworldAgri = undefined;
    }
    if (compactedLe.mechClusters) {
      out.wave64MechClusters = undefined;
      out.wave65MechClusters = undefined;
      out.mechClusters = undefined;
    }
    if (compactedLe.royaltyPsycasts) {
      out.wave64RoyaltyPsycasts = undefined;
      out.wave65RoyaltyPsycasts = undefined;
      out.royaltyPsycasts = undefined;
    }
    if (compactedLe.biotechXeno) {
      out.wave64BiotechXeno = undefined;
      out.wave66BiotechXeno = undefined;
      out.biotechXeno = undefined;
    }
    if (compactedLe.ideologyPrecepts) {
      out.wave64IdeologyPrecepts = undefined;
      out.wave66IdeologyPrecepts = undefined;
      out.ideologyPrecepts = undefined;
    }
    if (compactedLe.crossDlcSynergy) {
      out.wave67CrossDlcSynergy = undefined;
      out.wave68CrossDlcSynergy = undefined;
      out.crossDlcSynergy = undefined;
    }
    if (compactedLe.freeSimMinds) {
      out.wave67FreeSimMinds = undefined;
      out.wave68FreeSimMinds = undefined;
      out.freeSimMinds = undefined;
    }
    if (compactedLe.multiEraArch !== undefined || le.multiEraArch !== undefined) {
      out.wave68MultiEraArch = undefined;
      out.wave69MultiEraArch = undefined;
      out.multiEraArch = undefined;
    }
  }

  return out;
}

const STORAGE_BODY_PART_WEIGHTS: Readonly<Record<BodyPartSlot, number>> = {
  head: 0.25,
  torso: 0.4,
  left_arm: 0.22,
  right_arm: 0.22,
  left_leg: 0.25,
  right_leg: 0.25,
};

function isDefaultHealthyBodyParts(
  parts: Record<BodyPartSlot, BodyPartState> | undefined,
  maxHp: number
): boolean {
  if (!parts || typeof parts !== 'object') return false;
  const slots = Object.keys(STORAGE_BODY_PART_WEIGHTS) as BodyPartSlot[];
  if (Object.keys(parts).length !== slots.length) return false;
  for (const slot of slots) {
    const bp = parts[slot];
    if (!bp || typeof bp !== 'object') return false;
    const partMax = Math.max(15, Math.round(maxHp * STORAGE_BODY_PART_WEIGHTS[slot]));
    if (
      bp.slot !== slot ||
      bp.hp !== partMax ||
      bp.maxHp !== partMax ||
      bp.status !== 'healthy' ||
      bp.bleeding !== 0 ||
      bp.treated !== true ||
      bp.injuryLabel !== undefined ||
      Object.keys(bp).length !== 6
    ) {
      return false;
    }
  }
  return true;
}

function restoreDefaultHealthyBodyParts(maxHp = 100): Record<BodyPartSlot, BodyPartState> {
  const parts = {} as Record<BodyPartSlot, BodyPartState>;
  (Object.keys(STORAGE_BODY_PART_WEIGHTS) as BodyPartSlot[]).forEach((slot) => {
    const partMax = Math.max(15, Math.round(maxHp * STORAGE_BODY_PART_WEIGHTS[slot]));
    parts[slot] = {
      slot,
      hp: partMax,
      maxHp: partMax,
      status: 'healthy',
      bleeding: 0,
      treated: true,
    };
  });
  return parts;
}

function buildCompactPayload(state: GameState, aggressivePrune: boolean): CompactColonyPayloadV3 {
  const { tiles, ...rest } = state;
  const encodedTiles = encodeTiles(tiles);

  return {
    ...rest,
    ...compactRuntimeBridgeMetadata(state, aggressivePrune),
    // A menu isn't part of the save. Preserve deliberate pauses and events,
    // but resume at the player's chosen speed after saving from Plans or More.
    ...(state.speed === 0 && state.pauseReason === 'modal' && state.lastActiveSpeed
        && !state.pendingRaidNegotiation && !state.pendingEvent && !state.gameOver && !state.victory
      ? { speed: state.lastActiveSpeed, pauseReason: null, pauseDetail: undefined } : {}),
    formatVersion: SAVE_FORMAT_VERSION,
    encodedTiles,
    particles: [],
    projectiles: [],
    floatingTexts: [],
    crashPods: [],
    decals: aggressivePrune ? [] : Array.isArray(state.decals) ? state.decals.slice(-6) : [],
    timelapseFrames: aggressivePrune ? [] : (state.timelapseFrames ?? []).slice(-3),
    resourceFlowSamples: aggressivePrune ? [] : state.resourceFlowSamples,
    ...(aggressivePrune && Array.isArray(state.artisanContracts) && state.artisanContracts.length > 2
      ? {
          artisanContracts: [
            ...state.artisanContracts.filter((c) => c.status === 'open'),
            ...state.artisanContracts.filter((c) => c.status !== 'open').slice(-1),
          ],
        }
      : {}),
    ...(Array.isArray(state.eventLog) && state.eventLog.length > (aggressivePrune ? 3 : 16)
      ? { eventLog: state.eventLog.slice(-(aggressivePrune ? 3 : 16)) }
      : {}),
    ...(Array.isArray(state.worldNews) && state.worldNews.length > (aggressivePrune ? 3 : 12)
      ? { worldNews: state.worldNews.slice(-(aggressivePrune ? 3 : 12)) }
      : {}),
    ...(aggressivePrune && Array.isArray(state.alerts) && state.alerts.length > 3
      ? { alerts: state.alerts.slice(-3) }
      : {}),
    ...(aggressivePrune && Array.isArray((state as unknown as { chronicle?: unknown[] }).chronicle) && ((state as unknown as { chronicle?: unknown[] }).chronicle?.length ?? 0) > 5
      ? { chronicle: ((state as unknown as { chronicle?: unknown[] }).chronicle ?? []).slice(-5) }
      : {}),
    ...(aggressivePrune && Array.isArray((state as unknown as { notifications?: unknown[] }).notifications) && ((state as unknown as { notifications?: unknown[] }).notifications?.length ?? 0) > 3
      ? { notifications: ((state as unknown as { notifications?: unknown[] }).notifications ?? []).slice(-3) }
      : {}),
    ...(aggressivePrune && Array.isArray((state as unknown as { aiAdvisorHistory?: unknown[] }).aiAdvisorHistory) && ((state as unknown as { aiAdvisorHistory?: unknown[] }).aiAdvisorHistory?.length ?? 0) > 2
      ? { aiAdvisorHistory: ((state as unknown as { aiAdvisorHistory?: unknown[] }).aiAdvisorHistory ?? []).slice(-2) }
      : {}),
    undoStack: [],
    ...(Array.isArray(state.eventHistory) && state.eventHistory.length > (aggressivePrune ? 3 : 24)
      ? { eventHistory: state.eventHistory.slice(0, aggressivePrune ? 3 : 24) }
      : {}),
    ...(state.campNews && Array.isArray(state.campNews.entries) && state.campNews.entries.length > (aggressivePrune ? 3 : 14)
      ? {
          campNews: {
            ...state.campNews,
            entries: state.campNews.entries.slice(0, aggressivePrune ? 3 : 14),
          },
        }
      : {}),
    ...(state.living && Array.isArray(state.living.events) && state.living.events.length > (aggressivePrune ? 4 : 24)
      ? {
          living: {
            ...state.living,
            events: state.living.events.slice(-(aggressivePrune ? 4 : 24)),
            ...(aggressivePrune && Array.isArray((state.living as unknown as { conversations?: unknown[] }).conversations)
              ? { conversations: ((state.living as unknown as { conversations?: unknown[] }).conversations ?? []).slice(-3) }
              : {}),
          },
        }
      : {}),
    ...(aggressivePrune && state.autonomy
      ? {
          autonomy: {
            ...state.autonomy,
            ...(Array.isArray(state.autonomy.projects) && state.autonomy.projects.length > 2
              ? {
                  projects: [
                    ...state.autonomy.projects.filter((pr) => pr.status !== 'used' && pr.status !== 'cancelled'),
                    ...state.autonomy.projects
                      .filter((pr) => pr.status === 'used' || pr.status === 'cancelled')
                      .slice(-1),
                  ],
                }
              : {}),
            log: Array.isArray(state.autonomy.log) ? state.autonomy.log.slice(-3) : state.autonomy.log,
          },
        }
      : {}),
    ...(state.campLife
      ? {
          campLife: {
            ...state.campLife,
            facts: state.campLife.facts.slice(0, aggressivePrune ? 4 : 24),
            meals: Array.isArray(state.campLife.meals)
              ? state.campLife.meals.slice(-(aggressivePrune ? 3 : 16))
              : state.campLife.meals,
            ...(state.campLife.socialFeed
              ? {
                  socialFeed: {
                    ...state.campLife.socialFeed,
                    recentBeats: state.campLife.socialFeed.recentBeats.slice(0, aggressivePrune ? 2 : 6),
                  },
                }
              : {}),
            ...(aggressivePrune &&
            state.campLife.stories16 &&
            Array.isArray(state.campLife.stories16.firedStorylets) &&
            state.campLife.stories16.firedStorylets.length > 2
              ? {
                  stories16: {
                    ...state.campLife.stories16,
                    firedStorylets: state.campLife.stories16.firedStorylets.slice(-2),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(aggressivePrune && Array.isArray(state.echoColonies) && state.echoColonies.length > 0
      ? {
          echoColonies: state.echoColonies.map((ec) =>
            ec && Array.isArray(ec.chronicle) && ec.chronicle.length > 3
              ? { ...ec, chronicle: ec.chronicle.slice(-3) }
              : ec
          ),
        }
      : {}),
    pawns: state.pawns.map((p) => {
      // Wave 56 Track 3: Non-colony pawns (wildlife/raider/trader/visitor/animal/pet) omit transient
      // verbose psychology & history fields during serialization while preserving 100% of position,
      // HP, faction, weapon, armor, equipment, bodyParts, skills, roles, and lossless reload.
      if (p.faction !== 'colony') {
        const activeRoles: Record<string, boolean> = {};
        if (p.roles && typeof p.roles === 'object') {
          for (const [rk, rv] of Object.entries(p.roles)) {
            if (rv) activeRoles[rk] = true;
          }
        }
        const round1 = (v: unknown) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : v;
        const leanNonColony = {
          ...p,
          path: [],
          speechBubble: null,
          bobPhase: 0,
          facing: typeof p.facing === 'number' && Number.isFinite(p.facing) ? Math.round(p.facing * 10) / 10 : p.facing,
          food: round1(p.food),
          rest: round1(p.rest),
          mood: round1(p.mood),
          targetMood: round1(p.targetMood),
          joy: round1(p.joy),
          social: round1(p.social),
          comfort: round1(p.comfort),
          roles: activeRoles,
          ...(aggressivePrune && isDefaultHealthyBodyParts(p.bodyParts, p.maxHp)
            ? { bodyParts: undefined }
            : {}),
          lastDecisionTrace: undefined,
          thoughts: [],
          memories: [],
          psych: undefined,
          psychology: undefined,
          practice: undefined,
          lifeStats: undefined,
          lastWorkReason: undefined,
          inspiration: undefined,
          passions: undefined,
          priorities: undefined,
          origin: undefined,
        };
        return leanNonColony as typeof p;
      }

      const activeThoughts = Array.isArray(p.thoughts)
        ? p.thoughts.filter((t) => !Number.isFinite(t.expiresAt) || t.expiresAt > state.gameTime)
        : p.thoughts;
      const cappedThoughts =
        aggressivePrune && Array.isArray(activeThoughts) && activeThoughts.length > 6
          ? activeThoughts
              .map((t, idx) => ({ t, idx }))
              .sort(
                (a, b) =>
                  Math.abs(b.t.moodDelta ?? 0) - Math.abs(a.t.moodDelta ?? 0) ||
                  (Number.isFinite(b.t.expiresAt) ? b.t.expiresAt : Number.MAX_SAFE_INTEGER) -
                    (Number.isFinite(a.t.expiresAt) ? a.t.expiresAt : Number.MAX_SAFE_INTEGER) ||
                  a.idx - b.idx
              )
              .slice(0, 6)
              .map((entry) => entry.t)
          : activeThoughts;

      const round1 = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : v;
      const round2 = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v;
      return {
        ...p,
        ...(aggressivePrune
          ? {
              x: round2(p.x) as number,
              y: round2(p.y) as number,
              facing: round1(p.facing) as number,
              bobPhase: 0,
              hp: round1(p.hp) as number,
              food: round1(p.food) as number,
              rest: round1(p.rest) as number,
              mood: round1(p.mood) as number,
              targetMood: round1(p.targetMood) as number,
              joy: round1(p.joy) as number,
              social: round1(p.social) as number,
              comfort: round1(p.comfort) as number,
              bleeding: round2(p.bleeding) as number,
              ...(isDefaultHealthyBodyParts(p.bodyParts, p.maxHp) ? { bodyParts: undefined } : {}),
            }
          : {}),
        path: [],
        speechBubble: null,
        lastDecisionTrace: undefined,
        thoughts: cappedThoughts,
        memories: Array.isArray(p.memories) && p.memories.length > (aggressivePrune ? 4 : 16)
          ? p.memories.slice(-(aggressivePrune ? 4 : 16))
          : p.memories,
        ...(() => {
          if (!aggressivePrune) return {};
          const pRec = p as {
            psych?: { shortTermMemories?: unknown[]; coreMemories?: unknown[] };
            psychology?: { shortTermMemories?: unknown[]; coreMemories?: unknown[] };
          };
          const outPsych: Record<string, unknown> = {};
          if (pRec.psych && typeof pRec.psych === 'object') {
            const trimShort =
              Array.isArray(pRec.psych.shortTermMemories) && pRec.psych.shortTermMemories.length > 2;
            const trimCore =
              Array.isArray(pRec.psych.coreMemories) && pRec.psych.coreMemories.length > 3;
            if (trimShort || trimCore) {
              outPsych.psych = {
                ...pRec.psych,
                ...(trimShort ? { shortTermMemories: pRec.psych.shortTermMemories!.slice(0, 2) } : {}),
                ...(trimCore ? { coreMemories: pRec.psych.coreMemories!.slice(0, 3) } : {}),
              };
            }
          }
          if (
            pRec.psychology &&
            Array.isArray(pRec.psychology.shortTermMemories) &&
            pRec.psychology.shortTermMemories.length > 4
          ) {
            outPsych.psychology = {
              ...pRec.psychology,
              shortTermMemories: pRec.psychology.shortTermMemories.slice(0, 4),
            };
          }
          return outPsych;
        })(),
      };
    }),
  };
}

function validateAndDecodePayload(parsed: unknown): GameState | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;

  // Support both flat v3 payload and wrapped `{ formatVersion: 3, state, encodedTiles }`
  let source: Record<string, unknown> = obj;
  let encodedTilesField: unknown = obj.encodedTiles;
  let rawTilesField: unknown = obj.tiles;

  if (obj.state && typeof obj.state === 'object' && !Array.isArray(obj.state)) {
    source = obj.state as Record<string, unknown>;
    if (encodedTilesField === undefined) encodedTilesField = source.encodedTiles;
    if (rawTilesField === undefined) rawTilesField = source.tiles;
  }

  const width = source.width;
  const height = source.height;
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return null;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return null;
  if (typeof obj.formatVersion === 'number' && obj.formatVersion > SAVE_FORMAT_VERSION) return null;
  for (const field of ['colonyId', 'colonyName', 'scenario', 'directorId', 'season', 'difficulty', 'openingEventTitle']) {
    if (source[field] != null && typeof source[field] !== 'string') return null;
  }
  if (source.biome != null && !['temperate', 'desert', 'tundra'].includes(source.biome as string)) return null;
  for (const field of ['lastSavedAt', 'saveRevision', 'lastCameraX', 'lastCameraY', 'lastCameraZoom']) {
    if (source[field] != null && !Number.isFinite(source[field])) return null;
  }
  if (!Array.isArray(source.pawns) || source.pawns.some(p => !p || typeof p.id !== 'string' ||
      typeof p.name !== 'string' || !p.job || !p.skills || !p.roles || !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) || !Number.isFinite(p.hp))) return null;
  if (!Number.isFinite(source.day) || !Number.isFinite(source.hour) || !Number.isFinite(source.gameTime)) return null;
  for (const field of ['research', 'resources', 'weather', 'stats', 'trader', 'shipLaunch']) {
    if (!source[field] || typeof source[field] !== 'object' || Array.isArray(source[field])) return null;
  }
  const stock = source.resources as GameState['resources'];
  if (!Number.isFinite(stock.wood) || !Object.values(stock).every(Number.isFinite)) return null;
  const tech = (source.research as GameState['research']).activeTech;
  if (tech && !ALL_TECH_IDS.includes(tech)) return null;
  for (const field of ['eventHistory', 'alerts', 'activeExpeditions', 'memorials', 'worldNodes']) {
    const list = source[field];
    if (list != null && (!Array.isArray(list) || list.some(entry => !entry || typeof entry !== 'object'))) return null;
  }
  if (source.eventLog != null && (!Array.isArray(source.eventLog) || source.eventLog.some(e => typeof e !== 'string'))) return null;
  for (const field of ['eventHistory', 'alerts']) {
    const entries = source[field] as GameState['alerts'] | undefined;
    if (entries?.some(e => typeof e.title !== 'string' || typeof e.detail !== 'string')) return null;
  }
  const map = encodedTilesField ?? rawTilesField;
  if (!Array.isArray(map) || map.some(row => !Array.isArray(row) ||
    row.some(cell => !isRawTileObject(cell) && !(Array.isArray(cell) && cell.length > 0)))) return null;

  let tiles: Tile[][] | null = null;
  if (Array.isArray(encodedTilesField)) {
    tiles = decodeTiles(encodedTilesField as CompactTile[][]);
  } else if (Array.isArray(rawTilesField)) {
    tiles = decodeTiles(rawTilesField as Tile[][]);
  }

  if (!tiles || tiles.length !== height) return null;
  for (let y = 0; y < height; y++) {
    if (!Array.isArray(tiles[y]) || tiles[y].length !== width) {
      return null;
    }
    for (const t of tiles[y]) {
      if ((t.structure && !Object.hasOwn(STRUCTURES, t.structure.type)) ||
          (t.blueprint && !Object.hasOwn(STRUCTURES, t.blueprint.structure)) ||
          !Object.hasOwn(DESIGNATION_TO_CODE, t.designation)) return null;
    }
  }

  // Strip serializer-only metadata before returning GameState
  const rest: Record<string, unknown> = { ...source };
  delete rest.formatVersion;
  delete rest.encodedTiles;

  const state = {
    ...rest,
    tiles,
  } as unknown as GameState;

  return migrateGameState(state);
}

function parseAndValidateRaw(raw: string | null): GameState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validateAndDecodePayload(parsed);
  } catch {
    return null;
  }
}

export function migrateGameState(parsed: GameState): GameState {
  // A legacy colony can opt in through Watch immediately. It starts with
  // manual control and no active mandate or fabricated project history.
  parsed.autonomy = parsed.autonomy == null ? newAutonomy('manual') : restoreAutonomy(parsed.autonomy);
  if (parsed.living && (parsed.living.version!==1 || !Array.isArray(parsed.living.events) ||
      !Number.isSafeInteger(parsed.living.sessions) || !Number.isSafeInteger(parsed.living.serial) ||
      parsed.living.events.some(e=>!e || typeof e.id!=='string' || typeof e.text!=='string' || !Number.isFinite(e.sim))))
    delete parsed.living;
  if (parsed.living) parsed.living.events=parsed.living.events.slice(-100);
  releaseSessionWork(parsed);
  if (!parsed.version) parsed.version = 2;
  if (!parsed.colonyName) parsed.colonyName = 'New Horizon';
  if (!parsed.biome) parsed.biome = 'temperate';
  if (!parsed.difficulty) parsed.difficulty = 'classic';
  if (!parsed.scenario) parsed.scenario = 'crashlanded';
  if (!parsed.directorId) parsed.directorId = parsed.directorState?.directorId || 'vera';
  if (!parsed.season) parsed.season = 'spring';
  if (!parsed.year) parsed.year = 1;
  if (parsed.gridVersion === undefined) parsed.gridVersion = 1;
  if (parsed.batteryCharge === undefined) parsed.batteryCharge = 200;
  if (!parsed.weaponStash) parsed.weaponStash = { club: 1, bow: 1, pistol: 1 };
  if (!parsed.relationships) parsed.relationships = {};
  if (!parsed.worldNews) parsed.worldNews = [];
  if (!parsed.marketMultipliers) parsed.marketMultipliers = {};
  if (!parsed.activeEdict) parsed.activeEdict = 'balanced';
  if (!parsed.activeExpeditions) parsed.activeExpeditions = [];
  if (!parsed.echoColonies) parsed.echoColonies = [];
  if (!parsed.timelapseFrames) parsed.timelapseFrames = [];
  if (!parsed.exiledNames) parsed.exiledNames = [];
  if (!Array.isArray(parsed.alerts)) parsed.alerts = [];
  if (!Array.isArray(parsed.particles)) parsed.particles = [];
  if (!Array.isArray(parsed.projectiles)) parsed.projectiles = [];
  if (!Array.isArray(parsed.decals)) parsed.decals = [];
  if (!Array.isArray(parsed.floatingTexts)) parsed.floatingTexts = [];
  if (!Array.isArray(parsed.groundItems)) parsed.groundItems = [];
  if (!parsed.eventLog) parsed.eventLog = [];
  if (!parsed.eventHistory) parsed.eventHistory = [];
  if (!parsed.memorials) parsed.memorials = [];
  if (!parsed.discoveryFlags) parsed.discoveryFlags = {};
  restoreKitchen(parsed);
  if (!parsed.undoStack) parsed.undoStack = [];
  // Zone history is independent of construction refunds. Ignore a malformed
  // optional history rather than rejecting an otherwise playable old colony.
  if (parsed.zoneUndo!==undefined && (!Array.isArray(parsed.zoneUndo) || parsed.zoneUndo.length>8 ||
      parsed.zoneUndo.some(batch=>!Array.isArray(batch) || !batch.length || batch.length>parsed.width*parsed.height ||
        batch.some(entry=>!Array.isArray(entry) || !Number.isSafeInteger(entry[0]) || entry[0]<0 ||
          entry[0]>=parsed.width*parsed.height || !['none','grow','stockpile'].includes(entry[1]) ||
          (entry[3]!==undefined && (entry[1]!=='grow' || !isCrop(entry[3]))) ||
          (entry[2]!=null && !(entry[1]==='none' ? entry[2]==='cleared' :
            entry[2]==='paused' || entry[1]==='grow' && entry[2]==='lastHarvest')))))) delete parsed.zoneUndo;
  if (parsed.saveRevision === undefined) parsed.saveRevision = 1;

  if (!parsed.research.progress) {
    parsed.research.progress = {
      electricity: 0,
      stonecutting: 0,
      armory: 0,
      medicine_craft: 0,
      precision_turrets: 0,
      starship: 0,
        weaving: 0, horticulture: 0, irrigation: 0, milling: 0, metallurgy: 0, herbalism: 0,
    };
  }
  if (!parsed.research.unlocked) {
    parsed.research.unlocked = {
      electricity: false,
      stonecutting: false,
      armory: false,
      medicine_craft: false,
      precision_turrets: false,
      starship: false,
        weaving: false, horticulture: false, irrigation: false, milling: false, metallurgy: false, herbalism: false,
    };
  }
  for (const techId of ALL_TECH_IDS) {
    if (parsed.research.progress[techId] === undefined) {
      parsed.research.progress[techId] = 0;
    }
    if (parsed.research.unlocked[techId] === undefined) {
      parsed.research.unlocked[techId] = false;
    }
  }

  if (!parsed.directorState) {
    parsed.directorState = {
      directorId: parsed.directorId,
      tension: 12,
      lastThreatAt: 0,
      lastGoodAt: 0,
      raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
    };
  } else if (!parsed.directorState.directorId) {
    parsed.directorState.directorId = parsed.directorId;
  }

  for (const p of parsed.pawns) {
    if (p.joy === undefined) p.joy = 78;
    if (p.social === undefined) p.social = 75;
    if (p.comfort === undefined) p.comfort = 72;
    if (!Array.isArray(p.memories)) p.memories = [];
    // Old saves tagged the landing as a feast. Preserve the original text and date.
    for (const memory of p.memories) {
      if (memory?.kind === 'feast' && memory.summary?.startsWith('Landed on Drift-7 as ')) {
        memory.kind = 'recruited';
      }
    }
    if (!p.scars) p.scars = [];
    if (!p.schedule) p.schedule = 'standard';
    if (!Array.isArray(p.path)) p.path = [];
    // Saves omit paths. Never serve a meal at a distant table on reload.
    if (p.job.type === 'eat' && p.job.targetX != null && p.job.targetY != null && !p.path.length &&
        Math.hypot(p.job.targetX+.5-p.x,p.job.targetY+.5-p.y)>1.65) {
      p.job = { type:'idle', label:'Finding a place to eat' };
    }
    if (!Array.isArray(p.thoughts)) p.thoughts = [];
    if (!p.passions && p.skills) {
      p.passions = {
        shooting: p.skills.shooting >= 9 ? 2 : p.skills.shooting >= 7 ? 1 : 0,
        melee: p.skills.melee >= 9 ? 2 : p.skills.melee >= 7 ? 1 : 0,
        construction: p.skills.construction >= 9 ? 2 : p.skills.construction >= 7 ? 1 : 0,
        mining: p.skills.mining >= 9 ? 2 : p.skills.mining >= 7 ? 1 : 0,
        growing: p.skills.growing >= 9 ? 2 : p.skills.growing >= 7 ? 1 : 0,
        cooking: p.skills.cooking >= 9 ? 2 : p.skills.cooking >= 7 ? 1 : 0,
        medical: p.skills.medical >= 9 ? 2 : p.skills.medical >= 7 ? 1 : 0,
        intellectual: p.skills.intellectual >= 9 ? 2 : p.skills.intellectual >= 7 ? 1 : 0,
      };
    }
    if (!p.priorities && p.roles) {
      p.priorities = {
        doctor: p.roles.doctor ? 1 : 0,
        cook: p.roles.cook ? 2 : 0,
        builder: p.roles.builder ? 2 : 0,
        grower: p.roles.grower ? 2 : 0,
        miner: p.roles.miner ? 3 : 0,
        researcher: p.roles.researcher ? 3 : 0,
        hauler: p.roles.hauler ? 3 : 0,
      };
    }
  }

  for (const p of parsed.pawns) {
    if (!p.bodyParts) {
      p.bodyParts = restoreDefaultHealthyBodyParts(p.maxHp);
    }
    freezeAppearance(p);
  }
  normalizeBonds(parsed);
  reconcileLeadership(parsed);
  if (parsed.campLife?.version !== 1 || !Array.isArray(parsed.campLife.meals) ||
    !Array.isArray(parsed.campLife.facts)) parsed.campLife = undefined;
  if (parsed.civicIdea && !['cooler','heater'].includes(parsed.civicIdea.goal)) parsed.civicIdea=undefined;
  // The mandate itself is never persisted. Release any borrowed equipment
  // and guard orders here because a pending parley can block the next tick.
  if (parsed.living?.sessions && (parsed.defense?.alarm || parsed.defense?.loan || parsed.defense?.rifles?.length))
    endEmergencyOrders(parsed);
  refreshMemoryNames(parsed);
  return parsed;
}

// ---------------------------------------------------------------------------
// Rich Metadata Extraction for Continue Cards
// ---------------------------------------------------------------------------

function computeLastEvent(state: GameState): string {
  if (state.eventHistory && state.eventHistory.length > 0 && state.eventHistory[0]?.title) {
    return state.eventHistory[0].title;
  }
  if (state.alerts && state.alerts.length > 0 && state.alerts[0]?.title) {
    return state.alerts[0].title;
  }
  if (state.eventLog && state.eventLog.length > 0 && state.eventLog[0]) {
    const raw = state.eventLog[0];
    const dashIdx = raw.indexOf('—');
    const clean = dashIdx >= 0 ? raw.slice(dashIdx + 1).trim() : raw;
    return clean.length > 64 ? `${clean.slice(0, 61)}...` : clean;
  }
  if (state.openingEventTitle) {
    return state.openingEventTitle;
  }
  return 'Touchdown on Drift-7';
}

function buildSlotMeta(
  state: GameState,
  colonyId: string,
  bytes: number,
  hasBackup: boolean,
  pinned = false
): SaveSlotMeta {
  const livingColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const injuredCount = livingColonists.filter(
    (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.9 || Boolean(p.illness)
  ).length;

  const previewPawns: SaveSlotPreviewPawn[] = livingColonists.slice(0, 8).map((p) => ({
    id: p.id,
    name: p.name,
    skinColor: p.skinColor,
    hairColor: p.hairColor,
    shirtColor: p.shirtColor,
    trait: p.trait,
    hp: Math.round(p.hp),
    maxHp: Math.round(p.maxHp),
    downed: Boolean(p.downed),
  }));

  const fl = state.firstLight;

  return {
    colonyId,
    colonyName: state.colonyName || 'New Horizon',
    day: state.day || 1,
    hour: typeof state.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 8,
    season: state.season || 'spring',
    biome: state.biome || 'temperate',
    scenario: state.scenario || 'crashlanded',
    directorId: state.directorId || state.directorState?.directorId || 'vera',
    survivorsCount: livingColonists.length,
    injuredCount,
    lastEvent: computeLastEvent(state),
    nextChallenge: state.victory ? 'Escaped orbit' : state.gameOver ? 'Colony fallen' : getActiveObjective(state),
    savedAt: state.lastSavedAt || Date.now(),
    saveRevision: state.saveRevision || 1,
    saveToken: (state as LoadedSaveState).saveToken,
    bytes,
    hasBackup,
    pinned: Boolean(pinned),
    previewPawns,
    ...(fl?.campLabel ? { campLabel: fl.campLabel } : {}),
    ...(fl?.campBannerColor ? { campBannerColor: fl.campBannerColor } : {}),
    ...(fl?.riverLeadSummary ? { firstLightLead: fl.riverLeadSummary } : {}),
  };
}

// ---------------------------------------------------------------------------
// Index Management & Automatic Legacy Migration
// ---------------------------------------------------------------------------

function readRawIndex(storage: Storage): SaveSlotMeta[] {
  const raw = safeGetItem(storage, SLOTS_INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SaveSlotMeta =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SaveSlotMeta).colonyId === 'string' &&
        (item as SaveSlotMeta).colonyId.length > 0
    ).map(entry => Number.isFinite(entry.savedAt) ? entry : { ...entry, savedAt: 0 });
  } catch {
    return [];
  }
}

function writeRawIndex(storage: Storage, entries: SaveSlotMeta[]): void {
  const sorted = [...entries].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  storage.setItem(SLOTS_INDEX_KEY, JSON.stringify(sorted));
}

// New writes have a unique generation, including after deletion and
// re-import. Existing v2/v3 snapshots continue to compare revision and time.
function token() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-');
}

const conflict = (colonyId:string): SaveResult => ({
  colonyId, ok:false, conflict:true,
  error:'This colony changed in another tab. Your progress has not replaced it.',
});

export function sameSave(a: LoadedSaveState, b: LoadedSaveState | SaveSlotMeta) {
  // Legacy library cards can have a display timestamp synthesized by an
  // index rebuild. Only compare a real payload timestamp when present.
  const timestamp = 'savedAt' in b ? b.savedAt : b.lastSavedAt;
  return a.colonyId === b.colonyId && a.saveRevision === b.saveRevision &&
    a.saveToken === b.saveToken && (a.lastSavedAt === timestamp || ('savedAt' in b && a.lastSavedAt == null));
}

// A few older builds could leave the furthest progress in the backup under
// the same revision. Prefer that copy, and never rotate stale bytes over it.
function bestSnapshot(primary: string | null, backup: string | null) {
  const a = parseAndValidateRaw(primary);
  const b = parseAndValidateRaw(backup);
  const ahead = a && b && ((b.saveRevision ?? 0) > (a.saveRevision ?? 0) ||
    (b.saveRevision === a.saveRevision && b.gameTime > a.gameTime));
  if (a && !ahead) return {state:a, raw:primary!, backup:false};
  if (b) return {state:b, raw:backup!, backup:true};
}

function writeColonySlotInternal(
  state: GameState,
  opts?: { preserveSavedAt?: boolean; newOnly?: boolean; nextToken?: string }
): SaveResult {
  if (!state.colonyId || typeof state.colonyId !== 'string' || !state.colonyId.trim()) {
    state.colonyId = generateColonyId();
  }
  const colonyId = state.colonyId;
  if (!mayWriteSlots()) return {ok:false,colonyId,error:'Open the save library to coordinate this write.'};
  if (colonyId.endsWith('_bak')) return conflict(colonyId);

  const storage = getStorage();
  if (!storage) {
    return {
      ok: false,
      colonyId,
      error: 'Local storage is unavailable in this environment.',
    };
  }

  // Starts, library imports and migrations must not trigger automatic eviction.
  // Check the physical keys too. Unreadable and backup-only slots still belong to the player.
  if (opts?.newOnly) {
    try {
      const ids = storedIds(storage);
      if (colonyId.endsWith('_bak') || ids.has(colonyId)) {
        return { ok: false, colonyId, error: 'A save with this ID already exists.' };
      }
      if (ids.size >= MAX_SAVE_SLOTS || readRawIndex(storage).length >= MAX_SAVE_SLOTS) {
        return { ok: false, colonyId, error: 'All save slots are full. Export a colony and delete its slot first.' };
      }
    } catch {
      return { ok: false, colonyId, error: 'Unable to check save slots. Allow local storage and try again.' };
    }
  }

  const primaryKey = slotPrimaryKey(colonyId);
  const backupKey = slotBackupKey(colonyId);
  let existingRaw: string | null, oldBackup: string | null;
  try {
    existingRaw = storage.getItem(primaryKey);
    oldBackup = storage.getItem(backupKey);
  } catch {
    return {ok:false,colonyId,error:'Unable to verify the existing save. Check browser storage.'};
  }
  const best = bestSnapshot(existingRaw,oldBackup);
  const source: LoadedSaveState = state;
  const stored: LoadedSaveState | undefined = best?.state;
  if (!matchesCommittedToken(colonyId,stored?.saveToken,stored?.previousSaveToken)) {
    return conflict(colonyId);
  }
  if (existingRaw !== null || oldBackup !== null) {
    if (!best || opts?.newOnly) return conflict(colonyId);
    best.state.colonyId = colonyId;
    if (!sameSave(source,best.state)) return conflict(colonyId);
  } else if (!opts?.newOnly && (source.savedColonyId === colonyId || typeof window !== 'undefined')) {
    // An open tab cannot recreate a deleted save. New slots use saveNewColony.
    return conflict(colonyId);
  }
  // Do not advance the running state's revision on quota or encoding failure.
  const generation = {
    saveRevision:(state.saveRevision ?? 0)+1,
    lastSavedAt:nextSavedAt(opts?.preserveSavedAt ? state.lastSavedAt : undefined),
    savedColonyId:colonyId, saveToken:opts?.nextToken ?? token(), previousSaveToken:stored?.saveToken,
  };
  state = {...state,...generation};

  let payloadStr: string;
  try {
    payloadStr = JSON.stringify(buildCompactPayload(state, false));
    if (payloadStr.length > 100 * 1024) {
      payloadStr = JSON.stringify(buildCompactPayload(state, true));
    }
  } catch (err) {
    return {
      ok: false,
      colonyId,
      error: err instanceof Error ? err.message : 'Failed to serialize colony state.',
    };
  }

  // Rotate only after revision validation. If a write is interrupted, the
  // most recent committed state remains readable via the previous primary.
  let backupToken = stored?.saveToken;
  if (best && !best.backup) {
    try { storage.setItem(backupKey,best.raw); }
    catch {
      // A smaller primary can still fit. Keep the recovery ledger pointing
      // at the backup that survived, even if it is several revisions older.
      const retained: LoadedSaveState | null = parseAndValidateRaw(oldBackup);
      backupToken = retained?.saveToken;
    }
  }

  let pruned = false;

  try {
    storage.setItem(primaryKey, payloadStr);
  } catch (err) {
    if (isQuotaError(err)) {
      // Retry once after stripping timelapseFrames, decals, and transient buffers
      try {
        const prunedPayloadStr = JSON.stringify(buildCompactPayload(state, true));
        storage.setItem(primaryKey, prunedPayloadStr);
        payloadStr = prunedPayloadStr;
        pruned = true;
      } catch (retryErr) {
        if (isQuotaError(retryErr)) {
          return {
            ok: false,
            colonyId,
            error: 'Storage quota exceeded. Delete an old colony slot to free space.',
          };
        }
        return {
          ok: false,
          colonyId,
          error:
            retryErr instanceof Error
              ? retryErr.message
              : 'Failed to save colony to local storage.',
        };
      }
    } else {
      return {
        ok: false,
        colonyId,
        error: err instanceof Error ? err.message : 'Failed to save colony to local storage.',
      };
    }
  }

  recordCommit(colonyId,generation.saveToken,backupToken);
  const bytes = getByteLength(payloadStr);
  const hasBackup = safeGetItem(storage, backupKey) !== null;

  // Preserve pinned protection flag whenever an existing colonyId is re-saved
  const rawIndex = readRawIndex(storage);
  const previousMeta = rawIndex.find((m) => m.colonyId === colonyId);
  const meta = buildSlotMeta(state, colonyId, bytes, hasBackup, Boolean(previousMeta?.pinned));

  const existingIndex = rawIndex.filter((m) => m.colonyId !== colonyId);
  const combined = [meta, ...existingIndex].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));

  let archivedEvictedName: string | undefined;
  let finalSlots = combined;

  // Enforce MAX_SAVE_SLOTS cap by archiving and pruning oldest UNPINNED excess slots only.
  // Pinned slots are NEVER evicted.
  // An autosave on an over-capacity recovered library may never prune another colony.
  if (combined.length > MAX_SAVE_SLOTS && !previousMeta && !opts?.newOnly && existingRaw === null && !hasBackup) {
    const excessCount = combined.length - MAX_SAVE_SLOTS;
    const evictionCandidates = combined
      .filter((slot) => !slot.pinned && slot.colonyId !== colonyId)
      .sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));

    const toEvict = evictionCandidates.slice(0, excessCount);
    if (toEvict.length > 0) {
      const evictedIds = new Set<string>();
      const evictedNames: string[] = [];

      for (const old of toEvict) {
        const oldState =
          parseAndValidateRaw(safeGetItem(storage, slotPrimaryKey(old.colonyId))) ??
          parseAndValidateRaw(safeGetItem(storage, slotBackupKey(old.colonyId)));

        if (oldState) {
          oldState.colonyId = oldState.colonyId || old.colonyId;
          const evictedEnding: LegacyEndingType = oldState.victory
            ? 'escaped'
            : oldState.gameOver
              ? 'fallen'
              : 'abandoned';
          archiveColonyLegacy(
            oldState,
            evictedEnding,
            'Archived automatically when save slots exceeded capacity.'
          );
          evictedNames.push(oldState.colonyName || old.colonyName);
        } else {
          evictedNames.push(old.colonyName);
        }

        safeRemoveItem(storage, slotPrimaryKey(old.colonyId));
        safeRemoveItem(storage, slotBackupKey(old.colonyId));
        evictedIds.add(old.colonyId);
      }

      finalSlots = combined.filter((slot) => !evictedIds.has(slot.colonyId));
      archivedEvictedName = evictedNames.join(', ');
      pruned = true;
    }
  }

  try {
    writeRawIndex(storage, finalSlots);
  } catch (err) {
    // The existing primary may already be committed despite index quota.
    // Keep the in-memory generation aligned with what the player can reopen.
    if (!opts?.newOnly && safeGetItem(storage, primaryKey) === payloadStr) Object.assign(source,generation);
    // A failed start must not appear later as a second, orphaned colony.
    if (opts?.newOnly && existingRaw === null && safeGetItem(storage, primaryKey) === payloadStr) {
      safeRemoveItem(storage, primaryKey);
      recordCommit(colonyId);
    }
    if (isQuotaError(err)) {
      return {
        ok: false,
        colonyId,
        error: 'Storage quota exceeded. Delete an old colony slot to free space.',
      };
    }
    return {
      ok: false,
      colonyId,
      error: err instanceof Error ? err.message : 'Failed to update colony save index.',
    };
  }

  Object.assign(source,generation);
  return {
    ok: true,
    colonyId,
    bytes,
    ...(pruned ? { pruned: true } : {}),
    ...(archivedEvictedName ? { archivedEvictedName } : {}),
  };
}

function stableLegacyColonyId(baseId: string, state: GameState): string {
  if (state.colonyId && typeof state.colonyId === 'string' && state.colonyId.trim()) {
    return state.colonyId.trim();
  }
  const slug = (state.colonyName || 'colony')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return slug ? `${baseId}_${slug}` : baseId;
}

function migrateLegacySavesIfNeeded(storage: Storage): void {
  // 1. Migrate legacy `rimfront_colony_save_v2`
  const legacyV2Raw = safeGetItem(storage, LEGACY_SAVE_KEY);
  if (legacyV2Raw) {
    const parsed = parseAndValidateRaw(legacyV2Raw);
    if (parsed) {
      const targetId = stableLegacyColonyId('col_legacy_v2', parsed);
      parsed.colonyId = targetId;
      const result = writeColonySlotInternal(parsed, { preserveSavedAt: true, newOnly: true });
      if (result.ok) {
        // Verify written slot reads back cleanly before removing legacy key
        const verified = parseAndValidateRaw(safeGetItem(storage, slotPrimaryKey(targetId)));
        if (verified) {
          safeRemoveItem(storage, LEGACY_SAVE_KEY);
        }
      }
    }
  }

  // 2. Migrate any interim numeric slots (`rimfront_slot_v3_0..2`) into colonyId-keyed v3
  let migratedNumeric = false;
  for (let i = 0; i < 3; i++) {
    const oldKey = `${LEGACY_NUMERIC_SLOT_PREFIX}${i}`;
    const raw = safeGetItem(storage, oldKey);
    if (!raw) continue;
    const parsed = parseAndValidateRaw(raw);
    if (parsed) {
      const targetId = stableLegacyColonyId(`col_legacy_slot_${i}`, parsed);
      parsed.colonyId = targetId;
      const result = writeColonySlotInternal(parsed, { preserveSavedAt: true, newOnly: true });
      if (result.ok) {
        const verified = parseAndValidateRaw(safeGetItem(storage, slotPrimaryKey(targetId)));
        if (verified) {
          safeRemoveItem(storage, oldKey);
          migratedNumeric = true;
        }
      }
    }
  }
  if (migratedNumeric) {
    safeRemoveItem(storage, LEGACY_META_KEY);
    safeRemoveItem(storage, LEGACY_ACTIVE_SLOT_KEY);
  }
}

function storedIds(storage: Storage): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(COLONY_KEY_PREFIX)) continue;
    const id = key.slice(COLONY_KEY_PREFIX.length).replace(/_bak$/, '');
    if (id) ids.add(id);
  }
  return ids;
}

export function recoverOrphanedSlots(storage: Storage, knownIdsArg?: Set<string>): SaveSlotMeta[] {
  const discovered: SaveSlotMeta[] = [];
  if (typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return discovered;
  }

  const existingIndex = knownIdsArg ? null : readRawIndex(storage);
  const knownIds =
    knownIdsArg ?? new Set<string>((existingIndex ?? []).map((entry) => entry.colonyId));

  try {
    for (const colonyId of storedIds(storage)) {
      if (knownIds.has(colonyId)) continue;
      const primaryRaw = safeGetItem(storage, slotPrimaryKey(colonyId));
      const backupRaw = safeGetItem(storage, slotBackupKey(colonyId));
      const validPrimary = parseAndValidateRaw(primaryRaw);
      const state = validPrimary ?? parseAndValidateRaw(backupRaw);
      if (!state) continue;
      state.colonyId = state.colonyId || colonyId;
      const activeRaw = validPrimary ? primaryRaw! : backupRaw!;
      discovered.push(
        buildSlotMeta(state, colonyId, getByteLength(activeRaw), backupRaw !== null, false)
      );
    }
  } catch {
    // Some minimal mocks do not support key enumeration
  }

  // If called directly without caller-managed index merge, persist recovered slots automatically
  if (mayWriteSlots() && !knownIdsArg && discovered.length > 0 && existingIndex) {
    try {
      writeRawIndex(storage, [...existingIndex, ...discovered]);
    } catch {
      // non-fatal
    }
  }

  return discovered;
}

// ---------------------------------------------------------------------------
// Primary Multi-Slot Save / Load / Delete / Export / Import API
// ---------------------------------------------------------------------------

// pagehide can destroy a document before a lock request even runs. A tab can
// append a private checkpoint synchronously, never overwrite a shared slot.
// The next coordinated operation compares it to the head before promotion.
const pendingPrefix = 'rimfront_exit_v1_';
const pendingStates = new WeakMap<GameState,string>();

export function checkpointOnExit(state: GameState) {
  const storage = getStorage();
  if (!storage || !state.colonyId) return false;
  try {
    const head = peekSaveSlot(state.colonyId);
    if (!head || !sameSave(state,head)) return false;
    const id = pendingStates.get(state) ?? token();
    storage.setItem(pendingPrefix+id, JSON.stringify(buildCompactPayload(state,false)));
    pendingStates.set(state,id);
    return true;
  } catch {
    return false;
  }
}

function reconcileExits() {
  const storage = getStorage();
  if (!storage) return;
  const keys: string[] = [];
  for (let i=0;i<storage.length;i++) {
    const key = storage.key(i);
    if (key?.startsWith(pendingPrefix)) keys.push(key);
  }
  for (const key of keys) {
    const raw = storage.getItem(key);
    const state = parseAndValidateRaw(raw);
    if (!state?.colonyId) continue;
    const head = peekSaveSlot(state.colonyId);
    // Never resurrect a deleted slot or replay a stale pagehide over a newer
    // save. Only this transient checkpoint may be retired on a mismatch.
    if (head && sameSave(state,head)) {
      const result = writeColonySlotInternal(state,{nextToken:key.slice(pendingPrefix.length)});
      if (!result.ok && !result.conflict) continue;
    }
    if (storage.getItem(key) === raw) safeRemoveItem(storage,key);
  }
}

export function accessSaves<T>(operation: () => T): Promise<T> {
  return withSaveLock(() => {
    reconcileExits();
    return operation();
  });
}

// On a back-forward-cache restore another document may already have promoted
// this exact tab's exit checkpoint. Only its unique token allows reattachment.
export function currentSaveMatches(state: LoadedSaveState) {
  if (!state.colonyId) return false;
  const head = peekSaveSlot(state.colonyId);
  if (!head) return false;
  if (head.saveToken && head.saveToken === pendingStates.get(state)) {
    state.saveToken = head.saveToken;
    state.previousSaveToken = head.previousSaveToken;
    state.saveRevision = head.saveRevision;
    state.lastSavedAt = head.lastSavedAt;
    pendingStates.delete(state);
  }
  return sameSave(state,head) && matchesCommittedToken(state.colonyId,head.saveToken,head.previousSaveToken);
}

export function saveCopy(state: GameState) {
  const copy: LoadedSaveState = structuredClone(state);
  copy.colonyId = generateColonyId();
  copy.colonyName = state.colonyName+' (copy)';
  copy.saveRevision = 0;
  const result = saveNewColony(copy);
  return {result,copy};
}

export function exportCurrentProgress(state: GameState) {
  return JSON.stringify(buildCompactPayload(state,false));
}

export async function saveProgress(state: GameState, archiveEnding = false): Promise<SaveResult> {
  try {
    return await accessSaves(() => {
      const exiting = pendingStates.get(state);
      if (exiting) {
        if (!currentSaveMatches(state)) return conflict(state.colonyId ?? '');
        // visibilitychange and pagehide may arrive in either order. The
        // promoted checkpoint already committed this generation. Never
        // advance two generations within a single closing transaction.
        if ((state as LoadedSaveState).saveToken === exiting) return {ok:true,colonyId:state.colonyId!};
      }
      const result = saveGame(state);
      if (result.ok && archiveEnding) archiveColonyLegacy(state, state.victory ? 'escaped' : 'fallen');
      return result;
    });
  } catch {
    return {ok:false,colonyId:state.colonyId ?? '',error:'Saving unavailable. Check browser storage and try again.'};
  }
}

export function saveGame(state: GameState): SaveResult {
  return writeColonySlotInternal(state);
}

export function listSaveSlots(): SaveSlotMeta[] {
  const storage = getStorage();
  if (!storage) return [];

  if (mayWriteSlots()) migrateLegacySavesIfNeeded(storage);

  const indexEntries = readRawIndex(storage);
  const liveEntries: SaveSlotMeta[] = [];
  const knownIds = new Set<string>();
  let indexDirty = false;

  for (const entry of indexEntries) {
    if (knownIds.has(entry.colonyId)) {
      indexDirty = true;
      continue;
    }
    const hasPrimary = safeGetItem(storage, slotPrimaryKey(entry.colonyId)) !== null;
    const hasBackup = safeGetItem(storage, slotBackupKey(entry.colonyId)) !== null;
    if (!hasPrimary && !hasBackup) {
      indexDirty = true;
      continue;
    }
    knownIds.add(entry.colonyId);
    if (entry.hasBackup !== hasBackup) {
      indexDirty = true;
    }
    liveEntries.push({ ...entry, hasBackup });
  }

  // Self-heal if any valid v3 colony keys exist in storage without an index entry
  const recovered = recoverOrphanedSlots(storage, knownIds);
  if (recovered.length > 0) {
    liveEntries.push(...recovered);
    indexDirty = true;
  }

  const sorted = liveEntries.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));

  if (mayWriteSlots() && indexDirty) {
    try {
      writeRawIndex(storage, sorted);
    } catch {
      // non-fatal during read
    }
  }

  return sorted;
}

/** New starts and file imports have no authority to replace any existing slot. */
export function saveNewColony(state: GameState): SaveResult {
  listSaveSlots(); // Reconcile missing index entries and pending migrations first.
  return writeColonySlotInternal(state, { newOnly: true });
}

// Hold compressed card snapshots only as long as their cards are mounted.
// This lets a player fork the version they saw, even after its slot changes.
const displayedSaves = new WeakMap<LibrarySlot,string>();
export function displayedSave(slot:LibrarySlot): LoadedSaveState | undefined {
  const state = parseAndValidateRaw(displayedSaves.get(slot) ?? null);
  if (!state) return;
  state.colonyId = slot.colonyId;
  return state;
}

/** Read live metadata so a stale index or an older backup can't advertise the wrong day or objective. */
export function listColonyLibrary(): LibrarySlot[] {
  const storage = getStorage();
  if (!storage) return [];
  const index = new Map(listSaveSlots().map(slot => [slot.colonyId, slot]));
  const ids = new Set(index.keys());
  try {
    for (const id of storedIds(storage)) ids.add(id);
  } catch {
    // A restricted browser may still allow direct access to indexed slots.
  }
  const slots: LibrarySlot[] = [];
  for (const id of ids) {
    const cached = index.get(id);
    const state = peekSaveSlot(id);
    const pinned = cached?.pinned === true;
    const hasBackup = safeGetItem(storage, slotBackupKey(id)) !== null;
    if (state) {
      const fromBackup = !!state.recoveredFromBackup;
      const raw = safeGetItem(storage, fromBackup ? slotBackupKey(id) : slotPrimaryKey(id));
      const meta = buildSlotMeta(state, id, getByteLength(raw ?? ''), hasBackup, pinned);
      const status = state.victory ? 'escaped' : state.gameOver || meta.survivorsCount === 0 ? 'fallen' : 'active';
      const slot: LibrarySlot = { ...meta, status, fromBackup, savedAt: state.lastSavedAt || cached?.savedAt || 0 };
      if (raw) displayedSaves.set(slot,raw);
      slots.push(slot);
    } else {
      // Index data is untrusted in this branch. Keep only its human-readable label.
      slots.push({
        colonyId: id,
        colonyName: typeof cached?.colonyName === 'string' && cached.colonyName.trim()
          ? cached.colonyName : `Unreadable save ${slots.length + 1}`,
        status: 'unreadable', pinned, hasBackup, fromBackup: false,
        savedAt: Number.isFinite(cached?.savedAt) ? cached!.savedAt : 0,
        bytes: 0, saveRevision: 0, day: 0, hour: 0, survivorsCount: 0, injuredCount: 0,
        previewPawns: [], lastEvent: '', nextChallenge: '',
        biome: 'temperate', scenario: 'crashlanded', season: 'spring', directorId: 'vera',
      });
    }
  }
  return slots.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.savedAt - a.savedAt);
}

export function importColonyFile(raw: string, asCopy = false): SaveResult & { duplicate?: string } {
  const state = parseAndValidateRaw(raw);
  if (!state) return { ok: false, colonyId: '', error: 'Cannot read this save. Choose a valid RimFront JSON file.' };
  const slots = listColonyLibrary();
  if (slots.length >= MAX_SAVE_SLOTS) {
    return { ok: false, colonyId: '', error: 'All save slots are full. Export a colony and delete its slot first.' };
  }
  const existing = slots.find(slot => slot.colonyId === state.colonyId);
  if (existing && !asCopy) return { ok: false, colonyId: existing.colonyId, duplicate: existing.colonyName };
  if (!asCopy && state.colonyId && !matchesCommittedToken(state.colonyId)) {
    return {ok:false,colonyId:state.colonyId,duplicate:state.colonyName};
  }
  if (asCopy || state.colonyId?.endsWith('_bak')) {
    state.colonyId = generateColonyId();
    state.colonyName = `${state.colonyName} (copy)`;
  }
  return saveNewColony(state);
}

/** Recovery download preserves both strings, including malformed JSON. */
export function exportDamagedSlot(colonyId: string): string | null {
  const storage = getStorage();
  if (!storage || !colonyId) return null;
  const primary = safeGetItem(storage, slotPrimaryKey(colonyId));
  const backup = safeGetItem(storage, slotBackupKey(colonyId));
  return primary === null && backup === null ? null : JSON.stringify({ colonyId, primary, backup });
}

export function togglePinSaveSlot(colonyId: string): boolean {
  if (!mayWriteSlots()) return false;
  if (!colonyId || typeof colonyId !== 'string') return false;
  const storage = getStorage();
  if (!storage) return false;

  const slots = listSaveSlots();
  const target = slots.find((s) => s.colonyId === colonyId);
  if (!target) return false;

  const nextPinned = !Boolean(target.pinned);
  const updated = slots.map((s) =>
    s.colonyId === colonyId ? { ...s, pinned: nextPinned } : s
  );

  try {
    writeRawIndex(storage, updated);
  } catch {
    return Boolean(target.pinned);
  }

  return nextPinned;
}

// Opening the title screen must not replace an unreadable primary with its backup.
export function peekSaveSlot(colonyId: string): LoadedSaveState | null {
  return readSlot(colonyId, false);
}

export function loadSaveSlot(colonyId: string): LoadedSaveState | null {
  return readSlot(colonyId, true);
}

function readSlot(colonyId: string, repair: boolean): LoadedSaveState | null {
  if (!colonyId || typeof colonyId !== 'string') return null;
  const storage = getStorage();
  if (!storage) return null;

  const primaryKey = slotPrimaryKey(colonyId);
  const backupKey = slotBackupKey(colonyId);

  const primaryRaw = safeGetItem(storage,primaryKey);
  const backupRaw = safeGetItem(storage,backupKey);
  const head = bestSnapshot(primaryRaw,backupRaw);
  if (!head) return null;
  const recovered: LoadedSaveState = head.state;
  recovered.colonyId = colonyId;
  recovered.savedColonyId = colonyId;
  if (!head.backup) {
    if (repair && !matchesCommittedToken(colonyId,recovered.saveToken,recovered.previousSaveToken)) return null;
    delete recovered.recoveredFromBackup;
    return recovered;
  }

  if (head.backup) {
    recovered.recoveredFromBackup = true;
    if (!repair || !mayWriteSlots()) return recovered;
    if (!matchesCommittedToken(colonyId,recovered.saveToken,recovered.previousSaveToken,true)) return null;

    const alreadyNotified = recovered.alerts.some((a) => a.title === 'Colony Recovered from Backup');
    if (!alreadyNotified) {
      recovered.alerts.unshift({
        id: `backup_recover_${Date.now()}`,
        title: 'Colony Recovered from Backup',
        detail: 'Primary save data was corrupted and automatically restored from backup.',
        severity: 'warn',
        createdAt: recovered.gameTime || 0,
      });
    }

    // Attempt to heal the corrupted primary slot with the valid backup raw string
    if (backupRaw) {
      try {
        if (storage.getItem(primaryKey) === primaryRaw) {
          storage.setItem(primaryKey, backupRaw);
          recordCommit(colonyId,recovered.saveToken);
        }
      } catch {
        // non-fatal
      }
    }

    return recovered;
  }

  return null;
}

export function loadSaveGame(): LoadedSaveState | null {
  const storage = getStorage();
  if (!storage) return null;

  const slots = listSaveSlots();
  for (const slot of slots) {
    const loaded = loadSaveSlot(slot.colonyId);
    if (loaded) return loaded;
  }

  // Fallback: if legacy v2 could not be migrated (e.g. storage full), still allow loading it directly
  const legacyDirect = parseAndValidateRaw(safeGetItem(storage, LEGACY_SAVE_KEY));
  if (legacyDirect) {
    legacyDirect.colonyId = stableLegacyColonyId('col_legacy_v2', legacyDirect);
    return legacyDirect;
  }

  return null;
}

export function hasSaveGame(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  if (listSaveSlots().length > 0) return true;
  return parseAndValidateRaw(safeGetItem(storage, LEGACY_SAVE_KEY)) !== null;
}

export function deleteSaveSlot(colonyId: string, options?: { verifyArchive: boolean }): boolean {
  if (!mayWriteSlots()) return false;
  if (!colonyId || typeof colonyId !== 'string') return false;
  const storage = getStorage();
  if (!storage) return false;

  const primaryKey = slotPrimaryKey(colonyId);
  const backupKey = slotBackupKey(colonyId);
  const primaryRaw = safeGetItem(storage, primaryKey);
  const backupRaw = safeGetItem(storage, backupKey);
  const existed =
    primaryRaw !== null ||
    backupRaw !== null ||
    readRawIndex(storage).some((m) => m.colonyId === colonyId);

  // Auto-archive to Colony Legacy BEFORE removing slot keys so no colony's story is lost
  const current = bestSnapshot(primaryRaw,backupRaw);
  const existingState: LoadedSaveState | undefined = current?.state;
  if (existingState && !matchesCommittedToken(colonyId,existingState.saveToken,existingState.previousSaveToken,current?.backup)) return false;
  if (existingState) {
    existingState.colonyId = colonyId;
    const survivedDays =
      typeof existingState.day === 'number' && Number.isFinite(existingState.day)
        ? existingState.day
        : 0;
    const legacy = loadPlayerLegacy();
    const alreadyArchived = legacy.archives.some((a) => a.colonyId === colonyId);
    if (survivedDays >= 1 && !alreadyArchived) {
      const ending: LegacyEndingType = existingState.victory
        ? 'escaped'
        : existingState.gameOver
          ? 'fallen'
          : 'abandoned';
      archiveColonyLegacy(
        existingState,
        ending,
        'Archived to Colony Legacy when save slot was cleared.'
      );
      if (options?.verifyArchive && !loadPlayerLegacy().archives.some(a => a.colonyId === colonyId)) return false;
    }
  }

  safeRemoveItem(storage, primaryKey);
  safeRemoveItem(storage, backupKey);
  if (safeGetItem(storage,primaryKey)===null) recordCommit(colonyId);

  const remaining = readRawIndex(storage).filter((m) => m.colonyId !== colonyId);
  try {
    writeRawIndex(storage, remaining);
  } catch {
    // ignore
  }

  return existed && safeGetItem(storage, primaryKey) === null && safeGetItem(storage, backupKey) === null;
}

/**
 * Safe clear helper:
 * - When `colonyId` is provided, deletes ONLY that specific slot (+ its backup).
 * - When omitted, ONLY cleans up the deprecated legacy v2 key and NEVER wipes v3 slots!
 */
export function clearSaveGame(colonyId?: string): void {
  if (!mayWriteSlots()) return;
  const storage = getStorage();
  if (!storage) return;

  if (typeof colonyId === 'string' && colonyId.trim().length > 0) {
    deleteSaveSlot(colonyId.trim());
    return;
  }

  safeRemoveItem(storage, LEGACY_SAVE_KEY);
}

export function exportSaveJson(colonyId?: string): string | null {
  const storage = getStorage();
  if (!storage) return null;

  const slots = listSaveSlots();
  const targetId = colonyId || slots[0]?.colonyId;
  if (!targetId) return null;

  return bestSnapshot(safeGetItem(storage,slotPrimaryKey(targetId)),
    safeGetItem(storage,slotBackupKey(targetId)))?.raw ?? null;
}

export function importSaveJson(raw: string): SaveResult {
  const result = importColonyFile(raw);
  return result.duplicate ? conflict(result.colonyId) : result;
}

// ---------------------------------------------------------------------------
// Echo Colonies Persistence
// ---------------------------------------------------------------------------

export function loadEchoColonies(): EchoColonyRecord[] {
  const storage = getStorage();
  if (!storage) return [];

  const raw = safeGetItem(storage, ECHO_COLONIES_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is EchoColonyRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as EchoColonyRecord).id === 'string' &&
        typeof (item as EchoColonyRecord).name === 'string'
    );
  } catch {
    return [];
  }
}

export function saveEchoColony(record: EchoColonyRecord): EchoColonyRecord[] {
  const existing = loadEchoColonies();
  const next = [record, ...existing.filter((e) => e.id !== record.id)].slice(0, MAX_ECHO_COLONIES);

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(ECHO_COLONIES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota failures for optional echo record
    }
  }
  return next;
}

// ---------------------------------------------------------------------------
// Player Profile & Colony Legacy Persistence
// ---------------------------------------------------------------------------

function createDefaultPlayerLegacy(): PlayerLegacyProfile {
  return {
    playerName: 'Commander',
    emblem: 'compass',
    totalColonies: 0,
    totalDaysSurvived: 0,
    longestRunDays: 0,
    peakPopulation: 0,
    totalRescued: 0,
    totalRaidsDefeated: 0,
    biomesPlayed: [],
    techsDiscovered: [],
    endingsAchieved: [],
    archives: [],
  };
}

function persistPlayerLegacy(profile: PlayerLegacyProfile): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const { damaged, ...clean } = profile;
    if (damaged) {
      // Explicit edits or end-of-run archives must not discard damaged records.
      const raw = storage.getItem(PLAYER_LEGACY_KEY);
      const backup = storage.getItem(PLAYER_LEGACY_KEY + '_bak');
      if (raw === null || (backup !== null && backup !== raw)) return;
      storage.setItem(PLAYER_LEGACY_KEY + '_bak', raw);
    }
    storage.setItem(PLAYER_LEGACY_KEY, JSON.stringify(clean));
  } catch {
    // non-fatal
  }
}

function readableArchive(record: ColonyLegacyArchive): boolean {
  return !!record && typeof record.colonyId === 'string' && typeof record.colonyName === 'string' &&
    ['active', 'fallen', 'escaped', 'abandoned'].includes(record.ending) &&
    typeof record.biome === 'string' && (record.epitaph == null || typeof record.epitaph === 'string') &&
    [record.daysSurvived, record.survivorsCount, record.peakPopulation, record.rescuedCount,
      record.raidsDefeated].every(Number.isFinite) && Array.isArray(record.techsUnlocked) &&
    (record.memorials == null || (Array.isArray(record.memorials) && record.memorials.every(m =>
      !!m && typeof m.name === 'string' && Number.isFinite(m.diedDay) &&
      typeof (m.epitaph || m.causeOfDeath || '') === 'string')));
}

export function loadPlayerLegacy(): PlayerLegacyProfile {
  const defaults = createDefaultPlayerLegacy();
  const storage = getStorage();
  if (!storage) return defaults;

  const raw = safeGetItem(storage, PLAYER_LEGACY_KEY);
  if (raw === null) return defaults;

  try {
    const parsed = JSON.parse(raw) as Partial<PlayerLegacyProfile>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...defaults, damaged: true };
    const archives = Array.isArray(parsed.archives) ? parsed.archives.filter(readableArchive) : [];
    const damaged = parsed.archives != null &&
      (!Array.isArray(parsed.archives) || parsed.archives.length !== archives.length);
    return {
      ...(damaged && { damaged: true }),
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim()
          ? parsed.playerName.trim()
          : defaults.playerName,
      emblem:
        typeof parsed.emblem === 'string' && parsed.emblem.trim()
          ? parsed.emblem.trim()
          : defaults.emblem,
      totalColonies:
        typeof parsed.totalColonies === 'number' && Number.isFinite(parsed.totalColonies)
          ? parsed.totalColonies
          : 0,
      totalDaysSurvived:
        typeof parsed.totalDaysSurvived === 'number' && Number.isFinite(parsed.totalDaysSurvived)
          ? parsed.totalDaysSurvived
          : 0,
      longestRunDays:
        typeof parsed.longestRunDays === 'number' && Number.isFinite(parsed.longestRunDays)
          ? parsed.longestRunDays
          : 0,
      peakPopulation:
        typeof parsed.peakPopulation === 'number' && Number.isFinite(parsed.peakPopulation)
          ? parsed.peakPopulation
          : 0,
      totalRescued:
        typeof parsed.totalRescued === 'number' && Number.isFinite(parsed.totalRescued)
          ? parsed.totalRescued
          : 0,
      totalRaidsDefeated:
        typeof parsed.totalRaidsDefeated === 'number' && Number.isFinite(parsed.totalRaidsDefeated)
          ? parsed.totalRaidsDefeated
          : 0,
      biomesPlayed: Array.isArray(parsed.biomesPlayed) ? [...parsed.biomesPlayed] : [],
      techsDiscovered: Array.isArray(parsed.techsDiscovered) ? [...parsed.techsDiscovered] : [],
      endingsAchieved: Array.isArray(parsed.endingsAchieved) ? parsed.endingsAchieved.filter(e => typeof e === 'string') : [],
      archives,
    };
  } catch {
    return { ...defaults, damaged: true };
  }
}

export function updatePlayerProfile(
  patch: Partial<Pick<PlayerLegacyProfile, 'playerName' | 'emblem'>>
): PlayerLegacyProfile {
  const current = loadPlayerLegacy();
  const next: PlayerLegacyProfile = {
    ...current,
    playerName:
      typeof patch.playerName === 'string' && patch.playerName.trim()
        ? patch.playerName.trim().slice(0, 32)
        : current.playerName,
    emblem:
      typeof patch.emblem === 'string' && patch.emblem.trim()
        ? patch.emblem.trim().slice(0, 32)
        : current.emblem,
  };
  persistPlayerLegacy(next);
  return next;
}

export function archiveColonyLegacy(
  state: GameState,
  ending?: LegacyEndingType,
  epitaph?: string
): PlayerLegacyProfile {
  const current = loadPlayerLegacy();
  const colonyId =
    state.colonyId && state.colonyId.trim() ? state.colonyId.trim() : generateColonyId();
  if (!state.colonyId) state.colonyId = colonyId;

  const resolvedEnding: LegacyEndingType =
    ending ?? (state.victory ? 'escaped' : state.gameOver ? 'fallen' : 'active');

  const colonyPawns = state.pawns.filter((p) => p.faction === 'colony');
  const livingColonists = colonyPawns.filter((p) => !p.dead);
  const survivorsCount = livingColonists.length;
  const peakPopulation = Math.max(survivorsCount, colonyPawns.length);
  const daysSurvived = Math.max(1, Math.floor(state.day || 1));
  const raidsDefeated = Math.max(0, state.raidsDefeated || 0);
  const rescuedCount = colonyPawns.reduce(
    (sum, p) => sum + (p.lifeStats?.alliesRescued ?? (p.owedLifeTo ? 1 : 0)),
    0
  );

  const techsUnlocked: TechId[] = ALL_TECH_IDS.filter((id) => Boolean(state.research?.unlocked?.[id]));
  const memorials =
    Array.isArray(state.memorials) && state.memorials.length > 0
      ? state.memorials.slice(0, 16).map((m) => ({ ...m }))
      : undefined;

  const prev = current.archives.find((a) => a.colonyId === colonyId);

  const archive: ColonyLegacyArchive = {
    colonyId,
    colonyName: state.colonyName || 'New Horizon',
    biome: state.biome || 'temperate',
    scenario: state.scenario || 'crashlanded',
    directorId: state.directorId || state.directorState?.directorId || 'vera',
    daysSurvived,
    peakPopulation,
    survivorsCount,
    raidsDefeated,
    rescuedCount,
    techsUnlocked,
    ending: resolvedEnding,
    archivedAt: Date.now(),
    ...(epitaph ? { epitaph } : prev?.epitaph ? { epitaph: prev.epitaph } : {}),
    ...(memorials ? { memorials } : prev?.memorials ? { memorials: prev.memorials } : {}),
  };

  const nextArchives = [archive, ...current.archives.filter((a) => a.colonyId !== colonyId)].slice(
    0,
    MAX_LEGACY_ARCHIVES
  );

  const biomesSet = new Set<BiomeType>(current.biomesPlayed);
  biomesSet.add(archive.biome);

  const techsSet = new Set<TechId>(current.techsDiscovered);
  for (const t of techsUnlocked) techsSet.add(t);

  const endingsSet = new Set<string>(current.endingsAchieved);
  if (resolvedEnding !== 'active') {
    endingsSet.add(resolvedEnding);
  }

  const next: PlayerLegacyProfile = {
    ...current,
    totalColonies: prev ? current.totalColonies : current.totalColonies + 1,
    totalDaysSurvived:
      current.totalDaysSurvived + Math.max(0, daysSurvived - (prev ? prev.daysSurvived : 0)),
    longestRunDays: Math.max(current.longestRunDays, daysSurvived),
    peakPopulation: Math.max(current.peakPopulation, peakPopulation),
    totalRescued:
      current.totalRescued + Math.max(0, rescuedCount - (prev ? prev.rescuedCount : 0)),
    totalRaidsDefeated:
      current.totalRaidsDefeated + Math.max(0, raidsDefeated - (prev ? prev.raidsDefeated : 0)),
    biomesPlayed: Array.from(biomesSet),
    techsDiscovered: Array.from(techsSet),
    endingsAchieved: Array.from(endingsSet),
    archives: nextArchives,
  };

  persistPlayerLegacy(next);
  return next;
}

// ---------------------------------------------------------------------------
// Backwards-Compatible Wrappers for Legacy Callers
// ---------------------------------------------------------------------------

export function serializeGameState(state: GameState, aggressivePrune = false): string {
  const payload = JSON.stringify(buildCompactPayload(state, aggressivePrune));
  if (!aggressivePrune && payload.length > 100 * 1024) {
    return JSON.stringify(buildCompactPayload(state, true));
  }
  return payload;
}

export function deserializeGameState(raw: string): LoadedSaveState | null {
  return parseAndValidateRaw(raw);
}

export function loadGame(colonyId?: string): LoadedSaveState | null {
  return typeof colonyId === 'string' && colonyId.trim().length > 0
    ? loadSaveSlot(colonyId.trim())
    : loadSaveGame();
}

export function saveGameState(state: GameState, _slot?: number): boolean {
  return saveGame(state).ok;
}

export function loadGameState(_slot?: number): LoadedSaveState | null {
  return loadSaveGame();
}

export function getActiveSaveSlot(): number {
  return 0;
}

export function setActiveSaveSlot(_slot: number): void {
  // Multi-slot storage is now keyed by unique colonyId
}
