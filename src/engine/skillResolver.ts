import type {
  BattleCardStats,
  BattleCardUnit,
  BattleLogEntry,
  CardDefinition,
  CardSkillSlot,
  DamageType,
  Faction,
} from '../types/game';
import { getCard, statsAtLevel, unlockedSkills } from '../data';
import { nextInt, pickRandom, rollChance } from './rng';

export type BattleSide = 'player' | 'enemy';

export type BattlefieldSlot = BattleCardUnit | null;

/**
 * Shared structural player state accepted by `skillResolver` for both Campaign (`BattleCardUnit[]`)
 * and 3-Zone PvP (`Array<BattleCardUnit | null>`) without unsafe type assertions.
 */
export interface SimPlayerState {
  name: string;
  level: number;
  maxHp: number;
  currentHp: number;
  fatigueTurns?: number;
  deck: BattleCardUnit[];
  hand: BattleCardUnit[];
  battlefield: BattlefieldSlot[];
  cemetery: BattleCardUnit[];
  exile: BattleCardUnit[];
}

export interface SimBattleState {
  turn: number;
  activePlayer: BattleSide;
  rngState: number;
  players: {
    player: SimPlayerState;
    enemy: SimPlayerState;
  };
  log: BattleLogEntry[];
  winner: BattleSide | null;
  stats?: Record<string, BattleCardStats>;
}

export type StatusKey = 'burn' | 'poison' | 'frozen' | 'trapped' | 'paralyzed' | 'silenced';

export interface BattleVisualEvent {
  type:
    | 'deploy'
    | 'attack'
    | 'hero_attack'
    | 'damage'
    | 'hero_damage'
    | 'heal'
    | 'hero_heal'
    | 'dodge'
    | 'immune'
    | 'reflect'
    | 'counter'
    | 'shield'
    | 'status'
    | 'buff'
    | 'debuff'
    | 'death'
    | 'exile'
    | 'resurrect'
    | 'fatigue';
  actorSide: BattleSide | 'system';
  sourceInstanceId?: string;
  targetInstanceId?: string;
  targetSide?: BattleSide;
  label: string;
  amount?: number;
  damageType?: DamageType;
}

export interface BattleContext {
  state: SimBattleState;
  events: BattleVisualEvent[];
  banishedIds: Set<string>;
  /** Preserve fixed 5-slot Arena positions (0..4) without compacting on death (3-Zone PvP). */
  positionalSlots?: boolean;
  /** Route cd_haste / cd_delay and resurrection to Zone 1 (deck cooling queue) instead of hand (3-Zone PvP). */
  cdTargetsDeckQueue?: boolean;
}

export function opponentOf(side: BattleSide): BattleSide {
  return side === 'player' ? 'enemy' : 'player';
}

export function getUnitCard(unit: BattleCardUnit): CardDefinition {
  return getCard(unit.definitionId);
}

export function getUnitSkills(unit: BattleCardUnit): CardSkillSlot[] {
  return unlockedSkills(getUnitCard(unit), unit.level);
}

export function getSkillSlot(unit: BattleCardUnit, skillId: string): CardSkillSlot | undefined {
  return getUnitSkills(unit).find((s) => s.skillId === skillId);
}

export function hasSkill(unit: BattleCardUnit, skillId: string): boolean {
  return getSkillSlot(unit, skillId) !== undefined;
}

export function getSkillValue(unit: BattleCardUnit, skillId: string): number {
  return getSkillSlot(unit, skillId)?.value ?? 0;
}

export function pushLog(
  ctx: BattleContext,
  actor: BattleSide | 'system',
  message: string
): void {
  ctx.state.log.push({
    turn: ctx.state.turn,
    actor,
    message,
  });
}

function powerSkillForFaction(faction: Faction): string {
  return `${faction}_power`;
}

function guardSkillForFaction(faction: Faction): string {
  return `${faction}_guard`;
}

export function recalcAtk(unit: BattleCardUnit): void {
  unit.currentAtk = Math.max(0, unit.baseAtk + unit.atkModifier);
}

export interface ActiveAuraInfo {
  skillId: string;
  auraName: string;
  sourceInstanceId: string;
  sourceName: string;
  stat: 'ATK' | 'MAX HP';
  value: number;
}

/**
 * Pure helper returning all active faction *_power, cross-faction battle_hymn,
 * and faction *_guard auras currently affecting `unit` from its living allies.
 */
export function getActiveAurasForUnit(
  unit: BattleCardUnit,
  allies: Array<BattleCardUnit | null | undefined>
): ActiveAuraInfo[] {
  const faction = getUnitCard(unit).faction;
  const powerSkillId = powerSkillForFaction(faction);
  const guardSkillId = guardSkillForFaction(faction);
  const factionLabel = faction.charAt(0).toUpperCase() + faction.slice(1);
  const result: ActiveAuraInfo[] = [];

  for (const ally of allies) {
    if (!ally || ally.instanceId === unit.instanceId || ally.currentHp <= 0) continue;
    const allyName = getUnitCard(ally).name;

    const powerVal = getSkillValue(ally, powerSkillId);
    if (powerVal > 0) {
      result.push({
        skillId: powerSkillId,
        auraName: `${factionLabel} Power`,
        sourceInstanceId: ally.instanceId,
        sourceName: allyName,
        stat: 'ATK',
        value: powerVal,
      });
    }

    const hymnVal = getSkillValue(ally, 'battle_hymn');
    if (hymnVal > 0) {
      result.push({
        skillId: 'battle_hymn',
        auraName: 'Battle Hymn',
        sourceInstanceId: ally.instanceId,
        sourceName: allyName,
        stat: 'ATK',
        value: hymnVal,
      });
    }

    const guardVal = getSkillValue(ally, guardSkillId);
    if (guardVal > 0) {
      result.push({
        skillId: guardSkillId,
        auraName: `${factionLabel} Guard`,
        sourceInstanceId: ally.instanceId,
        sourceName: allyName,
        stat: 'MAX HP',
        value: guardVal,
      });
    }
  }

  return result;
}

