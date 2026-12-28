import { assessInfirmaryCareNeeds, stepCare, stepInfirmaryInfectionCare } from '../src/game/ai/care';
import {
  evaluateBattleScales,
  evaluateCommanderStance,
  stepDefense,
  stepRaiderCommanderAI,
} from '../src/game/ai/defense';
import { startHandsFree } from '../src/game/ai/living';
import {
  activeMedic,
  findNarrowRescueIntervenor,
  triggerCombatMortalChoiceWithRescue,
} from '../src/game/ai/rescue';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  FORGEABLE_PROSTHETICS,
  PROSTHETIC_CATALOG,
  advanceSurgicalRehabilitation,
  deserializeTacticalMedicine17,
  evaluateMortalChoiceThreshold,
  evaluatePhysiologyImpact,
  forgeProstheticPart,
  getAvailableProstheticStock,
  getTacticalMedicine17State,
  isBelovedOrVeteranColonist,
  measureTileRoomCleanliness,
  performQueuedSurgery,
  queueProstheticSurgery,
  recordEnemyScoutObservation,
  registerSevereWoundInfectionRace,
  resolveMortalChoice,
  restoreTacticalMedicine17,
  serializeTacticalMedicine17,
  stepWoundDegenerationAndInfectionRace,
  tendWoundInfectionRace,
} from '../src/game/combat/tacticalMedicine17';
import { stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { adjustRelation } from '../src/game/social/social';
import type { GameState, Pawn } from '../src/game/types';

function makeArena(seed = 88101): GameState {
  const s = createInitialGameState(
    'DepthCombat18',
    'temperate',
    'classic',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.speed = 1;
  s.day = 6;
  s.hour = 11;
  s.gameTime = 600;
  s.nextEventAt = 99999;
  s.simulation = { rng: seed, sequence: 0, remainder: 0 };
  s.resources.wood = 120;
  s.resources.steel = 140;
  s.resources.silver = 180;
  s.resources.medicine = 10;
  s.resources.meal = 20;
  s.weaponStash = { rifle: 0, pistol: 0, charge_rifle: 0, smg: 0, bow: 0, knife: 0, club: 0 };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        structure: null,
        blueprint: null,
        designation: 'none',
        zone: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 20.5,
      y: 20.5 + i * 2,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      rest: 88,
      food: 88,
      mood: 76,
      weapon: 'rifle' as const,
      hasArmor: true,
      attackCooldown: 0,
      path: [],
      carrying: null,
      mentalBreakUntil: 0,
      job: { type: 'idle' as const, label: 'Idle' },
      age: 28,
      isYouth: false,
    });
    p.skills = {
      shooting: 9,
      melee: 6,
      construction: 8,
      mining: 6,
      growing: 6,
      cooking: 6,
      medical: i === 1 ? 10 : 7,
      intellectual: 7,
    };
    p.roles.doctor = true;
    if (p.priorities) p.priorities.doctor = 1;
  }

  markGridDirty(s);
  startHandsFree(s);
  return s;
}

function makeRaider(
  id: string,
  name: string,
  x: number,
  y: number,
  weapon: Pawn['weapon'],
  role: NonNullable<Pawn['raiderRole']>,
  hp = 140,
  hasArmor = false
): Pawn {
  return {
    ...createColonist(x, y, 6, weapon, new Set()),
    id,
    name,
    faction: 'raider',
    factionId: 'raiders',
    raiderRole: role,
    hp,
    maxHp: Math.max(hp, 140),
    hasArmor,
    bleeding: 0,
    downed: false,
    dead: false,
    fleeing: false,
    attackCooldown: 0,
    path: [],
    job: { type: 'attack', label: 'Raiding' },
  };
}

