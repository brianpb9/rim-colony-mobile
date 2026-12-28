import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adoptTraditionAction,
  buildCultureTraditionsUiViewModel,
  buildPublicHearingsUiViewModel,
  conveneHearingAction,
  PUBLIC_HEARING_CALM_EMPTY_STATE,
  PUBLIC_HEARING_RULINGS,
} from '../src/components/CivicDynastyTab';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  adjustPatronSilver,
  getCivicPolitics16State,
  getPatronSilver,
  MAX_HEARING_HISTORY,
  openPrivateEnterprise,
  produceEnterpriseStock,
  PUBLIC_HEARING_COOLDOWN_DAYS,
  restockEnterpriseFromSurplus,
  serveEnterprisePatron,
} from '../src/game/social/civicPolitics16';
import { adjustRelation, applyPawnStress, getPawnPsychology } from '../src/game/social/social';
import {
  COLONY_TRADITION_IDS,
  MAX_COLONY_TRADITIONS,
  originateOpinionClaim,
  type ColonyTraditionId,
} from '../src/game/social/societyLegacy16';
import type { GameState, StructureType } from '../src/game/types';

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
      fs.existsSync(path.join(dir, 'src', 'App.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeCleanColony(seed = 20022026): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Hearthstead',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 5;
  state.hour = 12;
  state.gameTime = 900;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.pendingRaidNegotiation = null;
  state.raidsDefeated = 0;
  if (state.stats) state.stats.raidersDefeated = 0;
  state.relationships = {};
  state.pawns = state.pawns.filter((p) => p.faction === 'colony' && !p.isPet);

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  while (state.pawns.length < 4) {
    const used = new Set(state.pawns.map((p) => p.name));
    const extra = createColonist(20 + state.pawns.length, 20, state.pawns.length, 'pistol', used);
    state.pawns.push(extra);
  }

  const names = ['Lina Vance', 'Dax Mercer', 'Sora Patel', 'Taro Finch'];
  state.pawns.forEach((p, idx) => {
    p.id = `w20_col_${idx + 1}`;
    p.name = names[idx] ?? p.name;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 27 + idx;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.mood = 76;
    p.joy = 70;
    p.social = 70;
    p.food = 88;
    p.rest = 88;
    p.memories = [];
    p.thoughts = [];
    p.psych = undefined;
    p.skills.cooking = idx === 0 ? 10 : 6;
  });

  Object.assign(state.resources, {
    wood: 140,
    steel: 80,
    stone: 60,
    raw_food: 60,
    meal: 35,
    medicine: 10,
    silver: 100,
  });

  markGridDirty(state);
  return state;
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].terrain = 'grass';
  state.tiles[y][x].natural = 'none';
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  state.tiles[y][x].blueprint = null;
  state.tiles[y][x].fire = 0;
  markGridDirty(state);
}

