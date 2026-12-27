import { SoundManager } from '../src/game/sound';

// Node only. Simulate queued browser events and independently advancing wall
// and audio clocks. No real audio, browser storage, network, or sleeps.
class Param {
  value = 1;
  cancelScheduledValues() {}
  setValueAtTime(v: number) { this.value = v; }
  setTargetAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; }
  exponentialRampToValueAtTime(v: number) { this.value = v; }
}

class GraphNode {
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  playbackRate = new Param();
  threshold = new Param();
  knee = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  loop = false;
  started = false;
  output?: GraphNode;
  connect(dest: GraphNode) { this.output = dest; return dest; }
  disconnect() { this.output = undefined; }
  start() { this.started = true; }
  stop(when?: number) { if (!when) this.started = false; }
  // Check the signal path including upstream mute controls, not just the leaf gain.
  level(dest: GraphNode): number {
    if (this === dest) return 1;
    return this.output ? this.gain.value * this.output.level(dest) : 0;
  }
}

type State = 'suspended' | 'interrupted' | 'running' | 'closed';
type Timer = { at: number, repeat: number, run: () => void };

function makeBrowser() {
  const contexts: Context[] = [];
  const timers = new Map<number, Timer>();
  const storage = new Map<string, string>();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  let id = 0, now = 0;

  class Context {
    state: State = 'suspended';
    currentTime = 0;
    sampleRate = 8000;
    destination = new GraphNode();
    sources: GraphNode[] = [];
    tones: GraphNode[] = [];
    frozen = false;
    policy: 'allow' | 'reject' | 'pending' = 'allow';
    resumeCalls = 0;
    release: Array<() => void> = [];
    onstatechange?: () => void;

    constructor() { contexts.push(this); }
    createGain() { return new GraphNode(); }
    createDynamicsCompressor() { return new GraphNode(); }
    createBiquadFilter() { return new GraphNode(); }
    createBuffer(_channels: number, n: number) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { const src = new GraphNode(); this.sources.push(src); return src; }
    createOscillator() { const src = new GraphNode(); this.tones.push(src); return src; }
    get rain() { return this.sources.filter(s => s.started && s.loop); }
    change(next: State) {
      if (this.state === next || this.state === 'closed') return;
      this.state = next;
      queueMicrotask(() => this.onstatechange?.());
    }
    async close() { this.change('closed'); }
    async suspend() { this.change('suspended'); }
    async resume() {
      this.resumeCalls++;
      if (this.policy === 'reject') throw Error('Gesture required');
      if (this.policy === 'pending') await new Promise<void>(resolve => this.release.push(resolve));
      this.change('running');
    }
  }

  function timer(run: () => void, delay: number, repeat = 0) {
    timers.set(++id, { run, at: now + delay, repeat });
    return id;
  }
  const win = Object.assign(new EventTarget(), {
    AudioContext: Context,
    localStorage: {
      setItem: (k: string, v: string) => storage.set(k, v),
      getItem: (k: string) => storage.get(k) ?? null,
    },
    setTimeout: timer,
    clearTimeout: (key: number) => timers.delete(key),
    setInterval: (run: () => void, ms: number) => timer(run, ms, ms),
    clearInterval: (key: number) => timers.delete(key),
  });
  function event(name: string) { win.dispatchEvent(new Event(name)); }
  function hidden(value: boolean) {
    doc.hidden = value;
    doc.dispatchEvent(new Event('visibilitychange'));
    event(value ? 'pagehide' : 'pageshow');
    if (!value) event('focus');
  }
  async function flush() {
    // Allow chained resume/suspend promises and queued state changes to settle.
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
  async function advance(ms: number) {
    const end = now + ms;
    await flush();
    let steps = 0;
    while (now < end) {
      if (++steps > 1000) throw Error('Unbounded audio timer loop');
      const at = Math.min(end, ...Array.from(timers.values(), t => t.at));
      for (const ctx of contexts) {
        if (!ctx.frozen && ctx.state === 'running') ctx.currentTime += (at - now) / 1000;
      }
      now = at;
      for (const [key, t] of timers) {
        if (t.at > now) continue;
        if (t.repeat) t.at += t.repeat;
        else timers.delete(key);
        t.run();
      }
      await flush();
    }
  }
  const intervals = () => Array.from(timers.values()).filter(t => t.repeat).length;
  return { win, doc, contexts, Context, event, hidden, advance, intervals, timers };
}

export async function runAudioTests(): Promise<{ assertions: number, detail: string }> {
  if (typeof window !== 'undefined' || typeof document !== 'undefined') {
    return { assertions: 0, detail: 'Skipped simulated Web Audio outside isolated Node' };
  }
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }
  const { win, doc, contexts, Context, event, hidden, advance, intervals, timers } = makeBrowser();
  const saved = new Map<string, PropertyDescriptor | undefined>();
  const globals = { window: win, document: doc, AudioContext: Context, localStorage: win.localStorage };
  try {
    for (const [name, value] of Object.entries(globals)) {
      saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    const audio = new SoundManager();
    check(!contexts.length, 'Audio context created before first gesture');
    event('pointerdown');
    await advance(620);
    let ctx = contexts[0];
    check(contexts.length === 1 && audio.isAudioRunning() && !audio.needsTap(), 'First tap failed to unlock');
    check(intervals() === 1 && ctx.tones.some(t => t.started && t.level(ctx.destination) > 0),
      'No music scheduler or audible connection after unlock');
    audio.setRaining(true);
    const rain = ctx.rain[0];
    check(ctx.rain.length === 1 && rain.level(ctx.destination) > 0, 'Rain signal missing');
    for (let i = 0; i < 16; i++) {
      hidden(true);
      event('focus');
      await advance(100);
      check(!timers.size && ctx.state === 'suspended' && rain.level(ctx.destination) === 0,
        'Hidden tab kept audio or timers on cycle ' + i);
      hidden(false);
      event('pageshow');
      event('focus');
      await advance(660);
      check(contexts.length === 1 && ctx.state === 'running' && intervals() === 1 && !audio.needsTap(),
        'Resume failed or started duplicate music on cycle ' + i);
      check(ctx.rain.length === 1 && rain.level(ctx.destination) > 0, 'Rain lost or duplicated on cycle ' + i);
    }
    audio.setMusicMuted(true);
    check(!intervals() && rain.level(ctx.destination) > 0 && ctx.tones.every(t => !t.level(ctx.destination)),
      'Music mute also muted rain or left music connected');
    audio.setRaining(false);
    check(!rain.level(ctx.destination), 'Rain continued after weather cleared');
    audio.setRaining(true);
    hidden(true);
    await advance(50);
    hidden(false);
    await advance(700);
    check(!intervals() && audio.musicMuted && rain.level(ctx.destination) > 0,
      'Music mute or rain failed across app switch');
    audio.setMusicMuted(false);
    await advance(600);
    check(intervals() === 1, 'Music failed to return from mute');

    ctx.change('interrupted');
    await advance(700);
    check(ctx.state === 'running' && intervals() === 1 && !audio.needsTap(), 'Call interruption failed to recover');
    ctx.policy = 'reject';
    ctx.change('interrupted');
    await advance(200);
    check(!intervals() && !audio.isAudioRunning(), 'Running while resume was denied');
    ctx.policy = 'allow';
    event('touchend');
    await advance(700);
    check(contexts.length === 1 && audio.isAudioRunning() && intervals() === 1, 'Rejected resume lost gesture listener');

    hidden(true);
    await advance(25);
    ctx.policy = 'pending';
    const calls = ctx.resumeCalls;
    hidden(false);
    await advance(80);
    check(ctx.release.length === 1 && ctx.resumeCalls === calls + 1, 'Duplicate resume while one is pending');
    hidden(true);
    ctx.release.shift()!();
    await advance(2000);
    check(!timers.size && !audio.isAudioRunning() && !rain.level(ctx.destination),
      'Late resume leaked audio in background');
    check(ctx.state === 'suspended', 'Background resume left audio clock running');
    ctx.policy = 'allow';
    hidden(false);
    await advance(700);
    check(audio.isAudioRunning() && intervals() === 1 && !audio.needsTap(), 'Foreground lost after stale resume');

    hidden(true);
    await advance(50);
    ctx.policy = 'pending';
    hidden(false);
    await advance(40);
    ctx.policy = 'allow';
    event('keydown');
    await advance(600);
    check(audio.isAudioRunning() && intervals() === 1 && ctx.release.length === 1,
      'Gesture blocked by stale pending request');
    ctx.release.shift()!();
    await advance(600);
    check(intervals() === 1 && timers.size === 1, 'Late duplicate promise scheduled extra work');

    // A running state alone can be a false positive on mobile.
    const stalled: boolean[] = [];
    const unsubscribe = audio.subscribe(() => stalled.push(audio.needsTap()));
    ctx.frozen = true;
    hidden(true);
    await advance(20);
    hidden(false);
    await advance(1900);
    check(audio.needsTap() && !audio.isAudioRunning() && !timers.size, 'Frozen clock not detected');
    check(contexts.length === 1 && stalled.join() === 'true', 'Graph rebuilt without activation or duplicate warnings');
    event('pointerdown');
    await advance(650);
    check(contexts.length === 2 && ctx.state === 'closed' && audio.isAudioRunning() && intervals() === 1,
      'Repair did not replace a frozen graph exactly once');
    check(!audio.needsTap() && stalled.join() === 'true,false', 'Repair did not clear warning');
    unsubscribe();
    ctx = contexts[1];
    check(ctx.rain.length === 1 && ctx.rain[0].level(ctx.destination) > 0, 'Rain lost on repair');
    await ctx.close();
    await advance(600);
    check(audio.needsTap() && !timers.size && contexts.length === 2, 'Closed graph needs activation');
    event('touchstart');
    event('touchend');
    await advance(650);
    ctx = contexts[2];
    check(contexts.length === 3 && ctx.state === 'running' && intervals() === 1 && !audio.needsTap(),
      'Closed graph did not recover exactly once');
    check(stalled.length === 2, 'Unsubscribed listener still invoked');

    audio.volume('ambience', 0);
    check(!ctx.rain[0].level(ctx.destination), 'Ambience volume ignored');
    audio.volume('ambience', .48);
    audio.volume('effects', .23);
    audio.volume('music', .51);
    audio.volume('music', NaN);
    check(ctx.rain[0].level(ctx.destination) > 0, 'Rain did not resume');
    audio.setMusicMuted(true);
    audio.setMuted(true);
    hidden(true);
    await advance(50);
    hidden(false);
    event('pointerdown');
    await advance(1800);
    check(audio.muted && !audio.isAudioRunning() && !timers.size && !audio.needsTap(),
      'Master mute lost after backgrounding');
    check(!audio.repairAudio() && contexts.length === 3, 'Repair bypassed user mute');
    const reloaded = new SoundManager();
    check(reloaded.muted && reloaded.musicMuted, 'Mute preferences lost on reload');
    check(reloaded.levels.ambience === .48 && reloaded.levels.music === .51 && reloaded.levels.effects === .23,
      'Channel volumes lost or corrupted on reload');
    return { assertions, detail: 'Mock Web Audio, 16 app switches, interruption, pending/rejected resume, frozen clock, repair, rain and saved mix' };
  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

export const runAllTests = runAudioTests;
