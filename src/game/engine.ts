import {stepMilestones} from './ai/milestones';
import {stepSupplyJobs,cancelSupplyJob} from './ai/supplyJobs';
import {markStoredWeapon} from './autoEquip';
import {stepForeman} from './ai/jobForeman';
import {stepAutoIndustry} from './autoIndustry';
import {reconcileDeliveries,stepStockDelivery} from './ai/stockDelivery';
import { stepBatch,useTools } from './ai/workshop';
import { stepNeighborhood } from "./ai/neighborhood";
import { cropOf, cropPlan, crops, cropYield, foodYield, fieldGrowth, fieldSoil, irrigationBoost, foodPlot } from './fieldCrops';
import { stepProtection, privateWorkRate } from './world/protection';
import { stepPantryCare } from './world/pantryCare';
import { stepInfirmary } from './world/infirmary';
import { stepLegacyPolitics } from './world/legacyPolitics';
import { stepEconomy } from './world/economy';
import { solidarityRate, stepBeliefs } from './world/beliefs';
import { finishAdvice } from './ai/adviser';
import { finishVacancy } from './ai/succession';
import { finishRecipe, gatherIngredient, recipes, recipeStillValid, servedDish, settleKitchen } from './recipes';
import { deskStatus, researchOnly } from './ai/scholar';
import { advanceAttack, closestThreat, combatReady, targetable } from './ai/attack';
import { recordStoveMeal, stoveDemand, withdrawAppliance } from './ai/powerPlan';
import { cancelQuarry, stoneDelivered } from './ai/quarry';
import { coatType, saveStraw, stepTailoring, warmth, sunProtection, wearLayer, workGearRate } from './character/wardrobe';
import { introduce } from './ai/arrivals';
import { fitBonus, onWeaponSwap, stepWeaponOrder } from './ai/weaponOrders';
import { stepBurial, stopBurial, updateBurials } from './ai/burial';
import { cancelOutfitMine, deliveredSteel, witnessHit, reviewReadiness } from './ai/readiness';
import { finishStudy } from './ai/research';
import { finishGame } from './ai/company';
import { handsFreeActive as underMandate } from './ai/living';
import { continueForage } from './ai/forage';
import { notePortion, finishProvision } from './ai/provisions';
import { advanceCareJob, stepCare } from './ai/care';
import { stepWorkshop } from './ai/apprentice';
import { arrivalBlocks, decisionBlocks, requestIncidentPause, stepOffers } from './ai/handsFree';
import { handsFreeActive } from './ai/living';
import { simulationRandom, runWithClock, paceMultiplier } from './simulation';
import { stepDefense, takePlayerControl, allowTreatmentSupply, defenseTarget } from './ai/defense';
import { appliance, reviewCouncil, recordIdea } from './ai/council';
import { reconcileLeadership } from './world/leadership';
import { stepCampLife, awaitingSupper, mealHeld, cookedMeal, ateMeal } from './story/campLife';
import { findCompanion, rememberPartner, normalizeBonds } from './social/bonds';
import { learnFromWork } from './social/learning';
import { cancelTimberTrip, recordMeal, stepProjects, approveDeskSuggestion, recordDeskUse, recordTimber } from './ai/projects';
import {
  activeMedic, assessRescue, bloodSeconds, rankCare, checkApproach, coordinateAid, dispatch, bindWound, pressureRate,
  estimateAid, evacuationPath, isMedical, onStandby, recovering, treatmentRate, urgentPatient,
} from './ai/rescue';
import { projectOnHold } from './ai/projectWork';
import { applyZones, hasStorage, mayHarvest, routeDelivery } from './zones';
import { readyToHarvest } from './harvest';
import { stepDeerShelter } from './story/deerShelter';
import { isResting, planRest, prepareRestRoute, restJobLabel, tryRestAt } from './character/rest';
import {
  BASE_UNIT_PRICES,
  COAT_ARMOR_PCT,
  COLONY_EDICTS,
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  DIRECTORS,
  HELMETS,
  HELMET_QUALITY_ARMOR_BONUS,
  MAX_COMBAT_ARMOR_PCT,
  RAIDER_NAMES,
  ROOM_PREFABS,
  SCENARIOS,
  TREE_WOOD,
  SECONDS_PER_DAY,
  STRUCTURES,
  TECH_TREE,
  TRADE_OFFERS,
  WEAPONS,
  isShipModuleType,
} from './constants';
import {
  getColonyIndex,
  getRoomAt,
  getSteamGeysers,
  isNearWaterTile,
  isSteamGeyserTile,
  isTileEnclosed,
  isTileIndoors,
  markGridDirty,
  type RoomKind,
} from './colonyIndex';
export { getSteamGeysers, isNearWaterTile, isSteamGeyserTile };
import type { GeopoliticsLegacy17State, LodgingGuest } from './world/geopoliticsLegacy17';
import { isAtCamp } from './character/journey';
import { chooseUtilityJob, sampleColonyActivity, shouldPreemptJob } from './ai/utility';
import { computeRoomTemperatures, stepLoadShedding, type RoomThermalState } from './ai/roomDynamics';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_CIVIC_IDS,
  ALIEN_EQUIPMENT_IDS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  ALIEN_TRANSPORT_IDS,
  MAX_ANDROIDS,
  ascendColonistToAndroid,
  craftAlienEquipment,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  serializeAlienTechAscension,
  type AlienBlueprintId,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienTechAscensionState,
  type AndroidIdeoligionReaction,
  type AscendedXenoAndroid,
  type ColonyMaterialPool,
  type MaterialCost,
  type SalvageCost,
} from './systems/alienTechAscension';
import {
  addPawnMemory,
  adjustRelation,
  applyPawnStress,
  evaluateReciprocityForPawn,
  getActiveInspiration,
  reviewBedOffers,
  getRelation,
  performSocialInteraction,
  recordRescueBond,
  respondToOwedLifeQuest,
  respondToReciprocityOffer,
  setSpeechBubble,
  tickPromisesAndConsequences,
  triggerRichMentalBreak,
} from './social/social';
import {
  adjustFactionGoodwill,
  buildEchoRecordFromState,
  captureTimelapseFrame,
  getNextBiome,
  getOfferEffectivePrice,
  getRelicEffectModifiers,
  getSeasonForDay,
  launchExpedition,
  resolveExpeditionChoice,
  stepExpeditions,
  stepLivingWorldDay,
} from './world/livingWorld';
import {
  IMPLANT_CATALOG,
  LIMB_SLOT_LABELS,
  applyLimbLoss,
  assignMandatoryBedRest,
  computeLimbPerformanceModifiers,
  computeRequiredBedRestDays,
  createInitialMedicalRecoveryState,
  createNaturalImplants,
  deterministicHashUnit,
  isColonistRestrictedToBedRest,
  normalizePawnImplants,
  rollCombatLimbLoss,
  stepBedRestRecovery,
  type AmputableLimbSlot,
  type CombatTargetPart,
  type CraftableImplantId,
  type ImplantCraftCost,
  type ImplantTier,
  type LimbPerformanceModifiers,
  type LimbSlot,
  type MedicalRecoveryState,
  type PawnImplants,
} from './systems/prostheticsBionics';
import {
  computeMandatoryBedRestDays,
  planPhysicalMedicalRescue,
  type MedicalBedKind,
  type PlanPhysicalMedicalRescueResult,
  type RescueActorSnapshot,
  type RescueBedTarget,
} from './systems/governmentCivilWar';
import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './systems/deepTechTree';
import {
  ARMOR_CATALOG,
  EQUIPMENT_CATALOG,
  QUALITY_SPECS,
  SHIELD_BELT_SPEC,
  canCraftEquipment,
  createColonistLoadout,
  createEquipmentInstance,
  createInitialArmoryState,
  deserializeArmoryState,
  equipItemOnLoadout,
  isArmorId,
  resolveIncomingHit,
  rollCraftQuality,
  rollHitBodyPart,
  serializeArmoryState,
  tickColonistLoadout,
  type ArmorId,
  type ArmorInstance,
  type BodyPart,
  type ColonyArmoryState,
  type ColonistCombatLoadout,
  type CompactArmorySave,
  type CraftMaterialType,
  type DamageType,
  type EquipmentInstance,
  type HitResolutionResult,
  type ResourceBag,
  type ShieldBeltInstance,
  type UtilityBeltId,
  type WorkbenchTier,
} from './systems/rimworldWeaponsArmor';
import {
  createColonist,
  createDeer,
  createHealthyBodyParts,
  createInitialGameState,
  createInitialLifeStats,
  uid,
} from './mapGen';
import {
  CardinalEdge,
  canColonyReach,
  computeReachableTiles,
  findNearestBlockingTile,
  findNearestWalkable,
  findPath,
  findReachableEdgeSpawn,
  withdrawalRoute,
  getTileMoveCost,
  isTileWalkable,
} from './pathfinding';
import { sound } from './sound';
import { maybeRecordRiverMedicTreatmentMemory, stepFirstLight } from './story/firstLight';
import { stepEarlyPrototypes } from './story/earlyPrototypes';
import { stepLiveRuntimeBridge } from './liveRuntimeBridge';
import {
  ActiveTool,
  BiomeType,
  BodyPartSlot,
  BodyPartState,
  CombatArmorBreakdown,
  EdictId,
  ExtendedResourceType,
  FrontierSculpture,
  GameAlert,
  GameState,
  HelmetItem,
  HelmetKind,
  HelmetQuality,
  ModularShipChecklist,
  Pawn,
  PawnFaction,
  PawnJob,
  PostRaidProposal,
  RelationEdge,
  ResourceType,
  RoleType,
  SchedulePreset,
  Structure,
  StructureHistory,
  StructureType,
  TechId,
  Tile,
  UndoBuildAction,
  WeaponId,
  WeaponType,
} from './types';

export { evaluateReciprocityForPawn, respondToReciprocityOffer };

const JOB_TO_ROLE: Partial<Record<PawnJob['type'], RoleType>> = {
  build: 'builder',
  craft_weapon: 'builder',
  repair: 'builder',
  deconstruct: 'builder',
  mine: 'miner',
  chop: 'grower',
  harvest: 'grower',
  sow: 'grower',
  cook: 'cook',
  tend: 'doctor',
  rescue: 'doctor',
  haul: 'hauler',
  clean: 'hauler',
  research: 'researcher',
};

// Keep travelers in the living roster, but never use their saved map coordinates.
function isCampColonist(pawn: Pawn): boolean {
  return pawn.faction === 'colony' && !pawn.dead && isAtCamp(pawn);
}

function isPawnAway(state: GameState, pawn: Pawn): boolean {
  if (Boolean(pawn.awayOnExpeditionId) || !isAtCamp(pawn)) return true;
  if (state.activeExpeditions?.some((e) => e.pawnIds?.includes(pawn.id))) return true;
  if (
    state.firstLight?.enabled &&
    state.firstLight.choiceMade === 'send_scout' &&
    !state.firstLight.scoutReturned &&
    state.firstLight.scoutPawnId === pawn.id
  ) {
    return true;
  }
  return false;
}

export function isWithdrawingUnderTruce(p: Pawn): boolean {
  return p.faction === 'raider' && !!p.fleeing && p.job.label === 'Leaving with tribute';
}

function isRoleDisabledForPawn(pawn: Pawn, role: RoleType): boolean {
  return !pawn.roles[role] || (pawn.priorities?.[role] ?? (pawn.roles[role] ? 2 : 0)) === 0;
}

export function addAlert(
  state: GameState,
  title: string,
  detail: string,
  severity: GameAlert['severity'],
  focusX?: number,
  focusY?: number,
  project?: { projectId?: string; actorId: string }
) {
  const id = uid('alert');
  state.alerts.unshift({
    id,
    title,
    detail,
    severity,
    createdAt: state.gameTime,
    focusX,
    focusY,
    ...project,
  });
  if (state.alerts.length > 10) {
    state.alerts.length = 10;
  }
  if (!state.eventLog) state.eventLog = [];
  const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((state.hour % 1) * 60)).padStart(2, '0');
  state.eventLog.unshift(`D${state.day} ${hh}:${mm} — ${title}: ${detail}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  if (!state.eventHistory) state.eventHistory = [];
  state.eventHistory.unshift({
    id,
    day: state.day,
    hour: state.hour,
    severity,
    title,
    detail,
    focusX,
    focusY,
    ...project,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;

  if (severity === 'danger') sound.play('alert');
  else if (severity === 'good') sound.play('good');
}

export function completeActiveQuest(state: GameState): boolean {
  const q = state.activeQuest;
  if (!q) return false;
  if ((state.resources[q.needType] ?? 0) < q.needAmount) return false;
  state.resources[q.needType] -= q.needAmount;
  if (q.needType==='raw_food' || q.needType==='meal')
    settleKitchen(state,q.needType==='raw_food'?q.needAmount:0,q.needType==='meal'?q.needAmount:0);
  state.resources.silver += q.rewardSilver;
  state.resources.medicine += q.rewardMed;
  state.activeQuest = null;
  sound.play('victory');
  haptic(25, state);
  addAlert(
    state,
    `Quest Completed: ${q.title}`,
    `Orbital drop received: +${q.rewardSilver} Silver & +${q.rewardMed} Medicine!`,
    'good'
  );
  return true;
}

export function addFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color = '#f8fafc'
) {
  state.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.2,
    maxLife: 1.2,
  });
}

export function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count = 6,
  speed = 2.2
) {
  const cap = state.hudPrefs?.lowPerf ? 28 : 80;
  if (state.particles.length >= cap) return;
  const n = state.hudPrefs?.lowPerf ? Math.max(1, Math.floor(count * 0.5)) : count;
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.3 + Math.random() * 0.7) * speed;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 0.35 + Math.random() * 0.35,
      maxLife: 0.7,
      size: 2 + Math.random() * 2.8,
      color,
    });
  }
}

export function addThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  gameTime: number
) {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = gameTime + durationSec;
  } else {
    pawn.thoughts.push({
      id,
      label,
      moodDelta,
      expiresAt: gameTime + durationSec,
    });
  }
}

export function canAfford(
  state: GameState,
  cost: Partial<Record<ExtendedResourceType, number>>
): boolean {
  for (const [k, v] of Object.entries(cost)) {
    if ((state.resources[k as ExtendedResourceType] ?? 0) < (v ?? 0)) return false;
  }
  return true;
}

export function spendResources(
  state: GameState,
  cost: Partial<Record<ExtendedResourceType, number>>
) {
  for (const [k, v] of Object.entries(cost)) {
    const key = k as ExtendedResourceType;
    state.resources[key] = Math.max(
      0,
      (state.resources[key] ?? 0) - (v ?? 0)
    );
  }
  if (cost.raw_food || cost.meal) settleKitchen(state,cost.raw_food,cost.meal);
}

export function refundResources(
  state: GameState,
  cost: Partial<Record<ExtendedResourceType, number>>,
  ratio = 1
) {
  for (const [k, v] of Object.entries(cost)) {
    if (v) {
      const key = k as ExtendedResourceType;
      state.resources[key] =
        (state.resources[key] ?? 0) + Math.round(v * ratio);
    }
  }
}

/**
 * Atomic, zero-arbitrage trade execution (P0-02):
 * - Requires active trader with sufficient stock & silver reserves
 * - Applies market multipliers strictly to Silver leg (buyUnitPrice >= 1.35 * sellUnitPrice always)
 * - Caps goodwill gain to once per caravan visit (no infinite click-farming)
 */
const tradedCaravanGoodwillVisits = new Set<string>();

export function executeTrade(state: GameState, offerId: string): boolean {
  if (!state.trader.available) return false;
  const offer = TRADE_OFFERS.find((o) => o.id === offerId);
  if (!offer) return false;

  if (!state.trader.stock) state.trader.stock = { ...DEFAULT_TRADER_STOCK };
  if (state.trader.traderSilver === undefined) state.trader.traderSilver = DEFAULT_TRADER_SILVER;

  const { giveAmount, receiveAmount } = getOfferEffectivePrice(offer, state.marketMultipliers, state);

  if ((state.resources[offer.give.type] ?? 0) < giveAmount) return false;

  if (offer.side === 'buy') {
    const availStock = state.trader.stock[offer.receive.type] ?? 0;
    if (availStock < receiveAmount) return false;
    state.trader.stock[offer.receive.type] = availStock - receiveAmount;
    state.trader.traderSilver += giveAmount;
  } else {
    if (state.trader.traderSilver < receiveAmount) return false;
    state.trader.traderSilver -= receiveAmount;
    state.trader.stock[offer.give.type] = (state.trader.stock[offer.give.type] ?? 0) + giveAmount;
  }

  state.resources[offer.give.type] = Math.max(0, (state.resources[offer.give.type] ?? 0) - giveAmount);
  if (offer.give.type==='raw_food' || offer.give.type==='meal')
    settleKitchen(state,offer.give.type==='raw_food'?giveAmount:0,offer.give.type==='meal'?giveAmount:0);
  state.resources[offer.receive.type] = (state.resources[offer.receive.type] ?? 0) + receiveAmount;

  const visitKey = state.trader.visitId ?? `${state.trader.name}_${Math.floor(state.trader.leavesAt)}`;
  if (!tradedCaravanGoodwillVisits.has(visitKey)) {
    tradedCaravanGoodwillVisits.add(visitKey);
    adjustFactionGoodwill(state, state.trader.factionId ?? 'starfarer_guild', 3);
  }
  sound.play('trade');
  haptic(14, state);
  return true;
}

export function haptic(ms = 18, state?: GameState) {
  if (state?.hudPrefs?.noHaptics) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore
    }
  }
}

export function craftFlakArmor(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn || !isAtCamp(pawn) || pawn.hasArmor) return false;
  if (!state.research.unlocked.armory) return false;
  if (state.resources.steel < 15) return false;
  state.resources.steel -= 15;
  pawn.hasArmor = true;
  sound.play('build');
  haptic(20, state);
  addFloatingText(state, pawn.x, pawn.y - 0.5, '+Composite Vest!', '#fbbf24');
  return true;
}

export function getPrisonerRecruitCost(state: GameState): number {
  return hasBuiltStructure(state, 'prison_bed') ? 10 : 25;
}

export function recruitDownedRaider(state: GameState, raiderId: string): boolean {
  const raider = state.pawns.find(
    (p) => p.id === raiderId && p.faction === 'raider' && p.downed && !p.dead
  );
  if (!raider) return false;
  const cost = getPrisonerRecruitCost(state);
  if (state.resources.silver < cost) return false;

  state.resources.silver -= cost;
  raider.faction = 'colony';
  introduce(state,raider);
  raider.downed = false;
  raider.bleeding = 0;
  raider.hp = Math.round(raider.maxHp * 0.65);
  raider.bodyParts = raider.bodyParts ?? createHealthyBodyParts(raider.maxHp);
  raider.lifeStats = {
    ...(raider.lifeStats ?? createInitialLifeStats(state.day)),
    joinedDay: state.day,
  };
  if (!raider.backstory) raider.backstory = 'Former Frontier Raider';
  raider.shirtColor = '#0ea5e9';
  raider.hatColor = undefined;
  raider.trait = 'Reformed';
  raider.traitDesc = 'Recruited former pirate — grateful for a second chance';
  raider.roles = {
    builder: true,
    miner: true,
    grower: true,
    cook: false,
    doctor: false,
    hauler: true,
    researcher: false,
  };
  raider.priorities = {
    builder: 2,
    miner: 2,
    grower: 2,
    cook: 0,
    doctor: 0,
    hauler: 2,
    researcher: 0,
  };
  raider.schedule = 'standard';
  raider.food = 75;
  raider.rest = 75;
  raider.joy = 65;
  raider.social = 60;
  raider.comfort = 60;
  raider.mood = 74;
  raider.memories = raider.memories ?? [];
  raider.job = { type: 'idle', label: 'Recruited!' };
  addThought(raider, 'recruited', 'New beginning', 12, 180, state.gameTime);
  addPawnMemory(state, raider, {
    kind: 'recruited',
    moodDelta: 8,
    summary: `Spared and recruited into ${state.colonyName} after capture.`,
  });
  addFloatingText(state, raider.x, raider.y - 0.6, `${raider.name} Joined!`, '#4ade80');
  addAlert(
    state,
    `Recruited ${raider.name}!`,
    `${raider.name} joined your colony for ${cost} Silver with their ${WEAPONS[raider.weapon].name}!`,
    'good',
    raider.x,
    raider.y
  );
  haptic(30, state);
  return true;
}

export function ransomPrisoner(state: GameState, raiderId: string): boolean {
  const idx = state.pawns.findIndex(
    (p) => p.id === raiderId && p.faction === 'raider' && p.downed && !p.dead
  );
  if (idx === -1) return false;
  const pris = state.pawns[idx];
  const wasFriendlyFaction =
    pris.factionId === 'starfarer_guild' || pris.factionId === 'outlander_union';
  const payout = wasFriendlyFaction ? 25 : 75;
  state.resources.silver += payout;
  if (wasFriendlyFaction) {
    adjustFactionGoodwill(state, pris.factionId, -25);
  }
  addFloatingText(state, pris.x, pris.y - 0.5, `+${payout} Silver (Ransom)`, '#facc15');
  addAlert(
    state,
    `Prisoner Ransomed: ${pris.name}`,
    wasFriendlyFaction
      ? `Returned ${pris.name} for ${payout} Silver (-25 Goodwill penalty for unlawful arrest).`
      : `A frontier syndicate paid +${payout} Silver to ransom ${pris.name}.`,
    wasFriendlyFaction ? 'warn' : 'good'
  );
  state.pawns.splice(idx, 1);
  sound.play('trade');
  haptic(25, state);
  return true;
}

export function openVisitorProfile(state: GameState, visitorId: string): boolean {
  if (state.pendingEvent) return false;
  const v = state.pawns.find(
    (p) => p.id === visitorId && (p.faction === 'visitor' || p.faction === 'trader') && !p.dead
  );
  if (!v) return false;
  state.pendingEvent = {
    id: uid('ev'),
    kind: 'traveler_offer',
    title: v.faction === 'trader' ? `Caravan Merchant: ${v.name}` : `Passing Traveler: ${v.name}`,
    story:
      v.faction === 'trader'
        ? `${v.name} is traveling with the frontier caravan. You can recruit them for your settlement, send them on their way, or arrest them (risky!).`
        : `${v.name} is passing near ${state.colonyName}. Inspect their skills — invite them to settle, let them pass, or arrest them into prison!`,
    backstory: v.backstory ?? 'Frontier Drifter',
    age: v.age ?? 28,
    giftNote: v.faction === 'trader' ? 'Carries merchant supplies (+35 Silver)' : undefined,
    giftSilver: v.faction === 'trader' ? 35 : 0,
    candidate: v,
  };
  requestIncidentPause(state, 'event', `Reviewing visitor ${v.name}`);
  sound.play('click');
  return true;
}

export function resolveArrivalEvent(
  state: GameState,
  decision: 'accept' | 'decline' | 'arrest' | 'expired'
): boolean {
  const ev = state.pendingEvent;
  if (!ev) return false;
  const cand = ev.candidate;
  const center = getColonyCenter(state);
  const existingIdx = state.pawns.findIndex((p) => p.id === cand.id);

  if (decision === 'expired') {
    const timer = state.eventWait?.arrival;
    if (!handsFreeActive(state) ||
        timer?.id !== ev.id || timer.until > state.gameTime) return false;
    addAlert(state, 'Arrival offer expired', cand.name + ' moved on without joining. No gifts were accepted.', 'info');
  } else if (decision === 'accept') {
    const spot =
      existingIdx >= 0
        ? { x: state.pawns[existingIdx].x, y: state.pawns[existingIdx].y }
        : findNearestWalkable(state, center.x + (simulationRandom() - 0.5) * 4, center.y + (simulationRandom() - 0.5) * 4, 'colony');
    const joined: Pawn = {
      ...cand,
      faction: 'colony',
      x: spot.x,
      y: spot.y,
      downed: false,
      dead: false,
      leavesAt: undefined,
      bodyParts: cand.bodyParts ?? createHealthyBodyParts(cand.maxHp),
      lifeStats: {
        ...(cand.lifeStats ?? createInitialLifeStats(state.day)),
        joinedDay: state.day,
      },
      backstory: cand.backstory ?? ev.backstory,
      mood: 76,
      food: 82,
      rest: 82,
      job: { type: 'idle', label: 'Settling in' },
      path: [],
    };
    introduce(state,joined);
    addThought(joined, 'welcomed', 'Welcomed to colony', 10, 180, state.gameTime);
    if (existingIdx >= 0) {
      state.pawns[existingIdx] = joined;
    } else {
      state.pawns.push(joined);
    }
    if (ev.giftSilver) state.resources.silver += ev.giftSilver;
    if (ev.giftMed) state.resources.medicine += ev.giftMed;
    addFloatingText(state, joined.x, joined.y - 0.6, `${joined.name} Joined!`, '#4ade80');
    addAlert(
      state,
      `${joined.name} Joined ${state.colonyName}!`,
      `${joined.name} (${joined.trait} · ${joined.backstory ?? ev.backstory}) is now a colonist!`,
      'good',
      joined.x,
      joined.y
    );
    sound.play('good');
    if (ev.pursuersCount && ev.pursuersCount > 0) {
      triggerStorytellerEvent(state, 'raid');
    }
  } else if (decision === 'arrest') {
    const spot =
      existingIdx >= 0
        ? { x: state.pawns[existingIdx].x, y: state.pawns[existingIdx].y }
        : findNearestWalkable(state, center.x + 2, center.y + 1, 'colony');
    const wasCaravanOrVisitor = cand.faction === 'trader' || cand.faction === 'visitor';
    const factionHit = cand.factionId ?? (cand.faction === 'trader' ? 'starfarer_guild' : 'outlander_union');
    const prisoner: Pawn = {
      ...cand,
      faction: 'raider',
      factionId: factionHit,
      x: spot.x,
      y: spot.y,
      hp: Math.max(30, Math.round(cand.maxHp * 0.45)),
      downed: true,
      bleeding: 0,
      leavesAt: undefined,
      hatColor: '#450a0a',
      job: { type: 'idle', label: 'Captured Prisoner' },
      path: [],
    };
    if (existingIdx >= 0) {
      state.pawns[existingIdx] = prisoner;
    } else {
      state.pawns.push(prisoner);
    }
    if (wasCaravanOrVisitor) {
      adjustFactionGoodwill(state, factionHit, -45);
      state.trader.available = false;
      for (const companion of state.pawns) {
        if (
          companion.id !== prisoner.id &&
          !companion.dead &&
          (companion.faction === 'trader' || companion.faction === 'visitor')
        ) {
          companion.faction = 'raider';
          companion.raiderRole = 'flanker';
          companion.hatColor = '#7f1d1d';
          companion.leavesAt = undefined;
          setSpeechBubble(companion, '😠', state.gameTime, 5, 'Betrayal!');
        }
      }
      for (const col of state.pawns) {
        if (col.faction === 'colony' && !col.dead && col.trait === 'Kind') {
          addThought(col, 'arrested_guest', 'Arrested peaceful guest', -8, 180, state.gameTime);
        }
      }
    }
    addFloatingText(state, prisoner.x, prisoner.y - 0.6, `Arrested ${prisoner.name}!`, '#f59e0b');
    addAlert(
      state,
      `Captured Prisoner: ${prisoner.name}`,
      wasCaravanOrVisitor
        ? `Diplomatic outrage! ${factionHit.replace('_', ' ')} lost -45 Goodwill and companions turned hostile!`
        : `Tap ${prisoner.name} to Recruit or Ransom! Build a Prison Cot to lower recruit cost.`,
      wasCaravanOrVisitor ? 'danger' : 'warn',
      prisoner.x,
      prisoner.y
    );
    sound.play('draft');
  } else {
    if (existingIdx >= 0) {
      state.pawns[existingIdx].leavesAt = state.gameTime;
    }
    if (!state.exiledNames) state.exiledNames = [];
    state.exiledNames.push({ name: cand.name, day: state.day, trait: cand.trait });
    if (state.exiledNames.length > 8) state.exiledNames.shift();
    addAlert(
      state,
      `Turned Away ${cand.name}`,
      `${cand.name} moved on down the frontier trail... they may remember this.`,
      'info'
    );
    sound.play('click');
  }

  state.pendingEvent = null;
  if (state.eventWait?.arrival?.id === ev.id) delete state.eventWait.arrival;
  if (decision !== 'expired' && !state.pendingRaidNegotiation && state.speed === 0 && state.pauseReason === 'event' && !(ev.pursuersCount && decision === 'accept')) {
    state.speed = state.lastActiveSpeed ?? 1;
    state.pauseReason = null;
    state.pauseDetail = undefined;
  }
  if (decision !== 'expired') haptic(25, state);
  return true;
}

/**
 * Field Medkit (Part 10 Realistic Stabilization):
 * - Usable live OR while inspecting the Full Profile modal (pauseReason === 'modal'),
 *   or on manual pause for critical bleeding only.
 * - Stops bleeding, treats open limb wounds, +18 HP, 12s stabilization cooldown
 * - Critically wounded pawns (<40% HP) remain recovering until tended/rested!
 */
export function criticalBloodLoss(pawn: Pawn): boolean {
  return isCampColonist(pawn) && pawn.bleeding > 0 &&
    (pawn.hp <= pawn.maxHp * 0.2 || pawn.hp / pawn.bleeding <= 10);
}

// Only a critical bleed permits emergency aid on manual pause. Never resume
// the simulation, spend automatically, or bypass a blocking raid decision.
export function canApplyAidNow(state: GameState, pawn: Pawn): boolean {
  return !state.gameOver && !state.victory && !decisionBlocks(state) && isCampColonist(pawn) &&
    (state.speed !== 0 || state.pauseReason === 'modal' ||
     (state.pauseReason === 'manual' && criticalBloodLoss(pawn)));
}

export function useFieldMedkit(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find(p => p.id === pawnId);
  if (!pawn || !canApplyAidNow(state, pawn)) return false;
  if (state.resources.medicine < 1) return false;
  if (pawn.hp >= pawn.maxHp && pawn.bleeding <= 0 && !pawn.downed && !pawn.illness) return false;
  if (recovering(state, pawn)) {
    return false;
  }

  state.resources.medicine -= 1;
  pawn.bleeding = 0;
  if (pawn.job.type === 'idle' && pawn.job.label === PRESSURE_LABEL) {
    pawn.job = { type: 'idle', label: 'Stabilized' };
    pawn.lastAiEval = 0;
  }
  pawn.hp = Math.min(pawn.maxHp, pawn.hp + 18);
  pawn.medicalRecoveryUntil = state.gameTime + 12;
  if (pawn.bodyParts) {
    for (const part of Object.values(pawn.bodyParts)) {
      part.bleeding = 0;
      if (part.status !== 'healthy') {
        part.treated = true;
        part.treatedBy = 'Field Medkit';
        part.hp = Math.min(part.maxHp, part.hp + Math.round(part.maxHp * 0.25));
      }
    }
  }
  // Only stand up immediately if HP >= 35% of maxHp; otherwise stabilized & awaiting bed/doctor
  if (pawn.downed && pawn.hp >= pawn.maxHp * 0.35) {
    pawn.downed = false;
  } else if (pawn.downed) {
    pawn.job = { type: 'idle', label: 'Stabilized (Needs Doctor/Bed)' };
  }
  pawn.stabilizedWhileDown = pawn.downed;
  if (pawn.illness) {
    pawn.illness.immunity = Math.min(1, pawn.illness.immunity + 0.24);
  }
  addThought(pawn, 'tended', 'Stabilized with Field Medkit', 5, 120, state.gameTime);
  spawnParticles(state, pawn.x, pawn.y, '#4ade80', 10, 2.2);
  addFloatingText(state, pawn.x, pawn.y - 0.6, pawn.downed ? 'Stabilized (+18 HP)' : '+18 HP Bandaged!', '#4ade80');
  sound.play('bandage');
  haptic(20, state);
  return true;
}

export function installBionicUpgrade(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn || !isAtCamp(pawn) || pawn.hasBionic) return false;
  if (!state.research.unlocked.medicine_craft && !state.research.unlocked.armory) return false;
  if (state.resources.steel < 40 || state.resources.medicine < 2) return false;

  state.resources.steel -= 40;
  state.resources.medicine -= 2;
  pawn.hasBionic = true;
  pawn.maxHp += 25;
  pawn.hp = Math.min(pawn.maxHp, pawn.hp + 25);
  if (pawn.bodyParts?.left_arm) {
    pawn.bodyParts.left_arm.hp = pawn.bodyParts.left_arm.maxHp;
    pawn.bodyParts.left_arm.status = 'healthy';
    pawn.bodyParts.left_arm.bleeding = 0;
    pawn.bodyParts.left_arm.treated = true;
    pawn.bodyParts.left_arm.injuryLabel = 'Bionic Servo-Arm';
  }
  spawnParticles(state, pawn.x, pawn.y, '#22d3ee', 14, 2.8);
  addFloatingText(state, pawn.x, pawn.y - 0.6, 'Bionic Installed!', '#22d3ee');
  addThought(pawn, 'bionic_joy', 'Bionic augmentation', 8, 240, state.gameTime);
  sound.play('milestone');
  haptic(30, state);
  return true;
}

// ── WAVE 31: LIVE MEDICAL BED REST, PROSTHETICS/BIONICS, PHYSICAL RESCUE & BATTERY ZZZT ──

type LiveMedPawn = Pawn & {
  implants?: Partial<PawnImplants>;
  medicalRecovery?: MedicalRecoveryState;
  tendedDoctorSkill?: number;
  carryingPawnId?: string | null;
  inBedForRecovery?: boolean;
};

type LiveMedGameState = GameState & {
  lastBatteryZzztAt?: number;
  batteryZzztCount?: number;
};

export type ProstheticInstallTier =
  | 'peg'
  | 'wooden'
  | 'peg_leg'
  | 'wooden_hand'
  | 'steel'
  | 'steel_prosthetic'
  | 'steel_prosthetic_leg'
  | 'steel_prosthetic_arm'
  | 'bionic'
  | 'bionic_leg'
  | 'bionic_arm'
  | 'bionic_eye'
  | 'neural'
  | 'neural_ai_chip';

export interface ProstheticInstallResult {
  ok: boolean;
  implantId: CraftableImplantId | null;
  slot: LimbSlot;
  costPaid: { wood: number; steel: number; component: number; silver: number; medicine: number };
  modifiers: LimbPerformanceModifiers;
  postOpBedRestDays: number;
  reason: string;
}

export interface BatteryZzztRiskReport {
  risk: number;
  storedWh: number;
  operationalBatteries: number;
  unroofedBatteries: number;
  isWetWeather: boolean;
  isolatedBySwitch: boolean;
  targetTile: { x: number; y: number } | null;
}

export interface BatteryZzztEventResult {
  triggered: boolean;
  drainedWh: number;
  tileX: number;
  tileY: number;
  fireIntensity: number;
  damageDealt: number;
  reason: string;
}

const BATTERY_ZZZT_MIN_DAY = 8;
const BATTERY_ZZZT_MIN_WH = 400;
const BATTERY_ZZZT_COOLDOWN_SEC = 180;
const BATTERY_ZZZT_BUCKET_SEC = 30;

function round4Med(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function getPawnImplants(pawn: Pawn): PawnImplants {
  const ext = pawn as LiveMedPawn;
  if (!ext.implants) return createNaturalImplants();
  return normalizePawnImplants(ext.implants);
}

function storeSparsePawnImplants(pawn: Pawn, next: PawnImplants): void {
  const ext = pawn as LiveMedPawn;
  const sparse: Partial<PawnImplants> = {};
  let hasNonNatural = false;
  (Object.keys(next) as LimbSlot[]).forEach((slot) => {
    if (next[slot] !== 'natural') {
      sparse[slot] = next[slot];
      hasNonNatural = true;
    }
  });
  if (hasNonNatural) {
    ext.implants = sparse;
  } else {
    delete ext.implants;
  }
}

export function getPawnMedicalRecovery(pawn: Pawn): MedicalRecoveryState {
  const ext = pawn as LiveMedPawn;
  if (!ext.medicalRecovery) return createInitialMedicalRecoveryState();
  return {
    bedRestDaysRemaining: Math.max(0, Number(ext.medicalRecovery.bedRestDaysRemaining) || 0),
    bedRestReason: ext.medicalRecovery.bedRestReason || '',
    lastTendedDay:
      typeof ext.medicalRecovery.lastTendedDay === 'number' && Number.isFinite(ext.medicalRecovery.lastTendedDay)
        ? ext.medicalRecovery.lastTendedDay
        : -1,
    surgeryRecoveryDays: Math.max(0, Number(ext.medicalRecovery.surgeryRecoveryDays) || 0),
  };
}

function storeSparseMedicalRecovery(pawn: Pawn, next: MedicalRecoveryState): void {
  const ext = pawn as LiveMedPawn;
  if (next.bedRestDaysRemaining > 0.0001 || next.surgeryRecoveryDays > 0.0001) {
    ext.medicalRecovery = {
      bedRestDaysRemaining: Math.round(Math.max(0, next.bedRestDaysRemaining) * 1000) / 1000,
      bedRestReason: next.bedRestReason || 'Mandatory bed rest',
      lastTendedDay: next.lastTendedDay,
      surgeryRecoveryDays: Math.round(Math.max(0, next.surgeryRecoveryDays) * 1000) / 1000,
    };
  } else {
    delete ext.medicalRecovery;
    ext.inBedForRecovery = false;
  }
}

export function isPawnOnMandatoryBedRest(pawn: Pawn): boolean {
  const ext = pawn as LiveMedPawn;
  return isColonistRestrictedToBedRest(ext.medicalRecovery);
}

export function assignPawnMandatoryBedRest(
  state: GameState,
  pawn: Pawn,
  requiredDays: number,
  reason: string,
  opts?: { isSurgery?: boolean; stackWithExisting?: boolean; doctorSkill?: number }
): MedicalRecoveryState {
  const cur = getPawnMedicalRecovery(pawn);
  const next = assignMandatoryBedRest(cur, requiredDays, reason, {
    isSurgery: opts?.isSurgery,
    stackWithExisting: opts?.stackWithExisting,
    currentDay: state.day,
  });
  storeSparseMedicalRecovery(pawn, next);
  if (typeof opts?.doctorSkill === 'number' && Number.isFinite(opts.doctorSkill)) {
    (pawn as LiveMedPawn).tendedDoctorSkill = Math.max(0, Math.min(20, opts.doctorSkill));
  }
  return next;
}

function calibratedLimbEfficiency(tier: ImplantTier): number {
  switch (tier) {
    case 'missing':
      return 0.45;
    case 'peg_leg':
    case 'wooden_hand':
      return 0.56; // 1 peg/wooden + 1 natural = (0.56 + 1.0) / 2 = 0.78x
    case 'steel_prosthetic_leg':
    case 'steel_prosthetic_arm':
      return 0.84; // 1 steel + 1 natural = (0.84 + 1.0) / 2 = 0.92x
    case 'bionic_leg':
    case 'bionic_arm':
      return 1.5; // 1 bionic + 1 natural = (1.50 + 1.0) / 2 = 1.25x (2 bionic capped at 1.35x)
    case 'bionic_eye':
      return 1.25;
    case 'neural_ai_chip':
      return 1.15;
    case 'natural':
    default:
      return 1.0;
  }
}

/**
 * Live prosthetic/bionic/missing-limb stat modifiers applied across movement, work, accuracy & research:
 * - Missing limb: 0.45 efficiency (1 missing leg -> 0.725x, missing eye -> 0.45x)
 * - Peg Leg / Wooden Hand: 0.78x (1 limb)
 * - Steel Prosthetic: 0.92x (1 limb)
 * - Bionic Limb / Eye: 1.25x (1 limb, capped at 1.35x for dual bionics)
 * - Neural AI Chip: +15% work & research (1.15x)
 */
export function getPawnProstheticModifiers(pawn: Pawn): LimbPerformanceModifiers {
  const implants = getPawnImplants(pawn);
  const base = computeLimbPerformanceModifiers(implants);
  const rawMove = (calibratedLimbEfficiency(implants.left_leg) + calibratedLimbEfficiency(implants.right_leg)) / 2;
  const moveSpeedMult = round4Med(Math.min(1.35, Math.max(0.45, rawMove)));
  const rawWork = (calibratedLimbEfficiency(implants.left_arm) + calibratedLimbEfficiency(implants.right_arm)) / 2;
  const neuralMult = implants.brain === 'neural_ai_chip' ? 1.15 : 1.0;
  const workSpeedMult = round4Med(Math.min(1.5, Math.max(0.45, Math.min(1.35, rawWork) * neuralMult)));
  const eyeEff = calibratedLimbEfficiency(implants.eye);
  const armSteady = rawWork < 1 ? 0.85 + 0.15 * rawWork : 1.0;
  const accuracyMult = round4Med(Math.min(1.35, Math.max(0.4, eyeEff * armSteady)));
  const researchMult = round4Med(neuralMult);

  return {
    ...base,
    moveSpeedMult,
    workSpeedMult,
    accuracyMult,
    researchMult,
  };
}

export function resolveProstheticImplantId(
  slot: LimbSlot,
  tier: ProstheticInstallTier
): CraftableImplantId | null {
  if (slot === 'left_leg' || slot === 'right_leg') {
    if (tier === 'peg' || tier === 'wooden' || tier === 'peg_leg') return 'peg_leg';
    if (tier === 'steel' || tier === 'steel_prosthetic' || tier === 'steel_prosthetic_leg') {
      return 'steel_prosthetic_leg';
    }
    if (tier === 'bionic' || tier === 'bionic_leg') return 'bionic_leg';
    return null;
  }
  if (slot === 'left_arm' || slot === 'right_arm') {
    if (tier === 'peg' || tier === 'wooden' || tier === 'wooden_hand') return 'wooden_hand';
    if (tier === 'steel' || tier === 'steel_prosthetic' || tier === 'steel_prosthetic_arm') {
      return 'steel_prosthetic_arm';
    }
    if (tier === 'bionic' || tier === 'bionic_arm') return 'bionic_arm';
    return null;
  }
  if (slot === 'eye') {
    if (tier === 'bionic' || tier === 'bionic_eye') return 'bionic_eye';
    return null;
  }
  if (slot === 'brain') {
    if (tier === 'neural' || tier === 'neural_ai_chip') return 'neural_ai_chip';
    return null;
  }
  return null;
}

export function getProstheticInstallCost(implantId: CraftableImplantId): {
  wood: number;
  steel: number;
  component: number;
  silver: number;
  medicine: number;
} {
  const entry = IMPLANT_CATALOG[implantId];
  const craft: Readonly<ImplantCraftCost> = entry.craftCost;
  const medicine = entry.surgeryTier === 'bionic' || entry.surgeryTier === 'neural' ? 2 : 1;
  return {
    wood: craft.wood ?? 0,
    steel: craft.steel ?? 0,
    component: craft.component ?? 0,
    silver: craft.silver ?? 0,
    medicine,
  };
}

/**
 * Surgical installation helper with real Wood/Steel/Component/Silver/Medicine costs (zero freebies!),
 * immediate prosthetic/bionic modifier application, and mandatory post-op bed rest.
 */
export function installColonyProsthetic(
  state: GameState,
  pawnId: string,
  slot: LimbSlot,
  tier: ProstheticInstallTier
): ProstheticInstallResult {
  const zeroCost = { wood: 0, steel: 0, component: 0, silver: 0, medicine: 0 };
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn || !isAtCamp(pawn)) {
    return {
      ok: false,
      implantId: null,
      slot,
      costPaid: zeroCost,
      modifiers: computeLimbPerformanceModifiers(createNaturalImplants()),
      postOpBedRestDays: 0,
      reason: 'Colonist not found at colony camp.',
    };
  }

  const implantId = resolveProstheticImplantId(slot, tier);
  if (!implantId) {
    return {
      ok: false,
      implantId: null,
      slot,
      costPaid: zeroCost,
      modifiers: getPawnProstheticModifiers(pawn),
      postOpBedRestDays: 0,
      reason: `Implant tier "${tier}" is incompatible with ${LIMB_SLOT_LABELS[slot]}.`,
    };
  }

  const entry = IMPLANT_CATALOG[implantId];
  const cost = getProstheticInstallCost(implantId);
  const availWood = state.resources.wood ?? 0;
  const availSteel = state.resources.steel ?? 0;
  const availComp = state.resources.component ?? 0;
  const availSilver = state.resources.silver ?? 0;
  const availMed = state.resources.medicine ?? 0;

  if (
    availWood < cost.wood ||
    availSteel < cost.steel ||
    availComp < cost.component ||
    availSilver < cost.silver ||
    availMed < cost.medicine
  ) {
    const missing: string[] = [];
    if (availWood < cost.wood) missing.push(`Wood (${availWood}/${cost.wood})`);
    if (availSteel < cost.steel) missing.push(`Steel (${availSteel}/${cost.steel})`);
    if (availComp < cost.component) missing.push(`Component (${availComp}/${cost.component})`);
    if (availSilver < cost.silver) missing.push(`Silver (${availSilver}/${cost.silver})`);
    if (availMed < cost.medicine) missing.push(`Medicine (${availMed}/${cost.medicine})`);
    return {
      ok: false,
      implantId,
      slot,
      costPaid: zeroCost,
      modifiers: getPawnProstheticModifiers(pawn),
      postOpBedRestDays: 0,
      reason: `Insufficient surgical materials: ${missing.join(', ')}.`,
    };
  }

  // Atomic deduction (zero freebies)
  state.resources.wood = round4Med(availWood - cost.wood);
  state.resources.steel = round4Med(availSteel - cost.steel);
  if (cost.component > 0) {
    state.resources.component = round4Med(availComp - cost.component);
  }
  state.resources.silver = round4Med(availSilver - cost.silver);
  state.resources.medicine = round4Med(availMed - cost.medicine);

  const implants = getPawnImplants(pawn);
  implants[slot] = implantId;
  storeSparsePawnImplants(pawn, implants);

  // Sync bodyParts display & clear severed/crippled injury status on the replaced limb
  const bpSlot: BodyPartSlot | null =
    slot === 'left_leg' || slot === 'right_leg' || slot === 'left_arm' || slot === 'right_arm'
      ? slot
      : slot === 'eye'
        ? 'head'
        : null;
  if (bpSlot && pawn.bodyParts?.[bpSlot]) {
    const part = pawn.bodyParts[bpSlot];
    part.hp = part.maxHp;
    part.status = 'healthy';
    part.bleeding = 0;
    part.treated = true;
    part.injuryLabel = entry.name;
  }

  // Mandatory post-op bed rest
  const postOpDays = computeRequiredBedRestDays(1.0, 0, entry.surgeryTier);
  assignPawnMandatoryBedRest(state, pawn, postOpDays, `Post-op recovery (${entry.name})`, {
    isSurgery: true,
    stackWithExisting: true,
  });

  const modifiers = getPawnProstheticModifiers(pawn);
  spawnParticles(state, pawn.x, pawn.y, entry.tierClass === 'bionic' || entry.tierClass === 'neural' ? '#22d3ee' : '#fbbf24', 12, 2.5);
  addFloatingText(state, pawn.x, pawn.y - 0.65, `${entry.shortLabel} Installed!`, '#22d3ee');
  addThought(
    pawn,
    entry.tierClass === 'bionic' || entry.tierClass === 'neural' ? 'bionic_joy' : 'prosthetic_relief',
    `Fitted with ${entry.name}`,
    entry.tierClass === 'bionic' || entry.tierClass === 'neural' ? 8 : 4,
    240,
    state.gameTime
  );
  addAlert(
    state,
    `Surgery Complete: ${pawn.name}`,
    `Installed ${entry.name} (${LIMB_SLOT_LABELS[slot]}). Mandatory ${postOpDays.toFixed(1)}d bed rest ordered.`,
    'good',
    pawn.x,
    pawn.y
  );
  sound.play('milestone');
  haptic(25, state);

  return {
    ok: true,
    implantId,
    slot,
    costPaid: cost,
    modifiers,
    postOpBedRestDays: postOpDays,
    reason: `Installed ${entry.name} in ${LIMB_SLOT_LABELS[slot]}.`,
  };
}

/**
 * Deterministic severe-hit limb crippling/amputation check (zero Math.random() / zero simulationRandom()).
 * Can sever/cripple left_leg, right_leg, left_arm, right_arm, or eye on severe combat hits.
 */
export function evaluateCombatLimbLossForPawn(
  state: GameState,
  pawn: Pawn,
  effectiveDamage: number,
  targetPart?: CombatTargetPart,
  seedSalt = 'combat',
  armorMitigation = 0
): { crippled: boolean; lostSlot: AmputableLimbSlot | null; reason: string } {
  if (pawn.faction !== 'colony' || pawn.dead || effectiveDamage < 22) {
    return { crippled: false, lostSlot: null, reason: 'Below severe limb-loss threshold.' };
  }
  const tickKey = Math.round(state.gameTime * 30);
  const seed = `${state.mapSeed ?? 1}:${tickKey}:${pawn.name}:${seedSalt}`;
  const res = rollCombatLimbLoss(seed, effectiveDamage, targetPart ?? 'random', armorMitigation);
  if (!res.crippled || !res.lostSlot) {
    return { crippled: false, lostSlot: null, reason: res.reason };
  }

  const implants = getPawnImplants(pawn);
  if (implants[res.lostSlot] === 'missing') {
    return { crippled: false, lostSlot: null, reason: `${LIMB_SLOT_LABELS[res.lostSlot]} already missing.` };
  }

  const nextImplants = applyLimbLoss(implants, res.lostSlot);
  storeSparsePawnImplants(pawn, nextImplants);

  const bpSlot: BodyPartSlot = res.lostSlot === 'eye' ? 'head' : res.lostSlot;
  if (!pawn.bodyParts) pawn.bodyParts = createHealthyBodyParts(pawn.maxHp);
  if (pawn.bodyParts[bpSlot]) {
    pawn.bodyParts[bpSlot].hp = 0;
    pawn.bodyParts[bpSlot].status = 'critical';
    pawn.bodyParts[bpSlot].injuryLabel = `Severed ${LIMB_SLOT_LABELS[res.lostSlot]}`;
    pawn.bodyParts[bpSlot].treated = false;
  }

  const requiredDays = Math.max(1.5, computeRequiredBedRestDays(pawn.hp / Math.max(1, pawn.maxHp), 2));
  assignPawnMandatoryBedRest(state, pawn, requiredDays, `Amputated ${LIMB_SLOT_LABELS[res.lostSlot]}`);

  addFloatingText(state, pawn.x, pawn.y - 0.9, `Lost ${LIMB_SLOT_LABELS[res.lostSlot]}!`, '#ef4444');
  addAlert(
    state,
    `Limb Lost: ${pawn.name}`,
    `${pawn.name} suffered a severed ${LIMB_SLOT_LABELS[res.lostSlot]} in combat and requires prosthetic surgery and bed rest.`,
    'danger',
    pawn.x,
    pawn.y
  );

  return { crippled: true, lostSlot: res.lostSlot, reason: res.reason };
}

function isHospitalBedTile(tile: Tile | undefined): boolean {
  if (!tile?.structure || tile.structure.hp <= 0 || tile.designation === 'deconstruct' || tile.fire) {
    return false;
  }
  const t = tile.structure.type as string;
  return t === 'hospital_bed' || t === 'med_bed';
}

function isAnyMedicalBedTile(tile: Tile | undefined): boolean {
  if (!tile?.structure || tile.structure.hp <= 0 || tile.designation === 'deconstruct' || tile.fire) {
    return false;
  }
  const t = tile.structure.type as string;
  return t === 'hospital_bed' || t === 'med_bed' || t === 'bed';
}

export function hasNearbyVitalsMonitor(state: GameState, tx: number, ty: number): boolean {
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const t = state.tiles[iy + dy]?.[ix + dx];
      if (!t?.structure || t.structure.hp <= 0 || t.fire || t.designation === 'deconstruct') continue;
      const stType = t.structure.type as string;
      if (
        stType === 'vitals_monitor' ||
        stType === 'multi_analyzer' ||
        Boolean((t.structure as { vitalsMonitor?: boolean }).vitalsMonitor)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function findBestMedicalBedForPatient(
  state: GameState,
  patient: Pawn
): { x: number; y: number; kind: MedicalBedKind; hasVitalsMonitor: boolean } | null {
  const candidates: Array<{
    x: number;
    y: number;
    kind: MedicalBedKind;
    rank: number;
    enclosed: boolean;
    dist: number;
    hasVitalsMonitor: boolean;
  }> = [];

  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const tile = row[x];
      if (!isAnyMedicalBedTile(tile)) continue;
      const occupied = state.pawns.some(
        (p) =>
          p.id !== patient.id &&
          isCampColonist(p) &&
          ((p.job.type === 'sleep' && p.job.targetX === x && p.job.targetY === y) ||
            (p.job.type === 'rescue' && p.job.rescuePhase === 'evacuating' && p.job.targetX === x && p.job.targetY === y))
      );
      if (occupied) continue;
      const rawType = tile.structure!.type as string;
      const kind: MedicalBedKind =
        rawType === 'hospital_bed' ? 'hospital_bed' : rawType === 'med_bed' ? 'med_bed' : 'bed';
      const rank = kind === 'hospital_bed' ? 0 : kind === 'med_bed' ? 1 : 2;
      const enclosed = isTileEnclosed(state, x, y);
      const dist = Math.abs(x + 0.5 - patient.x) + Math.abs(y + 0.5 - patient.y);
      candidates.push({
        x,
        y,
        kind,
        rank,
        enclosed,
        dist,
        hasVitalsMonitor: hasNearbyVitalsMonitor(state, x, y),
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.hasVitalsMonitor !== b.hasVitalsMonitor) return a.hasVitalsMonitor ? -1 : 1;
    if (a.enclosed !== b.enclosed) return a.enclosed ? -1 : 1;
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.y !== b.y ? a.y - b.y : a.x - b.x;
  });

  const best = candidates[0];
  return {
    x: best.x,
    y: best.y,
    kind: best.kind,
    hasVitalsMonitor: best.hasVitalsMonitor,
  };
}

/**
 * Live bridge to Wave 44 `planPhysicalMedicalRescue`: plans physical carry-to-bed rescues
 * prioritizing hospital_bed > med_bed > bed and free Doctors > healthy colonists.
 */
export function planColonyPhysicalRescue(state: GameState): PlanPhysicalMedicalRescueResult {
  const actors: RescueActorSnapshot[] = state.pawns
    .filter((p) => p.faction === 'colony' && isAtCamp(p))
    .map((p) => {
      const ext = p as LiveMedPawn;
      const rec = getPawnMedicalRecovery(p);
      return {
        id: p.id,
        name: p.name,
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        hp: p.hp,
        maxHp: p.maxHp,
        bleeding: p.bleeding,
        downed: p.downed,
        dead: p.dead,
        isDoctor: Boolean(p.roles.doctor),
        medicalSkill: p.skills.medical,
        busy: p.job.type !== 'idle',
        drafted: p.drafted,
        carryingPawnId: ext.carryingPawnId ?? null,
        inBedForRecovery: Boolean(ext.inBedForRecovery),
        bedRestDaysRemaining: rec.bedRestDaysRemaining,
      };
    });

  const beds: RescueBedTarget[] = [];
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const tile = row[x];
      if (!isAnyMedicalBedTile(tile)) continue;
      const rawType = tile.structure!.type as string;
      const kind: MedicalBedKind =
        rawType === 'hospital_bed' ? 'hospital_bed' : rawType === 'med_bed' ? 'med_bed' : 'bed';
      const occupant = state.pawns.find(
        (p) => isCampColonist(p) && p.job.type === 'sleep' && p.job.targetX === x && p.job.targetY === y
      );
      beds.push({
        id: `bed-${x}-${y}`,
        kind,
        x,
        y,
        occupiedByPawnId: occupant ? occupant.id : null,
        enclosed: isTileEnclosed(state, x, y),
        hasVitalsMonitor: hasNearbyVitalsMonitor(state, x, y),
      });
    }
  }

  return planPhysicalMedicalRescue({
    actors,
    beds,
    day: state.day,
    hour: Math.floor(state.hour),
  });
}

function stepColonyOffBedRecovery(state: GameState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const prevSec = Math.floor(Math.max(0, state.gameTime - dt));
  const currSec = Math.floor(state.gameTime);
  if (currSec <= prevSec) return;
  const dtDays = (currSec - prevSec) / SECONDS_PER_DAY;
  for (const pawn of state.pawns) {
    if (!isCampColonist(pawn) || pawn.downed) continue;
    if (!isPawnOnMandatoryBedRest(pawn)) continue;
    // Pawns currently sleeping in a bed are stepped inside updateColonistJob ('sleep')
    if (pawn.job.type === 'sleep' && isResting(pawn)) continue;
    const rec = getPawnMedicalRecovery(pawn);
    const ext = pawn as LiveMedPawn;
    const tended = rec.lastTendedDay >= 0 && state.day - rec.lastTendedDay <= 2;
    const res = stepBedRestRecovery(rec, dtDays, {
      inBed: false,
      inHospitalBed: false,
      hasVitalsMonitor: false,
      tended,
      doctorSkill: ext.tendedDoctorSkill ?? 0,
      currentDay: state.day,
      currentHp: pawn.hp,
      maxHp: pawn.maxHp,
    });
    storeSparseMedicalRecovery(pawn, res.recovery);
    if (res.newHp !== undefined) {
      pawn.hp = Math.min(pawn.maxHp, Math.max(pawn.hp, res.newHp));
    }
  }
}

// ── WAVE 34 LIVE RIMWORLD POWER ARMOR, SHIELD BELTS & 3-TIER ARMOR ROLLS ────

export type PowerArmorItemId = ArmorId | UtilityBeltId;

type LivePowerArmorState = Omit<GameState, 'rimworldArmory'> & {
  rimworldArmory?: ColonyArmoryState | CompactArmorySave;
  deepTech?: { unlocked?: UnlockedTechInput };
};

export interface CraftPowerArmorResult {
  ok: boolean;
  reason:
    | 'ok'
    | 'invalid_item'
    | 'crafter_unavailable'
    | 'missing_tech'
    | 'workbench_tier_too_low'
    | 'insufficient_materials';
  item: ArmorInstance | ShieldBeltInstance | null;
  costPaid: {
    wood: number;
    steel: number;
    cloth: number;
    chemfuel: number;
    component: number;
  };
  missingTech: DeepTechId | null;
  missingMaterials: Partial<Record<CraftMaterialType, number>>;
  workbenchTier: WorkbenchTier | null;
  detail: string;
}

export interface EquipPowerArmorResult {
  ok: boolean;
  reason:
    | 'ok'
    | 'already_equipped'
    | 'pawn_unavailable'
    | 'already_equipped_by_other'
    | 'not_in_stockpile';
  equipped: ArmorInstance | ShieldBeltInstance | null;
  unequipped: EquipmentInstance[];
  loadout: ColonistCombatLoadout | null;
  detail: string;
}

export interface ApplyDamageArmorOptions {
  isCrit?: boolean;
  damageType?: DamageType;
  armorPenetration?: number;
  stoppingPower?: number;
  isRanged?: boolean;
  bodyPart?: BodyPart;
  rollsOverride?: readonly number[];
}

function round2Armor(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPowerArmorItemId(id: string): id is PowerArmorItemId {
  return id === 'shield_belt' || isArmorId(id);
}

function hasLiveArmoryData(state: GameState): boolean {
  const raw = (state as LivePowerArmorState).rimworldArmory;
  return Boolean(raw && typeof raw === 'object');
}

function readLiveArmoryState(state: GameState): ColonyArmoryState {
  const raw = (state as LivePowerArmorState).rimworldArmory;
  if (!raw) return createInitialArmoryState();
  if ('colonistLoadouts' in raw && Array.isArray(raw.stockpile)) {
    return deserializeArmoryState(serializeArmoryState(raw));
  }
  return deserializeArmoryState(raw);
}

function writeLiveArmoryState(state: GameState, armory: ColonyArmoryState): void {
  const ext = state as LivePowerArmorState;
  const hasAnyLoadout = Object.values(armory.colonistLoadouts).some(
    (lo) =>
      lo.weapon !== null ||
      lo.armor.length > 0 ||
      lo.shieldBelt !== null ||
      lo.staggerTicks > 0 ||
      lo.stunTicks > 0
  );
  if (
    armory.stockpile.length === 0 &&
    armory.activeOrders.length === 0 &&
    !hasAnyLoadout &&
    armory.nextItemSeq <= 1
  ) {
    delete ext.rimworldArmory;
    return;
  }
  ext.rimworldArmory = serializeArmoryState(armory);
}

export function getColonyPowerArmorState(state: GameState): ColonyArmoryState {
  return readLiveArmoryState(state);
}

export function getPawnPowerArmorLoadout(
  state: GameState,
  pawnId: string
): ColonistCombatLoadout | null {
  if (!hasLiveArmoryData(state)) return null;
  const armory = readLiveArmoryState(state);
  const lo = armory.colonistLoadouts[pawnId];
  if (!lo) return null;
  if (lo.armor.length === 0 && lo.shieldBelt === null && lo.weapon === null) return null;
  return lo;
}

function collectColonyUnlockedDeepTechs(state: GameState): Set<DeepTechId> {
  const unlocked = normalizeUnlockedTechs(
    state.research?.unlocked as unknown as Record<string, boolean>
  );
  if (state.research?.unlocked?.metallurgy) {
    unlocked.add('primitive_smithing');
  }
  if (state.research?.unlocked?.starship) {
    unlocked.add('fabrication');
  }
  const extra = (state as LivePowerArmorState).deepTech?.unlocked;
  if (extra) {
    for (const id of normalizeUnlockedTechs(extra)) {
      unlocked.add(id);
    }
  }
  return unlocked;
}

function getColonyArmorWorkbenchTier(state: GameState): WorkbenchTier | null {
  const idx = getColonyIndex(state);
  const isOperational = (type: StructureType): boolean => {
    const tiles = idx.structureTiles[type];
    if (!tiles || tiles.length === 0) return false;
    return tiles.some((t) => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown));
  };
  if (isOperational('fabrication_bench')) return 'fabrication';
  if (isOperational('machining_table')) return 'machining';
  if (isOperational('forge') || isOperational('sewing_table') || isOperational('loom')) {
    return 'smithy';
  }
  return null;
}

function buildColonyArmorResourceBag(state: GameState): ResourceBag {
  return {
    wood: Math.max(0, state.resources.wood ?? 0),
    steel: Math.max(0, state.resources.steel ?? 0),
    cloth: Math.max(0, state.wardrobe?.cloth ?? 0),
    chemfuel: Math.max(0, state.resources.chemfuel ?? 0),
    component: Math.max(0, state.resources.component ?? 0),
  };
}

/**
 * Crafts a physical RimWorld Power Armor piece or Shield Belt into the colony armory stockpile.
 * Strictly enforces tech gates (`armory` / `fabrication`), operational workbench tiers
 * (`smithy` / `machining` / `fabrication`), and real atomic Wood/Steel/Cloth/Chemfuel/Component
 * debits (ZERO freebies, ZERO non-deterministic RNG, ZERO simulation RNG drift!).
 */
export function craftColonyPowerArmor(
  state: GameState,
  itemId: PowerArmorItemId,
  crafterId?: string
): CraftPowerArmorResult {
  const zeroCost = { wood: 0, steel: 0, cloth: 0, chemfuel: 0, component: 0 };
  if (!isPowerArmorItemId(itemId)) {
    return {
      ok: false,
      reason: 'invalid_item',
      item: null,
      costPaid: zeroCost,
      missingTech: null,
      missingMaterials: {},
      workbenchTier: getColonyArmorWorkbenchTier(state),
      detail: `Unknown power armor or shield belt item "${String(itemId)}".`,
    };
  }

  let crafterPawn: Pawn | undefined;
  if (crafterId !== undefined) {
    crafterPawn = state.pawns.find((p) => p.id === crafterId && isCampColonist(p));
    if (!crafterPawn) {
      return {
        ok: false,
        reason: 'crafter_unavailable',
        item: null,
        costPaid: zeroCost,
        missingTech: null,
        missingMaterials: {},
        workbenchTier: getColonyArmorWorkbenchTier(state),
        detail: `Crafter "${crafterId}" is not available at camp.`,
      };
    }
  } else {
    crafterPawn = state.pawns
      .filter((p) => isCampColonist(p) && !p.downed)
      .sort((a, b) => (b.skills.construction ?? 0) - (a.skills.construction ?? 0))[0];
  }

  const spec = EQUIPMENT_CATALOG[itemId];
  const unlockedTechs = collectColonyUnlockedDeepTechs(state);
  const workbenchTier = getColonyArmorWorkbenchTier(state);

  if (spec.requiredTech !== null && !unlockedTechs.has(spec.requiredTech)) {
    return {
      ok: false,
      reason: 'missing_tech',
      item: null,
      costPaid: zeroCost,
      missingTech: spec.requiredTech,
      missingMaterials: {},
      workbenchTier,
      detail: `${spec.name} requires tech "${spec.requiredTech}".`,
    };
  }

  if (workbenchTier === null) {
    return {
      ok: false,
      reason: 'workbench_tier_too_low',
      item: null,
      costPaid: zeroCost,
      missingTech: null,
      missingMaterials: {},
      workbenchTier: null,
      detail: `${spec.name} requires an operational ${spec.workbenchTier} workbench.`,
    };
  }

  const resourceBag = buildColonyArmorResourceBag(state);
  const check = canCraftEquipment(itemId, resourceBag, unlockedTechs, workbenchTier);
  if (!check.canCraft) {
    const detail =
      check.reason === 'missing_tech'
        ? `${spec.name} requires tech "${check.missingTech}".`
        : check.reason === 'workbench_tier_too_low'
          ? `${spec.name} requires ${spec.workbenchTier} workbench (colony has ${workbenchTier}).`
          : `Insufficient materials to craft ${spec.name}.`;
    return {
      ok: false,
      reason: check.reason === 'ok' ? 'insufficient_materials' : check.reason,
      item: null,
      costPaid: zeroCost,
      missingTech: check.missingTech,
      missingMaterials: check.missingMaterials,
      workbenchTier,
      detail,
    };
  }

  // Atomic material debit (zero freebies!)
  const cost = spec.craftCost;
  const costPaid = {
    wood: cost.wood ?? 0,
    steel: cost.steel ?? 0,
    cloth: cost.cloth ?? 0,
    chemfuel: cost.chemfuel ?? 0,
    component: cost.component ?? 0,
  };
  if (costPaid.wood > 0) {
    state.resources.wood = round2Armor((state.resources.wood ?? 0) - costPaid.wood);
  }
  if (costPaid.steel > 0) {
    state.resources.steel = round2Armor((state.resources.steel ?? 0) - costPaid.steel);
  }
  if (costPaid.cloth > 0 && state.wardrobe) {
    state.wardrobe.cloth = round2Armor((state.wardrobe.cloth ?? 0) - costPaid.cloth);
  }
  if (costPaid.chemfuel > 0) {
    state.resources.chemfuel = round2Armor((state.resources.chemfuel ?? 0) - costPaid.chemfuel);
  }
  if (costPaid.component > 0) {
    state.resources.component = round2Armor((state.resources.component ?? 0) - costPaid.component);
  }

  const armory = readLiveArmoryState(state);
  const crafterSkill = crafterPawn
    ? Math.max(0, Math.min(20, Math.floor(crafterPawn.skills.construction ?? 0)))
    : 5;
  const activeInsp = crafterPawn ? getActiveInspiration(state, crafterPawn) : null;
  const inspired = Boolean(
    activeInsp?.kind === 'creative_craft' ||
      crafterPawn?.thoughts?.some(
        (t) => t.expiresAt > state.gameTime && (/inspir/i.test(t.id) || /inspir/i.test(t.label))
      )
  );
  const craftSeed = hashLivingDeterministic(
    `w34craft:${state.mapSeed}:${state.day}:${Math.floor(state.gameTime * 10)}:${armory.nextItemSeq}:${itemId}:${crafterPawn?.id ?? 'colony'}`
  );
  const quality = rollCraftQuality(crafterSkill, craftSeed, inspired);
  const itemUid = `pa_${armory.nextItemSeq}`;
  const created = createEquipmentInstance(itemUid, itemId, quality) as
    | ArmorInstance
    | ShieldBeltInstance;

  armory.nextItemSeq += 1;
  armory.stockpile.push(created);
  writeLiveArmoryState(state, armory);

  sound.play('build');
  haptic(16, state);
  if (crafterPawn) {
    const qLabel = quality === 'normal' ? '' : `${QUALITY_SPECS[quality].label} `;
    addFloatingText(
      state,
      crafterPawn.x,
      crafterPawn.y - 0.65,
      `+${qLabel}${spec.name}`,
      quality === 'legendary' || quality === 'masterwork' ? '#facc15' : '#38bdf8'
    );
  }

  return {
    ok: true,
    reason: 'ok',
    item: created,
    costPaid,
    missingTech: null,
    missingMaterials: {},
    workbenchTier,
    detail: `Crafted ${QUALITY_SPECS[quality].label} ${spec.name} (${itemUid}).`,
  };
}

/**
 * Atomic single-custody equip of a crafted Power Armor piece or Shield Belt onto a colonist.
 * Accepts either the physical item `uid` (e.g. `pa_1`) or a `PowerArmorItemId` (equips highest-quality
 * matching item currently in stockpile). Displaced overlapping layers return atomically to stockpile.
 */
export function equipColonyPowerArmor(
  state: GameState,
  pawnId: string,
  itemId: string
): EquipPowerArmorResult {
  const pawn = state.pawns.find((p) => p.id === pawnId && isCampColonist(p));
  if (!pawn) {
    return {
      ok: false,
      reason: 'pawn_unavailable',
      equipped: null,
      unequipped: [],
      loadout: null,
      detail: `Colonist "${pawnId}" is not available at camp.`,
    };
  }

  const armory = readLiveArmoryState(state);
  const currentLoadout = armory.colonistLoadouts[pawn.id] ?? createColonistLoadout(pawn.id);

  // Already worn by this colonist?
  const alreadyArmor = currentLoadout.armor.find((a) => a.uid === itemId);
  if (alreadyArmor) {
    return {
      ok: true,
      reason: 'already_equipped',
      equipped: alreadyArmor,
      unequipped: [],
      loadout: currentLoadout,
      detail: `${pawn.name} is already wearing ${alreadyArmor.uid}.`,
    };
  }
  if (currentLoadout.shieldBelt && currentLoadout.shieldBelt.uid === itemId) {
    return {
      ok: true,
      reason: 'already_equipped',
      equipped: currentLoadout.shieldBelt,
      unequipped: [],
      loadout: currentLoadout,
      detail: `${pawn.name} is already wearing ${currentLoadout.shieldBelt.uid}.`,
    };
  }

  // Single-custody invariant: never duplicate a specific uid worn by another colonist
  for (const [otherId, otherLo] of Object.entries(armory.colonistLoadouts)) {
    if (otherId === pawn.id) continue;
    if (
      otherLo.shieldBelt?.uid === itemId ||
      otherLo.armor.some((a) => a.uid === itemId)
    ) {
      return {
        ok: false,
        reason: 'already_equipped_by_other',
        equipped: null,
        unequipped: [],
        loadout: currentLoadout,
        detail: `Item "${itemId}" is currently equipped by another colonist.`,
      };
    }
  }

  // Locate physical item in stockpile by exact uid first, else highest quality matching PowerArmorItemId
  let stockIdx = armory.stockpile.findIndex(
    (it) => (it.kind === 'armor' || it.kind === 'shield_belt') && it.uid === itemId
  );
  if (stockIdx < 0 && isPowerArmorItemId(itemId)) {
    let bestQ = -1;
    for (let i = 0; i < armory.stockpile.length; i++) {
      const it = armory.stockpile[i];
      if ((it.kind === 'armor' || it.kind === 'shield_belt') && it.id === itemId) {
        const qIdx = QUALITY_SPECS[it.quality].index;
        if (qIdx > bestQ) {
          bestQ = qIdx;
          stockIdx = i;
        }
      }
    }
  }

  if (stockIdx < 0) {
    return {
      ok: false,
      reason: 'not_in_stockpile',
      equipped: null,
      unequipped: [],
      loadout: currentLoadout,
      detail: `No unequipped "${itemId}" in colony power armor stockpile.`,
    };
  }

  const [picked] = armory.stockpile.splice(stockIdx, 1);
  const { loadout: updatedLoadout, unequipped } = equipItemOnLoadout(currentLoadout, picked);
  for (const oldItem of unequipped) {
    if (!armory.stockpile.some((s) => s.uid === oldItem.uid)) {
      armory.stockpile.push(oldItem);
    }
  }
  armory.colonistLoadouts[pawn.id] = updatedLoadout;
  writeLiveArmoryState(state, armory);

  sound.play('click');
  haptic(12, state);
  return {
    ok: true,
    reason: 'ok',
    equipped: picked as ArmorInstance | ShieldBeltInstance,
    unequipped,
    loadout: updatedLoadout,
    detail: `${pawn.name} equipped ${EQUIPMENT_CATALOG[picked.id].name} (${picked.uid}).`,
  };
}

/**
 * Unequips one specific Wave 34 armor/shield item (by uid or itemId) or all Wave 34 gear
 * from a colonist back into the colony armory stockpile (single-custody invariant).
 */
export function unequipColonyPowerArmor(
  state: GameState,
  pawnId: string,
  itemUidOrId?: string
): EquipmentInstance[] {
  if (!hasLiveArmoryData(state)) return [];
  const armory = readLiveArmoryState(state);
  const lo = armory.colonistLoadouts[pawnId];
  if (!lo) return [];

  const removed: EquipmentInstance[] = [];
  if (itemUidOrId === undefined) {
    for (const a of lo.armor) removed.push(a);
    lo.armor = [];
    if (lo.shieldBelt) {
      removed.push(lo.shieldBelt);
      lo.shieldBelt = null;
    }
  } else {
    if (
      lo.shieldBelt &&
      (lo.shieldBelt.uid === itemUidOrId || lo.shieldBelt.id === itemUidOrId)
    ) {
      removed.push(lo.shieldBelt);
      lo.shieldBelt = null;
    } else {
      const idx = lo.armor.findIndex((a) => a.uid === itemUidOrId || a.id === itemUidOrId);
      if (idx >= 0) {
        const [a] = lo.armor.splice(idx, 1);
        removed.push(a);
      }
    }
  }

  for (const item of removed) {
    if (!armory.stockpile.some((s) => s.uid === item.uid)) {
      armory.stockpile.push(item);
    }
  }
  if (
    lo.weapon === null &&
    lo.armor.length === 0 &&
    lo.shieldBelt === null &&
    lo.staggerTicks <= 0 &&
    lo.stunTicks <= 0
  ) {
    delete armory.colonistLoadouts[pawnId];
  } else {
    armory.colonistLoadouts[pawnId] = lo;
  }
  if (removed.length > 0) {
    writeLiveArmoryState(state, armory);
  }
  return removed;
}

function releaseDeadPawnPowerArmor(state: GameState, pawnId: string): void {
  if (!hasLiveArmoryData(state)) return;
  unequipColonyPowerArmor(state, pawnId);
}

/**
 * Passive Shield Belt recharge & EMP/stagger cooldown step on exact 1-second buckets.
 * Guarantees bit-for-bit `30Hz === 60Hz` parity with zero non-deterministic or simulation RNG consumption.
 */
export function stepColonyShieldBelts(state: GameState, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  if (!hasLiveArmoryData(state)) return 0;

  const prevSec = Math.floor(Math.max(0, state.gameTime - dt) + 1e-9);
  const currSec = Math.floor(Math.max(0, state.gameTime) + 1e-9);
  if (currSec <= prevSec) return 0;

  const elapsedTicks = (currSec - prevSec) * 60;
  const armory = readLiveArmoryState(state);
  let updatedCount = 0;

  for (const [cid, lo] of Object.entries(armory.colonistLoadouts)) {
    const pawn = state.pawns.find((p) => p.id === cid && !p.dead);
    if (!pawn) continue;
    const needsTick =
      lo.staggerTicks > 0 ||
      lo.stunTicks > 0 ||
      (lo.shieldBelt !== null &&
        (lo.shieldBelt.broken ||
          lo.shieldBelt.energy < lo.shieldBelt.maxEnergy ||
          lo.shieldBelt.empStunTicks > 0 ||
          lo.shieldBelt.resetCooldownTicks > 0));
    if (!needsTick) continue;

    armory.colonistLoadouts[cid] = tickColonistLoadout(lo, elapsedTicks);
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    writeLiveArmoryState(state, armory);
  }
  return updatedCount;
}

function inferWave34DamageProfile(
  state: GameState,
  injuryLabel: string,
  sourceId?: string,
  options?: ApplyDamageArmorOptions
): {
  damageType: DamageType;
  isRanged: boolean;
  armorPenetration: number;
  stoppingPower: number;
} {
  let damageType: DamageType;
  if (options?.damageType) {
    damageType = options.damageType;
  } else if (/\bemp\b/i.test(injuryLabel)) {
    damageType = 'emp';
  } else if (/burn|fire|heat|flame|scorch|thermal|zzzt|mortar/i.test(injuryLabel)) {
    damageType = 'heat';
  } else if (/blunt|impact|crush|club|mace|punch|fist|fall/i.test(injuryLabel)) {
    damageType = 'blunt';
  } else {
    damageType = 'sharp';
  }

  const attacker = sourceId ? state.pawns.find((p) => p.id === sourceId) : undefined;
  let isRanged: boolean;
  if (typeof options?.isRanged === 'boolean') {
    isRanged = options.isRanged;
  } else if (
    injuryLabel === 'Gunshot wound' ||
    injuryLabel === 'Mortar shrapnel' ||
    /ranged|bullet|shot|arrow|bolt|charge|laser|\bemp\b/i.test(injuryLabel)
  ) {
    isRanged = true;
  } else if (
    injuryLabel === 'Blade laceration' ||
    injuryLabel === 'Blunt trauma' ||
    injuryLabel === 'Spike trap impalement' ||
    injuryLabel === 'Impact'
  ) {
    isRanged = false;
  } else if (attacker && WEAPONS[attacker.weapon]) {
    isRanged = !WEAPONS[attacker.weapon].melee;
  } else {
    isRanged = false;
  }

  let armorPenetration: number;
  if (typeof options?.armorPenetration === 'number' && Number.isFinite(options.armorPenetration)) {
    armorPenetration = Math.max(0, options.armorPenetration);
  } else if (attacker) {
    switch (attacker.weapon) {
      case 'charge_rifle':
        armorPenetration = 0.35;
        break;
      case 'rifle':
        armorPenetration = 0.24;
        break;
      case 'bow':
        armorPenetration = 0.16;
        break;
      case 'pistol':
        armorPenetration = 0.14;
        break;
      case 'knife':
        armorPenetration = 0.22;
        break;
      default:
        armorPenetration = 0.15;
    }
  } else {
    armorPenetration = 0.15;
  }

  const stoppingPower =
    typeof options?.stoppingPower === 'number' && Number.isFinite(options.stoppingPower)
      ? Math.max(0, options.stoppingPower)
      : isRanged || damageType === 'blunt'
        ? 1.0
        : 0.5;

  return { damageType, isRanged, armorPenetration, stoppingPower };
}

function resolveWave34HitForPawn(
  state: GameState,
  target: Pawn,
  rawDamage: number,
  injuryLabel: string,
  sourceId?: string,
  options?: ApplyDamageArmorOptions
): HitResolutionResult | null {
  if (!hasLiveArmoryData(state)) return null;
  const armory = readLiveArmoryState(state);
  const loadout = armory.colonistLoadouts[target.id];
  if (!loadout || (loadout.armor.length === 0 && loadout.shieldBelt === null)) {
    return null;
  }

  const profile = inferWave34DamageProfile(state, injuryLabel, sourceId, options);
  const hitSeed = hashLivingDeterministic(
    `w34hit:${state.mapSeed}:${state.day}:${Math.floor(state.gameTime * 100)}:${target.id}:${sourceId ?? 'env'}:${Math.round(rawDamage * 10)}:${injuryLabel}:${Math.round(target.hp * 10)}:${Math.round((loadout.shieldBelt?.energy ?? 0) * 10)}`
  );
  const bodyPart: BodyPart =
    options?.bodyPart ?? (options?.isCrit ? 'head' : rollHitBodyPart(hitSeed, 77));

  const res = resolveIncomingHit(loadout, {
    damage: Math.max(0, rawDamage),
    damageType: profile.damageType,
    armorPenetration: profile.armorPenetration,
    stoppingPower: profile.stoppingPower,
    isRanged: profile.isRanged,
    bodyPart,
    seed: hitSeed,
    rollsOverride: options?.rollsOverride,
  });

  armory.colonistLoadouts[target.id] = res.updatedLoadout;
  writeLiveArmoryState(state, armory);
  return res;
}

/**
 * Pure deterministic Battery Zzzt risk evaluator:
 * - Zero risk when isolated by `power_switch` (`isColonyLoadShedActive(state)`).
 * - Zero risk when `storedWh < 400`.
 * - Zero risk when all batteries are roofed AND `storedWh < 400`.
 * - Higher risk when unroofed and/or during rain/storm weather.
 */
export function evaluateBatteryZzztRisk(state: GameState): BatteryZzztRiskReport {
  const storedWh = Math.max(0, state.batteryCharge ?? 0);
  const isolatedBySwitch = isColonyLoadShedActive(state);
  const weatherType = state.weather?.type as string | undefined;
  const isWetWeather = weatherType === 'rain' || weatherType === 'storm' || weatherType === 'thunderstorm';

  const idx = getColonyIndex(state);
  const rawBatteries = idx.structureTiles.battery ?? [];
  const operational: Array<{ x: number; y: number; unroofed: boolean }> = [];
  for (let i = 0; i < rawBatteries.length; i++) {
    const t = rawBatteries[i];
    if (!t.structure || t.structure.hp <= 0 || t.structure.brokenDown || t.fire || t.designation === 'deconstruct') {
      continue;
    }
    operational.push({
      x: t.x,
      y: t.y,
      unroofed: !isTileIndoors(state, t.x, t.y),
    });
  }

  const unroofedList = operational.filter((b) => b.unroofed);
  const target = unroofedList[0] ?? operational[0] ?? null;

  if (isolatedBySwitch || operational.length === 0 || storedWh < BATTERY_ZZZT_MIN_WH) {
    return {
      risk: 0,
      storedWh,
      operationalBatteries: operational.length,
      unroofedBatteries: unroofedList.length,
      isWetWeather,
      isolatedBySwitch,
      targetTile: target ? { x: target.x, y: target.y } : null,
    };
  }

  const chargeFactor = Math.min(1.8, 0.8 + (storedWh - BATTERY_ZZZT_MIN_WH) / 800);
  let baseRisk = 0;
  if (unroofedList.length > 0) {
    baseRisk = isWetWeather ? 0.42 : 0.08;
  } else {
    // Roofed high-charge batteries have much lower risk than unroofed/wet batteries
    baseRisk = isWetWeather ? 0.06 : 0.03;
  }
  const risk = round4Med(Math.min(0.85, baseRisk * chargeFactor));

  return {
    risk,
    storedWh,
    operationalBatteries: operational.length,
    unroofedBatteries: unroofedList.length,
    isWetWeather,
    isolatedBySwitch,
    targetTile: target ? { x: target.x, y: target.y } : null,
  };
}

/**
 * Live deterministic RimWorld Battery `Zzzt` short-circuit step.
 * - Never triggers on Day 1-7, during ship launch, solar flare, when isolated by `power_switch`,
 *   or when `storedWh < 400`.
 * - Evaluated on exact 30s deterministic buckets (30Hz === 60Hz parity, zero Math.random()).
 * - Drains stored Wh into a bounded local spark/fire + Chronicle alert.
 */
export function stepBatteryZzzt(state: GameState, dt: number): BatteryZzztEventResult | null {
  if (!Number.isFinite(dt) || dt <= 0) return null;
  if (state.gameOver || state.victory) return null;
  if (state.day < BATTERY_ZZZT_MIN_DAY) return null;
  if (state.shipLaunch?.active) return null;
  if (state.weather?.type === 'solar_flare') return null;

  const extState = state as LiveMedGameState;
  if (
    typeof extState.lastBatteryZzztAt === 'number' &&
    state.gameTime - extState.lastBatteryZzztAt < BATTERY_ZZZT_COOLDOWN_SEC
  ) {
    return null;
  }

  const prevBucket = Math.floor(Math.max(0, state.gameTime - dt) / BATTERY_ZZZT_BUCKET_SEC);
  const currBucket = Math.floor(state.gameTime / BATTERY_ZZZT_BUCKET_SEC);
  if (currBucket <= prevBucket) return null;

  const report = evaluateBatteryZzztRisk(state);
  if (report.risk <= 0 || !report.targetTile) return null;

  const roll = deterministicHashUnit(
    state.mapSeed ?? 1,
    currBucket,
    Math.round(report.storedWh / 25),
    (report.isWetWeather ? 7919 : 3571) + report.unroofedBatteries * 131
  );
  if (roll >= report.risk) return null;

  const targetTile = state.tiles[report.targetTile.y]?.[report.targetTile.x];
  if (!targetTile?.structure || targetTile.structure.type !== 'battery') return null;

  const drainedWh = Math.round(report.storedWh);
  state.batteryCharge = 0;

  // Bounded local spark/fire & non-lethal battery damage
  const fireIntensity = round4Med(Math.min(0.85, 0.35 + (drainedWh / 1200) * 0.45));
  targetTile.fire = Math.max(targetTile.fire ?? 0, fireIntensity);
  const maxDamage = Math.min(25, Math.floor(targetTile.structure.hp * 0.35));
  const damageDealt = Math.max(0, Math.min(maxDamage, targetTile.structure.hp - 10));
  targetTile.structure.hp = Math.max(10, targetTile.structure.hp - damageDealt);
  markGridDirty(state);

  extState.lastBatteryZzztAt = state.gameTime;
  extState.batteryZzztCount = (extState.batteryZzztCount ?? 0) + 1;

  const causeDesc =
    report.unroofedBatteries > 0 && report.isWetWeather
      ? 'rain soaked an unroofed battery bank'
      : report.unroofedBatteries > 0
        ? 'an exposed unroofed battery shorted out'
        : 'high-charge conduit overload';

  spawnParticles(state, targetTile.x + 0.5, targetTile.y + 0.5, '#facc15', 14, 3.0);
  spawnParticles(state, targetTile.x + 0.5, targetTile.y + 0.5, '#f97316', 10, 2.4);
  addFloatingText(state, targetTile.x + 0.5, targetTile.y + 0.1, `Zzzt! -${drainedWh} Wh`, '#facc15');
  addAlert(
    state,
    'Zzzt... Battery Short-Circuit!',
    `${drainedWh} Wh discharged into a local spark/fire after ${causeDesc}. Roof batteries or flip a Power Switch during storms.`,
    'warn',
    targetTile.x + 0.5,
    targetTile.y + 0.5
  );
  sound.play('alert');

  return {
    triggered: true,
    drainedWh,
    tileX: targetTile.x,
    tileY: targetTile.y,
    fireIntensity,
    damageDealt,
    reason: causeDesc,
  };
}

function maybeLevelSkill(
  state: GameState,
  pawn: Pawn,
  skill: keyof Pawn['skills'],
  chance = 0.22,
  challenge?: string
) {
  const result = learnFromWork(state, pawn, skill, chance, challenge);
  if (result) {
    const { mentor } = result;
    const label = skill.charAt(0).toUpperCase() + skill.slice(1);
    addFloatingText(
      state,
      pawn.x,
      pawn.y - 0.75,
      mentor ? `📖 ${label} Lv.${pawn.skills[skill]}!` : `★ ${label} Lv.${pawn.skills[skill]}!`,
      '#fde047'
    );
    if (mentor) {
      pawn.mentorId = mentor.id;
      setSpeechBubble(mentor, '📖', state.gameTime, 3.5);
      addPawnMemory(state, pawn, {
        kind: 'mentored',
        otherId: mentor.id,
        otherName: mentor.name,
        moodDelta: 5,
        opinionDelta: 8,
        summary: `${mentor.name} mentored me in ${label} (Lv.${pawn.skills[skill]}).`,
      });
    }
    sound.play('good');
  }
}

function canWalkOut(s:GameState,p:Pawn) {
  return isCampColonist(p) && !isPawnAway(s,p) && !p.downed && p.hp>p.maxHp*.2 &&
    !(p.bodyParts && p.bodyParts.left_leg.hp<=0 && p.bodyParts.right_leg.hp<=0);
}
export const MODULAR_SHIP_REQUIREMENTS = {
  beams: 2,
  engines: 2,
  aiCores: 1,
  maxRequiredCaskets: 6,
} as const;

function isOperationalShipTile(tile: Tile | undefined): tile is Tile {
  if (!tile || !tile.structure) return false;
  return (
    tile.structure.hp > 0 &&
    tile.designation !== 'deconstruct' &&
    !tile.fire &&
    isShipModuleType(tile.structure.type)
  );
}

interface HullComponentSummary {
  reactor: Tile;
  tiles: Tile[];
  connectedReactors: number;
  connectedBeams: number;
  connectedEngines: number;
  connectedAiCores: number;
  connectedCaskets: number;
  hullComplete: boolean;
  score: number;
}

function getRequiredShipCaskets(state: GameState): number {
  const aliveAtCampColonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !isPawnAway(state, p)
  ).length;
  return Math.max(1, Math.min(aliveAtCampColonists, MODULAR_SHIP_REQUIREMENTS.maxRequiredCaskets));
}

function scanShipHullComponent(
  state: GameState,
  seedReactor: Tile,
  requiredCaskets: number,
  visited: Set<number>
): HullComponentSummary {
  const w = state.width;
  const h = state.height;
  const tiles: Tile[] = [];
  const queue: Tile[] = [seedReactor];
  visited.add(seedReactor.y * w + seedReactor.x);

  let connectedReactors = 0;
  let connectedBeams = 0;
  let connectedEngines = 0;
  let connectedAiCores = 0;
  let connectedCaskets = 0;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    tiles.push(cur);
    const st = cur.structure!.type;
    if (st === 'ship_reactor') connectedReactors++;
    else if (st === 'ship_beam') connectedBeams++;
    else if (st === 'ship_engine') connectedEngines++;
    else if (st === 'ship_ai_core') connectedAiCores++;
    else if (st === 'ship_casket') connectedCaskets++;

    const cx = cur.x;
    const cy = cur.y;
    const dirs = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (let i = 0; i < 4; i++) {
      const nx = dirs[i][0];
      const ny = dirs[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const key = ny * w + nx;
      if (visited.has(key)) continue;
      const nt = state.tiles[ny]?.[nx];
      if (!isOperationalShipTile(nt)) continue;
      visited.add(key);
      queue.push(nt);
    }
  }

  const hullComplete =
    connectedReactors >= 1 &&
    connectedBeams >= MODULAR_SHIP_REQUIREMENTS.beams &&
    connectedEngines >= MODULAR_SHIP_REQUIREMENTS.engines &&
    connectedAiCores >= MODULAR_SHIP_REQUIREMENTS.aiCores &&
    connectedCaskets >= requiredCaskets;

  const score =
    (hullComplete ? 1000 : 0) +
    Math.min(connectedBeams, MODULAR_SHIP_REQUIREMENTS.beams) * 20 +
    Math.min(connectedEngines, MODULAR_SHIP_REQUIREMENTS.engines) * 25 +
    Math.min(connectedAiCores, MODULAR_SHIP_REQUIREMENTS.aiCores) * 30 +
    Math.min(connectedCaskets, requiredCaskets) * 20 +
    tiles.length;

  return {
    reactor: seedReactor,
    tiles,
    connectedReactors,
    connectedBeams,
    connectedEngines,
    connectedAiCores,
    connectedCaskets,
    hullComplete,
    score,
  };
}

function crewAtHatch(s:GameState,reactor:Tile,p:Pawn) {
  const x=Math.floor(p.x),y=Math.floor(p.y), t=s.tiles[y]?.[x];
  return t && !t.fire && isTileWalkable(t) && Math.abs(x-reactor.x)+Math.abs(y-reactor.y)===1 &&
    canWalkOut(s,p) && !isResting(p) && !(p.mentalBreakUntil>s.gameTime);
}

function crewAtShipHull(s: GameState, reactor: Tile, hullTiles: Tile[], p: Pawn): boolean {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  const t = s.tiles[y]?.[x];
  if (!t || t.fire || !isTileWalkable(t) || !canWalkOut(s, p) || isResting(p) || p.mentalBreakUntil > s.gameTime) {
    return false;
  }
  if (Math.abs(x - reactor.x) + Math.abs(y - reactor.y) === 1) return true;
  for (let i = 0; i < hullTiles.length; i++) {
    const ht = hullTiles[i];
    if (ht.structure?.type === 'ship_casket' && Math.abs(x - ht.x) + Math.abs(y - ht.y) === 1) {
      return true;
    }
  }
  return false;
}

function findBestShipHullComponent(state: GameState): HullComponentSummary | null {
  const idx = getColonyIndex(state);
  const reactors = (idx.structureTiles.ship_reactor ?? []).filter(isOperationalShipTile);
  if (!reactors.length) return null;
  const requiredCaskets = getRequiredShipCaskets(state);
  const visited = new Set<number>();
  let best: HullComponentSummary | null = null;
  for (let i = 0; i < reactors.length; i++) {
    const r = reactors[i];
    const key = r.y * state.width + r.x;
    if (visited.has(key)) continue;
    const comp = scanShipHullComponent(state, r, requiredCaskets, visited);
    if (!best) {
      best = comp;
    } else if (comp.score > best.score) {
      best = comp;
    } else if (comp.score === best.score) {
      const compHasCrew = state.pawns.some((p) => crewAtShipHull(state, comp.reactor, comp.tiles, p));
      const bestHasCrew = state.pawns.some((p) => crewAtShipHull(state, best!.reactor, best!.tiles, p));
      if (compHasCrew && !bestHasCrew) best = comp;
    }
  }
  return best;
}

export function getModularShipChecklist(state: GameState): ModularShipChecklist {
  const idx = getColonyIndex(state);
  const operationalModules = idx.shipModuleTiles.filter(isOperationalShipTile);
  const totalBuiltModules = operationalModules.length;
  const requiredBeams = MODULAR_SHIP_REQUIREMENTS.beams;
  const requiredEngines = MODULAR_SHIP_REQUIREMENTS.engines;
  const requiredAiCores = MODULAR_SHIP_REQUIREMENTS.aiCores;
  const requiredCaskets = getRequiredShipCaskets(state);
  const best = findBestShipHullComponent(state);

  const hasReactor = Boolean(best && best.connectedReactors >= 1);
  const connectedReactors = best?.connectedReactors ?? 0;
  const connectedBeams = best?.connectedBeams ?? 0;
  const connectedEngines = best?.connectedEngines ?? 0;
  const connectedAiCores = best?.connectedAiCores ?? 0;
  const connectedCaskets = best?.connectedCaskets ?? 0;
  const connectedModules = best?.tiles.length ?? 0;
  const detachedModules = Math.max(0, totalBuiltModules - connectedModules);
  const hullComplete = Boolean(best?.hullComplete);

  const missingReasons: string[] = [];
  if (!hasReactor) {
    missingReasons.push('Build a Ship Reactor core (0/1)');
  }
  if (connectedBeams < requiredBeams) {
    missingReasons.push(`Connect ${requiredBeams} Ship Structural Beams to the ship hull (${connectedBeams}/${requiredBeams})`);
  }
  if (connectedEngines < requiredEngines) {
    missingReasons.push(`Connect ${requiredEngines} Ship Thruster Engines to the ship hull (${connectedEngines}/${requiredEngines})`);
  }
  if (connectedAiCores < requiredAiCores) {
    missingReasons.push(`Connect ${requiredAiCores} Ship Computer & Sensor Core to the ship hull (${connectedAiCores}/${requiredAiCores})`);
  }
  if (connectedCaskets < requiredCaskets) {
    missingReasons.push(
      `Connect ${requiredCaskets} Ship Cryptosleep Casket${requiredCaskets === 1 ? '' : 's'} to the ship hull (${connectedCaskets}/${requiredCaskets})`
    );
  }
  if (!hullComplete && detachedModules > 0) {
    missingReasons.push(
      `Link ${detachedModules} detached ship module${detachedModules === 1 ? '' : 's'} to the reactor hull with Structural Beams`
    );
  }

  return {
    hasReactor,
    connectedReactors,
    connectedBeams,
    requiredBeams,
    connectedEngines,
    requiredEngines,
    connectedAiCores,
    requiredAiCores,
    connectedCaskets,
    requiredCaskets,
    totalBuiltModules,
    connectedModules,
    detachedModules,
    hullComplete,
    missingReasons,
    reactorTile: best ? { x: best.reactor.x, y: best.reactor.y } : null,
  };
}

function launchPad(s:GameState) {
  const best = findBestShipHullComponent(s);
  if (best) return best.reactor;
  const pads=getColonyIndex(s).structureTiles.ship_reactor?.filter(t=>
    t.structure && t.structure.hp>0 && t.designation!=='deconstruct' && !t.fire)??[];
  return pads.find(t=>s.pawns.some(p=>crewAtHatch(s,t,p)))??pads[0];
}
function tripsOut(s:GameState) {
  return !!s.activeExpeditions?.length || s.pawns.some(p=>p.faction==='colony'&&!p.dead&&isPawnAway(s,p));
}

// A stranded enemy at the far edge cannot hold a launch forever. A shooter
// with a firing lane, an incoming shot, or a reachable attacker still can.
function landingThreat(s:GameState,pad:Tile,crew:Pawn[]) {
  const targets=[{x:pad.x+.5,y:pad.y+.5},...crew];
  const hostile=(f:Pawn['faction'])=>f==='animal'||f==='raider';
  if(s.projectiles.some(b=>hostile(b.sourceFaction)&&b.life>0 &&
    targets.some(t=>Math.hypot(b.targetX-t.x,b.targetY-t.y)<=1+(b.explosiveRadius??0))))return true;
  let region:Uint8Array|undefined;
  for(const p of s.pawns){
    if(!hostile(p.faction)||p.dead||p.downed||p.fleeing||isPawnAway(s,p))continue;
    const range=WEAPONS[p.weapon]?.range??1.4;
    if(targets.some(t=>Math.hypot(p.x-t.x,p.y-t.y)<=range && hasLineOfSight(s,p.x,p.y,t.x,t.y)))return true;
    // Doors obstruct the hostile route. Test each occupied side of the
    // reactor, without using colony-only routes or teleporting across walls.
    for(const c of crew) {
      const x=Math.floor(c.x),y=Math.floor(c.y);
      if(!isTileWalkable(s.tiles[y][x],'raider'))continue;
      if(!region || !region[y*s.width+x])region=computeReachableTiles(s,x,y,'raider');
      if(region[Math.floor(p.y)*s.width+Math.floor(p.x)])return true;
    }
  }
  return false;
}
export function launchStatus(s:GameState) {
  const checklist = getModularShipChecklist(s);
  const hull = findBestShipHullComponent(s);
  const reactor = hull?.reactor ?? launchPad(s);
  const hullTiles = hull?.tiles ?? (reactor ? [reactor] : []);
  const crew = reactor ? s.pawns.filter(p => crewAtShipHull(s, reactor, hullTiles, p)) : [];
  const waiting = s.pawns.filter(p => p.faction === 'colony' && !p.dead && !crew.includes(p));
  const reason = !reactor ? 'Repair or extinguish the reactor.' :
    !checklist.hullComplete ? (checklist.missingReasons[0] ?? 'Connect all Modular Starship support systems to the reactor.') :
    s.weather.type === 'solar_flare' ? 'Wait for the solar flare to pass.' :
    !getColonyPower(s).powered ? 'Restore 200 W for the reactor.' :
    s.shipLaunch.progress < 100 ? 'Charge the reactor and defend the boarding area.' :
    s.shipLaunch.wavesSpawned < 3 ? 'Hold the reactor through three assault waves.' :
    tripsOut(s) ? 'Wait for the expedition and its cargo to return.' :
    !crew.length ? 'Draft a mobile settler and move them beside the reactor or a cryptosleep casket.' :
    s.pendingRaidNegotiation || landingThreat(s, reactor, crew) ? 'Clear the boarding area of attackers.' : '';
  return { reactor, crew, waiting, reason, checklist };
}
export function cancelShipLaunch(s:GameState) {
  if(!s.shipLaunch.active || s.victory || s.gameOver)return false;
  s.shipLaunch={active:false,progress:0,nextWaveAt:0,wavesSpawned:0};
  addAlert(s,'Launch aborted','Charge lost. Any attackers still in camp remain a threat.','warn');
  return true;
}

export function startShipLaunch(state: GameState): boolean {
  if (state.shipLaunch.active || state.victory || state.gameOver || !launchPad(state)) return false;
  const checklist = getModularShipChecklist(state);
  if (!checklist.hullComplete) {
    addAlert(
      state,
      'Starship Support Systems Incomplete!',
      checklist.missingReasons[0] ?? 'Connect Structural Beams, Thruster Engines, AI Core & Cryptosleep Caskets to the Ship Reactor.',
      'warn'
    );
    return false;
  }
  if (!state.pawns.some(p=>canWalkOut(state,p))) {
    addAlert(state,'No boarding crew','At least one settler must be at camp and able to walk.','warn');
    return false;
  }
  if (state.weather.type === 'solar_flare') {
    addAlert(
      state,
      'Solar Flare Blocking Launch!',
      'Wait for electromagnetic interference to clear before igniting the Ship Reactor.',
      'warn'
    );
    return false;
  }
  const pwr = getColonyPower(state);
  const relicMods = getRelicEffectModifiers(state);
  const solar=(state.hour>=6 && state.hour<=19)?countBuiltStructure(state,'solar_panel')*420*relicMods.solarMult:0;
  const netWithReactor = solar+(pwr.storedWh>=60 ? countBuiltStructure(state,'battery')*320:0)>=pwr.demand+200;
  if (!netWithReactor) {
    addAlert(
      state,
      'Ship Reactor Needs 200W Power!',
      'Build Solar Panels & Batteries to sustain +200W reactor load before starting launch.',
      'warn'
    );
    return false;
  }
  state.shipLaunch = {
    active: true,
    progress: 0,
    nextWaveAt: state.gameTime + 6,
    wavesSpawned: 0,
  };
  addAlert(
    state,
    'Ship Reactor Charging!',
    'Maintain 200 W and protect your modular starship hull through 3 waves. Move a settler beside the reactor or a casket before boarding.',
    'danger'
  );
  sound.play('milestone');
  return true;
}

export function hasBuiltStructure(state: GameState, type: string): boolean {
  const idx = getColonyIndex(state);
  return (idx.structureCounts[type as StructureType] ?? 0) > 0;
}

export function countBuiltStructure(state: GameState, type: string): number {
  const idx = getColonyIndex(state);
  return idx.structureCounts[type as StructureType] ?? 0;
}

/**
 * Authentic RimWorld Sun Lamp schedule:
 * Active ONLY during daytime growing hours [06:00, 20:00); sleeps at 0W overnight.
 */
export function isSunLampActiveHour(state: Pick<GameState, 'hour'>): boolean {
  const h = state.hour;
  return typeof h === 'number' && Number.isFinite(h) && h >= 6 && h < 20;
}

export const WOOD_GENERATOR_FUEL_PER_DAY = 22;
export const CHEMFUEL_GENERATOR_FUEL_PER_DAY = 4.5;
export const CHEMFUEL_GENERATOR_MAX_REFUEL = 5;

export const LOAD_SHED_INDUSTRIAL_STRUCTURES: readonly StructureType[] = [
  'sun_lamp',
  'electric_smelter',
  'deep_drill',
  'fabrication_bench',
  'biofuel_refinery',
];

export interface ColonyPowerBreakdown {
  solarW: number;
  woodGenW: number;
  chemfuelGenW: number;
  windW: number;
  watermillW: number;
  geothermalW: number;
  vanometricW: number;
  zeroPointW: number;
  totalGeneratedW: number;
  demandW: number;
  netW: number;
  batterySupplyW: number;
  storedWh: number;
  maxWh: number;
  loadShedActive: boolean;
  fuelGeneratorsOffline: number;
  avgWindClearancePct: number;
  geysersTotal: number;
  geysersTapped: number;
}

const BREAKABLE_POWER_GENERATORS = new Set<StructureType>([
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'zero_point_gen',
]);

function hasActiveHostileRaidForWind(state: GameState): boolean {
  if (!Array.isArray(state.pawns)) return false;
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p && p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing) {
      return true;
    }
  }
  return false;
}

/**
 * Pure read-only check: returns true when any operational `power_switch` has
 * `switchOff === true`, shedding non-essential heavy industrial loads
 * (`sun_lamp`, `electric_smelter`, `deep_drill`, `fabrication_bench`, `biofuel_refinery`).
 */
export function isColonyLoadShedActive(state: GameState): boolean {
  if (!Array.isArray(state.tiles) || state.tiles.length === 0) return false;
  const idx = getColonyIndex(state);
  const switches = idx.structureTiles.power_switch;
  if (!switches || switches.length === 0) return false;
  for (let i = 0; i < switches.length; i++) {
    const t = switches[i];
    if (
      t.structure &&
      t.structure.hp > 0 &&
      !t.structure.brokenDown &&
      !(t.fire && t.fire > 0) &&
      t.designation !== 'deconstruct' &&
      t.structure.switchOff === true
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Flips an operational `power_switch` at (tx, ty) to toggle Colony Load Shedding.
 */
export function togglePowerSwitch(
  state: GameState,
  tx: number,
  ty: number
): { ok: boolean; switchOff: boolean; loadShedActive: boolean; reason?: string } {
  const currentShed = isColonyLoadShedActive(state);
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
    return { ok: false, switchOff: false, loadShedActive: currentShed, reason: 'Invalid coordinates.' };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) {
    return { ok: false, switchOff: false, loadShedActive: currentShed, reason: 'Coordinates out of bounds.' };
  }
  const tile = state.tiles[iy]?.[ix];
  if (
    !tile?.structure ||
    tile.structure.type !== 'power_switch' ||
    tile.structure.hp <= 0 ||
    (tile.fire && tile.fire > 0) ||
    tile.designation === 'deconstruct'
  ) {
    return {
      ok: false,
      switchOff: false,
      loadShedActive: currentShed,
      reason: 'No operational Power Switch at this tile.',
    };
  }

  const nextOff = !tile.structure.switchOff;
  tile.structure.switchOff = nextOff;
  markGridDirty(state);
  const loadShedActive = isColonyLoadShedActive(state);
  sound.play('click');
  addFloatingText(
    state,
    ix + 0.5,
    iy + 0.3,
    nextOff ? 'Load Shedding ON' : 'Industrial Grid Restored',
    nextOff ? '#f59e0b' : '#10b981'
  );
  return {
    ok: true,
    switchOff: nextOff,
    loadShedActive,
  };
}

/**
 * Pure deterministic Wind Turbine output evaluator at tile (tx, ty):
 * - Scans 6x3 clearance zone (`dx in [-3..3], dy in [-1..1]`, excluding `(tx, ty)`)
 *   for obstructing trees, rock, steel ore, walls, or structures (-15% each, min 20%).
 * - Scales by deterministic wind curve:
 *   storm / raid storm = 1.25x, rain = 1.1x, clear/eclipse = 0.85..1.0x cycling by `state.hour`,
 *   cold_snap / heatwave = 0.75x. Clamped strictly to [0, 2300] W (0 W during solar flare or breakdown).
 */
export function getWindTurbineOutput(
  state: GameState,
  tx: number,
  ty: number
): { watts: number; clearancePct: number; obstructions: number } {
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Array.isArray(state.tiles)) {
    return { watts: 0, clearancePct: 100, obstructions: 0 };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const w = state.width ?? 0;
  const h = state.height ?? 0;
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) {
    return { watts: 0, clearancePct: 100, obstructions: 0 };
  }

  let obstructions = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = iy + dy;
    if (ny < 0 || ny >= h) continue;
    const row = state.tiles[ny];
    if (!row) continue;
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = ix + dx;
      if (nx < 0 || nx >= w) continue;
      const nTile = row[nx];
      if (!nTile) continue;
      if (
        nTile.natural === 'tree' ||
        nTile.natural === 'rock' ||
        nTile.natural === 'steel_ore' ||
        (nTile.structure != null && nTile.structure.hp > 0)
      ) {
        obstructions += 1;
      }
    }
  }

  const clearancePct = Math.max(20, 100 - obstructions * 15);
  const selfTile = state.tiles[iy]?.[ix];
  const weatherType = String(state.weather?.type ?? 'clear');
  if (weatherType === 'solar_flare') {
    return { watts: 0, clearancePct, obstructions };
  }
  if (
    selfTile?.structure?.type === 'wind_turbine' &&
    (selfTile.structure.hp <= 0 ||
      selfTile.structure.brokenDown ||
      (selfTile.fire && selfTile.fire > 0) ||
      selfTile.designation === 'deconstruct')
  ) {
    return { watts: 0, clearancePct, obstructions };
  }

  const hour = typeof state.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 12;
  const clearWind = 0.925 + 0.075 * Math.sin(((hour - 6) / 24) * Math.PI * 2); // smoothly in [0.85, 1.00]
  let windFactor = clearWind;
  if (
    weatherType === 'storm' ||
    weatherType === 'raid_storm' ||
    (weatherType === 'rain' && hasActiveHostileRaidForWind(state))
  ) {
    windFactor = 1.25;
  } else if (weatherType === 'rain') {
    windFactor = 1.1;
  } else if (weatherType === 'cold_snap' || weatherType === 'heatwave' || weatherType === 'heat_wave') {
    windFactor = 0.75;
  }

  const watts = Math.max(0, Math.min(2300, Math.round(2300 * (clearancePct / 100) * windFactor)));
  return { watts, clearancePct, obstructions };
}

/**
 * Pure deterministic Watermill Generator output evaluator at tile (tx, ty):
 * - Base 1,100 W when operational and within Chebyshev distance <= 2 of water.
 * - Reduced by 33% per other operational watermill within Euclidean distance <= 3 (min 33%).
 */
export function getWatermillOutput(
  state: GameState,
  tx: number,
  ty: number
): { watts: number; overlapCount: number } {
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Array.isArray(state.tiles)) {
    return { watts: 0, overlapCount: 0 };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const w = state.width ?? 0;
  const h = state.height ?? 0;
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) {
    return { watts: 0, overlapCount: 0 };
  }

  const idx = getColonyIndex(state);
  const mills = idx.structureTiles.watermill_generator ?? [];
  let overlapCount = 0;
  for (let i = 0; i < mills.length; i++) {
    const other = mills[i];
    if (other.x === ix && other.y === iy) continue;
    if (
      !other.structure ||
      other.structure.hp <= 0 ||
      other.structure.brokenDown ||
      (other.fire && other.fire > 0) ||
      other.designation === 'deconstruct'
    ) {
      continue;
    }
    if (!isNearWaterTile(state, other.x, other.y)) continue;
    if (Math.hypot(other.x - ix, other.y - iy) <= 3 + 1e-6) {
      overlapCount += 1;
    }
  }

  if (String(state.weather?.type ?? 'clear') === 'solar_flare') {
    return { watts: 0, overlapCount };
  }
  const selfTile = state.tiles[iy]?.[ix];
  if (
    selfTile?.structure?.type === 'watermill_generator' &&
    (selfTile.structure.hp <= 0 ||
      selfTile.structure.brokenDown ||
      (selfTile.fire && selfTile.fire > 0) ||
      selfTile.designation === 'deconstruct')
  ) {
    return { watts: 0, overlapCount };
  }
  if (!isNearWaterTile(state, ix, iy)) {
    return { watts: 0, overlapCount };
  }

  const efficiency = Math.max(0.33, 1 - overlapCount * 0.33);
  const watts = Math.round(1100 * efficiency);
  return { watts, overlapCount };
}

/**
 * Paid atomic refueling for Wood-Fired and Chemfuel Generators.
 * - `wood_generator`: spends up to 22 Wood (proportional to missing fuel, min 4 Wood).
 * - `chemfuel_generator`: spends up to 5 Chemfuel (proportional to missing fuel, min 1 Chemfuel).
 * Strictly zero free fuel.
 */
export function refuelPowerGenerator(
  state: GameState,
  tx: number,
  ty: number
): {
  ok: boolean;
  fuelAdded: number;
  resourceSpent: 'wood' | 'chemfuel' | null;
  amountSpent: number;
  reason?: string;
} {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
    return { ok: false, fuelAdded: 0, resourceSpent: null, amountSpent: 0, reason: 'Invalid coordinates.' };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) {
    return { ok: false, fuelAdded: 0, resourceSpent: null, amountSpent: 0, reason: 'Coordinates out of bounds.' };
  }
  const tile = state.tiles[iy]?.[ix];
  const st = tile?.structure;
  if (
    !st ||
    (st.type !== 'wood_generator' && st.type !== 'chemfuel_generator') ||
    st.hp <= 0 ||
    (tile.fire && tile.fire > 0) ||
    tile.designation === 'deconstruct'
  ) {
    return {
      ok: false,
      fuelAdded: 0,
      resourceSpent: null,
      amountSpent: 0,
      reason: 'No operational fuel generator at this tile.',
    };
  }

  const currentFuel = Math.max(
    0,
    Math.min(1, typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5)
  );
  if (currentFuel >= 0.98) {
    return {
      ok: false,
      fuelAdded: 0,
      resourceSpent: null,
      amountSpent: 0,
      reason: 'Generator fuel tank is already full.',
    };
  }

  const missing = Math.max(0, 1 - currentFuel);
  const isWood = st.type === 'wood_generator';
  const resourceKey: 'wood' | 'chemfuel' = isWood ? 'wood' : 'chemfuel';
  const maxCost = isWood ? WOOD_GENERATOR_FUEL_PER_DAY : CHEMFUEL_GENERATOR_MAX_REFUEL;
  const minCost = isWood ? 4 : 1;
  const fullNeeded = Math.min(maxCost, Math.max(minCost, Math.ceil(missing * maxCost)));
  const avail = Math.max(0, Math.floor((isWood ? state.resources.wood : state.resources.chemfuel) ?? 0));

  if (avail < minCost) {
    return {
      ok: false,
      fuelAdded: 0,
      resourceSpent: null,
      amountSpent: 0,
      reason: isWood
        ? `Need at least ${minCost} Wood to refuel Wood-Fired Generator.`
        : `Need at least ${minCost} Chemfuel to refuel Chemfuel Generator.`,
    };
  }

  const amountSpent = Math.min(fullNeeded, avail);
  if (isWood) {
    state.resources.wood = Math.max(0, (state.resources.wood ?? 0) - amountSpent);
  } else {
    state.resources.chemfuel = Math.max(0, (state.resources.chemfuel ?? 0) - amountSpent);
  }

  const nextFuel =
    amountSpent >= fullNeeded
      ? 1
      : Math.min(1, Number((currentFuel + amountSpent / maxCost).toFixed(4)));
  const fuelAdded = Number(Math.max(0, nextFuel - currentFuel).toFixed(4));
  st.fuelLevel = nextFuel;

  sound.play('build');
  addFloatingText(
    state,
    ix + 0.5,
    iy + 0.3,
    isWood ? `Refueled (-${amountSpent} Wood)` : `Refueled (-${amountSpent} Chemfuel)`,
    '#f59e0b'
  );
  return {
    ok: true,
    fuelAdded,
    resourceSpent: resourceKey,
    amountSpent,
  };
}

/**
 * Deterministic fuel burn step for Wood-Fired (22 Wood/day) & Chemfuel (4.5 Chemfuel/day)
 * generators. ZERO simulationRandom() calls! Initializes undefined fuelLevel to 0.5 on first step.
 */
export function stepFuelGenerators(state: GameState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (state.weather?.type === 'solar_flare') return;
  if (!Array.isArray(state.tiles) || state.tiles.length === 0) return;

  const idx = getColonyIndex(state);
  const woodGens = idx.structureTiles.wood_generator;
  const chemGens = idx.structureTiles.chemfuel_generator;
  if ((!woodGens || woodGens.length === 0) && (!chemGens || chemGens.length === 0)) {
    return;
  }

  const drain = dt / SECONDS_PER_DAY;
  const stepList = (list: Tile[] | undefined, fuelLabel: string) => {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const st = t.structure;
      if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') {
        continue;
      }
      if (typeof st.fuelLevel !== 'number' || !Number.isFinite(st.fuelLevel)) {
        st.fuelLevel = 0.5;
      }
      const prev = st.fuelLevel;
      if (prev <= 0) {
        st.fuelLevel = 0;
        continue;
      }
      const next = Math.max(0, Number((prev - drain).toFixed(6)));
      st.fuelLevel = next <= 1e-6 ? 0 : next;
      if (st.fuelLevel === 0) {
        const def = STRUCTURES[st.type];
        addAlert(
          state,
          `${def.name} Out of Fuel`,
          `${def.name} ran dry and stopped generating +1,000W. Refuel with ${fuelLabel}.`,
          'warn',
          t.x,
          t.y
        );
      }
    }
  };

  stepList(woodGens, 'Wood');
  stepList(chemGens, 'Chemfuel');
}

/**
 * Grants 1 uncraftable Vanometric Power Cell from Frontier Quests & Relics.
 * Returns the updated `state.vanometricCellsAvailable` count.
 */
export function grantVanometricPowerCell(state: GameState, reason?: string): number {
  const prev =
    typeof state.vanometricCellsAvailable === 'number' && Number.isFinite(state.vanometricCellsAvailable)
      ? Math.max(0, Math.floor(state.vanometricCellsAvailable))
      : 0;
  state.vanometricCellsAvailable = prev + 1;
  addAlert(
    state,
    'Relic Earned: Vanometric Power Cell',
    reason
      ? `${reason} — 1 Vanometric Power Cell (+1,000W endless) is ready to install.`
      : 'Earned 1 Vanometric Power Cell (+1,000W endless, never breaks down).',
    'good'
  );
  return state.vanometricCellsAvailable;
}

/**
 * Installs 1 earned Vanometric Power Cell onto a clear walkable land tile (tx, ty),
 * consuming 1 from `state.vanometricCellsAvailable`.
 */
export function installVanometricCell(
  state: GameState,
  tx: number,
  ty: number
): { ok: boolean; remaining: number; reason?: string } {
  const available =
    typeof state.vanometricCellsAvailable === 'number' && Number.isFinite(state.vanometricCellsAvailable)
      ? Math.max(0, Math.floor(state.vanometricCellsAvailable))
      : 0;
  if (available < 1) {
    return {
      ok: false,
      remaining: 0,
      reason: 'Vanometric Power Cells cannot be crafted — earn one from Frontier Quests & Relics',
    };
  }
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
    return { ok: false, remaining: available, reason: 'Invalid tile coordinates.' };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) {
    return { ok: false, remaining: available, reason: 'Tile coordinates out of bounds.' };
  }
  const tile = state.tiles[iy]?.[ix];
  if (
    !tile ||
    tile.terrain === 'water' ||
    tile.natural === 'rock' ||
    tile.natural === 'steel_ore' ||
    tile.structure ||
    tile.blueprint
  ) {
    return {
      ok: false,
      remaining: available,
      reason: 'Choose a clear land tile to install the Vanometric Power Cell.',
    };
  }

  state.vanometricCellsAvailable = available - 1;
  const def = STRUCTURES.vanometric_cell;
  tile.natural = 'none';
  tile.naturalHp = 0;
  tile.designation = 'none';
  tile.structure = {
    type: 'vanometric_cell',
    hp: def.maxHp,
    maxHp: def.maxHp,
    quality: 'normal',
    cooldown: 0,
    history: {
      id: uid('hist'),
      builtDay: state.day,
      notes: [`Installed archotech Vanometric Power Cell on Day ${state.day}`],
    },
  };
  if (Array.isArray(state.pawns)) {
    for (const other of state.pawns) {
      if (!other || other.dead || !isAtCamp(other)) continue;
      if (Math.floor(other.x) === ix && Math.floor(other.y) === iy) {
        const exit = findBestExitTile(state, ix, iy, other.faction);
        other.x = exit.x;
        other.y = exit.y;
        other.path = [];
      }
    }
  }
  markGridDirty(state);
  sound.play('milestone');
  addFloatingText(state, ix + 0.5, iy + 0.3, 'Vanometric Online (+1,000W)', '#38bdf8');
  addAlert(
    state,
    'Vanometric Power Cell Installed',
    'Archotech quantum cell online (+1,000W continuously, zero fuel, never breaks down).',
    'good',
    ix,
    iy
  );
  return { ok: true, remaining: state.vanometricCellsAvailable };
}

interface InternalPowerSnapshot {
  solarWRaw: number;
  solarW: number;
  woodGenW: number;
  chemfuelGenW: number;
  windW: number;
  watermillW: number;
  geothermalW: number;
  vanometricW: number;
  zeroPointW: number;
  rawTotalGenW: number;
  totalGeneratedW: number;
  demand: number;
  storedWhRaw: number;
  storedWh: number;
  maxWh: number;
  batterySupplyW: number;
  generated: number;
  powered: boolean;
  solarFlare: boolean;
  loadShedActive: boolean;
  fuelGeneratorsOffline: number;
  avgWindClearancePct: number;
  geysersTotal: number;
  geysersTapped: number;
}

function computeColonyPowerSnapshot(state: GameState, startingStove?: Tile): InternalPowerSnapshot {
  const hasTiles = Array.isArray(state.tiles) && state.tiles.length > 0 && (state.width ?? 0) > 0 && (state.height ?? 0) > 0;
  const idx = hasTiles ? getColonyIndex(state) : null;
  const c = idx?.structureCounts ?? {};
  const loadShedActive = hasTiles ? isColonyLoadShedActive(state) : false;

  const reactorDemand = state.shipLaunch?.active && (c.ship_reactor ?? 0) > 0 ? 200 : 0;
  const operationalCount = (st: StructureType): number =>
    (idx?.structureTiles[st] ?? []).filter(
      (t) => t.structure && t.structure.hp > 0 && !t.structure.brokenDown && !t.fire
    ).length;

  const machiningCount = operationalCount('machining_table');
  const multiAnalyzerCount = operationalCount('multi_analyzer');
  const nutrientPasteCount = operationalCount('nutrient_paste');
  const hydroponicsCount = operationalCount('hydroponics_basin');
  const biofuelRefineryCount = loadShedActive ? 0 : operationalCount('biofuel_refinery');
  const fabricationBenchCount = loadShedActive ? 0 : operationalCount('fabrication_bench');
  const electricSmelterCount = loadShedActive ? 0 : operationalCount('electric_smelter');
  const deepDrillCount = loadShedActive ? 0 : operationalCount('deep_drill');
  const activeSunLampCount = !loadShedActive && isSunLampActiveHour(state) ? operationalCount('sun_lamp') : 0;
  const xenoLabCount = operationalCount('xeno_lab');
  const xenoForgeCount = operationalCount('xeno_forge');
  const androidCradleCount = operationalCount('android_cradle');
  const synthKitchenCount = operationalCount('synth_kitchen');
  const dreamDomeCount = operationalCount('dream_dome');
  const gravPadCount = operationalCount('grav_pad');
  const phaseGateCount = operationalCount('phase_gate');

  const demand =
    stoveDemand(state, idx?.structureTiles.stove, startingStove) +
    (c.turret ?? 0) * 150 +
    (c.research_bench ?? 0) * 80 +
    (c.lamp ?? 0) * 40 +
    (c.heater ?? 0) * 90 +
    (c.cooler ?? 0) * 110 +
    machiningCount * 150 +
    multiAnalyzerCount * 120 +
    nutrientPasteCount * 200 +
    hydroponicsCount * 70 +
    biofuelRefineryCount * 170 +
    fabricationBenchCount * 250 +
    electricSmelterCount * 175 +
    deepDrillCount * 200 +
    activeSunLampCount * 350 +
    xenoLabCount * 300 +
    xenoForgeCount * 420 +
    androidCradleCount * 480 +
    synthKitchenCount * 260 +
    dreamDomeCount * 320 +
    gravPadCount * 250 +
    phaseGateCount * 400 +
    reactorDemand;

  const batteries = c.battery ?? 0;
  const maxWh = batteries * 600;
  const storedWhRaw = Math.max(0, Math.min(maxWh, state.batteryCharge ?? 0));
  const solarFlare = state.weather?.type === 'solar_flare';

  const geysers = hasTiles ? getSteamGeysers(state) : [];
  const geysersTotal = geysers.length;
  let geysersTapped = 0;
  for (let i = 0; i < geysers.length; i++) {
    const g = geysers[i];
    if (state.tiles[g.y]?.[g.x]?.structure?.type === 'geothermal_generator') {
      geysersTapped += 1;
    }
  }

  let fuelGeneratorsOffline = 0;
  let woodGenW = 0;
  const woodList = idx?.structureTiles.wood_generator ?? [];
  for (let i = 0; i < woodList.length; i++) {
    const t = woodList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    const fuel = typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5;
    if (fuel > 0) {
      if (!solarFlare) woodGenW += 1000;
    } else {
      fuelGeneratorsOffline += 1;
    }
  }

  let chemfuelGenW = 0;
  const chemList = idx?.structureTiles.chemfuel_generator ?? [];
  for (let i = 0; i < chemList.length; i++) {
    const t = chemList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    const fuel = typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5;
    if (fuel > 0) {
      if (!solarFlare) chemfuelGenW += 1000;
    } else {
      fuelGeneratorsOffline += 1;
    }
  }

  let windW = 0;
  let windClearanceSum = 0;
  let windCount = 0;
  const windList = idx?.structureTiles.wind_turbine ?? [];
  for (let i = 0; i < windList.length; i++) {
    const t = windList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    const out = getWindTurbineOutput(state, t.x, t.y);
    windClearanceSum += out.clearancePct;
    windCount += 1;
    if (!solarFlare && !st.brokenDown) {
      windW += out.watts;
    }
  }
  const avgWindClearancePct = windCount > 0 ? Math.round(windClearanceSum / windCount) : 100;

  let watermillW = 0;
  const waterList = idx?.structureTiles.watermill_generator ?? [];
  for (let i = 0; i < waterList.length; i++) {
    const t = waterList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    if (!solarFlare) {
      watermillW += getWatermillOutput(state, t.x, t.y).watts;
    }
  }

  let geothermalW = 0;
  const geoList = idx?.structureTiles.geothermal_generator ?? [];
  for (let i = 0; i < geoList.length; i++) {
    const t = geoList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    if (!solarFlare) {
      geothermalW += 3600;
    }
  }

  let vanometricW = 0;
  const vanoList = idx?.structureTiles.vanometric_cell ?? [];
  for (let i = 0; i < vanoList.length; i++) {
    const t = vanoList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    if (!solarFlare) {
      vanometricW += 1000;
    }
  }

  let zeroPointW = 0;
  const zpList = idx?.structureTiles.zero_point_gen ?? [];
  for (let i = 0; i < zpList.length; i++) {
    const t = zpList[i];
    const st = t.structure;
    if (!st || st.hp <= 0 || st.brokenDown || (t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    if (!solarFlare) {
      zeroPointW += 5000;
    }
  }

  if (solarFlare) {
    return {
      solarWRaw: 0,
      solarW: 0,
      woodGenW: 0,
      chemfuelGenW: 0,
      windW: 0,
      watermillW: 0,
      geothermalW: 0,
      vanometricW: 0,
      zeroPointW: 0,
      rawTotalGenW: 0,
      totalGeneratedW: 0,
      demand,
      storedWhRaw,
      storedWh: Math.round(storedWhRaw),
      maxWh,
      batterySupplyW: 0,
      generated: 0,
      powered: false,
      solarFlare: true,
      loadShedActive,
      fuelGeneratorsOffline,
      avgWindClearancePct,
      geysersTotal,
      geysersTapped,
    };
  }

  const hour = typeof state.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 12;
  const isDay = hour >= 6 && hour <= 19;
  const solars = c.solar_panel ?? 0;
  const relicMods = getRelicEffectModifiers(state);
  const solarWRaw = solars * (isDay ? 420 * relicMods.solarMult : 0);
  const solarW = Math.round(solarWRaw);
  const rawTotalGenW =
    solarWRaw + woodGenW + chemfuelGenW + windW + watermillW + geothermalW + vanometricW + zeroPointW;
  const totalGeneratedW =
    solarW + woodGenW + chemfuelGenW + windW + watermillW + geothermalW + vanometricW + zeroPointW;
  const batterySupplyW = storedWhRaw > 2 ? batteries * 320 : 0;
  const generatedRaw =
    rawTotalGenW + (rawTotalGenW < demand ? Math.min(demand - rawTotalGenW, batterySupplyW) : 0);
  const powered =
    demand === 0
      ? rawTotalGenW > 0 || storedWhRaw > 0
      : rawTotalGenW >= demand || (rawTotalGenW + batterySupplyW >= demand && storedWhRaw > 2);

  return {
    solarWRaw,
    solarW,
    woodGenW,
    chemfuelGenW,
    windW,
    watermillW,
    geothermalW,
    vanometricW,
    zeroPointW,
    rawTotalGenW,
    totalGeneratedW,
    demand,
    storedWhRaw,
    storedWh: Math.round(storedWhRaw),
    maxWh,
    batterySupplyW,
    generated: Math.round(rawTotalGenW > 0 ? rawTotalGenW : generatedRaw),
    powered,
    solarFlare: false,
    loadShedActive,
    fuelGeneratorsOffline,
    avgWindClearancePct,
    geysersTotal,
    geysersTapped,
  };
}

export function getColonyPower(state: GameState, startingStove?: Tile): {
  generated: number;
  demand: number;
  powered: boolean;
  storedWh: number;
  maxWh: number;
} {
  const snap = computeColonyPowerSnapshot(state, startingStove);
  if (snap.solarFlare) {
    return { generated: 0, demand: snap.demand, powered: false, storedWh: snap.storedWhRaw, maxWh: snap.maxWh };
  }
  return {
    generated: snap.generated,
    demand: snap.demand,
    powered: snap.powered,
    storedWh: snap.storedWh,
    maxWh: snap.maxWh,
  };
}

/**
 * Pure zero-mutation breakdown of every RimWorld power generation source,
 * demand, net wattage, battery supply, load shedding, wind clearance, and geyser status.
 */
export function getColonyPowerBreakdown(state: GameState): ColonyPowerBreakdown {
  const snap = computeColonyPowerSnapshot(state);
  return {
    solarW: snap.solarW,
    woodGenW: snap.woodGenW,
    chemfuelGenW: snap.chemfuelGenW,
    windW: snap.windW,
    watermillW: snap.watermillW,
    geothermalW: snap.geothermalW,
    vanometricW: snap.vanometricW,
    zeroPointW: snap.zeroPointW,
    totalGeneratedW: snap.totalGeneratedW,
    demandW: snap.demand,
    netW: snap.totalGeneratedW - snap.demand,
    batterySupplyW: snap.batterySupplyW,
    storedWh: snap.storedWh,
    maxWh: snap.maxWh,
    loadShedActive: snap.loadShedActive,
    fuelGeneratorsOffline: snap.fuelGeneratorsOffline,
    avgWindClearancePct: snap.avgWindClearancePct,
    geysersTotal: snap.geysersTotal,
    geysersTapped: snap.geysersTapped,
  };
}

export interface WorkshopLinkBonus {
  toolCabinetCount: number;
  workSpeedMultiplier: number;
  multiAnalyzerLinked: boolean;
  researchSpeedMultiplier: number;
}

const WORKSHOP_LINK_RADIUS = 5;
const ELECTRIC_BREAKDOWN_COOLDOWN_SEC = SECONDS_PER_DAY * 3.5;

/**
 * Pure read-only RimWorld workshop & research link bonus query at tile (tx, ty):
 * - Operational `tool_cabinet` within Euclidean distance <= 5 gives +12% work speed each,
 *   capped at 2 cabinets (+24% => 1.24x).
 * - Operational non-broken powered `multi_analyzer` within distance <= 5 of a `research_bench`,
 *   `xeno_lab`, or empty preview tile gives +20% research speed (1.20x).
 * Zero state mutation, deterministic, zero free resources.
 */
export function getWorkshopLinkBonus(
  state: GameState,
  tx: number,
  ty: number
): WorkshopLinkBonus {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
    return {
      toolCabinetCount: 0,
      workSpeedMultiplier: 1.0,
      multiAnalyzerLinked: false,
      researchSpeedMultiplier: 1.0,
    };
  }
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const idx = getColonyIndex(state);
  const tile = state.tiles[iy]?.[ix];

  let nearbyCabinets = 0;
  const cabinets = idx.structureTiles.tool_cabinet ?? [];
  for (let i = 0; i < cabinets.length; i++) {
    const cTile = cabinets[i];
    if (!cTile.structure || cTile.structure.hp <= 0 || cTile.structure.brokenDown) continue;
    if (cTile.fire || cTile.designation === 'deconstruct') continue;
    if (cTile.x === ix && cTile.y === iy) continue;
    if (Math.hypot(cTile.x - ix, cTile.y - iy) <= WORKSHOP_LINK_RADIUS + 1e-6) {
      nearbyCabinets += 1;
      if (nearbyCabinets >= 2) break;
    }
  }
  const toolCabinetCount = Math.min(2, nearbyCabinets);
  const workSpeedMultiplier = Number((1 + toolCabinetCount * 0.12).toFixed(2));

  let multiAnalyzerLinked = false;
  const eligibleForAnalyzer =
    !tile?.structure ||
    tile.structure.type === 'research_bench' ||
    tile.structure.type === 'xeno_lab';
  if (eligibleForAnalyzer && state.weather.type !== 'solar_flare') {
    const analyzers = idx.structureTiles.multi_analyzer ?? [];
    if (analyzers.length > 0 && getColonyPower(state).powered) {
      for (let i = 0; i < analyzers.length; i++) {
        const aTile = analyzers[i];
        if (!aTile.structure || aTile.structure.hp <= 0 || aTile.structure.brokenDown) continue;
        if (aTile.fire || aTile.designation === 'deconstruct') continue;
        if (aTile.x === ix && aTile.y === iy) continue;
        if (Math.hypot(aTile.x - ix, aTile.y - iy) <= WORKSHOP_LINK_RADIUS + 1e-6) {
          multiAnalyzerLinked = true;
          break;
        }
      }
    }
  }
  const researchSpeedMultiplier = multiAnalyzerLinked ? 1.2 : 1.0;

  return {
    toolCabinetCount,
    workSpeedMultiplier,
    multiAnalyzerLinked,
    researchSpeedMultiplier,
  };
}

/**
 * Authentic RimWorld electric-machine classifier:
 * Returns true for structures with `powerDraw > 0` (electric appliances & powered
 * production/defense machines) plus the 5 breakable Wave 29 mechanical/electric generators
 * (`wood_generator`, `chemfuel_generator`, `wind_turbine`, `watermill_generator`, `geothermal_generator`).
 * All non-electric benches (`stonecutter`, `butcher_table`, `brewery`, `campfire`, `drug_lab`,
 * `art_bench`, `tool_cabinet`, etc.) plus `vanometric_cell` and `power_switch` strictly return
 * false and NEVER suffer electrical breakdowns.
 */
export function isElectricMachineStructure(
  type: StructureType | string | undefined | null
): boolean {
  if (!type) return false;
  const st = type as StructureType;
  if (BREAKABLE_POWER_GENERATORS.has(st)) return true;
  const def = STRUCTURES[st];
  return Boolean(def && (def.powerDraw ?? 0) > 0);
}

/**
 * Triggers an electrical breakdown on an operational electric machine at (tx, ty).
 * Strictly refuses non-electric structures — manual benches NEVER break down.
 */
export function triggerMachineBreakdown(
  state: GameState,
  tx: number,
  ty: number
): boolean {
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) return false;
  const tile = state.tiles[iy]?.[ix];
  if (!tile?.structure || tile.structure.hp <= 0) return false;
  if (!isElectricMachineStructure(tile.structure.type)) return false;
  if (tile.structure.brokenDown) return false;

  tile.structure.brokenDown = true;
  state.lastBreakdownAt = state.gameTime;
  markGridDirty(state);

  const def = STRUCTURES[tile.structure.type];
  addFloatingText(state, ix + 0.5, iy + 0.3, 'Breakdown!', '#f59e0b');
  addAlert(
    state,
    `Breakdown: ${def.name}`,
    `${def.name} suffered an electrical breakdown and needs 1 Component to repair.`,
    'warn',
    ix,
    iy
  );
  return true;
}

/**
 * Repairs a broken-down electric machine at (tx, ty) by spending 1 real Component
 * from `state.resources.component`. Strictly refuses non-broken tiles or 0 components
 * (ZERO free repairs).
 */
export function repairBrokenMachine(
  state: GameState,
  tx: number,
  ty: number
): boolean {
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) return false;
  const tile = state.tiles[iy]?.[ix];
  if (!tile?.structure || tile.structure.brokenDown !== true) return false;

  const available = state.resources.component ?? 0;
  if (available < 1) return false;

  state.resources.component = available - 1;
  tile.structure.brokenDown = false;
  if (!tile.structure.history) {
    tile.structure.history = {
      id: uid('hist'),
      builtDay: state.day,
    };
  }
  if (!tile.structure.history.notes) tile.structure.history.notes = [];
  tile.structure.history.notes.push(`Repaired breakdown on Day ${state.day}`);
  markGridDirty(state);

  const def = STRUCTURES[tile.structure.type];
  sound.play('build');
  addFloatingText(state, ix + 0.5, iy + 0.3, 'Repaired (-1 Comp)', '#4ade80');
  addAlert(
    state,
    `Repaired: ${def.name}`,
    `Spent 1 Component to restore ${def.name} to full operation.`,
    'good',
    ix,
    iy
  );
  return true;
}

/**
 * Bounded, rare deterministic electric-machine breakdown simulation step:
 * - Active ONLY after `day >= 4` and strictly gated by a 3.5-day cooldown.
 * - Never fires during active raids or ship launch sequences, and caps concurrent
 *   breakdowns at 1 to prevent unfair spirals while making Component supply meaningful.
 * - Strictly skips non-electric benches (they NEVER break down).
 */
export function stepElectricBreakdowns(state: GameState, dt: number): boolean {
  if (!Number.isFinite(dt) || dt <= 0) return false;
  if (state.day < 4) return false;
  if (state.shipLaunch?.active) return false;
  if (state.gameTime < ELECTRIC_BREAKDOWN_COOLDOWN_SEC) return false;
  if (
    state.lastBreakdownAt !== undefined &&
    state.gameTime - state.lastBreakdownAt < ELECTRIC_BREAKDOWN_COOLDOWN_SEC
  ) {
    return false;
  }

  const hasHostileRaid = state.pawns.some(
    (p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing
  );
  if (hasHostileRaid) return false;

  const hasLivingColonist = state.pawns.some((p) => p.faction === 'colony' && !p.dead);
  if (!hasLivingColonist) return false;

  const idx = getColonyIndex(state);
  if (idx.brokenMachineTiles.length >= 1) return false;
  if (!getColonyPower(state).powered) return false;

  const candidates: Tile[] = [];
  for (const [stKey, tileList] of Object.entries(idx.structureTiles)) {
    if (!tileList || tileList.length === 0) continue;
    if (stKey === 'ship_reactor') continue;
    if (!isElectricMachineStructure(stKey)) continue;
    for (let i = 0; i < tileList.length; i++) {
      const t = tileList[i];
      if (!t.structure || t.structure.hp <= 0 || t.structure.brokenDown) continue;
      if (t.fire || t.designation === 'deconstruct') continue;
      candidates.push(t);
    }
  }
  if (candidates.length === 0) return false;

  const prevBucket = Math.floor(Math.max(0, state.gameTime - dt) / 30);
  const currBucket = Math.floor(state.gameTime / 30);
  if (currBucket <= prevBucket) return false;

  // Deterministic bucket hash — zero simulationRandom() consumption & 30Hz/60Hz invariant
  let h = ((state.mapSeed ?? 1) ^ Math.imul(currBucket, 2654435761) ^ Math.imul(state.day, 374761393)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  const roll = ((h ^ (h >>> 16)) >>> 0) / 4294967296;

  const bucketProb = Math.min(0.06, candidates.length * 0.012);
  if (roll >= bucketProb) return false;

  const pickIdx = ((h >>> 4) % candidates.length + candidates.length) % candidates.length;
  const chosen = candidates[pickIdx];
  return triggerMachineBreakdown(state, chosen.x, chosen.y);
}

export const ALE_BREW_COOLDOWN_SEC = SECONDS_PER_DAY * 0.5;
export const HYDROPONICS_RAW_FOOD_PER_BASIN_DAY = 4;
export const MAX_HYDROPONICS_YIELD_PER_DAY = 48;
export const SUN_LAMP_RADIUS = 4;
export const SUN_LAMP_HYDROPONICS_BOOST = 0.35;

function findOperationalMachineTile(
  state: GameState,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  preferLinked = false
): { tile: Tile | null; hasAny: boolean; allBroken: boolean } {
  const idx = getColonyIndex(state);
  const list = idx.structureTiles[type] ?? [];
  let hasAny = false;
  let hasBroken = false;
  let bestTile: Tile | null = null;
  let bestMult = -1;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t.structure || t.structure.hp <= 0) continue;
    if (t.fire || t.designation === 'deconstruct') continue;
    hasAny = true;
    if (t.structure.brokenDown) {
      hasBroken = true;
      continue;
    }
    if (!preferLinked) {
      return { tile: t, hasAny: true, allBroken: false };
    }
    const mult = getWorkshopLinkBonus(state, t.x, t.y).workSpeedMultiplier;
    if (mult > bestMult) {
      bestMult = mult;
      bestTile = t;
    }
  }
  if (bestTile) {
    return { tile: bestTile, hasAny: true, allBroken: false };
  }
  return { tile: null, hasAny, allBroken: hasAny && hasBroken };
}

/**
 * Pure read-only check for an operational non-burning Butcher Table.
 * Non-electric bench (0W): never suffers electrical breakdowns.
 */
export function hasOperationalButcherTable(state: GameState): boolean {
  return Boolean(findOperationalMachineTile(state, 'butcher_table').tile);
}

/**
 * Deterministic bounded +25% bonus raw food yield on wildlife/hunt harvest
 * when an operational Butcher Table exists in the colony.
 */
export function getButcherWildlifeYield(state: GameState, baseYield = 10): number {
  const base = Math.max(0, Math.floor(baseYield));
  if (base === 0) return 0;
  if (!hasOperationalButcherTable(state)) return base;
  return Math.round(base * 1.25);
}

/**
 * Pure read-only check: returns true if an operational, powered, non-broken `sun_lamp`
 * is within Euclidean distance <= 4 tiles of `(tx, ty)` during active daytime hours [06:00, 20:00).
 */
export function hasSunLampNear(state: GameState, tx: number, ty: number): boolean {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  if (!isSunLampActiveHour(state)) return false;
  if (state.weather.type === 'solar_flare') return false;
  if (isColonyLoadShedActive(state)) return false;
  if (!getColonyPower(state).powered) return false;
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const lamps = getColonyIndex(state).structureTiles.sun_lamp ?? [];
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    if (!l.structure || l.structure.hp <= 0 || l.structure.brokenDown) continue;
    if (l.fire || l.designation === 'deconstruct') continue;
    if (Math.hypot(l.x - ix, l.y - iy) <= SUN_LAMP_RADIUS + 1e-6) {
      return true;
    }
  }
  return false;
}

/**
 * Pure read-only daily Raw Food yield from all operational powered non-broken
 * Hydroponics Basins. Works indoors/year-round even during Winter, Tundra frost,
 * or Desert heat whenever grid power is online. Each basin within <= 4 tiles of an
 * active powered Sun Lamp during [06:00, 20:00) gains +35% yield (capped at 1 lamp/basin).
 */
export function getHydroponicsYieldPerDay(state: GameState): number {
  if (!getColonyPower(state).powered) return 0;
  const idx = getColonyIndex(state);
  const basins = idx.structureTiles.hydroponics_basin ?? [];
  if (basins.length === 0) return 0;
  const sunLampActive =
    isSunLampActiveHour(state) && state.weather.type !== 'solar_flare' && !isColonyLoadShedActive(state);
  const activeSunLamps = sunLampActive
    ? (idx.structureTiles.sun_lamp ?? []).filter(
        (l) =>
          l.structure &&
          l.structure.hp > 0 &&
          !l.structure.brokenDown &&
          !l.fire &&
          l.designation !== 'deconstruct'
      )
    : [];
  let totalYield = 0;
  for (let i = 0; i < basins.length; i++) {
    const t = basins[i];
    if (!t.structure || t.structure.hp <= 0 || t.structure.brokenDown) continue;
    if (t.fire || t.designation === 'deconstruct') continue;
    let boosted = false;
    for (let j = 0; j < activeSunLamps.length; j++) {
      const l = activeSunLamps[j];
      if (Math.hypot(l.x - t.x, l.y - t.y) <= SUN_LAMP_RADIUS + 1e-6) {
        boosted = true;
        break;
      }
    }
    totalYield += HYDROPONICS_RAW_FOOD_PER_BASIN_DAY * (boosted ? 1 + SUN_LAMP_HYDROPONICS_BOOST : 1);
  }
  if (totalYield <= 0) return 0;
  return Math.min(MAX_HYDROPONICS_YIELD_PER_DAY, Number(totalYield.toFixed(2)));
}

/**
 * Advances periodic indoor hydroponic food production for powered non-broken
 * Hydroponics Basins. Strictly no-op when unpowered, broken, or absent.
 */
export function stepHydroponicsBasins(state: GameState, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  const yieldPerDay = getHydroponicsYieldPerDay(state);
  if (yieldPerDay <= 0) return 0;

  const next = (state.hydroponicsProgress ?? 0) + (yieldPerDay * dt) / SECONDS_PER_DAY;
  const whole = Math.floor(next + 1e-9);
  if (whole <= 0) {
    state.hydroponicsProgress = Number(next.toFixed(6));
    return 0;
  }

  const room = Math.max(0, 500 - Math.floor(state.resources.raw_food ?? 0));
  const harvested = Math.min(whole, room);
  state.hydroponicsProgress = Number(Math.max(0, next - whole).toFixed(6));
  if (harvested <= 0) return 0;

  gatherIngredient(state, 'rice', harvested);
  const basinTile = findOperationalMachineTile(state, 'hydroponics_basin').tile;
  if (basinTile) {
    addFloatingText(state, basinTile.x + 0.5, basinTile.y + 0.3, `+${harvested} Hydro Food`, '#22d3ee');
  }
  return harvested;
}

/**
 * Paid atomic Nutrient Paste Dispenser action:
 * Requires operational powered `nutrient_paste` and `raw_food >= 4`.
 * Deducts 4 Raw Food -> produces 4 Meals (2x more efficient than 2:1 stove cooking).
 */
export function dispenseNutrientPasteMeal(state: GameState): {
  ok: boolean;
  mealsProduced: number;
  reason: string;
} {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'nutrient_paste');
  if (!hasAny) {
    return { ok: false, mealsProduced: 0, reason: 'No Nutrient Paste Dispenser built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      mealsProduced: 0,
      reason: 'Nutrient Paste Dispenser is broken down (needs 1 Component to repair).',
    };
  }
  if (!getColonyPower(state).powered) {
    return { ok: false, mealsProduced: 0, reason: 'Nutrient Paste Dispenser requires grid power.' };
  }
  const rawAvail = state.resources.raw_food ?? 0;
  if (rawAvail < 4) {
    return { ok: false, mealsProduced: 0, reason: 'Need at least 4 Raw Food to dispense paste meals.' };
  }

  state.resources.raw_food = Math.max(0, rawAvail - 4);
  settleKitchen(state, 4, 0);
  state.resources.meal = (state.resources.meal ?? 0) + 4;
  state.stats.mealsCooked += 4;
  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+4 Paste Meals', '#10b981');
  sound.play('build');
  return {
    ok: true,
    mealsProduced: 4,
    reason: 'Dispensed 4 Nutrient Paste Meals from 4 Raw Food.',
  };
}

/**
 * Paid atomic Brewery & Barrel action:
 * Non-electric (0W) — requires operational `brewery`, off fermentation cooldown,
 * and `raw_food >= 4 && wood >= 2`. Deducts 4 Raw Food + 2 Wood, grants +28 Silver
 * tavern proceeds and +4 "Enjoyed Frontier Ale" mood thought (non-stacking) to alive
 * camp colonists. Bounded cooldown prevents infinite mood/Silver exploits.
 */
export function brewFrontierAleAtBrewery(state: GameState): {
  ok: boolean;
  silverGained: number;
  moodBoosted: number;
  reason: string;
} {
  const { tile, hasAny } = findOperationalMachineTile(state, 'brewery');
  if (!hasAny || !tile) {
    return { ok: false, silverGained: 0, moodBoosted: 0, reason: 'No Brewery & Barrel built.' };
  }
  if (
    state.lastAleBrewAt !== undefined &&
    Number.isFinite(state.lastAleBrewAt) &&
    state.gameTime >= state.lastAleBrewAt &&
    state.gameTime - state.lastAleBrewAt < ALE_BREW_COOLDOWN_SEC
  ) {
    const remainingHours = Math.max(
      1,
      Math.ceil(((ALE_BREW_COOLDOWN_SEC - (state.gameTime - state.lastAleBrewAt)) / SECONDS_PER_DAY) * 24)
    );
    return {
      ok: false,
      silverGained: 0,
      moodBoosted: 0,
      reason: `Frontier Ale batch fermenting (${remainingHours}h cooldown remaining).`,
    };
  }
  const rawAvail = state.resources.raw_food ?? 0;
  const woodAvail = state.resources.wood ?? 0;
  if (rawAvail < 4 || woodAvail < 2) {
    return {
      ok: false,
      silverGained: 0,
      moodBoosted: 0,
      reason: 'Need 4 Raw Food and 2 Wood to brew Frontier Ale.',
    };
  }

  state.resources.raw_food = Math.max(0, rawAvail - 4);
  state.resources.wood = Math.max(0, woodAvail - 2);
  settleKitchen(state, 4, 0);

  const silverGained = 28;
  state.resources.silver = (state.resources.silver ?? 0) + silverGained;

  let moodBoosted = 0;
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) continue;
    addThought(p, 'enjoyed_frontier_ale', 'Enjoyed Frontier Ale', 4, 140, state.gameTime);
    moodBoosted += 1;
  }

  state.lastAleBrewAt = state.gameTime;
  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+28 Ag · Frontier Ale!', '#f59e0b');
  sound.play('trade');
  return {
    ok: true,
    silverGained,
    moodBoosted,
    reason: `Brewed Frontier Ale (+${silverGained} Silver, +4 Mood for ${moodBoosted} colonist${moodBoosted === 1 ? '' : 's'}).`,
  };
}

/**
 * Paid atomic Biofuel Refinery action:
 * Requires operational powered `biofuel_refinery`.
 * Spends 12 Wood (default) or 10 Raw Food -> produces 8 Chemfuel.
 */
export function craftChemfuelAtRefinery(
  state: GameState,
  feedstock: 'wood' | 'raw_food' = 'wood'
): {
  ok: boolean;
  chemfuelProduced: number;
  reason: string;
} {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'biofuel_refinery');
  if (!hasAny) {
    return { ok: false, chemfuelProduced: 0, reason: 'No Biofuel Refinery built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      chemfuelProduced: 0,
      reason: 'Biofuel Refinery is broken down (needs 1 Component to repair).',
    };
  }
  if (isColonyLoadShedActive(state)) {
    return {
      ok: false,
      chemfuelProduced: 0,
      reason: 'Biofuel Refinery paused by Power Switch Load Shedding.',
    };
  }
  if (!getColonyPower(state).powered) {
    return { ok: false, chemfuelProduced: 0, reason: 'Biofuel Refinery requires grid power.' };
  }

  const mode: 'wood' | 'raw_food' = feedstock === 'raw_food' ? 'raw_food' : 'wood';
  const needed = mode === 'raw_food' ? 10 : 12;
  const avail = state.resources[mode] ?? 0;
  if (avail < needed) {
    return {
      ok: false,
      chemfuelProduced: 0,
      reason:
        mode === 'raw_food'
          ? 'Need at least 10 Raw Food to refine Chemfuel.'
          : 'Need at least 12 Wood to refine Chemfuel.',
    };
  }

  state.resources[mode] = Math.max(0, avail - needed);
  if (mode === 'raw_food') {
    settleKitchen(state, needed, 0);
  }
  state.resources.chemfuel = (state.resources.chemfuel ?? 0) + 8;
  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+8 Chemfuel', '#f59e0b');
  sound.play('build');
  return {
    ok: true,
    chemfuelProduced: 8,
    reason: `Refined 8 Chemfuel from ${needed} ${mode === 'raw_food' ? 'Raw Food' : 'Wood'}.`,
  };
}

/**
 * Paid atomic Fabrication Bench action:
 * Requires operational powered `fabrication_bench` and `steel >= 10`.
 * Deducts 10 Steel -> produces 1 Component (10 * steelBuyPrice > componentSellPrice,
 * strictly preventing any buy-steel -> fabricate -> sell-component Silver arbitrage).
 */
export function fabricateComponentAtBench(state: GameState): {
  ok: boolean;
  componentsProduced: number;
  reason: string;
} {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'fabrication_bench');
  if (!hasAny) {
    return { ok: false, componentsProduced: 0, reason: 'No Fabrication Bench built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      componentsProduced: 0,
      reason: 'Fabrication Bench is broken down (needs 1 Component to repair).',
    };
  }
  if (isColonyLoadShedActive(state)) {
    return {
      ok: false,
      componentsProduced: 0,
      reason: 'Fabrication Bench paused by Power Switch Load Shedding.',
    };
  }
  if (!getColonyPower(state).powered) {
    return { ok: false, componentsProduced: 0, reason: 'Fabrication Bench requires grid power.' };
  }
  const steelAvail = state.resources.steel ?? 0;
  if (steelAvail < 10) {
    return {
      ok: false,
      componentsProduced: 0,
      reason: 'Need at least 10 Steel to fabricate 1 Component.',
    };
  }

  state.resources.steel = Math.max(0, steelAvail - 10);
  state.resources.component = (state.resources.component ?? 0) + 1;
  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+1 Component (-10 Steel)', '#38bdf8');
  sound.play('build');
  return {
    ok: true,
    componentsProduced: 1,
    reason: 'Fabricated 1 Component from 10 Steel.',
  };
}

export const SMELTER_SLAG_COOLDOWN_SEC = 25;
export const DEEP_DRILL_MANUAL_COOLDOWN_SEC = 45;
export const DRUG_LAB_COOLDOWN_SEC = 30;
export const ART_BENCH_COOLDOWN_SEC = 40;
export const MAX_COUNTING_DEEP_DRILLS = 3;
export const DEEP_DRILL_STEEL_PER_DAY = 8;
export const DEEP_DRILL_STONE_PER_DAY = 6;
export const MAX_COLONY_SCULPTURES = 12;
export const MAX_SCULPTURE_BEAUTY_BONUS = 12;

const FRONTIER_SCULPTURE_TITLES: readonly string[] = [
  'Frontier Dawn',
  'Drift-7 Spire',
  'Starfarer Relief',
  'Basalt Sentinel',
  'Hearthside Echo',
  'Ironwood Arch',
  'Aurora Monolith',
  'Colony Crest',
  'Pioneer Bust',
  'Solar Compass',
  'Ridgeway Totem',
  'Granite Vigil',
  'Orbit Carving',
  'Harvest Pillar',
  'Canyon Lantern',
  'Settler Emblem',
];

/**
 * Paid atomic Electric Smelter slag-smelting action:
 * Requires operational powered non-broken `electric_smelter`, off 25s cooldown
 * (accelerated by nearby Tool Cabinets +12%/+24%), and `stone >= 14 && wood >= 4`.
 * Deducts 14 Stone + 4 Wood -> adds +8 Steel (strict zero craft-sell arbitrage).
 */
export function smeltSlagAtSmelter(state: GameState): {
  ok: boolean;
  steelGained: number;
  reason: string;
} {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'electric_smelter', true);
  if (!hasAny) {
    return { ok: false, steelGained: 0, reason: 'No Electric Smelter built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      steelGained: 0,
      reason: 'Electric Smelter is broken down (needs 1 Component to repair).',
    };
  }
  if (isColonyLoadShedActive(state)) {
    return {
      ok: false,
      steelGained: 0,
      reason: 'Electric Smelter paused by Power Switch Load Shedding.',
    };
  }
  if (!getColonyPower(state).powered) {
    return { ok: false, steelGained: 0, reason: 'Electric Smelter requires grid power.' };
  }
  if (
    state.smelterCooldownUntil !== undefined &&
    Number.isFinite(state.smelterCooldownUntil) &&
    state.gameTime < state.smelterCooldownUntil
  ) {
    const remaining = Math.max(1, Math.ceil(state.smelterCooldownUntil - state.gameTime));
    return {
      ok: false,
      steelGained: 0,
      reason: `Electric Smelter cooling down (${remaining}s remaining).`,
    };
  }
  const stoneAvail = state.resources.stone ?? 0;
  const woodAvail = state.resources.wood ?? 0;
  if (stoneAvail < 14 || woodAvail < 4) {
    return {
      ok: false,
      steelGained: 0,
      reason: 'Need 14 Stone and 4 Wood to smelt slag into Steel.',
    };
  }

  state.resources.stone = Math.max(0, stoneAvail - 14);
  state.resources.wood = Math.max(0, woodAvail - 4);
  state.resources.steel = (state.resources.steel ?? 0) + 8;

  const link = getWorkshopLinkBonus(state, tile.x, tile.y);
  const cooldownSec = Number((SMELTER_SLAG_COOLDOWN_SEC / link.workSpeedMultiplier).toFixed(2));
  state.smelterCooldownUntil = state.gameTime + cooldownSec;

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+8 Steel (Slag)', '#ea580c');
  sound.play('build');
  return {
    ok: true,
    steelGained: 8,
    reason: 'Smelted 14 Stone and 4 Wood into +8 Steel.',
  };
}

/**
 * Pure deterministic Steel yield for smelting 1 unequipped surplus weapon at an Electric Smelter.
 * Grants slightly more Steel than bench salvage (`salvageSteel + 2`) while staying strictly below
 * weapon craft/buy value so ZERO craft-smelt or buy-smelt arbitrage exists.
 */
export function getSmelterWeaponSteelYield(weaponId: WeaponId): number {
  if (!weaponId || weaponId === 'fists') return 0;
  const def = WEAPONS[weaponId];
  const cost = def?.craftCost;
  if (!def || !cost) return 0;
  const baseSteel = Number.isFinite(cost.steel) && (cost.steel ?? 0) > 0 ? cost.steel! : 0;
  const baseWood = Number.isFinite(cost.wood) && (cost.wood ?? 0) > 0 ? cost.wood! : 0;
  if (baseSteel > 0) {
    const benchSteel = Math.min(baseSteel - 1, Math.max(1, Math.floor(baseSteel * 0.45)));
    return Math.min(baseSteel - 1, benchSteel + 2);
  }
  if (baseWood > 0) {
    // Wooden weapons yield minor metal fittings strictly below 35% of base wood value
    const maxFromWood = Math.max(
      1,
      Math.floor((baseWood * BASE_UNIT_PRICES.wood * 0.35) / BASE_UNIT_PRICES.steel)
    );
    return Math.min(2, maxFromWood);
  }
  return 0;
}

/**
 * Paid atomic Electric Smelter weapon-smelting action:
 * Requires operational powered non-broken `electric_smelter` and at least 1 unequipped
 * surplus copy of `weaponId` in `state.weaponStash` (never smelts `fists` or equipped weapons).
 */
export function smeltSurplusWeaponAtSmelter(
  state: GameState,
  weaponId: WeaponId
): {
  ok: boolean;
  steelGained: number;
  weaponId: WeaponId;
  remainingStock: number;
  reason: string;
} {
  if (!weaponId || weaponId === 'fists') {
    return {
      ok: false,
      steelGained: 0,
      weaponId: weaponId ?? 'fists',
      remainingStock: 0,
      reason: 'Cannot smelt fists.',
    };
  }
  const def = WEAPONS[weaponId];
  const steelYield = getSmelterWeaponSteelYield(weaponId);
  const currentAvail = state.weaponStash?.[weaponId] ?? 0;
  const safeAvail = Number.isSafeInteger(currentAvail) && currentAvail > 0 ? currentAvail : 0;
  if (!def || steelYield <= 0) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: safeAvail,
      reason: 'Weapon cannot be smelted.',
    };
  }
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'electric_smelter', true);
  if (!hasAny) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: safeAvail,
      reason: 'No Electric Smelter built.',
    };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: safeAvail,
      reason: 'Electric Smelter is broken down (needs 1 Component to repair).',
    };
  }
  if (isColonyLoadShedActive(state)) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: safeAvail,
      reason: 'Electric Smelter paused by Power Switch Load Shedding.',
    };
  }
  if (!getColonyPower(state).powered) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: safeAvail,
      reason: 'Electric Smelter requires grid power.',
    };
  }
  if (safeAvail < 1) {
    return {
      ok: false,
      steelGained: 0,
      weaponId,
      remainingStock: 0,
      reason: `No unequipped surplus ${def.name} in armory stock.`,
    };
  }

  const remainingStock = safeAvail - 1;
  state.weaponStash![weaponId] = remainingStock;
  state.resources.steel = (state.resources.steel ?? 0) + steelYield;

  if (Array.isArray(state.weaponOrders?.fits)) {
    const unheld = state.weaponOrders.fits
      .filter((f) => f.weapon === weaponId && f.holder === undefined)
      .sort((a, b) => a.points - b.points || a.id - b.id);
    if (unheld.length > remainingStock) {
      const dropIdx = state.weaponOrders.fits.indexOf(unheld[0]);
      if (dropIdx >= 0) state.weaponOrders.fits.splice(dropIdx, 1);
    }
  }

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, `Smelted ${def.name} (+${steelYield} Steel)`, '#f59e0b');
  sound.play('build');
  return {
    ok: true,
    steelGained: steelYield,
    weaponId,
    remainingStock,
    reason: `Smelted 1 surplus ${def.name} into +${steelYield} Steel.`,
  };
}

/**
 * Pure read-only daily Steel & Stone output from operational powered non-broken Deep Drills.
 * Capped at max 3 counting drills (up to 24 Steel + 18 Stone per game day).
 */
export function getDeepDrillYieldPerDay(state: GameState): {
  steelPerDay: number;
  stonePerDay: number;
  activeCount: number;
} {
  if (isColonyLoadShedActive(state) || !getColonyPower(state).powered) {
    return { steelPerDay: 0, stonePerDay: 0, activeCount: 0 };
  }
  const drills = getColonyIndex(state).structureTiles.deep_drill ?? [];
  let operational = 0;
  for (let i = 0; i < drills.length; i++) {
    const t = drills[i];
    if (!t.structure || t.structure.hp <= 0 || t.structure.brokenDown) continue;
    if (t.fire || t.designation === 'deconstruct') continue;
    operational += 1;
  }
  const activeCount = Math.min(MAX_COUNTING_DEEP_DRILLS, operational);
  return {
    steelPerDay: activeCount * DEEP_DRILL_STEEL_PER_DAY,
    stonePerDay: activeCount * DEEP_DRILL_STONE_PER_DAY,
    activeCount,
  };
}

/**
 * Deterministic accumulator step for powered non-broken Deep Drills.
 * ZERO simulationRandom() calls! Emits integer Steel & Stone chunks (>= 1) matching
 * exact 8 Steel + 6 Stone per drill per full game day (max 3 counting drills).
 */
export function stepDeepDrills(state: GameState, dt: number): { steel: number; stone: number } {
  if (!Number.isFinite(dt) || dt <= 0) return { steel: 0, stone: 0 };
  const { activeCount } = getDeepDrillYieldPerDay(state);
  if (activeCount <= 0) return { steel: 0, stone: 0 };

  const prevRaw = state.deepDrillAccumulator;
  const prevAcc = typeof prevRaw === 'number' && Number.isFinite(prevRaw) && prevRaw >= 0 ? prevRaw : 0;
  const nextAcc = Number((prevAcc + (activeCount * dt) / SECONDS_PER_DAY).toFixed(8));

  const rawSteel =
    Math.floor(nextAcc * DEEP_DRILL_STEEL_PER_DAY + 1e-9) -
    Math.floor(prevAcc * DEEP_DRILL_STEEL_PER_DAY + 1e-9);
  const rawStone =
    Math.floor(nextAcc * DEEP_DRILL_STONE_PER_DAY + 1e-9) -
    Math.floor(prevAcc * DEEP_DRILL_STONE_PER_DAY + 1e-9);

  const wholeDays = Math.floor(nextAcc + 1e-9);
  state.deepDrillAccumulator = Math.max(0, Number((nextAcc - wholeDays).toFixed(8)));

  const steelRoom = Math.max(0, 5000 - Math.floor(state.resources.steel ?? 0));
  const stoneRoom = Math.max(0, 5000 - Math.floor(state.resources.stone ?? 0));
  const steel = Math.min(Math.max(0, rawSteel), steelRoom);
  const stone = Math.min(Math.max(0, rawStone), stoneRoom);

  if (steel > 0) {
    state.resources.steel = (state.resources.steel ?? 0) + steel;
  }
  if (stone > 0) {
    state.resources.stone = (state.resources.stone ?? 0) + stone;
  }
  if (steel > 0 || stone > 0) {
    const drillTile = findOperationalMachineTile(state, 'deep_drill').tile;
    if (drillTile) {
      const parts: string[] = [];
      if (steel > 0) parts.push(`+${steel} Steel`);
      if (stone > 0) parts.push(`+${stone} Stone`);
      addFloatingText(state, drillTile.x + 0.5, drillTile.y + 0.3, `Drill ${parts.join(', ')}`, '#f59e0b');
    }
  }
  return { steel, stone };
}

/**
 * On-demand manual deep-core extraction at an operational powered non-broken Deep Drill.
 * Strictly gated by 45s cooldown (`deepDrillManualCooldownUntil`). Yields +4 Steel, +3 Stone.
 */
export function extractDeepDrillVein(
  state: GameState,
  tx?: number,
  ty?: number
): {
  ok: boolean;
  steelGained: number;
  stoneGained: number;
  reason: string;
} {
  let tile: Tile | null = null;
  if (tx !== undefined && ty !== undefined) {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
      return { ok: false, steelGained: 0, stoneGained: 0, reason: 'Invalid Deep Drill coordinates.' };
    }
    const t = state.tiles[Math.floor(ty)]?.[Math.floor(tx)];
    if (!t?.structure || t.structure.type !== 'deep_drill' || t.structure.hp <= 0 || t.fire || t.designation === 'deconstruct') {
      return { ok: false, steelGained: 0, stoneGained: 0, reason: 'No operational Deep Drill on that tile.' };
    }
    if (t.structure.brokenDown) {
      return {
        ok: false,
        steelGained: 0,
        stoneGained: 0,
        reason: 'Deep Drill is broken down (needs 1 Component to repair).',
      };
    }
    tile = t;
  } else {
    const found = findOperationalMachineTile(state, 'deep_drill');
    if (!found.hasAny) {
      return { ok: false, steelGained: 0, stoneGained: 0, reason: 'No Deep Drill built.' };
    }
    if (!found.tile || found.allBroken) {
      return {
        ok: false,
        steelGained: 0,
        stoneGained: 0,
        reason: 'Deep Drill is broken down (needs 1 Component to repair).',
      };
    }
    tile = found.tile;
  }

  if (isColonyLoadShedActive(state)) {
    return {
      ok: false,
      steelGained: 0,
      stoneGained: 0,
      reason: 'Deep Drill paused by Power Switch Load Shedding.',
    };
  }
  if (!getColonyPower(state).powered) {
    return { ok: false, steelGained: 0, stoneGained: 0, reason: 'Deep Drill requires grid power.' };
  }
  if (
    state.deepDrillManualCooldownUntil !== undefined &&
    Number.isFinite(state.deepDrillManualCooldownUntil) &&
    state.gameTime < state.deepDrillManualCooldownUntil
  ) {
    const remaining = Math.max(1, Math.ceil(state.deepDrillManualCooldownUntil - state.gameTime));
    return {
      ok: false,
      steelGained: 0,
      stoneGained: 0,
      reason: `Deep Drill core bit cooling (${remaining}s remaining).`,
    };
  }

  state.resources.steel = (state.resources.steel ?? 0) + 4;
  state.resources.stone = (state.resources.stone ?? 0) + 3;
  state.deepDrillManualCooldownUntil = state.gameTime + DEEP_DRILL_MANUAL_COOLDOWN_SEC;

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+4 Steel, +3 Stone', '#f59e0b');
  sound.play('build');
  return {
    ok: true,
    steelGained: 4,
    stoneGained: 3,
    reason: 'Extracted deep ore vein (+4 Steel, +3 Stone).',
  };
}

/**
 * Paid atomic Drug Lab medicine-synthesis action:
 * Non-electric (0W) — requires operational `drug_lab`, off 30s cooldown (accelerated by
 * nearby Tool Cabinets +12%/+24%), and `raw_food >= 12 && wood >= 12 && silver >= 10`.
 * Deducts inputs -> adds +2 Medicine (strict zero craft-sell arbitrage).
 */
export function synthesizeMedicineAtDrugLab(state: GameState): {
  ok: boolean;
  medicineProduced: number;
  reason: string;
} {
  const { tile, hasAny } = findOperationalMachineTile(state, 'drug_lab', true);
  if (!hasAny || !tile) {
    return { ok: false, medicineProduced: 0, reason: 'No Drug Lab built.' };
  }
  if (
    state.drugLabCooldownUntil !== undefined &&
    Number.isFinite(state.drugLabCooldownUntil) &&
    state.gameTime < state.drugLabCooldownUntil
  ) {
    const remaining = Math.max(1, Math.ceil(state.drugLabCooldownUntil - state.gameTime));
    return {
      ok: false,
      medicineProduced: 0,
      reason: `Drug Lab batch synthesizing (${remaining}s remaining).`,
    };
  }
  const rawAvail = state.resources.raw_food ?? 0;
  const woodAvail = state.resources.wood ?? 0;
  const silverAvail = state.resources.silver ?? 0;
  if (rawAvail < 12 || woodAvail < 12 || silverAvail < 10) {
    return {
      ok: false,
      medicineProduced: 0,
      reason: 'Need 12 Raw Food, 12 Wood, and 10 Silver to synthesize Medicine.',
    };
  }

  state.resources.raw_food = Math.max(0, rawAvail - 12);
  state.resources.wood = Math.max(0, woodAvail - 12);
  state.resources.silver = Math.max(0, silverAvail - 10);
  settleKitchen(state, 12, 0);
  state.resources.medicine = (state.resources.medicine ?? 0) + 2;

  const link = getWorkshopLinkBonus(state, tile.x, tile.y);
  const cooldownSec = Number((DRUG_LAB_COOLDOWN_SEC / link.workSpeedMultiplier).toFixed(2));
  state.drugLabCooldownUntil = state.gameTime + cooldownSec;

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+2 Medicine', '#10b981');
  sound.play('build');
  return {
    ok: true,
    medicineProduced: 2,
    reason: 'Synthesized +2 Medicine from 12 Raw Food, 12 Wood, and 10 Silver.',
  };
}

/**
 * Pure read-only colony morale beauty bonus from displayed Frontier Sculptures.
 * Sums sculpture beauties capped at +12; safe on legacy saves with undefined `sculptures`.
 */
export function getColonySculptureBeautyBonus(state: GameState): number {
  const list = state.sculptures;
  if (!Array.isArray(list) || list.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i]?.beauty;
    if (typeof b === 'number' && Number.isFinite(b) && b > 0) {
      total += b;
    }
  }
  return Math.min(MAX_SCULPTURE_BEAUTY_BONUS, Math.round(total));
}

/**
 * Paid atomic Art Bench sculpting action:
 * Non-electric (0W) — requires operational `art_bench`, off 40s cooldown (accelerated by
 * nearby Tool Cabinets +12%/+24%), `sculptures.length < 12`, and `stone >= 24 && wood >= 16`.
 * Deterministically picks best crafter/artist & quality (ZERO simulationRandom() calls!).
 * Sculpture `silverValue` is strictly <= half of input buy cost (zero arbitrage).
 */
export function sculptArtAtBench(state: GameState): {
  ok: boolean;
  sculpture: FrontierSculpture | null;
  reason: string;
} {
  const { tile, hasAny } = findOperationalMachineTile(state, 'art_bench', true);
  if (!hasAny || !tile) {
    return { ok: false, sculpture: null, reason: 'No Art Bench built.' };
  }
  if (
    state.artBenchCooldownUntil !== undefined &&
    Number.isFinite(state.artBenchCooldownUntil) &&
    state.gameTime < state.artBenchCooldownUntil
  ) {
    const remaining = Math.max(1, Math.ceil(state.artBenchCooldownUntil - state.gameTime));
    return {
      ok: false,
      sculpture: null,
      reason: `Art Bench carving in progress (${remaining}s remaining).`,
    };
  }
  const existing = Array.isArray(state.sculptures) ? state.sculptures : [];
  if (existing.length >= MAX_COLONY_SCULPTURES) {
    return {
      ok: false,
      sculpture: null,
      reason: `Colony gallery full (${MAX_COLONY_SCULPTURES} sculptures max). Sell a sculpture first.`,
    };
  }
  const stoneAvail = state.resources.stone ?? 0;
  const woodAvail = state.resources.wood ?? 0;
  if (stoneAvail < 24 || woodAvail < 16) {
    return {
      ok: false,
      sculpture: null,
      reason: 'Need 24 Stone and 16 Wood to sculpt Frontier Art.',
    };
  }

  // Deterministic artist selection (camp colonists first, fallback to living colony pawns)
  const campColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const pool =
    campColonists.length > 0
      ? campColonists
      : state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const sortedArtists = [...pool].sort(
    (a, b) =>
      (b.skills.construction ?? 0) - (a.skills.construction ?? 0) ||
      (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) ||
      a.id.localeCompare(b.id)
  );
  const artistPawn = sortedArtists[0];
  const artist = artistPawn?.name ?? 'Colony Artisan';

  const link = getWorkshopLinkBonus(state, tile.x, tile.y);
  const baseSkill = artistPawn ? (artistPawn.skills.construction ?? 0) : 4;
  const inspired = Boolean(
    artistPawn && getActiveInspiration(state, artistPawn)?.kind === 'creative_craft'
  );
  const detOffset =
    Math.abs((state.mapSeed ?? 1) + existing.length * 7 + state.day * 3 + tile.x + tile.y) % 3;
  const score = baseSkill + (inspired ? 6 : 0) + link.toolCabinetCount + detOffset;

  let quality: FrontierSculpture['quality'];
  let beauty: number;
  let silverValue: number;
  if (score >= 13) {
    quality = 'masterwork';
    beauty = 6;
    silverValue = 30;
  } else if (score >= 9) {
    quality = 'excellent';
    beauty = 4;
    silverValue = 26;
  } else if (score >= 5) {
    quality = 'good';
    beauty = 3;
    silverValue = 22;
  } else {
    quality = 'normal';
    beauty = 2;
    silverValue = 16;
  }

  let seq = existing.length + 1;
  let id = `sculpt_d${state.day}_${Math.floor(Math.max(0, state.gameTime))}_${seq}`;
  while (existing.some((sc) => sc.id === id)) {
    seq += 1;
    id = `sculpt_d${state.day}_${Math.floor(Math.max(0, state.gameTime))}_${seq}`;
  }
  const titleIdx =
    Math.abs((state.mapSeed ?? 1) + state.day * 5 + seq * 13 + existing.length * 3) %
    FRONTIER_SCULPTURE_TITLES.length;
  const title = FRONTIER_SCULPTURE_TITLES[titleIdx];

  const sculpture: FrontierSculpture = {
    id,
    title,
    artist,
    quality,
    beauty,
    silverValue,
    createdDay: state.day,
  };

  state.resources.stone = Math.max(0, stoneAvail - 24);
  state.resources.wood = Math.max(0, woodAvail - 16);
  if (!Array.isArray(state.sculptures)) state.sculptures = [];
  state.sculptures.push(sculpture);

  const cooldownSec = Number((ART_BENCH_COOLDOWN_SEC / link.workSpeedMultiplier).toFixed(2));
  state.artBenchCooldownUntil = state.gameTime + cooldownSec;

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, `${title} (+${beauty} Beauty)`, '#a78bfa');
  sound.play('build');
  return {
    ok: true,
    sculpture,
    reason: `${artist} carved "${title}" (${quality}, +${beauty} Beauty, ${silverValue} Silver).`,
  };
}

/**
 * Sells a displayed Frontier Sculpture from `state.sculptures` for its bounded Silver value.
 * Strictly zero arbitrage (silverValue <= 30 < half of input buy cost).
 */
export function sellSculptureForSilver(
  state: GameState,
  sculptureId: string
): {
  ok: boolean;
  silverGained: number;
  sculpture: FrontierSculpture | null;
  reason: string;
} {
  if (!sculptureId || !Array.isArray(state.sculptures) || state.sculptures.length === 0) {
    return { ok: false, silverGained: 0, sculpture: null, reason: 'Sculpture not found in colony gallery.' };
  }
  const idx = state.sculptures.findIndex((s) => s.id === sculptureId);
  if (idx < 0) {
    return { ok: false, silverGained: 0, sculpture: null, reason: 'Sculpture not found in colony gallery.' };
  }
  const [removed] = state.sculptures.splice(idx, 1);
  const rawVal = Number.isFinite(removed.silverValue) ? removed.silverValue : 16;
  const silverGained = Math.max(1, Math.min(30, Math.round(rawVal)));
  state.resources.silver = (state.resources.silver ?? 0) + silverGained;
  sound.play('trade');
  return {
    ok: true,
    silverGained,
    sculpture: removed,
    reason: `Sold "${removed.title}" for +${silverGained} Silver.`,
  };
}

// ── WAVE 48: PHYSICAL ALIEN PRODUCTION MACHINES, BIO-ALLOY HEAL & GRID SUMMARY ──

export const BIO_ALLOY_SELF_HEAL_HP_PER_SEC = 3;
export const ZERO_POINT_REACTOR_WATTS = 5000;
const ALIEN_PHYSICAL_COMPACT_MAX_BYTES = 2048;

interface AlienPhysicalCompactWrapper {
  v: number;
  d: number;
  p: Record<string, unknown> | string;
}

type AlienEngineAugmentedState = GameState & {
  livingExpansion?: {
    alienAscension?: unknown;
    [key: string]: unknown;
  };
  wave46AlienAscension?: unknown;
};

function sanitizeAlienPlainText(raw: string, fallback: string, maxLen = 40): string {
  const cleaned = String(raw ?? '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function decodeAlienAscensionStateReadOnly(state: GameState): AlienTechAscensionState {
  const fallbackDay = Math.max(1, Math.floor(state.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(state.mapSeed ?? 4801));
  const aug = state as AlienEngineAugmentedState;
  const raw = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return deserializeAlienTechAscension(raw);
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') {
        return deserializeAlienTechAscension(obj.p);
      }
      if (obj.p && typeof obj.p === 'object') {
        return deserializeAlienTechAscension(JSON.stringify(obj.p));
      }
    }
    if (Array.isArray(obj.sv) && Array.isArray(obj.eq)) {
      return deserializeAlienTechAscension(JSON.stringify(obj));
    }
    if (obj.salvage && typeof obj.salvage === 'object' && Array.isArray(obj.unlockedTechs)) {
      const full = obj as Partial<AlienTechAscensionState>;
      const seed =
        typeof full.seed === 'number' && Number.isFinite(full.seed) ? full.seed >>> 0 : fallbackSeed;
      const day =
        typeof full.day === 'number' && Number.isFinite(full.day)
          ? Math.max(1, Math.floor(full.day))
          : fallbackDay;
      const clone = createAlienTechAscensionState(seed, day);
      for (const sid of ALIEN_SALVAGE_IDS) {
        clone.salvage[sid] = Math.max(0, Math.floor(Number(full.salvage?.[sid]) || 0));
      }
      const seen = new Set<AlienBlueprintId>();
      for (const id of full.unlockedTechs ?? []) {
        if (id in ALIEN_BLUEPRINT_CATALOG && !seen.has(id)) {
          seen.add(id);
          clone.unlockedTechs.push(id);
        }
      }
      if (full.activeDecoding && full.activeDecoding.blueprintId in ALIEN_BLUEPRINT_CATALOG) {
        clone.activeDecoding = {
          blueprintId: full.activeDecoding.blueprintId,
          startedDay: Math.max(1, Math.floor(full.activeDecoding.startedDay || day)),
          durationDays: Math.max(1, Math.floor(full.activeDecoding.durationDays || 2)),
          progressDays: Math.max(0, Number(full.activeDecoding.progressDays) || 0),
          scientistName: sanitizeAlienPlainText(full.activeDecoding.scientistName, 'Lead Scientist', 24),
          eurekaCount: Math.max(0, Math.floor(full.activeDecoding.eurekaCount || 0)),
          glitchCount: Math.max(0, Math.floor(full.activeDecoding.glitchCount || 0)),
        };
      }
      for (const eqId of ALIEN_EQUIPMENT_IDS) {
        clone.craftedEquipment[eqId] = Math.max(0, Math.floor(Number(full.craftedEquipment?.[eqId]) || 0));
      }
      if (Array.isArray(full.androids)) {
        clone.androids = full.androids.slice(0, MAX_ANDROIDS).map((a) => ({
          colonistId: String(a.colonistId ?? 'col'),
          colonistName: sanitizeAlienPlainText(a.colonistName, 'Colonist', 24),
          ascendedDay: Math.max(1, Math.floor(a.ascendedDay || day)),
          bleedingImmunity: true,
          minSafeTempC: -70,
          maxSafeTempC: 80,
          workEfficiencyBonusPct: 28,
          combatEfficiencyBonusPct: 28,
          immuneToInfection: true,
          ideoligionStance: a.ideoligionStance ?? 'pragmatic',
          moraleImpact: Math.floor(Number(a.moraleImpact) || 0),
        }));
      }
      for (const trId of ALIEN_TRANSPORT_IDS) {
        clone.builtTransports[trId] = Math.max(0, Math.floor(Number(full.builtTransports?.[trId]) || 0));
      }
      for (const cvId of ALIEN_CIVIC_IDS) {
        clone.builtCivics[cvId] = Math.max(0, Math.floor(Number(full.builtCivics?.[cvId]) || 0));
      }
      if (Array.isArray(full.provenance)) {
        clone.provenance = full.provenance.map((p) => ({
          raidDay: Math.max(1, Math.floor(p.raidDay || day)),
          sourceFaction: sanitizeAlienPlainText(p.sourceFaction, 'Rival Stronghold', 32),
          artifacts: Array.isArray(p.artifacts)
            ? p.artifacts.filter((sid): sid is AlienSalvageId => sid in ALIEN_SALVAGE_CATALOG)
            : [],
          chronicleLine: sanitizeAlienPlainText(p.chronicleLine, '', 120),
        }));
      }
      if (Array.isArray(full.chronicle)) {
        clone.chronicle = full.chronicle.map((c) => ({
          day: Math.max(1, Math.floor(c.day || day)),
          kind: c.kind ?? 'discovery',
          text: sanitizeAlienPlainText(c.text, '', 120),
        }));
      }
      clone.totalRaidsDiscovered = Math.max(0, Math.floor(Number(full.totalRaidsDiscovered) || 0));
      clone.dryRaidStreak = Math.max(0, Math.floor(Number(full.dryRaidStreak) || 0));
      clone.totalEurekas = Math.max(0, Math.floor(Number(full.totalEurekas) || 0));
      clone.totalGlitches = Math.max(0, Math.floor(Number(full.totalGlitches) || 0));
      return clone;
    }
  }
  return createAlienTechAscensionState(fallbackSeed, fallbackDay);
}

function persistAlienAscensionStateCompact(
  state: GameState,
  nextSt: AlienTechAscensionState
): void {
  const trimmed: AlienTechAscensionState = {
    ...nextSt,
    provenance: nextSt.provenance.slice(-4).map((p) => ({
      ...p,
      sourceFaction: sanitizeAlienPlainText(p.sourceFaction, 'Rival Stronghold', 20),
      chronicleLine: sanitizeAlienPlainText(p.chronicleLine, '', 80),
    })),
    chronicle: nextSt.chronicle.slice(-4).map((c) => ({
      ...c,
      text: sanitizeAlienPlainText(c.text, '', 80),
    })),
  };
  const payloadObj = JSON.parse(serializeAlienTechAscension(trimmed)) as Record<string, unknown>;
  const wrapped: AlienPhysicalCompactWrapper = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(nextSt.day)),
    p: payloadObj,
  };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > ALIEN_PHYSICAL_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > ALIEN_PHYSICAL_COMPACT_MAX_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > ALIEN_PHYSICAL_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pr)) {
    while (bytes > ALIEN_PHYSICAL_COMPACT_MAX_BYTES && payloadObj.pr.length > 0) {
      payloadObj.pr.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  const aug = state as AlienEngineAugmentedState;
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.alienAscension = wrapped;
  aug.wave46AlienAscension = wrapped;
}

/**
 * Deterministic Bio-Alloy Citadel Wall self-healing tick (+3 HP/sec when not on fire
 * and hp < maxHp). Strictly 0-cost no-op when no bio_alloy_wall exists on the map.
 */
export function stepBioAlloyWallSelfHeal(state: GameState, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  if (!Array.isArray(state.tiles) || state.tiles.length === 0) return 0;
  const idx = getColonyIndex(state);
  const walls = idx.structureTiles.bio_alloy_wall;
  if (!walls || walls.length === 0) return 0;

  let healedCount = 0;
  let dirty = false;
  const healAmount = BIO_ALLOY_SELF_HEAL_HP_PER_SEC * dt;
  for (let i = 0; i < walls.length; i++) {
    const t = walls[i];
    const st = t.structure;
    if (!st || st.type !== 'bio_alloy_wall' || st.hp <= 0 || st.hp >= st.maxHp) continue;
    if ((t.fire ?? 0) > 0 || t.designation === 'deconstruct') continue;
    const wasDamaged = st.hp < st.maxHp * 0.96;
    const nextHp = Math.min(st.maxHp, Math.round((st.hp + healAmount) * 10000) / 10000);
    if (nextHp > st.hp) {
      st.hp = nextHp;
      healedCount += 1;
      if (wasDamaged && st.hp >= st.maxHp * 0.96) {
        dirty = true;
      }
    }
  }
  if (dirty) markGridDirty(state);
  return healedCount;
}

export interface SynthKitchenBatchResult {
  ok: boolean;
  mealsProduced: number;
  rawFoodSpent: number;
  reason: string;
}

/**
 * Paid atomic Molecular Synth-Kitchen action:
 * Requires an operational powered `synth_kitchen` and `raw_food >= 10`.
 * Deducts 10 Raw Food -> produces +14 high-nutrition Meals (higher yield than
 * standard stoves, strictly zero free food and zero trade arbitrage).
 */
export function runSynthKitchenBatch(state: GameState): SynthKitchenBatchResult {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'synth_kitchen');
  if (!hasAny) {
    return { ok: false, mealsProduced: 0, rawFoodSpent: 0, reason: 'No Molecular Synth-Kitchen built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      mealsProduced: 0,
      rawFoodSpent: 0,
      reason: 'Molecular Synth-Kitchen is broken down (needs 1 Component to repair).',
    };
  }
  if (state.weather?.type === 'solar_flare' || !getColonyPower(state).powered) {
    return {
      ok: false,
      mealsProduced: 0,
      rawFoodSpent: 0,
      reason: 'Molecular Synth-Kitchen requires grid power (260W).',
    };
  }
  const rawAvail = state.resources.raw_food ?? 0;
  if (rawAvail < 10) {
    return {
      ok: false,
      mealsProduced: 0,
      rawFoodSpent: 0,
      reason: 'Need at least 10 Raw Food to synthesize 14 Meals.',
    };
  }

  state.resources.raw_food = Math.max(0, rawAvail - 10);
  settleKitchen(state, 10, 0);
  state.resources.meal = (state.resources.meal ?? 0) + 14;
  state.stats.mealsCooked += 14;
  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, '+14 Synth Meals (-10 Raw)', '#14b8a6');
  sound.play('build');
  return {
    ok: true,
    mealsProduced: 14,
    rawFoodSpent: 10,
    reason: 'Synthesized 14 high-nutrition Meals from 10 Raw Food.',
  };
}

export interface XenoForgeCraftResult {
  ok: boolean;
  itemId: AlienEquipmentId;
  itemName: string;
  craftedCount: number;
  reason: string;
  missingMaterials?: MaterialCost;
  missingSalvage?: SalvageCost;
}

/**
 * Paid atomic Xeno-Forge Foundry crafting action:
 * Requires an operational powered `xeno_forge`, decoded blueprint, and full real
 * Alien Salvage + Steel/Silver/Component costs via `craftAlienEquipment`.
 * Strictly zero freebies and zero craft-sell arbitrage.
 */
export function runXenoForgeCraft(
  state: GameState,
  itemId: AlienEquipmentId
): XenoForgeCraftResult {
  const def = ALIEN_BLUEPRINT_CATALOG[itemId];
  const itemName = def?.name ?? 'Alien Equipment';
  if (!def || def.domain !== 'weapons_armor') {
    return {
      ok: false,
      itemId,
      itemName,
      craftedCount: 0,
      reason: 'Unknown alien equipment blueprint requested.',
    };
  }

  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'xeno_forge');
  if (!hasAny) {
    return { ok: false, itemId, itemName, craftedCount: 0, reason: 'No Xeno-Forge Foundry built.' };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      itemId,
      itemName,
      craftedCount: 0,
      reason: 'Xeno-Forge Foundry is broken down (needs 1 Component to repair).',
    };
  }
  if (state.weather?.type === 'solar_flare' || !getColonyPower(state).powered) {
    return {
      ok: false,
      itemId,
      itemName,
      craftedCount: 0,
      reason: 'Xeno-Forge Foundry requires grid power (420W).',
    };
  }

  const alien = decodeAlienAscensionStateReadOnly(state);
  const materials: ColonyMaterialPool = {
    steel: Math.max(0, Math.floor(state.resources.steel ?? 0)),
    silver: Math.max(0, Math.floor(state.resources.silver ?? 0)),
    component: Math.max(0, Math.floor(state.resources.component ?? 0)),
  };

  const living = (state.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const crafter = [...living].sort(
    (a, b) =>
      (b.skills.construction ?? 0) - (a.skills.construction ?? 0) ||
      (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) ||
      a.id.localeCompare(b.id)
  )[0];

  const res = craftAlienEquipment(alien, itemId, {
    day: Math.max(1, Math.floor(state.day ?? 1)),
    materials,
    builderName: crafter?.name ?? 'Master Armorer',
  });
  if (!res.ok) {
    return {
      ok: false,
      itemId,
      itemName,
      craftedCount: alien.craftedEquipment[itemId] ?? 0,
      reason: res.reason,
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
    };
  }

  state.resources.steel = Math.max(0, Math.floor(materials.steel));
  state.resources.silver = Math.max(0, Math.floor(materials.silver));
  state.resources.component = Math.max(0, Math.floor(materials.component));
  persistAlienAscensionStateCompact(state, alien);

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, `Forged ${itemName}!`, '#a855f7');
  sound.play('build');
  return {
    ok: true,
    itemId,
    itemName,
    craftedCount: alien.craftedEquipment[itemId],
    reason: res.reason,
  };
}

export interface AndroidCradleAscensionResult {
  ok: boolean;
  colonistId: string;
  colonistName: string;
  android: AscendedXenoAndroid | null;
  ideoligionReaction: AndroidIdeoligionReaction | null;
  reason: string;
  missingMaterials?: MaterialCost;
  missingSalvage?: SalvageCost;
}

/**
 * Paid atomic Android Ascension Cradle action:
 * Requires an operational powered `android_cradle`, decoded `xeno_android_chassis`,
 * an eligible living adult colonist, and full real Alien Salvage + Steel/Silver/Component
 * costs via `ascendColonistToAndroid`. Strictly zero freebies.
 */
export function runAndroidCradleAscension(
  state: GameState,
  colonistId: string
): AndroidCradleAscensionResult {
  const { tile, hasAny, allBroken } = findOperationalMachineTile(state, 'android_cradle');
  if (!hasAny) {
    return {
      ok: false,
      colonistId,
      colonistName: 'Colonist',
      android: null,
      ideoligionReaction: null,
      reason: 'No Android Ascension Cradle built.',
    };
  }
  if (!tile || allBroken) {
    return {
      ok: false,
      colonistId,
      colonistName: 'Colonist',
      android: null,
      ideoligionReaction: null,
      reason: 'Android Ascension Cradle is broken down (needs 1 Component to repair).',
    };
  }
  if (state.weather?.type === 'solar_flare' || !getColonyPower(state).powered) {
    return {
      ok: false,
      colonistId,
      colonistName: 'Colonist',
      android: null,
      ideoligionReaction: null,
      reason: 'Android Ascension Cradle requires grid power (480W).',
    };
  }

  const pawn = (state.pawns ?? []).find(
    (p) => p.id === colonistId && p.faction === 'colony' && !p.dead
  );
  if (!pawn) {
    return {
      ok: false,
      colonistId,
      colonistName: 'Colonist',
      android: null,
      ideoligionReaction: null,
      reason: 'Select a living colony member for Xeno-Android ascension.',
    };
  }
  if (pawn.isYouth) {
    return {
      ok: false,
      colonistId: pawn.id,
      colonistName: pawn.name,
      android: null,
      ideoligionReaction: null,
      reason: 'Only adult colonists may undergo Xeno-Android Body Ascension.',
    };
  }

  const alien = decodeAlienAscensionStateReadOnly(state);
  const materials: ColonyMaterialPool = {
    steel: Math.max(0, Math.floor(state.resources.steel ?? 0)),
    silver: Math.max(0, Math.floor(state.resources.silver ?? 0)),
    component: Math.max(0, Math.floor(state.resources.component ?? 0)),
  };
  const beliefObj = state.beliefs as
    | { creed?: string; ethos?: string; name?: string; tradition?: string }
    | undefined;
  const colonyCreed =
    beliefObj?.creed ?? beliefObj?.ethos ?? beliefObj?.tradition ?? beliefObj?.name ?? 'pragmatic';

  const res = ascendColonistToAndroid(alien, {
    colonistId: pawn.id,
    colonistName: pawn.name,
    day: Math.max(1, Math.floor(state.day ?? 1)),
    hasMedicalOrCyberLab: true,
    materials,
    colonyCreed,
  });
  if (!res.ok) {
    return {
      ok: false,
      colonistId: pawn.id,
      colonistName: pawn.name,
      android: null,
      ideoligionReaction: null,
      reason: res.reason,
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
    };
  }

  state.resources.steel = Math.max(0, Math.floor(materials.steel));
  state.resources.silver = Math.max(0, Math.floor(materials.silver));
  state.resources.component = Math.max(0, Math.floor(materials.component));
  persistAlienAscensionStateCompact(state, alien);

  pawn.bleeding = 0;
  pawn.hasBionic = true;
  if (pawn.illness) {
    pawn.illness = null;
  }
  if (res.ideoligionReaction && res.ideoligionReaction.colonyMoraleDelta !== 0) {
    addThought(
      pawn,
      'xeno_android_ascension',
      'Xeno-Android Ascension',
      Math.max(-8, Math.min(14, res.ideoligionReaction.colonyMoraleDelta)),
      SECONDS_PER_DAY * 2,
      state.gameTime
    );
  }

  addFloatingText(state, tile.x + 0.5, tile.y + 0.3, `${pawn.name} Ascended!`, '#38bdf8');
  sound.play('milestone');
  return {
    ok: true,
    colonistId: pawn.id,
    colonistName: pawn.name,
    android: res.android,
    ideoligionReaction: res.ideoligionReaction,
    reason: res.reason,
  };
}

export interface AlienPhysicalMachineCounts {
  built: number;
  operational: number;
  broken: number;
}

export interface AlienPhysicalGridSummary {
  xenoLab: AlienPhysicalMachineCounts;
  xenoForge: AlienPhysicalMachineCounts;
  androidCradle: AlienPhysicalMachineCounts;
  synthKitchen: AlienPhysicalMachineCounts;
  zeroPointGen: AlienPhysicalMachineCounts;
  bioAlloyWall: AlienPhysicalMachineCounts;
  dreamDome: AlienPhysicalMachineCounts;
  gravPad: AlienPhysicalMachineCounts;
  phaseGate: AlienPhysicalMachineCounts;
  schoolDesk: AlienPhysicalMachineCounts;
  totalAlienMachinesBuilt: number;
  totalAlienMachinesOperational: number;
  zeroPointPowerW: number;
  alienElectricDemandW: number;
  bioAlloyWallCount: number;
  schoolDeskCount: number;
  gridPowered: boolean;
  solarFlare: boolean;
}

/**
 * Pure read-only summary counting all built/operational physical Alien machines,
 * Zero-Point Reactor clean output (+5,000W per operational unit), Bio-Alloy Citadel
 * Walls, and Children's School & Play Desks. Strictly zero state mutation.
 */
export function getAlienPhysicalGridSummary(state: GameState): AlienPhysicalGridSummary {
  const countStruct = (st: StructureType): AlienPhysicalMachineCounts => {
    let built = 0;
    let operational = 0;
    let broken = 0;
    const rows = state.tiles;
    if (!Array.isArray(rows)) return { built, operational, broken };
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        const t = row[x];
        const s = t?.structure;
        if (!s || s.type !== st || s.hp <= 0) continue;
        built += 1;
        if (s.brokenDown) {
          broken += 1;
        } else if (!(t.fire && t.fire > 0) && t.designation !== 'deconstruct') {
          operational += 1;
        }
      }
    }
    return { built, operational, broken };
  };

  const xenoLab = countStruct('xeno_lab');
  const xenoForge = countStruct('xeno_forge');
  const androidCradle = countStruct('android_cradle');
  const synthKitchen = countStruct('synth_kitchen');
  const zeroPointGen = countStruct('zero_point_gen');
  const bioAlloyWall = countStruct('bio_alloy_wall');
  const dreamDome = countStruct('dream_dome');
  const gravPad = countStruct('grav_pad');
  const phaseGate = countStruct('phase_gate');
  const schoolDesk = countStruct('school_desk');

  const solarFlare = state.weather?.type === 'solar_flare';
  const gridPowered = !solarFlare && getColonyPower(state).powered;
  const zeroPointPowerW = solarFlare ? 0 : zeroPointGen.operational * ZERO_POINT_REACTOR_WATTS;
  const alienElectricDemandW =
    xenoLab.operational * 300 +
    xenoForge.operational * 420 +
    androidCradle.operational * 480 +
    synthKitchen.operational * 260 +
    dreamDome.operational * 320 +
    gravPad.operational * 250 +
    phaseGate.operational * 400;

  const totalAlienMachinesBuilt =
    xenoLab.built +
    xenoForge.built +
    androidCradle.built +
    synthKitchen.built +
    zeroPointGen.built +
    dreamDome.built +
    gravPad.built +
    phaseGate.built;

  const totalAlienMachinesOperational =
    xenoLab.operational +
    xenoForge.operational +
    androidCradle.operational +
    synthKitchen.operational +
    zeroPointGen.operational +
    dreamDome.operational +
    gravPad.operational +
    phaseGate.operational;

  return {
    xenoLab,
    xenoForge,
    androidCradle,
    synthKitchen,
    zeroPointGen,
    bioAlloyWall,
    dreamDome,
    gravPad,
    phaseGate,
    schoolDesk,
    totalAlienMachinesBuilt,
    totalAlienMachinesOperational,
    zeroPointPowerW,
    alienElectricDemandW,
    bioAlloyWallCount: bioAlloyWall.built,
    schoolDeskCount: schoolDesk.built,
    gridPowered,
    solarFlare,
  };
}

export function getAmbientTemperature(state: Pick<GameState, 'biome' | 'season' | 'hour' | 'weather'>): number {
  const base = state.biome === 'desert' ? 31 : state.biome === 'tundra' ? -5 : 19;
  const seasonDelta =
    state.season === 'summer'
      ? 9
      : state.season === 'winter'
        ? -14
        : state.season === 'autumn'
          ? -3
          : 0;
  const diurnal = Math.sin(((state.hour - 8) / 24) * Math.PI * 2) * (state.biome === 'desert' ? 9 : 6);
  let weatherDelta = 0;
  const weatherKind = String(state.weather?.type ?? 'clear');
  if (weatherKind === 'heatwave' || weatherKind === 'heat_wave') weatherDelta = 14;
  else if (weatherKind === 'cold_snap') weatherDelta = -16;
  else if (weatherKind === 'storm') weatherDelta = -5;
  else if (weatherKind === 'rain') weatherDelta = -3;
  return Math.round(base + seasonDelta + diurnal + weatherDelta);
}

interface CachedRoomThermalSnapshot {
  bucket: number;
  gridVersion: number;
  ambientTemp: number;
  powered: boolean;
  openDoorSig: string;
  map: Map<number, RoomThermalState>;
}

const roomThermalCache = new WeakMap<GameState, CachedRoomThermalSnapshot>();

function computeOpenDoorSignature(state: GameState): string {
  let sig = '';
  const w = state.width;
  const h = state.height;
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.dead || !isAtCamp(p)) continue;
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
    if (state.tiles[ty]?.[tx]?.structure?.type === 'door') {
      sig += `${tx},${ty};`;
    }
  }
  return sig;
}

export function getCachedRoomThermalMap(state: GameState): Map<number, RoomThermalState> {
  const idx = getColonyIndex(state);
  if (idx.rooms.size === 0) {
    return new Map<number, RoomThermalState>();
  }
  const bucket = Math.floor(state.gameTime);
  const gridVersion = state.gridVersion ?? 0;
  const ambientTemp = getAmbientTemperature(state);
  const powered = getColonyPower(state).powered;
  const openDoorSig = computeOpenDoorSignature(state);

  const cached = roomThermalCache.get(state);
  if (
    cached &&
    cached.bucket === bucket &&
    cached.gridVersion === gridVersion &&
    cached.ambientTemp === ambientTemp &&
    cached.powered === powered &&
    cached.openDoorSig === openDoorSig
  ) {
    return cached.map;
  }

  const map = computeRoomTemperatures(state);
  if ((idx.structureCounts.bio_alloy_wall ?? 0) > 0) {
    for (const [rid, thermal] of map) {
      const info = idx.rooms.get(rid);
      if (info && typeof info.insulation === 'number' && info.insulation > thermal.insulation) {
        thermal.insulation = info.insulation;
      }
    }
  }
  roomThermalCache.set(state, {
    bucket,
    gridVersion,
    ambientTemp,
    powered,
    openDoorSig,
    map,
  });
  return map;
}

export function getLiveRoomTemperatureAt(
  state: GameState,
  x: number,
  y: number
): RoomThermalState & { enclosed: boolean } {
  const ambientTemp = getAmbientTemperature(state);
  const tx = Math.max(0, Math.min(state.width - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(state.height - 1, Math.floor(y)));
  const idx = getColonyIndex(state);
  const roomId = idx.roomGrid[ty * idx.width + tx] ?? 0;
  if (roomId <= 0) {
    const comfort: RoomThermalState['thermalComfort'] =
      ambientTemp <= 2
        ? 'freezing'
        : ambientTemp < 14
          ? 'chilly'
          : ambientTemp <= 26
            ? 'comfortable'
            : ambientTemp <= 33
              ? 'warm'
              : 'hot';
    return {
      roomId: 0,
      enclosed: false,
      ambientTemp,
      roomTemp: ambientTemp,
      insulation: 0,
      doorCount: 0,
      openDoorCount: 0,
      adjacentRoomIds: [],
      heatGainC: 0,
      coolingGainC: 0,
      doorExchangeDeltaC: 0,
      thermalComfort: comfort,
    };
  }
  const thermalMap = getCachedRoomThermalMap(state);
  const thermal = thermalMap.get(roomId);
  if (thermal) {
    return { ...thermal, enclosed: true };
  }
  return {
    roomId,
    enclosed: true,
    ambientTemp,
    roomTemp: ambientTemp,
    insulation: idx.rooms.get(roomId)?.insulation ?? 0.7,
    doorCount: 0,
    openDoorCount: 0,
    adjacentRoomIds: [],
    heatGainC: 0,
    coolingGainC: 0,
    doorExchangeDeltaC: 0,
    thermalComfort: ambientTemp <= 2 ? 'freezing' : ambientTemp < 14 ? 'chilly' : 'comfortable',
  };
}

export interface RoomWorkModifiers {
  roomId: number;
  enclosed: boolean;
  roomKind: RoomKind | 'outdoors';
  matchedRole: boolean;
  cleanliness: number;
  hasLight: boolean;
  cramped: boolean;
  speedMultiplier: number;
  qualityShift: number;
  qualityBonus: number;
  foodPoisonRiskDelta: number;
  summary: string;
}

const ROOM_SYNERGY_STATIONS = new Set<StructureType>([
  'forge',
  'mill',
  'sewing_table',
  'loom',
  'herb_bench',
  'stonecutter',
  'machining_table',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'deep_drill',
  'drug_lab',
  'art_bench',
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'stove',
  'research_bench',
]);

function roomHasDedicatedLight(state: GameState, roomId: number): boolean {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const powered = getColonyPower(state).powered;
  const checkTiles = (tiles: Tile[] | undefined, needsPower: boolean) => {
    if (!tiles?.length) return false;
    if (needsPower && !powered) return false;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (!t.structure || t.structure.hp <= 0 || t.structure.brokenDown || t.fire || t.designation === 'deconstruct') continue;
      if (idx.roomGrid[t.y * w + t.x] === roomId) return true;
    }
    return false;
  };
  return (
    checkTiles(idx.structureTiles.lamp, true) ||
    (isSunLampActiveHour(state) && checkTiles(idx.structureTiles.sun_lamp, true)) ||
    checkTiles(idx.structureTiles.torch, false) ||
    checkTiles(idx.structureTiles.campfire, false) ||
    checkTiles(idx.structureTiles.heater, true)
  );
}

/**
 * Computes measurable work-speed & quality modifiers for crafting, cooking,
 * medical prep, and research stations based on enclosed room role, cleanliness,
 * lighting, and floor space.
 */
export function getStationRoomWorkModifiers(
  state: GameState,
  x: number | undefined,
  y: number | undefined,
  stationType?: StructureType
): RoomWorkModifiers {
  if (x === undefined || y === undefined) {
    return {
      roomId: 0,
      enclosed: false,
      roomKind: 'outdoors',
      matchedRole: false,
      cleanliness: 0.7,
      hasLight: true,
      cramped: false,
      speedMultiplier: 1.0,
      qualityShift: 0,
      qualityBonus: 0,
      foodPoisonRiskDelta: 0,
      summary: 'Standard work rate',
    };
  }
  const tx = Math.max(0, Math.min(state.width - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(state.height - 1, Math.floor(y)));
  const tile = state.tiles[ty]?.[tx];
  const st = stationType ?? tile?.structure?.type;
  const room = getRoomAt(state, tx, ty);

  // Non-synergy stations (e.g. outdoor campfire) stay neutral unless dirty
  if (!st || !ROOM_SYNERGY_STATIONS.has(st)) {
    const filth = Math.max(0, Math.min(1, tile?.filth ?? 0));
    return {
      roomId: room?.id ?? 0,
      enclosed: Boolean(room?.enclosed),
      roomKind: room?.kind ?? 'outdoors',
      matchedRole: false,
      cleanliness: Number((1 - filth).toFixed(2)),
      hasLight: true,
      cramped: false,
      speedMultiplier: 1.0,
      qualityShift: 0,
      qualityBonus: 0,
      foodPoisonRiskDelta: filth >= 0.65 ? 0.15 : 0,
      summary: 'Baseline station work rate',
    };
  }

  if (!room || !room.enclosed) {
    const filth = Math.max(0, Math.min(1, tile?.filth ?? 0));
    const isNight = state.hour < 6 || state.hour >= 20;
    const idx = getColonyIndex(state);
    const nearLight =
      !isNight ||
      idx.heatTiles.some((ht) => Math.hypot(ht.x - tx, ht.y - ty) <= ht.radius) ||
      (getColonyPower(state).powered &&
        (idx.structureTiles.lamp ?? []).some((l) => Math.hypot(l.x - tx, l.y - ty) <= 5));
    const speed = Number(
      Math.max(0.72, 0.85 - (filth >= 0.45 ? 0.06 : 0) - (!nearLight ? 0.07 : 0)).toFixed(2)
    );
    return {
      roomId: 0,
      enclosed: false,
      roomKind: 'outdoors',
      matchedRole: false,
      cleanliness: Number((1 - filth).toFixed(2)),
      hasLight: nearLight,
      cramped: false,
      speedMultiplier: speed,
      qualityShift: -1,
      qualityBonus: -0.12,
      foodPoisonRiskDelta: st === 'stove' && filth >= 0.45 ? 0.16 : 0,
      summary: `Outdoor ${st.replace('_', ' ')} (${Math.round(speed * 100)}% speed)`,
    };
  }

  const mismatchedRoom =
    room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'prison';
  const matchedRole =
    !mismatchedRoom &&
    (st === 'stove'
      ? room.kind === 'kitchen' || room.kind === 'dining'
      : st === 'research_bench'
        ? room.kind === 'lab'
        : st === 'herb_bench' || st === 'drug_lab'
          ? room.kind === 'hospital' || room.kind === 'workshop' || room.kind === 'lab'
          : room.kind === 'workshop' || room.kind === 'storage' || room.kind === 'kitchen');

  const cleanliness = room.cleanliness;
  const hasLight = roomHasDedicatedLight(state, room.id);
  const cramped = room.tileCount <= 4;
  const spacious = room.tileCount >= 9;

  let speed = 1.0;
  let qualityBonus = 0;

  if (matchedRole) {
    speed += 0.10;
    qualityBonus += 0.08;
  } else {
    speed -= 0.12;
    qualityBonus -= 0.08;
  }

  if (cleanliness >= 0.85) {
    speed += 0.08;
    qualityBonus += 0.08;
  } else if (cleanliness < 0.6) {
    speed -= cleanliness < 0.35 ? 0.18 : 0.14;
    qualityBonus -= 0.12;
  }

  if (hasLight) {
    speed += 0.07;
    qualityBonus += 0.06;
  } else {
    speed -= 0.10;
    qualityBonus -= 0.08;
  }

  if (cramped) {
    speed -= 0.08;
    qualityBonus -= 0.05;
  } else if (spacious) {
    speed += 0.03;
    qualityBonus += 0.03;
  }

  const speedMultiplier = Number(Math.max(0.72, Math.min(1.25, speed)).toFixed(2));
  const clampedQuality = Number(Math.max(-0.18, Math.min(0.25, qualityBonus)).toFixed(2));
  const qualityShift = clampedQuality >= 0.14 ? 1 : clampedQuality <= -0.10 ? -1 : 0;
  const foodPoisonRiskDelta =
    st === 'stove' && cleanliness < 0.5 ? Number(((0.5 - cleanliness) * 0.45).toFixed(2)) : 0;

  const notes: string[] = [];
  if (matchedRole) notes.push(`matched ${room.kind}`);
  else notes.push(`mismatched ${room.kind}`);
  if (cleanliness >= 0.85) notes.push('clean');
  else if (cleanliness < 0.6) notes.push('dirty');
  if (hasLight) notes.push('lit');
  else notes.push('unlit');
  if (cramped) notes.push('cramped');

  return {
    roomId: room.id,
    enclosed: true,
    roomKind: room.kind,
    matchedRole,
    cleanliness,
    hasLight,
    cramped,
    speedMultiplier,
    qualityShift,
    qualityBonus: clampedQuality,
    foodPoisonRiskDelta,
    summary: `${Math.round(speedMultiplier * 100)}% speed (${notes.join(', ')})`,
  };
}

export function getShelterStatus(state: GameState): {
  beds: number;
  shelteredBeds: number;
  neededBeds: number;
  enclosedRooms: number;
  roomSummary: Record<string, number>;
  blueprintBeds: number;
  exposedBeds: number;
  exposedBedCoords: Array<{ x: number; y: number }>;
} {
  const idx = getColonyIndex(state);
  const aliveCols = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  const neededBeds = Math.max(1, aliveCols);
  const roomSummary: Record<string, number> = {};
  let enclosedRooms = 0;
  for (const r of idx.rooms.values()) {
    if (r.enclosed) {
      enclosedRooms++;
      roomSummary[r.kind] = (roomSummary[r.kind] ?? 0) + 1;
    }
  }
  return {
    beds: idx.totalBeds,
    shelteredBeds: idx.shelteredBeds,
    neededBeds,
    enclosedRooms,
    roomSummary,
    blueprintBeds: idx.blueprintBeds,
    exposedBeds: idx.exposedBedCoords.length,
    exposedBedCoords: idx.exposedBedCoords,
  };
}

/**
 * Pure read-only cold-chain food preservation factor (spoilage rate multiplier):
 * - 1.0 baseline (ambient / outdoor storage, unpowered cooler, or bare non-storage room)
 * - 0.55 (~1.82x shelf life) when the colony has an operational powered `cooler`,
 *   an operational indoor `shelf` inside an enclosed room, or an enclosed cold/stone cellar storage room.
 * Strictly deterministic, zero state mutation, and zero free food creation.
 */
export function getColonyFoodPreservationFactor(state: GameState): number {
  const idx = getColonyIndex(state);
  const hasOperationalCooler = (idx.structureTiles.cooler ?? []).some(
    (t) => !t.fire && t.designation !== 'deconstruct' && (t.structure?.hp ?? 0) > 0 && !t.structure?.brokenDown
  );
  if (
    hasOperationalCooler &&
    state.weather.type !== 'solar_flare' &&
    getColonyPower(state).powered
  ) {
    return 0.55;
  }

  const hasIndoorShelfStockroom = (idx.structureTiles.shelf ?? []).some((t) => {
    if (t.fire || t.designation === 'deconstruct' || (t.structure?.hp ?? 0) <= 0) return false;
    const rid = idx.roomGrid[t.y * idx.width + t.x] ?? 0;
    return rid > 0 && Boolean(idx.rooms.get(rid)?.enclosed);
  });
  if (hasIndoorShelfStockroom) {
    return 0.55;
  }

  if (idx.rooms.size > 0) {
    const thermalMap = getCachedRoomThermalMap(state);
    const storageRoomIds = new Set<number>();
    for (const [rid, room] of idx.rooms.entries()) {
      if (room.enclosed && room.kind === 'storage') storageRoomIds.add(rid);
    }
    for (let i = 0; i < idx.stockpileTiles.length; i++) {
      const t = idx.stockpileTiles[i];
      const rid = idx.roomGrid[t.y * idx.width + t.x] ?? 0;
      if (rid > 0 && idx.rooms.get(rid)?.enclosed) storageRoomIds.add(rid);
    }
    for (const rid of storageRoomIds) {
      const room = idx.rooms.get(rid);
      const thermal = thermalMap.get(rid);
      if (!room || !thermal) continue;
      if (thermal.roomTemp < 5 || (thermal.insulation >= 0.8 && !room.hasHeat)) {
        return 0.55;
      }
    }
  }

  return 1.0;
}

export function getColonyFoodAnalytics(state: GameState): {
  meals: number;
  rawFood: number;
  totalMealEquiv: number;
  consumptionPerDay: number;
  productionPerDay: number;
  daysLeft: number | null;
  activeFarmers: number;
  injuredFarmers: number;
  activeCooks: number;
  growTiles: number;
  preservationFactor: number;
  shelfLifeMultiplier: number;
  problemSummary: string | null;
} {
  const idx = getColonyIndex(state);
  const colonists = state.pawns.filter(isCampColonist);
  const meals = Math.round(state.resources.meal);
  const rawFood = Math.round(state.resources.raw_food);
  const totalMealEquiv = meals + Math.floor(rawFood / 2);

  // Each colonist drains ~0.44 food/s * 120s/day = 52.8 food/day; 1 meal restores 74 food -> ~0.72 meals/day/colonist
  const edictFoodMult = state.activeEdict === 'generous_rations' ? 1.2 : 1.0;
  const consumptionPerDay = Number(
    (
      colonists.reduce((acc, c) => acc + (c.trait === 'Iron Stomach' ? 0.54 : 0.72), 0) *
      edictFoodMult
    ).toFixed(1)
  );

  const farmers = colonists.filter((c) => c.roles.grower && (c.priorities?.grower ?? 2) > 0);
  const injuredFarmers = farmers.filter((c) => c.downed || c.hp < c.maxHp * 0.7).length;
  const activeFarmers = farmers.length - injuredFarmers;
  const activeCooks = colonists.filter(
    (c) => !c.downed && c.roles.cook && (c.priorities?.cook ?? 2) > 0
  ).length;
  const growTiles = idx.growTiles.filter(foodPlot).length;
  const hasKitchen = countBuiltStructure(state, 'campfire') + countBuiltStructure(state, 'stove') > 0;
  const preservationFactor = getColonyFoodPreservationFactor(state);
  const shelfLifeMultiplier = Number((1 / preservationFactor).toFixed(2));

  // Estimated daily meal output based on live grow zone & available farmers/cooks
  const rawPerDay = activeFarmers > 0 ? growTiles * 0.65 : 0;
  const productionPerDay = Number(
    (hasKitchen && activeCooks > 0 ? Math.min(activeCooks * 6, rawPerDay / 2 + (rawFood > 4 ? 1.5 : 0)) : 0).toFixed(1)
  );
  const netDrain = Math.max(0, consumptionPerDay - productionPerDay);
  const daysLeft =
    consumptionPerDay <= 0
      ? null
      : netDrain <= 0.05
        ? 99
        : Number((totalMealEquiv / netDrain).toFixed(1));

  let problemSummary: string | null = null;
  if (!hasKitchen) problemSummary = 'No Campfire or Electric Stove built to cook meals.';
  else if (activeCooks === 0) problemSummary = 'No healthy colonist assigned to Cooking.';
  else if (injuredFarmers > 0) problemSummary = `${injuredFarmers} grower${injuredFarmers > 1 ? 's are' : ' is'} injured or downed.`;
  else if (growTiles < colonists.length * 3) problemSummary = 'Grow zone is small for current colony size.';
  else if (daysLeft !== null && daysLeft < 2) problemSummary = 'Food reserves dropping below 2 days.';

  return {
    meals,
    rawFood,
    totalMealEquiv,
    consumptionPerDay,
    productionPerDay,
    daysLeft,
    activeFarmers,
    injuredFarmers,
    activeCooks,
    growTiles,
    preservationFactor,
    shelfLifeMultiplier,
    problemSummary,
  };
}

export function getPawnImpairment(pawn: Pawn): {
  moveMult: number;
  workMult: number;
  accuracyMult: number;
  woundedParts: BodyPartSlot[];
} {
  const prost = getPawnProstheticModifiers(pawn);
  if (!pawn.bodyParts) {
    const hurtRatio = pawn.hp / Math.max(1, pawn.maxHp);
    const mild = hurtRatio < 0.6 ? 0.85 : 1.0;
    return {
      moveMult: round4Med(Math.max(0.35, Math.min(1.5, mild * prost.moveSpeedMult))),
      workMult: round4Med(Math.max(0.35, Math.min(1.5, mild * prost.workSpeedMult))),
      accuracyMult: round4Med(Math.max(0.35, Math.min(1.5, mild * prost.accuracyMult))),
      woundedParts: [],
    };
  }
  const bp = pawn.bodyParts;
  const legHealth = ((bp.left_leg.hp / Math.max(1, bp.left_leg.maxHp)) + (bp.right_leg.hp / Math.max(1, bp.right_leg.maxHp))) / 2;
  const armHealth = ((bp.left_arm.hp / Math.max(1, bp.left_arm.maxHp)) + (bp.right_arm.hp / Math.max(1, bp.right_arm.maxHp))) / 2;
  const headHealth = bp.head.hp / Math.max(1, bp.head.maxHp);

  const woundedParts = (Object.keys(bp) as BodyPartSlot[]).filter((k) => bp[k].status !== 'healthy');
  const baseMove = Math.max(0.45, Math.min(1.0, 0.45 + legHealth * 0.55));
  const baseWork = Math.max(0.5, Math.min(1.0, 0.5 + armHealth * 0.5));
  const baseAcc = Math.max(0.55, Math.min(1.0, 0.55 + armHealth * 0.3 + headHealth * 0.15));
  const moveMult = round4Med(Math.max(0.35, Math.min(1.5, baseMove * prost.moveSpeedMult)));
  const workMult = round4Med(Math.max(0.35, Math.min(1.5, baseWork * prost.workSpeedMult)));
  const accuracyMult = round4Med(Math.max(0.35, Math.min(1.5, baseAcc * prost.accuracyMult)));
  return { moveMult, workMult, accuracyMult, woundedParts };
}

export interface LiveActiveAlert {
  id: string;
  severity: 'danger' | 'warn' | 'info' | 'good';
  title: string;
  detail: string;
  focusX?: number;
  focusY?: number;
  actionKind?: 'draft' | 'rescue' | 'trade' | 'event' | 'owed_life';
}

/**
 * Reactive Live Alerts (Fixes P1-04):
 * Computes ONLY currently active crises directly from simulation state so resolved issues
 * ("Lina is Downed!" after she heals, "Auto-paused!" after unpausing) disappear immediately!
 */
export function computeActiveAlerts(state: GameState): LiveActiveAlert[] {
  const live: LiveActiveAlert[] = [];
  const hostiles = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
  );
  if (hostiles.length > 0) {
    const leaving = hostiles.every(h => h.fleeing);
    live.push({
      id: 'live_raid',
      severity: leaving ? 'info' : 'danger',
      title: (leaving ? 'Withdrawing' : 'Hostiles Active') + ' (' + hostiles.length + ')',
      detail: leaving ? 'The attackers are heading for the edge of the map.' :
        'Draft colonists and take cover behind sandbags or walls.',
      focusX: hostiles[0].x,
      focusY: hostiles[0].y,
      actionKind: leaving ? undefined : 'draft',
    });
  }
  const downedCols = state.pawns.filter((p) => isCampColonist(p) && p.downed);
  for (const d of downedCols) {
    live.push({
      id: `live_downed_${d.id}`,
      severity: 'danger',
      title: `${d.name} is Downed!`,
      detail: d.bleeding > 0 ? 'Bleeding out — rescue immediately!' : 'Stabilized, needs rescue to bed.',
      focusX: d.x,
      focusY: d.y,
      actionKind: 'rescue',
    });
  }
  const idx = getColonyIndex(state);
  if (idx.fireTiles.length > 0) {
    live.push({
      id: 'live_fire',
      severity: 'danger',
      title: `Fire Burning (${idx.fireTiles.length} tiles)`,
      detail: 'Colonists will rush to extinguish active flames.',
      focusX: idx.fireTiles[0].x,
      focusY: idx.fireTiles[0].y,
    });
  }
  if (state.pendingEvent && arrivalBlocks(state)) {
    live.push({
      id: 'live_pending_event',
      severity: 'warn',
      title: state.pendingEvent.title,
      detail: 'Tap to inspect visitor profile and decide.',
      actionKind: 'event',
    });
  }
  if (state.owedLifeArc && state.owedLifeArc.stage === 'quest_offered') {
    live.push({
      id: 'live_owed_life',
      severity: 'good',
      title: `${state.owedLifeArc.savedName} Asks for Help`,
      detail: `Personal plea to ${state.owedLifeArc.rescuerName} — open World or Event.`,
      actionKind: 'owed_life',
    });
  }
  const starving = state.pawns.filter((p) => isCampColonist(p) && p.food < 15);
  if (starving.length > 0) {
    live.push({
      id: 'live_starving',
      severity: 'warn',
      title: `Starvation Risk (${starving.map((p) => p.name).join(', ')})`,
      detail: 'Cook meals at Campfire/Stove or harvest wild berries.',
      focusX: starving[0].x,
      focusY: starving[0].y,
    });
  }
  const breaking = state.pawns.filter(
    (p) => isCampColonist(p) && !p.downed && p.mentalBreakUntil > state.gameTime
  );
  if (breaking.length > 0) {
    live.push({
      id: 'live_mental',
      severity: 'warn',
      title: `Mental Break: ${breaking[0].name}`,
      detail: breaking[0].job.label,
      focusX: breaking[0].x,
      focusY: breaking[0].y,
    });
  }
  if (state.weather.type === 'solar_flare') {
    live.push({
      id: 'live_flare',
      severity: 'warn',
      title: 'Solar Flare Active',
      detail: 'Power grid, Auto-Turrets, Coolers & Ship Launch paused.',
    });
  } else if (state.weather.type === 'cold_snap' || state.weather.type === 'heatwave') {
    live.push({
      id: `live_${state.weather.type}`,
      severity: 'warn',
      title: state.weather.type === 'cold_snap' ? 'Cold Snap' : 'Heat Wave',
      detail:
        state.weather.type === 'cold_snap'
          ? 'Keep colonists warm near Campfires or Electric Heaters.'
          : 'Shelter indoors with Cooler or stone floors.',
    });
  }
  if (state.trader.available) {
    live.push({
      id: 'live_trader',
      severity: 'good',
      title: `Trader Available: ${state.trader.name}`,
      detail: `Caravan holds ${state.trader.traderSilver ?? DEFAULT_TRADER_SILVER} Silver for barter.`,
      actionKind: 'trade',
    });
  }
  return live;
}

export function triggerColonyRally(state: GameState): boolean {
  if (state.resources.silver < 30) return false;
  if (state.rallyUntil && state.rallyUntil > state.gameTime) return false;
  state.resources.silver -= 30;
  state.rallyUntil = state.gameTime + 35;
  for (const c of state.pawns) {
    if (isCampColonist(c)) {
      addThought(c, 'inspired_rally', 'Inspired Rally!', 10, 60, state.gameTime);
      setSpeechBubble(c, '⚡', state.gameTime, 4.5, 'For the Colony!');
      spawnParticles(state, c.x, c.y, '#facc15', 10, 2.5);
      addFloatingText(state, c.x, c.y - 0.65, 'RALLY +10!', '#fde047');
    }
  }
  sound.play('victory');
  haptic(25, state);
  addAlert(
    state,
    'Colony Rally Active!',
    'All colonists gain +10 Mood and +25% move & fire speed for 35s!',
    'good'
  );
  return true;
}

export function getColonyWealth(state: GameState): number {
  const r = state.resources;
  const resWealth =
    r.wood * 2 +
    r.steel * 4 +
    r.stone * 3 +
    r.raw_food * 2 +
    r.meal * 10 +
    r.medicine * 18 +
    r.silver;
  return Math.round(resWealth + state.stats.structuresBuilt * 45);
}

/**
 * Adaptive Scenario & Real Enclosed Shelter Milestones (Fixes P1-01 & P1-02):
 * - Adapts bed target to actual living colonist count (1 for Zero-Manifest/Charter Envoy, 3 for Drop-Pod, 5 for Wayfarer)
 * - Validates REAL enclosed rooms (walls + door) so open-air beds NEVER complete the Shelter step!
 */
export function getCurrentMilestone(state: GameState): {
  step: number;
  label: string;
  tip: string;
  done: number;
  total: number;
  subStatus?: string;
} {
  const shelter = getShelterStatus(state);
  const ambientTemp = getAmbientTemperature(state);
  const isNaked = state.scenario === 'naked_brutality';

  // Zero-Manifest special Day-1 gathering step before shelter
  if (isNaked && shelter.shelteredBeds === 0 && state.resources.wood < 35 && state.stats.structuresBuilt === 0) {
    return {
      step: 1,
      label: 'Step 1: Chop Timber & Gather Berries',
      tip:
        ambientTemp <= 5
          ? `Freezing (${ambientTemp}°C)! Use Orders → Chop Trees for 35 Wood and build a Campfire first.`
          : 'Zero-Manifest start! Use Orders → Chop Trees (35 Wood) & Harvest wild berries.',
      done: Math.min(35, Math.round(state.resources.wood)),
      total: 35,
      subStatus: `Wood ${Math.round(state.resources.wood)}/35 · Temp ${ambientTemp}°C`,
    };
  }

  // Enclosed shelter validation: requires BOTH beds AND walls/door enclosing them!
  const shortBeds = shelter.neededBeds - shelter.shelteredBeds;
  const hasRoof = state.autonomy?.projects.some(p => p.goal === 'dorm' &&
    (p.status === 'operational' || p.status === 'used'));
  const research = state.research.activeTech;
  if (shortBeds > 0 && hasRoof && research && state.research.progress[research] > 0) {
    const tech = TECH_TREE.find(t => t.id === research)!;
    const done = Math.floor(state.research.progress[research]);
    const team = state.autonomy?.projects.find(p => p.goal === 'dorm')?.beneficiaryIds;
    const newcomers = state.pawns.filter(c => c.faction === 'colony' && !c.dead && !team?.includes(c.id));
    const need = shortBeds === 1 && newcomers.length === 1
      ? newcomers[0].name + ' needs a bed' : `${shortBeds} more sheltered beds needed`;
    return {step:4, label:`Research ${tech.name}`, done, total:tech.cost, subStatus:need,
      tip:`${need}. Research continues at ${done}/${tech.cost}.`};
  }
  if (shelter.shelteredBeds < shelter.neededBeds) {
    const need = shelter.neededBeds;
    const tip =
      shelter.exposedBeds > 0
        ? `${shelter.exposedBeds} built bed${shelter.exposedBeds > 1 ? 's are' : ' is'} still outdoors or out of reach. Check for fire, a door and enclosing walls.`
        : shelter.blueprintBeds > 0
          ? `${shelter.blueprintBeds} bed blueprint${shelter.blueprintBeds > 1 ? 's' : ''} still under construction.`
          : `Place ${need} Bed${need > 1 ? 's' : ''} inside an enclosed Wood Wall room with a Door (or use a Cabin Prefab).`;
    return {
      step: 1,
      label: `Step 1: Build ${need} Sheltered Bed${need > 1 ? 's' : ''}`,
      tip,
      done: shelter.shelteredBeds,
      total: need,
      subStatus: `Built ${shelter.beds} (${shelter.shelteredBeds}/${need} sheltered${shelter.exposedBeds > 0 ? `, ${shelter.exposedBeds} exposed` : ''}${shelter.blueprintBeds > 0 ? `, +${shelter.blueprintBeds} building` : ''})`,
    };
  }

  const hearth = countBuiltStructure(state, 'campfire') + countBuiltStructure(state, 'stove');
  const tables = countBuiltStructure(state, 'table');
  if (hearth < 1 || tables < 1) {
    return {
      step: 2,
      label: 'Step 2: Build Campfire & Dining Table',
      tip: 'Build a Campfire to cook meals & keep warm, plus a Dining Table (+4 Mood).',
      done: (hearth >= 1 ? 1 : 0) + (tables >= 1 ? 1 : 0),
      total: 2,
    };
  }
  const desks = countBuiltStructure(state, 'research_bench');
  if (desks < 1) {
    return {
      step: 3,
      label: 'Step 3: Build Research Desk',
      tip: 'Build a Research Desk so colonists can unlock Solar Grids, Composite Armory & Turrets.',
      done: 0,
      total: 1,
    };
  }
  const elecDef = TECH_TREE.find((t) => t.id === 'electricity')!;
  if (!state.research.unlocked.electricity) {
    const pct = Math.min(elecDef.cost, Math.round(state.research.progress.electricity ?? 0));
    return {
      step: 4,
      label: 'Step 4: Research Solar & Batteries',
      tip: 'Your scholar is studying Electricity at the Research Desk. Mine Steel Ore for a +20% discovery boost!',
      done: pct,
      total: elecDef.cost,
    };
  }
  const powerAndDef =
    Math.min(1, countBuiltStructure(state, 'solar_panel')) +
    Math.min(1, countBuiltStructure(state, 'battery')) +
    Math.min(2, countBuiltStructure(state, 'sandbag') + countBuiltStructure(state, 'turret'));
  if (powerAndDef < 4) {
    return {
      step: 5,
      label: 'Step 5: Build Power Grid & Defenses',
      tip: 'Build 1 Solar Panel, 1 Battery (for night/launch power), and 2 Sandbags or Turrets.',
      done: powerAndDef,
      total: 4,
    };
  }
  if (!state.research.unlocked.starship) {
    const unlockedCount = Object.values(state.research.unlocked).filter(Boolean).length;
    return {
      step: 6,
      label: 'Step 6: Research Orbital Launch Drive',
      tip: 'Unlock Armory, Turrets & Orbital Launch Drive — or send Expeditions on the World Map!',
      done: unlockedCount,
      total: TECH_TREE.length,
    };
  }
  const shipChecklist = getModularShipChecklist(state);
  if (!shipChecklist.hasReactor) {
    return {
      step: 6,
      label: 'Final: Build Ship Reactor',
      tip: 'Build the Ship Reactor core, then connect Structural Beams, Thrusters, AI Core & Cryptosleep Caskets!',
      done: 0,
      total: 1,
    };
  }
  if (!shipChecklist.hullComplete && !state.shipLaunch.active) {
    const totalParts =
      1 +
      shipChecklist.requiredBeams +
      shipChecklist.requiredEngines +
      shipChecklist.requiredAiCores +
      shipChecklist.requiredCaskets;
    const doneParts =
      1 +
      Math.min(shipChecklist.connectedBeams, shipChecklist.requiredBeams) +
      Math.min(shipChecklist.connectedEngines, shipChecklist.requiredEngines) +
      Math.min(shipChecklist.connectedAiCores, shipChecklist.requiredAiCores) +
      Math.min(shipChecklist.connectedCaskets, shipChecklist.requiredCaskets);
    return {
      step: 6,
      label: 'Final: Assemble Modular Starship',
      tip:
        shipChecklist.missingReasons[0] ??
        'Connect Ship Structural Beams, Thrusters, AI Core & Cryptosleep Caskets to the Reactor.',
      done: doneParts,
      total: totalParts,
    };
  }
  return {
    step: 6,
    label: state.shipLaunch.active ? 'Defend Ship Launch!' : 'Activate Ship Launch!',
    tip: 'Keep 200W grid power online and defend your modular starship hull through 3 assault waves to escape Drift-7!',
    done: Math.round(state.shipLaunch.progress),
    total: 100,
  };
}

/**
 * Shared Drag Tile Generator for GameCanvas & Renderer:
 * For wood_wall / stone_wall dragged >= 3x3, automatically creates a HOLLOW room perimeter!
 */
export function getDragTiles(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tool: ActiveTool
): Array<{ x: number; y: number }> {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const isHollowWall =
    tool.category === 'build' &&
    (tool.structure === 'wood_wall' || tool.structure === 'stone_wall' || tool.structure === 'bio_alloy_wall') &&
    w >= 3 &&
    h >= 3;

  const out: Array<{ x: number; y: number }> = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (isHollowWall && x > minX && x < maxX && y > minY && y < maxY) continue;
      out.push({ x, y });
    }
  }
  return out;
}

export function pushUndoBatch(state: GameState, label: string, actions: UndoBuildAction[]) {
  if (actions.length === 0) return;
  if (!state.undoStack) state.undoStack = [];
  state.undoStack.push({
    id: uid('undo'),
    createdAt: state.gameTime,
    label,
    actions,
  });
  if (state.undoStack.length > 12) state.undoStack.shift();
}

export function undoLastBuildBatch(state: GameState): number {
  if (!state.undoStack || state.undoStack.length === 0) return 0;
  const batch = state.undoStack.pop()!;
  let undone = 0;
  for (const act of batch.actions) {
    const tile = state.tiles[act.y]?.[act.x];
    if (tile?.blueprint && tile.blueprint.structure === act.structure) {
      withdrawAppliance(state,tile);
      refundResources(state, act.refund, 1);
      tile.blueprint = null;
      undone++;
    }
  }
  if (undone > 0) {
    markGridDirty(state);
    sound.play('click');
    haptic(12, state);
  }
  return undone;
}

export function prefabCost(prefab: (typeof ROOM_PREFABS)[number]) {
  const cost: Partial<Record<ResourceType, number>> = {};
  for (const cell of prefab.cells) {
    for (const [key, value] of Object.entries(STRUCTURES[cell.structure].cost)) {
      const r = key as ResourceType;
      cost[r] = (cost[r] ?? 0) + (value ?? 0);
    }
  }
  return cost;
}

function prefabShortage(state: GameState, prefab: (typeof ROOM_PREFABS)[number]) {
  for (const [key, amount] of Object.entries(prefabCost(prefab))) {
    const type = key as ResourceType;
    const available = Math.floor(state.resources[type] ?? 0);
    const required = amount ?? 0;
    if (available < required) return { type, available, required, missing: required - available };
  }
}

export function applyToolBatch(
  state: GameState,
  coords: Array<{ x: number; y: number }>,
  tool: ActiveTool,
  playerOrder = false
): { placed: number; missingResource?: { type: ResourceType; missing: number; required: number; available: number } } {
  if (tool.category==='zones') return { placed: applyZones(state,coords,tool) };
  const undoActions: UndoBuildAction[] = [];
  let placed = 0;
  let missingResource: { type: ResourceType; missing: number; required: number; available: number } | undefined;

  for (const pt of coords) {
    if (tool.category === 'build') {
      const def = STRUCTURES[tool.structure];
      if (!canAfford(state, def.cost) && !missingResource) {
        for (const [k, req] of Object.entries(def.cost)) {
          const r = k as ExtendedResourceType;
          const have = Math.floor(state.resources[r] ?? 0);
          if ((req ?? 0) > have) {
            missingResource = { type: r as ResourceType, required: req ?? 0, available: have, missing: (req ?? 0) - have };
            break;
          }
        }
      }
      const ok = applyToolAtTile(state, pt.x, pt.y, tool, coords.length > 1, playerOrder);
      if (ok) {
        placed++;
        undoActions.push({ x: pt.x, y: pt.y, structure: tool.structure, refund: { ...def.cost } });
      }
    } else {
      if (tool.category === 'prefab') {
        const prefab = ROOM_PREFABS.find(p => p.id === tool.prefab);
        if (prefab) missingResource ??= prefabShortage(state, prefab);
      }
      if (applyToolAtTile(state, pt.x, pt.y, tool, coords.length > 1, playerOrder)) {
        placed++;
      }
    }
  }

  if (undoActions.length > 0 && tool.category === 'build') {
    pushUndoBatch(state, `${STRUCTURES[tool.structure].shortName} (${undoActions.length})`, undoActions);
  }
  return { placed, missingResource };
}

export function applyToolAtTile(
  state: GameState,
  tx: number,
  ty: number,
  tool: ActiveTool,
  silentError = false,
  playerOrder = false
): boolean {
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;
  const tile = state.tiles[ty][tx];

  if (tool.category === 'prefab') {
    const prefab = ROOM_PREFABS.find((p) => p.id === tool.prefab);
    if (!prefab) return false;
    // Validate the entire footprint first. A partially paid room is not a dorm.
    // Only vacant plots are eligible. Never replace a wall as a side effect.
    const shortage = prefabShortage(state, prefab);
    if (shortage) {
      if (!silentError) addFloatingText(state, tx + 0.5, ty, `Need ${shortage.missing} more ${shortage.type}`, '#f87171');
      return false;
    }
    const undoActions: UndoBuildAction[] = [];
    for (const cell of prefab.cells) {
      const x = tx + cell.dx;
      const y = ty + cell.dy;
      const t = state.tiles[y]?.[x];
      const def = STRUCTURES[cell.structure];
      if (!t || t.terrain === 'water' || t.natural === 'rock' || t.natural === 'steel_ore' ||
          t.structure || t.blueprint || t.terrain === cell.structure ||
          (def.requiresTech && !state.research.unlocked[def.requiresTech])) {
        if (!silentError) addFloatingText(state, tx + 0.5, ty, 'Find a clear plot for the entire room', '#f87171');
        return false;
      }
      undoActions.push({ x, y, structure: cell.structure, refund: { ...def.cost } });
    }
    for (const a of undoActions) {
      applyToolAtTile(state, a.x, a.y, { category: 'build', structure: a.structure }, true, playerOrder);
    }
    pushUndoBatch(state, prefab.shortName, undoActions);
    markGridDirty(state);
    sound.play('build');
    haptic(18, state);
    addFloatingText(state, tx + prefab.width / 2, ty, `Planned ${prefab.shortName}!`, '#fde047');
    return true;
  }

  if (tool.category === 'orders') {
    if (tool.action === 'cancel') {
      const hadOrder=tile.designation!=='none';
      cancelOutfitMine(state,tile);
      cancelQuarry(state,tile);
      cancelSupplyJob(state,tile);
      let changed = hadOrder;
      if (tile.designation==='chop') cancelTimberTrip(state,tile);
      if (tile.designation !== 'none') {
        tile.designation = 'none';
        changed = true;
      }
      if (tile.blueprint) {
        withdrawAppliance(state,tile);
        refundResources(state, STRUCTURES[tile.blueprint.structure].cost, 1);
        tile.blueprint = null;
        changed = true;
      }
      for (const p of state.pawns) {
        if (p.faction === 'wildlife' && !p.dead && Math.floor(p.x) === tx && Math.floor(p.y) === ty && p.markedForHunt) {
          p.markedForHunt = false;
          changed = true;
        }
      }
      if (changed) markGridDirty(state);
      return changed;
    }
    if (tool.action === 'hunt') {
      let changed = false;
      for (const p of state.pawns) {
        if (
          p.faction === 'wildlife' &&
          !p.dead &&
          !p.markedForHunt &&
          Math.hypot(p.x - (tx + 0.5), p.y - (ty + 0.5)) < 1.25
        ) {
          p.markedForHunt = true;
          addFloatingText(state, p.x, p.y - 0.5, 'Marked: Hunt', '#f59e0b');
          changed = true;
        }
      }
      return changed;
    }
    if (tool.action === 'chop' && tile.natural === 'tree' && tile.designation !== 'chop') {
      tile.designation = 'chop';
      markGridDirty(state);
      return true;
    }
    if (
      tool.action === 'mine' &&
      (tile.natural === 'rock' || tile.natural === 'steel_ore') &&
      tile.designation !== 'mine'
    ) {
      tile.designation = 'mine';
      markGridDirty(state);
      return true;
    }
    if (
      tool.action === 'harvest' &&
      (tile.natural === 'berry_bush' || tile.natural === 'crop_rice') &&
      tile.designation !== 'harvest'
    ) {
      if (!readyToHarvest(tile)) {
        if (!silentError) addFloatingText(state, tx + 0.5, ty, 'Still growing', '#E8AD55');
        return false;
      }
      tile.designation = 'harvest';
      markGridDirty(state);
      return true;
    }
    if (
      tool.action === 'deconstruct' &&
      (tile.zone==='none' || tool.confirmedStructure) &&
      tile.structure &&
      tile.designation !== 'deconstruct'
    ) {
      tile.designation = 'deconstruct';
      markGridDirty(state);
      return true;
    }
    return false;
  }

  if (tool.category === 'zones') return !!applyZones(state,[tile],tool);

  if (tool.category === 'build') {
    const structType = tool.structure;
    if (structType === 'vanometric_cell') {
      if (!silentError) {
        addFloatingText(
          state,
          tx + 0.5,
          ty + 0.3,
          'Vanometric Power Cells cannot be crafted — earn one from Frontier Quests & Relics',
          '#f87171'
        );
      }
      return false;
    }
    const def = STRUCTURES[structType];
    if (def.requiresTech && !state.research.unlocked[def.requiresTech]) {
      if (!silentError) {
        addFloatingText(state, tx + 0.5, ty + 0.3, `Requires ${def.requiresTech} tech!`, '#f87171');
      }
      return false;
    }
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (tile.blueprint) return false;

    const isFloor = structType === 'wood_floor' || structType === 'stone_floor';
    const replacingWallWithDoor =
      structType === 'door' &&
      tile.structure &&
      (tile.structure.type === 'wood_wall' ||
        tile.structure.type === 'stone_wall' ||
        tile.structure.type === 'bio_alloy_wall');

    if (isFloor) {
      if (tile.terrain === structType) return false;
    } else if (tile.structure && !replacingWallWithDoor) {
      return false;
    }

    if (structType === 'geothermal_generator' && !isSteamGeyserTile(state, tx, ty)) {
      if (!silentError) {
        addFloatingText(
          state,
          tx + 0.5,
          ty + 0.3,
          'Geothermal Generator must be built on a Steam Geyser!',
          '#f87171'
        );
      }
      return false;
    }

    if (structType === 'watermill_generator' && !isNearWaterTile(state, tx, ty)) {
      if (!silentError) {
        addFloatingText(
          state,
          tx + 0.5,
          ty + 0.3,
          'Watermill Generator must be built near water (within 2 tiles)!',
          '#f87171'
        );
      }
      return false;
    }

    if (!canAfford(state, def.cost)) {
      if (!silentError) {
        addFloatingText(state, tx + 0.5, ty + 0.3, 'Not enough resources!', '#f87171');
      }
      return false;
    }

    if (replacingWallWithDoor && tile.structure) {
      refundResources(state, STRUCTURES[tile.structure.type].cost, 0.8);
      tile.structure = null;
    }

    spendResources(state, def.cost);
    tile.blueprint = {
      ...(playerOrder?{playerOrder:true}:{}),
      structure: structType,
      progress: 0,
      workRequired: def.work,
    };
    markGridDirty(state);
    sound.play('click');
    haptic(8, state);
    return true;
  }

  return false;
}

export function quickMarkNearbyResource(
  state: GameState,
  resource: 'wood' | 'steel' | 'stone' | 'raw_food',
  count = 5
): number {
  const center = getColonyCenter(state);
  const candidates: Array<{ tile: Tile; dist: number }> = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = state.tiles[y][x];
      if (t.designation !== 'none') continue;
      const match =
        (resource === 'wood' && t.natural === 'tree') ||
        (resource === 'steel' && t.natural === 'steel_ore') ||
        (resource === 'stone' && t.natural === 'rock') ||
        (resource === 'raw_food' && t.natural === 'berry_bush' && readyToHarvest(t));
      if (match) {
        candidates.push({ tile: t, dist: Math.hypot(x - center.x, y - center.y) });
      }
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  const designation =
    resource === 'wood' ? 'chop' : resource === 'raw_food' ? 'harvest' : 'mine';
  let marked = 0;
  for (const c of candidates.slice(0, count)) {
    c.tile.designation = designation;
    marked++;
  }
  if (marked > 0) {
    markGridDirty(state);
    sound.play('click');
    addFloatingText(state, center.x, center.y - 0.8, `Marked ${marked} ${resource} tiles!`, '#E8AD55');
  }
  return marked;
}

export function toggleDraft(state: GameState, pawnId: string) {
  const pawn = state.pawns.find((p) => p.id === pawnId && isCampColonist(p) && !p.downed);
  if (!pawn) return;
  takePlayerControl(state, pawn);
  pawn.drafted = !pawn.drafted;
  pawn.path = [];
  pawn.draftTargetX = undefined;
  pawn.draftTargetY = undefined;
  pawn.assault = pawn.approachAt = pawn.draftAttackId = undefined;
  pawn.job = { type: 'idle', label: pawn.drafted ? 'Holding position' : 'Idle' };
  sound.play('draft');
}

export function setAllDrafted(state: GameState, drafted: boolean, preserveRescue = false) {
  for (const p of state.pawns) {
    if (preserveRescue && (isMedical(p) || p.id === state.rescueWatch?.reserveId || p.id===state.defense?.reserve)) continue;
    if (isCampColonist(p) && !p.downed) {
      takePlayerControl(state, p);
      p.drafted = drafted;
      p.path = [];
      p.draftTargetX = undefined;
      p.draftTargetY = undefined;
      p.assault = p.approachAt = p.draftAttackId = undefined;
      p.job = { type: 'idle', label: drafted ? 'Holding position' : 'Idle' };
    }
  }
  sound.play('draft');
}

export function commandDraftedMove(state: GameState, pawnIds: string[], tx: number, ty: number) {
  const draftedPawns = state.pawns.filter(
    (p) => pawnIds.includes(p.id) && isCampColonist(p) && p.drafted && !p.downed
  );
  if (draftedPawns.length === 0) return;

  const n = draftedPawns.length;
  const half = Math.floor((n - 1) / 2);

  draftedPawns.forEach((p, idx) => {
    const dx = idx - half;
    const dy = 0;
    const dest = findNearestWalkable(state, tx + dx, ty + dy, 'colony');
    takePlayerControl(state, p);
    p.draftTargetX = dest.x;
    p.draftTargetY = dest.y;
    p.assault = p.approachAt = p.draftAttackId = undefined;
    p.path = findPath(state, p.x, p.y, dest.x, dest.y, { faction: 'colony' });
    p.job = { type: 'move', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Line Formation' };
  });
  sound.play('click');
}

export function commandDraftedAttack(state: GameState, pawnIds: string[], targetId: string) {
  const target = state.pawns.find((p) => p.id === targetId && targetable(p));
  if (!target) return;
  for (const p of state.pawns) {
    if (pawnIds.includes(p.id) && isCampColonist(p) && p.drafted && !p.downed) {
      takePlayerControl(state, p);
      p.path = [];
      p.draftTargetX = p.draftTargetY = p.approachAt = undefined;
      p.assault = undefined;
      p.draftAttackId = targetId;
      p.job = { type: 'attack', targetId, label: `Attacking ${target.name}` };
    }
  }
  sound.play('draft');
}

// A deliberate squad command. Standby responders and active rescuers
// keep their patients. Manual move/retreat or release cancels pursuit.
export function commandAllAttack(state:GameState) {
  if (state.gameOver || state.victory) return 0;
  const team=state.pawns.filter(p=>combatReady(state,p));
  let count=0;
  for (const p of team) {
    const target=closestThreat(state,p);
    if (!target) continue;
    takePlayerControl(state,p);
    p.drafted=true;
    p.assault=true;
    p.path=[];
    p.approachAt=p.draftTargetX=p.draftTargetY=undefined;
    p.draftAttackId=target.id;
    p.job={type:'attack',targetId:target.id,label:'Engaging '+target.name};
    count++;
  }
  if(count) sound.play('draft');
  return count;
}

export function commandDraftedRetreat(state: GameState): number {
  const drafted = state.pawns.filter((p) => isCampColonist(p) && p.drafted && !p.downed);
  if (drafted.length === 0) return 0;
  const center = getColonyCenter(state);
  const hostiles = state.pawns.filter((p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p));
  let hx = center.x;
  let hy = center.y;
  if (hostiles.length > 0) {
    hx = hostiles.reduce((s, h) => s + h.x, 0) / hostiles.length;
    hy = hostiles.reduce((s, h) => s + h.y, 0) / hostiles.length;
  }
  const dx = center.x - hx;
  const dy = center.y - hy;
  const len = Math.hypot(dx, dy) || 1;
  const safeX = Math.max(3, Math.min(state.width - 4, center.x + (dx / len) * 6));
  const safeY = Math.max(3, Math.min(state.height - 4, center.y + (dy / len) * 6));
  commandDraftedMove(
    state,
    drafted.map((p) => p.id),
    Math.floor(safeX),
    Math.floor(safeY)
  );
  for (const p of drafted) {
    p.job = { type: 'move', targetX: Math.floor(safeX), targetY: Math.floor(safeY), label: 'Falling back!' };
  }
  addFloatingText(state, center.x, center.y - 0.6, 'Tactical Retreat!', '#65B5CE');
  return drafted.length;
}

// Explicit player order. The button names the release if the only safe choice is drafted.
export function commandRescuePawn(state: GameState, patientId: string, releaseDrafted = true): boolean {
  const patient = state.pawns.find(p => p.id === patientId && urgentPatient(p));
  if (!patient || !dispatch(state, patient, false, undefined, releaseDrafted)) return false;
  const rescuer = activeMedic(state, patient)!;
  addFloatingText(state, rescuer.x, rescuer.y - 0.6, rescuer.job.label, '#71BD88');
  sound.play('click');
  return true;
}

export function commandDraftedAutoCover(state: GameState, protect?: Pawn): number {
  const drafted = state.pawns.filter(
    (p) => isCampColonist(p) && p.drafted && !p.downed && !p.draftAttackId &&
      (p.job.type === 'idle' || p.job.type === 'attack' || p.job.label === 'Taking cover!')
  );
  if (drafted.length === 0) return 0;

  const hostiles = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
  );
  const threatX = hostiles.length > 0 ? hostiles.reduce((s, h) => s + h.x, 0) / hostiles.length : null;
  const threatY = hostiles.length > 0 ? hostiles.reduce((s, h) => s + h.y, 0) / hostiles.length : null;

  const coverSpots: Array<{ x: number; y: number; priority: number }> = [];
  for (let y = 1; y < state.height - 1; y++) {
    for (let x = 1; x < state.width - 1; x++) {
      const tile = state.tiles[y][x];
      if (!isTileWalkable(tile, 'colony') || tile.terrain === 'water' || tile.fire) continue;
      let prio = 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const st = state.tiles[y + dy]?.[x + dx]?.structure?.type;
        if (st === 'sandbag' || st === 'wood_wall' || st === 'stone_wall' || st === 'bio_alloy_wall') {
          let base = st === 'sandbag' ? 2.5 : 1.3;
          // Directional bonus: cover stands BETWEEN this tile and the threat!
          if (threatX !== null && threatY !== null) {
            const toThreatX = threatX - (x + 0.5);
            const toThreatY = threatY - (y + 0.5);
            const len = Math.hypot(toThreatX, toThreatY) || 1;
            const dot = (dx * toThreatX + dy * toThreatY) / len;
            if (dot > 0.35) base += 2.2;
            else if (dot < -0.35) base -= 0.8;
          }
          prio = Math.max(prio, base);
        }
      }
      if (prio > 0) coverSpots.push({ x, y, priority: prio });
    }
  }

  if (coverSpots.length === 0) {
    addFloatingText(state, drafted[0].x, drafted[0].y - 0.6, 'Build Sandbags for cover!', '#f59e0b');
    return 0;
  }

  const claimed = new Set<string>();
  let assigned = 0;
  for (const p of drafted) {
    let best: { x: number; y: number; score: number } | null = null;
    for (const spot of coverSpots) {
      const key = `${spot.x},${spot.y}`;
      if (claimed.has(key)) continue;
      const dist = Math.hypot(spot.x + 0.5 - p.x, spot.y + 0.5 - p.y);
      const guard = protect ? Math.hypot(spot.x + 0.5 - protect.x, spot.y + 0.5 - protect.y) : 0;
      const score = dist + guard * 2 - spot.priority * 3.5;
      if (!best || score < best.score) {
        best = { x: spot.x, y: spot.y, score };
      }
    }
    if (best) {
      const path = findPath(state, p.x, p.y, best.x, best.y, { faction: 'colony' });
      if ((!path.length && (Math.floor(p.x) !== best.x || Math.floor(p.y) !== best.y)) ||
          path.some(pt => state.tiles[Math.floor(pt.y)][Math.floor(pt.x)].fire)) continue;
      claimed.add(`${best.x},${best.y}`);
      takePlayerControl(state, p);
      p.draftTargetX = best.x + 0.5;
      p.draftTargetY = best.y + 0.5;
      p.path = path;
      p.job = { type: 'move', targetX: best.x, targetY: best.y, label: 'Taking cover!' };
      addFloatingText(state, p.x, p.y - 0.5, 'Taking Cover!', '#38bdf8');
      assigned++;
    }
  }
  sound.play('draft');
  haptic(20, state);
  return assigned;
}

function getColonyCenter(state: GameState): { x: number; y: number } {
  const cols = state.pawns.filter(isCampColonist);
  if (cols.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const c of cols) {
      sx += c.x;
      sy += c.y;
    }
    return { x: sx / cols.length, y: sy / cols.length };
  }
  return { x: state.width / 2, y: state.height / 2 };
}

export function computeCoverBonus(state: GameState, defender: Pick<Pawn, 'x' | 'y'>, attackerX: number, attackerY: number): number {
  const dx = attackerX - defender.x;
  const dy = attackerY - defender.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = Math.floor(defender.x + (dx / len) * 0.9);
  const ny = Math.floor(defender.y + (dy / len) * 0.9);

  let bestCover = 0;
  const checkTiles = [
    { x: Math.floor(defender.x), y: Math.floor(defender.y) },
    { x: nx, y: ny },
  ];
  for (const pos of checkTiles) {
    const t = state.tiles[pos.y]?.[pos.x];
    if (!t) continue;
    if (t.structure) {
      bestCover = Math.max(bestCover, STRUCTURES[t.structure.type].cover);
    } else if (t.natural === 'tree' || t.natural === 'rock' || t.natural === 'steel_ore') {
      bestCover = Math.max(bestCover, 0.35);
    }
  }
  return bestCover;
}

function isPawnNearCover(state: GameState, pawn: Pawn): boolean {
  const px = Math.floor(pawn.x);
  const py = Math.floor(pawn.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const t = state.tiles[py + dy]?.[px + dx];
      if (t?.structure && STRUCTURES[t.structure.type].cover >= 0.5) {
        return true;
      }
    }
  }
  return false;
}

export function canFactionDamage(source: PawnFaction, target: PawnFaction): boolean {
  if (source === 'colony' || source === 'pet') {
    return target === 'raider' || target === 'animal' || target === 'wildlife';
  }
  if (source === 'trader' || source === 'visitor') {
    return target === 'raider' || target === 'animal';
  }
  if (source === 'raider' || source === 'animal') {
    return target === 'colony' || target === 'pet' || target === 'trader' || target === 'visitor';
  }
  return false;
}

export function isWallTile(tile: Tile | undefined): boolean {
  if (!tile) return false;
  return (
    tile.natural === 'rock' ||
    tile.natural === 'steel_ore' ||
    tile.structure?.type === 'wood_wall' ||
    tile.structure?.type === 'stone_wall' ||
    tile.structure?.type === 'bio_alloy_wall'
  );
}

export function hasLineOfSight(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1.2) return true;
  const steps = Math.ceil(dist * 3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor(x0 + dx * t);
    const ty = Math.floor(y0 + dy * t);
    if (tx === Math.floor(x0) && ty === Math.floor(y0)) continue;
    if (tx === Math.floor(x1) && ty === Math.floor(y1)) continue;
    if (isWallTile(state.tiles[ty]?.[tx])) return false;
  }
  return true;
}

// A second resident can correct their aim from a recent shot at the same
// threat. Only the target remembers the last call, never an entire squad.
export function spottingBonus(s:GameState, shooter:Pawn, target:Pawn) {
  const call=target.fireCall;
  if (!call || call.from===shooter.id || !isCampColonist(shooter) || shooter.downed ||
      shooter.mentalBreakUntil>s.gameTime || WEAPONS[shooter.weapon].melee ||
      (target.faction!=='raider' && target.faction!=='animal') || target.downed || target.dead ||
      call.time>s.gameTime || s.gameTime-call.time>1.6 || Math.hypot(target.x-call.x,target.y-call.y)>2.5) return 0;
  const peer=s.pawns.find(p=>p.id===call.from);
  if (!peer || !isCampColonist(peer) || peer.downed || peer.mentalBreakUntil>s.gameTime ||
      Math.hypot(shooter.x-peer.x,shooter.y-peer.y)>10 ||
      !hasLineOfSight(s,peer.x,peer.y,target.x,target.y) ||
      !hasLineOfSight(s,shooter.x,shooter.y,target.x,target.y)) return 0;
  const bond=s.relationships?.[shooter.id]?.[peer.id]?.status;
  if (bond==='rival') return 0;
  return (bond==='friend'||bond==='lover'||bond==='spouse') ? .13 : .085;
}

// ── WAVE 67 LIVE QUALITY, BIONICS, BIOTECH GENES & ROYALTY COMBAT SYNERGY ──

export type LiveCombatQualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export type LiveRoyaltyTitleRank =
  | 'none'
  | 'yeoman'
  | 'acolyte'
  | 'knight'
  | 'praetor'
  | 'baron'
  | 'count';

export interface ColonistLiveCombatSynergyBreakdown {
  readonly pawnId: string;
  readonly qualityWeaponTier: LiveCombatQualityTier | null;
  readonly weaponDamageMult: number;
  readonly qualityArmorTier: LiveCombatQualityTier | null;
  readonly armorMitigationBonus: number;
  readonly bionicDamageMult: number;
  readonly bionicMoveMult: number;
  readonly bionicBleedResist: number;
  readonly bionicAccuracyBonus: number;
  readonly geneIncomingDamageMult: number;
  readonly geneMeleeDamageMult: number;
  readonly genePainThresholdDelta: number;
  readonly royaltyTitle: LiveRoyaltyTitleRank;
  readonly royaltyComposureBonus: number;
  readonly combinedRangedDamageMult: number;
  readonly combinedMeleeDamageMult: number;
  readonly hasActiveSynergy: boolean;
  readonly summaryLabels: readonly string[];
}

type W67LivingExpansionState = GameState & {
  livingExpansion?: {
    rimworldMedQual?: unknown;
    biotechXeno?: unknown;
    royaltyPsycasts?: unknown;
    [key: string]: unknown;
  };
};

type W67CanonicalBionic =
  | 'bionic_eye'
  | 'bionic_arm'
  | 'bionic_heart'
  | 'archotech_spine'
  | 'bionic_spine'
  | 'bionic_leg'
  | 'archotech_neural_core';

type W67CombatGene = 'robust' | 'strong_melee' | 'delicate' | 'wimp';

const W67_QUALITY_TIERS: readonly LiveCombatQualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
] as const;

const W67_QUALITY_TIER_RANK: Readonly<Record<LiveCombatQualityTier, number>> = Object.freeze({
  awful: 0,
  poor: 1,
  normal: 2,
  good: 3,
  excellent: 4,
  masterwork: 5,
  legendary: 6,
});

const W67_QUALITY_LABELS: Readonly<Record<LiveCombatQualityTier, string>> = Object.freeze({
  awful: 'Awful',
  poor: 'Poor',
  normal: 'Normal',
  good: 'Good',
  excellent: 'Excellent',
  masterwork: 'Masterwork',
  legendary: 'Legendary',
});

const W67_WEAPON_DAMAGE_MULT: Readonly<Record<LiveCombatQualityTier, number>> = Object.freeze({
  awful: 0.85,
  poor: 0.92,
  normal: 1.0,
  good: 1.08,
  excellent: 1.15,
  masterwork: 1.22,
  legendary: 1.35,
});

const W67_ARMOR_MITIGATION_BONUS: Readonly<Record<LiveCombatQualityTier, number>> = Object.freeze({
  awful: -0.04,
  poor: -0.02,
  normal: 0,
  good: 0.04,
  excellent: 0.07,
  masterwork: 0.1,
  legendary: 0.14,
});

const W67_BIONIC_INDEX_ORDER: readonly W67CanonicalBionic[] = [
  'bionic_heart',
  'bionic_spine',
  'bionic_eye',
  'bionic_arm',
  'bionic_leg',
  'archotech_neural_core',
  'archotech_spine',
] as const;

const W67_ROYALTY_RANK_ORDER: readonly LiveRoyaltyTitleRank[] = [
  'none',
  'yeoman',
  'acolyte',
  'knight',
  'praetor',
  'baron',
  'count',
] as const;

const W67_ROYALTY_COMPOSURE_BONUS: Readonly<Record<LiveRoyaltyTitleRank, number>> = Object.freeze({
  none: 0,
  yeoman: 0.015,
  acolyte: 0.025,
  knight: 0.04,
  praetor: 0.055,
  baron: 0.068,
  count: 0.08,
});

const W67_ROYALTY_LABELS: Readonly<Record<LiveRoyaltyTitleRank, string>> = Object.freeze({
  none: 'Commoner',
  yeoman: 'Yeoman',
  acolyte: 'Acolyte',
  knight: 'Knight',
  praetor: 'Praetor',
  baron: 'Baron',
  count: 'Count',
});

const W67_MAX_OUTGOING_DAMAGE_MULT = 1.65;
const W67_MIN_OUTGOING_DAMAGE_MULT = 0.65;
const W67_MAX_BIONIC_DAMAGE_MULT = 1.25;
const W67_MAX_BIONIC_MOVE_MULT = 1.28;
const W67_MAX_BIONIC_BLEED_RESIST = 0.35;
const W67_MAX_BIONIC_ACCURACY_BONUS = 0.14;
const W67_MIN_DEFENSIVE_FACTOR = 0.65;
const W67_MAX_DEFENSIVE_FACTOR = 1.35;
const W67_LETHAL_DAMAGE_FLOOR_RATIO = 0.25;
const W67_EMPTY_SUMMARY_LABELS: readonly string[] = Object.freeze([]);

function round4W67(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function makeIdentityLiveCombatSynergy(pawnId: string): ColonistLiveCombatSynergyBreakdown {
  return Object.freeze({
    pawnId,
    qualityWeaponTier: null,
    weaponDamageMult: 1,
    qualityArmorTier: null,
    armorMitigationBonus: 0,
    bionicDamageMult: 1,
    bionicMoveMult: 1,
    bionicBleedResist: 0,
    bionicAccuracyBonus: 0,
    geneIncomingDamageMult: 1,
    geneMeleeDamageMult: 1,
    genePainThresholdDelta: 0,
    royaltyTitle: 'none' as LiveRoyaltyTitleRank,
    royaltyComposureBonus: 0,
    combinedRangedDamageMult: 1,
    combinedMeleeDamageMult: 1,
    hasActiveSynergy: false,
    summaryLabels: W67_EMPTY_SUMMARY_LABELS,
  });
}

function unwrapW67LivingPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    let obj: Record<string, unknown> | null = null;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed.startsWith('{')) return null;
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } else if (typeof raw === 'object' && !Array.isArray(raw)) {
      obj = raw as Record<string, unknown>;
    }
    if (!obj) return null;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') {
        const innerTrim = obj.p.trim();
        if (!innerTrim.startsWith('{')) return null;
        const inner = JSON.parse(innerTrim) as unknown;
        return inner && typeof inner === 'object' && !Array.isArray(inner)
          ? (inner as Record<string, unknown>)
          : null;
      }
      if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
        return obj.p as Record<string, unknown>;
      }
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

function parseW67QualityTier(raw: unknown): LiveCombatQualityTier | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < W67_QUALITY_TIERS.length) {
    return W67_QUALITY_TIERS[raw];
  }
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    for (const tier of W67_QUALITY_TIERS) {
      if (tier === clean) return tier;
    }
  }
  return null;
}

function parseW67CraftCategory(raw: unknown): 'weapon' | 'armor' | null {
  if (raw === 0) return 'weapon';
  if (raw === 1) return 'armor';
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'weapon') return 'weapon';
    if (clean === 'armor') return 'armor';
  }
  return null;
}

function normalizeW67BionicId(raw: unknown): W67CanonicalBionic | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < W67_BIONIC_INDEX_ORDER.length) {
    return W67_BIONIC_INDEX_ORDER[raw];
  }
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'bionic_eye' || clean === 'bionic_eyes') return 'bionic_eye';
    if (clean === 'bionic_arm') return 'bionic_arm';
    if (clean === 'bionic_heart') return 'bionic_heart';
    if (clean === 'archotech_spine') return 'archotech_spine';
    if (clean === 'bionic_spine') return 'bionic_spine';
    if (clean === 'bionic_leg') return 'bionic_leg';
    if (clean === 'archotech_neural_core') return 'archotech_neural_core';
  }
  return null;
}

function parseW67RoyaltyRank(raw: unknown): LiveRoyaltyTitleRank {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < W67_ROYALTY_RANK_ORDER.length) {
    return W67_ROYALTY_RANK_ORDER[raw];
  }
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    for (const rank of W67_ROYALTY_RANK_ORDER) {
      if (rank === clean) return rank;
    }
  }
  return 'none';
}

function extractW67BiotechGenesInto(raw: unknown, out: Set<W67CombatGene>): void {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const mask = Math.floor(raw);
    if ((mask & (1 << 0)) !== 0) out.add('robust');
    if ((mask & (1 << 11)) !== 0) out.add('delicate');
    if ((mask & (1 << 12)) !== 0) out.add('strong_melee');
    if ((mask & (1 << 13)) !== 0) out.add('wimp');
    return;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        const clean = item.trim().toLowerCase();
        if (clean === 'robust') out.add('robust');
        else if (clean === 'strong_melee' || clean === 'strong_melee_damage') out.add('strong_melee');
        else if (clean === 'delicate') out.add('delicate');
        else if (clean === 'wimp') out.add('wimp');
      }
    }
    return;
  }
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'robust') out.add('robust');
    else if (clean === 'strong_melee' || clean === 'strong_melee_damage') out.add('strong_melee');
    else if (clean === 'delicate') out.add('delicate');
    else if (clean === 'wimp') out.add('wimp');
  }
}

function pickHigherW67Quality(
  a: LiveCombatQualityTier | null,
  b: LiveCombatQualityTier | null
): LiveCombatQualityTier | null {
  if (!a) return b;
  if (!b) return a;
  return W67_QUALITY_TIER_RANK[b] > W67_QUALITY_TIER_RANK[a] ? b : a;
}

function matchesW67LegacyTruncatedMedId(
  state: GameState,
  pawn: Pawn,
  recordId: string,
  recordName?: string
): boolean {
  if (recordId.length !== 20 || pawn.id.length <= 20 || !pawn.id.startsWith(recordId)) {
    return false;
  }
  const samePrefixPeers = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && p.id.startsWith(recordId)
  );
  if (samePrefixPeers.length <= 1) return true;
  if (recordName && recordName.trim().length > 0) {
    return pawn.name.trim().toLowerCase() === recordName.trim().toLowerCase();
  }
  return false;
}

function isColonistWearingAnyCombatArmor(state: GameState, pawn: Pawn): boolean {
  if (pawn.hasArmor) return true;
  if (pawn.helmet && HELMETS[pawn.helmet.kind] && pawn.helmet.condition > 0) return true;
  if (pawn.worn && pawn.worn.condition > 0) return true;
  if (pawn.workGear?.kind === 'vest' || pawn.workGear?.kind === 'mining') return true;
  if (hasLiveArmoryData(state)) {
    const lo = getPawnPowerArmorLoadout(state, pawn.id);
    if (lo && lo.armor.length > 0) return true;
  }
  return false;
}

function readW67MedQualForColonist(
  state: GameState,
  pawn: Pawn,
  rawMedQual: unknown
): {
  qualityWeaponTier: LiveCombatQualityTier | null;
  qualityArmorTier: LiveCombatQualityTier | null;
  bionics: Set<W67CanonicalBionic>;
} {
  const bionics = new Set<W67CanonicalBionic>();
  const payload = unwrapW67LivingPayload(rawMedQual);
  if (!payload) {
    return { qualityWeaponTier: null, qualityArmorTier: null, bionics };
  }

  // 1. Read bionic organs (exact full 32-char ID match first; safe 20-char Wave 61 fallback only if needed)
  let foundExactBionics = false;
  const collectImplantList = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const norm = normalizeW67BionicId(item);
      if (norm) bionics.add(norm);
    }
  };

  if (Array.isArray(payload.bi)) {
    for (const row of payload.bi) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const recId = typeof row[0] === 'string' ? row[0] : '';
      if (recId === pawn.id) {
        collectImplantList(row[2]);
        foundExactBionics = true;
      }
    }
    if (!foundExactBionics) {
      for (const row of payload.bi) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const recId = typeof row[0] === 'string' ? row[0] : '';
        const recName = typeof row[1] === 'string' ? row[1] : undefined;
        if (matchesW67LegacyTruncatedMedId(state, pawn, recId, recName)) {
          collectImplantList(row[2]);
          break;
        }
      }
    }
  }

  const richBionicLists = [payload.bionicLoadouts, payload.bionics];
  for (const list of richBionicLists) {
    if (!Array.isArray(list)) continue;
    let exactInList = false;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const recId =
        typeof rec.colonistId === 'string'
          ? rec.colonistId
          : typeof rec.pawnId === 'string'
            ? rec.pawnId
            : typeof rec.id === 'string'
              ? rec.id
              : '';
      if (recId === pawn.id) {
        collectImplantList(rec.implants);
        exactInList = true;
      }
    }
    if (!exactInList && !foundExactBionics) {
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const recId =
          typeof rec.colonistId === 'string'
            ? rec.colonistId
            : typeof rec.pawnId === 'string'
              ? rec.pawnId
              : typeof rec.id === 'string'
                ? rec.id
                : '';
        const recName = typeof rec.colonistName === 'string' ? rec.colonistName : undefined;
        if (matchesW67LegacyTruncatedMedId(state, pawn, recId, recName)) {
          collectImplantList(rec.implants);
          break;
        }
      }
    }
  }

  if (payload.colonistBionics && typeof payload.colonistBionics === 'object' && !Array.isArray(payload.colonistBionics)) {
    const map = payload.colonistBionics as Record<string, unknown>;
    if (pawn.id in map) {
      collectImplantList(map[pawn.id]);
    }
  }

  // 2. Read crafted weapon & armor 7-tier quality (per-colonist explicit takes priority over colony-wide pool)
  let explicitWeapon: LiveCombatQualityTier | null = null;
  let explicitArmor: LiveCombatQualityTier | null = null;
  let colonyWeapon: LiveCombatQualityTier | null = null;
  let colonyArmor: LiveCombatQualityTier | null = null;

  const inspectGearObj = (gear: Record<string, unknown>) => {
    const wTier = parseW67QualityTier(gear.weaponQuality ?? gear.weaponTier ?? gear.weapon);
    if (wTier) explicitWeapon = pickHigherW67Quality(explicitWeapon, wTier);
    if (gear.armorEquipped !== false && gear.equipped !== false) {
      const aTier = parseW67QualityTier(gear.armorQuality ?? gear.armorTier ?? gear.armor);
      if (aTier) explicitArmor = pickHigherW67Quality(explicitArmor, aTier);
    }
  };

  for (const mapKey of ['colonistGear', 'equippedQuality', 'gearQuality', 'loadouts'] as const) {
    const container = payload[mapKey];
    if (!container) continue;
    if (Array.isArray(container)) {
      for (const entry of container) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const recId =
          typeof rec.colonistId === 'string'
            ? rec.colonistId
            : typeof rec.pawnId === 'string'
              ? rec.pawnId
              : typeof rec.id === 'string'
                ? rec.id
                : '';
        if (recId === pawn.id) {
          inspectGearObj(rec);
        }
      }
    } else if (typeof container === 'object') {
      const map = container as Record<string, unknown>;
      const own = map[pawn.id];
      if (own && typeof own === 'object' && !Array.isArray(own)) {
        inspectGearObj(own as Record<string, unknown>);
      }
    }
  }

  // Compact per-colonist gear tuples: eq: Array<[colonistId, weaponQualIdxOrName, armorQualIdxOrName]>
  if (Array.isArray(payload.eq)) {
    for (const row of payload.eq) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const recId = typeof row[0] === 'string' ? row[0] : '';
      if (recId !== pawn.id) continue;
      const wTier = parseW67QualityTier(row[1]);
      if (wTier) explicitWeapon = pickHigherW67Quality(explicitWeapon, wTier);
      if (row.length >= 3) {
        const aTier = parseW67QualityTier(row[2]);
        if (aTier) explicitArmor = pickHigherW67Quality(explicitArmor, aTier);
      }
    }
  }

  // Crafted items list (rich or compact): craftedItems / items / it
  for (const listKey of ['craftedItems', 'items', 'it'] as const) {
    const list = payload[listKey];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (Array.isArray(entry) && entry.length >= 2) {
        const cat = parseW67CraftCategory(entry[0]);
        const tier = parseW67QualityTier(entry[1]);
        const ownerId = typeof entry[2] === 'string' && entry[2].length > 0 ? entry[2] : null;
        if (!cat || !tier) continue;
        if (ownerId) {
          if (ownerId === pawn.id) {
            if (cat === 'weapon') explicitWeapon = pickHigherW67Quality(explicitWeapon, tier);
            else explicitArmor = pickHigherW67Quality(explicitArmor, tier);
          }
        } else {
          if (cat === 'weapon') colonyWeapon = pickHigherW67Quality(colonyWeapon, tier);
          else colonyArmor = pickHigherW67Quality(colonyArmor, tier);
        }
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        if (rec.equipped === false) continue;
        const cat = parseW67CraftCategory(rec.itemCategory ?? rec.category ?? rec.kind);
        const tier = parseW67QualityTier(rec.quality ?? rec.qualityTier ?? rec.tier);
        const ownerRaw = rec.colonistId ?? rec.ownerId ?? rec.equippedBy ?? rec.holderId;
        const ownerId = typeof ownerRaw === 'string' && ownerRaw.length > 0 ? ownerRaw : null;
        if (!cat || !tier) continue;
        if (ownerId) {
          if (ownerId === pawn.id) {
            if (cat === 'weapon') explicitWeapon = pickHigherW67Quality(explicitWeapon, tier);
            else explicitArmor = pickHigherW67Quality(explicitArmor, tier);
          }
        } else {
          if (cat === 'weapon') colonyWeapon = pickHigherW67Quality(colonyWeapon, tier);
          else colonyArmor = pickHigherW67Quality(colonyArmor, tier);
        }
      }
    }
  }

  // Canonical Wave 61/62 artworks compact (`aw`) & rich (`artWorks`)
  if (Array.isArray(payload.aw)) {
    for (const row of payload.aw) {
      if (!Array.isArray(row) || row.length < 4) continue;
      const cat = parseW67CraftCategory(row[2]);
      const tier = parseW67QualityTier(row[3]);
      if (!cat || !tier) continue;
      const ownerId = typeof row[9] === 'string' && row[9].length > 0 ? row[9] : null;
      if (ownerId) {
        if (ownerId === pawn.id) {
          if (cat === 'weapon') explicitWeapon = pickHigherW67Quality(explicitWeapon, tier);
          else explicitArmor = pickHigherW67Quality(explicitArmor, tier);
        }
      } else {
        if (cat === 'weapon') colonyWeapon = pickHigherW67Quality(colonyWeapon, tier);
        else colonyArmor = pickHigherW67Quality(colonyArmor, tier);
      }
    }
  }

  if (Array.isArray(payload.artWorks)) {
    for (const entry of payload.artWorks) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const cat = parseW67CraftCategory(rec.itemCategory ?? rec.category);
      const tier = parseW67QualityTier(rec.quality);
      if (!cat || !tier) continue;
      const ownerRaw = rec.colonistId ?? rec.ownerId ?? rec.equippedBy;
      const ownerId = typeof ownerRaw === 'string' && ownerRaw.length > 0 ? ownerRaw : null;
      if (ownerId) {
        if (ownerId === pawn.id) {
          if (cat === 'weapon') explicitWeapon = pickHigherW67Quality(explicitWeapon, tier);
          else explicitArmor = pickHigherW67Quality(explicitArmor, tier);
        }
      } else {
        if (cat === 'weapon') colonyWeapon = pickHigherW67Quality(colonyWeapon, tier);
        else colonyArmor = pickHigherW67Quality(colonyArmor, tier);
      }
    }
  }

  const qualityWeaponTier =
    explicitWeapon ?? (pawn.weapon !== 'fists' ? colonyWeapon : null);
  const qualityArmorTier =
    explicitArmor ?? (isColonistWearingAnyCombatArmor(state, pawn) ? colonyArmor : null);

  return { qualityWeaponTier, qualityArmorTier, bionics };
}

function readW67BiotechGenesForColonist(pawnId: string, rawBiotech: unknown): Set<W67CombatGene> {
  const genes = new Set<W67CombatGene>();
  const payload = unwrapW67LivingPayload(rawBiotech);
  if (!payload) return genes;

  // Compact `co` tuples: [id, name, xenotypeName, endogenesMaskOrArr, xenogenesMaskOrArr, ...]
  if (Array.isArray(payload.co)) {
    for (const row of payload.co) {
      if (!Array.isArray(row) || row.length < 5) continue;
      if (typeof row[0] !== 'string' || row[0] !== pawnId) continue;
      if (row.length >= 9 && typeof row[8] === 'number' && Number.isFinite(row[8])) {
        const flags = Math.floor(row[8]);
        if ((flags & 1) === 0) continue;
      }
      extractW67BiotechGenesInto(row[3], genes);
      extractW67BiotechGenesInto(row[4], genes);
    }
  }

  // Rich `colonists` array
  if (Array.isArray(payload.colonists)) {
    for (const entry of payload.colonists) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const recId =
        typeof rec.id === 'string'
          ? rec.id
          : typeof rec.colonistId === 'string'
            ? rec.colonistId
            : typeof rec.pawnId === 'string'
              ? rec.pawnId
              : '';
      if (recId !== pawnId) continue;
      if (rec.alive === false) continue;
      extractW67BiotechGenesInto(rec.endogenes, genes);
      extractW67BiotechGenesInto(rec.xenogenes, genes);
      extractW67BiotechGenesInto(rec.genes, genes);
    }
  }

  // Optional direct map `colonistGenes`
  if (
    payload.colonistGenes &&
    typeof payload.colonistGenes === 'object' &&
    !Array.isArray(payload.colonistGenes)
  ) {
    const map = payload.colonistGenes as Record<string, unknown>;
    const own = map[pawnId];
    if (own && typeof own === 'object' && !Array.isArray(own)) {
      const rec = own as Record<string, unknown>;
      extractW67BiotechGenesInto(rec.endogenes, genes);
      extractW67BiotechGenesInto(rec.xenogenes, genes);
      extractW67BiotechGenesInto(rec.genes, genes);
    } else if (own !== undefined) {
      extractW67BiotechGenesInto(own, genes);
    }
  }

  return genes;
}

function readW67RoyaltyTitleForColonist(pawnId: string, rawRoyalty: unknown): LiveRoyaltyTitleRank {
  const payload = unwrapW67LivingPayload(rawRoyalty);
  if (!payload) return 'none';

  let best: LiveRoyaltyTitleRank = 'none';
  const promote = (candidate: LiveRoyaltyTitleRank) => {
    if (W67_ROYALTY_RANK_ORDER.indexOf(candidate) > W67_ROYALTY_RANK_ORDER.indexOf(best)) {
      best = candidate;
    }
  };

  // Compact `nb` tuples: [id, name, rankIdxOrName, ...]
  if (Array.isArray(payload.nb)) {
    for (const row of payload.nb) {
      if (!Array.isArray(row) || row.length < 3) continue;
      if (typeof row[0] !== 'string' || row[0] !== pawnId) continue;
      promote(parseW67RoyaltyRank(row[2]));
    }
  }

  // Rich `colonists` or `nobles` arrays
  for (const key of ['colonists', 'nobles'] as const) {
    const list = payload[key];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const recId =
        typeof rec.id === 'string'
          ? rec.id
          : typeof rec.colonistId === 'string'
            ? rec.colonistId
            : typeof rec.pawnId === 'string'
              ? rec.pawnId
              : '';
      if (recId !== pawnId) continue;
      promote(parseW67RoyaltyRank(rec.title ?? rec.rank));
    }
  }

  // Optional direct map `titles`
  if (payload.titles && typeof payload.titles === 'object' && !Array.isArray(payload.titles)) {
    const map = payload.titles as Record<string, unknown>;
    if (pawnId in map) {
      promote(parseW67RoyaltyRank(map[pawnId]));
    }
  }

  return best;
}

/**
 * Pure read-only Cross-DLC live combat synergy breakdown for a colonist.
 * Reads defensively from `state.livingExpansion` (`rimworldMedQual`, `biotechXeno`,
 * `royaltyPsycasts`) across both rich and compact wire formats with zero mutation,
 * zero bridge imports, zero non-deterministic RNG, full 32-char `uid('col')` support,
 * and strict exact identity (`1.0` / `0`) when DLC records are absent or for non-colonists.
 */
export function getColonistLiveCombatSynergyBreakdown(
  state: GameState,
  pawnId: string
): ColonistLiveCombatSynergyBreakdown {
  if (!state || !pawnId) return makeIdentityLiveCombatSynergy(pawnId || '');
  const le = (state as W67LivingExpansionState).livingExpansion;
  if (!le || (!le.rimworldMedQual && !le.biotechXeno && !le.royaltyPsycasts)) {
    return makeIdentityLiveCombatSynergy(pawnId);
  }
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn || pawn.faction !== 'colony') {
    return makeIdentityLiveCombatSynergy(pawnId);
  }

  const med = readW67MedQualForColonist(state, pawn, le.rimworldMedQual);
  const genes = readW67BiotechGenesForColonist(pawn.id, le.biotechXeno);
  const royaltyTitle = readW67RoyaltyTitleForColonist(pawn.id, le.royaltyPsycasts);

  const summaryLabels: string[] = [];

  // 1. 7-tier weapon quality
  const qualityWeaponTier = med.qualityWeaponTier;
  const weaponDamageMult = qualityWeaponTier ? W67_WEAPON_DAMAGE_MULT[qualityWeaponTier] : 1;
  if (qualityWeaponTier && weaponDamageMult !== 1) {
    const pct = Math.round((weaponDamageMult - 1) * 100);
    summaryLabels.push(
      `${W67_QUALITY_LABELS[qualityWeaponTier]} Weapon (${pct > 0 ? `+${pct}` : pct}% damage)`
    );
  }

  // 2. 7-tier armor quality
  const qualityArmorTier = med.qualityArmorTier;
  const armorMitigationBonus = qualityArmorTier ? W67_ARMOR_MITIGATION_BONUS[qualityArmorTier] : 0;
  if (qualityArmorTier && armorMitigationBonus !== 0) {
    const pct = Math.round(armorMitigationBonus * 100);
    summaryLabels.push(
      `${W67_QUALITY_LABELS[qualityArmorTier]} Armor (${pct > 0 ? `+${pct}` : pct}% mitigation)`
    );
  }

  // 3. Bionic organs (bounded)
  let bionicDmgAdd = 0;
  let bionicMoveAdd = 0;
  let bionicBleedAdd = 0;
  let bionicAccAdd = 0;
  if (med.bionics.has('bionic_eye')) {
    bionicDmgAdd += 0.07;
    bionicAccAdd += 0.08;
    summaryLabels.push('Bionic Eye (+7% damage, +8% aim)');
  }
  if (med.bionics.has('bionic_arm')) {
    bionicDmgAdd += 0.1;
    bionicAccAdd += 0.03;
    summaryLabels.push('Bionic Arm (+10% damage)');
  }
  if (med.bionics.has('bionic_heart')) {
    bionicMoveAdd += 0.08;
    bionicBleedAdd += 0.18;
    summaryLabels.push('Bionic Heart (-18% bleeding, +8% speed)');
  }
  if (med.bionics.has('archotech_spine')) {
    bionicMoveAdd += 0.16;
    bionicDmgAdd += 0.05;
    bionicBleedAdd += 0.08;
    summaryLabels.push('Archotech Spine (+16% speed, +5% damage)');
  }
  if (med.bionics.has('bionic_spine')) {
    bionicMoveAdd += 0.1;
    bionicDmgAdd += 0.03;
    summaryLabels.push('Bionic Spine (+10% speed, +3% damage)');
  }
  if (med.bionics.has('bionic_leg')) {
    bionicMoveAdd += 0.12;
    summaryLabels.push('Bionic Leg (+12% speed)');
  }
  if (med.bionics.has('archotech_neural_core')) {
    bionicDmgAdd += 0.06;
    bionicAccAdd += 0.06;
    bionicMoveAdd += 0.06;
    bionicBleedAdd += 0.08;
    summaryLabels.push('Archotech Neural Core (+6% damage, +6% speed)');
  }

  const bionicDamageMult =
    bionicDmgAdd > 0 ? round4W67(Math.min(W67_MAX_BIONIC_DAMAGE_MULT, 1 + bionicDmgAdd)) : 1;
  const bionicMoveMult =
    bionicMoveAdd > 0 ? round4W67(Math.min(W67_MAX_BIONIC_MOVE_MULT, 1 + bionicMoveAdd)) : 1;
  const bionicBleedResist =
    bionicBleedAdd > 0 ? round4W67(Math.min(W67_MAX_BIONIC_BLEED_RESIST, bionicBleedAdd)) : 0;
  const bionicAccuracyBonus =
    bionicAccAdd > 0 ? round4W67(Math.min(W67_MAX_BIONIC_ACCURACY_BONUS, bionicAccAdd)) : 0;

  // 4. Biotech combat xenogenes
  let geneIncomingDelta = 0;
  if (genes.has('robust')) {
    geneIncomingDelta -= 0.15;
    summaryLabels.push('Robust Gene (-15% incoming damage)');
  }
  if (genes.has('delicate')) {
    geneIncomingDelta += 0.15;
    summaryLabels.push('Delicate Gene (+15% incoming damage)');
  }
  const geneIncomingDamageMult = geneIncomingDelta !== 0 ? round4W67(1 + geneIncomingDelta) : 1;

  const geneMeleeDamageMult = genes.has('strong_melee') ? 1.2 : 1;
  if (geneMeleeDamageMult !== 1) {
    summaryLabels.push('Strong Melee Gene (+20% melee damage)');
  }

  const genePainThresholdDelta = genes.has('wimp') ? -0.3 : 0;
  if (genePainThresholdDelta !== 0) {
    summaryLabels.push('Wimp Gene (low pain threshold)');
  }

  // 5. Imperial Royalty composure (+0..+8%)
  const royaltyComposureBonus = W67_ROYALTY_COMPOSURE_BONUS[royaltyTitle] ?? 0;
  if (royaltyComposureBonus > 0) {
    const pct = Math.round(royaltyComposureBonus * 1000) / 10;
    summaryLabels.push(`Imperial ${W67_ROYALTY_LABELS[royaltyTitle]} (+${pct}% composure)`);
  }

  const hasActiveSynergy =
    weaponDamageMult !== 1 ||
    armorMitigationBonus !== 0 ||
    bionicDamageMult !== 1 ||
    bionicMoveMult !== 1 ||
    bionicBleedResist !== 0 ||
    bionicAccuracyBonus !== 0 ||
    geneIncomingDamageMult !== 1 ||
    geneMeleeDamageMult !== 1 ||
    genePainThresholdDelta !== 0 ||
    royaltyComposureBonus !== 0;

  if (!hasActiveSynergy) {
    return Object.freeze({
      pawnId: pawn.id,
      qualityWeaponTier,
      weaponDamageMult: 1,
      qualityArmorTier,
      armorMitigationBonus: 0,
      bionicDamageMult: 1,
      bionicMoveMult: 1,
      bionicBleedResist: 0,
      bionicAccuracyBonus: 0,
      geneIncomingDamageMult: 1,
      geneMeleeDamageMult: 1,
      genePainThresholdDelta: 0,
      royaltyTitle,
      royaltyComposureBonus: 0,
      combinedRangedDamageMult: 1,
      combinedMeleeDamageMult: 1,
      hasActiveSynergy: false,
      summaryLabels: W67_EMPTY_SUMMARY_LABELS,
    });
  }

  const rawRangedMult = weaponDamageMult * bionicDamageMult * (1 + royaltyComposureBonus);
  const combinedRangedDamageMult = round4W67(
    Math.min(W67_MAX_OUTGOING_DAMAGE_MULT, Math.max(W67_MIN_OUTGOING_DAMAGE_MULT, rawRangedMult))
  );
  const rawMeleeMult =
    weaponDamageMult * bionicDamageMult * geneMeleeDamageMult * (1 + royaltyComposureBonus);
  const combinedMeleeDamageMult = round4W67(
    Math.min(W67_MAX_OUTGOING_DAMAGE_MULT, Math.max(W67_MIN_OUTGOING_DAMAGE_MULT, rawMeleeMult))
  );

  return Object.freeze({
    pawnId: pawn.id,
    qualityWeaponTier,
    weaponDamageMult,
    qualityArmorTier,
    armorMitigationBonus,
    bionicDamageMult,
    bionicMoveMult,
    bionicBleedResist,
    bionicAccuracyBonus,
    geneIncomingDamageMult,
    geneMeleeDamageMult,
    genePainThresholdDelta,
    royaltyTitle,
    royaltyComposureBonus,
    combinedRangedDamageMult,
    combinedMeleeDamageMult,
    hasActiveSynergy: true,
    summaryLabels: Object.freeze(summaryLabels),
  });
}

// ── END WAVE 67 LIVE QUALITY, BIONICS, BIOTECH GENES & ROYALTY COMBAT SYNERGY ──

/**
 * Pure unified RimWorld-style combat armor & headgear breakdown for any pawn.
 * Combines:
 *  - Worn coat layer (`pawn.worn`: Patch Coat +6%, Sun Wrap +5%, Quilted Parka +14%; halved if tattered < 50% condition)
 *  - Best non-stacking torso armor (`hasArmor` Composite/Flak Vest +35%, `mining` +25% while mining / +10% otherwise, `vest` Padded Vest +12%)
 *  - Craftable helmet (`pawn.helmet`: Reinforced Hood +6%, Steel Helmet +16%, Tactical Flak Helmet +24%, +4% good / +8% masterwork; halved if < 50% condition)
 * Smooth multiplicative diminishing-returns combination capped strictly at 62% max reduction.
 */
export function computePawnCombatArmor(
  _state: GameState | null | undefined,
  pawn: Pawn
): CombatArmorBreakdown {
  const breakdown: string[] = [];

  // 1. Worn Coat Layer (pawn.worn)
  let coatArmorPct = 0;
  if (pawn.worn && pawn.worn.condition > 0) {
    const kind = coatType(pawn.worn);
    const base = COAT_ARMOR_PCT[kind] ?? 6;
    const tattered = pawn.worn.condition < 50;
    coatArmorPct = Math.round((tattered ? base * 0.5 : base) * 100) / 100;
    const label =
      kind === 'parka' ? 'Quilted Parka' : kind === 'wrap' ? 'Sun Wrap' : 'Patch Coat';
    breakdown.push(`${label}${tattered ? ' [tattered]' : ''} (+${coatArmorPct}%)`);
  }

  // 2. Torso / Work Gear Body Armor (non-stacking: best single torso armor wins)
  let vestArmorPct = 0;
  let vestLabel = '';
  if (pawn.hasArmor) {
    vestArmorPct = 35;
    vestLabel = 'Flak Vest (+35%)';
  }
  if (pawn.workGear?.kind === 'mining') {
    const miningPct = pawn.job?.type === 'mine' ? 25 : 10;
    if (miningPct > vestArmorPct) {
      vestArmorPct = miningPct;
      vestLabel =
        pawn.job?.type === 'mine'
          ? `Miner's Armor [mining] (+${miningPct}%)`
          : `Miner's Armor (+${miningPct}%)`;
    }
  } else if (pawn.workGear?.kind === 'vest') {
    if (12 > vestArmorPct) {
      vestArmorPct = 12;
      vestLabel = 'Padded Vest (+12%)';
    }
  }
  if (vestLabel) breakdown.push(vestLabel);

  // Combined body armor (coat + best torso armor) via multiplicative layer checks
  const bodyArmorPct =
    Math.round((1 - (1 - coatArmorPct / 100) * (1 - vestArmorPct / 100)) * 10000) / 100;

  // 3. Craftable Helmet Layer (pawn.helmet)
  let helmetArmorPct = 0;
  let headshotMitigationPct = 0;
  let combatAccuracyBonus = 0;
  if (pawn.helmet && HELMETS[pawn.helmet.kind] && pawn.helmet.condition > 0) {
    const def = HELMETS[pawn.helmet.kind];
    const qualityBonus = HELMET_QUALITY_ARMOR_BONUS[pawn.helmet.quality] ?? 0;
    const damaged = pawn.helmet.condition < 50;
    const condMult = damaged ? 0.5 : 1;
    helmetArmorPct = Math.round((def.armorPct + qualityBonus) * condMult * 100) / 100;
    headshotMitigationPct = Math.round(def.headshotMitigationPct * condMult * 100) / 100;
    combatAccuracyBonus = Math.round(def.accuracyBonus * condMult * 10000) / 10000;
    const qTag = pawn.helmet.quality !== 'normal' ? `${pawn.helmet.quality}, ` : '';
    const dTag = damaged ? ' [damaged]' : '';
    breakdown.push(`${def.name}${dTag} (${qTag}+${helmetArmorPct}%)`);
  }

  // Smooth RimWorld multiplicative diminishing-returns cap at 62%
  const rawCombinedPct =
    (1 - (1 - coatArmorPct / 100) * (1 - vestArmorPct / 100) * (1 - helmetArmorPct / 100)) * 100;
  const totalArmorPct = Math.min(MAX_COMBAT_ARMOR_PCT, Math.round(rawCombinedPct * 100) / 100);

  return {
    bodyArmorPct,
    coatArmorPct,
    vestArmorPct,
    helmetArmorPct,
    totalArmorPct,
    headshotMitigationPct,
    combatAccuracyBonus,
    breakdown,
  };
}

function fireWeapon(state: GameState, attacker: Pawn, target: Pawn) {
  const w = WEAPONS[attacker.weapon];
  if (hasLiveArmoryData(state)) {
    const attackerLoadout = getPawnPowerArmorLoadout(state, attacker.id);
    if (attackerLoadout) {
      if (attackerLoadout.stunTicks > 0) {
        return;
      }
      if (!w.melee && attackerLoadout.shieldBelt !== null) {
        attacker.attackCooldown = Math.max(attacker.attackCooldown, 0.5);
        addFloatingText(state, attacker.x, attacker.y - 0.5, 'Shield: melee only', '#38bdf8');
        return;
      }
    }
  }
  if (!w.melee && !hasLineOfSight(state, attacker.x, attacker.y, target.x, target.y)) {
    return;
  }
  const rallyMult =
    attacker.faction === 'colony' && state.rallyUntil && state.rallyUntil > state.gameTime ? 0.78 : 1;
  const edictMult = attacker.faction === 'colony' && state.activeEdict === 'martial_law' ? 0.88 : 1;
  const speedMult = (attacker.trait === 'Trigger-Happy' ? 0.75 : 1) * rallyMult * edictMult;
  attacker.attackCooldown = w.cooldown * speedMult;
  attacker.facing = Math.atan2(target.y - attacker.y, target.x - attacker.x);

  const impair = getPawnImpairment(attacker);
  const attackerArmor = computePawnCombatArmor(state, attacker);
  const attackerSynergy =
    attacker.faction === 'colony' ? getColonistLiveCombatSynergyBreakdown(state, attacker.id) : null;

  if (w.melee) {
    const skillBonus =
      (attacker.skills.melee - 5) * 0.025 +
      fitBonus(state, attacker) +
      attackerArmor.combatAccuracyBonus * 0.5 +
      (attackerSynergy?.hasActiveSynergy ? attackerSynergy.bionicAccuracyBonus * 0.5 : 0);
    const hitChance = Math.min(0.95, Math.max(0.35, (w.accuracy + skillBonus) * impair.accuracyMult));
    const meleeDmg =
      attackerSynergy?.hasActiveSynergy && attackerSynergy.combinedMeleeDamageMult !== 1
        ? Math.max(1, Math.round(w.damage * attackerSynergy.combinedMeleeDamageMult))
        : w.damage;
    sound.play('hit');
    if (simulationRandom() <= hitChance) {
      applyDamageToPawn(
        state,
        target,
        meleeDmg,
        attacker.weapon === 'knife',
        attacker.weapon === 'knife' ? 'Blade laceration' : 'Blunt trauma',
        attacker.id
      );
    } else {
      addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
    }
    return;
  }

  sound.play(
    attacker.weapon === 'charge_rifle' ? 'charge' : attacker.weapon === 'bow' ? 'bow' : 'shoot'
  );
  const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
  const cover = computeCoverBonus(state, target, attacker.x, attacker.y);
  const skillBonus =
    (attacker.skills.shooting - 5) * 0.025 +
    fitBonus(state, attacker) +
    attackerArmor.combatAccuracyBonus +
    (attackerSynergy?.hasActiveSynergy ? attackerSynergy.bionicAccuracyBonus : 0);
  const assist=spottingBonus(state,attacker,target);
  const base=w.accuracy + skillBonus - cover * 0.55 - dist * 0.015;
  const chance=(bonus:number)=>Math.min(0.94,Math.max(0.18,(base+bonus)*impair.accuracyMult));
  const roll=simulationRandom();
  const willHit=roll<=chance(assist);
  if (willHit && assist && roll>chance(0)) {
    const spotter=state.pawns.find(p=>p.id===target.fireCall!.from);
    if (spotter) addFloatingText(state,attacker.x,attacker.y-1.15,'Spotter · '+spotter.name,'#a0e9de');
  }
  if (isCampColonist(attacker) && (target.faction==='raider' || target.faction==='animal')) {
    target.fireCall={from:attacker.id,time:state.gameTime,x:target.x,y:target.y};
  }
  const isCrit = willHit && attacker.skills.shooting >= 8 && simulationRandom() < 0.18;
  const rangedBaseDmg =
    attackerSynergy?.hasActiveSynergy && attackerSynergy.combinedRangedDamageMult !== 1
      ? Math.max(1, Math.round(w.damage * attackerSynergy.combinedRangedDamageMult))
      : w.damage;
  const finalDmg = willHit ? (isCrit ? Math.round(rangedBaseDmg * 1.6) : rangedBaseDmg) : 0;
  if (isCrit) {
    addFloatingText(state, attacker.x, attacker.y - 0.65, 'CRIT!', '#facc15');
    maybeLevelSkill(state, attacker, 'shooting', 0.35);
  }
  const jitter = willHit ? 0.12 : 0.95;
  const aimX = target.x + (simulationRandom() - 0.5) * jitter;
  const aimY = target.y + (simulationRandom() - 0.5) * jitter;
  const angle = Math.atan2(aimY - attacker.y, aimX - attacker.x);

  spawnParticles(state, attacker.x + Math.cos(angle) * 0.4, attacker.y + Math.sin(angle) * 0.4, '#fef08a', 3, 1.5);

  state.projectiles.push({
    id: uid('proj'),
    x: attacker.x,
    y: attacker.y,
    prevX: attacker.x,
    prevY: attacker.y,
    vx: Math.cos(angle) * w.projectileSpeed,
    vy: Math.sin(angle) * w.projectileSpeed,
    targetX: aimX,
    targetY: aimY,
    damage: finalDmg,
    ...(isCrit ? { isCrit: true } : {}),
    sourceFaction: attacker.faction,
    sourceId: attacker.id,
    color: isCrit ? '#facc15' : w.color,
    life: Math.min(1.4, (dist + 2) / w.projectileSpeed),
  });
}

function applyLimbDamage(
  target: Pawn,
  damage: number,
  causeBleed: boolean,
  injuryLabel: string,
  headshotMitigationPct = 0
) {
  if (target.faction !== 'colony' && !target.bodyParts) return;
  if (!target.bodyParts) target.bodyParts = createHealthyBodyParts(target.maxHp);
  const roll = simulationRandom();
  const slot: BodyPartSlot =
    roll < 0.32
      ? 'torso'
      : roll < 0.5
        ? 'left_arm'
        : roll < 0.68
          ? 'right_arm'
          : roll < 0.81
            ? 'left_leg'
            : roll < 0.93
              ? 'right_leg'
              : 'head';
  const part = target.bodyParts[slot];
  if (!part) return;
  const headMult = slot === 'head' && headshotMitigationPct > 0 ? Math.max(0.2, 1 - headshotMitigationPct / 100) : 1;
  part.hp = Math.max(0, Math.round(part.hp - damage * 0.65 * headMult));
  const ratio = part.hp / Math.max(1, part.maxHp);
  part.status = ratio <= 0.25 ? 'critical' : ratio <= 0.6 ? 'wounded' : 'bruised';
  part.injuryLabel = injuryLabel;
  part.treated = false;
  part.treatedBy = undefined;
  if (causeBleed || damage >= 14) {
    const limbBleedAdd = Math.max(0.05, Math.round(0.25 * headMult * 100) / 100);
    part.bleeding = Math.min(1.2, (part.bleeding ?? 0) + limbBleedAdd);
  }
}

export function grantTechDiscoveryBoost(state: GameState, techId: TechId, reason: string, pct = 0.2) {
  if (state.research.unlocked[techId]) return;
  if (!state.discoveryFlags) state.discoveryFlags = {};
  if (state.discoveryFlags[techId]) return;
  const def = TECH_TREE.find((t) => t.id === techId);
  if (!def) return;
  state.discoveryFlags[techId] = reason;
  const bonus = Math.round(def.cost * pct);
  state.research.progress[techId] = Math.min(def.cost - 1, (state.research.progress[techId] ?? 0) + bonus);
  addAlert(
    state,
    `Research Insight: ${def.name}`,
    `${reason} (+${Math.round(pct * 100)}% progress on ${def.name}!)`,
    'good'
  );
  sound.play('research');
}

// Only called when an active hostile leaves combat. A second hit on a
// prisoner must not settle the encounter (or credit the shooter) again.
function finishDefense(
  state: GameState,
  last: Pawn,
  outcome: 'killed' | 'downed' | 'fled' | 'tribute' | 'withdrew',
  sourceId?: string
) {
  if (state.pawns.some(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
  )) return;

  state.pendingRaidNegotiation = null;
  if (outcome === 'tribute') {
    if (state.pawns.some(p => !p.dead && isWithdrawingUnderTruce(p))) return;
    addAlert(state, 'Raiders Withdrew', 'The raiders left the map with your silver tribute.', 'info');
    return;
  }

  if (outcome === 'withdrew') {
    addAlert(state, 'Threat Passed', 'The attackers found no one left at camp and moved on.', 'info');
    return;
  }

  state.raidsDefeated += 1;
  const before = state.research.progress.armory ?? 0;
  if (outcome === 'killed') {
    grantTechDiscoveryBoost(state, 'armory', 'Salvaged enemy battlefield gear', 0.2);
    if (state.raidsDefeated >= 2) {
      grantTechDiscoveryBoost(state, 'precision_turrets', 'Studied two enemy assault patterns', 0.15);
    }
  }
  const gained = (state.research.progress.armory ?? 0) - before;
  const aftermath = gained > 0 ? ` Salvaged gear added ${gained} RP to Composite Armory.` : '';
  const ending = outcome === 'fled'
    ? `${last.name} fled the map.`
    : outcome === 'downed'
      ? `${last.name} went down alive.`
      : `${last.name} fell.`;
  addAlert(
    state,
    outcome === 'killed' ? 'Threat Defeated!' : 'Raid Repelled!',
    `${ending} No active hostiles remain. Check the wounded.`,
    'good', last.x, last.y
  );

  for (const c of state.pawns) {
    if (!isCampColonist(c) || isPawnAway(state, c)) continue;
    // Only the actual source of the final hit earns personal credit.
    // A turret, trap, visitor or a fleeing enemy can also end a battle.
    const account = c.id === sourceId
      ? `${c.name} brought down ${last.name} and held ${state.colonyName}.`
      : `${c.name} survived the attack on ${state.colonyName}. ${ending}`;
    const boost = outcome !== 'killed' ? 0 : c.trait === 'Bloodlust' ? 14 : 8;
    if (boost) {
      addThought(c, 'raid_won', 'Defended colony', boost, 120, state.gameTime);
      setSpeechBubble(c, '🎉', state.gameTime, 3.5);
    }
    addPawnMemory(state, c, {
      kind: 'raid_survived',
      moodDelta: boost,
      durationSec: 6 * SECONDS_PER_DAY,
      summary: account + aftermath,
    });
  }

  maybeCreatePostRaidProposal(state, last);
}

export function applyDamageToPawn(
  state: GameState,
  target: Pawn,
  rawDamage: number,
  causeBleed: boolean,
  injuryLabel = 'Gunshot wound',
  sourceId?: string,
  options?: ApplyDamageArmorOptions
) {
  if (target.dead || !isAtCamp(target) || isWithdrawingUnderTruce(target)) return;
  const isBloodLoss = injuryLabel === 'Blood loss';
  const wave34Hit = !isBloodLoss
    ? resolveWave34HitForPawn(state, target, rawDamage, injuryLabel, sourceId, options)
    : null;
  let effectiveCauseBleed = causeBleed;
  if (wave34Hit) {
    if (wave34Hit.empPoppedShield) {
      spawnParticles(state, target.x, target.y, '#38bdf8', 10, 2.8);
      addFloatingText(state, target.x, target.y - 0.6, 'EMP! Shield Popped!', '#38bdf8');
      target.attackCooldown = Math.max(
        target.attackCooldown,
        Math.max(1.5, wave34Hit.empStunTicksApplied / 60)
      );
      target.path = [];
      return;
    }
    if (wave34Hit.shieldAbsorbed > 0) {
      spawnParticles(state, target.x, target.y, '#60a5fa', 6, 2.0);
      addFloatingText(
        state,
        target.x,
        target.y - 0.65,
        wave34Hit.shieldPopped
          ? 'Shield Popped!'
          : `Shield -${Math.round(wave34Hit.shieldAbsorbed)}`,
        wave34Hit.shieldPopped ? '#fbbf24' : '#60a5fa'
      );
    }
    if (wave34Hit.finalDamage <= 0) {
      if (wave34Hit.deflected) {
        spawnParticles(state, target.x, target.y, '#cbd5e1', 4, 1.5);
        addFloatingText(state, target.x, target.y - 0.5, 'Deflected!', '#94a3b8');
      }
      return;
    }
    if (wave34Hit.staggerTicksApplied > 0) {
      target.attackCooldown = Math.max(target.attackCooldown, wave34Hit.staggerTicksApplied / 60);
    }
    if (wave34Hit.initialDamageType === 'sharp' && wave34Hit.finalDamageType === 'blunt') {
      effectiveCauseBleed = false;
    }
  }

  const isRockImpact = injuryLabel === 'Impact' && !sourceId;
  const armor = !isBloodLoss && !wave34Hit ? computePawnCombatArmor(state, target) : null;
  const effectiveArmorPct = !armor
    ? 0
    : isRockImpact
      ? Math.min(
          MAX_COMBAT_ARMOR_PCT,
          Math.round(
            (1 - (1 - armor.vestArmorPct / 100) * (1 - armor.helmetArmorPct / 100)) * 10000
          ) / 100
        )
      : armor.totalArmorPct;
  let effectiveRaw = wave34Hit ? wave34Hit.finalDamage : rawDamage;
  if (armor && options?.isCrit && armor.headshotMitigationPct > 0) {
    // Critical ranged hits deal 1.6x damage (+37.5% of final raw); helmet headshot mitigation dampens that crit spike
    effectiveRaw = rawDamage * (1 - 0.375 * (armor.headshotMitigationPct / 100));
  }
  let damage = effectiveRaw;
  if (!wave34Hit && armor && effectiveArmorPct > 0) {
    if (
      !options?.isCrit &&
      !target.hasArmor &&
      (!target.worn || isRockImpact) &&
      !target.helmet &&
      (target.workGear?.kind === 'vest' || target.workGear?.kind === 'mining')
    ) {
      damage = Math.round(effectiveRaw * (100 - effectiveArmorPct)) / 100;
    } else {
      const reduced = Math.round(effectiveRaw * (1 - effectiveArmorPct / 100));
      damage = effectiveRaw >= 2 ? Math.max(2, reduced) : Math.max(1, reduced);
    }
  }
  const targetSynergy =
    target.faction === 'colony' && !isBloodLoss
      ? getColonistLiveCombatSynergyBreakdown(state, target.id)
      : null;
  if (targetSynergy && targetSynergy.hasActiveSynergy && damage > 0) {
    const dmgType = wave34Hit
      ? wave34Hit.finalDamageType
      : inferWave34DamageProfile(state, injuryLabel, sourceId, options).damageType;
    const qualityMitigation = dmgType !== 'emp' ? targetSynergy.armorMitigationBonus : 0;
    const composureMitigation = targetSynergy.royaltyComposureBonus;
    const rawDefFactor =
      (1 - qualityMitigation) *
      (1 - composureMitigation) *
      targetSynergy.geneIncomingDamageMult;
    const clampedDefFactor = Math.min(
      W67_MAX_DEFENSIVE_FACTOR,
      Math.max(W67_MIN_DEFENSIVE_FACTOR, rawDefFactor)
    );
    if (clampedDefFactor !== 1) {
      const adjusted = Math.round(damage * clampedDefFactor);
      if (wave34Hit) {
        damage = Math.max(1, adjusted);
      } else {
        const lethalFloor =
          effectiveRaw >= 2
            ? Math.max(2, Math.round(effectiveRaw * W67_LETHAL_DAMAGE_FLOOR_RATIO))
            : 1;
        damage = clampedDefFactor < 1 ? Math.max(lethalFloor, adjusted) : Math.max(1, adjusted);
      }
    }
  }
  if (!isBloodLoss && rawDamage > 0 && !wave34Hit) {
    const hitWear = Math.min(5, Math.max(2, Math.round(rawDamage / 8)));
    if (target.worn && target.worn.condition > 0) {
      target.worn.condition = Math.max(0, Math.round((target.worn.condition - hitWear) * 10) / 10);
    }
    if (target.helmet && target.helmet.condition > 0) {
      target.helmet.condition = Math.max(0, Math.round((target.helmet.condition - hitWear) * 10) / 10);
    }
  }
  target.hp -= damage;
  witnessHit(state,target,sourceId);
  applyLimbDamage(target, damage, effectiveCauseBleed, injuryLabel, armor?.headshotMitigationPct ?? 0);
  if (target.faction === 'colony' && !isBloodLoss && damage >= 22) {
    evaluateCombatLimbLossForPawn(
      state,
      target,
      damage,
      undefined,
      sourceId ?? injuryLabel,
      effectiveArmorPct
    );
  }
  spawnParticles(state, target.x, target.y, '#ef4444', 7, 2.4);
  const dmgTile = state.tiles[Math.floor(target.y)]?.[Math.floor(target.x)];
  if (dmgTile) {
    dmgTile.filth = Math.min(1, (dmgTile.filth ?? 0) + 0.3);
    markGridDirty(state);
  }
  state.decals.push({
    x: target.x + (Math.random() - 0.5) * 0.35,
    y: target.y + (Math.random() - 0.5) * 0.35,
    radius: 4 + Math.random() * 4,
    color: 'rgba(153, 27, 27, 0.55)',
    life: 24,
    maxLife: 24,
  });
  if (state.decals.length > 45) state.decals.shift();
  if (!state.hudPrefs?.noShake) {
    state.screenShake = Math.min(7, state.screenShake + (damage >= 20 ? 3.5 : 1.6));
  }
  addFloatingText(state, target.x, target.y - 0.5, `-${damage}`, '#f87171');
  if (injuryLabel === 'Gunshot wound') sound.play('ranged_hit');

  if (
    effectiveCauseBleed ||
    (damage >= 14 && (!wave34Hit || wave34Hit.finalDamageType !== 'blunt'))
  ) {
    const helmetBleedFactor = armor ? 1 - (armor.headshotMitigationPct / 100) * 0.45 : 1;
    const armorBleedFactor = armor ? 1 - (armor.totalArmorPct / 100) * 0.35 : 1;
    const bionicBleedFactor =
      targetSynergy && targetSynergy.bionicBleedResist > 0
        ? Math.max(1 - W67_MAX_BIONIC_BLEED_RESIST, 1 - targetSynergy.bionicBleedResist)
        : 1;
    const bleedAdd = Math.max(
      0.06,
      Math.round(0.32 * helmetBleedFactor * armorBleedFactor * bionicBleedFactor * 100) / 100
    );
    target.bleeding = Math.min(2.2, target.bleeding + bleedAdd);
  }

  if (target.faction === 'colony' && damage >= 24 && simulationRandom() < 0.25) {
    if (!target.scars) target.scars = [];
    const scarNames = ['Jaw Scar', 'Shoulder Gash', 'Burn Mark', 'Brow Scar', 'Rib Fracture'];
    const scar = scarNames[Math.floor(simulationRandom() * scarNames.length)];
    if (!target.scars.includes(scar) && target.scars.length < 3) {
      target.scars.push(scar);
      addFloatingText(state, target.x, target.y - 0.85, `Scar: ${scar}`, '#fda4af');
    }
  }

  if (target.faction === 'colony') {
    addThought(target, 'pain', 'In pain', -10, 90, state.gameTime);
  }

  const painShockDownHp =
    target.faction === 'colony' &&
    !target.downed &&
    !isBloodLoss &&
    targetSynergy &&
    targetSynergy.genePainThresholdDelta < 0
      ? Math.round(target.maxHp * Math.min(0.35, -targetSynergy.genePainThresholdDelta))
      : 0;

  if (target.hp <= 0 || (painShockDownHp > 0 && target.hp <= painShockDownHp)) {
    const wasDowned = target.downed;
    if (target.faction === 'colony' && !target.downed && target.hp > -30) {
      const downedByPainShock = target.hp > 0 && painShockDownHp > 0;
      if (!downedByPainShock) {
        target.hp = 14;
      }
      target.interruptedBuild = target.job.type === 'build'
        ? {type:'build', targetX:target.job.targetX, targetY:target.job.targetY} : undefined;
      target.downed = true;
      target.medicalRecoveryUntil = 0;
      target.stabilizedWhileDown = false;
      target.drafted = false;
      target.path = [];
      target.job = { type: 'idle', label: 'Downed! Needs rescue' };
      const severeWounds = target.bodyParts
        ? Object.values(target.bodyParts).filter((bp) => bp.status === 'wounded' || bp.status === 'critical').length
        : 1;
      const bedRestDays = Math.max(
        computeRequiredBedRestDays(target.hp / Math.max(1, target.maxHp), severeWounds),
        computeMandatoryBedRestDays(target.hp, target.maxHp, target.bleeding)
      );
      assignPawnMandatoryBedRest(state, target, bedRestDays, 'Combat trauma (downed)');
      sound.play('downed');
      haptic(40, state);
      if (downedByPainShock) {
        addFloatingText(state, target.x, target.y - 0.75, 'Pain Shock!', '#fbbf24');
      }
      addAlert(
        state,
        `${target.name} is Downed!`,
        'Waiting for aid · ' + assessRescue(state, target).reason,
        'danger',
        target.x,
        target.y
      );
    } else if (target.faction === 'raider' && !target.downed && simulationRandom() < 0.4) {
      target.hp = 15;
      target.downed = true;
      target.bleeding = 0;
      target.path = [];
      const cost = getPrisonerRecruitCost(state);
      target.job = { type: 'idle', label: `Downed Pirate (Tap: ${cost} Ag)` };
      if (sourceId) {
        const killer = state.pawns.find((p) => p.id === sourceId);
        if (killer?.lifeStats) killer.lifeStats.raidersDowned += 1;
      }
      addFloatingText(state, target.x, target.y - 0.6, 'Downed!', '#fbbf24');
      addAlert(
        state,
        `Prisoner Downed: ${target.name}`,
        `Tap ${target.name} to Recruit (${cost} Silver) or Ransom!`,
        'good',
        target.x,
        target.y
      );
      finishDefense(state, target, 'downed', sourceId);
    } else {
      target.hp = 0;
      target.dead = true;
      target.downed = false;
      target.drafted = false;
      target.path = [];
      spawnParticles(state, target.x, target.y, '#dc2626', 14, 3.2);

      if (target.faction === 'colony') {
        sound.play('downed');
        target.unburiedSince=state.gameTime;
        const trackedLoan =
          state.defense?.loan?.id === target.id ||
          Boolean(state.defense?.rifles?.some((l) => l.id === target.id));
        if (target.weapon !== 'fists' && !trackedLoan) {
          if (!state.weaponStash) state.weaponStash = {};
          state.weaponStash[target.weapon] = (state.weaponStash[target.weapon] ?? 0) + 1;
          if (state.weaponOrders?.fits?.length) {
            for (const f of state.weaponOrders.fits) {
              if (f.holder === target.id && f.weapon === target.weapon) delete f.holder;
            }
          }
          target.weapon = 'fists';
        }
        if (target.helmet) {
          if (!state.helmetStash) state.helmetStash = [];
          if (!state.helmetStash.some((h) => h.id === target.helmet!.id)) {
            state.helmetStash.push(target.helmet);
          }
          delete target.helmet;
        }
        releaseDeadPawnPowerArmor(state, target.id);
        if (!state.memorials) state.memorials = [];
        state.memorials.unshift({
          id: target.id,
          name: target.name,
          backstory: target.backstory ?? 'Frontier Settler',
          trait: target.trait,
          joinedDay: target.lifeStats?.joinedDay ?? 1,
          diedDay: state.day,
          causeOfDeath: injuryLabel,
          epitaph: `Fell defending ${state.colonyName} on Day ${state.day}.`,
          lifeStats: target.lifeStats ? { ...target.lifeStats } : undefined,
        });
        reconcileLeadership(state);
        addAlert(
          state,
          `${target.name} died`,
          'A tragic loss for the colony. Build a Grave so colonists can pay respects.',
          'danger',
          target.x,
          target.y
        );
        for (const c of state.pawns) {
          if (c.faction === 'colony' && !c.dead) {
            const rel = getRelation(state, c.id, target.id);
            const grief =
              rel.status === 'spouse' || rel.status === 'lover'
                ? -22
                : rel.status === 'friend'
                  ? -16
                  : -12;
            if (grief === -22) rememberPartner(state, c, target, state.gameTime + 220);
            // Preserve the dominant loss if multiple people die in one raid.
            const previous = c.thoughts.find(t => t.id === 'colonist_died' && t.expiresAt > state.gameTime);
            if (!previous || previous.moodDelta >= grief) {
              addThought(c, 'colonist_died', `Lost ${target.name}`, grief, 220, state.gameTime);
            }
            addPawnMemory(state, c, {
              kind: 'witnessed_death',
              otherId: target.id,
              otherName: target.name,
              moodDelta: grief,
              summary: `Mourned the death of ${target.name} on Day ${state.day}.`,
            });
            setSpeechBubble(c, '💔', state.gameTime, 4.5);
          }
        }
      } else if (target.faction === 'wildlife') {
        state.stats.animalsHunted += 1;
        const meatYield = getButcherWildlifeYield(state, 10);
        gatherIngredient(state, 'meat', meatYield);
        addFloatingText(
          state,
          target.x,
          target.y - 0.6,
          meatYield > 10 ? `+${meatYield} Meat (Butcher)` : '+10 Meat',
          '#4ade80'
        );
      } else if (target.faction === 'raider' || target.faction === 'animal') {
        state.stats.raidersDefeated += 1;
        if (sourceId && !wasDowned) {
          const killer = state.pawns.find((p) => p.id === sourceId);
          if (killer?.lifeStats) killer.lifeStats.raidersDowned += 1;
        }
        const silverDrop = 22 + Math.floor(simulationRandom() * 18);
        state.resources.silver += silverDrop;
        // Raiders also occasionally drop their weapon into the Colony Armory!
        if (target.faction === 'raider' && target.weapon !== 'fists' && simulationRandom() < 0.35) {
          if (!state.weaponStash) state.weaponStash = {};
          state.weaponStash[target.weapon] = (state.weaponStash[target.weapon] ?? 0) + 1;
          addFloatingText(state, target.x, target.y - 1.0, `+1 ${WEAPONS[target.weapon].name} Stashed`, '#E8AD55');
        }
        const lootType: ResourceType =
          target.faction === 'animal'
            ? 'raw_food'
            : simulationRandom() < 0.45
              ? 'steel'
              : simulationRandom() < 0.75
                ? 'medicine'
                : 'meal';
        const amount =
          lootType === 'steel'
            ? 14
            : lootType === 'raw_food'
              ? getButcherWildlifeYield(state, 8)
              : 2;
        state.groundItems.push({
          id: uid('loot'),
          type: lootType,
          amount,
          x: target.x,
          y: target.y,
        });
        addFloatingText(state, target.x, target.y - 0.7, `+${silverDrop} Ag & ${lootType}`, '#fde047');

        if (!wasDowned) finishDefense(state, target, 'killed', sourceId);
      }
    }
  }
}

const VISITOR_ARCHETYPES: Array<{
  backstory: string;
  specialty: keyof Pawn['skills'];
  weapon: WeaponType;
  giftSilver?: number;
  giftMed?: number;
}> = [
  { backstory: 'Ex-Orbital Marine', specialty: 'shooting', weapon: 'rifle' },
  { backstory: 'Coreworld Surgeon', specialty: 'medical', weapon: 'pistol', giftMed: 3 },
  { backstory: 'Frontier Architect', specialty: 'construction', weapon: 'pistol' },
  { backstory: 'Wayfarer Sharpshooter', specialty: 'shooting', weapon: 'bow' },
  { backstory: 'Pit Brawler', specialty: 'melee', weapon: 'knife' },
  { backstory: 'Orbital Chef', specialty: 'cooking', weapon: 'knife', giftSilver: 45 },
  { backstory: 'Deep-Core Miner', specialty: 'mining', weapon: 'pistol' },
  { backstory: 'Xenobiologist', specialty: 'intellectual', weapon: 'pistol', giftSilver: 55 },
  { backstory: 'Botanist Nomad', specialty: 'growing', weapon: 'bow' },
];

function createProfiledStranger(
  state: GameState,
  x: number,
  y: number,
  faction: 'colony' | 'visitor' | 'trader'
): { pawn: Pawn; backstory: string; age: number; giftSilver: number; giftMed: number } {
  const used = new Set(state.pawns.map((p) => p.name));
  const arch = VISITOR_ARCHETYPES[Math.floor(simulationRandom() * VISITOR_ARCHETYPES.length)];
  const base = createColonist(x, y, state.pawns.length + Math.floor(simulationRandom() * 50), arch.weapon, used);
  const age = 21 + Math.floor(simulationRandom() * 29);
  base.skills[arch.specialty] = 10 + Math.floor(simulationRandom() * 5);
  base.faction = faction;
  base.backstory = arch.backstory;
  base.age = age;
  base.lifeStats = createInitialLifeStats(state.day);
  if (faction === 'trader') {
    base.factionId = 'starfarer_guild';
    base.shirtColor = '#d97706';
    base.hatColor = '#78350f';
    base.leavesAt = state.gameTime + 95;
    base.job = { type: 'move', label: 'Trading caravan' };
  } else if (faction === 'visitor') {
    base.factionId = 'outlander_union';
    base.shirtColor = '#0d9488';
    base.hatColor = '#134e4a';
    base.leavesAt = state.gameTime + 80;
    base.job = { type: 'move', label: 'Passing traveler' };
  }
  return {
    pawn: base,
    backstory: arch.backstory,
    age,
    giftSilver: arch.giftSilver ?? 0,
    giftMed: arch.giftMed ?? 0,
  };
}

const EDGE_TO_WORD: Record<CardinalEdge, 'north' | 'south' | 'east' | 'west'> = {
  N: 'north',
  S: 'south',
  E: 'east',
  W: 'west',
};

const EDGE_DISPLAY: Record<CardinalEdge, string> = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
};

const WORD_TO_EDGE: Record<string, CardinalEdge> = {
  north: 'N',
  south: 'S',
  east: 'E',
  west: 'W',
  N: 'N',
  S: 'S',
  E: 'E',
  W: 'W',
};

const GROUP_OFFSETS: ReadonlyArray<[number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
];

function findGroupSpawnSpot(
  state: GameState,
  baseX: number,
  baseY: number,
  offsetIdx: number,
  reachable: Uint8Array,
  faction: PawnFaction
): { x: number; y: number } {
  const bx = Math.max(0, Math.min(state.width - 1, Math.floor(baseX)));
  const by = Math.max(0, Math.min(state.height - 1, Math.floor(baseY)));
  const anchorReachable = reachable[by * state.width + bx] === 1;

  for (let k = 0; k < GROUP_OFFSETS.length; k++) {
    const [dx, dy] = GROUP_OFFSETS[(offsetIdx + k) % GROUP_OFFSETS.length];
    const nx = bx + dx;
    const ny = by + dy;
    if (nx < 1 || ny < 1 || nx >= state.width - 1 || ny >= state.height - 1) continue;
    const t = state.tiles[ny]?.[nx];
    if (!t || !isTileWalkable(t, faction)) continue;
    if (anchorReachable && reachable[ny * state.width + nx] !== 1) continue;
    return { x: nx + 0.5, y: ny + 0.5 };
  }

  if (isTileWalkable(state.tiles[by][bx], faction)) {
    return { x: bx + 0.5, y: by + 0.5 };
  }
  return findNearestWalkable(state, baseX, baseY, faction);
}

export function veraRaidParty(raw:number,residents:number,turrets:number,traps:number) {
  const strength=residents+turrets+Math.floor(traps/3);
  return Math.min(raw,Math.max(1,strength+Math.floor(strength/2)));
}

export function triggerStorytellerEvent(
  state: GameState,
  forced?:
    | 'raid'
    | 'cargo'
    | 'wanderer'
    | 'refugee'
    | 'visitor'
    | 'manhunter'
    | 'rain'
    | 'trader'
    | 'flashstorm'
    | 'drop_pod_raid'
    | 'quest'
    | 'solar_flare'
    | 'heatwave'
    | 'cold_snap'
) {
  const roll = simulationRandom();
  let kind = forced;
  const directorId =
    state.directorId ??
    (state.difficulty === 'chill' ? 'vera' : state.difficulty === 'merciless' ? 'zero_signal' : 'kestrel');
  const dirDef = DIRECTORS.find((d) => d.id === directorId) ?? DIRECTORS[1];

  const dir = state.directorState ?? {
    directorId,
    tension: 10,
    lastThreatAt: 0,
    lastGoodAt: 0,
    lastMajorThreatDay: 0,
    lastRaidApproach: 'west',
    playerDefenseScore: 1,
    manInBlackTriggered: false,
    raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
  };
  state.directorState = dir;

  if (!kind) {
    const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    const isVera = directorId === 'vera';
    const isZeroSignal = directorId === 'zero_signal';
    const lastThreatDay = dir.lastMajorThreatDay ?? 0;
    const inThreatCooldown = !isZeroSignal && state.day - lastThreatDay < (isVera ? 3 : 1);

    if (state.day === 1) {
      if (roll < 0.34 && !state.pendingEvent) kind = 'wanderer';
      else if (roll < 0.64) kind = 'trader';
      else if (roll < 0.85) kind = 'visitor';
      else kind = 'quest';
    } else if (roll < (isVera ? 0.14 : isZeroSignal ? 0.28 : 0.22) && !inThreatCooldown) {
      kind = 'raid';
    } else if (roll < 0.31 && state.day >= 3 && !inThreatCooldown) {
      kind = 'drop_pod_raid';
    } else if (roll < 0.45) {
      kind = 'trader';
    } else if (roll < 0.57 && !state.pendingEvent && colonistCount < 8) {
      kind = simulationRandom() < 0.5 ? 'wanderer' : 'refugee';
    } else if (roll < 0.67) {
      kind = 'visitor';
    } else if (roll < 0.75 && !state.activeQuest) {
      kind = 'quest';
    } else if (roll < 0.82) {
      kind = 'cargo';
    } else if (roll < 0.88 && !inThreatCooldown) {
      kind = 'manhunter';
    } else if (roll < 0.92) {
      kind = 'flashstorm';
    } else if (roll < 0.95 && state.day >= 2) {
      kind = 'solar_flare';
    } else if (roll < 0.975 && state.day >= 2) {
      kind = state.biome === 'tundra' || state.season === 'winter' ? 'cold_snap' : 'heatwave';
    } else if (roll < 0.99 && state.day >= 2) {
      kind = 'cold_snap';
    } else {
      kind = 'rain';
    }
  }

  const allEdges: CardinalEdge[] = ['N', 'S', 'E', 'W'];
  const pickEdgeSpawn = (
    avoidEdges: Array<CardinalEdge | undefined> = []
  ): {
    x: number;
    y: number;
    edge: CardinalEdge;
    dir: 'north' | 'south' | 'east' | 'west';
    preferredEdge: CardinalEdge;
    blockedPreferredEdge: boolean;
    reachable: Uint8Array;
    allEdgesSealed: boolean;
  } => {
    const center = getColonyCenter(state);
    const blocked = new Set(avoidEdges.filter((e): e is CardinalEdge => Boolean(e)));
    let pool = allEdges.filter((e) => !blocked.has(e));
    if (pool.length === 0 && avoidEdges[0]) {
      pool = allEdges.filter((e) => e !== avoidEdges[0]);
    }
    if (pool.length === 0) pool = [...allEdges];
    const preferredEdge = pool[Math.floor(simulationRandom() * pool.length)];
    const spawn = findReachableEdgeSpawn(state, preferredEdge, center.x, center.y);
    const reachable = computeReachableTiles(state, center.x, center.y, 'colony');
    const sx = Math.max(0, Math.min(state.width - 1, Math.floor(spawn.x)));
    const sy = Math.max(0, Math.min(state.height - 1, Math.floor(spawn.y)));
    const allEdgesSealed = reachable[sy * state.width + sx] === 0;
    return {
      x: spawn.x,
      y: spawn.y,
      edge: spawn.edge,
      dir: EDGE_TO_WORD[spawn.edge],
      preferredEdge,
      blockedPreferredEdge: spawn.blockedPreferredEdge,
      reachable,
      allEdgesSealed,
    };
  };

  if (kind === 'raid') {
    dir.lastMajorThreatDay = state.day;
    dir.lastThreatAt = state.gameTime;
    const mem = dir.raidMemory;
    mem.raidsCount += 1;

    const prevBlockedEdge = mem.lastBlockedEdge;
    const prevEntryEdge = mem.lastEntryEdge ?? WORD_TO_EDGE[dir.lastRaidApproach ?? ''];
    const failedAtTurret = mem.lastFailedAtTurret;
    const failedAtTrap = mem.lastFailedAtTrap;
    const hadWallBreaches = (mem.wallBreachesNeeded ?? 0) > 0;

    // Avoid lastBlockedEdge first, then also flank away from lastEntryEdge!
    const pos = pickEdgeSpawn([prevBlockedEdge, prevEntryEdge]);
    if (pos.blockedPreferredEdge) {
      mem.lastBlockedEdge = pos.preferredEdge;
    }
    mem.lastEntryEdge = pos.edge;
    dir.lastRaidApproach = pos.dir;

    const turrets = countBuiltStructure(state, 'turret');
    const traps = countBuiltStructure(state, 'spike_trap');
    dir.playerDefenseScore = turrets * 2 + traps;

    const campColonists = state.pawns.filter((p) => isCampColonist(p) && !isPawnAway(state, p));
    const wealthBonus = Math.min(2, Math.floor(getColonyWealth(state) / 1400));
    const rawCount = Math.min(
      7,
      Math.max(1, Math.round((1 + state.day * 0.55 + wealthBonus) * dirDef.threatScaleMult))
    );
    // Vera budgets a field team against living residents and real fortifications.
    // Off-map residents still count, so dispatching scouts cannot shrink a raid.
    // Keep the automaton, tactics, combat stats and finale on their own rules.
    let count = rawCount;
    if (directorId==='vera' && state.difficulty==='chill' && state.day>6 && !state.shipLaunch.active) {
      const residents=state.pawns.filter(p=>p.faction==='colony'&&!p.dead).length;
      count=veraRaidParty(rawCount,residents,turrets,traps);
    }
    if (state.day <= 6 && !state.shipLaunch.active) {
      const campCount = campColonists.length;
      let earlyCap = Math.max(1, campCount + 1);
      if (turrets === 0) {
        if (campCount <= 2) {
          earlyCap = Math.min(earlyCap, 3);
        } else if (campCount <= 3) {
          earlyCap = Math.min(earlyCap, 4);
        }
      }
      count = Math.max(1, Math.min(earlyCap, rawCount));
    }
    const weapons: WeaponType[] = ['club', 'knife', 'bow', 'pistol', 'smg'];

    const returningExile =
      state.exiledNames &&
      state.exiledNames.length > 0 &&
      state.day >= 2 &&
      simulationRandom() < 0.35
        ? state.exiledNames.shift()
        : null;

    // Genuine adaptive role selection based on Raid Memory & perimeter reachability!
    const needsSappers = pos.allEdgesSealed || pos.blockedPreferredEdge || hadWallBreaches || failedAtTurret;
    const needsSnipers = failedAtTurret || dir.playerDefenseScore >= 4;
    const needsFlankers = failedAtTrap || Boolean(prevBlockedEdge && prevBlockedEdge !== pos.edge);

    let raiderRoles: Array<'sapper' | 'breacher' | 'flanker' | 'sniper' | 'looter'>;
    if (pos.allEdgesSealed) {
      raiderRoles = ['sapper', 'sapper', 'sapper', 'breacher'];
    } else if (needsSappers && needsSnipers) {
      raiderRoles = ['sapper', 'sniper', 'flanker', 'sapper', 'breacher'];
    } else if (needsSappers) {
      raiderRoles = ['sapper', 'flanker', 'sapper', 'sniper'];
    } else if (needsSnipers) {
      raiderRoles = ['sniper', 'breacher', 'flanker', 'sapper'];
    } else if (needsFlankers) {
      raiderRoles = ['flanker', 'sniper', 'sapper', 'flanker'];
    } else {
      raiderRoles = ['flanker', 'looter', 'sniper', 'breacher'];
    }

    // Build concise tactical summary for Raid Memory, Raid Alert, and Colony Chronicle
    const entryName = EDGE_DISPLAY[pos.edge];
    let tacticNote: string;
    if (pos.allEdgesSealed) {
      tacticNote = `Bloodclaw Sappers deployed from the ${entryName} to blast through our sealed perimeter!`;
    } else if (prevBlockedEdge && prevBlockedEdge !== pos.edge && needsSappers) {
      tacticNote = `Bloodclaw scouts bypassed our fortified ${EDGE_DISPLAY[prevBlockedEdge]} perimeter and brought Sappers from the ${entryName}!`;
    } else if (failedAtTurret) {
      tacticNote = `Bloodclaw scouts adapted to our Auto-Turrets, deploying Snipers & Sappers from the ${entryName}!`;
    } else if (failedAtTrap) {
      tacticNote = `Bloodclaw raiders learned from our spike traps and flanked from the ${entryName}!`;
    } else if (hadWallBreaches || pos.blockedPreferredEdge) {
      tacticNote = `Bloodclaw raiders brought Sappers from the ${entryName} to breach our defenses!`;
    } else {
      tacticNote = `Bloodclaw raiders probing from the ${entryName} (${raiderRoles[0]} lead).`;
    }
    mem.adaptedTacticNote = tacticNote;
    mem.lastFailedAtTurret = false;
    mem.lastFailedAtTrap = false;

    let leaderName = 'Raider Captain';
    for (let i = 0; i < count; i++) {
      const spot = findGroupSpawnSpot(state, pos.x, pos.y, i, pos.reachable, 'raider');
      const role = raiderRoles[i % raiderRoles.length];
      const weapon: WeaponType =
        role === 'sniper'
          ? state.day >= 3
            ? 'rifle'
            : 'bow'
          : weapons[Math.min(weapons.length - 1, Math.floor(simulationRandom() * (2 + state.day * 0.5)))];
      const isBoss = Boolean(i === 0 && returningExile);
      const name =
        isBoss && returningExile
          ? returningExile.name
          : RAIDER_NAMES[Math.floor(simulationRandom() * RAIDER_NAMES.length)];
      if (i === 0) leaderName = name;
      state.pawns.push({
        id: uid('raid'),
        name,
        faction: 'raider',
        factionId: 'bloodclaw_pirates',
        raiderRole: role,
        x: spot.x,
        y: spot.y,
        lastTileX: spot.x,
        lastTileY: spot.y,
        stuckTimer: 0,
        breachTarget: null,
        hp: (isBoss ? 105 : 75) + state.day * 6,
        maxHp: (isBoss ? 105 : 75) + state.day * 6,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2b49a',
        shirtColor: isBoss ? '#581c87' : role === 'sapper' ? '#b45309' : '#991b1b',
        hairColor: '#111827',
        hatColor: isBoss ? '#3b0764' : role === 'sapper' ? '#78350f' : '#450a0a',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: isBoss
          ? 'Vengeful Exile'
          : role === 'sapper'
            ? 'Sapper'
            : role === 'breacher'
              ? 'Breacher'
              : role === 'sniper'
                ? 'Marksman'
                : 'Raider',
        traitDesc:
          isBoss && returningExile
            ? `Turned away on Day ${returningExile.day} — returned with pirates!`
            : role === 'sapper'
              ? 'Adaptive sapper — tears through walls & rock (+75% breach damage)'
              : role === 'sniper'
                ? 'Adaptive sniper — engages from extended standoff range'
                : `Adaptive ${role} raider`,
        skills: {
          shooting: role === 'sniper' ? 8 : 5,
          melee: role === 'sapper' || role === 'breacher' ? 7 : 5,
          construction: 1,
          mining: role === 'sapper' ? 8 : 1,
          growing: 1,
          cooking: 1,
          medical: 1,
          intellectual: 1,
        },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon,
        hasArmor: isBoss || (state.day >= 4 && simulationRandom() < 0.35),
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: isBoss ? 'Seeking vengeance!' : `Raiding (${role})` },
        carrying: null,
        facing: 0,
        bobPhase: simulationRandom() * Math.PI * 2,
      });
    }

    const hasHighMilitaryTech =
      turrets >= 2 &&
      (Boolean(state.research.unlocked.precision_turrets) ||
        Boolean(state.research.unlocked.armory));
    const spawnAutomaton =
      state.day >= 8 || state.shipLaunch.active || hasHighMilitaryTech;

    if (spawnAutomaton) {
      const spot = findGroupSpawnSpot(state, pos.x, pos.y, count, pos.reachable, 'raider');
      state.pawns.push({
        id: uid('mech'),
        name: 'Drift Strider',
        faction: 'raider',
        factionId: 'mechanoid_hive',
        raiderRole: pos.allEdgesSealed ? 'sapper' : 'breacher',
        x: spot.x,
        y: spot.y,
        lastTileX: spot.x,
        lastTileY: spot.y,
        stuckTimer: 0,
        breachTarget: null,
        hp: 155,
        maxHp: 155,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2e8f0',
        shirtColor: '#f8fafc',
        hairColor: '#06b6d4',
        hatColor: '#0891b2',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Automaton',
        traitDesc: 'Armored Drift-7 war automaton',
        skills: { shooting: 9, melee: 10, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: 'smg',
        hasArmor: true,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Exterminating colony' },
        carrying: null,
        facing: 0,
        bobPhase: 0,
      });
    }

    const spawnedWaveCount = count + (spawnAutomaton ? 1 : 0);
    const activeHostileCount = state.pawns.filter(
      (p) =>
        (p.faction === 'raider' || p.faction === 'animal') &&
        !p.dead &&
        !p.downed &&
        !isWithdrawingUnderTruce(p)
    ).length;

    if (!state.shipLaunch.active && state.resources.silver >= 45 && !state.pendingRaidNegotiation) {
      const tribute = Math.min(state.resources.silver, 45 + state.day * 15);
      state.pendingRaidNegotiation = {
        id: uid('neg'),
        factionId: 'bloodclaw_pirates',
        factionName: returningExile ? `${returningExile.name}'s Vengeful Crew` : 'Bloodclaw Raiders',
        leaderName,
        demandSilver: tribute,
        raiderCount: activeHostileCount,
        tacticHint: tacticNote,
      };
    }

    requestIncidentPause(state, 'raid', `Raid detected from ${entryName.toUpperCase()}`);
    addAlert(
      state,
      returningExile
        ? `Exile Returns: ${returningExile.name}! (${spawnedWaveCount})`
        : spawnAutomaton
          ? `Automaton & Raider Assault! (${spawnedWaveCount})`
          : `Raider Assault from ${entryName.toUpperCase()}! (${spawnedWaveCount})`,
      returningExile
        ? `${returningExile.name} remembers being turned away on Day ${returningExile.day}! ${tacticNote}`
        : handsFreeActive(state) ? `${tacticNote} The crew will defend without paying tribute.` : `${tacticNote} Draft colonists behind cover or negotiate tribute.`,
      'danger',
      pos.x,
      pos.y
    );
  } else if (kind === 'flashstorm') {
    const center = getColonyCenter(state);
    let litX = Math.floor(center.x);
    let litY = Math.floor(center.y);
    for (let i = 0; i < 3; i++) {
      const fx = Math.max(2, Math.min(state.width - 3, Math.floor(center.x + (simulationRandom() - 0.5) * 14)));
      const fy = Math.max(2, Math.min(state.height - 3, Math.floor(center.y + (simulationRandom() - 0.5) * 10)));
      const t = state.tiles[fy]?.[fx];
      if (
        t &&
        t.terrain !== 'water' &&
        t.structure?.type !== 'stone_wall' &&
        t.structure?.type !== 'bio_alloy_wall'
      ) {
        t.fire = 0.85;
        litX = fx;
        litY = fy;
        spawnParticles(state, fx + 0.5, fy + 0.5, '#fde047', 12, 3.2);
      }
    }
    markGridDirty(state);
    if (!state.hudPrefs?.noShake) state.screenShake = 6;
    addAlert(
      state,
      'Dry Flashstorm!',
      'Lightning sparked a fire! Colonists will rush to extinguish it. Stone walls are fireproof!',
      'warn',
      litX,
      litY
    );
  } else if (kind === 'solar_flare') {
    state.weather = { type: 'solar_flare', endsAt: state.gameTime + 35 };
    addAlert(
      state,
      'Solar Flare!',
      'Electromagnetic interference knocked out your Power Grid, Auto-Turrets, Coolers & Ship Launch!',
      'warn'
    );
  } else if (kind === 'drop_pod_raid') {
    dir.lastMajorThreatDay = state.day;
    dir.lastThreatAt = state.gameTime;
    const center = getColonyCenter(state);
    const reachable = computeReachableTiles(state, center.x, center.y, 'colony');
    let dropX = center.x;
    let dropY = center.y;
    let foundDrop = false;
    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = simulationRandom() * Math.PI * 2;
      const dist = 7 + simulationRandom() * 4;
      const cx = Math.max(3, Math.min(state.width - 4, Math.floor(center.x + Math.cos(angle) * dist)));
      const cy = Math.max(3, Math.min(state.height - 4, Math.floor(center.y + Math.sin(angle) * dist)));
      if (reachable[cy * state.width + cx] === 1 && isTileWalkable(state.tiles[cy][cx], 'raider')) {
        dropX = cx + 0.5;
        dropY = cy + 0.5;
        foundDrop = true;
        break;
      }
    }
    if (!foundDrop) {
      const fallback = pickEdgeSpawn();
      dropX = fallback.x;
      dropY = fallback.y;
    }
    for (let i = 0; i < 2; i++) {
      const spot = findGroupSpawnSpot(state, dropX, dropY, i, reachable, 'raider');
      spawnParticles(state, spot.x, spot.y, '#94a3b8', 16, 3.5);
      spawnParticles(state, spot.x, spot.y, '#f97316', 10, 2.5);
      state.pawns.push({
        id: uid('dropraid'),
        name: RAIDER_NAMES[Math.floor(simulationRandom() * RAIDER_NAMES.length)],
        faction: 'raider',
        factionId: 'bloodclaw_pirates',
        raiderRole: 'flanker',
        x: spot.x,
        y: spot.y,
        lastTileX: spot.x,
        lastTileY: spot.y,
        stuckTimer: 0,
        breachTarget: null,
        hp: 90 + state.day * 5,
        maxHp: 90 + state.day * 5,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2b49a',
        shirtColor: '#7f1d1d',
        hairColor: '#0f172a',
        hatColor: '#991b1b',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Drop Trooper',
        traitDesc: 'Orbital drop-pod raider',
        skills: { shooting: 7, melee: 6, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1, intellectual: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: i === 0 ? 'smg' : 'pistol',
        hasArmor: true,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Drop-pod assault!' },
        carrying: null,
        facing: 0,
        bobPhase: 0,
      });
    }
    sound.play('droppod');
    if (!state.hudPrefs?.noShake) state.screenShake = 7;
    haptic(50, state);
    requestIncidentPause(state, 'raid', 'Drop Pod Raid landed near camp');
    addAlert(
      state,
      'Drop Pod Raid!',
      handsFreeActive(state) ? 'Enemy drop pods landed near camp.' : 'Auto-paused! Enemy drop pods crashed near your colony! Draft & take cover!',
      'danger',
      dropX,
      dropY
    );
  } else if (kind === 'quest') {
    const quests: Array<{ title: string; needType: ResourceType; needAmount: number; rewardSilver: number; rewardMed: number }> = [
      { title: 'Timber Aid', needType: 'wood', needAmount: 40, rewardSilver: 95, rewardMed: 3 },
      { title: 'Rations Drop', needType: 'meal', needAmount: 4, rewardSilver: 110, rewardMed: 3 },
      { title: 'Stone Masonry', needType: 'stone', needAmount: 25, rewardSilver: 100, rewardMed: 2 },
    ];
    const q = quests[Math.floor(simulationRandom() * quests.length)];
    state.activeQuest = {
      id: uid('quest'),
      ...q,
      expiresAt: state.gameTime + 180,
    };
    addAlert(
      state,
      `Quest: ${q.title}`,
      `Send ${q.needAmount} ${q.needType} for +${q.rewardSilver} Silver & +${q.rewardMed} Med!`,
      'good'
    );
  } else if (kind === 'trader') {
    const names = ['Frontier Bulk Caravan', 'Drift Starfarer Guild', 'Outlander Trade Caravan'];
    const caravanName = names[Math.floor(simulationRandom() * names.length)];
    state.trader = {
      available: true,
      leavesAt: state.gameTime + 95,
      name: caravanName,
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK },
      traderSilver: DEFAULT_TRADER_SILVER,
      visitId: uid('trv'),
    };
    const pos = pickEdgeSpawn();
    const center = getColonyCenter(state);
    const hasVenues = hasBuiltSocialVenues(state);
    for (let i = 0; i < 2; i++) {
      const spot = findGroupSpawnSpot(state, pos.x, pos.y, i, pos.reachable, 'trader');
      const { pawn } = createProfiledStranger(state, spot.x, spot.y, 'trader');
      if (hasVenues) {
        routeVisitorToSocialVenue(state, pawn, 'colony');
      } else {
        const dest = findNearestWalkable(state, center.x + (i === 0 ? -3 : 3), center.y + 2, 'trader');
        pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'trader' });
      }
      state.pawns.push(pawn);
    }
    addAlert(
      state,
      'Trade Caravan Arrived!',
      `${caravanName} walked onto the map from the ${EDGE_DISPLAY[pos.edge]}! Open Trade or tap a merchant to barter.`,
      'good',
      pos.x,
      pos.y
    );
  } else if (kind === 'visitor') {
    const pos = pickEdgeSpawn();
    const center = getColonyCenter(state);
    const hasVenues = hasBuiltSocialVenues(state);
    const spawnedNames: string[] = [];
    for (let i = 0; i < 2; i++) {
      const spot = findGroupSpawnSpot(state, pos.x, pos.y, i, pos.reachable, 'visitor');
      const { pawn } = createProfiledStranger(state, spot.x, spot.y, 'visitor');
      if (hasVenues) {
        routeVisitorToSocialVenue(state, pawn, 'colony');
      } else {
        const dest = findNearestWalkable(state, center.x + (i === 0 ? -4 : 4), center.y - 2, 'visitor');
        pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'visitor' });
      }
      state.pawns.push(pawn);
      spawnedNames.push(pawn.name);
    }
    addAlert(
      state,
      `Passing Travelers (${spawnedNames.join(' & ')})`,
      'Neutral travelers are visiting! Tap them to inspect skills, invite to join, or arrest.',
      'info',
      pos.x,
      pos.y
    );
  } else if (kind === 'manhunter') {
    const pos = pickEdgeSpawn();
    const count = Math.min(5, Math.max(2, Math.floor(1 + state.day * 0.45)));
    for (let i = 0; i < count; i++) {
      const spot = findGroupSpawnSpot(state, pos.x, pos.y, i, pos.reachable, 'animal');
      state.pawns.push({
        id: uid('wolf'),
        name: 'Mad Wolf',
        faction: 'animal',
        x: spot.x,
        y: spot.y,
        lastTileX: spot.x,
        lastTileY: spot.y,
        stuckTimer: 0,
        breachTarget: null,
        hp: 60,
        maxHp: 60,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#78716c',
        shirtColor: '#57534e',
        hairColor: '#292524',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Manhunter',
        traitDesc: 'Fast melee attacker',
        skills: { shooting: 1, melee: 7, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1, intellectual: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: 'club',
        hasArmor: false,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Hunting colonists' },
        carrying: null,
        facing: 0,
        bobPhase: simulationRandom() * Math.PI * 2,
      });
    }
    requestIncidentPause(state, 'raid', `Manhunter pack (${count}) approaching from ${EDGE_DISPLAY[pos.edge]}`);
    addAlert(
      state,
      `Manhunter Pack! (${count})`,
      `${handsFreeActive(state) ? '' : 'Auto-paused! '}Maddened wolves are charging from the ${EDGE_DISPLAY[pos.edge]}!`,
      'danger',
      pos.x,
      pos.y
    );
  } else if (kind === 'cargo') {
    const center = getColonyCenter(state);
    const angle = simulationRandom() * Math.PI * 2;
    const dist = 5 + simulationRandom() * 6;
    const spot = findNearestWalkable(
      state,
      center.x + Math.cos(angle) * dist,
      center.y + Math.sin(angle) * dist
    );
    const dropPool: Array<{ type: ResourceType; amount: number }> = [
      { type: 'steel', amount: 38 },
      { type: 'meal', amount: 8 },
      { type: 'medicine', amount: 5 },
      { type: 'silver', amount: 90 },
    ];
    const drop = dropPool[Math.floor(simulationRandom() * dropPool.length)];
    state.groundItems.push({
      id: uid('pod'),
      type: drop.type,
      amount: drop.amount,
      x: spot.x,
      y: spot.y,
    });
    spawnParticles(state, spot.x, spot.y, '#38bdf8', 14, 3);
    addAlert(
      state,
      'Cargo Pods Dropped',
      `Orbital pods landed with +${drop.amount} ${drop.type.replace('_', ' ')}!`,
      'good',
      spot.x,
      spot.y
    );
  } else if (kind === 'wanderer' || kind === 'refugee') {
    if (state.pendingEvent) return; // The first offer still owns its deadline and decision.
    const pos = pickEdgeSpawn();
    const spot = findGroupSpawnSpot(state, pos.x, pos.y, 0, pos.reachable, 'colony');
    const { pawn, backstory, age, giftSilver, giftMed } = createProfiledStranger(state, spot.x, spot.y, 'colony');
    const isChased = kind === 'refugee';
    const giftParts: string[] = [];
    if (giftSilver > 0) giftParts.push(`+${giftSilver} Silver`);
    if (giftMed > 0) giftParts.push(`+${giftMed} Med`);
    state.pendingEvent = {
      id: uid('arr'),
      kind: isChased ? 'chased_refugee' : 'wanderer',
      title: isChased ? `Chased Refugee: ${pawn.name}` : `Wanderer Seeks Shelter: ${pawn.name}`,
      story: isChased
        ? `${pawn.name}, a ${age}-year-old ${backstory}, radios for asylum! Raiders are hunting them — accept them and defend, turn them away, or arrest them!`
        : `${pawn.name}, a ${age}-year-old ${backstory}, arrived looking for a settlement to call home. Review their skills and decide their fate!`,
      backstory,
      age,
      riskNote: isChased ? 'Warning: Accepting triggers a pursuing Raider Assault!' : undefined,
      giftNote: giftParts.length > 0 ? `Brings supplies: ${giftParts.join(', ')}` : undefined,
      giftSilver,
      giftMed,
      pursuersCount: isChased ? 2 : 0,
      candidate: pawn,
    };
    requestIncidentPause(state, 'event', `${pawn.name} awaits decision at the perimeter`);
    addAlert(
      state,
      isChased ? `Chased Refugee: ${pawn.name}!` : `Wanderer at Gate: ${pawn.name}`,
      handsFreeActive(state) ? 'The offer expires in 18 game seconds. No invitation or gifts without your approval.'
        : `Inspect ${pawn.name}'s skills (${backstory}) — Accept, Turn Away, or Arrest!`,
      isChased ? 'warn' : 'good',
      spot.x,
      spot.y
    );
  } else if (kind === 'rain') {
    state.weather = { type: 'rain', endsAt: state.gameTime + 65 };
    addAlert(
      state,
      'Refreshing Rain',
      'Crops grow 40% faster while the gentle rain falls.',
      'info'
    );
  } else if (kind === 'heatwave') {
    state.weather = { type: 'heatwave', endsAt: state.gameTime + 55 };
    addAlert(
      state,
      'Heat Wave!',
      'Scorching heat! Keep colonists indoors on Wood/Stone Floors or install Coolers.',
      'warn'
    );
  } else if (kind === 'cold_snap') {
    state.weather = { type: 'cold_snap', endsAt: state.gameTime + 55 };
    addAlert(
      state,
      'Cold Snap!',
      'Freezing winds! Build Campfires, Torches, or Heaters to keep colonists warm.',
      'warn'
    );
  }
}

export function movePawnAlongPath(state: GameState, pawn: Pawn, dt: number): boolean {
  if (pawn.path.length === 0) return true;
  const next = pawn.path[0];
  const dx = next.x - pawn.x;
  const dy = next.y - pawn.y;
  const dist = Math.hypot(dx, dy);

  const curTx = Math.floor(pawn.x);
  const curTy = Math.floor(pawn.y);
  const curTile = state.tiles[curTy]?.[curTx];
  const safeCost = curTile ? Math.min(2.4, Math.max(0.75, getTileMoveCost(curTile))) : 1;
  const terrainSpeed = 1 / safeCost;
  const shortcutTiles = state.firstLight?.shortcutTiles;
  const shortcutMult =
    pawn.faction === 'colony' &&
    shortcutTiles &&
    shortcutTiles.length > 0 &&
    shortcutTiles.some((st) => st.x === curTx && st.y === curTy)
      ? 1.22
      : 1;
  const rallyMult =
    pawn.faction === 'colony' && state.rallyUntil && state.rallyUntil > state.gameTime ? 1.25 : 1;
  const impair = getPawnImpairment(pawn);
  const liveBionicMove =
    pawn.faction === 'colony' &&
    Boolean((state as W67LivingExpansionState).livingExpansion?.rimworldMedQual)
      ? getColonistLiveCombatSynergyBreakdown(state, pawn.id).bionicMoveMult
      : 1;
  const bionicSpeedFactor =
    liveBionicMove !== 1
      ? Math.min(1.55, (pawn.hasBionic ? 1.3 : 1) * liveBionicMove)
      : pawn.hasBionic
        ? 1.3
        : 1;
  const traitMult =
    (pawn.trait === 'Fast Walker' ? 1.22 : 1) *
    bionicSpeedFactor *
    rallyMult *
    shortcutMult *
    impair.moveMult;
  const animalMult = pawn.faction === 'animal' ? 1.28 : pawn.faction === 'wildlife' ? 0.65 : 1;
  const baseSpeed = 3.1 * terrainSpeed * traitMult * animalMult;
  const step = baseSpeed * dt;

  pawn.facing = Math.atan2(dy, dx);
  pawn.bobPhase += dt * 11;

  if (dist <= step) {
    pawn.x = next.x;
    pawn.y = next.y;
    pawn.path.shift();
    return pawn.path.length === 0;
  } else {
    pawn.x += (dx / dist) * step;
    pawn.y += (dy / dist) * step;
    return false;
  }
}

function findBestExitTile(
  state: GameState,
  tx: number,
  ty: number,
  faction: PawnFaction = 'colony'
): { x: number; y: number } {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  let best: { x: number; y: number; score: number } | null = null;
  for (const [dx, dy] of dirs) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    const t = state.tiles[ny][nx];
    if (!isTileWalkable(t, faction)) continue;
    let openNeighbors = 0;
    for (const [ox, oy] of dirs) {
      const nt = state.tiles[ny + oy]?.[nx + ox];
      if (nt && isTileWalkable(nt, faction) && !nt.blueprint) openNeighbors++;
    }
    const cardinalBonus = dx === 0 || dy === 0 ? 1.5 : 0;
    const bpPenalty = t.blueprint && !STRUCTURES[t.blueprint.structure].walkable ? -4 : 0;
    const score = openNeighbors + cardinalBonus + bpPenalty;
    if (!best || score > best.score) {
      best = { x: nx + 0.5, y: ny + 0.5, score };
    }
  }
  if (best) return { x: best.x, y: best.y };
  return findNearestWalkable(state, tx, ty, faction);
}

function assignColonistJob(state: GameState, pawn: Pawn) {
  if (pawn.awayOnExpeditionId) return;
  const beingRescued = state.pawns.some(
    (r) => r.id !== pawn.id && isCampColonist(r) && !r.downed && r.job.type === 'rescue' && r.job.targetId === pawn.id
  );
  if (!pawn.downed && !pawn.drafted && !beingRescued && isPawnOnMandatoryBedRest(pawn)) {
    const medBed = findBestMedicalBedForPatient(state, pawn);
    if (medBed) {
      pawn.path = findPath(state, pawn.x, pawn.y, medBed.x + 0.5, medBed.y + 0.5, { faction: 'colony' });
      pawn.job = { type: 'sleep', targetX: medBed.x, targetY: medBed.y, label: 'Recovering in bed' };
    } else {
      pawn.path = [];
      pawn.job = { type: 'sleep', label: 'Recovering in bed' };
    }
    pawn.lastWorkReason = 'Mandatory medical bed rest';
    return;
  }
  const ambientTemp = getAmbientTemperature(state);
  const power = getColonyPower(state);
  if (chooseUtilityJob(state, pawn, ambientTemp, power.powered)) {
    return;
  }

  if(researchOnly(pawn)) {
    pawn.path=[];
    pawn.idleWaitUntil=state.gameTime+1.2;
    const label=deskStatus(state,pawn);
    pawn.job={type:'idle',label};
    pawn.lastWorkReason=label;
    return;
  }
  const center = getColonyCenter(state);
  const distToCenter = Math.hypot(pawn.x - center.x, pawn.y - center.y);
  if (distToCenter <= 5.5 && simulationRandom() < 0.68) {
    pawn.path = [];
    pawn.idleWaitUntil = state.gameTime + 2.6 + simulationRandom() * 2.4;
    pawn.job = { type: 'idle', label: 'Taking a breather' };
    return;
  }
  const wx = Math.floor(center.x + (simulationRandom() - 0.5) * 6);
  const wy = Math.floor(center.y + (simulationRandom() - 0.5) * 6);
  const dest = findNearestWalkable(state, wx, wy, 'colony');
  pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'colony' });
  pawn.idleWaitUntil = state.gameTime + 2.0;
  pawn.job = { type: 'idle', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Strolling colony' };
}

function healPawnLimbs(pawn: Pawn, amount: number, doctorName?: string) {
  if (!pawn.bodyParts) return;
  for (const part of Object.values(pawn.bodyParts)) {
    if (part.hp < part.maxHp) {
      part.hp = Math.min(part.maxHp, part.hp + amount);
      const ratio = part.hp / Math.max(1, part.maxHp);
      if (ratio >= 0.96) {
        part.hp = part.maxHp;
        part.status = 'healthy';
        part.injuryLabel = undefined;
        part.bleeding = 0;
        part.treated = true;
      } else {
        part.status = ratio <= 0.25 ? 'critical' : ratio <= 0.6 ? 'wounded' : 'bruised';
        if (doctorName) {
          part.treated = true;
          part.treatedBy = doctorName;
          part.bleeding = 0;
        }
      }
    } else if (part.bleeding > 0) {
      part.bleeding = 0;
    }
  }
}

const PRESSURE_LABEL = 'Holding pressure · needs aid';
function canHoldPressure(state: GameState, p: Pawn): boolean {
  return criticalBloodLoss(p) && !p.downed && !p.drafted &&
    !(p.mentalBreakUntil > state.gameTime) && !p.carrying &&
    (p.job.type === 'sleep' || p.job.type === 'idle');
}

function updateColonistJob(state: GameState, pawn: Pawn, dt: number) {
  if (pawn.awayOnExpeditionId) return;
  const traitWork =
    pawn.trait === 'Industrious' ? 1.3 : pawn.trait === 'Lazy' ? 0.8 : 1.0;
  const edictWork = state.activeEdict === 'overtime' ? 1.25 : 1.0;
  const bionicWork = pawn.hasBionic ? 1.3 : 1.0;
  const impair = getPawnImpairment(pawn);
  const workMult = traitWork * edictWork * bionicWork * impair.workMult * workGearRate(pawn) * solidarityRate(state,pawn) * privateWorkRate(state,pawn);

  if (pawn.mentalBreakUntil > state.gameTime) {
    if (pawn.job.type === 'bury') stopBurial(pawn);
    if (pawn.job.type === 'tailor' || pawn.job.type === 'craft_weapon') { pawn.job={type:'idle',label:'Distraught'}; pawn.path=[]; }
    if (pawn.job.type === 'sleep') {
      pawn.path = [];
      pawn.job = { type: 'idle', label: 'Distraught' };
    }
    if (pawn.path.length === 0) {
      const dest = findNearestWalkable(
        state,
        pawn.x + (simulationRandom() - 0.5) * 10,
        pawn.y + (simulationRandom() - 0.5) * 10
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y);
    }
    movePawnAlongPath(state, pawn, dt * 0.72);
    return;
  } else if (pawn.mentalBreakType) {
    pawn.mentalBreakType = null;
  }

  // Self-defense against active hostiles (Wimp flees when hurt!)
  if (!pawn.drafted && !isMedical(pawn)) {
    const nearbyHostile = state.pawns.find(
      (h) =>
        (h.faction === 'raider' || h.faction === 'animal') && !isWithdrawingUnderTruce(h) &&
        !h.dead &&
        !h.downed &&
        Math.hypot(h.x - pawn.x, h.y - pawn.y) <= Math.min(7.5, WEAPONS[pawn.weapon].range)
    );
    if (nearbyHostile) {
      if (pawn.job.type === 'sleep') pawn.path = [];
      if (pawn.trait === 'Wimp' && pawn.hp < pawn.maxHp * 0.65) {
        const awayX = pawn.x + (pawn.x - nearbyHostile.x) * 2;
        const awayY = pawn.y + (pawn.y - nearbyHostile.y) * 2;
        const safe = findNearestWalkable(state, awayX, awayY, 'colony');
        if (pawn.path.length === 0) pawn.path = findPath(state, pawn.x, pawn.y, safe.x, safe.y);
        movePawnAlongPath(state, pawn, dt * 1.15);
        setSpeechBubble(pawn, '😱', state.gameTime, 2.5, 'Run!');
        pawn.job = { type: 'move', label: 'Fleeing danger!' };
        return;
      }
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, nearbyHostile);
      }
      pawn.job = { type: 'attack', targetId: nearbyHostile.id, label: 'Self-defense!' };
      return;
    }
  }

  // A conscious patient can slow blood loss while waiting for help. Leave
  // defence, movement and active rescue work in the hands of the player.
  if (bindWound(state,pawn,dt)) return;
  if (canHoldPressure(state, pawn)) {
    if (pawn.job.label !== PRESSURE_LABEL) {
      pawn.path = [];
      pawn.job = { type: 'idle', label: PRESSURE_LABEL };
      setSpeechBubble(pawn, '🩸', state.gameTime, 4, 'Help!');
    }
    return;
  }

  if (
    (!pawn.lastAiEval || state.gameTime - pawn.lastAiEval >= 0.6) &&
    shouldPreemptJob(state, pawn)
  ) {
    pawn.lastAiEval = state.gameTime;
    pawn.path = [];
    pawn.job = { type: 'idle', label: 'Responding!' };
    assignColonistJob(state, pawn);
    return;
  }

  if (pawn.job.type==='haul' && pawn.job.parcel) {
    stepStockDelivery(state,pawn,dt);
    return;
  }

  if (pawn.carrying) {
    if (!routeDelivery(state,pawn)) return;
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (arrived) {
      state.resources[pawn.carrying.type] =
        (state.resources[pawn.carrying.type] ?? 0) + pawn.carrying.amount;
      addFloatingText(
        state,
        pawn.x,
        pawn.y - 0.4,
        `+${pawn.carrying.amount} ${pawn.carrying.type.replace('_', ' ')}`,
        '#38bdf8'
      );
      pawn.carrying = null;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  const job = pawn.job;
  if (job.type === 'move') {
    // Story arrivals can be reloaded mid-route. The serializer drops paths.
    if (!pawn.path.length && job.targetX !== undefined && job.targetY !== undefined &&
        Math.hypot(job.targetX + 0.5 - pawn.x, job.targetY + 0.5 - pawn.y) > 1.5) {
      pawn.path = findPath(state, pawn.x, pawn.y, job.targetX, job.targetY, { faction: 'colony' });
    }
    if (movePawnAlongPath(state, pawn, dt)) pawn.job = { type: 'idle', label: 'Idle' };
    return;
  }
  if (job.type === 'idle') {
    if (awaitingSupper(state,pawn)) return;
    const arrived = movePawnAlongPath(state, pawn, dt * 0.65);
    if (arrived) {
      const cIdx = getColonyIndex(state);
      const hasUrgentWork =
        cIdx.burningTiles.length > 0 ||
        (handsFreeActive(state)&&!!(state.weaponOrders?.items?.length||state.stockDelivery?.items?.length||pawn.sewingRequest)) ||
        cIdx.blueprints.length > 0 ||
        cIdx.designations.chop.length > 0 ||
        cIdx.designations.mine.length > 0 ||
        cIdx.designations.harvest.some(readyToHarvest) ||
        cIdx.designations.deconstruct.length > 0;
      const evalReady = !pawn.lastAiEval || state.gameTime - pawn.lastAiEval >= 0.55;
      if ((hasUrgentWork && evalReady) || !pawn.idleWaitUntil || state.gameTime >= pawn.idleWaitUntil) {
        pawn.lastAiEval = state.gameTime;
        assignColonistJob(state, pawn);
      }
    }
    return;
  }

  // Immediately cancel active work if the pawn's role/priority was turned Off (0 / false)
  const activeJobRole = JOB_TO_ROLE[job.type];
  if (activeJobRole && isRoleDisabledForPawn(pawn, activeJobRole)) {
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    return;
  }

  if (job.type === 'socialize' && job.care) {
    advanceCareJob(state,pawn,dt,movePawnAlongPath);
    return;
  }
  if (job.type === 'socialize' && job.lesson) {
    if (state.workshop?.lesson?.id !== job.lesson) pawn.job = { type:'idle',label:'Idle' };
    return;
  }
  if (job.type === 'socialize') {
    const buddy = state.pawns.find((p) => p.id === job.targetId && !p.dead && !p.downed && isAtCamp(p));
    if (!buddy) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const d = Math.hypot(buddy.x - pawn.x, buddy.y - pawn.y);
    if (d > 2.2) {
      if (pawn.path.length === 0) {
        pawn.path = findPath(state, pawn.x, pawn.y, buddy.x, buddy.y, { adjacentOk: true });
        if (pawn.path.length === 0) {
          pawn.job = { type: 'idle', label: 'Idle' };
          return;
        }
      }
      movePawnAlongPath(state, pawn, dt * 0.85);
      return;
    }
    pawn.facing = Math.atan2(buddy.y - pawn.y, buddy.x - pawn.x);
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= (job.progressMax ?? 2.4)) {
      performSocialInteraction(state, pawn, buddy, addThought, addAlert);
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'play_pet') {
    const pet = state.pawns.find((p) => p.id === job.targetId && !p.dead);
    if (!pet) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const d = Math.hypot(pet.x - pawn.x, pet.y - pawn.y);
    if (d > 1.8) {
      if (pawn.path.length === 0) {
        pawn.path = findPath(state, pawn.x, pawn.y, pet.x, pet.y, { adjacentOk: true });
      }
      movePawnAlongPath(state, pawn, dt * 0.85);
      return;
    }
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= 2.2) {
      const beforeJoy = pawn.joy ?? 75;
      pawn.joy = Math.min(100, beforeJoy + 18);
      finishGame(state,pawn,pet,beforeJoy);
      pawn.bondedPetId = pet.id;
      setSpeechBubble(pawn, '🐾', state.gameTime, 4, `Good ${pet.name}!`);
      setSpeechBubble(pet, '❤️', state.gameTime, 4);
      addThought(pawn, 'played_pet', `Played with ${pet.name}`, 6, 130, state.gameTime);
      sound.play('nuzzle');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'hearth' || job.type === 'warm_up' || job.type === 'shelter') {
    const arrived = movePawnAlongPath(state, pawn, dt * 0.8);
    if (!arrived) return;
    job.progress = (job.progress ?? 0) + dt;
    pawn.joy = Math.min(100, (pawn.joy ?? 75) + dt * 4.5);
    pawn.comfort = Math.min(100, (pawn.comfort ?? 70) + dt * 5);
    if (job.type === 'hearth' && Math.random() < dt * 0.35) {
      setSpeechBubble(pawn, '🔥', state.gameTime, 3.2, 'Cozy');
    }
    if (job.progress >= (job.progressMax ?? 4.0)) {
      if (job.type === 'hearth') {
        addThought(pawn, 'hearth_warmth', 'Relaxed by hearth', 5, 130, state.gameTime);
      } else if (job.type === 'warm_up') {
        addThought(pawn, 'warmed_up', 'Warmed by the fire', 4, 110, state.gameTime);
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'clean') {
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (!arrived) return;
    job.progress = (job.progress ?? 0) + dt * workMult;
    if (job.progress >= 1.4) {
      if (job.targetX !== undefined && job.targetY !== undefined) {
        const ct = state.tiles[job.targetY]?.[job.targetX];
        if (ct) {
          ct.filth = 0;
          markGridDirty(state);
        }
      }
      addFloatingText(state, pawn.x, pawn.y - 0.5, 'Cleaned!', '#a7f3d0');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'tailor') {
    const stationMod = getStationRoomWorkModifiers(state, job.targetX, job.targetY);
    const linkMod =
      job.targetX !== undefined && job.targetY !== undefined
        ? getWorkshopLinkBonus(state, job.targetX, job.targetY).workSpeedMultiplier
        : 1.0;
    stepTailoring(state, pawn, dt, workMult * stationMod.speedMultiplier * linkMod);
    return;
  }

  if (job.type === 'workshop') {
    const targetTile =
      job.targetX !== undefined && job.targetY !== undefined
        ? state.tiles[Math.floor(job.targetY)]?.[Math.floor(job.targetX)]
        : undefined;
    if (targetTile?.structure?.brokenDown) {
      pawn.job = { type: 'idle', label: 'Machine broken down' };
      return;
    }
    const stationMod = getStationRoomWorkModifiers(state, job.targetX, job.targetY);
    const linkMod =
      job.targetX !== undefined && job.targetY !== undefined
        ? getWorkshopLinkBonus(state, job.targetX, job.targetY).workSpeedMultiplier
        : 1.0;
    stepBatch(state, pawn, dt, workMult * stationMod.speedMultiplier * linkMod);
    return;
  }
  if (job.type === 'craft_weapon') {
    const targetTile =
      job.targetX !== undefined && job.targetY !== undefined
        ? state.tiles[Math.floor(job.targetY)]?.[Math.floor(job.targetX)]
        : undefined;
    if (targetTile?.structure?.brokenDown) {
      pawn.job = { type: 'idle', label: 'Machine broken down' };
      return;
    }
    const stationMod = getStationRoomWorkModifiers(state, job.targetX, job.targetY);
    const linkMod =
      job.targetX !== undefined && job.targetY !== undefined
        ? getWorkshopLinkBonus(state, job.targetX, job.targetY).workSpeedMultiplier
        : 1.0;
    stepWeaponOrder(state, pawn, dt, workMult * stationMod.speedMultiplier * linkMod);
    return;
  }

  if (job.type === 'bury') {
    stepBurial(state, pawn, dt, workMult);
    return;
  }

  if (job.type === 'visit_grave') {
    const arrived = movePawnAlongPath(state, pawn, dt * 0.8);
    if (!arrived) return;
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= 3.0) {
      const grave=state.tiles[job.targetY??-1]?.[job.targetX??-1];
      if(!grave?.structure?.buriedName || Math.hypot(pawn.x-grave.x-.5,pawn.y-grave.y-.5)>1.6){
        pawn.job={type:'idle',label:'Idle'};return;
      }
      setSpeechBubble(pawn, '🕯️', state.gameTime, 2.5, 'For '+grave.structure.buriedName+'.');
      pawn.joy = Math.min(100, (pawn.joy ?? 75) + 10);
      addThought(pawn, 'paid_respects', 'Paid respects at grave', 4, 140, state.gameTime);
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'hunt') {
    const prey = state.pawns.find((p) => p.id === job.targetId && !p.dead && p.markedForHunt);
    if (!prey) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const w = WEAPONS[pawn.weapon];
    const dist = Math.hypot(prey.x - pawn.x, prey.y - pawn.y);
    if (dist <= w.range) {
      pawn.path = [];
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, prey);
      }
    } else {
      if (pawn.path.length === 0) {
        pawn.path = findPath(state, pawn.x, pawn.y, prey.x, prey.y, { adjacentOk: true });
      }
      movePawnAlongPath(state, pawn, dt);
    }
    return;
  }

  if (job.type === 'eat') {
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (!arrived) return;
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= 1.5) {
      if (state.resources.meal <= mealHeld(state) && state.resources.raw_food <= 0) {
        pawn.job = { type: 'idle', label: 'Looking for food' };
        return;
      }
      if (state.resources.meal > mealHeld(state)) {
        settleKitchen(state);
        state.resources.meal -= 1;
        notePortion(state);
        const dish=servedDish(state,pawn,ateMeal(state,pawn));
        pawn.food = Math.min(100, pawn.food + 74 + (dish?.fullness??0));
        addThought(pawn, 'ate_meal', dish ? 'Ate '+dish.name.toLowerCase() : 'Ate warm meal', 6+(dish?.mood??0), 110, state.gameTime);
        setSpeechBubble(pawn, '🍲', state.gameTime, 3.0);
        addFloatingText(state, pawn.x, pawn.y - 0.5, dish?.name??'Yum! +Meal', '#4ade80');
      } else if (state.resources.raw_food > 0) {
        state.resources.raw_food -= 1;
        settleKitchen(state,1);
        notePortion(state);
        pawn.food = Math.min(100, pawn.food + 45);
        addThought(pawn, 'ate_raw', 'Ate raw food', -4, 80, state.gameTime);
      }
      const nearTable =
        job.targetX !== undefined &&
        job.targetY !== undefined &&
        Math.hypot(pawn.x - job.targetX - .5, pawn.y - job.targetY - .5) < 1.65 &&
        state.tiles[job.targetY]?.[job.targetX]?.structure?.type === 'table';
      recordMeal(state, pawn, nearTable);
      if (nearTable) {
        addThought(pawn, 'ate_table', 'Ate at table', 4, 120, state.gameTime);
        pawn.comfort = Math.min(100, (pawn.comfort ?? 70) + 12);
      } else {
        addThought(pawn, 'no_table', 'Ate without table', -3, 90, state.gameTime);
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'sleep') {
    if (!prepareRestRoute(state, pawn)) {
      planRest(state, pawn, pawn.hp < pawn.maxHp * 0.85 || !!pawn.illness || impair.woundedParts.length > 0);
      return;
    }
    movePawnAlongPath(state, pawn, dt);
    if (!isResting(pawn)) {
      job.label = restJobLabel(pawn);
      return;
    }
    const tile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
    const inBed = job.targetX !== undefined && isAnyMedicalBedTile(tile); // Validated above, ground rest earns no bed bonus.
    const isMedBed = inBed && isHospitalBedTile(tile);
    const hasVitals = inBed && hasNearbyVitalsMonitor(state, Math.floor(pawn.x), Math.floor(pawn.y));
    const onMandatoryRest = isPawnOnMandatoryBedRest(pawn);
    if (job.label !== 'Recovering in bed') {
      job.label = onMandatoryRest
        ? 'Recovering in bed'
        : isMedBed
          ? 'Resting in Med Bed'
          : inBed
            ? 'Sleeping in Bed'
            : 'Sleeping on ground';
    }
    const room = getRoomAt(state, pawn.x, pawn.y);
    const localThermal = getLiveRoomTemperatureAt(state, pawn.x, pawn.y);
    const inHospital = room?.kind === 'hospital';
    const medTechBonus = state.research.unlocked.medicine_craft ? 1.45 : 1.0;
    const hospitalBonus = inHospital ? 1.35 : 1.0;
    const cleanlinessHealMult = room?.enclosed
      ? Number(Math.max(0.85, Math.min(1.15, 0.85 + room.cleanliness * 0.3)).toFixed(2))
      : 1.0;
    const sheltered = Boolean(room?.enclosed);
    const warmInsulatedSleep =
      sheltered &&
      ((localThermal.roomTemp >= 14 && localThermal.roomTemp <= 26) ||
        (localThermal.ambientTemp <= 0 && localThermal.roomTemp > 5 && localThermal.heatGainC >= 8));
    const thermalSleepMult = warmInsulatedSleep
      ? 1.12
      : localThermal.roomTemp <= 2 && localThermal.roomTemp + warmth(pawn) <= 5
        ? 0.82
        : localThermal.openDoorCount > 0 && localThermal.doorExchangeDeltaC <= -2 && localThermal.roomTemp < 14
          ? 0.92
          : 1.0;
    const restRate = (inBed ? (sheltered ? 17 : 12.5) : 9) * thermalSleepMult;
    pawn.rest = Math.min(100, pawn.rest + restRate * dt * (inBed && sheltered && (room?.bedCount ?? 0) > 1 && pawn.origin?.limitation === "light_sleeper" ? 0.8 : 1));
    pawn.comfort = Math.min(100, (pawn.comfort ?? 70) + (inBed ? (sheltered ? 10 : 5) : 2) * thermalSleepMult * dt);

    const vitalsHealMult = hasVitals ? 1.2 : 1.0;
    const healRate = (isMedBed ? 3.2 : inBed ? 1.5 : 0.65) * medTechBonus * hospitalBonus * cleanlinessHealMult * vitalsHealMult;
    if (onMandatoryRest) {
      const prevSec = Math.floor(Math.max(0, state.gameTime - dt));
      const currSec = Math.floor(state.gameTime);
      const extPawn = pawn as LiveMedPawn;
      extPawn.inBedForRecovery = inBed;
      if (currSec > prevSec) {
        const rec = getPawnMedicalRecovery(pawn);
        const tended = rec.lastTendedDay >= 0 && state.day - rec.lastTendedDay <= 2;
        const stepRes = stepBedRestRecovery(rec, (currSec - prevSec) / SECONDS_PER_DAY, {
          inBed,
          inHospitalBed: isMedBed,
          hasVitalsMonitor: hasVitals,
          tended,
          doctorSkill: extPawn.tendedDoctorSkill ?? 0,
          currentDay: state.day,
          currentHp: pawn.hp,
          maxHp: pawn.maxHp,
        });
        storeSparseMedicalRecovery(pawn, stepRes.recovery);
        extPawn.inBedForRecovery = inBed && stepRes.stillRestricted;
        if (stepRes.newHp !== undefined) {
          pawn.hp = Math.min(pawn.maxHp, Math.max(pawn.hp, stepRes.newHp));
        }
        if (stepRes.recoveredNow) {
          addFloatingText(state, pawn.x, pawn.y - 0.65, 'Cleared for Duty!', '#4ade80');
          addThought(pawn, 'recovered_bed_rest', 'Recovered after bed rest', 4, 120, state.gameTime);
        }
      }
    } else if (pawn.hp < pawn.maxHp) {
      pawn.hp = Math.min(pawn.maxHp, pawn.hp + healRate * dt);
    }
    healPawnLimbs(pawn, healRate * 0.55 * dt);

    if (pawn.illness && isMedBed) {
      pawn.illness.immunity = Math.min(1, pawn.illness.immunity + dt * 0.015 * medTechBonus * hospitalBonus * cleanlinessHealMult * vitalsHealMult);
    }
    if (inBed) {
      if (tile?.structure?.history && !tile.structure.history.firstUserId) {
        tile.structure.history.firstUserId = pawn.id;
        tile.structure.history.firstUserName = pawn.name;
      }
      addThought(pawn, 'slept_bed', 'Slept in bed', 5, 130, state.gameTime);
      if (room && room.enclosed) {
        const roomBonus =
          room.kind === 'bedroom'
            ? Math.min(10, Math.round(4 + room.impressiveness / 15))
            : room.kind === 'hospital'
              ? 6
              : Math.min(6, Math.round(2 + room.impressiveness / 25));
        addThought(
          pawn,
          'cozy_shelter',
          room.kind === 'bedroom'
            ? `Private Bedroom (${room.impressiveness})`
            : `Enclosed ${room.kind.charAt(0).toUpperCase() + room.kind.slice(1)}`,
          roomBonus,
          160,
          state.gameTime
        );
        if (localThermal.ambientTemp <= 5 && warmInsulatedSleep) {
          addThought(pawn, 'warm_bedroom', 'Warm insulated bedroom', 3, 140, state.gameTime);
        } else if (localThermal.roomTemp <= 2 && localThermal.roomTemp + warmth(pawn) <= 5) {
          addThought(pawn, 'chilly_sleep', 'Slept in a freezing room', -3, 110, state.gameTime);
        }
      } else {
        addThought(pawn, 'slept_outside', 'Slept outdoors', -6, 120, state.gameTime);
      }
    } else {
      addThought(pawn, 'slept_ground', 'Slept on ground', -5, 100, state.gameTime);
    }
    if (pawn.rest >= 96 && (pawn.hp >= pawn.maxHp * 0.85 || !isMedBed) && !isPawnOnMandatoryBedRest(pawn)) {
      if (tile?.structure?.claimedBy === pawn.id) tile.structure.claimedBy = undefined;
      (pawn as LiveMedPawn).inBedForRecovery = false;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'rescue' || job.type === 'tend') {
    const patient = state.pawns.find((p) => p.id === job.targetId && !p.dead && isAtCamp(p));
    if (!patient || activeMedic(state, patient)?.id !== pawn.id ||
        (job.rescuePhase !== 'evacuating' && !patient.downed && recovering(state, patient)) ||
        (job.type === 'tend' && patient.bleeding <= 0 && patient.hp >= patient.maxHp * 0.92 &&
          !patient.illness && getPawnImpairment(patient).woundedParts.length === 0)) {
      (pawn as LiveMedPawn).carryingPawnId = null;
      pawn.job = { type: 'idle', label: 'Idle' };
      pawn.path = [];
      return;
    }
    if (job.rescuePhase === 'evacuating' && (patient.downed || patient.bleeding > 0 || patient.drafted)) {
      (pawn as LiveMedPawn).carryingPawnId = null;
      pawn.job = {type:'idle', label:'Evacuation interrupted'};
      pawn.path = [];
      return;
    }
    if (job.rescuePhase === 'evacuating') {
      const bed = state.tiles[job.targetY!]?.[job.targetX!];
      const target = {x: job.targetX! + 0.5, y: job.targetY! + 0.5};
      const available = isAnyMedicalBedTile(bed) &&
        !state.pawns.some(p => p !== patient && isCampColonist(p) && p.job.type === 'sleep' &&
          p.job.targetX === bed!.x && p.job.targetY === bed!.y);
      // Treatment is possible from an adjacent tile. Step up to the patient
      // before carrying them, even after loading an old save without a path.
      const pickup = pawn.x !== patient.x || pawn.y !== patient.y;
      const path = available && evacuationPath(state, pawn, pickup ? patient : target);
      if (!path) {
        (pawn as LiveMedPawn).carryingPawnId = null;
        patient.job = { type: 'idle', label: 'Stable · no safe bed route' };
      } else {
        pawn.path = path;
        const arrived = movePawnAlongPath(state, pawn, dt * 0.78);
        if (pickup) return;
        (pawn as LiveMedPawn).carryingPawnId = patient.id;
        patient.x = pawn.x;
        patient.y = pawn.y;
        if (!arrived) return;
        (pawn as LiveMedPawn).carryingPawnId = null;
        (patient as LiveMedPawn).inBedForRecovery = true;
        patient.job = {type:'sleep', targetX: bed!.x, targetY: bed!.y, label:'Recovering in bed'};
      }
      pawn.path = [];
      pawn.job = {type: 'idle', label: 'Idle'};
      return;
    }
    if (!checkApproach(state, pawn, patient)) {
      pawn.path = [];
      pawn.job = {type: 'idle', label: 'No safe route'};
      return;
    }
    if (pawn.path.length) {
      movePawnAlongPath(state, pawn, dt);
      return;
    }
    const medMult = state.research.unlocked.medicine_craft ? 1.35 : 1.0;
    job.progress = (job.progress ?? 0) + dt * treatmentRate(state, pawn);
    job.progressMax = 3.6;
    if (job.progress >= 3.6) {
      const wasDowned = patient.downed;
      const alreadyTreated = recovering(state, patient);
      const hasMed = !alreadyTreated && state.resources.medicine >= 1 && allowTreatmentSupply(state, pawn);
      if (hasMed) state.resources.medicine -= 1;
      patient.bleeding = 0;
      patient.medicalRecoveryUntil = state.gameTime + 12;
      // Realistic recovery: stops bleeding & restores modest HP (+16..+24), not instant full HP!
      const healAmt = alreadyTreated ? 0 : Math.round((hasMed ? 22 : 12) * medMult);
      patient.hp = Math.min(patient.maxHp, patient.hp + healAmt);
      if (!alreadyTreated) healPawnLimbs(patient, hasMed ? 8 : 4, pawn.name);
      if (patient.illness && !alreadyTreated) {
        patient.illness.immunity = Math.min(1, patient.illness.immunity + (hasMed ? 0.34 : 0.16));
      }
      if (wasDowned) {
        patient.downed = false;
        patient.stabilizedWhileDown = false;
        const severeWounds = patient.bodyParts
          ? Object.values(patient.bodyParts).filter((bp) => bp.status === 'wounded' || bp.status === 'critical').length
          : 1;
        const reqDays = Math.max(
          1.5,
          computeRequiredBedRestDays(patient.hp / Math.max(1, patient.maxHp), severeWounds)
        );
        assignPawnMandatoryBedRest(state, patient, reqDays, 'Post-rescue bed rest', {
          doctorSkill: pawn.skills.medical,
        });
        // Stabilize another casualty before escorting a stable patient.
        const urgent = state.pawns.some(p => p !== patient && urgentPatient(p) && p.bleeding > 0 && !activeMedic(state,p));
        const preferredBed = urgent ? null : findBestMedicalBedForPatient(state, patient);
        const reachablePreferred =
          preferredBed &&
          evacuationPath(state, pawn, { x: preferredBed.x + 0.5, y: preferredBed.y + 0.5 })
            ? preferredBed
            : null;
        const bed = urgent ? null : (reachablePreferred ?? planRest(state, patient, true));
        patient.path = [];
        if (bed) {
          patient.rest = Math.min(patient.rest, 55);
          // Legacy jobs may lack a phase. They still need a physical escort.
          job.rescuePhase = 'evacuating';
          job.targetX = bed.x;
          job.targetY = bed.y;
          job.label = 'Evacuating ' + patient.name;
          patient.job.label = 'Being evacuated';
        } else {
          patient.job = { type: 'idle', label: 'Stable · recovering in place' };
        }
        recordRescueBond(state, pawn, patient, addAlert);
        setSpeechBubble(patient, '❤️', state.gameTime, 5, `Thanks, ${pawn.name}!`);
      } else {
        if (isPawnOnMandatoryBedRest(patient)) {
          const curRec = getPawnMedicalRecovery(patient);
          assignPawnMandatoryBedRest(state, patient, curRec.bedRestDaysRemaining, curRec.bedRestReason, {
            doctorSkill: Math.max((patient as LiveMedPawn).tendedDoctorSkill ?? 0, pawn.skills.medical),
          });
        }
        adjustRelation(state, patient.id, pawn.id, 6, true);
      }
      if (pawn.lifeStats) pawn.lifeStats.patientsTended += 1;
      maybeRecordRiverMedicTreatmentMemory(state, pawn, patient);
      grantTechDiscoveryBoost(state, 'medicine_craft', `${pawn.name} performed field triage`, 0.2);
      addThought(patient, 'tended', `Treated by ${pawn.name}`, 6, 120, state.gameTime);
      maybeLevelSkill(state, pawn, 'medical', 0.35, wasDowned ? 'rescue-' + patient.id : undefined);
      addFloatingText(
        state,
        patient.x,
        patient.y - 0.5,
        hasMed ? `+Tended (${pawn.name})` : '+Bandaged',
        '#4ade80'
      );
      sound.play('good');
      if (job.rescuePhase !== 'evacuating') pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'haul') {
    const idx = state.groundItems.findIndex((i) => i.id === job.targetId);
    if (idx === -1) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const item = state.groundItems[idx];
    const pickup = state.tiles[Math.floor(item.y)]?.[Math.floor(item.x)];
    const inReach = () => Math.hypot(item.x - pawn.x, item.y - pawn.y) < 1.8;
    if (!pickup || pickup.zone==='stockpile' || !hasStorage(state,item)) {
      pawn.path=[];
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    // Save files omit routes. Never transfer distant items on the first tick back.
    if (!pawn.path.length && !inReach()) {
      pawn.path=findPath(state,pawn.x,pawn.y,item.x,item.y,{adjacentOk:true});
      if (!pawn.path.length) {
        pawn.job = { type: 'idle', label: 'Idle' };
        return;
      }
    }
    const arrived = movePawnAlongPath(state, pawn, dt);
    if ((arrived && inReach()) || Math.hypot(item.x - pawn.x, item.y - pawn.y) < 1.1) {
      pawn.carrying = { type: item.type, amount: item.amount };
      state.groundItems.splice(idx, 1);
      routeDelivery(state,pawn);
    }
    return;
  }

  const tx = job.targetX;
  const ty = job.targetY;
  if (tx === undefined || ty === undefined) {
    pawn.job = { type: 'idle', label: 'Idle' };
    return;
  }
  const tile = state.tiles[ty]?.[tx];
  if (!tile) {
    pawn.job = { type: 'idle', label: 'Idle' };
    return;
  }

  if (job.type==='harvest' && job.shiftPlan?.startsWith('forage-') && !continueForage(state,pawn,tile)) {
    pawn.path=[];
    pawn.job={type:'idle',label:'Idle'};
    return;
  }

  const dist = Math.hypot(tx + 0.5 - pawn.x, ty + 0.5 - pawn.y);
  if (dist > 1.55) {
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, tx, ty, { adjacentOk: job.type !== 'sow' });
      if (pawn.path.length === 0) {
        pawn.job = { type: 'idle', label: 'Idle' };
        return;
      }
    }
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  if (job.type === 'firefight') {
    if (!tile.fire || tile.fire <= 0) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    tile.fire = Math.max(0, tile.fire - dt * 0.72 * workMult);
    job.progress = 1 - tile.fire;
    job.progressMax = 1;
    if (Math.random() < dt * 4) spawnParticles(state, tx + 0.5, ty + 0.5, '#cbd5e1', 2, 1.4);
    if (tile.fire <= 0) {
      tile.fire = 0;
      markGridDirty(state);
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Fire Out!', '#38bdf8');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'recreation') {
    const venueType = tile.structure?.type;
    if (
      venueType !== 'horseshoe_pin' &&
      venueType !== 'tavern_bar' &&
      venueType !== 'hearth_cafe' &&
      venueType !== 'game_hall'
    ) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt;
    const joyRate = venueType === 'horseshoe_pin' ? 9 : 13;
    pawn.joy = Math.min(100, (pawn.joy ?? 75) + dt * joyRate);
    if (job.progress >= 2.4) {
      if (venueType === 'tavern_bar') {
        setSpeechBubble(pawn, '🍺', state.gameTime, 3.8, 'Cheers at the Tavern!');
        addThought(pawn, 'visited_tavern', 'Unwound at the Frontier Tavern', 10, 180, state.gameTime);
        applyPawnStress(state, pawn, -28, 'Frontier Tavern evening');
        addFloatingText(state, pawn.x, pawn.y - 0.5, '+10 Tavern!', '#f59e0b');
      } else if (venueType === 'hearth_cafe') {
        setSpeechBubble(pawn, '☕', state.gameTime, 3.8, 'Warm cup at the Cafe!');
        addThought(pawn, 'visited_cafe', 'Warm tea at the Hearth Cafe', 9, 180, state.gameTime);
        applyPawnStress(state, pawn, -24, 'Hearth Cafe break');
        addFloatingText(state, pawn.x, pawn.y - 0.5, '+9 Cafe!', '#fb923c');
      } else if (venueType === 'game_hall') {
        setSpeechBubble(pawn, '♟️', state.gameTime, 3.8, 'Great match!');
        addThought(pawn, 'visited_game_hall', 'Played games & music', 9, 180, state.gameTime);
        applyPawnStress(state, pawn, -26, 'Entertainment Hall match');
        addFloatingText(state, pawn.x, pawn.y - 0.5, '+9 Rec!', '#38bdf8');
      } else {
        setSpeechBubble(pawn, '🎯', state.gameTime, 3.8, 'Nice throw!');
        addThought(pawn, 'had_fun', 'Played horseshoes', 6, 150, state.gameTime);
        applyPawnStress(state, pawn, -12, 'Horseshoes break');
        addFloatingText(state, pawn.x, pawn.y - 0.5, '+6 Fun!', '#facc15');
      }
      sound.play('good');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'research') {
    if (isRoleDisabledForPawn(pawn, 'researcher')) {
      pawn.job = { type: 'idle', label: 'Idle' };
      pawn.path = [];
      return;
    }
    const techId = state.research.activeTech;
    if (!techId || state.research.unlocked[techId] || tile.structure?.type !== 'research_bench') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const def = TECH_TREE.find((t) => t.id === techId)!;
    // Validate prerequisites before progressing
    if (def.requires && !def.requires.every((req) => state.research.unlocked[req])) {
      state.research.activeTech = null;
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const powerMult = getColonyPower(state).powered ? 1.25 : 0.85;
    const labMod = getStationRoomWorkModifiers(state, tx, ty, 'research_bench');
    const labBonus = labMod.speedMultiplier;
    const linkBonus = getWorkshopLinkBonus(state, tx, ty).researchSpeedMultiplier;
    // Realistic pacing (~0.48 - 0.72 RP/s -> Tier 1 ~2.5-3.5 min sim / 1.5-2.0 days, Full Tree ~10-14 days!)
    const rate = (0.26 + pawn.skills.intellectual * 0.032) * workMult * powerMult * labBonus * linkBonus;
    const gained = dt * rate;
    state.research.progress[techId] = Math.min(def.cost, state.research.progress[techId] + gained);
    if (pawn.lifeStats) pawn.lifeStats.researchPoints += gained;
    finishVacancy(state,pawn,'research');
    finishAdvice(state,pawn,'research');
    recordDeskUse(state, pawn, tx, ty);
    job.progress = state.research.progress[techId];
    job.progressMax = def.cost;
    if (simulationRandom() < dt * 0.05) maybeLevelSkill(state, pawn, 'intellectual', 0.35);

    if (state.research.progress[techId] >= def.cost) {
      state.research.unlocked[techId] = true;
      if (techId === 'medicine_craft') {
        state.resources.medicine += 4;
      }
      finishStudy(state,pawn,techId);
      maybeLevelSkill(state, pawn, 'intellectual', 0.65, techId);
      sound.play('research');
      addAlert(
        state,
        `Tech Unlocked: ${def.name}!`,
        `${def.effectSummary} Open Tech to choose your next project.`,
        'good',
        tx,
        ty
      );
      addFloatingText(state, tx + 0.5, ty + 0.2, `Unlocked ${def.name}!`, '#c084fc');
      // Do NOT silently auto-advance: let player consciously choose their next technology!
      state.research.activeTech = null;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'build') {
    if (!tile.blueprint || projectOnHold(state, tile)) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const bpDef = STRUCTURES[tile.blueprint.structure];
    if (!bpDef.walkable && Math.floor(pawn.x) === tx && Math.floor(pawn.y) === ty) {
      const exit = findBestExitTile(state, tx, ty, 'colony');
      if (tile.blueprint.projectId || tile.blueprint.playerOrder) {
        pawn.path = [exit];
        movePawnAlongPath(state,pawn,dt);
        return;
      }
      pawn.x = exit.x;
      pawn.y = exit.y;
      pawn.path = [];
    }
    if ((tile.blueprint.projectId || tile.blueprint.playerOrder) && !bpDef.walkable && state.pawns.some(other =>
        !other.dead && isAtCamp(other) && Math.floor(other.x) === tx && Math.floor(other.y) === ty)) {
      // Give passers-by room to walk clear. Never build over a sleeping or downed resident.
      pawn.job = { type:'idle', label:'Waiting for a clear site' };
      pawn.path = [];
      return;
    }
    const rate = (1 + pawn.skills.construction * 0.09) * workMult * useTools(state,'tools',dt);
    tile.blueprint.progress += dt * rate;
    job.progress = tile.blueprint.progress;
    job.progressMax = tile.blueprint.workRequired;
    if (Math.random() < dt * 3) spawnParticles(state, tx + 0.5, ty + 0.5, '#fbbf24', 2, 1.4);
    if (tile.blueprint.progress >= tile.blueprint.workRequired) {
      // Pay for clearing only when a worker actually finishes construction.
      // A canceled plan must neither remove a tree nor create timber out of thin air.
      if (tile.natural === 'tree' || tile.natural === 'berry_bush') {
        if (tile.natural === 'tree') state.resources.wood += 10;
        else if (readyToHarvest(tile)) gatherIngredient(state,'berries',3);
        tile.natural = 'none';
        if (tile.designation === 'chop' || tile.designation === 'harvest') tile.designation = 'none';
      }
      const st = tile.blueprint.structure;
      const def = STRUCTURES[st];
      let isMasterwork = false;
      let autoDoorTrapPrevented = false;
      if (st === 'wood_floor' || st === 'stone_floor') {
        tile.terrain = st;
      } else {
        isMasterwork = pawn.skills.construction >= 8 && simulationRandom() < 0.28;
        const finalHp = isMasterwork ? Math.round(def.maxHp * 1.35) : def.maxHp;
        const matchedRecipOffer =
          st === 'bed'
            ? state.reciprocityOffers?.find(
                (o) =>
                  o.kind === 'build_bed' &&
                  o.status === 'accepted' &&
                  o.targetX === tx &&
                  o.targetY === ty
              )
            : undefined;
        const structHistory: StructureHistory = {
          id: uid('hist'),
          builtById: pawn.id,
          builtByName: pawn.name,
          builtDay: state.day,
          ...(matchedRecipOffer
            ? {
                reciprocalForName: matchedRecipOffer.beneficiaryName,
                eventId: matchedRecipOffer.eventId,
              }
            : {}),
        };
        if (matchedRecipOffer) {
          matchedRecipOffer.status = 'completed';
        }
        tile.structure = {
          type: st,
          hp: finalHp,
          maxHp: finalHp,
          ...(st === 'wood_generator' || st === 'chemfuel_generator' ? { fuelLevel: 0.5 } : {}),
          quality: isMasterwork ? 'masterwork' : 'normal',
          qualityTitle: isMasterwork ? `"${state.colonyName} Day ${state.day} Pride"` : undefined,
          cooldown: 0,
          history: structHistory,
        };
        if (isMasterwork) {
          addPawnMemory(state, pawn, {
            kind: 'masterwork',
            moodDelta: 8,
            opinionDelta: 0,
            summary: `Crafted a Masterwork ${def.name} on Day ${state.day}!`,
          });
          setSpeechBubble(pawn, '✨', state.gameTime, 4.5, 'Masterwork!');
        }
        if (!def.walkable) {
          for (const other of state.pawns) {
            if (other.dead || !isAtCamp(other)) continue;
            if (Math.floor(other.x) === tx && Math.floor(other.y) === ty) {
              const exit = findBestExitTile(state, tx, ty, other.faction);
              other.x = exit.x;
              other.y = exit.y;
              other.path = [];
            }
          }
          if (st === 'wood_wall' || st === 'stone_wall' || st === 'bio_alloy_wall') {
            markGridDirty(state);
            const colonyAnchor = getColonyCenter(state);
            const anchorWalk = findNearestWalkable(state, colonyAnchor.x, colonyAnchor.y, 'colony');
            for (const col of state.pawns) {
              if (!isCampColonist(col) || col.downed) continue;
              if (Math.hypot(col.x - (tx + 0.5), col.y - (ty + 0.5)) > 6) continue;
              if (Math.hypot(col.x - anchorWalk.x, col.y - anchorWalk.y) <= 1.8) continue;
              // A* also returns [] for arrival. Compare actual connected regions
              // before replacing a paid wall with an emergency door.
              if (!canColonyReach(state, col.x, col.y, anchorWalk.x, anchorWalk.y)) {
                tile.structure = {
                  type: 'door',
                  hp: STRUCTURES.door.maxHp,
                  maxHp: STRUCTURES.door.maxHp,
                  quality: 'normal',
                  cooldown: 0,
                  history: structHistory,
                };
                autoDoorTrapPrevented = true;
                break;
              }
            }
          }
        }
      }
      tile.blueprint = null;
      markGridDirty(state);
      state.stats.structuresBuilt += 1;
      if (pawn.lifeStats) pawn.lifeStats.structuresBuilt += 1;
      finishVacancy(state,pawn,'build');
      finishAdvice(state,pawn,'build');
      sound.play(isMasterwork ? 'milestone' : 'build');
      addFloatingText(
        state,
        tx + 0.5,
        ty + 0.3,
        autoDoorTrapPrevented
          ? 'Auto-Door (Anti-Trap)!'
          : isMasterwork
            ? `★ Masterwork ${def.shortName}!`
            : `Built ${def.shortName}`,
        autoDoorTrapPrevented ? '#38bdf8' : isMasterwork ? '#facc15' : '#fde047'
      );
      maybeLevelSkill(state, pawn, 'construction', 0.25, st);
      if (st === 'ship_reactor') {
        const chk = getModularShipChecklist(state);
        addAlert(
          state,
          'Ship Reactor Built!',
          chk.hullComplete
            ? 'Modular Starship hull complete! Ensure 200W stable grid power, then tap "Launch" to defend & escape Drift-7!'
            : `Reactor online! Next: ${chk.missingReasons[0] ?? 'Connect Structural Beams, Thrusters, AI Core & Cryptosleep Caskets.'}`,
          'good',
          tx,
          ty
        );
      } else if (isShipModuleType(st)) {
        const chk = getModularShipChecklist(state);
        if (chk.hullComplete) {
          addAlert(
            state,
            'Modular Starship Hull Complete!',
            'All ship support systems linked! Ensure 200W stable grid power, then tap "Launch" to escape Drift-7!',
            'good',
            tx,
            ty
          );
        }
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'repair') {
    if (!tile.structure || tile.structure.hp >= tile.structure.maxHp) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const healRate = (24 + pawn.skills.construction * 3) * workMult;
    tile.structure.hp = Math.min(tile.structure.maxHp, tile.structure.hp + healRate * dt);
    job.progress = tile.structure.hp;
    job.progressMax = tile.structure.maxHp;
    if (Math.random() < dt * 2.5) spawnParticles(state, tx + 0.5, ty + 0.5, '#fde047', 2, 1.2);
    if (tile.structure.hp >= tile.structure.maxHp) {
      if (!tile.structure.history) {
        tile.structure.history = {
          id: uid('hist'),
          builtDay: state.day,
        };
      }
      if (!tile.structure.history.notes) tile.structure.history.notes = [];
      tile.structure.history.notes.push(`Repaired on Day ${state.day}`);
      markGridDirty(state);
      sound.play('build');
      maybeLevelSkill(state, pawn, 'construction', 0.15);
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Repaired!', '#4ade80');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'deconstruct') {
    if (!tile.structure || tile.designation !== 'deconstruct') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * workMult;
    if (job.progress >= 1.5) {
      withdrawAppliance(state,tile);
      // Hand-dug graves contain no recoverable masonry.
      if (!tile.structure.earthGrave) refundResources(state, STRUCTURES[tile.structure.type].cost, 0.75);
      tile.structure = null;
      tile.designation = 'none';
      markGridDirty(state);
      sound.play('chop');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'chop') {
    if (tile.natural !== 'tree' || tile.designation !== 'chop') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    tile.naturalHp -= dt * 42 * workMult;
    job.progress = 100 - tile.naturalHp;
    job.progressMax = 100;
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, '#a16207', 2, 1.5);
      sound.play('chop');
    }
    if (tile.naturalHp <= 0) {
      tile.natural = 'none';
      tile.designation = 'none';
      markGridDirty(state);
      state.resources.wood += TREE_WOOD;
      recordTimber(state, tile);
      finishAdvice(state,pawn,'chop');
      maybeLevelSkill(state, pawn, 'growing', 0.14);
      addFloatingText(state, tx + 0.5, ty + 0.4, `+${TREE_WOOD} Wood`, '#d97706');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'mine') {
    if ((tile.natural !== 'rock' && tile.natural !== 'steel_ore') || tile.designation !== 'mine') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const rate = (30 + pawn.skills.mining * 3.5) * workMult * useTools(state,'picks',dt);
    tile.naturalHp -= dt * rate;
    job.progress = 100 - tile.naturalHp;
    job.progressMax = 100;
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, tile.natural === 'steel_ore' ? '#93c5fd' : '#94a3b8', 2, 1.8);
      sound.play('mine');
    }
    if (tile.naturalHp <= 0) {
      const isSteel = tile.natural === 'steel_ore';
      const yieldMult = state.research.unlocked.stonecutting ? 1.5 : 1.0;
      tile.natural = 'none';
      tile.designation = 'none';
      markGridDirty(state);
      if (pawn.lifeStats) pawn.lifeStats.tilesMined += 1;
      finishVacancy(state,pawn,'mine');
      maybeLevelSkill(state, pawn, 'mining', 0.25, isSteel ? 'steel' : 'rock');
      if (isSteel) {
        const amt = Math.round(26 * yieldMult);
        state.resources.steel += amt;
        deliveredSteel(state,pawn,tile,amt);
        finishAdvice(state,pawn,'mine');
        grantTechDiscoveryBoost(state, 'electricity', `${pawn.name} extracted conductive steel ore`, 0.2);
        addFloatingText(state, tx + 0.5, ty + 0.4, `+${amt} Steel`, '#7dd3fc');
      } else {
        const amt = Math.round(18 * yieldMult);
        state.resources.stone += amt;
        stoneDelivered(state,pawn,tile,amt);
        finishAdvice(state,pawn,'mine');
        if ((pawn.lifeStats?.tilesMined ?? 0) >= 3) {
          grantTechDiscoveryBoost(state, 'stonecutting', `${pawn.name} mastered bedrock fracture lines`, 0.2);
        }
        addFloatingText(state, tx + 0.5, ty + 0.4, `+${amt} Stone`, '#cbd5e1');
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'sow') {
    if (tile.zone !== 'grow' || tile.zonePolicy || tile.natural !== 'none' || tile.structure || tile.blueprint ||
        !fieldSoil(tile.terrain,cropPlan(tile))) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.growing * 0.09) * workMult;
    if (job.progress >= 1.1) {
      tile.natural = 'crop_rice';
      const seed=cropPlan(tile);
      if(seed==='rice')delete tile.crop;
      else tile.crop=seed;
      tile.naturalHp = 30;
      tile.cropGrowth = 0.05;
      markGridDirty(state);
      maybeLevelSkill(state, pawn, 'growing', 0.12);
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'harvest') {
    if (!readyToHarvest(tile) || !mayHarvest(tile)) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.growing * 0.09) * workMult;
    if (job.progress >= 1.2) {
      const plant=tile.natural==='berry_bush'?'berries':cropOf(tile);
      const product=crops[plant].product;
      const yieldAmt=product==='food'?foodYield(state,tile):cropYield(state,plant);
      if(product==='fiber')saveStraw(state,yieldAmt);
      else if(product==='medicine')state.resources.medicine+=yieldAmt;
      else {
        if(plant!=='flax'&&plant!=='cotton'&&plant!=='yarrow'&&plant!=='aloe')gatherIngredient(state,plant,yieldAmt);
        if(crops[plant].straw)saveStraw(state,crops[plant].straw);
        finishProvision(state,pawn,'harvest',yieldAmt);
      }
      if (pawn.lifeStats) pawn.lifeStats.cropsHarvested += 1;
      finishVacancy(state,pawn,'harvest');
      finishAdvice(state,pawn,'harvest');
      maybeLevelSkill(state, pawn, 'growing', 0.22, tile.natural + '-' + state.season);
      const payout=product==='fiber'?'Fiber':product==='medicine'?'Medicine':'Food';
      addFloatingText(state,tx+.5,ty+.4,'+'+yieldAmt+' '+payout,product==='food'?'#4ade80':crops[plant].color);
      if (tile.natural === 'crop_rice') {
        delete tile.crop;
        tile.natural = 'none';
        tile.cropGrowth = 0;
      } else {
        tile.cropGrowth = 0.1;
      }
      tile.designation = 'none';
      markGridDirty(state);
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'cook') {
    if (!tile.structure || (tile.structure.type !== 'campfire' && tile.structure.type !== 'stove')) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    if (tile.structure.type === 'stove' && tile.structure.brokenDown) {
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Stove Broken!', '#f59e0b');
      pawn.job = { type: 'idle', label: 'Stove broken down' };
      return;
    }
    if (tile.structure.type === 'stove' && !getColonyPower(state).powered) {
      addFloatingText(state, tx + 0.5, ty + 0.3, 'No Power!', '#f87171');
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    if (!recipeStillValid(state,pawn)) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const stoveBonus = tile.structure.type === 'stove' ? 1.85 : 1.0;
    const kitchenMod = getStationRoomWorkModifiers(state, tx, ty, tile.structure.type);
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.cooking * 0.08) * stoveBonus * workMult * kitchenMod.speedMultiplier;
    const recipe=recipes[job.dish??'standard'];
    if (job.progress >= recipe.work) {
      if (!finishRecipe(state,pawn)) {
        pawn.job={type:'idle',label:'Waiting for ingredients'};
        return;
      }
      state.stats.mealsCooked += 1;
      finishProvision(state,pawn,'cook',1);
      cookedMeal(state,pawn,tile,job.dish);
      recordStoveMeal(state,pawn,tile);
      if (pawn.lifeStats) pawn.lifeStats.mealsCooked += 1;
      finishVacancy(state,pawn,'cook');
      finishAdvice(state,pawn,'cook');
      maybeLevelSkill(state, pawn, 'cooking', 0.25, tile.structure.type + '-' + state.season);
      addFloatingText(state, tx + 0.5, ty + 0.3, job.dish ? '+1 '+recipe.name : tile.structure.type === 'stove' ? '+1 Fine Meal' : '+1 Meal', '#fb923c');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
  }
}

function updateDraftedColonist(state: GameState, pawn: Pawn, dt: number) {
  pawn.inCover = isPawnNearCover(state, pawn);

  if(pawn.draftAttackId || pawn.assault) {
    const locked=advanceAttack(state,pawn);
    if (locked && pawn.attackCooldown<=0) fireWeapon(state,pawn,locked);
    else if (pawn.path.length) movePawnAlongPath(state,pawn,dt);
    return;
  }
  if (pawn.path.length > 0) {
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  const w = WEAPONS[pawn.weapon];
  let target: Pawn | undefined;
  const chosen = defenseTarget(state,pawn);
  if (chosen) target = chosen;
  if (!target && chosen !== null) {
    let bestLosDist = Infinity;
    let bestLosTarget: Pawn | undefined;
    let bestBlockedDist = Infinity;
    let bestBlockedTarget: Pawn | undefined;
    for (const h of state.pawns) {
      if ((h.faction !== 'raider' && h.faction !== 'animal') || h.dead || h.downed || isWithdrawingUnderTruce(h)) continue;
      const d = Math.hypot(h.x - pawn.x, h.y - pawn.y);
      if (d > w.range) continue;
      if (hasLineOfSight(state, pawn.x, pawn.y, h.x, h.y)) {
        if (d < bestLosDist) {
          bestLosDist = d;
          bestLosTarget = h;
        }
      } else if (d < bestBlockedDist) {
        bestBlockedDist = d;
        bestBlockedTarget = h;
      }
    }
    target = bestLosTarget ?? bestBlockedTarget;
  }

  if (target) {
    const dist = Math.hypot(target.x - pawn.x, target.y - pawn.y);
    if (dist <= w.range) {
      pawn.job = { type: 'attack', targetId: target.id, label: `Firing at ${target.name}` };
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, target);
      }

    }
  } else {
    pawn.job = { type: 'idle', label: pawn.inCover ? 'In cover' : 'Holding position' };
  }
}

function updateWildlifeAI(state: GameState, pawn: Pawn, dt: number) {
  if (state.deerShelter?.stage === 'waiting' && state.deerShelter.deerId === pawn.id) return;
  if (pawn.path.length === 0) {
    if (simulationRandom() < dt * 0.4) {
      const dest = findNearestWalkable(
        state,
        pawn.x + (simulationRandom() - 0.5) * 6,
        pawn.y + (simulationRandom() - 0.5) * 6,
        'wildlife'
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'wildlife', maxIterations: 200 });
    }
  } else {
    movePawnAlongPath(state, pawn, dt);
  }
}

function updatePetAI(state: GameState, pawn: Pawn, dt: number) {
  // Defend against very close hostiles
  const nearbyHostile = state.pawns.find(
    (h) =>
      (h.faction === 'raider' || h.faction === 'animal') && !isWithdrawingUnderTruce(h) &&
      !h.dead &&
      !h.downed &&
      Math.hypot(h.x - pawn.x, h.y - pawn.y) <= 4.5
  );
  if (nearbyHostile) {
    const d = Math.hypot(nearbyHostile.x - pawn.x, nearbyHostile.y - pawn.y);
    if (d <= 1.45) {
      pawn.path = [];
      if (pawn.attackCooldown <= 0) {
        pawn.attackCooldown = 1.0;
        sound.play('hit');
        applyDamageToPawn(state, nearbyHostile, 10, true);
      }
      pawn.job = { type: 'attack', label: `Biting ${nearbyHostile.name}!` };
      return;
    }
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, nearbyHostile.x, nearbyHostile.y, {
        adjacentOk: true,
        faction: 'pet',
      });
    }
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  // Occasionally nuzzle a nearby colonist (+5 Mood!)
  if (simulationRandom() < dt * 0.08) {
    const friend = state.pawns.find(
      (c) =>
        isCampColonist(c) &&
        Math.hypot(c.x - pawn.x, c.y - pawn.y) <= 2.4
    );
    if (friend) {
      addThought(friend, 'nuzzled', 'Nuzzled by Rex', 5, 140, state.gameTime);
      addFloatingText(state, friend.x, friend.y - 0.6, '♥ Nuzzled +5', '#f472b6');
      sound.play('nuzzle');
    }
  }

  const fl = state.firstLight;
  if (fl?.enabled && fl.stage === 'rex_wrench' && fl.rexHasWrench) {
    if (pawn.path.length > 0) {
      movePawnAlongPath(state, pawn, dt * 0.9);
    }
    pawn.job = { type: 'idle', label: 'Holding a swiped wrench' };
    return;
  }

  if (underMandate(state) && pawn.job.type!=='move' && state.pawns.some(p=>
      p.job.play && p.job.targetId===pawn.id && !p.dead && !p.downed && Math.hypot(p.x-pawn.x,p.y-pawn.y)<=2)) {
    pawn.path=[];
    pawn.job={type:'idle',label:'Playing'};
    return;
  }
  if (pawn.path.length === 0) {
    if (simulationRandom() < dt * 0.55) {
      const center = getColonyCenter(state);
      const dest = findNearestWalkable(
        state,
        center.x + (simulationRandom() - 0.5) * 6,
        center.y + (simulationRandom() - 0.5) * 6,
        'pet'
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'pet', maxIterations: 250 });
    }
    pawn.job = { type: 'idle', label: 'Guarding colony' };
  } else {
    const isStorySprint = pawn.job.type === 'move';
    const arrived = movePawnAlongPath(state, pawn, dt * (isStorySprint ? 1.15 : 0.85));
    if (arrived || !isStorySprint) {
      pawn.job = { type: 'idle', label: 'Guarding colony' };
    }
  }
}

function inferNearestEdge(state: GameState, x: number, y: number): CardinalEdge {
  const dN = y;
  const dS = state.height - 1 - y;
  const dW = x;
  const dE = state.width - 1 - x;
  const m = Math.min(dN, dS, dW, dE);
  if (m === dN) return 'N';
  if (m === dS) return 'S';
  if (m === dW) return 'W';
  return 'E';
}

function isTileObstacleForHostile(tile: Tile | undefined, faction: PawnFaction): boolean {
  if (!tile) return false;
  if (!isTileWalkable(tile, faction)) return true;
  if (tile.structure?.type === 'sandbag') return true;
  return false;
}

function executeHostileBreach(
  state: GameState,
  pawn: Pawn,
  dt: number
): boolean {
  const btPos = pawn.breachTarget;
  if (!btPos) return false;
  const bt = state.tiles[btPos.y]?.[btPos.x];
  if (!bt || !isTileObstacleForHostile(bt, pawn.faction)) {
    pawn.breachTarget = null;
    pawn.stuckTimer = 0;
    pawn.path = [];
    return false;
  }

  pawn.job = {
    type: 'attack',
    targetX: bt.x,
    targetY: bt.y,
    label: 'Breaching perimeter!',
  };

  const dToBreach = Math.hypot(bt.x + 0.5 - pawn.x, bt.y + 0.5 - pawn.y);
  if (dToBreach > 1.65) {
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, bt.x, bt.y, {
        adjacentOk: true,
        faction: pawn.faction,
        maxIterations: 500,
      });
      if (pawn.path.length === 0) {
        // Another obstacle sits between pawn and bt — retarget closer blocker
        const closer = findNearestBlockingTile(state, pawn.x, pawn.y, bt.x + 0.5, bt.y + 0.5);
        if (closer && (closer.x !== bt.x || closer.y !== bt.y)) {
          pawn.breachTarget = closer;
        } else {
          // Direct nudge on walkable tile toward breach target
          const dx = Math.sign(bt.x + 0.5 - pawn.x);
          const dy = Math.sign(bt.y + 0.5 - pawn.y);
          const nx = pawn.x + dx * dt * 2.4;
          const ny = pawn.y + dy * dt * 2.4;
          const nt = state.tiles[Math.floor(ny)]?.[Math.floor(nx)];
          if (nt && isTileWalkable(nt, pawn.faction)) {
            pawn.x = nx;
            pawn.y = ny;
          }
        }
        return true;
      }
    }
    movePawnAlongPath(state, pawn, dt);
    return true;
  }

  // Adjacent to blocking tile — sap / bash continuously!
  pawn.path = [];
  pawn.stuckTimer = 0;
  pawn.lastTileX = pawn.x;
  pawn.lastTileY = pawn.y;
  pawn.facing = Math.atan2(bt.y + 0.5 - pawn.y, bt.x + 0.5 - pawn.x);

  const breachDps =
    pawn.raiderRole === 'sapper'
      ? 42
      : pawn.raiderRole === 'breacher'
        ? 36
        : pawn.faction === 'animal'
          ? 18
          : 24;

  if (bt.structure) {
    bt.structure.hp -= breachDps * dt;
    if (pawn.attackCooldown <= 0) {
      pawn.attackCooldown = 0.55;
      spawnParticles(state, bt.x + 0.5, bt.y + 0.5, '#f59e0b', 5, 2.0);
      sound.play('chop');
    }
    if (bt.structure.hp <= 0) {
      const brokenName = STRUCTURES[bt.structure.type].shortName;
      bt.structure = null;
      markGridDirty(state);
      spawnParticles(state, bt.x + 0.5, bt.y + 0.5, '#fbbf24', 10, 2.8);
      addFloatingText(state, bt.x + 0.5, bt.y + 0.2, `Breached ${brokenName}!`, '#f97316');
      pawn.breachTarget = null;
      pawn.stuckTimer = 0;
      pawn.path = [];
    }
    return true;
  }

  const nat = bt.natural as string;
  if (nat === 'rock' || nat === 'steel_ore' || nat === 'ore' || nat === 'gold_ore') {
    if (!Number.isFinite(bt.naturalHp) || bt.naturalHp <= 0) {
      bt.naturalHp = 80;
    }
    bt.naturalHp -= breachDps * dt;
    if (pawn.attackCooldown <= 0) {
      pawn.attackCooldown = 0.55;
      spawnParticles(state, bt.x + 0.5, bt.y + 0.5, '#fbbf24', 5, 2.2);
      spawnParticles(state, bt.x + 0.5, bt.y + 0.5, '#cbd5e1', 3, 1.5);
      sound.play('mine');
    }
    if (bt.naturalHp <= 0) {
      bt.natural = 'none';
      bt.naturalHp = 0;
      markGridDirty(state);
      spawnParticles(state, bt.x + 0.5, bt.y + 0.5, '#94a3b8', 12, 2.8);
      addFloatingText(state, bt.x + 0.5, bt.y + 0.2, 'Rock Breached!', '#f97316');
      pawn.breachTarget = null;
      pawn.stuckTimer = 0;
      pawn.path = [];
    }
    return true;
  }

  pawn.breachTarget = null;
  return false;
}

function updateHostileAI(state: GameState, pawn: Pawn, dt: number) {
  const curTile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
  if (!isWithdrawingUnderTruce(pawn) && curTile?.structure?.type === 'spike_trap') {
    curTile.structure = null;
    markGridDirty(state);
    if (state.directorState) state.directorState.raidMemory.lastFailedAtTrap = true;
    sound.play('trap');
    haptic(35, state);
    if (!state.hudPrefs?.noShake) state.screenShake = Math.min(8, state.screenShake + 4.5);
    spawnParticles(state, pawn.x, pawn.y, '#ef4444', 14, 3.0);
    addFloatingText(state, pawn.x, pawn.y - 0.6, 'SNAP! -42', '#fbbf24');
    applyDamageToPawn(state, pawn, 42, true, 'Spike trap impalement');
    if (pawn.dead || pawn.downed) return;
  }

  // A pending expedition may be the entire surviving colony. Never target
  // absent travelers or hold combat open until the player resolves a choice.
  const residents = state.pawns.filter(c => isCampColonist(c) && !isPawnAway(state, c));
  if (!residents.length && !isWithdrawingUnderTruce(pawn) && !pawn.leftUndefended) {
    pawn.fleeing = pawn.leftUndefended = true;
    pawn.path = [];
    pawn.breachTarget = null;
    pawn.job = { type: 'move', label: 'Leaving empty camp' };
  }

  // Authentic morale check for injured lone raider survivors
  if (
    !pawn.fleeing &&
    pawn.faction === 'raider' &&
    pawn.trait !== 'Automaton' &&
    pawn.trait !== 'Mechanoid' &&
    pawn.hp < pawn.maxHp * 0.42
  ) {
    const activeRaiders = state.pawns.filter(
      (p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing
    );
    const fallenRaiders = state.pawns.filter((p) => p.faction === 'raider' && (p.dead || p.downed));
    if (activeRaiders.length === 1 && fallenRaiders.length >= 1) {
      pawn.fleeing = true;
      pawn.breachTarget = null;
      pawn.path = [];
      pawn.job = { type: 'move', label: 'Fleeing!' };
      addFloatingText(state, pawn.x, pawn.y - 0.65, 'Retreat!', '#fbbf24');
      addAlert(
        state,
        'Raider Fleeing!',
        `${pawn.name} panicked and is fleeing the map!`,
        'good',
        pawn.x,
        pawn.y
      );
    }
  }

  if (pawn.fleeing) {
    const truce = isWithdrawingUnderTruce(pawn);
    const atEdge = Math.min(pawn.x, pawn.y, state.width - pawn.x, state.height - pawn.y) <= 2.2;
    if (!atEdge) {
      const next = pawn.path[0];
      if (!next || !isTileWalkable(state.tiles[Math.floor(next.y)][Math.floor(next.x)], pawn.faction)) {
        const route = withdrawalRoute(state, pawn.x, pawn.y, pawn.faction);
        pawn.path = route.path;
        if (!pawn.path.length && route.breach && !truce) {
          pawn.breachTarget = route.breach;
          executeHostileBreach(state, pawn, dt);
          return;
        }
      }
      if (pawn.path.length) {
        movePawnAlongPath(state, pawn, dt * 1.12);
        return;
      }
      // An entirely walled-in tribute party must still honor the ceasefire.
    }
    pawn.dead = true;
    pawn.hp = 0;
    finishDefense(state, pawn, truce ? 'tribute' : pawn.leftUndefended ? 'withdrew' : 'fled');
    return;
  }

  const w = WEAPONS[pawn.weapon];
  // Prioritize standing colonists to give doctors a rescue window.
  const standingColonists = residents.filter(c => !c.downed);
  const candidates = standingColonists.length ? standingColonists : residents;

  let target: Pawn | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - pawn.x, c.y - pawn.y);
    if (d < bestDist) {
      bestDist = d;
      target = c;
    }
  }
  if (!target) return;

  const effectiveRange = pawn.raiderRole === 'sniper' ? w.range + 1.5 : w.range;
  if (bestDist <= effectiveRange && (w.melee || hasLineOfSight(state, pawn.x, pawn.y, target.x, target.y))) {
    pawn.path = [];
    pawn.breachTarget = null;
    pawn.stuckTimer = 0;
    pawn.lastTileX = pawn.x;
    pawn.lastTileY = pawn.y;
    if (pawn.attackCooldown <= 0) {
      fireWeapon(state, pawn, target);
    }
    return;
  }

  // Continue active sapper/breacher perimeter breach until the blocking rock/wall breaks
  if (pawn.breachTarget && executeHostileBreach(state, pawn, dt)) {
    return;
  }

  // Initialize movement anchor for stuck detection
  if (pawn.lastTileX === undefined || pawn.lastTileY === undefined) {
    pawn.lastTileX = pawn.x;
    pawn.lastTileY = pawn.y;
    pawn.stuckTimer = 0;
  }

  if (pawn.path.length === 0) {
    pawn.path = findPath(state, pawn.x, pawn.y, target.x, target.y, {
      adjacentOk: true,
      faction: pawn.faction,
    });
  }

  const stuckNow = (pawn.stuckTimer ?? 0) >= 3.5;
  if (pawn.path.length === 0 || stuckNow) {
    const blocker = findNearestBlockingTile(state, pawn.x, pawn.y, target.x, target.y);
    if (blocker) {
      pawn.breachTarget = blocker;
      pawn.stuckTimer = 0;
      pawn.path = [];
      pawn.job = {
        type: 'attack',
        targetX: blocker.x,
        targetY: blocker.y,
        label: 'Breaching perimeter!',
      };

      // Record breach telemetry in Raid Memory so the next raid adapts!
      if (state.directorState) {
        const mem = state.directorState.raidMemory;
        mem.wallBreachesNeeded = (mem.wallBreachesNeeded ?? 0) + 1;
        mem.lastBlockedEdge = mem.lastEntryEdge ?? inferNearestEdge(state, pawn.x, pawn.y);
      }

      // Emit a one-time tactical alert for the breach
      const recentBreachAlert = state.alerts.some(
        (a) => a.title === 'Perimeter Breach!' && state.gameTime - a.createdAt < 35
      );
      if (!recentBreachAlert) {
        const bt = state.tiles[blocker.y]?.[blocker.x];
        const obstacleName = bt?.structure
          ? STRUCTURES[bt.structure.type].name
          : bt?.natural === 'steel_ore'
            ? 'steel vein'
            : 'mountain rock';
        addAlert(
          state,
          'Perimeter Breach!',
          `${pawn.name} is breaching through ${obstacleName} to force a path into ${state.colonyName}!`,
          'danger',
          blocker.x + 0.5,
          blocker.y + 0.5
        );
      }

      executeHostileBreach(state, pawn, dt);
      return;
    }

    // No blocking tile found on ray: gentle walkable nudge + track stuckTimer
    const dx = Math.sign(target.x - pawn.x);
    const dy = Math.sign(target.y - pawn.y);
    const stepX = pawn.x + (dx || 0) * dt * 2.2;
    const stepY = pawn.y + (dy || 0) * dt * 2.2;
    const nextTile = state.tiles[Math.floor(stepY)]?.[Math.floor(stepX)];
    if (nextTile && isTileWalkable(nextTile, pawn.faction)) {
      pawn.x = stepX;
      pawn.y = stepY;
    }
    const moved = Math.hypot(pawn.x - pawn.lastTileX, pawn.y - pawn.lastTileY);
    if (moved >= 0.08) {
      pawn.lastTileX = pawn.x;
      pawn.lastTileY = pawn.y;
      pawn.stuckTimer = 0;
    } else {
      pawn.stuckTimer = (pawn.stuckTimer ?? 0) + dt;
    }
    return;
  }

  movePawnAlongPath(state, pawn, dt);
  const moved = Math.hypot(pawn.x - pawn.lastTileX, pawn.y - pawn.lastTileY);
  if (moved >= 0.08) {
    pawn.lastTileX = pawn.x;
    pawn.lastTileY = pawn.y;
    pawn.stuckTimer = 0;
  } else {
    pawn.stuckTimer = (pawn.stuckTimer ?? 0) + dt;
  }
}

function validatePendingSuggestion(state: GameState): boolean {
  const sug = state.pendingSuggestion;
  if (!sug) return false;
  const pawn = state.pawns.find((p) => p.id === sug.pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) {
    state.pendingSuggestion = null;
    return true;
  }
  const idx = getColonyIndex(state);
  let fulfilled = false;
  if (sug.actionKind === 'build_desk' && (idx.structureCounts.research_bench ?? 0) > 0) {
    fulfilled = true;
  } else if (sug.actionKind === 'build_heater' && (idx.structureCounts.heater ?? 0) > 0) {
    fulfilled = true;
  } else if (sug.actionKind === 'build_cooler' && (idx.structureCounts.cooler ?? 0) > 0) {
    fulfilled = true;
  } else if (sug.actionKind === 'expand_farm' && idx.growTiles.filter(foodPlot).length >= 16) {
    fulfilled = true;
  } else if (
    sug.actionKind === 'recruit_ally' &&
    state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length >= 5
  ) {
    fulfilled = true;
  }

  if (fulfilled) {
    state.pendingSuggestion = null;
    addThought(
      pawn,
      `suggestion_fulfilled_${sug.actionKind}`,
      'Leadership built what I suggested',
      6,
      240,
      state.gameTime
    );
    addPawnMemory(state, pawn, {
      kind: 'chat',
      moodDelta: 6,
      opinionDelta: 0,
      summary: `Leadership built what I suggested (${sug.actionKind.replace('_', ' ')}).`,
    });
    setSpeechBubble(pawn, '✨', state.gameTime, 4.5, 'Built!');
    addAlert(
      state,
      'Suggestion Fulfilled',
      `${sug.pawnName}'s suggestion was completed (+6 Mood)!`,
      'good',
      pawn.x,
      pawn.y
    );
    return true;
  }
  return false;
}

export function stepSimulation(state: GameState, rawDt: number) {
  if (state.speed === 0 || state.gameOver || state.victory || !Number.isFinite(rawDt) || rawDt <= 0) return;

  // Auto-pause if a blocking arrival/decision event is open so time doesn't tick while reading
  if (state.pendingEvent && arrivalBlocks(state)) {
    requestIncidentPause(state, 'event', state.pendingEvent.title);
    return;
  }

  // A restored fast session may already be less than a frame from losing someone.
  if (!handsFreeActive(state) && state.speed >= 3 && state.rescueWatch?.pauseAtSpeed && !state.rescueWatch.pausedForIncident &&
      !state.pendingRaidNegotiation && state.pawns.some(criticalBloodLoss)) {
    coordinateAid(state);
    return;
  }

  const rate=paceMultiplier(state.speed);
  const dt = Math.min(0.1, rawDt) * rate;
  const clock = state.simulation;
  if (!clock || typeof clock !== 'object') {
    if(state.speed!==5)return advanceSimulation(state, dt, rawDt);
    // Old worlds have no fixed-step clock. Split fast frames so that rescue,
    // pathing and bullets never jump over a decision at the new speed.
    const steps=Math.ceil(dt*30);
    for(let i=0;i<steps;i++){
      advanceSimulation(state,dt/steps,dt/steps/rate);
      if(!state.speed||state.gameOver||state.victory||arrivalBlocks(state)) break;
    }
    return;
  }
  const interval = 1 / 30;
  // Validate optional save extensions before adding the current frame.
  if (!(clock.remainder >= 0 && clock.remainder < interval)) clock.remainder = 0;
  if (!Number.isSafeInteger(clock.sequence) || clock.sequence < 0) clock.sequence = 0;
  clock.remainder += dt;
  runWithClock(clock, () => {
    while (clock.remainder + 1e-10 >= interval) {
      clock.remainder = Math.max(0, clock.remainder - interval);
      advanceSimulation(state, interval, interval / rate);
      if (!state.speed || state.gameOver || state.victory || arrivalBlocks(state)) {
        clock.remainder = 0;
        break;
      }
    }
  });
}

function advanceSimulation(state: GameState, dt: number, rawDt: number) {
  state.gameTime += dt;
  reconcileDeliveries(state);
  stepOffers(state);
  stepDefense(state);
  stepCampLife(state);
  reviewCouncil(state);
  stepProjects(state);
  stepNeighborhood(state);
  stepAutoIndustry(state);
  stepForeman(state);
  stepMilestones(state);
  reviewBedOffers(state);
  reviewReadiness(state);
  stepSupplyJobs(state);
  stepCare(state);
  if (Math.floor(state.gameTime)!==Math.floor(state.gameTime-dt)) updateBurials(state);
  stepWorkshop(state);
  stepLoadShedding(state);
  stepElectricBreakdowns(state, dt);
  stepFuelGenerators(state, dt);
  stepHydroponicsBasins(state, dt);
  stepDeepDrills(state, dt);
  stepBioAlloyWallSelfHeal(state, dt);
  sampleColonyActivity(state, dt);

  // Auto-clear stale colonist suggestions when the goal is already met or pawn left
  if (state.pendingSuggestion) {
    validatePendingSuggestion(state);
  }

  // Animate streaking orbital drop pods on landing
  if (state.crashPods && state.crashPods.length > 0) {
    let anyActive = false;
    for (const pod of state.crashPods) {
      if (pod.landed) continue;
      pod.progress = Math.min(1, pod.progress + rawDt * 0.95);
      const cx = pod.startX + (pod.x - pod.startX) * pod.progress;
      const cy = pod.startY + (pod.y - pod.startY) * pod.progress;
      if (Math.random() < 0.7) {
        spawnParticles(state, cx, cy, '#f97316', 1, 1.4);
      }
      if (pod.progress >= 1) {
        pod.landed = true;
        sound.play('droppod');
        if (!state.hudPrefs?.noShake) state.screenShake = Math.min(8, state.screenShake + 4.5);
        spawnParticles(state, pod.x, pod.y, '#94a3b8', 14, 3.2);
        spawnParticles(state, pod.x, pod.y, '#f97316', 10, 2.6);
        state.decals.push({
          x: pod.x,
          y: pod.y,
          radius: 13,
          color: 'rgba(15, 23, 42, 0.45)',
          life: 40,
          maxLife: 40,
        });
      } else {
        anyActive = true;
      }
    }
    if (!anyActive) {
      state.crashPods = [];
    }
  }

  // FIXED Midnight Day Rollover Clock (P0-04):
  // Day 1 starts at 07:30 -> rolls to Day 2 cleanly at 00:00 midnight!
  const totalHours = 7.5 + (state.gameTime / SECONDS_PER_DAY) * 24;
  const newDay = Math.floor(totalHours / 24) + 1;
  const previousHour = Math.floor(state.hour);
  state.hour = totalHours % 24;
  if (newDay > state.day) {
    state.day = newDay;
    const { season, year } = getSeasonForDay(state.day);
    state.season = season;
    state.year = year;
    stepLivingWorldDay(state, addAlert);
    tickPromisesAndConsequences(state, addAlert);
    captureTimelapseFrame(state);

    if (!state.resourceFlowSamples) state.resourceFlowSamples = [];
    state.resourceFlowSamples.push({
      day: state.day,
      hour: state.hour,
      resources: { ...state.resources },
    });
    if (state.resourceFlowSamples.length > 24) state.resourceFlowSamples.shift();

    // Respawn wildlife on a reachable map edge if low
    const deerCount = state.pawns.filter((p) => p.faction === 'wildlife' && !p.dead).length;
    if (deerCount < 4) {
      const center = getColonyCenter(state);
      const edges: CardinalEdge[] = ['N', 'S', 'E', 'W'];
      const pref = edges[Math.floor(simulationRandom() * edges.length)];
      const spawn = findReachableEdgeSpawn(state, pref, center.x, center.y);
      state.pawns.push(createDeer(spawn.x, spawn.y));
    }
  }

  const hourChanged = previousHour !== Math.floor(state.hour);
  if (hourChanged || !state.economy) stepEconomy(state);
  if (hourChanged) {
    stepInfirmary(state);
    stepPantryCare(state);
    stepBeliefs(state);
    stepLegacyPolitics(state);
    stepProtection(state);
  }

  if (state.weather.type !== 'clear' && state.gameTime >= state.weather.endsAt) {
    state.weather.type = 'clear';
  }

  if (state.trader.available && state.gameTime >= state.trader.leavesAt) {
    state.trader.available = false;
  }
  if (state.activeQuest && state.gameTime >= state.activeQuest.expiresAt) {
    state.activeQuest = null;
  }

  // Advance World Map Expeditions & evaluate any resolved/expired promises
  if (state.activeExpeditions && state.activeExpeditions.length > 0) {
    stepExpeditions(state, addAlert);
    tickPromisesAndConsequences(state, addAlert);
  } else if (state.activePromises && state.activePromises.some((p) => p.status === 'active')) {
    tickPromisesAndConsequences(state, addAlert);
  }

  // Advance opt-in First Light 30-Minute Opening Prototype (no-op when disabled/absent)
  if (state.firstLight?.enabled) {
    stepFirstLight(state, dt);
  } else {
    maybeTriggerClassicHumanMoment(state);
  }

  // Advance opt-in Early-Game Story Prototypes (no-op when disabled/absent)
  stepEarlyPrototypes(state, dt);

  // Real Battery Wh Charging & Discharging (all operational generators charge batteries day & night)
  const idx = getColonyIndex(state);
  const batteryCount = idx.structureCounts.battery ?? 0;
  const maxWh = batteryCount * 600;
  const powerSnap = computeColonyPowerSnapshot(state);
  const powerState = {
    generated: powerSnap.solarFlare ? 0 : powerSnap.generated,
    demand: powerSnap.demand,
    powered: powerSnap.solarFlare ? false : powerSnap.powered,
    storedWh: powerSnap.solarFlare ? powerSnap.storedWhRaw : powerSnap.storedWh,
    maxWh: powerSnap.maxWh,
  };
  const relicMods = getRelicEffectModifiers(state);
  if (maxWh > 0 && state.weather.type !== 'solar_flare') {
    const netW = powerSnap.rawTotalGenW - powerState.demand;
    // Scale Wh smoothly over our 120s game day (24 game hours = 120s -> 1s = 0.2 game hours)
    const dtHours = (dt / SECONDS_PER_DAY) * 24;
    state.batteryCharge = Math.max(0, Math.min(maxWh, (state.batteryCharge ?? 0) + netW * dtHours));
  } else if (maxWh === 0) {
    state.batteryCharge = 0;
  }
  stepBatteryZzzt(state, dt);
  stepColonyOffBedRecovery(state, dt);
  stepColonyShieldBelts(state, dt);

  // Ship Launch Endgame Sequence (Requires live 200W power, complete connected ship hull & pauses during Solar Flares!)
  if (state.shipLaunch.active) {
    if (!getColonyIndex(state).structureTiles.ship_reactor?.some(t=>t.structure && t.structure.hp>0)) {
      state.shipLaunch={active:false,progress:0,nextWaveAt:0,wavesSpawned:0};
      addAlert(state, 'Ship Reactor Destroyed!', 'Rebuild the Ship Reactor to attempt launch again.', 'danger');
    } else if (
      state.weather.type !== 'solar_flare' &&
      powerState.powered &&
      launchPad(state) &&
      getModularShipChecklist(state).hullComplete
    ) {
      state.shipLaunch.progress = Math.min(100, state.shipLaunch.progress + dt * 1.65);
      if (state.gameTime >= state.shipLaunch.nextWaveAt && state.shipLaunch.wavesSpawned < 3) {
        state.shipLaunch.wavesSpawned += 1;
        state.shipLaunch.nextWaveAt = state.gameTime + 18;
        triggerStorytellerEvent(state, 'raid');
      }
      if (state.shipLaunch.progress >= 100 && !launchStatus(state).reason) {
        state.shipLaunch.active=false;
        state.victory = true;
        state.speed=0;
        state.pauseDetail=undefined;
        state.pauseReason = 'victory';
        sound.play('victory');
        return;
      }
    }
  }

  // Storyteller scheduler scaled by Director & Edict
  if (state.gameTime >= state.nextEventAt) {
    triggerStorytellerEvent(state);
    const dirId =
      state.directorId ??
      (state.difficulty === 'chill' ? 'vera' : state.difficulty === 'merciless' ? 'zero_signal' : 'kestrel');
    const dirDef = DIRECTORS.find((d) => d.id === dirId) ?? DIRECTORS[1];
    const edictMult = state.activeEdict === 'open_hospitality' ? 0.82 : 1.0;
    state.nextEventAt = state.gameTime + (65 + simulationRandom() * 45) * dirDef.eventCadenceMult * edictMult;
  }

  const isDaylight = state.hour >= 6 && state.hour <= 20;
  const rainMult = state.weather.type === 'rain' ? 1.4 : 1.0;
  const isColdCropWeather =
    state.season === 'winter' ||
    state.weather.type === 'cold_snap' ||
    getAmbientTemperature(state) < 4;
  const coldCropRelicMult = isColdCropWeather ? relicMods.coldCropResilienceMult : 1;
  const hostiles = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !isWithdrawingUnderTruce(p)
  );
  const turretRange = state.research.unlocked.precision_turrets ? 12.5 : 9.5;
  const turretDmg = Math.round((state.research.unlocked.precision_turrets ? 20 : 14) * 1.25);

  // Fast indexed updates for crops, fires, embers, turrets & mortars
  for (const tile of idx.riceTiles) {
    if (tile.natural === 'crop_rice' && tile.cropGrowth < 1 && isDaylight) {
      tile.cropGrowth = Math.min(
        1,
        tile.cropGrowth +
          fieldGrowth(tile, dt, irrigationBoost(state, tile, idx.structureTiles.irrigator)) *
            rainMult *
            coldCropRelicMult
      );
    }
  }
  for (const tile of idx.berryTiles) {
    if (tile.natural === 'berry_bush' && tile.cropGrowth < 1) {
      tile.cropGrowth = Math.min(1, tile.cropGrowth + dt * 0.004 * rainMult);
    }
  }

  let fireGridChanged = false;
  let burningCount = 0;
  for (const tile of idx.fireTiles) {
    if (!tile.fire || tile.fire <= 0) continue;
    burningCount++;
    if (state.weather.type === 'rain' || tile.terrain === 'water') {
      tile.fire = Math.max(0, tile.fire - dt * 0.55);
      if (tile.fire <= 0) fireGridChanged = true;
    } else {
      tile.fire = Math.max(0, tile.fire - dt * 0.035);
      if (tile.fire <= 0) fireGridChanged = true;
      if (Math.random() < dt * 2.5) {
        spawnParticles(state, tile.x + 0.5, tile.y + 0.4, '#f97316', 1, 1.2);
      }
      if (
        tile.structure &&
        tile.structure.type !== 'stone_wall' &&
        tile.structure.type !== 'bio_alloy_wall'
      ) {
        tile.structure.hp -= dt * 7;
        if (tile.structure.hp <= 0) {
          tile.structure = null;
          fireGridChanged = true;
        }
      }
      if (tile.natural === 'tree' || tile.natural === 'crop_rice') {
        tile.naturalHp -= dt * 14;
        if (tile.naturalHp <= 0) {
          if(tile.natural==='crop_rice') {
            delete tile.crop;
            tile.cropGrowth=0;
            if(tile.designation==='harvest')tile.designation='none';
          }
          tile.natural = 'none';
          fireGridChanged = true;
        }
      }
      if (simulationRandom() < dt * 0.08) {
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        const [dx, dy] = dirs[Math.floor(simulationRandom() * 4)];
        const nt = state.tiles[tile.y + dy]?.[tile.x + dx];
        if (
          nt &&
          !nt.fire &&
          nt.terrain !== 'water' &&
          nt.terrain !== 'stone_floor' &&
          nt.structure?.type !== 'stone_wall' &&
          nt.structure?.type !== 'bio_alloy_wall' &&
          (nt.natural === 'tree' ||
            nt.structure?.type === 'wood_wall' ||
            nt.structure?.type === 'door' ||
            nt.structure?.type === 'bed' ||
            nt.terrain === 'wood_floor')
        ) {
          nt.fire = 0.6;
          fireGridChanged = true;
        }
      }
    }
  }
  if (fireGridChanged) markGridDirty(state);

  // Ambient campfire/torch embers via heatTiles (O(H) instead of O(W*H)!)
  for (const h of idx.heatTiles) {
    const t = state.tiles[h.y]?.[h.x];
    if (
      (t?.structure?.type === 'campfire' || t?.structure?.type === 'torch') &&
      Math.random() < dt * 1.1 &&
      state.particles.length < 75
    ) {
      state.particles.push({
        x: h.x + 0.5 + (Math.random() - 0.5) * 0.2,
        y: h.y + 0.35,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.9 - Math.random() * 0.6,
        life: 0.65,
        maxLife: 0.65,
        size: 1.8 + Math.random() * 1.4,
        color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
      });
    }
  }

  // First Light portable emergency lamp & crossroads lantern ambient warm motes
  const flLamps = state.firstLight;
  if (flLamps?.enabled && state.particles.length < 75) {
    if (flLamps.lampPlaced && flLamps.lampX !== undefined && flLamps.lampY !== undefined && Math.random() < dt * 0.65) {
      state.particles.push({
        x: flLamps.lampX + 0.5 + (Math.random() - 0.5) * 0.22,
        y: flLamps.lampY + 0.35,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.55 - Math.random() * 0.35,
        life: 0.6,
        maxLife: 0.6,
        size: 1.6 + Math.random() * 1.1,
        color: '#fde68a',
      });
    }
    if (flLamps.secondLampX !== undefined && flLamps.secondLampY !== undefined && Math.random() < dt * 0.65) {
      state.particles.push({
        x: flLamps.secondLampX + 0.5 + (Math.random() - 0.5) * 0.22,
        y: flLamps.secondLampY + 0.35,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.55 - Math.random() * 0.35,
        life: 0.6,
        maxLife: 0.6,
        size: 1.6 + Math.random() * 1.1,
        color: '#fde68a',
      });
    }
  }

  // Deterministic workshop & social venue micro-particles (forge sparks, cafe steam, tavern/game hall motes, mill flour)
  emitAmbientVenueParticles(state, dt);

  // Turrets & Mortars (Auto-Turrets strictly require live power & no Solar Flare!)
  const turretsOnline = powerState.powered && state.weather.type !== 'solar_flare';
  const turretList = idx.structureTiles.turret ?? [];
  for (const tile of turretList) {
    if (tile.structure?.type !== 'turret') continue;
    tile.structure.cooldown = Math.max(0, (tile.structure.cooldown ?? 0) - dt);
    if (!turretsOnline || tile.structure.brokenDown) continue;
    if (tile.structure.cooldown <= 0 && hostiles.length > 0) {
      let nearest: Pawn | null = null;
      let bestD = turretRange;
      for (const h of hostiles) {
        const d = Math.hypot(h.x - (tile.x + 0.5), h.y - (tile.y + 0.5));
        if (d < bestD && hasLineOfSight(state, tile.x + 0.5, tile.y + 0.5, h.x, h.y)) {
          bestD = d;
          nearest = h;
        }
      }
      if (nearest) {
        tile.structure.cooldown = 0.62;
        sound.play('shoot');
        const angle = Math.atan2(nearest.y - (tile.y + 0.5), nearest.x - (tile.x + 0.5));
        spawnParticles(state, tile.x + 0.5, tile.y + 0.5, '#38bdf8', 3, 1.8);
        state.projectiles.push({
          id: uid('tproj'),
          x: tile.x + 0.5,
          y: tile.y + 0.5,
          prevX: tile.x + 0.5,
          prevY: tile.y + 0.5,
          vx: Math.cos(angle) * 28,
          vy: Math.sin(angle) * 28,
          targetX: nearest.x,
          targetY: nearest.y,
          damage: turretDmg,
          sourceFaction: 'colony',
          color: '#38bdf8',
          life: 0.7,
        });
      }
    }
  }

  const mortarList = idx.structureTiles.mortar ?? [];
  for (const tile of mortarList) {
    if (tile.structure?.type !== 'mortar') continue;
    tile.structure.cooldown = Math.max(0, (tile.structure.cooldown ?? 0) - dt);
    if (tile.structure.cooldown <= 0 && hostiles.length > 0) {
      let targetHostile: Pawn | null = null;
      let bestD = 26;
      for (const h of hostiles) {
        const d = Math.hypot(h.x - (tile.x + 0.5), h.y - (tile.y + 0.5));
        if (d >= 5 && d < bestD) {
          bestD = d;
          targetHostile = h;
        }
      }
      if (targetHostile) {
        tile.structure.cooldown = 4.8;
        sound.play('droppod');
        const aimX = targetHostile.x + (simulationRandom() - 0.5) * 1.4;
        const aimY = targetHostile.y + (simulationRandom() - 0.5) * 1.4;
        const dist = Math.hypot(aimX - (tile.x + 0.5), aimY - (tile.y + 0.5));
        const angle = Math.atan2(aimY - (tile.y + 0.5), aimX - (tile.x + 0.5));
        const spd = 12;
        spawnParticles(state, tile.x + 0.5, tile.y + 0.5, '#f97316', 6, 2.2);
        state.projectiles.push({
          id: uid('mproj'),
          x: tile.x + 0.5,
          y: tile.y + 0.5,
          prevX: tile.x + 0.5,
          prevY: tile.y + 0.5,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          targetX: aimX,
          targetY: aimY,
          damage: 45,
          sourceFaction: 'colony',
          color: '#fb923c',
          life: Math.max(0.25, dist / spd),
          explosiveRadius: 2.2,
        });
      }
    }
  }

  // Wildfire Rain auto-suppression
  if (burningCount >= 7 && state.weather.type !== 'rain') {
    state.weather = { type: 'rain', endsAt: state.gameTime + 45 };
    addAlert(
      state,
      'Wildfire Rain!',
      'Heavy rainclouds rolled in to douse the spreading wildfire!',
      'info'
    );
  }

  stepDeerShelter(state, dt, hostiles.length > 0 || burningCount > 0, addAlert);

  // Update Pawns
  const ambientTemp = getAmbientTemperature(state);
  const shelfBonus = (idx.structureCounts.shelf ?? 0) > 0 ? 3 : 0;
  const sculptureBonus = getColonySculptureBeautyBonus(state);
  const edictFoodMult = state.activeEdict === 'generous_rations' ? 1.2 : 1.0;
  const edictRestMult = state.activeEdict === 'overtime' ? 1.18 : 1.0;
  const edictMoodDelta =
    state.activeEdict === 'generous_rations'
      ? 7
      : state.activeEdict === 'overtime'
        ? -6
        : state.activeEdict === 'martial_law'
          ? -5
          : 0;

  for (const pawn of state.pawns) {
    if (pawn.dead || !isAtCamp(pawn)) continue;
    pawn.attackCooldown = Math.max(0, pawn.attackCooldown - dt);

    const ptx = Math.max(0, Math.min(state.width - 1, Math.floor(pawn.x)));
    const pty = Math.max(0, Math.min(state.height - 1, Math.floor(pawn.y)));
    const standingTile = state.tiles[pty]?.[ptx];
    // A personal invitation, Frontier Inn lodging status, or public social venue lets
    // friendly visitors/traders pass through camp doors (including on the way out).
    // Everyone else keeps the normal faction access rules.
    const jacket = state.storyPrototypes?.enabled && state.storyPrototypes.bedJacket;
    const invited = pawn.faction === 'visitor' && jacket && jacket.decision === 'yield_to_victim' &&
      jacket.occupantId === pawn.id;
    const isInnGuest = pawn.faction === 'visitor' && pawn.id.startsWith('inn_');
    const hasSocialVenues =
      (idx.structureCounts.tavern_bar ?? 0) +
      (idx.structureCounts.hearth_cafe ?? 0) +
      (idx.structureCounts.game_hall ?? 0) +
      (idx.structureCounts.table ?? 0) > 0;
    const socialGuestAccess =
      (pawn.faction === 'visitor' || pawn.faction === 'trader') &&
      (hasSocialVenues || standingTile?.structure?.type === 'door' || isTileEnclosed(state, ptx, pty));
    const access: PawnFaction = invited || isInnGuest || socialGuestAccess ? 'colony' : pawn.faction;
    if (standingTile && !isTileWalkable(standingTile, access)) {
      const exit = findBestExitTile(state, ptx, pty, access);
      pawn.x = exit.x;
      pawn.y = exit.y;
      pawn.path = [];
    }

    if (pawn.bleeding > 0 && !isWithdrawingUnderTruce(pawn)) {
      const pressing = pawn.job.label === PRESSURE_LABEL && canHoldPressure(state, pawn);
      pawn.hp -= pawn.bleeding * dt * (pressing ? 0.4 : pressureRate(state,pawn));
      if (Math.random() < dt * 1.4) {
        spawnParticles(state, pawn.x, pawn.y, '#b91c1c', 1, 0.5);
      }
      if (pawn.hp <= 0) {
        applyDamageToPawn(state, pawn, 1, false, 'Blood loss');
        continue;
      }
    }

    if (pawn.faction === 'colony') {
      const foodRate = (pawn.trait === 'Iron Stomach' ? 0.32 : 0.44) * edictFoodMult;
      pawn.food = Math.max(0, pawn.food - dt * foodRate);
      if (!isResting(pawn)) {
        pawn.rest = Math.max(0, pawn.rest - dt * 0.36 * edictRestMult);
      }
      pawn.joy = Math.max(0, (pawn.joy ?? 75) - dt * 0.14);
      pawn.social = Math.max(0, (pawn.social ?? 75) - dt * (pawn.trait === 'Loner' ? 0.06 : 0.12));

      if (pawn.food <= 0) {
        pawn.hp -= dt * 0.8;
        addThought(pawn, 'starving', 'Starving!', -16, 15, state.gameTime);
      } else if (pawn.food < 25) {
        addThought(pawn, 'hungry', 'Hungry', -6, 15, state.gameTime);
      }

      if (!pawn.downed && pawn.interruptedBuild) delete pawn.interruptedBuild;
      if (pawn.mourning && pawn.mourning.until <= state.gameTime) delete pawn.mourning;
      pawn.thoughts = pawn.thoughts.filter((t) => t.expiresAt > state.gameTime);
      let moodTarget = 55 + shelfBonus + sculptureBonus + edictMoodDelta;
      if (pawn.trait === 'Optimist') moodTarget += 10;
      else if (pawn.trait === 'Pessimist') moodTarget -= 8;
      if (pawn.trait === 'Night Owl' && (state.hour >= 20 || state.hour <= 5)) moodTarget += 8;

      wearLayer(pawn,dt);
      const coldThreshold=pawn.origin?.limitation === 'frost_sensitive' ? 9 : 5;
      const localThermal = getLiveRoomTemperatureAt(state, ptx, pty);
      const localTemp = localThermal.roomTemp;
      if (ambientTemp <= coldThreshold || localTemp <= coldThreshold) {
        // O(H) cached heatTiles check plus real per-room insulated heating!
        const fl = state.firstLight;
        const nearFirstLightLamp = Boolean(
          fl?.enabled &&
            ((fl.lampPlaced &&
              fl.lampX !== undefined &&
              fl.lampY !== undefined &&
              Math.hypot(fl.lampX + 0.5 - pawn.x, fl.lampY + 0.5 - pawn.y) <= 5.5) ||
              (fl.secondLampX !== undefined &&
                fl.secondLampY !== undefined &&
                Math.hypot(fl.secondLampX + 0.5 - pawn.x, fl.secondLampY + 0.5 - pawn.y) <= 5.5))
        );
        const nearWarmth =
          nearFirstLightLamp ||
          idx.heatTiles.some(
            (ht) => Math.hypot(ht.x + 0.5 - pawn.x, ht.y + 0.5 - pawn.y) <= ht.radius
          );
        const inWarmInsulatedRoom = localThermal.enclosed && localTemp >= 14;
        const draftChill =
          localThermal.enclosed &&
          localThermal.openDoorCount > 0 &&
          localThermal.doorExchangeDeltaC <= -2 &&
          localTemp < 14;
        if (inWarmInsulatedRoom || nearWarmth) {
          moodTarget += 4;
        } else if (localTemp + warmth(pawn) > coldThreshold) {
          moodTarget += draftChill ? -2 : 0;
        } else {
          moodTarget -= 5;
        }
      } else if (localTemp + warmth(pawn) >= 36 + sunProtection(pawn)) {
        const indoors = localThermal.enclosed || isTileIndoors(state, ptx, pty);
        moodTarget += indoors && localTemp < 34 ? 2 : -4;
      } else if (ambientTemp >= 34 && localThermal.enclosed && localTemp <= 28) {
        moodTarget += 2;
      }
      if (pawn.rest < 20) moodTarget -= 8;
      if (hostiles.length > 0) moodTarget -= 4;
      for (const t of pawn.thoughts) moodTarget += t.moodDelta;
      pawn.targetMood = Math.max(5, Math.min(100, moodTarget));
      pawn.mood += (pawn.targetMood - pawn.mood) * Math.min(1, dt * 0.12);

      if (
        !pawn.downed &&
        !pawn.drafted &&
        pawn.mood < 22 &&
        pawn.mentalBreakUntil < state.gameTime &&
        simulationRandom() < dt * 0.04
      ) {
        sound.play('mental_break');
        triggerRichMentalBreak(state, pawn, addThought, addAlert);
      }

      if (pawn.downed) continue;
      if (pawn.job.type === 'sleep' && activeMedic(state, pawn)?.job.rescuePhase === 'evacuating') continue;
      if (onStandby(state, pawn)) continue;

      if (
        pawn.bleeding <= 0 &&
        pawn.hp >= pawn.maxHp * 0.65 &&
        pawn.memories &&
        pawn.memories.length > 0
      ) {
        const bondMem = pawn.memories.find((m) => {
          if (m.kind !== 'saved_life' && m.kind !== 'owed_life') return false;
          if (!m.otherId || m.otherId === pawn.id) return false;
          if (
            m.kind === 'saved_life' &&
            /^I carried\b/i.test(m.summary) &&
            pawn.owedLifeTo !== m.otherId
          ) {
            return false;
          }
          return true;
        });
        if (bondMem?.otherId) {
          const alreadyOffered = state.reciprocityOffers?.some(
            (o) => o.helperId === pawn.id && o.beneficiaryId === bondMem.otherId
          );
          if (!alreadyOffered) {
            evaluateReciprocityForPawn(state, pawn.id, bondMem.otherId, bondMem.eventId);
          }
        }
      }

      if (pawn.drafted) {
        updateDraftedColonist(state, pawn, dt);
      } else {
        updateColonistJob(state, pawn, dt);
        if (simulationRandom() < dt * 0.035) {
          const buddy = pawn.job.type !== 'sleep' && findCompanion(state, pawn, 2.5);
          if (buddy && !pawn.thoughts.some((t) => t.id === 'social_chat')) {
            addThought(pawn, 'social_chat', 'Friendly chat', 4, 110, state.gameTime);
            addThought(buddy, 'social_chat', 'Friendly chat', 4, 110, state.gameTime);
            adjustRelation(state, pawn.id, buddy.id, 3, true);
            addFloatingText(state, (pawn.x + buddy.x) / 2, pawn.y - 0.65, 'Chat +4', '#38bdf8');
          }
        }
      }
    } else if (pawn.faction === 'pet') {
      updatePetAI(state, pawn, dt);
    } else if (pawn.faction === 'wildlife') {
      updateWildlifeAI(state, pawn, dt);
    } else if (pawn.faction === 'visitor' || pawn.faction === 'trader') {
      const nearbyHostile = state.pawns.find(
        (h) =>
          (h.faction === 'raider' || h.faction === 'animal') && !isWithdrawingUnderTruce(h) &&
          !h.dead &&
          !h.downed &&
          Math.hypot(h.x - pawn.x, h.y - pawn.y) <= Math.min(7.5, WEAPONS[pawn.weapon].range)
      );
      if (nearbyHostile) {
        if (pawn.job.type === 'sleep') pawn.path = [];
        if (pawn.attackCooldown <= 0) fireWeapon(state, pawn, nearbyHostile);
        pawn.job = { type: 'attack', label: 'Defending caravan!' };
      } else {
        const leaving = pawn.leavesAt !== undefined && state.gameTime >= pawn.leavesAt;
        const isNight = state.hour >= 22 || state.hour < 6;
        if (leaving) {
          if (pawn.job.label !== 'Leaving map') {
            pawn.path = [];
            pawn.idleWaitUntil = 0;
            pawn.job = { type: 'move', label: 'Leaving map' };
          }
          if (pawn.x <= 2.5 || pawn.x >= state.width - 2.5 || pawn.y <= 2.5 || pawn.y >= state.height - 2.5) {
            pawn.dead = true;
          } else if (pawn.path.length === 0) {
            // The nearest horizontal edge may be across a mountain. Avoid
            // unbounded per-tick A* retries as more caravans visit the map.
            if ((pawn.idleWaitUntil ?? 0) > state.gameTime) continue;
            pawn.path = withdrawalRoute(state, pawn.x, pawn.y, access).path;
            if (!pawn.path.length) pawn.idleWaitUntil = state.gameTime + 2;
          }
          movePawnAlongPath(state, pawn, dt * 0.85);
        } else if (invited && pawn.job.type === 'sleep') {
          if (pawn.downed || !prepareRestRoute(state, pawn)) {
            pawn.path = [];
            pawn.job = { type: 'idle', label: 'Visiting' };
          } else if (!isResting(pawn)) {
            movePawnAlongPath(state, pawn, dt);
          } else {
            pawn.job.label = 'Recovering in bed';
            pawn.rest = Math.min(100, pawn.rest + dt * 12.5);
            pawn.hp = Math.min(pawn.maxHp, pawn.hp + dt * 1.5);
            if (pawn.rest >= 96) pawn.job = { type: 'idle', label: 'Visiting' };
          }
        } else if (isInnGuest && pawn.job.type === 'sleep') {
          if (!isNight) {
            // Wake cleanly at dawn (06:00) and resume daytime tavern/camp life
            pawn.path = [];
            pawn.job = { type: 'idle', label: 'Frontier Inn guest' };
            pawn.idleWaitUntil = state.gameTime + 1.0;
            setSpeechBubble(pawn, '☀️', state.gameTime, 3.6, 'Good morning, frontier!');
          } else if (pawn.downed || !prepareRestRoute(state, pawn)) {
            pawn.path = [];
            pawn.job = { type: 'idle', label: 'Frontier Inn guest' };
            pawn.idleWaitUntil = state.gameTime + 3.0;
          } else if (!isResting(pawn)) {
            movePawnAlongPath(state, pawn, dt * 0.85);
          } else {
            pawn.job.label = 'Sleeping in Bed';
            pawn.rest = Math.min(100, pawn.rest + dt * 10);
            pawn.hp = Math.min(pawn.maxHp, pawn.hp + dt * 0.8);
          }
        } else if (isInnGuest && isNight) {
          // Overnight lodging: Inn guest seeks an unoccupied sheltered bed indoors
          if (!pawn.idleWaitUntil || state.gameTime >= pawn.idleWaitUntil) {
            const bookedBed = assignInnGuestNightBed(state, pawn);
            if (!bookedBed) {
              if (pawn.path.length === 0) {
                routeVisitorToSocialVenue(state, pawn, access);
              }
              pawn.idleWaitUntil = state.gameTime + 4.5;
            }
          } else if (pawn.path.length > 0) {
            movePawnAlongPath(state, pawn, dt * 0.78);
          }
        } else {
          // Daytime / Evening Socializing: venue-seeking, atmospheric bubbles & two-way colonist banter
          if (isInnGuest) {
            pawn.rest = Math.max(30, pawn.rest - dt * 0.25);
          }
          const hadPath = pawn.path.length > 0;
          const arrived = movePawnAlongPath(state, pawn, dt * 0.72);
          // Friendly two-way exchange when a colonist is within 3.5 tiles (cooldown-gated, zero free items)
          maybeTriggerVisitorColonistBanter(state, pawn, idx);
          if (hadPath && arrived) {
            const pauseHash = hashLivingDeterministic(
              `vpause:${pawn.id}:${state.day}:${Math.floor(state.gameTime)}`
            );
            pawn.idleWaitUntil = state.gameTime + 4.5 + (pauseHash % 3);
            maybeEmitVisitorVenueBubble(state, pawn, idx);
          }
          if (arrived && (!pawn.idleWaitUntil || state.gameTime >= pawn.idleWaitUntil)) {
            const routed = routeVisitorToSocialVenue(state, pawn, access);
            if (!routed.moved) {
              const waitHash = hashLivingDeterministic(
                `vwait:${pawn.id}:${state.day}:${Math.floor(state.gameTime / 4)}`
              );
              pawn.idleWaitUntil = state.gameTime + 4.5 + (waitHash % 3);
              maybeEmitVisitorVenueBubble(state, pawn, idx);
            }
          }
        }
      }
    } else if (!pawn.downed) {
      updateHostileAI(state, pawn, dt);
    }
  }

  // Decay screenShake and ground decals
  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt * 16);
  }
  if (state.decals) {
    for (let i = state.decals.length - 1; i >= 0; i--) {
      state.decals[i].life -= dt;
      if (state.decals[i].life <= 0) state.decals.splice(i, 1);
    }
  }

  // Update Projectiles with Swept Segment Wall Raycast + 7x7 Faction Matrix (Fixes P0-04!)
  const detonateMortar = (px: number, py: number, radius: number, damage: number) => {
    sound.play('droppod');
    if (!state.hudPrefs?.noShake) state.screenShake = Math.min(8, state.screenShake + 5.5);
    spawnParticles(state, px, py, '#f97316', 18, 4.2);
    spawnParticles(state, px, py, '#fde047', 12, 3.0);
    state.decals.push({
      x: px,
      y: py,
      radius: 16,
      color: 'rgba(15, 23, 42, 0.55)',
      life: 32,
      maxLife: 32,
    });
    if (state.decals.length > 45) state.decals.shift();
    for (const target of state.pawns) {
      if (target.dead || target.faction === 'colony' || target.faction === 'pet') continue;
      if (Math.hypot(target.x - px, target.y - py) <= radius) {
        applyDamageToPawn(state, target, damage, true, 'Mortar shrapnel');
      }
    }
  };

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    const startX = p.x;
    const startY = p.y;
    p.prevX = startX;
    p.prevY = startY;
    const endX = startX + p.vx * dt;
    const endY = startY + p.vy * dt;
    p.life -= dt;

    if (p.explosiveRadius) {
      p.x = endX;
      p.y = endY;
      if (p.life <= 0) {
        detonateMortar(p.x, p.y, p.explosiveRadius, p.damage);
        state.projectiles.splice(i, 1);
      }
      continue;
    }

    // Swept raycast along segment [start -> end] so high-velocity rounds NEVER tunnel walls at 3x speed!
    const segLen = Math.hypot(endX - startX, endY - startY);
    const steps = Math.max(1, Math.ceil(segLen * 3));
    let blockedByWall = false;
    let hitPawn = false;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = startX + (endX - startX) * t;
      const sy = startY + (endY - startY) * t;
      const tile = state.tiles[Math.floor(sy)]?.[Math.floor(sx)];
      if (isWallTile(tile)) {
        spawnParticles(state, sx, sy, '#cbd5e1', 4, 1.6);
        blockedByWall = true;
        break;
      }

      for (const target of state.pawns) {
        if (target.dead || !isAtCamp(target) || isWithdrawingUnderTruce(target)) continue;
        if (!canFactionDamage(p.sourceFaction, target.faction)) continue;
        if (Math.hypot(target.x - sx, target.y - sy) < 0.55) {
          if (p.damage > 0) {
            if (
              p.id.startsWith('tproj') &&
              (target.faction === 'raider' || target.faction === 'animal') &&
              state.directorState
            ) {
              state.directorState.raidMemory.lastFailedAtTurret = true;
            }
            const threat = !target.downed && (target.faction === 'animal' || target.faction === 'raider');
            applyDamageToPawn(state, target, p.damage, true, 'Gunshot wound', p.sourceId, {
              isCrit: Boolean(p.isCrit),
            });
            if (threat && (target.dead || target.downed) && p.sourceId) {
              const shooter = state.pawns.find(c => c.id === p.sourceId);
              if (shooter && shooter.skills.shooting >= 12) {
                maybeLevelSkill(state, shooter, 'shooting', .35, 'defense-' + target.id);
              }
            }
          } else {
            addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
          }
          hitPawn = true;
          break;
        }
      }
      if (hitPawn) break;
    }

    p.x = endX;
    p.y = endY;

    if (blockedByWall || hitPawn || p.life <= 0) {
      state.projectiles.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }

  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= dt * 0.9;
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }

  if (state.pawns.length > 48) {
    state.pawns = state.pawns.filter((p) => p.faction === 'colony' || !p.dead);
  }

  const aliveColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  if (aliveColonists.length === 0) {
    if(state.shipLaunch.active)state.shipLaunch.active=false;
    state.gameOver = true;
    state.pauseReason = 'gameover';
  } else {
    coordinateAid(state);
    if (dt > 0) {
      stepLiveRuntimeBridge(state);
      stepAmbientColonistChatter(state, dt);
    }
  }
}

/**
 * Owned Armory Weapon Equip (Fixes P0-03!):
 * - 'fists' is always allowed (unequips current weapon back into weaponStash!)
 * - Any other weapon MUST be present in state.weaponStash with count >= 1!
 * - Swapping returns the colonist's previous non-fists weapon back to weaponStash (zero duplication!).
 */
export function equipColonistWeapon(state: GameState, pawnId: string, weapon: WeaponType, silent=false): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && isCampColonist(p));
  if (!pawn) return false;
  if (pawn.weapon === weapon) return true;

  if (!state.weaponStash) state.weaponStash = {};
  if (weapon !== 'fists') {
    const avail = state.weaponStash[weapon] ?? 0;
    if (avail < 1) return false;
  }
  onWeaponSwap(state,pawn,weapon);
  if (weapon !== 'fists') {
    state.weaponStash[weapon] = state.weaponStash[weapon]! - 1;
  }
  if (pawn.weapon !== 'fists') {
    state.weaponStash[pawn.weapon] = (state.weaponStash[pawn.weapon] ?? 0) + 1;
  }
  pawn.weapon = weapon;
  if (!silent) {
    if(weapon==='fists')markStoredWeapon(pawn);
    else delete pawn.storedWeapon;
    sound.play('click');
    haptic(12, state);
  }
  return true;
}

/**
 * Craft a weapon into the Colony Armory (strictly enforces craftCost & requiresTech!).
 */
export function craftWeapon(
  state: GameState,
  weapon: WeaponType,
  equipToPawnId?: string
): boolean {
  if (weapon === 'fists') return false;
  const def = WEAPONS[weapon];
  if (!def || !def.craftCost) return false;
  if (def.requiresTech && !state.research.unlocked[def.requiresTech]) return false;
  if (!canAfford(state, def.craftCost)) return false;

  spendResources(state, def.craftCost);
  if (!state.weaponStash) state.weaponStash = {};
  state.weaponStash[weapon] = (state.weaponStash[weapon] ?? 0) + 1;
  sound.play('build');
  haptic(18, state);

  if (equipToPawnId) {
    equipColonistWeapon(state, equipToPawnId, weapon);
  }
  return true;
}

/**
 * Checks whether a craftable helmet tier is unlocked by colony research.
 */
export function isHelmetUnlocked(state: GameState, kind: HelmetKind): boolean {
  const def = HELMETS[kind];
  if (!def) return false;
  if (def.requiresTech && !state.research.unlocked[def.requiresTech]) return false;
  if (def.requiresAnyTech && !def.requiresAnyTech.some((t) => state.research.unlocked[t])) {
    return false;
  }
  return true;
}

/**
 * Checks whether the colony can afford to craft a helmet (cloth-first for cloth_hood, wood/steel otherwise).
 */
export function canAffordHelmet(state: GameState, kind: HelmetKind): boolean {
  const def = HELMETS[kind];
  if (!def) return false;
  if (def.clothCost && (state.wardrobe?.cloth ?? 0) >= def.clothCost) {
    return true;
  }
  return canAfford(state, def.cost);
}

/**
 * Craft 1 physical HelmetItem into `state.helmetStash`.
 * Strictly enforces research unlock & real resource debit (ZERO freebies).
 * Rolls quality (`normal` / `good` / `masterwork`) from crafter's Construction skill & active inspiration.
 */
export function craftHelmet(
  state: GameState,
  kind: HelmetKind,
  crafter?: Pawn | string
): HelmetItem | null {
  const def = HELMETS[kind];
  if (!def || !isHelmetUnlocked(state, kind) || !canAffordHelmet(state, kind)) {
    return null;
  }

  // Deduct real resources (cloth-first for Reinforced Hood, real wood/steel otherwise)
  if (def.clothCost && (state.wardrobe?.cloth ?? 0) >= def.clothCost) {
    state.wardrobe!.cloth -= def.clothCost;
  } else {
    spendResources(state, def.cost);
  }

  const crafterPawn =
    typeof crafter === 'string'
      ? state.pawns.find((p) => p.id === crafter && isCampColonist(p))
      : crafter && !crafter.dead
        ? crafter
        : undefined;

  const skill = crafterPawn?.skills.construction ?? 0;
  const activeInsp = crafterPawn ? getActiveInspiration(state, crafterPawn) : null;
  const inspired = Boolean(
    activeInsp?.kind === 'creative_craft' ||
      crafterPawn?.thoughts?.some(
        (t) =>
          t.expiresAt > state.gameTime &&
          (/inspir/i.test(t.id) || /inspir/i.test(t.label))
      )
  );

  let masterworkChance =
    skill >= 10 ? 0.24 : skill >= 7 ? 0.12 : skill >= 5 ? 0.05 : 0;
  let goodChance =
    skill >= 8 ? 0.5 : skill >= 5 ? 0.3 : skill >= 3 ? 0.15 : 0;
  if (inspired) {
    masterworkChance = Math.max(masterworkChance, skill >= 7 ? 0.65 : 0.35);
    goodChance = 1 - masterworkChance;
  }

  const roll = simulationRandom();
  const quality: HelmetQuality =
    roll < masterworkChance
      ? 'masterwork'
      : roll < masterworkChance + goodChance
        ? 'good'
        : 'normal';

  const item: HelmetItem = {
    id: uid('hlm'),
    kind,
    quality,
    condition: 100,
    ...(crafterPawn ? { maker: crafterPawn.name } : {}),
    craftedDay: state.day,
  };

  if (!state.helmetStash) state.helmetStash = [];
  state.helmetStash.push(item);

  sound.play('build');
  haptic(16, state);
  if (crafterPawn) {
    const qLabel =
      quality === 'masterwork' ? 'Masterwork ' : quality === 'good' ? 'Good ' : '';
    addFloatingText(
      state,
      crafterPawn.x,
      crafterPawn.y - 0.6,
      `+${qLabel}${def.name}`,
      quality === 'masterwork' ? '#facc15' : '#38bdf8'
    );
    if (quality === 'masterwork') {
      addPawnMemory(state, crafterPawn, {
        kind: 'masterwork',
        moodDelta: 8,
        opinionDelta: 0,
        summary: `Forged a Masterwork ${def.name} on Day ${state.day}!`,
      });
      setSpeechBubble(crafterPawn, '✨', state.gameTime, 4.5, 'Masterwork!');
    }
  }
  return item;
}

/**
 * Atomic single-custody helmet transfer between `state.helmetStash` and `pawn.helmet`.
 * - Omit `helmetId` to unequip the colonist's current helmet back into `state.helmetStash`.
 * - Pass `helmetId` to equip an existing helmet from `state.helmetStash`, returning any prior
 *   worn helmet back to `state.helmetStash` (ZERO duplication!).
 */
export function equipColonistHelmet(
  state: GameState,
  pawnId: string,
  helmetId?: string,
  silent = false
): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && isCampColonist(p));
  if (!pawn) return false;

  if (helmetId === undefined) {
    if (!pawn.helmet) return false;
    if (!state.helmetStash) state.helmetStash = [];
    if (!state.helmetStash.some((h) => h.id === pawn.helmet!.id)) {
      state.helmetStash.push(pawn.helmet);
    }
    delete pawn.helmet;
    if (!silent) {
      sound.play('click');
      haptic(10, state);
    }
    return true;
  }

  if (pawn.helmet?.id === helmetId) return true;
  // Single custody invariant: never duplicate a helmet worn by another pawn
  if (state.pawns.some((q) => q.helmet?.id === helmetId)) return false;

  const stash = state.helmetStash;
  if (!Array.isArray(stash)) return false;
  const idx = stash.findIndex((h) => h.id === helmetId);
  if (idx < 0) return false;

  const [next] = stash.splice(idx, 1);
  if (pawn.helmet && !stash.some((h) => h.id === pawn.helmet!.id)) {
    stash.push(pawn.helmet);
  }
  pawn.helmet = next;

  if (!silent) {
    sound.play('click');
    haptic(12, state);
  }
  return true;
}

/**
 * Research Tech Selection (Fixes Part 5 Prerequisite Bypass!):
 * Strictly validates tech.requires before activating.
 */
export function selectResearchTech(state: GameState, techId: TechId): boolean {
  if (state.research.unlocked[techId]) return false;
  const def = TECH_TREE.find((t) => t.id === techId);
  if (!def) return false;
  if (def.requires && !def.requires.every((req) => state.research.unlocked[req])) {
    return false;
  }
  delete state.research.study;
  state.research.activeTech = techId;
  sound.play('click');
  return true;
}

export function setPawnPriority(
  state: GameState,
  pawnId: string,
  role: RoleType,
  priority: 0 | 1 | 2 | 3 | 4
): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) return false;
  if (!pawn.priorities) {
    pawn.priorities = {
      builder: pawn.roles.builder ? 2 : 0,
      miner: pawn.roles.miner ? 2 : 0,
      grower: pawn.roles.grower ? 2 : 0,
      cook: pawn.roles.cook ? 2 : 0,
      doctor: pawn.roles.doctor ? 2 : 0,
      hauler: pawn.roles.hauler ? 3 : 0,
      researcher: pawn.roles.researcher ? 2 : 0,
    };
  }
  pawn.priorities[role] = priority;
  pawn.roles[role] = priority > 0;
  if (researchOnly(pawn) && !pawn.drafted && !pawn.downed && !pawn.carrying && !pawn.job.care &&
      !pawn.job.lesson && ['idle','hearth','recreation','play_pet'].includes(pawn.job.type)) {
    pawn.path=[];
    pawn.idleWaitUntil=0;
    pawn.job={type:'idle', label:'Checking research desk'};
  }
  if (priority === 0 && JOB_TO_ROLE[pawn.job.type] === role) {
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
  }
  sound.play('click');
  return true;
}

export function togglePawnRole(
  state: GameState,
  pawnId: string,
  role: RoleType
): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) return false;
  const currentlyOn = pawn.roles[role] && (pawn.priorities?.[role] ?? 2) > 0;
  return setPawnPriority(state, pawnId, role, currentlyOn ? 0 : 2);
}

export function setPawnSchedule(
  state: GameState,
  pawnId: string,
  schedule: SchedulePreset
): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) return false;
  pawn.schedule = schedule;
  sound.play('click');
  return true;
}

export function togglePawnPinned(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) return false;
  pawn.pinned = !pawn.pinned;
  sound.play('click');
  return true;
}

export function resolveRaidNegotiation(state: GameState, payTribute: boolean | 'expired'): boolean {
  const neg = state.pendingRaidNegotiation;
  if (!neg) return false;
  if (payTribute === 'expired') {
    const timer = state.eventWait?.demand;
    if (!handsFreeActive(state) || timer?.id !== neg.id || timer.until > state.gameTime) return false;
    addAlert(state, 'Demand expired', 'The raiders stopped waiting for tribute. No silver spent.', 'warn');
  } else if (payTribute) {
    if (state.resources.silver < neg.demandSilver) return false;
    state.resources.silver -= neg.demandSilver;
    for (const p of state.pawns) {
      if (p.faction === 'raider' && !p.dead && !p.downed) {
        p.fleeing = true;
        p.breachTarget = null;
        p.path = [];
        p.job = { type: 'move', label: 'Leaving with tribute' };
      }
    }
    adjustFactionGoodwill(state, neg.factionId, 8);
    addAlert(
      state,
      `Tribute Paid (${neg.demandSilver} Silver)`,
      `${neg.leaderName}'s raiders accepted your silver and are withdrawing!`,
      'warn'
    );
    sound.play('trade');
  } else {
    addAlert(
      state,
      'Negotiation Rejected!',
      `Prepare your defenses — ${neg.factionName} are advancing!`,
      'danger'
    );
    sound.play('draft');
  }
  if (state.eventWait?.demand?.id === neg.id) delete state.eventWait.demand;
  state.pendingRaidNegotiation = null;
  return true;
}

export function resolveColonistSuggestion(state: GameState, accept: boolean): boolean {
  const sug = state.pendingSuggestion;
  if (!sug) return false;
  // Auto-clear if suggesting pawn died/left or goal is already met
  if (validatePendingSuggestion(state)) {
    sound.play('click');
    return true;
  }
  const pawn = state.pawns.find((p) => p.id === sug.pawnId && !p.dead);
  if (appliance(sug.actionKind)) return recordIdea(state,accept);
  if (accept && pawn && sug.actionKind === 'build_desk') return approveDeskSuggestion(state);
  if (accept && pawn) {
    addThought(pawn, 'listened_to', 'Leadership listened to me', 6, 180, state.gameTime);
    if (sug.actionKind === 'hold_feast' && state.resources.meal >= 3) {
      state.resources.meal -= 3;
      settleKitchen(state,0,3);
      for (const c of state.pawns) {
        if (isCampColonist(c)) {
          addThought(c, 'colony_feast', 'Colony Feast!', 10, 180, state.gameTime);
        }
      }
      addAlert(state, 'Colony Feast Held!', `${sug.pawnName}'s feast boosted everyone's Mood by +10!`, 'good');
    }
  }
  state.pendingSuggestion = null;
  sound.play('click');
  return true;
}

export function resolveOwedLifeOffer(
  state: GameState,
  choice: 'promise' | 'delay' | 'decline'
): string {
  const msg = respondToOwedLifeQuest(state, choice, addAlert);
  sound.play(choice === 'promise' ? 'good' : 'click');
  return msg;
}

export function enactColonyEdict(state: GameState, edictId: EdictId): boolean {
  if (!COLONY_EDICTS.some((e) => e.id === edictId)) return false;
  state.activeEdict = edictId;
  const def = COLONY_EDICTS.find((e) => e.id === edictId)!;
  addAlert(state, `Edict Enacted: ${def.name}`, def.effect, 'info');
  sound.play('click');
  return true;
}

export function sendWorldExpedition(
  state: GameState,
  nodeId: string,
  pawnIds: string[]
): boolean {
  const ok = launchExpedition(state, nodeId, pawnIds, addAlert);
  if (ok) {
    sound.play('good');
    haptic(20, state);
  }
  return ok;
}

export function chooseExpeditionOption(
  state: GameState,
  expeditionId: string,
  choiceId: string
): string {
  const msg = resolveExpeditionChoice(state, expeditionId, choiceId);
  if (msg) {
    grantTechDiscoveryBoost(state, 'starship', 'Recovered Drift-7 orbital telemetry from expedition', 0.15);
    sound.play('good');
  }
  return msg;
}

export function veteranBlock(s:GameState,p:Pawn):string {
  if(p.dead || p.faction!=='colony')return 'Unavailable';
  if(isPawnAway(s,p))return 'Away';
  if(!canWalkOut(s,p))return 'Needs care';
  if(s.victory && !s.shipLaunch.active && s.shipLaunch.wavesSpawned===3 && s.shipLaunch.progress===100) {
    const pad=launchPad(s);
    if(!pad || !crewAtHatch(s,pad,p))return 'Stayed behind';
  }
  return '';
}
export function veteranMedicine(p:Pawn) {
  return Number(p.hp<p.maxHp || p.bleeding>0 || Object.values(p.bodyParts??{}).some(part=>
    part.hp<part.maxHp || part.bleeding>0 || part.infected || part.status!=='healthy'));
}
export function migrationBlock(s:GameState,ids:string[]) {
  if(s.gameOver)return 'No surviving colony.';
  if(s.shipLaunch.active && !s.victory)return 'Finish or abort the reactor launch first.';
  if(tripsOut(s) && !s.victory)return 'Wait for expeditions and their cargo to return.';
  if(!ids.length || ids.length>3 || new Set(ids).size!==ids.length)return 'Choose one to three different veterans.';
  for(const id of ids){
    const p=s.pawns.find(person=>person.id===id);
    if(!p || veteranBlock(s,p))return 'Choose only mobile veterans who are present.';
  }
  return '';
}

export function startEchoWorldMigration(
  state: GameState,
  newColonyName: string,
  chosenPawnIds: string[],
  targetBiome?: BiomeType
): GameState {
  const oldGameTime = state.gameTime ?? 0;
  // Return the unchanged source on stale or invalid selection. Never create
  // an unrelated random crew or persist an Echo as a side effect of rejection.
  if(migrationBlock(state,chosenPawnIds))return state;
  const resolvedNewName = newColonyName.trim() || `${state.colonyName} II`;

  const medicine=state.pawns.filter(p=>chosenPawnIds.includes(p.id)).reduce((n,p)=>n+veteranMedicine(p),0);
  const carriedCrew = state.pawns
    .filter((p) => chosenPawnIds.includes(p.id) && p.faction === 'colony' && !p.dead)
    .slice(0, 3)
    .map((p) => {
      const healedBodyParts: Record<BodyPartSlot, BodyPartState> = p.bodyParts
        ? (Object.fromEntries(
            Object.entries(p.bodyParts).map(([slot, part]) => [
              slot,
              {
                ...part,
                hp: part.maxHp,
                status: 'healthy' as const,
                bleeding: 0,
                infected: false,
                treated: false,
                injuryLabel: undefined,
                treatedBy: undefined,
              },
            ])
          ) as Record<BodyPartSlot, BodyPartState>)
        : createHealthyBodyParts(p.maxHp);

      const reanchoredThoughts = (p.thoughts ?? [])
        .map((t) => {
          if (typeof t.expiresAt !== 'number') return { ...t };
          const remaining = Math.max(0, t.expiresAt - oldGameTime);
          return remaining > 0 ? { ...t, expiresAt: remaining } : null;
        })
        .filter((t): t is NonNullable<typeof t> => t !== null);

      const reanchoredMemories = p.memories
        ? p.memories.map((m) => ({
            ...m,
            expiresAt:
              typeof m.expiresAt === 'number' && Number.isFinite(m.expiresAt)
                ? Math.max(0, m.expiresAt - oldGameTime)
                : m.expiresAt,
          }))
        : undefined;

      return {
        ...p,
        downed: false,
        bleeding: 0,
        hp: p.maxHp,
        bodyParts: healedBodyParts,
        food: 90,
        rest: 90,
        lastAiEval: 0,
        idleWaitUntil: 0,
        mentalBreakUntil: 0,
        mentalBreakType: null,
        medicalRecoveryUntil: 0,
        repathCooldown: 0,
        speechBubble: null,
        stuckTimer: 0,
        attackCooldown: 0,
        drafted: false,
        draftTargetX: undefined,
        draftTargetY: undefined,
        draftAttackId: undefined,
        carrying: null,
        awayOnExpeditionId: null,
        thoughts: reanchoredThoughts,
        memories: reanchoredMemories,
        isMayor: false,
        familyIds: p.familyIds?.slice(),
        interruptedBuild: undefined,
        mourning: p.mourning && p.mourning.until > oldGameTime
          ? {otherId:p.mourning.otherId, until:p.mourning.until - oldGameTime} : undefined,
        practice: p.practice ? {
          mentorUntil: Object.fromEntries(Object.entries(p.practice.mentorUntil)
            .filter(([,until]) => until > oldGameTime).map(([id,until]) => [id,until - oldGameTime])),
          skills: Object.fromEntries(Object.entries(p.practice.skills).map(([skill,record]) =>
            [skill,{...record, day:1, milestones:record.milestones?.slice(),
              lastGain:record.lastGain == null ? undefined : record.lastGain - oldGameTime}])),
        } : undefined,
        path: [],
        job: { type: 'idle' as const, label: 'Arriving' },
      };
    });

  const wealth = getColonyWealth(state);
  const migratingPawnIds = carriedCrew.map((p) => p.id);
  const echoRec = buildEchoRecordFromState(state, wealth, migratingPawnIds);
  const nextEchos = [...(state.echoColonies ?? []), echoRec].slice(-5);
  const biome = targetBiome ?? getNextBiome(state.biome);

  const nextState = createInitialGameState(
    resolvedNewName,
    biome,
    state.difficulty,
    'crashlanded',
    carriedCrew.length > 0 ? carriedCrew : undefined,
    nextEchos,
    false,
    Boolean(state.storyPrototypes?.enabled)
  );

  // Arrival care comes from the new settlement's actual medical stock.
  // The origin and its Echo remain untouched, even if saving the branch fails.
  if(nextState.resources.medicine<medicine)return state;
  nextState.resources.medicine-=medicine;
  // Preserve mutual relationships between carried crew members
  const carriedIdSet = new Set(migratingPawnIds);
  const preservedRelationships: Record<string, Record<string, RelationEdge>> = {};
  if (state.relationships) {
    for (const [srcId, targets] of Object.entries(state.relationships)) {
      if (!carriedIdSet.has(srcId)) continue;
      for (const [dstId, edge] of Object.entries(targets)) {
        if (!carriedIdSet.has(dstId) || srcId === dstId) continue;
        if (!preservedRelationships[srcId]) preservedRelationships[srcId] = {};
        preservedRelationships[srcId][dstId] = {
          ...edge,
          lastInteractAt: edge.lastInteractAt - oldGameTime,
          courtship: edge.courtship ? {
            ...edge.courtship,
            firstAt: edge.courtship.firstAt - oldGameTime,
            lastAt: edge.courtship.lastAt - oldGameTime,
            nextAsk: edge.courtship.nextAsk - oldGameTime,
            togetherSince: edge.courtship.togetherSince == null ? undefined :
              edge.courtship.togetherSince - oldGameTime,
          } : undefined,
        };
      }
    }
  }
  nextState.relationships = preservedRelationships;
  normalizeBonds(nextState);

  if (echoRec.status === 'abandoned') {
    addAlert(
      nextState,
      `Echo World Migration Complete`,
      `${state.colonyName} was left unmanned (Abandoned) as you migrated to ${resolvedNewName}.`,
      'info'
    );
  } else {
    addAlert(
      nextState,
      `Echo World Migration Complete!`,
      `${state.colonyName} now thrives on the World Map as an autonomous Echo Ally!`,
      'good'
    );
  }
  return nextState;
}

/**
 * Dynamic Classic Early Moment (Tahap 1):
 * Runs once between gameTime 22..120 on non-First-Light runs with >= 2 living colonists.
 * Inspects real weather, shelter, pets, and colonist needs with zero penalty if ignored.
 */
export function maybeTriggerClassicHumanMoment(state: GameState): void {
  if (state.firstLight?.enabled || state.classicMomentTriggered) return;
  if (state.gameTime < 22 || state.gameTime > 120) return;

  const living = state.pawns.filter((p) => isCampColonist(p));
  if (living.length < 2) return;

  const able = living.filter((p) => !p.downed);
  const primary = able[0] ?? living[0];
  const idx = getColonyIndex(state);

  if (state.weather.type === 'rain' && idx.shelteredBeds === 0) {
    setSpeechBubble(
      primary,
      '🌧️',
      state.gameTime,
      5.5,
      "Rain's soaking our timber—need a roof!"
    );
  } else {
    const pet = state.pawns.find((p) => p.faction === 'pet' && !p.dead && !p.downed);
    if (pet) {
      pet.path = findPath(state, pet.x, pet.y, primary.x, primary.y, {
        adjacentOk: true,
        faction: 'pet',
        maxIterations: 350,
      });
      pet.job = {
        type: 'move',
        targetX: Math.floor(primary.x),
        targetY: Math.floor(primary.y),
        label: `Trotting to ${primary.name}`,
      };
      setSpeechBubble(pet, '🐾', state.gameTime, 4.5, 'Woof!');
      setSpeechBubble(primary, '🐾', state.gameTime, 5.2, "Easy boy, let's get camp set.");
      adjustRelation(state, primary.id, pet.id, 5, true);
    } else {
      const checked =
        living.find((p) => p.hp < p.maxHp || p.rest < 75 || p.food < 75) ?? living[1];
      const checker =
        able.find((p) => p.id !== checked.id) ??
        living.find((p) => p.id !== checked.id) ??
        primary;
      setSpeechBubble(
        checker,
        '🤝',
        state.gameTime,
        5.5,
        "You alright? Let's get beds up before dark."
      );
      setSpeechBubble(checked, '🙂', state.gameTime, 4.5);
      adjustRelation(state, checker.id, checked.id, 5, true);
    }
  }

  state.classicMomentTriggered = true;
}

const MOVABLE_STRUCTURE_TYPES = new Set<Structure['type']>([
  'bed',
  'med_bed',
  'table',
  'research_bench',
  'lamp',
  'heater',
  'cooler',
  'shelf',
]);

/**
 * Moves a built movable structure to an open walkable tile while preserving its exact StructureHistory.
 */
export function relocateStructureWithHistory(
  state: GameState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): boolean {
  const fx = Math.floor(fromX);
  const fy = Math.floor(fromY);
  const tx = Math.floor(toX);
  const ty = Math.floor(toY);

  if (fx === tx && fy === ty) return false;
  if (fx < 0 || fy < 0 || fx >= state.width || fy >= state.height) return false;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;

  const src = state.tiles[fy]?.[fx];
  const dst = state.tiles[ty]?.[tx];
  if (!src?.structure || !dst) return false;
  if (!MOVABLE_STRUCTURE_TYPES.has(src.structure.type)) return false;

  if (dst.terrain === 'water' || dst.structure || dst.blueprint) return false;
  if (dst.natural !== 'none') return false;
  if (!isTileWalkable(dst, 'colony')) return false;

  const moved = src.structure;
  dst.structure = moved;
  src.structure = null;
  if (src.designation === 'deconstruct') {
    src.designation = 'none';
  }

  if (!STRUCTURES[moved.type].walkable) {
    for (const pawn of state.pawns) {
      if (pawn.dead || !isAtCamp(pawn)) continue;
      if (Math.floor(pawn.x) === tx && Math.floor(pawn.y) === ty) {
        const exit = findBestExitTile(state, tx, ty, pawn.faction);
        pawn.x = exit.x;
        pawn.y = exit.y;
        pawn.path = [];
      }
    }
  }

  markGridDirty(state);
  sound.play('build');
  addFloatingText(state, tx + 0.5, ty + 0.3, 'Relocated', '#fde047');
  return true;
}

/**
 * Repairs a damaged structure at (tx, ty): spends modest wood/steel if available for
 * immediate repair (recording "Repaired on Day X" in structure.history.notes), or
 * dispatches an available builder to prioritize the repair.
 */
export function repairStructureAt(state: GameState, tx: number, ty: number): boolean {
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) return false;

  const tile = state.tiles[iy]?.[ix];
  if (!tile?.structure || tile.structure.hp >= tile.structure.maxHp) return false;

  const def = STRUCTURES[tile.structure.type];
  let paidMaterial = false;
  if ((def.cost.steel ?? 0) > 0 && (state.resources.steel ?? 0) >= 4) {
    state.resources.steel -= 4;
    paidMaterial = true;
  } else if ((def.cost.stone ?? 0) > 0 && (state.resources.stone ?? 0) >= 4) {
    state.resources.stone -= 4;
    paidMaterial = true;
  } else if ((state.resources.wood ?? 0) >= 4) {
    state.resources.wood -= 4;
    paidMaterial = true;
  } else if ((state.resources.steel ?? 0) >= 4) {
    state.resources.steel -= 4;
    paidMaterial = true;
  }

  if (paidMaterial) {
    tile.structure.hp = tile.structure.maxHp;
    if (!tile.structure.history) {
      tile.structure.history = {
        id: uid('hist'),
        builtDay: state.day,
      };
    }
    if (!tile.structure.history.notes) tile.structure.history.notes = [];
    tile.structure.history.notes.push(`Repaired on Day ${state.day}`);
    markGridDirty(state);
    sound.play('build');
    addFloatingText(state, ix + 0.5, iy + 0.3, 'Repaired!', '#4ade80');
    return true;
  }

  const builders = state.pawns
    .filter((p) => isCampColonist(p) && !p.downed && !p.drafted && p.mentalBreakUntil <= state.gameTime)
    .sort((a, b) => {
      const aCan = isRoleDisabledForPawn(a, 'builder') ? 0 : 1;
      const bCan = isRoleDisabledForPawn(b, 'builder') ? 0 : 1;
      if (aCan !== bCan) return bCan - aCan;
      return b.skills.construction - a.skills.construction;
    });
  const builder = builders[0];
  if (!builder) return false;

  builder.path = findPath(state, builder.x, builder.y, ix, iy, {
    adjacentOk: true,
    faction: 'colony',
  });
  builder.job = {
    type: 'repair',
    targetX: ix,
    targetY: iy,
    progress: tile.structure.hp,
    progressMax: tile.structure.maxHp,
    label: `Repairing ${def.shortName}`,
  };
  addFloatingText(state, builder.x, builder.y - 0.5, `Repairing ${def.shortName}`, '#fde047');
  sound.play('click');
  return true;
}

export interface CriticalTriageInfo {
  patientId: string;
  patientName: string;
  threatLabel: string;
  hp: number;
  maxHp: number;
  bleeding: number;
  downed: boolean;
  rescuerId?: string;
  rescuerName?: string;
  etaSec?: number;
  noSafeRescuerReason?: string;
  triageReason?: string;
  phase: 'Waiting' | 'Assigned' | 'On the way' | 'Evacuating' | 'Treating' | 'Stable';
  bloodSeconds: number;
  release?: boolean;
  canDispatch?: boolean;
}

/**
 * Returns live critical triage information for the most urgent living camp colonist
 * who is downed, bleeding >= 1.5, or at <= 32% HP, including active rescuer ETA
 * or an honest explanation when nobody is currently on the way.
 */
export function getCriticalTriageStatus(state: GameState): CriticalTriageInfo | null {
  const patients = state.pawns.filter(p => urgentPatient(p) && (p.downed || !recovering(state, p)) ||
    (isCampColonist(p) && recovering(state, p) &&
      ((p.medicalRecoveryUntil ?? 0) > state.gameTime + 9 || activeMedic(state, p)?.job.rescuePhase === 'evacuating')));
  if (!patients.length) return null;
  const auto = rankCare(state, patients)[0];
  const first = auto.candidate ? auto : rankCare(state, patients, state.pawns, true)[0];
  const patient = first.patient;
  const stable = recovering(state, patient);
  const medic = activeMedic(state, patient);
  const pressure = pressureRate(state, patient);
  const status: CriticalTriageInfo = {
    patientId: patient.id, patientName: patient.name,
    threatLabel: stable ? 'Stable' : patient.downed ? 'Downed' : patient.bleeding ? 'Bleeding' : 'Wounded',
    hp: Math.max(0, Math.ceil(patient.hp)), maxHp: patient.maxHp,
    bleeding: patient.bleeding, downed: patient.downed, bloodSeconds: bloodSeconds(patient) / pressure,
    phase: stable ? 'Stable' : 'Waiting',
    triageReason: first.candidate && !stable ? first.reason : undefined,
  };
  if (medic) {
    const stage = medic.job.rescuePhase;
    status.phase = stage === 'evacuating' ? 'Evacuating' : stage === 'treating' ? 'Treating' :
      stage === 'assigned' ? 'Assigned' : 'On the way';
    status.rescuerId = medic.id;
    status.rescuerName = medic.name;
    if (patient.downed && pressure < 1) status.triageReason = 'Direct pressure · bleeding slowed';
    if (stage !== 'evacuating') {
      const eta = estimateAid(state, medic);
      if (!Number.isFinite(eta)) {
        status.phase = 'Waiting';
        delete status.rescuerId;
        delete status.rescuerName;
        status.noSafeRescuerReason = 'No safe route';
      } else status.etaSec = Math.max(1, Math.ceil(eta));
    }
  } else if (!stable || patient.downed) {
    const {candidate, reason} = assessRescue(state, patient);
    if (!patient.downed && pressure < 1) {
      const remaining = (patient.job.progressMax ?? 0) - (patient.job.progress ?? 0);
      status.phase = 'Treating';
      status.etaSec = Math.max(1, Math.ceil(remaining / treatmentRate(state, patient)));
      status.triageReason = patient.job.label;
    } else status.noSafeRescuerReason = reason;
    status.release = candidate?.medic.drafted;
    status.canDispatch = !!candidate;
  }
  return status;
}

const EDGE_NAMES: Record<'N' | 'S' | 'E' | 'W', string> = {
  N: 'north',
  S: 'south',
  E: 'east',
  W: 'west',
};

function maybeCreatePostRaidProposal(state: GameState, lastHostile: Pawn): void {
  if (state.postRaidProposal) return;

  const proposer = state.pawns.find((p) => isCampColonist(p) && !isPawnAway(state, p) && !p.downed);
  if (!proposer) return;

  const edge: 'N' | 'S' | 'E' | 'W' =
    state.directorState?.raidMemory?.lastEntryEdge ??
    inferNearestEdge(state, lastHostile.x, lastHostile.y);
  const edgeWord = EDGE_NAMES[edge];

  const perimeterTypes = new Set<Structure['type']>([
    'wood_wall',
    'stone_wall',
    'bio_alloy_wall',
    'door',
    'sandbag',
    'turret',
  ]);
  let damagedPerimeter: Tile | null = null;
  let damagedOther: Tile | null = null;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const t = row[x];
      if (!t?.structure || t.structure.hp >= t.structure.maxHp) continue;
      if (perimeterTypes.has(t.structure.type)) {
        if (!damagedPerimeter || t.structure.hp < damagedPerimeter.structure!.hp) {
          damagedPerimeter = t;
        }
      } else if (!damagedOther || t.structure.hp < damagedOther.structure!.hp) {
        damagedOther = t;
      }
    }
  }
  const damagedTile = damagedPerimeter ?? damagedOther;

  const injuredCandidates = state.pawns
    .filter((p) => isCampColonist(p) && !isPawnAway(state, p) && (p.hp < p.maxHp * 0.85 || p.bleeding > 0 || p.downed))
    .sort((a, b) => {
      const aDoc = a.roles.doctor ? 1 : 0;
      const bDoc = b.roles.doctor ? 1 : 0;
      if (aDoc !== bDoc) return bDoc - aDoc;
      return a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp);
    });
  const injured = injuredCandidates[0];

  let issueKind: PostRaidProposal['issueKind'];
  let issueSummary: string;
  let focusX: number;
  let focusY: number;

  if (damagedTile && damagedTile.structure) {
    issueKind = 'breached_wall';
    const sName = STRUCTURES[damagedTile.structure.type]?.name ?? 'Structure';
    issueSummary = `${proposer.name}: "${sName} on the ${edgeWord} side took heavy damage (${Math.round(damagedTile.structure.hp)}/${damagedTile.structure.maxHp} HP). Reinforce the ${edgeWord} flank or focus on triage?"`;
    focusX = damagedTile.x;
    focusY = damagedTile.y;
  } else if (injured) {
    issueKind = 'injured_medic';
    const subject = injured.id === proposer.id ? 'I am' :
      (injured.roles.doctor ? 'Our medic ' : '') + injured.name + ' is';
    issueSummary = `${proposer.name}: "${subject} wounded (${Math.round(injured.hp)}/${injured.maxHp} HP) after the ${edgeWord} attack. Prioritize triage or reinforce that flank?"`;
    focusX = Math.floor(injured.x);
    focusY = Math.floor(injured.y);
  } else {
    issueKind = 'weak_flank';
    issueSummary = `${proposer.name}: "Raiders pushed in from the ${edgeWord} edge. Spend 20 Steel to fortify that flank, or spend 1 Medicine on recovery?"`;
    focusX = Math.floor(lastHostile.x);
    focusY = Math.floor(lastHostile.y);
  }

  state.postRaidProposal = {
    id: uid('postraid'),
    eventId: uid('evt_postraid'),
    proposerId: proposer.id,
    proposerName: proposer.name,
    issueKind,
    issueSummary,
    focusX,
    focusY,
    edge,
    reinforceCostSteel: 20,
    medicalCostMeds: 1,
    createdDay: state.day,
  };
}

/**
 * Resolves an active PostRaidProposal:
 * - 'reinforce': spends steel, repairs damaged structures, records raidMemory.lastBlockedEdge
 *   so the next raid adapts around the reinforced flank, and logs to Chronicle.
 * - 'triage': spends medicine, stabilizes & heals injured colonists (+22 HP, stops bleeding,
 *   +8 mood "Colony prioritized care"), and logs to Chronicle.
 * - 'ignore': dismisses cleanly with zero resources spent.
 */
export function resolvePostRaidProposal(
  state: GameState,
  choice: 'reinforce' | 'triage' | 'ignore'
): string {
  const proposal = state.postRaidProposal;
  if (!proposal) return '';

  if (choice === 'ignore') {
    state.postRaidProposal = null;
    sound.play('click');
    return 'Dismissed post-raid proposal.';
  }

  const recordChronicle = (
    title: string,
    detail: string,
    severity: GameAlert['severity']
  ) => {
    state.alerts.unshift({
      id: proposal.eventId,
      title,
      detail,
      severity,
      createdAt: state.gameTime,
      focusX: proposal.focusX,
      focusY: proposal.focusY,
    });
    if (state.alerts.length > 10) state.alerts.length = 10;

    if (!state.eventHistory) state.eventHistory = [];
    state.eventHistory.unshift({
      id: proposal.eventId,
      day: state.day,
      hour: state.hour,
      severity,
      title,
      detail,
      actorIds: [proposal.proposerId],
      focusX: proposal.focusX,
      focusY: proposal.focusY,
    });
    if (state.eventHistory.length > 60) state.eventHistory.length = 60;

    if (!state.eventLog) state.eventLog = [];
    const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
    const mm = String(Math.floor((state.hour % 1) * 60)).padStart(2, '0');
    state.eventLog.unshift(`D${state.day} ${hh}:${mm} — ${title}: ${detail}`);
    if (state.eventLog.length > 24) state.eventLog.length = 24;
  };

  if (choice === 'reinforce') {
    const cost = proposal.reinforceCostSteel;
    if ((state.resources.steel ?? 0) < cost) {
      return `Need ${cost} Steel to reinforce the perimeter.`;
    }
    state.resources.steel -= cost;

    let repairedCount = 0;
    for (let y = 0; y < state.height; y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < state.width; x++) {
        const t = row[x];
        if (!t?.structure || t.structure.hp >= t.structure.maxHp) continue;
        t.structure.hp = t.structure.maxHp;
        if (!t.structure.history) {
          t.structure.history = {
            id: uid('hist'),
            builtDay: state.day,
          };
        }
        if (!t.structure.history.notes) t.structure.history.notes = [];
        t.structure.history.notes.push(`Repaired on Day ${state.day}`);
        repairedCount += 1;
      }
    }
    if (repairedCount > 0) {
      markGridDirty(state);
    }

    if (!state.directorState) {
      state.directorState = {
        directorId: state.directorId ?? 'kestrel',
        tension: 25,
        lastThreatAt: state.gameTime,
        lastGoodAt: state.gameTime,
        raidMemory: {
          lastFailedAtTrap: false,
          lastFailedAtTurret: false,
          raidsCount: state.raidsDefeated,
        },
      };
    }
    if (proposal.edge) {
      state.directorState.raidMemory.lastBlockedEdge = proposal.edge;
    }

    const edgeWord = proposal.edge ? EDGE_NAMES[proposal.edge] : 'colony';
    const msg =
      `Spent ${cost} Steel to reinforce the ${edgeWord} flank` +
      (repairedCount > 0 ? ` and repaired ${repairedCount} damaged structure(s)` : '') +
      `. Raiders will adapt around that edge next time.`;

    state.postRaidProposal = null;
    recordChronicle(`Flank Reinforced (${edgeWord.toUpperCase()})`, msg, 'good');
    sound.play('build');
    return msg;
  }

  // 'triage'
  const medCost = proposal.medicalCostMeds;
  const needsTriage = (p: Pawn) => !recovering(state, p) && (p.hp < p.maxHp || p.bleeding > 0 || p.downed);
  if (!state.pawns.some(p => isCampColonist(p) && !isPawnAway(state, p) && needsTriage(p))) {
    return 'No untreated injuries at camp. Medicine kept.';
  }
  if ((state.resources.medicine ?? 0) < medCost) {
    return `Need ${medCost} Medicine for post-raid triage.`;
  }
  state.resources.medicine -= medCost;

  let treatedCount = 0;
  for (const col of state.pawns) {
    if (!isCampColonist(col) || isPawnAway(state, col)) continue;
    if (needsTriage(col)) {
      col.hp = Math.min(col.maxHp, col.hp + 22);
      col.bleeding = 0;
      col.medicalRecoveryUntil = state.gameTime + 12;
      healPawnLimbs(col, 8, proposal.proposerName);
      if (col.downed && col.hp >= col.maxHp * 0.35) {
        col.downed = false;
        col.job = { type: 'idle', label: 'Stabilized after raid' };
      }
      col.stabilizedWhileDown = col.downed;
      treatedCount += 1;
    }
    addThought(col, 'post_raid_care', 'Colony prioritized care', 8, 240, state.gameTime);
    col.mood = Math.min(100, col.mood + 8);
  }

  const msg = `Spent ${medCost} Medicine on post-raid triage — stabilized ${treatedCount} wounded colonist(s) and boosted morale (+8 Mood: "Colony prioritized care").`;
  state.postRaidProposal = null;
  recordChronicle('Post-Raid Triage Complete', msg, 'good');
  sound.play('good');
  return msg;
}

// ============================================================================
// Living Map Ambient Venue Micro-Particles & Two-Way Colonist Chatter (Wave 10)
// Purely visual / transient: ZERO RNG calls, ZERO gameplay mutation, ZERO save bloat.
// ============================================================================

function hashLivingDeterministic(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function hashLivingUnit(a: number, b: number, c: number): number {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function hasActiveVenueWorker(
  state: GameState,
  tx: number,
  ty: number,
  jobTypes: readonly string[],
  maxDist: number
): boolean {
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction !== 'colony' || p.dead || p.downed || !isAtCamp(p)) continue;
    if (!jobTypes.includes(p.job.type)) continue;
    if (p.job.targetX === tx && p.job.targetY === ty) return true;
    if (Math.hypot(p.x - (tx + 0.5), p.y - (ty + 0.5)) <= maxDist) return true;
  }
  return false;
}

/**
 * Emits subtle, deterministic visual particles for active workshops and social venues
 * (`forge`, `hearth_cafe`, `tavern_bar`, `game_hall`, `mill`) without touching Math.random
 * or simulationRandom so deterministic simulation tests remain bit-for-bit identical.
 */
export function emitAmbientVenueParticles(state: GameState, dt: number): number {
  if (dt <= 0 || state.particles.length >= 75) return 0;
  const prevBucket = Math.floor(Math.max(0, state.gameTime - dt) / 0.85);
  const curBucket = Math.floor(Math.max(0, state.gameTime) / 0.85);
  if (curBucket <= prevBucket) return 0;

  const idx = getColonyIndex(state);
  let emitted = 0;
  const isEvening = state.hour >= 17 || state.hour <= 2;

  const pushParticle = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string
  ) => {
    if (state.particles.length >= 75) return;
    state.particles.push({ x, y, vx, vy, life, maxLife: life, size, color });
    emitted++;
  };

  // 1. Active Forge: warm amber anvil sparks
  const forges = idx.structureTiles.forge;
  if (forges) {
    for (let i = 0; i < forges.length && state.particles.length < 75; i++) {
      const t = forges[i];
      if (!t.structure || t.structure.hp <= 0) continue;
      const working = hasActiveVenueWorker(state, t.x, t.y, ['workshop', 'craft_weapon', 'craft'], 1.9);
      if (!working) continue;
      const u1 = hashLivingUnit(t.x, t.y, curBucket);
      const u2 = hashLivingUnit(t.x + 17, t.y + 31, curBucket);
      pushParticle(
        t.x + 0.36 + u1 * 0.28,
        t.y + 0.42,
        (u2 - 0.5) * 1.15,
        -0.95 - u1 * 0.65,
        0.52,
        1.5 + u2 * 0.9,
        u1 > 0.45 ? '#fbbf24' : '#fb923c'
      );
    }
  }

  // 2. Hearth Cafe: gentle rising warm tea/bread steam wisps
  const cafes = idx.structureTiles.hearth_cafe;
  if (cafes) {
    for (let i = 0; i < cafes.length && state.particles.length < 75; i++) {
      const t = cafes[i];
      if (!t.structure || t.structure.hp <= 0) continue;
      const u1 = hashLivingUnit(t.x + 3, t.y + 7, curBucket);
      const occupied = hasActiveVenueWorker(state, t.x, t.y, ['recreation', 'eat', 'socialize'], 2.6);
      if (!occupied && (curBucket + t.x + t.y) % 2 !== 0) continue;
      pushParticle(
        t.x + 0.35 + u1 * 0.3,
        t.y + 0.48,
        (u1 - 0.5) * 0.18,
        -0.48 - u1 * 0.25,
        0.85,
        2.1 + u1 * 0.9,
        'rgba(254, 243, 199, 0.72)'
      );
    }
  }

  // 3. Frontier Tavern: flickering warm amber lantern & evening cheer motes
  const taverns = idx.structureTiles.tavern_bar;
  if (taverns) {
    for (let i = 0; i < taverns.length && state.particles.length < 75; i++) {
      const t = taverns[i];
      if (!t.structure || t.structure.hp <= 0) continue;
      const unwinding = hasActiveVenueWorker(state, t.x, t.y, ['recreation', 'socialize'], 2.8);
      if (!unwinding && !isEvening) continue;
      if (!unwinding && (curBucket + t.x) % 2 !== 0) continue;
      const u1 = hashLivingUnit(t.x + 11, t.y + 19, curBucket);
      pushParticle(
        t.x + 0.28 + u1 * 0.5,
        t.y + 0.34,
        (u1 - 0.5) * 0.26,
        -0.55 - u1 * 0.35,
        0.72,
        1.7 + u1 * 0.8,
        unwinding ? '#fde047' : '#f59e0b'
      );
    }
  }

  // 4. Game Hall: subtle candlelight shimmer motes
  const gameHalls = idx.structureTiles.game_hall;
  if (gameHalls) {
    for (let i = 0; i < gameHalls.length && state.particles.length < 75; i++) {
      const t = gameHalls[i];
      if (!t.structure || t.structure.hp <= 0) continue;
      const playing = hasActiveVenueWorker(state, t.x, t.y, ['recreation', 'socialize'], 2.6);
      if (!playing && (curBucket + t.y) % 3 !== 0) continue;
      const u1 = hashLivingUnit(t.x + 23, t.y + 29, curBucket);
      pushParticle(
        t.x + 0.52 + (u1 - 0.5) * 0.22,
        t.y + 0.42,
        (u1 - 0.5) * 0.14,
        -0.4 - u1 * 0.2,
        0.7,
        1.4 + u1 * 0.6,
        '#fef08a'
      );
    }
  }

  // 5. Active Mill: soft flour dust puffs while milling
  const mills = idx.structureTiles.mill;
  if (mills) {
    for (let i = 0; i < mills.length && state.particles.length < 75; i++) {
      const t = mills[i];
      if (!t.structure || t.structure.hp <= 0) continue;
      const milling = hasActiveVenueWorker(state, t.x, t.y, ['workshop', 'cook', 'craft'], 1.9);
      if (!milling) continue;
      const u1 = hashLivingUnit(t.x + 41, t.y + 53, curBucket);
      const u2 = hashLivingUnit(t.x + 59, t.y + 67, curBucket);
      pushParticle(
        t.x + 0.35 + u1 * 0.3,
        t.y + 0.44,
        (u2 - 0.5) * 0.42,
        -0.32 - u1 * 0.24,
        0.78,
        2.4 + u2 * 1.1,
        'rgba(248, 243, 233, 0.78)'
      );
    }
  }

  return emitted;
}

export type AmbientChatterContext =
  | 'tavern'
  | 'cafe'
  | 'game_hall'
  | 'stress_vent'
  | 'rivalry'
  | 'bond'
  | 'meal'
  | 'workshop'
  | 'passing';

export interface AmbientChatterResult {
  triggered: boolean;
  reason?: string;
  context?: AmbientChatterContext;
  speakerId?: string;
  listenerId?: string;
  line?: string;
  reply?: string;
}

interface AmbientChatterTracker {
  lastGlobalAt: number;
  pawnCooldownUntil: Map<string, number>;
}

const ambientChatterTrackers = new WeakMap<GameState, AmbientChatterTracker>();
const AMBIENT_CHATTER_GLOBAL_COOLDOWN = 7.5;
const AMBIENT_CHATTER_PAWN_COOLDOWN = 18;
const WORK_CHATTER_JOBS = new Set<string>([
  'workshop',
  'craft',
  'craft_weapon',
  'tailor',
  'cook',
  'research',
  'build',
  'haul',
  'mine',
  'chop',
  'farm',
]);

function firstNameOf(pawn: Pawn): string {
  const raw = (pawn.name || 'Friend').trim();
  const space = raw.indexOf(' ');
  const first = space > 0 ? raw.slice(0, space) : raw;
  return first.slice(0, 11);
}

function hasActiveSpeechBubble(state: GameState, pawn: Pawn): boolean {
  if (pawn.speechBubble && pawn.speechBubble.until > state.gameTime) return true;
  const g = pawn.welcome?.greeting;
  if (g && g.from <= state.gameTime && g.until > state.gameTime) return true;
  return false;
}

function isPawnNearStructure(
  idx: ReturnType<typeof getColonyIndex>,
  pawn: Pawn,
  st: StructureType,
  maxDist: number
): boolean {
  const tiles = idx.structureTiles[st];
  if (!tiles || tiles.length === 0) return false;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!t.structure || t.structure.hp <= 0) continue;
    if (pawn.job.targetX === t.x && pawn.job.targetY === t.y) return true;
    if (Math.hypot(pawn.x - (t.x + 0.5), pawn.y - (t.y + 0.5)) <= maxDist) return true;
  }
  return false;
}

function pickAmbientExchange(
  context: AmbientChatterContext,
  speaker: Pawn,
  listener: Pawn,
  hash: number
): { icon: string; line: string; replyIcon: string; reply: string } {
  const sName = firstNameOf(speaker);
  const lName = firstNameOf(listener);
  switch (context) {
    case 'tavern': {
      const options = [
        { icon: '🍺', line: 'To another day alive!', replyIcon: '🥂', reply: `Cheers, ${sName}!` },
        { icon: '🍺', line: `Pour another, ${lName}!`, replyIcon: '😄', reply: 'Best tavern on Drift-7!' },
        { icon: '🍻', line: 'Warm fire, good company.', replyIcon: '🥂', reply: 'To the frontier!' },
      ];
      return options[hash % options.length];
    }
    case 'cafe': {
      const options = [
        { icon: '☕', line: 'Best bread on Drift-7!', replyIcon: '🥐', reply: 'Save a warm cup for me!' },
        { icon: '☕', line: 'Fresh brew smells great.', replyIcon: '😊', reply: 'Feels like home in here.' },
        { icon: '🫖', line: 'Warm tea hits the spot.', replyIcon: '☕', reply: 'Nothing beats Hearth Cafe.' },
      ];
      return options[hash % options.length];
    }
    case 'game_hall': {
      const options = [
        { icon: '♟️', line: `Your move, ${lName}!`, replyIcon: '😄', reply: 'I see your trap!' },
        { icon: '🎶', line: 'Play that tune again!', replyIcon: '🎵', reply: 'Pull up a stool!' },
        { icon: '♟️', line: 'Rematch tonight?', replyIcon: '✨', reply: `You're on, ${sName}!` },
      ];
      return options[hash % options.length];
    }
    case 'stress_vent': {
      const options = [
        { icon: '😮‍💨', line: 'Need a break at the Tavern...', replyIcon: '🤝', reply: `Hang in there, ${sName}.` },
        { icon: '😮‍💨', line: 'Long shift—shoulders ache.', replyIcon: '☕', reply: 'Take five at the Cafe.' },
        { icon: '😣', line: 'Too much on my plate...', replyIcon: '💛', reply: `I've got your back, ${sName}.` },
      ];
      return options[hash % options.length];
    }
    case 'rivalry': {
      const options = [
        { icon: '😏', line: 'Watch a pro work!', replyIcon: '😤', reply: `Show-off, ${sName}.` },
        { icon: '😏', line: 'Bet I finish first.', replyIcon: '🤨', reply: 'Keep dreaming!' },
        { icon: '😒', line: 'Mind my elbow room.', replyIcon: '😏', reply: 'Try keeping up first.' },
      ];
      return options[hash % options.length];
    }
    case 'bond': {
      const options = [
        { icon: '💛', line: `Glad you're here, ${lName}!`, replyIcon: '🙂', reply: `Right beside you, ${sName}.` },
        { icon: '💛', line: `Good to see you, ${lName}.`, replyIcon: '😊', reply: 'Makes Drift-7 brighter.' },
        { icon: '🤝', line: `Solid team, ${lName}!`, replyIcon: '💛', reply: 'Always have your back.' },
      ];
      return options[hash % options.length];
    }
    case 'meal': {
      const options = [
        { icon: '🍲', line: 'Hot stew hits the spot!', replyIcon: '😊', reply: `Pass the salt, ${sName}.` },
        { icon: '🍲', line: 'Way better than rations!', replyIcon: '😋', reply: 'Chef outdid themselves!' },
      ];
      return options[hash % options.length];
    }
    case 'workshop': {
      const options = [
        { icon: '🔨', line: `Steady hands, ${lName}!`, replyIcon: '⚙️', reply: 'Almost dialed in.' },
        { icon: '⚙️', line: 'Good rhythm in here today.', replyIcon: '🔨', reply: "Camp's coming together!" },
        { icon: '🔧', line: `Pass that wrench, ${lName}?`, replyIcon: '👍', reply: 'Catch! Nice work.' },
      ];
      return options[hash % options.length];
    }
    default: {
      const options = [
        { icon: '👋', line: `Holding up okay, ${lName}?`, replyIcon: '🙂', reply: `Hanging tough, ${sName}!` },
        { icon: '💬', line: 'Quiet day on Drift-7.', replyIcon: '🙂', reply: 'Hope it stays calm.' },
        { icon: '👋', line: `Keep warm, ${lName}.`, replyIcon: '😊', reply: `You too, ${sName}!` },
      ];
      return options[hash % options.length];
    }
  }
}

/**
 * Rate-limited, 100% deterministic two-way ambient colonist chatter for calm non-raid moments.
 * Uses only simulation time and pawn/state hashes (zero Math.random / simulationRandom calls)
 * and mutates ONLY transient `speechBubble` fields (stripped on save -> 0 bytes save overhead).
 */
export function stepAmbientColonistChatter(
  state: GameState,
  dt: number
): AmbientChatterResult {
  if (dt <= 0 || state.gameOver || state.victory) {
    return { triggered: false, reason: 'inactive' };
  }
  if (state.gameTime < 12) {
    return { triggered: false, reason: 'opening_grace' };
  }

  // Strictly suppress ambient banter during active raids / hostile threats
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (
      !p.dead &&
      !p.downed &&
      isAtCamp(p) &&
      (p.faction === 'raider' || p.faction === 'animal') &&
      !isWithdrawingUnderTruce(p)
    ) {
      return { triggered: false, reason: 'raid_active' };
    }
  }

  let tracker = ambientChatterTrackers.get(state);
  if (!tracker || state.gameTime < tracker.lastGlobalAt) {
    tracker = { lastGlobalAt: -999, pawnCooldownUntil: new Map<string, number>() };
    ambientChatterTrackers.set(state, tracker);
  }

  if (state.gameTime < tracker.lastGlobalAt + AMBIENT_CHATTER_GLOBAL_COOLDOWN) {
    return { triggered: false, reason: 'global_cooldown' };
  }

  const eligible: Pawn[] = [];
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (
      p.faction !== 'colony' ||
      p.dead ||
      p.downed ||
      p.drafted ||
      !isAtCamp(p) ||
      p.job.type === 'sleep' ||
      p.job.type === 'social_fight' ||
      p.bleeding > 0.15 ||
      (p.mentalBreakUntil ?? 0) > state.gameTime ||
      hasActiveSpeechBubble(state, p)
    ) {
      continue;
    }
    const cd = tracker.pawnCooldownUntil.get(p.id) ?? -999;
    if (state.gameTime < cd) continue;
    eligible.push(p);
  }

  if (eligible.length < 2) {
    return { triggered: false, reason: 'insufficient_colonists' };
  }

  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  const roomOf = (p: Pawn): number => {
    const tx = Math.max(0, Math.min(w - 1, Math.floor(p.x)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(p.y)));
    return idx.roomGrid[ty * w + tx] ?? 0;
  };

  let bestPair: {
    speaker: Pawn;
    listener: Pawn;
    context: AmbientChatterContext;
    score: number;
  } | null = null;

  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i];
    const roomA = roomOf(a);
    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const roomB = roomOf(b);
      const sameRoom = roomA > 0 && roomA === roomB;
      if (dist > (sameRoom ? 5.2 : 3.6)) continue;

      const relAB = state.relationships?.[a.id]?.[b.id];
      const relBA = state.relationships?.[b.id]?.[a.id];
      const opinion = Math.round(((relAB?.opinion ?? 0) + (relBA?.opinion ?? 0)) / 2);
      const status = relAB?.status ?? relBA?.status ?? 'acquaintance';

      const atTavern =
        isPawnNearStructure(idx, a, 'tavern_bar', 3.4) ||
        isPawnNearStructure(idx, b, 'tavern_bar', 3.4);
      const atCafe =
        isPawnNearStructure(idx, a, 'hearth_cafe', 3.4) ||
        isPawnNearStructure(idx, b, 'hearth_cafe', 3.4);
      const atGameHall =
        isPawnNearStructure(idx, a, 'game_hall', 3.4) ||
        isPawnNearStructure(idx, b, 'game_hall', 3.4);

      const stressA = a.psych?.stress ?? 0;
      const stressB = b.psych?.stress ?? 0;
      const stressedA = stressA >= 85 || a.mood < 42;
      const stressedB = stressB >= 85 || b.mood < 42;
      const isRival = status === 'rival' || opinion <= -18;
      const isBonded =
        status === 'lover' ||
        status === 'spouse' ||
        status === 'friend' ||
        opinion >= 25 ||
        a.owedLifeTo === b.id ||
        b.owedLifeTo === a.id ||
        Boolean(a.familyIds?.includes(b.id));
      const sharingMeal = a.job.type === 'eat' || b.job.type === 'eat';
      const workingTogether =
        WORK_CHATTER_JOBS.has(a.job.type) &&
        WORK_CHATTER_JOBS.has(b.job.type) &&
        (sameRoom || dist <= 3.0);

      let context: AmbientChatterContext = 'passing';
      let score = 20 - dist * 2;
      let speaker = a;
      let listener = b;

      if (atTavern) {
        context = 'tavern';
        score = 95 - dist;
      } else if (atCafe) {
        context = 'cafe';
        score = 92 - dist;
      } else if (atGameHall) {
        context = 'game_hall';
        score = 90 - dist;
      } else if (stressedA || stressedB) {
        context = 'stress_vent';
        score = 84 - dist;
        if (stressedB && (!stressedA || stressB > stressA)) {
          speaker = b;
          listener = a;
        }
      } else if (isRival) {
        context = 'rivalry';
        score = 80 - dist;
      } else if (sharingMeal) {
        context = 'meal';
        score = 76 - dist;
        if (b.job.type === 'eat' && a.job.type !== 'eat') {
          speaker = b;
          listener = a;
        }
      } else if (isBonded) {
        context = 'bond';
        score = 72 - dist;
      } else if (workingTogether) {
        context = 'workshop';
        score = 64 - dist;
      }

      // Deterministic tie-breaker so speaker alternates naturally over time
      const pairHash = hashLivingDeterministic(
        `${state.day}:${Math.floor(state.gameTime / 8)}:${speaker.id}:${listener.id}:${context}`
      );
      if (
        context !== 'stress_vent' &&
        context !== 'meal' &&
        (pairHash & 1) === 1
      ) {
        const tmp = speaker;
        speaker = listener;
        listener = tmp;
      }

      if (!bestPair || score > bestPair.score) {
        bestPair = { speaker, listener, context, score };
      }
    }
  }

  if (!bestPair) {
    return { triggered: false, reason: 'no_nearby_pair' };
  }

  const flavorHash = hashLivingDeterministic(
    `${state.day}:${Math.floor(state.gameTime / 4)}:${bestPair.speaker.id}:${bestPair.listener.id}:${bestPair.context}`
  );
  const exchange = pickAmbientExchange(
    bestPair.context,
    bestPair.speaker,
    bestPair.listener,
    flavorHash
  );

  // Speaker speaks immediately; listener replies 1.45s later for authentic two-way banter!
  bestPair.speaker.speechBubble = {
    from: state.gameTime,
    icon: exchange.icon,
    text: exchange.line,
    until: state.gameTime + 3.6,
  };
  bestPair.listener.speechBubble = {
    from: state.gameTime + 1.45,
    icon: exchange.replyIcon,
    text: exchange.reply,
    until: state.gameTime + 5.05,
  };

  tracker.lastGlobalAt = state.gameTime;
  tracker.pawnCooldownUntil.set(
    bestPair.speaker.id,
    state.gameTime + AMBIENT_CHATTER_PAWN_COOLDOWN
  );
  tracker.pawnCooldownUntil.set(
    bestPair.listener.id,
    state.gameTime + AMBIENT_CHATTER_PAWN_COOLDOWN
  );

  return {
    triggered: true,
    context: bestPair.context,
    speakerId: bestPair.speaker.id,
    listenerId: bestPair.listener.id,
    line: exchange.line,
    reply: exchange.reply,
  };
}

// ============================================================================
// Wave 12: Physical Frontier Inn Guests & Lively Visitor / Trader Map AI
// ============================================================================

const MAX_PHYSICAL_INN_GUESTS = 3;
const VISITOR_CHAT_COOLDOWN_SEC = 28;
const VISITOR_VENUE_BUBBLE_COOLDOWN_SEC = 18;
const VISITOR_BANTER_RADIUS = 3.5;

interface VisitorSocialTracker {
  lastSimTime: number;
  pawnChatCooldownUntil: Map<string, number>;
  pawnVenueBubbleCooldownUntil: Map<string, number>;
}

const visitorSocialTrackers = new WeakMap<GameState, VisitorSocialTracker>();

function getVisitorSocialTracker(state: GameState): VisitorSocialTracker {
  let tracker = visitorSocialTrackers.get(state);
  if (!tracker || state.gameTime < tracker.lastSimTime) {
    tracker = {
      lastSimTime: state.gameTime,
      pawnChatCooldownUntil: new Map<string, number>(),
      pawnVenueBubbleCooldownUntil: new Map<string, number>(),
    };
    visitorSocialTrackers.set(state, tracker);
  }
  tracker.lastSimTime = state.gameTime;
  return tracker;
}

type SocialVenueKind = 'tavern_bar' | 'hearth_cafe' | 'game_hall' | 'table' | 'campfire' | 'camp_center';

function hasBuiltSocialVenues(state: GameState): boolean {
  const counts = getColonyIndex(state).structureCounts;
  return (
    (counts.tavern_bar ?? 0) +
      (counts.hearth_cafe ?? 0) +
      (counts.game_hall ?? 0) +
      (counts.table ?? 0) >
    0
  );
}

function venueJobLabel(kind: SocialVenueKind, pawn: Pawn, arrived: boolean): string {
  const isTrader = pawn.faction === 'trader';
  const isInn = pawn.id.startsWith('inn_');
  switch (kind) {
    case 'tavern_bar':
      return arrived
        ? 'At Frontier Tavern'
        : isTrader
          ? 'Trading at Tavern'
          : 'Visiting Frontier Tavern';
    case 'hearth_cafe':
      return arrived ? 'At Hearth Cafe' : 'Visiting Hearth Cafe';
    case 'game_hall':
      return arrived ? 'At Entertainment Hall' : 'Visiting Game Hall';
    case 'table':
      return arrived ? 'At Dining Hall' : 'Visiting Dining Table';
    case 'campfire':
      return arrived ? 'Warming by Campfire' : 'Heading to Campfire';
    default:
      return isTrader ? 'Trading caravan' : isInn ? 'Frontier Inn guest' : 'Visiting camp';
  }
}

function routeVisitorToSocialVenue(
  state: GameState,
  pawn: Pawn,
  access: PawnFaction
): { moved: boolean; venue: SocialVenueKind } {
  const idx = getColonyIndex(state);
  const candidates: Array<{ tile: Tile; kind: SocialVenueKind }> = [];
  const primaryKinds: readonly ('tavern_bar' | 'hearth_cafe' | 'game_hall')[] = [
    'tavern_bar',
    'hearth_cafe',
    'game_hall',
  ];
  for (const kind of primaryKinds) {
    for (const tile of idx.structureTiles[kind] ?? []) {
      if (tile.structure && tile.structure.hp > 0 && !tile.fire) {
        candidates.push({ tile, kind });
      }
    }
  }
  for (const tile of idx.structureTiles.table ?? []) {
    if (tile.structure && tile.structure.hp > 0 && !tile.fire) {
      candidates.push({ tile, kind: 'table' });
    }
  }

  const px = Math.floor(pawn.x);
  const py = Math.floor(pawn.y);

  if (candidates.length > 0) {
    const startIdx =
      hashLivingDeterministic(
        `vdest:${pawn.id}:${state.day}:${Math.floor(state.gameTime / 7)}`
      ) % candidates.length;
    let alreadyAtVenue: { tile: Tile; kind: SocialVenueKind } | null = null;

    for (let offset = 0; offset < candidates.length; offset++) {
      const entry = candidates[(startIdx + offset) % candidates.length];
      const adjacent =
        Math.abs(px - entry.tile.x) <= 1 && Math.abs(py - entry.tile.y) <= 1;
      if (adjacent) {
        alreadyAtVenue = entry;
        if (candidates.length > 1) continue; // Stroll to a different venue if another exists
        pawn.path = [];
        pawn.job = {
          type: 'idle',
          targetX: entry.tile.x,
          targetY: entry.tile.y,
          label: venueJobLabel(entry.kind, pawn, true),
        };
        return { moved: false, venue: entry.kind };
      }

      const path = findPath(state, pawn.x, pawn.y, entry.tile.x, entry.tile.y, {
        faction: access,
        adjacentOk: true,
      });
      if (path.length > 0) {
        pawn.path = path;
        pawn.job = {
          type: 'move',
          targetX: entry.tile.x,
          targetY: entry.tile.y,
          label: venueJobLabel(entry.kind, pawn, false),
        };
        return { moved: true, venue: entry.kind };
      }
    }

    if (alreadyAtVenue) {
      pawn.path = [];
      pawn.job = {
        type: 'idle',
        targetX: alreadyAtVenue.tile.x,
        targetY: alreadyAtVenue.tile.y,
        label: venueJobLabel(alreadyAtVenue.kind, pawn, true),
      };
      return { moved: false, venue: alreadyAtVenue.kind };
    }
  }

  // Fallback 1: standing campfire hearth
  const campfires = (idx.structureTiles.campfire ?? []).filter(
    (t) => t.structure && t.structure.hp > 0 && !t.fire
  );
  if (campfires.length > 0) {
    const cf = campfires[hashLivingDeterministic(`vcf:${pawn.id}:${state.day}`) % campfires.length];
    if (Math.abs(px - cf.x) <= 1 && Math.abs(py - cf.y) <= 1) {
      pawn.path = [];
      pawn.job = {
        type: 'idle',
        targetX: cf.x,
        targetY: cf.y,
        label: venueJobLabel('campfire', pawn, true),
      };
      return { moved: false, venue: 'campfire' };
    }
    const cfPath = findPath(state, pawn.x, pawn.y, cf.x, cf.y, {
      faction: access,
      adjacentOk: true,
    });
    if (cfPath.length > 0) {
      pawn.path = cfPath;
      pawn.job = {
        type: 'move',
        targetX: cf.x,
        targetY: cf.y,
        label: venueJobLabel('campfire', pawn, false),
      };
      return { moved: true, venue: 'campfire' };
    }
  }

  // Fallback 2: camp center promenade (deterministic offset, no RNG drift)
  const center = getColonyCenter(state);
  const h = hashLivingDeterministic(
    `vctr:${pawn.id}:${state.day}:${Math.floor(state.gameTime / 6)}`
  );
  const ox = ((h % 7) - 3);
  const oy = (((h >>> 4) % 5) - 2);
  const dest = findNearestWalkable(state, center.x + ox, center.y + oy, access);
  const path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: access });
  if (path.length > 0) {
    pawn.path = path;
    pawn.job = {
      type: 'move',
      targetX: Math.floor(dest.x),
      targetY: Math.floor(dest.y),
      label: venueJobLabel('camp_center', pawn, false),
    };
    return { moved: true, venue: 'camp_center' };
  }
  return { moved: false, venue: 'camp_center' };
}

function assignInnGuestNightBed(state: GameState, pawn: Pawn): boolean {
  const idx = getColonyIndex(state);
  const jacket = state.storyPrototypes?.enabled && state.storyPrototypes.bedJacket;
  const allShelteredBeds = (idx.structureTiles.bed ?? []).filter(
    (t) => Boolean(t.structure && t.structure.hp > 0 && !t.fire && isTileEnclosed(state, t.x, t.y))
  );
  if (allShelteredBeds.length === 0) return false;

  const livingColonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && isAtCamp(p)
  );
  const livingColIds = new Set(livingColonists.map((p) => p.id));
  const awakeTiredColonists = livingColonists.filter(
    (p) => !p.downed && p.job.type !== 'sleep' && p.rest < 55
  ).length;

  const freeShelteredBeds = allShelteredBeds.filter((t) => {
    const claimedBy = t.structure?.claimedBy;
    if (claimedBy && livingColIds.has(claimedBy)) return false;
    if (
      jacket &&
      (jacket.stage === 'on_bed' || jacket.stage === 'victim_waiting') &&
      t.x === jacket.bedX &&
      t.y === jacket.bedY
    ) {
      return false;
    }
    const occupied = state.pawns.some(
      (other) =>
        other.id !== pawn.id &&
        (other.faction === 'colony' || other.faction === 'visitor') &&
        isAtCamp(other) &&
        !other.dead &&
        !other.downed &&
        !other.drafted &&
        other.job.type === 'sleep' &&
        other.job.targetX === t.x &&
        other.job.targetY === t.y
    );
    return !occupied;
  });

  if (freeShelteredBeds.length === 0) return false;

  // Never take the last sheltered bed away from tired colonists when camp has no spare bed
  const hasSpareCapacity =
    allShelteredBeds.length > livingColonists.length ||
    freeShelteredBeds.length > awakeTiredColonists;
  if (!hasSpareCapacity) return false;

  freeShelteredBeds.sort((a, b) => {
    const aUnused = a.structure?.history?.firstUserId ? 1 : 0;
    const bUnused = b.structure?.history?.firstUserId ? 1 : 0;
    if (aUnused !== bUnused) return aUnused - bUnused;
    return (
      Math.hypot(a.x + 0.5 - pawn.x, a.y + 0.5 - pawn.y) -
      Math.hypot(b.x + 0.5 - pawn.x, b.y + 0.5 - pawn.y)
    );
  });

  for (const bed of freeShelteredBeds) {
    if (tryRestAt(state, pawn, bed)) {
      if (!hasActiveSpeechBubble(state, pawn)) {
        setSpeechBubble(pawn, '🌙', state.gameTime, 3.6, 'Turning in for the night.');
      }
      return true;
    }
  }
  return false;
}

function maybeEmitVisitorVenueBubble(
  state: GameState,
  pawn: Pawn,
  idx: ReturnType<typeof getColonyIndex>
): void {
  if (hasActiveSpeechBubble(state, pawn)) return;
  const tracker = getVisitorSocialTracker(state);
  const cd = tracker.pawnVenueBubbleCooldownUntil.get(pawn.id) ?? -Infinity;
  if (state.gameTime < cd) return;

  const h = hashLivingDeterministic(
    `vbub:${pawn.id}:${state.day}:${Math.floor(state.gameTime / 6)}`
  );
  let icon = '🧭';
  let text = 'Warm hearth, fair roads.';

  if (isPawnNearStructure(idx, pawn, 'tavern_bar', 2.8)) {
    const lines = ['Best mug on the frontier!', 'Lively tavern tonight!'];
    icon = '🍺';
    text = lines[h % lines.length];
  } else if (isPawnNearStructure(idx, pawn, 'hearth_cafe', 2.8)) {
    const lines = ['Warm hearth, fair roads.', 'Fresh brew smells grand!'];
    icon = '☕';
    text = lines[h % lines.length];
  } else if (isPawnNearStructure(idx, pawn, 'game_hall', 2.8)) {
    const lines = ['Fine music in this hall!', 'Any takers for a game?'];
    icon = '🎲';
    text = lines[h % lines.length];
  } else if (pawn.faction === 'trader') {
    const lines = ['Fresh wares from the caravan!', 'Fair trade on the frontier!'];
    icon = '💰';
    text = lines[h % lines.length];
  } else if (
    isPawnNearStructure(idx, pawn, 'table', 2.8) ||
    isPawnNearStructure(idx, pawn, 'campfire', 3.0)
  ) {
    icon = '☕';
    text = 'Warm hearth, fair roads.';
  } else {
    return;
  }

  setSpeechBubble(pawn, icon, state.gameTime, 3.8, text);
  tracker.pawnVenueBubbleCooldownUntil.set(
    pawn.id,
    state.gameTime + VISITOR_VENUE_BUBBLE_COOLDOWN_SEC
  );
}

function maybeTriggerVisitorColonistBanter(
  state: GameState,
  pawn: Pawn,
  idx: ReturnType<typeof getColonyIndex>
): boolean {
  if (hasActiveSpeechBubble(state, pawn)) return false;
  const tracker = getVisitorSocialTracker(state);
  if (state.gameTime < (tracker.pawnChatCooldownUntil.get(pawn.id) ?? -Infinity)) {
    return false;
  }

  let bestColonist: Pawn | null = null;
  let bestDist = VISITOR_BANTER_RADIUS + 0.001;
  for (let i = 0; i < state.pawns.length; i++) {
    const c = state.pawns[i];
    if (
      c.faction !== 'colony' ||
      c.dead ||
      c.downed ||
      c.drafted ||
      !isAtCamp(c) ||
      c.job.type === 'sleep' ||
      c.job.type === 'social_fight' ||
      c.bleeding > 0.15 ||
      (c.mentalBreakUntil ?? 0) > state.gameTime ||
      hasActiveSpeechBubble(state, c)
    ) {
      continue;
    }
    if (state.gameTime < (tracker.pawnChatCooldownUntil.get(c.id) ?? -Infinity)) {
      continue;
    }
    const dist = Math.hypot(c.x - pawn.x, c.y - pawn.y);
    if (dist <= VISITOR_BANTER_RADIUS && dist < bestDist) {
      bestDist = dist;
      bestColonist = c;
    }
  }

  if (!bestColonist) return false;

  const h = hashLivingDeterministic(
    `vbanter:${pawn.id}:${bestColonist.id}:${state.day}:${Math.floor(state.gameTime / 5)}`
  );
  let vIcon = '🧭';
  let vLine = 'Warm hearth, fair roads.';
  let cIcon = '👋';
  let cReply = 'Welcome to our camp!';

  if (pawn.faction === 'trader') {
    const lines = [
      { vIcon: '💰', vLine: 'Fresh wares from the caravan!', cIcon: '🤝', cReply: 'Good to see your caravan!' },
      { vIcon: '📦', vLine: 'Fair rates for frontier folk.', cIcon: '🙂', cReply: 'Safe roads, merchant!' },
    ];
    ({ vIcon, vLine, cIcon, cReply } = lines[h % lines.length]);
  } else if (isPawnNearStructure(idx, pawn, 'tavern_bar', 3.4)) {
    const lines = [
      { vIcon: '🍺', vLine: 'Best mug on the frontier!', cIcon: '🍻', cReply: 'Cheers, traveler!' },
      { vIcon: '🍺', vLine: 'Heard news from the border roads.', cIcon: '💬', cReply: 'Pull up a stool and tell us!' },
    ];
    ({ vIcon, vLine, cIcon, cReply } = lines[h % lines.length]);
  } else if (isPawnNearStructure(idx, pawn, 'hearth_cafe', 3.4)) {
    const lines = [
      { vIcon: '☕', vLine: 'Warm hearth, fair roads.', cIcon: '😊', cReply: 'Stay warm as long as you like!' },
      { vIcon: '☕', vLine: 'Best brew this side of the ridge.', cIcon: '🙂', cReply: 'Glad you enjoy the cafe!' },
    ];
    ({ vIcon, vLine, cIcon, cReply } = lines[h % lines.length]);
  } else if (isPawnNearStructure(idx, pawn, 'game_hall', 3.4)) {
    const lines = [
      { vIcon: '♟️', vLine: 'Care for a friendly match?', cIcon: '🎲', cReply: 'Deal me in, guest!' },
    ];
    ({ vIcon, vLine, cIcon, cReply } = lines[h % lines.length]);
  } else {
    const lines = [
      { vIcon: '🧭', vLine: 'Fine settlement you built here.', cIcon: '👋', cReply: 'Make yourself at home!' },
      { vIcon: '☕', vLine: 'Warm hearth, fair roads.', cIcon: '🙂', cReply: 'Always glad for company!' },
    ];
    ({ vIcon, vLine, cIcon, cReply } = lines[h % lines.length]);
  }

  setSpeechBubble(pawn, vIcon, state.gameTime, 3.8, vLine);
  setSpeechBubble(bestColonist, cIcon, state.gameTime, 4.2, cReply);
  // Gentle +2 joy on both participants (strictly clamped, zero free resources/items, zero recruitment)
  pawn.joy = Math.min(100, (pawn.joy ?? 70) + 2);
  bestColonist.joy = Math.min(100, (bestColonist.joy ?? 70) + 2);

  tracker.pawnChatCooldownUntil.set(pawn.id, state.gameTime + VISITOR_CHAT_COOLDOWN_SEC);
  tracker.pawnChatCooldownUntil.set(bestColonist.id, state.gameTime + VISITOR_CHAT_COOLDOWN_SEC);
  tracker.pawnVenueBubbleCooldownUntil.set(
    pawn.id,
    state.gameTime + VISITOR_VENUE_BUBBLE_COOLDOWN_SEC
  );
  return true;
}

/**
 * Synchronizes physical map pawns (`faction: 'visitor'`, `id: 'inn_' + guest.id`)
 * with active Frontier Inn guests in `geopoliticsLegacy17.lodgingGuests`.
 * - Capped at max 3 concurrent physical inn pawns to preserve mobile perf & < 120 KB saves.
 * - Departed/non-staying guests have `leavesAt` clamped to `state.gameTime` so they walk off
 *   the map edge naturally and despawn cleanly (pruned once `dead`).
 * - Strictly NEVER auto-recruits inn guests into `faction: 'colony'`.
 */
export function syncPhysicalInnGuests(state: GameState): {
  spawned: number;
  departing: number;
  pruned: number;
  activeInnPawns: number;
} {
  const geo = (state as GameState & { geopoliticsLegacy17?: GeopoliticsLegacy17State })
    .geopoliticsLegacy17;
  const guests: LodgingGuest[] = Array.isArray(geo?.lodgingGuests) ? geo.lodgingGuests : [];

  const stayingGuests = guests.filter((g) => g && g.status === 'staying');
  const stayingPawnIds = new Set(stayingGuests.map((g) => `inn_${g.id}`));

  let departing = 0;
  let pruned = 0;

  // 1. Send departed / non-staying inn pawns back off the map edge and prune dead departed ones
  for (let i = state.pawns.length - 1; i >= 0; i--) {
    const p = state.pawns[i];
    if (!p.id.startsWith('inn_')) continue;
    if (stayingPawnIds.has(p.id)) continue;

    if (p.dead) {
      state.pawns.splice(i, 1);
      pruned += 1;
      continue;
    }

    // Never touch colony pawns (invariant guard; inn_* are always visitor)
    if (p.faction !== 'visitor') continue;
    const prevLeavesAt = p.leavesAt;
    p.leavesAt = Math.min(p.leavesAt ?? state.gameTime, state.gameTime);
    if (p.job.type === 'sleep') {
      p.path = [];
      p.job = { type: 'move', label: 'Leaving map' };
    }
    if (prevLeavesAt === undefined || prevLeavesAt > state.gameTime) {
      departing += 1;
      if (!hasActiveSpeechBubble(state, p)) {
        setSpeechBubble(p, '👋', state.gameTime, 4.0, 'Safe roads ahead!');
      }
    }
  }

  // 2. Count currently living inn pawns on the map (strict cap: MAX_PHYSICAL_INN_GUESTS = 3)
  let activeInnPawns = state.pawns.filter((p) => p.id.startsWith('inn_') && !p.dead).length;
  let spawned = 0;

  if (stayingGuests.length > 0) {
    const center = getColonyCenter(state);
    const edges: readonly CardinalEdge[] = ['N', 'S', 'E', 'W'];

    for (const guest of stayingGuests) {
      const pawnId = `inn_${guest.id}`;
      const remainingDaysRaw =
        (guest as LodgingGuest & { stayDaysRemaining?: number }).stayDaysRemaining ??
        guest.seasonLengthDays - guest.daysStayed;
      const remainingDays = Math.max(1, Number.isFinite(remainingDaysRaw) ? remainingDaysRaw : 1);
      const targetLeavesAt = state.gameTime + remainingDays * SECONDS_PER_DAY;

      const existing = state.pawns.find((p) => p.id === pawnId);
      if (existing) {
        if (!existing.dead && existing.faction === 'visitor') {
          if (existing.leavesAt === undefined || existing.leavesAt < targetLeavesAt) {
            existing.leavesAt = targetLeavesAt;
          }
        }
        continue;
      }

      if (activeInnPawns >= MAX_PHYSICAL_INN_GUESTS) break;

      const preferredEdge =
        edges[hashLivingDeterministic(`inn_edge:${guest.id}:${guest.arrivedWorldDay}`) % edges.length];
      const spot = findReachableEdgeSpawn(state, preferredEdge, center.x, center.y);
      const { pawn } = createProfiledStranger(state, spot.x, spot.y, 'visitor');
      pawn.id = pawnId;
      pawn.name = guest.name;
      pawn.faction = 'visitor';
      pawn.factionId = guest.originFactionId;
      if (guest.skill && guest.skill in pawn.skills) {
        pawn.skills[guest.skill] = Math.max(pawn.skills[guest.skill], guest.skillLevel);
      }
      pawn.leavesAt = targetLeavesAt;
      pawn.idleWaitUntil = 0;

      routeVisitorToSocialVenue(state, pawn, 'colony');
      setSpeechBubble(pawn, '🧭', state.gameTime, 5.0, 'Stopping by the Frontier Inn!');
      state.pawns.push(pawn);
      spawned += 1;
      activeInnPawns += 1;
    }
  }

  return { spawned, departing, pruned, activeInnPawns };
}



