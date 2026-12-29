type SfxType = 'click' | 'deploy' | 'hit' | 'heal' | 'flip' | 'upgrade' | 'victory' | 'defeat';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSfx(type: SfxType, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  switch (type) {
    case 'click':
      playTone(ctx, 520, 620, 0.06, 'triangle', 0.06);
      break;
    case 'deploy':
      playTone(ctx, 220, 440, 0.14, 'triangle', 0.09);
      break;
    case 'hit':
      playTone(ctx, 180, 75, 0.12, 'sawtooth', 0.08);
      break;
    case 'heal':
      playTone(ctx, 440, 660, 0.16, 'sine', 0.07);
      break;
    case 'flip':
      playTone(ctx, 330, 587, 0.12, 'triangle', 0.08);
      playTone(ctx, 587, 880, 0.18, 'sine', 0.08, 0.1);
      break;
    case 'upgrade':
      playTone(ctx, 392, 523, 0.12, 'triangle', 0.08);
      playTone(ctx, 523, 784, 0.2, 'sine', 0.09, 0.1);
      break;
    case 'victory':
      playTone(ctx, 392, 392, 0.14, 'triangle', 0.09, 0);
      playTone(ctx, 523, 523, 0.14, 'triangle', 0.09, 0.13);
      playTone(ctx, 659, 659, 0.16, 'triangle', 0.09, 0.26);
      playTone(ctx, 784, 784, 0.3, 'sine', 0.1, 0.4);
      break;
    case 'defeat':
      playTone(ctx, 330, 294, 0.18, 'sawtooth', 0.06, 0);
      playTone(ctx, 262, 196, 0.3, 'sawtooth', 0.06, 0.18);
      break;
  }
}
