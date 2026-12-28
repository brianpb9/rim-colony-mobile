import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BREACHER_AXE_BASE_DAMAGE,
  BREACHER_AXE_STRUCTURE_MULTIPLIER,
  BREACHER_EMP_CONDUIT_DISABLE_SEC,
  BREACHER_EMP_RADIUS,
  BREACHER_EMP_SHIELD_LOCKOUT_SEC,
  BREACHER_EMP_TURRET_STUN_SEC,
  ENEMY_MORTAR_HE_DAMAGE,
  ENEMY_MORTAR_INCENDIARY_DAMAGE,
  ENEMY_MORTAR_SHELL_INTERVAL_SEC,
  SIEGE_SANDBAG_COVER_PCT,
  SIEGE_SANDBAG_MAX_HP,
  STRATEGIC_RAID_ARCHETYPE_CATALOG,
  STRATEGIC_RAID_ARCHETYPE_IDS,
  STRATEGIC_SIEGE_MAX_SAVE_BYTES,
  analyzeColonyWeaknesses,
  assaultSiegeCamp,
  buildSiegeStagingCamp,
  buildStrategicSiegeAiMindDigest,
  countTurretCoverageAtTile,
  createInitialStrategicSiegeState,
  deserializeStrategicSiegeState,
  formatStrategicSiegeChronicleDigest,
  getStrategicSiegeSaveBytes,
  getUnlockedRaidArchetypes,
  isRaidArchetypeUnlocked,
  isTileInTurretFireCone,
  launchStrategicRaid,
  resolveBreacherAxeStrike,
  resolveBreacherEmpStrike,
  resolveColonyCounterBattery,
  selectStrategicRaidArchetype,
  serializeStrategicSiegeState,
  stepStrategicSiegeAi,
  type ColonyTacticalSnapshot,
} from '../src/game/systems/strategicSiegeAi';

function makeFortifiedColonySnapshot(): ColonyTacticalSnapshot {
  return {
    width: 48,
    height: 48,
    colonyCenter: { x: 24, y: 24 },
    walls: [
      // North perimeter: heavily fortified steel walls covered by turrets
      { id: 'w_n1', x: 22, y: 18, hp: 300, maxHp: 300, material: 'steel', isPerimeter: true },
      { id: 'w_n2', x: 24, y: 18, hp: 300, maxHp: 300, material: 'steel', isPerimeter: true },
      { id: 'w_n3', x: 26, y: 18, hp: 300, maxHp: 300, material: 'steel', isPerimeter: true },
      // East perimeter: stone wall covered by directional turret
      { id: 'w_e1', x: 30, y: 24, hp: 280, maxHp: 280, material: 'stone', isPerimeter: true },
      // West perimeter: weak damaged wooden wall OUTSIDE all turret fire cones, right next to bedroom & depot!
      { id: 'w_w_weak', x: 18, y: 24, hp: 95, maxHp: 150, material: 'wood', isPerimeter: true },
      // South perimeter: stone wall outside turret cones but stronger & further from bedroom
      { id: 'w_s1', x: 24, y: 31, hp: 260, maxHp: 260, material: 'stone', isPerimeter: true },
    ],
    turrets: [
      // North killbox turrets covering North wall
      { id: 'tur_n1', x: 23, y: 16, range: 8, enabled: true, powered: true },
      { id: 'tur_n2', x: 25, y: 16, range: 8, enabled: true, powered: true },
      // Directional East turret facing East (0 deg, 90 deg arc)
      { id: 'tur_e1', x: 29, y: 24, range: 9, facingDeg: 0, arcDeg: 90, enabled: true, powered: true },
      // Disabled West turret (must NOT deter sappers!)
      { id: 'tur_w_off', x: 17, y: 24, range: 8, enabled: false, powered: false },
    ],
    interiorTargets: [
      { id: 'bed_1', kind: 'bedroom', x: 20, y: 24, value: 800, hp: 120, maxHp: 120 },
      { id: 'depot_1', kind: 'depot', x: 21, y: 25, value: 2400, hp: 200, maxHp: 200 },
      { id: 'gen_1', kind: 'generator', x: 26, y: 26, value: 1100, hp: 180, maxHp: 180 },
      { id: 'bat_1', kind: 'battery', x: 27, y: 26, value: 700, hp: 140, maxHp: 140 },
    ],
    powerConduits: [
      { id: 'cond_1', kind: 'power_conduit', x: 26, y: 25, value: 120 },
      { id: 'cond_2', kind: 'power_conduit', x: 27, y: 25, value: 120 },
    ],
    shieldBeltWearers: [
      { id: 'pawn_s1', name: 'Vanguard Kael', x: 26, y: 26, shieldHp: 140, shieldMaxHp: 140 },
      { id: 'pawn_s2', name: 'Warden Lyra', x: 27, y: 27, shieldHp: 120, shieldMaxHp: 120 },
      { id: 'pawn_far', name: 'Scout Taro', x: 10, y: 10, shieldHp: 110, shieldMaxHp: 110 },
    ],
  };
}

