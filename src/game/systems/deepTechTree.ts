/**
 * Deep 22-Node Multi-Era Technology Tree (Wave 30 Standalone Core Module).
 *
 * Pure, deterministic, save-compact civilization progression spanning six eras:
 * Frontier -> Masonry -> Industrial -> Mechanized -> Cybernetic -> Orbital.
 *
 * Ready to wire directly into engine.ts, AI research directors, and Tech Tree UI.
 */

export type TechEra =
  | 'frontier'
  | 'masonry'
  | 'industrial'
  | 'mechanized'
  | 'cybernetic'
  | 'orbital';

export type DeepTechId =
  // Era 1: Frontier
  | 'primitive_smithing'
  | 'horse_taming'
  | 'river_fishing'
  | 'wood_prosthetics'
  // Era 2: Masonry
  | 'stonecutting'
  | 'grand_architecture'
  | 'sacred_doctrines'
  // Era 3: Industrial
  | 'electricity'
  | 'geothermal_power'
  | 'armory'
  | 'medicine_craft'
  | 'steel_prosthetics'
  | 'sailing_wagons'
  // Era 4: Mechanized
  | 'precision_turrets'
  | 'mechanized_farming'
  | 'deep_drilling'
  | 'fabrication'
  // Era 5: Cybernetic / Biotech
  | 'bionic_surgery'
  | 'biotech_gestation'
  | 'neural_ai_chips'
  // Era 6: Orbital
  | 'transport_pods'
  | 'starship';

export type DeepTechCategory =
  | 'economy'
  | 'defense'
  | 'medical'
  | 'infrastructure'
  | 'culture'
  | 'biotech'
  | 'orbital';

export interface DeepTechNode {
  readonly id: DeepTechId;
  readonly name: string;
  readonly era: TechEra;
  readonly cost: number;
  readonly prerequisites: readonly DeepTechId[];
  readonly unlocks: readonly string[];
  readonly description: string;
  readonly category: DeepTechCategory;
  readonly color: string;
}

export interface TechEraMeta {
  readonly id: TechEra;
  readonly index: number;
  readonly label: string;
  readonly color: string;
  readonly summary: string;
}

/** Accepts a Set, array/iterable of tech IDs, or a Record<string, boolean> map like GameState.research.unlocked. */
export type UnlockedTechInput =
  | Iterable<string>
  | Readonly<Record<string, boolean | undefined>>;

export interface EraProgressEntry {
  era: TechEra;
  label: string;
  unlockedCount: number;
  totalCount: number;
  completionRatio: number;
  unlockedIds: DeepTechId[];
  remainingIds: DeepTechId[];
  completed: boolean;
}

export interface EraProgressSummary {
  currentEra: TechEra;
  currentEraLabel: string;
  totalUnlocked: number;
  totalTechs: number;
  overallCompletionRatio: number;
  byEra: Record<TechEra, EraProgressEntry>;
  eras: EraProgressEntry[];
  nextEra: TechEra | null;
}

export type CivilizationResearchFocus =
  | 'balanced'
  | 'military'
  | 'medical'
  | 'economy'
  | 'biotech'
  | 'orbital'
  | 'culture';

export interface TechRecommendationContext {
  day?: number;
  population?: number;
  hasMissingLimbs?: boolean;
  hasProstheticsOnly?: boolean;
  injuredCount?: number;
  recentRaidThreat?: number;
  powerDeficitW?: number;
  foodDaysReserve?: number;
  steelStock?: number;
  silverStock?: number;
  wantsReligion?: boolean;
  wantsStarship?: boolean;
  preferredFocus?: CivilizationResearchFocus;
}

export interface TechRecommendation {
  tech: DeepTechNode;
  score: number;
  reason: string;
  alternatives: Array<{ id: DeepTechId; score: number }>;
}

export interface CompactDeepTechSave {
  u: DeepTechId[];
  a?: DeepTechId | null;
  p?: Partial<Record<DeepTechId, number>>;
}

export const TECH_ERAS: readonly TechEra[] = [
  'frontier',
  'masonry',
  'industrial',
  'mechanized',
  'cybernetic',
  'orbital',
] as const;

