import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Copy, Ellipsis, KeyRound, Layers3, Music, Orbit, Sparkles, Trophy, Volume2 } from 'lucide-react';
import {
  CURATED_CHALLENGE_PRESETS,
  decodeChallengeCode,
  describeChallenge,
  encodeChallengeCode,
  findChallengePreset,
} from '../game/challengeCode';
import {
  buildColonyConfigFromChallenge,
  buildShareableTitleChallengeCode,
} from '../game/platform/uxAndContent18';
import { generateStartingCrew } from '../game/mapGen';
import { SaveConflict } from './SaveConflict';
import {
  accessSaves,
  displayedSave,
  listColonyLibrary,
  loadSaveSlot,
  MAX_SAVE_SLOTS,
  peekSaveSlot,
  sameSave,
  type LibrarySlot,
} from '../game/storage';
import {
  DEFAULT_HOME_PLANET_NAME,
  EXOPLANET_CATALOG,
  deserializeOffworldMigration,
  type ExoplanetId,
  type LaunchVesselMode,
  type OffworldMigrationState,
} from '../game/systems/offworldMigration';
import { sound } from '../game/sound';
import type { BiomeType, DifficultyType, GameState, Pawn, ScenarioType } from '../game/types';
import { CrewPortraits, EntrySheet, useEntryBack } from './EntryUI';
import { ColonyLibrary } from './ColonyLibrary';
import { ColonyWizard } from './ColonyWizard';
import './TitleDashboard.css';

export { buildColonyConfigFromChallenge, buildShareableTitleChallengeCode };

export type ColonyConfig = {
  colonyName: string;
  biome: BiomeType;
  difficulty: DifficultyType;
  scenario: ScenarioType;
  crew: Pawn[];
  landingSeed?: number;
  firstRoof?: boolean;
  lastMeal?: boolean;
  firstLightPrototype?: boolean;
  earlyStoryPrototypes?: boolean;
};

export interface Wave51InterstellarLegacySummary {
  hasLegacy: boolean;
  worldsAscended: number;
  highestWorldNumber: number;
  latestExoplanetId: ExoplanetId | null;
  latestExoplanetName: string | null;
  dynastyName: string | null;
  foundersCarried: number;
  androidsCarried: number;
  booksCarried: number;
  blueprintsCarried: number;
  targetSlotId: string | null;
  targetColonyName: string | null;
  vesselLabel: string | null;
  headline: string;
}

interface RawActiveExoplanetRecord {
  id?: unknown;
  exoplanetId?: unknown;
  name?: unknown;
  planetName?: unknown;
  worldNumber?: unknown;
  dynastyName?: unknown;
  vesselMode?: unknown;
  originColonyName?: unknown;
  foundersCarried?: unknown;
  androidsCarried?: unknown;
  booksCarried?: unknown;
  blueprintsCarried?: unknown;
  worldsAscended?: unknown;
  totalWorldsAscended?: unknown;
}

interface LivingExpansionCarrier {
  livingExpansion?: {
    activeExoplanet?: unknown;
    offworld?: unknown;
  };
  wave50Offworld?: unknown;
  activeExoplanet?: unknown;
  state?: unknown;
  saveState?: unknown;
}

const EXOPLANET_ID_ALIASES: Readonly<Record<string, ExoplanetId>> = Object.freeze({
  verdant_gaia: 'verdant_gaia',
  verdant_gaia_iv: 'verdant_gaia',
  crystalline_forge: 'crystalline_forge',
  crystalline_forge_ix: 'crystalline_forge',
  archon_relic_world: 'archon_relic_world',
  archon_prime: 'archon_relic_world',
  crimson_frontier: 'crimson_frontier',
});

const EXOPLANET_NAME_LOOKUP: Readonly<Record<string, ExoplanetId>> = Object.freeze({
  'verdant gaia-iv': 'verdant_gaia',
  'verdant gaia iv': 'verdant_gaia',
  'crystalline forge-ix': 'crystalline_forge',
  'crystalline forge ix': 'crystalline_forge',
  'archon prime': 'archon_relic_world',
  'crimson frontier': 'crimson_frontier',
});

const WAVE51_VESSEL_LABELS: Readonly<Record<LaunchVesselMode, string>> = Object.freeze({
  none: 'Frontier Homeworld',
  modular_starship: 'Modular Starship',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  dual_fleet: 'Dual Starship & Gravship Fleet',
});

