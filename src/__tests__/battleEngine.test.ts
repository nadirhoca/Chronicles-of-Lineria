import { describe, expect, it } from 'vitest';
import { CARDS, CARD_BY_ID, SKILLS, SKILL_BY_ID, getCard, statsAtLevel } from '../data';
import { CAMPAIGN_STAGES } from '../data/campaignStages';
import {
  applyXp,
  getHeroMaxHp,
  getMaxDeckCost,
  getMaxDeckSlots,
  getXpForNextLevel,
} from '../engine/heroProgression';
import {
  canSacrificeDuplicate,
  getSalvageGold,
  getUpgradeGoldCost,
  SALVAGE_GOLD_REFUND,
  TIER_UPGRADE_TOTAL,
} from '../engine/stats';
import { validateDeck } from '../engine/deckValidator';
import {
  createBattle,
  createBattleUnit,
  getBattleSummary,
  runBattleToEnd,
  stepTurn,
  stepTurnDetailed,
} from '../engine/battleEngine';
import { getActiveAurasForUnit } from '../engine/skillResolver';
import { PACK_CONFIG, useGameStore } from '../store/useGameStore';
import type { BattleState, Faction, OwnedCard, StarRating } from '../types/game';

describe('GAME_SPEC.md §12 — Database, Hero Progression & Deck Rules', () => {
  it('contains 100 cards: 25 per faction, 5 per (faction, star), unique IDs and names', () => {
    expect(CARDS).toHaveLength(100);
    expect(SKILLS).toHaveLength(43);

    const ids = new Set(CARDS.map((c) => c.id));
    const names = new Set(CARDS.map((c) => c.name));
    expect(ids.size).toBe(100);
    expect(names.size).toBe(100);

    const factions: Faction[] = ['kingdom', 'forest', 'earth', 'air'];
    const stars: StarRating[] = [1, 2, 3, 4, 5];

    for (const f of factions) {
      const fCards = CARDS.filter((c) => c.faction === f);
      expect(fCards).toHaveLength(25);
      for (const s of stars) {
        const fsCards = fCards.filter((c) => c.stars === s);
        expect(fsCards).toHaveLength(5);
      }
    }
  });

  it('enforces star tier cost ranges, e4_behemoth Lv10 HP = 2150, and Lv 0/5/10 distinct skills', () => {
    const costBounds: Record<StarRating, [number, number]> = {
      1: [2, 3],
      2: [5, 6],
      3: [8, 10],
      4: [11, 14],
      5: [15, 20],
    };

    for (const card of CARDS) {
      const [minC, maxC] = costBounds[card.stars];
      expect(card.cost, card.id).toBeGreaterThanOrEqual(minC);
      expect(card.cost, card.id).toBeLessThanOrEqual(maxC);

      expect(card.skills.map((s) => s.unlockLevel)).toEqual([0, 5, 10]);
      const skillIds = new Set(card.skills.map((s) => s.skillId));
      expect(skillIds.size, card.id).toBe(3);

      for (const slot of card.skills) {
        expect(SKILL_BY_ID[slot.skillId], `${card.id}:${slot.skillId}`).toBeDefined();
        expect(slot.value, `${card.id}:${slot.skillId}`).toBeGreaterThan(0);
        if (slot.skillId === 'immunity') {
          expect(card.stars).toBeGreaterThanOrEqual(4);
          expect(slot.unlockLevel).toBe(10);
        }
      }
    }

    const behemoth = getCard('e4_behemoth');
    expect(statsAtLevel(behemoth, 10).hp).toBe(2150);
  });

  it('enforces smoothed Hero Cost Cap curve and progression formulas up to Lv 100', () => {
    for (let lv = 0; lv <= 10; lv++) {
      expect(getMaxDeckCost(lv), `Lv ${lv}`).toBe(10 + lv * 2);
    }
    expect(getMaxDeckCost(0)).toBe(10);
    expect(getMaxDeckCost(1)).toBe(12);
    expect(getMaxDeckCost(5)).toBe(20);
    expect(getMaxDeckCost(10)).toBe(30);
    expect(getMaxDeckCost(11)).toBe(33);
    expect(getMaxDeckCost(20)).toBe(60);
    expect(getMaxDeckCost(40)).toBe(120);
    expect(getMaxDeckCost(70)).toBe(180);
    expect(getMaxDeckCost(100)).toBe(210);

    expect(getHeroMaxHp(0)).toBe(1000);
    expect(getHeroMaxHp(1)).toBe(1120);
    expect(getHeroMaxHp(10)).toBe(2200);
    expect(getHeroMaxHp(100)).toBe(20800);

    expect(getMaxDeckSlots(1)).toBe(3);
    expect(getMaxDeckSlots(5)).toBe(4);
    expect(getMaxDeckSlots(60)).toBe(10);

    expect(getXpForNextLevel(0)).toBe(100);
    expect(getXpForNextLevel(1)).toBe(140);
    expect(getXpForNextLevel(10)).toBe(500);
    expect(getXpForNextLevel(20)).toBe(1000);
    expect(getXpForNextLevel(40)).toBe(2200);
    expect(getXpForNextLevel(70)).toBe(4450);
    expect(getXpForNextLevel(100)).toBe(0);

    const lvlUp = applyXp(1, 0, 140);
    expect(lvlUp.level).toBe(2);
    expect(lvlUp.xp).toBe(0);
    expect(lvlUp.levelsGained).toBe(1);
  });

  it('computes upgrade gold costs & salvage refunds accurately and enforces duplicate sacrifice rules', () => {
    expect(TIER_UPGRADE_TOTAL).toEqual({ 1: 600, 2: 1500, 3: 3500, 4: 8500, 5: 18000 });
    expect(SALVAGE_GOLD_REFUND).toEqual({ 1: 10, 2: 30, 3: 80, 4: 600, 5: 1500 });

    for (const star of [1, 2, 3, 4, 5] as StarRating[]) {
      expect(getSalvageGold(star)).toBe(SALVAGE_GOLD_REFUND[star]);
      let sum = 0;
      for (let lv = 0; lv < 10; lv++) {
        const expected = Math.round((TIER_UPGRADE_TOTAL[star] * (lv + 1)) / 55);
        expect(getUpgradeGoldCost(star, lv)).toBe(expected);
        sum += expected;
      }
      // Rounding per level keeps total within a few gold of tierTotal
      expect(Math.abs(sum - TIER_UPGRADE_TOTAL[star])).toBeLessThanOrEqual(5);
      expect(getUpgradeGoldCost(star, 10)).toBe(0);
    }

    const c1: OwnedCard = { instanceId: 'a', definitionId: 'k1_squire', level: 0 };
    const c2: OwnedCard = { instanceId: 'b', definitionId: 'k1_squire', level: 0 };
    const c3: OwnedCard = { instanceId: 'c', definitionId: 'f1_scout', level: 0 };
    expect(canSacrificeDuplicate(c1, c2)).toBe(true);
    expect(canSacrificeDuplicate(c1, c1)).toBe(false);
    expect(canSacrificeDuplicate(c1, c3)).toBe(false);
  });

  it('keeps expected salvage refund at or below half the pack price for all summon packs', () => {
    for (const [packKey, cfg] of Object.entries(PACK_CONFIG)) {
      const totalWeight = cfg.rates.reduce((sum, r) => sum + r.weight, 0);
      const expectedRefund = cfg.rates.reduce(
        (sum, r) => sum + (r.weight / totalWeight) * getSalvageGold(r.stars),
        0
      );
      expect(expectedRefund, `${packKey} expected salvage`).toBeLessThanOrEqual(cfg.cost * 0.5);
    }
  });

  it('validates War Deck cost cap, slot cap, and permits duplicate card definitions', () => {
    const owned: OwnedCard[] = [
      { instanceId: 'i1', definitionId: 'k1_squire', level: 0 }, // cost 2
      { instanceId: 'i2', definitionId: 'k1_squire', level: 0 }, // cost 2 (duplicate def)
      { instanceId: 'i3', definitionId: 'a2_falconer', level: 0 }, // cost 5
      { instanceId: 'i4', definitionId: 'e1_goblin', level: 0 }, // cost 3
      { instanceId: 'i5', definitionId: 'k2_cleric', level: 0 }, // cost 5
    ];

    // Valid duplicate deck at Lv 1 (2 + 2 + 5 = 9 <= 12, 3/3 slots)
    const ok = validateDeck(1, CARD_BY_ID, owned, ['i1', 'i2', 'i3']);
    expect(ok.valid).toBe(true);
    expect(ok.totalCost).toBe(9);

    // Exactly at Lv 1 cost cap (5 + 5 + 2 = 12 <= 12, 3/3 slots)
    const atCap = validateDeck(1, CARD_BY_ID, owned, ['i3', 'i5', 'i1']);
    expect(atCap.valid).toBe(true);
    expect(atCap.totalCost).toBe(12);

    // Over cost cap at Lv 1 (5 + 5 + 3 = 13 > 12)
    const overCost = validateDeck(1, CARD_BY_ID, owned, ['i3', 'i5', 'i4']);
    expect(overCost.valid).toBe(false);
    expect(overCost.errors.some((e) => e.includes('cost cap'))).toBe(true);

    // Over slot cap at Lv 1 (4 > 3 slots)
    const overSlot = validateDeck(1, CARD_BY_ID, owned, ['i1', 'i2', 'i4', 'i3']);
    expect(overSlot.valid).toBe(false);
    expect(overSlot.errors.some((e) => e.includes('slot cap'))).toBe(true);
  });

  it('has 10 valid campaign stages matching cost/slot caps and reward formulas', () => {
    expect(CAMPAIGN_STAGES).toHaveLength(10);
    const earlyXpOverrides: Record<number, number> = { 1: 150, 2: 350, 3: 700 };
    for (const st of CAMPAIGN_STAGES) {
      expect(st.rewardGold).toBe(250 * st.stage + 100);
      expect(st.rewardXp).toBe(earlyXpOverrides[st.stage] ?? 350 * st.stage);
      const totalCost = st.enemyDeck.reduce((acc, c) => acc + getCard(c.cardId).cost, 0);
      expect(totalCost, `Stage ${st.stage}`).toBeLessThanOrEqual(getMaxDeckCost(st.enemyLevel));
      expect(st.enemyDeck.length, `Stage ${st.stage}`).toBeLessThanOrEqual(
        getMaxDeckSlots(st.enemyLevel)
      );
    }
  });
});