export const TECH_ERA_META: Readonly<Record<TechEra, TechEraMeta>> = {
  frontier: {
    id: 'frontier',
    index: 0,
    label: 'Frontier Age',
    color: '#d97706',
    summary: 'Timber crafts, primitive forging, livestock taming, river fishing, and wooden prosthetics.',
  },
  masonry: {
    id: 'masonry',
    index: 1,
    label: 'Masonry Age',
    color: '#94a3b8',
    summary: 'Cut-stone estates, river bridges, royal quarters, and sacred ideoligion temples.',
  },
  industrial: {
    id: 'industrial',
    index: 2,
    label: 'Industrial Age',
    color: '#eab308',
    summary: 'Electrified power grids, geothermal vents, firearms, hospital medicine, steel prosthetics, and trade vessels.',
  },
  mechanized: {
    id: 'mechanized',
    index: 3,
    label: 'Mechanized Age',
    color: '#38bdf8',
    summary: 'Automated turrets, mechanized harvesters, deep-crust drills, and precision fabrication.',
  },
  cybernetic: {
    id: 'cybernetic',
    index: 4,
    label: 'Cybernetic & Biotech Age',
    color: '#a855f7',
    summary: 'Superhuman bionic surgery, biotech mech gestation vats, and neural AI singularity implants.',
  },
  orbital: {
    id: 'orbital',
    index: 5,
    label: 'Orbital Age',
    color: '#22d3ee',
    summary: 'Drop-pod logistics and modular starship construction to escape the frontier world.',
  },
};

