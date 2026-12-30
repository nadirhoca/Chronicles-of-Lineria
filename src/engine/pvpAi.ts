import { CARDS, getCard, statsAtLevel } from '../data';
import { getHeroMaxHp, getMaxDeckCost, getMaxDeckSlots } from './heroProgression';
import { PVP_POWERUPS } from '../data/pvpPowerups';
import { nextInt, shuffle } from './rng';
import {
  PVP_ARENA_SLOTS,
  type PvpBattleState,
  type PvpDeploymentCommand,
  type PvpPlayerConfig,
  type PvpPowerupUse,
  type PvpTurnAction,
} from './pvpEngine';
import { opponentOf } from './skillResolver';

/**
 * Deterministically generates a valid AI Blitz loadout for Solo Practice vs. AI Blitz,
 * scaled to roughly match the player's Blitz Hero Level while respecting Cost & Slot caps.
 */
export function buildAiBlitzLoadout(seed: number, targetHeroLevel: number): PvpPlayerConfig {
  let rng = (seed ^ 0x51a7b3) | 0;
  const clampedLevel = Math.max(1, Math.min(20, Math.floor(targetHeroLevel)));
  const maxDeckSlots = getMaxDeckSlots(clampedLevel);
  const maxDeckCost = getMaxDeckCost(clampedLevel);
  const maxHp = getHeroMaxHp(clampedLevel);

  // Pool of 1-star to 4-star cards depending on Hero Level
  const maxStars = clampedLevel >= 7 ? 4 : clampedLevel >= 4 ? 3 : 2;
  const eligible = CARDS.filter((c) => c.stars <= maxStars);
  const shuffled = shuffle(eligible, rng);
  rng = shuffled.nextState;

  const deck: PvpPlayerConfig['deck'] = [];
  let costUsed = 0;

  for (const card of shuffled.value) {
    if (deck.length >= maxDeckSlots) break;
    if (costUsed + card.cost > maxDeckCost) continue;
    const lvlRoll = nextInt(rng, Math.min(6, clampedLevel + 1));
    rng = lvlRoll.nextState;
    deck.push({
      instanceId: `ai_card_${deck.length + 1}`,
      cardId: card.id,
      level: lvlRoll.value,
    });
    costUsed += card.cost;
  }

  // Fallback to ensure at least 3 starter cards
  if (deck.length === 0) {
    deck.push(
      { instanceId: 'ai_card_1', cardId: 'k1_squire', level: 1 },
      { instanceId: 'ai_card_2', cardId: 'e1_goblin', level: 1 },
      { instanceId: 'ai_card_3', cardId: 'a2_falconer', level: 1 }
    );
  }

  // Pick 2 tactical powerups deterministically
  const shuffledPowerups = shuffle([...PVP_POWERUPS], rng);
  const powerups = shuffledPowerups.value.slice(0, 2).map((p) => p.id);

  return {
    name: 'Iron Vanguard AI',
    level: clampedLevel,
    maxHp,
    deck,
    powerups,
  };
}

/**
 * Pure, deterministic heuristic AI for choosing a manual 3-Zone PvP turn action.
 * Never mutates state and never uses Math.random or Date.now.
 */
