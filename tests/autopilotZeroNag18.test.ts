import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldShowPlanCard } from '../src/components/ColonyPlans';
import {
  boostWorkshopOrder,
  getWorkshopQuota,
  setWorkshopQuota,
  syncWorkshopQuotas,
} from '../src/components/Production';
import {
  boostWeaponOrder,
  getWeaponQuota,
  heirloomBadgeFor,
  setWeaponQuota,
} from '../src/components/WeaponOrders';
import { buildColonySagaSummary } from '../src/components/StoryCardModal';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { newAutonomy, type Goal, type Project } from '../src/game/ai/planTypes';
import { placeBatch, workshop } from '../src/game/ai/workshop';
import { fitsFor, queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { decodeChallengeCode } from '../src/game/challengeCode';
import { markGridDirty } from '../src/game/colonyIndex';
import { canOfferHearthside } from '../src/game/hearthsideShop';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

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

function makeProject(id: string, goal: Goal, status: Project['status'], extra: Partial<Project> = {}): Project {
  return {
    id,
    version: 1,
    goal,
    status,
    proposerId: 'p1',
    ownerId: 'p1',
    reason: goal === 'heater' ? 'Could we warm a sheltered room?' : 'Can we build a dorm for the crew?',
    cost: { wood: 40, steel: 15 },
    target: 40,
    woodLeft: 80,
    sites: [],
    trees: [],
    marked: [],
    total: 4,
    completed: 0,
    createdAt: 10,
    ...extra,
  };
}

function makeCalmColony(): GameState {
  const s = createInitialGameState(
    'Secret Pinehaven',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    420815
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  for (const p of s.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
    p.roles.builder = true;
    p.roles.cook = true;
    p.roles.doctor = true;
  }
  s.day = 12;
  s.gameTime = 600;
  s.resources.wood = 240;
  s.resources.steel = 160;
  s.resources.raw_food = 40;
  s.resources.meal = 20;
  s.resources.medicine = 6;
  s.memorials = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pauseReason = null;
  s.gameOver = false;
  s.victory = false;
  for (const row of s.tiles) {
    for (const t of row) {
      t.fire = 0;
    }
  }
  // Place a working mill, forge, herb_bench, and table for production & weapon tests
  s.tiles[20][20].structure = { type: 'mill', hp: 100, maxHp: 100 };
  s.tiles[20][22].structure = { type: 'forge', hp: 100, maxHp: 100 };
  s.tiles[20][24].structure = { type: 'herb_bench', hp: 100, maxHp: 100 };
  s.tiles[20][26].structure = { type: 'table', hp: 100, maxHp: 100 };
  markGridDirty(s);
  return s;
}

export function runAutopilotZeroNag18Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`autopilotZeroNag18 failed: ${label}`);
    assertions++;
  };

  // ---------------------------------------------------------------------------
  // 1. Zero-Nag Autopilot PlanCard Contract (photo-2.jpg bug fix)
  // ---------------------------------------------------------------------------
  {
    const s = makeCalmColony();
    s.autonomy = newAutonomy('ask');
    s.autonomy.projects = [
      makeProject('proj-heater-blocked', 'heater', 'blocked', {
        blocked: 'Clear one tile inside a sheltered room.',
      }),
    ];

    // Manual mode: blocked heater proposal STILL surfaces PlanCard cleanly
    check(shouldShowPlanCard(s) === true, 'Manual mode shows PlanCard for blocked heater project');

    // Autopilot ON: delegated/blocked heater micro-request MUST NOT pop up PlanCard
    check(activateAutopilot(s) === true, 'activateAutopilot enables delegated session');
    check(
      shouldShowPlanCard(s) === false,
      'Autopilot suppresses blocked heater PlanCard popup when policy is delegated'
    );

    // Autopilot ON: routine delegated dorm proposal MUST NOT pop up PlanCard
    s.autonomy.projects = [makeProject('proj-dorm-prop', 'dorm', 'proposed')];
    check(
      shouldShowPlanCard(s) === false,
      'Autopilot suppresses delegated dorm proposal PlanCard popup'
    );

    // Autopilot ON: active building/gathering delegated projects MUST NOT pop up PlanCard
    s.autonomy.projects = [makeProject('proj-dorm-build', 'dorm', 'building')];
    check(
      shouldShowPlanCard(s) === false,
      'Autopilot suppresses delegated building PlanCard popup'
    );

    // Autopilot ON + explicit 'manual' override: still does NOT auto-popup
    s.autonomy.policy.overrides.dorm = 'manual';
    s.autonomy.projects = [makeProject('proj-dorm-manual', 'dorm', 'proposed')];
    check(
      shouldShowPlanCard(s) === false,
      'Autopilot does not pop up PlanCard when goal override is manual'
    );

    // Autopilot ON + explicit 'ask' override: PlanCard DOES auto-show!
    s.autonomy.policy.overrides.dorm = 'ask';
    s.autonomy.projects = [makeProject('proj-dorm-ask', 'dorm', 'proposed')];
    check(
      shouldShowPlanCard(s) === true,
      'Autopilot shows PlanCard when focus project policy override is explicitly Ask Me'
    );

    // Autopilot ON + explicit 'ask' override on blocked heater: DOES show when user requested Ask Me
    s.autonomy.policy.overrides.heater = 'ask';
    s.autonomy.projects = [
      makeProject('proj-heater-ask', 'heater', 'blocked', {
        blocked: 'Clear one tile inside a sheltered room.',
      }),
    ];
    check(
      shouldShowPlanCard(s) === true,
      'Autopilot shows PlanCard for blocked heater ONLY when heater override is explicitly Ask Me'
    );

    // Hands-free without autopilot flag also enforces zero-nag for delegated goals
    stopAutopilot(s);
    delete s.autonomy.policy.overrides.heater;
    delete s.autonomy.policy.overrides.dorm;
    check(startHandsFree(s) === true, 'startHandsFree enables delegated session');
    s.autonomy.projects = [
      makeProject('proj-heater-hf', 'heater', 'blocked', {
        blocked: 'Clear one tile inside a sheltered room.',
      }),
    ];
    check(
      shouldShowPlanCard(s) === false,
      'Hands-free suppresses delegated blocked heater PlanCard popup'
    );
    endHandsFree(s);

    // Back in manual mode: full PlanCard behavior restored
    check(
      shouldShowPlanCard(s) === true,
      'Ending hands-free/autopilot restores full manual PlanCard behavior'
    );
  }

  // ---------------------------------------------------------------------------
  // 2. DF/Clanfolk Auto-Supply "Do Until X" & 1-Tap `!` Priority Boost (Production)
  // ---------------------------------------------------------------------------
  {
    const s = makeCalmColony();
    check(getWorkshopQuota(s, 'flour') === 0, 'Workshop flour quota defaults to 0 (Off)');

    // Raising quota above current flour (0) auto-queues a flour batch
    const q1 = setWorkshopQuota(s, 'flour', 6);
    check(q1.target === 6 && q1.queued === true, 'Setting flour Do Until 6 auto-queues Grind grain');
    check(getWorkshopQuota(s, 'flour') === 6, 'Persisted flour quota reads back as 6');
    check(workshop(s).orders.length === 1 && workshop(s).orders[0].product === 'flour', 'Flour batch is in valid workshop queue');

    // Syncing when flour batch is already queued does not duplicate orders
    check(syncWorkshopQuotas(s, 'mill') === 0, 'syncWorkshopQuotas does not double-queue an already queued product');

    // Queue a second product (tools) and 1-tap `!` boost it to priority #1
    check(placeBatch(s, 'tools') === true, 'Second workshop order (Carpenter tools) queued');
    const beforeBoost = workshop(s).orders;
    check(beforeBoost.length === 2 && beforeBoost[1].product === 'tools', 'Tools starts at queue slot #2');
    // Assign a worker to slot #1 to verify batch ID remapping stays intact
    s.pawns[0].job = { type: 'workshop', batch: beforeBoost[0].id, label: 'Grind grain' };
    const boostRes = boostWorkshopOrder(s, beforeBoost[1].id);
    check(boostRes.ok && boostRes.movedToFront, '1-tap ! Priority Boost moves tools to slot #1');

    const afterBoost = workshop(s).orders;
    check(afterBoost.length === 2, 'workshop(s) validates boosted queue with strictly ascending IDs');
    check(afterBoost[0].product === 'tools', 'Boosted order is now slot #1');
    check(afterBoost[1].product === 'flour', 'Displaced order remains cleanly in slot #2');
    check(
      s.pawns[0].job.type === 'workshop' && s.pawns[0].job.batch === afterBoost[1].id,
      'Active worker batch reference remaps cleanly after ! boost'
    );
    check(
      s.productionAutoSupply?.boostedOrderId === afterBoost[0].id,
      'Boosted workshop order ID is tracked for active badge rendering'
    );

    // Toggling `!` on slot #1 clears boost cleanly
    const toggleOff = boostWorkshopOrder(s, afterBoost[0].id);
    check(toggleOff.ok && toggleOff.boostedId === undefined, 'Second tap on slot #1 clears priority boost');
  }

  // ---------------------------------------------------------------------------
  // 3. Weapon Auto-Supply "Do Until X", 1-Tap `!` Boost & Maker's Mark Badges
  // ---------------------------------------------------------------------------
  {
    const s = makeCalmColony();
    s.weaponStash = { knife: 1 };
    check(getWeaponQuota(s, 'knife') === 0, 'Weapon quota defaults to 0 (Off)');

    const wq = setWeaponQuota(s, 'knife', 3, true);
    check(wq.target === 3 && wq.queued === 2, 'Weapon Do Until 3 with 1 stored queues exactly 2 missing knives');
    check(weaponQueue(s).length === 2, 'weaponQueue(s) holds the 2 auto-queued orders');

    // Queue a bow as slot #3 and boost it to slot #1
    check(queueWeapon(s, 'bow', true) === true, 'Bow queued in slot #3');
    const qBefore = weaponQueue(s);
    check(qBefore.length === 3 && qBefore[2].weapon === 'bow', 'Bow is initially in slot #3');

    // Add a valid fitted weapon provenance mark to prove serial advancement preserves fitsFor
    s.weaponOrders!.fits = [
      { id: 1, weapon: 'knife', maker: s.pawns[0].name, points: 6 },
    ];
    check(fitsFor(s, 'knife').length === 1, 'Maker mark exists before boost');

    const wBoost = boostWeaponOrder(s, qBefore[2].id);
    check(wBoost.ok && wBoost.movedToFront, '1-tap ! Priority Boost moves bow to weapon slot #1');
    const qAfter = weaponQueue(s);
    check(qAfter.length === 3 && qAfter[0].weapon === 'bow', 'weaponQueue(s) stays valid with boosted bow at #1');
    check(fitsFor(s, 'knife').length === 1, 'Existing Maker Mark provenance remains valid after boost');

    // Verify Heirloom / Maker's Mark badge tiers
    const masterwork = heirloomBadgeFor(6);
    const fine = heirloomBadgeFor(4);
    const handFit = heirloomBadgeFor(2);
    check(
      masterwork.tier === 'Masterwork' && masterwork.seal === 'Heirloom Seal',
      'Points 6 maps to Masterwork · Heirloom Seal badge'
    );
    check(
      fine.tier === 'Fine' && fine.seal === "Maker's Mark",
      'Points 4 maps to Fine · Maker\'s Mark badge'
    );
    check(
      handFit.tier === 'Hand-Fit' && handFit.seal === "Maker's Mark",
      'Points 2 maps to Hand-Fit · Maker\'s Mark badge'
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Auto-Chronicle Colony Saga Card & Privacy-Safe Challenge Code
  // ---------------------------------------------------------------------------
  {
    const s = makeCalmColony();
    const hero = s.pawns[0];
    s.eventHistory = [
      {
        id: 'ev-1',
        day: 1,
        hour: 9,
        title: 'Landing at Pinehaven',
        detail: `${hero.name} lit the first camp lantern in Secret Pinehaven.`,
        severity: 'good',
      },
      {
        id: 'ev-2',
        day: 6,
        hour: 15,
        title: 'Raider Skirmish Repelled',
        detail: `${hero.name} held the timber gate against frontier raiders.`,
        severity: 'danger',
      },
      {
        id: 'ev-3',
        day: 11,
        hour: 18,
        title: 'Masterwork Blade Forged',
        detail: `${hero.name} stamped a Masterwork blade at the hearth forge.`,
        severity: 'good',
      },
    ];
    s.weaponOrders = {
      serial: 2,
      items: [],
      fits: [{ id: 1, weapon: 'knife', maker: hero.name, points: 6 }],
    };

    const publicSaga = buildColonySagaSummary(s, false);
    check(publicSaga.colonyLabel === 'Secret Pinehaven', 'Saga summary shows colony name when Hide Names is off');
    check(publicSaga.highlights.length >= 3 && publicSaga.highlights.length <= 6, 'Saga summary includes real chronicle highlights');
    check(
      publicSaga.highlights.every((h, i, arr) => i === 0 || h.day >= arr[i - 1].day),
      'Saga highlights are ordered chronologically'
    );
    check(publicSaga.heirloomCount === 1, 'Saga summary tracks real maker-marked weapons count');

    const decoded = decodeChallengeCode(publicSaga.challengeCode);
    check(decoded.ok === true && decoded.config?.seed === 420815, 'Saga Challenge Code is valid and decodes exact run seed');
    check(
      !publicSaga.challengeCode.includes('Pinehaven') &&
        !publicSaga.challengeCode.includes(hero.name) &&
        !(s.colonyId && publicSaga.challengeCode.includes(s.colonyId)),
      'Challenge Code leaks zero colony names, colonist names, or save IDs'
    );
    check(
      publicSaga.shareText.includes(publicSaga.challengeCode),
      'Saga shareText stamps the shareable Challenge Code'
    );

    // Privacy redaction mode: zero colony/character names leaked in Saga Card or shareText
    const anonSaga = buildColonySagaSummary(s, true);
    check(anonSaga.colonyLabel === 'Outpost', 'Anonymized Saga Card redacts colony name to Outpost');
    check(
      !anonSaga.shareText.includes('Secret Pinehaven') && !anonSaga.shareText.includes(hero.name),
      'Anonymized Saga shareText leaks zero colony or colonist names'
    );
    check(
      anonSaga.shareText.includes(anonSaga.challengeCode),
      'Anonymized Saga shareText still includes valid Challenge Code'
    );
  }

  // ---------------------------------------------------------------------------
  // 5. Hearthside Ethical Guard + Static Contracts (100% English, >=44px, RF-049/051/154)
  // ---------------------------------------------------------------------------
  {
    const calm = makeCalmColony();
    check(canOfferHearthside(calm).allowed === true, 'Calm colony allows discreet Hearthside preview entry');

    const injured = makeCalmColony();
    injured.pawns[0].hp = Math.floor(injured.pawns[0].maxHp * 0.5);
    check(
      canOfferHearthside(injured).allowed === false,
      'Injured colonist blocks Hearthside preview entry'
    );

    const fireColony = makeCalmColony();
    fireColony.tiles[15][15].fire = 2;
    check(
      canOfferHearthside(fireColony).allowed === false,
      'Active fire blocks Hearthside preview entry'
    );

    const root = resolveProjectRoot();
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    const plansSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ColonyPlans.tsx'), 'utf8');
    const prodSrc = fs.readFileSync(path.join(root, 'src', 'components', 'Production.tsx'), 'utf8');
    const weaponSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WeaponOrders.tsx'), 'utf8');
    const storySrc = fs.readFileSync(path.join(root, 'src', 'components', 'StoryCardModal.tsx'), 'utf8');

    // Zero-nag wiring in App.tsx & ColonyPlans.tsx
    check(
      appSrc.includes('shouldShowPlanCard(state, delegatedSession)') &&
        appSrc.includes("goalPolicy === 'ask'"),
      'App.tsx wires delegatedSession into shouldShowPlanCard and only auto-shows Ask Me plans'
    );
    check(
      plansSrc.includes("goalPolicy === 'ask'") && plansSrc.includes('!shouldShowPlanCard(state)'),
      'ColonyPlans.tsx enforces Ask Me-only auto-popup during Autopilot'
    );

    // Hearthside lazy-load & ethical guard gating in App.tsx (RF-051)
    check(
      /const\s+HearthsidePreviewModal\s*=\s*lazy\([\s\S]*?import\('\.\/components\/HearthsidePreviewModal'\)/.test(
        appSrc
      ),
      'RF-051: App.tsx lazy-loads HearthsidePreviewModal'
    );
    check(
      !/^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/components\/HearthsidePreviewModal['"]/m.test(appSrc),
      'RF-051: App.tsx has no static value import of HearthsidePreviewModal'
    );
    check(
      appSrc.includes('canOfferHearthside(state).allowed') &&
        appSrc.includes('data-testid="settings-hearthside-btn"') &&
        appSrc.includes('data-testid="more-hearthside-btn"'),
      'App.tsx gates discreet Hearthside triggers strictly behind canOfferHearthside(state).allowed'
    );

    // Preserve RF-049 & RF-154 contracts in App.tsx
    check(
      appSrc.includes('lockedPreview') && appSrc.includes('Requires '),
      'RF-049: App.tsx preserves locked build item guard and tech info'
    );
    check(
      appSrc.includes('document.hidden') && appSrc.includes('0.08'),
      'RF-154: App.tsx preserves RAF delta clamp and hidden-tab suspension'
    );

    // Verify RF-051 entry bundle cap <= 285 kB if dist/assets exists
    const distAssetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(distAssetsDir)) {
      const indexChunk = fs
        .readdirSync(distAssetsDir)
        .find((f) => /^index-[^.]+\.js$/.test(f));
      if (indexChunk) {
        const kb = fs.statSync(path.join(distAssetsDir, indexChunk)).size / 1024;
        check(
          kb <= 285,
          `RF-051: entry bundle ${indexChunk} (${kb.toFixed(1)} kB) stays <= 285 kB budget`
        );
      }
    }

    // 100% English UI guard across all 5 owned files
    const forbiddenNonEnglishUi =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    const auditedSources: Array<[string, string]> = [
      ['src/App.tsx', appSrc],
      ['src/components/ColonyPlans.tsx', plansSrc],
      ['src/components/Production.tsx', prodSrc],
      ['src/components/WeaponOrders.tsx', weaponSrc],
      ['src/components/StoryCardModal.tsx', storySrc],
    ];
    for (const [file, src] of auditedSources) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglishUi.test(stripped), `100% English UI check passes for ${file}`);
    }

    // >= 44px touch target audit across modified UI components
    const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;
    for (const [file, src] of auditedSources) {
      const count = (src.match(touchTargetRegex) ?? []).length;
      check(count >= 4, `${file} enforces >=44px mobile touch targets (found ${count})`);
    }
    check(
      prodSrc.includes('Auto-Supply · Do Until X') && prodSrc.includes('Priority boost'),
      'Production.tsx exposes Do Until X Auto-Supply and 1-tap ! Priority Boost controls'
    );
    check(
      weaponSrc.includes('Auto-Supply · Do Until X') &&
        weaponSrc.includes('Heirloom Quality') &&
        weaponSrc.includes('Priority boost'),
      'WeaponOrders.tsx exposes Do Until X Auto-Supply, ! Boost, and Maker\'s Mark / Heirloom Quality display'
    );
    check(
      storySrc.includes('Colony Saga Card') && storySrc.includes('encodeStateChallengeCode'),
      'StoryCardModal.tsx exposes Colony Saga Card view and privacy-safe Challenge Code export'
    );
  }

  return {
    assertions,
    detail:
      'Zero-nag Autopilot PlanCard (Ask Me only), Production & Weapon Auto-Supply Do Until X + ! Boost + Maker Mark badges, Colony Saga Card + Challenge Code, lazy Hearthside ethical guard, RF-049/051/154 & >=44px English UI',
  };
}

export const runAllTests = runAutopilotZeroNag18Tests;
