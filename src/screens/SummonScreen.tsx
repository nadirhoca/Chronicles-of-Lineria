import { useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import type { CardDefinition } from '../types/game';
import { cardImageUrl, getSkill } from '../data';
import { PACK_CONFIG, type PackType, useGameStore } from '../store/useGameStore';
import {
  CardBack,
  CardInspectModal,
  FACTION_META,
  formatSkillLabel,
  rarityGlowClass,
} from '../components/CardFace';
import { playSfx } from '../utils/sfx';

interface PullHistoryItem {
  id: string;
  card: CardDefinition;
  packName: string;
}

export function SummonScreen() {
  const hero = useGameStore((s) => s.hero);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const summonPack = useGameStore((s) => s.summonPack);
  const lineriaPullsSince4Plus = useGameStore((s) => s.lineriaPullsSince4Plus ?? 0);
  const lineriaPullsSince5 = useGameStore((s) => s.lineriaPullsSince5 ?? 0);

  const [revealedCard, setRevealedCard] = useState<CardDefinition | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<PullHistoryItem[]>([]);
  const [inspectCard, setInspectCard] = useState<CardDefinition | null>(null);

  const handleSummon = (packType: PackType) => {
    if (isAnimating) return;
    setErrorMsg(null);
    const result = summonPack(packType);
    if (!result.ok || !result.cardDef || !result.ownedCard) {
      setErrorMsg(result.reason ?? 'Not enough Gold.');
      return;
    }

    const pulled = result.cardDef;
    const pullId = result.ownedCard.instanceId;
    setIsAnimating(true);
    setIsFlipped(false);
    setRevealedCard(pulled);

    // Brief suspense before flipping from CardBack to pulled card face
    window.setTimeout(() => {
      setIsFlipped(true);
      playSfx('flip', sfxEnabled);
      setHistory((prev) =>
        [{ id: pullId, card: pulled, packName: PACK_CONFIG[packType].name }, ...prev].slice(0, 12)
      );
      window.setTimeout(() => {
        setIsAnimating(false);
      }, 450);
    }, 240);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">Summon Altar</h1>
          <p className="mt-1 text-sm text-slate-400">
            Recruit new warriors into your collection. Duplicate pulls can be fielded together or
            sacrificed at the Card Forge for free levels.
          </p>
        </div>
        <div className="flex items-center gap-2 text-lg font-bold text-amber-300 tabular-nums shrink-0">
          <Coins className="w-5 h-5 text-amber-400" />
          {hero.gold.toLocaleString()} Gold
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Pack Choices + Flip Reveal Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-stretch">
        {/* Packs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['standard', 'lineria'] as PackType[]).map((packType) => {
            const cfg = PACK_CONFIG[packType];
            const canAfford = hero.gold >= cfg.cost;
            const isPremium = packType === 'lineria';

            return (
              <article
                key={packType}
                className={`rounded-xl border p-6 flex flex-col justify-between gap-5 ${
                  isPremium
                    ? 'border-amber-500/50 bg-[#151c2e]'
                    : 'border-slate-800 bg-[#111827]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-100">
                        {cfg.name}
                      </h2>
                      <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                        {cfg.description}
                      </p>
                    </div>
                    <CardBack className="w-14 h-auto shrink-0" alt={cfg.name} />
                  </div>

                  {/* Transparent Drop Rates Table */}
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">Drop Rates</div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums">
                      {cfg.rates.map((r) => (
                        <div key={r.stars} className="flex items-center justify-between">
                          <span className="text-amber-300">{'★'.repeat(r.stars)}</span>
                          <span className="font-mono text-slate-200">{r.weight}%</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pity Counter for Lineria Pack */}
                  {isPremium && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-3 space-y-1.5 text-xs tabular-nums">
                      <div className="text-[11px] font-semibold text-amber-300">
                        Pity Protection
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">4★+ Guarantee</span>
                        <span
                          className={`font-mono font-semibold ${
                            lineriaPullsSince4Plus >= 9 ? 'text-amber-300' : 'text-slate-200'
                          }`}
                        >
                          {lineriaPullsSince4Plus} / 10
                          {lineriaPullsSince4Plus >= 9 ? ' (Next!)' : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">5★ Guarantee</span>
                        <span
                          className={`font-mono font-semibold ${
                            lineriaPullsSince5 >= 24 ? 'text-amber-300' : 'text-slate-200'
                          }`}
                        >
                          {lineriaPullsSince5} / 25
                          {lineriaPullsSince5 >= 24 ? ' (Next!)' : ''}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canAfford || isAnimating}
                  onClick={() => handleSummon(packType)}
                  className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg font-bold text-sm transition-colors tabular-nums ${
                    isPremium
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-slate-100 hover:bg-white text-slate-950'
                  } disabled:bg-slate-800 disabled:text-slate-500`}
                >
                  <Sparkles className="w-4 h-4" />
                  Summon · {cfg.cost.toLocaleString()} Gold
                </button>
              </article>
            );
          })}
        </div>

        {/* Interactive Flip-Reveal Stage */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col items-center justify-center text-center">
          <div className="flip-perspective w-[210px] h-[294px]">
            <div className={`flip-card-inner relative w-full h-full ${isFlipped ? 'is-flipped' : ''}`}>
              {/* Front: Card Back */}
              <div className="flip-card-face absolute inset-0 flex items-center justify-center">
                <CardBack className="w-full h-full object-contain rounded-lg" alt="Sealed pack card" />
              </div>

              {/* Back: Revealed Card Face */}
              <div className="flip-card-face flip-card-back absolute inset-0 flex items-center justify-center">
                {revealedCard && (
                  <button
                    type="button"
                    onClick={() => setInspectCard(revealedCard)}
                    className="w-full h-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    title="Click to inspect pulled card"
                  >
                    <img
                      src={cardImageUrl(revealedCard.id)}
                      alt={revealedCard.name}
                      referrerPolicy="no-referrer"
                      className={`pixelated w-full h-full object-contain rounded-lg ${rarityGlowClass(
                        revealedCard.stars
                      )}`}
                    />
                  </button>
                )}
              </div>
            </div>
          </div>

          {revealedCard && isFlipped ? (
            <div className="mt-4 space-y-1">
              <div className="font-display text-lg font-bold text-slate-100">
                {revealedCard.name}
              </div>
              <div className="text-xs text-slate-400 tabular-nums flex items-center justify-center gap-2">
                <span className={FACTION_META[revealedCard.faction].text}>
                  {FACTION_META[revealedCard.faction].label}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{'★'.repeat(revealedCard.stars)}</span>
                <span aria-hidden="true">·</span>
                <span>Cost {revealedCard.cost}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Lv 0 Skill: {formatSkillLabel(revealedCard.skills[0].skillId, revealedCard.skills[0].value)} —{' '}
                {getSkill(revealedCard.skills[0].skillId).category}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-400 max-w-[230px]">
              Choose a pack to reveal a new warrior from the 100-card roster.
            </p>
          )}
        </section>
      </div>

      {/* Session Summon History */}
      {history.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h2 className="text-sm font-semibold text-slate-200 mb-3">Recent Summons</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setInspectCard(item.card)}
                className="rounded-lg border border-slate-800 hover:border-amber-500/60 bg-slate-950/80 p-2 flex flex-col items-center transition-colors"
              >
                <img
                  src={cardImageUrl(item.card.id)}
                  alt={item.card.name}
                  referrerPolicy="no-referrer"
                  className={`pixelated w-24 h-auto rounded ${rarityGlowClass(item.card.stars)}`}
                />
                <span className="mt-1.5 text-xs font-medium text-slate-200 truncate w-full text-center">
                  {item.card.name}
                </span>
                <span className="text-[10px] text-amber-300">{'★'.repeat(item.card.stars)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {inspectCard && (
        <CardInspectModal card={inspectCard} level={0} onClose={() => setInspectCard(null)} />
      )}
    </div>
  );
}
