export type SfxType =
  | 'click'
  | 'deploy'
  | 'hit'
  | 'magic_fire'
  | 'magic_lightning'
  | 'magic_frost'
  | 'magic_poison'
  | 'pure_hit'
  | 'shield_block'
  | 'dodge'
  | 'immune'
  | 'reflect'
  | 'heal'
  | 'buff'
  | 'debuff'
  | 'death'
  | 'exile'
  | 'resurrect'
  | 'hero_hit'
  | 'flip'
  | 'summon_epic'
  | 'summon_legendary'
  | 'upgrade'
  | 'salvage'
  | 'thief_alert'
  | 'rival_legendary'
  | 'level_up'
  | 'victory'
  | 'defeat';

const DEFAULT_SFX_VOLUME = 0.7;
const BATTLE_TURN_STAGGER_SECONDS = 0.095;
const MAX_BATTLE_TURN_CUES = 4;

let globalSfxVolume = DEFAULT_SFX_VOLUME;
let audioCtx: AudioContext | null = null;
let cachedCtxCtor: typeof AudioContext | null = null;
const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();

function clampVolume(volume: number, fallback = 0): number {
  if (!Number.isFinite(volume)) return fallback;
  return Math.min(1, Math.max(0, volume));
}

export function setGlobalSfxVolume(volume: number): void {
  globalSfxVolume = clampVolume(volume, DEFAULT_SFX_VOLUME);
}

export function getGlobalSfxVolume(): number {
  return globalSfxVolume;
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx || cachedCtxCtor !== Ctx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
    cachedCtxCtor = Ctx;
  }
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
  const cached = noiseBufferCache.get(ctx);
  if (cached) return cached;
  if (typeof ctx.createBuffer !== 'function') return null;

  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * 1.5));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

interface ToneOptions {
  freq: number;
  endFreq?: number;
  duration: number;
  type: OscillatorType;
  gainPeak: number;
  delay?: number;
  attack?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
}

function playTone(ctx: AudioContext, volumeScale: number, opts: ToneOptions): void {
  const start = ctx.currentTime + (opts.delay ?? 0);
  const duration = Math.max(0.02, opts.duration);
  const attack = Math.min(duration * 0.45, opts.attack ?? 0.012);
  const peak = Math.max(0.0002, opts.gainPeak * volumeScale);

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(Math.max(20, opts.freq), start);
  if (opts.endFreq !== undefined && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), start + duration);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  if (opts.filterType && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    const fStart = Math.max(40, opts.filterFreq ?? 1800);
    filter.frequency.setValueAtTime(fStart, start);
    if (opts.filterEndFreq !== undefined && opts.filterEndFreq !== fStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.filterEndFreq),
        start + duration
      );
    }
    if (opts.filterQ !== undefined) {
      filter.Q.setValueAtTime(opts.filterQ, start);
    }
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.025);
}

interface NoiseOptions {
  duration: number;
  gainPeak: number;
  filterType: BiquadFilterType;
  filterFreq: number;
  filterEndFreq?: number;
  filterQ?: number;
  delay?: number;
  attack?: number;
}

function playNoise(ctx: AudioContext, volumeScale: number, opts: NoiseOptions): void {
  const buffer = getNoiseBuffer(ctx);
  if (!buffer || typeof ctx.createBufferSource !== 'function') return;

  const start = ctx.currentTime + (opts.delay ?? 0);
  const duration = Math.max(0.02, opts.duration);
  const attack = Math.min(duration * 0.4, opts.attack ?? 0.008);
  const peak = Math.max(0.0002, opts.gainPeak * volumeScale);

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(40, opts.filterFreq), start);
    if (opts.filterEndFreq !== undefined && opts.filterEndFreq !== opts.filterFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.filterEndFreq),
        start + duration
      );
    }
    if (opts.filterQ !== undefined) {
      filter.Q.setValueAtTime(opts.filterQ, start);
    }
    src.connect(filter);
    filter.connect(gain);
  } else {
    src.connect(gain);
  }

  gain.connect(ctx.destination);
  src.start(start);
  src.stop(start + duration + 0.025);
}

