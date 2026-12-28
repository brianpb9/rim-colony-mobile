import { handsFreeActive } from './ai/living';
import type { BiomeType, DifficultyType, DirectorId, GameState, ScenarioType } from './types';

/**
 * RF-315: Privacy-Safe Shareable Challenge Codes.
 * Encodes ONLY deterministic run setup parameters (seed, biome, difficulty,
 * scenario, optional director, and mode flags) with a 20-bit FNV-1a checksum.
 * Never includes colony names, colonist names/IDs, save payloads, or secrets.
 */

export interface ChallengeModeFlags {
  firstLight?: boolean;
  earlyStory?: boolean;
  firstRoof?: boolean;
  lastMeal?: boolean;
  handsFree?: boolean;
  autopilot?: boolean;
}

export interface ChallengeConfig {
  version: 1;
  seed: number;
  biome: BiomeType;
  difficulty: DifficultyType;
  scenario: ScenarioType;
  directorId?: DirectorId;
  flags: Required<ChallengeModeFlags>;
}

export interface ChallengeCodeInput {
  seed: number;
  biome: BiomeType;
  difficulty: DifficultyType;
  scenario: ScenarioType;
  directorId?: DirectorId;
  flags?: ChallengeModeFlags;
}

export interface ChallengeDecodeResult {
  ok: boolean;
  config?: ChallengeConfig;
  code?: string;
  error?: string;
}

export interface ChallengePreset {
  id: string;
  name: string;
  tagline: string;
  summary: string;
  code: string;
  config: ChallengeConfig;
}

const CODE_VERSION = 'RF1';
const MAX_CODE_LENGTH = 64;
const MAX_SEED = 999_999_999;
const CHECKSUM_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // 32-char Crockford Base32

const BIOME_TO_TOKEN: Record<BiomeType, string> = {
  temperate: 'TEMP',
  desert: 'DSRT',
  tundra: 'TUND',
};
const TOKEN_TO_BIOME: Record<string, BiomeType> = {
  TEMP: 'temperate',
  DSRT: 'desert',
  TUND: 'tundra',
};

const DIFFICULTY_TO_TOKEN: Record<DifficultyType, string> = {
  chill: 'CHIL',
  classic: 'CLSC',
  merciless: 'MERC',
};
const TOKEN_TO_DIFFICULTY: Record<string, DifficultyType> = {
  CHIL: 'chill',
  CLSC: 'classic',
  MERC: 'merciless',
};

const SCENARIO_TO_TOKEN: Record<ScenarioType, string> = {
  crashlanded: 'CRSH',
  lost_tribe: 'TRBE',
  rich_explorer: 'EXPL',
  naked_brutality: 'BRTL',
};
const TOKEN_TO_SCENARIO: Record<string, ScenarioType> = {
  CRSH: 'crashlanded',
  TRBE: 'lost_tribe',
  EXPL: 'rich_explorer',
  BRTL: 'naked_brutality',
};

const DIRECTOR_TO_TOKEN: Record<DirectorId, string> = {
  vera: 'DV',
  kestrel: 'DK',
  zero_signal: 'DZ',
};
const TOKEN_TO_DIRECTOR: Record<string, DirectorId> = {
  DV: 'vera',
  DK: 'kestrel',
  DZ: 'zero_signal',
};

const FLAG_ORDER: ReadonlyArray<readonly [keyof Required<ChallengeModeFlags>, string, string]> = [
  ['firstLight', 'FL', 'First Light'],
  ['earlyStory', 'ST', 'Early Stories'],
  ['firstRoof', 'FR', 'First Roof'],
  ['lastMeal', 'LM', 'Last Meal'],
  ['handsFree', 'HF', 'Hands-Free'],
  ['autopilot', 'AP', 'Autopilot'],
];

const BIOME_LABELS: Record<BiomeType, string> = {
  temperate: 'Temperate',
  desert: 'Desert',
  tundra: 'Tundra',
};

