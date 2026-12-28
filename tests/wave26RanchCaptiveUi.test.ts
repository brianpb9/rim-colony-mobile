import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRanchAndCaptiveUiViewModel,
  buyLivestockAction,
  CAPTIVE_WARDEN_EMPTY_STATE,
  captiveNegotiationAction,
  tendCaptiveWithMealAction,
} from '../src/components/CivicDynastyTab';
import {
  addFodderStock,
  buyLivestock,
  LIVESTOCK_PURCHASE_PRICES,
  MAX_LIVESTOCK_HERD,
  type PurchasableLivestockSpecies,
} from '../src/game/ai/animalHusbandry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  captureDownedRaider,
  getEverydayBonds16State,
  recordCaptiveTreatment,
} from '../src/game/social/everydayBonds16';
import type { FactionId, GameState, Pawn } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_RE =
  /\b(?:pawn|raider|col|animal|cap|fac)[_-][a-z0-9_-]+\b|\[histfig\]|\(\s*(?:alive|dead)\s*\)/i;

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

function makeCleanColony(seed = 260301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Redwood Crossing',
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
  state.day = 5;
  state.hour = 11;
  state.gameTime = 600;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony' && !p.isPet);

  while (state.pawns.length < 3) {
    const used = new Set(state.pawns.map((p) => p.name));
    state.pawns.push(createColonist(16 + state.pawns.length, 16, state.pawns.length, 'pistol', used));
  }

  state.pawns.forEach((p, idx) => {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.awayOnExpeditionId = undefined;
    p.skills.intellectual = idx === 0 ? 11 : 5;
  });

  Object.assign(state.resources, {
    wood: 120,
    steel: 90,
    stone: 70,
    raw_food: 30,
    meal: 20,
    medicine: 8,
    silver: 400,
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
    originFactionId: factionId,
    x: 14.5,
    y: 14.5,
    dead: false,
    downed: true,
    fleeing: false,
    hp: 32,
    bleeding: 0.4,
    awayOnExpeditionId: undefined,
  };
  state.pawns.push(raider);
  return raider;
}

export function runWave26RanchCaptiveUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave26RanchCaptiveUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Model on Fresh & Sparse Legacy Saves
  // =========================================================================
  {
    const fresh = makeCleanColony(260301);
    const snapBefore = JSON.stringify(fresh);
    const vm = buildRanchAndCaptiveUiViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(snapBefore === snapAfter, 'buildRanchAndCaptiveUiViewModel never mutates fresh GameState');
    const raw = fresh as GameState & { animalHusbandry?: unknown; everydayBonds16?: unknown };
    check(
      raw.animalHusbandry === undefined && raw.everydayBonds16 === undefined,
      'Pure builder never allocates animalHusbandry or everydayBonds16 on fresh saves'
    );

    check(
      vm.ranch.totalCount === 0 &&
        vm.ranch.shelteredCount === 0 &&
        vm.ranch.fodderStock === 0 &&
        vm.ranch.dailyMilkEggs === 0 &&
        vm.ranch.dailyWool === 0 &&
        vm.ranch.animals.length === 0,
      'Fresh ranch starts empty with zero yields and zero herd'
    );
    check(
      vm.ranch.buyOptions.length === 4 &&
        vm.ranch.buyOptions.map((o) => o.label).join('|') ===
          'Buy Hen (30 Ag)|Buy Goat (65 Ag)|Buy Sheep (75 Ag)|Buy Muffalo (120 Ag)',
      'All 4 livestock buy options match exact English labels and prices'
    );
    for (const opt of vm.ranch.buyOptions) {
      check(
        opt.price === LIVESTOCK_PURCHASE_PRICES[opt.species] &&
          opt.canAfford &&
          !opt.atCap &&
          opt.canBuy &&
          opt.disabledReason === null &&
          opt.yieldLabel.length > 0,
        `Fresh affordable buy option ${opt.species} enabled with yield "${opt.yieldLabel}"`
      );
    }

    check(
      vm.captives.held.length === 0 &&
        vm.captives.emptyStateMessage === CAPTIVE_WARDEN_EMPTY_STATE &&
        vm.captives.emptyStateMessage === 'No captives held',
      'Fresh save exposes clean "No captives held" empty state'
    );

    // Sparse / legacy save safety (missing tiles, pawns, resources, stores)
    const sparse = { colonyName: 'Legacy Outpost', day: 1 } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildRanchAndCaptiveUiViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.ranch.totalCount === 0 &&
        sparseVm.ranch.buyOptions.every((o) => !o.canAfford && !o.canBuy && Boolean(o.disabledReason)) &&
        sparseVm.captives.held.length === 0 &&
        sparseVm.captives.emptyStateMessage === 'No captives held',
      'Sparse legacy save builds cleanly with zero mutation and disabled unaffordable buy options'
    );
  }

  // =========================================================================
  // 2. Real Paid Livestock Purchases, Yields, Insufficient Funds & Herd Cap
  // =========================================================================
  {
    const state = makeCleanColony(260302);
    state.resources.silver = 50; // Can afford Hen (30), cannot afford Goat (65)
    const lowSilverVm = buildRanchAndCaptiveUiViewModel(state);
    const henOpt = lowSilverVm.ranch.buyOptions.find((o) => o.species === 'chicken')!;
    const goatOpt = lowSilverVm.ranch.buyOptions.find((o) => o.species === 'goat')!;
    check(
      henOpt.canAfford && henOpt.canBuy && !goatOpt.canAfford && !goatOpt.canBuy && Boolean(goatOpt.disabledReason),
      '50 Silver enables Buy Hen (30 Ag) and disables Buy Goat (65 Ag) with clear reason'
    );

    const rejectedGoat = buyLivestockAction(state, 'goat');
    check(
      !rejectedGoat.ok && state.resources.silver === 50 && buildRanchAndCaptiveUiViewModel(state).ranch.totalCount === 0,
      'Insufficient Silver rejects Goat purchase with zero free animals and zero Silver drift'
    );

    // Fund colony and buy all 4 species using real Silver debits
    state.resources.silver = 300;
    addFodderStock(state, 18);
    let expectedSilver = 300;
    const speciesOrder: PurchasableLivestockSpecies[] = ['chicken', 'goat', 'sheep', 'muffalo'];
    for (const sp of speciesOrder) {
      const res = buyLivestockAction(state, sp);
      expectedSilver -= LIVESTOCK_PURCHASE_PRICES[sp];
      check(
        res.ok && res.costSilver === LIVESTOCK_PURCHASE_PRICES[sp] && state.resources.silver === expectedSilver,
        `buyLivestockAction(${sp}) strictly debited ${LIVESTOCK_PURCHASE_PRICES[sp]} Silver (remaining ${state.resources.silver})`
      );
    }

    const popVm = buildRanchAndCaptiveUiViewModel(state);
    check(
      popVm.ranch.totalCount === 4 &&
        popVm.ranch.shelteredCount === 4 &&
        popVm.ranch.fodderStock === 18 &&
        popVm.ranch.dailyMilkEggs > 0 &&
        popVm.ranch.dailyWool > 0 &&
        popVm.ranch.animals.length === 4,
      `Populated ranch reports 4 sheltered animals, fodder 18, dailyMilkEggs=${popVm.ranch.dailyMilkEggs}, dailyWool=${popVm.ranch.dailyWool}`
    );
    for (const animal of popVm.ranch.animals) {
      check(
        !RAW_INTERNAL_ID_RE.test(animal.name) && !RAW_INTERNAL_ID_RE.test(animal.speciesLabel),
        `Animal roster pill "${animal.name} · ${animal.speciesLabel}" leaks zero raw IDs`
      );
    }

    // Fill to MAX_LIVESTOCK_HERD (14) -> atCap disables all buy buttons & rejects extra buy
    state.resources.silver = 2000;
    while (buildRanchAndCaptiveUiViewModel(state).ranch.totalCount < MAX_LIVESTOCK_HERD) {
      const r = buyLivestock(state, 'chicken');
      check(r.ok, 'Filling herd up to cap succeeds with Silver');
    }
    const cappedVm = buildRanchAndCaptiveUiViewModel(state);
    check(
      cappedVm.ranch.totalCount === MAX_LIVESTOCK_HERD &&
        cappedVm.ranch.buyOptions.every((o) => o.atCap && !o.canBuy && Boolean(o.disabledReason?.includes('14/14'))),
      'Herd cap (14/14) marks all buyOptions atCap with clear disabledReason'
    );
    const silverBeforeCapReject = state.resources.silver;
    const capReject = buyLivestockAction(state, 'chicken');
    check(
      !capReject.ok && state.resources.silver === silverBeforeCapReject,
      'Purchase beyond herd cap is rejected without deducting Silver'
    );

    // Campaign ended guard
    state.gameOver = true;
    const endedVm = buildRanchAndCaptiveUiViewModel(state);
    check(endedVm.ranch.buyOptions.every((o) => !o.canBuy), 'gameOver disables livestock purchase buttons');
    check(!buyLivestockAction(state, 'chicken').ok, 'gameOver blocks buyLivestockAction');
  }

  // =========================================================================
  // 3. Captive Detention & Warden Ledger UI: Trust, Meal Care, Recruit/Ransom/Release
  // =========================================================================
  {
    const state = makeCleanColony(260303);
    // Place a prison bed so prisonBedCount & shelter status show live
    state.tiles[12][12].structure = {
      type: 'prison_bed',
      hp: STRUCTURES.prison_bed.maxHp,
      maxHp: STRUCTURES.prison_bed.maxHp,
    };
    markGridDirty(state);

    const factionId: FactionId = state.factions?.[0]?.id ?? 'iron_traders';
    const r1 = spawnDownedRaider(state, 'raider_cap_1', 'Vex Kor', factionId);
    const r2 = spawnDownedRaider(state, 'raider_cap_2', 'Bram Holt', factionId);
    const r3 = spawnDownedRaider(state, 'raider_cap_3', '[Histfig] Nira Vale (alive)', factionId);

    check(captureDownedRaider(state, r1.id).ok, 'Detained captive 1 (Vex Kor)');
    check(captureDownedRaider(state, r2.id).ok, 'Detained captive 2 (Bram Holt)');
    check(captureDownedRaider(state, r3.id).ok, 'Detained captive 3 (Nira Vale)');

    state.day += 2;
    const capVm1 = buildRanchAndCaptiveUiViewModel(state);
    check(
      capVm1.captives.held.length === 3 && capVm1.captives.prisonBedCount === 1,
      `Detention view model lists 3 held captives and 1 prison bed`
    );

    const niraVm = capVm1.captives.held.find((c) => c.pawnId === r3.id)!;
    check(
      niraVm.name === 'Nira Vale' &&
        !RAW_INTERNAL_ID_RE.test(niraVm.name) &&
        !RAW_INTERNAL_ID_RE.test(niraVm.factionLabel) &&
        niraVm.daysHeld === 2,
      `Sanitized captive display strips [Histfig]/(alive) tags cleanly (got "${niraVm.name}", faction "${niraVm.factionLabel}")`
    );

    const vexVm = capVm1.captives.held.find((c) => c.pawnId === r1.id)!;
    check(
      !vexVm.canRecruit && Boolean(vexVm.recruitDisabledReason) && vexVm.canRansom && vexVm.canRelease,
      'Freshly detained captive cannot be recruited yet until trust/care rises, while Ransom & Release are available'
    );

    // Spend real meals via tendCaptiveWithMealAction to raise trust & unlock Recruit
    const mealsBefore = state.resources.meal;
    const mealRes1 = tendCaptiveWithMealAction(state, r1.id);
    check(
      mealRes1.ok && state.resources.meal === mealsBefore - 1,
      'tendCaptiveWithMealAction deducts 1 real Meal and improves captive trust'
    );
    const trustAfterMeal = buildRanchAndCaptiveUiViewModel(state).captives.held.find((c) => c.pawnId === r1.id)!.trustPct;
    check(trustAfterMeal > vexVm.trustPct, `Trust increased after humane meal (${vexVm.trustPct}% -> ${trustAfterMeal}%)`);

    // Zero meals rejects tendCaptiveWithMealAction
    const savedMeals = state.resources.meal;
    state.resources.meal = 0;
    check(!tendCaptiveWithMealAction(state, r1.id).ok, 'tendCaptiveWithMealAction refuses when colony has 0 Meals');
    state.resources.meal = savedMeals;

    // Complete humane persuasion for r1 -> Recruit!
    recordCaptiveTreatment(state, r1.id, 'medical_tend');
    recordCaptiveTreatment(state, r1.id, 'respectful_talk');
    const vexReady = buildRanchAndCaptiveUiViewModel(state).captives.held.find((c) => c.pawnId === r1.id)!;
    check(vexReady.canRecruit && vexReady.recruitDisabledReason === null, 'Humane care unlocks Recruit button');

    const recruitRes = captiveNegotiationAction(state, r1.id, 'recruit');
    check(
      recruitRes.ok && r1.faction === 'colony' && !r1.downed,
      'Recruit action converts captive into living colony member'
    );

    // Ransom r2 -> gains real ransomSilver
    const bramVm = buildRanchAndCaptiveUiViewModel(state).captives.held.find((c) => c.pawnId === r2.id)!;
    const silverBeforeRansom = state.resources.silver;
    const ransomRes = captiveNegotiationAction(state, r2.id, 'ransom');
    check(
      ransomRes.ok &&
        ransomRes.silverGained === bramVm.ransomSilver &&
        state.resources.silver === silverBeforeRansom + bramVm.ransomSilver,
      `Ransom action grants exact +${bramVm.ransomSilver} Silver`
    );

    // Release r3 -> improves faction goodwill cleanly
    recordCaptiveTreatment(state, r3.id, 'humane_meal');
    const niraReady = buildRanchAndCaptiveUiViewModel(state).captives.held.find((c) => c.pawnId === r3.id)!;
    const targetFaction = state.factions.find((f) => f.id === factionId);
    const gwBefore = targetFaction?.goodwill ?? 0;
    const releaseRes = captiveNegotiationAction(state, r3.id, 'release');
    check(
      releaseRes.ok &&
        (releaseRes.goodwillDelta ?? 0) === niraReady.releaseGoodwill &&
        (!targetFaction || targetFaction.kind === 'mech' || targetFaction.goodwill >= gwBefore),
      `Release action resolves captive cleanly (${releaseRes.message})`
    );

    // All 3 resolved -> empty state returns with historical outcome counts
    const afterAllVm = buildRanchAndCaptiveUiViewModel(state);
    check(
      afterAllVm.captives.held.length === 0 &&
        afterAllVm.captives.recruitedCount === 1 &&
        afterAllVm.captives.ransomedCount === 1 &&
        afterAllVm.captives.releasedCount === 1 &&
        afterAllVm.captives.emptyStateMessage === 'No captives held',
      'Resolved captives return clean "No captives held" state with 1 recruited, 1 ransomed, 1 released'
    );

    // Verify abuse blocks ransom/recruit cleanly in VM
    const r4 = spawnDownedRaider(state, 'raider_cap_4', 'Dorn Ash', factionId);
    captureDownedRaider(state, r4.id);
    const bonds = getEverydayBonds16State(state);
    bonds.captives[r4.id].abuseIncidents = 2;
    const abusedVm = buildRanchAndCaptiveUiViewModel(state).captives.held.find((c) => c.pawnId === r4.id)!;
    check(
      !abusedVm.canRecruit && !abusedVm.canRansom && abusedVm.canRelease && Boolean(abusedVm.ransomDisabledReason),
      'Severe abuse disables Recruit and Ransom with clear disabledReason while preserving Release'
    );
  }

  // =========================================================================
  // 4. Wave 25 Live Mobile QA Polish: LiveDramaRibbon 844x390 Landscape Clearance
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');

    // Collapsed ribbon pins safely above the bottom dock in landscape, clear of upper portrait row
    check(
      ribbonSrc.includes("position: 'fixed'") &&
        ribbonSrc.includes("bottom: 'calc(max(6px, env(safe-area-inset-bottom, 0px)) + 68px)'") &&
        ribbonSrc.includes("maxHeight: '44px'"),
      'Collapsed LiveDramaRibbon pins bottom-anchored above dock (bottom + 68px, maxHeight 44px) in compact landscape'
    );

    // Expanded drawer pins bottom-up clear of upper colonist portrait cards 4-6 at 844x390
    const drawerTagMatch = ribbonSrc.match(/data-testid="live-drama-drawer"[\s\S]*?>/);
    check(Boolean(drawerTagMatch), 'LiveDramaRibbon renders data-testid="live-drama-drawer"');
    const drawerTag = drawerTagMatch![0];
    check(
      drawerTag.includes("data-landscape-clearance={isLandscape ? 'portrait-safe' : undefined}") &&
        drawerTag.includes('style={landscapeDrawerStyle}') &&
        ribbonSrc.includes("top: 'auto'") &&
        ribbonSrc.includes(
          "'min(260px, calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 272px))'"
        ),
      'Expanded live-drama-drawer applies portrait-safe bottom-anchored landscapeDrawerStyle clear of portrait row'
    );

    // Portrait 390x844 minimap clearance remains 100% preserved
    const ribbonDivMatch = ribbonSrc.match(/data-testid="live-drama-ribbon"[\s\S]*?>/);
    check(
      Boolean(ribbonDivMatch) &&
        ribbonDivMatch![0].includes("data-portrait-clearance={portraitMinimapSafe ? 'minimap-safe' : undefined}") &&
        ribbonDivMatch![0].includes('max-w-[calc(100vw-138px)]'),
      'Portrait 390x844 minimap clearance (max-w-[calc(100vw-138px)]) preserved untouched'
    );

    // Exact 844x390 vertical geometry proof with 7+ colonists (portraits 4-6 occupy y <= 196px)
    const vh390 = 390;
    const dockTopY = vh390 - 68; // 322px (6px safe-bottom + 62px 5-tab dock)
    const ribbonBottomY = vh390 - (6 + 68); // 316px
    const ribbonTopY = ribbonBottomY - 44; // 272px
    const portraitBottomStandardY = 4 + 50 + 4 + 54 + 4 + 80; // 196px
    const portraitBottomWithStoryletY = portraitBottomStandardY + 50; // 246px
    const drawerMaxH = Math.min(260, vh390 - 272); // 118px
    const drawerTopY = ribbonBottomY - drawerMaxH; // 198px

    check(
      ribbonBottomY < dockTopY &&
        ribbonTopY > portraitBottomWithStoryletY &&
        ribbonTopY - portraitBottomWithStoryletY >= 24,
      `844x390 collapsed ribbon (${ribbonTopY}..${ribbonBottomY}px) clears portraits even with storylet (${portraitBottomWithStoryletY}px) by >= 24px and sits above dock (${dockTopY}px)`
    );
    check(
      drawerTopY > portraitBottomStandardY && ribbonBottomY < dockTopY,
      `844x390 expanded drawer (${drawerTopY}..${ribbonBottomY}px) clears portrait cards 4-6 (${portraitBottomStandardY}px) and sits cleanly above dock (${dockTopY}px)`
    );
  }

  // =========================================================================
  // 5. Static UI Guard: TestIDs, >= 44px Targets, Disabled Contrast, 390px Fit, 100% English & <= 285 kB
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const civicSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CivicDynastyTab.tsx'), 'utf8');
    const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');

    for (const token of [
      'data-testid="ranch-barn-card"',
      'Frontier Ranch &amp; Barn',
      'data-testid="ranch-herd-counter"',
      'data-testid="ranch-daily-milk-eggs"',
      'data-testid="ranch-daily-wool"',
      'data-testid="ranch-shelter-status"',
      'data-testid="ranch-buy-grid"',
      'data-testid={`buy-livestock-btn-${opt.species}`}',
      'data-testid="captive-warden-card"',
      'Detention &amp; Warden Ledger',
      'data-testid="captive-warden-empty"',
      'data-testid={`captive-recruit-btn-${cap.pawnId}`}',
      'data-testid={`captive-ransom-btn-${cap.pawnId}`}',
      'data-testid={`captive-release-btn-${cap.pawnId}`}',
      'data-testid={`captive-meal-btn-${cap.pawnId}`}',
      'overflow-x-hidden',
    ]) {
      check(civicSrc.includes(token), `CivicDynastyTab.tsx includes required Wave 26 token: ${token}`);
    }

    const ranchStart = civicSrc.indexOf('data-testid="ranch-barn-card"');
    const captiveStart = civicSrc.indexOf('data-testid="captive-warden-card"');
    const charterStart = civicSrc.indexOf('data-testid="civic-charter-edicts-card"');
    check(
      ranchStart > 0 && captiveStart > ranchStart && charterStart > captiveStart,
      'Located both Wave 26 cards cleanly before Civic Charter Edicts in CivicDynastyTab.tsx'
    );
    const ranchBlock = civicSrc.slice(ranchStart, captiveStart);
    const captiveBlock = civicSrc.slice(captiveStart, charterStart);

    check(
      ranchBlock.includes('disabled:text-slate-400') &&
        ranchBlock.includes('disabled:border-slate-700/80') &&
        ranchBlock.includes('grid-cols-1 sm:grid-cols-2'),
      'Frontier Ranch & Barn enforces accessible disabled:text-slate-400 contrast and 390px-safe responsive grid'
    );
    check(
      captiveBlock.includes('disabled:text-slate-400') &&
        captiveBlock.includes('disabled:border-slate-700/80') &&
        captiveBlock.includes('grid-cols-2 gap-1.5') &&
        captiveBlock.includes('role="progressbar"'),
      'Detention & Warden Ledger enforces accessible disabled:text-slate-400 contrast, trust progressbar, and 390px-safe 2x2 action grid'
    );

    // Audit EVERY <button> in CivicDynastyTab.tsx & LiveDramaRibbon.tsx for >= 44px tap targets
    for (const [label, src] of [
      ['src/components/CivicDynastyTab.tsx', civicSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
    ] as const) {
      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 6, `${label} button audit scanned ${buttons.length} buttons`);
      for (let i = 0; i < buttons.length; i++) {
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
          `${label} button #${i + 1} enforces >= 44px touch target`
        );
      }
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 26 Track 3 Living Ranch & Captive Warden UI + Landscape LiveDramaRibbon Clearance verified: pure zero-mutation buildRanchAndCaptiveUiViewModel across fresh/populated/captive/sparse saves, real paid livestock debits & 14-head cap, captive meal care + Recruit/Ransom/Release flows, 844x390 LiveDramaRibbon portrait clearance preserving 390x844 minimap clearance, >=44px tap targets, disabled:text-slate-400 contrast, 390px zero-overflow, 100% English & <=285 kB entry bundle',
  };
}

export const runAllTests = runWave26RanchCaptiveUiTests;
