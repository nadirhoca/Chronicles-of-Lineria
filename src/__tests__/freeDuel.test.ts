import { describe, expect, it, beforeEach } from 'vitest';
import {
  autoBuildFreeDuelDeck,
  buildAiFreeDuelDeck,
  buildFreeDuelPlayerConfig,
  canAddFreeDuelCard,
  computeFreeDuelHeroMaxHp,
  DEFAULT_FREE_DUEL_RULES,
  FREE_DUEL_ALL_FACTIONS,
  FREE_DUEL_PRESETS,
  getMinimumValidCostCap,
  validateFreeDuelDeck,
  validateFreeDuelRules,
  type FreeDuelRules,
} from '../engine/freeDuel';
import { createPvpBattle, stepPvpTurnDetailed } from '../engine/pvpEngine';
import { chooseAiPvpTurnAction } from '../engine/pvpAi';
import {
  deleteFreeDuelDeck,
  FREE_DUEL_DECKS_STORAGE_KEY,
  FREE_DUEL_MAX_SAVED_DECKS,
  loadSavedFreeDuelDecks,
  renameFreeDuelDeck,
  resetSavedFreeDuelDecks,
  saveFreeDuelDeck,
} from '../utils/freeDuelDecksStorage';
import { useGameStore } from '../store/useGameStore';

