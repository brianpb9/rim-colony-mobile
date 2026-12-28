import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  PauseCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { GameState } from '../game/types';
import {
  HEARTHSIDE_COSMETIC_PACK,
  HEARTHSIDE_DISCLOSURE,
  applyHearthsideCosmeticTheme,
  canOfferHearthside,
  endHearthsideTrial,
  formatHearthsideBlockReason,
  getActiveHearthsideVisuals,
  restoreHearthsideOwnership,
  startHearthsideTrial,
  type HearthsideActiveVisuals,
  type HearthsideOfferGuardResult,
  type HearthsideThemeId,
} from '../game/hearthsideShop';

export interface HearthsidePreviewModalProps {
  state: GameState;
  onClose: () => void;
  onVisualsChange?: (visuals: HearthsideActiveVisuals) => void;
}

export interface HearthsideModalViewModel {
  guard: HearthsideOfferGuardResult;
  visuals: HearthsideActiveVisuals;
  disclosure: string;
  trialActive: boolean;
  canStartTrial: boolean;
  blockedReasonLabels: string[];
}

export function buildHearthsideModalViewModel(
  state: GameState,
  nowMs: number = Date.now()
): HearthsideModalViewModel {
  const guard = canOfferHearthside(state);
  const visuals = getActiveHearthsideVisuals(state, nowMs);
  return {
    guard,
    visuals,
    disclosure: HEARTHSIDE_DISCLOSURE,
    trialActive: visuals.mode === 'trial',
    canStartTrial: guard.allowed,
    blockedReasonLabels: guard.blockedReasons.map(formatHearthsideBlockReason),
  };
}

function formatTrialMinutes(ms: number): string {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  return `${mins} min left`;
}