function computeTotalSystemSilver(state: GameState): number {
  const store = getCivicPolitics16State(state);
  const treasury = Math.floor(state.resources.silver ?? 0);
  let patronTotal = 0;
  for (const p of state.pawns) {
    if (p.faction === 'colony' && !p.dead) {
      patronTotal += getPatronSilver(state, p.id);
    }
  }
  let enterpriseTotal = 0;
  for (const ent of store.enterprises) {
    enterpriseTotal += ent.privateSilver;
  }
  return treasury + patronTotal + enterpriseTotal;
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

const RAW_INTERNAL_TOKENS = [
  'frontier_hospitality',
  'iron_guild_oath',
  'hearth_storytellers',
  'vigilant_militia',
  'forgive_and_reconcile',
  'fine_and_restitution',
  'public_censure',
  'debt_dispute',
  'rumor_dispute',
  'camp_tension',
  'tavern_bar',
  'hearth_cafe',
  'w20_col_',
  'hear_',
  '[Histfig]',
  '(alive)',
  '(dead)',
];

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

function assertNoRawTokens(text: string, context: string): void {
  for (const token of RAW_INTERNAL_TOKENS) {
    if (text.includes(token)) {
      throw new Error(`wave20CultureHearingsUi: raw token "${token}" leaked in ${context}: "${text}"`);
    }
  }
}

export function runWave20CultureHearingsUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave20CultureHearingsUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Models & Sparse / Legacy Save Safety
  // =========================================================================
  {
    const fresh = makeCleanColony(200201);
    const snapBefore = JSON.stringify(fresh);

    const tradVm = buildCultureTraditionsUiViewModel(fresh);
    const hearVm = buildPublicHearingsUiViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(
      snapBefore === snapAfter,
      'buildCultureTraditionsUiViewModel and buildPublicHearingsUiViewModel never mutate fresh GameState'
    );
    const raw = fresh as GameState & { societyLegacy16?: unknown; civicPolitics16?: unknown };
    check(
      raw.societyLegacy16 === undefined && raw.civicPolitics16 === undefined,
      'Pure builders never allocate societyLegacy16 or civicPolitics16 on fresh saves'
    );

    check(
      tradVm.activeCount === 0 &&
        tradVm.maxTraditions === MAX_COLONY_TRADITIONS &&
        tradVm.adoptedSummary === '0/2 Adopted' &&
        !tradVm.slotsFull,
      'Fresh colony traditions VM starts at 0/2 Adopted'
    );
    check(
      tradVm.traditions.length === 4 &&
        tradVm.traditions.map((t) => t.label).join('|') ===
          'Frontier Hospitality|Iron Guild Oath|Hearth Storytellers|Vigilant Militia',
      'All 4 Colony Cultural Traditions surfaced in canonical order with crisp English labels'
    );
    for (const t of tradVm.traditions) {
      check(
        !t.adopted &&
          !t.unlocked &&
          !t.canAdopt &&
          t.statusKind === 'locked' &&
          t.progressPercent === 0 &&
          t.benefit.length > 8 &&
          t.tradeoff.length > 8 &&
          Boolean(t.disabledReason),
        `Fresh tradition ${t.id} starts locked with 0% progress, benefit, tradeoff, and reason`
      );
      assertNoRawTokens(
        `${t.label} ${t.motto} ${t.progressLabel} ${t.unlockDetail} ${t.benefit} ${t.tradeoff} ${t.disabledReason ?? ''}`,
        `fresh.tradition.${t.id}`
      );
    }

    check(
      hearVm.isCalm &&
        hearVm.activeCase === null &&
        !hearVm.canConvene &&
        hearVm.cooldownRemainingDays === 0 &&
        hearVm.emptyStateMessage === PUBLIC_HEARING_CALM_EMPTY_STATE &&
        hearVm.recentHearings.length === 0,
      'Fresh calm colony exposes calm empty state and zero recent hearings'
    );
    check(
      hearVm.rulings.length === 3 &&
        hearVm.rulings.map((r) => r.label).join('|') ===
          'Forgive & Reconcile|Fine & Restitution|Public Censure' &&
        hearVm.rulings.every((r) => !r.canSelect && Boolean(r.disabledReason)),
      'Fresh calm colony exposes all 3 rulings cleanly disabled'
    );

    // Sparse / legacy save safety (missing pawns, tiles, resources, plus corrupt raw-ID history)
    const sparse = {
      colonyName: 'Legacy Camp',
      day: 1,
    } as unknown as GameState;
    const sparseTrad = buildCultureTraditionsUiViewModel(sparse);
    const sparseHear = buildPublicHearingsUiViewModel(sparse);
    check(
      sparseTrad.adoptedSummary === '0/2 Adopted' && sparseTrad.traditions.length === 4,
      'Sparse legacy save builds traditions VM cleanly without throwing'
    );
    check(
      sparseHear.isCalm && !sparseHear.canConvene && sparseHear.rulings.length === 3,
      'Sparse legacy save builds hearings VM cleanly without throwing'
    );

    // Corrupt legacy hearing narrative containing raw IDs & debug tags -> sanitized cleanly
    const legacyWithRawIds = makeCleanColony(200202);
    const legacyStore = getCivicPolitics16State(legacyWithRawIds);
    legacyStore.hearingHistory = [
      {
        id: 'hear_999',
        day: 3,
        ruling: 'public_censure',
        disputeKind: 'rumor_dispute',
        subjectPawnId: 'w20_col_1',
        subjectName: '[Histfig] Lina Vance (alive)',
        venueLabel: 'Campfire Hearth',
        silverTransferred: 0,
        civicAuthorityDelta: 8,
        civicAuthorityAfter: 68,
        opinionDelta: -10,
        stressDelta: 10,
        witnessCount: 3,
        narrative: 'Resolved rumor_dispute for w20_col_1 at tavern_bar (dead) hear_999.',
      },
    ];
    const sanitizedVm = buildPublicHearingsUiViewModel(legacyWithRawIds);
    check(sanitizedVm.recentHearings.length === 1, 'Sanitized legacy history keeps valid record');
    assertNoRawTokens(
      `${sanitizedVm.recentHearings[0].subjectName} ${sanitizedVm.recentHearings[0].partiesLabel} ${sanitizedVm.recentHearings[0].narrative}`,
      'sanitized.legacy.hearing'
    );
  }

  // =========================================================================
  // 2. Milestone Progress -> Unlock -> Adopt Flow & Max-2 Cap Enforcement
  // =========================================================================
  {
    const state = makeCleanColony(200203);
    const [lina, dax] = state.pawns;
    const cx = Math.floor(state.width / 2);
    const cy = Math.floor(state.height / 2);

    // Partial milestone progress: tavern blueprint (50%) & rising bond opinion (20/35)
    state.tiles[cy][cx].blueprint = { structure: 'tavern_bar', progress: 10, workRequired: 40 };
    adjustRelation(state, lina.id, dax.id, 20, true);
    const partialVm = buildCultureTraditionsUiViewModel(state);
    const hospPartial = partialVm.traditions.find((t) => t.id === 'frontier_hospitality')!;
    const storyPartial = partialVm.traditions.find((t) => t.id === 'hearth_storytellers')!;
    check(
      !hospPartial.unlocked && hospPartial.progressPercent === 50 && hospPartial.progressLabel.includes('1/2'),
      `Placed tavern blueprint surfaces 50% live milestone progress (got ${hospPartial.progressPercent}%)`
    );
    check(
      !storyPartial.unlocked &&
        storyPartial.progressPercent > 0 &&
        storyPartial.progressPercent < 100 &&
        storyPartial.progressLabel.includes('20/35'),
      `Bond opinion 20 surfaces live 20/35 progress bar for Hearth Storytellers (got ${storyPartial.progressLabel})`
    );

    // Adopting locked tradition must strictly fail
    const lockedAttempt = adoptTraditionAction(state, 'vigilant_militia');
    check(!lockedAttempt.ok && lockedAttempt.reason === 'milestone_not_met', 'Locked tradition adoption rejected');

    // Complete Tavern Bar -> unlocks Frontier Hospitality -> 1-tap Adopt Tradition
    placeStructure(state, cx, cy, 'tavern_bar');
    const unlocked1 = buildCultureTraditionsUiViewModel(state);
    const hospReady = unlocked1.traditions.find((t) => t.id === 'frontier_hospitality')!;
    check(
      hospReady.unlocked &&
        hospReady.canAdopt &&
        hospReady.statusKind === 'ready' &&
        hospReady.progressPercent === 100 &&
        unlocked1.readyToAdoptCount === 1,
      'Building Tavern Bar unlocks Frontier Hospitality at 100% progress and enables Adopt Tradition'
    );

    const adopt1 = adoptTraditionAction(state, 'frontier_hospitality');
    check(adopt1.ok && adopt1.activeTraditions.length === 1, 'Adopting Frontier Hospitality succeeds');
    const after1 = buildCultureTraditionsUiViewModel(state);
    check(
      after1.activeCount === 1 &&
        after1.adoptedSummary === '1/2 Adopted' &&
        after1.slotsRemaining === 1 &&
        !after1.slotsFull &&
        after1.modifiers.visitorAttractionMult === 1.15 &&
        after1.modifiers.extraMealReservePerColonist === 1 &&
        after1.modifiers.workPaceMult === 0.96,
      'VM updates to 1/2 Adopted with real Frontier Hospitality benefit & tradeoff modifiers'
    );
    const hospAdopted = after1.traditions.find((t) => t.id === 'frontier_hospitality')!;
    check(
      hospAdopted.adopted && !hospAdopted.canAdopt && hospAdopted.statusKind === 'adopted',
      'Adopted tradition switches cleanly to Adopted badge state'
    );

    // Duplicate adopt blocked
    const dup = adoptTraditionAction(state, 'frontier_hospitality');
    check(!dup.ok && dup.reason === 'already_adopted', 'Duplicate adoption is blocked');

    // Complete Forge -> unlocks Iron Guild Oath -> adopt 2nd tradition -> reaches 2/2 cap
    placeStructure(state, cx + 2, cy, 'forge');
    const adopt2 = adoptTraditionAction(state, 'iron_guild_oath');
    check(adopt2.ok && adopt2.activeTraditions.length === 2, 'Adopting Iron Guild Oath as 2nd tradition succeeds');

    // Unlock 3rd tradition (Vigilant Militia via repelled raid) while at 2/2 cap
    state.raidsDefeated = 1;
    const cappedVm = buildCultureTraditionsUiViewModel(state);
    const militiaCapped = cappedVm.traditions.find((t) => t.id === 'vigilant_militia')!;
    check(
      cappedVm.activeCount === 2 &&
        cappedVm.adoptedSummary === '2/2 Adopted' &&
        cappedVm.slotsFull &&
        militiaCapped.unlocked &&
        !militiaCapped.canAdopt &&
        militiaCapped.statusKind === 'limit_reached' &&
        Boolean(militiaCapped.disabledReason?.includes('2/2')),
      'Third unlocked tradition clearly shows Limit Reached (2/2) and disables Adopt'
    );
    const adopt3 = adoptTraditionAction(state, 'vigilant_militia');
    check(!adopt3.ok && adopt3.reason === 'max_traditions_reached', '3rd tradition strictly blocked by max-2 cap');

    // Invalid ID & campaign ended guards
    const invalidAdopt = adoptTraditionAction(state, 'not_a_tradition' as ColonyTraditionId);
    check(!invalidAdopt.ok && invalidAdopt.reason === 'invalid_tradition', 'Invalid tradition ID rejected safely');

    state.gameOver = true;
    const endedVm = buildCultureTraditionsUiViewModel(state);
    check(endedVm.campaignEnded && endedVm.traditions.every((t) => !t.canAdopt), 'gameOver disables all tradition adoption');
    const endedAdopt = adoptTraditionAction(state, 'hearth_storytellers');
    check(!endedAdopt.ok && endedAdopt.reason === 'campaign_inactive', 'adoptTraditionAction blocks on gameOver');
  }

  // =========================================================================
  // 3. Public Hearth Hearings: 3 Rulings, Zero-Sum Silver, 4d Cooldown & <=6 History
  // =========================================================================
  {
    const state = makeCleanColony(200204);
    const [lina, dax, sora, taro] = state.pawns;

    // 3A. Camp Tension -> Ruling #1: Forgive & Reconcile + 4-day cooldown
    adjustRelation(state, lina.id, dax.id, -35, true);
    applyPawnStress(state, lina, 50, 'Heated frontier argument');
    const tensionVm = buildPublicHearingsUiViewModel(state);
    check(
      !tensionVm.isCalm &&
        tensionVm.canConvene &&
        tensionVm.activeCase !== null &&
        tensionVm.activeCase.disputeKind === 'camp_tension' &&
        tensionVm.activeCase.severity === 'high' &&
        tensionVm.activeCase.partiesLabel.includes(lina.name) &&
        tensionVm.activeCase.partiesLabel.includes(dax.name) &&
        tensionVm.activeCase.reason.length > 10 &&
        tensionVm.rulings.every((r) => r.canSelect),
      'Active camp tension dispute surfaces parties, reason, high severity, and enables all 3 rulings'
    );

    const stressBefore = getPawnPsychology(lina).stress;
    const authBefore = tensionVm.civicAuthority;
    const forgiveRes = conveneHearingAction(state, 'forgive_and_reconcile', tensionVm.activeCase!.subjectPawnId);
    check(
      forgiveRes.ok &&
        forgiveRes.hearing?.ruling === 'forgive_and_reconcile' &&
        forgiveRes.cooldownRemainingDays === PUBLIC_HEARING_COOLDOWN_DAYS &&
        forgiveRes.civicAuthority === authBefore - 4 &&
        getPawnPsychology(lina).stress < stressBefore,
      'Forgive & Reconcile succeeds, relieves stress, dips authority by -4, and starts 4-day cooldown'
    );

    // Cooldown UI verification & double-convene block
    const cooldownVm = buildPublicHearingsUiViewModel(state);
    check(
      !cooldownVm.canConvene &&
        cooldownVm.cooldownRemainingDays === PUBLIC_HEARING_COOLDOWN_DAYS &&
        Boolean(cooldownVm.cooldownLabel?.includes('4 of 4')) &&
        cooldownVm.rulings.every((r) => !r.canSelect),
      `Cooldown immediately shows 4-day countdown and disables rulings (got "${cooldownVm.cooldownLabel}")`
    );
    const blockedCd = conveneHearingAction(state, 'public_censure');
    check(!blockedCd.ok && blockedCd.reason === 'hearing_cooldown', 'Cooldown strictly blocks repeat hearings');

    // 3B. Advance 4 days -> Patronage Debt -> Ruling #2: Fine & Restitution (Zero-Sum Silver Preview & Conservation!)
    state.day += PUBLIC_HEARING_COOLDOWN_DAYS;
    state.resources.meal = 50;
    state.resources.raw_food = 60;
    const cx = Math.floor(state.width / 2);
    const cy = Math.floor(state.height / 2);
    placeStructure(state, cx, cy, 'tavern_bar');
    const entRes = openPrivateEnterprise(state, {
      proprietorId: lina.id,
      kind: 'tavern',
      name: 'Ember Mug Tavern',
      venueType: 'tavern_bar',
      location: { x: cx, y: cy },
      startingSilver: 15,
    });
    check(Boolean(entRes.enterprise), 'Opened Ember Mug Tavern for debt dispute test');
    const restock = restockEnterpriseFromSurplus(state, entRes.enterprise!.id, { raw_food: 2, wood: 2 });
    check(restock.ok, 'Restocked Ember Mug Tavern from surplus');
    const brewed = produceEnterpriseStock(state, entRes.enterprise!.id, 'spiced_brew', 1);
    check(brewed.ok, 'Brewed spiced brew stock for Ember Mug Tavern');
    adjustRelation(state, lina.id, dax.id, 45, true);
    const daxStartSilver = getPatronSilver(state, dax.id);
    if (daxStartSilver > 0) adjustPatronSilver(state, dax.id, -daxStartSilver);
    const serveRes = serveEnterprisePatron(state, entRes.enterprise!.id, dax.id, 'spiced_brew', { allowTab: true });
    check(serveRes.ok && Boolean(serveRes.debt), `Created open unpaid tavern tab for Dax Mercer (reason=${serveRes.reason})`);

    // Fund Dax's purse with 20 silver so purse -> enterprise zero-sum transfer runs
    adjustPatronSilver(state, dax.id, 20);
    const debtVm = buildPublicHearingsUiViewModel(state);
    check(
      debtVm.canConvene &&
        debtVm.activeCase !== null &&
        debtVm.activeCase.disputeKind === 'debt_dispute' &&
        debtVm.activeCase.restitutionPreview.expectedTransferSilver > 0 &&
        debtVm.activeCase.restitutionPreview.summary.includes('Zero-sum:') &&
        debtVm.activeCase.restitutionPreview.sourceLabel.includes(dax.name) &&
        debtVm.activeCase.restitutionPreview.recipientLabel.includes('Ember Mug Tavern'),
      `Debt hearing previews exact zero-sum silver transfer (${debtVm.activeCase?.restitutionPreview.summary})`
    );
    const fineOption = debtVm.rulings.find((r) => r.ruling === 'fine_and_restitution')!;
    check(
      Boolean(fineOption.zeroSumPreview?.includes('Zero-sum:')),
      'Fine & Restitution ruling button surfaces zero-sum transfer preview'
    );

    const expectedSilver = debtVm.activeCase!.restitutionPreview.expectedTransferSilver;
    const totalSilverBefore = computeTotalSystemSilver(state);
    const fineRes = conveneHearingAction(state, 'fine_and_restitution', debtVm.activeCase!.subjectPawnId);
    const totalSilverAfter = computeTotalSystemSilver(state);
    check(
      fineRes.ok &&
        fineRes.hearing?.ruling === 'fine_and_restitution' &&
        fineRes.hearing.silverTransferred === expectedSilver &&
        totalSilverAfter === totalSilverBefore,
      `Fine & Restitution conserved total silver (${totalSilverBefore} === ${totalSilverAfter}) and matched preview (${expectedSilver}s)`
    );

    // Zero-silver zero-sum edge case: verify 0 silver minted when both purse and treasury are 0
    const zeroState = makeCleanColony(200205);
    zeroState.resources.silver = 0;
    applyPawnStress(zeroState, zeroState.pawns[0], 65, 'Empty coffers tension');
    const zeroVm = buildPublicHearingsUiViewModel(zeroState);
    check(
      zeroVm.canConvene &&
        zeroVm.activeCase !== null &&
        zeroVm.activeCase.restitutionPreview.expectedTransferSilver === 0 &&
        zeroVm.activeCase.restitutionPreview.summary.includes('0 silver'),
      'Zero-silver state previews 0 silver restitution service without minting'
    );
    const zeroTotalBefore = computeTotalSystemSilver(zeroState);
    const zeroFine = conveneHearingAction(zeroState, 'fine_and_restitution', zeroVm.activeCase!.subjectPawnId);
    const zeroTotalAfter = computeTotalSystemSilver(zeroState);
    check(
      zeroFine.ok && zeroFine.hearing?.silverTransferred === 0 && zeroTotalAfter === zeroTotalBefore,
      'Zero-silver Fine & Restitution mints 0 silver'
    );

    // 3C. Advance 4 days -> Rumor Dispute -> Ruling #3: Public Censure
    state.day += PUBLIC_HEARING_COOLDOWN_DAYS;
    originateOpinionClaim(state, {
      originActorId: sora.id,
      targetId: taro.id,
      topic: 'ration_share',
      claimText: `${sora.name} accused ${taro.name} of hoarding hearth rations.`,
      valence: -25,
      evidenceStrength: 40,
    });
    const rumorVm = buildPublicHearingsUiViewModel(state);
    check(
      rumorVm.canConvene &&
        rumorVm.activeCase !== null &&
        rumorVm.activeCase.disputeKind === 'rumor_dispute' &&
        rumorVm.activeCase.severity === 'high',
      'Active negative rumor surfaces as rumor_dispute with high severity'
    );
    const censureRes = conveneHearingAction(state, 'public_censure', rumorVm.activeCase!.subjectPawnId);
    check(
      censureRes.ok &&
        censureRes.hearing?.ruling === 'public_censure' &&
        censureRes.hearing.civicAuthorityDelta === 8,
      'Public Censure succeeds with +8 civic authority'
    );

    // 3D. Run extra hearings so total > 6 -> verify recentHearings capped at <= 6, newest first, zero raw IDs
    for (let i = 0; i < 6; i++) {
      state.day += PUBLIC_HEARING_COOLDOWN_DAYS;
      applyPawnStress(state, taro, 65, `Camp friction cycle ${i + 1}`);
      const r = conveneHearingAction(
        state,
        PUBLIC_HEARING_RULINGS[i % PUBLIC_HEARING_RULINGS.length],
        taro.id
      );
      check(r.ok, `Hearing cycle #${i + 1} recorded cleanly`);
    }

    const histVm = buildPublicHearingsUiViewModel(state);
    check(
      histVm.recentHearings.length === MAX_HEARING_HISTORY && histVm.recentHearings.length <= 6,
      `Recent resolved rulings strictly bounded at <= ${MAX_HEARING_HISTORY} (got ${histVm.recentHearings.length})`
    );
    for (let i = 1; i < histVm.recentHearings.length; i++) {
      check(
        histVm.recentHearings[i - 1].day >= histVm.recentHearings[i].day,
        'Recent hearings sorted newest-first'
      );
    }
    for (const rec of histVm.recentHearings) {
      assertNoRawTokens(
        `${rec.rulingLabel} ${rec.partiesLabel} ${rec.venueLabel} ${rec.narrative}`,
        `hearing.history.day${rec.day}`
      );
    }

    // Campaign gameOver guard
    state.day += PUBLIC_HEARING_COOLDOWN_DAYS;
    state.gameOver = true;
    const endedHearVm = buildPublicHearingsUiViewModel(state);
    check(!endedHearVm.canConvene && endedHearVm.rulings.every((r) => !r.canSelect), 'gameOver disables hearing rulings');
    const endedHearRes = conveneHearingAction(state, 'forgive_and_reconcile');
    check(!endedHearRes.ok && endedHearRes.reason === 'campaign_inactive', 'conveneHearingAction blocks on gameOver');
  }

  // =========================================================================
  // 4. Static UI Guard: Cards, >= 44px Targets, 390px Safety, Slate Disabled Contrast, 100% English & Bundle
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const civicSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CivicDynastyTab.tsx'), 'utf8');

    for (const token of [
      'data-testid="colony-traditions-card"',
      'data-testid="traditions-adopted-counter"',
      'Colony Cultural Traditions',
      'Adopt Tradition',
      'Benefit:',
      'Tradeoff:',
      'role="progressbar"',
      'data-testid="public-hearing-card"',
      'Public Hearth Assembly &amp; Dispute Hearings',
      'data-testid="public-hearing-status-pill"',
      'data-testid="public-hearing-cooldown"',
      'data-testid="public-hearing-active-case"',
      'data-testid="public-hearing-severity"',
      'data-testid="public-hearing-restitution-preview"',
      'data-testid="public-hearing-empty"',
      'data-testid="public-hearing-history"',
      'Recent Resolved Rulings',
      'Forgive & Reconcile',
      'Fine & Restitution',
      'Public Censure',
      'overflow-x-hidden',
      'grid-cols-1 sm:grid-cols-2',
      'grid-cols-1 sm:grid-cols-3',
      'flex flex-wrap items-center justify-between',
    ]) {
      check(civicSrc.includes(token), `CivicDynastyTab.tsx includes required Wave 20 UI token: ${token}`);
    }

    // Verify both Wave 20 cards include accessible slate disabled contrast (disabled:text-slate-400)
    const tradCardStart = civicSrc.indexOf('data-testid="colony-traditions-card"');
    const hearCardStart = civicSrc.indexOf('data-testid="public-hearing-card"');
    const venuesCardStart = civicSrc.indexOf('data-testid="private-citizen-venues-card"');
    check(
      tradCardStart > 0 && hearCardStart > tradCardStart && venuesCardStart > hearCardStart,
      'Located both Wave 20 cards in CivicDynastyTab.tsx'
    );
    const tradCardBlock = civicSrc.slice(tradCardStart, hearCardStart);
    const hearCardBlock = civicSrc.slice(hearCardStart, venuesCardStart);

    check(
      tradCardBlock.includes('disabled:text-slate-400') &&
        tradCardBlock.includes('disabled:border-slate-700/80'),
      'Colony Cultural Traditions card applies accessible disabled:text-slate-400 contrast'
    );
    check(
      hearCardBlock.includes('disabled:text-slate-400') &&
        hearCardBlock.includes('disabled:border-slate-700/80'),
      'Public Hearth Assembly card applies accessible disabled:text-slate-400 contrast'
    );

    // Audit EVERY <button> in CivicDynastyTab.tsx for >= 44px touch targets
    const buttons = extractJsxButtonOpenTags(civicSrc);
    check(buttons.length >= 18, `CivicDynastyTab.tsx button audit scanned ${buttons.length} buttons`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `CivicDynastyTab.tsx button #${i + 1} enforces >= 44px touch height`
      );
    }

    // 100% English copy check
    const stripped = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), 'CivicDynastyTab.tsx remains 100% English');
    check(
      COLONY_TRADITION_IDS.length === 4,
      'All 4 tradition IDs verified in catalog'
    );
  }

  return {
    assertions,
    detail:
      'Wave 20 Track 2 Colony Cultural Traditions & Public Hearth Assemblies UI verified: pure zero-mutation view models, sparse/legacy safety & raw-ID sanitization, live milestone progress -> adopt -> max-2 cap, 3 hearing rulings + zero-sum silver preview/conservation + 4-day cooldown + <=6 history, >=44px targets, 390px layout safety, disabled:text-slate-400 contrast & 100% English copy',
  };
}

export const runAllTests = runWave20CultureHearingsUiTests;
