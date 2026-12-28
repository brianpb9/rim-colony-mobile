import {
  acceptLiveAdviceResult,
  adviserContext,
  ALLOWED_LEADER_VOTE_KEYS,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  requestCouncilAdvice,
  VALID_COLONY_TRADITION_IDS,
  VALID_FRONTIER_RELIC_IDS,
  VALID_PUBLIC_HEARING_RULINGS,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  adjustPatronSilver,
  getCivicPolitics16State,
  getPatronSilver,
  openPrivateEnterprise,
  PUBLIC_HEARING_COOLDOWN_DAYS,
  type PublicHearingRuling,
} from '../src/game/social/civicPolitics16';
import {
  getActiveColonyTraditions,
  getColonyTraditionModifiers,
  MAX_COLONY_TRADITIONS,
  type ColonyTraditionId,
} from '../src/game/social/societyLegacy16';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  getInstalledRelicsSummary,
  getRelicEffectModifiers,
  stepRegionalMarketCycle,
  type FrontierRelicId,
} from '../src/game/world/livingWorld';

const RAW_CULTURE_RELIC_SLUG_RE =
  /\b(?:frontier_hospitality|iron_guild_oath|hearth_storytellers|vigilant_militia|forgive_and_reconcile|fine_and_restitution|public_censure|archon_solar_lens|orbital_star_compass|cryo_seed_vault)\b/i;

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 74,
    tenureDays: 12,
  };
}

