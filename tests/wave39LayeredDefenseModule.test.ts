import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COVER_LOW_BARRICADE_PCT,
  COVER_OPEN_GROUND_PCT,
  COVER_WALL_CORNER_PEEK_PCT,
  DEFENSE_TRAP_CATALOG,
  DEFENSE_TRAP_KINDS,
  DEFENSE_TURRET_CATALOG,
  DEFENSE_TURRET_KINDS,
  IED_FIREFOAM_EXTINGUISH_RADIUS,
  LAYERED_DEFENSE_MAX_SAVE_BYTES,
  MORTAR_SHELL_CATALOG,
  MORTAR_SHELL_KINDS,
  SMOKE_RANGED_ACCURACY_PENALTY_PCT,
  SPIKE_TRAP_MATERIALS,
  buildDefenseTrap,
  buildDefenseTurret,
  canWildfireSpreadToTile,
  computeArmorMitigatedDamage,
  computeDirectionalCoverPct,
  computeEffectiveRangedAccuracy,
  craftMortarShell,
  createInitialLayeredDefenseState,
  deserializeLayeredDefenseState,
  evaluateColonyDefenseArchitecture,
  evaluateTurretChainExplosion,
  fireDefenseTurret,
  hasFriendlyLineOfSight,
  isTileInSmokeCloud,
  isTileProtectedByFirefoam,
  rearmDefenseTrap,
  rearmDefenseTurret,
  serializeLayeredDefenseState,
  stepLayeredDefenseEffects,
  triggerDefenseTrap,
  type ActiveFireTile,
  type DefenseCombatantLike,
  type DefenseGridLike,
  type DefenseResourcePool,
  type DefenseTileLike,
  type DefenseWallKind,
} from '../src/game/systems/layeredDefense';

function makeBlankGrid(width = 24, height = 24): DefenseGridLike & { tiles: DefenseTileLike[][] } {
  const tiles: DefenseTileLike[][] = [];
  for (let y = 0; y < height; y++) {
    const row: DefenseTileLike[] = [];
    for (let x = 0; x < width; x++) {
      row.push({ structure: null, natural: 'none', fire: 0 });
    }
    tiles.push(row);
  }
  return { width, height, tiles };
}

