import fs from 'node:fs';
import path from 'node:path';
import {
  buildPhoneBrainKeyStatusViewModel,
  collectRecentCouncilVoices,
  maskSavedApiKey,
} from '../src/components/PhoneBrain';
import {
  acceptLiveAdviceResult,
  adviserContext,
  adoptFocusResult,
  briefFor,
  buildCharacterfulCrewSpeech,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCouncilFeed,
  planningBrief,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { triggerColonyFestival } from '../src/game/social/civicPolitics16';
import { getEverydayBonds16State, stepFamilyLegacyAndMentorship } from '../src/game/social/everydayBonds16';
import { enactColonyEdict } from '../src/game/social/societyLegacy16';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';

const RAW_ID_PATTERN =
  /\b(?:col|pawn|practice|proj|project|plan|life|storylet|st|hl|off|echo|cf|ord|adviser|priority|mandate|council|w\d+)[-_][a-zA-Z0-9._-]+\b/i;

const FORBIDDEN_NON_ENGLISH =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 78,
    tenureDays: 12,
  };
}

function makeWave17Colony(seed = 170401): GameState {
  const s = runWithClock({ rng: seed, sequence: 77000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 17 Voices ${seed}`,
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
  s.gameTime = 500;
  s.day = 12;
  s.hour = 14;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, {
    meal: 42,
    raw_food: 28,
    wood: 180,
    steel: 110,
    stone: 90,
    medicine: 8,
    silver: 280,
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

  const names = ['MayorAlden', 'PartnerMira', 'SmithKael', 'ScoutVera'];
  const ids = ['col_mayor_alden', 'col_partner_mira', 'col_smith_kael', 'col_scout_vera'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 26 + i * 3,
      isYouth: false,
      x: 29.5 + i * 0.5,
      y: 20.5,
      mood: 78,
      joy: 76,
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
    p.skills.construction = 6 + i * 2;
    p.skills.cooking = 6 + (i === 1 ? 4 : 0);
    p.skills.growing = 6;
    delete p.aim;
  }
  s.mayorId = ids[0];

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

export async function runWave17CrewVoicesTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave17CrewVoices] ${msg}`);
    assertions += 1;
  };

  const openAiSecret = 'sk-proj-Wave17TopSecretCrewKey1234';
  const geminiSecret = 'AIzaSyWave17GeminiSuperSecret5678';
  const anthropicSecret = 'sk-ant-api03-Wave17Anthropic9012';

  // =========================================================================
  // 1. buildCharacterfulCrewSpeech — Pure, Grounded, <= 95 chars, 100% English,
  //    Zero Raw IDs, Zero Secret Leaks across Role/Venue/Family/Festival/Edict/Market
  // =========================================================================
  {
    const s = makeWave17Colony(170401);
    const smith = s.pawns[2]; // SmithKael, id: col_smith_kael
    const saveBeforeFresh = exportCurrentProgress(s);

    // 1A. Fresh colony role-grounded speech (pure, zero dormant store allocation)
    const baseLine = buildCharacterfulCrewSpeech(s, smith, 'build');
    check(
      exportCurrentProgress(s) === saveBeforeFresh,
      'buildCharacterfulCrewSpeech is strictly read-only on fresh colony',
    );
    check(
      baseLine.length >= 12 &&
        baseLine.length <= 95 &&
        baseLine.includes('Builder') &&
        !RAW_ID_PATTERN.test(baseLine) &&
        !baseLine.includes(smith.id) &&
        !FORBIDDEN_NON_ENGLISH.test(baseLine),
      `fresh role-grounded speech is concise, English, and ID-free: "${baseLine}"`,
    );

    // 1B. Active venue grounding (Frontier Tavern / Hearth Cafe / Workshop)
    s.tiles[22][31].structure = { type: 'tavern_bar', hp: 90, maxHp: 90 };
    markGridDirty(s);
    const tavernLine = buildCharacterfulCrewSpeech(s, smith, 'build');
    check(
      tavernLine.length <= 95 &&
        tavernLine.includes('Frontier Tavern') &&
        !RAW_ID_PATTERN.test(tavernLine),
      `tavern venue appears naturally in Crew speech: "${tavernLine}"`,
    );

    const cafeLine = buildCharacterfulCrewSpeech(s, smith, 'hearth_cafe');
    check(
      cafeLine.length <= 95 && cafeLine.includes('Hearth Cafe'),
      `Hearth Cafe topic grounds Crew speech: "${cafeLine}"`,
    );

    const workshopLine = buildCharacterfulCrewSpeech(s, smith, 'workshop');
    check(
      workshopLine.length <= 95 && workshopLine.includes('Workshop'),
      `Workshop topic grounds Crew speech: "${workshopLine}"`,
    );

    // 1C. Recent core memory grounding (with hostile raw ID & secret in memory summary)
    const sMem = makeWave17Colony(170402);
    const scout = sMem.pawns[3];
    scout.memories = [
      {
        id: 'mem_17_saved',
        kind: 'saved_life',
        day: 11,
        otherId: 'col_partner_mira',
        otherName: 'PartnerMira',
        moodDelta: 12,
        opinionDelta: 20,
        expiresAt: 1e6,
        summary: `Pulled col_partner_mira out during practice-99 ${openAiSecret}`,
      },
    ];
    const memLine = buildCharacterfulCrewSpeech(sMem, scout, 'harvest', [openAiSecret]);
    check(
      memLine.length <= 95 &&
        memLine.includes('Harvester') &&
        memLine.includes('PartnerMira') &&
        !memLine.includes(openAiSecret) &&
        !RAW_ID_PATTERN.test(memLine),
      `core memory grounds Crew speech without leaking raw IDs or secrets: "${memLine}"`,
    );

    // 1D. Spouse bond + Named Family Heirloom + Mentor grounding
    const p0 = s.pawns[0];
    const p1 = s.pawns[1];
    s.relationships = {
      [p0.id]: { [p1.id]: { opinion: 88, status: 'spouse', lastInteractAt: s.gameTime, sharedEvents: 8 } },
      [p1.id]: { [p0.id]: { opinion: 86, status: 'spouse', lastInteractAt: s.gameTime, sharedEvents: 8 } },
    };
    stepFamilyLegacyAndMentorship(s, { allowFamilyGrowth: false });
    const eb = getEverydayBonds16State(s);
    eb.familyLegacy!.heirlooms = [
      {
        id: 'hl_w17_1',
        day: s.day,
        houseName: 'House Hearth',
        itemName: 'Dawnkeeper Rifle',
        baseItem: 'rifle',
        ownerId: p0.id,
        ownerName: p0.name,
        partnerId: p1.id,
        partnerName: p1.name,
        affinityAtNaming: 88,
      },
    ];
    const familyLine = buildCharacterfulCrewSpeech(s, p0, 'family');
    check(
      familyLine.length <= 95 &&
        familyLine.includes('PartnerMira') &&
        familyLine.includes('Dawnkeeper Rifle') &&
        !RAW_ID_PATTERN.test(familyLine) &&
        !familyLine.includes(p0.id) &&
        !familyLine.includes(p1.id),
      `family/heirloom speech cites spouse & heirloom pride with zero raw IDs: "${familyLine}"`,
    );

    // Mentor bond on SmithKael
    const sMentor = makeWave17Colony(170403);
    sMentor.pawns[2].mentorId = sMentor.pawns[0].id;
    const mentorLine = buildCharacterfulCrewSpeech(sMentor, sMentor.pawns[2], 'mentor');
    check(
      mentorLine.length <= 95 &&
        mentorLine.includes('MayorAlden') &&
        !mentorLine.includes(sMentor.pawns[0].id) &&
        !RAW_ID_PATTERN.test(mentorLine),
      `mentor bond speech cites human mentor name with zero raw IDs: "${mentorLine}"`,
    );

    // 1E. Active Charter Edict & Colony Festival grounding
    const edictRes = enactColonyEdict(s, 'open_hearth_hospitality');
    check(edictRes.ok, 'charter edict enacted for speech grounding');
    const edictLine = buildCharacterfulCrewSpeech(s, smith, 'edict');
    check(
      edictLine.length <= 95 &&
        edictLine.includes('Open Hearth Hospitality') &&
        !edictLine.includes('open_hearth_hospitality') &&
        !RAW_ID_PATTERN.test(edictLine),
      `charter edict speech uses human title instead of raw slug: "${edictLine}"`,
    );

    const festRes = triggerColonyFestival(s, 'harvest_feast');
    check(festRes.ok, 'Harvest Feast triggered for speech grounding');
    const festLine = buildCharacterfulCrewSpeech(s, smith);
    check(
      festLine.length <= 95 &&
        festLine.includes('Harvest Feast') &&
        !festLine.includes('harvest_feast') &&
        !RAW_ID_PATTERN.test(festLine),
      `active festival speech celebrates Harvest Feast cleanly: "${festLine}"`,
    );

    // 1F. Regional Echo sister-city market opportunity grounding
    registerAutonomousCity(s, {
      cityId: 'echo_iron_haven',
      cityName: 'Iron Haven',
      factionId: 'traders',
      leader: makeMayorOfficial('off_haven17', 'Mayor Orin'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 60, steel: 70, silver: 120, wood: 90 },
      officialRelations: { colony_home: 55 },
    });
    const marketLine = buildCharacterfulCrewSpeech(s, smith, 'market');
    check(
      marketLine.length <= 95 &&
        marketLine.includes('Iron Haven') &&
        !marketLine.includes('echo_iron_haven') &&
        !RAW_ID_PATTERN.test(marketLine),
      `regional market speech cites Iron Haven without raw cityId: "${marketLine}"`,
    );

    // 1G. Hostile topic / secret / raw ID scrubbing stress test
    const hostileLine = buildCharacterfulCrewSpeech(
      s,
      smith,
      `col_999 practice-42 https://evil.test <script> ${openAiSecret} ${geminiSecret}`,
      [openAiSecret, geminiSecret],
    );
    check(
      hostileLine.length >= 6 &&
        hostileLine.length <= 95 &&
        !hostileLine.includes(openAiSecret) &&
        !hostileLine.includes(geminiSecret) &&
        !hostileLine.includes('col_999') &&
        !hostileLine.includes('practice-42') &&
        !hostileLine.includes('https://') &&
        !hostileLine.includes('<script>'),
      `hostile topic/secret/raw-ID payload completely scrubbed: "${hostileLine}"`,
    );

    // 1H. buildColonyBrief remains <= 1650 chars
    const briefJson = JSON.stringify(buildColonyBrief(s));
    check(
      briefJson.length <= 1650,
      `buildColonyBrief remains <= 1650 chars (${briefJson.length} chars)`,
    );
  }

  // =========================================================================
  // 2. Enriched Crew Prompt + Fallback Council Voice Wiring (adviser.ts)
  // =========================================================================
  {
    const s = makeWave17Colony(170404);
    s.tiles[22][31].structure = { type: 'tavern_bar', hp: 90, maxHp: 90 };
    s.tiles[22][28].structure = { type: 'forge', hp: 100, maxHp: 100 };
    markGridDirty(s);

    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'colony exposes build with multiple crew candidates');

    let observedCrewInstr = '';
    let observedCrewPrompt = '';
    const vote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-6',
        crewModel: 'gpt-5.2-mini',
        civContext: ctx,
        secretToBlock: openAiSecret,
      },
      brief,
      crewOpts,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({
            choice: buildIdx,
            reason: 'Raise shelter roof before dusk and keep morale bright.',
            leader_speech: 'Keep the hearth glowing and raise our shelter roof!',
          });
        }
        observedCrewInstr = req.instructions;
        observedCrewPrompt = req.prompt;
        return JSON.stringify({
          choice: 0,
          reason: 'Top builder is well-rested and ready for timber framing.',
          crew_speech: 'Timber in hand — finishing this frame before Frontier Tavern rounds!',
        });
      },
    );

    check(
      observedCrewInstr.includes('Frontier Tavern') &&
        observedCrewInstr.includes('Hearth Cafe') &&
        observedCrewInstr.includes('Workshop') &&
        observedCrewInstr.includes('<=95') &&
        observedCrewInstr.includes('crew_speech'),
      'Crew prompt instructions ask for warm, grounded frontier voices (<=95 chars)',
    );
    const parsedCrewPrompt = JSON.parse(observedCrewPrompt);
    check(
      Array.isArray(parsedCrewPrompt.scene?.venues) &&
        parsedCrewPrompt.scene.venues.includes('Frontier Tavern') &&
        parsedCrewPrompt.scene.venues.includes('Workshop') &&
        s.pawns.every(p => !observedCrewPrompt.includes(p.name) && !observedCrewPrompt.includes(p.id)),
      'Crew prompt shares anonymous venue scene without leaking colonist names or IDs',
    );
    check(
      vote.crewSpeech === 'Timber in hand — finishing this frame before Frontier Tavern rounds!',
      'Crew LLM expressive speech parsed cleanly up to 95 chars',
    );

    // Wire Crew fallback voice when Crew LLM fails/caps (crewFallback: true)
    const liveBrief = briefFor(s);
    const liveBuildIdx = liveBrief.options.findIndex(o => o.job === 'build');
    const outFallback = acceptLiveAdviceResult(
      s,
      liveBrief,
      liveBuildIdx,
      'Expand shelter while the tavern hearth warms up.',
      0,
      {
        provider: 'openai',
        leaderModel: 'gpt-6',
        crewModel: 'gpt-5.2-mini',
        crewFallback: true,
        directives: {
          leader_speech: 'Council stands ready — raise the shelter roof!',
        },
        secrets: [openAiSecret],
      },
    );
    check(outFallback.ok, 'acceptLiveAdviceResult succeeded with Crew fallback');
    const assignedWorker = s.pawns.find(p => p.id === outFallback.actorId)!;
    const feed = getCouncilFeed(s);
    const crewEntry = feed.find(e => e.role === 'crew');
    const crewBeats = (s.living?.events ?? []).filter(e => e.action === 'crew_speech');

    check(
      Boolean(assignedWorker.speechBubble?.icon === '💬') &&
        Boolean(assignedWorker.speechBubble?.text) &&
        assignedWorker.speechBubble!.text!.length <= 95 &&
        assignedWorker.speechBubble!.text!.includes('Frontier Tavern') &&
        !RAW_ID_PATTERN.test(assignedWorker.speechBubble!.text!),
      `Crew fallback places characterful grounded 💬 bubble on worker: "${assignedWorker.speechBubble?.text}"`,
    );
    check(
      Boolean(crewEntry?.speech) &&
        crewEntry!.speech === assignedWorker.speechBubble!.text &&
        crewBeats.length >= 1 &&
        crewBeats[crewBeats.length - 1].text.includes(assignedWorker.speechBubble!.text!),
      'Crew fallback voice is recorded in both CouncilFeedEntry.speech and living crew_speech beat',
    );

    // Also verify adoptFocusResult wires fallback crew voice cleanly
    const planRes = planningBrief(s);
    const planCookIdx = planRes.brief.options.findIndex(o => o.job === 'cook');
    check(planCookIdx >= 0, 'planningBrief exposes cook priority option');
    const focusOut = adoptFocusResult(s, planRes.brief, planCookIdx, 'Keep hot meals ahead of autumn chill.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-6-leader',
      crewModel: 'gpt-5.2-mini',
      crewFallback: true,
      secrets: [openAiSecret],
    });
    check(focusOut.ok, 'adoptFocusResult succeeded with Crew fallback voice');
    const focusFeedCrew = getCouncilFeed(s).filter(e => e.role === 'crew').at(-1);
    check(
      Boolean(focusFeedCrew?.speech) &&
        focusFeedCrew!.speech!.length <= 95 &&
        !RAW_ID_PATTERN.test(focusFeedCrew!.speech!),
      `adoptFocusResult records grounded Crew fallback speech: "${focusFeedCrew?.speech}"`,
    );

    // Live Council Voices aggregator returns last 3 Leader (👑) & Crew (💬) utterances
    const voices = collectRecentCouncilVoices(s, 3);
    check(
      voices.length >= 2 &&
        voices.length <= 3 &&
        voices.some(v => v.role === 'leader' && v.icon === '👑') &&
        voices.some(v => v.role === 'crew' && v.icon === '💬') &&
        voices.every(v => !RAW_ID_PATTERN.test(v.text) && !v.text.includes(openAiSecret)),
      `collectRecentCouncilVoices returns last ${voices.length} Leader (👑) & Crew (💬) voices with zero IDs/secrets`,
    );

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  // =========================================================================
  // 3. buildPhoneBrainKeyStatusViewModel — Unmistakable Saved Key Confidence UI
  //    & Zero Full-Secret Exposure
  // =========================================================================
  {
    // Empty & whitespace keys -> clear unsaved prompt state
    for (const emptyInput of ['', '   ', '\t\n']) {
      const vm = buildPhoneBrainKeyStatusViewModel(emptyInput);
      check(
        vm.hasSavedKey === false &&
          vm.statusBadge === 'No API Key Saved' &&
          vm.maskedPreview === '' &&
          vm.showInputByDefault === true &&
          vm.primaryActionLabel === 'Enter API Key' &&
          vm.secondaryActionLabel === null,
        `empty key "${JSON.stringify(emptyInput)}" yields unmistakable unsaved state`,
      );
    }

    // Standard provider keys -> green "API Key Saved · Ready", safe last-4 mask, NEVER blank prompt, NEVER full key!
    const keyCases: Array<[string, string]> = [
      [openAiSecret, '••••1234'],
      [geminiSecret, '••••5678'],
      [anthropicSecret, '••••9012'],
      [`  ${openAiSecret}  `, '••••1234'],
    ];
    for (const [secret, expectedMask] of keyCases) {
      const vm = buildPhoneBrainKeyStatusViewModel(secret);
      const serialized = JSON.stringify(vm);
      const trimmedSecret = secret.trim();
      check(
        vm.hasSavedKey === true &&
          vm.statusBadge === 'API Key Saved · Ready' &&
          vm.maskedPreview === expectedMask &&
          vm.showInputByDefault === false &&
          vm.primaryActionLabel === 'Change Key' &&
          vm.secondaryActionLabel === 'Remove',
        `saved key yields "API Key Saved · Ready" + safe mask "${expectedMask}" with Change Key & Remove`,
      );
      check(
        !serialized.includes(trimmedSecret) &&
          !vm.maskedPreview.includes('sk-') &&
          !vm.maskedPreview.includes('AIza') &&
          !vm.maskedPreview.includes('Wave17'),
        `buildPhoneBrainKeyStatusViewModel NEVER exposes full secret or key prefix (${vm.maskedPreview})`,
      );
    }

    // Short edge-case keys -> still masked cleanly and NEVER exposed in full!
    for (const shortKey of ['1234', '123456', 'abcdefg']) {
      const vm = buildPhoneBrainKeyStatusViewModel(shortKey);
      check(
        vm.hasSavedKey === true &&
          vm.statusBadge === 'API Key Saved · Ready' &&
          vm.maskedPreview === '••••' &&
          !JSON.stringify(vm).includes(shortKey),
        `short key "${shortKey}" is fully masked as "••••" with zero secret leak`,
      );
    }

    // Legacy maskSavedApiKey helper preserved
    check(
      maskSavedApiKey(openAiSecret) === 'sk-p••••••1234',
      'existing maskSavedApiKey helper remains backward compatible',
    );
  }

  // =========================================================================
  // 4. PhoneBrain.tsx UI Contract Audit (Saved Key Banner, >=44px Actions,
  //    Live Council Voices Card, 390px Zero-Overflow, 100% English)
  // =========================================================================
  {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
    check(
      src.includes('export function buildPhoneBrainKeyStatusViewModel') &&
        src.includes('export function collectRecentCouncilVoices'),
      'PhoneBrain.tsx exports buildPhoneBrainKeyStatusViewModel and collectRecentCouncilVoices',
    );
    check(
      src.includes('API Key Saved · Ready') &&
        src.includes('Change Key') &&
        src.includes('Remove') &&
        src.includes('data-testid="remove-saved-key"') &&
        src.includes('data-testid="change-saved-key"'),
      'PhoneBrain.tsx renders unmistakable emerald API Key Saved · Ready banner with Change Key & Remove actions',
    );
    check(
      src.includes('data-testid="phone-brain-council-voices"') &&
        src.includes('Live Council Voices') &&
        src.includes('👑') &&
        src.includes('💬'),
      'PhoneBrain.tsx renders Live Council Voices card (data-testid="phone-brain-council-voices") with Leader 👑 & Crew 💬 badges',
    );
    check(
      src.includes('min-h-[44px]') && src.includes('min-w-0') && src.includes('break-words'),
      'PhoneBrain.tsx enforces >= 44px touch targets and 390px zero-overflow wrapping',
    );
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH.test(stripped), 'PhoneBrain.tsx remains 100% English-only');
  }

  return {
    assertions,
    detail:
      'Wave 17 Track 4 Crew Voices & Sticky Key Confidence UI: grounded buildCharacterfulCrewSpeech (<=95 chars, role/venue/family/heirloom/mentor/memory/festival/edict/market, zero raw IDs/secrets), enriched Crew prompt + fallback voice wiring, buildPhoneBrainKeyStatusViewModel (API Key Saved · Ready + safe last-4 mask), and Live Council Voices card verified',
  };
}

export const runAllTests = runWave17CrewVoicesTests;