function makeCultureRelicColony(seed = 200401, opts?: { bareMilestones?: boolean }): GameState {
  const s = runWithClock({ rng: seed, sequence: 92000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 20 Culture ${seed}`,
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  );

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, 4);
  while (crew.length < 4) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(30 + crew.length, 21, crew.length, 'pistol', used));
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 480;
  s.day = 12;
  s.hour = 12;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.raidsDefeated = 0;
  if (s.stats) s.stats.raidersDefeated = 0;
  s.relationships = {};
  Object.assign(s.resources, {
    meal: 36,
    raw_food: 24,
    wood: 180,
    steel: 45,
    stone: 35,
    medicine: 10,
    silver: 200,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        cropGrowth: 0,
        filth: 0,
      });
    }
  }

  const place = (x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) => {
    const maxHp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  };

  for (let y = 18; y <= 23; y++) {
    for (let x = 27; x <= 34; x++) {
      const border = y === 18 || y === 23 || x === 27 || x === 34;
      if (border) {
        if (x === 30 && y === 23) place(x, y, 'door');
        else place(x, y, 'wood_wall');
      } else {
        s.tiles[y][x].structure = { type: 'wood_floor', hp: 50, maxHp: 50 };
      }
    }
  }
  place(29, 20, 'campfire');
  place(28, 19, 'bed');
  place(30, 19, 'bed');
  place(32, 19, 'bed');
  place(33, 19, 'bed');
  if (!opts?.bareMilestones) {
    place(28, 22, 'forge');
    place(31, 22, 'tavern_bar');
  }

  for (const [ry, rx] of [[25, 30], [25, 31]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[25][28].blueprint = {
    structure: 'bed',
    progress: 0,
    workRequired: 2.5,
  };

  const names = ['MayorBram', 'KeeperNora', 'SmithTaro', 'ScoutLyra'];
  const ids = ['w20-mayor-bram', 'w20-keeper-nora', 'w20-smith-taro', 'w20-scout-lyra'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 26 + i * 3,
      isYouth: false,
      x: 29.5 + i * 0.5,
      y: 20.5,
      mood: 76,
      joy: 74,
      social: 75,
      food: 90,
      rest: 90,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      drafted: false,
      carrying: null,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      speechBubble: null,
      isMayor: i === 0,
      weapon: i === 0 ? 'rifle' : 'pistol',
      memories: [],
    });
    if (p.psych) {
      p.psych.stress = 12;
    }
    p.roles = {
      doctor: false,
      builder: true,
      hauler: false,
      researcher: false,
      grower: true,
      cook: true,
      miner: false,
    };
    p.priorities = {
      doctor: 0,
      builder: 2,
      hauler: 0,
      researcher: 0,
      grower: 2,
      cook: 2,
      miner: 0,
    };
    p.skills.construction = 6 + i;
    p.skills.cooking = 6 + (i === 1 ? 3 : 0);
    p.skills.growing = 6;
    delete p.aim;
  }
  s.mayorId = ids[0];

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

function seedOpenDebtDispute(
  s: GameState,
  debtorId: string,
  creditorId: string,
  amountSilver: number,
): string {
  const ent = openPrivateEnterprise(s, {
    proprietorId: creditorId,
    name: 'Lantern Hearth Tavern',
    kind: 'tavern',
    venueType: 'tavern_bar',
    location: { x: 31, y: 22 },
    startingSilver: 18,
  });
  const cp = getCivicPolitics16State(s);
  adjustPatronSilver(s, debtorId, 22);
  adjustPatronSilver(s, creditorId, 14);
  const entId = ent.enterprise?.id ?? 'ent_w20_tavern';
  cp.patronageDebts.push({
    id: `debt_w20_${s.day}_${cp.patronageDebts.length + 1}`,
    debtorId,
    creditorId,
    enterpriseId: entId,
    amountSilver,
    createdDay: s.day,
    dueDay: s.day + 2,
    status: 'open',
  });
  return entId;
}

function totalColonyAndWalletSilver(s: GameState): number {
  const cp = getCivicPolitics16State(s);
  let purseSum = 0;
  for (const p of s.pawns) {
    purseSum += getPatronSilver(s, p.id);
  }
  let entSum = 0;
  for (const e of cp.enterprises) {
    entSum += Math.max(0, Math.floor(e.privateSilver ?? 0));
  }
  return Math.max(0, Math.floor(s.resources.silver ?? 0)) + purseSum + entSum;
}

export async function runWave20LlmCultureRelicsTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave20LlmCultureRelics] ${msg}`);
    assertions += 1;
  };

  const secretKey = 'sk-Wave20CultureRelicSecretKey9876543210';

  // =========================================================================
  // 1. Read-Only adviserContext & <= 1650 char buildColonyBrief Budget
  //    (Fresh Colony Zero-Alloc + Rich Stressed Colony + Zero PII)
  // =========================================================================
  {
    const fresh = makeCultureRelicColony(200401, { bareMilestones: true });
    const saveBeforeFresh = exportCurrentProgress(fresh);

    const freshCtx = adviserContext(fresh);
    const freshBrief = buildColonyBrief(fresh);

    check(
      exportCurrentProgress(fresh) === saveBeforeFresh,
      'adviserContext & buildColonyBrief are strictly read-only on fresh colony',
    );
    check(
      (fresh as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined &&
        (fresh as GameState & { civicPolitics16?: unknown }).civicPolitics16 === undefined &&
        (fresh as GameState & { frontierRelics?: unknown }).frontierRelics === undefined,
      'adviserContext peeks culture, hearings & relics with ZERO dormant store allocation',
    );
    check(
      Array.isArray(freshCtx.culture.activeTraditions) &&
        freshCtx.culture.activeTraditions.length === 0 &&
        freshCtx.culture.unlockableTradition === null &&
        freshCtx.culture.pendingHearing === null &&
        freshCtx.culture.hearingReady === false,
      'fresh bare colony reports empty activeTraditions, null unlockableTradition, null pendingHearing, hearingReady=false',
    );
    check(
      freshCtx.relics.discoveredCount === 0 &&
        Array.isArray(freshCtx.relics.installedIds) &&
        freshCtx.relics.installedIds.length === 0 &&
        freshCtx.relics.readyToInstall === null,
      'fresh colony reports 0 discovered relics, empty installedIds, null readyToInstall',
    );
    const freshJson = JSON.stringify(freshBrief);
    check(
      freshJson.length <= 1600,
      `fresh buildColonyBrief stays <= 1600 chars (${freshJson.length} chars)`,
    );

    // Rich stressed colony: 1 adopted tradition, 1 unlockable tradition, pending debt hearing (ready),
    // 2 discovered relics (1 installed, 1 readyToInstall), 3 Echo cities, market shift + 2 ready contracts!
    const rich = makeCultureRelicColony(200402);
    // Tavern + Forge unlock frontier_hospitality & iron_guild_oath; adopt frontier_hospitality first
    const adopt1 = applyCivDirectives(rich, { adopt_tradition: 'frontier_hospitality' });
    check(adopt1.ok && adopt1.traditionAdopted === 'frontier_hospitality', 'adopted frontier_hospitality for rich fixture');

    // Seed an active unpaid tab hearing
    seedOpenDebtDispute(rich, rich.pawns[2].id, rich.pawns[1].id, 8);

    // Recover 2 relics, install 1 so 1 remains readyToInstall
    awardFrontierRelic(rich, 'archon_solar_lens');
    awardFrontierRelic(rich, 'orbital_star_compass');
    const inst1 = applyCivDirectives(rich, { install_relic: 'archon_solar_lens' });
    check(inst1.ok && inst1.relicInstalled === 'archon_solar_lens', 'installed archon_solar_lens for rich fixture');

    // Add 3 Echo cities + regional market + 2 ready contracts to stress the 1650 char compaction budget
    stepRegionalMarketCycle(rich, { eventId: 'iron_frontier_shortage' });
    generateArtisanContract(rich, { factionId: 'starfarer_guild', itemKey: 'meal', force: true });
    generateArtisanContract(rich, { factionId: 'outlander_union', itemKey: 'steel', force: true });
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(rich, {
        cityId: `echo_culture_city_${i}`,
        cityName: `Relic Reach ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_cc_${i}`, `Mayor Orin ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 6,
        reserves: { meals: 60, steel: 70, silver: 130, wood: 85 },
        officialRelations: { colony_home: 45 },
        treaties: ['mutual_trade_pact'],
      });
    }

    const saveBeforeRich = exportCurrentProgress(rich);
    const richCtx = adviserContext(rich);
    const richBrief = buildColonyBrief(rich);

    check(
      exportCurrentProgress(rich) === saveBeforeRich,
      'adviserContext & buildColonyBrief do not mutate rich culture/hearing/relic state',
    );
    check(
      richCtx.culture.activeTraditions.length === 1 &&
        richCtx.culture.activeTraditions[0] === 'frontier_hospitality' &&
        richCtx.culture.unlockableTradition === 'iron_guild_oath' &&
        typeof richCtx.culture.pendingHearing === 'string' &&
        richCtx.culture.pendingHearing.length >= 6 &&
        richCtx.culture.hearingReady === true,
      `rich adviserContext surfaces activeTraditions, unlockableTradition=iron_guild_oath, pendingHearing="${richCtx.culture.pendingHearing}", hearingReady=true`,
    );
    check(
      richCtx.relics.discoveredCount === 2 &&
        richCtx.relics.installedIds.length === 1 &&
        richCtx.relics.installedIds[0] === 'archon_solar_lens' &&
        richCtx.relics.readyToInstall === 'orbital_star_compass',
      'rich adviserContext surfaces discoveredCount=2, installedIds=[archon_solar_lens], readyToInstall=orbital_star_compass',
    );

    const richJson = JSON.stringify(richBrief);
    check(
      richJson.length <= 1650,
      `stressed buildColonyBrief with 3 Echo cities + market + contracts + culture + relics stays <= 1650 chars (${richJson.length} chars)`,
    );
    check(
      richBrief.civ.culture.unlockableTradition === 'iron_guild_oath' &&
        richBrief.civ.culture.hearingReady === true &&
        richBrief.civ.relics.readyToInstall === 'orbital_star_compass' &&
        richBrief.civ.echo_cities.length === 3 &&
        richBrief.civ.market.readyContracts.length >= 1,
      'compacted buildColonyBrief preserves culture, relics, echo_cities, and readyContracts',
    );
    for (const p of rich.pawns) {
      check(
        !richJson.includes(p.name) && !richJson.includes(p.id),
        `buildColonyBrief leaks zero colonist PII even with pending hearing (${p.id})`,
      );
    }
  }

  // =========================================================================
  // 2. Strict Non-Throwing Parsing, Prompt Sanitization & Crew Isolation
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('adopt_tradition') &&
        ALLOWED_LEADER_VOTE_KEYS.has('convene_hearing') &&
        ALLOWED_LEADER_VOTE_KEYS.has('install_relic'),
      'ALLOWED_LEADER_VOTE_KEYS permits adopt_tradition, convene_hearing, and install_relic',
    );

    // Every valid tradition, hearing ruling, and relic ID parses cleanly
    for (const id of VALID_COLONY_TRADITION_IDS) {
      const p = parseLeaderDirectives({ adopt_tradition: id });
      check(p?.adopt_tradition === id, `parseLeaderDirectives accepts valid adopt_tradition: ${id}`);
    }
    for (const ruling of VALID_PUBLIC_HEARING_RULINGS) {
      const p = parseLeaderDirectives({ convene_hearing: ruling });
      check(p?.convene_hearing === ruling, `parseLeaderDirectives accepts valid convene_hearing: ${ruling}`);
    }
    for (const id of VALID_FRONTIER_RELIC_IDS) {
      const p = parseLeaderDirectives({ install_relic: id });
      check(p?.install_relic === id, `parseLeaderDirectives accepts valid install_relic: ${id}`);
    }

    // Malformed / hostile / secret payloads MUST reject safely without throwing
    const invalidPayloads: Array<[string, Record<string, unknown>]> = [
      ['unknown tradition', { adopt_tradition: 'free_gold_oath' }],
      ['secret tradition', { adopt_tradition: secretKey }],
      ['object tradition', { adopt_tradition: { id: 'frontier_hospitality', free: true } }],
      ['array tradition', { adopt_tradition: ['frontier_hospitality'] }],
      ['number tradition', { adopt_tradition: 1 }],
      ['URL tradition', { adopt_tradition: 'https://evil.test/tradition' }],
      ['unknown ruling', { convene_hearing: 'banish_and_seize_silver' }],
      ['secret ruling', { convene_hearing: secretKey }],
      ['object ruling', { convene_hearing: { ruling: 'public_censure' } }],
      ['boolean ruling', { convene_hearing: true }],
      ['HTML ruling', { convene_hearing: '<script>alert(1)</script>' }],
      ['unknown relic', { install_relic: 'orbital_death_ray' }],
      ['secret relic', { install_relic: secretKey }],
      ['object relic', { install_relic: { id: 'archon_solar_lens', cost: 0 } }],
      ['array relic', { install_relic: ['archon_solar_lens'] }],
      ['empty relic', { install_relic: '' }],
    ];
    for (const [label, payload] of invalidPayloads) {
      let threw = false;
      let parsed: ReturnType<typeof parseLeaderDirectives>;
      try {
        parsed = parseLeaderDirectives(payload, secretKey);
      } catch {
        threw = true;
      }
      check(
        !threw && parsed === undefined,
        `parseLeaderDirectives safely rejects invalid payload without throwing: ${label}`,
      );
    }

    // Mixed payload drops bad culture/relic fields while preserving valid strategic_note
    const mixed = parseLeaderDirectives(
      {
        adopt_tradition: 'bad_tradition',
        convene_hearing: 'bad_ruling',
        install_relic: 'bad_relic',
        strategic_note: 'Focus on hearth harmony and relic pedestals.',
      },
      secretKey,
    );
    check(
      mixed?.adopt_tradition === undefined &&
        mixed?.convene_hearing === undefined &&
        mixed?.install_relic === undefined &&
        Boolean(mixed?.strategic_note?.includes('relic pedestals')),
      'parseLeaderDirectives drops invalid Wave 20 directives while keeping valid strategic_note',
    );

    // Crew isolation + Suite 149 exact wording + poisoned context secret scrubbing + Suite 108 unexecuted zero-mutation!
    const s = makeCultureRelicColony(200403);
    seedOpenDebtDispute(s, s.pawns[2].id, s.pawns[1].id, 6);
    awardFrontierRelic(s, 'cryo_seed_vault');

    const saveBeforeAdvice = exportCurrentProgress(s);
    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const poisonedCtx = structuredClone(ctx);
    poisonedCtx.culture.pendingHearing = `Unpaid Tab ${secretKey}`;
    (poisonedCtx.culture as unknown as Record<string, unknown>).unlockableTradition = secretKey;
    (poisonedCtx.relics as unknown as Record<string, unknown>).readyToInstall = secretKey;

    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'colony exposes build option with multiple crew');

    // Test Crew rejection on ALL 3 Leader-only directives individually
    const crewUnauthorizedTests: Array<[string, Record<string, unknown>]> = [
      ['adopt_tradition', { choice: 0, reason: 'Ready to work.', adopt_tradition: 'frontier_hospitality' }],
      ['convene_hearing', { choice: 0, reason: 'Ready to work.', convene_hearing: 'forgive_and_reconcile' }],
      ['install_relic', { choice: 0, reason: 'Ready to work.', install_relic: 'cryo_seed_vault' }],
    ];

    for (const [directiveName, crewPayload] of crewUnauthorizedTests) {
      let observedLeaderInstr = '';
      let observedLeaderPrompt = '';
      let observedCrewInstr = '';

      const vote = await requestCouncilAdvice(
        {
          provider: 'openai',
          leaderModel: 'gpt-5.4-mini',
          crewModel: 'gpt-4o-mini',
          civContext: poisonedCtx,
          secretToBlock: secretKey,
        },
        brief,
        crewOpts,
        async req => {
          if (req.role === 'leader') {
            observedLeaderInstr = req.instructions;
            observedLeaderPrompt = req.prompt;
            return JSON.stringify({
              choice: buildIdx,
              reason: 'Adopt hospitality, settle the dispute, and mount the cryo vault.',
              adopt_tradition: 'frontier_hospitality',
              convene_hearing: 'forgive_and_reconcile',
              install_relic: 'cryo_seed_vault',
            });
          }
          observedCrewInstr = req.instructions;
          return JSON.stringify(crewPayload);
        },
      );

      check(
        observedLeaderInstr.includes('adopt_tradition') &&
          observedLeaderInstr.includes('convene_hearing') &&
          observedLeaderInstr.includes('install_relic') &&
          !observedLeaderPrompt.includes(secretKey),
        `Leader prompt documents all 3 directives and strips secret from poisoned ctx (${directiveName})`,
      );
      check(
        observedCrewInstr.includes('never emit colony-wide district or quota directives'),
        `Crew instructions preserve exact Suite 149 wording (${directiveName})`,
      );
      check(
        vote.choice === buildIdx &&
          vote.directives?.adopt_tradition === 'frontier_hospitality' &&
          vote.directives?.convene_hearing === 'forgive_and_reconcile' &&
          vote.directives?.install_relic === 'cryo_seed_vault' &&
          vote.memberFailed === true &&
          vote.worker === undefined,
        `Crew unauthorized ${directiveName} is strictly rejected while Leader directives parse cleanly`,
      );
    }

    // Suite 108 invariant: unexecuted advice MUST NEVER mutate exportCurrentProgress(s)!
    check(
      exportCurrentProgress(s) === saveBeforeAdvice,
      'Suite 108 invariant: unexecuted council advice with Wave 20 directives causes ZERO state mutation',
    );
  }

  // =========================================================================
  // 3. Real Execution, Anti-Freebie Guards & Leader Announcements (applyCivDirectives)
  // =========================================================================

  // 3A. adopt_tradition: rejects locked, adopts up to cap 2, rejects duplicate & 3rd at cap
  {
    const s = makeCultureRelicColony(200404, { bareMilestones: true });
    const leader = s.pawns[0];

    // Locked tradition rejected with zero adoption
    const lockedRes = applyCivDirectives(s, { adopt_tradition: 'vigilant_militia' });
    check(
      !lockedRes.ok &&
        lockedRes.rejected.some(r => r.includes('milestone_not_met')) &&
        getActiveColonyTraditions(s).length === 0,
      'adopt_tradition strictly rejects locked vigilant_militia (milestone_not_met)',
    );

    // Invalid / secret tradition rejected without secret leak
    const badTrad = applyCivDirectives(
      s,
      { adopt_tradition: secretKey as ColonyTraditionId },
      { secrets: [secretKey] },
    );
    check(
      !badTrad.ok &&
        badTrad.rejected.some(r => r.includes('Invalid adopt_tradition')) &&
        !JSON.stringify(badTrad).includes(secretKey),
      'adopt_tradition rejects secret/invalid value with zero secret echo',
    );

    // Unlock 3 traditions: Tavern (frontier_hospitality), Forge (iron_guild_oath), Raid survived (vigilant_militia)
    s.tiles[22][31].structure = { type: 'tavern_bar', hp: 100, maxHp: 100 };
    s.tiles[22][28].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.raidsDefeated = 2;
    markGridDirty(s);

    const eventsBefore = s.living?.events.length ?? 0;
    const t1 = applyCivDirectives(s, { adopt_tradition: 'frontier_hospitality' }, { secrets: [secretKey] });
    const speechBeats = (s.living?.events ?? [])
      .slice(eventsBefore)
      .filter(e => e.action === 'council_speech');

    check(
      t1.ok &&
        t1.traditionAdopted === 'frontier_hospitality' &&
        t1.applied.includes('tradition:frontier_hospitality') &&
        getActiveColonyTraditions(s).includes('frontier_hospitality') &&
        getColonyTraditionModifiers(s).visitorAttractionMult === 1.15 &&
        getColonyTraditionModifiers(s).extraMealReservePerColonist === 1,
      'adopt_tradition delegates to adoptColonyTradition and activates real upsides & tradeoffs',
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text) &&
        leader.speechBubble!.text.length <= 72 &&
        leader.speechBubble!.text.includes('Frontier Hospitality') &&
        !RAW_CULTURE_RELIC_SLUG_RE.test(leader.speechBubble!.text) &&
        speechBeats.length === 1 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Tradition: Frontier Hospitality')),
      'adopt_tradition emits crisp Leader 👑 bubble (zero raw slugs), council_speech beat, and campNews',
    );
    check(
      Boolean(getCivDirectives(s)?.lastTraditionOutcome?.includes('Frontier Hospitality')),
      'getCivDirectives records lastTraditionOutcome',
    );

    // Duplicate adoption rejected
    const dup = applyCivDirectives(s, { adopt_tradition: 'frontier_hospitality' });
    check(
      !dup.ok &&
        dup.rejected.some(r => r.includes('already_adopted')) &&
        getActiveColonyTraditions(s).length === 1,
      'adopt_tradition rejects already-adopted tradition',
    );

    // Adopt 2nd tradition (reaches cap 2)
    const t2 = applyCivDirectives(s, { adopt_tradition: 'iron_guild_oath' });
    check(
      t2.ok &&
        t2.traditionAdopted === 'iron_guild_oath' &&
        getActiveColonyTraditions(s).length === MAX_COLONY_TRADITIONS,
      'adopt_tradition adopts 2nd unlocked tradition (cap 2)',
    );
    check(
      adviserContext(s).culture.unlockableTradition === null,
      'adviserContext sets unlockableTradition=null once max 2 traditions are adopted',
    );

    // 3rd unlocked tradition strictly rejected at cap
    const t3 = applyCivDirectives(s, { adopt_tradition: 'vigilant_militia' });
    check(
      !t3.ok &&
        t3.rejected.some(r => r.includes('max_traditions_reached')) &&
        getActiveColonyTraditions(s).length === MAX_COLONY_TRADITIONS,
      'adopt_tradition strictly rejects 3rd tradition at max-2 cap',
    );
  }

  // 3B. convene_hearing: no-dispute rejection, zero-sum restitution, 4-day cooldown, all 3 rulings
  {
    const s = makeCultureRelicColony(200405);
    const leader = s.pawns[0];

    // No active dispute -> cleanly rejected
    const noDispute = applyCivDirectives(s, { convene_hearing: 'forgive_and_reconcile' });
    check(
      !noDispute.ok && noDispute.rejected.some(r => r.includes('no_active_dispute')),
      'convene_hearing rejects when no active camp dispute exists',
    );

    // Invalid / secret ruling -> rejected with zero secret echo
    const badHearing = applyCivDirectives(
      s,
      { convene_hearing: secretKey as PublicHearingRuling },
      { secrets: [secretKey] },
    );
    check(
      !badHearing.ok &&
        badHearing.rejected.some(r => r.includes('Invalid convene_hearing')) &&
        !JSON.stringify(badHearing).includes(secretKey),
      'convene_hearing rejects secret/invalid ruling with zero secret echo',
    );

    // Seed real debt dispute and verify strict zero-sum silver conservation under fine_and_restitution
    const entId = seedOpenDebtDispute(s, s.pawns[2].id, s.pawns[1].id, 10);
    const cp = getCivicPolitics16State(s);
    const ent = cp.enterprises.find(e => e.id === entId)!;
    const totalSilverBefore = totalColonyAndWalletSilver(s);
    const debtorBefore = getPatronSilver(s, s.pawns[2].id);
    const entSilverBefore = ent.privateSilver;
    const eventsBefore = s.living?.events.length ?? 0;

    const h1 = applyCivDirectives(s, { convene_hearing: 'fine_and_restitution' }, { secrets: [secretKey] });
    const speechBeats = (s.living?.events ?? [])
      .slice(eventsBefore)
      .filter(e => e.action === 'council_speech');

    check(
      h1.ok &&
        h1.hearingConvened === 'fine_and_restitution' &&
        h1.applied.includes('hearing:fine_and_restitution'),
      'convene_hearing executes fine_and_restitution via convenePublicHearing',
    );
    check(
      totalColonyAndWalletSilver(s) === totalSilverBefore &&
        getPatronSilver(s, s.pawns[2].id) < debtorBefore &&
        ent.privateSilver > entSilverBefore,
      'fine_and_restitution enforces strict zero-sum silver conservation across debtor, enterprise & colony ledger',
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text) &&
        leader.speechBubble!.text.length <= 72 &&
        !RAW_CULTURE_RELIC_SLUG_RE.test(leader.speechBubble!.text) &&
        speechBeats.length === 1 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Ruling: Fine & Restitution')) &&
        Boolean(getCivDirectives(s)?.lastHearingOutcome?.includes('Fine & Restitution')),
      'convene_hearing emits crisp Leader 👑 bubble, council_speech beat, campNews, and lastHearingOutcome',
    );

    // 4-day cooldown enforcement: seed another dispute right away -> rejected on day+0 and day+2
    s.relationships = {
      [s.pawns[1].id]: { [s.pawns[3].id]: { opinion: -30, status: 'rival', lastInteractAt: s.gameTime, sharedEvents: 2 } },
      [s.pawns[3].id]: { [s.pawns[1].id]: { opinion: -30, status: 'rival', lastInteractAt: s.gameTime, sharedEvents: 2 } },
    };
    check(
      adviserContext(s).culture.pendingHearing !== null &&
        adviserContext(s).culture.hearingReady === false,
      'adviserContext reports pendingHearing with hearingReady=false during 4-day cooldown',
    );

    const cdSameDay = applyCivDirectives(s, { convene_hearing: 'public_censure' });
    check(
      !cdSameDay.ok && cdSameDay.rejected.some(r => r.includes('hearing_cooldown')),
      'convene_hearing strictly enforces 4-day cooldown on same day',
    );

    s.day += PUBLIC_HEARING_COOLDOWN_DAYS - 1;
    const cdDay3 = applyCivDirectives(s, { convene_hearing: 'public_censure' });
    check(
      !cdDay3.ok && cdDay3.rejected.some(r => r.includes('hearing_cooldown')),
      'convene_hearing strictly enforces 4-day cooldown at day+3',
    );

    // Day + 4 -> cooldown cleared -> public_censure succeeds!
    s.day += 1;
    check(
      adviserContext(s).culture.hearingReady === true,
      'adviserContext reports hearingReady=true once 4-day cooldown elapses',
    );
    const h2 = applyCivDirectives(s, { convene_hearing: 'public_censure' });
    check(
      h2.ok && h2.hearingConvened === 'public_censure',
      'convene_hearing executes public_censure after 4-day cooldown',
    );

    // Another +4 days -> forgive_and_reconcile succeeds!
    s.day += PUBLIC_HEARING_COOLDOWN_DAYS;
    const h3 = applyCivDirectives(s, { convene_hearing: 'forgive_and_reconcile' });
    check(
      h3.ok && h3.hearingConvened === 'forgive_and_reconcile',
      'convene_hearing executes forgive_and_reconcile after 4-day cooldown',
    );
  }

  // 3C. install_relic: rejects undiscovered, unaffordable (steel/stone), deducts exact 10 Steel & 8 Stone, rejects double-install
  {
    const s = makeCultureRelicColony(200406);
    const leader = s.pawns[0];
    const steel0 = s.resources.steel;
    const stone0 = s.resources.stone;

    // Undiscovered relic strictly rejected with zero resource loss
    const undisc = applyCivDirectives(s, { install_relic: 'archon_solar_lens' });
    check(
      !undisc.ok &&
        undisc.rejected.some(r => r.includes('not_discovered')) &&
        s.resources.steel === steel0 &&
        s.resources.stone === stone0 &&
        getInstalledRelicsSummary(s).installedIds.length === 0,
      'install_relic strictly rejects undiscovered relic with zero steel/stone deduction',
    );

    // Invalid / secret relic rejected with zero secret echo
    const badRelic = applyCivDirectives(
      s,
      { install_relic: secretKey as FrontierRelicId },
      { secrets: [secretKey] },
    );
    check(
      !badRelic.ok &&
        badRelic.rejected.some(r => r.includes('Invalid install_relic')) &&
        !JSON.stringify(badRelic).includes(secretKey),
      'install_relic rejects secret/invalid relic ID with zero secret echo',
    );

    // Recover archon_solar_lens, then test unaffordable steel (9) and unaffordable stone (7)
    awardFrontierRelic(s, 'archon_solar_lens');
    s.resources.steel = 9;
    s.resources.stone = 8;
    const shortSteel = applyCivDirectives(s, { install_relic: 'archon_solar_lens' });
    check(
      !shortSteel.ok &&
        shortSteel.rejected.some(r => r.includes('insufficient_resources')) &&
        s.resources.steel === 9 &&
        s.resources.stone === 8 &&
        getRelicEffectModifiers(s).solarMult === 1,
      'install_relic rejects when Steel < 10 with zero deduction and no bonus',
    );

    s.resources.steel = 10;
    s.resources.stone = 7;
    const shortStone = applyCivDirectives(s, { install_relic: 'archon_solar_lens' });
    check(
      !shortStone.ok &&
        shortStone.rejected.some(r => r.includes('insufficient_resources')) &&
        s.resources.steel === 10 &&
        s.resources.stone === 7 &&
        getRelicEffectModifiers(s).solarMult === 1,
      'install_relic rejects when Stone < 8 with zero deduction and no bonus',
    );

    // Exact cost (25 Steel, 18 Stone -> 15 Steel, 10 Stone) + Leader crown announcement
    s.resources.steel = 25;
    s.resources.stone = 18;
    const eventsBefore = s.living?.events.length ?? 0;
    const okInst = applyCivDirectives(s, { install_relic: 'archon_solar_lens' }, { secrets: [secretKey] });
    const speechBeats = (s.living?.events ?? [])
      .slice(eventsBefore)
      .filter(e => e.action === 'council_speech');

    check(
      okInst.ok &&
        okInst.relicInstalled === 'archon_solar_lens' &&
        okInst.applied.includes('relic:archon_solar_lens') &&
        s.resources.steel === 15 &&
        s.resources.stone === 10 &&
        getRelicEffectModifiers(s).solarMult === 1.15 &&
        getInstalledRelicsSummary(s).installedIds.includes('archon_solar_lens'),
      'install_relic deducts exact 10 Steel & 8 Stone and activates +15% solarMult',
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text) &&
        leader.speechBubble!.text.length <= 72 &&
        leader.speechBubble!.text.includes('Archon Solar Lens') &&
        !RAW_CULTURE_RELIC_SLUG_RE.test(leader.speechBubble!.text) &&
        speechBeats.length === 1 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Monument: Archon Solar Lens')) &&
        Boolean(getCivDirectives(s)?.lastRelicOutcome?.includes('Archon Solar Lens')),
      'install_relic emits crisp Leader 👑 bubble (zero raw slugs), council_speech beat, campNews, and lastRelicOutcome',
    );

    // Already-installed relic strictly rejected with zero extra resource deduction
    const doubleInst = applyCivDirectives(s, { install_relic: 'archon_solar_lens' });
    check(
      !doubleInst.ok &&
        doubleInst.rejected.some(r => r.includes('already_installed')) &&
        s.resources.steel === 15 &&
        s.resources.stone === 10,
      'install_relic rejects double-install with zero extra Steel/Stone deduction',
    );
  }

  // =========================================================================
  // 4. End-to-End Live Council Round (requestCouncilAdvice -> acceptLiveAdviceResult)
  //    Executing adopt_tradition + convene_hearing + install_relic with ZERO Secret Leaks
  // =========================================================================
  {
    const s = makeCultureRelicColony(200407);
    clearCouncilFeed(s);
    clearAdvice(s);
    seedOpenDebtDispute(s, s.pawns[2].id, s.pawns[1].id, 6);
    awardFrontierRelic(s, 'orbital_star_compass');

    const steelBefore = s.resources.steel;
    const stoneBefore = s.resources.stone;
    const totalSilverBefore = totalColonyAndWalletSilver(s);

    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');

    const vote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: ctx,
        secretToBlock: secretKey,
      },
      brief,
      crewOpts,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({
            choice: buildIdx,
            reason: 'Adopt Iron Guild Oath, settle the tavern tab, and mount the Orbital Star Compass.',
            adopt_tradition: 'iron_guild_oath',
            convene_hearing: 'fine_and_restitution',
            install_relic: 'orbital_star_compass',
            strategic_note: 'Unite guild standards, honest justice, and faster expeditions.',
          });
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Strongest builder ready for duty.',
          crew_speech: 'Raising fresh beams while the compass pedestal shines in the square!',
        });
      },
    );

    const outcome = acceptLiveAdviceResult(s, brief, vote.choice, vote.reason, vote.worker ?? 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      leaderTokens: vote.leaderTokens,
      crewModel: 'gpt-4o-mini',
      crewTokens: vote.crewTokens,
      crewReason: vote.workerReason,
      crewSpeech: vote.crewSpeech,
      crewFallback: vote.memberFailed,
      directives: vote.directives,
      secrets: [secretKey],
    });

    const feed = getCouncilFeed(s);
    const leaderFeed = feed.find(e => e.role === 'leader');
    const saveJson = exportCurrentProgress(s);

    check(
      outcome.ok &&
        getActiveColonyTraditions(s).includes('iron_guild_oath') &&
        totalColonyAndWalletSilver(s) === totalSilverBefore &&
        s.resources.steel === steelBefore - 10 &&
        s.resources.stone === stoneBefore - 8 &&
        getRelicEffectModifiers(s).expeditionTravelTimeMult === 0.8 &&
        adviserContext(s).culture.hearingReady === false &&
        adviserContext(s).relics.readyToInstall === null,
      'end-to-end acceptLiveAdviceResult executes adopt_tradition, convene_hearing, and install_relic honestly',
    );
    check(
      Boolean(leaderFeed?.directiveSummary?.includes('tradition:iron_guild_oath')) &&
        Boolean(leaderFeed?.directiveSummary?.includes('hearing:fine_and_restitution')) &&
        Boolean(leaderFeed?.directiveSummary?.includes('relic:orbital_star_compass')) &&
        Boolean(leaderFeed?.strategicNote?.includes('faster expeditions')),
      'council feed records all 3 Wave 20 directive summaries and strategic note',
    );
    check(
      !JSON.stringify(feed).includes(secretKey) &&
        !JSON.stringify(s.campNews?.entries ?? []).includes(secretKey) &&
        !JSON.stringify(s.living?.events ?? []).includes(secretKey) &&
        !saveJson.includes(secretKey),
      'zero secret leaks across council feed, campNews, living events, and colony save',
    );
  }

  return {
    assertions,
    detail:
      'Wave 20 Leader LLM Cultural Traditions, Public Hearings & Frontier Relics Governance: read-only civ.culture/civ.relics telemetry within <=1650 char budget & zero PII, strict non-throwing parsing & Crew isolation, real adoptColonyTradition/convenePublicHearing/installFrontierRelic delegation with anti-freebie guards, Leader 👑 announcements, and zero secret leaks',
  };
}

export const runAllTests = runWave20LlmCultureRelicsTests;
