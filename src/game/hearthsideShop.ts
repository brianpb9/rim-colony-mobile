import type { GameState, Pawn } from './types';

export const HEARTHSIDE_PACK_ID = 'hearthside_pack_v1' as const;
export const HEARTHSIDE_STORAGE_KEY = 'rimfront_hearthside_cosmetics_v1' as const;
export const HEARTHSIDE_OWNERSHIP_BACKUP_KEY = 'rimfront_hearthside_ownership_v1' as const;
export const DEFAULT_HEARTHSIDE_TRIAL_MS = 15 * 60 * 1000; // 15 minutes local preview
export const RECENT_DEATH_BLOCK_WINDOW_DAYS = 2;
export const INJURY_HP_THRESHOLD_RATIO = 0.85;
export const STARVATION_FOOD_THRESHOLD = 20;
export const MAX_CROSS_DEVICE_SAVE_BYTES = 120 * 1024; // 120 KB QR/JSON save transfer budget

export const HEARTHSIDE_DISCLOSURE =
  'Cosmetic only · Zero gameplay or combat advantage · No live billing enabled' as const;

export type HearthsideThemeId =
  | 'amber_lanterns'
  | 'carved_cedar_trim'
  | 'woven_hearth_rugs'
  | 'frontier_crest_banners';

export type HearthsideCategory = 'lighting' | 'trim' | 'textile' | 'banner';

export interface HearthsideCosmeticTheme {
  readonly id: HearthsideThemeId;
  readonly name: string;
  readonly category: HearthsideCategory;
  readonly description: string;
  readonly accentHex: string;
  readonly secondaryHex: string;
  readonly glowHex: string;
  readonly targetStructures: readonly string[];
  readonly combatBonus: 0;
  readonly survivalBonus: 0;
  readonly resourceBonus: 0;
}

export interface HearthsideCosmeticPack {
  readonly id: typeof HEARTHSIDE_PACK_ID;
  readonly name: string;
  readonly tagline: string;
  readonly disclosure: typeof HEARTHSIDE_DISCLOSURE;
  readonly billingEnabled: false;
  readonly trialDurationMs: number;
  readonly combatBonus: 0;
  readonly survivalBonus: 0;
  readonly resourceBonus: 0;
  readonly themes: readonly HearthsideCosmeticTheme[];
}

const HEARTHSIDE_THEMES_FROZEN: readonly HearthsideCosmeticTheme[] = Object.freeze([
  Object.freeze({
    id: 'amber_lanterns',
    name: 'Amber Lanterns',
    category: 'lighting',
    description: 'Hand-spun brass lanterns that cast a warm amber glow along camp walkways and doorways.',
    accentHex: '#E8A849',
    secondaryHex: '#6E421B',
    glowHex: '#FFD88A',
    targetStructures: Object.freeze(['torch', 'lamp', 'campfire']),
    combatBonus: 0,
    survivalBonus: 0,
    resourceBonus: 0,
  }),
  Object.freeze({
    id: 'carved_cedar_trim',
    name: 'Carved Cedar Trim',
    category: 'trim',
    description: 'Notched cedar gables, beveled doorframes, and warm joinery accents for timber cabins.',
    accentHex: '#B86A3A',
    secondaryHex: '#4E2A16',
    glowHex: '#E5A97C',
    targetStructures: Object.freeze(['wood_wall', 'door', 'bed']),
    combatBonus: 0,
    survivalBonus: 0,
    resourceBonus: 0,
  }),
  Object.freeze({
    id: 'woven_hearth_rugs',
    name: 'Woven Hearth Rugs',
    category: 'textile',
    description: 'Loom-woven wool runners and braided hearth mats tailored for dining halls and dorms.',
    accentHex: '#C2593F',
    secondaryHex: '#2E4A4B',
    glowHex: '#F0B693',
    targetStructures: Object.freeze(['wood_floor', 'table', 'bed']),
    combatBonus: 0,
    survivalBonus: 0,
    resourceBonus: 0,
  }),
  Object.freeze({
    id: 'frontier_crest_banners',
    name: 'Frontier Crest Banners',
    category: 'banner',
    description: 'Stitched linen pennants and settlement wall crests marking shared halls and workshops.',
    accentHex: '#3E8E7E',
    secondaryHex: '#D8A24A',
    glowHex: '#93D6C6',
    targetStructures: Object.freeze(['wood_wall', 'stone_wall', 'table']),
    combatBonus: 0,
    survivalBonus: 0,
    resourceBonus: 0,
  }),
]);

export const HEARTHSIDE_COSMETIC_PACK: HearthsideCosmeticPack = Object.freeze({
  id: HEARTHSIDE_PACK_ID,
  name: 'Hearthside Decor Pack',
  tagline: 'Warm visual craftsmanship for peaceful frontier settlements.',
  disclosure: HEARTHSIDE_DISCLOSURE,
  billingEnabled: false,
  trialDurationMs: DEFAULT_HEARTHSIDE_TRIAL_MS,
  combatBonus: 0,
  survivalBonus: 0,
  resourceBonus: 0,
  themes: HEARTHSIDE_THEMES_FROZEN,
});

const VALID_THEME_ID_SET = new Set<string>(HEARTHSIDE_THEMES_FROZEN.map((theme) => theme.id));

export function isHearthsideThemeId(value: unknown): value is HearthsideThemeId {
  return typeof value === 'string' && VALID_THEME_ID_SET.has(value);
}

export function getHearthsideThemeById(themeId: HearthsideThemeId | null | undefined): HearthsideCosmeticTheme | null {
  if (!themeId) return null;
  return HEARTHSIDE_COSMETIC_PACK.themes.find((t) => t.id === themeId) ?? null;
}

