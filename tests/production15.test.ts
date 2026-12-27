import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { gatherIngredient, pantry, recipes, type Dish } from '../src/game/recipes';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';
import {
  advanceColonistNutrition,
  cookWithSubstitution,
  deserializeNutritionState,
  DISH_NUTRITION_PROFILES,
  evaluateColonistNutrition,
  getNutritionLedger,
  planRecipeSubstitution,
  recommendNutritiousDish,
  recordMealConsumption,
  restoreNutritionState,
  serializeNutritionState,
} from '../src/game/production/nutrition';
import {
  archiveTrackedItem,
  deserializeItemLineage,
  equipTrackedItem,
  getItemLineageLedger,
  getPawnHeirloomBonus,
  getTrackedItem,
  listTrackedItems,
  recordNotableUse,
  registerCraftedItem,
  repairTrackedItem,
  restoreItemLineage,
  serializeItemLineage,
  traceItemProvenance,
  transferTrackedItem,
  unequipTrackedItem,
  wearTrackedItem,
} from '../src/game/production/itemLineage';
import {
  checkModularCraftFeasibility,
  compareModularBlueprints,
  debitModularMaterial,
  deleteModularBlueprint,
  deserializeModularCraftState,
  executeModularCraft,
  getMaterialStock,
  getModularBlueprint,
  getModularCraftLedger,
  listModularBlueprints,
  processDyeBatch,
  recordWoolHarvest,
  resolveModularDesign,
  restoreModularCraftState,
  saveModularBlueprint,
  serializeModularCraftState,
  spinWoolToCloth,
} from '../src/game/production/modularCraft';

function makeColonyFixture(seed = 15501): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const s = createInitialGameState(
    'Production v1.5 Test',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  s.groundItems = [];
  s.crashPods = [];
  s.day = 4;
  s.hour = 9;
  s.gameTime = 400;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.resources = {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = null;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 40;
    p.rest = 80;
    p.mood = 75;
    p.thoughts = [];
  }
  return s;
}

function reloadGameState(s: GameState): GameState {
  const raw = JSON.parse(exportCurrentProgress(s));
  raw.tiles = decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}

