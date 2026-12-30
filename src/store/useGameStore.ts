import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { CardDefinition, HeroProfile, OwnedCard, StarRating } from '../types/game';
import { CARDS, CARD_BY_ID, getCard } from '../data';
import { applyXp } from '../engine/heroProgression';
import {
  canSacrificeDuplicate,
  getSalvageGold,
  getUpgradeGoldCost,
  MAX_CARD_LEVEL,
} from '../engine/stats';
import { validateDeck } from '../engine/deckValidator';
import {
  computeThiefStakeGold,
  generateThiefEncounter,
  rollThiefReward,
  rollThiefSpawn,
  type ThiefEncounter,
  type ThiefTier,
} from '../engine/thiefHunt';
import type { BattleLogRecord } from '../utils/battleLogExport';
import { setGlobalSfxVolume } from '../utils/sfx';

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

export type PackType = 'standard' | 'lineria';

export const PACK_CONFIG: Record<
  PackType,
  {
    name: string;
    cost: number;
    description: string;
    rates: Array<{ stars: StarRating; weight: number }>;
  }
> = {
  standard: {
    name: 'Standard Pack',
    cost: 50,
    description:
      'Summon 1 warrior from the realms. High chance for 1★–2★ recruits with a 10% Rare pull.',
    rates: [
      { stars: 1, weight: 55 },
      { stars: 2, weight: 35 },
      { stars: 3, weight: 10 },
    ],
  },
  lineria: {
    name: 'Lineria Pack',
    cost: 600,
    description:
      'Arcane covenant pack guaranteed 2★ or higher, with boosted 4★ Epic and 5★ Legendary odds plus pity protection.',
    rates: [
      { stars: 2, weight: 45 },
      { stars: 3, weight: 33 },
      { stars: 4, weight: 17 },
      { stars: 5, weight: 5 },
    ],
  },
};

export interface ActionResult {
  ok: boolean;
  reason?: string;
}

export interface SummonResult extends ActionResult {
  ownedCard?: OwnedCard;
  cardDef?: CardDefinition;
}

export interface SalvageResult extends ActionResult {
  goldRefunded?: number;
}

export interface VictoryClaimResult {
  goldAdded: number;
  xpAdded: number;
  levelsGained: number;
  previousLevel: number;
  newLevel: number;
  isFirstClear: boolean;
  thiefEncounter: ThiefEncounter | null;
}

export interface ThiefVictoryClaimResult {
  goldReturned: number;
  ownedCard: OwnedCard;
  cardDef: CardDefinition;
  usedPity: boolean;
  newWinsWithout4Plus: number;
}

interface GameStoreState {
  hero: HeroProfile;
  clearedStages: number[];
  sfxEnabled: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  musicVolume: number;
  nextInstanceSeq: number;
  lastBattleLog: BattleLogRecord | null;
  lineriaPullsSince4Plus: number;
  lineriaPullsSince5: number;
  thiefWinsWithoutSpawn: number;
  thiefWinsWithout4Plus: number;

  // Actions
  setHeroName: (name: string) => void;
  setSfxEnabled: (enabled: boolean) => void;
  setSfxVolume: (volume: number) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setMusicVolume: (volume: number) => void;
  addCardToDeck: (instanceId: string) => ActionResult;
  removeCardFromDeck: (instanceId: string) => void;
  upgradeCardWithGold: (instanceId: string) => ActionResult;
  upgradeCardWithDuplicate: (targetInstanceId: string, fodderInstanceId: string) => ActionResult;
  salvageCard: (instanceId: string) => SalvageResult;
  summonPack: (packType: PackType) => SummonResult;
  claimBattleVictory: (
    stageNumber: number | null,
    rewardGold: number,
    rewardXp: number,
    thiefRngSeed?: number
  ) => VictoryClaimResult;
  startThiefChase: () => number;
  claimThiefVictory: (
    tier: ThiefTier,
    stakeGold: number,
    rngSeed?: number
  ) => ThiefVictoryClaimResult;
  saveBattleLog: (record: BattleLogRecord) => void;
  resetSave: () => void;
}

