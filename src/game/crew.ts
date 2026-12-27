import type { Pawn, RoleType, SkillKey, Skills } from './types';

type Profession = {
  id: string; name: string; skill: SkillKey; job?: RoleType;
  ambition: string; reason: string; support: SkillKey[]; taught: string;
};
type Limit = { id: string; name: string; hint: string; penalty?: SkillKey };

export const professions: Profession[] = [
  { id:'chef', taught:'cook', name:'Chef', skill:'cooking', job:'cook', ambition:'Open a kitchen',
    reason:'I want everyone to have a hot meal before dark.', support:['growing','medical'] },
  { id:'builder', taught:'raise a roof', name:'Builder', skill:'construction', job:'builder', ambition:'Build a safe home',
    reason:'I lost my last home in a storm. I can build a stronger one.', support:['mining','melee'] },
  { id:'medic', taught:'dress a wound', name:'Medic', skill:'medical', job:'doctor', ambition:'Start a clinic',
    reason:'I came to keep the next injury from becoming a funeral.', support:['growing','intellectual'] },
  { id:'grower', taught:'grow food', name:'Grower', skill:'growing', job:'grower', ambition:'Plant an orchard',
    reason:'I want to grow our own food and stop counting rations.', support:['cooking','construction'] },
  { id:'scout', taught:'read a trail', name:'Scout', skill:'shooting', ambition:'Map the frontier',
    reason:'I want a safe route for the next group of settlers.', support:['melee','medical'] },
  { id:'scholar', taught:'read old maps', name:'Scholar', skill:'intellectual', job:'researcher', ambition:'Open a school',
    reason:'I came to pass on what I learned in the archives.', support:['medical','construction'] },
  { id:'miner', taught:'spot good ore', name:'Miner', skill:'mining', job:'miner', ambition:'Supply a workshop',
    reason:'I want a crew that looks out for each other underground.', support:['construction','melee'] },
  { id:'guard', taught:'stand my ground', name:'Guard', skill:'melee', ambition:'Train a patrol',
    reason:'I want a place where nobody has to stand watch alone.', support:['shooting','medical'] },
];
export const limits: Limit[] = [
  { id:'poor_aim', name:'Poor aim', penalty:'shooting', hint:'Shooting −2. Keep a close-range weapon handy.' },
  { id:'clumsy', name:'Clumsy hands', penalty:'construction', hint:'Construction −2. Pair up for repairs.' },
  { id:'blunt', name:'Blunt', hint:'Social 0. Let a friend bargain for better prices.' },
  { id:'light_sleeper', name:'Light sleeper', hint:'Rest −20% in a dorm. A private room helps.' },
  { id:'frost_sensitive', name:'Frost sensitive', hint:'Feels 4°C colder. Keep warm on winter shifts.' },
];
const noLimit: Limit = {id:'none', name:'Hero preset', hint:'Original training and equipment.'};
export const skillNames: Record<SkillKey,string> = {
  shooting:'Shooting', melee:'Melee', construction:'Construction', mining:'Mining',
  growing:'Growing', cooking:'Cooking', medical:'Medicine', intellectual:'Research',
};
export const skillKeys = Object.keys(skillNames) as SkillKey[];

export function professionOf(p: Pawn): Profession {
  return professions.find(job => job.id === p.origin?.profession) ??
    professions.find(job => job.skill === strongest(p))!;
}
export function strongest(p: Pawn) {
  return skillKeys.reduce((a,b) => p.skills[a] >= p.skills[b] ? a : b);
}
export function limitationOf(p: Pawn): Limit {
  return limits.find(limit => limit.id === p.origin?.limitation) ?? noLimit;
}

// Skills are stored at the level the simulation actually uses. Price training
// before the one fixed penalty, so switching limits can never mint more points.
export function cost(level: number) {
  if (level < 4 || level > 12 || !Number.isInteger(level)) return Infinity;
  return level <= 8 ? level-4 : level <= 11 ? 4+(level-8)*2 : 14;
}
export function points(p: Pawn) {
  const penalty = limitationOf(p).penalty;
  return skillKeys.reduce((total,key) => total + cost(p.skills[key] + (key === penalty ? 2 : 0)), 0);
}
export function changeLimit(p: Pawn, limit: Limit): Pawn {
  const from = limitationOf(p).penalty;
  if (!p.origin || limit.penalty === professionOf(p).skill) return p;
  const skills = {...p.skills};
  if (from) skills[from] += 2;
  if (limit.penalty) skills[limit.penalty] -= 2;
  return {...p, skills, origin:{...p.origin, limitation:limit.id, socialSkill:limit.id === 'blunt' ? 0 : 4}};
}

