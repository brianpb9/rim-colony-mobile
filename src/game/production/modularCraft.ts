import { pantry, settleKitchen } from '../recipes';
import type { Wardrobe } from '../character/wardrobe';
import type { GameState, Pawn, ResourceType, SkillKey, TechId, WeaponType } from '../types';
import {
  archiveTrackedItem,
  getTrackedItem,
  legacyToRimQuality,
  registerCraftedItem,
  RIM_QUALITY_TIERS,
  type ItemComponentSnapshot,
  type ItemQuality,
  type RimQualityTier,
  type TrackedItem,
  type TrackedItemCategory,
} from './itemLineage';

// ============================================================================
// RF-294 & RF-195: Original Modular Blueprints, Trade-offs & Wool/Dye Variants
// ============================================================================

export type ModularCategory = TrackedItemCategory; // 'weapon' | 'armor' | 'garment' | 'tool'
export type ComponentSlot = 'frame' | 'lining' | 'edge' | 'trim';

export type DyePigment =
  | 'undyed'
  | 'ochre'
  | 'indigo'
  | 'crimson'
  | 'sage'
  | 'charcoal';

export const DYE_PIGMENTS: readonly DyePigment[] = [
  'undyed',
  'ochre',
  'indigo',
  'crimson',
  'sage',
  'charcoal',
] as const;

export type MaterialKey =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'cloth'
  | 'fiber'
  | 'wool'
  | `dye:${Exclude<DyePigment, 'undyed'>}`;

export type MaterialCostMap = Partial<Record<MaterialKey, number>>;

export interface DyeDefinition {
  id: DyePigment;
  label: string;
  tintHex: string;
  prideBonus: number;
  tradeValueBonus: number;
  /** Real frontier input required to produce 2 units of dye pigment. */
  sourceNote: string;
}

export const DYE_DEFINITIONS: Record<DyePigment, DyeDefinition> = {
  undyed: {
    id: 'undyed',
    label: 'Natural Undyed',
    tintHex: '#d6cfc2',
    prideBonus: 0,
    tradeValueBonus: 0,
    sourceNote: 'No pigment needed',
  },
  ochre: {
    id: 'ochre',
    label: 'Canyon Ochre',
    tintHex: '#c97a36',
    prideBonus: 1,
    tradeValueBonus: 6,
    sourceNote: '2 stone -> 2 ochre dye',
  },
  indigo: {
    id: 'indigo',
    label: 'Frontier Indigo',
    tintHex: '#355c9c',
    prideBonus: 2,
    tradeValueBonus: 9,
    sourceNote: '2 fiber -> 2 indigo dye',
  },
  crimson: {
    id: 'crimson',
    label: 'Berry Crimson',
    tintHex: '#a83244',
    prideBonus: 2,
    tradeValueBonus: 10,
    sourceNote: '2 berries -> 2 crimson dye',
  },
  sage: {
    id: 'sage',
    label: 'Yarrow Sage',
    tintHex: '#5b8a68',
    prideBonus: 1,
    tradeValueBonus: 8,
    sourceNote: '1 medicine -> 2 sage dye',
  },
  charcoal: {
    id: 'charcoal',
    label: 'Hearth Charcoal',
    tintHex: '#3c424d',
    prideBonus: 1,
    tradeValueBonus: 5,
    sourceNote: '2 wood -> 2 charcoal dye',
  },
};

export interface ModularComponentDef {
  id: string;
  name: string;
  category: ModularCategory;
  slot: ComponentSlot;
  materials: MaterialCostMap;
  weightKg: number;
  warmthC: number;
  heatResistanceC: number;
  durability: number;
  workSpeedDelta: number;
  armorMitigation: number;
  weaponDamage: number;
  weaponRange: number;
  weaponAccuracy: number;
  weaponCooldown: number;
  workSeconds: number;
  skillKey: SkillKey;
  skillReq: number;
  requiresTech?: TechId;
  professionTag?: string;
  appearanceTag: string;
  tradeoffNote: string;
}