function makeManualState(overrides?: Partial<BattleState>): BattleState {
  return {
    turn: 1,
    activePlayer: 'player',
    rngState: 12345,
    players: {
      player: {
        name: 'Hero',
        level: 10,
        maxHp: 2000,
        currentHp: 2000,
        deck: [],
        hand: [],
        battlefield: [],
        cemetery: [],
        exile: [],
      },
      enemy: {
        name: 'Foe',
        level: 10,
        maxHp: 2000,
        currentHp: 2000,
        deck: [],
        hand: [],
        battlefield: [],
        cemetery: [],
        exile: [],
      },
    },
    log: [],
    winner: null,
    ...overrides,
  };
}

describe('Combat Engine Rules', () => {
  it('ticks Waiting Zone CD on BOTH sides every turn so CD=2 deploys on owner next turn', () => {
    const pCard = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0); // waitTime 2
    const eCard = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0); // waitTime 2

    const state = makeManualState();
    // Deck cards so no fatigue interferes
    state.players.player.deck.push(
      createBattleUnit('player', { cardId: 'f1_scout', level: 0 }, 1),
      createBattleUnit('player', { cardId: 'f1_scout', level: 0 }, 2)
    );
    state.players.enemy.deck.push(
      createBattleUnit('enemy', { cardId: 'f1_scout', level: 0 }, 1),
      createBattleUnit('enemy', { cardId: 'f1_scout', level: 0 }, 2)
    );

    pCard.zone = 'hand';
    pCard.currentCD = 2;
    eCard.zone = 'hand';
    eCard.currentCD = 2;
    state.players.player.hand.push(pCard);
    state.players.enemy.hand.push(eCard);

    // Turn 1 (Player): both hands tick 2->1; player draws 1 card (CD 2). Not deployed yet.
    const t2 = stepTurn(state);
    expect(t2.players.player.battlefield).toHaveLength(0);
    expect(t2.players.player.hand[0].currentCD).toBe(1);
    expect(t2.players.enemy.hand[0].currentCD).toBe(1);

    // Turn 2 (Enemy): both hands tick 1->0; enemy's first card deploys immediately!
    const t3 = stepTurn(t2);
    expect(t3.players.enemy.battlefield).toHaveLength(1);
    expect(t3.players.player.hand[0].currentCD).toBe(0);

    // Turn 3 (Player's next turn): player's CD=2 card (now 0) deploys & acts immediately!
    const t4 = stepTurn(t3);
    expect(t4.players.player.battlefield.length).toBeGreaterThanOrEqual(1);
    expect(t4.players.player.battlefield[0].definitionId).toBe('k1_squire');
  });

  it('compacts lanes left when a card dies and preserves adjacency', () => {
    const state = makeManualState();
    // Player Slot 0 has high ATK attacker to kill Enemy Slot 0
    const killer = createBattleUnit('player', { cardId: 'e5_titan', level: 10 }, 0);
    killer.zone = 'battlefield';
    state.players.player.battlefield.push(killer);
    state.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const weakEnemy = createBattleUnit('enemy', { cardId: 'f1_scout', level: 0 }, 0);
    weakEnemy.zone = 'battlefield';
    weakEnemy.currentHp = 50;
    const survivorEnemy = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1);
    survivorEnemy.zone = 'battlefield';
    state.players.enemy.battlefield.push(weakEnemy, survivorEnemy);
    state.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2));

    const next = stepTurn(state);
    expect(next.players.enemy.cemetery.some((c) => c.instanceId === weakEnemy.instanceId)).toBe(true);
    // Survivor shifted from Slot 1 -> Slot 0
    expect(next.players.enemy.battlefield).toHaveLength(1);
    expect(next.players.enemy.battlefield[0].instanceId).toBe(survivorEnemy.instanceId);
  });

  it('enforces PHYSICAL parry, MAGIC magic_shield/immunity/reflection, and PURE bypass', () => {
    // 1. Physical vs Parry (k1_squire has Parry 35 at Lv 0)
    const s1 = makeManualState();
    const attacker = createBattleUnit('player', { cardId: 'k1_page', level: 0 }, 0); // ATK 90
    attacker.zone = 'battlefield';
    const defender = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0); // HP 290, Parry 35
    defender.zone = 'battlefield';
    s1.players.player.battlefield.push(attacker);
    s1.players.enemy.battlefield.push(defender);
    s1.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterPhys = stepTurn(s1);
    // Expected damage = 90 - 35 = 55 -> HP = 290 - 55 = 235
    expect(afterPhys.players.enemy.battlefield[0].currentHp).toBe(235);

    // 2. Magic vs Immunity (find a card with immunity at Lv 10)
    const immuneCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'immunity'))!;
    const fireballCardDef = CARDS.find((c) => c.skills[0].skillId === 'fireball')!;
    const s2 = makeManualState();
    const mage = createBattleUnit('player', { cardId: fireballCardDef.id, level: 0 }, 0);
    mage.zone = 'battlefield';
    mage.statuses.paralyzed = 1; // skip normal attack so we isolate Fireball magic damage
    const immuneTarget = createBattleUnit('enemy', { cardId: immuneCardDef.id, level: 10 }, 0);
    immuneTarget.zone = 'battlefield';
    const startHp = immuneTarget.currentHp;
    s2.players.player.battlefield.push(mage);
    s2.players.enemy.battlefield.push(immuneTarget);
    s2.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterMagic = stepTurn(s2);
    expect(afterMagic.players.enemy.battlefield[0].currentHp).toBe(startHp);

    // 3. PURE (Snipe) bypasses Immunity & Parry, but is absorbed by Shield
    const snipeCardDef = CARDS.find((c) => c.skills[0].skillId === 'snipe')!;
    const snipeVal = snipeCardDef.skills[0].value;
    const s3 = makeManualState();
    const sniper = createBattleUnit('player', { cardId: snipeCardDef.id, level: 0 }, 0);
    sniper.zone = 'battlefield';
    sniper.statuses.paralyzed = 1; // isolate Snipe
    const shieldedImmune = createBattleUnit('enemy', { cardId: immuneCardDef.id, level: 10 }, 0);
    shieldedImmune.zone = 'battlefield';
    shieldedImmune.shield = 20;
    const hpBefore = shieldedImmune.currentHp;
    s3.players.player.battlefield.push(sniper);
    s3.players.enemy.battlefield.push(shieldedImmune);
    s3.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterPure = stepTurn(s3);
    const expectedHpLoss = Math.max(0, snipeVal - 20);
    expect(afterPure.players.enemy.battlefield[0].currentHp).toBe(hpBefore - expectedHpLoss);
    expect(afterPure.players.enemy.battlefield[0].shield).toBe(0);

    // 4. Magic Shield caps magic damage and Reflection damages caster
    const reflectCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'reflection'))!;
    const reflectVal = reflectCardDef.skills.find((sk) => sk.skillId === 'reflection')!.value;
    const s4 = makeManualState();
    const caster = createBattleUnit('player', { cardId: fireballCardDef.id, level: 0 }, 0);
    caster.zone = 'battlefield';
    caster.statuses.paralyzed = 1;
    const casterHpBefore = caster.currentHp;
    const reflector = createBattleUnit('enemy', { cardId: reflectCardDef.id, level: 10 }, 0);
    reflector.zone = 'battlefield';
    s4.players.player.battlefield.push(caster);
    s4.players.enemy.battlefield.push(reflector);
    s4.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterReflect = stepTurn(s4);
    expect(afterReflect.players.player.battlefield[0].currentHp).toBe(
      Math.max(0, casterHpBefore - reflectVal)
    );
  });

  it('triggers once-per-battle Resurrection back to Waiting Zone with full HP & reset CD, never twice', () => {
    const resCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'resurrection'))!;
    const resSlot = resCardDef.skills.find((sk) => sk.skillId === 'resurrection')!;

    // Find a deterministic seed where the resurrection roll succeeds
    let resurrectedState: BattleState | null = null;
    for (let seed = 1; seed <= 200; seed++) {
      const s = makeManualState({ rngState: seed });
      const killer = createBattleUnit('player', { cardId: 'e5_titan', level: 10 }, 0);
      killer.zone = 'battlefield';
      const phoenix = createBattleUnit('enemy', { cardId: resCardDef.id, level: 10 }, 0);
      phoenix.zone = 'battlefield';
      phoenix.currentHp = 10; // guaranteed lethal
      s.players.player.battlefield.push(killer);
      s.players.enemy.battlefield.push(phoenix);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

      const after = stepTurn(s);
      if (after.players.enemy.hand.some((u) => u.instanceId === phoenix.instanceId)) {
        resurrectedState = after;
        break;
      }
    }

    expect(resSlot.value).toBeGreaterThan(0);
    expect(resurrectedState).not.toBeNull();

    const revived = resurrectedState!.players.enemy.hand.find(
      (u) => u.definitionId === resCardDef.id
    )!;
    expect(revived.resurrected).toBe(true);
    expect(revived.currentHp).toBe(statsAtLevel(resCardDef, 10).hp);
    expect(revived.currentCD).toBe(resCardDef.waitTime);

    // Put the already-resurrected unit back on battlefield at 10 HP and kill it again -> MUST go to cemetery
    const s2 = makeManualState({ rngState: 1 });
    const killer2 = createBattleUnit('player', { cardId: 'e5_titan', level: 10 }, 0);
    killer2.zone = 'battlefield';
    revived.zone = 'battlefield';
    revived.currentHp = 10;
    s2.players.player.battlefield.push(killer2);
    s2.players.enemy.battlefield.push(revived);
    s2.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterSecondDeath = stepTurn(s2);
    expect(afterSecondDeath.players.enemy.hand).toHaveLength(0);
    expect(afterSecondDeath.players.enemy.cemetery.some((u) => u.instanceId === revived.instanceId)).toBe(true);
  });

  it('skips empty-deck draw before Turn 12, applies scaling PURE fatigue from Turn 12, and loses when 0 cards remain', () => {
    // 1. Before Turn 12: empty deck skips draw with NO Fatigue damage
    const sEarly = makeManualState({ turn: 11 });
    const earlyUnit = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0);
    earlyUnit.zone = 'battlefield';
    const earlyBlocker = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0);
    earlyBlocker.zone = 'battlefield';
    sEarly.players.player.battlefield.push(earlyUnit);
    sEarly.players.enemy.battlefield.push(earlyBlocker);
    sEarly.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

    const afterEarly = stepTurn(sEarly);
    expect(afterEarly.players.player.currentHp).toBe(2000);
    expect(afterEarly.players.player.fatigueTurns).toBe(0);
    expect(afterEarly.log.some((e) => e.message.includes('Deck is empty — draw skipped.'))).toBe(
      true
    );

    // 2. From Turn 12 onward: scaling flat PURE Fatigue (150, then 200)
    const sFatigue = makeManualState({ turn: 12 });
    const loneUnit = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0);
    loneUnit.zone = 'battlefield';
    const enemyBlocker = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0);
    enemyBlocker.zone = 'battlefield';
    sFatigue.players.player.battlefield.push(loneUnit);
    sFatigue.players.enemy.battlefield.push(enemyBlocker);
    sFatigue.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

    // 1st fatigue draw (Turn 12): 150 PURE damage
    const afterFirst = stepTurn(sFatigue);
    expect(afterFirst.players.player.currentHp).toBe(2000 - 150);
    expect(afterFirst.players.player.fatigueTurns).toBe(1);

    // Enemy turn (Turn 13, draws from deck, no hero damage to player because blocked)
    const afterEnemy = stepTurn(afterFirst);
    // 2nd fatigue draw (Turn 14): 150 + 50 = 200 PURE damage
    const afterSecond = stepTurn(afterEnemy);
    expect(afterSecond.players.player.currentHp).toBe(2000 - 150 - 200);
    expect(afterSecond.players.player.fatigueTurns).toBe(2);

    // 3. Instant loss when Deck + Hand + Battlefield = 0 (even before Turn 12)
    const sEmpty = makeManualState({ turn: 1 });
    const afterEmpty = stepTurn(sEmpty);
    expect(afterEmpty.winner).toBe('enemy');
  });

  it('clamps surviving ally HP >= 1 when a Faction Guard aura source leaves the battlefield', () => {
    // k1_squire has kingdom_guard 40 at Lv 10
    const s = makeManualState();
    const enemyKiller = createBattleUnit('enemy', { cardId: 'e5_titan', level: 10 }, 0);
    enemyKiller.zone = 'battlefield';
    const auraSource = createBattleUnit('player', { cardId: 'k1_squire', level: 10 }, 0);
    auraSource.zone = 'battlefield';
    auraSource.currentHp = 10; // will die immediately
    const ally = createBattleUnit('player', { cardId: 'k1_page', level: 0 }, 1);
    ally.zone = 'battlefield';
    // Simulate guard aura already active (+40 maxHp)
    ally.hpModifier = 40;
    ally.maxHp += 40;
    ally.currentHp = 20; // low surviving HP

    s.activePlayer = 'enemy';
    s.players.player.battlefield.push(auraSource, ally);
    s.players.enemy.battlefield.push(enemyKiller);
    s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2));

    const next = stepTurn(s);
    const remainingAlly = next.players.player.battlefield.find(
      (u) => u.instanceId === ally.instanceId
    )!;
    expect(remainingAlly).toBeDefined();
    expect(remainingAlly.hpModifier).toBe(0);
    expect(remainingAlly.currentHp).toBeGreaterThanOrEqual(1);
  });

  it('produces 100% deterministic replays with identical BattleState and combat log for the same seed', () => {
    const playerCfg = {
      name: 'Commander',
      level: 1,
      maxHp: 1120,
      deck: [
        { cardId: 'k1_squire', level: 0 },
        { cardId: 'e1_goblin', level: 0 },
        { cardId: 'a2_falconer', level: 0 },
      ],
    };
    const stage1 = CAMPAIGN_STAGES[0];
    const enemyCfg = {
      name: stage1.enemyName,
      level: stage1.enemyLevel,
      maxHp: stage1.enemyMaxHp,
      deck: stage1.enemyDeck,
    };

    const runFull = (seed: number) => {
      let b = createBattle(seed, playerCfg, enemyCfg);
      let guard = 0;
      while (!b.winner && guard < 120) {
        b = stepTurn(b);
        guard += 1;
      }
      return b;
    };

    const runA = runFull(424242);
    const runB = runFull(424242);

    expect(runA.winner).not.toBeNull();
    expect(runA).toEqual(runB);
  });

  it('stops multi-target magic skills if the caster dies from Reflection mid-cast', () => {
    const poisonCardDef = CARDS.find((c) => c.skills[0].skillId === 'poison_cloud')!;
    const reflectCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'reflection'))!;

    const s = makeManualState();
    const caster = createBattleUnit('player', { cardId: poisonCardDef.id, level: 0 }, 0);
    caster.zone = 'battlefield';
    caster.currentHp = 10; // will die immediately to first Reflection hit
    caster.statuses.paralyzed = 1;

    const reflector = createBattleUnit('enemy', { cardId: reflectCardDef.id, level: 10 }, 0);
    reflector.zone = 'battlefield';
    const bystander = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1);
    bystander.zone = 'battlefield';
    const bystanderStartHp = bystander.currentHp;

    s.players.player.battlefield.push(caster);
    s.players.enemy.battlefield.push(reflector, bystander);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const next = stepTurn(s);
    // Caster died to reflector's Reflection -> bystander in Slot 1 must NOT take damage or poison
    expect(next.players.player.cemetery.some((u) => u.instanceId === caster.instanceId)).toBe(true);
    const remainingBystander = next.players.enemy.battlefield.find(
      (u) => u.instanceId === bystander.instanceId
    )!;
    expect(remainingBystander.currentHp).toBe(bystanderStartHp);
    expect(remainingBystander.statuses.poison).toBeUndefined();
  });

  it('does not overflow the 5-card Waiting Zone cap on Resurrection', () => {
    const resCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'resurrection'))!;

    const s = makeManualState({ rngState: 7 });
    const killer = createBattleUnit('player', { cardId: 'e5_titan', level: 10 }, 0);
    killer.zone = 'battlefield';
    const phoenix = createBattleUnit('enemy', { cardId: resCardDef.id, level: 10 }, 0);
    phoenix.zone = 'battlefield';
    phoenix.currentHp = 10;

    // Fill enemy Waiting Zone to 5/5 cards
    for (let i = 0; i < 5; i++) {
      const filler = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 10 + i);
      filler.zone = 'hand';
      s.players.enemy.hand.push(filler);
    }

    s.players.player.battlefield.push(killer);
    s.players.enemy.battlefield.push(phoenix);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const after = stepTurn(s);
    expect(after.players.enemy.hand).toHaveLength(5);
    expect(after.players.enemy.cemetery.some((u) => u.instanceId === phoenix.instanceId)).toBe(true);
  });
});

