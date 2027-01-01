import { useState } from 'react';
import { Coins, Shield, Sparkles, Swords, X } from 'lucide-react';
import type { CampaignStage } from '../types/game';
import { CARD_BY_ID, cardImageUrl, getCard } from '../data';
import { getHeroMaxHp, getMaxDeckCost, getMaxDeckSlots } from '../engine/heroProgression';
import { validateDeck } from '../engine/deckValidator';
import { useActiveGameStore, useGameMode } from '../store/activeStore';
import { usePvpBlitzStore } from '../store/usePvpBlitzStore';
import { CardInspectModal } from './CardFace';

interface MatchupPreviewModalProps {
  stage: CampaignStage;
  onClose: () => void;
  onFight: (stageNumber: number) => void;
  onEditDeck: () => void;
}

export function MatchupPreviewModal({
  stage,
  onClose,
  onFight,
  onEditDeck,
}: MatchupPreviewModalProps) {
  const mode = useGameMode();
  const hero = useActiveGameStore((s) => s.hero);
  const clearedStages = useActiveGameStore((s) => s.clearedStages);
  const blitzTokens = usePvpBlitzStore((s) => s.campaignTokensRemaining);
  const [inspectTarget, setInspectTarget] = useState<{ cardId: string; level: number } | null>(null);

  const deckCheck = validateDeck(hero.level, CARD_BY_ID, hero.ownedCards, hero.deckInstanceIds);
  const hasToken = mode !== 'pvp_blitz' || blitzTokens > 0;
  const canFight = hero.deckInstanceIds.length > 0 && deckCheck.valid && hasToken;
  const playerDeckCards = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  const playerDeckCost = playerDeckCards.reduce(
    (sum, c) => sum + getCard(c.definitionId).cost,
    0
  );
  const enemyDeckCost = stage.enemyDeck.reduce(
    (sum, entry) => sum + getCard(entry.cardId).cost,
    0
  );
  const isCleared = clearedStages.includes(stage.stage);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={`Stage ${stage.stage} matchup preview`}
      >
        <div
          className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto thin-scroll rounded-xl border border-slate-700 bg-[#101624] p-4 sm:p-6 ml:p-3.5 shadow-2xl space-y-4 sm:space-y-5 ml:space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 ml:pb-2">
            <div>
              <div className="text-xs font-semibold text-amber-300">
                Stage {stage.stage} · Pre-Battle Matchup
              </div>
              <h2 className="font-display text-xl sm:text-2xl ml:text-lg font-bold text-slate-100">
                {stage.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close matchup preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 ml:grid-cols-2 gap-3 sm:gap-4">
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
                      {stage.enemyName}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      Lv {stage.enemyLevel} · {stage.enemyMaxHp.toLocaleString()} HP
                    </div>
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono text-rose-300 tabular-nums shrink-0">
                  <div>
                    Cost {enemyDeckCost}/{getMaxDeckCost(stage.enemyLevel)}
                  </div>
                  <div>
                    {stage.enemyDeck.length}/{getMaxDeckSlots(stage.enemyLevel)} Slots
                  </div>
                </div>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {stage.enemyDeck.map((entry, idx) => {
                  const def = getCard(entry.cardId);
                  return (
                    <button
                      key={`preview-${stage.stage}-${entry.cardId}-${idx}`}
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
                {(isCleared ? stage.rewardGold : stage.rewardGold * 3).toLocaleString()} Gold
                {!isCleared && <span className="text-[10px] opacity-80">(3× First)</span>}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                <Sparkles className="w-3.5 h-3.5" />
                {(isCleared
                  ? Math.round(stage.rewardXp * 0.5)
                  : stage.rewardXp * 2
                ).toLocaleString()}{' '}
                XP
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onEditDeck}
                className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
              >
                Edit Deck
              </button>
              <button
                type="button"
                disabled={!canFight}
                onClick={() => onFight(stage.stage)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
              >
                <Swords className="w-3.5 h-3.5" />
                {mode === 'pvp_blitz'
                  ? hasToken
                    ? 'Fight! (-1 Token)'
                    : 'No Tokens Left'
                  : 'Fight!'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {inspectTarget && (
        <CardInspectModal
          card={getCard(inspectTarget.cardId)}
          level={inspectTarget.level}
          onClose={() => setInspectTarget(null)}
        />
      )}
    </>
  );
}