export function verifyHearthsideZeroAdvantage(pack: {
  billingEnabled?: unknown;
  combatBonus?: unknown;
  survivalBonus?: unknown;
  resourceBonus?: unknown;
  themes?: ReadonlyArray<{
    id?: unknown;
    combatBonus?: unknown;
    survivalBonus?: unknown;
    resourceBonus?: unknown;
  }>;
} = HEARTHSIDE_COSMETIC_PACK): { ok: boolean; violations: string[] } {
  const violations: string[] = [];
  if (pack.billingEnabled !== false) {
    violations.push('Live billing must remain disabled (billingEnabled === false).');
  }
  if (pack.combatBonus !== 0) violations.push('Pack combatBonus must be strictly 0.');
  if (pack.survivalBonus !== 0) violations.push('Pack survivalBonus must be strictly 0.');
  if (pack.resourceBonus !== 0) violations.push('Pack resourceBonus must be strictly 0.');
  if (!Array.isArray(pack.themes) || pack.themes.length === 0) {
    violations.push('Pack must define visual-only cosmetic themes.');
  } else {
    for (const theme of pack.themes) {
      const label = typeof theme.id === 'string' ? theme.id : 'unknown';
      if (theme.combatBonus !== 0) violations.push(`Theme ${label} combatBonus must be strictly 0.`);
      if (theme.survivalBonus !== 0) violations.push(`Theme ${label} survivalBonus must be strictly 0.`);
      if (theme.resourceBonus !== 0) violations.push(`Theme ${label} resourceBonus must be strictly 0.`);
    }
  }
  return { ok: violations.length === 0, violations };
}

// ---------------------------------------------------------------------------
// Ethical Offer Guard
// ---------------------------------------------------------------------------

export type HearthsideBlockReason =
  | 'colony_lost'
  | 'colonist_injured'
  | 'colonist_bleeding'
  | 'colonist_downed'
  | 'colonist_recently_died'
  | 'raid_active'
  | 'fire_active'
  | 'starvation_crisis';

export interface HearthsideOfferGuardResult {
  allowed: boolean;
  blockedReasons: HearthsideBlockReason[];
}

const BLOCK_REASON_LABELS: Record<HearthsideBlockReason, string> = {
  colony_lost: 'Colony has fallen',
  colonist_injured: 'A colonist is injured',
  colonist_bleeding: 'A colonist is bleeding',
  colonist_downed: 'A colonist is downed',
  colonist_recently_died: 'The colony recently lost a resident',
  raid_active: 'A raid or siege is active',
  fire_active: 'An active fire threatens camp',
  starvation_crisis: 'The colony is facing a food shortage',
};

export function formatHearthsideBlockReason(reason: string): string {
  if (reason in BLOCK_REASON_LABELS) {
    return BLOCK_REASON_LABELS[reason as HearthsideBlockReason];
  }
  return 'The colony needs immediate care';
}

function isPawnBleeding(pawn: Pawn): boolean {
  if ((pawn.bleeding ?? 0) > 0) return true;
  if (pawn.bodyParts) {
    for (const part of Object.values(pawn.bodyParts)) {
      if (part && (part.bleeding ?? 0) > 0) return true;
    }
  }
  return false;
}

function isPawnInjured(pawn: Pawn): boolean {
  const maxHp = Number.isFinite(pawn.maxHp) && pawn.maxHp > 0 ? pawn.maxHp : 100;
  const hp = Number.isFinite(pawn.hp) ? pawn.hp : 0;
  return hp < maxHp * INJURY_HP_THRESHOLD_RATIO;
}

function hasActiveFireOnMap(state: GameState): boolean {
  if (!Array.isArray(state.tiles)) return false;
  for (const row of state.tiles) {
    if (!Array.isArray(row)) continue;
    for (const tile of row) {
      if (tile && (tile.fire ?? 0) > 0) return true;
    }
  }
  return false;
}

/**
 * Ethical offer guard required by VISI.md:
 * Never offer cosmetic packs when any colonist is injured, bleeding, downed, or recently died,
 * when a raid/fire/starvation crisis is active, or when the colony is lost.
 */
export function canOfferHearthside(state: GameState | null | undefined): HearthsideOfferGuardResult {
  if (!state) {
    return { allowed: false, blockedReasons: ['colony_lost'] };
  }

  const reasons = new Set<HearthsideBlockReason>();
  const pawns = Array.isArray(state.pawns) ? state.pawns : [];
  const colonyPawns = pawns.filter((p) => p && p.faction === 'colony');
  const livingColonists = colonyPawns.filter((p) => !p.dead);
  const deadColonistsOnMap = colonyPawns.filter((p) => p.dead);

  // 1. Colony lost / game over
  if (state.gameOver || state.pauseReason === 'gameover' || livingColonists.length === 0) {
    reasons.add('colony_lost');
  }

  // 2. Colonist injury, bleeding, downed, mourning, firefight, starvation
  for (const pawn of livingColonists) {
    if (isPawnInjured(pawn)) {
      reasons.add('colonist_injured');
    }
    if (isPawnBleeding(pawn)) {
      reasons.add('colonist_bleeding');
    }
    if (pawn.downed) {
      reasons.add('colonist_downed');
    }
    if (pawn.mourning && pawn.mourning.until > state.gameTime) {
      reasons.add('colonist_recently_died');
    }
    if (pawn.job?.type === 'firefight') {
      reasons.add('fire_active');
    }
    if (Number.isFinite(pawn.food) && pawn.food < STARVATION_FOOD_THRESHOLD) {
      reasons.add('starvation_crisis');
    }
  }

  // 3. Recent colonist death (corpse on map or recent memorial)
  if (deadColonistsOnMap.length > 0) {
    reasons.add('colonist_recently_died');
  }
  if (Array.isArray(state.memorials) && state.memorials.length > 0) {
    const currentDay = Number.isFinite(state.day) ? state.day : 1;
    for (const memorial of state.memorials) {
      if (
        memorial &&
        Number.isFinite(memorial.diedDay) &&
        currentDay - memorial.diedDay <= RECENT_DEATH_BLOCK_WINDOW_DAYS &&
        memorial.diedDay <= currentDay
      ) {
        reasons.add('colonist_recently_died');
        break;
      }
    }
  }

  // 4. Active raid crisis
  const activeRaider = pawns.some((p) => p && p.faction === 'raider' && !p.dead && !p.fleeing);
  if (
    activeRaider ||
    state.pauseReason === 'raid' ||
    Boolean(state.pendingRaidNegotiation) ||
    Boolean(state.shipLaunch?.active)
  ) {
    reasons.add('raid_active');
  }

  // 5. Active fire crisis
  if (hasActiveFireOnMap(state)) {
    reasons.add('fire_active');
  }

  // 6. Colony-wide starvation crisis (empty food stock)
  const meals = Number.isFinite(state.resources?.meal) ? state.resources.meal : 0;
  const rawFood = Number.isFinite(state.resources?.raw_food) ? state.resources.raw_food : 0;
  if (meals <= 0 && rawFood <= 0) {
    reasons.add('starvation_crisis');
  }

  const blockedReasons = Array.from(reasons);
  return {
    allowed: blockedReasons.length === 0,
    blockedReasons,
  };
}

