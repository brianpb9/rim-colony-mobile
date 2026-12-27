// New First Roof games carry their own clock, randomness and ID sequence.
// One synchronous tick may call into map generation, social and world events.
// Scope those draws to the save without replacing the browser's Math.random.
export interface SimulationClock {
  rng: number;
  sequence: number;
  remainder: number;
}

let active: SimulationClock | undefined;

export function runWithClock<T>(clock: SimulationClock, run: () => T): T {
  const previous = active;
  active = clock;
  try { return run(); } finally { active = previous; }
}

export function simulationRandom(): number {
  if (!active) return Math.random();
  active.rng = (Math.imul(active.rng, 1664525) + 1013904223) >>> 0;
  return active.rng / 4294967296;
}

export function simulationId(prefix: string) {
  return active ? prefix + '_sim_' + (++active.sequence).toString(36) : undefined;
}

// Keep established game pacing for existing saves and add a literal 5×.
export const paceMultiplier=(speed:number)=>speed===5?5:speed===3?3.2:speed===2?1.9:1;
