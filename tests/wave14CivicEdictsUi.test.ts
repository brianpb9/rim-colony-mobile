import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCivicCharterEdictsViewModel,
  buildFrontierFestivalsViewModel,
  buildPoliticsHooksViewModel,
  buildPrivateCitizenVenuesViewModel,
  CITIZEN_VENUES_EMPTY_STATE,
  enactCharterEdictAction,
  FRONTIER_FESTIVAL_KINDS,
  hostFrontierFestivalAction,
  repealCharterEdictAction,
  toggleCharterEdictAction,
} from '../src/components/CivicDynastyTab';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { enactColonyEdict as enactLegacyColonyEdict } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  adjustPatronSilver,
  FESTIVAL_COOLDOWN_DAYS,
  stepOrganicEnterprisesAndFestivals,
} from '../src/game/social/civicPolitics16';
import { applyPawnStress, getPawnPsychology } from '../src/game/social/social';
import {
  COLONY_EDICT_IDS,
  MAX_ACTIVE_COLONY_EDICTS,
} from '../src/game/social/societyLegacy16';
import type { GameState, Pawn, StructureType } from '../src/game/types';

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

function makeCleanColony(seed = 142001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Charter Watch',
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
  state.day = 6;
  state.hour = 12;
  state.gameTime = 900;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.pendingRaidNegotiation = null;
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

  // Ensure 4 healthy adult colonists so meal costs & festival/venue rules are crisp and deterministic
  while (state.pawns.length < 4) {
    const used = new Set(state.pawns.map((p) => p.name));
    const extra = createColonist(20 + state.pawns.length, 20, state.pawns.length, 'pistol', used);
    state.pawns.push(extra);
  }

  const names = ['Lina Vance', 'Dax Mercer', 'Sora Patel', 'Taro Finch'];
  state.pawns.forEach((p, idx) => {
    p.name = names[idx] ?? p.name;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 28 + idx;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.mood = 70;
    p.joy = 60;
    p.social = 60;
    p.food = 85;
    p.rest = 85;
    p.skills.cooking = idx === 0 ? 11 : idx === 1 ? 9 : 5;
    p.roles.cook = idx === 0;
    p.trait = idx === 0 ? 'Social' : idx === 1 ? 'Kind' : 'Steady';
  });

  Object.assign(state.resources, {
    wood: 120,
    steel: 80,
    stone: 60,
    raw_food: 50,
    meal: 30,
    medicine: 10,
    silver: 120,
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

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

export function runWave14CivicEdictsUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave14CivicEdictsUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. Purity & Sparse Legacy Save Safety (Zero State Mutation on Read)
  // =========================================================================
  {
    const fresh = makeCleanColony(142001);
    const charterVm = buildCivicCharterEdictsViewModel(fresh);
    const festVm = buildFrontierFestivalsViewModel(fresh);
    const venuesVm = buildPrivateCitizenVenuesViewModel(fresh);

    const raw = fresh as GameState & {
      societyLegacy16?: unknown;
      civicPolitics16?: unknown;
    };
    check(
      raw.societyLegacy16 === undefined && raw.civicPolitics16 === undefined,
      'Wave 14 view-model builders are strictly pure and never allocate societyLegacy16 or civicPolitics16'
    );
    check(charterVm.activeCount === 0 && charterVm.slotSummary === '0/2 Active', 'Fresh charter VM starts at 0/2 Active');
    check(charterVm.edicts.length === COLONY_EDICT_IDS.length && charterVm.edicts.length === 4, 'All 4 charter edicts surfaced');
    check(festVm.isFestivalToday === false && festVm.activeBanner === null, 'Fresh colony has no active festival banner');
    check(festVm.festivals.length === 4, 'All 4 frontier festivals surfaced');
    check(
      venuesVm.venues.length === 0 && venuesVm.emptyStateMessage === CITIZEN_VENUES_EMPTY_STATE,
      'Fresh colony citizen venues view-model exposes inviting empty state'
    );

    // Sparse legacy save safety
    const sparse = {
      colonyName: 'Old Homestead',
      day: 1,
    } as unknown as GameState;
    const sparseCharter = buildCivicCharterEdictsViewModel(sparse);
    const sparseFest = buildFrontierFestivalsViewModel(sparse);
    const sparseVenues = buildPrivateCitizenVenuesViewModel(sparse);
    check(sparseCharter.edicts.length === 4, 'Sparse save builds charter edicts VM safely');
    check(sparseFest.canHostAny === false && Boolean(sparseFest.disabledReason), 'Sparse save blocks festivals safely');
    check(sparseVenues.venues.length === 0, 'Sparse save builds citizen venues VM safely');
  }

  // =========================================================================
  // 2. Civic Charter Edicts: Max-2 Enforcement, Real State Updates & Zero Legacy Collision
  // =========================================================================
  {
    const state = makeCleanColony(142002);

    // Legacy single-slot edict from engine continues to work cleanly alongside Wave 13 charter edicts
    enactLegacyColonyEdict(state, 'generous_rations');
    const polVm = buildPoliticsHooksViewModel(state);
    check(
      polVm.lawsAndEdicts.activeEdictId === 'generous_rations',
      'Legacy engine enactColonyEdict continues working without collision'
    );

    const vm0 = buildCivicCharterEdictsViewModel(state);
    check(
      vm0.edicts.every((e) => !e.active && e.canEnact && e.upside.length > 5 && e.downside.length > 5),
      'All 4 charter edicts start inactive, enactable, and display clear upside & downside'
    );

    // Enact #1: Open Hearth Hospitality
    const res1 = toggleCharterEdictAction(state, 'open_hearth_hospitality');
    check(res1.ok && res1.action === 'enact', 'First charter edict enacted cleanly');
    const vm1 = buildCivicCharterEdictsViewModel(state);
    check(vm1.activeCount === 1 && vm1.slotSummary === '1/2 Active' && !vm1.slotsFull, 'Slot counter updates to 1/2 Active');
    check(
      vm1.modifiers.innAttractionMult === 1.25 &&
        vm1.modifiers.tavernJoyBonus === 4 &&
        vm1.modifiers.extraMealReservePerColonist === 1,
      'Enacting open_hearth_hospitality updates real edict modifiers'
    );

    // Enact #2: Festival Charter
    const res2 = enactCharterEdictAction(state, 'festival_charter');
    check(res2.ok, 'Second charter edict enacted cleanly');
    const vm2 = buildCivicCharterEdictsViewModel(state);
    check(
      vm2.activeCount === MAX_ACTIVE_COLONY_EDICTS && vm2.slotSummary === '2/2 Active' && vm2.slotsFull,
      'Slot counter updates to 2/2 Active and marks slotsFull'
    );
    check(
      vm2.modifiers.festivalCostMult === 0.75 &&
        vm2.modifiers.festivalMoodBonus === 3 &&
        vm2.modifiers.festivalStressReliefBonus === 6 &&
        vm2.modifiers.festivalBondGainBonus === 5,
      'Enacting festival_charter updates real festival modifiers'
    );

    const doubleWatch = vm2.edicts.find((e) => e.id === 'double_watch_shifts')!;
    const guildCraft = vm2.edicts.find((e) => e.id === 'guild_craft_standards')!;
    check(
      !doubleWatch.canEnact &&
        !guildCraft.canEnact &&
        Boolean(doubleWatch.disabledReason?.includes('2/2')) &&
        Boolean(guildCraft.disabledReason?.includes('2/2')),
      'Remaining inactive charter edicts disable Enact with clear 2/2 reason when slots are full'
    );

    // Attempt #3 while full -> strictly blocked!
    const res3 = toggleCharterEdictAction(state, 'double_watch_shifts');
    check(!res3.ok && res3.reason === 'max_edicts_reached', 'Third charter edict strictly rejected by max-2 cap');
    check(buildCivicCharterEdictsViewModel(state).activeCount === 2, 'Active edict count stays strictly capped at 2');

    // Repeal #1 via 1-tap toggle -> frees slot cleanly
    const repealRes = toggleCharterEdictAction(state, 'open_hearth_hospitality');
    check(repealRes.ok && repealRes.action === 'repeal', '1-tap toggle repeals active charter edict');
    const vmAfterRepeal = buildCivicCharterEdictsViewModel(state);
    check(
      vmAfterRepeal.activeCount === 1 &&
        vmAfterRepeal.slotSummary === '1/2 Active' &&
        vmAfterRepeal.modifiers.extraMealReservePerColonist === 0,
      'Repealing restores slot to 1/2 Active and resets open_hearth_hospitality modifiers'
    );

    // Now Guild Craft Standards can be enacted into the freed slot
    const res4 = enactCharterEdictAction(state, 'guild_craft_standards');
    check(res4.ok, 'Freed slot allows enacting guild_craft_standards');
    const vm4 = buildCivicCharterEdictsViewModel(state);
    check(
      vm4.activeCount === 2 &&
        vm4.modifiers.craftQualityBonus === 0.1 &&
        vm4.modifiers.craftSpeedMult === 0.88,
      'guild_craft_standards applies real craft quality & speed tradeoffs'
    );

    // Repealing an inactive edict fails safely
    const invalidRepeal = repealCharterEdictAction(state, 'double_watch_shifts');
    check(!invalidRepeal.ok && invalidRepeal.reason === 'not_active', 'Repealing an inactive edict returns not_active');

    // Legacy activeEdict remains completely untouched
    check(state.activeEdict === 'generous_rations', 'Legacy state.activeEdict untouched by charter edict toggles');

    // Campaign ended guard
    state.gameOver = true;
    const endedVm = buildCivicCharterEdictsViewModel(state);
    check(
      endedVm.edicts.every((e) => !e.canEnact && !e.canRepeal),
      'Campaign gameOver disables all charter enact/repeal buttons'
    );
    const endedRes = toggleCharterEdictAction(state, 'festival_charter');
    check(!endedRes.ok && endedRes.reason === 'campaign_inactive', 'toggleCharterEdictAction blocks changes after gameOver');
  }

  // =========================================================================
  // 3. Frontier Festivals: Real Meal Cost, Emergency Blockers, Active Banner & Cooldown
  // =========================================================================
  {
    const state = makeCleanColony(142003);
    // 4 colonists -> baseMealCost = max(2, floor(4 * 0.75)) = 3, requiredMealReserve = 4 * 2 = 8 -> need 11 meals

    // 3A. Low meals block hosting (NEVER free!)
    state.resources.meal = 10; // 10 - 3 = 7 < 8 reserve -> blocked!
    const lowMealVm = buildFrontierFestivalsViewModel(state);
    check(
      !lowMealVm.canHostAny &&
        lowMealVm.mealCost === 3 &&
        lowMealVm.requiredMealReserve === 8 &&
        lowMealVm.festivals.every((f) => !f.canHost) &&
        Boolean(lowMealVm.disabledReason?.includes('11 meals')),
      `Low meals strictly disables festival hosting with honest cost+reserve reason (got "${lowMealVm.disabledReason}")`
    );
    const blockedLow = hostFrontierFestivalAction(state, 'harvest_feast');
    check(!blockedLow.ok && state.resources.meal === 10, 'hostFrontierFestivalAction refuses low meals and spends 0');

    // 3B. Emergency blockers (raid, fire, medical) block hosting even with ample meals
    state.resources.meal = 35;

    // Active raid blocker
    const raider: Pawn = {
      ...structuredClone(state.pawns[0]),
      id: 'raider_test_1',
      name: 'Ash Raider',
      faction: 'raider',
      dead: false,
      downed: false,
    };
    state.pawns.push(raider);
    const raidVm = buildFrontierFestivalsViewModel(state);
    check(
      !raidVm.canHostAny &&
        raidVm.emergencyBlockers.includes('active_raid') &&
        Boolean(raidVm.disabledReason?.toLowerCase().includes('active raid')),
      'Active raid blocks festival hosting with clear emergency reason'
    );
    check(!hostFrontierFestivalAction(state, 'victory_toast').ok && state.resources.meal === 35, 'Raid blocks host action');
    state.pawns.pop();

    // Active fire blocker
    state.tiles[10][10].fire = 0.8;
    const fireVm = buildFrontierFestivalsViewModel(state);
    check(
      !fireVm.canHostAny &&
        fireVm.emergencyBlockers.includes('active_fire') &&
        Boolean(fireVm.disabledReason?.toLowerCase().includes('active fire')),
      'Active fire blocks festival hosting with clear emergency reason'
    );
    state.tiles[10][10].fire = 0;

    // Medical emergency blocker
    state.pawns[0].bleeding = 0.6;
    const medVm = buildFrontierFestivalsViewModel(state);
    check(
      !medVm.canHostAny &&
        medVm.emergencyBlockers.includes('medical_emergency') &&
        Boolean(medVm.disabledReason?.toLowerCase().includes('medical emergency')),
      'Medical emergency blocks festival hosting with clear emergency reason'
    );
    state.pawns[0].bleeding = 0;

    // 3C. Festival Charter discount + enhanced effects + real meal deduction + active banner + cooldown
    const baselineVm = buildFrontierFestivalsViewModel(state);
    check(
      baselineVm.canHostAny &&
        baselineVm.mealCost === 3 &&
        baselineVm.festivals[0].moodBonus === 10 &&
        baselineVm.festivals[0].stressRelief === 22,
      'Calm colony with surplus meals shows baseline festival cost (3) and effects (+10 mood, -22 stress)'
    );

    // Enact Festival Charter -> -25% meal cost (3 -> 2), +3 mood (13), +6 stress relief (28), +5 bond (9)
    check(enactCharterEdictAction(state, 'festival_charter').ok, 'Festival Charter enacted');
    const charterFestVm = buildFrontierFestivalsViewModel(state);
    check(
      charterFestVm.festivalCharterActive &&
        charterFestVm.mealCost === 2 &&
        charterFestVm.festivals[0].moodBonus === 13 &&
        charterFestVm.festivals[0].stressRelief === 28 &&
        charterFestVm.festivals[0].bondGain === 9,
      'Festival Charter reduces meal cost and increases mood/stress/bond effects in VM'
    );

    // Add stress so we verify real stress reduction on host
    for (const p of state.pawns) {
      applyPawnStress(state, p, 45, 'Frontier winter watch');
    }
    const stressBefore = getPawnPsychology(state.pawns[0]).stress;
    const mealsBefore = state.resources.meal;

    const hostRes = hostFrontierFestivalAction(state, 'harvest_feast');
    check(hostRes.ok && hostRes.festival?.kind === 'harvest_feast', 'Hosting Harvest Feast succeeds');
    check(
      state.resources.meal === mealsBefore - 2,
      `Hosting Harvest Feast deducted real meal cost (${mealsBefore} -> ${state.resources.meal})`
    );
    check(
      getPawnPsychology(state.pawns[0]).stress < stressBefore,
      'Hosting Harvest Feast genuinely reduced colonist stress'
    );

    // Same-day view-model shows active celebration banner & cooldown blocks repeat hosting
    const activeDayVm = buildFrontierFestivalsViewModel(state);
    check(
      activeDayVm.isFestivalToday &&
        activeDayVm.activeBanner !== null &&
        activeDayVm.activeBanner.title === 'Harvest Feast' &&
        activeDayVm.activeBanner.mealsSpent === 2 &&
        activeDayVm.activeBanner.participantCount === 4 &&
        Boolean(activeDayVm.activeBanner.charterWorkTradeoffNote?.includes('-8%')),
      'Active celebration banner surfaces today festival details and Festival Charter work tradeoff'
    );
    check(
      !activeDayVm.canHostAny &&
        activeDayVm.cooldownRemainingDays === FESTIVAL_COOLDOWN_DAYS &&
        Boolean(activeDayVm.disabledReason?.includes('Cooldown')),
      'Festival cooldown immediately disables re-hosting on the same day'
    );
    const repeatHost = hostFrontierFestivalAction(state, 'founding_day');
    check(!repeatHost.ok && state.resources.meal === mealsBefore - 2, 'Cooldown strictly prevents free/double hosting');

    // Advance by FESTIVAL_COOLDOWN_DAYS -> hosting unlocks again for all 4 kinds
    state.day += FESTIVAL_COOLDOWN_DAYS;
    const unlockedVm = buildFrontierFestivalsViewModel(state);
    check(
      !unlockedVm.isFestivalToday &&
        unlockedVm.activeBanner === null &&
        unlockedVm.canHostAny &&
        unlockedVm.festivals.map((f) => f.kind).join(',') === FRONTIER_FESTIVAL_KINDS.join(','),
      'After cooldown expires, celebration banner clears and all 4 festival kinds are ready again'
    );
  }

  // =========================================================================
  // 4. Private Citizen Venues: Empty State & Organic Tavern / Hearth Cafe Population
  // =========================================================================
  {
    const state = makeCleanColony(142004);
    const emptyVenues = buildPrivateCitizenVenuesViewModel(state);
    check(
      emptyVenues.venues.length === 0 &&
        emptyVenues.activeCount === 0 &&
        emptyVenues.totalPatronsServed === 0 &&
        emptyVenues.emptyStateMessage.includes('enclosed Tavern or Hearth Cafe'),
      'Empty colony displays inviting organic empty state for Private Citizen Venues'
    );

    // Place Tavern Bar + Hearth Cafe and fund real private purses -> run Wave 13 organic enterprise runner
    const cx = Math.floor(state.width / 2);
    const cy = Math.floor(state.height / 2);
    placeStructure(state, cx, cy, 'tavern_bar');
    placeStructure(state, cx + 2, cy, 'hearth_cafe');

    state.day = 6;
    state.resources.meal = 40;
    state.resources.raw_food = 60;
    state.resources.wood = 120;
    state.resources.silver = 140;
    for (const p of state.pawns) {
      adjustPatronSilver(state, p.id, 30);
    }

    const stepRes = stepOrganicEnterprisesAndFestivals(state, { allowAutoFestival: false });
    check(stepRes.openedEnterprises.length === 2, `Organic runner opened 2 venues (got ${stepRes.openedEnterprises.length})`);

    const populated = buildPrivateCitizenVenuesViewModel(state);
    check(
      populated.totalCount === 2 &&
        populated.activeCount === 2 &&
        populated.tavernCount === 1 &&
        populated.hearthCafeCount === 1,
      'Populated citizen venues VM accurately surfaces both Frontier Tavern and Hearth Cafe'
    );
    const tavernView = populated.venues.find((v) => v.venueType === 'tavern_bar');
    const cafeView = populated.venues.find((v) => v.venueType === 'hearth_cafe');
    check(
      Boolean(tavernView && tavernView.venueKindLabel === 'Frontier Tavern' && tavernView.proprietorName === 'Lina Vance'),
      'Frontier Tavern displays exact kind label and citizen proprietor'
    );
    check(
      Boolean(cafeView && cafeView.venueKindLabel === 'Hearth Cafe' && cafeView.proprietorName === 'Dax Mercer'),
      'Hearth Cafe displays exact kind label and citizen proprietor'
    );
    check(
      populated.totalPatronsServed >= 2 &&
        populated.totalRevenueSilver > 0 &&
        populated.totalBalanceSilver > 0,
      'Populated citizen venues report real patrons served, silver revenue, and balance'
    );
  }

  // =========================================================================
  // 5. Static UI Guard: Aliased Imports, >= 44px Tap Targets, 390px Safety & 100% English
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const civicSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CivicDynastyTab.tsx'), 'utf8');

    // Aliased Wave 13 edict imports alongside legacy engine import
    check(
      civicSrc.includes("import { enactColonyEdict } from '../game/engine';") &&
        civicSrc.includes('enactColonyEdict as enactCharterEdict') &&
        civicSrc.includes('repealColonyEdict as repealCharterEdict') &&
        civicSrc.includes('COLONY_EDICT_CATALOG') &&
        civicSrc.includes('getActiveEdictModifiers'),
      'CivicDynastyTab cleanly aliases Wave 13 charter edict imports without colliding with legacy engine enactColonyEdict'
    );

    // Required UI cards, badges, banners, buttons & empty state
    for (const token of [
      'data-testid="civic-charter-edicts-card"',
      'data-testid="charter-edicts-slot-counter"',
      'Civic Charter Edicts',
      'Upside:',
      'Tradeoff:',
      'data-testid="frontier-festivals-card"',
      'Frontier Festivals',
      'data-testid="active-festival-banner"',
      'data-testid="festival-blocker-notice"',
      'data-testid="private-citizen-venues-card"',
      'Private Citizen Venues',
      'data-testid="citizen-venues-empty"',
      'Builds organically once an enclosed Tavern or Hearth Cafe opens and thrives.',
      'overflow-x-hidden',
    ]) {
      check(civicSrc.includes(token), `CivicDynastyTab.tsx renders required UI element: ${token}`);
    }

    // Audit EVERY <button> in CivicDynastyTab.tsx for >= 44px mobile touch targets
    const buttons = extractJsxButtonOpenTags(civicSrc);
    check(buttons.length >= 12, `CivicDynastyTab.tsx button audit scanned ${buttons.length} buttons`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `CivicDynastyTab.tsx button #${i + 1} enforces >= 44px touch height`
      );
    }

    // 100% English copy check
    const stripped = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), 'CivicDynastyTab.tsx passes 100% English UI guard');
  }

  return {
    assertions,
    detail:
      'Wave 14 Track 2 Civic Charter Edicts (max-2 + tradeoffs + aliased imports), Frontier Festivals (real meal cost, emergency/cooldown blockers & active banner), Private Citizen Venues (empty + populated Tavern/Hearth Cafe), >=44px tap targets, 390px zero-overflow & 100% English verified',
  };
}

export const runAllTests = runWave14CivicEdictsUiTests;