// ---------------------------------------------------------------------------
// Try-Before-Buy & Local Ownership Restore State (Zero Live Billing)
// ---------------------------------------------------------------------------

export interface HearthsideTrialState {
  active: boolean;
  themeId: HearthsideThemeId | null;
  startedAt: number | null;
  expiresAt: number | null;
  previousThemeId: HearthsideThemeId | null;
}

export interface HearthsideOwnershipRecord {
  packId: typeof HEARTHSIDE_PACK_ID;
  ownedThemeIds: HearthsideThemeId[];
  restoredAt: number | null;
  source: 'none' | 'local_receipt' | 'restored_backup';
  receiptToken?: string;
}

export interface HearthsidePersistedState {
  version: 1;
  activeThemeId: HearthsideThemeId | null;
  trial: HearthsideTrialState;
  ownership: HearthsideOwnershipRecord;
}

export interface HearthsideActiveVisuals {
  activeThemeId: HearthsideThemeId | null;
  theme: HearthsideCosmeticTheme | null;
  mode: 'none' | 'trial' | 'owned';
  trialRemainingMs: number;
  ownedThemeIds: HearthsideThemeId[];
  accentHex: string | null;
  secondaryHex: string | null;
  glowHex: string | null;
  targetStructures: readonly string[];
  combatBonus: 0;
  survivalBonus: 0;
  resourceBonus: 0;
}

export interface HearthsideActionResult {
  ok: boolean;
  reason?: string;
  blockedReasons?: HearthsideBlockReason[];
  visuals: HearthsideActiveVisuals;
  state: HearthsidePersistedState;
}

export interface HearthsideRestoreBackupInput {
  packId?: string;
  ownedThemeIds?: readonly string[];
  receiptToken?: string;
}

export interface HearthsideRestoreResult extends HearthsideActionResult {
  restored: boolean;
  ownedThemeIds: HearthsideThemeId[];
  message: string;
}

type StateWithHearthside = GameState & {
  hearthside?: HearthsidePersistedState;
};

function createEmptyHearthsideState(): HearthsidePersistedState {
  return {
    version: 1,
    activeThemeId: null,
    trial: {
      active: false,
      themeId: null,
      startedAt: null,
      expiresAt: null,
      previousThemeId: null,
    },
    ownership: {
      packId: HEARTHSIDE_PACK_ID,
      ownedThemeIds: [],
      restoredAt: null,
      source: 'none',
    },
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // ignore storage restrictions
  }
  return null;
}

function sanitizeThemeList(raw: unknown): HearthsideThemeId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<HearthsideThemeId>();
  for (const item of raw) {
    if (isHearthsideThemeId(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

function sanitizeHearthsideState(raw: unknown): HearthsidePersistedState {
  const base = createEmptyHearthsideState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;

  const activeThemeId = isHearthsideThemeId(obj.activeThemeId) ? obj.activeThemeId : null;

  const rawTrial = obj.trial && typeof obj.trial === 'object' ? (obj.trial as Record<string, unknown>) : null;
  const trialThemeId = rawTrial && isHearthsideThemeId(rawTrial.themeId) ? rawTrial.themeId : null;
  const trialStartedAt = rawTrial && typeof rawTrial.startedAt === 'number' && Number.isFinite(rawTrial.startedAt)
    ? rawTrial.startedAt
    : null;
  const trialExpiresAt = rawTrial && typeof rawTrial.expiresAt === 'number' && Number.isFinite(rawTrial.expiresAt)
    ? rawTrial.expiresAt
    : null;
  const trialPreviousThemeId = rawTrial && isHearthsideThemeId(rawTrial.previousThemeId)
    ? rawTrial.previousThemeId
    : null;
  const trialActive = Boolean(rawTrial?.active) && trialThemeId !== null;

  const rawOwnership =
    obj.ownership && typeof obj.ownership === 'object' ? (obj.ownership as Record<string, unknown>) : null;
  const ownedThemeIds = rawOwnership ? sanitizeThemeList(rawOwnership.ownedThemeIds) : [];
  const restoredAt =
    rawOwnership && typeof rawOwnership.restoredAt === 'number' && Number.isFinite(rawOwnership.restoredAt)
      ? rawOwnership.restoredAt
      : null;
  const rawSource = rawOwnership?.source;
  const source: HearthsideOwnershipRecord['source'] =
    rawSource === 'local_receipt' || rawSource === 'restored_backup' ? rawSource : ownedThemeIds.length > 0 ? 'local_receipt' : 'none';
  const receiptToken =
    rawOwnership && typeof rawOwnership.receiptToken === 'string' && rawOwnership.receiptToken.trim().length > 0
      ? rawOwnership.receiptToken.trim().slice(0, 64)
      : undefined;

  return {
    version: 1,
    activeThemeId,
    trial: {
      active: trialActive,
      themeId: trialActive ? trialThemeId : null,
      startedAt: trialActive ? trialStartedAt : null,
      expiresAt: trialActive ? trialExpiresAt : null,
      previousThemeId: trialActive ? trialPreviousThemeId : null,
    },
    ownership: {
      packId: HEARTHSIDE_PACK_ID,
      ownedThemeIds,
      restoredAt,
      source,
      ...(receiptToken ? { receiptToken } : {}),
    },
  };
}

function readStoredHearthsideState(): HearthsidePersistedState {
  const storage = getSafeStorage();
  if (!storage) return createEmptyHearthsideState();
  try {
    const raw = storage.getItem(HEARTHSIDE_STORAGE_KEY);
    if (!raw) return createEmptyHearthsideState();
    return sanitizeHearthsideState(JSON.parse(raw));
  } catch {
    return createEmptyHearthsideState();
  }
}

function writeStoredHearthsideState(next: HearthsidePersistedState): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(HEARTHSIDE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // non-fatal under QuotaExceededError or private browsing
  }
}

function writeOwnershipBackupRecord(record: HearthsideOwnershipRecord): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(
      HEARTHSIDE_OWNERSHIP_BACKUP_KEY,
      JSON.stringify({
        packId: HEARTHSIDE_PACK_ID,
        ownedThemeIds: record.ownedThemeIds,
        restoredAt: record.restoredAt,
        source: record.source,
        ...(record.receiptToken ? { receiptToken: record.receiptToken } : {}),
      })
    );
  } catch {
    // non-fatal
  }
}

