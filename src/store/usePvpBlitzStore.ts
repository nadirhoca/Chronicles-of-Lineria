import { create } from 'zustand';
import type { HeroProfile, OwnedCard, StarRating } from '../types/game';
import { CARDS, CARD_BY_ID, getCard } from '../data';
import { PVP_MAX_POWERUPS, PVP_POWERUP_BY_ID } from '../data/pvpPowerups';
import { applyXp, getHeroMaxHp } from '../engine/heroProgression';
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
import type { PvpPlayerConfig } from '../engine/pvpEngine';
import type { BattleLogRecord } from '../utils/battleLogExport';
import type { FiveStarPullSource } from '../utils/pvpTransport';
import {
  PACK_CONFIG,
  type ActionResult,
  type PackType,
  type SalvageResult,
  type SummonResult,
  type ThiefVictoryClaimResult,
  type VictoryClaimResult,
} from './useGameStore';

export const PVP_BLITZ_STARTING_GOLD = 1000;
export const PVP_DEFAULT_CAMPAIGN_TOKENS = 20;

export interface PvpBlitzInitOptions {
  heroName?: string;
  campaignTokens?: number;
  startingGold?: number;
}

export interface BlitzFiveStarPullEvent {
  id: number;
  source: FiveStarPullSource;
}

export interface PvpBlitzStoreState {
  hero: HeroProfile;
  clearedStages: number[];
  nextInstanceSeq: number;
  lastBattleLog: BattleLogRecord | null;
  lineriaPullsSince4Plus: number;
  lineriaPullsSince5: number;
  thiefWinsWithoutSpawn: number;
  thiefWinsWithout4Plus: number;

  // Blitz-specific ephemeral state
  campaignTokensRemaining: number;
  campaignTokensMax: number;
  purchasedPowerups: string[];
  lastFiveStarPull: BlitzFiveStarPullEvent | null;

  // Lifecycle
  initBlitzSession: (options?: PvpBlitzInitOptions) => void;
  resetBlitzSession: () => void;
  spendCampaignToken: () => boolean;
  buyPowerup: (powerupId: string) => ActionResult;
  refundPowerup: (index: number) => ActionResult;

  // Shared gameplay actions (matching useGameStore signatures)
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

function createInitialBlitzData(options?: PvpBlitzInitOptions) {
  const tokens = Math.max(
    1,
    Math.min(100, Math.floor(options?.campaignTokens ?? PVP_DEFAULT_CAMPAIGN_TOKENS))
  );
  const startingGold = Math.max(
    0,
    Math.min(5000, Math.floor(options?.startingGold ?? PVP_BLITZ_STARTING_GOLD))
  );
  const cleanName = options?.heroName?.trim().slice(0, 28) || 'Warden of Lineria';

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
      name: cleanName,
      level: 1,
      xp: 0,
      gold: startingGold,
      ownedCards,
      deckInstanceIds: ['card_1', 'card_3', 'card_6'],
    } as HeroProfile,
    clearedStages: [] as number[],
    nextInstanceSeq: 7,
    lastBattleLog: null as BattleLogRecord | null,
    lineriaPullsSince4Plus: 0,
    lineriaPullsSince5: 0,
    thiefWinsWithoutSpawn: 0,
    thiefWinsWithout4Plus: 0,
    campaignTokensRemaining: tokens,
    campaignTokensMax: tokens,
    purchasedPowerups: [] as string[],
    lastFiveStarPull: null as BlitzFiveStarPullEvent | null,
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

/**
 * Isolated ephemeral in-memory store for Friend PvP (P2P) Stage 1 Blitz Prep & Stage 2 Lock-In.
 * NEVER persists to localStorage and NEVER touches `chronicles-of-lineria-save-v1`.
 */
export const usePvpBlitzStore = create<PvpBlitzStoreState>()((set, get) => ({
  ...createInitialBlitzData(),

  initBlitzSession: (options) => {
    set(createInitialBlitzData(options));
  },

  resetBlitzSession: () => {
    set(createInitialBlitzData());
  },

  spendCampaignToken: () => {
    const { campaignTokensRemaining } = get();
    if (campaignTokensRemaining <= 0) {
      return false;
    }
    set({ campaignTokensRemaining: campaignTokensRemaining - 1 });
    return true;
  },

  buyPowerup: (powerupId) => {
    const { hero, purchasedPowerups } = get();
    const def = PVP_POWERUP_BY_ID[powerupId];
    if (!def) {
      return { ok: false, reason: 'Unknown powerup.' };
    }
    if (purchasedPowerups.length >= PVP_MAX_POWERUPS) {
      return { ok: false, reason: `Maximum ${PVP_MAX_POWERUPS} tactical powerups allowed.` };
    }
    if (hero.gold < def.cost) {
      return { ok: false, reason: `Need ${def.cost} Gold (have ${hero.gold}).` };
    }
    set({
      hero: { ...hero, gold: hero.gold - def.cost },
      purchasedPowerups: [...purchasedPowerups, def.id],
    });
    return { ok: true };
  },

  refundPowerup: (index) => {
    const { hero, purchasedPowerups } = get();
    if (index < 0 || index >= purchasedPowerups.length) {
      return { ok: false, reason: 'Powerup not found.' };
    }
    const id = purchasedPowerups[index];
    const def = PVP_POWERUP_BY_ID[id];
    if (!def) {
      return { ok: false, reason: 'Unknown powerup.' };
    }
    const next = [...purchasedPowerups];
    next.splice(index, 1);
    set({
      hero: { ...hero, gold: hero.gold + def.cost },
      purchasedPowerups: next,
    });
    return { ok: true };
  },

  setHeroName: (name) => {
    const trimmed = name.trim().slice(0, 28);
    if (!trimmed) return;
    set((state) => ({
      hero: { ...state.hero, name: trimmed },
    }));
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
    const goldCost = getUpgradeGoldCost(def.stars, card.level);
    if (hero.gold < goldCost) {
      return { ok: false, reason: `Requires ${goldCost.toLocaleString()} Gold.` };
    }

    set({
      hero: {
        ...hero,
        gold: hero.gold - goldCost,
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
      ...(pickedDef.stars === 5
        ? { lastFiveStarPull: { id: nextInstanceSeq, source: 'summon_altar' as const } }
        : {}),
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
      ...(reward.cardDef.stars === 5
        ? { lastFiveStarPull: { id: nextInstanceSeq, source: 'catching_thief' as const } }
        : {}),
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
}));

/**
 * Serializes the current Blitz Hero + War Deck + Tactical Powerups into a `PvpPlayerConfig`
 * ready to send over P2P on Stage 2 Lock-In.
 */
export function buildPvpPlayerConfigFromBlitz(): PvpPlayerConfig {
  const { hero, purchasedPowerups } = usePvpBlitzStore.getState();
  const deck = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((owned) => ({
      instanceId: owned.instanceId,
      cardId: owned.definitionId,
      level: owned.level,
    }));

  return {
    name: hero.name,
    level: hero.level,
    maxHp: getHeroMaxHp(hero.level),
    deck,
    powerups: [...purchasedPowerups],
  };
}