export async function runProduction15Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`Production15 · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. ZERO-STOCK FAILURE & STRICT CONSERVATION ACROSS ALL 3 MODULES
  // =========================================================================
  {
    const s = makeColonyFixture(15501);
    const [cook, smith] = s.pawns;
    cook.skills.cooking = 8;
    smith.skills.construction = 9;
    smith.skills.growing = 8;
    s.research.unlocked.weaving = true;
    s.research.unlocked.armory = true;
    s.research.unlocked.metallurgy = true;

    // Zero-stock cooking fails cleanly without negative stock or phantom meals.
    const zeroStd = cookWithSubstitution(s, cook, 'standard');
    check(!zeroStd.ok && s.resources.raw_food === 0 && s.resources.meal === 0, 'zero-stock standard cook must fail with 0 mutation');

    const zeroStew = cookWithSubstitution(s, cook, 'stew');
    check(!zeroStew.ok && !zeroStew.plan.feasible && s.resources.meal === 0, 'zero-stock stew must fail');

    // Anonymous raw_food (unlabeled) must NEVER substitute for named specialty ingredients.
    s.resources.raw_food = 10;
    const anonStew = planRecipeSubstitution(s, 'stew', { allowSubstitution: true });
    check(!anonStew.feasible, 'anonymous raw_food cannot masquerade as meat or rice for stew');
    const anonCook = cookWithSubstitution(s, cook, 'stew', { allowSubstitution: true });
    check(!anonCook.ok && s.resources.raw_food === 10 && s.resources.meal === 0, 'failed anonymous specialty cook leaves stock untouched');

    // Herbal fortification must fail when medicine is 0.
    const zeroHerb = cookWithSubstitution(s, cook, 'standard', { fortifyWithHerb: true });
    check(!zeroHerb.ok && s.resources.raw_food === 10 && s.resources.medicine === 0 && s.resources.meal === 0, 'herbal fortification requires real medicine');

    // Zero-stock meal consumption debit fails cleanly.
    const zeroEat = recordMealConsumption(s, cook, { dish: 'standard', debitMealStock: true });
    check(!zeroEat.ok && s.resources.meal === 0, 'cannot consume meal from empty stockpile');

    // Zero-stock wool spinning and dye extraction fail cleanly.
    const spinZero = spinWoolToCloth(s, 1);
    check(!spinZero.ok && getMaterialStock(s, 'wool') === 0 && getMaterialStock(s, 'cloth') === 0, 'cannot spin wool when stock is 0');
    const dyeZeroOchre = processDyeBatch(s, 'ochre', 1);
    const dyeZeroCrimson = processDyeBatch(s, 'crimson', 1);
    const dyeZeroIndigo = processDyeBatch(s, 'indigo', 1);
    const dyeZeroSage = processDyeBatch(s, 'sage', 1);
    const dyeZeroCharcoal = processDyeBatch(s, 'charcoal', 1);
    check(
      !dyeZeroOchre.ok && !dyeZeroCrimson.ok && !dyeZeroIndigo.ok && !dyeZeroSage.ok && !dyeZeroCharcoal.ok,
      'all 5 dye extractions fail cleanly on zero stock'
    );

    // Zero-stock & partial-stock modular craft fails atomically with ZERO partial debit.
    s.resources.wood = 10; // Enough for frame, missing steel for edge!
    s.resources.steel = 0;
    const partialCraft = executeModularCraft(
      s,
      {
        name: 'Short Blade',
        category: 'weapon',
        partIds: ['hardwood_stock', 'forged_steel_blade'],
      },
      smith
    );
    check(
      !partialCraft.ok &&
        s.resources.wood === 10 &&
        s.resources.steel === 0 &&
        getItemLineageLedger(s).items.length === 0,
      'partial-stock modular craft must not partially debit wood or create phantom item'
    );

    // Zero-stock item repair fails cleanly without restoring condition.
    const testItem = registerCraftedItem(s, {
      category: 'weapon',
      baseKind: 'knife',
      name: 'Frontier Dirk',
      makerId: smith.id,
      makerName: smith.name,
      quality: 'standard',
      materialsUsed: { steel: 12 },
    });
    wearTrackedItem(s, testItem.id, 45);
    const failRepair = repairTrackedItem(s, testItem.id, smith, {
      materialsCost: { steel: 3 },
      note: 'Attempt with zero steel',
    });
    check(
      !failRepair.ok && testItem.condition === 55 && testItem.repairs.length === 0 && s.resources.steel === 0,
      'zero-stock repair must fail cleanly without changing condition or history'
    );
  }

  // =========================================================================
  // 2. SUBSTITUTION LEDGER BALANCE & STRICT COST ACCOUNTING (RF-292)
  // =========================================================================
  {
    const s = makeColonyFixture(15502);
    const [cook] = s.pawns;
    cook.skills.cooking = 7;

    // Stew normally needs 1 rice + 2 meat (3 raw). Give 1 rice + 4 beans + 0 meat.
    // Measured substitution: 2 missing meat -> 4 beans (2:1 legume protein stretch), total raw = 5!
    gatherIngredient(s, 'rice', 1);
    gatherIngredient(s, 'beans', 4);
    check(s.resources.raw_food === 5, 'gathered exact 5 raw_food (1 rice + 4 beans)');

    const noSubPlan = planRecipeSubstitution(s, 'stew', { allowSubstitution: false });
    check(!noSubPlan.feasible, 'stew infeasible without substitution when meat is 0');

    const subPlan = planRecipeSubstitution(s, 'stew', { allowSubstitution: true });
    check(
      subPlan.feasible &&
        subPlan.usedSubstitution &&
        subPlan.totalRawCost === 5 &&
        subPlan.totalIngredientDebit.rice === 1 &&
        subPlan.totalIngredientDebit.beans === 4 &&
        subPlan.substitutions.length === 1 &&
        subPlan.substitutions[0].missing === 'meat' &&
        subPlan.substitutions[0].substitute === 'beans' &&
        subPlan.substitutions[0].substituteUnits === 4 &&
        subPlan.substitutions[0].ratio === 2,
      'measured substitution computes exact 2:1 bean-for-meat ratio and total raw cost 5'
    );
    check(
      subPlan.effectiveProfile.baseMood === recipes.stew.mood - 1 &&
        subPlan.effectiveProfile.nutrients.protein < DISH_NUTRITION_PROFILES.stew.nutrients.protein &&
        subPlan.effectiveProfile.nutrients.protein >= 25,
      'substituted stew reflects transparent mood penalty & slightly adjusted protein density'
    );

    const cooked = cookWithSubstitution(s, cook, 'stew', { allowSubstitution: true });
    check(
      cooked.ok &&
        s.resources.raw_food === 0 &&
        s.resources.meal === 1 &&
        pantry(s).rice === 0 &&
        pantry(s).beans === 0 &&
        cooked.entry?.rawBefore === 5 &&
        cooked.entry?.rawAfter === 0 &&
        cooked.entry?.rawDebited === 5 &&
        cooked.entry?.mealsAfter - cooked.entry?.mealsBefore === 1,
      'substituted cook balances raw_food, named pantry, meal count, and ledger entry strictly'
    );

    // Double-counting prevention: chili needs 1 tomato + 1 beans + 1 meat.
    // Give 1 tomato + 1 beans + 0 meat -> that 1 beans is ALREADY reserved as primary beans,
    // so it must NOT also be double-counted to substitute meat!
    gatherIngredient(s, 'tomato', 1);
    gatherIngredient(s, 'beans', 1);
    const noDoubleUse = planRecipeSubstitution(s, 'chili', { allowSubstitution: true });
    check(!noDoubleUse.feasible, 'primary beans cannot be double-counted as a meat substitute in chili');

    // Add 2 more beans (total 3 beans: 1 primary + 2 substitute for 1 meat) -> now feasible with total raw = 4!
    gatherIngredient(s, 'beans', 2);
    const chiliPlan = planRecipeSubstitution(s, 'chili', { allowSubstitution: true });
    check(
      chiliPlan.feasible &&
        chiliPlan.usedSubstitution &&
        chiliPlan.totalRawCost === 4 &&
        chiliPlan.totalIngredientDebit.tomato === 1 &&
        chiliPlan.totalIngredientDebit.beans === 3,
      'chili reserves 1 primary beans + 2 substitute beans = 3 beans + 1 tomato = 4 raw'
    );
    const chiliCook = cookWithSubstitution(s, cook, 'chili', { allowSubstitution: true });
    check(
      chiliCook.ok &&
        s.resources.raw_food === 0 &&
        s.resources.meal === 2 &&
        pantry(s).tomato === 0 &&
        pantry(s).beans === 0,
      'chili substitution debits exact 4 raw and empties pantry without drift'
    );

    // Herbal fortification debits 1 real medicine and boosts herbal + recovery bonus.
    gatherIngredient(s, 'barley', 2);
    s.resources.medicine = 2;
    const herbBroth = cookWithSubstitution(s, cook, 'broth', { fortifyWithHerb: true });
    check(
      herbBroth.ok &&
        s.resources.raw_food === 0 &&
        s.resources.medicine === 1 &&
        s.resources.meal === 3 &&
        herbBroth.plan.effectiveProfile.nutrients.herbal >= 40 &&
        herbBroth.plan.effectiveProfile.recoveryBonus > DISH_NUTRITION_PROFILES.broth.recoveryBonus,
      'herbal fortification spends 1 real medicine and increases herbal & recovery bonus'
    );

    // Serialize & reload nutrition ledger cleanly.
    const serializedNut = serializeNutritionState(s);
    const reloadedState = reloadGameState(s);
    const restoredNut = restoreNutritionState(reloadedState, serializedNut);
    check(
      restoredNut.cookLog.length === 3 &&
        restoredNut.preparedQueue.length === 3 &&
        restoredNut.cookLog[0].substituted === true &&
        restoredNut.cookLog[2].medicineDebited === 1,
      'nutrition ledger cookLog and preparedQueue survive JSON save/reload losslessly'
    );
    check(
      deserializeNutritionState('not-valid-json').cookLog.length === 0,
      'corrupt nutrition JSON falls back safely to empty ledger'
    );
  }

  // =========================================================================
  // 3. NUTRITION VARIETY VS MONOTONY & INJURY RECOVERY OVER MULTI-DAY WINDOWS
  // =========================================================================
  {
    const s = makeColonyFixture(15503);
    const [monoPawn, variedPawn, woundedPawn] = s.pawns;

    // Set woundedPawn as genuinely wounded with an injured torso.
    woundedPawn.hp = Math.round(woundedPawn.maxHp * 0.55);
    woundedPawn.bodyParts = {
      head: { slot: 'head', hp: 20, maxHp: 20, status: 'healthy', bleeding: 0, treated: true },
      torso: { slot: 'torso', hp: 18, maxHp: 40, status: 'wounded', bleeding: 0.2, treated: true },
      left_arm: { slot: 'left_arm', hp: 15, maxHp: 15, status: 'healthy', bleeding: 0, treated: true },
      right_arm: { slot: 'right_arm', hp: 15, maxHp: 15, status: 'healthy', bleeding: 0, treated: true },
      left_leg: { slot: 'left_leg', hp: 15, maxHp: 15, status: 'healthy', bleeding: 0, treated: true },
      right_leg: { slot: 'right_leg', hp: 15, maxHp: 15, status: 'healthy', bleeding: 0, treated: true },
    };

    const variedRotation: Dish[] = ['stew', 'berryCakes', 'chili', 'feast'];

    // Simulate 4 consecutive days of eating + daily metabolic nutrient decay.
    for (let dayOffset = 0; dayOffset < 4; dayOffset++) {
      s.day = 4 + dayOffset;
      s.hour = 12;
      s.gameTime = (4 + dayOffset) * 120;

      // Daily decay before meal.
      advanceColonistNutrition(s, monoPawn, 24);
      advanceColonistNutrition(s, variedPawn, 24);
      advanceColonistNutrition(s, woundedPawn, 24);

      // Mono pawn gets high-satiety plain baked potatoes every single day.
      monoPawn.food = 25;
      recordMealConsumption(s, monoPawn, { dish: 'baked' });

      // Varied pawn rotates 4 distinct nutritious dishes across the 4-day window.
      variedPawn.food = 25;
      recordMealConsumption(s, variedPawn, { dish: variedRotation[dayOffset] });

      // Wounded pawn receives restorative porridge & herb-fortified broth.
      woundedPawn.food = 25;
      recordMealConsumption(s, woundedPawn, {
        dish: dayOffset % 2 === 0 ? 'porridge' : 'broth',
        fortified: true,
      });
    }

    const monoEval = evaluateColonistNutrition(s, monoPawn);
    const variedEval = evaluateColonistNutrition(s, variedPawn);
    const woundedEval = evaluateColonistNutrition(s, woundedPawn);

    // Satiety vs nutritional adequacy distinction: monoPawn is FULL (`food === 100`),
    // yet nutritionally deficient in protein/greens and suffering monotony!
    check(
      monoPawn.food >= 95 &&
        monoEval.variety === 'monotonous' &&
        monoEval.consecutiveSameDish === 4 &&
        monoEval.varietyMoodDelta <= -3 &&
        (monoEval.adequacy === 'imbalanced' || monoEval.adequacy === 'malnourished') &&
        monoEval.deficientGroups.includes('protein'),
      'multi-day monotonous potato diet keeps satiety full while causing protein deficit and monotony penalty'
    );

    check(
      variedEval.variety === 'rich_variety' &&
        variedEval.distinctDishesInWindow === 4 &&
        variedEval.varietyMoodDelta === 5 &&
        variedEval.adequacy === 'thriving' &&
        variedEval.adequacyMoodDelta === 3 &&
        variedEval.totalMoodDelta === 8 &&
        variedEval.workSpeedMult > 1.0 &&
        variedEval.totalMoodDelta > monoEval.totalMoodDelta + 10,
      'multi-day varied diet reaches thriving adequacy + rich variety mood & stamina boost'
    );

    check(
      monoPawn.thoughts.some((t) => t.id === 'diet_variety' && t.moodDelta < 0) &&
        variedPawn.thoughts.some((t) => t.id === 'diet_variety' && t.moodDelta > 0) &&
        variedPawn.thoughts.some((t) => t.id === 'diet_adequacy' && t.moodDelta > 0),
      'diet variety and adequacy apply non-stacking mood thoughts properly'
    );

    // Wounded colonist on restorative diet gets significantly faster healing & immunity than plain mono diet.
    const controlWounded: Pawn = {
      ...structuredClone(woundedPawn),
      id: 'wounded-plain-ctrl',
      name: 'Control Patient',
    };
    s.pawns.push(controlWounded);
    for (let d = 0; d < 4; d++) {
      advanceColonistNutrition(s, controlWounded, 24);
      controlWounded.food = 25;
      recordMealConsumption(s, controlWounded, { dish: 'standard' });
    }
    const controlWoundedEval = evaluateColonistNutrition(s, controlWounded);
    check(
      woundedEval.healRateMult > controlWoundedEval.healRateMult + 0.25 &&
        woundedEval.immunityMult > controlWoundedEval.immunityMult + 0.15,
      'restorative/herbal diet provides measurable healing and immunity advantage over standard rations for wounded colonists'
    );

    // Kitchen recommendation picks a feasible nutritious/restorative dish using substitution when primary is missing.
    gatherIngredient(s, 'rice', 2);
    gatherIngredient(s, 'berries', 2);
    const rec = recommendNutritiousDish(s, { allowSubstitution: true });
    check(
      rec.dish === 'porridge' && rec.plan?.feasible === true && rec.woundedCount >= 1,
      'recommendNutritiousDish prioritizes porridge when wounded colonists exist and ingredients are stocked'
    );
  }

  // =========================================================================
  // 4. ITEM LINEAGE: CRAFT -> EQUIP -> COMBAT/REPAIR -> TRANSFER -> RELOAD (RF-295)
  // =========================================================================
  {
    const s = makeColonyFixture(15504);
    const [maker, defender, heir] = s.pawns;
    maker.skills.construction = 10;
    s.day = 5;

    // Craft a traceable heirloom weapon.
    const rifle = registerCraftedItem(s, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Valkyrie Long-Rifle',
      makerId: maker.id,
      makerName: maker.name,
      craftedDay: 5,
      quality: 'masterwork',
      materialsUsed: { steel: 32, wood: 12 },
      maxCondition: 120,
    });
    check(
      rifle.makerId === maker.id &&
        rifle.craftedDay === 5 &&
        rifle.quality === 'masterwork' &&
        rifle.custody.location === 'colony_storage' &&
        rifle.condition === 120,
      'crafted item records maker, day, quality, materials, and starts in single colony_storage custody'
    );

    // Equip onto defender; verify single-custody blocks duplicate equip by heir.
    const eq1 = equipTrackedItem(s, rifle.id, defender, 6);
    check(eq1.ok && rifle.custody.location === 'equipped' && rifle.custody.holderId === defender.id, 'defender equips tracked rifle');
    const dupEq = equipTrackedItem(s, rifle.id, heir, 6);
    check(!dupEq.ok && rifle.custody.location === 'equipped' && rifle.custody.holderId === defender.id, 'single-custody invariant prevents duplicating equipped item onto another pawn');

    // Combat deeds + wear.
    s.day = 9;
    const deed1 = recordNotableUse(s, rifle.id, {
      kind: 'raid_defended',
      actor: defender,
      summary: 'Held the north breach against 4 pirates',
      impactValue: 4,
      wearAmount: 28,
    });
    s.day = 11;
    const deed2 = recordNotableUse(s, rifle.id, {
      kind: 'life_saved',
      actor: defender,
      summary: 'Covered Lina while she dragged an injured settler to the med-bed',
      impactValue: 1,
      wearAmount: 17,
    });
    check(
      deed1.ok &&
        deed2.ok &&
        rifle.notableUses.length === 2 &&
        rifle.condition === 75 &&
        rifle.heirloomTier === 'heirloom' || rifle.heirloomTier === 'legendary',
      'notable deeds wear condition and elevate item renown to heirloom/legendary tier'
    );

    // Repair with real steel & wood.
    s.day = 12;
    s.resources.steel = 10;
    s.resources.wood = 5;
    const rep = repairTrackedItem(s, rifle.id, maker, {
      materialsCost: { steel: 4, wood: 2 },
      note: 'Re-bedded barrel and oiled receiver after north raid',
    });
    check(
      rep.ok &&
        rifle.condition === 120 &&
        s.resources.steel === 6 &&
        s.resources.wood === 3 &&
        rifle.repairs.length === 1 &&
        rifle.repairs[0].repairerId === maker.id &&
        rifle.repairs[0].conditionBefore === 75 &&
        rifle.repairs[0].conditionAfter === 120,
      'repair debits exact resources, restores condition, and records repairer provenance'
    );

    // Gift transfer from defender to maker (living -> living).
    s.day = 14;
    const giftRes = transferTrackedItem(s, rifle.id, defender, maker, 'gifted', {
      reason: 'Thank-you gift after the winter raid',
    });
    check(
      giftRes.ok &&
        rifle.custody.location === 'equipped' &&
        rifle.custody.holderId === maker.id &&
        rifle.ownerHistory.length === 2 &&
        rifle.ownerHistory[0].toDay === 14 &&
        rifle.recipientBond?.kind === 'gifted' &&
        rifle.recipientBond.recipientId === maker.id,
      'gift transfer moves custody cleanly, closes prior owner tenure, and creates recipientBond'
    );

    // Inheritance transfer when maker falls in battle -> passes to heir.
    s.day = 18;
    maker.dead = true;
    const badGiftFromDead = transferTrackedItem(s, rifle.id, maker, heir, 'gifted');
    check(!badGiftFromDead.ok, 'dead colonist cannot gift; must pass via inheritance');

    const inheritRes = transferTrackedItem(s, rifle.id, maker, heir, 'inherited', {
      reason: 'Inherited at the memorial stone',
    });
    check(
      inheritRes.ok &&
        rifle.custody.location === 'equipped' &&
        rifle.custody.holderId === heir.id &&
        rifle.ownerHistory.length === 3 &&
        rifle.ownerHistory[2].acquisition === 'inherited' &&
        rifle.recipientBond?.kind === 'inherited' &&
        rifle.recipientBond.giverId === maker.id &&
        rifle.recipientBond.recipientId === heir.id &&
        rifle.heirloomTier === 'legendary' &&
        heir.thoughts.some((t) => t.id === `heirloom_bond_${rifle.id}` && t.moodDelta >= 2),
      'inheritance transfers legendary heirloom to heir with bond, thought, and 3-generation ownerHistory'
    );

    const heirBonus = getPawnHeirloomBonus(s, heir.id);
    const oldBonus = getPawnHeirloomBonus(s, defender.id);
    check(
      heirBonus.moodBonus >= 3 &&
        heirBonus.bondedItemIds.includes(rifle.id) &&
        oldBonus.moodBonus === 0,
      'active heirloom mood bonus belongs exclusively to current holder'
    );

    // Compact JSON save/reload round-trip.
    const compactJson = serializeItemLineage(s);
    check(compactJson.length < 2200, 'serialized item lineage JSON stays compact for save slots');
    const reloaded = reloadGameState(s);
    restoreItemLineage(reloaded, compactJson);

    const loadedRifle = getTrackedItem(reloaded, rifle.id);
    const trace = traceItemProvenance(reloaded, rifle.id);
    check(
      !!loadedRifle &&
        loadedRifle.makerId === maker.id &&
        loadedRifle.craftedDay === 5 &&
        loadedRifle.notableUses.length === 2 &&
        loadedRifle.repairs.length === 1 &&
        loadedRifle.ownerHistory.length === 3 &&
        loadedRifle.recipientBond?.kind === 'inherited' &&
        loadedRifle.custody.location === 'equipped' &&
        loadedRifle.custody.holderId === heir.id &&
        !!trace &&
        trace.generationsCount === 3 &&
        trace.notableUsesCount === 2 &&
        trace.repairsCount === 1 &&
        trace.timeline.length >= 7,
      'full craft -> equip -> combat -> repair -> gift -> inherit provenance survives reload intact'
    );

    // Unequip + terminal archive test.
    check(unequipTrackedItem(reloaded, rifle.id, 19).ok && getTrackedItem(reloaded, rifle.id)?.custody.location === 'colony_storage', 'unequip returns item to storage');
    check(archiveTrackedItem(reloaded, rifle.id, 'grave', 'Laid beside founder', 20), 'archive marks terminal grave custody');
    check(!equipTrackedItem(reloaded, rifle.id, heir, 21).ok, 'archived item cannot be re-equipped');
    check(deserializeItemLineage('corrupt').items.length === 0, 'corrupt lineage JSON safely returns empty ledger');
  }

  // =========================================================================
  // 5. MODULAR BLUEPRINTS, TRADE-OFFS, WOOL/DYE & ZERO DOUBLE-BILLING (RF-294, RF-195)
  // =========================================================================
  {
    const s = makeColonyFixture(15505);
    const [tailor, smith, wearer] = s.pawns;
    tailor.skills.growing = 8;
    tailor.skills.construction = 6;
    smith.skills.construction = 9;
    smith.skills.mining = 7;
    s.research.unlocked.weaving = true;
    s.research.unlocked.armory = true;
    s.research.unlocked.metallurgy = true;

    // Invalid component combinations must be rejected cleanly.
    const onePart = resolveModularDesign('weapon', ['hardwood_stock']);
    check(!onePart.valid && onePart.errors.length > 0, '1-component blueprint rejected');
    const dupSlot = resolveModularDesign('weapon', ['hardwood_stock', 'steel_receiver']);
    check(!dupSlot.valid && dupSlot.errors.some((e) => e.includes('Duplicate')), 'duplicate slot rejected');
    const wrongCat = resolveModularDesign('garment', ['frontier_coat_cut', 'forged_steel_blade']);
    check(!wrongCat.valid && wrongCat.errors.some((e) => e.includes('not garment')), 'cross-category part rejected');

    // Wool & dye supply chain conservation (RF-195).
    check(recordWoolHarvest(s, 10) && getMaterialStock(s, 'wool') === 10, 'recorded 10 sheared wool');
    const spun = spinWoolToCloth(s, 2); // 4 wool -> 2 cloth
    check(
      spun.ok && spun.woolSpent === 4 && spun.clothAdded === 2 && getMaterialStock(s, 'wool') === 6 && getMaterialStock(s, 'cloth') === 2,
      'spinning wool into cloth obeys strict 2:1 conservation'
    );

    // Process crimson dye from real berries, indigo from real fiber, ochre from real stone.
    gatherIngredient(s, 'berries', 2);
    s.wardrobe!.fiber = 6;
    s.resources.stone = 4;
    const crimson = processDyeBatch(s, 'crimson', 1);
    const indigo = processDyeBatch(s, 'indigo', 1);
    const ochre = processDyeBatch(s, 'ochre', 1);
    check(
      crimson.ok &&
        indigo.ok &&
        ochre.ok &&
        pantry(s).berries === 0 &&
        s.resources.raw_food === 0 &&
        s.wardrobe!.fiber === 4 &&
        s.resources.stone === 2 &&
        getMaterialStock(s, 'dye:crimson') === 2 &&
        getMaterialStock(s, 'dye:indigo') === 2 &&
        getMaterialStock(s, 'dye:ochre') === 2,
      'dye batches debit exact berries/fiber/stone and credit 2 pigment each'
    );

    // Save 2 contrasting garment blueprints (Winter Wool Crimson Parka vs Desert Flax Sun Mantle).
    const winterBpRes = saveModularBlueprint(s, {
      name: 'Crimson Blizzard Parka',
      category: 'garment',
      partIds: ['expedition_parka_cut', 'thick_wool_lining', 'dyed_wool_cuffs'],
      dye: 'crimson',
      authorId: tailor.id,
      authorName: tailor.name,
      notes: 'Tundra winter watch coat',
    });
    const desertBpRes = saveModularBlueprint(s, {
      name: 'Frontier Sun Mantle',
      category: 'garment',
      partIds: ['sun_mantle_cut', 'flax_cool_weave'],
      dye: 'undyed',
      authorId: tailor.id,
      authorName: tailor.name,
    });
    check(winterBpRes.ok && desertBpRes.ok && listModularBlueprints(s, 'garment').length === 2, 'saved both garment blueprints to library');

    // Duplicate blueprint name rejected cleanly.
    const dupName = saveModularBlueprint(s, {
      name: 'crimson blizzard parka',
      category: 'garment',
      partIds: ['frontier_coat_cut', 'woven_cloth_lining'],
    });
    check(!dupName.ok, 'duplicate blueprint name rejected');

    // Transparent trade-off comparison between winter wool parka and desert sun mantle.
    const garmentDiff = compareModularBlueprints(desertBpRes.blueprint!, winterBpRes.blueprint!);
    check(
      garmentDiff.warmthDeltaC === 22 &&
        garmentDiff.heatResistanceDeltaC < -10 &&
        garmentDiff.weightDeltaKg > 1.5 &&
        garmentDiff.durabilityDelta > 50 &&
        garmentDiff.workSpeedMultDelta < 0 &&
        winterBpRes.blueprint!.resolved.appearance.tintHex === '#a83244' &&
        winterBpRes.blueprint!.resolved.stats.prideBonus === 2,
      'garment trade-offs transparently contrast warmth (+22C), durability, weight, work speed, heat resistance, and dye pride'
    );

    // Save 2 contrasting armor blueprints (Heavy Riveted Cuirass vs Quilted Gambeson) & compare trade-offs.
    const lightArmorBp = saveModularBlueprint(s, {
      name: 'Scout Gambeson',
      category: 'armor',
      partIds: ['layered_cloth_shell', 'breathable_linen_lining', 'utility_tool_loops'],
      dye: 'ochre',
    });
    const heavyArmorBp = saveModularBlueprint(s, {
      name: 'Bastion Wool Cuirass',
      category: 'armor',
      partIds: ['riveted_steel_plate', 'heavy_wool_fleece_lining', 'iron_buckle_straps'],
      dye: 'indigo',
    });
    check(lightArmorBp.ok && heavyArmorBp.ok, 'saved light and heavy armor blueprints');
    const armorDiff = compareModularBlueprints(lightArmorBp.blueprint!, heavyArmorBp.blueprint!);
    check(
      armorDiff.armorMitigationDelta >= 0.35 &&
        armorDiff.weightDeltaKg > 5 &&
        armorDiff.moveSpeedDeltaDiff < -0.1 &&
        armorDiff.workSpeedMultDelta < -0.15 &&
        armorDiff.skillReqDelta >= 4,
      'heavy cuirass vs light gambeson shows clear armor vs weight/mobility/work-speed/skill trade-offs'
    );

    // Save weapon & tool modular blueprints too.
    const rifleBp = saveModularBlueprint(s, {
      name: 'Frost-Wrap Marksman',
      category: 'weapon',
      partIds: ['steel_receiver', 'long_rifled_barrel', 'wool_insulated_grip'],
      dye: 'indigo',
    });
    const pickBp = saveModularBlueprint(s, {
      name: 'Deep-Vein Tempered Pick',
      category: 'tool',
      partIds: ['steel_core_haft', 'tempered_pick_head', 'wool_cold_grip'],
    });
    check(
      rifleBp.ok &&
        pickBp.ok &&
        rifleBp.blueprint!.resolved.stats.weaponRange >= 13 &&
        pickBp.blueprint!.resolved.stats.workSpeedMult >= 1.25 &&
        listModularBlueprints(s).length === 6,
      'weapon and tool modular blueprints resolve accurate combat and profession speed stats'
    );

    // Fund exact materials for Crimson Blizzard Parka: 3 cloth, 4 wool, 1 dye:crimson.
    s.wardrobe!.cloth = 4; // 4 cloth -> should leave 1
    // wool is currently 6 -> should leave 2; dye:crimson is 2 -> should leave 1
    const feas = checkModularCraftFeasibility(s, winterBpRes.blueprint!, tailor);
    check(feas.canCraft && feas.expectedQuality !== 'rough', 'feasibility confirms parka is craftable');

    const craft1 = executeModularCraft(s, winterBpRes.blueprint!.id, tailor, {
      craftOrderId: 'order-parka-01',
      craftedFor: wearer,
      equipImmediately: true,
    });
    check(
      craft1.ok &&
        !!craft1.item &&
        craft1.item.blueprintId === winterBpRes.blueprint!.id &&
        craft1.item.dye === 'crimson' &&
        craft1.item.components?.length === 3 &&
        craft1.item.custody.location === 'equipped' &&
        craft1.item.custody.holderId === wearer.id &&
        craft1.item.recipientBond?.kind === 'crafted_gift' &&
        s.wardrobe!.cloth === 1 &&
        getMaterialStock(s, 'wool') === 2 &&
        getMaterialStock(s, 'dye:crimson') === 1 &&
        listTrackedItems(s, { category: 'garment' }).length === 1,
      'modular craft debits exact cloth/wool/dye once and registers single-custody garment with crafted_gift bond'
    );

    // ZERO DOUBLE-BILLING & ZERO DUPLICATION: re-submitting the exact same craftOrderId must fail!
    s.wardrobe!.cloth = 10; // Plenty of extra stock to prove guard is idempotency, not shortage
    recordWoolHarvest(s, 10);
    const dupOrder = executeModularCraft(s, winterBpRes.blueprint!.id, tailor, {
      craftOrderId: 'order-parka-01',
      craftedFor: wearer,
    });
    check(
      !dupOrder.ok &&
        s.wardrobe!.cloth === 10 &&
        getMaterialStock(s, 'wool') === 12 &&
        getMaterialStock(s, 'dye:crimson') === 1 &&
        listTrackedItems(s, { category: 'garment' }).length === 1,
      'duplicate craftOrderId is rejected with zero double-billing and zero item duplication'
    );

    // Repairing a wool garment using debitModularMaterial hook debits real wool cleanly.
    wearTrackedItem(s, craft1.item!.id, 30);
    const woolBeforeRepair = getMaterialStock(s, 'wool');
    const woolRepair = repairTrackedItem(s, craft1.item!.id, tailor, {
      materialsCost: { wool: 1 },
      note: 'Patched wool cuff tear',
      debitExtraMaterial: (key, amt, dryRun) => debitModularMaterial(s, key, amt, dryRun),
    });
    check(
      woolRepair.ok &&
        getMaterialStock(s, 'wool') === woolBeforeRepair - 1 &&
        craft1.item!.condition === craft1.item!.maxCondition,
      'wool garment repair integrates cleanly with modular wool stock'
    );

    // Save & reload ModularCraftLedger -> blueprints, stock, and anti-double-bill order IDs survive!
    const savedCraftJson = serializeModularCraftState(s);
    const reloadedS = reloadGameState(s);
    restoreModularCraftState(reloadedS, savedCraftJson);
    const loadedBp = getModularBlueprint(reloadedS, winterBpRes.blueprint!.id);
    check(
      !!loadedBp &&
        loadedBp.name === 'Crimson Blizzard Parka' &&
        loadedBp.resolved.stats.warmthC === 22 &&
        getMaterialStock(reloadedS, 'wool') === woolBeforeRepair - 1 &&
        getMaterialStock(reloadedS, 'dye:crimson') === 1 &&
        getModularCraftLedger(reloadedS).blueprints.length === 6,
      'modular blueprint library and wool/dye stock survive save/reload intact'
    );

    // Replaying order-parka-01 AFTER reload STILL rejects cleanly!
    const replayAfterReload = executeModularCraft(reloadedS, winterBpRes.blueprint!.id, reloadedS.pawns[0], {
      craftOrderId: 'order-parka-01',
    });
    check(!replayAfterReload.ok, 'anti-double-bill craftOrderId guard persists across save/reload');

    check(
      deleteModularBlueprint(reloadedS, desertBpRes.blueprint!.id) &&
        listModularBlueprints(reloadedS).length === 5 &&
        deserializeModularCraftState('bad-json').blueprints.length === 0,
      'blueprint deletion and corrupt JSON fallback behave cleanly'
    );
  }

  return {
    assertions,
    detail:
      'v1.5.0 Production & Nutrition · RF-292 satiety vs long-term adequacy, 4-day variety vs monotony, injury recovery diets & measured substitution ledger; RF-295 unique crafted item provenance, single custody, deeds, repairs, gifting/inheritance bonds & compact save/reload; RF-294 & RF-195 modular 2–3 component blueprint library, wool/dye variants, transparent trade-offs & zero double-billing.',
  };
}
