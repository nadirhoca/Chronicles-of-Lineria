import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Eye,
  Heart,
  Lock,
  Minus,
  Plus,
  Shield,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { CARD_BY_ID, cardImageUrl, getCard, statsAtLevel } from '../data';
import { PVP_MAX_POWERUPS, PVP_POWERUPS, PVP_POWERUP_BY_ID } from '../data/pvpPowerups';
import { getHeroMaxHp, getMaxDeckCost, getMaxDeckSlots } from '../engine/heroProgression';
import { validateDeck } from '../engine/deckValidator';
import { usePvpBlitzStore } from '../store/usePvpBlitzStore';
import { useGameStore } from '../store/useGameStore';
import { CardInspectModal } from '../components/CardFace';
import { playSfx } from '../utils/sfx';

interface PvpLockInScreenProps {
  remainingSeconds: number;
  localName: string;
  localLocked: boolean;
  rivalName: string;
  rivalLocked: boolean;
  isAiPractice: boolean;
  loadoutError?: string | null;
  onUpdateLocalName?: (name: string) => void;
  onLockIn: () => void;
  onLeaveMatch?: () => void;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PvpLockInScreen({
  remainingSeconds,
  localName,
  localLocked,
  rivalName,
  rivalLocked,
  isAiPractice,
  loadoutError,
  onUpdateLocalName,
  onLockIn,
  onLeaveMatch,
}: PvpLockInScreenProps) {
  const hero = usePvpBlitzStore((s) => s.hero);
  const purchasedPowerups = usePvpBlitzStore((s) => s.purchasedPowerups);
  const addCardToDeck = usePvpBlitzStore((s) => s.addCardToDeck);
  const removeCardFromDeck = usePvpBlitzStore((s) => s.removeCardFromDeck);
  const buyPowerup = usePvpBlitzStore((s) => s.buyPowerup);
  const refundPowerup = usePvpBlitzStore((s) => s.refundPowerup);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [inspectTarget, setInspectTarget] = useState<{ cardId: string; level: number } | null>(null);

  const deckStatus = useMemo(
    () => validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, hero.deckInstanceIds),
    [hero.level, hero.ownedCards, hero.deckInstanceIds]
  );

  const equippedSet = useMemo(() => new Set(hero.deckInstanceIds), [hero.deckInstanceIds]);
  const maxCost = getMaxDeckCost(hero.level);
  const maxSlots = getMaxDeckSlots(hero.level);
  const maxHp = getHeroMaxHp(hero.level);

  const activeDeckCards = useMemo(
    () =>
      hero.deckInstanceIds
        .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [hero.deckInstanceIds, hero.ownedCards]
  );

  const benchCards = useMemo(
    () =>
      hero.ownedCards
        .filter((c) => !equippedSet.has(c.instanceId))
        .sort((a, b) => {
          const da = getCard(a.definitionId);
          const db = getCard(b.definitionId);
          if (db.stars !== da.stars) return db.stars - da.stars;
          if (b.level !== a.level) return b.level - a.level;
          return da.cost - db.cost;
        }),
    [hero.ownedCards, equippedSet]
  );

  const canLock = hero.deckInstanceIds.length > 0 && deckStatus.valid && !localLocked;
  const urgent = remainingSeconds <= 15;

  const handleAdd = (instanceId: string) => {
    if (localLocked) return;
    const res = addCardToDeck(instanceId);
    if (res.ok) {
      playSfx('click', sfxEnabled);
      setFeedback(null);
    } else if (res.reason) {
      setFeedback(res.reason);
    }
  };

  const handleRemove = (instanceId: string) => {
    if (localLocked || hero.deckInstanceIds.length <= 1) return;
    removeCardFromDeck(instanceId);
    playSfx('click', sfxEnabled);
    setFeedback(null);
  };

  const handleBuy = (powerupId: string) => {
    if (localLocked) return;
    const res = buyPowerup(powerupId);
    if (res.ok) {
      playSfx('upgrade', sfxEnabled);
      setFeedback(null);
    } else if (res.reason) {
      setFeedback(res.reason);
    }
  };

  const handleRefund = (idx: number) => {
    if (localLocked) return;
    const res = refundPowerup(idx);
    if (res.ok) {
      playSfx('click', sfxEnabled);
      setFeedback(null);
    }
  };

