import { describe, expect, it } from 'vitest';
import { getCard } from '../data';
import {
  createPvpBattle,
  createSafeTimeoutAction,
  PVP_ARENA_SLOTS,
  PVP_SECOND_PLAYER_HP_BONUS,
  PVP_WAIT_ZONE_CAP,
  stepPvpTurn,
  stepPvpTurnDetailed,
  type PvpPlayerConfig,
  type PvpTurnAction,
} from '../engine/pvpEngine';
import { buildAiBlitzLoadout, chooseAiPvpTurnAction } from '../engine/pvpAi';
import { useGameStore } from '../store/useGameStore';
import {
  buildPvpPlayerConfigFromBlitz,
  PVP_BLITZ_STARTING_GOLD,
  PVP_DEFAULT_CAMPAIGN_TOKENS,
  usePvpBlitzStore,
} from '../store/usePvpBlitzStore';
import {
  normalizeRoomCode,
  isValidRoomCode,
  PVP_TOKEN_OPTIONS,
  PVP_STARTING_GOLD_OPTIONS,
} from '../utils/pvpTransport';

function sampleConfig(name: string, powerups: string[] = []): PvpPlayerConfig {
  return {
    name,
    level: 4,
    maxHp: 1480,
    deck: [
      { instanceId: `${name}_1`, cardId: 'k1_squire', level: 2 },
      { instanceId: `${name}_2`, cardId: 'f1_scout', level: 2 },
      { instanceId: `${name}_3`, cardId: 'e1_goblin', level: 2 },
      { instanceId: `${name}_4`, cardId: 'a1_sprite', level: 2 },
      { instanceId: `${name}_5`, cardId: 'k2_cleric', level: 2 },
      { instanceId: `${name}_6`, cardId: 'a2_falconer', level: 2 },
      { instanceId: `${name}_7`, cardId: 'e2_golem', level: 2 },
    ],
    powerups,
  };
}