const DIFFICULTY_LABELS: Record<DifficultyType, string> = {
  chill: 'Chill',
  classic: 'Classic',
  merciless: 'Merciless',
};

const SCENARIO_LABELS: Record<ScenarioType, string> = {
  crashlanded: 'Crashlanded',
  lost_tribe: 'Lost Tribe',
  rich_explorer: 'Rich Explorer',
  naked_brutality: 'Naked Brutality',
};

const DIRECTOR_LABELS: Record<DirectorId, string> = {
  vera: 'Director Vera',
  kestrel: 'Director Kestrel',
  zero_signal: 'Zero Signal',
};

function normalizeFlags(flags?: ChallengeModeFlags): Required<ChallengeModeFlags> {
  return {
    firstLight: Boolean(flags?.firstLight),
    earlyStory: Boolean(flags?.earlyStory),
    firstRoof: Boolean(flags?.firstRoof),
    lastMeal: Boolean(flags?.lastMeal),
    handsFree: Boolean(flags?.handsFree),
    autopilot: Boolean(flags?.autopilot),
  };
}

function normalizeSeed(seed: number): number {
  if (typeof seed !== 'number' || !Number.isFinite(seed) || seed < 0) {
    throw new RangeError('Challenge seed must be a non-negative finite number.');
  }
  const floored = Math.floor(seed);
  if (floored > MAX_SEED) {
    throw new RangeError(`Challenge seed must be at most ${MAX_SEED}.`);
  }
  return floored;
}

function formatSeedToken(seed: number): string {
  const digits = String(seed);
  return digits.length < 6 ? digits.padStart(6, '0') : digits;
}

function encodeFlagsToken(flags: Required<ChallengeModeFlags>, directorId?: DirectorId): string {
  const tokens: string[] = [];
  for (const [key, tok] of FLAG_ORDER) {
    if (flags[key]) tokens.push(tok);
  }
  if (directorId && directorId !== 'vera' && DIRECTOR_TO_TOKEN[directorId]) {
    tokens.push(DIRECTOR_TO_TOKEN[directorId]);
  }
  return tokens.length > 0 ? tokens.join('') : 'STD';
}

function decodeFlagsToken(token: string): {
  ok: true;
  flags: Required<ChallengeModeFlags>;
  directorId?: DirectorId;
} | { ok: false; error: string } {
  const flags = normalizeFlags();
  if (token === 'STD') {
    return { ok: true, flags };
  }
  if (token.length === 0 || token.length % 2 !== 0) {
    return { ok: false, error: 'Malformed mode flags segment.' };
  }
  const flagMap = new Map<string, keyof Required<ChallengeModeFlags>>();
  for (const [key, tok] of FLAG_ORDER) {
    flagMap.set(tok, key);
  }
  const seen = new Set<string>();
  let directorId: DirectorId | undefined;
  for (let i = 0; i < token.length; i += 2) {
    const pair = token.slice(i, i + 2);
    if (seen.has(pair)) {
      return { ok: false, error: `Duplicate mode flag "${pair}".` };
    }
    seen.add(pair);
    const flagKey = flagMap.get(pair);
    if (flagKey) {
      flags[flagKey] = true;
      continue;
    }
    const dir = TOKEN_TO_DIRECTOR[pair];
    if (dir) {
      if (directorId) {
        return { ok: false, error: 'Multiple director flags are not allowed.' };
      }
      directorId = dir;
      continue;
    }
    return { ok: false, error: `Unknown mode flag "${pair}".` };
  }
  return { ok: true, flags, directorId };
}

/**
 * Deterministic 20-bit FNV-1a checksum encoded into 4 Crockford Base32 chars.
 */
export function computeChallengeChecksum(payload: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  // Mix upper bits into lower 20 bits to detect any single-character tamper
  const folded = ((hash >>> 12) ^ hash) & 0xfffff;
  const c0 = CHECKSUM_ALPHABET[(folded >>> 15) & 31];
  const c1 = CHECKSUM_ALPHABET[(folded >>> 10) & 31];
  const c2 = CHECKSUM_ALPHABET[(folded >>> 5) & 31];
  const c3 = CHECKSUM_ALPHABET[folded & 31];
  return `${c0}${c1}${c2}${c3}`;
}

