import type { CardDefinition, OwnedCard } from '../types/game';
import { getMaxDeckCost, getMaxDeckSlots } from './heroProgression';

export interface DeckValidationResult {
  valid: boolean;
  totalCost: number;
  maxCost: number;
  totalSlots: number;
  maxSlots: number;
  errors: string[];
}

/**
 * Validates a War Deck against Hero Level cost cap and slot cap (GAME_SPEC.md §4).
 * Duplicate copies of the same card definition (separate OwnedCard instances) ARE allowed.
 * Duplicate instanceIds are rejected.
 */
export function validateDeck(
  heroLevel: number,
  cards: readonly CardDefinition[] | Record<string, CardDefinition>,
  ownedCards: readonly OwnedCard[],
  deckInstanceIds: readonly string[]
): DeckValidationResult {
  const maxCost = getMaxDeckCost(heroLevel);
  const maxSlots = getMaxDeckSlots(heroLevel);
  const errors: string[] = [];

  const cardMap: Record<string, CardDefinition> = Array.isArray(cards)
    ? Object.fromEntries(cards.map((c) => [c.id, c]))
    : (cards as Record<string, CardDefinition>);

  const ownedMap = new Map<string, OwnedCard>();
  for (const owned of ownedCards) {
    ownedMap.set(owned.instanceId, owned);
  }

  const seenInstances = new Set<string>();
  let totalCost = 0;

  for (const instId of deckInstanceIds) {
    if (seenInstances.has(instId)) {
      errors.push(`Duplicate card instance in deck: ${instId}`);
      continue;
    }
    seenInstances.add(instId);

    const owned = ownedMap.get(instId);
    if (!owned) {
      errors.push(`Owned card instance not found: ${instId}`);
      continue;
    }

    const def = cardMap[owned.definitionId];
    if (!def) {
      errors.push(`Card definition not found: ${owned.definitionId}`);
      continue;
    }

    totalCost += def.cost;
  }

  const totalSlots = deckInstanceIds.length;

  if (totalSlots > maxSlots) {
    errors.push(`Deck exceeds slot cap (${totalSlots}/${maxSlots} slots at Hero Lv ${heroLevel}).`);
  }

  if (totalCost > maxCost) {
    errors.push(`Deck exceeds cost cap (${totalCost}/${maxCost} cost at Hero Lv ${heroLevel}).`);
  }

  return {
    valid: errors.length === 0,
    totalCost,
    maxCost,
    totalSlots,
    maxSlots,
    errors,
  };
}