function readOwnershipBackupRecord(): HearthsideRestoreBackupInput | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(HEARTHSIDE_OWNERSHIP_BACKUP_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as HearthsideRestoreBackupInput;
  } catch {
    return null;
  }
}

function readEffectiveState(gameState?: GameState): HearthsidePersistedState {
  const fromGame = gameState ? (gameState as StateWithHearthside).hearthside : undefined;
  if (fromGame !== undefined) {
    return sanitizeHearthsideState(fromGame);
  }
  return readStoredHearthsideState();
}

function persistEffectiveState(next: HearthsidePersistedState, gameState?: GameState): HearthsidePersistedState {
  const clean = sanitizeHearthsideState(next);
  if (gameState) {
    (gameState as StateWithHearthside).hearthside = clean;
  }
  writeStoredHearthsideState(clean);
  if (clean.ownership.ownedThemeIds.length > 0) {
    writeOwnershipBackupRecord(clean.ownership);
  }
  return clean;
}

function computeVisuals(hs: HearthsidePersistedState, nowMs: number): HearthsideActiveVisuals {
  const owned = hs.ownership.ownedThemeIds;
  const trialValid =
    hs.trial.active &&
    hs.trial.themeId !== null &&
    (hs.trial.expiresAt === null || nowMs < hs.trial.expiresAt);

  let effectiveThemeId: HearthsideThemeId | null = null;
  let mode: 'none' | 'trial' | 'owned' = 'none';

  if (hs.activeThemeId && owned.includes(hs.activeThemeId)) {
    effectiveThemeId = hs.activeThemeId;
    mode = 'owned';
  } else if (trialValid && hs.trial.themeId) {
    effectiveThemeId = hs.activeThemeId ?? hs.trial.themeId;
    if (effectiveThemeId && !owned.includes(effectiveThemeId)) {
      mode = 'trial';
    } else if (effectiveThemeId) {
      mode = 'owned';
    }
  } else if (hs.trial.active && !trialValid) {
    // Trial expired: cleanly revert to previous owned theme if any
    if (hs.trial.previousThemeId && owned.includes(hs.trial.previousThemeId)) {
      effectiveThemeId = hs.trial.previousThemeId;
      mode = 'owned';
    }
  }

  const theme = getHearthsideThemeById(effectiveThemeId);
  const trialRemainingMs =
    trialValid && hs.trial.expiresAt !== null ? Math.max(0, hs.trial.expiresAt - nowMs) : 0;

  return {
    activeThemeId: theme ? theme.id : null,
    theme,
    mode: theme ? mode : 'none',
    trialRemainingMs,
    ownedThemeIds: [...owned],
    accentHex: theme ? theme.accentHex : null,
    secondaryHex: theme ? theme.secondaryHex : null,
    glowHex: theme ? theme.glowHex : null,
    targetStructures: theme ? theme.targetStructures : Object.freeze([]),
    combatBonus: 0,
    survivalBonus: 0,
    resourceBonus: 0,
  };
}

/**
 * Returns the currently active Hearthside visual accent state.
 * Purely visual: combatBonus, survivalBonus, and resourceBonus are strictly 0.
 */
export function getActiveHearthsideVisuals(
  state?: GameState,
  nowMs: number = Date.now()
): HearthsideActiveVisuals {
  const hs = readEffectiveState(state);
  return computeVisuals(hs, nowMs);
}

/**
 * Starts a local try-before-buy cosmetic preview on a calm colony.
 * Strictly blocked whenever `canOfferHearthside(state)` returns `allowed: false`.
 */
