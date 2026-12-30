/**
 * Free-Thinking Individual Sim Minds, Life Ambitions, 8 Career Arcs,
 * 4 Emergent Civic Factions, Inter-Sim Council Debates & Hands-Free Autonomous
 * Leader Proposal Resolution Core Engine (Wave 67 Track 3 / Waves 73-80 Foundation).
 *
 * Architectural invariants:
 *  - Pure & 100% deterministic TypeScript core (zero non-seeded RNG, zero UI/React
 *    imports, zero runtime-bridge imports, zero input mutation).
 *  - Full 32-char uid('col') colonist ID preservation across both Rich and Compact saves.
 *  - 100% plain-English user-facing labels, motivations, dialogue transcripts,
 *    leader rationales, alerts, digests, and chronicles (zero raw snake_case leaks).
 *  - Zero freebies, zero arbitrage, strict atomic treasury deduction with rollback on
 *    shortfall, and bounded mood/work modifiers (+2..+8 fulfillment joy vs -2..-6
 *    restless ambition drift after 6+ unmet days).
 *  - Dual-mode lossless save serialization: Rich <= 2,500 B UTF-8 (< 2.5 KB) and
 *    Compact Wire option <= 850 B UTF-8.
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const FREE_SIM_MINDS_SAVE_VERSION = 1;
export const FREE_SIM_MINDS_RICH_MAX_BYTES = 2500; // Strict < 2.5 KB (<= 2,500 B UTF-8)
export const FREE_SIM_MINDS_COMPACT_MAX_BYTES = 850; // Compact wire slot budget (<= 850 B UTF-8)
export const DEFAULT_FREE_SIM_MINDS_SEED = 6703;

export const MAX_COLONIST_ID_LEN = 32; // Preserves real uid('col') IDs without truncation
export const MAX_PROPOSAL_ID_LEN = 24;
export const MAX_COLONIST_NAME_LEN = 24;
export const MAX_TRACKED_SIM_MINDS = 16;
export const MAX_ACTIVE_PROPOSALS = 4;
export const MAX_STORED_PROPOSALS = 6;
export const MAX_TRANSCRIPT_LINES = 4;
export const MIN_TRANSCRIPT_LINES = 2;
export const MAX_SIM_MINDS_CHRONICLE = 6;
export const MAX_CHRONICLE_TEXT_LEN = 96;

export const UNMET_AMBITION_DRIFT_DAYS = 6;
export const MIN_FULFILLMENT_MOOD_BONUS = 2;
export const MAX_FULFILLMENT_MOOD_BONUS = 8;
export const MIN_RESTLESS_MOOD_PENALTY = -2;
export const MAX_RESTLESS_MOOD_PENALTY = -6;
export const MAX_FULFILLMENT_WORK_BONUS = 0.14;
export const MAX_RESTLESS_WORK_PENALTY = -0.10;

export const PROPOSAL_APPROVE_PROGRESS_BONUS = 12;
export const PROPOSAL_SUPPORTER_MOOD_BONUS = 3;
export const PROPOSAL_OPPOSER_MOOD_PENALTY = -2;
export const PROPOSAL_VETO_FRUSTRATION_PENALTY = -4;
export const PROPOSAL_VETO_TENSION_RISE = 5;
export const PROPOSAL_FESTIVAL_TENSION_RELIEF = -5;
export const PROPOSAL_MOOD_DURATION_DAYS = 3;
export const PROPOSAL_OPPOSER_DISSENT_DAYS = 2;
export const PROPOSAL_AUTO_INTERVAL_DAYS = 2;
export const DAILY_TENSION_DECAY = 1.5;

export const DEFAULT_LEADER_RESERVE_FLOORS = {
  silver: 100,
  wood: 30,
  steel: 40,
  component: 1,
  foodDaysRemaining: 3,
} as const;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export const SIM_LIFE_GOAL_IDS = [
  'master_architect',
  'grand_artisan',
  'imperial_diplomat',
  'biotech_pioneer',
  'void_scholar',
  'frontier_marshal',
  'dynasty_founder',
  'star_voyager',
] as const;

export type SimLifeGoalId = (typeof SIM_LIFE_GOAL_IDS)[number];

export const SIM_CAREER_STAGES = [
  'aspirant',
  'practitioner',
  'luminary',
  'fulfilled',
] as const;

export type SimCareerStage = (typeof SIM_CAREER_STAGES)[number];

export const SIM_CIVIC_FACTION_IDS = [
  'progressivists',
  'traditionalists',
  'expansionists',
  'guardians',
] as const;

export type SimCivicFactionId = (typeof SIM_CIVIC_FACTION_IDS)[number];

export const SIM_COLONY_ERAS = [
  'frontier',
  'industrial',
  'bionic',
  'cosmic',
] as const;

export type SimColonyEra = (typeof SIM_COLONY_ERAS)[number];

export const SIM_PROPOSAL_KINDS = [
  'expand_hydroponics_wing',
  'commission_alien_xeno_forge',
  'host_lantern_festival',
  'summon_diabolus_boss',
  'found_daughter_colony',
  'build_dyson_collector',
  'fund_schoolhouse_expansion',
  'reinforce_bastion_defenses',
] as const;

export type SimProposalKind = (typeof SIM_PROPOSAL_KINDS)[number];

export const SIM_DEBATE_STANCES = [
  'endorse',
  'question',
  'oppose',
] as const;

export type SimDebateStance = (typeof SIM_DEBATE_STANCES)[number];

export const SIM_PROPOSAL_STATUSES = [
  'proposed',
  'debated',
  'approved',
  'deferred',
  'vetoed',
] as const;

export type SimProposalStatus = (typeof SIM_PROPOSAL_STATUSES)[number];

export type SimLeaderDecision = 'approved' | 'deferred' | 'vetoed' | 'rejected';

export type SimCombatRole = 'civilian' | 'support' | 'medic' | 'ranger' | 'vanguard';

export type SimNobleTitle =
  | 'untracked'
  | 'yeoman'
  | 'acolyte'
  | 'knight'
  | 'praetor'
  | 'baron'
  | 'count';

export const KNOWN_IDEOLOGY_MEMES = [
  'transhumanist',
  'flesh_purity',
  'tunneler',
  'raider',
  'collectivist',
  'tree_connection',
  'high_life',
  'void_worship',
] as const;

export type KnownIdeologyMeme = (typeof KNOWN_IDEOLOGY_MEMES)[number];

export type SimMindChronicleCategory =
  | 'ambition'
  | 'career'
  | 'proposal'
  | 'debate'
  | 'decision'
  | 'faction';

const SIM_CHRONICLE_CATEGORIES: readonly SimMindChronicleCategory[] = [
  'ambition',
  'career',
  'proposal',
  'debate',
  'decision',
  'faction',
];

const SIM_NOBLE_TITLES: readonly SimNobleTitle[] = [
  'untracked',
  'yeoman',
  'acolyte',
  'knight',
  'praetor',
  'baron',
  'count',
];

const SIM_COMBAT_ROLES: readonly SimCombatRole[] = [
  'civilian',
  'support',
  'medic',
  'ranger',
  'vanguard',
];

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface SimLifeGoalSpec {
  id: SimLifeGoalId;
  label: string;
  title: string;
  description: string;
  primarySkills: readonly string[];
  affinityTraits: readonly string[];
  defaultFaction: SimCivicFactionId;
  secondaryFaction: SimCivicFactionId;
  stageTitles: Record<SimCareerStage, string>;
  favoriteProposals: readonly SimProposalKind[];
}

export const SIM_LIFE_GOAL_CATALOG: Record<SimLifeGoalId, SimLifeGoalSpec> = {
  master_architect: {
    id: 'master_architect',
    label: 'Master Architect',
    title: 'Grand Urban Visionary',
    description: 'Design grand stone and steel districts, bright civic plazas, and monumental avenues.',
    primarySkills: ['construction', 'mining'],
    affinityTraits: ['Industrious', 'Optimist', 'Fast Walker'],
    defaultFaction: 'expansionists',
    secondaryFaction: 'guardians',
    stageTitles: {
      aspirant: 'Apprentice Drafter',
      practitioner: 'District Planner',
      luminary: 'Civic Architect',
      fulfilled: 'Master Architect',
    },
    favoriteProposals: [
      'expand_hydroponics_wing',
      'found_daughter_colony',
      'reinforce_bastion_defenses',
      'build_dyson_collector',
    ],
  },
  grand_artisan: {
    id: 'grand_artisan',
    label: 'Grand Artisan',
    title: 'Forgework Virtuoso',
    description: 'Forge masterwork and legendary arms, gilded armor, and timeless colony heirlooms.',
    primarySkills: ['crafting', 'artistic', 'construction', 'cooking'],
    affinityTraits: ['Industrious', 'Loner', 'Gourmand', 'Night Owl'],
    defaultFaction: 'traditionalists',
    secondaryFaction: 'expansionists',
    stageTitles: {
      aspirant: 'Workshop Journeyman',
      practitioner: 'Master Smith',
      luminary: 'Relic Crafter',
      fulfilled: 'Grand Artisan',
    },
    favoriteProposals: [
      'commission_alien_xeno_forge',
      'host_lantern_festival',
      'reinforce_bastion_defenses',
    ],
  },
  imperial_diplomat: {
    id: 'imperial_diplomat',
    label: 'Imperial Diplomat',
    title: 'Envoy of the Rim',
    description: 'Ascend noble titles, guide courtly councils, and forge lasting regional treaties.',
    primarySkills: ['social', 'intellectual'],
    affinityTraits: ['Socialite', 'Kind', 'Optimist'],
    defaultFaction: 'traditionalists',
    secondaryFaction: 'expansionists',
    stageTitles: {
      aspirant: 'Court Attache',
      practitioner: 'Charter Envoy',
      luminary: 'High Chancellor',
      fulfilled: 'Imperial Diplomat',
    },
    favoriteProposals: [
      'host_lantern_festival',
      'fund_schoolhouse_expansion',
      'found_daughter_colony',
    ],
  },
  biotech_pioneer: {
    id: 'biotech_pioneer',
    label: 'Biotech Pioneer',
    title: 'Architect of Living Steel',
    description: 'Unlock xenogenetics, precision bionics, and mechanitor combat mechs to elevate humanity.',
    primarySkills: ['medical', 'intellectual'],
    affinityTraits: ['Night Owl', 'Loner', 'Industrious'],
    defaultFaction: 'progressivists',
    secondaryFaction: 'expansionists',
    stageTitles: {
      aspirant: 'Gene Lab Assistant',
      practitioner: 'Xenogenetics Researcher',
      luminary: 'Mechanitor Savant',
      fulfilled: 'Biotech Pioneer',
    },
    favoriteProposals: [
      'commission_alien_xeno_forge',
      'summon_diabolus_boss',
      'expand_hydroponics_wing',
    ],
  },
  void_scholar: {
    id: 'void_scholar',
    label: 'Void Scholar',
    title: 'Keeper of Silent Rifts',
    description: 'Decode alien artifacts, chart dimensional echoes, and safely contain cosmic anomalies.',
    primarySkills: ['intellectual', 'medical'],
    affinityTraits: ['Night Owl', 'Loner', 'Pessimist', 'Pyromaniac'],
    defaultFaction: 'progressivists',
    secondaryFaction: 'guardians',
    stageTitles: {
      aspirant: 'Signal Archivist',
      practitioner: 'Artifact Decoder',
      luminary: 'Anomaly Warden',
      fulfilled: 'Void Scholar',
    },
    favoriteProposals: [
      'commission_alien_xeno_forge',
      'build_dyson_collector',
      'summon_diabolus_boss',
    ],
  },
  frontier_marshal: {
    id: 'frontier_marshal',
    label: 'Frontier Marshal',
    title: 'Shield of the Bastion',
    description: 'Lead bastion defenses, train frontier rangers, and vanquish mechanoid bosses.',
    primarySkills: ['shooting', 'melee'],
    affinityTraits: ['Brave', 'Tough', 'Trigger-Happy', 'Bloodlust'],
    defaultFaction: 'guardians',
    secondaryFaction: 'traditionalists',
    stageTitles: {
      aspirant: 'Watch Corporal',
      practitioner: 'Bastion Captain',
      luminary: 'Vanguard Commander',
      fulfilled: 'Frontier Marshal',
    },
    favoriteProposals: [
      'reinforce_bastion_defenses',
      'summon_diabolus_boss',
      'commission_alien_xeno_forge',
    ],
  },
  dynasty_founder: {
    id: 'dynasty_founder',
    label: 'Dynasty Founder',
    title: 'Dynasty Patriarch/Matriarch',
    description: 'Build lasting marriages, thriving schoolhouses, and a multi-generational family legacy.',
    primarySkills: ['growing', 'cooking', 'medical'],
    affinityTraits: ['Kind', 'Socialite', 'Optimist', 'Iron Stomach'],
    defaultFaction: 'traditionalists',
    secondaryFaction: 'guardians',
    stageTitles: {
      aspirant: 'Hearth Keeper',
      practitioner: 'Family Steward',
      luminary: 'House Elder',
      fulfilled: 'Dynasty Patriarch/Matriarch',
    },
    favoriteProposals: [
      'fund_schoolhouse_expansion',
      'expand_hydroponics_wing',
      'host_lantern_festival',
    ],
  },
  star_voyager: {
    id: 'star_voyager',
    label: 'Star-Voyager Navigator',
    title: 'Pathfinder Beyond the Rim',
    description: 'Launch starships, settle habitable exoplanets, and navigate parallel universe rifts.',
    primarySkills: ['intellectual', 'shooting', 'construction'],
    affinityTraits: ['Fast Walker', 'Brave', 'Optimist', 'Night Owl'],
    defaultFaction: 'expansionists',
    secondaryFaction: 'progressivists',
    stageTitles: {
      aspirant: 'Skyline Scout',
      practitioner: 'Orbital Helmsman',
      luminary: 'Exoplanet Pathfinder',
      fulfilled: 'Star-Voyager Navigator',
    },
    favoriteProposals: [
      'build_dyson_collector',
      'found_daughter_colony',
      'commission_alien_xeno_forge',
    ],
  },
};

export const SIM_CAREER_STAGE_LABELS: Record<SimCareerStage, string> = {
  aspirant: 'Aspirant',
  practitioner: 'Practitioner',
  luminary: 'Luminary',
  fulfilled: 'Fulfilled',
};

export const SIM_COLONY_ERA_LABELS: Record<SimColonyEra, string> = {
  frontier: 'Frontier Era',
  industrial: 'Industrial Era',
  bionic: 'Bionic Era',
  cosmic: 'Cosmic Era',
};

export const SIM_DEBATE_STANCE_LABELS: Record<SimDebateStance, string> = {
  endorse: 'Endorse',
  question: 'Question',
  oppose: 'Oppose',
};

export const SIM_PROPOSAL_STATUS_LABELS: Record<SimProposalStatus, string> = {
  proposed: 'Proposed',
  debated: 'Debated',
  approved: 'Approved',
  deferred: 'Deferred',
  vetoed: 'Vetoed',
};

export interface SimCivicFactionSpec {
  id: SimCivicFactionId;
  label: string;
  motto: string;
  description: string;
  ally: SimCivicFactionId;
  rival: SimCivicFactionId;
}

export const SIM_CIVIC_FACTION_CATALOG: Record<SimCivicFactionId, SimCivicFactionSpec> = {
  progressivists: {
    id: 'progressivists',
    label: 'Progressivists',
    motto: 'Shape tomorrow through science and bold invention.',
    description: 'Champions xenogenetics, alien xeno-forges, anomaly decoding, and orbital power.',
    ally: 'expansionists',
    rival: 'traditionalists',
  },
  traditionalists: {
    id: 'traditionalists',
    label: 'Traditionalists',
    motto: 'Honor hearth, craft, and the bonds that keep us human.',
    description: 'Defends heritage festivals, artisan guilds, schoolhouses, noble salons, and family dynasties.',
    ally: 'guardians',
    rival: 'progressivists',
  },
  expansionists: {
    id: 'expansionists',
    label: 'Expansionists',
    motto: 'Every horizon invites a grander city and a brighter star.',
    description: 'Pushes grand district architecture, indoor harvests, daughter colonies, and starship voyages.',
    ally: 'progressivists',
    rival: 'guardians',
  },
  guardians: {
    id: 'guardians',
    label: 'Guardians',
    motto: 'Hold the walls, guard the granary, and never yield to chaos.',
    description: 'Prioritizes fortified bastions, critical food and silver reserves, and proactive threat hunting.',
    ally: 'traditionalists',
    rival: 'expansionists',
  },
};

export interface SimProposalCost {
  silver: number;
  wood: number;
  steel: number;
  component: number;
}

export interface SimProposalSpec {
  kind: SimProposalKind;
  label: string;
  shortTitle: string;
  era: SimColonyEra;
  primaryFaction: SimCivicFactionId;
  secondaryFaction: SimCivicFactionId;
  cost: SimProposalCost;
  baseUrgency: number;
  survivalEssential: boolean;
  riskyUnderShortage: boolean;
  sponsorGoals: readonly SimLifeGoalId[];
  benefitSummary: string;
}

export const SIM_PROPOSAL_CATALOG: Record<SimProposalKind, SimProposalSpec> = {
  expand_hydroponics_wing: {
    kind: 'expand_hydroponics_wing',
    label: 'Expand Hydroponics Wing',
    shortTitle: 'Hydroponics Wing',
    era: 'frontier',
    primaryFaction: 'expansionists',
    secondaryFaction: 'guardians',
    cost: { silver: 120, wood: 45, steel: 60, component: 2 },
    baseUrgency: 72,
    survivalEssential: true,
    riskyUnderShortage: false,
    sponsorGoals: ['dynasty_founder', 'master_architect', 'biotech_pioneer'],
    benefitSummary: 'Adds climate-controlled indoor basins to secure year-round colony food.',
  },
  reinforce_bastion_defenses: {
    kind: 'reinforce_bastion_defenses',
    label: 'Reinforce Bastion Defenses',
    shortTitle: 'Bastion Defenses',
    era: 'frontier',
    primaryFaction: 'guardians',
    secondaryFaction: 'expansionists',
    cost: { silver: 140, wood: 30, steel: 90, component: 2 },
    baseUrgency: 70,
    survivalEssential: true,
    riskyUnderShortage: false,
    sponsorGoals: ['frontier_marshal', 'master_architect', 'grand_artisan'],
    benefitSummary: 'Upgrades perimeter walls, turret lines, and fortified firing lanes.',
  },
  host_lantern_festival: {
    kind: 'host_lantern_festival',
    label: 'Host Lantern Festival',
    shortTitle: 'Lantern Festival',
    era: 'frontier',
    primaryFaction: 'traditionalists',
    secondaryFaction: 'guardians',
    cost: { silver: 110, wood: 50, steel: 10, component: 0 },
    baseUrgency: 58,
    survivalEssential: false,
    riskyUnderShortage: true,
    sponsorGoals: ['imperial_diplomat', 'dynasty_founder', 'grand_artisan'],
    benefitSummary: 'Celebrates colony heritage with lanterns and feasts to ease civic tension.',
  },
  fund_schoolhouse_expansion: {
    kind: 'fund_schoolhouse_expansion',
    label: 'Fund Schoolhouse Expansion',
    shortTitle: 'Schoolhouse Expansion',
    era: 'industrial',
    primaryFaction: 'traditionalists',
    secondaryFaction: 'progressivists',
    cost: { silver: 160, wood: 70, steel: 35, component: 1 },
    baseUrgency: 64,
    survivalEssential: false,
    riskyUnderShortage: false,
    sponsorGoals: ['dynasty_founder', 'imperial_diplomat', 'master_architect'],
    benefitSummary: 'Builds new study halls and mentorship desks for frontier youth.',
  },
  commission_alien_xeno_forge: {
    kind: 'commission_alien_xeno_forge',
    label: 'Commission Alien Xeno-Forge',
    shortTitle: 'Alien Xeno-Forge',
    era: 'bionic',
    primaryFaction: 'progressivists',
    secondaryFaction: 'expansionists',
    cost: { silver: 320, wood: 20, steel: 140, component: 6 },
    baseUrgency: 66,
    survivalEssential: false,
    riskyUnderShortage: true,
    sponsorGoals: ['biotech_pioneer', 'grand_artisan', 'void_scholar'],
    benefitSummary: 'Constructs an exotic alloy forge for masterwork arms and bionic frames.',
  },
  summon_diabolus_boss: {
    kind: 'summon_diabolus_boss',
    label: 'Summon Diabolus Boss',
    shortTitle: 'Diabolus Boss Lure',
    era: 'bionic',
    primaryFaction: 'guardians',
    secondaryFaction: 'progressivists',
    cost: { silver: 260, wood: 0, steel: 110, component: 5 },
    baseUrgency: 62,
    survivalEssential: false,
    riskyUnderShortage: true,
    sponsorGoals: ['frontier_marshal', 'biotech_pioneer', 'void_scholar'],
    benefitSummary: 'Broadcasts a mechanoid lure to defeat a Diabolus and harvest its signal chip.',
  },
  found_daughter_colony: {
    kind: 'found_daughter_colony',
    label: 'Found Daughter Colony',
    shortTitle: 'Daughter Colony',
    era: 'industrial',
    primaryFaction: 'expansionists',
    secondaryFaction: 'traditionalists',
    cost: { silver: 420, wood: 120, steel: 130, component: 4 },
    baseUrgency: 60,
    survivalEssential: false,
    riskyUnderShortage: true,
    sponsorGoals: ['master_architect', 'star_voyager', 'imperial_diplomat'],
    benefitSummary: 'Outfits a pioneer charter convoy to launch a sister settlement nearby.',
  },
  build_dyson_collector: {
    kind: 'build_dyson_collector',
    label: 'Build Dyson Collector',
    shortTitle: 'Dyson Collector',
    era: 'cosmic',
    primaryFaction: 'progressivists',
    secondaryFaction: 'expansionists',
    cost: { silver: 640, wood: 0, steel: 240, component: 10 },
    baseUrgency: 68,
    survivalEssential: false,
    riskyUnderShortage: true,
    sponsorGoals: ['star_voyager', 'void_scholar', 'master_architect'],
    benefitSummary: 'Erects a high-yield solar relay powering starship yards and rift arrays.',
  },
};

// ── STATE & IO INTERFACES ────────────────────────────────────────────────────

export interface SimColonistProfileInput {
  id: string;
  name: string;
  trait?: string;
  secretTraitId?: string;
  skills?: Partial<
    Record<
      | 'shooting'
      | 'melee'
      | 'construction'
      | 'mining'
      | 'growing'
      | 'cooking'
      | 'medical'
      | 'intellectual'
      | 'crafting'
      | 'social'
      | 'artistic',
      number
    >
  >;
  roles?: Partial<
    Record<
      'builder' | 'miner' | 'grower' | 'cook' | 'doctor' | 'hauler' | 'researcher',
      boolean
    >
  >;
  ideologyMemes?: readonly string[];
  nobleTitle?: string;
  isMayor?: boolean;
  isMechanitor?: boolean;
  hasBionic?: boolean;
  combatRole?: SimCombatRole;
  married?: boolean;
  childrenCount?: number;
  hasStarshipExp?: boolean;
  progressDelta?: number;
  goalActionPerformed?: boolean;
  idleDaysDelta?: number;
  preferredGoalId?: SimLifeGoalId;
  relations?: Record<string, number>;
}

export interface SimAmbitionModifiers {
  moodModifier: number; // +2..+8 fulfillment joy, 0 waiting, or -2..-6 restless drift
  workSpeedModifier: number; // +0.04..+0.14 joy, 0 waiting, or -0.04..-0.10 restless
  isRestless: boolean;
  isFulfilled: boolean;
  statusLabel: string;
}

export interface SimColonistMind {
  id: string; // up to 32 chars (uid('col') preserved losslessly)
  name: string;
  lifeGoalId: SimLifeGoalId;
  civicFaction: SimCivicFactionId;
  progress: number; // 0..100
  stage: SimCareerStage;
  unmetDays: number;
  ambitionMoodModifier: number; // +2..+8 or 0 or -2..-6
  ambitionWorkModifier: number; // -0.10..+0.14
  proposalMoodDelta: number; // temporary +3 / -2 / -4 from council outcomes
  proposalMoodRemainingDays: number;
  totalMoodModifier: number; // ambitionMoodModifier + proposalMoodDelta
  ideologyMemes: KnownIdeologyMeme[];
  nobleTitle: SimNobleTitle;
  combatRole: SimCombatRole;
  isMayor: boolean;
  isMechanitor: boolean;
  hasBionic: boolean;
  married: boolean;
  proposalsSubmitted: number;
  proposalsApproved: number;
  proposalsVetoed: number;
  debatesJoined: number;
  assignedDay: number;
  lastProgressDay: number;
  fulfilledDay: number;
  relations: Record<string, number>;
}

export interface SimCouncilDialogueLine {
  speakerId: string;
  speakerName: string;
  faction: SimCivicFactionId;
  stance: SimDebateStance;
  line: string;
}

export interface SimColonyProposal {
  id: string;
  kind: SimProposalKind;
  title: string;
  era: SimColonyEra;
  status: SimProposalStatus;
  proposerId: string;
  proposerName: string;
  proposerFaction: SimCivicFactionId;
  proposerGoalId: SimLifeGoalId;
  cost: SimProposalCost;
  urgency: number; // 1..100
  motivation: string;
  createdDay: number;
  resolvedDay: number;
  deferredCount: number;
  endorserIds: string[];
  questionerIds: string[];
  opposerIds: string[];
  transcript: SimCouncilDialogueLine[];
  leaderDecision: SimLeaderDecision | null;
  leaderRationale: string;
}

export interface SimMindChronicleEntry {
  day: number;
  category: SimMindChronicleCategory;
  text: string;
}

export interface FreeThinkingSimMindsState {
  version: number;
  seed: number;
  day: number;
  factionTension: number; // 0..100
  proposalSeq: number;
  lastProposalDay: number;
  totalProposalsApproved: number;
  totalProposalsDeferred: number;
  totalProposalsVetoed: number;
  totalDebatesHeld: number;
  totalAmbitionsFulfilled: number;
  minds: SimColonistMind[];
  proposals: SimColonyProposal[];
  chronicle: SimMindChronicleEntry[];
}

export interface CreateFreeThinkingSimMindsOptions {
  seed?: number;
  day?: number;
  factionTension?: number;
  colonists?: readonly SimColonistProfileInput[];
}

export interface AssignOrEvolveLifeGoalResult {
  state: FreeThinkingSimMindsState;
  mind: SimColonistMind | null;
  created: boolean;
  evolved: boolean;
  stageChanged: boolean;
  previousStage: SimCareerStage | null;
  newStage: SimCareerStage | null;
  factionChanged: boolean;
  summary: string;
}

export interface SimProposalGenerationContext {
  day?: number;
  era?: SimColonyEra;
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
  foodDaysRemaining?: number;
  threatLevel?: number;
  colonyMoodAvg?: number;
  childrenCount?: number;
  population?: number;
  powerSurplusPct?: number;
  hasAlienArtifacts?: boolean;
  hasMechanitor?: boolean;
  proposerId?: string;
  preferredKind?: SimProposalKind;
  treasury?: Partial<SimProposalCost>;
}

export interface GenerateProposalResult {
  state: FreeThinkingSimMindsState;
  proposal: SimColonyProposal | null;
  created: boolean;
  summary: string;
}

export interface SimDebateParticipantInput {
  id: string;
  name?: string;
  lifeGoalId?: SimLifeGoalId;
  civicFaction?: SimCivicFactionId;
  ideologyMemes?: readonly string[];
  relationshipToProposer?: number; // -100..100
  survivalStress?: number; // 0..100
}

export interface SimDebateContext {
  survivalStress?: number; // 0..100
  foodDaysRemaining?: number;
  threatLevel?: number; // 0..100
}

export interface DeliberateProposalResult {
  state: FreeThinkingSimMindsState;
  proposal: SimColonyProposal | null;
  debated: boolean;
  endorserIds: string[];
  questionerIds: string[];
  opposerIds: string[];
  stancesByColonistId: Record<string, SimDebateStance>;
  transcript: SimCouncilDialogueLine[];
  consensusScore: number; // -100..+100
  factionSplit: boolean;
  summary: string;
}

export interface SimColonyTreasury {
  silver: number;
  wood: number;
  steel: number;
  component: number;
  foodDaysRemaining?: number;
  meal?: number;
}

export interface ResolveProposalOptions {
  mode?: 'autonomous' | 'manual';
  manualDecision?: 'approve' | 'defer' | 'veto';
  leaderName?: string;
  leaderId?: string;
  reserveFloors?: Partial<SimColonyTreasury>;
  survivalStress?: number;
  day?: number;
}

export interface ResolveProposalResult {
  state: FreeThinkingSimMindsState;
  treasury: SimColonyTreasury;
  proposal: SimColonyProposal | null;
  decision: SimLeaderDecision;
  ok: boolean;
  rolledBack: boolean;
  costsDeducted: SimProposalCost;
  shortfalls: string[];
  proposerProgressDelta: number;
  proposerMoodDelta: number;
  supporterMoodDelta: number;
  opposerMoodDelta: number;
  factionTensionDelta: number;
  rationale: string;
  summary: string;
}

export interface StepFreeThinkingSimMindsDailyInput {
  days?: number;
  day?: number;
  era?: SimColonyEra;
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
  foodDaysRemaining?: number;
  threatLevel?: number;
  colonyMoodAvg?: number;
  childrenCount?: number;
  population?: number;
  powerSurplusPct?: number;
  hasAlienArtifacts?: boolean;
  hasMechanitor?: boolean;
  survivalStress?: number;
  activeGoalColonistIds?: readonly string[];
  progressByColonistId?: Record<string, number>;
  autoProposeAndResolve?: boolean;
  treasury?: SimColonyTreasury;
  leaderName?: string;
  reserveFloors?: Partial<SimColonyTreasury>;
}

export interface StepFreeThinkingSimMindsDailyReport {
  startDay: number;
  endDay: number;
  daysAdvanced: number;
  stageAdvancements: Array<{
    colonistId: string;
    colonistName: string;
    goalLabel: string;
    newStage: SimCareerStage;
  }>;
  restlessColonistIds: string[];
  generatedProposalId: string | null;
  resolvedProposalId: string | null;
  leaderDecision: SimLeaderDecision | null;
  summary: string;
}

export interface CivicFactionBreakdownEntry {
  faction: SimCivicFactionId;
  label: string;
  memberCount: number;
  sharePct: number;
  avgProgress: number;
  avgMoodModifier: number;
  memberIds: string[];
}

export interface FreeThinkingSimMindsDigest {
  day: number;
  headline: string;
  ambitionSummary: string;
  factionSummary: string;
  councilSummary: string;
  trackedColonists: number;
  fulfilledCount: number;
  restlessCount: number;
  factionTension: number;
  factionCounts: Record<SimCivicFactionId, number>;
  activeProposalCount: number;
  totalProposalsApproved: number;
  totalProposalsDeferred: number;
  totalProposalsVetoed: number;
  colonistLines: string[];
  factionLines: string[];
  proposalLines: string[];
  latestTranscriptLines: string[];
  alerts: string[];
  recentChronicle: string[];
}

export interface SerializeSimMindsOptions {
  compact?: boolean;
  mode?: 'rich' | 'compact';
  maxBytes?: number;
  protectedColonistIds?: readonly string[];
}

// ── PURE DETERMINISTIC & SANITIZATION HELPERS ────────────────────────────────

const ZERO_COST: SimProposalCost = { silver: 0, wood: 0, steel: 0, component: 0 };

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Sanitizes an identifier while preserving up to 32 characters by default
 * so full uid('col') IDs never truncate on save/reload.
 */
