import type { CardDefinition, StarRating } from '../types/game';
import { CARDS, getCard } from '../data';
import { getHeroMaxHp, getMaxDeckSlots } from './heroProgression';
import { nextFloat, pickRandom, rollChance } from './rng';

export type ThiefTier = 'rookie' | 'veteran' | 'elite';

export interface ThiefTierConfig {
  tier: ThiefTier;
  label: string;
  weight: number;
  minMultiplier: number;
  maxMultiplier: number;
}

export interface ThiefRateEntry {
  stars: StarRating;
  weight: number;
}

export interface ThiefEncounterCard {
  cardId: string;
  level: number;
  statMultiplier: number;
}

export interface ThiefEncounter {
  id: string;
  tier: ThiefTier;
  tierLabel: string;
  strengthMultiplier: number;
  enemyName: string;
  enemyLevel: number;
  enemyMaxHp: number;
  enemyDeck: ThiefEncounterCard[];
  stakeGold: number;
  seed: number;
}

export const THIEF_SPAWN_CHANCE = 20;
export const THIEF_SPAWN_PITY_WINS = 5;
export const THIEF_ENTRY_GOLD = 200;
export const THIEF_REWARD_PITY_WINS = 11;

export const THIEF_TIERS: ThiefTierConfig[] = [
  { tier: 'rookie', label: 'Rookie', weight: 45, minMultiplier: 0.8, maxMultiplier: 1.0 },
  { tier: 'veteran', label: 'Veteran', weight: 45, minMultiplier: 1.0, maxMultiplier: 1.2 },
  { tier: 'elite', label: 'Elite', weight: 10, minMultiplier: 1.2, maxMultiplier: 1.4 },
];

export const THIEF_STANDARD_REWARD_RATES: ThiefRateEntry[] = [
  { stars: 1, weight: 50 },
  { stars: 2, weight: 25 },
  { stars: 3, weight: 15 },
  { stars: 4, weight: 7 },
  { stars: 5, weight: 3 },
];

export const THIEF_ELITE_REWARD_RATES: ThiefRateEntry[] = [
  { stars: 1, weight: 20 },
  { stars: 2, weight: 30 },
  { stars: 3, weight: 30 },
  { stars: 4, weight: 14 },
  { stars: 5, weight: 6 },
];

export function getThiefRewardRates(tier: ThiefTier): ThiefRateEntry[] {
  return tier === 'elite' ? THIEF_ELITE_REWARD_RATES : THIEF_STANDARD_REWARD_RATES;
}

export function computeThiefStakeGold(currentGold: number): number {
  return Math.max(0, Math.min(THIEF_ENTRY_GOLD, Math.floor(currentGold)));
}

/**
 * Pure spawn check after a campaign win.
 * 20% chance normally; guaranteed on the 5th campaign win without a Thief.
 */
export function rollThiefSpawn(
  winsWithoutSpawn: number,
  rngState: number
): { spawned: boolean; nextWinsWithoutSpawn: number; nextRngState: number } {
  const safeWins = Math.max(0, Math.floor(winsWithoutSpawn));
  const nextCount = safeWins + 1;

  if (nextCount >= THIEF_SPAWN_PITY_WINS) {
    return { spawned: true, nextWinsWithoutSpawn: 0, nextRngState: rngState };
  }

  const roll = rollChance(rngState, THIEF_SPAWN_CHANCE);
  if (roll.value) {
    return { spawned: true, nextWinsWithoutSpawn: 0, nextRngState: roll.nextState };
  }

  return { spawned: false, nextWinsWithoutSpawn: nextCount, nextRngState: roll.nextState };
}

function rollWeighted<T extends { weight: number }>(
  entries: readonly T[],
  rngState: number
): { value: T; nextState: number } {
  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  const f = nextFloat(rngState);
  let target = f.value * totalWeight;
  for (const entry of entries) {
    if (target < entry.weight) {
      return { value: entry, nextState: f.nextState };
    }
    target -= entry.weight;
  }
  return { value: entries[entries.length - 1], nextState: f.nextState };
}

