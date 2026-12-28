import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import {
  deserializeGeopoliticsLegacy17State,
  ensureDynamicHistfigsAndCorridors,
  ensureGeopoliticsLegacy17,
  getWorldFrontlineEvents,
  serializeGeopoliticsLegacy17State,
  setHistfigStatus,
  stepDynamicHistfigsDay,
  stepWorldFrontlineEvents,
  type WorldFrontlineEventKind,
} from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  FRONTIER_RELIC_CATALOG,
  FRONTIER_RELIC_IDS,
  getExpeditionBriefingSummary,
  getInstalledRelicsSummary,
  getRelicEffectModifiers,
  installFrontierRelic,
  launchExpedition,
  resolveExpeditionChoice,
  stepExpeditions,
  stepLivingWorldDay,
  type FrontierRelicId,
} from '../src/game/world/livingWorld';

const noopAlert = () => {};

const FORBIDDEN_RAW_TOKENS =
  /\[Histfig\]|\bHISTFIG\b|\(alive\)|\(dead\)|\(imprisoned\)|\(exiled\)|\boutlander_union\b|\bstarfarer_guild\b|\bbloodclaw_pirates\b|\bmechanoid_hive\b|\bcor_[a-z_]+\b|\bhf_[a-z_]+\b|\bnode_[a-z_]+\b/i;

function isCleanEnglishDispatch(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) &&
    !FORBIDDEN_RAW_TOKENS.test(text)
  );
}

function makeColony(seed: number, name = 'Relic Watch'): GameState {
  const s = runWithClock({ rng: seed, sequence: 19, remainder: 0 }, () =>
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
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 95;
    p.rest = 95;
    p.mood = 84;
    p.awayOnExpeditionId = undefined;
    p.drafted = false;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Idle' };
  }
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 999999;
  return s;
}

