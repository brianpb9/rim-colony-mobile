import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFactionDiplomacyActionsViewModel,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { FactionState, GameState, Pawn } from '../src/game/types';
import {
  ALLIED_AID_COOLDOWN_DAYS,
  ALLIED_AID_GOODWILL_COST,
  ALLIED_AID_MIN_GOODWILL,
  ALLIED_RANGER_SQUAD_SIZE,
  DIPLOMATIC_GIFT_COOLDOWN_DAYS,
  dispatchDiplomaticGift,
  isAlliedRanger,
  requestAlliedAid,
} from '../src/game/world/world';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_UI_IDS =
  /\b(?:outlander_union|starfarer_guild|bloodclaw_pirates|mechanoid_hive|pirate_raiders|raw_food)\b/i;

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

function makeTestColony(seed = 250101, day = 5): GameState {
  const s = runWithClock({ rng: seed, sequence: 2510, remainder: 0 }, () =>
    createInitialGameState(
      'Bastion Reach',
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
  s.hour = 10;
  s.gameTime = day * SECONDS_PER_DAY;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        structure: null,
        blueprint: null,
        zone: 'none',
        designation: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy, landform: 'clearing' };
  s.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: cx + idx + 0.5,
      y: cy + 0.5,
      dead: false,
      downed: false,
      awayOnExpeditionId: undefined,
      path: [],
    });
  });
  Object.assign(s.resources, {
    wood: 100,
    stone: 60,
    steel: 45,
    raw_food: 20,
    meal: 24,
    medicine: 10,
    silver: 140,
  });
  markGridDirty(s);
  return s;
}