export function HearthsidePreviewModal({
  state,
  onClose,
  onVisualsChange,
}: HearthsidePreviewModalProps) {
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const [visuals, setVisuals] = useState<HearthsideActiveVisuals>(() =>
    getActiveHearthsideVisuals(state)
  );
  const [selectedThemeId, setSelectedThemeId] = useState<HearthsideThemeId>(
    () => visuals.activeThemeId ?? HEARTHSIDE_COSMETIC_PACK.themes[0].id
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const guard = canOfferHearthside(state);
  const blockedLabels = guard.blockedReasons.map(formatHearthsideBlockReason);
  const trialActive = visuals.mode === 'trial';

  useEffect(() => {
    backButtonRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const syncVisuals = (nextVisuals: HearthsideActiveVisuals) => {
    setVisuals(nextVisuals);
    onVisualsChange?.(nextVisuals);
  };

  const handleSelectAccent = (themeId: HearthsideThemeId) => {
    setSelectedThemeId(themeId);
    const isOwned = visuals.ownedThemeIds.includes(themeId);
    if (isOwned || trialActive) {
      const result = applyHearthsideCosmeticTheme(state, themeId);
      syncVisuals(result.visuals);
      if (result.ok) {
        const theme = HEARTHSIDE_COSMETIC_PACK.themes.find((t) => t.id === themeId);
        setStatusNotice(
          isOwned
            ? `Applied owned theme: ${theme?.name ?? themeId}.`
            : `Previewing ${theme?.name ?? themeId} in local try-before-buy mode.`
        );
      } else {
        setStatusNotice('Preview paused while the colony needs care.');
      }
    } else {
      setStatusNotice(null);
    }
  };

  const handleToggleTrial = () => {
    if (trialActive) {
      const ended = endHearthsideTrial(state);
      syncVisuals(ended.visuals);
      setStatusNotice(
        ended.visuals.activeThemeId
          ? 'Preview ended and reverted to your owned theme.'
          : 'Preview ended and reverted to default frontier camp visuals.'
      );
      return;
    }

    const started = startHearthsideTrial(state, selectedThemeId);
    syncVisuals(started.visuals);
    if (started.ok) {
      const theme = HEARTHSIDE_COSMETIC_PACK.themes.find((t) => t.id === selectedThemeId);
      setStatusNotice(
        `Free local preview active for ${theme?.name ?? selectedThemeId}. Revert anytime.`
      );
    } else {
      setStatusNotice('Hearthside previews are paused while the colony needs care.');
    }
  };

  const handleClearCosmetics = () => {
    const cleared = applyHearthsideCosmeticTheme(state, null);
    syncVisuals(cleared.visuals);
    setStatusNotice('Restored default frontier camp visuals.');
  };

  const handleRestoreOwnership = () => {
    const restored = restoreHearthsideOwnership(state);
    syncVisuals(restored.visuals);
    setStatusNotice(restored.message);
  };

  const selectedTheme =
    HEARTHSIDE_COSMETIC_PACK.themes.find((t) => t.id === selectedThemeId) ??
    HEARTHSIDE_COSMETIC_PACK.themes[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hearthside Decor Preview"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <section className="w-full max-w-2xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        <header className="flex items-center gap-3 px-3 py-2 bg-[#11191C] border-b border-white/10 shrink-0">
          <button
            ref={backButtonRef}
            type="button"
            aria-label="Back to colony"
            onClick={onClose}
            className="shrink-0 min-h-[44px] min-w-[44px] px-3 rounded-xl rim-btn-steel flex items-center gap-1.5 font-bold text-sm"
          >
            <ArrowLeft size={18} />
            <span>Back</span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[#E8AD55] uppercase tracking-widest text-[11px] font-bold flex items-center gap-1.5">
              <Sparkles size={13} />
              <span>Hearthside Decor Pack · Visual Preview</span>
            </div>
            <h2 className="truncate rim-display text-lg font-bold leading-tight">
              {state.colonyName || 'Frontier Settlement'}
            </h2>
          </div>
          <span className="shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold bg-[#1B2A2F] text-[#9DDABE] border border-[#3E8E7E]/40">
            {visuals.mode === 'trial'
              ? `Preview · ${formatTrialMinutes(visuals.trialRemainingMs)}`
              : visuals.mode === 'owned'
                ? 'Owned Active'
                : 'Default Look'}
          </span>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4 space-y-3 text-sm text-[#DAE4E5]">
          <div
            role="note"
            className="rounded-xl bg-[#162328] border border-[#3E8E7E]/40 px-3 py-2.5 flex items-start gap-2.5"
          >
            <ShieldCheck size={18} className="text-[#9DDABE] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-[#F1EDE2]">{HEARTHSIDE_DISCLOSURE}</p>
              <p className="text-xs text-[#A8BEBF]">
                Try any Hearthside accent locally on calm days, revert cleanly at any time, and
                restore owned decor without live payment prompts.
              </p>
            </div>
          </div>

          {!guard.allowed && (
            <div
              role="status"
              data-testid="hearthside-ethical-guard"
              className="rounded-xl bg-[#2B1F1B] border border-[#E8A849]/50 px-3 py-2.5 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold text-[#FFD88A]">
                <PauseCircle size={17} className="shrink-0" />
                <span>Hearthside previews are paused while your colony needs care</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-[#F3D7B6] space-y-0.5">
                {blockedLabels.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
              <p className="text-xs text-[#D5BFA6]">
                Return when everyone is healthy and camp is safe to preview decor. You can still
                revert visuals or restore local ownership below.
              </p>
            </div>
          )}

          <div
            className="rounded-xl p-3 border border-white/10"
            style={{
              background: `linear-gradient(135deg, ${selectedTheme.secondaryHex}55, #141E22 70%)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#E8AD55] font-bold">
                  Selected Accent · {selectedTheme.category}
                </div>
                <h3 className="text-base font-bold text-[#F1EDE2]">{selectedTheme.name}</h3>
              </div>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span
                  className="w-5 h-5 rounded-full border border-white/30"
                  style={{ backgroundColor: selectedTheme.accentHex }}
                />
                <span
                  className="w-5 h-5 rounded-full border border-white/30"
                  style={{ backgroundColor: selectedTheme.secondaryHex }}
                />
                <span
                  className="w-5 h-5 rounded-full border border-white/30"
                  style={{ backgroundColor: selectedTheme.glowHex }}
                />
              </div>
            </div>
            <p className="mt-1.5 text-xs text-[#D4E0E0]">{selectedTheme.description}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-[#B8CACA]">
              <span className="px-2 py-0.5 rounded-md bg-black/30">
                Combat +{selectedTheme.combatBonus}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-black/30">
                Survival +{selectedTheme.survivalBonus}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-black/30">
                Resources +{selectedTheme.resourceBonus}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-black/30">
                Applies to: {selectedTheme.targetStructures.join(', ').replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Hearthside cosmetic accents"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
          >
            {HEARTHSIDE_COSMETIC_PACK.themes.map((theme) => {
              const isSelected = theme.id === selectedThemeId;
              const isActive = visuals.activeThemeId === theme.id;
              const isOwned = visuals.ownedThemeIds.includes(theme.id);
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectAccent(theme.id)}
                  className={
                    'min-h-[44px] w-full text-left rounded-xl p-3 border transition-colors flex flex-col gap-1 ' +
                    (isSelected
                      ? 'bg-[#223238] border-[#E8AD55] text-[#F1EDE2]'
                      : 'bg-[#151F23] border-white/10 text-[#C8D6D6] hover:border-white/25')
                  }
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="font-bold text-sm flex items-center gap-2">
                      <span
                        className="inline-block w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: theme.accentHex }}
                        aria-hidden="true"
                      />
                      <span>{theme.name}</span>
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9DDABE]">
                        <Check size={13} />
                        {isOwned ? 'Owned' : 'Preview'}
                      </span>
                    )}
                    {!isActive && isOwned && (
                      <span className="text-[11px] font-semibold text-[#E8AD55]">Owned</span>
                    )}
                  </div>
                  <span className="text-xs text-[#A9BCBD] line-clamp-2">{theme.description}</span>
                </button>
              );
            })}
          </div>

          {statusNotice && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl bg-[#152428] border border-white/15 px-3 py-2 text-xs text-[#E8F0F0]"
            >
              {statusNotice}
            </div>
          )}
        </div>

        <footer className="px-3 py-2.5 bg-[#11191C] border-t border-white/10 flex flex-wrap items-center gap-2 shrink-0">
          {trialActive ? (
            <button
              type="button"
              onClick={handleToggleTrial}
              className="min-h-[44px] flex-1 px-3 rounded-xl rim-btn-brass font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
            >
              <EyeOff size={16} />
              <span>End Preview &amp; Revert</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!guard.allowed}
              onClick={handleToggleTrial}
              className={
                'min-h-[44px] flex-1 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 ' +
                (guard.allowed
                  ? 'rim-btn-brass'
                  : 'rim-btn-steel opacity-50 cursor-not-allowed')
              }
            >
              <Eye size={16} />
              <span>{guard.allowed ? 'Try Before Buy (Free Preview)' : 'Preview Paused'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleRestoreOwnership}
            className="min-h-[44px] px-3 rounded-xl rim-btn-steel font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5"
          >
            <RotateCcw size={15} />
            <span>Restore Ownership</span>
          </button>

          {visuals.activeThemeId && (
            <button
              type="button"
              onClick={handleClearCosmetics}
              className="min-h-[44px] px-3 rounded-xl rim-btn-steel font-semibold text-xs sm:text-sm flex items-center justify-center"
            >
              Reset Look
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
