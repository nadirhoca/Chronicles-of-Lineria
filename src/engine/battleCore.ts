import type { BattleCardStats, BattleCardUnit } from '../types/game';
import {
  applyDamageToUnit,
  findUnitByInstanceId,
  type BattleContext,
  type StatusKey,
} from './skillResolver';

export const DEFAULT_BURN_DAMAGE = 50;
export const DEFAULT_POISON_DAMAGE = 40;
export const FATIGUE_START_TURN = 12;

export function cloneBattleUnit(unit: BattleCardUnit): BattleCardUnit {
  return {
    ...unit,
    statuses: { ...unit.statuses },
  };
}

export function cloneBattleStatsMap(
  stats?: Record<string, BattleCardStats>
): Record<string, BattleCardStats> {
  const cloned: Record<string, BattleCardStats> = {};
  if (stats) {
    for (const [k, v] of Object.entries(stats)) {
      cloned[k] = { ...v };
    }
  }
  return cloned;
}

/**
 * Scaling flat Fatigue PURE damage starting Turn 12: 150 + (fatigueTurns * 50).
 */
export function getFatigueDamage(fatigueTurns: number): number {
  return 150 + fatigueTurns * 50;
}

const END_OF_TURN_STATUS_KEYS: readonly StatusKey[] = [
  'burn',
  'poison',
  'frozen',
  'trapped',
  'paralyzed',
  'silenced',
];

/**
 * Applies end-of-turn Burn/Poison DOT ticks and decrements all active status durations
 * for the active side's battlefield units. Shared by both Campaign and 3-Zone PvP engines.
 */
export function tickEndOfTurnStatuses(
  ctx: BattleContext,
  units: ReadonlyArray<BattleCardUnit | null>,
  burnDefaultDamage = DEFAULT_BURN_DAMAGE,
  poisonDefaultDamage = DEFAULT_POISON_DAMAGE
): void {
  for (const unit of units) {
    if (!unit || unit.currentHp <= 0) continue;

    if (unit.statuses.burn && unit.statuses.burn > 0) {
      const burnDmg = unit.burnDamage ?? burnDefaultDamage;
      const burnCaster = findUnitByInstanceId(ctx.state, unit.burnSourceId);
      applyDamageToUnit(ctx, unit, burnDmg, 'pure', 'system', {
        caster: burnCaster,
        sourceLabel: 'Burn',
      });
    }

    if (unit.currentHp > 0 && unit.statuses.poison && unit.statuses.poison > 0) {
      const poisonCaster = findUnitByInstanceId(ctx.state, unit.poisonSourceId);
      applyDamageToUnit(ctx, unit, poisonDefaultDamage, 'pure', 'system', {
        caster: poisonCaster,
        sourceLabel: 'Poison',
      });
    }

    for (const key of END_OF_TURN_STATUS_KEYS) {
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
}
