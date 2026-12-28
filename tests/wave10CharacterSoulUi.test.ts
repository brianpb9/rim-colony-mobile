import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildColonistSoulSummary,
  buildInspectorMoodAndWhySummary,
} from '../src/components/ColonistInspector';
import { buildCharacterProfileSoulModel } from '../src/components/CharacterProfileModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  recordWeaponKillDeed,
  registerCraftedItem,
} from '../src/game/production/itemLineage';
import {
  PERSONALITY_AXES,
  forgeBondArchetype,
  getPersonalityVectors,
} from '../src/game/social/bonds';
import {
  applyPawnStress,
  getPawnPsychology,
  recordRingMemory,
  updatePawnFocus,
} from '../src/game/social/social';
import { recordWitnessedSecret } from '../src/game/social/societyLegacy16';
import type { GameState } from '../src/game/types';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeSoulUiTestState(seed = 202610): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const extra = generateStartingCrew('crashlanded', false);
  const state = createInitialGameState(
    'Emberwatch',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 7;
  state.hour = 14;
  state.gameTime = 600;
  state.crashPods = [];
  state.alerts = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;

  const baseCrew = state.pawns.filter((p) => p.faction === 'colony');
  const combined = [...baseCrew, extra[0], extra[1], extra[2]].slice(0, 6);
  const names = ['Mira', 'Bram', 'Dax', 'Sora', 'Talia', 'Kestrel'];

  state.pawns = combined.map((p, idx) => ({
    ...p,
    id: `w10_col_${idx + 1}`,
    name: names[idx],
    faction: 'colony',
    x: 20.5 + (idx % 3) * 1.5,
    y: 20.5 + Math.floor(idx / 3) * 1.5,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    drafted: false,
    food: 85,
    rest: 85,
    joy: 80,
    social: 80,
    comfort: 80,
    mood: 76,
    targetMood: 76,
    thoughts: [],
    memories: [],
    illness: null,
    mentalBreakUntil: 0,
    mentalBreakType: null,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    weapon: 'rifle',
    psych: undefined,
    owedLifeTo: undefined,
    bondedPetId: undefined,
    familyIds: undefined,
    secretTrait: undefined,
  }));

  state.relationships = {};
  Object.assign(state.resources, {
    wood: 180,
    steel: 140,
    stone: 90,
    meal: 18,
    raw_food: 20,
    medicine: 10,
    silver: 150,
  });

  markGridDirty(state);
  return state;
}

const INDONESIAN_UI_PATTERN =
  /\b(kembali|batal|tutup|lanjutkan|pilih|suasana|alasan|kelaparan|pengaturan|koloni|warga|bahaya|tidur|makan|bangun|simpan|muat|bantuan|perintah|tidak ada)\b/i;

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          i++;
          break;
        }
      }
      i++;
    }
    idx = i;
  }
  return tags;
}

