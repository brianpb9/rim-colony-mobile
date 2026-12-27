import React, { useState } from 'react';
import { sound } from '../game/sound';

export function MixSettings({ muted }: { muted: boolean }) {
  const [mix, setMix] = useState(() => ({ ...sound.levels }));
  return (
    <section aria-label="Audio levels" className="bg-[#11191C]/70 rounded-xl px-3 py-2">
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
        onClick={() => { sound.repairAudio(); sound.play('signal'); }}>
        {muted ? 'Unmute to restore audio' : 'Restore audio'}
      </button>
    </section>
  );
}
