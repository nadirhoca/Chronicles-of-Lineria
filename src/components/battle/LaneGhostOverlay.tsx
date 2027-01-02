import { Flame, Skull, Sparkles } from 'lucide-react';
import type { BattleState } from '../../types/game';
import { cardImageUrl, getCard } from '../../data';
import { findUnitByInstanceId, type BattleVisualEvent } from '../../engine/skillResolver';

export type GhostOutcome = 'death' | 'exile' | 'resurrect';

export interface LaneGhost {
  key: string;
  instanceId: string;
  definitionId: string;
  level: number;
  side: 'player' | 'enemy';
  slotIndex: number;
  outcome: GhostOutcome;
  label: string;
}

export function extractLaneGhosts(
  prevBattle: BattleState,
  nextBattle: BattleState,
  events: BattleVisualEvent[],
  stepKey: number
): LaneGhost[] {
  const slotMap = new Map<
    string,
    { side: 'player' | 'enemy'; slotIndex: number; definitionId: string; level: number }
  >();

  for (const side of ['player', 'enemy'] as const) {
    prevBattle.players[side].battlefield.forEach((unit, idx) => {
      slotMap.set(unit.instanceId, {
        side,
        slotIndex: idx,
        definitionId: unit.definitionId,
        level: unit.level,
      });
    });
  }

  const nextDeploySlot: Record<'player' | 'enemy', number> = {
    player: prevBattle.players.player.battlefield.length,
    enemy: prevBattle.players.enemy.battlefield.length,
  };

  for (const ev of events) {
    if (
      ev.type === 'deploy' &&
      ev.targetInstanceId &&
      (ev.actorSide === 'player' || ev.actorSide === 'enemy') &&
      !slotMap.has(ev.targetInstanceId)
    ) {
      const unit =
        findUnitByInstanceId(prevBattle, ev.targetInstanceId) ??
        findUnitByInstanceId(nextBattle, ev.targetInstanceId);
      if (unit) {
        const slotIndex = Math.min(4, nextDeploySlot[ev.actorSide]);
        nextDeploySlot[ev.actorSide] += 1;
        slotMap.set(ev.targetInstanceId, {
          side: ev.actorSide,
          slotIndex,
          definitionId: unit.definitionId,
          level: unit.level,
        });
      }
    }
  }

  const ghostsBySlot = new Map<string, LaneGhost>();
  for (const ev of events) {
    if (
      (ev.type === 'death' || ev.type === 'exile' || ev.type === 'resurrect') &&
      ev.targetInstanceId
    ) {
      const meta = slotMap.get(ev.targetInstanceId);
      if (!meta) continue;
      const slotKey = `${meta.side}-${meta.slotIndex}`;
      if (!ghostsBySlot.has(slotKey)) {
        ghostsBySlot.set(slotKey, {
          key: `${stepKey}-${slotKey}-${ev.targetInstanceId}-${ev.type}`,
          instanceId: ev.targetInstanceId,
          definitionId: meta.definitionId,
          level: meta.level,
          side: meta.side,
          slotIndex: meta.slotIndex,
          outcome: ev.type,
          label:
            ev.label ||
            (ev.type === 'resurrect'
              ? 'RESURRECT!'
              : ev.type === 'exile'
              ? 'EXILED'
              : 'DEFEATED'),
        });
      }
    }
  }

  return Array.from(ghostsBySlot.values());
}

export function LaneGhostOverlay({ ghost }: { ghost: LaneGhost }) {
  const card = getCard(ghost.definitionId);
  const isDeath = ghost.outcome === 'death';
  const isExile = ghost.outcome === 'exile';

  const frameClass = isDeath
    ? 'animate-ghost-death border-rose-500/85 bg-slate-950/90 shadow-[0_0_22px_rgba(244,63,94,0.55)]'
    : isExile
    ? 'animate-ghost-exile border-violet-400/85 bg-violet-950/90 shadow-[0_0_24px_rgba(167,139,250,0.65)]'
    : 'animate-ghost-resurrect border-amber-300/90 bg-amber-950/85 shadow-[0_0_26px_rgba(251,191,36,0.75)]';

  const artFilterClass = isDeath
    ? 'grayscale contrast-125 brightness-75'
    : isExile
    ? 'hue-rotate-60 saturate-150 brightness-75'
    : 'sepia-[35%] saturate-150 brightness-110';

  const badgeClass = isDeath
    ? 'border-rose-400/85 bg-rose-950/95 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.55)]'
    : isExile
    ? 'border-violet-300/85 bg-violet-950/95 text-violet-100 shadow-[0_0_12px_rgba(167,139,250,0.6)]'
    : 'border-amber-300/95 bg-amber-950/95 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.75)]';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-1 z-20 flex items-center justify-center"
    >
      <div
        className={`relative w-full max-w-[146px] ml:max-w-none h-full max-h-[192px] ml:max-h-none rounded-lg border overflow-hidden select-none flex flex-col justify-between ${frameClass}`}
      >
        <img
          src={cardImageUrl(card.id)}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className={`pixelated absolute inset-0 w-full h-full object-cover object-[50%_18%] ${artFilterClass}`}
        />

        {/* Outcome-specific atmospheric tint & SVG FX */}
        {isDeath && (
          <>
            <div className="absolute inset-0 bg-gradient-to-b from-rose-500/50 via-slate-950/55 to-black/85" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <polyline
                points="78,8 52,42 62,48 24,92"
                fill="none"
                stroke="#fda4af"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </>
        )}

        {isExile && (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(139,92,246,0.45)_0%,rgba(46,16,101,0.78)_62%,rgba(9,6,24,0.92)_100%)]" />
            <div className="absolute inset-2 rounded-full border-2 border-dashed border-violet-300/80 animate-ghost-vortex-ring" />
          </>
        )}

        {!isDeath && !isExile && (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_65%,rgba(253,224,71,0.52)_0%,rgba(245,158,11,0.34)_52%,rgba(69,26,3,0.45)_100%)]" />
        )}

        {/* Top ghost card name strip */}
        <div className="relative z-10 px-1 py-0.5 bg-slate-950/80 text-[9px] sm:text-[10px] font-semibold text-slate-200 truncate text-center">
          {card.name}
        </div>

        {/* Center outcome badge */}
        <div className="relative z-10 my-auto mx-auto px-1 pb-1 flex items-center justify-center max-w-full">
          <div
            className={`flex flex-col sm:flex-row items-center justify-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded border font-mono text-[7px] sm:text-[10px] font-extrabold tracking-wider leading-tight text-center max-w-full ${badgeClass}`}
          >
            {isDeath ? (
              <Skull className="w-3 h-3 text-rose-300 shrink-0" />
            ) : isExile ? (
              <Sparkles className="w-3 h-3 text-violet-200 shrink-0" />
            ) : (
              <Flame className="w-3 h-3 text-amber-300 shrink-0" />
            )}
            <span className="truncate max-w-full">{ghost.label}</span>
          </div>
        </div>

        <div className="relative z-10 h-1.5 bg-slate-950/80" />
      </div>
    </div>
  );
}