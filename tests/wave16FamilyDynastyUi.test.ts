import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFamilyDynastyUiViewModel,
  FAMILY_DYNASTY_EMPTY_STATE,
  FAMILY_GROWTH_EXPLANATION,
  toggleFamilyGrowthAction,
} from '../src/components/CivicDynastyTab';
import { buildPawnFamilyLineageViewModel } from '../src/components/CharacterProfileModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  resolveFamilyLifeStage,
  setFamilyGrowthOptIn,
  stepFamilyLegacyAndMentorship,
  type PawnWithFamilyMeta,
} from '../src/game/social/everydayBonds16';
import type { GameState, Pawn, StructureType } from '../src/game/types';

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

function makeFamilyUiColony(seed = 16022026): GameState {
  const state = runWithClock({ rng: seed, sequence: 96000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthcrest Watch',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      false,
      false,
      seed
    )
  );

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  state.groundItems = [];
  state.crashPods = [];
  state.projectiles = [];
  state.particles = [];
  state.decals = [];
  state.relationships = {};
  state.gameTime = 1440;
  state.day = 10;
  state.hour = 18;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.gameOver = false;
  state.victory = false;
  state.autopilot = { enabled: true, invite: false, pace: 'steady', focus: 'balanced' };

  const baseCrew = state.pawns.filter((p) => p.faction === 'colony' && !p.isPet).slice(0, 3);
  const names = ['Kael', 'Mina', 'Bram'];
  const traits = ['Kind', 'Industrious', 'Steadfast'];
  const weapons: Pawn['weapon'][] = ['rifle', 'pistol', 'knife'];

  state.pawns = baseCrew.map((src, i) => ({
    ...structuredClone(src),
    id: `w16_col_${i + 1}`,
    name: names[i],
    faction: 'colony',
    age: i === 2 ? 64 : 28 + i * 2,
    isYouth: false,
    x: 12.5 + i * 1.1,
    y: 12.5,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    drafted: false,
    food: 86,
    rest: 84,
    joy: 80,
    social: 82,
    mood: 84,
    targetMood: 84,
    mentalBreakUntil: 0,
    illness: null,
    scars: [],
    familyIds: [],
    mentorId: undefined,
    awayOnExpeditionId: null,
    speechBubble: null,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    thoughts: [],
    memories: [],
    trait: traits[i],
    traitDesc: `${traits[i]} frontier spirit`,
    weapon: weapons[i],
    hasArmor: false,
    skills: {
      shooting: i === 0 ? 10 : 4,
      melee: i === 2 ? 9 : 4,
      construction: i === 0 ? 10 : 5,
      mining: 5,
      growing: i === 1 ? 10 : 4,
      cooking: i === 1 ? 10 : 4,
      medical: i === 2 ? 12 : 4,
      intellectual: 5,
    },
  }));

  state.resources.meal = 30;
  state.resources.wood = 120;
  state.resources.steel = 60;
  state.resources.silver = 150;
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType): void {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  state.tiles[y][x].designation = 'none';
  state.tiles[y][x].blueprint = null;
}

function buildEnclosedShelter(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  bedCount: number
): void {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : 'wood_wall');
      } else {
        state.tiles[y][x].terrain = 'wood_floor';
        state.tiles[y][x].structure = null;
      }
    }
  }
  let placed = 0;
  for (let y = y0 + 1; y < y0 + h - 1 && placed < bedCount; y++) {
    for (let x = x0 + 1; x < x0 + w - 1 && placed < bedCount; x += 2) {
      putStruct(state, x, y, 'bed');
      placed += 1;
    }
  }
  markGridDirty(state);
}

