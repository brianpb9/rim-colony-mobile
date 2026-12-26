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
export type ScenarioType = 'crashlanded' | 'lost_tribe' | 'rich_explorer' | 'naked_brutality';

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
  | 'table'
  | 'shelf'
  | 'horseshoe_pin'
  | 'campfire'
  | 'stove'
  | 'solar_panel'
  | 'battery'
  | 'torch'
  | 'turret'
  | 'mortar'
  | 'research_bench'
  | 'ship_reactor'
  | 'wood_floor'
  | 'stone_floor';

export type ResourceType =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'raw_food'
  | 'meal'
  | 'medicine'
  | 'silver';

export type ZoneType = 'none' | 'stockpile' | 'grow';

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

export type TechId =
  | 'electricity'
  | 'stonecutting'
  | 'armory'
  | 'medicine_craft'
  | 'precision_turrets'
  | 'starship';

export type ActiveTool =
  | { category: 'select' }
  | { category: 'orders'; action: 'chop' | 'mine' | 'harvest' | 'hunt' | 'cancel' | 'deconstruct' }
  | { category: 'build'; structure: StructureType }
  | { category: 'zones'; zone: 'stockpile' | 'grow' | 'clear' };

export interface Blueprint {
  structure: StructureType;
  progress: number;
  workRequired: number;
}

export interface Structure {
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>;
  hp: number;
  maxHp: number;
  quality?: 'normal' | 'masterwork';
  cooldown?: number;
  claimedBy?: string;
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
  zone: ZoneType;
  designation: DesignationType;
  structure: Structure | null;
  blueprint: Blueprint | null;
  fire?: number; // 0..1 active fire intensity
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

export interface PawnJob {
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
    | 'wander_break';
  targetX?: number;
  targetY?: number;
  targetId?: string;
  progress?: number;
  progressMax?: number;
  label: string;
}

export type PawnFaction = 'colony' | 'raider' | 'animal' | 'wildlife' | 'pet' | 'visitor' | 'trader';

export interface Pawn {
  id: string;
  name: string;
  faction: PawnFaction;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  bleeding: number;
  downed: boolean;
  dead: boolean;
  fleeing?: boolean;
  markedForHunt?: boolean;
  backstory?: string;
  age?: number;
  leavesAt?: number;
  idleWaitUntil?: number;

  // Appearance
  skinColor: string;
  shirtColor: string;
  hairColor: string;
  hatColor?: string;

  // Needs (0..100)
  food: number;
  rest: number;
  mood: number;
  targetMood: number;
  thoughts: Thought[];
  mentalBreakUntil: number;

  // Traits & Skills
  trait: string;
  traitDesc: string;
  skills: Skills;
  roles: Record<RoleType, boolean>;

  // Combat & Gear
  weapon: WeaponType;
  hasArmor: boolean; // Flak Vest (-35% incoming damage)
  hasBionic?: boolean; // Bionic Upgrade (+30% speed/work, +25 Max HP)
  drafted: boolean;
  attackCooldown: number;
  draftTargetX?: number;
  draftTargetY?: number;
  draftAttackId?: string;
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
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  damage: number;
  explosiveRadius?: number;
  sourceFaction: PawnFaction;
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
  activeTech: TechId | null;
  progress: Record<TechId, number>;
  unlocked: Record<TechId, boolean>;
}

export interface TraderState {
  available: boolean;
  leavesAt: number;
  name: string;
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
  kind: 'wanderer' | 'chased_refugee' | 'traveler_offer';
  title: string;
  story: string;
  backstory: string;
  age: number;
  riskNote?: string;
  giftNote?: string;
  giftSilver?: number;
  giftMed?: number;
  pursuersCount?: number;
  candidate: Pawn;
}

export interface GameState {
  version: number;
  colonyName: string;
  scenario?: ScenarioType;
  openingEventTitle?: string;
  biome: BiomeType;
  difficulty: DifficultyType;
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
  screenShake: number;
  resources: Record<ResourceType, number>;
  alerts: GameAlert[];
  eventLog?: string[];
  activeQuest?: ActiveQuest | null;
  rallyUntil?: number;
  gameTime: number;
  day: number;
  hour: number;
  speed: 0 | 1 | 2 | 3;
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
  };
}
