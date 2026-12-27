import { COLONIST_FIRST_NAMES, SCENARIOS } from '../src/game/constants';
import { createInitialGameState, generateCandidates, generateStartingCrew, suggestedMealCrew } from '../src/game/mapGen';
import { startEchoWorldMigration } from '../src/game/engine';
import { freezeAppearance, resolveAppearance } from '../src/game/character/appearance';
import { safeTrees } from '../src/game/ai/projectSites';
import { findPath } from '../src/game/pathfinding';
import { saveGame, exportSaveJson, importSaveJson, loadSaveSlot } from '../src/game/storage';
import {
  adjustSkill, availableLimits, changeLimit, cost, crewGap, keptCrew, limitationOf, mealCast,
  points, professionOf, professions, replaceOne, replaceUnlocked, skillKeys, trainCandidate,
} from '../src/game/crew';
import type { Pawn } from '../src/game/types';

const face = (p: Pawn) => JSON.stringify(resolveAppearance(p));

export function runCrewTests() {
  let assertions = 0;
  function check(ok: unknown, message: string): asserts ok {
    if (!ok) throw Error(message);
    assertions++;
  }
  const previousRandom = Math.random;
  let seed = 315;
  Math.random = () => ((seed = (Math.imul(seed, 1664525)+1013904223) >>> 0) / 4294967296);
  const names = new Set<string>();
  const builds = new Set<string>();
  const jobs = new Set<string>();
  let solo = 0;
  try {
    check([4,5,6,7,8,9,10,11,12].map(cost).join() === '0,1,2,3,4,6,8,10,14', 'Training cost curve');
    for (let i=0; i<1000; i++) {
      const scenario = SCENARIOS[i%SCENARIOS.length];
      const team = generateStartingCrew(scenario.id,false);
      check(team.length === scenario.pawnsCount, 'Wrong number of settlers');
      check(new Set(team.map(p=>p.id)).size===team.length && new Set(team.map(p=>p.name)).size===team.length,
        'Duplicate crew member');
      for (const p of team) {
        names.add(p.name);
        builds.add(skillKeys.map(key=>p.skills[key]).join());
        const job = professionOf(p);
        jobs.add(job.id);
        const limit = limitationOf(p);
        check(p.origin?.version === 1 && p.origin.ambition && p.origin.reason && p.age! >= 18, 'Missing motivation');
        const levels = skillKeys.map(key=>p.skills[key] + (key===limit.penalty ? 2 : 0));
        const sum = levels.reduce((n,l)=>n+cost(l),0);
        check(sum===points(p) && sum<=16 && p.skills[job.skill]>=8 && p.passions?.[job.skill]===2, 'Unfair allocation');
        check(p.roles.cook && p.roles.doctor && p.roles.builder && p.roles.grower, 'No route to basic work');
        check(p.origin.socialSkill === (limit.id==='blunt' ? 0 : 4), 'Social competence and social need differ');
        check(face({...p,name:p.name==='Bram'?'Lina':'Bram'})===face(p), 'A name changed this face');
        if (team.length===1) {
          solo++;
          check(p.skills.medical>=6 && p.skills.construction>=6 && p.skills.growing>=6 &&
            !p.origin.mentorId && p.weapon===scenario.weapons[0] && p.hasArmor===!!scenario.startArmor, 'Solo training');
        }
      }
      const pinned = team[i%team.length];
      const pool = generateCandidates(scenario.id,6,team);
      const next = replaceUnlocked(team,[pinned.id],pool);
      check(next.includes(pinned) && next.every((p,j)=>p.weapon===team[j].weapon && p.hasArmor===team[j].hasArmor),
        'Lost lock or duplicated equipment');
      check(new Set([...team,...pool].map(p=>p.name)).size===team.length+6, 'Repeated name in pool');

      // Validate an actual path to farming and timber. This is an opening
      // feasibility check, not a claim that all 1,000 colonies survived.
      const biome = (['desert','temperate','tundra'] as const)[i%3];
      const s = createInitialGameState('Path',biome,'classic',scenario.id,team);
      const landed=s.pawns.find(p=>p.id===pinned.id)!;
      const plot = s.tiles.flat().find(t=>t.zone==='grow');
      const tree = safeTrees(s,24)[0];
      check(tree && plot && [tree,plot].every(t=>findPath(s,landed.x,landed.y,t.x,t.y,
        {faction:'colony',adjacentOk:true}).length>0), 'No opening route '+scenario.id+' '+biome+' team '+i);
    }
    check(solo===500 && jobs.size===professions.length && names.size===COLONIST_FIRST_NAMES.length &&
      builds.size>1000, 'Poor crew variety');

    const heroes = generateStartingCrew();
    check(heroes.map(p=>p.name).join()==='Lina,Bram,Dax' && heroes[0].skills.construction>=9 &&
      heroes[1].skills.cooking>=9 && heroes[2].skills.medical>=9, 'Preset was retrained');
    for (const p of heroes) {
      const old = {...p};
      delete old.appearanceSeed;
      delete old.heroKey;
      const legacy = face(old);
      freezeAppearance(old);
      old.name = 'Renamed';
      check(face(old)===legacy && face(old)===face(p) && !old.origin, 'Legacy appearance drift');
    }

    const chefs = heroes.map(p=>trainCandidate(p,false,professions.find(job=>job.id==='chef')));
    check(chefs.every(p=>p.skills.cooking===8 && p.roles.cook) && !!crewGap(chefs), 'All-chef build blocked or no advice');
    let cook = chefs[0];
    const initialPrice = points(cook);
    for (let n=0; n<3; n++) for (const limit of availableLimits(professionOf(cook),false)) {
      cook = changeLimit(cook,limit);
      check(points(cook)===initialPrice, 'Changing trade-off minted credit');
    }
    for (const key of skillKeys) for (let n=0;n<12;n++) cook = adjustSkill(cook,key,-1,false);
    check(points(cook)===4 && cook.skills.cooking===8, 'Profession points removed');
    for (let n=0;n<30;n++) cook = adjustSkill(cook,'cooking',1,false);
    check(points(cook)===14 && cook.skills.cooking===12, 'Level 12 price');
    for (const key of skillKeys) for (let n=0;n<14;n++) cook = adjustSkill(cook,key,1,false);
    check(points(cook)===16 && cook.skills.cooking===12 && Math.min(...Object.values(cook.skills))<=4, 'Maxed every skill');

    const story = suggestedMealCrew();
    const {chef,mentor,guard} = mealCast(story)!;
    chef.name = 'Iona';
    mentor.name = 'Jun';
    chef.coatTint = '#46586b';
    check(keptCrew(story,[chef.id]).includes(mentor) &&
      replaceUnlocked(story,[chef.id],generateCandidates('crashlanded',1,story))[2].id!==guard.id, 'Lost mentor');
    check(story.every(p=>points(p)<=16) && mentor.skills.cooking>=10, 'Suggested crew or mentor skill');
    check(!replaceOne(story,1,generateCandidates('crashlanded',1,story)[0])[0].origin?.mentorId &&
      chef.origin?.mentorId===mentor.id, 'Mentor drifted onto replacement');
    const game = createInitialGameState('Wren','temperate','chill','crashlanded',story,[],true,true,false,true);
    check(!game.firstLight && game.resources.meal===0 && game.resources.raw_food===2 &&
      game.pawns.filter(p=>p.faction==='colony').length===3 &&
      !game.groundItems.some(i=>i.type==='meal' || i.type==='raw_food'), 'Wrong scenario inventory');
    const verify = (people:Pawn[]) => {
      for (const p of story) {
        const found = people.find(q=>q.id===p.id);
        check(found && found.name===p.name && face(found)===face(p) && found.origin?.mentorId===p.origin?.mentorId &&
          skillKeys.every(key=>found.skills[key]===p.skills[key]), 'Lost person, face, training or bond '+p.name);
      }
    };
    verify(game.pawns);
    check(game.pawns[0].origin!==chef.origin && game.pawns[0].passions!==chef.passions, 'Live pawn shares its draft');
    globalThis.localStorage.clear();
    check(saveGame(game).ok, 'Could not save custom crew');
    const file = exportSaveJson(game.colonyId);
    globalThis.localStorage.clear();
    check(file && importSaveJson(file).ok, 'Could not import custom crew');
    const loaded = loadSaveSlot(game.colonyId!);
    check(loaded,'Lost slot');
    verify(loaded.pawns);
    verify(startEchoWorldMigration(loaded,'Other shore',story.map(p=>p.id)).pawns);
    return {assertions, detail:`1,000 seeded teams with paths to crops and timber, ${solo} solo, ${names.size} names, ${builds.size} skill spreads, ${jobs.size} jobs, locks, legacy, export and Echo migration`};
  } finally {
    Math.random = previousRandom;
  }
}