/**
 * Pure Thief encounter generator.
 * Builds a random deck within the player's slot cap with stars close to the player's deck,
 * scaling both card stats and Hero HP by the rolled tier strength multiplier.
 */
export function generateThiefEncounter(
  playerLevel: number,
  playerGold: number,
  playerDeck: Array<{ cardId: string; level: number }>,
  rngState: number
): { encounter: ThiefEncounter; nextRngState: number } {
  let state = rngState | 0;

  const tierRoll = rollWeighted(THIEF_TIERS, state);
  state = tierRoll.nextState;
  const tierCfg = tierRoll.value;

  const multRoll = nextFloat(state);
  state = multRoll.nextState;
  const rawMult =
    tierCfg.minMultiplier + multRoll.value * (tierCfg.maxMultiplier - tierCfg.minMultiplier);
  const strengthMultiplier = Math.round(rawMult * 100) / 100;

  const maxSlots = getMaxDeckSlots(playerLevel);
  const deckSize = Math.max(1, Math.min(maxSlots, playerDeck.length || 1));

  const enemyDeck: ThiefEncounterCard[] = [];
  for (let i = 0; i < deckSize; i++) {
    const refRoll = pickRandom(playerDeck, state);
    state = refRoll.nextState;
    const refEntry = refRoll.value ?? { cardId: 'k1_squire', level: 0 };
    const refCard = getCard(refEntry.cardId);

    // Keep star rating close to the player's deck: 20% -1, 60% same, 20% +1
    const shiftRoll = nextFloat(state);
    state = shiftRoll.nextState;
    const delta = shiftRoll.value < 0.2 ? -1 : shiftRoll.value >= 0.8 ? 1 : 0;
    const targetStars = Math.max(1, Math.min(5, refCard.stars + delta)) as StarRating;

    const pool = CARDS.filter((c) => c.stars === targetStars);
    const pick = pickRandom(pool, state);
    state = pick.nextState;
    const chosenCard = pick.value ?? refCard;

    enemyDeck.push({
      cardId: chosenCard.id,
      level: Math.max(0, Math.min(10, Math.floor(refEntry.level))),
      statMultiplier: strengthMultiplier,
    });
  }

  const enemyMaxHp = Math.max(100, Math.round(getHeroMaxHp(playerLevel) * strengthMultiplier));
  const seedRoll = nextFloat(state);
  state = seedRoll.nextState;
  const encounterSeed = Math.floor(seedRoll.value * 0x7fffffff) || 1;

  return {
    encounter: {
      id: `thief_${encounterSeed}`,
      tier: tierCfg.tier,
      tierLabel: tierCfg.label,
      strengthMultiplier,
      enemyName: `${tierCfg.label} Thief`,
      enemyLevel: playerLevel,
      enemyMaxHp,
      enemyDeck,
      stakeGold: computeThiefStakeGold(playerGold),
      seed: encounterSeed,
    },
    nextRngState: state,
  };
}

/**
 * Pure reward roll for defeating a Thief.
 * Pity: after 11 Thief wins without a 4★+, the next win guarantees a 4★ or 5★ card.
 */
export function rollThiefReward(
  tier: ThiefTier,
  winsWithout4Plus: number,
  rngState: number
): {
  stars: StarRating;
  cardDef: CardDefinition;
  usedPity: boolean;
  nextWinsWithout4Plus: number;
  nextRngState: number;
} {
  const safeWins = Math.max(0, Math.floor(winsWithout4Plus));
  const usedPity = safeWins >= THIEF_REWARD_PITY_WINS;
  const baseRates = getThiefRewardRates(tier);
  const rates = usedPity ? baseRates.filter((r) => r.stars >= 4) : baseRates;

  const starRoll = rollWeighted(rates, rngState);
  const stars = starRoll.value.stars;

  const pool = CARDS.filter((c) => c.stars === stars);
  const cardRoll = pickRandom(pool, starRoll.nextState);
  const cardDef = cardRoll.value ?? pool[0];

  const nextWinsWithout4Plus = stars >= 4 ? 0 : safeWins + 1;

  return {
    stars,
    cardDef,
    usedPity,
    nextWinsWithout4Plus,
    nextRngState: cardRoll.nextState,
  };
}