function addRaider(
  s: GameState,
  id: string,
  x: number,
  y: number,
  opts?: { withdrawingTribute?: boolean; downed?: boolean }
): Pawn {
  const r = createColonist(
    x,
    y,
    s.pawns.length + 1,
    'pistol',
    new Set(s.pawns.map((p) => p.name))
  );
  r.id = id;
  r.name = `Raider ${id}`;
  r.faction = 'raider';
  r.factionId = 'bloodclaw_pirates';
  r.dead = false;
  r.downed = Boolean(opts?.downed);
  r.fleeing = Boolean(opts?.withdrawingTribute);
  r.job = opts?.withdrawingTribute
    ? { type: 'move', label: 'Leaving with tribute' }
    : { type: 'attack', label: 'Raiding colony' };
  r.path = [];
  s.pawns.push(r);
  return r;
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

export function runWave25DiplomacyAlliesUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave25DiplomacyAlliesUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Model on Fresh, Pirate-Filtered & Legacy Saves
  // =========================================================================
  {
    const fresh = makeTestColony(250101, 2);
    delete (fresh as GameState & { worldDiplomacy?: unknown }).worldDiplomacy;

    // Also add synthetic permanentlyHostile and pirate_raiders entries to verify strict filtering
    const syntheticHostile: FactionState & { permanentlyHostile?: boolean } = {
      id: 'crimson_corsairs',
      name: 'Crimson Corsairs',
      kind: 'outlander',
      color: '#dc2626',
      goodwill: -80,
      strength: 6,
      description: 'Hostile corsairs.',
      permanentlyHostile: true,
    };
    const syntheticPirateId: FactionState = {
      id: 'pirate_raiders',
      name: 'Pirate Raiders',
      kind: 'outlander',
      color: '#ef4444',
      goodwill: -75,
      strength: 5,
      description: 'Bandit marauders.',
    };
    fresh.factions = [...(fresh.factions ?? []), syntheticHostile, syntheticPirateId];

    const before = JSON.stringify(fresh);
    const vm = buildFactionDiplomacyActionsViewModel(fresh);
    const after = JSON.stringify(fresh);

    check(
      before === after,
      'buildFactionDiplomacyActionsViewModel performs ZERO mutations on fresh/pre-Wave-24 GameState'
    );
    check(
      vm.factions.length === 2 &&
        vm.factions.some((f) => f.factionId === 'outlander_union') &&
        vm.factions.some((f) => f.factionId === 'starfarer_guild') &&
        !vm.factions.some(
          (f) =>
            f.factionId === 'bloodclaw_pirates' ||
            f.factionId === 'mechanoid_hive' ||
            f.factionId === 'pirate_raiders' ||
            f.factionId === 'crimson_corsairs'
        ),
      'View model includes only non-pirate/non-hostile factions (excludes pirates, mechanoids, pirate_raiders, and permanentlyHostile)'
    );

    const outlanderVm = vm.factions.find((f) => f.factionId === 'outlander_union')!;
    check(
      outlanderVm.giftOptions.length === 4 &&
        outlanderVm.giftOptions[0].resource === 'silver' &&
        outlanderVm.giftOptions[0].qty === 25 &&
        outlanderVm.giftOptions[0].label === '25 Silver' &&
        outlanderVm.giftOptions[1].resource === 'meal' &&
        outlanderVm.giftOptions[1].qty === 8 &&
        outlanderVm.giftOptions[1].label === '8 Meals' &&
        outlanderVm.giftOptions[2].resource === 'medicine' &&
        outlanderVm.giftOptions[2].qty === 3 &&
        outlanderVm.giftOptions[2].label === '3 Medicine' &&
        outlanderVm.giftOptions[3].resource === 'steel' &&
        outlanderVm.giftOptions[3].qty === 15 &&
        outlanderVm.giftOptions[3].label === '15 Steel',
      'Each eligible faction exposes exact 4 gift options: 25 Silver, 8 Meals, 3 Medicine, 15 Steel'
    );
    check(
      outlanderVm.giftOptions.every(
        (g) =>
          g.canAfford === true &&
          g.onCooldown === false &&
          g.cooldownDaysLeft === 0 &&
          g.canSend === true &&
          g.disabledReason === null
      ),
      'Affordable fresh colony gift options report canAfford=true, onCooldown=false, cooldownDaysLeft=0, disabledReason=null'
    );
    check(
      outlanderVm.alliedAid.isAlly === false &&
        outlanderVm.alliedAid.goodwillCost === ALLIED_AID_GOODWILL_COST &&
        outlanderVm.alliedAid.hasActiveRaid === false &&
        outlanderVm.alliedAid.onCooldown === false &&
        outlanderVm.alliedAid.cooldownDaysLeft === 0 &&
        outlanderVm.alliedAid.squadActive === false &&
        outlanderVm.alliedAid.canCallAid === false &&
        outlanderVm.alliedAid.statusLabel.includes('+65'),
      `Non-allied fresh faction reports isAlly=false, goodwillCost=18, canCallAid=false (got statusLabel="${outlanderVm.alliedAid.statusLabel}")`
    );

    // Unaffordable shortfall check (zero silver & medicine)
    const poor = makeTestColony(250102, 2);
    poor.resources.silver = 10;
    poor.resources.medicine = 1;
    const poorVm = buildFactionDiplomacyActionsViewModel(poor);
    const poorOutlander = poorVm.factions.find((f) => f.factionId === 'outlander_union')!;
    const silverOpt = poorOutlander.giftOptions.find((g) => g.resource === 'silver')!;
    const medOpt = poorOutlander.giftOptions.find((g) => g.resource === 'medicine')!;
    const steelOpt = poorOutlander.giftOptions.find((g) => g.resource === 'steel')!;
    check(
      !silverOpt.canAfford &&
        !silverOpt.canSend &&
        Boolean(silverOpt.disabledReason?.includes('Need 25 Silver')) &&
        !medOpt.canAfford &&
        !medOpt.canSend &&
        Boolean(medOpt.disabledReason?.includes('Need 3 Medicine')) &&
        steelOpt.canAfford &&
        steelOpt.canSend &&
        steelOpt.disabledReason === null,
      'Shortfall gift options disable cleanly with clear stock shortfall reason while affordable options stay enabled'
    );

    // Sparse legacy save with missing factions, resources, pawns, worldDiplomacy
    const sparse = {
      colonyName: 'Legacy Camp',
      day: 4,
      gameTime: 480,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildFactionDiplomacyActionsViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.factions.length === 0 &&
        sparseVm.hasActiveRaid === false &&
        sparseVm.squadActive === false &&
        sparseVm.allyCount === 0,
      'Sparse legacy save with undefined factions/resources/pawns/worldDiplomacy resolves safely with ZERO crashes or mutations'
    );
  }

  // =========================================================================
  // 2. Real Paid Gift Debit, Goodwill Rise & Per-Faction Cooldown Sync
  // =========================================================================
  {
    const s = makeTestColony(250103, 6);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    const guild = s.factions!.find((f) => f.id === 'starfarer_guild')!;
    outlander.goodwill = 20;
    guild.goodwill = 25;

    const silverBefore = s.resources.silver;
    const giftSilver = dispatchDiplomaticGift(s, 'outlander_union', 'silver', 25);
    check(
      giftSilver.ok &&
        s.resources.silver === silverBefore - 25 &&
        outlander.goodwill === 25 &&
        giftSilver.goodwillGain === 5,
      'Real 25 Silver gift deducts exact 25 Silver and raises Outlander Union goodwill 20 -> 25'
    );

    const vmAfterGift = buildFactionDiplomacyActionsViewModel(s);
    const outlanderAfter = vmAfterGift.factions.find((f) => f.factionId === 'outlander_union')!;
    const guildAfter = vmAfterGift.factions.find((f) => f.factionId === 'starfarer_guild')!;

    check(
      outlanderAfter.giftOnCooldown === true &&
        outlanderAfter.giftCooldownDaysLeft > 0 &&
        outlanderAfter.giftOptions.every(
          (g) =>
            g.onCooldown === true &&
            g.cooldownDaysLeft > 0 &&
            g.canSend === false &&
            Boolean(g.disabledReason?.includes('cooldown'))
        ),
      'After sending a gift, Outlander Union gift buttons enter cooldown cleanly'
    );
    check(
      guildAfter.giftOnCooldown === false &&
        guildAfter.giftCooldownDaysLeft === 0 &&
        guildAfter.giftOptions.every((g) => g.onCooldown === false && g.canSend === true),
      'Cooldown is strictly per-faction: Starfarer Guild remains ready for a gift caravan'
    );

    // Send 8 Meals to Starfarer Guild and verify real meal debit + goodwill rise
    const mealsBefore = s.resources.meal;
    const giftMeals = dispatchDiplomaticGift(s, 'starfarer_guild', 'meal', 8);
    check(
      giftMeals.ok &&
        s.resources.meal === mealsBefore - 8 &&
        guild.goodwill > 25 &&
        giftMeals.goodwillGain === 18,
      `Real 8 Meals gift deducts exact 8 Meals and raises Starfarer Guild goodwill by +18 (got +${giftMeals.goodwillGain})`
    );

    // Advance past 1-day cooldown -> Outlander Union unlocks again; test 3 Medicine & 15 Steel
    s.day += DIPLOMATIC_GIFT_COOLDOWN_DAYS;
    s.gameTime += DIPLOMATIC_GIFT_COOLDOWN_DAYS * SECONDS_PER_DAY;
    const vmUnlocked = buildFactionDiplomacyActionsViewModel(s);
    const outlanderUnlocked = vmUnlocked.factions.find((f) => f.factionId === 'outlander_union')!;
    check(
      outlanderUnlocked.giftOnCooldown === false &&
        outlanderUnlocked.giftCooldownDaysLeft === 0 &&
        outlanderUnlocked.giftOptions.every((g) => g.canSend === true),
      'Advancing past DIPLOMATIC_GIFT_COOLDOWN_DAYS clears gift cooldown cleanly'
    );

    const medBefore = s.resources.medicine;
    const giftMed = dispatchDiplomaticGift(s, 'outlander_union', 'medicine', 3);
    check(
      giftMed.ok && s.resources.medicine === medBefore - 3 && giftMed.goodwillGain === 11,
      'Real 3 Medicine gift deducts exact 3 Medicine and raises goodwill +11'
    );

    const steelBefore = s.resources.steel;
    const giftSteel = dispatchDiplomaticGift(s, 'starfarer_guild', 'steel', 15);
    check(
      giftSteel.ok && s.resources.steel === steelBefore - 15 && giftSteel.goodwillGain === 6,
      'Real 15 Steel gift deducts exact 15 Steel and raises goodwill +6'
    );

    // Max goodwill (+100) disables gifts cleanly
    outlander.goodwill = 100;
    s.day += 2;
    s.gameTime += 2 * SECONDS_PER_DAY;
    const vmMax = buildFactionDiplomacyActionsViewModel(s);
    const outlanderMax = vmMax.factions.find((f) => f.factionId === 'outlander_union')!;
    check(
      outlanderMax.atMaxGoodwill === true &&
        outlanderMax.giftOptions.every(
          (g) => !g.canSend && Boolean(g.disabledReason?.includes('+100'))
        ),
      'Faction at +100 maximum goodwill disables gift options with clear max-goodwill reason'
    );
  }

  // =========================================================================
  // 3. Allied Rangers View Model (Threshold, Peaceful, Truce Raider, Active Raid,
  //    Real Summon + Goodwill Debit, Squad Active & 4-Day Cooldown)
  // =========================================================================
  {
    const s = makeTestColony(250104, 10);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    const guild = s.factions!.find((f) => f.id === 'starfarer_guild')!;
    outlander.goodwill = ALLIED_AID_MIN_GOODWILL + 10; // 75 (Ally)
    guild.goodwill = ALLIED_AID_MIN_GOODWILL - 1; // 64 (Just below Ally threshold)

    // 3a. Peaceful map -> Ally cannot call aid yet
    const peacefulVm = buildFactionDiplomacyActionsViewModel(s);
    const outPeace = peacefulVm.factions.find((f) => f.factionId === 'outlander_union')!;
    const guildPeace = peacefulVm.factions.find((f) => f.factionId === 'starfarer_guild')!;
    check(
      outPeace.alliedAid.isAlly === true &&
        outPeace.alliedAid.hasActiveRaid === false &&
        outPeace.alliedAid.canCallAid === false &&
        outPeace.alliedAid.statusLabel === 'Ready During Raid' &&
        guildPeace.alliedAid.isAlly === false &&
        guildPeace.alliedAid.canCallAid === false,
      'Peaceful map shows Ready During Raid for Ally (+75) and Ally Required for +64 neighbor'
    );

    // 3b. Withdrawing tribute raider must NOT count as active raid
    const truceRaider = addRaider(s, 'truce_r1', 6.5, 6.5, { withdrawingTribute: true });
    const truceVm = buildFactionDiplomacyActionsViewModel(s);
    const outTruce = truceVm.factions.find((f) => f.factionId === 'outlander_union')!;
    check(
      truceVm.hasActiveRaid === false &&
        outTruce.alliedAid.hasActiveRaid === false &&
        outTruce.alliedAid.canCallAid === false,
      'Withdrawing tribute raider is strictly excluded from active raid state'
    );

    // 3c. Active non-withdrawing raider -> Allied faction becomes Ready to Deploy
    const activeRaider = addRaider(s, 'raid_r1', 8.5, 8.5);
    const raidVm = buildFactionDiplomacyActionsViewModel(s);
    const outRaid = raidVm.factions.find((f) => f.factionId === 'outlander_union')!;
    const guildRaid = raidVm.factions.find((f) => f.factionId === 'starfarer_guild')!;
    check(
      raidVm.hasActiveRaid === true &&
        raidVm.activeRaiderCount === 1 &&
        outRaid.alliedAid.isAlly === true &&
        outRaid.alliedAid.goodwillCost === 18 &&
        outRaid.alliedAid.hasActiveRaid === true &&
        outRaid.alliedAid.onCooldown === false &&
        outRaid.alliedAid.cooldownDaysLeft === 0 &&
        outRaid.alliedAid.squadActive === false &&
        outRaid.alliedAid.canCallAid === true &&
        outRaid.alliedAid.statusLabel === 'Ready to Deploy' &&
        guildRaid.alliedAid.canCallAid === false,
      'Active non-withdrawing raid enables Call Allied Rangers for Ally (+75) while keeping +64 locked'
    );

    // 3d. Summon real Allied Frontier Rangers via requestAlliedAid
    const gwBefore = outlander.goodwill;
    const aidRes = requestAlliedAid(s, 'outlander_union');
    const liveRangers = s.pawns.filter((p) => isAlliedRanger(p) && !p.dead);
    check(
      aidRes.ok &&
        aidRes.goodwillSpent === ALLIED_AID_GOODWILL_COST &&
        outlander.goodwill === gwBefore - ALLIED_AID_GOODWILL_COST &&
        aidRes.spawnedIds.length === ALLIED_RANGER_SQUAD_SIZE &&
        liveRangers.length === ALLIED_RANGER_SQUAD_SIZE,
      `requestAlliedAid debits exact ${ALLIED_AID_GOODWILL_COST} goodwill (${gwBefore} -> ${outlander.goodwill}) and spawns ${ALLIED_RANGER_SQUAD_SIZE} physical Allied Rangers`
    );

    // View model immediately reflects active squad & blocks double-summon even if guild hits Ally
    guild.goodwill = 80;
    const squadVm = buildFactionDiplomacyActionsViewModel(s);
    const outSquad = squadVm.factions.find((f) => f.factionId === 'outlander_union')!;
    const guildSquad = squadVm.factions.find((f) => f.factionId === 'starfarer_guild')!;
    check(
      squadVm.squadActive === true &&
        squadVm.activeRangerCount === ALLIED_RANGER_SQUAD_SIZE &&
        outSquad.alliedAid.squadActive === true &&
        outSquad.alliedAid.onCooldown === true &&
        outSquad.alliedAid.cooldownDaysLeft > 0 &&
        outSquad.alliedAid.canCallAid === false &&
        outSquad.alliedAid.statusLabel === 'Allied Rangers On Field' &&
        guildSquad.alliedAid.squadActive === true &&
        guildSquad.alliedAid.canCallAid === false,
      'Active Allied Ranger squad sets squadActive=true and blocks double-summoning across all factions'
    );

    // 3e. Clear rangers & old raid, raise Outlander goodwill back >= 65, spawn a NEW raid 2 days later -> cooldown active
    s.pawns = s.pawns.filter(
      (p) => !isAlliedRanger(p) && p.id !== activeRaider.id && p.id !== truceRaider.id
    );
    outlander.goodwill = 75;
    s.day += 2;
    s.gameTime += 2 * SECONDS_PER_DAY;
    addRaider(s, 'raid_r2', 9.5, 9.5);
    const cdVm = buildFactionDiplomacyActionsViewModel(s);
    const outCd = cdVm.factions.find((f) => f.factionId === 'outlander_union')!;
    const guildCd = cdVm.factions.find((f) => f.factionId === 'starfarer_guild')!;
    check(
      outCd.alliedAid.isAlly === true &&
        outCd.alliedAid.hasActiveRaid === true &&
        outCd.alliedAid.squadActive === false &&
        outCd.alliedAid.onCooldown === true &&
        outCd.alliedAid.cooldownDaysLeft >= 1.9 &&
        outCd.alliedAid.canCallAid === false &&
        outCd.alliedAid.statusLabel.includes('Regrouping') &&
        guildCd.alliedAid.canCallAid === true,
      `2 days after aid, Outlander Union shows regrouping cooldown (${outCd.alliedAid.cooldownDaysLeft}d) while Starfarer Guild is Ready to Deploy`
    );

    // 3f. Advance past 4-day cooldown -> Outlander Union Ready to Deploy again
    s.day += ALLIED_AID_COOLDOWN_DAYS;
    s.gameTime += ALLIED_AID_COOLDOWN_DAYS * SECONDS_PER_DAY;
    const readyAgainVm = buildFactionDiplomacyActionsViewModel(s);
    const outReadyAgain = readyAgainVm.factions.find((f) => f.factionId === 'outlander_union')!;
    check(
      outReadyAgain.alliedAid.onCooldown === false &&
        outReadyAgain.alliedAid.cooldownDaysLeft === 0 &&
        outReadyAgain.alliedAid.canCallAid === true &&
        outReadyAgain.alliedAid.statusLabel === 'Ready to Deploy',
      'Advancing past ALLIED_AID_COOLDOWN_DAYS restores Allied Rangers to Ready to Deploy'
    );

    // 3g. Clean English & zero raw IDs across all user-facing strings in view model
    const visibleStrings: string[] = [];
    for (const fac of [
      ...peacefulVm.factions,
      ...raidVm.factions,
      ...squadVm.factions,
      ...cdVm.factions,
    ]) {
      visibleStrings.push(fac.factionName, fac.stanceLabel, fac.signedGoodwill, fac.alliedAid.statusLabel);
      if (fac.alliedAid.disabledReason) visibleStrings.push(fac.alliedAid.disabledReason);
      for (const g of fac.giftOptions) {
        visibleStrings.push(g.label);
        if (g.disabledReason) visibleStrings.push(g.disabledReason);
      }
    }
    const combinedVisible = visibleStrings.join(' | ');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(combinedVisible) && !FORBIDDEN_RAW_UI_IDS.test(combinedVisible),
      'All visible strings produced by buildFactionDiplomacyActionsViewModel are 100% English with zero raw IDs'
    );
  }

  // =========================================================================
  // 4. Static UI Audit: data-testid, Wave 24 Wiring, >=44px Touch Targets,
  //    disabled:text-slate-400, 390px Wrap, 100% English & <=285 kB Entry JS
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const worldSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    const panelStart = worldSrc.indexOf('data-testid="faction-diplomacy-actions"');
    const panelEnd = worldSrc.indexOf('data-testid="world-favors-demands"', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'WorldModal.tsx renders data-testid="faction-diplomacy-actions" inside Factions & Market tab'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    // Wiring to Wave 24 engine + parent callback
    check(
      worldSrc.includes('dispatchDiplomaticGift(state, factionId, resource, qty)') &&
        worldSrc.includes('requestAlliedAid(state, factionId)') &&
        panelBlock.includes('handleSendDiplomaticGift(fac.factionId, gift.resource, gift.qty)') &&
        panelBlock.includes('handleRequestAlliedAid(fac.factionId)'),
      'WorldModal wires 1-tap Send Gift & Call Allied Rangers buttons directly to Wave 24 dispatchDiplomaticGift & requestAlliedAid'
    );

    // Exact visible copy & 390px zero-overflow layout
    check(
      panelBlock.includes('Send Gift') &&
        panelBlock.includes('Call Allied Rangers (-{fac.alliedAid.goodwillCost} Goodwill)') &&
        panelBlock.includes('grid-cols-1 md:grid-cols-2') &&
        panelBlock.includes('flex-wrap') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words'),
      'faction-diplomacy-actions renders Send Gift & Call Allied Rangers (-18 Goodwill) with 390px wrap-safe zero-overflow layout'
    );

    // Accessible disabled contrast & >= 44px touch targets on every button in the section
    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 2,
      `Audited interactive buttons in faction-diplomacy-actions (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `faction-diplomacy-actions button #${i + 1} enforces >= 44px touch target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `faction-diplomacy-actions button #${i + 1} uses accessible disabled:text-slate-400 slate contrast`
      );
    }

    // 100% English & zero raw faction/resource IDs in JSX section
    const strippedBlock = panelBlock
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedBlock) && !FORBIDDEN_RAW_UI_IDS.test(strippedBlock),
      'faction-diplomacy-actions JSX is 100% English with zero raw faction/resource IDs'
    );

    // Preserve all existing WorldModal panels
    check(
      worldSrc.includes('data-testid="frontier-relics-panel"') &&
        worldSrc.includes('data-testid="frontier-frontline-panel"') &&
        worldSrc.includes('data-testid="world-trade-pulse"') &&
        worldSrc.includes('data-testid="frontier-mystery-panel"') &&
        worldSrc.includes('data-testid="echo-dynasty-panel"'),
      'Zero regressions to existing WorldModal panels (Relics, Frontline Wire, Trade Pulse, Mystery, Echo Dynasty)'
    );

    // Entry JS bundle budget check (<= 285 kB)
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
      'Wave 25 Track 1 Frontier Diplomacy, Gift Caravan & Call Allied Rangers UI verified: pure zero-mutation buildFactionDiplomacyActionsViewModel across fresh/allied/raid/truce/cooldown/pirate/legacy saves, real paid gift debits (25 Silver / 8 Meals / 3 Medicine / 15 Steel) + goodwill rise + per-faction cooldown, real Allied Ranger summon (-18 Goodwill, 2 physical rangers, squad-active & 4-day cooldown sync), >=44px touch targets, disabled:text-slate-400 contrast, 390px zero-overflow layout, 100% English, zero raw IDs & <=285 kB entry JS',
  };
}

export const runAllTests = runWave25DiplomacyAlliesUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const res = runWave25DiplomacyAlliesUiTests();
  console.log(`PASS wave25DiplomacyAlliesUi (${res.assertions} assertions): ${res.detail}`);
}