describe('Balance Patch v2 — New Mass Skills & Legendary Resolve', () => {
  it('resolves meteor_storm across all enemies and aborts if caster dies from Reflection', () => {
    const s = makeManualState();
    // a4_pyrotempest has meteor_storm 180 at Lv 0
    const caster = createBattleUnit('player', { cardId: 'a4_pyrotempest', level: 0 }, 0);
    caster.zone = 'battlefield';
    caster.statuses.paralyzed = 1; // isolate Active skill

    const e1 = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0);
    const e2 = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1);
    const e3 = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2);
    e1.zone = e2.zone = e3.zone = 'battlefield';
    const startHp = e1.currentHp;

    s.players.player.battlefield.push(caster);
    s.players.enemy.battlefield.push(e1, e2, e3);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const next = stepTurn(s);
    for (const u of next.players.enemy.battlefield) {
      expect(u.currentHp).toBe(startHp - 180);
    }

    // Reflection abort check
    const reflectCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'reflection'))!;
    const sRef = makeManualState();
    const frailCaster = createBattleUnit('player', { cardId: 'a4_pyrotempest', level: 0 }, 0);
    frailCaster.zone = 'battlefield';
    frailCaster.currentHp = 10;
    frailCaster.statuses.paralyzed = 1;
    const reflector = createBattleUnit('enemy', { cardId: reflectCardDef.id, level: 10 }, 0);
    reflector.zone = 'battlefield';
    const bystander = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1);
    bystander.zone = 'battlefield';
    const bStart = bystander.currentHp;

    sRef.players.player.battlefield.push(frailCaster);
    sRef.players.enemy.battlefield.push(reflector, bystander);
    sRef.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

    const afterRef = stepTurn(sRef);
    expect(afterRef.players.player.cemetery.some((u) => u.instanceId === frailCaster.instanceId)).toBe(true);
    expect(
      afterRef.players.enemy.battlefield.find((u) => u.instanceId === bystander.instanceId)!.currentHp
    ).toBe(bStart);
  });

  it('resolves chain_tempest across all enemies with 30% Paralyzed chance', () => {
    let paralyzedObserved = false;
    for (let seed = 1; seed <= 50; seed++) {
      const s = makeManualState({ rngState: seed });
      // a4_stormlord has chain_tempest 185 at Lv 0
      const caster = createBattleUnit('player', { cardId: 'a4_stormlord', level: 0 }, 0);
      caster.zone = 'battlefield';
      caster.statuses.paralyzed = 1;

      const e1 = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0);
      const e2 = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1);
      e1.zone = e2.zone = 'battlefield';
      const startHp = e1.currentHp;

      s.players.player.battlefield.push(caster);
      s.players.enemy.battlefield.push(e1, e2);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

      const next = stepTurn(s);
      expect(next.players.enemy.battlefield[0].currentHp).toBe(startHp - 185);
      expect(next.players.enemy.battlefield[1].currentHp).toBe(startHp - 185);
      if (next.players.enemy.battlefield.some((u) => (u.statuses.paralyzed ?? 0) > 0)) {
        paralyzedObserved = true;
        break;
      }
    }
    expect(paralyzedObserved).toBe(true);
  });

  it('resolves mass_heal on all allies and Hero with Hero HP shown in log', () => {
    const s = makeManualState();
    s.players.player.currentHp = 1500;
    // k4_oracle has mass_heal 160 at Lv 0
    const healer = createBattleUnit('player', { cardId: 'k4_oracle', level: 0 }, 0);
    healer.zone = 'battlefield';
    healer.currentHp -= 200;
    healer.statuses.paralyzed = 1;
    const ally = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1);
    ally.zone = 'battlefield';
    ally.currentHp -= 200;
    const allyBefore = ally.currentHp;
    const healerBefore = healer.currentHp;

    s.players.player.battlefield.push(healer, ally);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));

    const next = stepTurn(s);
    expect(next.players.player.battlefield[0].currentHp).toBe(healerBefore + 160);
    expect(next.players.player.battlefield[1].currentHp).toBe(allyBefore + 160);
    expect(next.players.player.currentHp).toBe(1580);
    expect(next.log.some((entry) => entry.message.includes('(1580/2000 HP)'))).toBe(true);
  });

  it('resolves mass_shield QUICK_STRIKE to shield all allied battlefield units on deploy', () => {
    const s = makeManualState();
    const existing1 = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0);
    const existing2 = createBattleUnit('player', { cardId: 'f1_scout', level: 0 }, 1);
    existing1.zone = existing2.zone = 'battlefield';

    // k5_radiant has mass_shield 260 at Lv 0
    const deployer = createBattleUnit('player', { cardId: 'k5_radiant', level: 0 }, 2);
    deployer.zone = 'hand';
    deployer.currentCD = 1; // ticks to 0 and deploys

    s.players.player.battlefield.push(existing1, existing2);
    s.players.player.hand.push(deployer);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 3));

    const next = stepTurn(s);
    expect(next.players.player.battlefield).toHaveLength(3);
    for (const u of next.players.player.battlefield) {
      expect(u.shield).toBe(260);
    }
  });

  it('resolves cleanse to clear all negative statuses from allies and heal each', () => {
    const s = makeManualState();
    // k4_oracle at Lv 5 has mass_heal 160 and cleanse 120
    const purifier = createBattleUnit('player', { cardId: 'k4_oracle', level: 5 }, 0);
    purifier.zone = 'battlefield';
    purifier.statuses.paralyzed = 1; // not silenced/frozen/trapped -> casts Active skills, skips normal attack

    const afflicted = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1);
    afflicted.zone = 'battlefield';
    afflicted.currentHp = 50;
    afflicted.statuses.burn = 2;
    afflicted.statuses.poison = 2;
    afflicted.statuses.frozen = 1;

    s.players.player.battlefield.push(purifier, afflicted);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));

    const next = stepTurn(s);
    const cleaned = next.players.player.battlefield.find(
      (u) => u.instanceId === afflicted.instanceId
    )!;
    expect(cleaned.statuses.burn).toBeUndefined();
    expect(cleaned.statuses.poison).toBeUndefined();
    expect(cleaned.statuses.frozen).toBeUndefined();
    // Healed by mass_heal (160) + cleanse (120) up to maxHp (290)
    expect(cleaned.currentHp).toBe(cleaned.maxHp);
  });

  it('applies battle_hymn cross-faction ATK aura on deploy and removes it when source dies', () => {
    const s = makeManualState();
    // Kingdom ally already on board
    const kingdomAlly = createBattleUnit('player', { cardId: 'k1_page', level: 0 }, 0);
    kingdomAlly.zone = 'battlefield';
    const baseAtk = kingdomAlly.baseAtk;

    // Forest f4_sylvanqueen has battle_hymn 125 at Lv 0 -> boosts ALL factions
    const queen = createBattleUnit('player', { cardId: 'f4_sylvanqueen', level: 0 }, 1);
    queen.zone = 'hand';
    queen.currentCD = 1; // deploys on turn 1

    s.players.player.battlefield.push(kingdomAlly);
    s.players.player.hand.push(queen);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));

    const afterDeploy = stepTurn(s);
    const boostedAlly = afterDeploy.players.player.battlefield.find(
      (u) => u.instanceId === kingdomAlly.instanceId
    )!;
    expect(boostedAlly.currentAtk).toBe(baseAtk + 125);

    // Now have enemy kill f4_sylvanqueen in Slot 1 -> aura must be removed cleanly
    const deployedQueen = afterDeploy.players.player.battlefield.find(
      (u) => u.instanceId === queen.instanceId
    )!;
    deployedQueen.currentHp = 10;
    const filler = createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 0);
    const slayer = createBattleUnit('enemy', { cardId: 'k4_champion', level: 0 }, 1);
    filler.zone = slayer.zone = 'battlefield';
    afterDeploy.players.enemy.battlefield.push(filler, slayer);
    afterDeploy.players.enemy.deck.push(
      createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2)
    );

    const afterDeath = stepTurn(afterDeploy);
    const unboostedAlly = afterDeath.players.player.battlefield.find(
      (u) => u.instanceId === kingdomAlly.instanceId
    )!;
    expect(unboostedAlly.currentAtk).toBe(baseAtk);
  });

  it('resolves cleave physical splash damage to adjacent enemy slots on normal attack', () => {
    const s = makeManualState();
    // Place attacker in Slot 1 so enemy Slots 0 and 2 are both adjacent!
    const spacer = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0);
    spacer.zone = 'battlefield';
    spacer.statuses.paralyzed = 1; // don't interfere with Enemy Slot 0 HP

    // k4_champion has cleave 55% at Lv 0
    const cleaver = createBattleUnit('player', { cardId: 'k4_champion', level: 0 }, 1);
    cleaver.zone = 'battlefield';
    const cleaverAtk = cleaver.currentAtk;

    const e0 = createBattleUnit('enemy', { cardId: 'k1_page', level: 0 }, 0);
    const e1 = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 0 }, 1); // high HP, no parry
    const e2 = createBattleUnit('enemy', { cardId: 'k1_page', level: 0 }, 2);
    e0.zone = e1.zone = e2.zone = 'battlefield';
    // Make sure e0 and e2 have plenty of HP to observe exact splash
    e0.maxHp = e0.currentHp = 1000;
    e2.maxHp = e2.currentHp = 1000;

    s.players.player.battlefield.push(spacer, cleaver);
    s.players.enemy.battlefield.push(e0, e1, e2);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));

    const next = stepTurn(s);
    const expectedSplash = Math.round((cleaverAtk * 55) / 100);
    expect(next.players.enemy.battlefield[0].currentHp).toBe(1000 - expectedSplash);
    expect(next.players.enemy.battlefield[2].currentHp).toBe(1000 - expectedSplash);
  });

  it('grants 5★ cards 50% Legendary Resolve resistance against control statuses', () => {
    // Use a 5★ card at Lv 0 (no immunity) vs enemy Silence (100% chance? No, use Stone Trap or Silence across seeds)
    let resistedCount = 0;
    let afflictedCount = 0;
    const silenceCard = CARDS.find((c) => c.skills[0].skillId === 'silence')!;

    for (let seed = 1; seed <= 120; seed++) {
      const s = makeManualState({ rngState: seed });
      const silencer = createBattleUnit('player', { cardId: silenceCard.id, level: 0 }, 0);
      silencer.zone = 'battlefield';
      silencer.statuses.paralyzed = 1;

      const legend = createBattleUnit('enemy', { cardId: 'k5_radiant', level: 0 }, 0);
      legend.zone = 'battlefield';

      s.players.player.battlefield.push(silencer);
      s.players.enemy.battlefield.push(legend);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

      const { state: next, events } = stepTurnDetailed(s);
      if (events.some((e) => e.label === 'RESOLVE!')) {
        resistedCount += 1;
        expect(next.log.some((l) => l.message.includes('Legendary Resolve!'))).toBe(true);
      } else if (next.players.enemy.battlefield[0].statuses.silenced) {
        afflictedCount += 1;
      }
    }

    expect(resistedCount).toBeGreaterThan(0);
    expect(afflictedCount).toBeGreaterThan(0);
  });

  it('deals 60 PURE dmg/turn for Meteor Storm burn and 50 PURE dmg/turn for Fireball burn', () => {
    // 1. Find a seed where Meteor Storm (a4_pyrotempest) applies Burn
    let meteorBurnedState: BattleState | null = null;
    for (let seed = 1; seed <= 80; seed++) {
      const s = makeManualState({ rngState: seed });
      const caster = createBattleUnit('player', { cardId: 'a4_pyrotempest', level: 0 }, 0);
      caster.zone = 'battlefield';
      caster.statuses.paralyzed = 1;
      const target = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 10 }, 0);
      target.zone = 'battlefield';
      target.statuses.paralyzed = 1;
      target.statuses.silenced = 1;
      s.players.player.battlefield.push(caster);
      s.players.enemy.battlefield.push(target);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));
      s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

      const afterCast = stepTurn(s);
      const burned = afterCast.players.enemy.battlefield[0];
      if (burned && (burned.statuses.burn ?? 0) > 0) {
        meteorBurnedState = afterCast;
        break;
      }
    }
    expect(meteorBurnedState).not.toBeNull();
    const meteorTargetBeforeTick = meteorBurnedState!.players.enemy.battlefield[0];
    expect(meteorTargetBeforeTick.burnDamage).toBe(60);
    const hpBeforeMeteorTick = meteorTargetBeforeTick.currentHp;
    const afterMeteorTick = stepTurn(meteorBurnedState!);
    expect(afterMeteorTick.players.enemy.battlefield[0].currentHp).toBe(hpBeforeMeteorTick - 60);

    // 2. Find a seed where Fireball applies Burn (50 dmg/turn)
    const fireballCard = CARDS.find((c) => c.skills[0].skillId === 'fireball')!;
    let fireballBurnedState: BattleState | null = null;
    for (let seed = 1; seed <= 80; seed++) {
      const s = makeManualState({ rngState: seed });
      const caster = createBattleUnit('player', { cardId: fireballCard.id, level: 0 }, 0);
      caster.zone = 'battlefield';
      caster.statuses.paralyzed = 1;
      const target = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 10 }, 0);
      target.zone = 'battlefield';
      target.statuses.paralyzed = 1;
      target.statuses.silenced = 1;
      s.players.player.battlefield.push(caster);
      s.players.enemy.battlefield.push(target);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));
      s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

      const afterCast = stepTurn(s);
      const burned = afterCast.players.enemy.battlefield[0];
      if (burned && (burned.statuses.burn ?? 0) > 0) {
        fireballBurnedState = afterCast;
        break;
      }
    }
    expect(fireballBurnedState).not.toBeNull();
    const fbTargetBeforeTick = fireballBurnedState!.players.enemy.battlefield[0];
    expect(fbTargetBeforeTick.burnDamage).toBe(50);
    const hpBeforeFbTick = fbTargetBeforeTick.currentHp;
    const afterFbTick = stepTurn(fireballBurnedState!);
    expect(afterFbTick.players.enemy.battlefield[0].currentHp).toBe(hpBeforeFbTick - 50);

    // Silence the caster so it does not refresh Burn on the next player turn
    afterFbTick.players.player.battlefield[0].statuses.silenced = 2;
    // After 2nd owner turn tick, burn and burnDamage are both cleared
    const afterPlayerTurn = stepTurn(afterFbTick);
    const afterSecondFbTick = stepTurn(afterPlayerTurn);
    expect(afterSecondFbTick.players.enemy.battlefield[0].statuses.burn).toBeUndefined();
    expect(afterSecondFbTick.players.enemy.battlefield[0].burnDamage).toBeUndefined();
  });

  it('prevents Banished cards from triggering Resurrection and routes them straight to Exile', () => {
    const banishCardDef = CARDS.find((c) =>
      c.skills.some((sk) => sk.skillId === 'banish' && sk.unlockLevel === 0)
    )!;
    const resCardDef = CARDS.find((c) => c.skills.some((sk) => sk.skillId === 'resurrection'))!;

    for (let seed = 1; seed <= 40; seed++) {
      const s = makeManualState({ rngState: seed });
      const banisher = createBattleUnit('player', { cardId: banishCardDef.id, level: 0 }, 0);
      banisher.zone = 'battlefield';
      banisher.statuses.silenced = 1; // force pure normal attack

      const phoenix = createBattleUnit('enemy', { cardId: resCardDef.id, level: 10 }, 0);
      phoenix.zone = 'battlefield';
      phoenix.currentHp = 10; // guaranteed lethal

      s.players.player.battlefield.push(banisher);
      s.players.enemy.battlefield.push(phoenix);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));

      const after = stepTurn(s);
      expect(after.players.enemy.exile.some((u) => u.instanceId === phoenix.instanceId)).toBe(true);
      expect(after.players.enemy.hand.some((u) => u.instanceId === phoenix.instanceId)).toBe(false);
      expect(after.players.enemy.cemetery.some((u) => u.instanceId === phoenix.instanceId)).toBe(
        false
      );
    }
  });
});

