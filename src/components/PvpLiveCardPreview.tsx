import { Eye, Heart, Shield, Star, Swords } from 'lucide-react';
import type { BattleCardUnit } from '../types/game';
import { cardImageUrl, getCard, getSkill, statsAtLevel } from '../data';
import {
  FACTION_META,
  formatSkillLabel,
  rarityGlowClass,
  StatusIconsRow,
} from './CardFace';

interface PvpLiveCardPreviewProps {
  unit: BattleCardUnit | null;
  onOpenFullInspect: (instanceId: string) => void;
}

export function PvpLiveCardPreview({
  unit,
  onOpenFullInspect,
}: PvpLiveCardPreviewProps) {
  if (!unit) {
    return (
      <div className="flex-1 min-h-0 rounded-xl border border-dashed border-slate-800 bg-slate-950/45 flex flex-col items-center justify-center p-4 text-center gap-2">
        <div className="w-10 h-10 rounded-full border border-slate-800 bg-slate-900/70 flex items-center justify-center text-slate-600">
          <Eye className="w-5 h-5" />
        </div>
        <div className="text-xs font-semibold text-slate-400">Live Card Preview</div>
        <p className="text-[11px] text-slate-500 leading-relaxed max-w-[190px]">
          Hover or select any card on the board, hand, or queue to read its full stats and skills here.
        </p>
      </div>
    );
  }

  const card = getCard(unit.definitionId);
  const faction = FACTION_META[card.faction];
  const baseStats = statsAtLevel(card, unit.level);
  const currentHp = unit.currentHp;
  const maxHp = unit.maxHp || baseStats.hp;
  const currentAtk = unit.currentAtk;
  const shield = unit.shield;

  return (
    <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/75 overflow-hidden">
      {/* Large portrait preview */}
      <button
        type="button"
        onClick={() => onOpenFullInspect(unit.instanceId)}
        title={`Open full card view for ${card.name}`}
        className="group relative w-full shrink-0 bg-slate-950 overflow-hidden border-b border-slate-800/80 text-left"
      >
        <div className="relative h-[248px] xl:h-[286px] w-full flex items-center justify-center bg-[radial-gradient(ellipse_at_center,_rgba(30,41,59,0.5),_rgba(2,6,23,0.98))]">
          <img
            src={cardImageUrl(card.id)}
            alt={card.name}
            referrerPolicy="no-referrer"
            className={`pixelated h-full w-auto max-w-full object-contain transition-transform duration-200 group-hover:scale-[1.03] ${rarityGlowClass(
              card.stars
            )}`}
          />
          {card.stars === 5 && (
            <div
              aria-hidden="true"
              className="legendary-foil-sheen pointer-events-none absolute inset-0"
            />
          )}
        </div>

        {shield > 0 && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-400/60 text-[11px] font-mono font-bold text-sky-200 tabular-nums">
            <Shield className="w-3 h-3 text-sky-300" />
            {shield}
          </span>
        )}
      </button>

      {/* Scrollable stats & skills */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-2.5 space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-100 leading-tight">
              {card.name}
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-[10px] font-bold text-amber-300 tabular-nums">
                Lv {unit.level}
              </span>
              <button
                type="button"
                onClick={() => onOpenFullInspect(unit.instanceId)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-amber-400/60 text-[10px] font-semibold text-slate-300 hover:text-amber-200 transition-colors"
                title={`Zoom ${card.name}`}
              >
                <Eye className="w-3 h-3" />
                Zoom
              </button>
            </div>
          </div>
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums">
            <span className={`font-sans font-semibold ${faction.text}`}>{faction.label}</span>
            <span className="inline-flex items-center text-amber-300">
              {Array.from({ length: card.stars }, (_, i) => (
                <Star key={i} className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
              ))}
            </span>
            <span className="text-slate-400">C{card.cost}</span>
            <span className="text-slate-400">CD {unit.currentCD > 0 ? unit.currentCD : card.waitTime}</span>
          </div>
        </div>

        {/* Live ATK / HP strip */}
        <div className="grid grid-cols-2 gap-1.5 text-xs font-mono font-bold tabular-nums">
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 px-2 py-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] text-rose-300/90 font-sans font-semibold">
              <Swords className="w-3 h-3" />
              ATK
            </span>
            <span className="text-rose-200">{currentAtk}</span>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2 py-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300/90 font-sans font-semibold">
              <Heart className="w-3 h-3" />
              HP
            </span>
            <span className="text-emerald-200">
              {currentHp}/{maxHp}
            </span>
          </div>
        </div>

        {/* Active statuses if any */}
        {Object.keys(unit.statuses).length > 0 && (
          <div className="pt-0.5">
            <StatusIconsRow statuses={unit.statuses} burnDamage={unit.burnDamage} />
          </div>
        )}

        {/* Skills */}
        <div className="space-y-1.5">
          {card.skills.map((slot, idx) => {
            const skillDef = getSkill(slot.skillId);
            const unlocked = unit.level >= slot.unlockLevel;
            return (
              <div
                key={`${slot.skillId}-${idx}`}
                className={`rounded-lg border p-2 ${
                  unlocked
                    ? 'border-amber-500/30 bg-slate-900/90'
                    : 'border-slate-800 bg-slate-950/60 opacity-55'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-amber-300 leading-tight">
                    {formatSkillLabel(slot.skillId, slot.value)}
                  </span>
                  {!unlocked && (
                    <span className="text-[9px] font-mono text-slate-400 shrink-0">
                      Lv {slot.unlockLevel}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10px] text-slate-300 leading-snug">
                  {skillDef.description.replace('X', String(slot.value))}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