describe('Friend PvP (P2P) — Blitz Store Isolation & Token Budget', () => {
  it('keeps usePvpBlitzStore 100% isolated from the permanent Solo useGameStore save', () => {
    useGameStore.getState().resetSave();
    useGameStore.getState().setHeroName('Solo Warden');
    const soloBefore = JSON.stringify({
      hero: useGameStore.getState().hero,
      clearedStages: useGameStore.getState().clearedStages,
      thiefWinsWithoutSpawn: useGameStore.getState().thiefWinsWithoutSpawn,
      thiefWinsWithout4Plus: useGameStore.getState().thiefWinsWithout4Plus,
    });

    // Run full Blitz prep mutations with defaults (1,000 Gold, 20 Tokens)
    usePvpBlitzStore.getState().initBlitzSession({ heroName: 'Blitz Duelist' });
    expect(usePvpBlitzStore.getState().hero.gold).toBe(PVP_BLITZ_STARTING_GOLD);
    expect(usePvpBlitzStore.getState().hero.gold).toBe(1000);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(PVP_DEFAULT_CAMPAIGN_TOKENS);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(20);

    usePvpBlitzStore.getState().summonPack('standard');
    usePvpBlitzStore.getState().claimBattleVictory(1, 150, 150, 42);
    usePvpBlitzStore.getState().upgradeCardWithGold('card_1');
    usePvpBlitzStore.getState().buyPowerup('chronos_spark');
    const lockedCfg = buildPvpPlayerConfigFromBlitz();
    expect(lockedCfg.name).toBe('Blitz Duelist');
    expect(lockedCfg.powerups).toEqual(['chronos_spark']);

    // Solo save must be bit-for-bit untouched
    const soloAfter = JSON.stringify({
      hero: useGameStore.getState().hero,
      clearedStages: useGameStore.getState().clearedStages,
      thiefWinsWithoutSpawn: useGameStore.getState().thiefWinsWithoutSpawn,
      thiefWinsWithout4Plus: useGameStore.getState().thiefWinsWithout4Plus,
    });
    expect(soloAfter).toBe(soloBefore);
  });

  it('supports Host-selectable Campaign Token (10–100) and Starting Gold (0–5,000) dropdown presets', () => {
    expect([...PVP_TOKEN_OPTIONS]).toEqual([10, 20, 30, 40, 50, 100]);
    expect([...PVP_STARTING_GOLD_OPTIONS]).toEqual([0, 1000, 2000, 3000, 4000, 5000]);

    usePvpBlitzStore.getState().initBlitzSession({
      heroName: 'Zero Gold Speedrunner',
      campaignTokens: 100,
      startingGold: 0,
    });
    expect(usePvpBlitzStore.getState().hero.gold).toBe(0);
    expect(usePvpBlitzStore.getState().campaignTokensMax).toBe(100);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(100);

    usePvpBlitzStore.getState().initBlitzSession({
      heroName: 'High Roller',
      campaignTokens: 50,
      startingGold: 5000,
    });
    expect(usePvpBlitzStore.getState().hero.gold).toBe(5000);
    expect(usePvpBlitzStore.getState().campaignTokensMax).toBe(50);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(50);
  });

  it('enforces the configured Campaign Battle Token budget and charges 0 tokens for Thief Hunts', () => {
    usePvpBlitzStore.getState().initBlitzSession({
      heroName: 'Token Tester',
      campaignTokens: 10,
      startingGold: 1000,
    });

    // Spend all 10 tokens
    for (let i = 0; i < 10; i++) {
      expect(usePvpBlitzStore.getState().spendCampaignToken()).toBe(true);
    }
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(0);
    // 11th Campaign battle launch must be rejected
    expect(usePvpBlitzStore.getState().spendCampaignToken()).toBe(false);

    // Thief Hunts cost 0 tokens and still work with 0 tokens left
    const stake = usePvpBlitzStore.getState().startThiefChase();
    expect(stake).toBe(200);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(0);
    const thiefWin = usePvpBlitzStore.getState().claimThiefVictory('rookie', stake, 99);
    expect(thiefWin.goldReturned).toBe(200);
    expect(usePvpBlitzStore.getState().campaignTokensRemaining).toBe(0);
  });

  it('enforces the 3-Powerup cap and Gold buy/refund math in Stage 2 Lock-In', () => {
    usePvpBlitzStore.getState().initBlitzSession({
      heroName: 'Armory Tester',
      startingGold: 1000,
    });
    // Starts with 1,000G
    expect(usePvpBlitzStore.getState().buyPowerup('chronos_spark').ok).toBe(true); // -150 -> 850
    expect(usePvpBlitzStore.getState().buyPowerup('iron_ward').ok).toBe(true); // -200 -> 650
    expect(usePvpBlitzStore.getState().buyPowerup('tactical_overdrive').ok).toBe(true); // -250 -> 400
    expect(usePvpBlitzStore.getState().hero.gold).toBe(400);

    // 4th powerup rejected by 3-powerup cap even though 400G >= 200G
    const fourth = usePvpBlitzStore.getState().buyPowerup('wardens_mend');
    expect(fourth.ok).toBe(false);

    // Refund restores exact gold and allows swapping
    expect(usePvpBlitzStore.getState().refundPowerup(1).ok).toBe(true); // +200 -> 600
    expect(usePvpBlitzStore.getState().hero.gold).toBe(600);
    expect(usePvpBlitzStore.getState().buyPowerup('wardens_mend').ok).toBe(true); // -200 -> 400
    expect(usePvpBlitzStore.getState().purchasedPowerups).toEqual([
      'chronos_spark',
      'tactical_overdrive',
      'wardens_mend',
    ]);
  });

  it('normalizes and validates room codes cleanly', () => {
    expect(normalizeRoomCode('4829')).toBe('LIN-4829');
    expect(normalizeRoomCode(' lin-4829 ')).toBe('LIN-4829');
    expect(isValidRoomCode('LIN-4829')).toBe(true);
    expect(isValidRoomCode('BAD')).toBe(false);
  });
});

