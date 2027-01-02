import { describe, expect, it } from 'vitest';
import { getCard } from '../data';
import {
  createPvpBattle,
  createSafeTimeoutAction,
  hashPvpBattleState,
  PVP_ARENA_SLOTS,
  PVP_WAIT_ZONE_CAP,
  stepPvpTurn,
  stepPvpTurnDetailed,
  validatePvpLoadout,
  type PvpPlayerConfig,
  type PvpTurnAction,
} from '../engine/pvpEngine';
import {
  createPvpDisconnectState,
  PVP_DISCONNECT_TIMEOUT_SECONDS,
  PvpTurnSyncController,
  updatePvpDisconnectState,
} from '../engine/pvpSync';
import { buildAiBlitzLoadout, chooseAiPvpTurnAction } from '../engine/pvpAi';
import { DEFAULT_FREE_DUEL_RULES } from '../engine/freeDuel';
import { useGameStore } from '../store/useGameStore';
import {
  buildPvpPlayerConfigFromBlitz,
  PVP_BLITZ_STARTING_GOLD,
  PVP_DEFAULT_CAMPAIGN_TOKENS,
  usePvpBlitzStore,
} from '../store/usePvpBlitzStore';
import {
  buildPvpInviteUrl,
  checkPvpVersionCompatibility,
  extractPvpCodeFromUrl,
  generateRoomCode,
  isValidPvpMessage,
  isValidRoomCode,
  normalizeRoomCode,
  PVP_GAME_VERSION,
  PVP_PUBLISHED_APP_URL,
  PVP_ROOM_CODE_LENGTH,
  PVP_STARTING_GOLD_OPTIONS,
  PVP_TOKEN_OPTIONS,
  PvpPeerLockGate,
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

  it('generates, normalizes, and validates 6-character room codes cleanly', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(PVP_ROOM_CODE_LENGTH);
      expect(isValidRoomCode(code)).toBe(true);
    }
    expect(normalizeRoomCode(' a7k-9p2 ')).toBe('A7K9P2');
    expect(isValidRoomCode('A7K9P2')).toBe(true);
    expect(isValidRoomCode('4829')).toBe(false);
    expect(isValidRoomCode('LIN-4829')).toBe(false);
    expect(isValidRoomCode('ABC12')).toBe(false);
    expect(isValidRoomCode('ABC1234')).toBe(false);
  });

  it('builds resilient invite links (?pvp + #pvp) on the published app URL and extracts room codes', () => {
    const defaultInvite = buildPvpInviteUrl('a7k-9p2');
    expect(defaultInvite).toBe(`${PVP_PUBLISHED_APP_URL}/?pvp=A7K9P2#pvp=A7K9P2`);
    expect(extractPvpCodeFromUrl(defaultInvite)).toBe('A7K9P2');

    const inviteUrl = buildPvpInviteUrl('a7k-9p2', 'https://example.com/lineria?mode=web');
    expect(inviteUrl).toContain('mode=web');
    expect(inviteUrl).toContain('pvp=A7K9P2');
    expect(inviteUrl).toContain('#pvp=A7K9P2');
    expect(extractPvpCodeFromUrl(inviteUrl)).toBe('A7K9P2');

    // Query-only URL
    expect(extractPvpCodeFromUrl('https://example.com/play?pvp=A7K9P2')).toBe('A7K9P2');
    // Hash-only URL (survives redirects that strip query parameters)
    expect(extractPvpCodeFromUrl('https://example.com/play#pvp=A7K9P2')).toBe('A7K9P2');
    expect(extractPvpCodeFromUrl('https://example.com/play#?pvp=a7k9p2')).toBe('A7K9P2');
    expect(extractPvpCodeFromUrl('https://example.com/play#tab=1&pvp=a7k-9p2')).toBe('A7K9P2');
    // Bare room code or query fragment
    expect(extractPvpCodeFromUrl('a7k9p2')).toBe('A7K9P2');
    expect(extractPvpCodeFromUrl('?pvp=A7K9P2')).toBe('A7K9P2');

    // Rejects invalid URLs and invalid room code lengths
    expect(extractPvpCodeFromUrl('https://example.com/play')).toBeNull();
    expect(extractPvpCodeFromUrl('https://example.com/play?pvp=1234')).toBeNull();
    expect(extractPvpCodeFromUrl('not-a-valid-code')).toBeNull();
  });

  it('updates P2P duel name in Blitz store without modifying Solo Campaign hero name', () => {
    useGameStore.getState().resetSave();
    useGameStore.getState().setHeroName('Permanent Solo Warden');

    usePvpBlitzStore.getState().initBlitzSession({ heroName: 'Initial Duelist' });
    expect(buildPvpPlayerConfigFromBlitz().name).toBe('Initial Duelist');

    usePvpBlitzStore.getState().setHeroName('Renamed Arena Rival');
    expect(usePvpBlitzStore.getState().hero.name).toBe('Renamed Arena Rival');
    expect(buildPvpPlayerConfigFromBlitz().name).toBe('Renamed Arena Rival');

    // Solo Campaign hero name must remain completely untouched
    expect(useGameStore.getState().hero.name).toBe('Permanent Solo Warden');
  });
});

