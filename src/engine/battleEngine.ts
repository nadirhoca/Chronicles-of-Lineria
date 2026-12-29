import type {
  BattleCardStats,
  BattleCardUnit,
  BattlePlayerState,
  BattleState,
} from '../types/game';
import { getCard, statsAtLevel } from '../data';
import { shuffle } from './rng';
import {
  applyDamageToUnit,
  applyPowerAurasOnEnter,
  findUnitByInstanceId,
  getUnitCard,
  opponentOf,
  pushLog,
  resolveActiveSkills,
  resolveDeaths,
  resolveNormalAttack,
  resolveQuickStrike,
  syncGuardAuras,
  damageHero,
  type BattleContext,
  type BattleSide,
  type BattleVisualEvent,
  type StatusKey,
} from './skillResolver';

export interface BattleDeckCardConfig {
  instanceId?: string;
  cardId: string;
  level: number;
  statMultiplier?: number;
}

export interface BattlePlayerConfig {
  name: string;
  level: number;
  maxHp: number;
  deck: BattleDeckCardConfig[];
}

export interface StepTurnDetailedResult {
  state: BattleState;
  events: BattleVisualEvent[];
}

const MAX_HAND_SIZE = 5;
const MAX_BATTLEFIELD_SLOTS = 5;
const INITIAL_DRAW_COUNT = 2;
const BURN_DAMAGE = 50;
const POISON_DAMAGE = 40;

export function createBattleUnit(
  owner: BattleSide,
  config: BattleDeckCardConfig,
  index: number
): BattleCardUnit {
  const def = getCard(config.cardId);
  const clampedLevel = Math.max(0, Math.min(10, Math.floor(config.level)));
  const stats = statsAtLevel(def, clampedLevel);
  const mult = config.statMultiplier;
  const maxHp = mult !== undefined ? Math.max(1, Math.round(stats.hp * mult)) : stats.hp;
  const baseAtk = mult !== undefined ? Math.max(1, Math.round(stats.atk * mult)) : stats.atk;

  return {
    instanceId: config.instanceId ?? `${owner}_${config.cardId}_${index}`,
    definitionId: def.id,
    owner,
    zone: 'deck',
    level: clampedLevel,
    maxHp,
    currentHp: maxHp,
    baseAtk,
    currentAtk: baseAtk,
    atkModifier: 0,
    hpModifier: 0,
    currentCD: def.waitTime,
    shield: 0,
    resurrected: false,
    quickStrikeFired: false,
    statuses: {},
    ...(mult !== undefined ? { statMultiplier: mult } : {}),
  };
}

function cloneUnit(unit: BattleCardUnit): BattleCardUnit {
  return {
    ...unit,
    statuses: { ...unit.statuses },
  };
}

function clonePlayerState(ps: BattlePlayerState): BattlePlayerState {
  return {
    ...ps,
    fatigueTurns: ps.fatigueTurns ?? 0,
    deck: ps.deck.map(cloneUnit),
    hand: ps.hand.map(cloneUnit),
    battlefield: ps.battlefield.map(cloneUnit),
    cemetery: ps.cemetery.map(cloneUnit),
    exile: ps.exile.map(cloneUnit),
  };
}

export function cloneBattleState(state: BattleState): BattleState {
  const clonedStats: Record<string, BattleCardStats> = {};
  if (state.stats) {
    for (const [k, v] of Object.entries(state.stats)) {
      clonedStats[k] = { ...v };
    }
  }
  return {
    ...state,
    players: {
      player: clonePlayerState(state.players.player),
      enemy: clonePlayerState(state.players.enemy),
    },
    log: state.log.map((entry) => ({ ...entry })),
    stats: clonedStats,
  };
}

/**
 * Initializes a deterministic battle state (GAME_SPEC.md §2):
 * - Shuffles both decks using seeded mulberry32 RNG.
 * - Draws 2 cards from each deck into each Waiting Zone at base waitTime.
 * - Player goes first on Turn 1.
 */