export const DEEP_TECH_TREE: readonly DeepTechNode[] = [
  // ── ERA 1: FRONTIER (4 nodes) ──────────────────────────────────────────────
  {
    id: 'primitive_smithing',
    name: 'Primitive Smithing',
    era: 'frontier',
    cost: 90,
    prerequisites: [],
    unlocks: ['Smithy Forge', 'Iron Blades & Spears', 'Forged Hand Tools', 'Steel Spike Traps'],
    description: 'Heat and hammer raw ore over charcoal forges to equip settlers with sturdy iron tools and weapons.',
    category: 'economy',
    color: '#d97706',
  },
  {
    id: 'horse_taming',
    name: 'Horse Taming & Ranching',
    era: 'frontier',
    cost: 105,
    prerequisites: [],
    unlocks: ['Horse Corral', 'Pack Saddles', 'Mounted Patrols', 'Livestock Breeding Pens'],
    description: 'Domesticate wild frontier horses for fast scouting, heavy hauling, and sustainable ranch herds.',
    category: 'economy',
    color: '#b45309',
  },
  {
    id: 'river_fishing',
    name: 'River Fishing & Smokehouse',
    era: 'frontier',
    cost: 95,
    prerequisites: [],
    unlocks: ['Timber Fishing Pier', 'Woven Fish Traps', 'Smoked Fish Rations', 'Riverbank Netting'],
    description: 'Harvest steady protein from streams and rivers while smoking catches for harsh winter months.',
    category: 'economy',
    color: '#0ea5e9',
  },
  {
    id: 'wood_prosthetics',
    name: 'Wood Prosthetics',
    era: 'frontier',
    cost: 110,
    prerequisites: ['primitive_smithing'],
    unlocks: ['Wooden Peg Leg', 'Wooden Hook Hand', 'Field Splints & Amputation Kit'],
    description: 'Carve fitted hardwood peg legs and hook hands so maimed colonists can walk and work again.',
    category: 'medical',
    color: '#f97316',
  },

  // ── ERA 2: MASONRY (3 nodes) ───────────────────────────────────────────────
  {
    id: 'stonecutting',
    name: 'Stone Masonry & Quarrying',
    era: 'masonry',
    cost: 130,
    prerequisites: ['primitive_smithing'],
    unlocks: ['Stonecutter Table', 'Reinforced Stone Walls', 'Flagstone Floors', 'Fireproof Estates'],
    description: 'Dress quarried boulders into fireproof masonry blocks, fortified perimeters, and durable estates.',
    category: 'infrastructure',
    color: '#94a3b8',
  },
  {
    id: 'grand_architecture',
    name: 'Grand Architecture & Bridges',
    era: 'masonry',
    cost: 185,
    prerequisites: ['stonecutting'],
    unlocks: ['7x7 & 9x7 Grand Estates', 'Royal Beds', 'Stone & Timber Bridges', 'Civic Town Hall'],
    description: 'Span wide rivers with arched bridges and raise spacious 7x7 and 9x7 manor estates with royal quarters.',
    category: 'infrastructure',
    color: '#cbd5e1',
  },
  {
    id: 'sacred_doctrines',
    name: 'Sacred Doctrines & Temples',
    era: 'masonry',
    cost: 155,
    prerequisites: ['stonecutting'],
    unlocks: ['Ideoligion Altar', 'Sanctuary Temple', 'Moral Guide Sermons', 'Prophecy Vigil Rites'],
    description: 'Codify colony beliefs into formal temples, communal rituals, and spiritual leadership roles.',
    category: 'culture',
    color: '#c084fc',
  },

  // ── ERA 3: INDUSTRIAL (6 nodes) ────────────────────────────────────────────
  {
    id: 'electricity',
    name: 'Electricity & Power Grid',
    era: 'industrial',
    cost: 170,
    prerequisites: ['stonecutting'],
    unlocks: ['Solar Panel', 'Battery Bank', 'Wind Turbine', 'Wood & Chemfuel Generators', 'Electric Appliances'],
    description: 'Generate, store, and distribute electrical current across colony workshops, lamps, and freezers.',
    category: 'infrastructure',
    color: '#eab308',
  },
  {
    id: 'geothermal_power',
    name: 'Geothermal Power',
    era: 'industrial',
    cost: 245,
    prerequisites: ['electricity'],
    unlocks: ['Geothermal Generator', 'Steam Geyser Tap', 'Industrial Power Switch'],
    description: 'Tap pressurized subsurface steam geysers for uninterrupted, weather-proof baseload power.',
    category: 'infrastructure',
    color: '#f59e0b',
  },
  {
    id: 'armory',
    name: 'Composite Armory',
    era: 'industrial',
    cost: 215,
    prerequisites: ['electricity', 'primitive_smithing'],
    unlocks: ['Machining Bench', 'Composite Vest', 'Flak Helmet', 'Heavy SMG', 'Arc-Rail Carbine'],
    description: 'Machine rifled firearms, layered ballistic vests, and flak helmets to repel heavy raids.',
    category: 'defense',
    color: '#ef4444',
  },
  {
    id: 'medicine_craft',
    name: 'Clinical Medicine & Triage',
    era: 'industrial',
    cost: 180,
    prerequisites: ['wood_prosthetics', 'stonecutting'],
    unlocks: ['Hospital Bed', 'Drug Lab', 'Industrial Medicine Synthesis', 'Antiseptic Triage'],
    description: 'Establish sterile hospital wards and synthesize refined medicines to accelerate multi-day recovery.',
    category: 'medical',
    color: '#f43f5e',
  },
  {
    id: 'steel_prosthetics',
    name: 'Steel Prosthetics Machining',
    era: 'industrial',
    cost: 250,
    prerequisites: ['medicine_craft', 'electricity'],
    unlocks: ['Steel Prosthetic Leg', 'Steel Prosthetic Arm', 'Vitals Monitor', 'Mechanical Joint Surgery'],
    description: 'Fabricate articulated steel limbs and bedside vitals monitors that restore near-natural mobility and dexterity.',
    category: 'medical',
    color: '#fb7185',
  },
  {
    id: 'sailing_wagons',
    name: 'Sailing Vessels & Trade Wagons',
    era: 'industrial',
    cost: 195,
    prerequisites: ['horse_taming', 'river_fishing', 'stonecutting'],
    unlocks: ['River Sailboats', 'Heavy Freight Wagons', 'Long-Range Trade Caravans', 'Timber Harbor Dock'],
    description: 'Build rigged river craft and iron-rimmed cargo wagons to multiply trade volume and regional reach.',
    category: 'economy',
    color: '#14b8a6',
  },

  // ── ERA 4: MECHANIZED (4 nodes) ────────────────────────────────────────────
  {
    id: 'precision_turrets',
    name: 'Precision Turrets & Artillery',
    era: 'mechanized',
    cost: 290,
    prerequisites: ['electricity', 'armory'],
    unlocks: ['Optical Auto-Turret', 'Mortar Battery', 'Automated Perimeter Fire Control'],
    description: 'Deploy optically tracked sentry turrets and indirect mortar batteries along fortified approaches.',
    category: 'defense',
    color: '#38bdf8',
  },
  {
    id: 'mechanized_farming',
    name: 'Mechanized Farming & Agri-Bots',
    era: 'mechanized',
    cost: 300,
    prerequisites: ['electricity', 'sailing_wagons'],
    unlocks: ['Auto-Irrigator Rig', 'Agri-Harvester Bots', 'Hydroponics Sun Lamps', 'Automated Grain Silos'],
    description: 'Automate irrigation, indoor sun-lamp cultivation, and crop harvesting to feed thriving frontier towns.',
    category: 'economy',
    color: '#22c55e',
  },
  {
    id: 'deep_drilling',
    name: 'Deep Crust Drilling',
    era: 'mechanized',
    cost: 320,
    prerequisites: ['geothermal_power', 'stonecutting'],
    unlocks: ['Deep Core Drill', 'Electric Smelter', 'Subsurface Vein Scanner'],
    description: 'Bore deep beneath exhausted surface hills to pull endless steel ore and stone from bedrock veins.',
    category: 'economy',
    color: '#64748b',
  },
  {
    id: 'fabrication',
    name: 'Precision Fabrication',
    era: 'mechanized',
    cost: 380,
    prerequisites: ['deep_drilling', 'armory'],
    unlocks: ['Fabrication Bench', 'Component Micro-Assembly', 'Multi-Analyzer Link', 'High-Tolerance Alloys'],
    description: 'Manufacture complex industrial components, micro-actuators, and aerospace alloys in-house.',
    category: 'infrastructure',
    color: '#0284c7',
  },

  // ── ERA 5: CYBERNETIC / BIOTECH (3 nodes) ──────────────────────────────────
  {
    id: 'bionic_surgery',
    name: 'Bionic Surgery & Augments',
    era: 'cybernetic',
    cost: 460,
    prerequisites: ['fabrication', 'steel_prosthetics'],
    unlocks: ['Bionic Leg (125%)', 'Bionic Arm (125%)', 'Bionic Eye (125%)', 'Cybernetic Operating Suite'],
    description: 'Engineer myomer-driven bionic legs, arms, and optical sensors that surpass natural human biology.',
    category: 'biotech',
    color: '#a855f7',
  },
  {
    id: 'biotech_gestation',
    name: 'Biotech Gestation & Mechs',
    era: 'cybernetic',
    cost: 490,
    prerequisites: ['fabrication', 'mechanized_farming', 'medicine_craft'],
    unlocks: ['Agrihand Mech', 'Lifter Mech', 'Constructoid Mech', 'Gene Growth Vats'],
    description: 'Gestate specialized worker mechanoids and stabilize cellular growth vats for industrial-scale labor.',
    category: 'biotech',
    color: '#8b5cf6',
  },
  {
    id: 'neural_ai_chips',
    name: 'Neural AI Chips & Singularity Core',
    era: 'cybernetic',
    cost: 560,
    prerequisites: ['bionic_surgery', 'biotech_gestation'],
    unlocks: ['Neural AI Chip (+30% Research)', 'Singularity Core', 'Data-Communion Interface'],
    description: 'Link colonist neocortices to compact co-processor chips and a colony-wide AI singularity core.',
    category: 'biotech',
    color: '#d946ef',
  },

  // ── ERA 6: ORBITAL (2 nodes) ───────────────────────────────────────────────
  {
    id: 'transport_pods',
    name: 'Orbital Transport Pods',
    era: 'orbital',
    cost: 520,
    prerequisites: ['fabrication', 'precision_turrets'],
    unlocks: ['Drop Pod Launcher', 'Chem-Boosted Cargo Pods', 'Rapid Expedition Deployment'],
    description: 'Launch sub-orbital ballistic capsules carrying relief supplies, trade cargo, or strike teams across the map.',
    category: 'orbital',
    color: '#06b6d4',
  },
  {
    id: 'starship',
    name: 'Orbital Launch Drive',
    era: 'orbital',
    cost: 650,
    prerequisites: ['transport_pods', 'neural_ai_chips'],
    unlocks: ['Ship Reactor', 'Structural Hull Beams', 'Thruster Engines', 'AI Sensor Core', 'Cryptosleep Caskets'],
    description: 'Assemble a full modular orbital starship capable of carrying the colony beyond the rim world.',
    category: 'orbital',
    color: '#22d3ee',
  },
] as const;

