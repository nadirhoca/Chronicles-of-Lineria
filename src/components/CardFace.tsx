import { useState } from 'react';
import {
  Flame,
  Heart,
  Hourglass,
  Lock,
  Shield,
  Skull,
  Snowflake,
  Swords,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { BattleCardUnit, CardDefinition, Faction, StarRating } from '../types/game';
import { CARD_BACK_URL, cardImageUrl, getCard, getSkill, statsAtLevel } from '../data';
import { getActiveAurasForUnit, type StatusKey } from '../engine/skillResolver';

export const FACTION_META: Record<
  Faction,
  { label: string; accent: string; border: string; surface: string; text: string }
> = {
  kingdom: {
    label: 'Kingdom',
    accent: '#D4AF37',
    border: 'border-amber-500/40',
    surface: 'bg-amber-950/25',
    text: 'text-amber-300',
  },
  forest: {
    label: 'Forest',
    accent: '#2E8B57',
    border: 'border-emerald-500/40',
    surface: 'bg-emerald-950/25',
    text: 'text-emerald-300',
  },
  earth: {
    label: 'Earth',
    accent: '#B5651D',
    border: 'border-orange-500/40',
    surface: 'bg-orange-950/25',
    text: 'text-orange-300',
  },
  air: {
    label: 'Air',
    accent: '#38BDF8',
    border: 'border-sky-400/40',
    surface: 'bg-sky-950/25',
    text: 'text-sky-300',
  },
};

export function rarityGlowClass(stars: StarRating): string {
  if (stars === 5) return 'rarity-glow-5';
  if (stars === 4) return 'rarity-glow-4';
  return '';
}

export function formatSkillLabel(skillId: string, value: number): string {
  const skill = getSkill(skillId);
  if (skill.valueUnit === 'none') return skill.name;
  if (skill.valueUnit === 'percent') return `${skill.name} ${value}%`;
  return `${skill.name} ${value}`;
}

export function CardBack({
  className = 'w-28 h-auto',
  alt = 'Card Back',
}: {
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`aspect-[5/7] rounded border border-amber-500/40 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 flex items-center justify-center text-amber-400 font-display text-xs ${className}`}
      >
        Lineria
      </div>
    );
  }

  return (
    <img
      src={CARD_BACK_URL}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`pixelated rounded select-none ${className}`}
    />
  );
}

export interface StatusInspectInfo {
  key: StatusKey;
  label: string;
  turns: number;
  description: string;
  color: string;
}

export function describeStatus(key: StatusKey, burnDamage = 50): string {
  switch (key) {
    case 'burn':
      return `Deals ${burnDamage} PURE damage at the end of each owner turn.`;
    case 'poison':
      return 'Deals 40 PURE damage at the end of each owner turn.';
    case 'frozen':
      return 'Skips both ACTIVE skills and Normal Attack on its next turn.';
    case 'trapped':
      return 'Skips both ACTIVE skills and Normal Attack on its next turn.';
    case 'paralyzed':
      return 'Skips its Normal Attack on its next turn (ACTIVE skills still fire).';
    case 'silenced':
      return 'ACTIVE skills are blocked on its next turn (Normal Attack still fires).';
  }
}

interface StatusRowProps {
  statuses: BattleCardUnit['statuses'];
  burnDamage?: number;
  onInspectStatus?: (info: StatusInspectInfo) => void;
}

