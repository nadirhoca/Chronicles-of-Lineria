import { useState } from 'react';
import { CheckCircle2, Coins, Heart, Shield, Sparkles, Swords, X } from 'lucide-react';
import type { CampaignStage } from '../types/game';
import { CARD_BY_ID, cardImageUrl, getCard } from '../data';
import { CAMPAIGN_STAGES } from '../data/campaignStages';
import { getHeroMaxHp, getMaxDeckCost, getMaxDeckSlots } from '../engine/heroProgression';
import { validateDeck } from '../engine/deckValidator';
import { useGameStore } from '../store/useGameStore';
import { CardInspectModal } from '../components/CardFace';

interface CampaignScreenProps {
  onLaunchStage: (stageNumber: number) => void;
  onGoToDeck: () => void;
}

export function CampaignScreen({ onLaunchStage, onGoToDeck }: CampaignScreenProps) {
  const hero = useGameStore((s) => s.hero);
  const clearedStages = useGameStore((s) => s.clearedStages);
  const [inspectTarget, setInspectTarget] = useState<{ cardId: string; level: number } | null>(null);
  const [previewStage, setPreviewStage] = useState<CampaignStage | null>(null);

  const deckCheck = validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, hero.deckInstanceIds);
  const canFight = hero.deckInstanceIds.length > 0 && deckCheck.valid;
  const playerDeckCards = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  const playerDeckCost = playerDeckCards.reduce(
    (sum, c) => sum + getCard(c.definitionId).cost,
    0
  );

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">Campaign Map</h1>
          <p className="mt-1 text-sm text-slate-400">
            10 escalating encounters across the realms of Lineria. Replay cleared stages anytime to
            earn Gold and Hero XP.
          </p>
        </div>
        <div className="text-sm text-slate-300 tabular-nums shrink-0">
          Cleared: <span className="font-bold text-amber-300">{clearedStages.length} / 10</span>
        </div>
      </section>

      {!canFight && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rose-200">
            Your War Deck must contain at least 1 valid card within your Hero Cost &amp; Slot caps
            before launching a battle.
          </p>
          <button
            type="button"
            onClick={onGoToDeck}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
          >
            Open War Deck Builder
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {CAMPAIGN_STAGES.map((stage) => {
          const isCleared = clearedStages.includes(stage.stage);
          const enemyCapCost = getMaxDeckCost(stage.enemyLevel);
          const enemyCapSlots = getMaxDeckSlots(stage.enemyLevel);
          const enemyDeckCost = stage.enemyDeck.reduce(
            (sum, entry) => sum + getCard(entry.cardId).cost,
            0
          );

          return (
            <article
              key={stage.stage}
              className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                isCleared
                  ? 'border-emerald-500/35 bg-[#111b24]'
                  : 'border-slate-800 bg-[#111827]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400 tabular-nums flex items-center gap-2">
                      <span className="font-semibold text-amber-300">Stage {stage.stage}</span>
                      <span aria-hidden="true">·</span>
                      <span>Enemy Hero Lv {stage.enemyLevel}</span>
                      {isCleared && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Cleared
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold text-slate-100">
                      {stage.name}
                    </h2>
                    <div className="mt-1 text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                      <span className="text-slate-200 font-medium">{stage.enemyName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-rose-300">
                        <Heart className="w-3.5 h-3.5" />
                        {stage.enemyMaxHp.toLocaleString()} HP
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Deck {enemyDeckCost}/{enemyCapCost} Cost · {stage.enemyDeck.length}/
                        {enemyCapSlots} Slots
                      </span>
                    </div>
                  </div>
                </div>

                {/* Enemy Deck Preview */}
                <div>
                  <div className="text-[11px] text-slate-500 mb-2">
                    Enemy War Deck (click a card to inspect)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {stage.enemyDeck.map((entry, idx) => {
                      const def = getCard(entry.cardId);
                      return (
                        <button
                          key={`${stage.stage}-${entry.cardId}-${idx}`}
                          type="button"
                          onClick={() =>
                            setInspectTarget({ cardId: entry.cardId, level: entry.level })
                          }
                          title={`${def.name} (Lv ${entry.level})`}
                          className="group flex items-center gap-1.5 rounded-md border border-slate-800 hover:border-amber-500/60 bg-slate-950/90 pr-2 py-0.5 pl-0.5 transition-colors"
                        >
                          <img
                            src={cardImageUrl(def.id)}
                            alt={def.name}
                            referrerPolicy="no-referrer"
                            className="pixelated w-7 h-9 object-cover rounded-sm"
                          />
                          <div className="text-left">
                            <div className="text-[11px] text-slate-200 group-hover:text-amber-200 font-medium max-w-[105px] truncate">
                              {def.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                              Lv {entry.level} · C{def.cost}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Coins className="w-3.5 h-3.5" />
                    {(isCleared ? stage.rewardGold : stage.rewardGold * 3).toLocaleString()} Gold
                    {!isCleared && (
                      <span className="text-[10px] font-medium text-amber-200/80">(3× First)</span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    {(isCleared ? Math.round(stage.rewardXp * 0.5) : stage.rewardXp * 2).toLocaleString()}{' '}
                    XP
                    {isCleared ? (
                      <span className="text-[10px] font-medium text-slate-400">(50% Replay)</span>
                    ) : (
                      <span className="text-[10px] font-medium text-sky-200/80">(2× First)</span>
                    )}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!canFight}
                  onClick={() => setPreviewStage(stage)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Swords className="w-3.5 h-3.5" />
                  Launch Battle
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Pre-Battle Side-by-Side Deck Matchup Modal */}
      {previewStage && (() => {
        const isCleared = clearedStages.includes(previewStage.stage);
        const enemyDeckCost = previewStage.enemyDeck.reduce(
          (sum, entry) => sum + getCard(entry.cardId).cost,
          0
        );
        return (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
            onClick={() => setPreviewStage(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Stage ${previewStage.stage} matchup preview`}
          >
            <div
              className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-4 sm:p-6 shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <div className="text-xs font-semibold text-amber-300">
                    Stage {previewStage.stage} · Pre-Battle Matchup
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-100">
                    {previewStage.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewStage(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  aria-label="Close matchup preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Player Deck Column */}
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/15 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-100 truncate">{hero.name}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Lv {hero.level} · {getHeroMaxHp(hero.level).toLocaleString()} HP
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-[11px] font-mono text-emerald-300 tabular-nums shrink-0">
                      <div>
                        Cost {playerDeckCost}/{getMaxDeckCost(hero.level)}
                      </div>
                      <div>
                        {playerDeckCards.length}/{getMaxDeckSlots(hero.level)} Slots
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {playerDeckCards.map((owned) => {
                      const def = getCard(owned.definitionId);
                      return (
                        <button
                          key={owned.instanceId}
                          type="button"
                          onClick={() =>
                            setInspectTarget({ cardId: owned.definitionId, level: owned.level })
                          }
                          className="w-full flex items-center justify-between gap-2 rounded-md border border-slate-800 hover:border-emerald-400/60 bg-slate-950/90 p-1.5 text-left transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={cardImageUrl(def.id)}
                              alt={def.name}
                              className="pixelated w-8 h-11 object-cover rounded-sm shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {def.name}
                              </div>
                              <div className="text-[10px] text-amber-300">
                                {'★'.repeat(def.stars)}
                              </div>
                            </div>
                          </div>
                          <div className="text-right text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                            <div>Lv {owned.level}</div>
                            <div>C{def.cost}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Enemy Deck Column */}
                <div className="rounded-lg border border-rose-500/35 bg-rose-950/15 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Swords className="w-4 h-4 text-rose-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-100 truncate">
                          {previewStage.enemyName}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Lv {previewStage.enemyLevel} ·{' '}
                          {previewStage.enemyMaxHp.toLocaleString()} HP
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-[11px] font-mono text-rose-300 tabular-nums shrink-0">
                      <div>
                        Cost {enemyDeckCost}/{getMaxDeckCost(previewStage.enemyLevel)}
                      </div>
                      <div>
                        {previewStage.enemyDeck.length}/{getMaxDeckSlots(previewStage.enemyLevel)}{' '}
                        Slots
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {previewStage.enemyDeck.map((entry, idx) => {
                      const def = getCard(entry.cardId);
                      return (
                        <button
                          key={`preview-${previewStage.stage}-${entry.cardId}-${idx}`}
                          type="button"
                          onClick={() =>
                            setInspectTarget({ cardId: entry.cardId, level: entry.level })
                          }
                          className="w-full flex items-center justify-between gap-2 rounded-md border border-slate-800 hover:border-rose-400/60 bg-slate-950/90 p-1.5 text-left transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={cardImageUrl(def.id)}
                              alt={def.name}
                              className="pixelated w-8 h-11 object-cover rounded-sm shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {def.name}
                              </div>
                              <div className="text-[10px] text-amber-300">
                                {'★'.repeat(def.stars)}
                              </div>
                            </div>
                          </div>
                          <div className="text-right text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                            <div>Lv {entry.level}</div>
                            <div>C{def.cost}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Coins className="w-3.5 h-3.5" />
                    {(isCleared ? previewStage.rewardGold : previewStage.rewardGold * 3).toLocaleString()}{' '}
                    Gold
                    {!isCleared && <span className="text-[10px] opacity-80">(3× First)</span>}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    {(isCleared
                      ? Math.round(previewStage.rewardXp * 0.5)
                      : previewStage.rewardXp * 2
                    ).toLocaleString()}{' '}
                    XP
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewStage(null);
                      onGoToDeck();
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
                  >
                    Edit Deck
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const num = previewStage.stage;
                      setPreviewStage(null);
                      onLaunchStage(num);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Fight!
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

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