function wave51SafeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function wave51SanitizePlainText(value: unknown, fallback: string, maxLen = 40): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/gi, (_m, a: string, b: string) =>
      `${a}_${b}`
        .split('_')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ')
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function normalizeWave51ExoplanetId(rawId: unknown, rawName?: unknown): ExoplanetId | null {
  if (typeof rawId === 'string') {
    const key = rawId.trim().toLowerCase();
    if (key in EXOPLANET_ID_ALIASES) return EXOPLANET_ID_ALIASES[key];
    if (key in EXOPLANET_NAME_LOOKUP) return EXOPLANET_NAME_LOOKUP[key];
  }
  if (typeof rawName === 'string') {
    const nameKey = rawName.trim().toLowerCase();
    if (nameKey in EXOPLANET_NAME_LOOKUP) return EXOPLANET_NAME_LOOKUP[nameKey];
  }
  return null;
}

function resolveWave51VesselLabel(raw: unknown): string {
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase() as LaunchVesselMode;
    if (key in WAVE51_VESSEL_LABELS && key !== 'none') {
      return WAVE51_VESSEL_LABELS[key];
    }
  }
  return 'Interstellar Ark';
}

function decodeWave51OffworldReadonly(raw: unknown): OffworldMigrationState | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeOffworldMigration(trimmed);
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeOffworldMigration(rawStr);
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      try {
        return deserializeOffworldMigration(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.daughterColonies) && Array.isArray(obj.legacyArchive)) {
      return obj as unknown as OffworldMigrationState;
    }
  }
  return null;
}

interface Wave51LegacyCandidate {
  dedupKey: string;
  worldNumber: number;
  migrationsCompleted: number;
  exoplanetId: ExoplanetId;
  exoplanetName: string;
  dynastyName: string;
  vesselLabel: string;
  foundersCarried: number;
  androidsCarried: number;
  booksCarried: number;
  blueprintsCarried: number;
  targetSlotId: string | null;
  targetColonyName: string | null;
  savedAt: number;
  isFromActiveSave: boolean;
}

