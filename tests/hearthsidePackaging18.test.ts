import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HEARTHSIDE_COSMETIC_PACK,
  HEARTHSIDE_DISCLOSURE,
  HEARTHSIDE_PACK_ID,
  MAX_CROSS_DEVICE_SAVE_BYTES,
  applyHearthsideCosmeticTheme,
  auditMobileReleaseReadiness,
  canOfferHearthside,
  endHearthsideTrial,
  exportHearthsideOwnershipBackup,
  getActiveHearthsideVisuals,
  recordLocalHearthsideOwnership,
  resetHearthsideSessionStorage,
  restoreHearthsideOwnership,
  startHearthsideTrial,
  verifyCrossDeviceSaveTransfer,
  verifyHearthsideZeroAdvantage,
  type HearthsideThemeId,
} from '../src/game/hearthsideShop';
import {
  HearthsidePreviewModal,
  buildHearthsideModalViewModel,
} from '../src/components/HearthsidePreviewModal';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveGame,
} from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return process.cwd();
}

function listFilesRecursive(baseDir: string, currentDir = baseDir): string[] {
  if (!fs.existsSync(currentDir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(baseDir, full));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

function buildCalmColony(seed = 185301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Hearthside Glen',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    true,
    false,
    false,
    false,
    seed
  );

  state.gameOver = false;
  state.victory = false;
  state.pauseReason = null;
  state.pendingRaidNegotiation = null;
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.memorials = [];
  state.day = 5;
  state.hour = 10;
  state.gameTime = 600;
  state.resources.meal = 14;
  state.resources.raw_food = 24;
  state.resources.wood = 120;
  state.resources.steel = 80;
  state.resources.silver = 150;

  // Keep only calm, healthy colony pawns and zero fires
  state.pawns = state.pawns
    .filter((p) => p.faction === 'colony')
    .map((p) => ({
      ...p,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      food: 90,
      rest: 88,
      mood: 76,
      mourning: undefined,
      job: { type: 'idle', label: 'Idle' },
      bodyParts: p.bodyParts
        ? Object.fromEntries(
            Object.entries(p.bodyParts).map(([slot, part]) => [
              slot,
              { ...part, hp: part.maxHp, bleeding: 0, status: 'healthy' as const },
            ])
          ) as Pawn['bodyParts']
        : undefined,
    }));

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.fire = 0;
    }
  }

  return state;
}

