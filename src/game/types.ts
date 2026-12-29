import type { Crop } from './fieldCrops';
export type TerrainType =
  | 'grass'
  | 'rich_soil'
  | 'dirt'
  | 'sand'
  | 'snow'
  | 'water'
  | 'wood_floor'
  | 'stone_floor';

export type BiomeType = 'temperate' | 'desert' | 'tundra';
export type DifficultyType = 'chill' | 'classic' | 'merciless';
export type DirectorId = 'vera' | 'kestrel' | 'zero_signal';
export type ScenarioType = 'crashlanded' | 'lost_tribe' | 'rich_explorer' | 'naked_brutality';
export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';
export type PauseReason = 'manual' | 'raid' | 'modal' | 'event' | 'background' | 'victory' | 'gameover' | null;

export type BodyPartSlot = 'head' | 'torso' | 'left_arm' | 'right_arm' | 'left_leg' | 'right_leg';
export type InjurySeverity = 'healthy' | 'bruised' | 'wounded' | 'critical';

export interface BodyPartState {
  slot: BodyPartSlot;
  hp: number;
  maxHp: number;
  status: InjurySeverity;
  injuryLabel?: string;
  bleeding: number;
  treated: boolean;
  treatedBy?: string;
  infected?: boolean;
  scarred?: boolean;
}

export interface PawnLifeStats {
  joinedDay: number;
  structuresBuilt: number;
  mealsCooked: number;
  raidersDowned: number;
  alliesRescued: number;
  patientsTended: number;
  cropsHarvested: number;
  tilesMined: number;
  researchPoints: number;
  expeditionsReturned: number;
}

export interface DecisionTraceEntry {
  jobType: PawnJob['type'];
  label: string;
  score: number;
  reason: string;
  chosen?: boolean;
}

export type NaturalObjectType =
  | 'none'
  | 'tree'
  | 'berry_bush'
  | 'rock'
  | 'steel_ore'
  | 'crop_rice';

export type StructureType =
  | 'wood_wall'
  | 'stone_wall'
  | 'door'
  | 'sandbag'
  | 'spike_trap'
  | 'bed'
  | 'med_bed'
  | 'prison_bed'
  | 'table'
  | 'shelf'
  | 'horseshoe_pin'
  | 'tavern_bar'
  | 'hearth_cafe'
  | 'game_hall'
  | 'campfire'
  | 'stove'
  | 'lamp'
  | 'heater'
  | 'cooler'
  | 'grave'
  | 'solar_panel'
  | 'battery'
  | 'wood_generator'
  | 'chemfuel_generator'
  | 'wind_turbine'
  | 'watermill_generator'
  | 'geothermal_generator'
  | 'vanometric_cell'
  | 'power_switch'
  | 'torch'
  | 'turret'
  | 'mortar'
  | 'research_bench'
  | 'sewing_table'
  | 'loom'
  | 'mill'
  | 'forge'
  | 'herb_bench'
  | 'irrigator'
  | 'stonecutter'
  | 'machining_table'
  | 'tool_cabinet'
  | 'multi_analyzer'
  | 'butcher_table'
  | 'nutrient_paste'
  | 'brewery'
  | 'hydroponics_basin'
  | 'biofuel_refinery'
  | 'fabrication_bench'
  | 'electric_smelter'
  | 'deep_drill'
  | 'drug_lab'
  | 'art_bench'
  | 'sun_lamp'
  | 'xeno_lab'
  | 'xeno_forge'
  | 'android_cradle'
  | 'synth_kitchen'
  | 'zero_point_gen'
  | 'bio_alloy_wall'
  | 'dream_dome'
  | 'grav_pad'
  | 'phase_gate'
  | 'school_desk'
  | 'ship_reactor'
  | 'ship_beam'
  | 'ship_engine'
  | 'ship_ai_core'
  | 'ship_casket'
  | 'wood_floor'
  | 'stone_floor';

export type ShipModuleType =
  | 'ship_reactor'
  | 'ship_beam'
  | 'ship_engine'
  | 'ship_ai_core'
  | 'ship_casket';

export interface ModularShipChecklist {
  hasReactor: boolean;
  connectedReactors: number;
  connectedBeams: number;
  requiredBeams: number;
  connectedEngines: number;
  requiredEngines: number;
  connectedAiCores: number;
  requiredAiCores: number;
  connectedCaskets: number;
  requiredCaskets: number;
  totalBuiltModules: number;
  connectedModules: number;
  detachedModules: number;
  hullComplete: boolean;
  missingReasons: string[];
  reactorTile: { x: number; y: number } | null;
}

