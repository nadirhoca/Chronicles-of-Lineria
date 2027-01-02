import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { HeroProfile } from '../types/game';
import { setGlobalSfxVolume } from '../utils/sfx';
import {
  createSharedGameActions,
  createStarterHero,
  PACK_CONFIG,
  type ActionResult,
  type PackType,
  type SalvageResult,
  type SharedGameSliceActions,
  type SharedGameSliceData,
  type SummonResult,
  type ThiefVictoryClaimResult,
  type VictoryClaimResult,
} from './gameActionsSlice';

export {
  PACK_CONFIG,
  type ActionResult,
  type PackType,
  type SalvageResult,
  type SummonResult,
  type ThiefVictoryClaimResult,
  type VictoryClaimResult,
};

const memoryStorage = new Map<string, string>();

function getNativeLocalStorage(): Storage | null {
  try {
    if (
      typeof localStorage !== 'undefined' &&
      typeof localStorage.getItem === 'function' &&
      typeof localStorage.setItem === 'function'
    ) {
      return localStorage;
    }
  } catch {
    // Ignore environments where accessing localStorage throws
  }
  return null;
}

const safeStorage: StateStorage = {
  getItem: (name) => {
    const ls = getNativeLocalStorage();
    return ls ? ls.getItem(name) : (memoryStorage.get(name) ?? null);
  },
  setItem: (name, value) => {
    const ls = getNativeLocalStorage();
    if (ls) {
      ls.setItem(name, value);
    } else {
      memoryStorage.set(name, value);
    }
  },
  removeItem: (name) => {
    const ls = getNativeLocalStorage();
    if (ls) {
      ls.removeItem(name);
    } else {
      memoryStorage.delete(name);
    }
  },
};

interface GameStoreState extends SharedGameSliceData, SharedGameSliceActions {
  sfxEnabled: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  musicVolume: number;

  setSfxEnabled: (enabled: boolean) => void;
  setSfxVolume: (volume: number) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setMusicVolume: (volume: number) => void;
  resetSave: () => void;
}

function createInitialState(): SharedGameSliceData &
  Pick<GameStoreState, 'sfxEnabled' | 'sfxVolume' | 'musicEnabled' | 'musicVolume'> {
  return {
    hero: createStarterHero('Warden of Lineria', 600),
    clearedStages: [],
    sfxEnabled: true,
    sfxVolume: 0.7,
    musicEnabled: true,
    musicVolume: 0.35,
    nextInstanceSeq: 7,
    lastBattleLog: null,
    lineriaPullsSince4Plus: 0,
    lineriaPullsSince5: 0,
    thiefWinsWithoutSpawn: 0,
    thiefWinsWithout4Plus: 0,
  };
}

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      ...createInitialState(),
      ...createSharedGameActions<GameStoreState>(set, get),

      setSfxEnabled: (enabled) => set({ sfxEnabled: enabled }),

      setSfxVolume: (volume) => {
        const clamped = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.7));
        set({ sfxVolume: clamped });
        setGlobalSfxVolume(clamped);
      },

      setMusicEnabled: (enabled) => set({ musicEnabled: enabled }),

      setMusicVolume: (volume) => {
        const clamped = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.35));
        set({ musicVolume: clamped });
      },

      resetSave: () => {
        const initial = createInitialState();
        set(initial);
        setGlobalSfxVolume(initial.sfxVolume);
      },
    }),
    {
      name: 'chronicles-of-lineria-save-v1',
      version: 4,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState: unknown, version: number) =>
        migrateGameState(persistedState, version),
    }
  )
);

export function migrateGameState(persistedState: unknown, version = 0) {
  const base = createInitialState();
  if (!persistedState || typeof persistedState !== 'object') {
    return base;
  }
  const saved = persistedState as Partial<GameStoreState>;
  const mergedHero: HeroProfile =
    saved.hero && typeof saved.hero === 'object'
      ? {
          ...base.hero,
          ...saved.hero,
          ownedCards: Array.isArray(saved.hero.ownedCards)
            ? saved.hero.ownedCards
            : base.hero.ownedCards,
          deckInstanceIds: Array.isArray(saved.hero.deckInstanceIds)
            ? saved.hero.deckInstanceIds
            : base.hero.deckInstanceIds,
        }
      : base.hero;

  const isPreAudioDefaultMigration = version < 3 && typeof saved.musicEnabled !== 'boolean';

  return {
    ...base,
    ...saved,
    hero: mergedHero,
    clearedStages: Array.isArray(saved.clearedStages) ? saved.clearedStages : [],
    sfxEnabled: isPreAudioDefaultMigration
      ? true
      : typeof saved.sfxEnabled === 'boolean'
      ? saved.sfxEnabled
      : base.sfxEnabled,
    sfxVolume:
      typeof saved.sfxVolume === 'number' && Number.isFinite(saved.sfxVolume)
        ? Math.min(1, Math.max(0, saved.sfxVolume))
        : base.sfxVolume,
    musicEnabled:
      typeof saved.musicEnabled === 'boolean' ? saved.musicEnabled : base.musicEnabled,
    musicVolume:
      typeof saved.musicVolume === 'number' && Number.isFinite(saved.musicVolume)
        ? Math.min(1, Math.max(0, saved.musicVolume))
        : base.musicVolume,
    nextInstanceSeq:
      typeof saved.nextInstanceSeq === 'number' && saved.nextInstanceSeq >= 1
        ? saved.nextInstanceSeq
        : base.nextInstanceSeq,
    lastBattleLog: saved.lastBattleLog ?? null,
    lineriaPullsSince4Plus:
      typeof saved.lineriaPullsSince4Plus === 'number' ? saved.lineriaPullsSince4Plus : 0,
    lineriaPullsSince5:
      typeof saved.lineriaPullsSince5 === 'number' ? saved.lineriaPullsSince5 : 0,
    thiefWinsWithoutSpawn:
      typeof saved.thiefWinsWithoutSpawn === 'number' && saved.thiefWinsWithoutSpawn >= 0
        ? Math.floor(saved.thiefWinsWithoutSpawn)
        : 0,
    thiefWinsWithout4Plus:
      typeof saved.thiefWinsWithout4Plus === 'number' && saved.thiefWinsWithout4Plus >= 0
        ? Math.floor(saved.thiefWinsWithout4Plus)
        : 0,
  };
}