export function runWave19FrontierRelicsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave19FrontierRelics] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Catalog Integrity & Pure Read-Only Fresh State Baselines
  // =========================================================================
  {
    check(FRONTIER_RELIC_IDS.length === 3, 'Catalog defines exactly 3 unique Frontier Relics');
    for (const id of FRONTIER_RELIC_IDS) {
      const def = FRONTIER_RELIC_CATALOG[id];
      check(Boolean(def) && def.id === id, `Catalog entry exists for ${id}`);
      check(
        def.installCost.steel === 10 && def.installCost.stone === 8,
        `${id} has honest real installation cost (10 Steel, 8 Stone)`
      );
      check(
        isCleanEnglishDispatch(def.name) &&
          isCleanEnglishDispatch(def.effectLabel) &&
          isCleanEnglishDispatch(def.description),
        `${id} catalog strings are 100% clean English with zero raw tags`
      );
    }

    const fresh = makeColony(19001, 'Fresh Outpost');
    const beforeJson = JSON.stringify(fresh);
    const baseMods = getRelicEffectModifiers(fresh);
    const baseSummary = getInstalledRelicsSummary(fresh);
    const afterJson = JSON.stringify(fresh);

    check(beforeJson === afterJson, 'getInstalledRelicsSummary & getRelicEffectModifiers perform ZERO mutations on fresh state');
    check(
      baseMods.solarMult === 1 &&
        baseMods.expeditionSpeedMult === 1 &&
        baseMods.expeditionTravelTimeMult === 1 &&
        baseMods.coldCropResilienceMult === 1,
      'Fresh state starts with neutral 1.0 relic modifiers'
    );
    check(
      baseSummary.discoveredCount === 0 &&
        baseSummary.installedCount === 0 &&
        baseSummary.totalCatalogCount === 3 &&
        isCleanEnglishDispatch(baseSummary.summaryLine),
      'Fresh state summary reports 0/3 relics cleanly in English'
    );

    // Installing an undiscovered relic must fail cleanly with ZERO mutations
    fresh.resources.steel = 40;
    fresh.resources.stone = 40;
    const preUndisc = JSON.stringify(fresh);
    const undiscRes = installFrontierRelic(fresh, 'archon_solar_lens');
    check(
      !undiscRes.ok &&
        undiscRes.reason === 'not_discovered' &&
        undiscRes.costDeducted.steel === 0 &&
        undiscRes.costDeducted.stone === 0 &&
        JSON.stringify(fresh) === preUndisc,
      'Installing an undiscovered relic fails cleanly with zero resource or state mutation'
    );
  }

  // =========================================================================
  // 2. Stage-2 Mystery Vaults -> 1-of-1 Relic Discovery & Strict Anti-Farming
  // =========================================================================
  {
    const s = makeColony(19002, 'Vault Seeker');
    s.day = 8;
    s.gameTime = 8 * SECONDS_PER_DAY;
    s.resources.meal = 60;
    s.resources.steel = 15;
    s.resources.stone = 15;
    s.resources.silver = 100;

    const scout = s.pawns[0];
    scout.weapon = 'rifle';
    scout.skills.shooting = 10;
    scout.skills.intellectual = 10;
    scout.skills.medical = 10;

    const vaultRuns: Array<{
      nodeId: string;
      choiceId: string;
      relicId: FrontierRelicId;
    }> = [
      { nodeId: 'node_ancient_vault', choiceId: 'commune', relicId: 'archon_solar_lens' },
      { nodeId: 'node_orbital_archive', choiceId: 'decode_spindles', relicId: 'orbital_star_compass' },
      { nodeId: 'node_cryo_conservatory', choiceId: 'extract_cultures', relicId: 'cryo_seed_vault' },
    ];

    for (let i = 0; i < vaultRuns.length; i++) {
      const run = vaultRuns[i];
      const node = s.worldNodes!.find((n) => n.id === run.nodeId)!;
      check(Boolean(node), `Stage-2 vault node ${run.nodeId} exists`);
      node.discovered = true;
      node.resolved = false;

      const launched = launchExpedition(s, run.nodeId, [scout.id], noopAlert, {
        enforceRations: true,
        allowUnprovisioned: false,
      });
      check(launched, `Launch expedition to ${run.nodeId} succeeds`);

      const exp = s.activeExpeditions![0];
      s.gameTime = exp.arrivesAt + 0.1;
      stepExpeditions(s, noopAlert);
      check(exp.status === 'dilemma', `${run.nodeId} reaches dilemma`);

      const msg = resolveExpeditionChoice(s, exp.id, run.choiceId, () => 0.95);
      check(
        msg.includes(FRONTIER_RELIC_CATALOG[run.relicId].name),
        `Resolving ${run.nodeId} announces recovery of ${FRONTIER_RELIC_CATALOG[run.relicId].name}`
      );

      s.gameTime = exp.returnsAt + 0.1;
      stepExpeditions(s, noopAlert);
      check(s.activeExpeditions!.length === 0 && !scout.awayOnExpeditionId, `Scout returned from ${run.nodeId}`);

      const summary = getInstalledRelicsSummary(s);
      check(
        summary.discoveredCount === i + 1 && summary.discoveredIds.includes(run.relicId),
        `Relic ${run.relicId} discovered once (${summary.discoveredCount}/${i + 1})`
      );
      check(
        summary.installedCount === 0,
        `Recovered relic ${run.relicId} stays uninstalled until pedestal construction is paid`
      );

      // Strict 1-of-1 anti-farming: re-launch blocked, direct exploit blocked, direct duplicate award blocked!
      check(
        !launchExpedition(s, run.nodeId, [scout.id], noopAlert),
        `Re-launching to depleted ${run.nodeId} is hard-blocked`
      );
      s.activeExpeditions!.push({
        id: `exp_dup_${run.nodeId}`,
        nodeId: run.nodeId,
        nodeName: node.name,
        pawnIds: [scout.id],
        departedAt: s.gameTime,
        arrivesAt: s.gameTime,
        returnsAt: s.gameTime + 16,
        status: 'dilemma',
        choices: [{ id: run.choiceId, label: 'Replay', desc: 'Replay' }],
      });
      const dupResolveMsg = resolveExpeditionChoice(s, `exp_dup_${run.nodeId}`, run.choiceId);
      check(/depleted/i.test(dupResolveMsg), `Direct exploit resolve on depleted ${run.nodeId} returns depleted`);
      s.activeExpeditions = [];
      scout.awayOnExpeditionId = undefined;

      const dupAward = awardFrontierRelic(s, run.relicId);
      check(
        !dupAward.ok &&
          dupAward.alreadyAwarded &&
          dupAward.reason === 'already_discovered',
        `Duplicate awardFrontierRelic(${run.relicId}) is strictly rejected`
      );
      const afterDup = getInstalledRelicsSummary(s);
      check(
        afterDup.discoveredCount === i + 1 &&
          afterDup.discoveredIds.filter((x) => x === run.relicId).length === 1,
        `No duplicate entry created for ${run.relicId}`
      );
    }

    // Uninstalled relics must NOT grant premature bonuses
    const preInstallMods = getRelicEffectModifiers(s);
    check(
      preInstallMods.solarMult === 1 &&
        preInstallMods.expeditionSpeedMult === 1 &&
        preInstallMods.coldCropResilienceMult === 1,
      'Discovered-but-uninstalled relics grant 0 premature bonuses'
    );

    // =========================================================================
    // 3. Atomic Installation Deduction, Short-Stock Rejection & Accurate Modifiers
    // =========================================================================
    // 3a. Short Steel (9 Steel, 20 Stone) -> fails cleanly, 0 deducted
    s.resources.steel = 9;
    s.resources.stone = 20;
    const shortSteel = installFrontierRelic(s, 'archon_solar_lens');
    check(
      !shortSteel.ok &&
        shortSteel.reason === 'insufficient_resources' &&
        shortSteel.missing?.steel === 1 &&
        s.resources.steel === 9 &&
        s.resources.stone === 20 &&
        getRelicEffectModifiers(s).solarMult === 1,
      'Short Steel (9/10) rejects archon_solar_lens install with ZERO deduction'
    );

    // 3b. Short Stone (25 Steel, 7 Stone) -> fails cleanly, 0 deducted
    s.resources.steel = 25;
    s.resources.stone = 7;
    const shortStone = installFrontierRelic(s, 'archon_solar_lens');
    check(
      !shortStone.ok &&
        shortStone.reason === 'insufficient_resources' &&
        shortStone.missing?.stone === 1 &&
        s.resources.steel === 25 &&
        s.resources.stone === 7 &&
        getRelicEffectModifiers(s).solarMult === 1,
      'Short Stone (7/8) rejects archon_solar_lens install with ZERO deduction'
    );

    // 3c. Install Archon Solar Lens -> -10 Steel, -8 Stone -> solarMult === 1.15
    s.resources.steel = 35;
    s.resources.stone = 30;
    const instSolar = installFrontierRelic(s, 'archon_solar_lens');
    check(
      instSolar.ok &&
        instSolar.costDeducted.steel === 10 &&
        instSolar.costDeducted.stone === 8 &&
        s.resources.steel === 25 &&
        s.resources.stone === 22 &&
        getRelicEffectModifiers(s).solarMult === 1.15 &&
        getRelicEffectModifiers(s).expeditionSpeedMult === 1 &&
        getRelicEffectModifiers(s).coldCropResilienceMult === 1,
      'Installing archon_solar_lens deducts 10 Steel & 8 Stone and yields solarMult=1.15'
    );

    // Anti-double-install check
    const doubleInst = installFrontierRelic(s, 'archon_solar_lens');
    check(
      !doubleInst.ok &&
        doubleInst.reason === 'already_installed' &&
        s.resources.steel === 25 &&
        s.resources.stone === 22,
      'Double-installing archon_solar_lens is rejected with ZERO extra deduction'
    );

    // 3d. Measure baseline expedition travel time BEFORE Orbital Star Compass
    const briefingBeforeCompass = getExpeditionBriefingSummary(s, 'node_pirate_camp', [scout.id]);
    const instCompass = installFrontierRelic(s, 'orbital_star_compass');
    check(
      instCompass.ok &&
        s.resources.steel === 15 &&
        s.resources.stone === 14 &&
        getRelicEffectModifiers(s).expeditionSpeedMult === 1.25 &&
        getRelicEffectModifiers(s).expeditionTravelTimeMult === 0.8,
      'Installing orbital_star_compass deducts 10 Steel & 8 Stone and yields -20% travel time (1.25x speed)'
    );
    const briefingAfterCompass = getExpeditionBriefingSummary(s, 'node_pirate_camp', [scout.id]);
    check(
      briefingAfterCompass.outboundHours < briefingBeforeCompass.outboundHours &&
        briefingAfterCompass.travelHours < briefingBeforeCompass.travelHours &&
        Math.abs(briefingAfterCompass.travelHours / briefingBeforeCompass.travelHours - 0.8) < 0.05,
      `Orbital Star Compass actively cuts expedition travel time by ~20% (${briefingBeforeCompass.travelHours}h -> ${briefingAfterCompass.travelHours}h)`
    );

    // Verify actual launched expedition timestamps reflect the -20% duration
    const pirateLaunch = launchExpedition(s, 'node_pirate_camp', [scout.id], noopAlert);
    check(pirateLaunch, 'Launch expedition with installed Orbital Star Compass succeeds');
    const pirateExp = s.activeExpeditions![0];
    const expectedOutbound = 2 * 28 * 0.8; // distanceDays=2 -> 56s * 0.8 = 44.8s
    check(
      Math.abs(pirateExp.arrivesAt - pirateExp.departedAt - expectedOutbound) < 0.01,
      `Launched expedition outbound duration reduced 20% (expected ${expectedOutbound}s, got ${(pirateExp.arrivesAt - pirateExp.departedAt).toFixed(2)}s)`
    );
    s.activeExpeditions = [];
    scout.awayOnExpeditionId = undefined;

    // 3e. Install Cryo Seed Vault -> -10 Steel, -8 Stone -> coldCropResilienceMult === 1.18
    const instCryo = installFrontierRelic(s, 'cryo_seed_vault');
    check(
      instCryo.ok &&
        s.resources.steel === 5 &&
        s.resources.stone === 6 &&
        getRelicEffectModifiers(s).coldCropResilienceMult === 1.18 &&
        getRelicEffectModifiers(s).solarMult === 1.15 &&
        getRelicEffectModifiers(s).expeditionSpeedMult === 1.25,
      'Installing cryo_seed_vault deducts 10 Steel & 8 Stone and yields coldCropResilienceMult=1.18 alongside all 3 modifiers'
    );

    // Pure read-only check with all 3 installed
    const snapMidBefore = JSON.stringify(s);
    const fullSummary = getInstalledRelicsSummary(s);
    const snapMidAfter = JSON.stringify(s);
    check(snapMidBefore === snapMidAfter, 'getInstalledRelicsSummary performs ZERO mutations with all 3 relics installed');
    check(
      fullSummary.discoveredCount === 3 &&
        fullSummary.installedCount === 3 &&
        fullSummary.pendingInstallIds.length === 0 &&
        isCleanEnglishDispatch(fullSummary.summaryLine),
      'Summary accurately reports 3/3 installed relics in clean English'
    );
  }

  // =========================================================================
  // 4. Clean Frontier Journalism + Deterministic stepWorldFrontlineEvents (<= 6)
  // =========================================================================
  {
    const a = makeColony(19005, 'Frontline A');
    const b = makeColony(19005, 'Frontline B');

    const resBefore = { ...a.resources };
    const seenKinds = new Set<WorldFrontlineEventKind>();
    const allDispatches: string[] = [];

    for (let day = 2; day <= 32; day++) {
      a.day = day;
      b.day = day;
      a.gameTime = day * SECONDS_PER_DAY;
      b.gameTime = day * SECONDS_PER_DAY;

      stepLivingWorldDay(a, noopAlert);
      stepLivingWorldDay(b, noopAlert);

      const evA = getWorldFrontlineEvents(a);
      const evB = getWorldFrontlineEvents(b);

      check(
        evA.length <= 6 && evB.length <= 6,
        `Day ${day}: frontlineEvents strictly bounded <= 6 (got ${evA.length})`
      );
      check(
        JSON.stringify(evA) === JSON.stringify(evB),
        `Day ${day}: stepWorldFrontlineEvents is 100% deterministic for identical mapSeed`
      );

      // Same-day idempotency check
      const repeat = stepWorldFrontlineEvents(a);
      check(
        !repeat.triggered && repeat.event === null && repeat.totalEvents === evA.length,
        `Day ${day}: same-day stepWorldFrontlineEvents is strictly idempotent`
      );

      for (const ev of evA) {
        seenKinds.add(ev.kind);
        allDispatches.push(ev.headline, ev.impactSummary);
      }
      for (const news of a.worldNews ?? []) {
        allDispatches.push(news);
      }
    }

    // Verify all 3 external faction frontline event categories occurred across 32 days
    check(
      seenKinds.has('trade_treaty') &&
        seenKinds.has('regional_shortage') &&
        seenKinds.has('border_clash'),
      `32-day hands-free simulation organically produced trade_treaty, regional_shortage & border_clash (got ${Array.from(seenKinds).join(', ')})`
    );

    // Also test setHistfigStatus & stepDynamicHistfigsDay for clean journalism (zero [Histfig], (alive), raw IDs)
    const { histfigs } = ensureDynamicHistfigsAndCorridors(a);
    const raider = histfigs.find((h) => h.role === 'raider_captain')!;
    const flip = setHistfigStatus(a, raider.id, 'imprisoned', {
      actorName: 'Border Patrol',
      reason: 'Captured near Salt Ravine',
    });
    check(flip.ok && isCleanEnglishDispatch(flip.headline), `setHistfigStatus headline is clean frontier journalism ("${flip.headline}")`);

    a.day = 36;
    a.gameTime = 36 * SECONDS_PER_DAY;
    stepDynamicHistfigsDay(a);
    for (const news of a.worldNews ?? []) {
      allDispatches.push(news);
    }

    check(allDispatches.length >= 10, `Collected ${allDispatches.length} world & frontline dispatches to audit`);
    for (const line of allDispatches) {
      check(
        isCleanEnglishDispatch(line),
        `World dispatch has ZERO [Histfig]/(alive)/raw IDs and is 100% English ("${line}")`
      );
    }

    // Verify stepWorldFrontlineEvents alone never conjures or deducts player colony resources
    const isolated = makeColony(19006, 'Neutral Watch');
    isolated.day = 10;
    isolated.gameTime = 10 * SECONDS_PER_DAY;
    const stockBefore = JSON.stringify(isolated.resources);
    const forcedTreaty = stepWorldFrontlineEvents(isolated, { force: true, kind: 'trade_treaty' });
    const forcedShortage = stepWorldFrontlineEvents(isolated, { force: true, kind: 'regional_shortage' });
    const forcedClash = stepWorldFrontlineEvents(isolated, { force: true, kind: 'border_clash' });
    check(
      forcedTreaty.triggered && forcedShortage.triggered && forcedClash.triggered,
      'Forced frontline triggers fire cleanly for all 3 event kinds'
    );
    check(
      JSON.stringify(isolated.resources) === stockBefore,
      'External faction frontline events NEVER conjure or deduct player colony resources'
    );
    check(resBefore.silver >= 0, 'Baseline resources valid');

    // Pure read-only check on getWorldFrontlineEvents
    const pureBefore = JSON.stringify(a);
    const roEvents = getWorldFrontlineEvents(a);
    check(
      JSON.stringify(a) === pureBefore && roEvents.length > 0 && roEvents.length <= 6,
      'getWorldFrontlineEvents is pure read-only and bounded <= 6'
    );

    // GeopoliticsLegacy17 serialization round-trip + corrupt oversized array cap
    const geoJson = serializeGeopoliticsLegacy17State(a);
    const restoredGeo = deserializeGeopoliticsLegacy17State(geoJson);
    check(
      Boolean(restoredGeo) &&
        (restoredGeo!.frontlineEvents?.length ?? 0) === roEvents.length &&
        (restoredGeo!.frontlineEvents?.length ?? 0) <= 6,
      'GeopoliticsLegacy17 serialization round-trips frontlineEvents cleanly'
    );
    const bloatedRaw = JSON.parse(geoJson) as Record<string, unknown>;
    bloatedRaw.frontlineEvents = Array.from({ length: 14 }, (_, idx) => ({
      id: `fl_${idx}`,
      worldDay: idx + 1,
      kind: 'trade_treaty',
      headline: `Day ${idx + 1}: [Histfig] Pact (alive) signed`,
      corridorName: 'Timber Basin Road',
      involvedFactions: ['Outlander Union'],
      impactSummary: 'Trade eased',
    }));
    const cappedGeo = deserializeGeopoliticsLegacy17State(JSON.stringify(bloatedRaw));
    check(
      (cappedGeo?.frontlineEvents?.length ?? 0) === 6 &&
        cappedGeo!.frontlineEvents!.every((e) => isCleanEnglishDispatch(e.headline)),
      'Deserialization strictly caps oversized frontlineEvents to <= 6 and sanitizes legacy raw tags'
    );

    // =========================================================================
    // 5. Full Save Payload Round-Trip & Strict < 120 KB Save Budget
    // =========================================================================
    a.resources.steel = 60;
    a.resources.stone = 60;
    for (const id of FRONTIER_RELIC_IDS) {
      awardFrontierRelic(a, id);
      installFrontierRelic(a, id);
    }
    const exported = exportCurrentProgress(a);
    const saveBytes = Buffer.byteLength(exported, 'utf8');
    check(
      saveBytes < 120 * 1024,
      `36-day colony save with all 3 Frontier Relics & Frontline Events stays strictly < 120 KB (actual ${(saveBytes / 1024).toFixed(1)} KB)`
    );

    const parsedSave = JSON.parse(exported) as { state?: GameState } & GameState;
    const savedState = parsedSave.state ?? parsedSave;
    const savedRelics = getInstalledRelicsSummary(savedState);
    const savedMods = getRelicEffectModifiers(savedState);
    const savedGeo = ensureGeopoliticsLegacy17(savedState);
    check(
      savedRelics.installedCount === 3 &&
        savedMods.solarMult === 1.15 &&
        savedMods.expeditionSpeedMult === 1.25 &&
        savedMods.coldCropResilienceMult === 1.18 &&
        (savedGeo.frontlineEvents?.length ?? 0) <= 6 &&
        (savedGeo.frontlineEvents?.length ?? 0) >= 1,
      'Frontier Relics (3/3) and bounded Frontline Events (<=6) round-trip intact in compact save payload'
    );
  }

  return {
    assertions,
    detail:
      '1-of-1 Stage-2 Vault Frontier Relics (anti-farming, atomic 10 Steel/8 Stone install, +15% solar / -20% expedition travel / +18% cold crop resilience), clean frontier journalism (zero [Histfig]/(alive)/raw IDs), deterministic bounded (<=6) stepWorldFrontlineEvents & <120KB save verified',
  };
}