function training(p: Pawn, job: Profession, solo: boolean): Pawn {
  const skills: Skills = {shooting:4, melee:4, construction:4, mining:4, growing:4, cooking:4, medical:4, intellectual:4};
  if (solo) skills.growing = skills.construction = skills.medical = 6;
  skills[job.skill] = 8;
  const passions: NonNullable<Pawn['passions']> = {
    shooting:0, melee:0, construction:0, mining:0, growing:0, cooking:0, medical:0, intellectual:0,
  };
  passions[job.skill] = 2;
  passions[job.support[0]] = 1;
  const priorities: NonNullable<Pawn['priorities']> = {
    builder:2, miner:3, grower:2, cook:2, doctor:2, hauler:3, researcher:solo ? 3 : 4,
  };
  if (job.job) priorities[job.job] = 1;
  const prior = professionOf(p);
  const ambition = p.origin && p.origin.ambition !== prior.ambition ? p.origin.ambition : job.ambition;
  const reason = p.origin && p.origin.reason !== prior.reason ? p.origin.reason : job.reason;
  return {...p, skills, passions, priorities,
    roles:{...p.roles,builder:true,miner:true,grower:true,cook:true,doctor:true,researcher:true,hauler:true},
    origin:{version:1, profession:job.id, ambition, reason,
      mentorId:p.origin?.mentorId, limitation:'none', socialSkill:4}};
}

// A solo arrival always has basic shelter, cultivation and first-aid training.
// In groups every profession may land together, including three chefs.
export function adjustSkill(p: Pawn, key: SkillKey, delta: 1 | -1, solo: boolean): Pawn {
  if (!p.origin) return p;
  const min = professionOf(p).skill === key ? 8 :
    solo && ['construction','medical','growing'].includes(key) ? 6 : 2;
  const value = p.skills[key] + delta;
  const changed = {...p, skills:{...p.skills,[key]:value}};
  return value >= min && points(changed) <= 16 ? changed : p;
}

export function availableLimits(job: Profession, solo: boolean) {
  return limits.filter(l => l.penalty !== job.skill && !(solo && l.penalty === 'construction'));
}

function pick<T>(pool: T[]) { return pool[Math.floor(Math.random()*pool.length)]; }

export function trainCandidate(p: Pawn, solo: boolean, job = pick(professions), random = false) {
  let next = training(p, job, solo);
  const allowed = availableLimits(job, solo);
  next = changeLimit(next, random ? pick(allowed) : allowed.find(l => l.id === p.origin?.limitation) ?? allowed[0]);
  if (random) {
    const budget = 13 + Math.floor(Math.random()*4);
    while (points(next) < budget) {
      const options = [job.skill, ...job.support, ...skillKeys]
        .map(key => adjustSkill(next, key, 1, solo))
        .filter(candidate => candidate !== next && points(candidate) <= budget);
      if (!options.length) break;
      next = pick(options);
    }
  } else {
    // A profession change auto-fills useful support skills and leaves points
    // to spend. A custom chef starts with exactly 4 points in Cooking.
    for (const key of job.support) for (let n=0; n<3; n++) {
      if (points(next) < 12) next = adjustSkill(next, key, 1, solo);
    }
  }
  return next;
}

export function crewGap(crew: Pawn[]) {
  const best = (skill: SkillKey) => Math.max(...crew.map(p=>p.skills[skill]));
  if (best('medical') < 7) return 'No experienced medic. Train a first aider by treating minor wounds.';
  if (best('construction') < 7) return 'Short on builders. Practice on simple walls before the first dorm.';
  if (best('growing') < 7) return 'Short on growers. Plant a small rice field to practice.';
  if (best('cooking') < 7) return 'Short on cooks. Practice with simple meals or trade for rations.';
  return '';
}

export function mealCast(crew: Pawn[]) {
  if (crew.length !== 3) return;
  for (const chef of crew) {
    if (chef.origin?.profession !== 'chef') continue;
    const mentor = crew.find(p => p.id === chef.origin?.mentorId && p !== chef);
    const guard = crew.find(p => p !== chef && p !== mentor);
    if (mentor && guard) return {chef, mentor, guard};
  }
}

// A named mentor stays with a locked student. This also covers mentor chains.
export function keptCrew(crew: Pawn[], locks: string[]) {
  const kept = new Set(locks);
  for (const id of kept) {
    const mentor = crew.find(p => p.id === id)?.origin?.mentorId;
    if (mentor) kept.add(mentor);
  }
  return crew.filter(p=>kept.has(p.id));
}

export function replaceUnlocked(crew: Pawn[], locks: string[], replacements: Pawn[]) {
  const kept = keptCrew(crew,locks);
  let next = 0;
  return crew.map(p => kept.includes(p) ? p : {
    ...replacements[next++], weapon:p.weapon, hasArmor:p.hasArmor,
  });
}

// Only a single-slot replacement can remove an unlocked mentor while leaving
// their unlocked student in place. Never move a bond to the new occupant.
export function replaceOne(crew: Pawn[], slot: number, candidate: Pawn) {
  const removed = crew[slot].id;
  return crew.map((p,i) => {
    if (i === slot) return candidate;
    if (candidate.id !== removed && p.origin?.mentorId === removed) {
      return {...p, origin:{...p.origin,mentorId:undefined}};
    }
    return p;
  });
}
