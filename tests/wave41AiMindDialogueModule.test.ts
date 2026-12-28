import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildAiMindFeedViewModel,
  type AiMindFeedTab,
} from '../src/components/AiMindFeedPanel';
import {
  AI_DIALOGUE_CAP,
  AI_MIND_SAVE_MAX_BYTES,
  AI_THOUGHT_CAP,
  createAiMindStream,
  deserializeAiMindStream,
  extractColonyTelemetrySnapshot,
  filterAiMindStream,
  formatAiTimestamp,
  formatReadableAiDigest,
  getAiMindStreamSaveBytes,
  recordAiThought,
  recordInterAiDialogue,
  recordLiveLlmCouncilDecision,
  sanitizeHumanDisplayText,
  serializeAiMindStream,
  synthesizeGroundedCouncilExchange,
  type AiMindStreamState,
  type ColonyTelemetrySnapshot,
} from '../src/game/systems/aiThoughtStream';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|saya|pengin|tahu|soalnya|enggak|ngebaca|sesama)\b/i;

const RAW_SNAKE_CASE_ID_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'AiMindFeedPanel.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

function collectViewModelVisibleStrings(vm: ReturnType<typeof buildAiMindFeedViewModel>): string[] {
  const out: string[] = [vm.emptyStateMessage, vm.digestText];
  for (const tab of vm.tabs) out.push(tab.label);
  for (const chip of vm.actorChips) out.push(chip.label, chip.roleLabel);
  for (const chip of vm.categoryChips) out.push(chip.label);
  for (const card of vm.decisionCards) {
    out.push(
      card.timestamp,
      card.actorName,
      card.actorRoleLabel,
      card.brainSourceBadge,
      card.categoryLabel,
      card.situation,
      card.decision,
      card.actionTaken,
      card.outcome
    );
    for (const opt of card.options) {
      out.push(opt.label);
      if (opt.rejectedReason) out.push(opt.rejectedReason);
    }
  }
  for (const b of vm.dialogueBubbles) {
    out.push(
      b.timestamp,
      b.speakerName,
      b.speakerRoleLabel,
      b.targetName,
      b.routeLabel,
      b.intentLabel,
      b.message
    );
    if (b.linkedDecisionLabel) out.push(b.linkedDecisionLabel);
  }
  for (const a of vm.simActions) {
    out.push(
      a.timestamp,
      a.actorName,
      a.actorRoleLabel,
      a.badgeLabel,
      a.headline,
      a.detail
    );
    if (a.outcome) out.push(a.outcome);
    if (a.brainSourceBadge) out.push(a.brainSourceBadge);
  }
  return out;
}

