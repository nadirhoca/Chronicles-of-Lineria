import { useMemo, useState } from 'react';
import { AlertCircle, Check, Eye, Minus, Plus, Search } from 'lucide-react';
import type { Faction, StarRating } from '../types/game';
import { CARD_BY_ID, getCard, statsAtLevel } from '../data';
import { validateDeck } from '../engine/deckValidator';
import { useGameStore } from '../store/useGameStore';
import { useActiveGameStore } from '../store/activeStore';
import { CardFace, CardInspectModal, FACTION_META } from '../components/CardFace';
import { playSfx } from '../utils/sfx';

export function DeckBuilderScreen() {
  const hero = useActiveGameStore((s) => s.hero);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const addCardToDeck = useActiveGameStore((s) => s.addCardToDeck);
  const removeCardFromDeck = useActiveGameStore((s) => s.removeCardFromDeck);

  const [factionFilter, setFactionFilter] = useState<'all' | Faction>('all');
  const [starFilter, setStarFilter] = useState<'all' | StarRating>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [inspectTarget, setInspectTarget] = useState<{ cardId: string; level: number } | null>(null);

  const deckStatus = useMemo(
    () => validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, hero.deckInstanceIds),
    [hero.level, hero.ownedCards, hero.deckInstanceIds]
  );

  const equippedSet = useMemo(() => new Set(hero.deckInstanceIds), [hero.deckInstanceIds]);

  const activeDeckCards = useMemo(
    () =>
      hero.deckInstanceIds
        .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [hero.deckInstanceIds, hero.ownedCards]
  );

  const filteredCollection = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hero.ownedCards
      .filter((owned) => {
        const def = getCard(owned.definitionId);
        if (factionFilter !== 'all' && def.faction !== factionFilter) return false;
        if (starFilter !== 'all' && def.stars !== starFilter) return false;
        if (q && !def.name.toLowerCase().includes(q) && !def.id.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = getCard(a.definitionId);
        const db = getCard(b.definitionId);
        if (db.stars !== da.stars) return db.stars - da.stars;
        if (b.level !== a.level) return b.level - a.level;
        return da.cost - db.cost;
      });
  }, [hero.ownedCards, factionFilter, starFilter, searchQuery]);

  const handleAdd = (instanceId: string) => {
    const res = addCardToDeck(instanceId);
    if (!res.ok) {
      setFeedbackError(res.reason ?? 'Cannot add card to War Deck.');
    } else {
      setFeedbackError(null);
      playSfx('click', sfxEnabled);
    }
  };

  const handleRemove = (instanceId: string) => {
    removeCardFromDeck(instanceId);
    setFeedbackError(null);
    playSfx('click', sfxEnabled);
  };

  const costPct = Math.min(100, Math.round((deckStatus.totalCost / deckStatus.maxCost) * 100));
  const slotPct = Math.min(100, Math.round((deckStatus.totalSlots / deckStatus.maxSlots) * 100));

  return (
    <div className="space-y-6">
      {/* Header + Meters */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-100">War Deck Builder</h1>
            <p className="mt-1 text-sm text-slate-400">
              Hero Level {hero.level} permits up to {deckStatus.maxCost} total Cost across{' '}
              {deckStatus.maxSlots} slots. Duplicate copies of a card are allowed.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 w-full lg:w-auto lg:min-w-[380px] tabular-nums">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Cost Meter</span>
                <span className="font-semibold text-amber-300">
                  {deckStatus.totalCost} / {deckStatus.maxCost}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-200"
                  style={{ width: `${costPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Slot Meter</span>
                <span className="font-semibold text-sky-300">
                  {deckStatus.totalSlots} / {deckStatus.maxSlots}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-200"
                  style={{ width: `${slotPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Inline error feedback banner when blocked */}
        {feedbackError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-sm text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{feedbackError}</span>
          </div>
        )}

        {/* Active War Deck Strip */}
        <div className="mt-6 pt-5 border-t border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Equipped War Deck ({activeDeckCards.length} / {deckStatus.maxSlots})
            </h2>
            <span className="text-xs text-slate-400">Click Remove to free Cost or Slots</span>
          </div>

          {activeDeckCards.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 py-8 text-center text-sm text-slate-400">
              Your War Deck is empty. Add cards from your collection below.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
              {activeDeckCards.map((owned) => {
                const def = getCard(owned.definitionId);
                return (
                  <div
                    key={owned.instanceId}
                    className="rounded-lg border border-amber-500/40 bg-slate-950/80 p-2.5 flex flex-col items-center"
                  >
                    <CardFace
                      cardId={owned.definitionId}
                      level={owned.level}
                      variant="full"
                      onClick={() =>
                        setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                      }
                      className="w-full max-w-[140px]"
                    />
                    <div className="mt-2 w-full text-center">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {def.name}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        Cost {def.cost} · Lv {owned.level}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(owned.instanceId)}
                      className="mt-2 w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-slate-800 hover:bg-rose-900/70 text-slate-200 hover:text-rose-100 text-xs font-medium transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Filters & Owned Collection */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Faction Segmented Filter */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto max-w-full thin-scroll">
              {(['all', 'kingdom', 'forest', 'earth', 'air'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFactionFilter(f)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    factionFilter === f
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  {f === 'all' ? 'All Factions' : FACTION_META[f].label}
                </button>
              ))}
            </div>

            {/* Star Filter */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto max-w-full thin-scroll">
              <button
                type="button"
                onClick={() => setStarFilter('all')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  starFilter === 'all'
                    ? 'bg-slate-700 text-slate-100'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                All ★
              </button>
              {([1, 2, 3, 4, 5] as StarRating[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStarFilter(s)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                    starFilter === s
                      ? 'bg-slate-700 text-amber-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {s}★
                </button>
              ))}
            </div>
          </div>

          {/* Search */}
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search owned cards..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {filteredCollection.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No owned cards match your current filters.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {filteredCollection.map((owned) => {
              const def = getCard(owned.definitionId);
              const stats = statsAtLevel(def, owned.level);
              const isEquipped = equippedSet.has(owned.instanceId);

              let blockReason: string | null = null;
              if (!isEquipped) {
                if (deckStatus.totalSlots + 1 > deckStatus.maxSlots) {
                  blockReason = `Slot cap reached (${deckStatus.totalSlots}/${deckStatus.maxSlots})`;
                } else if (deckStatus.totalCost + def.cost > deckStatus.maxCost) {
                  blockReason = `Needs ${def.cost} Cost (${deckStatus.maxCost - deckStatus.totalCost} left)`;
                }
              }

              return (
                <div
                  key={owned.instanceId}
                  className={`rounded-lg border p-3 flex flex-col justify-between transition-colors ${
                    isEquipped
                      ? 'border-amber-500/50 bg-amber-950/15'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="flex flex-col items-center">
                    <CardFace
                      cardId={owned.definitionId}
                      level={owned.level}
                      variant="full"
                      dimmed={Boolean(blockReason)}
                      onClick={() =>
                        setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                      }
                      className="w-full max-w-[155px]"
                    />
                    <div className="mt-2.5 w-full text-center">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {def.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        Cost {def.cost} · ATK {stats.atk} · HP {stats.hp}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {isEquipped ? (
                      <button
                        type="button"
                        onClick={() => handleRemove(owned.instanceId)}
                        className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-500/20 border border-amber-500/50 text-amber-200 hover:bg-rose-900/60 hover:border-rose-500/50 hover:text-rose-100 text-xs font-semibold transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Equipped
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAdd(owned.instanceId)}
                          title={blockReason ?? `Add ${def.name} to War Deck`}
                          className={`w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            blockReason
                              ? 'bg-slate-900 border border-slate-800 text-slate-500 hover:border-rose-500/50 hover:text-rose-300'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add to Deck
                        </button>
                        {blockReason && (
                          <p className="text-[10px] text-rose-400 text-center leading-tight">
                            {blockReason}
                          </p>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                      }
                      className="w-full inline-flex items-center justify-center gap-1 py-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      <Eye className="w-3 h-3" />
                      Inspect
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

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
