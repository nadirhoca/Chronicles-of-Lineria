import { useState } from 'react';
import { Check, Clock, LogOut, Shield, Star, Swords, Users } from 'lucide-react';
import { usePvpBlitzStore } from '../store/usePvpBlitzStore';

interface PvpBlitzTopBarProps {
  remainingSeconds: number;
  isAiPractice: boolean;
  localReadyEarly: boolean;
  rivalName: string;
  rivalHeroLevel: number;
  rivalFiveStarCount?: number;
  rivalReadyEarly: boolean;
  rivalConnected: boolean;
  onToggleReadyEarly: () => void;
  onLeaveMatch: () => void;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PvpBlitzTopBar({
  remainingSeconds,
  isAiPractice,
  localReadyEarly,
  rivalName,
  rivalHeroLevel,
  rivalFiveStarCount = 0,
  rivalReadyEarly,
  rivalConnected,
  onToggleReadyEarly,
  onLeaveMatch,
}: PvpBlitzTopBarProps) {
  const tokensLeft = usePvpBlitzStore((s) => s.campaignTokensRemaining);
  const tokensMax = usePvpBlitzStore((s) => s.campaignTokensMax);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const urgent = remainingSeconds <= 20;
  const warning = !urgent && remainingSeconds <= 60;

  return (
    <>
      <div className="sticky top-0 z-40 border-b border-amber-500/40 bg-[#0d1424]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Left: Phase + Timer + Tokens */}
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <span className="inline-flex items-center gap-1 font-display font-bold text-amber-300 tracking-wide whitespace-nowrap">
              <Swords className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">BLITZ PREP</span>
              <span className="sm:hidden">BLITZ</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 font-mono font-bold text-sm tabular-nums whitespace-nowrap ${
                urgent
                  ? 'text-rose-400 animate-pulse'
                  : warning
                  ? 'text-amber-300'
                  : 'text-slate-100'
              }`}
              title="Time remaining before Stage 2 War Council Lock-In"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              {formatClock(remainingSeconds)}
            </span>

            <span
              className={`inline-flex items-center gap-1 font-mono tabular-nums whitespace-nowrap ${
                tokensLeft > 0 ? 'text-sky-300' : 'text-rose-400'
              }`}
              title="PvE Campaign Battle Tokens remaining (Thief Hunts cost 0)"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>
                {tokensLeft}/{tokensMax}
              </span>
              <span className="hidden md:inline text-slate-400 font-sans">Tokens</span>
            </span>
          </div>

          {/* Middle: Non-spoiler Rival Status */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-300 min-w-0 truncate">
            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate max-w-[140px] font-medium text-slate-200">{rivalName}</span>
            <span className="text-slate-500">·</span>
            <span className="font-mono text-amber-200/90 tabular-nums whitespace-nowrap">
              Lv {rivalHeroLevel}
            </span>
            {rivalFiveStarCount > 0 && (
              <>
                <span className="text-slate-500">·</span>
                <span
                  className="inline-flex items-center gap-0.5 font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap"
                  title={`${rivalName} pulled ${rivalFiveStarCount} 5★ card${rivalFiveStarCount > 1 ? 's' : ''} during Blitz Prep`}
                >
                  <Star className="w-3 h-3 fill-amber-300 text-amber-200 shrink-0" />
                  5★{rivalFiveStarCount > 1 ? ` ×${rivalFiveStarCount}` : ''}
                </span>
              </>
            )}
            <span className="text-slate-500">·</span>
            <span
              className={`font-semibold whitespace-nowrap ${
                !rivalConnected && !isAiPractice
                  ? 'text-rose-400'
                  : rivalReadyEarly
                  ? 'text-emerald-300'
                  : 'text-slate-400'
              }`}
            >
              {!rivalConnected && !isAiPractice
                ? 'Reconnecting'
                : rivalReadyEarly
                ? 'Ready ✓'
                : 'Preparing'}
            </span>
          </div>

          {/* Right: Ready Early + Leave */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleReadyEarly}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                localReadyEarly
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {localReadyEarly ? 'Ready ✓' : 'Ready Early'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="p-1.5 rounded-lg border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 transition-colors"
              title="Leave Blitz Match"
              aria-label="Leave Blitz Match"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Compact mobile rival line */}
        <div className="sm:hidden border-t border-slate-800/80 px-3 py-1 flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
          <span className="truncate flex items-center gap-1.5 min-w-0">
            <span className="truncate">
              Rival: <strong className="text-slate-100">{rivalName}</strong> (Lv {rivalHeroLevel})
            </span>
            {rivalFiveStarCount > 0 && (
              <span className="inline-flex items-center gap-0.5 font-mono font-bold text-amber-300 shrink-0">
                <Star className="w-3 h-3 fill-amber-300 text-amber-200 shrink-0" />
                5★{rivalFiveStarCount > 1 ? `×${rivalFiveStarCount}` : ''}
              </span>
            )}
          </span>
          <span
            className={`font-semibold whitespace-nowrap ${
              !rivalConnected && !isAiPractice
                ? 'text-rose-400'
                : rivalReadyEarly
                ? 'text-emerald-300'
                : 'text-slate-400'
            }`}
          >
            {!rivalConnected && !isAiPractice
              ? 'Reconnecting'
              : rivalReadyEarly
              ? 'Ready ✓'
              : 'Preparing'}
          </span>
        </div>
      </div>

      {confirmLeave && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Leave PvP Blitz"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#101624] p-5 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-100">Leave Friend Duel?</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Leaving now discards your temporary Blitz Prep progress and returns to the main menu.
              Your permanent Solo Campaign save is untouched.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-300 whitespace-nowrap"
              >
                Stay in Blitz
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeave(false);
                  onLeaveMatch();
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap"
              >
                Leave Match
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
