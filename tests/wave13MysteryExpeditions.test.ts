import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { markGridDirty } from '../src/game/colonyIndex';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import {
  admitLodgingGuest,
  deserializeGeopoliticsLegacy17State,
  ensureGeopoliticsLegacy17,
  getAutonomousScoutingState,
  serializeGeopoliticsLegacy17State,
} from '../src/game/world/geopoliticsLegacy17';
import {
  createWorldNodes,
  launchExpedition,
  resolveExpeditionChoice,
  stepAutonomousScouting,
  stepExpeditions,
  stepFrontierInnDay,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';

function makeColony(seed: number, name = 'Outer Watch', extraColonists = 0): GameState {
  const s = runWithClock({ rng: seed, sequence: 20, remainder: 0 }, () =>
    createInitialGameState(
      name,
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(22.5 + i, 18.5, 5, 'pistol', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 92;
    p.rest = 92;
    p.mood = 82;
    p.awayOnExpeditionId = undefined;
    p.drafted = false;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Idle' };
  }
  for (const row of s.tiles) {
    for (const t of row) {
      t.fire = 0;
    }
  }
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 999999;
  markGridDirty(s);
  return s;
}

const noopAlert = () => {};

export function runWave13MysteryExpeditionsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`[wave13MysteryExpeditions] Assertion failed: ${label}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Legacy World Node Order & Initial Mystery Chain Lock State
  // =========================================================================
  {
    const nodes = createWorldNodes();
    const expectedPrefix = [
      'node_signal_404',
      'node_bunker_d7',
      'node_ancient_vault',
      'node_dead_town',
      'node_smuggler_cove',
      'node_shrine',
      'node_pirate_camp',
    ];
    for (let i = 0; i < expectedPrefix.length; i++) {
      check(
        nodes[i]?.id === expectedPrefix[i],
        `Legacy node index ${i} must remain ${expectedPrefix[i]} (got ${nodes[i]?.id})`
      );
    }
    const obs = nodes.find((n) => n.id === 'node_sunken_observatory');
    const arc = nodes.find((n) => n.id === 'node_orbital_archive');
    const san = nodes.find((n) => n.id === 'node_abandoned_sanatorium');
    const cryo = nodes.find((n) => n.id === 'node_cryo_conservatory');
    check(Boolean(obs && arc && san && cryo), 'All 4 Wave 13 mystery chain nodes exist in createWorldNodes');
    check(obs!.nextNodeId === 'node_orbital_archive', 'Sunken Observatory chains into Orbital Archive');
    check(san!.nextNodeId === 'node_cryo_conservatory', 'Abandoned Sanatorium chains into Cryo-Conservatory');
    check(
      !obs!.discovered && !arc!.discovered && !san!.discovered && !cryo!.discovered,
      'All 4 new mystery nodes start undiscovered before Day 5/6'
    );
  }

  // =========================================================================
  // 2. Chain A: Sunken Observatory (Day 5+) -> Orbital Archive (Locked until Stage 1!)
  // =========================================================================
  {
    const s = makeColony(13001, 'Starwatch Ridge', 1);
    s.resources.meal = 40;
    s.resources.steel = 20;
    s.resources.silver = 50;
    s.research.unlocked.electricity = true;
    s.research.activeTech = 'starship';
    s.research.progress.starship = 0;

    const scout = s.pawns[0];
    scout.skills.intellectual = 10;
    scout.weapon = 'rifle';

    // Day 4: still undiscovered
    s.day = 4;
    s.gameTime = 4 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);
    const obs = s.worldNodes!.find((n) => n.id === 'node_sunken_observatory')!;
    const arc = s.worldNodes!.find((n) => n.id === 'node_orbital_archive')!;
    check(!obs.discovered, 'Day 4 must NOT discover Sunken Observatory yet');
    check(!arc.discovered, 'Day 4 must keep Orbital Archive locked');

    // Day 5: Sunken Observatory discovered; Orbital Archive STILL locked!
    s.day = 5;
    s.gameTime = 5 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);
    check(obs.discovered, 'Day 5 stepLivingWorldDay discovers Sunken Observatory');
    check(!arc.discovered, 'Orbital Archive remains locked until Sunken Observatory is resolved');
    check(
      !launchExpedition(s, 'node_orbital_archive', [scout.id], noopAlert),
      'Cannot launch expedition to locked Orbital Archive before Stage 1 resolves'
    );

    // Stage 1 Expedition: Sunken Observatory
    const steelBeforeA1 = s.resources.steel;
    const silverBeforeA1 = s.resources.silver;
    const rpBeforeA1 = s.research.progress.starship;

    const launchedA1 = launchExpedition(s, 'node_sunken_observatory', [scout.id], noopAlert, {
      enforceRations: true,
      allowUnprovisioned: false,
    });
    check(launchedA1, 'Launch expedition to Sunken Observatory succeeds');
    const expA1 = s.activeExpeditions![0];
    s.gameTime = expA1.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(expA1.status === 'dilemma', 'Sunken Observatory reaches dilemma on arrival');
    check((expA1.choices?.length ?? 0) === 3, 'Sunken Observatory presents authentic 3-option dilemma');

    const msgA1 = resolveExpeditionChoice(s, expA1.id, 'calibrate', () => 0.9);
    check(msgA1.length > 0 && expA1.status === 'returning', 'Resolving Sunken Observatory transitions to returning');
    check(obs.resolved === true && obs.unlockedNext === true, 'Sunken Observatory marked resolved & unlockedNext');
    check(arc.discovered === true, 'Resolving Sunken Observatory unlocks Orbital Archive Spire');
    check(
      s.research.progress.starship > rpBeforeA1,
      'Sunken Observatory transmits Starship/Electricity Tech RP immediately'
    );
    check(
      s.resources.steel === steelBeforeA1 && s.resources.silver === silverBeforeA1,
      'Physical Steel & Silver NOT credited while Sunken Observatory scout is returning'
    );

    // Return home -> physical cargo unpacked!
    s.gameTime = expA1.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(s.activeExpeditions!.length === 0 && !scout.awayOnExpeditionId, 'Stage 1 scout returned home');
    check(
      s.resources.steel === steelBeforeA1 + 35 && s.resources.silver === silverBeforeA1 + 70,
      'Sunken Observatory physical cargo (+35 Steel, +70 Silver) credited ONLY on safe return'
    );

    // Strict one-time depletion lock on Stage 1
    check(
      !launchExpedition(s, 'node_sunken_observatory', [scout.id], noopAlert),
      'Hard-blocks second launch to depleted Sunken Observatory'
    );

    // Stage 2 Expedition: Orbital Archive Spire
    const steelBeforeA2 = s.resources.steel;
    const silverBeforeA2 = s.resources.silver;
    const rpBeforeA2 = s.research.progress.starship;

    const launchedA2 = launchExpedition(s, 'node_orbital_archive', [scout.id], noopAlert, {
      enforceRations: true,
      allowUnprovisioned: false,
    });
    check(launchedA2, 'Launch expedition to unlocked Orbital Archive Spire succeeds');
    const expA2 = s.activeExpeditions![0];
    s.gameTime = expA2.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(expA2.status === 'dilemma' && (expA2.choices?.length ?? 0) === 3, 'Orbital Archive presents 3-option dilemma');

    const msgA2 = resolveExpeditionChoice(s, expA2.id, 'decode_spindles', () => 0.9);
    check(msgA2.length > 0 && expA2.status === 'returning', 'Resolving Orbital Archive transitions to returning');
    check(arc.resolved === true, 'Orbital Archive marked resolved');
    check(
      s.research.progress.starship >= rpBeforeA2 + 42,
      'Orbital Archive yields rare +42 Starship/Electricity Tech RP'
    );
    check(
      s.resources.steel === steelBeforeA2 && s.resources.silver === silverBeforeA2,
      'Orbital Archive physical Steel & Silver held until scout returns'
    );

    s.gameTime = expA2.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(
      s.resources.steel === steelBeforeA2 + 55 && s.resources.silver === silverBeforeA2 + 120,
      'Orbital Archive physical cargo (+55 Steel, +120 Silver) credited on return'
    );

    // Hard-block re-farming + direct resolve exploit on Orbital Archive
    const steelAfterA2 = s.resources.steel;
    const silverAfterA2 = s.resources.silver;
    const rpAfterA2 = s.research.progress.starship;
    check(
      !launchExpedition(s, 'node_orbital_archive', [scout.id], noopAlert),
      'Hard-blocks second launch to depleted Orbital Archive'
    );
    s.activeExpeditions!.push({
      id: 'exp_exploit_arc',
      nodeId: 'node_orbital_archive',
      nodeName: arc.name,
      pawnIds: [scout.id],
      departedAt: s.gameTime,
      arrivesAt: s.gameTime,
      returnsAt: s.gameTime + 16,
      status: 'dilemma',
      choices: [{ id: 'decode_spindles', label: 'Exploit', desc: 'Exploit' }],
    });
    const exploitMsg = resolveExpeditionChoice(s, 'exp_exploit_arc', 'decode_spindles');
    check(/depleted/i.test(exploitMsg), 'Direct resolve exploit on depleted Orbital Archive reports depleted');
    const expExploit = s.activeExpeditions!.find((e) => e.id === 'exp_exploit_arc')!;
    s.gameTime = expExploit.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(
      s.resources.steel === steelAfterA2 &&
        s.resources.silver === silverAfterA2 &&
        s.research.progress.starship === rpAfterA2,
      'Direct resolve exploit grants 0 extra Steel, Silver, or RP'
    );
  }

  // =========================================================================
  // 3. Chain B: Abandoned Sanatorium (Day 6+ / Inn Intel) -> Cryo-Conservatory
  // =========================================================================
  {
    const s = makeColony(13002, 'Verdant Ridge', 1);
    s.resources.meal = 40;
    s.resources.medicine = 3;
    s.resources.silver = 40;
    s.research.unlocked.herbalism = false;
    s.research.activeTech = 'herbalism';
    s.research.progress.herbalism = 0;

    const medic = s.pawns[0];
    medic.skills.medical = 9;
    medic.skills.intellectual = 7;

    // Day 5: Sanatorium still locked; Day 6 with Inn guest discovers via Inn intel
    s.day = 5;
    s.gameTime = 5 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);
    const san = s.worldNodes!.find((n) => n.id === 'node_abandoned_sanatorium')!;
    const cryo = s.worldNodes!.find((n) => n.id === 'node_cryo_conservatory')!;
    check(!san.discovered, 'Day 5 does NOT discover Abandoned Sanatorium yet');
    check(!cryo.discovered, 'Cryo-Conservatory starts locked');

    // Admit an Inn guest and step Inn on Day 6 to test Inn-intel discovery path!
    s.day = 6;
    s.gameTime = 6 * SECONDS_PER_DAY;
    admitLodgingGuest(s, {
      name: 'Orla Fen',
      originFactionId: 'outlander_union',
      skill: 'medical',
      skillLevel: 7,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 5,
      availableGuestBeds: 2,
    });
    stepFrontierInnDay(s, noopAlert);
    check(san.discovered, 'Day 6 Inn guest intel discovers Abandoned Sanatorium');
    check(!cryo.discovered, 'Cryo-Conservatory stays locked until Abandoned Sanatorium resolves');
    check(
      !launchExpedition(s, 'node_cryo_conservatory', [medic.id], noopAlert),
      'Cannot launch to locked Cryo-Conservatory before Sanatorium resolves'
    );

    // Stage 1: Abandoned Sanatorium
    const medBeforeB1 = s.resources.medicine;
    const mealBeforeB1Launch = s.resources.meal;
    const rpBeforeB1 = s.research.progress.herbalism;

    check(
      launchExpedition(s, 'node_abandoned_sanatorium', [medic.id], noopAlert, {
        enforceRations: true,
        allowUnprovisioned: false,
      }),
      'Launch expedition to Abandoned Sanatorium succeeds'
    );
    const mealAfterB1Debit = s.resources.meal;
    check(mealAfterB1Debit === mealBeforeB1Launch - 2, '1-day solo expedition debits 2 real travel meals');

    const expB1 = s.activeExpeditions![0];
    s.gameTime = expB1.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(expB1.status === 'dilemma' && (expB1.choices?.length ?? 0) === 3, 'Sanatorium presents 3-option dilemma');

    resolveExpeditionChoice(s, expB1.id, 'triage_vault', () => 0.9);
    check(san.resolved === true && cryo.discovered === true, 'Resolving Sanatorium unlocks Cryo-Conservatory');
    check(s.research.progress.herbalism >= rpBeforeB1 + 18, 'Sanatorium credits Herbalism/Medicine Tech RP');
    check(
      s.resources.medicine === medBeforeB1 && s.resources.meal === mealAfterB1Debit,
      'Sanatorium Medicine & Meals held as physical cargo until return'
    );

    s.gameTime = expB1.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(
      s.resources.medicine === medBeforeB1 + 4 && s.resources.meal === mealAfterB1Debit + 5,
      'Sanatorium physical cargo (+4 Medicine, +5 Meals) delivered on return'
    );
    check(
      !launchExpedition(s, 'node_abandoned_sanatorium', [medic.id], noopAlert),
      'Hard-blocks re-farming depleted Abandoned Sanatorium'
    );

    // Stage 2: Cryo-Conservatory Vault
    const medBeforeB2 = s.resources.medicine;
    const rpBeforeB2 = s.research.progress.herbalism;
    check(
      launchExpedition(s, 'node_cryo_conservatory', [medic.id], noopAlert, {
        enforceRations: true,
        allowUnprovisioned: false,
      }),
      'Launch expedition to unlocked Cryo-Conservatory succeeds'
    );
    const mealAfterB2Debit = s.resources.meal;
    const expB2 = s.activeExpeditions![0];
    s.gameTime = expB2.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(expB2.status === 'dilemma' && (expB2.choices?.length ?? 0) === 3, 'Cryo-Conservatory presents 3-option dilemma');

    resolveExpeditionChoice(s, expB2.id, 'extract_cultures', () => 0.9);
    check(cryo.resolved === true, 'Cryo-Conservatory marked resolved');
    check(
      s.research.progress.herbalism >= rpBeforeB2 + 38,
      'Cryo-Conservatory yields +38 Herbalism/Medicine Tech RP'
    );
    check(
      s.resources.medicine === medBeforeB2 && s.resources.meal === mealAfterB2Debit,
      'Cryo-Conservatory Medicine & Preserved Meals held until return'
    );

    s.gameTime = expB2.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(
      s.resources.medicine === medBeforeB2 + 6 && s.resources.meal === mealAfterB2Debit + 8,
      'Cryo-Conservatory physical cargo (+6 Medicine, +8 Preserved Meals) delivered on return'
    );
    check(
      !launchExpedition(s, 'node_cryo_conservatory', [medic.id], noopAlert),
      'Hard-blocks second launch to depleted Cryo-Conservatory'
    );
  }

  // =========================================================================
  // 4. Safe Surplus Autopilot Scouting — Safety Gate Refusals
  // =========================================================================
  {
    // 4a. Refuses when Autopilot is OFF
    const s = makeColony(13003, 'Safe Gate Camp', 1); // 4 colonists
    s.day = 7;
    s.gameTime = 7 * SECONDS_PER_DAY;
    s.resources.meal = 30;
    const offRes = stepAutonomousScouting(s, noopAlert);
    check(offRes.action === 'skipped' && offRes.reason === 'autopilot_inactive', 'Refuses scouting when Autopilot is off');

    // Enable Autopilot + Hands-Free
    check(activateAutopilot(s), 'activateAutopilot enables handsFree + autopilot');

    // 4b. Refuses when day < 6
    s.day = 5;
    const earlyRes = stepAutonomousScouting(s, noopAlert);
    check(earlyRes.action === 'skipped' && earlyRes.reason === 'day_below_6', 'Refuses scouting before Day 6');
    s.day = 7;

    // 4c. Refuses when pop < 4
    const small = makeColony(13004, 'Small Camp', 0); // 3 colonists
    small.day = 8;
    small.gameTime = 8 * SECONDS_PER_DAY;
    small.resources.meal = 40;
    activateAutopilot(small);
    const smallRes = stepAutonomousScouting(small, noopAlert);
    check(
      smallRes.action === 'skipped' && smallRes.reason === 'population_below_4',
      'Refuses scouting when population < 4'
    );

    // 4d. Refuses when meals are tight (< pop * 4 + 4 = 20 for 4 colonists)
    s.resources.meal = 19;
    const tightMealsRes = stepAutonomousScouting(s, noopAlert);
    check(
      tightMealsRes.action === 'skipped' && tightMealsRes.reason === 'insufficient_surplus_meals',
      'Refuses scouting when meals < pop * 4 + 4'
    );
    s.resources.meal = 28;

    // 4e. Refuses during active raid
    s.pawns.push({
      ...s.pawns[0],
      id: 'raider_test_1',
      name: 'Bloodclaw Scout',
      faction: 'raider',
      dead: false,
      downed: false,
      fleeing: false,
    });
    const raidRes = stepAutonomousScouting(s, noopAlert);
    check(raidRes.action === 'skipped' && raidRes.reason === 'active_hostiles', 'Refuses scouting during active raid');
    s.pawns = s.pawns.filter((p) => p.id !== 'raider_test_1');

    // 4f. Refuses during active manhunter
    s.pawns.push({
      ...s.pawns[0],
      id: 'wolf_test_1',
      name: 'Mad Wolf',
      faction: 'animal',
      dead: false,
      downed: false,
      fleeing: false,
    });
    const manhunterRes = stepAutonomousScouting(s, noopAlert);
    check(
      manhunterRes.action === 'skipped' && manhunterRes.reason === 'active_hostiles',
      'Refuses scouting during active manhunter'
    );
    s.pawns = s.pawns.filter((p) => p.id !== 'wolf_test_1');

    // 4g. Refuses during active fire
    s.tiles[10][10].fire = 0.7;
    const fireRes = stepAutonomousScouting(s, noopAlert);
    check(fireRes.action === 'skipped' && fireRes.reason === 'active_fire', 'Refuses scouting during active fire');
    s.tiles[10][10].fire = 0;

    // 4h. Refuses when any colonist is downed or bleeding
    s.pawns[1].bleeding = 0.25;
    const bleedRes = stepAutonomousScouting(s, noopAlert);
    check(
      bleedRes.action === 'skipped' && bleedRes.reason === 'colonist_downed_or_bleeding',
      'Refuses scouting while a colonist is bleeding'
    );
    s.pawns[1].bleeding = 0;
    s.pawns[1].downed = true;
    const downedRes = stepAutonomousScouting(s, noopAlert);
    check(
      downedRes.action === 'skipped' && downedRes.reason === 'colonist_downed_or_bleeding',
      'Refuses scouting while a colonist is downed'
    );
    s.pawns[1].downed = false;
    stopAutopilot(s);
  }

  // =========================================================================
  // 5. Safe Surplus Autopilot Scouting — End-to-End Dispatch, Rations, Safe
  //    Dilemma Resolution, Physical Cargo Return, Cooldown & Save Size < 120 KB
  // =========================================================================
  {
    const s = makeColony(13005, 'Thriving Horizon', 1); // 4 colonists
    s.day = 6;
    s.gameTime = 6 * SECONDS_PER_DAY;
    s.resources.meal = 28; // >= 4 * 4 + 4 = 20
    s.resources.steel = 30;
    s.resources.silver = 60;
    s.research.activeTech = 'electricity';
    s.research.progress.electricity = 0;

    // Designate Mayor (must stay home!) and give colonist[2] highest Intellect + Shooting
    s.mayorId = s.pawns[0].id;
    s.pawns[0].skills.intellectual = 12; // Mayor — must NOT be dispatched!
    s.pawns[1].skills.intellectual = 3;
    s.pawns[1].skills.shooting = 3;
    s.pawns[2].skills.intellectual = 9;
    s.pawns[2].skills.shooting = 8;
    s.pawns[2].weapon = 'rifle';
    s.pawns[3].skills.intellectual = 4;
    s.pawns[3].skills.shooting = 4;

    // Mark Signal 404 resolved so Sunken Observatory (discovered on Day 5+) is nearest mystery target!
    const sig = s.worldNodes!.find((n) => n.id === 'node_signal_404')!;
    sig.resolved = true;
    const obs = s.worldNodes!.find((n) => n.id === 'node_sunken_observatory')!;
    obs.discovered = true;
    const arc = s.worldNodes!.find((n) => n.id === 'node_orbital_archive')!;
    check(!arc.discovered, 'Orbital Archive starts locked before Autopilot scout visits Sunken Observatory');

    check(activateAutopilot(s), 'Autopilot activates cleanly');
    const mealsBeforeDispatch = s.resources.meal;
    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;

    const dispatchRes = stepAutonomousScouting(s, noopAlert);
    check(dispatchRes.action === 'dispatched', `Autopilot dispatches scout when safe (got ${dispatchRes.action}:${dispatchRes.reason})`);
    check(dispatchRes.scoutPawnId === s.pawns[2].id, 'Autopilot picks highest intellect/shooting non-leader volunteer (never Mayor)');
    check(dispatchRes.nodeId === 'node_sunken_observatory', `Autopilot targets nearest unresolved mystery node (got ${dispatchRes.nodeId})`);
    check(s.activeExpeditions!.length === 1, 'Exactly 1 active autonomous expedition launched');
    check(s.resources.meal < mealsBeforeDispatch, 'Autonomous scout paid REAL travel meal rations upfront');

    // Verify 3 healthy defenders remain at camp
    const defendersHome = s.pawns.filter(
      (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
    );
    check(defendersHome.length === 3, 'At least 3 colonists remain home as defenders');

    // Second call while expedition is active is blocked
    const dupRes = stepAutonomousScouting(s, noopAlert);
    check(
      dupRes.action === 'skipped' && dupRes.reason === 'expedition_already_active',
      'Blocks dispatching a second scout while expedition is active'
    );

    // Advance to arrival -> dilemma
    const exp = s.activeExpeditions![0];
    s.gameTime = exp.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(exp.status === 'dilemma', 'Autonomous expedition arrives at dilemma');

    // Autopilot resolves dilemma safely!
    const hpBeforeResolve = s.pawns[2].hp;
    const resolveRes = stepAutonomousScouting(s, noopAlert);
    check(resolveRes.action === 'resolved_dilemma', 'Autopilot resolves autonomous expedition dilemma');
    check(resolveRes.choiceId === 'calibrate', `Autopilot picks prudent analytical choice (got ${resolveRes.choiceId})`);
    check(s.pawns[2].hp === hpBeforeResolve, 'Autopilot analytical choice takes 0 casualties/wounds');
    check(exp.status === 'returning', 'Expedition transitions to returning after autonomous resolution');
    check(obs.resolved === true && arc.discovered === true, 'Autonomous scout unlocks Stage 2 Orbital Archive Spire');
    check(
      s.resources.steel === steelBefore && s.resources.silver === silverBefore,
      'Physical cargo NOT credited until autonomous scout physically returns'
    );

    // Return home -> cargo unpacked!
    s.gameTime = exp.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);
    check(s.activeExpeditions!.length === 0 && !s.pawns[2].awayOnExpeditionId, 'Autonomous scout returned home safely');
    check(
      s.resources.steel > steelBefore && s.resources.silver > silverBefore,
      'Physical Steel & Silver salvage delivered on autonomous scout return'
    );

    // Cooldown (< 4 days) refuses immediate re-dispatch
    s.day = 8;
    s.gameTime = 8 * SECONDS_PER_DAY;
    s.resources.meal = 30;
    const coolRes = stepAutonomousScouting(s, noopAlert);
    check(coolRes.action === 'skipped' && coolRes.reason === 'cooldown_active', 'Enforces >= 4-day autonomous scouting cooldown');

    // Persistence round-trip of geopoliticsLegacy17 autonomousScouting state
    const geoJson = serializeGeopoliticsLegacy17State(s);
    const restoredGeo = deserializeGeopoliticsLegacy17State(geoJson);
    check(
      restoredGeo?.autonomousScouting?.totalDispatches === 1 &&
        restoredGeo?.autonomousScouting?.totalResolved === 1 &&
        restoredGeo?.autonomousScouting?.lastDispatchDay === 6,
      'GeopoliticsLegacy17 serialization preserves autonomousScouting cooldown & totals'
    );
    check(
      ensureGeopoliticsLegacy17(s).scoutKnowledge.some((k) => k.siteId === 'node_sunken_observatory'),
      'Autonomous scout resolution records bounded ScoutMapKnowledge in geopoliticsLegacy17'
    );

    // Day 10 (>= 4 days after Day 6) -> cooldown expires and next scout can launch!
    s.day = 10;
    s.gameTime = 10 * SECONDS_PER_DAY;
    s.resources.meal = 30;
    const secondDispatch = stepAutonomousScouting(s, noopAlert);
    check(
      secondDispatch.action === 'dispatched' &&
        (getAutonomousScoutingState(s)?.totalDispatches ?? 0) === 2,
      'Cooldown expires at Day 10 (+4 days) and dispatches next autonomous scout'
    );

    // Verify full serialized save size stays strictly < 120 KB
    const saveBytes = Buffer.byteLength(JSON.stringify(exportCurrentProgress(s)), 'utf8');
    check(
      saveBytes < 120 * 1024,
      `Serialized save stays compact < 120 KB (actual ${(saveBytes / 1024).toFixed(1)} KB)`
    );
  }

  return {
    assertions,
    detail:
      'Chain A (Sunken Observatory->Orbital Archive) & Chain B (Abandoned Sanatorium->Cryo-Conservatory) locked/depleted/physical cargo + safe surplus Autopilot scouting & <120KB save verified',
  };
}
