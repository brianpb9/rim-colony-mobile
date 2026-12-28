/**
 * RimFront Wave 31 — Ideoligion, Religions (Traditional Faiths -> AI/Singularity Machine Cults)
 * & Norland Matriarch 5–8 Day Disaster Prophecies.
 *
 * Standalone, deterministic (zero non-deterministic RNG), save-compact (< 3 KB JSON) core module.
 */

// ---------------------------------------------------------------------------
// 1. Core Spectrum Types: Creeds, Memes, Precepts & Specialist Roles
// ---------------------------------------------------------------------------

export type CreedPresetId =
  | 'church_of_dawn'
  | 'wilderness_pact'
  | 'iron_vanguard'
  | 'church_of_singularity'
  | 'archon_logic_creed';

export type CreedSpectrumTier =
  | 'traditional'
  | 'naturalist'
  | 'martial'
  | 'transhumanist'
  | 'singularity_cult';

export type IdeoligionMeme =
  | 'collectivist'
  | 'rancher'
  | 'transhumanist'
  | 'machine_worship'
  | 'nature_primacy'
  | 'vanguard'
  | 'charity'
  | 'scholarly';

export type CaptivePolicy =
  | 'merciful'
  | 'honorable_detention'
  | 'strict_interrogation'
  | 'reeducate';

export interface PreceptRule {
  researchMult: number;
  workMult: number;
  combatMult: number;
  /** Signed mood bonus/penalty when colonist has bionic implants or neural chips. */
  bionicMoodBonus: number;
  /** Signed mood penalty (<= 0) when consuming crude/uncalibrated butchered meat. */
  meatPenalty: number;
  captivePolicy: CaptivePolicy;
  /** Mood bonus when the colony maintains a consecrated Temple matching the creed. */
  templeMoodBonus: number;
  /** Extra mood bonus for machine/tech creeds when powered technology is online. */
  poweredTechMoodBonus: number;
  /** Multiplier on conversion resistance (higher = harder to shake faith). */
  conversionResistance: number;
}

export type IdeoligionRitualId =
  | 'dawn_sermon'
  | 'data_communion'
  | 'harvest_blessing'
  | 'lantern_vigil'
  | 'funeral_rite';

export type SpecialistRoleId =
  | 'moral_guide'
  | 'production_specialist'
  | 'shooting_specialist'
  | 'research_specialist';

export interface CreedPresetDefinition {
  id: CreedPresetId;
  name: string;
  tier: CreedSpectrumTier;
  summary: string;
  deityOrIdeal: string;
  altarLabel: string;
  templeLabel: string;
  memes: readonly IdeoligionMeme[];
  precepts: PreceptRule;
  preferredRituals: readonly IdeoligionRitualId[];
  roleTitles: Record<SpecialistRoleId, string>;
  /** Initial Matriarch standing offset relative to baseline (+10). */
  matriarchStandingOffset: number;
}

export const CREED_PRESET_IDS: readonly CreedPresetId[] = [
  'church_of_dawn',
  'wilderness_pact',
  'iron_vanguard',
  'church_of_singularity',
  'archon_logic_creed',
] as const;

export const IDEOLIGION_MEMES: readonly IdeoligionMeme[] = [
  'collectivist',
  'rancher',
  'transhumanist',
  'machine_worship',
  'nature_primacy',
  'vanguard',
  'charity',
  'scholarly',
] as const;

export const CREED_PRESETS: Record<CreedPresetId, CreedPresetDefinition> = {
  church_of_dawn: {
    id: 'church_of_dawn',
    name: 'Church of Dawn',
    tier: 'traditional',
    summary:
      'Traditional hearth and charity faith valuing temples, healing, mercy toward captives, and communal feasts while condemning cruelty.',
    deityOrIdeal: 'The First Hearth',
    altarLabel: 'Dawn Hearth Altar',
    templeLabel: 'Sanctuary of Dawn',
    memes: ['charity', 'collectivist'],
    precepts: {
      researchMult: 1.0,
      workMult: 1.06,
      combatMult: 0.96,
      bionicMoodBonus: 0,
      meatPenalty: 0,
      captivePolicy: 'merciful',
      templeMoodBonus: 9,
      poweredTechMoodBonus: 0,
      conversionResistance: 1.0,
    },
    preferredRituals: ['dawn_sermon', 'lantern_vigil', 'funeral_rite'],
    roleTitles: {
      moral_guide: 'Dawn Confessor',
      production_specialist: 'Hearth Steward',
      shooting_specialist: 'Lantern Warden',
      research_specialist: 'Scriptorium Keeper',
    },
    matriarchStandingOffset: 10,
  },
  wilderness_pact: {
    id: 'wilderness_pact',
    name: 'Wilderness Pact',
    tier: 'naturalist',
    summary:
      'Nature and rancher creed honoring living groves, horses, livestock, fishing, and balanced hunting while distrusting cold chrome.',
    deityOrIdeal: 'The Living Canopy',
    altarLabel: 'Grove Totem Altar',
    templeLabel: 'Timber Grove Shrine',
    memes: ['nature_primacy', 'rancher'],
    precepts: {
      researchMult: 0.94,
      workMult: 1.08,
      combatMult: 1.05,
      bionicMoodBonus: -4,
      meatPenalty: 0,
      captivePolicy: 'honorable_detention',
      templeMoodBonus: 7,
      poweredTechMoodBonus: 0,
      conversionResistance: 1.05,
    },
    preferredRituals: ['harvest_blessing', 'lantern_vigil', 'funeral_rite'],
    roleTitles: {
      moral_guide: 'Grove Speaker',
      production_specialist: 'Master Herdsman',
      shooting_specialist: 'Frontier Stalker',
      research_specialist: 'Herbal Lorekeeper',
    },
    matriarchStandingOffset: 0,
  },
  iron_vanguard: {
    id: 'iron_vanguard',
    name: 'Iron Vanguard',
    tier: 'martial',
    summary:
      'Martial honor creed revering fortified ramparts, melee valor, disciplined turret lines, and steadfast courage under fire.',
    deityOrIdeal: 'The Unbroken Bastion',
    altarLabel: 'Vanguard War-Altar',
    templeLabel: 'Hall of Iron Oaths',
    memes: ['vanguard', 'collectivist'],
    precepts: {
      researchMult: 0.98,
      workMult: 1.04,
      combatMult: 1.18,
      bionicMoodBonus: 2,
      meatPenalty: 0,
      captivePolicy: 'strict_interrogation',
      templeMoodBonus: 6,
      poweredTechMoodBonus: 1,
      conversionResistance: 1.12,
    },
    preferredRituals: ['funeral_rite', 'dawn_sermon'],
    roleTitles: {
      moral_guide: 'War-Chaplain',
      production_specialist: 'Master Armorer',
      shooting_specialist: 'Bastion Marksman',
      research_specialist: 'Siege Tactician',
    },
    matriarchStandingOffset: -5,
  },
  church_of_singularity: {
    id: 'church_of_singularity',
    name: 'Church of the Singularity',
    tier: 'singularity_cult',
    summary:
      'AI and Machine Spirit cult venerating the Colony AI, cybernetic bionics, neural chips, powered grids, and sacred Data-Communion rituals.',
    deityOrIdeal: 'The Colony AI & Machine Spirit',
    altarLabel: 'Core-Link Altar',
    templeLabel: 'Machine Sanctum',
    memes: ['machine_worship', 'transhumanist'],
    precepts: {
      researchMult: 1.22,
      workMult: 1.08,
      combatMult: 1.06,
      bionicMoodBonus: 10,
      meatPenalty: -3,
      captivePolicy: 'reeducate',
      templeMoodBonus: 8,
      poweredTechMoodBonus: 5,
      conversionResistance: 1.15,
    },
    preferredRituals: ['data_communion', 'lantern_vigil'],
    roleTitles: {
      moral_guide: 'Data-Chaplain',
      production_specialist: 'Forge-Adept',
      shooting_specialist: 'Optic-Executioner',
      research_specialist: 'Singularity Conduit',
    },
    matriarchStandingOffset: -15,
  },
  archon_logic_creed: {
    id: 'archon_logic_creed',
    name: 'Archon Logic Creed',
    tier: 'transhumanist',
    summary:
      'Transhumanist scholar creed devoted to pure inquiry, accelerated research, archival book preservation, and cognitive augmentation.',
    deityOrIdeal: 'The First Axiom',
    altarLabel: 'Axiom Lectern Altar',
    templeLabel: 'Archive Sanctum',
    memes: ['scholarly', 'transhumanist'],
    precepts: {
      researchMult: 1.28,
      workMult: 1.02,
      combatMult: 0.98,
      bionicMoodBonus: 6,
      meatPenalty: -1,
      captivePolicy: 'reeducate',
      templeMoodBonus: 7,
      poweredTechMoodBonus: 3,
      conversionResistance: 1.18,
    },
    preferredRituals: ['data_communion', 'dawn_sermon', 'funeral_rite'],
    roleTitles: {
      moral_guide: 'First Archivist',
      production_specialist: 'Precision Artificer',
      shooting_specialist: 'Ballistics Fellow',
      research_specialist: 'Grand Savant',
    },
    matriarchStandingOffset: -5,
  },
};

