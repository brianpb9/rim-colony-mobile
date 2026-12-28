import { FrontierAudio } from './frontierAudio';
// RimFront Audio Engine — Mobile-Safe Web Audio Synthesizer
// Features:
// 1. iOS Safari & Android Chrome first-touch AudioContext unlock (silent buffer + resume + listener cleanup)
// 2. Original RimFront Space-Western Acoustic Guitar & Frontier Pad BGM
// 3. Smoothly crossfaded 4-mode dynamic soundtrack (title, peace, tension, combat) + Rain ambient bed
// 4. Layered, rate-limited, pitch-varied SFX with master DynamicsCompressor and mobile background lifecycle

export type MusicMode = 'title' | 'peace' | 'tension' | 'combat';

export type SfxType =
  | 'wrench' | 'bark' | 'bandage' | 'signal'
  | 'click'
  | 'build'
  | 'chop'
  | 'mine'
  | 'shoot'
  | 'hit'
  | 'alert'
  | 'good'
  | 'draft'
  | 'trade'
  | 'trap'
  | 'nuzzle'
  | 'charge'
  | 'droppod'
  | 'victory'
  | 'research'
  | 'ranged_hit'
  | 'bow'
  | 'footstep'
  | 'downed'
  | 'mental_break'
  | 'milestone'
  | 'festival_toast'
  | 'tavern_lute'
  | 'forge_clink'
  | 'family_chime'
  | 'raider_horn';

export const WAVE16_FRONTIER_SFX: readonly SfxType[] = [
  'festival_toast',
  'tavern_lute',
  'forge_clink',
  'family_chime',
  'raider_horn',
] as const;

const ALL_MUSIC_MODES: readonly MusicMode[] = ['title', 'peace', 'tension', 'combat'];

// Per-SFX polyphony cooldowns (ms) to keep 20+ pawns at 3x speed crisp and clip-free
const SFX_COOLDOWN_MS: Record<SfxType, number> = {
  click: 75,
  wrench: 800, bark: 2000, bandage: 650, signal: 3400,
  build: 80,
  chop: 95,
  mine: 95,
  shoot: 75,
  bow: 85,
  charge: 85,
  hit: 75,
  ranged_hit: 80,
  footstep: 105,
  draft: 70,
  trade: 65,
  trap: 100,
  nuzzle: 3000,
  alert: 180,
  good: 110,
  droppod: 150,
  victory: 300,
  research: 180,
  downed: 160,
  mental_break: 200,
  milestone: 240,
  festival_toast: 650,
  tavern_lute: 550,
  forge_clink: 240,
  family_chime: 700,
  raider_horn: 1200,
};

// Repetitive foley receives subtle ±7% pitch variation so colonies never sound robotic
const PITCH_RANDOMIZED_SFX: ReadonlySet<SfxType> = new Set<SfxType>([
  'chop',
  'mine',
  'shoot',
  'bow',
  'ranged_hit',
  'footstep',
  'build',
  'hit',
  'charge',
  'forge_clink',
  'tavern_lute',
]);

// D-Dorian / A-Minor Frontier guitar voicings (Hz)
const PEACE_CHORDS: number[][] = [
  [146.83, 220.0, 293.66, 349.23, 440.0, 523.25], // Dm7 / Dm9
  [130.81, 196.0, 261.63, 329.63, 392.0, 493.88], // Cmaj7
  [110.0, 164.81, 220.0, 261.63, 329.63, 392.0], // Am7
  [98.0, 146.83, 196.0, 246.94, 293.66, 392.0], // G6
  [116.54, 174.61, 233.08, 293.66, 349.23, 440.0], // Bbmaj7
  [110.0, 164.81, 220.0, 277.18, 329.63, 440.0], // A7sus -> frontier resolve
];

// D-Phrygian / suspended brooding voicings for approaching threats & low-morale tension (Hz)
const TENSION_CHORDS: number[][] = [
  [146.83, 155.56, 220.0, 293.66, 329.63], // Dm(b9) frontier dread
  [130.81, 155.56, 196.0, 261.63, 311.13], // Cm / Eb brooding
  [116.54, 146.83, 174.61, 233.08, 293.66], // Bb dark open fifth
  [110.0, 146.83, 164.81, 220.0, 277.18], // A7sus4 dark resolve
];

