export type MusicMode = 'intro' | 'gameplay';

export interface MusicTrack {
  id: string;
  label: string;
  src: string;
}

const musicUrl = (file: string) => `${import.meta.env.BASE_URL}assets/music/${file}`;

export const INTRO_MUSIC_TRACK: MusicTrack = {
  id: 'bgmusic01',
  label: 'Medieval Kingdoms (Intro)',
  src: musicUrl('bgmusic01.mp3'),
};

export const GAMEPLAY_MUSIC_TRACKS: readonly MusicTrack[] = [
  { id: 'bgmusic02', label: 'Medieval Escape', src: musicUrl('bgmusic02.mp3') },
  { id: 'bgmusic03', label: 'Tavern Revelry', src: musicUrl('bgmusic03.mp3') },
  { id: 'bgmusic04', label: 'Realm Folk', src: musicUrl('bgmusic04.mp3') },
  { id: 'bgmusic05', label: 'Lute Ballad', src: musicUrl('bgmusic05.mp3') },
];

export const ALL_MUSIC_TRACKS: readonly MusicTrack[] = [
  INTRO_MUSIC_TRACK,
  ...GAMEPLAY_MUSIC_TRACKS,
];

/**
 * Pure selector for the next random background track.
 * Avoids repeating the immediately preceding track whenever at least 2 tracks exist.
 */
export function pickNextRandomTrack(
  tracks: readonly MusicTrack[],
  lastTrackId: string | null,
  rand: () => number = Math.random
): MusicTrack | null {
  if (tracks.length === 0) return null;
  if (tracks.length === 1) return tracks[0];

  const pool = lastTrackId ? tracks.filter((t) => t.id !== lastTrackId) : tracks;
  const candidates = pool.length > 0 ? pool : tracks;
  const r = Math.min(0.999999, Math.max(0, rand()));
  const idx = Math.floor(r * candidates.length);
  return candidates[idx] ?? candidates[0];
}

export interface BgMusicSnapshot {
  mode: MusicMode;
  enabled: boolean;
  volume: number;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  awaitingGesture: boolean;
}

class BgMusicController {
  private audio: HTMLAudioElement | null = null;
  private mode: MusicMode = 'intro';
  private enabled = true;
  private volume = 0.35;
  private currentTrack: MusicTrack | null = null;
  private lastGameplayTrackId: string | null = null;
  private isPlaying = false;
  private awaitingGesture = false;
  private initialized = false;
  private listeners = new Set<() => void>();
  private snapshot: BgMusicSnapshot = {
    mode: 'intro',
    enabled: true,
    volume: 0.35,
    currentTrack: null,
    isPlaying: false,
    awaitingGesture: false,
  };

  private isBrowserAudioAvailable(): boolean {
    return typeof window !== 'undefined' && typeof Audio !== 'undefined';
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (!this.isBrowserAudioAvailable()) return null;
    if (this.audio) return this.audio;

    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = this.volume;

    audio.addEventListener('ended', () => {
      if (!this.enabled) return;
      if (this.mode === 'gameplay') {
        this.playNextRandomGameplayTrack();
      }
    });

    audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.awaitingGesture = false;
      this.detachGestureUnlock();
      this.emit();
    });

    audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.emit();
    });

    audio.addEventListener('error', () => {
      this.isPlaying = false;
      this.emit();
    });

    this.audio = audio;
    return audio;
  }

  private handleUserGesture = () => {
    if (!this.enabled || !this.audio) {
      this.detachGestureUnlock();
      return;
    }
    this.tryPlay();
  };

  private attachGestureUnlock() {
    if (typeof window === 'undefined' || this.awaitingGesture) return;
    this.awaitingGesture = true;
    window.addEventListener('pointerdown', this.handleUserGesture, { capture: true });
    window.addEventListener('keydown', this.handleUserGesture, { capture: true });
    this.emit();
  }

  private detachGestureUnlock() {
    if (typeof window === 'undefined') return;
    if (!this.awaitingGesture) return;
    this.awaitingGesture = false;
    window.removeEventListener('pointerdown', this.handleUserGesture, { capture: true });
    window.removeEventListener('keydown', this.handleUserGesture, { capture: true });
  }

  private loadTrack(track: MusicTrack, loop: boolean) {
    const audio = this.ensureAudio();
    if (!audio) return;

    this.currentTrack = track;
    audio.loop = loop;
    audio.volume = this.volume;
    audio.src = track.src;
    audio.currentTime = 0;
    this.emit();
  }

  private tryPlay() {
    const audio = this.ensureAudio();
    if (!audio || !this.enabled) return;

    audio.volume = this.volume;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (this.enabled) {
          this.attachGestureUnlock();
        }
      });
    }
  }

  private playNextRandomGameplayTrack() {
    const next = pickNextRandomTrack(
      GAMEPLAY_MUSIC_TRACKS,
      this.currentTrack?.id ?? this.lastGameplayTrackId
    );
    if (!next) return;
    this.lastGameplayTrackId = next.id;
    this.loadTrack(next, false);
    if (this.enabled) {
      this.tryPlay();
    }
  }

  public sync(config: { mode: MusicMode; enabled: boolean; volume: number }) {
    const clampedVol = Math.min(1, Math.max(0, Number.isFinite(config.volume) ? config.volume : 0.35));
    const modeChanged = !this.initialized || this.mode !== config.mode;
    const wasEnabled = this.enabled;

    this.mode = config.mode;
    this.enabled = config.enabled;
    this.volume = clampedVol;
    this.initialized = true;

    if (!this.isBrowserAudioAvailable()) {
      this.emit();
      return;
    }

    const audio = this.ensureAudio();
    if (!audio) return;
    audio.volume = this.volume;

    if (!this.enabled) {
      this.detachGestureUnlock();
      if (!audio.paused) {
        audio.pause();
      }
      this.isPlaying = false;
      this.emit();
      return;
    }

    const needsTrackForMode =
      !this.currentTrack ||
      (this.mode === 'intro'
        ? this.currentTrack.id !== INTRO_MUSIC_TRACK.id
        : this.currentTrack.id === INTRO_MUSIC_TRACK.id);

    if (modeChanged || needsTrackForMode) {
      if (this.mode === 'intro') {
        this.loadTrack(INTRO_MUSIC_TRACK, true);
      } else {
        const next = pickNextRandomTrack(GAMEPLAY_MUSIC_TRACKS, this.lastGameplayTrackId);
        if (next) {
          this.lastGameplayTrackId = next.id;
          this.loadTrack(next, false);
        }
      }
      this.tryPlay();
      return;
    }

    if (!wasEnabled || audio.paused) {
      this.tryPlay();
    } else {
      this.emit();
    }
  }

  public skipTrack() {
    if (!this.isBrowserAudioAvailable()) return;
    if (this.mode === 'intro') {
      // Allow sampling gameplay tracks even if skip is pressed, or cycle gameplay pool
      this.playNextRandomGameplayTrack();
      return;
    }
    this.playNextRandomGameplayTrack();
  }

  public subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): BgMusicSnapshot => {
    return this.snapshot;
  };

  private emit() {
    this.snapshot = {
      mode: this.mode,
      enabled: this.enabled,
      volume: this.volume,
      currentTrack: this.currentTrack,
      isPlaying: this.isPlaying,
      awaitingGesture: this.awaitingGesture,
    };
    this.listeners.forEach((fn) => fn());
  }
}

export const bgMusic = new BgMusicController();
