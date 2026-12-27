import type { Pawn } from '../types';

export type FaceShape = 'oval' | 'square' | 'round' | 'angular' | 'heart';
export type EyeShape = 'almond' | 'wide' | 'narrow' | 'sharp' | 'gentle';
export type BrowStyle = 'arched' | 'thick' | 'straight' | 'furrowed' | 'angled';

export type HairStyle =
  | 'braid'
  | 'ponytail'
  | 'tousled'
  | 'short_crop'
  | 'bun'
  | 'curly'
  | 'mohawk'
  | 'bald'
  | 'bob'
  | 'swept'
  | 'shaggy'
  | 'undercut';

export type FacialHairStyle =
  | 'none'
  | 'stubble'
  | 'full_beard'
  | 'goatee'
  | 'mustache'
  | 'trimmed_beard';

export type AccessoryType =
  | 'goggles'
  | 'glasses'
  | 'earring'
  | 'bandana'
  | 'medic_brassard'
  | 'leather_strap'
  | 'collar_fur'
  | 'visor';

export type OutfitStyle =
  | 'parka'
  | 'timber_vest'
  | 'engineer_jacket'
  | 'medic_coat'
  | 'frontier_duster'
  | 'work_apron'
  | 'scout_tunic'
  | 'raider_rig';

export type AgingStage = 'youth' | 'adult' | 'seasoned' | 'elder';

export type HeroKey = 'lina' | 'bram' | 'dax' | 'raya';

export type StyleChoices={
  face?:FaceShape; hair?:HairStyle; hairColor?:string; skin?:string; top?:OutfitStyle;
  pants?:string; hat?:'none'|'cap'|'field'; accessory?:AccessoryType|'none';
};
export interface CharacterAppearance {
  hatStyle?: 'cap'|'field';
  pants?:string;
  patched?:boolean;
  faceShape: FaceShape;
  eyeShape: EyeShape;
  eyeColor: string;
  browStyle: BrowStyle;
  skinHex: string;
  skinShade: string;
  hairStyle: HairStyle;
  hairColor: string;
  hairHighlight: string;
  facialHair: FacialHairStyle;
  accessories: AccessoryType[];
  coatColor: string;
  trimColor: string;
  outfitStyle: OutfitStyle;
  aging: AgingStage;
  freckles: boolean;
  hasBionicArm: boolean;
  hasBionicEye: boolean;
  scars: string[];
  hatColor?: string;
}

const FACE_SHAPES: readonly FaceShape[] = ['oval', 'square', 'round', 'angular', 'heart'];
const EYE_SHAPES: readonly EyeShape[] = ['almond', 'wide', 'narrow', 'sharp', 'gentle'];
const BROW_STYLES: readonly BrowStyle[] = ['arched', 'thick', 'straight', 'furrowed', 'angled'];
const HAIR_STYLES: readonly HairStyle[] = [
  'braid',
  'ponytail',
  'tousled',
  'short_crop',
  'bun',
  'curly',
  'mohawk',
  'bald',
  'bob',
  'swept',
  'shaggy',
  'undercut',
];
const FACIAL_HAIR_STYLES: readonly FacialHairStyle[] = [
  'none',
  'none',
  'none',
  'stubble',
  'trimmed_beard',
  'full_beard',
  'goatee',
  'mustache',
];
const OUTFIT_STYLES: readonly OutfitStyle[] = [
  'parka',
  'timber_vest',
  'engineer_jacket',
  'medic_coat',
  'frontier_duster',
  'work_apron',
  'scout_tunic',
];
const EYE_COLORS: readonly string[] = [
  '#4A3222',
  '#355A6B',
  '#4D6B4A',
  '#6E4E2E',
  '#3A4458',
  '#7D582E',
  '#2E3A3F',
];
const DEFAULT_SKIN_TONES: readonly string[] = [
  '#F2C9A2',
  '#E5B386',
  '#D29567',
  '#B6774B',
  '#8A5434',
];
const DEFAULT_HAIR_COLORS: readonly string[] = [
  '#252A34',
  '#4A2715',
  '#7D4421',
  '#A6522A',
  '#B8843B',
  '#CFD5DC',
];
const DEFAULT_COAT_COLORS: readonly string[] = [
  '#4E6245',
  '#4A5B6E',
  '#7A4C2B',
  '#5A4D69',
  '#3D6769',
  '#7D5E32',
  '#6D3E3E',
];
const TRIM_PALETTE: readonly string[] = [
  '#C9A673',
  '#D6C4A3',
  '#B68443',
  '#8C6847',
  '#A6B0BA',
  '#9A503E',
];

/**
 * Four signature frontier hero presets matching Stylized Frontier Survival.
 */