export async function runWave40StrategicSiegeAiTests(): Promise<{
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

  // Runtime guard: prove zero Math.random() calls happen anywhere in the engine
  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() invocation detected in Wave 40 Strategic Siege AI!');
  };

  try {
    // ------------------------------------------------------------------------
    // 1. Static determinism & zero-enemy-nerf audit
    // ------------------------------------------------------------------------
    const modulePath = path.resolve(
      process.cwd(),
      'src/game/systems/strategicSiegeAi.ts'
    );
    const sourceText = await readFile(modulePath, 'utf8');
    check(
      !/Math\.random\s*\(/.test(sourceText),
      'strategicSiegeAi.ts contains zero Math.random() calls in source'
    );

    check(
      STRATEGIC_RAID_ARCHETYPE_IDS.length === 4,
      'Exactly 4 tactical raid archetypes are defined'
    );
    for (const id of STRATEGIC_RAID_ARCHETYPE_IDS) {
      const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[id];
      check(
        spec.enemyHpMultiplier >= 1.0 &&
          spec.enemyDamageMultiplier >= 1.0 &&
          spec.wallDamageMultiplier >= 1.0,
        `Archetype ${id} enforces ZERO enemy nerfs (HP/DMG/Wall multipliers >= 1.0)`
      );
    }
    check(
      ENEMY_MORTAR_SHELL_INTERVAL_SEC === 18,
      'Enemy mortar shelling interval is strictly 18s'
    );
    check(
      BREACHER_AXE_STRUCTURE_MULTIPLIER === 5.0 && BREACHER_AXE_BASE_DAMAGE === 18,
      'Breaching Axe has full 5x structure damage multiplier (90 dmg/swing)'
    );

    // ------------------------------------------------------------------------
    // 2. Progressive Unlock by Colony Day & Wealth
    // ------------------------------------------------------------------------
    check(
      getUnlockedRaidArchetypes(1, 0).join(',') === 'direct_assault',
      'Day 1 / Wealth 0 unlocks only direct_assault'
    );
    check(
      getUnlockedRaidArchetypes(5, 2000).join(',') === 'direct_assault',
      'Day 5 with low wealth (2000) keeps wall_sapper locked'
    );
    check(
      getUnlockedRaidArchetypes(3, 25000).join(',') === 'direct_assault',
      'High wealth on Day 3 still respects minimum day gate'
    );
    check(
      getUnlockedRaidArchetypes(5, 3500).join(',') === 'direct_assault,wall_sapper',
      'Day 5 / Wealth 3500 unlocks wall_sapper'
    );
    check(
      getUnlockedRaidArchetypes(10, 8500).join(',') === 'direct_assault,wall_sapper,mortar_siege',
      'Day 10 / Wealth 8500 unlocks mortar_siege'
    );
    check(
      getUnlockedRaidArchetypes(14, 14000).join(',') ===
        'direct_assault,wall_sapper,mortar_siege,drop_pod_breacher',
      'Day 14 / Wealth 14000 unlocks all 4 archetypes including drop_pod_breacher'
    );
    check(
      !isRaidArchetypeUnlocked('drop_pod_breacher', 13, 20000) &&
        isRaidArchetypeUnlocked('drop_pod_breacher', 14, 14000),
      'isRaidArchetypeUnlocked enforces both Day and Wealth thresholds'
    );

    // ------------------------------------------------------------------------
    // 3. Turret Fire-Cone Coverage & Deterministic Weakness Analyzer
    // ------------------------------------------------------------------------
    const snap = makeFortifiedColonySnapshot();
    const northTurret = snap.turrets[0];
    const eastTurret = snap.turrets[2];
    const disabledTurret = snap.turrets[3];

    check(
      isTileInTurretFireCone(24, 18, northTurret) === true,
      '360-degree active turret covers wall tile within range'
    );
    check(
      isTileInTurretFireCone(31, 24, eastTurret) === true &&
        isTileInTurretFireCone(25, 24, eastTurret) === false,
      'Directional East turret covers East cone and ignores tiles behind it'
    );
    check(
      isTileInTurretFireCone(18, 24, disabledTurret) === false,
      'Disabled/unpowered turret provides zero fire-cone coverage'
    );
    check(
      countTurretCoverageAtTile(24, 18, snap.turrets) === 2 &&
        countTurretCoverageAtTile(18, 24, snap.turrets) === 0,
      'countTurretCoverageAtTile counts overlapping North killbox turrets and 0 on weak West wall'
    );

    const analysisA = analyzeColonyWeaknesses(snap);
    const analysisB = analyzeColonyWeaknesses(snap);
    check(
      JSON.stringify(analysisA) === JSON.stringify(analysisB),
      'analyzeColonyWeaknesses is 100% deterministic across repeated calls'
    );
    check(
      analysisA.bestSapperTarget !== null && analysisA.bestSapperTarget.wallId === 'w_w_weak',
      'Wall sapper analyzer avoids turret fire cones and selects weakest perimeter wood wall (w_w_weak)'
    );
    check(
      analysisA.bestSapperTarget?.turretCoverageCount === 0 &&
        (analysisA.bestSapperTarget?.nearestInteriorTargetKind === 'bedroom' ||
          analysisA.bestSapperTarget?.nearestInteriorTargetKind === 'depot'),
      'Selected sapper target has 0 turret coverage and leads directly to bedroom/depot'
    );
    check(
      analysisA.sapperApproachPath.length >= 2 &&
        analysisA.sapperApproachPath[analysisA.sapperApproachPath.length - 1].x === 18 &&
        analysisA.sapperApproachPath[analysisA.sapperApproachPath.length - 1].y === 24,
      'Sapper approach path terminates at target perimeter wall (18,24)'
    );
    check(
      analysisA.breacherTargetPlan.targetedShieldWearerIds.includes('pawn_s1') &&
        analysisA.breacherTargetPlan.targetedShieldWearerIds.includes('pawn_s2') &&
        !analysisA.breacherTargetPlan.targetedShieldWearerIds.includes('pawn_far') &&
        analysisA.breacherTargetPlan.targetedPowerConduitIds.length >= 2,
      'Breacher EMP plan clusters onto Shield Belt wearers & power conduits within radius'
    );
    check(
      analysisA.recommendedSiegeCampSite.turretExposure === 0 &&
        analysisA.recommendedSiegeCampSite.distanceToCore >= 12,
      'Recommended siege camp site stays outside turret fire cones at standoff distance'
    );

    // ------------------------------------------------------------------------
    // 4. Deterministic Raid Selection & Wall Sapper Execution
    // ------------------------------------------------------------------------
    const sSap1 = createInitialStrategicSiegeState(9001, 6);
    const sSap2 = createInitialStrategicSiegeState(9001, 6);
    const pick1 = selectStrategicRaidArchetype(sSap1, 16, 18000, analysisA);
    const pick2 = selectStrategicRaidArchetype(sSap2, 16, 18000, analysisA);
    check(pick1 === pick2, 'selectStrategicRaidArchetype is 100% deterministic for same seed');

    const sapLaunch = launchStrategicRaid(sSap1, {
      colonyDay: 6,
      colonyWealth: 4500,
      snapshot: snap,
      forceArchetype: 'wall_sapper',
    });
    check(
      sapLaunch.ok &&
        sapLaunch.raid !== null &&
        sapLaunch.raid.archetype === 'wall_sapper' &&
        sapLaunch.raid.sapperOp?.targetWallId === 'w_w_weak',
      'Wall sapper raid launches targeting weakest unprotected wall toward bedroom/depot'
    );

    const sapStep1 = stepStrategicSiegeAi(sSap1, 1, snap);
    check(
      sapStep1.sapperWallDamage > 0 && !sapStep1.sapperWallBreached,
      '1s sapper dig damages target wall without instant breach'
    );
    const sapStep2 = stepStrategicSiegeAi(sSap1, 5, snap);
    check(
      sapStep2.sapperWallBreached &&
        sSap1.activeRaid?.phase === 'assaulting' &&
        sSap1.totalWallsBreached === 1,
      'Continued sapping breaches perimeter wall and transitions raid into interior assault'
    );

    // ------------------------------------------------------------------------
    // 5. Fortified Mortar Siege Staging Camp & 18s Shelling Cadence
    // ------------------------------------------------------------------------
    const highWealthCamp = buildSiegeStagingCamp({
      campId: 'camp_hw',
      x: 4,
      y: 24,
      flank: 'W',
      colonyWealth: 18000,
    });
    check(
      highWealthCamp.sandbags.length === 8 &&
        highWealthCamp.sandbags.every(
          (sb) => sb.coverPct === SIEGE_SANDBAG_COVER_PCT && sb.hp === SIEGE_SANDBAG_MAX_HP
        ) &&
        highWealthCamp.mortars.length === 2,
      'High-wealth siege camp erects 8 fortified sandbags (55% cover, 180 HP) and 2 enemy mortars'
    );

    const sSiegeA = createInitialStrategicSiegeState(7777, 12);
    const sSiegeB = createInitialStrategicSiegeState(7777, 12);
    const siegeLaunchA = launchStrategicRaid(sSiegeA, {
      colonyDay: 12,
      colonyWealth: 10000, // 1 mortar so volley count == exact 18s ticks
      snapshot: snap,
      forceArchetype: 'mortar_siege',
      stagingDurationSec: 10,
    });
    launchStrategicRaid(sSiegeB, {
      colonyDay: 12,
      colonyWealth: 10000,
      snapshot: snap,
      forceArchetype: 'mortar_siege',
      stagingDurationSec: 10,
    });

    check(
      siegeLaunchA.ok &&
        siegeLaunchA.raid?.phase === 'staging' &&
        siegeLaunchA.raid.siegeCamp?.status === 'staging',
      'Mortar siege begins in staging phase while erecting sandbag camp'
    );

    // Finish staging (10s) -> transitions to shelling, 0 shells fired yet
    const stageStep = stepStrategicSiegeAi(sSiegeA, 10, snap);
    check(
      sSiegeA.activeRaid?.siegeCamp?.status === 'shelling' && stageStep.mortarVolleys.length === 0,
      'After staging completes, camp enters shelling mode cleanly'
    );

    // Step 17s -> still 0 shells fired (strictly 18s cadence)
    const preVolleyStep = stepStrategicSiegeAi(sSiegeA, 17, snap);
    check(
      preVolleyStep.mortarVolleys.length === 0,
      'No enemy mortar shell fires before 18s interval elapses (17s elapsed)'
    );

    // Step +1s (18s total) -> exactly 1 enemy mortar shell fires!
    const volley1 = stepStrategicSiegeAi(sSiegeA, 1, snap);
    check(
      volley1.mortarVolleys.length === 1 &&
        (volley1.mortarVolleys[0].damage === ENEMY_MORTAR_HE_DAMAGE ||
          volley1.mortarVolleys[0].damage === ENEMY_MORTAR_INCENDIARY_DAMAGE),
      'Exactly 1 enemy mortar shell fires at 18s with full un-nerfed HE/Incendiary damage'
    );

    // Step 36s -> exactly 2 more shells fire (total 3 shells fired, including incendiary rotation)
    const volley23 = stepStrategicSiegeAi(sSiegeA, 36, snap);
    check(
      volley23.mortarVolleys.length === 2 &&
        sSiegeA.activeRaid?.siegeCamp?.totalShellsFired === 3 &&
        volley23.mortarVolleys.some((v) => v.shellKind === 'incendiary' && v.ignitedFire),
      'Stepping 36s fires 2 volleys on exact 18s cadence and rotates HE + Incendiary shells'
    );

    // Determinism check on mirror state sSiegeB
    stepStrategicSiegeAi(sSiegeB, 10, snap);
    const mirrorVolleys = stepStrategicSiegeAi(sSiegeB, 54, snap);
    check(
      mirrorVolleys.mortarVolleys.length === 3 &&
        mirrorVolleys.mortarVolleys[0].impactX === volley1.mortarVolleys[0].impactX &&
        mirrorVolleys.mortarVolleys[0].impactY === volley1.mortarVolleys[0].impactY,
      'Enemy mortar scatter & targeting are 100% deterministic for identical seed'
    );

    // ------------------------------------------------------------------------
    // 6. Colony Counter-Battery & Siege Camp Assault Resolution
    // ------------------------------------------------------------------------
    // Test EMP counter-battery stuns enemy mortar
    const empCb = resolveColonyCounterBattery(sSiegeA, {
      shellKind: 'emp',
      shellCount: 2,
      accuracyBonus: 0.3,
      seedSalt: 'emp_test',
    });
    check(
      empCb.ok && empCb.mortarsStunned >= 1,
      'EMP counter-battery stuns operational enemy mortar and resets shell timer'
    );

    // Test HE counter-battery destroys enemy mortar / neutralizes camp
    const heCb = resolveColonyCounterBattery(sSiegeA, {
      shellKind: 'he',
      shellCount: 5,
      accuracyBonus: 0.3,
      seedSalt: 'he_barrage',
    });
    check(
      heCb.ok &&
        heCb.campNeutralized &&
        (heCb.newCampStatus === 'counter_battered' || heCb.newCampStatus === 'defeated') &&
        sSiegeA.totalCounterBatteryWins === 1,
      'HE counter-battery barrage neutralizes siege camp and increments counter-battery wins'
    );

    // Once counter-battered, stepping 36s produces ZERO enemy mortar shells!
    const postCbStep = stepStrategicSiegeAi(sSiegeA, 36, snap);
    check(
      postCbStep.mortarVolleys.length === 0,
      'Counter-battered siege camp fires zero further mortar shells'
    );

    // Test direct colony assault on a fresh siege camp halts shelling & forces siegers to charge
    const assaultRes = assaultSiegeCamp(sSiegeB, 220);
    check(
      assaultRes.ok &&
        assaultRes.shellingHalted &&
        (assaultRes.newCampStatus === 'assaulting' || assaultRes.newCampStatus === 'defeated'),
      'Direct colony assault on siege camp halts enemy shelling and forces siegers to charge'
    );
    const postAssaultStep = stepStrategicSiegeAi(sSiegeB, 36, snap);
    check(
      postAssaultStep.mortarVolleys.length === 0,
      'Assaulted siege camp fires zero further mortar shells'
    );

    // ------------------------------------------------------------------------
    // 7. Drop-Pod Breachers (Breaching Axes & EMP Grenades vs Shield Belts & Conduits)
    // ------------------------------------------------------------------------
    const sBreach = createInitialStrategicSiegeState(5050, 16);
    const brLaunch = launchStrategicRaid(sBreach, {
      colonyDay: 16,
      colonyWealth: 18000,
      snapshot: snap,
      forceArchetype: 'drop_pod_breacher',
    });
    check(
      brLaunch.ok &&
        brLaunch.raid?.archetype === 'drop_pod_breacher' &&
        brLaunch.raid.breacherOp !== null,
      'Drop-pod breacher raid launches at Day 16 / Wealth 18000'
    );

    const brStep1 = stepStrategicSiegeAi(sBreach, 1, snap);
    check(
      brStep1.breacherEmpTriggered &&
        brStep1.breacherAxeDamage >= BREACHER_AXE_BASE_DAMAGE * BREACHER_AXE_STRUCTURE_MULTIPLIER &&
        (sBreach.activeRaid?.breacherOp?.overloadedShieldWearerIds.length ?? 0) >= 2 &&
        (sBreach.activeRaid?.breacherOp?.disabledConduitIds.length ?? 0) >= 2 &&
        sBreach.totalShieldsOverloaded >= 2,
      'Drop-pod breachers land, fire EMP overloading Shield Belts & power conduits, and deal 5x Breaching Axe wall damage'
    );

    // Explicit EMP grenade strike near East turret stuns turret & drains shields
    const empManual = resolveBreacherEmpStrike(sBreach, snap, { x: 28, y: 25 });
    check(
      empManual.ok &&
        empManual.stunnedTurretIds.includes('tur_e1') &&
        empManual.turretStunSec === BREACHER_EMP_TURRET_STUN_SEC &&
        empManual.conduitDisableSec === BREACHER_EMP_CONDUIT_DISABLE_SEC,
      'Breacher EMP grenade stuns nearby turret (18s) and disables nearby power conduits (30s)'
    );

    // Explicit Breaching Axe strike check
    const axeHit = resolveBreacherAxeStrike({ id: 'w_n1', hp: 300 }, 4);
    check(
      axeHit.totalDamage === 360 && axeHit.wallRemainingHp === 0 && axeHit.wallDestroyed,
      '4 Breaching Axe swings deal 360 structural damage (5x multiplier) and destroy a 300 HP steel wall'
    );

    // EMP timers expire cleanly after 35s
    stepStrategicSiegeAi(sBreach, Math.max(BREACHER_EMP_SHIELD_LOCKOUT_SEC, BREACHER_EMP_CONDUIT_DISABLE_SEC) + 5, snap);
    check(
      sBreach.activeRaid?.breacherOp?.disabledConduitTimerSec === 0 &&
        sBreach.activeRaid?.breacherOp?.shieldLockoutTimerSec === 0 &&
        sBreach.activeRaid?.breacherOp?.stunnedTurretTimerSec === 0,
      'EMP conduit disable, shield lockout, and turret stun timers recover cleanly'
    );

    // ------------------------------------------------------------------------
    // 8. Compact Lossless Serialization (< 4 KB JSON)
    // ------------------------------------------------------------------------
    const sSave = createInitialStrategicSiegeState(12345, 15);
    launchStrategicRaid(sSave, {
      colonyDay: 15,
      colonyWealth: 20000, // 2 mortars + 8 sandbags
      snapshot: snap,
      forceArchetype: 'mortar_siege',
      stagingDurationSec: 0,
    });
    // Generate rich chronicle history
    stepStrategicSiegeAi(sSave, 54, snap);
    resolveColonyCounterBattery(sSave, { shellKind: 'he', shellCount: 1, seedSalt: 'save_cb' });

    const serialized = serializeStrategicSiegeState(sSave);
    const byteLen = getStrategicSiegeSaveBytes(sSave);
    check(
      byteLen > 0 && byteLen < STRATEGIC_SIEGE_MAX_SAVE_BYTES,
      `Serialized strategic siege state is compact (${byteLen} bytes < ${STRATEGIC_SIEGE_MAX_SAVE_BYTES} bytes)`
    );

    const restored = deserializeStrategicSiegeState(serialized);
    check(
      restored.seed === sSave.seed &&
        restored.currentDay === sSave.currentDay &&
        restored.totalShellsFiredByEnemy === sSave.totalShellsFiredByEnemy &&
        restored.activeRaid?.id === sSave.activeRaid?.id &&
        restored.activeRaid?.siegeCamp?.mortars.length === 2 &&
        restored.activeRaid?.siegeCamp?.sandbags.length === 8 &&
        restored.activeRaid?.siegeCamp?.totalShellsFired ===
          sSave.activeRaid?.siegeCamp?.totalShellsFired &&
        restored.chronicle.length === sSave.chronicle.length,
      'Lossless serialize/deserialize round-trip preserves active siege camp, mortars, sandbags, totals & chronicle'
    );

    // Graceful fallback on corrupt/empty input
    const fallbackState = deserializeStrategicSiegeState('not-valid-json{{{');
    check(
      fallbackState.version === 1 && fallbackState.activeRaid === null,
      'deserializeStrategicSiegeState safely recovers from malformed input'
    );

    // ------------------------------------------------------------------------
    // 9. Plain-English Chronicle & AI Mind Tactical Digests
    // ------------------------------------------------------------------------
    const chronicleLines = formatStrategicSiegeChronicleDigest(sSave, 5);
    check(
      chronicleLines.length > 0 &&
        chronicleLines.every((line) => line.startsWith('Day ') && line.includes('[')),
      'formatStrategicSiegeChronicleDigest formats plain-English Day-prefixed entries'
    );

    const aiMindActive = buildStrategicSiegeAiMindDigest(sSave, {
      colonyWealth: 20000,
      analysis: analysisA,
    });
    check(
      aiMindActive.threatLevel === 'critical' &&
        aiMindActive.activeArchetype === 'mortar_siege' &&
        aiMindActive.unlockedArchetypes.length === 4 &&
        aiMindActive.alerts.length >= 1 &&
        aiMindActive.recommendations.length >= 1 &&
        aiMindActive.headline.includes('Fortified Mortar Siege'),
      'buildStrategicSiegeAiMindDigest produces plain-English critical tactical digest for active mortar siege'
    );

    const sCalm = createInitialStrategicSiegeState(42, 2);
    const aiMindCalm = buildStrategicSiegeAiMindDigest(sCalm, { colonyWealth: 1000 });
    check(
      aiMindCalm.threatLevel === 'calm' &&
        aiMindCalm.activeArchetype === null &&
        aiMindCalm.unlockedArchetypes.length === 1 &&
        aiMindCalm.headline.includes('Perimeter quiet'),
      'buildStrategicSiegeAiMindDigest reports calm status when no raid is active'
    );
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
    summary: `${assertions} assertions passed (4 progressively unlocked raid archetypes, 0 Math.random(), zero enemy nerfs, turret-cone weakness analyzer & wall sappers, fortified sandbag siege camp + exact 18s mortar shelling, EMP/HE counter-battery & camp assault, drop-pod breachers w/ 5x Breaching Axes & EMP vs Shield Belts/power conduits, <4KB lossless save, plain-English Chronicle & AI Mind digests)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave40StrategicSiegeAi')) {
  runWave40StrategicSiegeAiTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave40StrategicSiegeAi]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