export type PrefabId = 'cabin_4x4' | 'dorm_3bed' | 'dining_hearth' | 'pillbox_def'
  | 'lantern_annex' | 'weavers_hall' | 'mill_house';

export type ResourceType =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'raw_food'
  | 'meal'
  | 'medicine'
  | 'silver';

export type ExtendedResourceType = ResourceType | 'component' | 'chemfuel';

export type Resources = Record<ResourceType, number> & {
  component?: number;
  chemfuel?: number;
};

export type ZoneType = 'none' | 'stockpile' | 'grow';
export type ZonePolicy = 'paused' | 'lastHarvest' | 'cleared';
export type ZoneSnapshot = [index: number, zone: ZoneType, policy?: ZonePolicy|null, cropPlan?: Crop];

export type DesignationType = 'none' | 'chop' | 'mine' | 'harvest' | 'deconstruct';

export type RoleType =
  | 'builder'
  | 'miner'
  | 'grower'
  | 'cook'
  | 'doctor'
  | 'hauler'
  | 'researcher';

export type WeaponType =
  | 'fists'
  | 'club'
  | 'knife'
  | 'bow'
  | 'pistol'
  | 'rifle'
  | 'smg'
  | 'charge_rifle';

export type WeaponId = WeaponType;

export interface FrontierSculpture {
  id: string;
  title: string;
  artist: string;
  quality: 'normal' | 'good' | 'excellent' | 'masterwork';
  beauty: number;
  silverValue: number;
  createdDay: number;
}

export type HelmetKind = 'cloth_hood' | 'steel_helmet' | 'flak_helmet';
export type HelmetQuality = 'normal' | 'good' | 'masterwork';

export interface HelmetItem {
  id: string;
  kind: HelmetKind;
  quality: HelmetQuality;
  condition: number; // 0..100
  maker?: string;
  craftedDay?: number;
}

export interface CombatArmorBreakdown {
  bodyArmorPct: number;
  coatArmorPct: number;
  vestArmorPct: number;
  helmetArmorPct: number;
  totalArmorPct: number;
  headshotMitigationPct: number;
  combatAccuracyBonus: number;
  breakdown: string[];
}

export type TechId =
  | 'electricity'
  | 'stonecutting'
  | 'armory'
  | 'medicine_craft'
  | 'precision_turrets'
  | 'weaving'
  | 'horticulture'
  | 'irrigation'
  | 'milling'
  | 'metallurgy'
  | 'herbalism'
  | 'starship';

export type EdictId =
  | 'balanced'
  | 'generous_rations'
  | 'overtime'
  | 'open_hospitality'
  | 'martial_law';

export type FactionId =
  | 'outlander_union'
  | 'starfarer_guild'
  | 'bloodclaw_pirates'
  | 'mechanoid_hive'
  | string;

export type ActiveTool =
  | { category: 'select' }
  | { category: 'orders'; action: 'chop' | 'mine' | 'harvest' | 'hunt' | 'cancel' | 'deconstruct'; confirmedStructure?: boolean }
  | { category: 'build'; structure: StructureType }
  | { category: 'prefab'; prefab: PrefabId }
  | { category: 'zones'; zone: 'stockpile' | 'grow' | 'clear'; source?: 'project'; crop?: Crop;
      resize?: { x: number; y: number; kind: 'grow' | 'stockpile' } }
  | { category: 'lamp' };

export interface Blueprint {
  playerOrder?: boolean;
  projectId?: string;
  structure: StructureType;
  progress: number;
  workRequired: number;
}

export interface StructureHistory {
  id: string;
  builtById?: string;
  builtByName?: string;
  builtDay: number;
  firstUserId?: string;
  firstUserName?: string;
  reciprocalForName?: string;
  eventId?: string;
  customLabel?: string;
  notes?: string[];
}

export interface Structure {
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>;
  hp: number;
  maxHp: number;
  brokenDown?: boolean;
  fuelLevel?: number;
  switchOff?: boolean;
  quality?: 'normal' | 'masterwork';
  qualityTitle?: string;
  cooldown?: number;
  claimedBy?: string;
  earthGrave?: boolean;
  buriedName?: string;
  buriedEpitaph?: string;
  isAncientSeal?: boolean;
  history?: StructureHistory;
}

export interface GroundItem {
  id: string;
  type: ResourceType;
  amount: number;
  x: number;
  y: number;
}

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  natural: NaturalObjectType;
  naturalHp: number;
  cropGrowth: number;
  crop?: Crop;
  cropPlan?: Crop;
  zone: ZoneType;
  zonePolicy?: ZonePolicy;
  designation: DesignationType;
  structure: Structure | null;
  blueprint: Blueprint | null;
  fire?: number; // 0..1 active fire intensity
  filth?: number; // 0..1 blood/debris dirtiness
}

