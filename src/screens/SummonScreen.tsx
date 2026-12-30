import { useEffect, useRef, useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import type { CardDefinition } from '../types/game';
import { cardImageUrl, getSkill } from '../data';
import { PACK_CONFIG, type PackType, useGameStore } from '../store/useGameStore';
import { useActiveGameStore } from '../store/activeStore';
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
  const hero = useActiveGameStore((s) => s.hero);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const summonPack = useActiveGameStore((s) => s.summonPack);
  const lineriaPullsSince4Plus = useActiveGameStore((s) => s.lineriaPullsSince4Plus ?? 0);
  const lineriaPullsSince5 = useActiveGameStore((s) => s.lineriaPullsSince5 ?? 0);

  const [revealedCard, setRevealedCard] = useState<CardDefinition | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [chargeTier, setChargeTier] = useState<0 | 1 | 4 | 5>(0);
  const [burstKey, setBurstKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<PullHistoryItem[]>([]);
  const [inspectCard, setInspectCard] = useState<CardDefinition | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const scheduleTimer = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  };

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
    const tier: 1 | 4 | 5 = pulled.stars === 5 ? 5 : pulled.stars === 4 ? 4 : 1;
    const chargeDelay = tier === 5 ? 560 : tier === 4 ? 420 : 240;

    setIsAnimating(true);
    setIsFlipped(false);
    setChargeTier(tier);
    setRevealedCard(pulled);

    // Rarity-scaled suspense before flipping from CardBack to pulled card face
    scheduleTimer(() => {
      setChargeTier(0);
      setIsFlipped(true);
      if (tier === 5) {
        setBurstKey((k) => k + 1);
        playSfx('summon_legendary', sfxEnabled);
      } else if (tier === 4) {
        setBurstKey((k) => k + 1);
        playSfx('summon_epic', sfxEnabled);
      } else {
        playSfx('flip', sfxEnabled);
      }
      setHistory((prev) =>
        [{ id: pullId, card: pulled, packName: PACK_CONFIG[packType].name }, ...prev].slice(0, 12)
      );
      scheduleTimer(() => {
        setIsAnimating(false);
      }, 450);
    }, chargeDelay);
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
        <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col items-center justify-center text-center">
          {/* Anticipation backdrop glow */}
          {chargeTier === 4 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.22),transparent_68%)] animate-pulse"
            />
          )}
          {chargeTier === 5 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.26),rgba(56,189,248,0.18)_42%,rgba(168,85,247,0.16)_66%,transparent_80%)] animate-pulse"
            />
          )}

          <div
            className={`relative flip-perspective w-[210px] h-[294px] ${
              chargeTier === 4
                ? 'animate-summon-charge-4'
                : chargeTier === 5
                ? 'animate-summon-charge-5'
                : ''
            }`}
          >
            {/* 4★ / 5★ Shockwave Burst Rings */}
            {burstKey > 0 && isFlipped && revealedCard?.stars === 4 && (
              <div
                key={`burst-4-${burstKey}`}
                aria-hidden="true"
                className="animate-summon-burst pointer-events-none absolute inset-0 rounded-xl border-2 border-amber-400/85 shadow-[0_0_28px_rgba(245,158,11,0.55)]"
              />
            )}
            {burstKey > 0 && isFlipped && revealedCard?.stars === 5 && (
              <>
                <div
                  key={`burst-5a-${burstKey}`}
                  aria-hidden="true"
                  className="animate-summon-burst pointer-events-none absolute inset-0 rounded-xl border-2 border-amber-300/90 shadow-[0_0_34px_rgba(251,191,36,0.65)]"
                />
                <div
                  key={`burst-5b-${burstKey}`}
                  aria-hidden="true"
                  style={{ animationDelay: '90ms' }}
                  className="animate-summon-burst pointer-events-none absolute -inset-3 rounded-2xl border-2 border-sky-400/85 shadow-[0_0_36px_rgba(56,189,248,0.55)]"
                />
              </>
            )}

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
                    className="relative overflow-hidden w-full h-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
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
                    {revealedCard.stars === 5 && (
                      <div
                        aria-hidden="true"
                        className="legendary-foil-sheen pointer-events-none absolute inset-0 rounded-lg"
                      />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {revealedCard && isFlipped ? (
            <div className="relative mt-4 space-y-1.5">
              {revealedCard.stars === 4 && (
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-400/60 bg-amber-500/20 text-[11px] font-bold tracking-wider text-amber-300 shadow-sm">
                  <Sparkles className="w-3 h-3" />
                  EPIC 4★!
                </div>
              )}
              {revealedCard.stars === 5 && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-300/70 bg-gradient-to-r from-amber-500/25 via-sky-500/25 to-violet-500/25 text-xs font-extrabold tracking-widest text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.35)]">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  LEGENDARY 5★!
                </div>
              )}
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
          ) : chargeTier === 5 ? (
            <p className="relative mt-4 text-xs font-semibold text-amber-200 animate-pulse max-w-[230px]">
              Prismatic energy surges from the altar...
            </p>
          ) : chargeTier === 4 ? (
            <p className="relative mt-4 text-xs font-semibold text-amber-300 animate-pulse max-w-[230px]">
              A golden aura gathers around the seal...
            </p>
          ) : chargeTier === 1 ? (
            <p className="relative mt-4 text-xs text-slate-300 max-w-[230px]">
              Breaking the summon seal...
            </p>
          ) : (
            <p className="relative mt-4 text-xs text-slate-400 max-w-[230px]">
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
