import React, { useEffect, useRef, useState } from 'react';
import { sound } from '../game/sound';

export function MixSettings({ muted }: { muted: boolean }) {
  const [mix, setMix] = useState(() => ({ ...sound.levels }));
  const [status, setStatus] = useState(() => sound.getDiagnosticStatus());
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setStatus(sound.getDiagnosticStatus());
    const unsub = sound.subscribe(() => setStatus(sound.getDiagnosticStatus()));
    return () => {
      unsub();
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [muted]);

  const isMuted = muted || status.muted;
  const isRunning = !isMuted && status.state === 'running';
  const statusLabel = isMuted
    ? 'Audio: Muted'
    : isRunning
      ? status.playbackSession === 'playback'
        ? 'Audio: Active · iOS Playback'
        : 'Audio: Active'
      : 'Audio: Suspended — tap Restore';

  return (
    <section aria-label="Audio levels" className="bg-[#11191C]/70 rounded-xl px-3 py-2 space-y-2">
      <div
        role="status"
        className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
          isMuted
            ? 'bg-slate-800/80 text-slate-300'
            : isRunning
              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-950/70 text-amber-200 border border-amber-500/30'
        }`}
      >
        <span>{statusLabel}</span>
      </div>
      {(['effects', 'music', 'ambience'] as const).map(channel => (
        <label key={channel} className="flex min-h-[44px] gap-2 items-center">
          <span className="w-[68px] font-semibold capitalize">{channel}</span>
          <input type="range" min="0" max="100" step="1"
            aria-label={channel + ' volume'} value={Math.round(mix[channel] * 100)}
            className="min-h-[44px] flex-1 min-w-0 accent-[#E8AD55]"
            onChange={e => {
              sound.volume(channel, e.currentTarget.valueAsNumber / 100);
              setMix({ ...sound.levels });
            }} />
          <span className="w-9 text-right tabular-nums">{Math.round(mix[channel] * 100)}%</span>
        </label>
      ))}
      <button type="button" disabled={muted}
        className="w-full min-h-[44px] rounded-lg rim-btn-steel font-semibold disabled:opacity-50"
        onClick={() => {
          sound.playDirectTestChime();
          setStatus(sound.getDiagnosticStatus());
          if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
          refreshTimerRef.current = window.setTimeout(() => {
            refreshTimerRef.current = null;
            setStatus(sound.getDiagnosticStatus());
          }, 200);
        }}>
        {muted ? 'Unmute to restore audio' : 'Restore & Test Audio'}
      </button>
      <p className="text-[11px] leading-snug text-slate-400">
        If your iPhone is muted, tap Restore &amp; Test Audio once (or check side Silent switch / volume).
      </p>
    </section>
  );
}