function setStructure(
  grid: DefenseGridLike & { tiles: DefenseTileLike[][] },
  x: number,
  y: number,
  type: string,
  hp = 200
): void {
  grid.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function makeRichResources(): DefenseResourcePool {
  return {
    wood: 1000,
    steel: 4000,
    stone: 1000,
    chemfuel: 1000,
    component: 120,
    uranium: 400,
    plasteel: 400,
    silver: 1000,
  };
}

export async function runWave39LayeredDefenseModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (condition: boolean, label: string): void => {
    assertions += 1;
    if (!condition) {
      failures.push(`FAIL #${assertions}: ${label}`);
    }
  };

  // Runtime guard: prove zero Math.random() calls happen anywhere in the engine!
  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() invocation detected in Wave 39 Layered Defense!');
  };

  try {
    // =========================================================================
    // 1. Static Source Audit (Zero Math.random)
    // =========================================================================
    const currentFile = fileURLToPath(import.meta.url);
    const repoRoot = path.resolve(path.dirname(currentFile), '..');
    const sourcePath = path.resolve(process.cwd(), 'src/game/systems/layeredDefense.ts');
    const sourceCode = await readFile(sourcePath, 'utf8');
    check(
      !/Math\s*\.\s*random/.test(sourceCode),
      'src/game/systems/layeredDefense.ts contains strictly zero Math.random() references'
    );

    // =========================================================================
    // 2. Authentic Directional Cover (55% Sandbag/Barricade, 75% Wall Corner-Peek, 0% Open)
    // =========================================================================
    {
      // Open ground -> 0% cover (zero free cover)
      const openGrid = makeBlankGrid(16, 16);
      const openCover = computeDirectionalCoverPct(openGrid, { x: 8, y: 8 }, { x: 8, y: 2 });
      check(
        openCover.coverPct === COVER_OPEN_GROUND_PCT &&
          openCover.coverFraction === 0 &&
          openCover.category === 'open_ground' &&
          openCover.blocksLineOfSight === false &&
          openCover.canPeekAndFire === true,
        `Open ground grants strictly 0% cover (got ${openCover.coverPct}%)`
      );

      // Sandbag -> 55% directional cover without blocking friendly line-of-sight
      const sbGrid = makeBlankGrid(16, 16);
      setStructure(sbGrid, 8, 7, 'sandbag');
      const sbCover = computeDirectionalCoverPct(sbGrid, { x: 8, y: 8 }, { x: 8, y: 2 });
      check(
        sbCover.coverPct === COVER_LOW_BARRICADE_PCT &&
          sbCover.coverFraction === 0.55 &&
          sbCover.category === 'sandbag' &&
          sbCover.blocksLineOfSight === false &&
          sbCover.canPeekAndFire === true,
        `Sandbag grants 55% directional cover without blocking LoS (got ${sbCover.coverPct}%)`
      );
      check(
        hasFriendlyLineOfSight(sbGrid, 8, 8, 8, 2) === true,
        'Sandbag does NOT block friendly line-of-sight'
      );

      // Flanked sandbag (attacker behind defender, opposite side of sandbag) -> 0% cover
      const sbFlanked = computeDirectionalCoverPct(sbGrid, { x: 8, y: 8 }, { x: 8, y: 14 });
      check(
        sbFlanked.coverPct === 0 && sbFlanked.category === 'open_ground',
        `Flanked defender behind opposite-side sandbag receives 0% cover (got ${sbFlanked.coverPct}%)`
      );

      // Barricade -> 55% directional cover without blocking friendly line-of-sight
      const barGrid = makeBlankGrid(16, 16);
      setStructure(barGrid, 8, 7, 'barricade');
      const barCover = computeDirectionalCoverPct(barGrid, { x: 8, y: 8 }, { x: 8, y: 2 });
      check(
        barCover.coverPct === 55 &&
          barCover.category === 'barricade' &&
          barCover.blocksLineOfSight === false &&
          hasFriendlyLineOfSight(barGrid, 8, 8, 8, 2) === true,
        `Barricade grants 55% directional cover without blocking friendly LoS (got ${barCover.coverPct}%)`
      );

      // All 4 wall types corner-peek -> 75% directional cover when adjacent to open firing tile
      const wallTypes: DefenseWallKind[] = [
        'wood_wall',
        'stone_wall',
        'steel_wall',
        'plasteel_wall',
      ];
      for (const wallType of wallTypes) {
        const wGrid = makeBlankGrid(16, 16);
        setStructure(wGrid, 8, 7, wallType);
        // Adjacent tiles (7,7), (9,7), (7,8), (9,8) are open firing tiles
        const peekCover = computeDirectionalCoverPct(wGrid, { x: 8, y: 8 }, { x: 9, y: 2 });
        check(
          peekCover.coverPct === COVER_WALL_CORNER_PEEK_PCT &&
            peekCover.coverFraction === 0.75 &&
            peekCover.category === 'wall_corner_peek' &&
            peekCover.coverStructure === wallType &&
            peekCover.canPeekAndFire === true &&
            peekCover.peekTile !== null,
          `${wallType} corner-peek grants 75% directional cover via adjacent open firing tile (got ${peekCover.coverPct}%)`
        );
      }

      // Classic RimWorld Sandbag-Wall-Sandbag pillbox -> 75% wall corner-peek beats 55% sandbag
      const pillboxGrid = makeBlankGrid(16, 16);
      setStructure(pillboxGrid, 7, 7, 'sandbag');
      setStructure(pillboxGrid, 8, 7, 'stone_wall');
      setStructure(pillboxGrid, 9, 7, 'sandbag');
      const pillboxCover = computeDirectionalCoverPct(pillboxGrid, { x: 8, y: 8 }, { x: 8, y: 2 });
      check(
        pillboxCover.coverPct === 75 &&
          pillboxCover.category === 'wall_corner_peek' &&
          pillboxCover.canPeekAndFire === true &&
          pillboxCover.peekTile !== null &&
          hasFriendlyLineOfSight(pillboxGrid, pillboxCover.peekTile.x, pillboxCover.peekTile.y, 8, 2) === true,
        'Classic S-W-S pillbox grants 75% wall corner-peek cover with clear peek LoS over adjacent sandbag'
      );

      // Solid unbroken wall (no adjacent open firing tile) -> blocks LoS, cannot peek-fire
      const sealedGrid = makeBlankGrid(16, 16);
      setStructure(sealedGrid, 7, 7, 'stone_wall');
      setStructure(sealedGrid, 8, 7, 'stone_wall');
      setStructure(sealedGrid, 9, 7, 'stone_wall');
      const sealedCover = computeDirectionalCoverPct(sealedGrid, { x: 8, y: 8 }, { x: 8, y: 2 });
      check(
        sealedCover.blocksLineOfSight === true &&
          sealedCover.canPeekAndFire === false &&
          sealedCover.category === 'solid_wall_blocked' &&
          sealedCover.coverPct === 0 &&
          hasFriendlyLineOfSight(sealedGrid, 8, 8, 8, 2) === false,
        'Unbroken solid wall blocks line-of-sight and cannot grant active corner-peek cover'
      );
    }

    // =========================================================================
    // 3. 6 Authentic RimWorld Turrets + Mortar Artillery Catalog & Operations
    // =========================================================================
    {
      check(DEFENSE_TURRET_KINDS.length === 6, 'Exactly 6 authentic turret/artillery types defined');
      check(MORTAR_SHELL_KINDS.length === 4, 'Exactly 4 craftable mortar shell types defined (HE/EMP/Incendiary/Smoke)');

      // Verify exact catalog specs from RimWorld Security rules
      const mini = DEFENSE_TURRET_CATALOG.mini_turret;
      check(
        mini.powerDrawW === 80 &&
          mini.range === 12 &&
          mini.burstCount === 2 &&
          mini.rearmCost.steel === 12 &&
          mini.explosionRadius === 2.5,
        'mini_turret matches spec: 80W, range 12, burst 2, rearm 12 Steel, explosion radius 2.5'
      );

      const auto = DEFENSE_TURRET_CATALOG.autocannon_turret;
      check(
        auto.powerDrawW === 150 &&
          auto.range === 18 &&
          auto.burstCount === 3 &&
          auto.armorPenetration >= 0.4 &&
          auto.rearmCost.steel === 25 &&
          auto.explosionRadius === 3.2,
        'autocannon_turret matches spec: 150W, range 18, high-AP burst 3, rearm 25 Steel, explosion radius 3.2'
      );

      const slug = DEFENSE_TURRET_CATALOG.uranium_slug_turret;
      check(
        slug.powerDrawW === 200 &&
          slug.range === 24 &&
          slug.armorPenetration === 0.65 &&
          slug.stoppingPower >= 3.0 &&
          slug.explosionRadius === 2.5,
        'uranium_slug_turret matches spec: 200W, range 24, AP 0.65, high stopping power, explosion radius 2.5'
      );

      const foam = DEFENSE_TURRET_CATALOG.firefoam_turret;
      check(
        foam.powerDrawW === 60 &&
          foam.range === 10 &&
          foam.damagePerShot === 0 &&
          foam.lethal === false &&
          foam.explosionRadius === 0,
        'firefoam_turret matches spec: 60W, range 10, 0 lethal damage, non-explosive'
      );

      const rocket = DEFENSE_TURRET_CATALOG.rocketswarm_launcher;
      check(
        rocket.powerDrawW === 100 &&
          rocket.range === 16 &&
          rocket.singleUsePerReload === true &&
          (rocket.rearmCost.chemfuel ?? 0) > 0 &&
          (rocket.rearmCost.steel ?? 0) > 0,
        'rocketswarm_launcher matches spec: 100W, range 16, single-use salvo, manual Chemfuel+Steel reload'
      );

      const mortar = DEFENSE_TURRET_CATALOG.mortar_battery;
      check(
        mortar.powerDrawW === 0 &&
          mortar.requiresPower === false &&
          mortar.offlineDuringSolarFlare === false &&
          mortar.mapWide === true &&
          mortar.ignoresLineOfSight === true &&
          mortar.supportedShells.length === 4,
        'mortar_battery matches spec: 0W non-electric, map-wide indirect fire, 4 shell types'
      );

      // Build all 6 turrets with real resource debits & verify insufficient funds rejection
      const state = createInitialLayeredDefenseState();
      let pool = makeRichResources();

      const brokeBuild = buildDefenseTurret(state, 'mini_turret', 2, 2, { steel: 10, component: 0 });
      check(
        brokeBuild.ok === false &&
          brokeBuild.reason === 'insufficient_resources' &&
          brokeBuild.remainingResources.steel === 10 &&
          state.turrets.length === 0,
        'Building turret with insufficient steel/components fails cleanly with zero freebies'
      );

      const startSteel = pool.steel ?? 0;
      const bMini = buildDefenseTurret(state, 'mini_turret', 4, 12, pool);
      check(bMini.ok && Boolean(bMini.turret), 'Built mini_turret with real resource spend');
      pool = bMini.remainingResources;
      check(
        (pool.steel ?? 0) === startSteel - (mini.buildCost.steel ?? 0),
        'mini_turret debited exact build steel cost'
      );

      const bAuto = buildDefenseTurret(state, 'autocannon_turret', 10, 12, pool);
      pool = bAuto.remainingResources;
      const bSlug = buildDefenseTurret(state, 'uranium_slug_turret', 16, 12, pool);
      pool = bSlug.remainingResources;
      const bFoam = buildDefenseTurret(state, 'firefoam_turret', 20, 12, pool);
      pool = bFoam.remainingResources;
      const bRocket = buildDefenseTurret(state, 'rocketswarm_launcher', 10, 18, pool);
      pool = bRocket.remainingResources;
      const bMortar = buildDefenseTurret(state, 'mortar_battery', 4, 20, pool);
      pool = bMortar.remainingResources;

      check(
        bAuto.ok && bSlug.ok && bFoam.ok && bRocket.ok && bMortar.ok && state.turrets.length === 6,
        'All 6 distinct RimWorld turrets built cleanly with real resource debits'
      );

      // Power & Solar Flare gating on electric turrets vs 0W Mortar
      const dummyTarget: DefenseCombatantLike = {
        id: 'r-test',
        x: 4,
        y: 4,
        hp: 150,
        maxHp: 150,
        armorRating: 0.7,
        isMechanoid: true,
        factionArchetype: 'mechanoid',
      };
      const noPowerShot = fireDefenseTurret(state, bMini.turret!.id, {
        targets: [dummyTarget],
        gridPowered: false,
      });
      check(
        noPowerShot.ok === false && noPowerShot.reason === 'no_power',
        'Electric mini_turret refuses to fire during power blackout'
      );

      const flareShot = fireDefenseTurret(state, bAuto.turret!.id, {
        targets: [{ ...dummyTarget, x: 10, y: 4 }],
        gridPowered: true,
        solarFlareActive: true,
      });
      check(
        flareShot.ok === false && flareShot.reason === 'solar_flare',
        'Electric autocannon_turret goes offline during Solar Flare'
      );

      // Armor Penetration comparison (zero enemy nerfs: same full-armor 0.75 Mechanoid!)
      const mechForMini: DefenseCombatantLike = {
        id: 'mech-1',
        x: 4,
        y: 5,
        hp: 250,
        maxHp: 250,
        armorRating: 0.75,
        isMechanoid: true,
        factionArchetype: 'mechanoid',
      };
      const mechForAuto: DefenseCombatantLike = { ...mechForMini, id: 'mech-2', x: 10, y: 4 };
      const mechForSlug: DefenseCombatantLike = { ...mechForMini, id: 'mech-3', x: 16, y: 0 };

      const miniHit = fireDefenseTurret(state, bMini.turret!.id, { targets: [mechForMini], gridPowered: true });
      const autoHit = fireDefenseTurret(state, bAuto.turret!.id, { targets: [mechForAuto], gridPowered: true });
      const slugHit = fireDefenseTurret(state, bSlug.turret!.id, { targets: [mechForSlug], gridPowered: true });

      check(
        miniHit.ok && miniHit.shotsFired === 2 && miniHit.totalDamageDealt > 0,
        `Mini-turret fires 2-round burst (dealt ${miniHit.totalDamageDealt} vs 75% armor Mech)`
      );
      check(
        autoHit.ok &&
          autoHit.shotsFired === 3 &&
          autoHit.totalDamageDealt > miniHit.totalDamageDealt &&
          autoHit.hits[0].effectiveArmor < miniHit.hits[0].effectiveArmor,
        `Autocannon 3-round high-AP burst penetrates armor better than Mini-Turret (${autoHit.totalDamageDealt} > ${miniHit.totalDamageDealt})`
      );
      check(
        slugHit.ok &&
          slugHit.shotsFired === 1 &&
          slugHit.hits[0].effectiveArmor <= 0.11 &&
          slugHit.totalDamageDealt >= 55 &&
          (mechForSlug.staggerSeconds ?? 0) >= 1.5,
        `Uranium Slug Turret (0.65 AP) punches through 75% Mech armor at range 12+ with high stopping power (dealt ${slugHit.totalDamageDealt}, effArmor=${slugHit.hits[0].effectiveArmor})`
      );

      // Barrel rearming costs exact real steel (12 Steel for mini, 25 Steel for autocannon)
      bMini.turret!.ammoRemaining = 0;
      const miniEmptyFire = fireDefenseTurret(state, bMini.turret!.id, { targets: [mechForMini] });
      check(
        miniEmptyFire.ok === false && miniEmptyFire.reason === 'needs_rearm',
        'Depleted mini_turret cannot fire until barrel is rearmed'
      );
      const miniBrokeRearm = rearmDefenseTurret(state, bMini.turret!.id, { steel: 11 });
      check(
        miniBrokeRearm.ok === false && miniBrokeRearm.reason === 'insufficient_resources',
        'Mini-turret refuses barrel rearm with only 11 Steel (requires 12 Steel)'
      );
      const miniRearm = rearmDefenseTurret(state, bMini.turret!.id, { steel: 12 });
      check(
        miniRearm.ok === true &&
          miniRearm.spent.steel === 12 &&
          miniRearm.remainingResources.steel === 0 &&
          bMini.turret!.ammoRemaining === mini.barrelCapacity,
        'Mini-turret barrel rearm spends exact 12 Steel and restores full barrel capacity'
      );

      bAuto.turret!.ammoRemaining = 0;
      const autoRearm = rearmDefenseTurret(state, bAuto.turret!.id, { steel: 25 });
      check(
        autoRearm.ok === true &&
          autoRearm.spent.steel === 25 &&
          autoRearm.remainingResources.steel === 0 &&
          bAuto.turret!.ammoRemaining === auto.barrelCapacity,
        'Autocannon barrel rearm spends exact 25 Steel and restores full barrel capacity'
      );

      // Firefoam Turret: extinguishes nearby fire, blocks wildfire spread, deals ZERO lethal damage
      const fires: ActiveFireTile[] = [
        { x: 20, y: 6, intensity: 0.9 },
        { x: 21, y: 7, intensity: 0.8 },
        { x: 3, y: 3, intensity: 0.9 }, // Out of range
      ];
      const bystanderRaider: DefenseCombatantLike = { id: 'bystander', x: 20, y: 6, hp: 100, maxHp: 100 };
      const foamRes = fireDefenseTurret(state, bFoam.turret!.id, {
        activeFires: fires,
        targets: [bystanderRaider],
        gridPowered: true,
      });
      check(
        foamRes.ok === true &&
          foamRes.totalDamageDealt === 0 &&
          bystanderRaider.hp === 100 &&
          foamRes.extinguishedFires.length === 2 &&
          fires[0].intensity === 0 &&
          fires[1].intensity === 0 &&
          fires[2].intensity === 0.9 &&
          isTileProtectedByFirefoam(state, 20, 6) === true &&
          canWildfireSpreadToTile(state, 20, 6) === false,
        'Firefoam Turret extinguishes nearby fires, blocks wildfire spread, and inflicts strictly 0 lethal damage'
      );

      // Rocketswarm Launcher: single-use area salvo against dense Viking formation + manual Chemfuel+Steel reload
      const vikingCluster: DefenseCombatantLike[] = [
        { id: 'v1', x: 10, y: 10, hp: 110, maxHp: 110, armorRating: 0.25, factionArchetype: 'viking' },
        { id: 'v2', x: 11, y: 10, hp: 110, maxHp: 110, armorRating: 0.25, factionArchetype: 'viking' },
        { id: 'v3', x: 9, y: 11, hp: 110, maxHp: 110, armorRating: 0.25, factionArchetype: 'viking' },
      ];
      const salvo1 = fireDefenseTurret(state, bRocket.turret!.id, {
        targets: vikingCluster,
        targetPoint: { x: 10, y: 10 },
        gridPowered: true,
      });
      check(
        salvo1.ok === true &&
          salvo1.hits.length === 3 &&
          salvo1.totalDamageDealt > 120 &&
          salvo1.needsManualReloadAfter === true &&
          bRocket.turret!.needsManualReload === true &&
          bRocket.turret!.ammoRemaining === 0,
        `Rocketswarm Launcher shreds dense 3-raider Viking formation (damage=${salvo1.totalDamageDealt}) and switches to manual reload`
      );

      // Cannot fire again until manually reloaded with Chemfuel + Steel
      bRocket.turret!.cooldownRemaining = 0;
      const salvoBlocked = fireDefenseTurret(state, bRocket.turret!.id, {
        targets: [{ id: 'v4', x: 10, y: 10, hp: 100, maxHp: 100 }],
        gridPowered: true,
      });
      check(
        salvoBlocked.ok === false && salvoBlocked.reason === 'needs_manual_reload',
        'Rocketswarm Launcher refuses second salvo before manual Chemfuel+Steel reload'
      );

      const rocketBrokeReload = rearmDefenseTurret(state, bRocket.turret!.id, { steel: 40, chemfuel: 10 });
      check(
        rocketBrokeReload.ok === false && rocketBrokeReload.reason === 'insufficient_resources',
        'Rocketswarm manual reload requires BOTH Chemfuel and Steel (rejects missing Chemfuel)'
      );
      const rocketReload = rearmDefenseTurret(state, bRocket.turret!.id, { chemfuel: 45, steel: 40 });
      check(
        rocketReload.ok === true &&
          rocketReload.spent.chemfuel === 45 &&
          rocketReload.spent.steel === 40 &&
          bRocket.turret!.needsManualReload === false &&
          bRocket.turret!.ammoRemaining === 1,
        'Rocketswarm manual reload debits exact Chemfuel + Steel and re-arms launcher'
      );

      // Mortar Battery: 0W works during blackout + solar flare, requires real crafted shells, fires all 4 shell types
      const noShellShot = fireDefenseTurret(state, bMortar.turret!.id, {
        shellKind: 'he',
        targetPoint: { x: 22, y: 2 },
        gridPowered: false,
        solarFlareActive: true,
      });
      check(
        noShellShot.ok === false && noShellShot.reason === 'no_shells',
        'Mortar Battery refuses to fire without real crafted shells (zero free ammo)'
      );

      // Craft 1 of each shell type using real resources
      const brokeShell = craftMortarShell(state, 'emp', 1, { steel: 15, component: 0 });
      check(brokeShell.ok === false && brokeShell.reason === 'insufficient_resources', 'EMP shell crafting enforces component cost');

      for (const sKind of MORTAR_SHELL_KINDS) {
        const craft = craftMortarShell(state, sKind, 1, pool);
        check(craft.ok && craft.newStockpile === 1, `Crafted 1 ${sKind} mortar shell with real cost debit`);
        pool = craft.remainingResources;
      }

      // Build solid wall directly between mortar and distant map-wide target to prove indirect fire ignores LoS!
      const mortarGrid = makeBlankGrid(40, 40);
      for (let x = 0; x < 40; x++) setStructure(mortarGrid, x, 15, 'stone_wall');

      // 1) HE shell during blackout & solar flare at map-wide distance (30+ tiles away!)
      const siegeKnight: DefenseCombatantLike = {
        id: 'knight-1',
        x: 34,
        y: 2,
        hp: 140,
        maxHp: 140,
        armorRating: 0.45,
        factionArchetype: 'kingdom',
      };
      const heShot = fireDefenseTurret(state, bMortar.turret!.id, {
        grid: mortarGrid,
        shellKind: 'he',
        targets: [siegeKnight],
        targetPoint: { x: 34, y: 2 },
        gridPowered: false,
        solarFlareActive: true,
        operatorShootingSkill: 16,
        seed: 39101,
      });
      check(
        heShot.ok === true &&
          heShot.shellConsumed === 'he' &&
          state.shellStockpile.he === 0 &&
          heShot.totalDamageDealt > 0 &&
          siegeKnight.hp < 140,
        `0W Mortar fired HE shell map-wide over solid walls during blackout+solar flare (dealt ${heShot.totalDamageDealt})`
      );

      // Verify deterministic mortar scatter for same seed
      const stateDetA = createInitialLayeredDefenseState();
      const stateDetB = createInitialLayeredDefenseState();
      buildDefenseTurret(stateDetA, 'mortar_battery', 4, 20, makeRichResources());
      buildDefenseTurret(stateDetB, 'mortar_battery', 4, 20, makeRichResources());
      craftMortarShell(stateDetA, 'he', 1, makeRichResources());
      craftMortarShell(stateDetB, 'he', 1, makeRichResources());
      const detA = fireDefenseTurret(stateDetA, stateDetA.turrets[0].id, {
        shellKind: 'he',
        targetPoint: { x: 30, y: 4 },
        seed: 77777,
      });
      const detB = fireDefenseTurret(stateDetB, stateDetB.turrets[0].id, {
        shellKind: 'he',
        targetPoint: { x: 30, y: 4 },
        seed: 77777,
      });
      check(
        detA.impactPoint?.x === detB.impactPoint?.x && detA.impactPoint?.y === detB.impactPoint?.y,
        'Mortar scatter is 100% deterministic for identical seeds'
      );

      // 2) EMP shell stuns Mechanoid + strips Spacer Shield Belt
      bMortar.turret!.cooldownRemaining = 0;
      const empMech: DefenseCombatantLike = {
        id: 'm-emp',
        x: 30,
        y: 4,
        hp: 200,
        maxHp: 200,
        isMechanoid: true,
        factionArchetype: 'mechanoid',
      };
      const empSpacer: DefenseCombatantLike = {
        id: 's-emp',
        x: 31,
        y: 4,
        hp: 100,
        maxHp: 100,
        factionArchetype: 'spacer',
        hasShieldBelt: true,
        shieldBeltHp: 120,
      };
      const empShot = fireDefenseTurret(state, bMortar.turret!.id, {
        shellKind: 'emp',
        targets: [empMech, empSpacer],
        targetPoint: { x: 30.5, y: 4 },
        operatorShootingSkill: 18,
        seed: 39102,
      });
      check(
        empShot.ok === true &&
          empShot.totalDamageDealt === 0 &&
          (empMech.empStunSeconds ?? 0) >= 15 &&
          empSpacer.shieldBeltHp === 0 &&
          (empSpacer.shieldBeltDisabledSeconds ?? 0) > 0,
        'Mortar EMP shell stuns Mechanoid and strips Spacer shield belt with 0 flesh damage'
      );

      // 3) Incendiary shell ignites raiders & ground tiles
      bMortar.turret!.cooldownRemaining = 0;
      const fireRaider: DefenseCombatantLike = {
        id: 'r-burn',
        x: 28,
        y: 6,
        hp: 100,
        maxHp: 100,
        factionArchetype: 'viking',
      };
      const mortarFires: ActiveFireTile[] = [];
      const incShot = fireDefenseTurret(state, bMortar.turret!.id, {
        shellKind: 'incendiary',
        targets: [fireRaider],
        activeFires: mortarFires,
        targetPoint: { x: 28, y: 6 },
        operatorShootingSkill: 18,
        seed: 39103,
      });
      check(
        incShot.ok === true &&
          incShot.ignitedTiles.length >= 3 &&
          mortarFires.length >= 3 &&
          (fireRaider.ignitedSeconds ?? 0) > 0,
        'Mortar Incendiary shell ignites Viking raiders and spawns fire tiles'
      );

      // 4) Smoke shell drops tactical smoke cloud (-45% accuracy)
      bMortar.turret!.cooldownRemaining = 0;
      const smokeShot = fireDefenseTurret(state, bMortar.turret!.id, {
        shellKind: 'smoke',
        targetPoint: { x: 20, y: 4 },
        operatorShootingSkill: 18,
        seed: 39104,
      });
      check(
        smokeShot.ok === true &&
          Boolean(smokeShot.createdSmokeCloud) &&
          smokeShot.createdSmokeCloud!.accuracyPenaltyPct === SMOKE_RANGED_ACCURACY_PENALTY_PCT,
        'Mortar Smoke shell deploys a -45% ranged accuracy smoke cloud'
      );
    }

    // =========================================================================
    // 4. Turret Chain-Explosion Risk (Triggered When Touching vs Prevented by Blast Wall)
    // =========================================================================
    {
      // A) Touching turrets (dist = 1) -> chain explosion triggers real damage!
      const sTouch = createInitialLayeredDefenseState();
      const t1 = buildDefenseTurret(sTouch, 'mini_turret', 5, 5, makeRichResources()).turret!;
      const t2 = buildDefenseTurret(sTouch, 'mini_turret', 6, 5, makeRichResources()).turret!;
      const chainTouch = evaluateTurretChainExplosion(sTouch, t1.id, makeBlankGrid(16, 16));
      check(
        chainTouch.exploded === true &&
          chainTouch.chainTriggered === true &&
          chainTouch.damagedTurrets.length === 1 &&
          chainTouch.damagedTurrets[0].targetTurretId === t2.id &&
          t2.hp < t2.maxHp,
        `Touching turret destruction triggers real chain blast damage (t2 hp: ${t2.hp}/${t2.maxHp})`
      );

      // B) 2 tiles apart with EMPTY tile or WOOD wall -> NOT shielded, triggers chain blast!
      const sWood = createInitialLayeredDefenseState();
      const w1 = buildDefenseTurret(sWood, 'mini_turret', 5, 5, makeRichResources()).turret!;
      const w2 = buildDefenseTurret(sWood, 'mini_turret', 7, 5, makeRichResources()).turret!;
      const woodGrid = makeBlankGrid(16, 16);
      setStructure(woodGrid, 6, 5, 'wood_wall');
      const chainWood = evaluateTurretChainExplosion(sWood, w1.id, woodGrid);
      check(
        chainWood.chainTriggered === true && w2.hp < w2.maxHp,
        'Wood wall does NOT qualify as a stone/steel blast wall — turret 2 tiles away takes chain blast damage'
      );

      // C) 2 tiles apart separated by STONE, STEEL, or PLASTEEL blast wall -> PREVENTED!
      for (const blastWall of ['stone_wall', 'steel_wall', 'plasteel_wall'] as const) {
        const sShield = createInitialLayeredDefenseState();
        const a = buildDefenseTurret(sShield, 'autocannon_turret', 5, 5, makeRichResources()).turret!;
        const b = buildDefenseTurret(sShield, 'mini_turret', 7, 5, makeRichResources()).turret!;
        const shieldGrid = makeBlankGrid(16, 16);
        setStructure(shieldGrid, 6, 5, blastWall);
        const chainShield = evaluateTurretChainExplosion(sShield, a.id, shieldGrid);
        check(
          chainShield.exploded === true &&
            chainShield.chainTriggered === false &&
            chainShield.shieldedTurretIds.includes(b.id) &&
            b.hp === b.maxHp,
          `${blastWall} blast wall prevents turret chain-explosion damage on adjacent turret 2 tiles away`
        );
      }

      // D) Cascading multi-turret chain detonation when touching turrets are weakened
      const sCascade = createInitialLayeredDefenseState();
      const c1 = buildDefenseTurret(sCascade, 'autocannon_turret', 5, 5, makeRichResources()).turret!;
      const c2 = buildDefenseTurret(sCascade, 'mini_turret', 6, 5, makeRichResources()).turret!;
      const c3 = buildDefenseTurret(sCascade, 'mini_turret', 7, 5, makeRichResources()).turret!;
      c2.hp = 40; // Below autocannon blast damage -> will detonate and cascade into c3!
      const cascadeRes = evaluateTurretChainExplosion(sCascade, c1.id, makeBlankGrid(16, 16));
      check(
        cascadeRes.cascadeDepth >= 1 &&
          cascadeRes.destroyedTurretIds.includes(c2.id) &&
          c2.destroyed === true &&
          c3.hp < c3.maxHp,
        `Unshielded touching turret line cascades secondary detonation into 3rd turret (cascadeDepth=${cascadeRes.cascadeDepth})`
      );

      // E) Safe spacing (> explosionRadius) -> zero chain damage
      const sSafe = createInitialLayeredDefenseState();
      const far1 = buildDefenseTurret(sSafe, 'mini_turret', 2, 5, makeRichResources()).turret!;
      const far2 = buildDefenseTurret(sSafe, 'mini_turret', 6, 5, makeRichResources()).turret!;
      const safeRes = evaluateTurretChainExplosion(sSafe, far1.id, makeBlankGrid(16, 16));
      check(
        safeRes.exploded === true && safeRes.chainTriggered === false && far2.hp === far2.maxHp,
        'Properly spaced turrets (4 tiles apart) suffer 0 chain explosion damage'
      );

      // F) Firefoam turret does NOT explode on destruction — releases firefoam instead
      const sFoamDeath = createInitialLayeredDefenseState();
      const f1 = buildDefenseTurret(sFoamDeath, 'firefoam_turret', 5, 5, makeRichResources()).turret!;
      const fNeighbor = buildDefenseTurret(sFoamDeath, 'mini_turret', 6, 5, makeRichResources()).turret!;
      const foamDeathRes = evaluateTurretChainExplosion(sFoamDeath, f1.id, makeBlankGrid(16, 16));
      check(
        foamDeathRes.exploded === false &&
          fNeighbor.hp === fNeighbor.maxHp &&
          isTileProtectedByFirefoam(sFoamDeath, 5, 5) === true,
        'Destroyed Firefoam Turret never chain-explodes and leaves protective firefoam'
      );
    }

    // =========================================================================
    // 5. Spike Traps (Material-Scaled) & 5 Authentic IED Mines
    // =========================================================================
    {
      check(DEFENSE_TRAP_KINDS.length === 6, 'DEFENSE_TRAP_CATALOG contains Spike Trap + all 5 IED types');

      // Material-scaled Spike Trap damage & AP (Wood < Stone < Steel < Plasteel)
      check(
        SPIKE_TRAP_MATERIALS.wood.sharpDamage < SPIKE_TRAP_MATERIALS.stone.sharpDamage &&
          SPIKE_TRAP_MATERIALS.stone.sharpDamage < SPIKE_TRAP_MATERIALS.steel.sharpDamage &&
          SPIKE_TRAP_MATERIALS.steel.sharpDamage < SPIKE_TRAP_MATERIALS.plasteel.sharpDamage &&
          SPIKE_TRAP_MATERIALS.wood.armorPenetration < SPIKE_TRAP_MATERIALS.stone.armorPenetration &&
          SPIKE_TRAP_MATERIALS.stone.armorPenetration < SPIKE_TRAP_MATERIALS.steel.armorPenetration &&
          SPIKE_TRAP_MATERIALS.steel.armorPenetration < SPIKE_TRAP_MATERIALS.plasteel.armorPenetration,
        'Spike trap sharp damage & AP scale strictly across Wood < Stone < Steel < Plasteel'
      );

      const sTraps = createInitialLayeredDefenseState();
      let pool = makeRichResources();

      const woodTrap = buildDefenseTrap(sTraps, 'spike_trap', 2, 5, pool, 'wood');
      pool = woodTrap.remainingResources;
      const stoneTrap = buildDefenseTrap(sTraps, 'spike_trap', 4, 5, pool, 'stone');
      pool = stoneTrap.remainingResources;
      const steelTrap = buildDefenseTrap(sTraps, 'spike_trap', 6, 5, pool, 'steel');
      pool = steelTrap.remainingResources;

      check(
        woodTrap.ok &&
          woodTrap.spent.wood === 45 &&
          stoneTrap.ok &&
          stoneTrap.spent.stone === 45 &&
          steelTrap.ok &&
          steelTrap.spent.steel === 45,
        'Spike traps debit real material-specific build costs (Wood/Stone/Steel)'
      );

      // Trigger against identical armored knights (armor 0.35) -> strictly increasing real damage!
      const kWood: DefenseCombatantLike = { id: 'kw', x: 2, y: 5, hp: 150, maxHp: 150, armorRating: 0.35 };
      const kStone: DefenseCombatantLike = { id: 'ks', x: 4, y: 5, hp: 150, maxHp: 150, armorRating: 0.35 };
      const kSteel: DefenseCombatantLike = { id: 'kst', x: 6, y: 5, hp: 150, maxHp: 150, armorRating: 0.35 };

      const trigWood = triggerDefenseTrap(sTraps, woodTrap.trap!.id, [kWood]);
      const trigStone = triggerDefenseTrap(sTraps, stoneTrap.trap!.id, [kStone]);
      const trigSteel = triggerDefenseTrap(sTraps, steelTrap.trap!.id, [kSteel]);

      check(
        trigWood.ok &&
          trigStone.ok &&
          trigSteel.ok &&
          trigWood.totalDamageDealt < trigStone.totalDamageDealt &&
          trigStone.totalDamageDealt < trigSteel.totalDamageDealt,
        `Material-scaled Spike Trap damage strictly increases vs armored knight (Wood=${trigWood.totalDamageDealt} < Stone=${trigStone.totalDamageDealt} < Steel=${trigSteel.totalDamageDealt})`
      );

      // Sprung trap cannot double-trigger and requires real materials to rearm
      const doubleTrig = triggerDefenseTrap(sTraps, steelTrap.trap!.id, [kSteel]);
      check(
        doubleTrig.ok === false && doubleTrig.reason === 'already_triggered',
        'Sprung spike trap cannot trigger twice for free'
      );
      const brokeRearmTrap = rearmDefenseTrap(sTraps, steelTrap.trap!.id, { steel: 5 });
      check(
        brokeRearmTrap.ok === false && brokeRearmTrap.reason === 'insufficient_resources',
        'Rearming steel spike trap fails when Steel is insufficient'
      );
      const okRearmTrap = rearmDefenseTrap(sTraps, steelTrap.trap!.id, { steel: 30 });
      check(
        okRearmTrap.ok === true &&
          okRearmTrap.spent.steel === 30 &&
          steelTrap.trap!.armed === true,
        'Rearming steel spike trap spends exact 30 Steel and re-arms trap'
      );

      // IED 1: High-Explosive IED (Steel + Chemfuel)
      const heBuild = buildDefenseTrap(sTraps, 'ied_he', 10, 5, pool);
      pool = heBuild.remainingResources;
      check(
        heBuild.ok && (heBuild.spent.steel ?? 0) > 0 && (heBuild.spent.chemfuel ?? 0) > 0,
        'HE IED spends real Steel + Chemfuel'
      );
      const breachers: DefenseCombatantLike[] = [
        { id: 'br1', x: 10, y: 5, hp: 120, maxHp: 120, armorRating: 0.3 },
        { id: 'br2', x: 11, y: 6, hp: 120, maxHp: 120, armorRating: 0.3 },
      ];
      const heTrig = triggerDefenseTrap(sTraps, heBuild.trap!.id, breachers);
      check(
        heTrig.ok && heTrig.hits.length === 2 && breachers[0].hp < 80 && breachers[1].hp < 90,
        `HE IED blasts multiple breachers in radius (totalDamage=${heTrig.totalDamageDealt})`
      );

      // IED 2: EMP IED -> Stuns Mechanoids & disables Spacer Shield Belts!
      const empBuild = buildDefenseTrap(sTraps, 'ied_emp', 14, 5, pool);
      pool = empBuild.remainingResources;
      const mechUnit: DefenseCombatantLike = {
        id: 'centipede',
        x: 14,
        y: 5,
        hp: 320,
        maxHp: 320,
        armorRating: 0.72,
        isMechanoid: true,
        factionArchetype: 'mechanoid',
      };
      const spacerUnit: DefenseCombatantLike = {
        id: 'spacer-commando',
        x: 16,
        y: 5,
        hp: 100,
        maxHp: 100,
        factionArchetype: 'spacer',
        hasShieldBelt: true,
        shieldBeltHp: 150,
      };
      const tribalUnit: DefenseCombatantLike = {
        id: 'viking-flesh',
        x: 15,
        y: 5,
        hp: 100,
        maxHp: 100,
        factionArchetype: 'viking',
      };
      const empTrig = triggerDefenseTrap(sTraps, empBuild.trap!.id, [mechUnit, spacerUnit, tribalUnit]);
      check(
        empTrig.ok &&
          empTrig.totalDamageDealt === 0 &&
          (mechUnit.empStunSeconds ?? 0) === 20 &&
          spacerUnit.shieldBeltHp === 0 &&
          (spacerUnit.shieldBeltDisabledSeconds ?? 0) >= 20 &&
          (tribalUnit.empStunSeconds ?? 0) === 0,
        'EMP IED stuns Mechanoids (20s), strips Spacer Shield Belts to 0 HP, and does not stun unshielded flesh raiders'
      );

      // IED 3: Firefoam IED -> auto-triggers on nearby fire & extinguishes all fire in 4-tile radius!
      const foamIedBuild = buildDefenseTrap(sTraps, 'ied_firefoam', 10, 12, pool);
      pool = foamIedBuild.remainingResources;
      const activeFires: ActiveFireTile[] = [
        { x: 11, y: 12, intensity: 0.9 }, // dist 1 (triggers auto-pop!)
        { x: 14, y: 12, intensity: 0.8 }, // dist 4 (inside 4-tile extinguish radius!)
        { x: 10, y: 8, intensity: 0.7 }, // dist 4 (inside 4-tile extinguish radius!)
        { x: 15, y: 12, intensity: 0.9 }, // dist 5 (outside 4-tile radius!)
      ];
      const stepRes = stepLayeredDefenseEffects(sTraps, 1, activeFires);
      check(
        DEFENSE_TRAP_CATALOG.ied_firefoam.extinguishRadius === IED_FIREFOAM_EXTINGUISH_RADIUS &&
          stepRes.autoTriggeredFirefoamIds.includes(foamIedBuild.trap!.id) &&
          activeFires[0].intensity === 0 &&
          activeFires[1].intensity === 0 &&
          activeFires[2].intensity === 0 &&
          activeFires[3].intensity === 0.9 &&
          canWildfireSpreadToTile(sTraps, 13, 12) === false,
        'Firefoam IED auto-triggers on fire, extinguishes exact 4-tile radius, and blocks wildfire spread'
      );

      // IED 4: Incendiary IED -> ignites raiders & chokes corridor with flames
      const incBuild = buildDefenseTrap(sTraps, 'ied_incendiary', 18, 12, pool);
      pool = incBuild.remainingResources;
      const corridorRaider: DefenseCombatantLike = {
        id: 'corridor-viking',
        x: 18,
        y: 12,
        hp: 100,
        maxHp: 100,
        factionArchetype: 'viking',
      };
      const corridorFires: ActiveFireTile[] = [];
      const incTrig = triggerDefenseTrap(sTraps, incBuild.trap!.id, [corridorRaider], corridorFires);
      check(
        incTrig.ok &&
          (corridorRaider.ignitedSeconds ?? 0) >= 10 &&
          corridorRaider.hp < 100 &&
          incTrig.ignitedTiles.length >= 4 &&
          corridorFires.length >= 4,
        'Incendiary IED ignites raiders and chokes corridors with fire tiles'
      );

      // IED 5: Smoke IED -> drops tactical smoke cloud reducing enemy ranged accuracy by -45%!
      const smokeBuild = buildDefenseTrap(sTraps, 'ied_smoke', 6, 16, pool);
      pool = smokeBuild.remainingResources;
      const smokeTrig = triggerDefenseTrap(sTraps, smokeBuild.trap!.id, []);
      check(
        smokeTrig.ok &&
          smokeTrig.totalDamageDealt === 0 &&
          Boolean(smokeTrig.createdSmokeCloud) &&
          isTileInSmokeCloud(sTraps, 6, 16) === true,
        'Smoke IED deploys non-lethal tactical smoke cloud'
      );

      const accOpenNoSmoke = computeEffectiveRangedAccuracy(
        80,
        0,
        createInitialLayeredDefenseState(),
        { x: 6, y: 10 },
        { x: 6, y: 19 }
      );
      const accThroughSmoke = computeEffectiveRangedAccuracy(
        80,
        0,
        sTraps,
        { x: 6, y: 10 },
        { x: 6, y: 19 }
      );
      const accSmokePlusCornerPeek = computeEffectiveRangedAccuracy(
        80,
        75,
        sTraps,
        { x: 6, y: 10 },
        { x: 6, y: 19 }
      );
      check(
        accOpenNoSmoke.effectiveAccuracyPct === 80 &&
          accThroughSmoke.inSmoke === true &&
          accThroughSmoke.smokePenaltyPct === 45 &&
          accThroughSmoke.effectiveAccuracyPct === 44 &&
          accSmokePlusCornerPeek.effectiveAccuracyPct === 11,
        `Smoke IED reduces enemy ranged accuracy by exact -45% (80% -> ${accThroughSmoke.effectiveAccuracyPct}%; +75% corner-peek -> ${accSmokePlusCornerPeek.effectiveAccuracyPct}%)`
      );

      // Smoke cloud expires naturally when stepped past duration
      const expireStep = stepLayeredDefenseEffects(sTraps, 35, []);
      check(
        expireStep.expiredSmokeCount >= 1 && isTileInSmokeCloud(sTraps, 6, 16) === false,
        'Tactical smoke cloud dissipates cleanly after duration expires'
      );
    }

    // =========================================================================
    // 6. Layered Defense Architecture Evaluator (`evaluateColonyDefenseArchitecture`)
    // =========================================================================
    {
      // A) Weak / dangerous layout: touching turrets, 0 cover, power deficit, no EMP/anti-armor
      const weakState = createInitialLayeredDefenseState();
      buildDefenseTurret(weakState, 'mini_turret', 5, 5, makeRichResources());
      buildDefenseTurret(weakState, 'mini_turret', 6, 5, makeRichResources()); // Touching!
      const weakReport = evaluateColonyDefenseArchitecture({
        defenseState: weakState,
        grid: makeBlankGrid(20, 20),
        availablePowerW: 100, // Deficit: needs 160W!
      });

      check(
        weakReport.unsafeTurretPairs.length === 1 &&
          weakReport.unsafeTurretPairs[0].touching === true &&
          weakReport.unsafeTurretPairs[0].riskLevel === 'critical',
        'Architecture evaluator flags touching turrets as critical chain-explosion hazard'
      );
      check(
        weakReport.powerAudit.totalTurretPowerDrawW === 160 &&
          weakReport.powerAudit.powerDeficitW === 60 &&
          weakReport.subscores.perimeterCoverScore === 0 &&
          weakReport.subscores.empAndCounterTechScore === 0 &&
          weakReport.overallScore < 45 &&
          (weakReport.grade === 'D' || weakReport.grade === 'F'),
        `Weak touching-turret colony receives low grade & flags cover/EMP/power gaps (score=${weakReport.overallScore}, grade=${weakReport.grade})`
      );
      check(
        weakReport.recommendations.some((r) => r.priority === 'critical' && r.category === 'spacing') &&
          weakReport.recommendations.some((r) => r.category === 'cover') &&
          weakReport.recommendations.some((r) => r.category === 'emp_counter') &&
          weakReport.recommendations.every(
            (r) => !/[a-z]+_[a-z]+/.test(`${r.title} ${r.detail} ${r.suggestedAction}`)
          ),
        'Recommendations are concrete, actionable 100% English with zero raw snake_case identifiers'
      );

      // B) Well-designed RimWorld layered fortress: S-W-S pillboxes, blast-walled turrets,
      //    Autocannon + Uranium Slug + Firefoam + Rocketswarm + 0W Mortar + full shells + traps/IEDs
      const fortGrid = makeBlankGrid(28, 28);
      // Alternating Wall-Sandbag-Wall corner-peek bunker line along y=8
      for (let x = 4; x <= 18; x += 2) {
        setStructure(fortGrid, x, 8, 'stone_wall');
        setStructure(fortGrid, x + 1, 8, 'sandbag');
      }
      // Stone blast walls between turrets on y=11
      setStructure(fortGrid, 6, 11, 'stone_wall');
      setStructure(fortGrid, 10, 11, 'steel_wall');
      setStructure(fortGrid, 14, 11, 'stone_wall');

      const fortState = createInitialLayeredDefenseState();
      let fortPool = makeRichResources();
      const fortBuilds = [
        buildDefenseTurret(fortState, 'mini_turret', 5, 11, fortPool),
        buildDefenseTurret(fortState, 'autocannon_turret', 7, 11, fortPool),
        buildDefenseTurret(fortState, 'uranium_slug_turret', 11, 11, fortPool),
        buildDefenseTurret(fortState, 'rocketswarm_launcher', 15, 11, fortPool),
        buildDefenseTurret(fortState, 'firefoam_turret', 19, 11, fortPool),
        buildDefenseTurret(fortState, 'mortar_battery', 10, 18, fortPool),
      ];
      check(fortBuilds.every((b) => b.ok), 'Built full 6-type layered fortress');
      for (const sKind of MORTAR_SHELL_KINDS) {
        craftMortarShell(fortState, sKind, 3, makeRichResources());
      }
      buildDefenseTrap(fortState, 'spike_trap', 6, 5, makeRichResources(), 'steel');
      buildDefenseTrap(fortState, 'spike_trap', 8, 5, makeRichResources(), 'steel');
      buildDefenseTrap(fortState, 'ied_he', 10, 5, makeRichResources());
      buildDefenseTrap(fortState, 'ied_emp', 12, 5, makeRichResources());
      buildDefenseTrap(fortState, 'ied_firefoam', 14, 10, makeRichResources());
      buildDefenseTrap(fortState, 'ied_incendiary', 14, 5, makeRichResources());
      buildDefenseTrap(fortState, 'ied_smoke', 16, 6, makeRichResources());

      const fortReport = evaluateColonyDefenseArchitecture({
        defenseState: fortState,
        grid: fortGrid,
        availablePowerW: 900,
      });

      check(
        fortReport.unsafeTurretPairs.length === 0 &&
          fortReport.subscores.turretSpacingSafetyScore === 100 &&
          fortReport.coverAudit.wallCornerPeekPositions >= 4 &&
          fortReport.coverAudit.lowCoverTileCount >= 6,
        `Blast-walled layered fortress has 0 unsafe turret pairs & strong cover (spacing=${fortReport.subscores.turretSpacingSafetyScore}, cover=${fortReport.subscores.perimeterCoverScore})`
      );
      check(
        fortReport.overallScore >= 85 &&
          (fortReport.grade === 'A' || fortReport.grade === 'S') &&
          fortReport.factionMatchups.kingdom.status === 'strong' &&
          fortReport.factionMatchups.viking.status === 'strong' &&
          fortReport.factionMatchups.spacer.status === 'strong' &&
          fortReport.factionMatchups.mechanoid.status === 'strong',
        `Layered fortress achieves Grade ${fortReport.grade} (${fortReport.overallScore}/100) and strong readiness across Kingdom, Viking, Spacer & Mechanoid raids`
      );
    }

    // =========================================================================
    // 7. Armor Penetration Math Sanity & Compact < 4 KB Serialization Round-Trip
    // =========================================================================
    {
      const lowAp = computeArmorMitigatedDamage(50, 0.1, 0.8);
      const highAp = computeArmorMitigatedDamage(50, 0.65, 0.8);
      check(
        highAp.finalDamage > lowAp.finalDamage && highAp.effectiveArmor < lowAp.effectiveArmor,
        `Higher AP genuinely deals more damage without nerfing enemy armor (AP 0.65 -> ${highAp.finalDamage} vs AP 0.10 -> ${lowAp.finalDamage})`
      );

      // Realistic fortress round-trip serialization
      const saveState = createInitialLayeredDefenseState();
      buildDefenseTurret(saveState, 'mini_turret', 4, 8, makeRichResources());
      buildDefenseTurret(saveState, 'autocannon_turret', 8, 8, makeRichResources());
      buildDefenseTurret(saveState, 'uranium_slug_turret', 12, 8, makeRichResources());
      buildDefenseTurret(saveState, 'firefoam_turret', 16, 8, makeRichResources());
      buildDefenseTurret(saveState, 'rocketswarm_launcher', 20, 8, makeRichResources());
      buildDefenseTurret(saveState, 'mortar_battery', 10, 16, makeRichResources());
      craftMortarShell(saveState, 'he', 5, makeRichResources());
      craftMortarShell(saveState, 'emp', 4, makeRichResources());
      craftMortarShell(saveState, 'incendiary', 3, makeRichResources());
      craftMortarShell(saveState, 'smoke', 2, makeRichResources());
      buildDefenseTrap(saveState, 'spike_trap', 5, 4, makeRichResources(), 'steel');
      buildDefenseTrap(saveState, 'ied_emp', 7, 4, makeRichResources());
      const smkTrap = buildDefenseTrap(saveState, 'ied_smoke', 9, 4, makeRichResources()).trap!;
      triggerDefenseTrap(saveState, smkTrap.id, []);

      const serialized = serializeLayeredDefenseState(saveState);
      const byteSize = new TextEncoder().encode(serialized).length;
      const restored = deserializeLayeredDefenseState(serialized);

      check(
        byteSize < LAYERED_DEFENSE_MAX_SAVE_BYTES &&
          restored.turrets.length === 6 &&
          restored.traps.length === 3 &&
          restored.shellStockpile.he === 5 &&
          restored.shellStockpile.emp === 4 &&
          restored.shellStockpile.incendiary === 3 &&
          restored.shellStockpile.smoke === 2 &&
          restored.smokeClouds.length === 1 &&
          restored.traps.find((tr) => tr.id === smkTrap.id)?.armed === false,
        `Realistic fortress serializes losslessly in ${byteSize} bytes (< 4 KB budget)`
      );

      // Extreme stress test: 60 turrets + 90 traps + 20 smoke clouds + 20 firefoam zones STILL < 4 KB!
      const stressState = createInitialLayeredDefenseState();
      for (let i = 0; i < 60; i++) {
        stressState.turrets.push({
          id: `t${i + 1}`,
          kind: DEFENSE_TURRET_KINDS[i % DEFENSE_TURRET_KINDS.length],
          x: i % 30,
          y: Math.floor(i / 30),
          hp: 120,
          maxHp: 120,
          ammoRemaining: 10,
          cooldownRemaining: 0.5,
          needsManualReload: i % 5 === 0,
          enabled: true,
          destroyed: i % 7 === 0,
          kills: i,
        });
      }
      for (let i = 0; i < 90; i++) {
        stressState.traps.push({
          id: `p${i + 1}`,
          kind: DEFENSE_TRAP_KINDS[i % DEFENSE_TRAP_KINDS.length],
          material: 'steel',
          x: i % 30,
          y: 10 + Math.floor(i / 30),
          armed: i % 3 !== 0,
          triggeredCount: i % 4,
        });
      }
      for (let i = 0; i < 20; i++) {
        stressState.smokeClouds.push({
          id: `smk${i}`,
          x: i,
          y: 5,
          radius: 4,
          remainingSeconds: 20,
          accuracyPenaltyPct: 45,
        });
        stressState.firefoamZones.push({
          id: `fm${i}`,
          x: i,
          y: 8,
          radius: 4,
          remainingSeconds: 60,
        });
      }
      const stressJson = serializeLayeredDefenseState(stressState);
      const stressBytes = new TextEncoder().encode(stressJson).length;
      const stressRestored = deserializeLayeredDefenseState(stressJson);
      check(
        stressBytes < LAYERED_DEFENSE_MAX_SAVE_BYTES && stressRestored.turrets.length > 0,
        `Extreme stress state still stays strictly < 4 KB (got ${stressBytes} bytes)`
      );

      // Corrupt / null save resilience
      const fromCorrupt = deserializeLayeredDefenseState('{not valid json');
      const fromNull = deserializeLayeredDefenseState(null);
      check(
        fromCorrupt.turrets.length === 0 &&
          fromCorrupt.traps.length === 0 &&
          fromNull.version === 1,
        'deserializeLayeredDefenseState safely recovers from corrupt JSON or null'
      );
    }

    // =========================================================================
    // 8. Combined Tactical Edge Cases (Shield Belt EMP Synergy, Deadzones, Diagonal Blast Walls)
    // =========================================================================
    {
      // A) Spacer Shield Belt absorbs ballistic slug BEFORE EMP, then takes full hit AFTER EMP IED!
      const sCombo = createInitialLayeredDefenseState();
      const slugT = buildDefenseTurret(sCombo, 'uranium_slug_turret', 2, 10, makeRichResources()).turret!;
      const empMine = buildDefenseTrap(sCombo, 'ied_emp', 14, 10, makeRichResources()).trap!;
      const spacer: DefenseCombatantLike = {
        id: 'spacer-elite',
        x: 14,
        y: 10,
        hp: 100,
        maxHp: 100,
        armorRating: 0.4,
        factionArchetype: 'spacer',
        hasShieldBelt: true,
        shieldBeltHp: 100,
      };
      const preEmpShot = fireDefenseTurret(sCombo, slugT.id, { targets: [spacer], gridPowered: true });
      check(
        preEmpShot.ok && spacer.hp === 100 && (spacer.shieldBeltHp ?? 0) < 100,
        'Active Spacer Shield Belt absorbs ballistic turret fire before EMP strips it'
      );

      triggerDefenseTrap(sCombo, empMine.id, [spacer]);
      slugT.cooldownRemaining = 0;
      const postEmpShot = fireDefenseTurret(sCombo, slugT.id, { targets: [spacer], gridPowered: true });
      check(
        postEmpShot.ok && spacer.shieldBeltHp === 0 && spacer.hp < 50,
        `After EMP IED disables Spacer Shield Belt, Uranium Slug punches directly into HP (hp=${spacer.hp})`
      );

      // B) Uranium Slug minimum range blindspot & Mortar operator gate
      slugT.cooldownRemaining = 0;
      const pointBlankRes = fireDefenseTurret(sCombo, slugT.id, {
        targets: [{ id: 'pb', x: 4, y: 10, hp: 100, maxHp: 100 }],
        gridPowered: true,
      });
      check(
        pointBlankRes.ok === false && pointBlankRes.reason === 'out_of_range',
        'Uranium Slug Turret enforces authentic minimum deadzone range against point-blank raiders'
      );

      const mGun = buildDefenseTurret(sCombo, 'mortar_battery', 2, 16, makeRichResources()).turret!;
      craftMortarShell(sCombo, 'he', 1, makeRichResources());
      const unmannedRes = fireDefenseTurret(sCombo, mGun.id, {
        shellKind: 'he',
        targetPoint: { x: 20, y: 16 },
        operatorAvailable: false,
      });
      check(
        unmannedRes.ok === false &&
          unmannedRes.reason === 'no_operator' &&
          sCombo.shellStockpile.he === 1,
        'Unmanned Mortar Battery does not fire or waste shells without a gunner'
      );

      // C) Plasteel Spike Trap highest damage & real plasteel rearm
      const plTrap = buildDefenseTrap(sCombo, 'spike_trap', 8, 8, makeRichResources(), 'plasteel');
      const heavyFoe: DefenseCombatantLike = { id: 'hf', x: 8, y: 8, hp: 200, maxHp: 200, armorRating: 0.55 };
      const plHit = triggerDefenseTrap(sCombo, plTrap.trap!.id, [heavyFoe]);
      const plRearm = rearmDefenseTrap(sCombo, plTrap.trap!.id, { plasteel: 30 });
      check(
        plTrap.ok &&
          plTrap.spent.plasteel === 45 &&
          plHit.ok &&
          plHit.totalDamageDealt >= 120 &&
          plRearm.ok &&
          plRearm.spent.plasteel === 30,
        `Plasteel Spike Trap deals top AP sharp damage (${plHit.totalDamageDealt}) and rearms with 30 Plasteel`
      );

      // D) Diagonally touching turrets shielded ONLY when both flank corner tiles are blast walls
      const sDiagLeak = createInitialLayeredDefenseState();
      const d1 = buildDefenseTurret(sDiagLeak, 'mini_turret', 5, 5, makeRichResources()).turret!;
      const d2 = buildDefenseTurret(sDiagLeak, 'mini_turret', 6, 6, makeRichResources()).turret!;
      const oneWallGrid = makeBlankGrid(16, 16);
      setStructure(oneWallGrid, 6, 5, 'stone_wall'); // Only 1 of 2 diagonal corners walled!
      const diagLeak = evaluateTurretChainExplosion(sDiagLeak, d1.id, oneWallGrid);
      check(
        diagLeak.chainTriggered === true && d2.hp < d2.maxHp,
        'Diagonally touching turrets with only 1 corner wall still suffer chain blast'
      );

      const sDiagSafe = createInitialLayeredDefenseState();
      const ds1 = buildDefenseTurret(sDiagSafe, 'mini_turret', 5, 5, makeRichResources()).turret!;
      const ds2 = buildDefenseTurret(sDiagSafe, 'mini_turret', 6, 6, makeRichResources()).turret!;
      const twoWallGrid = makeBlankGrid(16, 16);
      setStructure(twoWallGrid, 6, 5, 'stone_wall');
      setStructure(twoWallGrid, 5, 6, 'steel_wall'); // Both diagonal corner tiles are blast walls!
      const diagSafe = evaluateTurretChainExplosion(sDiagSafe, ds1.id, twoWallGrid);
      check(
        diagSafe.chainTriggered === false &&
          diagSafe.shieldedTurretIds.includes(ds2.id) &&
          ds2.hp === ds2.maxHp,
        'Diagonally adjacent turrets sealed on both corners by stone/steel blast walls are fully shielded'
      );
    }
  } finally {
    Math.random = originalMathRandom;
  }

  if (failures.length > 0) {
    return {
      passed: false,
      assertions,
      summary: `${failures.length} failure(s) across ${assertions} assertions:\n${failures.join('\n')}`,
    };
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (55% sandbag/barricade vs 75% wall corner-peek vs 0% open cover, all 6 turrets + 0W Mortar w/ HE/EMP/Incendiary/Smoke shells, Firefoam 0-dmg wildfire block, Rocketswarm single-use manual reload, turret chain-explosion blast-wall shielding, material-scaled Spike Traps + 5 IEDs incl. EMP Mech/Shield & Smoke -45% accuracy, architecture readiness evaluator, 0 Math.random(), <4KB save)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave39LayeredDefenseModule')) {
  runWave39LayeredDefenseModuleTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave39LayeredDefenseModule]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