export function normalizeChallengeConfig(input: ChallengeCodeInput): ChallengeConfig {
  const seed = normalizeSeed(input.seed);
  if (!(input.biome in BIOME_TO_TOKEN)) {
    throw new RangeError(`Unsupported biome: ${String(input.biome)}`);
  }
  if (!(input.difficulty in DIFFICULTY_TO_TOKEN)) {
    throw new RangeError(`Unsupported difficulty: ${String(input.difficulty)}`);
  }
  if (!(input.scenario in SCENARIO_TO_TOKEN)) {
    throw new RangeError(`Unsupported scenario: ${String(input.scenario)}`);
  }
  const directorId =
    input.directorId && input.directorId in DIRECTOR_TO_TOKEN && input.directorId !== 'vera'
      ? input.directorId
      : undefined;
  return {
    version: 1,
    seed,
    biome: input.biome,
    difficulty: input.difficulty,
    scenario: input.scenario,
    ...(directorId ? { directorId } : {}),
    flags: normalizeFlags(input.flags),
  };
}

/**
 * Encodes a ChallengeConfig into a deterministic, privacy-safe shareable code:
 * `RF1-<BIOME>-<DIFF>-<SCEN>-<SEED>-<FLAGS>-<CHK>`
 * Example: `RF1-TEMP-CHIL-CRSH-154029-FL-7K2M`
 */
export function encodeChallengeCode(input: ChallengeCodeInput): string {
  const cfg = normalizeChallengeConfig(input);
  const payload = [
    CODE_VERSION,
    BIOME_TO_TOKEN[cfg.biome],
    DIFFICULTY_TO_TOKEN[cfg.difficulty],
    SCENARIO_TO_TOKEN[cfg.scenario],
    formatSeedToken(cfg.seed),
    encodeFlagsToken(cfg.flags, cfg.directorId),
  ].join('-');
  const checksum = computeChallengeChecksum(payload);
  return `${payload}-${checksum}`;
}

/**
 * Strictly validates and decodes a challenge code, rejecting corrupt,
 * tampered, malformed, or unsafe strings.
 */
export function decodeChallengeCode(raw: string): ChallengeDecodeResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Challenge code must be text.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Challenge code is empty.' };
  }
  if (trimmed.length > MAX_CODE_LENGTH) {
    return { ok: false, error: 'Challenge code is too long.' };
  }
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return { ok: false, error: 'Challenge code contains invalid characters.' };
  }

  const upper = trimmed.toUpperCase();
  const parts = upper.split('-');
  if (parts.length !== 7) {
    return { ok: false, error: 'Challenge code must have 7 dash-separated sections.' };
  }

  const [version, biomeTok, diffTok, scenTok, seedTok, flagTok, chkTok] = parts;
  if (version !== CODE_VERSION) {
    return { ok: false, error: `Unsupported challenge code version "${version}".` };
  }

  const biome = TOKEN_TO_BIOME[biomeTok];
  if (!biome) {
    return { ok: false, error: `Unknown biome code "${biomeTok}".` };
  }

  const difficulty = TOKEN_TO_DIFFICULTY[diffTok];
  if (!difficulty) {
    return { ok: false, error: `Unknown difficulty code "${diffTok}".` };
  }

  const scenario = TOKEN_TO_SCENARIO[scenTok];
  if (!scenario) {
    return { ok: false, error: `Unknown scenario code "${scenTok}".` };
  }

  if (!/^\d{1,9}$/.test(seedTok)) {
    return { ok: false, error: 'Seed must be a 1 to 9 digit number.' };
  }
  const seed = Number.parseInt(seedTok, 10);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > MAX_SEED) {
    return { ok: false, error: 'Seed is out of valid range.' };
  }

  const flagResult = decodeFlagsToken(flagTok);
  if (!flagResult.ok) {
    return { ok: false, error: flagResult.error };
  }

  if (!/^[0-9A-HJ-NP-TV-Z]{4}$/.test(chkTok)) {
    return { ok: false, error: 'Malformed checksum segment.' };
  }

  const payload = parts.slice(0, 6).join('-');
  const expectedChecksum = computeChallengeChecksum(payload);
  if (chkTok !== expectedChecksum) {
    return { ok: false, error: 'Checksum mismatch — verify the challenge code.' };
  }

  const config = normalizeChallengeConfig({
    seed,
    biome,
    difficulty,
    scenario,
    directorId: flagResult.directorId,
    flags: flagResult.flags,
  });

  return {
    ok: true,
    config,
    code: encodeChallengeCode(config),
  };
}