function extractWave51LegacyCandidate(
  carrier: unknown,
  meta: {
    slotId: string | null;
    colonyName: string | null;
    savedAt: number;
    isFromActiveSave: boolean;
    fallbackIndex: number;
  }
): Wave51LegacyCandidate | null {
  if (!carrier || typeof carrier !== 'object') return null;
  const host = carrier as LivingExpansionCarrier & { colonyName?: unknown; colonyId?: unknown };
  const activeRaw = (host.livingExpansion?.activeExoplanet ?? host.activeExoplanet) as
    | RawActiveExoplanetRecord
    | null
    | undefined;
  const offworldRaw = host.livingExpansion?.offworld ?? host.wave50Offworld;
  const offworld = decodeWave51OffworldReadonly(offworldRaw);

  const activeObj =
    activeRaw && typeof activeRaw === 'object' && !Array.isArray(activeRaw)
      ? activeRaw
      : null;

  const activeExoId = activeObj
    ? normalizeWave51ExoplanetId(activeObj.id ?? activeObj.exoplanetId, activeObj.name ?? activeObj.planetName)
    : null;
  const activeWorldNum = activeObj ? wave51SafeInt(activeObj.worldNumber, activeExoId ? 2 : 1) : 1;

  const latestArchive =
    offworld && Array.isArray(offworld.legacyArchive) && offworld.legacyArchive.length > 0
      ? offworld.legacyArchive[offworld.legacyArchive.length - 1]
      : null;
  const offworldWorldNum = offworld
    ? Math.max(
        wave51SafeInt(offworld.worldNumber, 1),
        latestArchive ? wave51SafeInt(latestArchive.worldNumber, 1) + 1 : 1
      )
    : 1;
  const offworldMigrations = offworld
    ? Math.max(
        wave51SafeInt(offworld.totalMigrationsCompleted, 0),
        Array.isArray(offworld.legacyArchive) ? offworld.legacyArchive.length : 0
      )
    : 0;
  const offworldExoId = offworld
    ? normalizeWave51ExoplanetId(
        offworld.currentExoplanetId ?? latestArchive?.destinationExoplanetId,
        offworld.currentPlanetName ?? latestArchive?.destinationPlanetName
      )
    : null;

  const worldNumber = Math.max(activeWorldNum, offworldWorldNum);
  const migrationsCompleted = Math.max(
    worldNumber > 1 ? worldNumber - 1 : 0,
    offworldMigrations,
    activeObj ? wave51SafeInt(activeObj.worldsAscended ?? activeObj.totalWorldsAscended, 0) : 0
  );

  const hasMigrated = worldNumber >= 2 || migrationsCompleted >= 1 || activeExoId !== null;
  if (!hasMigrated) return null;

  const exoplanetId: ExoplanetId = activeExoId ?? offworldExoId ?? 'verdant_gaia';
  const spec = EXOPLANET_CATALOG[exoplanetId];
  const exoplanetName = spec.name;
  const effectiveWorldNumber = Math.max(2, worldNumber);

  const rawColonyName =
    meta.colonyName ?? (typeof host.colonyName === 'string' ? host.colonyName : null);
  const cleanColonyName = rawColonyName ? wave51SanitizePlainText(rawColonyName, 'Frontier Colony', 32) : null;

  const dynastyName = wave51SanitizePlainText(
    activeObj?.dynastyName ?? latestArchive?.foundingDynastyName ?? cleanColonyName,
    'Frontier Dynasty',
    32
  );

  const vesselLabel = resolveWave51VesselLabel(activeObj?.vesselMode ?? latestArchive?.vesselMode);

  const foundersCarried =
    activeObj && activeObj.foundersCarried !== undefined
      ? wave51SafeInt(activeObj.foundersCarried, 0)
      : latestArchive && Array.isArray(latestArchive.departedFounderNames)
        ? latestArchive.departedFounderNames.length
        : 0;

  const androidsCarried =
    activeObj && activeObj.androidsCarried !== undefined
      ? wave51SafeInt(activeObj.androidsCarried, 0)
      : latestArchive
        ? wave51SafeInt(latestArchive.androidCount, 0)
        : 0;

  const booksCarried =
    activeObj && activeObj.booksCarried !== undefined
      ? wave51SafeInt(activeObj.booksCarried, 0)
      : latestArchive
        ? wave51SafeInt(latestArchive.knowledgeBookCount, 0)
        : 0;

  const blueprintsCarried =
    activeObj && activeObj.blueprintsCarried !== undefined
      ? wave51SafeInt(activeObj.blueprintsCarried, 0)
      : latestArchive && Array.isArray(latestArchive.alienBlueprintsCarried)
        ? latestArchive.alienBlueprintsCarried.length
        : 0;

  const slotId =
    meta.slotId ??
    (typeof host.colonyId === 'string' && host.colonyId.trim() ? host.colonyId.trim() : null);

  return {
    dedupKey: slotId ?? `active_${meta.fallbackIndex}`,
    worldNumber: effectiveWorldNumber,
    migrationsCompleted: Math.max(1, migrationsCompleted),
    exoplanetId,
    exoplanetName,
    dynastyName,
    vesselLabel,
    foundersCarried,
    androidsCarried,
    booksCarried,
    blueprintsCarried,
    targetSlotId: slotId,
    targetColonyName: cleanColonyName,
    savedAt: meta.savedAt,
    isFromActiveSave: meta.isFromActiveSave,
  };
}

function resolveSlotStateReadonly(slot: LibrarySlot): unknown {
  const carrier = slot as unknown as LivingExpansionCarrier;
  if (carrier.state && typeof carrier.state === 'object') return carrier.state;
  if (carrier.saveState && typeof carrier.saveState === 'object') return carrier.saveState;
  if (carrier.livingExpansion || carrier.activeExoplanet || carrier.wave50Offworld) return carrier;
  const cached = displayedSave(slot);
  if (cached) return cached;
  if (typeof slot.colonyId === 'string' && slot.colonyId.trim()) {
    return peekSaveSlot(slot.colonyId);
  }
  return null;
}

/**
 * Pure zero-mutation Wave 51 Interstellar Legacy scanner for TitleDashboard.
 * Inspects saved colonies and optional active save for World #2+ Exoplanet
 * ascensions; returns `hasLegacy: false` cleanly when no colony has migrated
 * off-world yet so Day-1 TitleDashboard stays completely uncluttered.
 */