export const MODULAR_COMPONENTS: Record<string, ModularComponentDef> = {
  // ---------------- WEAPON FRAMES ----------------
  hardwood_stock: {
    id: 'hardwood_stock',
    name: 'Hardwood Stock',
    category: 'weapon',
    slot: 'frame',
    materials: { wood: 10 },
    weightKg: 1.6,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 70,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 4,
    weaponRange: 1.5,
    weaponAccuracy: 0.72,
    weaponCooldown: 0.95,
    workSeconds: 3.5,
    skillKey: 'construction',
    skillReq: 2,
    appearanceTag: 'warm timber frame',
    tradeoffNote: 'Light and cheap wood frame with modest durability',
  },
  steel_receiver: {
    id: 'steel_receiver',
    name: 'Milled Steel Receiver',
    category: 'weapon',
    slot: 'frame',
    materials: { steel: 16, wood: 4 },
    weightKg: 3.1,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 115,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 7,
    weaponRange: 2.5,
    weaponAccuracy: 0.78,
    weaponCooldown: 1.05,
    workSeconds: 5.5,
    skillKey: 'construction',
    skillReq: 5,
    requiresTech: 'metallurgy',
    appearanceTag: 'machined steel chassis',
    tradeoffNote: 'High durability & steadier aim, but heavier and steel-hungry',
  },
  light_alloy_frame: {
    id: 'light_alloy_frame',
    name: 'Skeletonized Carbine Frame',
    category: 'weapon',
    slot: 'frame',
    materials: { steel: 12 },
    weightKg: 1.9,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 85,
    workSpeedDelta: 0.03,
    armorMitigation: 0,
    weaponDamage: 5,
    weaponRange: 2.0,
    weaponAccuracy: 0.74,
    weaponCooldown: 0.85,
    workSeconds: 4.5,
    skillKey: 'construction',
    skillReq: 4,
    appearanceTag: 'trimmed carbine frame',
    tradeoffNote: 'Fast handling and light carry weight, less rugged than full steel',
  },

  // ---------------- WEAPON EDGES / BARRELS ----------------
  forged_steel_blade: {
    id: 'forged_steel_blade',
    name: 'Forged Frontier Blade',
    category: 'weapon',
    slot: 'edge',
    materials: { steel: 10 },
    weightKg: 1.1,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 45,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 12,
    weaponRange: 0,
    weaponAccuracy: 0.12,
    weaponCooldown: -0.1,
    workSeconds: 3.0,
    skillKey: 'construction',
    skillReq: 3,
    appearanceTag: 'honed steel edge',
    tradeoffNote: 'Close-quarters speed & reliability, zero ranged reach',
  },
  heavy_recurve_limb: {
    id: 'heavy_recurve_limb',
    name: 'Laminated Recurve Limbs',
    category: 'weapon',
    slot: 'edge',
    materials: { wood: 12, fiber: 2 },
    weightKg: 0.9,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 35,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 11,
    weaponRange: 7.0,
    weaponAccuracy: 0.02,
    weaponCooldown: 0.25,
    workSeconds: 3.5,
    skillKey: 'construction',
    skillReq: 3,
    appearanceTag: 'recurved bow limbs',
    tradeoffNote: 'Zero steel cost with solid range, slower draw cadence',
  },
  long_rifled_barrel: {
    id: 'long_rifled_barrel',
    name: 'Long Rifled Barrel',
    category: 'weapon',
    slot: 'edge',
    materials: { steel: 18 },
    weightKg: 2.0,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 55,
    workSpeedDelta: -0.02,
    armorMitigation: 0,
    weaponDamage: 18,
    weaponRange: 11.0,
    weaponAccuracy: 0.1,
    weaponCooldown: 0.55,
    workSeconds: 5.5,
    skillKey: 'construction',
    skillReq: 6,
    requiresTech: 'armory',
    appearanceTag: 'fluted marksman barrel',
    tradeoffNote: 'Long reach & high punch at the cost of weight and slower cycle',
  },
  compact_carbine_barrel: {
    id: 'compact_carbine_barrel',
    name: 'Compact Carbine Barrel',
    category: 'weapon',
    slot: 'edge',
    materials: { steel: 14 },
    weightKg: 1.2,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 45,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 12,
    weaponRange: 7.5,
    weaponAccuracy: 0.03,
    weaponCooldown: 0.05,
    workSeconds: 4.0,
    skillKey: 'construction',
    skillReq: 5,
    requiresTech: 'armory',
    appearanceTag: 'short carbine barrel',
    tradeoffNote: 'Nimble fire rate and lighter profile with shorter effective range',
  },

  // ---------------- WEAPON TRIMS (OPTIONAL 3RD SLOT) ----------------
  wrapped_cloth_grip: {
    id: 'wrapped_cloth_grip',
    name: 'Wrapped Cloth Grip',
    category: 'weapon',
    slot: 'trim',
    materials: { cloth: 1 },
    weightKg: 0.15,
    warmthC: 1,
    heatResistanceC: 0,
    durability: 10,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0.04,
    weaponCooldown: -0.04,
    workSeconds: 1.5,
    skillKey: 'construction',
    skillReq: 1,
    appearanceTag: 'cloth-wrapped grip',
    tradeoffNote: 'Cheap handling upgrade with light cloth cost',
  },
  wool_insulated_grip: {
    id: 'wool_insulated_grip',
    name: 'Wool Winter Wrap',
    category: 'weapon',
    slot: 'trim',
    materials: { wool: 1 },
    weightKg: 0.2,
    warmthC: 3,
    heatResistanceC: 0,
    durability: 12,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0.03,
    weaponCooldown: 0,
    workSeconds: 1.5,
    skillKey: 'construction',
    skillReq: 2,
    appearanceTag: 'fleece-wrapped stock',
    tradeoffNote: 'Keeps hands steady in frost without adding steel weight',
  },
  precision_iron_sight: {
    id: 'precision_iron_sight',
    name: 'Precision Aperture Sight',
    category: 'weapon',
    slot: 'trim',
    materials: { steel: 4 },
    weightKg: 0.35,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 15,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 2,
    weaponRange: 1.5,
    weaponAccuracy: 0.08,
    weaponCooldown: 0.05,
    workSeconds: 2.5,
    skillKey: 'construction',
    skillReq: 6,
    appearanceTag: 'calibrated aperture sight',
    tradeoffNote: 'High accuracy & reach, raises required crafting skill to 6',
  },

  // ---------------- ARMOR FRAMES (SHELL) ----------------
  layered_cloth_shell: {
    id: 'layered_cloth_shell',
    name: 'Quilted Gambeson Shell',
    category: 'armor',
    slot: 'frame',
    materials: { cloth: 4 },
    weightKg: 2.2,
    warmthC: 4,
    heatResistanceC: 0,
    durability: 80,
    workSpeedDelta: 0,
    armorMitigation: 0.16,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 5.0,
    skillKey: 'construction',
    skillReq: 2,
    appearanceTag: 'stitched gambeson shell',
    tradeoffNote: 'Zero steel and agile, offers light protection only',
  },
  composite_scale_vest: {
    id: 'composite_scale_vest',
    name: 'Composite Scale Vest',
    category: 'armor',
    slot: 'frame',
    materials: { steel: 14, cloth: 2 },
    weightKg: 4.4,
    warmthC: 1,
    heatResistanceC: 0,
    durability: 130,
    workSpeedDelta: -0.03,
    armorMitigation: 0.34,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 7.0,
    skillKey: 'construction',
    skillReq: 5,
    requiresTech: 'armory',
    appearanceTag: 'overlapping scale vest',
    tradeoffNote: 'Balanced protection vs moderate encumbrance',
  },
  riveted_steel_plate: {
    id: 'riveted_steel_plate',
    name: 'Riveted Cuirass Plate',
    category: 'armor',
    slot: 'frame',
    materials: { steel: 24 },
    weightKg: 7.2,
    warmthC: -2,
    heatResistanceC: 0,
    durability: 185,
    workSpeedDelta: -0.07,
    armorMitigation: 0.48,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 9.5,
    skillKey: 'construction',
    skillReq: 7,
    requiresTech: 'armory',
    appearanceTag: 'heavy riveted cuirass',
    tradeoffNote: 'Maximum stopping power & durability, heavy move & work penalty',
  },

  // ---------------- ARMOR LININGS ----------------
  cotton_quilted_lining: {
    id: 'cotton_quilted_lining',
    name: 'Cotton Quilted Lining',
    category: 'armor',
    slot: 'lining',
    materials: { cloth: 2 },
    weightKg: 0.7,
    warmthC: 5,
    heatResistanceC: 1,
    durability: 20,
    workSpeedDelta: 0,
    armorMitigation: 0.03,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.5,
    skillKey: 'construction',
    skillReq: 1,
    appearanceTag: 'cotton-padded interior',
    tradeoffNote: 'Balanced all-season padding',
  },
  heavy_wool_fleece_lining: {
    id: 'heavy_wool_fleece_lining',
    name: 'Thick Wool Fleece Lining',
    category: 'armor',
    slot: 'lining',
    materials: { wool: 3 },
    weightKg: 1.2,
    warmthC: 12,
    heatResistanceC: -3,
    durability: 28,
    workSpeedDelta: -0.02,
    armorMitigation: 0.05,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 3.2,
    skillKey: 'construction',
    skillReq: 3,
    appearanceTag: 'sheared fleece lining',
    tradeoffNote: 'Strong cold insulation (+12°C) and impact cushioning, warm in summer',
  },
  breathable_linen_lining: {
    id: 'breathable_linen_lining',
    name: 'Breathable Flax Lining',
    category: 'armor',
    slot: 'lining',
    materials: { fiber: 3 },
    weightKg: 0.45,
    warmthC: 1,
    heatResistanceC: 5,
    durability: 16,
    workSpeedDelta: 0.02,
    armorMitigation: 0.01,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.2,
    skillKey: 'construction',
    skillReq: 2,
    appearanceTag: 'ventilated flax weave',
    tradeoffNote: 'Light and heat-tolerant for deserts, minimal cold protection',
  },

  // ---------------- ARMOR TRIMS ----------------
  iron_buckle_straps: {
    id: 'iron_buckle_straps',
    name: 'Reinforced Iron Straps',
    category: 'armor',
    slot: 'trim',
    materials: { steel: 3 },
    weightKg: 0.5,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 25,
    workSpeedDelta: 0,
    armorMitigation: 0.03,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 1.8,
    skillKey: 'construction',
    skillReq: 3,
    appearanceTag: 'buckled steel harness',
    tradeoffNote: 'Extends armor life & fit for a modest steel/weight increase',
  },
  utility_tool_loops: {
    id: 'utility_tool_loops',
    name: 'Utility Belt Loops',
    category: 'armor',
    slot: 'trim',
    materials: { cloth: 1, steel: 1 },
    weightKg: 0.35,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 10,
    workSpeedDelta: 0.08,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.0,
    skillKey: 'construction',
    skillReq: 2,
    professionTag: 'mining',
    appearanceTag: 'harness tool loops',
    tradeoffNote: 'Offsets armor bulk with +8% field work speed',
  },

  // ---------------- GARMENT FRAMES (CUTS — RF-195) ----------------
  frontier_coat_cut: {
    id: 'frontier_coat_cut',
    name: 'Frontier Coat Cut',
    category: 'garment',
    slot: 'frame',
    materials: { cloth: 2 },
    weightKg: 1.1,
    warmthC: 5,
    heatResistanceC: 0,
    durability: 80,
    workSpeedDelta: 0,
    armorMitigation: 0.04,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 4.5,
    skillKey: 'growing',
    skillReq: 1,
    appearanceTag: 'tailored frontier coat',
    tradeoffNote: 'Reliable everyday warmth at low cloth cost',
  },
  expedition_parka_cut: {
    id: 'expedition_parka_cut',
    name: 'Expedition Parka Cut',
    category: 'garment',
    slot: 'frame',
    materials: { cloth: 3, wool: 1 },
    weightKg: 2.0,
    warmthC: 9,
    heatResistanceC: -3,
    durability: 105,
    workSpeedDelta: -0.03,
    armorMitigation: 0.08,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 7.0,
    skillKey: 'growing',
    skillReq: 4,
    requiresTech: 'weaving',
    appearanceTag: 'hooded expedition parka',
    tradeoffNote: 'Built for blizzards (+9°C base), slightly bulky in warm weather',
  },
  sun_mantle_cut: {
    id: 'sun_mantle_cut',
    name: 'Desert Sun Mantle',
    category: 'garment',
    slot: 'frame',
    materials: { cloth: 2 },
    weightKg: 0.7,
    warmthC: 0,
    heatResistanceC: 7,
    durability: 75,
    workSpeedDelta: 0.02,
    armorMitigation: 0.02,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 4.0,
    skillKey: 'growing',
    skillReq: 2,
    appearanceTag: 'draped sun mantle',
    tradeoffNote: 'Protects from desert heatwaves with zero winter insulation',
  },
  artisan_work_smock: {
    id: 'artisan_work_smock',
    name: 'Artisan Work Smock',
    category: 'garment',
    slot: 'frame',
    materials: { cloth: 2, fiber: 1 },
    weightKg: 0.9,
    warmthC: 3,
    heatResistanceC: 2,
    durability: 90,
    workSpeedDelta: 0.1,
    armorMitigation: 0.03,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 5.0,
    skillKey: 'growing',
    skillReq: 3,
    requiresTech: 'weaving',
    professionTag: 'crafting',
    appearanceTag: 'pleated workshop smock',
    tradeoffNote: 'Boosts workshop & camp speed (+10%), modest climate shield',
  },

  // ---------------- GARMENT LININGS (WOOL / CLOTH / FLAX) ----------------
  woven_cloth_lining: {
    id: 'woven_cloth_lining',
    name: 'Woven Cloth Lining',
    category: 'garment',
    slot: 'lining',
    materials: { cloth: 1 },
    weightKg: 0.4,
    warmthC: 3,
    heatResistanceC: 1,
    durability: 20,
    workSpeedDelta: 0,
    armorMitigation: 0.02,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.0,
    skillKey: 'growing',
    skillReq: 1,
    appearanceTag: 'plain cloth lining',
    tradeoffNote: 'Affordable all-purpose lining',
  },
  thick_wool_lining: {
    id: 'thick_wool_lining',
    name: 'Sheared Wool Lining',
    category: 'garment',
    slot: 'lining',
    materials: { wool: 2 },
    weightKg: 0.9,
    warmthC: 10,
    heatResistanceC: -2,
    durability: 30,
    workSpeedDelta: -0.02,
    armorMitigation: 0.04,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.8,
    skillKey: 'growing',
    skillReq: 2,
    appearanceTag: 'dense wool fleece lining',
    tradeoffNote: 'Heavy wool warmth (+10°C) & longevity, slight bulk',
  },
  flax_cool_weave: {
    id: 'flax_cool_weave',
    name: 'Cool Flax Mesh',
    category: 'garment',
    slot: 'lining',
    materials: { fiber: 2 },
    weightKg: 0.25,
    warmthC: 0,
    heatResistanceC: 5,
    durability: 15,
    workSpeedDelta: 0.03,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 1.8,
    skillKey: 'growing',
    skillReq: 2,
    appearanceTag: 'airy flax lining',
    tradeoffNote: 'Featherlight cooling weave for hot biomes',
  },

  // ---------------- GARMENT TRIMS (PROFESSION & WOOL/DYE FINISH) ----------------
  dyed_wool_cuffs: {
    id: 'dyed_wool_cuffs',
    name: 'Knitted Wool Cuffs',
    category: 'garment',
    slot: 'trim',
    materials: { wool: 1 },
    weightKg: 0.2,
    warmthC: 3,
    heatResistanceC: 0,
    durability: 12,
    workSpeedDelta: 0.02,
    armorMitigation: 0.01,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 1.5,
    skillKey: 'growing',
    skillReq: 1,
    appearanceTag: 'ribbed wool cuffs',
    tradeoffNote: 'Seals drafts at wrists for extra cold comfort',
  },
  tool_pockets_trim: {
    id: 'tool_pockets_trim',
    name: 'Reinforced Tool Pockets',
    category: 'garment',
    slot: 'trim',
    materials: { cloth: 1, steel: 1 },
    weightKg: 0.35,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 15,
    workSpeedDelta: 0.12,
    armorMitigation: 0.02,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.0,
    skillKey: 'construction',
    skillReq: 3,
    professionTag: 'builder',
    appearanceTag: 'riveted tool pockets',
    tradeoffNote: '+12% construction/mining work speed with minor weight cost',
  },
  medic_satchel_trim: {
    id: 'medic_satchel_trim',
    name: 'Field Medic Satchel Trim',
    category: 'garment',
    slot: 'trim',
    materials: { cloth: 1, fiber: 1 },
    weightKg: 0.3,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 12,
    workSpeedDelta: 0.14,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0,
    workSeconds: 2.2,
    skillKey: 'medical',
    skillReq: 3,
    professionTag: 'doctor',
    appearanceTag: 'cross-stitched medic pouches',
    tradeoffNote: '+14% medical tending speed when fitted to a medic garment',
  },

  // ---------------- TOOL FRAMES (HAFTS) ----------------
  ash_wood_haft: {
    id: 'ash_wood_haft',
    name: 'Turned Ash Haft',
    category: 'tool',
    slot: 'frame',
    materials: { wood: 4 },
    weightKg: 0.8,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 75,
    workSpeedDelta: 0.04,
    armorMitigation: 0,
    weaponDamage: 5,
    weaponRange: 1.3,
    weaponAccuracy: 0.8,
    weaponCooldown: 0.9,
    workSeconds: 2.5,
    skillKey: 'construction',
    skillReq: 1,
    appearanceTag: 'smooth ash handle',
    tradeoffNote: 'Light swing speed, wears out faster than steel-core hafts',
  },
  steel_core_haft: {
    id: 'steel_core_haft',
    name: 'Steel-Core Haft',
    category: 'tool',
    slot: 'frame',
    materials: { steel: 4, wood: 2 },
    weightKg: 1.6,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 135,
    workSpeedDelta: 0,
    armorMitigation: 0,
    weaponDamage: 8,
    weaponRange: 1.3,
    weaponAccuracy: 0.78,
    weaponCooldown: 1.0,
    workSeconds: 3.5,
    skillKey: 'construction',
    skillReq: 4,
    requiresTech: 'metallurgy',
    appearanceTag: 'steel-shanked haft',
    tradeoffNote: 'Nearly double durability at double handle weight',
  },

  // ---------------- TOOL EDGES (HEADS) ----------------
  tempered_pick_head: {
    id: 'tempered_pick_head',
    name: 'Tempered Pick Head',
    category: 'tool',
    slot: 'edge',
    materials: { steel: 6 },
    weightKg: 1.4,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 45,
    workSpeedDelta: 0.24,
    armorMitigation: 0,
    weaponDamage: 6,
    weaponRange: 0,
    weaponAccuracy: 0,
    weaponCooldown: 0.1,
    workSeconds: 3.5,
    skillKey: 'mining',
    skillReq: 3,
    professionTag: 'miner',
    appearanceTag: 'hardened mining pick',
    tradeoffNote: '+24% mining output, heavier head requires metallurgy for steel core',
  },
  carpenter_chisel_head: {
    id: 'carpenter_chisel_head',
    name: 'Precision Joinery Kit',
    category: 'tool',
    slot: 'edge',
    materials: { steel: 5 },
    weightKg: 0.9,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 40,
    workSpeedDelta: 0.2,
    armorMitigation: 0,
    weaponDamage: 3,
    weaponRange: 0,
    weaponAccuracy: 0.04,
    weaponCooldown: 0,
    workSeconds: 3.2,
    skillKey: 'construction',
    skillReq: 3,
    professionTag: 'builder',
    appearanceTag: 'beveled joinery steel',
    tradeoffNote: '+20% building & crafting speed with nimble balance',
  },
  harvester_sickle_blade: {
    id: 'harvester_sickle_blade',
    name: 'Curved Harvester Sickle',
    category: 'tool',
    slot: 'edge',
    materials: { steel: 4 },
    weightKg: 0.7,
    warmthC: 0,
    heatResistanceC: 0,
    durability: 35,
    workSpeedDelta: 0.18,
    armorMitigation: 0,
    weaponDamage: 5,
    weaponRange: 0,
    weaponAccuracy: 0.05,
    weaponCooldown: -0.05,
    workSeconds: 2.8,
    skillKey: 'growing',
    skillReq: 2,
    professionTag: 'grower',
    appearanceTag: 'crescent harvest blade',
    tradeoffNote: '+18% sowing/harvesting speed at low steel cost',
  },

  // ---------------- TOOL TRIMS ----------------
  wool_cold_grip: {
    id: 'wool_cold_grip',
    name: 'Wool Shock-Absorbing Grip',
    category: 'tool',
    slot: 'trim',
    materials: { wool: 1 },
    weightKg: 0.15,
    warmthC: 2,
    heatResistanceC: 0,
    durability: 15,
    workSpeedDelta: 0.04,
    armorMitigation: 0,
    weaponDamage: 0,
    weaponRange: 0,
    weaponAccuracy: 0.02,
    weaponCooldown: 0,
    workSeconds: 1.2,
    skillKey: 'construction',
    skillReq: 1,
    appearanceTag: 'wool-bound handle',
    tradeoffNote: 'Reduces hand fatigue in cold shifts (+4% speed, +2°C)',
  },
};

