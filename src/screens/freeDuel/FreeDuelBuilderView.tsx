import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Check,
  Edit3,
  Heart,
  Layers,
  Lock,
  Minus,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Swords,
  Trash2,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { CardDefinition, Faction, StarRating } from '../../types/game';
import { CARD_BY_ID, cardImageUrl, getSkill, statsAtLevel } from '../../data';
import {
  autoBuildFreeDuelDeck,
  canAddFreeDuelCard,
  computeFreeDuelHeroMaxHp,
  FREE_DUEL_ALL_FACTIONS,
  FREE_DUEL_ALL_STARS,
  FREE_DUEL_HIERARCHY_CAPS,
  getEligibleFreeDuelCards,
  validateFreeDuelDeck,
  validateFreeDuelRules,
  type FreeDuelAiStyle,
  type FreeDuelAutoArchetype,
  type FreeDuelRules,
  type FreeDuelTurnSeconds,
} from '../../engine/freeDuel';
import {
  deleteFreeDuelDeck,
  FREE_DUEL_MAX_SAVED_DECKS,
  loadSavedFreeDuelDecks,
  renameFreeDuelDeck,
  saveFreeDuelDeck,
  type SavedFreeDuelDeck,
} from '../../utils/freeDuelDecksStorage';
import { CardFace, CardInspectModal, FACTION_META } from '../../components/CardFace';
import { useGameStore } from '../../store/useGameStore';
import { playSfx } from '../../utils/sfx';
import { AI_STYLES, summarizeRulesLine, type SortKey } from './freeDuelShared';

export interface FreeDuelBuilderViewProps {
  inRoom: boolean;
  isHost: boolean;
  isGuest: boolean;
  peerConnected: boolean;
  rules: FreeDuelRules;
  duelTurnSeconds: FreeDuelTurnSeconds;
  aiStyle: FreeDuelAiStyle;
  deckCardIds: string[];
  onChangeDeckCardIds: (nextIds: string[]) => void;
  rivalName: string | null;
  localLocked: boolean;
  rivalLocked: boolean;
  lockError: string | null;
  onLeaveRoom: () => void;
  onBackToLoungeFromBuild: () => void;
  onStartSoloDuel: () => void;
  onLockP2pDeck: () => void;
}

