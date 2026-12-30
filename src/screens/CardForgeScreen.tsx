import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coins,
  Flame,
  Hammer,
  Lock,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Faction } from '../types/game';
import { getCard, getSkill, statsAtLevel } from '../data';
import {
  canSacrificeDuplicate,
  getSalvageGold,
  getUpgradeGoldCost,
  MAX_CARD_LEVEL,
} from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import { getActiveGameState, useActiveGameStore, useGameMode } from '../store/activeStore';
import { CardFace, FACTION_META, formatSkillLabel } from '../components/CardFace';
import { playSfx } from '../utils/sfx';

export function CardForgeScreen() {
  const mode = useGameMode();
  const hero = useActiveGameStore((s) => s.hero);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const upgradeCardWithGold = useActiveGameStore((s) => s.upgradeCardWithGold);
  const upgradeCardWithDuplicate = useActiveGameStore((s) => s.upgradeCardWithDuplicate);
  const salvageCard = useActiveGameStore((s) => s.salvageCard);

  const [selectedId, setSelectedId] = useState<string>(
    () => hero.ownedCards[0]?.instanceId ?? ''
  );
  const [factionFilter, setFactionFilter] = useState<'all' | Faction>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmSalvageId, setConfirmSalvageId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [forgeAnimKey, setForgeAnimKey] = useState(0);
  const [showForgeFlash, setShowForgeFlash] = useState(false);
  const [unlockedMilestoneLevel, setUnlockedMilestoneLevel] = useState<5 | 10 | null>(null);

  useEffect(() => {
    if (forgeAnimKey === 0) {
      setShowForgeFlash(false);
      return;
    }
    setShowForgeFlash(true);
    const id = window.setTimeout(() => setShowForgeFlash(false), 420);
    return () => window.clearTimeout(id);
  }, [forgeAnimKey]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hero.ownedCards
      .filter((owned) => {
        const def = getCard(owned.definitionId);
        if (factionFilter !== 'all' && def.faction !== factionFilter) return false;
        if (q && !def.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const da = getCard(a.definitionId);
        const db = getCard(b.definitionId);
        if (db.stars !== da.stars) return db.stars - da.stars;
        if (b.level !== a.level) return b.level - a.level;
        return da.name.localeCompare(db.name);
      });
  }, [hero.ownedCards, factionFilter, searchQuery]);

  const selectedOwned =
    hero.ownedCards.find((c) => c.instanceId === selectedId) ?? hero.ownedCards[0] ?? null;

  const selectedDef = selectedOwned ? getCard(selectedOwned.definitionId) : null;

  const duplicateFodder = useMemo(() => {
    if (!selectedOwned) return [];
    return hero.ownedCards
      .filter((c) => canSacrificeDuplicate(selectedOwned, c))
      .sort((a, b) => a.level - b.level);
  }, [hero.ownedCards, selectedOwned]);

  const handleGoldUpgrade = () => {
    if (!selectedOwned || !selectedDef) return;
    const newLevel = selectedOwned.level + 1;
    const res = upgradeCardWithGold(selectedOwned.instanceId);
    if (res.ok) {
      playSfx('upgrade', sfxEnabled);
      setForgeAnimKey((k) => k + 1);
      setUnlockedMilestoneLevel(newLevel === 5 || newLevel === 10 ? newLevel : null);
      setStatusMessage({
        type: 'ok',
        text: `Upgraded ${selectedDef.name} to Level ${newLevel}!`,
      });
    } else {
      setStatusMessage({ type: 'err', text: res.reason ?? 'Upgrade failed.' });
    }
  };

  const handleDuplicateSacrifice = (fodderInstanceId: string) => {
    if (!selectedOwned || !selectedDef) return;
    const newLevel = selectedOwned.level + 1;
    const res = upgradeCardWithDuplicate(selectedOwned.instanceId, fodderInstanceId);
    if (res.ok) {
      playSfx('upgrade', sfxEnabled);
      setForgeAnimKey((k) => k + 1);
      setUnlockedMilestoneLevel(newLevel === 5 || newLevel === 10 ? newLevel : null);
      setStatusMessage({
        type: 'ok',
        text: `Sacrificed duplicate to forge ${selectedDef.name} to Level ${newLevel} for free!`,
      });
    } else {
      setStatusMessage({ type: 'err', text: res.reason ?? 'Duplicate sacrifice failed.' });
    }
  };

  const handleSalvage = () => {
    if (!selectedOwned || !selectedDef) return;
    if (confirmSalvageId !== selectedOwned.instanceId) {
      setConfirmSalvageId(selectedOwned.instanceId);
      return;
    }
    const targetName = selectedDef.name;
    const res = salvageCard(selectedOwned.instanceId);
    setConfirmSalvageId(null);
    if (res.ok) {
      playSfx('salvage', sfxEnabled);
      const remaining = getActiveGameState(mode).hero.ownedCards;
      setSelectedId(remaining[0]?.instanceId ?? '');
      setForgeAnimKey(0);
      setUnlockedMilestoneLevel(null);
      setStatusMessage({
        type: 'ok',
        text: `Salvaged ${targetName} for +${(res.goldRefunded ?? 0).toLocaleString()} Gold!`,
      });
    } else {
      setStatusMessage({ type: 'err', text: res.reason ?? 'Salvage failed.' });
    }
  };

  const isMaxed = selectedOwned ? selectedOwned.level >= MAX_CARD_LEVEL : false;
  const currentStats =
    selectedOwned && selectedDef ? statsAtLevel(selectedDef, selectedOwned.level) : null;
  const nextStats =
    selectedOwned && selectedDef && !isMaxed
      ? statsAtLevel(selectedDef, selectedOwned.level + 1)
      : null;
  const upgradeCost =
    selectedOwned && selectedDef && !isMaxed
      ? getUpgradeGoldCost(selectedDef.stars, selectedOwned.level)
      : 0;
  const canAffordGold = hero.gold >= upgradeCost;
  const salvageRefund = selectedDef ? getSalvageGold(selectedDef.stars) : 0;
  const selectedInDeck = selectedOwned
    ? hero.deckInstanceIds.includes(selectedOwned.instanceId)
    : false;
  const salvageBlocked =
    hero.ownedCards.length <= 1 || (selectedInDeck && hero.deckInstanceIds.length <= 1);

  return (
    <div className="space-y-6">
      {/* Forge Header */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">Card Forge</h1>
          <p className="mt-1 text-sm text-slate-400">
            Strengthen cards from Lv 0 to Lv 10 to unlock Lv 5 and Lv 10 skills. A card&apos;s War
            Deck Cost is permanently locked and never increases.
          </p>
        </div>
        <div className="flex items-center gap-2 text-lg font-bold text-amber-300 tabular-nums shrink-0">
          <Coins className="w-5 h-5 text-amber-400" />
          {hero.gold.toLocaleString()} Gold
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-start">
        {/* Left: Owned Card Selector */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-4">
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter owned cards..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              {(['all', 'kingdom', 'forest', 'earth', 'air'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFactionFilter(f)}
                  className={`flex-1 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    factionFilter === f
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {f === 'all' ? 'All' : FACTION_META[f].label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[560px] overflow-y-auto space-y-1.5 pr-1">
            {filteredCards.map((owned) => {
              const def = getCard(owned.definitionId);
              const isSelected = selectedOwned?.instanceId === owned.instanceId;
              const inDeck = hero.deckInstanceIds.includes(owned.instanceId);
              return (
                <button
                  key={owned.instanceId}
                  type="button"
                  onClick={() => {
                    setSelectedId(owned.instanceId);
                    setConfirmSalvageId(null);
                    setStatusMessage(null);
                    setForgeAnimKey(0);
                    setUnlockedMilestoneLevel(null);
                  }}
                  className={`w-full text-left rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'border-amber-500 bg-amber-950/25'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      {def.name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums flex items-center gap-1.5">
                      <span className={FACTION_META[def.faction].text}>
                        {FACTION_META[def.faction].label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300">{def.stars}★</span>
                      <span aria-hidden="true">·</span>
                      <span>Cost {def.cost}</span>
                      {inDeck && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300">In Deck</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-xs font-bold text-amber-300 tabular-nums shrink-0">
                    Lv {owned.level}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Active Forge Anvil */}
        {selectedOwned && selectedDef && currentStats ? (
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-6">
            {statusMessage && (
              <div
                className={`rounded-lg border px-4 py-2.5 text-sm ${
                  statusMessage.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                }`}
              >
                {statusMessage.text}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6 items-start">
              {/* Full Pixelated Card Face */}
              <div className="flex flex-col items-center">
                <div
                  key={`forge-preview-${forgeAnimKey}`}
                  className={`relative inline-block ${forgeAnimKey > 0 ? 'animate-forge-strike' : ''}`}
                >
                  <CardFace
                    cardId={selectedDef.id}
                    level={selectedOwned.level}
                    variant="full"
                    enableZoom
                    className="w-[240px]"
                  />

                  {forgeAnimKey > 0 && (
                    <>
                      <div
                        aria-hidden="true"
                        className="animate-summon-burst pointer-events-none absolute -inset-1 rounded-xl border-2 border-amber-400/90 shadow-[0_0_26px_rgba(245,158,11,0.65)]"
                      />
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 rounded-lg bg-amber-400/20 transition-opacity duration-300 ${
                          showForgeFlash ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                      <div
                        aria-hidden="true"
                        className="animate-float-text pointer-events-none absolute left-1/2 top-4 z-20 whitespace-pre rounded-full border border-amber-300/70 bg-slate-950/90 px-3 py-1 text-xs font-mono font-bold text-amber-200 shadow-lg tabular-nums"
                      >
                        {`+${selectedDef.atkPerLevel} ATK  +${selectedDef.hpPerLevel} HP`}
                      </div>
                    </>
                  )}
                </div>

                {unlockedMilestoneLevel && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-400/70 bg-amber-500/20 text-xs font-bold text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.35)] animate-pulse">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    Lv {unlockedMilestoneLevel} Skill Unlocked!
                  </div>
                )}

                <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span className="tabular-nums">
                    Fixed Cost: <strong className="text-slate-200">{selectedDef.cost}</strong> (Never increases)
                  </span>
                </div>
              </div>

              {/* Stats & Upgrade Controls */}
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-100">
                    {selectedDef.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums flex flex-wrap items-center gap-2">
                    <span className={FACTION_META[selectedDef.faction].text}>
                      {FACTION_META[selectedDef.faction].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300">{'★'.repeat(selectedDef.stars)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Level <strong className="text-slate-100">{selectedOwned.level}</strong> / 10
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Wait CD {selectedDef.waitTime}</span>
                  </p>
                </div>

                {/* Stat Comparison */}
                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5">
                    <div className="text-xs text-slate-400">Attack</div>
                    <div className="mt-1 flex items-center gap-2 text-lg font-bold">
                      <span className="text-rose-300">{currentStats.atk}</span>
                      {nextStats && (
                        <>
                          <ArrowRight className="w-4 h-4 text-slate-500" />
                          <span className="text-emerald-300">{nextStats.atk}</span>
                          <span className="text-xs font-normal text-emerald-400">
                            (+{selectedDef.atkPerLevel})
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5">
                    <div className="text-xs text-slate-400">Health</div>
                    <div className="mt-1 flex items-center gap-2 text-lg font-bold">
                      <span className="text-emerald-300">{currentStats.hp}</span>
                      {nextStats && (
                        <>
                          <ArrowRight className="w-4 h-4 text-slate-500" />
                          <span className="text-amber-300">{nextStats.hp}</span>
                          <span className="text-xs font-normal text-emerald-400">
                            (+{selectedDef.hpPerLevel})
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Upgrade Actions */}
                {isMaxed ? (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-400" />
                    Maximum Level 10 reached — all 3 skills unlocked!
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={!canAffordGold}
                      onClick={handleGoldUpgrade}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm transition-colors tabular-nums"
                    >
                      <Hammer className="w-4 h-4" />
                      Upgrade to Lv {selectedOwned.level + 1} · {upgradeCost.toLocaleString()} Gold
                    </button>

                    {!canAffordGold && (
                      <p className="text-xs text-rose-400 tabular-nums">
                        Need {(upgradeCost - hero.gold).toLocaleString()} more Gold to upgrade.
                      </p>
                    )}

                    {/* Duplicate Sacrifice Option */}
                    {duplicateFodder.length > 0 && (
                      <div className="rounded-lg border border-orange-500/35 bg-orange-950/15 p-3.5 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
                          <Flame className="w-4 h-4" />
                          Duplicate Sacrifice Available (+1 Free Level)
                        </div>
                        <p className="text-xs text-slate-400">
                          Sacrifice 1 duplicate copy of {selectedDef.name} to advance directly to
                          Level {selectedOwned.level + 1} for 0 Gold.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {duplicateFodder.map((fodder) => {
                            const fodderInDeck = hero.deckInstanceIds.includes(fodder.instanceId);
                            const isOnlyDeckCard =
                              fodderInDeck && hero.deckInstanceIds.length === 1;
                            return (
                              <button
                                key={fodder.instanceId}
                                type="button"
                                disabled={isOnlyDeckCard}
                                onClick={() => handleDuplicateSacrifice(fodder.instanceId)}
                                title={
                                  isOnlyDeckCard
                                    ? 'Remove from War Deck or equip another card before sacrificing'
                                    : 'Sacrifice duplicate for +1 free level'
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-orange-500/50 bg-orange-500/15 hover:bg-orange-500/25 disabled:opacity-40 text-orange-200 text-xs font-semibold transition-colors tabular-nums"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                Sacrifice Lv {fodder.level} Copy
                                {fodderInDeck ? ' (In Deck)' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Salvage Unwanted Card for Gold */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      Salvage Card (+{salvageRefund.toLocaleString()} Gold)
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {salvageBlocked
                        ? 'Cannot salvage the last remaining card in your War Deck.'
                        : selectedInDeck
                        ? 'Equipped in War Deck — salvaging will remove it from your deck.'
                        : 'Disenchant this copy permanently for Gold.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {confirmSalvageId === selectedOwned.instanceId && !salvageBlocked && (
                      <button
                        type="button"
                        onClick={() => setConfirmSalvageId(null)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300 hover:text-white transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={salvageBlocked}
                      onClick={handleSalvage}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors tabular-nums whitespace-nowrap disabled:opacity-40 ${
                        confirmSalvageId === selectedOwned.instanceId
                          ? 'border-rose-500 bg-rose-600 hover:bg-rose-500 text-white'
                          : 'border-rose-500/40 bg-rose-950/30 hover:bg-rose-950/60 text-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {confirmSalvageId === selectedOwned.instanceId
                        ? `Confirm (+${salvageRefund.toLocaleString()}G)`
                        : `Salvage · +${salvageRefund.toLocaleString()}G`}
                    </button>
                  </div>
                </div>

                {/* Skill Unlock Milestones */}
                <div className="space-y-2.5 pt-2 border-t border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-200">
                    Skill Unlock Milestones (Lv 0 / Lv 5 / Lv 10)
                  </h3>
                  {selectedDef.skills.map((slot) => {
                    const skillDef = getSkill(slot.skillId);
                    const unlocked = selectedOwned.level >= slot.unlockLevel;
                    const unlocksNext =
                      !isMaxed && selectedOwned.level + 1 === slot.unlockLevel;
                    const justUnlocked =
                      unlockedMilestoneLevel === slot.unlockLevel && unlocked;
                    return (
                      <div
                        key={`${slot.unlockLevel}-${slot.skillId}`}
                        className={`rounded-lg border p-3 transition-shadow ${
                          justUnlocked
                            ? 'border-amber-400 bg-amber-950/35 ring-2 ring-amber-400/75 shadow-[0_0_18px_rgba(245,158,11,0.3)] animate-pulse'
                            : unlocked
                            ? 'border-slate-700 bg-slate-900/80'
                            : unlocksNext
                            ? 'border-amber-500/60 bg-amber-950/20'
                            : 'border-slate-800 bg-slate-950/60 opacity-65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-amber-300">
                            {formatSkillLabel(slot.skillId, slot.value)}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-400">
                            {unlocked
                              ? `Unlocked (Lv ${slot.unlockLevel})`
                              : unlocksNext
                              ? `Unlocks Next Level (Lv ${slot.unlockLevel})!`
                              : `Locked · Lv ${slot.unlockLevel}`}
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
          </section>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
            Select a card from your collection to forge.
          </div>
        )}
      </div>
    </div>
  );
}