export interface ModularTuningSliders {
  /** -1 (compact/short) .. +1 (extended reach/range) */
  reachSlider: number;
  /** -1 (heavy/high-impact) .. +1 (nimble/fast handling) */
  handlingSlider: number;
}

export interface FactionCommissionOrder {
  id: string;
  factionId: string;
  factionName: string;
  title: string;
  category: ModularCategory;
  weaponType?: WeaponType;
  minQualityTier: RimQualityTier;
  rewardSilver: number;
  rewardGoodwill: number;
  createdDay: number;
  expiresDay: number;
  status: 'open' | 'fulfilled' | 'expired';
  fulfilledItemId?: string;
}

export interface CompactModularCraftSnapshot {
  v: 1;
  bs: number;
  rs: number;
  w: number;
  d: Record<Exclude<DyePigment, 'undyed'>, number>;
  bp: unknown[];
  ord: string[];
  rec: CraftReceipt[];
  up?: string[];
  com?: FactionCommissionOrder[];
}

declare module '../types' {
  interface GameState {
    modularCraft?: CompactModularCraftSnapshot;
  }
}

export interface ModularBlueprintInput {
  name: string;
  category: ModularCategory;
  partIds: string[];
  dye?: DyePigment;
  tuning?: ModularTuningSliders;
  notes?: string;
  authorId?: string;
  authorName?: string;
}

export interface ModularItemStats {
  weightKg: number;
  moveSpeedDelta: number;
  warmthC: number;
  heatResistanceC: number;
  durability: number;
  workSpeedMult: number;
  armorMitigation: number;
  weaponDamage: number;
  weaponRange: number;
  weaponAccuracy: number;
  weaponCooldown: number;
  skillRequirement: { skill: SkillKey; minLevel: number };
  requiredTechs: TechId[];
  workSeconds: number;
  tradeValueSilver: number;
  prideBonus: number;
  professionTags: string[];
}

export interface ResolvedModularDesign {
  valid: boolean;
  errors: string[];
  category: ModularCategory;
  parts: ModularComponentDef[];
  dye: DyePigment;
  tuning?: ModularTuningSliders;
  stats: ModularItemStats;
  materialCost: MaterialCostMap;
  tradeoffs: string[];
  appearance: {
    label: string;
    dye: DyePigment;
    tintHex: string;
    styleSummary: string;
  };
}

export interface SavedModularBlueprint {
  id: string;
  name: string;
  category: ModularCategory;
  partIds: string[];
  dye: DyePigment;
  tuning?: ModularTuningSliders;
  notes?: string;
  authorId?: string;
  authorName?: string;
  createdDay: number;
  resolved: ResolvedModularDesign;
}

export interface BlueprintComparison {
  blueprintA: string;
  blueprintB: string;
  weightDeltaKg: number;
  moveSpeedDeltaDiff: number;
  warmthDeltaC: number;
  heatResistanceDeltaC: number;
  durabilityDelta: number;
  workSpeedMultDelta: number;
  armorMitigationDelta: number;
  weaponDamageDelta: number;
  skillReqDelta: number;
  materialDiff: Partial<Record<MaterialKey, number>>;
  summary: string[];
}

export interface CraftReceipt {
  id: string;
  orderId?: string;
  blueprintId?: string;
  itemId: string;
  day: number;
  crafterId: string;
  crafterName: string;
  quality: ItemQuality;
  materialsDebited: MaterialCostMap;
}

export interface ModularCraftLedger {
  version: 1;
  blueprintSerial: number;
  receiptSerial: number;
  wool: number;
  dyes: Record<Exclude<DyePigment, 'undyed'>, number>;
  blueprints: SavedModularBlueprint[];
  completedOrderIds: string[];
  receipts: CraftReceipt[];
  unlockedParts: string[];
  commissions: FactionCommissionOrder[];
}

const REQUIRED_SLOTS_BY_CATEGORY: Record<ModularCategory, readonly ComponentSlot[]> = {
  weapon: ['frame', 'edge'],
  armor: ['frame', 'lining'],
  garment: ['frame', 'lining'],
  tool: ['frame', 'edge'],
};