const COMBAT_BASS_NOTES = [73.42, 73.42, 87.31, 73.42, 98.0, 87.31, 65.41, 73.42]; // D2, F2, G2, C2

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private modeGains: Record<MusicMode, GainNode> | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public muted = false;
  public musicMuted = false;

  private musicTimer: number | null = null;
  private musicMode: MusicMode = 'title';
  private isRaining = false;
  private isBackgrounded = false;
  private stepIdx = 0;
  private chordIdx = 0;
  private tensionChordIdx = 0;
  private unlocked = false;

  private lastPlayedMs: Partial<Record<SfxType, number>> = {};
  private unlockHandler: (() => void) | null = null;
  private unlockListenersAttached = false;
  private unlockAudioEl: HTMLAudioElement | null = null;
  private pendingTestCue: SfxType | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const mix = JSON.parse(window.localStorage.getItem('rimfront.mix.v1') || '{}');
        for (const name of ['effects','music','ambience'] as const) {
          if (Number.isFinite(mix[name])) this.levels[name] = Math.max(0, Math.min(1, mix[name]));
        }
        this.muted = mix.muted === true;
        this.musicMuted = mix.musicMuted === true;
      } catch { /* Defaults also work without storage. */ }
      this.unlockHandler = () => {
        this.ensureAudioAlive(true);
      };
      this.attachUnlockListeners();

      if (typeof document !== 'undefined') {
        this.isBackgrounded = Boolean(document.hidden);
        try {
          document.addEventListener?.('visibilitychange', this.handleVisibilityChange);
          document.addEventListener?.('resume', this.handleWindowFocus);
        } catch {
          // Ignore partial document mocks in headless/SSR environments
        }
      }
      try {
        window.addEventListener?.('pagehide', this.handlePageHide);
        window.addEventListener?.('pageshow', this.handlePageShow);
        window.addEventListener?.('focus', this.handleWindowFocus);
      } catch {
        // Ignore partial window mocks in headless/SSR environments
      }
    }
  }

  private enablePlaybackSession() {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as unknown as { audioSession?: { type?: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore WebKit/browser versions where audioSession is read-only or unavailable
    }
  }

  private kickHtmlAudioPlayback() {
    if (typeof document === 'undefined' || typeof Audio === 'undefined') return;
    try {
      if (!this.unlockAudioEl) {
        const el = new Audio(
          'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
        );
        (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        el.setAttribute?.('playsinline', 'true');
        el.setAttribute?.('webkit-playsinline', 'true');
        el.muted = false;
        el.volume = 0.01;
        this.unlockAudioEl = el;
      }
      this.unlockAudioEl.currentTime = 0;
      void this.unlockAudioEl.play()?.catch(() => {});
    } catch {
      // Ignore environments without HTMLAudioElement playback support
    }
  }

  private attachUnlockListeners() {
    if (typeof window === 'undefined' || this.unlockListenersAttached || !this.unlockHandler) {
      return;
    }
    try {
      window.addEventListener?.('pointerdown', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener?.('touchstart', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener?.('touchend', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener?.('click', this.unlockHandler, { passive: true, capture: true });
      window.addEventListener?.('keydown', this.unlockHandler, { passive: true, capture: true });
      this.unlockListenersAttached = true;
    } catch {
      // Ignore headless/restricted environments without EventTarget
    }
  }

  private detachUnlockListeners() {
    if (typeof window === 'undefined' || !this.unlockListenersAttached || !this.unlockHandler) {
      return;
    }
    try {
      window.removeEventListener?.('pointerdown', this.unlockHandler, { capture: true });
      window.removeEventListener?.('touchstart', this.unlockHandler, { capture: true });
      window.removeEventListener?.('touchend', this.unlockHandler, { capture: true });
      window.removeEventListener?.('click', this.unlockHandler, { capture: true });
      window.removeEventListener?.('keydown', this.unlockHandler, { capture: true });
    } catch {
      // Ignore
    }
    this.unlockListenersAttached = false;
  }

  private isCtxPaused(ctx: AudioContext | null): boolean {
    if (!ctx) return false;
    const st = ctx.state as string;
    return st === 'suspended' || st === 'interrupted';
  }

  private rampParam(param: AudioParam, target: number, tau: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(param.value, now);
      }
      param.setTargetAtTime(target, now, tau);
    } catch {
      try {
        param.value = target;
      } catch {
        // ignore
      }
    }
  }

  private handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this.suspendForBackground();
    } else {
      this.resumeFromBackground();
    }
  };

  private handlePageHide = () => {
    this.suspendForBackground();
  };

  private handlePageShow = () => {
    if (typeof document === 'undefined' || !document.hidden) {
      this.resumeFromBackground();
    }
  };

  private handleWindowFocus = () => {
    if (typeof document === 'undefined' || !document.hidden) {
      this.resumeFromBackground();
    }
  };

  private restoreTimer: number | null = null;
  private foregroundEpoch = 0;
  private requestPending = false;
  private unlockedOnce = false;
  private stalled = false;
  private notify = new Set<() => void>();
  private bank: FrontierAudio | null = null;
  private atmosphere: GainNode | null = null;
  private nearFire = false;
  private playedWelcome = false;
  public levels = { effects: .85, music: .65, ambience: .7 };

  public needsTap = () => this.stalled && !this.muted;
  public subscribe = (onChange: () => void) => {
    this.notify.add(onChange);
    return () => { this.notify.delete(onChange); };
  };

  private setStalled(next: boolean) {
    if (this.stalled === next) return;
    this.stalled = next;
    for (const cb of this.notify) cb();
  }

  private storeMix() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('rimfront.mix.v1', JSON.stringify({
        ...this.levels, muted: this.muted, musicMuted: this.musicMuted,
      }));
    } catch { /* Local storage can be unavailable in private mode. */ }
  }

  public volume(channel: keyof SoundManager['levels'], value: number) {
    if (!Number.isFinite(value)) return;
    this.levels[channel] = Math.max(0, Math.min(1, value));
    this.storeMix();
    this.syncGains();
  }

  public setCampfire(active: boolean) {
    if (this.nearFire === active) return;
    this.nearFire = active;
    this.syncScene();
  }

  private syncScene() {
    if (!this.bank || this.isBackgrounded || !this.ctx || this.ctx.state !== 'running') return;
    this.bank.setScene(this.nearFire && this.musicMode === 'peace' && !this.muted,
      this.musicMode === 'peace' && !this.musicMuted && !this.muted);
  }

  private clearProbe() {
    if (this.restoreTimer !== null && typeof window !== 'undefined') {
      try {
        window.clearTimeout?.(this.restoreTimer);
      } catch {
        // ignore
      }
    }
    this.restoreTimer = null;
  }

  private active(ctx: AudioContext) {
    if (ctx !== this.ctx || this.isBackgrounded || this.muted || ctx.state !== 'running') return;
    this.requestPending = false;
    this.unlockedOnce = true;
    this.syncGains();
    this.ensureRainLoop();
    this.syncScene();
    this.ensureMusicLoop();
    if (this.pendingTestCue) {
      const cue = this.pendingTestCue;
      this.pendingTestCue = null;
      delete this.lastPlayedMs[cue];
      this.play(cue);
    }
    // A browser may report running with a frozen audio clock after an app switch.
    // Keep listeners armed until the audio clock actually advances.
    this.probe(ctx);
  }

  private probe(ctx: AudioContext, second = false) {
    if (
      typeof window === 'undefined' ||
      typeof window.setTimeout !== 'function' ||
      this.restoreTimer !== null ||
      this.isBackgrounded ||
      this.muted
    ) {
      return;
    }
    const epoch = this.foregroundEpoch;
    const start = ctx.currentTime;
    this.restoreTimer = window.setTimeout(() => {
      this.restoreTimer = null;
      if (epoch !== this.foregroundEpoch || this.ctx !== ctx || this.isBackgrounded || this.muted) return;
      if (ctx.state === 'running' && ctx.currentTime > start + .005) {
        this.requestPending = false;
        this.detachUnlockListeners();
        this.setStalled(false);
        return;
      }
      this.attachUnlockListeners();
      this.requestPending = false;
      if (second) {
        this.setStalled(true);
        this.stopMusicLoop();
        return;
      }
      this.probe(ctx, true);
      if (ctx.state === 'running') {
        // One bounded soft reset for a stalled clock. Never create a second
        // graph without user activation. A suspended promise can hang indefinitely.
        try {
          const p = ctx.suspend();
          if (p && typeof p.then === 'function') {
            void p.then(() => {
              if (epoch === this.foregroundEpoch && ctx === this.ctx && !this.isBackgrounded && !this.muted)
                this.requestResume(ctx);
            }).catch(() => {});
          }
        } catch {
          // ignore
        }
      } else if (this.isCtxPaused(ctx)) {
        this.requestResume(ctx);
      }
    }, second ? 850 : 520);
  }

  private requestResume(ctx: AudioContext, gesture = false) {
    if (ctx !== this.ctx || this.isBackgrounded || this.muted) return;
    if (ctx.state === 'running') { this.active(ctx); return; }
    if (!this.isCtxPaused(ctx)) return;
    this.attachUnlockListeners();
    this.probe(ctx);
    if (this.requestPending && !gesture) return;
    const epoch = this.foregroundEpoch;
    this.requestPending = true;
    // Invoke synchronously in the activation event, even after an earlier
    // attempt without activation is still pending.
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        void p.then(() => {
          if (epoch !== this.foregroundEpoch || ctx !== this.ctx) return;
          this.requestPending = false;
          this.active(ctx);
        }).catch(() => {
          if (epoch !== this.foregroundEpoch || ctx !== this.ctx) return;
          this.requestPending = false;
          if (ctx.state !== 'running') this.attachUnlockListeners();
        });
      } else {
        this.requestPending = false;
        if ((ctx.state as string) === 'running') this.active(ctx);
      }
    } catch {
      this.requestPending = false;
      this.attachUnlockListeners();
    }
  }

  /**
   * Mobile/iOS WebAudio resilience guard: safely recovers from `suspended`,
   * `interrupted`, `closed`, or stalled states on visibility return or user gesture.
   * Never throws in headless, SSR, or restricted WebView environments.
   */
  public ensureAudioAlive(fromUserGesture = false): boolean {
    try {
      if (typeof document !== 'undefined' && document.hidden === false && this.isBackgrounded) {
        this.isBackgrounded = false;
      }
      if (this.muted || this.isBackgrounded || typeof window === 'undefined') {
        return false;
      }
      if (this.stalled) {
        if (fromUserGesture) {
          return this.repairAudio();
        }
        this.attachUnlockListeners();
        if (this.ctx && this.isCtxPaused(this.ctx)) {
          this.requestResume(this.ctx, false);
        }
        return false;
      }
      const ctx = this.ctx;
      if (!ctx || (ctx.state as string) === 'closed') {
        if (fromUserGesture) {
          return this.unlock();
        }
        this.attachUnlockListeners();
        if (this.unlockedOnce) this.setStalled(true);
        return false;
      }
      if (ctx.state === 'running') {
        if (!this.unlockedOnce) {
          this.active(ctx);
        } else {
          this.syncGains();
          if (!this.musicMuted && this.musicTimer === null) {
            this.ensureMusicLoop();
          }
        }
        return true;
      }
      if (this.isCtxPaused(ctx)) {
        this.attachUnlockListeners();
        if (fromUserGesture) {
          this.enablePlaybackSession();
          this.kickHtmlAudioPlayback();
          try {
            const buf = ctx.createBuffer(1, 1, 22050);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
            this.unlocked = true;
          } catch {
            // ignore silent buffer kick failures
          }
          this.requestResume(ctx, true);
        } else {
          this.requestResume(ctx, false);
        }
        return (ctx.state as string) === 'running';
      }
      return false;
    } catch {
      return false;
    }
  }

  private suspendForBackground() {
    if (this.isBackgrounded) return;
    this.isBackgrounded = true;
    this.foregroundEpoch++;
    this.requestPending = false;
    this.pendingTestCue = null;
    this.clearProbe();
    this.stopMusicLoop();
    this.bank?.clearEffects();
    this.unlocked = false;
    this.attachUnlockListeners();
    if (this.masterGain) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.ctx?.currentTime ?? 0);
        this.masterGain.gain.value = 0;
      } catch {
        // ignore
      }
    }
    if (this.ctx?.state === 'running') {
      try {
        void this.ctx.suspend()?.catch?.(() => {});
      } catch {
        // ignore
      }
    }
  }

  private resumeFromBackground() {
    this.isBackgrounded = false;
    if (this.muted) return;
    this.ensureAudioAlive(false);
  }

  private lastRepair = -Infinity;

  public repairAudio(testCue?: SfxType): boolean {
    if (typeof document !== 'undefined' && document.hidden === false && this.isBackgrounded) {
      this.isBackgrounded = false;
    }
    if (this.muted || this.isBackgrounded || typeof window === 'undefined') return false;
    if (testCue) this.pendingTestCue = testCue;
    this.enablePlaybackSession();
    this.kickHtmlAudioPlayback();
    // Pointer capture and the settings button may receive the same tap.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.stalled && this.ctx && now - this.lastRepair < 300) {
      const running = this.unlock();
      if (running && this.pendingTestCue) {
        const cue = this.pendingTestCue;
        this.pendingTestCue = null;
        delete this.lastPlayedMs[cue];
        this.play(cue);
      }
      return running;
    }
    this.lastRepair = now;
    const previous = this.ctx;
    if (previous) {
      previous.onstatechange = null;
      try {
        this.masterGain?.disconnect();
      } catch {
        // ignore
      }
      this.resetGraphRefs();
      if ((previous.state as string) !== 'closed') {
        try {
          void previous.close()?.catch?.(() => {});
        } catch {
          // ignore
        }
      }
    }
    this.setStalled(false);
    return this.unlock();
  }

  public playDirectTestChime(): void {
    if (this.muted || this.isBackgrounded) return;
    this.repairAudio('signal');
    if (typeof Audio !== 'undefined' && !this.muted && this.levels.effects > 0) {
      try {
        const rawBase =
          (typeof import.meta !== 'undefined' &&
            (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
          '/';
        const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
        const el = new Audio(`${base}audio/latch.wav`);
        (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        el.setAttribute?.('playsinline', 'true');
        el.setAttribute?.('webkit-playsinline', 'true');
        el.muted = false;
        el.volume = Math.min(1, Math.max(0.25, this.levels.effects * 0.6));
        void el.play()?.catch(() => {});
      } catch {
        // Ignore HTMLAudioElement playback errors in restricted environments
      }
    }
  }

  public getDiagnosticStatus(): { state: string; playbackSession: string; muted: boolean } {
    let playbackSession = 'unavailable';
    if (typeof navigator !== 'undefined') {
      try {
        const nav = navigator as unknown as { audioSession?: { type?: string } };
        if (nav.audioSession && typeof nav.audioSession.type === 'string') {
          playbackSession = nav.audioSession.type;
        }
      } catch {
        playbackSession = 'unavailable';
      }
    }
    const state = this.muted
      ? 'muted'
      : this.stalled
        ? 'stalled'
        : this.ctx
          ? (this.ctx.state as string)
          : 'uninitialized';
    return {
      state,
      playbackSession,
      muted: this.muted,
    };
  }

  private resetGraphRefs() {
    this.foregroundEpoch++;
    this.requestPending = false;
    this.clearProbe();
    this.playedWelcome ||= this.bank?.playedTheme ?? false;
    this.bank?.dispose();
    this.bank = null;
    this.atmosphere = null;
    this.stopMusicLoop();
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.modeGains = null;
    this.rainGain = null;
    this.rainSource = null;
    this.noiseBuffer = null;
    this.unlocked = false;
  }

  private initGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx && (this.ctx.state as string) === 'closed') {
      this.resetGraphRefs();
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Auto-recover from mid-game OS interruptions (iOS Safari 'interrupted', calls, Bluetooth, tab throttling)
      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        const st = ctx.state as string;
        if (st === 'closed') {
          this.resetGraphRefs();
          this.attachUnlockListeners();
          if (this.unlockedOnce && !this.muted && !this.isBackgrounded) this.setStalled(true);
        } else if (st !== 'running') {
          this.stopMusicLoop();
          this.attachUnlockListeners();
          if (!this.isBackgrounded && !this.muted && this.unlockedOnce && !this.stalled)
            this.requestResume(ctx);
        } else if (this.isBackgrounded) {
          // A pending resume may complete after pagehide.
          void ctx.suspend().catch(() => {});
        } else {
          this.active(ctx);
        }
      };

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.levels.effects;

      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicMuted ? 0 : .65 * this.levels.music;

      // Dedicated per-mode sub-buses allow click-free crossfades between soundtrack states
      this.modeGains = {
        title: ctx.createGain(),
        peace: ctx.createGain(),
        tension: ctx.createGain(),
        combat: ctx.createGain(),
      };
      for (const mode of ALL_MUSIC_MODES) {
        this.modeGains[mode].gain.value = mode === this.musicMode ? 1 : 0;
        this.modeGains[mode].connect(this.musicGain);
      }

      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;

      this.sfxGain.connect(compressor);
      this.musicGain.connect(compressor);
      this.atmosphere = ctx.createGain();
      this.atmosphere.gain.value = this.levels.ambience;
      this.rainGain.connect(this.atmosphere);
      this.atmosphere.connect(compressor);
      this.bank = new FrontierAudio(ctx, this.sfxGain, this.musicGain, this.atmosphere);
      this.bank.playedTheme = this.playedWelcome;
      compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // Pre-generate 2 seconds of white noise for gunshots, impacts, footsteps, rain & drop pods
      const length = ctx.sampleRate * 2;
      this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return this.ctx;
  }

  public unlock(): boolean {
    if (this.muted || this.isBackgrounded) return false;
    this.enablePlaybackSession();
    if (this.stalled) return this.repairAudio();
    if (this.unlocked && this.ctx?.state === 'running' && this.unlockedOnce) return true;
    this.kickHtmlAudioPlayback();
    let ctx: AudioContext | null;
    try { ctx = this.initGraph(); }
    catch {
      const partial = this.ctx;
      this.resetGraphRefs();
      if (partial) void partial.close().catch(() => {});
      this.attachUnlockListeners();
      this.setStalled(true);
      return false;
    }
    if (!ctx) return false;

    if (!this.unlocked) {
      try {
        // 1-sample silent buffer unlocks iOS Safari WebAudio reliably
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // ignore
      }
    }

    this.requestResume(ctx, true);
    return ctx.state === 'running';
  }

  public isAudioRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running' && !this.stalled && !this.muted && !this.isBackgrounded);
  }

  public setMuted(m: boolean) {
    this.muted = m;
    this.storeMix();
    if (m) {
      this.foregroundEpoch++;
      this.requestPending = false;
      this.pendingTestCue = null;
      this.clearProbe();
      this.setStalled(false);
      this.stopMusicLoop();
      this.bank?.clearEffects();
      this.unlocked = false;
    } else {
      this.unlock();
    }
    this.syncGains();
    this.syncScene();
  }

  public setMusicMuted(m: boolean) {
    this.musicMuted = m;
    this.storeMix();
    if (m) this.stopMusicLoop();
    else if (!this.muted && !this.isBackgrounded) {
      this.unlock();
      if (this.isAudioRunning()) this.ensureMusicLoop();
    }
    this.syncGains();
    this.syncScene();
  }

  public setMusicMode(mode: MusicMode) {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.stepIdx = 0;
    this.syncMusicModeGains();
    this.syncScene();
  }

  public setRaining(raining: boolean) {
    // CRITICAL: Early-return prevents 60fps AudioParam timeline flooding from the RAF loop!
    if (this.isRaining === raining) return;
    this.isRaining = raining;
    if (this.ctx && this.rainGain) {
      const target = raining ? 0.14 : 0;
      this.rampParam(this.rainGain.gain, target, 0.45);
    }
  }

  private syncMusicModeGains() {
    if (!this.ctx || !this.modeGains) return;
    for (const mode of ALL_MUSIC_MODES) {
      const isActive = mode === this.musicMode;
      const tau = isActive ? (mode === 'combat' ? 0.22 : 0.38) : 0.35;
      this.rampParam(this.modeGains[mode].gain, isActive ? 1 : 0, tau);
    }
  }

  private syncGains() {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.rainGain) return;
    this.rampParam(this.masterGain.gain, this.muted || this.isBackgrounded ? 0 : 0.85, 0.04);
    this.rampParam(this.musicGain.gain, this.musicMuted ? 0 : .65 * this.levels.music, 0.08);
    if (this.sfxGain) this.rampParam(this.sfxGain.gain, this.levels.effects, 0.04);
    if (this.atmosphere) this.rampParam(this.atmosphere.gain, this.levels.ambience, 0.08);
    this.rampParam(this.rainGain.gain, this.isRaining ? .14 : 0, .35);
    this.syncMusicModeGains();
  }

  private ensureRainLoop() {
    if (!this.ctx || !this.noiseBuffer || !this.rainGain || this.rainSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.65;

      src.connect(filter);
      filter.connect(this.rainGain);
      src.onended = () => {
        if (this.rainSource === src) {
          this.rainSource = null;
        }
      };
      src.start();
      this.rainSource = src;
    } catch {
      this.rainSource = null;
    }
  }

  private ensureMusicLoop() {
    if (this.muted || this.musicMuted || this.musicTimer !== null || this.isBackgrounded || typeof window === 'undefined') return;
    // Play an immediate gentle opening note shortly after unlock
    this.tickMusic();
    this.musicTimer = window.setInterval(() => {
      this.tickMusic();
    }, 460);
  }

  private stopMusicLoop() {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playAcousticGuitarNote(
    freq: number,
    time: number,
    duration: number,
    volume: number,
    dest?: AudioNode
  ) {
    const target = dest ?? this.musicGain;
    if (!this.ctx || !target) return;
    // Two slightly detuned oscillators + warm low-pass envelope for western acoustic guitar timbre
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.002, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2800, freq * 5.2), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(380, freq * 1.4),
      time + duration * 0.85
    );
    filter.Q.value = 1.2;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(volume * 0.35, time + duration * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.22;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(target);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.04);
    osc2.stop(time + duration + 0.04);
  }

  private playWarmPad(
    freqs: number[],
    time: number,
    duration: number,
    volume: number,
    dest?: AudioNode
  ) {
    const target = dest ?? this.musicGain;
    if (!this.ctx || !target) return;
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, time);

      filter.type = 'lowpass';
      filter.frequency.value = 620;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.7);
      gain.gain.setValueAtTime(volume * 0.85, time + duration - 0.8);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(target);

      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  private playTensionPulse(time: number, strong: boolean, dest?: AudioNode) {
    const target = dest ?? this.musicGain;
    if (!this.ctx || !target) return;
    // Muted frontier heartbeat pulse for low-intensity dread
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(strong ? 78 : 66, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.22);

    filter.type = 'lowpass';
    filter.frequency.value = 180;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(strong ? 0.24 : 0.14, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(target);

    osc.start(time);
    osc.stop(time + 0.27);
  }

  private playCombatDrum(time: number, accent: boolean, dest?: AudioNode) {
    const target = dest ?? this.musicGain;
    if (!this.ctx || !target) return;
    // Deep tribal/frontier war drum
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 115 : 88, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(accent ? 0.34 : 0.2, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    osc.connect(gain);
    gain.connect(target);
    osc.start(time);
    osc.stop(time + 0.2);

    if (accent && this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.12, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(target);
      n.start(time);
      n.stop(time + 0.09);
    }
  }

  private tickMusic() {
    if (this.bank?.playingWelcome || this.stalled) return;
    if (this.muted || this.musicMuted || this.isBackgrounded || !this.ctx) {
      return;
    }
    if (this.ctx.state !== 'running') {
      if (this.isCtxPaused(this.ctx)) {
        this.attachUnlockListeners();
      }
      return;
    }
    try {
      const now = this.ctx.currentTime + 0.02;
      const bus = this.modeGains?.[this.musicMode] ?? this.musicGain ?? undefined;

      if (this.musicMode === 'combat') {
        // Driving frontier raid pulse
        const beat = this.stepIdx % 8;
        this.playCombatDrum(now, beat === 0 || beat === 3 || beat === 6, bus);
        const bassNote = COMBAT_BASS_NOTES[beat];
        this.playAcousticGuitarNote(bassNote * 2, now, 0.35, 0.22, bus);
        if (beat % 2 === 0) {
          this.playAcousticGuitarNote(bassNote * 3, now + 0.22, 0.24, 0.14, bus);
        }
        if (beat === 0) {
          this.playWarmPad([146.83, 174.61, 220.0], now, 3.2, 0.06, bus);
        }
        this.stepIdx++;
        return;
      }

      if (this.musicMode === 'tension') {
        // Brooding frontier dread — sparse Phrygian plucks & low heartbeat drone
        const chord = TENSION_CHORDS[this.tensionChordIdx % TENSION_CHORDS.length];
        const barStep = this.stepIdx % 8;

        if (barStep === 0) {
          this.playWarmPad([chord[0] * 0.5, chord[2]], now, 3.6, 0.08, bus);
          this.playTensionPulse(now, true, bus);
          this.playAcousticGuitarNote(chord[0], now, 2.0, 0.18, bus);
        } else if (barStep === 2) {
          this.playAcousticGuitarNote(chord[1] * 2, now, 1.5, 0.11, bus);
        } else if (barStep === 4) {
          this.playTensionPulse(now, false, bus);
          this.playAcousticGuitarNote(chord[3], now, 1.7, 0.14, bus);
        } else if (barStep === 6) {
          if (Math.random() < 0.7) {
            this.playAcousticGuitarNote(chord[4], now, 1.5, 0.12, bus);
          }
        } else if (barStep === 7) {
          if (Math.random() < 0.45) {
            this.playAcousticGuitarNote(chord[1] * 4, now, 1.4, 0.075, bus);
          }
          this.tensionChordIdx = (this.tensionChordIdx + 1) % TENSION_CHORDS.length;
        }

        this.stepIdx++;
        return;
      }

      // Peaceful / Title RimFront Space-Western Acoustic Guitar Picking
      const chord = PEACE_CHORDS[this.chordIdx % PEACE_CHORDS.length];
      const barStep = this.stepIdx % 8;

      if (barStep === 0) {
        // Warm atmospheric frontier pad + root bass pluck
        this.playWarmPad(
          [chord[0], chord[2]],
          now,
          3.5,
          this.musicMode === 'title' ? 0.09 : 0.065,
          bus
        );
        this.playAcousticGuitarNote(chord[0], now, 2.2, 0.24, bus);
        this.playAcousticGuitarNote(chord[2], now + 0.04, 1.8, 0.15, bus);
      } else if (barStep === 1) {
        this.playAcousticGuitarNote(chord[3], now, 1.5, 0.16, bus);
      } else if (barStep === 2) {
        this.playAcousticGuitarNote(chord[4], now, 1.6, 0.17, bus);
      } else if (barStep === 3) {
        // Gentle rest or soft inner string
        if (Math.random() < 0.65) {
          this.playAcousticGuitarNote(chord[1], now, 1.3, 0.13, bus);
        }
      } else if (barStep === 4) {
        this.playAcousticGuitarNote(chord[5], now, 1.9, 0.18, bus);
      } else if (barStep === 5) {
        this.playAcousticGuitarNote(chord[3], now, 1.4, 0.14, bus);
      } else if (barStep === 6) {
        if (Math.random() < 0.75) {
          this.playAcousticGuitarNote(chord[2], now, 1.5, 0.15, bus);
        }
      } else if (barStep === 7) {
        // Subtle high-string frontier lead note on rare beats
        if (Math.random() < 0.55) {
          this.playAcousticGuitarNote(chord[4] * 1.5, now, 1.6, 0.11, bus);
        }
        this.chordIdx = (this.chordIdx + 1) % PEACE_CHORDS.length;
      }

      this.stepIdx++;
    } catch {
      // Never let a single WebAudio scheduling glitch halt the music loop
    }
  }

  private playNoiseBurst(
    now: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    volume: number,
    q = 1
  ) {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freq), now);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.004, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 0.8);
    src.stop(now + duration + 0.02);
  }

  private playTone(
    now: number,
    oscType: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    delay = 0
  ) {
    if (!this.ctx || !this.sfxGain) return;
    const t = now + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    const attack = Math.min(0.004, duration * 0.15);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, t + Math.max(attack + 0.008, duration));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.025);
  }

  private playBrassPulse(
    time: number,
    freq: number,
    duration: number,
    volume: number,
    dest?: AudioNode
  ) {
    const target = dest ?? this.sfxGain;
    if (!this.ctx || !target) return;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const subGain = this.ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    sub.type = 'triangle';
    const safeFreq = Math.max(40, freq);
    oscA.frequency.setValueAtTime(safeFreq, time);
    oscB.frequency.setValueAtTime(safeFreq * 1.006, time);
    sub.frequency.setValueAtTime(Math.max(30, safeFreq * 0.5), time);

    filter.type = 'lowpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(safeFreq * 1.6, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.min(1800, safeFreq * 4.1),
      time + Math.min(0.11, duration * 0.32)
    );
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(140, safeFreq * 1.7),
      time + duration
    );

    const attack = Math.min(0.065, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.setValueAtTime(volume * 0.85, time + Math.max(attack + 0.02, duration * 0.68));
    gain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

    subGain.gain.value = 0.42;

    oscA.connect(filter);
    oscB.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(target);

    oscA.start(time);
    oscB.start(time);
    sub.start(time);
    oscA.stop(time + duration + 0.04);
    oscB.stop(time + duration + 0.04);
    sub.stop(time + duration + 0.04);
  }

  public play(type: SfxType) {
    if (this.muted || this.isBackgrounded) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cooldown = SFX_COOLDOWN_MS[type] ?? 0;
    const lastMs = this.lastPlayedMs[type] ?? -Infinity;
    if (cooldown > 0 && nowMs - lastMs < cooldown) {
      return;
    }
    const ctx = this.ctx;
    if (!ctx || this.stalled || ctx.state !== 'running') {
      if (ctx && this.isCtxPaused(ctx) && this.unlockedOnce && !this.stalled) {
        this.ensureAudioAlive(false);
      } else {
        this.attachUnlockListeners();
      }
      return;
    }
    this.lastPlayedMs[type] = nowMs;
    const now = ctx.currentTime;
    const p = PITCH_RANDOMIZED_SFX.has(type) ? 1 + (Math.random() * 2 - 1) * 0.07 : 1;
    try {
    // The reply motif or a distress call gets a brief gap in the music.
    // Volume changes cancel this automation in syncGains.
    if ((type === 'signal' || type === 'downed' || type === 'alert' || type === 'raider_horn') &&
        this.musicGain && !this.musicMuted && this.levels.effects > 0) {
      const base = this.levels.music * .65;
      this.rampParam(this.musicGain.gain, base * .42, .035);
      this.musicGain.gain.setTargetAtTime(
        base,
        now + (type === 'signal' ? 1.5 : type === 'raider_horn' ? 0.95 : 0.55),
        .36
      );
    }
    if (this.bank?.play(type, p)) return;
    switch (type) {
      case 'click':
        this.playTone(now, 'triangle', 680, 340, 0.045, 0.22);
        this.playNoiseBurst(now, 0.02, 'highpass', 2200, 0.08);
        break;

      case 'build':
        // Double hammer wood/steel tap
        this.playTone(now, 'triangle', 220 * p, 120 * p, 0.07, 0.28);
        this.playNoiseBurst(now, 0.045, 'bandpass', 900 * p, 0.22, 1.5);
        this.playTone(now, 'triangle', 320 * p, 210 * p, 0.09, 0.24, 0.065);
        this.playNoiseBurst(now + 0.065, 0.05, 'bandpass', 1200 * p, 0.18, 1.5);
        break;

      case 'chop':
        // Crisp axe-into-wood thwack
        this.playTone(now, 'triangle', 190 * p, 68 * p, 0.08, 0.24);
        this.playNoiseBurst(now, 0.06, 'bandpass', 720 * p, 0.26, 1.4);
        break;

      case 'wrench':
      case 'mine':
        // Metallic pickaxe clang + stone chip
        this.playTone(now, 'triangle', 1420 * p, 980 * p, 0.09, 0.18);
        this.playTone(now, 'sine', 2180 * p, 1850 * p, 0.07, 0.12);
        this.playNoiseBurst(now, 0.05, 'highpass', 1800 * p, 0.16);
        break;

      case 'shoot':
        // Punchy gunshot crack + low barrel thump
        this.playNoiseBurst(now, 0.11, 'bandpass', 1350 * p, 0.38, 0.8);
        this.playTone(now, 'sawtooth', 260 * p, 58 * p, 0.11, 0.26);
        break;

      case 'bow':
        // Taut bowstring twang + airy arrow fletching whoosh
        this.playTone(now, 'triangle', 310 * p, 145 * p, 0.13, 0.24);
        this.playTone(now, 'sawtooth', 620 * p, 290 * p, 0.07, 0.09);
        this.playNoiseBurst(now + 0.012, 0.095, 'bandpass', 2100 * p, 0.18, 1.8);
        break;

      case 'charge':
        // Sci-fi RimFront Charge Rifle plasma snap
        this.playNoiseBurst(now, 0.08, 'highpass', 2600 * p, 0.24);
        this.playTone(now, 'sawtooth', 1240 * p, 260 * p, 0.13, 0.24);
        this.playTone(now, 'sine', 520 * p, 140 * p, 0.14, 0.2);
        break;

      case 'hit':
        this.playNoiseBurst(now, 0.07, 'lowpass', 750 * p, 0.28);
        this.playTone(now, 'sawtooth', 165 * p, 52 * p, 0.09, 0.24);
        break;

      case 'ranged_hit':
        // Sharp projectile impact crack + dense body thud
        this.playNoiseBurst(now, 0.045, 'bandpass', 1850 * p, 0.28, 1.3);
        this.playTone(now, 'triangle', 210 * p, 62 * p, 0.085, 0.26);
        this.playTone(now, 'sine', 920 * p, 340 * p, 0.055, 0.1);
        break;

      case 'footstep':
        // Subtle earthy boot step on frontier terrain
        this.playNoiseBurst(now, 0.032, 'bandpass', 620 * p, 0.085, 1.1);
        this.playTone(now, 'sine', 115 * p, 52 * p, 0.038, 0.075);
        break;

      case 'draft':
        // Crisp tactical readiness double-chime
        this.playTone(now, 'triangle', 392, 392, 0.08, 0.26);
        this.playTone(now, 'triangle', 587.33, 587.33, 0.14, 0.28, 0.065);
        this.playNoiseBurst(now, 0.03, 'highpass', 2400, 0.1);
        break;

      case 'trade':
        // Silver coin clink
        this.playTone(now, 'sine', 1318.5, 1318.5, 0.12, 0.24);
        this.playTone(now, 'sine', 1760, 1760, 0.18, 0.26, 0.06);
        this.playTone(now, 'triangle', 2093, 2093, 0.2, 0.18, 0.12);
        break;

      case 'alert':
        // Urgent RimFront red-alert alarm
        this.playTone(now, 'sawtooth', 440, 440, 0.14, 0.28);
        this.playTone(now, 'sawtooth', 349.23, 349.23, 0.14, 0.28, 0.15);
        this.playTone(now, 'sawtooth', 440, 415, 0.24, 0.3, 0.3);
        break;

      case 'bandage':
      case 'good':
        // Warm frontier major strum
        this.playTone(now, 'triangle', 440, 440, 0.22, 0.22);
        this.playTone(now, 'triangle', 554.37, 554.37, 0.25, 0.22, 0.065);
        this.playTone(now, 'triangle', 659.25, 659.25, 0.32, 0.24, 0.13);
        break;

      case 'research':
        // Crisp frontier-tech crystalline discovery arpeggio
        this.playTone(now, 'triangle', 587.33, 587.33, 0.18, 0.2);
        this.playTone(now, 'triangle', 739.99, 739.99, 0.2, 0.2, 0.055);
        this.playTone(now, 'triangle', 880, 880, 0.24, 0.22, 0.11);
        this.playTone(now, 'sine', 1174.66, 1174.66, 0.36, 0.22, 0.165);
        this.playTone(now, 'sine', 2349.32, 2349.32, 0.32, 0.08, 0.165);
        this.playNoiseBurst(now + 0.165, 0.04, 'highpass', 3600, 0.05);
        break;

      case 'signal':
      case 'milestone':
        // Warm celebratory colony achievement flourish
        this.playTone(now, 'triangle', 293.66, 293.66, 0.42, 0.22);
        this.playTone(now, 'triangle', 440, 440, 0.32, 0.22, 0.06);
        this.playTone(now, 'triangle', 587.33, 587.33, 0.36, 0.24, 0.12);
        this.playTone(now, 'triangle', 739.99, 739.99, 0.44, 0.24, 0.19);
        this.playTone(now, 'sine', 880, 880, 0.52, 0.22, 0.26);
        this.playTone(now, 'sine', 1479.98, 1479.98, 0.4, 0.1, 0.26);
        break;

      case 'downed':
        // Somber low collapse thud + descending minor horn cue
        this.playNoiseBurst(now, 0.09, 'lowpass', 480, 0.24);
        this.playTone(now, 'triangle', 329.63, 220, 0.26, 0.26);
        this.playTone(now, 'sawtooth', 164.81, 110, 0.34, 0.14, 0.06);
        this.playTone(now, 'sine', 220, 146.83, 0.38, 0.2, 0.18);
        break;

      case 'mental_break':
        // Unsettling dissonant frontier psychological sting
        this.playTone(now, 'triangle', 293.66, 277.18, 0.34, 0.22);
        this.playTone(now, 'sawtooth', 415.3, 392, 0.28, 0.14);
        this.playTone(now, 'sine', 587.33, 415.3, 0.36, 0.16, 0.07);
        this.playNoiseBurst(now, 0.22, 'bandpass', 1500, 0.12, 3.2);
        break;

      case 'trap':
        this.playNoiseBurst(now, 0.12, 'bandpass', 1100, 0.34, 1.0);
        this.playTone(now, 'sawtooth', 480, 62, 0.16, 0.32);
        break;

      case 'bark':
      case 'nuzzle':
        this.playTone(now, 'sine', 440, 660, 0.11, 0.2);
        this.playTone(now, 'sine', 660, 784, 0.1, 0.16, 0.08);
        break;

      case 'droppod':
        // Reentry fire whoosh + heavy orbital touchdown thud
        this.playNoiseBurst(now, 0.36, 'lowpass', 950, 0.42);
        this.playTone(now, 'triangle', 155, 28, 0.42, 0.42);
        this.playTone(now, 'sawtooth', 95, 34, 0.3, 0.24, 0.04);
        break;

      case 'victory':
        this.playTone(now, 'triangle', 523.25, 523.25, 0.22, 0.28);
        this.playTone(now, 'triangle', 659.25, 659.25, 0.24, 0.28, 0.11);
        this.playTone(now, 'triangle', 783.99, 783.99, 0.28, 0.3, 0.22);
        this.playTone(now, 'triangle', 1046.5, 1046.5, 0.65, 0.34, 0.34);
        break;

      case 'festival_toast': {
        // Warm acoustic D-major triad chime + delicate festive glass-clink shimmer
        const sfxBus = this.sfxGain ?? undefined;
        this.playAcousticGuitarNote(293.66, now, 0.62, 0.16, sfxBus);
        this.playAcousticGuitarNote(369.99, now + 0.055, 0.66, 0.15, sfxBus);
        this.playAcousticGuitarNote(440.0, now + 0.11, 0.72, 0.16, sfxBus);
        this.playTone(now, 'sine', 587.33, 587.33, 0.56, 0.13, 0.165);
        this.playTone(now, 'sine', 1760.0, 1752.0, 0.16, 0.065, 0.02);
        break;
      }

      case 'tavern_lute': {
        // Gentle plucked open frontier fifth (A3 -> E4) with warm wood resonance
        const sfxBus = this.sfxGain ?? undefined;
        this.playAcousticGuitarNote(220.0 * p, now, 0.64, 0.15, sfxBus);
        this.playAcousticGuitarNote(329.63 * p, now + 0.085, 0.76, 0.135, sfxBus);
        this.playTone(now, 'sine', 440.0 * p, 440.0 * p, 0.42, 0.065, 0.16);
        break;
      }

      case 'forge_clink':
        // Crisp damped metallic anvil ring (inharmonic partials + brief hammer tap)
        this.playNoiseBurst(now, 0.022, 'bandpass', 2600 * p, 0.13, 2.2);
        this.playTone(now, 'triangle', 1080 * p, 1065 * p, 0.19, 0.14);
        this.playTone(now, 'sine', 2570 * p, 2545 * p, 0.14, 0.095);
        this.playTone(now, 'sine', 4040 * p, 3990 * p, 0.085, 0.05);
        break;

      case 'family_chime':
        // Gentle warm hearth bell for kinship, marriage, and child milestones (G4 -> B4 -> D5)
        this.playTone(now, 'sine', 392.0, 392.0, 0.54, 0.15);
        this.playTone(now, 'triangle', 784.0, 784.0, 0.32, 0.055);
        this.playTone(now, 'sine', 493.88, 493.88, 0.58, 0.145, 0.11);
        this.playTone(now, 'sine', 587.33, 587.33, 0.72, 0.165, 0.22);
        this.playTone(now, 'sine', 1174.66, 1174.66, 0.46, 0.055, 0.22);
        break;

      case 'raider_horn': {
        // Low brassy frontier warning pulse (resonant D3 -> deep A2 warhorn fifth)
        const sfxBus = this.sfxGain ?? undefined;
        this.playBrassPulse(now, 146.83, 0.34, 0.19, sfxBus);
        this.playBrassPulse(now + 0.3, 110.0, 0.62, 0.23, sfxBus);
        this.playNoiseBurst(now, 0.22, 'bandpass', 420, 0.06, 1.4);
        break;
      }
      }
    } catch {
      // Ignore transient WebAudio scheduling errors during OS focus transitions
    }
  }
}

export const sound = new SoundManager();
