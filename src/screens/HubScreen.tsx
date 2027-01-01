import {
  ArrowRight,
  Coins,
  Compass,
  Hammer,
  Layers,
  Shield,
  Sliders,
  Sparkles,
  Swords,
} from 'lucide-react';
import { CARD_BY_ID, CARDS, getCard } from '../data';
import { CAMPAIGN_STAGES } from '../data/campaignStages';
import {
  getHeroMaxHp,
  getMaxDeckCost,
  getMaxDeckSlots,
  getXpForNextLevel,
} from '../engine/heroProgression';
import { validateDeck } from '../engine/deckValidator';
import { useActiveGameStore, useGameMode } from '../store/activeStore';
import { usePvpBlitzStore } from '../store/usePvpBlitzStore';
import { CardFace } from '../components/CardFace';

export type ScreenId = 'hub' | 'campaign' | 'deck' | 'forge' | 'summon' | 'collection' | 'battle';

interface HubScreenProps {
  onNavigate: (screen: ScreenId) => void;
  onStartStage: (stageNumber: number) => void;
  onEnterFreeDuel?: () => void;
}

export function HubScreen({ onNavigate, onStartStage, onEnterFreeDuel }: HubScreenProps) {
  const mode = useGameMode();
  const hero = useActiveGameStore((s) => s.hero);
  const clearedStages = useActiveGameStore((s) => s.clearedStages);
  const blitzTokens = usePvpBlitzStore((s) => s.campaignTokensRemaining);

  const maxHp = getHeroMaxHp(hero.level);
  const maxCost = getMaxDeckCost(hero.level);
  const maxSlots = getMaxDeckSlots(hero.level);
  const xpNeeded = getXpForNextLevel(hero.level);
  const xpPct = xpNeeded > 0 ? Math.min(100, Math.round((hero.xp / xpNeeded) * 100)) : 100;

  const deckCheck = validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, hero.deckInstanceIds);
  const activeDeckCards = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const nextStageNum =
    CAMPAIGN_STAGES.find((s) => !clearedStages.includes(s.stage))?.stage ?? 10;
  const nextStage = CAMPAIGN_STAGES.find((s) => s.stage === nextStageNum) ?? CAMPAIGN_STAGES[0];

  const uniqueOwnedCount = new Set(hero.ownedCards.map((c) => c.definitionId)).size;

  const canLaunchBattle =
    activeDeckCards.length > 0 && deckCheck.valid && (mode !== 'pvp_blitz' || blitzTokens > 0);

  return (
    <div className="space-y-8">
      {/* Hero Banner & Primary CTA */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-center">
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl border border-amber-500/40 bg-slate-950 flex items-center justify-center shrink-0">
                <Shield className="w-8 h-8 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100 tracking-wide truncate">
                  {hero.name}
                </h1>
                <p className="mt-1 text-sm text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                  <span className="text-amber-300 font-semibold">Hero Level {hero.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>Max HP {maxHp.toLocaleString()}</span>
                  <span aria-hidden="true">·</span>
                  <span>Campaign {clearedStages.length} / {CAMPAIGN_STAGES.length}</span>
                </p>
              </div>
            </div>

            {/* XP Bar */}
            <div className="max-w-xl space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                <span>Experience</span>
                <span>
                  {xpNeeded > 0
                    ? `${hero.xp.toLocaleString()} / ${xpNeeded.toLocaleString()} XP (${xpPct}%)`
                    : 'Max Level Reached (Lv 100)'}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Primary Focal Action */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              disabled={!canLaunchBattle}
              onClick={() => onStartStage(nextStage.stage)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              <span>
                {clearedStages.length === 0
                  ? `Quick Skirmish: Stage ${nextStage.stage}`
                  : `Continue Stage ${nextStage.stage}: ${nextStage.name}`}
              </span>
            </button>
            {!canLaunchBattle && (
              <p className="text-xs text-rose-400">
                Equip at least 1 valid card in War Deck to battle.
              </p>
            )}
          </div>
        </div>

        {/* Clean 4-column summary strip */}
        <div className="mt-6 pt-6 border-t border-slate-800/80 grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div>
            <div className="text-xs text-slate-400">Treasury Gold</div>
            <div className="mt-1 text-xl font-bold text-amber-300 flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-400" />
              {hero.gold.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">War Deck Cost</div>
            <div className="mt-1 text-xl font-bold text-slate-100">
              {deckCheck.totalCost} <span className="text-sm font-normal text-slate-400">/ {maxCost}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">War Deck Slots</div>
            <div className="mt-1 text-xl font-bold text-slate-100">
              {deckCheck.totalSlots} <span className="text-sm font-normal text-slate-400">/ {maxSlots}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Collection</div>
            <div className="mt-1 text-xl font-bold text-slate-100">
              {hero.ownedCards.length}{' '}
              <span className="text-sm font-normal text-slate-400">
                ({uniqueOwnedCount}/{CARDS.length} unique)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Navigation Hall */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('campaign')}
          className="group text-left rounded-xl border border-slate-800 bg-[#111827] hover:border-amber-500/50 p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-amber-400">
            <Compass className="w-5 h-5" />
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-amber-300 transition-colors" />
          </div>
          <h2 className="mt-3 font-display text-lg font-bold text-slate-100">Campaign Map</h2>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Conquer 10 tactical encounters from Border Watch to the Throne of Lineria.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deck')}
          className="group text-left rounded-xl border border-slate-800 bg-[#111827] hover:border-amber-500/50 p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-sky-400">
            <Layers className="w-5 h-5" />
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-amber-300 transition-colors" />
          </div>
          <h2 className="mt-3 font-display text-lg font-bold text-slate-100">War Deck Builder</h2>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Assemble your battle roster within Hero Cost ({maxCost}) and Slot ({maxSlots}) caps.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('forge')}
          className="group text-left rounded-xl border border-slate-800 bg-[#111827] hover:border-amber-500/50 p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-orange-400">
            <Hammer className="w-5 h-5" />
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-amber-300 transition-colors" />
          </div>
          <h2 className="mt-3 font-display text-lg font-bold text-slate-100">Card Forge</h2>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Level cards from Lv 0 to Lv 10 to unlock Lv 5 and Lv 10 skills without raising Cost.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('summon')}
          className="group text-left rounded-xl border border-slate-800 bg-[#111827] hover:border-amber-500/50 p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-emerald-400">
            <Sparkles className="w-5 h-5" />
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-amber-300 transition-colors" />
          </div>
          <h2 className="mt-3 font-display text-lg font-bold text-slate-100">Summon Altar</h2>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Spend Gold on Standard or Lineria Packs to recruit rare 3★–5★ champions.
          </p>
        </button>
      </section>

      {/* Free Duel Custom Skirmish Entry (Solo Hub only) */}
      {mode === 'solo' && onEnterFreeDuel && (
        <section>
          <button
            type="button"
            onClick={onEnterFreeDuel}
            className="w-full group text-left rounded-xl border border-emerald-500/40 bg-[#111827] hover:border-emerald-400 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg border border-emerald-500/40 bg-emerald-950/35 flex items-center justify-center text-emerald-400 shrink-0">
                <Sliders className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-base sm:text-lg font-bold text-slate-100">
                  Free Duel — Custom Rules · All 100 Cards
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Build freely from the full roster under custom cost, star, and faction rules vs AI or 1v1 Friend P2P.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 group-hover:text-emerald-200 whitespace-nowrap shrink-0">
              Enter Free Duel
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </section>
      )}

      {/* Active War Deck Showcase */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-100">Active War Deck</h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {deckCheck.totalCost} / {maxCost} Cost · {deckCheck.totalSlots} / {maxSlots} Slots · Click any card to inspect
            </p>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <button
              type="button"
              onClick={() => onNavigate('collection')}
              className="text-slate-300 hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              Browse 100-Card Codex
            </button>
            <button
              type="button"
              onClick={() => onNavigate('deck')}
              className="px-4 py-2 rounded-lg border border-slate-700 hover:border-amber-500/60 text-slate-200 hover:text-amber-300 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Edit War Deck
            </button>
          </div>
        </div>

        {activeDeckCards.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No cards equipped in your War Deck. Open War Deck Builder to equip cards.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
            {activeDeckCards.map((owned) => {
              const def = getCard(owned.definitionId);
              return (
                <div key={owned.instanceId} className="flex flex-col items-center">
                  <CardFace
                    cardId={owned.definitionId}
                    level={owned.level}
                    variant="full"
                    enableZoom
                    className="w-full max-w-[170px]"
                  />
                  <div className="mt-2 text-center w-full">
                    <div className="text-xs font-semibold text-slate-200 truncate">{def.name}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      Cost {def.cost} · Lv {owned.level}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