const ALLOWED_SLOTS_BY_CATEGORY: Record<ModularCategory, readonly ComponentSlot[]> = {
  weapon: ['frame', 'edge', 'trim'],
  armor: ['frame', 'lining', 'trim'],
  garment: ['frame', 'lining', 'trim'],
  tool: ['frame', 'edge', 'trim'],
};

const MAX_COMPLETED_ORDERS = 128;
const MAX_RECEIPTS = 64;
const stateModularCraftLedgers = new WeakMap<GameState, ModularCraftLedger>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function stockInt(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function isValidDye(v: unknown): v is DyePigment {
  return typeof v === 'string' && (DYE_PIGMENTS as readonly string[]).includes(v);
}

function ensureWardrobe(state: GameState): Wardrobe {
  if (!state.wardrobe) {
    state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
  }
  return state.wardrobe;
}

export function createModularCraftLedger(): ModularCraftLedger {
  return {
    version: 1,
    blueprintSerial: 0,
    receiptSerial: 0,
    wool: 0,
    dyes: {
      ochre: 0,
      indigo: 0,
      crimson: 0,
      sage: 0,
      charcoal: 0,
    },
    blueprints: [],
    completedOrderIds: [],
    receipts: [],
    unlockedParts: [],
    commissions: [],
  };
}

function buildCompactModularSnapshot(ledger: ModularCraftLedger): CompactModularCraftSnapshot {
  return {
    v: 1,
    bs: ledger.blueprintSerial,
    rs: ledger.receiptSerial,
    w: ledger.wool,
    d: ledger.dyes,
    bp: ledger.blueprints.slice(-24).map((b) => ({
      id: b.id,
      n: b.name,
      c: b.category,
      p: b.partIds,
      dye: b.dye,
      ...(b.tuning ? { tn: b.tuning } : {}),
      ...(b.notes ? { nt: b.notes } : {}),
      ...(b.authorId ? { aId: b.authorId } : {}),
      ...(b.authorName ? { aNm: b.authorName } : {}),
      day: b.createdDay,
    })),
    ord: ledger.completedOrderIds.slice(-MAX_COMPLETED_ORDERS),
    rec: ledger.receipts.slice(-MAX_RECEIPTS),
    ...(ledger.unlockedParts.length ? { up: ledger.unlockedParts.slice(-32) } : {}),
    ...(ledger.commissions.length ? { com: ledger.commissions.slice(-12) } : {}),
  };
}

function syncModularCraftToState(state: GameState, ledger: ModularCraftLedger): void {
  const hasData =
    ledger.blueprints.length > 0 ||
    ledger.unlockedParts.length > 0 ||
    ledger.commissions.length > 0 ||
    ledger.wool > 0 ||
    ledger.receipts.length > 0;
  if (!hasData) {
    if (state.modularCraft) delete state.modularCraft;
    return;
  }
  state.modularCraft = buildCompactModularSnapshot(ledger);
}

export function getModularCraftLedger(state: GameState): ModularCraftLedger {
  let ledger = stateModularCraftLedgers.get(state);
  if (!ledger) {
    ledger = state.modularCraft ? deserializeModularCraftState(state.modularCraft) : createModularCraftLedger();
    stateModularCraftLedgers.set(state, ledger);
  }
  return ledger;
}

/**
 * Record genuinely sheared/harvested wool into the craft stock ledger.
 */
export function recordWoolHarvest(state: GameState, units: number): boolean {
  if (!Number.isSafeInteger(units) || units <= 0) return false;
  getModularCraftLedger(state).wool += units;
  return true;
}

/**
 * Spin real sheared wool into woven cloth (strict 2 wool -> 1 cloth conservation).
 */
export function spinWoolToCloth(
  state: GameState,
  bolts = 1
): { ok: boolean; woolSpent: number; clothAdded: number; reason?: string } {
  if (!Number.isSafeInteger(bolts) || bolts <= 0) {
    return { ok: false, woolSpent: 0, clothAdded: 0, reason: 'Invalid bolt count.' };
  }
  const ledger = getModularCraftLedger(state);
  const needWool = bolts * 2;
  if (ledger.wool < needWool) {
    return {
      ok: false,
      woolSpent: 0,
      clothAdded: 0,
      reason: `Need ${needWool} wool to spin ${bolts} cloth (have ${ledger.wool}).`,
    };
  }
  ledger.wool -= needWool;
  ensureWardrobe(state).cloth += bolts;
  return { ok: true, woolSpent: needWool, clothAdded: bolts };
}

/**
 * Produce dye pigment strictly from real frontier inputs (zero phantom dye).
 * Each batch produces 2 units of dye pigment:
 * - ochre: 2 stone
 * - charcoal: 2 wood
 * - indigo: 2 fiber
 * - crimson: 2 berries (from pantry + raw_food)
 * - sage: 1 medicine
 */
export function processDyeBatch(
  state: GameState,
  pigment: Exclude<DyePigment, 'undyed'>,
  batches = 1
): { ok: boolean; pigmentAdded: number; reason?: string } {
  if (!Number.isSafeInteger(batches) || batches <= 0) {
    return { ok: false, pigmentAdded: 0, reason: 'Invalid dye batch count.' };
  }
  const ledger = getModularCraftLedger(state);

  if (pigment === 'ochre') {
    const need = 2 * batches;
    if (stockInt(state.resources.stone) < need) {
      return { ok: false, pigmentAdded: 0, reason: `Need ${need} stone for ochre dye.` };
    }
    state.resources.stone = stockInt(state.resources.stone) - need;
  } else if (pigment === 'charcoal') {
    const need = 2 * batches;
    if (stockInt(state.resources.wood) < need) {
      return { ok: false, pigmentAdded: 0, reason: `Need ${need} wood for charcoal dye.` };
    }
    state.resources.wood = stockInt(state.resources.wood) - need;
  } else if (pigment === 'indigo') {
    const need = 2 * batches;
    const fiber = stockInt(state.wardrobe?.fiber);
    if (fiber < need) {
      return { ok: false, pigmentAdded: 0, reason: `Need ${need} fiber for indigo dye.` };
    }
    ensureWardrobe(state).fiber -= need;
  } else if (pigment === 'crimson') {
    settleKitchen(state);
    const need = 2 * batches;
    const berriesAvail = pantry(state).berries;
    if (berriesAvail < need || stockInt(state.resources.raw_food) < need) {
      return { ok: false, pigmentAdded: 0, reason: `Need ${need} harvested berries for crimson dye.` };
    }
    state.resources.raw_food = stockInt(state.resources.raw_food) - need;
    if (state.kitchen?.version === 1) {
      state.kitchen.goods.berries = Math.max(0, state.kitchen.goods.berries - need);
      state.kitchen.raw = stockInt(state.resources.raw_food);
    }
  } else if (pigment === 'sage') {
    const need = batches;
    if (stockInt(state.resources.medicine) < need) {
      return { ok: false, pigmentAdded: 0, reason: `Need ${need} medicine for sage dye.` };
    }
    state.resources.medicine = stockInt(state.resources.medicine) - need;
  }

  const added = 2 * batches;
  ledger.dyes[pigment] += added;
  return { ok: true, pigmentAdded: added };
}

export function getMaterialStock(state: GameState, key: MaterialKey): number {
  if (key === 'wood' || key === 'steel' || key === 'stone') {
    return stockInt(state.resources[key]);
  }
  if (key === 'cloth') return stockInt(state.wardrobe?.cloth);
  if (key === 'fiber') return stockInt(state.wardrobe?.fiber);
  if (key === 'wool') return stockInt(getModularCraftLedger(state).wool);
  if (key.startsWith('dye:')) {
    const pigment = key.slice(4) as Exclude<DyePigment, 'undyed'>;
    return stockInt(getModularCraftLedger(state).dyes[pigment]);
  }
  return 0;
}

/**
 * Dry-run or commit debit for a single modular material key (including wool & dye pigments).
 * Can also be passed into `repairTrackedItem` as `debitExtraMaterial`.
 */
export function debitModularMaterial(
  state: GameState,
  key: string,
  amount: number,
  dryRun = false
): boolean {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  if (key === 'wood' || key === 'steel' || key === 'stone') {
    const rk = key as ResourceType;
    if (stockInt(state.resources[rk]) < amount) return false;
    if (!dryRun) state.resources[rk] = stockInt(state.resources[rk]) - amount;
    return true;
  }
  if (key === 'cloth') {
    if (stockInt(state.wardrobe?.cloth) < amount) return false;
    if (!dryRun) ensureWardrobe(state).cloth -= amount;
    return true;
  }
  if (key === 'fiber') {
    if (stockInt(state.wardrobe?.fiber) < amount) return false;
    if (!dryRun) ensureWardrobe(state).fiber -= amount;
    return true;
  }
  if (key === 'wool') {
    const ledger = getModularCraftLedger(state);
    if (ledger.wool < amount) return false;
    if (!dryRun) ledger.wool -= amount;
    return true;
  }
  if (key.startsWith('dye:')) {
    const pigment = key.slice(4) as Exclude<DyePigment, 'undyed'>;
    const ledger = getModularCraftLedger(state);
    if (!(pigment in ledger.dyes) || ledger.dyes[pigment] < amount) return false;
    if (!dryRun) ledger.dyes[pigment] -= amount;
    return true;
  }
  return false;
}

/**
 * Pure deterministic resolver for a 2-3 component modular blueprint + optional dye finish.
 * Computes transparent weight, warmth, heat resistance, durability, work-speed,
 * skill requirement, material cost, appearance, and trade-offs.
 */
export function resolveModularDesign(
  category: ModularCategory,
  partIds: readonly string[],
  dye: DyePigment = 'undyed',
  customLabel?: string
): ResolvedModularDesign {
  const errors: string[] = [];
  const chosenDye: DyePigment = isValidDye(dye) ? dye : 'undyed';
  if (!isValidDye(dye)) errors.push(`Unknown dye pigment: ${String(dye)}`);

  if (!Array.isArray(partIds) || partIds.length < 2 || partIds.length > 3) {
    errors.push('Modular blueprint must combine 2 or 3 components.');
  }

  const parts: ModularComponentDef[] = [];
  const usedSlots = new Set<ComponentSlot>();
  const allowed = new Set(ALLOWED_SLOTS_BY_CATEGORY[category]);

  for (const partId of partIds) {
    const def = MODULAR_COMPONENTS[partId];
    if (!def) {
      errors.push(`Unknown component: ${partId}`);
      continue;
    }
    if (def.category !== category) {
      errors.push(`Component ${def.name} is for ${def.category}, not ${category}.`);
      continue;
    }
    if (!allowed.has(def.slot)) {
      errors.push(`Slot ${def.slot} is not valid for ${category}.`);
      continue;
    }
    if (usedSlots.has(def.slot)) {
      errors.push(`Duplicate component slot: ${def.slot}.`);
      continue;
    }
    usedSlots.add(def.slot);
    parts.push(def);
  }

  for (const reqSlot of REQUIRED_SLOTS_BY_CATEGORY[category]) {
    if (!usedSlots.has(reqSlot)) {
      errors.push(`Missing required ${category} component slot: ${reqSlot}.`);
    }
  }

  const materialCost: MaterialCostMap = {};
  let weightKg = 0;
  let warmthC = 0;
  let heatResistanceC = 0;
  let durability = 0;
  let workSpeedDelta = 0;
  let armorMitigation = 0;
  let weaponDamage = 0;
  let weaponRange = 0;
  let weaponAccuracy = 0;
  let weaponCooldown = 0;
  let workSeconds = 0;
  let maxSkillReq = 1;
  let primarySkill: SkillKey = category === 'garment' ? 'growing' : 'construction';
  const techs = new Set<TechId>();
  const professionTags = new Set<string>();
  const tradeoffs: string[] = [];

  for (const part of parts) {
    for (const [mat, qty] of Object.entries(part.materials) as [MaterialKey, number][]) {
      if (qty > 0) {
        materialCost[mat] = (materialCost[mat] ?? 0) + qty;
      }
    }
    weightKg += part.weightKg;
    warmthC += part.warmthC;
    heatResistanceC += part.heatResistanceC;
    durability += part.durability;
    workSpeedDelta += part.workSpeedDelta;
    armorMitigation += part.armorMitigation;
    weaponDamage += part.weaponDamage;
    weaponRange += part.weaponRange;
    weaponAccuracy += part.weaponAccuracy;
    weaponCooldown += part.weaponCooldown;
    workSeconds += part.workSeconds;
    if (part.skillReq >= maxSkillReq) {
      maxSkillReq = part.skillReq;
      primarySkill = part.skillKey;
    }
    if (part.requiresTech) techs.add(part.requiresTech);
    if (part.professionTag) professionTags.add(part.professionTag);
    tradeoffs.push(`${part.name}: ${part.tradeoffNote}`);
  }

  const dyeDef = DYE_DEFINITIONS[chosenDye];
  if (chosenDye !== 'undyed') {
    const dyeKey: MaterialKey = `dye:${chosenDye}`;
    materialCost[dyeKey] = (materialCost[dyeKey] ?? 0) + 1;
    workSeconds += 1.0;
    tradeoffs.push(`${dyeDef.label} dye: +${dyeDef.prideBonus} pride, costs 1 ${chosenDye} pigment`);
  }

  weightKg = Number(weightKg.toFixed(2));
  // Explicit weight vs mobility trade-off: gear over 3.5 kg slows movement proportionally.
  const moveSpeedDelta =
    weightKg > 3.5
      ? Number(Math.max(-0.18, -((weightKg - 3.5) * 0.022)).toFixed(3))
      : weightKg < 1.5
        ? 0.02
        : 0;
  if (moveSpeedDelta < 0) {
    tradeoffs.push(
      `Encumbrance (${weightKg} kg): ${Math.round(moveSpeedDelta * 100)}% movement speed`
    );
  }

  const workSpeedMult = Number(clamp(1 + workSpeedDelta, 0.82, 1.45).toFixed(2));
  const clampedMitigation = Number(clamp(armorMitigation, 0, 0.6).toFixed(2));
  const clampedAccuracy =
    category === 'weapon' || category === 'tool'
      ? Number(clamp(weaponAccuracy, 0.45, 0.98).toFixed(2))
      : 0;
  const clampedCooldown =
    category === 'weapon' || category === 'tool'
      ? Number(clamp(weaponCooldown, 0.45, 2.4).toFixed(2))
      : 0;

  // Transparent trade value derived directly from real material inputs + craftsmanship complexity.
  const matValue =
    (materialCost.wood ?? 0) * 1.5 +
    (materialCost.steel ?? 0) * 3.5 +
    (materialCost.stone ?? 0) * 1.5 +
    (materialCost.fiber ?? 0) * 2.0 +
    (materialCost.cloth ?? 0) * 5.0 +
    (materialCost.wool ?? 0) * 4.5;
  const tradeValueSilver = Math.max(
    8,
    Math.round(matValue + workSeconds * 2 + dyeDef.tradeValueBonus)
  );

  const styleParts = parts.map((p) => p.appearanceTag).join(' + ');
  const label = customLabel?.trim() || `${dyeDef.label} ${parts.map((p) => p.name).join(' / ')}`;

  return {
    valid: errors.length === 0,
    errors,
    category,
    parts,
    dye: chosenDye,
    stats: {
      weightKg,
      moveSpeedDelta,
      warmthC,
      heatResistanceC,
      durability: Math.max(20, Math.round(durability)),
      workSpeedMult,
      armorMitigation: clampedMitigation,
      weaponDamage: Math.max(0, Math.round(weaponDamage)),
      weaponRange: Number(Math.max(0, weaponRange).toFixed(2)),
      weaponAccuracy: clampedAccuracy,
      weaponCooldown: clampedCooldown,
      skillRequirement: { skill: primarySkill, minLevel: maxSkillReq },
      requiredTechs: Array.from(techs),
      workSeconds: Number(Math.max(1, workSeconds).toFixed(1)),
      tradeValueSilver,
      prideBonus: dyeDef.prideBonus,
      professionTags: Array.from(professionTags),
    },
    materialCost,
    tradeoffs,
    appearance: {
      label,
      dye: chosenDye,
      tintHex: dyeDef.tintHex,
      styleSummary: `${dyeDef.label} (${styleParts})`,
    },
  };
}

export function applyTuningToResolved(
  resolved: ResolvedModularDesign,
  tuning?: ModularTuningSliders
): ResolvedModularDesign {
  if (!tuning || !resolved.valid) return resolved;
  const reachSlider = clamp(Number.isFinite(tuning.reachSlider) ? tuning.reachSlider : 0, -1, 1);
  const handlingSlider = clamp(Number.isFinite(tuning.handlingSlider) ? tuning.handlingSlider : 0, -1, 1);
  if (reachSlider === 0 && handlingSlider === 0) return resolved;
  const stats = { ...resolved.stats };
  // Bannerlord physics trade-off: extended reach increases range/damage but adds weight/cooldown;
  // nimble handling improves accuracy/speed but trims raw impact/range.
  if (stats.weaponRange > 0) {
    stats.weaponRange = Number(Math.max(1, stats.weaponRange + reachSlider * 1.4 - handlingSlider * 0.4).toFixed(2));
  }
  if (stats.weaponDamage > 0) {
    stats.weaponDamage = Number(Math.max(1, stats.weaponDamage * (1 + reachSlider * 0.08 - handlingSlider * 0.05)).toFixed(2));
  }
  if (stats.weaponAccuracy > 0) {
    stats.weaponAccuracy = Number(clamp(stats.weaponAccuracy + handlingSlider * 0.05 - reachSlider * 0.02, 0.2, 0.99).toFixed(3));
  }
  if (stats.weaponCooldown > 0) {
    stats.weaponCooldown = Number(Math.max(0.25, stats.weaponCooldown * (1 - handlingSlider * 0.1 + reachSlider * 0.08)).toFixed(2));
  }
  stats.weightKg = Number(Math.max(0.4, stats.weightKg + reachSlider * 0.6 - handlingSlider * 0.35).toFixed(2));
  const tradeoffs = [...resolved.tradeoffs];
  if (reachSlider > 0.15) tradeoffs.push('Extended reach tuning (+range/impact, heavier swing)');
  else if (reachSlider < -0.15) tradeoffs.push('Compact reach tuning (-weight, tighter quarters)');
  if (handlingSlider > 0.15) tradeoffs.push('Nimble handling tuning (+accuracy/speed, lighter hit)');
  else if (handlingSlider < -0.15) tradeoffs.push('Heavy balance tuning (+impact, slower draw)');
  return { ...resolved, tuning: { reachSlider, handlingSlider }, stats, tradeoffs };
}

/**
 * Save an original modular design into the colony's persistent blueprint library.
 */
export function saveModularBlueprint(
  state: GameState,
  input: ModularBlueprintInput
): { ok: boolean; blueprint?: SavedModularBlueprint; errors?: string[] } {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 48) {
    return { ok: false, errors: ['Blueprint name must be 1–48 characters.'] };
  }
  const dye = input.dye ?? 'undyed';
  const baseResolved = resolveModularDesign(input.category, input.partIds, dye, name);
  if (!baseResolved.valid) {
    return { ok: false, errors: baseResolved.errors };
  }
  const resolved = applyTuningToResolved(baseResolved, input.tuning);

  const ledger = getModularCraftLedger(state);
  if (ledger.blueprints.some((b) => b.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, errors: [`A blueprint named "${name}" already exists.`] };
  }

  const id = `bp-${++ledger.blueprintSerial}`;
  const blueprint: SavedModularBlueprint = {
    id,
    name,
    category: input.category,
    partIds: [...input.partIds],
    dye,
    ...(resolved.tuning ? { tuning: resolved.tuning } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.authorId ? { authorId: input.authorId } : {}),
    ...(input.authorName ? { authorName: input.authorName } : {}),
    createdDay: Math.max(1, Math.floor(state.day)),
    resolved,
  };
  ledger.blueprints.push(blueprint);
  syncModularCraftToState(state, ledger);
  return { ok: true, blueprint };
}

