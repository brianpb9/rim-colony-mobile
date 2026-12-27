import { foremanReport, type ForemanRow } from '../game/ai/jobForeman';
import { powerPlanStatus, type PowerPlanStage } from '../game/ai/powerPlan';
import { explainColonistDecision, measureColonyIdleReport } from '../game/ai/utility';
import { useState } from 'react';
import type { GameState, Pawn } from '../game/types';
import { industryPaused, industryStatus, setIndustryPaused } from '../game/autoIndustry';
import { deliveryStatus, storageSummary } from '../game/ai/stockDelivery';
import { isAtCamp } from '../game/character/journey';

export interface ForemanRowSummary {
  title: string;
  chosenTask: string;
  workerId?: string;
  workerLabel: string;
  status: ForemanRow['status'];
  statusLabel: string;
  progressPct: number;
  reason: string;
  blockerReason: string | null;
  backupWorker: string | null;
  backupLabel: string | null;
  nextReviewAt: number;
  nextReviewLabel: string;
  x?: number;
  y?: number;
  locationLabel: string | null;
}

export interface ColonyIdleFlagRow {
  pawnId: string;
  name: string;
  reason: string;
  safeJobCount: number;
  nextReviewLabel: string;
}

export interface ColonyIdleSummary {
  headline: string;
  tone: 'ok' | 'warn';
  colonistCount: number;
  healthyIdleWithWorkCount: number;
  flaggedCount: number;
  totalAvoidableIdleSec: number;
  flaggedRows: ColonyIdleFlagRow[];
}

export interface PowerGridSummary {
  stage: PowerPlanStage;
  stageLabel: string;
  tone: 'ok' | 'warn' | 'muted';
  powered: boolean;
  hasBenefit: boolean;
  metricsLine: string;
  benefitLine: string;
  blocker: string | null;
  recovery: string | null;
}

export interface WarehouseStorageSummary {
  headline: string;
  detailLine: string;
  badge: string;
  tone: 'ok' | 'warn';
  tiles: number;
  warehouseTiles: number;
  shelfTiles: number;
  usedSlots: number;
  totalCapacity: number;
  freeSlots: number;
  full: boolean;
}

export interface ColonistExplainSummary {
  currentTaskLabel: string;
  currentReason: string;
  blocker: string | null;
  backupWorkerName: string | null;
  backupLabel: string | null;
  nextReviewAt: number;
  nextReviewLabel: string;
  previousDecision: string | null;
  alternatives: string[];
  avoidableIdleNote: string | null;
  isInterrupted: boolean;
}

const FOREMAN_STATUS_LABELS: Record<ForemanRow['status'], string> = {
  working: 'Working',
  ready: 'Ready',
  waiting: 'Waiting',
};

const POWER_STAGE_LABELS: Record<PowerPlanStage, string> = {
  locked: 'Locked',
  need_solar: 'Needs Solar',
  need_battery: 'Needs Battery',
  outage: 'Grid Outage',
  online_no_consumer: 'Online · Idle',
  online: 'Online',
};

export function formatReviewEta(gameTime: number, nextReviewAt: number): string {
  if (!Number.isFinite(nextReviewAt)) return 'Scheduled';
  const delta = Math.max(0, nextReviewAt - gameTime);
  if (delta <= 0.05) return 'Now';
  if (delta < 2) return `in ${delta.toFixed(1)}s`;
  if (delta < 60) return `in ${Math.round(delta)}s`;
  const mins = Math.floor(delta / 60);
  const secs = Math.round(delta % 60);
  return secs > 0 ? `in ${mins}m ${secs}s` : `in ${mins}m`;
}

export function summarizeForemanRow(state: GameState, row: ForemanRow): ForemanRowSummary {
  const progressPct = Math.max(0, Math.min(100, Math.floor(row.progress * 100)));
  const blockerReason = row.blockerReason?.trim() ? row.blockerReason.trim() : null;
  const backupWorker = row.backupWorker?.trim() ? row.backupWorker.trim() : null;
  const backupLabel = backupWorker
    ? row.backupReason
      ? `${backupWorker} · ${row.backupReason}`
      : row.backupSkill != null
        ? `${backupWorker} (Skill ${row.backupSkill})`
        : backupWorker
    : null;
  const locationLabel = row.x != null && row.y != null ? `(${row.x}, ${row.y})` : null;
  return {
    title: row.title,
    chosenTask: row.chosenTask,
    workerId: row.workerId,
    workerLabel: row.worker || 'Unassigned',
    status: row.status,
    statusLabel: FOREMAN_STATUS_LABELS[row.status],
    progressPct,
    reason: row.reason,
    blockerReason,
    backupWorker,
    backupLabel,
    nextReviewAt: row.nextReviewAt,
    nextReviewLabel: formatReviewEta(state.gameTime, row.nextReviewAt),
    x: row.x,
    y: row.y,
    locationLabel,
  };
}