export const DEEP_TECH_BY_ID: Readonly<Record<DeepTechId, DeepTechNode>> = Object.freeze(
  DEEP_TECH_TREE.reduce(
    (acc, node) => {
      acc[node.id] = node;
      return acc;
    },
    {} as Record<DeepTechId, DeepTechNode>
  )
);

const VALID_TECH_IDS: ReadonlySet<string> = new Set(DEEP_TECH_TREE.map((node) => node.id));

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function isDeepTechId(id: string): id is DeepTechId {
  return VALID_TECH_IDS.has(id);
}

export function getTechEraIndex(era: TechEra): number {
  return TECH_ERA_META[era].index;
}

/** Normalizes any array, Set, Iterable, or boolean Record into a clean Set of unlocked DeepTechIds. */
export function normalizeUnlockedTechs(unlockedIds: UnlockedTechInput | null | undefined): Set<DeepTechId> {
  const result = new Set<DeepTechId>();
  if (!unlockedIds) return result;
  if (typeof (unlockedIds as Iterable<string>)[Symbol.iterator] === 'function') {
    for (const raw of unlockedIds as Iterable<string>) {
      if (typeof raw === 'string' && isDeepTechId(raw)) {
        result.add(raw);
      }
    }
    return result;
  }
  const record = unlockedIds as Readonly<Record<string, boolean | undefined>>;
  for (const key of Object.keys(record)) {
    if (record[key] === true && isDeepTechId(key)) {
      result.add(key);
    }
  }
  return result;
}

