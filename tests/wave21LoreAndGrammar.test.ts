import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFrontierRelicsUiViewModel,
  buildMysteryChainsSummary,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECRET_TRAITS } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { performSocialInteraction } from '../src/game/social/social';
import {
  actOnSecret,
  formatSecretKindLabel,
  formatSecretRevealLine,
  recordWitnessedSecret,
  SECRET_KIND_LABELS,
  spreadWitnessGossip,
  useSecretHook,
  type SecretKind,
} from '../src/game/social/societyLegacy16';
import type { GameState } from '../src/game/types';
import {
  awardFrontierRelic,
  FRONTIER_RELIC_CATALOG,
  FRONTIER_RELIC_IDS,
  getInstalledRelicsSummary,
  getRelicLoreChronicle,
  installFrontierRelic,
  type FrontierRelicId,
} from '../src/game/world/livingWorld';

const FORBIDDEN_NON_ENGLISH =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_IDS =
  /\b(?:node_ancient_vault|node_orbital_archive|node_cryo_conservatory|node_signal_404|node_bunker_d7|node_sunken_observatory|node_abandoned_sanatorium|archon_solar_lens|orbital_star_compass|cryo_seed_vault|forged_ledger|illicit_pact|smuggler_contact|ex_pirate|noble_heir|fire_obsessed|field_hero|secret_\d+|hook_\d+|pawn_[a-z0-9_-]+)\b/i;

