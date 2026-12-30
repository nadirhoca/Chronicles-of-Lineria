import { useEffect } from 'react';
import { Sparkles, Star, X } from 'lucide-react';
import {
  formatFiveStarSourceLabel,
  type FiveStarPullSource,
} from '../utils/pvpTransport';

export interface PvpFiveStarAnnouncement {
  id: number;
  playerName: string;
  source: FiveStarPullSource;
}

interface PvpFiveStarBannerProps {
  announcement: PvpFiveStarAnnouncement | null;
  onDismiss: (id: number) => void;
}

const AUTO_DISMISS_MS = 5600;

/**
 * Festive magician/celebration hat SVG with curling silk ribbons and sparkles
 * springing out of the brim.
 */
function CelebrationHatRibbonArt() {
  return (
    <svg
      viewBox="0 0 88 88"
      className="w-16 h-16 sm:w-[74px] sm:h-[74px] shrink-0 overflow-visible drop-shadow-[0_6px_14px_rgba(251,191,36,0.42)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pvpHatBody" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#312e81" />
          <stop offset="55%" stopColor="#1e1b4b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="pvpGoldBand" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f59e0b" />
          <stop offset="50%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="pvpRibbonGold" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f59e0b" />
          <stop offset="55%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#fef9c3" />
        </linearGradient>
        <linearGradient id="pvpRibbonCrimson" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#be123c" />
          <stop offset="60%" stopColor="#fb7185" />
          <stop offset="100%" stopColor="#fda4af" />
        </linearGradient>
        <linearGradient id="pvpRibbonCyan" x1="100%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="60%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#bae6fd" />
        </linearGradient>
      </defs>

      {/* Springing left silk ribbon */}
      <g className="animate-pvp-streamer-left">
        <path
          d="M40 42 C28 28, 12 31, 8 18 C5 10, 15 6, 21 12 C26 17, 17 24, 12 22"
          fill="none"
          stroke="url(#pvpRibbonCrimson)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle cx="9" cy="30" r="2.3" fill="#fde047" />
      </g>

      {/* Springing center-top golden ribbon & star burst */}
      <g className="animate-pvp-streamer-up">
        <path
          d="M44 40 C41 24, 52 17, 45 6"
          fill="none"
          stroke="url(#pvpRibbonGold)"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M46 40 C51 27, 36 22, 33 11"
          fill="none"
          stroke="#e879f9"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* 4-point sparkle stars */}
        <path
          d="M45 1 L46.6 5.2 L51 6.8 L46.6 8.4 L45 12.6 L43.4 8.4 L39 6.8 L43.4 5.2 Z"
          fill="#fef08a"
        />
        <path
          d="M27 7 L28 9.6 L30.6 10.6 L28 11.6 L27 14.2 L26 11.6 L23.4 10.6 L26 9.6 Z"
          fill="#38bdf8"
        />
      </g>

      {/* Springing right curling ribbon */}
      <g className="animate-pvp-streamer-right">
        <path
          d="M49 42 C60 27, 74 30, 79 17 C82 9, 72 6, 66 13 C62 18, 70 24, 76 23"
          fill="none"
          stroke="url(#pvpRibbonCyan)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M52 44 C64 36, 75 41, 82 33"
          fill="none"
          stroke="url(#pvpRibbonGold)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M73 7 L74.2 10 L77.2 11.2 L74.2 12.4 L73 15.4 L71.8 12.4 L68.8 11.2 L71.8 10 Z"
          fill="#fda4af"
        />
      </g>

      {/* Upside-down/tilted celebratory magician hat emitting the ribbons */}
      <g className="animate-pvp-hat-pop">
        {/* Hat crown (tilted slightly to feel dynamic) */}
        <path
          d="M26 46 L31 76 C32 80, 56 80, 57 76 L62 46 Z"
          fill="url(#pvpHatBody)"
          stroke="#fbbf24"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Golden hatband */}
        <path
          d="M28.2 58 Q44 63 59.8 58 L58.8 64.5 Q44 69.5 29.2 64.5 Z"
          fill="url(#pvpGoldBand)"
        />
        {/* Hatband emblem buckle */}
        <rect
          x="40"
          y="60.5"
          width="8"
          height="6.2"
          rx="1.6"
          fill="#78350f"
          stroke="#fef08a"
          strokeWidth="1.3"
        />
        {/* Flared hat brim */}
        <ellipse
          cx="44"
          cy="46"
          rx="27"
          ry="7.8"
          fill="#1e1b4b"
          stroke="url(#pvpGoldBand)"
          strokeWidth="2.2"
        />
        {/* Glowing magical hat opening */}
        <ellipse cx="44" cy="45.2" rx="18" ry="4.5" fill="#090d1a" />
        <ellipse cx="44" cy="45.2" rx="14" ry="3.2" fill="#fbbf24" fillOpacity="0.45" />
      </g>
    </svg>
  );
}