export function sanitizeId(
  raw: string,
  fallback: string,
  maxLen = MAX_COLONIST_ID_LEN
): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Converts any raw identifier or snake_case token into clean plain English
 * for display labels, dialogue lines, leader rationales, and chronicles.
 */
export function sanitizePlainEnglishLabel(
  raw: string,
  fallback: string,
  maxLen = 120
): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (token) =>
      token
        .split('_')
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    )
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function fnv1aHash32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Pure 32-bit FNV-1a + Murmur3 finalizer returning a deterministic float in [0, 1).
 * Strictly zero non-deterministic RNG.
 */
export function deterministicUnitFloat(
  seed: number,
  day: number,
  subjectId: string,
  salt: string
): number {
  let h = fnv1aHash32(`${seed >>> 0}|${Math.round(day * 100)}|${subjectId}|${salt}`);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function normalizeKnownMemes(rawMemes?: readonly string[]): KnownIdeologyMeme[] {
  if (!Array.isArray(rawMemes)) return [];
  const seen = new Set<KnownIdeologyMeme>();
  for (const item of rawMemes) {
    const lower = String(item ?? '').trim().toLowerCase();
    if ((KNOWN_IDEOLOGY_MEMES as readonly string[]).includes(lower)) {
      seen.add(lower as KnownIdeologyMeme);
    }
  }
  return Array.from(seen);
}

function normalizeNobleTitle(raw?: string): SimNobleTitle {
  const lower = String(raw ?? '').trim().toLowerCase();
  if ((SIM_NOBLE_TITLES as readonly string[]).includes(lower)) {
    return lower as SimNobleTitle;
  }
  return 'untracked';
}

function normalizeCombatRole(raw?: string): SimCombatRole {
  const lower = String(raw ?? '').trim().toLowerCase();
  if ((SIM_COMBAT_ROLES as readonly string[]).includes(lower)) {
    return lower as SimCombatRole;
  }
  return 'civilian';
}

function normalizeRelations(raw?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  const entries = Object.entries(raw).slice(0, MAX_TRACKED_SIM_MINDS);
  for (const [key, val] of entries) {
    const cleanKey = sanitizeId(key, '', MAX_COLONIST_ID_LEN);
    if (!cleanKey) continue;
    out[cleanKey] = Math.round(clamp(Number(val) || 0, -100, 100));
  }
  return out;
}

function cloneCost(cost: Readonly<SimProposalCost>): SimProposalCost {
  return {
    silver: Math.max(0, Math.floor(Number(cost.silver) || 0)),
    wood: Math.max(0, Math.floor(Number(cost.wood) || 0)),
    steel: Math.max(0, Math.floor(Number(cost.steel) || 0)),
    component: Math.max(0, Math.floor(Number(cost.component) || 0)),
  };
}

function cloneTreasury(t: Readonly<SimColonyTreasury>): SimColonyTreasury {
  const out: SimColonyTreasury = {
    silver: Number.isFinite(t.silver) ? t.silver : 0,
    wood: Number.isFinite(t.wood) ? t.wood : 0,
    steel: Number.isFinite(t.steel) ? t.steel : 0,
    component: Number.isFinite(t.component) ? t.component : 0,
  };
  if (t.foodDaysRemaining !== undefined && Number.isFinite(t.foodDaysRemaining)) {
    out.foodDaysRemaining = round2(t.foodDaysRemaining);
  }
  if (t.meal !== undefined && Number.isFinite(t.meal)) {
    out.meal = t.meal;
  }
  return out;
}

function cloneMind(m: Readonly<SimColonistMind>): SimColonistMind {
  return {
    ...m,
    ideologyMemes: [...m.ideologyMemes],
    relations: { ...m.relations },
  };
}

function cloneProposal(p: Readonly<SimColonyProposal>): SimColonyProposal {
  return {
    ...p,
    cost: cloneCost(p.cost),
    endorserIds: [...p.endorserIds],
    questionerIds: [...p.questionerIds],
    opposerIds: [...p.opposerIds],
    transcript: p.transcript.map((line) => ({ ...line })),
  };
}

function cloneState(state: Readonly<FreeThinkingSimMindsState>): FreeThinkingSimMindsState {
  return {
    version: state.version,
    seed: state.seed,
    day: state.day,
    factionTension: state.factionTension,
    proposalSeq: state.proposalSeq,
    lastProposalDay: state.lastProposalDay,
    totalProposalsApproved: state.totalProposalsApproved,
    totalProposalsDeferred: state.totalProposalsDeferred,
    totalProposalsVetoed: state.totalProposalsVetoed,
    totalDebatesHeld: state.totalDebatesHeld,
    totalAmbitionsFulfilled: state.totalAmbitionsFulfilled,
    minds: state.minds.map(cloneMind),
    proposals: state.proposals.map(cloneProposal),
    chronicle: state.chronicle.map((c) => ({ ...c })),
  };
}

function pushChronicle(
  chronicle: readonly SimMindChronicleEntry[],
  day: number,
  category: SimMindChronicleCategory,
  rawText: string
): SimMindChronicleEntry[] {
  const next = chronicle.map((entry) => ({ ...entry }));
  const clean = sanitizePlainEnglishLabel(
    rawText,
    'Colony minds council update.',
    MAX_CHRONICLE_TEXT_LEN
  );
  next.push({
    day: Math.max(1, round2(day)),
    category,
    text: clean,
  });
  return next.slice(-MAX_SIM_MINDS_CHRONICLE);
}

function firstDisplayName(fullName: string): string {
  const clean = sanitizePlainEnglishLabel(fullName, 'Settler', MAX_COLONIST_NAME_LEN);
  const first = clean.split(' ')[0];
  return first && first.length > 0 ? first : clean;
}

function eraRank(era: SimColonyEra): number {
  const idx = SIM_COLONY_ERAS.indexOf(era);
  return idx >= 0 ? idx : 0;
}

function formatCostSummary(cost: Readonly<SimProposalCost>): string {
  const parts: string[] = [];
  if (cost.silver > 0) parts.push(`${cost.silver} Silver`);
  if (cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.steel > 0) parts.push(`${cost.steel} Steel`);
  if (cost.component > 0) {
    parts.push(`${cost.component} ${cost.component === 1 ? 'Component' : 'Components'}`);
  }
  return parts.length > 0 ? parts.join(', ') : '0 Silver';
}

// ── LIFE AMBITION & CAREER ARC ENGINE ────────────────────────────────────────

export function computeCareerStageFromProgress(progress: number): SimCareerStage {
  const p = clamp(progress, 0, 100);
  if (p >= 100) return 'fulfilled';
  if (p >= 65) return 'luminary';
  if (p >= 30) return 'practitioner';
  return 'aspirant';
}

export function evaluateColonistAmbitionModifiers(input: {
  progress: number;
  stage?: SimCareerStage;
  unmetDays: number;
}): SimAmbitionModifiers {
  const progress = clamp(input.progress, 0, 100);
  const stage = input.stage ?? computeCareerStageFromProgress(progress);
  const unmetDays = Math.max(0, round2(input.unmetDays));

  if (stage === 'fulfilled' || progress >= 100) {
    return {
      moodModifier: MAX_FULFILLMENT_MOOD_BONUS, // +8
      workSpeedModifier: MAX_FULFILLMENT_WORK_BONUS, // +0.14
      isRestless: false,
      isFulfilled: true,
      statusLabel: 'Fulfilled Ambition',
    };
  }

  if (unmetDays >= UNMET_AMBITION_DRIFT_DAYS) {
    const overdue = clamp(Math.floor(unmetDays - UNMET_AMBITION_DRIFT_DAYS), 0, 8);
    const moodModifier = clamp(-2 - Math.floor(overdue / 2), MAX_RESTLESS_MOOD_PENALTY, MIN_RESTLESS_MOOD_PENALTY);
    const workSpeedModifier = round4(
      clamp(-0.04 - Math.min(0.06, overdue * 0.0075), MAX_RESTLESS_WORK_PENALTY, -0.04)
    );
    return {
      moodModifier,
      workSpeedModifier,
      isRestless: true,
      isFulfilled: false,
      statusLabel: 'Restless Ambition',
    };
  }

  if (stage === 'luminary') {
    const moodModifier = progress >= 85 && unmetDays <= 1 ? 7 : 6;
    return {
      moodModifier,
      workSpeedModifier: 0.1,
      isRestless: false,
      isFulfilled: false,
      statusLabel: 'Luminary Momentum',
    };
  }

  if (stage === 'practitioner') {
    const moodModifier = progress >= 50 && unmetDays <= 1 ? 5 : 4;
    return {
      moodModifier,
      workSpeedModifier: 0.07,
      isRestless: false,
      isFulfilled: false,
      statusLabel: 'Career Stride',
    };
  }

  // Aspirant stage (0..29.99)
  if (unmetDays >= 3) {
    return {
      moodModifier: 0,
      workSpeedModifier: 0,
      isRestless: false,
      isFulfilled: false,
      statusLabel: 'Awaiting Opportunity',
    };
  }

  const moodModifier = progress >= 15 && unmetDays <= 1 ? 3 : MIN_FULFILLMENT_MOOD_BONUS; // +2..+3
  return {
    moodModifier,
    workSpeedModifier: 0.04,
    isRestless: false,
    isFulfilled: false,
    statusLabel: 'Inspired Aspiration',
  };
}

function applyModifiersToMind(mind: SimColonistMind): void {
  mind.progress = round2(clamp(mind.progress, 0, 100));
  mind.stage = computeCareerStageFromProgress(mind.progress);
  if (mind.stage === 'fulfilled') {
    mind.unmetDays = 0;
  } else {
    mind.unmetDays = round2(Math.max(0, mind.unmetDays));
  }
  const mods = evaluateColonistAmbitionModifiers(mind);
  mind.ambitionMoodModifier = mods.moodModifier;
  mind.ambitionWorkModifier = mods.workSpeedModifier;
  if (mind.proposalMoodRemainingDays <= 0) {
    mind.proposalMoodDelta = 0;
    mind.proposalMoodRemainingDays = 0;
  } else {
    mind.proposalMoodDelta = Math.round(clamp(mind.proposalMoodDelta, -8, 8));
  }
  mind.totalMoodModifier = round2(mind.ambitionMoodModifier + mind.proposalMoodDelta);
}

export function deriveColonistCivicFaction(input: {
  lifeGoalId: SimLifeGoalId;
  ideologyMemes?: readonly string[];
  nobleTitle?: string;
  combatRole?: SimCombatRole;
  isMayor?: boolean;
  isMechanitor?: boolean;
  hasBionic?: boolean;
  trait?: string;
  seed?: number;
  colonistId?: string;
}): SimCivicFactionId {
  const goalSpec = SIM_LIFE_GOAL_CATALOG[input.lifeGoalId];
  const memes = normalizeKnownMemes(input.ideologyMemes);
  const noble = normalizeNobleTitle(input.nobleTitle);
  const combatRole = normalizeCombatRole(input.combatRole);
  const trait = String(input.trait ?? '').trim();

  const scores: Record<SimCivicFactionId, number> = {
    progressivists: 0,
    traditionalists: 0,
    expansionists: 0,
    guardians: 0,
  };

  // Life ambition base inclination
  scores[goalSpec.defaultFaction] += 4.5;
  scores[goalSpec.secondaryFaction] += 1.0;

  // Ideology meme pull
  for (const meme of memes) {
    switch (meme) {
      case 'transhumanist':
        scores.progressivists += 3.8;
        scores.expansionists += 0.6;
        break;
      case 'void_worship':
        scores.progressivists += 3.8;
        break;
      case 'flesh_purity':
        scores.traditionalists += 3.8;
        scores.progressivists -= 2.0;
        break;
      case 'tree_connection':
        scores.traditionalists += 3.0;
        scores.guardians += 0.8;
        break;
      case 'collectivist':
        scores.traditionalists += 1.6;
        scores.guardians += 1.6;
        break;
      case 'high_life':
        scores.traditionalists += 2.2;
        break;
      case 'tunneler':
        scores.expansionists += 2.6;
        scores.guardians += 0.8;
        break;
      case 'raider':
        scores.guardians += 2.6;
        scores.expansionists += 1.4;
        break;
    }
  }

  // Noble & Mayor civic influence
  if (noble === 'knight' || noble === 'praetor' || noble === 'baron' || noble === 'count') {
    scores.traditionalists += 3.0;
  } else if (noble === 'yeoman' || noble === 'acolyte') {
    scores.traditionalists += 1.5;
  }
  if (input.isMayor) {
    scores.traditionalists += 2.0;
  }

  // Combat & Biotech operational role influence
  if (combatRole === 'vanguard' || combatRole === 'ranger') {
    scores.guardians += 3.8;
  } else if (combatRole === 'medic') {
    scores.progressivists += 1.2;
    scores.guardians += 1.0;
  }
  if (input.isMechanitor) {
    scores.progressivists += 3.0;
  }
  if (input.hasBionic) {
    scores.progressivists += 1.8;
  }

  // Trait nudge
  if (trait === 'Brave' || trait === 'Tough' || trait === 'Trigger-Happy' || trait === 'Bloodlust') {
    scores.guardians += 1.4;
  } else if (trait === 'Kind' || trait === 'Socialite') {
    scores.traditionalists += 1.2;
  } else if (trait === 'Fast Walker' || trait === 'Industrious') {
    scores.expansionists += 1.1;
  } else if (trait === 'Night Owl' || trait === 'Loner') {
    scores.progressivists += 1.0;
  }

  const seed = input.seed ?? DEFAULT_FREE_SIM_MINDS_SEED;
  const subjectId = sanitizeId(input.colonistId ?? 'settler', 'settler', MAX_COLONIST_ID_LEN);

  let bestFaction: SimCivicFactionId = goalSpec.defaultFaction;
  let bestScore = -Infinity;
  for (const factionId of SIM_CIVIC_FACTION_IDS) {
    const tie = deterministicUnitFloat(seed, 1, subjectId, `fac_${factionId}`) * 0.25;
    const total = scores[factionId] + tie;
    if (total > bestScore) {
      bestScore = total;
      bestFaction = factionId;
    }
  }
  return bestFaction;
}

function chooseLifeGoalForColonist(
  seed: number,
  day: number,
  colonist: Readonly<SimColonistProfileInput>
): SimLifeGoalId {
  if (
    colonist.preferredGoalId &&
    (SIM_LIFE_GOAL_IDS as readonly string[]).includes(colonist.preferredGoalId)
  ) {
    return colonist.preferredGoalId;
  }

  const skills = colonist.skills ?? {};
  const shooting = Math.max(0, Number(skills.shooting) || 0);
  const melee = Math.max(0, Number(skills.melee) || 0);
  const construction = Math.max(0, Number(skills.construction) || 0);
  const mining = Math.max(0, Number(skills.mining) || 0);
  const growing = Math.max(0, Number(skills.growing) || 0);
  const cooking = Math.max(0, Number(skills.cooking) || 0);
  const medical = Math.max(0, Number(skills.medical) || 0);
  const intellectual = Math.max(0, Number(skills.intellectual) || 0);
  const crafting = Math.max(0, Number(skills.crafting) || 0);
  const social = Math.max(0, Number(skills.social) || 0);
  const artistic = Math.max(0, Number(skills.artistic) || 0);

  const trait = String(colonist.trait ?? '').trim();
  const secret = String(colonist.secretTraitId ?? '').trim().toLowerCase();
  const roles = colonist.roles ?? {};
  const memes = normalizeKnownMemes(colonist.ideologyMemes);
  const noble = normalizeNobleTitle(colonist.nobleTitle);
  const combatRole = normalizeCombatRole(colonist.combatRole);
  const childrenCount = Math.max(0, Math.floor(Number(colonist.childrenCount) || 0));

  const scores: Record<SimLifeGoalId, number> = {
    master_architect:
      construction * 2.4 +
      mining * 1.1 +
      (roles.builder ? 4.5 : 0) +
      (roles.miner ? 1.5 : 0) +
      (trait === 'Industrious' ? 5 : 0) +
      (trait === 'Fast Walker' ? 1.5 : 0) +
      (memes.includes('tunneler') ? 5 : 0),

    grand_artisan:
      crafting * 3.0 +
      artistic * 2.4 +
      construction * 1.0 +
      cooking * 1.0 +
      (roles.cook ? 1.5 : 0) +
      (trait === 'Industrious' ? 3 : 0) +
      (trait === 'Loner' ? 3 : 0) +
      (trait === 'Gourmand' ? 3.5 : 0) +
      (memes.includes('high_life') ? 5.5 : 0) +
      (memes.includes('flesh_purity') ? 2 : 0),

    imperial_diplomat:
      social * 3.2 +
      intellectual * 0.9 +
      (noble === 'knight' || noble === 'praetor' || noble === 'baron' || noble === 'count'
        ? 14
        : noble === 'yeoman' || noble === 'acolyte'
          ? 8
          : 0) +
      (colonist.isMayor ? 10 : 0) +
      (secret === 'noble_heir' ? 10 : 0) +
      (trait === 'Socialite' ? 6.5 : 0) +
      (trait === 'Kind' ? 2 : 0) +
      (trait === 'Optimist' ? 2 : 0),

    biotech_pioneer:
      medical * 2.5 +
      intellectual * 1.4 +
      (colonist.isMechanitor ? 12 : 0) +
      (colonist.hasBionic ? 8 : 0) +
      (roles.doctor ? 4 : 0) +
      (roles.researcher ? 2 : 0) +
      (memes.includes('transhumanist') ? 8.5 : 0) +
      (trait === 'Industrious' ? 2 : 0) +
      (trait === 'Night Owl' ? 2 : 0),

    void_scholar:
      intellectual * 2.7 +
      medical * 0.5 +
      (roles.researcher ? 5 : 0) +
      (memes.includes('void_worship') ? 12 : 0) +
      (trait === 'Night Owl' ? 5 : 0) +
      (trait === 'Pessimist' ? 4.5 : 0) +
      (trait === 'Loner' ? 3 : 0) +
      (trait === 'Pyromaniac' ? 3 : 0),

    frontier_marshal:
      shooting * 2.2 +
      melee * 2.0 +
      (combatRole === 'vanguard' || combatRole === 'ranger' ? 10 : 0) +
      (secret === 'field_hero' ? 10 : 0) +
      (memes.includes('raider') ? 7 : 0) +
      (trait === 'Brave' ? 6 : 0) +
      (trait === 'Tough' ? 5 : 0) +
      (trait === 'Trigger-Happy' ? 5 : 0) +
      (trait === 'Bloodlust' ? 6 : 0),

    dynasty_founder:
      growing * 2.2 +
      cooking * 1.6 +
      medical * 0.7 +
      (colonist.married ? 9 : 0) +
      Math.min(15, childrenCount * 5) +
      (roles.grower ? 4 : 0) +
      (roles.cook ? 2 : 0) +
      (memes.includes('collectivist') ? 5 : 0) +
      (memes.includes('tree_connection') ? 6 : 0) +
      (memes.includes('flesh_purity') ? 4 : 0) +
      (trait === 'Kind' ? 6 : 0) +
      (trait === 'Socialite' ? 3 : 0) +
      (trait === 'Iron Stomach' ? 3 : 0),

    star_voyager:
      intellectual * 1.7 +
      shooting * 1.4 +
      construction * 0.9 +
      (colonist.hasStarshipExp ? 14 : 0) +
      (secret === 'smuggler_contact' || secret === 'ex_pirate' ? 7 : 0) +
      (trait === 'Fast Walker' ? 6 : 0) +
      (trait === 'Optimist' ? 4 : 0) +
      (trait === 'Brave' ? 3 : 0) +
      (memes.includes('transhumanist') ? 2 : 0),
  };

  const id = sanitizeId(colonist.id, 'col_settler', MAX_COLONIST_ID_LEN);
  let chosen: SimLifeGoalId = 'master_architect';
  let best = -Infinity;
  for (const goalId of SIM_LIFE_GOAL_IDS) {
    const tie = deterministicUnitFloat(seed, day, id, `goal_${goalId}`) * 0.75;
    const total = scores[goalId] + tie;
    if (total > best) {
      best = total;
      chosen = goalId;
    }
  }
  return chosen;
}

export function createFreeThinkingSimMindsState(
  options: CreateFreeThinkingSimMindsOptions = {}
): FreeThinkingSimMindsState {
  const seed =
    typeof options.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : DEFAULT_FREE_SIM_MINDS_SEED;
  const day =
    typeof options.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? round2(options.day)
      : 1;
  const factionTension =
    typeof options.factionTension === 'number' && Number.isFinite(options.factionTension)
      ? round2(clamp(options.factionTension, 0, 100))
      : 12;

  let state: FreeThinkingSimMindsState = {
    version: FREE_SIM_MINDS_SAVE_VERSION,
    seed,
    day,
    factionTension,
    proposalSeq: 0,
    lastProposalDay: 0,
    totalProposalsApproved: 0,
    totalProposalsDeferred: 0,
    totalProposalsVetoed: 0,
    totalDebatesHeld: 0,
    totalAmbitionsFulfilled: 0,
    minds: [],
    proposals: [],
    chronicle: [],
  };

  if (Array.isArray(options.colonists)) {
    for (const col of options.colonists.slice(0, MAX_TRACKED_SIM_MINDS)) {
      state = assignOrEvolveColonistLifeGoal(state, col).state;
    }
  }

  return state;
}

export function assignOrEvolveColonistLifeGoal(
  inputState: Readonly<FreeThinkingSimMindsState>,
  colonist: Readonly<SimColonistProfileInput>
): AssignOrEvolveLifeGoalResult {
  const state = cloneState(inputState);
  const id = sanitizeId(colonist.id, '', MAX_COLONIST_ID_LEN);
  if (!id) {
    return {
      state,
      mind: null,
      created: false,
      evolved: false,
      stageChanged: false,
      previousStage: null,
      newStage: null,
      factionChanged: false,
      summary: 'Cannot assign a life ambition without a valid colonist identifier.',
    };
  }

  const cleanName = sanitizePlainEnglishLabel(
    colonist.name,
    'Settler',
    MAX_COLONIST_NAME_LEN
  );

  const existingIdx = state.minds.findIndex((m) => m.id === id);

  if (existingIdx < 0) {
    if (state.minds.length >= MAX_TRACKED_SIM_MINDS) {
      return {
        state,
        mind: null,
        created: false,
        evolved: false,
        stageChanged: false,
        previousStage: null,
        newStage: null,
        factionChanged: false,
        summary: `Colonist mind roster is full (${MAX_TRACKED_SIM_MINDS} tracked settlers).`,
      };
    }

    const lifeGoalId = chooseLifeGoalForColonist(state.seed, state.day, colonist);
    const memes = normalizeKnownMemes(colonist.ideologyMemes);
    const nobleTitle = normalizeNobleTitle(colonist.nobleTitle);
    const combatRole = normalizeCombatRole(colonist.combatRole);
    const isMayor = Boolean(colonist.isMayor);
    const isMechanitor = Boolean(colonist.isMechanitor);
    const hasBionic = Boolean(colonist.hasBionic);
    const married = Boolean(colonist.married);

    const civicFaction = deriveColonistCivicFaction({
      lifeGoalId,
      ideologyMemes: memes,
      nobleTitle,
      combatRole,
      isMayor,
      isMechanitor,
      hasBionic,
      trait: colonist.trait,
      seed: state.seed,
      colonistId: id,
    });

    const initialProgress = round2(
      clamp(
        colonist.progressDelta !== undefined
          ? Number(colonist.progressDelta) || 0
          : colonist.goalActionPerformed
            ? 10
            : 0,
        0,
        100
      )
    );
    const initialStage = computeCareerStageFromProgress(initialProgress);
    const initialUnmet =
      initialStage === 'fulfilled'
        ? 0
        : round2(Math.max(0, Number(colonist.idleDaysDelta) || 0));

    const mind: SimColonistMind = {
      id,
      name: cleanName,
      lifeGoalId,
      civicFaction,
      progress: initialProgress,
      stage: initialStage,
      unmetDays: initialUnmet,
      ambitionMoodModifier: 0,
      ambitionWorkModifier: 0,
      proposalMoodDelta: 0,
      proposalMoodRemainingDays: 0,
      totalMoodModifier: 0,
      ideologyMemes: memes,
      nobleTitle,
      combatRole,
      isMayor,
      isMechanitor,
      hasBionic,
      married,
      proposalsSubmitted: 0,
      proposalsApproved: 0,
      proposalsVetoed: 0,
      debatesJoined: 0,
      assignedDay: state.day,
      lastProgressDay: initialProgress > 0 ? state.day : 0,
      fulfilledDay: initialStage === 'fulfilled' ? state.day : 0,
      relations: normalizeRelations(colonist.relations),
    };
    applyModifiersToMind(mind);
    state.minds.push(mind);

    if (mind.stage === 'fulfilled') {
      state.totalAmbitionsFulfilled += 1;
    }

    const goalSpec = SIM_LIFE_GOAL_CATALOG[mind.lifeGoalId];
    const factionSpec = SIM_CIVIC_FACTION_CATALOG[mind.civicFaction];
    const summary = `${mind.name} embraced the ${goalSpec.label} ambition and aligned with the ${factionSpec.label}.`;
    state.chronicle = pushChronicle(state.chronicle, state.day, 'ambition', summary);

    return {
      state,
      mind: cloneMind(mind),
      created: true,
      evolved: false,
      stageChanged: true,
      previousStage: null,
      newStage: mind.stage,
      factionChanged: true,
      summary,
    };
  }

  // Evolve existing colonist mind
  const mind = state.minds[existingIdx];
  const previousStage = mind.stage;
  const previousFaction = mind.civicFaction;

  mind.name = cleanName;
  if (colonist.ideologyMemes !== undefined) {
    mind.ideologyMemes = normalizeKnownMemes(colonist.ideologyMemes);
  }
  if (colonist.nobleTitle !== undefined) {
    mind.nobleTitle = normalizeNobleTitle(colonist.nobleTitle);
  }
  if (colonist.combatRole !== undefined) {
    mind.combatRole = normalizeCombatRole(colonist.combatRole);
  }
  if (colonist.isMayor !== undefined) {
    mind.isMayor = Boolean(colonist.isMayor);
  }
  if (colonist.isMechanitor !== undefined) {
    mind.isMechanitor = Boolean(colonist.isMechanitor);
  }
  if (colonist.hasBionic !== undefined) {
    mind.hasBionic = Boolean(colonist.hasBionic);
  }
  if (colonist.married !== undefined) {
    mind.married = Boolean(colonist.married);
  }
  if (colonist.relations !== undefined) {
    mind.relations = {
      ...mind.relations,
      ...normalizeRelations(colonist.relations),
    };
  }

  const nextFaction = deriveColonistCivicFaction({
    lifeGoalId: mind.lifeGoalId,
    ideologyMemes: mind.ideologyMemes,
    nobleTitle: mind.nobleTitle,
    combatRole: mind.combatRole,
    isMayor: mind.isMayor,
    isMechanitor: mind.isMechanitor,
    hasBionic: mind.hasBionic,
    trait: colonist.trait,
    seed: state.seed,
    colonistId: mind.id,
  });
  const factionChanged = nextFaction !== previousFaction;
  mind.civicFaction = nextFaction;

  // Compute progress / unmet drift evolution
  let gained = 0;
  if (colonist.progressDelta !== undefined && Number.isFinite(colonist.progressDelta)) {
    gained = Math.max(0, round2(colonist.progressDelta));
  } else if (colonist.goalActionPerformed) {
    const skills = colonist.skills ?? {};
    const goalSpec = SIM_LIFE_GOAL_CATALOG[mind.lifeGoalId];
    const topSkill = goalSpec.primarySkills.reduce((acc, sk) => {
      const val = Number((skills as Record<string, number | undefined>)[sk]) || 0;
      return Math.max(acc, val);
    }, 0);
    gained = clamp(Math.round(8 + topSkill * 0.4), 8, 15);
  }

  if (gained > 0 && mind.progress < 100) {
    mind.progress = round2(clamp(mind.progress + gained, 0, 100));
    mind.unmetDays = 0;
    mind.lastProgressDay = state.day;
  } else if (
    colonist.idleDaysDelta !== undefined &&
    Number.isFinite(colonist.idleDaysDelta) &&
    colonist.idleDaysDelta > 0 &&
    mind.stage !== 'fulfilled'
  ) {
    mind.unmetDays = round2(mind.unmetDays + colonist.idleDaysDelta);
  }

  applyModifiersToMind(mind);
  const stageChanged = mind.stage !== previousStage;

  if (stageChanged && mind.stage === 'fulfilled' && mind.fulfilledDay === 0) {
    mind.fulfilledDay = state.day;
    state.totalAmbitionsFulfilled += 1;
  }

  const goalSpec = SIM_LIFE_GOAL_CATALOG[mind.lifeGoalId];
  let summary: string;
  if (stageChanged && mind.stage === 'fulfilled') {
    summary = `${mind.name} fulfilled the ${goalSpec.label} life ambition as ${goalSpec.stageTitles.fulfilled}.`;
    state.chronicle = pushChronicle(state.chronicle, state.day, 'career', summary);
  } else if (stageChanged) {
    summary = `${mind.name} rose to ${SIM_CAREER_STAGE_LABELS[mind.stage]} (${goalSpec.stageTitles[mind.stage]}) in ${goalSpec.label}.`;
    state.chronicle = pushChronicle(state.chronicle, state.day, 'career', summary);
  } else if (factionChanged) {
    const newFac = SIM_CIVIC_FACTION_CATALOG[mind.civicFaction];
    summary = `${mind.name} shifted civic allegiance to the ${newFac.label}.`;
    state.chronicle = pushChronicle(state.chronicle, state.day, 'faction', summary);
  } else if (mind.unmetDays >= UNMET_AMBITION_DRIFT_DAYS) {
    summary = `${mind.name} grew restless after ${Math.floor(mind.unmetDays)} days without ${goalSpec.label} progress.`;
  } else {
    summary = `${mind.name} progressed ${goalSpec.label} to ${Math.round(mind.progress)}% (${SIM_CAREER_STAGE_LABELS[mind.stage]}).`;
  }

  return {
    state,
    mind: cloneMind(mind),
    created: false,
    evolved: true,
    stageChanged,
    previousStage,
    newStage: mind.stage,
    factionChanged,
    summary,
  };
}

export function getCivicFactionBreakdown(
  state: Readonly<FreeThinkingSimMindsState>
): CivicFactionBreakdownEntry[] {
  const total = state.minds.length;
  return SIM_CIVIC_FACTION_IDS.map((faction) => {
    const members = state.minds.filter((m) => m.civicFaction === faction);
    const count = members.length;
    const sharePct = total > 0 ? round2((count / total) * 100) : 0;
    const avgProgress =
      count > 0
        ? round2(members.reduce((sum, m) => sum + m.progress, 0) / count)
        : 0;
    const avgMoodModifier =
      count > 0
        ? round2(members.reduce((sum, m) => sum + m.totalMoodModifier, 0) / count)
        : 0;
    return {
      faction,
      label: SIM_CIVIC_FACTION_CATALOG[faction].label,
      memberCount: count,
      sharePct,
      avgProgress,
      avgMoodModifier,
      memberIds: members.map((m) => m.id),
    };
  });
}

// ── AUTONOMOUS PROPOSAL GENERATION & INTER-SIM COUNCIL DEBATES ───────────────

function buildProposalMotivation(
  proposerName: string,
  kind: SimProposalKind,
  context: Readonly<SimProposalGenerationContext> = {}
): string {
  const speaker = firstDisplayName(proposerName);
  const season = context.season ?? 'spring';
  const lowFood = (context.foodDaysRemaining ?? 10) < 6;
  const highThreat = (context.threatLevel ?? 20) >= 55;

  let text: string;
  switch (kind) {
    case 'expand_hydroponics_wing':
      if (season === 'autumn' || season === 'winter') {
        text = `${speaker} argues we must expand Hydroponics before winter frost strikes.`;
      } else if (lowFood) {
        text = `${speaker} warns food reserves are shrinking and urges an immediate Hydroponics Wing expansion.`;
      } else {
        text = `${speaker} proposes expanding the Hydroponics Wing to lock in dependable indoor harvests.`;
      }
      break;
    case 'reinforce_bastion_defenses':
      if (highThreat) {
        text = `${speaker} warns enemy scouts are massing and urges us to reinforce Bastion Defenses now.`;
      } else {
        text = `${speaker} argues stronger Bastion Defenses will shield our workshops before the next raid hits.`;
      }
      break;
    case 'host_lantern_festival':
      text = `${speaker} proposes hosting a Lantern Festival to lift colony spirits and calm civic tension.`;
      break;
    case 'fund_schoolhouse_expansion':
      text = `${speaker} petitions to fund a Schoolhouse Expansion so frontier children gain skilled mentorship.`;
      break;
    case 'commission_alien_xeno_forge':
      text = `${speaker} champions commissioning an Alien Xeno-Forge to craft masterwork gear and bionic frames.`;
      break;
    case 'summon_diabolus_boss':
      text = `${speaker} challenges the council to summon a Diabolus Boss and claim its mechanoid signal chip.`;
      break;
    case 'found_daughter_colony':
      text = `${speaker} advocates founding a Daughter Colony while our settlers and stockpiles can back a second hearth.`;
      break;
    case 'build_dyson_collector':
      text = `${speaker} urges building a Dyson Collector to power starship yards and deep-rift laboratories.`;
      break;
  }

  return sanitizePlainEnglishLabel(text, `${speaker} proposes a new colony project.`, 120);
}

function isProposalActive(status: SimProposalStatus): boolean {
  return status === 'proposed' || status === 'debated' || status === 'deferred';
}

export function generateAutonomousSimProposal(
  inputState: Readonly<FreeThinkingSimMindsState>,
  context: Readonly<SimProposalGenerationContext> = {}
): GenerateProposalResult {
  const state = cloneState(inputState);
  const currentDay =
    context.day !== undefined && Number.isFinite(context.day) && context.day >= state.day
      ? round2(context.day)
      : state.day;
  state.day = currentDay;

  if (state.minds.length === 0) {
    return {
      state,
      proposal: null,
      created: false,
      summary: 'No tracked colonists are available to pitch a colony proposal.',
    };
  }

  const activeProposals = state.proposals.filter((p) => isProposalActive(p.status));
  if (activeProposals.length >= MAX_ACTIVE_PROPOSALS) {
    return {
      state,
      proposal: null,
      created: false,
      summary: `Council docket already holds ${MAX_ACTIVE_PROPOSALS} active proposals awaiting resolution.`,
    };
  }

  const activeKinds = new Set<SimProposalKind>(activeProposals.map((p) => p.kind));

  // Select proposer deterministically
  let proposer: SimColonistMind | undefined;
  if (context.proposerId) {
    const cleanProposerId = sanitizeId(context.proposerId, '', MAX_COLONIST_ID_LEN);
    proposer = state.minds.find((m) => m.id === cleanProposerId);
  }
  if (!proposer) {
    let bestScore = -Infinity;
    for (const m of state.minds) {
      const score =
        m.unmetDays * 4.5 +
        (m.stage !== 'fulfilled' ? 12 : 4) +
        (100 - m.progress) * 0.12 -
        m.proposalsSubmitted * 3 +
        deterministicUnitFloat(state.seed, currentDay, m.id, `pitch_${state.proposalSeq}`) * 5;
      if (score > bestScore) {
        bestScore = score;
        proposer = m;
      }
    }
  }
  if (!proposer) {
    return {
      state,
      proposal: null,
      created: false,
      summary: 'Unable to select an eligible proposer from tracked colonists.',
    };
  }

  const currentEra: SimColonyEra =
    context.era && (SIM_COLONY_ERAS as readonly string[]).includes(context.era)
      ? context.era
      : currentDay >= 45
        ? 'cosmic'
        : currentDay >= 25
          ? 'bionic'
          : currentDay >= 10
            ? 'industrial'
            : 'frontier';

  // Choose proposal kind deterministically
  let chosenKind: SimProposalKind | null = null;
  if (
    context.preferredKind &&
    (SIM_PROPOSAL_KINDS as readonly string[]).includes(context.preferredKind)
  ) {
    if (activeKinds.has(context.preferredKind)) {
      const existingLabel = SIM_PROPOSAL_CATALOG[context.preferredKind].label;
      return {
        state,
        proposal: null,
        created: false,
        summary: `${existingLabel} is already active on the colony council docket.`,
      };
    }
    chosenKind = context.preferredKind;
  } else {
    const goalSpec = SIM_LIFE_GOAL_CATALOG[proposer.lifeGoalId];
    let bestKindScore = -Infinity;
    for (const kind of SIM_PROPOSAL_KINDS) {
      if (activeKinds.has(kind)) continue;
      const spec = SIM_PROPOSAL_CATALOG[kind];
      let score = spec.baseUrgency * 0.35;

      if (goalSpec.favoriteProposals.includes(kind)) score += 28;
      if (spec.primaryFaction === proposer.civicFaction) score += 16;
      else if (spec.secondaryFaction === proposer.civicFaction) score += 8;

      const deltaEra = eraRank(spec.era) - eraRank(currentEra);
      if (deltaEra === 0) score += 16;
      else if (deltaEra > 0) score -= 45 * deltaEra;

      if (kind === 'expand_hydroponics_wing') {
        if (context.season === 'autumn' || context.season === 'winter') score += 26;
        if ((context.foodDaysRemaining ?? 10) < 6) score += 32;
      } else if (kind === 'reinforce_bastion_defenses') {
        if ((context.threatLevel ?? 20) >= 55) score += 34;
      } else if (kind === 'host_lantern_festival') {
        if ((context.colonyMoodAvg ?? 70) < 58) score += 24;
        if (state.factionTension >= 35) score += 20;
      } else if (kind === 'fund_schoolhouse_expansion') {
        if ((context.childrenCount ?? 0) > 0) score += 26;
      } else if (kind === 'commission_alien_xeno_forge') {
        if (context.hasAlienArtifacts) score += 22;
      } else if (kind === 'summon_diabolus_boss') {
        if (context.hasMechanitor) score += 24;
      } else if (kind === 'found_daughter_colony') {
        if ((context.population ?? state.minds.length) >= 8) score += 22;
      } else if (kind === 'build_dyson_collector') {
        if ((context.powerSurplusPct ?? 20) < 10) score += 26;
      }

      score +=
        deterministicUnitFloat(
          state.seed,
          currentDay,
          proposer.id,
          `kind_${kind}_${state.proposalSeq}`
        ) * 6;

      if (score > bestKindScore) {
        bestKindScore = score;
        chosenKind = kind;
      }
    }
  }

  if (!chosenKind) {
    return {
      state,
      proposal: null,
      created: false,
      summary: 'All eligible colony project proposals are already active on the council docket.',
    };
  }

  const spec = SIM_PROPOSAL_CATALOG[chosenKind];
  let urgency = spec.baseUrgency;
  if (chosenKind === 'expand_hydroponics_wing') {
    if (context.season === 'autumn' || context.season === 'winter') urgency += 14;
    if ((context.foodDaysRemaining ?? 10) < 5) urgency += 18;
  } else if (chosenKind === 'reinforce_bastion_defenses' && (context.threatLevel ?? 20) >= 60) {
    urgency += 20;
  } else if (chosenKind === 'host_lantern_festival' && state.factionTension >= 40) {
    urgency += 15;
  } else if (chosenKind === 'build_dyson_collector' && (context.powerSurplusPct ?? 20) < 0) {
    urgency += 18;
  }
  urgency = Math.round(clamp(urgency, 15, 99));

  state.proposalSeq += 1;
  state.lastProposalDay = currentDay;
  proposer.proposalsSubmitted += 1;

  const proposalId = sanitizeId(
    `prop_${(state.seed & 0xffff).toString(16)}_${state.proposalSeq}`,
    `prop_${state.proposalSeq}`,
    MAX_PROPOSAL_ID_LEN
  );

  const motivation = buildProposalMotivation(proposer.name, chosenKind, context);
  const proposal: SimColonyProposal = {
    id: proposalId,
    kind: chosenKind,
    title: spec.label,
    era: currentEra,
    status: 'proposed',
    proposerId: proposer.id,
    proposerName: proposer.name,
    proposerFaction: proposer.civicFaction,
    proposerGoalId: proposer.lifeGoalId,
    cost: cloneCost(spec.cost),
    urgency,
    motivation,
    createdDay: currentDay,
    resolvedDay: 0,
    deferredCount: 0,
    endorserIds: [],
    questionerIds: [],
    opposerIds: [],
    transcript: [],
    leaderDecision: null,
    leaderRationale: '',
  };

  // Prune oldest resolved proposal if at storage cap
  if (state.proposals.length >= MAX_STORED_PROPOSALS) {
    const resolvedIdx = state.proposals.findIndex((p) => !isProposalActive(p.status));
    if (resolvedIdx >= 0) {
      state.proposals.splice(resolvedIdx, 1);
    } else {
      state.proposals.shift();
    }
  }
  state.proposals.push(proposal);

  const summary = `${proposer.name} pitched ${spec.label} (${formatCostSummary(spec.cost)}, urgency ${urgency}%).`;
  state.chronicle = pushChronicle(state.chronicle, currentDay, 'proposal', summary);

  return {
    state,
    proposal: cloneProposal(proposal),
    created: true,
    summary,
  };
}

function buildCouncilDialogueLine(params: {
  speakerName: string;
  faction: SimCivicFactionId;
  stance: SimDebateStance;
  proposalKind: SimProposalKind;
  proposerName: string;
  primaryReason: 'faction' | 'ideology' | 'affinity' | 'stress' | 'cost' | 'goal';
}): string {
  const speaker = firstDisplayName(params.speakerName);
  const proposer = firstDisplayName(params.proposerName);
  const project = SIM_PROPOSAL_CATALOG[params.proposalKind].shortTitle;
  const factionLabel = SIM_CIVIC_FACTION_CATALOG[params.faction].label;

  let raw: string;
  if (params.stance === 'endorse') {
    switch (params.primaryReason) {
      case 'stress':
        raw = `${speaker} backs ${proposer}: "${project} cannot wait while survival margins stay tight."`;
        break;
      case 'ideology':
        raw = `${speaker} endorses ${project}: "This honors our beliefs and strengthens the whole settlement."`;
        break;
      case 'affinity':
        raw = `${speaker} stands with ${proposer}: "I trust this plan and vote yes on ${project}."`;
        break;
      case 'goal':
        raw = `${speaker} cheers ${project}: "This advances our highest frontier craft and vision."`;
        break;
      default:
        raw = `${speaker} speaks for the ${factionLabel}: "Count our full support behind ${project}."`;
        break;
    }
  } else if (params.stance === 'oppose') {
    switch (params.primaryReason) {
      case 'stress':
        raw = `${speaker} objects: "We cannot drain steel and silver on ${project} under survival strain."`;
        break;
      case 'ideology':
        raw = `${speaker} opposes ${project}: "This clashes with our principles and invites needless danger."`;
        break;
      case 'affinity':
        raw = `${speaker} pushes back on ${proposer}: "${project} serves ambition more than colony safety."`;
        break;
      default:
        raw = `${speaker} warns for the ${factionLabel}: "The ${project} cost outweighs its return right now."`;
        break;
    }
  } else {
    switch (params.primaryReason) {
      case 'cost':
      case 'stress':
        raw = `${speaker} asks ${proposer}: "Can our reserves absorb ${project} without risking winter rations?"`;
        break;
      case 'ideology':
        raw = `${speaker} questions ${project}: "Show us clear safeguards before we commit colony crews."`;
        break;
      default:
        raw = `${speaker} presses ${proposer}: "What timeline makes ${project} pay off for every district?"`;
        break;
    }
  }

  return sanitizePlainEnglishLabel(raw, `${speaker} weighed in on ${project}.`, 112);
}

interface EvaluatedParticipantVote {
  id: string;
  name: string;
  faction: SimCivicFactionId;
  stance: SimDebateStance;
  score: number;
  primaryReason: 'faction' | 'ideology' | 'affinity' | 'stress' | 'cost' | 'goal';
  inRoster: boolean;
}

export function deliberateProposalAmongSims(
  inputState: Readonly<FreeThinkingSimMindsState>,
  proposalId: string,
  participants?: readonly (string | SimDebateParticipantInput)[],
  debateContext: Readonly<SimDebateContext> = {}
): DeliberateProposalResult {
  const state = cloneState(inputState);
  const cleanProposalId = sanitizeId(proposalId, '', MAX_PROPOSAL_ID_LEN);
  const proposal = state.proposals.find((p) => p.id === cleanProposalId);

  if (!proposal) {
    return {
      state,
      proposal: null,
      debated: false,
      endorserIds: [],
      questionerIds: [],
      opposerIds: [],
      stancesByColonistId: {},
      transcript: [],
      consensusScore: 0,
      factionSplit: false,
      summary: 'Proposal not found on the council docket.',
    };
  }

  if (proposal.status === 'approved' || proposal.status === 'vetoed') {
    return {
      state,
      proposal: cloneProposal(proposal),
      debated: false,
      endorserIds: [...proposal.endorserIds],
      questionerIds: [...proposal.questionerIds],
      opposerIds: [...proposal.opposerIds],
      stancesByColonistId: {},
      transcript: proposal.transcript.map((l) => ({ ...l })),
      consensusScore: 0,
      factionSplit: proposal.endorserIds.length > 0 && proposal.opposerIds.length > 0,
      summary: `${proposal.title} was already resolved and cannot be reopened for debate.`,
    };
  }

  const spec = SIM_PROPOSAL_CATALOG[proposal.kind];
  const baseStress = clamp(
    debateContext.survivalStress ??
      ((debateContext.foodDaysRemaining !== undefined && debateContext.foodDaysRemaining < 4
        ? 75
        : 0) +
        (debateContext.threatLevel !== undefined && debateContext.threatLevel >= 65 ? 60 : 0)) /
        (debateContext.foodDaysRemaining !== undefined &&
        debateContext.foodDaysRemaining < 4 &&
        debateContext.threatLevel !== undefined &&
        debateContext.threatLevel >= 65
          ? 2
          : 1),
    0,
    100
  );

  // Normalize participant list (default: all roster sims except proposer)
  const rawList: (string | SimDebateParticipantInput)[] =
    Array.isArray(participants) && participants.length > 0
      ? [...participants]
      : state.minds.filter((m) => m.id !== proposal.proposerId).map((m) => m.id);

  const seenIds = new Set<string>();
  const votes: EvaluatedParticipantVote[] = [];

  for (const item of rawList) {
    const rawId = typeof item === 'string' ? item : item.id;
    const pid = sanitizeId(rawId, '', MAX_COLONIST_ID_LEN);
    if (!pid || pid === proposal.proposerId || seenIds.has(pid)) continue;
    seenIds.add(pid);

    const rosterMind = state.minds.find((m) => m.id === pid);
    const inputObj = typeof item === 'string' ? null : item;

    if (!rosterMind && !inputObj) continue;

    const name = sanitizePlainEnglishLabel(
      inputObj?.name ?? rosterMind?.name ?? 'Councilor',
      'Councilor',
      MAX_COLONIST_NAME_LEN
    );
    const goalId: SimLifeGoalId =
      inputObj?.lifeGoalId && (SIM_LIFE_GOAL_IDS as readonly string[]).includes(inputObj.lifeGoalId)
        ? inputObj.lifeGoalId
        : rosterMind?.lifeGoalId ?? 'master_architect';
    const faction: SimCivicFactionId =
      inputObj?.civicFaction &&
      (SIM_CIVIC_FACTION_IDS as readonly string[]).includes(inputObj.civicFaction)
        ? inputObj.civicFaction
        : rosterMind?.civicFaction ?? SIM_LIFE_GOAL_CATALOG[goalId].defaultFaction;
    const memes =
      inputObj?.ideologyMemes !== undefined
        ? normalizeKnownMemes(inputObj.ideologyMemes)
        : rosterMind?.ideologyMemes ?? [];
    const affinity = clamp(
      inputObj?.relationshipToProposer ?? rosterMind?.relations[proposal.proposerId] ?? 0,
      -100,
      100
    );
    const stress = clamp(inputObj?.survivalStress ?? baseStress, 0, 100);

    // Compute deterministic stance score components
    let factionDelta = 0;
    const facSpec = SIM_CIVIC_FACTION_CATALOG[faction];
    if (faction === spec.primaryFaction || faction === spec.secondaryFaction) {
      factionDelta = 26;
    } else if (facSpec.ally === spec.primaryFaction) {
      factionDelta = 12;
    } else if (facSpec.rival === spec.primaryFaction) {
      factionDelta = -24;
    }

    let ideologyDelta = 0;
    for (const meme of memes) {
      if (meme === 'flesh_purity') {
        if (proposal.kind === 'commission_alien_xeno_forge') ideologyDelta -= 32;
        else if (proposal.kind === 'summon_diabolus_boss') ideologyDelta -= 20;
        else if (proposal.kind === 'host_lantern_festival' || proposal.kind === 'fund_schoolhouse_expansion') {
          ideologyDelta += 14;
        }
      } else if (meme === 'transhumanist') {
        if (proposal.kind === 'commission_alien_xeno_forge') ideologyDelta += 26;
        else if (proposal.kind === 'build_dyson_collector') ideologyDelta += 18;
      } else if (meme === 'void_worship') {
        if (proposal.kind === 'commission_alien_xeno_forge' || proposal.kind === 'build_dyson_collector') {
          ideologyDelta += 22;
        } else if (proposal.kind === 'summon_diabolus_boss') {
          ideologyDelta += 14;
        }
      } else if (meme === 'raider') {
        if (proposal.kind === 'summon_diabolus_boss') ideologyDelta += 24;
        else if (proposal.kind === 'reinforce_bastion_defenses') ideologyDelta += 16;
        else if (proposal.kind === 'host_lantern_festival') ideologyDelta -= 14;
      } else if (meme === 'tree_connection') {
        if (proposal.kind === 'expand_hydroponics_wing' || proposal.kind === 'host_lantern_festival') {
          ideologyDelta += 16;
        } else if (proposal.kind === 'commission_alien_xeno_forge' || proposal.kind === 'build_dyson_collector') {
          ideologyDelta -= 16;
        }
      } else if (meme === 'collectivist') {
        if (
          proposal.kind === 'expand_hydroponics_wing' ||
          proposal.kind === 'fund_schoolhouse_expansion' ||
          proposal.kind === 'reinforce_bastion_defenses'
        ) {
          ideologyDelta += 16;
        }
      } else if (meme === 'high_life') {
        if (proposal.kind === 'host_lantern_festival') ideologyDelta += 24;
      } else if (meme === 'tunneler') {
        if (proposal.kind === 'reinforce_bastion_defenses' || proposal.kind === 'expand_hydroponics_wing') {
          ideologyDelta += 14;
        }
      }
    }

    let goalDelta = 0;
    if (spec.sponsorGoals.includes(goalId)) {
      goalDelta += 18;
    }
    if (goalId === 'dynasty_founder' && proposal.kind === 'summon_diabolus_boss') {
      goalDelta -= 22;
    }

    const affinityDelta = Math.round(affinity * 0.25); // -25..+25

    let stressDelta = 0;
    if (stress >= 55) {
      if (spec.survivalEssential) {
        stressDelta = 24;
      } else if (spec.riskyUnderShortage) {
        stressDelta = -28;
      } else {
        stressDelta = -12;
      }
    }

    const jitter =
      (deterministicUnitFloat(state.seed, state.day, pid, `debate_${proposal.id}`) - 0.5) * 6;
    const totalScore = round2(
      factionDelta + ideologyDelta + goalDelta + affinityDelta + stressDelta + jitter
    );

    const stance: SimDebateStance =
      totalScore >= 14 ? 'endorse' : totalScore <= -12 ? 'oppose' : 'question';

    // Identify dominant motivation for crisp plain-English dialogue
    const drivers: Array<{
      reason: 'faction' | 'ideology' | 'affinity' | 'stress' | 'cost' | 'goal';
      mag: number;
    }> = [
      { reason: 'stress', mag: Math.abs(stressDelta) },
      { reason: 'ideology', mag: Math.abs(ideologyDelta) },
      { reason: 'affinity', mag: Math.abs(affinityDelta) },
      { reason: 'faction', mag: Math.abs(factionDelta) },
      { reason: 'goal', mag: Math.abs(goalDelta) },
      { reason: 'cost', mag: stance === 'question' ? 14 : 0 },
    ];
    drivers.sort((a, b) => b.mag - a.mag);
    const primaryReason = drivers[0]?.reason ?? 'faction';

    votes.push({
      id: pid,
      name,
      faction,
      stance,
      score: totalScore,
      primaryReason,
      inRoster: Boolean(rosterMind),
    });

    if (rosterMind) {
      rosterMind.debatesJoined += 1;
    }
  }

  const endorserIds = votes.filter((v) => v.stance === 'endorse').map((v) => v.id);
  const questionerIds = votes.filter((v) => v.stance === 'question').map((v) => v.id);
  const opposerIds = votes.filter((v) => v.stance === 'oppose').map((v) => v.id);
  const stancesByColonistId: Record<string, SimDebateStance> = {};
  for (const v of votes) {
    stancesByColonistId[v.id] = v.stance;
  }

  // Select 2..4 representative voices for crisp Inter-Sim Council Dialogue transcript
  const transcript: SimCouncilDialogueLine[] = [];
  if (votes.length <= MAX_TRANSCRIPT_LINES) {
    if (votes.length < MIN_TRANSCRIPT_LINES) {
      // Proposer opens the floor so the dialogue transcript always has 2..4 lines
      transcript.push({
        speakerId: proposal.proposerId,
        speakerName: proposal.proposerName,
        faction: proposal.proposerFaction,
        stance: 'endorse',
        line: proposal.motivation,
      });
    }
    for (const v of votes) {
      transcript.push({
        speakerId: v.id,
        speakerName: v.name,
        faction: v.faction,
        stance: v.stance,
        line: buildCouncilDialogueLine({
          speakerName: v.name,
          faction: v.faction,
          stance: v.stance,
          proposalKind: proposal.kind,
          proposerName: proposal.proposerName,
          primaryReason: v.primaryReason,
        }),
      });
    }
  } else {
    // Pick up to 4 diverse voices (covering endorse, question, oppose where present)
    const picked: EvaluatedParticipantVote[] = [];
    const pickFirst = (stance: SimDebateStance) => {
      const candidates = votes
        .filter((v) => v.stance === stance && !picked.includes(v))
        .sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
      if (candidates[0]) picked.push(candidates[0]);
    };
    pickFirst('endorse');
    pickFirst('oppose');
    pickFirst('question');
    const remaining = votes
      .filter((v) => !picked.includes(v))
      .sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
    for (const extra of remaining) {
      if (picked.length >= MAX_TRANSCRIPT_LINES) break;
      picked.push(extra);
    }
    for (const v of picked.slice(0, MAX_TRANSCRIPT_LINES)) {
      transcript.push({
        speakerId: v.id,
        speakerName: v.name,
        faction: v.faction,
        stance: v.stance,
        line: buildCouncilDialogueLine({
          speakerName: v.name,
          faction: v.faction,
          stance: v.stance,
          proposalKind: proposal.kind,
          proposerName: proposal.proposerName,
          primaryReason: v.primaryReason,
        }),
      });
    }
  }

  // If zero participants existed at all, ensure proposer + neutral council note keeps 2 lines
  if (transcript.length === 1) {
    transcript.push({
      speakerId: proposal.proposerId,
      speakerName: proposal.proposerName,
      faction: proposal.proposerFaction,
      stance: 'question',
      line: sanitizePlainEnglishLabel(
        `${firstDisplayName(proposal.proposerName)} invites the Colony Leader to weigh the ${spec.shortTitle} budget.`,
        'Council invites review of the project budget.',
        112
      ),
    });
  }

  const consensusScore =
    votes.length > 0
      ? Math.round(
          clamp(((endorserIds.length - opposerIds.length) / votes.length) * 100, -100, 100)
        )
      : 0;
  const factionSplit = endorserIds.length > 0 && opposerIds.length > 0;

  proposal.endorserIds = endorserIds;
  proposal.questionerIds = questionerIds;
  proposal.opposerIds = opposerIds;
  proposal.transcript = transcript.slice(0, MAX_TRANSCRIPT_LINES);
  if (proposal.status === 'proposed') {
    proposal.status = 'debated';
  }

  state.totalDebatesHeld += 1;
  if (factionSplit) {
    state.factionTension = round2(clamp(state.factionTension + 2, 0, 100));
  }

  const summary = `Council debated ${proposal.title}: ${endorserIds.length} endorsed, ${questionerIds.length} questioned, ${opposerIds.length} opposed.`;
  state.chronicle = pushChronicle(state.chronicle, state.day, 'debate', summary);

  return {
    state,
    proposal: cloneProposal(proposal),
    debated: true,
    endorserIds: [...endorserIds],
    questionerIds: [...questionerIds],
    opposerIds: [...opposerIds],
    stancesByColonistId,
    transcript: proposal.transcript.map((line) => ({ ...line })),
    consensusScore,
    factionSplit,
    summary,
  };
}

// ── AUTONOMOUS LEADER RESOLUTION (ZERO AUTOPILOT NAGGING) ────────────────────

function computeCostShortfalls(
  treasury: Readonly<SimColonyTreasury>,
  cost: Readonly<SimProposalCost>
): string[] {
  const shortfalls: string[] = [];
  if (treasury.silver < cost.silver) {
    shortfalls.push(`Need ${Math.ceil(cost.silver - treasury.silver)} more Silver`);
  }
  if (treasury.wood < cost.wood) {
    shortfalls.push(`Need ${Math.ceil(cost.wood - treasury.wood)} more Wood`);
  }
  if (treasury.steel < cost.steel) {
    shortfalls.push(`Need ${Math.ceil(cost.steel - treasury.steel)} more Steel`);
  }
  if (treasury.component < cost.component) {
    const diff = Math.ceil(cost.component - treasury.component);
    shortfalls.push(`Need ${diff} more ${diff === 1 ? 'Component' : 'Components'}`);
  }
  return shortfalls;
}

function isCostHonest(cost: Readonly<SimProposalCost>): boolean {
  const vals = [cost.silver, cost.wood, cost.steel, cost.component];
  if (vals.some((v) => !Number.isFinite(v) || v < 0)) return false;
  const total = cost.silver + cost.wood + cost.steel + cost.component;
  return total > 0;
}

function buildLeaderRationale(
  leaderName: string,
  decision: 'approved' | 'deferred' | 'vetoed',
  proposalTitle: string,
  detail: string
): string {
  const cleanLeader = sanitizePlainEnglishLabel(leaderName, 'Colony Leader', 28);
  const verb =
    decision === 'approved' ? 'approved' : decision === 'deferred' ? 'deferred' : 'vetoed';
  return sanitizePlainEnglishLabel(
    `${cleanLeader} ${verb} ${proposalTitle}: ${detail}`,
    `${cleanLeader} ${verb} ${proposalTitle}.`,
    120
  );
}

export function resolveSimProposalAutonomously(
  inputState: Readonly<FreeThinkingSimMindsState>,
  proposalId: string,
  inputTreasury: Readonly<SimColonyTreasury>,
  opts: Readonly<ResolveProposalOptions> = {}
): ResolveProposalResult {
  const snapshotTreasury = cloneTreasury(inputTreasury);
  const cleanProposalId = sanitizeId(proposalId, '', MAX_PROPOSAL_ID_LEN);
  const originalProposal = inputState.proposals.find((p) => p.id === cleanProposalId);

  if (!originalProposal) {
    return {
      state: cloneState(inputState),
      treasury: snapshotTreasury,
      proposal: null,
      decision: 'rejected',
      ok: false,
      rolledBack: true,
      costsDeducted: { ...ZERO_COST },
      shortfalls: ['Proposal does not exist on the council docket'],
      proposerProgressDelta: 0,
      proposerMoodDelta: 0,
      supporterMoodDelta: 0,
      opposerMoodDelta: 0,
      factionTensionDelta: 0,
      rationale: 'Proposal could not be resolved because it is no longer on the council docket.',
      summary: 'Resolution skipped: proposal not found.',
    };
  }

  if (originalProposal.status === 'approved' || originalProposal.status === 'vetoed') {
    return {
      state: cloneState(inputState),
      treasury: snapshotTreasury,
      proposal: cloneProposal(originalProposal),
      decision: 'rejected',
      ok: false,
      rolledBack: true,
      costsDeducted: { ...ZERO_COST },
      shortfalls: ['Proposal was already resolved'],
      proposerProgressDelta: 0,
      proposerMoodDelta: 0,
      supporterMoodDelta: 0,
      opposerMoodDelta: 0,
      factionTensionDelta: 0,
      rationale: `${originalProposal.title} was already resolved on day ${originalProposal.resolvedDay}.`,
      summary: `Duplicate resolution blocked for ${originalProposal.title}.`,
    };
  }

  // Zero-freebie / cost-honesty validation (atomic guard before any mutation!)
  if (!isCostHonest(originalProposal.cost)) {
    return {
      state: cloneState(inputState),
      treasury: snapshotTreasury,
      proposal: cloneProposal(originalProposal),
      decision: 'rejected',
      ok: false,
      rolledBack: true,
      costsDeducted: { ...ZERO_COST },
      shortfalls: ['Proposal cost must be strictly positive and non-negative'],
      proposerProgressDelta: 0,
      proposerMoodDelta: 0,
      supporterMoodDelta: 0,
      opposerMoodDelta: 0,
      factionTensionDelta: 0,
      rationale: `${originalProposal.title} rejected to uphold zero-freebie resource integrity.`,
      summary: `Invalid cost rolled back for ${originalProposal.title}.`,
    };
  }

  const leaderName = sanitizePlainEnglishLabel(
    opts.leaderName ?? 'Colony Leader',
    'Colony Leader',
    28
  );
  const spec = SIM_PROPOSAL_CATALOG[originalProposal.kind];
  const cost = cloneCost(originalProposal.cost);
  const shortfalls = computeCostShortfalls(snapshotTreasury, cost);
  const canAfford = shortfalls.length === 0;

  const floors = {
    silver: Math.max(0, Number(opts.reserveFloors?.silver ?? DEFAULT_LEADER_RESERVE_FLOORS.silver)),
    wood: Math.max(0, Number(opts.reserveFloors?.wood ?? DEFAULT_LEADER_RESERVE_FLOORS.wood)),
    steel: Math.max(0, Number(opts.reserveFloors?.steel ?? DEFAULT_LEADER_RESERVE_FLOORS.steel)),
    component: Math.max(
      0,
      Number(opts.reserveFloors?.component ?? DEFAULT_LEADER_RESERVE_FLOORS.component)
    ),
    foodDaysRemaining: Math.max(
      0,
      Number(
        opts.reserveFloors?.foodDaysRemaining ??
          DEFAULT_LEADER_RESERVE_FLOORS.foodDaysRemaining
      )
    ),
  };

  const foodDays = snapshotTreasury.foodDaysRemaining ?? 10;
  const foodCritical = foodDays < floors.foodDaysRemaining;
  const silverAfter = snapshotTreasury.silver - cost.silver;
  const breachesSilverReserve = silverAfter < floors.silver;
  const strongOpposition =
    originalProposal.opposerIds.length > originalProposal.endorserIds.length;
  const highStress = (opts.survivalStress ?? 0) >= 65;

  // Determine target decision: manual override or hands-free autonomous Leader logic
  let chosenAction: 'approve' | 'defer' | 'veto';
  let autoReasonDetail = '';

  if (opts.mode === 'manual' && opts.manualDecision) {
    chosenAction = opts.manualDecision;
    autoReasonDetail =
      chosenAction === 'approve'
        ? `committed ${formatCostSummary(cost)} by executive authorization.`
        : chosenAction === 'defer'
          ? 'queued for a later council session without spending colony reserves.'
          : 'declined by executive order to preserve colony priorities.';
  } else {
    // Autonomous Leader decision tree — zero autopilot nagging!
    if (foodCritical && !spec.survivalEssential) {
      chosenAction = 'veto';
      autoReasonDetail = `protected critical food reserves (${round2(foodDays)} days remaining) over non-essential spending.`;
    } else if (
      spec.riskyUnderShortage &&
      (breachesSilverReserve || highStress) &&
      (strongOpposition || silverAfter < Math.floor(floors.silver * 0.75) || highStress)
    ) {
      chosenAction = 'veto';
      autoReasonDetail = `safeguarded critical silver and survival reserves from high-risk expenditure.`;
    } else if (!canAfford) {
      if (strongOpposition && !spec.survivalEssential) {
        chosenAction = 'veto';
        autoReasonDetail = `rejected due to council opposition and insufficient stores (${shortfalls[0]}).`;
      } else {
        chosenAction = 'defer';
        autoReasonDetail = `queued without cost until supplies recover (${shortfalls.join(', ')}).`;
      }
    } else if (strongOpposition && !spec.survivalEssential && originalProposal.urgency < 85) {
      chosenAction = 'veto';
      autoReasonDetail = `honored council opposition (${originalProposal.opposerIds.length} opposed vs ${originalProposal.endorserIds.length} endorsed) and protected reserves.`;
    } else if (breachesSilverReserve && !spec.survivalEssential && originalProposal.urgency < 80) {
      chosenAction = 'defer';
      autoReasonDetail = `queued without cost to keep at least ${floors.silver} Silver in emergency reserve.`;
    } else {
      chosenAction = 'approve';
      autoReasonDetail = `committed ${formatCostSummary(cost)} to advance colony readiness and morale.`;
    }
  }

  // Strict atomic check on Approve (including manual approve!) — rollback completely on ANY shortfall!
  if (chosenAction === 'approve' && !canAfford) {
    const rationale = sanitizePlainEnglishLabel(
      `${leaderName} could not approve ${originalProposal.title}: atomic rollback triggered (${shortfalls.join(', ')}).`,
      'Approval rolled back due to insufficient colony treasury.',
      120
    );
    return {
      state: cloneState(inputState),
      treasury: snapshotTreasury,
      proposal: cloneProposal(originalProposal),
      decision: 'rejected',
      ok: false,
      rolledBack: true,
      costsDeducted: { ...ZERO_COST },
      shortfalls,
      proposerProgressDelta: 0,
      proposerMoodDelta: 0,
      supporterMoodDelta: 0,
      opposerMoodDelta: 0,
      factionTensionDelta: 0,
      rationale,
      summary: `Atomic rollback for ${originalProposal.title}: ${shortfalls.join(', ')}.`,
    };
  }

  // Commit path: safe clone of state & treasury
  const state = cloneState(inputState);
  const nextTreasury = cloneTreasury(snapshotTreasury);
  const resolveDay =
    opts.day !== undefined && Number.isFinite(opts.day) && opts.day >= state.day
      ? round2(opts.day)
      : state.day;
  state.day = resolveDay;

  const proposal = state.proposals.find((p) => p.id === cleanProposalId)!;

  if (chosenAction === 'approve') {
    // Atomic treasury deduction (verified non-negative above)
    nextTreasury.silver = round2(nextTreasury.silver - cost.silver);
    nextTreasury.wood = round2(nextTreasury.wood - cost.wood);
    nextTreasury.steel = round2(nextTreasury.steel - cost.steel);
    nextTreasury.component = round2(nextTreasury.component - cost.component);

    const rationale = buildLeaderRationale(
      leaderName,
      'approved',
      proposal.title,
      autoReasonDetail
    );
    proposal.status = 'approved';
    proposal.leaderDecision = 'approved';
    proposal.leaderRationale = rationale;
    proposal.resolvedDay = resolveDay;

    let proposerProgressDelta = 0;
    const proposerMind = state.minds.find((m) => m.id === proposal.proposerId);
    if (proposerMind) {
      const prevProg = proposerMind.progress;
      const prevStage = proposerMind.stage;
      proposerMind.progress = round2(
        clamp(proposerMind.progress + PROPOSAL_APPROVE_PROGRESS_BONUS, 0, 100)
      );
      proposerProgressDelta = round2(proposerMind.progress - prevProg);
      proposerMind.unmetDays = 0;
      proposerMind.lastProgressDay = resolveDay;
      proposerMind.proposalsApproved += 1;
      proposerMind.proposalMoodDelta = clamp(
        proposerMind.proposalMoodDelta + PROPOSAL_SUPPORTER_MOOD_BONUS,
        -8,
        8
      );
      proposerMind.proposalMoodRemainingDays = PROPOSAL_MOOD_DURATION_DAYS;
      applyModifiersToMind(proposerMind);

      if (proposerMind.stage === 'fulfilled' && prevStage !== 'fulfilled') {
        proposerMind.fulfilledDay = resolveDay;
        state.totalAmbitionsFulfilled += 1;
      }
    }

    for (const supporterId of proposal.endorserIds) {
      if (supporterId === proposal.proposerId) continue;
      const mind = state.minds.find((m) => m.id === supporterId);
      if (!mind) continue;
      mind.proposalMoodDelta = clamp(
        mind.proposalMoodDelta + PROPOSAL_SUPPORTER_MOOD_BONUS,
        -8,
        8
      );
      mind.proposalMoodRemainingDays = PROPOSAL_MOOD_DURATION_DAYS;
      applyModifiersToMind(mind);
    }

    for (const opposerId of proposal.opposerIds) {
      const mind = state.minds.find((m) => m.id === opposerId);
      if (!mind) continue;
      mind.proposalMoodDelta = clamp(
        mind.proposalMoodDelta + PROPOSAL_OPPOSER_MOOD_PENALTY,
        -8,
        8
      );
      mind.proposalMoodRemainingDays = PROPOSAL_OPPOSER_DISSENT_DAYS;
      applyModifiersToMind(mind);
    }

    const prevTension = state.factionTension;
    const rawTensionDelta =
      proposal.kind === 'host_lantern_festival'
        ? PROPOSAL_FESTIVAL_TENSION_RELIEF
        : proposal.opposerIds.length > 0
          ? 1
          : -1;
    state.factionTension = round2(clamp(state.factionTension + rawTensionDelta, 0, 100));
    const factionTensionDelta = round2(state.factionTension - prevTension);

    state.totalProposalsApproved += 1;
    state.chronicle = pushChronicle(state.chronicle, resolveDay, 'decision', rationale);

    return {
      state,
      treasury: nextTreasury,
      proposal: cloneProposal(proposal),
      decision: 'approved',
      ok: true,
      rolledBack: false,
      costsDeducted: cost,
      shortfalls: [],
      proposerProgressDelta,
      proposerMoodDelta: PROPOSAL_SUPPORTER_MOOD_BONUS,
      supporterMoodDelta: PROPOSAL_SUPPORTER_MOOD_BONUS,
      opposerMoodDelta: proposal.opposerIds.length > 0 ? PROPOSAL_OPPOSER_MOOD_PENALTY : 0,
      factionTensionDelta,
      rationale,
      summary: `${leaderName} approved ${proposal.title} (${formatCostSummary(cost)} spent, proposer +${proposerProgressDelta} progress).`,
    };
  }

  if (chosenAction === 'defer') {
    const rationale = buildLeaderRationale(
      leaderName,
      'deferred',
      proposal.title,
      autoReasonDetail
    );
    proposal.status = 'deferred';
    proposal.leaderDecision = 'deferred';
    proposal.leaderRationale = rationale;
    proposal.deferredCount += 1;
    state.totalProposalsDeferred += 1;
    state.chronicle = pushChronicle(state.chronicle, resolveDay, 'decision', rationale);

    return {
      state,
      treasury: nextTreasury,
      proposal: cloneProposal(proposal),
      decision: 'deferred',
      ok: true,
      rolledBack: false,
      costsDeducted: { ...ZERO_COST },
      shortfalls,
      proposerProgressDelta: 0,
      proposerMoodDelta: 0,
      supporterMoodDelta: 0,
      opposerMoodDelta: 0,
      factionTensionDelta: 0,
      rationale,
      summary: `${leaderName} deferred ${proposal.title} without spending reserves.`,
    };
  }

  // Veto path
  const rationale = buildLeaderRationale(
    leaderName,
    'vetoed',
    proposal.title,
    autoReasonDetail
  );
  proposal.status = 'vetoed';
  proposal.leaderDecision = 'vetoed';
  proposal.leaderRationale = rationale;
  proposal.resolvedDay = resolveDay;

  const proposerMind = state.minds.find((m) => m.id === proposal.proposerId);
  if (proposerMind) {
    proposerMind.proposalsVetoed += 1;
    proposerMind.proposalMoodDelta = clamp(
      proposerMind.proposalMoodDelta + PROPOSAL_VETO_FRUSTRATION_PENALTY,
      -8,
      8
    );
    proposerMind.proposalMoodRemainingDays = PROPOSAL_MOOD_DURATION_DAYS;
    applyModifiersToMind(proposerMind);
  }

  const prevTension = state.factionTension;
  state.factionTension = round2(clamp(state.factionTension + PROPOSAL_VETO_TENSION_RISE, 0, 100));
  const factionTensionDelta = round2(state.factionTension - prevTension);
  state.totalProposalsVetoed += 1;
  state.chronicle = pushChronicle(state.chronicle, resolveDay, 'decision', rationale);

  return {
    state,
    treasury: nextTreasury,
    proposal: cloneProposal(proposal),
    decision: 'vetoed',
    ok: true,
    rolledBack: false,
    costsDeducted: { ...ZERO_COST },
    shortfalls,
    proposerProgressDelta: 0,
    proposerMoodDelta: PROPOSAL_VETO_FRUSTRATION_PENALTY,
    supporterMoodDelta: 0,
    opposerMoodDelta: 0,
    factionTensionDelta,
    rationale,
    summary: `${leaderName} vetoed ${proposal.title} to protect colony reserves (proposer ${PROPOSAL_VETO_FRUSTRATION_PENALTY} mood, tension +${factionTensionDelta}).`,
  };
}

// ── DAILY SIMULATION STEP ────────────────────────────────────────────────────

export function stepFreeThinkingSimMindsDaily(
  inputState: Readonly<FreeThinkingSimMindsState>,
  input: number | Readonly<StepFreeThinkingSimMindsDailyInput> = 1
): {
  state: FreeThinkingSimMindsState;
  treasury: SimColonyTreasury | null;
  report: StepFreeThinkingSimMindsDailyReport;
} {
  const opts: Readonly<StepFreeThinkingSimMindsDailyInput> =
    typeof input === 'number' ? { days: input } : input;

  let state = cloneState(inputState);
  const startDay = state.day;
  const daysAdvanced =
    opts.day !== undefined && Number.isFinite(opts.day) && opts.day > startDay
      ? clamp(round2(opts.day - startDay), 0.25, 30)
      : clamp(round2(opts.days ?? 1), 0.25, 30);
  const endDay = round2(startDay + daysAdvanced);
  state.day = endDay;

  const activeSet = new Set<string>(
    (opts.activeGoalColonistIds ?? []).map((id) => sanitizeId(id, '', MAX_COLONIST_ID_LEN))
  );
  const progressMap = opts.progressByColonistId ?? {};

  const stageAdvancements: StepFreeThinkingSimMindsDailyReport['stageAdvancements'] = [];
  const restlessColonistIds: string[] = [];

  for (const mind of state.minds) {
    const prevStage = mind.stage;
    const explicitDelta = Math.max(0, round2(Number(progressMap[mind.id]) || 0));
    const didGoalWork = activeSet.has(mind.id) || explicitDelta > 0;

    if (mind.stage !== 'fulfilled') {
      if (didGoalWork) {
        const gain = explicitDelta > 0 ? explicitDelta : round2(6 * daysAdvanced);
        mind.progress = round2(clamp(mind.progress + gain, 0, 100));
        mind.unmetDays = 0;
        mind.lastProgressDay = endDay;
      } else {
        mind.unmetDays = round2(mind.unmetDays + daysAdvanced);
      }
    }

    if (mind.proposalMoodRemainingDays > 0) {
      mind.proposalMoodRemainingDays = round2(
        Math.max(0, mind.proposalMoodRemainingDays - daysAdvanced)
      );
      if (mind.proposalMoodRemainingDays <= 0) {
        mind.proposalMoodDelta = 0;
      }
    }

    applyModifiersToMind(mind);

    if (mind.stage !== prevStage) {
      const goalLabel = SIM_LIFE_GOAL_CATALOG[mind.lifeGoalId].label;
      if (mind.stage === 'fulfilled' && mind.fulfilledDay === 0) {
        mind.fulfilledDay = endDay;
        state.totalAmbitionsFulfilled += 1;
      }
      stageAdvancements.push({
        colonistId: mind.id,
        colonistName: mind.name,
        goalLabel,
        newStage: mind.stage,
      });
      state.chronicle = pushChronicle(
        state.chronicle,
        endDay,
        'career',
        `${mind.name} reached ${SIM_CAREER_STAGE_LABELS[mind.stage]} in ${goalLabel}.`
      );
    }

    if (mind.unmetDays >= UNMET_AMBITION_DRIFT_DAYS && mind.stage !== 'fulfilled') {
      restlessColonistIds.push(mind.id);
    }
  }

  // Gentle daily faction tension decay
  state.factionTension = round2(
    clamp(state.factionTension - DAILY_TENSION_DECAY * daysAdvanced, 0, 100)
  );

  // Optional hands-free autonomous living loop (propose -> debate -> Leader resolve)
  let nextTreasury: SimColonyTreasury | null = opts.treasury ? cloneTreasury(opts.treasury) : null;
  let generatedProposalId: string | null = null;
  let resolvedProposalId: string | null = null;
  let leaderDecision: SimLeaderDecision | null = null;

  if (opts.autoProposeAndResolve && nextTreasury && state.minds.length > 0) {
    // 1. Re-evaluate any deferred proposal first if treasury now covers it
    const deferred = state.proposals.find((p) => p.status === 'deferred');
    if (deferred && computeCostShortfalls(nextTreasury, deferred.cost).length === 0) {
      const res = resolveSimProposalAutonomously(state, deferred.id, nextTreasury, {
        mode: 'autonomous',
        leaderName: opts.leaderName,
        reserveFloors: opts.reserveFloors,
        survivalStress: opts.survivalStress,
        day: endDay,
      });
      state = res.state;
      nextTreasury = res.treasury;
      resolvedProposalId = deferred.id;
      leaderDecision = res.decision;
    } else {
      // 2. Pitch a new proposal if cooldown elapsed and no pending proposal awaits debate
      const pending = state.proposals.find(
        (p) => p.status === 'proposed' || p.status === 'debated'
      );
      let targetProposalId = pending?.id ?? null;

      if (!targetProposalId && endDay - state.lastProposalDay >= PROPOSAL_AUTO_INTERVAL_DAYS) {
        const gen = generateAutonomousSimProposal(state, {
          day: endDay,
          era: opts.era,
          season: opts.season,
          foodDaysRemaining: opts.foodDaysRemaining ?? nextTreasury.foodDaysRemaining,
          threatLevel: opts.threatLevel,
          colonyMoodAvg: opts.colonyMoodAvg,
          childrenCount: opts.childrenCount,
          population: opts.population ?? state.minds.length,
          powerSurplusPct: opts.powerSurplusPct,
          hasAlienArtifacts: opts.hasAlienArtifacts,
          hasMechanitor: opts.hasMechanitor,
          treasury: nextTreasury,
        });
        state = gen.state;
        if (gen.created && gen.proposal) {
          generatedProposalId = gen.proposal.id;
          targetProposalId = gen.proposal.id;
        }
      }

      if (targetProposalId) {
        const target = state.proposals.find((p) => p.id === targetProposalId);
        if (target && target.status === 'proposed') {
          const deb = deliberateProposalAmongSims(state, targetProposalId, undefined, {
            survivalStress: opts.survivalStress,
            foodDaysRemaining: opts.foodDaysRemaining ?? nextTreasury.foodDaysRemaining,
            threatLevel: opts.threatLevel,
          });
          state = deb.state;
        }

        const res = resolveSimProposalAutonomously(state, targetProposalId, nextTreasury, {
          mode: 'autonomous',
          leaderName: opts.leaderName,
          reserveFloors: opts.reserveFloors,
          survivalStress: opts.survivalStress,
          day: endDay,
        });
        state = res.state;
        nextTreasury = res.treasury;
        resolvedProposalId = targetProposalId;
        leaderDecision = res.decision;
      }
    }
  }

  const summaryParts = [
    `Day ${endDay}: ${state.minds.length} free-thinking colonists stepped`,
  ];
  if (stageAdvancements.length > 0) {
    summaryParts.push(`${stageAdvancements.length} career advancement(s)`);
  }
  if (restlessColonistIds.length > 0) {
    summaryParts.push(`${restlessColonistIds.length} restless`);
  }
  if (leaderDecision && resolvedProposalId) {
    summaryParts.push(`council decision ${leaderDecision}`);
  }

  return {
    state,
    treasury: nextTreasury,
    report: {
      startDay,
      endDay,
      daysAdvanced,
      stageAdvancements,
      restlessColonistIds,
      generatedProposalId,
      resolvedProposalId,
      leaderDecision,
      summary: sanitizePlainEnglishLabel(
        `${summaryParts.join('; ')}.`,
        `Day ${endDay} colony minds updated.`,
        140
      ),
    },
  };
}

// ── PLAIN-ENGLISH TELEMETRY DIGEST ───────────────────────────────────────────

export function getFreeThinkingSimMindsDigest(
  state: Readonly<FreeThinkingSimMindsState>
): FreeThinkingSimMindsDigest {
  const breakdown = getCivicFactionBreakdown(state);
  const factionCounts: Record<SimCivicFactionId, number> = {
    progressivists: 0,
    traditionalists: 0,
    expansionists: 0,
    guardians: 0,
  };
  for (const entry of breakdown) {
    factionCounts[entry.faction] = entry.memberCount;
  }

  const fulfilledCount = state.minds.filter((m) => m.stage === 'fulfilled').length;
  const restlessMinds = state.minds.filter(
    (m) => m.unmetDays >= UNMET_AMBITION_DRIFT_DAYS && m.stage !== 'fulfilled'
  );
  const activeProposals = state.proposals.filter((p) => isProposalActive(p.status));

  const colonistLines = state.minds.map((m) => {
    const goalSpec = SIM_LIFE_GOAL_CATALOG[m.lifeGoalId];
    const facSpec = SIM_CIVIC_FACTION_CATALOG[m.civicFaction];
    const stageLabel = SIM_CAREER_STAGE_LABELS[m.stage];
    const moodStr =
      m.totalMoodModifier >= 0 ? `+${m.totalMoodModifier}` : `${m.totalMoodModifier}`;
    const workPct = Math.round(m.ambitionWorkModifier * 100);
    const workStr = workPct >= 0 ? `+${workPct}%` : `${workPct}%`;
    return sanitizePlainEnglishLabel(
      `${m.name}: ${goalSpec.label} (${stageLabel}, ${Math.round(m.progress)}%) | ${facSpec.label} | Mood ${moodStr}, Work ${workStr}`,
      `${m.name}: ${goalSpec.label}`,
      128
    );
  });

  const factionLines = breakdown.map((entry) =>
    sanitizePlainEnglishLabel(
      `${entry.label}: ${entry.memberCount} settlers (${Math.round(entry.sharePct)}%), avg career ${Math.round(entry.avgProgress)}%`,
      `${entry.label}: ${entry.memberCount} settlers`,
      96
    )
  );

  const proposalLines = state.proposals.map((p) => {
    const statusLabel = SIM_PROPOSAL_STATUS_LABELS[p.status];
    return sanitizePlainEnglishLabel(
      `${p.title} (${statusLabel}) by ${p.proposerName} | Cost: ${formatCostSummary(p.cost)} | Votes: ${p.endorserIds.length} yes, ${p.questionerIds.length} ask, ${p.opposerIds.length} no`,
      `${p.title} (${statusLabel})`,
      140
    );
  });

  const latestWithTranscript = [...state.proposals]
    .reverse()
    .find((p) => p.transcript.length > 0);
  const latestTranscriptLines = latestWithTranscript
    ? latestWithTranscript.transcript.map((line) =>
        sanitizePlainEnglishLabel(
          `[${SIM_DEBATE_STANCE_LABELS[line.stance]}] ${line.line}`,
          line.line,
          128
        )
      )
    : [];

  const alerts: string[] = [];
  if (restlessMinds.length > 0) {
    alerts.push(
      sanitizePlainEnglishLabel(
        `${restlessMinds.length} restless settler(s) starved of ambition progress for 6 or more days.`,
        'Restless colonists need career progress.',
        112
      )
    );
  }
  if (state.factionTension >= 45) {
    alerts.push(
      sanitizePlainEnglishLabel(
        `Elevated civic faction tension (${Math.round(state.factionTension)}%) — consider a Lantern Festival or balanced council approvals.`,
        'Civic faction tension is elevated.',
        120
      )
    );
  }
  const deferredProposals = state.proposals.filter((p) => p.status === 'deferred');
  if (deferredProposals.length > 0) {
    alerts.push(
      sanitizePlainEnglishLabel(
        `${deferredProposals.length} deferred colony proposal(s) queued without cost awaiting supplies.`,
        'Deferred proposals await supplies.',
        112
      )
    );
  }

  const headline = sanitizePlainEnglishLabel(
    `Day ${state.day} Living Minds: ${state.minds.length} settlers, ${fulfilledCount} fulfilled, ${activeProposals.length} active proposal(s), ${Math.round(state.factionTension)}% tension`,
    `Day ${state.day} Living Minds Council`,
    128
  );
  const ambitionSummary = sanitizePlainEnglishLabel(
    `${fulfilledCount} of ${state.minds.length} ambitions fulfilled; ${restlessMinds.length} experiencing restless drift.`,
    'Ambitions tracked.',
    120
  );
  const factionSummary = sanitizePlainEnglishLabel(
    `Factions: ${factionCounts.progressivists} Progressivists, ${factionCounts.traditionalists} Traditionalists, ${factionCounts.expansionists} Expansionists, ${factionCounts.guardians} Guardians (tension ${Math.round(state.factionTension)}%).`,
    'Civic factions balanced.',
    140
  );
  const councilSummary = sanitizePlainEnglishLabel(
    `Council record: ${state.totalProposalsApproved} approved, ${state.totalProposalsDeferred} deferred, ${state.totalProposalsVetoed} vetoed across ${state.totalDebatesHeld} debates.`,
    'Council record ready.',
    128
  );

  return {
    day: state.day,
    headline,
    ambitionSummary,
    factionSummary,
    councilSummary,
    trackedColonists: state.minds.length,
    fulfilledCount,
    restlessCount: restlessMinds.length,
    factionTension: state.factionTension,
    factionCounts,
    activeProposalCount: activeProposals.length,
    totalProposalsApproved: state.totalProposalsApproved,
    totalProposalsDeferred: state.totalProposalsDeferred,
    totalProposalsVetoed: state.totalProposalsVetoed,
    colonistLines,
    factionLines,
    proposalLines,
    latestTranscriptLines,
    alerts,
    recentChronicle: state.chronicle.map((c) => `Day ${c.day}: ${c.text}`),
  };
}

// ── DUAL-MODE LOSSLESS SERIALIZATION (<= 2,500 B RICH & <= 850 B COMPACT) ───

type ColonistRef = number | string;

type RichMindTuple = [
  id: string,
  name: string,
  gf: number, // (goalIdx << 2) | factionIdx
  progress: number,
  unmetDays: number,
  moodDelta: number,
  moodRem: number,
  memeMask: number,
  roleFlags: number,
  statPack: number, // sub|app|vet|deb packed 6 bits each
  assignedDay: number,
  lastProgressDay: number,
  fulfilledDay: number,
];

type CompactMindTuple = [
  id: string,
  name: string,
  gf: number,
  progress: number,
  unmetDays: number,
  moodDelta: number,
  moodRem: number,
  memeMask: number,
  roleFlags: number,
  statPack: number,
];

type RichTranscriptTuple = [speakerRef: ColonistRef, stanceIdx: number, line: string];

type RichProposalTuple = [
  id: string,
  kindIdx: number,
  eraIdx: number,
  statusIdx: number,
  proposerRef: ColonistRef,
  urgency: number,
  createdDay: number,
  resolvedDay: number,
  deferredCount: number,
  endorsers: ColonistRef[],
  questioners: ColonistRef[],
  opposers: ColonistRef[],
  decisionIdx: number, // 0=none, 1=approved, 2=deferred, 3=vetoed, 4=rejected
  motivation: string,
  rationale: string,
  transcript: RichTranscriptTuple[],
  customCost?: [number, number, number, number],
];

type CompactProposalTuple = [
  id: string,
  kindIdx: number,
  eraIdx: number,
  statusIdx: number,
  proposerRef: ColonistRef,
  urgency: number,
  createdDay: number,
  resolvedDay: number,
  deferredCount: number,
  endorsers: ColonistRef[],
  questioners: ColonistRef[],
  opposers: ColonistRef[],
  decisionIdx: number,
];

type CompactChronicleTuple = [day: number, categoryIdx: number, text: string];

interface EncodedSimMindsSaveRich {
  v: number;
  m: 'r';
  s: number;
  d: number;
  t: number;
  sq: number;
  lp: number;
  st: [number, number, number, number, number];
  co: RichMindTuple[];
  pr: RichProposalTuple[];
  ch: CompactChronicleTuple[];
}

interface EncodedSimMindsSaveCompact {
  v: number;
  m: 'c';
  s: number;
  d: number;
  t: number;
  sq: number;
  lp: number;
  st: [number, number, number, number, number];
  co: CompactMindTuple[];
  pr: CompactProposalTuple[];
}

function encodeMemesMask(memes: readonly KnownIdeologyMeme[]): number {
  let mask = 0;
  for (let i = 0; i < KNOWN_IDEOLOGY_MEMES.length; i += 1) {
    if (memes.includes(KNOWN_IDEOLOGY_MEMES[i])) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function decodeMemesMask(mask: number): KnownIdeologyMeme[] {
  const safeMask = Number(mask) >>> 0;
  const out: KnownIdeologyMeme[] = [];
  for (let i = 0; i < KNOWN_IDEOLOGY_MEMES.length; i += 1) {
    if ((safeMask & (1 << i)) !== 0) {
      out.push(KNOWN_IDEOLOGY_MEMES[i]);
    }
  }
  return out;
}

function encodeRoleFlags(mind: Readonly<SimColonistMind>): number {
  const nobleIdx = Math.max(0, SIM_NOBLE_TITLES.indexOf(mind.nobleTitle)) & 0x7;
  const combatIdx = Math.max(0, SIM_COMBAT_ROLES.indexOf(mind.combatRole)) & 0x7;
  return (
    nobleIdx |
    (combatIdx << 3) |
    (mind.isMayor ? 1 << 6 : 0) |
    (mind.isMechanitor ? 1 << 7 : 0) |
    (mind.hasBionic ? 1 << 8 : 0) |
    (mind.married ? 1 << 9 : 0)
  );
}

function decodeRoleFlags(flags: number): {
  nobleTitle: SimNobleTitle;
  combatRole: SimCombatRole;
  isMayor: boolean;
  isMechanitor: boolean;
  hasBionic: boolean;
  married: boolean;
} {
  const safe = Number(flags) >>> 0;
  return {
    nobleTitle: SIM_NOBLE_TITLES[safe & 0x7] ?? 'untracked',
    combatRole: SIM_COMBAT_ROLES[(safe >> 3) & 0x7] ?? 'civilian',
    isMayor: (safe & (1 << 6)) !== 0,
    isMechanitor: (safe & (1 << 7)) !== 0,
    hasBionic: (safe & (1 << 8)) !== 0,
    married: (safe & (1 << 9)) !== 0,
  };
}

function encodeStatPack(mind: Readonly<SimColonistMind>): number {
  const sub = clamp(Math.floor(mind.proposalsSubmitted), 0, 63);
  const app = clamp(Math.floor(mind.proposalsApproved), 0, 63);
  const vet = clamp(Math.floor(mind.proposalsVetoed), 0, 63);
  const deb = clamp(Math.floor(mind.debatesJoined), 0, 63);
  return ((sub << 18) | (app << 12) | (vet << 6) | deb) >>> 0;
}

function decodeStatPack(pack: number): {
  proposalsSubmitted: number;
  proposalsApproved: number;
  proposalsVetoed: number;
  debatesJoined: number;
} {
  const safe = Number(pack) >>> 0;
  return {
    proposalsSubmitted: (safe >>> 18) & 0x3f,
    proposalsApproved: (safe >>> 12) & 0x3f,
    proposalsVetoed: (safe >>> 6) & 0x3f,
    debatesJoined: safe & 0x3f,
  };
}

function encodeDecisionIdx(decision: SimLeaderDecision | null): number {
  switch (decision) {
    case 'approved':
      return 1;
    case 'deferred':
      return 2;
    case 'vetoed':
      return 3;
    case 'rejected':
      return 4;
    default:
      return 0;
  }
}

function decodeDecisionIdx(idx: number): SimLeaderDecision | null {
  switch (Number(idx)) {
    case 1:
      return 'approved';
    case 2:
      return 'deferred';
    case 3:
      return 'vetoed';
    case 4:
      return 'rejected';
    default:
      return null;
  }
}

function encodeColonistRef(
  colonistId: string,
  idToIdx: ReadonlyMap<string, number>
): ColonistRef {
  const idx = idToIdx.get(colonistId);
  if (idx !== undefined) return idx;
  return sanitizeId(colonistId, 'col_unknown', MAX_COLONIST_ID_LEN);
}

function decodeColonistRef(
  ref: unknown,
  minds: readonly SimColonistMind[]
): { id: string; name: string; faction: SimCivicFactionId } {
  if (typeof ref === 'number' && Number.isInteger(ref) && ref >= 0 && ref < minds.length) {
    const m = minds[ref];
    return { id: m.id, name: m.name, faction: m.civicFaction };
  }
  const cleanId = sanitizeId(String(ref ?? ''), 'col_unknown', MAX_COLONIST_ID_LEN);
  const found = minds.find((m) => m.id === cleanId);
  if (found) {
    return { id: found.id, name: found.name, faction: found.civicFaction };
  }
  return { id: cleanId, name: 'Settler', faction: 'traditionalists' };
}

function costsEqual(a: Readonly<SimProposalCost>, b: Readonly<SimProposalCost>): boolean {
  return (
    a.silver === b.silver &&
    a.wood === b.wood &&
    a.steel === b.steel &&
    a.component === b.component
  );
}

function buildRichSaveObject(state: Readonly<FreeThinkingSimMindsState>): EncodedSimMindsSaveRich {
  const minds = state.minds.slice(0, MAX_TRACKED_SIM_MINDS);
  const idToIdx = new Map<string, number>();
  minds.forEach((m, idx) => idToIdx.set(m.id, idx));

  const co: RichMindTuple[] = minds.map((m) => {
    const goalIdx = Math.max(0, SIM_LIFE_GOAL_IDS.indexOf(m.lifeGoalId));
    const facIdx = Math.max(0, SIM_CIVIC_FACTION_IDS.indexOf(m.civicFaction));
    return [
      sanitizeId(m.id, 'col_settler', MAX_COLONIST_ID_LEN),
      sanitizePlainEnglishLabel(m.name, 'Settler', 18),
      (goalIdx << 2) | facIdx,
      round2(clamp(m.progress, 0, 100)),
      round2(Math.max(0, m.unmetDays)),
      Math.round(clamp(m.proposalMoodDelta, -8, 8)),
      round2(Math.max(0, m.proposalMoodRemainingDays)),
      encodeMemesMask(m.ideologyMemes),
      encodeRoleFlags(m),
      encodeStatPack(m),
      round2(Math.max(1, m.assignedDay)),
      round2(Math.max(0, m.lastProgressDay)),
      round2(Math.max(0, m.fulfilledDay)),
    ];
  });

  const pr: RichProposalTuple[] = state.proposals.slice(-MAX_STORED_PROPOSALS).map((p) => {
    const spec = SIM_PROPOSAL_CATALOG[p.kind];
    const transcriptTuples: RichTranscriptTuple[] = p.transcript
      .slice(0, MAX_TRANSCRIPT_LINES)
      .map((line) => [
        encodeColonistRef(line.speakerId, idToIdx),
        Math.max(0, SIM_DEBATE_STANCES.indexOf(line.stance)),
        sanitizePlainEnglishLabel(line.line, 'Council comment.', 96),
      ]);
    const tuple: RichProposalTuple = [
      sanitizeId(p.id, 'prop_1', MAX_PROPOSAL_ID_LEN),
      Math.max(0, SIM_PROPOSAL_KINDS.indexOf(p.kind)),
      Math.max(0, SIM_COLONY_ERAS.indexOf(p.era)),
      Math.max(0, SIM_PROPOSAL_STATUSES.indexOf(p.status)),
      encodeColonistRef(p.proposerId, idToIdx),
      Math.round(clamp(p.urgency, 1, 100)),
      round2(Math.max(1, p.createdDay)),
      round2(Math.max(0, p.resolvedDay)),
      Math.max(0, Math.floor(p.deferredCount)),
      p.endorserIds.map((id) => encodeColonistRef(id, idToIdx)),
      p.questionerIds.map((id) => encodeColonistRef(id, idToIdx)),
      p.opposerIds.map((id) => encodeColonistRef(id, idToIdx)),
      encodeDecisionIdx(p.leaderDecision),
      sanitizePlainEnglishLabel(p.motivation, '', 96),
      sanitizePlainEnglishLabel(p.leaderRationale, '', 96),
      transcriptTuples,
    ];
    if (!costsEqual(p.cost, spec.cost)) {
      tuple.push([p.cost.silver, p.cost.wood, p.cost.steel, p.cost.component]);
    }
    return tuple;
  });

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_SIM_MINDS_CHRONICLE)
    .map((c) => [
      round2(Math.max(1, c.day)),
      Math.max(0, SIM_CHRONICLE_CATEGORIES.indexOf(c.category)),
      sanitizePlainEnglishLabel(c.text, 'Colony update.', 72),
    ]);

  return {
    v: FREE_SIM_MINDS_SAVE_VERSION,
    m: 'r',
    s: state.seed >>> 0,
    d: round2(Math.max(1, state.day)),
    t: round2(clamp(state.factionTension, 0, 100)),
    sq: Math.max(0, Math.floor(state.proposalSeq)),
    lp: round2(Math.max(0, state.lastProposalDay)),
    st: [
      Math.max(0, Math.floor(state.totalProposalsApproved)),
      Math.max(0, Math.floor(state.totalProposalsDeferred)),
      Math.max(0, Math.floor(state.totalProposalsVetoed)),
      Math.max(0, Math.floor(state.totalDebatesHeld)),
      Math.max(0, Math.floor(state.totalAmbitionsFulfilled)),
    ],
    co,
    pr,
    ch,
  };
}

function enforceRichSaveBudget(
  payload: EncodedSimMindsSaveRich,
  maxBytes: number
): string {
  let encoded = JSON.stringify(payload);
  if (utf8ByteLength(encoded) <= maxBytes) return encoded;

  // Deep clone mutable trim working copy; NEVER truncate 32-char colonist IDs!
  const trimmed: EncodedSimMindsSaveRich = {
    ...payload,
    co: payload.co.map((row) => [...row] as RichMindTuple),
    pr: payload.pr.map(
      (row) =>
        [
          row[0],
          row[1],
          row[2],
          row[3],
          row[4],
          row[5],
          row[6],
          row[7],
          row[8],
          [...row[9]],
          [...row[10]],
          [...row[11]],
          row[12],
          row[13],
          row[14],
          row[15].map((tr) => [...tr] as RichTranscriptTuple),
          ...(row[16] ? [[...row[16]] as [number, number, number, number]] : []),
        ] as RichProposalTuple
    ),
    ch: payload.ch.map((row) => [...row] as CompactChronicleTuple),
  };

  // Step 1: Trim oldest chronicle entries first
  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) > maxBytes) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  // Step 2: Strip verbose reconstructible text on oldest resolved proposals first
  for (let i = 0; i < trimmed.pr.length && utf8ByteLength(encoded) > maxBytes; i += 1) {
    const status = SIM_PROPOSAL_STATUSES[trimmed.pr[i][3]];
    if (status && !isProposalActive(status)) {
      trimmed.pr[i][15] = [];
      trimmed.pr[i][13] = '';
      trimmed.pr[i][14] = '';
      encoded = JSON.stringify(trimmed);
    }
  }

  // Step 3: Drop oldest resolved proposals if still over budget
  while (trimmed.pr.length > 1 && utf8ByteLength(encoded) > maxBytes) {
    const resolvedIdx = trimmed.pr.findIndex((row) => {
      const status = SIM_PROPOSAL_STATUSES[row[3]];
      return status && !isProposalActive(status);
    });
    if (resolvedIdx >= 0) {
      trimmed.pr.splice(resolvedIdx, 1);
      encoded = JSON.stringify(trimmed);
    } else {
      break;
    }
  }

  // Step 4: Strip reconstructible text on remaining proposals (decoded deterministically!)
  for (let i = 0; i < trimmed.pr.length && utf8ByteLength(encoded) > maxBytes; i += 1) {
    trimmed.pr[i][15] = [];
    trimmed.pr[i][13] = '';
    trimmed.pr[i][14] = '';
    encoded = JSON.stringify(trimmed);
  }

  // Step 5: Trim display names slightly (NEVER truncate row[0] 32-char ID!)
  if (utf8ByteLength(encoded) > maxBytes) {
    for (const row of trimmed.co) {
      row[1] = row[1].slice(0, 10);
    }
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

function buildCompactWireObject(
  state: Readonly<FreeThinkingSimMindsState>,
  selectedMinds: readonly SimColonistMind[],
  selectedProposals: readonly SimColonyProposal[],
  nameLimit = 12
): EncodedSimMindsSaveCompact {
  const idToIdx = new Map<string, number>();
  selectedMinds.forEach((m, idx) => idToIdx.set(m.id, idx));

  const co: CompactMindTuple[] = selectedMinds.map((m) => {
    const goalIdx = Math.max(0, SIM_LIFE_GOAL_IDS.indexOf(m.lifeGoalId));
    const facIdx = Math.max(0, SIM_CIVIC_FACTION_IDS.indexOf(m.civicFaction));
    return [
      sanitizeId(m.id, 'col_settler', MAX_COLONIST_ID_LEN),
      sanitizePlainEnglishLabel(m.name, 'Settler', nameLimit),
      (goalIdx << 2) | facIdx,
      round2(clamp(m.progress, 0, 100)),
      round2(Math.max(0, m.unmetDays)),
      Math.round(clamp(m.proposalMoodDelta, -8, 8)),
      round2(Math.max(0, m.proposalMoodRemainingDays)),
      encodeMemesMask(m.ideologyMemes),
      encodeRoleFlags(m),
      encodeStatPack(m),
    ];
  });

  const pr: CompactProposalTuple[] = selectedProposals.map((p) => [
    sanitizeId(p.id, 'p1', MAX_PROPOSAL_ID_LEN),
    Math.max(0, SIM_PROPOSAL_KINDS.indexOf(p.kind)),
    Math.max(0, SIM_COLONY_ERAS.indexOf(p.era)),
    Math.max(0, SIM_PROPOSAL_STATUSES.indexOf(p.status)),
    encodeColonistRef(p.proposerId, idToIdx),
    Math.round(clamp(p.urgency, 1, 100)),
    round2(Math.max(1, p.createdDay)),
    round2(Math.max(0, p.resolvedDay)),
    Math.max(0, Math.floor(p.deferredCount)),
    p.endorserIds.filter((id) => idToIdx.has(id)).map((id) => idToIdx.get(id)!),
    p.questionerIds.filter((id) => idToIdx.has(id)).map((id) => idToIdx.get(id)!),
    p.opposerIds.filter((id) => idToIdx.has(id)).map((id) => idToIdx.get(id)!),
    encodeDecisionIdx(p.leaderDecision),
  ]);

  return {
    v: FREE_SIM_MINDS_SAVE_VERSION,
    m: 'c',
    s: state.seed >>> 0,
    d: round2(Math.max(1, state.day)),
    t: round2(clamp(state.factionTension, 0, 100)),
    sq: Math.max(0, Math.floor(state.proposalSeq)),
    lp: round2(Math.max(0, state.lastProposalDay)),
    st: [
      Math.max(0, Math.floor(state.totalProposalsApproved)),
      Math.max(0, Math.floor(state.totalProposalsDeferred)),
      Math.max(0, Math.floor(state.totalProposalsVetoed)),
      Math.max(0, Math.floor(state.totalDebatesHeld)),
      Math.max(0, Math.floor(state.totalAmbitionsFulfilled)),
    ],
    co,
    pr,
  };
}

function enforceCompactWireBudget(
  state: Readonly<FreeThinkingSimMindsState>,
  maxBytes: number,
  protectedIds?: readonly string[]
): string {
  const protectedSet = new Set<string>(
    (protectedIds ?? []).map((id) => sanitizeId(id, '', MAX_COLONIST_ID_LEN))
  );
  // Active proposers are also prioritized
  for (const p of state.proposals) {
    if (isProposalActive(p.status)) {
      protectedSet.add(p.proposerId);
    }
  }

  let minds = state.minds.slice(0, MAX_TRACKED_SIM_MINDS);
  let proposals = state.proposals.slice(-MAX_STORED_PROPOSALS);
  let nameLimit = 12;

  let encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
  if (utf8ByteLength(encoded) <= maxBytes) return encoded;

  // Step 1: Drop oldest resolved proposals first while retaining active proposals
  while (proposals.length > 0 && utf8ByteLength(encoded) > maxBytes) {
    const resolvedIdx = proposals.findIndex((p) => !isProposalActive(p.status));
    if (resolvedIdx >= 0) {
      proposals = proposals.filter((_, idx) => idx !== resolvedIdx);
      encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
    } else {
      break;
    }
  }

  // Step 2: Trim colonist display name length to 8 chars (NEVER truncate 32-char IDs!)
  if (utf8ByteLength(encoded) > maxBytes) {
    nameLimit = 8;
    encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
  }

  // Step 3: Trim extra active proposals down to 1 if still over budget
  while (proposals.length > 1 && utf8ByteLength(encoded) > maxBytes) {
    proposals = proposals.slice(1);
    encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
  }

  // Step 4: Deterministically evict lowest-priority non-protected colonist rows while
  // ALWAYS keeping protected 32-char IDs completely intact
  while (minds.length > 0 && utf8ByteLength(encoded) > maxBytes) {
    let evictIdx = -1;
    let lowestPriority = Infinity;
    for (let i = 0; i < minds.length; i += 1) {
      const m = minds[i];
      if (protectedSet.has(m.id)) continue;
      const priority = m.progress + m.unmetDays * 2 + m.proposalsSubmitted * 5;
      if (priority < lowestPriority) {
        lowestPriority = priority;
        evictIdx = i;
      }
    }
    if (evictIdx < 0) {
      // Drop remaining proposal before touching protected colonists
      if (proposals.length > 0) {
        proposals = [];
        encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
        continue;
      }
      // Last resort if >12 protected 32-char IDs exceed physical 850 B limit: drop tail
      evictIdx = minds.length - 1;
    }
    minds = minds.filter((_, idx) => idx !== evictIdx);
    encoded = JSON.stringify(buildCompactWireObject(state, minds, proposals, nameLimit));
  }

  return encoded;
}

export function serializeFreeThinkingSimMindsForSave(
  state: Readonly<FreeThinkingSimMindsState>,
  opts: Readonly<SerializeSimMindsOptions> = {}
): string {
  const isCompact = opts.compact === true || opts.mode === 'compact';
  if (isCompact) {
    const budget = clamp(
      Math.floor(opts.maxBytes ?? FREE_SIM_MINDS_COMPACT_MAX_BYTES),
      300,
      FREE_SIM_MINDS_COMPACT_MAX_BYTES
    );
    return enforceCompactWireBudget(state, budget, opts.protectedColonistIds);
  }
  const budget = clamp(
    Math.floor(opts.maxBytes ?? FREE_SIM_MINDS_RICH_MAX_BYTES),
    850,
    FREE_SIM_MINDS_RICH_MAX_BYTES
  );
  return enforceRichSaveBudget(buildRichSaveObject(state), budget);
}

export function getFreeThinkingSimMindsSaveBytes(
  state: Readonly<FreeThinkingSimMindsState>,
  opts: Readonly<SerializeSimMindsOptions> = {}
): number {
  return utf8ByteLength(serializeFreeThinkingSimMindsForSave(state, opts));
}

function reconstructCompactTranscript(
  proposal: Readonly<SimColonyProposal>,
  minds: readonly SimColonistMind[]
): SimCouncilDialogueLine[] {
  const entries: Array<{ id: string; stance: SimDebateStance }> = [];
  for (const id of proposal.endorserIds) entries.push({ id, stance: 'endorse' });
  for (const id of proposal.questionerIds) entries.push({ id, stance: 'question' });
  for (const id of proposal.opposerIds) entries.push({ id, stance: 'oppose' });

  if (entries.length === 0) return [];

  const transcript: SimCouncilDialogueLine[] = [];
  if (entries.length < MIN_TRANSCRIPT_LINES) {
    transcript.push({
      speakerId: proposal.proposerId,
      speakerName: proposal.proposerName,
      faction: proposal.proposerFaction,
      stance: 'endorse',
      line: proposal.motivation,
    });
  }

  const capacity = MAX_TRANSCRIPT_LINES - transcript.length;
  const selected: Array<{ id: string; stance: SimDebateStance }> = [];
  if (entries.length <= capacity) {
    selected.push(...entries);
  } else {
    for (const stance of ['endorse', 'oppose', 'question'] as const) {
      const match = entries.find((e) => e.stance === stance && !selected.includes(e));
      if (match && selected.length < capacity) selected.push(match);
    }
    for (const extra of entries) {
      if (selected.length >= capacity) break;
      if (!selected.includes(extra)) selected.push(extra);
    }
  }

  for (const item of selected) {
    const mind = minds.find((m) => m.id === item.id);
    const speakerName = mind?.name ?? 'Councilor';
    const faction = mind?.civicFaction ?? 'traditionalists';
    transcript.push({
      speakerId: item.id,
      speakerName,
      faction,
      stance: item.stance,
      line: buildCouncilDialogueLine({
        speakerName,
        faction,
        stance: item.stance,
        proposalKind: proposal.kind,
        proposerName: proposal.proposerName,
        primaryReason: item.stance === 'question' ? 'cost' : 'faction',
      }),
    });
  }

  return transcript;
}

/**
 * Lossless deserializer accepting Rich JSON string, Compact Wire JSON string,
 * or pre-parsed Rich/Compact save object. Preserves full 32-char uid('col') IDs
 * and falls back cleanly on malformed inputs.
 */
export function deserializeFreeThinkingSimMindsFromSave(
  raw: string | unknown
): FreeThinkingSimMindsState {
  interface DecodedSimMindsSaveShape {
    v?: number;
    m?: 'r' | 'c';
    s?: number;
    d?: number;
    t?: number;
    sq?: number;
    lp?: number;
    st?: unknown[];
    co?: unknown[];
    pr?: unknown[];
    ch?: unknown[];
  }
  try {
    const parsed: DecodedSimMindsSaveShape | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as DecodedSimMindsSaveShape)
        : raw && typeof raw === 'object'
          ? (raw as DecodedSimMindsSaveShape)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createFreeThinkingSimMindsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_FREE_SIM_MINDS_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? round2(parsed.d)
        : 1;
    const factionTension =
      typeof parsed.t === 'number' && Number.isFinite(parsed.t)
        ? round2(clamp(parsed.t, 0, 100))
        : 12;

    const state = createFreeThinkingSimMindsState({ seed, day, factionTension });
    state.proposalSeq = Math.max(0, Math.floor(Number(parsed.sq) || 0));
    state.lastProposalDay = Math.max(0, round2(Number(parsed.lp) || 0));

    if (Array.isArray(parsed.st) && parsed.st.length >= 5) {
      state.totalProposalsApproved = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalProposalsDeferred = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.totalProposalsVetoed = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalDebatesHeld = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.totalAmbitionsFulfilled = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
    }

    if (Array.isArray(parsed.co)) {
      const seen = new Set<string>();
      for (const row of parsed.co.slice(0, MAX_TRACKED_SIM_MINDS)) {
        if (!Array.isArray(row) || row.length < 10) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', MAX_COLONIST_ID_LEN);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const gf = Number(row[2]) >>> 0;
        const goalIdx = gf >>> 2;
        const facIdx = gf & 0x3;
        const lifeGoalId = SIM_LIFE_GOAL_IDS[goalIdx] ?? 'master_architect';
        const civicFaction =
          SIM_CIVIC_FACTION_IDS[facIdx] ?? SIM_LIFE_GOAL_CATALOG[lifeGoalId].defaultFaction;

        const progress = round2(clamp(Number(row[3]) || 0, 0, 100));
        const unmetDays = round2(Math.max(0, Number(row[4]) || 0));
        const moodRem = round2(Math.max(0, Number(row[6]) || 0));
        const moodDelta = moodRem > 0 ? Math.round(clamp(Number(row[5]) || 0, -8, 8)) : 0;
        const memes = decodeMemesMask(Number(row[7]) || 0);
        const roles = decodeRoleFlags(Number(row[8]) || 0);
        const stats = decodeStatPack(Number(row[9]) || 0);

        const assignedDay =
          row.length >= 13 && Number.isFinite(Number(row[10]))
            ? round2(Math.max(1, Number(row[10])))
            : 1;
        const lastProgressDay =
          row.length >= 13 && Number.isFinite(Number(row[11]))
            ? round2(Math.max(0, Number(row[11])))
            : progress > 0
              ? day
              : 0;
        const fulfilledDay =
          row.length >= 13 && Number.isFinite(Number(row[12]))
            ? round2(Math.max(0, Number(row[12])))
            : progress >= 100
              ? day
              : 0;

        const mind: SimColonistMind = {
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', MAX_COLONIST_NAME_LEN),
          lifeGoalId,
          civicFaction,
          progress,
          stage: computeCareerStageFromProgress(progress),
          unmetDays,
          ambitionMoodModifier: 0,
          ambitionWorkModifier: 0,
          proposalMoodDelta: moodDelta,
          proposalMoodRemainingDays: moodRem,
          totalMoodModifier: 0,
          ideologyMemes: memes,
          nobleTitle: roles.nobleTitle,
          combatRole: roles.combatRole,
          isMayor: roles.isMayor,
          isMechanitor: roles.isMechanitor,
          hasBionic: roles.hasBionic,
          married: roles.married,
          proposalsSubmitted: stats.proposalsSubmitted,
          proposalsApproved: stats.proposalsApproved,
          proposalsVetoed: stats.proposalsVetoed,
          debatesJoined: stats.debatesJoined,
          assignedDay,
          lastProgressDay,
          fulfilledDay,
          relations: {},
        };
        applyModifiersToMind(mind);
        state.minds.push(mind);
      }
    }

    if (Array.isArray(parsed.pr)) {
      for (const row of parsed.pr.slice(-MAX_STORED_PROPOSALS)) {
        if (!Array.isArray(row) || row.length < 13) continue;
        const propId = sanitizeId(String(row[0] ?? ''), '', MAX_PROPOSAL_ID_LEN);
        if (!propId) continue;

        const kind = SIM_PROPOSAL_KINDS[Number(row[1])] ?? 'expand_hydroponics_wing';
        const spec = SIM_PROPOSAL_CATALOG[kind];
        const era = SIM_COLONY_ERAS[Number(row[2])] ?? spec.era;
        const status = SIM_PROPOSAL_STATUSES[Number(row[3])] ?? 'proposed';
        const proposerInfo = decodeColonistRef(row[4], state.minds);
        const proposerMind = state.minds.find((m) => m.id === proposerInfo.id);

        const endorserIds = Array.isArray(row[9])
          ? row[9].map((r) => decodeColonistRef(r, state.minds).id)
          : [];
        const questionerIds = Array.isArray(row[10])
          ? row[10].map((r) => decodeColonistRef(r, state.minds).id)
          : [];
        const opposerIds = Array.isArray(row[11])
          ? row[11].map((r) => decodeColonistRef(r, state.minds).id)
          : [];

        const decision = decodeDecisionIdx(Number(row[12]) || 0);

        const rawMotivation = typeof row[13] === 'string' && row[13].trim().length > 0 ? row[13] : '';
        const motivation = rawMotivation
          ? sanitizePlainEnglishLabel(rawMotivation, '', 120)
          : buildProposalMotivation(proposerInfo.name, kind);

        const rawRationale = typeof row[14] === 'string' && row[14].trim().length > 0 ? row[14] : '';
        const leaderRationale = rawRationale
          ? sanitizePlainEnglishLabel(rawRationale, '', 120)
          : decision === 'approved' || decision === 'deferred' || decision === 'vetoed'
            ? buildLeaderRationale(
                'Colony Leader',
                decision,
                spec.label,
                decision === 'approved'
                  ? `committed ${formatCostSummary(spec.cost)}.`
                  : decision === 'deferred'
                    ? 'queued without cost until supplies recover.'
                    : 'protected critical colony reserves.'
              )
            : '';

        let cost = cloneCost(spec.cost);
        if (Array.isArray(row[16]) && row[16].length >= 4) {
          cost = cloneCost({
            silver: Number(row[16][0]) || 0,
            wood: Number(row[16][1]) || 0,
            steel: Number(row[16][2]) || 0,
            component: Number(row[16][3]) || 0,
          });
        }

        const decodedTranscript: SimCouncilDialogueLine[] = [];
        if (Array.isArray(row[15]) && row[15].length > 0) {
          for (const tr of row[15].slice(0, MAX_TRANSCRIPT_LINES)) {
            if (!Array.isArray(tr) || tr.length < 3) continue;
            const speaker = decodeColonistRef(tr[0], state.minds);
            const stance = SIM_DEBATE_STANCES[Number(tr[1])] ?? 'question';
            decodedTranscript.push({
              speakerId: speaker.id,
              speakerName: speaker.name,
              faction: speaker.faction,
              stance,
              line: sanitizePlainEnglishLabel(String(tr[2] ?? ''), 'Council remark.', 112),
            });
          }
        }

        const proposal: SimColonyProposal = {
          id: propId,
          kind,
          title: spec.label,
          era,
          status,
          proposerId: proposerInfo.id,
          proposerName: proposerInfo.name,
          proposerFaction: proposerInfo.faction,
          proposerGoalId: proposerMind?.lifeGoalId ?? spec.sponsorGoals[0],
          cost,
          urgency: Math.round(clamp(Number(row[5]) || spec.baseUrgency, 1, 100)),
          motivation,
          createdDay: round2(Math.max(1, Number(row[6]) || 1)),
          resolvedDay: round2(Math.max(0, Number(row[7]) || 0)),
          deferredCount: Math.max(0, Math.floor(Number(row[8]) || 0)),
          endorserIds,
          questionerIds,
          opposerIds,
          transcript: decodedTranscript,
          leaderDecision: decision,
          leaderRationale,
        };

        if (proposal.transcript.length === 0) {
          proposal.transcript = reconstructCompactTranscript(proposal, state.minds);
        }

        state.proposals.push(proposal);
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_SIM_MINDS_CHRONICLE)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = SIM_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'ambition';
        state.chronicle.push({
          day: round2(Math.max(1, Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Colony minds council update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createFreeThinkingSimMindsState();
  }
}
