export type TerrainType =
  | 'grass'
  | 'rich_soil'
  | 'dirt'
  | 'sand'
  | 'water'
  | 'wood_floor'
  | 'stone_floor';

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
  | 'bed'
  | 'med_bed'
  | 'campfire'
  | 'stove'
  | 'torch'
  | 'turret'
  | 'wood_floor'
  | 'stone_floor';

export type ResourceType =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'raw_food'
  | 'meal'
  | 'medicine';

export type ZoneType = 'none' | 'stockpile' | 'grow';

export type DesignationType = 'none' | 'chop' | 'mine' | 'harvest' | 'deconstruct';

export type RoleType =
  | 'builder'
  | 'miner'
  | 'grower'
  | 'cook'
  | 'doctor'
  | 'hauler';

export type WeaponType =
  | 'fists'
  | 'club'
  | 'knife'
  | 'bow'
  | 'pistol'
  | 'rifle'
  | 'smg';

export type ToolCategory = 'select' | 'orders' | 'build' | 'zones';

export type ActiveTool =
  | { category: 'select' }
  | { category: 'orders'; action: 'chop' | 'mine' | 'harvest' | 'cancel' | 'deconstruct' }
  | { category: 'build'; structure: StructureType }
  | { category: 'zones'; zone: 'stockpile' | 'grow' | 'clear' };

export interface Blueprint {
  structure: StructureType;
  progress: number; // 0..workRequired
  workRequired: number;
}

export interface Structure {
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>;
  hp: number;
  maxHp: number;
  cooldown?: number; // for turrets
  claimedBy?: string; // pawn id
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
  cropGrowth: number; // 0..1 for crop_rice / berry_bush
  zone: ZoneType;
  designation: DesignationType;
  structure: Structure | null;
  blueprint: Blueprint | null;
}

export interface Thought {
  id: string;
  label: string;
  moodDelta: number;
  expiresAt: number; // gameTime seconds
}

export interface Skills {
  shooting: number; // 1..15
  melee: number;
  construction: number;
  mining: number;
  growing: number;
  cooking: number;
  medical: number;
}

export interface PawnJob {
  type:
    | 'idle'
    | 'move'
    | 'chop'
    | 'mine'
    | 'harvest'
    | 'sow'
    | 'build'
    | 'deconstruct'
    | 'cook'
    | 'haul'
    | 'eat'
    | 'sleep'
    | 'tend'
    | 'rescue'
    | 'attack'
    | 'wander_break';
  targetX?: number;
  targetY?: number;
  targetId?: string; // pawn or item id
  progress?: number;
  label: string;
}

export interface Pawn {
  id: string;
  name: string;
  faction: 'colony' | 'raider' | 'animal';
  x: number; // tile-space float
  y: number;
  hp: number;
  maxHp: number;
  bleeding: number; // hp lost per second
  downed: boolean;
  dead: boolean;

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
  mentalBreakUntil: number; // gameTime

  // Traits & Skills
  trait: string;
  traitDesc: string;
  skills: Skills;
  roles: Record<RoleType, boolean>;

  // Combat
  weapon: WeaponType;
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
  facing: number; // radians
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
  sourceFaction: 'colony' | 'raider' | 'animal';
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
  type: 'clear' | 'rain' | 'eclipse' | 'heatwave';
  endsAt: number;
}

export interface GameState {
  version: number;
  colonyName: string;
  width: number;
  height: number;
  tiles: Tile[][];
  pawns: Pawn[];
  groundItems: GroundItem[];
  projectiles: Projectile[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  resources: Record<ResourceType, number>;
  alerts: GameAlert[];
  gameTime: number; // total elapsed game seconds
  day: number;
  hour: number; // 0..24
  speed: 0 | 1 | 2 | 3;
  weather: WeatherState;
  nextEventAt: number;
  raidsDefeated: number;
  gameOver: boolean;
  stats: {
    structuresBuilt: number;
    mealsCooked: number;
    raidersDefeated: number;
  };
}