describe('Phase 1 — Battle Readability, Skip-to-Result & Stats', () => {
  it('runBattleToEnd yields the exact same winner, turn, stats, and log as stepping turn-by-turn', () => {
    const playerCfg = {
      name: 'Commander',
      level: 5,
      maxHp: getHeroMaxHp(5),
      deck: [
        { cardId: 'k1_squire', level: 5 },
        { cardId: 'k4_oracle', level: 0 },
        { cardId: 'e1_goblin', level: 3 },
      ],
    };
    const stage3 = CAMPAIGN_STAGES[2];
    const enemyCfg = {
      name: stage3.enemyName,
      level: stage3.enemyLevel,
      maxHp: stage3.enemyMaxHp,
      deck: stage3.enemyDeck,
    };

    const initial = createBattle(987654, playerCfg, enemyCfg);
    let stepped = createBattle(987654, playerCfg, enemyCfg);
    let guard = 0;
    while (!stepped.winner && guard < 300) {
      stepped = stepTurn(stepped);
      guard += 1;
    }

    const skipped = runBattleToEnd(initial, 300);

    expect(skipped.winner).not.toBeNull();
    expect(skipped.winner).toBe(stepped.winner);
    expect(skipped.turn).toBe(stepped.turn);
    expect(skipped.log).toEqual(stepped.log);
    expect(skipped.stats).toEqual(stepped.stats);
    expect(skipped).toEqual(stepped);
  });

  it('aggregates per-card damage (unit + hero), healing (unit + hero), totals, and MVP in getBattleSummary', () => {
    const s = makeManualState();
    s.players.player.currentHp = 1500;

    // Slot 0: healer (mass_heal 160 -> unit heal + 80 hero heal) blocked by durable enemy
    const healer = createBattleUnit('player', { cardId: 'k4_oracle', level: 0 }, 0);
    healer.zone = 'battlefield';
    healer.currentHp -= 100;
    healer.statuses.paralyzed = 1; // isolate mass_heal (no attack)
    // Slot 1: unblocked attacker hitting enemy Hero
    const striker = createBattleUnit('player', { cardId: 'k1_page', level: 0 }, 1); // ATK 90
    striker.zone = 'battlefield';

    s.players.player.battlefield = [healer, striker];
    const enemy0 = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 0 }, 0);
    enemy0.zone = 'battlefield';
    s.players.enemy.battlefield = [enemy0];
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));
    s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2));

    const afterTurn1 = stepTurn(s);
    const summary1 = getBattleSummary(afterTurn1);

    // Healer (slot 0) healed itself (+100) and Hero (+80) = 180 total healing
    const healerStat = summary1.playerCards.find((c) => c.instanceId === healer.instanceId)!;
    expect(healerStat.healingDone).toBe(180);
    expect(healerStat.damageDealt).toBe(0);

    // Striker (k1_page, slot 1) casts Prayer (+55 Hero HP) and strikes unblocked (90 Hero dmg)
    const strikerStat = summary1.playerCards.find((c) => c.instanceId === striker.instanceId)!;
    expect(strikerStat.damageDealt).toBe(90);
    expect(strikerStat.healingDone).toBe(55);

    // Sorted descending by damage + healing -> healer (180) is MVP ahead of striker (145)
    expect(summary1.topPlayerCard?.instanceId).toBe(healer.instanceId);
    expect(summary1.totalPlayerHealing).toBe(235);
    expect(summary1.totalPlayerDamage).toBe(90);

    // Enemy unit damage check via a second turn where enemy0 attacks healer
    const s2 = makeManualState();
    const attacker = createBattleUnit('enemy', { cardId: 'k1_page', level: 0 }, 0); // ATK 90
    attacker.zone = 'battlefield';
    const target = createBattleUnit('player', { cardId: 'e4_behemoth', level: 0 }, 0);
    target.zone = 'battlefield';
    s2.activePlayer = 'enemy';
    s2.players.enemy.battlefield = [attacker];
    s2.players.player.battlefield = [target];
    s2.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

    const afterTurn2 = stepTurn(s2);
    const summary2 = getBattleSummary(afterTurn2);
    expect(summary2.topEnemyCard?.instanceId).toBe(attacker.instanceId);
    expect(summary2.totalEnemyDamage).toBe(90);
    expect(summary2.totalEnemyHealing).toBe(0);
  });

  it('reports active faction *_power, battle_hymn, and *_guard auras while excluding self and dead allies', () => {
    const target = createBattleUnit('player', { cardId: 'k1_page', level: 0 }, 0); // kingdom
    const powerSource = createBattleUnit('player', { cardId: 'k1_page', level: 10 }, 1); // kingdom_power 25 at Lv 10
    const guardSource = createBattleUnit('player', { cardId: 'k1_squire', level: 10 }, 2); // kingdom_guard 40 at Lv 10
    const hymnSource = createBattleUnit('player', { cardId: 'f4_sylvanqueen', level: 0 }, 3); // battle_hymn 125 at Lv 0
    const deadGuard = createBattleUnit('player', { cardId: 'k1_squire', level: 10 }, 4);
    deadGuard.currentHp = 0;

    const allies = [target, powerSource, guardSource, hymnSource, deadGuard];
    const targetAuras = getActiveAurasForUnit(target, allies);

    expect(targetAuras).toHaveLength(3);
    expect(
      targetAuras.find((a) => a.skillId === 'kingdom_power' && a.sourceInstanceId === powerSource.instanceId)
    ).toMatchObject({
      auraName: 'Kingdom Power',
      stat: 'ATK',
      value: 25,
    });
    expect(
      targetAuras.find((a) => a.skillId === 'kingdom_guard' && a.sourceInstanceId === guardSource.instanceId)
    ).toMatchObject({
      auraName: 'Kingdom Guard',
      stat: 'MAX HP',
      value: 40,
    });
    expect(
      targetAuras.find((a) => a.skillId === 'battle_hymn' && a.sourceInstanceId === hymnSource.instanceId)
    ).toMatchObject({
      auraName: 'Battle Hymn',
      stat: 'ATK',
      value: 125,
    });

    // Dead guard must be excluded
    expect(targetAuras.some((a) => a.sourceInstanceId === deadGuard.instanceId)).toBe(false);
    // Self must be excluded
    expect(targetAuras.some((a) => a.sourceInstanceId === target.instanceId)).toBe(false);

    // Forest ally (hymnSource) receives NO kingdom-only auras from powerSource/guardSource, and excludes itself
    const forestAuras = getActiveAurasForUnit(hymnSource, allies);
    expect(forestAuras.some((a) => a.skillId === 'kingdom_power')).toBe(false);
    expect(forestAuras.some((a) => a.skillId === 'kingdom_guard')).toBe(false);
    expect(forestAuras.some((a) => a.sourceInstanceId === hymnSource.instanceId)).toBe(false);
  });

  it('credits Burn and Poison tick damage in the battle summary to the card that applied it and clears source IDs on expiry', () => {
    // 1. Burn from Meteor Storm (60/t) attributed to a4_pyrotempest
    let burnState: BattleState | null = null;
    let burnCasterId = '';
    for (let seed = 1; seed <= 80; seed++) {
      const s = makeManualState({ rngState: seed });
      const caster = createBattleUnit('player', { cardId: 'a4_pyrotempest', level: 0 }, 0);
      caster.zone = 'battlefield';
      caster.statuses.paralyzed = 1;
      const target = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 10 }, 0);
      target.zone = 'battlefield';
      target.statuses.paralyzed = 1;
      target.statuses.silenced = 1;
      s.players.player.battlefield.push(caster);
      s.players.enemy.battlefield.push(target);
      s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));
      s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

      const afterCast = stepTurn(s);
      const burned = afterCast.players.enemy.battlefield[0];
      if (burned && (burned.statuses.burn ?? 0) > 0) {
        burnState = afterCast;
        burnCasterId = caster.instanceId;
        break;
      }
    }
    expect(burnState).not.toBeNull();
    expect(burnState!.players.enemy.battlefield[0].burnSourceId).toBe(burnCasterId);
    const dmgBeforeBurnTick = burnState!.stats?.[burnCasterId]?.damageDealt ?? 0;

    // Also test Poison from Poison Cloud (40/t) attributed to the poison caster
    const poisonCardDef = CARDS.find((c) => c.skills[0].skillId === 'poison_cloud')!;
    const pCaster = createBattleUnit('player', { cardId: poisonCardDef.id, level: 0 }, 1);
    pCaster.zone = 'battlefield';
    pCaster.statuses.paralyzed = 1;
    // Let poison caster apply poison on a fresh state with both casters active on turn 1
    const sPoison = makeManualState();
    const targetP = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 10 }, 0);
    targetP.zone = 'battlefield';
    targetP.statuses.paralyzed = 1;
    targetP.statuses.silenced = 1;
    sPoison.players.player.battlefield.push(pCaster);
    sPoison.players.enemy.battlefield.push(targetP);
    sPoison.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 2));
    sPoison.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 2));

    const afterPoisonCast = stepTurn(sPoison);
    expect(afterPoisonCast.players.enemy.battlefield[0].poisonSourceId).toBe(pCaster.instanceId);
    const dmgBeforePoisonTick = afterPoisonCast.stats?.[pCaster.instanceId]?.damageDealt ?? 0;

    // Advance Burn tick (even if caster already died / moved to cemetery!)
    const deadCaster = burnState!.players.player.battlefield.splice(0, 1)[0];
    deadCaster.zone = 'cemetery';
    burnState!.players.player.cemetery.push(deadCaster);
    const afterBurnTick = stepTurn(burnState!);
    expect(getBattleSummary(afterBurnTick).playerCards.find((c) => c.instanceId === burnCasterId)?.damageDealt).toBe(
      dmgBeforeBurnTick + 60
    );

    // Silence and paralyze poison caster so poison expires cleanly after 2nd tick without a normal attack
    afterPoisonCast.players.player.battlefield[0].statuses.silenced = 2;
    afterPoisonCast.players.player.battlefield[0].statuses.paralyzed = 2;
    const afterPoisonTick1 = stepTurn(afterPoisonCast);
    expect(
      getBattleSummary(afterPoisonTick1).playerCards.find((c) => c.instanceId === pCaster.instanceId)
        ?.damageDealt
    ).toBe(dmgBeforePoisonTick + 40);
    const afterPoisonPlayerTurn = stepTurn(afterPoisonTick1);
    const afterPoisonTick2 = stepTurn(afterPoisonPlayerTurn);
    expect(
      getBattleSummary(afterPoisonTick2).playerCards.find((c) => c.instanceId === pCaster.instanceId)
        ?.damageDealt
    ).toBe(dmgBeforePoisonTick + 80);
    expect(afterPoisonTick2.players.enemy.battlefield[0].statuses.poison).toBeUndefined();
    expect(afterPoisonTick2.players.enemy.battlefield[0].poisonSourceId).toBeUndefined();
  });

  it('runBattleToEnd respects initialDeploymentOrder on the next turn and matches manual stepping', () => {
    const s = makeManualState({ rngState: 777 });
    const cardA = createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 0);
    const cardB = createBattleUnit('player', { cardId: 'e1_goblin', level: 0 }, 1);
    cardA.zone = 'hand';
    cardA.currentCD = 1; // deploys next turn
    cardB.zone = 'hand';
    cardB.currentCD = 1; // deploys next turn
    s.players.player.hand.push(cardA, cardB);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'f1_scout', level: 0 }, 2));

    const enemyCard = createBattleUnit('enemy', { cardId: 'k1_page', level: 0 }, 0);
    enemyCard.zone = 'battlefield';
    s.players.enemy.battlefield.push(enemyCard);
    s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

    // Reversed manual order: [cardB, cardA] instead of default [cardA, cardB]
    const manualOrder = [cardB.instanceId, cardA.instanceId];

    // Step turn 1 with manual order, then auto-step to end
    let stepped = stepTurn(s, manualOrder);
    expect(stepped.players.player.battlefield[0].instanceId).toBe(cardB.instanceId);
    expect(stepped.players.player.battlefield[1].instanceId).toBe(cardA.instanceId);
    let guard = 0;
    while (!stepped.winner && guard < 300) {
      stepped = stepTurn(stepped);
      guard += 1;
    }

    // Run Skip to Result with initialDeploymentOrder
    const skippedWithOrder = runBattleToEnd(s, 300, manualOrder);
    expect(skippedWithOrder).toEqual(stepped);

    // Confirm the deploy order actually mattered (log differs from default [cardA, cardB] order)
    const skippedDefault = runBattleToEnd(s, 300);
    expect(skippedWithOrder.log).not.toEqual(skippedDefault.log);
  });
});

