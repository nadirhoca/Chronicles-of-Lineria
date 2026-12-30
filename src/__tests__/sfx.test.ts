import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getGlobalSfxVolume,
  playBattleTurnSfx,
  playSfx,
  setGlobalSfxVolume,
  type SfxType,
} from '../utils/sfx';
import { migrateGameState, useGameStore } from '../store/useGameStore';

const ALL_SFX_TYPES: SfxType[] = [
  'click',
  'deploy',
  'hit',
  'magic_fire',
  'magic_lightning',
  'magic_frost',
  'magic_poison',
  'pure_hit',
  'shield_block',
  'dodge',
  'immune',
  'reflect',
  'heal',
  'buff',
  'debuff',
  'death',
  'exile',
  'resurrect',
  'hero_hit',
  'flip',
  'summon_epic',
  'summon_legendary',
  'upgrade',
  'salvage',
  'thief_alert',
  'rival_legendary',
  'level_up',
  'victory',
  'defeat',
];

function createMockAudioContextClass() {
  const createdOscillators: Array<{ startedAt: number; stoppedAt: number }> = [];
  const createdBufferSources: Array<{ startedAt: number; stoppedAt: number }> = [];
  const createdFilters: Array<{ type: string }> = [];
  let createdBuffers = 0;

  class MockAudioContext {
    currentTime = 1.0;
    sampleRate = 44100;
    state: AudioContextState = 'running';
    destination = {};

    resume() {
      this.state = 'running';
      return Promise.resolve();
    }

    createOscillator() {
      const record = { startedAt: -1, stoppedAt: -1 };
      createdOscillators.push(record);
      return {
        type: 'sine' as OscillatorType,
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        start: (when = 0) => {
          record.startedAt = when;
        },
        stop: (when = 0) => {
          record.stoppedAt = when;
        },
      };
    }

    createGain() {
      return {
        gain: {
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
      };
    }

    createBiquadFilter() {
      const filter = {
        type: 'lowpass' as BiquadFilterType,
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        Q: {
          setValueAtTime: () => {},
        },
        connect: () => {},
      };
      createdFilters.push(filter);
      return filter;
    }

    createBuffer(_channels: number, length: number) {
      createdBuffers += 1;
      const data = new Float32Array(length);
      return {
        getChannelData: () => data,
      };
    }

    createBufferSource() {
      const record = { startedAt: -1, stoppedAt: -1 };
      createdBufferSources.push(record);
      return {
        buffer: null as AudioBuffer | null,
        connect: () => {},
        start: (when = 0) => {
          record.startedAt = when;
        },
        stop: (when = 0) => {
          record.stoppedAt = when;
        },
      };
    }
  }

  return {
    MockAudioContext,
    createdOscillators,
    createdBufferSources,
    createdFilters,
    getCreatedBuffers: () => createdBuffers,
  };
}

describe('Procedural Web Audio SFX Engine', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    setGlobalSfxVolume(0.7);
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
    setGlobalSfxVolume(0.7);
  });

  it('clamps global SFX volume to [0, 1] and handles non-finite inputs', () => {
    expect(getGlobalSfxVolume()).toBe(0.7);

    setGlobalSfxVolume(1.5);
    expect(getGlobalSfxVolume()).toBe(1);

    setGlobalSfxVolume(-0.25);
    expect(getGlobalSfxVolume()).toBe(0);

    setGlobalSfxVolume(0.45);
    expect(getGlobalSfxVolume()).toBe(0.45);

    setGlobalSfxVolume(Number.NaN);
    expect(getGlobalSfxVolume()).toBe(0.7);
  });

  it('is 100% headless-safe across all 28 SfxType cues and playBattleTurnSfx', () => {
    delete (globalThis as { window?: unknown }).window;

    for (const cue of ALL_SFX_TYPES) {
      expect(() => playSfx(cue, true)).not.toThrow();
      expect(() => playSfx(cue, false)).not.toThrow();
      expect(() => playSfx(cue, true, 0.5)).not.toThrow();
    }

    expect(() =>
      playBattleTurnSfx(
        [
          { type: 'deploy', label: 'DEPLOY' },
          { type: 'damage', damageType: 'magic', label: '-120', amount: 120 },
          { type: 'status', label: 'BURN' },
          { type: 'heal', label: '+80', amount: 80 },
          { type: 'death', label: 'KO' },
        ],
        true
      )
    ).not.toThrow();
  });

  it('schedules oscillators, cached noise buffers, and staggered battle turn cues with mocked AudioContext', () => {
    const mock = createMockAudioContextClass();
    (globalThis as { window?: unknown }).window = {
      AudioContext: mock.MockAudioContext,
    };

    // Disabled or zero volume should not schedule any audio nodes
    playSfx('hit', false);
    playSfx('hit', true, 0);
    expect(mock.createdOscillators).toHaveLength(0);
    expect(mock.createdBufferSources).toHaveLength(0);

    // Every single cue should schedule nodes cleanly without throwing and reuse cached noise buffer
    for (const cue of ALL_SFX_TYPES) {
      expect(() => playSfx(cue, true, 0.8)).not.toThrow();
    }
    expect(mock.createdOscillators.length).toBeGreaterThanOrEqual(28);
    expect(mock.createdBufferSources.length).toBeGreaterThan(0);
    expect(mock.createdFilters.length).toBeGreaterThan(0);
    expect(mock.getCreatedBuffers()).toBe(1);

    // Verify playBattleTurnSfx caps at 4 distinct cues and staggers them by 95ms (0, 0.095, 0.19, 0.285)
    mock.createdOscillators.length = 0;
    mock.createdBufferSources.length = 0;

    playBattleTurnSfx(
      [
        { type: 'deploy', label: 'DEPLOY' },
        { type: 'damage', damageType: 'physical', label: '-90', amount: 90 },
        { type: 'damage', damageType: 'physical', label: '-50', amount: 50 },
        { type: 'heal', label: '+60', amount: 60 },
        { type: 'buff', label: '+40 ATK' },
        { type: 'death', label: 'KO' },
        { type: 'hero_damage', label: '-150', amount: 150 },
      ],
      true
    );

    const startTimes = Array.from(
      new Set([
        ...mock.createdOscillators.map((o) => Number(o.startedAt.toFixed(3))),
        ...mock.createdBufferSources.map((b) => Number(b.startedAt.toFixed(3))),
      ])
    ).sort((a, b) => a - b);

    // Base currentTime = 1.0 -> cues start at 1.0, 1.095, 1.19, 1.285 (plus internal sub-note offsets)
    expect(startTimes[0]).toBe(1.0);
    expect(startTimes).toContain(1.095);
    expect(startTimes).toContain(1.19);
    expect(startTimes).toContain(1.285);
  });
});