export function listModularBlueprints(
  state: GameState,
  category?: ModularCategory
): SavedModularBlueprint[] {
  const all = getModularCraftLedger(state).blueprints;
  return category ? all.filter((b) => b.category === category) : [...all];
}

export function getModularBlueprint(
  state: GameState,
  blueprintId: string
): SavedModularBlueprint | undefined {
  return getModularCraftLedger(state).blueprints.find((b) => b.id === blueprintId);
}

export function deleteModularBlueprint(state: GameState, blueprintId: string): boolean {
  const ledger = getModularCraftLedger(state);
  const idx = ledger.blueprints.findIndex((b) => b.id === blueprintId);
  if (idx < 0) return false;
  ledger.blueprints.splice(idx, 1);
  return true;
}

/**
 * Compare two resolved modular blueprints transparently across weight, warmth, durability,
 * work-speed, combat/armor stats, skill requirement, and exact material cost differences.
 */
export function compareModularBlueprints(
  a: Pick<SavedModularBlueprint, 'name' | 'resolved'>,
  b: Pick<SavedModularBlueprint, 'name' | 'resolved'>
): BlueprintComparison {
  const sa = a.resolved.stats;
  const sb = b.resolved.stats;
  const allMats = new Set<MaterialKey>([
    ...(Object.keys(a.resolved.materialCost) as MaterialKey[]),
    ...(Object.keys(b.resolved.materialCost) as MaterialKey[]),
  ]);
  const materialDiff: Partial<Record<MaterialKey, number>> = {};
  for (const key of allMats) {
    const diff = (b.resolved.materialCost[key] ?? 0) - (a.resolved.materialCost[key] ?? 0);
    if (diff !== 0) materialDiff[key] = diff;
  }

  const weightDeltaKg = Number((sb.weightKg - sa.weightKg).toFixed(2));
  const moveSpeedDeltaDiff = Number((sb.moveSpeedDelta - sa.moveSpeedDelta).toFixed(3));
  const warmthDeltaC = sb.warmthC - sa.warmthC;
  const heatResistanceDeltaC = sb.heatResistanceC - sa.heatResistanceC;
  const durabilityDelta = sb.durability - sa.durability;
  const workSpeedMultDelta = Number((sb.workSpeedMult - sa.workSpeedMult).toFixed(2));
  const armorMitigationDelta = Number((sb.armorMitigation - sa.armorMitigation).toFixed(2));
  const weaponDamageDelta = sb.weaponDamage - sa.weaponDamage;
  const skillReqDelta = sb.skillRequirement.minLevel - sa.skillRequirement.minLevel;

  const summary: string[] = [];
  if (weightDeltaKg !== 0) summary.push(`Weight: ${weightDeltaKg > 0 ? '+' : ''}${weightDeltaKg} kg`);
  if (warmthDeltaC !== 0) summary.push(`Warmth: ${warmthDeltaC > 0 ? '+' : ''}${warmthDeltaC}°C`);
  if (heatResistanceDeltaC !== 0) summary.push(`Heat shield: ${heatResistanceDeltaC > 0 ? '+' : ''}${heatResistanceDeltaC}°C`);
  if (durabilityDelta !== 0) summary.push(`Durability: ${durabilityDelta > 0 ? '+' : ''}${durabilityDelta}`);
  if (workSpeedMultDelta !== 0) summary.push(`Work speed: ${workSpeedMultDelta > 0 ? '+' : ''}${Math.round(workSpeedMultDelta * 100)}%`);
  if (armorMitigationDelta !== 0) summary.push(`Armor: ${armorMitigationDelta > 0 ? '+' : ''}${Math.round(armorMitigationDelta * 100)}%`);
  if (weaponDamageDelta !== 0) summary.push(`Damage: ${weaponDamageDelta > 0 ? '+' : ''}${weaponDamageDelta}`);
  if (skillReqDelta !== 0) summary.push(`Skill req: ${skillReqDelta > 0 ? '+' : ''}${skillReqDelta}`);

  return {
    blueprintA: a.name,
    blueprintB: b.name,
    weightDeltaKg,
    moveSpeedDeltaDiff,
    warmthDeltaC,
    heatResistanceDeltaC,
    durabilityDelta,
    workSpeedMultDelta,
    armorMitigationDelta,
    weaponDamageDelta,
    skillReqDelta,
    materialDiff,
    summary,
  };
}