export function getTechNode(id: string): DeepTechNode | undefined {
  if (!isDeepTechId(id)) return undefined;
  return DEEP_TECH_BY_ID[id];
}

export function canResearchTech(id: string, unlockedIds: UnlockedTechInput): boolean {
  const node = getTechNode(id);
  if (!node) return false;
  const unlocked = normalizeUnlockedTechs(unlockedIds);
  if (unlocked.has(node.id)) return false;
  for (const prereq of node.prerequisites) {
    if (!unlocked.has(prereq)) return false;
  }
  return true;
}

export function getAvailableNextTechs(unlockedIds: UnlockedTechInput): DeepTechNode[] {
  const unlocked = normalizeUnlockedTechs(unlockedIds);
  const available: DeepTechNode[] = [];
  for (const node of DEEP_TECH_TREE) {
    if (unlocked.has(node.id)) continue;
    let ready = true;
    for (const prereq of node.prerequisites) {
      if (!unlocked.has(prereq)) {
        ready = false;
        break;
      }
    }
    if (ready) {
      available.push(node);
    }
  }
  available.sort((a, b) => {
    const eraDiff = getTechEraIndex(a.era) - getTechEraIndex(b.era);
    if (eraDiff !== 0) return eraDiff;
    if (a.cost !== b.cost) return a.cost - b.cost;
    return a.id.localeCompare(b.id);
  });
  return available;
}

export function getColonyTechEra(unlockedIds: UnlockedTechInput): TechEra {
  const unlocked = normalizeUnlockedTechs(unlockedIds);
  let highestEra: TechEra = 'frontier';
  let highestIndex = 0;
  for (const id of unlocked) {
    const node = DEEP_TECH_BY_ID[id];
    const idx = getTechEraIndex(node.era);
    if (idx > highestIndex) {
      highestIndex = idx;
      highestEra = node.era;
    }
  }
  return highestEra;
}

export function getEraProgressSummary(unlockedIds: UnlockedTechInput): EraProgressSummary {
  const unlocked = normalizeUnlockedTechs(unlockedIds);
  const byEra = {} as Record<TechEra, EraProgressEntry>;
  const eras: EraProgressEntry[] = [];

  for (const era of TECH_ERAS) {
    const eraNodes = DEEP_TECH_TREE.filter((n) => n.era === era);
    const unlockedInEra: DeepTechId[] = [];
    const remainingInEra: DeepTechId[] = [];
    for (const node of eraNodes) {
      if (unlocked.has(node.id)) {
        unlockedInEra.push(node.id);
      } else {
        remainingInEra.push(node.id);
      }
    }
    const totalCount = eraNodes.length;
    const unlockedCount = unlockedInEra.length;
    const entry: EraProgressEntry = {
      era,
      label: TECH_ERA_META[era].label,
      unlockedCount,
      totalCount,
      completionRatio: totalCount > 0 ? round4(unlockedCount / totalCount) : 1,
      unlockedIds: unlockedInEra,
      remainingIds: remainingInEra,
      completed: totalCount > 0 && unlockedCount === totalCount,
    };
    byEra[era] = entry;
    eras.push(entry);
  }

  const currentEra = getColonyTechEra(unlocked);
  const currentIdx = getTechEraIndex(currentEra);
  const nextEra = currentIdx + 1 < TECH_ERAS.length ? TECH_ERAS[currentIdx + 1] : null;

  return {
    currentEra,
    currentEraLabel: TECH_ERA_META[currentEra].label,
    totalUnlocked: unlocked.size,
    totalTechs: DEEP_TECH_TREE.length,
    overallCompletionRatio: round4(unlocked.size / DEEP_TECH_TREE.length),
    byEra,
    eras,
    nextEra,
  };
}

