import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn } from '../src/game/types';
import {
  buildLiveDefenseTrap,
  buildLiveDefenseTurret,
  computeLiveColonyWealth,
  COVER_LOW_BARRICADE_PCT,
  COVER_OPEN_GROUND_PCT,
  COVER_WALL_CORNER_PEEK_PCT,
  dispatchDiplomaticGift,
  evaluateLiveColonyDefense,
  evaluateLiveDirectionalCover,
  evaluateLiveRaidMorale,
  inferLiveTechEra,
  NATURAL_DISASTER_KINDS,
  requestAlliedAid,
  resolveLiveTacticalExchange,
  rollLiveColonyThreat,
  stepAlliedRangers,
  stepLiveColonyDisaster,
  stepLiveRaidDefenses,
  type ThreatCategory,
} from '../src/game/world/world';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`FAIL [wave31LiveThreatsDefense]: ${msg}`);
}

function makeFixture(seed = 310201, day = 4): GameState {
  const s = runWithClock({ rng: seed, sequence: 31020, remainder: 0 }, () =>
    createInitialGameState(
      'Bastion Reach',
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
  s.mapSeed = seed;
  s.speed = 1;
  s.day = day;
  s.hour = 11;
  s.gameTime = day * 120;
  s.nextEventAt = 1e9;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.postRaidProposal = null;
  s.defense = undefined;
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.projectiles = [];
  s.groundItems = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        structure: null,
        blueprint: null,
        zone: 'none',
        designation: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy, landform: 'clearing' };
  s.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: cx + idx + 0.5,
      y: cy + 0.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      mood: 82,
      mentalBreakUntil: 0,
      awayOnExpeditionId: undefined,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  Object.assign(s.resources, {
    wood: 300,
    stone: 250,
    steel: 700,
    raw_food: 120,
    meal: 30,
    medicine: 15,
    silver: 600,
    component: 25,
    chemfuel: 120,
  });

  return s;
}

function spawnTestRaider(
  state: GameState,
  id: string,
  x: number,
  y: number,
  opts?: {
    name?: string;
    backstory?: string;
    weapon?: Pawn['weapon'];
    hasArmor?: boolean;
    mood?: number;
    hp?: number;
    truceWithdrawing?: boolean;
  }
): Pawn {
  const used = new Set(state.pawns.map((p) => p.name));
  const r = createColonist(x, y, state.pawns.length + 1, opts?.weapon ?? 'club', used);
  r.id = id;
  r.faction = 'raider';
  r.factionId = 'bloodclaw_pirates';
  r.name = opts?.name ?? `Raider ${id}`;
  r.backstory = opts?.backstory ?? 'Frontier raider';
  r.hasArmor = opts?.hasArmor ?? false;
  r.mood = opts?.mood ?? 50;
  r.hp = opts?.hp ?? r.maxHp;
  r.dead = false;
  r.downed = false;
  r.fleeing = false;
  if (opts?.truceWithdrawing) {
    r.fleeing = true;
    r.job = { type: 'move', label: 'Leaving with tribute' };
  }
  state.pawns.push(r);
  return r;
}

function testDynamicThreatDirectorLive(): void {
  // 1. Determinism: identical fixtures produce bit-identical threat rolls
  const sA = makeFixture(310111, 3);
  const sB = makeFixture(310111, 3);
  const rollA = rollLiveColonyThreat(sA);
  const rollB = rollLiveColonyThreat(sB);
  assert(rollA.category === rollB.category, 'Roll category must be deterministic');
  assert(rollA.encounter.id === rollB.encounter.id, 'Encounter ID must be deterministic');
  assert(
    rollA.encounter.threatPoints === rollB.encounter.threatPoints,
    'Threat points must be deterministic'
  );
  assert(sA.alerts.length >= 1, 'Live threat roll should record a colony alert');

  // 2. Non-repetition across 14 consecutive rolls spanning early -> mid -> late eras
  const sDeck = makeFixture(310222, 2);
  const seenCategories = new Set<ThreatCategory>();
  let prevCat: ThreatCategory | null = null;
  for (let step = 0; step < 14; step++) {
    sDeck.day = 2 + step * 2;
    sDeck.gameTime = sDeck.day * 120;
    if (step === 3) {
      sDeck.research.unlocked.stonecutting = true;
    }
    if (step === 6) {
      sDeck.research.unlocked.electricity = true;
      sDeck.research.unlocked.metallurgy = true;
    }
    if (step === 9) {
      sDeck.research.unlocked.precision_turrets = true;
    }
    // Clear active disaster every 2 steps so environmental events can rotate naturally
    stepLiveColonyDisaster(sDeck, 4);
    const r = rollLiveColonyThreat(sDeck, { recordAlert: false });
    assert(
      r.category !== prevCat,
      `Dynamic Threat Director repeated category ${r.category} back-to-back at step ${step}`
    );
    prevCat = r.category;
    seenCategories.add(r.category);
  }
  assert(
    seenCategories.size >= 4,
    `Expected organic variety across >= 4 threat categories, saw ${seenCategories.size}: ${[...seenCategories].join(', ')}`
  );

  // 3. All 7 natural disasters live + weather sync + countdown expiry
  assert(NATURAL_DISASTER_KINDS.length === 7, 'Must expose all 7 natural disasters');
  for (const kind of NATURAL_DISASTER_KINDS) {
    const sd = makeFixture(310333, 10);
    const res = rollLiveColonyThreat(sd, {
      forcedCategory: 'natural_disaster',
      forcedDisasterKind: kind,
      recordAlert: false,
    });
    assert(res.category === 'natural_disaster', `Expected natural_disaster for ${kind}`);
    assert(res.encounter.disaster?.kind === kind, `Expected active disaster kind ${kind}`);
    assert(res.disasterModifiers.active === true, `Expected active modifiers for ${kind}`);
    if (kind === 'eclipse') {
      assert(res.disasterModifiers.solarMultiplier === 0, 'Eclipse must cut solar to 0');
      assert(sd.weather.type === 'eclipse', 'Eclipse must sync state.weather to eclipse');
    } else if (kind === 'volcanic_winter') {
      assert(res.disasterModifiers.temperatureDeltaC < 0, 'Volcanic winter must drop temperature');
      assert(sd.weather.type === 'cold_snap', 'Volcanic winter must sync state.weather to cold_snap');
    } else if (kind === 'flash_wildfire') {
      assert(res.disasterModifiers.fireIgnitionRisk > 0.5, 'Flash wildfire must raise fire ignition risk');
      assert(sd.weather.type === 'heatwave', 'Flash wildfire must sync state.weather to heatwave');
    } else if (kind === 'toxic_fallout') {
      assert(res.disasterModifiers.outdoorToxicBuildupPerDay > 0, 'Toxic fallout must build up outdoors');
      assert(res.disasterModifiers.indoorToxicBuildupPerDay === 0, 'Toxic fallout must be blocked indoors');
    }
    const stepped = stepLiveColonyDisaster(sd, 5);
    assert(stepped.activeDisaster === null, `Disaster ${kind} should expire after 5 days`);
    assert(stepped.expiredDisaster?.kind === kind, `Expired disaster should report ${kind}`);
  }

  // 4. Viking Longship, Rival Kingdom Tribute Demand, Spacer Drop-Pods & Mechanoid Clusters
  const sLate = makeFixture(310444, 22);
  sLate.research.unlocked.electricity = true;
  sLate.research.unlocked.precision_turrets = true;
  sLate.research.unlocked.starship = true;
  assert(inferLiveTechEra(sLate) === 'orbital', 'Starship unlock should map to orbital era');

  const viking = rollLiveColonyThreat(sLate, {
    forcedCategory: 'viking_longship',
    recordAlert: false,
  });
  assert(viking.encounter.entryMode === 'longship_landing', 'Viking raid must arrive via longship_landing');

  const kingdom = rollLiveColonyThreat(sLate, {
    forcedCategory: 'kingdom_army',
    recordAlert: false,
  });
  assert(kingdom.encounter.tributaryDemand !== null, 'Rival Kingdom raid must include tributaryDemand');
  assert(
    (kingdom.encounter.tributaryDemand?.silverAmount ?? 0) > 0,
    'Rival Kingdom tribute demand must require positive silver'
  );

  const dropPod = rollLiveColonyThreat(sLate, {
    forcedCategory: 'hightech_spacer_or_mech',
    forcedSpacerOrMechVariant: 'spacer_drop_pod_strike',
    recordAlert: false,
  });
  assert(dropPod.encounter.entryMode === 'drop_pod', 'Spacer strike must use drop_pod entryMode');

  const mech = rollLiveColonyThreat(sLate, {
    forcedCategory: 'hightech_spacer_or_mech',
    forcedSpacerOrMechVariant: 'rogue_mechanoid_cluster',
    recordAlert: false,
  });
  assert(mech.encounter.emiPulse?.active === true, 'Mechanoid cluster must include active EMI pulse');

  // 5. Strictly monotonic zero-nerf wealth & era scaling
  const sEarly = makeFixture(310555, 3);
  sEarly.resources.silver = 100;
  sEarly.resources.steel = 80;
  const earlyWealth = computeLiveColonyWealth(sEarly);
  const earlyRoll = rollLiveColonyThreat(sEarly, {
    forcedCategory: 'outlaw_gang',
    recordAlert: false,
  });

  const sMid = makeFixture(310555, 14);
  sMid.resources.silver = 4500;
  sMid.resources.steel = 1500;
  sMid.research.unlocked.electricity = true;
  const midWealth = computeLiveColonyWealth(sMid);
  const midRoll = rollLiveColonyThreat(sMid, {
    forcedCategory: 'outlaw_gang',
    recordAlert: false,
  });

  const sEnd = makeFixture(310555, 28);
  sEnd.resources.silver = 18000;
  sEnd.resources.steel = 4000;
  sEnd.research.unlocked.electricity = true;
  sEnd.research.unlocked.precision_turrets = true;
  sEnd.research.unlocked.starship = true;
  const endWealth = computeLiveColonyWealth(sEnd);
  const endRoll = rollLiveColonyThreat(sEnd, {
    forcedCategory: 'outlaw_gang',
    recordAlert: false,
  });

  assert(earlyWealth < midWealth && midWealth < endWealth, 'Colony wealth must grow monotonically');
  assert(
    earlyRoll.encounter.threatPoints < midRoll.encounter.threatPoints &&
      midRoll.encounter.threatPoints < endRoll.encounter.threatPoints,
    `Threat points must scale strictly monotonically (got ${earlyRoll.encounter.threatPoints} -> ${midRoll.encounter.threatPoints} -> ${endRoll.encounter.threatPoints})`
  );
}

function testNorlandCombatAndMoraleLive(): void {
  const s = makeFixture(310666, 8);
  const col = s.pawns[0];
  col.x = 18.5;
  col.y = 18.5;

  const raider = spawnTestRaider(s, 'r-norland-1', 19.2, 18.5, {
    name: 'Bjorn',
    mood: 50,
    hasArmor: false,
  });
  const commander = spawnTestRaider(s, 'r-norland-cmd', 21.5, 18.5, {
    name: 'Warlord Hrolf',
    backstory: 'Raider Warlord Commander',
    mood: 80,
  });

  // 1. Weapon role bag verification via live dryRun exchanges
  const spearRes = resolveLiveTacticalExchange(s, col, raider, {
    attackerWeapon: 'spear',
    defenderArmorPctOverride: 0,
    hasShield: false,
    seedOverride: 101,
    dryRun: true,
  });
  assert(spearRes.resolved && spearRes.ticketDraw !== null, 'Spear exchange must resolve');
  assert(
    spearRes.ticketDraw!.bagWeights.bleed >= 50 && spearRes.ticketDraw!.fragile === true,
    'Spear vs unarmored must carry high bleed weight and fragile durability wear'
  );

  const axeRes = resolveLiveTacticalExchange(s, col, raider, {
    attackerWeapon: 'battle_axe',
    defenderArmorPctOverride: 60,
    hasShield: false,
    seedOverride: 102,
    dryRun: true,
  });
  assert(
    axeRes.ticketDraw!.bagWeights.armor_shatter >= 45,
    'Battle axe vs armored must heavily weight armor_shatter'
  );

  const swordRes = resolveLiveTacticalExchange(s, col, raider, {
    attackerWeapon: 'sword',
    defenderArmorPctOverride: 20,
    hasShield: true,
    seedOverride: 103,
    dryRun: true,
  });
  assert(
    swordRes.ticketDraw!.defenderParryBonusPct === 22 &&
      swordRes.ticketDraw!.bagWeights.shield_parry >= 40,
    'Sword engagement must include +22% parry deflection bonus'
  );

  const maceRes = resolveLiveTacticalExchange(s, col, raider, {
    attackerWeapon: 'mace',
    defenderArmorPctOverride: 10,
    hasShield: false,
    seedOverride: 104,
    dryRun: true,
  });
  assert(
    maceRes.ticketDraw!.bagWeights.concussion_stun >= 40,
    'Mace must heavily weight concussion_stun for capture'
  );

  // 2. Live mace concussion_stun captive knockout (find deterministic seed producing concussion_stun)
  let stunSeed = 1;
  for (let seed = 1; seed < 200; seed++) {
    const probe = resolveLiveTacticalExchange(s, col, raider, {
      attackerWeapon: 'mace',
      defenderArmorPctOverride: 0,
      hasShield: false,
      seedOverride: seed,
      dryRun: true,
    });
    if (probe.ticketDraw?.ticket === 'concussion_stun') {
      stunSeed = seed;
      break;
    }
  }
  const captiveTarget = spawnTestRaider(s, 'r-captive-1', 19.2, 18.8, {
    name: 'Looter Hal',
    hp: 6,
    mood: 50,
  });
  const koRes = resolveLiveTacticalExchange(s, col, captiveTarget, {
    attackerWeapon: 'mace',
    defenderArmorPctOverride: 0,
    hasShield: false,
    seedOverride: stunSeed,
  });
  assert(koRes.resolved && koRes.captiveDowned === true, 'Mace concussion at low HP must down captive non-lethally');
  assert(captiveTarget.downed && !captiveTarget.dead, 'Captive knocked out by mace must be downed, not dead');

  // 3. Pain-vs-Mood morale routing: pain > max(20, mood) routs raider live
  const painRaider = spawnTestRaider(s, 'r-pain-1', 19.4, 18.5, {
    name: 'Grim',
    mood: 35,
  });
  const painRout = resolveLiveTacticalExchange(s, col, painRaider, {
    attackerWeapon: 'spear',
    defenderArmorPctOverride: 0,
    hasShield: false,
    painLevelOverride: 55,
    moodScoreOverride: 35,
    commanderAlive: true,
    seedOverride: 7,
  });
  assert(painRout.resolved && painRout.morale?.routed === true, 'High pain > mood must trigger morale rout');
  assert(painRout.defenderRouted === true && painRaider.fleeing === true, 'Routed raider must flee');

  // 4. Commander-Death morale routing: commander dead + pain >= 15 routs even high-mood raider
  commander.dead = true;
  const loyalRaider = spawnTestRaider(s, 'r-loyal-1', 19.5, 19.2, {
    name: 'Shieldman',
    mood: 85,
  });
  const moraleAfterLeaderDeath = evaluateLiveRaidMorale(s, loyalRaider, {
    painLevelOverride: 18,
  });
  assert(
    moraleAfterLeaderDeath.commanderAlive === false,
    'Dead warlord commander must be detected by hasLivingFactionCommander'
  );
  assert(
    moraleAfterLeaderDeath.routed === true &&
      moraleAfterLeaderDeath.reason === 'commander_fallen_panic',
    'Commander death + pain >= 15 must trigger commander_fallen_panic'
  );

  // 5. Suite 13 truce ceasefire & friendly-fire protection
  const truceRaider = spawnTestRaider(s, 'r-truce-1', 19.0, 19.0, {
    truceWithdrawing: true,
  });
  const truceBlock = resolveLiveTacticalExchange(s, col, truceRaider);
  assert(
    !truceBlock.resolved && truceBlock.reason === 'truce_ceasefire',
    'Live tactical exchange must strictly honor truce ceasefire'
  );
  const friendlyBlock = resolveLiveTacticalExchange(s, col, s.pawns[1]);
  assert(
    !friendlyBlock.resolved && friendlyBlock.reason === 'friendly_fire_blocked',
    'Live tactical exchange must block friendly fire'
  );
}

function testLayeredDefenseLive(): void {
  const s = makeFixture(310777, 12);
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  // 1. Directional cover: 0% open, 55% sandbag, 75% wall corner-peek
  const defenderPos = { x: cx + 0.5, y: cy + 0.5 };
  const attackerPos = { x: cx + 6.5, y: cy + 0.5 };

  const openCover = evaluateLiveDirectionalCover(s, defenderPos, attackerPos);
  assert(
    openCover.coverPct === COVER_OPEN_GROUND_PCT && openCover.coverPct === 0,
    `Open ground must be 0% cover, got ${openCover.coverPct}%`
  );

  s.tiles[cy][cx + 1].structure = { type: 'sandbag', hp: 100, maxHp: 100 };
  const sandbagCover = evaluateLiveDirectionalCover(s, defenderPos, attackerPos);
  assert(
    sandbagCover.coverPct === COVER_LOW_BARRICADE_PCT &&
      sandbagCover.coverPct === 55 &&
      sandbagCover.blocksLineOfSight === false &&
      sandbagCover.canPeekAndFire === true,
    `Sandbag cover must be 55% non-LoS-blocking, got ${sandbagCover.coverPct}%`
  );

  s.tiles[cy][cx + 1].structure = { type: 'stone_wall', hp: 250, maxHp: 250 };
  const wallPeekCover = evaluateLiveDirectionalCover(s, defenderPos, attackerPos);
  assert(
    wallPeekCover.coverPct === COVER_WALL_CORNER_PEEK_PCT &&
      wallPeekCover.coverPct === 75 &&
      wallPeekCover.canPeekAndFire === true,
    `Wall corner-peek with adjacent open tile must be 75% cover, got ${wallPeekCover.coverPct}%`
  );

  // 2. Zero freebies on turret & trap construction
  const steelBefore = s.resources.steel;
  const compBefore = s.resources.component ?? 0;
  const t1 = buildLiveDefenseTurret(s, 'mini_turret', cx + 2, cy - 2);
  assert(t1.ok === true, 'Building mini_turret with sufficient resources must succeed');
  assert(s.resources.steel < steelBefore, 'Building mini_turret must deduct real steel');
  assert((s.resources.component ?? 0) < compBefore, 'Building mini_turret must deduct real components');

  // Insufficient stock check (zero freebies)
  const poorState = makeFixture(310778, 12);
  poorState.resources.steel = 5;
  poorState.resources.component = 0;
  const failTurret = buildLiveDefenseTurret(poorState, 'mini_turret', cx + 2, cy - 2);
  assert(!failTurret.ok && failTurret.reason === 'insufficient_resources', 'Must refuse turret with insufficient stock');
  assert(poorState.resources.steel === 5, 'Failed turret build must leave resources untouched');

  // 3. Fortified bastion readiness evaluation (unsafe touching turrets vs safe blast-wall bastion)
  const unfortified = evaluateLiveColonyDefense(poorState);
  assert(!unfortified.bastionReady, 'Unfortified camp must not be bastionReady');

  // Place a second turret touching t1 without a blast wall -> unsafeTurretPairs > 0
  const tTouch = buildLiveDefenseTurret(s, 'mini_turret', cx + 3, cy - 2);
  assert(tTouch.ok === true, 'Second touching turret build should succeed');
  const unsafeReport = evaluateLiveColonyDefense(s, { availablePowerW: 500, gridPowered: true });
  assert(
    unsafeReport.unsafeTurretPairs.length >= 1 && !unsafeReport.bastionReady,
    'Touching explosive turrets without blast wall must flag unsafeTurretPairs and block bastionReady'
  );

  // Build a clean fortified bastion with stone blast walls, sandbags, spaced turrets, and IEDs
  const fort = makeFixture(310779, 16);
  fort.resources.steel = 1500;
  fort.resources.stone = 600;
  fort.resources.chemfuel = 400;
  fort.resources.component = 40;
  fort.tiles[cy - 3][cx].structure = { type: 'geothermal_generator', hp: 300, maxHp: 300 };
  for (let dx = -2; dx <= 2; dx++) {
    fort.tiles[cy + 2][cx + dx].structure = { type: 'sandbag', hp: 100, maxHp: 100 };
  }
  fort.tiles[cy + 1][cx - 3].structure = { type: 'stone_wall', hp: 250, maxHp: 250 };
  fort.tiles[cy + 1][cx + 3].structure = { type: 'stone_wall', hp: 250, maxHp: 250 };
  fort.tiles[cy + 1][cx].structure = { type: 'stone_wall', hp: 250, maxHp: 250 };
  assert(buildLiveDefenseTurret(fort, 'autocannon_turret', cx - 2, cy + 1).ok, 'Autocannon 1 built');
  assert(buildLiveDefenseTurret(fort, 'autocannon_turret', cx + 2, cy + 1).ok, 'Autocannon 2 built');
  assert(buildLiveDefenseTurret(fort, 'firefoam_turret', cx, cy).ok, 'Firefoam turret built');
  assert(buildLiveDefenseTurret(fort, 'mortar_battery', cx - 4, cy - 2).ok, 'Mortar battery built');
  assert(buildLiveDefenseTrap(fort, 'spike_trap', cx - 1, cy + 4, 'steel').ok, 'Spike trap built');
  assert(buildLiveDefenseTrap(fort, 'ied_emp', cx + 1, cy + 4).ok, 'EMP IED built');
  assert(buildLiveDefenseTrap(fort, 'ied_he', cx, cy + 5).ok, 'HE IED built');

  const fortReport = evaluateLiveColonyDefense(fort);
  assert(
    fortReport.unsafeTurretPairs.length === 0,
    `Fortified bastion should have 0 unsafe turret pairs, got ${fortReport.unsafeTurretPairs.length}`
  );
  assert(
    fortReport.overallScore > unfortified.overallScore && fortReport.bastionReady === true,
    `Fortified bastion should be bastionReady (score ${fortReport.overallScore} vs ${unfortified.overallScore})`
  );

  // 4. Active raid defense step: traps trigger, turrets fire, colonists get directional cover, truce honored
  fort.pawns[0].x = cx + 0.5;
  fort.pawns[0].y = cy + 1.5; // behind sandbag at (cx, cy+2)
  const activeRaider = spawnTestRaider(fort, 'r-def-1', cx - 1 + 0.5, cy + 4 + 0.5, {
    hp: 100,
    mood: 45,
  });
  const approachingRaider = spawnTestRaider(fort, 'r-def-2', cx + 2 + 0.5, cy + 7 + 0.5, {
    hp: 160,
    mood: 70,
    hasArmor: true,
  });
  const truceRaider = spawnTestRaider(fort, 'r-def-truce', cx + 1 + 0.5, cy + 4 + 0.5, {
    hp: 100,
    truceWithdrawing: true,
  });

  const stepRes = stepLiveRaidDefenses(fort, 1.0);
  assert(stepRes.activeRaiders === 2, 'Only non-withdrawing active raiders should be counted');
  assert(stepRes.trapsTriggered >= 1, 'Armed spike trap must trigger on active raider');
  assert(stepRes.turretShotsFired >= 1, 'Powered autocannon turrets must engage approaching active raider');
  assert(stepRes.totalDefenseDamage > 0, 'Active raid defenses must deal real damage');
  assert(activeRaider.hp < 100, 'Active raider HP must drop from spike trap');
  assert(approachingRaider.hp < 160, 'Approaching raider HP must drop from autocannon fire');
  assert(truceRaider.hp === 100, 'Withdrawing truce raider must NEVER be harmed by traps or turrets');
  assert(
    stepRes.protectedColonists >= 1 && stepRes.maxColonistCoverPct >= 55,
    `Defending colonist behind sandbag must have >= 55% directional cover, got ${stepRes.maxColonistCoverPct}%`
  );
}

function testExistingWave24InvariantsPreserved(): void {
  const s = makeFixture(310888, 6);
  const ally = s.factions?.find((f) => f.kind === 'outlander' || f.kind === 'guild');
  assert(ally !== undefined, 'Fixture must have a non-hostile frontier faction');
  ally!.goodwill = 70;
  const silverBefore = s.resources.silver;
  const giftRes = dispatchDiplomaticGift(s, ally!.id, 'silver', 50);
  assert(giftRes.ok && s.resources.silver === silverBefore - 50, 'Diplomatic gift must still deduct exact silver');

  const raider = spawnTestRaider(s, 'r-ally-1', Math.floor(s.width / 2) + 4.5, Math.floor(s.height / 2) + 0.5);
  const aidRes = requestAlliedAid(s, ally!.id);
  assert(aidRes.ok && aidRes.spawnedIds.length === 2, 'Allied Rangers must still dispatch cleanly');
  const rangerStep = stepAlliedRangers(s, 0.5);
  assert(rangerStep.active >= 1 || rangerStep.engaged >= 1, 'Allied Rangers must remain active against raiders');
  assert(!raider.dead || raider.hp <= raider.maxHp, 'Raider state remains valid');
}

export function runWave31LiveThreatsDefenseTests(): void {
  testDynamicThreatDirectorLive();
  testNorlandCombatAndMoraleLive();
  testLayeredDefenseLive();
  testExistingWave24InvariantsPreserved();
}