/**
 * Floating celebratory Friend PvP banner announced to the rival when a player
 * pulls a 5★ card from the Summon Altar or Catching a Thief.
 */
export function PvpFiveStarBanner({ announcement, onDismiss }: PvpFiveStarBannerProps) {
  useEffect(() => {
    if (!announcement) return;
    const timer = window.setTimeout(() => {
      onDismiss(announcement.id);
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [announcement, onDismiss]);

  if (!announcement) return null;

  const sourceLabel = formatFiveStarSourceLabel(announcement.source);
  const isThief = announcement.source === 'catching_thief';

  return (
    <div
      key={announcement.id}
      className="fixed top-[78px] sm:top-[56px] inset-x-0 z-50 flex justify-center px-3 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div className="relative w-full max-w-lg pointer-events-auto animate-pvp-ribbon-enter">
        {/* Left heraldic swallowtail silk ribbon end (visible on sm+) */}
        <svg
          viewBox="0 0 36 48"
          className="hidden sm:block absolute -left-7 top-1/2 -translate-y-1/2 w-9 h-12 drop-shadow-md animate-pvp-ribbon-flutter"
          aria-hidden="true"
        >
          <path
            d="M36 6 L4 6 L14 24 L4 42 L36 42 Z"
            fill="#b45309"
            stroke="#fbbf24"
            strokeWidth="1.8"
          />
          <path d="M36 6 L28 14 L28 42 L36 42 Z" fill="#78350f" fillOpacity="0.7" />
        </svg>

        {/* Right heraldic swallowtail silk ribbon end (visible on sm+) */}
        <svg
          viewBox="0 0 36 48"
          className="hidden sm:block absolute -right-7 top-1/2 -translate-y-1/2 w-9 h-12 drop-shadow-md animate-pvp-ribbon-flutter"
          aria-hidden="true"
        >
          <path
            d="M0 6 L32 6 L22 24 L32 42 L0 42 Z"
            fill="#b45309"
            stroke="#fbbf24"
            strokeWidth="1.8"
          />
          <path d="M0 6 L8 14 L8 42 L0 42 Z" fill="#78350f" fillOpacity="0.7" />
        </svg>

        {/* Main gilded ribbon plaque */}
        <div className="relative overflow-hidden rounded-2xl border-2 border-amber-300/85 bg-gradient-to-r from-[#1a1230] via-[#131a2e] to-[#231528] shadow-[0_14px_38px_rgba(0,0,0,0.65),0_0_28px_rgba(251,191,36,0.32)] px-3.5 py-2.5 sm:px-4 sm:py-3">
          {/* Holographic golden foil sweep */}
          <div className="legendary-foil-sheen" />

          {/* Top & bottom thin golden trim threads */}
          <div className="pointer-events-none absolute inset-x-4 top-1 h-px bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
          <div className="pointer-events-none absolute inset-x-4 bottom-1 h-px bg-gradient-to-r from-transparent via-amber-300/50 to-transparent" />

          <div className="relative flex items-center gap-3">
            {/* Celebration hat with bursting silk ribbons */}
            <CelebrationHatRibbonArt />

            {/* Announcement Copy */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1 text-amber-300">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <Star
                    key={idx}
                    className="w-3.5 h-3.5 fill-amber-300 text-amber-200 animate-pvp-star-twinkle"
                    style={{ animationDelay: `${idx * 110}ms` }}
                  />
                ))}
                <span className="ml-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-200/90">
                  Legendary Pull
                </span>
              </div>

              <div className="font-display text-sm sm:text-base font-extrabold leading-snug text-slate-50 break-words">
                <span className="text-amber-300">{announcement.playerName}</span>{' '}
                got a <span className="text-yellow-200">5★ card!!</span>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">from</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                    isThief
                      ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                      : 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  {sourceLabel}
                </span>
              </div>
            </div>

            {/* Quick dismiss button */}
            <button
              type="button"
              onClick={() => onDismiss(announcement.id)}
              className="self-start p-1 rounded-lg text-slate-400 hover:text-amber-200 hover:bg-slate-800/70 transition-colors shrink-0"
              aria-label="Dismiss 5-star celebration alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