export function chooseAiPvpTurnAction(state: PvpBattleState): PvpTurnAction {
  const side = state.activePlayer;
  const oppSide = opponentOf(side);
  const self = state.players[side];
  const opp = state.players[oppSide];

  const emptySlots: number[] = [];
  for (let i = 0; i < PVP_ARENA_SLOTS; i++) {
    if (self.battlefield[i] === null) emptySlots.push(i);
  }

  let powerupUse: PvpPowerupUse | undefined;
  let maxDeploys = 1;

  const unusedPowerups = self.powerups.filter((p) => !p.used);

  // 1. Heal Hero if hurt enough to get strong value from Warden's Mend
  const mend = unusedPowerups.find((p) => p.powerupId === 'wardens_mend');
  if (mend && self.maxHp - self.currentHp >= 350) {
    powerupUse = { powerupInstanceId: mend.instanceId };
  }

  // 2. Tactical Overdrive if >= 2 ready cards and >= 2 open Arena slots
  if (!powerupUse) {
    const overdrive = unusedPowerups.find((p) => p.powerupId === 'tactical_overdrive');
    if (overdrive && self.hand.length >= 2 && emptySlots.length >= 2) {
      powerupUse = { powerupInstanceId: overdrive.instanceId };
      maxDeploys = 2;
    }
  }

  // 3. Iron Ward on highest-ATK ally facing an enemy
  if (!powerupUse) {
    const ward = unusedPowerups.find((p) => p.powerupId === 'iron_ward');
    if (ward) {
      const livingAllies = self.battlefield
        .map((u, idx) => ({ u, idx }))
        .filter((x) => x.u !== null && x.u.currentHp > 0);
      if (livingAllies.length > 0) {
        livingAllies.sort((a, b) => {
          const aFacing = opp.battlefield[a.idx] ? 1 : 0;
          const bFacing = opp.battlefield[b.idx] ? 1 : 0;
          if (bFacing !== aFacing) return bFacing - aFacing;
          return (b.u!.currentAtk + b.u!.currentHp * 0.2) - (a.u!.currentAtk + a.u!.currentHp * 0.2);
        });
        powerupUse = {
          powerupInstanceId: ward.instanceId,
          targetInstanceId: livingAllies[0].u!.instanceId,
        };
      }
    }
  }

  // 4. Chronos Spark on highest-impact cooling card in Zone 1
  if (!powerupUse) {
    const spark = unusedPowerups.find((p) => p.powerupId === 'chronos_spark');
    const cooling = self.deck.filter((u) => u.currentCD > 0);
    if (spark && cooling.length > 0 && self.hand.length < 5) {
      const sortedCooling = [...cooling].sort((a, b) => {
        const aReadyNow = a.currentCD <= 2 ? 1 : 0;
        const bReadyNow = b.currentCD <= 2 ? 1 : 0;
        if (bReadyNow !== aReadyNow) return bReadyNow - aReadyNow;
        return getCard(b.definitionId).stars - getCard(a.definitionId).stars;
      });
      powerupUse = {
        powerupInstanceId: spark.instanceId,
        targetInstanceId: sortedCooling[0].instanceId,
      };
    }
  }

  // 5. Choose up to `maxDeploys` cards from Wait Zone and assign best empty slots
  const deployments: PvpDeploymentCommand[] = [];
  if (self.hand.length > 0 && emptySlots.length > 0) {
    // Score hand cards by stats + stars
    const rankedHand = [...self.hand].sort((a, b) => {
      const ca = getCard(a.definitionId);
      const cb = getCard(b.definitionId);
      const sa = statsAtLevel(ca, a.level);
      const sb = statsAtLevel(cb, b.level);
      const scoreA = sa.atk * 1.4 + sa.hp * 0.5 + ca.stars * 80;
      const scoreB = sb.atk * 1.4 + sb.hp * 0.5 + cb.stars * 80;
      return scoreB - scoreA;
    });

    // Prioritize blocking unblocked enemy units (highest ATK first), then center/left open lanes
    const rankedSlots = [...emptySlots].sort((a, b) => {
      const oppA = opp.battlefield[a];
      const oppB = opp.battlefield[b];
      const threatA = oppA && oppA.currentHp > 0 ? oppA.currentAtk + 500 : 0;
      const threatB = oppB && oppB.currentHp > 0 ? oppB.currentAtk + 500 : 0;
      if (threatB !== threatA) return threatB - threatA;
      return a - b;
    });

    const deployCount = Math.min(maxDeploys, rankedHand.length, rankedSlots.length);
    for (let i = 0; i < deployCount; i++) {
      deployments.push({
        instanceId: rankedHand[i].instanceId,
        slotIndex: rankedSlots[i],
      });
    }
  }

  return {
    actor: side,
    deployments,
    ...(powerupUse ? { powerupUse } : {}),
  };
}
