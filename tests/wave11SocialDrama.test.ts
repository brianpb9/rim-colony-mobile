import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getLivingStoriesState } from '../src/game/social/livingStories16';
import {
  evaluateBondArchetype,
  getActorHooks,
  getHooksAgainst,
  getMemoryRing,
  spreadWitnessGossip,
  stepSocialDepthTick,
  stepSocietyAndSecrets,
} from '../src/game/social/social';
import {
  getSocietyLegacy16State,
  type SocietyLegacy16State,
} from '../src/game/social/societyLegacy16';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  GLOBAL_COOLDOWN_DAYS,
  MAX_STORYLETS_PER_SEASON,
  getStoryletDirectorSummary,
  resolveStoryletChoice,
  stepStoryletDirector18,
} from '../src/game/story/storyletDirector18';
import type { GameState } from '../src/game/types';
import { buildCharacterProfileSoulModel } from '../src/components/CharacterProfileModal';
import { buildPoliticsHooksViewModel } from '../src/components/CivicDynastyTab';
import { buildLiveDramaEntries } from '../src/components/LiveDramaRibbon';

function makeSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSmallShelter(s: GameState, x0: number, y0: number): void {
  for (let y = y0; y <= y0 + 3; y++) {
    for (let x = x0; x <= x0 + 3; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      if (t.terrain === 'water') t.terrain = 'grass';
      t.natural = 'none';
      t.blueprint = null;
      const border = x === x0 || x === x0 + 3 || y === y0 || y === y0 + 3;
      if (border) {
        t.structure =
          x === x0 + 1 && y === y0 + 3
            ? { type: 'door', hp: 80, maxHp: 80 }
            : { type: 'wood_wall', hp: 100, maxHp: 100 };
      } else {
        t.structure = null;
      }
    }
  }
  const bedTile = s.tiles[y0 + 1]?.[x0 + 1];
  if (bedTile && bedTile.terrain !== 'water') {
    bedTile.structure = { type: 'bed', hp: 90, maxHp: 90 };
  }
  const hearthTile = s.tiles[y0 + 4]?.[x0 + 1];
  if (hearthTile && hearthTile.terrain !== 'water') {
    hearthTile.natural = 'none';
    hearthTile.structure = { type: 'campfire', hp: 80, maxHp: 80 };
  }
  markGridDirty(s);
}