export async function runWave41AiMindDialogueModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave41AiMindDialogueModule] Assertion failed: ${msg}`);
    }
  };

  const root = resolveProjectRoot();

  // =========================================================================
  // 1. Ring-Buffer Caps (40 Thoughts / 50 Dialogues), Contiguous IDs & Purity
  // =========================================================================
  {
    const initial = createAiMindStream();
    check(
      initial.thoughts.length === 0 && initial.dialogues.length === 0 && initial.nextId === 1,
      'createAiMindStream initializes empty stream with nextId = 1'
    );
    check(AI_THOUGHT_CAP === 40 && AI_DIALOGUE_CAP === 50, 'Ring buffer caps are 40 thoughts / 50 dialogues');

    const snapshotBefore = JSON.stringify(initial);
    let stream = initial;
    for (let i = 1; i <= 65; i++) {
      stream = recordAiThought(stream, {
        day: 1 + Math.floor(i / 5),
        hour: (i * 2) % 24,
        actorId: 'leader',
        actorName: 'Leader AI',
        actorRole: 'leader_ai',
        brainSource: i % 3 === 0 ? 'llm_live' : 'tactical_brain',
        situation: `Colony cycle check ${i} evaluated resource headroom.`,
        optionsConsidered: [
          { label: `Execute plan ${i}`, score: 90, chosen: true },
          { label: `Defer plan ${i}`, score: 45, rejectedReason: 'Lower urgency score.' },
        ],
        decision: `Commit shift plan ${i}`,
        actionTaken: `Dispatched crew for shift ${i}`,
        outcome: `Shift ${i} completed cleanly.`,
        category: 'economy',
      });
    }

    check(JSON.stringify(initial) === snapshotBefore, 'recordAiThought does not mutate initial stream');
    check(stream.thoughts.length === 40, `Thought ring buffer trims strictly to 40 (got ${stream.thoughts.length})`);
    check(stream.nextId === 66, `nextId advances to 66 after 65 thoughts (got ${stream.nextId})`);
    check(
      stream.thoughts[0].id === 26 && stream.thoughts[39].id === 65,
      `Retained 40 thoughts span contiguous IDs 26..65 (got ${stream.thoughts[0].id}..${stream.thoughts[39].id})`
    );
    for (let i = 1; i < stream.thoughts.length; i++) {
      check(
        stream.thoughts[i].id === stream.thoughts[i - 1].id + 1,
        `Thought IDs remain strictly contiguous at index ${i}`
      );
    }

    // Record 75 dialogues -> trims strictly to cap 50 with contiguous IDs 91..140
    const preDialogueJson = JSON.stringify(stream);
    let dStream = stream;
    for (let i = 1; i <= 75; i++) {
      dStream = recordInterAiDialogue(dStream, {
        day: 14,
        hour: 8 + (i % 12),
        speakerId: i % 2 === 0 ? 'specialist-lina' : 'leader',
        speakerName: i % 2 === 0 ? 'Lina' : 'Leader AI',
        speakerRole: i % 2 === 0 ? 'Architect' : 'Leader AI',
        targetName: i % 2 === 0 ? 'Leader AI' : 'Lina',
        message: `Council coordination message number ${i}.`,
        intent: i % 2 === 0 ? 'proposal' : 'approval',
        linkedDecisionId: 65,
      });
    }
    check(JSON.stringify(stream) === preDialogueJson, 'recordInterAiDialogue performs zero mutation');
    check(dStream.dialogues.length === 50, `Dialogue ring buffer trims strictly to 50 (got ${dStream.dialogues.length})`);
    check(dStream.nextId === 141, `nextId advances to 141 after 65 thoughts + 75 dialogues (got ${dStream.nextId})`);
    check(
      dStream.dialogues[0].id === 91 && dStream.dialogues[49].id === 140,
      `Retained 50 dialogues span contiguous IDs 91..140 (got ${dStream.dialogues[0].id}..${dStream.dialogues[49].id})`
    );
    for (let i = 1; i < dStream.dialogues.length; i++) {
      check(
        dStream.dialogues[i].id === dStream.dialogues[i - 1].id + 1,
        `Dialogue IDs remain strictly contiguous at index ${i}`
      );
    }

    // Timestamp formatting check matching Day 14 · 11:20
    check(
      formatAiTimestamp(14, 11 + 20 / 60) === 'Day 14 · 11:20',
      'formatAiTimestamp produces Day 14 · 11:20 for fractional hour 11.333'
    );
    check(
      formatAiTimestamp(3, 9) === 'Day 3 · 09:00',
      'formatAiTimestamp zero-pads single-digit hours'
    );
  }

  // =========================================================================
  // 2. Grounded Multi-AI Dialogue Synthesis from Real Colony Telemetry
  // =========================================================================
  let councilStream = createAiMindStream();
  {
    const baseSpecialists = [
      { id: 'pawn-lina', name: 'Lina', role: 'Architect', specialty: 'architect' as const },
      { id: 'pawn-soren', name: 'Dr. Soren', role: 'Doctor', specialty: 'doctor' as const },
      { id: 'pawn-kael', name: 'Kael', role: 'Warden', specialty: 'warden' as const },
      { id: 'pawn-orin', name: 'Orin', role: 'Steward', specialty: 'steward' as const },
      { id: 'pawn-veda', name: 'Veda', role: 'Scholar', specialty: 'scholar' as const },
      { id: 'pawn-mira', name: 'Mira', role: 'Chronicler', specialty: 'prophet' as const },
    ];

    // 2a. Power Deficit (-180W)
    const powerSnap: ColonyTelemetrySnapshot = {
      day: 14,
      hour: 11 + 20 / 60,
      colonyName: 'Ironhaven',
      specialists: baseSpecialists,
      power: { netW: -180, batteryPct: 18, solarPanels: 2 },
      resources: { steel: 95, wood: 140, meals: 24 },
      brainSource: 'tactical_brain',
    };
    const beforePower = JSON.stringify(councilStream);
    const powerStreamA = synthesizeGroundedCouncilExchange(councilStream, powerSnap);
    const powerStreamB = synthesizeGroundedCouncilExchange(councilStream, powerSnap);
    check(JSON.stringify(councilStream) === beforePower, 'synthesizeGroundedCouncilExchange performs zero mutation');
    check(
      JSON.stringify(powerStreamA) === JSON.stringify(powerStreamB),
      'synthesizeGroundedCouncilExchange is 100% deterministic across repeated calls'
    );
    councilStream = powerStreamA;

    const powerThought = councilStream.thoughts[councilStream.thoughts.length - 1];
    const powerDialogues = councilStream.dialogues.filter((d) => d.linkedDecisionId === powerThought.id);
    check(
      powerThought.category === 'building' &&
        powerThought.brainSource === 'tactical_brain' &&
        powerThought.situation.includes('-180W') &&
        powerThought.situation.includes('18%') &&
        powerThought.optionsConsidered.length >= 3 &&
        powerThought.optionsConsidered.some((o) => o.chosen) &&
        powerThought.optionsConsidered.some((o) => !o.chosen && Boolean(o.rejectedReason)),
      'Power deficit synthesizes grounded building thought with -180W, battery %, chosen option, and rejection reasons'
    );
    check(
      powerDialogues.length >= 3 &&
        powerDialogues.some((d) => d.speakerName === 'Lina' && d.intent === 'warning') &&
        powerDialogues.some((d) => d.speakerId === 'leader' && d.intent === 'approval') &&
        powerDialogues.some((d) => d.speakerName === 'Kael' && d.intent === 'report'),
      'Power deficit generates multi-turn Architect -> Leader -> Warden dialogue linked to decision ID'
    );

    // 2b. Injured Pawn Needing Multi-Day Bed Rest
    councilStream = synthesizeGroundedCouncilExchange(councilStream, {
      day: 14,
      hour: 13.5,
      colonyName: 'Ironhaven',
      specialists: baseSpecialists,
      injuredPawns: [
        { id: 'pawn-kora', name: 'Kora', hpPct: 38, severity: 'lacerated torso', bedRestDays: 3, bleeding: true },
      ],
      brainSource: 'llm_live',
      llmModelLabel: 'GPT-6.2 Sol',
    });
    const medThought = councilStream.thoughts[councilStream.thoughts.length - 1];
    const medDialogues = councilStream.dialogues.filter((d) => d.linkedDecisionId === medThought.id);
    check(
      medThought.category === 'medical' &&
        medThought.brainSource === 'llm_live' &&
        medThought.situation.includes('Kora') &&
        medThought.situation.includes('3 days') &&
        medThought.decision.includes('3-day bed rest'),
      'Multi-day bed rest telemetry synthesizes grounded live-LLM medical thought naming Kora and 3-day rest'
    );
    check(
      medDialogues.length >= 3 &&
        medDialogues.some((d) => d.speakerName === 'Dr. Soren' && d.intent === 'proposal') &&
        medDialogues.some((d) => d.speakerName === 'Orin' && d.intent === 'negotiation') &&
        medDialogues.some((d) => d.speakerId === 'leader' && d.intent === 'approval'),
      'Multi-day bed rest triggers Doctor -> Steward negotiation -> Leader approval dialogue'
    );

    // 2c. Wooden Walls Ready for Stone Estate Upgrade
    councilStream = synthesizeGroundedCouncilExchange(councilStream, {
      day: 15,
      hour: 9.25,
      colonyName: 'Ironhaven',
      specialists: baseSpecialists,
      walls: { woodWalls: 14, stoneWalls: 6, stoneStock: 120, stonecuttingUnlocked: true },
    });
    const wallThought = councilStream.thoughts[councilStream.thoughts.length - 1];
    const wallDialogues = councilStream.dialogues.filter((d) => d.linkedDecisionId === wallThought.id);
    check(
      wallThought.category === 'building' &&
        wallThought.situation.includes('14') &&
        wallThought.situation.includes('120') &&
        wallDialogues.some((d) => d.speakerName === 'Lina' && d.intent === 'proposal') &&
        wallDialogues.some((d) => d.speakerName === 'Orin' && d.intent === 'objection') &&
        wallDialogues.some((d) => d.speakerId === 'leader' && d.intent === 'approval'),
      'Wooden-to-stone estate upgrade synthesizes Architect proposal, Steward objection, and Leader approval'
    );

    // 2d. Active Raid
    councilStream = synthesizeGroundedCouncilExchange(councilStream, {
      day: 15,
      hour: 16.75,
      colonyName: 'Ironhaven',
      specialists: baseSpecialists,
      raid: {
        active: true,
        raiderCount: 6,
        factionName: 'Bloodclaw Raiders',
        flank: 'North',
        turretCount: 0,
        armedDefenders: 5,
        demandSilver: 240,
      },
    });
    const raidThought = councilStream.thoughts[councilStream.thoughts.length - 1];
    const raidDialogues = councilStream.dialogues.filter((d) => d.linkedDecisionId === raidThought.id);
    check(
      raidThought.category === 'defense' &&
        raidThought.situation.includes('6 Bloodclaw Raiders') &&
        raidThought.situation.includes('North') &&
        raidDialogues.some((d) => d.speakerName === 'Kael' && d.intent === 'warning') &&
        raidDialogues.some((d) => d.speakerName === 'Lina' && d.intent === 'objection') &&
        raidDialogues.some((d) => d.speakerName === 'Dr. Soren' && d.intent === 'report'),
      'Active raid synthesizes Warden warning, Architect zero-turret objection, Leader defense rally, and Doctor triage report'
    );

    // 2e. Market Price Imbalance
    councilStream = synthesizeGroundedCouncilExchange(councilStream, {
      day: 16,
      hour: 10.0,
      colonyName: 'Ironhaven',
      specialists: baseSpecialists,
      market: {
        commodity: 'Medicine',
        priceMultiplier: 1.55,
        colonyStock: 18,
        silver: 310,
        traderPresent: true,
      },
    });
    const marketThought = councilStream.thoughts[councilStream.thoughts.length - 1];
    const marketDialogues = councilStream.dialogues.filter((d) => d.linkedDecisionId === marketThought.id);
    check(
      marketThought.category === 'economy' &&
        marketThought.situation.includes('Medicine') &&
        marketThought.situation.includes('55%') &&
        marketDialogues.some((d) => d.speakerName === 'Orin' && d.intent === 'proposal') &&
        marketDialogues.some((d) => d.speakerName === 'Lina' && d.intent === 'negotiation'),
      'Market price spike synthesizes Steward proposal, Architect reserve negotiation, and Leader approval'
    );

    // 2f. Upcoming Winter / Prophecy + Tech Breakthrough + Innovation + Diplomacy via multi-exchange
    councilStream = synthesizeGroundedCouncilExchange(
      councilStream,
      {
        day: 17,
        hour: 14.5,
        colonyName: 'Ironhaven',
        specialists: baseSpecialists,
        upcomingWinterDays: 3,
        prophecy: { title: 'Long Frost Omen', daysUntil: 3 },
        techBreakthrough: {
          techName: 'Microelectronics',
          eraName: 'Industrial Age',
          unlockedFeatures: ['Multi-Analyzer', 'Orbital Beacon'],
          researcherName: 'Veda',
        },
        innovationPitch: {
          title: 'Reinforced Hearth Flue',
          proposerName: 'Lina',
          proposerId: 'pawn-lina',
          estimatedGain: '+25% winter heating efficiency',
        },
        diplomacy: {
          factionName: 'Outlander Union',
          goodwill: 42,
          envoyProposal: 'winter timber caravan treaty',
        },
        resources: { meals: 16, wood: 85 },
      },
      { maxExchanges: 4 }
    );
    const categoriesSeen = new Set(councilStream.thoughts.map((t) => t.category));
    for (const expectedCat of [
      'building',
      'medical',
      'defense',
      'economy',
      'faith',
      'research',
      'innovation',
      'diplomacy',
    ] as const) {
      check(categoriesSeen.has(expectedCat), `Grounded synthesis covers category '${expectedCat}'`);
    }

    // 2g. Direct GPT-5.2 Live LLM helper
    councilStream = recordLiveLlmCouncilDecision(councilStream, {
      day: 18,
      hour: 11 + 20 / 60,
      modelLabel: 'GPT-5.2',
      specialistId: 'pawn-lina',
      specialistName: 'Lina',
      specialistRole: 'Architect',
      situation: 'Stone kiln throughput bottlenecked workshop masonry orders.',
      optionsConsidered: [
        { label: 'Add second Stonecutter beside Depot', score: 94, chosen: true },
        { label: 'Import cut stone blocks by caravan', score: 51, rejectedReason: 'Costs too much silver.' },
      ],
      decision: 'Construct a second Stonecutter adjacent to the indoor depot.',
      actionTaken: 'Queued Stonecutter blueprint and assigned Lina to build.',
      outcome: 'Masonry throughput doubled for perimeter upgrades.',
      category: 'building',
      specialistPrompt: 'Stone blocks are backing up our perimeter masonry.',
      leaderReply: 'Build a second Stonecutter right beside the depot.',
      specialistAck: 'Blueprint marked and hauling started.',
    });
    const llmEntry = councilStream.thoughts[councilStream.thoughts.length - 1];
    check(
      llmEntry.brainSource === 'llm_live' && llmEntry.day === 18 && formatAiTimestamp(llmEntry.day, llmEntry.hour) === 'Day 18 · 11:20',
      'recordLiveLlmCouncilDecision records brainSource llm_live with linked council dialogue'
    );

    // 2h. Calm steady-state colony fallback
    const calmStream = synthesizeGroundedCouncilExchange(createAiMindStream(), {
      day: 4,
      hour: 8,
      colonyName: 'Quiet Meadow',
      population: 5,
      avgMood: 81,
      resources: { meals: 30, wood: 180, stone: 70 },
    });
    check(
      calmStream.thoughts.length === 1 &&
        calmStream.dialogues.length >= 2 &&
        calmStream.thoughts[0].situation.includes('Quiet Meadow') &&
        calmStream.thoughts[0].situation.includes('30 Meals'),
      'Calm colony fallback still generates truthful grounded briefing using real stocks and population'
    );

    // 2i. Live GameState telemetry extraction (zero mutation)
    const woodWallRow = Array.from({ length: 6 }, (_, x) => ({
      x,
      y: 0,
      terrain: 'grass' as const,
      natural: 'none' as const,
      naturalHp: 0,
      cropGrowth: 0,
      zone: 'none' as const,
      designation: 'none' as const,
      structure: { type: 'wood_wall' as const, hp: 100, maxHp: 100 },
      blueprint: null,
    }));
    const testGame = {
      colonyName: 'Vanguard Ridge',
      day: 10,
      hour: 11,
      season: 'autumn',
      weather: { type: 'clear', endsAt: 9999 },
      mayorId: 'p-elena',
      pawns: [
        {
          id: 'p-elena',
          name: 'Elena',
          faction: 'colony',
          dead: false,
          downed: false,
          isMayor: true,
          hp: 38,
          maxHp: 100,
          bleeding: 2,
          mood: 76,
          weapon: 'rifle',
          skills: {
            shooting: 7,
            melee: 4,
            construction: 6,
            mining: 5,
            growing: 4,
            cooking: 5,
            medical: 4,
            intellectual: 8,
          },
        },
        {
          id: 'p-lina',
          name: 'Lina',
          faction: 'colony',
          dead: false,
          downed: false,
          hp: 100,
          maxHp: 100,
          bleeding: 0,
          mood: 82,
          weapon: 'pistol',
          skills: {
            shooting: 5,
            melee: 3,
            construction: 11,
            mining: 6,
            growing: 4,
            cooking: 4,
            medical: 9,
            intellectual: 6,
          },
        },
      ],
      tiles: [woodWallRow],
      resources: {
        wood: 90,
        steel: 85,
        stone: 100,
        raw_food: 40,
        meal: 18,
        medicine: 6,
        silver: 220,
      },
      research: {
        activeTech: null,
        progress: {},
        unlocked: { stonecutting: true, electricity: true },
      },
      marketMultipliers: { medicine: 1.45 },
      trader: { available: true, leavesAt: 9999, name: 'Outlander Caravan' },
    } as unknown as GameState;
    const beforeGameJson = JSON.stringify(testGame);
    const extractedSnap = extractColonyTelemetrySnapshot(testGame);
    check(JSON.stringify(testGame) === beforeGameJson, 'extractColonyTelemetrySnapshot performs zero mutation on GameState');
    check(
      extractedSnap.colonyName === 'Vanguard Ridge' &&
        extractedSnap.leader?.name === 'Elena' &&
        (extractedSnap.injuredPawns?.length ?? 0) >= 1 &&
        (extractedSnap.injuredPawns?.[0].bedRestDays ?? 0) >= 2 &&
        extractedSnap.walls?.woodWalls === 6 &&
        extractedSnap.market?.commodity === 'medicine',
      'extractColonyTelemetrySnapshot extracts leader, multi-day bed rest, wood walls, and market telemetry from live GameState'
    );
  }

  // =========================================================================
  // 3. Filtering (Actor, Category, Search) & Plain-English Digest
  // =========================================================================
  {
    const beforeFilter = JSON.stringify(councilStream);

    const medFiltered = filterAiMindStream(councilStream, { category: 'medical' });
    check(JSON.stringify(councilStream) === beforeFilter, 'filterAiMindStream performs zero mutation');
    check(
      medFiltered.thoughts.length === 1 &&
        medFiltered.thoughts[0].category === 'medical' &&
        medFiltered.dialogues.length >= 3 &&
        medFiltered.dialogues.every((d) => d.linkedDecisionId === medFiltered.thoughts[0].id),
      'Filtering by category medical returns matching thoughts and linked medical council dialogues'
    );

    const linaFiltered = filterAiMindStream(councilStream, { actorId: 'pawn-lina' });
    check(
      linaFiltered.dialogues.length >= 3 &&
        linaFiltered.dialogues.every((d) => d.speakerId === 'pawn-lina'),
      'Filtering by specialist actorId returns exact dialogues spoken by Lina'
    );

    const leaderFiltered = filterAiMindStream(councilStream, { actorId: 'leader' });
    check(
      leaderFiltered.thoughts.length === councilStream.thoughts.length &&
        leaderFiltered.dialogues.length >= 5 &&
        leaderFiltered.dialogues.every((d) => d.speakerId === 'leader'),
      'Filtering by actorId leader selects Leader AI thoughts and replies'
    );

    const searchFiltered = filterAiMindStream(councilStream, { searchQuery: 'bloodclaw' });
    check(
      searchFiltered.thoughts.length === 1 &&
        searchFiltered.thoughts[0].category === 'defense' &&
        searchFiltered.dialogues.length >= 1,
      'Case-insensitive searchQuery matches across thoughts and dialogues'
    );

    const llmFiltered = filterAiMindStream(councilStream, { brainSource: 'llm_live' });
    check(
      llmFiltered.thoughts.length >= 2 &&
        llmFiltered.thoughts.every((t) => t.brainSource === 'llm_live'),
      'Filtering by brainSource llm_live isolates Live LLM decisions'
    );

    const digest = formatReadableAiDigest(councilStream);
    check(
      digest.includes('Colony AI Mind Digest') &&
        digest.includes('Leader Mind Decisions:') &&
        digest.includes('Inter-AI Council Dialogue:') &&
        digest.includes('Day 14 · 11:20') &&
        digest.includes('Live LLM') &&
        digest.includes('Colony Brain') &&
        digest.includes('->') &&
        digest.includes('[Chosen]') &&
        digest.includes('[Skipped:'),
      'formatReadableAiDigest exports clear plain-English decisions, ranked options, timestamps, and dialogue arrows'
    );
    check(!RAW_SNAKE_CASE_ID_RE.test(digest), 'formatReadableAiDigest contains zero raw snake_case IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(digest), 'formatReadableAiDigest is 100% English');

    const emptyDigest = formatReadableAiDigest(createAiMindStream());
    check(emptyDigest.includes('No AI decisions'), 'Empty digest returns friendly English message');
  }

  // =========================================================================
  // 4. buildAiMindFeedViewModel Zero Mutation (Empty / Sparse / Populated)
  // =========================================================================
  {
    // 4a. Empty stream across all 3 tabs
    const empty = createAiMindStream();
    const beforeEmpty = JSON.stringify(empty);
    for (const tab of ['leader_mind', 'ai_chat', 'sim_actions'] as AiMindFeedTab[]) {
      const emptyVm = buildAiMindFeedViewModel(empty, tab, {});
      check(JSON.stringify(empty) === beforeEmpty, `Empty buildAiMindFeedViewModel (${tab}) performs zero mutation`);
      check(
        emptyVm.tabs.map((t) => t.label).join('|') === 'Leader Mind|AI Chat|Sim Actions' &&
          emptyVm.decisionCards.length === 0 &&
          emptyVm.dialogueBubbles.length === 0 &&
          emptyVm.simActions.length === 0 &&
          emptyVm.actorChips[0].label === 'All' &&
          emptyVm.actorChips[1].label === 'Leader' &&
          emptyVm.emptyStateMessage.length > 20,
        `Empty view model (${tab}) exposes 3 named tabs, All/Leader chips, and helpful empty state`
      );
    }

    // 4b. Null, undefined, and sparse/poisoned legacy data
    const nullVm = buildAiMindFeedViewModel(null, 'leader_mind');
    const undefVm = buildAiMindFeedViewModel(undefined, 'ai_chat');
    check(
      nullVm.summary.hasAnyData === false && undefVm.summary.hasAnyData === false,
      'buildAiMindFeedViewModel handles null and undefined streams safely'
    );

    const sparsePoison = {
      thoughts: [
        {
          id: 1,
          day: 5,
          hour: 12,
          actorId: 'leader_ai',
          actorName: 'leader_ai',
          actorRole: 'leader_ai',
          brainSource: 'tactical_brain',
          situation: 'Replace wood_wall near solar_panel before cold_snap hits pawn_7.',
          optionsConsidered: [
            { label: 'Upgrade wood_wall to stone_wall', score: 91, chosen: true },
            { label: 'Wait for raw_food harvest', score: 40, rejectedReason: 'med_bed needs power' },
          ],
          decision: 'Build stone_wall and solar_panel',
          actionTaken: 'Assigned col_3 to repair research_bench',
          category: 'building',
        },
      ],
      dialogues: [
        {
          id: 2,
          day: 5,
          hour: 12,
          speakerId: 'pawn_lina',
          speakerName: 'pawn_lina',
          speakerRole: 'crew_ai',
          targetName: 'leader_ai',
          message: 'Check wood_wall beside solar_panel.',
          intent: 'proposal',
          linkedDecisionId: 1,
        },
      ],
    } as unknown as AiMindStreamState;
    const beforeSparse = JSON.stringify(sparsePoison);
    const sparseVm = buildAiMindFeedViewModel(sparsePoison, 'leader_mind', {});
    check(JSON.stringify(sparsePoison) === beforeSparse, 'Sparse/legacy buildAiMindFeedViewModel performs zero mutation');
    const sparseVisible = collectViewModelVisibleStrings(sparseVm);
    for (const s of sparseVisible) {
      check(!RAW_SNAKE_CASE_ID_RE.test(s), `Sparse VM scrubbed raw snake_case token from: "${s}"`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(s), `Sparse VM string is 100% English: "${s}"`);
    }
    check(
      sanitizeHumanDisplayText('wood_wall + solar_panel + leader_ai + pawn_4') ===
        'Wooden Wall + Solar Panel + Leader AI + Colonist 4',
      'sanitizeHumanDisplayText cleanly translates known & generic snake_case IDs'
    );

    // 4c. Populated multi-scenario stream across all 3 tabs
    const beforePop = JSON.stringify(councilStream);
    const filterObj = { actorId: 'all', category: 'all', searchQuery: '' };
    const beforeFilterObj = JSON.stringify(filterObj);

    const leaderVm = buildAiMindFeedViewModel(councilStream, 'leader_mind', filterObj);
    const chatVm = buildAiMindFeedViewModel(councilStream, 'ai_chat', filterObj);
    const actionsVm = buildAiMindFeedViewModel(councilStream, 'sim_actions', filterObj);

    check(JSON.stringify(councilStream) === beforePop, 'Populated buildAiMindFeedViewModel performs zero mutation on stream');
    check(JSON.stringify(filterObj) === beforeFilterObj, 'Populated buildAiMindFeedViewModel performs zero mutation on filter');

    check(
      leaderVm.decisionCards.length === councilStream.thoughts.length &&
        leaderVm.decisionCards[0].id > leaderVm.decisionCards[leaderVm.decisionCards.length - 1].id &&
        leaderVm.decisionCards.some((c) => c.brainSourceBadge === 'Live LLM') &&
        leaderVm.decisionCards.some((c) => c.brainSourceBadge === 'Colony Brain') &&
        leaderVm.decisionCards.every((c) => c.options.length > 0 && c.options[0].chosen === true),
      'Leader Mind tab orders newest decisions first with Live LLM / Colony Brain badges and chosen options ranked first'
    );

    check(
      chatVm.dialogueBubbles.length === councilStream.dialogues.length &&
        chatVm.dialogueBubbles.some((b) => b.routeLabel === 'Lina (Architect) -> Leader AI') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Proposal') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Approval') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Objection') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Warning') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Report') &&
        chatVm.dialogueBubbles.some((b) => b.intentLabel === 'Negotiation') &&
        chatVm.dialogueBubbles.every((b) => Boolean(b.linkedDecisionLabel)),
      'AI Chat tab formats Speaker (Role) -> Target arrows, all 6 intent badges, and linked decision labels'
    );

    // Verify exchange grouping preserves natural chronological turn order inside the latest exchange
    const latestLinkedId = chatVm.dialogueBubbles[0].linkedDecisionId;
    const latestExchangeTurns = chatVm.dialogueBubbles.filter((b) => b.linkedDecisionId === latestLinkedId);
    check(
      latestExchangeTurns.length >= 2 &&
        latestExchangeTurns[0].id < latestExchangeTurns[latestExchangeTurns.length - 1].id,
      'AI Chat keeps latest exchange at top while preserving natural chronological turn order inside the exchange'
    );

    check(
      actionsVm.simActions.length === councilStream.thoughts.length + councilStream.dialogues.length &&
        actionsVm.actorChips.some((c) => c.id === 'all' && c.label === 'All') &&
        actionsVm.actorChips.some((c) => c.id === 'leader' && c.label === 'Leader') &&
        actionsVm.actorChips.some((c) => c.id === 'pawn-lina' && c.label === 'Lina') &&
        actionsVm.actorChips.some((c) => c.id === 'pawn-soren' && c.label === 'Dr. Soren'),
      'Sim Actions tab exposes unified timeline and All / Leader / individual colonist chips'
    );

    const linaActionsVm = buildAiMindFeedViewModel(councilStream, 'sim_actions', { actorId: 'pawn-lina' });
    check(
      linaActionsVm.simActions.length >= 3 &&
        linaActionsVm.simActions.every((r) => r.actorId === 'pawn-lina'),
      'Sim Actions colonist chip filter cleanly isolates Lina actions'
    );

    for (const s of [
      ...collectViewModelVisibleStrings(leaderVm),
      ...collectViewModelVisibleStrings(chatVm),
      ...collectViewModelVisibleStrings(actionsVm),
    ]) {
      check(!RAW_SNAKE_CASE_ID_RE.test(s), `Populated VM has zero raw snake_case IDs in: "${s}"`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(s), `Populated VM is 100% English in: "${s}"`);
    }
  }

  // =========================================================================
  // 5. Static UI & Core Hygiene Audit (>=44px, disabled:text-slate-400, 390px, 0 Math.random)
  // =========================================================================
  {
    const coreSrc = fs.readFileSync(
      path.join(root, 'src', 'game', 'systems', 'aiThoughtStream.ts'),
      'utf8'
    );
    const panelSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'AiMindFeedPanel.tsx'),
      'utf8'
    );

    // Zero Math.random() in both owned implementation files
    check(!coreSrc.includes('Math.random'), 'aiThoughtStream.ts contains 0 Math.random() calls');
    check(!panelSrc.includes('Math.random'), 'AiMindFeedPanel.tsx contains 0 Math.random() calls');

    // Required UI contract & testids
    for (const requiredSnippet of [
      'data-testid="ai-mind-feed-panel"',
      'Leader Mind',
      'AI Chat',
      'Sim Actions',
      'Pause Feed to Read',
      'Options Considered',
      'Decision Executed',
      'Result',
      'Why',
      'text-slate-100',
      'text-slate-300',
      'disabled:text-slate-400',
      'emerald-500/15',
      'bg-emerald-400',
      'overflow-x-hidden',
      'grid-cols-3',
      'min-w-0',
      'break-words',
    ]) {
      check(panelSrc.includes(requiredSnippet), `AiMindFeedPanel.tsx includes required contract snippet: ${requiredSnippet}`);
    }

    // 390px zero-overflow check: forbid oversized fixed pixel widths (w-[360px]..w-[999px])
    check(
      !/\b(?:min-)?w-\[(?:3[6-9]\d|[4-9]\d\d|\d{4,})px\]/.test(panelSrc),
      'AiMindFeedPanel.tsx avoids fixed pixel widths >= 360px for 390px zero-overflow'
    );

    // Audit EVERY <button> element in AiMindFeedPanel.tsx
    const buttons = extractJsxButtonOpenTags(panelSrc);
    check(buttons.length >= 6, `AiMindFeedPanel.tsx buttons audited (${buttons.length})`);
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn),
        `AiMindFeedPanel button #${i + 1} enforces >= 44px tap height`
      );
      if (btn.includes('disabled=')) {
        check(
          btn.includes('disabled:text-slate-400'),
          `AiMindFeedPanel disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    // 100% English audit on stripped source files
    for (const [label, src] of [
      ['src/game/systems/aiThoughtStream.ts', coreSrc],
      ['src/components/AiMindFeedPanel.tsx', panelSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} is 100% English`);
    }
  }

  // =========================================================================
  // 6. Save-Compact Serialization (< 5 KB Guaranteed + Lossless / Stress Round-Trip)
  // =========================================================================
  let councilSaveBytes = 0;
  let stressSaveBytes = 0;
  {
    const emptyBytes = getAiMindStreamSaveBytes(createAiMindStream());
    check(emptyBytes < 128, `Empty stream serializes ultra-compact (${emptyBytes} B)`);

    // Moderate populated stream (10 thoughts + ~28 dialogues) -> < 5 KB + round-trip
    const serialized = serializeAiMindStream(councilStream);
    councilSaveBytes = new TextEncoder().encode(serialized).length;
    check(
      councilSaveBytes < 5000 && councilSaveBytes <= AI_MIND_SAVE_MAX_BYTES,
      `Populated multi-scenario stream serializes strictly < 5 KB (${councilSaveBytes} B)`
    );
    const restored = deserializeAiMindStream(serialized);
    check(
      restored.nextId === councilStream.nextId &&
        restored.thoughts.length >= 6 &&
        restored.dialogues.length >= 10 &&
        restored.thoughts[restored.thoughts.length - 1].id ===
          councilStream.thoughts[councilStream.thoughts.length - 1].id &&
        restored.thoughts[restored.thoughts.length - 1].brainSource === 'llm_live',
      'Deserialized populated stream preserves nextId, newest decisions, brainSource, and dialogues'
    );

    // Lossless round-trip check on concise 4-decision stream
    let concise = createAiMindStream();
    concise = synthesizeGroundedCouncilExchange(concise, {
      day: 14,
      hour: 11 + 20 / 60,
      power: { netW: -120, batteryPct: 22 },
      brainSource: 'llm_live',
      llmModelLabel: 'GPT-6',
    });
    const conciseJson = serializeAiMindStream(concise);
    const conciseBytes = new TextEncoder().encode(conciseJson).length;
    const conciseRestored = deserializeAiMindStream(conciseJson);
    check(
      conciseBytes < 1500 &&
        conciseRestored.thoughts.length === concise.thoughts.length &&
        conciseRestored.dialogues.length === concise.dialogues.length &&
        conciseRestored.thoughts[0].decision === concise.thoughts[0].decision &&
        conciseRestored.thoughts[0].optionsConsidered.length === concise.thoughts[0].optionsConsidered.length &&
        conciseRestored.dialogues[0].message === concise.dialogues[0].message &&
        conciseRestored.nextId === concise.nextId,
      `Concise exchange round-trips 100% losslessly in ${conciseBytes} B`
    );

    // Full maxed-out stress stream (40 full thoughts + 50 full dialogues) STILL strictly < 5 KB!
    let stress = createAiMindStream();
    for (let i = 1; i <= 40; i++) {
      stress = recordAiThought(stress, {
        day: 10 + i,
        hour: (i * 3) % 24,
        actorId: i % 2 === 0 ? 'leader' : `specialist-${i % 5}`,
        actorName: i % 2 === 0 ? 'Leader AI' : `Specialist ${i % 5}`,
        actorRole: i % 2 === 0 ? 'leader_ai' : 'specialist',
        brainSource: i % 4 === 0 ? 'llm_live' : 'tactical_brain',
        situation: `Day ${10 + i} comprehensive telemetry audit reported multiple resource shifts and workshop queue adjustments across the perimeter.`,
        optionsConsidered: [
          { label: `Primary engineering response #${i}`, score: 93, chosen: true },
          { label: `Secondary ration adjustment #${i}`, score: 66, rejectedReason: 'Less direct impact on bottleneck.' },
          { label: `Conservative hold posture #${i}`, score: 34, rejectedReason: 'Leaves deficit unresolved.' },
        ],
        decision: `Execute balanced response package #${i} across workshops and walls.`,
        actionTaken: `Dispatched builders, haulers, and steward crew for cycle #${i}.`,
        outcome: `Cycle #${i} stabilized colony productivity and morale.`,
        category: 'building',
      });
    }
    for (let i = 1; i <= 50; i++) {
      stress = recordInterAiDialogue(stress, {
        day: 50,
        hour: i % 24,
        speakerId: `specialist-${i % 4}`,
        speakerName: `Specialist ${i % 4}`,
        speakerRole: 'Architect',
        targetName: 'Leader AI',
        message: `Detailed council floor report #${i}: masonry reserves, solar battery curves, and medical shift handoffs verified.`,
        intent: 'report',
        linkedDecisionId: 40,
      });
    }
    check(stress.thoughts.length === 40 && stress.dialogues.length === 50, 'Stress stream filled to 40/50 caps');
    const stressSerialized = serializeAiMindStream(stress);
    stressSaveBytes = new TextEncoder().encode(stressSerialized).length;
    check(
      stressSaveBytes < 5000 && stressSaveBytes <= AI_MIND_SAVE_MAX_BYTES,
      `Maxed-out 40-thought / 50-dialogue stress stream still serializes strictly < 5 KB (${stressSaveBytes} B)`
    );
    const stressRestored = deserializeAiMindStream(stressSerialized);
    check(
      stressRestored.nextId === stress.nextId &&
        stressRestored.thoughts.length >= 1 &&
        stressRestored.dialogues.length >= 1 &&
        stressRestored.thoughts[stressRestored.thoughts.length - 1].id === 40 &&
        stressRestored.dialogues[stressRestored.dialogues.length - 1].id === 90,
      'Deserialized stress stream preserves newest thought, newest dialogue, and nextId'
    );

    // Malformed JSON resilience
    const badRestored = deserializeAiMindStream('{not valid json');
    check(
      badRestored.thoughts.length === 0 && badRestored.dialogues.length === 0 && badRestored.nextId === 1,
      'deserializeAiMindStream recovers cleanly from malformed JSON'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 41 AI Mind & Inter-AI Dialogue Module verified (${assertions} assertions): 40/50 ring-buffer caps with contiguous IDs, deterministic grounded telemetry synthesis (power deficit, multi-day bed rest, stone estate upgrade, raid, market imbalance, winter/prophecy, tech breakthrough, innovation, diplomacy, Live LLM vs Colony Brain), actor/category/search filtering & plain-English digest, zero-mutation buildAiMindFeedViewModel across empty/sparse/populated states, static UI audit (>=44px tap targets, disabled:text-slate-400, 390px zero-overflow, 100% English, zero raw snake_case IDs, 0 Math.random()), and <5 KB save serialization (${councilSaveBytes} B council / ${stressSaveBytes} B full 40+50 stress).`,
  };
}

export const runAllTests = runWave41AiMindDialogueModuleTests;