export const HERO_APPEARANCES: Record<HeroKey, CharacterAppearance> = {
  lina: {
    faceShape: 'heart',
    eyeShape: 'sharp',
    eyeColor: '#5B6E42',
    browStyle: 'angled',
    skinHex: '#ECC19B',
    skinShade: '#C9956C',
    hairStyle: 'braid',
    hairColor: '#984023',
    hairHighlight: '#CA6A42',
    facialHair: 'none',
    accessories: ['collar_fur', 'leather_strap'],
    coatColor: '#4E6245',
    trimColor: '#D8C7A8',
    outfitStyle: 'parka',
    aging: 'adult',
    freckles: true,
    hasBionicArm: false,
    hasBionicEye: false,
    scars: ['brow_scar'],
  },
  bram: {
    faceShape: 'square',
    eyeShape: 'narrow',
    eyeColor: '#4E3724',
    browStyle: 'thick',
    skinHex: '#DDA479',
    skinShade: '#B67B51',
    hairStyle: 'short_crop',
    hairColor: '#4B2E1E',
    hairHighlight: '#744D36',
    facialHair: 'full_beard',
    accessories: ['leather_strap'],
    coatColor: '#7A4C2B',
    trimColor: '#C59A63',
    outfitStyle: 'timber_vest',
    aging: 'seasoned',
    freckles: false,
    hasBionicArm: false,
    hasBionicEye: false,
    scars: ['cheek_nick'],
  },
  dax: {
    faceShape: 'oval',
    eyeShape: 'wide',
    eyeColor: '#3B667A',
    browStyle: 'straight',
    skinHex: '#E5B78E',
    skinShade: '#BF8E66',
    hairStyle: 'tousled',
    hairColor: '#3B2820',
    hairHighlight: '#674B3E',
    facialHair: 'none',
    accessories: ['goggles'],
    coatColor: '#46586B',
    trimColor: '#D6A14A',
    outfitStyle: 'engineer_jacket',
    aging: 'youth',
    freckles: true,
    hasBionicArm: false,
    hasBionicEye: false,
    scars: [],
  },
  raya: {
    faceShape: 'angular',
    eyeShape: 'almond',
    eyeColor: '#2E2A28',
    browStyle: 'arched',
    skinHex: '#C98E63',
    skinShade: '#9F6842',
    hairStyle: 'bun',
    hairColor: '#21252E',
    hairHighlight: '#475063',
    facialHair: 'none',
    accessories: ['medic_brassard'],
    coatColor: '#D9D2C4',
    trimColor: '#9D3434',
    outfitStyle: 'medic_coat',
    aging: 'adult',
    freckles: false,
    hasBionicArm: false,
    hasBionicEye: false,
    scars: [],
  },
};

