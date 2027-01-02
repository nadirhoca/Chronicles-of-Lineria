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

export interface SharedGameSliceData {
  hero: HeroProfile;
  clearedStages: number[];
  nextInstanceSeq: number;
  lastBattleLog: BattleLogRecord | null;
  lineriaPullsSince4Plus: number;
  lineriaPullsSince5: number;
  thiefWinsWithoutSpawn: number;
  thiefWinsWithout4Plus: number;
}

export interface SharedGameSliceActions {
  setHeroName: (name: string) => void;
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
}

/**
 * Starter Hero Profile from GAME_SPEC.md §9:
 * Hero Level 1 (maxDeckCost = 12, maxDeckSlots = 3, maxHp = 1120), 0 XP.
 * Starting 6 Cards (all Lv 0): k1_squire, f1_scout, e1_goblin, a1_sprite, k2_cleric, a2_falconer.
 * Default War Deck: k1_squire (2) + e1_goblin (3) + a2_falconer (5) = 10/12 Cost, 3/3 Slots.
 */
export function createStarterHero(name: string, gold: number): HeroProfile {
  const ownedCards: OwnedCard[] = [
    { instanceId: 'card_1', definitionId: 'k1_squire', level: 0 },
    { instanceId: 'card_2', definitionId: 'f1_scout', level: 0 },
    { instanceId: 'card_3', definitionId: 'e1_goblin', level: 0 },
    { instanceId: 'card_4', definitionId: 'a1_sprite', level: 0 },
    { instanceId: 'card_5', definitionId: 'k2_cleric', level: 0 },
    { instanceId: 'card_6', definitionId: 'a2_falconer', level: 0 },
  ];

  return {
    name,
    level: 1,
    xp: 0,
    gold,
    ownedCards,
    deckInstanceIds: ['card_1', 'card_3', 'card_6'],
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

type SliceSet<T extends SharedGameSliceData> = (
  partial: Partial<T> | ((state: T) => Partial<T>)
) => void;
type SliceGet<T extends SharedGameSliceData> = () => T;

/**
 * Shared gameplay action factory used by both permanent Solo Campaign (`useGameStore`)
 * and isolated in-memory PvP Blitz (`usePvpBlitzStore`).
 */
export function createSharedGameActions<T extends SharedGameSliceData>(
  set: SliceSet<T>,
  get: SliceGet<T>
): SharedGameSliceActions {
  return {
    setHeroName: (name) => {
      const trimmed = name.trim().slice(0, 28);
      if (!trimmed) return;
      set((state) => ({
        hero: { ...state.hero, name: trimmed },
      }) as Partial<T>);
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
      } as Partial<T>);
      return { ok: true };
    },

    removeCardFromDeck: (instanceId) => {
      set((state) => ({
        hero: {
          ...state.hero,
          deckInstanceIds: state.hero.deckInstanceIds.filter((id) => id !== instanceId),
        },
      }) as Partial<T>);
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
      } as Partial<T>);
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
      } as Partial<T>);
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
      } as Partial<T>);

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
      } as Partial<T>);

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
      } as Partial<T>);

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
      } as Partial<T>);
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
      } as Partial<T>);

      return {
        goldReturned: safeStake,
        ownedCard: newCard,
        cardDef: reward.cardDef,
        usedPity: reward.usedPity,
        newWinsWithout4Plus: reward.nextWinsWithout4Plus,
      };
    },

    saveBattleLog: (record) => set({ lastBattleLog: record } as Partial<T>),
  };
}