export function summarizeColonyIdle(state: GameState): ColonyIdleSummary {
  const report = measureColonyIdleReport(state);
  const colonistCount = report.colonists.length;
  const flaggedCount = report.flaggedColonistIds.length;
  const healthyIdleWithWorkCount = report.healthyIdleWithWorkCount;

  let headline: string;
  let tone: 'ok' | 'warn' = 'ok';
  if (colonistCount === 0) {
    headline = 'No colonists currently at camp';
  } else if (healthyIdleWithWorkCount > 0) {
    tone = 'warn';
    const noun = healthyIdleWithWorkCount === 1 ? 'healthy colonist' : 'healthy colonists';
    headline = `${healthyIdleWithWorkCount} ${noun} idle with safe work`;
  } else if (flaggedCount > 0) {
    tone = 'warn';
    const noun = flaggedCount === 1 ? 'colonist' : 'colonists';
    headline = `${flaggedCount} ${noun} flagged (${report.totalAvoidableIdleSec.toFixed(1)}s avoidable)`;
  } else {
    headline = `All ${colonistCount} ${colonistCount === 1 ? 'colonist' : 'colonists'} active or resting`;
  }

  const flaggedRows = report.colonists
    .filter((c) => c.avoidableIdleFlagged || (c.healthy && c.currentBucket === 'idle' && c.availableSafeJobCount > 0))
    .slice(0, 4)
    .map((c) => ({
      pawnId: c.pawnId,
      name: c.name,
      reason: c.blockerReason,
      safeJobCount: c.availableSafeJobCount,
      nextReviewLabel: formatReviewEta(state.gameTime, c.nextReviewAt),
    }));

  return {
    headline,
    tone,
    colonistCount,
    healthyIdleWithWorkCount,
    flaggedCount,
    totalAvoidableIdleSec: report.totalAvoidableIdleSec,
    flaggedRows,
  };
}

export function summarizePowerGrid(state: GameState): PowerGridSummary {
  const report = powerPlanStatus(state);
  const stageLabel = POWER_STAGE_LABELS[report.stage];
  const tone: PowerGridSummary['tone'] =
    report.stage === 'online'
      ? 'ok'
      : report.stage === 'locked'
        ? 'muted'
        : 'warn';
  const metricsLine = `${Math.round(report.generatedW)}W gen · ${Math.round(report.demandW)}W load · ${Math.round(report.storedWh)}/${Math.round(report.maxWh)} Wh`;
  const unitNoun = report.consumers.total === 1 ? 'unit' : 'units';
  const benefitLine = report.hasBenefit
    ? `Powering ${report.consumers.total} active ${unitNoun}`
    : report.powered && report.consumers.total === 0
      ? 'Grid ready · add a powered unit'
      : 'No active grid benefit yet';

  return {
    stage: report.stage,
    stageLabel,
    tone,
    powered: report.powered,
    hasBenefit: report.hasBenefit,
    metricsLine,
    benefitLine,
    blocker: report.blocker ?? null,
    recovery: report.recovery ?? null,
  };
}

export function summarizeWarehouseStorage(state: GameState): WarehouseStorageSummary {
  const summary = storageSummary(state);
  if (summary.tiles === 0) {
    return {
      headline: 'No stockpile or shelves active',
      detailLine: 'Mark a Stockpile Zone or build shelves',
      badge: 'None',
      tone: 'warn',
      ...summary,
    };
  }
  const headline = `${summary.usedSlots}/${summary.totalCapacity} slots used (${summary.freeSlots} free)`;
  const parts: string[] = [];
  if (summary.warehouseTiles > 0) {
    parts.push(`${summary.warehouseTiles} indoor`);
  }
  if (summary.shelfTiles > 0) {
    parts.push(`${summary.shelfTiles} ${summary.shelfTiles === 1 ? 'shelf' : 'shelves'}`);
  }
  if (parts.length === 0) {
    parts.push(`${summary.tiles} outdoor ${summary.tiles === 1 ? 'tile' : 'tiles'}`);
  }
  return {
    headline,
    detailLine: parts.join(' · '),
    badge: summary.full ? 'Full' : `${summary.freeSlots} free`,
    tone: summary.full ? 'warn' : 'ok',
    ...summary,
  };
}