export function startHearthsideTrial(
  state: GameState,
  themeId: HearthsideThemeId = 'amber_lanterns',
  options: { nowMs?: number; durationMs?: number } = {}
): HearthsideActionResult {
  const nowMs = options.nowMs ?? Date.now();
  const durationMs =
    typeof options.durationMs === 'number' && Number.isFinite(options.durationMs) && options.durationMs > 0
      ? options.durationMs
      : HEARTHSIDE_COSMETIC_PACK.trialDurationMs;

  const current = readEffectiveState(state);
  const guard = canOfferHearthside(state);
  if (!guard.allowed) {
    return {
      ok: false,
      reason: 'blocked_by_ethical_guard',
      blockedReasons: guard.blockedReasons,
      visuals: computeVisuals(current, nowMs),
      state: current,
    };
  }

  if (!isHearthsideThemeId(themeId)) {
    return {
      ok: false,
      reason: 'invalid_theme_id',
      visuals: computeVisuals(current, nowMs),
      state: current,
    };
  }

  const priorOwnedTheme = current.trial.active
    ? current.trial.previousThemeId
    : current.activeThemeId && current.ownership.ownedThemeIds.includes(current.activeThemeId)
      ? current.activeThemeId
      : null;

  const next: HearthsidePersistedState = {
    ...current,
    activeThemeId: themeId,
    trial: {
      active: true,
      themeId,
      startedAt: nowMs,
      expiresAt: nowMs + durationMs,
      previousThemeId: priorOwnedTheme,
    },
  };

  const persisted = persistEffectiveState(next, state);
  return {
    ok: true,
    visuals: computeVisuals(persisted, nowMs),
    state: persisted,
  };
}

/**
 * Ends an active try-before-buy preview and reverts cleanly to any previously active owned theme (or none).
 */
export function endHearthsideTrial(
  state?: GameState,
  options: { nowMs?: number } = {}
): HearthsideActionResult {
  const nowMs = options.nowMs ?? Date.now();
  const current = readEffectiveState(state);
  const owned = current.ownership.ownedThemeIds;

  let revertedThemeId: HearthsideThemeId | null = null;
  if (current.trial.previousThemeId && owned.includes(current.trial.previousThemeId)) {
    revertedThemeId = current.trial.previousThemeId;
  } else if (!current.trial.active && current.activeThemeId && owned.includes(current.activeThemeId)) {
    revertedThemeId = current.activeThemeId;
  }

  const next: HearthsidePersistedState = {
    ...current,
    activeThemeId: revertedThemeId,
    trial: {
      active: false,
      themeId: null,
      startedAt: null,
      expiresAt: null,
      previousThemeId: null,
    },
  };

  const persisted = persistEffectiveState(next, state);
  return {
    ok: true,
    visuals: computeVisuals(persisted, nowMs),
    state: persisted,
  };
}

/**
 * Applies a Hearthside cosmetic theme (or `null` to reset to default frontier visuals).
 * Switching to an unowned theme requires an active, non-expired preview trial and a calm colony.
 */
export function applyHearthsideCosmeticTheme(
  state: GameState,
  themeId: HearthsideThemeId | null,
  options: { nowMs?: number } = {}
): HearthsideActionResult {
  const nowMs = options.nowMs ?? Date.now();
  const current = readEffectiveState(state);

  if (themeId === null) {
    const next: HearthsidePersistedState = {
      ...current,
      activeThemeId: null,
      trial: {
        active: false,
        themeId: null,
        startedAt: null,
        expiresAt: null,
        previousThemeId: null,
      },
    };
    const persisted = persistEffectiveState(next, state);
    return {
      ok: true,
      visuals: computeVisuals(persisted, nowMs),
      state: persisted,
    };
  }

  if (!isHearthsideThemeId(themeId)) {
    return {
      ok: false,
      reason: 'invalid_theme_id',
      visuals: computeVisuals(current, nowMs),
      state: current,
    };
  }

  const isOwned = current.ownership.ownedThemeIds.includes(themeId);
  const trialValid =
    current.trial.active && (current.trial.expiresAt === null || nowMs < current.trial.expiresAt);

  if (isOwned) {
    const next: HearthsidePersistedState = {
      ...current,
      activeThemeId: themeId,
    };
    const persisted = persistEffectiveState(next, state);
    return {
      ok: true,
      visuals: computeVisuals(persisted, nowMs),
      state: persisted,
    };
  }

  if (!trialValid) {
    return {
      ok: false,
      reason: 'theme_not_owned_or_trial_inactive',
      visuals: computeVisuals(current, nowMs),
      state: current,
    };
  }

  const guard = canOfferHearthside(state);
  if (!guard.allowed) {
    return {
      ok: false,
      reason: 'blocked_by_ethical_guard',
      blockedReasons: guard.blockedReasons,
      visuals: computeVisuals(current, nowMs),
      state: current,
    };
  }

  const next: HearthsidePersistedState = {
    ...current,
    activeThemeId: themeId,
    trial: {
      ...current.trial,
      active: true,
      themeId,
    },
  };
  const persisted = persistEffectiveState(next, state);
  return {
    ok: true,
    visuals: computeVisuals(persisted, nowMs),
    state: persisted,
  };
}

/**
 * Records local cosmetic ownership (for offline testing, local receipt restore, or pre-bundled rewards).
 * Performs ZERO network or billing SDK calls.
 */
export function recordLocalHearthsideOwnership(
  ownedThemeIds: readonly HearthsideThemeId[],
  state?: GameState,
  options: { receiptToken?: string; nowMs?: number } = {}
): HearthsideActionResult {
  const nowMs = options.nowMs ?? Date.now();
  const current = readEffectiveState(state);
  const sanitized = sanitizeThemeList(ownedThemeIds);
  const merged = Array.from(new Set([...current.ownership.ownedThemeIds, ...sanitized]));

  const next: HearthsidePersistedState = {
    ...current,
    ownership: {
      packId: HEARTHSIDE_PACK_ID,
      ownedThemeIds: merged,
      restoredAt: current.ownership.restoredAt,
      source: merged.length > 0 ? 'local_receipt' : 'none',
      ...(options.receiptToken ? { receiptToken: options.receiptToken.slice(0, 64) } : {}),
    },
  };

  const persisted = persistEffectiveState(next, state);
  return {
    ok: true,
    visuals: computeVisuals(persisted, nowMs),
    state: persisted,
  };
}

