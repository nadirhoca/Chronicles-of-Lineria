import type { CardDefinition, Faction, StarRating } from '../types/game';
import { CARD_BY_ID, CARDS, statsAtLevel, unlockedSkills } from '../data';
import type { PvpPlayerConfig } from './pvpEngine';
import { nextFloat, shuffle } from './rng';

export type FreeDuelCostCap = 30 | 60 | 100 | 150 | null;
export type FreeDuelCardLevel = 0 | 5 | 10;
export type FreeDuelStarMode = 'hierarchy' | 'custom';
export type FreeDuelHeroHpMode = 'fast' | 'auto' | 'epic';
export type FreeDuelTurnSeconds = 20 | 30 | 45;
export type FreeDuelAiStyle = 'balanced' | 'aggressive' | 'defensive';
export type FreeDuelAutoArchetype = 'balanced' | 'aggro' | 'control' | 'random';

export interface FreeDuelRules {
  costCap: FreeDuelCostCap;
  cardLevel: FreeDuelCardLevel;
  starMode: FreeDuelStarMode;
  allowedStars: StarRating[];
  allowedFactions: Faction[];
  singleton: boolean;
  mirrorMatch: boolean;
  minCards: number;
  maxCards: number;
  heroHpMode: FreeDuelHeroHpMode;
  duelTurnSeconds?: FreeDuelTurnSeconds;
}

export interface FreeDuelPreset {
  id: string;
  name: string;
  description: string;
  rules: FreeDuelRules;
}

export interface FreeDuelRulesValidationResult {
  valid: boolean;
  reason?: string;
  eligibleCardCount: number;
  minPossibleCost: number;
}

export interface FreeDuelDeckValidationResult {
  valid: boolean;
  errors: string[];
  totalCost: number;
  starCounts: Record<StarRating, number>;
}

export const FREE_DUEL_ALL_FACTIONS: readonly Faction[] = ['kingdom', 'forest', 'earth', 'air'];
export const FREE_DUEL_ALL_STARS: readonly StarRating[] = [1, 2, 3, 4, 5];
export const FREE_DUEL_COST_OPTIONS: readonly FreeDuelCostCap[] = [30, 60, 100, 150, null];
export const FREE_DUEL_LEVEL_OPTIONS: readonly FreeDuelCardLevel[] = [0, 5, 10];
export const FREE_DUEL_TURN_OPTIONS: readonly FreeDuelTurnSeconds[] = [20, 30, 45];
export const FREE_DUEL_MIN_CARDS = 3;
export const FREE_DUEL_MAX_CARDS = 10;

export const FREE_DUEL_HIERARCHY_CAPS: Partial<Record<StarRating, number>> = {
  5: 1,
  4: 2,
  3: 3,
};