export function determineModularQuality(
  crafter: Pawn,
  resolved: ResolvedModularDesign
): ItemQuality {
  const { skill, minLevel } = resolved.stats.skillRequirement;
  const skillVal = crafter.skills[skill] ?? 0;
  const moodTerm = crafter.mood >= 72 ? 1.2 : crafter.mood < 40 ? -1.5 : 0;
  const restTerm = crafter.rest >= 65 ? 0.8 : crafter.rest < 35 ? -1.2 : 0;
  const margin = skillVal - minLevel + moodTerm + restTerm;
  if (skillVal >= minLevel + 5 && margin >= 6.5) return 'masterwork';
  if (skillVal >= minLevel + 3 && margin >= 3.5) return 'superior';
  if (margin >= 1.2) return 'fine';
  if (margin >= -1.2) return 'standard';
  return 'rough';
}

export interface CraftFeasibility {
  canCraft: boolean;
  missingMaterials: Partial<Record<MaterialKey, number>>;
  missingTechs: TechId[];
  belowSkillRecommendation: boolean;
  expectedQuality: ItemQuality;
  reason?: string;
}

/**
 * Inspect whether a crafter & colony currently have every real material and tech
 * required to craft a modular blueprint. Never mutates state.
 */
export function checkModularCraftFeasibility(
  state: GameState,
  blueprintOrDesign: SavedModularBlueprint | ResolvedModularDesign,
  crafter: Pawn
): CraftFeasibility {
  const resolved = 'resolved' in blueprintOrDesign ? blueprintOrDesign.resolved : blueprintOrDesign;
  const missingMaterials: Partial<Record<MaterialKey, number>> = {};
  const missingTechs: TechId[] = [];
  const expectedQuality = determineModularQuality(crafter, resolved);
  const { skill, minLevel } = resolved.stats.skillRequirement;
  const belowSkillRecommendation = (crafter.skills[skill] ?? 0) < minLevel;

  if (!resolved.valid) {
    return {
      canCraft: false,
      missingMaterials,
      missingTechs,
      belowSkillRecommendation,
      expectedQuality,
      reason: resolved.errors.join(' '),
    };
  }
  if (crafter.dead || crafter.downed || crafter.faction !== 'colony' || crafter.awayOnExpeditionId) {
    return {
      canCraft: false,
      missingMaterials,
      missingTechs,
      belowSkillRecommendation,
      expectedQuality,
      reason: 'Crafter is unavailable.',
    };
  }

  for (const tech of resolved.stats.requiredTechs) {
    if (!state.research.unlocked[tech]) {
      missingTechs.push(tech);
    }
  }
  for (const [mat, need] of Object.entries(resolved.materialCost) as [MaterialKey, number][]) {
    const have = getMaterialStock(state, mat);
    if (have < need) {
      missingMaterials[mat] = need - have;
    }
  }

  if (missingTechs.length > 0) {
    return {
      canCraft: false,
      missingMaterials,
      missingTechs,
      belowSkillRecommendation,
      expectedQuality,
      reason: `Requires research: ${missingTechs.join(', ')}.`,
    };
  }
  if (Object.keys(missingMaterials).length > 0) {
    const detail = Object.entries(missingMaterials)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');
    return {
      canCraft: false,
      missingMaterials,
      missingTechs,
      belowSkillRecommendation,
      expectedQuality,
      reason: `Insufficient materials: need ${detail}.`,
    };
  }

  return {
    canCraft: true,
    missingMaterials,
    missingTechs,
    belowSkillRecommendation,
    expectedQuality,
  };
}

/**
 * Execute an atomic modular craft from a saved blueprint ID or inline design.
 * Guarantees:
 * - Zero stock / partial stock -> fails with zero mutations.
 * - Zero double-billing -> duplicate `craftOrderId` is rejected idempotently.
 * - Zero duplication -> registers exactly one single-custody `TrackedItem` in `itemLineage.ts`.
 */
