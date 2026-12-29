import type { CardDefinition, CardSkillSlot, OwnedCard, StarRating } from '../types/game';
import { statsAtLevel, unlockedSkills } from '../data';

export const MAX_CARD_LEVEL = 10;

/**
 * Total Gold required to upgrade a card from Lv 0 -> Lv 10 by Star Tier (Balance Patch v2).
 */
export const TIER_UPGRADE_TOTAL: Record<StarRating, number> = {
  1: 600,
  2: 1500,
  3: 3500,
  4: 8500,
  5: 18000,
};

/**
 * Gold refunded when salvaging an unwanted card by Star Tier (Balance Patch v2).
 */
export const SALVAGE_GOLD_REFUND: Record<StarRating, number> = {
  1: 30,
  2: 80,
  3: 220,
  4: 600,
  5: 1500,
};

export function getSalvageGold(stars: StarRating): number {
  return SALVAGE_GOLD_REFUND[stars];
}

/**
 * Gold cost to upgrade from currentLevel (L) to L + 1:
 * round(tierTotal * (L + 1) / 55)
 * Returns 0 if already at MAX_CARD_LEVEL (10).
 */
export function getUpgradeGoldCost(stars: StarRating, currentLevel: number): number {
  const clamped = Math.max(0, Math.floor(currentLevel));
  if (clamped >= MAX_CARD_LEVEL) return 0;
  const tierTotal = TIER_UPGRADE_TOTAL[stars];
  return Math.round((tierTotal * (clamped + 1)) / 55);
}

/**
 * Duplicate sacrifice rule (GAME_SPEC.md §5):
 * Sacrificing 1 duplicate copy of the SAME card definition grants 1 free level.
 * No other fodder cards are accepted.
 */
export function canSacrificeDuplicate(target: OwnedCard, fodder: OwnedCard): boolean {
  if (target.level >= MAX_CARD_LEVEL) return false;
  if (target.instanceId === fodder.instanceId) return false;
  return target.definitionId === fodder.definitionId;
}

export function getCardStats(card: CardDefinition, level: number): { hp: number; atk: number } {
  return statsAtLevel(card, level);
}

export function getUnlockedCardSkills(card: CardDefinition, level: number): CardSkillSlot[] {
  return unlockedSkills(card, level);
}

export { statsAtLevel, unlockedSkills };
