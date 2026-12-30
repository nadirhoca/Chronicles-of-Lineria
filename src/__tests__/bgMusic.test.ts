import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_MUSIC_TRACKS,
  GAMEPLAY_MUSIC_TRACKS,
  INTRO_MUSIC_TRACK,
  pickNextRandomTrack,
} from '../utils/bgMusic';
import { migrateGameState, useGameStore } from '../store/useGameStore';

describe('Background Music Manifest & Random Selector', () => {
  it('defines bgmusic01 for intro and bgmusic02..bgmusic05 for random gameplay', () => {
    expect(INTRO_MUSIC_TRACK.id).toBe('bgmusic01');
    expect(INTRO_MUSIC_TRACK.src).toContain('assets/music/bgmusic01.mp3');

    expect(GAMEPLAY_MUSIC_TRACKS.map((t) => t.id)).toEqual([
      'bgmusic02',
      'bgmusic03',
      'bgmusic04',
      'bgmusic05',
    ]);
    expect(ALL_MUSIC_TRACKS).toHaveLength(5);
    for (const track of ALL_MUSIC_TRACKS) {
      expect(track.src).toContain(`assets/music/${track.id}.mp3`);
    }
  });

  it('never repeats the immediately preceding track when multiple gameplay tracks exist', () => {
    const sampleDraws = [0, 0.1, 0.33, 0.5, 0.75, 0.999];
    for (const last of GAMEPLAY_MUSIC_TRACKS) {
      for (const draw of sampleDraws) {
        const picked = pickNextRandomTrack(GAMEPLAY_MUSIC_TRACKS, last.id, () => draw);
        expect(picked).not.toBeNull();
        expect(picked!.id).not.toBe(last.id);
      }
    }

    // Covers every gameplay track when lastTrackId is null
    const seen = new Set<string>();
    for (let i = 0; i < GAMEPLAY_MUSIC_TRACKS.length; i++) {
      const picked = pickNextRandomTrack(
        GAMEPLAY_MUSIC_TRACKS,
        null,
        () => i / GAMEPLAY_MUSIC_TRACKS.length
      );
      if (picked) seen.add(picked.id);
    }
    expect(seen.size).toBe(GAMEPLAY_MUSIC_TRACKS.length);

    // Edge cases
    expect(pickNextRandomTrack([], null)).toBeNull();
    expect(pickNextRandomTrack([INTRO_MUSIC_TRACK], INTRO_MUSIC_TRACK.id)).toEqual(
      INTRO_MUSIC_TRACK
    );
  });
});

describe('Audio Defaults & Save Migration (v2 -> v3)', () => {
  beforeEach(() => {
    useGameStore.getState().resetSave();
  });

  it('enables both background music and SFX by default and clamps volume cleanly', () => {
    const state = useGameStore.getState();
    expect(state.sfxEnabled).toBe(true);
    expect(state.musicEnabled).toBe(true);
    expect(state.musicVolume).toBeGreaterThan(0);
    expect(state.musicVolume).toBeLessThanOrEqual(1);

    state.setMusicVolume(1.8);
    expect(useGameStore.getState().musicVolume).toBe(1);
    state.setMusicVolume(-0.5);
    expect(useGameStore.getState().musicVolume).toBe(0);
  });

  it('migrates v2 saves to v3 with audio enabled by default while preserving explicit v3 mute choices', () => {
    const v2Save = {
      hero: {
        name: 'Veteran',
        level: 4,
        xp: 120,
        gold: 500,
        ownedCards: [{ instanceId: 'card_1', definitionId: 'k1_squire', level: 1 }],
        deckInstanceIds: ['card_1'],
      },
      clearedStages: [1, 2],
      sfxEnabled: false,
      nextInstanceSeq: 2,
      lastBattleLog: null,
      lineriaPullsSince4Plus: 0,
      lineriaPullsSince5: 0,
      thiefWinsWithoutSpawn: 2,
      thiefWinsWithout4Plus: 1,
    };

    const migratedV2 = migrateGameState(v2Save, 2);
    expect(migratedV2.musicEnabled).toBe(true);
    expect(migratedV2.sfxEnabled).toBe(true);
    expect(migratedV2.musicVolume).toBe(0.35);
    expect(migratedV2.thiefWinsWithoutSpawn).toBe(2);

    const v3MutedSave = {
      ...v2Save,
      sfxEnabled: false,
      musicEnabled: false,
      musicVolume: 0.6,
    };
    const migratedV3 = migrateGameState(v3MutedSave, 3);
    expect(migratedV3.musicEnabled).toBe(false);
    expect(migratedV3.sfxEnabled).toBe(false);
    expect(migratedV3.musicVolume).toBe(0.6);
  });
});
