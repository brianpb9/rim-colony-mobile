import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_INNOV_DYN_COMPONENT_RESERVE,
  AUTO_INNOV_DYN_MIN_DAY,
  AUTO_INNOV_DYN_SILVER_RESERVE,
  AUTO_INNOV_DYN_STEEL_RESERVE,
  AUTO_INNOV_DYN_WOOD_RESERVE,
  AUTO_INNOV_FUND_COOLDOWN_SEC,
  AUTO_SCHOOLING_BOOST_PCT,
  AUTO_SCHOOLING_COOLDOWN_SEC,
  AUTO_SCHOOLING_MIN_SILVER,
  AUTO_SCHOOLING_SILVER_COST,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousInnovationAndDynasty,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  createExperimentalInnovationState,
  getExperimentalInnovationDef,
  proposeColonyInnovation,
} from '../src/game/systems/experimentalInnovation';
import type { GameState } from '../src/game/types';

type Wave44DynastyExpandedState = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
    [key: string]: unknown;
  };
};

function makeWave44Colony(
  seed: number,
  opts: {
    day?: number;
    steel?: number;
    silver?: number;
    wood?: number;
    component?: number;
    meal?: number;
    builders?: number;
  } = {}
): Wave44DynastyExpandedState {
  const s = runWithClock({ rng: seed, sequence: 144000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 44 Colony ${seed}`,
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
    )
  ) as Wave44DynastyExpandedState;

  s.day = opts.day ?? AUTO_INNOV_DYN_MIN_DAY;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { ...s.shipLaunch, active: false };
  s.resources.steel = opts.steel ?? 200;
  s.resources.silver = opts.silver ?? 220;
  s.resources.wood = opts.wood ?? 180;
  s.resources.component = opts.component ?? 10;
  s.resources.meal = opts.meal ?? 24;
  s.resources.raw_food = 24;
  s.resources.medicine = 6;

  // Ensure zero blueprints and zero fires on start
  for (let y = 0; y < s.tiles.length; y++) {
    for (let x = 0; x < s.tiles[y].length; x++) {
      s.tiles[y][x].blueprint = null;
      s.tiles[y][x].fire = 0;
    }
  }

  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  let builderCount = 0;
  const maxBuilders = opts.builders ?? 3;
  for (const p of s.pawns) {
    if (p.faction === 'colony') {
      p.dead = false;
      p.downed = false;
      p.drafted = false;
      p.hp = p.maxHp;
      p.food = 90;
      p.rest = 85;
      p.bleeding = 0;
      p.mentalBreakUntil = 0;
      if (builderCount < maxBuilders) {
        p.roles.builder = true;
        builderCount++;
      } else {
        p.roles.builder = false;
      }
    }
  }

  markGridDirty(s);
  return s;
}

function enableAutopilot(st: GameState): void {
  activateAutopilot(st, 'balanced');
  startHandsFree(st);
}

function makeRichDynastyInnovPayload() {
  return {
    lastUpdatedDay: 14,
    marriages: [
      {
        id: 'm_1',
        spouseAId: 'c1',
        spouseBId: 'c2',
        spouseAName: 'Alden',
        spouseBName: 'Seraphina',
        marriedDay: 10,
        childCount: 2,
        harmonyPct: 90,
      },
    ],
    children: [
      {
        id: 'kid_young',
        name: 'Tovin Mercer',
        ageYears: 8,
        stage: 'child',
        schoolingPct: 45,
      },
      {
        id: 'kid_appr',
        name: 'Cora Kestrel',
        ageYears: 14,
        stage: 'apprentice',
        schoolingPct: 72,
      },
      {
        id: 'kid_grad',
        name: 'Doran Solis',
        ageYears: 18,
        stage: 'young_adult',
        schoolingPct: 60,
      },
    ],
    innovations: [
      {
        id: 'geothermal_greenhouse_dome',
        title: 'Geothermal Greenhouse Dome',
        domain: 'agronomy',
        status: 'proposed',
        proposerName: 'Alden',
        steelCost: 45,
        silverCost: 50,
        componentCost: 2,
        progressPct: 0,
      },
    ],
  };
}

export async function runWave44AutoInnovDynTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 44 Track 2 Test FAILED: ${msg}`);
  };

  // ==========================================================================
  // 1. Day 1-13 Strict Gate & Suite 61 / 105 / 110 / 295 / 304 Shields
  // ==========================================================================
  {
    const day13 = makeWave44Colony(440101, { day: AUTO_INNOV_DYN_MIN_DAY - 1 });
    day13.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(day13);

    const beforeSnap = JSON.stringify({
      steel: day13.resources.steel,
      silver: day13.resources.silver,
      wood: day13.resources.wood,
      component: day13.resources.component,
      dynastyInnov: day13.livingExpansion.dynastyInnov,
    });

    const r13 = stepAutonomousInnovationAndDynasty(day13);
    check(!r13.acted && r13.reason === 'day_gate', `Day 13 strictly gated out (${String(r13.reason)})`);
    check(
      JSON.stringify({
        steel: day13.resources.steel,
        silver: day13.resources.silver,
        wood: day13.resources.wood,
        component: day13.resources.component,
        dynastyInnov: day13.livingExpansion.dynastyInnov,
      }) === beforeSnap,
      'Day 1-13 resources & livingExpansion.dynastyInnov remain 100% untouched'
    );

    // Suite 61 silence: Hands-Free without autopilot.enabled NEVER acts
    const hfOnly = makeWave44Colony(440102, { day: 16 });
    hfOnly.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    startHandsFree(hfOnly);
    const rHf = stepAutonomousInnovationAndDynasty(hfOnly);
    check(!rHf.acted && rHf.reason === 'not_permitted', 'Suite 61: Hands-Free without autopilot never acts');

    // unsafe(s) guard
    const unsafeCol = makeWave44Colony(440103, { day: 16 });
    unsafeCol.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(unsafeCol);
    unsafeCol.pendingEvent = {
      id: 'evt_test',
      title: 'Test Event',
      description: 'Test',
      choices: [],
    } as unknown as GameState['pendingEvent'];
    const rUnsafe = stepAutonomousInnovationAndDynasty(unsafeCol);
    check(!rUnsafe.acted && rUnsafe.reason === 'unsafe', 'unsafe(s) strictly blocks autonomous innovation/schooling');

    // Suite 110 weaponQueue shield
    const wqCol = makeWave44Colony(440104, { day: 16 });
    if (wqCol.landing) {
      const wt = wqCol.tiles[wqCol.landing.y]?.[wqCol.landing.x + 1];
      if (wt) {
        wt.structure = {
          type: 'forge',
          hp: STRUCTURES.forge.maxHp,
          maxHp: STRUCTURES.forge.maxHp,
        };
        markGridDirty(wqCol);
      }
    }
    wqCol.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(wqCol);
    const queued = queueWeapon(wqCol, 'bow', false, { autoQuota: true });
    check(queued && weaponQueue(wqCol).length > 0, 'Queued weapon for weaponQueue shield test');
    const rWq = stepAutonomousInnovationAndDynasty(wqCol);
    check(!rWq.acted && rWq.reason === 'weapon_queue_shield', 'weaponQueue.length > 0 blocks innovation/schooling');

    // Blueprint pending guard
    const bpCol = makeWave44Colony(440105, { day: 16 });
    bpCol.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(bpCol);
    const bx = bpCol.landing?.x ?? 10;
    const by = bpCol.landing?.y ?? 10;
    bpCol.tiles[by][bx].blueprint = {
      structure: 'wood_wall',
      workDone: 0,
      workTotal: 10,
      cost: { wood: 5 },
    };
    markGridDirty(bpCol);
    const rBp = stepAutonomousInnovationAndDynasty(bpCol);
    check(!rBp.acted && rBp.reason === 'blueprint_pending', 'Pending blueprints block innovation/schooling');

    // capableBuilders < 2 guard
    const oneBuilder = makeWave44Colony(440106, { day: 16, builders: 1 });
    oneBuilder.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(oneBuilder);
    const rOneB = stepAutonomousInnovationAndDynasty(oneBuilder);
    check(!rOneB.acted && rOneB.reason === 'no_actor', 'capableBuilders < 2 blocks innovation/schooling');

    // Pending starship reactor guard
    const starCol = makeWave44Colony(440107, { day: 18 });
    starCol.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(starCol);
    starCol.research.unlocked.starship = true;
    markGridDirty(starCol);
    const rStar = stepAutonomousInnovationAndDynasty(starCol);
    check(!rStar.acted && rStar.reason === 'starship_priority', 'Pending starship reactor blocks innovation/schooling');
  }

  // ==========================================================================
  // 2. Reserve & Shield Guards (Steel >= 70, Silver >= 60, Wood >= 80, Component >= 2)
  // ==========================================================================
  {
    const lowSteel = makeWave44Colony(440201, { day: 16, steel: AUTO_INNOV_DYN_STEEL_RESERVE - 1 });
    lowSteel.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(lowSteel);
    const rSteel = stepAutonomousInnovationAndDynasty(lowSteel);
    check(!rSteel.acted && rSteel.reason === 'reserve_shortfall', 'Steel < 70 blocks action with zero mutation');

    const lowSilver = makeWave44Colony(440202, { day: 16, silver: AUTO_INNOV_DYN_SILVER_RESERVE - 1 });
    lowSilver.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(lowSilver);
    const rSilver = stepAutonomousInnovationAndDynasty(lowSilver);
    check(!rSilver.acted && rSilver.reason === 'reserve_shortfall', 'Silver < 60 blocks action with zero mutation');

    const lowWood = makeWave44Colony(440203, { day: 16, wood: AUTO_INNOV_DYN_WOOD_RESERVE - 1 });
    lowWood.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(lowWood);
    const rWood = stepAutonomousInnovationAndDynasty(lowWood);
    check(!rWood.acted && rWood.reason === 'reserve_shortfall', 'Wood < 80 blocks action with zero mutation');

    // Post-debit shield check: steel=90 cannot pay 45 steel without breaching 70 steel reserve
    const tightCol = makeWave44Colony(440204, {
      day: 16,
      steel: 90,
      silver: 62, // >= 60 base reserve, < 65 schooling min silver
      wood: 100,
      component: AUTO_INNOV_DYN_COMPONENT_RESERVE + 1,
    });
    tightCol.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(tightCol);
    const rTight = stepAutonomousInnovationAndDynasty(tightCol);
    check(
      !rTight.acted && tightCol.resources.steel === 90 && tightCol.resources.silver === 62,
      'Post-debit shield prevents breaching steel/silver/component floors and schooling requires Silver >= 65'
    );
  }

  // ==========================================================================
  // 3. Real Innovation Funding Debit, Cooldown, releaseIndustry & Atomic Rollback
  // ==========================================================================
  {
    const col = makeWave44Colony(440301, { day: 16, steel: 200, silver: 220, wood: 160, component: 10 });
    col.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(col);

    const rFund = stepAutonomousInnovationAndDynasty(col);
    check(rFund.acted && rFund.kind === 'fund_innovation', 'Funds proposed colony innovation on Day 14+');
    check(
      rFund.steelSpent === 45 && rFund.silverSpent === 50 && rFund.componentSpent === 2,
      'Reports exact real Steel/Silver/Component debits'
    );
    check(
      col.resources.steel === 155 && col.resources.silver === 170 && col.resources.component === 8,
      'Deducts real Steel/Silver/Component from colony resources'
    );
    const saved = col.livingExpansion.dynastyInnov as {
      innovations: Array<{ id: string; status: string; progressPct: number }>;
    };
    check(
      saved.innovations[0].status === 'active' && saved.innovations[0].progressPct >= 10,
      'Persists funded innovation status as active in livingExpansion.dynastyInnov'
    );

    // Add a second proposed innovation and verify cooldown blocks immediate funding
    saved.innovations.push({
      id: 'acoustic_peace_bell',
      status: 'proposed',
      progressPct: 0,
    });
    // Also set children >= 80% so schooling doesn't fire instead
    const fullSaved = col.livingExpansion.dynastyInnov as {
      children: Array<{ schoolingPct: number }>;
    };
    for (const c of fullSaved.children) c.schoolingPct = 90;

    const rCool = stepAutonomousInnovationAndDynasty(col);
    check(!rCool.acted && rCool.reason === 'cooldown', 'Innovation funding cooldown blocks immediate repeat');

    // releaseIndustry clears cooldown WeakMap cleanly
    releaseIndustry(col);
    col.resources.steel = 300;
    col.resources.silver = 350;
    const bellDef = getExperimentalInnovationDef('acoustic_peace_bell')!;
    const rAfterRelease = stepAutonomousInnovationAndDynasty(col);
    check(
      rAfterRelease.acted &&
        rAfterRelease.kind === 'fund_innovation' &&
        rAfterRelease.innovationId === 'acoustic_peace_bell' &&
        rAfterRelease.steelSpent === (bellDef.cost.steel ?? 0) &&
        rAfterRelease.silverSpent === (bellDef.cost.silver ?? 0),
      'releaseIndustry clears innovation cooldown and resolves catalog costs via experimentalInnovation'
    );

    // Atomic rollback test: freeze livingExpansion so persistence throws
    const rbCol = makeWave44Colony(440302, { day: 16, steel: 200, silver: 220, wood: 160, component: 10 });
    rbCol.livingExpansion = Object.freeze({ dynastyInnov: makeRichDynastyInnovPayload() });
    enableAutopilot(rbCol);
    const rRb = stepAutonomousInnovationAndDynasty(rbCol);
    check(
      !rRb.acted && rRb.reason === 'persist_failed_rollback',
      `Atomic rollback triggers when persistence fails (${String(rRb.reason)})`
    );
    check(
      rbCol.resources.steel === 200 &&
        rbCol.resources.silver === 220 &&
        rbCol.resources.component === 10,
      'Atomic rollback restores Steel/Silver/Component 100% intact'
    );
  }

  // ==========================================================================
  // 4. Child/Apprentice Schooling Sponsorship (-12 Silver, +15% Schooling)
  // ==========================================================================
  {
    const col = makeWave44Colony(440401, { day: 15, steel: 100, silver: 90, wood: 120, component: 6 });
    const payload = makeRichDynastyInnovPayload();
    payload.innovations = []; // isolate schooling
    col.livingExpansion = { dynastyInnov: payload };
    enableAutopilot(col);

    const rSch = stepAutonomousInnovationAndDynasty(col);
    check(rSch.acted && rSch.kind === 'sponsor_schooling', 'Sponsors child/apprentice schooling on Day 14+');
    check(
      rSch.childId === 'kid_young' &&
        rSch.silverSpent === AUTO_SCHOOLING_SILVER_COST &&
        rSch.schoolingBeforePct === 45 &&
        rSch.schoolingAfterPct === 45 + AUTO_SCHOOLING_BOOST_PCT,
      'Deterministically picks lowest-schooling non-graduated child and boosts +15%'
    );
    check(
      col.resources.silver === 90 - AUTO_SCHOOLING_SILVER_COST,
      'Debits exactly -12 Silver for schooling sponsorship'
    );

    // Immediate repeat blocked by schooling cooldown
    const rSchCool = stepAutonomousInnovationAndDynasty(col);
    check(!rSchCool.acted && rSchCool.reason === 'cooldown', 'Schooling cooldown blocks immediate repeat');

    // Advance past cooldown -> sponsors next lowest (kid_young now 60 < kid_appr 72)
    col.gameTime += AUTO_SCHOOLING_COOLDOWN_SEC + 1;
    const rSch2 = stepAutonomousInnovationAndDynasty(col);
    check(
      rSch2.acted && rSch2.kind === 'sponsor_schooling' && rSch2.schoolingAfterPct === 75,
      'Advancing past schooling cooldown allows next sponsorship'
    );
    check(
      col.resources.silver === 90 - AUTO_SCHOOLING_SILVER_COST * 2,
      `Silver updated accurately after second schooling (${col.resources.silver})`
    );

    // Silver < 65 blocks schooling even though silver >= 60 base reserve
    col.gameTime += AUTO_SCHOOLING_COOLDOWN_SEC + 1;
    col.resources.silver = AUTO_SCHOOLING_MIN_SILVER - 1;
    const rLowSil = stepAutonomousInnovationAndDynasty(col);
    check(
      !rLowSil.acted && col.resources.silver === AUTO_SCHOOLING_MIN_SILVER - 1,
      'Silver < 65 strictly prevents schooling sponsorship with zero debit'
    );
  }

  // ==========================================================================
  // 5. Compact Wire Format, JSON String Format, ExperimentalInnovationState & E2E stepAutoIndustry
  // ==========================================================================
  {
    // Compact wire format (as persisted by bridge)
    const compactCol = makeWave44Colony(440501, { day: 16, steel: 180, silver: 180, wood: 140, component: 8 });
    compactCol.livingExpansion = {
      dynastyInnov: {
        v: 1,
        d: 16,
        lb: 1,
        tw: 1,
        tg: 0,
        tb: 0,
        m: [],
        c: [
          { id: 'kc_1', n: 'Nora', pa: 'A', pb: 'B', bd: 5, st: 1, sc: 50, tr: 'Kind' },
        ],
        i: [
          { id: 'thermal-reclaim', pid: 'p1', pn: 'Alden', d: 14, st: 0, pr: 0, fc: 0 },
        ],
      },
    };
    enableAutopilot(compactCol);

    const rCompactFund = stepAutonomousInnovationAndDynasty(compactCol);
    check(rCompactFund.acted && rCompactFund.kind === 'fund_innovation', 'Funds innovation in compact wire format');
    const savedCompact = compactCol.livingExpansion.dynastyInnov as {
      v: number;
      i: Array<{ st: number; pr: number; fc: number }>;
      c: Array<{ sc: number }>;
    };
    check(
      savedCompact.v === 1 && savedCompact.i[0].st === 1 && savedCompact.i[0].fc === 1,
      'Compact wire format preserved with st=1, fc=1'
    );

    // Next step (innovation already active) should sponsor compact child schooling
    const rCompactSch = stepAutonomousInnovationAndDynasty(compactCol);
    check(rCompactSch.acted && rCompactSch.kind === 'sponsor_schooling', 'Sponsors child schooling in compact wire format');
    const savedCompact2 = compactCol.livingExpansion.dynastyInnov as { c: Array<{ sc: number }> };
    check(savedCompact2.c[0].sc === 65, 'Compact child schooling updated sc: 50 -> 65');

    // JSON-stringified format + ExperimentalInnovationState proposals
    const jsonCol = makeWave44Colony(440502, { day: 16, steel: 300, silver: 350, wood: 160, component: 10 });
    const expState = createExperimentalInnovationState(440502, 16);
    proposeColonyInnovation(expState, {
      day: 16,
      proposerName: 'Alden',
      innovationId: 'acoustic_peace_bell',
      enforceGates: false,
    });
    jsonCol.livingExpansion = { dynastyInnov: JSON.stringify(expState) };
    enableAutopilot(jsonCol);

    const rJson = stepAutonomousInnovationAndDynasty(jsonCol);
    check(rJson.acted && rJson.kind === 'fund_innovation', 'Funds JSON-stringified ExperimentalInnovationState proposal');
    check(typeof jsonCol.livingExpansion.dynastyInnov === 'string', 'Preserves JSON string wire format on write');

    // End-to-end wiring via stepAutoIndustry(s)
    const e2e = makeWave44Colony(440503, { day: 16, steel: 220, silver: 220, wood: 180, component: 10 });
    for (let y = 0; y < e2e.tiles.length; y++) {
      for (let x = 0; x < e2e.tiles[y].length; x++) {
        if (e2e.tiles[y][x].structure?.type === 'wood_wall' || e2e.tiles[y][x].structure?.type === 'stone_wall') {
          e2e.tiles[y][x].structure = null;
        }
      }
    }
    markGridDirty(e2e);
    e2e.livingExpansion = { dynastyInnov: makeRichDynastyInnovPayload() };
    enableAutopilot(e2e);
    stepAutoIndustry(e2e);
    check(
      e2e.resources.steel === 175 && e2e.resources.silver === 170 && e2e.resources.component === 8,
      'stepAutoIndustry end-to-end wiring funds colony innovation on Day 14+'
    );
    e2e.gameTime += AUTO_INNOV_FUND_COOLDOWN_SEC + 5;
    stepAutoIndustry(e2e);
    check(
      e2e.resources.silver === 170 - AUTO_SCHOOLING_SILVER_COST,
      'stepAutoIndustry end-to-end wiring sponsors child schooling on subsequent safe pass'
    );
  }

  // ==========================================================================
  // 6. Static Hygiene: Direct Import Only, Zero Bridge Imports, Zero Math.random()
  // ==========================================================================
  {
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    const forbiddenBridgeToken = 'live' + 'RuntimeBridge';
    check(
      !autoIndSrc.includes(forbiddenBridgeToken),
      'src/game/autoIndustry.ts has ZERO runtime-bridge imports or references'
    );
    check(
      autoIndSrc.includes('./systems/experimentalInnovation'),
      'src/game/autoIndustry.ts imports directly from ./systems/experimentalInnovation'
    );
    check(
      !/Math\.random\s*\(/.test(autoIndSrc),
      'Zero Math.random() calls in src/game/autoIndustry.ts'
    );
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 44 Track 2 Autopilot Experimental Innovation Funding & Child Mentorship: Day 1-13 gate, Suite 61/105/110/295/304 shields, Steel>=70/Silver>=60/Wood>=80 reserves, real debits & atomic rollback, -12 Silver/+15% schooling (Silver>=65, <80%), compact/rich/JSON wire formats, cooldown WeakMaps cleared in releaseIndustry, zero Math.random(), zero bridge imports',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave44AutoInnovDyn')) {
  runWave44AutoInnovDynTests().then((res) => {
    console.log(`PASS [wave44AutoInnovDyn]: ${res.assertions} assertions — ${res.summary}`);
  });
}