export function appearanceSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function nextHash(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function pick<T>(list: readonly T[], seed: number, salt: number): T {
  const idx = nextHash(seed, salt) % list.length;
  return list[idx];
}

function parseHexRgb(hex: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3 && /^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (cleaned.length === 6 && /^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return null;
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function adjustHex(hex: string, factor: number, warmShift = 0): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  if (factor < 1) {
    return toHex(
      r * factor + warmShift * 10,
      g * factor,
      b * (factor - warmShift * 0.04)
    );
  }
  const t = Math.min(1, factor - 1);
  return toHex(
    r + (255 - r) * t,
    g + (250 - g) * t,
    b + (242 - b) * t
  );
}

/**
 * Softens overly saturated legacy v2 shirt colors slightly toward Frontier Survival warmth
 * while preserving the pawn's recognizable hue.
 */
function harmonizeCoatHex(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#4A5B6E';
  const [r, g, b] = rgb;
  // Blend 22% with warm gunmetal-canvas (#48423B) so neon hexes look tactile and painterly
  return toHex(r * 0.78 + 72 * 0.22, g * 0.78 + 66 * 0.22, b * 0.78 + 59 * 0.22);
}

function resolveAging(pawn: Pawn, seed: number): AgingStage {
  if (pawn.isYouth) return 'youth';
  if (typeof pawn.age === 'number' && Number.isFinite(pawn.age)) {
    if (pawn.age < 22) return 'youth';
    if (pawn.age < 40) return 'adult';
    if (pawn.age < 56) return 'seasoned';
    return 'elder';
  }
  const roll = nextHash(seed, 19) % 100;
  if (roll < 15) return 'youth';
  if (roll < 68) return 'adult';
  if (roll < 90) return 'seasoned';
  return 'elder';
}

function matchHeroKey(name: string | undefined): HeroKey | null {
  if (!name) return null;
  const first = name.trim().toLowerCase().split(/\s+/)[0];
  if (first === 'lina' || first === 'bram' || first === 'dax' || first === 'raya') {
    return first;
  }
  return null;
}

function mergeScars(baseScars: readonly string[], pawnScars: readonly string[] | undefined): string[] {
  const merged = new Set<string>(baseScars);
  if (Array.isArray(pawnScars)) {
    for (const scar of pawnScars) {
      if (typeof scar === 'string' && scar.trim().length > 0) {
        merged.add(scar.trim());
      }
    }
  }
  return Array.from(merged);
}

export function freezeAppearance(pawn: Pawn): void {
  // Legacy faces used id + display name. Capture that exact seed just once.
  if (Number.isFinite(pawn.appearanceSeed)) return;
  const id = typeof pawn.id === 'string' ? pawn.id : 'pawn';
  const name = typeof pawn.name === 'string' ? pawn.name : 'Settler';
  pawn.appearanceSeed = appearanceSeed(`${id}:${name}`);
  if (pawn.faction === 'colony' || !pawn.faction) pawn.heroKey = matchHeroKey(name) ?? undefined;
}

const workClothes: Record<string, OutfitStyle> = {
  chef:'work_apron', builder:'timber_vest', medic:'medic_coat', grower:'parka',
  scout:'scout_tunic', scholar:'engineer_jacket', miner:'work_apron', guard:'frontier_duster',
};

function baseAppearance(pawn: Pawn): CharacterAppearance {
  const safeId = typeof pawn.id === 'string' ? pawn.id : 'pawn';
  const safeName = typeof pawn.name === 'string' ? pawn.name : 'Settler';
  const seeded = Number.isFinite(pawn.appearanceSeed);
  const seed = seeded ? pawn.appearanceSeed! : appearanceSeed(`${safeId}:${safeName}`);
  const hasBionic = Boolean(pawn.hasBionic);
  const key = seeded ? pawn.heroKey : matchHeroKey(safeName);
  const heroKey = (pawn.faction === 'colony' || !pawn.faction) && key && Object.hasOwn(HERO_APPEARANCES, key)
    ? key : null;

  if (heroKey) {
    const preset = HERO_APPEARANCES[heroKey];
    const aging =
      typeof pawn.age === 'number' || pawn.isYouth
        ? resolveAging(pawn, seed)
        : preset.aging;

    return {
      ...preset,
      coatColor: pawn.coatTint ?? preset.coatColor,
      accessories: [...preset.accessories],
      aging,
      hasBionicArm: hasBionic || preset.hasBionicArm,
      hasBionicEye: hasBionic || preset.hasBionicEye,
      scars: mergeScars(preset.scars, pawn.scars),
      hatColor: pawn.hatColor || preset.hatColor,
      trimColor: pawn.hatColor ? adjustHex(pawn.hatColor, 1.08) : preset.trimColor,
    };
  }

  const skinHex = parseHexRgb(pawn.skinColor)
    ? pawn.skinColor
    : pick(DEFAULT_SKIN_TONES, seed, 1);
  const skinShade = adjustHex(skinHex, 0.81, 0.35);

  const aging = resolveAging(pawn, seed);
  const rawHairHex = parseHexRgb(pawn.hairColor)
    ? pawn.hairColor
    : pick(DEFAULT_HAIR_COLORS, seed, 2);
  const hairColor = aging === 'elder' && nextHash(seed, 33) % 2 === 0 ? '#BCC4CE' : rawHairHex;
  const hairHighlight = adjustHex(hairColor, 1.24);

  const rawCoatHex = pawn.coatTint ?? (parseHexRgb(pawn.shirtColor)
    ? harmonizeCoatHex(pawn.shirtColor)
    : pick(DEFAULT_COAT_COLORS, seed, 3));
  const coatColor = pawn.faction === 'raider' ? adjustHex(rawCoatHex, 0.68) : rawCoatHex;
  const trimColor =
    pawn.hatColor && parseHexRgb(pawn.hatColor)
      ? pawn.hatColor
      : pick(TRIM_PALETTE, seed, 4);

  const faceShape = pick(FACE_SHAPES, seed, 5);
  const eyeShape = pick(EYE_SHAPES, seed, 6);
  const eyeColor = pick(EYE_COLORS, seed, 7);
  const browStyle = pick(BROW_STYLES, seed, 8);
  const hairStyle = pick(HAIR_STYLES, seed, 9);

  // Youths don't get heavy beards
  const facialHair: FacialHairStyle =
    aging === 'youth' ? 'none' : pick(FACIAL_HAIR_STYLES, seed, 10);

  const backstory = (pawn.backstory || '').toLowerCase();
  const isMedic =
    Boolean(pawn.roles?.doctor) ||
    backstory.includes('medic') ||
    backstory.includes('surgeon');
  const isEngineer =
    Boolean(pawn.roles?.researcher) ||
    backstory.includes('engineer') ||
    backstory.includes('mechanic') ||
    backstory.includes('archivist');
  const isBuilder =
    Boolean(pawn.roles?.builder) ||
    backstory.includes('architect') ||
    backstory.includes('miner');

  const work = pawn.origin?.profession;
  let outfitStyle: OutfitStyle;
  if (pawn.faction === 'raider') {
    outfitStyle = 'raider_rig';
  } else if (work && Object.hasOwn(workClothes,work)) {
    outfitStyle = workClothes[work];
  } else if (isMedic && nextHash(seed, 11) % 3 !== 0) {
    outfitStyle = 'medic_coat';
  } else if (isEngineer && nextHash(seed, 12) % 2 === 0) {
    outfitStyle = 'engineer_jacket';
  } else if (isBuilder && nextHash(seed, 13) % 2 === 0) {
    outfitStyle = nextHash(seed, 14) % 2 === 0 ? 'timber_vest' : 'work_apron';
  } else {
    outfitStyle = pick(OUTFIT_STYLES, seed, 15);
  }

  const accessories: AccessoryType[] = [];
  if (pawn.faction === 'raider') {
    accessories.push('visor');
    if (nextHash(seed, 16) % 2 === 0) accessories.push('bandana');
  } else {
    if (outfitStyle === 'medic_coat' || (!work && isMedic)) {
      accessories.push('medic_brassard');
    }
    if (outfitStyle === 'parka') {
      accessories.push('collar_fur');
    }
    if ((work === 'miner' || !work && isEngineer) && nextHash(seed, 17) % 3 === 0) {
      accessories.push('goggles');
    } else if ((work === 'scholar' || !work && isEngineer) && nextHash(seed, 18) % 3 === 1) {
      accessories.push('glasses');
    } else if (nextHash(seed, 20) % 9 === 0) {
      accessories.push('glasses');
    }
    if (nextHash(seed, 21) % 5 === 0) {
      accessories.push('bandana');
    }
    if (nextHash(seed, 22) % 6 === 0) {
      accessories.push('earring');
    }
    if (
      (outfitStyle === 'timber_vest' || outfitStyle === 'frontier_duster') &&
      nextHash(seed, 23) % 2 === 0
    ) {
      accessories.push('leather_strap');
    }
  }

  const freckles = nextHash(seed, 24) % 4 === 0;
  const scars = mergeScars([], pawn.scars);

  return {
    faceShape,
    eyeShape,
    eyeColor,
    browStyle,
    skinHex,
    skinShade,
    hairStyle,
    hairColor,
    hairHighlight,
    facialHair,
    accessories,
    coatColor,
    trimColor,
    outfitStyle,
    aging,
    freckles,
    hasBionicArm: hasBionic,
    hasBionicEye: hasBionic,
    scars,
    hatColor: pawn.hatColor,
  };
}

export function resolveAppearance(pawn: Pawn): CharacterAppearance {
  const a=baseAppearance(pawn);
  const look=pawn.look;
  if(!look && !pawn.worn) return a;
  if(look?.face) a.faceShape=look.face;
  if(look?.hair) a.hairStyle=look.hair;
  if(look?.hairColor) {
    a.hairColor=look.hairColor;
    a.hairHighlight=adjustHex(a.hairColor,1.24);
  }
  if(look?.skin) {
    a.skinHex=look.skin;
    a.skinShade=adjustHex(look.skin,.81,.35);
  }
  if(look?.top) {
    a.outfitStyle=look.top;
    if(look.top!=='parka') a.accessories=a.accessories.filter(x=>x!=='collar_fur');
    if(look.top!=='medic_coat') a.accessories=a.accessories.filter(x=>x!=='medic_brassard');
  }
  a.pants=look?.pants;
  if(look?.accessory) a.accessories=look.accessory==='none'?[]:[look.accessory];
  if(look?.hat) {
    a.hatStyle=look.hat==='none'?undefined:look.hat;
    a.hatColor=a.hatStyle ? adjustHex(a.coatColor,.80) : undefined;
    if(a.hatStyle) a.accessories=a.accessories.filter(x=>x!=='goggles');
  }
  if(pawn.worn) {
    a.patched=true;
    a.coatColor=pawn.worn.tint;
    a.outfitStyle='parka';
    a.trimColor='#dfbe88';
    if(!a.accessories.includes('collar_fur')) a.accessories.push('collar_fur');
  }
  return a;
}
