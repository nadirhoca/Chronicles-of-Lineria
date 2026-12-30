import type { BattleCardUnit } from '../types/game';
import type { BattleVisualEvent } from '../engine/skillResolver';
import { CardFace, type StatusInspectInfo } from './CardFace';

interface BattleUnitTileProps {
  unit: BattleCardUnit;
  side: 'player' | 'enemy';
  slotIndex: number;
  events: BattleVisualEvent[];
  animKey: number;
  onInspect: (unit: BattleCardUnit) => void;
  onInspectStatus?: (info: StatusInspectInfo) => void;
}

function eventColorClass(ev: BattleVisualEvent): string {
  switch (ev.type) {
    case 'heal':
      return 'text-emerald-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'shield':
      return 'text-sky-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'dodge':
    case 'immune':
      return 'text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'reflect':
    case 'counter':
    case 'buff':
      return 'text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'status':
    case 'debuff':
      return 'text-violet-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'damage':
      if (ev.damageType === 'magic') return 'text-sky-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (ev.damageType === 'pure') return 'text-fuchsia-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      return 'text-rose-400 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    default:
      return 'text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
  }
}

export function BattleUnitTile({
  unit,
  side,
  slotIndex,
  events,
  animKey,
  onInspect,
  onInspectStatus,
}: BattleUnitTileProps) {
  const didDeploy = events.some(
    (e) => e.type === 'deploy' && e.targetInstanceId === unit.instanceId
  );

  const didAttack = events.some(
    (e) =>
      (e.type === 'attack' || e.type === 'hero_attack') &&
      e.sourceInstanceId === unit.instanceId
  );

  const wasHit = events.some(
    (e) => e.type === 'damage' && e.targetInstanceId === unit.instanceId && (e.amount ?? 0) > 0
  );

  const wasHealed = events.some(
    (e) => e.type === 'heal' && e.targetInstanceId === unit.instanceId && (e.amount ?? 0) > 0
  );

  const wasShielded = events.some(
    (e) => e.type === 'shield' && e.targetInstanceId === unit.instanceId && (e.amount ?? 0) > 0
  );

  const floatingPopups = events
    .filter(
      (e) =>
        e.targetInstanceId === unit.instanceId &&
        e.type !== 'attack' &&
        e.type !== 'hero_attack' &&
        e.type !== 'deploy'
    )
    .slice(0, 3);

  const animClass = didDeploy
    ? 'animate-deploy-pop'
    : didAttack
    ? side === 'player'
      ? 'animate-lunge-up'
      : 'animate-lunge-down'
    : wasHit
    ? 'animate-hit-shake'
    : '';

  const ringClass = wasHit
    ? 'ring-2 ring-rose-500/85 shadow-[0_0_16px_rgba(244,63,94,0.45)]'
    : wasShielded
    ? 'ring-2 ring-sky-400/75 shadow-[0_0_14px_rgba(56,189,248,0.35)]'
    : wasHealed
    ? 'ring-2 ring-emerald-400/75 shadow-[0_0_14px_rgba(52,211,153,0.35)]'
    : didDeploy
    ? 'ring-1 ring-amber-400/60 shadow-[0_0_14px_rgba(251,191,36,0.3)]'
    : '';

  return (
    <div
      key={`${unit.instanceId}-${animKey}`}
      className={`relative flex flex-col items-center justify-center ${animClass}`}
    >
      {/* Combat feedback ring */}
      {ringClass && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-0.5 rounded-lg z-10 ${ringClass}`}
        />
      )}

      <CardFace
        cardId={unit.definitionId}
        level={unit.level}
        variant="tile"
        unit={unit}
        onClick={() => onInspect(unit)}
        onInspectStatus={onInspectStatus}
      />

      {/* Floating combat callouts */}
      {floatingPopups.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20">
          {floatingPopups.map((ev, idx) => (
            <div
              key={`${animKey}-${idx}-${ev.label}`}
              style={{ top: `${idx * 16}px` }}
              className={`animate-float-text absolute left-1/2 font-mono text-xs sm:text-sm font-extrabold whitespace-nowrap ${eventColorClass(
                ev
              )}`}
            >
              {ev.label}
            </div>
          ))}
        </div>
      )}

      <span className="sr-only">
        {side} slot {slotIndex + 1}
      </span>
    </div>
  );
}