export function createBattle(
  seed: number,
  playerConfig: BattlePlayerConfig,
  enemyConfig: BattlePlayerConfig
): BattleState {
  let rngState = seed | 0;

  const rawPlayerDeck = playerConfig.deck.map((cfg, idx) =>
    createBattleUnit('player', cfg, idx)
  );
  const rawEnemyDeck = enemyConfig.deck.map((cfg, idx) =>
    createBattleUnit('enemy', cfg, idx)
  );

  const pShuffled = shuffle(rawPlayerDeck, rngState);
  rngState = pShuffled.nextState;
  const eShuffled = shuffle(rawEnemyDeck, rngState);
  rngState = eShuffled.nextState;

  const playerDeck = pShuffled.value;
  const enemyDeck = eShuffled.value;

  const playerHand: BattleCardUnit[] = [];
  const enemyHand: BattleCardUnit[] = [];

  for (let i = 0; i < INITIAL_DRAW_COUNT; i++) {
    const pCard = playerDeck.shift();
    if (pCard) {
      pCard.zone = 'hand';
      pCard.currentCD = getCard(pCard.definitionId).waitTime;
      playerHand.push(pCard);
    }
    const eCard = enemyDeck.shift();
    if (eCard) {
      eCard.zone = 'hand';
      eCard.currentCD = getCard(eCard.definitionId).waitTime;
      enemyHand.push(eCard);
    }
  }

  return {
    turn: 1,
    activePlayer: 'player',
    rngState,
    players: {
      player: {
        name: playerConfig.name,
        level: playerConfig.level,
        maxHp: playerConfig.maxHp,
        currentHp: playerConfig.maxHp,
        fatigueTurns: 0,
        deck: playerDeck,
        hand: playerHand,
        battlefield: [],
        cemetery: [],
        exile: [],
      },
      enemy: {
        name: enemyConfig.name,
        level: enemyConfig.level,
        maxHp: enemyConfig.maxHp,
        currentHp: enemyConfig.maxHp,
        fatigueTurns: 0,
        deck: enemyDeck,
        hand: enemyHand,
        battlefield: [],
        cemetery: [],
        exile: [],
      },
    },
    log: [
      {
        turn: 1,
        actor: 'system',
        message: `Battle begins! ${playerConfig.name} vs ${enemyConfig.name}. Each side draws ${INITIAL_DRAW_COUNT} cards.`,
      },
    ],
    winner: null,
    stats: {},
  };
}

/**
 * Helper returning ready-to-deploy hand cards (after the upcoming CD tick would reduce CD by 1)
 * for Manual Deployment Mode preview in the UI.
 */
export function getUpcomingReadyCards(state: BattleState, side: BattleSide): BattleCardUnit[] {
  return state.players[side].hand.filter((u) => Math.max(0, u.currentCD - 1) === 0);
}

/**
 * Executes a single full turn for `state.activePlayer` and returns a new BattleState plus visual events.
 * Pure function — never mutates the input state.
 */