/**
 * RF-077 & RF-211: Pure selector wrapping explainColonistDecision(state, pawn)
 * that strictly separates live current task, active blocker, backup worker,
 * and next review time from any stale previous decision trace.
 */
export function summarizeColonistExplainability(
  state: GameState,
  pawn: Pawn,
  projectBlocked?: string
): ColonistExplainSummary {
  const report = explainColonistDecision(state, pawn);
  const isInterrupted = pawn.downed || pawn.drafted || pawn.mentalBreakUntil > state.gameTime;
  const isLiveTaskMatch =
    !isInterrupted &&
    pawn.job.type !== 'idle' &&
    report.chosenTask != null &&
    report.chosenTask.jobType === pawn.job.type;

  const currentTaskLabel = pawn.downed
    ? 'Downed (needs rescue)'
    : pawn.drafted
      ? 'Drafted (manual hold)'
      : pawn.mentalBreakUntil > state.gameTime
        ? 'Mental break'
        : pawn.job.type === 'idle'
          ? 'Idle'
          : pawn.job.label || pawn.job.type;

  const currentReason = isLiveTaskMatch && report.chosenTask
    ? report.chosenTask.reason
    : isInterrupted || pawn.job.type === 'idle'
      ? report.blockerReason ?? 'Waiting for next review'
      : 'Following current orders';

  const previousDecision =
    report.chosenTask && !isLiveTaskMatch
      ? `${report.chosenTask.label} — ${report.chosenTask.reason}`
      : null;

  const blocker = report.blockerReason ?? projectBlocked ?? null;

  const backupWorkerName = report.backupWorker?.name ?? null;
  const backupLabel = report.backupWorker
    ? `${report.backupWorker.name} · ${report.backupWorker.reason}`
    : null;

  const alternatives = report.alternatives
    .slice(0, 2)
    .map((alt) => `${alt.label} (${Math.round(alt.score)})`);

  const avoidableIdleNote =
    report.consecutiveMissedEvalCount >= 2 || report.avoidableIdleSec > 0
      ? `${report.avoidableIdleSec.toFixed(1)}s avoidable idle`
      : null;

  return {
    currentTaskLabel,
    currentReason,
    blocker,
    backupWorkerName,
    backupLabel,
    nextReviewAt: report.nextReviewAt,
    nextReviewLabel: formatReviewEta(state.gameTime, report.nextReviewAt),
    previousDecision,
    alternatives,
    avoidableIdleNote,
    isInterrupted,
  };
}