export function isValidChallengeCode(raw: string): boolean {
  return decodeChallengeCode(raw).ok;
}

/**
 * Extracts ONLY privacy-safe world/run setup parameters from a live GameState.
 * Explicitly excludes colonyName, colonyId, pawns, memories, logs, and keys.
 */
export function challengeFromState(state: GameState): ChallengeConfig {
  const rawSeed =
    typeof state.mapSeed === 'number' && Number.isFinite(state.mapSeed) && state.mapSeed >= 0
      ? state.mapSeed
      : typeof state.simulation?.rng === 'number' && Number.isFinite(state.simulation.rng) && state.simulation.rng >= 0
        ? state.simulation.rng
        : 100001;

  const firstLight = Boolean(state.firstLight);
  const earlyStory = Boolean(state.storyPrototypes?.enabled);
  const lastMeal = Boolean(state.campLife?.arc);
  const firstRoof = Boolean(state.simulation && !firstLight && !lastMeal);
  const handsFree = handsFreeActive(state);
  const autopilot = Boolean(state.autopilot?.enabled);

  return normalizeChallengeConfig({
    seed: Math.floor(rawSeed) % (MAX_SEED + 1),
    biome: state.biome,
    difficulty: state.difficulty,
    scenario: state.scenario ?? 'crashlanded',
    directorId: state.directorId,
    flags: {
      firstLight,
      earlyStory,
      firstRoof,
      lastMeal,
      handsFree,
      autopilot,
    },
  });
}

export function encodeStateChallengeCode(state: GameState): string {
  return encodeChallengeCode(challengeFromState(state));
}

export function describeChallenge(config: ChallengeConfig): string {
  const activeFlags = FLAG_ORDER.filter(([key]) => config.flags[key]).map(([, , label]) => label);
  const parts = [
    BIOME_LABELS[config.biome],
    DIFFICULTY_LABELS[config.difficulty],
    SCENARIO_LABELS[config.scenario],
    `Seed ${formatSeedToken(config.seed)}`,
  ];
  if (config.directorId && config.directorId !== 'vera') {
    parts.push(DIRECTOR_LABELS[config.directorId]);
  }
  if (activeFlags.length > 0) {
    parts.push(activeFlags.join(' + '));
  } else {
    parts.push('Standard');
  }
  return parts.join(' · ');
}

function buildPreset(
  id: string,
  name: string,
  tagline: string,
  input: ChallengeCodeInput
): ChallengePreset {
  const config = normalizeChallengeConfig(input);
  const code = encodeChallengeCode(config);
  return {
    id,
    name,
    tagline,
    summary: describeChallenge(config),
    code,
    config,
  };
}

