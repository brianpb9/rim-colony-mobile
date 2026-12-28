import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  adjustDailyWageAction,
  adjustDomesticPriceAction,
  assignIdeoligionSpecialistAction,
  buildCivilizationDepthUiViewModel,
  CivicDynastyTab,
  consultMatriarchProphecyAction,
  craftImplantAction,
  donateToMatriarchAction,
  evaluateImplantInstallEligibility,
  holdIdeoligionRitualAction,
  installImplantSurgeryAction,
  MATRIARCH_DONATION_SILVER,
  revokeIdeoligionSpecialistAction,
  selectColonyCreedAction,
  type ColonyBionicsRuntimeState,
} from '../src/components/CivicDynastyTab';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { captureDownedRaider } from '../src/game/social/everydayBonds16';
import {
  createIdeoligionFaithState,
  MATRIARCH_PROPHECY_MIN_STANDING,
  PROPHECY_MAX_LEAD_DAYS,
  PROPHECY_MIN_LEAD_DAYS,
  type IdeoligionFaithState,
} from '../src/game/systems/ideoligionFaith';
import {
  createInitialDomesticEconomyState,
  MAX_DAILY_WAGE,
  MIN_DAILY_WAGE,
  recordCommodityExportSale,
  type DomesticEconomyState,
} from '../src/game/systems/livingJobsMarket';
import {
  applyLimbLoss,
  assignMandatoryBedRest,
  createInitialMedicalRecoveryState,
  createNaturalImplants,
  IMPLANT_CATALOG,
} from '../src/game/systems/prostheticsBionics';
import type { DeepTechId } from '../src/game/systems/deepTechTree';
import type { FactionId, GameState, Pawn } from '../src/game/types';
import { runWave20CultureHearingsUiTests } from './wave20CultureHearingsUi.test';
import { runWave26RanchCaptiveUiTests } from './wave26RanchCaptiveUi.test';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:church_of_dawn|wilderness_pact|iron_vanguard|church_of_singularity|archon_logic_creed|moral_guide|production_specialist|shooting_specialist|research_specialist|dawn_sermon|data_communion|harvest_blessing|frontier_pox|crop_blight|fleshwolf_pack|drifter_migrant_wave|peg_leg|wooden_hand|steel_prosthetic_leg|steel_prosthetic_arm|bionic_leg|bionic_arm|bionic_eye|neural_ai_chip|wood_prosthetics|steel_prosthetics|bionic_surgery|neural_ai_chips|left_leg|right_leg|left_arm|right_arm|work_slowdown|escape_attempt|armed_rebellion)\b|\[histfig\]|\(\s*(?:alive|dead)\s*\)|\b(?:pawn|raider|w30_col)[_-][a-z0-9_-]+\b/i;

type DepthAugmentedState = GameState & {
  ideoligionFaith?: IdeoligionFaithState;
  domesticEconomy?: DomesticEconomyState;
  colonyBionics?: ColonyBionicsRuntimeState;
  deepTechUnlocked?: DeepTechId[];
};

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

function makeCleanColony(seed = 300901, colonistCount = 5): DepthAugmentedState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnspire Bastion',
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
  ) as DepthAugmentedState;

  state.day = 8;
  state.hour = 11;
  state.gameTime = 960;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, colonistCount);

  while (state.pawns.length < colonistCount) {
    const used = new Set(state.pawns.map((p) => p.name));
    state.pawns.push(createColonist(16 + state.pawns.length, 16, state.pawns.length, 'pistol', used));
  }

  const cleanNames = [
    'Elena Ward',
    'Marcus Vance',
    'Sora Patel',
    'Taro Finch',
    'Nora Hale',
    'Dax Mercer',
    'Kira Thorne',
    'Bram Holt',
    'Iris Cole',
    'Juno Park',
    'Owen Frost',
    'Mila Reed',
    'Caleb Stone',
    'Zara Brooks',
  ];

  state.pawns.forEach((p, idx) => {
    p.id = `w30_col_${idx + 1}`;
    p.name = cleanNames[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 24 + idx;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.skills = {
      shooting: idx === 1 ? 11 : 4 + (idx % 5),
      melee: 5 + (idx % 4),
      construction: idx === 2 ? 12 : 5 + (idx % 5),
      mining: 4 + (idx % 6),
      growing: idx === 3 ? 11 : 4 + (idx % 5),
      cooking: 5 + (idx % 5),
      medical: idx === 0 ? 14 : 3 + (idx % 4),
      intellectual: idx === 0 ? 12 : idx === 4 ? 10 : 4 + (idx % 5),
    };
  });

  Object.assign(state.resources, {
    wood: 140,
    steel: 220,
    stone: 90,
    raw_food: 50,
    meal: 30,
    medicine: 14,
    silver: 320,
    component: 18,
  });

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
    }
  }
  // Place a hospital bed and altar-compatible table for surgery & ritual realism
  state.tiles[10][10].structure = {
    type: 'med_bed',
    hp: STRUCTURES.med_bed.maxHp,
    maxHp: STRUCTURES.med_bed.maxHp,
  };
  state.tiles[10][12].structure = {
    type: 'table',
    hp: STRUCTURES.table.maxHp,
    maxHp: STRUCTURES.table.maxHp,
  };
  markGridDirty(state);
  return state;
}