export const FREE_DUEL_PRESETS: readonly FreeDuelPreset[] = [
  {
    id: 'standard_hierarchy',
    name: 'Standard Hierarchy',
    description: '60 Cost · Lv 10 · Max 1×5★, 2×4★, 3×3★ · Singleton',
    rules: {
      costCap: 60,
      cardLevel: 10,
      starMode: 'hierarchy',
      allowedStars: [1, 2, 3, 4, 5],
      allowedFactions: ['kingdom', 'forest', 'earth', 'air'],
      singleton: true,
      mirrorMatch: false,
      minCards: 3,
      maxCards: 10,
      heroHpMode: 'auto',
      duelTurnSeconds: 30,
    },
  },
  {
    id: 'grand_army',
    name: 'Grand Army',
    description: '100 Cost · Lv 10 · Army Hierarchy · Epic 10-card rosters',
    rules: {
      costCap: 100,
      cardLevel: 10,
      starMode: 'hierarchy',
      allowedStars: [1, 2, 3, 4, 5],
      allowedFactions: ['kingdom', 'forest', 'earth', 'air'],
      singleton: true,
      mirrorMatch: false,
      minCards: 3,
      maxCards: 10,
      heroHpMode: 'auto',
      duelTurnSeconds: 30,
    },
  },
  {
    id: 'peasant_war',
    name: 'Peasant War',
    description: '30 Cost · Lv 10 · 1★ & 2★ only · Fast skirmish',
    rules: {
      costCap: 30,
      cardLevel: 10,
      starMode: 'custom',
      allowedStars: [1, 2],
      allowedFactions: ['kingdom', 'forest', 'earth', 'air'],
      singleton: true,
      mirrorMatch: false,
      minCards: 3,
      maxCards: 10,
      heroHpMode: 'auto',
      duelTurnSeconds: 30,
    },
  },
  {
    id: 'pure_3_tactical',
    name: 'Pure 3★ Tactical',
    description: '60 Cost · Lv 10 · 3★ Rare cards only · Pure tactics',
    rules: {
      costCap: 60,
      cardLevel: 10,
      starMode: 'custom',
      allowedStars: [3],
      allowedFactions: ['kingdom', 'forest', 'earth', 'air'],
      singleton: true,
      mirrorMatch: false,
      minCards: 3,
      maxCards: 10,
      heroHpMode: 'auto',
      duelTurnSeconds: 30,
    },
  },
  {
    id: 'titan_chaos',
    name: 'Titan Chaos',
    description: 'Unlimited Cost · Lv 10 · All stars uncapped · All-out clash',
    rules: {
      costCap: null,
      cardLevel: 10,
      starMode: 'custom',
      allowedStars: [1, 2, 3, 4, 5],
      allowedFactions: ['kingdom', 'forest', 'earth', 'air'],
      singleton: true,
      mirrorMatch: false,
      minCards: 3,
      maxCards: 10,
      heroHpMode: 'auto',
      duelTurnSeconds: 30,
    },
  },
];

export const DEFAULT_FREE_DUEL_RULES: FreeDuelRules = cloneFreeDuelRules(
  FREE_DUEL_PRESETS[0].rules
);

export function cloneFreeDuelRules(rules: FreeDuelRules): FreeDuelRules {
  return {
    ...rules,
    allowedStars: [...rules.allowedStars],
    allowedFactions: [...rules.allowedFactions],
  };
}

/**
 * Safely computes Hero Max HP for Free Duel rules.
 * Guards against empty `allowedStars` so `Math.max` can never yield `-Infinity` or `NaN`.
 */
export function computeFreeDuelHeroMaxHp(rules: FreeDuelRules): number {
  const baseByCost =
    rules.costCap === null
      ? 14000
      : ({ 30: 2400, 60: 4000, 100: 6800, 150: 10200 } as Record<number, number>)[rules.costCap] ??
        4000;

  const levelMul = ({ 0: 0.6, 5: 0.8, 10: 1.0 } as Record<number, number>)[rules.cardLevel] ?? 1.0;
  const modeMul =
    ({ fast: 0.75, auto: 1.0, epic: 1.35 } as Record<string, number>)[rules.heroHpMode] ?? 1.0;

  let starMul = 1.0;
  if (
    rules.starMode === 'custom' &&
    Array.isArray(rules.allowedStars) &&
    rules.allowedStars.length > 0
  ) {
    const validStars = rules.allowedStars.filter(
      (s): s is StarRating => typeof s === 'number' && Number.isFinite(s) && s >= 1 && s <= 5
    );
    if (validStars.length > 0) {
      const maxStar = Math.max(...validStars);
      if (maxStar === 1) starMul = 0.65;
      else if (maxStar === 2) starMul = 0.8;
      else if (maxStar === 3) starMul = 0.9;
      else starMul = 1.0;
    }
  }

  const hp = Math.round((baseByCost * levelMul * starMul * modeMul) / 50) * 50;
  return Math.max(1000, hp);
}

/**
 * Returns all cards from the 100-card roster eligible under `rules` (ignoring Campaign ownership).
 */
export function getEligibleFreeDuelCards(rules: FreeDuelRules): CardDefinition[] {
  if (!Array.isArray(rules.allowedFactions) || rules.allowedFactions.length === 0) {
    return [];
  }
  if (
    rules.starMode === 'custom' &&
    (!Array.isArray(rules.allowedStars) || rules.allowedStars.length === 0)
  ) {
    return [];
  }

  const factionSet = new Set<Faction>(rules.allowedFactions);
  const starSet =
    rules.starMode === 'custom' ? new Set<StarRating>(rules.allowedStars) : null;

  return CARDS.filter(
    (card) => factionSet.has(card.faction) && (starSet === null || starSet.has(card.stars))
  );
}