export function executeModularCraft(
  state: GameState,
  target: string | ModularBlueprintInput,
  crafter: Pawn,
  options?: {
    craftOrderId?: string;
    craftedFor?: Pawn;
    equipImmediately?: boolean;
    strictSkillGate?: boolean;
  }
): {
  ok: boolean;
  item?: TrackedItem;
  resolved?: ResolvedModularDesign;
  receipt?: CraftReceipt;
  reason?: string;
} {
  const ledger = getModularCraftLedger(state);

  // Anti-double-billing / idempotency guard.
  if (options?.craftOrderId && ledger.completedOrderIds.includes(options.craftOrderId)) {
    return {
      ok: false,
      reason: `Duplicate craft order "${options.craftOrderId}" already completed (zero double-billing).`,
    };
  }

  let blueprintId: string | undefined;
  let itemName: string;
  let resolved: ResolvedModularDesign;

  if (typeof target === 'string') {
    const saved = getModularBlueprint(state, target);
    if (!saved) {
      return { ok: false, reason: `Blueprint "${target}" not found.` };
    }
    blueprintId = saved.id;
    itemName = saved.name;
    resolved = saved.resolved;
  } else {
    itemName = target.name.trim() || `${target.category} design`;
    resolved = resolveModularDesign(target.category, target.partIds, target.dye ?? 'undyed', itemName);
  }

  const feasibility = checkModularCraftFeasibility(state, resolved, crafter);
  if (!feasibility.canCraft) {
    return { ok: false, resolved, reason: feasibility.reason };
  }
  if (options?.strictSkillGate && feasibility.belowSkillRecommendation) {
    const req = resolved.stats.skillRequirement;
    return {
      ok: false,
      resolved,
      reason: `Requires ${req.skill} level ${req.minLevel} (crafter has ${crafter.skills[req.skill] ?? 0}).`,
    };
  }

  // Final dry-run validation across every single material key before debiting anything.
  const costEntries = Object.entries(resolved.materialCost) as [MaterialKey, number][];
  for (const [mat, qty] of costEntries) {
    if (!debitModularMaterial(state, mat, qty, true)) {
      return { ok: false, resolved, reason: `Insufficient ${mat} at commit time.` };
    }
  }

  // Atomic commit: debit each material exactly once.
  const materialsRecord: Record<string, number> = {};
  for (const [mat, qty] of costEntries) {
    debitModularMaterial(state, mat, qty, false);
    materialsRecord[mat] = qty;
  }

  const quality = feasibility.expectedQuality;
  const qualityMult =
    quality === 'masterwork'
      ? 1.25
      : quality === 'superior'
        ? 1.15
        : quality === 'fine'
          ? 1.07
          : quality === 'rough'
            ? 0.85
            : 1;
  const maxCondition = Math.round(resolved.stats.durability * qualityMult);

  const components: ItemComponentSnapshot[] = resolved.parts.map((p) => ({
    slot: p.slot,
    partId: p.id,
    label: p.name,
  }));

  const initialHolder = options?.equipImmediately ? options.craftedFor ?? crafter : undefined;
  const item = registerCraftedItem(state, {
    category: resolved.category,
    baseKind: `modular_${resolved.category}`,
    name: itemName,
    blueprintId,
    makerId: crafter.id,
    makerName: crafter.name,
    craftedDay: state.day,
    quality,
    materialsUsed: materialsRecord,
    components,
    dye: resolved.dye,
    tintHex: resolved.appearance.tintHex,
    maxCondition,
    initialHolder,
    craftedFor: options?.craftedFor,
  });

  if (options?.craftOrderId) {
    ledger.completedOrderIds.push(options.craftOrderId);
    if (ledger.completedOrderIds.length > MAX_COMPLETED_ORDERS) {
      ledger.completedOrderIds.shift();
    }
  }

  const receipt: CraftReceipt = {
    id: `crf-${++ledger.receiptSerial}`,
    ...(options?.craftOrderId ? { orderId: options.craftOrderId } : {}),
    ...(blueprintId ? { blueprintId } : {}),
    itemId: item.id,
    day: Math.max(1, Math.floor(state.day)),
    crafterId: crafter.id,
    crafterName: crafter.name,
    quality,
    materialsDebited: { ...resolved.materialCost },
  };
  ledger.receipts.push(receipt);
  if (ledger.receipts.length > MAX_RECEIPTS) {
    ledger.receipts.shift();
  }
  syncModularCraftToState(state, ledger);

  return { ok: true, item, resolved, receipt };
}

const WEAPON_DEFAULT_PARTS: Partial<Record<WeaponType, { parts: string[]; counterweight: string; origin: string }>> = {
  club: {
    parts: ['hardwood_stock', 'forged_steel_blade', 'wrapped_cloth_grip'],
    counterweight: 'Ashwood pommel',
    origin: 'Seasoned Frontier Hardwood',
  },
  knife: {
    parts: ['hardwood_stock', 'forged_steel_blade', 'wrapped_cloth_grip'],
    counterweight: 'Steel tang counterweight',
    origin: 'Folded Frontier Steel',
  },
  bow: {
    parts: ['hardwood_stock', 'heavy_recurve_limb', 'wrapped_cloth_grip'],
    counterweight: 'Rawhide limb stabilizer',
    origin: 'Laminated Recurve Timber',
  },
  pistol: {
    parts: ['steel_receiver', 'compact_carbine_barrel', 'wrapped_cloth_grip'],
    counterweight: 'Balanced grip counterweight',
    origin: 'Machined Colony Steel',
  },
  rifle: {
    parts: ['steel_receiver', 'long_rifled_barrel', 'precision_iron_sight'],
    counterweight: 'Weighted walnut buttplate',
    origin: 'Rifled Colony Steel',
  },
  smg: {
    parts: ['light_alloy_frame', 'compact_carbine_barrel', 'precision_iron_sight'],
    counterweight: 'Recoil-damped bolt weight',
    origin: 'Tempered Alloy & Steel',
  },
  charge_rifle: {
    parts: ['light_alloy_frame', 'long_rifled_barrel', 'precision_iron_sight'],
    counterweight: 'Capacitor counterbalance',
    origin: 'Composite Charge Alloy',
  },
};

/**
 * Build a 4-slot modular component snapshot (Frame/Stock + Edge/Barrel + Grip/Sight + Counterweight)
 * for any colony weapon type so forged weapons carry rich modular lineage without double-billing.
 */
export function buildWeaponModularComponents(
  state: GameState,
  weapon: WeaponType,
  blueprintId?: string
): { components: ItemComponentSnapshot[]; materialOrigin: string; blueprintId?: string } {
  if (blueprintId) {
    const bp = getModularBlueprint(state, blueprintId);
    if (bp) {
      return {
        components: [
          ...bp.resolved.parts.map((p) => ({ slot: p.slot, partId: p.id, label: p.name })),
          {
            slot: 'counterweight',
            partId: 'tuned_balance',
            label: bp.tuning
              ? `Tuned Balance (R${bp.tuning.reachSlider >= 0 ? '+' : ''}${bp.tuning.reachSlider.toFixed(1)}/H${bp.tuning.handlingSlider >= 0 ? '+' : ''}${bp.tuning.handlingSlider.toFixed(1)})`
              : 'Balanced Counterweight',
          },
        ],
        materialOrigin: `${bp.name} (${bp.resolved.appearance.styleSummary})`,
        blueprintId: bp.id,
      };
    }
  }
  const preset = WEAPON_DEFAULT_PARTS[weapon] ?? WEAPON_DEFAULT_PARTS.knife!;
  const components: ItemComponentSnapshot[] = [];
  for (const partId of preset.parts) {
    const def = MODULAR_COMPONENTS[partId];
    if (def) {
      components.push({ slot: def.slot, partId: def.id, label: def.name });
    }
  }
  components.push({
    slot: 'counterweight',
    partId: `cw_${weapon}`,
    label: preset.counterweight,
  });
  return { components, materialOrigin: preset.origin };
}

export function listUnlockedSalvageParts(state: GameState): string[] {
  return [...getModularCraftLedger(state).unlockedParts];
}

/**
 * Smelt captured raider gear to recover scrap steel/wood AND reverse-engineer
 * exotic component blueprints into the colony's Clan Blueprint library.
 */
export function salvageGearForBlueprint(
  state: GameState,
  crafter: Pawn,
  salvage: {
    name: string;
    category: ModularCategory;
    baseWeapon?: WeaponType;
    factionOrigin?: string;
    partIds?: string[];
    saveClanBlueprint?: boolean;
  }
): {
  ok: boolean;
  scrapRecovered: { steel: number; wood: number };
  unlockedPartIds: string[];
  blueprint?: SavedModularBlueprint;
  reason?: string;
} {
  if (crafter.dead || crafter.downed || crafter.faction !== 'colony') {
    return {
      ok: false,
      scrapRecovered: { steel: 0, wood: 0 },
      unlockedPartIds: [],
      reason: 'Crafter is unavailable for salvage.',
    };
  }
  const ledger = getModularCraftLedger(state);
  const preset = salvage.baseWeapon ? WEAPON_DEFAULT_PARTS[salvage.baseWeapon] : undefined;
  const candidateParts = (
    salvage.partIds?.length
      ? salvage.partIds
      : preset?.parts ?? ['steel_receiver', 'forged_steel_blade', 'precision_iron_sight']
  ).filter((id) => Boolean(MODULAR_COMPONENTS[id]));

  const unlockedPartIds: string[] = [];
  for (const partId of candidateParts) {
    if (!ledger.unlockedParts.includes(partId)) {
      ledger.unlockedParts.push(partId);
      unlockedPartIds.push(partId);
    }
  }

  const skillFactor = 1 + Math.min(0.6, (crafter.skills.construction ?? 0) * 0.05);
  const steelScrap = Math.max(2, Math.round(4 * skillFactor));
  const woodScrap = Math.max(1, Math.round(2 * skillFactor));
  state.resources.steel = stockInt(state.resources.steel) + steelScrap;
  state.resources.wood = stockInt(state.resources.wood) + woodScrap;

  let blueprint: SavedModularBlueprint | undefined;
  if (salvage.saveClanBlueprint !== false && candidateParts.length >= 2) {
    const originTag = salvage.factionOrigin ? `${salvage.factionOrigin} ` : 'Salvaged ';
    const bpName = `${originTag}${salvage.name}`.trim().slice(0, 46);
    const existing = ledger.blueprints.find((b) => b.name.toLowerCase() === bpName.toLowerCase());
    if (existing) {
      blueprint = existing;
    } else {
      const saved = saveModularBlueprint(state, {
        name: bpName,
        category: salvage.category,
        partIds: candidateParts,
        dye: 'charcoal',
        notes: `Reverse-engineered by ${crafter.name} on Day ${state.day}`,
        authorId: crafter.id,
        authorName: crafter.name,
      });
      if (saved.ok) blueprint = saved.blueprint;
    }
  }

  syncModularCraftToState(state, ledger);
  return {
    ok: true,
    scrapRecovered: { steel: steelScrap, wood: woodScrap },
    unlockedPartIds,
    blueprint,
  };
}

/**
 * Neighboring settlement posts a Bannerlord-style Commission Order for a
 * quality-certified weapon/armor piece in exchange for silver + faction goodwill.
 */