/** Returns all transitive missing prerequisites for target tech in topological research order. */
export function getMissingPrerequisites(
  targetId: string,
  unlockedIds: UnlockedTechInput
): DeepTechId[] {
  const target = getTechNode(targetId);
  if (!target) return [];
  const unlocked = normalizeUnlockedTechs(unlockedIds);
  const needed = new Set<DeepTechId>();
  const ordered: DeepTechId[] = [];

  const visit = (node: DeepTechNode): void => {
    for (const prereqId of node.prerequisites) {
      if (unlocked.has(prereqId) || needed.has(prereqId)) continue;
      const prereqNode = DEEP_TECH_BY_ID[prereqId];
      visit(prereqNode);
      needed.add(prereqId);
      ordered.push(prereqId);
    }
  };

  visit(target);
  return ordered;
}

/** Static DAG invariant checker: verifies unique IDs, valid prerequisites, acyclic graph, and monotonic eras. */
export function validateDeepTechTreeDag(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const node of DEEP_TECH_TREE) {
    if (seen.has(node.id)) {
      errors.push(`Duplicate tech ID: ${node.id}`);
    }
    seen.add(node.id);
    if (node.cost < 90 || node.cost > 650) {
      errors.push(`Tech ${node.id} cost ${node.cost} outside expected 90..650 range`);
    }
    if (!node.description.trim() || node.unlocks.length === 0) {
      errors.push(`Tech ${node.id} missing description or unlocks`);
    }
    for (const prereq of node.prerequisites) {
      const prereqNode = DEEP_TECH_BY_ID[prereq];
      if (!prereqNode) {
        errors.push(`Tech ${node.id} references unknown prerequisite ${prereq}`);
        continue;
      }
      if (getTechEraIndex(prereqNode.era) > getTechEraIndex(node.era)) {
        errors.push(
          `Tech ${node.id} (${node.era}) depends on later-era tech ${prereq} (${prereqNode.era})`
        );
      }
    }
  }

  // Kahn's topological sort cycle detection
  const inDegree = new Map<DeepTechId, number>();
  const dependents = new Map<DeepTechId, DeepTechId[]>();
  for (const node of DEEP_TECH_TREE) {
    inDegree.set(node.id, node.prerequisites.length);
    for (const prereq of node.prerequisites) {
      const list = dependents.get(prereq) ?? [];
      list.push(node.id);
      dependents.set(prereq, list);
    }
  }

  const queue: DeepTechId[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  let visitedCount = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    visitedCount += 1;
    for (const dep of dependents.get(id) ?? []) {
      const nextDeg = (inDegree.get(dep) ?? 1) - 1;
      inDegree.set(dep, nextDeg);
      if (nextDeg === 0) queue.push(dep);
    }
  }

  if (visitedCount !== DEEP_TECH_TREE.length) {
    errors.push(
      `Cycle detected in DEEP_TECH_TREE (${visitedCount}/${DEEP_TECH_TREE.length} nodes reachable)`
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Computes deterministic goal-oriented AI research priority across Days 1 -> 100+.
 * Returns null only when every tech in DEEP_TECH_TREE has been unlocked.
 */
export function recommendNextCivilizationTech(
  unlockedIds: UnlockedTechInput,
  context: TechRecommendationContext = {}
): TechRecommendation | null {
  const available = getAvailableNextTechs(unlockedIds);
  if (available.length === 0) return null;

  const unlocked = normalizeUnlockedTechs(unlockedIds);
  const day = Math.max(1, Math.floor(context.day ?? 1));
  const population = Math.max(1, Math.floor(context.population ?? 4));
  const raidThreat = Math.max(0, Math.min(100, context.recentRaidThreat ?? 0));
  const powerDeficitW = Math.max(0, context.powerDeficitW ?? 0);
  const foodDaysReserve = context.foodDaysReserve ?? 6;
  const steelStock = context.steelStock ?? 100;
  const injuredCount = Math.max(0, Math.floor(context.injuredCount ?? 0));
  const hasMissingLimbs = Boolean(context.hasMissingLimbs);
  const hasProstheticsOnly = Boolean(context.hasProstheticsOnly);
  const wantsReligion = Boolean(context.wantsReligion);
  const wantsStarship = context.wantsStarship ?? day >= 45;
  const focus: CivilizationResearchFocus = context.preferredFocus ?? 'balanced';

  // Precompute which available techs lie on the critical path to Starship
  const starshipPath = new Set<DeepTechId>(
    wantsStarship && !unlocked.has('starship')
      ? [...getMissingPrerequisites('starship', unlocked), 'starship']
      : []
  );

  // Target era pace across Days 1 -> 100
  const targetEraIdx =
    day <= 6 ? 0 : day <= 14 ? 1 : day <= 28 ? 2 : day <= 46 ? 3 : day <= 68 ? 4 : 5;

  const scored: Array<{ node: DeepTechNode; score: number; reason: string }> = [];

  for (const node of available) {
    const eraIdx = getTechEraIndex(node.era);
    let score = 50;
    const reasons: string[] = [];

    // Smooth era progression pacing: favor current/target era and slight catch-up for earlier foundational techs
    const eraDelta = eraIdx - targetEraIdx;
    if (eraDelta <= 0) {
      score += 14 - Math.min(8, Math.abs(eraDelta) * 2);
    } else {
      score -= eraDelta * 12;
    }

    // Slight efficiency preference for lower research cost when priorities tie
    score += Math.max(0, (660 - node.cost) * 0.025);

    // Core backbone techs that unlock major eras
    if (node.id === 'primitive_smithing') {
      score += 28;
      reasons.push('unlocks forging and masonry backbone');
    } else if (node.id === 'stonecutting') {
      score += 26;
      reasons.push('unlocks fireproof stone masonry and industrial path');
    } else if (node.id === 'electricity') {
      score += 30 + (day >= 8 ? 14 : 0);
      reasons.push('powers modern colony industry and lighting');
    } else if (node.id === 'fabrication') {
      score += 24 + (day >= 28 ? 14 : 0);
      reasons.push('enables in-house components and cybernetic tier');
    }

    // Food urgency
    if (foodDaysReserve < 4) {
      if (node.id === 'river_fishing') {
        score += 36;
        reasons.push('urgent protein supply for low food reserves');
      } else if (node.id === 'mechanized_farming') {
        score += 34;
        reasons.push('automates crop yield for strained food reserves');
      } else if (node.id === 'horse_taming' || node.id === 'sailing_wagons') {
        score += 12;
      }
    } else if (population >= 7 && node.id === 'mechanized_farming') {
      score += 18;
      reasons.push('scales food output for growing population');
    }

    // Medical & limb-loss urgency
    if (hasMissingLimbs) {
      if (node.id === 'wood_prosthetics') {
        score += 48;
        reasons.push('restores mobility to amputated colonists with peg legs');
      } else if (node.id === 'steel_prosthetics') {
        score += 44;
        reasons.push('upgrades crippled limbs to articulated steel prosthetics');
      } else if (node.id === 'bionic_surgery') {
        score += 46;
        reasons.push('replaces lost limbs with 125% bionic augments');
      } else if (node.id === 'medicine_craft') {
        score += 30;
        reasons.push('enables sterile surgical care');
      }
    }
    if (hasProstheticsOnly && node.id === 'bionic_surgery') {
      score += 32;
      reasons.push('upgrades wooden/steel prosthetics to superhuman bionics');
    }
    if (injuredCount > 0 && node.id === 'medicine_craft') {
      score += Math.min(38, 18 + injuredCount * 8);
      reasons.push('speeds multi-day hospital bed recovery for wounded crew');
    }

    // Raid defense urgency
    if (raidThreat >= 35) {
      if (node.id === 'armory') {
        score += 26 + raidThreat * 0.25;
        reasons.push('arms defenders with ballistic vests and firearms');
      } else if (node.id === 'precision_turrets') {
        score += 30 + raidThreat * 0.3;
        reasons.push('establishes automated turret and mortar defense');
      } else if (node.id === 'transport_pods') {
        score += 10;
      }
    }

    // Power grid urgency
    if (powerDeficitW > 0) {
      if (node.id === 'electricity') {
        score += 28;
        reasons.push('resolves unpowered colony grid');
      } else if (node.id === 'geothermal_power') {
        score += 38;
        reasons.push('adds weather-proof baseload power for strained grid');
      }
    }

    // Steel / resource extraction urgency
    if (steelStock < 70) {
      if (node.id === 'deep_drilling') {
        score += 30;
        reasons.push('unlocks renewable subsurface steel extraction');
      } else if (node.id === 'stonecutting') {
        score += 10;
      }
    }

    // Housing, culture, religion, and biotech scaling
    if (node.id === 'grand_architecture' && population >= 6) {
      score += 18;
      reasons.push('provides grand estates and river bridges for expanding town');
    }
    if (node.id === 'sacred_doctrines' && (wantsReligion || day >= 12)) {
      score += wantsReligion ? 34 : 10;
      reasons.push('unlocks sanctuary temples and ideoligion cohesion');
    }
    if (node.id === 'biotech_gestation' && population >= 6) {
      score += 20;
      reasons.push('adds agrihand, lifter, and constructoid worker mechs');
    }
    if (node.id === 'neural_ai_chips') {
      score += 26 + (day >= 45 ? 16 : 0);
      reasons.push('boosts colony research speed by +30% via neural AI chips');
    }

    // Endgame starship trajectory
    if (wantsStarship && starshipPath.has(node.id)) {
      score += node.id === 'starship' ? 52 : 22;
      reasons.push(
        node.id === 'starship'
          ? 'completes orbital launch drive for colony victory'
          : 'advances critical path toward orbital starship'
      );
    }

    // Explicit civilization focus preference
    if (focus !== 'balanced') {
      const focusMatches =
        (focus === 'military' && node.category === 'defense') ||
        (focus === 'medical' && node.category === 'medical') ||
        (focus === 'economy' && (node.category === 'economy' || node.category === 'infrastructure')) ||
        (focus === 'biotech' && node.category === 'biotech') ||
        (focus === 'orbital' && (node.category === 'orbital' || starshipPath.has(node.id))) ||
        (focus === 'culture' && (node.category === 'culture' || node.id === 'grand_architecture'));
      if (focusMatches) {
        score += 24;
        reasons.push(`matches ${focus} research focus`);
      }
    }

    const roundedScore = Math.round(score * 100) / 100;
    const primaryReason =
      reasons.length > 0
        ? reasons[0]
        : `advances ${TECH_ERA_META[node.era].label} capabilities`;

    scored.push({
      node,
      score: roundedScore,
      reason: primaryReason,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const eraDiff = getTechEraIndex(a.node.era) - getTechEraIndex(b.node.era);
    if (eraDiff !== 0) return eraDiff;
    if (a.node.cost !== b.node.cost) return a.node.cost - b.node.cost;
    return a.node.id.localeCompare(b.node.id);
  });

  const best = scored[0];
  return {
    tech: best.node,
    score: best.score,
    reason: best.reason,
    alternatives: scored.slice(1, 4).map((entry) => ({
      id: entry.node.id,
      score: entry.score,
    })),
  };
}

/** Compact JSON serializer (< 600 bytes even with all 22 techs unlocked). */
export function serializeDeepTechState(
  unlockedIds: UnlockedTechInput,
  activeTech?: string | null,
  progress?: Readonly<Record<string, number>>
): CompactDeepTechSave {
  const unlocked = Array.from(normalizeUnlockedTechs(unlockedIds)).sort();
  const payload: CompactDeepTechSave = { u: unlocked };
  if (activeTech && isDeepTechId(activeTech) && !unlocked.includes(activeTech)) {
    payload.a = activeTech;
  }
  if (progress) {
    const sparseProgress: Partial<Record<DeepTechId, number>> = {};
    let hasProgress = false;
    for (const key of Object.keys(progress)) {
      if (!isDeepTechId(key) || unlocked.includes(key)) continue;
      const val = progress[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        sparseProgress[key] = Math.round(val * 100) / 100;
        hasProgress = true;
      }
    }
    if (hasProgress) payload.p = sparseProgress;
  }
  return payload;
}

export function deserializeDeepTechState(raw: unknown): {
  unlocked: DeepTechId[];
  activeTech: DeepTechId | null;
  progress: Partial<Record<DeepTechId, number>>;
} {
  if (!raw || typeof raw !== 'object') {
    return { unlocked: [], activeTech: null, progress: {} };
  }
  const obj = raw as Record<string, unknown>;
  const unlockedSet = new Set<DeepTechId>();
  if (Array.isArray(obj.u)) {
    for (const item of obj.u) {
      if (typeof item === 'string' && isDeepTechId(item)) {
        unlockedSet.add(item);
      }
    }
  }
  const activeTech =
    typeof obj.a === 'string' && isDeepTechId(obj.a) && !unlockedSet.has(obj.a)
      ? obj.a
      : null;
  const progress: Partial<Record<DeepTechId, number>> = {};
  if (obj.p && typeof obj.p === 'object') {
    const pObj = obj.p as Record<string, unknown>;
    for (const key of Object.keys(pObj)) {
      if (!isDeepTechId(key) || unlockedSet.has(key)) continue;
      const val = pObj[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        progress[key] = Math.min(DEEP_TECH_BY_ID[key].cost, Math.round(val * 100) / 100);
      }
    }
  }
  return {
    unlocked: Array.from(unlockedSet).sort(),
    activeTech,
    progress,
  };
}