export function runWave11SocialDramaTests(): { assertions: number; detail: string } {
  const prevRandom = Math.random;
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave11SocialDrama] ${msg}`);
    assertions += 1;
  };

  let runCoreMemories = 0;
  let runBondCount = 0;
  let runSecretCount = 0;
  let runHookCount = 0;
  let runStoryletCount = 0;
  let runSaveKb = 0;

  try {
    Math.random = makeSeededRandom(11082026);
    localStorage.clear();

    // =========================================================================
    // 1. 12-Day Ordinary Watch / Autopilot Colony Run (ZERO Fake Data!)
    //    Proves Days 1-12 organically produce Core Memories, >=1 Wildermyth Bond,
    //    >=1 witnessed Secret/Gossip + Hook, >=1 Storylet, UI surfacing & <120 KB save.
    // =========================================================================
    {
      const s = createInitialGameState(
        'Hearthwatch Valley',
        'temperate',
        'chill',
        'crashlanded',
        generateStartingCrew('crashlanded', true),
        [],
        false,
        false,
        true
      );
      s.nextEventAt = 1e9; // Calm ordinary frontier play — zero forced raids or fake injections
      const cx = Math.floor(s.width / 2);
      const cy = Math.floor(s.height / 2);
      buildSmallShelter(s, cx - 2, cy - 2);
      if (s.tiles[cy - 1]?.[cx]) s.tiles[cy - 1][cx].structure = { type: 'bed', hp: 90, maxHp: 90 };
      if (s.tiles[cy]?.[cx - 1]) s.tiles[cy][cx - 1].structure = { type: 'bed', hp: 90, maxHp: 90 };
      if (s.tiles[cy + 2]?.[cx]) {
        s.tiles[cy + 2][cx].natural = 'none';
        s.tiles[cy + 2][cx].structure = { type: 'table', hp: 80, maxHp: 80 };
      }
      markGridDirty(s);
      s.resources.meal = 24;
      s.resources.raw_food = 24;
      s.resources.wood = 90;
      s.speed = 3;

      const storyletDays: number[] = [];
      const maxSteps = 5600; // up to ~13+ in-game days at 3x speed (dt=0.09 -> ~0.288s/step)
      for (let i = 0; i < maxSteps && s.day < 12; i++) {
        s.pendingEvent = null;
        s.pendingRaidNegotiation = null;
        if (s.speed === 0) s.speed = 3;
        stepSimulation(s, 0.09);

        // If a grounded Storylet popped up in WatchBar, resolve it honestly like a player clicking a choice
        const pending = getStoryletDirectorSummary(s).activeStorylet;
        if (pending && pending.status === 'pending') {
          storyletDays.push(pending.firedDay);
          // Pick an affordable choice (prefer first affordable choice)
          const chosen =
            pending.choices.find((c) => {
              if (!c.cost.resources) return true;
              return Object.entries(c.cost.resources).every(
                ([res, amt]) => (s.resources[res as keyof typeof s.resources] ?? 0) >= (amt ?? 0)
              );
            }) ?? pending.choices[pending.choices.length - 1];
          const res = resolveStoryletChoice(s, pending.id, chosen.id);
          check(res.ok, `Ordinary 12-day storylet ${pending.templateId} must resolve cleanly (${res.reason ?? 'ok'})`);
        }
      }

      check(s.day >= 12, `Ordinary simulation must reach Day 12 (reached Day ${s.day})`);

      const living = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
      check(living.length >= 2, `Colony crew must stay alive during 12-day watch (alive=${living.length})`);

      // 1a. Organic Core Memories (no fake data, strictly capped <= 8 per pawn)
      let totalCore = 0;
      for (const p of living) {
        const ring = getMemoryRing(p);
        check(ring.core.length <= 8 && ring.shortTerm.length <= 8, `8+8 ring cap respected for ${p.name}`);
        totalCore += ring.core.length;
      }
      runCoreMemories = totalCore;
      check(totalCore >= 1, `12-day ordinary run must crystallize >=1 real Core Memory (got ${totalCore})`);

      // 1b. Organic Wildermyth Bonds (>=1 active archetype with level >= 1)
      const activeBonds: string[] = [];
      for (let i = 0; i < living.length; i++) {
        for (let j = i + 1; j < living.length; j++) {
          const bond = evaluateBondArchetype(s, living[i], living[j]);
          if (bond.archetype !== 'none' && bond.level >= 1) {
            activeBonds.push(`${living[i].name}-${living[j].name}:${bond.archetype}(L${bond.level})`);
          }
        }
      }
      runBondCount = activeBonds.length;
      check(
        activeBonds.length >= 1,
        `12-day ordinary run must organically form >=1 Wildermyth Bond (got ${activeBonds.length})`
      );

      // 1c. Organic Eyewitnessed Secrets, Gossip Claims & Weak/Strong Hooks
      const legacy = (s as GameState & { societyLegacy16?: SocietyLegacy16State }).societyLegacy16;
      check(Boolean(legacy && legacy.version === 1), 'societyLegacy16 must activate organically by Day 12');
      const secrets = legacy?.secrets ?? [];
      const hooks = (legacy?.secretHooks ?? []).filter((h) => h.active);
      const claims = legacy?.opinionClaims ?? [];
      runSecretCount = secrets.length;
      runHookCount = hooks.length;

      check(secrets.length >= 1, `12-day run must witness >=1 real Norland secret (got ${secrets.length})`);
      check(
        secrets.every((sec) => sec.holderIds.length >= 2 && sec.holderIds.includes(sec.subjectId)),
        'Every witnessed secret must include subject plus at least one genuine eyewitness'
      );
      check(hooks.length >= 1, `12-day run must form >=1 active Weak/Strong Leverage Hook (got ${hooks.length})`);
      check(claims.length >= 1, `12-day run must register >=1 witness gossip claim (got ${claims.length})`);

      // 1d. Organic Day 3-14 Storylet Cadence (<= 2 per season, >= 4 day cooldown)
      const dirSummary = getStoryletDirectorSummary(s);
      const totalDirectorStorylets =
        dirSummary.resolvedCount + (dirSummary.activeStorylet ? 1 : 0);
      const livingStorylets = getLivingStoriesState(s).firedStorylets ?? [];
      runStoryletCount = totalDirectorStorylets;

      check(
        totalDirectorStorylets >= 1,
        `12-day ordinary run must fire >=1 grounded Storylet via storyletDirector18 (got ${totalDirectorStorylets})`
      );
      check(
        dirSummary.seasonFiredCount <= MAX_STORYLETS_PER_SEASON,
        `Season storylet count must respect MAX_STORYLETS_PER_SEASON=${MAX_STORYLETS_PER_SEASON} (got ${dirSummary.seasonFiredCount})`
      );
      for (let k = 1; k < storyletDays.length; k++) {
        check(
          storyletDays[k] - storyletDays[k - 1] >= GLOBAL_COOLDOWN_DAYS,
          `Storylets must respect ${GLOBAL_COOLDOWN_DAYS}-day cooldown (days=${storyletDays.join(',')})`
        );
      }
      check(
        livingStorylets.length >= 1,
        `LivingStories director must organically fire >=1 micro-vignette by Day 12 (got ${livingStorylets.length})`
      );

      // 1e. Live UI Surfacing: CharacterProfileModal, CivicDynastyTab, LiveDramaRibbon
      const soulModels = living.map((p) => buildCharacterProfileSoulModel(s, p));
      check(
        soulModels.some((m) => m.mind.coreMemories.length >= 1),
        'CharacterProfileModal must surface organic Core Memories'
      );
      check(
        soulModels.some((m) => m.social.bondCards.length >= 1),
        'CharacterProfileModal must surface organic Wildermyth Bonds'
      );
      check(
        soulModels.some((m) => m.social.secrets.length >= 1 && (m.social.hooksHeld.length >= 1 || m.social.hooksAgainst.length >= 1)),
        'CharacterProfileModal must surface organic Secrets & Leverage Hooks'
      );

      const politicsVm = buildPoliticsHooksViewModel(s);
      check(
        politicsVm.secretsAndHooks.witnessedSecrets.length >= 1 &&
          politicsVm.secretsAndHooks.activeHooksCount >= 1,
        'CivicDynastyTab must surface witnessed secrets & active leverage hooks'
      );

      const ribbonEntries = buildLiveDramaEntries(s);
      check(
        ribbonEntries.some((e) => e.source === 'society_secret' || e.source === 'society_hook' || e.source === 'society_gossip'),
        'LiveDramaRibbon must visibly surface organic secrets/hooks/gossip drama'
      );

      // 1f. Compact Save/Reload < 120 KB
      const saveRes = saveGame(s);
      check(saveRes.ok, `Save after 12-day drama run must succeed (${saveRes.error ?? 'ok'})`);
      runSaveKb = (saveRes.bytes ?? 0) / 1024;
      check(
        (saveRes.bytes ?? 0) < 120 * 1024,
        `12-day colony save must stay strictly < 120 KB (got ${runSaveKb.toFixed(1)} KB)`
      );
      const reloaded = loadSaveSlot(s.colonyId!);
      check(Boolean(reloaded), '12-day save must reload cleanly');
      const reloadedSoc = getSocietyLegacy16State(reloaded!);
      check(
        reloadedSoc.secrets.length === secrets.length &&
          (reloadedSoc.secretHooks?.filter((h) => h.active).length ?? 0) === hooks.length,
        'Reloaded save must preserve witnessed secrets and leverage hooks'
      );

      if (s.colonyId) deleteSaveSlot(s.colonyId);
    }

    // =========================================================================
    // 2. Strict Eyewitness-Only Rule (NEVER Omniscient!) + Tavern Gossip Spread
    // =========================================================================
    {
      const s = createInitialGameState(
        'Witness Test',
        'temperate',
        'classic',
        'crashlanded',
        generateStartingCrew('crashlanded', false),
        [],
        false,
        false,
        true
      );
      const extra = generateStartingCrew('crashlanded', false)[0];
      const baseCrew = s.pawns.filter((p) => p.faction === 'colony');
      s.pawns = [...baseCrew, extra].map((p, idx) => ({
        ...p,
        id: `w11_wit_${idx + 1}`,
        name: ['Ansel', 'Bria', 'Cade', 'Dora'][idx],
        dead: false,
        downed: false,
        rest: 48,
        mood: 58,
        job: { type: 'idle' as const, label: 'Idle' },
      }));
      const [subject, witness, sleeper, outsider] = s.pawns;
      subject.trait = 'Gourmand';
      witness.trait = 'Socialite';
      sleeper.trait = 'Kind';
      outsider.trait = 'Steadfast';

      // Position: subject & witness near each other (dist 2), sleeper asleep right next to them, outsider far away (dist 34)
      subject.x = 20;
      subject.y = 20;
      witness.x = 22;
      witness.y = 20;
      sleeper.x = 21;
      sleeper.y = 20;
      sleeper.job = { type: 'sleep', label: 'Sleeping' };
      outsider.x = 54;
      outsider.y = 20;

      s.day = 5;
      s.hour = 19;
      s.resources.silver = 50;

      const tick = stepSocietyAndSecrets(s, { witnessSightRange: 10, maxDistance: 6.5 });
      const soc = getSocietyLegacy16State(s);
      check(
        (tick.secretsWitnessed ?? 0) === 1 && soc.secrets.length === 1,
        `Exactly 1 secret should be witnessed on Day 5 (got ${soc.secrets.length})`
      );
      const sec = soc.secrets[0];
      const realWitnessId = sec.holderIds.find((id) => id !== sec.subjectId)!;
      check(
        sec.holderIds.length === 2 &&
          !sec.holderIds.includes(sleeper.id) &&
          !sec.holderIds.includes(outsider.id),
        'Eyewitness-only rule: neither sleeping colonist nor distant outsider may know the secret'
      );
      check(
        getActorHooks(s, realWitnessId).length === 1 &&
          getActorHooks(s, sleeper.id).length === 0 &&
          getActorHooks(s, outsider.id).length === 0 &&
          getHooksAgainst(s, sec.subjectId).length === 1,
        'Only the real awake eyewitness receives the initial leverage hook'
      );

      // Distant outsider CANNOT gossip what they don't know
      const fakeSpread = spreadWitnessGossip(s, outsider, sleeper, { ignoreDistance: true });
      check(!fakeSpread.spread, 'Non-witness must never spread an unknown secret');

      // Move witness next to outsider -> authentic tavern gossip spreads and grants outsider a Weak Hook
      const realWitness = s.pawns.find((p) => p.id === realWitnessId)!;
      outsider.x = realWitness.x + 2;
      outsider.y = realWitness.y;
      const gossipRes = spreadWitnessGossip(s, realWitness, outsider, { maxDistance: 6 });
      check(
        gossipRes.spread &&
          sec.holderIds.includes(outsider.id) &&
          getActorHooks(s, outsider.id).some((h) => h.strength === 'weak'),
        'Proximity witness gossip must spread secret to nearby listener and grant a Weak Hook'
      );
    }

    // =========================================================================
    // 3. All 5 Core Memory Milestones & Wildermyth Archetypes (Rivals, Mentor, Blood Siblings)
    // =========================================================================
    {
      const s = createInitialGameState(
        'Milestone Camp',
        'temperate',
        'classic',
        'crashlanded',
        generateStartingCrew('crashlanded', false),
        [],
        false,
        false,
        true
      );
      const crew = s.pawns.filter((p) => p.faction === 'colony');
      const [mira, vex, sora] = crew;
      mira.id = 'w11_m1';
      vex.id = 'w11_m2';
      sora.id = 'w11_m3';
      mira.trait = 'Kind';
      sora.trait = 'Kind';
      vex.trait = 'Bloodlust';
      mira.skills.construction = 10;
      sora.skills.construction = 3;
      for (const p of crew) {
        p.x = 22;
        p.y = 22;
        p.mentorId = undefined;
        if (p.origin) p.origin.mentorId = undefined;
        p.psych = undefined;
      }
      buildSmallShelter(s, 18, 18);

      // Ground real lifeStats milestones
      mira.lifeStats = {
        joinedDay: 1,
        structuresBuilt: 5,
        mealsCooked: 0,
        raidersDowned: 1,
        alliesRescued: 0,
        patientsTended: 1,
        cropsHarvested: 0,
        tilesMined: 0,
        researchPoints: 0,
        expeditionsReturned: 0,
      };
      s.raidsDefeated = 1;
      s.relationships = {};

      // Advance across Days 2..8 via daily social depth tick
      for (let d = 2; d <= 8; d++) {
        s.day = d;
        s.hour = 19;
        s.gameTime = d * SECONDS_PER_DAY;
        stepSocialDepthTick(s, { dtHours: 1, evaluateStorylets: false });
      }

      const miraCoreKeys = new Set(getMemoryRing(mira).core.map((m) => m.subjectKey));
      check(miraCoreKeys.has('milestone_first_shelter'), 'First enclosed shelter Core Memory crystallized');
      check(miraCoreKeys.has('milestone_first_hearth_evening'), 'First shared hearth evening Core Memory crystallized');
      check(miraCoreKeys.has('milestone_first_raid'), 'Survived first raid Core Memory crystallized');
      check(miraCoreKeys.has('milestone_craft_pride'), 'Craft mastery Core Memory crystallized');
      check(miraCoreKeys.has('milestone_healed_ally'), 'Healed ally Core Memory crystallized');

      const rivalBond = evaluateBondArchetype(s, mira, vex);
      const allyBond = evaluateBondArchetype(s, mira, sora);
      check(
        rivalBond.archetype === 'sworn_rivals' && rivalBond.level >= 1,
        `Clashing Kind vs Bloodlust pair should organically polarize into Sworn Rivals (got ${rivalBond.archetype})`
      );
      check(
        (allyBond.archetype === 'blood_siblings' || allyBond.archetype === 'mentor_protege' || allyBond.archetype === 'friends') &&
          allyBond.level >= 1,
        `Aligned pair after raid/mentorship should evolve into positive Wildermyth bond (got ${allyBond.archetype} L${allyBond.level})`
      );

      // Re-running tick on same day must NEVER duplicate core memories
      const coreBefore = getMemoryRing(mira).core.length;
      stepSocialDepthTick(s, { dtHours: 1, evaluateStorylets: false });
      check(
        getMemoryRing(mira).core.length === coreBefore,
        'Repeated social depth ticks must deduplicate milestone Core Memories'
      );
    }

    // =========================================================================
    // 4. Storylet Cadence: Calm Days 1-2, Fires Day 3-5, 4-Day Cooldown, 2/Season Cap
    // =========================================================================
    {
      const s = createInitialGameState(
        'Cadence Valley',
        'temperate',
        'chill',
        'crashlanded',
        generateStartingCrew('crashlanded', true),
        [],
        false,
        false,
        true
      );
      s.speed = 1;
      s.weather = { type: 'rain', endsAt: 1000 };
      buildSmallShelter(s, 18, 18);

      // Day 2 stays calm (no popup spam on landing days unless cold_snap/heatwave)
      s.day = 2;
      s.gameTime = SECONDS_PER_DAY;
      check(stepStoryletDirector18(s) === null, 'Days 1-2 must stay calm during ordinary rain');

      // Day 3 triggers 1st grounded storylet
      s.day = 3;
      s.gameTime = 2 * SECONDS_PER_DAY + 20;
      const st1 = stepStoryletDirector18(s);
      check(st1 !== null && st1.status === 'pending', 'Day 3 weather shift should fire 1st grounded Storylet');
      resolveStoryletChoice(s, st1!.id, st1!.choices[0].id);

      // Day 5 (< 4 day cooldown) is blocked
      s.day = 5;
      s.gameTime = 4 * SECONDS_PER_DAY + 20;
      check(stepStoryletDirector18(s) === null, '4-day global cooldown must prevent back-to-back storylets');

      // Day 7 (4 days later) fires distinct 2nd storylet
      s.day = 7;
      s.hour = 19;
      s.gameTime = 6 * SECONDS_PER_DAY + 20;
      const st2 = stepStoryletDirector18(s);
      check(
        st2 !== null && st2.templateId !== st1!.templateId,
        `Day 7 should fire distinct 2nd Storylet (st1=${st1!.templateId}, st2=${st2?.templateId})`
      );
      resolveStoryletChoice(s, st2!.id, st2!.choices[0].id);

      // Day 12 (same season) blocked by MAX_STORYLETS_PER_SEASON = 2
      s.day = 12;
      s.gameTime = 11 * SECONDS_PER_DAY + 20;
      check(
        stepStoryletDirector18(s) === null &&
          getStoryletDirectorSummary(s).seasonFiredCount === MAX_STORYLETS_PER_SEASON,
        'Season cap (MAX_STORYLETS_PER_SEASON=2) must block a 3rd storylet in the same season'
      );
    }

    return {
      assertions,
      detail: `12-day ordinary run: coreMemories=${runCoreMemories}, wildermythBonds=${runBondCount}, secrets=${runSecretCount}, hooks=${runHookCount}, storylets=${runStoryletCount}, save=${runSaveKb.toFixed(1)}KB (<120KB); eyewitness-only & cooldown caps verified.`,
    };
  } finally {
    Math.random = prevRandom;
  }
}