function buildLegalCardSlots(
  eligibleCards: CardDefinition[],
  rules: FreeDuelRules
): CardDefinition[] {
  const maxCopies = rules.singleton ? 1 : 2;
  const byStar: Record<StarRating, CardDefinition[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };

  for (const card of eligibleCards) {
    for (let copy = 0; copy < maxCopies; copy++) {
      byStar[card.stars].push(card);
    }
  }

  const legalSlots: CardDefinition[] = [];
  for (const star of FREE_DUEL_ALL_STARS) {
    const tierSlots = byStar[star].sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
    if (rules.starMode === 'hierarchy') {
      const cap = FREE_DUEL_HIERARCHY_CAPS[star];
      if (cap !== undefined) {
        legalSlots.push(...tierSlots.slice(0, cap));
        continue;
      }
    }
    legalSlots.push(...tierSlots);
  }

  legalSlots.sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
  return legalSlots;
}

/**
 * Verifies that a FreeDuelRules configuration can actually form at least one legal deck.
 */
export function validateFreeDuelRules(rules: FreeDuelRules): FreeDuelRulesValidationResult {
  if (!Array.isArray(rules.allowedFactions) || rules.allowedFactions.length === 0) {
    return {
      valid: false,
      reason: 'Select at least one allowed faction.',
      eligibleCardCount: 0,
      minPossibleCost: 0,
    };
  }

  if (
    rules.starMode === 'custom' &&
    (!Array.isArray(rules.allowedStars) || rules.allowedStars.length === 0)
  ) {
    return {
      valid: false,
      reason: 'Select at least one star tier in Custom Stars mode.',
      eligibleCardCount: 0,
      minPossibleCost: 0,
    };
  }

  const minCards = Math.max(1, Math.floor(rules.minCards || FREE_DUEL_MIN_CARDS));
  const rawMaxCards = Math.floor(rules.maxCards || FREE_DUEL_MAX_CARDS);
  if (minCards > rawMaxCards) {
    return {
      valid: false,
      reason: 'Minimum cards cannot exceed maximum cards.',
      eligibleCardCount: 0,
      minPossibleCost: 0,
    };
  }

  const eligibleCards = getEligibleFreeDuelCards(rules);
  const legalSlots = buildLegalCardSlots(eligibleCards, rules);

  if (legalSlots.length < minCards) {
    return {
      valid: false,
      reason: `Only ${legalSlots.length} legal card slot${legalSlots.length === 1 ? '' : 's'} available — allow more stars, factions, or 2-copy decks to reach ${minCards} cards.`,
      eligibleCardCount: eligibleCards.length,
      minPossibleCost: 0,
    };
  }

  const minPossibleCost = legalSlots.slice(0, minCards).reduce((sum, c) => sum + c.cost, 0);

  if (rules.costCap !== null && minPossibleCost > rules.costCap) {
    if (rules.starMode === 'custom') {
      const sortedStars = Array.from(new Set(rules.allowedStars)).sort((a, b) => a - b);
      const starLabel =
        sortedStars.length === 1
          ? `Only ${sortedStars[0]}★ cards`
          : `Selected ${sortedStars.map((s) => `${s}★`).join('/')} cards`;
      return {
        valid: false,
        reason: `${starLabel} need at least ${minPossibleCost} Cost for ${minCards} cards — raise Cost Limit or allow lower stars.`,
        eligibleCardCount: eligibleCards.length,
        minPossibleCost,
      };
    }

    return {
      valid: false,
      reason: `Minimum ${minCards}-card deck requires at least ${minPossibleCost} Cost (exceeds Cost Limit ${rules.costCap}).`,
      eligibleCardCount: eligibleCards.length,
      minPossibleCost,
    };
  }

  return {
    valid: true,
    eligibleCardCount: eligibleCards.length,
    minPossibleCost,
  };
}

