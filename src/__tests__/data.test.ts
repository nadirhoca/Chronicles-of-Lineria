import { describe, expect, it } from 'vitest';
import { CARDS, SKILL_BY_ID, getCard, statsAtLevel } from '../data';

describe('card database integrity', () => {
  it('loads exactly 100 cards', () => {
    expect(CARDS).toHaveLength(100);
  });

  it('references only valid skill IDs', () => {
    for (const card of CARDS) {
      for (const slot of card.skills) {
        expect(SKILL_BY_ID[slot.skillId], `${card.id} -> ${slot.skillId}`).toBeDefined();
      }
    }
  });

  it('caps e4_behemoth Lv 10 HP at 2150', () => {
    const behemoth = getCard('e4_behemoth');
    expect(statsAtLevel(behemoth, 10).hp).toBe(2150);
  });
});
