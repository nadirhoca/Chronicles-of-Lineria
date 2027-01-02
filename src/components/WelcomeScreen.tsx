import { useState } from 'react';
import {
  ArrowRight,
  Coins,
  Compass,
  Layers,
  Music,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Users,
  VolumeX,
} from 'lucide-react';
import type { CardDefinition } from '../types/game';
import { CARDS, cardImageUrl, getCard } from '../data';
import { CAMPAIGN_STAGES } from '../data/campaignStages';
import { useGameStore } from '../store/useGameStore';
import { CardInspectModal, rarityGlowClass } from './CardFace';
import { playSfx } from '../utils/sfx';
import pkg from '../../package.json';

interface WelcomeScreenProps {
  onEnterHub: () => void;
  onQuickBattle: (stageNumber: number) => void;
  onEnterPvp: (displayName: string) => void;
  onEnterFreeDuel: (displayName: string) => void;
}

const FEATURED_CHAMPIONS = [
  { id: 'k5_sovereign', order: 'Kingdom', rotate: '-rotate-6 translate-y-3' },
  { id: 'f5_empress', order: 'Forest', rotate: '-rotate-2 translate-y-0.5' },
  { id: 'e5_titan', order: 'Earth', rotate: 'rotate-2 translate-y-0.5' },
  { id: 'a5_leviathan', order: 'Air', rotate: 'rotate-6 translate-y-3' },
] as const;