describe('Free Duel — Pure Engine, Validation & AI Deck Builder', () => {
  it('validates all 5 official presets cleanly', () => {
    expect(FREE_DUEL_PRESETS).toHaveLength(5);
    expect(FREE_DUEL_PRESETS.map((p) => p.name)).toEqual([
      'Standard Hierarchy',
      'Grand Army',
      'Peasant War',
      'Pure 3★ Tactical',
      'Titan Chaos',
    ]);

    for (const preset of FREE_DUEL_PRESETS) {
      const check = validateFreeDuelRules(preset.rules);
      expect(check.valid).toBe(true);
      expect(check.eligibleCardCount).toBeGreaterThanOrEqual(3);
      expect(check.minPossibleCost).toBeGreaterThan(0);
      if (preset.rules.costCap !== null) {
        expect(check.minPossibleCost).toBeLessThanOrEqual(preset.rules.costCap);
      }
    }
  });

  it('rejects impossible rule combinations cleanly with no NaN Hero HP', () => {
    const emptyFactions: FreeDuelRules = {
      ...DEFAULT_FREE_DUEL_RULES,
      allowedFactions: [],
    };
    expect(validateFreeDuelRules(emptyFactions).valid).toBe(false);
    expect(Number.isFinite(computeFreeDuelHeroMaxHp(emptyFactions))).toBe(true);

    const emptyStars: FreeDuelRules = {
      ...DEFAULT_FREE_DUEL_RULES,
      starMode: 'custom',
      allowedStars: [],
    };
    const emptyStarsRes = validateFreeDuelRules(emptyStars);
    expect(emptyStarsRes.valid).toBe(false);
    expect(emptyStarsRes.reason).toBeTruthy();
    const emptyStarsHp = computeFreeDuelHeroMaxHp(emptyStars);
    expect(Number.isNaN(emptyStarsHp)).toBe(false);
    expect(emptyStarsHp).toBeGreaterThanOrEqual(1000);

    const onlyFiveStarCost30: FreeDuelRules = {
      ...DEFAULT_FREE_DUEL_RULES,
      costCap: 30,
      starMode: 'custom',
      allowedStars: [5],
    };
    const res5 = validateFreeDuelRules(onlyFiveStarCost30);
    expect(res5.valid).toBe(false);
    expect(res5.minPossibleCost).toBeGreaterThan(30);
    expect(res5.reason).toContain('5★');
    expect(res5.reason).toContain('Cost');
    expect(getMinimumValidCostCap(onlyFiveStarCost30)).toEqual({
      minCost: 46,
      suggestedCostCap: 60,
    });
    expect(
      getMinimumValidCostCap({ ...onlyFiveStarCost30, allowedFactions: ['kingdom'] })
    ).toEqual({
      minCost: 52,
      suggestedCostCap: 60,
    });
    expect(
      getMinimumValidCostCap({ ...onlyFiveStarCost30, allowedStars: [4] })
    ).toEqual({
      minCost: 33,
      suggestedCostCap: 60,
    });
    expect(getMinimumValidCostCap(emptyStars)).toBeNull();

    // minCards > maxCards must be rejected instead of silently clamping maxCards
    expect(
      validateFreeDuelRules({ ...DEFAULT_FREE_DUEL_RULES, minCards: 8, maxCards: 5 }).valid
    ).toBe(false);
  });

  it('audits all 5 presets across single factions, copy modes, AI styles, and auto-build', () => {
    for (const preset of FREE_DUEL_PRESETS) {
      for (const singleton of [true, false]) {
        const rules = { ...preset.rules, singleton };
        expect(validateFreeDuelRules(rules).valid).toBe(true);

        for (const style of ['balanced', 'aggressive', 'defensive'] as const) {
          const deck = buildAiFreeDuelDeck(2027, rules, style);
          expect(validateFreeDuelDeck(deck, rules).valid).toBe(true);
        }

        for (const arch of ['balanced', 'aggro', 'control', 'random'] as const) {
          const deck = autoBuildFreeDuelDeck(4242, rules, arch);
          expect(validateFreeDuelDeck(deck, rules).valid).toBe(true);
        }
      }

      for (const faction of FREE_DUEL_ALL_FACTIONS) {
        const singleFactionRules = { ...preset.rules, allowedFactions: [faction] };
        expect(validateFreeDuelRules(singleFactionRules).valid).toBe(true);
      }
    }
  });

  it('prevents 2-pick cost stranding traps in the Deck Builder via canAddFreeDuelCard', () => {
    const trapRules: FreeDuelRules = {
      ...DEFAULT_FREE_DUEL_RULES,
      costCap: 30,
      starMode: 'custom',
      allowedStars: [2, 3, 4],
      minCards: 3,
      maxCards: 10,
    };
    expect(validateFreeDuelRules(trapRules).valid).toBe(true);

    // First 14-cost 4★ card is fine (leaves 16 Cost for 2 cards; cheapest 2 are 5+5=10).
    expect(canAddFreeDuelCard('k4_highpriest', [], trapRules).allowed).toBe(true);

    // Second 14-cost 4★ card would spend 28/30, leaving 2 Cost with cheapest 3rd card at 5 Cost.
    const secondPick = canAddFreeDuelCard('f4_rootwarden', ['k4_highpriest'], trapRules);
    expect(secondPick.allowed).toBe(false);
    expect(secondPick.reason).toBe('Reserve for 3');

    // A cheaper 2★ card (cost 5) leaves 11 Cost for the 3rd card and is allowed.
    expect(canAddFreeDuelCard('k2_cleric', ['k4_highpriest'], trapRules).allowed).toBe(true);
  });

  it('computes Hero Max HP via the exact formula and scales monotonically', () => {
    // Exact spot checks
    expect(computeFreeDuelHeroMaxHp(FREE_DUEL_PRESETS[0].rules)).toBe(4000); // Standard Hierarchy 60 / Lv10 / auto
    expect(computeFreeDuelHeroMaxHp(FREE_DUEL_PRESETS[1].rules)).toBe(6800); // Grand Army 100 / Lv10 / auto
    expect(computeFreeDuelHeroMaxHp(FREE_DUEL_PRESETS[2].rules)).toBe(1900); // Peasant War 30 / Lv10 / max2★ (0.8) -> 1920 -> 1900
    expect(computeFreeDuelHeroMaxHp(FREE_DUEL_PRESETS[3].rules)).toBe(3600); // Pure 3★ 60 / Lv10 / max3★ (0.9) -> 3600
    expect(computeFreeDuelHeroMaxHp(FREE_DUEL_PRESETS[4].rules)).toBe(14000); // Titan Chaos null / Lv10 / max5★ -> 14000

    // Minimum floor of 1000
    expect(
      computeFreeDuelHeroMaxHp({
        ...DEFAULT_FREE_DUEL_RULES,
        costCap: 30,
        cardLevel: 0,
        starMode: 'custom',
        allowedStars: [1],
        heroHpMode: 'fast',
      })
    ).toBe(1000);

    // Monotonicity across costCap
    const costs = [30, 60, 100, 150, null] as const;
    const hpsByCost = costs.map((costCap) =>
      computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, costCap })
    );
    for (let i = 1; i < hpsByCost.length; i++) {
      expect(hpsByCost[i]).toBeGreaterThan(hpsByCost[i - 1]);
    }

    // Monotonicity across cardLevel
    const hpLv0 = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, cardLevel: 0 });
    const hpLv5 = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, cardLevel: 5 });
    const hpLv10 = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, cardLevel: 10 });
    expect(hpLv0).toBeLessThan(hpLv5);
    expect(hpLv5).toBeLessThan(hpLv10);

    // Monotonicity across heroHpMode
    const hpFast = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, heroHpMode: 'fast' });
    const hpAuto = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, heroHpMode: 'auto' });
    const hpEpic = computeFreeDuelHeroMaxHp({ ...DEFAULT_FREE_DUEL_RULES, heroHpMode: 'epic' });
    expect(hpFast).toBeLessThan(hpAuto);
    expect(hpAuto).toBeLessThan(hpEpic);

    // Monotonicity across custom maxStar
    const hp1 = computeFreeDuelHeroMaxHp({
      ...DEFAULT_FREE_DUEL_RULES,
      starMode: 'custom',
      allowedStars: [1],
    });
    const hp2 = computeFreeDuelHeroMaxHp({
      ...DEFAULT_FREE_DUEL_RULES,
      starMode: 'custom',
      allowedStars: [2],
    });
    const hp3 = computeFreeDuelHeroMaxHp({
      ...DEFAULT_FREE_DUEL_RULES,
      starMode: 'custom',
      allowedStars: [3],
    });
    const hp4 = computeFreeDuelHeroMaxHp({
      ...DEFAULT_FREE_DUEL_RULES,
      starMode: 'custom',
      allowedStars: [4],
    });
    expect(hp1).toBeLessThan(hp2);
    expect(hp2).toBeLessThan(hp3);
    expect(hp3).toBeLessThan(hp4);
  });

  it('strictly enforces deck length, costCap, singleton/2-copy, hierarchy, custom stars, and factions', () => {
    const std = DEFAULT_FREE_DUEL_RULES; // 60 cost, hierarchy, singleton true

    // Too few cards
    expect(validateFreeDuelDeck(['k1_squire', 'f1_scout'], std).valid).toBe(false);

    // Too many cards (> 10)
    const elevenOneStars = [
      'k1_squire',
      'k1_acolyte',
      'k1_halberdier',
      'k1_crossbowman',
      'k1_militia',
      'f1_scout',
      'f1_herbalist',
      'f1_thornling',
      'f1_wisp',
      'f1_boar',
      'e1_goblin',
    ];
    expect(validateFreeDuelDeck(elevenOneStars, std).valid).toBe(false);

    // Singleton vs 2-copy
    const twoCopies = ['k1_squire', 'k1_squire', 'f1_scout'];
    expect(validateFreeDuelDeck(twoCopies, { ...std, singleton: true }).valid).toBe(false);
    expect(validateFreeDuelDeck(twoCopies, { ...std, singleton: false }).valid).toBe(true);
    const threeCopies = ['k1_squire', 'k1_squire', 'k1_squire'];
    expect(validateFreeDuelDeck(threeCopies, { ...std, singleton: false }).valid).toBe(false);

    // Hierarchy caps: max 1x5★, 2x4★, 3x3★
    const twoFiveStars = ['k5_sovereign', 'f5_empress', 'k1_squire'];
    expect(validateFreeDuelDeck(twoFiveStars, { ...std, costCap: 100 }).valid).toBe(false);

    const threeFourStars = ['k4_archangel', 'f4_treant', 'e4_behemoth'];
    expect(validateFreeDuelDeck(threeFourStars, { ...std, costCap: 100 }).valid).toBe(false);

    const fourThreeStars = ['k3_paladin', 'f3_ranger', 'e3_geomancer', 'a3_stormmage'];
    expect(validateFreeDuelDeck(fourThreeStars, { ...std, costCap: 100 }).valid).toBe(false);

    const validHierarchy = [
      'k5_sovereign',
      'k4_archangel',
      'f4_treant',
      'k3_paladin',
      'f3_ranger',
      'e3_geomancer',
    ];
    expect(validateFreeDuelDeck(validHierarchy, { ...std, costCap: 100 }).valid).toBe(true);

    // Cost cap violation
    expect(validateFreeDuelDeck(validHierarchy, { ...std, costCap: 60 }).valid).toBe(false);

    // Custom stars violation
    const customOnly3: FreeDuelRules = {
      ...std,
      starMode: 'custom',
      allowedStars: [3],
    };
    expect(validateFreeDuelDeck(['k3_paladin', 'f3_ranger', 'e3_geomancer'], customOnly3).valid).toBe(true);
    expect(validateFreeDuelDeck(['k3_paladin', 'f3_ranger', 'k2_cleric'], customOnly3).valid).toBe(false);

    // Faction restriction violation
    const earthOnly: FreeDuelRules = {
      ...std,
      allowedFactions: ['earth'],
    };
    expect(validateFreeDuelDeck(['e1_goblin', 'e2_golem', 'e3_geomancer'], earthOnly).valid).toBe(true);
    expect(validateFreeDuelDeck(['e1_goblin', 'e2_golem', 'k1_squire'], earthOnly).valid).toBe(false);
  });

  it('builds deterministic valid AI and auto-built decks across restrictive and open rule sets', () => {
    const ruleCases: Array<{ label: string; rules: FreeDuelRules }> = [
      {
        label: 'Only 1★',
        rules: {
          ...DEFAULT_FREE_DUEL_RULES,
          costCap: 30,
          starMode: 'custom',
          allowedStars: [1],
        },
      },
      {
        label: 'Only 3★ Earth',
        rules: {
          ...DEFAULT_FREE_DUEL_RULES,
          costCap: 60,
          starMode: 'custom',
          allowedStars: [3],
          allowedFactions: ['earth'],
        },
      },
      {
        label: 'Standard 60',
        rules: FREE_DUEL_PRESETS[0].rules,
      },
      {
        label: 'Titan Chaos',
        rules: FREE_DUEL_PRESETS[4].rules,
      },
      {
        label: 'Peasant War (2-copy)',
        rules: { ...FREE_DUEL_PRESETS[2].rules, singleton: false },
      },
    ];

    for (const { rules } of ruleCases) {
      for (const style of ['balanced', 'aggressive', 'defensive'] as const) {
        const d1 = buildAiFreeDuelDeck(123456, rules, style);
        const d2 = buildAiFreeDuelDeck(123456, rules, style);
        expect(d1).toEqual(d2);
        const check = validateFreeDuelDeck(d1, rules);
        expect(check.valid).toBe(true);
      }

      for (const arch of ['balanced', 'aggro', 'control', 'random'] as const) {
        const a1 = autoBuildFreeDuelDeck(987654, rules, arch);
        const a2 = autoBuildFreeDuelDeck(987654, rules, arch);
        expect(a1).toEqual(a2);
        const check = validateFreeDuelDeck(a1, rules);
        expect(check.valid).toBe(true);
      }
    }
  });

  it('builds PvP configs with distinct Mirror Match unit IDs and runs deterministically in createPvpBattle', () => {
    const rules = FREE_DUEL_PRESETS[0].rules;
    const mirrorDeck = autoBuildFreeDuelDeck(42, rules, 'balanced');
    const hostCfg = buildFreeDuelPlayerConfig('Warden A', mirrorDeck, rules, 'host');
    const guestCfg = buildFreeDuelPlayerConfig('Warden B', mirrorDeck, rules, 'guest');

    expect(hostCfg.maxHp).toBe(4000);
    expect(guestCfg.maxHp).toBe(4000);
    expect(hostCfg.powerups).toEqual([]);
    expect(hostCfg.deck.every((c) => c.level === rules.cardLevel)).toBe(true);

    const hostIds = new Set(hostCfg.deck.map((c) => c.instanceId));
    for (const g of guestCfg.deck) {
      expect(hostIds.has(g.instanceId)).toBe(false);
    }

    let battle = createPvpBattle(777, hostCfg, guestCfg);
    for (let i = 0; i < 6 && !battle.winner; i++) {
      const action = chooseAiPvpTurnAction(battle);
      battle = stepPvpTurnDetailed(battle, action).state;
    }
    expect(battle.turn).toBeGreaterThan(1);
  });
});

