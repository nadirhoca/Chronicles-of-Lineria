import type { BattleCardUnit } from '../types/game';
import type { BattleVisualEvent } from '../engine/skillResolver';
import { CardFace, type StatusInspectInfo } from './CardFace';

interface BattleUnitTileProps {
  unit: BattleCardUnit;
  side: 'player' | 'enemy';
  slotIndex: number;
  events: BattleVisualEvent[];
  animKey: number;
  fill?: boolean;
  onInspect: (unit: BattleCardUnit) => void;
  onInspectStatus?: (info: StatusInspectInfo) => void;
}

type MagicBurstElement = 'fire' | 'lightning' | 'frost' | 'poison';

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
      return 'text-cyan-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'counter':
    case 'buff':
      return 'text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'status': {
      const upper = ev.label.toUpperCase();
      if (upper === 'BURN') return 'text-orange-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (upper === 'FROZEN') return 'text-cyan-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (upper === 'POISON') return 'text-emerald-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (upper === 'PARALYZED') return 'text-yellow-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (upper === 'TRAPPED') return 'text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      return 'text-violet-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    }
    case 'debuff':
      return 'text-violet-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    case 'damage':
      if (ev.label.startsWith('SHIELD -')) {
        return 'text-sky-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      }
      if (ev.damageType === 'magic') return 'text-sky-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      if (ev.damageType === 'pure') return 'text-fuchsia-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
      return 'text-rose-400 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
    default:
      return 'text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]';
  }
}

function resolveMagicBurstElement(
  targetEvents: BattleVisualEvent[],
  statuses: BattleCardUnit['statuses']
): MagicBurstElement | null {
  const hasMagicHit = targetEvents.some(
    (e) => e.type === 'damage' && e.damageType === 'magic' && (e.amount ?? 0) > 0
  );
  if (!hasMagicHit) return null;

  const statusLabels = new Set(
    targetEvents.filter((e) => e.type === 'status').map((e) => e.label.toUpperCase())
  );

  if (statusLabels.has('BURN')) return 'fire';
  if (statusLabels.has('FROZEN')) return 'frost';
  if (statusLabels.has('POISON')) return 'poison';
  if (statusLabels.has('PARALYZED')) return 'lightning';

  if ((statuses.burn ?? 0) > 0) return 'fire';
  if ((statuses.frozen ?? 0) > 0) return 'frost';
  if ((statuses.poison ?? 0) > 0) return 'poison';
  return 'lightning';
}