export interface Thought {
  id: string;
  label: string;
  moodDelta: number;
  expiresAt: number;
}

export interface Skills {
  shooting: number;
  melee: number;
  construction: number;
  mining: number;
  growing: number;
  cooking: number;
  medical: number;
  intellectual: number;
}

export type SkillKey = keyof Skills;

export interface PawnMemory {
  id: string;
  /** In-game hour. Absent in older saves. */
  hour?: number;
  eventId?: string;
  place?: string;
  kind:
    | 'wildlife_trail'
    | 'saved_life'
    | 'raid_survived'
    | 'river_light'
    | 'fought_together'
    | 'chat'
    | 'insult'
    | 'social_fight'
    | 'romance'
    | 'wedding'
    | 'grief'
    | 'masterwork'
    | 'expedition'
    | 'mentored'
    | 'betrayal'
    | 'feast'
    | 'recruited'
    | 'witnessed_death'
    | 'owed_life'
    | 'broken_promise'
    | 'kept_promise'
    | 'reciprocity';
  day: number;
  otherId?: string;
  otherName?: string;
  moodDelta: number;
  opinionDelta: number;
  expiresAt: number;
  summary: string;
}

export interface RelationEdge {
  opinion: number; // -100..100
  status: 'stranger' | 'acquaintance' | 'friend' | 'rival' | 'lover' | 'spouse' | 'ex';
  lastInteractAt: number;
  sharedEvents: number;
  courtship?: {
    firstAt: number;
    lastAt: number;
    meetings: number;
    nextAsk: number;
    togetherSince?: number;
    interested?: boolean;
  };
}

export type SchedulePreset = 'standard' | 'night_owl' | 'workaholic' | 'leisure';

export type MentalBreakType =
  | 'daze'
  | 'food_binge'
  | 'insulting_spree'
  | 'hide_in_room'
  | 'berserk';

export interface PawnJob {
  parcel?: string;
  dish?: import('./recipes').Dish;
  batch?: number;
  weaponOrder?: number;
  tailoring?: import('./character/wardrobe').Tailoring;
  burialPhase?: 'fetch' | 'carry' | 'inter';
  earthGrave?: boolean;
  burialPlan?: string;
  burialDecision?: string;
  care?: string;
  provision?: string;
  shiftPlan?: string;
  lesson?: string;
  play?: string;
  triageReason?: string;
  manualAid?: boolean;
  rescuePhase?: 'assigned' | 'departed' | 'treating' | 'evacuating';
  type:
    | 'idle'
    | 'move'
    | 'chop'
    | 'mine'
    | 'harvest'
    | 'hunt'
    | 'sow'
    | 'build'
    | 'repair'
    | 'firefight'
    | 'recreation'
    | 'deconstruct'
    | 'cook'
    | 'research'
    | 'haul'
    | 'eat'
    | 'sleep'
    | 'tend'
    | 'rescue'
    | 'attack'
    | 'wander_break'
    | 'socialize'
    | 'hearth'
    | 'clean'
    | 'tailor'
    | 'workshop'
    | 'craft_weapon'
    | 'bury'
    | 'warm_up'
    | 'shelter'
    | 'play_pet'
    | 'visit_grave'
    | 'social_fight';
  targetX?: number;
  targetY?: number;
  targetId?: string;
  progress?: number;
  progressMax?: number;
  label: string;
}

export type PawnFaction = 'colony' | 'raider' | 'animal' | 'wildlife' | 'pet' | 'visitor' | 'trader';