function playNotes(
  ctx: AudioContext,
  volumeScale: number,
  notes: ReadonlyArray<{
    freq: number;
    endFreq?: number;
    duration: number;
    type: OscillatorType;
    gainPeak: number;
    offset: number;
    attack?: number;
    filterFreq?: number;
  }>,
  baseDelay: number
): void {
  for (const note of notes) {
    playTone(ctx, volumeScale, {
      freq: note.freq,
      endFreq: note.endFreq,
      duration: note.duration,
      type: note.type,
      gainPeak: note.gainPeak,
      delay: baseDelay + note.offset,
      attack: note.attack,
      filterType: note.filterFreq ? 'lowpass' : undefined,
      filterFreq: note.filterFreq,
    });
  }
}

function scheduleCue(ctx: AudioContext, type: SfxType, volume: number, delay = 0): void {
  switch (type) {
    case 'click':
      playTone(ctx, volume, {
        freq: 580,
        endFreq: 320,
        duration: 0.045,
        type: 'triangle',
        gainPeak: 0.065,
        delay,
        attack: 0.004,
      });
      playNoise(ctx, volume, {
        duration: 0.024,
        gainPeak: 0.03,
        filterType: 'highpass',
        filterFreq: 2100,
        filterQ: 1.5,
        delay,
        attack: 0.002,
      });
      break;

    case 'deploy':
      playTone(ctx, volume, {
        freq: 155,
        endFreq: 62,
        duration: 0.16,
        type: 'triangle',
        gainPeak: 0.12,
        delay,
        attack: 0.008,
      });
      playNoise(ctx, volume, {
        duration: 0.17,
        gainPeak: 0.075,
        filterType: 'bandpass',
        filterFreq: 420,
        filterEndFreq: 980,
        filterQ: 1.4,
        delay,
        attack: 0.015,
      });
      break;

    case 'hit':
      playNoise(ctx, volume, {
        duration: 0.09,
        gainPeak: 0.11,
        filterType: 'bandpass',
        filterFreq: 1850,
        filterEndFreq: 620,
        filterQ: 1.2,
        delay,
        attack: 0.004,
      });
      playTone(ctx, volume, {
        freq: 195,
        endFreq: 68,
        duration: 0.13,
        type: 'triangle',
        gainPeak: 0.12,
        delay,
        attack: 0.005,
      });
      break;

    case 'magic_fire':
      playNoise(ctx, volume, {
        duration: 0.28,
        gainPeak: 0.13,
        filterType: 'bandpass',
        filterFreq: 380,
        filterEndFreq: 1350,
        filterQ: 1.3,
        delay,
        attack: 0.02,
      });
      playTone(ctx, volume, {
        freq: 120,
        endFreq: 65,
        duration: 0.24,
        type: 'sawtooth',
        gainPeak: 0.07,
        delay,
        attack: 0.018,
        filterType: 'lowpass',
        filterFreq: 480,
      });
      break;

    case 'magic_lightning':
      playNoise(ctx, volume, {
        duration: 0.11,
        gainPeak: 0.12,
        filterType: 'highpass',
        filterFreq: 2400,
        filterQ: 1.2,
        delay,
        attack: 0.003,
      });
      playTone(ctx, volume, {
        freq: 1680,
        endFreq: 210,
        duration: 0.11,
        type: 'sawtooth',
        gainPeak: 0.085,
        delay,
        attack: 0.003,
        filterType: 'bandpass',
        filterFreq: 1600,
      });
      playNoise(ctx, volume, {
        duration: 0.07,
        gainPeak: 0.08,
        filterType: 'highpass',
        filterFreq: 3000,
        delay: delay + 0.06,
        attack: 0.002,
      });
      break;

    case 'magic_frost':
      playNotes(
        ctx,
        volume,
        [
          { freq: 1318.51, duration: 0.26, type: 'sine', gainPeak: 0.08, offset: 0, attack: 0.006 },
          { freq: 1975.53, duration: 0.24, type: 'sine', gainPeak: 0.055, offset: 0.02, attack: 0.006 },
          { freq: 2637.02, duration: 0.22, type: 'sine', gainPeak: 0.035, offset: 0.04, attack: 0.006 },
        ],
        delay
      );
      playNoise(ctx, volume, {
        duration: 0.14,
        gainPeak: 0.06,
        filterType: 'highpass',
        filterFreq: 4200,
        filterQ: 1.8,
        delay,
        attack: 0.01,
      });
      break;

    case 'magic_poison':
      playNoise(ctx, volume, {
        duration: 0.22,
        gainPeak: 0.09,
        filterType: 'bandpass',
        filterFreq: 2600,
        filterEndFreq: 1700,
        filterQ: 2.4,
        delay,
        attack: 0.012,
      });
      playTone(ctx, volume, {
        freq: 360,
        endFreq: 135,
        duration: 0.11,
        type: 'sine',
        gainPeak: 0.08,
        delay,
        attack: 0.008,
      });
      playTone(ctx, volume, {
        freq: 290,
        endFreq: 108,
        duration: 0.12,
        type: 'triangle',
        gainPeak: 0.075,
        delay: delay + 0.075,
        attack: 0.008,
      });
      break;

    case 'pure_hit':
      playTone(ctx, volume, {
        freq: 880,
        duration: 0.23,
        type: 'sine',
        gainPeak: 0.085,
        delay,
        attack: 0.005,
      });
      playTone(ctx, volume, {
        freq: 886,
        duration: 0.23,
        type: 'triangle',
        gainPeak: 0.055,
        delay,
        attack: 0.005,
      });
      playTone(ctx, volume, {
        freq: 440,
        duration: 0.18,
        type: 'sine',
        gainPeak: 0.07,
        delay,
        attack: 0.006,
      });
      break;

    case 'shield_block':
      playNotes(
        ctx,
        volume,
        [
          { freq: 415, endFreq: 390, duration: 0.17, type: 'triangle', gainPeak: 0.09, offset: 0, attack: 0.003 },
          { freq: 642, endFreq: 618, duration: 0.14, type: 'sine', gainPeak: 0.065, offset: 0, attack: 0.003 },
          { freq: 1085, duration: 0.12, type: 'sine', gainPeak: 0.045, offset: 0, attack: 0.003 },
        ],
        delay
      );
      playNoise(ctx, volume, {
        duration: 0.05,
        gainPeak: 0.07,
        filterType: 'bandpass',
        filterFreq: 2400,
        filterQ: 3.0,
        delay,
        attack: 0.002,
      });
      break;

    case 'dodge':
      playNoise(ctx, volume, {
        duration: 0.14,
        gainPeak: 0.1,
        filterType: 'bandpass',
        filterFreq: 650,
        filterEndFreq: 2600,
        filterQ: 3.5,
        delay,
        attack: 0.012,
      });
      break;

    case 'immune':
      playTone(ctx, volume, {
        freq: 987.77,
        duration: 0.25,
        type: 'sine',
        gainPeak: 0.08,
        delay,
        attack: 0.006,
      });
      playTone(ctx, volume, {
        freq: 1479.98,
        duration: 0.25,
        type: 'sine',
        gainPeak: 0.06,
        delay: delay + 0.015,
        attack: 0.006,
      });
      break;

    case 'reflect':
      playNotes(
        ctx,
        volume,
        [
          { freq: 739.99, duration: 0.09, type: 'sine', gainPeak: 0.07, offset: 0, attack: 0.004 },
          { freq: 1108.73, duration: 0.09, type: 'sine', gainPeak: 0.075, offset: 0.035, attack: 0.004 },
          { freq: 1479.98, duration: 0.11, type: 'sine', gainPeak: 0.08, offset: 0.07, attack: 0.004 },
          { freq: 1108.73, duration: 0.12, type: 'triangle', gainPeak: 0.055, offset: 0.105, attack: 0.004 },
        ],
        delay
      );
      break;

    case 'heal':
      playNotes(
        ctx,
        volume,
        [
          { freq: 523.25, duration: 0.18, type: 'sine', gainPeak: 0.08, offset: 0, attack: 0.008 },
          { freq: 659.25, duration: 0.18, type: 'sine', gainPeak: 0.08, offset: 0.055, attack: 0.008 },
          { freq: 783.99, duration: 0.2, type: 'sine', gainPeak: 0.085, offset: 0.11, attack: 0.008 },
          { freq: 1046.5, duration: 0.24, type: 'triangle', gainPeak: 0.055, offset: 0.165, attack: 0.008 },
        ],
        delay
      );
      break;

    case 'buff':
      playTone(ctx, volume, {
        freq: 220,
        endFreq: 329.63,
        duration: 0.26,
        type: 'sawtooth',
        gainPeak: 0.065,
        delay,
        attack: 0.035,
        filterType: 'lowpass',
        filterFreq: 900,
        filterEndFreq: 1800,
      });
      playTone(ctx, volume, {
        freq: 329.63,
        endFreq: 493.88,
        duration: 0.26,
        type: 'triangle',
        gainPeak: 0.08,
        delay,
        attack: 0.035,
      });
      break;

    case 'debuff':
      playNotes(
        ctx,
        volume,
        [
          { freq: 392.0, endFreq: 369.99, duration: 0.12, type: 'triangle', gainPeak: 0.075, offset: 0 },
          { freq: 311.13, endFreq: 246.94, duration: 0.18, type: 'sine', gainPeak: 0.08, offset: 0.08 },
        ],
        delay
      );
      break;

    case 'death':
      playTone(ctx, volume, {
        freq: 140,
        endFreq: 38,
        duration: 0.32,
        type: 'sine',
        gainPeak: 0.14,
        delay,
        attack: 0.006,
      });
      playNoise(ctx, volume, {
        duration: 0.34,
        gainPeak: 0.1,
        filterType: 'lowpass',
        filterFreq: 950,
        filterEndFreq: 180,
        delay,
        attack: 0.01,
      });
      break;

    case 'exile':
      playTone(ctx, volume, {
        freq: 520,
        endFreq: 55,
        duration: 0.38,
        type: 'sine',
        gainPeak: 0.11,
        delay,
        attack: 0.012,
      });
      playTone(ctx, volume, {
        freq: 527,
        endFreq: 56,
        duration: 0.38,
        type: 'triangle',
        gainPeak: 0.06,
        delay,
        attack: 0.012,
      });
      playNoise(ctx, volume, {
        duration: 0.35,
        gainPeak: 0.07,
        filterType: 'bandpass',
        filterFreq: 720,
        filterEndFreq: 160,
        filterQ: 2.2,
        delay,
        attack: 0.015,
      });
      break;

    case 'resurrect':
      playNotes(
        ctx,
        volume,
        [
          { freq: 587.33, duration: 0.22, type: 'sine', gainPeak: 0.075, offset: 0, attack: 0.008 },
          { freq: 739.99, duration: 0.22, type: 'sine', gainPeak: 0.08, offset: 0.055, attack: 0.008 },
          { freq: 880.0, duration: 0.24, type: 'sine', gainPeak: 0.085, offset: 0.11, attack: 0.008 },
          { freq: 1174.66, duration: 0.32, type: 'sine', gainPeak: 0.09, offset: 0.165, attack: 0.008 },
          { freq: 1760.0, duration: 0.3, type: 'triangle', gainPeak: 0.04, offset: 0.2, attack: 0.012 },
        ],
        delay
      );
      break;

    case 'hero_hit':
      playTone(ctx, volume, {
        freq: 96,
        endFreq: 34,
        duration: 0.3,
        type: 'sine',
        gainPeak: 0.16,
        delay,
        attack: 0.005,
      });
      playTone(ctx, volume, {
        freq: 165,
        endFreq: 52,
        duration: 0.17,
        type: 'triangle',
        gainPeak: 0.11,
        delay,
        attack: 0.004,
      });
      playNoise(ctx, volume, {
        duration: 0.14,
        gainPeak: 0.09,
        filterType: 'lowpass',
        filterFreq: 480,
        filterEndFreq: 140,
        delay,
        attack: 0.004,
      });
      break;

    case 'flip':
      playNoise(ctx, volume, {
        duration: 0.09,
        gainPeak: 0.075,
        filterType: 'bandpass',
        filterFreq: 920,
        filterEndFreq: 2150,
        filterQ: 1.6,
        delay,
        attack: 0.008,
      });
      playNotes(
        ctx,
        volume,
        [
          { freq: 587.33, duration: 0.12, type: 'triangle', gainPeak: 0.075, offset: 0.02 },
          { freq: 880.0, duration: 0.19, type: 'sine', gainPeak: 0.085, offset: 0.08 },
        ],
        delay
      );
      break;

    case 'summon_epic':
      playNotes(
        ctx,
        volume,
        [
          { freq: 392.0, duration: 0.22, type: 'triangle', gainPeak: 0.085, offset: 0, filterFreq: 2200 },
          { freq: 493.88, duration: 0.24, type: 'triangle', gainPeak: 0.09, offset: 0.075, filterFreq: 2400 },
          { freq: 587.33, duration: 0.28, type: 'sine', gainPeak: 0.095, offset: 0.15 },
          { freq: 783.99, duration: 0.36, type: 'sine', gainPeak: 0.09, offset: 0.225 },
          { freq: 1567.98, duration: 0.32, type: 'sine', gainPeak: 0.045, offset: 0.24 },
        ],
        delay
      );
      break;

    case 'summon_legendary':
      playNotes(
        ctx,
        volume,
        [
          { freq: 523.25, duration: 0.26, type: 'triangle', gainPeak: 0.09, offset: 0, filterFreq: 2400 },
          { freq: 659.25, duration: 0.26, type: 'triangle', gainPeak: 0.09, offset: 0.07, filterFreq: 2600 },
          { freq: 783.99, duration: 0.28, type: 'sine', gainPeak: 0.095, offset: 0.14 },
          { freq: 987.77, duration: 0.3, type: 'sine', gainPeak: 0.09, offset: 0.21 },
          { freq: 1046.5, duration: 0.45, type: 'sine', gainPeak: 0.11, offset: 0.28 },
          { freq: 1567.98, duration: 0.42, type: 'sine', gainPeak: 0.055, offset: 0.3 },
          { freq: 261.63, duration: 0.45, type: 'sawtooth', gainPeak: 0.055, offset: 0.28, attack: 0.03, filterFreq: 1100 },
        ],
        delay
      );
      break;

    case 'upgrade':
      playNotes(
        ctx,
        volume,
        [
          { freq: 520, endFreq: 495, duration: 0.13, type: 'triangle', gainPeak: 0.09, offset: 0, attack: 0.003 },
          { freq: 1180, duration: 0.11, type: 'sine', gainPeak: 0.06, offset: 0, attack: 0.003 },
          { freq: 440, endFreq: 659.25, duration: 0.24, type: 'sine', gainPeak: 0.09, offset: 0.07 },
          { freq: 880, duration: 0.22, type: 'sine', gainPeak: 0.055, offset: 0.13 },
        ],
        delay
      );
      playNoise(ctx, volume, {
        duration: 0.04,
        gainPeak: 0.06,
        filterType: 'highpass',
        filterFreq: 2800,
        delay,
        attack: 0.002,
      });
      break;

    case 'salvage':
      playNoise(ctx, volume, {
        duration: 0.16,
        gainPeak: 0.065,
        filterType: 'bandpass',
        filterFreq: 3200,
        filterEndFreq: 1400,
        filterQ: 2.0,
        delay,
        attack: 0.01,
      });
      playNotes(
        ctx,
        volume,
        [
          { freq: 2200, duration: 0.09, type: 'sine', gainPeak: 0.065, offset: 0.07, attack: 0.003 },
          { freq: 3300, duration: 0.08, type: 'sine', gainPeak: 0.04, offset: 0.07, attack: 0.003 },
          { freq: 2470, duration: 0.09, type: 'sine', gainPeak: 0.065, offset: 0.15, attack: 0.003 },
          { freq: 3705, duration: 0.08, type: 'sine', gainPeak: 0.04, offset: 0.15, attack: 0.003 },
          { freq: 2790, duration: 0.12, type: 'sine', gainPeak: 0.07, offset: 0.23, attack: 0.003 },
          { freq: 4185, duration: 0.1, type: 'sine', gainPeak: 0.045, offset: 0.23, attack: 0.003 },
        ],
        delay
      );
      break;

    case 'thief_alert':
      playNotes(
        ctx,
        volume,
        [
          { freq: 329.63, duration: 0.08, type: 'sawtooth', gainPeak: 0.065, offset: 0, attack: 0.005, filterFreq: 1400 },
          { freq: 349.23, duration: 0.08, type: 'sawtooth', gainPeak: 0.07, offset: 0.09, attack: 0.005, filterFreq: 1500 },
          { freq: 493.88, duration: 0.09, type: 'triangle', gainPeak: 0.085, offset: 0.18, attack: 0.005 },
          { freq: 659.25, duration: 0.18, type: 'triangle', gainPeak: 0.09, offset: 0.27, attack: 0.005 },
        ],
        delay
      );
      break;

    case 'rival_legendary':
      // Party popper POP + confetti burst hiss
      playTone(ctx, volume, {
        freq: 260,
        endFreq: 55,
        duration: 0.1,
        type: 'triangle',
        gainPeak: 0.16,
        delay,
        attack: 0.006,
      });
      playNoise(ctx, volume, {
        duration: 0.11,
        gainPeak: 0.14,
        filterType: 'bandpass',
        filterFreq: 2400,
        filterQ: 0.8,
        delay: delay + 0.01,
        attack: 0.005,
      });
      // 6 quick staggered crowd claps
      [0.14, 0.24, 0.33, 0.44, 0.56, 0.69].forEach((offset, i) => {
        playNoise(ctx, volume, {
          duration: 0.075,
          gainPeak: 0.11,
          filterType: 'bandpass',
          filterFreq: 1300 + (i % 3) * 260,
          filterQ: 1.8,
          delay: delay + offset,
          attack: 0.004,
        });
      });
      // Playful descending crowd "boooo!" (warm formant glide)
      playTone(ctx, volume, {
        freq: 215,
        endFreq: 155,
        duration: 0.6,
        type: 'sawtooth',
        gainPeak: 0.06,
        delay: delay + 0.34,
        attack: 0.08,
        filterType: 'bandpass',
        filterFreq: 520,
        filterQ: 2.6,
      });
      playTone(ctx, volume, {
        freq: 252,
        endFreq: 181,
        duration: 0.6,
        type: 'sawtooth',
        gainPeak: 0.055,
        delay: delay + 0.38,
        attack: 0.08,
        filterType: 'bandpass',
        filterFreq: 540,
        filterQ: 2.6,
      });
      // 5-star sparkle arpeggio
      playNotes(
        ctx,
        volume,
        [
          { freq: 523.25, duration: 0.26, type: 'triangle', gainPeak: 0.075, offset: 0.06, attack: 0.008 },
          { freq: 659.25, duration: 0.26, type: 'triangle', gainPeak: 0.075, offset: 0.125, attack: 0.008 },
          { freq: 783.99, duration: 0.26, type: 'triangle', gainPeak: 0.08, offset: 0.19, attack: 0.008 },
          { freq: 1046.5, duration: 0.3, type: 'sine', gainPeak: 0.085, offset: 0.255, attack: 0.008 },
        ],
        delay
      );
      break;

    case 'level_up':
      playNotes(
        ctx,
        volume,
        [
          { freq: 523.25, duration: 0.12, type: 'triangle', gainPeak: 0.085, offset: 0, filterFreq: 2200 },
          { freq: 587.33, duration: 0.12, type: 'triangle', gainPeak: 0.085, offset: 0.1, filterFreq: 2200 },
          { freq: 659.25, duration: 0.14, type: 'triangle', gainPeak: 0.09, offset: 0.2, filterFreq: 2400 },
          { freq: 783.99, endFreq: 1046.5, duration: 0.32, type: 'sine', gainPeak: 0.105, offset: 0.31 },
          { freq: 1567.98, duration: 0.28, type: 'sine', gainPeak: 0.045, offset: 0.36 },
        ],
        delay
      );
      break;

    case 'victory':
      playNotes(
        ctx,
        volume,
        [
          { freq: 392.0, duration: 0.15, type: 'triangle', gainPeak: 0.085, offset: 0, filterFreq: 2000 },
          { freq: 523.25, duration: 0.15, type: 'triangle', gainPeak: 0.09, offset: 0.13, filterFreq: 2200 },
          { freq: 659.25, duration: 0.17, type: 'triangle', gainPeak: 0.095, offset: 0.26, filterFreq: 2400 },
          { freq: 783.99, duration: 0.36, type: 'sine', gainPeak: 0.11, offset: 0.4 },
          { freq: 523.25, duration: 0.34, type: 'triangle', gainPeak: 0.065, offset: 0.4, filterFreq: 1600 },
          { freq: 392.0, duration: 0.34, type: 'sine', gainPeak: 0.06, offset: 0.4 },
        ],
        delay
      );
      break;

    case 'defeat':
      playNotes(
        ctx,
        volume,
        [
          { freq: 293.66, endFreq: 277.18, duration: 0.2, type: 'triangle', gainPeak: 0.085, offset: 0, filterFreq: 1200 },
          { freq: 261.63, endFreq: 246.94, duration: 0.22, type: 'triangle', gainPeak: 0.08, offset: 0.19, filterFreq: 1100 },
          { freq: 220.0, endFreq: 196.0, duration: 0.34, type: 'sawtooth', gainPeak: 0.055, offset: 0.38, attack: 0.02, filterFreq: 750 },
          { freq: 146.83, duration: 0.36, type: 'sine', gainPeak: 0.085, offset: 0.38, attack: 0.02 },
        ],
        delay
      );
      break;
  }
}

