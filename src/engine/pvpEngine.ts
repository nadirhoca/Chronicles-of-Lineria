import type {
  BattleCardStats,
  BattleCardUnit,
  BattleLogEntry,
  BattleState,
} from '../types/game';
import { CARD_BY_ID, getCard } from '../data';
import { PVP_MAX_POWERUPS, PVP_POWERUP_BY_ID } from '../data/pvpPowerups';
import {
  getHeroMaxHp,
  getMaxDeckCost,
  getMaxDeckSlots,
  MAX_HERO_LEVEL,
} from './heroProgression';
import { MAX_CARD_LEVEL } from './stats';
import {
  createBattleUnit,
  getBattleSummary,
  type BattlePlayerConfig,
  type BattleSummary,
} from './battleEngine';
import { nextInt, shuffle } from './rng';
import {
  applyDamageToUnit,
  applyPowerAurasOnEnter,
  damageHero,
  findUnitByInstanceId,
  getUnitCard,
  opponentOf,
  pushLog,
  resolveActiveSkills,
  resolveDeaths,
  resolveNormalAttack,
  resolveQuickStrike,
  syncGuardAuras,
  type BattleContext,
  type BattleSide,
  type BattleVisualEvent,
  type StatusKey,
} from './skillResolver';

export const PVP_WAIT_ZONE_CAP = 5;
export const PVP_ARENA_SLOTS = 5;
export const PVP_INITIAL_READY_CARDS = 2;
export const PVP_INITIAL_COOLING_CARDS = 1;
export const PVP_BURN_DAMAGE = 50;
export const PVP_POISON_DAMAGE = 40;

export interface PvpOwnedPowerup {
  instanceId: string;
  powerupId: string;
  used: boolean;
}

export interface PvpPlayerConfig extends BattlePlayerConfig {
  powerups: string[];
}

export interface PvpPlayerState {
  name: string;
  level: number;
  maxHp: number;
  currentHp: number;
  fatigueTurns: number;
  /** Remaining undealt cards waiting to enter Zone 1 (Active Draw Queue). */
  reserveDeck: BattleCardUnit[];
  /** Zone 1 — Active Draw Queue (cards counting down CD, or paused at CD=0 when Wait Zone is 5/5). */
  deck: BattleCardUnit[];
  /** Zone 2 — Wait Zone (max 5 ready cards, CD=0, manual deployment only). */
  hand: BattleCardUnit[];
  /** Zone 3 — Battle Arena (fixed 5 positional slots 0..4; null means empty slot). */
  battlefield: Array<BattleCardUnit | null>;
  cemetery: BattleCardUnit[];
  exile: BattleCardUnit[];
  powerups: PvpOwnedPowerup[];
}

export interface PvpBattleState {
  turn: number;
  activePlayer: BattleSide;
  firstPlayer: BattleSide;
  rngState: number;
  players: {
    player: PvpPlayerState;
    enemy: PvpPlayerState;
  };
  log: BattleLogEntry[];
  winner: BattleSide | null;
  stats: Record<string, BattleCardStats>;
}

export interface PvpDeploymentCommand {
  instanceId: string;
  slotIndex: number;
}

export interface PvpPowerupUse {
  powerupInstanceId: string;
  targetInstanceId?: string;
}

export interface PvpTurnAction {
  actor: BattleSide;
  deployments: PvpDeploymentCommand[];
  powerupUse?: PvpPowerupUse;
}

export interface StepPvpTurnResult {
  state: PvpBattleState;
  events: BattleVisualEvent[];
}

function cloneUnit(unit: BattleCardUnit): BattleCardUnit {
  return {
    ...unit,
    statuses: { ...unit.statuses },
  };
}

function clonePvpPlayerState(ps: PvpPlayerState): PvpPlayerState {
  return {
    ...ps,
    fatigueTurns: ps.fatigueTurns ?? 0,
    reserveDeck: ps.reserveDeck.map(cloneUnit),
    deck: ps.deck.map(cloneUnit),
    hand: ps.hand.map(cloneUnit),
    battlefield: ps.battlefield.map((u) => (u ? cloneUnit(u) : null)),
    cemetery: ps.cemetery.map(cloneUnit),
    exile: ps.exile.map(cloneUnit),
    powerups: ps.powerups.map((p) => ({ ...p })),
  };
}