/**
 * Returns the minimum Cost required to build a legal `minCards` deck under the active
 * faction, star, and copy rules, plus the smallest Cost Limit option that satisfies it.
 * Returns `null` when factions/stars are empty or fewer than `minCards` legal slots exist.
 */
export function getMinimumValidCostCap(
  rules: FreeDuelRules
): { minCost: number; suggestedCostCap: FreeDuelCostCap } | null {
  const minCards = Math.max(1, Math.floor(rules.minCards || FREE_DUEL_MIN_CARDS));
  const rawMaxCards = Math.floor(rules.maxCards || FREE_DUEL_MAX_CARDS);
  if (minCards > rawMaxCards) return null;

  const eligibleCards = getEligibleFreeDuelCards(rules);
  const legalSlots = buildLegalCardSlots(eligibleCards, rules);
  if (legalSlots.length < minCards) return null;

  const minCost = legalSlots.slice(0, minCards).reduce((sum, c) => sum + c.cost, 0);
  const suggestedCostCap =
    FREE_DUEL_COST_OPTIONS.find((cap) => cap === null || cap >= minCost) ?? null;

  return { minCost, suggestedCostCap };
}

/**
 * Strictly validates a list of card IDs against `rules`.
 */
export function validateFreeDuelDeck(
  cardIds: string[],
  rules: FreeDuelRules
): FreeDuelDeckValidationResult {
  const errors: string[] = [];
  const starCounts: Record<StarRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalCost = 0;

  const rulesCheck = validateFreeDuelRules(rules);
  if (!rulesCheck.valid) {
    errors.push(rulesCheck.reason ?? 'Active Free Duel rules are invalid.');
  }

  if (!Array.isArray(cardIds)) {
    return {
      valid: false,
      errors: [...errors, 'Deck card list is invalid.'],
      totalCost: 0,
      starCounts,
    };
  }

  const minCards = rules.minCards ?? FREE_DUEL_MIN_CARDS;
  const maxCards = rules.maxCards ?? FREE_DUEL_MAX_CARDS;

  if (cardIds.length < minCards) {
    errors.push(`Deck must contain at least ${minCards} cards (currently ${cardIds.length}).`);
  }
  if (cardIds.length > maxCards) {
    errors.push(`Deck cannot exceed ${maxCards} cards (currently ${cardIds.length}).`);
  }

  const allowedFactions = new Set<Faction>(rules.allowedFactions);
  const allowedStars =
    rules.starMode === 'custom' ? new Set<StarRating>(rules.allowedStars) : null;
  const copyCounts: Record<string, number> = {};

  for (const id of cardIds) {
    const def = typeof id === 'string' ? CARD_BY_ID[id] : undefined;
    if (!def) {
      errors.push(`Unknown card ID "${String(id)}".`);
      continue;
    }

    if (!allowedFactions.has(def.faction)) {
      errors.push(`${def.name} (${def.faction}) is not permitted by faction rules.`);
    }
    if (allowedStars !== null && !allowedStars.has(def.stars)) {
      errors.push(`${def.name} (${def.stars}★) is not permitted by star tier rules.`);
    }

    copyCounts[def.id] = (copyCounts[def.id] ?? 0) + 1;
    starCounts[def.stars] += 1;
    totalCost += def.cost;
  }

  const maxCopies = rules.singleton ? 1 : 2;
  for (const [id, count] of Object.entries(copyCounts)) {
    if (count > maxCopies) {
      const def = CARD_BY_ID[id];
      errors.push(
        `${def ? def.name : id} exceeds ${rules.singleton ? 'Singleton (1 copy)' : '2-copy'} limit (${count}/${maxCopies}).`
      );
    }
  }

  if (rules.starMode === 'hierarchy') {
    for (const star of [5, 4, 3] as const) {
      const cap = FREE_DUEL_HIERARCHY_CAPS[star]!;
      if (starCounts[star] > cap) {
        errors.push(`Army Hierarchy allows at most ${cap}× ${star}★ cards (currently ${starCounts[star]}).`);
      }
    }
  }

  if (rules.costCap !== null && totalCost > rules.costCap) {
    errors.push(`Deck cost (${totalCost}) exceeds Cost Limit (${rules.costCap}).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    totalCost,
    starCounts,
  };
}

/**
 * Builds a deterministic `PvpPlayerConfig` for `createPvpBattle` without relying on
 * Blitz Hero-level cost/HP caps. Pass `sideTag` (`'host'` | `'guest'`) so Mirror Match
 * decks always have distinct unit instanceIds per side.
 */
export function buildFreeDuelPlayerConfig(
  name: string,
  cardIds: string[],
  rules: FreeDuelRules,
  sideTag = 'p'
): PvpPlayerConfig {
  const cleanName = name.trim() || 'Warden';
  const cleanTag = sideTag.replace(/[^a-zA-Z0-9_-]/g, '') || 'p';

  return {
    name: cleanName,
    level: 20,
    maxHp: computeFreeDuelHeroMaxHp(rules),
    deck: cardIds.map((cardId, idx) => ({
      instanceId: `fd_${cleanTag}_${idx + 1}_${cardId}`,
      cardId,
      level: rules.cardLevel,
    })),
    powerups: [],
  };
}

const OFFENSIVE_SKILLS = new Set([
  'cleave',
  'snipe',
  'backstab',
  'puncture',
  'fireball',
  'meteor_storm',
  'lightning_chain',
  'chain_tempest',
  'craze',
  'cd_haste',
  'desp_blast',
  'curse',
  'banish',
  'kingdom_power',
  'forest_power',
  'earth_power',
  'air_power',
  'battle_hymn',
]);

const DEFENSIVE_SKILLS = new Set([
  'parry',
  'dodge',
  'magic_shield',
  'immunity',
  'reflection',
  'counterattack',
  'regeneration',
  'healing',
  'prayer',
  'mass_heal',
  'cleanse',
  'shield_wall',
  'mass_shield',
  'trap',
  'cd_delay',
  'iceball',
  'poison_cloud',
  'silence',
  'weaken',
  'resurrection',
  'bloodsucker',
  'kingdom_guard',
  'forest_guard',
  'earth_guard',
  'air_guard',
]);

function scoreCardForArchetype(
  card: CardDefinition,
  rules: FreeDuelRules,
  archetype: FreeDuelAutoArchetype
): number {
  const stats = statsAtLevel(card, rules.cardLevel);
  const skills = unlockedSkills(card, rules.cardLevel);

  let offenseSkills = 0;
  let defenseSkills = 0;
  for (const s of skills) {
    if (OFFENSIVE_SKILLS.has(s.skillId)) offenseSkills += 1;
    if (DEFENSIVE_SKILLS.has(s.skillId)) defenseSkills += 1;
  }

  const statPower = stats.atk * 1.3 + stats.hp * 0.48;
  const efficiency = statPower / Math.max(1, card.cost);
  // Higher budgets reward raw power; tighter budgets reward cost efficiency
  const powerWeight =
    rules.costCap === null
      ? 1.0
      : rules.costCap >= 100
      ? 0.72
      : rules.costCap >= 60
      ? 0.48
      : 0.2;
  const baseValue = statPower * powerWeight + efficiency * (1 - powerWeight) * 10;

  if (archetype === 'aggro') {
    const speedBonus = card.waitTime <= 2 ? 220 : card.waitTime <= 4 ? 85 : -70;
    return baseValue + stats.atk * 0.65 + offenseSkills * 130 + speedBonus;
  }

  if (archetype === 'control') {
    return baseValue + stats.hp * 0.35 + defenseSkills * 150 + card.stars * 45;
  }

  // 'balanced'
  return baseValue + (offenseSkills + defenseSkills) * 70 + card.stars * 55;
}

/**
 * Checks whether adding `candidate` still leaves enough cheap legal slots to satisfy
 * `rules.minCards` within `rules.costCap`.
 */
function canStillReachMinCards(
  candidate: CardDefinition,
  eligibleCards: CardDefinition[],
  copyCounts: Record<string, number>,
  starCounts: Record<StarRating, number>,
  currentLength: number,
  currentCost: number,
  rules: FreeDuelRules
): boolean {
  const minCards = rules.minCards ?? FREE_DUEL_MIN_CARDS;
  const nextLength = currentLength + 1;
  const nextCost = currentCost + candidate.cost;

  if (rules.costCap !== null && nextCost > rules.costCap) {
    return false;
  }

  const needed = minCards - nextLength;
  if (needed <= 0) {
    return true;
  }

  const maxCopies = rules.singleton ? 1 : 2;
  const remByStar: Record<StarRating, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };

  for (const c of eligibleCards) {
    const used = (copyCounts[c.id] ?? 0) + (c.id === candidate.id ? 1 : 0);
    const remCopies = maxCopies - used;
    for (let i = 0; i < remCopies; i++) {
      remByStar[c.stars].push(c.cost);
    }
  }

  const remainingLegalCosts: number[] = [];
  for (const star of FREE_DUEL_ALL_STARS) {
    const costs = remByStar[star].sort((a, b) => a - b);
    if (rules.starMode === 'hierarchy') {
      const cap = FREE_DUEL_HIERARCHY_CAPS[star];
      if (cap !== undefined) {
        const usedStar = starCounts[star] + (candidate.stars === star ? 1 : 0);
        const remCap = Math.max(0, cap - usedStar);
        remainingLegalCosts.push(...costs.slice(0, remCap));
        continue;
      }
    }
    remainingLegalCosts.push(...costs);
  }

  if (remainingLegalCosts.length < needed) {
    return false;
  }

  remainingLegalCosts.sort((a, b) => a - b);
  let minNeededCost = 0;
  for (let i = 0; i < needed; i++) {
    minNeededCost += remainingLegalCosts[i];
  }

  if (rules.costCap !== null && nextCost + minNeededCost > rules.costCap) {
    return false;
  }

  return true;
}

/**
 * Checks whether adding `cardId` to `currentCardIds` is legal AND still leaves enough
 * remaining cost and legal slots to reach `rules.minCards`.
 */
export function canAddFreeDuelCard(
  cardId: string,
  currentCardIds: string[],
  rules: FreeDuelRules
): { allowed: boolean; reason?: string } {
  const card = CARD_BY_ID[cardId];
  if (!card) return { allowed: false, reason: 'Invalid' };

  const minCards = rules.minCards ?? FREE_DUEL_MIN_CARDS;
  const maxCards = rules.maxCards ?? FREE_DUEL_MAX_CARDS;
  if (currentCardIds.length >= maxCards) {
    return { allowed: false, reason: `Max ${maxCards}` };
  }

  const maxCopies = rules.singleton ? 1 : 2;
  const copyCounts: Record<string, number> = {};
  const starCounts: Record<StarRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let currentCost = 0;

  for (const id of currentCardIds) {
    const def = CARD_BY_ID[id];
    if (!def) continue;
    copyCounts[id] = (copyCounts[id] ?? 0) + 1;
    starCounts[def.stars] += 1;
    currentCost += def.cost;
  }

  if ((copyCounts[card.id] ?? 0) >= maxCopies) {
    return { allowed: false, reason: rules.singleton ? 'In Deck' : 'Max 2' };
  }

  if (rules.starMode === 'hierarchy') {
    const cap = FREE_DUEL_HIERARCHY_CAPS[card.stars];
    if (cap !== undefined && starCounts[card.stars] >= cap) {
      return { allowed: false, reason: `Max ${cap}×${card.stars}★` };
    }
  }

  if (rules.costCap !== null && currentCost + card.cost > rules.costCap) {
    return { allowed: false, reason: 'Over Cost' };
  }

  const eligibleCards = getEligibleFreeDuelCards(rules);
  if (
    !canStillReachMinCards(
      card,
      eligibleCards,
      copyCounts,
      starCounts,
      currentCardIds.length,
      currentCost,
      rules
    )
  ) {
    return {
      allowed: false,
      reason: `Reserve for ${minCards}`,
    };
  }

  return { allowed: true };
}

function constructDeterministicDeck(
  seed: number,
  rules: FreeDuelRules,
  archetype: FreeDuelAutoArchetype
): string[] {
  const rulesCheck = validateFreeDuelRules(rules);
  if (!rulesCheck.valid) {
    return [];
  }

  const eligibleCards = getEligibleFreeDuelCards(rules);
  const maxCopies = rules.singleton ? 1 : 2;
  const maxCards = rules.maxCards ?? FREE_DUEL_MAX_CARDS;

  let rng = (seed ^ 0x4f1bbcdc) | 0;

  // Build slot pool (respecting copy limit)
  const slotPool: CardDefinition[] = [];
  for (const card of eligibleCards) {
    for (let i = 0; i < maxCopies; i++) {
      slotPool.push(card);
    }
  }

  let orderedSlots: CardDefinition[];
  if (archetype === 'random') {
    const shuffled = shuffle(slotPool, rng);
    rng = shuffled.nextState;
    orderedSlots = shuffled.value;
  } else {
    const scored: Array<{ card: CardDefinition; score: number; tieBreaker: number }> = [];
    for (const card of slotPool) {
      const jitterRes = nextFloat(rng);
      rng = jitterRes.nextState;
      const base = scoreCardForArchetype(card, rules, archetype);
      // Controlled seeded jitter (±16%) keeps decks strong while varying across seeds
      const jittered = base * (0.84 + jitterRes.value * 0.32);
      scored.push({ card, score: jittered, tieBreaker: jitterRes.value });
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        b.tieBreaker - a.tieBreaker ||
        a.card.id.localeCompare(b.card.id)
    );
    orderedSlots = scored.map((entry) => entry.card);
  }

  const selected: string[] = [];
  const copyCounts: Record<string, number> = {};
  const starCounts: Record<StarRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalCost = 0;

  for (const candidate of orderedSlots) {
    if (selected.length >= maxCards) break;
    if ((copyCounts[candidate.id] ?? 0) >= maxCopies) continue;

    if (rules.starMode === 'hierarchy') {
      const cap = FREE_DUEL_HIERARCHY_CAPS[candidate.stars];
      if (cap !== undefined && starCounts[candidate.stars] >= cap) {
        continue;
      }
    }

    if (
      !canStillReachMinCards(
        candidate,
        eligibleCards,
        copyCounts,
        starCounts,
        selected.length,
        totalCost,
        rules
      )
    ) {
      continue;
    }

    selected.push(candidate.id);
    copyCounts[candidate.id] = (copyCounts[candidate.id] ?? 0) + 1;
    starCounts[candidate.stars] += 1;
    totalCost += candidate.cost;
  }

  // Safety fallback (guarantees validity even under adversarial ordering)
  if (!validateFreeDuelDeck(selected, rules).valid) {
    const fallbackSlots = buildLegalCardSlots(eligibleCards, rules);
    const minCards = rules.minCards ?? FREE_DUEL_MIN_CARDS;
    const safeDeck: string[] = [];
    let safeCost = 0;
    for (const c of fallbackSlots) {
      if (safeDeck.length >= maxCards) break;
      if (rules.costCap !== null && safeCost + c.cost > rules.costCap) {
        if (safeDeck.length >= minCards) break;
        continue;
      }
      safeDeck.push(c.id);
      safeCost += c.cost;
    }
    return safeDeck;
  }

  return selected;
}

/**
 * Deterministically builds a valid AI Free Duel deck for any valid `FreeDuelRules`.
 */
export function buildAiFreeDuelDeck(
  seed: number,
  rules: FreeDuelRules,
  style: FreeDuelAiStyle
): string[] {
  const styleSalt = style === 'aggressive' ? 0x1111 : style === 'defensive' ? 0x2222 : 0x3333;
  const archetype: FreeDuelAutoArchetype =
    style === 'aggressive' ? 'aggro' : style === 'defensive' ? 'control' : 'balanced';
  return constructDeterministicDeck((seed ^ styleSalt) | 0, rules, archetype);
}

/**
 * Deterministically auto-builds a player Free Duel deck matching the chosen archetype.
 */
export function autoBuildFreeDuelDeck(
  seed: number,
  rules: FreeDuelRules,
  archetype: FreeDuelAutoArchetype
): string[] {
  const archSalt =
    archetype === 'aggro'
      ? 0x4444
      : archetype === 'control'
      ? 0x5555
      : archetype === 'random'
      ? 0x6666
      : 0x7777;
  return constructDeterministicDeck((seed ^ archSalt) | 0, rules, archetype);
}