export function playSfx(type: SfxType, enabled: boolean, volumeOverride?: number): void {
  if (!enabled) return;
  const effectiveVolume = clampVolume(
    volumeOverride !== undefined ? volumeOverride : globalSfxVolume,
    0
  );
  if (effectiveVolume <= 0) return;

  const ctx = getContext();
  if (!ctx) return;

  scheduleCue(ctx, type, effectiveVolume, 0);
}

const STATUS_CUE_MAP: Record<string, SfxType> = {
  BURN: 'magic_fire',
  POISON: 'magic_poison',
  FROZEN: 'magic_frost',
  PARALYZED: 'magic_lightning',
};

function selectPrimaryOffensiveCue(
  events: ReadonlyArray<{
    type: string;
    damageType?: string;
    label?: string;
    amount?: number;
  }>
): SfxType | null {
  for (const ev of events) {
    if (ev.type === 'status' && ev.label) {
      const mapped = STATUS_CUE_MAP[ev.label.toUpperCase()];
      if (mapped) return mapped;
    }
  }

  for (const ev of events) {
    if (ev.type === 'damage') {
      if (ev.label && ev.label.startsWith('SHIELD -')) {
        return 'shield_block';
      }
      if (ev.damageType === 'magic') return 'magic_fire';
      if (ev.damageType === 'pure') return 'pure_hit';
      return 'hit';
    }
  }

  for (const ev of events) {
    if (ev.type === 'reflect') return 'reflect';
    if (ev.type === 'dodge') return 'dodge';
    if (ev.type === 'immune') return 'immune';
    if (ev.type === 'shield' || (ev.label && ev.label.startsWith('SHIELD -'))) {
      return 'shield_block';
    }
    if (ev.type === 'counter') return 'shield_block';
    if (ev.type === 'debuff') return 'debuff';
  }

  return null;
}