export function FreeDuelBuilderView({
  inRoom,
  isHost,
  isGuest,
  peerConnected,
  rules,
  duelTurnSeconds,
  aiStyle,
  deckCardIds,
  onChangeDeckCardIds,
  rivalName,
  localLocked,
  rivalLocked,
  lockError,
  onLeaveRoom,
  onBackToLoungeFromBuild,
  onStartSoloDuel,
  onLockP2pDeck,
}: FreeDuelBuilderViewProps) {
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);

  const [factionFilter, setFactionFilter] = useState<Faction | 'all'>('all');
  const [starFilter, setStarFilter] = useState<StarRating | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('stars_desc');
  const [inspectCard, setInspectCard] = useState<CardDefinition | null>(null);
  const [autoSeedCounter, setAutoSeedCounter] = useState(1);

  const [savedDecksOpen, setSavedDecksOpen] = useState(false);
  const [savedDecks, setSavedDecks] = useState<SavedFreeDuelDeck[]>(() => loadSavedFreeDuelDecks());
  const [newDeckName, setNewDeckName] = useState('');
  const [savedDeckMsg, setSavedDeckMsg] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const rulesCheck = useMemo(() => validateFreeDuelRules(rules), [rules]);
  const heroMaxHp = useMemo(() => computeFreeDuelHeroMaxHp(rules), [rules]);
  const eligibleCards = useMemo(() => getEligibleFreeDuelCards(rules), [rules]);
  const deckCheck = useMemo(() => validateFreeDuelDeck(deckCardIds, rules), [deckCardIds, rules]);

  const deckCopyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const id of deckCardIds) {
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [deckCardIds]);

  const maxCopies = rules.singleton ? 1 : 2;
  const isMirrorGuest = inRoom && isGuest && rules.mirrorMatch;

  const getAddBlockReason = (card: CardDefinition): string | null => {
    if (localLocked) return 'Locked';
    const check = canAddFreeDuelCard(card.id, deckCardIds, rules);
    return check.allowed ? null : (check.reason ?? 'Blocked');
  };

  const handleAddCard = (card: CardDefinition) => {
    if (localLocked) return;
    if (getAddBlockReason(card) !== null) return;
    playSfx('click', sfxEnabled);
    onChangeDeckCardIds([...deckCardIds, card.id]);
  };

  const handleRemoveOneCard = (cardId: string) => {
    if (localLocked) return;
    const idx = deckCardIds.lastIndexOf(cardId);
    if (idx === -1) return;
    playSfx('click', sfxEnabled);
    const next = [...deckCardIds];
    next.splice(idx, 1);
    onChangeDeckCardIds(next);
  };

  const handleRemoveAtIndex = (index: number) => {
    if (localLocked) return;
    playSfx('click', sfxEnabled);
    const next = [...deckCardIds];
    next.splice(index, 1);
    onChangeDeckCardIds(next);
  };

  const handleAutoBuild = (archetype: FreeDuelAutoArchetype) => {
    if (localLocked || !rulesCheck.valid) return;
    const seed = ((Date.now() ^ (autoSeedCounter * 2654435761)) & 0x7fffffff) || 1;
    setAutoSeedCounter((c) => c + 1);
    const built = autoBuildFreeDuelDeck(seed, rules, archetype);
    if (built.length > 0) {
      playSfx('deploy', sfxEnabled);
      onChangeDeckCardIds(built);
    }
  };

  const handleStripInvalidCards = () => {
    if (localLocked) return;
    const allowedFactions = new Set<Faction>(rules.allowedFactions);
    const allowedStars =
      rules.starMode === 'custom' ? new Set<StarRating>(rules.allowedStars) : null;
    const next: string[] = [];
    const copyCounts: Record<string, number> = {};
    const starCounts: Record<StarRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let cost = 0;

    for (const id of deckCardIds) {
      const def = CARD_BY_ID[id];
      if (!def) continue;
      if (next.length >= rules.maxCards) break;
      if (!allowedFactions.has(def.faction)) continue;
      if (allowedStars && !allowedStars.has(def.stars)) continue;
      if ((copyCounts[id] ?? 0) >= maxCopies) continue;
      if (rules.starMode === 'hierarchy') {
        const cap = FREE_DUEL_HIERARCHY_CAPS[def.stars];
        if (cap !== undefined && starCounts[def.stars] >= cap) continue;
      }
      if (rules.costCap !== null && cost + def.cost > rules.costCap) continue;

      next.push(id);
      copyCounts[id] = (copyCounts[id] ?? 0) + 1;
      starCounts[def.stars] += 1;
      cost += def.cost;
    }

    playSfx('click', sfxEnabled);
    onChangeDeckCardIds(next);
  };

  const filteredPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = eligibleCards.filter((card) => {
      if (factionFilter !== 'all' && card.faction !== factionFilter) return false;
      if (starFilter !== 'all' && card.stars !== starFilter) return false;
      if (q) {
        const nameMatch = card.name.toLowerCase().includes(q);
        const skillMatch = card.skills.some((slot) =>
          getSkill(slot.skillId).name.toLowerCase().includes(q)
        );
        if (!nameMatch && !skillMatch) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'cost_desc') return b.cost - a.cost || b.stars - a.stars || a.name.localeCompare(b.name);
      if (sortBy === 'cost_asc') return a.cost - b.cost || a.stars - b.stars || a.name.localeCompare(b.name);
      if (sortBy === 'atk_desc') {
        const sa = statsAtLevel(a, rules.cardLevel).atk;
        const sb = statsAtLevel(b, rules.cardLevel).atk;
        return sb - sa || a.name.localeCompare(b.name);
      }
      if (sortBy === 'hp_desc') {
        const sa = statsAtLevel(a, rules.cardLevel).hp;
        const sb = statsAtLevel(b, rules.cardLevel).hp;
        return sb - sa || a.name.localeCompare(b.name);
      }
      return b.stars - a.stars || b.cost - a.cost || a.name.localeCompare(b.name);
    });
    return sorted;
  }, [eligibleCards, factionFilter, starFilter, searchQuery, sortBy, rules.cardLevel]);

  const handleSaveNewDeck = (overwriteId?: string) => {
    const res = saveFreeDuelDeck(newDeckName, deckCardIds, overwriteId);
    setSavedDecks(res.decks);
    if (res.ok) {
      playSfx('upgrade', sfxEnabled);
      setNewDeckName('');
      setSavedDeckMsg(overwriteId ? 'Deck slot updated.' : `Saved "${res.deck?.name}".`);
    } else {
      setSavedDeckMsg(res.error ?? 'Could not save deck.');
    }
  };

  const handleLoadSavedDeck = (deck: SavedFreeDuelDeck) => {
    if (localLocked) return;
    playSfx('deploy', sfxEnabled);
    onChangeDeckCardIds([...deck.cardIds]);
    setSavedDecksOpen(false);
    setSavedDeckMsg(null);
  };

  const handleCommitRename = (id: string) => {
    const updated = renameFreeDuelDeck(id, renameDraft);
    setSavedDecks(updated);
    setRenamingId(null);
    setRenameDraft('');
    playSfx('click', sfxEnabled);
  };

  const handleDeleteSavedDeck = (id: string) => {
    const updated = deleteFreeDuelDeck(id);
    setSavedDecks(updated);
    setSavedDeckMsg('Deck deleted.');
    playSfx('click', sfxEnabled);
  };

    return (
      <div className="min-h-screen bg-[#0a0f1c] text-slate-100 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0d1424]/95 backdrop-blur-md px-3 sm:px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={inRoom ? onLeaveRoom : onBackToLoungeFromBuild}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              {inRoom ? 'Leave Room' : 'Edit Rules'}
            </button>

            <div className="text-center min-w-0">
              <div className="font-display text-sm sm:text-base font-bold text-slate-100 truncate">
                {inRoom && rules.mirrorMatch
                  ? isHost
                    ? 'Build Shared Mirror Deck'
                    : 'Mirror Match — Awaiting Host'
                  : 'Free Duel Deck Builder'}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-400 truncate tabular-nums">
                {summarizeRulesLine(rules, duelTurnSeconds)}
              </div>
            </div>

            <div className="text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0">
              HP <span className="text-emerald-300 font-semibold">{heroMaxHp.toLocaleString()}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
          {lockError && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{lockError}</span>
            </div>
          )}

          {/* Mirror Match Guest Waiting View */}
          {isMirrorGuest ? (
            <section className="max-w-2xl mx-auto rounded-xl border border-amber-500/40 bg-[#111827] p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl border border-amber-500/40 bg-amber-500/15 flex items-center justify-center text-amber-300 shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Mirror Match Active
                  </div>
                  <h1 className="font-display text-xl font-bold text-slate-100">
                    Waiting for Host to lock the shared Mirror Deck...
                  </h1>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                <strong>{rivalName || 'Host'}</strong> is assembling the shared deck under the active
                rules below. Once locked, your client validates the deck automatically and both
                players battle with identical cards.
              </p>

              <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-slate-400">Cost Limit</div>
                  <div className="mt-0.5 font-semibold text-amber-300">
                    {rules.costCap === null ? 'Unlimited' : rules.costCap}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Card Level</div>
                  <div className="mt-0.5 font-semibold text-slate-100">Lv {rules.cardLevel}</div>
                </div>
                <div>
                  <div className="text-slate-400">Hero Max HP</div>
                  <div className="mt-0.5 font-semibold text-emerald-300">
                    {heroMaxHp.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Star Rules</div>
                  <div className="mt-0.5 font-semibold text-slate-100">
                    {rules.starMode === 'hierarchy'
                      ? 'Hierarchy (1×5★, 2×4★, 3×3★)'
                      : [...rules.allowedStars].sort((a, b) => a - b).map((s) => `${s}★`).join(', ')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Factions</div>
                  <div className="mt-0.5 font-semibold text-slate-100 capitalize">
                    {rules.allowedFactions.join(', ')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Copy Limit / Turn</div>
                  <div className="mt-0.5 font-semibold text-slate-100">
                    {rules.singleton ? '1 copy' : '2 copies'} · {duelTurnSeconds}s
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                <span className="inline-flex items-center gap-1.5">
                  {peerConnected ? (
                    <>
                      <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Connected to {rivalName || 'Host'}</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-rose-400" />
                      <span className="text-rose-300">Reconnecting...</span>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 font-semibold"
                >
                  Leave Room
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* Live Deck Meters + Lock/Launch Bar */}
              <section className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Live Meters */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-400">Cost </span>
                      <span
                        className={`font-mono font-bold text-sm ${
                          rules.costCap !== null && deckCheck.totalCost > rules.costCap
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {deckCheck.totalCost} / {rules.costCap === null ? '∞' : rules.costCap}
                      </span>
                    </div>
                    <span className="text-slate-700" aria-hidden="true">·</span>
                    <div>
                      <span className="text-slate-400">Cards </span>
                      <span
                        className={`font-mono font-bold text-sm ${
                          deckCardIds.length < rules.minCards || deckCardIds.length > rules.maxCards
                            ? 'text-rose-400'
                            : 'text-emerald-300'
                        }`}
                      >
                        {deckCardIds.length} / {rules.maxCards}
                      </span>
                      <span className="text-slate-500 ml-1">(min {rules.minCards})</span>
                    </div>
                    {rules.starMode === 'hierarchy' && (
                      <>
                        <span className="text-slate-700" aria-hidden="true">·</span>
                        <div className="font-mono text-slate-300">
                          <span className={deckCheck.starCounts[5] > 1 ? 'text-rose-400 font-bold' : 'text-amber-300'}>
                            5★: {deckCheck.starCounts[5]}/1
                          </span>
                          <span className="text-slate-600 mx-1.5">·</span>
                          <span className={deckCheck.starCounts[4] > 2 ? 'text-rose-400 font-bold' : 'text-violet-300'}>
                            4★: {deckCheck.starCounts[4]}/2
                          </span>
                          <span className="text-slate-600 mx-1.5">·</span>
                          <span className={deckCheck.starCounts[3] > 3 ? 'text-rose-400 font-bold' : 'text-sky-300'}>
                            3★: {deckCheck.starCounts[3]}/3
                          </span>
                        </div>
                      </>
                    )}
                    <span className="text-slate-700 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      All cards Lv <strong className="text-slate-200">{rules.cardLevel}</strong>
                    </span>
                  </div>

                  {/* Primary Action */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {inRoom && (
                      <span
                        className={`text-xs font-semibold mr-1 ${
                          rivalLocked ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {rules.mirrorMatch
                          ? `${rivalName || 'Guest'} waiting for your deck`
                          : rivalLocked
                          ? `${rivalName || 'Rival'} Locked ✓`
                          : `${rivalName || 'Rival'} building...`}
                      </span>
                    )}

                    {inRoom ? (
                      <button
                        type="button"
                        disabled={!deckCheck.valid || localLocked}
                        onClick={() => {
                          playSfx('deploy', sfxEnabled);
                          onLockP2pDeck();
                        }}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
                      >
                        {localLocked ? (
                          <>
                            <Check className="w-4 h-4" />
                            Locked — Waiting for {rivalName || 'Rival'}...
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4" />
                            {rules.mirrorMatch ? 'Lock Mirror Deck & Start' : 'Lock Deck'}
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!deckCheck.valid}
                        onClick={() => {
                          playSfx('deploy', sfxEnabled);
                          onStartSoloDuel();
                        }}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
                      >
                        <Swords className="w-4 h-4" />
                        Start Duel vs {AI_STYLES.find((s) => s.id === aiStyle)?.label} AI
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Validation Warning */}
                {!deckCheck.valid && deckCardIds.length > 0 && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{deckCheck.errors[0]}</span>
                    </div>
                    {!localLocked && deckCheck.errors.some((e) => !e.includes('at least')) && (
                      <button
                        type="button"
                        onClick={handleStripInvalidCards}
                        className="px-2.5 py-1 rounded bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-[11px] font-semibold text-rose-100 whitespace-nowrap"
                      >
                        Remove Illegal Cards
                      </button>
                    )}
                  </div>
                )}

                {/* Active Deck Strip */}
                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Current Deck ({deckCardIds.length}/{rules.maxCards})
                      {!localLocked && deckCardIds.length > 0 && (
                        <span className="text-slate-500 font-normal ml-1.5">
                          · Tap a card to remove
                        </span>
                      )}
                    </span>

                    {/* Quick Tools: Auto-Build, Clear, Saved Decks */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 hidden sm:inline mr-0.5">
                        Auto-Build:
                      </span>
                      {(
                        [
                          { id: 'balanced', label: 'Balanced' },
                          { id: 'aggro', label: 'Aggro' },
                          { id: 'control', label: 'Control' },
                          { id: 'random', label: 'Surprise Me' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={localLocked || !rulesCheck.valid}
                          onClick={() => handleAutoBuild(opt.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-amber-400/70 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-[11px] font-semibold text-slate-200 transition-colors whitespace-nowrap"
                        >
                          {opt.id === 'random' ? (
                            <Shuffle className="w-3 h-3 text-sky-300" />
                          ) : (
                            <Wand2 className="w-3 h-3 text-amber-300" />
                          )}
                          {opt.label}
                        </button>
                      ))}

                      <button
                        type="button"
                        disabled={localLocked || deckCardIds.length === 0}
                        onClick={() => {
                          playSfx('click', sfxEnabled);
                          onChangeDeckCardIds([]);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-rose-400/70 bg-slate-900 disabled:opacity-40 text-[11px] font-semibold text-slate-300 hover:text-rose-200 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSavedDecks(loadSavedFreeDuelDecks());
                          setSavedDeckMsg(null);
                          setSavedDecksOpen(true);
                          playSfx('click', sfxEnabled);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-[11px] font-semibold text-sky-200 transition-colors whitespace-nowrap"
                      >
                        <Bookmark className="w-3 h-3" />
                        Saved ({savedDecks.length}/{FREE_DUEL_MAX_SAVED_DECKS})
                      </button>
                    </div>
                  </div>

                  {deckCardIds.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 py-4 px-3 text-center text-xs text-slate-500">
                      Tap cards below to build your deck (3–10 cards) or press an Auto-Build preset above.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {deckCardIds.map((cardId, idx) => {
                        const def = CARD_BY_ID[cardId];
                        if (!def) return null;
                        const illegalFaction = !rules.allowedFactions.includes(def.faction);
                        const illegalStar =
                          rules.starMode === 'custom' && !rules.allowedStars.includes(def.stars);
                        const isIllegal = illegalFaction || illegalStar;
                        return (
                          <div
                            key={`${cardId}-${idx}`}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                              isIllegal
                                ? 'border-rose-500/70 bg-rose-950/35'
                                : 'border-slate-700/90 bg-slate-950/85'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setInspectCard(def)}
                              className="flex items-center gap-1.5 text-left min-w-0 hover:opacity-90 transition-opacity"
                              title={`Inspect ${def.name}`}
                            >
                              <img
                                src={cardImageUrl(def.id)}
                                alt={def.name}
                                className="pixelated w-6 h-8 object-cover rounded shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-slate-100 max-w-[100px] truncate">
                                  {def.name}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                                  C{def.cost} · {def.stars}★
                                </div>
                              </div>
                            </button>
                            {!localLocked && (
                              <button
                                type="button"
                                onClick={() => handleRemoveAtIndex(idx)}
                                className="p-1 rounded text-slate-500 hover:text-rose-300 shrink-0"
                                aria-label={`Remove ${def.name}`}
                                title={`Remove ${def.name}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* Card Pool Filters */}
              <section className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                  {/* Search */}
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search card or skill name..."
                      aria-label="Search eligible cards"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* Sort & Pool Count */}
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 text-xs">
                    <span className="text-slate-400 tabular-nums">
                      Showing <strong className="text-slate-200">{filteredPool.length}</strong> of{' '}
                      {eligibleCards.length} eligible
                    </span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                      aria-label="Sort cards"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value="stars_desc">Stars ↓</option>
                      <option value="cost_desc">Cost ↓</option>
                      <option value="cost_asc">Cost ↑</option>
                      <option value="atk_desc">ATK ↓</option>
                      <option value="hp_desc">HP ↓</option>
                    </select>
                  </div>
                </div>

                {/* Interactive Filter Row */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {/* Faction Filter */}
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-950/90 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setFactionFilter('all')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                        factionFilter === 'all'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      All Factions
                    </button>
                    {rules.allowedFactions.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFactionFilter(f)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                          factionFilter === f
                            ? 'bg-amber-500 text-slate-950'
                            : `${FACTION_META[f].text} hover:bg-slate-900`
                        }`}
                      >
                        {FACTION_META[f].label}
                      </button>
                    ))}
                  </div>

                  {/* Star Filter */}
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-950/90 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setStarFilter('all')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                        starFilter === 'all'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      All ★
                    </button>
                    {FREE_DUEL_ALL_STARS.filter(
                      (s) => rules.starMode === 'hierarchy' || rules.allowedStars.includes(s)
                    ).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStarFilter(s)}
                        className={`px-2 py-1 rounded-md font-mono font-semibold transition-colors whitespace-nowrap ${
                          starFilter === s
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-amber-300/80 hover:bg-slate-900'
                        }`}
                      >
                        {s}★
                      </button>
                    ))}
                  </div>
                </div>

                {/* Eligible Cards Grid */}
                {filteredPool.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No eligible cards match your current filters.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {filteredPool.map((card) => {
                      const copies = deckCopyCounts[card.id] ?? 0;
                      const blockReason = getAddBlockReason(card);
                      const stats = statsAtLevel(card, rules.cardLevel);
                      const dimmed = copies === 0 && blockReason !== null;

                      return (
                        <div
                          key={card.id}
                          className={`rounded-lg border p-2 flex flex-col gap-1.5 transition-colors ${
                            copies > 0
                              ? 'border-emerald-400/75 bg-emerald-950/20'
                              : 'border-slate-800 bg-slate-950/75 hover:border-slate-600'
                          }`}
                        >
                          <div className="relative">
                            <CardFace
                              cardId={card.id}
                              level={rules.cardLevel}
                              variant="full"
                              selected={copies > 0}
                              dimmed={dimmed}
                              onClick={() => setInspectCard(card)}
                              className="w-full"
                            />

                            {copies > 0 && (
                              <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-mono font-extrabold tabular-nums pointer-events-none">
                                {copies}/{maxCopies}
                              </div>
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {card.name}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                              <span className="text-amber-300 font-bold">C{card.cost}</span>
                              <span>CD {card.waitTime}</span>
                              <span className="text-rose-300">{stats.atk}</span>
                              <span className="text-emerald-300">{stats.hp}</span>
                            </div>
                          </div>

                          {/* Crisp Add/Remove Controls */}
                          <div className="flex items-center gap-1 pt-0.5">
                            {copies > 0 && !localLocked && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOneCard(card.id)}
                                aria-label={`Remove ${card.name}`}
                                className="px-2 py-1.5 rounded-md border border-slate-700 hover:border-rose-400/70 bg-slate-900 text-slate-200 hover:text-rose-200 text-[11px] font-bold"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={blockReason !== null}
                              onClick={() => handleAddCard(card)}
                              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                                blockReason === null
                                  ? 'bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/50 text-amber-200'
                                  : copies > 0
                                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                                  : 'bg-slate-900 border border-slate-800 text-slate-500'
                              }`}
                            >
                              {blockReason === null ? (
                                <>
                                  <Plus className="w-3 h-3" />
                                  {copies > 0 ? 'Add 2nd' : 'Add'}
                                </>
                              ) : (
                                blockReason
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </main>

        {/* Inspect Modal */}
        {inspectCard && (
          <CardInspectModal
            card={inspectCard}
            level={rules.cardLevel}
            onClose={() => setInspectCard(null)}
          />
        )}

        {/* Saved Custom Decks Modal (5 Slots) */}
        {savedDecksOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Saved Free Duel Decks"
            onClick={() => setSavedDecksOpen(false)}
          >
            <div
              className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-100">
                    Saved Custom Decks ({savedDecks.length}/{FREE_DUEL_MAX_SAVED_DECKS})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Stored separately from your Solo Campaign save.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSavedDecksOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                  aria-label="Close saved decks"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Save Current Deck Row */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={newDeckName}
                  onChange={(e) => setNewDeckName(e.target.value)}
                  placeholder="Name current deck..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={deckCardIds.length === 0 || savedDecks.length >= FREE_DUEL_MAX_SAVED_DECKS}
                  onClick={() => handleSaveNewDeck()}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold whitespace-nowrap"
                >
                  Save New Slot
                </button>
              </div>

              {savedDeckMsg && (
                <div className="text-xs text-amber-300">{savedDeckMsg}</div>
              )}

              {/* Saved Deck List */}
              {savedDecks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/60 py-6 text-center text-xs text-slate-500">
                  No saved Free Duel decks yet. Build a deck and save up to 5 slots here.
                </div>
              ) : (
                <div className="space-y-2">
                  {savedDecks.map((deck) => {
                    const check = validateFreeDuelDeck(deck.cardIds, rules);
                    const totalCost = deck.cardIds.reduce(
                      (sum, id) => sum + (CARD_BY_ID[id]?.cost ?? 0),
                      0
                    );
                    const isRenaming = renamingId === deck.id;

                    return (
                      <div
                        key={deck.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/75 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            {isRenaming ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={32}
                                  autoFocus
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  className="flex-1 rounded border border-amber-400 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommitRename(deck.id)}
                                  className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[11px] font-bold"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingId(null)}
                                  className="px-2 py-1 rounded border border-slate-700 text-slate-300 text-[11px]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="font-semibold text-sm text-slate-100 truncate">
                                {deck.name}
                              </div>
                            )}
                            <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                              {deck.cardIds.length} cards · Cost {totalCost} ·{' '}
                              <span className={check.valid ? 'text-emerald-300' : 'text-amber-300'}>
                                {check.valid ? 'Valid for current rules' : 'Needs tweaks for current rules'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={localLocked}
                              onClick={() => handleLoadSavedDeck(deck)}
                              className="px-2.5 py-1.5 rounded-md bg-sky-500/20 hover:bg-sky-500/35 border border-sky-500/50 disabled:opacity-40 text-[11px] font-bold text-sky-200"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              disabled={deckCardIds.length === 0}
                              onClick={() => handleSaveNewDeck(deck.id)}
                              title="Overwrite slot with current deck"
                              className="px-2 py-1.5 rounded-md border border-slate-700 hover:border-amber-400 text-[11px] font-semibold text-slate-300 hover:text-amber-200 disabled:opacity-40"
                            >
                              Overwrite
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(deck.id);
                                setRenameDraft(deck.name);
                              }}
                              aria-label={`Rename ${deck.name}`}
                              className="p-1.5 rounded-md border border-slate-700 hover:border-slate-500 text-slate-400 hover:text-slate-100"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedDeck(deck.id)}
                              aria-label={`Delete ${deck.name}`}
                              className="p-1.5 rounded-md border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
  );
}