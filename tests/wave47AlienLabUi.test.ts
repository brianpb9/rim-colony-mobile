import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave47AlienLabViewModel,
  executeWave47AscendAndroidAction,
  executeWave47BuildAlienStructureAction,
  executeWave47ForgeAlienGearAction,
  executeWave47StartXenoDecodingAction,
  ResearchTradeModal,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_BLUEPRINT_IDS,
  ALIEN_DOMAINS,
  ALIEN_SALVAGE_IDS,
  createAlienTechAscensionState,
  rollRaidAlienSalvageDiscovery,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:xeno_core|phase_alloy|bio_circuit|zero_point_cell|weapons_armor|xeno_android|alien_transport|alien_civic|phase_lance_rifle|singularity_arc_cannon|plasma_edge_glaive|adaptive_phase_exo_armor|xeno_android_chassis|anti_grav_skimmer|phase_gate_teleporter|xeno_drive_gravship|holographic_dream_dome|zero_g_arena|empathic_resonance_spire|zero_point_generator|bio_alloy_wall|molecular_synth_kitchen|decoding_start|church_of_singularity|church_of_dawn|wilderness_pact|pawn_[a-z0-9_]+|col_[a-z0-9_]+)\b/i;

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

function stripHtmlToVisibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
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
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

type Wave47TestState = GameState & {
  livingExpansion?: {
    alienAscension?: unknown;
    ideoligion?: {
      colonyCreed?: string;
    };
    [key: string]: unknown;
  };
  wave46AlienAscension?: unknown;
};

function wrapCompactAlienSave(alien: AlienTechAscensionState): {
  v: number;
  d: number;
  p: Record<string, unknown>;
} {
  return {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: alien.day,
    p: JSON.parse(serializeAlienTechAscension(alien)) as Record<string, unknown>,
  };
}

function makeAlienLabColony(
  seed = 470301,
  opts?: {
    day?: number;
    colonyCreed?: string;
    withResearchLab?: boolean;
    withPower?: boolean;
    scientistIntellectual?: number;
  }
): Wave47TestState {
  const day = opts?.day ?? 14;
  const s = runWithClock({ rng: seed, sequence: 47, remainder: 0 }, () =>
    createInitialGameState(
      'Xeno Frontier',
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
  ) as Wave47TestState;

  s.day = day;
  s.hour = 11;
  s.gameTime = 6000;
  s.speed = 1;
  s.season = 'summer';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = 22.5 + i;
    p.y = 22.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.illness = null;
    p.mood = 76;
    p.skills.intellectual = i === 0 ? (opts?.scientistIntellectual ?? 11) : 6;
    p.skills.construction = 9;
  }

  for (const row of s.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }

  if (opts?.withPower !== false) {
    s.tiles[20][20].structure = {
      type: 'solar_panel',
      hp: STRUCTURES.solar_panel.maxHp,
      maxHp: STRUCTURES.solar_panel.maxHp,
    };
    s.tiles[20][21].structure = {
      type: 'battery',
      hp: STRUCTURES.battery.maxHp,
      maxHp: STRUCTURES.battery.maxHp,
    };
    s.batteryCharge = 420;
  }

  if (opts?.withResearchLab !== false) {
    s.tiles[21][20].structure = {
      type: 'research_bench',
      hp: STRUCTURES.research_bench.maxHp,
      maxHp: STRUCTURES.research_bench.maxHp,
    };
  }

  Object.assign(s.resources, {
    wood: 200,
    steel: 950,
    stone: 180,
    raw_food: 60,
    meal: 20,
    medicine: 14,
    silver: 1800,
    component: 80,
    chemfuel: 90,
  });

  if (opts?.colonyCreed) {
    s.livingExpansion = {
      ...(s.livingExpansion ?? {}),
      ideoligion: { colonyCreed: opts.colonyCreed },
    };
  }

  markGridDirty(s);
  return s;
}

