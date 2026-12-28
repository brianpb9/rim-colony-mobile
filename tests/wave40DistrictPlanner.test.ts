import fs from 'node:fs';
import path from 'node:path';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { activateAutopilot } from '../src/game/ai/autopilot';
import {
  DISTRICT_PLANNER_MIN_DAY,
  evaluateColonyDistrictQuarters,
  planAutonomousCityDistricts,
  stepCivilizationArchitect,
} from '../src/game/ai/neighborhood';
import type { GameState, Structure, StructureType } from '../src/game/types';

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.cropPlan = undefined;
      t.fire = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function listActiveBlueprints(
  s: GameState
): Array<{ x: number; y: number; structure: StructureType; projectId?: string }> {
  const bps: Array<{ x: number; y: number; structure: StructureType; projectId?: string }> = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (t.blueprint) {
        bps.push({ x: t.x, y: t.y, structure: t.blueprint.structure, projectId: t.blueprint.projectId });
      }
    }
  }
  return bps;
}

function finishBlueprints(s: GameState, builderId: string): number {
  let count = 0;
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = {
          type: st,
          hp,
          maxHp: hp,
          history: { id: `w40-h-${count}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

function makeCityColony(seed: number, day: number): GameState {
  const s = runWithClock({ rng: seed, sequence: 40000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 40 City ${seed}`,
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
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 22, cy - 22, cx + 22, cy + 22);
  s.groundItems = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...base,
      id: `w40-pawn-${idx}`,
      name: `Citizen ${idx}`,
      x: cx + idx - 2,
      y: cy + 2,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 8 },
      roles: { ...base.roles, builder: true, hauler: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.targetMood = 80;
    p.mentalBreakUntil = 0;
    p.weapon = 'charge_rifle';
    p.hasArmor = true;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.roles.builder = true;
    p.roles.hauler = true;
    p.priorities = { ...(p.priorities ?? {}), builder: 1 };
    p.skills.construction = Math.max(p.skills.construction, 8);
  }

  // Starter dorm + workshop + social room + power grid
  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'mill');
  placeBuilt(s, cx + 5, cy - 4, 'herb_bench');
  placeBuilt(s, cx + 2, cy - 3, 'sewing_table');

  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 5, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 4, cy + 5, 'game_hall');
  placeBuilt(s, cx - 3, cy + 5, 'table');

  // Exterior paved avenue outside the dorm and workshop doors
  for (let x = cx - 6; x <= cx + 5; x++) {
    s.tiles[cy][x].terrain = 'stone_floor';
  }
  placeBuilt(s, cx - 1, cy + 1, 'campfire');

  // Ample power generation
  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 2, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  placeBuilt(s, cx - 11, cy, 'battery');
  placeBuilt(s, cx - 11, cy + 1, 'battery');

  s.day = day;
  s.hour = 11;
  s.gameTime = day * 420 + 50;
  s.batteryCharge = 240;
  s.weather = { type: 'clear', daysLeft: 2, tempOffset: 0 };
  s.research.unlocked = {
    ...s.research.unlocked,
    stonecutting: true,
    electricity: true,
    metallurgy: true,
    medicine_craft: true,
    armory: true,
    precision_turrets: true,
    milling: true,
    herbalism: true,
    weaving: true,
  };
  s.resources.wood = 900;
  s.resources.stone = 900;
  s.resources.steel = 600;
  s.resources.component = 30;
  s.resources.meal = 60;
  s.resources.silver = 500;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
  activateAutopilot(s);
  markGridDirty(s);
  return s;
}