describe('Bugfix Regressions — Duplicate Upgrade Deck Safety & Backstab Shield Interaction', () => {
  it('upgradeCardWithDuplicate swaps target into the War Deck instead of leaving the deck empty', () => {
    useGameStore.getState().resetSave();
    useGameStore.setState((s) => ({
      hero: {
        ...s.hero,
        ownedCards: [
          { instanceId: 'c_target', definitionId: 'k1_squire', level: 2 },
          { instanceId: 'c_fodder', definitionId: 'k1_squire', level: 0 },
        ],
        // Only the fodder duplicate is currently equipped
        deckInstanceIds: ['c_fodder'],
      },
    }));

    const res = useGameStore.getState().upgradeCardWithDuplicate('c_target', 'c_fodder');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState().hero;
    expect(after.ownedCards).toHaveLength(1);
    expect(after.ownedCards[0].instanceId).toBe('c_target');
    expect(after.ownedCards[0].level).toBe(3);
    // War Deck stays non-empty and now equips the upgraded target copy
    expect(after.deckInstanceIds).toEqual(['c_target']);
  });

  it('upgradeCardWithDuplicate removes fodder cleanly when both copies are in the War Deck', () => {
    useGameStore.getState().resetSave();
    useGameStore.setState((s) => ({
      hero: {
        ...s.hero,
        ownedCards: [
          { instanceId: 'c_target', definitionId: 'k1_squire', level: 1 },
          { instanceId: 'c_fodder', definitionId: 'k1_squire', level: 0 },
        ],
        deckInstanceIds: ['c_target', 'c_fodder'],
      },
    }));

    const res = useGameStore.getState().upgradeCardWithDuplicate('c_target', 'c_fodder');
    expect(res.ok).toBe(true);
    expect(useGameStore.getState().hero.deckInstanceIds).toEqual(['c_target']);
  });

  it('absorbs Backstab PURE bonus damage with shield per GAME_SPEC', () => {
    const backstabCard = CARDS.find((c) => c.skills[0].skillId === 'backstab')!;
    const bsValue = backstabCard.skills[0].value;
    const s = makeManualState();
    const attacker = createBattleUnit('player', { cardId: backstabCard.id, level: 0 }, 0);
    attacker.zone = 'battlefield';
    const defender = createBattleUnit('enemy', { cardId: 'e4_behemoth', level: 0 }, 0);
    defender.zone = 'battlefield';
    // Give defender a large shield exceeding physical ATK + Backstab bonus
    const startingShield = attacker.currentAtk + bsValue + 100;
    defender.shield = startingShield;

    s.players.player.battlefield.push(attacker);
    s.players.enemy.battlefield.push(defender);
    s.players.player.deck.push(createBattleUnit('player', { cardId: 'k1_squire', level: 0 }, 1));
    s.players.enemy.deck.push(createBattleUnit('enemy', { cardId: 'k1_squire', level: 0 }, 1));

    const next = stepTurn(s);
    const updatedDef = next.players.enemy.battlefield[0];
    expect(updatedDef.currentHp).toBe(updatedDef.maxHp);
    expect(updatedDef.shield).toBe(100);
  });
});




