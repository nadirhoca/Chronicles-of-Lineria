import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Faction, StarRating } from '../types/game';
import { CARDS } from '../data';
import { useActiveGameStore } from '../store/activeStore';
import { CardFace, FACTION_META } from '../components/CardFace';

export function CollectionScreen() {
  const ownedCards = useActiveGameStore((s) => s.hero.ownedCards);

  const [factionFilter, setFactionFilter] = useState<'all' | Faction>('all');
  const [starFilter, setStarFilter] = useState<'all' | StarRating>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'owned' | 'missing'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const ownedCountByDef = useMemo(() => {
    const map = new Map<string, { count: number; maxLevel: number }>();
    for (const c of ownedCards) {
      const prev = map.get(c.definitionId);
      if (!prev) {
        map.set(c.definitionId, { count: 1, maxLevel: c.level });
      } else {
        map.set(c.definitionId, {
          count: prev.count + 1,
          maxLevel: Math.max(prev.maxLevel, c.level),
        });
      }
    }
    return map;
  }, [ownedCards]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CARDS.filter((card) => {
      if (factionFilter !== 'all' && card.faction !== factionFilter) return false;
      if (starFilter !== 'all' && card.stars !== starFilter) return false;
      const owned = ownedCountByDef.has(card.id);
      if (ownershipFilter === 'owned' && !owned) return false;
      if (ownershipFilter === 'missing' && owned) return false;
      if (q && !card.name.toLowerCase().includes(q) && !card.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [factionFilter, starFilter, ownershipFilter, searchQuery, ownedCountByDef]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">100-Card Codex</h1>
          <p className="mt-1 text-sm text-slate-400">
            Browse all 100 warriors across Kingdom, Forest, Earth, and Air. Click any card to
            inspect stats and Lv 0 / Lv 5 / Lv 10 skills.
          </p>
        </div>
        <div className="text-sm text-slate-300 tabular-nums shrink-0">
          Discovered:{' '}
          <span className="font-bold text-amber-300">
            {ownedCountByDef.size} / {CARDS.length}
          </span>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              {(['all', 'kingdom', 'forest', 'earth', 'air'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFactionFilter(f)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    factionFilter === f
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  {f === 'all' ? 'All' : FACTION_META[f].label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setStarFilter('all')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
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
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors tabular-nums ${
                    starFilter === s
                      ? 'bg-slate-700 text-amber-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {s}★
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              {(['all', 'owned', 'missing'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOwnershipFilter(mode)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                    ownershipFilter === mode
                      ? 'bg-slate-700 text-slate-100'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 100 cards..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
          {filtered.map((card) => {
            const ownedInfo = ownedCountByDef.get(card.id);
            return (
              <div key={card.id} className="flex flex-col items-center">
                <CardFace
                  cardId={card.id}
                  level={ownedInfo?.maxLevel ?? 0}
                  variant="full"
                  enableZoom
                  dimmed={!ownedInfo}
                  className="w-full max-w-[168px]"
                />
                <div className="mt-2 w-full text-center">
                  <div className="text-xs font-semibold text-slate-200 truncate">{card.name}</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {ownedInfo ? `Owned ×${ownedInfo.count}` : 'Undiscovered'} · Cost {card.cost}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
