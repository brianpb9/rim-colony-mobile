import { FrontierAudio } from '../src/game/frontierAudio';
import type { SfxType } from '../src/game/sound';

export async function runAudioBankTests() {
  if (typeof window !== 'undefined') return {assertions: 0, detail:'Node only'};
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let assertions = 0;
  const check = (ok: unknown, message: string) => {
    if (!ok) throw Error(message);
    assertions++;
  };
  class Bus {
    gain = { value: 0, setTargetAtTime(value: number) { this.value = value; } };
    target?: Bus;
    connect(dest: Bus) { this.target = dest; }
    disconnect() { this.target = undefined; }
  }
  class Source extends Bus {
    buffer?: { id: string };
    playbackRate = { value: 1 };
    started = false;
    stopped = false;
    loop = false;
    onended?: () => void;
    start() { this.started = true; }
    stop() { this.stopped = true; this.onended?.(); }
  }
  const requests: string[] = [];
  const voices: Source[] = [];
  const makeSource = () => {
    const s = new Source();
    voices.push(s);
    return s;
  };
  const ctx = {
    currentTime: 0,
    createGain: () => new Bus(),
    createBufferSource: makeSource,
    decodeAudioData: async (id: string) => ({ id }),
  };
  const fx = new Bus(), music = new Bus(), field = new Bus();
  const bank = () => new FrontierAudio(ctx as unknown as AudioContext, fx as unknown as GainNode,
    music as unknown as GainNode, field as unknown as GainNode);
  const settle = async () => { for(let i=0;i<8;i++) await Promise.resolve(); };
  const load = async (id: string) => {
    requests.push(id);
    return { ok: true, arrayBuffer: async () => id };
  };
  try {
    const win = { fetch: load };
    Object.defineProperty(globalThis,'window',{ value: win, configurable: true });
    const sound = bank();
    check(!sound.play('click',1), 'No deferred UI sounds');
    sound.setScene(true,true);
    await settle();
    check(requests.length === 11 && new Set(requests).size === 11, 'One fetch per asset');
    check(voices.length === 2 && sound.playingWelcome, 'Opening theme and fire arrive after decode');
    const bed = voices.find(v => v.loop);
    const theme = voices.find(v => !v.loop);
    check(bed?.buffer?.id === '/audio/embers.wav' && bed.target?.target===field, 'Fire in ambience bus');
    check(theme?.buffer?.id === '/audio/home.mp3' && theme.target?.target===music, 'Music in music bus');
    for(let i=0;i<8;i++) sound.setScene(true,true);
    check(voices.length===2, 'No duplicates after app focus');
    for(const [event,clip] of Object.entries({ click:'latch', build:'hammer', chop:'wood', mine:'stone',
      bandage:'wrap', wrench:'wrench', nuzzle:'rex', bark:'bark', signal:'answer' })) {
      check(sound.play(event as SfxType,1.04), 'Sample unavailable ' + event);
      const s = voices[voices.length - 1];
      check(s.buffer?.id === '/audio/' + clip + '.wav' && s.target?.target===fx &&
        s.playbackRate.value === 1.04 && s.started, 'Wrong asset or routing ' + event);
      const before = voices.length;
      sound.play(event as SfxType,1);
      check(voices.length===before, 'Cooldown bypassed ' + event);
      s.stop();
    }
    check(!sound.play('shoot',1), 'Other effects should still use synth');
    ctx.currentTime += 6;
    const before = voices.length;
    for (const e of ['click','build','chop','mine','bandage','wrench','nuzzle','bark','signal'] as const) sound.play(e,1);
    check(voices.length === before + 8, 'One-shot cap');
    sound.clearEffects();
    check(voices.slice(before).every(s => s.stopped) && !bed?.stopped, 'Hide drops one shots, retains ambience');
    sound.setScene(false,false);
    check(!sound.playingWelcome && theme?.stopped && bed?.target?.gain.value===0,'Music interruption or fire fade');
    sound.setScene(true,true);
    check(!sound.playingWelcome && (bed?.target?.gain.value ?? 0)>0,'Opening must not restart');
    sound.dispose();
    check(bed?.stopped && !sound.play('click',1), 'No playback on stale graph');
    win.fetch = async () => { throw Error('offline'); };
    const offline = bank();
    await settle();
    check(!offline.play('click',1), 'No fallback after failed downloads');
    offline.dispose();
    win.fetch = load;
    const delayed = bank();
    delayed.setScene(true,true);
    const count = voices.length;
    delayed.dispose();
    await settle();
    check(voices.length===count,'Disposed graph played on late decode');
    return { assertions, detail:'11 clip paths, routing, timing, voice limit, lifecycle, offline and late responses' };
  } finally {
    if (saved) Object.defineProperty(globalThis,'window',saved);
    else Reflect.deleteProperty(globalThis,'window');
  }
}
export const runAllTests = runAudioBankTests;