export async function runHearthsidePackaging18Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`hearthsidePackaging18 failed: ${label}`);
    assertions++;
  };

  resetHearthsideSessionStorage(true);

  // ---------------------------------------------------------------------------
  // 1. Strict Zero Gameplay/Combat/Resource Bonus & Immutability Invariant
  // ---------------------------------------------------------------------------
  const expectedThemeIds: HearthsideThemeId[] = [
    'amber_lanterns',
    'carved_cedar_trim',
    'woven_hearth_rugs',
    'frontier_crest_banners',
  ];
  check(HEARTHSIDE_COSMETIC_PACK.id === HEARTHSIDE_PACK_ID, 'pack id matches constant');
  check(HEARTHSIDE_COSMETIC_PACK.billingEnabled === false, 'live billing strictly disabled on pack');
  check(HEARTHSIDE_COSMETIC_PACK.combatBonus === 0, 'pack combatBonus strictly 0');
  check(HEARTHSIDE_COSMETIC_PACK.survivalBonus === 0, 'pack survivalBonus strictly 0');
  check(HEARTHSIDE_COSMETIC_PACK.resourceBonus === 0, 'pack resourceBonus strictly 0');
  check(Object.isFrozen(HEARTHSIDE_COSMETIC_PACK), 'HEARTHSIDE_COSMETIC_PACK is frozen');
  check(Object.isFrozen(HEARTHSIDE_COSMETIC_PACK.themes), 'themes array is frozen');
  check(
    HEARTHSIDE_COSMETIC_PACK.themes.length === expectedThemeIds.length,
    'pack defines exactly 4 Hearthside visual themes'
  );
  for (const id of expectedThemeIds) {
    const theme = HEARTHSIDE_COSMETIC_PACK.themes.find((t) => t.id === id);
    check(Boolean(theme), `theme ${id} exists in HEARTHSIDE_COSMETIC_PACK`);
    check(Object.isFrozen(theme), `theme ${id} is deeply frozen`);
    check(theme?.combatBonus === 0, `theme ${id} combatBonus strictly 0`);
    check(theme?.survivalBonus === 0, `theme ${id} survivalBonus strictly 0`);
    check(theme?.resourceBonus === 0, `theme ${id} resourceBonus strictly 0`);
  }

  const zeroAdvValid = verifyHearthsideZeroAdvantage(HEARTHSIDE_COSMETIC_PACK);
  check(zeroAdvValid.ok && zeroAdvValid.violations.length === 0, 'zero-advantage invariant passes for real pack');
  const zeroAdvBad = verifyHearthsideZeroAdvantage({
    billingEnabled: true,
    combatBonus: 5,
    survivalBonus: 0,
    resourceBonus: 2,
    themes: [{ id: 'pay_to_win', combatBonus: 10, survivalBonus: 1, resourceBonus: 0 }],
  });
  check(!zeroAdvBad.ok && zeroAdvBad.violations.length >= 4, 'zero-advantage validator catches pay-to-win or live billing');

  // ---------------------------------------------------------------------------
  // 2. Ethical Offer Guard (`canOfferHearthside`) — All Crisis/Injury/Loss Blocks
  // ---------------------------------------------------------------------------
  const calm = buildCalmColony();
  const calmGuard = canOfferHearthside(calm);
  check(calmGuard.allowed === true && calmGuard.blockedReasons.length === 0, 'calm healthy colony allows Hearthside preview');

  // 2a. Injury threshold (< 85% maxHp blocks, === 85% allowed)
  const injuredColony = buildCalmColony();
  injuredColony.pawns[0].maxHp = 100;
  injuredColony.pawns[0].hp = 84;
  const injuredGuard = canOfferHearthside(injuredColony);
  check(
    !injuredGuard.allowed && injuredGuard.blockedReasons.includes('colonist_injured'),
    'colonist below 85% HP blocks Hearthside offer'
  );
  const blockedTrialOnInjury = startHearthsideTrial(injuredColony, 'amber_lanterns', { nowMs: 10_000 });
  check(!blockedTrialOnInjury.ok && blockedTrialOnInjury.reason === 'blocked_by_ethical_guard', 'startHearthsideTrial blocked when colonist injured');

  const thresholdColony = buildCalmColony();
  thresholdColony.pawns[0].maxHp = 100;
  thresholdColony.pawns[0].hp = 85;
  check(canOfferHearthside(thresholdColony).allowed === true, 'colonist at exactly 85% HP is not blocked');

  // 2b. Bleeding (pawn-level and limb-level)
  const bleedingColony = buildCalmColony();
  bleedingColony.pawns[0].bleeding = 0.25;
  const bleedingGuard = canOfferHearthside(bleedingColony);
  check(
    !bleedingGuard.allowed && bleedingGuard.blockedReasons.includes('colonist_bleeding'),
    'bleeding colonist blocks Hearthside offer'
  );

  const limbBleedingColony = buildCalmColony();
  limbBleedingColony.pawns[0].bodyParts = {
    head: { slot: 'head', hp: 30, maxHp: 30, status: 'healthy', bleeding: 0, treated: true },
    torso: { slot: 'torso', hp: 40, maxHp: 40, status: 'healthy', bleeding: 0, treated: true },
    left_arm: { slot: 'left_arm', hp: 20, maxHp: 20, status: 'wounded', bleeding: 0.4, treated: false },
    right_arm: { slot: 'right_arm', hp: 20, maxHp: 20, status: 'healthy', bleeding: 0, treated: true },
    left_leg: { slot: 'left_leg', hp: 25, maxHp: 25, status: 'healthy', bleeding: 0, treated: true },
    right_leg: { slot: 'right_leg', hp: 25, maxHp: 25, status: 'healthy', bleeding: 0, treated: true },
  };
  check(
    !canOfferHearthside(limbBleedingColony).allowed &&
      canOfferHearthside(limbBleedingColony).blockedReasons.includes('colonist_bleeding'),
    'limb-level bleeding blocks Hearthside offer'
  );

  // 2c. Downed colonist
  const downedColony = buildCalmColony();
  downedColony.pawns[0].downed = true;
  const downedGuard = canOfferHearthside(downedColony);
  check(!downedGuard.allowed && downedGuard.blockedReasons.includes('colonist_downed'), 'downed colonist blocks Hearthside offer');

  // 2d. Recently died colonist (corpse, recent memorial, mourning) vs old memorial
  const corpseColony = buildCalmColony();
  corpseColony.pawns[0].dead = true;
  check(
    !canOfferHearthside(corpseColony).allowed &&
      canOfferHearthside(corpseColony).blockedReasons.includes('colonist_recently_died'),
    'unburied dead colonist blocks Hearthside offer'
  );

  const recentMemorialColony = buildCalmColony();
  recentMemorialColony.day = 8;
  recentMemorialColony.memorials = [
    {
      id: 'mem_1',
      name: 'Kira',
      backstory: 'Scout',
      trait: 'Brave',
      joinedDay: 1,
      diedDay: 7,
      causeOfDeath: 'Raid wounds',
      epitaph: 'Held the eastern gate.',
    },
  ];
  check(
    !canOfferHearthside(recentMemorialColony).allowed &&
      canOfferHearthside(recentMemorialColony).blockedReasons.includes('colonist_recently_died'),
    'recent memorial within 2 days blocks Hearthside offer'
  );

  const oldMemorialColony = buildCalmColony();
  oldMemorialColony.day = 15;
  oldMemorialColony.memorials = [
    {
      id: 'mem_old',
      name: 'Kira',
      backstory: 'Scout',
      trait: 'Brave',
      joinedDay: 1,
      diedDay: 3,
      causeOfDeath: 'Raid wounds',
      epitaph: 'Remembered fondly.',
    },
  ];
  check(canOfferHearthside(oldMemorialColony).allowed === true, 'distant past memorial does not permanently block offers');

  const mourningColony = buildCalmColony();
  mourningColony.pawns[0].mourning = { otherId: 'fallen_1', until: mourningColony.gameTime + 120 };
  check(
    !canOfferHearthside(mourningColony).allowed &&
      canOfferHearthside(mourningColony).blockedReasons.includes('colonist_recently_died'),
    'actively mourning colonist blocks Hearthside offer'
  );

  // 2e. Active raid crisis
  const raidColony = buildCalmColony();
  raidColony.pawns.push({
    ...raidColony.pawns[0],
    id: 'raider_active_1',
    name: 'Raider',
    faction: 'raider',
    dead: false,
    fleeing: false,
  });
  check(
    !canOfferHearthside(raidColony).allowed &&
      canOfferHearthside(raidColony).blockedReasons.includes('raid_active'),
    'living raider on map blocks Hearthside offer'
  );

  const raidPauseColony = buildCalmColony();
  raidPauseColony.pauseReason = 'raid';
  check(
    !canOfferHearthside(raidPauseColony).allowed &&
      canOfferHearthside(raidPauseColony).blockedReasons.includes('raid_active'),
    'raid pauseReason blocks Hearthside offer'
  );

  // 2f. Active fire crisis
  const fireColony = buildCalmColony();
  fireColony.tiles[5][5].fire = 0.7;
  check(
    !canOfferHearthside(fireColony).allowed &&
      canOfferHearthside(fireColony).blockedReasons.includes('fire_active'),
    'active tile fire blocks Hearthside offer'
  );

  // 2g. Starvation crisis
  const starvingPawnColony = buildCalmColony();
  starvingPawnColony.pawns[0].food = 12;
  check(
    !canOfferHearthside(starvingPawnColony).allowed &&
      canOfferHearthside(starvingPawnColony).blockedReasons.includes('starvation_crisis'),
    'starving colonist blocks Hearthside offer'
  );

  const emptyPantryColony = buildCalmColony();
  emptyPantryColony.resources.meal = 0;
  emptyPantryColony.resources.raw_food = 0;
  check(
    !canOfferHearthside(emptyPantryColony).allowed &&
      canOfferHearthside(emptyPantryColony).blockedReasons.includes('starvation_crisis'),
    'zero colony food reserves blocks Hearthside offer'
  );

  // 2h. Colony lost
  const lostColony = buildCalmColony();
  lostColony.gameOver = true;
  const lostGuard = canOfferHearthside(lostColony);
  check(!lostGuard.allowed && lostGuard.blockedReasons.includes('colony_lost'), 'gameOver colony blocks Hearthside offer');

  const noSurvivorsColony = buildCalmColony();
  noSurvivorsColony.pawns = [];
  check(
    !canOfferHearthside(noSurvivorsColony).allowed &&
      canOfferHearthside(noSurvivorsColony).blockedReasons.includes('colony_lost'),
    'zero living colonists blocks Hearthside offer'
  );

  // ---------------------------------------------------------------------------
  // 3. Try-Before-Buy + Theme Switch + Revert + Expiry + Ownership Restore
  // ---------------------------------------------------------------------------
  resetHearthsideSessionStorage(true);
  const trialColony = buildCalmColony(185309);
  const resourcesBefore = JSON.stringify(trialColony.resources);
  const pawnStatsBefore = JSON.stringify(
    trialColony.pawns.map((p) => ({ hp: p.hp, maxHp: p.maxHp, skills: p.skills, weapon: p.weapon, hasArmor: p.hasArmor }))
  );

  const t0 = 1_700_000_000_000;
  // Unowned theme cannot be applied before starting trial
  const unownedBeforeTrial = applyHearthsideCosmeticTheme(trialColony, 'carved_cedar_trim', { nowMs: t0 });
  check(
    !unownedBeforeTrial.ok && unownedBeforeTrial.reason === 'theme_not_owned_or_trial_inactive',
    'cannot apply unowned theme when trial is inactive'
  );

  // Start try-before-buy trial
  const started = startHearthsideTrial(trialColony, 'amber_lanterns', { nowMs: t0, durationMs: 60_000 });
  check(started.ok, 'startHearthsideTrial succeeds on calm colony');
  check(started.visuals.mode === 'trial', 'active visuals mode is trial');
  check(started.visuals.activeThemeId === 'amber_lanterns', 'trial activates amber_lanterns');
  check(started.visuals.trialRemainingMs === 60_000, 'trial remaining duration matches');
  check(
    started.visuals.combatBonus === 0 &&
      started.visuals.survivalBonus === 0 &&
      started.visuals.resourceBonus === 0,
    'trial visuals strictly enforce zero combat/survival/resource bonuses'
  );

  // Switch preview accents during active trial
  for (const themeId of expectedThemeIds) {
    const applied = applyHearthsideCosmeticTheme(trialColony, themeId, { nowMs: t0 + 5_000 });
    check(applied.ok && applied.visuals.activeThemeId === themeId, `trial preview switches cleanly to ${themeId}`);
  }

  // Verify trial expiry automatically reverts visuals
  const afterExpiry = getActiveHearthsideVisuals(trialColony, t0 + 60_001);
  check(afterExpiry.mode === 'none' && afterExpiry.activeThemeId === null, 'expired trial reverts visuals to none');

  // Verify explicit endHearthsideTrial reverts cleanly
  const restarted = startHearthsideTrial(trialColony, 'woven_hearth_rugs', { nowMs: t0 + 70_000, durationMs: 60_000 });
  check(restarted.ok && restarted.visuals.activeThemeId === 'woven_hearth_rugs', 'trial can be restarted cleanly');
  const ended = endHearthsideTrial(trialColony, { nowMs: t0 + 75_000 });
  check(ended.ok && ended.visuals.mode === 'none' && ended.visuals.activeThemeId === null, 'endHearthsideTrial reverts visuals to default');

  // Record local ownership -> export backup -> clear session -> restore ownership round-trip
  const ownedRec = recordLocalHearthsideOwnership(['amber_lanterns', 'woven_hearth_rugs'], trialColony, {
    receiptToken: 'local-preview-receipt-01',
    nowMs: t0 + 80_000,
  });
  check(ownedRec.ok && ownedRec.visuals.ownedThemeIds.length === 2, 'local ownership recorded without billing');
  const backupJson = exportHearthsideOwnershipBackup(trialColony);

  // Apply owned theme, start a trial of an unowned theme, then end trial -> should revert to owned theme!
  const applyOwned = applyHearthsideCosmeticTheme(trialColony, 'amber_lanterns', { nowMs: t0 + 81_000 });
  check(applyOwned.ok && applyOwned.visuals.mode === 'owned', 'owned theme activates in owned mode');
  const previewOther = startHearthsideTrial(trialColony, 'frontier_crest_banners', { nowMs: t0 + 82_000, durationMs: 60_000 });
  check(
    previewOther.ok &&
      previewOther.visuals.mode === 'trial' &&
      previewOther.visuals.activeThemeId === 'frontier_crest_banners',
    'can preview unowned theme while owning another'
  );
  const revertToOwned = endHearthsideTrial(trialColony, { nowMs: t0 + 83_000 });
  check(
    revertToOwned.ok &&
      revertToOwned.visuals.mode === 'owned' &&
      revertToOwned.visuals.activeThemeId === 'amber_lanterns',
    'ending trial reverts cleanly to previously active owned theme'
  );

  // Wipe session storage (preserving device ownership backup) and restore on a brand-new colony
  resetHearthsideSessionStorage(false);
  const freshColony = buildCalmColony(185315);
  const restoredFromDevice = restoreHearthsideOwnership(freshColony, undefined, { nowMs: t0 + 90_000 });
  check(
    restoredFromDevice.ok &&
      restoredFromDevice.restored &&
      restoredFromDevice.ownedThemeIds.includes('amber_lanterns') &&
      restoredFromDevice.ownedThemeIds.includes('woven_hearth_rugs'),
    'restoreHearthsideOwnership restores ownership from local backup store'
  );

  // Full wipe + restore from exported backup JSON string
  resetHearthsideSessionStorage(true);
  const freshColony2 = buildCalmColony(185316);
  const restoredFromBackup = restoreHearthsideOwnership(freshColony2, backupJson, { nowMs: t0 + 95_000 });
  check(
    restoredFromBackup.ok &&
      restoredFromBackup.restored &&
      restoredFromBackup.ownedThemeIds.length === 2,
    'restoreHearthsideOwnership restores ownership from exported JSON backup'
  );

  // Invalid backup & empty restore degrade safely
  resetHearthsideSessionStorage(true);
  const emptyColony = buildCalmColony(185317);
  const noRecord = restoreHearthsideOwnership(emptyColony);
  check(noRecord.ok && !noRecord.restored && noRecord.ownedThemeIds.length === 0, 'restore with no backup returns graceful empty result');
  const badBackup = restoreHearthsideOwnership(emptyColony, '{not-json');
  check(!badBackup.ok && badBackup.reason === 'invalid_backup_payload', 'invalid backup JSON fails gracefully');

  // Verify ZERO combat/resource/stat mutations across entire trial + restore lifecycle
  check(JSON.stringify(trialColony.resources) === resourcesBefore, 'Hearthside lifecycle never mutates colony resources');
  check(
    JSON.stringify(
      trialColony.pawns.map((p) => ({ hp: p.hp, maxHp: p.maxHp, skills: p.skills, weapon: p.weapon, hasArmor: p.hasArmor }))
    ) === pawnStatsBefore,
    'Hearthside lifecycle never mutates colonist HP, skills, weapons, or armor'
  );

  // ---------------------------------------------------------------------------
  // 4. Save / Reload Safety & < 120 KB Save Transfer Verification
  // ---------------------------------------------------------------------------
  resetHearthsideSessionStorage(true);
  const saveColony = buildCalmColony(185320);
  saveColony.colonyId = 'hearthside_qa_save_slot';
  recordLocalHearthsideOwnership(['carved_cedar_trim'], saveColony, { nowMs: t0 });
  applyHearthsideCosmeticTheme(saveColony, 'carved_cedar_trim', { nowMs: t0 + 1_000 });

  const saveRes = saveGame(saveColony);
  check(saveRes.ok, 'saveGame succeeds with Hearthside cosmetic state attached');
  const exportedSave = exportSaveJson(saveColony.colonyId);
  check(typeof exportedSave === 'string' && exportedSave.length > 100, 'exportSaveJson returns valid save payload');

  const transferCheck = verifyCrossDeviceSaveTransfer(exportedSave!);
  check(
    transferCheck.ok &&
      transferCheck.bytes < MAX_CROSS_DEVICE_SAVE_BYTES &&
      !transferCheck.hasSecretLeak,
    `exported colony save (${transferCheck.bytes} bytes) passes < 120 KB cross-device transfer check with zero leaks`
  );

  // Clear local Hearthside session key, reload save slot, verify theme persisted inside save safely
  resetHearthsideSessionStorage(true);
  const reloaded = loadSaveSlot(saveColony.colonyId);
  check(reloaded !== null, 'loadSaveSlot reloads saved colony cleanly');
  const reloadedVisuals = getActiveHearthsideVisuals(reloaded!, t0 + 2_000);
  check(
    reloadedVisuals.mode === 'owned' &&
      reloadedVisuals.activeThemeId === 'carved_cedar_trim' &&
      reloadedVisuals.combatBonus === 0,
    'Hearthside visuals survive save/reload round-trip with zero combat bonus'
  );

  // Re-import round-trip
  deleteSaveSlot(saveColony.colonyId);
  const reimported = importSaveJson(exportedSave!);
  check(reimported.ok, 'importSaveJson re-imports Hearthside save cleanly');
  deleteSaveSlot(reimported.colonyId);

  // Corrupted hearthside field degrades safely
  const corruptedColony = buildCalmColony(185321) as GameState & { hearthside?: unknown };
  corruptedColony.hearthside = { activeThemeId: 'nonexistent_hack', trial: { active: 'yes' }, ownership: null };
  const safeFallback = getActiveHearthsideVisuals(corruptedColony);
  check(safeFallback.mode === 'none' && safeFallback.activeThemeId === null, 'corrupted hearthside state degrades safely to none');

  // ---------------------------------------------------------------------------
  // 5. HearthsidePreviewModal UI — English-Only, >=44px Buttons, Ethical Pause, Escape/Back
  // ---------------------------------------------------------------------------
  resetHearthsideSessionStorage(true);
  check(typeof HearthsidePreviewModal === 'function', 'HearthsidePreviewModal exports a React component function');

  const modalCalmColony = buildCalmColony(185330);
  const calmVm = buildHearthsideModalViewModel(modalCalmColony, t0);
  check(calmVm.disclosure === HEARTHSIDE_DISCLOSURE, 'calm view model exposes exact zero-advantage & no-live-billing disclosure');
  check(calmVm.canStartTrial && !calmVm.trialActive && calmVm.blockedReasonLabels.length === 0, 'calm view model permits try-before-buy preview');

  // Crisis modal view model
  const modalCrisisColony = buildCalmColony(185331);
  modalCrisisColony.pawns[0].hp = 50;
  modalCrisisColony.pawns[0].maxHp = 100;
  modalCrisisColony.pawns[0].bleeding = 0.5;
  const crisisVm = buildHearthsideModalViewModel(modalCrisisColony, t0);
  check(!crisisVm.canStartTrial && crisisVm.blockedReasonLabels.length >= 2, 'crisis view model disables trial with human-readable reasons');
  check(
    crisisVm.blockedReasonLabels.some((r) => /injured/i.test(r)) &&
      crisisVm.blockedReasonLabels.some((r) => /bleeding/i.test(r)),
    'crisis view model explains injury and bleeding in plain English'
  );

  // Active-trial modal view model
  const modalTrialColony = buildCalmColony(185332);
  startHearthsideTrial(modalTrialColony, 'amber_lanterns', { nowMs: t0, durationMs: 60_000 });
  const trialVm = buildHearthsideModalViewModel(modalTrialColony, t0 + 10_000);
  check(
    trialVm.trialActive &&
      trialVm.visuals.activeThemeId === 'amber_lanterns' &&
      trialVm.visuals.trialRemainingMs === 50_000,
    'active-trial view model tracks active preview accent and remaining time'
  );

  // Static audit of HearthsidePreviewModal.tsx & hearthsideShop.ts source for:
  // - Exact disclosure rendering & all 4 theme options
  // - Ethical pause banner & disabled trial CTA
  // - >=44px touch targets on EVERY <button>...</button>
  // - Escape key handler & Back button
  // - 100% English-only UI
  // - Zero live billing SDK imports/URLs
  const root = resolveProjectRoot();
  const modalSource = fs.readFileSync(path.join(root, 'src', 'components', 'HearthsidePreviewModal.tsx'), 'utf8');
  const shopSource = fs.readFileSync(path.join(root, 'src', 'game', 'hearthsideShop.ts'), 'utf8');

  check(modalSource.includes('HEARTHSIDE_DISCLOSURE'), 'HearthsidePreviewModal renders HEARTHSIDE_DISCLOSURE');
  check(modalSource.includes('HEARTHSIDE_COSMETIC_PACK.themes.map'), 'HearthsidePreviewModal renders all Hearthside cosmetic accents');
  check(modalSource.includes('hearthside-ethical-guard'), 'HearthsidePreviewModal renders ethical guard banner when blocked');
  check(modalSource.includes('disabled={!guard.allowed}'), 'HearthsidePreviewModal disables trial button during crisis/injury/loss');
  check(modalSource.includes('Try Before Buy (Free Preview)'), 'HearthsidePreviewModal provides Try Before Buy CTA');
  check(modalSource.includes('End Preview &amp; Revert'), 'HearthsidePreviewModal provides End Preview & Revert CTA');
  check(modalSource.includes('Restore Ownership'), 'HearthsidePreviewModal provides Restore Ownership control');
  check(modalSource.includes('aria-label="Back to colony"'), 'HearthsidePreviewModal includes accessible Back close button');
  check(modalSource.includes("event.key === 'Escape'"), 'HearthsidePreviewModal handles Escape key to close');

  const buttonBlocks = Array.from(modalSource.matchAll(/<button\b[\s\S]*?<\/button>/g));
  check(buttonBlocks.length >= 6, `HearthsidePreviewModal contains all interactive buttons (found ${buttonBlocks.length})`);
  for (let i = 0; i < buttonBlocks.length; i++) {
    const block = buttonBlocks[i][0];
    check(
      block.includes('min-h-[44px]') || block.includes('min-h-11'),
      `HearthsidePreviewModal button #${i + 1} enforces >=44px touch target`
    );
  }

  // English-only check on modal source & view-model copy (zero Indonesian UI leakage)
  const indonesianLeakRegex = /\b(beli|bayar|kembali|warga|koloni|cedera|kalah|tutup|pulihkan|gratis|pembayaran)\b/i;
  check(!indonesianLeakRegex.test(modalSource), 'HearthsidePreviewModal.tsx source is 100% English');
  check(!indonesianLeakRegex.test(crisisVm.blockedReasonLabels.join(' ')), 'ethical block reasons are 100% English');
  check(!indonesianLeakRegex.test(HEARTHSIDE_DISCLOSURE), 'disclosure text is 100% English');

  // Zero live billing SDKs in modal or shop runtime
  const billingImportRegex = /(@stripe|stripe-js|paypal|revenuecat|billingclient|PaymentRequest)/i;
  check(!billingImportRegex.test(modalSource), 'HearthsidePreviewModal imports zero live billing SDKs');
  check(
    !/import\s+.*(stripe|paypal|revenuecat|billing)/i.test(shopSource),
    'hearthsideShop.ts imports zero live billing SDKs'
  );

  // ---------------------------------------------------------------------------
  // 6. Live Audit of `public/manifest.json` + `index.html` + `dist/` (or `public/`)
  // ---------------------------------------------------------------------------
  const manifestRaw = fs.readFileSync(path.join(root, 'public', 'manifest.json'), 'utf8');
  const indexHtmlRaw = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const distDir = path.join(root, 'dist');
  const publicDir = path.join(root, 'public');
  const bundleFiles = fs.existsSync(distDir)
    ? listFilesRecursive(distDir)
    : listFilesRecursive(publicDir);

  const liveAudit = auditMobileReleaseReadiness(manifestRaw, indexHtmlRaw, bundleFiles, {
    sampleSaveJson: exportedSave!,
  });
  check(liveAudit.ready, `live mobile release audit passes (issues: ${liveAudit.issues.join('; ') || 'none'})`);
  check(liveAudit.metrics.hasIcon48, 'live audit verifies 48px icon');
  check(liveAudit.metrics.hasIcon192, 'live audit verifies 192px icon');
  check(liveAudit.metrics.hasIcon512, 'live audit verifies 512px icon');
  check(liveAudit.metrics.hasMaskableIcon, 'live audit verifies maskable icon');
  check(liveAudit.metrics.hasViewportFitCover, 'live audit verifies viewport-fit=cover');
  check(liveAudit.metrics.hasServiceWorker, 'live audit verifies offline service worker /sw.js');
  check(liveAudit.metrics.saveTransferWithinBudget, 'live audit verifies <120 KB save transfer budget');
  check(liveAudit.metrics.privateFilesFound.length === 0, 'live audit finds zero private files in dist');
  check(liveAudit.metrics.secretLeaksFound.length === 0, 'live audit finds zero leaked secrets/keys');

  // Negative packaging audit tests
  const parsedManifest = JSON.parse(manifestRaw);

  const noMaskableManifest = {
    ...parsedManifest,
    icons: parsedManifest.icons.filter((i: { purpose?: string }) => i.purpose !== 'maskable'),
  };
  check(
    !auditMobileReleaseReadiness(noMaskableManifest, indexHtmlRaw, bundleFiles).ready,
    'audit fails when maskable icon is missing'
  );

  const no48Html = indexHtmlRaw.replace(/sizes="48x48"/g, 'sizes="32x32"');
  check(
    !auditMobileReleaseReadiness(parsedManifest, no48Html, bundleFiles).ready,
    'audit fails when 48x48 icon is missing'
  );

  const noViewportCoverHtml = indexHtmlRaw.replace('viewport-fit=cover', 'width=device-width');
  check(
    !auditMobileReleaseReadiness(parsedManifest, noViewportCoverHtml, bundleFiles).ready,
    'audit fails when viewport-fit=cover is missing'
  );

  const noSwDist = bundleFiles.filter((f) => f !== 'sw.js');
  check(
    !auditMobileReleaseReadiness(parsedManifest, indexHtmlRaw, noSwDist).ready,
    'audit fails when sw.js is missing from dist'
  );

  const oversizedSave = JSON.stringify({ pad: 'x'.repeat(MAX_CROSS_DEVICE_SAVE_BYTES + 1024) });
  check(
    !auditMobileReleaseReadiness(parsedManifest, indexHtmlRaw, bundleFiles, {
      sampleSaveJson: oversizedSave,
    }).ready,
    'audit fails when save transfer payload exceeds 120 KB'
  );

  const privateLeakDist = [...bundleFiles, '.env.production', 'keys/release.keystore', 'service-account.json'];
  const privateAudit = auditMobileReleaseReadiness(parsedManifest, indexHtmlRaw, privateLeakDist);
  check(
    !privateAudit.ready && privateAudit.metrics.privateFilesFound.length === 3,
    'audit flags private .env, .keystore, and service-account.json files in dist'
  );

  const secretLeakAudit = auditMobileReleaseReadiness(parsedManifest, indexHtmlRaw, bundleFiles, {
    distFileContents: {
      'assets/index.js': 'const leaked = "sk-proj-1234567890abcdefghijklmnop";',
    },
  });
  check(
    !secretLeakAudit.ready && secretLeakAudit.metrics.secretLeaksFound.length > 0,
    'audit flags leaked API keys inside dist bundle contents'
  );

  const billingLeakHtml = `${indexHtmlRaw}<script src="https://js.stripe.com/v3/"></script>`;
  check(
    !auditMobileReleaseReadiness(parsedManifest, billingLeakHtml, bundleFiles).ready,
    'audit flags unauthorized live billing script injection'
  );

  resetHearthsideSessionStorage(true);

  return {
    assertions,
    detail: `Hearthside ethical preview, zero-bonus invariant, try/revert/restore, modal UI, & live mobile packaging audit passed (${assertions} assertions)`,
  };
}