export function clonePvpBattleState(state: PvpBattleState): PvpBattleState {
  const clonedStats: Record<string, BattleCardStats> = {};
  if (state.stats) {
    for (const [k, v] of Object.entries(state.stats)) {
      clonedStats[k] = { ...v };
    }
  }
  return {
    ...state,
    players: {
      player: clonePvpPlayerState(state.players.player),
      enemy: clonePvpPlayerState(state.players.enemy),
    },
    log: state.log.map((entry) => ({ ...entry })),
    stats: clonedStats,
  };
}

function buildInitialSideState(
  side: BattleSide,
  config: PvpPlayerConfig,
  shuffledCards: BattleCardUnit[]
): PvpPlayerState {
  const queue = [...shuffledCards];
  const hand: BattleCardUnit[] = [];
  const deck: BattleCardUnit[] = [];

  for (let i = 0; i < PVP_INITIAL_READY_CARDS; i++) {
    const c = queue.shift();
    if (!c) break;
    c.zone = 'hand';
    c.currentCD = 0;
    hand.push(c);
  }

  for (let i = 0; i < PVP_INITIAL_COOLING_CARDS; i++) {
    const c = queue.shift();
    if (!c) break;
    c.zone = 'deck';
    c.currentCD = getCard(c.definitionId).waitTime;
    deck.push(c);
  }

  for (const r of queue) {
    r.zone = 'deck';
    r.currentCD = getCard(r.definitionId).waitTime;
  }

  const maxHp = config.maxHp;
  const powerups: PvpOwnedPowerup[] = (config.powerups ?? [])
    .filter((id) => Boolean(PVP_POWERUP_BY_ID[id]))
    .slice(0, PVP_MAX_POWERUPS)
    .map((powerupId, idx) => ({
      instanceId: `${side}_pw_${idx}`,
      powerupId,
      used: false,
    }));

  return {
    name: config.name,
    level: config.level,
    maxHp,
    currentHp: maxHp,
    fatigueTurns: 0,
    reserveDeck: queue,
    deck,
    hand,
    battlefield: Array.from({ length: PVP_ARENA_SLOTS }, () => null),
    cemetery: [],
    exile: [],
    powerups,
  };
}

/**
 * Promotes cards in Zone 1 (`deck`) that have reached `currentCD === 0`
 * into Zone 2 (`hand`, Wait Zone, max 5) in FIFO order.
 * If Wait Zone is 5/5 full, ready cards remain in Zone 1 at `currentCD === 0`
 * until space opens.
 */
function promoteReadyZone1Cards(
  ctx: BattleContext,
  side: BattleSide,
  ps: PvpPlayerState
): void {
  let i = 0;
  while (i < ps.deck.length && ps.hand.length < PVP_WAIT_ZONE_CAP) {
    const card = ps.deck[i];
    if (card.currentCD <= 0) {
      card.currentCD = 0;
      ps.deck.splice(i, 1);
      card.zone = 'hand';
      ps.hand.push(card);
      pushLog(ctx, side, `${getUnitCard(card).name} is ready and moves to the Wait Zone.`);
    } else {
      i += 1;
    }
  }
}

/**
 * Initializes a deterministic 3-Zone Manual PvP match from a shared `matchSeed`.
 * Canonical sides: `'player'` = Host, `'enemy'` = Guest.
 * Coin flip from `matchSeed` picks `firstPlayer`; both players start with their exact Hero Max HP.
 */
export function createPvpBattle(
  matchSeed: number,
  hostConfig: PvpPlayerConfig,
  guestConfig: PvpPlayerConfig
): PvpBattleState {
  let rngState = matchSeed | 0;

  const coin = nextInt(rngState, 2);
  rngState = coin.nextState;
  const firstPlayer: BattleSide = coin.value === 0 ? 'player' : 'enemy';

  const rawHostDeck = hostConfig.deck.map((cfg, idx) =>
    createBattleUnit('player', cfg, idx)
  );
  const rawGuestDeck = guestConfig.deck.map((cfg, idx) =>
    createBattleUnit('enemy', cfg, idx)
  );

  const hostShuffled = shuffle(rawHostDeck, rngState);
  rngState = hostShuffled.nextState;
  const guestShuffled = shuffle(rawGuestDeck, rngState);
  rngState = guestShuffled.nextState;

  const playerState = buildInitialSideState('player', hostConfig, hostShuffled.value);
  const enemyState = buildInitialSideState('enemy', guestConfig, guestShuffled.value);

  const firstName = firstPlayer === 'player' ? playerState.name : enemyState.name;

  return {
    turn: 1,
    activePlayer: firstPlayer,
    firstPlayer,
    rngState,
    players: {
      player: playerState,
      enemy: enemyState,
    },
    log: [
      {
        turn: 1,
        actor: 'system',
        message: `PvP Duel begins! ${firstName} wins the coin flip and acts first.`,
      },
    ],
    winner: null,
    stats: {},
  };
}