export function runWave40DistrictPlannerTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`Wave 40 Track 3 District Planner assertion failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Strict Day 1-13 Isolation Guard
  // =========================================================================
  for (const earlyDay of [1, 7, 13]) {
    const s = makeCityColony(4000 + earlyDay, earlyDay);
    const wood0 = s.resources.wood;
    const stone0 = s.resources.stone;
    const steel0 = s.resources.steel;
    const comp0 = s.resources.component ?? 0;
    const silver0 = s.resources.silver ?? 0;
    const living0 = s.living?.events.length ?? 0;

    const evalReport = evaluateColonyDistrictQuarters(s);
    assert(
      evalReport.unlocked === false && evalReport.day === earlyDay,
      `Day ${earlyDay} must report unlocked=false`
    );

    const planRes = planAutonomousCityDistricts(s);
    assert(
      !planRes.planned &&
        listActiveBlueprints(s).length === 0 &&
        s.resources.wood === wood0 &&
        s.resources.stone === stone0 &&
        s.resources.steel === steel0 &&
        (s.resources.component ?? 0) === comp0 &&
        (s.resources.silver ?? 0) === silver0 &&
        (s.living?.events.length ?? 0) === living0,
      `Day ${earlyDay} must NEVER place district blueprints or mutate state (reason=${planRes.reason})`
    );
  }
  assert(DISTRICT_PLANNER_MIN_DAY === 14, 'DISTRICT_PLANNER_MIN_DAY must be 14');

  // =========================================================================
  // 2. Pure Read-Only 4-Quarter Scorer & Naming / No-Mutation Checks
  // =========================================================================
  {
    const s = makeCityColony(4014, 14);
    const beforeSnapshot = JSON.stringify({
      resources: s.resources,
      bps: listActiveBlueprints(s),
      living: s.living?.events.length ?? 0,
    });
    const r1 = evaluateColonyDistrictQuarters(s);
    const r2 = evaluateColonyDistrictQuarters(s);
    const afterSnapshot = JSON.stringify({
      resources: s.resources,
      bps: listActiveBlueprints(s),
      living: s.living?.events.length ?? 0,
    });

    assert(beforeSnapshot === afterSnapshot, 'evaluateColonyDistrictQuarters must be 100% pure read-only');
    assert(JSON.stringify(r1) === JSON.stringify(r2), 'evaluateColonyDistrictQuarters must be deterministic');
    assert(r1.unlocked === true && r1.quarters.length === 4, 'Must evaluate exactly 4 quarters on Day 14+');

    const names = r1.quarters.map((q) => q.name);
    assert(
      names[0] === 'Residential Estate Quarter' &&
        names[1] === 'Industrial Forge Quarter' &&
        names[2] === 'Biotech & Research Quarter' &&
        names[3] === 'Fortified Bastion Perimeter',
      `Expected 4 exact named quarters, got ${JSON.stringify(names)}`
    );
    assert(
      r1.quarters.every((q) => Number.isInteger(q.score) && q.score >= 0 && q.score <= 100),
      'All quarter scores must be integers in 0..100'
    );
    assert(
      !r1.digest.includes('_') &&
        r1.quarters.every(
          (q) =>
            q.strengths.every((str) => !str.includes('_')) &&
            q.deficits.every((str) => !str.includes('_'))
        ),
      `Digest and quarter strengths/deficits must be plain English without raw snake_case (digest=${r1.digest})`
    );

    // Boosting Biotech & Bastion structures must raise their respective scores
    const biotechBefore = r1.quarters.find((q) => q.id === 'biotech_research')!.score;
    const bastionBefore = r1.quarters.find((q) => q.id === 'fortified_bastion')!.score;
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    placeBuilt(s, cx + 5, cy - 3, 'multi_analyzer');
    placeBuilt(s, cx + 3, cy - 3, 'med_bed');
    placeBuilt(s, cx + 4, cy - 3, 'drug_lab');
    placeBuilt(s, cx - 12, cy, 'turret');
    placeBuilt(s, cx - 12, cy + 1, 'mortar');
    placeBuilt(s, cx - 12, cy - 1, 'sandbag');
    markGridDirty(s);

    const rBoosted = evaluateColonyDistrictQuarters(s);
    assert(
      rBoosted.quarters.find((q) => q.id === 'biotech_research')!.score > biotechBefore &&
        rBoosted.quarters.find((q) => q.id === 'fortified_bastion')!.score > bastionBefore,
      'Adding Biotech and Bastion structures must increase their respective quarter scores'
    );
  }

  // =========================================================================
  // 3. Day 14+ Multi-Quarter Real-Cost Autonomous Planning & Score Growth
  // =========================================================================
  {
    const s = makeCityColony(4020, 14);
    const plannedQuarters = new Set<string>();
    for (let step = 0; step < 8; step++) {
      const w0 = s.resources.wood;
      const st0 = s.resources.stone;
      const stl0 = s.resources.steel;
      const c0 = s.resources.component ?? 0;
      const ag0 = s.resources.silver ?? 0;

      const res = planAutonomousCityDistricts(s);
      if (!res.planned) break;

      assert(
        Boolean(res.quarterId && res.quarterName && res.projectId?.startsWith('civ-district-') && res.cells?.length),
        `Planned district must report quarter, projectId, and cells (step=${step})`
      );
      const bps = listActiveBlueprints(s);
      assert(bps.length === res.cells!.length, `Active blueprints (${bps.length}) must match planned cells (${res.cells!.length})`);

      // Verify exact real resource deduction (zero freebies!)
      const expectedCost = res.paid!;
      assert(
        Math.round(w0 - s.resources.wood) === expectedCost.wood &&
          Math.round(st0 - s.resources.stone) === expectedCost.stone &&
          Math.round(stl0 - s.resources.steel) === expectedCost.steel &&
          Math.round(c0 - (s.resources.component ?? 0)) === expectedCost.component &&
          Math.round(ag0 - (s.resources.silver ?? 0)) === expectedCost.silver,
        `Exact real costs must be deducted for ${res.label} (expected=${JSON.stringify(expectedCost)})`
      );

      // Verify path-clearance invariants on every placed blueprint
      for (const cell of res.cells!) {
        const def = STRUCTURES[cell.structure];
        const tile = s.tiles[cell.y][cell.x];
        assert(tile.zone === 'none', 'District blueprints must never overwrite farm or stockpile zones');
        if (!def.walkable) {
          const enclosed = isTileEnclosed(s, cell.x, cell.y);
          assert(
            enclosed || (tile.terrain !== 'stone_floor' && tile.terrain !== 'wood_floor'),
            `Non-walkable ${cell.structure} must never block exterior paved avenues`
          );
          const adjDoor = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => {
            const adj = s.tiles[cell.y + dy]?.[cell.x + dx];
            return (
              adj?.structure?.type === 'door' &&
              !res.cells!.some((c) => c.x === adj.x && c.y === adj.y)
            );
          });
          assert(!adjDoor, `Non-walkable ${cell.structure} must never seal an existing doorway`);
        }
      }

      plannedQuarters.add(res.quarterId!);
      finishBlueprints(s, s.pawns[0].id);
      s.gameTime += 5;
      stepCivilizationArchitect(s); // mark ledger.active completed
    }

    assert(
      plannedQuarters.size >= 3,
      `Autonomous multi-district planner should expand multiple distinct quarters across consecutive steps (got ${Array.from(plannedQuarters).join(', ')})`
    );
  }

  // =========================================================================
  // 4. Strict Resource Reserves, Weapon Queue Steel Shield & Food Guard
  // =========================================================================
  {
    // Broke colony -> 0 blueprints, 0 deductions
    const sBroke = makeCityColony(4031, 14);
    sBroke.resources.wood = 45;
    sBroke.resources.stone = 25;
    sBroke.resources.steel = 35;
    sBroke.resources.component = 1;
    sBroke.resources.silver = 30;
    const resBroke = planAutonomousCityDistricts(sBroke);
    assert(
      !resBroke.planned &&
        listActiveBlueprints(sBroke).length === 0 &&
        sBroke.resources.wood === 45 &&
        sBroke.resources.stone === 25 &&
        sBroke.resources.steel === 35,
      'Zero freebies: colony below strict reserves must place 0 blueprints and deduct 0 resources'
    );

    // Weapon queue steel shield protects steel
    const sWeapon = makeCityColony(4032, 14);
    sWeapon.resources.steel = 90;
    sWeapon.resources.wood = 40; // also block wood-only builds
    sWeapon.resources.stone = 20;
    sWeapon.weaponOrders = { items: [{ id: 1, weapon: 'charge_rifle', work: 10 }, { id: 2, weapon: 'charge_rifle', work: 10 }] };
    const resWeapon = planAutonomousCityDistricts(sWeapon);
    assert(
      !resWeapon.planned && sWeapon.resources.steel === 90,
      'Active weaponOrders queue must shield steel from district planning'
    );

    // Low meals guard
    const sHungry = makeCityColony(4033, 14);
    sHungry.resources.meal = 4;
    const resHungry = planAutonomousCityDistricts(sHungry);
    assert(!resHungry.planned && listActiveBlueprints(sHungry).length === 0, 'Low meal reserves must halt district expansion');

    // Active raid guard
    const sRaid = makeCityColony(4034, 14);
    sRaid.pawns.push({
      ...sRaid.pawns[0],
      id: 'raider-w40',
      name: 'Siege Raider',
      faction: 'raider',
      x: sRaid.pawns[0].x + 6,
      y: sRaid.pawns[0].y,
      dead: false,
      downed: false,
      fleeing: false,
    });
    markGridDirty(sRaid);
    const resRaid = planAutonomousCityDistricts(sRaid);
    assert(!resRaid.planned && listActiveBlueprints(sRaid).length === 0, 'Active raiders must halt autonomous district planning');
  }

  // =========================================================================
  // 5. Determinism (Bit-for-Bit Parity) & Zero Math.random() Source Audit
  // =========================================================================
  {
    const a = makeCityColony(4050, 15);
    const b = makeCityColony(4050, 15);
    const ra = planAutonomousCityDistricts(a);
    const rb = planAutonomousCityDistricts(b);
    assert(
      ra.planned &&
        rb.planned &&
        ra.quarterId === rb.quarterId &&
        ra.actionKey === rb.actionKey &&
        JSON.stringify(ra.cells) === JSON.stringify(rb.cells) &&
        JSON.stringify(ra.paid) === JSON.stringify(rb.paid) &&
        JSON.stringify(ra.report) === JSON.stringify(rb.report),
      'Identical Day 15 colonies must produce bit-for-bit identical district evaluations and blueprint placements'
    );

    const neighborhoodSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'),
      'utf8'
    );
    const w40Start = neighborhoodSrc.indexOf('WAVE 40 TRACK 3');
    assert(w40Start > 0, 'Wave 40 Track 3 section marker must exist in src/game/ai/neighborhood.ts');
    const w40Slice = neighborhoodSrc.slice(w40Start);
    const w40Code = w40Slice.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert(!/\bMath\.random\s*\(/.test(w40Code) && !w40Slice.includes('Math.random'), 'Wave 40 Track 3 district planner must contain 0 Math.random() calls');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 40 Track 3 Living Multi-District City Planning verified (${assertions} assertions: Day 1-13 untouched, 4 named quarters read-only scorer, Day 14+ real-cost planner, strict reserves & weapon steel shield, doorway/road path-clearance guards, deterministic 0 Math.random()).`,
  };
}

if (process.argv[1]?.includes('wave40DistrictPlanner.test')) {
  const res = runWave40DistrictPlannerTests();
  console.log(`PASS wave40DistrictPlanner (${res.assertions} assertions) — ${res.summary}`);
}