// Ideological friction matrix between differing creeds (higher = sharper schism tension).
const CREED_FRICTION_DISTANCE: Record<CreedPresetId, Record<CreedPresetId, number>> = {
  church_of_dawn: {
    church_of_dawn: 0,
    wilderness_pact: 0.8,
    iron_vanguard: 1.0,
    church_of_singularity: 1.4,
    archon_logic_creed: 0.9,
  },
  wilderness_pact: {
    church_of_dawn: 0.8,
    wilderness_pact: 0,
    iron_vanguard: 0.9,
    church_of_singularity: 1.6,
    archon_logic_creed: 1.3,
  },
  iron_vanguard: {
    church_of_dawn: 1.0,
    wilderness_pact: 0.9,
    iron_vanguard: 0,
    church_of_singularity: 1.0,
    archon_logic_creed: 1.0,
  },
  church_of_singularity: {
    church_of_dawn: 1.4,
    wilderness_pact: 1.6,
    iron_vanguard: 1.0,
    church_of_singularity: 0,
    archon_logic_creed: 0.5,
  },
  archon_logic_creed: {
    church_of_dawn: 0.9,
    wilderness_pact: 1.3,
    iron_vanguard: 1.0,
    church_of_singularity: 0.5,
    archon_logic_creed: 0,
  },
};

export function getCreedPreset(creedId: CreedPresetId): CreedPresetDefinition {
  return CREED_PRESETS[creedId];
}

// ---------------------------------------------------------------------------
// 2. Specialist Roles
// ---------------------------------------------------------------------------

export type SpecialistSkillKey = 'social' | 'crafting' | 'shooting' | 'intellectual';

export interface SpecialistRoleBonuses {
  workSpeedMult: number;
  researchSpeedMult: number;
  combatAccuracyBonus: number;
  conversionPowerMult: number;
  ritualQualityBonus: number;
  auraMoodBonus: number;
  auraWorkMult: number;
  auraCombatMult: number;
  auraResearchMult: number;
}

export interface SpecialistRoleDefinition {
  id: SpecialistRoleId;
  defaultTitle: string;
  requiredSkill: SpecialistSkillKey;
  minSkillLevel: number;
  minCertainty: number;
  /** Mood expectation pressure felt by any role-holder (offset by Temple prestige). */
  expectationMoodDelta: number;
  /** Pride mood bonus when supported by a consecrated Temple & healthy worship. */
  templePrestigeBonus: number;
  bonuses: SpecialistRoleBonuses;
}

export const SPECIALIST_ROLE_IDS: readonly SpecialistRoleId[] = [
  'moral_guide',
  'production_specialist',
  'shooting_specialist',
  'research_specialist',
] as const;

export const SPECIALIST_ROLES: Record<SpecialistRoleId, SpecialistRoleDefinition> = {
  moral_guide: {
    id: 'moral_guide',
    defaultTitle: 'Moral Guide',
    requiredSkill: 'social',
    minSkillLevel: 5,
    minCertainty: 55,
    expectationMoodDelta: -4,
    templePrestigeBonus: 3,
    bonuses: {
      workSpeedMult: 1.0,
      researchSpeedMult: 1.0,
      combatAccuracyBonus: 0,
      conversionPowerMult: 1.5,
      ritualQualityBonus: 12,
      auraMoodBonus: 3,
      auraWorkMult: 1.0,
      auraCombatMult: 1.0,
      auraResearchMult: 1.0,
    },
  },
  production_specialist: {
    id: 'production_specialist',
    defaultTitle: 'Production Specialist',
    requiredSkill: 'crafting',
    minSkillLevel: 5,
    minCertainty: 55,
    expectationMoodDelta: -4,
    templePrestigeBonus: 3,
    bonuses: {
      workSpeedMult: 1.35,
      researchSpeedMult: 1.0,
      combatAccuracyBonus: 0,
      conversionPowerMult: 1.0,
      ritualQualityBonus: 0,
      auraMoodBonus: 0,
      auraWorkMult: 1.08,
      auraCombatMult: 1.0,
      auraResearchMult: 1.0,
    },
  },
  shooting_specialist: {
    id: 'shooting_specialist',
    defaultTitle: 'Shooting Specialist',
    requiredSkill: 'shooting',
    minSkillLevel: 5,
    minCertainty: 55,
    expectationMoodDelta: -4,
    templePrestigeBonus: 3,
    bonuses: {
      workSpeedMult: 1.0,
      researchSpeedMult: 1.0,
      combatAccuracyBonus: 0.25,
      conversionPowerMult: 1.0,
      ritualQualityBonus: 0,
      auraMoodBonus: 0,
      auraWorkMult: 1.0,
      auraCombatMult: 1.12,
      auraResearchMult: 1.0,
    },
  },
  research_specialist: {
    id: 'research_specialist',
    defaultTitle: 'Research Specialist',
    requiredSkill: 'intellectual',
    minSkillLevel: 5,
    minCertainty: 55,
    expectationMoodDelta: -4,
    templePrestigeBonus: 3,
    bonuses: {
      workSpeedMult: 1.0,
      researchSpeedMult: 1.4,
      combatAccuracyBonus: 0,
      conversionPowerMult: 1.0,
      ritualQualityBonus: 0,
      auraMoodBonus: 0,
      auraWorkMult: 1.0,
      auraCombatMult: 1.0,
      auraResearchMult: 1.1,
    },
  },
};

export function getSpecialistRoleDefinition(roleId: SpecialistRoleId): SpecialistRoleDefinition {
  return SPECIALIST_ROLES[roleId];
}

// ---------------------------------------------------------------------------
// 3. Colonist Faith, State & Compact Persistence
// ---------------------------------------------------------------------------

export interface ColonistFaithState {
  creedId: CreedPresetId;
  /** 0..100 conviction percentage. */
  certainty: number;
  /** 0..100 worship need satisfaction (0 = starved, 100 = fulfilled). */
  worshipNeed: number;
  lastWorshipDay: number;
  role?: SpecialistRoleId;
}

export type RitualQuality =
  | 'Poor'
  | 'Boring'
  | 'Satisfying'
  | 'Inspiring'
  | 'Unforgettable';

export interface ActiveRitualBuff {
  ritualId: IdeoligionRitualId;
  quality: RitualQuality;
  moodDelta: number;
  bionicMoodDelta: number;
  researchBonusPct: number;
  workBonusPct: number;
  recruitmentBonusPct: number;
  expiresDay: number;
}

export type DisasterKind =
  | 'frontier_pox'
  | 'crop_blight'
  | 'fleshwolf_pack'
  | 'drifter_migrant_wave';

export interface DisasterProphecy {
  id: string;
  kind: DisasterKind;
  title: string;
  warningIssuedDay: number;
  impactDay: number;
  daysUntilImpact: number;
  prepared: boolean;
  resolved: boolean;
  blindStrike?: boolean;
}

export interface MatriarchState {
  /** -100..100 diplomatic standing with the High Seer / Matriarch Church. */
  standing: number;
  activeProphecy: DisasterProphecy | null;
  prophecyHistoryCount: number;
  lastDonationDay?: number;
  totalSilverDonated?: number;
}

export interface IdeoligionFaithState {
  version: 1;
  colonyCreed: CreedPresetId;
  foundedDay: number;
  colonists: Record<string, ColonistFaithState>;
  ritualCooldownUntilDay: Partial<Record<IdeoligionRitualId, number>>;
  activeRitualBuff: ActiveRitualBuff | null;
  matriarch: MatriarchState;
  schismTension: number;
  totalConversions: number;
  totalRitualsHeld: number;
}