describe('Friend PvP (P2P) — 3-Zone Manual PvP Engine Rules', () => {
  it('applies coin flip without any +150 HP bonus and sets up 2 Wait + 1 Cooling cards', () => {
    const host = sampleConfig('Host');
    const guest = sampleConfig('Guest');
    const state = createPvpBattle(12345, host, guest);

    const first = state.firstPlayer;
    const second = first === 'player' ? 'enemy' : 'player';

    expect(state.activePlayer).toBe(first);
    expect(state.players[first].maxHp).toBe(1480);
    expect(state.players[first].currentHp).toBe(1480);
    expect(state.players[second].maxHp).toBe(1480);
    expect(state.players[second].currentHp).toBe(1480);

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
    expect(hashPvpBattleState(peerA)).toBe(hashPvpBattleState(peerB));
  });
});

describe('Friend PvP (P2P) — Reliability, Validation & Security Protocol', () => {
  it('ends the duel after 60 seconds of continuous rival disconnect and resets on earlier reconnect', () => {
    let ds = createPvpDisconnectState();
    expect(ds.timedOut).toBe(false);
    expect(ds.remainingSeconds).toBe(PVP_DISCONNECT_TIMEOUT_SECONDS);

    // Rival drops at t = 10_000ms
    ds = updatePvpDisconnectState(ds, false, 10_000);
    expect(ds.disconnectedSinceMs).toBe(10_000);
    expect(ds.timedOut).toBe(false);

    // 45 seconds later — still waiting
    ds = updatePvpDisconnectState(ds, false, 55_000);
    expect(ds.timedOut).toBe(false);
    expect(ds.remainingSeconds).toBe(15);

    // Rival reconnects at 46s — timer resets cleanly
    ds = updatePvpDisconnectState(ds, true, 56_000);
    expect(ds.disconnectedSinceMs).toBeNull();
    expect(ds.timedOut).toBe(false);
    expect(ds.remainingSeconds).toBe(60);

    // Rival drops again at 100_000ms
    ds = updatePvpDisconnectState(ds, false, 100_000);
    ds = updatePvpDisconnectState(ds, false, 159_000);
    expect(ds.timedOut).toBe(false);
    expect(ds.remainingSeconds).toBe(1);

    // At 60 seconds (160_000ms), duel ends for Claim win / Leave
    ds = updatePvpDisconnectState(ds, false, 160_000);
    expect(ds.timedOut).toBe(true);
    expect(ds.remainingSeconds).toBe(0);

    // Once timed out, stays ended even if peer later reconnects
    ds = updatePvpDisconnectState(ds, true, 165_000);
    expect(ds.timedOut).toBe(true);
  });

  it('numbers turns, resends until ACKed, ignores repeats, and halts on state hash mismatch', () => {
    const matchSeed = 424242;
    const hostCfg = buildAiBlitzLoadout(11, 5);
    hostCfg.name = 'Host';
    const guestCfg = buildAiBlitzLoadout(22, 5);
    guestCfg.name = 'Guest';

    let hostState = createPvpBattle(matchSeed, hostCfg, guestCfg);
    let guestState = createPvpBattle(matchSeed, hostCfg, guestCfg);
    const hostSync = new PvpTurnSyncController();
    const guestSync = new PvpTurnSyncController();

    // Turn 1: active side acts and sends numbered packet seq = 1
    const firstIsHost = hostState.activePlayer === 'player';
    const senderSync = firstIsHost ? hostSync : guestSync;
    const receiverSync = firstIsHost ? guestSync : hostSync;

    const action1 = chooseAiPvpTurnAction(hostState);
    if (firstIsHost) {
      hostState = stepPvpTurn(hostState, action1);
    } else {
      guestState = stepPvpTurn(guestState, action1);
    }
    const senderHash1 = hashPvpBattleState(firstIsHost ? hostState : guestState);

    const packet1 = senderSync.recordLocalTurn(1, action1, senderHash1);
    expect(packet1).not.toBeNull();
    expect(packet1!.seq).toBe(1);
    // Unacknowledged packet remains queued for resend
    expect(senderSync.getPendingResends()).toHaveLength(1);
    expect(senderSync.isAcknowledged(1)).toBe(false);

    // Receiver applies seq = 1 once
    let applyCount = 0;
    const recv1 = receiverSync.receiveTurnAction(packet1!, (action) => {
      applyCount += 1;
      if (firstIsHost) {
        guestState = stepPvpTurn(guestState, action);
        return hashPvpBattleState(guestState);
      } else {
        hostState = stepPvpTurn(hostState, action);
        return hashPvpBattleState(hostState);
      }
    });
    expect(recv1.status).toBe('applied');
    expect(applyCount).toBe(1);

    // Duplicate delivery of seq = 1 must be ignored (never re-applied) and re-ACKed
    const dup1 = receiverSync.receiveTurnAction(packet1!, () => {
      applyCount += 1;
      return 'should_not_run';
    });
    expect(dup1.status).toBe('duplicate');
    expect(applyCount).toBe(1);
    if (dup1.status === 'duplicate') {
      expect(dup1.ack.seq).toBe(1);
      expect(dup1.ack.stateHash).toBe(senderHash1);
      // Sender receives ACK -> stops resending seq = 1
      const ackRes = senderSync.receiveTurnAck(dup1.ack);
      expect(ackRes.status).toBe('acked');
    }
    expect(senderSync.getPendingResends()).toHaveLength(0);
    expect(senderSync.isAcknowledged(1)).toBe(true);

    // Turn 2: inject state divergence on receiver -> mismatch stops the match!
    const action2 = chooseAiPvpTurnAction(hostState);
    if (firstIsHost) {
      guestState = stepPvpTurn(guestState, action2);
    } else {
      hostState = stepPvpTurn(hostState, action2);
    }
    const turn2SenderHash = hashPvpBattleState(firstIsHost ? guestState : hostState);
    const packet2 = receiverSync.recordLocalTurn(2, action2, turn2SenderHash)!;
    expect(packet2.seq).toBe(2);

    // Corrupt the other peer's state before applying Turn 2
    if (firstIsHost) {
      hostState.players.player.currentHp -= 1;
    } else {
      guestState.players.player.currentHp -= 1;
    }
    const recv2 = senderSync.receiveTurnAction(packet2, (action) => {
      if (firstIsHost) {
        hostState = stepPvpTurn(hostState, action);
        return hashPvpBattleState(hostState);
      } else {
        guestState = stepPvpTurn(guestState, action);
        return hashPvpBattleState(guestState);
      }
    });
    expect(recv2.status).toBe('mismatch');
    expect(senderSync.isDesynced()).toBe(true);

    // When sender receives the mismatched ACK, it also halts immediately
    if (recv2.status === 'mismatch') {
      const senderAck2 = receiverSync.receiveTurnAck(recv2.ack);
      expect(senderAck2.status).toBe('mismatch');
      expect(receiverSync.isDesynced()).toBe(true);
      expect(receiverSync.getPendingResends()).toHaveLength(0);
    }
  });

  it('locks onto the first opponent peer and ignores joins, messages, and leaves from other peers', () => {
    const gate = new PvpPeerLockGate();
    expect(gate.getLockedPeerId()).toBeNull();

    // First opponent joins -> locked
    expect(gate.acceptJoin('peer-opponent-1')).toBe(true);
    expect(gate.getLockedPeerId()).toBe('peer-opponent-1');
    expect(gate.acceptMessage('peer-opponent-1')).toBe(true);

    // Intruder / second peer joins & sends messages -> strictly ignored
    expect(gate.acceptJoin('peer-intruder-2')).toBe(false);
    expect(gate.acceptMessage('peer-intruder-2')).toBe(false);
    expect(gate.acceptLeave('peer-intruder-2')).toBe(false);

    // Another peer also ignored
    expect(gate.acceptJoin('peer-intruder-3')).toBe(false);
    expect(gate.acceptMessage('peer-intruder-3')).toBe(false);

    // Original locked opponent remains accepted, including leave notification
    expect(gate.getLockedPeerId()).toBe('peer-opponent-1');
    expect(gate.acceptMessage('peer-opponent-1')).toBe(true);
    expect(gate.acceptLeave('peer-opponent-1')).toBe(true);

    // After locked opponent disconnects, lock is released so a reconnect with a new peerId succeeds
    expect(gate.getLockedPeerId()).toBeNull();
    expect(gate.acceptJoin('peer-opponent-reconnected')).toBe(true);
    expect(gate.getLockedPeerId()).toBe('peer-opponent-reconnected');
    expect(gate.acceptJoin('peer-intruder-4')).toBe(false);
  });

  it('rejects statMultiplier overrides and prototype keys in validatePvpLoadout and strips overrides in createPvpBattle', () => {
    const baseLoadout: PvpPlayerConfig = {
      name: 'Honest Player',
      level: 4,
      maxHp: 1480,
      deck: [{ instanceId: 'c1', cardId: 'k1_squire', level: 0 }],
      powerups: [],
    };

    const boosted = validatePvpLoadout({
      ...baseLoadout,
      deck: [{ instanceId: 'c1', cardId: 'k1_squire', level: 0, statMultiplier: 1000 }],
    });
    expect(boosted.valid).toBe(false);
    expect(boosted.errors.some((e) => e.includes('statMultiplier'))).toBe(true);

    for (const protoKey of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(
        validatePvpLoadout({
          ...baseLoadout,
          deck: [{ instanceId: 'c1', cardId: protoKey, level: 0 }],
        }).valid
      ).toBe(false);
      expect(
        validatePvpLoadout({
          ...baseLoadout,
          powerups: [protoKey],
        }).valid
      ).toBe(false);
    }

    // Even if createPvpBattle is called directly, statMultiplier must never scale PvP stats
    const baseState = createPvpBattle(101, baseLoadout, baseLoadout);
    const boostedState = createPvpBattle(
      101,
      {
        ...baseLoadout,
        deck: [{ instanceId: 'c1', cardId: 'k1_squire', level: 0, statMultiplier: 100 }],
      },
      baseLoadout
    );
    expect(boostedState.players.player.hand[0].maxHp).toBe(baseState.players.player.hand[0].maxHp);
    expect(boostedState.players.player.hand[0].baseAtk).toBe(baseState.players.player.hand[0].baseAtk);
  });

  it('validates incoming P2P message shapes at runtime with isValidPvpMessage', () => {
    expect(
      isValidPvpMessage({
        type: 'JOIN',
        name: 'Host',
        role: 'host',
        gameVersion: PVP_GAME_VERSION,
        roomMode: 'blitz',
      })
    ).toBe(true);
    expect(
      isValidPvpMessage({
        type: 'TURN_ACTION',
        seq: 1,
        turn: 1,
        stateHash: 'abcd1234',
        action: { actor: 'player', deployments: [{ instanceId: 'c1', slotIndex: 2 }] },
      })
    ).toBe(true);

    // Rejects malformed payloads
    expect(isValidPvpMessage(null)).toBe(false);
    expect(isValidPvpMessage({ type: 'UNKNOWN_TYPE' })).toBe(false);
    expect(isValidPvpMessage({ type: 'JOIN', name: 123, role: 'host', gameVersion: '1.0.0' })).toBe(false);
    expect(isValidPvpMessage({ type: 'JOIN', name: 'X', role: 'admin', gameVersion: '1.0.0' })).toBe(false);
    expect(
      isValidPvpMessage({
        type: 'TURN_ACTION',
        seq: 1.5,
        turn: 1,
        stateHash: 'abc',
        action: { actor: 'player', deployments: [] },
      })
    ).toBe(false);
    expect(
      isValidPvpMessage({
        type: 'TURN_ACTION',
        seq: 1,
        turn: 1,
        stateHash: 'abc',
        action: { actor: 'player', deployments: [{ instanceId: 'c1', slotIndex: 'two' }] },
      })
    ).toBe(false);
    expect(isValidPvpMessage({ type: 'READY_TOGGLE', role: 'host', ready: 'yes' })).toBe(false);
  });

  it('validates rival loadout level, deck slots, cost cap, card levels, max HP, and powerups on lock-in', () => {
    // Valid Lv 5 loadout (maxSlots=4, maxCost=20, maxHp=1600)
    const validLoadout: PvpPlayerConfig = {
      name: 'Fair Rival',
      level: 5,
      maxHp: 1600,
      deck: [
        { instanceId: 'c1', cardId: 'k1_squire', level: 3 }, // cost 2
        { instanceId: 'c2', cardId: 'f1_scout', level: 4 }, // cost 2
        { instanceId: 'c3', cardId: 'a2_falconer', level: 5 }, // cost 5
        { instanceId: 'c4', cardId: 'e2_golem', level: 10 }, // cost 6 (total cost 15 <= 20)
      ],
      powerups: ['chronos_spark', 'iron_ward'],
    };
    expect(validatePvpLoadout(validLoadout).valid).toBe(true);

    // AI & Blitz store generated loadouts must also pass validation
    expect(validatePvpLoadout(buildAiBlitzLoadout(99, 6)).valid).toBe(true);
    usePvpBlitzStore.getState().initBlitzSession({ heroName: 'Store Hero' });
    expect(validatePvpLoadout(buildPvpPlayerConfigFromBlitz()).valid).toBe(true);

    // Invalid hero level (0 or > 100)
    expect(validatePvpLoadout({ ...validLoadout, level: 0 }).valid).toBe(false);
    expect(validatePvpLoadout({ ...validLoadout, level: 101 }).valid).toBe(false);

    // Invalid max HP (spoofed HP for Lv 5)
    const badHp = validatePvpLoadout({ ...validLoadout, maxHp: 9999 });
    expect(badHp.valid).toBe(false);
    expect(badHp.errors.some((e) => e.includes('Max HP'))).toBe(true);

    // Too many deck slots (5 cards for Lv 5, max is 4)
    const badSlots = validatePvpLoadout({
      ...validLoadout,
      deck: [...validLoadout.deck, { instanceId: 'c5', cardId: 'e1_goblin', level: 0 }],
    });
    expect(badSlots.valid).toBe(false);
    expect(badSlots.errors.some((e) => e.includes('slot'))).toBe(true);

    // Exceeds cost cap (Lv 1 maxCost=12, 3 cards costing 15+15+15 = 45)
    const badCost = validatePvpLoadout({
      name: 'Overcosted',
      level: 1,
      maxHp: 1120,
      deck: [
        { instanceId: 'h1', cardId: 'k5_sovereign', level: 0 },
        { instanceId: 'h2', cardId: 'f5_empress', level: 0 },
      ],
      powerups: [],
    });
    expect(badCost.valid).toBe(false);
    expect(badCost.errors.some((e) => e.includes('cost'))).toBe(true);

    // Invalid card level (> 10 or < 0)
    const badCardLvlHigh = validatePvpLoadout({
      ...validLoadout,
      deck: [{ instanceId: 'c1', cardId: 'k1_squire', level: 11 }],
    });
    expect(badCardLvlHigh.valid).toBe(false);
    const badCardLvlLow = validatePvpLoadout({
      ...validLoadout,
      deck: [{ instanceId: 'c1', cardId: 'k1_squire', level: -1 }],
    });
    expect(badCardLvlLow.valid).toBe(false);

    // Invalid powerups (> 3 or unknown ID)
    const tooManyPowerups = validatePvpLoadout({
      ...validLoadout,
      powerups: ['chronos_spark', 'iron_ward', 'wardens_mend', 'tactical_overdrive'],
    });
    expect(tooManyPowerups.valid).toBe(false);
    const unknownPowerup = validatePvpLoadout({
      ...validLoadout,
      powerups: ['hacked_nuke'],
    });
    expect(unknownPowerup.valid).toBe(false);
  });

  it('rejects matches between different or missing game versions', () => {
    expect(checkPvpVersionCompatibility(PVP_GAME_VERSION, PVP_GAME_VERSION).compatible).toBe(true);

    const diffVersion = checkPvpVersionCompatibility(PVP_GAME_VERSION, '9.9.9');
    expect(diffVersion.compatible).toBe(false);
    expect(diffVersion.reason).toContain('version mismatch');

    const missingVersion = checkPvpVersionCompatibility(PVP_GAME_VERSION, undefined);
    expect(missingVersion.compatible).toBe(false);

    const emptyVersion = checkPvpVersionCompatibility(PVP_GAME_VERSION, '');
    expect(emptyVersion.compatible).toBe(false);
  });

  it('rejects malformed Free Duel rules payloads in P2P messages while accepting valid rules', () => {
    expect(
      isValidPvpMessage({
        type: 'FREE_DUEL_CONFIG',
        rules: DEFAULT_FREE_DUEL_RULES,
        duelTurnSeconds: 30,
      })
    ).toBe(true);
    expect(
      isValidPvpMessage({
        type: 'START_FREE_DUEL_BUILD',
        rules: DEFAULT_FREE_DUEL_RULES,
        duelTurnSeconds: 30,
        matchSeed: 12345,
      })
    ).toBe(true);

    // Missing allowedStars / allowedFactions would otherwise throw inside cloneFreeDuelRules
    expect(
      isValidPvpMessage({
        type: 'FREE_DUEL_CONFIG',
        rules: {},
        duelTurnSeconds: 30,
      })
    ).toBe(false);
    expect(
      isValidPvpMessage({
        type: 'START_FREE_DUEL_BUILD',
        rules: { ...DEFAULT_FREE_DUEL_RULES, allowedFactions: 'kingdom' },
        duelTurnSeconds: 30,
        matchSeed: 12345,
      })
    ).toBe(false);
    expect(
      isValidPvpMessage({
        type: 'FREE_DUEL_CONFIG',
        rules: { ...DEFAULT_FREE_DUEL_RULES, allowedStars: [99] },
        duelTurnSeconds: 30,
      })
    ).toBe(false);
  });
});