function makeRichAlienState(seed = 470399, day = 14): AlienTechAscensionState {
  const alien = createAlienTechAscensionState(seed, day);
  // Deterministic raid vault discovery for provenance storytelling
  for (let i = 0; i < 8 && alien.provenance.length === 0; i += 1) {
    rollRaidAlienSalvageDiscovery(alien, {
      raidDay: day - 1,
      raidSucceeded: true,
      sourceFactionName: 'Iron Reaver Citadel',
      rivalTechTier: 'ancient',
      raidPowerScore: 240,
      raidIndex: i,
    });
  }
  alien.salvage.xeno_core = 6;
  alien.salvage.phase_alloy = 6;
  alien.salvage.bio_circuit = 6;
  alien.salvage.zero_point_cell = 6;
  return alien;
}

export function runWave47AlienLabUiTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assert(cond, msg);
    assertions += 1;
  };
  const checkEq = <T,>(actual: T, expected: T, msg: string) => {
    assertEqual(actual, expected, msg);
    assertions += 1;
  };

  console.log('Wave 47 Track 3 — Mobile Xeno-Decoding Lab, Alien Arsenal & Xeno-Android Ascension UI Tests');

  // =========================================================================
  // 1. Pure Zero-Mutation ViewModel across Compact, Full, Mirror & Sparse Saves
  // =========================================================================
  {
    const sCompact = makeAlienLabColony(470301, {
      day: 14,
      colonyCreed: 'church_of_singularity',
    });
    const alien = makeRichAlienState(470301, 14);
    alien.activeDecoding = {
      blueprintId: 'adaptive_phase_exo_armor',
      startedDay: 13,
      durationDays: 3,
      progressDays: 1.5,
      scientistName: sCompact.pawns[0].name,
      eurekaCount: 1,
      glitchCount: 0,
    };
    sCompact.livingExpansion = {
      ...(sCompact.livingExpansion ?? {}),
      alienAscension: wrapCompactAlienSave(alien),
    };

    const beforeCompact = JSON.stringify(sCompact);
    const vmCompact = buildWave47AlienLabViewModel(sCompact);
    const afterCompact = JSON.stringify(sCompact);

    checkEq(afterCompact, beforeCompact, 'buildWave47AlienLabViewModel performs ZERO mutations on compact live save');
    check(vmCompact.fromLiveExpansion, 'detects compact payload under livingExpansion.alienAscension');
    checkEq(vmCompact.salvageVault.length, 4, 'exposes all 4 Alien Salvage artifacts');
    checkEq(
      vmCompact.salvageVault.map((a) => a.label).join('|'),
      'Xeno-Core Shard|Phase-Alloy|Bio-Circuit Matrix|Zero-Point Cell',
      'displays exact 4 Alien Salvage Vault artifact labels'
    );
    check(
      vmCompact.salvageVault.every((a) => a.ordinaryMerchantBuyAllowed === false && a.count === 6),
      'all 4 salvage artifacts forbid ordinary merchant purchase and match vault count'
    );
    check(vmCompact.provenanceRecords.length >= 1, 'surfaces Offensive Raid Crash Journey provenance record');
    check(
      vmCompact.provenanceNotice.toLowerCase().includes('ordinary') &&
        vmCompact.provenanceNotice.toLowerCase().includes('raid'),
      'provenance notice explains artifacts come from raiding rivals, never ordinary merchants'
    );
    checkEq(vmCompact.domains.length, ALIEN_DOMAINS.length, 'exposes all 4 Alien Domains');
    checkEq(
      vmCompact.domains.map((d) => d.label).join('|'),
      'Alien Arsenal & Exo-Armor|Xeno-Android Ascension|Alien Transport|Alien Entertainment & Civic',
      'all 4 Alien Domain headings match specification'
    );
    const totalDomainBps = vmCompact.domains.reduce((sum, d) => sum + d.blueprints.length, 0);
    checkEq(totalDomainBps, ALIEN_BLUEPRINT_IDS.length, 'all 14 Alien Blueprints are represented across the 4 domains');
    check(vmCompact.activeDecoding !== null, 'active Xeno-Decoding progress is surfaced');
    checkEq(vmCompact.activeDecoding!.progressPct, 50, '1.5 / 3d reports exact 50% progress bar');
    checkEq(vmCompact.colonyIdeoligionStance, 'revered', 'Singularity Cult reports revered Ideoligion stance');

    // Full AlienTechAscensionState object + wave46AlienAscension mirror (zero mutation)
    const sMirror = makeAlienLabColony(470302, { day: 15 });
    sMirror.wave46AlienAscension = makeRichAlienState(470302, 15);
    const beforeMirror = JSON.stringify(sMirror);
    const vmMirror = buildWave47AlienLabViewModel(sMirror);
    checkEq(JSON.stringify(sMirror), beforeMirror, 'ZERO mutations when reading full payload from wave46AlienAscension');
    check(vmMirror.fromLiveExpansion && vmMirror.totalSalvageCount === 24, 'reads full AlienTechAscensionState via wave46AlienAscension mirror');

    // Sparse / early-day legacy save (zero mutation)
    const sparse = { day: 3 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const vmSparse = buildWave47AlienLabViewModel(sparse);
    checkEq(JSON.stringify(sparse), beforeSparse, 'ZERO mutations on sparse/legacy save');
    check(!vmSparse.fromLiveExpansion && !vmSparse.isEraUnlocked, 'Day 3 sparse save marks Alien era locked');
    checkEq(vmSparse.totalSalvageCount, 0, 'sparse save reports 0 salvage relics');
    check(
      vmSparse.domains.every((d) => d.blueprints.every((bp) => !bp.canDecode && !bp.canProduce)),
      'sparse Day 3 save disables all Decode/Forge/Build actions'
    );
  }

  // =========================================================================
  // 2. executeWave47StartXenoDecodingAction — Gates, Shortfalls & Atomic Debit
  // =========================================================================
  {
    // Early Day 6 gate rejection
    const early = makeAlienLabColony(470303, { day: 6 });
    early.livingExpansion = { alienAscension: wrapCompactAlienSave(makeRichAlienState(470303, 6)) };
    const earlySnap = JSON.stringify(early);
    const earlyRes = executeWave47StartXenoDecodingAction(early, 'phase_lance_rifle');
    check(!earlyRes.ok, 'rejects Xeno-Decoding before Day 10');
    checkEq(JSON.stringify(early), earlySnap, 'ZERO mutation on Day < 10 decoding rejection');

    // Missing Research Lab rejection
    const noLab = makeAlienLabColony(470304, { day: 14, withResearchLab: false });
    noLab.livingExpansion = { alienAscension: wrapCompactAlienSave(makeRichAlienState(470304, 14)) };
    const noLabSnap = JSON.stringify(noLab);
    const noLabRes = executeWave47StartXenoDecodingAction(noLab, 'phase_lance_rifle');
    check(!noLabRes.ok, 'rejects Xeno-Decoding without a Research Lab');
    checkEq(JSON.stringify(noLab), noLabSnap, 'ZERO mutation when Research Lab is missing');

    // Low scientist Intellectual rejection
    const lowInt = makeAlienLabColony(470305, { day: 14, scientistIntellectual: 4 });
    lowInt.livingExpansion = { alienAscension: wrapCompactAlienSave(makeRichAlienState(470305, 14)) };
    const lowIntSnap = JSON.stringify(lowInt);
    const lowIntRes = executeWave47StartXenoDecodingAction(lowInt, 'xeno_android_chassis');
    check(!lowIntRes.ok, 'rejects Xeno-Decoding when scientist Intellectual < required');
    checkEq(JSON.stringify(lowInt), lowIntSnap, 'ZERO mutation on scientist skill shortfall');

    // Shortfall rejection (insufficient Alien Salvage)
    const shortSalvage = makeAlienLabColony(470306, { day: 14 });
    const emptyAlien = createAlienTechAscensionState(470306, 14);
    shortSalvage.livingExpansion = { alienAscension: wrapCompactAlienSave(emptyAlien) };
    const shortSnap = JSON.stringify(shortSalvage);
    const shortRes = executeWave47StartXenoDecodingAction(shortSalvage, 'phase_lance_rifle');
    check(!shortRes.ok && Boolean(shortRes.missingSalvage?.phase_alloy), 'rejects decoding when Phase-Alloy is missing (zero freebies)');
    checkEq(JSON.stringify(shortSalvage), shortSnap, 'ZERO partial deduction on salvage shortfall');

    // Paid success + atomic deduction + concurrent busy lab lock
    const s = makeAlienLabColony(470307, { day: 14 });
    s.livingExpansion = { alienAscension: wrapCompactAlienSave(makeRichAlienState(470307, 14)) };
    const def = ALIEN_BLUEPRINT_CATALOG.phase_lance_rifle;
    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;
    const compBefore = s.resources.component;

    const okRes = executeWave47StartXenoDecodingAction(s, 'phase_lance_rifle');
    check(okRes.ok, `paid Start Xeno-Decoding succeeded: ${okRes.message}`);
    checkEq(s.resources.steel, steelBefore - (def.decodeMaterials.steel ?? 0), 'exact Steel deducted on decode start');
    checkEq(s.resources.silver, silverBefore - (def.decodeMaterials.silver ?? 0), 'exact Silver deducted on decode start');
    checkEq(s.resources.component, compBefore - (def.decodeMaterials.component ?? 0), 'exact Components deducted on decode start');

    const vmAfterStart = buildWave47AlienLabViewModel(s);
    check(
      vmAfterStart.activeDecoding !== null &&
        vmAfterStart.activeDecoding.blueprintId === 'phase_lance_rifle',
      'activeDecoding reflects Phase-Lance Rifle after paid start'
    );
    const phaseAlloyItem = vmAfterStart.salvageVault.find((a) => a.id === 'phase_alloy')!;
    checkEq(phaseAlloyItem.count, 5, 'exact 1 Phase-Alloy deducted atomically from vault');

    // Compact save budget strictly < 1.2 KB
    const saveBytes = new TextEncoder().encode(JSON.stringify(s.livingExpansion!.alienAscension)).length;
    check(saveBytes < 1200, `compact alienAscension save stays < 1.2 KB (got ${saveBytes}B)`);

    // Second concurrent decode blocked with zero mutation
    const busySnap = JSON.stringify(s);
    const busyRes = executeWave47StartXenoDecodingAction(s, 'zero_point_generator');
    check(!busyRes.ok, 'rejects concurrent second decoding while lab is busy');
    checkEq(JSON.stringify(s), busySnap, 'ZERO mutation when rejecting concurrent decode');
  }

  // =========================================================================
  // 3. executeWave47ForgeAlienGearAction — Lock Guard, Shortfall & Atomic Forge
  // =========================================================================
  {
    const s = makeAlienLabColony(470308, { day: 16 });
    const alien = makeRichAlienState(470308, 16);
    s.livingExpansion = { alienAscension: wrapCompactAlienSave(alien) };

    // Locked blueprint rejected
    const lockedSnap = JSON.stringify(s);
    const lockedRes = executeWave47ForgeAlienGearAction(s, 'phase_lance_rifle');
    check(!lockedRes.ok, 'rejects forging locked Phase-Lance Rifle');
    checkEq(JSON.stringify(s), lockedSnap, 'ZERO mutation on locked weapon forge rejection');

    // Unlock weapon & exo-armor, then test material shortfall
    alien.unlockedTechs.push('phase_lance_rifle', 'adaptive_phase_exo_armor');
    s.livingExpansion = { alienAscension: wrapCompactAlienSave(alien) };
    s.resources.steel = 10;
    const shortSnap = JSON.stringify(s);
    const shortForge = executeWave47ForgeAlienGearAction(s, 'phase_lance_rifle');
    check(!shortForge.ok && Boolean(shortForge.missingMaterials?.steel), 'rejects weapon forge when Steel is insufficient');
    checkEq(JSON.stringify(s), shortSnap, 'ZERO mutation on weapon forge material shortfall');

    // Restore Steel & forge Phase-Lance Rifle atomically
    s.resources.steel = 900;
    const def = ALIEN_BLUEPRINT_CATALOG.phase_lance_rifle;
    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;
    const compBefore = s.resources.component;

    const forgeRes = executeWave47ForgeAlienGearAction(s, 'phase_lance_rifle');
    check(forgeRes.ok && forgeRes.craftedCount === 1, `paid Forge Alien Gear succeeded: ${forgeRes.message}`);
    checkEq(s.resources.steel, steelBefore - (def.buildMaterials.steel ?? 0), 'forge deducted exact Steel');
    checkEq(s.resources.silver, silverBefore - (def.buildMaterials.silver ?? 0), 'forge deducted exact Silver');
    checkEq(s.resources.component, compBefore - (def.buildMaterials.component ?? 0), 'forge deducted exact Components');

    const vmAfterForge = buildWave47AlienLabViewModel(s);
    checkEq(vmAfterForge.civEra, 'alien', 'forging Alien weapon elevates civEra to alien');
    checkEq(vmAfterForge.modifiers.equipmentCount, 1, 'equipmentCount incremented to 1');
    checkEq(
      vmAfterForge.salvageVault.find((a) => a.id === 'xeno_core')!.count,
      5,
      'forge deducted exact 1 Xeno-Core Shard'
    );
    checkEq(
      vmAfterForge.salvageVault.find((a) => a.id === 'phase_alloy')!.count,
      5,
      'forge deducted exact 1 Phase-Alloy'
    );
  }

  // =========================================================================
  // 4. executeWave47AscendAndroidAction — Ideoligion Reactions & Zero Freebies
  // =========================================================================
  {
    const s = makeAlienLabColony(470309, {
      day: 18,
      colonyCreed: 'church_of_singularity',
    });
    const alien = makeRichAlienState(470309, 18);
    s.livingExpansion = {
      ...(s.livingExpansion ?? {}),
      alienAscension: wrapCompactAlienSave(alien),
    };

    const targetPawn = s.pawns[0];
    // Locked chassis rejected
    const lockedSnap = JSON.stringify(s);
    const lockedAscend = executeWave47AscendAndroidAction(s, targetPawn.id);
    check(!lockedAscend.ok, 'rejects Android Ascension before Xeno-Android Chassis is decoded');
    checkEq(JSON.stringify(s), lockedSnap, 'ZERO mutation on locked Android Ascension rejection');

    // Unlock chassis, test shortfall rejection
    alien.unlockedTechs.push('xeno_android_chassis');
    s.livingExpansion = {
      ...(s.livingExpansion ?? {}),
      alienAscension: wrapCompactAlienSave(alien),
    };
    s.resources.component = 2;
    const shortSnap = JSON.stringify(s);
    const shortAscend = executeWave47AscendAndroidAction(s, targetPawn.id);
    check(!shortAscend.ok && Boolean(shortAscend.missingMaterials?.component), 'rejects Android Ascension when Components short');
    checkEq(JSON.stringify(s), shortSnap, 'ZERO mutation on Android Ascension shortfall');

    // Restore Components & ascend under Machine/Singularity Cult -> revered (+14 morale)
    s.resources.component = 40;
    const def = ALIEN_BLUEPRINT_CATALOG.xeno_android_chassis;
    const steelBefore = s.resources.steel;
    const moodBefore = targetPawn.mood;
    targetPawn.bleeding = 5;

    const ascendRes = executeWave47AscendAndroidAction(s, targetPawn.id);
    check(ascendRes.ok && Boolean(ascendRes.android), `Machine Cult Xeno-Android Ascension succeeded: ${ascendRes.message}`);
    checkEq(ascendRes.ideoligionReaction?.stance, 'revered', 'Singularity Cult reveres Xeno-Android ascension');
    checkEq(s.resources.steel, steelBefore - (def.buildMaterials.steel ?? 0), 'ascension deducted exact 140 Steel');
    check(targetPawn.hasBionic === true && targetPawn.epithet === 'Xeno-Android', 'ascended pawn updated with bionic flag & Xeno-Android epithet');
    checkEq(targetPawn.bleeding, 0, 'ascended Xeno-Android bleeding cleared immediately');
    check(targetPawn.mood > moodBefore, 'Machine/Singularity Cult revered ascension boosts colonist morale');

    // Duplicate ascension rejected with zero mutation
    const dupSnap = JSON.stringify(s);
    const dupRes = executeWave47AscendAndroidAction(s, targetPawn.id);
    check(!dupRes.ok, 'rejects ascending an already-ascended Xeno-Android');
    checkEq(JSON.stringify(s), dupSnap, 'ZERO mutation on duplicate ascension rejection');

    // Switch colony creed to Hearth Faith (church_of_dawn) & ascend 2nd colonist -> debated (-8 morale)
    s.livingExpansion!.ideoligion = { colonyCreed: 'church_of_dawn' };
    const secondPawn = s.pawns[1];
    const moodBeforeDebate = secondPawn.mood;
    const debateRes = executeWave47AscendAndroidAction(s, secondPawn.id);
    check(debateRes.ok && debateRes.ideoligionReaction?.stance === 'debated', 'Hearth Faith sparks solemn debate on Android Ascension');
    check(secondPawn.mood < moodBeforeDebate, 'Hearth Faith debate lowers colonist morale accurately');

    const vmAndroids = buildWave47AlienLabViewModel(s);
    checkEq(vmAndroids.ascendedAndroids.length, 2, 'roster surfaces both ascended Xeno-Androids');
    checkEq(vmAndroids.colonyIdeoligionStance, 'debated', 'ViewModel reflects Hearth Faith debated stance');
  }

  // =========================================================================
  // 5. executeWave47BuildAlienStructureAction — Transport & Civic Marvels
  // =========================================================================
  {
    const s = makeAlienLabColony(470310, { day: 19 });
    const alien = makeRichAlienState(470310, 19);
    s.livingExpansion = { alienAscension: wrapCompactAlienSave(alien) };

    // Locked structure rejected
    const lockSnap = JSON.stringify(s);
    const lockBuild = executeWave47BuildAlienStructureAction(s, 'zero_point_generator');
    check(!lockBuild.ok, 'rejects building undecoded Zero-Point Generator');
    checkEq(JSON.stringify(s), lockSnap, 'ZERO mutation on locked structure rejection');

    // Unlock Anti-Grav Skimmer & Zero-Point Generator
    alien.unlockedTechs.push('anti_grav_skimmer', 'zero_point_generator');
    s.livingExpansion = { alienAscension: wrapCompactAlienSave(alien) };

    // Build Anti-Grav Skimmer (Transport domain)
    const skimDef = ALIEN_BLUEPRINT_CATALOG.anti_grav_skimmer;
    const steelBeforeSkim = s.resources.steel;
    const skimRes = executeWave47BuildAlienStructureAction(s, 'anti_grav_skimmer');
    check(skimRes.ok && skimRes.builtCount === 1, `built Anti-Grav Skimmer: ${skimRes.message}`);
    checkEq(s.resources.steel, steelBeforeSkim - (skimDef.buildMaterials.steel ?? 0), 'Anti-Grav Skimmer deducted exact Steel');

    // Build Zero-Point Generator (Civic domain, +5000W clean power)
    const genDef = ALIEN_BLUEPRINT_CATALOG.zero_point_generator;
    const silverBeforeGen = s.resources.silver;
    const genRes = executeWave47BuildAlienStructureAction(s, 'zero_point_generator');
    check(genRes.ok && genRes.builtCount === 1, `built Zero-Point Generator: ${genRes.message}`);
    checkEq(s.resources.silver, silverBeforeGen - (genDef.buildMaterials.silver ?? 0), 'Zero-Point Generator deducted exact Silver');

    const vmBuilt = buildWave47AlienLabViewModel(s);
    checkEq(vmBuilt.modifiers.cleanPowerWatts, 5000, 'Zero-Point Generator brings 5000W clean power online');
    checkEq(vmBuilt.modifiers.raidSpeedBonusPct, 22, 'Anti-Grav Skimmer grants +22% raid speed');
    checkEq(vmBuilt.modifiers.transportCount, 1, 'transportCount is 1');
    checkEq(vmBuilt.modifiers.civicCount, 1, 'civicCount is 1');
  }

  // =========================================================================
  // 6. SSR via react-dom/server.browser — Panel, Domains, Badges, 100% English & 0 snake_case
  // =========================================================================
  {
    const sSingularity = makeAlienLabColony(470311, {
      day: 17,
      colonyCreed: 'church_of_singularity',
    });
    const alien = makeRichAlienState(470311, 17);
    alien.unlockedTechs.push('phase_lance_rifle', 'xeno_android_chassis', 'zero_point_generator');
    alien.activeDecoding = {
      blueprintId: 'holographic_dream_dome',
      startedDay: 16,
      durationDays: 2,
      progressDays: 1.0,
      scientistName: sSingularity.pawns[0].name,
      eurekaCount: 1,
      glitchCount: 0,
    };
    sSingularity.livingExpansion = {
      ...(sSingularity.livingExpansion ?? {}),
      alienAscension: wrapCompactAlienSave(alien),
    };

    const htmlSingularity = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state: sSingularity,
        initialTab: 'research',
        onClose: () => {},
        onMutate: () => {},
      })
    );

    check(htmlSingularity.includes('data-testid="wave47-alien-lab-panel"'), 'SSR renders data-testid="wave47-alien-lab-panel" in Research tab');
    check(htmlSingularity.includes('data-testid="wave47-salvage-vault-card"'), 'SSR renders Alien Salvage Vault card');
    check(htmlSingularity.includes('data-testid="wave47-xeno-decoding-card"'), 'SSR renders Xeno-Decoding Lab card');
    check(htmlSingularity.includes('data-testid="wave47-android-roster-card"'), 'SSR renders Xeno-Android Ascension Roster card');
    check(htmlSingularity.includes('data-testid="wave47-active-decoding-bar"'), 'SSR renders active reverse-engineering progress bar');
    check(htmlSingularity.includes('data-testid="wave47-raid-provenance"'), 'SSR renders Offensive Raid provenance block');
    check(htmlSingularity.includes('data-testid="wave47-ideoligion-reaction-badge"'), 'SSR renders Ideoligion reaction badge');

    for (const label of ['Xeno-Core Shard', 'Phase-Alloy', 'Bio-Circuit Matrix', 'Zero-Point Cell']) {
      check(htmlSingularity.includes(label), `SSR renders artifact label "${label}"`);
    }
    for (const domainId of ALIEN_DOMAINS) {
      check(htmlSingularity.includes(`data-testid="wave47-domain-${domainId}"`), `SSR renders Alien Domain "${domainId}"`);
    }
    for (const bpId of ALIEN_BLUEPRINT_IDS) {
      check(htmlSingularity.includes(`data-testid="wave47-blueprint-${bpId}"`), `SSR renders blueprint "${bpId}"`);
    }
    check(
      htmlSingularity.includes('Revered') && htmlSingularity.includes('Machine/Singularity Cult'),
      'SSR renders Singularity Cult revered reaction badge'
    );
    check(
      htmlSingularity.includes('data-testid="wave47-forge-btn-phase_lance_rifle"') &&
        htmlSingularity.includes('data-testid="wave47-build-btn-zero_point_generator"') &&
        htmlSingularity.includes(`data-testid="wave47-ascend-btn-${sSingularity.pawns[0].id}"`),
      'SSR renders wired 1-tap Forge, Build, and Ascend buttons'
    );

    // Hearth Faith SSR renders debated badge
    const sHearth = makeAlienLabColony(470312, {
      day: 17,
      colonyCreed: 'church_of_dawn',
    });
    sHearth.livingExpansion = {
      ...(sHearth.livingExpansion ?? {}),
      alienAscension: wrapCompactAlienSave(alien),
    };
    const htmlHearth = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state: sHearth,
        initialTab: 'research',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    check(
      htmlHearth.includes('Debated') && htmlHearth.includes('Hearth Faith'),
      'SSR renders Hearth Faith debated Ideoligion reaction badge'
    );

    const visibleSingularity = stripHtmlToVisibleText(htmlSingularity);
    const visibleHearth = stripHtmlToVisibleText(htmlHearth);
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleSingularity), 'SSR Singularity view is 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleHearth), 'SSR Hearth Faith view is 100% English');
    const snakeSingularity = visibleSingularity.match(RAW_SNAKE_LEAK_RE);
    const snakeHearth = visibleHearth.match(RAW_SNAKE_LEAK_RE);
    check(!snakeSingularity, `SSR Singularity visible text has 0 raw snake_case leaks (found: ${snakeSingularity?.[0] ?? 'none'})`);
    check(!snakeHearth, `SSR Hearth visible text has 0 raw snake_case leaks (found: ${snakeHearth?.[0] ?? 'none'})`);
  }

  // =========================================================================
  // 7. Static Mobile UX (390x844 & 844x390), >=44px, disabled:text-slate-400 & Zero Bridge Import
  // =========================================================================
  {
    const modalPath = path.resolve(process.cwd(), 'src/components/ResearchTradeModal.tsx');
    const modalSource = fs.readFileSync(modalPath, 'utf8');

    check(
      !modalSource.includes('liveRuntimeBridge'),
      'ResearchTradeModal.tsx has ZERO reference to liveRuntimeBridge'
    );

    const wave47Start = modalSource.indexOf('export const Wave47AlienLabSection');
    check(wave47Start > 0, 'Wave47AlienLabSection exported in ResearchTradeModal.tsx');
    const wave47Source = modalSource.slice(wave47Start);

    check(!wave47Source.includes('Math.random('), 'Wave47AlienLabSection uses 0 Math.random()');
    check(
      wave47Source.includes('flex-col sm:flex-row'),
      'Wave47AlienLabSection headers use mobile-first flex-col sm:flex-row layout'
    );
    check(
      wave47Source.includes('min-w-0') && !/\bw-\[(?:3[4-9]\d|[4-9]\d\d|\d{4,})px\]/.test(wave47Source),
      'Wave47AlienLabSection enforces 0px horizontal overflow at 390x844 & 844x390'
    );

    const buttons = extractJsxButtonOpenTags(wave47Source);
    check(buttons.length >= 4, `Wave47AlienLabSection exposes >= 4 interactive buttons (got ${buttons.length})`);
    for (let i = 0; i < buttons.length; i += 1) {
      check(buttons[i].includes('min-h-[44px]'), `Wave 47 button #${i + 1} enforces min-h-[44px]`);
      check(
        buttons[i].includes('disabled:text-slate-400'),
        `Wave 47 button #${i + 1} enforces disabled:text-slate-400`
      );
    }

    // Suite 232 pgBlock guard still intact
    const pgStart = modalSource.indexOf('const PowerGridBreakdownCard');
    const pgEnd = modalSource.indexOf('function formatTimer', pgStart);
    check(pgStart > 0 && pgEnd > pgStart, 'PowerGridBreakdownCard precedes function formatTimer');
    checkEq(
      extractJsxButtonOpenTags(modalSource.slice(pgStart, pgEnd)).length,
      2,
      'Suite 232 pgBlock retains exact 2 buttons'
    );
  }

  const summary =
    `Wave 47 Track 3 Mobile Xeno-Decoding Lab, Alien Arsenal & Xeno-Android Ascension UI verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave47AlienLabViewModel (compact live, full, wave46AlienAscension mirror & sparse saves), ' +
    '4 paid zero-freebie UI action helpers (StartXenoDecoding, ForgeAlienGear, AscendAndroid, BuildAlienStructure) with strict gate/shortfall guards & compact <1.2 KB persistence, ' +
    'Alien Salvage Vault (4 raid-only artifacts + Crash Journey provenance), Xeno-Decoding Lab (progress bar + 4 domains / 14 blueprints), ' +
    'Xeno-Android Ascension Roster (Singularity Cult revered vs Hearth Faith debated badges), ' +
    'SSR via react-dom/server.browser, 390x844 & 844x390 safe flex-col sm:flex-row, >=44px tap targets, disabled:text-slate-400, 100% English, 0 raw snake_case & 0 liveRuntimeBridge imports.';

  console.log(`All Wave 47 Track 3 Alien Lab UI tests passed (${assertions} assertions)!`);
  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave47AlienLabUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave47AlienLabUi.test.ts')
) {
  const res = runWave47AlienLabUiTests();
  console.log(`PASS wave47AlienLabUi (${res.assertions} assertions): ${res.summary}`);
}