export function WorkshopReport({ s, save }: { s: GameState; save: () => void }) {
  const active = s.autopilot?.enabled;
  const paused = industryPaused(s);
  const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const [open, toggle] = useState(false);
  const cargo = open ? deliveryStatus(s) : [];
  const orders = open ? foremanReport(s).map((row) => summarizeForemanRow(s, row)) : [];
  const idleSummary = open ? summarizeColonyIdle(s) : null;
  const powerSummary = open ? summarizePowerGrid(s) : null;
  const storage = open ? summarizeWarehouseStorage(s) : null;

  return (
    <details
      onToggle={(e) => toggle(e.currentTarget.open)}
      className="rounded-xl border border-[#556970] bg-[#17272c] px-3 text-sm"
      data-testid="workshop-report"
    >
      <summary className="min-h-11 py-3 text-[#ffd18d] font-bold cursor-pointer">
        Team &amp; deliveries · {s.stockDelivery?.items?.length || 0} pending
      </summary>
      <div className="pb-3 space-y-2.5">
        <p className="text-[#b0e3d4]">{industryStatus(s)}</p>
        {active && (
          <button
            type="button"
            className="rim-btn-steel min-h-11 px-3 rounded-xl w-full"
            onClick={() => {
              setIndustryPaused(s, !paused);
              save();
            }}
          >
            {paused ? 'Resume workshop' : 'Pause workshop'} automation
          </button>
        )}
        <p className="text-[#bec9cd] text-xs leading-snug">
          Autopilot can build a sewing table and make work gear when supplies and conditions allow. Manual orders stay in your hands.
        </p>

        {/* Wave 1 Explainability: Idle Watch, Power Grid & Warehouse Storage */}
        {idleSummary && powerSummary && storage && (
          <div className="space-y-1.5" data-testid="workshop-ops-summary">
            <div className="rounded-lg bg-black/25 p-2 leading-snug break-words" data-testid="workshop-idle-summary">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[#ffd18d] text-xs uppercase tracking-wide">Idle Watch</b>
                <span className={`text-xs font-semibold ${idleSummary.tone === 'warn' ? 'text-[#ffcb75]' : 'text-[#86d9a8]'}`}>
                  {idleSummary.tone === 'warn' ? 'Attention' : 'Healthy'}
                </span>
              </div>
              <p className="text-xs text-[#f1ede2] mt-0.5">{idleSummary.headline}</p>
              {idleSummary.flaggedRows.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs text-[#ffcb75]">
                  {idleSummary.flaggedRows.map((row) => (
                    <li key={row.pawnId}>
                      <b>{row.name}</b>: {row.reason} · Next {row.nextReviewLabel}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg bg-black/25 p-2 leading-snug break-words" data-testid="workshop-power-summary">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[#ffd18d] text-xs uppercase tracking-wide">Power Grid</b>
                <span
                  className={`text-xs font-semibold ${
                    powerSummary.tone === 'ok'
                      ? 'text-[#86d9a8]'
                      : powerSummary.tone === 'warn'
                        ? 'text-[#ffcb75]'
                        : 'text-[#bec9cd]'
                  }`}
                >
                  {powerSummary.stageLabel}
                </span>
              </div>
              <p className="text-xs text-[#f1ede2] rf-nums mt-0.5">{powerSummary.metricsLine}</p>
              <p className="text-xs text-[#b0e3d4]">{powerSummary.benefitLine}</p>
              {powerSummary.blocker && (
                <p className="text-xs text-[#ffcb75] mt-0.5">Blocker: {powerSummary.blocker}</p>
              )}
            </div>

            <div className="rounded-lg bg-black/25 p-2 leading-snug break-words" data-testid="workshop-storage-summary">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[#ffd18d] text-xs uppercase tracking-wide">Warehouse Storage</b>
                <span className={`text-xs font-semibold rf-nums ${storage.tone === 'warn' ? 'text-[#ffcb75]' : 'text-[#86d9a8]'}`}>
                  {storage.badge}
                </span>
              </div>
              <p className="text-xs text-[#f1ede2] rf-nums mt-0.5">{storage.headline}</p>
              <p className="text-xs text-[#bec9cd]">{storage.detailLine}</p>
            </div>
          </div>
        )}

        {orders.length > 0 && (
          <div className="space-y-2" data-testid="workshop-foreman-orders">
            <b className="text-[#ffd18d]">Assigned orders</b>
            {orders.map((o, i) => (
              <div key={i} className="rounded-lg bg-black/25 p-2 leading-snug break-words space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <b>
                    {o.workerLabel} · {o.title}
                    {o.locationLabel && <span className="font-normal text-[#bec9cd]"> {o.locationLabel}</span>}
                  </b>
                  <span
                    className={`shrink-0 text-xs font-semibold ${
                      o.status === 'working'
                        ? 'text-[#86d9a8]'
                        : o.status === 'ready'
                          ? 'text-[#b0e3d4]'
                          : 'text-[#ffcb75]'
                    }`}
                  >
                    {o.statusLabel}
                  </span>
                </div>
                <p className="text-[#b0e3d4] rf-nums">
                  {o.progressPct}%{!o.blockerReason || o.blockerReason !== o.reason ? ` · ${o.reason}` : ''}
                </p>
                {o.blockerReason && (
                  <p className="text-xs text-[#ffcb75]">Blocker: {o.blockerReason}</p>
                )}
                <p className="text-xs text-[#bec9cd]">
                  Backup: {o.backupLabel ?? 'None available'}
                </p>
                <p className="text-xs text-[#94aeb5] rf-nums">
                  Next review: {o.nextReviewLabel}
                </p>
              </div>
            ))}
          </div>
        )}

        <ul className="divide-y divide-white/10">
          {crew.map((p) => (
            <li key={p.id} className="py-2 break-words">
              <b className="text-[#ffd18d]">{p.name}</b> ·{' '}
              {p.downed ? 'Needs help' : p.drafted ? 'In combat' : p.job.label || p.job.type}
            </li>
          ))}
        </ul>
        <p className="font-semibold">Stockpile Zone</p>
        {cargo.length ? cargo.map((line, i) => <p key={i}>{line}</p>) : <p>No workshop deliveries waiting.</p>}
      </div>
    </details>
  );
}