export function buildWave51InterstellarLegacySummary(
  saves: readonly LibrarySlot[],
  activeSave?: GameState | null
): Wave51InterstellarLegacySummary {
  const candidateMap = new Map<string, Wave51LegacyCandidate>();
  const safeSaves = Array.isArray(saves) ? saves : [];

  for (let i = 0; i < safeSaves.length; i += 1) {
    const slot = safeSaves[i];
    if (!slot || typeof slot !== 'object') continue;
    const stateLike = resolveSlotStateReadonly(slot);
    const candidate = extractWave51LegacyCandidate(stateLike, {
      slotId: typeof slot.colonyId === 'string' && slot.colonyId.trim() ? slot.colonyId.trim() : null,
      colonyName: typeof slot.colonyName === 'string' ? slot.colonyName : null,
      savedAt: typeof slot.savedAt === 'number' && Number.isFinite(slot.savedAt) ? slot.savedAt : 0,
      isFromActiveSave: false,
      fallbackIndex: i,
    });
    if (candidate) {
      candidateMap.set(candidate.dedupKey, candidate);
    }
  }

  if (activeSave && typeof activeSave === 'object') {
    const activeId =
      typeof activeSave.colonyId === 'string' && activeSave.colonyId.trim()
        ? activeSave.colonyId.trim()
        : null;
    const matchedSlot = activeId ? safeSaves.find((s) => s?.colonyId === activeId) : undefined;
    const candidate = extractWave51LegacyCandidate(activeSave, {
      slotId: matchedSlot?.colonyId ?? activeId,
      colonyName:
        matchedSlot?.colonyName ??
        (typeof activeSave.colonyName === 'string' ? activeSave.colonyName : null),
      savedAt:
        matchedSlot?.savedAt ??
        (typeof activeSave.lastSavedAt === 'number' && Number.isFinite(activeSave.lastSavedAt)
          ? activeSave.lastSavedAt
          : 0),
      isFromActiveSave: true,
      fallbackIndex: safeSaves.length + 1,
    });
    if (candidate) {
      const existing = candidateMap.get(candidate.dedupKey);
      if (
        !existing ||
        candidate.worldNumber > existing.worldNumber ||
        (candidate.worldNumber === existing.worldNumber && candidate.savedAt >= existing.savedAt)
      ) {
        candidateMap.set(candidate.dedupKey, candidate);
      }
    }
  }

  const candidates = Array.from(candidateMap.values());
  if (candidates.length === 0) {
    return {
      hasLegacy: false,
      worldsAscended: 0,
      highestWorldNumber: 1,
      latestExoplanetId: null,
      latestExoplanetName: null,
      dynastyName: null,
      foundersCarried: 0,
      androidsCarried: 0,
      booksCarried: 0,
      blueprintsCarried: 0,
      targetSlotId: null,
      targetColonyName: null,
      vesselLabel: null,
      headline: `World #1 · ${DEFAULT_HOME_PLANET_NAME}`,
    };
  }

  candidates.sort((a, b) => {
    if (b.worldNumber !== a.worldNumber) return b.worldNumber - a.worldNumber;
    if (b.savedAt !== a.savedAt) return b.savedAt - a.savedAt;
    if (a.isFromActiveSave !== b.isFromActiveSave) return a.isFromActiveSave ? -1 : 1;
    return (a.targetSlotId ?? '').localeCompare(b.targetSlotId ?? '');
  });

  const latest = candidates[0];
  let highestWorldNumber = latest.worldNumber;
  let maxMigrations = latest.migrationsCompleted;
  for (const c of candidates) {
    if (c.worldNumber > highestWorldNumber) highestWorldNumber = c.worldNumber;
    if (c.migrationsCompleted > maxMigrations) maxMigrations = c.migrationsCompleted;
  }
  const worldsAscended = Math.max(highestWorldNumber - 1, maxMigrations, candidates.length);

  return {
    hasLegacy: true,
    worldsAscended,
    highestWorldNumber,
    latestExoplanetId: latest.exoplanetId,
    latestExoplanetName: latest.exoplanetName,
    dynastyName: latest.dynastyName,
    foundersCarried: latest.foundersCarried,
    androidsCarried: latest.androidsCarried,
    booksCarried: latest.booksCarried,
    blueprintsCarried: latest.blueprintsCarried,
    targetSlotId: latest.targetSlotId,
    targetColonyName: latest.targetColonyName,
    vesselLabel: latest.vesselLabel,
    headline: `World #${highestWorldNumber} · ${latest.exoplanetName}`,
  };
}

interface TitleDashboardProps {
  onContinueSlot: (state: GameState) => void;
  onStartNewColony: (config: ColonyConfig) => Promise<string | void>;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  initialSlots?: LibrarySlot[];
  initialActiveSave?: GameState | null;
  initialReady?: boolean;
}