export function createFactionCommission(
  state: GameState,
  spec: {
    factionId: string;
    factionName: string;
    title: string;
    category?: ModularCategory;
    weaponType?: WeaponType;
    minQualityTier?: RimQualityTier;
    rewardSilver?: number;
    rewardGoodwill?: number;
    durationDays?: number;
  }
): FactionCommissionOrder {
  const ledger = getModularCraftLedger(state);
  const minQualityTier: RimQualityTier = spec.minQualityTier ?? 'good';
  const tierIdx = RIM_QUALITY_TIERS.indexOf(minQualityTier);
  const defaultSilver = 45 + Math.max(0, tierIdx) * 35;
  const createdDay = Math.max(1, Math.floor(state.day));
  const order: FactionCommissionOrder = {
    id: `com-${++ledger.receiptSerial}`,
    factionId: spec.factionId,
    factionName: spec.factionName,
    title: spec.title.trim() || `${spec.factionName} Forge Commission`,
    category: spec.category ?? 'weapon',
    ...(spec.weaponType ? { weaponType: spec.weaponType } : {}),
    minQualityTier,
    rewardSilver: Math.max(15, Math.floor(spec.rewardSilver ?? defaultSilver)),
    rewardGoodwill: Math.max(2, Math.floor(spec.rewardGoodwill ?? 8 + Math.max(0, tierIdx - 2) * 3)),
    createdDay,
    expiresDay: createdDay + Math.max(3, Math.floor(spec.durationDays ?? 10)),
    status: 'open',
  };
  ledger.commissions.push(order);
  if (ledger.commissions.length > 12) {
    ledger.commissions.splice(0, ledger.commissions.length - 12);
  }
  syncModularCraftToState(state, ledger);
  return order;
}

export function listFactionCommissions(
  state: GameState,
  onlyOpen = false
): FactionCommissionOrder[] {
  const ledger = getModularCraftLedger(state);
  for (const c of ledger.commissions) {
    if (c.status === 'open' && state.day > c.expiresDay) {
      c.status = 'expired';
    }
  }
  return onlyOpen
    ? ledger.commissions.filter((c) => c.status === 'open')
    : [...ledger.commissions];
}

export function fulfillFactionCommission(
  state: GameState,
  commissionId: string,
  itemId: string
): { ok: boolean; silverEarned: number; goodwillEarned: number; reason?: string } {
  const ledger = getModularCraftLedger(state);
  const commission = ledger.commissions.find((c) => c.id === commissionId);
  if (!commission) {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: 'Commission not found.' };
  }
  if (commission.status !== 'open') {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: `Commission is already ${commission.status}.` };
  }
  if (state.day > commission.expiresDay) {
    commission.status = 'expired';
    syncModularCraftToState(state, ledger);
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: 'Commission expired.' };
  }

  const item = getTrackedItem(state, itemId);
  if (!item) {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: 'Crafted item not found.' };
  }
  if (item.category !== commission.category) {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: `Commission requires a ${commission.category}.` };
  }
  if (item.custody.location === 'grave' || item.custody.location === 'lost' || item.custody.location === 'salvaged') {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: 'Item is no longer available for delivery.' };
  }
  if (commission.weaponType && item.baseKind !== commission.weaponType && item.baseKind !== `modular_${commission.category}`) {
    return { ok: false, silverEarned: 0, goodwillEarned: 0, reason: `Commission specifically requests ${commission.weaponType}.` };
  }

  const itemTier = item.qualityTier ?? legacyToRimQuality(item.quality);
  const itemIdx = RIM_QUALITY_TIERS.indexOf(itemTier);
  const reqIdx = RIM_QUALITY_TIERS.indexOf(commission.minQualityTier);
  if (itemIdx < reqIdx) {
    return {
      ok: false,
      silverEarned: 0,
      goodwillEarned: 0,
      reason: `Commission requires at least ${commission.minQualityTier} quality (item is ${itemTier}).`,
    };
  }

  // Quality bonus if item exceeds requested quality tier!
  const excessTiers = Math.max(0, itemIdx - reqIdx);
  const silverEarned = commission.rewardSilver + excessTiers * 25;
  const goodwillEarned = commission.rewardGoodwill + excessTiers * 3;

  // Transfer/archive physical item so it cannot be re-submitted or duplicated.
  archiveTrackedItem(state, item.id, 'salvaged', `Delivered to ${commission.factionName} (${commission.title})`, state.day);
  if (commission.weaponType && (state.weaponStash?.[commission.weaponType] ?? 0) > 0) {
    state.weaponStash![commission.weaponType] = Math.max(0, (state.weaponStash![commission.weaponType] ?? 0) - 1);
  }
  state.resources.silver = stockInt(state.resources.silver) + silverEarned;
  if (Array.isArray(state.factions)) {
    const fac = state.factions.find((f) => f.id === commission.factionId || f.name === commission.factionName);
    if (fac) {
      fac.goodwill = clamp((fac.goodwill ?? 0) + goodwillEarned, -100, 100);
    }
  }

  commission.status = 'fulfilled';
  commission.fulfilledItemId = item.id;
  syncModularCraftToState(state, ledger);
  return { ok: true, silverEarned, goodwillEarned };
}

/**
 * Compact JSON serialization safe for save/reload.
 * Re-resolves blueprint stats deterministically on load to keep saves compact & forward-compatible.
 */
export function serializeModularCraftState(state: GameState): string {
  const ledger = getModularCraftLedger(state);
  return JSON.stringify(buildCompactModularSnapshot(ledger));
}

export function deserializeModularCraftState(raw: unknown): ModularCraftLedger {
  const empty = createModularCraftLedger();
  if (typeof raw === 'string') {
    try {
      return deserializeModularCraftState(JSON.parse(raw));
    } catch {
      return empty;
    }
  }
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return empty;

  const wool = stockInt(Number(obj.w ?? 0));
  const dyesRaw = (obj.d ?? {}) as Record<string, unknown>;
  const dyes: Record<Exclude<DyePigment, 'undyed'>, number> = {
    ochre: stockInt(Number(dyesRaw.ochre ?? 0)),
    indigo: stockInt(Number(dyesRaw.indigo ?? 0)),
    crimson: stockInt(Number(dyesRaw.crimson ?? 0)),
    sage: stockInt(Number(dyesRaw.sage ?? 0)),
    charcoal: stockInt(Number(dyesRaw.charcoal ?? 0)),
  };

  const blueprints: SavedModularBlueprint[] = [];
  const seenBp = new Set<string>();
  if (Array.isArray(obj.bp)) {
    for (const rawBp of obj.bp) {
      if (!rawBp || typeof rawBp !== 'object') continue;
      const b = rawBp as Record<string, unknown>;
      const id = typeof b.id === 'string' && b.id ? b.id : '';
      const name = typeof b.n === 'string' && b.n.trim() ? b.n.trim() : '';
      const category = b.c as ModularCategory;
      const partIds = Array.isArray(b.p) ? b.p.filter((x): x is string => typeof x === 'string') : [];
      const dye: DyePigment = isValidDye(b.dye) ? b.dye : 'undyed';
      if (!id || seenBp.has(id) || !name || !['weapon', 'armor', 'garment', 'tool'].includes(category)) {
        continue;
      }
      const tuningRaw = b.tn as Partial<ModularTuningSliders> | undefined;
      const tuning =
        tuningRaw && typeof tuningRaw === 'object'
          ? {
              reachSlider: clamp(Number(tuningRaw.reachSlider ?? 0), -1, 1),
              handlingSlider: clamp(Number(tuningRaw.handlingSlider ?? 0), -1, 1),
            }
          : undefined;
      const baseResolved = resolveModularDesign(category, partIds, dye, name);
      if (!baseResolved.valid) continue;
      const resolved = applyTuningToResolved(baseResolved, tuning);
      seenBp.add(id);
      blueprints.push({
        id,
        name,
        category,
        partIds,
        dye,
        ...(resolved.tuning ? { tuning: resolved.tuning } : {}),
        ...(typeof b.nt === 'string' && b.nt ? { notes: b.nt } : {}),
        ...(typeof b.aId === 'string' && b.aId ? { authorId: b.aId } : {}),
        ...(typeof b.aNm === 'string' && b.aNm ? { authorName: b.aNm } : {}),
        createdDay: Math.max(1, Math.floor(Number(b.day ?? 1))),
        resolved,
      });
    }
  }

  const completedOrderIds = Array.isArray(obj.ord)
    ? Array.from(new Set(obj.ord.filter((x): x is string => typeof x === 'string' && x.length > 0))).slice(
        -MAX_COMPLETED_ORDERS
      )
    : [];

  const receipts: CraftReceipt[] = Array.isArray(obj.rec)
    ? obj.rec
        .filter((r): r is CraftReceipt => Boolean(r && typeof r === 'object' && typeof (r as CraftReceipt).id === 'string'))
        .slice(-MAX_RECEIPTS)
    : [];

  const unlockedParts = Array.isArray(obj.up)
    ? Array.from(new Set(obj.up.filter((x): x is string => typeof x === 'string' && Boolean(MODULAR_COMPONENTS[x])))).slice(-32)
    : [];

  const commissions: FactionCommissionOrder[] = Array.isArray(obj.com)
    ? obj.com
        .filter((c): c is FactionCommissionOrder => Boolean(c && typeof c === 'object' && typeof (c as FactionCommissionOrder).id === 'string'))
        .slice(-12)
        .map((c) => ({ ...c }))
    : [];

  return {
    version: 1,
    blueprintSerial: Math.max(stockInt(Number(obj.bs ?? 0)), blueprints.length),
    receiptSerial: Math.max(stockInt(Number(obj.rs ?? 0)), receipts.length),
    wool,
    dyes,
    blueprints,
    completedOrderIds,
    receipts,
    unlockedParts,
    commissions,
  };
}

export function restoreModularCraftState(state: GameState, raw: unknown): ModularCraftLedger {
  const restored = deserializeModularCraftState(raw);
  stateModularCraftLedgers.set(state, restored);
  syncModularCraftToState(state, restored);
  return restored;
}