export function WelcomeScreen({
  onEnterHub,
  onQuickBattle,
  onEnterPvp,
  onEnterFreeDuel,
}: WelcomeScreenProps) {
  const hero = useGameStore((s) => s.hero);
  const clearedStages = useGameStore((s) => s.clearedStages);
  const setHeroName = useGameStore((s) => s.setHeroName);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);

  const isReturning =
    clearedStages.length > 0 || hero.level > 1 || hero.ownedCards.length > 6;

  const [nameInput, setNameInput] = useState(hero.name);
  const [inspectCard, setInspectCard] = useState<CardDefinition | null>(null);
  const uniqueOwned = new Set(hero.ownedCards.map((c) => c.definitionId)).size;
  const nextStage =
    CAMPAIGN_STAGES.find((s) => !clearedStages.includes(s.stage)) ?? CAMPAIGN_STAGES[9];
  const hasDeck = hero.deckInstanceIds.length > 0;

  const handleEnter = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = nameInput.trim();
    if (!isReturning && trimmed && trimmed !== hero.name) {
      setHeroName(trimmed);
    }
    onEnterHub();
  };

  const handleQuickStart = () => {
    const trimmed = nameInput.trim();
    if (!isReturning && trimmed && trimmed !== hero.name) {
      setHeroName(trimmed);
    }
    onQuickBattle(nextStage.stage);
  };

  const handleOpenPvp = () => {
    playSfx('click', sfxEnabled);
    const trimmed = nameInput.trim();
    onEnterPvp(trimmed || hero.name);
  };

  const handleOpenFreeDuel = () => {
    playSfx('click', sfxEnabled);
    const trimmed = nameInput.trim();
    onEnterFreeDuel(trimmed || hero.name);
  };

  return (
    <div className="relative min-h-screen bg-[#080c16] text-slate-100 overflow-hidden flex flex-col">
      {/* Layered Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 arena-grid-floor opacity-60"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[440px] rounded-full bg-amber-500/12 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/4 w-[480px] h-[300px] rounded-full bg-sky-500/10 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-1/4 w-[440px] h-[300px] rounded-full bg-emerald-500/8 blur-[110px]"
      />

      {/* Top-right Intro Music Toggle */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20">
        <button
          type="button"
          onClick={() => {
            setMusicEnabled(!musicEnabled);
            playSfx('click', sfxEnabled);
          }}
          aria-pressed={musicEnabled}
          aria-label={musicEnabled ? 'Mute background music' : 'Unmute background music'}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-md transition-colors whitespace-nowrap ${
            musicEnabled
              ? 'border-amber-500/45 bg-amber-950/35 text-amber-200 hover:bg-amber-950/55'
              : 'border-slate-700/80 bg-slate-900/80 text-slate-400 hover:text-slate-200'
          }`}
        >
          {musicEnabled ? <Music className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          <span>{musicEnabled ? 'Music On' : 'Music Off'}</span>
        </button>
      </div>

      <div className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col items-center justify-center text-center">
        {/* Emblem & Eyebrow */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-amber-500/35 bg-amber-950/25 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">
            <Sparkles className="w-3.5 h-3.5" />
            Tactical Fantasy Lane Card Battler
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full border border-sky-400/40 bg-sky-950/35 font-mono text-[11px] font-bold uppercase tracking-wider text-sky-200">
            v{pkg.version} Alpha
          </span>
        </div>

        {/* Title */}
        <h1 className="mt-5 font-display text-4xl sm:text-6xl font-extrabold tracking-wide text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 drop-shadow-[0_2px_18px_rgba(245,158,11,0.22)]">
          Chronicles of Lineria
        </h1>

        <p className="mt-3 max-w-xl text-sm sm:text-base text-slate-300/90 leading-relaxed">
          Command warriors across four elemental orders—Kingdom, Forest, Earth, and Air. Master
          waiting timers, lane clashes, and faction auras from Border Watch to the Throne of Lineria.
        </p>

        {/* Fanned 4-Faction Champion Showcase */}
        <div className="mt-7 sm:mt-9 flex items-end justify-center gap-2 sm:gap-4 px-2 py-3">
          {FEATURED_CHAMPIONS.map((champ) => {
            const def = getCard(champ.id);
            return (
              <button
                key={champ.id}
                type="button"
                onClick={() => {
                  playSfx('click', sfxEnabled);
                  setInspectCard(def);
                }}
                aria-label={`Inspect ${def.name}`}
                title={`Click to inspect ${def.name}`}
                className={`group relative cursor-pointer transition-transform duration-300 hover:-translate-y-2 hover:scale-105 hover:z-20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg ${champ.rotate}`}
              >
                <div className="rounded-lg border border-amber-400/40 bg-slate-950 p-1 shadow-2xl">
                  <img
                    src={cardImageUrl(def.id)}
                    alt={def.name}
                    referrerPolicy="no-referrer"
                    className={`pixelated w-[72px] sm:w-[112px] md:w-[126px] h-auto rounded ${rarityGlowClass(
                      def.stars
                    )}`}
                  />
                </div>
                <div className="mt-2 hidden sm:block text-[10px] font-semibold uppercase tracking-wider text-slate-400 group-hover:text-amber-300 transition-colors">
                  {champ.order}
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Entry Card (Returning Resume vs New Warden Setup) */}
        <form
          onSubmit={handleEnter}
          className="mt-7 w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0e1526]/90 backdrop-blur-md p-5 sm:p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-5 text-left"
        >
          {isReturning ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl border border-amber-500/45 bg-amber-950/30 flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                      Saved Chronicle Ready
                    </div>
                    <div className="font-display text-lg font-bold text-slate-100 truncate">
                      {hero.name}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs font-bold text-amber-300 tabular-nums shrink-0">
                  Lv {hero.level}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/90 text-xs tabular-nums">
                <div className="rounded-lg bg-slate-950/75 border border-slate-800/80 px-3 py-2">
                  <div className="text-[10px] text-slate-400">Gold</div>
                  <div className="mt-0.5 font-bold text-amber-300 inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" />
                    {hero.gold.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/75 border border-slate-800/80 px-3 py-2">
                  <div className="text-[10px] text-slate-400">Campaign</div>
                  <div className="mt-0.5 font-bold text-emerald-300">
                    {clearedStages.length} / {CAMPAIGN_STAGES.length}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/75 border border-slate-800/80 px-3 py-2">
                  <div className="text-[10px] text-slate-400">Codex</div>
                  <div className="mt-0.5 font-bold text-sky-300">
                    {uniqueOwned} / {CARDS.length}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label
                htmlFor="welcome-hero-name"
                className="block text-xs font-semibold uppercase tracking-wider text-amber-300"
              >
                Name Your Warden
              </label>
              <input
                id="welcome-hero-name"
                type="text"
                maxLength={28}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Warden of Lineria"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-700 focus:border-amber-400 text-sm font-medium text-slate-100 placeholder-slate-500 focus:outline-none transition-colors"
              />
              <p className="text-[11px] text-slate-400">
                Begin with 6 starter warriors, 600 Gold, and a ready-to-fight War Deck.
              </p>
            </div>
          )}

          <div className="space-y-2.5">
            {/* Path 1: Solo Campaign (P2C) */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold text-sm shadow-[0_6px_24px_rgba(245,158,11,0.35)] transition-all whitespace-nowrap"
              >
                <span>{isReturning ? 'Solo Campaign (P2C)' : 'Solo Campaign (P2C)'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {hasDeck && (
                <button
                  type="button"
                  onClick={handleQuickStart}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-700 hover:border-amber-500/60 bg-slate-900/90 hover:bg-slate-800/90 text-slate-200 hover:text-amber-200 font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  <Swords className="w-4 h-4 text-amber-400" />
                  <span>Stage {nextStage.stage}</span>
                </button>
              )}
            </div>

            {/* Path 2: Friend Duel (P2P) */}
            <button
              type="button"
              onClick={handleOpenPvp}
              className="w-full inline-flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-sky-500/45 bg-sky-950/30 hover:bg-sky-950/50 hover:border-sky-400 text-sky-100 transition-all"
            >
              <span className="inline-flex items-center gap-2 font-bold text-sm">
                <Users className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Friend Duel (P2P)</span>
              </span>
              <span className="text-[11px] font-medium text-sky-300/90 whitespace-nowrap">
                1v1 Blitz · Host / Join
              </span>
            </button>

            {/* Path 3: Free Duel (Custom Rules) */}
            <button
              type="button"
              onClick={handleOpenFreeDuel}
              className="w-full inline-flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-950/50 hover:border-emerald-400 text-emerald-100 transition-all"
            >
              <span className="inline-flex items-center gap-2 font-bold text-sm">
                <Sliders className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Free Duel</span>
              </span>
              <span className="text-[11px] font-medium text-emerald-300/90 whitespace-nowrap">
                Custom Rules · All 100 Cards
              </span>
            </button>
          </div>
        </form>

        {/* Three Compact Feature Pillars */}
        <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-2xl text-xs text-slate-400">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5 flex items-center justify-center sm:justify-start gap-2.5">
            <Layers className="w-4 h-4 text-amber-400 shrink-0" />
            <span>100 Illustrated Cards · 43 Skills</span>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5 flex items-center justify-center sm:justify-start gap-2.5">
            <Compass className="w-4 h-4 text-sky-400 shrink-0" />
            <span>10 Campaign Stages + Thief Hunt</span>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5 flex items-center justify-center sm:justify-start gap-2.5">
            <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>100% Client-Side & Seeded RNG</span>
          </div>
        </div>
      </div>

      {inspectCard && (
        <CardInspectModal
          card={inspectCard}
          level={0}
          onClose={() => setInspectCard(null)}
        />
      )}
    </div>
  );
}