export function BattleUnitTile({
  unit,
  side,
  slotIndex,
  events,
  animKey,
  fill = false,
  onInspect,
  onInspectStatus,
}: BattleUnitTileProps) {
  const targetEvents = events.filter((e) => e.targetInstanceId === unit.instanceId);

  const didDeploy = targetEvents.some((e) => e.type === 'deploy');

  const didAttack = events.some(
    (e) =>
      (e.type === 'attack' || e.type === 'hero_attack') &&
      e.sourceInstanceId === unit.instanceId
  );

  const wasHit = targetEvents.some((e) => e.type === 'damage' && (e.amount ?? 0) > 0);

  const hasPhysicalSlash = targetEvents.some(
    (e) => e.type === 'damage' && e.damageType === 'physical' && (e.amount ?? 0) > 0
  );

  const magicBurstKind = resolveMagicBurstElement(targetEvents, unit.statuses);

  const hasPurePierce = targetEvents.some(
    (e) => e.type === 'damage' && e.damageType === 'pure' && (e.amount ?? 0) > 0
  );

  const wasHealed = targetEvents.some((e) => e.type === 'heal' && (e.amount ?? 0) > 0);

  const hasShieldVfx = targetEvents.some(
    (e) =>
      (e.type === 'shield' && (e.amount ?? 0) > 0) ||
      (e.type === 'damage' && e.label.startsWith('SHIELD -'))
  );

  const didDodge = targetEvents.some((e) => e.type === 'dodge');

  const hasReflect = events.some(
    (e) =>
      e.type === 'reflect' &&
      (e.sourceInstanceId === unit.instanceId || e.targetInstanceId === unit.instanceId)
  );

  const hasGoldenWard =
    targetEvents.some((e) => e.type === 'immune') ||
    events.some((e) => e.type === 'counter' && e.sourceInstanceId === unit.instanceId);

  const floatingPopups = targetEvents
    .filter(
      (e) =>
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
    : didDodge
    ? 'animate-vfx-dodge-slide'
    : wasHit
    ? 'animate-hit-shake'
    : '';

  const ringClass = wasHit
    ? 'ring-2 ring-rose-500/85 shadow-[0_0_16px_rgba(244,63,94,0.45)]'
    : hasShieldVfx
    ? 'ring-2 ring-sky-400/75 shadow-[0_0_14px_rgba(56,189,248,0.35)]'
    : wasHealed
    ? 'ring-2 ring-emerald-400/75 shadow-[0_0_14px_rgba(52,211,153,0.35)]'
    : hasReflect
    ? 'ring-2 ring-cyan-300/80 shadow-[0_0_14px_rgba(103,232,249,0.4)]'
    : hasGoldenWard
    ? 'ring-2 ring-amber-300/80 shadow-[0_0_14px_rgba(252,211,77,0.4)]'
    : didDeploy
    ? 'ring-1 ring-amber-400/60 shadow-[0_0_14px_rgba(251,191,36,0.3)]'
    : '';

  // Persistent ambient status rims while active on unit.statuses
  const hasBurn = (unit.statuses.burn ?? 0) > 0;
  const hasFrozen = (unit.statuses.frozen ?? 0) > 0;
  const hasPoison = (unit.statuses.poison ?? 0) > 0;
  const hasParalyzed = (unit.statuses.paralyzed ?? 0) > 0;
  const hasTrapped = (unit.statuses.trapped ?? 0) > 0;
  const hasSilenced = (unit.statuses.silenced ?? 0) > 0;

  return (
    <div
      key={`${unit.instanceId}-${animKey}`}
      className={`relative ${
        fill
          ? 'aspect-[5/7] h-full max-h-full max-w-full mx-auto'
          : 'w-full max-w-[146px] ml:max-w-none ml:h-full'
      } flex flex-col items-center justify-center ${animClass}`}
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
        fill={fill}
        onClick={() => onInspect(unit)}
        onInspectStatus={onInspectStatus}
      />

      {/* Persistent Status Tile Rims (non-blocking ambient borders/vignettes) */}
      {hasBurn && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-burn"
        />
      )}
      {hasFrozen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-frozen"
        />
      )}
      {hasPoison && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-poison"
        />
      )}
      {hasParalyzed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-paralyzed"
        />
      )}
      {hasTrapped && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-trapped"
        />
      )}
      {hasSilenced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg z-10 status-rim-silenced"
        />
      )}

      {/* Physical Slash VFX */}
      {animKey > 0 && hasPhysicalSlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-slash"
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
            <path
              d="M 88 12 Q 54 44 10 88 Q 48 54 92 18 Z"
              fill="rgba(251, 113, 133, 0.55)"
            />
            <path
              d="M 86 14 Q 52 47 14 86"
              stroke="#fff1f2"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M 41 44 L 59 56 M 46 59 L 54 41"
              stroke="#fde68a"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}

      {/* Elemental Magic Burst VFX (Fire / Lightning-Arcane / Frost / Poison) */}
      {animKey > 0 && magicBurstKind === 'fire' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-burst"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(251,146,60,0.68)_0%,rgba(234,88,12,0.38)_48%,transparent_76%)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <circle
              cx="50"
              cy="50"
              r="34"
              fill="none"
              stroke="#fdba74"
              strokeWidth="3.5"
              strokeDasharray="16 8"
            />
            <circle cx="30" cy="36" r="3.2" fill="#fef08a" />
            <circle cx="71" cy="32" r="2.8" fill="#fed7aa" />
            <circle cx="66" cy="68" r="3.4" fill="#fde047" />
            <circle cx="34" cy="66" r="2.6" fill="#fdba74" />
          </svg>
        </div>
      )}

      {animKey > 0 && magicBurstKind === 'lightning' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-burst"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(56,189,248,0.64)_0%,rgba(14,165,233,0.3)_52%,transparent_78%)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <circle cx="50" cy="50" r="33" fill="none" stroke="#7dd3fc" strokeWidth="2.8" />
            <polyline
              points="58,12 41,47 56,47 38,88"
              fill="none"
              stroke="#fef08a"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      {animKey > 0 && magicBurstKind === 'frost' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-burst"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(165,243,252,0.72)_0%,rgba(34,211,238,0.36)_50%,transparent_78%)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <polygon
              points="50,14 60,40 86,50 60,60 50,86 40,60 14,50 40,40"
              fill="rgba(207, 250, 254, 0.42)"
              stroke="#ecfeff"
              strokeWidth="2.5"
            />
          </svg>
        </div>
      )}

      {animKey > 0 && magicBurstKind === 'poison' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-burst"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(52,211,153,0.62)_0%,rgba(132,204,22,0.32)_50%,transparent_78%)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <circle cx="42" cy="54" r="22" fill="rgba(16, 185, 129, 0.28)" stroke="#6ee7b7" strokeWidth="2.2" />
            <circle cx="60" cy="44" r="18" fill="rgba(163, 230, 53, 0.24)" stroke="#bef264" strokeWidth="2" />
          </svg>
        </div>
      )}

      {/* Pure Pierce Astral Beam VFX */}
      {animKey > 0 && hasPurePierce && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-pure-beam"
        >
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[34%] bg-gradient-to-r from-transparent via-fuchsia-400/75 to-transparent" />
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[12%] bg-fuchsia-100/95 shadow-[0_0_16px_rgba(232,121,249,0.95)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <polygon
              points="50,30 58,50 50,70 42,50"
              fill="#fae8ff"
              stroke="#e879f9"
              strokeWidth="2"
            />
          </svg>
        </div>
      )}

      {/* Defensive Aegis Shield Barrier Pulse VFX */}
      {animKey > 0 && hasShieldVfx && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-aegis"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(56,189,248,0.28)_0%,rgba(14,165,233,0.16)_58%,transparent_82%)]" />
          <svg viewBox="0 0 100 100" className="relative w-full h-full">
            <polygon
              points="50,10 84,29 84,71 50,90 16,71 16,29"
              fill="rgba(56, 189, 248, 0.16)"
              stroke="#7dd3fc"
              strokeWidth="3.2"
            />
            <polygon
              points="50,20 75,34 75,66 50,80 25,66 25,34"
              fill="none"
              stroke="#e0f2fe"
              strokeWidth="1.6"
              strokeOpacity="0.8"
            />
          </svg>
        </div>
      )}

      {/* Heal Rising Emerald Light Motes VFX */}
      {animKey > 0 && wasHealed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-heal"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_65%,rgba(52,211,153,0.42)_0%,rgba(16,185,129,0.16)_55%,transparent_82%)]" />
          <span
            style={{ left: '24%', bottom: '22%', animationDelay: '0ms' }}
            className="animate-vfx-heal-mote absolute w-2 h-2 rounded-full bg-emerald-200 shadow-[0_0_8px_rgba(110,231,183,0.95)]"
          />
          <span
            style={{ left: '50%', bottom: '18%', animationDelay: '55ms' }}
            className="animate-vfx-heal-mote absolute w-2.5 h-2.5 rounded-full bg-emerald-100 shadow-[0_0_10px_rgba(52,211,153,1)]"
          />
          <span
            style={{ left: '72%', bottom: '26%', animationDelay: '105ms' }}
            className="animate-vfx-heal-mote absolute w-2 h-2 rounded-full bg-teal-200 shadow-[0_0_8px_rgba(110,231,183,0.95)]"
          />
        </div>
      )}

      {/* Dodge Horizontal Afterimage Streak VFX */}
      {animKey > 0 && didDodge && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-dodge-afterimage"
        >
          <div className="absolute inset-1 rounded-md border-2 border-amber-200/65 bg-sky-200/15" />
          <div className="absolute top-1/3 inset-x-1 h-1 rounded-full bg-gradient-to-r from-transparent via-amber-100/85 to-transparent" />
          <div className="absolute top-1/2 inset-x-2 h-0.5 rounded-full bg-gradient-to-r from-transparent via-sky-200/80 to-transparent" />
          <div className="absolute top-2/3 inset-x-1 h-1 rounded-full bg-gradient-to-r from-transparent via-amber-200/75 to-transparent" />
        </div>
      )}

      {/* Immune / Counter Golden Ward & Reflect Mirror Prism VFX */}
      {animKey > 0 && (hasReflect || hasGoldenWard) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden z-20 animate-vfx-ward"
        >
          {hasReflect ? (
            <>
              <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(165,243,252,0.52)_0%,rgba(192,132,252,0.28)_52%,transparent_80%)]" />
              <svg viewBox="0 0 100 100" className="relative w-full h-full">
                <polygon
                  points="50,10 86,50 50,90 14,50"
                  fill="rgba(224, 242, 254, 0.22)"
                  stroke="#a5f3fc"
                  strokeWidth="3"
                />
                <line x1="26" y1="50" x2="74" y2="50" stroke="#f5d0fe" strokeWidth="2.2" />
              </svg>
            </>
          ) : (
            <>
              <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(253,224,71,0.52)_0%,rgba(245,158,11,0.24)_54%,transparent_80%)]" />
              <svg viewBox="0 0 100 100" className="relative w-full h-full">
                <circle
                  cx="50"
                  cy="50"
                  r="35"
                  fill="rgba(254, 243, 199, 0.16)"
                  stroke="#fde047"
                  strokeWidth="3"
                />
                <polygon
                  points="50,20 58,42 80,50 58,58 50,80 42,58 20,50 42,42"
                  fill="rgba(254, 249, 195, 0.45)"
                />
              </svg>
            </>
          )}
        </div>
      )}

      {/* Floating combat callouts */}
      {floatingPopups.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-30">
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