export function exportHearthsideOwnershipBackup(state?: GameState): string {
  const current = readEffectiveState(state);
  return JSON.stringify({
    packId: HEARTHSIDE_PACK_ID,
    ownedThemeIds: current.ownership.ownedThemeIds,
    ...(current.ownership.receiptToken ? { receiptToken: current.ownership.receiptToken } : {}),
  });
}

/**
 * Restores Hearthside cosmetic ownership strictly from a local backup payload or persisted
 * device ownership backup key. Zero payment SDK calls, zero billing prompts.
 */
export function restoreHearthsideOwnership(
  state?: GameState,
  backup?: HearthsideRestoreBackupInput | string,
  options: { nowMs?: number } = {}
): HearthsideRestoreResult {
  const nowMs = options.nowMs ?? Date.now();
  const current = readEffectiveState(state);

  let parsedBackup: HearthsideRestoreBackupInput | null = null;
  if (typeof backup === 'string') {
    try {
      const parsed: unknown = JSON.parse(backup);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        parsedBackup = parsed as HearthsideRestoreBackupInput;
      }
    } catch {
      return {
        ok: false,
        restored: false,
        reason: 'invalid_backup_payload',
        ownedThemeIds: [...current.ownership.ownedThemeIds],
        visuals: computeVisuals(current, nowMs),
        state: current,
        message: 'Could not read local ownership backup.',
      };
    }
  } else if (backup && typeof backup === 'object') {
    parsedBackup = backup;
  } else {
    parsedBackup = readOwnershipBackupRecord();
  }

  if (parsedBackup?.packId && parsedBackup.packId !== HEARTHSIDE_PACK_ID) {
    return {
      ok: false,
      restored: false,
      reason: 'pack_mismatch',
      ownedThemeIds: [...current.ownership.ownedThemeIds],
      visuals: computeVisuals(current, nowMs),
      state: current,
      message: 'Ownership backup does not match the Hearthside Decor Pack.',
    };
  }

  const candidateIds = sanitizeThemeList(parsedBackup?.ownedThemeIds ?? current.ownership.ownedThemeIds);
  const merged = Array.from(new Set([...current.ownership.ownedThemeIds, ...candidateIds]));

  if (merged.length === 0) {
    return {
      ok: true,
      restored: false,
      ownedThemeIds: [],
      visuals: computeVisuals(current, nowMs),
      state: current,
      message: 'No local Hearthside ownership record found to restore.',
    };
  }

  const nextActiveThemeId = current.activeThemeId ?? merged[0] ?? null;
  const next: HearthsidePersistedState = {
    ...current,
    activeThemeId: nextActiveThemeId,
    ownership: {
      packId: HEARTHSIDE_PACK_ID,
      ownedThemeIds: merged,
      restoredAt: nowMs,
      source: 'restored_backup',
      ...(parsedBackup?.receiptToken
        ? { receiptToken: String(parsedBackup.receiptToken).slice(0, 64) }
        : current.ownership.receiptToken
          ? { receiptToken: current.ownership.receiptToken }
          : {}),
    },
  };

  const persisted = persistEffectiveState(next, state);
  return {
    ok: true,
    restored: true,
    ownedThemeIds: [...merged],
    visuals: computeVisuals(persisted, nowMs),
    state: persisted,
    message: `Restored ${merged.length} Hearthside cosmetic ${merged.length === 1 ? 'theme' : 'themes'} locally.`,
  };
}

/**
 * Resets transient session Hearthside state (useful in tests or clean reloads without touching gameplay).
 */
export function resetHearthsideSessionStorage(clearOwnershipBackup = false): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(HEARTHSIDE_STORAGE_KEY);
    if (clearOwnershipBackup) {
      storage.removeItem(HEARTHSIDE_OWNERSHIP_BACKUP_KEY);
    }
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Mobile & Google Play Packaging Audit Helpers
// ---------------------------------------------------------------------------

export interface WebManifestIcon {
  src?: string;
  sizes?: string;
  type?: string;
  purpose?: string;
}

export interface WebManifestLike {
  name?: string;
  short_name?: string;
  start_url?: string;
  display?: string;
  icons?: WebManifestIcon[];
  [key: string]: unknown;
}

export interface MobileReleaseAuditOptions {
  /** Serialized save JSON payload to verify < 120 KB cross-device QR/JSON transfer budget. */
  sampleSaveJson?: string;
  /** Maximum transfer size in UTF-8 bytes (defaults to 120 * 1024 = 122,880 bytes). */
  maxSaveTransferBytes?: number;
  /** Optional text content map for dist files to scan for accidentally bundled secrets/keys. */
  distFileContents?: Record<string, string>;
}

export interface MobileReleaseCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface MobileReleaseAuditReport {
  ready: boolean;
  checks: MobileReleaseCheck[];
  issues: string[];
  metrics: {
    hasIcon48: boolean;
    hasIcon192: boolean;
    hasIcon512: boolean;
    hasMaskableIcon: boolean;
    hasViewportFitCover: boolean;
    hasServiceWorker: boolean;
    saveTransferBytes: number | null;
    saveTransferWithinBudget: boolean;
    privateFilesFound: string[];
    secretLeaksFound: string[];
  };
}