export function playBattleTurnSfx(
  events: ReadonlyArray<{
    type: string;
    damageType?: string;
    label?: string;
    amount?: number;
  }>,
  enabled: boolean
): void {
  if (!enabled || events.length === 0) return;
  const effectiveVolume = clampVolume(globalSfxVolume, 0);
  if (effectiveVolume <= 0) return;

  const ctx = getContext();
  if (!ctx) return;

  const candidates: SfxType[] = [];

  // 1. Deployment cue
  if (events.some((e) => e.type === 'deploy')) {
    candidates.push('deploy');
  }

  // 2. Primary offensive/reaction cue
  const offensiveCue = selectPrimaryOffensiveCue(events);
  if (offensiveCue) {
    candidates.push(offensiveCue);
  }

  // 3. Support/sustain cue
  if (events.some((e) => e.type === 'heal' || e.type === 'hero_heal')) {
    candidates.push('heal');
  } else if (events.some((e) => e.type === 'shield')) {
    candidates.push('shield_block');
  } else if (events.some((e) => e.type === 'buff')) {
    candidates.push('buff');
  }

  // 4. Lifecycle/climax cue
  if (events.some((e) => e.type === 'resurrect')) {
    candidates.push('resurrect');
  } else if (events.some((e) => e.type === 'exile')) {
    candidates.push('exile');
  } else if (events.some((e) => e.type === 'death')) {
    candidates.push('death');
  } else if (events.some((e) => e.type === 'hero_damage' || e.type === 'fatigue')) {
    candidates.push('hero_hit');
  }

  const selected: SfxType[] = [];
  for (const cue of candidates) {
    if (!selected.includes(cue)) {
      selected.push(cue);
      if (selected.length >= MAX_BATTLE_TURN_CUES) break;
    }
  }

  for (let i = 0; i < selected.length; i++) {
    scheduleCue(ctx, selected[i], effectiveVolume, i * BATTLE_TURN_STAGGER_SECONDS);
  }
}