/**
 * Produces a safe default/pass action if a player's 30s turn timer expires.
 */
export function createSafeTimeoutAction(state: PvpBattleState): PvpTurnAction {
  return {
    actor: state.activePlayer,
    deployments: [],
  };
}

function countLivingBattlefield(ps: PvpPlayerState): number {
  let count = 0;
  for (const u of ps.battlefield) {
    if (u && u.currentHp > 0) count += 1;
  }
  return count;
}

/**
 * Executes one complete manual turn in 3-Zone PvP and advances to the next active player.
 * Pure, deterministic function — never mutates `inputState`.
 */
export function stepPvpTurnDetailed(
  inputState: PvpBattleState,
  action: PvpTurnAction
): StepPvpTurnResult {
  const state = clonePvpBattleState(inputState);
  const events: BattleVisualEvent[] = [];

  if (state.winner !== null) {
    return { state, events };
  }

  if (action.actor !== state.activePlayer) {
    return { state, events };
  }

  const ctx: BattleContext = {
    state: state as unknown as BattleState,
    events,
    banishedIds: new Set<string>(),
    positionalSlots: true,
    cdTargetsDeckQueue: true,
  };

  const activeSide = state.activePlayer;
  const oppSide = opponentOf(activeSide);
  const active = state.players[activeSide];

  pushLog(ctx, 'system', `--- Turn ${state.turn}: ${active.name}'s Turn ---`);

  // 1. Optional PvP Powerup (max 1 per turn, each owned powerup usable once)
  let maxDeploys = 1;
  if (action.powerupUse) {
    const owned = active.powerups.find(
      (p) => p.instanceId === action.powerupUse!.powerupInstanceId && !p.used
    );
    const def = owned ? PVP_POWERUP_BY_ID[owned.powerupId] : undefined;
    if (owned && def) {
      if (def.effectType === 'extra_deploy') {
        owned.used = true;
        maxDeploys = 2;
        pushLog(
          ctx,
          activeSide,
          `${active.name} activates ${def.name} — up to 2 cards may deploy this turn!`
        );
      } else if (def.effectType === 'cd_reduce') {
        const target =
          (action.powerupUse.targetInstanceId
            ? active.deck.find(
                (u) => u.instanceId === action.powerupUse!.targetInstanceId && u.currentCD > 0
              )
            : undefined) ?? active.deck.find((u) => u.currentCD > 0);
        if (target) {
          owned.used = true;
          const prev = target.currentCD;
          target.currentCD = Math.max(0, target.currentCD - def.value);
          pushLog(
            ctx,
            activeSide,
            `${active.name} activates ${def.name} on ${getUnitCard(target).name} (CD ${prev} → ${target.currentCD})!`
          );
          promoteReadyZone1Cards(ctx, activeSide, active);
        }
      } else if (def.effectType === 'unit_shield') {
        const target =
          (action.powerupUse.targetInstanceId
            ? active.battlefield.find(
                (u) => u !== null && u.instanceId === action.powerupUse!.targetInstanceId && u.currentHp > 0
              )
            : undefined) ?? active.battlefield.find((u) => u !== null && u.currentHp > 0);
        if (target) {
          owned.used = true;
          target.shield += def.value;
          pushLog(
            ctx,
            activeSide,
            `${active.name} activates ${def.name} — ${getUnitCard(target).name} gains +${def.value} Shield!`
          );
          ctx.events.push({
            type: 'shield',
            actorSide: activeSide,
            targetInstanceId: target.instanceId,
            label: `+${def.value} SHIELD`,
            amount: def.value,
          });
        }
      } else if (def.effectType === 'hero_heal') {
        owned.used = true;
        const before = active.currentHp;
        active.currentHp = Math.min(active.maxHp, active.currentHp + def.value);
        const healed = active.currentHp - before;
        pushLog(
          ctx,
          activeSide,
          `${active.name} activates ${def.name} — restores +${healed} Hero HP (${active.currentHp}/${active.maxHp})!`
        );
        ctx.events.push({
          type: 'hero_heal',
          actorSide: activeSide,
          targetSide: activeSide,
          label: `+${healed}`,
          amount: healed,
        });
      }
    }
  }

  // 2. Manual Deployment Phase (up to 1 card, or 2 with Tactical Overdrive, into exact Arena slots 0..4)
  const commands = (action.deployments ?? []).slice(0, maxDeploys);
  for (const cmd of commands) {
    const slotIdx = Math.floor(cmd.slotIndex);
    if (slotIdx < 0 || slotIdx >= PVP_ARENA_SLOTS) continue;
    if (active.battlefield[slotIdx] !== null) continue;

    const handIdx = active.hand.findIndex((u) => u.instanceId === cmd.instanceId);
    if (handIdx === -1) continue;

    const [unit] = active.hand.splice(handIdx, 1);
    unit.zone = 'battlefield';
    unit.currentCD = 0;
    active.battlefield[slotIdx] = unit;

    // Apply auras before Quick Strike
    applyPowerAurasOnEnter(active as unknown as BattleState['players']['player'], unit);
    syncGuardAuras(active as unknown as BattleState['players']['player']);

    pushLog(ctx, activeSide, `${getUnitCard(unit).name} deploys to Arena Slot ${slotIdx + 1}!`);
    ctx.events.push({
      type: 'deploy',
      actorSide: activeSide,
      targetInstanceId: unit.instanceId,
      label: 'DEPLOY',
    });

    resolveQuickStrike(ctx, unit, slotIdx);
    resolveDeaths(ctx);

    if (state.winner) {
      return { state, events };
    }
  }

  // If Wait Zone space opened up (or Quick Strike Gale Haste readied a Zone 1 card), promote ready cards
  promoteReadyZone1Cards(ctx, activeSide, active);

  // 3. Battlefield Action Phase (Left-to-Right over fixed positional slots 0..4)
  for (let slotIdx = 0; slotIdx < PVP_ARENA_SLOTS; slotIdx++) {
    if (state.winner) break;
    const unit = active.battlefield[slotIdx];
    if (!unit || unit.currentHp <= 0) continue;

    const unitName = getUnitCard(unit).name;

    if (unit.statuses.frozen || unit.statuses.trapped) {
      const reason = unit.statuses.frozen ? 'Frozen' : 'Trapped';
      pushLog(ctx, activeSide, `${unitName} is ${reason} and skips its action.`);
      continue;
    }

    // Step A: Active Skills (unless Silenced)
    if (unit.statuses.silenced) {
      pushLog(ctx, activeSide, `${unitName} is Silenced — ACTIVE skills blocked.`);
    } else {
      resolveActiveSkills(ctx, unit);
    }

    if (state.winner) {
      return { state, events };
    }

    // Check unit is still alive in its slot after Active Skills (e.g., Reflection / Final Nova)
    const stillHere = active.battlefield[slotIdx];
    if (!stillHere || stillHere.instanceId !== unit.instanceId || stillHere.currentHp <= 0) {
      continue;
    }

    // Step B: Normal Attack (unless Paralyzed)
    if (unit.statuses.paralyzed) {
      pushLog(ctx, activeSide, `${unitName} is Paralyzed — Normal Attack skipped.`);
    } else {
      resolveNormalAttack(ctx, unit);
    }

    if (state.winner) {
      return { state, events };
    }
  }

  // 4. End-of-Turn DOTs & Status Duration Decrement on active player's cards
  for (let slotIdx = 0; slotIdx < PVP_ARENA_SLOTS; slotIdx++) {
    const unit = active.battlefield[slotIdx];
    if (!unit || unit.currentHp <= 0) continue;

    if (unit.statuses.burn && unit.statuses.burn > 0) {
      const burnDmg = unit.burnDamage ?? PVP_BURN_DAMAGE;
      const burnCaster = findUnitByInstanceId(state as unknown as BattleState, unit.burnSourceId);
      applyDamageToUnit(ctx, unit, burnDmg, 'pure', 'system', {
        caster: burnCaster,
        sourceLabel: 'Burn',
      });
    }

    if (unit.currentHp > 0 && unit.statuses.poison && unit.statuses.poison > 0) {
      const poisonCaster = findUnitByInstanceId(state as unknown as BattleState, unit.poisonSourceId);
      applyDamageToUnit(ctx, unit, PVP_POISON_DAMAGE, 'pure', 'system', {
        caster: poisonCaster,
        sourceLabel: 'Poison',
      });
    }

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

  // 5. Victory Check
  if (!state.winner) {
    if (state.players.enemy.currentHp <= 0) {
      state.winner = 'player';
    } else if (state.players.player.currentHp <= 0) {
      state.winner = 'enemy';
    }
  }

  if (state.winner) {
    return { state, events };
  }

  // 6. Advance Turn & Zone 1 Cooldown Progression for next active player
  state.turn += 1;
  state.activePlayer = oppSide;
  const nextActive = state.players[oppSide];

  // Check if next active player has 0 cards remaining anywhere
  const nextTotalCards =
    nextActive.reserveDeck.length +
    nextActive.deck.length +
    nextActive.hand.length +
    countLivingBattlefield(nextActive);

  if (nextTotalCards === 0) {
    state.winner = activeSide;
    pushLog(
      ctx,
      'system',
      `${nextActive.name} has 0 cards remaining across Deck, Wait Zone, and Arena and loses immediately!`
    );
    return { state, events };
  }

  // Tick -1 CD on all cooling cards in BOTH sides' Zone 1 (Active Draw Queue)
  for (const side of ['player', 'enemy'] as const) {
    for (const card of state.players[side].deck) {
      if (card.currentCD > 0) {
        card.currentCD = Math.max(0, card.currentCD - 1);
      }
    }
  }

  // Move 1 card from next active player's reserveDeck into Zone 1 (Active Draw Queue)
  if (nextActive.reserveDeck.length > 0) {
    const queued = nextActive.reserveDeck.shift()!;
    queued.zone = 'deck';
    queued.currentCD = getCard(queued.definitionId).waitTime;
    nextActive.deck.push(queued);
    pushLog(
      ctx,
      oppSide,
      `${nextActive.name} queues ${getUnitCard(queued).name} into Zone 1 (CD ${queued.currentCD}).`
    );
  } else if (nextActive.deck.length === 0 && state.turn >= 12) {
    // Turn-12+ Fatigue PURE damage when both reserve and Zone 1 queue are exhausted
    const fatigueTurns = nextActive.fatigueTurns ?? 0;
    const fatigueDmg = 150 + fatigueTurns * 50;
    nextActive.fatigueTurns = fatigueTurns + 1;
    damageHero(
      ctx,
      oppSide,
      fatigueDmg,
      'system',
      'pure',
      `${nextActive.name} suffers Fatigue (#${fatigueTurns + 1})`
    );
    if (state.winner) {
      return { state, events };
    }
  }

  // Auto-promote any CD === 0 cards from Zone 1 -> Zone 2 (Wait Zone, max 5)
  promoteReadyZone1Cards(ctx, 'player', state.players.player);
  promoteReadyZone1Cards(ctx, 'enemy', state.players.enemy);

  return { state, events };
}

export function stepPvpTurn(
  state: PvpBattleState,
  action: PvpTurnAction
): PvpBattleState {
  return stepPvpTurnDetailed(state, action).state;
}

export function getPvpBattleSummary(state: PvpBattleState): BattleSummary {
  return getBattleSummary(state as unknown as BattleState);
}

export interface PvpLoadoutValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates an incoming rival PvP loadout on Stage 2 Lock-In before entering Stage 3 Duel.
 * Checks hero level, deck slots, cost cap, card IDs/levels, exact hero max HP, and powerups.
 */
export function validatePvpLoadout(loadout: unknown): PvpLoadoutValidationResult {
  const errors: string[] = [];

  if (!loadout || typeof loadout !== 'object') {
    return { valid: false, errors: ['Loadout payload is missing or invalid.'] };
  }

  const candidate = loadout as Partial<PvpPlayerConfig>;

  if (typeof candidate.name !== 'string' || candidate.name.trim().length === 0) {
    errors.push('Hero name must be a non-empty string.');
  }

  const level = candidate.level;
  const validLevel =
    typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= MAX_HERO_LEVEL;

  if (!validLevel) {
    errors.push(`Hero level must be an integer between 1 and ${MAX_HERO_LEVEL}.`);
  }

  if (validLevel) {
    const expectedMaxHp = getHeroMaxHp(level);
    if (
      typeof candidate.maxHp !== 'number' ||
      !Number.isInteger(candidate.maxHp) ||
      candidate.maxHp !== expectedMaxHp
    ) {
      errors.push(
        `Hero Max HP (${String(candidate.maxHp)}) does not match Lv ${level} (${expectedMaxHp}).`
      );
    }
  } else if (typeof candidate.maxHp !== 'number' || !Number.isInteger(candidate.maxHp)) {
    errors.push('Hero Max HP must be an integer.');
  }

  if (!Array.isArray(candidate.deck) || candidate.deck.length === 0) {
    errors.push('War Deck must contain at least 1 card.');
  } else {
    const maxSlots = validLevel ? getMaxDeckSlots(level) : 0;
    const maxCost = validLevel ? getMaxDeckCost(level) : 0;

    if (validLevel && candidate.deck.length > maxSlots) {
      errors.push(`War Deck exceeds slot limit (${candidate.deck.length}/${maxSlots}).`);
    }

    const seenInstanceIds = new Set<string>();
    let totalCost = 0;

    for (let i = 0; i < candidate.deck.length; i++) {
      const entry = candidate.deck[i] as Partial<PvpPlayerConfig['deck'][number]> | null | undefined;
      if (!entry || typeof entry !== 'object') {
        errors.push(`Deck entry #${i + 1} is malformed.`);
        continue;
      }

      if (typeof entry.instanceId !== 'string' || entry.instanceId.trim().length === 0) {
        errors.push(`Deck entry #${i + 1} is missing a valid instanceId.`);
      } else if (seenInstanceIds.has(entry.instanceId)) {
        errors.push(`Duplicate card instanceId "${entry.instanceId}" in deck.`);
      } else {
        seenInstanceIds.add(entry.instanceId);
      }

      const def = typeof entry.cardId === 'string' ? CARD_BY_ID[entry.cardId] : undefined;
      if (!def) {
        errors.push(`Unknown card ID "${String(entry.cardId)}" in deck.`);
      } else {
        totalCost += def.cost;
      }

      if (
        typeof entry.level !== 'number' ||
        !Number.isInteger(entry.level) ||
        entry.level < 0 ||
        entry.level > MAX_CARD_LEVEL
      ) {
        errors.push(
          `Card "${String(entry.cardId)}" has invalid level (${String(entry.level)}); must be 0–${MAX_CARD_LEVEL}.`
        );
      }
    }

    if (validLevel && totalCost > maxCost) {
      errors.push(`War Deck exceeds cost cap (${totalCost}/${maxCost}).`);
    }
  }

  if (!Array.isArray(candidate.powerups)) {
    errors.push('Powerups must be an array.');
  } else {
    if (candidate.powerups.length > PVP_MAX_POWERUPS) {
      errors.push(
        `Powerups exceed cap (${candidate.powerups.length}/${PVP_MAX_POWERUPS}).`
      );
    }
    for (const pwId of candidate.powerups) {
      if (typeof pwId !== 'string' || !PVP_POWERUP_BY_ID[pwId]) {
        errors.push(`Unknown powerup ID "${String(pwId)}".`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function serializeUnitForHash(u: BattleCardUnit | null): unknown {
  if (!u) return null;
  const sortedStatuses = Object.keys(u.statuses)
    .sort()
    .map((k) => [k, u.statuses[k as StatusKey]]);
  return [
    u.instanceId,
    u.definitionId,
    u.level,
    u.owner,
    u.zone,
    u.currentCD,
    u.baseAtk,
    u.currentAtk,
    u.atkModifier,
    u.hpModifier,
    u.maxHp,
    u.currentHp,
    u.shield,
    u.resurrected,
    u.quickStrikeFired,
    sortedStatuses,
    u.burnDamage ?? 0,
    u.burnSourceId ?? '',
    u.poisonSourceId ?? '',
  ];
}

function serializePlayerForHash(ps: PvpPlayerState): unknown {
  return [
    ps.level,
    ps.maxHp,
    ps.currentHp,
    ps.fatigueTurns,
    ps.reserveDeck.map(serializeUnitForHash),
    ps.deck.map(serializeUnitForHash),
    ps.hand.map(serializeUnitForHash),
    ps.battlefield.map(serializeUnitForHash),
    ps.cemetery.map(serializeUnitForHash),
    ps.exile.map(serializeUnitForHash),
    ps.powerups.map((p) => [p.instanceId, p.powerupId, p.used]),
  ];
}

/**
 * Pure, deterministic 64-bit (dual FNV-1a) state hash of `PvpBattleState`
 * used to verify lockstep synchronization after every turn.
 */
export function hashPvpBattleState(state: PvpBattleState): string {
  const canonical = JSON.stringify([
    state.turn,
    state.activePlayer,
    state.firstPlayer,
    state.rngState,
    state.winner,
    serializePlayerForHash(state.players.player),
    serializePlayerForHash(state.players.enemy),
  ]);

  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