function recordCardStat(
  state: SimBattleState,
  sourceUnit: BattleCardUnit | undefined,
  damageDelta: number,
  healDelta: number
): void {
  if (!sourceUnit) return;
  if (damageDelta <= 0 && healDelta <= 0) return;
  if (!state.stats) state.stats = {};
  const existing = state.stats[sourceUnit.instanceId];
  if (existing) {
    existing.damageDealt += damageDelta;
    existing.healingDone += healDelta;
  } else {
    state.stats[sourceUnit.instanceId] = {
      instanceId: sourceUnit.instanceId,
      definitionId: sourceUnit.definitionId,
      owner: sourceUnit.owner,
      damageDealt: damageDelta,
      healingDone: healDelta,
    };
  }
}

export function findUnitByInstanceId(
  state: SimBattleState,
  instanceId?: string
): BattleCardUnit | undefined {
  if (!instanceId) return undefined;
  for (const side of ['player', 'enemy'] as const) {
    const ps = state.players[side];
    for (const zone of [ps.battlefield, ps.hand, ps.cemetery, ps.exile, ps.deck]) {
      const found = zone.find((u): u is BattleCardUnit => u !== null && u.instanceId === instanceId);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Applies faction *_power and cross-faction battle_hymn ATK aura bonuses when `enteringUnit` enters `side.battlefield`.
 */
export function applyPowerAurasOnEnter(
  sideState: SimPlayerState,
  enteringUnit: BattleCardUnit
): void {
  const enterFaction = getUnitCard(enteringUnit).faction;
  const enterPowerSkill = powerSkillForFaction(enterFaction);

  for (const other of sideState.battlefield) {
    if (!other || other.instanceId === enteringUnit.instanceId) continue;
    const otherFaction = getUnitCard(other).faction;

    // Existing ally boosts entering unit (faction power + battle_hymn)
    const bonusToEntering =
      getSkillValue(other, enterPowerSkill) + getSkillValue(other, 'battle_hymn');
    if (bonusToEntering > 0) {
      enteringUnit.atkModifier += bonusToEntering;
    }

    // Entering unit boosts existing ally (faction power + battle_hymn)
    const bonusToOther =
      getSkillValue(enteringUnit, powerSkillForFaction(otherFaction)) +
      getSkillValue(enteringUnit, 'battle_hymn');
    if (bonusToOther > 0) {
      other.atkModifier += bonusToOther;
      recalcAtk(other);
    }
  }

  recalcAtk(enteringUnit);
}

/**
 * Removes faction *_power and battle_hymn ATK aura bonuses provided by `leavingUnit` when it leaves the Battlefield.
 */
export function removePowerAurasOnLeave(
  sideState: SimPlayerState,
  leavingUnit: BattleCardUnit
): void {
  for (const other of sideState.battlefield) {
    if (!other || other.instanceId === leavingUnit.instanceId) continue;
    const otherFaction = getUnitCard(other).faction;
    const bonusProvided =
      getSkillValue(leavingUnit, powerSkillForFaction(otherFaction)) +
      getSkillValue(leavingUnit, 'battle_hymn');
    if (bonusProvided > 0) {
      other.atkModifier -= bonusProvided;
      recalcAtk(other);
    }
  }
}

/**
 * Synchronizes all faction *_guard HP auras on `sideState.battlefield`.
 * Adding guard aura increases both maxHp and currentHp.
 * Removing guard aura removes bonus maxHp and clamps surviving currentHp to [1, maxHp].
 */
export function syncGuardAuras(sideState: SimPlayerState): void {
  for (const unit of sideState.battlefield) {
    if (!unit) continue;
    const faction = getUnitCard(unit).faction;
    const guardSkillId = guardSkillForFaction(faction);
    let desiredGuard = 0;

    for (const other of sideState.battlefield) {
      if (!other || other.instanceId === unit.instanceId) continue;
      desiredGuard += getSkillValue(other, guardSkillId);
    }

    const delta = desiredGuard - unit.hpModifier;
    if (delta !== 0) {
      unit.hpModifier = desiredGuard;
      unit.maxHp = Math.max(1, unit.maxHp + delta);
      if (unit.currentHp > 0) {
        if (delta > 0) {
          unit.currentHp += delta;
        } else {
          unit.currentHp = Math.max(1, Math.min(unit.currentHp, unit.maxHp));
        }
      }
    }
  }
}

const CONTROL_STATUSES: ReadonlySet<StatusKey> = new Set([
  'frozen',
  'trapped',
  'paralyzed',
  'silenced',
]);

export function applyStatus(
  ctx: BattleContext,
  target: BattleCardUnit,
  status: StatusKey,
  duration: number,
  sourceSide: BattleSide,
  burnDamage?: number,
  sourceUnit?: BattleCardUnit
): boolean {
  if (target.currentHp <= 0) return false;
  const targetCard = getUnitCard(target);
  const targetName = targetCard.name;

  if (hasSkill(target, 'immunity')) {
    pushLog(ctx, target.owner, `${targetName} resists ${status} with Arcane Immunity.`);
    ctx.events.push({
      type: 'immune',
      actorSide: target.owner,
      targetInstanceId: target.instanceId,
      label: 'IMMUNE!',
    });
    return false;
  }

  // Legendary Resolve: 5★ cards have a 50% chance to resist control statuses
  if (targetCard.stars === 5 && CONTROL_STATUSES.has(status)) {
    const roll = rollChance(ctx.state.rngState, 50);
    ctx.state.rngState = roll.nextState;
    if (roll.value) {
      pushLog(ctx, target.owner, `${targetName} resists ${status} with Legendary Resolve!`);
      ctx.events.push({
        type: 'immune',
        actorSide: target.owner,
        targetInstanceId: target.instanceId,
        label: 'RESOLVE!',
      });
      return false;
    }
  }

  const prev = target.statuses[status] ?? 0;
  target.statuses[status] = Math.max(prev, duration);
  if (status === 'burn') {
    const prevBurn = target.burnDamage ?? 0;
    const incomingBurn = burnDamage ?? 50;
    if (incomingBurn >= prevBurn) {
      target.burnDamage = incomingBurn;
      if (sourceUnit && (incomingBurn > prevBurn || duration >= prev || !target.burnSourceId)) {
        target.burnSourceId = sourceUnit.instanceId;
      }
    }
  } else if (status === 'poison') {
    if (sourceUnit && (duration >= prev || !target.poisonSourceId)) {
      target.poisonSourceId = sourceUnit.instanceId;
    }
  }
  pushLog(
    ctx,
    sourceSide,
    status === 'burn'
      ? `${targetName} is afflicted with burn (${target.statuses[status]}t, ${target.burnDamage} dmg/t).`
      : `${targetName} is afflicted with ${status} (${target.statuses[status]}t).`
  );
  ctx.events.push({
    type: 'status',
    actorSide: sourceSide,
    targetInstanceId: target.instanceId,
    label: status.toUpperCase(),
  });
  return true;
}

export function healUnit(
  ctx: BattleContext,
  target: BattleCardUnit,
  amount: number,
  actorSide: BattleSide,
  sourceLabel?: string,
  sourceUnit?: BattleCardUnit
): number {
  if (target.currentHp <= 0 || amount <= 0) return 0;
  const before = target.currentHp;
  target.currentHp = Math.min(target.maxHp, target.currentHp + amount);
  const healed = target.currentHp - before;
  if (healed > 0) {
    recordCardStat(ctx.state, sourceUnit, 0, healed);
    const name = getUnitCard(target).name;
    pushLog(
      ctx,
      actorSide,
      sourceLabel
        ? `${sourceLabel} heals ${name} for +${healed} HP.`
        : `${name} recovers +${healed} HP.`
    );
    ctx.events.push({
      type: 'heal',
      actorSide,
      sourceInstanceId: sourceUnit?.instanceId,
      targetInstanceId: target.instanceId,
      label: `+${healed}`,
      amount: healed,
    });
  }
  return healed;
}

export function damageHero(
  ctx: BattleContext,
  targetSide: BattleSide,
  amount: number,
  actorSide: BattleSide | 'system',
  damageType: DamageType,
  reason: string,
  sourceInstanceId?: string
): number {
  if (amount <= 0) return 0;
  const hero = ctx.state.players[targetSide];
  const before = hero.currentHp;
  hero.currentHp = Math.max(0, hero.currentHp - amount);
  const actual = before - hero.currentHp;
  if (actual > 0 && sourceInstanceId) {
    recordCardStat(ctx.state, findUnitByInstanceId(ctx.state, sourceInstanceId), actual, 0);
  }

  pushLog(
    ctx,
    actorSide,
    `${reason} deals ${actual} ${damageType.toUpperCase()} damage to ${hero.name} (${hero.currentHp}/${hero.maxHp} HP).`
  );
  ctx.events.push({
    type: damageType === 'pure' && actorSide === 'system' ? 'fatigue' : 'hero_damage',
    actorSide,
    sourceInstanceId,
    targetSide,
    label: `-${actual}`,
    amount: actual,
    damageType,
  });

  if (hero.currentHp <= 0 && !ctx.state.winner) {
    ctx.state.winner = opponentOf(targetSide);
    pushLog(ctx, 'system', `${hero.name} has fallen! ${ctx.state.players[ctx.state.winner].name} wins!`);
  }

  return actual;
}

export interface DamageResult {
  hpDamage: number;
  shieldAbsorbed: number;
  dodged: boolean;
  immune: boolean;
}

export interface ApplyDamageOptions {
  allowDodge?: boolean;
  isReflection?: boolean;
  deferOnDamaged?: boolean;
  caster?: BattleCardUnit;
  sourceLabel?: string;
}

export function applyDamageToUnit(
  ctx: BattleContext,
  defender: BattleCardUnit,
  rawAmount: number,
  damageType: DamageType,
  actorSide: BattleSide | 'system',
  options: ApplyDamageOptions = {}
): DamageResult {
  if (defender.currentHp <= 0 || rawAmount <= 0) {
    return { hpDamage: 0, shieldAbsorbed: 0, dodged: false, immune: false };
  }

  const defenderName = getUnitCard(defender).name;
  let dmg = rawAmount;

  if (damageType === 'physical') {
    if (options.allowDodge !== false) {
      const dodgePct = getSkillValue(defender, 'dodge');
      if (dodgePct > 0) {
        const roll = rollChance(ctx.state.rngState, dodgePct);
        ctx.state.rngState = roll.nextState;
        if (roll.value) {
          pushLog(ctx, defender.owner, `${defenderName} dodges the attack!`);
          ctx.events.push({
            type: 'dodge',
            actorSide: defender.owner,
            targetInstanceId: defender.instanceId,
            label: 'DODGE!',
          });
          return { hpDamage: 0, shieldAbsorbed: 0, dodged: true, immune: false };
        }
      }
    }

    const parryVal = getSkillValue(defender, 'parry');
    if (parryVal > 0) {
      dmg = Math.max(0, dmg - parryVal);
    }
  } else if (damageType === 'magic') {
    if (hasSkill(defender, 'immunity')) {
      pushLog(ctx, defender.owner, `${defenderName} blocks magic damage with Arcane Immunity!`);
      ctx.events.push({
        type: 'immune',
        actorSide: defender.owner,
        targetInstanceId: defender.instanceId,
        label: 'IMMUNE!',
      });
      return { hpDamage: 0, shieldAbsorbed: 0, dodged: false, immune: true };
    }

    const magicShieldSlot = getSkillSlot(defender, 'magic_shield');
    if (magicShieldSlot && magicShieldSlot.value > 0) {
      dmg = Math.min(dmg, magicShieldSlot.value);
    }
  }
  // PURE ignores dodge, parry, magic_shield, immunity, reflection

  const shieldAbsorbed = Math.min(defender.shield, dmg);
  defender.shield -= shieldAbsorbed;
  const remaining = dmg - shieldAbsorbed;

  const beforeHp = defender.currentHp;
  defender.currentHp = Math.max(0, defender.currentHp - remaining);
  const hpDamage = beforeHp - defender.currentHp;
  if (hpDamage > 0 && options.caster) {
    recordCardStat(ctx.state, options.caster, hpDamage, 0);
  }

  const labelText =
    hpDamage > 0
      ? `-${hpDamage}`
      : shieldAbsorbed > 0
      ? `SHIELD -${shieldAbsorbed}`
      : '0';

  if (options.sourceLabel) {
    pushLog(
      ctx,
      actorSide,
      `${options.sourceLabel} hits ${defenderName} for ${hpDamage} ${damageType.toUpperCase()} dmg${
        shieldAbsorbed > 0 ? ` (${shieldAbsorbed} shielded)` : ''
      } (${defender.currentHp}/${defender.maxHp} HP).`
    );
  }

  ctx.events.push({
    type: 'damage',
    actorSide,
    sourceInstanceId: options.caster?.instanceId,
    targetInstanceId: defender.instanceId,
    label: labelText,
    amount: hpDamage,
    damageType,
  });

  // Trigger ON_DAMAGED effects for non-deferred damage (e.g. magic skills, pure skills, counterattack)
  if (!options.deferOnDamaged && hpDamage > 0) {
    // Reflection triggers when damaged by MAGIC skill (not reflected magic)
    if (damageType === 'magic' && !options.isReflection && options.caster && options.caster.currentHp > 0) {
      const reflectVal = getSkillValue(defender, 'reflection');
      if (reflectVal > 0) {
        const casterName = getUnitCard(options.caster).name;
        pushLog(ctx, defender.owner, `${defenderName}'s Reflection sends ${reflectVal} MAGIC back to ${casterName}!`);
        ctx.events.push({
          type: 'reflect',
          actorSide: defender.owner,
          sourceInstanceId: defender.instanceId,
          targetInstanceId: options.caster.instanceId,
          label: 'REFLECT!',
          amount: reflectVal,
        });
        applyDamageToUnit(ctx, options.caster, reflectVal, 'magic', defender.owner, {
          isReflection: true,
          caster: defender,
          sourceLabel: `${defenderName} (Reflection)`,
        });
      }
    }

    // Craze triggers only if defender survived
    if (defender.currentHp > 0) {
      triggerCraze(ctx, defender);
    }
  }

  return { hpDamage, shieldAbsorbed, dodged: false, immune: false };
}

export function triggerCraze(ctx: BattleContext, unit: BattleCardUnit): void {
  if (unit.currentHp <= 0) return;
  const crazeVal = getSkillValue(unit, 'craze');
  if (crazeVal > 0) {
    unit.atkModifier += crazeVal;
    recalcAtk(unit);
    const name = getUnitCard(unit).name;
    pushLog(ctx, unit.owner, `${name}'s Craze increases ATK by +${crazeVal} (now ${unit.currentAtk}).`);
    ctx.events.push({
      type: 'buff',
      actorSide: unit.owner,
      targetInstanceId: unit.instanceId,
      label: `+${crazeVal} ATK`,
      amount: crazeVal,
    });
  }
}

/**
 * Fires QUICK_STRIKE skills once immediately when a unit deploys onto the Battlefield.
 */
export function resolveQuickStrike(
  ctx: BattleContext,
  unit: BattleCardUnit,
  slotIndex: number
): void {
  if (unit.quickStrikeFired || unit.currentHp <= 0) return;
  unit.quickStrikeFired = true;

  const side = unit.owner;
  const oppSide = opponentOf(side);
  const myState = ctx.state.players[side];
  const oppState = ctx.state.players[oppSide];
  const unitName = getUnitCard(unit).name;

  for (const slot of getUnitSkills(unit)) {
    switch (slot.skillId) {
      case 'shield_wall': {
        const targets: BattleCardUnit[] = [];
        for (const idx of [slotIndex - 1, slotIndex, slotIndex + 1]) {
          const ally = myState.battlefield[idx];
          if (ally && ally.currentHp > 0) {
            targets.push(ally);
          }
        }
        for (const ally of targets) {
          ally.shield += slot.value;
          ctx.events.push({
            type: 'shield',
            actorSide: side,
            sourceInstanceId: unit.instanceId,
            targetInstanceId: ally.instanceId,
            label: `+${slot.value} SHD`,
            amount: slot.value,
          });
        }
        pushLog(
          ctx,
          side,
          `${unitName} activates Aegis Shield (+${slot.value} shield to ${targets.length} unit${targets.length === 1 ? '' : 's'}).`
        );
        break;
      }

      case 'mass_shield': {
        const livingAllies = myState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        for (const ally of livingAllies) {
          ally.shield += slot.value;
          ctx.events.push({
            type: 'shield',
            actorSide: side,
            sourceInstanceId: unit.instanceId,
            targetInstanceId: ally.instanceId,
            label: `+${slot.value} SHD`,
            amount: slot.value,
          });
        }
        pushLog(
          ctx,
          side,
          `${unitName} activates Divine Aegis (+${slot.value} shield to all ${livingAllies.length} ally unit${livingAllies.length === 1 ? '' : 's'}).`
        );
        break;
      }

      case 'trap': {
        const oppUnit = oppState.battlefield[slotIndex];
        if (oppUnit && oppUnit.currentHp > 0) {
          const roll = rollChance(ctx.state.rngState, slot.value);
          ctx.state.rngState = roll.nextState;
          if (roll.value) {
            applyStatus(ctx, oppUnit, 'trapped', 1, side);
          } else {
            pushLog(ctx, side, `${unitName}'s Stone Trap misses ${getUnitCard(oppUnit).name}.`);
          }
        }
        break;
      }

      case 'cd_haste': {
        const cdZone = ctx.cdTargetsDeckQueue ? myState.deck : myState.hand;
        if (cdZone.length > 0) {
          const candidates = cdZone.filter((c) => c.currentCD > 0);
          const pool = ctx.cdTargetsDeckQueue
            ? candidates
            : candidates.length > 0
            ? candidates
            : cdZone;
          const pick = pickRandom(pool, ctx.state.rngState);
          ctx.state.rngState = pick.nextState;
          if (pick.value) {
            const target = pick.value;
            const before = target.currentCD;
            target.currentCD = Math.max(0, target.currentCD - slot.value);
            pushLog(
              ctx,
              side,
              `${unitName}'s Gale Haste reduces ${getUnitCard(target).name}'s CD from ${before} to ${target.currentCD}.`
            );
          }
        }
        break;
      }

      case 'cd_delay': {
        const cdZone = ctx.cdTargetsDeckQueue ? oppState.deck : oppState.hand;
        if (cdZone.length > 0) {
          const candidates = ctx.cdTargetsDeckQueue
            ? cdZone.filter((c) => c.currentCD > 0)
            : cdZone;
          const pool = candidates.length > 0 ? candidates : cdZone;
          const pick = pickRandom(pool, ctx.state.rngState);
          ctx.state.rngState = pick.nextState;
          if (pick.value) {
            const target = pick.value;
            const before = target.currentCD;
            target.currentCD += slot.value;
            pushLog(
              ctx,
              side,
              `${unitName}'s Time Shackles delays ${getUnitCard(target).name}'s CD from ${before} to ${target.currentCD}.`
            );
          }
        }
        break;
      }

      default:
        break;
    }
  }
}

/**
 * Fires unlocked ACTIVE skills in unlock order (Lv 0 -> Lv 5 -> Lv 10) before Normal Attack.
 */
export function resolveActiveSkills(ctx: BattleContext, unit: BattleCardUnit): void {
  if (unit.currentHp <= 0 || ctx.state.winner) return;

  const side = unit.owner;
  const oppSide = opponentOf(side);
  const myState = ctx.state.players[side];
  const oppState = ctx.state.players[oppSide];
  const unitName = getUnitCard(unit).name;

  const skills = getUnitSkills(unit);

  for (const slot of skills) {
    if (unit.currentHp <= 0 || ctx.state.winner) return;
    const slotIndex = myState.battlefield.findIndex(
      (u) => u !== null && u.instanceId === unit.instanceId
    );
    if (slotIndex === -1) return;

    switch (slot.skillId) {
      case 'regeneration': {
        healUnit(ctx, unit, slot.value, side, `${unitName} (Regeneration)`, unit);
        break;
      }

      case 'healing': {
        const livingAllies = myState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (livingAllies.length > 0) {
          let target = livingAllies[0];
          let maxMissing = target.maxHp - target.currentHp;
          for (const ally of livingAllies) {
            const missing = ally.maxHp - ally.currentHp;
            if (missing > maxMissing) {
              maxMissing = missing;
              target = ally;
            }
          }
          if (maxMissing > 0) {
            healUnit(ctx, target, slot.value, side, `${unitName} (Healing)`, unit);
          }
        }
        break;
      }

      case 'prayer': {
        const before = myState.currentHp;
        myState.currentHp = Math.min(myState.maxHp, myState.currentHp + slot.value);
        const healed = myState.currentHp - before;
        if (healed > 0) {
          recordCardStat(ctx.state, unit, 0, healed);
          pushLog(
            ctx,
            side,
            `${unitName}'s Prayer restores +${healed} HP to ${myState.name} (${myState.currentHp}/${myState.maxHp} HP).`
          );
          ctx.events.push({
            type: 'hero_heal',
            actorSide: side,
            sourceInstanceId: unit.instanceId,
            targetSide: side,
            label: `+${healed}`,
            amount: healed,
          });
        }
        break;
      }

      case 'mass_heal': {
        const livingAllies = myState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        for (const ally of livingAllies) {
          healUnit(ctx, ally, slot.value, side, `${unitName} (Mass Heal)`, unit);
        }
        const heroHealAmt = Math.round(slot.value / 2);
        const before = myState.currentHp;
        myState.currentHp = Math.min(myState.maxHp, myState.currentHp + heroHealAmt);
        const healed = myState.currentHp - before;
        if (healed > 0) {
          recordCardStat(ctx.state, unit, 0, healed);
          pushLog(
            ctx,
            side,
            `${unitName}'s Mass Heal restores +${healed} HP to ${myState.name} (${myState.currentHp}/${myState.maxHp} HP).`
          );
          ctx.events.push({
            type: 'hero_heal',
            actorSide: side,
            sourceInstanceId: unit.instanceId,
            targetSide: side,
            label: `+${healed}`,
            amount: healed,
          });
        }
        break;
      }

      case 'cleanse': {
        const livingAllies = myState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        let cleansedCount = 0;
        for (const ally of livingAllies) {
          if (Object.keys(ally.statuses).length > 0) {
            ally.statuses = {};
            delete ally.burnDamage;
            delete ally.burnSourceId;
            delete ally.poisonSourceId;
            cleansedCount += 1;
            ctx.events.push({
              type: 'buff',
              actorSide: side,
              sourceInstanceId: unit.instanceId,
              targetInstanceId: ally.instanceId,
              label: 'CLEANSE',
            });
          }
          healUnit(ctx, ally, slot.value, side, `${unitName} (Purify)`, unit);
        }
        if (cleansedCount > 0) {
          pushLog(
            ctx,
            side,
            `${unitName}'s Purify cleanses negative statuses from ${cleansedCount} ally unit${cleansedCount === 1 ? '' : 's'}.`
          );
        }
        break;
      }

      case 'fireball': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          const pick = pickRandom(enemies, ctx.state.rngState);
          ctx.state.rngState = pick.nextState;
          const target = pick.value;
          if (target) {
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Fireball)`,
            });
            if (!res.immune && target.currentHp > 0) {
              const burnRoll = rollChance(ctx.state.rngState, 30);
              ctx.state.rngState = burnRoll.nextState;
              if (burnRoll.value) {
                applyStatus(ctx, target, 'burn', 2, side, 50, unit);
              }
            }
            resolveDeaths(ctx);
          }
        }
        break;
      }

      case 'lightning_chain': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          // Pick up to 3 distinct enemies deterministically
          const pool = [...enemies];
          const chosen: BattleCardUnit[] = [];
          const count = Math.min(3, pool.length);
          for (let i = 0; i < count; i++) {
            const pick = nextInt(ctx.state.rngState, pool.length);
            ctx.state.rngState = pick.nextState;
            chosen.push(pool.splice(pick.value, 1)[0]);
          }
          for (const target of chosen) {
            if (unit.currentHp <= 0) break;
            if (target.currentHp <= 0) continue;
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Lightning Chain)`,
            });
            if (!res.immune && target.currentHp > 0) {
              const paraRoll = rollChance(ctx.state.rngState, 25);
              ctx.state.rngState = paraRoll.nextState;
              if (paraRoll.value) {
                applyStatus(ctx, target, 'paralyzed', 1, side);
              }
            }
          }
          resolveDeaths(ctx);
        }
        break;
      }

      case 'iceball': {
        const targets: BattleCardUnit[] = [];
        for (const idx of [slotIndex - 1, slotIndex, slotIndex + 1]) {
          const enemy = oppState.battlefield[idx];
          if (enemy && enemy.currentHp > 0) {
            targets.push(enemy);
          }
        }
        if (targets.length > 0) {
          for (const target of targets) {
            if (unit.currentHp <= 0) break;
            if (target.currentHp <= 0) continue;
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Nova Frost)`,
            });
            if (!res.immune && target.currentHp > 0) {
              const freezeRoll = rollChance(ctx.state.rngState, 35);
              ctx.state.rngState = freezeRoll.nextState;
              if (freezeRoll.value) {
                applyStatus(ctx, target, 'frozen', 1, side);
              }
            }
          }
          resolveDeaths(ctx);
        }
        break;
      }

      case 'snipe': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          let target = enemies[0];
          for (const enemy of enemies) {
            if (enemy.currentHp < target.currentHp) {
              target = enemy;
            }
          }
          applyDamageToUnit(ctx, target, slot.value, 'pure', side, {
            caster: unit,
            sourceLabel: `${unitName} (Snipe)`,
          });
          resolveDeaths(ctx);
        }
        break;
      }

      case 'poison_cloud': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          for (const target of enemies) {
            if (unit.currentHp <= 0) break;
            if (target.currentHp <= 0) continue;
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Toxic Cloud)`,
            });
            if (!res.immune && target.currentHp > 0) {
              applyStatus(ctx, target, 'poison', 2, side, undefined, unit);
            }
          }
          resolveDeaths(ctx);
        }
        break;
      }

      case 'curse': {
        damageHero(ctx, oppSide, slot.value, side, 'pure', `${unitName} (Curse)`, unit.instanceId);
        break;
      }

      case 'silence': {
        const oppUnit = oppState.battlefield[slotIndex];
        if (oppUnit && oppUnit.currentHp > 0) {
          const roll = rollChance(ctx.state.rngState, slot.value);
          ctx.state.rngState = roll.nextState;
          if (roll.value) {
            applyStatus(ctx, oppUnit, 'silenced', 1, side);
          } else {
            pushLog(ctx, side, `${unitName}'s Silence misses ${getUnitCard(oppUnit).name}.`);
          }
        }
        break;
      }

      case 'meteor_storm': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          for (const target of enemies) {
            if (unit.currentHp <= 0) break;
            if (target.currentHp <= 0) continue;
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Meteor Storm)`,
            });
            if (!res.immune && target.currentHp > 0) {
              const burnRoll = rollChance(ctx.state.rngState, 30);
              ctx.state.rngState = burnRoll.nextState;
              if (burnRoll.value) {
                applyStatus(ctx, target, 'burn', 2, side, 60, unit);
              }
            }
          }
          resolveDeaths(ctx);
        }
        break;
      }

      case 'chain_tempest': {
        const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
        if (enemies.length > 0) {
          for (const target of enemies) {
            if (unit.currentHp <= 0) break;
            if (target.currentHp <= 0) continue;
            const res = applyDamageToUnit(ctx, target, slot.value, 'magic', side, {
              caster: unit,
              sourceLabel: `${unitName} (Tempest Wrath)`,
            });
            if (!res.immune && target.currentHp > 0) {
              const paraRoll = rollChance(ctx.state.rngState, 30);
              ctx.state.rngState = paraRoll.nextState;
              if (paraRoll.value) {
                applyStatus(ctx, target, 'paralyzed', 1, side);
              }
            }
          }
          resolveDeaths(ctx);
        }
        break;
      }

      default:
        break;
    }
  }
}

/**
 * Resolves a Normal Attack following GAME_SPEC.md §2 exact Normal Attack Resolution Order.
 */
export function resolveNormalAttack(ctx: BattleContext, attacker: BattleCardUnit): void {
  if (attacker.currentHp <= 0 || ctx.state.winner) return;

  const side = attacker.owner;
  const oppSide = opponentOf(side);
  const myState = ctx.state.players[side];
  const oppState = ctx.state.players[oppSide];
  const slotIndex = myState.battlefield.findIndex(
    (u) => u !== null && u.instanceId === attacker.instanceId
  );
  if (slotIndex === -1) return;

  const attackerName = getUnitCard(attacker).name;
  const defender = oppState.battlefield[slotIndex];

  if (!defender || defender.currentHp <= 0) {
    // Unblocked direct strike against opposing Hero
    ctx.events.push({
      type: 'hero_attack',
      actorSide: side,
      sourceInstanceId: attacker.instanceId,
      targetSide: oppSide,
      label: `ATK ${attacker.currentAtk}`,
      amount: attacker.currentAtk,
    });

    const dmgDealt = damageHero(
      ctx,
      oppSide,
      attacker.currentAtk,
      side,
      'physical',
      `${attackerName} strikes unblocked`,
      attacker.instanceId
    );

    const bloodsuckerPct = getSkillValue(attacker, 'bloodsucker');
    if (bloodsuckerPct > 0 && dmgDealt > 0) {
      const healAmt = Math.round((dmgDealt * bloodsuckerPct) / 100);
      healUnit(ctx, attacker, healAmt, side, `${attackerName} (Bloodsucker)`, attacker);
    }
    return;
  }

  // Opposing card exists — execute exact 7-step Normal Attack Resolution Order
  const defenderName = getUnitCard(defender).name;
  const defenderWasFullHp = defender.currentHp === defender.maxHp;

  ctx.events.push({
    type: 'attack',
    actorSide: side,
    sourceInstanceId: attacker.instanceId,
    targetInstanceId: defender.instanceId,
    label: `ATK ${attacker.currentAtk}`,
    amount: attacker.currentAtk,
  });

  // Steps 1-4: Dodge -> Parry -> Shield -> Apply HP damage (defer ON_DAMAGED until Step 6)
  const res = applyDamageToUnit(ctx, defender, attacker.currentAtk, 'physical', side, {
    allowDodge: true,
    deferOnDamaged: true,
    caster: attacker,
    sourceLabel: attackerName,
  });

  if (res.dodged) {
    return;
  }

  let totalHpDmg = res.hpDamage;

  // Step 5: Attacker ON_NORMAL_ATTACK effects
  const backstabVal = getSkillValue(attacker, 'backstab');
  if (backstabVal > 0 && defenderWasFullHp && defender.currentHp > 0) {
    const bsRes = applyDamageToUnit(ctx, defender, backstabVal, 'pure', side, {
      deferOnDamaged: true,
      caster: attacker,
      sourceLabel: `${attackerName} (Backstab)`,
    });
    totalHpDmg += bsRes.hpDamage;
  }

  const bloodsuckerPct = getSkillValue(attacker, 'bloodsucker');
  if (bloodsuckerPct > 0 && totalHpDmg > 0) {
    const healAmt = Math.round((totalHpDmg * bloodsuckerPct) / 100);
    healUnit(ctx, attacker, healAmt, side, `${attackerName} (Bloodsucker)`, attacker);
  }

  const puncturePct = getSkillValue(attacker, 'puncture');
  if (puncturePct > 0 && totalHpDmg > 0 && !ctx.state.winner) {
    const puncDmg = Math.round((totalHpDmg * puncturePct) / 100);
    if (puncDmg > 0) {
      damageHero(
        ctx,
        oppSide,
        puncDmg,
        side,
        'pure',
        `${attackerName} (Puncture)`,
        attacker.instanceId
      );
    }
  }

  const weakenVal = getSkillValue(attacker, 'weaken');
  if (weakenVal > 0 && totalHpDmg > 0 && defender.currentHp > 0) {
    defender.atkModifier -= weakenVal;
    recalcAtk(defender);
    pushLog(
      ctx,
      side,
      `${attackerName}'s Weaken reduces ${defenderName}'s ATK by -${weakenVal} (now ${defender.currentAtk}).`
    );
    ctx.events.push({
      type: 'debuff',
      actorSide: side,
      sourceInstanceId: attacker.instanceId,
      targetInstanceId: defender.instanceId,
      label: `-${weakenVal} ATK`,
      amount: weakenVal,
    });
  }

  const cleavePct = getSkillValue(attacker, 'cleave');
  if (cleavePct > 0 && totalHpDmg > 0) {
    const splashDmg = Math.round((totalHpDmg * cleavePct) / 100);
    if (splashDmg > 0) {
      for (const adjIdx of [slotIndex - 1, slotIndex + 1]) {
        const adj = oppState.battlefield[adjIdx];
        if (adj && adj.currentHp > 0) {
          applyDamageToUnit(ctx, adj, splashDmg, 'physical', side, {
            allowDodge: true,
            caster: attacker,
            sourceLabel: `${attackerName} (Cleave)`,
          });
        }
      }
    }
  }

  // Step 6: Defender ON_DAMAGED effects (Counterattack + Craze)
  const counterVal = getSkillValue(defender, 'counterattack');
  if (counterVal > 0 && totalHpDmg > 0 && attacker.currentHp > 0 && !ctx.state.winner) {
    pushLog(ctx, defender.owner, `${defenderName} counterattacks ${attackerName} for ${counterVal} PHYSICAL!`);
    ctx.events.push({
      type: 'counter',
      actorSide: defender.owner,
      sourceInstanceId: defender.instanceId,
      targetInstanceId: attacker.instanceId,
      label: 'COUNTER!',
      amount: counterVal,
    });
    applyDamageToUnit(ctx, attacker, counterVal, 'physical', defender.owner, {
      allowDodge: true,
      caster: defender,
      sourceLabel: `${defenderName} (Counterattack)`,
    });
  }

  if (totalHpDmg > 0 && defender.currentHp > 0) {
    triggerCraze(ctx, defender);
  }

  // Step 7: Death check (with Banish marking if defender died from this normal attack)
  if (defender.currentHp <= 0 && hasSkill(attacker, 'banish')) {
    ctx.banishedIds.add(defender.instanceId);
  }

  resolveDeaths(ctx);
}

/**
 * Resolves all defeated units (currentHp <= 0) across both sides:
 * - Removes from battlefield (compacting lanes immediately)
 * - Removes auras provided by defeated units (clamping surviving ally HP >= 1)
 * - Fires DESPERATION skills (Final Nova, once-per-battle Resurrection)
 * - Routes defeated non-resurrected units to Exile (if banished) or Cemetery
 * Loops until no newly defeated units remain.
 */
export function resolveDeaths(ctx: BattleContext): void {
  let safety = 0;
  while (safety < 50) {
    safety += 1;
    const deadUnits: BattleCardUnit[] = [];

    for (const side of ['player', 'enemy'] as const) {
      const bf = ctx.state.players[side].battlefield;
      for (const u of bf) {
        if (u && u.currentHp <= 0) {
          deadUnits.push(u);
        }
      }
    }

    if (deadUnits.length === 0) {
      break;
    }

    // Remove dead units from battlefields first (compacts lanes in P2C; keeps fixed 0..4 slots in PvP)
    for (const dead of deadUnits) {
      const ownerState = ctx.state.players[dead.owner];
      const idx = ownerState.battlefield.findIndex(
        (u) => u !== null && u.instanceId === dead.instanceId
      );
      if (idx !== -1) {
        if (ctx.positionalSlots) {
          ownerState.battlefield[idx] = null;
        } else {
          ownerState.battlefield.splice(idx, 1);
        }
      }
      removePowerAurasOnLeave(ownerState, dead);
      syncGuardAuras(ownerState);
    }

    // Now fire DESPERATION skills and route to Hand/Deck (Resurrection), Exile, or Cemetery
    for (const dead of deadUnits) {
      const ownerState = ctx.state.players[dead.owner];
      const oppSide = opponentOf(dead.owner);
      const oppState = ctx.state.players[oppSide];
      const cardDef = getUnitCard(dead);
      const isBanished = ctx.banishedIds.has(dead.instanceId);
      let didResurrect = false;

      for (const slot of getUnitSkills(dead)) {
        if (slot.skillId === 'desp_blast') {
          const enemies = oppState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
          if (enemies.length > 0) {
            pushLog(ctx, dead.owner, `${cardDef.name} erupts in Final Nova (${slot.value} MAGIC to all enemies)!`);
            for (const enemy of enemies) {
              if (enemy.currentHp <= 0) continue;
              applyDamageToUnit(ctx, enemy, slot.value, 'magic', dead.owner, {
                caster: dead,
                sourceLabel: `${cardDef.name} (Final Nova)`,
              });
            }
          }
        } else if (slot.skillId === 'resurrection') {
          if (isBanished) {
            pushLog(
              ctx,
              dead.owner,
              `${cardDef.name}'s Resurrection is blocked — banished cards cannot return from Exile.`
            );
          } else if (!dead.resurrected) {
            if (!ctx.cdTargetsDeckQueue && ownerState.hand.length >= 5) {
              pushLog(
                ctx,
                dead.owner,
                `${cardDef.name}'s Resurrection fails — Waiting Zone is full (5/5).`
              );
            } else {
              const roll = rollChance(ctx.state.rngState, slot.value);
              ctx.state.rngState = roll.nextState;
              if (roll.value) {
                didResurrect = true;
                const baseStats = statsAtLevel(cardDef, dead.level);
                const mult = dead.statMultiplier;
                const scaledHp =
                  mult !== undefined ? Math.max(1, Math.round(baseStats.hp * mult)) : baseStats.hp;
                const scaledAtk =
                  mult !== undefined ? Math.max(1, Math.round(baseStats.atk * mult)) : baseStats.atk;
                dead.resurrected = true;
                dead.maxHp = scaledHp;
                dead.currentHp = scaledHp;
                dead.baseAtk = scaledAtk;
                dead.currentAtk = scaledAtk;
                dead.atkModifier = 0;
                dead.hpModifier = 0;
                dead.shield = 0;
                dead.statuses = {};
                delete dead.burnDamage;
                delete dead.burnSourceId;
                delete dead.poisonSourceId;
                dead.quickStrikeFired = false;
                dead.currentCD = cardDef.waitTime;
                if (ctx.cdTargetsDeckQueue) {
                  dead.zone = 'deck';
                  ownerState.deck.push(dead);
                  pushLog(
                    ctx,
                    dead.owner,
                    `${cardDef.name} resurrects into the Deck Queue (full HP, CD ${cardDef.waitTime})!`
                  );
                } else {
                  dead.zone = 'hand';
                  ownerState.hand.push(dead);
                  pushLog(
                    ctx,
                    dead.owner,
                    `${cardDef.name} resurrects into the Waiting Zone (full HP, CD ${cardDef.waitTime})!`
                  );
                }
                ctx.events.push({
                  type: 'resurrect',
                  actorSide: dead.owner,
                  targetInstanceId: dead.instanceId,
                  label: 'RESURRECT!',
                });
              }
            }
          }
        }
      }

      if (!didResurrect) {
        if (isBanished) {
          ctx.banishedIds.delete(dead.instanceId);
          delete dead.burnDamage;
          delete dead.burnSourceId;
          delete dead.poisonSourceId;
          dead.zone = 'exile';
          ownerState.exile.push(dead);
          pushLog(ctx, dead.owner, `${cardDef.name} is banished to Exile!`);
          ctx.events.push({
            type: 'exile',
            actorSide: dead.owner,
            targetInstanceId: dead.instanceId,
            label: 'EXILED',
          });
        } else {
          delete dead.burnDamage;
          delete dead.burnSourceId;
          delete dead.poisonSourceId;
          dead.zone = 'cemetery';
          ownerState.cemetery.push(dead);
          pushLog(ctx, dead.owner, `${cardDef.name} falls to the Cemetery.`);
          ctx.events.push({
            type: 'death',
            actorSide: dead.owner,
            targetInstanceId: dead.instanceId,
            label: 'DEFEATED',
          });
        }
      }
    }
  }
}
