import { describe, expect, it, beforeEach } from 'vitest';
import {
  THIEF_ELITE_REWARD_RATES,
  THIEF_ENTRY_GOLD,
  THIEF_REWARD_PITY_WINS,
  THIEF_SPAWN_PITY_WINS,
  THIEF_STANDARD_REWARD_RATES,
  THIEF_TIERS,
  computeThiefStakeGold,
  generateThiefEncounter,
  rollThiefReward,
  rollThiefSpawn,
} from '../engine/thiefHunt';
import { createBattleUnit } from '../engine/battleEngine';
import { getCard, statsAtLevel } from '../data';
import { getHeroMaxHp, getMaxDeckSlots } from '../engine/heroProgression';
import { migrateGameState, useGameStore } from '../store/useGameStore';
import type { StarRating } from '../types/game';

describe('Phase 4A — Thief Hunt Engine Rules', () => {
  it('spawns near 20% and guarantees a Thief on the 5th campaign win without one', () => {
    // 20,000-roll distribution check (winsWithoutSpawn = 0)
    let spawns = 0;
    let rng = 123456;
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const res = rollThiefSpawn(0, rng);
      rng = res.nextRngState;
      if (res.spawned) spawns += 1;
    }
    const rate = spawns / trials;
    expect(rate).toBeGreaterThan(0.185);
    expect(rate).toBeLessThan(0.215);

    // Pity check: after 4 wins without a spawn, the 5th is ALWAYS guaranteed and resets to 0
    for (let seed = 1; seed <= 50; seed++) {
      const pityRes = rollThiefSpawn(THIEF_SPAWN_PITY_WINS - 1, seed);
      expect(pityRes.spawned).toBe(true);
      expect(pityRes.nextWinsWithoutSpawn).toBe(0);
    }

    // Increment check on miss: find a seed that misses on win 1
    let missedOnce = false;
    for (let seed = 1; seed <= 20; seed++) {
      const r = rollThiefSpawn(0, seed);
      if (!r.spawned) {
        expect(r.nextWinsWithoutSpawn).toBe(1);
        missedOnce = true;
        break;
      }
    }
    expect(missedOnce).toBe(true);
  });

  it('generates tiers with expected odds, scales card stats & Hero HP, and stays within player slots', () => {
    const playerDeck = [
      { cardId: 'k1_squire', level: 3 },
      { cardId: 'e1_goblin', level: 2 },
      { cardId: 'a2_falconer', level: 4 },
    ];
    const counts = { rookie: 0, veteran: 0, elite: 0 };
    let rng = 4242;
    const trials = 6000;

    for (let i = 0; i < trials; i++) {
      const { encounter, nextRngState } = generateThiefEncounter(5, 500, playerDeck, rng);
      rng = nextRngState;
      counts[encounter.tier] += 1;

      expect(encounter.enemyDeck.length).toBeGreaterThanOrEqual(1);
      expect(encounter.enemyDeck.length).toBeLessThanOrEqual(getMaxDeckSlots(5));
      expect(encounter.stakeGold).toBe(THIEF_ENTRY_GOLD);

      const tierCfg = THIEF_TIERS.find((t) => t.tier === encounter.tier)!;
      expect(encounter.strengthMultiplier).toBeGreaterThanOrEqual(tierCfg.minMultiplier);
      expect(encounter.strengthMultiplier).toBeLessThanOrEqual(tierCfg.maxMultiplier);
      expect(encounter.enemyMaxHp).toBe(
        Math.max(100, Math.round(getHeroMaxHp(5) * encounter.strengthMultiplier))
      );

      // Verify exact 1-to-1 match of stars, cost, and level against each player card
      expect(encounter.enemyDeck).toHaveLength(playerDeck.length);
      encounter.enemyDeck.forEach((c, idx) => {
        const refDef = getCard(playerDeck[idx].cardId);
        const def = getCard(c.cardId);
        expect(def.stars).toBe(refDef.stars);
        expect(def.cost).toBe(refDef.cost);
        expect(c.level).toBe(playerDeck[idx].level);
        expect(c.statMultiplier).toBe(encounter.strengthMultiplier);
      });
    }

    expect(counts.rookie / trials).toBeGreaterThan(0.42);
    expect(counts.rookie / trials).toBeLessThan(0.48);
    expect(counts.veteran / trials).toBeGreaterThan(0.42);
    expect(counts.veteran / trials).toBeLessThan(0.48);
    expect(counts.elite / trials).toBeGreaterThan(0.085);
    expect(counts.elite / trials).toBeLessThan(0.115);

    // Verify statMultiplier actually scales BattleCardUnit HP & ATK
    const baseDef = getCard('k1_squire');
    const baseStats = statsAtLevel(baseDef, 5);
    const scaledUnit = createBattleUnit(
      'enemy',
      { cardId: 'k1_squire', level: 5, statMultiplier: 1.3 },
      0
    );
    expect(scaledUnit.maxHp).toBe(Math.round(baseStats.hp * 1.3));
    expect(scaledUnit.baseAtk).toBe(Math.round(baseStats.atk * 1.3));
    expect(scaledUnit.statMultiplier).toBe(1.3);
  });

  it('matches standard and Elite reward star odds within tolerance', () => {
    const checkOdds = (
      tier: 'rookie' | 'elite',
      expectedRates: Array<{ stars: StarRating; weight: number }>
    ) => {
      const counts: Record<StarRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let rng = tier === 'elite' ? 99991 : 11117;
      const trials = 20000;
      for (let i = 0; i < trials; i++) {
        const res = rollThiefReward(tier, 0, rng);
        rng = res.nextRngState;
        counts[res.stars] += 1;
        expect(res.usedPity).toBe(false);
        expect(res.cardDef.stars).toBe(res.stars);
      }
      for (const r of expectedRates) {
        const actualPct = (counts[r.stars] / trials) * 100;
        expect(Math.abs(actualPct - r.weight), `${tier} ${r.stars}★`).toBeLessThan(1.5);
      }
    };

    checkOdds('rookie', THIEF_STANDARD_REWARD_RATES);
    checkOdds('elite', THIEF_ELITE_REWARD_RATES);
  });

  it('guarantees a 4★+ card after 11 Thief wins without one and resets pity counter', () => {
    for (const tier of ['rookie', 'veteran', 'elite'] as const) {
      let saw4 = false;
      let saw5 = false;
      for (let seed = 1; seed <= 80; seed++) {
        const res = rollThiefReward(tier, THIEF_REWARD_PITY_WINS, seed);
        expect(res.usedPity).toBe(true);
        expect(res.stars).toBeGreaterThanOrEqual(4);
        expect(res.nextWinsWithout4Plus).toBe(0);
        if (res.stars === 4) saw4 = true;
        if (res.stars === 5) saw5 = true;
      }
      expect(saw4).toBe(true);
      expect(saw5).toBe(true);
    }

    // At 10 wins without 4★+, pity must NOT trigger yet
    let nonPityCount = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const res = rollThiefReward('rookie', THIEF_REWARD_PITY_WINS - 1, seed);
      expect(res.usedPity).toBe(false);
      if (res.stars < 4) {
        expect(res.nextWinsWithout4Plus).toBe(THIEF_REWARD_PITY_WINS);
        nonPityCount += 1;
      } else {
        expect(res.nextWinsWithout4Plus).toBe(0);
      }
    }
    expect(nonPityCount).toBeGreaterThan(0);
  });

  it('caps Gold stake at 200 or all available Gold when less than 200', () => {
    expect(computeThiefStakeGold(1000)).toBe(200);
    expect(computeThiefStakeGold(200)).toBe(200);
    expect(computeThiefStakeGold(137)).toBe(137);
    expect(computeThiefStakeGold(0)).toBe(0);
  });
});