export const CURATED_CHALLENGE_PRESETS: readonly ChallengePreset[] = Object.freeze([
  buildPreset(
    'first_light_valley',
    'First Light Valley',
    'Calm temperate landing tuned for guided colony growth.',
    {
      seed: 154029,
      biome: 'temperate',
      difficulty: 'chill',
      scenario: 'crashlanded',
      flags: { firstLight: true },
    }
  ),
  buildPreset(
    'iron_frontier',
    'Iron Frontier',
    'Balanced classic frontier with steady raids and timber.',
    {
      seed: 420815,
      biome: 'temperate',
      difficulty: 'classic',
      scenario: 'crashlanded',
    }
  ),
  buildPreset(
    'sunscorched_caravan',
    'Sunscorched Caravan',
    'Arid tribal start where shade, crops, and water planning rule.',
    {
      seed: 731904,
      biome: 'desert',
      difficulty: 'classic',
      scenario: 'lost_tribe',
    }
  ),
  buildPreset(
    'frostbite_watch',
    'Frostbite Watch',
    'Relentless tundra cold run built for Hands-Free Autopilot oversight.',
    {
      seed: 884210,
      biome: 'tundra',
      difficulty: 'merciless',
      scenario: 'crashlanded',
      directorId: 'kestrel',
      flags: { handsFree: true, autopilot: true },
    }
  ),
  buildPreset(
    'lone_survivor',
    'Lone Survivor',
    'Single-settler naked brutality start in freezing tundra.',
    {
      seed: 905112,
      biome: 'tundra',
      difficulty: 'merciless',
      scenario: 'naked_brutality',
      directorId: 'zero_signal',
    }
  ),
]);

export function findChallengePreset(codeOrId: string): ChallengePreset | undefined {
  const query = codeOrId.trim();
  if (!query) return undefined;
  const byId = CURATED_CHALLENGE_PRESETS.find((p) => p.id === query.toLowerCase());
  if (byId) return byId;
  const decoded = decodeChallengeCode(query);
  if (!decoded.ok || !decoded.code) return undefined;
  return CURATED_CHALLENGE_PRESETS.find((p) => p.code === decoded.code);
}

/**
 * Wave 8 (W8-E): Privacy-Safe Seed + Challenge Code + Legacy Saga Export.
 * Combines the canonical RF1 challenge code with non-PII campaign telemetry
 * (day survived, biome/difficulty/scenario summary, and legacy vault echo counts).
 * Never exports colonist names, colony names, save data, or credentials.
 */
export interface ChallengeShareBundle {
  version: 1;
  code: string;
  config: ChallengeConfig;
  summary: string;
  dayReached: number;
  legacyHeroEchoes: number;
  legacyHeirloomEchoes: number;
  activeWorldStateCount: number;
  shareLine: string;
}

export function buildLegacyShareBundle(
  state: GameState,
  options?: {
    legacyHeroEchoes?: number;
    legacyHeirloomEchoes?: number;
    activeWorldStateCount?: number;
  }
): ChallengeShareBundle {
  const config = challengeFromState(state);
  const code = encodeChallengeCode(config);
  const summary = describeChallenge(config);
  const dayReached = Math.max(1, Math.floor(Number.isFinite(state.day) ? state.day : 1));
  const legacyHeroEchoes = Math.max(0, Math.floor(options?.legacyHeroEchoes ?? 0));
  const legacyHeirloomEchoes = Math.max(0, Math.floor(options?.legacyHeirloomEchoes ?? 0));
  const activeWorldStateCount = Math.max(0, Math.floor(options?.activeWorldStateCount ?? 0));

  const tags: string[] = [`Day ${dayReached}`];
  if (legacyHeroEchoes > 0) tags.push(`${legacyHeroEchoes} Vault Heroes`);
  if (legacyHeirloomEchoes > 0) tags.push(`${legacyHeirloomEchoes} Heirlooms`);
  if (activeWorldStateCount > 0) tags.push(`${activeWorldStateCount} World Shifts`);

  const shareLine = `RimFront Challenge ${code} · ${summary} · ${tags.join(' · ')}`;
  return {
    version: 1,
    code,
    config,
    summary,
    dayReached,
    legacyHeroEchoes,
    legacyHeirloomEchoes,
    activeWorldStateCount,
    shareLine,
  };
}

export function encodeLegacyChallengeNote(
  state: GameState,
  options?: {
    legacyHeroEchoes?: number;
    legacyHeirloomEchoes?: number;
    activeWorldStateCount?: number;
  }
): string {
  return buildLegacyShareBundle(state, options).shareLine;
}