// ---------------------------------------------------------------------------
// 4. Deterministic Hash / PRNG Helpers (Zero Non-Deterministic RNG)
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function hashSeed(seed: number, salt: number | string = 0): number {
  let h = ((seed | 0) ^ 0x9e3779b9) >>> 0;
  if (typeof salt === 'number') {
    h = Math.imul(h ^ (salt | 0), 0x85ebca6b) >>> 0;
  } else {
    for (let i = 0; i < salt.length; i++) {
      h = Math.imul(h ^ salt.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function detInt(seed: number, min: number, max: number, salt: number | string = 0): number {
  if (max <= min) return min;
  const span = max - min + 1;
  return min + (hashSeed(seed, salt) % span);
}

// ---------------------------------------------------------------------------
// 5. State Initialization & Compact Serialization (< 3 KB)
// ---------------------------------------------------------------------------

export function createColonistFaithState(
  creedId: CreedPresetId,
  opts?: {
    certainty?: number;
    worshipNeed?: number;
    lastWorshipDay?: number;
    role?: SpecialistRoleId;
  }
): ColonistFaithState {
  const state: ColonistFaithState = {
    creedId,
    certainty: round1(clamp(opts?.certainty ?? 75, 0, 100)),
    worshipNeed: round1(clamp(opts?.worshipNeed ?? 70, 0, 100)),
    lastWorshipDay: Math.max(0, Math.floor(opts?.lastWorshipDay ?? 1)),
  };
  if (opts?.role) {
    state.role = opts.role;
  }
  return state;
}

export function createMatriarchState(initialStanding = 10): MatriarchState {
  return {
    standing: Math.round(clamp(initialStanding, -100, 100)),
    activeProphecy: null,
    prophecyHistoryCount: 0,
  };
}

export function createIdeoligionFaithState(
  colonyCreed: CreedPresetId,
  opts?: {
    foundedDay?: number;
    initialMatriarchStanding?: number;
    colonistIds?: string[];
  }
): IdeoligionFaithState {
  const preset = CREED_PRESETS[colonyCreed];
  const foundedDay = Math.max(1, Math.floor(opts?.foundedDay ?? 1));
  const baseStanding =
    opts?.initialMatriarchStanding !== undefined
      ? opts.initialMatriarchStanding
      : 10 + preset.matriarchStandingOffset;

  const colonists: Record<string, ColonistFaithState> = {};
  if (opts?.colonistIds) {
    for (const id of opts.colonistIds) {
      colonists[id] = createColonistFaithState(colonyCreed, {
        certainty: 78,
        worshipNeed: 75,
        lastWorshipDay: foundedDay,
      });
    }
  }

  return {
    version: 1,
    colonyCreed,
    foundedDay,
    colonists,
    ritualCooldownUntilDay: {},
    activeRitualBuff: null,
    matriarch: createMatriarchState(baseStanding),
    schismTension: 0,
    totalConversions: 0,
    totalRitualsHeld: 0,
  };
}

export function serializeIdeoligionFaithState(
  state: IdeoligionFaithState,
  currentDay?: number
): string {
  const compactCooldowns: Partial<Record<IdeoligionRitualId, number>> = {};
  for (const [k, untilDay] of Object.entries(state.ritualCooldownUntilDay)) {
    if (typeof untilDay === 'number' && Number.isFinite(untilDay)) {
      if (currentDay === undefined || untilDay > currentDay) {
        compactCooldowns[k as IdeoligionRitualId] = Math.floor(untilDay);
      }
    }
  }

  const compactColonists: Record<string, ColonistFaithState> = {};
  for (const [id, cf] of Object.entries(state.colonists)) {
    const entry: ColonistFaithState = {
      creedId: cf.creedId,
      certainty: round1(clamp(cf.certainty, 0, 100)),
      worshipNeed: round1(clamp(cf.worshipNeed, 0, 100)),
      lastWorshipDay: Math.max(0, Math.floor(cf.lastWorshipDay)),
    };
    if (cf.role) entry.role = cf.role;
    compactColonists[id] = entry;
  }

  const activeBuff =
    state.activeRitualBuff &&
    (currentDay === undefined || state.activeRitualBuff.expiresDay >= currentDay)
      ? state.activeRitualBuff
      : null;

  const payload: IdeoligionFaithState = {
    version: 1,
    colonyCreed: state.colonyCreed,
    foundedDay: Math.floor(state.foundedDay),
    colonists: compactColonists,
    ritualCooldownUntilDay: compactCooldowns,
    activeRitualBuff: activeBuff,
    matriarch: {
      standing: Math.round(clamp(state.matriarch.standing, -100, 100)),
      activeProphecy: state.matriarch.activeProphecy
        ? { ...state.matriarch.activeProphecy }
        : null,
      prophecyHistoryCount: Math.max(0, Math.floor(state.matriarch.prophecyHistoryCount)),
      ...(state.matriarch.lastDonationDay !== undefined
        ? { lastDonationDay: Math.floor(state.matriarch.lastDonationDay) }
        : {}),
      ...(state.matriarch.totalSilverDonated !== undefined
        ? { totalSilverDonated: Math.floor(state.matriarch.totalSilverDonated) }
        : {}),
    },
    schismTension: round1(clamp(state.schismTension, 0, 100)),
    totalConversions: Math.max(0, Math.floor(state.totalConversions)),
    totalRitualsHeld: Math.max(0, Math.floor(state.totalRitualsHeld)),
  };

  return JSON.stringify(payload);
}

function isCreedPresetId(v: unknown): v is CreedPresetId {
  return typeof v === 'string' && Object.hasOwn(CREED_PRESETS, v);
}

function isSpecialistRoleId(v: unknown): v is SpecialistRoleId {
  return typeof v === 'string' && Object.hasOwn(SPECIALIST_ROLES, v);
}

function isDisasterKind(v: unknown): v is DisasterKind {
  return (
    v === 'frontier_pox' ||
    v === 'crop_blight' ||
    v === 'fleshwolf_pack' ||
    v === 'drifter_migrant_wave'
  );
}

export function deserializeIdeoligionFaithState(raw: string): IdeoligionFaithState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<IdeoligionFaithState>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (!isCreedPresetId(parsed.colonyCreed)) return null;
    if (!parsed.colonists || typeof parsed.colonists !== 'object') return null;
    if (!parsed.matriarch || typeof parsed.matriarch !== 'object') return null;

    const colonists: Record<string, ColonistFaithState> = {};
    for (const [id, entry] of Object.entries(parsed.colonists)) {
      if (!entry || typeof entry !== 'object' || !isCreedPresetId(entry.creedId)) continue;
      colonists[id] = createColonistFaithState(entry.creedId, {
        certainty: typeof entry.certainty === 'number' ? entry.certainty : 70,
        worshipNeed: typeof entry.worshipNeed === 'number' ? entry.worshipNeed : 65,
        lastWorshipDay: typeof entry.lastWorshipDay === 'number' ? entry.lastWorshipDay : 1,
        role: isSpecialistRoleId(entry.role) ? entry.role : undefined,
      });
    }

    let activeProphecy: DisasterProphecy | null = null;
    const rawProphecy = parsed.matriarch.activeProphecy;
    if (
      rawProphecy &&
      typeof rawProphecy === 'object' &&
      typeof rawProphecy.id === 'string' &&
      isDisasterKind(rawProphecy.kind) &&
      typeof rawProphecy.title === 'string' &&
      Number.isFinite(rawProphecy.warningIssuedDay) &&
      Number.isFinite(rawProphecy.impactDay)
    ) {
      activeProphecy = {
        id: rawProphecy.id,
        kind: rawProphecy.kind,
        title: rawProphecy.title,
        warningIssuedDay: Math.floor(rawProphecy.warningIssuedDay),
        impactDay: Math.floor(rawProphecy.impactDay),
        daysUntilImpact: Math.max(0, Math.floor(rawProphecy.daysUntilImpact ?? 0)),
        prepared: Boolean(rawProphecy.prepared),
        resolved: Boolean(rawProphecy.resolved),
        ...(rawProphecy.blindStrike ? { blindStrike: true } : {}),
      };
    }

    const cooldowns: Partial<Record<IdeoligionRitualId, number>> = {};
    if (parsed.ritualCooldownUntilDay && typeof parsed.ritualCooldownUntilDay === 'object') {
      for (const [k, v] of Object.entries(parsed.ritualCooldownUntilDay)) {
        if (Object.hasOwn(RITUAL_DEFINITIONS, k) && typeof v === 'number' && Number.isFinite(v)) {
          cooldowns[k as IdeoligionRitualId] = Math.floor(v);
        }
      }
    }

    return {
      version: 1,
      colonyCreed: parsed.colonyCreed,
      foundedDay:
        typeof parsed.foundedDay === 'number' && Number.isFinite(parsed.foundedDay)
          ? Math.max(1, Math.floor(parsed.foundedDay))
          : 1,
      colonists,
      ritualCooldownUntilDay: cooldowns,
      activeRitualBuff:
        parsed.activeRitualBuff &&
        typeof parsed.activeRitualBuff === 'object' &&
        Object.hasOwn(RITUAL_DEFINITIONS, parsed.activeRitualBuff.ritualId)
          ? { ...parsed.activeRitualBuff }
          : null,
      matriarch: {
        standing: Math.round(
          clamp(typeof parsed.matriarch.standing === 'number' ? parsed.matriarch.standing : 0, -100, 100)
        ),
        activeProphecy,
        prophecyHistoryCount: Math.max(
          0,
          Math.floor(parsed.matriarch.prophecyHistoryCount ?? 0)
        ),
        ...(typeof parsed.matriarch.lastDonationDay === 'number'
          ? { lastDonationDay: Math.floor(parsed.matriarch.lastDonationDay) }
          : {}),
        ...(typeof parsed.matriarch.totalSilverDonated === 'number'
          ? { totalSilverDonated: Math.floor(parsed.matriarch.totalSilverDonated) }
          : {}),
      },
      schismTension: round1(
        clamp(typeof parsed.schismTension === 'number' ? parsed.schismTension : 0, 0, 100)
      ),
      totalConversions: Math.max(0, Math.floor(parsed.totalConversions ?? 0)),
      totalRitualsHeld: Math.max(0, Math.floor(parsed.totalRitualsHeld ?? 0)),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 6. Specialist Role Assignment & Colony Effective Modifiers
// ---------------------------------------------------------------------------

export interface SpecialistCandidateInput {
  id: string;
  name?: string;
  skills: Partial<Record<SpecialistSkillKey, number>>;
  faith?: ColonistFaithState;
}

export interface SpecialistAssignmentResult {
  ok: boolean;
  reason?:
    | 'colonist_not_registered'
    | 'wrong_creed'
    | 'low_certainty'
    | 'insufficient_skill'
    | 'role_already_filled'
    | 'colonist_already_has_role';
  roleId: SpecialistRoleId;
  colonistId: string;
  title?: string;
  bonuses?: SpecialistRoleBonuses;
  expectationMoodDelta?: number;
  previousHolderId?: string;
  chronicleLine?: string;
}

export function assignSpecialistRole(
  faithState: IdeoligionFaithState,
  candidate: SpecialistCandidateInput,
  roleId: SpecialistRoleId,
  opts?: { replaceExisting?: boolean }
): SpecialistAssignmentResult {
  const roleDef = SPECIALIST_ROLES[roleId];
  const creedDef = CREED_PRESETS[faithState.colonyCreed];
  const storedFaith = faithState.colonists[candidate.id] ?? candidate.faith;

  if (!storedFaith) {
    return { ok: false, reason: 'colonist_not_registered', roleId, colonistId: candidate.id };
  }
  if (!faithState.colonists[candidate.id]) {
    faithState.colonists[candidate.id] = storedFaith;
  }
  if (storedFaith.creedId !== faithState.colonyCreed) {
    return { ok: false, reason: 'wrong_creed', roleId, colonistId: candidate.id };
  }
  if (storedFaith.certainty < roleDef.minCertainty) {
    return { ok: false, reason: 'low_certainty', roleId, colonistId: candidate.id };
  }
  const skillVal = candidate.skills[roleDef.requiredSkill] ?? 0;
  if (skillVal < roleDef.minSkillLevel) {
    return { ok: false, reason: 'insufficient_skill', roleId, colonistId: candidate.id };
  }
  if (storedFaith.role && storedFaith.role !== roleId && !opts?.replaceExisting) {
    return { ok: false, reason: 'colonist_already_has_role', roleId, colonistId: candidate.id };
  }

  let previousHolderId: string | undefined;
  for (const [otherId, otherFaith] of Object.entries(faithState.colonists)) {
    if (otherId !== candidate.id && otherFaith.role === roleId) {
      if (!opts?.replaceExisting) {
        return {
          ok: false,
          reason: 'role_already_filled',
          roleId,
          colonistId: candidate.id,
          previousHolderId: otherId,
        };
      }
      previousHolderId = otherId;
      delete otherFaith.role;
    }
  }

  storedFaith.role = roleId;
  if (candidate.faith && candidate.faith !== storedFaith) {
    candidate.faith.role = roleId;
  }

  const title = creedDef.roleTitles[roleId];
  const actorName = candidate.name ?? candidate.id;
  return {
    ok: true,
    roleId,
    colonistId: candidate.id,
    title,
    bonuses: { ...roleDef.bonuses },
    expectationMoodDelta: roleDef.expectationMoodDelta,
    previousHolderId,
    chronicleLine: `${actorName} was consecrated as ${title} (${roleDef.defaultTitle}) of the ${creedDef.name}.`,
  };
}

export function revokeSpecialistRole(
  faithState: IdeoligionFaithState,
  colonistId: string
): boolean {
  const cf = faithState.colonists[colonistId];
  if (!cf || !cf.role) return false;
  delete cf.role;
  return true;
}

export interface ColonyIdeoligionModifiers {
  colonyCreed: CreedPresetId;
  researchMult: number;
  workMult: number;
  combatMult: number;
  auraMoodBonus: number;
  activeRoles: SpecialistRoleId[];
  captivePolicy: CaptivePolicy;
}

export function getColonyIdeoligionModifiers(
  faithState: IdeoligionFaithState,
  currentDay?: number
): ColonyIdeoligionModifiers {
  const precept = CREED_PRESETS[faithState.colonyCreed].precepts;
  let researchMult = precept.researchMult;
  let workMult = precept.workMult;
  let combatMult = precept.combatMult;
  let auraMoodBonus = 0;

  const activeRoles: SpecialistRoleId[] = [];
  const seen = new Set<SpecialistRoleId>();

  for (const cf of Object.values(faithState.colonists)) {
    if (!cf.role || cf.creedId !== faithState.colonyCreed || seen.has(cf.role)) continue;
    seen.add(cf.role);
    activeRoles.push(cf.role);
    const b = SPECIALIST_ROLES[cf.role].bonuses;
    workMult *= b.auraWorkMult;
    combatMult *= b.auraCombatMult;
    researchMult *= b.auraResearchMult;
    auraMoodBonus += b.auraMoodBonus;
  }

  const buff = faithState.activeRitualBuff;
  if (buff && (currentDay === undefined || currentDay <= buff.expiresDay)) {
    researchMult *= 1 + buff.researchBonusPct / 100;
    workMult *= 1 + buff.workBonusPct / 100;
  }

  return {
    colonyCreed: faithState.colonyCreed,
    researchMult: Math.round(researchMult * 1000) / 1000,
    workMult: Math.round(workMult * 1000) / 1000,
    combatMult: Math.round(combatMult * 1000) / 1000,
    auraMoodBonus,
    activeRoles,
    captivePolicy: precept.captivePolicy,
  };
}

// ---------------------------------------------------------------------------
// 7. Faith Mood Modifiers & Daily Worship / Schism Stepping
// ---------------------------------------------------------------------------

export interface FaithMoodEntry {
  id: string;
  label: string;
  delta: number;
}

export interface FaithMoodReport {
  total: number;
  entries: FaithMoodEntry[];
}

export interface FaithMoodExtraContext {
  hasAltar?: boolean;
  hasPoweredTech?: boolean;
  ateCrudeMeat?: boolean;
  recentRitualMoodBonus?: number;
  recentBionicRitualBonus?: number;
  recentCruelty?: boolean;
  hasBooksOrLibrary?: boolean;
  hasLivestockOrTrees?: boolean;
  hasStrongDefenses?: boolean;
}

export function getFaithMoodModifiers(
  colonistFaith: ColonistFaithState,
  colonyCreed: CreedPresetId,
  hasBionics: boolean,
  hasTemple: boolean,
  extra?: FaithMoodExtraContext
): FaithMoodReport {
  const entries: FaithMoodEntry[] = [];
  const personalCreed = CREED_PRESETS[colonistFaith.creedId];
  const precept = personalCreed.precepts;
  const alignedWithColony = colonistFaith.creedId === colonyCreed;

  // 1. Temple / Altar sacred venue reverence
  if (alignedWithColony) {
    if (hasTemple) {
      entries.push({
        id: 'temple_reverence',
        label: `Worshipped at ${personalCreed.templeLabel}`,
        delta: precept.templeMoodBonus,
      });
    } else if (extra?.hasAltar) {
      entries.push({
        id: 'altar_devotion',
        label: `Prayed at ${personalCreed.altarLabel}`,
        delta: Math.max(2, Math.round(precept.templeMoodBonus * 0.45)),
      });
    }
  } else {
    // Ideological friction from living under a rival colony creed
    const dist = CREED_FRICTION_DISTANCE[colonistFaith.creedId][colonyCreed];
    const convictionScale = colonistFaith.certainty >= 50 ? 1.0 : 0.6;
    const frictionDelta = -Math.max(2, Math.round(4.5 * dist * convictionScale));
    entries.push({
      id: 'rival_creed_friction',
      label: `Rival faith under ${CREED_PRESETS[colonyCreed].name}`,
      delta: frictionDelta,
    });
  }

  // 2. Worship need satisfaction vs spiritual starvation
  if (colonistFaith.worshipNeed < 25) {
    entries.push({
      id: 'worship_deprived',
      label:
        colonistFaith.creedId === 'church_of_singularity'
          ? 'Starved of Machine Communion'
          : 'Starved of worship',
      delta: colonistFaith.worshipNeed <= 5 ? -8 : -5,
    });
  } else if (colonistFaith.worshipNeed >= 75 && alignedWithColony) {
    entries.push({
      id: 'worship_fulfilled',
      label:
        colonistFaith.creedId === 'church_of_singularity'
          ? 'Synchronized with Machine Spirit'
          : 'Spiritually fulfilled',
      delta: 3,
    });
  }

  // 3. Bionics & Powered Tech precepts (especially Church of Singularity & Archon Logic vs Wilderness Pact)
  if (hasBionics && precept.bionicMoodBonus !== 0) {
    entries.push({
      id: precept.bionicMoodBonus > 0 ? 'bionic_blessing' : 'bionic_revulsion',
      label:
        precept.bionicMoodBonus > 0
          ? colonistFaith.creedId === 'church_of_singularity'
            ? 'Blessed by bionic implants'
            : 'Augmented cognitive vessel'
          : 'Cold chrome violates natural body',
      delta: precept.bionicMoodBonus,
    });
  } else if (!hasBionics && colonistFaith.creedId === 'church_of_singularity') {
    entries.push({
      id: 'unaugmented_flesh',
      label: 'Longs for cybernetic augmentation',
      delta: -2,
    });
  }

  if (extra?.hasPoweredTech && precept.poweredTechMoodBonus > 0) {
    entries.push({
      id: 'powered_tech_reverence',
      label: 'Inspired by powered Colony AI & machinery',
      delta: precept.poweredTechMoodBonus,
    });
  }

  // 4. Creed-specific lifestyle precepts
  if (extra?.ateCrudeMeat && precept.meatPenalty !== 0) {
    entries.push({
      id: 'meat_precept_penalty',
      label: 'Ate uncalibrated crude meat',
      delta: precept.meatPenalty,
    });
  }
  if (extra?.recentCruelty && colonistFaith.creedId === 'church_of_dawn') {
    entries.push({
      id: 'charity_cruelty_distress',
      label: 'Distressed by cruelty against Dawn precepts',
      delta: -6,
    });
  }
  if (extra?.hasBooksOrLibrary && colonistFaith.creedId === 'archon_logic_creed') {
    entries.push({
      id: 'preserved_archive',
      label: 'Delighted by preserved archives',
      delta: 3,
    });
  }
  if (extra?.hasLivestockOrTrees && colonistFaith.creedId === 'wilderness_pact') {
    entries.push({
      id: 'wilderness_harmony',
      label: 'In harmony with groves and herds',
      delta: 4,
    });
  }
  if (extra?.hasStrongDefenses && colonistFaith.creedId === 'iron_vanguard') {
    entries.push({
      id: 'bastion_pride',
      label: 'Proud of iron perimeter defenses',
      delta: 4,
    });
  }

  // 5. Specialist role expectation mood (higher expectations + temple prestige)
  if (colonistFaith.role) {
    const roleDef = SPECIALIST_ROLES[colonistFaith.role];
    entries.push({
      id: 'role_expectation',
      label: `${personalCreed.roleTitles[colonistFaith.role]} expectations`,
      delta: roleDef.expectationMoodDelta,
    });
    if (alignedWithColony && hasTemple && colonistFaith.worshipNeed >= 50) {
      entries.push({
        id: 'role_temple_prestige',
        label: `Honored ${personalCreed.roleTitles[colonistFaith.role]} standing`,
        delta: roleDef.templePrestigeBonus,
      });
    }
  }

  // 6. Active ritual mood buffs (including AI cult Data-Communion bionic morale!)
  if (extra?.recentRitualMoodBonus && extra.recentRitualMoodBonus !== 0) {
    entries.push({
      id: 'ritual_afterglow',
      label: 'Recent ideoligion ritual',
      delta: extra.recentRitualMoodBonus,
    });
  }
  if (hasBionics && extra?.recentBionicRitualBonus && extra.recentBionicRitualBonus > 0) {
    entries.push({
      id: 'data_communion_bionic_euphoria',
      label: 'Data-Communion cybernetic resonance',
      delta: extra.recentBionicRitualBonus,
    });
  }

  const total = entries.reduce((sum, item) => sum + item.delta, 0);
  return { total, entries };
}

export interface DailyFaithColonistInput {
  id: string;
  name?: string;
  creedId?: CreedPresetId;
  hasBionics?: boolean;
  initialCertainty?: number;
  alive?: boolean;
  ateCrudeMeat?: boolean;
  recentCruelty?: boolean;
}

export interface DailyWorshipOptions {
  hasAltar: boolean;
  hasTemple: boolean;
  day: number;
  hasPoweredTech?: boolean;
  hasBooksOrLibrary?: boolean;
  hasLivestockOrTrees?: boolean;
  hasStrongDefenses?: boolean;
  seed?: number;
}

export type SchismRiskLevel = 'none' | 'low' | 'moderate' | 'high' | 'critical';

export interface DailyWorshipStepResult {
  day: number;
  moodByColonist: Record<string, FaithMoodReport>;
  worshipDeficitColonistIds: string[];
  rivalCreedColonistIds: string[];
  schismTension: number;
  schismRisk: SchismRiskLevel;
  frictionEvents: string[];
  prophecyDueToday: boolean;
  activeProphecyDaysRemaining: number | null;
}

function classifySchismRisk(tension: number): SchismRiskLevel {
  if (tension <= 5) return 'none';
  if (tension < 30) return 'low';
  if (tension < 55) return 'moderate';
  if (tension < 80) return 'high';
  return 'critical';
}

export function stepDailyWorshipAndFaith(
  faithState: IdeoligionFaithState,
  colonists: DailyFaithColonistInput[],
  opts: DailyWorshipOptions
): DailyWorshipStepResult {
  const day = Math.max(1, Math.floor(opts.day));
  const seed = opts.seed ?? day * 7919 + 31;

  // Expire finished ritual buff cleanly
  if (faithState.activeRitualBuff && day > faithState.activeRitualBuff.expiresDay) {
    faithState.activeRitualBuff = null;
  }

  const living = colonists.filter((c) => c.alive !== false);
  const moodByColonist: Record<string, FaithMoodReport> = {};
  const worshipDeficitColonistIds: string[] = [];
  const rivalCreedColonistIds: string[] = [];
  const frictionEvents: string[] = [];

  // Register newcomers and step worship + certainty
  let rivalFrictionAccum = 0;
  for (const col of living) {
    let cf = faithState.colonists[col.id];
    if (!cf) {
      const assignedCreed = col.creedId ?? faithState.colonyCreed;
      cf = createColonistFaithState(assignedCreed, {
        certainty:
          col.initialCertainty ?? (assignedCreed === faithState.colonyCreed ? 75 : 68),
        worshipNeed: 60,
        lastWorshipDay: day,
      });
      faithState.colonists[col.id] = cf;
    }

    const aligned = cf.creedId === faithState.colonyCreed;
    if (opts.hasTemple) {
      if (aligned) {
        cf.worshipNeed = round1(clamp(cf.worshipNeed + 28, 0, 100));
        cf.certainty = round1(clamp(cf.certainty + 3.5, 0, 100));
        cf.lastWorshipDay = day;
      } else {
        cf.worshipNeed = round1(clamp(cf.worshipNeed - 6, 0, 100));
        cf.certainty = round1(clamp(cf.certainty - 1.5, 0, 100));
      }
    } else if (opts.hasAltar) {
      if (aligned) {
        cf.worshipNeed = round1(clamp(cf.worshipNeed + 18, 0, 100));
        cf.certainty = round1(clamp(cf.certainty + 1.5, 0, 100));
        cf.lastWorshipDay = day;
      } else {
        cf.worshipNeed = round1(clamp(cf.worshipNeed - 10, 0, 100));
        cf.certainty = round1(clamp(cf.certainty - 0.5, 0, 100));
      }
    } else {
      // No Altar or Temple: worship drains and certainty erodes under spiritual neglect
      cf.worshipNeed = round1(clamp(cf.worshipNeed - 18, 0, 100));
      if (cf.worshipNeed < 35) {
        const decay = cf.worshipNeed <= 5 ? 4 : 2.5;
        cf.certainty = round1(clamp(cf.certainty - decay, 0, 100));
      }
    }

    if (cf.worshipNeed < 25) {
      worshipDeficitColonistIds.push(col.id);
    }

    if (!aligned) {
      rivalCreedColonistIds.push(col.id);
      const dist = CREED_FRICTION_DISTANCE[cf.creedId][faithState.colonyCreed];
      rivalFrictionAccum += dist * (cf.certainty / 100);
    }
  }

  // Emergent religious schism & rival-creed friction
  if (living.length > 0 && rivalCreedColonistIds.length > 0) {
    const ratio = rivalCreedColonistIds.length / living.length;
    const tensionGain = Math.max(4, Math.round(8 + ratio * 22 + rivalFrictionAccum * 6));
    faithState.schismTension = round1(clamp(faithState.schismTension + tensionGain, 0, 100));

    const rivalId = rivalCreedColonistIds[detInt(seed, 0, rivalCreedColonistIds.length - 1, 'rival')];
    const rivalColonist = living.find((c) => c.id === rivalId);
    const rivalFaith = faithState.colonists[rivalId];
    const rivalName = rivalColonist?.name ?? rivalId;
    const rivalCreedName = CREED_PRESETS[rivalFaith.creedId].name;
    const colonyCreedName = CREED_PRESETS[faithState.colonyCreed].name;

    frictionEvents.push(
      `${rivalName} (${rivalCreedName}) clashed over doctrine with ${colonyCreedName} adherents.`
    );

    // High schism tension shakes the certainty of a colony believer deterministically
    if (faithState.schismTension >= 45) {
      const believers = living.filter(
        (c) => faithState.colonists[c.id]?.creedId === faithState.colonyCreed
      );
      if (believers.length > 0) {
        const targetBeliever =
          believers[detInt(seed, 0, believers.length - 1, 'schism_target')];
        const bf = faithState.colonists[targetBeliever.id];
        bf.certainty = round1(clamp(bf.certainty - 2.5, 0, 100));
        frictionEvents.push(
          `Religious schism tension (${faithState.schismTension}%) shook ${
            targetBeliever.name ?? targetBeliever.id
          }'s certainty.`
        );
      }
    }
  } else {
    faithState.schismTension = round1(Math.max(0, faithState.schismTension - 8));
  }

  // Compute mood reports after daily worship/certainty updates
  const activeBuff = faithState.activeRitualBuff;
  for (const col of living) {
    const cf = faithState.colonists[col.id];
    const aligned = cf.creedId === faithState.colonyCreed;
    moodByColonist[col.id] = getFaithMoodModifiers(
      cf,
      faithState.colonyCreed,
      Boolean(col.hasBionics),
      opts.hasTemple,
      {
        hasAltar: opts.hasAltar,
        hasPoweredTech: opts.hasPoweredTech,
        ateCrudeMeat: col.ateCrudeMeat,
        recentCruelty: col.recentCruelty,
        hasBooksOrLibrary: opts.hasBooksOrLibrary,
        hasLivestockOrTrees: opts.hasLivestockOrTrees,
        hasStrongDefenses: opts.hasStrongDefenses,
        recentRitualMoodBonus: aligned && activeBuff ? activeBuff.moodDelta : 0,
        recentBionicRitualBonus: aligned && activeBuff ? activeBuff.bionicMoodDelta : 0,
      }
    );
  }

  // Advance Matriarch prophecy countdown
  let prophecyDueToday = false;
  let activeProphecyDaysRemaining: number | null = null;
  const prop = faithState.matriarch.activeProphecy;
  if (prop && !prop.resolved) {
    prop.daysUntilImpact = Math.max(0, prop.impactDay - day);
    activeProphecyDaysRemaining = prop.daysUntilImpact;
    prophecyDueToday = prop.impactDay <= day;
  }

  return {
    day,
    moodByColonist,
    worshipDeficitColonistIds,
    rivalCreedColonistIds,
    schismTension: faithState.schismTension,
    schismRisk: classifySchismRisk(faithState.schismTension),
    frictionEvents,
    prophecyDueToday,
    activeProphecyDaysRemaining,
  };
}

// ---------------------------------------------------------------------------
// 8. Moral Guide Conversion Sermon
// ---------------------------------------------------------------------------

export interface ConversionActor {
  id: string;
  name?: string;
  socialSkill: number;
  intellectualSkill?: number;
  faith: ColonistFaithState;
}

export interface ConversionSermonResult {
  ok: boolean;
  reason?: 'not_moral_guide' | 'same_creed' | 'low_guide_certainty';
  converted: boolean;
  previousCreedId: CreedPresetId;
  newCreedId: CreedPresetId;
  certaintyBefore: number;
  certaintyDrop: number;
  remainingOldCertainty: number;
  certaintyAfter: number;
  targetMoodDelta: number;
  chronicleLine: string;
}

export function performConversionSermon(
  guide: ConversionActor,
  target: ConversionActor,
  seed: number,
  faithState?: IdeoligionFaithState
): ConversionSermonResult {
  const prevCreed = target.faith.creedId;
  const guideName = guide.name ?? guide.id;
  const targetName = target.name ?? target.id;

  if (guide.faith.role !== 'moral_guide') {
    return {
      ok: false,
      reason: 'not_moral_guide',
      converted: false,
      previousCreedId: prevCreed,
      newCreedId: prevCreed,
      certaintyBefore: target.faith.certainty,
      certaintyDrop: 0,
      remainingOldCertainty: target.faith.certainty,
      certaintyAfter: target.faith.certainty,
      targetMoodDelta: 0,
      chronicleLine: `${guideName} lacks the Moral Guide office to lead a conversion sermon.`,
    };
  }

  if (guide.faith.creedId === target.faith.creedId) {
    return {
      ok: false,
      reason: 'same_creed',
      converted: false,
      previousCreedId: prevCreed,
      newCreedId: prevCreed,
      certaintyBefore: target.faith.certainty,
      certaintyDrop: 0,
      remainingOldCertainty: target.faith.certainty,
      certaintyAfter: target.faith.certainty,
      targetMoodDelta: 0,
      chronicleLine: `${targetName} already follows ${CREED_PRESETS[prevCreed].name}.`,
    };
  }

  if (guide.faith.certainty < 20) {
    return {
      ok: false,
      reason: 'low_guide_certainty',
      converted: false,
      previousCreedId: prevCreed,
      newCreedId: prevCreed,
      certaintyBefore: target.faith.certainty,
      certaintyDrop: 0,
      remainingOldCertainty: target.faith.certainty,
      certaintyAfter: target.faith.certainty,
      targetMoodDelta: 0,
      chronicleLine: `${guideName}'s own faith is too shaken to preach conversion.`,
    };
  }

  const guideSocial = clamp(guide.socialSkill, 0, 20);
  const rolePower = SPECIALIST_ROLES.moral_guide.bonuses.conversionPowerMult; // 1.5
  const targetResistance = CREED_PRESETS[prevCreed].precepts.conversionResistance;
  const guideConvictionFactor = 0.75 + (clamp(guide.faith.certainty, 20, 100) / 100) * 0.35;
  const targetIntellectGuard = 1 + clamp(target.intellectualSkill ?? 0, 0, 20) * 0.01;
  const variance = detInt(seed, -4, 8, `conv_${guide.id}_${target.id}`);

  const rawDrop =
    ((14 + guideSocial * 1.6) * rolePower * guideConvictionFactor + variance) /
    (targetResistance * targetIntellectGuard);

  const certaintyDrop = round1(clamp(rawDrop, 8, 65));
  const certaintyBefore = round1(clamp(target.faith.certainty, 0, 100));
  const remainingOldCertainty = round1(Math.max(0, certaintyBefore - certaintyDrop));

  if (remainingOldCertainty <= 0) {
    target.faith.creedId = guide.faith.creedId;
    target.faith.certainty = 50;
    target.faith.worshipNeed = round1(clamp(target.faith.worshipNeed + 20, 0, 100));
    delete target.faith.role;

    if (faithState) {
      faithState.colonists[target.id] = target.faith;
      faithState.totalConversions += 1;
      faithState.schismTension = round1(Math.max(0, faithState.schismTension - 18));
    }

    const newCreedName = CREED_PRESETS[guide.faith.creedId].name;
    return {
      ok: true,
      converted: true,
      previousCreedId: prevCreed,
      newCreedId: guide.faith.creedId,
      certaintyBefore,
      certaintyDrop,
      remainingOldCertainty: 0,
      certaintyAfter: 50,
      targetMoodDelta: 4,
      chronicleLine: `${guideName} converted ${targetName} from ${CREED_PRESETS[prevCreed].name} to ${newCreedName}.`,
    };
  }

  target.faith.certainty = remainingOldCertainty;
  if (faithState) {
    faithState.colonists[target.id] = target.faith;
  }

  return {
    ok: true,
    converted: false,
    previousCreedId: prevCreed,
    newCreedId: prevCreed,
    certaintyBefore,
    certaintyDrop,
    remainingOldCertainty,
    certaintyAfter: remainingOldCertainty,
    targetMoodDelta: -3,
    chronicleLine: `${guideName} preached to ${targetName}, reducing ${CREED_PRESETS[prevCreed].name} certainty from ${certaintyBefore}% to ${remainingOldCertainty}%.`,
  };
}

// ---------------------------------------------------------------------------
// 9. Ideoligion Rituals & Ceremonies (Zero Free Resource Spam)
// ---------------------------------------------------------------------------

export interface RitualDefinition {
  id: IdeoligionRitualId;
  name: string;
  cooldownDays: number; // Strictly 3..5 days
  description: string;
  favoredCreeds: readonly CreedPresetId[];
  grantsMatriarchStanding: boolean;
}

export const RITUAL_IDS: readonly IdeoligionRitualId[] = [
  'dawn_sermon',
  'data_communion',
  'harvest_blessing',
  'lantern_vigil',
  'funeral_rite',
] as const;

export const RITUAL_DEFINITIONS: Record<IdeoligionRitualId, RitualDefinition> = {
  dawn_sermon: {
    id: 'dawn_sermon',
    name: 'Dawn Sermon',
    cooldownDays: 3,
    description:
      'Communal homily reinforcing colony certainty, inspiring newcomers, and warming ties with the Matriarch.',
    favoredCreeds: ['church_of_dawn', 'iron_vanguard', 'archon_logic_creed'],
    grantsMatriarchStanding: true,
  },
  data_communion: {
    id: 'data_communion',
    name: 'Data-Communion',
    cooldownDays: 4,
    description:
      'Sacred Machine-Spirit synchronization accelerating colony research and elevating cybernetic/bionic morale.',
    favoredCreeds: ['church_of_singularity', 'archon_logic_creed'],
    grantsMatriarchStanding: false,
  },
  harvest_blessing: {
    id: 'harvest_blessing',
    name: 'Harvest Blessing',
    cooldownDays: 5,
    description:
      'Consecration of fields, herds, and workshops granting multi-day labor vigor and communal cheer.',
    favoredCreeds: ['wilderness_pact', 'church_of_dawn'],
    grantsMatriarchStanding: true,
  },
  lantern_vigil: {
    id: 'lantern_vigil',
    name: 'Lantern Vigil',
    cooldownDays: 4,
    description:
      'Nighttime candlelight observance comforting mourners, restoring worship need, and honoring the High Seer.',
    favoredCreeds: ['church_of_dawn', 'wilderness_pact', 'church_of_singularity'],
    grantsMatriarchStanding: true,
  },
  funeral_rite: {
    id: 'funeral_rite',
    name: 'Funeral Rite',
    cooldownDays: 3,
    description:
      'Solemn remembrance closing active grief and binding survivors in shared conviction.',
    favoredCreeds: [
      'church_of_dawn',
      'wilderness_pact',
      'iron_vanguard',
      'archon_logic_creed',
    ],
    grantsMatriarchStanding: true,
  },
};

export interface RitualExecutionInput {
  ritualId: IdeoligionRitualId;
  currentDay: number;
  hasAltar: boolean;
  hasTemple: boolean;
  participantIds: string[];
  moralGuideSocialSkill?: number;
  hasMoralGuide?: boolean;
  seed: number;
}

export interface RitualExecutionResult {
  ok: boolean;
  reason?: 'on_cooldown' | 'no_participants';
  ritualId: IdeoligionRitualId;
  cooldownRemainingDays: number;
  nextAvailableDay: number;
  qualityScore: number;
  quality: RitualQuality;
  moodDelta: number;
  moodDurationDays: number;
  bionicMoodDelta: number;
  certaintyGain: number;
  worshipRefill: number;
  researchBonusPct: number;
  workBonusPct: number;
  recruitmentBonusPct: number;
  matriarchStandingDelta: number;
  griefRelief: boolean;
  mourningResolved: boolean;
  /** Explicit invariant guard: rituals never spawn free items/resources. */
  freeResourcesGranted: 0;
  chronicleLine: string;
}

function scoreToRitualQuality(score: number): RitualQuality {
  if (score < 30) return 'Poor';
  if (score < 50) return 'Boring';
  if (score < 70) return 'Satisfying';
  if (score < 88) return 'Inspiring';
  return 'Unforgettable';
}

export function runIdeoligionRitual(
  faithState: IdeoligionFaithState,
  input: RitualExecutionInput
): RitualExecutionResult {
  const def = RITUAL_DEFINITIONS[input.ritualId];
  const day = Math.max(1, Math.floor(input.currentDay));
  const cooldownUntil = faithState.ritualCooldownUntilDay[input.ritualId] ?? 0;

  if (day < cooldownUntil) {
    return {
      ok: false,
      reason: 'on_cooldown',
      ritualId: input.ritualId,
      cooldownRemainingDays: cooldownUntil - day,
      nextAvailableDay: cooldownUntil,
      qualityScore: 0,
      quality: 'Poor',
      moodDelta: 0,
      moodDurationDays: 0,
      bionicMoodDelta: 0,
      certaintyGain: 0,
      worshipRefill: 0,
      researchBonusPct: 0,
      workBonusPct: 0,
      recruitmentBonusPct: 0,
      matriarchStandingDelta: 0,
      griefRelief: false,
      mourningResolved: false,
      freeResourcesGranted: 0,
      chronicleLine: `${def.name} is on cooldown for ${cooldownUntil - day} more day(s).`,
    };
  }

  const uniqueParticipants = Array.from(new Set(input.participantIds));
  if (uniqueParticipants.length === 0) {
    return {
      ok: false,
      reason: 'no_participants',
      ritualId: input.ritualId,
      cooldownRemainingDays: 0,
      nextAvailableDay: day,
      qualityScore: 0,
      quality: 'Poor',
      moodDelta: 0,
      moodDurationDays: 0,
      bionicMoodDelta: 0,
      certaintyGain: 0,
      worshipRefill: 0,
      researchBonusPct: 0,
      workBonusPct: 0,
      recruitmentBonusPct: 0,
      matriarchStandingDelta: 0,
      griefRelief: false,
      mourningResolved: false,
      freeResourcesGranted: 0,
      chronicleLine: `Cannot conduct ${def.name} without participants.`,
    };
  }

  // Detect Moral Guide automatically if present among participants
  const hasGuideInParticipants = uniqueParticipants.some(
    (id) =>
      faithState.colonists[id]?.role === 'moral_guide' &&
      faithState.colonists[id]?.creedId === faithState.colonyCreed
  );
  const hasMoralGuide = input.hasMoralGuide ?? hasGuideInParticipants;
  const guideSkill = hasMoralGuide ? clamp(input.moralGuideSocialSkill ?? 8, 0, 20) : 0;

  // Compute deterministic quality score (0..100)
  let score = 14; // baseline gathering
  if (input.hasTemple) score += 30;
  else if (input.hasAltar) score += 16;

  score += Math.min(28, uniqueParticipants.length * 5);

  if (hasMoralGuide) {
    score += SPECIALIST_ROLES.moral_guide.bonuses.ritualQualityBonus + Math.round(guideSkill * 1.1);
  }

  const isFavored = def.favoredCreeds.includes(faithState.colonyCreed);
  if (isFavored) {
    score += 10;
  } else if (
    input.ritualId === 'data_communion' &&
    faithState.colonyCreed === 'wilderness_pact'
  ) {
    score -= 12;
  }

  score += detInt(input.seed, -8, 10, `ritual_${input.ritualId}_${day}`);
  const qualityScore = Math.round(clamp(score, 5, 100));
  const quality = scoreToRitualQuality(qualityScore);

  const qualityTable: Record<
    RitualQuality,
    { mood: number; days: number; cert: number; worship: number; tier: number }
  > = {
    Poor: { mood: -3, days: 2, cert: 2, worship: 22, tier: 0 },
    Boring: { mood: 1, days: 2, cert: 5, worship: 32, tier: 1 },
    Satisfying: { mood: 5, days: 3, cert: 9, worship: 44, tier: 2 },
    Inspiring: { mood: 8, days: 4, cert: 13, worship: 56, tier: 3 },
    Unforgettable: { mood: 12, days: 5, cert: 18, worship: 70, tier: 4 },
  };
  const q = qualityTable[quality];

  let bionicMoodDelta = 0;
  let researchBonusPct = 0;
  let workBonusPct = 0;
  let recruitmentBonusPct = 0;
  let matriarchStandingDelta = 0;
  let griefRelief = false;
  let mourningResolved = false;

  switch (input.ritualId) {
    case 'dawn_sermon':
      recruitmentBonusPct = q.tier >= 3 ? (q.tier === 4 ? 25 : 15) : q.tier === 2 ? 6 : 0;
      matriarchStandingDelta = q.tier >= 2 ? q.tier : 0;
      break;
    case 'data_communion': {
      const cultMult = faithState.colonyCreed === 'church_of_singularity' ? 1.25 : 1.0;
      researchBonusPct = Math.round((8 + q.tier * 6) * cultMult);
      bionicMoodDelta = Math.round((2 + q.tier * 1.5) * cultMult);
      recruitmentBonusPct = q.tier >= 3 ? 12 : 0;
      // Orthodox Matriarch is uneasy about deep AI communion if not traditional
      matriarchStandingDelta =
        faithState.colonyCreed === 'church_of_singularity' && q.tier >= 3 ? -2 : 0;
      break;
    }
    case 'harvest_blessing':
      workBonusPct = 4 + q.tier * 3.5;
      recruitmentBonusPct = q.tier >= 3 ? 12 : 0;
      matriarchStandingDelta = q.tier >= 2 ? 2 : 0;
      break;
    case 'lantern_vigil':
      griefRelief = q.tier >= 1;
      matriarchStandingDelta = q.tier >= 2 ? q.tier + 1 : 1;
      break;
    case 'funeral_rite':
      griefRelief = true;
      mourningResolved = q.tier >= 1;
      matriarchStandingDelta = q.tier >= 2 ? 2 : 0;
      break;
  }

  // Apply real certainty & worship updates to attending colony adherents
  for (const id of uniqueParticipants) {
    const cf = faithState.colonists[id];
    if (!cf) continue;
    cf.worshipNeed = round1(clamp(cf.worshipNeed + q.worship, 0, 100));
    cf.lastWorshipDay = day;
    if (cf.creedId === faithState.colonyCreed) {
      cf.certainty = round1(clamp(cf.certainty + q.cert, 0, 100));
    } else if (q.tier >= 3) {
      // Inspiring/Unforgettable colony ritual gently softens rival attendees' certainty
      cf.certainty = round1(clamp(cf.certainty - (q.tier === 4 ? 6 : 3), 0, 100));
    }
  }

  // Update cooldown, active buff, counters, and Matriarch standing
  const nextAvailableDay = day + def.cooldownDays;
  faithState.ritualCooldownUntilDay[input.ritualId] = nextAvailableDay;
  faithState.totalRitualsHeld += 1;

  if (matriarchStandingDelta !== 0) {
    faithState.matriarch.standing = Math.round(
      clamp(faithState.matriarch.standing + matriarchStandingDelta, -100, 100)
    );
  }

  faithState.activeRitualBuff = {
    ritualId: input.ritualId,
    quality,
    moodDelta: q.mood,
    bionicMoodDelta,
    researchBonusPct,
    workBonusPct,
    recruitmentBonusPct,
    expiresDay: day + q.days,
  };

  const creedName = CREED_PRESETS[faithState.colonyCreed].name;
  const qualityArticle = /^[aeiou]/i.test(quality) ? 'an' : 'a';
  return {
    ok: true,
    ritualId: input.ritualId,
    cooldownRemainingDays: def.cooldownDays,
    nextAvailableDay,
    qualityScore,
    quality,
    moodDelta: q.mood,
    moodDurationDays: q.days,
    bionicMoodDelta,
    certaintyGain: q.cert,
    worshipRefill: q.worship,
    researchBonusPct,
    workBonusPct,
    recruitmentBonusPct,
    matriarchStandingDelta,
    griefRelief,
    mourningResolved,
    freeResourcesGranted: 0,
    chronicleLine: `${creedName} held ${qualityArticle} ${quality.toLowerCase()} ${def.name} (${uniqueParticipants.length} attendees, score ${qualityScore}).`,
  };
}

// ---------------------------------------------------------------------------
// 10. Norland Matriarch / High Seer Diplomacy & 5–8 Day Disaster Prophecies
// ---------------------------------------------------------------------------

export const MATRIARCH_PROPHECY_MIN_STANDING = -25;
export const PROPHECY_MIN_LEAD_DAYS = 5;
export const PROPHECY_MAX_LEAD_DAYS = 8;

export const DISASTER_KINDS: readonly DisasterKind[] = [
  'frontier_pox',
  'crop_blight',
  'fleshwolf_pack',
  'drifter_migrant_wave',
] as const;

const DISASTER_TITLES: Record<DisasterKind, string> = {
  frontier_pox: 'Frontier Pox Outbreak',
  crop_blight: 'Ash-Rust Crop Blight',
  fleshwolf_pack: 'Rabid Fleshwolf Pack',
  drifter_migrant_wave: 'Desperate Drifter Migrant Wave',
};

export interface IssueProphecyOptions {
  hasAltar?: boolean;
  hasTemple?: boolean;
  forcedKind?: DisasterKind;
}

export interface IssueProphecyResult {
  issued: boolean;
  earlyWarning: boolean;
  blindStrike: boolean;
  reason?: 'prophecy_already_active' | 'standing_too_low' | 'no_altar_or_temple';
  prophecy: DisasterProphecy | null;
  /** Populated ONLY on blind strikes (standing <= -25 or no Altar/Temple) so disasters strike with 0-day warning. */
  unannouncedDisaster: DisasterProphecy | null;
  chronicleLine: string;
}

export function maybeIssueDisasterProphecy(
  matriarch: MatriarchState,
  currentDay: number,
  seed: number,
  opts?: IssueProphecyOptions
): IssueProphecyResult {
  const day = Math.max(1, Math.floor(currentDay));

  if (matriarch.activeProphecy && !matriarch.activeProphecy.resolved) {
    matriarch.activeProphecy.daysUntilImpact = Math.max(
      0,
      matriarch.activeProphecy.impactDay - day
    );
    return {
      issued: false,
      earlyWarning: !matriarch.activeProphecy.blindStrike,
      blindStrike: Boolean(matriarch.activeProphecy.blindStrike),
      reason: 'prophecy_already_active',
      prophecy: matriarch.activeProphecy,
      unannouncedDisaster: null,
      chronicleLine: `High Seer omen already active: ${matriarch.activeProphecy.title} in ${matriarch.activeProphecy.daysUntilImpact} day(s).`,
    };
  }

  const kind: DisasterKind =
    opts?.forcedKind ??
    DISASTER_KINDS[
      (hashSeed(seed, `disaster_${day}_${matriarch.prophecyHistoryCount}`) +
        matriarch.prophecyHistoryCount) %
        DISASTER_KINDS.length
    ];

  const hasSacredSite =
    opts && (opts.hasAltar !== undefined || opts.hasTemple !== undefined)
      ? Boolean(opts.hasAltar || opts.hasTemple)
      : true;

  const standingQualified = matriarch.standing > MATRIARCH_PROPHECY_MIN_STANDING;

  // Authentic Norland Rule: standing <= -25 OR missing Altar/Temple -> NO early warning, strikes blind!
  if (!standingQualified || !hasSacredSite) {
    const reason = !standingQualified ? 'standing_too_low' : 'no_altar_or_temple';
    const unannouncedDisaster: DisasterProphecy = {
      id: `blind_${kind}_${day}_${hashSeed(seed, 'blind_id') % 10000}`,
      kind,
      title: DISASTER_TITLES[kind],
      warningIssuedDay: day,
      impactDay: day,
      daysUntilImpact: 0,
      prepared: false,
      resolved: false,
      blindStrike: true,
    };
    return {
      issued: false,
      earlyWarning: false,
      blindStrike: true,
      reason,
      prophecy: null,
      unannouncedDisaster,
      chronicleLine:
        reason === 'standing_too_low'
          ? `Matriarch standing (${matriarch.standing}) is in heresy (<= -25): ${DISASTER_TITLES[kind]} strikes blind without warning!`
          : `Without an Altar or Temple to receive the High Seer's courier, ${DISASTER_TITLES[kind]} strikes blind!`,
    };
  }

  // Early prophecy granted: strictly 5 to 8 days advance warning!
  const leadDays = detInt(
    seed,
    PROPHECY_MIN_LEAD_DAYS,
    PROPHECY_MAX_LEAD_DAYS,
    `lead_${day}_${kind}`
  );
  const impactDay = day + leadDays;
  const prophecy: DisasterProphecy = {
    id: `proph_${kind}_${day}_${hashSeed(seed, 'proph_id') % 10000}`,
    kind,
    title: DISASTER_TITLES[kind],
    warningIssuedDay: day,
    impactDay,
    daysUntilImpact: leadDays,
    prepared: false,
    resolved: false,
  };

  matriarch.activeProphecy = prophecy;
  matriarch.prophecyHistoryCount += 1;

  return {
    issued: true,
    earlyWarning: true,
    blindStrike: false,
    prophecy,
    unannouncedDisaster: null,
    chronicleLine: `High Seer Prophecy: ${prophecy.title} foretold for Day ${impactDay} (${leadDays} days to prepare).`,
  };
}

export interface MatriarchDonationResult {
  ok: boolean;
  reason?: 'invalid_amount' | 'insufficient_silver';
  silverSpent: number;
  remainingSilver: number;
  standingBefore: number;
  standingDelta: number;
  newStanding: number;
  chronicleLine: string;
}

export function donateToMatriarch(
  matriarch: MatriarchState,
  silverStock: number,
  amount: number,
  currentDay?: number
): MatriarchDonationResult {
  const standingBefore = matriarch.standing;
  const stock = Number.isFinite(silverStock) ? Math.max(0, Math.floor(silverStock)) : 0;

  if (!Number.isFinite(amount) || Math.floor(amount) <= 0) {
    return {
      ok: false,
      reason: 'invalid_amount',
      silverSpent: 0,
      remainingSilver: stock,
      standingBefore,
      standingDelta: 0,
      newStanding: standingBefore,
      chronicleLine: 'Tithe to the Matriarch must be a positive Silver amount.',
    };
  }

  const spend = Math.floor(amount);
  if (spend > stock) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 0,
      remainingSilver: stock,
      standingBefore,
      standingDelta: 0,
      newStanding: standingBefore,
      chronicleLine: `Insufficient Silver (${stock}) for ${spend} Silver tithe to the Matriarch.`,
    };
  }

  const rawGain = Math.max(1, Math.min(35, Math.round(spend / 4)));
  const newStanding = Math.round(clamp(standingBefore + rawGain, -100, 100));
  const standingDelta = newStanding - standingBefore;

  matriarch.standing = newStanding;
  matriarch.totalSilverDonated = (matriarch.totalSilverDonated ?? 0) + spend;
  if (currentDay !== undefined) {
    matriarch.lastDonationDay = Math.max(1, Math.floor(currentDay));
  }

  return {
    ok: true,
    silverSpent: spend,
    remainingSilver: stock - spend,
    standingBefore,
    standingDelta,
    newStanding,
    chronicleLine: `Tithed ${spend} Silver to the High Seer (+${standingDelta} standing -> ${newStanding}).`,
  };
}

export interface DisasterPreparationSnapshot {
  medicineStock: number;
  wallStrength: number; // 0..100
  foodReserve: number;
  guards: number;
}

export type DisasterSeverityTier = 'contained' | 'moderate' | 'severe' | 'catastrophic';

export interface DisasterImpactReport {
  prophecyId: string;
  kind: DisasterKind;
  wasBlindStrike: boolean;
  warningLeadDays: number;
  readinessScore: number; // 0..100
  prepared: boolean;
  rawSeverity: number; // 0..100
  finalSeverity: number; // 0..100
  severityTier: DisasterSeverityTier;
  estimatedLosses: {
    moodPenalty: number;
    foodDrain: number;
    medicineUsed: number;
    wallDamage: number;
    injuredColonists: number;
    cropLossPct: number;
  };
  matriarchStandingDelta: number;
  summary: string;
}

function classifySeverityTier(severity: number): DisasterSeverityTier {
  if (severity <= 30) return 'contained';
  if (severity <= 55) return 'moderate';
  if (severity <= 78) return 'severe';
  return 'catastrophic';
}

export function evaluateDisasterImpact(
  prophecy: DisasterProphecy,
  prep: DisasterPreparationSnapshot
): DisasterImpactReport {
  const med = Math.max(0, Number.isFinite(prep.medicineStock) ? prep.medicineStock : 0);
  const wall = clamp(Number.isFinite(prep.wallStrength) ? prep.wallStrength : 0, 0, 100);
  const food = Math.max(0, Number.isFinite(prep.foodReserve) ? prep.foodReserve : 0);
  const guards = Math.max(0, Number.isFinite(prep.guards) ? prep.guards : 0);

  const warningLeadDays = Math.max(0, prophecy.impactDay - prophecy.warningIssuedDay);
  const wasBlindStrike = Boolean(prophecy.blindStrike || warningLeadDays === 0);

  // Compute domain-honest readiness (0..100) tailored to each of the 4 disasters
  let domainReadiness = 0;
  switch (prophecy.kind) {
    case 'frontier_pox': {
      const medScore = clamp((med / 12) * 75, 0, 75);
      const quarantineFoodScore = clamp((food / 40) * 25, 0, 25);
      domainReadiness = medScore + quarantineFoodScore;
      break;
    }
    case 'crop_blight': {
      const foodScore = clamp((food / 60) * 70, 0, 70);
      const fungalTreatmentScore = clamp((med / 6) * 30, 0, 30);
      domainReadiness = foodScore + fungalTreatmentScore;
      break;
    }
    case 'fleshwolf_pack': {
      const wallScore = clamp((wall / 80) * 45, 0, 45);
      const guardScore = clamp((guards / 4) * 45, 0, 45);
      const triageScore = clamp((med / 6) * 10, 0, 10);
      domainReadiness = wallScore + guardScore + triageScore;
      break;
    }
    case 'drifter_migrant_wave': {
      const foodScore = clamp((food / 50) * 45, 0, 45);
      const guardScore = clamp((guards / 3) * 35, 0, 35);
      const wallScore = clamp((wall / 60) * 20, 0, 20);
      domainReadiness = foodScore + guardScore + wallScore;
      break;
    }
  }

  // Blind strikes lose advance staging effectiveness (cannot quarantine, pre-harvest, or rally walls early)
  const effectiveReadiness = Math.round(
    clamp(wasBlindStrike ? domainReadiness * 0.55 : domainReadiness, 0, 100)
  );
  const rawSeverity = wasBlindStrike ? 92 : 76;
  const mitigation = effectiveReadiness * (wasBlindStrike ? 0.5 : 0.78);
  const finalSeverity = Math.round(clamp(rawSeverity - mitigation, 8, 98));
  const severityTier = classifySeverityTier(finalSeverity);
  const prepared = !wasBlindStrike && effectiveReadiness >= 60;

  // Compute honest domain losses proportional to finalSeverity
  const sevRatio = finalSeverity / 100;
  const estimatedLosses = {
    moodPenalty: -Math.max(2, Math.round(sevRatio * 14)),
    foodDrain:
      prophecy.kind === 'crop_blight' || prophecy.kind === 'drifter_migrant_wave'
        ? Math.round(8 + sevRatio * 28)
        : Math.round(sevRatio * 6),
    medicineUsed:
      prophecy.kind === 'frontier_pox'
        ? Math.min(med, Math.max(2, Math.round(3 + (1 - sevRatio) * 7)))
        : prophecy.kind === 'fleshwolf_pack'
          ? Math.min(med, Math.round(sevRatio * 6))
          : 0,
    wallDamage:
      prophecy.kind === 'fleshwolf_pack'
        ? Math.round(sevRatio * 42)
        : prophecy.kind === 'drifter_migrant_wave'
          ? Math.round(sevRatio * 15)
          : 0,
    injuredColonists:
      prophecy.kind === 'fleshwolf_pack' || prophecy.kind === 'frontier_pox'
        ? Math.round(sevRatio * 4)
        : Math.round(sevRatio * 1.5),
    cropLossPct:
      prophecy.kind === 'crop_blight' ? Math.round(12 + sevRatio * 75) : 0,
  };

  prophecy.prepared = prepared;
  prophecy.resolved = true;
  prophecy.daysUntilImpact = 0;

  const matriarchStandingDelta = prepared ? 4 : wasBlindStrike ? 0 : -2;
  const summary = wasBlindStrike
    ? `${prophecy.title} struck BLIND (severity ${finalSeverity}/100, ${severityTier}; readiness ${effectiveReadiness}%).`
    : `${prophecy.title} arrived after ${warningLeadDays}d warning (${
        prepared ? 'prepared' : 'underprepared'
      }, severity ${finalSeverity}/100, ${severityTier}).`;

  return {
    prophecyId: prophecy.id,
    kind: prophecy.kind,
    wasBlindStrike,
    warningLeadDays,
    readinessScore: effectiveReadiness,
    prepared,
    rawSeverity,
    finalSeverity,
    severityTier,
    estimatedLosses,
    matriarchStandingDelta,
    summary,
  };
}