const BROKEN_IS_A_SECRET_GRAMMAR = /\bis an?\s+"[^"]+"/i;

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
      fs.existsSync(path.join(dir, 'src', 'components', 'WorldModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 210301, day = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
    createInitialGameState(
      'Dawnspire Reach',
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
  s.day = day;
  s.hour = 11;
  s.gameTime = day * 120;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.wood = 90;
  s.resources.stone = 40;
  s.resources.steel = 40;
  s.resources.meal = 24;
  s.resources.silver = 140;
  markGridDirty(s);
  return s;
}

export function runWave21LoreAndGrammarTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave21LoreAndGrammar] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Secret Revealed Grammar Audit (Every SECRET_TRAITS + Verb Phrases + SecretKind)
  // =========================================================================
  {
    check(SECRET_TRAITS.length >= 5, `SECRET_TRAITS catalog has ${SECRET_TRAITS.length} definitions`);

    for (const secretDef of SECRET_TRAITS) {
      const withContext = formatSecretRevealLine(
        'Lina',
        'Dax',
        secretDef.label,
        'during campfire chatter'
      );
      const withoutContext = formatSecretRevealLine('Lina', 'Dax', secretDef.label);

      check(
        !BROKEN_IS_A_SECRET_GRAMMAR.test(withContext) &&
          !BROKEN_IS_A_SECRET_GRAMMAR.test(withoutContext),
        `SECRET_TRAITS[${secretDef.id}] emits zero broken 'is a "<label>"' phrasing ("${withContext}")`
      );
      check(
        withContext.includes('Lina') &&
          withContext.includes('Dax') &&
          withContext.includes(`"${secretDef.label}"`) &&
          withContext.endsWith('during campfire chatter.'),
        `SECRET_TRAITS[${secretDef.id}] formats cleanly with context ("${withContext}")`
      );
      check(
        withoutContext === `Lina uncovered a secret about Dax: "${secretDef.label}".`,
        `SECRET_TRAITS[${secretDef.id}] formats cleanly without context ("${withoutContext}")`
      );
      check(
        !FORBIDDEN_RAW_IDS.test(withContext) && !FORBIDDEN_NON_ENGLISH.test(withContext),
        `SECRET_TRAITS[${secretDef.id}] output has zero raw IDs and is 100% English`
      );
    }

    // Exact regression check for the live browser QA bug
    const qaLine = formatSecretRevealLine(
      'Lina',
      'Dax',
      'Knows Black-Market Frequencies',
      'during campfire chatter'
    );
    check(
      qaLine ===
        'Lina uncovered a secret about Dax: "Knows Black-Market Frequencies" during campfire chatter.',
      `Exact QA defect line fixed ("${qaLine}")`
    );

    // Verb-phrase stress cases (Knows / Hid / Smuggled / Fled / Stole)
    const verbPhraseSecrets = [
      'Knows Black-Market Frequencies',
      'Hid Stolen Rations',
      'Smuggled Contraband Past Watch',
      'Fled the Coreworld Garrison',
      'Stole Silver from the Vault',
    ];
    for (const label of verbPhraseSecrets) {
      const line = formatSecretRevealLine('Mara', 'Bram', label, 'during campfire chatter');
      check(
        !BROKEN_IS_A_SECRET_GRAMMAR.test(line) &&
          line === `Mara uncovered a secret about Bram: "${label}" during campfire chatter.`,
        `Verb-phrase secret "${label}" formats naturally ("${line}")`
      );
    }

    // Every SecretKind in societyLegacy16.ts
    const allKinds: SecretKind[] = [
      'embezzlement',
      'coverup',
      'illicit_pact',
      'desertion',
      'forged_ledger',
    ];
    for (const kind of allKinds) {
      const label = formatSecretKindLabel(kind);
      const line = formatSecretRevealLine('Lina', 'Dax', kind, 'at the hearth');
      check(
        Boolean(SECRET_KIND_LABELS[kind]) &&
          !label.includes('_') &&
          !FORBIDDEN_RAW_IDS.test(label) &&
          !FORBIDDEN_RAW_IDS.test(line) &&
          !BROKEN_IS_A_SECRET_GRAMMAR.test(line) &&
          !FORBIDDEN_NON_ENGLISH.test(line),
        `SecretKind "${kind}" maps cleanly to "${label}" and formats as "${line}"`
      );
    }

    // End-to-end live campfire secret reveal through social.ts::performSocialInteraction
    const campfireState = makeTestColony(210302, 4);
    const [dax, lina] = campfireState.pawns;
    dax.name = 'Dax';
    lina.name = 'Lina';
    dax.secretTrait = {
      id: 'smuggler_contact',
      label: 'Knows Black-Market Frequencies',
      revealed: false,
    };
    const capturedAlerts: Array<{ title: string; detail: string }> = [];
    // Run deterministically until the 14% campfire reveal triggers (bounded attempts)
    let revealed = false;
    for (let attempt = 0; attempt < 60 && !revealed; attempt++) {
      campfireState.gameTime += 25;
      runWithClock({ rng: 210302 + attempt * 17, sequence: attempt, remainder: 0 }, () => {
        performSocialInteraction(
          campfireState,
          dax,
          lina,
          () => {},
          (_s, title, detail) => {
            capturedAlerts.push({ title, detail });
          }
        );
      });
      revealed = Boolean(dax.secretTrait?.revealed);
    }
    const secretAlert = capturedAlerts.find((a) => a.title.startsWith('Secret Revealed:'));
    check(
      revealed && Boolean(secretAlert),
      'Campfire social interaction triggered secret reveal for Dax (smuggler_contact)'
    );
    check(
      secretAlert!.detail ===
        'Lina uncovered a secret about Dax: "Knows Black-Market Frequencies" during campfire chatter.' &&
        !BROKEN_IS_A_SECRET_GRAMMAR.test(secretAlert!.detail) &&
        !FORBIDDEN_RAW_IDS.test(secretAlert!.detail),
      `Live campfire reveal alert emits crisp grammar ("${secretAlert!.detail}")`
    );

    // End-to-end societyLegacy16 secret witness, gossip, leverage & exposure copy audit
    const socState = makeTestColony(210303, 6);
    const [subject, witness, listener] = socState.pawns;
    witness.x = subject.x;
    witness.y = subject.y;
    listener.x = witness.x + 1;
    listener.y = witness.y;

    const witRes = recordWitnessedSecret(socState, {
      subjectId: subject.id,
      kind: 'forged_ledger',
      summary: `${subject.name} altered the granary supply ledger`,
      severity: 72,
      witnessIds: [witness.id],
    });
    check(
      witRes.ok &&
        witRes.hooks.length === 1 &&
        !FORBIDDEN_RAW_IDS.test(witRes.hooks[0].reason) &&
        witRes.hooks[0].reason.includes('Forged Ledger'),
      `Witness hook reason uses human label without raw snake_case ("${witRes.hooks[0]?.reason}")`
    );

    const gossipRes = spreadWitnessGossip(socState, witness, listener, {
      ignoreDistance: true,
      forceSecretId: witRes.secret!.id,
    });
    const listenerMem = listener.memories?.[listener.memories.length - 1]?.summary ?? '';
    check(
      gossipRes.spread &&
        Boolean(gossipRes.hookFormed) &&
        gossipRes.hookFormed!.reason.includes('Heard gossip') &&
        gossipRes.hookFormed!.reason.includes('Forged Ledger') &&
        !FORBIDDEN_RAW_IDS.test(gossipRes.hookFormed!.reason) &&
        !FORBIDDEN_RAW_IDS.test(listenerMem) &&
        !BROKEN_IS_A_SECRET_GRAMMAR.test(listenerMem),
      `Witness gossip hook ("${gossipRes.hookFormed?.reason}") and memory ("${listenerMem}") have clean English copy`
    );

    const refuseRes = actOnSecret(socState, {
      secretId: witRes.secret!.id,
      actorId: witness.id,
      action: 'refuse_pressure',
    });
    const exposeRes = useSecretHook(socState, witRes.hooks[0].id, 'expose_secret', {
      holderId: witness.id,
    });
    check(
      refuseRes.ok &&
        Boolean(refuseRes.outcome) &&
        !FORBIDDEN_RAW_IDS.test(refuseRes.outcome!) &&
        !BROKEN_IS_A_SECRET_GRAMMAR.test(refuseRes.outcome!) &&
        exposeRes.ok &&
        Boolean(exposeRes.outcome) &&
        !FORBIDDEN_RAW_IDS.test(exposeRes.outcome!) &&
        !BROKEN_IS_A_SECRET_GRAMMAR.test(exposeRes.outcome!),
      `actOnSecret & useSecretHook outcomes are clean English ("${refuseRes.outcome}" | "${exposeRes.outcome}")`
    );
  }

  // =========================================================================
  // 2. Exact Vault Stage Parity Between All 3 Mystery Chains & Frontier Relics
  // =========================================================================
  {
    const s = makeTestColony(210304, 1);
    const mysterySummary = buildMysteryChainsSummary(s);
    const relicSummary = getInstalledRelicsSummary(s);
    const relicVm = buildFrontierRelicsUiViewModel(s);

    const stageByNodeId = new Map<
      string,
      { stageNumber: number; name: string; chainTitle: string }
    >();
    for (const chain of mysterySummary.chains) {
      for (const st of chain.stages) {
        stageByNodeId.set(st.nodeId, {
          stageNumber: st.stageNumber,
          name: st.name,
          chainTitle: chain.title,
        });
      }
    }

    // Verify every relic in FRONTIER_RELIC_CATALOG matches its exact Mystery Chain stage 100%
    for (const id of FRONTIER_RELIC_IDS) {
      const def = FRONTIER_RELIC_CATALOG[id];
      const chainStage = stageByNodeId.get(def.sourceNodeId);
      const summaryItem = relicSummary.relics.find((r) => r.id === id)!;
      const uiCard = relicVm.relics.find((r) => r.id === id)!;

      check(
        Boolean(chainStage) &&
          def.sourceStage === chainStage!.stageNumber &&
          def.sourceChainTitle === chainStage!.chainTitle &&
          def.sourceNodeName === chainStage!.name,
        `FRONTIER_RELIC_CATALOG[${id}] matches Mystery Chain stage (Stage ${chainStage?.stageNumber} ${chainStage?.name} in ${chainStage?.chainTitle})`
      );
      check(
        summaryItem.sourceStage === chainStage!.stageNumber &&
          summaryItem.sourceChainTitle === chainStage!.chainTitle,
        `getInstalledRelicsSummary[${id}] exposes exact sourceStage=${chainStage!.stageNumber}`
      );
      check(
        uiCard.sourceStage === chainStage!.stageNumber &&
          uiCard.sourceChainTitle === chainStage!.chainTitle &&
          uiCard.sourceVaultHint === `Stage-${chainStage!.stageNumber} Vault: ${def.sourceNodeName}` &&
          uiCard.disabledReason ===
            `Explore Stage-${chainStage!.stageNumber} Vault (${def.sourceNodeName}) to recover.`,
        `buildFrontierRelicsUiViewModel[${id}] renders exact vault stage ("${uiCard.sourceVaultHint}")`
      );
    }

    // Explicit per-relic stage assertions from Wave 21 brief
    const byId = Object.fromEntries(relicVm.relics.map((r) => [r.id, r])) as Record<
      FrontierRelicId,
      (typeof relicVm.relics)[number]
    >;
    check(
      byId.archon_solar_lens.sourceStage === 3 &&
        byId.archon_solar_lens.sourceVaultHint === 'Stage-3 Vault: Archon Orbital Vault' &&
        !byId.archon_solar_lens.sourceVaultHint.includes('Stage-2'),
      'Archon Solar Lens accurately cites Stage-3 Vault: Archon Orbital Vault (Signal 404 Relay)'
    );
    check(
      byId.orbital_star_compass.sourceStage === 2 &&
        byId.orbital_star_compass.sourceVaultHint === 'Stage-2 Vault: Orbital Archive Spire',
      'Orbital Star Compass accurately cites Stage-2 Vault: Orbital Archive Spire (Sunken Star-Chart)'
    );
    check(
      byId.cryo_seed_vault.sourceStage === 2 &&
        byId.cryo_seed_vault.sourceVaultHint === 'Stage-2 Vault: Cryo-Conservatory Vault',
      'Cryo Seed Vault accurately cites Stage-2 Vault: Cryo-Conservatory Vault (Ridge Quarantine)'
    );
  }

  // =========================================================================
  // 3. getRelicLoreChronicle(state): Pure Read-Only Across Fresh / Sparse / Recovered / Installed
  // =========================================================================
  {
    // 3a. Fresh colony (zero mutations)
    const fresh = makeTestColony(210305, 1);
    delete (fresh as GameState & { frontierRelics?: unknown }).frontierRelics;
    const freshBefore = JSON.stringify(fresh);
    const freshChron = getRelicLoreChronicle(fresh);
    const freshVm = buildFrontierRelicsUiViewModel(fresh);

    check(
      JSON.stringify(fresh) === freshBefore,
      'getRelicLoreChronicle & buildFrontierRelicsUiViewModel perform ZERO mutations on fresh state'
    );
    check(
      freshChron.discoveredCount === 0 &&
        freshChron.installedCount === 0 &&
        freshChron.totalCount === 3 &&
        freshChron.entries.length === 0 &&
        !FORBIDDEN_RAW_IDS.test(freshChron.headline) &&
        !FORBIDDEN_NON_ENGLISH.test(freshChron.headline),
      `Fresh colony relic chronicle is empty and clean English ("${freshChron.headline}")`
    );
    check(
      freshVm.relics.every((r) => r.provenanceLine === null),
      'Undiscovered relics omit provenanceLine cleanly on fresh saves'
    );

    // 3b. Sparse / legacy save with discovered relic lacking record timestamps
    const sparseLegacy = {
      colonyName: 'Old Drift Camp',
      day: 9,
      frontierRelics: {
        discovered: ['archon_solar_lens'],
        installed: [],
        records: {},
      },
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparseLegacy);
    const sparseChron = getRelicLoreChronicle(sparseLegacy);
    const sparseVm = buildFrontierRelicsUiViewModel(sparseLegacy);
    check(
      JSON.stringify(sparseLegacy) === sparseBefore &&
        sparseChron.discoveredCount === 1 &&
        sparseChron.installedCount === 0 &&
        sparseChron.entries.length === 1 &&
        sparseChron.entries[0].sourceStage === 3 &&
        !sparseChron.entries[0].provenanceLine.includes('null') &&
        !sparseChron.entries[0].provenanceLine.includes('undefined') &&
        !FORBIDDEN_RAW_IDS.test(sparseChron.entries[0].chronicleEntry) &&
        Boolean(sparseVm.relics.find((r) => r.id === 'archon_solar_lens')?.provenanceLine),
      'Legacy save without record timestamps formats provenance cleanly with zero mutations'
    );

    // 3c. Recovered -> Installed lifecycle across multiple days
    const live = makeTestColony(210306, 7);
    awardFrontierRelic(live, 'archon_solar_lens');
    live.day = 9;
    awardFrontierRelic(live, 'orbital_star_compass');

    const recBefore = JSON.stringify(live);
    const recChron = getRelicLoreChronicle(live);
    const recVm = buildFrontierRelicsUiViewModel(live);
    check(
      JSON.stringify(live) === recBefore,
      'getRelicLoreChronicle performs ZERO mutations on recovered save'
    );
    check(
      recChron.discoveredCount === 2 &&
        recChron.installedCount === 0 &&
        recChron.entries.length === 2,
      'Recovered relic chronicle lists both discovered relics'
    );

    const recLens = recChron.entries.find((e) => e.id === 'archon_solar_lens')!;
    const recCompass = recChron.entries.find((e) => e.id === 'orbital_star_compass')!;
    check(
      recLens.status === 'recovered' &&
        recLens.sourceStage === 3 &&
        recLens.stageLabel === 'Stage-3 Vault' &&
        recLens.discoveredDay === 7 &&
        recLens.installedDay === null &&
        recLens.provenanceLine.includes('Recovered Day 7') &&
        recLens.provenanceLine.includes('Stage-3 Vault: Archon Orbital Vault') &&
        recLens.chronicleEntry.includes('Day 7') &&
        recLens.chronicleEntry.includes('Signal 404 Relay'),
      `Recovered Archon Solar Lens chronicle entry captures Stage-3 provenance ("${recLens.chronicleEntry}")`
    );
    check(
      recCompass.status === 'recovered' &&
        recCompass.sourceStage === 2 &&
        recCompass.stageLabel === 'Stage-2 Vault' &&
        recCompass.discoveredDay === 9 &&
        recCompass.installedDay === null &&
        recCompass.provenanceLine.includes('Recovered Day 9') &&
        recCompass.provenanceLine.includes('Stage-2 Vault: Orbital Archive Spire'),
      `Recovered Orbital Star Compass chronicle entry captures Stage-2 provenance ("${recCompass.provenanceLine}")`
    );
    check(
      recVm.relics.find((r) => r.id === 'archon_solar_lens')!.provenanceLine ===
        'Recovered Day 7 · Ready for Pedestal' &&
        recVm.relics.find((r) => r.id === 'cryo_seed_vault')!.provenanceLine === null,
      'WorldModal VM exposes concise recovery provenance for recovered cards only'
    );

    // Install Archon Solar Lens on Day 11 and verify installed provenance
    live.day = 11;
    const inst = installFrontierRelic(live, 'archon_solar_lens');
    check(inst.ok === true, 'Archon Solar Lens installed on Day 11');

    const instBefore = JSON.stringify(live);
    const instChron = getRelicLoreChronicle(live);
    const instVm = buildFrontierRelicsUiViewModel(live);
    check(
      JSON.stringify(live) === instBefore,
      'getRelicLoreChronicle performs ZERO mutations on installed save'
    );

    const instLens = instChron.entries.find((e) => e.id === 'archon_solar_lens')!;
    check(
      instChron.discoveredCount === 2 &&
        instChron.installedCount === 1 &&
        instLens.status === 'installed' &&
        instLens.discoveredDay === 7 &&
        instLens.installedDay === 11 &&
        instLens.provenanceLine.includes('Recovered Day 7') &&
        instLens.provenanceLine.includes('Mounted Day 11') &&
        instLens.chronicleEntry.includes('Day 7') &&
        instLens.chronicleEntry.includes('Day 11') &&
        instVm.relics.find((r) => r.id === 'archon_solar_lens')!.provenanceLine ===
          'Recovered Day 7 · Mounted Day 11',
      `Installed relic chronicle & UI card reflect Day 7 recovery and Day 11 pedestal mount ("${instLens.chronicleEntry}")`
    );

    const fullChronText = JSON.stringify({ instChron, instVm });
    check(
      !FORBIDDEN_NON_ENGLISH.test(fullChronText),
      'Relic chronicle and UI view-model are 100% English'
    );
    for (const entry of instChron.entries) {
      const prose = `${entry.name} ${entry.sourceNodeName} ${entry.sourceChainTitle} ${entry.stageLabel} ${entry.provenanceLine} ${entry.chronicleEntry}`;
      check(
        !FORBIDDEN_RAW_IDS.test(prose),
        `Relic chronicle entry for ${entry.name} contains zero raw internal IDs`
      );
    }
  }

  // =========================================================================
  // 4. Static Source & Bundle Safety Checks
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const socialSrc = fs.readFileSync(path.join(root, 'src', 'game', 'social', 'social.ts'), 'utf8');
    const societySrc = fs.readFileSync(
      path.join(root, 'src', 'game', 'social', 'societyLegacy16.ts'),
      'utf8'
    );
    const worldModalSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );
    const livingWorldSrc = fs.readFileSync(
      path.join(root, 'src', 'game', 'world', 'livingWorld.ts'),
      'utf8'
    );

    check(
      !socialSrc.includes('is a "${a.secretTrait.label}"') &&
        socialSrc.includes('formatSecretRevealLine('),
      'social.ts routes campfire secret reveals through formatSecretRevealLine with zero broken "is a" grammar'
    );
    check(
      !/learned that \$\{[^}]+\} is a /i.test(societySrc) &&
        societySrc.includes('export function formatSecretRevealLine('),
      'societyLegacy16.ts exports formatSecretRevealLine with zero broken "is a" secret grammar'
    );
    check(
      !worldModalSrc.includes('recovered from Stage-2 Mystery Vaults') &&
        !worldModalSrc.includes('`Stage-2 Vault: ${item.sourceNodeName}`') &&
        !livingWorldSrc.includes('resolve Stage-2 Mystery Vaults') &&
        worldModalSrc.includes('data-testid={`frontier-relic-provenance-${relic.id}`}'),
      'WorldModal.tsx & livingWorld.ts have zero stale Stage-2-only vault labels and render relic provenance cleanly'
    );

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 21 Track 3 Secret Reveal Grammar & Relic Vault Stage Alignment verified: formatSecretRevealLine eliminates broken "is a \\"<verb>\\"" across all SECRET_TRAITS, verb-phrase secrets & SecretKinds; live campfire reveal & gossip/leverage copy emit crisp 100% English with zero raw IDs; exact 100% stage parity between all 3 Mystery Chains and FRONTIER_RELIC_CATALOG / WorldModal (Stage-3 Archon Orbital Vault, Stage-2 Orbital Archive Spire, Stage-2 Cryo-Conservatory Vault); pure read-only getRelicLoreChronicle verified across fresh, legacy, recovered, and installed saves',
  };
}

export const runAllTests = runWave21LoreAndGrammarTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const res = runWave21LoreAndGrammarTests();
  console.log(`PASS wave21LoreAndGrammar (${res.assertions} assertions): ${res.detail}`);
}