export function stepTurnDetailed(
  inputState: BattleState,
  deploymentOrder?: string[]
): StepTurnDetailedResult {
  const state = cloneBattleState(inputState);
  const events: BattleVisualEvent[] = [];

  if (state.winner !== null) {
    return { state, events };
  }

  const ctx: BattleContext = {
    state,
    events,
    banishedIds: new Set<string>(),
  };

  const activeSide = state.activePlayer;
  const oppSide = opponentOf(activeSide);
  const active = state.players[activeSide];

  pushLog(ctx, 'system', `--- Turn ${state.turn}: ${active.name}'s Turn ---`);

  // 1. Cooldown Tick Phase: BOTH players' Waiting Zones reduce currentCD by 1 (min 0)
  for (const side of ['player', 'enemy'] as const) {
    for (const card of state.players[side].hand) {
      if (card.currentCD > 0) {
        card.currentCD = Math.max(0, card.currentCD - 1);
      }
    }
  }

  // 2. Draw Phase
  const totalCardsRemaining =
    active.deck.length + active.hand.length + active.battlefield.length;

  if (totalCardsRemaining === 0) {
    state.winner = oppSide;
    pushLog(
      ctx,
      'system',
      `${active.name} has 0 cards remaining across Deck, Waiting Zone, and Battlefield and loses immediately!`
    );
    return { state, events };
  }

  if (active.hand.length < MAX_HAND_SIZE) {
    if (active.deck.length > 0) {
      const drawn = active.deck.shift()!;
      drawn.zone = 'hand';
      drawn.currentCD = getCard(drawn.definitionId).waitTime;
      active.hand.push(drawn);
      pushLog(
        ctx,
        activeSide,
        `${active.name} draws ${getUnitCard(drawn).name} (CD ${drawn.currentCD}).`
      );
    } else if (state.turn < 12) {
      pushLog(ctx, activeSide, `${active.name}: Deck is empty — draw skipped.`);
    } else {
      // Scaling flat Fatigue PURE damage starting Turn 12: 150 + (fatigueTurns * 50)
      const fatigueTurns = active.fatigueTurns ?? 0;
      const fatigueDmg = 150 + fatigueTurns * 50;
      active.fatigueTurns = fatigueTurns + 1;
      damageHero(
        ctx,
        activeSide,
        fatigueDmg,
        'system',
        'pure',
        `${active.name} suffers Fatigue (#${fatigueTurns + 1})`
      );
      if (state.winner) {
        return { state, events };
      }
    }
  } else {
    pushLog(ctx, activeSide, `${active.name}'s Waiting Zone is full (5/5) — draw skipped.`);
  }

  // 3. Deployment Phase: all cards in active Waiting Zone with currentCD === 0 must deploy into open slots
  const readyCards = active.hand.filter((u) => u.currentCD === 0);
  let orderedReady: BattleCardUnit[];
  if (deploymentOrder && deploymentOrder.length > 0) {
    const orderIndex = new Map<string, number>();
    deploymentOrder.forEach((id, i) => orderIndex.set(id, i));
    orderedReady = [...readyCards].sort((a, b) => {
      const ia = orderIndex.has(a.instanceId) ? orderIndex.get(a.instanceId)! : Number.MAX_SAFE_INTEGER;
      const ib = orderIndex.has(b.instanceId) ? orderIndex.get(b.instanceId)! : Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  } else {
    orderedReady = readyCards;
  }

  for (const unit of orderedReady) {
    if (active.battlefield.length >= MAX_BATTLEFIELD_SLOTS) break;
    const handIdx = active.hand.findIndex((u) => u.instanceId === unit.instanceId);
    if (handIdx === -1) continue;

    active.hand.splice(handIdx, 1);
    unit.zone = 'battlefield';
    const slotIndex = active.battlefield.length;
    active.battlefield.push(unit);

    // Apply auras before Quick Strike
    applyPowerAurasOnEnter(active, unit);
    syncGuardAuras(active);

    pushLog(ctx, activeSide, `${getUnitCard(unit).name} deploys to Slot ${slotIndex + 1}!`);
    ctx.events.push({
      type: 'deploy',
      actorSide: activeSide,
      targetInstanceId: unit.instanceId,
      label: 'DEPLOY',
    });

    // Fire QUICK_STRIKE immediately once per deployment
    resolveQuickStrike(ctx, unit, slotIndex);
    resolveDeaths(ctx);

    if (state.winner) {
      return { state, events };
    }
  }

  // 4. Battlefield Action Phase (Left-to-Right, Slot 0 -> Slot 4)
  // Track acted instanceIds so lane compaction never skips or double-triggers a card.
  const actedIds = new Set<string>();
  while (!state.winner) {
    const nextUnit = active.battlefield.find(
      (u) => u.currentHp > 0 && !actedIds.has(u.instanceId)
    );
    if (!nextUnit) break;
    actedIds.add(nextUnit.instanceId);

    const unitName = getUnitCard(nextUnit).name;

    if (nextUnit.statuses.frozen || nextUnit.statuses.trapped) {
      const reason = nextUnit.statuses.frozen ? 'Frozen' : 'Trapped';
      pushLog(ctx, activeSide, `${unitName} is ${reason} and skips its action.`);
      continue;
    }

    // Step A: Active Skills (unless Silenced)
    if (nextUnit.statuses.silenced) {
      pushLog(ctx, activeSide, `${unitName} is Silenced — ACTIVE skills blocked.`);
    } else {
      resolveActiveSkills(ctx, nextUnit);
    }

    if (state.winner) {
      return { state, events };
    }

    // Verify unit is still alive and on the battlefield after Active Skills (e.g. Reflection/Final Nova)
    const stillOnBoard = active.battlefield.some(
      (u) => u.instanceId === nextUnit.instanceId && u.currentHp > 0
    );
    if (!stillOnBoard) {
      continue;
    }

    // Step B: Normal Attack (unless Paralyzed)
    if (nextUnit.statuses.paralyzed) {
      pushLog(ctx, activeSide, `${unitName} is Paralyzed — Normal Attack skipped.`);
    } else {
      resolveNormalAttack(ctx, nextUnit);
    }

    if (state.winner) {
      return { state, events };
    }
  }

  // 5. End-of-Turn Status & Death Resolution (for active player's cards)
  const activeUnitsSnapshot = [...active.battlefield];
  for (const unit of activeUnitsSnapshot) {
    if (unit.currentHp <= 0) continue;

    if (unit.statuses.burn && unit.statuses.burn > 0) {
      const burnDmg = unit.burnDamage ?? BURN_DAMAGE;
      const burnCaster = findUnitByInstanceId(state, unit.burnSourceId);
      applyDamageToUnit(ctx, unit, burnDmg, 'pure', 'system', {
        caster: burnCaster,
        sourceLabel: 'Burn',
      });
    }

    if (unit.currentHp > 0 && unit.statuses.poison && unit.statuses.poison > 0) {
      const poisonCaster = findUnitByInstanceId(state, unit.poisonSourceId);
      applyDamageToUnit(ctx, unit, POISON_DAMAGE, 'pure', 'system', {
        caster: poisonCaster,
        sourceLabel: 'Poison',
      });
    }

    // Decrement all active status durations on active player's cards
    const statusKeys: StatusKey[] = [
      'burn',
      'poison',
      'frozen',
      'trapped',
      'paralyzed',
      'silenced',
    ];
    for (const key of statusKeys) {
      const remaining = unit.statuses[key];
      if (remaining !== undefined) {
        if (remaining <= 1) {
          delete unit.statuses[key];
          if (key === 'burn') {
            delete unit.burnDamage;
            delete unit.burnSourceId;
          } else if (key === 'poison') {
            delete unit.poisonSourceId;
          }
        } else {
          unit.statuses[key] = remaining - 1;
        }
      }
    }
  }

  resolveDeaths(ctx);

  // 6. Victory / Defeat Check
  if (!state.winner) {
    if (state.players.enemy.currentHp <= 0) {
      state.winner = 'player';
    } else if (state.players.player.currentHp <= 0) {
      state.winner = 'enemy';
    }
  }

  // Advance turn & switch active player if match continues
  if (!state.winner) {
    state.turn += 1;
    state.activePlayer = oppSide;
  }

  return { state, events };
}

/**
 * Pure turn-step function returning only the next BattleState.
 */
export function stepTurn(
  state: BattleState,
  deploymentOrder?: string[]
): BattleState {
  return stepTurnDetailed(state, deploymentOrder).state;
}

/**
 * Runs the pure battle engine deterministically until a winner is decided
 * (or `maxTurns` steps elapse as a safety guard). Produces the exact same
 * winner, state, and combat log as stepping through manually with the same seed.
 */
export function runBattleToEndDetailed(
  inputState: BattleState,
  maxTurns = 300,
  initialDeploymentOrder?: string[]
): StepTurnDetailedResult {
  let state = cloneBattleState(inputState);
  let lastEvents: BattleVisualEvent[] = [];
  let steps = 0;

  while (state.winner === null && steps < maxTurns) {
    const res = stepTurnDetailed(state, steps === 0 ? initialDeploymentOrder : undefined);
    state = res.state;
    lastEvents = res.events;
    steps += 1;
  }

  return { state, events: lastEvents };
}

export function runBattleToEnd(
  inputState: BattleState,
  maxTurns = 300,
  initialDeploymentOrder?: string[]
): BattleState {
  return runBattleToEndDetailed(inputState, maxTurns, initialDeploymentOrder).state;
}

export interface BattleSummary {
  playerCards: BattleCardStats[];
  enemyCards: BattleCardStats[];
  topPlayerCard: BattleCardStats | null;
  topEnemyCard: BattleCardStats | null;
  totalPlayerDamage: number;
  totalPlayerHealing: number;
  totalEnemyDamage: number;
  totalEnemyHealing: number;
}

/**
 * Aggregates per-card damage dealt and healing done for post-battle summary UI.
 */
export function getBattleSummary(state: BattleState): BattleSummary {
  const allStats = Object.values(state.stats ?? {});
  const byImpactDesc = (a: BattleCardStats, b: BattleCardStats) =>
    b.damageDealt + b.healingDone - (a.damageDealt + a.healingDone) ||
    b.damageDealt - a.damageDealt;

  const playerCards = allStats
    .filter((s) => s.owner === 'player' && (s.damageDealt > 0 || s.healingDone > 0))
    .sort(byImpactDesc);
  const enemyCards = allStats
    .filter((s) => s.owner === 'enemy' && (s.damageDealt > 0 || s.healingDone > 0))
    .sort(byImpactDesc);

  return {
    playerCards,
    enemyCards,
    topPlayerCard: playerCards[0] ?? null,
    topEnemyCard: enemyCards[0] ?? null,
    totalPlayerDamage: playerCards.reduce((sum, s) => sum + s.damageDealt, 0),
    totalPlayerHealing: playerCards.reduce((sum, s) => sum + s.healingDone, 0),
    totalEnemyDamage: enemyCards.reduce((sum, s) => sum + s.damageDealt, 0),
    totalEnemyHealing: enemyCards.reduce((sum, s) => sum + s.healingDone, 0),
  };
}