export async function runDepthCombatMed18Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[depthCombatMed18.test] FAILED (#${assertions}): ${msg}`);
    }
  };

  const origRandom = Math.random;
  let rng = 881019;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // ========================================================================
    // 1. Infection-vs-Immunity Race, Kenshi Wound Degeneration & Care Wiring
    // ========================================================================
    {
      // 1A: Untreated severe wound in dirty mud room degenerates (1x..4x) & loses race to fatal sepsis
      const dirty = makeArena(88101);
      const [victim] = dirty.pawns;
      victim.x = 15.5;
      victim.y = 15.5;
      victim.rest = 18;
      victim.food = 18;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          dirty.tiles[15 + dy][15 + dx].terrain = 'dirt';
          dirty.tiles[15 + dy][15 + dx].filth = 4;
        }
      }
      const dirtyEnv = measureTileRoomCleanliness(dirty, victim.x, victim.y);
      check(dirtyEnv.cleanliness < 0.35 && !dirtyEnv.inMedBed, 'dirty filth-covered dirt tile must measure low cleanliness');

      const regDirty = registerSevereWoundInfectionRace(dirty, {
        pawnId: victim.id,
        slot: 'left_arm',
        woundLabel: 'Ragged shrapnel gash',
        initialSeverity: 72,
        initialInfectionPct: 18,
        initialImmunityPct: 6,
      });
      check(regDirty.ok && regDirty.race && regDirty.race.degenerationMult >= 3, 'severe untreated wound must start with high degeneration multiplier');

      // Step 3 hours (30 sim seconds at 240s/day) untreated
      stepWoundDegenerationAndInfectionRace(dirty, regDirty.race!.id, 30);
      check(
        regDirty.race!.woundSeverity > 72 && regDirty.race!.infectionPct > regDirty.race!.immunityPct,
        'untreated severe wound in filthy room must degenerate and push infection ahead of immunity'
      );

      // Step further until sepsis completes
      stepWoundDegenerationAndInfectionRace(dirty, regDirty.race!.id, 140, { applyFatality: true });
      check(
        regDirty.race!.status === 'fatal_sepsis' && regDirty.race!.infectionPct === 100 && victim.dead,
        'neglected severe wound infection must progress honestly to fatal sepsis'
      );

      // 1B: Clean sterile infirmary + med_bed + skilled doctor + medicine wins race & leaves fail-forward scar
      const clean = makeArena(88102);
      const [patient, doc] = clean.pawns;
      patient.x = 18.5;
      patient.y = 18.5;
      patient.rest = 84;
      patient.food = 84;
      doc.x = 19.5;
      doc.y = 18.5;
      doc.skills.medical = 11;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          clean.tiles[18 + dy][18 + dx].terrain = 'stone_floor';
          clean.tiles[18 + dy][18 + dx].filth = 0;
        }
      }
      clean.tiles[18][18].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
      markGridDirty(clean);

      const cleanEnv = measureTileRoomCleanliness(clean, patient.x, patient.y);
      check(cleanEnv.cleanliness >= 0.85 && cleanEnv.inMedBed, 'stone-floor med_bed infirmary must measure high cleanliness');

      const regClean = registerSevereWoundInfectionRace(clean, {
        pawnId: patient.id,
        slot: 'left_arm',
        woundLabel: 'Deep rifle tear',
        initialSeverity: 74,
        initialInfectionPct: 24,
        initialImmunityPct: 8,
      });
      check(regClean.ok && regClean.race!.degenerationMult === 0, 'resting on med_bed must pause wound degeneration');

      const needsBefore = assessInfirmaryCareNeeds(clean);
      check(
        needsBefore.length === 1 && needsBefore[0].urgency === 'critical' && !needsBefore[0].treated,
        'assessInfirmaryCareNeeds must flag untreated severe wound as critical'
      );

      const medBefore = clean.resources.medicine;
      const tendRes = tendWoundInfectionRace(clean, regClean.race!.id, doc.id, { consumeMedicine: true });
      check(
        tendRes.ok && (tendRes.treatQuality ?? 0) >= 0.85 && clean.resources.medicine === medBefore - 1,
        'tending with skilled doctor and real medicine must yield high quality and spend 1 medicine'
      );

      // Step through recovery until immunity wins
      const raceRes = stepWoundDegenerationAndInfectionRace(clean, regClean.race!.id, 140);
      check(
        raceRes.ok && regClean.race!.status === 'immunity_won' && regClean.race!.immunityPct === 100 && !patient.dead,
        'clean infirmary + rest + food + skilled doctor tend must allow immunity to beat infection'
      );
      check(
        Boolean(regClean.race!.leftPermanentScarId) &&
          raceRes.scarsRecorded.length === 1 &&
          (patient.scars?.length ?? 0) >= 1,
        'surviving a severe wound infection must leave an authentic permanent scar/impairment (fail-forward anatomy)'
      );

      // 1C: care.ts stepInfirmaryInfectionCare & stepCare auto-tend nearby untreated patient
      const autoCare = makeArena(88103);
      const [sick, medic] = autoCare.pawns;
      sick.x = 18.5;
      sick.y = 18.5;
      medic.x = 19.5;
      medic.y = 18.5;
      autoCare.tiles[18][18].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
      const regAuto = registerSevereWoundInfectionRace(autoCare, {
        pawnId: sick.id,
        slot: 'right_leg',
        woundLabel: 'Infected gash',
        initialSeverity: 60,
        initialInfectionPct: 16,
        initialImmunityPct: 10,
      });
      check(regAuto.ok && !regAuto.race!.treated, 'autoCare race starts untreated');
      const careStep = stepInfirmaryInfectionCare(autoCare, 5);
      check(careStep.tended === 1 && regAuto.race!.treated && careStep.stepped === 1, 'stepInfirmaryInfectionCare must tend nearby untreated patient and step race');
      autoCare.gameTime += 2;
      stepCare(autoCare);
      check(regAuto.race!.immunityPct > 10, 'stepCare must advance active infection races on cadence');
    }

    // ========================================================================
    // 2. Forgeable Prosthetics (steel_hook, clockwork_hand, spring_leg, field_eye)
    // ========================================================================
    {
      const s = makeArena(88104);
      const [patient, surgeon, smith] = s.pawns;
      surgeon.skills.medical = 9;
      smith.skills.construction = 8;

      // Verify all 4 required forgeable prosthetics exist in catalog
      for (const kind of ['steel_hook', 'clockwork_hand', 'spring_leg', 'field_eye'] as const) {
        check(
          FORGEABLE_PROSTHETICS.includes(kind) && PROSTHETIC_CATALOG[kind].forgeable === true,
          `forgeable prosthetic ${kind} must be registered in PROSTHETIC_CATALOG`
        );
      }

      // Cannot forge without operational forge on map
      const noForge = forgeProstheticPart(s, { crafterId: smith.id, prosthetic: 'clockwork_hand' });
      check(!noForge.ok && noForge.reason?.includes('forge'), 'forging must require an operational forge structure');

      // Build real forge and forge all 4 prosthetics (verifying honest steel + wood deduction)
      s.tiles[20][22].structure = { type: 'forge', hp: 120, maxHp: 120 };
      markGridDirty(s);

      const steel0 = s.resources.steel;
      const wood0 = s.resources.wood;
      const f1 = forgeProstheticPart(s, { crafterId: smith.id, prosthetic: 'steel_hook' });
      const f2 = forgeProstheticPart(s, { crafterId: smith.id, prosthetic: 'clockwork_hand' });
      const f3 = forgeProstheticPart(s, { crafterId: smith.id, prosthetic: 'spring_leg' });
      const f4 = forgeProstheticPart(s, { crafterId: smith.id, prosthetic: 'field_eye' });
      check(f1.ok && f2.ok && f3.ok && f4.ok, 'all 4 forgeable prosthetics must craft cleanly at operational forge');

      const totalSteelSpent =
        (PROSTHETIC_CATALOG.steel_hook.forgeSteelCost ?? 0) +
        (PROSTHETIC_CATALOG.clockwork_hand.forgeSteelCost ?? 0) +
        (PROSTHETIC_CATALOG.spring_leg.forgeSteelCost ?? 0) +
        (PROSTHETIC_CATALOG.field_eye.forgeSteelCost ?? 0);
      const totalWoodSpent =
        (PROSTHETIC_CATALOG.steel_hook.forgeWoodCost ?? 0) +
        (PROSTHETIC_CATALOG.clockwork_hand.forgeWoodCost ?? 0) +
        (PROSTHETIC_CATALOG.spring_leg.forgeWoodCost ?? 0) +
        (PROSTHETIC_CATALOG.field_eye.forgeWoodCost ?? 0);
      check(
        s.resources.steel === steel0 - totalSteelSpent && s.resources.wood === wood0 - totalWoodSpent,
        'forging prosthetics must deduct exact steel and wood costs'
      );

      const stock = getAvailableProstheticStock(s);
      check(
        stock.steel_hook === 1 &&
          stock.clockwork_hand === 1 &&
          stock.spring_leg === 1 &&
          stock.field_eye === 1,
        'forged prosthetics must enter colony prostheticStock'
      );

      // Give patient severe permanent scar from survived infection, then restore with forged clockwork_hand
      const reg = registerSevereWoundInfectionRace(s, {
        pawnId: patient.id,
        slot: 'left_arm',
        woundLabel: 'Crushed forearm',
        initialSeverity: 80,
        initialInfectionPct: 30,
        initialImmunityPct: 90,
      });
      tendWoundInfectionRace(s, reg.race!.id, surgeon.id, { consumeMedicine: true });
      const won = stepWoundDegenerationAndInfectionRace(s, reg.race!.id, 40, { inMedBed: true, cleanlinessOverride: 0.9 });
      const scarId = won.scarsRecorded[0]?.id;
      check(Boolean(scarId), 'survived severe wound should produce permanent impairment for prosthetic restoration');

      const impactImpaired = evaluatePhysiologyImpact(s, patient.id);
      const steelBeforeSurg = s.resources.steel;
      const silverBeforeSurg = s.resources.silver;
      const medBeforeSurg = s.resources.medicine;
      const queued = queueProstheticSurgery(s, {
        pawnId: patient.id,
        impairmentId: scarId!,
        prosthetic: 'clockwork_hand',
        surgeonId: surgeon.id,
        sterileRoom: true,
      });
      check(queued.ok && queued.item?.costPaid.steel === 0 && queued.item?.costPaid.silver === 0, 'forged stock surgery should waive redundant hardware steel/silver cost');
      check(
        s.resources.steel === steelBeforeSurg &&
          s.resources.silver === silverBeforeSurg &&
          s.resources.medicine === medBeforeSurg - PROSTHETIC_CATALOG.clockwork_hand.medicineCost,
        'forged stock surgery must still charge real medicine and consume stock item'
      );
      check((getAvailableProstheticStock(s).clockwork_hand ?? 0) === 0, 'forged clockwork_hand must be consumed from stock');

      const perf = performQueuedSurgery(s, queued.item!.id, 0.9);
      check(perf.ok && perf.succeeded, 'sterile surgery with skilled surgeon must succeed');
      const rehab = advanceSurgicalRehabilitation(s, queued.item!.id, PROSTHETIC_CATALOG.clockwork_hand.rehabDays);
      check(rehab.ok && rehab.completed, 'rehabilitation must complete restoration');

      const impactRestored = evaluatePhysiologyImpact(s, patient.id);
      check(
        impactRestored.handFunction > impactImpaired.handFunction &&
          impactRestored.workEfficiencyMult > impactImpaired.workEfficiencyMult,
        'installed forged clockwork_hand must measurably restore handFunction and workEfficiencyMult'
      );
    }

    // ========================================================================
    // 3. Wildermyth Mortal Choice Tradeoffs & Zero Free Revives
    // ========================================================================
    {
      // 3A: Rookie ineligible vs Veteran eligible
      const s = makeArena(88105);
      const [rookie, vet, ally] = s.pawns;
      s.day = 2;
      rookie.skills = { shooting: 3, melee: 2, construction: 2, mining: 2, growing: 2, cooking: 2, medical: 2, intellectual: 2 };
      rookie.lifeStats = undefined;
      rookie.isMayor = false;
      delete rookie.owedLifeTo;
      delete rookie.bondedPetId;
      s.relationships = {};
      const rookieVet = isBelovedOrVeteranColonist(s, rookie);
      check(!rookieVet.eligible, 'fresh unskilled unbonded rookie must not qualify for Mortal Choice');

      // Veteran with high skill + raid history + bond
      vet.skills.shooting = 10;
      vet.lifeStats = {
        joinedDay: 1,
        mealsCooked: 4,
        structuresBuilt: 5,
        raidersDowned: 4,
        alliesRescued: 2,
        patientsTended: 2,
        cropsHarvested: 8,
        tilesMined: 6,
        researchPoints: 10,
        expeditionsReturned: 1,
      };
      adjustRelation(s, vet.id, ally.id, 60);
      adjustRelation(s, ally.id, vet.id, 60);
      check(isBelovedOrVeteranColonist(s, vet).eligible, 'veteran/bonded colonist must qualify for Mortal Choice');

      // 3B: maimed_survivor -> permanent scar + epithet, AND second mortal blow disallows second maimed_survivor (zero free revives!)
      const mc1 = evaluateMortalChoiceThreshold(s, vet.id, {
        lethalSlot: 'left_leg',
        attackerName: 'Raider Captain Vex',
        narrowRescuer: null,
      });
      check(
        mc1.ok &&
          mc1.record!.options.find((o) => o.outcome === 'maimed_survivor')?.available === true &&
          mc1.record!.options.find((o) => o.outcome === 'last_stand_sacrifice')?.available === true &&
          mc1.record!.options.find((o) => o.outcome === 'narrow_rescue')?.available === false,
        'Mortal Choice options must accurately reflect available outcomes'
      );

      const res1 = resolveMortalChoice(s, mc1.record!.id, 'maimed_survivor');
      check(
        res1.ok &&
          !vet.dead &&
          vet.downed &&
          vet.bleeding > 0 &&
          Boolean(res1.impairment) &&
          Boolean(vet.epithet) &&
          Boolean(res1.record?.heroicChronicleText),
        'maimed_survivor must keep pawn downed/bleeding with permanent impairment, epithet, and chronicle'
      );

      // Second fatal threshold for same veteran -> maimed_survivor MUST be blocked (zero free revives!)
      vet.downed = false;
      vet.hp = 10;
      const mc2 = evaluateMortalChoiceThreshold(s, vet.id, {
        lethalSlot: 'right_arm',
        attackerName: 'Raider Captain Vex',
        narrowRescuer: null,
      });
      check(
        mc2.ok && mc2.record!.options.find((o) => o.outcome === 'maimed_survivor')?.available === false,
        'second mortal blow must disallow maimed_survivor (zero free revives!)'
      );
      const cheatTry = resolveMortalChoice(s, mc2.record!.id, 'maimed_survivor');
      check(!cheatTry.ok, 'attempting unavailable maimed_survivor must be rejected');

      // 3C: last_stand_sacrifice -> permanent death + ally morale + raider suppression
      const raider = makeRaider('mc-r1', 'Vex', 26.5, 22.5, 'rifle', 'sniper', 140, false);
      s.pawns.push(raider);
      const thoughtsBefore = ally.thoughts.length;
      const cdBefore = raider.attackCooldown;
      const resSac = resolveMortalChoice(s, mc2.record!.id, 'last_stand_sacrifice');
      check(
        resSac.ok &&
          vet.dead &&
          vet.hp === 0 &&
          ally.thoughts.length > thoughtsBefore &&
          (s.rallyUntil ?? 0) > s.gameTime &&
          raider.attackCooldown > cdBefore &&
          raider.pinned === true,
        'last_stand_sacrifice must permanently kill hero while boosting ally morale/rally and suppressing raiders'
      );

      // 3D: narrow_rescue via rescue.ts — blocked by wall vs open route with bonded ally
      const sNarrow = makeArena(88106);
      const [hero, bondedAlly] = sNarrow.pawns;
      hero.x = 18.5;
      hero.y = 20.5;
      bondedAlly.x = 22.5;
      bondedAlly.y = 20.5;
      hero.skills.shooting = 10;
      adjustRelation(sNarrow, hero.id, bondedAlly.id, 65);
      adjustRelation(sNarrow, bondedAlly.id, hero.id, 65);
      // Seal hero inside unbroken stone wall -> narrow_rescue MUST be unavailable!
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          sNarrow.tiles[20 + dy][18 + dx].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
        }
      }
      markGridDirty(sNarrow);
      check(
        findNarrowRescueIntervenor(sNarrow, hero) === null,
        'sealed room must deny narrow_rescue intervenor (no wall teleporting)'
      );

      // Open door -> bonded ally can physically reach and perform narrow_rescue
      sNarrow.tiles[20][19].structure = null;
      markGridDirty(sNarrow);
      const intervenor = findNarrowRescueIntervenor(sNarrow, hero);
      check(
        Boolean(intervenor && intervenor.rescuer.id === bondedAlly.id && intervenor.relationship === 'bonded_ally'),
        'open route must find nearby bonded ally for narrow_rescue'
      );

      const allyHpBefore = bondedAlly.hp;
      const nrRes = triggerCombatMortalChoiceWithRescue(sNarrow, hero, {
        lethalSlot: 'head',
        attackerName: 'Raider Sniper',
        chosenOutcome: 'narrow_rescue',
      });
      check(
        nrRes.ok &&
          nrRes.record?.chosenOutcome === 'narrow_rescue' &&
          !hero.dead &&
          hero.downed &&
          hero.owedLifeTo === bondedAlly.id &&
          bondedAlly.hp < allyHpBefore &&
          bondedAlly.bleeding > 0 &&
          activeMedic(sNarrow, hero)?.id === bondedAlly.id,
        'narrow_rescue must deal honest intercept graze to rescuer, scar & down victim, bond owedLifeTo, and dispatch rescuer'
      );
    }

    // ========================================================================
    // 4. Going Medieval Battle Scales & Non-Omniscient Raider Commander AI
    // ========================================================================
    {
      const s = makeArena(88107);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 20.5;
      d2.x = 20.5; d2.y = 22.5;
      d3.x = 20.5; d3.y = 24.5;

      // Pure read-only check when no battle active
      const snapBefore = JSON.stringify(s);
      const calmScales = evaluateBattleScales(s);
      check(JSON.stringify(s) === snapBefore, 'evaluateBattleScales must be 100% pure / read-only');
      check(!calmScales.activeBattle && calmScales.balanceRatio === 1, 'calm camp must report activeBattle=false and balanceRatio=1');

      // Spawn 3 raiders on West flank with no prior intel -> initial stance is 'probe' (or balanced)
      const r1 = makeRaider('c-1', 'Brak', 10.5, 20.5, 'pistol', 'grunt', 140, false);
      const r2 = makeRaider('c-2', 'Kesh', 10.5, 22.5, 'smg', 'sapper', 140, false);
      const r3 = makeRaider('c-3', 'Vorn', 10.5, 24.5, 'pistol', 'flanker', 140, false);
      s.pawns.push(r1, r2, r3);
      markGridDirty(s);

      const openScales = evaluateBattleScales(s);
      check(
        openScales.activeBattle &&
          openScales.defender.count === 3 &&
          openScales.attacker.count === 3 &&
          openScales.commanderStance === 'probe',
        `initial un-scouted balanced raid must start in 'probe' stance (got ${openScales.commanderStance})`
      );

      // Non-omniscient check: killed scout leaks NOTHING to enemy memory
      const deadScout = recordEnemyScoutObservation(s, {
        factionId: 'raiders',
        flank: 'W',
        observedProfile: 'turret_nest',
        observedTurrets: 3,
        observedCoverScore: 0.85,
        casualtiesSufferedHere: 2,
        scoutEscaped: false,
      });
      check(deadScout.ok && !deadScout.recorded, 'killed scout must not leak fortification intel');
      check(
        evaluateCommanderStance(s, { factionId: 'raiders', activeFlank: 'W', scales: openScales }).stance === 'probe',
        'without escaped scout intel, commander must remain non-omniscient in probe stance'
      );

      // Add real sandbags + turret -> Battle Scales cover & power rise measurably
      for (let y = 19; y <= 25; y++) {
        s.tiles[y][19].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      }
      s.tiles[22][18].structure = { type: 'turret', hp: 160, maxHp: 160 };
      s.tiles[21][17].structure = { type: 'wood_wall', hp: 120, maxHp: 120 };
      markGridDirty(s);
      const fortScales = evaluateBattleScales(s);
      check(
        fortScales.defender.coverScore > openScales.defender.coverScore &&
          fortScales.defender.combatPower > openScales.defender.combatPower &&
          fortScales.balanceRatio > openScales.balanceRatio,
        'sandbags and turrets must increase Battle Scales cover, combatPower, and balanceRatio'
      );

      // Escaped scout reports turret_nest on W -> commander shifts to 'siege_harass' & assigns sapper breachTarget
      recordEnemyScoutObservation(s, {
        factionId: 'raiders',
        flank: 'W',
        observedProfile: 'turret_nest',
        observedTurrets: 1,
        observedCoverScore: 0.7,
        casualtiesSufferedHere: 0,
        scoutEscaped: true,
      });
      const siegeOrder = stepRaiderCommanderAI(s, { assignBreachers: true });
      check(
        siegeOrder !== null &&
          siegeOrder.stance === 'siege_harass' &&
          siegeOrder.avoidTurretKillbox &&
          Boolean(r2.breachTarget),
        'observed turret_nest must shift commander to siege_harass and assign sapper breachTarget'
      );

      // Escaped scout reports killbox casualties on W -> commander shifts to 'flank_push' on alternate flank
      recordEnemyScoutObservation(s, {
        factionId: 'raiders',
        flank: 'W',
        observedProfile: 'killbox_choke',
        observedTurrets: 1,
        observedCoverScore: 0.8,
        casualtiesSufferedHere: 3,
        scoutEscaped: true,
      });
      const flankOrder = evaluateCommanderStance(s, { factionId: 'raiders', activeFlank: 'W', scales: fortScales });
      check(
        flankOrder.stance === 'flank_push' && flankOrder.targetFlank !== 'W' && flankOrder.usedObservedIntelOnly,
        'observed bloody killbox on W must trigger flank_push to an alternate flank'
      );

      // Heavy raider casualties collapse attacker morale -> 'rout_retreat' & escaping raiders flee
      r1.dead = true;
      r3.downed = true;
      r2.hp = 45;
      const routScales = evaluateBattleScales(s);
      check(
        routScales.attacker.moraleScore <= 28 && routScales.commanderStance === 'rout_retreat',
        `heavy raider attrition must collapse attacker morale and select rout_retreat (morale=${routScales.attacker.moraleScore}, stance=${routScales.commanderStance})`
      );
      const routOrder = stepRaiderCommanderAI(s, { applyRout: true, recordScoutEscape: true });
      check(routOrder?.shouldRout === true && r2.fleeing === true, 'stepRaiderCommanderAI applyRout must order remaining raider to flee');
    }

    // ========================================================================
    // 5. Save / Reload Serialization & Corrupt Payload Resilience
    // ========================================================================
    {
      const s = makeArena(88108);
      const [p1, p2] = s.pawns;
      s.tiles[20][22].structure = { type: 'forge', hp: 120, maxHp: 120 };
      forgeProstheticPart(s, { crafterId: p2.id, prosthetic: 'spring_leg' });
      registerSevereWoundInfectionRace(s, {
        pawnId: p1.id,
        slot: 'right_leg',
        woundLabel: 'Puncture wound',
        initialSeverity: 58,
      });
      evaluateMortalChoiceThreshold(s, p1.id, { lethalSlot: 'right_leg', attackerName: 'Chief Krag' });

      const json = serializeTacticalMedicine17(s);
      const restored = deserializeTacticalMedicine17(json);
      check(
        restored.prostheticStock?.spring_leg === 1 &&
          (restored.infectionRaces?.length ?? 0) === 1 &&
          (restored.mortalChoices?.length ?? 0) === 1,
        'serialize/deserialize must round-trip prostheticStock, infectionRaces, and mortalChoices'
      );

      const corrupt = deserializeTacticalMedicine17({
        version: 1,
        prostheticStock: { spring_leg: -4, bogus: 99, steel_hook: 2 },
        infectionRaces: [null, { id: 'bad', slot: 'wings' }],
        mortalChoices: [{ id: 'm1', lethalSlot: 'tail' }],
      });
      check(
        corrupt.prostheticStock?.steel_hook === 2 &&
          corrupt.prostheticStock?.spring_leg === undefined &&
          (corrupt.infectionRaces?.length ?? 0) === 0 &&
          (corrupt.mortalChoices?.length ?? 0) === 0,
        'deserializeTacticalMedicine17 must safely strip corrupt prosthetic/infection/mortal payloads'
      );

      restoreTacticalMedicine17(s, json);
      check(getTacticalMedicine17State(s).prostheticStock?.spring_leg === 1, 'restoreTacticalMedicine17 must attach restored Wave 8 state');
    }

    // ========================================================================
    // 6. Zero Regression on Live 3v5 Sandbag Defense + Live Battle Scales Telemetry
    // ========================================================================
    {
      const s = makeArena(88109);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 21.5; d1.weapon = 'charge_rifle';
      d2.x = 20.5; d2.y = 22.5; d2.weapon = 'rifle';
      d3.x = 20.5; d3.y = 23.5; d3.weapon = 'rifle';
      for (let y = 20; y <= 24; y++) {
        s.tiles[y][21].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      }
      s.pawns.push(
        makeRaider('w8-r0', 'Krill', 34.5, 21.5, 'smg', 'sapper', 140, false),
        makeRaider('w8-r1', 'Viper', 34.5, 22.5, 'smg', 'flanker', 140, false),
        makeRaider('w8-r2', 'Gorge', 34.5, 23.5, 'knife', 'sapper', 140, false),
        makeRaider('w8-r3', 'Ash', 35.5, 22.5, 'rifle', 'sniper', 140, false),
        makeRaider('w8-r4', 'Strider', 35.5, 21.5, 'smg', 'breacher', 155, true)
      );
      markGridDirty(s);

      const medStart = s.resources.medicine;
      stepDefense(s);
      check(
        Boolean(s.defense?.commanderStance) &&
          typeof s.defense?.battleBalance === 'number' &&
          s.defense.battleBalance > 0 &&
          s.defense.battleBalance < 1,
        'stepDefense must stamp live Battle Scales telemetry (commanderStance & battleBalance) onto s.defense'
      );

      for (let tick = 0; tick < 30 * 45 && !s.gameOver; tick++) {
        stepSimulation(s, 1 / 30);
        if (!s.pawns.some((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing)) break;
      }
      const aliveCol = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
      const activeRaiders = s.pawns.filter((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing).length;
      check(
        activeRaiders === 0 && aliveCol >= 2,
        `zero-regression 3v5 sandbag defense must defeat 5 raiders cleanly (alive=${aliveCol}, activeRaiders=${activeRaiders})`
      );
      check(s.resources.medicine <= medStart && s.resources.medicine >= 1, 'no free medicine minted during 3v5 defense');
      stepSimulation(s, 1 / 30);
      check(!s.defense && !s.pawns.some((p) => p.faction === 'colony' && p.drafted), 'defenders must stand down cleanly after 3v5 victory');
    }

    return {
      assertions,
      detail:
        'W8-D Infection-vs-Immunity race & wound degeneration, forgeable prosthetics (steel_hook/clockwork_hand/spring_leg/field_eye), Wildermyth Mortal Choice tradeoffs (maimed_survivor/last_stand_sacrifice/narrow_rescue + zero free revives), Going Medieval Battle Scales & non-omniscient Commander AI, corrupt-safe serialization, and zero-regression 3v5 defense',
    };
  } finally {
    Math.random = origRandom;
  }
}
