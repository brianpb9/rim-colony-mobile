import { activateAutopilot } from '../src/game/ai/autopilot';
import { foremanReport } from '../src/game/ai/jobForeman';
import {
  CURATED_CHALLENGE_PRESETS,
  challengeFromState,
  computeChallengeChecksum,
  decodeChallengeCode,
  describeChallenge,
  encodeChallengeCode,
  encodeStateChallengeCode,
  findChallengePreset,
  isValidChallengeCode,
} from '../src/game/challengeCode';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { BiomeType, DifficultyType, DirectorId, GameState, ScenarioType } from '../src/game/types';
import {
  formatReviewEta,
  summarizeColonistExplainability,
  summarizeColonyIdle,
  summarizeForemanRow,
  summarizePowerGrid,
  summarizeWarehouseStorage,
} from '../src/components/WorkshopReport';

function buildCleanCampState(seed = 154029): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Secret Private Colony',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    true,
    false,
    false,
    false,
    seed
  );
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 2);
  state.groundItems = [];
  state.crashPods = [];
  state.gameTime = 120;
  state.day = 2;
  state.hour = 11;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  Object.assign(state.resources, { wood: 180, steel: 120, stone: 60, meal: 12, raw_food: 16, medicine: 6 });

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.zone = 'none';
      tile.zonePolicy = undefined;
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.cropGrowth = 0;
      tile.filth = 0;
    }
  }

  const [p1, p2] = state.pawns;
  Object.assign(p1, {
    id: 'pawn_private_alice_99',
    name: 'Dr. Alice Secret',
    x: 20.5,
    y: 20.5,
    hp: p1.maxHp,
    food: 90,
    rest: 90,
    joy: 85,
    social: 85,
    bleeding: 0,
    downed: false,
    drafted: false,
    mentalBreakUntil: 0,
    job: { type: 'idle', label: 'Idle' },
    path: [],
  });
  p1.roles = { builder: true, miner: true, grower: true, cook: true, doctor: false, hauler: true, researcher: true };
  p1.priorities = { builder: 1, miner: 2, grower: 2, cook: 2, doctor: 0, hauler: 2, researcher: 3 };
  p1.skills.construction = 8;

  Object.assign(p2, {
    id: 'pawn_private_bob_42',
    name: 'Bob Private',
    x: 22.5,
    y: 20.5,
    hp: p2.maxHp,
    food: 88,
    rest: 88,
    joy: 80,
    social: 80,
    bleeding: 0,
    downed: false,
    drafted: false,
    mentalBreakUntil: 0,
    job: { type: 'idle', label: 'Idle' },
    path: [],
  });
  p2.roles = { builder: true, miner: false, grower: true, cook: false, doctor: true, hauler: true, researcher: false };
  p2.priorities = { builder: 2, miner: 0, grower: 2, cook: 0, doctor: 1, hauler: 2, researcher: 0 };
  p2.skills.construction = 5;

  markGridDirty(state);
  return state;
}