function createInitialState(): Pick<
  GameStoreState,
  | 'hero'
  | 'clearedStages'
  | 'sfxEnabled'
  | 'sfxVolume'
  | 'musicEnabled'
  | 'musicVolume'
  | 'nextInstanceSeq'
  | 'lastBattleLog'
  | 'lineriaPullsSince4Plus'
  | 'lineriaPullsSince5'
  | 'thiefWinsWithoutSpawn'
  | 'thiefWinsWithout4Plus'
> {
  // Starter Player State from GAME_SPEC.md §9:
  // Hero Level 1 (maxDeckCost = 12, maxDeckSlots = 3, maxHp = 1120), 600 Gold, 0 XP
  // Starting 6 Cards (all Lv 0): k1_squire (2), f1_scout (2), e1_goblin (3), a1_sprite (3), k2_cleric (5), a2_falconer (5)
  // Default War Deck: k1_squire (2) + e1_goblin (3) + a2_falconer (5) = 10/12 Cost, 3/3 Slots
  const ownedCards: OwnedCard[] = [
    { instanceId: 'card_1', definitionId: 'k1_squire', level: 0 },
    { instanceId: 'card_2', definitionId: 'f1_scout', level: 0 },
    { instanceId: 'card_3', definitionId: 'e1_goblin', level: 0 },
    { instanceId: 'card_4', definitionId: 'a1_sprite', level: 0 },
    { instanceId: 'card_5', definitionId: 'k2_cleric', level: 0 },
    { instanceId: 'card_6', definitionId: 'a2_falconer', level: 0 },
  ];

  return {
    hero: {
      name: 'Warden of Lineria',
      level: 1,
      xp: 0,
      gold: 600,
      ownedCards,
      deckInstanceIds: ['card_1', 'card_3', 'card_6'],
    },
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

function rollStarRating(packType: PackType): StarRating {
  const rates = PACK_CONFIG[packType].rates;
  const roll = Math.random() * 100;
  let cumulative = 0;
  for (const r of rates) {
    cumulative += r.weight;
    if (roll < cumulative) {
      return r.stars;
    }
  }
  return rates[rates.length - 1].stars;
}

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      ...createInitialState(),

      setHeroName: (name) => {
        const trimmed = name.trim().slice(0, 28);
        if (!trimmed) return;
        set((state) => ({
          hero: { ...state.hero, name: trimmed },
        }));
      },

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

      addCardToDeck: (instanceId) => {
        const { hero } = get();
        if (hero.deckInstanceIds.includes(instanceId)) {
          return { ok: false, reason: 'This card copy is already in your War Deck.' };
        }
        const nextDeck = [...hero.deckInstanceIds, instanceId];
        const validation = validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, nextDeck);
        if (!validation.valid) {
          return { ok: false, reason: validation.errors[0] };
        }
        set({
          hero: {
            ...hero,
            deckInstanceIds: nextDeck,
          },
        });
        return { ok: true };
      },

      removeCardFromDeck: (instanceId) => {
        set((state) => ({
          hero: {
            ...state.hero,
            deckInstanceIds: state.hero.deckInstanceIds.filter((id) => id !== instanceId),
          },
        }));
      },

      upgradeCardWithGold: (instanceId) => {
        const { hero } = get();
        const card = hero.ownedCards.find((c) => c.instanceId === instanceId);
        if (!card) return { ok: false, reason: 'Card not found in collection.' };
        if (card.level >= MAX_CARD_LEVEL) {
          return { ok: false, reason: 'Card is already at max Level 10.' };
        }

        const def = getCard(card.definitionId);
        const cost = getUpgradeGoldCost(def.stars, card.level);
        if (hero.gold < cost) {
          return { ok: false, reason: `Requires ${cost.toLocaleString()} Gold.` };
        }

        set({
          hero: {
            ...hero,
            gold: hero.gold - cost,
            ownedCards: hero.ownedCards.map((c) =>
              c.instanceId === instanceId ? { ...c, level: c.level + 1 } : c
            ),
          },
        });
        return { ok: true };
      },

      upgradeCardWithDuplicate: (targetInstanceId, fodderInstanceId) => {
        const { hero } = get();
        const target = hero.ownedCards.find((c) => c.instanceId === targetInstanceId);
        const fodder = hero.ownedCards.find((c) => c.instanceId === fodderInstanceId);
        if (!target || !fodder) {
          return { ok: false, reason: 'Target or duplicate card not found.' };
        }
        if (!canSacrificeDuplicate(target, fodder)) {
          return {
            ok: false,
            reason: 'Only a duplicate copy of the exact same card can be sacrificed.',
          };
        }

        // Keep the War Deck valid and non-empty: if the sacrificed fodder was equipped
        // and the upgraded target isn't already in the deck, seamlessly swap target into its slot.
        const fodderInDeck = hero.deckInstanceIds.includes(fodderInstanceId);
        const targetInDeck = hero.deckInstanceIds.includes(targetInstanceId);
        const nextDeckIds =
          fodderInDeck && !targetInDeck
            ? hero.deckInstanceIds.map((id) => (id === fodderInstanceId ? targetInstanceId : id))
            : hero.deckInstanceIds.filter((id) => id !== fodderInstanceId);

        set({
          hero: {
            ...hero,
            ownedCards: hero.ownedCards
              .filter((c) => c.instanceId !== fodderInstanceId)
              .map((c) =>
                c.instanceId === targetInstanceId ? { ...c, level: c.level + 1 } : c
              ),
            deckInstanceIds: nextDeckIds,
          },
        });
        return { ok: true };
      },

      salvageCard: (instanceId) => {
        const { hero } = get();
        const card = hero.ownedCards.find((c) => c.instanceId === instanceId);
        if (!card) {
          return { ok: false, reason: 'Card not found in collection.' };
        }
        if (hero.ownedCards.length <= 1) {
          return { ok: false, reason: 'Cannot salvage your last remaining card.' };
        }
        const isInDeck = hero.deckInstanceIds.includes(instanceId);
        if (isInDeck && hero.deckInstanceIds.length <= 1) {
          return {
            ok: false,
            reason: 'Cannot salvage the last remaining card in your War Deck.',
          };
        }

        const def = getCard(card.definitionId);
        const refund = getSalvageGold(def.stars);

        set({
          hero: {
            ...hero,
            gold: hero.gold + refund,
            ownedCards: hero.ownedCards.filter((c) => c.instanceId !== instanceId),
            deckInstanceIds: hero.deckInstanceIds.filter((id) => id !== instanceId),
          },
        });

        return { ok: true, goldRefunded: refund };
      },

      summonPack: (packType) => {
        const state = get();
        const { hero, nextInstanceSeq } = state;
        const cfg = PACK_CONFIG[packType];
        if (hero.gold < cfg.cost) {
          return { ok: false, reason: `Requires ${cfg.cost.toLocaleString()} Gold.` };
        }

        let rolledStars: StarRating;
        let nextP4 = state.lineriaPullsSince4Plus ?? 0;
        let nextP5 = state.lineriaPullsSince5 ?? 0;

        if (packType === 'lineria') {
          const pullCount4 = nextP4 + 1;
          const pullCount5 = nextP5 + 1;

          if (pullCount5 >= 25) {
            rolledStars = 5;
          } else if (pullCount4 >= 10) {
            rolledStars = Math.random() < 0.8 ? 4 : 5;
          } else {
            rolledStars = rollStarRating('lineria');
          }

          nextP4 = rolledStars >= 4 ? 0 : pullCount4;
          nextP5 = rolledStars === 5 ? 0 : pullCount5;
        } else {
          rolledStars = rollStarRating(packType);
        }

        const pool = CARDS.filter((c) => c.stars === rolledStars);
        const pickedDef = pool[Math.floor(Math.random() * pool.length)];

        const newCard: OwnedCard = {
          instanceId: `card_${nextInstanceSeq}`,
          definitionId: pickedDef.id,
          level: 0,
        };

        set({
          hero: {
            ...hero,
            gold: hero.gold - cfg.cost,
            ownedCards: [...hero.ownedCards, newCard],
          },
          nextInstanceSeq: nextInstanceSeq + 1,
          lineriaPullsSince4Plus: nextP4,
          lineriaPullsSince5: nextP5,
        });

        return { ok: true, ownedCard: newCard, cardDef: pickedDef };
      },

      claimBattleVictory: (stageNumber, rewardGold, rewardXp, thiefRngSeed) => {
        const { hero, clearedStages, thiefWinsWithoutSpawn } = get();
        const isFirstClear = stageNumber !== null && !clearedStages.includes(stageNumber);
        const actualGold =
          stageNumber === null ? rewardGold : isFirstClear ? rewardGold * 3 : rewardGold;
        const actualXp =
          stageNumber === null
            ? rewardXp
            : isFirstClear
            ? rewardXp * 2
            : Math.round(rewardXp * 0.5);

        const xpResult = applyXp(hero.level, hero.xp, actualXp);
        const nextGold = hero.gold + actualGold;
        const nextCleared = isFirstClear
          ? [...clearedStages, stageNumber!].sort((a, b) => a - b)
          : clearedStages;

        let nextThiefWinsWithoutSpawn = thiefWinsWithoutSpawn ?? 0;
        let thiefEncounter: ThiefEncounter | null = null;

        if (stageNumber !== null) {
          const seed =
            thiefRngSeed !== undefined
              ? thiefRngSeed
              : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff;
          const spawn = rollThiefSpawn(nextThiefWinsWithoutSpawn, seed);
          nextThiefWinsWithoutSpawn = spawn.nextWinsWithoutSpawn;

          if (spawn.spawned) {
            const playerDeck = hero.deckInstanceIds
              .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
              .filter((c): c is NonNullable<typeof c> => Boolean(c))
              .map((owned) => ({ cardId: owned.definitionId, level: owned.level }));
            const gen = generateThiefEncounter(
              xpResult.level,
              nextGold,
              playerDeck,
              spawn.nextRngState
            );
            thiefEncounter = gen.encounter;
          }
        }

        set({
          hero: {
            ...hero,
            level: xpResult.level,
            xp: xpResult.xp,
            gold: nextGold,
          },
          clearedStages: nextCleared,
          thiefWinsWithoutSpawn: nextThiefWinsWithoutSpawn,
        });

        return {
          goldAdded: actualGold,
          xpAdded: actualXp,
          levelsGained: xpResult.levelsGained,
          previousLevel: hero.level,
          newLevel: xpResult.level,
          isFirstClear,
          thiefEncounter,
        };
      },

      startThiefChase: () => {
        const { hero } = get();
        const stake = computeThiefStakeGold(hero.gold);
        set({
          hero: {
            ...hero,
            gold: Math.max(0, hero.gold - stake),
          },
        });
        return stake;
      },

      claimThiefVictory: (tier, stakeGold, rngSeed) => {
        const { hero, nextInstanceSeq, thiefWinsWithout4Plus } = get();
        const safeStake = Math.max(0, Math.floor(stakeGold));
        const seed =
          rngSeed !== undefined
            ? rngSeed
            : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff;

        const reward = rollThiefReward(tier, thiefWinsWithout4Plus ?? 0, seed);
        const newCard: OwnedCard = {
          instanceId: `card_${nextInstanceSeq}`,
          definitionId: reward.cardDef.id,
          level: 0,
        };

        set({
          hero: {
            ...hero,
            gold: hero.gold + safeStake,
            ownedCards: [...hero.ownedCards, newCard],
          },
          nextInstanceSeq: nextInstanceSeq + 1,
          thiefWinsWithout4Plus: reward.nextWinsWithout4Plus,
        });

        return {
          goldReturned: safeStake,
          ownedCard: newCard,
          cardDef: reward.cardDef,
          usedPity: reward.usedPity,
          newWinsWithout4Plus: reward.nextWinsWithout4Plus,
        };
      },

      saveBattleLog: (record) => set({ lastBattleLog: record }),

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