export function runWave10CharacterSoulUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave10CharacterSoulUi failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. ColonistInspector: buildColonistSoulSummary purity & zero fake data
  // =========================================================================
  {
    const state = makeSoulUiTestState(1001);
    const [mira] = state.pawns;
    mira.trait = 'Kind';

    const calm = buildColonistSoulSummary(state, mira);
    check(calm.stress === 0 && calm.stressMax === 400, 'Calm colonist starts at 0/400 stress');
    check(calm.stressTier === 'Calm' && calm.stressLevel === 0, 'Zero stress resolves to Calm tier badge');
    check(calm.focus === 75, 'Default DF Focus is 75 before tick updates');
    check(calm.topVectors.length === 3, 'Inspector returns top 3 defining personality vectors');
    check(
      calm.topVectors[0].magnitude >= calm.topVectors[1].magnitude &&
        calm.topVectors[1].magnitude >= calm.topVectors[2].magnitude,
      'Top 3 personality vectors are sorted by descending defining magnitude'
    );
    check(
      calm.topVectors.some((v) => v.axis === 'compassion' && v.label === 'Compassionate' && v.value > 40),
      `Kind colonist surfaces Compassionate vector in top 3 (got ${calm.topVectors.map((v) => v.chipText).join(', ')})`
    );
    check(calm.equippedHeirloom === null, 'Zero fake heirloom data when no tracked weapon is held');
    check(calm.topBond === null, 'Zero fake Wildermyth bond when no bond exists');
    check(
      calm.secretsKnownCount === 0 && calm.hooksHeldCount === 0 && calm.hooksAgainstCount === 0,
      'Zero fake secrets or leverage hooks on clean colony'
    );
    check(mira.psych === undefined, 'buildColonistSoulSummary is pure and does not allocate pawn.psych');
    check(
      (state as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined,
      'buildColonistSoulSummary does not mutate state.societyLegacy16 when absent'
    );

    // Verify all 5 Stress tier badges across exact boundaries
    const psych = getPawnPsychology(mira);
    const tierCases: Array<[number, string, number]> = [
      [20, 'Calm', 0],
      [65, 'Tense', 0],
      [140, 'Coping Break', 1],
      [245, 'Crisis', 2],
      [340, 'Mutation', 3],
    ];
    for (const [stressVal, expectedTier, expectedLevel] of tierCases) {
      psych.stress = stressVal;
      const snap = buildColonistSoulSummary(state, mira);
      check(
        snap.stress === stressVal && snap.stressTier === expectedTier && snap.stressLevel === expectedLevel,
        `Stress ${stressVal}/400 maps to tier "${expectedTier}" & level ${expectedLevel} (got ${snap.stressTier}/${snap.stressLevel})`
      );
    }

    // Verify DF Focus responds to real unmet needs
    mira.comfort = 10;
    mira.joy = 12;
    mira.social = 18;
    mira.food = 35;
    mira.rest = 30;
    for (let h = 0; h < 6; h++) updatePawnFocus(mira, 1);
    const lowFocusSnap = buildColonistSoulSummary(state, mira);
    check(
      lowFocusSnap.focus < 40 && lowFocusSnap.focusWorkSpeedMult < 1,
      `Low DF Focus (${lowFocusSnap.focus}%) reflects real work speed penalty (${lowFocusSnap.focusWorkSpeedMult}x)`
    );
  }

  // =========================================================================
  // 2. ColonistInspector: Wildermyth Top Bond Chip & Living Heirloom Chip
  // =========================================================================
  {
    const state = makeSoulUiTestState(1002);
    const [mira, bram, dax] = state.pawns;
    mira.trait = 'Brave';
    bram.trait = 'Kind';
    dax.trait = 'Abrasive';

    // Forge Lovers with Bram and put Bram in danger nearby -> triggers Lover's Vengeance!
    forgeBondArchetype(state, mira, bram, 'lovers', 3);
    bram.x = mira.x + 1.2;
    bram.y = mira.y;
    bram.hp = 45; // < 72% triggers Lover's Vengeance!

    const loverSnap = buildColonistSoulSummary(state, mira);
    check(loverSnap.topBond !== null, 'Lover bond surfaces in Quick Inspector');
    check(
      loverSnap.topBond!.archetype === 'lovers' &&
        loverSnap.topBond!.otherName === 'Bram' &&
        loverSnap.topBond!.activeNow === true &&
        loverSnap.topBond!.chipText.includes('Lovers · Bram') &&
        loverSnap.topBond!.chipText.includes("Lover's Vengeance"),
      `Top bond chip shows Lovers · Bram (Lover's Vengeance) (got "${loverSnap.topBond?.chipText}")`
    );

    // Sworn Rival on Dax -> Watch This!
    forgeBondArchetype(state, dax, mira, 'sworn_rivals', 2);
    dax.x = mira.x + 1.5;
    dax.y = mira.y;
    const rivalSnap = buildColonistSoulSummary(state, dax);
    check(
      rivalSnap.topBond !== null &&
        rivalSnap.topBond.archetype === 'sworn_rivals' &&
        rivalSnap.topBond.isRival &&
        rivalSnap.topBond.chipText.includes('Sworn Rivals · Mira') &&
        rivalSnap.topBond.chipText.includes('Watch This!'),
      `Rival top bond chip shows Sworn Rivals · Mira (Watch This!) (got "${rivalSnap.topBond?.chipText}")`
    );

    // Living Heirloom weapon with 7-tier quality, Maker's Mark & kill deeds
    const rifle = registerCraftedItem(state, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Ashbreaker Rifle',
      makerId: bram.id,
      makerName: bram.name,
      craftedDay: 5,
      quality: 'masterwork',
      qualityTier: 'masterwork',
      makersMark: 'Bram Anvil',
      inspired: true,
      materialsUsed: { steel: 32, wood: 14 },
      components: [
        { slot: 'receiver', partId: 'milled_steel', label: 'Milled Steel Receiver' },
        { slot: 'barrel', partId: 'rifled_long', label: 'Rifled Long Barrel' },
      ],
      initialHolder: mira,
      craftedFor: mira,
    });
    recordWeaponKillDeed(state, rifle.id, mira, 'Iron Marauder', 6);
    recordWeaponKillDeed(state, rifle.id, mira, 'Raider Breacher', 7);

    const heirloomSnap = buildColonistSoulSummary(state, mira);
    check(heirloomSnap.equippedHeirloom !== null, 'Tracked weapon populates equippedHeirloom chip');
    check(
      heirloomSnap.equippedHeirloom!.name === 'Ashbreaker Rifle' &&
        heirloomSnap.equippedHeirloom!.qualityTier === 'masterwork' &&
        heirloomSnap.equippedHeirloom!.qualityLabel === 'Masterwork' &&
        heirloomSnap.equippedHeirloom!.makersMark === 'Bram Anvil' &&
        heirloomSnap.equippedHeirloom!.killCount === 2 &&
        heirloomSnap.equippedHeirloom!.inspired === true,
      'Heirloom chip exposes 7-tier Masterwork badge, Maker Mark, inspired star, and 2 kills'
    );

    // Existing buildInspectorMoodAndWhySummary remains fully operational
    const moodWhy = buildInspectorMoodAndWhySummary(state, mira);
    check(moodWhy.bonds.length >= 1, 'Existing buildInspectorMoodAndWhySummary still reports observable bonds');
  }

  // =========================================================================
  // 3. CharacterProfileModal: Mind & Memories (8 Vectors, Stress 0..400, DF 8+8 Ring)
  // =========================================================================
  {
    const state = makeSoulUiTestState(1003);
    const [mira, bram, dax] = state.pawns;
    mira.trait = 'Kind';

    // Drive real stress transitions: Coping Break (100) -> Crisis (200) -> Trait Mutation (300)
    const r100 = applyPawnStress(state, mira, 110, 'Forced ration austerity');
    check(r100.thresholdTriggered === 'coping_break', 'Stress 100 triggers coping break');
    applyPawnStress(state, mira, 140, 'Siege exhaustion');
    mira.mentalBreakType = null;
    const r300 = applyPawnStress(state, mira, 110, 'Betrayal at the south gate', {
      sourceActorId: dax.id,
    });
    check(r300.thresholdTriggered === 'trait_mutation', 'Stress 300 triggers trait mutation');

    // Add categorized short-term & core memories (including repeated trauma consolidation)
    recordRingMemory(state, mira, {
      category: 'rescue',
      subjectKey: `rescue:${bram.id}`,
      intensity: 88,
      valence: 75,
      summary: 'Pulled Bram back from the burning palisade on Day 6.',
      otherId: bram.id,
      otherName: bram.name,
      forceCore: true,
    });
    recordRingMemory(state, mira, {
      category: 'feast',
      subjectKey: 'feast:autumn',
      intensity: 34,
      valence: 40,
      summary: 'Shared spiced hearth stew with the crew.',
    });
    recordRingMemory(state, mira, {
      category: 'feast',
      subjectKey: 'feast:autumn',
      intensity: 38,
      valence: 45,
      summary: 'Shared warm stew again by the hearth.',
    });

    const profile = buildCharacterProfileSoulModel(state, mira);
    check(
      profile.mind.vectors.length === 8,
      `Mind & Memories exposes all 8 CK3 personality vectors (got ${profile.mind.vectors.length})`
    );
    const realVecs = getPersonalityVectors(mira);
    for (const bar of profile.mind.vectors) {
      check(
        bar.value === realVecs[bar.axis] && bar.value >= -100 && bar.value <= 100,
        `Vector ${bar.axis} matches real getPersonalityVectors value (${bar.value})`
      );
      if (bar.value >= 0) {
        check(
          bar.barLeftPct === 50 && Math.abs(bar.barWidthPct - bar.value / 2) < 0.01,
          `Positive vector ${bar.axis} bar starts at 50% center`
        );
      } else {
        check(
          Math.abs(bar.barLeftPct + bar.barWidthPct - 50) < 0.01,
          `Negative vector ${bar.axis} bar anchors cleanly into 50% center`
        );
      }
    }
    const compBar = profile.mind.vectors.find((v) => v.axis === 'compassion');
    check(
      Boolean(compBar && compBar.shift !== 0),
      `Lived vector shift from trait mutation is exposed on compassion bar (shift=${compBar?.shift})`
    );
    check(
      profile.mind.thresholds.join('/') === '100/200/300/400',
      'Mind stress meter exposes all 4 CK3 thresholds (100/200/300/400)'
    );
    check(
      profile.mind.copingTraits.length >= 1 && profile.mind.mutatedTraits.includes('Hardened'),
      'Mind stress card exposes coping traits and stress-forged Hardened mutation'
    );
    check(
      profile.mind.coreMemories.length >= 2 &&
        profile.mind.coreMemories.every((m) => m.isCore) &&
        profile.mind.coreMemories.some((m) => m.summary.includes('burning palisade')),
      `Permanent Core Memories ring splits out real core memories (${profile.mind.coreMemories.length})`
    );
    check(
      profile.mind.shortTermMemories.length >= 1 &&
        profile.mind.shortTermMemories.every((m) => !m.isCore) &&
        profile.mind.shortTermMemories.some((m) => m.category === 'feast' && m.count === 2),
      'Short-Term Memories ring preserves categorized consolidation count (x2)'
    );
  }

  // =========================================================================
  // 4. CharacterProfileModal: Social (All 5 Wildermyth Archetypes + Secrets & Hooks)
  // =========================================================================
  {
    const state = makeSoulUiTestState(1004);
    const [mira, bram, dax, sora, talia, kestrel] = state.pawns;
    // Place all peers within combat/work bond radius around Mira
    for (const peer of [bram, dax, sora, talia, kestrel]) {
      peer.x = mira.x + 1.5;
      peer.y = mira.y + 0.5;
    }

    forgeBondArchetype(state, mira, bram, 'lovers', 4);
    bram.hp = 50; // Lover in danger -> triggers Lover's Vengeance
    forgeBondArchetype(state, mira, dax, 'sworn_rivals', 3);
    forgeBondArchetype(state, mira, sora, 'blood_siblings', 3);
    forgeBondArchetype(state, mira, talia, 'mentor_protege', 2);
    forgeBondArchetype(state, mira, kestrel, 'friends', 2);

    // Witnessed Secrets + Weak & Strong Hooks (both held BY Mira and AGAINST Mira)
    const strongSec = recordWitnessedSecret(state, {
      subjectId: dax.id,
      kind: 'embezzlement',
      summary: 'Skimmed 30 silver from the caravan ledger at midnight.',
      severity: 78,
      witnessIds: [mira.id],
    });
    const weakSec = recordWitnessedSecret(state, {
      subjectId: mira.id,
      kind: 'forged_ledger',
      summary: 'Altered ration counts to feed an injured prisoner.',
      severity: 45,
      witnessIds: [sora.id],
    });
    check(strongSec.ok && strongSec.hooks.length === 1, 'Severe witnessed secret creates Strong hook');
    check(weakSec.ok && weakSec.hooks.length === 1, 'Moderate witnessed secret creates Weak hook');

    const profile = buildCharacterProfileSoulModel(state, mira);
    const foundArchetypes = new Set(profile.social.bondCards.map((c) => c.archetype));
    for (const arch of ['lovers', 'blood_siblings', 'sworn_rivals', 'mentor_protege', 'friends'] as const) {
      check(
        foundArchetypes.has(arch),
        `Social tab surfaces Wildermyth bond archetype "${arch}"`
      );
    }
    check(
      profile.social.combatModifiers.damageMultiplier > 1.1 &&
        profile.social.combatModifiers.critBurstBonus > 0 &&
        profile.social.combatModifiers.defenseCoverBonus > 0 &&
        profile.social.combatModifiers.stressResistanceBonus > 0 &&
        profile.social.combatModifiers.refusalRisk > 0,
      'Social tab surfaces live aggregate Combat Bond Modifiers (Lover Vengeance, Rival Crit/Refusal, Cover, Steady Instruction)'
    );
    check(
      profile.social.workModifiers.qualityShiftChance > 0 &&
        profile.social.workModifiers.triggers.some((t) => t.effectName === 'Guided Craft'),
      'Social tab surfaces live Work Bond Modifiers (Mentor Guided Craft & synergy)'
    );

    const loverCard = profile.social.bondCards.find((c) => c.archetype === 'lovers');
    check(
      Boolean(loverCard && loverCard.isActiveNearby && loverCard.combatPayoffSummary.includes("Lover's Vengeance")),
      'Lover bond card shows active Lover Vengeance combat payoff'
    );
    const rivalCard = profile.social.bondCards.find((c) => c.archetype === 'sworn_rivals');
    check(
      Boolean(rivalCard && rivalCard.isRival && rivalCard.combatPayoffSummary.includes('Watch This!')),
      'Sworn Rivals bond card shows active Watch This! payoff & rival friction'
    );

    // Secrets & Leverage Hooks verification
    check(
      profile.social.secrets.length === 2 &&
        profile.social.secrets.some((s) => s.role === 'witness' && s.subjectId === dax.id && s.kindLabel === 'Embezzlement') &&
        profile.social.secrets.some((s) => s.role === 'subject' && s.subjectId === mira.id && s.kindLabel === 'Forged Ledger'),
      'Social tab surfaces both witnessed secrets and secrets about the colonist'
    );
    check(
      profile.social.hooksHeld.length === 1 &&
        profile.social.hooksHeld[0].strength === 'strong' &&
        profile.social.hooksHeld[0].counterpartId === dax.id &&
        profile.social.hooksHeld[0].usesRemaining === 3,
      'Social tab exposes Strong Hook held by Mira on Dax (3 uses remaining)'
    );
    check(
      profile.social.hooksAgainst.length === 1 &&
        profile.social.hooksAgainst[0].strength === 'weak' &&
        profile.social.hooksAgainst[0].counterpartId === sora.id &&
        profile.social.hooksAgainst[0].usesRemaining === 1,
      'Social tab exposes Weak Hook held against Mira by Sora (1 use remaining)'
    );
  }

  // =========================================================================
  // 5. CharacterProfileModal: Equipment Tab Living Heirloom Provenance Card
  // =========================================================================
  {
    const state = makeSoulUiTestState(1005);
    const [mira, bram] = state.pawns;
    forgeBondArchetype(state, mira, bram, 'blood_siblings', 3);

    const blade = registerCraftedItem(state, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Hearthguard Carbine',
      makerId: bram.id,
      makerName: bram.name,
      craftedDay: 4,
      quality: 'masterwork',
      qualityTier: 'legendary',
      makersMark: 'Bram Star-Forge',
      inspired: true,
      materialOrigin: 'North Quarry Steel',
      materialsUsed: { steel: 36, wood: 12 },
      components: [
        { slot: 'receiver', partId: 'reinforced_steel', label: 'Reinforced Steel Receiver' },
        { slot: 'sight', partId: 'brass_aperture', label: 'Brass Aperture Sight' },
        { slot: 'stock', partId: 'birch_carved', label: 'Carved Birch Stock' },
      ],
      initialHolder: mira,
      craftedFor: mira,
    });
    recordWeaponKillDeed(state, blade.id, mira, 'Ash Marauder Chief', 6);
    recordWeaponKillDeed(state, blade.id, mira, 'Raider Sapper', 7);

    const profile = buildCharacterProfileSoulModel(state, mira);
    check(profile.equipment.heirlooms.length === 1, 'Equipment tab lists equipped tracked heirloom');
    const card = profile.equipment.heirlooms[0];
    check(
      card.name === 'Hearthguard Carbine' &&
        card.qualityTier === 'legendary' &&
        card.qualityLabel === 'Legendary' &&
        card.makersMark === 'Bram Star-Forge' &&
        card.craftedDay === 4 &&
        card.materialOrigin === 'North Quarry Steel',
      'Heirloom card exposes weapon name, 7-tier Legendary badge, Maker Mark, craft day & origin'
    );
    check(
      card.killCount === 2 &&
        card.killDeeds.length === 2 &&
        card.killDeeds.some((d) => d.summary.includes('Ash Marauder Chief')),
      'Heirloom card exposes kill count and detailed kill deeds chronicle'
    );
    check(
      card.components.length === 3 &&
        card.components.some((c) => c.label === 'Brass Aperture Sight'),
      'Heirloom card exposes all 3 modular components'
    );
    check(
      Boolean(card.bondSummary && card.bondSummary.includes('crafted Hearthguard Carbine')),
      'Heirloom card exposes crafted gift bond summary'
    );
    check(
      Boolean(profile.equipment.kinMasterworkBonus && profile.equipment.kinMasterworkBonus.bonus === 4),
      'Equipment tab surfaces +4 Kin Masterwork mood bonus'
    );
  }

  // =========================================================================
  // 6. Static Audits: English-Only, >=44px Touch Targets, Lazy Chunk Isolation
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const inspectorSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ColonistInspector.tsx'), 'utf8');
    const profileSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'), 'utf8');

    // English-only audit (comments stripped)
    const cleanInspector = inspectorSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanProfile = profileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!INDONESIAN_UI_PATTERN.test(cleanInspector), 'ColonistInspector.tsx is 100% English-only');
    check(!INDONESIAN_UI_PATTERN.test(cleanProfile), 'CharacterProfileModal.tsx is 100% English-only');

    // Every <button> in ColonistInspector & CharacterProfileModal enforces >= 44px touch targets
    const inspectorButtons = extractJsxButtonOpenTags(inspectorSrc);
    check(inspectorButtons.length >= 15, `ColonistInspector renders >= 15 interactive buttons (${inspectorButtons.length})`);
    for (let i = 0; i < inspectorButtons.length; i++) {
      const has44px = /min-h-\[(4[4-9]|[5-9]\d)px\]|min-h-(11|12|14)\b/.test(inspectorButtons[i]);
      check(has44px, `ColonistInspector button #${i + 1} has >= 44px touch target`);
    }

    const profileButtons = extractJsxButtonOpenTags(profileSrc);
    check(profileButtons.length >= 25, `CharacterProfileModal renders >= 25 interactive buttons (${profileButtons.length})`);
    for (let i = 0; i < profileButtons.length; i++) {
      const has44px = /min-h-\[(4[4-9]|[5-9]\d)px\]|min-h-(11|12|14)\b/.test(profileButtons[i]);
      check(has44px, `CharacterProfileModal button #${i + 1} has >= 44px touch target`);
    }

    // Verify zero runtime cross-imports between the two lazy-split chunks
    const inspectorHasRuntimeProfileImport = /^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/CharacterProfileModal['"]/m.test(inspectorSrc);
    const profileHasRuntimeInspectorImport = /^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/ColonistInspector['"]/m.test(profileSrc);
    check(
      !inspectorHasRuntimeProfileImport && !profileHasRuntimeInspectorImport,
      'ColonistInspector and CharacterProfileModal stay independently lazy-chunked with zero runtime cross-import'
    );

    // Verify all key Character Soul JSX landmarks exist in source
    for (const marker of [
      'data-testid="inspector-soul-stress-focus"',
      'data-testid="inspector-personality-vectors"',
      'data-testid="inspector-top-bond-chip"',
      'data-testid="inspector-heirloom-chip"',
    ]) {
      check(inspectorSrc.includes(marker), `ColonistInspector.tsx renders ${marker}`);
    }

    for (const marker of [
      'Mind & Memories',
      'data-testid="profile-stress-focus-card"',
      'data-testid="profile-stress-thresholds"',
      '100 · Coping',
      '200 · Crisis',
      '300 · Mutation',
      '400 · Collapse',
      'data-testid="profile-personality-vectors"',
      'data-testid="profile-memory-ring"',
      'data-testid="profile-core-memories"',
      'data-testid="profile-short-term-memories"',
      'data-testid="profile-wildermyth-bonds"',
      'data-testid="profile-secrets-hooks"',
      'data-testid="profile-heirloom-card"',
      'data-testid="profile-heirloom-components"',
      'data-testid="profile-heirloom-deeds"',
    ]) {
      check(profileSrc.includes(marker), `CharacterProfileModal.tsx renders ${marker}`);
    }
  }

  return {
    assertions,
    detail:
      'ColonistInspector buildColonistSoulSummary (CK3 Stress 0..400, DF Focus, Top 3 Vectors, Wildermyth Bond & Living Heirloom chips) + CharacterProfileModal (8-Vector Bidirectional Bars, 100/200/300/400 Stress Thresholds, DF 8+8 Core/Short-Term Ring, Wildermyth Bond Payoffs, Secrets/Hooks, Heirloom Provenance Card) + English/Touch-Target/Lazy-Chunk Audits',
  };
}