const PRIVATE_DIST_PATTERNS: readonly RegExp[] = [
  /(^|\/)\.env(\.|$)/i,
  /\.(pem|key|p12|pfx|jks|keystore|crt|cer|der)$/i,
  /(^|\/)(id_rsa|id_ed25519|id_dsa)(\.pub)?$/i,
  /(^|\/)(credentials|secrets?|service[-_]?account[^/]*|google[-_]?services[-_]?private)\.json$/i,
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)\.npmrc$/i,
  /(^|\/)\.htpasswd$/i,
  /\.(sqlite|sqlite3|db)$/i,
];

const SECRET_TOKEN_PATTERNS: readonly RegExp[] = [
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
];

const LIVE_BILLING_SDK_PATTERNS: readonly RegExp[] = [
  /js\.stripe\.com/i,
  /checkout\.stripe\.com/i,
  /paypal\.com\/sdk/i,
  /revenuecat/i,
  /android\.billingclient/i,
];

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return Buffer.byteLength(text, 'utf8');
}

function normalizeDistPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^dist\//, '')
    .replace(/^public\//, '');
}

function findSecretMatches(content: string): string[] {
  const hits: string[] = [];
  for (const pattern of SECRET_TOKEN_PATTERNS) {
    if (pattern.test(content)) {
      hits.push(pattern.source);
    }
  }
  return hits;
}

export function verifyCrossDeviceSaveTransfer(
  savePayload: string | GameState,
  maxBytes: number = MAX_CROSS_DEVICE_SAVE_BYTES
): {
  ok: boolean;
  bytes: number;
  maxBytes: number;
  hasSecretLeak: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  let serialized: string;
  if (typeof savePayload === 'string') {
    serialized = savePayload;
    try {
      const parsed: unknown = JSON.parse(serialized);
      if (!parsed || typeof parsed !== 'object') {
        issues.push('Save transfer payload must be a JSON object.');
      }
    } catch {
      issues.push('Save transfer payload is not valid JSON.');
    }
  } else {
    serialized = JSON.stringify(savePayload);
  }

  const bytes = utf8ByteLength(serialized);
  if (bytes >= maxBytes) {
    issues.push(`Save transfer payload (${bytes} bytes) exceeds < ${maxBytes} byte budget.`);
  }

  const secretHits = findSecretMatches(serialized);
  const hasSecretLeak = secretHits.length > 0;
  if (hasSecretLeak) {
    issues.push('Save transfer payload contains potential API key or private credential.');
  }

  return {
    ok: issues.length === 0,
    bytes,
    maxBytes,
    hasSecretLeak,
    issues,
  };
}

function iconMatchesSize(icon: WebManifestIcon, sizeToken: string): boolean {
  if (!icon || typeof icon.sizes !== 'string') return false;
  return icon.sizes
    .toLowerCase()
    .split(/\s+/)
    .includes(sizeToken.toLowerCase());
}

function iconHasPurpose(icon: WebManifestIcon, purposeToken: string): boolean {
  if (!icon || typeof icon.purpose !== 'string') return false;
  return icon.purpose
    .toLowerCase()
    .split(/\s+/)
    .includes(purposeToken.toLowerCase());
}

function distHasAsset(normalizedDist: Set<string>, src: string | undefined): boolean {
  if (normalizedDist.size === 0) return true;
  if (!src) return false;
  return normalizedDist.has(normalizeDistPath(src));
}

/**
 * Audits PWA manifest, index.html, dist bundle files, and optional save transfer payload
 * for mobile PWA and Google Play (TWA/APK) release readiness.
 */