function ChallengeCodeSheet({
  shareCode,
  shareLabel,
  busy,
  full,
  onOpenLibrary,
  onApply,
  onClose,
}: {
  shareCode: string;
  shareLabel: string;
  busy: boolean;
  full: boolean;
  onOpenLibrary: () => void;
  onApply: (config: ColonyConfig) => void;
  onClose: () => void;
}) {
  const [inputCode, setInputCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');

  const trimmed = inputCode.trim();
  const decoded = useMemo(() => (trimmed ? decodeChallengeCode(trimmed) : null), [trimmed]);
  const matchedPreset = useMemo(
    () => (decoded?.ok && decoded.code ? findChallengePreset(decoded.code) : undefined),
    [decoded]
  );

  async function handleCopy() {
    setCopyNotice('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareCode);
        setCopied(true);
        setCopyNotice('Challenge code copied to clipboard.');
        return;
      }
      setCopyNotice('Copy unavailable here. Select the code above manually.');
    } catch {
      setCopyNotice('Could not access clipboard. Select the code above manually.');
    }
  }

  function handleLaunchChallenge() {
    if (!decoded?.ok || !decoded.config || busy || full) return;
    onApply(buildColonyConfigFromChallenge(decoded.config, matchedPreset?.name));
  }

  return (
    <EntrySheet title="Challenge code" onClose={onClose}>
      <div
        data-testid="challenge-code-sheet"
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <section
          className="entry-surface"
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 600 }}>
            {shareLabel}
          </div>
          <code
            data-testid="challenge-share-code"
            style={{
              display: 'block',
              padding: '10px 12px',
              borderRadius: 12,
              background: '#121c22',
              color: 'var(--tint)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '0.92rem',
              letterSpacing: '0.03em',
              overflowWrap: 'anywhere',
              userSelect: 'all',
            }}
          >
            {shareCode}
          </code>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>
            Shares only seed, biome, difficulty, scenario, and mode flags. Never includes colony names, settlers, or private notes.
          </p>
          <button
            type="button"
            className="entry-secondary min-h-[44px]"
            data-testid="challenge-copy-btn"
            style={{ minHeight: 44, marginTop: 2, background: '#2a3942' }}
            onClick={handleCopy}
          >
            {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
            {copied ? 'Copied' : 'Copy shareable code'}
          </button>
          {copyNotice && (
            <div role="status" style={{ fontSize: '0.82rem', color: 'var(--tint)' }}>
              {copyNotice}
            </div>
          )}
        </section>

        <section
          className="entry-surface"
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <label
            htmlFor="rf-challenge-code-input"
            style={{ fontSize: '0.9rem', fontWeight: 650, color: 'var(--ink)' }}
          >
            Paste or enter a challenge code
          </label>
          <input
            id="rf-challenge-code-input"
            data-testid="challenge-code-input"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder={CURATED_CHALLENGE_PRESETS[0].code}
            autoComplete="off"
            spellCheck={false}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid var(--line)',
              background: '#121c22',
              color: 'var(--ink)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '0.9rem',
            }}
          />
          {decoded && !decoded.ok && (
            <div role="alert" data-testid="challenge-code-error" style={{ margin: 0, fontSize: '0.88rem' }}>
              {decoded.error || 'Invalid challenge code.'}
            </div>
          )}
          {decoded?.ok && decoded.config && (
            <div
              data-testid="challenge-code-preview"
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: '#162922',
                border: '1px solid #356953',
                fontSize: '0.88rem',
                color: '#d9f5e6',
              }}
            >
              <strong>{matchedPreset ? matchedPreset.name : 'Valid challenge'}</strong>
              <div>{describeChallenge(decoded.config)}</div>
            </div>
          )}
          {full ? (
            <>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted)' }}>
                All save slots are full. Export and free a slot to launch a challenge run.
              </p>
              <button
                type="button"
                className="entry-primary min-h-[44px]"
                style={{ minHeight: 48 }}
                onClick={onOpenLibrary}
              >
                All colonies
              </button>
            </>
          ) : (
            <button
              type="button"
              className="entry-primary min-h-[44px]"
              data-testid="challenge-launch-btn"
              style={{ minHeight: 48 }}
              disabled={busy || !decoded?.ok}
              onClick={handleLaunchChallenge}
            >
              Launch challenge
            </button>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 650 }}>
            Curated challenge presets
          </div>
          <div className="entry-surface entry-menu" data-testid="challenge-presets-list">
            {CURATED_CHALLENGE_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="min-h-[44px]"
                data-testid={`challenge-preset-${item.id}`}
                style={{ minHeight: 56, alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}
                onClick={() => setInputCode(encodeChallengeCode(item.config))}
              >
                <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{item.name}</span>
                <span style={{ fontSize: '0.82rem', color: 'var(--muted)', fontWeight: 400 }}>
                  {item.summary}
                </span>
                <span
                  style={{
                    fontSize: '0.76rem',
                    color: 'var(--tint)',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  {item.code}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </EntrySheet>
  );
}

function Settings({onClose, onLegacy, controls}: {
  onClose: () => void; onLegacy: () => void; controls: TitleDashboardProps;
}) {
  const [help, setHelp] = useState(false);
  const [effects, setEffects] = useState(sound.levels.effects);
  const lastEffects = useRef(effects || .85);
  const { muted, musicMuted, onToggleMute, onToggleMusic } = controls;
  const musicOn = !muted && !musicMuted && sound.levels.music > 0;
  function toggleMusic() {
    if (muted) {
      lastEffects.current = effects || lastEffects.current;
      sound.volume('effects', 0);
      setEffects(0);
      onToggleMute();
    }
    if (musicOn || musicMuted) onToggleMusic();
    if (!sound.levels.music) sound.volume('music', .65);
  }
  function toggleEffects() {
    if (muted) {
      if (!musicMuted) onToggleMusic();
      onToggleMute();
    }
    if (effects) lastEffects.current = effects;
    const level = !muted && effects ? 0 : lastEffects.current;
    sound.unlock();
    sound.volume('effects', level);
    setEffects(level);
  }
  return <EntrySheet title={help ? 'Help' : 'Settings'} onClose={onClose} onBack={help ? () => setHelp(false) : undefined}>
    {help ? <div className="entry-help">
      <h3>Give the crew a home</h3>
      <p>Start with The First Roof. Read the crew’s proposal and tap Approve &amp; Build. They’ll cut the timber and build their dorm.</p>
      <h3>Choose how to play</h3>
      <p>Open Plans to set permissions. Use Watch to follow the crew. For hands-on play, select a settler or choose Orders and Build.</p>
      <h3>Keep your colony safe</h3>
      <p>Saves stay in this browser on this site. Use All colonies to export a copy before switching devices or clearing your browser.</p>
    </div> : <div className="entry-surface entry-menu">
      <button role="switch" aria-checked={musicOn} onClick={toggleMusic}>
        <Music/>Music<i/>
      </button>
      <button role="switch" aria-checked={!muted && effects > 0} onClick={toggleEffects}>
        <Volume2/>Sound effects<i/>
      </button>
      <button onClick={onLegacy}><Trophy/>Legacy<ChevronRight/></button>
      <button onClick={() => setHelp(true)}><BookOpen/>Help<ChevronRight/></button>
    </div>}
  </EntrySheet>;
}

export function TitleDashboard(props: TitleDashboardProps) {
  const [slots, setSlots] = useState<LibrarySlot[]>(() => props.initialSlots ?? []);
  const [ready, setReady] = useState(
    () => Boolean(props.initialReady || props.initialSlots !== undefined || props.initialActiveSave !== undefined)
  );
  const [changed,setChanged] = useState<LibrarySlot>();
  const [preset] = useState(() => generateStartingCrew('crashlanded', true));
  const [custom, setCustom] = useState(false);
  const [chooseNew, setChooseNew] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [library, setLibrary] = useState<'colonies' | 'legacy' | null>(null);
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);
  const [error, setError] = useState('');
  const active = slots.find(s => s.status === 'active');
  const returning = chooseNew ? undefined : active;
  // Keep the entire displayed card pinned to a single snapshot until the
  // player explicitly refreshes the library. Another tab can reorder slots
  // between pointerdown and click, or while the user reads the objective.
  const preview = useMemo(
    () => (returning ? displayedSave(returning) ?? null : null),
    [returning]
  );
  const legacySummary = useMemo(
    () => buildWave51InterstellarLegacySummary(slots, props.initialActiveSave ?? preview),
    [slots, props.initialActiveSave, preview]
  );
  const shareableCode = useMemo(() => buildShareableTitleChallengeCode(preview), [preview]);
  const crew = preview ? preview.pawns.filter(p => !p.dead && p.faction === 'colony') : preset;
  const names = preset.map(p => p.name).reduce((list, name, i) =>
    list + (i === preset.length - 1 ? ' and ' : ', ') + name);
  const full = slots.length >= MAX_SAVE_SLOTS;
  const refresh = () => setSlots(listColonyLibrary());
  useEffect(() => {
    if (props.initialSlots !== undefined) {
      setReady(true);
      return;
    }
    let active = true;
    accessSaves(listColonyLibrary).then(items=>{
      if (active) setSlots(items);
    }).catch(()=>{
      if (active) { refresh(); setError('Cannot coordinate saves. Allow browser storage to play.'); }
    }).finally(()=>{ if (active) setReady(true); });
    return () => { active=false; };
  }, [props.initialSlots]);
  function back() {
    setChooseNew(false);
    setError('');
  }
  useEntryBack(chooseNew, back);
  async function launch(start: () => Promise<string | void>) {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setError('');
    try {
      const message = await start();
      if (!message) return;
      setError(message);
    } catch {
      setError('Could not open this colony. Check browser storage and try again.');
    }
    starting.current = false;
    setBusy(false);
  }
  const resume = (slot: LibrarySlot) => launch(async () => {
    sound.unlock();
    const current = await accessSaves(()=>loadSaveSlot(slot.colonyId));
    if (!current || !sameSave(current,slot)) {
      setChanged(slot);
      starting.current = false;
      setBusy(false);
      return;
    }
    props.onContinueSlot(current);
  });
  const start = (config: ColonyConfig) => launch(() => props.onStartNewColony(config));
  const openLibrary = () => { setError(''); refresh(); setLibrary('colonies'); };
  const handleContinueExoplanet = () => {
    const targetSlot = legacySummary.targetSlotId
      ? slots.find((s) => s.colonyId === legacySummary.targetSlotId)
      : undefined;
    if (targetSlot) {
      resume(targetSlot);
      return;
    }
    if (props.initialActiveSave) {
      props.onContinueSlot(props.initialActiveSave);
      return;
    }
    openLibrary();
  };
  const retryFocus = useRef<HTMLButtonElement>(null);
  if (!ready) return <div className="rf-entry" aria-busy="true"/>;
  return <div className="rf-entry" onKeyDown={e => {
    if (e.key === 'Escape' && chooseNew && !custom && !settings && !library && !challengeOpen) back();
  }}>
    {!custom && <main className="entry-home">
      <nav aria-label="Home">
        {chooseNew ?
          <button className="entry-icon" aria-label="Back" onClick={back}><ChevronLeft/></button> :
          <button className="entry-icon" aria-label="All colonies" onClick={openLibrary}><Layers3/></button>}
        <div className="entry-logo"><Orbit aria-hidden="true"/>RIMFRONT</div>
        <button className="entry-icon" aria-label="Settings and help" onClick={() => setSettings(true)}><Ellipsis/></button>
      </nav>
      <div className="entry-home-scroll">
        <section key={returning?.colonyId ?? 'preset'} className="entry-intro">
          <CrewPortraits crew={crew} size={crew.length > 3 ? 51 : 62} featured/>
          {returning && <div className="entry-day">Day {returning.day} · {returning.biome}{returning.fromBackup && ' · Backup'}</div>}
          <h1>{returning?.colonyName ?? 'The First Roof'}</h1>
          <p>{returning ? returning.nextChallenge : names + ' need shelter before dark.'}</p>
          {legacySummary.hasLegacy && !chooseNew && (
            <section
              data-testid="wave51-interstellar-legacy-banner"
              aria-label="Interstellar Legacy Exoplanet Colony"
              className="rounded-2xl border border-[#ffcb75]/45 bg-[#15222a]/95 p-3 mb-3.5 text-left space-y-2.5 min-w-0 overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span
                      data-testid="wave51-legacy-star-crest"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ffcb75]/20 border border-[#ffcb75]/55 text-[#ffdf9e] text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0"
                    >
                      <Sparkles size={12} aria-hidden="true" />
                      <span>Interstellar Legacy</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#9be3b2] whitespace-nowrap shrink-0">
                      {legacySummary.worldsAscended}{' '}
                      {legacySummary.worldsAscended === 1 ? 'World' : 'Worlds'} Ascended
                    </span>
                  </div>
                  <div
                    data-testid="wave51-legacy-world-heading"
                    className="text-sm font-bold text-[#fff9f0] break-words"
                  >
                    World #{legacySummary.highestWorldNumber} · {legacySummary.latestExoplanetName}
                  </div>
                  <div className="text-xs text-[#bec9cd] break-words">
                    {legacySummary.dynastyName}
                    {legacySummary.vesselLabel ? ` · ${legacySummary.vesselLabel}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="wave51-continue-exoplanet-btn"
                  disabled={busy}
                  onClick={handleContinueExoplanet}
                  style={{ minHeight: 44 }}
                  className="min-h-[44px] w-full sm:w-auto px-3.5 py-2 rounded-xl bg-[#ffcb75] text-[#291e0c] font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-55 disabled:text-slate-400"
                >
                  <Orbit size={15} aria-hidden="true" />
                  <span className="break-words">Continue {legacySummary.latestExoplanetName}</span>
                </button>
              </div>
              <div
                data-testid="wave51-legacy-heirloom-chips"
                className="flex flex-wrap items-center gap-1.5 min-w-0"
              >
                <span className="px-2 py-0.5 rounded-md bg-[#21323b] border border-white/10 text-[11px] font-semibold text-[#e6f0f2] whitespace-nowrap shrink-0">
                  Founders {legacySummary.foundersCarried}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#21323b] border border-white/10 text-[11px] font-semibold text-[#a5f3fc] whitespace-nowrap shrink-0">
                  Androids {legacySummary.androidsCarried}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#21323b] border border-white/10 text-[11px] font-semibold text-[#ffd584] whitespace-nowrap shrink-0">
                  Books {legacySummary.booksCarried}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#27223a] border border-[#a882f5]/40 text-[11px] font-semibold text-[#dfd2ff] whitespace-nowrap shrink-0">
                  Alien Tech {legacySummary.blueprintsCarried}
                </span>
              </div>
            </section>
          )}
          {error && !library && <div role="alert">{error}</div>}
          {!returning && full ? <>
            <p>All slots are full. Export a colony and free a slot to start a new one.</p>
            <button className="entry-primary" onClick={openLibrary}>All colonies</button>
          </> : <button className="entry-primary" disabled={busy} onClick={() => returning ? resume(returning) :
            start({colonyName:'First Roof', biome:'temperate', difficulty:'chill', scenario:'crashlanded', crew:preset, firstRoof:true})}>
            {returning ? 'Continue' : 'Play now'}
          </button>}
          <button className="entry-secondary" ref={retryFocus} disabled={busy} onClick={() => {
            setError('');
            if (returning) setChooseNew(true);
            else setCustom(true);
          }}>
            {returning ? 'New colony' : 'Customize colony'}<ChevronRight size={18}/>
          </button>
          <button
            type="button"
            className="entry-secondary min-h-[44px]"
            data-testid="open-challenge-code"
            disabled={busy}
            onClick={() => {
              setError('');
              setChallengeOpen(true);
            }}
          >
            <KeyRound size={18} aria-hidden />Challenge code<ChevronRight size={18}/>
          </button>
        </section>
      </div>
    </main>}
    <ColonyWizard open={custom} onLibrary={openLibrary} onClose={() => {
      setCustom(false); setError('');
      requestAnimationFrame(() => retryFocus.current?.focus({preventScroll:true}));
    }} onStart={start} busy={busy} error={error}/>
    {challengeOpen && (
      <ChallengeCodeSheet
        shareCode={shareableCode}
        shareLabel={returning ? 'Share active colony seed & rules' : 'Share starter challenge code'}
        busy={busy}
        full={full}
        onOpenLibrary={() => {
          setChallengeOpen(false);
          openLibrary();
        }}
        onApply={(config) => {
          setChallengeOpen(false);
          start(config);
        }}
        onClose={() => setChallengeOpen(false)}
      />
    )}
    {settings && <Settings controls={props} onClose={() => setSettings(false)} onLegacy={() => setLibrary('legacy')}/>}
    {changed && <SaveConflict id={changed.colonyId} name={changed.colonyName}
      snapshot={displayedSave(changed)}
      onOpen={props.onContinueSlot} onBack={()=>{setChanged(undefined);refresh();}}/>}
    {library && <ColonyLibrary view={library} slots={slots} onRefresh={refresh} error={error}
      onContinue={resume} onClose={() => {setError(''); setLibrary(null); if (library === 'colonies' && !custom) back();}}/>}
  </div>;
}