export interface Pawn {
  vacancy?: import('./ai/succession').Succession;
  aim?: { skill:SkillKey; guided:boolean; level:number; until:number };
  welcome?: { joinedAt:number; skill:SkillKey; seen?:boolean; greeting?: {from:number;until:number;text:string;icon:string} };
  play?: {day:number; friend?:string};
  id: string;
  appearanceSeed?: number;
  heroKey?: import('./character/appearance').HeroKey;
  coatTint?: string;
  look?: import('./character/appearance').StyleChoices;
  savedLook?: { look?: import('./character/appearance').StyleChoices; coatTint?: string };
  worn?: import('./character/wardrobe').Coat;
  layerLocked?: boolean;
  sewingRequest?: import('./character/wardrobe').Pattern;
  workGear?: import('./character/wardrobe').WorkGear;
  gearLocked?: boolean;
  origin?: {
    version: 1;
    profession: string;
    ambition: string;
    limitation: string;
    reason: string;
    mentorId?: string;
    socialSkill: number;
  };
  name: string;
  faction: PawnFaction;
  factionId?: FactionId;
  raiderRole?: 'grunt' | 'scout' | 'flanker' | 'sapper' | 'kidnapper' | 'breacher' | 'sniper' | 'looter';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  bleeding: number;
  downed: boolean;
  dead: boolean;
  buried?: boolean;
  lastPay?: import('./world/lastPay').LastPay;
  unburiedSince?: number;
  fleeing?: boolean;
  leftUndefended?: boolean;
  markedForHunt?: boolean;
  backstory?: string;
  epithet?: string;
  age?: number;
  isYouth?: boolean;
  /** Known close relatives only. Never infer kinship from names or opinion. */
  familyIds?: string[];
  interruptedBuild?: Pick<PawnJob, 'type' | 'targetX' | 'targetY'>;
  mourning?: {
    otherId: string;
    until: number;
    work?: { x: number; y: number; structure: StructureType; projectId?: string };
  };
  practice?: {
    skills: Partial<Record<SkillKey, {
      day: number; attempts: number; lastGain?: number; milestones?: string[];
    }>>;
    mentorUntil: Record<string, number>;
  };
  growthProgress?: number; // 0..100 for youths growing into full adults
  leavesAt?: number;
  idleWaitUntil?: number;
  repathCooldown?: number;
  lastAiEval?: number;
  pinned?: boolean;
  owedLifeTo?: string;
  medicalRecoveryUntil?: number;
  stabilizedWhileDown?: boolean;
  stuckTimer?: number;
  breachTarget?: { x: number; y: number } | null;
  lastTileX?: number;
  lastTileY?: number;
  promiseBrokenAtDay?: number;

  // Appearance
  skinColor: string;
  shirtColor: string;
  hairColor: string;
  hatColor?: string;

  // Per-Limb Health, Life Journey & Explainable AI
  bodyParts?: Record<BodyPartSlot, BodyPartState>;
  lifeStats?: PawnLifeStats;
  lastDecisionTrace?: DecisionTraceEntry[];
  lastWorkReason?: string;

  // Needs (0..100)
  food: number;
  rest: number;
  joy?: number;
  social?: number;
  comfort?: number;
  mood: number;
  targetMood: number;
  thoughts: Thought[];
  memories?: PawnMemory[];
  mentalBreakUntil: number;
  mentalBreakType?: MentalBreakType | null;
  illness?: { name: string; severity: number; immunity: number } | null;
  scars?: string[];
  speechBubble?: { from?:number; icon: string; text?: string; until: number } | null;

  // Traits, Secrets, Politics & Skills
  trait: string;
  traitDesc: string;
  secretTrait?: { id: string; label: string; revealed: boolean };
  isMayor?: boolean;
  bondedPetId?: string;
  mentorId?: string;
  awayOnExpeditionId?: string | null;
  skills: Skills;
  passions?: Record<SkillKey, 0 | 1 | 2>;
  roles: Record<RoleType, boolean>;
  priorities?: Record<RoleType, 0 | 1 | 2 | 3 | 4>;
  schedule?: SchedulePreset;

  // Combat & Gear
  weapon: WeaponType;
  hasArmor: boolean; // Composite Vest (-35% incoming damage)
  helmet?: HelmetItem; // Craftable headgear (headshot mitigation, armor, accuracy composure)
  hasBionic?: boolean; // Bionic Upgrade (+30% speed/work, +25 Max HP)
  drafted: boolean;
  attackCooldown: number;
  fireCall?: {from:string;time:number;x:number;y:number};
  draftTargetX?: number;
  draftTargetY?: number;
  draftAttackId?: string;
  assault?: boolean;
  approachAt?: number;
  inCover: boolean;