  const powerupIcon = (effectType: string) => {
    switch (effectType) {
      case 'cd_reduce':
        return <Zap className="w-4 h-4 text-amber-300 shrink-0" />;
      case 'unit_shield':
        return <Shield className="w-4 h-4 text-sky-300 shrink-0" />;
      case 'extra_deploy':
        return <Swords className="w-4 h-4 text-rose-300 shrink-0" />;
      default:
        return <Heart className="w-4 h-4 text-emerald-300 shrink-0" />;
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0f1c] text-slate-100 flex flex-col">
      {/* Sticky Lock-In Header */}
      <header className="sticky top-0 z-30 border-b border-amber-500/40 bg-[#0d1424]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-amber-300 whitespace-nowrap">
              <Lock className="w-4 h-4" />
              Stage 2 · War Council Lock-In
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono text-base font-bold tabular-nums ${
                urgent ? 'text-rose-400 animate-pulse' : 'text-slate-100'
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatClock(remainingSeconds)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
              <Coins className="w-3.5 h-3.5" />
              {hero.gold.toLocaleString()} G
            </span>
            <span className="text-slate-300">
              Lv <strong className="text-slate-100">{hero.level}</strong> ·{' '}
              <strong className="text-rose-300">{maxHp.toLocaleString()}</strong> HP
            </span>
            <span className="hidden sm:inline text-slate-400">
              {rivalName}:{' '}
              <strong className={rivalLocked ? 'text-emerald-300' : 'text-amber-200'}>
                {isAiPractice ? 'Ready ✓' : rivalLocked ? 'Locked In ✓' : 'Finalizing...'}
              </strong>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 space-y-5">
        {loadoutError && (
          <div className="rounded-xl border border-rose-500/55 bg-rose-950/40 p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-rose-200">
            <span className="font-semibold">{loadoutError}</span>
            {onLeaveMatch && (
              <button
                type="button"
                onClick={onLeaveMatch}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap"
              >
                Leave
              </button>
            )}
          </div>
        )}

        {localLocked && !loadoutError && (
          <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-200">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Check className="w-4 h-4 text-emerald-400" />
              Loadout Locked In! Waiting for {rivalName} to finalize...
            </span>
            <span className="font-mono text-xs text-emerald-300/90 tabular-nums">
              Duel starts automatically when both lock in or timer hits 0:00
            </span>
          </div>
        )}

        {feedback && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Finalize War Deck */}
          <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h1 className="font-display text-lg sm:text-xl font-bold text-slate-100">
                  Finalize War Deck
                </h1>
                <p className="text-xs text-slate-400">
                  PvE Campaign is locked. Make last-second deck swaps before entering the 3-Zone Duel.
                </p>
              </div>
              <div className="text-right font-mono text-xs tabular-nums">
                <div className={deckStatus.totalCost <= maxCost ? 'text-emerald-300' : 'text-rose-400'}>
                  Cost {deckStatus.totalCost}/{maxCost}
                </div>
                <div
                  className={
                    activeDeckCards.length <= maxSlots ? 'text-sky-300' : 'text-rose-400'
                  }
                >
                  Slots {activeDeckCards.length}/{maxSlots}
                </div>
              </div>
            </div>

            {/* Editable Duel Name (P2P Only) */}
            {onUpdateLocalName && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5">
                <label
                  htmlFor="lockin-duel-name"
                  className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 whitespace-nowrap"
                >
                  Duel Name (P2P Only)
                </label>
                <input
                  id="lockin-duel-name"
                  type="text"
                  maxLength={28}
                  disabled={localLocked}
                  value={localName}
                  onChange={(e) => onUpdateLocalName(e.target.value)}
                  placeholder="Warden of Lineria"
                  className="w-full sm:w-64 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                />
              </div>
            )}

            {/* Active Deck Cards */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Active Duel Deck ({activeDeckCards.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeDeckCards.map((owned) => {
                  const def = getCard(owned.definitionId);
                  const st = statsAtLevel(def, owned.level);
                  return (
                    <div
                      key={owned.instanceId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/15 p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <img
                          src={cardImageUrl(def.id)}
                          alt={def.name}
                          className="pixelated w-9 h-12 object-cover rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">{def.name}</div>
                          <div className="text-[10px] text-amber-300 tabular-nums">
                            {'★'.repeat(def.stars)} · Lv {owned.level} · C{def.cost} · CD {def.waitTime}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                            ATK {st.atk} · HP {st.hp}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={localLocked || activeDeckCards.length <= 1}
                        onClick={() => handleRemove(owned.instanceId)}
                        className="p-1.5 rounded-md border border-slate-700 hover:border-rose-500/60 disabled:opacity-35 text-slate-300 hover:text-rose-300 shrink-0"
                        aria-label={`Remove ${def.name}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bench Collection */}
            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Blitz Bench ({benchCards.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {benchCards.map((owned) => {
                  const def = getCard(owned.definitionId);
                  const st = statsAtLevel(def, owned.level);
                  const wouldFit =
                    activeDeckCards.length < maxSlots && deckStatus.totalCost + def.cost <= maxCost;
                  return (
                    <div
                      key={owned.instanceId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <img
                          src={cardImageUrl(def.id)}
                          alt={def.name}
                          className="pixelated w-8 h-11 object-cover rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-200 truncate">
                            {def.name}
                          </div>
                          <div className="text-[10px] text-amber-300 tabular-nums">
                            {'★'.repeat(def.stars)} · Lv {owned.level} · C{def.cost}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                            ATK {st.atk} · HP {st.hp}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                          }
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-200"
                          aria-label={`Inspect ${def.name}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={localLocked || !wouldFit}
                          onClick={() => handleAdd(owned.instanceId)}
                          className="p-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-600 text-emerald-300"
                          aria-label={`Add ${def.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right: Tactical PvP Powerups Shop */}
          <section className="lg:col-span-5 rounded-xl border border-amber-500/35 bg-[#111827] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-amber-300 font-display text-lg font-bold">
                    <Sparkles className="w-4 h-4" />
                    Tactical Powerups
                  </div>
                  <p className="text-xs text-slate-400">
                    Spend leftover Blitz Gold on up to {PVP_MAX_POWERUPS} one-time Arena charges.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-amber-200 tabular-nums whitespace-nowrap">
                  {purchasedPowerups.length} / {PVP_MAX_POWERUPS}
                </span>
              </div>

              {/* Equipped Powerup Slots */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Equipped for Duel (tap to refund)
                </div>
                {purchasedPowerups.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">No powerups equipped yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {purchasedPowerups.map((id, idx) => {
                      const pw = PVP_POWERUP_BY_ID[id];
                      if (!pw) return null;
                      return (
                        <button
                          key={`${id}-${idx}`}
                          type="button"
                          disabled={localLocked}
                          onClick={() => handleRefund(idx)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-rose-500/20 hover:border-rose-500/50 disabled:hover:bg-amber-500/15 text-xs font-semibold text-amber-100 transition-colors"
                          title={localLocked ? pw.description : `Refund ${pw.name} (+${pw.cost}G)`}
                        >
                          {powerupIcon(pw.effectType)}
                          <span>{pw.name}</span>
                          {!localLocked && <span className="text-[10px] text-rose-300">×</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Shop Catalog */}
              <div className="space-y-2.5">
                {PVP_POWERUPS.map((pw) => {
                  const canAfford =
                    hero.gold >= pw.cost && purchasedPowerups.length < PVP_MAX_POWERUPS;
                  return (
                    <div
                      key={pw.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {powerupIcon(pw.effectType)}
                          <span className="text-sm font-bold text-slate-100">{pw.name}</span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{pw.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled={localLocked || !canAfford}
                        onClick={() => handleBuy(pw.id)}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold tabular-nums transition-colors whitespace-nowrap"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {pw.cost}G
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lock-In CTA */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <button
                type="button"
                disabled={!canLock}
                onClick={() => {
                  playSfx('victory', sfxEnabled);
                  onLockIn();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm transition-colors"
              >
                <Lock className="w-4 h-4" />
                {localLocked ? 'Locked In — Waiting for Rival' : 'Lock In War Deck & Enter Duel'}
              </button>
              <p className="text-[11px] text-center text-slate-500">
                Coin flip picks first turn. Both players start with their exact Hero Max HP.
              </p>
            </div>
          </section>
        </div>
      </main>

      {inspectTarget && (
        <CardInspectModal
          card={getCard(inspectTarget.cardId)}
          level={inspectTarget.level}
          onClose={() => setInspectTarget(null)}
        />
      )}
    </div>
  );
}