function spawnDownedRaider(
  state: GameState,
  id: string,
  name: string,
  factionId: FactionId
): Pawn {
  const template = structuredClone(state.pawns[0]);
  const raider: Pawn = {
    ...template,
    id,
    name,
    faction: 'raider',
    factionId,
    x: 14.5,
    y: 14.5,
    dead: false,
    downed: true,
    fleeing: false,
    hp: 30,
    bleeding: 0.3,
    awayOnExpeditionId: undefined,
  };
  state.pawns.push(raider);
  return raider;
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function runWave30SocietyFaithUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave30SocietyFaithUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation buildCivilizationDepthUiViewModel (Fresh, Sparse, Legacy, Populated)
  // =========================================================================
  {
    const fresh = makeCleanColony(300901, 5);
    const snapBefore = JSON.stringify(fresh);
    const vm = buildCivilizationDepthUiViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(snapBefore === snapAfter, 'buildCivilizationDepthUiViewModel never mutates fresh GameState');
    check(
      fresh.ideoligionFaith === undefined &&
        fresh.domesticEconomy === undefined &&
        fresh.colonyBionics === undefined,
      'Pure builder never allocates ideoligionFaith, domesticEconomy, or colonyBionics on fresh saves'
    );
    check(
      vm.faith.colonyCreedId === 'church_of_dawn' &&
        vm.faith.creeds.length === 5 &&
        vm.faith.specialists.length === 4 &&
        vm.faith.rituals.length === 3 &&
        vm.faith.matriarch.prophecyQualified &&
        vm.faith.matriarch.standing > MATRIARCH_PROPHECY_MIN_STANDING,
      'Fresh save defaults cleanly to Church of Dawn with 5 creeds, 4 specialist roles, 3 rituals, and qualified Matriarch standing'
    );
    check(
      vm.jobsAndMarket.livingAdultsCount === 5 &&
        vm.jobsAndMarket.assignedAdultsCount === 5 &&
        vm.jobsAndMarket.unassignedAdultsCount === 0 &&
        vm.jobsAndMarket.coveragePct === 100 &&
        vm.jobsAndMarket.domesticGoods.length === 4 &&
        vm.jobsAndMarket.commodityCaps.length === 8,
      'Fresh save assigns 5/5 living adults with 0 jobless adults, 4 domestic goods, and 8 commodity caps'
    );
    check(
      vm.clinic.implants.length === 8 &&
        vm.clinic.patients.length === 5 &&
        vm.clinic.hospitalBedCount === 1 &&
        vm.clinic.implants.every((imp) => !imp.canCraft && Boolean(imp.craftDisabledReason)),
      'Fresh save lists all 8 3-tier implants and properly tech-locks crafting before research'
    );

    // Verify ZERO raw snake_case leaks across fresh VM visible text
    const freshTexts = [
      vm.faith.colonyCreedName,
      vm.faith.colonyCreedTierLabel,
      vm.faith.summary,
      vm.faith.matriarch.statusLabel,
      ...vm.faith.creeds.flatMap((c) => [c.name, c.tierLabel, c.summary, ...c.memeLabels]),
      ...vm.faith.specialists.flatMap((sp) => [sp.shortLabel, sp.creedTitle, sp.disabledReason ?? '']),
      ...vm.faith.rituals.flatMap((r) => [r.name, r.description, r.disabledReason ?? '']),
      ...vm.jobsAndMarket.professions.flatMap((p) => [p.colonistName, p.title, p.reason]),
      vm.jobsAndMarket.captiveLabor.summary,
      ...vm.clinic.patients.flatMap((pt) => [pt.name, pt.summary, pt.bedRestReason]),
      ...vm.clinic.implants.flatMap((i) => [i.name, i.tierLabel, i.costLabel, i.craftDisabledReason ?? '', i.installDisabledReason ?? '']),
    ].join(' | ');
    check(!RAW_SNAKE_LEAK_RE.test(freshTexts), 'Fresh VM leaks ZERO raw snake_case or internal IDs');

    // Sparse / minimal legacy save safety
    const sparse = { colonyName: 'Legacy Camp', day: 1 } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildCivilizationDepthUiViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.faith.creeds.length === 5 &&
        !sparseVm.faith.matriarch.canDonate &&
        sparseVm.jobsAndMarket.unassignedAdultsCount === 0 &&
        sparseVm.clinic.implants.length === 8 &&
        sparseVm.clinic.implants.every((i) => !i.canCraft && !i.canInstallOnDefaultPatient),
      'Sparse legacy save builds cleanly with zero mutation and properly disabled buttons'
    );

    // Populated save with active prophecy, missing limb, mandatory bed rest, oversupplied market & raw debug tags -> zero mutation!
    const populated = makeCleanColony(300902, 4);
    populated.pawns[0].name = '[Histfig] Elena Ward (alive)';
    const popFaith = createIdeoligionFaithState('church_of_singularity', {
      foundedDay: 2,
      colonistIds: populated.pawns.map((p) => p.id),
    });
    popFaith.matriarch.standing = 5;
    popFaith.matriarch.activeProphecy = {
      id: 'proph_frontier_pox_8_123',
      kind: 'frontier_pox',
      title: 'Frontier Pox Outbreak',
      warningIssuedDay: 8,
      impactDay: 14,
      daysUntilImpact: 6,
      prepared: false,
      resolved: false,
    };
    populated.ideoligionFaith = popFaith;

    const popEcon = createInitialDomesticEconomyState(320, 10);
    recordCommodityExportSale(popEcon, 'steel', 90);
    populated.domesticEconomy = popEcon;

    const crippledImplants = applyLimbLoss(createNaturalImplants(), 'left_leg');
    const bedRestRec = assignMandatoryBedRest(
      createInitialMedicalRecoveryState(),
      2.2,
      'Combat trauma (left_leg)',
      { currentDay: 8 }
    );
    populated.colonyBionics = {
      version: 1,
      colonists: {
        [populated.pawns[0].id]: {
          implants: crippledImplants,
          recovery: bedRestRec,
        },
      },
      implantStock: { peg_leg: 1 },
      surgeryCount: 0,
    };

    const popSnapBefore = JSON.stringify(populated);
    const popVm = buildCivilizationDepthUiViewModel(populated);
    const popSnapAfter = JSON.stringify(populated);

    check(
      popSnapBefore === popSnapAfter,
      'buildCivilizationDepthUiViewModel NEVER mutates populated save (including activeProphecy!)'
    );
    check(
      popFaith.matriarch.activeProphecy.resolved === false &&
        popVm.faith.matriarch.activeProphecy !== null &&
        popVm.faith.matriarch.activeProphecy.leadDays === 6 &&
        popVm.faith.matriarch.activeProphecy.daysUntilImpact === 6,
      'Active 6-day disaster prophecy surfaces accurately without mutating resolved flag'
    );
    const steelCap = popVm.jobsAndMarket.commodityCaps.find((c) => c.commodity === 'steel')!;
    check(
      steelCap.oversupplied && steelCap.exportMultiplierPct === 38 && steelCap.saturationPct === 70,
      `Oversupplied Steel cap reflects 70% saturation and 38% export multiplier (got ${steelCap.saturationPct}% / ${steelCap.exportMultiplierPct}%)`
    );
    const elenaClinic = popVm.clinic.patients.find((p) => p.pawnId === populated.pawns[0].id)!;
    check(
      elenaClinic.name === 'Elena Ward' &&
        elenaClinic.onBedRest &&
        elenaClinic.bedRestDaysRemaining === 2.2 &&
        elenaClinic.hasMissingLimb &&
        elenaClinic.missingLimbLabels.includes('Left Leg') &&
        !RAW_SNAKE_LEAK_RE.test(elenaClinic.bedRestReason) &&
        !RAW_SNAKE_LEAK_RE.test(elenaClinic.name),
      `Populated clinic patient sanitizes [Histfig]/(alive)/left_leg cleanly and reports 2.2d bed rest + missing Left Leg`
    );
  }

  // =========================================================================
  // 2. Creed Switch to church_of_singularity, Specialists, Rituals & Real Matriarch Tithe / Prophecies
  // =========================================================================
  {
    const state = makeCleanColony(300903, 5);
    const switchRes = selectColonyCreedAction(state, 'church_of_singularity');
    check(
      switchRes.ok &&
        switchRes.colonyCreed === 'church_of_singularity' &&
        switchRes.creedName === 'Church of the Singularity',
      'selectColonyCreedAction switches colony creed to Church of the Singularity AI Machine Cult'
    );

    const cultVm = buildCivilizationDepthUiViewModel(state);
    check(
      cultVm.faith.colonyCreedId === 'church_of_singularity' &&
        cultVm.faith.colonyCreedTierLabel === 'AI Machine Cult' &&
        cultVm.faith.modifiers.researchPct >= 122 &&
        cultVm.faith.modifiers.bionicMoodBonus === 10,
      `Singularity AI Cult exposes +22% research (${cultVm.faith.modifiers.researchPct}%) and +10 bionic mood`
    );

    // Duplicate switch rejected
    check(
      !selectColonyCreedAction(state, 'church_of_singularity').ok,
      'Selecting the already-active creed is cleanly rejected'
    );

    // Appoint & Revoke Moral Guide (Data-Chaplain) and Research Specialist (Singularity Conduit)
    const guideRes = assignIdeoligionSpecialistAction(state, 'moral_guide');
    check(
      guideRes.ok && guideRes.title === 'Data-Chaplain',
      `Appointed Moral Guide with Singularity title "${guideRes.title}"`
    );
    const researchRes = assignIdeoligionSpecialistAction(state, 'research_specialist');
    check(
      researchRes.ok && researchRes.title === 'Singularity Conduit',
      `Appointed Research Specialist with Singularity title "${researchRes.title}"`
    );
    const withSpecsVm = buildCivilizationDepthUiViewModel(state);
    check(
      withSpecsVm.faith.specialists.find((r) => r.roleId === 'moral_guide')?.holderName !== null &&
        withSpecsVm.faith.modifiers.researchPct > cultVm.faith.modifiers.researchPct,
      'Active Singularity Conduit increases effective colony research multiplier'
    );
    check(revokeIdeoligionSpecialistAction(state, 'research_specialist').ok, 'Revoking specialist role succeeds');

    // Hold Data-Communion ritual -> cooldown enforced + 0 free resources
    const resourcesBeforeRitual = JSON.stringify(state.resources);
    const ritualRes = holdIdeoligionRitualAction(state, 'data_communion');
    check(
      ritualRes.ok &&
        ritualRes.freeResourcesGranted === 0 &&
        JSON.stringify(state.resources) === resourcesBeforeRitual &&
        (ritualRes.cooldownDays ?? 0) >= 3 &&
        (ritualRes.cooldownDays ?? 0) <= 5,
      `Data-Communion ritual succeeded (${ritualRes.quality}) with 0 free resources and ${ritualRes.cooldownDays}d cooldown`
    );
    const ritualRetry = holdIdeoligionRitualAction(state, 'data_communion');
    check(!ritualRetry.ok, 'Immediate repeat of Data-Communion is blocked by strict cooldown');
    const afterRitualVm = buildCivilizationDepthUiViewModel(state);
    check(
      afterRitualVm.faith.activeRitualBuff !== null &&
        !afterRitualVm.faith.rituals.find((r) => r.id === 'data_communion')!.canHold,
      'Active ritual buff displays and Data-Communion button disables during cooldown'
    );

    // Matriarch real Silver donation (20 Silver debit) & insufficient silver guard
    const silverBefore = state.resources.silver;
    const standingBefore = buildCivilizationDepthUiViewModel(state).faith.matriarch.standing;
    const donateRes = donateToMatriarchAction(state, MATRIARCH_DONATION_SILVER);
    check(
      donateRes.ok &&
        donateRes.silverSpent === 20 &&
        state.resources.silver === silverBefore - 20 &&
        donateRes.newStanding > standingBefore &&
        donateRes.standingDelta === donateRes.newStanding - standingBefore,
      `Matriarch donation strictly debited 20 Silver (${silverBefore} -> ${state.resources.silver}) and raised standing (${standingBefore} -> ${donateRes.newStanding})`
    );

    const savedSilver = state.resources.silver;
    state.resources.silver = 12; // Less than 20 Silver
    const lowSilverVm = buildCivilizationDepthUiViewModel(state);
    check(
      !lowSilverVm.faith.matriarch.canDonate && Boolean(lowSilverVm.faith.matriarch.donateDisabledReason),
      'Donate 20 Silver button disables cleanly when colony has < 20 Silver'
    );
    const failedDonate = donateToMatriarchAction(state, 20);
    check(
      !failedDonate.ok && failedDonate.silverSpent === 0 && state.resources.silver === 12,
      'Insufficient Silver strictly rejects Matriarch donation with zero drift'
    );
    state.resources.silver = savedSilver;

    // Matriarch heresy (<= -25) -> blind strike, then tithing above -25 -> 5–8 day prophecy!
    state.ideoligionFaith!.matriarch.standing = -30;
    const heresyVm = buildCivilizationDepthUiViewModel(state);
    check(
      !heresyVm.faith.matriarch.prophecyQualified && heresyVm.faith.matriarch.statusLabel.includes('Heresy'),
      'Standing -30 (<= -25) clearly marks Heresy / Blind Strikes status'
    );
    const blindConsult = consultMatriarchProphecyAction(state, 'crop_blight');
    check(!blindConsult.ok && blindConsult.blindStrike && !blindConsult.earlyWarning, 'Standing <= -25 yields blind strike without prophecy');

    // Tithe twice (2 x 20 = 40 Silver -> +10 standing -> -20 > -25)
    check(donateToMatriarchAction(state, 20).ok, 'First recovery tithe (-20 Silver)');
    check(donateToMatriarchAction(state, 20).ok, 'Second recovery tithe (-20 Silver)');
    check(
      state.ideoligionFaith!.matriarch.standing > MATRIARCH_PROPHECY_MIN_STANDING,
      `Recovered standing (${state.ideoligionFaith!.matriarch.standing}) is now > -25`
    );
    const omenConsult = consultMatriarchProphecyAction(state, 'fleshwolf_pack');
    check(
      omenConsult.ok &&
        omenConsult.earlyWarning &&
        omenConsult.prophecy !== null &&
        omenConsult.prophecy.daysUntilImpact >= PROPHECY_MIN_LEAD_DAYS &&
        omenConsult.prophecy.daysUntilImpact <= PROPHECY_MAX_LEAD_DAYS,
      `Standing > -25 issues authentic ${omenConsult.prophecy?.daysUntilImpact}-day (5–8d) Disaster Prophecy`
    );
  }

  // =========================================================================
  // 3. 14 Living Professions (Zero Jobless Adults), Wage / Price Controls, Speculation & Captive Guard Ratio
  // =========================================================================
  {
    const largeColony = makeCleanColony(300904, 14);
    const largeVm = buildCivilizationDepthUiViewModel(largeColony);
    check(
      largeVm.jobsAndMarket.livingAdultsCount === 14 &&
        largeVm.jobsAndMarket.assignedAdultsCount === 14 &&
        largeVm.jobsAndMarket.unassignedAdultsCount === 0 &&
        largeVm.jobsAndMarket.coveragePct === 100 &&
        largeVm.jobsAndMarket.distinctProfessionsCount >= 10,
      `14-colonist settlement achieves 14/14 employed (0 jobless adults) across ${largeVm.jobsAndMarket.distinctProfessionsCount} distinct professions`
    );

    // Daily Wage - / + controls & priced-out risk warning
    const wageUp = adjustDailyWageAction(largeColony, 3);
    check(wageUp.ok && wageUp.dailyWageSilver === 13, `Wage increased from 10 to ${wageUp.dailyWageSilver} Ag/day`);
    const wageDrop = adjustDailyWageAction(largeColony, -8); // -> 5 Ag (< 8 Ag meal price)
    check(
      wageDrop.ok && wageDrop.dailyWageSilver === 5 && wageDrop.pricedOutRisk && Boolean(wageDrop.warning),
      'Dropping daily wage below Meal price triggers priced-out risk warning'
    );
    const wageClampMin = adjustDailyWageAction(largeColony, -50);
    check(
      wageClampMin.dailyWageSilver === MIN_DAILY_WAGE,
      `Daily wage strictly clamps at MIN_DAILY_WAGE (${MIN_DAILY_WAGE} Ag)`
    );
    const wageClampMax = adjustDailyWageAction(largeColony, 100);
    check(
      wageClampMax.dailyWageSilver === MAX_DAILY_WAGE,
      `Daily wage strictly clamps at MAX_DAILY_WAGE (${MAX_DAILY_WAGE} Ag)`
    );

    // Domestic Meal & Ale price controls -> External Speculation Warning when < 60% of external base
    const mealDrop = adjustDomesticPriceAction(largeColony, 'meal', -4); // 8 -> 4 Ag (36% of 11 Ag external base)
    check(
      mealDrop.ok && mealDrop.newPrice === 4 && mealDrop.speculationRisk && Boolean(mealDrop.warning),
      'Dropping domestic Meal price below 60% of regional base triggers External Speculation Warning'
    );
    const aleUp = adjustDomesticPriceAction(largeColony, 'ale', 2); // 7 -> 9 Ag
    check(aleUp.ok && aleUp.newPrice === 9 && !aleUp.speculationRisk, 'Raising domestic Ale price updates cleanly');

    const specVm = buildCivilizationDepthUiViewModel(largeColony);
    check(
      Boolean(specVm.jobsAndMarket.speculationWarning) &&
        specVm.jobsAndMarket.underpricedGoodLabels.some((lbl) => lbl.startsWith('Meals')),
      'View model surfaces live External Speculation Warning banner for underpriced Meals'
    );

    // Captive Extended-Shift Guard Ratio readout with real detained raiders (2 colonists vs 7 captives -> 2/3 guards, under-guarded!)
    const smallColony = makeCleanColony(300905, 2);
    const factionId: FactionId = smallColony.factions?.[0]?.id ?? 'iron_traders';
    for (let i = 1; i <= 7; i++) {
      const r = spawnDownedRaider(smallColony, `raider_labor_${i}`, `Captive ${i}`, factionId);
      check(captureDownedRaider(smallColony, r.id).ok, `Detained captive #${i}`);
    }
    const capLaborVm = buildCivilizationDepthUiViewModel(smallColony);
    check(
      capLaborVm.jobsAndMarket.captiveLabor.captivesCount === 7 &&
        capLaborVm.jobsAndMarket.captiveLabor.requiredGuardsCount === 3 &&
        capLaborVm.jobsAndMarket.captiveLabor.activeGuardsCount <= 2 &&
        capLaborVm.jobsAndMarket.captiveLabor.extraOutputPct === 25 &&
        capLaborVm.jobsAndMarket.captiveLabor.underGuarded &&
        capLaborVm.jobsAndMarket.captiveLabor.revoltRiskPct >= 35,
      `7 captives with 2 colonists are under-guarded (${capLaborVm.jobsAndMarket.captiveLabor.activeGuardsCount}/${capLaborVm.jobsAndMarket.captiveLabor.requiredGuardsCount}, revolt risk ${capLaborVm.jobsAndMarket.captiveLabor.revoltRiskPct}%)`
    );
  }

  // =========================================================================
  // 4. Real Paid 3-Tier Peg Leg / Steel Prosthetic / Bionic / Neural AI Crafting & Surgery
  // =========================================================================
  {
    const state = makeCleanColony(300906, 4);
    const patient = state.pawns[0];
    // Give patient a missing left leg to test Peg Leg -> Bionic Leg surgical progression
    state.colonyBionics = {
      version: 1,
      colonists: {
        [patient.id]: {
          implants: applyLimbLoss(createNaturalImplants(), 'left_leg'),
          recovery: createInitialMedicalRecoveryState(),
        },
      },
      implantStock: {},
      surgeryCount: 0,
    };

    // Tech-locked crafting rejects with zero resource loss
    const woodBeforeLocked = state.resources.wood;
    const lockedPeg = craftImplantAction(state, 'peg_leg');
    check(
      !lockedPeg.ok &&
        state.resources.wood === woodBeforeLocked &&
        !RAW_SNAKE_LEAK_RE.test(lockedPeg.message),
      `Tech-locked Wooden Peg Leg rejected with 0 Wood spent and clean message: "${lockedPeg.message}"`
    );

    // Unlock Tier 1 (Wood Prosthetics via herbalism bridge), Tier 2 (Steel Prosthetics), Tier 3 (Bionic Surgery + Neural AI Chips)
    state.research.unlocked.herbalism = true;
    state.deepTechUnlocked = ['wood_prosthetics', 'steel_prosthetics', 'bionic_surgery', 'neural_ai_chips'];

    // Craft Tier 1: Wooden Peg Leg (-8 Wood)
    const woodBeforePeg = state.resources.wood;
    const pegCraft = craftImplantAction(state, 'peg_leg');
    check(
      pegCraft.ok &&
        pegCraft.stockCount === 1 &&
        state.resources.wood === woodBeforePeg - (IMPLANT_CATALOG.peg_leg.craftCost.wood ?? 8),
      `Crafted Wooden Peg Leg strictly consuming 8 Wood (${woodBeforePeg} -> ${state.resources.wood})`
    );

    // Insufficient Wood atomic guard
    const savedWood = state.resources.wood;
    state.resources.wood = 4;
    const poorPeg = craftImplantAction(state, 'peg_leg');
    check(!poorPeg.ok && state.resources.wood === 4, 'Insufficient Wood rejects Wooden Peg Leg with zero freebies');
    state.resources.wood = savedWood;

    // Craft Tier 2: Steel Prosthetic Arm (-25 Steel, -2 Components)
    const steelBeforeT2 = state.resources.steel;
    const compBeforeT2 = state.resources.component ?? 0;
    const steelArmCraft = craftImplantAction(state, 'steel_prosthetic_arm');
    check(
      steelArmCraft.ok &&
        state.resources.steel === steelBeforeT2 - 25 &&
        state.resources.component === compBeforeT2 - 2,
      'Crafted Steel Prosthetic Arm strictly consuming 25 Steel and 2 Components'
    );

    // Craft Tier 3: Bionic Leg (-45 Steel, -4 Components, -40 Silver) & Neural AI Chip (-30 Steel, -5 Components, -80 Silver)
    const steelBeforeBionic = state.resources.steel;
    const compBeforeBionic = state.resources.component ?? 0;
    const silverBeforeBionic = state.resources.silver;
    const bionicLegCraft = craftImplantAction(state, 'bionic_leg');
    check(
      bionicLegCraft.ok &&
        bionicLegCraft.stockCount === 1 &&
        state.resources.steel === steelBeforeBionic - 45 &&
        state.resources.component === compBeforeBionic - 4 &&
        state.resources.silver === silverBeforeBionic - 40,
      'Crafted Bionic Leg (125%) strictly consuming 45 Steel, 4 Components, and 40 Silver'
    );

    const neuralCraft = craftImplantAction(state, 'neural_ai_chip');
    check(
      neuralCraft.ok && neuralCraft.stockCount === 1,
      'Crafted Neural AI Chip (+30% Research) consuming real Steel, Components, and Silver'
    );

    // Install Bionic Leg onto crippled patient -> consumes 1 stocked Bionic Leg + 1 Medicine + assigns mandatory post-op bed rest!
    const eligBefore = evaluateImplantInstallEligibility(state, patient.id, 'bionic_leg');
    check(
      eligBefore.canInstall && eligBefore.successChancePct >= 80,
      `Bionic Leg surgery eligible with lead surgeon + hospital bed (${eligBefore.successChancePct}% chance)`
    );

    // Zero Medicine guard
    const savedMed = state.resources.medicine;
    state.resources.medicine = 0;
    const noMedSurg = installImplantSurgeryAction(state, patient.id, 'bionic_leg');
    check(
      !noMedSurg.ok &&
        !noMedSurg.attempted &&
        (state.colonyBionics.implantStock.bionic_leg ?? 0) === 1,
      '0 Medicine blocks surgery without consuming stocked Bionic Leg'
    );
    state.resources.medicine = savedMed;

    const medBeforeSurg = state.resources.medicine;
    const surgRes = installImplantSurgeryAction(state, patient.id, 'bionic_leg');
    check(
      surgRes.attempted &&
        state.resources.medicine === medBeforeSurg - 1 &&
        (state.colonyBionics.implantStock.bionic_leg ?? 0) === 0 &&
        surgRes.postOpBedRestDays > 0 &&
        state.colonyBionics.colonists[patient.id].recovery.bedRestDaysRemaining > 0,
      `Bionic Leg surgery consumed exact 1 Bionic Leg + 1 Medicine and assigned ${surgRes.postOpBedRestDays}d mandatory post-op bed rest`
    );

    const postSurgVm = buildCivilizationDepthUiViewModel(state);
    const updatedPatient = postSurgVm.clinic.patients.find((p) => p.pawnId === patient.id)!;
    check(
      updatedPatient.onBedRest && updatedPatient.bedRestDaysRemaining > 0,
      'Post-op patient immediately surfaces on Mandatory Bed Rest in Bionics Clinic VM'
    );
    if (surgRes.succeeded) {
      check(
        patient.hasBionic === true && updatedPatient.movePct === 113 && updatedPatient.hasBionic,
        `Succeeded Bionic Leg installation boosted Move to 113% (125% left + 100% right) and set pawn.hasBionic=true`
      );
    }

    // Campaign ended guard across all Wave 30 actions
    state.gameOver = true;
    check(!selectColonyCreedAction(state, 'iron_vanguard').ok, 'gameOver blocks selectColonyCreedAction');
    check(!donateToMatriarchAction(state, 20).ok, 'gameOver blocks donateToMatriarchAction');
    check(!adjustDailyWageAction(state, 1).ok, 'gameOver blocks adjustDailyWageAction');
    check(!adjustDomesticPriceAction(state, 'meal', 1).ok, 'gameOver blocks adjustDomesticPriceAction');
    check(!craftImplantAction(state, 'peg_leg').ok, 'gameOver blocks craftImplantAction');
    check(!installImplantSurgeryAction(state, patient.id, 'peg_leg').ok, 'gameOver blocks installImplantSurgeryAction');
  }

  // =========================================================================
  // 5. SSR Render Guard, Static UI Audit (>=44px, disabled:text-slate-400, 390px, 100% English, 0 non-deterministic RNG)
  // =========================================================================
  {
    const renderState = makeCleanColony(300907, 5);
    selectColonyCreedAction(renderState, 'church_of_singularity');
    consultMatriarchProphecyAction(renderState, 'frontier_pox');
    adjustDomesticPriceAction(renderState, 'meal', -4);
    const html = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: renderState }));

    for (const expectedTestId of [
      'data-testid="ideoligion-faith-card"',
      'data-testid="matriarch-prophecy-banner"',
      'data-testid="matriarch-active-prophecy"',
      'data-testid="matriarch-donate-20-btn"',
      'data-testid="living-jobs-market-card"',
      'data-testid="living-professions-roster"',
      'data-testid="market-wage-dec-btn"',
      'data-testid="market-wage-inc-btn"',
      'data-testid="market-speculation-warning"',
      'data-testid="market-cap-bars"',
      'data-testid="captive-labor-guard-readout"',
      'data-testid="bionics-clinic-card"',
      'data-testid="bionics-patients-roster"',
      'data-testid="bionics-implant-grid"',
      'data-testid="craft-implant-btn-peg_leg"',
      'data-testid="craft-implant-btn-bionic_leg"',
      'data-testid="craft-implant-btn-neural_ai_chip"',
    ]) {
      check(html.includes(expectedTestId), `SSR CivicDynastyTab renders ${expectedTestId}`);
    }

    const visibleText = stripHtmlTags(html);
    check(!RAW_SNAKE_LEAK_RE.test(visibleText), 'SSR rendered visible text contains ZERO raw snake_case or internal IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), 'SSR rendered visible text is 100% English');

    const root = resolveProjectRoot();
    const civicSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CivicDynastyTab.tsx'), 'utf8');
    const thisTestSrc = fs.readFileSync(path.join(root, 'tests', 'wave30SocietyFaithUi.test.ts'), 'utf8');

    const faithIdx = civicSrc.indexOf('data-testid="ideoligion-faith-card"');
    const marketIdx = civicSrc.indexOf('data-testid="living-jobs-market-card"');
    const clinicIdx = civicSrc.indexOf('data-testid="bionics-clinic-card"');
    const innIdx = civicSrc.indexOf('{showInn && <FrontierInnSection');
    check(
      faithIdx > 0 && marketIdx > faithIdx && clinicIdx > marketIdx && innIdx > clinicIdx,
      'All 3 Civilization Depth cards render in crisp order above existing Frontier Inn / Ranch / Captive sections'
    );

    const faithBlock = civicSrc.slice(faithIdx, marketIdx);
    const marketBlock = civicSrc.slice(marketIdx, clinicIdx);
    const clinicBlock = civicSrc.slice(clinicIdx, innIdx);

    for (const [name, block] of [
      ['ideoligion-faith-card', faithBlock],
      ['living-jobs-market-card', marketBlock],
      ['bionics-clinic-card', clinicBlock],
    ] as const) {
      check(
        block.includes('disabled:text-slate-400') &&
          block.includes('disabled:border-slate-700/80') &&
          block.includes('grid-cols-1 sm:grid-cols-2'),
        `${name} enforces accessible disabled:text-slate-400 contrast and 390px-safe responsive layout`
      );
    }

    check(civicSrc.includes('overflow-x-hidden'), 'CivicDynastyTab root preserves overflow-x-hidden for 390px fit');

    // Audit EVERY <button> in CivicDynastyTab.tsx for >= 44px touch targets
    const buttons = extractJsxButtonOpenTags(civicSrc);
    check(buttons.length >= 30, `Button audit scanned ${buttons.length} buttons across CivicDynastyTab.tsx`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `CivicDynastyTab.tsx button #${i + 1} enforces >= 44px touch target`
      );
    }

    // Zero non-deterministic RNG and 100% English in CivicDynastyTab.tsx & this test
    const strippedCivic = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const mathRandomToken = ['Math', 'random'].join('.');
    check(!civicSrc.includes(mathRandomToken), 'CivicDynastyTab.tsx contains 0 non-deterministic RNG calls');
    check(!thisTestSrc.includes(mathRandomToken), 'wave30SocietyFaithUi.test.ts contains 0 non-deterministic RNG calls');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(strippedCivic), 'CivicDynastyTab.tsx passes 100% English guard');
  }

  // =========================================================================
  // 6. Zero Regressions on Wave 26 Ranch/Captive UI & Wave 20 Culture/Hearings UI
  // =========================================================================
  {
    const w26 = runWave26RanchCaptiveUiTests();
    const w20 = runWave20CultureHearingsUiTests();
    check(w26.assertions >= 60, `Zero regression: wave26RanchCaptiveUi passed (${w26.assertions} assertions)`);
    check(w20.assertions >= 60, `Zero regression: wave20CultureHearingsUi passed (${w20.assertions} assertions)`);
  }

  const summary =
    `Wave 30 Society Faith/AI Ideoligion, 14 Living Professions & Norland Market, and 3-Tier Bionics Clinic UI verified (${assertions} assertions): ` +
    'pure zero-mutation buildCivilizationDepthUiViewModel (fresh/sparse/legacy/populated), Church of the Singularity AI Cult + Specialists + 3-5d Rituals + Matriarch > -25 5-8d Prophecies & real 20 Silver tithe, ' +
    '14/14 employed (0 jobless adults) + Wage/Price controls + External Speculation warning + Market Cap bars + Captive Guard Ratio, ' +
    '3-tier paid Peg Leg / Steel / Bionic (125%) / Neural AI Chip crafting & surgery with mandatory post-op bed rest, SSR zero-leak render, >=44px targets, disabled:text-slate-400, 390px fit, 100% English, 0 non-deterministic RNG, and 0 regressions on Wave 20 & Wave 26 UI suites.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave30SocietyFaithUiTests;
