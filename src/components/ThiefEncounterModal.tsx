import { useEffect, useRef, useState } from 'react';
import { Coins, Shield, Sparkles, Swords } from 'lucide-react';
import { THIEF_IMAGE_URL, cardImageUrl, getCard, statsAtLevel } from '../data';
import { getThiefRewardRates, type ThiefEncounter } from '../engine/thiefHunt';
import { useGameStore } from '../store/useGameStore';
import { useActiveGameStore, useGameMode } from '../store/activeStore';
import { playSfx } from '../utils/sfx';
import { CardInspectModal } from './CardFace';

interface ThiefEncounterModalProps {
  encounter: ThiefEncounter;
  onCatch: () => void;
  onLetGo: () => void;
}

export function ThiefEncounterModal({
  encounter,
  onCatch,
  onLetGo,
}: ThiefEncounterModalProps) {
  const mode = useGameMode();
  const currentGold = useActiveGameStore((s) => s.hero.gold);
  const winsWithout4Plus = useActiveGameStore((s) => s.thiefWinsWithout4Plus);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const [inspectCard, setInspectCard] = useState<{ cardId: string; level: number } | null>(null);
  const playedRef = useRef(false);

  useEffect(() => {
    if (playedRef.current) return;
    playedRef.current = true;
    playSfx('thief_alert', sfxEnabled);
  }, [sfxEnabled]);

  const liveStake = Math.max(0, Math.min(200, Math.floor(currentGold)));
  const pctDelta = Math.round((encounter.strengthMultiplier - 1) * 100);
  const pctLabel = pctDelta >= 0 ? `+${pctDelta}%` : `${pctDelta}%`;
  const rates = getThiefRewardRates(encounter.tier);
  const isPityReady = winsWithout4Plus >= 11;

  const tierColors: Record<ThiefEncounter['tier'], string> = {
    rookie: 'border-sky-500/50 bg-sky-950/40 text-sky-200',
    veteran: 'border-amber-500/50 bg-amber-950/40 text-amber-200',
    elite: 'border-rose-500/60 bg-rose-950/50 text-rose-200',
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`${encounter.enemyName} encountered`}
      >
        <div className="animate-thief-ambush w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-amber-500/50 bg-[#101624] p-4 sm:p-6 shadow-2xl space-y-4">
          {/* Header + Picture */}
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <img
              src={THIEF_IMAGE_URL}
              alt={encounter.enemyName}
              className="pixelated w-28 h-28 sm:w-32 sm:h-32 object-cover rounded-xl border-2 border-amber-500/50 bg-slate-950 shrink-0"
            />
            <div className="text-center sm:text-left space-y-1.5 min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Thief Sighted!
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-100">
                {encounter.enemyName}
              </h2>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs tabular-nums">
                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${tierColors[encounter.tier]}`}
                >
                  {encounter.tierLabel} ({pctLabel})
                </span>
                <span className="inline-flex items-center gap-1 text-rose-300 font-mono">
                  <Shield className="w-3.5 h-3.5" />
                  {encounter.enemyMaxHp.toLocaleString()} HP
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                A sneaky raider crossed your path. Challenge him right now or let him slip away.
              </p>
            </div>
          </div>

          {/* Risk Box */}
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-semibold text-rose-200">
              <span className="inline-flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                Gold at Risk: {liveStake.toLocaleString()} Gold
              </span>
              <span className="text-[11px] text-rose-300/90">
                {mode === 'pvp_blitz' ? '0 Blitz Tokens · No rematch' : 'No rematch'}
              </span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Choosing <strong>Catch him</strong> takes{' '}
              <strong>{liveStake.toLocaleString()} Gold</strong> immediately. Win to get it back
              plus <strong>1 random card</strong>. Lose, retreat, or leave and he escapes with it.
              Letting him go costs nothing.
            </p>
          </div>

          {/* Thief Deck */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              Thief&apos;s Deck ({encounter.enemyDeck.length} cards · tap to inspect)
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {encounter.enemyDeck.map((entry, idx) => {
                const def = getCard(entry.cardId);
                const base = statsAtLevel(def, entry.level);
                const hp = Math.max(1, Math.round(base.hp * entry.statMultiplier));
                const atk = Math.max(1, Math.round(base.atk * entry.statMultiplier));
                return (
                  <button
                    key={`${entry.cardId}-${idx}`}
                    type="button"
                    onClick={() => setInspectCard({ cardId: entry.cardId, level: entry.level })}
                    className="w-full flex items-center justify-between gap-2 rounded-md border border-slate-800 hover:border-amber-500/50 bg-slate-900/90 p-1.5 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={cardImageUrl(def.id)}
                        alt={def.name}
                        className="pixelated w-7 h-10 object-cover rounded-sm shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {def.name}
                        </div>
                        <div className="text-[10px] text-amber-300">
                          {'★'.repeat(def.stars)} · Lv {entry.level}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[10px] text-slate-300 tabular-nums shrink-0">
                      <div>HP {hp.toLocaleString()}</div>
                      <div>ATK {atk.toLocaleString()}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reward Odds */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-300 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Win Reward: 1 Card{encounter.tier === 'elite' ? ' (Elite Odds)' : ''}
              </span>
              <span className="font-mono text-slate-400 tabular-nums">
                {isPityReady ? '4★+ Guaranteed!' : `Pity ${winsWithout4Plus}/11`}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
              {rates.map((r) => (
                <span key={r.stars}>
                  {r.stars}★ {r.weight}%
                </span>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onLetGo}
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-200 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              Let him go
            </button>
            <button
              type="button"
              onClick={onCatch}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              Catch him
            </button>
          </div>
        </div>
      </div>

      {inspectCard && (
        <CardInspectModal
          card={getCard(inspectCard.cardId)}
          level={inspectCard.level}
          onClose={() => setInspectCard(null)}
        />
      )}
    </>
  );
}