describe('Phase 4A — Thief Store Transactions, Isolation & Migration', () => {
  beforeEach(() => {
    useGameStore.getState().resetSave();
  });

  it('takes Gold immediately on Catch him, returns it + 1 card on win, and does not clear stages or spawn another Thief', () => {
    const store = useGameStore.getState();
    const startingGold = store.hero.gold; // 600
    const startingCards = store.hero.ownedCards.length;
    const startingXp = store.hero.xp;
    const startingLevel = store.hero.level;
    const startingCleared = [...store.clearedStages];

    // Take 200 Gold immediately
    const stake = useGameStore.getState().startThiefChase();
    expect(stake).toBe(200);
    expect(useGameStore.getState().hero.gold).toBe(startingGold - 200);

    // Win Thief battle -> returns exact 200 Gold + 1 card; no XP, no level, no stage clear
    const reward = useGameStore.getState().claimThiefVictory('rookie', stake, 555);
    const afterWin = useGameStore.getState();
    expect(reward.goldReturned).toBe(200);
    expect(afterWin.hero.gold).toBe(startingGold);
    expect(afterWin.hero.ownedCards).toHaveLength(startingCards + 1);
    expect(afterWin.hero.xp).toBe(startingXp);
    expect(afterWin.hero.level).toBe(startingLevel);
    expect(afterWin.clearedStages).toEqual(startingCleared);
    // Thief win must NOT increment campaign spawn pity counter
    expect(afterWin.thiefWinsWithoutSpawn).toBe(0);

    // Test low-gold stake (< 200 Gold takes all available Gold)
    useGameStore.setState((s) => ({ hero: { ...s.hero, gold: 85 } }));
    const lowStake = useGameStore.getState().startThiefChase();
    expect(lowStake).toBe(85);
    expect(useGameStore.getState().hero.gold).toBe(0);
  });

  it('tracks spawn pity on campaign wins and never saves active Thief encounters in state', () => {
    // Force 4 consecutive non-spawn wins using known miss seeds or stepping to 5th win
    useGameStore.setState({ thiefWinsWithoutSpawn: 4 });
    const res = useGameStore.getState().claimBattleVictory(1, 350, 350, 12345);
    expect(res.thiefEncounter).not.toBeNull();
    expect(useGameStore.getState().thiefWinsWithoutSpawn).toBe(0);

    // Verify no Thief encounter object is persisted in store state
    const keys = Object.keys(useGameStore.getState());
    expect(keys).not.toContain('activeThief');
    expect(keys).not.toContain('pendingThief');
    expect(keys).not.toContain('thiefEncounter');
  });

  it('migrates v1 saves cleanly to v2 with default Thief pity counters = 0', () => {
    const v1Save = {
      hero: {
        name: 'Veteran Hero',
        level: 12,
        xp: 250,
        gold: 1450,
        ownedCards: [{ instanceId: 'card_1', definitionId: 'k1_squire', level: 4 }],
        deckInstanceIds: ['card_1'],
      },
      clearedStages: [1, 2, 3],
      sfxEnabled: true,
      nextInstanceSeq: 2,
      lastBattleLog: null,
      lineriaPullsSince4Plus: 3,
      lineriaPullsSince5: 9,
    };

    const migrated = migrateGameState(v1Save);
    expect(migrated.hero.name).toBe('Veteran Hero');
    expect(migrated.hero.gold).toBe(1450);
    expect(migrated.clearedStages).toEqual([1, 2, 3]);
    expect(migrated.lineriaPullsSince4Plus).toBe(3);
    expect(migrated.lineriaPullsSince5).toBe(9);
    expect(migrated.thiefWinsWithoutSpawn).toBe(0);
    expect(migrated.thiefWinsWithout4Plus).toBe(0);
  });
});