describe('useGameStore SFX Volume & v3 -> v4 Save Migration', () => {
  beforeEach(() => {
    useGameStore.getState().resetSave();
  });

  it('defaults sfxVolume to 0.7, clamps setSfxVolume, and syncs global SFX volume', () => {
    const initial = useGameStore.getState();
    expect(initial.sfxVolume).toBe(0.7);
    expect(getGlobalSfxVolume()).toBe(0.7);

    initial.setSfxVolume(1.6);
    expect(useGameStore.getState().sfxVolume).toBe(1);
    expect(getGlobalSfxVolume()).toBe(1);

    initial.setSfxVolume(-0.4);
    expect(useGameStore.getState().sfxVolume).toBe(0);
    expect(getGlobalSfxVolume()).toBe(0);

    initial.setSfxVolume(0.55);
    expect(useGameStore.getState().sfxVolume).toBe(0.55);
    expect(getGlobalSfxVolume()).toBe(0.55);
  });

  it('migrates v3 saves to v4 preserving custom audio/thief settings and defaulting sfxVolume to 0.7', () => {
    const v3Save = {
      hero: {
        name: 'Lineria Paladin',
        level: 6,
        xp: 250,
        gold: 1200,
        ownedCards: [{ instanceId: 'card_1', definitionId: 'k1_squire', level: 2 }],
        deckInstanceIds: ['card_1'],
      },
      clearedStages: [1, 2, 3],
      sfxEnabled: false,
      musicEnabled: false,
      musicVolume: 0.45,
      nextInstanceSeq: 2,
      lastBattleLog: null,
      lineriaPullsSince4Plus: 3,
      lineriaPullsSince5: 7,
      thiefWinsWithoutSpawn: 2,
      thiefWinsWithout4Plus: 1,
    };

    const migratedV3 = migrateGameState(v3Save, 3);
    expect(migratedV3.sfxEnabled).toBe(false);
    expect(migratedV3.musicEnabled).toBe(false);
    expect(migratedV3.musicVolume).toBe(0.45);
    expect(migratedV3.sfxVolume).toBe(0.7);
    expect(migratedV3.thiefWinsWithoutSpawn).toBe(2);
    expect(migratedV3.thiefWinsWithout4Plus).toBe(1);

    const migratedV4 = migrateGameState({ ...v3Save, sfxVolume: 1.4 }, 4);
    expect(migratedV4.sfxVolume).toBe(1);

    const migratedV4Valid = migrateGameState({ ...v3Save, sfxVolume: 0.35 }, 4);
    expect(migratedV4Valid.sfxVolume).toBe(0.35);
  });
});