export async function runUxControls18Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`uxControls18 failed: ${label}`);
    assertions++;
  };

  // ---------------------------------------------------------------------------
  // 1. RF-315: Challenge Code round-trip, determinism, and curated presets
  // ---------------------------------------------------------------------------
  {
    const baseCode = encodeChallengeCode({
      seed: 154029,
      biome: 'temperate',
      difficulty: 'chill',
      scenario: 'crashlanded',
      flags: { firstLight: true },
    });
    check(baseCode.startsWith('RF1-TEMP-CHIL-CRSH-154029-FL-'), `expected canonical RF1 format, got ${baseCode}`);
    check(baseCode.split('-').length === 7, 'code has 7 dash-separated sections including checksum');

    const decoded = decodeChallengeCode(`  ${baseCode.toLowerCase()}  `);
    check(decoded.ok && decoded.code === baseCode, 'case-insensitive & trimmed decode normalizes to canonical code');
    check(
      decoded.config?.seed === 154029 &&
        decoded.config?.biome === 'temperate' &&
        decoded.config?.difficulty === 'chill' &&
        decoded.config?.scenario === 'crashlanded' &&
        decoded.config?.flags.firstLight === true &&
        decoded.config?.flags.autopilot === false,
      'decoded config matches original fields exactly'
    );

    const biomes: BiomeType[] = ['temperate', 'desert', 'tundra'];
    const diffs: DifficultyType[] = ['chill', 'classic', 'merciless'];
    const scens: ScenarioType[] = ['crashlanded', 'lost_tribe', 'rich_explorer', 'naked_brutality'];
    const dirs: Array<DirectorId | undefined> = [undefined, 'vera', 'kestrel', 'zero_signal'];

    for (let i = 0; i < biomes.length; i++) {
      for (let j = 0; j < scens.length; j++) {
        const input = {
          seed: 7 + i * 100003 + j * 4099,
          biome: biomes[i],
          difficulty: diffs[(i + j) % diffs.length],
          scenario: scens[j],
          directorId: dirs[(i + j) % dirs.length],
          flags: {
            firstLight: (i + j) % 2 === 0,
            handsFree: j % 2 === 1,
            autopilot: i === 2,
          },
        };
        const c1 = encodeChallengeCode(input);
        const c2 = encodeChallengeCode(input);
        check(c1 === c2, 'deterministic encoding');
        const res = decodeChallengeCode(c1);
        check(res.ok && res.config !== undefined, `round-trip valid for ${c1}`);
        check(
          res.config!.seed === input.seed &&
            res.config!.biome === input.biome &&
            res.config!.difficulty === input.difficulty &&
            res.config!.scenario === input.scenario &&
            res.config!.flags.firstLight === Boolean(input.flags.firstLight) &&
            res.config!.flags.handsFree === Boolean(input.flags.handsFree) &&
            res.config!.flags.autopilot === Boolean(input.flags.autopilot),
          `round-trip values preserved for ${c1}`
        );
      }
    }

    // Curated presets validation
    check(CURATED_CHALLENGE_PRESETS.length >= 5, 'at least 5 curated challenge presets');
    const seenIds = new Set<string>();
    const seenCodes = new Set<string>();
    for (const preset of CURATED_CHALLENGE_PRESETS) {
      check(!seenIds.has(preset.id), `unique preset id ${preset.id}`);
      check(!seenCodes.has(preset.code), `unique preset code ${preset.code}`);
      seenIds.add(preset.id);
      seenCodes.add(preset.code);
      const dec = decodeChallengeCode(preset.code);
      check(dec.ok && dec.code === preset.code, `curated preset ${preset.id} validates cleanly`);
      check(preset.summary === describeChallenge(preset.config), `curated preset ${preset.id} has English summary`);
      check(findChallengePreset(preset.id)?.id === preset.id, `findChallengePreset resolves by id ${preset.id}`);
      check(findChallengePreset(preset.code.toLowerCase())?.id === preset.id, `findChallengePreset resolves by code ${preset.id}`);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. RF-315: Tamper, corruption, and malicious input rejection
  // ---------------------------------------------------------------------------
  {
    const valid = encodeChallengeCode({
      seed: 154029,
      biome: 'temperate',
      difficulty: 'chill',
      scenario: 'crashlanded',
      flags: { firstLight: true },
    });

    // Flipping any single character in any non-dash position must fail checksum or parsing
    let tamperChecks = 0;
    for (let idx = 0; idx < valid.length; idx++) {
      if (valid[idx] === '-') continue;
      const replacement = valid[idx] === '9' ? '8' : valid[idx] === 'A' ? 'B' : valid[idx] === '1' ? '2' : 'A';
      const tampered = valid.slice(0, idx) + replacement + valid.slice(idx + 1);
      check(!isValidChallengeCode(tampered), `tampered char at ${idx} (${tampered}) must be rejected`);
      tamperChecks++;
    }
    check(tamperChecks >= 24, 'tested single-character tamper across every payload & checksum char');

    // Construct a code with valid checksum on duplicate flags or unknown flags -> still rejected!
    const dupPayload = 'RF1-TEMP-CHIL-CRSH-154029-FLFL';
    const dupWithChk = `${dupPayload}-${computeChallengeChecksum(dupPayload)}`;
    check(!decodeChallengeCode(dupWithChk).ok, 'duplicate flags rejected even with matching checksum');

    const badDirPayload = 'RF1-TEMP-CHIL-CRSH-154029-DKDZ';
    const badDirWithChk = `${badDirPayload}-${computeChallengeChecksum(badDirPayload)}`;
    check(!decodeChallengeCode(badDirWithChk).ok, 'multiple director flags rejected');

    const malformedInputs = [
      '',
      '   ',
      'RF1-TEMP-CHIL-CRSH-154029-FL', // missing checksum
      'RF2-TEMP-CHIL-CRSH-154029-FL-0000', // wrong version
      'RF1-JUNG-CHIL-CRSH-154029-FL-0000', // unknown biome
      'RF1-TEMP-HARD-CRSH-154029-FL-0000', // unknown difficulty
      'RF1-TEMP-CHIL-SHIP-154029-FL-0000', // unknown scenario
      'RF1-TEMP-CHIL-CRSH--123-FL-0000', // negative seed / extra dash
      'RF1-TEMP-CHIL-CRSH-ABC123-FL-0000', // non-numeric seed
      'RF1-TEMP-CHIL-CRSH-154029-FL-0000-EXTRA', // extra segment
      'RF1-TEMP-CHIL-CRSH-154029-FL-0000<script>', // injection
      'RF1-TEMP-CHIL-CRSH-154029-FL-0000\u202E', // bidi override
      'https://evil.example/RF1-TEMP-CHIL-CRSH-154029-FL-0000', // URL
      'sk-proj-secret-api-key-1234567890', // API key string
      'A'.repeat(65), // oversized
    ];
    for (const bad of malformedInputs) {
      const res = decodeChallengeCode(bad);
      check(!res.ok && Boolean(res.error), `malformed input rejected: ${JSON.stringify(bad)}`);
    }

    let threwOnNegativeSeed = false;
    try {
      encodeChallengeCode({ seed: -5, biome: 'temperate', difficulty: 'chill', scenario: 'crashlanded' });
    } catch {
      threwOnNegativeSeed = true;
    }
    check(threwOnNegativeSeed, 'encodeChallengeCode throws on negative seed');

    let threwOnNaNSeed = false;
    try {
      encodeChallengeCode({ seed: Number.NaN, biome: 'temperate', difficulty: 'chill', scenario: 'crashlanded' });
    } catch {
      threwOnNaNSeed = true;
    }
    check(threwOnNaNSeed, 'encodeChallengeCode throws on NaN seed');
  }

  // ---------------------------------------------------------------------------
  // 3. RF-315: Zero private save leakage from GameState
  // ---------------------------------------------------------------------------
  {
    const s1 = buildCleanCampState(154029);
    s1.colonyId = 'colony_secret_uuid_999';
    s1.colonyName = 'TopSecretBase_XYZ';
    s1.eventLog = ['Private log entry with Bearer sk-secret-token'];
    s1.alerts.push({ id: 'a1', text: 'Secret alert for Dr. Alice Secret', type: 'info', createdAt: 10 });

    const s2 = buildCleanCampState(154029);
    s2.colonyId = 'totally_different_uuid_111';
    s2.colonyName = 'Another Private Colony';
    s2.pawns[0].name = 'Different Colonist Name';
    s2.resources.silver = 99999;

    const code1 = encodeStateChallengeCode(s1);
    const code2 = encodeStateChallengeCode(s2);
    const cfg1 = challengeFromState(s1);
    const desc1 = describeChallenge(cfg1);
    const serialized = `${code1} ${JSON.stringify(cfg1)} ${desc1}`;

    check(code1 === code2, 'two states with same run settings but different private save data produce identical challenge codes');
    check(isValidChallengeCode(code1), 'state-derived challenge code is valid');
    for (const secret of [
      'TopSecretBase_XYZ',
      'colony_secret_uuid_999',
      'Dr. Alice Secret',
      'Bob Private',
      'pawn_private_alice_99',
      'sk-secret-token',
      '99999',
    ]) {
      check(!serialized.includes(secret), `zero leakage of private token "${secret}"`);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. RF-062, RF-077, RF-211: Foreman, Idle, Power, & Warehouse Summary Selectors
  // ---------------------------------------------------------------------------
  {
    check(formatReviewEta(100, 100.02) === 'Now', 'formatReviewEta <= 0.05s is Now');
    check(formatReviewEta(100, 100.35) === 'in 0.3s' || formatReviewEta(100, 100.35) === 'in 0.4s', 'formatReviewEta sub-2s shows 1 decimal');
    check(formatReviewEta(100, 112.2) === 'in 12s', 'formatReviewEta seconds formatting');
    check(formatReviewEta(100, 175) === 'in 1m 15s', 'formatReviewEta minutes + seconds formatting');
    check(formatReviewEta(100, 220) === 'in 2m', 'formatReviewEta exact minutes formatting');

    const state = buildCleanCampState(224466);
    // Add a manual player blueprint so foremanReport has an order
    state.tiles[20][21].blueprint = {
      structure: 'table',
      progress: 0.4,
      workRequired: 1,
      playerOrder: true,
    };
    markGridDirty(state);

    // Without autopilot/handsFree: foreman should surface blockerReason clearly
    const blockedRows = foremanReport(state);
    check(blockedRows.length === 1, 'foremanReport returns manual table blueprint');
    const blockedSummary = summarizeForemanRow(state, blockedRows[0]);
    check(blockedSummary.status === 'waiting' && blockedSummary.statusLabel === 'Waiting', 'waiting status label');
    check(blockedSummary.progressPct === 40, 'progress percentage computed accurately');
    check(Boolean(blockedSummary.blockerReason && blockedSummary.blockerReason.includes('Autopilot off')), 'blockerReason surfaced when autopilot off');
    check(blockedSummary.nextReviewLabel.startsWith('in ') || blockedSummary.nextReviewLabel === 'Now', 'nextReviewLabel formatted');
    check(blockedSummary.locationLabel === '(21, 20)', 'locationLabel formatted');

    // With autopilot enabled: foreman assigns primary + backup builder
    activateAutopilot(state);
    const activeRows = foremanReport(state);
    check(activeRows.length === 1, 'foremanReport returns active blueprint order');
    const activeSummary = summarizeForemanRow(state, activeRows[0]);
    check(activeSummary.workerLabel === 'Dr. Alice Secret', 'highest-skill builder picked as primary');
    check(activeSummary.backupWorker === 'Bob Private', 'second healthy builder surfaced as backupWorker');
    check(Boolean(activeSummary.backupLabel && activeSummary.backupLabel.includes('Bob Private')), 'backupLabel formatted with backup worker');
    check(activeSummary.blockerReason === null, 'no blocker when ready/working');

    // Idle watch summary: healthy idle colonists with safe work available -> warn
    const idleWarn = summarizeColonyIdle(state);
    check(idleWarn.tone === 'warn' && idleWarn.healthyIdleWithWorkCount >= 1, 'idle summary flags healthy idle colonists with safe work');
    check(idleWarn.flaggedRows.length >= 1 && idleWarn.flaggedRows[0].nextReviewLabel.length > 0, 'idle summary includes flagged colonist rows with next review ETA');

    // Make both colonists actively working -> idle summary becomes healthy
    state.pawns[0].job = { type: 'build', targetX: 21, targetY: 20, label: 'Building Table' };
    state.pawns[1].job = { type: 'research', label: 'Researching' };
    const idleOk = summarizeColonyIdle(state);
    check(idleOk.tone === 'ok' && idleOk.healthyIdleWithWorkCount === 0, 'idle summary healthy when crew active');
    check(idleOk.headline.includes('All 2 colonists active or resting'), `concise English idle headline: ${idleOk.headline}`);

    // Power grid summary across stages: locked -> need_solar -> online with benefit
    state.research.unlocked.electricity = false;
    const pLocked = summarizePowerGrid(state);
    check(pLocked.stage === 'locked' && pLocked.stageLabel === 'Locked' && Boolean(pLocked.blocker), 'power summary locked stage & blocker');

    state.research.unlocked.electricity = true;
    const pNeedSolar = summarizePowerGrid(state);
    check(pNeedSolar.stage === 'need_solar' && pNeedSolar.stageLabel === 'Needs Solar', 'power summary need_solar stage');

    state.tiles[18][18].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
    state.tiles[18][19].structure = { type: 'battery', hp: 100, maxHp: 100 };
    state.tiles[18][20].structure = { type: 'stove', hp: 100, maxHp: 100 };
    state.batteryCharge = 250;
    markGridDirty(state);
    const pOnline = summarizePowerGrid(state);
    check(pOnline.stage === 'online' && pOnline.hasBenefit && pOnline.blocker === null, 'power summary online with active benefit');
    check(pOnline.benefitLine.includes('Powering 1 active unit'), `power benefit line: ${pOnline.benefitLine}`);

    // Warehouse storage summary: none -> indoor shelf -> full
    const stNone = summarizeWarehouseStorage(state);
    check(stNone.badge === 'None' && stNone.tone === 'warn' && stNone.tiles === 0, 'storage summary when no stockpile/shelves');

    // Build a 3x3 enclosed room around (10, 10) with a shelf at (10, 10)
    for (let y = 9; y <= 11; y++) {
      for (let x = 9; x <= 11; x++) {
        if (x === 10 && y === 10) {
          state.tiles[y][x].structure = { type: 'shelf', hp: 80, maxHp: 80 };
        } else if (x === 10 && y === 11) {
          state.tiles[y][x].structure = { type: 'door', hp: 80, maxHp: 80 };
        } else {
          state.tiles[y][x].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
        }
      }
    }
    markGridDirty(state);
    const stIndoor = summarizeWarehouseStorage(state);
    check(stIndoor.shelfTiles === 1 && stIndoor.warehouseTiles === 1 && stIndoor.totalCapacity === 8, 'indoor shelf provides 8 slots');
    check(stIndoor.tone === 'ok' && stIndoor.badge === '8 free' && stIndoor.detailLine.includes('1 indoor') && stIndoor.detailLine.includes('1 shelf'), 'storage summary details indoor shelf');

    for (let k = 0; k < 8; k++) {
      state.groundItems.push({ id: `g_${k}`, type: 'wood', amount: 10, x: 10.5, y: 10.5 });
    }
    const stFull = summarizeWarehouseStorage(state);
    check(stFull.full && stFull.badge === 'Full' && stFull.tone === 'warn' && stFull.freeSlots === 0, 'storage summary flags full warehouse');
  }

  // ---------------------------------------------------------------------------
  // 5. RF-077 & RF-211: Colonist Inspector decision separation
  // ---------------------------------------------------------------------------
  {
    const state = buildCleanCampState(335577);
    const [alice, bob] = state.pawns;

    // Case A: Active task matching lastDecisionTrace
    alice.job = { type: 'build', targetX: 21, targetY: 20, label: 'Building Table' };
    alice.lastDecisionTrace = [
      { jobType: 'build', label: 'Building Table', score: 92, reason: 'Assigned priority 1 construction', chosen: true },
      { jobType: 'harvest', label: 'Harvesting Rice', score: 65, reason: 'Mature crop nearby', chosen: false },
    ];
    const activeExp = summarizeColonistExplainability(state, alice);
    check(activeExp.currentTaskLabel === 'Building Table', 'live task label matches current job');
    check(activeExp.currentReason === 'Assigned priority 1 construction', 'live reason uses matching chosen trace');
    check(activeExp.previousDecision === null, 'no stale previousDecision when trace matches current job');
    check(activeExp.blocker === null, 'no blocker while actively working');
    check(activeExp.backupWorkerName === bob.name && Boolean(activeExp.backupLabel?.includes(bob.name)), 'backup worker surfaces healthy Bob');
    check(activeExp.nextReviewLabel.length > 0, 'next review ETA formatted');
    check(activeExp.alternatives.length === 1 && activeExp.alternatives[0].includes('Harvesting Rice'), 'top alternative surfaced');

    // Case B: Pawn became idle while old build trace remains on pawn.lastDecisionTrace
    alice.job = { type: 'idle', label: 'Idle' };
    const idleExp = summarizeColonistExplainability(state, alice);
    check(idleExp.currentTaskLabel === 'Idle', 'idle task separated from old build trace');
    check(!idleExp.currentReason.includes('Assigned priority 1 construction'), 'old trace reason does NOT leak into currentReason');
    check(Boolean(idleExp.previousDecision && idleExp.previousDecision.includes('Building Table')), 'old trace cleanly separated into previousDecision');
    check(Boolean(idleExp.blocker), 'live blocker surfaced separately when idle');

    // Case C: Pawn switched to eating while old build trace remains
    alice.job = { type: 'eat', label: 'Eating Meal' };
    const eatExp = summarizeColonistExplainability(state, alice);
    check(eatExp.currentTaskLabel === 'Eating Meal', 'switched job displays live job label');
    check(eatExp.currentReason === 'Following current orders', 'stale build reason does not overwrite live eating reason');
    check(Boolean(eatExp.previousDecision && eatExp.previousDecision.includes('Assigned priority 1 construction')), 'stale build reason preserved in previousDecision');

    // Case D: Drafted pawn interrupts work and surfaces live blocker + separates old trace
    alice.drafted = true;
    const draftedExp = summarizeColonistExplainability(state, alice);
    check(draftedExp.isInterrupted && draftedExp.currentTaskLabel === 'Drafted (manual hold)', 'drafted interruption labeled clearly');
    check(Boolean(draftedExp.blocker), 'drafted blocker surfaced');
    check(Boolean(draftedExp.previousDecision), 'old trace kept strictly separate when drafted');
  }

  return {
    assertions,
    detail: 'RF-315 challenge codes (round-trip, tamper rejection, presets, zero private leakage) & RF-062/RF-077/RF-211 foreman/idle/power/storage/inspector explainability selectors',
  };
}
