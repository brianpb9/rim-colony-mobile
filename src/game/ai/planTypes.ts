export const projectNames = {
  dorm: 'Crew dorm', table: 'Shared table', desk: 'Research desk', wood: 'Wood supply',
  campfire: 'Campfire', farm: 'Rice plot', solar_panel: 'Solar panel', battery: 'Battery',
  heater: 'Heater', sandbag: 'Sandbags', stove: 'Electric stove',
};
export type Goal = keyof typeof projectNames;
export type Mode = 'manual' | 'ask' | 'delegate';
export type Point = { x: number; y: number };
export type Policy = {
  mode: Mode;
  overrides: Partial<Record<Goal, Mode>>;
  reserve: number;
  radius: number;
  woodTarget: number;
};
export type Project = {
  lastCutter?: string;
  pledge?: import("./deliberation").Pledge;
  id: string;
  version: number;
  goal: Goal;
  /** Old dorm quotes remain the original 5×4 footprint. */
  housing?: 'bed' | 'cabin';
  /** Delegated plot preparation. No construction payment until the site is surveyed again. */
  clearance?: {session:number; plots:Point[]};
  proposerId: string;
  ownerId: string;
  beneficiaryIds: string[];
  reason: string;
  status: 'proposed' | 'gathering' | 'building' | 'operational' | 'used' | 'paused' | 'blocked' | 'cancelled';
  blocked?: string;
  sites: Point[];
  site?: Point;
  trees: Point[];
  marked: Point[];
  cost: { wood: number; steel: number; stone?: number };
  woodLeft: number;
  deliveredWood?: number;
  approvedReserve?: number;
  target: number;
  sessionHeld?: boolean;
  /** Identifies a routine restock or its dismissal, never spending authority. */
  supplySession?: number;
  // A damaged site can be proposed again after the danger passes. Explicit
  // cancellations and manual takeovers stay cancelled.
  lostSiteSession?: number;
  stoveMeals?: number;
  siteWithdrawn?: boolean;
  paid: boolean;
  approvedAt?: number;
  deferred?: boolean;
  announced?: boolean;
  permissionId?: string;
  treeLimit?: number;
  crew?: string[];
  trust?: number;
  suspended?: Point[];
  decision?: 'player' | 'delegate';
  usedBy: string[];
  completed: number;
  total: number;
  retryAt: number;
};
export function projectLabel(p: Project, compact = false) {
  if (p.goal === 'wood') return 'Timber';
  if (p.goal !== 'dorm') return projectNames[p.goal];
  if (p.housing === 'bed') return 'Extra bed';
  if (p.housing === 'cabin') return 'Cabin';
  return compact ? 'Dorm' : 'Crew dorm';
}

export type Autonomy = {
  outage?: number;
  // Player-directed removal of an appliance, including an untagged one.
  withdrawn?: Partial<Record<Goal,boolean>>;
  schema: 1;
  policy: Policy;
  projects: Project[];
  serial: number;
  nextCheck: number;
  log: string[];
};

export function newAutonomy(mode: Mode): Autonomy {
  return {
    schema: 1,
    policy: { mode, overrides: {}, reserve: 10, radius: 16, woodTarget: 80 },
    projects: [],
    serial: 0,
    nextCheck: 1.5,
    log: [],
  };
}

// Missing or future schemas leave the existing manual game intact. Compact
// saves keep the paid blueprint tags and tile designations, never transient paths.
export function restoreAutonomy(value: Autonomy | undefined): Autonomy | undefined {
  if (
    !value ||
    value.schema !== 1 ||
    !Array.isArray(value.projects) ||
    !Array.isArray(value.log) ||
    !Number.isSafeInteger(value.serial) ||
    !value.policy?.overrides
  )
    return undefined;
  const { radius, reserve, woodTarget } = value.policy;
  if (!(radius >= 6 && radius <= 24 && reserve >= 0 && reserve <= 100 && woodTarget >= 0 && woodTarget <= 200))
    return undefined;
  const goals = new Set<Goal>();
  for (const p of value.projects) {
    if (
      !p ||
      !Object.hasOwn(projectNames,p.goal) ||
      (p.housing !== undefined && (p.goal !== 'dorm' || !['bed','cabin'].includes(p.housing))) ||
      goals.has(p.goal) ||
      !p.cost ||
      !Array.isArray(p.beneficiaryIds) ||
      !Array.isArray(p.usedBy) ||
      (p.clearance && (p.goal!=='dorm' || !Number.isSafeInteger(p.clearance.session) ||
        !Array.isArray(p.clearance.plots) || p.clearance.plots.length>4)) ||
      ![p.trees, p.marked, p.sites, p.suspended ?? [], p.site ? [p.site] : [], p.clearance?.plots??[]].every(
        (list) => Array.isArray(list) && list.every((pt) => pt && Number.isInteger(pt.x) && Number.isInteger(pt.y))
      )
    )
      return undefined;
    goals.add(p.goal);
    // An unsigned or inconsistent future order must never authorize spending.
    if (p.status === 'gathering' && (!p.decision || !p.permissionId || p.paid)) p.status = 'paused';
  }
  value.nextCheck = 0;
  return value;
}