export function auditMobileReleaseReadiness(
  manifestInput: WebManifestLike | string | null | undefined,
  indexHtml: string,
  distFiles: readonly string[] = [],
  options: MobileReleaseAuditOptions = {}
): MobileReleaseAuditReport {
  const checks: MobileReleaseCheck[] = [];
  const normalizedDistList = distFiles.map(normalizeDistPath);
  const normalizedDist = new Set<string>(normalizedDistList);

  let manifest: WebManifestLike | null = null;
  if (typeof manifestInput === 'string') {
    try {
      const parsed: unknown = JSON.parse(manifestInput);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        manifest = parsed as WebManifestLike;
      }
    } catch {
      manifest = null;
    }
  } else if (manifestInput && typeof manifestInput === 'object') {
    manifest = manifestInput;
  }

  const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];

  // 1. Manifest basics
  const hasManifestCore =
    Boolean(manifest?.name) &&
    Boolean(manifest?.short_name) &&
    Boolean(manifest?.start_url) &&
    ['fullscreen', 'standalone', 'minimal-ui'].includes(String(manifest?.display ?? ''));
  checks.push({
    id: 'manifest_core',
    label: 'PWA manifest core metadata',
    passed: hasManifestCore,
    detail: hasManifestCore
      ? `Manifest defines ${manifest?.short_name} (${manifest?.display})`
      : 'Manifest is missing required name, short_name, start_url, or app display mode.',
  });

  // 2. Icons: 48, 192, 512, maskable
  const icon192 = icons.find((i) => iconMatchesSize(i, '192x192'));
  const icon512 = icons.find((i) => iconMatchesSize(i, '512x512'));
  const iconMaskable = icons.find((i) => iconHasPurpose(i, 'maskable'));
  const icon48Manifest = icons.find((i) => iconMatchesSize(i, '48x48'));

  const htmlIcon48Match = indexHtml.match(
    /<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*sizes=["'][^"']*48x48[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i
  ) ?? indexHtml.match(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*sizes=["'][^"']*48x48[^"']*["'][^>]*>/i
  );
  const icon48Src = icon48Manifest?.src ?? htmlIcon48Match?.[1];

  const hasIcon48 = Boolean(icon48Src) && distHasAsset(normalizedDist, icon48Src);
  const hasIcon192 = Boolean(icon192) && distHasAsset(normalizedDist, icon192?.src);
  const hasIcon512 = Boolean(icon512) && distHasAsset(normalizedDist, icon512?.src);
  const hasMaskableIcon = Boolean(iconMaskable) && distHasAsset(normalizedDist, iconMaskable?.src);

  checks.push({
    id: 'icons_48_192_512_maskable',
    label: 'PWA & Play launcher icons (48/192/512/maskable)',
    passed: hasIcon48 && hasIcon192 && hasIcon512 && hasMaskableIcon,
    detail:
      hasIcon48 && hasIcon192 && hasIcon512 && hasMaskableIcon
        ? 'Verified 48px, 192px, 512px, and maskable launcher icons.'
        : `Missing icon coverage: ${[
            !hasIcon48 ? '48x48' : null,
            !hasIcon192 ? '192x192' : null,
            !hasIcon512 ? '512x512' : null,
            !hasMaskableIcon ? 'maskable' : null,
          ]
            .filter(Boolean)
            .join(', ')}.`,
  });

  // 3. Viewport-fit=cover & manifest link in index.html
  const viewportMetaMatch = indexHtml.match(/<meta\b[^>]*name=["']viewport["'][^>]*>/i);
  const hasViewportFitCover = Boolean(
    viewportMetaMatch && /viewport-fit\s*=\s*cover/i.test(viewportMetaMatch[0])
  );
  const hasManifestLink = /<link\b[^>]*rel=["']manifest["'][^>]*>/i.test(indexHtml);
  checks.push({
    id: 'viewport_fit_cover',
    label: 'Edge-to-edge mobile viewport (viewport-fit=cover)',
    passed: hasViewportFitCover && hasManifestLink,
    detail:
      hasViewportFitCover && hasManifestLink
        ? 'index.html declares viewport-fit=cover and links manifest.json.'
        : `Missing HTML mobile shell tags: ${[
            !hasViewportFitCover ? 'viewport-fit=cover' : null,
            !hasManifestLink ? 'manifest link' : null,
          ]
            .filter(Boolean)
            .join(', ')}.`,
  });

  // 4. Offline service worker presence
  const registersSw = /serviceWorker\.register\(\s*['"`][^'"`]*sw\.js['"`]/i.test(indexHtml);
  const distHasSw = normalizedDist.size === 0 || normalizedDist.has('sw.js');
  const hasServiceWorker = registersSw && distHasSw;
  checks.push({
    id: 'offline_service_worker',
    label: 'Offline service worker registration & bundle presence',
    passed: hasServiceWorker,
    detail: hasServiceWorker
      ? 'Service worker /sw.js is registered and present for offline play.'
      : `Offline service worker check failed (${!registersSw ? 'not registered in index.html' : 'sw.js missing from dist'}).`,
  });

  // 5. Cross-device QR/JSON save transfer < 120 KB
  const maxBytes = options.maxSaveTransferBytes ?? MAX_CROSS_DEVICE_SAVE_BYTES;
  let saveTransferBytes: number | null = null;
  let saveTransferWithinBudget = true;
  let saveTransferDetail = `Budget configured at < ${Math.round(maxBytes / 1024)} KB (no sample payload supplied).`;
  const secretLeaksFound: string[] = [];

  if (options.sampleSaveJson !== undefined) {
    const transfer = verifyCrossDeviceSaveTransfer(options.sampleSaveJson, maxBytes);
    saveTransferBytes = transfer.bytes;
    saveTransferWithinBudget = transfer.ok;
    if (transfer.hasSecretLeak) {
      secretLeaksFound.push('sampleSaveJson');
    }
    saveTransferDetail = transfer.ok
      ? `Cross-device save payload is ${(transfer.bytes / 1024).toFixed(1)} KB (< ${Math.round(maxBytes / 1024)} KB budget).`
      : transfer.issues.join(' ');
  }
  checks.push({
    id: 'cross_device_save_transfer',
    label: 'Cross-device QR/JSON save transfer (< 120 KB)',
    passed: saveTransferWithinBudget,
    detail: saveTransferDetail,
  });

  // 6. Zero private files, secret keys, or live billing SDKs in dist
  const privateFilesFound = normalizedDistList.filter((file) =>
    PRIVATE_DIST_PATTERNS.some((pattern) => pattern.test(file))
  );

  if (findSecretMatches(indexHtml).length > 0) {
    secretLeaksFound.push('index.html');
  }
  if (LIVE_BILLING_SDK_PATTERNS.some((pattern) => pattern.test(indexHtml))) {
    secretLeaksFound.push('index.html:live_billing_sdk');
  }
  if (options.distFileContents) {
    for (const [filePath, content] of Object.entries(options.distFileContents)) {
      if (findSecretMatches(content).length > 0) {
        secretLeaksFound.push(normalizeDistPath(filePath));
      }
      if (LIVE_BILLING_SDK_PATTERNS.some((pattern) => pattern.test(content))) {
        secretLeaksFound.push(`${normalizeDistPath(filePath)}:live_billing_sdk`);
      }
    }
  }

  const zeroPrivateOrLeaks = privateFilesFound.length === 0 && secretLeaksFound.length === 0;
  checks.push({
    id: 'dist_privacy_and_key_hygiene',
    label: 'Zero private files, API keys, or live billing SDKs in dist',
    passed: zeroPrivateOrLeaks,
    detail: zeroPrivateOrLeaks
      ? 'No private files, secret keys, or live billing scripts detected in release artifacts.'
      : `Disallowed release artifacts found: ${[...privateFilesFound, ...secretLeaksFound].join(', ')}.`,
  });

  const issues = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.detail}`);
  return {
    ready: issues.length === 0,
    checks,
    issues,
    metrics: {
      hasIcon48,
      hasIcon192,
      hasIcon512,
      hasMaskableIcon,
      hasViewportFitCover,
      hasServiceWorker,
      saveTransferBytes,
      saveTransferWithinBudget,
      privateFilesFound,
      secretLeaksFound,
    },
  };
}