function marrySpouses(state: GameState, a: Pawn, b: Pawn, opinion = 86): void {
  if (!state.relationships) state.relationships = {};
  if (!state.relationships[a.id]) state.relationships[a.id] = {};
  if (!state.relationships[b.id]) state.relationships[b.id] = {};
  state.relationships[a.id][b.id] = {
    opinion,
    status: 'spouse',
    archetype: 'lovers',
    bondLevel: 3,
    lastInteractAt: state.gameTime,
    sharedEvents: 15,
  };
  state.relationships[b.id][a.id] = {
    opinion,
    status: 'spouse',
    archetype: 'lovers',
    bondLevel: 3,
    lastInteractAt: state.gameTime,
    sharedEvents: 15,
  };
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

export function runWave16FamilyDynastyUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave16FamilyDynastyUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. Fresh Colony & Sparse Legacy Save Purity (Zero Mutations, Warm Empty State)
  // =========================================================================
  {
    const fresh = makeFamilyUiColony(160201);
    const vm = buildFamilyDynastyUiViewModel(fresh);

    check(
      (fresh as GameState & { everydayBonds16?: unknown }).everydayBonds16 === undefined,
      'buildFamilyDynastyUiViewModel is strictly pure and never allocates everydayBonds16'
    );
    check(
      vm.gen1FoundersCount === 3 && vm.gen2FrontierBornCount === 0 && vm.gen2PlusCount === 0,
      `Fresh colony counts 3 Gen-1 founders and 0 Gen-2 children (got gen1=${vm.gen1FoundersCount}, gen2=${vm.gen2FrontierBornCount})`
    );
    check(
      vm.activeCouplesCount === 0 &&
        vm.couples.length === 0 &&
        vm.parentChildLinks.length === 0 &&
        vm.mentorshipPairs.length === 0 &&
        vm.heirlooms.length === 0,
      'Fresh colony surfaces zero couples, lineage links, mentorship pairs, or heirlooms'
    );
    check(
      vm.isEmpty === true && vm.emptyStateMessage === FAMILY_DYNASTY_EMPTY_STATE,
      'Fresh colony exposes warm empty state before first couple or heirloom forms'
    );
    check(
      vm.familyGrowthOptIn === false &&
        vm.familyGrowthStatusLabel === 'Closed' &&
        vm.familyGrowthToggleLabel === 'Family Growth: Closed' &&
        vm.familyGrowthExplanation === FAMILY_GROWTH_EXPLANATION,
      'Fresh colony defaults Family Growth toggle to Closed with truthful explanation'
    );

    // Sparse legacy save safety
    const sparse = {
      colonyName: 'Legacy Camp',
      day: 1,
    } as unknown as GameState;
    const sparseVm = buildFamilyDynastyUiViewModel(sparse);
    check(
      sparseVm.isEmpty === true &&
        sparseVm.gen1FoundersCount === 0 &&
        sparseVm.familyGrowthStatusLabel === 'Closed',
      'Sparse legacy save builds family dynasty view-model cleanly without crashes'
    );
  }

  // =========================================================================
  // 2. Family Growth Opt-In Toggle, Bonded Couples, Gen-2 Child, Mentorship & Heirlooms
  // =========================================================================
  {
    const state = makeFamilyUiColony(160202);
    const [kael, mina, bram] = state.pawns;
    buildEnclosedShelter(state, 10, 10, 7, 6, 4);
    putStruct(state, 13, 13, 'campfire');
    kael.x = 12.5;
    kael.y = 12.5;
    mina.x = 13.4;
    mina.y = 12.5;
    bram.x = 14.1;
    bram.y = 12.5;
    marrySpouses(state, kael, mina, 86);

    const resourcesBefore = { ...state.resources };

    // Closed by default -> kinship oath, mentorship & heirloom work, but NO birth occurs
    const closedStep = stepFamilyLegacyAndMentorship(state);
    check(
      closedStep.birthBlockedReason === 'gates_closed' && !closedStep.childBornId,
      'Closed Family Growth strictly prevents frontier birth while allowing kinship/heirloom/mentorship'
    );
    const vmClosed = buildFamilyDynastyUiViewModel(state);
    check(
      vmClosed.activeCouplesCount === 1 &&
        vmClosed.couples[0].spouseNames.join(' & ') === 'Kael & Mina' &&
        vmClosed.heirlooms.length === 1 &&
        vmClosed.mentorshipPairs.length >= 1 &&
        vmClosed.isEmpty === false,
      'Dynasty UI VM surfaces bonded couple, named heirloom, and hearth mentorship even with growth Closed'
    );

    // 1-tap toggle Closed -> Open via toggleFamilyGrowthAction (wired to setFamilyGrowthOptIn)
    const toggleOpen = toggleFamilyGrowthAction(state);
    check(
      toggleOpen.ok && toggleOpen.enabled === true,
      'toggleFamilyGrowthAction flips Family Growth to Open'
    );
    const vmOpen = buildFamilyDynastyUiViewModel(state);
    check(
      vmOpen.familyGrowthOptIn === true &&
        vmOpen.familyGrowthStatusLabel === 'Open' &&
        vmOpen.familyGrowthToggleLabel === 'Family Growth: Open',
      'View-model reflects Family Growth: Open after toggling'
    );

    // Step next day with Family Growth Open -> sheltered couple welcomes Gen-2 child (zero free resources!)
    state.day += 1;
    const openStep = stepFamilyLegacyAndMentorship(state);
    check(
      Boolean(openStep.childBornId && openStep.childBornName),
      `Open Family Growth allows sheltered bonded couple to welcome Gen-2 child (blocked=${openStep.birthBlockedReason ?? 'none'})`
    );
    check(
      state.resources.wood === resourcesBefore.wood &&
        state.resources.steel === resourcesBefore.steel &&
        state.resources.meal === resourcesBefore.meal &&
        state.resources.silver === resourcesBefore.silver,
      'Family Growth birth grants ZERO free resources'
    );

    const vmWithChild = buildFamilyDynastyUiViewModel(state);
    check(
      vmWithChild.highestGeneration === 2 &&
        vmWithChild.gen1FoundersCount === 3 &&
        vmWithChild.gen2FrontierBornCount === 1 &&
        vmWithChild.gen2PlusCount === 1,
      `View-model surfaces 3 Gen-1 Founders and 1 Gen-2 Frontier-Born (got ${vmWithChild.gen1FoundersCount}/${vmWithChild.gen2FrontierBornCount})`
    );
    check(
      vmWithChild.parentChildLinks.length === 1 &&
        vmWithChild.parentChildLinks[0].childId === openStep.childBornId &&
        vmWithChild.parentChildLinks[0].generation === 2 &&
        vmWithChild.parentChildLinks[0].lifeStage === 'child' &&
        vmWithChild.parentChildLinks[0].lifeStageLabel === 'Child' &&
        vmWithChild.parentChildLinks[0].parentNames.includes('Kael') &&
        vmWithChild.parentChildLinks[0].parentNames.includes('Mina'),
      'View-model surfaces explicit Parent -> Child lineage link with Gen 2 · Child metadata'
    );
    check(
      vmWithChild.heirlooms.length === 1 &&
        vmWithChild.heirlooms[0].itemName.includes('Oath') &&
        vmWithChild.heirlooms[0].ownerName === 'Kael',
      `View-model surfaces named family heirloom (${vmWithChild.heirlooms[0]?.itemName})`
    );

    // Toggle back Open -> Closed via setFamilyGrowthOptIn & verify toggle lock on gameOver
    const closedResult = setFamilyGrowthOptIn(state, false);
    check(closedResult === false, 'setFamilyGrowthOptIn(state, false) returns false');
    check(
      buildFamilyDynastyUiViewModel(state).familyGrowthToggleLabel === 'Family Growth: Closed',
      'View-model returns to Family Growth: Closed after opt-out'
    );

    state.gameOver = true;
    const endedToggle = toggleFamilyGrowthAction(state);
    check(
      !endedToggle.ok && buildFamilyDynastyUiViewModel(state).canToggleFamilyGrowth === false,
      'Ended campaign locks Family Growth toggle safely'
    );
  }

  // =========================================================================
  // 3. CharacterProfileModal Lineage & Life-Stage Badges (child, youth, adult, elder + legacy saves)
  // =========================================================================
  {
    const state = makeFamilyUiColony(160203);
    const [kael, mina, bram] = state.pawns;
    buildEnclosedShelter(state, 10, 10, 7, 6, 4);
    putStruct(state, 13, 13, 'campfire');
    kael.x = 12.5;
    kael.y = 12.5;
    mina.x = 13.4;
    mina.y = 12.5;
    bram.x = 14.1;
    bram.y = 12.5;
    marrySpouses(state, kael, mina, 88);
    setFamilyGrowthOptIn(state, true);

    const stepRes = stepFamilyLegacyAndMentorship(state);
    const child = state.pawns.find((p) => p.id === stepRes.childBornId)!;
    check(Boolean(child), 'Gen-2 child exists for profile badge verification');

    // Gen 2 · Child
    const childVm = buildPawnFamilyLineageViewModel(state, child);
    check(
      childVm.generation === 2 &&
        childVm.lifeStage === 'child' &&
        childVm.badgeText === 'Gen 2 · Child' &&
        childVm.parents.length === 2 &&
        childVm.parents.some((p) => p.name === 'Kael') &&
        childVm.parents.some((p) => p.name === 'Mina') &&
        childVm.mentor?.name === 'Kael',
      `Gen-2 child profile displays "Gen 2 · Child", both parents, and mentor Kael (got "${childVm.badgeText}")`
    );

    // Gen 2 · Youth
    const youthClone: PawnWithFamilyMeta = {
      ...structuredClone(child),
      id: 'w16_youth_test',
      name: 'Wren',
      age: 15,
      isYouth: true,
      lifeStage: undefined,
      generation: 2,
    };
    check(
      resolveFamilyLifeStage(youthClone) === 'youth',
      'resolveFamilyLifeStage maps age 15 youth to "youth"'
    );
    const youthVm = buildPawnFamilyLineageViewModel(state, youthClone);
    check(
      youthVm.generation === 2 &&
        youthVm.lifeStage === 'youth' &&
        youthVm.badgeText === 'Gen 2 · Youth',
      `Youth profile displays "Gen 2 · Youth" (got "${youthVm.badgeText}")`
    );

    // Gen 1 · Adult (Kael holds named family heirloom + has child & wards)
    const kaelVm = buildPawnFamilyLineageViewModel(state, kael);
    check(
      kaelVm.generation === 1 &&
        kaelVm.lifeStage === 'adult' &&
        kaelVm.badgeText === 'Gen 1 · Adult' &&
        kaelVm.children.some((c) => c.id === child.id) &&
        kaelVm.namedHeirlooms.length >= 1 &&
        kaelVm.namedHeirlooms[0].role === 'holder' &&
        kaelVm.hasLineageDetails === true,
      `Founder adult profile displays "Gen 1 · Adult", child link, and held named family heirloom`
    );

    // Honoree partner (Mina sees heirloom honoring her + child link)
    const minaVm = buildPawnFamilyLineageViewModel(state, mina);
    check(
      minaVm.generation === 1 &&
        minaVm.badgeText === 'Gen 1 · Adult' &&
        minaVm.children.some((c) => c.id === child.id) &&
        minaVm.namedHeirlooms.some((h) => h.role === 'honoree'),
      'Spouse profile surfaces shared child and honored family heirloom'
    );

    // Gen 1 · Elder (Bram age 64)
    const bramVm = buildPawnFamilyLineageViewModel(state, bram);
    check(
      bramVm.generation === 1 &&
        bramVm.lifeStage === 'elder' &&
        bramVm.badgeText === 'Gen 1 · Elder',
      `Elder colonist profile displays "Gen 1 · Elder" (got "${bramVm.badgeText}")`
    );

    // Legacy save with missing age, generation, everydayBonds16, memorials -> zero crashes & pure
    const legacyState = {
      colonyName: 'Old Frontier',
      day: 2,
    } as unknown as GameState;
    const legacyPawn = {
      ...structuredClone(kael),
      age: undefined,
      isYouth: undefined,
      mentorId: undefined,
      origin: undefined,
    } as unknown as Pawn;
    delete (legacyPawn as PawnWithFamilyMeta).generation;
    delete (legacyPawn as PawnWithFamilyMeta).lifeStage;
    delete (legacyPawn as PawnWithFamilyMeta).parentIds;
    delete (legacyPawn as PawnWithFamilyMeta).heirloomWeaponName;

    const legacyVm = buildPawnFamilyLineageViewModel(legacyState, legacyPawn);
    check(
      legacyVm.generation === 1 &&
        legacyVm.lifeStage === 'adult' &&
        legacyVm.badgeText === 'Gen 1 · Adult' &&
        legacyVm.parents.length === 0 &&
        legacyVm.children.length === 0 &&
        legacyVm.namedHeirlooms.length === 0 &&
        (legacyState as GameState & { everydayBonds16?: unknown }).everydayBonds16 === undefined,
      'Legacy save without family metadata safely defaults to "Gen 1 · Adult" with zero mutation'
    );
  }

  // =========================================================================
  // 4. Static UI Audits: Required Landmarks, >= 44px Tap Targets, 390px Safety & 100% English
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const civicSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'CivicDynastyTab.tsx'),
      'utf8'
    );
    const profileSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'),
      'utf8'
    );

    for (const token of [
      'data-testid="family-dynasty-panel"',
      'Frontier Family Tree &amp; Generations',
      'Gen 1 Founders',
      'Gen 2 Frontier-Born',
      'data-testid="family-growth-toggle"',
      'setFamilyGrowthOptIn',
      'getFamilyTreeSummary',
      'resolveFamilyLifeStage',
      'data-testid="family-dynasty-empty"',
      'data-testid="family-dynasty-couples"',
      'data-testid="family-dynasty-lineage"',
      'data-testid="family-dynasty-mentorship"',
      'data-testid="family-dynasty-heirlooms"',
      'overflow-x-hidden',
    ]) {
      check(civicSrc.includes(token), `CivicDynastyTab.tsx includes required token: ${token}`);
    }

    for (const token of [
      'resolveFamilyLifeStage',
      'data-testid="profile-generation-stage-badge"',
      'data-testid="profile-overview-lineage"',
      'data-testid="profile-social-lineage"',
      'whitespace-nowrap shrink-0',
      'Family Lineage &amp; Heirlooms',
      'Family Lineage &amp; Mentorship',
    ]) {
      check(
        profileSrc.includes(token),
        `CharacterProfileModal.tsx includes required token: ${token}`
      );
    }

    // Audit EVERY <button> in CivicDynastyTab.tsx & CharacterProfileModal.tsx for >= 44px touch targets
    const civicButtons = extractJsxButtonOpenTags(civicSrc);
    check(civicButtons.length >= 14, `CivicDynastyTab.tsx button audit scanned ${civicButtons.length} buttons`);
    for (let i = 0; i < civicButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(civicButtons[i]),
        `CivicDynastyTab.tsx button #${i + 1} enforces >= 44px touch target`
      );
    }

    const profileButtons = extractJsxButtonOpenTags(profileSrc);
    check(
      profileButtons.length >= 25,
      `CharacterProfileModal.tsx button audit scanned ${profileButtons.length} buttons`
    );
    for (let i = 0; i < profileButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(profileButtons[i]),
        `CharacterProfileModal.tsx button #${i + 1} enforces >= 44px touch target`
      );
    }

    // 100% English UI check
    const strippedCivic = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const strippedProfile = profileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(strippedCivic), 'CivicDynastyTab.tsx is 100% English');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedProfile),
      'CharacterProfileModal.tsx is 100% English'
    );
  }

  return {
    assertions,
    detail:
      'Wave 16 Track 2 Frontier Family Tree UI, Family Growth Open/Closed toggle, and Character Profile Generation/Life-Stage & Lineage badges verified (fresh/legacy purity, Gen-2 birth with 0 free resources, child/youth/adult/elder badges, >=44px tap targets, 390px zero-overflow & 100% English)',
  };
}

export const runAllTests = runWave16FamilyDynastyUiTests;