describe('Friend PvP (P2P) — 3-Zone Manual PvP Engine Rules', () => {
  it('applies coin flip, +150 HP compensation to Player 2, and initial 2 Wait + 1 Cooling setup', () => {
    const host = sampleConfig('Host');
    const guest = sampleConfig('Guest');
    const state = createPvpBattle(12345, host, guest);

    const first = state.firstPlayer;
    const second = first === 'player' ? 'enemy' : 'player';

    expect(state.activePlayer).toBe(first);
    expect(state.players[first].maxHp).toBe(1480);
    expect(state.players[second].maxHp).toBe(1480 + PVP_SECOND_PLAYER_HP_BONUS);
    expect(state.players[second].currentHp).toBe(1480 + PVP_SECOND_PLAYER_HP_BONUS);

    for (const side of ['player', 'enemy'] as const) {
      const ps = state.players[side];
      expect(ps.hand).toHaveLength(2);
      expect(ps.hand.every((c) => c.currentCD === 0 && c.zone === 'hand')).toBe(true);
      expect(ps.deck).toHaveLength(1);
      expect(ps.deck[0].currentCD).toBe(getCard(ps.deck[0].definitionId).waitTime);
      expect(ps.reserveDeck).toHaveLength(host.deck.length - 3);
      expect(ps.battlefield).toHaveLength(PVP_ARENA_SLOTS);
      expect(ps.battlefield.every((s) => s === null)).toBe(true);
    }
  });

  it('never auto-deploys from Wait Zone and pauses CD=0 cards in Zone 1 when Wait Zone is 5/5 full', () => {
    const host = sampleConfig('Host');
    const guest = sampleConfig('Guest');
    let state = createPvpBattle(77, host, guest);

    // Pass several turns without deploying anything
    for (let i = 0; i < 10; i++) {
      state = stepPvpTurn(state, createSafeTimeoutAction(state));
    }

    // Battlefield must remain 100% empty (zero auto-deploy)
    expect(state.players.player.battlefield.every((s) => s === null)).toBe(true);
    expect(state.players.enemy.battlefield.every((s) => s === null)).toBe(true);

    // Wait Zone capped strictly at 5; extra ready cards wait at CD === 0 in Zone 1 (deck)
    for (const side of ['player', 'enemy'] as const) {
      expect(state.players[side].hand.length).toBeLessThanOrEqual(PVP_WAIT_ZONE_CAP);
      if (state.players[side].hand.length === PVP_WAIT_ZONE_CAP) {
        const waitingReadyInZone1 = state.players[side].deck.filter((u) => u.currentCD === 0);
        expect(waitingReadyInZone1.length).toBeGreaterThanOrEqual(1);
      }
    }

    // Once active player deploys 1 card from a 5/5 Wait Zone, a ready CD=0 card promotes into Wait Zone
    const activeSide = state.activePlayer;
    if (state.players[activeSide].hand.length === PVP_WAIT_ZONE_CAP) {
      const cardToDeploy = state.players[activeSide].hand[0];
      const next = stepPvpTurn(state, {
        actor: activeSide,
        deployments: [{ instanceId: cardToDeploy.instanceId, slotIndex: 2 }],
      });
      expect(next.players[activeSide].battlefield[2]?.instanceId).toBe(cardToDeploy.instanceId);
      expect(next.players[activeSide].hand.length).toBe(PVP_WAIT_ZONE_CAP);
    }
  });

  it('preserves fixed positional Arena slots with no leftward compaction on death and sparse adjacency', () => {
    const host: PvpPlayerConfig = {
      name: 'Host',
      level: 5,
      maxHp: 2000,
      deck: [
        { instanceId: 'h_squire', cardId: 'k1_squire', level: 0 },
        { instanceId: 'h_goblin', cardId: 'e1_goblin', level: 0 },
        { instanceId: 'h_scout', cardId: 'f1_scout', level: 0 },
        { instanceId: 'h_sprite', cardId: 'a1_sprite', level: 0 },
      ],
      powerups: [],
    };
    const guest: PvpPlayerConfig = {
      name: 'Guest',
      level: 5,
      maxHp: 2000,
      deck: [
        { instanceId: 'g_titan', cardId: 'e5_titan', level: 10 },
        { instanceId: 'g_sovereign', cardId: 'k5_sovereign', level: 10 },
        { instanceId: 'g_leviathan', cardId: 'a5_leviathan', level: 10 },
        { instanceId: 'g_empress', cardId: 'f5_empress', level: 10 },
      ],
      powerups: [],
    };

    // Find a seed where 'player' (Host) goes first
    let seed = 1;
    let state = createPvpBattle(seed, host, guest);
    while (state.firstPlayer !== 'player') {
      seed += 1;
      state = createPvpBattle(seed, host, guest);
    }

    // Turn 1 (Host): deploy into Slot 0
    const hostCard0 = state.players.player.hand[0];
    state = stepPvpTurn(state, {
      actor: 'player',
      deployments: [{ instanceId: hostCard0.instanceId, slotIndex: 0 }],
    });
    expect(state.players.player.battlefield[0]?.instanceId).toBe(hostCard0.instanceId);

    // Turn 2 (Guest): pass so Host can place a second card in Slot 3
    state = stepPvpTurn(state, { actor: 'enemy', deployments: [] });

    // Turn 3 (Host): deploy into Slot 3 (index 3)
    const hostCard3 = state.players.player.hand[0];
    state = stepPvpTurn(state, {
      actor: 'player',
      deployments: [{ instanceId: hostCard3.instanceId, slotIndex: 3 }],
    });
    expect(state.players.player.battlefield[0]?.instanceId).toBe(hostCard0.instanceId);
    expect(state.players.player.battlefield[1]).toBeNull();
    expect(state.players.player.battlefield[2]).toBeNull();
    expect(state.players.player.battlefield[3]?.instanceId).toBe(hostCard3.instanceId);

    // Turn 4 (Guest): deploy a Lv 10 5★ powerhouse into Slot 0 to kill Host's Slot 0 unit
    const guestKiller = state.players.enemy.hand[0];
    state = stepPvpTurn(state, {
      actor: 'enemy',
      deployments: [{ instanceId: guestKiller.instanceId, slotIndex: 0 }],
    });

    // Host Slot 0 is now null (dead), and Host Slot 3 MUST remain at index 3 (zero compaction!)
    expect(state.players.player.battlefield[0]).toBeNull();
    expect(state.players.player.battlefield[3]?.instanceId).toBe(hostCard3.instanceId);
  });

  it('routes cd_haste and cd_delay Quick Strike skills to Zone 1 (deck) cooling cards', () => {
    // a3_cloudlancer has cd_haste; a3_galeweaver has cd_delay (both unlocked by Lv 10)
    const host: PvpPlayerConfig = {
      name: 'Host',
      level: 5,
      maxHp: 2000,
      deck: [
        { instanceId: 'h_wind', cardId: 'a3_cloudlancer', level: 10 },
        { instanceId: 'h_chrono', cardId: 'a3_galeweaver', level: 10 },
        { instanceId: 'h_titan', cardId: 'e5_titan', level: 0 },
        { instanceId: 'h_behemoth', cardId: 'e4_behemoth', level: 0 },
      ],
      powerups: [],
    };
    const guest = sampleConfig('Guest');

    let seed = 1;
    let state = createPvpBattle(seed, host, guest);
    while (state.firstPlayer !== 'player') {
      seed += 1;
      state = createPvpBattle(seed, host, guest);
    }

    const allHostCards = [
      ...state.players.player.hand,
      ...state.players.player.deck,
      ...state.players.player.reserveDeck,
    ];
    const windCard = allHostCards.find((u) => u.definitionId === 'a3_cloudlancer')!;
    const chronoCard = allHostCards.find((u) => u.definitionId === 'a3_galeweaver')!;
    const slowCard = allHostCards.find((u) => u.definitionId === 'e5_titan')!;

    slowCard.zone = 'deck';
    slowCard.currentCD = 6;
    windCard.zone = 'hand';
    windCard.currentCD = 0;
    chronoCard.zone = 'hand';
    chronoCard.currentCD = 0;
    state.players.player.hand = [windCard, chronoCard];
    state.players.player.deck = [slowCard];
    state.players.player.reserveDeck = [];

    // Deploy a3_cloudlancer (cd_haste): slowCard in Zone 1 drops by cd_haste value + 1 turn tick
    const hasteVal = getCard('a3_cloudlancer').skills.find((s) => s.skillId === 'cd_haste')!.value;
    const s1 = stepPvpTurn(state, {
      actor: 'player',
      deployments: [{ instanceId: windCard.instanceId, slotIndex: 1 }],
    });
    const slowAfterHaste = s1.players.player.deck.find((u) => u.instanceId === slowCard.instanceId)!;
    expect(slowAfterHaste.currentCD).toBe(Math.max(0, 6 - hasteVal - 1));

    // Pass enemy turn, then deploy a3_galeweaver (cd_delay) targeting enemy Zone 1
    const s2 = stepPvpTurn(s1, { actor: 'enemy', deployments: [] });
    expect(s2.players.enemy.deck.length).toBeGreaterThan(0);
    const s3 = stepPvpTurn(s2, {
      actor: 'player',
      deployments: [{ instanceId: chronoCard.instanceId, slotIndex: 2 }],
    });
    expect(s3.log.some((l) => l.message.includes('Time Shackles'))).toBe(true);
  });

  it('supports all 4 Tactical Powerups (Chronos Spark, Iron Ward, Tactical Overdrive, Warden’s Mend)', () => {
    const host = sampleConfig('Host', [
      'tactical_overdrive',
      'iron_ward',
      'chronos_spark',
    ]);
    const guest = sampleConfig('Guest', ['wardens_mend']);

    let seed = 1;
    let state = createPvpBattle(seed, host, guest);
    while (state.firstPlayer !== 'player') {
      seed += 1;
      state = createPvpBattle(seed, host, guest);
    }

    // 1. Tactical Overdrive allows deploying 2 cards in Turn 1 into Slots 1 and 4
    const overdrivePw = state.players.player.powerups.find(
      (p) => p.powerupId === 'tactical_overdrive'
    )!;
    const [c1, c2] = state.players.player.hand;
    state = stepPvpTurn(state, {
      actor: 'player',
      powerupUse: { powerupInstanceId: overdrivePw.instanceId },
      deployments: [
        { instanceId: c1.instanceId, slotIndex: 1 },
        { instanceId: c2.instanceId, slotIndex: 4 },
      ],
    });
    expect(state.players.player.battlefield[1]?.instanceId).toBe(c1.instanceId);
    expect(state.players.player.battlefield[4]?.instanceId).toBe(c2.instanceId);
    expect(
      state.players.player.powerups.find((p) => p.instanceId === overdrivePw.instanceId)?.used
    ).toBe(true);

    // 2. Guest took hero damage from Host's 2 units; uses Warden's Mend (+400 HP capped at maxHp)
    const guestHpBeforeMend = state.players.enemy.currentHp;
    expect(guestHpBeforeMend).toBeLessThan(state.players.enemy.maxHp);
    const mendPw = state.players.enemy.powerups.find((p) => p.powerupId === 'wardens_mend')!;
    const mendRes = stepPvpTurnDetailed(state, {
      actor: 'enemy',
      powerupUse: { powerupInstanceId: mendPw.instanceId },
      deployments: [],
    });
    state = mendRes.state;
    expect(state.players.enemy.currentHp).toBe(
      Math.min(state.players.enemy.maxHp, guestHpBeforeMend + 400)
    );
    expect(mendRes.events.some((e) => e.type === 'hero_heal')).toBe(true);

    // 3. Host uses Iron Ward (+220 shield) on living ally in Slot 1
    const wardPw = state.players.player.powerups.find((p) => p.powerupId === 'iron_ward')!;
    const allySlot1 = state.players.player.battlefield[1]!;
    const shieldBefore = allySlot1.shield;
    state = stepPvpTurn(state, {
      actor: 'player',
      powerupUse: { powerupInstanceId: wardPw.instanceId, targetInstanceId: allySlot1.instanceId },
      deployments: [],
    });
    expect(state.players.player.battlefield[1]!.shield).toBe(shieldBefore + 220);

    // Pass Guest turn
    state = stepPvpTurn(state, { actor: 'enemy', deployments: [] });

    // 4. Host uses Chronos Spark (-2 CD) on a cooling card in Zone 1
    const sparkPw = state.players.player.powerups.find((p) => p.powerupId === 'chronos_spark')!;
    // Ensure a cooling card with CD >= 3 exists in Zone 1 to verify exact -2 CD delta
    if (state.players.player.deck.length > 0) {
      state.players.player.deck[0].currentCD = 4;
      const targetId = state.players.player.deck[0].instanceId;
      state = stepPvpTurn(state, {
        actor: 'player',
        powerupUse: { powerupInstanceId: sparkPw.instanceId, targetInstanceId: targetId },
        deployments: [],
      });
      // 4 - 2 (Chronos Spark) - 1 (turn tick) = 1
      const after = state.players.player.deck.find((u) => u.instanceId === targetId)!;
      expect(after.currentCD).toBe(1);
    }
  });

  it('produces bit-for-bit identical PvpBattleState, winner, and log across two independent engine instances', () => {
    const matchSeed = 987654321;
    const hostCfg = buildAiBlitzLoadout(matchSeed + 1, 6);
    hostCfg.name = 'Host Peer';
    const guestCfg = buildAiBlitzLoadout(matchSeed + 2, 6);
    guestCfg.name = 'Guest Peer';

    let peerA = createPvpBattle(matchSeed, hostCfg, guestCfg);
    let peerB = createPvpBattle(matchSeed, hostCfg, guestCfg);

    const recordedActions: PvpTurnAction[] = [];
    let guard = 0;
    while (peerA.winner === null && guard < 120) {
      const action = chooseAiPvpTurnAction(peerA);
      recordedActions.push(action);
      peerA = stepPvpTurn(peerA, action);
      peerB = stepPvpTurn(peerB, action);
      guard += 1;
    }

    expect(recordedActions.length).toBeGreaterThan(2);
    expect(peerA.winner).not.toBeNull();
    expect(peerA.winner).toBe(peerB.winner);
    expect(peerA.turn).toBe(peerB.turn);
    expect(peerA.rngState).toBe(peerB.rngState);
    expect(peerA.log).toEqual(peerB.log);
    expect(peerA).toEqual(peerB);
  });
});