  // Movement & AI
  path: Array<{ x: number; y: number }>;
  job: PawnJob;
  carrying?: { type: ResourceType; amount: number } | null;
  facing: number;
  bobPhase: number;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  prevX?: number;
  prevY?: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  damage: number;
  isCrit?: boolean;
  explosiveRadius?: number;
  sourceFaction: PawnFaction;
  sourceId?: string;
  color: string;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface GameAlert {
  projectId?: string;
  actorId?: string;
  id: string;
  title: string;
  detail: string;
  severity: 'info' | 'good' | 'warn' | 'danger';
  createdAt: number;
  focusX?: number;
  focusY?: number;
}

export interface WeatherState {
  type: 'clear' | 'rain' | 'eclipse' | 'heatwave' | 'cold_snap' | 'solar_flare';
  endsAt: number;
}

export interface ResearchState {
  study?: {tech:TechId;decision:string};
  activeTech: TechId | null;
  progress: Record<TechId, number>;
  unlocked: Record<TechId, boolean>;
}

export interface TraderState {
  available: boolean;
  leavesAt: number;
  name: string;
  factionId?: FactionId;
  stock?: Partial<Record<ExtendedResourceType, number>>;
  traderSilver?: number;
  visitId?: string;
}

export interface ShipLaunchState {
  active: boolean;
  progress: number; // 0..100
  nextWaveAt: number;
  wavesSpawned: number;
}

export interface GroundDecal {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface ActiveQuest {
  id: string;
  title: string;
  needType: ResourceType;
  needAmount: number;
  rewardSilver: number;
  rewardMed: number;
  factionId?: FactionId;
  expiresAt: number;
}

export interface CrashPodAnim {
  x: number;
  y: number;
  startX: number;
  startY: number;
  progress: number; // 0..1
  landed: boolean;
}

export interface PendingArrivalEvent {
  id: string;
  kind: 'wanderer' | 'chased_refugee' | 'traveler_offer' | 'exile_return';
  title: string;
  story: string;
  backstory: string;
  age: number;
  riskNote?: string;
  giftNote?: string;
  giftSilver?: number;
  giftMed?: number;
  pursuersCount?: number;
  factionId?: FactionId;
  candidate: Pawn;
}

export interface FactionState {
  id: FactionId;
  name: string;
  kind: 'outlander' | 'guild' | 'pirate' | 'mech' | 'echo_colony';
  color: string;
  goodwill: number; // -100..100
  strength: number; // 1..10
  description: string;
  isEchoColony?: boolean;
}

export interface WorldNodeChoice {
  id: string;
  label: string;
  desc: string;
  skillCheck?: SkillKey;
  difficulty?: number;
  tacticRole?: 'shooting' | 'hacking' | 'distraction';
  requiresRanged?: boolean;
}

export interface WorldNode {
  id: string;
  name: string;
  kind: 'signal' | 'bunker' | 'ruined_city' | 'shipwreck' | 'shrine' | 'smuggler' | 'pirate_camp' | 'echo_city';
  x: number; // 0..100 on World Map
  y: number; // 0..100 on World Map
  distanceDays: number;
  risk: 'low' | 'medium' | 'high';
  mysteryStage: number; // 0=undiscovered/clue, 1=investigated, 2=resolved
  clueText: string;
  discovered: boolean;
  resolved: boolean;
  resolvedDay?: number;
  resolvedOutcome?: string;
  unlockedNext?: boolean;
  visits?: number;
  rewardSummary: string;
  nextNodeId?: string;
}

export interface Expedition {
  id: string;
  nodeId: string;
  nodeName: string;
  pawnIds: string[];
  departedAt: number;
  arrivesAt: number;
  returnsAt: number;
  status: 'traveling' | 'dilemma' | 'returning';
  dilemmaTitle?: string;
  dilemmaText?: string;
  choices?: WorldNodeChoice[];
  lootLog?: string;
}

export interface ColonistSuggestion {
  id: string;
  pawnId: string;
  pawnName: string;
  text: string;
  actionKind: 'build_heater' | 'build_cooler' | 'build_desk' | 'expand_farm' | 'hold_feast' | 'recruit_ally';
  createdAt: number;
}

export interface RaidNegotiation {
  id: string;
  factionId: FactionId;
  factionName: string;
  leaderName: string;
  demandSilver: number;
  raiderCount: number;
  tacticHint: string;
}

export interface EchoColonyStockpile {
  wood: number;
  steel: number;
  stone: number;
  meal: number;
  medicine: number;
  silver: number;
}

export interface EchoColonyRecord {
  id: string;
  name: string;
  biome: BiomeType;
  dayFounded: number;
  dayArchived: number;
  population: number;
  wealth: number;
  goodwill: number;
  legacyBonus: string;
  status?: 'thriving' | 'struggling' | 'abandoned';
  leaderName?: string | null;
  leaderTrait?: string;
  remainingRoster?: Array<{ name: string; trait: string; role: string }>;
  stockpile?: EchoColonyStockpile;
  edicts?: EdictId[];
  lastSimulatedDay?: number;
  lastAidDay?: number;
  salvaged?: boolean;
  chronicle?: string[];
  campLabel?: string;
  campBannerColor?: string;
}

export interface TimelapseFrame {
  day: number;
  cells: string; // compact 27x18 palette string
}

export interface EventHistoryEntry {
  projectId?: string;
  actorId?: string;
  id: string;
  day: number;
  hour: number;
  severity: 'info' | 'good' | 'warn' | 'danger';
  title: string;
  detail: string;
  actorIds?: string[];
  focusX?: number;
  focusY?: number;
}

export interface ResourceFlowBucket {
  day: number;
  hour: number;
  resources: Resources;
}

export interface ColonyMemorial {
  id: string;
  name: string;
  backstory: string;
  trait: string;
  joinedDay: number;
  diedDay: number;
  causeOfDeath: string;
  epitaph: string;
  lifeStats?: PawnLifeStats;
}

export interface UndoBuildAction {
  x: number;
  y: number;
  structure: StructureType;
  refund: Partial<Record<ExtendedResourceType, number>>;
}

export interface UndoBuildBatch {
  id: string;
  createdAt: number;
  label: string;
  actions: UndoBuildAction[];
}

export interface OwedLifeArcState {
  id: string;
  rescuerId: string;
  rescuerName: string;
  savedId: string;
  savedName: string;
  stage: 'bonded' | 'quest_offered' | 'promised' | 'delayed' | 'broken' | 'resolved';
  triggeredDay: number;
  expiresDay?: number;
  promiseDeadlineDay?: number;
  consequenceApplied?: boolean;
  nodeId?: string;
  outcome?: string;
}

export interface ColonyPromise {
  id: string;
  pawnId: string;
  pawnName: string;
  kind: 'owed_life' | 'shelter' | 'food' | 'defense';
  label: string;
  createdDay: number;
  deadlineDay: number;
  status: 'active' | 'kept' | 'broken';
}

export interface DirectorState {
  directorId?: DirectorId;
  tension: number; // 0..100
  lastThreatAt: number;
  lastGoodAt: number;
  lastMajorThreatDay?: number;
  lastRaidApproach?: string;
  playerDefenseScore?: number;
  manInBlackTriggered?: boolean;
  raidMemory: {
    lastFailedAtTrap: boolean;
    lastFailedAtTurret: boolean;
    raidsCount: number;
    lastBlockedEdge?: 'N' | 'S' | 'E' | 'W';
    lastEntryEdge?: 'N' | 'S' | 'E' | 'W';
    wallBreachesNeeded?: number;
    adaptedTacticNote?: string;
  };
}

export interface HudPreferences {
  reducedMotion?: boolean;
  noShake?: boolean;
  noHaptics?: boolean;
  lowPerf?: boolean;
}

export type FirstLightStage =
  | 'rex_wrench'
  | 'lamp_setup'
  | 'signal_reply'
  | 'stranger_choice'
  | 'aftermath_open'
  | 'skipped';

export type FirstLightChoice = 'send_scout' | 'camp_beacon' | 'mark_tomorrow';

export interface FirstLightCampSpot {
  id: 'sheltered' | 'lookout';
  label: string;
  reason: string;
  x: number;
  y: number;
  coverScore: number;
  sightScore: number;
}

export interface FirstLightState {
  enabled: boolean;
  stage: FirstLightStage;
  startedAt: number;
  // Beat 1: Rex & Wrench
  wrenchOwnerId?: string;
  wrenchX?: number;
  wrenchY?: number;
  rexHasWrench?: boolean;
  rexGreetedById?: string;
  rexGreetingStyle?: 'warm' | 'strict';
  rexResolvedAt?: number;
  rexOutcome?: 'called' | 'greeted' | 'self_returned';
  // Beat 2: Portable Emergency Lamp & Home Touch
  lampPlaced: boolean;
  lampX?: number;
  lampY?: number;
  lampLitAt?: number;
  suggestedSpots?: FirstLightCampSpot[];
  campLabel?: string;
  campBannerColor?: string;
  campCustomized?: boolean;
  rainMovedRationsAt?: number;
  // Beat 3: Signal Exchange Across the Trees
  signalTriggeredAt?: number;
  signalDirection?: 'N' | 'S' | 'E' | 'W';
  signalEdgeX?: number;
  signalEdgeY?: number;
  signalNodeId?: string;
  playerBlinkPattern?: 1 | 2 | 3;
  playerBlinkAt?: number;
  replyBlinkPattern?: 1 | 2 | 3;
  replyBlinkAt?: number;
  replyEchoedCount?: number;
  // Beat 4: Stranger & Balanced 3-Way Choice
  strangerId?: string;
  strangerName?: string;
  missingFriendName?: string;
  strangerHelpfulDeedDone?: boolean;
  strangerHelpfulDeedLabel?: string;
  choiceMade?: FirstLightChoice;
  choiceDay?: number;
  scoutPawnId?: string;
  scoutReturnsAt?: number;
  scoutReturned?: boolean;
  // Beat 5: Persistent World Changes & Playable Open Lead
  shortcutTiles?: Array<{ x: number; y: number }>;
  secondLampX?: number;
  secondLampY?: number;
  homecomingCelebrated?: boolean;
  riverLeadPos?: { x: number; y: number };
  riverLeadAction?: 'marked' | 'lookout' | 'deferred' | 'found';
  riverLeadSummary?: string;
  riverWatch?: {
    method: 'marked' | 'lookout' | 'deferred';
    witnessId?: string;
    signalerId?: string;
    seekerId?: string;
    reunion?: 'searching' | 'met' | 'paired' | 'space' | 'lost' | 'declined' | 'letter';
    nextMeetingAt?: number;
    replyAt: number;
    phase: 'waiting' | 'answered' | 'welcomed' | 'trail';
    friendId?: string;
    // Absence on legacy 'welcomed' saves means the bond was already awarded.
    welcome?: 'pending' | 'met' | 'missed';
    nextApproachAt?: number;
  };
  upriverReport?: {
    day: number;
    echoName: string;
    summary: string;
    foundPennant?: string;
    foundBannerColor?: string;
  };
}

export interface ReciprocityOffer {
  id: string;
  eventId: string;
  helperId: string;
  helperName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  kind: 'build_bed' | 'chop_timber' | 'finish_project' | 'watch_loved_one';
  status: 'pending' | 'accepted' | 'deferred' | 'completed' | 'expired';
  createdDay: number;
  reason: string;
  costWood?: number;
  targetX?: number;
  targetY?: number;
}

export interface PostRaidProposal {
  id: string;
  eventId: string;
  proposerId: string;
  proposerName: string;
  issueKind: 'breached_wall' | 'injured_medic' | 'weak_flank';
  issueSummary: string;
  focusX?: number;
  focusY?: number;
  edge?: 'N' | 'S' | 'E' | 'W';
  reinforceCostSteel: number;
  medicalCostMeds: number;
  createdDay: number;
  resolvedChoice?: 'reinforce' | 'triage' | 'ignore';
}

export interface BedJacketPrototypeState {
  eventId: string;
  stage: 'on_bed' | 'victim_waiting' | 'on_chair' | 'resolved' | 'expired';
  explorerId: string;
  explorerName: string;
  placedById: string;
  placedByName: string;
  clothColor: string;
  bedX: number;
  bedY: number;
  chairX?: number;
  chairY?: number;
  occupantId?: string;
  occupantName?: string;
  wasInjured?: boolean;
  restedAt?: number;
  decision?: 'yield_to_victim' | 'keep_reserved';
  createdDay: number;
  deadlineTime: number;
  outcome?: string;
}

export interface OffBeatSignalPrototypeState {
  eventId: string;
  stage: 'heard' | 'scouting' | 'watching_dawn' | 'shuttered' | 'resolved' | 'expired';
  source: 'lost_traveler' | 'metal_wreckage';
  sourceX: number;
  sourceY: number;
  recognizedById?: string;
  recognizedByName?: string;
  scoutId?: string;
  scoutReturnsAt?: number;
  decision?: 'send_scout' | 'watch_dawn' | 'shutter_lantern';
  createdDay: number;
  deadlineTime: number;
  pulseAt: number;
  outcome?: string;
}

export interface StoryPrototypesState {
  enabled: boolean;
  seed: number;
  bedJacket?: BedJacketPrototypeState | null;
  offBeatSignal?: OffBeatSignalPrototypeState | null;
}

export interface GameState {
  stockDelivery?: import('./ai/stockDelivery').StockDelivery;
  supplyJobs?: import('./ai/supplyJobs').SupplyJobs;
  protection?: import('./world/protection').Protection;
  campNews?: import('./world/campNews').CampNews;
  foodWatch?: import('./world/pantryCare').FoodWatch;
  civicLife?: import('./world/legacyPolitics').CivicLife;
  economy?: import('./world/economy').FrontierLedger;
  beliefs?: import('./world/beliefs').BeliefState;
  infirmary?: import('./world/infirmary').InfirmaryState;
  kitchen?: import('./recipes').Kitchen;
  autopilot?: import('./ai/autopilot').Autopilot;
  neighborhood?: import('./ai/neighborhood').Neighborhood;
  lanternLane?: import('./ai/neighborhood').LanternLane;
  nextGreeting?: number;
  wardrobe?: import('./character/wardrobe').Wardrobe;
  care?: import('./ai/care').Care;
  pantry?: import('./ai/provisions').Pantry;
  workshop?: import('./ai/apprentice').Workshop;
  living?: import('./ai/living').Living;
  eventWait?: import('./ai/handsFree').EventWait;
  deliberation?: import('./ai/deliberation').Deliberation;
  mapSeed?: number;
  landing?: {x:number;y:number;landform:string};
  simulation?: import('./simulation').SimulationClock;
  defense?: import('./ai/defense').Defense;
  campLife?: import('./story/campLife').CampLife;
  rescueWatch?: { version: 1; pauseAtSpeed?: boolean; pausedForIncident?: boolean; reserveId?: string };
  autonomy?: import("./ai/planTypes").Autonomy;
  version: number;
  colonyId?: string;
  saveRevision?: number;
  colonyName: string;
  scenario?: ScenarioType;
  openingEventTitle?: string;
  biome: BiomeType;
  difficulty: DifficultyType;
  directorId?: DirectorId;
  season?: SeasonType;
  year?: number;
  gridVersion?: number;
  width: number;
  height: number;
  tiles: Tile[][];
  pawns: Pawn[];
  groundItems: GroundItem[];
  projectiles: Projectile[];
  particles: Particle[];
  decals: GroundDecal[];
  floatingTexts: FloatingText[];
  crashPods?: CrashPodAnim[];
  pendingEvent?: PendingArrivalEvent | null;
  civicIdea?: import('./ai/council').CivicIdea;
  pendingSuggestion?: ColonistSuggestion | null;
  pendingRaidNegotiation?: RaidNegotiation | null;
  owedLifeArc?: OwedLifeArcState | null;
  activePromises?: ColonyPromise[];
  /** One deer can shelter per colony. Coordinates survive save-time path pruning. */
  deerShelter?: {
    stage: 'approach' | 'waiting' | 'trail' | 'found' | 'fled' | 'lost';
    deerId: string;
    petId: string;
    ownerId: string;
    fireX: number;
    fireY: number;
    targetX: number;
    targetY: number;
    deadline: number;
  };
  storyPrototypes?: StoryPrototypesState | null;
  firstLight?: FirstLightState | null;
  reciprocityOffers?: ReciprocityOffer[];
  classicMomentTriggered?: boolean;
  postRaidProposal?: PostRaidProposal | null;
  screenShake: number;
  resources: Resources;
  productionQueue?: import('./ai/workshop').Workshop;
  weaponOrders?: import('./ai/weaponOrders').WeaponOrders;
  weaponStash?: Partial<Record<WeaponType, number>>;
  helmetStash?: HelmetItem[];
  batteryCharge?: number;
  relationships?: Record<string, Record<string, RelationEdge>>;
  factions?: FactionState[];
  worldNodes?: WorldNode[];
  activeExpeditions?: Expedition[];
  worldNews?: string[];
  marketMultipliers?: Partial<Record<ExtendedResourceType, number>>;
  activeEdict?: EdictId;
  mayorId?: string | null;
  mayorHistory?: import('./world/leadership').MayorTerm[];
  exiledNames?: Array<{ name: string; day: number; trait: string }>;
  echoColonies?: EchoColonyRecord[];
  timelapseFrames?: TimelapseFrame[];
  directorState?: DirectorState;
  autoRebuild?: boolean;
  autoFastNight?: boolean;
  manInBlackTriggered?: boolean;
  lastSavedAt?: number;
  lastPlayedRealTime?: number;
  lastCameraX?: number;
  lastCameraY?: number;
  lastCameraZoom?: number;
  pauseReason?: PauseReason;
  pauseDetail?: string;
  lastActiveSpeed?: 1 | 2 | 3 | 5;
  alerts: GameAlert[];
  eventLog?: string[];
  eventHistory?: EventHistoryEntry[];
  resourceFlowSamples?: ResourceFlowBucket[];
  memorials?: ColonyMemorial[];
  discoveryFlags?: Partial<Record<TechId, string>>;
  undoStack?: UndoBuildBatch[];
  zoneUndo?: ZoneSnapshot[][];
  hudPrefs?: HudPreferences;
  activeQuest?: ActiveQuest | null;
  rallyUntil?: number;
  lastBreakdownAt?: number;
  lastAleBrewAt?: number;
  hydroponicsProgress?: number;
  sculptures?: FrontierSculpture[];
  deepDrillAccumulator?: number;
  smelterCooldownUntil?: number;
  drugLabCooldownUntil?: number;
  artBenchCooldownUntil?: number;
  deepDrillManualCooldownUntil?: number;
  vanometricCellsAvailable?: number;
  gameTime: number;
  day: number;
  hour: number;
  speed: 0 | 1 | 2 | 3 | 5;
  weather: WeatherState;
  research: ResearchState;
  trader: TraderState;
  shipLaunch: ShipLaunchState;
  nextEventAt: number;
  raidsDefeated: number;
  gameOver: boolean;
  victory: boolean;
  stats: {
    structuresBuilt: number;
    mealsCooked: number;
    raidersDefeated: number;
    animalsHunted: number;
    expeditionsCompleted?: number;
    weddingsHeld?: number;
  };
}
