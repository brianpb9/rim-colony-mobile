// Short original one-shots. Decoding is asynchronous. Never queue obsolete effects.
import type { SfxType } from './sound';

const clips = ['latch', 'hammer', 'wood', 'stone', 'wrench', 'wrap', 'rex', 'bark', 'answer', 'embers', 'home'] as const;
export type Clip = typeof clips[number];
type Cue = [Clip, number, number]; // clip, peak gain, minimum gap in seconds
const cues: Partial<Record<SfxType, Cue>> = {
  click: ['latch', .30, .085],
  build: ['hammer', .43, .38],
  chop: ['wood', .43, .16],
  mine: ['stone', .39, .19],
  bandage: ['wrap', .52, .65],
  wrench: ['wrench', .46, .8],
  nuzzle: ['rex', .31, 3.8],
  bark: ['bark', .34, 2.0],
  signal: ['answer', .34, 3.4],
};

export class FrontierAudio {
  private buffers = new Map<Clip, AudioBuffer>();
  private next = new Map<Clip, number>();
  private voices = new Set<AudioBufferSourceNode>();
  private live = true;
  private bed: AudioBufferSourceNode | null = null;
  private title: AudioBufferSourceNode | null = null;
  private themeGain: GainNode;
  private bedGain: GainNode;
  private warm = false;
  private openingRequested = false;
  private openingDeadline = -1;
  public playedTheme = false;

  constructor(private ctx: AudioContext, private fx: GainNode, music: GainNode, atmosphere: GainNode) {
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0;
    this.bedGain.connect(atmosphere);
    this.themeGain = ctx.createGain();
    this.themeGain.connect(music);
    if (typeof window.fetch === 'function') {
      for (const name of clips) void this.load(name);
    }
  }

  private audioUrl(name: Clip): string {
    const rawBase =
      (typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
      '/';
    const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    return `${base}audio/${name}${name === 'home' ? '.mp3' : '.wav'}`;
  }

  private async load(name: Clip) {
    try {
      const res = await window.fetch(this.audioUrl(name));
      if (!res.ok || !this.live) return;
      const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) return;
      const bytes = await res.arrayBuffer();
      if (!this.live) return;
      const buffer = await this.ctx.decodeAudioData(bytes);
      if (!this.live) return;
      this.buffers.set(name, buffer);
      if (name === 'embers' || name === 'home') this.updateBeds();
    } catch { /* The existing synthesizer remains available offline. */ }
  }

  play(type: SfxType, pitch: number): boolean {
    const cue = cues[type];
    if (!cue || !this.live) return false;
    const [name, level, gap] = cue;
    const buffer = this.buffers.get(name);
    if (!buffer) return false;
    const now = this.ctx.currentTime;
    if ((this.next.get(name) ?? 0) > now || this.voices.size >= 8) return true;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(this.fx);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    this.voices.add(source);
    this.next.set(name, now + gap);
    return true;
  }

  setScene(nearFire: boolean, playWelcome: boolean) {
    this.warm = nearFire;
    if (playWelcome && !this.openingRequested) this.openingDeadline = this.ctx.currentTime + 4;
    this.openingRequested = playWelcome;
    this.updateBeds();
  }

  private updateBeds() {
    if (!this.live) return;
    const now = this.ctx.currentTime;
    const embers = this.buffers.get('embers');
    this.bedGain.gain.setTargetAtTime(this.warm ? .083 : 0, now, .45);
    if (this.warm && embers && !this.bed) {
      this.bed = this.ctx.createBufferSource();
      this.bed.buffer = embers;
      this.bed.loop = true;
      this.bed.connect(this.bedGain);
      this.bed.start();
    }
    const home = this.buffers.get('home');
    if (this.openingRequested && !this.playedTheme && home && now <= this.openingDeadline) {
      const src = this.ctx.createBufferSource();
      src.buffer = home;
      src.connect(this.themeGain);
      this.themeGain.gain.value = .88;
      src.onended = () => {
        if (this.title === src) this.title = null;
        src.disconnect();
      };
      src.start();
      this.playedTheme = true;
      this.title = src;
    } else if (!this.openingRequested && this.title) {
      this.themeGain.gain.setTargetAtTime(0, now, .08);
      this.title.stop(now + .45);
      this.title = null;
    }
  }

  get playingWelcome() { return !!this.title; }

  clearEffects() {
    for (const src of this.voices) { try { src.stop(); } catch {} }
    this.voices.clear();
    this.next.clear();
  }

  dispose() {
    this.live = false;
    this.clearEffects();
    try { this.bed?.stop(); this.title?.stop(); } catch {}
    this.buffers.clear();
  }
}