describe('Free Duel — Headless Custom Deck Storage & Campaign Save Isolation', () => {
  beforeEach(() => {
    resetSavedFreeDuelDecks();
  });

  it('saves, loads, renames, enforces 5-slot cap, and deletes decks headlessly without touching useGameStore', () => {
    const beforeHero = JSON.stringify(useGameStore.getState().hero);
    const beforeCleared = JSON.stringify(useGameStore.getState().clearedStages);

    expect(FREE_DUEL_DECKS_STORAGE_KEY).toBe('chronicles-of-lineria-free-duel-decks-v1');
    expect(loadSavedFreeDuelDecks()).toEqual([]);

    const savedIds: string[] = [];
    for (let i = 1; i <= FREE_DUEL_MAX_SAVED_DECKS; i++) {
      const res = saveFreeDuelDeck(`Deck ${i}`, ['k1_squire', 'f1_scout', 'e1_goblin']);
      expect(res.ok).toBe(true);
      expect(res.deck).toBeDefined();
      savedIds.push(res.deck!.id);
    }

    expect(loadSavedFreeDuelDecks()).toHaveLength(5);

    // 6th new deck rejected cleanly
    const sixth = saveFreeDuelDeck('Deck 6', ['k1_squire', 'f1_scout', 'e1_goblin']);
    expect(sixth.ok).toBe(false);
    expect(sixth.error).toBeTruthy();

    // Overwrite existing slot succeeds
    const overwritten = saveFreeDuelDeck(
      'Updated Slot 1',
      ['k3_paladin', 'f3_ranger', 'e3_geomancer'],
      savedIds[0]
    );
    expect(overwritten.ok).toBe(true);
    expect(loadSavedFreeDuelDecks()[0].name).toBe('Updated Slot 1');
    expect(loadSavedFreeDuelDecks()[0].cardIds).toEqual(['k3_paladin', 'f3_ranger', 'e3_geomancer']);

    // Rename
    const renamed = renameFreeDuelDeck(savedIds[1], 'Forest Tempo');
    expect(renamed.find((d) => d.id === savedIds[1])?.name).toBe('Forest Tempo');

    // Delete
    const afterDelete = deleteFreeDuelDeck(savedIds[0]);
    expect(afterDelete).toHaveLength(4);
    expect(loadSavedFreeDuelDecks()).toHaveLength(4);

    // Campaign save completely untouched
    expect(JSON.stringify(useGameStore.getState().hero)).toBe(beforeHero);
    expect(JSON.stringify(useGameStore.getState().clearedStages)).toBe(beforeCleared);
  });
});