export function StatusIconsRow({ statuses, burnDamage, onInspectStatus }: StatusRowProps) {
  const items: Array<{ key: StatusKey; label: string; color: string; icon: React.ReactNode }> = [];
  if (statuses.burn) {
    items.push({
      key: 'burn',
      label: 'Burn',
      color: 'text-orange-400 bg-orange-950/90 border-orange-500/50',
      icon: <Flame className="w-3 h-3" />,
    });
  }
  if (statuses.poison) {
    items.push({
      key: 'poison',
      label: 'Poison',
      color: 'text-emerald-400 bg-emerald-950/90 border-emerald-500/50',
      icon: <Skull className="w-3 h-3" />,
    });
  }
  if (statuses.frozen) {
    items.push({
      key: 'frozen',
      label: 'Frozen',
      color: 'text-cyan-300 bg-cyan-950/90 border-cyan-400/50',
      icon: <Snowflake className="w-3 h-3" />,
    });
  }
  if (statuses.trapped) {
    items.push({
      key: 'trapped',
      label: 'Trapped',
      color: 'text-amber-300 bg-amber-950/90 border-amber-500/50',
      icon: <Lock className="w-3 h-3" />,
    });
  }
  if (statuses.paralyzed) {
    items.push({
      key: 'paralyzed',
      label: 'Paralyzed',
      color: 'text-yellow-300 bg-yellow-950/90 border-yellow-400/50',
      icon: <Zap className="w-3 h-3" />,
    });
  }
  if (statuses.silenced) {
    items.push({
      key: 'silenced',
      label: 'Silenced',
      color: 'text-violet-300 bg-violet-950/90 border-violet-400/50',
      icon: <VolumeX className="w-3 h-3" />,
    });
  }

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1 justify-center">
      {items.map((item) => {
        const turns = statuses[item.key] ?? 0;
        const info: StatusInspectInfo = {
          key: item.key,
          label: item.label,
          turns,
          description: describeStatus(item.key, burnDamage),
          color: item.color,
        };
        if (onInspectStatus) {
          return (
            <button
              key={item.key}
              type="button"
              title={`${item.label} (${turns}t) — tap for details`}
              aria-label={`${item.label} ${turns} turns remaining`}
              onClick={(e) => {
                e.stopPropagation();
                onInspectStatus(info);
              }}
              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border text-[9px] font-mono tabular-nums leading-none hover:brightness-125 focus:outline-none focus:ring-1 focus:ring-amber-400 ${item.color}`}
            >
              {item.icon}
              <span>{turns}</span>
            </button>
          );
        }
        return (
          <span
            key={item.key}
            title={`${item.label} (${turns}t)`}
            className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border text-[9px] font-mono tabular-nums leading-none ${item.color}`}
          >
            {item.icon}
            <span>{turns}</span>
          </span>
        );
      })}
    </div>
  );
}

export interface CardInspectModalProps {
  card: CardDefinition;
  level: number;
  unit?: BattleCardUnit;
  allies?: BattleCardUnit[];
  onClose: () => void;
}

const STATUS_DISPLAY: Array<{
  key: keyof BattleCardUnit['statuses'];
  label: string;
  color: string;
  icon: (className: string) => React.ReactNode;
}> = [
  {
    key: 'burn',
    label: 'Burn',
    color: 'text-orange-300 bg-orange-950/80 border-orange-500/50',
    icon: (c) => <Flame className={c} />,
  },
  {
    key: 'poison',
    label: 'Poison',
    color: 'text-emerald-300 bg-emerald-950/80 border-emerald-500/50',
    icon: (c) => <Skull className={c} />,
  },
  {
    key: 'frozen',
    label: 'Frozen',
    color: 'text-cyan-200 bg-cyan-950/80 border-cyan-400/50',
    icon: (c) => <Snowflake className={c} />,
  },
  {
    key: 'trapped',
    label: 'Trapped',
    color: 'text-amber-200 bg-amber-950/80 border-amber-500/50',
    icon: (c) => <Lock className={c} />,
  },
  {
    key: 'paralyzed',
    label: 'Paralyzed',
    color: 'text-yellow-200 bg-yellow-950/80 border-yellow-400/50',
    icon: (c) => <Zap className={c} />,
  },
  {
    key: 'silenced',
    label: 'Silenced',
    color: 'text-violet-200 bg-violet-950/80 border-violet-400/50',
    icon: (c) => <VolumeX className={c} />,
  },
];

export function CardInspectModal({ card, level, unit, allies, onClose }: CardInspectModalProps) {
  const stats = statsAtLevel(card, level);
  const maxStats = statsAtLevel(card, 10);
  const faction = FACTION_META[card.faction];
  const activeStatuses = unit
    ? STATUS_DISPLAY.filter((s) => (unit.statuses[s.key] ?? 0) > 0)
    : [];
  const activeAuras =
    unit && unit.zone === 'battlefield' && allies ? getActiveAurasForUnit(unit, allies) : [];
  const liveHpPct =
    unit && unit.maxHp > 0
      ? Math.max(0, Math.min(100, (unit.currentHp / unit.maxHp) * 100))
      : 0;
  const atkDelta = unit ? unit.currentAtk - unit.baseAtk : 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${card.name} details`}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-4 sm:p-6 ml:p-3.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 sm:pb-4 ml:pb-2.5">
          <div>
            <h2 className="font-display text-xl sm:text-2xl ml:text-lg font-bold text-slate-100">
              {card.name}
            </h2>
            <p className="mt-1 text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
              <span className={faction.text}>{faction.label}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">{'★'.repeat(card.stars)}</span>
              <span aria-hidden="true">·</span>
              <span>Level {level} / 10</span>
              <span aria-hidden="true">·</span>
              <span>Fixed Cost {card.cost}</span>
              <span aria-hidden="true">·</span>
              <span>Wait CD {card.waitTime}</span>
              {unit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize text-slate-300">{unit.zone}</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Close card preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 sm:mt-5 ml:mt-3 grid grid-cols-1 sm:grid-cols-[300px_1fr] ml:grid-cols-[180px_1fr] gap-4 sm:gap-6 ml:gap-4 items-start">
          <div className="mx-auto sm:mx-0">
            <img
              src={cardImageUrl(card.id)}
              alt={card.name}
              referrerPolicy="no-referrer"
              className={`pixelated w-[240px] sm:w-[300px] ml:w-[180px] h-auto rounded-lg ${rarityGlowClass(
                card.stars
              )}`}
            />
          </div>

          <div className="space-y-5">
            {unit ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5 text-sm tabular-nums">
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Current HP</div>
                    <div className="mt-1 text-lg font-bold text-emerald-300">
                      {unit.currentHp}
                      <span className="text-xs font-normal text-slate-400"> / {unit.maxHp}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${
                          liveHpPct > 50
                            ? 'bg-emerald-500'
                            : liveHpPct > 25
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${liveHpPct}%` }}
                      />
                    </div>
                    {unit.hpModifier !== 0 && (
                      <div className="mt-1 text-[10px] text-emerald-400/90">
                        Aura {unit.hpModifier > 0 ? `+${unit.hpModifier}` : unit.hpModifier} max HP
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Current ATK</div>
                    <div className="mt-1 text-lg font-bold text-rose-300">{unit.currentAtk}</div>
                    <div className="mt-1 text-[10px] text-slate-400">
                      Base {unit.baseAtk}
                      {atkDelta !== 0 && (
                        <span className={atkDelta > 0 ? ' text-emerald-400' : ' text-rose-400'}>
                          {' '}
                          ({atkDelta > 0 ? `+${atkDelta}` : atkDelta})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">
                      {unit.zone === 'hand' ? 'Shield / CD' : 'Shield'}
                    </div>
                    <div className="mt-1 text-lg font-bold text-sky-300 inline-flex items-center gap-1">
                      <Shield className="w-4 h-4 text-sky-400" />
                      {unit.shield}
                    </div>
                    {unit.zone === 'hand' && (
                      <div className="mt-1 text-[10px] text-amber-300">
                        Wait CD: {unit.currentCD}
                      </div>
                    )}
                    {unit.zone !== 'hand' && unit.resurrected && (
                      <div className="mt-1 text-[10px] text-amber-300">Resurrected</div>
                    )}
                  </div>
                </div>

                {activeAuras.length > 0 && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-amber-300">Active Auras</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeAuras.map((aura) => (
                        <span
                          key={`${aura.sourceInstanceId}-${aura.skillId}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/40 bg-slate-950/70 text-[11px] text-amber-100 tabular-nums"
                        >
                          <span className="font-semibold">{aura.auraName}</span>
                          <span className="text-emerald-300 font-mono">
                            +{aura.value} {aura.stat}
                          </span>
                          <span className="text-slate-400">({aura.sourceName})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activeStatuses.length > 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-300">Active Statuses</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeStatuses.map((s) => {
                        const turns = unit.statuses[s.key] ?? 0;
                        const detail =
                          s.key === 'burn'
                            ? `${unit.burnDamage ?? 50} dmg/t`
                            : s.key === 'poison'
                            ? '40 dmg/t'
                            : null;
                        return (
                          <div
                            key={s.key}
                            className={`rounded-md border px-2.5 py-1.5 text-xs ${s.color}`}
                          >
                            <div className="inline-flex items-center gap-1 font-mono tabular-nums">
                              {s.icon('w-3.5 h-3.5')}
                              <span className="font-sans font-semibold">{s.label}</span>
                              <span>
                                {turns}t{detail ? ` · ${detail}` : ''}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] opacity-85">
                              {describeStatus(s.key as StatusKey, unit.burnDamage)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">No active status effects.</div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                  <div className="text-xs text-slate-400">Attack (Lv {level})</div>
                  <div className="mt-1 text-xl font-bold text-rose-300">{stats.atk}</div>
                  <div className="text-xs text-slate-500">Lv 10 Max: {maxStats.atk}</div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                  <div className="text-xs text-slate-400">Health (Lv {level})</div>
                  <div className="mt-1 text-xl font-bold text-emerald-300">{stats.hp}</div>
                  <div className="text-xs text-slate-500">Lv 10 Max: {maxStats.hp}</div>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-200">Skills &amp; Unlock Milestones</h3>
              {card.skills.map((slot) => {
                const skillDef = getSkill(slot.skillId);
                const unlocked = level >= slot.unlockLevel;
                return (
                  <div
                    key={`${slot.unlockLevel}-${slot.skillId}`}
                    className={`rounded-lg border p-3 ${
                      unlocked
                        ? 'border-slate-700 bg-slate-900/80'
                        : 'border-slate-800/80 bg-slate-950/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-amber-300">
                        {formatSkillLabel(slot.skillId, slot.value)}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {unlocked ? `Unlocked (Lv ${slot.unlockLevel})` : `Unlocks at Lv ${slot.unlockLevel}`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      {skillDef.description.replace('X', String(slot.value))}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface CardFaceProps {
  cardId: string;
  level?: number;
  variant?: 'full' | 'hand' | 'tile';
  unit?: BattleCardUnit;
  enableZoom?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  fill?: boolean;
  onClick?: () => void;
  onInspectStatus?: (info: StatusInspectInfo) => void;
  className?: string;
}

export function CardFace({
  cardId,
  level = 0,
  variant = 'full',
  unit,
  enableZoom = false,
  selected = false,
  dimmed = false,
  fill = false,
  onClick,
  onInspectStatus,
  className = '',
}: CardFaceProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const card = getCard(cardId);
  const effectiveLevel = unit ? unit.level : level;
  const stats = statsAtLevel(card, effectiveLevel);
  const faction = FACTION_META[card.faction];

  const handleClick = () => {
    if (onClick) {
      onClick();
    } else if (enableZoom) {
      setZoomOpen(true);
    }
  };

  // FULL CARD FACE VIEW (Collection / Forge / Deck Builder / Gallery)
  if (variant === 'full') {
    return (
      <>
        <div
          onClick={handleClick}
          className={`group relative inline-block rounded-lg overflow-hidden transition-transform duration-150 ${
            onClick || enableZoom ? 'cursor-pointer hover:-translate-y-0.5' : ''
          } ${
            selected
              ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#0b0f1a]'
              : rarityGlowClass(card.stars)
          } ${
            dimmed ? 'opacity-50 grayscale-[35%]' : ''
          } ${className}`}
        >
          {imgFailed ? (
            <div
              className={`aspect-[5/7] w-full rounded-lg border ${faction.border} ${faction.surface} p-3 flex flex-col justify-between text-left`}
            >
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-amber-300">C{card.cost}</span>
                <span className="text-slate-300">CD {card.waitTime}</span>
              </div>
              <div className="font-display text-sm font-bold text-slate-100 text-center">
                {card.name}
              </div>
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-rose-300">ATK {stats.atk}</span>
                <span className="text-emerald-300">HP {stats.hp}</span>
              </div>
            </div>
          ) : (
            <img
              src={cardImageUrl(card.id)}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              loading="lazy"
              className="pixelated w-full h-auto rounded-lg block select-none"
            />
          )}

          {card.stars === 5 && (
            <div
              aria-hidden="true"
              className="legendary-foil-sheen pointer-events-none absolute inset-0 rounded-lg"
            />
          )}

          {effectiveLevel > 0 && (
            <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-amber-500/60 text-[10px] font-mono font-bold text-amber-300 tabular-nums pointer-events-none">
              Lv {effectiveLevel}
            </div>
          )}
        </div>

        {zoomOpen && (
          <CardInspectModal
            card={card}
            level={effectiveLevel}
            onClose={() => setZoomOpen(false)}
          />
        )}
      </>
    );
  }

  // HAND / WAITING ZONE FULL-CARD VIEW (true 5:7 aspect so cards stay legible, never cropped)
  if (variant === 'hand') {
    const cd = unit ? unit.currentCD : card.waitTime;
    const hp = unit ? unit.currentHp : stats.hp;
    const atk = unit ? unit.currentAtk : stats.atk;
    const isReady = cd === 0;

    return (
      <>
        <div
          onClick={handleClick}
          className={`relative w-[156px] sm:w-[184px] aspect-[5/7] rounded-lg border overflow-hidden bg-slate-950 select-none transition-transform duration-150 ${
            isReady
              ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
              : 'border-slate-700'
          } ${onClick || enableZoom ? 'cursor-pointer hover:-translate-y-1' : ''} ${
            selected ? 'ring-2 ring-amber-400' : ''
          } ${className}`}
        >
          {!imgFailed ? (
            <img
              src={cardImageUrl(card.id)}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="pixelated w-full h-full object-contain block"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-xs text-slate-300 p-2 text-center gap-1">
              <span className="font-mono text-amber-300">C{card.cost}</span>
              <span className="font-bold">{card.name}</span>
            </div>
          )}

          {card.stars === 5 && (
            <div
              aria-hidden="true"
              className="legendary-foil-sheen pointer-events-none absolute inset-0 rounded-lg"
            />
          )}

          {/* Cooling CD badge (keeps the card artwork & skills visible underneath) */}
          {cd > 0 && (
            <div className="absolute inset-x-0 top-[14%] bottom-[13.5%] bg-slate-950/50 backdrop-blur-[1px] flex flex-col items-center justify-center pointer-events-none">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-amber-400/70 shadow-lg">
                <Hourglass className="w-4 h-4 text-amber-300" />
                <span className="font-pixel text-base text-amber-300 drop-shadow tabular-nums">
                  {cd}
                </span>
              </div>
              <span className="mt-1 px-2 py-0.5 rounded bg-slate-950/85 text-[10px] font-mono font-bold text-slate-200 tracking-wide">
                COOLING
              </span>
            </div>
          )}

          {cd === 0 && (
            <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-500/95 text-slate-950 text-[9px] font-extrabold tracking-wide shadow">
              READY
            </div>
          )}

          {/* Slim bottom live ATK/HP bar covering only the static printed bottom strip */}
          <div className="absolute inset-x-0 bottom-0 h-[13.5%] min-h-[26px] flex items-center justify-between px-2 bg-slate-950/95 border-t border-slate-700/80 text-[11px] font-mono font-bold tabular-nums">
            <span className="inline-flex items-center gap-0.5 text-rose-300">
              <Swords className="w-3 h-3" />
              {atk}
            </span>
            <span className="text-[9px] text-slate-400 font-semibold">L{effectiveLevel}</span>
            <span className="inline-flex items-center gap-0.5 text-emerald-300">
              <Heart className="w-3 h-3" />
              {hp}
            </span>
          </div>
        </div>

        {zoomOpen && (
          <CardInspectModal
            card={card}
            level={effectiveLevel}
            onClose={() => setZoomOpen(false)}
          />
        )}
      </>
    );
  }

  // BATTLEFIELD ACTIVE TILE VIEW (140x196 aspect)
  const currentHp = unit ? unit.currentHp : stats.hp;
  const maxHp = unit ? unit.maxHp : stats.hp;
  const currentAtk = unit ? unit.currentAtk : stats.atk;
  const shield = unit ? unit.shield : 0;
  const hpPct = maxHp > 0 ? Math.max(0, Math.min(100, (currentHp / maxHp) * 100)) : 0;

  // FULL-FRAME BATTLEFIELD TILE (PvP / Free Duel): shows the entire 5:7 card cleanly
  // with a sleek live HP/ATK strip replacing the printed bottom stat boxes.
  if (fill) {
    return (
      <>
        <div
          onClick={handleClick}
          className={`relative aspect-[5/7] h-full max-h-full max-w-full mx-auto rounded-lg border overflow-hidden bg-slate-950 select-none ${
            faction.border
          } ${rarityGlowClass(card.stars)} ${
            onClick || enableZoom ? 'cursor-pointer hover:border-amber-400/90' : ''
          } ${className}`}
        >
          {!imgFailed ? (
            <img
              src={cardImageUrl(card.id)}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="pixelated w-full h-full object-contain block"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center gap-1">
              <span className="text-[10px] font-mono text-amber-300">C{card.cost}</span>
              <span className="text-xs font-bold text-slate-100 leading-tight">{card.name}</span>
              <span className="text-[10px] font-mono text-slate-400">Lv {effectiveLevel}</span>
            </div>
          )}

          {card.stars === 5 && (
            <div
              aria-hidden="true"
              className="legendary-foil-sheen pointer-events-none absolute inset-0 rounded-lg"
            />
          )}

          {/* Shield overlay badge */}
          {shield > 0 && (
            <div className="absolute top-[11%] right-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-950/95 border border-sky-400/70 text-[10px] lg:text-xs ml:text-[9px] font-mono font-bold text-sky-200 tabular-nums leading-none shadow-md z-10">
              <Shield className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-sky-300" />
              {shield}
            </div>
          )}

          {/* Status row overlay above bottom live bar */}
          {unit && Object.keys(unit.statuses).length > 0 && (
            <div className="absolute inset-x-1 bottom-[16%] z-10">
              <StatusIconsRow
                statuses={unit.statuses}
                burnDamage={unit.burnDamage}
                onInspectStatus={onInspectStatus}
              />
            </div>
          )}

          {/* Live HP & ATK/HP overlay covering only the static printed bottom stat boxes */}
          <div className="absolute inset-x-0 bottom-0 h-[13.5%] min-h-[26px] bg-slate-950/95 border-t border-slate-700/80 px-2 flex flex-col justify-center gap-0.5">
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono font-bold tabular-nums leading-none">
              <span className="inline-flex items-center gap-0.5 text-rose-300">
                <Swords className="w-3 h-3 shrink-0" />
                {currentAtk}
              </span>
              <span className="text-[9px] text-slate-400 font-semibold">
                L{effectiveLevel}
              </span>
              <span className="inline-flex items-center gap-0.5 text-emerald-300">
                <Heart className="w-3 h-3 shrink-0" />
                {currentHp}
              </span>
            </div>
          </div>
        </div>

        {zoomOpen && (
          <CardInspectModal
            card={card}
            level={effectiveLevel}
            onClose={() => setZoomOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div
        onClick={handleClick}
        className={`relative w-full max-w-[146px] ml:max-w-none ml:h-full ml:flex ml:flex-col rounded-lg border overflow-hidden bg-slate-900 select-none ${
          faction.border
        } ${rarityGlowClass(card.stars)} ${
          onClick || enableZoom ? 'cursor-pointer hover:border-amber-400/80' : ''
        } ${className}`}
      >
        {/* Top nameplate */}
        <div className="flex items-center justify-between px-1 sm:px-1.5 py-0.5 sm:py-1 ml:px-1 ml:py-0.5 bg-slate-950/95 text-[9px] sm:text-[10px] ml:text-[9px] leading-tight tabular-nums shrink-0">
          <span className="hidden sm:inline ml:hidden font-mono font-bold text-amber-300 shrink-0">
            C{card.cost}
          </span>
          <span className="truncate mr-1 sm:mx-1 ml:mx-0 ml:mr-1 text-slate-100 font-semibold">
            {card.name}
          </span>
          <span className="font-mono text-[8px] sm:text-[10px] ml:text-[8px] text-slate-400 shrink-0">
            L{effectiveLevel}
          </span>
        </div>

        {/* Portrait frame */}
        <div className="relative aspect-[5/5] ml:aspect-auto ml:flex-1 ml:min-h-0 w-full overflow-hidden bg-slate-950">
          {!imgFailed ? (
            <img
              src={cardImageUrl(card.id)}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="pixelated w-full h-full object-cover object-[50%_18%]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[10px] sm:text-xs text-slate-400 p-1 text-center">
              {card.name}
            </div>
          )}

          {card.stars === 5 && (
            <div
              aria-hidden="true"
              className="legendary-foil-sheen pointer-events-none absolute inset-0 rounded-lg"
            />
          )}

          {/* Shield overlay badge */}
          {shield > 0 && (
            <div className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-400/60 text-[9px] sm:text-[10px] ml:text-[9px] font-mono font-bold text-sky-200 tabular-nums leading-none">
              <Shield className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-sky-300" />
              {shield}
            </div>
          )}

          {/* Status row overlay */}
          {unit && Object.keys(unit.statuses).length > 0 && (
            <div className="absolute inset-x-0.5 sm:inset-x-1 bottom-0.5 sm:bottom-1 z-10">
              <StatusIconsRow
                statuses={unit.statuses}
                burnDamage={unit.burnDamage}
                onInspectStatus={onInspectStatus}
              />
            </div>
          )}
        </div>

        {/* Live HP bar */}
        <div className="px-1 sm:px-1.5 pt-1 sm:pt-1.5 pb-1 ml:px-1 ml:pt-0.5 ml:pb-0.5 bg-slate-950/95 space-y-0.5 sm:space-y-1 ml:space-y-0.5 shrink-0">
          <div className="w-full h-1.5 sm:h-2 ml:h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-500' : 'bg-rose-500'
              }`}
              style={{ width: `${hpPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[9px] sm:text-[11px] ml:text-[10px] font-mono font-semibold tabular-nums tracking-tighter sm:tracking-normal ml:tracking-tight leading-none">
            <span className="inline-flex items-center gap-0.5 text-rose-300">
              <Swords className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml:w-2.5 ml:h-2.5 shrink-0" />
              {currentAtk}
            </span>
            <span className="inline-flex items-center gap-0.5 text-emerald-300">
              <Heart className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml:w-2.5 ml:h-2.5 shrink-0" />
              {currentHp}
            </span>
          </div>
        </div>
      </div>

      {zoomOpen && (
        <CardInspectModal
          card={card}
          level={effectiveLevel}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
}
